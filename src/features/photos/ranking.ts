import type { PhotoRankOutput } from '@/services/ai/schemas';

export type RankedPhoto = PhotoRankOutput['ranking'][number];

/**
 * Fil's ranking made safe to show: each photo sent at most once, in the order
 * given, only numbers that match a photo sent (1 to count).
 */
export function cleanRanking(ranking: readonly RankedPhoto[], count: number): RankedPhoto[] {
  const seen = new Set<number>();
  return ranking.filter((r) => {
    const n = Math.round(r.photo);
    if (!Number.isFinite(n) || n < 1 || n > count || seen.has(n)) return false;
    seen.add(n);
    return true;
  });
}
