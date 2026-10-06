-- Admin "Set new password" (User access). The set-password Edge Function changes the
-- password with the secret key, then calls this as the Admin, so the change is checked
-- (active Admin, not their own account) and recorded under the Admin's name.

create function public.record_password_reset(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.profiles;
begin
  t := private.guard_admin_change(p_user_id);
  perform private.log_event('user.password_reset', 'user', t.id,
    'Set a new password for ' || coalesce(nullif(t.display_name, ''), t.email));
end $$;
revoke all on function public.record_password_reset(uuid) from public, anon;
grant execute on function public.record_password_reset(uuid) to authenticated;

-- Same as 0004, plus: the person whose password was reset is told.
create or replace function private.notify_from_event() returns trigger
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
  -- The person whose access or password changed is always told.
  if new.action in ('user.role_changed', 'user.activated', 'user.suspended', 'user.password_reset') then
    v_target := new.entity_id;
    if v_target is not null and v_target is distinct from new.actor_id then
      insert into public.notifications (event_id, recipient_id) values (new.id, v_target) on conflict do nothing;
    end if;
  end if;
  return new;
end $$;
