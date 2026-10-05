-- Day 2: availability freshness setting, confirmation, explainable matching and
-- parser source retention. See docs/architecture.md → Matching and parser.

-- ---------------------------------------------------------------------------
-- Settings (Admin-editable, labelled product defaults)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  description text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

create function private.settings_validate() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.key = 'availability_fresh_days' then
    if jsonb_typeof(new.value) <> 'number' or (new.value)::int not between 1 and 90
       or (new.value)::numeric <> (new.value)::int then
      raise exception 'Freshness must be a whole number of days between 1 and 90.' using errcode = '22023';
    end if;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger app_settings_validate before insert or update on public.app_settings
  for each row execute function private.settings_validate();

create function private.settings_log() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.log_event('setting.updated', 'setting', null,
    'Changed setting ' || new.key || ' to ' || new.value::text, jsonb_build_object('key', new.key));
  return new;
end $$;
create trigger app_settings_log after update on public.app_settings
  for each row when (old.value is distinct from new.value) execute function private.settings_log();

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to authenticated;
grant update (value) on public.app_settings to authenticated;
create policy settings_select on public.app_settings for select to authenticated using (private.is_active());
create policy settings_update on public.app_settings for update to authenticated
  using (private.is_admin()) with check (private.is_admin());

insert into public.app_settings (key, value, description) values
  ('availability_fresh_days', '7'::jsonb,
   'Proposed product default: availability confirmed within this many days counts as current.');

create function private.fresh_days() returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value)::int from public.app_settings where key = 'availability_fresh_days'), 7)
$$;

-- Manila calendar date of an instant.
create function private.manila_date(ts timestamptz) returns date
language sql immutable set search_path = '' as $$
  select (ts at time zone 'Asia/Manila')::date
$$;

-- Unknown or stale confirmation of an otherwise available worker.
create function private.needs_confirmation(p_availability public.worker_availability, p_confirmed_at timestamptz)
returns boolean
language sql stable security definer set search_path = '' as $$
  select p_availability = 'available' and (
    p_confirmed_at is null
    or private.manila_date(now()) - private.manila_date(p_confirmed_at) > private.fresh_days()
  )
$$;

revoke all on function private.fresh_days(), private.manila_date(timestamptz),
  private.needs_confirmation(public.worker_availability, timestamptz) from public;
grant execute on function private.fresh_days(), private.manila_date(timestamptz),
  private.needs_confirmation(public.worker_availability, timestamptz) to authenticated;

-- Directory read model gains the server-side freshness flag (columns appended).
create or replace view public.worker_directory with (security_invoker = true) as
select
  w.*,
  coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'label', s.label, 'primary', ws.is_primary)
                     order by ws.is_primary desc, s.label)
    from public.worker_skills ws join public.skills s on s.id = ws.skill_id
    where ws.worker_id = w.id), '[]'::jsonb) as skills,
  coalesce((select array_agg(ws.skill_id) from public.worker_skills ws where ws.worker_id = w.id),
           '{}'::uuid[]) as skill_ids,
  (w.archived_at is null and private.needs_confirmation(w.availability, w.availability_confirmed_at)) as needs_confirmation
from public.workers w;

-- ---------------------------------------------------------------------------
-- Confirm availability (Admin/Contributor). Time and actor come from the database.
-- ---------------------------------------------------------------------------
create function public.confirm_worker_availability(
  p_worker_id uuid,
  p_availability public.worker_availability default 'available',
  p_available_from date default null
) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not private.can_edit_workers() then
    raise exception 'You don''t have permission to update availability.' using errcode = '42501';
  end if;
  update public.workers
  set availability = p_availability,
      available_from = p_available_from,
      availability_confirmed_at = now()
  where id = p_worker_id and archived_at is null;
  if not found then
    raise exception 'This worker is archived or no longer exists.' using errcode = 'P0002';
  end if;
