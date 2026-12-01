/**
 * Three-way merge of two copies of the same data, the way git merges text:
 * `base` is the last version both devices agreed on, `local` is this device's
 * data now, `remote` is the other device's. Whatever changed on only one side
 * is taken from that side, so edits made on the phone and on the computer
 * since the last sync are all kept.
 *
 * - Lists of records with an `id` (people, messages, memories, dates…) are
 *   merged record by record: added on either side → kept; removed on one side
 *   and untouched on the other → removed; changed on both → merged field by field.
 *   A record removed on one side but edited on the other is kept: losing an
 *   edit is worse than seeing again something deleted.
 * - Lists of plain values (badges seen, apps used) are merged as sets.
 * - When both sides changed the same field to different values, the record
 *   whose `updatedAt` is newer wins; without timestamps, `prefer` decides.
 *
 * Pure and synchronous: no storage, no network (see sync.ts for those).
 */

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };
type Side = 'local' | 'remote';

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((x, i) => deepEqual(x, bb[i]));
  }
  const ka = Object.keys(a as Obj).filter((k) => (a as Obj)[k] !== undefined);
  const kb = Object.keys(b as Obj).filter((k) => (b as Obj)[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => deepEqual((a as Obj)[k], (b as Obj)[k]));
}

/** A list of records each carrying a string `id` (an empty list counts). */
function isRecordList(v: unknown): v is Obj[] {
  return Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === 'string');
}

function isValueList(v: unknown): v is (string | number | boolean | null)[] {
  return Array.isArray(v) && v.every((x) => x === null || typeof x !== 'object');
}

/** Which side wins a real conflict inside this record: the more recently updated one. */
function winnerOf(local: Obj, remote: Obj, prefer: Side): Side {
  const l = typeof local.updatedAt === 'string' ? Date.parse(local.updatedAt) : NaN;
  const r = typeof remote.updatedAt === 'string' ? Date.parse(remote.updatedAt) : NaN;
  if (Number.isFinite(l) && Number.isFinite(r) && l !== r) return l > r ? 'local' : 'remote';
  return prefer;
}

/** `undefined` means "absent" (the key or record doesn't exist on that side). */
export function merge3(base: Json | undefined, local: Json | undefined, remote: Json | undefined, prefer: Side = 'local'): Json | undefined {
  if (deepEqual(local, remote)) return local;
  if (deepEqual(base, local)) return remote;
  if (deepEqual(base, remote)) return local;

  // Changed on both sides.
  if (isObj(local) && isObj(remote)) {
    const b = isObj(base) ? base : undefined;
    const side = winnerOf(local, remote, prefer);
    const out: Obj = {};
    const keys = new Set([...Object.keys(local), ...Object.keys(remote), ...(b ? Object.keys(b) : [])]);
    for (const k of keys) {
      const v = merge3(b?.[k], local[k], remote[k], side);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (isRecordList(local) && isRecordList(remote)) {
    return mergeRecords(isRecordList(base) ? base : [], local, remote, prefer);
  }
  if (isValueList(local) && isValueList(remote)) {
    return mergeValues(isValueList(base) ? base : [], local, remote);
  }
  // Two different plain values (or a value and a deletion): one has to win.
  if (local === undefined) return deepEqual(base, remote) ? undefined : remote;
  if (remote === undefined) return deepEqual(base, local) ? undefined : local;
  return prefer === 'local' ? local : remote;
}

function mergeRecords(base: Obj[], local: Obj[], remote: Obj[], prefer: Side): Obj[] {
  const byId = (list: Obj[]) => new Map(list.map((r) => [r.id as string, r]));
  const B = byId(base);
  const L = byId(local);
  const R = byId(remote);
  const kept = new Map<string, Obj>();
  for (const id of new Set([...L.keys(), ...R.keys()])) {
    const v = merge3(B.get(id), L.get(id), R.get(id), prefer);
    if (isObj(v)) kept.set(id, v);
  }
  // This device's order first; records only the other side has go right after
  // the record that comes before them over there (new people on top, new
  // messages after the last one both had).
  const order: string[] = local.map((r) => r.id as string).filter((id) => kept.has(id));
  const placed = new Set(order);
  let after: string | null = null;
  for (const r of remote) {
    const id = r.id as string;
    if (!kept.has(id)) continue;
    if (!placed.has(id)) {
      const at = after === null ? 0 : order.indexOf(after) + 1;
      order.splice(at, 0, id);
      placed.add(id);
    }
    after = id;
  }
  return order.map((id) => kept.get(id)!);
}

function mergeValues<T extends string | number | boolean | null>(base: T[], local: T[], remote: T[]): T[] {
  const inBase = new Set(base);
  const inLocal = new Set(local);
  const inRemote = new Set(remote);
  // Kept: on both sides, or added on one side since the base (not removed on the other).
  const keep = (v: T) => (inLocal.has(v) && inRemote.has(v)) || !inBase.has(v);
  const out: T[] = [];
  const seen = new Set<T>();
  for (const v of [...local, ...remote]) {
    if (seen.has(v) || !keep(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}
