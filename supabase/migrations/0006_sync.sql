-- Fil 2.1: the encrypted backup becomes a sync between the user's devices
-- (phone, computer). Still one sealed document per user that the server
-- cannot read; it now carries a revision number, so two devices sending at
-- the same time can't overwrite each other: a device sends the revision it
-- started from, and the update only happens if nobody sent a newer one
-- meanwhile (the device then merges again and retries).

alter table public.backups add column if not exists rev bigint not null default 0;

-- Returns the new revision, or -1 when the copy changed since p_base_rev
-- (or was deleted after this device last synced: p_base_rev > 0 and no row).
-- p_base_rev < 0 replaces the copy whatever it holds (a new recovery code
-- was created): the revision still goes up, so the other devices notice the
-- change and ask for the new code instead of thinking the copy was deleted.
create or replace function public.sync_push(
  p_base_rev bigint,
  p_ciphertext text,
  p_nonce text,
  p_size integer,
  p_format integer
) returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_rev bigint;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  if p_base_rev < 0 then
    insert into public.backups (user_id, ciphertext, nonce, format, size_bytes, updated_at, rev)
    values (v_user, p_ciphertext, p_nonce, p_format, p_size, now(), 1)
    on conflict (user_id) do update
       set ciphertext = excluded.ciphertext, nonce = excluded.nonce, format = excluded.format,
           size_bytes = excluded.size_bytes, updated_at = now(), rev = public.backups.rev + 1
    returning rev into v_rev;
  elsif p_base_rev = 0 then
    insert into public.backups (user_id, ciphertext, nonce, format, size_bytes, updated_at, rev)
    values (v_user, p_ciphertext, p_nonce, p_format, p_size, now(), 1)
    on conflict (user_id) do nothing
    returning rev into v_rev;
    -- A copy already exists (rev 0 = an old backup from before sync): replace
    -- it only if it is still that old backup.
    if v_rev is null then
      update public.backups
         set ciphertext = p_ciphertext, nonce = p_nonce, format = p_format,
             size_bytes = p_size, updated_at = now(), rev = rev + 1
       where user_id = v_user and rev = 0
      returning rev into v_rev;
    end if;
  else
    update public.backups
       set ciphertext = p_ciphertext, nonce = p_nonce, format = p_format,
           size_bytes = p_size, updated_at = now(), rev = rev + 1
     where user_id = v_user and rev = p_base_rev
    returning rev into v_rev;
  end if;

  return coalesce(v_rev, -1);
end;
$$;

revoke all on function public.sync_push(bigint, text, text, integer, integer) from public, anon;
grant execute on function public.sync_push(bigint, text, text, integer, integer) to authenticated;
