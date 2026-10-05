-- Day 1 foundation: profiles and roles, authorization helpers, skills, workers,
-- work areas and the append-only event log. See docs/architecture.md.
--
-- Security model
--   * Every table has RLS. anon gets nothing.
--   * authenticated gets column-level privileges only where the role matrix allows
--     writes; RLS decides which rows. Role/active are never client-writable.
--   * Helpers live in the unexposed "private" schema, are SECURITY DEFINER with an
--     empty search_path, and read the caller's *active* profile, so a suspended
--     user loses access even while their session token is still valid.

create extension if not exists pg_trgm with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create type public.app_role as enum ('admin', 'contributor', 'viewer');
create type public.worker_availability as enum ('available', 'unavailable', 'inactive');

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  display_name text not null default '' check (char_length(display_name) <= 120),
  role public.app_role not null default 'viewer',
  -- New accounts start without access until an Admin activates them.
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

-- Profile row for every auth user. Metadata only seeds the display name, never the role.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
                  split_part(coalesce(new.email, ''), '@', 1)), 120)
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.sync_profile_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.sync_profile_email();

-- ---------------------------------------------------------------------------
-- Authorization helpers (non-recursive: definer functions bypass profiles RLS)
-- ---------------------------------------------------------------------------
create function private.active_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.active
$$;

create function private.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.active_role() is not null
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.active_role() = 'admin', false)
$$;

create function private.can_edit_workers() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.active_role() in ('admin', 'contributor'), false)
$$;

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Only an active Admin can do this.' using errcode = '42501';
  end if;
end $$;

revoke all on all functions in schema private from public;
grant execute on function private.active_role(), private.is_active(), private.is_admin(),
  private.can_edit_workers(), private.require_admin() to authenticated;

-- Caller's own role for the UI. Grants nothing: policies call the private helpers.
create function public.my_access() returns table (role public.app_role, active boolean)
language sql stable security definer set search_path = '' as $$
  select p.role, p.active from public.profiles p where p.id = auth.uid()
$$;
revoke all on function public.my_access() from public, anon;
grant execute on function public.my_access() to authenticated;

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
-- The only self-editable column. Role and active change through Admin functions (Day 4).
grant update (display_name) on public.profiles to authenticated;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or private.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid() and private.is_active())
  with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- Event log (append-only). Written only by definer functions/triggers.
-- ---------------------------------------------------------------------------
create table public.events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_name text,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  summary text not null,
  -- Minimal change details: field names and statuses, not personal data.
  details jsonb not null default '{}'::jsonb
);
create index events_occurred_idx on public.events (occurred_at desc);
create index events_entity_idx on public.events (entity_type, entity_id, occurred_at desc);

create function private.forbid_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Event history is append-only.' using errcode = '42501';
end $$;
create trigger events_append_only before update or delete on public.events
  for each row execute function private.forbid_change();

alter table public.events enable row level security;
revoke all on public.events from anon, authenticated;
grant select on public.events to authenticated;
create policy events_select on public.events for select to authenticated
  using (private.is_active());

