-- Email invites, as in KOVA: an Admin enters one or more email addresses and a role,
-- KREW emails each person a one-time link, and the person sets up their own name,
-- username and password on /join. The role (and "Can also edit workers") comes from
-- the invite and can't be chosen by them.
--
-- Sign-in doesn't change: the Auth email stays <username>@accounts.kayelens.internal.
-- The real address is kept in profiles.contact_email, only to know who already has an
-- account. All writes go through the `invites` and `join` Edge Functions (service role).

-- ---------------------------------------------------------------------------
-- The person's real email (from the invite they accepted)
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column contact_email text check (contact_email = lower(btrim(contact_email)));
create unique index profiles_contact_email_key on public.profiles (contact_email);
-- Readable like the rest of the row (own row, or every row for an Admin); never
-- client-writable: authenticated keeps update on display_name only.

-- ---------------------------------------------------------------------------
-- Invites
-- ---------------------------------------------------------------------------
create table public.account_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role public.app_role not null,
  -- Only meaningful for Project owners and Deployers.
  can_contribute boolean not null default false,
  -- sha256 of the emailed link's token; the token itself is never stored.
  token_hash text not null unique,
  expires_at timestamptz not null,
  invited_by uuid references public.profiles (id) on delete set null,
  -- Who sent it last (a resend changes it), for the per-Admin hourly limit.
  sent_by uuid references public.profiles (id) on delete set null,
  sent_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_user_id uuid references public.profiles (id) on delete set null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);

-- One open invite per email.
create unique index account_invites_open_email_key on public.account_invites (email)
  where accepted_at is null and cancelled_at is null;
create index account_invites_sent_idx on public.account_invites (sent_by, sent_at desc);

alter table public.account_invites enable row level security;
revoke all on public.account_invites from anon, authenticated;
grant select on public.account_invites to authenticated;
grant select, insert, update, delete on public.account_invites to service_role;

create policy account_invites_select on public.account_invites for select to authenticated
  using (private.is_admin());

-- ---------------------------------------------------------------------------
-- An invited account doesn't wait for access, so don't tell the Admins it does.
-- ---------------------------------------------------------------------------
create or replace function private.announce_new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users u where u.id = new.id and u.raw_user_meta_data ? 'invite_id') then
    return new;
  end if;
  perform private.log_event('user.access_requested', 'user', new.id,
    'New account waiting for access: ' || coalesce(nullif(new.display_name, ''), new.email));
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Finishing an accepted invite (join Edge Function, service role only).
-- The invite is already claimed (accepted_at set) and the Auth user made.
-- Gives the account the invite's role and access, keeps the email, and records it
-- in the history as the inviting Admin's action.
-- ---------------------------------------------------------------------------
create function public.finish_invite(p_invite_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  i public.account_invites;
  v_name text;
  v_actor text;
  v_event bigint;
begin
  select * into i from public.account_invites
    where id = p_invite_id and accepted_at is not null and accepted_user_id is null and cancelled_at is null
    for update;
  if not found then
    raise exception 'This invite is no longer open.' using errcode = 'P0002';
  end if;

  update public.profiles
    set role = i.role,
        active = true,
        can_contribute = i.role in ('owner', 'deployer') and i.can_contribute,
        contact_email = i.email
    where id = p_user_id
    returning nullif(display_name, '') into v_name;
  if not found then
    raise exception 'The new account has no profile.' using errcode = 'P0002';
  end if;
  update public.account_invites set accepted_user_id = p_user_id where id = i.id;

  select nullif(p.display_name, '') into v_actor from public.profiles p where p.id = i.invited_by;
  insert into public.events (actor_id, actor_name, action, entity_type, entity_id, summary, details)
  values (i.invited_by, v_actor, 'user.joined', 'user', p_user_id,
    coalesce(v_name, i.email) || ' joined from an invite as ' || case i.role
      when 'owner' then 'Project owner' else initcap(i.role::text) end,
    jsonb_build_object('role', i.role, 'can_contribute', i.role in ('owner', 'deployer') and i.can_contribute))
  returning id into v_event;

  -- Every active Admin hears about it, the one who sent the invite included.
  insert into public.notifications (event_id, recipient_id)
  select v_event, p.id from public.profiles p
  where p.active and p.role = 'admin' and p.id <> p_user_id
  on conflict do nothing;
end $$;

revoke all on function public.finish_invite(uuid, uuid) from public, anon, authenticated;
grant execute on function public.finish_invite(uuid, uuid) to service_role;
