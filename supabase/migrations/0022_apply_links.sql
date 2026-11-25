-- Apply links (2026-11-25, user request): a link KREW staff post online (Facebook,
-- group chats) so workers can apply without an account.
--
--  * An Admin makes a general link, or a link for one project. A project's Deployers
--    can make links for that project too. Any link can be turned off.
--  * Opening a link needs no sign-in. The form only ever creates a New application;
--    an Admin still reviews and approves it as usual.
--  * Abuse limits: one application per phone number a day, 300 a day per link and
--    1,000 a day across all links. A hidden "website" field catches simple bots.

-- ---------------------------------------------------------------------------
-- Links
-- ---------------------------------------------------------------------------
create table public.apply_links (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  label text not null check (char_length(btrim(label)) between 1 and 120),
  project_id uuid references public.projects (id) on delete restrict,
  active boolean not null default true,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index apply_links_project_idx on public.apply_links (project_id);

create function private.apply_links_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    if new.project_id is not null and exists (
      select 1 from public.projects p where p.id = new.project_id and (p.archived_at is not null or p.status = 'completed')) then
      raise exception 'This project is archived or completed.' using errcode = 'P0001';
    end if;
  else
    new.token := old.token;
    new.project_id := old.project_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.label := btrim(new.label);
  return new;
end $$;
create trigger apply_links_guard before insert or update on public.apply_links
  for each row execute function private.apply_links_guard();
create trigger apply_links_no_delete before delete on public.apply_links
  for each row execute function private.forbid_change();

alter table public.apply_links enable row level security;
revoke all on public.apply_links from anon, authenticated;
grant select, insert (label, project_id), update (label, active) on public.apply_links to authenticated;
create policy apply_links_select on public.apply_links for select to authenticated using (private.is_active());
create policy apply_links_insert on public.apply_links for insert to authenticated
  with check (private.can_deploy_for(project_id));
create policy apply_links_update on public.apply_links for update to authenticated
  using (private.can_deploy_for(project_id)) with check (private.can_deploy_for(project_id));

-- Applications remember the link (and project) they came through. Staff can't set these.
alter table public.applications
  add column apply_link_id uuid references public.apply_links (id) on delete restrict,
  add column project_id uuid references public.projects (id) on delete restrict;
create index applications_apply_link_idx on public.applications (apply_link_id, created_at desc) where apply_link_id is not null;

-- ---------------------------------------------------------------------------
-- What the public form shows
-- ---------------------------------------------------------------------------
create function private.open_apply_link(p_token text) returns public.apply_links
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.apply_links;
begin
  select * into l from public.apply_links where token = btrim(coalesce(p_token, '')) and active;
  if not found or (l.project_id is not null and exists (
      select 1 from public.projects p where p.id = l.project_id and (p.archived_at is not null or p.status = 'completed'))) then
    raise exception 'This link is closed. Ask whoever shared it for a new one.' using errcode = 'P0002';
  end if;
  return l;
end $$;

create function public.apply_link_info(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.apply_links;
  p public.projects;
begin
  l := private.open_apply_link(p_token);
  select * into p from public.projects where id = l.project_id;
  return jsonb_build_object(
    'label', l.label,
    'project', case when p.id is null then null else jsonb_build_object(
      'name', p.name, 'city', p.site_city, 'province', p.site_province, 'start_date', p.start_date) end,
    'skills', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'label', s.label) order by s.label)
                        from public.skills s where s.active), '[]'::jsonb),
    'needed', coalesce((select jsonb_agg(ps.skill_id) from public.project_staffing ps
                        where p.id is not null and ps.project_id = p.id and ps.gap > 0), '[]'::jsonb));
end $$;

