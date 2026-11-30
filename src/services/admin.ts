/**
 * The admin space's calls. Each database function checks that the caller is
 * the admin account, so these fail for anyone else whatever the app shows.
 */
import {
  OverviewSchema,
  UserDetailSchema,
  UserListSchema,
  type AdminChanges,
  type AdminOverview,
  type AdminUserDetail,
  type AdminUserList,
  type UserFilter,
  type UserSort,
} from '@/domain/admin';
import { supabase } from '@/services/supabase';

export type AdminFailure = 'offline' | 'forbidden' | 'not_found' | 'invalid' | 'error';
export type AdminResult<T> = { ok: true; data: T } | { ok: false; reason: AdminFailure };

const PAGE = 50;

function failure(error: { code?: string; message?: string } | null): AdminFailure {
  const code = error?.code ?? '';
  if (code === '42501') return 'forbidden';
  if (code === 'P0002') return 'not_found';
  if (code === '22023' || code === '22P02' || code === '22007' || code === '22008') return 'invalid';
  // supabase-js reports a failed fetch with no code (and "Failed to fetch"/"Network request failed").
  if (!code || /fetch|network/i.test(error?.message ?? '')) return 'offline';
  return 'error';
}

async function call<T>(fn: string, args: Record<string, unknown>, parse: (raw: unknown) => T | null): Promise<AdminResult<T>> {
  if (!supabase) return { ok: false, reason: 'error' };
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { ok: false, reason: failure(error) };
    const parsed = parse(data);
    return parsed === null ? { ok: false, reason: 'not_found' } : { ok: true, data: parsed };
  } catch {
    return { ok: false, reason: 'offline' };
  }
}

function parseWith<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }) {
  return (raw: unknown): T | null => {
    if (raw === null || raw === undefined) return null;
    const res = schema.safeParse(raw);
    return res.success ? res.data : null;
  };
}

export function fetchOverview(days: number): Promise<AdminResult<AdminOverview>> {
  return call('admin_overview', { p_days: days }, parseWith(OverviewSchema));
}

export function fetchUsers(opts: { search?: string; filter?: UserFilter; sort?: UserSort; offset?: number }): Promise<AdminResult<AdminUserList>> {
  return call(
    'admin_users',
    { p_search: opts.search?.trim() || null, p_filter: opts.filter ?? 'all', p_sort: opts.sort ?? 'recent', p_limit: PAGE, p_offset: opts.offset ?? 0 },
    parseWith(UserListSchema),
  );
}

export const USERS_PAGE = PAGE;

export function fetchUser(id: string): Promise<AdminResult<AdminUserDetail>> {
  return call('admin_user', { p_id: id }, parseWith(UserDetailSchema));
}

export function updateUser(id: string, changes: AdminChanges): Promise<AdminResult<AdminUserDetail>> {
  return call('admin_update_user', { p_id: id, p_changes: changes }, parseWith(UserDetailSchema));
}

export function deleteUserAsAdmin(id: string): Promise<AdminResult<boolean>> {
  return call('admin_delete_user', { p_id: id }, (raw) => (raw === true ? true : null));
}
