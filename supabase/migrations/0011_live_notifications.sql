-- Live notifications: publish notification rows to Supabase Realtime so the bell updates the
-- moment a save fans them out. Realtime applies notifications_select (RLS) to every
-- subscriber, so each person only ever receives their own rows, and only while active.

alter publication supabase_realtime add table public.notifications;
