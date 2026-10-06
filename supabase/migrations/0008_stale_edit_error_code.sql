-- PostgREST 14 retries transactions that fail with 40001 (serialization failure), so a
-- stale edit raised with that code was retried until the request timed out. Raise it as
-- PT409 instead: PostgREST answers 409 Conflict and doesn't retry.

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
