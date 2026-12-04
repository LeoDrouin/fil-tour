-- Fil: the free plan becomes a trial. It gives a few AI requests in all (2 today),
-- never given back the next day; paid plans keep a daily quota.
--
-- The trial counts every request the account ever made (ai_usage, all days): an account
-- that once had a paid plan has had its trial. The admin's bonus adds to it, and the
-- admin's "reset today" gives back that day's requests, as before.
--
-- Same arguments as 0005, the first renamed (p_free -> p_free_total): the server sends
-- them by name. The profile row is locked for the check, so two requests at the same
-- moment can't both take the last trial request.

drop function if exists public.consume_ai_quota(uuid, integer, integer, integer, integer);

create or replace function public.consume_ai_quota(p_user uuid, p_free_total integer, p_plus integer, p_gold integer, p_vip integer)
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
    from public.profiles p where p.id = p_user
    for update;
  v_plan := coalesce(v_plan, 'free');

  if exists (select 1 from auth.users u where u.id = p_user and u.banned_until is not null and u.banned_until > now()) then
    return query select false, 0, 0, v_plan, true;
    return;
  end if;

  -- The free trial: every request ever, against the trial plus any bonus.
  if not coalesce(v_admin, false) and v_plan = 'free' then
    v_quota := p_free_total + coalesce(v_bonus, 0);
    select coalesce(sum(u.count), 0)::integer into v_used from public.ai_usage u where u.user_id = p_user;
    if v_used >= v_quota then
      return query select false, v_used, v_quota, v_plan, false;
      return;
    end if;
    insert into public.ai_usage as u (user_id, day, count)
      values (p_user, v_day, 1)
      on conflict (user_id, day) do update set count = u.count + 1;
    return query select true, v_used + 1, v_quota, v_plan, false;
    return;
  end if;

  -- A paid plan (or the admin): today's requests, against the day's quota.
  v_quota := case
    when coalesce(v_admin, false) then 1000000
    else (case v_plan when 'vip' then p_vip when 'gold' then p_gold when 'plus' then p_plus else p_free_total end) + coalesce(v_bonus, 0)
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

notify pgrst, 'reload schema';
