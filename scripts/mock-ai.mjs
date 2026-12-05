#!/usr/bin/env node
/**
 * A stand-in for Fil's AI server, for the phone tours (.maestro/): every AI
 * screen gets a believable answer instantly, without calling Claude or paying
 * for it. Build the app with EXPO_PUBLIC_FIL_API_URL=http://localhost:8787.
 *
 *   node scripts/mock-ai.mjs [port]
 *
 * Asking Fil something that contains "ERREUR" (or "ERROR") answers with a
 * server error, so the tour can check the retry state too.
 * Answers match src/services/ai/schemas.ts (the app checks them again).
 *
 * It also stands in for Supabase (sign-in, profile, admin space) for the
 * "accounts" tour: see scripts/mock-supabase.mjs. Signed in, AI requests follow
 * the real server's rules: Gold and VIP features, the free plan's 2-request
 * trial, paid plans' daily quotas.
 */
import http from 'node:http';
import { aiGate, handleSupabase, keyboardKey, revokeKeyboardKey } from './mock-supabase.mjs';

const PORT = Number(process.argv[2] ?? process.env.PORT ?? 8787);
const DELAY_MS = Number(process.env.MOCK_AI_DELAY_MS ?? 700);

const hhmm = (minutesAgo) => {
  const d = new Date(Date.now() - minutesAgo * 60_000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const replies = (tag = '') => [
  { style: 'safe', text: `Carrément, ça me dit bien${tag} ! Tu es libre samedi ?`, why: 'Simple et chaleureux.' },
  { style: 'playful', text: `Seulement si tu me laisses choisir le dessert${tag} 😏`, why: 'Taquin sans en faire trop.' },
  { style: 'bold', text: `Samedi 19h, je réserve${tag}. Tu me dis oui ?`, why: 'Concret, il ne reste qu’à dire oui.' },
];

const ANSWERS = {
  analyze: (req) => ({
    readable: true,
    // A screen recording: says how many pictures arrived, so the tour can check the video was read.
    issue: req?.video ? `Lu depuis ta vidéo (${req.images?.length ?? 0} images).` : '',
    detectedName: 'Camille',
    platform: 'Hinge',
    messages: [
      { from: 'them', text: 'Tu grimpes depuis longtemps ?', day: 'yesterday', time: '21:40' },
      { from: 'me', text: 'Depuis 3 ans ! Et toi ?', day: 'yesterday', time: '21:42' },
      { from: 'them', text: 'Je débute 😅 On se fait une salle de bloc un de ces jours ?', day: 'today', time: hhmm(20) },
    ],
    summary: 'Camille relance avec une proposition concrète : une séance d’escalade.',
    tone: 'joueur',
    interest: 78,
    momentum: 'rising',
    positives: [{ text: 'Elle propose une activité ensemble', evidence: 'On se fait une salle de bloc un de ces jours ?' }],
    negatives: [{ text: 'Elle se sent débutante', evidence: 'Je débute 😅' }],
    unanswered: ['On se fait une salle de bloc un de ces jours ?'],
    opportunities: ['Lui proposer une séance pour débutants'],
    nextMove: { action: 'suggest_date', headline: 'Dis oui et propose un jour', why: 'Elle a fait le premier pas : il suffit de fixer le moment.' },
    replies: replies(),
    memories: [
      { text: 'Débute en escalade', category: 'interests' },
      { text: 'Aime les activités à deux', category: 'preferences' },
    ],
  }),
  replies: (req) => ({ replies: replies(req.purpose === 'reply' ? '' : ` (${req.purpose})`), tip: 'Garde ta réponse courte : la balle est dans son camp.' }),
  transform: (req) => ({
    versions: req.transforms.map((t) => ({ transform: t, text: `${req.text.trim()} — version ${t}`, note: 'Même idée, un ton différent.' })),
  }),
  openers: () => ({
    readable: true,
    issue: '',
    hooks: ['Voyage au Japon', 'Fan de jazz'],
    openers: [
      { text: 'Le Japon en solo ou en bande ? J’ai besoin d’adresses à Kyoto.', hook: 'Voyage au Japon', style: 'safe' },
      { text: 'Jazz ou rien ? Je teste : Coltrane ou Miles ?', hook: 'Fan de jazz', style: 'playful' },
      { text: 'Un verre dans un bar à jazz cette semaine, tu me fais découvrir ?', hook: 'Fan de jazz', style: 'bold' },
    ],
  }),
  profileReview: () => ({
    readable: true,
    issue: '',
    firstImpression: 'Un profil sympa et sincère, mais les photos ne montrent pas assez ce que tu aimes faire.',
    scores: { photos: 62, bio: 74, prompts: 58, coherence: 70 },
    strengths: ['Un sourire naturel sur la première photo', 'Une bio courte et claire'],
    improvements: [
      { area: 'Photos', issue: 'Pas de photo en action', fix: 'Ajoute une photo pendant une activité que tu aimes.', priority: 'high' },
      { area: 'Prompts', issue: 'Réponses trop générales', fix: 'Donne un détail précis qui invite à la question.', priority: 'medium' },
    ],
    photoNotes: [{ photo: 1, verdict: 'keep', note: 'Belle lumière, sourire naturel.' }],
    bioRewrite: 'Grimpeur du dimanche, cuisinier du lundi. Je cherche quelqu’un pour tester les deux.',
    conversationHooks: ['L’escalade', 'La cuisine'],
  }),
  dateIdeas: () => ({
    timingAdvice: 'Propose ce week-end : l’intérêt est au plus haut en ce moment.',
    ideas: [
      { title: 'Salle de bloc puis un verre', type: 'Activité', why: 'Vous en avez parlé tous les deux.', where: 'Une salle de bloc près de chez vous', when: 'Samedi après-midi' },
      { title: 'Bar à vin', type: 'Un verre', why: 'Simple et détendu pour un premier date.', where: 'Un bar à vin du quartier', when: 'Jeudi soir' },
    ],
    askMessage: 'Ça te dit une séance de bloc samedi, et un verre après pour fêter ça ?',
    confirmMessage: 'Top, samedi 15h devant la salle !',
    prepTips: ['Prends des chaussures confortables', 'Prévois un plan B si c’est complet'],
  }),
  debrief: () => ({
    read: 'Le date s’est bien passé : vous avez ri et vous vous êtes posé des questions.',
    nextMove: { headline: 'Envoie un message ce soir', why: 'Ça montre que tu as passé un bon moment, sans attendre.' },
    followUps: replies(' (après le date)'),
  }),
  ask: (req) => {
    if (/ERREUR|ERROR/i.test(req.question)) return null;
    return {
      answer: `Bonne question ! Voici ce que je ferais : reste simple et propose quelque chose de concret.${req.person ? ` Avec ${req.person.name}, ça devrait bien passer.` : ''}`,
      suggestions: ['Comment je propose un date ?', 'Que répondre s’il ne répond plus ?'],
      remember: req.person ? [{ text: 'Aime les plans concrets', category: 'preferences' }] : [],
    };
  },
  decode: (req) => {
    if (/ERREUR|ERROR/i.test(req.message ?? '')) return null;
    return {
      summary: `Probablement une façon de garder la porte ouverte sans s’engager tout de suite${req.person ? ` : ${req.person.name} attend sans doute une proposition plus précise` : ''}.`,
      tone: 'léger, un peu flou',
      ambiguity: 64,
      readings: [
        { meaning: 'Intéressé mais pas encore sûr du moment', likelihood: 'likely', why: '« On verra » laisse la porte ouverte, avec un « haha » qui reste léger.' },
        { meaning: 'Une façon polie de dire non', likelihood: 'possible', why: 'Aucune contre-proposition de jour.' },
        { meaning: 'Un simple manque de temps cette semaine', likelihood: 'unlikely', why: 'Rien dans la conversation ne parle d’un emploi du temps chargé.' },
      ],
      replies: replies(' (décodé)'),
      tip: 'Propose un jour précis : une vraie réponse arrivera vite.',
    };
  },
  friendzone: (req) => {
    if (/ERREUR|ERROR/i.test(req.context ?? '')) return null;
    const name = req.person?.name || 'Cette personne';
    return {
      verdict: 'ambiguous',
      interest: 52,
      summary: `${name} a l’air de bien t’aimer, mais rien ne montre encore une envie de plus. C’est le moment de rendre les choses plus claires.`,
      nuance: req.context ? 'Ce que tu ajoutes change la lecture : il y a eu un vrai rapprochement.' : '',
      signals: [
        { good: true, text: `${name} te répond vite et longuement`, quote: '' },
        { good: false, text: 'Pas de compliment ni de sous-entendu', quote: 'haha t’es un vrai pote' },
      ],
      plan: ['Propose un date à deux, clairement romantique (un verre en soirée).', 'Regarde sa réponse : un oui franc, ou un évitement ?', 'Si c’est flou deux fois, prends du recul.'],
      replies: replies(' (friendzone)'),
    };
  },
  compatibility: (req) => {
    if (/ERREUR|ERROR/i.test(req.aboutMe ?? '')) return null;
    const name = req.person?.name || 'Cette personne';
    return {
      enough: true,
      score: 74,
      headline: 'Même humour, des week-ends différents',
      summary: `${name} et toi avez l’air de partager le goût des plans simples et de l’humour. Le rythme de vie pourrait demander un peu d’ajustement.`,
      together: [
        { text: 'Vous aimez les sorties simples', evidence: '« un verre en terrasse, c’est parfait »' },
        { text: 'Le même humour', evidence: 'Vous vous renvoyez les blagues' },
      ],
      frictions: [{ text: 'Des rythmes différents le week-end', evidence: `${name} sort beaucoup, toi tu aimes les dimanches calmes` }],
      questions: ['C’est quoi ton week-end idéal ?', 'Tu te vois où dans 5 ans ?', 'Qu’est-ce qui compte le plus pour toi chez quelqu’un ?'],
      tip: 'Pose une question à la fois, au fil de la conversation.',
    };
  },
  photoRank: (req) => {
    const n = (req.images ?? []).length || 2;
    const ranking = Array.from({ length: n }, (_, i) => ({
      photo: n - i,
      score: Math.max(3, 9 - i * 2),
      role: i === 0 ? 'lead' : i === n - 1 && n > 2 ? 'drop' : 'keep',
      vibe: i === 0 ? 'souriant, chaleureux' : 'détendu',
      good: i === 0 ? 'Le visage est net et le sourire naturel.' : 'Une photo qui montre ta vie.',
      fix: i === 0 ? '' : 'Recadre un peu plus serré sur ton visage.',
    }));
    return { readable: true, issue: '', ranking, summary: `La photo ${n} en premier : c’est celle où on te voit le mieux.`, missing: 'Une photo avec des amis' };
  },
  bio: (req) => {
    const about = String(req.aboutMe ?? '') + String(req.currentBio ?? '');
    if (!about.trim()) return { enough: false, missing: 'Dis-moi ton métier, une passion et ce que tu cherches.', bios: [], prompts: [], tips: [] };
    return {
      enough: true,
      missing: '',
      bios: [
        { angle: 'drôle', text: 'Infirmière le jour, grimpeuse le week-end. Je te bats au bloc, tu me bats au Mario Kart ?', why: 'Une image claire et un défi facile à relever.' },
        { angle: 'chaleureux', text: 'Je soigne des gens toute la semaine et je grimpe pour me vider la tête. Je cherche quelqu’un de curieux pour partager les deux.', why: 'Sincère, montre ce qui compte.' },
        { angle: 'direct', text: 'Grimpe, brunchs longs, vraies conversations. Si tu aimes les trois, écris-moi.', why: 'Va droit au but.' },
      ],
      prompts: (req.prompts ?? []).map((p) => ({ prompt: p, answers: [`${p} : une salle de bloc, puis un brunch.`, 'Le café en terrasse, sans téléphone.', 'Une grimpe au soleil.'] })),
      tips: ['Mets une photo de toi en train de grimper.', 'Termine par une question.'],
    };
  },
  practice: (req) => {
    const mine = (req.history ?? []).filter((t) => t.from === 'me');
    const last = mine[mine.length - 1]?.text ?? '';
    if (/ERREUR|ERROR/i.test(last)) return null;
    const turn = mine.length;
    const yes = req.goal === 'ask_out' && /verre|date|samedi|drink|dîner|diner|café/i.test(last);
    return {
      reply: yes ? 'Carrément, samedi ça me va ! 😊' : turn === 1 ? 'Haha salut ! Merci, c’était une sacrée journée 😅 Et toi, tu skies ?' : `Ah oui ? Raconte-moi (message ${turn}) !`,
      interest: Math.min(95, 40 + turn * 12),
      ended: yes,
      feedback: {
        score: Math.min(9, 5 + turn),
        good: 'Tu rebondis sur un détail précis, c’est engageant.',
        better: 'Ajoute une question ouverte pour donner une prise facile.',
      },
    };
  },
};

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS' });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    if (handleSupabase(req, res, raw)) return;
    // The Fil keyboard's key: any signed-in app gets one; the tour build without accounts gets none.
    if (req.url?.startsWith('/api/keyboard')) {
      if (req.method === 'OPTIONS') return send(res, 204, {});
      if (req.method === 'DELETE') {
        revokeKeyboardKey(req);
        return send(res, 200, { ok: true });
      }
      return send(res, 200, { ok: true, key: keyboardKey(req) });
    }
    if (!req.url?.startsWith('/api/ai')) return send(res, 404, { ok: false });
    if (req.method === 'GET') return send(res, 200, { ok: true, configured: true, accounts: false, model: 'mock' });
    if (req.method === 'OPTIONS') return send(res, 204, {});
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return send(res, 400, { ok: false, error: { code: 'bad_request', message: 'That request could not be read.', retryable: false } });
    }
    // The Fil keyboard asks for replies only, with its own key (or none in the tour build).
    if (req.headers['x-fil-keyboard'] !== undefined && body?.task !== 'replies') {
      return send(res, 400, { ok: false, error: { code: 'bad_request', message: 'The keyboard can only ask for replies.', retryable: false } });
    }
    // Signed in (the "accounts" tour): the real server's plan rules and quotas.
    const refused = aiGate(req, body?.task);
    if (refused) {
      console.log(new Date().toISOString(), body?.task, refused.error.code);
      return setTimeout(() => send(res, refused.status, { ok: false, error: refused.error }), DELAY_MS);
    }
    const make = ANSWERS[body?.task];
    const data = make ? make(body) : null;
    console.log(new Date().toISOString(), body?.task, data ? 'ok' : 'error');
    setTimeout(() => {
      if (!data) return send(res, 502, { ok: false, error: { code: 'upstream', message: 'Fil n’a pas pu répondre. Réessaie.', retryable: true } });
      send(res, 200, { ok: true, data });
    }, DELAY_MS);
  });
});

server.listen(PORT, () => console.log(`Mock AI on http://localhost:${PORT}/api/ai`));
