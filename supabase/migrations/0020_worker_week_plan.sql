-- Week plan: day-by-day availability per worker (Free / Busy / On leave), set with one tap
-- on Update availability. It sits beside the worker's overall availability status: the
-- status says whether they take work at all, the plan says which days. Find workers shows
-- the plan for the start date as a reason (✓ Free on Fri, ⚠ Busy on Fri).
-- Writes go through the two functions below, so the rules live in one place.

create table public.worker_days (
  worker_id uuid not null references public.workers (id) on delete cascade,
  day date not null,
  status text not null check (status in ('free', 'busy', 'leave')),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (worker_id, day)
);
create index worker_days_day on public.worker_days (day);

alter table public.worker_days enable row level security;
revoke all on public.worker_days from anon, authenticated;
grant select on public.worker_days to authenticated;
create policy worker_days_select on public.worker_days for select to authenticated using (private.is_active());

-- Set one worker's day; p_status null clears it.
create function public.set_worker_day(p_worker_id uuid, p_day date, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_edit_worker(p_worker_id) then
    raise exception 'Only people who keep worker records can change the week plan.' using errcode = '42501';
  end if;
  if p_day is null then
    raise exception 'Choose a day.' using errcode = '22023';
  end if;
  if p_status is null then
    delete from public.worker_days where worker_id = p_worker_id and day = p_day;
  elsif p_status in ('free', 'busy', 'leave') then
    insert into public.worker_days (worker_id, day, status, updated_by)
    values (p_worker_id, p_day, p_status, auth.uid())
    on conflict (worker_id, day) do update set status = excluded.status, updated_by = excluded.updated_by, updated_at = now();
  else
    raise exception 'Choose Free, Busy or On leave.' using errcode = '22023';
  end if;
end $$;
revoke all on function public.set_worker_day(uuid, date, text) from public, anon;
grant execute on function public.set_worker_day(uuid, date, text) to authenticated;

-- Copy the 7 days starting p_from_monday onto the week starting p_to_monday, for every
-- current worker. Days already set in the target week are kept. Returns how many were copied.
create function public.copy_worker_week(p_from_monday date, p_to_monday date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if not private.can_edit_workers() then
    raise exception 'Only people who keep worker records can change the week plan.' using errcode = '42501';
  end if;
  if p_from_monday is null or p_to_monday is null or p_from_monday = p_to_monday then
    raise exception 'Choose two different weeks.' using errcode = '22023';
  end if;
  insert into public.worker_days (worker_id, day, status, updated_by)
  select d.worker_id, d.day + (p_to_monday - p_from_monday), d.status, auth.uid()
  from public.worker_days d
  join public.workers w on w.id = d.worker_id and w.archived_at is null
  where d.day >= p_from_monday and d.day < p_from_monday + 7
  on conflict (worker_id, day) do nothing;
  get diagnostics v_count = row_count;
  if v_count > 0 then
    perform private.log_event('worker.week_copied', 'worker', null,
      'Copied the week plan of ' || to_char(p_from_monday, 'Mon FMDD') || ' to ' || to_char(p_to_monday, 'Mon FMDD'),
      jsonb_build_object('from', p_from_monday, 'to', p_to_monday, 'days', v_count));
  end if;
  return v_count;
end $$;
revoke all on function public.copy_worker_week(date, date) from public, anon;
grant execute on function public.copy_worker_week(date, date) to authenticated;
