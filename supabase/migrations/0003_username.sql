-- Fil: keep each user's email and username on their profile.

alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists username text;

alter table public.profiles drop constraint if exists profiles_username_length;
alter table public.profiles add constraint profiles_username_length
  check (username is null or char_length(trim(username)) between 2 and 30);

update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is distinct from u.email;

-- Sign-up copies the email and the username chosen in the app (user metadata).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, username)
  values (new.id, new.email, nullif(trim(new.raw_user_meta_data ->> 'username'), ''))
  on conflict (id) do update set email = excluded.email, username = coalesce(public.profiles.username, excluded.username);
  return new;
end;
$$;

-- Keep the email in sync if the user changes it.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute procedure public.handle_user_email_change();

-- Users may change their own username, and nothing else (not their plan).
drop policy if exists "Users update their own username" on public.profiles;
create policy "Users update their own username" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (username) on public.profiles to authenticated;
