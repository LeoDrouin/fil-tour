import { analyzeSignals } from '../signals';
import { dateAsks, isFriendly, isMeeting, isProposal, isRomantic, asksMoney, isLoveBomb } from '../markers';
import { analyzeFriendzone } from '../friendzone';
import { analyzeInvestment } from '../investment';
import { detectFlags } from '../flags';
import { analyzeBestTime, slotOf } from '../bestTime';
import { doubleTextAdvice, nudgeAfterHours } from '../doubleText';
import { dateReadiness } from '../dateReady';
import { analyzeTopics, topicsIn } from '../topics';
import { rankPeople, radarAlerts, readRadar } from '../radar';
import { readAll, readPerson } from '../reading';
import { buildWrapped, wrappedMonths, wrappedShareText } from '../wrapped';
import type { Message } from '../types';
import { date, engagedThread, fadingThread, msg, NOW, person } from '../testing/fixtures';

let n = 0;
/** A message at a given local day and time (TZ-independent). */
function at(from: 'me' | 'them', day: number, hour: number, minute: number, text: string): Message {
  n += 1;
  return { id: `x${n}`, from, text, at: new Date(2026, 8, day, hour, minute).toISOString(), timeKnown: true, source: 'manual' };
}

const fz = (messages: Message[], dates = [] as ReturnType<typeof date>[]) => {
  const p = person(messages);
  return analyzeFriendzone(p, analyzeSignals(messages, NOW), dates);
};

describe('markers', () => {
  it('recognises invitations, in French and English', () => {
    expect(isProposal('On se voit samedi ?')).toBe(true);
    expect(isProposal('Ça te dit un verre jeudi')).toBe(true);
    expect(isProposal("Let's grab a drink this weekend")).toBe(true);
    expect(isProposal('J’ai bu un verre hier')).toBe(false);
    expect(isMeeting('Tu es dispo ce week-end ?')).toBe(true);
  });

  it('reads accents at word edges', () => {
    expect(isFriendly('t’es trop gentille toi')).toBe(true);
    expect(isFriendly('merci frérot')).toBe(true);
    expect(isFriendly('gentillesse')).toBe(false);
    expect(isRomantic('tu me manques')).toBe(true);
    expect(isRomantic('Bonne journée')).toBe(false);
  });

  it('flags money asks and love bombing, not ordinary talk', () => {
    expect(asksMoney('Tu peux me prêter de l’argent ? Prête-moi 200 €')).toBe(true);
    expect(asksMoney('Send me $300 and I will pay you back')).toBe(true);
    expect(asksMoney('Je bosse dans l’investissement')).toBe(false);
    expect(isLoveBomb('Je crois que t’es mon âme sœur')).toBe(true);
    expect(isLoveBomb('The one with the dog')).toBe(false);
  });

  it('follows each invitation to its answer', () => {
    const asks = dateAsks([
      msg('me', 300, 'On se voit samedi ?'),
      msg('them', 290, 'Pas dispo désolé'),
      msg('me', 200, 'Un verre jeudi alors ?'),
      msg('them', 190, 'Carrément !'),
      msg('me', 100, 'Et un ciné ce week-end ?'),
    ]);
    expect(asks.map((a) => a.outcome)).toEqual(['dodged', 'accepted', 'pending']);
  });
});

