/**
 * Smart notification planning. Pure: given the current readings and the
 * user's preferences it returns the local notifications worth scheduling.
 * Anti-spam rules: quiet hours, a per-day cap, one notification per person,
 * and nothing for conversations where waiting is the right move.
 */
import { DATE_LIVE_HOURS } from './dateWindow';
import { isDateModeOn, MISSED_CHECK_IN_AFTER } from './safety';
import type { DatePlan, NotificationPrefs } from './types';
import type { PersonReading } from './reading';
import { HOUR } from '@/utils/time';
import { t, tn } from '@/i18n';

export type NotifyKind = 'brief' | 'reply_nudge' | 'cooling' | 'date_reminder' | 'date_day_before' | 'debrief' | 'fil_tip' | 'safety_check' | 'safety_live';

export interface PlannedNotification {
  id: string;
  kind: NotifyKind;
  at: Date;
  title: string;
  body: string;
  /** Deep link path opened on tap. */
  path: string;
  priority: number;
}

function inQuietHours(d: Date, prefs: NotificationPrefs): boolean {
  const h = d.getHours();
  const { quietStart: s, quietEnd: e } = prefs;
  return s > e ? h >= s || h < e : h >= s && h < e;
}

/** Moves a time out of quiet hours to the morning after. */
export function respectQuiet(d: Date, prefs: NotificationPrefs): Date {
  if (!inQuietHours(d, prefs)) return d;
  const x = new Date(d);
  if (x.getHours() >= prefs.quietStart) x.setDate(x.getDate() + 1);
  x.setHours(prefs.quietEnd, 5, 0, 0);
  return x;
}

/**
 * Date mode's notifications: "all good?", a firmer one if it goes unanswered, and
 * the exit excuse. The user turned date mode on for them: they come even with
 * Fil's other notifications off, never moved by quiet hours or the daily cap.
 */
export function dateModeNotifications(dates: DatePlan[], nameOf: Map<string, string>, now: Date, contactName?: string): PlannedNotification[] {
  const out: PlannedNotification[] = [];
  for (const d of dates) {
    if (!isDateModeOn(d, now) || !d.safety) continue;
    const name = nameOf.get(d.personId) ?? '';
    const path = `/date/live/${d.id}`;
    if (d.safety.checkInAt) {
      const at = new Date(d.safety.checkInAt);
      const missed = new Date(at.getTime() + MISSED_CHECK_IN_AFTER);
      if (at.getTime() > now.getTime()) out.push({ id: `live-check-${d.id}`, kind: 'safety_live', at, title: t('notif.live.title'), body: t('notif.live.body', { name }), path, priority: 100 });
      if (missed.getTime() > now.getTime()) {
        out.push({ id: `live-missed-${d.id}`, kind: 'safety_live', at: missed, title: t('notif.live.missedTitle'), body: contactName ? t('notif.live.missedBody', { contact: contactName }) : t('notif.live.missedBodyNoContact'), path, priority: 100 });
      }
    }
    if (d.safety.excuseAt && new Date(d.safety.excuseAt).getTime() > now.getTime()) {
      out.push({ id: `live-excuse-${d.id}`, kind: 'safety_live', at: new Date(d.safety.excuseAt), title: contactName || t('notif.excuse.from'), body: t('notif.excuse.body'), path, priority: 100 });
    }
  }
  return out;
}

