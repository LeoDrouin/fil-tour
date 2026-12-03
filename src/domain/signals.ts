/**
 * Conversation intelligence — a transparent, on-device signals engine.
 *
 * Everything here is a heuristic reading of observable behaviour (timing,
 * length, questions, warmth markers). None of it is presented as truth: the
 * UI always frames these as "signals suggest…".
 */
import type { Message, Momentum, Speaker } from './types';
import { clamp, enthusiasm, flirtScore, hasQuestion, mean, median, wordCount } from './text';
import { durationLabel, HOUR, MINUTE } from '@/utils/time';
import { labels, t } from '@/i18n';

export type MetricKey = 'engagement' | 'momentum' | 'reciprocity' | 'curiosity' | 'warmth' | 'flirt' | 'responsiveness' | 'initiative';
export type Trend = 'up' | 'down' | 'flat';
export type Health = 'new' | 'thriving' | 'healthy' | 'steady' | 'fading' | 'quiet';

export interface Metric {
  key: MetricKey;
  label: string;
  /** 0..100, or null when there is not enough evidence. */
  value: number | null;
  trend: Trend | null;
  note: string;
}

export interface ConversationSignals {
  count: number;
  theirCount: number;
  myCount: number;
  /** Enough real timestamps for time-based signals. */
  timed: boolean;
  lastAt: string | null;
  lastFrom: Speaker | null;
  /** Hours since the last message (only when its time is known). */
  silenceHours: number | null;
  /** Who is expected to write next. */
  whoseTurn: Speaker | null;
  /** How many of my messages in a row end the conversation. */
  myTrailing: number;
  theirReplyMins: number | null;
  myReplyMins: number | null;
  replyTrend: 'faster' | 'slower' | 'stable' | null;
  theirAvgWords: number;
  myAvgWords: number;
  lengthTrend: 'longer' | 'shorter' | 'stable' | null;
  theirQuestionRate: number;
  myQuestionRate: number;
  questionTrend: 'more' | 'fewer' | 'stable' | null;
  /** Their share of conversation (re)starts, 0..1. */
  initiativeShare: number | null;
  /** Their questions still waiting for my answer. */
  unansweredFromThem: string[];
  /** My last message asked something and has not been answered yet. */
  myOpenQuestion: string | null;
  metrics: Record<MetricKey, Metric>;
  /** Their engagement over the conversation, oldest first, 0..100. */
  series: number[];
  momentum: Momentum | null;
  health: Health;
}

const SESSION_GAP = 6 * HOUR;

/** How much one of their messages gives: length, a question, warmth. 0..1. */
export function perMessageEngagement(m: Message): number {
  const words = clamp(wordCount(m.text) / 14);
  const q = hasQuestion(m.text) ? 1 : 0;
  const warm = enthusiasm(m.text) / 3;
  return words * 0.45 + q * 0.3 + warm * 0.25;
}

/** Splits a series into an earlier and a recent part (needs at least 4 points). */
function splitRecent<T>(items: T[]): { earlier: T[]; recent: T[] } {
  if (items.length < 4) return { earlier: [], recent: items };
  const cut = Math.max(2, Math.round(items.length * 0.4));
  return { earlier: items.slice(0, items.length - cut), recent: items.slice(items.length - cut) };
}

function compare(earlier: number, recent: number, tolerance: number): 'up' | 'down' | 'flat' {
  if (recent > earlier * (1 + tolerance)) return 'up';
  if (recent < earlier * (1 - tolerance)) return 'down';
  return 'flat';
}

function extractQuestion(text: string): string {
  const parts = text.split(/(?<=[.!?])\s+/);
  const q = parts.filter((p) => p.includes('?'));
  return (q.length ? q.join(' ') : text).trim();
}

function replyScore(mins: number): number {
  if (mins <= 30) return 1;
  if (mins <= 120) return 0.8;
  if (mins <= 480) return 0.6;
  if (mins <= 1440) return 0.4;
  if (mins <= 2880) return 0.25;
  return 0.12;
}

function weighted(parts: { value: number | null; weight: number }[]): number | null {
  const valid = parts.filter((p): p is { value: number; weight: number } => p.value !== null);
  const total = valid.reduce((a, p) => a + p.weight, 0);
  if (total === 0) return null;
  return valid.reduce((a, p) => a + p.value * p.weight, 0) / total;
}

