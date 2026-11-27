/**
 * Disengagement analysis. Deliberately probabilistic in wording: it never says
 * someone "is ghosting", only what recent activity suggests.
 */
import type { ConversationSignals } from './signals';
import { formatMins } from './signals';
import { durationLabel } from '@/utils/time';
import { labels, t } from '@/i18n';

export type RiskLevel = 'unknown' | 'low' | 'watch' | 'elevated' | 'high';

export interface GhostAnalysis {
  level: RiskLevel;
  /** 0..100 */
  score: number;
  status: string;
  momentumLine: string;
  change: string;
  reasons: string[];
  action: { title: string; detail: string };
}

export const RISK_LABEL: Record<RiskLevel, string> = labels({
  unknown: 'risk.unknown',
  low: 'risk.low',
  watch: 'risk.watch',
  elevated: 'risk.elevated',
  high: 'risk.high',
});

export function analyzeGhosting(s: ConversationSignals, name: string): GhostAnalysis {
  if (s.theirCount < 2) {
    return {
      level: 'unknown',
      score: 0,
      status: t('ghost.unknown.status', { name }),
      momentumLine: t('ghost.unknown.momentum'),
      change: t('ghost.unknown.change'),
      reasons: [t('ghost.unknown.reason')],
      action: { title: t('ghost.unknown.actionTitle'), detail: t('ghost.unknown.actionDetail') },
    };
  }

  let score = 0;
  const reasons: string[] = [];

  if (s.whoseTurn === 'them' && s.silenceHours !== null) {
    const typicalH = s.theirReplyMins !== null ? s.theirReplyMins / 60 : 8;
    const ratio = s.silenceHours / Math.max(2, typicalH);
    if (s.silenceHours >= 24 * 7) {
      score += 45;
      reasons.push(t('ghost.reason.week', { duration: durationLabel(s.silenceHours) }));
    } else if (ratio >= 4 && s.silenceHours >= 24) {
      score += 30;
      reasons.push(
        s.theirReplyMins !== null
          ? t('ghost.reason.longSilenceTypical', { duration: durationLabel(s.silenceHours), typical: formatMins(s.theirReplyMins) })
          : t('ghost.reason.longSilence', { duration: durationLabel(s.silenceHours) }),
      );
    } else if (ratio >= 2 && s.silenceHours >= 6) {
      score += 12;
      reasons.push(t('ghost.reason.bitLonger', { duration: durationLabel(s.silenceHours) }));
    }
  }

  if (s.replyTrend === 'slower') {
    score += 16;
    reasons.push(t('ghost.reason.slower'));
  }
  if (s.lengthTrend === 'shorter') {
    score += 14;
    reasons.push(t('ghost.reason.shorter'));
  }
  if (s.questionTrend === 'fewer') {
    score += 12;
    reasons.push(t('ghost.reason.fewerQuestions'));
  } else if (s.theirQuestionRate < 0.12 && s.theirCount >= 5) {
    score += 8;
    reasons.push(t('ghost.reason.rareQuestions'));
  }
  if (s.initiativeShare !== null && s.initiativeShare < 0.2) {
    score += 8;
    reasons.push(t('ghost.reason.youStart'));
  }
  if (s.myTrailing >= 2) {
    score += 8 * (s.myTrailing - 1);
    reasons.push(t('ghost.reason.trailing', { count: s.myTrailing }));
  }
  if (s.metrics.warmth.value !== null && s.metrics.warmth.value < 25 && s.theirCount >= 5) {
    score += 6;
    reasons.push(t('ghost.reason.flat'));
  }

  // Protective signals lower the reading.
  if (s.replyTrend === 'faster') score -= 10;
  if (s.lengthTrend === 'longer') score -= 8;
  if (s.questionTrend === 'more') score -= 8;
  if (s.whoseTurn === 'me') score -= 12;

  score = Math.max(0, Math.min(100, Math.round(score)));
  const level: RiskLevel = score >= 60 ? 'high' : score >= 38 ? 'elevated' : score >= 18 ? 'watch' : 'low';

  if (reasons.length === 0) reasons.push(t('ghost.reason.none'));

  const status: Record<Exclude<RiskLevel, 'unknown'>, string> = {
    low: t('ghost.status.low', { name }),
    watch: t('ghost.status.watch', { name }),
    elevated: t('ghost.status.elevated', { name }),
    high: t('ghost.status.high', { name }),
  };

  const change =
    s.replyTrend === 'slower' || s.lengthTrend === 'shorter'
      ? t('ghost.change.down')
      : s.replyTrend === 'faster' || s.lengthTrend === 'longer'
        ? t('ghost.change.up')
        : t('ghost.change.flat');

  const momentumLine =
    s.momentum === 'rising'
      ? t('ghost.momentum.rising')
      : s.momentum === 'steady'
        ? t('ghost.momentum.steady')
        : s.momentum === 'cooling'
          ? t('ghost.momentum.cooling')
          : s.momentum === 'stalled'
            ? t('ghost.momentum.stalled')
            : t('ghost.momentum.unclear');

  const action = recommendAction(level, s, name);
  return { level, score, status: status[level], momentumLine, change, reasons, action };
}

function recommendAction(level: RiskLevel, s: ConversationSignals, name: string): GhostAnalysis['action'] {
  if (s.whoseTurn === 'me') {
    return { title: t('ghost.action.yourMove'), detail: t('ghost.action.yourMoveDetail', { name }) };
  }
  switch (level) {
    case 'high':
      return s.myTrailing >= 2
        ? { title: t('ghost.action.stepBack'), detail: t('ghost.action.stepBackDetail') }
        : { title: t('ghost.action.oneLight'), detail: t('ghost.action.oneLightDetail') };
    case 'elevated':
      return { title: t('ghost.action.energy'), detail: t('ghost.action.energyDetail') };
    case 'watch':
      return { title: t('ghost.action.time'), detail: t('ghost.action.timeDetail') };
    default:
      return { title: t('ghost.action.keep'), detail: t('ghost.action.keepDetail') };
  }
}
