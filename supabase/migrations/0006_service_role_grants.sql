-- Newer Supabase projects no longer give service_role read/write on new tables by
-- default (the local stack still does). Admin scripts such as scripts/create-admin.mjs
-- use the secret key, so grant it explicitly. Browser roles (anon, authenticated) are
-- unchanged; their rights stay exactly as the earlier migrations set them.
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
