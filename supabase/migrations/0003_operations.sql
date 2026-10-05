-- Day 3: applications, projects and staffing requirements, assignments with
-- database-enforced reservation, shortlists and contact outcomes.
-- Admin performs every write here; Contributor stays worker-only.

create type public.application_status as enum ('new', 'under_review', 'approved', 'rejected');
create type public.project_status as enum ('planned', 'active', 'on_hold', 'completed');
create type public.assignment_status as enum ('proposed', 'confirmed', 'deployed', 'completed', 'cancelled');
create type public.contact_outcome as enum ('not_contacted', 'no_response', 'interested', 'declined', 'availability_confirmed');

-- Decisions and lifecycle changes may only happen inside the functions below.
-- They set this transaction-local flag; triggers refuse the change otherwise.
create function private.in_workflow() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('app.workflow', true), '') = 'on'
$$;

create function private.enter_workflow() returns void
language sql volatile set search_path = '' as $$
  select set_config('app.workflow', 'on', true)
$$;

create function private.valid_skill_ids(p_ids uuid[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(cardinality(p_ids), 0) = 0
    or (select count(*) from public.skills s where s.id = any (p_ids)) = cardinality(array(select distinct unnest(p_ids)))
$$;

-- ---------------------------------------------------------------------------
-- Applications
-- ---------------------------------------------------------------------------
create table public.applications (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(btrim(full_name)) between 1 and 160),
  phone text check (phone is null or char_length(phone) <= 40),
  email text check (email is null or char_length(email) <= 254),
  province text check (province is null or char_length(province) <= 80),
  city text check (city is null or char_length(city) <= 80),
  skill_ids uuid[] not null default '{}' check (private.valid_skill_ids(skill_ids)),
  experience_years numeric(4, 1) check (experience_years is null or experience_years between 0 and 70),
  willing_to_travel boolean not null default false,
  available_from date,
  availability_note text check (availability_note is null or char_length(availability_note) <= 500),
  notes text check (notes is null or char_length(notes) <= 4000),
  original_message text check (original_message is null or char_length(original_message) <= 10000),
  message_date date,
  parser_version text check (parser_version is null or char_length(parser_version) <= 40),
  parser_warnings jsonb not null default '[]'::jsonb,
  status public.application_status not null default 'new',
  decided_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  decision_note text check (decision_note is null or char_length(decision_note) <= 1000),
  worker_id uuid unique references public.workers (id) on delete restrict,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index applications_status_idx on public.applications (status, created_at desc);
create index applications_name_trgm on public.applications using gin (lower(full_name) extensions.gin_trgm_ops);

alter table public.workers
  add constraint workers_source_application_fk foreign key (source_application_id)
  references public.applications (id) on delete restrict;

create function private.applications_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    if new.status not in ('new', 'under_review') and not private.in_workflow() then
      raise exception 'New applications start as New or Under review.' using errcode = '42501';
    end if;
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    if not private.in_workflow() then
      if old.status in ('approved', 'rejected') then
        raise exception 'Decided applications can''t be changed.' using errcode = '42501';
      end if;
      if new.status in ('approved', 'rejected') then
        raise exception 'Use Approve or Reject to decide an application.' using errcode = '42501';
      end if;
      if new.worker_id is distinct from old.worker_id or new.decided_at is distinct from old.decided_at
         or new.decided_by is distinct from old.decided_by then
        raise exception 'Decision fields are set by the database.' using errcode = '42501';
      end if;
    end if;
  end if;
  new.full_name := btrim(regexp_replace(new.full_name, '\s+', ' ', 'g'));
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger applications_guard before insert or update on public.applications
  for each row execute function private.applications_guard();

create function private.applications_log() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_event('application.created', 'application', new.id, 'New application from ' || new.full_name);
  elsif new.status is distinct from old.status and new.status = 'under_review' then
    perform private.log_event('application.review_started', 'application', new.id, 'Started reviewing ' || new.full_name);
  elsif not private.in_workflow() then
    perform private.log_event('application.updated', 'application', new.id, 'Updated application from ' || new.full_name);
  end if;
  return new;
end $$;
create trigger applications_log after insert or update on public.applications
  for each row execute function private.applications_log();

alter table public.applications enable row level security;
revoke all on public.applications from anon, authenticated;
grant select on public.applications to authenticated;
grant insert (full_name, phone, email, province, city, skill_ids, experience_years, willing_to_travel, available_from,
              availability_note, notes, original_message, message_date, parser_version, parser_warnings, status)
  on public.applications to authenticated;
grant update (full_name, phone, email, province, city, skill_ids, experience_years, willing_to_travel, available_from,
              availability_note, notes, status)
  on public.applications to authenticated;
create policy applications_select on public.applications for select to authenticated using (private.is_active());
create policy applications_insert on public.applications for insert to authenticated with check (private.is_admin());
create policy applications_update on public.applications for update to authenticated
  using (private.is_admin()) with check (private.is_admin());

-- Approve: lock, recheck, create exactly one linked worker, record the decision.
-- Retries return the existing worker instead of creating another.
create function public.approve_application(p_application_id uuid, p_note text default null) returns jsonb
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
    insert into public.worker_skills (worker_id, skill_id, is_primary) values (v_worker, v_skill, i = 1)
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

create function public.reject_application(p_application_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.applications;
begin
  perform private.require_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Enter a reason for rejecting.' using errcode = '22023';
  end if;
  select * into a from public.applications where id = p_application_id for update;
  if not found then
    raise exception 'This application no longer exists.' using errcode = 'P0002';
  end if;
  if a.status = 'rejected' then
    return;
  end if;
  if a.status = 'approved' then
    raise exception 'This application was already approved.' using errcode = 'P0001';
  end if;
  perform private.enter_workflow();
  update public.applications
  set status = 'rejected', decided_at = now(), decided_by = auth.uid(), decision_note = btrim(p_reason)
  where id = a.id;
  perform private.log_event('application.rejected', 'application', a.id,
    'Rejected application from ' || a.full_name, jsonb_build_object('reason', btrim(p_reason)));
end $$;

-- ---------------------------------------------------------------------------
-- Projects and staffing requirements
-- ---------------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  site_province text check (site_province is null or char_length(site_province) <= 80),
  site_city text check (site_city is null or char_length(site_city) <= 80),
  site_address text check (site_address is null or char_length(site_address) <= 300),
  start_date date,
  end_date date,
  status public.project_status not null default 'planned',
  notes text check (notes is null or char_length(notes) <= 4000),
  archived_at timestamptz,
  archived_reason text,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index projects_state_idx on public.projects (archived_at, status);

create function private.projects_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.name := btrim(new.name);
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger projects_stamp before insert or update on public.projects
  for each row execute function private.projects_stamp();

create function private.projects_log() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_event('project.created', 'project', new.id, 'Created project ' || new.name);
  elsif new.archived_at is not null and old.archived_at is null then
    perform private.log_event('project.archived', 'project', new.id, 'Archived project ' || new.name,
      jsonb_build_object('reason', new.archived_reason));
  elsif new.archived_at is null and old.archived_at is not null then
    perform private.log_event('project.restored', 'project', new.id, 'Restored project ' || new.name);
  elsif new.status is distinct from old.status then
    perform private.log_event('project.status_changed', 'project', new.id,
      'Project ' || new.name || ' is now ' || replace(new.status::text, '_', ' '), jsonb_build_object('status', new.status));
  else
    perform private.log_event('project.updated', 'project', new.id, 'Updated project ' || new.name);
  end if;
  return new;
end $$;
create trigger projects_log after insert or update on public.projects
  for each row execute function private.projects_log();

create table public.project_requirements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete restrict,
  skill_id uuid not null references public.skills (id) on delete restrict,
  headcount int not null check (headcount between 1 and 500),
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, skill_id)
);
create trigger project_requirements_touch before update on public.project_requirements
  for each row execute function private.touch_updated_at();

alter table public.projects enable row level security;
alter table public.project_requirements enable row level security;
revoke all on public.projects, public.project_requirements from anon, authenticated;
grant select on public.projects, public.project_requirements to authenticated;
grant insert (name, site_province, site_city, site_address, start_date, end_date, status, notes),
      update (name, site_province, site_city, site_address, start_date, end_date, status, notes)
  on public.projects to authenticated;
grant insert (project_id, skill_id, headcount, notes), update (headcount, notes), delete
  on public.project_requirements to authenticated;
create policy projects_select on public.projects for select to authenticated using (private.is_active());
create policy projects_insert on public.projects for insert to authenticated with check (private.is_admin());
create policy projects_update on public.projects for update to authenticated
  using (private.is_admin() and archived_at is null) with check (private.is_admin());
create policy requirements_select on public.project_requirements for select to authenticated using (private.is_active());
create policy requirements_insert on public.project_requirements for insert to authenticated
  with check (private.is_admin() and exists (select 1 from public.projects p where p.id = project_id and p.archived_at is null));
create policy requirements_update on public.project_requirements for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy requirements_delete on public.project_requirements for delete to authenticated
  using (private.is_admin());

-- ---------------------------------------------------------------------------
-- Assignments: one active (Proposed/Confirmed/Deployed) assignment per worker
-- ---------------------------------------------------------------------------
create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers (id) on delete restrict,
  project_id uuid not null references public.projects (id) on delete restrict,
  skill_id uuid not null references public.skills (id) on delete restrict,
  start_date date not null,
  end_date date,
  status public.assignment_status not null default 'proposed',
  proposed_at timestamptz not null default now(),
  confirmed_at timestamptz,
  deployed_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 1000),
  dismissed boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  check (status <> 'cancelled' or cancel_reason is not null)
);
create unique index assignments_one_active_per_worker on public.assignments (worker_id)
  where status in ('proposed', 'confirmed', 'deployed');
