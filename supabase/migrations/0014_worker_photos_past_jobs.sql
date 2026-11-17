-- Worker photos and past jobs (2026-11-17, user request).
--
--  * Photos live in a private Storage bucket, `worker-photos`, at `<worker id>/<file id>.<ext>`.
--    Any active user can view them (through short-lived signed URLs); anyone who can edit
--    that worker can add or remove one. `workers.photo_path` points at the current photo and
--    changes only through set_worker_photo, which checks the file exists.
--  * Past jobs are work done before KREW (site/project, company, location, role, dates),
--    entered by anyone who can edit the worker. KREW assignments stay in `assignments`.

-- ---------------------------------------------------------------------------
-- Photo bucket (private, small images only)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('worker-photos', 'worker-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- The worker a photo belongs to, from its path; null for anything not shaped like ours.
create function private.photo_worker_id(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}\.(jpg|png|webp)$'
              then split_part(p_name, '/', 1)::uuid end
$$;

create policy worker_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'worker-photos' and private.is_active());
create policy worker_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'worker-photos' and private.photo_worker_id(name) is not null
              and private.can_edit_worker(private.photo_worker_id(name)));
create policy worker_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'worker-photos' and private.photo_worker_id(name) is not null
         and private.can_edit_worker(private.photo_worker_id(name)));
-- No update policy: a new photo is a new file, so cached copies never show the wrong person.

-- ---------------------------------------------------------------------------
-- Current photo on the worker
-- ---------------------------------------------------------------------------
alter table public.workers add column photo_path text
  check (photo_path is null or private.photo_worker_id(photo_path) = id);

-- Sets (or clears, with null) a worker's photo. Returns the previous path so the caller
-- can delete that file. The new file must already be uploaded for this worker.
create function public.set_worker_photo(p_worker_id uuid, p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_old text;
begin
  if not private.can_edit_worker(p_worker_id) then
    raise exception 'You can''t change this worker''s photo.' using errcode = '42501';
  end if;
  if p_path is not null then
    if private.photo_worker_id(p_path) is distinct from p_worker_id then
      raise exception 'That photo doesn''t belong to this worker.' using errcode = '22023';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'worker-photos' and o.name = p_path) then
      raise exception 'The photo didn''t finish uploading. Try again.' using errcode = 'P0002';
    end if;
  end if;
  select photo_path into v_old from public.workers where id = p_worker_id for update;
  update public.workers set photo_path = p_path where id = p_worker_id;
  return v_old;
end $$;

-- Same as 0001, plus a clearer event when only the photo changed.
create or replace function private.workers_log() returns trigger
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
    elsif v_changed = array['photo_path'] then
      perform private.log_event('worker.photo_changed', 'worker', new.id,
        case when new.photo_path is null then 'Removed the photo of ' else 'Changed the photo of ' end || new.full_name,
        jsonb_build_object('worker_id', new.id));
    elsif cardinality(v_changed) > 0 then
      perform private.log_event('worker.updated', 'worker', new.id, 'Updated worker ' || new.full_name,
        jsonb_build_object('fields', to_jsonb(v_changed)));
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Past jobs (before KREW)
-- ---------------------------------------------------------------------------
create table public.worker_past_jobs (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers (id) on delete restrict,
  project_name text not null check (char_length(btrim(project_name)) between 1 and 160),
  company text check (company is null or char_length(company) <= 160),
  site_province text check (site_province is null or char_length(site_province) <= 80),
  site_city text check (site_city is null or char_length(site_city) <= 80),
  role text check (role is null or char_length(role) <= 120),
  start_date date,
  end_date date,
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index worker_past_jobs_worker_idx on public.worker_past_jobs (worker_id, start_date desc nulls last);

create function private.worker_past_jobs_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.worker_id := old.worker_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.project_name := btrim(new.project_name);
  new.company := nullif(btrim(new.company), '');
  new.site_province := nullif(btrim(new.site_province), '');
  new.site_city := nullif(btrim(new.site_city), '');
  new.role := nullif(btrim(new.role), '');
  new.notes := nullif(btrim(new.notes), '');
  new.updated_at := now();
  return new;
end $$;
create trigger worker_past_jobs_stamp before insert or update on public.worker_past_jobs
  for each row execute function private.worker_past_jobs_stamp();

create function private.worker_past_jobs_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.worker_past_jobs;
  v_name text;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  select full_name into v_name from public.workers where id = r.worker_id;
  perform private.log_event(
    case tg_op when 'INSERT' then 'worker.past_job_added' when 'UPDATE' then 'worker.past_job_updated'
               else 'worker.past_job_removed' end,
    'worker', r.worker_id,
    case tg_op when 'INSERT' then 'Added past job at ' when 'UPDATE' then 'Updated past job at '
               else 'Removed past job at ' end || r.project_name || ' for ' || v_name,
    jsonb_build_object('worker_id', r.worker_id, 'past_job_id', r.id));
  return null;
end $$;
create trigger worker_past_jobs_log after insert or update or delete on public.worker_past_jobs
  for each row execute function private.worker_past_jobs_log();

alter table public.worker_past_jobs enable row level security;
revoke all on public.worker_past_jobs from anon, authenticated;
grant select, delete on public.worker_past_jobs to authenticated;
grant insert (worker_id, project_name, company, site_province, site_city, role, start_date, end_date, notes),
      update (project_name, company, site_province, site_city, role, start_date, end_date, notes)
  on public.worker_past_jobs to authenticated;
create policy past_jobs_select on public.worker_past_jobs for select to authenticated using (private.is_active());
create policy past_jobs_insert on public.worker_past_jobs for insert to authenticated
  with check (private.can_edit_worker(worker_id));
create policy past_jobs_update on public.worker_past_jobs for update to authenticated
  using (private.can_edit_worker(worker_id)) with check (private.can_edit_worker(worker_id));
create policy past_jobs_delete on public.worker_past_jobs for delete to authenticated
  using (private.can_edit_worker(worker_id));

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function public.set_worker_photo(uuid, text) from public, anon;
grant execute on function public.set_worker_photo(uuid, text) to authenticated;
revoke all on function private.photo_worker_id(text), private.worker_past_jobs_stamp(),
  private.worker_past_jobs_log() from public, anon, authenticated;
-- Storage and table policies run as the caller.
grant execute on function private.photo_worker_id(text) to authenticated;
grant execute on all functions in schema private to service_role;
