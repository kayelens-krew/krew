-- Years per skill (2026-11-25, user request): "every work they can do has years".
--
--  * worker_skills.years and applications.skill_years ({skill_id: years}).
--  * The apply form sends years for each skill; the longest also fills the overall
--    experience. Approving an application copies each skill's years to the worker.
--  * save_worker takes p_worker.skill_years; the directory's skills list carries years.
--  * Function and view bodies are copied from 0003 / 0010 / 0022 with only these changes.

alter table public.worker_skills
  add column years numeric(4, 1) check (years is null or years between 0 and 70);
alter table public.applications
  add column skill_years jsonb not null default '{}'::jsonb check (jsonb_typeof(skill_years) = 'object');
grant insert (skill_years), update (skill_years) on public.applications to authenticated;
-- As is_primary: the worker_skills policies decide who may edit (people who edit workers).
grant insert (years), update (years) on public.worker_skills to authenticated;

-- Years for one skill from a {skill_id: years} object, or null. Bad values raise 22023.
create function private.skill_years(p_years jsonb, p_skill uuid) returns numeric
language plpgsql immutable set search_path = '' as $$
declare
  v text := nullif(btrim(coalesce(p_years ->> p_skill::text, '')), '');
  n numeric;
begin
  if v is null then return null; end if;
  begin
    n := v::numeric;
  exception when invalid_text_representation then
    raise exception 'Years for each skill should be a number from 0 to 70.' using errcode = '22023';
  end;
  if n < 0 or n > 70 then
    raise exception 'Years for each skill should be a number from 0 to 70.' using errcode = '22023';
  end if;
  return round(n, 1);
end $$;
grant execute on function private.skill_years(jsonb, uuid) to authenticated, service_role;

-- Worker save (as 0010)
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
  -- Years per skill (0023), as {skill_id: years}. Callers that don't send it leave years alone.
  if p_worker ? 'skill_years' then
    update public.worker_skills ws
    set years = private.skill_years(p_worker -> 'skill_years', ws.skill_id)
    where ws.worker_id = v_id;
  end if;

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

-- Directory (skills carry years)
-- Same columns as the live view (pg_get_viewdef), so it can be replaced in place.
create or replace view public.worker_directory with (security_invoker = true) as
SELECT id,
    full_name,
    phone,
    email,
    province,
    city,
    willing_to_travel,
    experience_years,
    availability,
    available_from,
    availability_confirmed_at,
    availability_confirmed_by,
    notes,
    archived_at,
    archived_reason,
    source_application_id,
    phone_digits,
    email_norm,
    name_norm,
    created_by,
    updated_by,
    created_at,
    updated_at,
    daily_rate,
    has_own_tools,
    languages,
    certifications,
    emergency_contact_name,
    emergency_contact_phone,
    COALESCE(( SELECT jsonb_agg(jsonb_build_object('id', s.id, 'label', s.label, 'primary', ws.is_primary, 'years', ws.years) ORDER BY ws.is_primary DESC, s.label) AS jsonb_agg
           FROM worker_skills ws
             JOIN skills s ON s.id = ws.skill_id
          WHERE ws.worker_id = w.id), '[]'::jsonb) AS skills,
    COALESCE(( SELECT array_agg(ws.skill_id) AS array_agg
           FROM worker_skills ws
          WHERE ws.worker_id = w.id), '{}'::uuid[]) AS skill_ids,
    archived_at IS NULL AND private.needs_confirmation(availability, availability_confirmed_at) AS needs_confirmation,
    ( SELECT jsonb_build_object('id', a.id, 'status', a.status, 'project_id', a.project_id, 'project_name', p.name, 'start_date', a.start_date) AS jsonb_build_object
           FROM assignments a
             JOIN projects p ON p.id = a.project_id
          WHERE a.worker_id = w.id AND (a.status = ANY (ARRAY['proposed'::assignment_status, 'confirmed'::assignment_status, 'deployed'::assignment_status]))) AS active_assignment,
    lower(btrim(province)) AS province_norm,
    COALESCE(( SELECT array_agg(DISTINCT lower(btrim(wa.province))) AS array_agg
           FROM worker_work_areas wa
          WHERE wa.worker_id = w.id), '{}'::text[]) AS area_provinces,
    phone_digits IS NOT NULL OR email_norm IS NOT NULL AS has_contact,
    (EXISTS ( SELECT 1
           FROM assignments a
          WHERE a.worker_id = w.id AND (a.status = ANY (ARRAY['proposed'::assignment_status, 'confirmed'::assignment_status, 'deployed'::assignment_status])))) AS is_assigned,
    COALESCE(available_from, '-infinity'::date) AS ready_date,
    ( SELECT string_agg(lower(c.value ->> 'name'::text), '; '::text) AS string_agg
           FROM jsonb_array_elements(w.certifications) c(value)
          WHERE (c.value ->> 'expires_on'::text) IS NULL OR ((c.value ->> 'expires_on'::text)::date) >= CURRENT_DATE) AS valid_certifications
   FROM workers w;

