-- Direct deploy and filled requests (2026-11-25, user decision).
--
--  * Assigning a worker deploys them straight away: no Proposed → Confirmed steps.
--    Older Proposed/Confirmed assignments still move on as before.
--  * A staffing request counts its completed workers too, so it doesn't come back
--    as "short" once those workers finish. Cancelled or dismissed workers still
--    reopen it, since someone has to replace them.
--  * When a request is filled, its notifications in everyone's bell are marked read.

-- ---------------------------------------------------------------------------
-- Requirement coverage: completed workers count toward the need (column appended)
-- ---------------------------------------------------------------------------
create or replace view public.project_staffing with (security_invoker = true) as
select
  r.id as requirement_id,
  r.project_id,
  r.skill_id,
  s.label as skill_label,
  r.headcount,
  count(a.id) filter (where a.status = 'proposed')::int as proposed,
  count(a.id) filter (where a.status = 'confirmed')::int as confirmed,
  count(a.id) filter (where a.status = 'deployed')::int as deployed,
  greatest(r.headcount - count(a.id) filter (
    where a.status in ('proposed', 'confirmed', 'deployed', 'completed')), 0)::int as gap,
  count(a.id) filter (where a.status = 'completed')::int as completed
from public.project_requirements r
join public.skills s on s.id = r.skill_id
left join public.assignments a on a.project_id = r.project_id and a.skill_id = r.skill_id
group by r.id, s.label;

-- ---------------------------------------------------------------------------
-- A filled request leaves the bell: its staffing notifications are marked read
-- ---------------------------------------------------------------------------
create function private.close_filled_request(p_project_id uuid, p_skill_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.project_staffing ps
             where ps.project_id = p_project_id and ps.skill_id = p_skill_id and ps.gap = 0) then
    update public.notifications n set read_at = now()
    from public.events e
    where e.id = n.event_id and n.read_at is null
      and e.action in ('staffing.requested', 'staffing.changed')
      and e.details ->> 'project_id' = p_project_id::text
      and e.details ->> 'skill_id' = p_skill_id::text;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Assign = deploy (checks as in 0013)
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
  -- Lock the worker so concurrent deploys of the same person queue up here.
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
    insert into public.assignments (worker_id, project_id, skill_id, start_date, end_date, status,
                                    confirmed_at, deployed_at, created_by)
    values (w.id, p.id, p_skill_id, p_start_date, p_end_date, 'deployed', now(), now(), auth.uid())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'This worker was assigned by someone else. Choose another worker.' using errcode = 'P0001';
  end;
  perform private.log_event('assignment.deployed', 'assignment', v_id,
    'Deployed ' || w.full_name || ' to ' || p.name,
    jsonb_build_object('worker_id', w.id, 'project_id', p.id, 'status', 'deployed'));
  perform private.close_filled_request(p.id, p_skill_id);
  return v_id;
end $$;

revoke all on function private.close_filled_request(uuid, uuid) from public, anon, authenticated;
grant execute on function private.close_filled_request(uuid, uuid) to service_role;
