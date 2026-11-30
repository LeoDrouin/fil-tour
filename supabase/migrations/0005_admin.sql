-- Fil: one admin account, usage figures and admin tools.
--
-- What the server learns about each account is figures only: when the app was
-- open, how many people / messages / dates the user keeps (counts), which AI
-- features they used and what they cost. Never any text, name or photo: those
-- stay on the phone (backups remain sealed).
--
-- The admin reads and changes everything through the admin_* functions below;
-- each one checks that the caller is the admin. No table here has a policy, so
-- nobody else can read them directly.

-- ---------------------------------------------------------------- profiles
alter table public.profiles add column if not exists is_admin boolean not null default false;
-- A plan given until a date (null = no end). Past that date the account is on free.
alter table public.profiles add column if not exists plan_until timestamptz;
-- Extra AI requests per day, on top of the plan's quota.
alter table public.profiles add column if not exists ai_bonus integer not null default 0;
alter table public.profiles add column if not exists last_seen_at timestamptz;
alter table public.profiles add column if not exists platform text;
alter table public.profiles add column if not exists app_version text;
alter table public.profiles add column if not exists language text;
-- Counts sent by the app ({"people": 4, "messages": 120, ...}); never content.
alter table public.profiles add column if not exists stats jsonb not null default '{}'::jsonb;
alter table public.profiles add column if not exists stats_at timestamptz;

alter table public.profiles drop constraint if exists profiles_ai_bonus_range;
alter table public.profiles add constraint profiles_ai_bonus_range check (ai_bonus between 0 and 10000);

-- There is one admin account, never two.
create unique index if not exists profiles_one_admin on public.profiles (is_admin) where is_admin;
create index if not exists profiles_last_seen on public.profiles (last_seen_at desc);
create index if not exists profiles_created on public.profiles (created_at desc);

-- Users still may only change their username (0003): none of the columns above.

-- The plan that counts right now: a given plan ends at plan_until, the admin has everything.
create or replace function public.effective_plan(p_plan text, p_until timestamptz, p_admin boolean)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_admin then 'vip'
    when p_until is not null and p_until <= now() then 'free'
    else coalesce(p_plan, 'free')
  end
$$;

-- A figure from stats, or null when the app sent something that isn't a number.
create or replace function public.stat_num(p_stats jsonb, p_key text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p_stats -> p_key) = 'number' then least(greatest((p_stats ->> p_key)::numeric, 0), 1000000000) end
$$;

-- ---------------------------------------------------------------- activity
-- One row per account and day (UTC): how often the app was opened, minutes spent in it.
create table if not exists public.activity_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  opens integer not null default 0,
  minutes integer not null default 0,
  primary key (user_id, day)
);
create index if not exists activity_days_day on public.activity_days (day);
alter table public.activity_days enable row level security;