export function analyzeSignals(input: Message[], now: Date): ConversationSignals {
  const messages = [...input].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  const theirs = messages.filter((m) => m.from === 'them');
  const mine = messages.filter((m) => m.from === 'me');
  const last = messages[messages.length - 1] ?? null;
  const timedCount = messages.filter((m) => m.timeKnown).length;
  const timed = messages.length >= 2 && timedCount / messages.length >= 0.6;

  // ---- Timing -------------------------------------------------------
  const theirDelays: number[] = [];
  const myDelays: number[] = [];
  const sessionStarts: Speaker[] = [];
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    if (!prev) {
      sessionStarts.push(m.from);
      return;
    }
    if (!(m.timeKnown && prev.timeKnown)) return;
    const gap = new Date(m.at).getTime() - new Date(prev.at).getTime();
    // Breaking a silence counts as initiative only when the sender was not simply
    // answering: a late reply to their message is a reply, not a fresh start.
    if (gap > SESSION_GAP && prev.from === m.from) sessionStarts.push(m.from);
    if (prev.from !== m.from) {
      (m.from === 'them' ? theirDelays : myDelays).push(gap / MINUTE);
    }
  });

  const theirReplyMins = timed ? median(theirDelays) : null;
  const myReplyMins = timed ? median(myDelays) : null;

  let replyTrend: ConversationSignals['replyTrend'] = null;
  if (timed && theirDelays.length >= 4) {
    const { earlier, recent } = splitRecent(theirDelays);
    if (earlier.length) {
      const e = median(earlier) ?? 0;
      const r = median(recent) ?? 0;
      // Needs both a relative and an absolute change: 30 min → 1 h is noise.
      const dir = compare(e, r, 0.6);
      const meaningful = Math.abs(r - e) >= 120;
      replyTrend = meaningful && dir === 'up' ? 'slower' : meaningful && dir === 'down' ? 'faster' : 'stable';
    }
  }

  const silenceHours = last && last.timeKnown ? Math.max(0, (now.getTime() - new Date(last.at).getTime()) / HOUR) : null;
  const whoseTurn: Speaker | null = last ? (last.from === 'them' ? 'me' : 'them') : null;

  let myTrailing = 0;
  for (let i = messages.length - 1; i >= 0 && messages[i]?.from === 'me'; i--) myTrailing++;

  // ---- Content ------------------------------------------------------
  const theirWords = theirs.map((m) => wordCount(m.text));
  const myWords = mine.map((m) => wordCount(m.text));
  const theirAvgWords = mean(theirWords);
  const myAvgWords = mean(myWords);

  let lengthTrend: ConversationSignals['lengthTrend'] = null;
  const lw = splitRecent(theirWords);
  if (lw.earlier.length) {
    const dir = compare(mean(lw.earlier), mean(lw.recent), 0.3);
    lengthTrend = dir === 'up' ? 'longer' : dir === 'down' ? 'shorter' : 'stable';
  }

  const theirQ = theirs.map((m) => (hasQuestion(m.text) ? 1 : 0));
  const theirQuestionRate = mean(theirQ);
  const myQuestionRate = mean(mine.map((m) => (hasQuestion(m.text) ? 1 : 0)));
  let questionTrend: ConversationSignals['questionTrend'] = null;
  const lq = splitRecent(theirQ);
  if (lq.earlier.length) {
    const e = mean(lq.earlier);
    const r = mean(lq.recent);
    // A couple of statements in a row is normal; only a clear shift counts.
    questionTrend = r > e + 0.25 ? 'more' : r < e - 0.25 ? 'fewer' : 'stable';
  }

  const theirStarts = sessionStarts.filter((s) => s === 'them').length;
  const initiativeShare = sessionStarts.length >= 3 ? theirStarts / sessionStarts.length : null;
  const lastIsTheirQuestion = !!last && last.from === 'them' && hasQuestion(last.text);

  // Their questions after my last message are waiting for me.
  const unansweredFromThem: string[] = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || m.from === 'me') break;
    if (hasQuestion(m.text)) unansweredFromThem.unshift(extractQuestion(m.text));
  }
  const myOpenQuestion = last && last.from === 'me' && hasQuestion(last.text) ? extractQuestion(last.text) : null;

  // ---- Scores -------------------------------------------------------
  const theirEng = theirs.map(perMessageEngagement);
  const { earlier: eEarly, recent: eRecent } = splitRecent(theirEng);
  const engagementTrend: Trend | null = eEarly.length ? compare(mean(eEarly), mean(eRecent), 0.18) : null;

  const reciprocity = theirs.length && mine.length ? clamp(theirAvgWords / Math.max(myAvgWords, 1) / 1.1) : null;
  const curiosity = theirs.length ? clamp(theirQuestionRate / 0.4) : null;
  const warmth = theirs.length ? clamp(mean(theirs.map((m) => enthusiasm(m.text))) / 1.2) : null;
  const flirt = theirs.length ? clamp(mean(theirs.map((m) => flirtScore(m.text))) / 0.6) : null;
  const responsiveness = theirReplyMins !== null ? replyScore(theirReplyMins) : null;
  const initiative = initiativeShare !== null ? clamp(initiativeShare / 0.5) : null;

  const engagementRaw = weighted([
    { value: reciprocity, weight: 0.3 },
    { value: curiosity, weight: 0.25 },
    { value: warmth, weight: 0.2 },
    { value: responsiveness, weight: 0.15 },
    { value: initiative, weight: 0.1 },
  ]);
  const enoughForScores = theirs.length >= 2;
  // Few messages say little: the score starts near the middle and only reaches
  // its full value once there are enough of their messages to trust it.
  const confidence = Math.min(1, theirs.length / 6);
  const engagement = enoughForScores && engagementRaw !== null ? Math.round(50 + (engagementRaw * 100 - 50) * confidence) : null;

  let momentumScore: number | null = null;
  if (theirs.length >= 3) {
    // Current energy sets the baseline; direction of change moves it.
    let m = 30 + (engagement ?? 50) * 0.3;
    if (eEarly.length) m += Math.max(-12, Math.min(12, (mean(eRecent) - mean(eEarly)) * 60));
    if (replyTrend === 'faster') m += 8;
    if (replyTrend === 'slower') m -= 12;
    if (lengthTrend === 'longer') m += 6;
    if (lengthTrend === 'shorter') m -= 9;
    if (questionTrend === 'fewer') m -= 6;
    if (questionTrend === 'more') m += 5;
    if (whoseTurn === 'them' && silenceHours !== null) {
      const typical = Math.max(24, ((theirReplyMins ?? 240) / 60) * 3);
      if (silenceHours > typical) m -= Math.min(32, 12 + (silenceHours - typical) / 12);
    }
    if (myTrailing >= 2) m -= 6 * (myTrailing - 1);
    // They just asked something and are waiting on you: the ball is rolling.
    if (lastIsTheirQuestion && (silenceHours === null || silenceHours < 48)) m += 6;
    momentumScore = Math.round(clamp(m, 0, 100));
  }

  let momentum: Momentum | null = null;
  if (momentumScore !== null) {
    momentum = momentumScore >= 62 ? 'rising' : momentumScore >= 42 ? 'steady' : momentumScore >= 25 ? 'cooling' : 'stalled';
  }

  // Series: their engagement per chunk, oldest first.
  const chunks = Math.min(6, Math.max(1, Math.floor(theirEng.length / 2)));
  const series: number[] = [];
  if (theirEng.length >= 2) {
    const size = theirEng.length / chunks;
    for (let c = 0; c < chunks; c++) {
      const slice = theirEng.slice(Math.floor(c * size), Math.floor((c + 1) * size));
      series.push(Math.round(mean(slice) * 100));
    }
  }

  let health: Health = 'steady';
  if (messages.length < 4 || theirs.length < 2) health = 'new';
  else if (whoseTurn === 'them' && silenceHours !== null && silenceHours > 24 * 5) health = 'quiet';
  else if ((engagement ?? 0) >= 68 && (momentumScore ?? 50) >= 45) health = 'thriving';
  else if ((momentumScore ?? 50) < 35 && (engagement ?? 0) < 65) health = 'fading';
  else if ((engagement ?? 0) >= 52) health = 'healthy';

  const pct = (v: number | null) => (v === null ? null : Math.round(v * 100));
  const trendOf = (t: 'faster' | 'slower' | 'longer' | 'shorter' | 'more' | 'fewer' | 'stable' | null): Trend | null => {
    if (t === null) return null;
    if (t === 'faster' || t === 'longer' || t === 'more') return 'up';
    if (t === 'slower' || t === 'shorter' || t === 'fewer') return 'down';
    return 'flat';
  };

  const metrics: Record<MetricKey, Metric> = {
    engagement: {
      key: 'engagement',
      label: t('metric.engagement'),
      value: engagement,
      trend: engagementTrend,
      note:
        engagement === null
          ? t('metric.engagement.none')
          : engagement >= 65
            ? t('metric.engagement.high')
            : engagement >= 45
              ? t('metric.engagement.mid')
              : t('metric.engagement.low'),
    },
    momentum: {
      key: 'momentum',
      label: t('metric.momentum'),
      value: momentumScore,
      trend: momentum === 'rising' ? 'up' : momentum === 'cooling' || momentum === 'stalled' ? 'down' : momentum ? 'flat' : null,
      note:
        momentum === null
          ? t('metric.momentum.none')
          : momentum === 'rising'
            ? t('metric.momentum.rising')
            : momentum === 'steady'
              ? t('metric.momentum.steady')
              : momentum === 'cooling'
                ? t('metric.momentum.cooling')
                : t('metric.momentum.stalled'),
    },
    reciprocity: {
      key: 'reciprocity',
      label: t('metric.reciprocity'),
      value: pct(reciprocity),
      trend: trendOf(lengthTrend),
      note:
        reciprocity === null
          ? t('metric.reciprocity.none')
          : theirAvgWords >= myAvgWords * 0.9
            ? t('metric.reciprocity.high')
            : t('metric.reciprocity.low'),
    },
    curiosity: {
      key: 'curiosity',
      label: t('metric.curiosity'),
      value: pct(curiosity),
      trend: trendOf(questionTrend),
      note:
        curiosity === null
          ? t('metric.noReplies')
          : theirQuestionRate >= 0.3
            ? t('metric.curiosity.high')
            : t('metric.curiosity.low'),
    },
    warmth: {
      key: 'warmth',
      label: t('metric.warmth'),
      value: pct(warmth),
      trend: null,
      note: warmth === null ? t('metric.noReplies') : warmth >= 0.5 ? t('metric.warmth.high') : t('metric.warmth.low'),
    },
    flirt: {
      key: 'flirt',
      label: t('metric.flirt'),
      value: pct(flirt),
      trend: null,
      note: flirt === null ? t('metric.noReplies') : flirt >= 0.4 ? t('metric.flirt.high') : t('metric.flirt.low'),
    },
    responsiveness: {
      key: 'responsiveness',
      label: t('metric.responsiveness'),
      value: pct(responsiveness),
      trend: replyTrend === 'faster' ? 'up' : replyTrend === 'slower' ? 'down' : replyTrend === 'stable' ? 'flat' : null,
      note:
        theirReplyMins === null
          ? t('metric.responsiveness.none')
          : t('metric.responsiveness.value', { time: formatMins(theirReplyMins) }),
    },
    initiative: {
      key: 'initiative',
      label: t('metric.initiative'),
      value: pct(initiative),
      trend: null,
      note:
        initiativeShare === null
          ? t('metric.initiative.none')
          : initiativeShare >= 0.4
            ? t('metric.initiative.high')
            : t('metric.initiative.low'),
    },
  };

  return {
    count: messages.length,
    theirCount: theirs.length,
    myCount: mine.length,
    timed,
    lastAt: last?.at ?? null,
    lastFrom: last?.from ?? null,
    silenceHours,
    whoseTurn,
    myTrailing,
    theirReplyMins,
    myReplyMins,
    replyTrend,
    theirAvgWords,
    myAvgWords,
    lengthTrend,
    theirQuestionRate,
    myQuestionRate,
    questionTrend,
    initiativeShare,
    unansweredFromThem,
    myOpenQuestion,
    metrics,
    series,
    momentum,
    health,
  };
}

export function formatMins(mins: number): string {
  return durationLabel(mins / 60);
}

export const HEALTH_LABEL: Record<Health, string> = labels({
  new: 'health.new',
  thriving: 'health.thriving',
  healthy: 'health.healthy',
  steady: 'health.steady',
  fading: 'health.fading',
  quiet: 'health.quiet',
});

/** Plain-language formula behind each score, shown on the Reading screen. */
export const METRIC_HOW: Record<MetricKey, string> = labels({
  engagement: 'metric.how.engagement',
  momentum: 'metric.how.momentum',
  reciprocity: 'metric.how.reciprocity',
  curiosity: 'metric.how.curiosity',
  warmth: 'metric.how.warmth',
  flirt: 'metric.how.flirt',
  responsiveness: 'metric.how.responsiveness',
  initiative: 'metric.how.initiative',
});
