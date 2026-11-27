/**
 * Next Move — the single most useful action for a conversation right now.
 * Rule-based and explainable: every recommendation carries its reason.
 */
import type { DatePlan, Person } from './types';
import { DATING_APPS } from './types';
import type { ConversationSignals } from './signals';
import type { GhostAnalysis } from './ghosting';
import { durationLabel } from '@/utils/time';
import { labels, t } from '@/i18n';
import { truncate } from './text';
import { byDateAsc, dateWhenLabel, isLiveDate, isUpcomingDate, needsDebrief as dateNeedsDebrief } from './dateWindow';

export const REPLY_PURPOSES = [
  'reply',
  'question',
  'new_topic',
  'ask_out',
  're_engage',
  'move_platform',
  'confirm_date',
  'follow_up',
] as const;
export type ReplyPurpose = (typeof REPLY_PURPOSES)[number];

export const PURPOSE_LABEL: Record<ReplyPurpose, string> = labels({
  reply: 'purpose.reply',
  question: 'purpose.question',
  new_topic: 'purpose.new_topic',
  ask_out: 'purpose.ask_out',
  re_engage: 'purpose.re_engage',
  move_platform: 'purpose.move_platform',
  confirm_date: 'purpose.confirm_date',
  follow_up: 'purpose.follow_up',
});

export type NextMoveAction =
  | 'start'
  | 'reply_now'
  | 'wait'
  | 'ask_question'
  | 'change_topic'
  | 'suggest_date'
  | 'stop_chasing'
  | 'playful_ping'
  | 're_engage_later'
  | 'move_platform'
  | 'confirm_date'
  | 'debrief'
  | 'follow_up_date';

export type MoveCta =
  | { kind: 'reply'; label: string; purpose: ReplyPurpose }
  | { kind: 'plan_date'; label: string }
  | { kind: 'open_date'; label: string; dateId: string }
  | { kind: 'import'; label: string }
  | { kind: 'archive'; label: string };

export interface NextMove {
  action: NextMoveAction;
  /** Short imperative, shown big. */
  headline: string;
  /** One or two sentences of reasoning, hedged. */
  detail: string;
  confidence: 'low' | 'medium' | 'high';
  /** 0..100, used to rank the home feed. */
  urgency: number;
  cta: MoveCta | null;
}

export const ACTION_LABEL: Record<NextMoveAction, string> = labels({
  start: 'action.start',
  reply_now: 'action.reply_now',
  wait: 'action.wait',
  ask_question: 'action.ask_question',
  change_topic: 'action.change_topic',
  suggest_date: 'action.suggest_date',
  stop_chasing: 'action.stop_chasing',
  playful_ping: 'action.playful_ping',
  re_engage_later: 'action.re_engage_later',
  move_platform: 'action.move_platform',
  confirm_date: 'action.confirm_date',
  debrief: 'action.debrief',
  follow_up_date: 'action.follow_up_date',
});

export function computeNextMove(person: Person, s: ConversationSignals, ghost: GhostAnalysis, dates: DatePlan[], now: Date): NextMove {
  const move = decideNextMove(person, s, ghost, dates, now);
  // Already archived: "Archive for now" would do nothing.
  return person.archived && move.cta?.kind === 'archive' ? { ...move, cta: null } : move;
}

