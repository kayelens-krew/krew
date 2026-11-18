-- Certification expiry alerts. Certifications live in workers.certifications (0010) as
-- [{ name, expires_on }]. Once a day KREW notifies the people who keep worker records
-- (Admins, Contributors, and owners/Deployers with "Can also edit workers") when a
-- certification has 30 days left, 7 days left, and when it expires. Each level is sent
-- once; if a day is missed (say the project was paused) the next run catches up with
-- the most urgent level only. Home lists them too (expiring_certifications).

-- ---------------------------------------------------------------------------
-- What's expiring: current workers, expired up to 30 days ago or due within p_days.
-- Security invoker, so the caller's worker RLS applies.
-- ---------------------------------------------------------------------------
create function public.expiring_certifications(p_days int default 30)
returns table (worker_id uuid, full_name text, certification text, expires_on date, days_left int)
language sql stable security invoker set search_path = '' as $$
  select w.id, w.full_name, c ->> 'name', (c ->> 'expires_on')::date,
         (c ->> 'expires_on')::date - (now() at time zone 'Asia/Manila')::date
  from public.workers w, jsonb_array_elements(w.certifications) c
  where w.archived_at is null
    and nullif(c ->> 'expires_on', '') is not null
    and (c ->> 'expires_on')::date - (now() at time zone 'Asia/Manila')::date
        between -30 and least(greatest(coalesce(p_days, 30), 0), 365)
  order by 5, 2
$$;
revoke all on function public.expiring_certifications(int) from public, anon;
grant execute on function public.expiring_certifications(int) to authenticated;

-- ---------------------------------------------------------------------------
-- Alerts already sent (not exposed through the API).
-- level: 30 = a month left, 7 = a week left, 0 = expired.
-- ---------------------------------------------------------------------------
create table private.certification_alerts (
  worker_id uuid not null references public.workers (id) on delete cascade,
  certification text not null,
  expires_on date not null,
  level int not null check (level in (0, 7, 30)),
  sent_at timestamptz not null default now(),
  primary key (worker_id, certification, expires_on, level)
);
revoke all on private.certification_alerts from public, anon, authenticated;

create function private.send_certification_alerts() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_level int;
  v_event bigint;
  v_sent int := 0;
  v_when text;
begin
  for r in
    select w.id as worker_id, w.full_name, c ->> 'name' as certification, (c ->> 'expires_on')::date as expires_on,
           (c ->> 'expires_on')::date - (now() at time zone 'Asia/Manila')::date as days_left
    from public.workers w, jsonb_array_elements(w.certifications) c
    where w.archived_at is null
      and nullif(c ->> 'expires_on', '') is not null
      and (c ->> 'expires_on')::date - (now() at time zone 'Asia/Manila')::date between -30 and 30
  loop
    v_level := case when r.days_left <= 0 then 0 when r.days_left <= 7 then 7 else 30 end;
    continue when exists (
      select 1 from private.certification_alerts a
      where a.worker_id = r.worker_id and a.certification = r.certification
        and a.expires_on = r.expires_on and a.level <= v_level);
    insert into private.certification_alerts (worker_id, certification, expires_on, level)
    values (r.worker_id, r.certification, r.expires_on, v_level);

    v_when := case
      when r.days_left < 0 then 'expired ' || abs(r.days_left) || case when r.days_left = -1 then ' day ago' else ' days ago' end
      when r.days_left = 0 then 'expires today'
      when r.days_left = 1 then 'expires tomorrow'
      else 'expires in ' || r.days_left || ' days' end;
    insert into public.events (actor_id, actor_name, action, entity_type, entity_id, summary, details)
    values (null, 'KREW', 'certification.expiring', 'worker', r.worker_id,
      r.full_name || '''s ' || r.certification || ' ' || v_when || ' (' || to_char(r.expires_on, 'FMMon FMDD, YYYY') || ')',
      jsonb_build_object('worker_id', r.worker_id, 'certification', r.certification,
                         'expires_on', r.expires_on, 'level', v_level))
    returning id into v_event;

    insert into public.notifications (event_id, recipient_id)
    select v_event, p.id from public.profiles p
    where p.active and (p.role in ('admin', 'contributor') or (p.role in ('owner', 'deployer') and p.can_contribute))
    on conflict do nothing;
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end $$;
revoke all on function private.send_certification_alerts() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Every day at 07:00 Manila (23:00 UTC).
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron;
select cron.schedule('krew-certification-alerts', '0 23 * * *', 'select private.send_certification_alerts()');
