-- Account-management events (new accounts, role and access changes) are Admin-only.
-- Everyone else sees only the account events about themselves, which is what their
-- notifications point to. All other events stay readable by every active user.
drop policy events_select on public.events;
create policy events_select on public.events for select to authenticated
  using (
    private.is_active()
    and (entity_type is distinct from 'user' or private.is_admin() or entity_id = auth.uid())
  );
