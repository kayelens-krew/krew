-- Day 4: notifications from transaction-written events, Admin access management
-- with last-Admin protection, factual report summaries and Admin-only CSV export.

-- ---------------------------------------------------------------------------
-- Notifications: fanned out inside the same transaction that wrote the event,
-- so a save can never succeed without its notification (or vice versa).
-- ---------------------------------------------------------------------------
create table public.notifications (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events (id) on delete restrict,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, recipient_id)
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
create index notifications_unread_idx on public.notifications (recipient_id) where read_at is null;

create function private.notify_from_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_everyone boolean;
  v_admins boolean;
  v_target uuid;
begin
  -- Operational changes everyone with access cares about.
  v_everyone := new.action in (
    'assignment.proposed', 'assignment.confirmed', 'assignment.deployed', 'assignment.completed',
    'assignment.cancelled', 'assignment.dismissed', 'project.created', 'project.archived', 'application.approved');
  -- Items that need an Admin's attention.
  v_admins := v_everyone or new.action in (
    'application.created', 'application.rejected', 'worker.created', 'worker.archived', 'setting.updated',
    'user.access_requested');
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
  -- The person whose access changed is always told.
  if new.action in ('user.role_changed', 'user.activated', 'user.suspended') then
    v_target := new.entity_id;
    if v_target is not null and v_target is distinct from new.actor_id then
      insert into public.notifications (event_id, recipient_id) values (new.id, v_target) on conflict do nothing;
    end if;
  end if;
  return new;
end $$;
create trigger events_notify after insert on public.events
  for each row execute function private.notify_from_event();

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = auth.uid() and private.is_active());
create policy notifications_update on public.notifications for update to authenticated
  using (recipient_id = auth.uid() and private.is_active())
  with check (recipient_id = auth.uid());

-- Read model joining each notification to its event.
create view public.my_notifications with (security_invoker = true) as
select n.id, n.read_at, n.created_at, e.action, e.entity_type, e.entity_id, e.summary, e.actor_name, e.details
from public.notifications n join public.events e on e.id = n.event_id;
revoke all on public.my_notifications from anon, authenticated;
grant select on public.my_notifications to authenticated;

create function public.mark_notifications_read(p_ids bigint[] default null) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_count int;
begin
  update public.notifications set read_at = now()
  where recipient_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- Access management (Admin). Never the caller's own account; never the last
-- active Admin. Changes are serialized so concurrent edits can't remove both
-- of the last two Admins.
-- ---------------------------------------------------------------------------
create function private.guard_admin_change(p_target uuid) returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare
  t public.profiles;
begin
  perform private.require_admin();
  if p_target = auth.uid() then
    raise exception 'You can''t change your own role or access. Ask another Admin.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('kayelens.admin-access'));
  select * into t from public.profiles where id = p_target for update;
  if not found then
    raise exception 'This account no longer exists.' using errcode = 'P0002';
  end if;
  return t;
end $$;

create function private.active_admin_count() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.profiles where role = 'admin' and active
$$;

