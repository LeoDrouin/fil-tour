-- Fil: AI credits, referrals, the Fil keyboard's keys and friends' polls.
--
-- Credits: single AI requests, kept until used, on any plan. They are spent only once
-- the plan's own requests are used up (the free trial's, or today's on a paid plan).
-- They come from a referral today, from credit packs once payments are wired.
--
-- Referrals: each account has a short code. A new account (less than 7 days old) can
-- enter one code, once: both accounts get 3 credits; an account earns
-- from at most 20 referrals.
--
-- Keyboard keys: the Fil keyboard (iPhone and Android) can't share the app's sign-in,
-- so the app asks the server for a key of its own. Only its SHA-256 is stored here, by
-- the server (secret key); nothing else can read the table.
--
-- Polls ("ask your friends"): the question and the replies are encrypted on the phone,
-- the key travels only in the link (after the #), so this table holds ciphertext only.
-- Votes are numbers. A poll takes votes for 48 hours and is deleted a few days later.

-- ------------------------------------------------------------------ credits
alter table public.profiles add column if not exists ai_credits integer not null default 0;
alter table public.profiles drop constraint if exists profiles_ai_credits_range;
alter table public.profiles add constraint profiles_ai_credits_range check (ai_credits between 0 and 100000);

-- ----------------------------------------------------------------- referrals
alter table public.profiles add column if not exists referral_code text;
alter table public.profiles add column if not exists referred_by uuid references public.profiles (id) on delete set null;
alter table public.profiles add column if not exists referred_at timestamptz;
create unique index if not exists profiles_referral_code on public.profiles (referral_code) where referral_code is not null;
create index if not exists profiles_referred_by on public.profiles (referred_by) where referred_by is not null;

-- Users still may only change their username (0003): none of the columns above.

-- The caller's code (made on first ask), how many friends joined with it, the credits,
-- and whether the caller may still enter a friend's code.
create or replace function public.my_referral()
returns table (code text, invited integer, credits integer, can_claim boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_code text;
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_try integer := 0;
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  select p.referral_code into v_code from public.profiles p where p.id = v_user;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- Six characters without look-alikes (no O/0, I/1, L): easy to read out and type.
  while v_code is null and v_try < 20 loop
    v_try := v_try + 1;
    v_code := (
      select string_agg(substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1), '')
      from generate_series(1, 6)
    );
    begin
      update public.profiles set referral_code = v_code where id = v_user and referral_code is null;
    exception when unique_violation then
      v_code := null;
    end;
    select p.referral_code into v_code from public.profiles p where p.id = v_user;
  end loop;

  return query
    select p.referral_code,
           (select count(*)::integer from public.profiles r where r.referred_by = v_user),
           p.ai_credits,
           (p.referred_by is null and u.created_at > now() - interval '7 days')
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = v_user;
end;
$$;

revoke execute on function public.my_referral() from public, anon;
grant execute on function public.my_referral() to authenticated;

-- Enters a friend's code. Returns 'ok' (both accounts get v_credits credits), or why not: 'not_found', 'own' (the caller's own code, or the friend joined with the
-- caller's), 'already' (a code was entered before), 'too_late' (account older than 7 days).
create or replace function public.claim_referral(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_credits constant integer := 3;
  v_cap constant integer := 20;
  v_owner uuid;
  v_owner_by uuid;
  v_by uuid;
  v_created timestamptz;
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  select p.referred_by, u.created_at into v_by, v_created
    from public.profiles p join auth.users u on u.id = p.id
    where p.id = v_user
    for update of p;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_by is not null then
    return 'already';
  end if;
  if v_created <= now() - interval '7 days' then
    return 'too_late';
  end if;

  select p.id, p.referred_by into v_owner, v_owner_by
    from public.profiles p
    where p.referral_code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if v_owner is null then
    return 'not_found';
  end if;
  if v_owner = v_user or v_owner_by = v_user then
    return 'own';
  end if;

  update public.profiles
    set referred_by = v_owner, referred_at = now(), ai_credits = least(100000, ai_credits + v_credits)
    where id = v_user;
  -- The friend earns from their first 20 referrals; past that the newcomer still gets theirs.
  if (select count(*) from public.profiles r where r.referred_by = v_owner) <= v_cap then
    update public.profiles set ai_credits = least(100000, ai_credits + v_credits) where id = v_owner;
  end if;
  return 'ok';
end;
$$;

revoke execute on function public.claim_referral(text) from public, anon;
grant execute on function public.claim_referral(text) to authenticated;

-- ------------------------------------------------------------------- quota
-- Same as 0007, plus credits: when the plan's requests are used up, a credit is spent
-- instead (from_credit = true). Return type changed, so the function is replaced.

drop function if exists public.consume_ai_quota(uuid, integer, integer, integer, integer);

create or replace function public.consume_ai_quota(p_user uuid, p_free_total integer, p_plus integer, p_gold integer, p_vip integer)
returns table (allowed boolean, used integer, quota integer, plan text, blocked boolean, from_credit boolean, credits integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_admin boolean;
  v_bonus integer;
  v_credits integer;
  v_quota integer;
  v_used integer;
  v_day date := (now() at time zone 'utc')::date;
begin
  select public.effective_plan(p.plan, p.plan_until, p.is_admin), p.is_admin, p.ai_bonus, p.ai_credits
    into v_plan, v_admin, v_bonus, v_credits
    from public.profiles p where p.id = p_user
    for update;
  v_plan := coalesce(v_plan, 'free');
  v_credits := coalesce(v_credits, 0);

  if exists (select 1 from auth.users u where u.id = p_user and u.banned_until is not null and u.banned_until > now()) then
    return query select false, 0, 0, v_plan, true, false, v_credits;
    return;
  end if;

  if coalesce(v_admin, false) then
    v_quota := 1000000;
  elsif v_plan = 'free' then
    -- The free trial: every request ever, against the trial plus any bonus.
    v_quota := p_free_total + coalesce(v_bonus, 0);
    select coalesce(sum(u.count), 0)::integer into v_used from public.ai_usage u where u.user_id = p_user;
  else
    v_quota := (case v_plan when 'vip' then p_vip when 'gold' then p_gold when 'plus' then p_plus else p_free_total end) + coalesce(v_bonus, 0);
    select coalesce(u.count, 0) into v_used from public.ai_usage u where u.user_id = p_user and u.day = v_day;
  end if;
  v_used := coalesce(v_used, 0);

  if v_used >= v_quota then
    if v_credits <= 0 then
      return query select false, v_used, v_quota, v_plan, false, false, 0;
      return;
    end if;
    update public.profiles set ai_credits = ai_credits - 1 where id = p_user;
    insert into public.ai_usage as u (user_id, day, count)
      values (p_user, v_day, 1)
      on conflict (user_id, day) do update set count = u.count + 1;
    return query select true, v_used + 1, v_quota, v_plan, false, true, v_credits - 1;
    return;
  end if;

  -- The profile row is locked above, so this count can't race past the quota.
  insert into public.ai_usage as u (user_id, day, count)
    values (p_user, v_day, 1)
    on conflict (user_id, day) do update set count = u.count + 1;
  return query select true, v_used + 1, v_quota, v_plan, false, false, v_credits;
end;
$$;

revoke execute on function public.consume_ai_quota(uuid, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, integer, integer, integer, integer) to service_role;

-- ------------------------------------------------------------ keyboard keys
create table if not exists public.keyboard_keys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  key_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.keyboard_keys enable row level security;
-- No policies: only the server (secret key) reads and writes it.

-- ------------------------------------------------------------------- polls
create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users (id) on delete cascade,
  ciphertext text not null check (char_length(ciphertext) <= 24000),
  nonce text not null check (char_length(nonce) <= 64),
  options smallint not null check (options between 2 and 4),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours'
);
create index if not exists polls_owner on public.polls (owner, created_at desc);
create index if not exists polls_expires on public.polls (expires_at);
alter table public.polls enable row level security;

create table if not exists public.poll_votes (
  poll_id uuid not null references public.polls (id) on delete cascade,
  voter text not null check (char_length(voter) between 8 and 64),
  choice smallint not null,
  created_at timestamptz not null default now(),
  primary key (poll_id, voter)
);
alter table public.poll_votes enable row level security;
-- No policies on either table: everything goes through the functions below.

-- Votes per option, in order.
create or replace function public.poll_counts(p_id uuid, p_options integer)
returns integer[]
language sql
stable
security definer
set search_path = ''
as $$
  select array(
    select coalesce((select count(*)::integer from public.poll_votes v where v.poll_id = p_id and v.choice = g), 0)
    from generate_series(0, p_options - 1) g
    order by g
  )
$$;
revoke execute on function public.poll_counts(uuid, integer) from public, anon, authenticated;

-- Creates a poll from encrypted content. At most 20 a day per account; old polls go.
create or replace function public.create_poll(p_ciphertext text, p_nonce text, p_options integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  if p_options is null or p_options not between 2 and 4 then
    raise exception 'bad_options' using errcode = '22023';
  end if;
  if (select count(*) from public.polls p where p.owner = v_user and p.created_at > now() - interval '1 day') >= 20 then
    raise exception 'too_many' using errcode = '54000';
  end if;
  delete from public.polls where expires_at < now() - interval '5 days';
  insert into public.polls (owner, ciphertext, nonce, options) values (v_user, p_ciphertext, p_nonce, p_options::smallint)
    returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.create_poll(text, text, integer) from public, anon;
grant execute on function public.create_poll(text, text, integer) to authenticated;

-- A poll for anyone with its link: the ciphertext (only the link's key opens it),
-- whether it still takes votes, and the votes so far.
create or replace function public.get_poll(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'ciphertext', p.ciphertext, 'nonce', p.nonce, 'options', p.options,
    'expiresAt', p.expires_at, 'open', p.expires_at > now(),
    'counts', to_jsonb(public.poll_counts(p.id, p.options))
  )
  from public.polls p where p.id = p_id
$$;
revoke execute on function public.get_poll(uuid) from public;
grant execute on function public.get_poll(uuid) to anon, authenticated;

-- Votes (or changes one's vote) and returns the poll as get_poll does.
-- 'closed' and 'not_found' are raised; at most 300 voters per poll.
create or replace function public.vote_poll(p_id uuid, p_voter text, p_choice integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_options integer;
  v_expires timestamptz;
begin
  select p.options, p.expires_at into v_options, v_expires from public.polls p where p.id = p_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_expires <= now() then
    raise exception 'closed' using errcode = '55000';
  end if;
  if p_choice is null or p_choice < 0 or p_choice >= v_options then
    raise exception 'bad_choice' using errcode = '22023';
  end if;
  if p_voter is null or char_length(p_voter) not between 8 and 64 then
    raise exception 'bad_voter' using errcode = '22023';
  end if;
  if not exists (select 1 from public.poll_votes v where v.poll_id = p_id and v.voter = p_voter)
     and (select count(*) from public.poll_votes v where v.poll_id = p_id) >= 300 then
    raise exception 'full' using errcode = '54000';
  end if;
  insert into public.poll_votes (poll_id, voter, choice) values (p_id, p_voter, p_choice::smallint)
    on conflict (poll_id, voter) do update set choice = excluded.choice, created_at = now();
  return public.get_poll(p_id);
end;
$$;
revoke execute on function public.vote_poll(uuid, text, integer) from public;
grant execute on function public.vote_poll(uuid, text, integer) to anon, authenticated;

-- The owner deletes a poll before it expires.
create or replace function public.delete_poll(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.polls where id = p_id and owner = auth.uid();
  return found;
end;
$$;
revoke execute on function public.delete_poll(uuid) from public, anon;
grant execute on function public.delete_poll(uuid) to authenticated;

notify pgrst, 'reload schema';