-- Approve (as 0003; copies years)
create or replace function public.approve_application(p_application_id uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.applications;
  v_worker uuid;
  v_skill uuid;
  i int := 0;
begin
  perform private.require_admin();
  select * into a from public.applications where id = p_application_id for update;
  if not found then
    raise exception 'This application no longer exists.' using errcode = 'P0002';
  end if;
  if a.status = 'approved' then
    return jsonb_build_object('worker_id', a.worker_id, 'already_approved', true);
  end if;
  if a.status = 'rejected' then
    raise exception 'This application was rejected and can''t be approved.' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(a.skill_ids), 0) = 0 then
    raise exception 'Add at least one skill to the application before approving it.' using errcode = '22023';
  end if;

  perform private.enter_workflow();
  -- Availability starts unconfirmed: someone must check with the worker.
  insert into public.workers (full_name, phone, email, province, city, willing_to_travel, experience_years,
    availability, available_from, notes, source_application_id)
  values (a.full_name, a.phone, a.email, a.province, a.city, a.willing_to_travel, a.experience_years,
    'available', a.available_from,
    nullif(concat_ws(E'\n', a.notes, case when a.availability_note is not null then 'Availability: ' || a.availability_note end), ''),
    a.id)
  returning id into v_worker;

  foreach v_skill in array a.skill_ids loop
    i := i + 1;
    insert into public.worker_skills (worker_id, skill_id, is_primary, years)
    values (v_worker, v_skill, i = 1, private.skill_years(a.skill_years, v_skill))
    on conflict do nothing;
  end loop;

  if a.original_message is not null then
    insert into public.worker_intake_sources (worker_id, original_text, message_date, parser_version, warnings, created_by)
    values (v_worker, a.original_message, coalesce(a.message_date, private.manila_date(a.created_at)),
            coalesce(a.parser_version, 'manual'), a.parser_warnings, auth.uid());
  end if;

  update public.applications
  set status = 'approved', worker_id = v_worker, decided_at = now(), decided_by = auth.uid(),
      decision_note = nullif(btrim(coalesce(p_note, '')), '')
  where id = a.id;

  perform private.log_event('application.approved', 'application', a.id,
    'Approved application from ' || a.full_name, jsonb_build_object('worker_id', v_worker));
  return jsonb_build_object('worker_id', v_worker, 'already_approved', false);
end $$;

