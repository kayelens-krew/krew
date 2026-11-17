-- Project owners and Deployers (2026-11-17, user decision).
--
--  * An Admin creates each project and sets its owner (a "Project owner" account).
--    The owner requests workers by adding or changing the project's staffing needs.
--    No approval step: the request goes straight to the project's Deployers.
--  * An Admin gives each Deployer specific projects. On those projects a Deployer
--    shortlists, records contact and runs the assignment workflow.
--  * Both roles read everything (like Viewer). Their writes are limited to their projects.
--  * "Can also edit workers" (profiles.can_contribute, Admin-set) lets an owner or
--    Deployer edit workers like a Contributor.
--
-- Role checks stay in definer helpers so every policy and workflow function agrees.

-- ---------------------------------------------------------------------------
-- Columns and tables
-- ---------------------------------------------------------------------------
alter table public.profiles add column can_contribute boolean not null default false;

alter table public.projects add column owner_id uuid references public.profiles (id) on delete set null;
create index projects_owner_idx on public.projects (owner_id) where owner_id is not null;
grant insert (owner_id), update (owner_id) on public.projects to authenticated;

create table public.project_deployers (
  project_id uuid not null references public.projects (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete cascade,
  added_by uuid default auth.uid() references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index project_deployers_user_idx on public.project_deployers (user_id);

-- ---------------------------------------------------------------------------
-- Authorization helpers
-- ---------------------------------------------------------------------------
-- Contributor rights: Admin, Contributor, or an owner/Deployer with the switch on.
create or replace function private.can_edit_workers() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p.role in ('admin', 'contributor') or (p.role in ('owner', 'deployer') and p.can_contribute)
    from public.profiles p where p.id = auth.uid() and p.active), false)
$$;

create function private.owns_project(p_project_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.active_role() = 'owner', false) and exists (
    select 1 from public.projects pr where pr.id = p_project_id and pr.owner_id = auth.uid())
$$;

create function private.deploys_project(p_project_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.active_role() = 'deployer', false) and exists (
    select 1 from public.project_deployers d where d.project_id = p_project_id and d.user_id = auth.uid())
$$;

