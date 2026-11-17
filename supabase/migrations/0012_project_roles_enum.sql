-- Two new roles (2026-11-17):
--   owner    — "Project owner": owns projects an Admin gives them and requests workers
--              for them (staffing needs). Cannot pick or assign workers.
--   deployer — "Deployer": shortlists and assigns workers on the projects an Admin gives them.
-- Postgres can't use a new enum value in the transaction that adds it, so the values get
-- their own migration and 0013 holds everything that uses them.

alter type public.app_role add value if not exists 'owner';
alter type public.app_role add value if not exists 'deployer';