-- Actor comes from the session, never from request text.
create function private.log_event(
  p_action text, p_entity_type text, p_entity_id uuid, p_summary text,
  p_details jsonb default '{}'::jsonb
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
begin
  insert into public.events (actor_id, actor_name, action, entity_type, entity_id, summary, details)
  values (
    auth.uid(),
    (select nullif(p.display_name, '') from public.profiles p where p.id = auth.uid()),
    p_action, p_entity_type, p_entity_id, p_summary, coalesce(p_details, '{}'::jsonb)
  )
  returning id into v_id;
  return v_id;
end $$;
revoke all on function private.log_event(text, text, uuid, text, jsonb) from public;

-- ---------------------------------------------------------------------------
-- Skills dictionary (Admin-managed reference data)
-- ---------------------------------------------------------------------------
create table public.skills (
  id uuid primary key default gen_random_uuid(),
  label text not null unique check (char_length(btrim(label)) between 1 and 60),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger skills_touch before update on public.skills
  for each row execute function private.touch_updated_at();

create table public.skill_aliases (
  id uuid primary key default gen_random_uuid(),
  skill_id uuid not null references public.skills (id) on delete restrict,
  alias text not null unique check (alias = lower(btrim(alias)) and char_length(alias) between 1 and 60),
  created_at timestamptz not null default now()
);
create index skill_aliases_skill_idx on public.skill_aliases (skill_id);

alter table public.skills enable row level security;
alter table public.skill_aliases enable row level security;
revoke all on public.skills, public.skill_aliases from anon, authenticated;
grant select on public.skills, public.skill_aliases to authenticated;
grant insert (label, active), update (label, active) on public.skills to authenticated;
grant insert (skill_id, alias), delete on public.skill_aliases to authenticated;

create policy skills_select on public.skills for select to authenticated using (private.is_active());
create policy skills_insert on public.skills for insert to authenticated with check (private.is_admin());
create policy skills_update on public.skills for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy aliases_select on public.skill_aliases for select to authenticated using (private.is_active());
create policy aliases_insert on public.skill_aliases for insert to authenticated with check (private.is_admin());
create policy aliases_delete on public.skill_aliases for delete to authenticated using (private.is_admin());

-- ---------------------------------------------------------------------------
-- Workers
-- ---------------------------------------------------------------------------
create table public.workers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(btrim(full_name)) between 1 and 160),
  phone text check (phone is null or char_length(phone) <= 40),
  email text check (email is null or char_length(email) <= 254),
  province text check (province is null or char_length(province) <= 80),
  city text check (city is null or char_length(city) <= 80),
  willing_to_travel boolean not null default false,
  experience_years numeric(4, 1) check (experience_years is null or experience_years between 0 and 70),
  -- Explicit availability, independent of assignment reservations.
  availability public.worker_availability not null default 'available',
  available_from date,
  availability_confirmed_at timestamptz,
  availability_confirmed_by uuid references public.profiles (id) on delete set null,
  notes text check (notes is null or char_length(notes) <= 4000),
  archived_at timestamptz,
  archived_reason text,
  -- Linked by application approval (Day 3 adds the foreign key). One worker per application.
  source_application_id uuid unique,
  phone_digits text generated always as
    (nullif(right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10), '')) stored,
  email_norm text generated always as (nullif(lower(btrim(coalesce(email, ''))), '')) stored,
  name_norm text generated always as (lower(btrim(regexp_replace(full_name, '\s+', ' ', 'g')))) stored,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index workers_name_trgm on public.workers using gin (name_norm extensions.gin_trgm_ops);
create index workers_location_idx on public.workers (lower(province), lower(city));
create index workers_phone_idx on public.workers (phone_digits) where phone_digits is not null;
create index workers_email_idx on public.workers (email_norm) where email_norm is not null;
create index workers_state_idx on public.workers (availability, archived_at);

-- System-owned fields are set by the database, whatever the client sends.
create function private.workers_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    if new.availability_confirmed_at is not null then
      new.availability_confirmed_at := now();
      new.availability_confirmed_by := auth.uid();
    else
      new.availability_confirmed_by := null;
    end if;
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    if new.availability_confirmed_at is distinct from old.availability_confirmed_at then
      -- Confirming records server time and the confirming user; it cannot be backdated.
      if new.availability_confirmed_at is not null then
        new.availability_confirmed_at := now();
        new.availability_confirmed_by := auth.uid();
      else
        new.availability_confirmed_by := null;
      end if;
    else
      new.availability_confirmed_by := old.availability_confirmed_by;
    end if;
  end if;
  new.full_name := btrim(regexp_replace(new.full_name, '\s+', ' ', 'g'));
  new.phone := nullif(btrim(new.phone), '');
  new.email := nullif(lower(btrim(new.email)), '');
  new.province := nullif(btrim(new.province), '');
  new.city := nullif(btrim(new.city), '');
  new.notes := nullif(btrim(new.notes), '');
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger workers_stamp before insert or update on public.workers
  for each row execute function private.workers_stamp();

