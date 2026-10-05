-- FICTIONAL sample data for the LOCAL stack only (`supabase db reset`).
-- Not company data. Never run against a shared or production database.
insert into public.workers (id, full_name, phone, province, city, willing_to_travel, experience_years, availability, availability_confirmed_at, notes) values
  ('00000000-0000-4000-8000-000000000001', 'Sample Andres Bautista', '0917 000 0001', 'Tarlac', 'Tarlac City', true, 8, 'available', now(), 'Fictional sample record'),
  ('00000000-0000-4000-8000-000000000002', 'Sample Bea Cruz', '0917 000 0002', 'Tarlac', 'Capas', false, 3, 'available', now(), 'Fictional sample record'),
  ('00000000-0000-4000-8000-000000000003', 'Sample Carlos Dizon', '0917 000 0003', 'Pampanga', 'Angeles', true, 12, 'available', now(), 'Fictional sample record'),
  ('00000000-0000-4000-8000-000000000004', 'Sample Dina Espiritu', null, 'Pampanga', 'San Fernando', false, 2, 'available', null, 'Fictional sample record'),
  ('00000000-0000-4000-8000-000000000005', 'Sample Emil Flores', '0917 000 0005', 'Nueva Ecija', 'Cabanatuan', true, 6, 'available', now(), 'Fictional sample record'),
  ('00000000-0000-4000-8000-000000000006', 'Sample Faye Gomez', '0917 000 0006', 'Tarlac', 'Concepcion', false, 4, 'unavailable', now(), 'Fictional sample record'),
  ('00000000-0000-4000-8000-000000000007', 'Sample Gino Hernandez', '0917 000 0007', 'Bulacan', 'Malolos', true, 10, 'available', now(), 'Fictional sample record'),
  ('00000000-0000-4000-8000-000000000008', 'Sample Hana Ilagan', '0917 000 0008', 'Tarlac', 'Tarlac City', false, 1, 'available', now(), 'Fictional sample record'),
  ('00000000-0000-4000-8000-000000000009', 'Sample Ivan Jimenez', '0917 000 0009', 'Pampanga', 'Mabalacat', true, 7, 'available', now(), 'Fictional sample record'),
  ('00000000-0000-4000-8000-000000000010', 'Sample Joy Katigbak', '0917 000 0010', 'Tarlac', 'Paniqui', false, 5, 'inactive', null, 'Fictional sample record'),
  ('00000000-0000-4000-8000-000000000011', 'Sample Leo Manalo', '0917 000 0011', 'Tarlac', 'Capas', true, 15, 'available', now(), 'Fictional sample record'),
  ('00000000-0000-4000-8000-000000000012', 'Sample Mia Navarro', '0917 000 0012', 'Pampanga', 'Angeles', false, 3, 'available', now(), 'Fictional sample record');

-- Backdate some confirmations so stale/needs-confirmation states can be seen.
-- The stamping trigger forces now() for normal writes, so it is bypassed here only.
alter table public.workers disable trigger workers_stamp;
update public.workers set availability_confirmed_at = now() - interval '12 days' where id = '00000000-0000-4000-8000-000000000003';
update public.workers set availability_confirmed_at = now() - interval '30 days' where id = '00000000-0000-4000-8000-000000000009';
update public.workers set availability_confirmed_at = now() - interval '1 day' where id = '00000000-0000-4000-8000-000000000001';
update public.workers set available_from = current_date + 10 where id = '00000000-0000-4000-8000-000000000007';
alter table public.workers enable trigger workers_stamp;

insert into public.worker_skills (worker_id, skill_id, is_primary)
select x.wid::uuid, s.id, x.prim
from (values
  ('00000000-0000-4000-8000-000000000001', 'Welder', true), ('00000000-0000-4000-8000-000000000001', 'Pipe fitter', false),
  ('00000000-0000-4000-8000-000000000002', 'Mason', true),
  ('00000000-0000-4000-8000-000000000003', 'Welder', true), ('00000000-0000-4000-8000-000000000003', 'Steelman', false),
  ('00000000-0000-4000-8000-000000000004', 'Painter', true),
  ('00000000-0000-4000-8000-000000000005', 'Electrician', true),
  ('00000000-0000-4000-8000-000000000006', 'Carpenter', true),
  ('00000000-0000-4000-8000-000000000007', 'Welder', true), ('00000000-0000-4000-8000-000000000007', 'Foreman', false),
  ('00000000-0000-4000-8000-000000000008', 'Laborer', true), ('00000000-0000-4000-8000-000000000008', 'Mason', false),
  ('00000000-0000-4000-8000-000000000009', 'Welder', true),
  ('00000000-0000-4000-8000-000000000010', 'Plumber', true),
  ('00000000-0000-4000-8000-000000000011', 'Carpenter', true), ('00000000-0000-4000-8000-000000000011', 'Foreman', false),
  ('00000000-0000-4000-8000-000000000012', 'Tile setter', true)
) as x (wid, label, prim)
join public.skills s on s.label = x.label;

insert into public.worker_work_areas (worker_id, province, city) values
  ('00000000-0000-4000-8000-000000000003', 'Tarlac', null),
  ('00000000-0000-4000-8000-000000000005', 'Tarlac', 'Capas'),
  ('00000000-0000-4000-8000-000000000009', 'Tarlac', 'Capas');