-- Who may change a project's staffing needs: Admin or its owner.
create function private.can_request_for(p_project_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or private.owns_project(p_project_id)
$$;

-- Who may shortlist, record contact and assign on a project: Admin or one of its Deployers.
create function private.can_deploy_for(p_project_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or (p_project_id is not null and private.deploys_project(p_project_id))
$$;

create function private.require_deploy(p_project_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_deploy_for(p_project_id) then
    raise exception 'Only an Admin or a Deployer on this project can do this.' using errcode = '42501';
  end if;
end $$;

create function private.can_manage_shortlist(p_shortlist_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists (
    select 1 from public.shortlists s where s.id = p_shortlist_id and private.can_deploy_for(s.project_id))
$$;

-- ---------------------------------------------------------------------------
-- Project owner: must be a Project owner account; changes are logged
-- ---------------------------------------------------------------------------
create function private.projects_owner_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and not exists (select 1 from public.profiles p where p.id = new.owner_id and p.role = 'owner') then
    raise exception 'Choose an account with the Project owner role.' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger projects_owner_check before insert or update of owner_id on public.projects
  for each row execute function private.projects_owner_check();

-- Same as 0003, plus an owner-change event (the new owner is notified).
create or replace function private.projects_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_owner text;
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
  elsif new.owner_id is not distinct from old.owner_id then
    -- An owner-only change is logged once, below.
    perform private.log_event('project.updated', 'project', new.id, 'Updated project ' || new.name);
  end if;
  if new.owner_id is distinct from (case when tg_op = 'INSERT' then null else old.owner_id end) then
    select coalesce(nullif(display_name, ''), email) into v_owner from public.profiles where id = new.owner_id;
    perform private.log_event('project.owner_changed', 'project', new.id,
      case when new.owner_id is null then 'Removed the owner of ' || new.name
           else 'Made ' || v_owner || ' the owner of ' || new.name end,
      jsonb_build_object('project_id', new.id, 'owner_id', new.owner_id));
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Project Deployers (Admin-managed)
-- ---------------------------------------------------------------------------
create function private.project_deployers_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = new.user_id and p.role = 'deployer') then
    raise exception 'Choose an account with the Deployer role.' using errcode = '22023';
  end if;
  if exists (select 1 from public.projects pr where pr.id = new.project_id and pr.archived_at is not null) then
    raise exception 'This project is archived.' using errcode = 'P0001';
  end if;
  new.added_by := auth.uid();
  new.added_at := now();
  return new;
end $$;
create trigger project_deployers_guard before insert on public.project_deployers
  for each row execute function private.project_deployers_guard();

create function private.project_deployers_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.project_deployers;
  v_user text;
  v_project text;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  select coalesce(nullif(display_name, ''), email) into v_user from public.profiles where id = r.user_id;
  select name into v_project from public.projects where id = r.project_id;
  perform private.log_event(
    case when tg_op = 'DELETE' then 'project.deployer_removed' else 'project.deployer_added' end,
    'project', r.project_id,
    case when tg_op = 'DELETE' then 'Removed ' || coalesce(v_user, 'a Deployer') || ' from ' || v_project
         else 'Made ' || coalesce(v_user, 'someone') || ' a Deployer on ' || v_project end,
    jsonb_build_object('project_id', r.project_id, 'user_id', r.user_id));
  return null;
end $$;
create trigger project_deployers_log after insert or delete on public.project_deployers
  for each row execute function private.project_deployers_log();

alter table public.project_deployers enable row level security;
revoke all on public.project_deployers from anon, authenticated;
grant select, insert (project_id, user_id), delete on public.project_deployers to authenticated;
create policy project_deployers_select on public.project_deployers for select to authenticated using (private.is_active());
create policy project_deployers_insert on public.project_deployers for insert to authenticated with check (private.is_admin());
create policy project_deployers_delete on public.project_deployers for delete to authenticated using (private.is_admin());

-- Names for a project's owner and Deployers. Profiles are otherwise private to their
-- owner and Admins, so this exposes only the name and the part each person plays.
create function public.project_team(p_project_id uuid)
returns table (user_id uuid, display_name text, part text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_active() then
    raise exception 'You don''t have access to this project.' using errcode = '42501';
  end if;
  return query
    select p.id, coalesce(nullif(p.display_name, ''), split_part(p.email, '@', 1)), 'owner'::text
    from public.projects pr join public.profiles p on p.id = pr.owner_id
    where pr.id = p_project_id
    union all
    select p.id, coalesce(nullif(p.display_name, ''), split_part(p.email, '@', 1)), 'deployer'::text
    from public.project_deployers d join public.profiles p on p.id = d.user_id
    where d.project_id = p_project_id
    order by 3 desc, 2;
end $$;

-- ---------------------------------------------------------------------------
-- Staffing needs: Admin or the project's owner. Each request is logged so the
-- project's Deployers are told.
-- ---------------------------------------------------------------------------
drop policy requirements_insert on public.project_requirements;
drop policy requirements_update on public.project_requirements;
drop policy requirements_delete on public.project_requirements;
create policy requirements_insert on public.project_requirements for insert to authenticated
  with check (private.can_request_for(project_id)
              and exists (select 1 from public.projects p where p.id = project_id and p.archived_at is null));
create policy requirements_update on public.project_requirements for update to authenticated
  using (private.can_request_for(project_id)
         and exists (select 1 from public.projects p where p.id = project_id and p.archived_at is null))
  with check (private.can_request_for(project_id));
create policy requirements_delete on public.project_requirements for delete to authenticated
  using (private.can_request_for(project_id)
         and exists (select 1 from public.projects p where p.id = project_id and p.archived_at is null));

create function private.project_requirements_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_project text;
  v_skill text;
begin
  if tg_op = 'UPDATE' and new.headcount is not distinct from old.headcount then
    return null;
  end if;
  select name into v_project from public.projects where id = new.project_id;
  select label into v_skill from public.skills where id = new.skill_id;
  perform private.log_event(
    case when tg_op = 'INSERT' then 'staffing.requested' else 'staffing.changed' end,
    'project', new.project_id,
    case when tg_op = 'INSERT' then v_project || ' needs ' || new.headcount || ' × ' || v_skill
         else v_project || ' now needs ' || new.headcount || ' × ' || v_skill end,
    jsonb_build_object('project_id', new.project_id, 'skill_id', new.skill_id, 'headcount', new.headcount,
                       'from', case when tg_op = 'UPDATE' then old.headcount end));
  return null;
end $$;
create trigger project_requirements_log after insert or update on public.project_requirements
  for each row execute function private.project_requirements_log();

-- ---------------------------------------------------------------------------
-- Assignment workflow: Admin or a Deployer on the project (bodies as in 0003)
-- ---------------------------------------------------------------------------
create or replace function public.create_assignment(
  p_worker_id uuid, p_project_id uuid, p_skill_id uuid, p_start_date date, p_end_date date default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  w public.workers;
  p public.projects;
  v_problem text;
  v_id uuid;
begin
  perform private.require_deploy(p_project_id);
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

create or replace function public.transition_assignment(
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
  v_project_id uuid;
begin
  -- Check rights before taking any lock.
  select project_id into v_project_id from public.assignments where id = p_assignment_id;
  if not found then
    if not private.is_active() then
      raise exception 'Only an Admin or a Deployer on this project can do this.' using errcode = '42501';
    end if;
    raise exception 'This assignment no longer exists.' using errcode = 'P0002';
  end if;
  perform private.require_deploy(v_project_id);
  select * into a from public.assignments where id = p_assignment_id for update;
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

-- ---------------------------------------------------------------------------
-- Shortlists and contact: Admin, or a Deployer on the shortlist's project
-- ---------------------------------------------------------------------------
drop policy shortlists_insert on public.shortlists;
drop policy shortlist_items_insert on public.shortlist_items;
drop policy shortlist_items_delete on public.shortlist_items;
drop policy contact_insert on public.contact_attempts;
create policy shortlists_insert on public.shortlists for insert to authenticated
  with check (private.can_deploy_for(project_id) and created_by = auth.uid());
create policy shortlist_items_insert on public.shortlist_items for insert to authenticated
  with check (private.can_manage_shortlist(shortlist_id) and added_by = auth.uid());
create policy shortlist_items_delete on public.shortlist_items for delete to authenticated
  using (private.can_manage_shortlist(shortlist_id));
create policy contact_insert on public.contact_attempts for insert to authenticated
  with check (private.can_deploy_for(project_id) and actor_id = auth.uid());

-- ---------------------------------------------------------------------------
-- "Can also edit workers" (Admin)
-- ---------------------------------------------------------------------------
create function public.set_user_can_contribute(p_user_id uuid, p_value boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.profiles;
begin
  t := private.guard_admin_change(p_user_id);
  if t.can_contribute = p_value then
    return;
  end if;
  update public.profiles set can_contribute = p_value where id = t.id;
  perform private.log_event('user.contribute_changed', 'user', t.id,
    case when p_value then 'Let ' else 'Stopped ' end || coalesce(nullif(t.display_name, ''), t.email)
      || case when p_value then ' edit workers' else ' from editing workers' end,
    jsonb_build_object('can_contribute', p_value));
end $$;

-- ---------------------------------------------------------------------------
-- Notifications: as in 0009, plus staffing requests (to the project's Deployers,
-- its owner and Admins), owner/Deployer changes (to that person) and the
-- "Can also edit workers" switch (to that person).
-- ---------------------------------------------------------------------------
create or replace function private.notify_from_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_everyone boolean;
  v_admins boolean;
  v_target uuid;
  v_project uuid;
begin
  -- Operational changes everyone with access cares about.
  v_everyone := new.action in (
    'assignment.proposed', 'assignment.confirmed', 'assignment.deployed', 'assignment.completed',
    'assignment.cancelled', 'assignment.dismissed', 'project.created', 'project.archived', 'application.approved');
  -- Items that need an Admin's attention.
  v_admins := v_everyone or new.action in (
    'application.created', 'application.rejected', 'worker.created', 'worker.archived', 'setting.updated',
    'user.access_requested', 'staffing.requested', 'staffing.changed');
  if v_everyone then
    insert into public.notifications (event_id, recipient_id)
    select new.id, p.id from public.profiles p
    where p.active and p.id is distinct from new.actor_id
    on conflict do nothing;
  elsif v_admins then
    insert into public.notifications (event_id, recipient_id)
    select new.id, p.id from public.profiles p
    where p.active and p.role = 'admin' and p.id is distinct from new.actor_id
    on conflict do nothing;
  end if;
  -- A staffing request goes to the project's Deployers and its owner.
  if new.action in ('staffing.requested', 'staffing.changed') then
    v_project := (new.details ->> 'project_id')::uuid;
    insert into public.notifications (event_id, recipient_id)
    select new.id, p.id from public.profiles p
    where p.active and p.id is distinct from new.actor_id and (
      (p.role = 'deployer' and exists (select 1 from public.project_deployers d where d.project_id = v_project and d.user_id = p.id))
      or (p.role = 'owner' and exists (select 1 from public.projects pr where pr.id = v_project and pr.owner_id = p.id)))
    on conflict do nothing;
  end if;
  -- The person given (or removed from) a project is told.
  if new.action in ('project.owner_changed', 'project.deployer_added', 'project.deployer_removed') then
    v_target := coalesce(new.details ->> 'owner_id', new.details ->> 'user_id')::uuid;
    if v_target is not null and v_target is distinct from new.actor_id then
      insert into public.notifications (event_id, recipient_id) values (new.id, v_target) on conflict do nothing;
    end if;
  end if;
  -- The person whose access, password or worker-editing switch changed is always told.
  if new.action in ('user.role_changed', 'user.activated', 'user.suspended', 'user.password_reset',
                    'user.contribute_changed') then
    v_target := new.entity_id;
    if v_target is not null and v_target is distinct from new.actor_id then
      insert into public.notifications (event_id, recipient_id) values (new.id, v_target) on conflict do nothing;
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function public.project_team(uuid), public.set_user_can_contribute(uuid, boolean) from public, anon;
grant execute on function public.project_team(uuid), public.set_user_can_contribute(uuid, boolean) to authenticated;

revoke all on function private.owns_project(uuid), private.deploys_project(uuid), private.can_request_for(uuid),
  private.can_deploy_for(uuid), private.require_deploy(uuid), private.can_manage_shortlist(uuid),
  private.projects_owner_check(), private.project_deployers_guard(), private.project_deployers_log(),
  private.project_requirements_log() from public, anon, authenticated;
-- Policies run as the caller, so the helpers they call must be executable.
grant execute on function private.owns_project(uuid), private.deploys_project(uuid), private.can_request_for(uuid),
  private.can_deploy_for(uuid), private.require_deploy(uuid), private.can_manage_shortlist(uuid) to authenticated;
grant execute on all functions in schema private to service_role;
