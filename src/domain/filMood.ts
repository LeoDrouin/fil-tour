/**
 * Fil's mood — the emotional read of the user's dating life, shown through
 * Fil's aura, motion and particles. Derived, never random.
 */
import type { DailyBrief } from './brief';
import type { PersonReading } from './reading';
import type { DatePlan } from './types';
import { t } from '@/i18n';

export const FIL_MOODS = [
  'neutral',
  'happy',
  'thinking',
  'curious',
  'worried',
  'excited',
  'sleepy',
  'proud',
  'alert',
  'celebrating',
] as const;
export type FilMood = (typeof FIL_MOODS)[number];

export interface FilPresence {
  mood: FilMood;
  line: string;
}

export function deriveFilPresence(readings: PersonReading[], brief: DailyBrief, dates: DatePlan[], now: Date): FilPresence {
  const hour = now.getHours();
  const active = readings.filter((r) => !r.person.archived);

  if (active.length === 0) {
    return { mood: 'curious', line: t('fil.line.empty') };
  }

  const recentGreat = dates.find(
    (d) => d.status === 'done' && d.debrief && d.debrief.vibe >= 4 && now.getTime() - new Date(d.debrief.at).getTime() < 36 * 3600_000,
  );
  if (recentGreat) return { mood: 'celebrating', line: t('fil.line.celebrating') };

  if (brief.nextDate && new Date(brief.nextDate.date.at).getTime() - now.getTime() < 30 * 3600_000) {
    return { mood: 'excited', line: t('fil.line.dateSoon', { name: brief.nextDate.person.name, when: brief.nextDate.label }) };
  }

  if (hour >= 1 && hour < 6) return { mood: 'sleepy', line: t('fil.line.late') };

  if (brief.dateOpportunities > 0) return { mood: 'excited', line: brief.recommendation };
  if (brief.waitingOnYou >= 2) return { mood: 'alert', line: brief.recommendation };
  if (brief.waitingOnYou === 1) return { mood: 'happy', line: brief.recommendation };
  if (brief.losingMomentum > 0 && brief.losingMomentum >= active.length / 2) return { mood: 'worried', line: brief.recommendation };

  const thriving = active.filter((r) => r.signals.health === 'thriving').length;
  if (thriving > 0) return { mood: 'proud', line: t('fil.line.proud') };

  return { mood: 'neutral', line: brief.recommendation };
}
