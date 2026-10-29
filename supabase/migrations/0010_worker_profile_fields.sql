-- Worker profile fields: expected daily rate, own tools/PPE, languages, certifications and an
-- emergency contact. The directory view gains filter-friendly columns for the new directory
-- filters (preferred-area provinces, contact readiness, valid certifications, ready date).

alter table public.workers
  add column daily_rate numeric(8, 2) check (daily_rate is null or daily_rate between 0 and 100000),
  add column has_own_tools boolean not null default false,
  add column languages text[] not null default '{}'
    check (cardinality(languages) <= 12),
  -- [{ "name": "TESDA NC II Welding (SMAW)", "expires_on": "2027-05-01" | null }]
  add column certifications jsonb not null default '[]'::jsonb
    check (jsonb_typeof(certifications) = 'array' and jsonb_array_length(certifications) <= 20),
  add column emergency_contact_name text
    check (emergency_contact_name is null or char_length(emergency_contact_name) <= 160),
  add column emergency_contact_phone text
    check (emergency_contact_phone is null or char_length(emergency_contact_phone) <= 40);

create index workers_languages_idx on public.workers using gin (languages);

grant insert (daily_rate, has_own_tools, languages, certifications, emergency_contact_name, emergency_contact_phone)
  on public.workers to authenticated;
grant update (daily_rate, has_own_tools, languages, certifications, emergency_contact_name, emergency_contact_phone)
  on public.workers to authenticated;

-- Clean the language and certification lists sent by the editor. Raises on bad input.
create function private.clean_languages(p jsonb) returns text[]
language plpgsql immutable set search_path = '' as $$
declare
  v text[];
begin
  select coalesce(array_agg(distinct btrim(x)) filter (where nullif(btrim(x), '') is not null), '{}')
  into v from jsonb_array_elements_text(coalesce(p, '[]'::jsonb)) x;
  if exists (select 1 from unnest(v) l where char_length(l) > 40) then
    raise exception 'Each language can be at most 40 characters.' using errcode = '22023';
  end if;
  return v;
end $$;

create function private.clean_certifications(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v jsonb;
begin
  if p is not null and jsonb_typeof(p) <> 'array' then
    raise exception 'Certifications must be a list.' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'name', btrim(c ->> 'name'),
      'expires_on', nullif(c ->> 'expires_on', '')::date) order by btrim(c ->> 'name')), '[]'::jsonb)
  into v
  from jsonb_array_elements(coalesce(p, '[]'::jsonb)) c
  where nullif(btrim(c ->> 'name'), '') is not null;
  if exists (select 1 from jsonb_array_elements(v) c where char_length(c ->> 'name') > 120) then
    raise exception 'Each certification name can be at most 120 characters.' using errcode = '22023';
  end if;
  return v;
end $$;

revoke all on function private.clean_languages(jsonb), private.clean_certifications(jsonb) from public;
grant execute on function private.clean_languages(jsonb), private.clean_certifications(jsonb) to authenticated;

create or replace function public.save_worker(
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
  v_languages text[] := private.clean_languages(p_worker -> 'languages');
  v_certifications jsonb := private.clean_certifications(p_worker -> 'certifications');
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
      experience_years, availability, available_from, availability_confirmed_at, notes,
      daily_rate, has_own_tools, languages, certifications, emergency_contact_name, emergency_contact_phone)
    values (
      p_worker ->> 'full_name', p_worker ->> 'phone', p_worker ->> 'email',
      p_worker ->> 'province', p_worker ->> 'city',
      coalesce((p_worker ->> 'willing_to_travel')::boolean, false),
      nullif(p_worker ->> 'experience_years', '')::numeric,
      coalesce(nullif(p_worker ->> 'availability', '')::public.worker_availability, 'available'),
      nullif(p_worker ->> 'available_from', '')::date,
      case when coalesce((p_worker ->> 'confirm_availability')::boolean, false) then now() end,
      p_worker ->> 'notes',
      nullif(p_worker ->> 'daily_rate', '')::numeric,
      coalesce((p_worker ->> 'has_own_tools')::boolean, false),
      v_languages, v_certifications,
      nullif(btrim(p_worker ->> 'emergency_contact_name'), ''),
      nullif(btrim(p_worker ->> 'emergency_contact_phone'), ''))
    returning id into v_id;
  else
    select w.updated_at into v_current from public.workers w where w.id = v_id for update;
    if not found then
      raise exception 'This worker no longer exists or you can''t see it.' using errcode = 'P0002';
    end if;
    if p_expected_updated_at is not null and v_current <> p_expected_updated_at then
      raise exception 'Someone else changed this worker. Reload to see the latest details.'
        using errcode = 'PT409';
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
      notes = p_worker ->> 'notes',
      daily_rate = nullif(p_worker ->> 'daily_rate', '')::numeric,
      has_own_tools = coalesce((p_worker ->> 'has_own_tools')::boolean, false),
      languages = v_languages,
      certifications = v_certifications,
      emergency_contact_name = nullif(btrim(p_worker ->> 'emergency_contact_name'), ''),
      emergency_contact_phone = nullif(btrim(p_worker ->> 'emergency_contact_phone'), '')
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

