/** Numbers, money and durations as the admin space shows them, in the app's language. */
import { getLanguage, t, type Key } from '@/i18n';
import type { AdminLogEntry } from '@/domain/admin';
import { shortDate } from '@/utils/time';

const fr = () => getLanguage() === 'fr';

/** 1234 → "1 234" / "1,234". Rounded to whole numbers unless `decimals` says otherwise. */
export function fmtNum(n: number, decimals = 0): string {
  const safe = Number.isFinite(n) ? n : 0;
  const [int, dec] = Math.abs(safe).toFixed(decimals).split('.');
  const grouped = (int ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, fr() ? ' ' : ',');
  const sign = safe < 0 && Number(Math.abs(safe).toFixed(decimals)) !== 0 ? '-' : '';
  return `${sign}${grouped}${dec ? (fr() ? ',' : '.') + dec : ''}`;
}

/** 12 900 → "12,9 k" / "12.9K"; below 10 000 in full. */
export function fmtCompact(n: number): string {
  if (Math.abs(n) < 10_000) return fmtNum(n);
  if (Math.abs(n) < 1_000_000) return `${fmtNum(n / 1000, n < 100_000 ? 1 : 0)}${fr() ? ' k' : 'K'}`;
  return `${fmtNum(n / 1_000_000, 1)}${fr() ? ' M' : 'M'}`;
}

/** Euros: "1 234,50 €" / "€1,234.50" (whole euros when round). */
export function fmtEUR(n: number): string {
  const decimals = Math.round(n * 100) % 100 === 0 ? 0 : 2;
  return fr() ? `${fmtNum(n, decimals)} €` : `€${fmtNum(n, decimals)}`;
}

/** Dollars with enough decimals to say something about tiny AI costs: "$0.0042", "$12.40". */
export function fmtUSD(n: number): string {
  const decimals = n === 0 ? 2 : n < 0.01 ? 4 : n < 1 ? 3 : 2;
  return fr() ? `${fmtNum(n, decimals)} $` : `$${fmtNum(n, decimals)}`;
}

/** 135 → "2 h 15", 42 → "42 min". */
export function fmtMinutes(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return t('time.min', { count: m });
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${String(rest).padStart(2, '0')}` : t('time.h', { count: h });
}

/** 2 400 000 bytes → "2,3 Mo" / "2.3 MB". */
export function fmtBytes(bytes: number): string {
  const unit = fr() ? ['o', 'Ko', 'Mo'] : ['B', 'KB', 'MB'];
  if (bytes < 1024) return `${fmtNum(bytes)} ${unit[0]}`;
  if (bytes < 1024 * 1024) return `${fmtNum(bytes / 1024, bytes < 10 * 1024 ? 1 : 0)} ${unit[1]}`;
  return `${fmtNum(bytes / 1024 / 1024, 1)} ${unit[2]}`;
}

/** A UTC day ("2026-11-30") as "30 Nov" / "30 nov.", the same everywhere on Earth. */
export function dayLabel(day: string): string {
  return shortDate(`${day}T12:00:00`);
}

/** "+25 %" / "+25%", "−10 %", "0 %". */
export function fmtPct(pct: number): string {
  const sign = pct > 0 ? '+' : pct < 0 ? '−' : '';
  return `${sign}${fmtNum(Math.abs(pct))}${fr() ? ' %' : '%'}`;
}

/** A share, unsigned: "12 %" / "12%". */
export function fmtShare(pct: number): string {
  return `${fmtNum(pct)}${fr() ? ' %' : '%'}`;
}

/** The translated name of an AI feature, or its code when unknown. */
export function taskName(task: string): string {
  const key = `admin.task.${task}` as Key;
  // An unknown key translates to undefined.
  const name = t(key) as string | undefined;
  return name || task;
}

/** One line of the admin's change history, in words. */
export function logLine(entry: AdminLogEntry): string {
  const d = entry.detail ?? {};
  switch (entry.action) {
    case 'plan': {
      const plan = typeof d.plan === 'string' ? (t(`plan.${d.plan}` as Key) as string | undefined) || d.plan : '?';
      return typeof d.until === 'string' ? t('admin.log.planUntil', { plan, date: shortDate(d.until) }) : t('admin.log.plan', { plan });
    }
    case 'aiBonus':
      return t('admin.log.aiBonus', { count: fmtNum(Number(d.bonus) || 0) });
    case 'username':
      return typeof d.username === 'string' ? t('admin.log.username', { name: d.username }) : t('admin.log.usernameCleared');
    case 'ban':
    case 'unban':
    case 'resetToday':
    case 'delete':
      return t(`admin.log.${entry.action}`);
    default:
      return entry.action;
  }
}