-- Called by the app when it opens (p_open) and once a minute while it stays open.
create or replace function public.touch_activity(p_open boolean, p_platform text, p_version text, p_language text, p_stats jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_last timestamptz;
  v_day date := (now() at time zone 'utc')::date;
  v_stats_ok boolean := p_stats is not null and jsonb_typeof(p_stats) = 'object' and pg_column_size(p_stats) <= 4000;
begin
  if v_uid is null then return; end if;
  select p.last_seen_at into v_last from public.profiles p where p.id = v_uid;
  if not found then return; end if;
  -- A minute counts once, however often the app calls.
  if not coalesce(p_open, false) and v_last is not null and now() - v_last < interval '40 seconds' then return; end if;

  update public.profiles set
    last_seen_at = now(),
    platform = case when p_platform in ('ios', 'android', 'web') then p_platform else platform end,
    app_version = coalesce(left(nullif(trim(p_version), ''), 20), app_version),
    language = case when p_language in ('en', 'fr') then p_language else language end,
    stats = case when v_stats_ok then p_stats else stats end,
    stats_at = case when v_stats_ok then now() else stats_at end
  where id = v_uid;

  insert into public.activity_days as a (user_id, day, opens, minutes)
  values (v_uid, v_day, case when p_open then 1 else 0 end, case when p_open then 0 else 1 end)
  on conflict (user_id, day) do update set opens = a.opens + excluded.opens, minutes = a.minutes + excluded.minutes;
end;
$$;

revoke execute on function public.touch_activity(boolean, text, text, text, jsonb) from public, anon;
grant execute on function public.touch_activity(boolean, text, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------- AI by feature
-- One row per account, day (UTC) and AI feature, with the tokens it used (for the cost).
create table if not exists public.ai_task_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  task text not null,
  calls integer not null default 0,
  failures integer not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cache_read_tokens bigint not null default 0,
  cache_write_tokens bigint not null default 0,
  primary key (user_id, day, task)
);
create index if not exists ai_task_days_day on public.ai_task_days (day);
alter table public.ai_task_days enable row level security;

-- Called by Fil's server after each AI request. Server-only.
create or replace function public.record_ai_call(p_user uuid, p_task text, p_ok boolean, p_input bigint, p_output bigint, p_cache_read bigint, p_cache_write bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null or p_task is null or char_length(p_task) > 40 then return; end if;
  insert into public.ai_task_days as t (user_id, day, task, calls, failures, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens)
  values (p_user, (now() at time zone 'utc')::date, p_task, 1, case when p_ok then 0 else 1 end,
          greatest(coalesce(p_input, 0), 0), greatest(coalesce(p_output, 0), 0), greatest(coalesce(p_cache_read, 0), 0), greatest(coalesce(p_cache_write, 0), 0))
  on conflict (user_id, day, task) do update set
    calls = t.calls + 1,
    failures = t.failures + excluded.failures,
    input_tokens = t.input_tokens + excluded.input_tokens,
    output_tokens = t.output_tokens + excluded.output_tokens,
    cache_read_tokens = t.cache_read_tokens + excluded.cache_read_tokens,
    cache_write_tokens = t.cache_write_tokens + excluded.cache_write_tokens;
end;
$$;

revoke execute on function public.record_ai_call(uuid, text, boolean, bigint, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.record_ai_call(uuid, text, boolean, bigint, bigint, bigint, bigint) to service_role;

-- ---------------------------------------------------------------- AI quota
-- Same as 0004, plus: a given plan ends at plan_until, the bonus adds to the quota,
-- the admin has no limit, and a blocked account gets nothing.
drop function if exists public.consume_ai_quota(uuid, integer, integer, integer, integer);

create or replace function public.consume_ai_quota(p_user uuid, p_free integer, p_plus integer, p_gold integer, p_vip integer)
returns table (allowed boolean, used integer, quota integer, plan text, blocked boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_admin boolean;
  v_bonus integer;
  v_quota integer;
  v_used integer;
  v_day date := (now() at time zone 'utc')::date;
begin
  select public.effective_plan(p.plan, p.plan_until, p.is_admin), p.is_admin, p.ai_bonus
    into v_plan, v_admin, v_bonus
    from public.profiles p where p.id = p_user;
  v_plan := coalesce(v_plan, 'free');

  if exists (select 1 from auth.users u where u.id = p_user and u.banned_until is not null and u.banned_until > now()) then
    return query select false, 0, 0, v_plan, true;
    return;
  end if;

  v_quota := case
    when coalesce(v_admin, false) then 1000000
    else (case v_plan when 'vip' then p_vip when 'gold' then p_gold when 'plus' then p_plus else p_free end) + coalesce(v_bonus, 0)
  end;

  insert into public.ai_usage as u (user_id, day, count)
    values (p_user, v_day, 1)
    on conflict (user_id, day) do update set count = u.count + 1
    where u.count < v_quota
    returning u.count into v_used;

  if v_used is null then
    select u.count into v_used from public.ai_usage u where u.user_id = p_user and u.day = v_day;
    return query select false, coalesce(v_used, 0), v_quota, v_plan, false;
  else
    return query select true, v_used, v_quota, v_plan, false;
  end if;
end;
$$;

revoke execute on function public.consume_ai_quota(uuid, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, integer, integer, integer, integer) to service_role;

-- ---------------------------------------------------------------- admin notes & log
create table if not exists public.admin_notes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text not null check (char_length(note) <= 2000),
  updated_at timestamptz not null default now()
);
alter table public.admin_notes enable row level security;

-- Every change the admin makes. Kept after an account is deleted (no foreign key).
create table if not exists public.admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  target_id uuid,
  target_email text,
  action text not null,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists admin_log_target on public.admin_log (target_id, at desc);
alter table public.admin_log enable row level security;

-- ---------------------------------------------------------------- admin functions
create or replace function public.caller_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false)
$$;

revoke execute on function public.caller_is_admin() from public, anon;
grant execute on function public.caller_is_admin() to authenticated;

-- The dashboard: totals, plans, activity and AI over the last p_days days (UTC),
-- with the period before for comparison. The admin account itself is left out.
create or replace function public.admin_overview(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_today date := (now() at time zone 'utc')::date;
  v_from date;
  v_prev date;
  v_result jsonb;
begin
  if not public.caller_is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  v_from := v_today - (v_days - 1);
  v_prev := v_from - v_days;

  with users as (
    select p.id, p.email, p.username, p.created_at, p.last_seen_at, p.platform, p.language, p.stats,
           public.effective_plan(p.plan, p.plan_until, false) as plan,
           (u.banned_until is not null and u.banned_until > now()) as banned
    from public.profiles p
    join auth.users u on u.id = p.id
    where not p.is_admin
  ),
  act as (
    select a.* from public.activity_days a join users on users.id = a.user_id where a.day >= v_prev
  ),
  ai as (
    select t.* from public.ai_task_days t join users on users.id = t.user_id where t.day >= v_prev
  ),
  days as (
    select d::date as day from generate_series(v_from, v_today, interval '1 day') d
  )
  select jsonb_build_object(
    'generatedAt', now(),
    'days', v_days,
    'from', v_from,
    'totals', jsonb_build_object(
      'users', (select count(*) from users),
      'banned', (select count(*) from users where banned),
      'online', (select count(*) from users where last_seen_at > now() - interval '3 minutes'),
      'newToday', (select count(*) from users where (created_at at time zone 'utc')::date = v_today),
      'newPeriod', (select count(*) from users where (created_at at time zone 'utc')::date >= v_from),
      'newPrev', (select count(*) from users where (created_at at time zone 'utc')::date >= v_prev and (created_at at time zone 'utc')::date < v_from),
      'activeToday', (select count(distinct user_id) from act where day = v_today),
      'activePeriod', (select count(distinct user_id) from act where day >= v_from),
      'activePrev', (select count(distinct user_id) from act where day < v_from),
      'minutesPeriod', (select coalesce(sum(minutes), 0) from act where day >= v_from),
      'minutesPrev', (select coalesce(sum(minutes), 0) from act where day < v_from),
      'aiPeriod', (select coalesce(sum(calls), 0) from ai where day >= v_from),
      'aiPrev', (select coalesce(sum(calls), 0) from ai where day < v_from),
      'aiUsersPeriod', (select count(distinct user_id) from ai where day >= v_from)
    ),
    'plans', (select coalesce(jsonb_object_agg(plan, n), '{}'::jsonb) from (select plan, count(*) as n from users where not banned group by plan) x),
    'platforms', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(platform, 'unknown') as k, count(*) as n from users group by 1) x),
    'languages', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(language, 'unknown') as k, count(*) as n from users group by 1) x),
    'series', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', d.day,
        'signups', (select count(*) from users where (created_at at time zone 'utc')::date = d.day),
        'active', (select count(distinct user_id) from act where act.day = d.day),
        'minutes', (select coalesce(sum(minutes), 0) from act where act.day = d.day),
        'ai', (select coalesce(sum(calls), 0) from ai where ai.day = d.day)
      ) order by d.day), '[]'::jsonb)
      from days d
    ),
    'tasks', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'task', task, 'calls', calls, 'failures', failures, 'users', n_users,
        'input', i, 'output', o, 'cacheRead', cr, 'cacheWrite', cw
      ) order by calls desc), '[]'::jsonb)
      from (
        select task, sum(calls) as calls, sum(failures) as failures, count(distinct user_id) as n_users,
               sum(input_tokens) as i, sum(output_tokens) as o, sum(cache_read_tokens) as cr, sum(cache_write_tokens) as cw
        from ai where day >= v_from group by task
      ) x
    ),
    'tokensPrev', (
      select jsonb_build_object('input', coalesce(sum(input_tokens), 0), 'output', coalesce(sum(output_tokens), 0),
                                'cacheRead', coalesce(sum(cache_read_tokens), 0), 'cacheWrite', coalesce(sum(cache_write_tokens), 0))
      from ai where day < v_from
    ),
    'usage', (
      select jsonb_build_object(
        'reporting', count(*),
        'people', coalesce(avg(public.stat_num(stats, 'people')), 0),
        'messages', coalesce(avg(public.stat_num(stats, 'messages')), 0),
        'memories', coalesce(avg(public.stat_num(stats, 'memories')), 0),
        'dates', coalesce(avg(public.stat_num(stats, 'dates')), 0),
        'debriefs', coalesce(avg(public.stat_num(stats, 'debriefs')), 0),
        'badges', coalesce(avg(public.stat_num(stats, 'badges')), 0),
        'notifications', count(*) filter (where stats -> 'notifications' = 'true'::jsonb),
        'backup', (select count(*) from public.backups b join users u2 on u2.id = b.user_id)
      )
      from users where jsonb_typeof(stats -> 'people') = 'number'
    ),
    'objectives', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select left(stats ->> 'objective', 30) as k, count(*) as n from users where jsonb_typeof(stats -> 'objective') = 'string' group by 1) x),
    'apps', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select left(e.v, 30) as k, count(*) as n from users cross join lateral jsonb_array_elements_text(case when jsonb_typeof(stats -> 'apps') = 'array' then stats -> 'apps' else '[]'::jsonb end) as e(v) group by 1) x),
    'top', (
      select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.calls desc, x.minutes desc), '[]'::jsonb)
      from (
        select users.id, users.email, users.username, users.plan, users.last_seen_at as "lastSeenAt",
               coalesce((select sum(calls) from ai where ai.user_id = users.id and ai.day >= v_from), 0) as calls,
               coalesce((select sum(minutes) from act where act.user_id = users.id and act.day >= v_from), 0) as minutes
        from users
        order by calls desc, minutes desc
        limit 5
      ) x
      where x.calls > 0 or x.minutes > 0
    )
  ) into v_result;
  return v_result;
