-- Rehire notes: when a job ends (Completed, or the worker was dismissed), whoever runs
-- the assignment (an Admin, or a Deployer on that project) records whether they'd hire
-- the worker again, with an optional short note. It shows on the worker's work history
-- and next to their name in Find workers, so the next person picking a team sees it.

alter table public.assignments
  add column rehire text check (rehire in ('yes', 'no')),
  add column rehire_note text check (rehire_note is null or char_length(rehire_note) <= 500),
  add column reviewed_by uuid references public.profiles (id) on delete set null,
  add column reviewed_at timestamptz,
  add check (rehire is not null or rehire_note is null);

-- Set or clear (p_rehire null) the rehire note on an ended assignment.
create function public.review_assignment(p_assignment_id uuid, p_rehire text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.assignments;
  v_worker text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into a from public.assignments where id = p_assignment_id;
  if not found then
    if not private.is_active() then
      raise exception 'Only an Admin or a Deployer on this project can do this.' using errcode = '42501';
    end if;
    raise exception 'This assignment no longer exists.' using errcode = 'P0002';
  end if;
  perform private.require_deploy(a.project_id);
  if not (a.status = 'completed' or (a.status = 'cancelled' and a.dismissed)) then
    raise exception 'Add a rehire note once the job is completed or the worker was dismissed.' using errcode = 'P0001';
  end if;
  if p_rehire is not null and p_rehire not in ('yes', 'no') then
    raise exception 'Choose yes or no.' using errcode = '22023';
  end if;
  if v_note is not null and p_rehire is null then
    raise exception 'Choose yes or no before adding a note.' using errcode = '22023';
  end if;
  if char_length(coalesce(v_note, '')) > 500 then
    raise exception 'Keep the note to 500 characters.' using errcode = '22023';
  end if;

  perform private.enter_workflow();
  update public.assignments set
    rehire = p_rehire,
    rehire_note = v_note,
    reviewed_by = case when p_rehire is null then null else auth.uid() end,
    reviewed_at = case when p_rehire is null then null else now() end
  where id = a.id;

  select full_name into v_worker from public.workers where id = a.worker_id;
  perform private.log_event('assignment.reviewed', 'assignment', a.id,
    case p_rehire
      when 'yes' then 'Would rehire ' || v_worker
      when 'no' then 'Would not rehire ' || v_worker
      else 'Cleared the rehire note for ' || v_worker end,
    jsonb_build_object('worker_id', a.worker_id, 'project_id', a.project_id, 'rehire', p_rehire));
end $$;

revoke all on function public.review_assignment(uuid, text, text) from public, anon;
grant execute on function public.review_assignment(uuid, text, text) to authenticated;

-- assignment_list expanded a.* when it was made, so make it again to include the new columns.
drop view public.assignment_list;
create view public.assignment_list with (security_invoker = true) as
select a.*, w.full_name as worker_name, w.phone as worker_phone, p.name as project_name,
       p.site_city, p.site_province, s.label as skill_label,
       r.display_name as reviewed_by_name
from public.assignments a
join public.workers w on w.id = a.worker_id
join public.projects p on p.id = a.project_id
join public.skills s on s.id = a.skill_id
left join public.profiles r on r.id = a.reviewed_by;
revoke all on public.assignment_list from anon, authenticated;
grant select on public.assignment_list to authenticated;
grant select on public.assignment_list to service_role;

-- Each worker's rehire record for Find workers: the latest note, and the yes/no counts.
create view public.worker_rehire with (security_invoker = true) as
select distinct on (a.worker_id)
       a.worker_id, a.rehire as latest, a.rehire_note as latest_note, p.name as latest_project, a.reviewed_at as latest_at,
       count(*) filter (where a.rehire = 'yes') over (partition by a.worker_id) as yes_count,
       count(*) filter (where a.rehire = 'no') over (partition by a.worker_id) as no_count
from public.assignments a
join public.projects p on p.id = a.project_id
where a.rehire is not null
order by a.worker_id, a.reviewed_at desc;
revoke all on public.worker_rehire from anon, authenticated;
grant select on public.worker_rehire to authenticated, service_role;