create function private.workers_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_changed text[];
begin
  if tg_op = 'INSERT' then
    perform private.log_event('worker.created', 'worker', new.id, 'Added worker ' || new.full_name);
    return new;
  end if;
  if new.archived_at is not null and old.archived_at is null then
    perform private.log_event('worker.archived', 'worker', new.id, 'Archived worker ' || new.full_name,
      jsonb_build_object('reason', new.archived_reason));
  elsif new.archived_at is null and old.archived_at is not null then
    perform private.log_event('worker.restored', 'worker', new.id, 'Restored worker ' || new.full_name);
  else
    select coalesce(array_agg(key order by key), '{}') into v_changed
    from jsonb_each(to_jsonb(new)) n
    where key not in ('updated_at', 'updated_by', 'availability_confirmed_by',
                      'phone_digits', 'email_norm', 'name_norm')
      and n.value is distinct from (to_jsonb(old) -> key);
    if v_changed = array['availability_confirmed_at'] then
      perform private.log_event('worker.availability_confirmed', 'worker', new.id,
        'Confirmed availability for ' || new.full_name,
        jsonb_build_object('availability', new.availability));
    elsif cardinality(v_changed) > 0 then
      perform private.log_event('worker.updated', 'worker', new.id, 'Updated worker ' || new.full_name,
        jsonb_build_object('fields', to_jsonb(v_changed)));
    end if;
  end if;
  return new;
end $$;
create trigger workers_log after insert or update on public.workers
  for each row execute function private.workers_log();

alter table public.workers enable row level security;
revoke all on public.workers from anon, authenticated;
grant select on public.workers to authenticated;
-- Worker-editable fields only. archived_*, source_application_id and audit fields are system-owned.
grant insert (full_name, phone, email, province, city, willing_to_travel, experience_years,
              availability, available_from, availability_confirmed_at, notes)
  on public.workers to authenticated;
grant update (full_name, phone, email, province, city, willing_to_travel, experience_years,
              availability, available_from, availability_confirmed_at, notes)
  on public.workers to authenticated;

create policy workers_select on public.workers for select to authenticated
  using (private.is_active());
create policy workers_insert on public.workers for insert to authenticated
  with check (private.can_edit_workers());
-- Archived workers are frozen for Contributors; an Admin restores them first.
create policy workers_update on public.workers for update to authenticated
  using (private.can_edit_workers() and (archived_at is null or private.is_admin()))
  with check (private.can_edit_workers());

-- ---------------------------------------------------------------------------
-- Worker skills and preferred work areas
-- ---------------------------------------------------------------------------
create table public.worker_skills (
  worker_id uuid not null references public.workers (id) on delete restrict,
  skill_id uuid not null references public.skills (id) on delete restrict,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (worker_id, skill_id)
);
create unique index worker_skills_one_primary on public.worker_skills (worker_id) where is_primary;
create index worker_skills_skill_idx on public.worker_skills (skill_id);

create table public.worker_work_areas (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers (id) on delete restrict,
  province text not null check (char_length(btrim(province)) between 1 and 80),
  city text check (city is null or char_length(city) <= 80),
  created_at timestamptz not null default now()
);
create unique index worker_work_areas_unique
  on public.worker_work_areas (worker_id, lower(province), lower(coalesce(city, '')));

alter table public.worker_skills enable row level security;
alter table public.worker_work_areas enable row level security;
revoke all on public.worker_skills, public.worker_work_areas from anon, authenticated;
grant select, delete on public.worker_skills, public.worker_work_areas to authenticated;
grant insert (worker_id, skill_id, is_primary), update (is_primary) on public.worker_skills to authenticated;
grant insert (worker_id, province, city) on public.worker_work_areas to authenticated;

