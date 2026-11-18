-- Forgot password by email, as in KOVA. Someone enters their username or email on
-- /forgot-password; if the account has an email (profiles.contact_email, from the
-- invite they accepted or set by an Admin), KREW emails a one-time link that works for
-- an hour. The answer is the same whether or not the account exists. Opening the link
-- and choosing a new password signs them out everywhere (0016).
-- The `account-email` Edge Function does the work with the service role.

-- ---------------------------------------------------------------------------
-- One-time reset links: only the sha256 of each token is kept.
-- ---------------------------------------------------------------------------
create table public.password_reset_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index password_reset_tokens_user_idx on public.password_reset_tokens (user_id, created_at desc);
alter table public.password_reset_tokens enable row level security;
revoke all on public.password_reset_tokens from anon, authenticated;
grant select, insert, update, delete on public.password_reset_tokens to service_role;

-- Requests per network, to slow down anyone trying addresses (service role only).
create table public.password_reset_requests (
  id bigint generated always as identity primary key,
  ip text not null,
  requested_at timestamptz not null default now()
);
create index password_reset_requests_ip_idx on public.password_reset_requests (ip, requested_at desc);
alter table public.password_reset_requests enable row level security;
revoke all on public.password_reset_requests from anon, authenticated;
grant select, insert, delete on public.password_reset_requests to service_role;
grant usage, select on sequence public.password_reset_requests_id_seq to service_role;

-- ---------------------------------------------------------------------------
-- An Admin adds or changes the email on an account (for accounts made before invites,
-- or a new address). Used only to send reset links. Null clears it.
-- ---------------------------------------------------------------------------
create function public.set_contact_email(p_user_id uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.profiles;
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  perform private.require_admin();
  select * into t from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'This account no longer exists.' using errcode = 'P0002';
  end if;
  if v_email is not null and v_email !~ '^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$' then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if v_email is not null and exists (select 1 from public.profiles p where p.contact_email = v_email and p.id <> t.id) then
    raise exception 'Another account already uses this email.' using errcode = '23505';
  end if;
  if t.contact_email is not distinct from v_email then
    return;
  end if;
  update public.profiles set contact_email = v_email where id = t.id;
  -- Unused reset links went to the old address; they stop working.
  update public.password_reset_tokens set used_at = now() where user_id = t.id and used_at is null;
  perform private.log_event('user.email_changed', 'user', t.id,
    case when v_email is null then 'Removed the email for ' else 'Set the email for ' end
      || coalesce(nullif(t.display_name, ''), t.email));
end $$;
revoke all on function public.set_contact_email(uuid, text) from public, anon;
grant execute on function public.set_contact_email(uuid, text) to authenticated;

-- Recorded by the Edge Function after a reset by email (service role, so the person
-- is the actor). They're told in the bell, like an Admin's Set password.
create function public.record_email_password_reset(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_event bigint;
begin
  select coalesce(nullif(display_name, ''), email) into v_name from public.profiles where id = p_user_id;
  insert into public.events (actor_id, actor_name, action, entity_type, entity_id, summary, details)
  values (p_user_id, v_name, 'user.password_reset_by_email', 'user', p_user_id,
    v_name || ' reset their password with an emailed link', '{}'::jsonb)
  returning id into v_event;
  insert into public.notifications (event_id, recipient_id) values (v_event, p_user_id) on conflict do nothing;
end $$;
revoke all on function public.record_email_password_reset(uuid) from public, anon, authenticated;
grant execute on function public.record_email_password_reset(uuid) to service_role;