-- A Philippine mobile number reduced to 09XXXXXXXXX, however it was written
-- (+63 917…, 63917…, 917…, 0917-…), so the same person is recognised.
create function private.phone_key(p_phone text) returns text
language sql immutable set search_path = '' as $$
  select case
    when d ~ '^63[0-9]{10}$' then '0' || substr(d, 3)
    when d ~ '^9[0-9]{9}$' then '0' || d
    else d end
  from (select regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') as d) x
$$;

-- ---------------------------------------------------------------------------
-- Sending the form
-- ---------------------------------------------------------------------------
create function public.submit_application(p_token text, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.apply_links;
  v_name text := btrim(regexp_replace(coalesce(p ->> 'full_name', ''), '\s+', ' ', 'g'));
  v_phone text := btrim(coalesce(p ->> 'phone', ''));
  v_digits text := private.phone_key(p ->> 'phone');
  v_email text := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
  v_skills uuid[];
  v_exp numeric;
  v_from date;
  v_id uuid;
begin
  l := private.open_apply_link(p_token);
  -- A bot filled the hidden field: answer as if it worked, save nothing.
  if nullif(btrim(coalesce(p ->> 'website', '')), '') is not null then
    return jsonb_build_object('ok', true);
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 160 then
    raise exception 'Enter your full name.' using errcode = '22023';
  end if;
  if char_length(v_digits) < 10 or char_length(v_digits) > 13 or char_length(v_phone) > 40 then
    raise exception 'Enter a mobile number we can call, e.g. 0917 123 4567.' using errcode = '22023';
  end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Check the email address, or leave it blank.' using errcode = '22023';
  end if;
  begin
    select coalesce(array_agg(distinct x::uuid), '{}') into v_skills
    from jsonb_array_elements_text(coalesce(p -> 'skill_ids', '[]'::jsonb)) x;
  exception when others then
    raise exception 'Choose your skills from the list.' using errcode = '22023';
  end;
  if cardinality(v_skills) = 0 or cardinality(v_skills) > 10
     or (select count(*) from public.skills s where s.id = any (v_skills) and s.active) <> cardinality(v_skills) then
    raise exception 'Choose at least one skill from the list (up to 10).' using errcode = '22023';
  end if;
  begin
    v_exp := nullif(btrim(coalesce(p ->> 'experience_years', '')), '')::numeric;
    v_from := nullif(btrim(coalesce(p ->> 'available_from', '')), '')::date;
  exception when others then
    raise exception 'Check the years of experience and the start date.' using errcode = '22023';
  end;
  if v_exp is not null and (v_exp < 0 or v_exp > 70) then
    raise exception 'Years of experience should be between 0 and 70.' using errcode = '22023';
  end if;
  if v_from is not null and (v_from < current_date - 31 or v_from > current_date + 730) then
    raise exception 'Check the date you can start.' using errcode = '22023';
  end if;
  if char_length(coalesce(p ->> 'province', '')) > 80 or char_length(coalesce(p ->> 'city', '')) > 80
     or char_length(coalesce(p ->> 'notes', '')) > 1000 then
    raise exception 'Some answers are too long. Shorten them and try again.' using errcode = '22023';
  end if;

  -- One per phone number a day: a second send is treated as received.
  perform pg_advisory_xact_lock(hashtext('apply:' || v_digits));
  if exists (select 1 from public.applications a
             where a.apply_link_id is not null and a.created_at > now() - interval '1 day'
               and private.phone_key(a.phone) = v_digits) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if (select count(*) from public.applications a where a.apply_link_id = l.id and a.created_at > now() - interval '1 day') >= 300
     or (select count(*) from public.applications a where a.apply_link_id is not null and a.created_at > now() - interval '1 day') >= 1000 then
    raise exception 'We’re getting a lot of applications right now. Please try again tomorrow.' using errcode = 'P0001';
  end if;

  insert into public.applications (full_name, phone, email, province, city, skill_ids, experience_years,
                                   willing_to_travel, available_from, notes, status, apply_link_id, project_id)
  values (v_name, v_phone, v_email, nullif(btrim(coalesce(p ->> 'province', '')), ''), nullif(btrim(coalesce(p ->> 'city', '')), ''),
          v_skills, v_exp, coalesce((p ->> 'willing_to_travel')::boolean, false), v_from,
          nullif(btrim(coalesce(p ->> 'notes', '')), ''), 'new', l.id, l.project_id)
  returning id into v_id;
  return jsonb_build_object('ok', true);
end $$;

-- "New application from X via <link>": staff see where it came from.
create or replace function private.applications_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_link text;
begin
  if tg_op = 'INSERT' then
    select label into v_link from public.apply_links where id = new.apply_link_id;
    perform private.log_event('application.created', 'application', new.id,
      'New application from ' || new.full_name || coalesce(' via ' || v_link, ''),
      case when new.apply_link_id is null then '{}'::jsonb
           else jsonb_build_object('apply_link_id', new.apply_link_id, 'project_id', new.project_id) end);
  elsif new.status is distinct from old.status and new.status = 'under_review' then
    perform private.log_event('application.review_started', 'application', new.id, 'Started reviewing ' || new.full_name);
  elsif not private.in_workflow() then
    perform private.log_event('application.updated', 'application', new.id, 'Updated application from ' || new.full_name);
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function public.apply_link_info(text), public.submit_application(text, jsonb) from public;
grant execute on function public.apply_link_info(text), public.submit_application(text, jsonb) to anon, authenticated;
revoke all on function private.open_apply_link(text), private.apply_links_guard(), private.phone_key(text)
  from public, anon, authenticated;
grant execute on all functions in schema private to service_role;