create function private.can_edit_worker(p_worker_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_edit_workers() and exists (
    select 1 from public.workers w
    where w.id = p_worker_id and (w.archived_at is null or private.is_admin())
  )
$$;
revoke all on function private.can_edit_worker(uuid) from public;
grant execute on function private.can_edit_worker(uuid) to authenticated;

create policy worker_skills_select on public.worker_skills for select to authenticated using (private.is_active());
create policy worker_skills_insert on public.worker_skills for insert to authenticated
  with check (private.can_edit_worker(worker_id));
create policy worker_skills_update on public.worker_skills for update to authenticated
  using (private.can_edit_worker(worker_id)) with check (private.can_edit_worker(worker_id));
create policy worker_skills_delete on public.worker_skills for delete to authenticated
  using (private.can_edit_worker(worker_id));
create policy work_areas_select on public.worker_work_areas for select to authenticated using (private.is_active());
create policy work_areas_insert on public.worker_work_areas for insert to authenticated
  with check (private.can_edit_worker(worker_id));
create policy work_areas_delete on public.worker_work_areas for delete to authenticated
  using (private.can_edit_worker(worker_id));

-- ---------------------------------------------------------------------------
-- Save a worker with skills and work areas in one transaction.
-- SECURITY INVOKER: the caller's grants and RLS apply to every statement.
-- ---------------------------------------------------------------------------
create function public.save_worker(
  p_worker jsonb,
  p_skill_ids uuid[],
  p_primary_skill_id uuid,
  p_work_areas jsonb default '[]'::jsonb,
  p_worker_id uuid default null,
  p_expected_updated_at timestamptz default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := p_worker_id;
  v_current timestamptz;
  v_area jsonb;
begin
  if not private.can_edit_workers() then
    raise exception 'You don''t have permission to edit workers.' using errcode = '42501';
  end if;
  if nullif(btrim(p_worker ->> 'full_name'), '') is null then
    raise exception 'Enter the worker''s name.' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_skill_ids), 0) = 0 then
    raise exception 'Add at least one skill.' using errcode = '22023';
  end if;
  if p_primary_skill_id is not null and not (p_primary_skill_id = any (p_skill_ids)) then
    raise exception 'The primary skill must be one of the worker''s skills.' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.workers (full_name, phone, email, province, city, willing_to_travel,
      experience_years, availability, available_from, availability_confirmed_at, notes)
    values (
      p_worker ->> 'full_name', p_worker ->> 'phone', p_worker ->> 'email',
      p_worker ->> 'province', p_worker ->> 'city',
      coalesce((p_worker ->> 'willing_to_travel')::boolean, false),
      nullif(p_worker ->> 'experience_years', '')::numeric,
      coalesce(nullif(p_worker ->> 'availability', '')::public.worker_availability, 'available'),
      nullif(p_worker ->> 'available_from', '')::date,
      case when coalesce((p_worker ->> 'confirm_availability')::boolean, false) then now() end,
      p_worker ->> 'notes')
    returning id into v_id;
  else
    select w.updated_at into v_current from public.workers w where w.id = v_id for update;
    if not found then
      raise exception 'This worker no longer exists or you can''t see it.' using errcode = 'P0002';
    end if;
    if p_expected_updated_at is not null and v_current <> p_expected_updated_at then
      raise exception 'Someone else changed this worker. Reload to see the latest details.'
        using errcode = '40001';
    end if;
    update public.workers w set
      full_name = p_worker ->> 'full_name',
      phone = p_worker ->> 'phone',
      email = p_worker ->> 'email',
      province = p_worker ->> 'province',
      city = p_worker ->> 'city',
      willing_to_travel = coalesce((p_worker ->> 'willing_to_travel')::boolean, false),
      experience_years = nullif(p_worker ->> 'experience_years', '')::numeric,
      availability = coalesce(nullif(p_worker ->> 'availability', '')::public.worker_availability, w.availability),
      available_from = nullif(p_worker ->> 'available_from', '')::date,
      availability_confirmed_at = case
        when coalesce((p_worker ->> 'confirm_availability')::boolean, false) then now()
        else w.availability_confirmed_at end,
      notes = p_worker ->> 'notes'
    where w.id = v_id;
    if not found then
      raise exception 'You can''t edit this worker.' using errcode = '42501';
    end if;
    delete from public.worker_skills ws where ws.worker_id = v_id and not (ws.skill_id = any (p_skill_ids));
    delete from public.worker_work_areas wa where wa.worker_id = v_id;
  end if;

  insert into public.worker_skills (worker_id, skill_id, is_primary)
  select v_id, s, false from unnest(p_skill_ids) s
  on conflict (worker_id, skill_id) do nothing;
  update public.worker_skills ws set is_primary = (ws.skill_id = p_primary_skill_id)
  where ws.worker_id = v_id and ws.is_primary is distinct from (ws.skill_id is not distinct from p_primary_skill_id);

  for v_area in select * from jsonb_array_elements(coalesce(p_work_areas, '[]'::jsonb)) loop
    if nullif(btrim(v_area ->> 'province'), '') is not null then
      insert into public.worker_work_areas (worker_id, province, city)
      values (v_id, btrim(v_area ->> 'province'), nullif(btrim(v_area ->> 'city'), ''))
      on conflict do nothing;
    end if;
  end loop;

  return v_id;
