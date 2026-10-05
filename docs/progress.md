# Progress

Record verified outcomes only. No secrets, passwords or real worker data.

## Current state

| Item | State |
| --- | --- |
| Phase | Day 1 complete locally (gate passed on the local stack) |
| Migrations | `20261005090000_foundation.sql` — applied to the **local** Supabase stack only |
| Authentication / RLS | Sign-in, three roles, active-profile checks, column-level grants — verified locally |
| Testing environment | Local only: Supabase CLI stack in Docker (API `127.0.0.1:55321`, Studio `127.0.0.1:55323`). No cloud project linked. |
| Deployment | None |
| Latest tag | None (tagging needs explicit authorization) |

## How to run the checks

```
supabase start            # once; uses ports 553xx so it doesn't clash with other local projects
supabase db reset         # applies migrations + fictional seed (supabase/seed.sql)
npm run build && npm run lint
npm test                  # unit
npm run test:db           # RLS/permission tests with real signed-in sessions (local stack only)
npm run test:e2e          # Playwright against npm run dev + local stack
```

Local logins for manual testing: `$env:LOCAL_TEST_PASSWORD="…"; npm run seed:users` creates admin@kayelens.test, contributor@kayelens.test and viewer@kayelens.test with that password (local stack only).

## Log

- 2026-10-05 — Starter scaffold added.
- 2026-10-05 — Audit follow-up: fixed refresh controller dropping a new screen's first load inside the 15 s window; upgraded react-router 7, vite 7, vitest 5 (`npm audit`: 0 vulnerabilities); added browser guard against secret keys, safe post-sign-in redirects, Vercel security headers and `noindex`; added lint/test tooling; generated shadcn dialog/alert-dialog (globals.css unchanged by the CLI).
- 2026-10-05 — **Day 1 (v0.1.0 scope) verified locally.**
  - Schema: profiles (role, active), private authorization helpers, skills + aliases (18 skills, English/Filipino aliases), workers, worker_skills, worker_work_areas, append-only events, `worker_directory` view (security_invoker).
  - Functions: `save_worker` (invoker, atomic worker + skills + areas, optimistic concurrency via expected `updated_at`), `archive_worker` / `restore_worker` (Admin, reason required), `find_worker_duplicates` (phone/email/similar name; never merges), `my_access`.
  - UI: sign-in, access-pending screen, top bar (refresh, notifications placeholder with no fake items, help dialog, sign out), role-aware home with real counts, worker directory (filters, pagination, URL-synced, `?open=<id>`), add/edit worker with duplicate warnings, checklist and unsaved-change guard, worker profile with history, print, Admin archive/restore.
  - Evidence (local, 2026-10-05): build ✓, lint ✓, unit 18/18, DB 17/17, e2e 7/7.
  - DB tests cover: anon reads nothing; unapproved and suspended-with-live-session users read nothing and can't write; Viewer denied via RPC, direct insert/update and child tables; Contributor can't archive or write system-owned fields; no hard delete; self-promotion/reactivation denied; own display name only; Admin-only skill dictionary; events append-only with session actor; stale-edit conflict; confirmation time forced to server time.
  - E2E covers: sign-in redirect + safe `next`; Contributor add → reload persists; directory loads right after Home (refresh regression); unsaved-change dialog; Viewer has no write actions; Admin archive/restore with reason; 375 px phone layout (table → cards, no sideways scroll).

## Handoff to Day 2

- Worker search: query the `worker_directory` view (security_invoker). Filter skills with `.contains("skill_ids", [id])`; names with `name_norm` ilike; location with `province`/`city` ilike. Day 2 adds a matching RPC on top of the same tables.
- Parser draft save: build a `WorkerDraft` (`src/features/workers/api.ts`) and render `<WorkerEditor embedded initial={draft} fieldNotes={…} aside={source} onSaved={…} />`. Saving goes through `save_worker`, so validation, duplicates and role rules apply unchanged.
- Freshness: `src/lib/availability.ts` (default 7 days) and `useFreshDays()` — Day 2 turns this into an Admin setting.
- Not yet built (later phases, shown as "Not built yet"): Find workers, Update availability, Applications, Projects, Assignments, Reports, User access, notifications.

## Known limitations

- Cloud Supabase/Vercel not set up — Day 5, needs your accounts.
- Main JS bundle is ~600 kB (build warning). Route-level code splitting can come later; not a correctness issue.
- Test runs leave throwaway test accounts and records in the local database; `supabase db reset` clears them.
