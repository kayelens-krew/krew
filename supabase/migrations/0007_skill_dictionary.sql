-- Admin skill dictionary screen: a read model, case-insensitive skill names and an
-- audit trail. Writes still go through the existing Admin-only RLS and column grants.

-- "Welder" and "welder" are the same skill.
create unique index skills_label_lower_key on public.skills (lower(btrim(label)));

-- Each skill with its alternative words and how many current (non-archived) workers have it.
create view public.skill_dictionary with (security_invoker = true) as
select s.id, s.label, s.active, s.created_at,
  coalesce((select array_agg(a.alias order by a.alias) from public.skill_aliases a where a.skill_id = s.id), '{}') as aliases,
  (select count(*)::int from public.worker_skills ws join public.workers w on w.id = ws.worker_id
    where ws.skill_id = s.id and w.archived_at is null) as workers
from public.skills s;
revoke all on public.skill_dictionary from anon, authenticated;
grant select on public.skill_dictionary to authenticated;

-- Every dictionary change is recorded with the session's actor, like other records.
create function private.log_skill_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'skills' then
    if tg_op = 'INSERT' then
      perform private.log_event('skill.created', 'skill', new.id, 'Added skill ' || new.label);
    else
      if new.label is distinct from old.label then
        perform private.log_event('skill.renamed', 'skill', new.id, 'Renamed skill ' || old.label || ' to ' || new.label,
          jsonb_build_object('from', old.label, 'to', new.label));
      end if;
      if new.active is distinct from old.active then
        perform private.log_event(case when new.active then 'skill.activated' else 'skill.deactivated' end, 'skill', new.id,
          case when new.active then 'Turned on skill ' else 'Turned off skill ' end || new.label);
      end if;
    end if;
    return new;
  end if;
  -- skill_aliases
  if tg_op = 'INSERT' then
    perform private.log_event('skill.alias_added', 'skill', new.skill_id,
      'Added “' || new.alias || '” to ' || (select label from public.skills where id = new.skill_id));
    return new;
  end if;
  perform private.log_event('skill.alias_removed', 'skill', old.skill_id,
    'Removed “' || old.alias || '” from ' || (select label from public.skills where id = old.skill_id));
  return old;
end $$;
create trigger skills_audit after insert or update on public.skills
  for each row execute function private.log_skill_change();
create trigger skill_aliases_audit after insert or delete on public.skill_aliases
  for each row execute function private.log_skill_change();

revoke all on function private.log_skill_change() from public, anon, authenticated;
grant execute on function private.log_skill_change() to service_role;