end $$;
revoke all on function public.save_worker(jsonb, uuid[], uuid, jsonb, uuid, timestamptz) from public, anon;
grant execute on function public.save_worker(jsonb, uuid[], uuid, jsonb, uuid, timestamptz) to authenticated;

-- Admin-only archive/restore. Archive never deletes and requires a reason.
create function public.archive_worker(p_worker_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Enter a reason for archiving.' using errcode = '22023';
  end if;
  update public.workers set archived_at = now(), archived_reason = btrim(p_reason)
  where id = p_worker_id and archived_at is null;
  if not found then
    raise exception 'This worker is already archived or no longer exists.' using errcode = 'P0002';
  end if;
end $$;

create function public.restore_worker(p_worker_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.workers set archived_at = null, archived_reason = null
  where id = p_worker_id and archived_at is not null;
  if not found then
    raise exception 'This worker isn''t archived.' using errcode = 'P0002';
  end if;
end $$;
revoke all on function public.archive_worker(uuid, text), public.restore_worker(uuid) from public, anon;
grant execute on function public.archive_worker(uuid, text), public.restore_worker(uuid) to authenticated;

-- Likely duplicates for human review. Never merges. RLS applies (invoker).
create function public.find_worker_duplicates(
  p_name text, p_phone text default null, p_email text default null, p_exclude uuid default null
) returns table (id uuid, full_name text, city text, province text, reason text)
language sql stable security invoker set search_path = '' as $$
  with input as (
    select
      nullif(right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10), '') as phone_digits,
      nullif(lower(btrim(coalesce(p_email, ''))), '') as email_norm,
      lower(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'))) as name_norm
  )
  select w.id, w.full_name, w.city, w.province,
    case
      when w.phone_digits = i.phone_digits then 'Same phone number'
      when w.email_norm = i.email_norm then 'Same email'
      else 'Similar name'
    end
  from public.workers w, input i
  where (p_exclude is null or w.id <> p_exclude)
    and (
      w.phone_digits = i.phone_digits
      or w.email_norm = i.email_norm
      or (char_length(i.name_norm) >= 3 and extensions.similarity(w.name_norm, i.name_norm) >= 0.55)
    )
  order by (w.phone_digits = i.phone_digits) desc nulls last,
           extensions.similarity(w.name_norm, i.name_norm) desc
  limit 10
$$;
revoke all on function public.find_worker_duplicates(text, text, text, uuid) from public, anon;
grant execute on function public.find_worker_duplicates(text, text, text, uuid) to authenticated;

-- Directory read model with skills aggregated. security_invoker keeps the caller's RLS.
create view public.worker_directory with (security_invoker = true) as
select
  w.*,
  coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'label', s.label, 'primary', ws.is_primary)
                     order by ws.is_primary desc, s.label)
    from public.worker_skills ws join public.skills s on s.id = ws.skill_id
    where ws.worker_id = w.id), '[]'::jsonb) as skills,
  coalesce((select array_agg(ws.skill_id) from public.worker_skills ws where ws.worker_id = w.id),
           '{}'::uuid[]) as skill_ids
