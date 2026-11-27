-- Fil: three plans (free, gold, vip) with a daily AI quota each.
-- Plans are changed by the server or an admin only; users can read their own.

alter table public.profiles drop constraint if exists profiles_plan_check;
update public.profiles set plan = 'vip' where plan = 'premium';
alter table public.profiles add constraint profiles_plan_check check (plan in ('free', 'gold', 'vip'));

-- Accounts created before the sign-up trigger existed.
insert into public.profiles (id) select id from auth.users on conflict (id) do nothing;

drop function if exists public.consume_ai_quota(uuid, integer, integer);

create or replace function public.consume_ai_quota(p_user uuid, p_free integer, p_gold integer, p_vip integer)
returns table (allowed boolean, used integer, quota integer, plan text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_quota integer;
  v_used integer;
  v_day date := (now() at time zone 'utc')::date;
begin
  select p.plan into v_plan from public.profiles p where p.id = p_user;
  v_plan := coalesce(v_plan, 'free');
  v_quota := case v_plan when 'vip' then p_vip when 'gold' then p_gold else p_free end;

  insert into public.ai_usage as u (user_id, day, count)
    values (p_user, v_day, 1)
    on conflict (user_id, day) do update set count = u.count + 1
    where u.count < v_quota
    returning u.count into v_used;

  if v_used is null then
    select u.count into v_used from public.ai_usage u where u.user_id = p_user and u.day = v_day;
    return query select false, coalesce(v_used, 0), v_quota, v_plan;
  else
    return query select true, v_used, v_quota, v_plan;
  end if;
end;
$$;

revoke execute on function public.consume_ai_quota(uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, integer, integer, integer) to service_role;
