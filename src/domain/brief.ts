/**
 * Daily Brief — answers "what should I do right now?" from the readings.
 * Finite and prioritized: never a feed.
 */
import type { DatePlan, Person } from './types';
import type { PersonReading } from './reading';
import { greeting, relativeTime } from '@/utils/time';
import type { Tone } from '@/design/colors';
import { byDateAsc, dateWhenLabel, isUpcomingDate } from './dateWindow';
import { t, tn } from '@/i18n';

export type BriefItemKind = 'replied' | 'date_soon' | 'debrief' | 'opportunity' | 'cooling' | 'quiet' | 'follow_up' | 'nudge';

export interface BriefItem {
  id: string;
  kind: BriefItemKind;
  personId: string;
  title: string;
  subtitle: string;
  tone: Tone;
  urgency: number;
}

export interface DailyBrief {
  greeting: string;
  needsAttention: number;
  waitingOnYou: number;
  dateOpportunities: number;
  losingMomentum: number;
  nextDate: { date: DatePlan; person: Person; label: string } | null;
  items: BriefItem[];
  /** Fil's single recommendation for the day. */
  recommendation: string;
  headline: string;
}

export function buildBrief(readings: PersonReading[], dates: DatePlan[], now: Date): DailyBrief {
  const active = readings.filter((r) => !r.person.archived);
  const items: BriefItem[] = [];

  for (const r of active) {
    const { person, signals, ghost, move } = r;
    const name = person.name;
    if (move.action === 'debrief') {
      items.push({ id: `${person.id}-debrief`, kind: 'debrief', personId: person.id, title: t('brief.debrief.title', { name }), subtitle: t('brief.debrief.subtitle'), tone: 'secondary', urgency: move.urgency });
    } else if (move.action === 'confirm_date' && r.upcomingDate) {
      items.push({ id: `${person.id}-date`, kind: 'date_soon', personId: person.id, title: t('brief.date.title', { name, when: dateWhenLabel(r.upcomingDate, now) }), subtitle: r.upcomingDate.place || r.upcomingDate.activity || t('brief.date.subtitle'), tone: 'secondary', urgency: move.urgency });
    } else if (move.action === 'follow_up_date') {
      items.push({ id: `${person.id}-follow`, kind: 'follow_up', personId: person.id, title: t('brief.followUp.title', { name }), subtitle: t('brief.followUp.subtitle'), tone: 'positive', urgency: move.urgency });
    } else if (move.action === 'suggest_date') {
      items.push({ id: `${person.id}-opp`, kind: 'opportunity', personId: person.id, title: t('brief.opp.title', { name }), subtitle: signals.lastAt ? t('brief.opp.replied', { when: relativeTime(signals.lastAt, now) }) : t('brief.opp.warm'), tone: 'accent', urgency: move.urgency });
    } else if (signals.whoseTurn === 'me' && signals.count > 0) {
      items.push({
        id: `${person.id}-reply`,
        kind: 'replied',
        personId: person.id,
        title: signals.lastAt && signals.silenceHours !== null ? t('brief.replied.title', { name, when: relativeTime(signals.lastAt, now) }) : t('brief.waiting.title', { name }),
        subtitle: signals.unansweredFromThem.length ? t('brief.asked') : move.headline,
        tone: 'primary',
        urgency: move.urgency,
      });
    } else if (ghost.level === 'high') {
      items.push({ id: `${person.id}-quiet`, kind: 'quiet', personId: person.id, title: t('brief.quiet.title', { name }), subtitle: move.headline, tone: 'negative', urgency: 35 });
    } else if (ghost.level === 'elevated') {
      items.push({ id: `${person.id}-cool`, kind: 'cooling', personId: person.id, title: t('brief.cooling.title', { name }), subtitle: move.headline, tone: 'warning', urgency: 58 });
    } else if (move.action === 'playful_ping') {
      items.push({ id: `${person.id}-nudge`, kind: 'nudge', personId: person.id, title: t('brief.nudge.title', { name }), subtitle: move.headline, tone: 'muted', urgency: move.urgency });
    }
  }

  items.sort((a, b) => b.urgency - a.urgency);

  const personById = new Map(active.map((r) => [r.person.id, r.person]));
  const next = dates.filter((d) => isUpcomingDate(d, now) && personById.has(d.personId)).sort(byDateAsc)[0];
  const nextPerson = next ? personById.get(next.personId) : undefined;

  const waitingOnYou = active.filter((r) => r.signals.whoseTurn === 'me' && r.signals.count > 0).length;
  const dateOpportunities = active.filter((r) => r.move.action === 'suggest_date').length;
  const losingMomentum = active.filter((r) => r.ghost.level === 'elevated' || r.ghost.level === 'high').length;
  const needsAttention = items.filter((i) => i.urgency >= 50).length;

  const top = active.slice().sort((a, b) => b.move.urgency - a.move.urgency)[0];
  let recommendation = t('brief.reco.empty');
  if (top && top.move.urgency >= 50) {
    recommendation = recommendationLine(top);
  } else if (active.length > 0) {
    recommendation = t('brief.reco.calm');
  }

  let headline = t('brief.headline.calm');
  if (needsAttention > 0) headline = tn('brief.headline.need_one', 'brief.headline.need_other', needsAttention);
  else if (next) headline = t('brief.headline.date');
  else if (active.length === 0) headline = t('brief.headline.start');

  return {
    greeting: greeting(now),
    needsAttention,
    waitingOnYou,
    dateOpportunities,
    losingMomentum,
    nextDate: next && nextPerson ? { date: next, person: nextPerson, label: dateWhenLabel(next, now) } : null,
    items: items.slice(0, 6),
    recommendation,
    headline,
  };
}

function recommendationLine(r: PersonReading): string {
  const name = r.person.name;
  switch (r.move.action) {
    case 'suggest_date':
      return t('brief.reco.suggest', { name });
    case 'reply_now':
      return r.signals.unansweredFromThem.length ? t('brief.reco.question', { name }) : t('brief.reco.reply', { name });
    case 'confirm_date':
      return t('brief.reco.confirm', { name });
    case 'debrief':
      return t('brief.reco.debrief', { name });
    case 'follow_up_date':
      return t('brief.reco.followUp', { name });
    case 'change_topic':
      return t('brief.reco.topic', { name });
    case 'move_platform':
      return t('brief.reco.platform', { name });
    case 'playful_ping':
      return t('brief.reco.ping', { name });
    default:
      return r.move.detail;
  }
}