end $$;
revoke all on function public.confirm_worker_availability(uuid, public.worker_availability, date) from public, anon;
grant execute on function public.confirm_worker_availability(uuid, public.worker_availability, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Explainable matching. Required skills, explicit availability and start-date
-- compatibility are filters; location relationship, freshness and experience rank.
-- No distances, travel times or scores are produced.
-- ---------------------------------------------------------------------------
create function private.location_match(
  p_worker_id uuid, p_w_province text, p_w_city text, p_travel boolean,
  p_province text, p_city text
) returns table (tier int, reason text)
language sql stable security definer set search_path = '' as $$
  with site as (
    select nullif(lower(btrim(p_province)), '') as prov, nullif(lower(btrim(p_city)), '') as city
  ), w as (
    select nullif(lower(btrim(p_w_province)), '') as prov, nullif(lower(btrim(p_w_city)), '') as city
  )
  select
    case
      when site.prov is null and site.city is null then 0
      when site.city is not null and w.city = site.city and (site.prov is null or w.prov is null or w.prov = site.prov) then 5
      when exists (
        select 1 from public.worker_work_areas a
        where a.worker_id = p_worker_id
          and (site.prov is null or lower(a.province) = site.prov)
          and (a.city is null or site.city is null or lower(a.city) = site.city)
          and (site.prov is not null or (site.city is not null and lower(a.city) = site.city))
      ) then 4
      when site.prov is not null and w.prov = site.prov and p_travel then 3
      when site.prov is not null and w.prov = site.prov then 2
      when p_travel then 1
      when w.prov is null and w.city is null then -1
      else -2
    end,
    case
      when site.prov is null and site.city is null then ''
      when site.city is not null and w.city = site.city and (site.prov is null or w.prov is null or w.prov = site.prov) then 'Same city'
      when exists (
        select 1 from public.worker_work_areas a
        where a.worker_id = p_worker_id
          and (site.prov is null or lower(a.province) = site.prov)
          and (a.city is null or site.city is null or lower(a.city) = site.city)
          and (site.prov is not null or (site.city is not null and lower(a.city) = site.city))
      ) then 'Preferred work area'
      when site.prov is not null and w.prov = site.prov and p_travel then 'Same province · Willing to travel'
      when site.prov is not null and w.prov = site.prov then 'Same province'
      when p_travel then 'Other area · Willing to travel'
      when w.prov is null and w.city is null then 'Location not recorded'
      else 'Other area · Not willing to travel'
    end
  from site, w
$$;
revoke all on function private.location_match(uuid, text, text, boolean, text, text) from public;
grant execute on function private.location_match(uuid, text, text, boolean, text, text) to authenticated;

-- Workers currently reserved by an active assignment. Day 3 replaces this body;
-- until assignments exist nobody is reserved.
create function private.reserved_worker_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select null::uuid where false
$$;
revoke all on function private.reserved_worker_ids() from public;
grant execute on function private.reserved_worker_ids() to authenticated;

create function public.match_workers(
  p_skill_ids uuid[],
  p_start_date date,
  p_province text default null,
  p_city text default null,
  p_limit int default 50
) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_result jsonb;
begin
  if not private.is_active() then
    raise exception 'You don''t have access to worker records.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_skill_ids), 0) = 0 then
    raise exception 'Choose at least one required skill.' using errcode = '22023';
  end if;
  if p_start_date is null then
    raise exception 'Choose a start date.' using errcode = '22023';
  end if;
  p_limit := least(greatest(coalesce(p_limit, 50), 1), 200);

  with skilled as (
    -- Required skills are strict: every selected skill, never silently relaxed.
    select w.*
    from public.workers w
    where w.archived_at is null
      and (select count(distinct ws.skill_id) from public.worker_skills ws
           where ws.worker_id = w.id and ws.skill_id = any (p_skill_ids)) = cardinality(array(select distinct unnest(p_skill_ids)))
  ), classified as (
    select s.*,
      case
        when s.availability <> 'available' then 'not_available'
        when s.id in (select private.reserved_worker_ids()) then 'reserved'
        when s.available_from is not null and s.available_from > p_start_date then 'later_start'
        when private.needs_confirmation(s.availability, s.availability_confirmed_at) then 'needs_confirmation'
        else 'match'
      end as grp,
      lm.tier, lm.reason
    from skilled s
    cross join lateral private.location_match(s.id, s.province, s.city, s.willing_to_travel, p_province, p_city) lm
  ), ranked as (
    select c.*, row_number() over (
      partition by c.grp
      order by c.tier desc, c.availability_confirmed_at desc nulls last, c.experience_years desc nulls last, c.full_name
    ) as rn
    from classified c
    where c.grp in ('match', 'needs_confirmation')
  ), rows as (
    select r.grp, r.rn, jsonb_build_object(
      'id', r.id,
      'full_name', r.full_name,
      'phone', r.phone,
      'email', r.email,
      'province', r.province,
      'city', r.city,
      'willing_to_travel', r.willing_to_travel,
      'experience_years', r.experience_years,
      'available_from', r.available_from,
      'availability_confirmed_at', r.availability_confirmed_at,
      'location_tier', r.tier,
      'location_reason', r.reason,
      'contact_ready', (r.phone is not null or r.email is not null),
      'skills', coalesce((
        select jsonb_agg(jsonb_build_object('id', sk.id, 'label', sk.label, 'primary', ws.is_primary)
                         order by ws.is_primary desc, sk.label)
        from public.worker_skills ws join public.skills sk on sk.id = ws.skill_id
        where ws.worker_id = r.id), '[]'::jsonb)
    ) as obj
    from ranked r
    where r.rn <= p_limit
  )
  select jsonb_build_object(
    'matches', coalesce((select jsonb_agg(obj order by rn) from rows where grp = 'match'), '[]'::jsonb),
    'needs_confirmation', coalesce((select jsonb_agg(obj order by rn) from rows where grp = 'needs_confirmation'), '[]'::jsonb),
    'totals', (select jsonb_build_object(
        'matches', count(*) filter (where grp = 'match'),
        'needs_confirmation', count(*) filter (where grp = 'needs_confirmation'),
        'not_available', count(*) filter (where grp = 'not_available'),
        'reserved', count(*) filter (where grp = 'reserved'),
        'later_start', count(*) filter (where grp = 'later_start'))
      from classified),
    'fresh_days', private.fresh_days()
  ) into v_result;
  return v_result;
end $$;
revoke all on function public.match_workers(uuid[], date, text, text, int) from public, anon;
grant execute on function public.match_workers(uuid[], date, text, text, int) to authenticated;

-- ---------------------------------------------------------------------------
-- Parser source retention for worker intake
-- ---------------------------------------------------------------------------
create table public.worker_intake_sources (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers (id) on delete restrict,
  original_text text not null check (char_length(original_text) between 1 and 10000),
  message_date date not null,
  parser_version text not null check (char_length(parser_version) <= 40),
  evidence jsonb not null default '{}'::jsonb,
  warnings jsonb not null default '[]'::jsonb,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index worker_intake_sources_worker_idx on public.worker_intake_sources (worker_id, created_at desc);

alter table public.worker_intake_sources enable row level security;
revoke all on public.worker_intake_sources from anon, authenticated;
grant select on public.worker_intake_sources to authenticated;
grant insert (worker_id, original_text, message_date, parser_version, evidence, warnings)
  on public.worker_intake_sources to authenticated;
create policy intake_select on public.worker_intake_sources for select to authenticated using (private.is_active());
create policy intake_insert on public.worker_intake_sources for insert to authenticated
  with check (private.can_edit_worker(worker_id) and created_by = auth.uid());

-- save_worker gains an optional parser source, saved in the same transaction.
drop function public.save_worker(jsonb, uuid[], uuid, jsonb, uuid, timestamptz);

create function public.save_worker(
  p_worker jsonb,
  p_skill_ids uuid[],
  p_primary_skill_id uuid,
  p_work_areas jsonb default '[]'::jsonb,
  p_worker_id uuid default null,
  p_expected_updated_at timestamptz default null,
  p_source jsonb default null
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

  if p_source is not null and nullif(btrim(p_source ->> 'original_text'), '') is not null then
    insert into public.worker_intake_sources (worker_id, original_text, message_date, parser_version, evidence, warnings)
    values (v_id, p_source ->> 'original_text', (p_source ->> 'message_date')::date,
            coalesce(p_source ->> 'parser_version', 'unknown'),
            coalesce(p_source -> 'evidence', '{}'::jsonb), coalesce(p_source -> 'warnings', '[]'::jsonb));
  end if;

  return v_id;
end $$;
revoke all on function public.save_worker(jsonb, uuid[], uuid, jsonb, uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.save_worker(jsonb, uuid[], uuid, jsonb, uuid, timestamptz, jsonb) to authenticated;
