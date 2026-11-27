/**
 * Insights — patterns across the user's dating life. Descriptive and kind:
 * observations with a suggestion, never a grade.
 */
import type { DatePlan, StylePrefs } from './types';
import type { PersonReading } from './reading';
import { hasQuestion, mean, median, wordCount } from './text';
import { formatMins } from './signals';
import { rate, replyOutcomes, worksBest } from './outcomes';
import { DAY } from '@/utils/time';
import type { Tone } from '@/design/colors';
import { t, tn } from '@/i18n';

export interface Stat {
  key: string;
  label: string;
  value: string;
  hint: string;
}

export interface Pattern {
  id: string;
  title: string;
  detail: string;
  tone: Tone;
}

export interface Insights {
  hasData: boolean;
  stats: Stat[];
  funnel: { label: string; value: number }[];
  topEngaged: { personId: string; name: string; engagement: number }[];
  patterns: Pattern[];
  /** Fil's single-sentence summary. */
  filTake: string;
  weekActivity: number[];
}

export function buildInsights(readings: PersonReading[], dates: DatePlan[], style: StylePrefs, now: Date): Insights {
  const real = readings.filter((r) => !r.person.isSample || readings.length === 1);
  const all = real.length ? real : readings;
  const weekAgo = now.getTime() - 7 * DAY;

  const messagesThisWeek = all.reduce((acc, r) => acc + r.person.messages.filter((m) => m.from === 'me' && m.timeKnown && new Date(m.at).getTime() > weekAgo).length, 0);
  const newThisWeek = all.filter((r) => new Date(r.person.createdAt).getTime() > weekAgo).length;
  // Only dates with people counted here, so "Dated" can never exceed "Matched".
  const ids = new Set(all.map((r) => r.person.id));
  const known = dates.filter((d) => ids.has(d.personId));
  const plannedDates = known.filter((d) => d.status !== 'cancelled');
  const peopleWithDate = new Set(plannedDates.map((d) => d.personId));
  const conversion = all.length ? Math.round((all.filter((r) => peopleWithDate.has(r.person.id)).length / all.length) * 100) : 0;
  const lost = all.filter((r) => r.stage === 'quiet' || r.person.archived).length;

  const theirReply = all.map((r) => r.signals.theirReplyMins).filter((v): v is number => v !== null);
  const myReply = all.map((r) => r.signals.myReplyMins).filter((v): v is number => v !== null);

  const stats: Stat[] = [
    { key: 'sent', label: t('insights.stat.sent'), value: String(messagesThisWeek), hint: t('insights.stat.sentHint') },
    { key: 'new', label: t('insights.stat.new'), value: String(newThisWeek), hint: t('insights.stat.newHint') },
    { key: 'dates', label: t('insights.stat.dates'), value: String(plannedDates.length), hint: t('insights.stat.datesHint', { count: known.filter((d) => d.status === 'done').length }) },
    { key: 'conversion', label: t('insights.stat.conversion'), value: `${conversion}%`, hint: t('insights.stat.conversionHint') },
    {
      key: 'yourPace',
      label: t('insights.stat.pace'),
      value: myReply.length ? formatMins(median(myReply) ?? 0) : '—',
      hint: theirReply.length ? t('insights.stat.paceTheirs', { time: formatMins(median(theirReply) ?? 0) }) : t('insights.stat.paceNone'),
    },
    { key: 'lost', label: t('insights.stat.lost'), value: String(lost), hint: t('insights.stat.lostHint') },
  ];

  const funnel = [
    { label: t('insights.funnel.matched'), value: all.length },
    { label: t('insights.funnel.talking'), value: all.filter((r) => r.signals.theirCount >= 2).length },
    { label: t('insights.funnel.engaged'), value: all.filter((r) => (r.signals.metrics.engagement.value ?? 0) >= 55).length },
    { label: t('insights.funnel.dated'), value: peopleWithDate.size },
  ];

  const topEngaged = all
    .filter((r) => r.signals.metrics.engagement.value !== null && !r.person.archived)
    .map((r) => ({ personId: r.person.id, name: r.person.name, engagement: r.signals.metrics.engagement.value ?? 0 }))
    .sort((a, b) => b.engagement - a.engagement)
    .slice(0, 3);

  const patterns: Pattern[] = [];

  // Openers: questions vs statements.
  const openers = all
    .map((r) => {
      const msgs = [...r.person.messages].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
      const first = msgs[0];
      if (!first || first.from !== 'me') return null;
      const reply = msgs.find((m) => m.from === 'them');
      return { question: hasQuestion(first.text), replyWords: reply ? wordCount(reply.text) : 0, replied: !!reply };
    })
    .filter((o): o is { question: boolean; replyWords: number; replied: boolean } => o !== null);
  const qOpeners = openers.filter((o) => o.question);
  const sOpeners = openers.filter((o) => !o.question);
  if (qOpeners.length >= 2 && sOpeners.length >= 2) {
    const q = mean(qOpeners.map((o) => o.replyWords));
    const st = mean(sOpeners.map((o) => o.replyWords));
    patterns.push(
      q > st * 1.2
        ? { id: 'openers', title: t('insights.pattern.qOpeners'), detail: t('insights.pattern.qOpenersDetail', { pct: Math.round((q / Math.max(st, 1) - 1) * 100) }), tone: 'positive' }
        : { id: 'openers', title: t('insights.pattern.statements'), detail: t('insights.pattern.statementsDetail'), tone: 'primary' },
    );
  }

  // Double texting.
  const doubleTexts = all.filter((r) => r.signals.myTrailing >= 2).length;
  if (doubleTexts >= 2) {
    patterns.push({ id: 'double', title: t('insights.pattern.double'), detail: t('insights.pattern.doubleDetail', { count: doubleTexts }), tone: 'warning' });
  }

  // Message length balance.
  const overWriting = all.filter((r) => r.signals.theirCount >= 3 && r.signals.myAvgWords > r.signals.theirAvgWords * 1.8).length;
  if (overWriting >= 2) {
    patterns.push({ id: 'length', title: t('insights.pattern.length'), detail: t('insights.pattern.lengthDetail'), tone: 'warning' });
  }

  // Questions.
  const lowCuriosityMe = all.filter((r) => r.signals.myCount >= 5 && r.signals.myQuestionRate < 0.15).length;
  if (lowCuriosityMe >= 2) {
    patterns.push({ id: 'curiosity', title: t('insights.pattern.curiosity'), detail: t('insights.pattern.curiosityDetail'), tone: 'primary' });
  }

  // Dates.
  const goodDates = known.filter((d) => d.debrief && d.debrief.vibe >= 4).length;
  if (goodDates > 0) {
    patterns.push({ id: 'dates', title: tn('insights.pattern.dates_one', 'insights.pattern.dates_other', goodDates), detail: t('insights.pattern.datesDetail'), tone: 'positive' });
  }

  // Style.
  const picks = style.learned.picks;
  const totalPicks = picks.safe + picks.playful + picks.bold;
  if (totalPicks >= 5) {
    const fav = (Object.keys(picks) as (keyof typeof picks)[]).sort((a, b) => picks[b] - picks[a])[0] ?? 'safe';
    const styleName = t(`style.${fav}`);
    patterns.push({ id: 'style', title: t('insights.pattern.style', { style: styleName }), detail: t('insights.pattern.styleDetail', { style: styleName, pct: Math.round((picks[fav] / totalPicks) * 100) }), tone: 'accent' });
  }

  // What happened after Fil's suggestions were sent.
  const outcomes = replyOutcomes(all.map((r) => r.person), now);
  const filRate = rate(outcomes.fil);
  if (filRate !== null) {
    const ownRate = rate(outcomes.own);
    const best = worksBest(outcomes);
    const detail = [
      ownRate !== null ? t('insights.pattern.outcomesOwn', { pct: Math.round(ownRate * 100) }) : null,
      best ? t('insights.pattern.outcomesBest', { style: t(`style.${best}`) }) : t('insights.pattern.outcomesHow'),
    ];
    patterns.push({ id: 'outcomes', title: t('insights.pattern.outcomes', { pct: Math.round(filRate * 100) }), detail: detail.filter(Boolean).join(' '), tone: 'positive' });
  }

  const weekActivity = Array.from({ length: 7 }, (_, i) => {
    const dayStart = new Date(now);
    dayStart.setHours(0, 0, 0, 0);
    const start = dayStart.getTime() - (6 - i) * DAY;
    const end = start + DAY;
    return all.reduce((acc, r) => acc + r.person.messages.filter((m) => { const at = new Date(m.at).getTime(); return m.timeKnown && at >= start && at < end; }).length, 0);
  });

  let filTake = t('insights.take.empty');
  if (all.length > 0) {
    if (topEngaged[0] && topEngaged[0].engagement >= 60) filTake = t('insights.take.warmest', { name: topEngaged[0].name });
    else if (lost > all.length / 2) filTake = t('insights.take.quiet');
    else filTake = t('insights.take.balanced');
  }

  return { hasData: all.length > 0, stats, funnel, topEngaged, patterns, filTake, weekActivity };
}
