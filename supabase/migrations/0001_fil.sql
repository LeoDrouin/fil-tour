-- Fil: accounts, AI quotas and end-to-end encrypted backups.
-- Run once in Supabase → SQL Editor. Conversations are never stored in clear:
-- the backups table only holds ciphertext the server cannot read.

-- ---------------------------------------------------------------- profiles
-- One row per user, created on sign-up. The plan sets the daily AI quota.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'premium')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users read their own profile" on public.profiles;
create policy "Users read their own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
-- No insert/update policy: only the sign-up trigger and the server change plans.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ---------------------------------------------------------------- AI quota
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count integer not null default 0,
  primary key (user_id, day)
);

alter table public.ai_usage enable row level security;

drop policy if exists "Users read their own usage" on public.ai_usage;
create policy "Users read their own usage" on public.ai_usage
  for select to authenticated using ((select auth.uid()) = user_id);

-- Counts one AI request for today (UTC) if the user is under their plan's
-- quota. Atomic, so parallel requests can't overshoot. Server-only.
create or replace function public.consume_ai_quota(p_user uuid, p_free integer, p_premium integer)
returns table (allowed boolean, used integer, quota integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quota integer;
  v_used integer;
  v_day date := (now() at time zone 'utc')::date;
begin
  select case when p.plan = 'premium' then p_premium else p_free end
    into v_quota
    from public.profiles p
    where p.id = p_user;
  v_quota := coalesce(v_quota, p_free);

  insert into public.ai_usage as u (user_id, day, count)
    values (p_user, v_day, 1)
    on conflict (user_id, day) do update set count = u.count + 1
    where u.count < v_quota
    returning u.count into v_used;

  if v_used is null then
    select u.count into v_used from public.ai_usage u where u.user_id = p_user and u.day = v_day;
    return query select false, coalesce(v_used, 0), v_quota;
  else
    return query select true, v_used, v_quota;
  end if;
end;
$$;

revoke execute on function public.consume_ai_quota(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, integer, integer) to service_role;

-- ---------------------------------------------------------------- backups
-- One encrypted snapshot per user. The key never leaves the user's phone
-- (it comes from their recovery code), so this is unreadable here.
create table if not exists public.backups (
  user_id uuid primary key references auth.users (id) on delete cascade,
  ciphertext text not null,
  nonce text not null,
  format integer not null default 1,
  size_bytes integer not null check (size_bytes <= 10485760),
  updated_at timestamptz not null default now()
);

alter table public.backups enable row level security;

drop policy if exists "Users read their own backup" on public.backups;
create policy "Users read their own backup" on public.backups
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users create their own backup" on public.backups;
create policy "Users create their own backup" on public.backups
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Users replace their own backup" on public.backups;
create policy "Users replace their own backup" on public.backups
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete their own backup" on public.backups;
create policy "Users delete their own backup" on public.backups
  for delete to authenticated using ((select auth.uid()) = user_id);