from public.workers w;
revoke all on public.worker_directory from anon, authenticated;
grant select on public.worker_directory to authenticated;

-- ---------------------------------------------------------------------------
-- Reference data: canonical construction skills and common English/Filipino aliases
-- ---------------------------------------------------------------------------
insert into public.skills (label) values
  ('Mason'), ('Carpenter'), ('Welder'), ('Electrician'), ('Plumber'), ('Painter'),
  ('Steelman'), ('Tile setter'), ('Heavy equipment operator'), ('Laborer'), ('Foreman'),
  ('Pipe fitter'), ('Scaffolder'), ('Ceiling and drywall installer'), ('Aircon technician'),
  ('Driver'), ('Surveyor'), ('Safety officer');

insert into public.skill_aliases (skill_id, alias)
select s.id, a.alias
from (values
  ('Mason', 'mason'), ('Mason', 'masonry'), ('Mason', 'kantero'), ('Mason', 'mason helper'),
  ('Carpenter', 'carpenter'), ('Carpenter', 'carpentry'), ('Carpenter', 'karpintero'),
  ('Carpenter', 'karpentero'), ('Carpenter', 'anluwagi'), ('Carpenter', 'panday'),
  ('Welder', 'welder'), ('Welder', 'welding'), ('Welder', 'manghihinang'), ('Welder', 'hinang'),
  ('Electrician', 'electrician'), ('Electrician', 'electrical'), ('Electrician', 'elektrisyan'),
  ('Electrician', 'elektrisista'),
  ('Plumber', 'plumber'), ('Plumber', 'plumbing'), ('Plumber', 'tubero'),
  ('Painter', 'painter'), ('Painter', 'painting'), ('Painter', 'pintor'),
  ('Steelman', 'steelman'), ('Steelman', 'steel man'), ('Steelman', 'rebar'), ('Steelman', 'rebar worker'),
  ('Steelman', 'bakal'), ('Steelman', 'steel worker'),
  ('Tile setter', 'tile setter'), ('Tile setter', 'tiles'), ('Tile setter', 'tile installer'),
  ('Tile setter', 'tiler'), ('Tile setter', 'baldosa'),
  ('Heavy equipment operator', 'heavy equipment operator'), ('Heavy equipment operator', 'operator'),
  ('Heavy equipment operator', 'backhoe operator'), ('Heavy equipment operator', 'crane operator'),
  ('Heavy equipment operator', 'equipment operator'),
  ('Laborer', 'laborer'), ('Laborer', 'labourer'), ('Laborer', 'helper'), ('Laborer', 'construction worker'),
  ('Laborer', 'trabahador'), ('Laborer', 'peon'), ('Laborer', 'utility'),
  ('Foreman', 'foreman'), ('Foreman', 'kapatas'), ('Foreman', 'leadman'),
  ('Pipe fitter', 'pipe fitter'), ('Pipe fitter', 'pipefitter'), ('Pipe fitter', 'fitter'),
  ('Scaffolder', 'scaffolder'), ('Scaffolder', 'scaffolding'),
  ('Ceiling and drywall installer', 'drywall'), ('Ceiling and drywall installer', 'ceiling installer'),
  ('Ceiling and drywall installer', 'gypsum'), ('Ceiling and drywall installer', 'ceiling'),
  ('Aircon technician', 'aircon technician'), ('Aircon technician', 'aircon tech'),
  ('Aircon technician', 'hvac'), ('Aircon technician', 'refrigeration'),
  ('Driver', 'driver'), ('Driver', 'drayber'), ('Driver', 'truck driver'),
  ('Surveyor', 'surveyor'), ('Surveyor', 'survey'),
  ('Safety officer', 'safety officer'), ('Safety officer', 'safety')
) as a (label, alias)
join public.skills s on s.label = a.label;

-- Lock down every private function, then re-grant only what RLS policies call.
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.active_role(), private.is_active(), private.is_admin(),
  private.can_edit_workers(), private.require_admin(), private.can_edit_worker(uuid) to authenticated;