-- Public apply form (as 0022; years per skill)
create or replace function public.submit_application(p_token text, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.apply_links;
  v_name text := btrim(regexp_replace(coalesce(p ->> 'full_name', ''), '\s+', ' ', 'g'));
  v_phone text := btrim(coalesce(p ->> 'phone', ''));
  v_digits text := private.phone_key(p ->> 'phone');
  v_email text := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
  v_skills uuid[];
  v_exp numeric;
  v_from date;
  v_years jsonb := '{}'::jsonb;
  v_s uuid;
  v_id uuid;
begin
  l := private.open_apply_link(p_token);
  -- A bot filled the hidden field: answer as if it worked, save nothing.
  if nullif(btrim(coalesce(p ->> 'website', '')), '') is not null then
    return jsonb_build_object('ok', true);
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 160 then
    raise exception 'Enter your full name.' using errcode = '22023';
  end if;
  if char_length(v_digits) < 10 or char_length(v_digits) > 13 or char_length(v_phone) > 40 then
    raise exception 'Enter a mobile number we can call, e.g. 0917 123 4567.' using errcode = '22023';
  end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Check the email address, or leave it blank.' using errcode = '22023';
  end if;
  begin
    select coalesce(array_agg(distinct x::uuid), '{}') into v_skills
    from jsonb_array_elements_text(coalesce(p -> 'skill_ids', '[]'::jsonb)) x;
  exception when others then
    raise exception 'Choose your skills from the list.' using errcode = '22023';
  end;
  if cardinality(v_skills) = 0 or cardinality(v_skills) > 10
     or (select count(*) from public.skills s where s.id = any (v_skills) and s.active) <> cardinality(v_skills) then
    raise exception 'Choose at least one skill from the list (up to 10).' using errcode = '22023';
  end if;
  begin
    v_exp := nullif(btrim(coalesce(p ->> 'experience_years', '')), '')::numeric;
    v_from := nullif(btrim(coalesce(p ->> 'available_from', '')), '')::date;
  exception when others then
    raise exception 'Check the years of experience and the start date.' using errcode = '22023';
  end;
  -- Years for each chosen skill; the longest also becomes their overall experience.
  if jsonb_typeof(p -> 'skill_years') = 'object' then
    foreach v_s in array v_skills loop
      begin
        if nullif(btrim(coalesce(p -> 'skill_years' ->> v_s::text, '')), '') is not null then
          v_years := v_years || jsonb_build_object(v_s::text, (p -> 'skill_years' ->> v_s::text)::numeric);
        end if;
      exception when invalid_text_representation then
        raise exception 'Years for each skill should be a number from 0 to 70.' using errcode = '22023';
      end;
    end loop;
    if exists (select 1 from jsonb_each_text(v_years) y where y.value::numeric < 0 or y.value::numeric > 70) then
      raise exception 'Years for each skill should be a number from 0 to 70.' using errcode = '22023';
    end if;
    v_exp := coalesce((select max(y.value::numeric) from jsonb_each_text(v_years) y), v_exp);
  end if;
  if v_exp is not null and (v_exp < 0 or v_exp > 70) then
    raise exception 'Years of experience should be between 0 and 70.' using errcode = '22023';
  end if;
  if v_from is not null and (v_from < current_date - 31 or v_from > current_date + 730) then
    raise exception 'Check the date you can start.' using errcode = '22023';
  end if;
  if char_length(coalesce(p ->> 'province', '')) > 80 or char_length(coalesce(p ->> 'city', '')) > 80
     or char_length(coalesce(p ->> 'notes', '')) > 1000 then
    raise exception 'Some answers are too long. Shorten them and try again.' using errcode = '22023';
  end if;

  -- One per phone number a day: a second send is treated as received.
  perform pg_advisory_xact_lock(hashtext('apply:' || v_digits));
  if exists (select 1 from public.applications a
             where a.apply_link_id is not null and a.created_at > now() - interval '1 day'
               and private.phone_key(a.phone) = v_digits) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if (select count(*) from public.applications a where a.apply_link_id = l.id and a.created_at > now() - interval '1 day') >= 300
     or (select count(*) from public.applications a where a.apply_link_id is not null and a.created_at > now() - interval '1 day') >= 1000 then
    raise exception 'We’re getting a lot of applications right now. Please try again tomorrow.' using errcode = 'P0001';
  end if;

  insert into public.applications (full_name, phone, email, province, city, skill_ids, experience_years,
                                   willing_to_travel, available_from, notes, status, apply_link_id, project_id, skill_years)
  values (v_name, v_phone, v_email, nullif(btrim(coalesce(p ->> 'province', '')), ''), nullif(btrim(coalesce(p ->> 'city', '')), ''),
          v_skills, v_exp, coalesce((p ->> 'willing_to_travel')::boolean, false), v_from,
          nullif(btrim(coalesce(p ->> 'notes', '')), ''), 'new', l.id, l.project_id, v_years)
  returning id into v_id;
  return jsonb_build_object('ok', true);
end $$;
