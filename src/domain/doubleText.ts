/**
 * Double-text guard: when the user's last message has no answer yet, how long
 * to wait before writing again, and when to stop.
 */
import type { ConversationSignals } from './signals';
import { formatMins } from './signals';
import { clamp } from './text';
import { durationLabel } from '@/utils/time';
import { t } from '@/i18n';

export type DoubleTextState = 'none' | 'wait' | 'nudge_ok' | 'stop';

export interface DoubleText {
  state: DoubleTextState;
  /** How many of the user's messages in a row are waiting. */
  pending: number;
  /** Hours left before a light nudge is fine, when known. */
  waitHours: number | null;
  title: string;
  detail: string;
}

const NONE: DoubleText = { state: 'none', pending: 0, waitHours: null, title: '', detail: '' };

/** Hours to give them before one nudge: three times their usual delay, 12 h to 3 days. */
export function nudgeAfterHours(theirReplyMins: number | null): number {
  const usual = theirReplyMins === null ? 8 : theirReplyMins / 60;
  return clamp(usual * 3, 12, 72);
}

export function doubleTextAdvice(s: ConversationSignals, name: string): DoubleText {
  if (s.lastFrom !== 'me' || s.myTrailing === 0) return NONE;
  const pending = s.myTrailing;
  const silence = s.silenceHours;

  if (pending >= 3) {
    return { state: 'stop', pending, waitHours: null, title: t('dt.stop.title'), detail: t('dt.stop.body', { name, count: pending }) };
  }

  const after = pending >= 2 ? 96 : nudgeAfterHours(s.theirReplyMins);
  if (silence === null) {
    return {
      state: 'wait',
      pending,
      waitHours: null,
      title: t(pending >= 2 ? 'dt.waitAgain.title' : 'dt.wait.title'),
      detail: t(pending >= 2 ? 'dt.waitAgain.untimed' : 'dt.wait.untimed', { name, count: pending }),
    };
  }
  if (silence < after) {
    const left = Math.max(1, Math.ceil(after - silence));
    const usual = s.theirReplyMins !== null ? t('dt.usual', { name, time: formatMins(s.theirReplyMins) }) : '';
    return {
      state: 'wait',
      pending,
      waitHours: left,
      title: t(pending >= 2 ? 'dt.waitAgain.title' : 'dt.wait.title'),
      detail: `${t(pending >= 2 ? 'dt.waitAgain.body' : 'dt.wait.body', { name, ago: durationLabel(silence), left: durationLabel(left), count: pending })}${usual ? ` ${usual}` : ''}`,
    };
  }
  return {
    state: 'nudge_ok',
    pending,
    waitHours: 0,
    title: t(pending >= 2 ? 'dt.last.title' : 'dt.nudge.title'),
    detail: t(pending >= 2 ? 'dt.last.body' : 'dt.nudge.body', { name, ago: durationLabel(silence) }),
  };
}
