/**
 * Ask Fil, live: real conversations through the app's own chat engine
 * (bursts, messages crossing an answer, two people at once, memory per
 * person, profile updates, restart) with Claude answering for real.
 *
 * Costs real money (about 12 Haiku calls, under 0.01 $). Run on purpose only:
 *   npm run test:ask-live
 */
import fs from 'fs';
import path from 'path';
import { handleAIRequest } from '@/server/fil';
import { resetAskEngine, resumeChat, sendToFil, useAskStore } from '@/features/ask/askEngine';
import { setLanguage } from '@/i18n';
import { deleteAllData } from '@/state/actions';
import { threadOf, useHistoryStore, type ChatTurn } from '@/state/historyStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';

jest.mock('@/services/images', () => ({ deleteStoredPhoto: jest.fn(), deleteAllStoredPhotos: jest.fn() }));

function readKey(): string | undefined {
  try {
    const line = fs.readFileSync(path.resolve(__dirname, '../../.env'), 'utf8').split(/\r?\n/).find((l) => l.startsWith('ANTHROPIC_API_KEY='));
    return line?.slice('ANTHROPIC_API_KEY='.length).trim() || undefined;
  } catch {
    return undefined;
  }
}
const KEY = process.env.ANTHROPIC_API_KEY || readKey();

type Body = { task: string; question: string; history: { role: string; text: string }[]; person: { name: string } | null };
const calls: Body[] = [];
/** Every non-200 answer from the AI route, with what was sent. */
const failures: string[] = [];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const key = (personId: string | null) => personId ?? '~general';

/** Waits until Fil has answered everything in this chat (or failed). */
async function settled(personId: string | null, timeoutMs = 90_000): Promise<void> {
  const start = Date.now();
  await sleep(50);
  while (Date.now() - start < timeoutMs) {
    const status = useAskStore.getState().threads[key(personId)]?.status ?? 'idle';
    if (status === 'idle' || status === 'error') return;
    await sleep(200);
  }
  throw new Error(`chat ${key(personId)} never settled`);
}

const thread = (personId: string | null): ChatTurn[] => threadOf(useHistoryStore.getState().chat, personId);
const lastFil = (personId: string | null): string => [...thread(personId)].reverse().find((t) => t.role === 'fil')?.text ?? '';
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const isFrench = (s: string) => /(^|[^\p{L}])(le|la|les|tu|te|toi|ta|ton|tes|je|on|est|et|un|une|de|du|des|au|à|ce|ça|pas|que|qui|mais|avec|pour)(?=$|[^\p{L}])/iu.test(s);
/** Clearly English: several English words and no common French ones. */
const isEnglish = (s: string) => (s.match(/\b(the|you|your|is|and|to|it|what|after|if)\b/gi) ?? []).length >= 3 && !/(^|[^\p{L}])(tu|le|la|les|et|est|pour|ça|une)(?=$|[^\p{L}])/iu.test(s);

const describeLive = KEY ? describe : describe.skip;