describe('friendzone', () => {
  it('waits for enough messages before saying anything', () => {
    const r = fz([msg('me', 10, 'Salut'), msg('them', 5, 'Hey !')]);
    expect(r.verdict).toBe('unknown');
    expect(r.score).toBeNull();
  });

  it('reads flirting and sweet words as romantic', () => {
    const r = fz([
      msg('me', 600, 'Salut toi'),
      msg('them', 590, 'Coucou 😘 tu me manques déjà'),
      msg('me', 500, 'Haha déjà ?'),
      msg('them', 490, 'Oui ! T’es trop mignon sur ta photo 😍'),
      msg('me', 400, 'Merci 🙈'),
      msg('them', 390, 'On se voit ce week-end ? Un verre ?'),
      msg('me', 300, 'Avec plaisir'),
      msg('them', 290, 'Trop hâte, bisous ❤️'),
    ]);
    expect(r.verdict).toBe('romantic');
    expect(r.score).toBeGreaterThanOrEqual(62);
    expect(r.clues.some((c) => c.good && c.quote)).toBe(true);
  });

  it('reads buddy talk, someone else and dodged invitations as the friendzone', () => {
    const r = fz([
      msg('me', 900, 'Ça te dit un verre samedi ?'),
      msg('them', 890, 'Ah pas dispo désolé, une autre fois mon pote'),
      msg('me', 700, 'Et dimanche ?'),
      msg('them', 690, 'Je sais pas trop, on verra'),
      msg('me', 500, 'Ok !'),
      msg('them', 490, 'Au fait mon crush m’a enfin répondu haha'),
      msg('me', 300, 'Ah cool'),
      msg('them', 290, 'T’es trop gentil, t’es un vrai ami'),
    ]);
    expect(r.verdict).toBe('friendzone');
    expect(r.clues.filter((c) => !c.good).length).toBeGreaterThanOrEqual(3);
    expect(r.advice.detail).toContain('Emma');
  });

  it('does not call a lively but neutral chat the friendzone', () => {
    const r = fz(engagedThread());
    expect(r.verdict).toBe('ambiguous');
  });

  it('counts a good date in', () => {
    const msgs = engagedThread();
    const r = fz(msgs, [date({ at: new Date(NOW.getTime() - 86_400_000).toISOString(), status: 'done', debrief: { vibe: 5, again: 'yes', notes: '', at: NOW.toISOString() } })]);
    expect(r.verdict).toBe('romantic');
    expect(r.clues[0]?.good).toBe(true);
  });

  it('never states feelings as facts', () => {
    const r = fz(fadingThread());
    const all = [r.title, r.detail, r.advice.detail, ...r.clues.map((c) => c.text)].join(' ').toLowerCase();
    expect(all).not.toMatch(/\b(?:loves you|doesn't like you|is not interested)\b/);
  });
});

describe('investment', () => {
  it('sees when the user writes much more', () => {
    const messages = [
      msg('me', 600, 'Hey! I just got back from the most amazing trip to Portugal and I have so many stories to tell you about it'),
      msg('them', 590, 'nice'),
      msg('me', 500, 'We went surfing, ate way too many pastéis and got lost in Lisbon twice, what about your week?'),
      msg('them', 490, 'good'),
      msg('me', 400, 'Glad to hear it! Anything fun planned for the weekend? I was thinking of trying that new ramen place'),
      msg('them', 390, 'not sure'),
    ];
    const r = analyzeInvestment(messages, analyzeSignals(messages, NOW), 'Emma');
    expect(r.verdict).toBe('you_more');
    expect(r.headline).toMatch(/You write \d+× more words than Emma/);
    expect(r.dims.find((d) => d.key === 'words')?.myShare).toBeGreaterThan(0.8);
  });

  it('calls an even conversation balanced', () => {
    const msgs = engagedThread().map((m) => (m.from === 'me' ? { ...m, text: 'Haha that is such a good question! I went hiking with friends, what about you? 😄' } : m));
    const r = analyzeInvestment(msgs, analyzeSignals(msgs, NOW), 'Emma');
    expect(r.verdict).toBe('balanced');
  });

  it('needs a few messages on each side', () => {
    const msgs = [msg('me', 5, 'hi'), msg('them', 4, 'hey')];
    expect(analyzeInvestment(msgs, analyzeSignals(msgs, NOW), 'Emma').verdict).toBe('unknown');
  });
});

describe('flags', () => {
  const flags = (messages: Message[], dates = [] as ReturnType<typeof date>[]) => detectFlags(person(messages), analyzeSignals(messages, NOW), dates);

  it('puts a money request first', () => {
    const f = flags([msg('me', 50, 'Salut'), msg('them', 40, 'Tu pourrais me faire un virement ? Envoie-moi 300 stp, je te rembourse'), msg('me', 30, 'Euh'), msg('them', 20, 'Ou une carte cadeau')]);
    expect(f[0]?.id).toBe('money');
    expect(f[0]?.kind).toBe('red');
    expect(f[0]?.quote).toBeTruthy();
  });

  it('spots breadcrumbing: short comebacks after silences, never a plan', () => {
    const day = 1440;
    const f = flags([
      msg('me', 14 * day, 'Hey, how was your weekend? Did you end up going to the lake?'),
      msg('them', 13 * day, 'hey'),
      msg('me', 13 * day - 30, 'Haha just hey? Tell me more!'),
      msg('them', 10 * day, 'lol'),
      msg('me', 10 * day - 20, 'Want to grab a coffee sometime this week?'),
      msg('them', 6 * day, 'haha cute'),
      msg('me', 6 * day - 10, 'Is that a yes?'),
      msg('them', 2 * day, 'hey you'),
    ]);
    expect(f.map((x) => x.id)).toContain('breadcrumbing');
  });

  it('spots hot and cold replies', () => {
    const h = 60;
    const f = flags([
      msg('me', 200 * h, 'a?'),
      msg('them', 200 * h - 10, 'quick reply here'),
      msg('me', 190 * h, 'b?'),
      msg('them', 150 * h, 'after a long while'),
      msg('me', 140 * h, 'c?'),
      msg('them', 140 * h - 5, 'fast again'),
      msg('me', 120 * h, 'd?'),
      msg('them', 80 * h, 'slow again'),
      msg('me', 70 * h, 'e?'),
      msg('them', 70 * h - 3, 'fast'),
    ]);
    expect(f.map((x) => x.id)).toContain('hot_cold');
  });

  it('spots mostly late-night messages', () => {
    const msgs: Message[] = [];
    for (let d = 10; d < 17; d++) {
      msgs.push(at('me', d, 22, 30, 'still up?'));
      msgs.push(at('them', d, 23, 10, 'yeah, can’t sleep, you?'));
    }
    const f = detectFlags(person(msgs), analyzeSignals(msgs, NOW), []);
    expect(f.map((x) => x.id)).toContain('late_night');
  });

  it('gives green flags to an engaged conversation', () => {
    const f = flags(engagedThread());
    const ids = f.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(['curious', 'consistent', 'long_replies']));
    expect(f.every((x) => x.kind === 'green')).toBe(true);
  });

  it('counts dodged invitations', () => {
    const f = flags([
      msg('me', 900, 'On se voit samedi ?'),
      msg('them', 890, 'pas dispo'),
      msg('me', 700, 'Un café la semaine prochaine ?'),
      msg('them', 690, 'on verra'),
      msg('me', 600, 'ok'),
      msg('them', 590, 'bonne soirée'),
    ]);
    const dodging = f.find((x) => x.id === 'dodging');
    expect(dodging?.detail).toContain('2');
  });
});

describe('best time', () => {
  it('maps hours to parts of the day', () => {
    expect(slotOf(new Date(2026, 0, 1, 7))).toBe('morning');
    expect(slotOf(new Date(2026, 0, 1, 12))).toBe('lunch');
    expect(slotOf(new Date(2026, 0, 1, 19))).toBe('evening');
    expect(slotOf(new Date(2026, 0, 1, 23))).toBe('night');
    expect(slotOf(new Date(2026, 0, 1, 1))).toBe('night');
    expect(slotOf(new Date(2026, 0, 1, 3))).toBe('late');
  });

  it('picks the part of the day they answer fastest', () => {
    const msgs: Message[] = [];
    for (let d = 10; d < 14; d++) {
      msgs.push(at('me', d, 9, 0, 'morning hi'));
      msgs.push(at('them', d, 13, 0, 'answer hours later'));
      msgs.push(at('me', d, 19, 0, 'evening hi'));
      msgs.push(at('them', d, 19, 12, 'quick answer'));
    }
    const r = analyzeBestTime(msgs, 'Emma', new Date(2026, 8, 20, 19, 30));
    expect(r.best).toBe('evening');
    expect(r.reason).toBe('fastest');
    expect(r.isNow).toBe(true);
    expect(r.detail).toContain('12 min');
  });

  it('needs real times', () => {
    const msgs = engagedThread().map((m) => ({ ...m, timeKnown: false }));
    expect(analyzeBestTime(msgs, 'Emma', NOW).best).toBeNull();
  });
});

describe('double-text guard', () => {
  it('says nothing when it is the user’s turn', () => {
    const s = analyzeSignals(engagedThread(), NOW);
    expect(doubleTextAdvice(s, 'Emma').state).toBe('none');
  });

  it('asks to wait right after a message, then allows a light nudge', () => {
    const recent = [msg('them', 600, 'hey'), msg('me', 120, 'How was your day?')];
    const wait = doubleTextAdvice(analyzeSignals(recent, NOW), 'Emma');
    expect(wait.state).toBe('wait');
    expect(wait.waitHours).toBeGreaterThan(0);
    const old = [msg('them', 4000, 'hey'), msg('me', 3000, 'How was your day?')];
    expect(doubleTextAdvice(analyzeSignals(old, NOW), 'Emma').state).toBe('nudge_ok');
  });

  it('says stop after three unanswered messages', () => {
    const s = analyzeSignals([msg('them', 9000, 'hey'), msg('me', 8000, 'a'), msg('me', 6000, 'b'), msg('me', 3000, 'c')], NOW);
    const r = doubleTextAdvice(s, 'Emma');
    expect(r.state).toBe('stop');
    expect(r.detail).toContain('3');
  });

  it('still warns without times (screenshots)', () => {
    const s = analyzeSignals([msg('them', 30, 'hey', false), msg('me', 20, 'hi', false)], NOW);
    expect(doubleTextAdvice(s, 'Emma').state).toBe('wait');
  });

  it('waits 12 h to 3 days before a nudge', () => {
    expect(nudgeAfterHours(5)).toBe(12);
    expect(nudgeAfterHours(10 * 60)).toBe(30);
    expect(nudgeAfterHours(5 * 24 * 60)).toBe(72);
  });
});

describe('date readiness', () => {
  it('says now when they propose and the energy is there', () => {
    const msgs = [...engagedThread(), msg('them', 5, 'Haha we should grab a drink this weekend, are you free?')];
    const p = person(msgs);
    const s = analyzeSignals(msgs, NOW);
    const r = dateReadiness(p, s, analyzeFriendzone(p, s, []), [], NOW);
    expect(r.level).toBe('now');
    expect(r.reasons[0]?.good).toBe(true);
  });

  it('says not yet for a fading chat with dodged invitations', () => {
    const msgs = fadingThread();
    const p = person(msgs);
    const s = analyzeSignals(msgs, NOW);
    const r = dateReadiness(p, s, analyzeFriendzone(p, s, []), [], NOW);
    expect(r.level).toBe('not_yet');
  });

  it('knows when a date is already planned', () => {
    const msgs = engagedThread();
    const p = person(msgs);
    const s = analyzeSignals(msgs, NOW);
    const r = dateReadiness(p, s, analyzeFriendzone(p, s, []), [date({ at: new Date(NOW.getTime() + 86_400_000).toISOString() })], NOW);
    expect(r.level).toBe('planned');
  });
});

describe('topics', () => {
  it('recognises topics without false friends', () => {
    expect(topicsIn('Tu fais quoi au taf ?')).toContain('work');
    expect(topicsIn("C'est facile")).not.toContain('studies');
    expect(topicsIn('Je reviens rapidement')).toEqual([]);
    expect(topicsIn('On part au Japon cet été')).toContain('travel');
    expect(topicsIn('Of course!')).toEqual([]);
  });

  it('finds what makes them light up', () => {
    const msgs: Message[] = [];
    for (let i = 0; i < 4; i++) {
      msgs.push(msg('me', 1000 - i * 100, 'Tu voyages bientôt ?'));
      msgs.push(msg('them', 990 - i * 100, 'Oui !! Je pars au Japon en avril, j’ai trop hâte de voir Kyoto et de manger des ramens, et toi tu voyages ? 😍'));
      msgs.push(msg('me', 950 - i * 100, 'Et le boulot ça va ?'));
      msgs.push(msg('them', 940 - i * 100, 'bof'));
    }
    const r = analyzeTopics(msgs);
    expect(r.ready).toBe(true);
    expect(r.hot[0]?.id).toBe('travel');
    expect(r.cold[0]?.id).toBe('work');
  });
});

describe('radar and ranking', () => {
  it('ranks the most interested first and the too-new last', () => {
    const hot = person([...engagedThread(), msg('them', 3, 'On se voit ce week-end ? 😘')], { id: 'hot', name: 'Ana' });
    const cold = person(fadingThread(), { id: 'cold', name: 'Bo' });
    const fresh = person([], { id: 'new', name: 'Cy' });
    const ranked = rankPeople(readAll([fresh, cold, hot], [], NOW), [], NOW);
    expect(ranked.map((r) => r.reading.person.id)).toEqual(['hot', 'cold', 'new']);
    expect(ranked[2]?.radar.score).toBeNull();
  });

  it('leaves examples out once real people are there', () => {
    const real = person(engagedThread(), { id: 'real' });
    const sample = person(engagedThread(), { id: 'sample', isSample: true });
    expect(rankPeople(readAll([real, sample], [], NOW), [], NOW).map((r) => r.reading.person.id)).toEqual(['real']);
    expect(rankPeople(readAll([sample], [], NOW), [], NOW)).toHaveLength(1);
  });

  it('lists red flags across people, safety first', () => {
    const scam = person([msg('me', 50, 'Salut'), msg('them', 40, 'Prête-moi 200 € stp'), msg('me', 30, 'Pourquoi ?'), msg('them', 20, 'urgent')], { id: 's', name: 'Zed' });
    const ranked = rankPeople(readAll([person(fadingThread()), scam], [], NOW), [], NOW);
    expect(radarAlerts(ranked)[0]?.flag.id).toBe('money');
  });

  it('reads an empty person without throwing', () => {
    const r = readRadar(readPerson(person([]), [], NOW), [], NOW);
    expect(r.friendzone.verdict).toBe('unknown');
    expect(r.investment.verdict).toBe('unknown');
    expect(r.flags).toEqual([]);
    expect(r.doubleText.state).toBe('none');
    expect(r.ready.level).toBe('unknown');
    expect(r.topics.ready).toBe(false);
  });
});

describe('month in review', () => {
  const sept = new Date(2026, 8, 1);
  it('counts the month’s messages, dates and favourite emoji', () => {
    const msgs = [at('me', 5, 20, 0, 'Salut 😂'), at('them', 5, 20, 5, 'Hey'), at('me', 6, 20, 0, 'Haha 😂😂'), at('me', 7, 20, 0, 'Ok 🔥'), at('them', 7, 21, 0, 'Top')];
    const p = person(msgs, { createdAt: new Date(2026, 8, 4).toISOString() });
    const w = buildWrapped([p], [date({ at: new Date(2026, 8, 12, 19).toISOString(), status: 'done' })], [{ createdAt: new Date(2026, 8, 6).toISOString() }], sept);
    expect(w.sent).toBe(3);
    expect(w.received).toBe(2);
    expect(w.conversations).toBe(1);
    expect(w.newPeople).toBe(1);
    expect(w.dates).toBe(1);
    expect(w.streak).toBe(3);
    expect(w.topEmoji).toBe('😂');
    expect(w.topPerson?.name).toBe('Emma');
    expect(w.filHelps).toBe(1);
    expect(w.label).toBe('September 2026');
    const share = wrappedShareText(w);
    expect(share).toContain('3 messages sent');
    expect(share).not.toContain('Emma');
  });

  it('is empty for a month with nothing, and lists months back to the first message', () => {
    const p = person([at('me', 5, 20, 0, 'Salut')], { createdAt: new Date(2026, 8, 4).toISOString() });
    expect(buildWrapped([p], [], [], new Date(2026, 6, 1)).hasData).toBe(false);
    // Fil's help alone (a message decoded, nobody added): still nothing to show.
    const help = [{ createdAt: new Date(2026, 6, 3).toISOString() }];
    expect(buildWrapped([p], [], help, new Date(2026, 6, 1))).toMatchObject({ hasData: false, filHelps: 1 });
    const months = wrappedMonths([p], [], new Date(2026, 10, 15));
    expect(months.map((m) => m.getMonth())).toEqual([10, 9, 8]);
  });
});