export function planNotifications(
  readings: PersonReading[],
  dates: DatePlan[],
  prefs: NotificationPrefs,
  now: Date,
  contactName?: string,
): PlannedNotification[] {
  const nameOf = new Map(readings.map((r) => [r.person.id, r.person.name]));
  const live = dateModeNotifications(dates, nameOf, now, contactName);
  if (!prefs.enabled) return live.sort((a, b) => a.at.getTime() - b.at.getTime());
  const plan: PlannedNotification[] = [];

  // Safety first: the check-in the user asked for, whatever the other settings
  // (date mode, when on, has its own).
  for (const d of dates) {
    if (d.status === 'cancelled' || !d.safety?.checkIn || isDateModeOn(d, now)) continue;
    const name = nameOf.get(d.personId);
    const at = new Date(new Date(d.at).getTime() + DATE_LIVE_HOURS * HOUR);
    if (name && at.getTime() > now.getTime()) {
      plan.push({ id: `safety-${d.id}`, kind: 'safety_check', at, title: t('notif.checkIn.title'), body: t('notif.checkIn.body', { name }), path: `/date/${d.id}`, priority: 99 });
    }
  }

  if (prefs.dateReminders) {
    for (const d of dates) {
      if (d.status !== 'planned') continue;
      const name = nameOf.get(d.personId);
      if (!name) continue;
      const at = new Date(d.at);
      const dayBefore = new Date(at.getTime() - 24 * HOUR);
      dayBefore.setHours(18, 0, 0, 0);
      if (dayBefore.getTime() > now.getTime() && at.getTime() - now.getTime() > 20 * HOUR) {
        plan.push({ id: `date-eve-${d.id}`, kind: 'date_day_before', at: dayBefore, title: t('notif.dayBefore.title'), body: t('notif.dayBefore.body', { name }), path: `/date/${d.id}`, priority: 90 });
      }
      const twoHours = new Date(at.getTime() - 2 * HOUR);
      if (twoHours.getTime() > now.getTime()) {
        plan.push({ id: `date-soon-${d.id}`, kind: 'date_reminder', at: twoHours, title: t('notif.soon.title', { name }), body: t('notif.soon.body'), path: `/date/${d.id}`, priority: 95 });
      }
      const after = new Date(at.getTime() + 14 * HOUR);
      if (after.getTime() > now.getTime()) {
        plan.push({ id: `debrief-${d.id}`, kind: 'debrief', at: respectQuiet(after, prefs), title: t('notif.debrief.title', { name }), body: t('notif.debrief.body'), path: `/date/${d.id}`, priority: 70 });
      }
    }
  }

  for (const r of readings) {
    if (r.person.archived || r.person.isSample) continue;
    const s = r.signals;
    const name = r.person.name;
    if (prefs.replyNudges && s.whoseTurn === 'me' && s.lastAt && s.timed) {
      // A first nudge a few hours in, then a firmer one after two days of silence;
      // both open the Write screen, where a reply is ready to send.
      const last = new Date(s.lastAt).getTime();
      const soon = new Date(last + 3 * HOUR);
      const late = new Date(last + 48 * HOUR);
      if (soon.getTime() > now.getTime()) {
        plan.push({ id: `nudge-${r.person.id}`, kind: 'reply_nudge', at: respectQuiet(soon, prefs), title: t('notif.nudge.waiting', { name }), body: t('notif.nudge.ready'), path: `/reply/${r.person.id}`, priority: 60 });
      } else if (late.getTime() > now.getTime()) {
        plan.push({ id: `nudge-late-${r.person.id}`, kind: 'reply_nudge', at: respectQuiet(late, prefs), title: t('notif.nudge.late', { name }), body: t('notif.nudge.ready'), path: `/reply/${r.person.id}`, priority: 65 });
      }
    }
    if (prefs.coolingAlerts && r.ghost.level === 'elevated') {
      const at = respectQuiet(new Date(now.getTime() + 4 * HOUR), prefs);
      plan.push({ id: `cool-${r.person.id}`, kind: 'cooling', at, title: t('notif.cooling.title', { name }), body: r.move.headline, path: `/person/${r.person.id}`, priority: 45 });
    }
  }

  if (prefs.filTips) {
    const opp = readings.find((r) => r.move.action === 'suggest_date' && !r.person.isSample && !r.person.archived);
    if (opp) {
      plan.push({ id: `tip-${opp.person.id}`, kind: 'fil_tip', at: respectQuiet(new Date(now.getTime() + 6 * HOUR), prefs), title: t('notif.tip.title'), body: t('notif.tip.body', { name: opp.person.name }), path: `/person/${opp.person.id}`, priority: 50 });
    }
  }

  if (prefs.dailyBrief) {
    const at = new Date(now);
    at.setHours(prefs.briefHour, 0, 0, 0);
    if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
    const waiting = readings.filter((r) => r.signals.whoseTurn === 'me' && r.signals.count > 0 && !r.person.archived).length;
    plan.push({
      id: 'daily-brief',
      kind: 'brief',
      at,
      title: t('notif.brief.title'),
      body: waiting > 0 ? tn('notif.brief.waiting_one', 'notif.brief.waiting_other', waiting) : t('notif.brief.calm'),
      path: '/brief',
      priority: 40,
    });
  }

  // One notification per person, then a per-day cap by priority.
  const seen = new Set<string>();
  const deduped = plan
    .sort((a, b) => b.priority - a.priority)
    .filter((n) => {
      // One notification per person: their page and their reply share a key.
      const person = /^\/(person|reply)\/([\w-]+)$/.exec(n.path)?.[2];
      const key = person ? `person:${person}` : n.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  const perDay = new Map<string, number>();
  return [...live, ...deduped]
    .filter((n) => {
      if (n.kind === 'safety_live') return true;
      if (n.kind === 'date_reminder' || n.kind === 'date_day_before' || n.kind === 'safety_check') return true;
      const day = n.at.toDateString();
      const count = perDay.get(day) ?? 0;
      if (count >= prefs.maxPerDay) return false;
      perDay.set(day, count + 1);
      return true;
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}