-- w.* expands at creation time, so new worker columns need the view rebuilt, not replaced.
drop view public.worker_directory;
create view public.worker_directory with (security_invoker = true) as
select
  w.*,
  coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'label', s.label, 'primary', ws.is_primary)
                     order by ws.is_primary desc, s.label)
    from public.worker_skills ws join public.skills s on s.id = ws.skill_id
    where ws.worker_id = w.id), '[]'::jsonb) as skills,
  coalesce((select array_agg(ws.skill_id) from public.worker_skills ws where ws.worker_id = w.id),
           '{}'::uuid[]) as skill_ids,
  (w.archived_at is null and private.needs_confirmation(w.availability, w.availability_confirmed_at)) as needs_confirmation,
  (select jsonb_build_object('id', a.id, 'status', a.status, 'project_id', a.project_id, 'project_name', p.name,
                             'start_date', a.start_date)
   from public.assignments a join public.projects p on p.id = a.project_id
   where a.worker_id = w.id and a.status in ('proposed', 'confirmed', 'deployed')) as active_assignment,
  -- Filter helpers for the directory.
  lower(btrim(w.province)) as province_norm,
  coalesce((select array_agg(distinct lower(btrim(wa.province))) from public.worker_work_areas wa
            where wa.worker_id = w.id), '{}'::text[]) as area_provinces,
  (w.phone_digits is not null or w.email_norm is not null) as has_contact,
  exists (select 1 from public.assignments a
          where a.worker_id = w.id and a.status in ('proposed', 'confirmed', 'deployed')) as is_assigned,
  -- Available from this date; no date recorded means available now.
  coalesce(w.available_from, date '-infinity') as ready_date,
  -- Names of certifications that haven't expired, lower-cased for searching.
  (select string_agg(lower(c ->> 'name'), '; ')
   from jsonb_array_elements(w.certifications) c
   where c ->> 'expires_on' is null or (c ->> 'expires_on')::date >= current_date) as valid_certifications
from public.workers w;

revoke all on public.worker_directory from anon, authenticated;
grant select on public.worker_directory to authenticated;

-- CSV export gains the new columns, so its result type changes.
drop function public.export_workers(boolean);
create function public.export_workers(p_include_archived boolean default false)
returns table (
  full_name text, phone text, email text, city text, province text, skills text, primary_skill text,
  experience_years numeric, willing_to_travel boolean, availability text, available_from date,
  availability_confirmed_at timestamptz, needs_confirmation boolean, current_assignment text,
  daily_rate numeric, has_own_tools boolean, languages text, certifications text,
  emergency_contact_name text, emergency_contact_phone text,
  archived boolean, added_at timestamptz
)
-- Volatile: it records an audit event for every export.
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform private.log_event('workers.exported', 'worker', null, 'Exported the worker list',
    jsonb_build_object('include_archived', p_include_archived));
  return query
  select d.full_name, d.phone, d.email, d.city, d.province,
    (select string_agg(s ->> 'label', '; ' order by s ->> 'label') from jsonb_array_elements(d.skills) s),
    (select s ->> 'label' from jsonb_array_elements(d.skills) s where (s ->> 'primary')::boolean limit 1),
    d.experience_years, d.willing_to_travel, d.availability::text, d.available_from, d.availability_confirmed_at,
    d.needs_confirmation,
    case when d.active_assignment is not null
      then (d.active_assignment ->> 'status') || ' · ' || (d.active_assignment ->> 'project_name') end,
    d.daily_rate, d.has_own_tools, array_to_string(d.languages, '; '),
    (select string_agg((c ->> 'name') || coalesce(' (expires ' || (c ->> 'expires_on') || ')', ''), '; ')
     from jsonb_array_elements(d.certifications) c),
    d.emergency_contact_name, d.emergency_contact_phone,
    d.archived_at is not null, d.created_at
  from public.worker_directory d
  where p_include_archived or d.archived_at is null
  order by d.full_name;
end $$;

revoke all on function public.export_workers(boolean) from public, anon;
grant execute on function public.export_workers(boolean) to authenticated;