end;
$$;

revoke execute on function public.admin_overview(integer) from public, anon;
grant execute on function public.admin_overview(integer) to authenticated;

-- The account list, searched (email or username), filtered and sorted.
create or replace function public.admin_users(p_search text default null, p_filter text default null, p_sort text default 'recent', p_limit integer default 50, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_q text := nullif(trim(coalesce(p_search, '')), '');
  v_result jsonb;
begin
  if not public.caller_is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;

  with base as (
    select p.id, p.email, p.username, p.is_admin, p.created_at, p.last_seen_at, p.platform, p.plan as base_plan, p.plan_until, p.ai_bonus,
           public.effective_plan(p.plan, p.plan_until, p.is_admin) as plan,
           (u.banned_until is not null and u.banned_until > now()) as banned,
           u.last_sign_in_at,
           coalesce((select a.count from public.ai_usage a where a.user_id = p.id and a.day = v_today), 0) as ai_today,
           coalesce((select sum(t.calls) from public.ai_task_days t where t.user_id = p.id and t.day > v_today - 30), 0) as ai_30,
           coalesce((select sum(d.minutes) from public.activity_days d where d.user_id = p.id and d.day > v_today - 30), 0) as minutes_30,
           public.stat_num(p.stats, 'people') as people
    from public.profiles p
    join auth.users u on u.id = p.id
    where v_q is null
       or p.email ilike '%' || v_q || '%'
       or p.username ilike '%' || v_q || '%'
       or p.id::text = v_q
  ),
  filtered as (
    select * from base
    where case coalesce(p_filter, 'all')
      when 'online' then last_seen_at > now() - interval '3 minutes'
      when 'banned' then banned
      when 'active7' then last_seen_at > now() - interval '7 days'
      when 'granted' then plan_until is not null or ai_bonus > 0
      when 'free' then plan = 'free' and not is_admin
      when 'plus' then plan = 'plus' and not is_admin
      when 'gold' then plan = 'gold' and not is_admin
      when 'vip' then plan = 'vip' and not is_admin
      else true
    end
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'users', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'email', email, 'username', username, 'isAdmin', is_admin,
        'plan', plan, 'basePlan', base_plan, 'planUntil', plan_until, 'aiBonus', ai_bonus,
        'createdAt', created_at, 'lastSeenAt', last_seen_at, 'lastSignInAt', last_sign_in_at,
        'banned', banned, 'platform', platform, 'aiToday', ai_today, 'ai30', ai_30, 'minutes30', minutes_30, 'people', people
      ) order by
        case when p_sort = 'seen' then coalesce(last_seen_at, 'epoch'::timestamptz) end desc,
        case when p_sort = 'ai' then ai_30 end desc,
        case when p_sort = 'name' then lower(coalesce(nullif(username, ''), email)) end asc,
        created_at desc)
      from (select * from filtered
            order by
              case when p_sort = 'seen' then coalesce(last_seen_at, 'epoch'::timestamptz) end desc,
              case when p_sort = 'ai' then ai_30 end desc,
              case when p_sort = 'name' then lower(coalesce(nullif(username, ''), email)) end asc,
              created_at desc
            limit least(greatest(coalesce(p_limit, 50), 1), 200)
            offset greatest(coalesce(p_offset, 0), 0)) page
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

