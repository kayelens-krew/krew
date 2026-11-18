-- When an Admin sets someone's password, sign that person out everywhere, at once.
--
-- Two parts:
--   * Their refresh tokens are deleted, so no device can renew its session.
--   * profiles.sessions_revoked_at is stamped. The permission checks (active_role and
--     can_edit_workers, which every policy and function goes through) refuse a token
--     issued before it, so a device that is still holding an access token (valid up to
--     an hour) loses access immediately instead of when the token runs out.
-- The browser sees the stamp on its own profile and signs out (src/lib/auth.tsx).

alter table public.profiles add column sessions_revoked_at timestamptz;

-- True when the caller's token was issued after their sessions were last ended.
create function private.session_current(p_revoked_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select p_revoked_at is null
      or coalesce((auth.jwt() ->> 'iat')::bigint, 0) >= floor(extract(epoch from p_revoked_at))
$$;

create or replace function private.active_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.active and private.session_current(p.sessions_revoked_at)
$$;

create or replace function private.can_edit_workers() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.role in ('admin', 'contributor') or (p.role in ('owner', 'deployer') and p.can_contribute)
    from public.profiles p
    where p.id = auth.uid() and p.active and private.session_current(p.sessions_revoked_at)), false)
$$;

revoke all on function private.session_current(timestamptz) from public;
grant execute on function private.session_current(timestamptz) to authenticated;

-- Called by the set-password Edge Function (service role) after the new password is saved.
create function public.end_user_sessions(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set sessions_revoked_at = now() where id = p_user_id;
  delete from auth.sessions where user_id = p_user_id;
end $$;

revoke all on function public.end_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.end_user_sessions(uuid) to service_role;