describeLive('Ask Fil — live conversations', () => {
  const problems: string[] = [];
  const check = (ok: boolean, what: string) => {
    if (!ok) problems.push(what);
  };

  beforeAll(async () => {
    await deleteAllData();
    resetAskEngine();
    setLanguage('fr');
    useProfileStore.getState().update({ name: 'Leo', language: 'fr' });
    const realFetch = global.fetch;
    // Only the app's call to its own AI route is answered here; the server's
    // call to Claude goes out for real.
    jest.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
      if (!String(url).endsWith('/api/ai')) return realFetch(url, init);
      const body = JSON.parse(String(init?.body)) as Body;
      calls.push(body);
      const r = await handleAIRequest(body, KEY);
      if (r.status !== 200) failures.push(`${r.status} ${JSON.stringify(r.body).slice(0, 200)} ← ${JSON.stringify(body).slice(0, 300)}`);
      return new Response(JSON.stringify(r.body), { status: r.status });
    });
  });

  afterAll(() => {
    resetAskEngine();
    jest.restoreAllMocks();
  });

  it('holds real conversations without losing, mixing or misplacing anything', async () => {
    const people = usePeopleStore.getState();
    const camille = people.addPerson({ name: 'Camille', source: 'hinge' });
    const jordan = people.addPerson({ name: 'Jordan', source: 'tinder' });
    const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
    people.addMessages(camille, [
      { id: 'c1', from: 'them', text: 'Tu fais quoi ce week-end ?', at: at(30), timeKnown: true, source: 'manual' },
      { id: 'c2', from: 'me', text: 'Rien de prévu, et toi ?', at: at(25), timeKnown: true, source: 'manual' },
    ]);

    // 1. A burst of three messages: one answer for all three.
    sendToFil(null, 'Salut Fil');
    await sleep(300);
    sendToFil(null, 'J’ai un premier date jeudi soir');
    await sleep(300);
    sendToFil(null, 'Je stresse un peu, des conseils ?');
    await settled(null);
    check(calls.length === 1, `rafale : ${calls.length} appels au lieu de 1`);
    check(calls[0]?.question.split('\n').length === 3, 'rafale : les 3 messages ne sont pas partis ensemble');
    check(isFrench(lastFil(null)), `rafale : réponse pas en français « ${lastFil(null).slice(0, 80)} »`);
    check(/stress|respir|normal|jeudi|date/i.test(lastFil(null)), 'rafale : la réponse ne parle ni du stress ni du date');

    // 2 + 3. Two people at the same time, each telling Fil something new.
    sendToFil(camille, 'Elle est infirmière et elle adore le jazz', { now: true });
    sendToFil(jordan, 'Il bosse dans la tech et il est fan de foot', { now: true });
    await Promise.all([settled(camille), settled(jordan)]);
    const memories = (id: string) => usePeopleStore.getState().people.find((p) => p.id === id)?.memories.map((m) => m.text.toLowerCase()) ?? [];
    check(memories(camille).some((m) => m.includes('jazz')), `fiche Camille : jazz pas retenu (${memories(camille).join(', ')})`);
    check(memories(camille).some((m) => m.includes('infirm')), `fiche Camille : infirmière pas retenue (${memories(camille).join(', ')})`);
    check(memories(jordan).some((m) => m.includes('foot')), `fiche Jordan : foot pas retenu (${memories(jordan).join(', ')})`);
    check(!memories(camille).some((m) => m.includes('foot')) && !memories(jordan).some((m) => m.includes('jazz')), 'fiches mélangées entre Camille et Jordan');
    check(!!thread(camille).find((t) => t.role === 'fil')?.remembered?.length, 'Camille : rien d’affiché sous la réponse alors que la fiche a été remplie');

    // 4 + 5. Each chat remembers its own person, and only that one.
    sendToFil(camille, 'Rappelle-moi ce qu’elle aime ?', { now: true });
    sendToFil(jordan, 'Et lui, il aime quoi déjà ?', { now: true });
    await Promise.all([settled(camille), settled(jordan)]);
    check(/jazz/i.test(lastFil(camille)), `Camille : ne se souvient pas du jazz « ${lastFil(camille).slice(0, 120)} »`);
    check(!/foot/i.test(lastFil(camille)), 'Camille : parle du foot de Jordan');
    check(/foot/i.test(lastFil(jordan)), `Jordan : ne se souvient pas du foot « ${lastFil(jordan).slice(0, 120)} »`);
    check(!/jazz/i.test(lastFil(jordan)), 'Jordan : parle du jazz de Camille');
    check(!/\bleur\b|\beux\b/i.test(lastFil(camille)), `Camille : pluriel pour une seule personne « ${lastFil(camille).slice(0, 120)} »`);

    // 6. A message sent while Fil is answering gets its own answer, in order.
    const before = calls.length;
    sendToFil(null, 'Je m’habille comment pour jeudi ?', { now: true });
    await sleep(400);
    sendToFil(null, 'Et pour l’addition, je paye ou on partage ?');
    await settled(null);
    await sleep(300);
    await settled(null);
    const tail = thread(null).slice(-4).map((t) => t.role);
    check(calls.length - before === 2, `messages croisés : ${calls.length - before} appels au lieu de 2`);
    check(JSON.stringify(tail) === JSON.stringify(['user', 'fil', 'user', 'fil']), `messages croisés : ordre ${tail.join(',')}`);
    check(/pay|partag|addition|invit/i.test(lastFil(null)), `messages croisés : la 2e réponse ne parle pas de l’addition « ${lastFil(null).slice(0, 120)} »`);

    // 7. Small talk stays short.
    sendToFil(null, 'Merci !', { now: true });
    await settled(null);
    check(words(lastFil(null)) <= 60, `merci : réponse de ${words(lastFil(null))} mots`);

    // 8. The general chat remembers its own history...
    sendToFil(null, 'Au fait, c’est quel jour mon date déjà ?', { now: true });
    await settled(null);
    check(/jeudi/i.test(lastFil(null)), `mémoire générale : ne se souvient pas de jeudi « ${lastFil(null).slice(0, 120)} »`);
    check(!/à propos|about/i.test(lastFil(null)), `mémoire générale : parle des boutons de personnes sans raison « ${lastFil(null).slice(0, 160)} »`);

    // 9. ...and knows nothing of what was said about Camille elsewhere.
    sendToFil(null, 'Tu sais ce que Camille aime comme musique ?', { now: true });
    await settled(null);
    check(!/jazz/i.test(lastFil(null)), 'chat général : connaît le jazz de Camille (fuite entre discussions)');
    check(!thread(null).some((t) => t.remembered?.length), 'chat général : a rempli une fiche');
    // (The way to Camille's own chat is a button the app shows, tested without the AI.)

    // 10. English in, English out.
    sendToFil(null, 'What should I text after the date?', { now: true });
    await settled(null);
    // The advice is in English; a message to send may follow the language of their own chat.
    const advice = lastFil(null).split(/\n\s*\n/)[0] ?? '';
    check(isEnglish(advice), `anglais : conseil pas en anglais « ${advice.slice(0, 80)} »`);

    // 11. App killed mid-wait: on reopening, the unanswered message gets its answer.
    useHistoryStore.getState().addChat({ role: 'user', text: 'Tu penses que je dois lui écrire avant jeudi ?' });
    resetAskEngine(); // what a restart forgets
    resumeChat(null);
    await settled(null);
    check(thread(null).at(-1)?.role === 'fil', 'reprise après fermeture : pas de réponse');

    // Everything: plain text, nothing lost, nothing doubled, nothing left in error.
    const all = useHistoryStore.getState().chat;
    for (const turn of all.filter((t) => t.role === 'fil')) {
      check(!/\*\*|^#{1,6}\s/m.test(turn.text), `markdown dans « ${turn.text.slice(0, 60)} »`);
      check(turn.text.trim().length > 0, 'réponse vide');
      check(!/the user|l[’']utilisateur|app language|langue de l[’']app|instructions?\b/i.test(turn.text), `consignes qui fuient dans « ${turn.text.slice(0, 100)} »`);
      check(!/\p{L}\((e|es|s)\)|\p{L}·e/u.test(turn.text), `écriture inclusive dans « ${turn.text.slice(0, 80)} »`);
    }
    check(new Set(all.map((t) => t.id)).size === all.length, 'messages en double');
    // 10 in the general chat, 2 about Camille, 2 about Jordan.
    check(all.filter((t) => t.role === 'user').length === 14, `messages de l’utilisateur : ${all.filter((t) => t.role === 'user').length} au lieu de 14`);
    for (const id of [null, camille, jordan]) check((useAskStore.getState().threads[key(id)]?.status ?? 'idle') === 'idle', `chat ${key(id)} pas au repos`);

    const transcript = [null, camille, jordan]
      .map((id) => `##### ${id === null ? 'Général' : id === camille ? 'Camille' : 'Jordan'}\n${thread(id).map((t) => `${t.role === 'user' ? 'MOI' : 'FIL'} [${t.at.slice(11, 16)}]: ${t.text}${t.remembered ? `\n   ↳ ajouté à la fiche : ${t.remembered.join(' · ')}` : ''}`).join('\n')}`)
      .join('\n\n');
    fs.writeFileSync(path.join(__dirname, 'askChat.transcript.txt'), transcript);
    for (const f of failures) problems.push(`appel refusé : ${f}`);
    console.log(`${calls.length} appels à l’IA\n${problems.length ? `PROBLÈMES:\n- ${problems.join('\n- ')}` : 'Aucun problème'}`);
    expect(problems).toEqual([]);
  }, 15 * 60_000);
});