revoke execute on function public.admin_users(text, text, text, integer, integer) from public, anon;
grant execute on function public.admin_users(text, text, text, integer, integer) to authenticated;

-- Everything about one account: profile, sign-in, figures, the last 30 days, AI by feature,
-- backup size, the admin's note and the changes the admin made to it.
create or replace function public.admin_user(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_from date := (now() at time zone 'utc')::date - 29;
  v_result jsonb;
begin
  if not public.caller_is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'id', p.id, 'email', p.email, 'username', p.username, 'isAdmin', p.is_admin,
    'plan', public.effective_plan(p.plan, p.plan_until, p.is_admin), 'basePlan', p.plan, 'planUntil', p.plan_until, 'aiBonus', p.ai_bonus,
    'createdAt', p.created_at, 'lastSeenAt', p.last_seen_at, 'lastSignInAt', u.last_sign_in_at,
    'banned', (u.banned_until is not null and u.banned_until > now()),
    'platform', p.platform, 'appVersion', p.app_version, 'language', p.language,
    'stats', p.stats, 'statsAt', p.stats_at,
    'aiToday', coalesce((select a.count from public.ai_usage a where a.user_id = p.id and a.day = v_today), 0),
    'aiTotal', coalesce((select sum(t.calls) from public.ai_task_days t where t.user_id = p.id), 0),
    'activeDays', (select count(*) from public.activity_days d where d.user_id = p.id),
    'opensTotal', coalesce((select sum(d.opens) from public.activity_days d where d.user_id = p.id), 0),
    'minutesTotal', coalesce((select sum(d.minutes) from public.activity_days d where d.user_id = p.id), 0),
    'backup', (select jsonb_build_object('size', b.size_bytes, 'updatedAt', b.updated_at) from public.backups b where b.user_id = p.id),
    'note', (select n.note from public.admin_notes n where n.user_id = p.id),
    'series', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', d.day,
        'opens', coalesce((select a.opens from public.activity_days a where a.user_id = p.id and a.day = d.day), 0),
        'minutes', coalesce((select a.minutes from public.activity_days a where a.user_id = p.id and a.day = d.day), 0),
        'ai', coalesce((select sum(t.calls) from public.ai_task_days t where t.user_id = p.id and t.day = d.day), 0)
      ) order by d.day), '[]'::jsonb)
      from (select g::date as day from generate_series(v_from, v_today, interval '1 day') g) d
    ),
    'tasks', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'task', task, 'calls', calls, 'failures', failures, 'users', 1,
        'input', i, 'output', o, 'cacheRead', cr, 'cacheWrite', cw
      ) order by calls desc), '[]'::jsonb)
      from (
        select t.task, sum(t.calls) as calls, sum(t.failures) as failures,
               sum(t.input_tokens) as i, sum(t.output_tokens) as o, sum(t.cache_read_tokens) as cr, sum(t.cache_write_tokens) as cw
        from public.ai_task_days t where t.user_id = p.id and t.day >= v_from group by t.task
      ) x
    ),
    'log', (
      select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'action', l.action, 'detail', l.detail) order by l.at desc), '[]'::jsonb)
      from (select * from public.admin_log l2 where l2.target_id = p.id order by l2.at desc limit 30) l
    )
  ) into v_result
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.id = p_id;

  return v_result;