create index assignments_project_idx on public.assignments (project_id, status);
create index assignments_status_idx on public.assignments (status, updated_at desc);

create function private.assignments_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not private.in_workflow() then
    raise exception 'Assignments change only through their workflow actions.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger assignments_guard before insert or update on public.assignments
  for each row execute function private.assignments_guard();
create trigger assignments_no_delete before delete on public.assignments
  for each row execute function private.forbid_change();

alter table public.assignments enable row level security;
revoke all on public.assignments from anon, authenticated;
grant select on public.assignments to authenticated;
create policy assignments_select on public.assignments for select to authenticated using (private.is_active());

-- Matching and pickers exclude reserved workers (replaces the Day 2 stub).
create or replace function private.reserved_worker_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.worker_id from public.assignments a where a.status in ('proposed', 'confirmed', 'deployed')
$$;

-- Workers can't be archived while reserved.
create or replace function public.archive_worker(p_worker_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Enter a reason for archiving.' using errcode = '22023';
  end if;
  perform 1 from public.workers where id = p_worker_id for update;
  if exists (select 1 from public.assignments a where a.worker_id = p_worker_id
             and a.status in ('proposed', 'confirmed', 'deployed')) then
    raise exception 'This worker has an active assignment. Complete or cancel it first.' using errcode = 'P0001';
  end if;
  update public.workers set archived_at = now(), archived_reason = btrim(p_reason)
  where id = p_worker_id and archived_at is null;
  if not found then
    raise exception 'This worker is already archived or no longer exists.' using errcode = 'P0002';
  end if;
end $$;

create function private.worker_assignable(w public.workers, p_start date) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when w.archived_at is not null then 'This worker is archived.'
    when w.availability = 'inactive' then 'This worker is marked inactive.'
    when w.availability = 'unavailable' then 'This worker is marked unavailable.'
    when w.available_from is not null and w.available_from > p_start then
      'This worker is only available from ' || to_char(w.available_from, 'Mon DD, YYYY') || '.'
    else null
  end
$$;

create function public.create_assignment(
  p_worker_id uuid, p_project_id uuid, p_skill_id uuid, p_start_date date, p_end_date date default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  w public.workers;
  p public.projects;
  v_problem text;
  v_id uuid;
begin
  perform private.require_admin();
  if p_start_date is null then
    raise exception 'Choose a start date.' using errcode = '22023';
  end if;
  if p_end_date is not null and p_end_date < p_start_date then
    raise exception 'The end date is before the start date.' using errcode = '22023';
  end if;
  select * into p from public.projects where id = p_project_id for share;
  if not found or p.archived_at is not null then
    raise exception 'This project is archived or no longer exists.' using errcode = 'P0002';
  end if;
  if p.status = 'completed' then
    raise exception 'This project is completed. Reopen it before assigning workers.' using errcode = 'P0001';
  end if;
  -- Lock the worker so concurrent proposals for the same person queue up here.
  select * into w from public.workers where id = p_worker_id for update;
  if not found then
    raise exception 'This worker no longer exists.' using errcode = 'P0002';
  end if;
  v_problem := private.worker_assignable(w, p_start_date);
  if v_problem is not null then
    raise exception '%', v_problem || ' Choose another worker.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.worker_skills ws where ws.worker_id = w.id and ws.skill_id = p_skill_id) then
    raise exception 'This worker doesn''t have the required skill. Choose another worker.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.assignments a where a.worker_id = w.id and a.status in ('proposed', 'confirmed', 'deployed')) then
    raise exception 'This worker was assigned by someone else. Choose another worker.' using errcode = 'P0001';
  end if;

  perform private.enter_workflow();
  begin
    insert into public.assignments (worker_id, project_id, skill_id, start_date, end_date, status, created_by)
    values (w.id, p.id, p_skill_id, p_start_date, p_end_date, 'proposed', auth.uid())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'This worker was assigned by someone else. Choose another worker.' using errcode = 'P0001';
  end;
  perform private.log_event('assignment.proposed', 'assignment', v_id,
    'Proposed ' || w.full_name || ' for ' || p.name,
    jsonb_build_object('worker_id', w.id, 'project_id', p.id, 'status', 'proposed'));
  return v_id;
end $$;

-- Proposed → Confirmed → Deployed → Completed; Proposed/Confirmed/Deployed → Cancelled.
-- Dismissal is a cancellation of a deployed worker with a reason.
create function public.transition_assignment(
  p_assignment_id uuid, p_to public.assignment_status, p_reason text default null, p_dismiss boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.assignments;
  w public.workers;
  v_project text;
  v_problem text;
  v_action text;
  v_summary text;
begin
  perform private.require_admin();
  select * into a from public.assignments where id = p_assignment_id for update;
  if not found then
    raise exception 'This assignment no longer exists.' using errcode = 'P0002';
  end if;
  select * into w from public.workers where id = a.worker_id for update;
  select name into v_project from public.projects where id = a.project_id;

  if not (
    (a.status = 'proposed' and p_to in ('confirmed', 'cancelled')) or
    (a.status = 'confirmed' and p_to in ('deployed', 'cancelled')) or
    (a.status = 'deployed' and p_to in ('completed', 'cancelled'))
  ) then
    raise exception 'An assignment that is % can''t move to %.', a.status, p_to using errcode = 'P0001';
  end if;
  if p_dismiss and not (a.status = 'deployed' and p_to = 'cancelled') then
    raise exception 'Only a deployed worker can be dismissed.' using errcode = 'P0001';
  end if;
  if p_to = 'cancelled' and char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Enter a reason.' using errcode = '22023';
  end if;
  if p_to in ('confirmed', 'deployed') then
    v_problem := private.worker_assignable(w, a.start_date);
    if v_problem is not null then
      raise exception '%', v_problem || ' Update the worker or cancel this assignment.' using errcode = 'P0001';
    end if;
  end if;

  perform private.enter_workflow();
  update public.assignments set
    status = p_to,
    confirmed_at = case when p_to = 'confirmed' then now() else confirmed_at end,
    deployed_at = case when p_to = 'deployed' then now() else deployed_at end,
    completed_at = case when p_to = 'completed' then now() else completed_at end,
    cancelled_at = case when p_to = 'cancelled' then now() else cancelled_at end,
    cancel_reason = case when p_to = 'cancelled' then btrim(p_reason) else cancel_reason end,
    dismissed = p_dismiss
  where id = a.id;

  -- Completing or cancelling releases the reservation (derived from status). The
  -- worker's explicit availability is left exactly as it was.
  v_action := case when p_dismiss then 'assignment.dismissed' else 'assignment.' || p_to::text end;
  v_summary := case p_to
    when 'confirmed' then 'Confirmed ' || w.full_name || ' for ' || v_project
    when 'deployed' then 'Deployed ' || w.full_name || ' to ' || v_project
    when 'completed' then 'Completed ' || w.full_name || '''s work at ' || v_project
    else case when p_dismiss then 'Dismissed ' else 'Cancelled ' end || w.full_name || ' from ' || v_project
  end;
  perform private.log_event(v_action, 'assignment', a.id, v_summary,
    jsonb_build_object('worker_id', w.id, 'project_id', a.project_id, 'status', p_to, 'from', a.status,
                       'reason', nullif(btrim(coalesce(p_reason, '')), '')));
end $$;

-- Archive a project only once nothing is still active on it. History is kept.
create function public.archive_project(p_project_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Enter a reason for archiving.' using errcode = '22023';
  end if;
  perform 1 from public.projects where id = p_project_id for update;
  if exists (select 1 from public.assignments a where a.project_id = p_project_id
             and a.status in ('proposed', 'confirmed', 'deployed')) then
    raise exception 'This project still has active assignments. Complete or cancel them first.' using errcode = 'P0001';
  end if;
  update public.projects set archived_at = now(), archived_reason = btrim(p_reason)
  where id = p_project_id and archived_at is null;
  if not found then
    raise exception 'This project is already archived or no longer exists.' using errcode = 'P0002';
  end if;
end $$;

create function public.restore_project(p_project_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.projects set archived_at = null, archived_reason = null
  where id = p_project_id and archived_at is not null;
  if not found then
    raise exception 'This project isn''t archived.' using errcode = 'P0002';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Shortlists and contact outcomes (Admin). Shortlisting never reserves a worker.
-- ---------------------------------------------------------------------------
create table public.shortlists (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  project_id uuid references public.projects (id) on delete restrict,
  skill_ids uuid[] not null default '{}' check (private.valid_skill_ids(skill_ids)),
  site_province text,
  site_city text,
  start_date date,
  headcount int check (headcount is null or headcount between 1 and 500),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index shortlists_project_idx on public.shortlists (project_id);

create table public.shortlist_items (
  id uuid primary key default gen_random_uuid(),
  shortlist_id uuid not null references public.shortlists (id) on delete restrict,
  worker_id uuid not null references public.workers (id) on delete restrict,
  added_by uuid default auth.uid() references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  unique (shortlist_id, worker_id)
);

create table public.contact_attempts (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers (id) on delete restrict,
  shortlist_id uuid references public.shortlists (id) on delete restrict,
  project_id uuid references public.projects (id) on delete restrict,
  outcome public.contact_outcome not null,
  notes text check (notes is null or char_length(notes) <= 1000),
  actor_id uuid default auth.uid() references public.profiles (id) on delete set null,
  contacted_at timestamptz not null default now()
);
create index contact_attempts_worker_idx on public.contact_attempts (worker_id, contacted_at desc);
create trigger contact_attempts_append_only before update or delete on public.contact_attempts
  for each row execute function private.forbid_change();

create function private.contact_attempts_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  select full_name into v_name from public.workers where id = new.worker_id;
  -- "Availability confirmed" means the worker said they're available: refresh the
  -- confirmation and mark them Available. An explicit Inactive status is kept.
  if new.outcome = 'availability_confirmed' then
    update public.workers
    set availability_confirmed_at = now(),
        availability = case when availability = 'inactive' then availability else 'available' end
    where id = new.worker_id and archived_at is null;
  end if;
  perform private.log_event('contact.recorded', 'contact', new.id,
    'Contacted ' || v_name || ': ' || replace(new.outcome::text, '_', ' '),
    jsonb_build_object('worker_id', new.worker_id, 'outcome', new.outcome, 'project_id', new.project_id));
  return new;
end $$;
create trigger contact_attempts_after after insert on public.contact_attempts
  for each row execute function private.contact_attempts_after();

create function private.shortlists_log() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.log_event('shortlist.created', 'shortlist', new.id, 'Created shortlist ' || new.name,
    jsonb_build_object('project_id', new.project_id));
  return new;
end $$;
create trigger shortlists_log after insert on public.shortlists
  for each row execute function private.shortlists_log();

alter table public.shortlists enable row level security;
alter table public.shortlist_items enable row level security;
alter table public.contact_attempts enable row level security;
revoke all on public.shortlists, public.shortlist_items, public.contact_attempts from anon, authenticated;
grant select on public.shortlists, public.shortlist_items, public.contact_attempts to authenticated;
grant insert (name, project_id, skill_ids, site_province, site_city, start_date, headcount) on public.shortlists to authenticated;
grant insert (shortlist_id, worker_id), delete on public.shortlist_items to authenticated;
grant insert (worker_id, shortlist_id, project_id, outcome, notes) on public.contact_attempts to authenticated;
create policy shortlists_select on public.shortlists for select to authenticated using (private.is_active());
create policy shortlists_insert on public.shortlists for insert to authenticated
  with check (private.is_admin() and created_by = auth.uid());
create policy shortlist_items_select on public.shortlist_items for select to authenticated using (private.is_active());
create policy shortlist_items_insert on public.shortlist_items for insert to authenticated
  with check (private.is_admin() and added_by = auth.uid());
create policy shortlist_items_delete on public.shortlist_items for delete to authenticated using (private.is_admin());
create policy contact_select on public.contact_attempts for select to authenticated using (private.is_active());
create policy contact_insert on public.contact_attempts for insert to authenticated
  with check (private.is_admin() and actor_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Read models
-- ---------------------------------------------------------------------------
-- Directory gains the worker's current reservation (columns appended).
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
  (w.archived_at is null and private.needs_confirmation(w.availability, w.availability_confirmed_at)) as needs_confirmation,
  (select jsonb_build_object('id', a.id, 'status', a.status, 'project_id', a.project_id, 'project_name', p.name,
                             'start_date', a.start_date)
   from public.assignments a join public.projects p on p.id = a.project_id
   where a.worker_id = w.id and a.status in ('proposed', 'confirmed', 'deployed')) as active_assignment
from public.workers w;

-- Requirement coverage per project. Proposed/Confirmed reservations are shown
-- separately from deployed headcount; the gap counts every active reservation.
create view public.project_staffing with (security_invoker = true) as
select
  r.id as requirement_id,
  r.project_id,
  r.skill_id,
  s.label as skill_label,
  r.headcount,
  count(a.id) filter (where a.status = 'proposed')::int as proposed,
  count(a.id) filter (where a.status = 'confirmed')::int as confirmed,
  count(a.id) filter (where a.status = 'deployed')::int as deployed,
  greatest(r.headcount - count(a.id) filter (where a.status in ('proposed', 'confirmed', 'deployed')), 0)::int as gap
from public.project_requirements r
join public.skills s on s.id = r.skill_id
left join public.assignments a on a.project_id = r.project_id and a.skill_id = r.skill_id
group by r.id, s.label;

create view public.assignment_list with (security_invoker = true) as
select a.*, w.full_name as worker_name, w.phone as worker_phone, p.name as project_name,
       p.site_city, p.site_province, s.label as skill_label
from public.assignments a
join public.workers w on w.id = a.worker_id
join public.projects p on p.id = a.project_id
join public.skills s on s.id = a.skill_id;

revoke all on public.worker_directory, public.project_staffing, public.assignment_list from anon, authenticated;
grant select on public.worker_directory, public.project_staffing, public.assignment_list to authenticated;

create index events_worker_idx on public.events ((details ->> 'worker_id'), occurred_at desc);

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function public.approve_application(uuid, text), public.reject_application(uuid, text),
  public.create_assignment(uuid, uuid, uuid, date, date),
  public.transition_assignment(uuid, public.assignment_status, text, boolean),
  public.archive_project(uuid, text), public.restore_project(uuid) from public, anon;
grant execute on function public.approve_application(uuid, text), public.reject_application(uuid, text),
  public.create_assignment(uuid, uuid, uuid, date, date),
  public.transition_assignment(uuid, public.assignment_status, text, boolean),
  public.archive_project(uuid, text), public.restore_project(uuid) to authenticated;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.active_role(), private.is_active(), private.is_admin(),
  private.can_edit_workers(), private.require_admin(), private.can_edit_worker(uuid),
  private.fresh_days(), private.manila_date(timestamptz),
  private.needs_confirmation(public.worker_availability, timestamptz),
  private.location_match(uuid, text, text, boolean, text, text), private.reserved_worker_ids(),
  private.in_workflow(), private.valid_skill_ids(uuid[]) to authenticated;

-- Trusted server-side callers (service role: dashboard scripts, setup) use the same
-- helpers in constraints and triggers. It already bypasses RLS.
grant usage on schema private to service_role;
grant execute on all functions in schema private to service_role;