create function public.set_user_role(p_user_id uuid, p_role public.app_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.profiles;
begin
  t := private.guard_admin_change(p_user_id);
  if t.role = p_role then
    return;
  end if;
  if t.role = 'admin' and t.active and private.active_admin_count() <= 1 then
    raise exception 'This is the last active Admin. Make someone else an Admin first.' using errcode = 'P0001';
  end if;
  update public.profiles set role = p_role where id = t.id;
  perform private.log_event('user.role_changed', 'user', t.id,
    'Changed ' || coalesce(nullif(t.display_name, ''), t.email) || '''s role to ' || initcap(p_role::text),
    jsonb_build_object('from', t.role, 'to', p_role));
end $$;

create function public.set_user_active(p_user_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.profiles;
begin
  t := private.guard_admin_change(p_user_id);
  if t.active = p_active then
    return;
  end if;
  if not p_active and t.role = 'admin' and private.active_admin_count() <= 1 then
    raise exception 'This is the last active Admin. Make someone else an Admin first.' using errcode = 'P0001';
  end if;
  update public.profiles set active = p_active where id = t.id;
  perform private.log_event(case when p_active then 'user.activated' else 'user.suspended' end, 'user', t.id,
    case when p_active then 'Gave access to ' else 'Suspended access for ' end || coalesce(nullif(t.display_name, ''), t.email));
end $$;

-- New sign-ups (created by an Admin in the dashboard) tell the Admins someone is waiting.
create function private.announce_new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.log_event('user.access_requested', 'user', new.id,
    'New account waiting for access: ' || coalesce(nullif(new.display_name, ''), new.email));
  return new;
end $$;
create trigger profiles_announce after insert on public.profiles
  for each row execute function private.announce_new_profile();

-- ---------------------------------------------------------------------------
-- Reports: factual counts from current records (bounded, caller's RLS applies).
-- ---------------------------------------------------------------------------
create function public.report_summary() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v jsonb;
begin
  if not private.is_active() then
    raise exception 'You don''t have access to reports.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'generated_at', now(),
    'fresh_days', private.fresh_days(),
    'workforce', (
      select jsonb_build_object(
        'total', count(*) filter (where w.archived_at is null),
        'available_confirmed', count(*) filter (where w.archived_at is null and w.availability = 'available'
          and not private.needs_confirmation(w.availability, w.availability_confirmed_at)
          and w.id not in (select private.reserved_worker_ids())),
        'needs_confirmation', count(*) filter (where w.archived_at is null and private.needs_confirmation(w.availability, w.availability_confirmed_at)),
        'unavailable', count(*) filter (where w.archived_at is null and w.availability = 'unavailable'),
        'inactive', count(*) filter (where w.archived_at is null and w.availability = 'inactive'),
        'archived', count(*) filter (where w.archived_at is not null),
        'reserved', count(*) filter (where w.archived_at is null and w.id in (select private.reserved_worker_ids())),
        'with_contact', count(*) filter (where w.archived_at is null and (w.phone is not null or w.email is not null)),
        'with_location', count(*) filter (where w.archived_at is null and (w.city is not null or w.province is not null)))
      from public.workers w),
    'skills', coalesce((
      select jsonb_agg(row_to_json(x) order by x.workers desc, x.label)
      from (
        select s.label,
          count(distinct w.id) filter (where w.archived_at is null)::int as workers,
          count(distinct w.id) filter (where w.archived_at is null and w.availability = 'available'
            and not private.needs_confirmation(w.availability, w.availability_confirmed_at)
            and w.id not in (select private.reserved_worker_ids()))::int as available_confirmed,
          count(distinct w.id) filter (where w.archived_at is null and private.needs_confirmation(w.availability, w.availability_confirmed_at))::int as needs_confirmation
        from public.skills s
        left join public.worker_skills ws on ws.skill_id = s.id
        left join public.workers w on w.id = ws.worker_id
        where s.active
        group by s.label
      ) x), '[]'::jsonb),
    'applications', (
      select jsonb_build_object(
        'new', count(*) filter (where status = 'new'),
        'under_review', count(*) filter (where status = 'under_review'),
        'approved', count(*) filter (where status = 'approved'),
        'rejected', count(*) filter (where status = 'rejected'),
        'received_30d', count(*) filter (where created_at >= now() - interval '30 days'),
        'decided_30d', count(*) filter (where decided_at >= now() - interval '30 days'))
      from public.applications),
    'staffing', coalesce((
      select jsonb_agg(row_to_json(x) order by x.gap desc, x.name)
      from (
        select p.id, p.name, p.status, p.site_city, p.site_province,
          coalesce(sum(ps.headcount), 0)::int as headcount,
          coalesce(sum(ps.proposed), 0)::int as proposed,
          coalesce(sum(ps.confirmed), 0)::int as confirmed,
          coalesce(sum(ps.deployed), 0)::int as deployed,
          coalesce(sum(ps.gap), 0)::int as gap
        from public.projects p
        left join public.project_staffing ps on ps.project_id = p.id
        where p.archived_at is null and p.status <> 'completed'
        group by p.id
      ) x), '[]'::jsonb),
    'assignments_90d', (
      select jsonb_build_object(
        'proposed', count(*) filter (where action = 'assignment.proposed'),
        'deployed', count(*) filter (where action = 'assignment.deployed'),
        'completed', count(*) filter (where action = 'assignment.completed'),
        'cancelled', count(*) filter (where action = 'assignment.cancelled'),
        'dismissed', count(*) filter (where action = 'assignment.dismissed'))
      from public.events where entity_type = 'assignment' and occurred_at >= now() - interval '90 days')
  ) into v;
  return v;
end $$;

-- Admin-only bulk export. Columns are plain values; the browser escapes them for CSV.
create function public.export_workers(p_include_archived boolean default false)
returns table (
  full_name text, phone text, email text, city text, province text, skills text, primary_skill text,
  experience_years numeric, willing_to_travel boolean, availability text, available_from date,
  availability_confirmed_at timestamptz, needs_confirmation boolean, current_assignment text,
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
    d.archived_at is not null, d.created_at
  from public.worker_directory d
  where p_include_archived or d.archived_at is null
  order by d.full_name;
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function public.mark_notifications_read(bigint[]), public.set_user_role(uuid, public.app_role),
  public.set_user_active(uuid, boolean), public.report_summary(), public.export_workers(boolean) from public, anon;
grant execute on function public.mark_notifications_read(bigint[]), public.set_user_role(uuid, public.app_role),
  public.set_user_active(uuid, boolean), public.report_summary(), public.export_workers(boolean) to authenticated;

revoke all on function private.guard_admin_change(uuid), private.active_admin_count(),
  private.notify_from_event(), private.announce_new_profile() from public, anon, authenticated;
grant execute on all functions in schema private to service_role;