end;
$$;

revoke execute on function public.admin_user(uuid) from public, anon;
grant execute on function public.admin_user(uuid) to authenticated;

-- Changes an account. Only the keys present in p_changes are applied:
--   plan ('free'|'plus'|'gold'|'vip') with planUntil (ISO date or null = no end),
--   aiBonus (0..10000), username (2..30 chars, or null), note (text, '' clears it),
--   banned (true/false), resetToday (true: today's AI count back to 0).
-- Returns the account as admin_user() does.
create or replace function public.admin_update_user(p_id uuid, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := auth.uid();
  v_email text;
  v_is_admin boolean;
  v_plan text;
  v_until timestamptz;
  v_bonus integer;
  v_name text;
  v_note text;
begin
  if not public.caller_is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' then
    raise exception 'bad_changes' using errcode = '22023';
  end if;
  select p.email, p.is_admin into v_email, v_is_admin from public.profiles p where p.id = p_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if p_changes ? 'plan' then
    v_plan := p_changes ->> 'plan';
    if v_plan is null or v_plan not in ('free', 'plus', 'gold', 'vip') then
      raise exception 'bad_plan' using errcode = '22023';
    end if;
    v_until := case when v_plan = 'free' then null else nullif(p_changes ->> 'planUntil', '')::timestamptz end;
    if v_until is not null and v_until <= now() then
      raise exception 'bad_until' using errcode = '22023';
    end if;
    update public.profiles set plan = v_plan, plan_until = v_until where id = p_id;
    insert into public.admin_log (target_id, target_email, action, detail)
      values (p_id, v_email, 'plan', jsonb_build_object('plan', v_plan, 'until', v_until));
  end if;

  if p_changes ? 'aiBonus' then
    v_bonus := (p_changes ->> 'aiBonus')::integer;
    if v_bonus is null or v_bonus < 0 or v_bonus > 10000 then
      raise exception 'bad_bonus' using errcode = '22023';
    end if;
    update public.profiles set ai_bonus = v_bonus where id = p_id;
    insert into public.admin_log (target_id, target_email, action, detail)
      values (p_id, v_email, 'aiBonus', jsonb_build_object('bonus', v_bonus));
  end if;

  if p_changes ? 'username' then
    v_name := nullif(trim(coalesce(p_changes ->> 'username', '')), '');
    if v_name is not null and char_length(v_name) not between 2 and 30 then
      raise exception 'bad_username' using errcode = '22023';
    end if;
    update public.profiles set username = v_name where id = p_id;
    insert into public.admin_log (target_id, target_email, action, detail)
      values (p_id, v_email, 'username', jsonb_build_object('username', v_name));
  end if;

  if p_changes ? 'note' then
    v_note := trim(coalesce(p_changes ->> 'note', ''));
    if char_length(v_note) > 2000 then
      raise exception 'bad_note' using errcode = '22023';
    end if;
    if v_note = '' then
      delete from public.admin_notes where user_id = p_id;
    else
      insert into public.admin_notes (user_id, note, updated_at) values (p_id, v_note, now())
        on conflict (user_id) do update set note = excluded.note, updated_at = now();
    end if;
  end if;

  if p_changes ? 'banned' then
    if p_id = v_admin or v_is_admin then
      raise exception 'not_on_admin' using errcode = '42501';
    end if;
    if (p_changes ->> 'banned')::boolean then
      update auth.users set banned_until = now() + interval '100 years' where id = p_id;
      -- Signs the account out everywhere: its sessions (and their refresh tokens) go.
      delete from auth.sessions where user_id = p_id;
      insert into public.admin_log (target_id, target_email, action) values (p_id, v_email, 'ban');
    else
      update auth.users set banned_until = null where id = p_id;
      insert into public.admin_log (target_id, target_email, action) values (p_id, v_email, 'unban');
    end if;
  end if;

  if coalesce((p_changes ->> 'resetToday')::boolean, false) then
    delete from public.ai_usage where user_id = p_id and day = (now() at time zone 'utc')::date;
    insert into public.admin_log (target_id, target_email, action) values (p_id, v_email, 'resetToday');
  end if;

  return public.admin_user(p_id);
end;
$$;

revoke execute on function public.admin_update_user(uuid, jsonb) from public, anon;
grant execute on function public.admin_update_user(uuid, jsonb) to authenticated;

-- Deletes an account for good (everything cascades, as when a user deletes their own).
create or replace function public.admin_delete_user(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_is_admin boolean;
begin
  if not public.caller_is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  select p.email, p.is_admin into v_email, v_is_admin from public.profiles p where p.id = p_id;
  if not found then return false; end if;
  if p_id = auth.uid() or v_is_admin then
    raise exception 'not_on_admin' using errcode = '42501';
  end if;
  insert into public.admin_log (target_id, target_email, action) values (p_id, v_email, 'delete');
  delete from auth.users where id = p_id;
  return true;
end;
$$;

revoke execute on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;