function decideNextMove(
  person: Person,
  s: ConversationSignals,
  ghost: GhostAnalysis,
  dates: DatePlan[],
  now: Date,
): NextMove {
  const name = person.name;
  const nowMs = now.getTime();
  const mine = dates.filter((d) => d.personId === person.id);
  const upcoming = mine.filter((d) => isUpcomingDate(d, now)).sort(byDateAsc)[0];
  const needsDebrief = mine.find((d) => dateNeedsDebrief(d, now));
  const lastDone = mine
    .filter((d) => d.status === 'done')
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())[0];

  if (needsDebrief) {
    return {
      action: 'debrief',
      headline: t('move.debrief.headline', { name }),
      detail: t('move.debrief.detail'),
      confidence: 'high',
      urgency: 88,
      cta: { kind: 'open_date', label: t('move.debrief.cta'), dateId: needsDebrief.id },
    };
  }

  if (upcoming && isLiveDate(upcoming, now)) {
    return {
      action: 'confirm_date',
      headline: t('move.live.headline'),
      detail: t('move.live.detail', { name }),
      confidence: 'high',
      urgency: 84,
      cta: { kind: 'open_date', label: t('move.live.cta'), dateId: upcoming.id },
    };
  }

  if (upcoming) {
    const hoursTo = (new Date(upcoming.at).getTime() - nowMs) / 3600_000;
    if (hoursTo <= 30) {
      return {
        action: 'confirm_date',
        headline: t('move.confirm.headline'),
        detail: t('move.confirm.detail', { when: dateWhenLabel(upcoming, now) }),
        confidence: 'high',
        urgency: 84,
        cta: { kind: 'reply', label: t('move.confirm.cta'), purpose: 'confirm_date' },
      };
    }
  }

  if (lastDone && nowMs - new Date(lastDone.at).getTime() < 3 * 86400_000) {
    const talkedSince = person.messages.some((m) => m.from === 'me' && new Date(m.at).getTime() > new Date(lastDone.at).getTime());
    if (!talkedSince && lastDone.debrief?.again !== 'no') {
      return {
        action: 'follow_up_date',
        headline: t('move.followUp.headline'),
        detail: t('move.followUp.detail'),
        confidence: 'high',
        urgency: 80,
        cta: { kind: 'reply', label: t('move.followUp.cta'), purpose: 'follow_up' },
      };
    }
  }

  if (s.count === 0) {
    return {
      action: 'start',
      headline: t('move.start.headline'),
      detail: t('move.start.detail', { name }),
      confidence: 'high',
      urgency: 30,
      cta: { kind: 'import', label: t('move.start.cta') },
    };
  }

  const engagement = s.metrics.engagement.value ?? 50;
  const onDatingApp = DATING_APPS.includes(person.channel);

  // Their turn is done: it's the user's move.
  if (s.whoseTurn === 'me') {
    const waited = s.silenceHours !== null ? t('move.waited', { name, duration: durationLabel(s.silenceHours) }) : '';
    // After a good date, a few days later is a natural moment to ask for the next one.
    const openForDate = !lastDone || (lastDone.debrief?.again !== 'no' && nowMs - new Date(lastDone.at).getTime() > 4 * 86400_000);
    const readyForDate = engagement >= 60 && s.theirCount >= 6 && s.momentum !== 'stalled' && !upcoming && openForDate;
    const question = s.unansweredFromThem[s.unansweredFromThem.length - 1];
    if (readyForDate) {
      return {
        action: 'suggest_date',
        headline: t('move.askOut.headline', { name }),
        detail: t('move.askOut.detail', { name, waited, tail: question ? t('move.askOut.tailQuestion') : t('move.askOut.tailMomentum') }),
        confidence: engagement >= 72 ? 'high' : 'medium',
        urgency: 82,
        cta: { kind: 'reply', label: t('move.askOut.cta'), purpose: 'ask_out' },
      };
    }
    if (question) {
      return {
        action: 'reply_now',
        headline: t('move.answer.headline'),
        detail: t('move.answer.detail', { name, question: truncate(question, 70), waited }),
        confidence: 'high',
        urgency: 78,
        cta: { kind: 'reply', label: t('move.draftReply'), purpose: 'reply' },
      };
    }
    if (onDatingApp && s.count >= 16 && engagement >= 50) {
      return {
        action: 'move_platform',
        headline: t('move.platform.headline'),
        detail: t('move.platform.detail'),
        confidence: 'medium',
        urgency: 64,
        cta: { kind: 'reply', label: t('move.platform.cta'), purpose: 'move_platform' },
      };
    }
    if (s.lengthTrend === 'shorter' || (s.metrics.curiosity.value !== null && s.metrics.curiosity.value < 25)) {
      return {
        action: 'change_topic',
        headline: t('move.topic.headline'),
        detail: t('move.topic.detail'),
        confidence: 'medium',
        urgency: 66,
        cta: { kind: 'reply', label: t('move.draftReply'), purpose: 'new_topic' },
      };
    }
    return {
      action: 'reply_now',
      headline: t('move.yourMove.headline'),
      detail: t('move.yourMove.detail', { name, waited }),
      confidence: 'medium',
      urgency: 70,
      cta: { kind: 'reply', label: t('move.draftReply'), purpose: 'reply' },
    };
  }

  // The user wrote last: waiting on them.
  const silence = s.silenceHours;
  const typicalH = s.theirReplyMins !== null ? s.theirReplyMins / 60 : 6;

  if (s.myTrailing >= 3 || (s.myTrailing >= 2 && ((silence !== null && silence > 72) || ghost.level === 'high' || ghost.level === 'elevated'))) {
    return {
      action: 'stop_chasing',
      headline: t('move.stop.headline'),
      detail: t('move.stop.detail', { count: s.myTrailing, name }),
      confidence: 'high',
      urgency: 40,
      cta: { kind: 'archive', label: t('move.stop.cta') },
    };
  }

  if (silence === null) {
    return {
      action: 'wait',
      headline: t('move.waitUnknown.headline', { name }),
      detail: t('move.waitUnknown.detail'),
      confidence: 'low',
      urgency: 20,
      cta: { kind: 'import', label: t('move.waitUnknown.cta') },
    };
  }

  if (silence < Math.max(12, typicalH * 2.5)) {
    return {
      action: 'wait',
      headline: t('move.wait.headline'),
      detail:
        s.theirReplyMins !== null
          ? t('move.wait.detailTypical', { duration: durationLabel(silence), name, typical: durationLabel(typicalH) })
          : t('move.wait.detail', { duration: durationLabel(silence) }),
      confidence: 'medium',
      urgency: 15,
      cta: null,
    };
  }

  if (silence < 24 * 6) {
    return {
      action: 'playful_ping',
      headline: t('move.ping.headline'),
      detail: t('move.ping.detail', { duration: durationLabel(silence), name }),
      confidence: 'medium',
      urgency: 55,
      cta: { kind: 'reply', label: t('move.ping.cta'), purpose: 're_engage' },
    };
  }

  return {
    action: 're_engage_later',
    headline: t('move.later.headline'),
    detail: t('move.later.detail', { duration: durationLabel(silence) }),
    confidence: 'low',
    urgency: 30,
    cta: { kind: 'reply', label: t('move.later.cta'), purpose: 're_engage' },
  };
}
