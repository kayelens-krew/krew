# Progress

Record verified outcomes only. No secrets, passwords or real worker data.

## Current state

| Item | State |
| --- | --- |
| Phase | Days 1–4 complete locally; Day 5 in progress: cloud database and testing site live; signed-in live checks still pending |
| Migrations | `0001`–`0011` (`0011_live_notifications.sql` latest). Applied to the local stack and to the cloud testing project `kayelens-workforce` (ref `wuzutyxmpxkjurkxtreo`): `0001`–`0009` on 2026-10-06, `0010` on 2026-10-29, `0011` on 2026-11-16. Naming: `NNNN_name.sql`. |
| Authentication / RLS | Sign-in, three roles, active-profile checks, column-level grants — verified locally |
| Testing environment | Local Supabase CLI stack in Docker (API `127.0.0.1:55321`, Studio `127.0.0.1:55323`), plus the cloud testing project above (Sydney, free plan, no sample data). |
| Deployment | https://kc-workforce.vercel.app (domain added 2026-10-06; kayelens-workforce.vercel.app still works; Vercel Hobby, private testing, `noindex`), current deploy built from `765c084` (2026-10-06). First Admin `admin` exists and username sign-in works live. Edge Functions `create-account` and `set-password` deployed. Signed-in flows (add account, roles, saving) not yet verified live by Claude. |
| Latest tag | `v0.5.0` (2026-10-06): cloud testing release, the live site and database at the time, added at the user's request. `v0.1.0`–`v0.4.0` mark the Day 1–4 local milestones. `v1.0.0` waits on the supervisor's live testing. |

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

- 2026-10-05 — **Day 2 (v0.2.0 scope) verified locally.**
  - Schema: `app_settings` (Admin-only `availability_fresh_days`, default 7, validated 1–90, changes logged), `worker_directory.needs_confirmation` computed in the database by Manila calendar day, `worker_intake_sources` (original message, message date, parser version, evidence, warnings).
  - Functions: `match_workers` (invoker; all selected skills required; excludes unavailable/inactive/archived and later `available_from`; groups confirmed matches vs needs-confirmation; ranks by Same city → Preferred work area → Same province + willing to travel → Same province → Other area willing to travel → others; then freshness, experience; returns excluded counts; no distance/score), `confirm_worker_availability` (server time + actor), `save_worker` gains `p_source` saved in the same transaction. `private.reserved_worker_ids()` returns nobody until Day 3 replaces it.
  - Parser: `src/features/parser/parse.ts` (`parser-1.0.0`), local and deterministic. Extracts name (ako si / si / pangalan ko / my name is / I'm), PH mobile numbers (+63/09), email, skills via DB aliases (longest first), experience (yrs/years/taon; age and multiple values flagged), city/province from a place list (accent-insensitive; unknown places kept and flagged), availability (available agad/na/now, pwede na, not available / may trabaho pa), dates (ISO; named month dates with forward year inference flagged; ambiguous numeric dates left blank; relative phrases bukas/today/in N days/next week/next <weekday>/sa lunes counted from the message date and shown for confirmation). Known gaps: barangay-level places, misspelled skills, more than one person per message, dates written as words ("ika-lima").
  - UI: Find workers (Job → Results; strict skills; matches vs Needs confirmation; reasons line; contact readiness; Not-shown counts; No matches + Adjust filters), Parse a message (original text beside the editable draft, field flags, date interpretation, discard), Update availability (confirm / not available with optional date; Admin freshness setting), directory "Needs confirmation" filter, real Home counts, original message on the worker profile.
  - Evidence (local, 2026-10-05): build ✓, lint ✓, unit 32/32, DB 26/26, e2e 11/11.

- 2026-10-05 — Migrations renamed to `NNNN_name.sql` at the user's request (none had been applied to a shared environment).
- 2026-10-05 — **Day 3 (v0.3.0 scope) verified locally.**
  - Schema: applications (status New/Under review/Approved/Rejected, original message + parser version, decision fields), projects + project_requirements, assignments (partial unique index: one Proposed/Confirmed/Deployed per worker; no direct writes, no deletes), shortlists, shortlist_items, contact_attempts (append-only; "availability confirmed" refreshes the worker and marks them Available unless Inactive). Views: `project_staffing`, `assignment_list`, `worker_directory.active_assignment`.
  - Functions (all Admin, definer, fixed search_path, locked rows): `approve_application` (idempotent; one worker per application; worker availability starts unconfirmed; copies skills and original message), `reject_application` (reason required), `create_assignment` (locks worker; rechecks archived/unavailable/inactive/available_from/skill/active reservation; unique-violation fallback), `transition_assignment` (legal transitions only; cancel/dismiss need a reason; confirm/deploy recheck eligibility; worker's explicit availability untouched), `archive_project`/`restore_project` (blocked while active), `archive_worker` now blocked while reserved. A transaction-local flag lets only these functions change decisions/assignments.
  - Service role can execute private helpers (needed by constraints when setup scripts insert data).
  - Refresh controller now supports several loaders per screen (profile + work history).
  - UI: Applications (status tabs with counts, search, manual add, parse application, detail with Start review / Approve / Reject), Projects (staffing cards, add/edit, staffing needs editor, Find <skill> per gap, assigned workers with lifecycle actions, past assignments, archive/restore), Assignments (status/project filters, valid actions only, cancel/dismiss dialogs with reason), Find workers Admin actions (Shortlist, Propose when searching for a project, Shortlist step), Shortlist page with Record contact and Propose, worker profile work history + contact log, directory shows current reservation, Home counts for applications/projects/gaps/assignments.
  - Evidence (local, 2026-10-05): build ✓, lint ✓, unit 32/32, DB 41/41, e2e 17/17.
  - DB tests include: 5 simultaneous approvals by 2 Admins → 1 worker; 4 simultaneous proposals for 1 worker by 2 Admins → 1 active assignment; failed approval rolls back; direct assignment writes refused even for Admin; Contributor/Viewer denied on every operational write; illegal transitions refused; completion preserves explicit Unavailable; archive blocked while active and history kept; staffing summary; shortlist doesn't reserve; contact log append-only with session actor.

- 2026-10-06 — **Day 4 (v0.4.0 scope) verified locally.**
  - Schema (`0004_supporting_features.sql`): `notifications` (per-recipient read state) filled by a trigger on `events`, so every notification is written in the same transaction as its change. Operational changes reach every active user except the actor; intake, settings and new-account items reach Admins only; the person whose access changed is always told. `my_notifications` view, `mark_notifications_read` (own rows only). `set_user_role` / `set_user_active` (Admin, never self, serialized with an advisory lock + row lock so concurrent edits can't remove the last active Admin). New profiles log `user.access_requested`. `report_summary` (invoker, active users only, current-record counts, no projections). `export_workers` (Admin only, logs `workers.exported`).
  - UI: notification bell with unread count, popover, unread styling, deep links and Mark all read; Home recent activity and staffing-gap panels plus a "waiting for access" count; Reports (workforce, skills, recruitment pipeline, staffing by project, deployments/dismissals with 90-day totals, print); Admin CSV export (formula-safe, UTF-8 BOM, personal-data warning); User access (search, role/access filters, role change, give/suspend access, own row read-only); Your profile (display name, password); View as (Admin preview, blue banner, Return to Admin, kept per tab). Help gained Day 4 steps. The catch-all route is now "Page not found" instead of "Not built yet".
  - Test fixes: three Day 4 e2e tests and one Day 3 e2e test had test-side bugs (an accessible name that included the aria-hidden title dot, a sign-out navigation race, only one unread item before Mark all read, and a directory row on page 2 after other tests added workers). No app changes were needed.
  - Evidence (local, 2026-10-06, after `supabase db reset`): build ✓, lint ✓, unit 42/42, DB 50/50, e2e 24/24 (including a new refresh-failure test: data stays on screen with an inline error, and Try again recovers).
  - Requirement-to-screen/test checklist for Day 5: `docs/requirements-checklist.md`.
- 2026-10-06 — **Day 4 UX gate automated** (`tests/e2e/day4-ux.spec.ts`): keyboard-only Find workers → Shortlist → Record contact and Add worker, visible focus, tab-return refresh throttling (15 s) with Refresh always reloading, leave-page warning on tab close, phone layout of User access, Your profile, Reports, Home and the notifications popover. Two real bugs found and fixed: dialogs dropped focus on close (now returned to the opener), and the notifications popover overflowed the left edge on phones.
  - Evidence (local, 2026-10-06, after `supabase db reset`): build ✓, lint ✓, unit 42/42, DB 50/50, e2e 29/29.

- 2026-10-06 — **Day 4 manual review.** Help, Home panels and the A4 PDF were reviewed from screenshots. Fixed: account events readable by non-Admins (migration `0005`), hidden Help step numbers, relative times on printed pages, and a misleading Home access count.
  - Evidence (local, 2026-10-06, after `supabase db reset`): build ✓, lint ✓, unit 42/42, DB 51/51, e2e 29/29.
- 2026-10-06 — **Cloud setup started.** The CLI's default Supabase login sees only "kc-kova", which belongs to another app (41 migrations). It was linked read-only to list migrations, then unlinked; nothing was changed there. This app's project lives in a different Supabase account, so the user will sign the CLI into it. Hosting: the user chose Vercel Hobby for the private testing site, aware that Hobby is for non-commercial use.

- 2026-10-06 — **Cloud setup (Day 5 tasks 7–9, part).**
  - Supabase: linked `kayelens-workforce` after confirming it was empty, then applied `0001`–`0006` without seed data. Auth: public sign-up off, site URL and redirects set to the Vercel site, minimum password 8. A config push meant only as a preview applied immediately (the CLI doesn't ask in non-interactive shells) and overwrote some settings with local values. Email confirmations, the email rate limit, the OTP length and TOTP MFA were restored. Storage analytics and vector stayed off, because re-enabling them needs a paid plan; the app doesn't use them.
  - Found and fixed: the cloud gives the service role no table rights by default (the local stack does). Browser-role grants were compared table by table and column by column and are identical. Migration `0006` grants the service role table access.
  - Vercel: project `kayelens-workforce` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Deep-link refresh returns 200; `X-Robots-Tag: noindex` and `X-Frame-Options: DENY` are present. The live bundle has the cloud URL and the publishable key only: no `sb_secret_`, no JWT keys, no localhost.
  - Security advisor: expected warnings for definer functions callable by signed-in users (each checks the role inside, covered by DB tests). `public.rls_auto_enable()` is Supabase's own event-trigger function and can't be called directly.
  - **Incident:** a diagnostic command printed the project's legacy anon and service_role JWT keys into the local Claude session output. They weren't written to any file, commit or deployment. Recommended fix was to disable the legacy JWT-based keys. **2026-10-06: the user chose to keep them enabled (accepted risk).** The service_role key remains valid and is present in the local session transcript. The app and scripts use only `sb_publishable_` and `sb_secret_` keys. Revisit before any real worker data is entered.
  - Accounts: `npm run create:admin` (KOVA-style internal address `<username>@accounts.kayelens.internal`) is verified up to the prompts. The user runs it to choose the password.
- 2026-10-06 — **Live sign-in fixed.** The first live sign-in attempt failed with "offline". Cause: Windows PowerShell had added a byte-order mark (U+FEFF) to both Vercel env values when they were piped in, and browsers reject that character in the `apikey` header. The values were re-set from Git Bash (bytes verified), the app now trims env values, and the offline message only shows for real network failures. The sign-in box accepts a username (`admin` → `admin@accounts.kayelens.internal`). Verified on the live site: a wrong password reaches Supabase and shows "That username and password don't match". The first Admin (`admin`) exists, created by the user with `npm run create:admin`.
- 2026-10-06 — **Username-only sign-in with the KOVA sign-in design** (user request). Email addresses are refused before any request is sent; usernames map to `<username>@accounts.kayelens.internal`. The page copies kc-kova's sign-in (gradient, logo, Show password, help line), keeping Arial and sentence case per design.md/rules.md. Verified live (`25762e0`): logo loads, an email is refused with no auth call, `admin` + wrong password gets "don't match". Local gate: unit 46/46, DB 51/51, e2e 29/29.
- 2026-10-06 — **Skills screen** (Admin skill dictionary, a PRD roles-matrix item missed by the Day 4 checklist). Migration `0007` adds case-insensitive unique names, the `skill_dictionary` view and audit triggers. Admin-only page `/skills`, Help step, sidebar entry. Tests: db skills 4/4, e2e skills 2/2.
- 2026-10-06 — **Add accounts in the site** (user request). `supabase/functions/create-account` Edge Function: validates the caller with the auth server, requires an active Admin profile, creates `<username>@accounts.kayelens.internal` with the secret key, then sets role and access through the Admin's session (`set_user_role`, `set_user_active`; audited as the Admin). User access has an Add account dialog. Tests: db accounts 3/3 (Admin creates, non-Admin 403, signed-out 401, taken username 409, invalid input 400), e2e accounts 1/1. Local stack now runs Edge Functions (`[edge_runtime] enabled`).
- 2026-10-06 — **Parallel session (kayelens-workforce-66):** stale-edit fix (migration `0008`; PostgREST 14 retried 40001 until timeout, so `PT409` is used now), sidebar regrouped into Overview / Workforce / Projects / Admin, Admin Home tile changed to Total workers (user request). The two sessions coordinated turns on the shared local stack and Playwright.
- 2026-10-06 — **Update availability name search**: the Day 2 e2e test failed because accumulated stale test workers pushed its worker past page 1; the page now has a name search (URL `?q=`), which the test uses.
- 2026-10-06 — Combined local gate after both sessions' changes: build ✓, lint ✓, unit 46/46, DB 58/58, e2e 33/33.
- 2026-10-06 — **Set password in the site** (closes the last account gap, since there is no email). `supabase/functions/set-password` + migration `0009` (`record_password_reset`, notification to the person). Your profile now says to ask an Admin. requirements-checklist.md updated: Manual rows marked reviewed, blockers rewritten for the live cloud setup and username-only accounts. Tests: db accounts 5/5, e2e accounts 1/1.
- 2026-10-28 — **Location fields and worker directory filters** (user request). Shared `ProvinceCityFields` (province dropdown, city suggestions limited to that province) in all five location forms. Migration `0010` adds worker fields `daily_rate`, `has_own_tools`, `languages`, `certifications` (jsonb list of name + optional expiry) and emergency contact; `save_worker` cleans and saves them; `worker_directory` rebuilt (it selects `w.*`) with filter columns `province_norm`, `area_provinces`, `has_contact`, `is_assigned`, `ready_date`, `valid_certifications` (unexpired only); `export_workers` gains the new columns. Directory: multi-skill (must have all), sort, include preferred work areas, and a More filters section (experience, available by, assignment, max daily rate, certification, language, travel, contact, own tools). Emergency contact phone has its own label (it clashed with the worker's Phone). e2e tests for day1–3 updated for province-first location fields (pick the province, then the city).
- 2026-10-29 — Combined local gate for the location and worker-fields changes: build ✓, lint ✓, typecheck ✓, unit 47/47, DB 66/66, e2e 33/33.
- 2026-10-29 — Migration `0010` applied to the cloud project by the user (the CLI account had no access to it, so not via `db push`). Marked applied in the cloud migration history with `supabase migration repair --status applied 0010`.
- 2026-11-16 — **Rename to KREW and live notification bell** (PR #5). Migration `0011` adds `public.notifications` to the `supabase_realtime` publication; the bell subscribes to INSERT/UPDATE on the user's rows (not DELETE: Realtime can't filter or apply RLS to those). Local gate: typecheck ✓, lint ✓, unit 47/47, DB 67/67. Run vitest from `D:\` (uppercase): a lowercase `d:\` working directory makes vitest load its runner twice and every test file fails.
- 2026-11-16 — Migration `0011` applied to the cloud project by the user in the SQL Editor (the CLI account still has no access) and recorded in `supabase_migrations.schema_migrations`. The project had been paused and was restored first.
- 2026-11-16 — **Loading card after sign-in** (PR #6): a fix from 2026-10-06 that was committed locally but never pushed, rebased onto master and given the KREW branding.
- 2026-11-16 — **Audit refinements.** Docs renamed to KREW; stale statements fixed (live notifications, account provisioning, cloud setup); README → Backups added; new e2e test for the live bell. Edge Function CORS left at `*`: the functions require an Admin's bearer token, so another site can't use them, and the origin list would change with the planned host move. Local gate after `supabase db reset`: typecheck ✓, lint ✓, unit 47/47, DB 67/67, e2e 34/34.
- 2026-11-17 — **Standard UI** (branch `feat/standard-ui`, look only): every screen moved to the newer KOVA tokens, Inter (self-hosted), status palette, shadows and radii; design.md revision 3.
- 2026-11-17 — **Project owners and Deployers** (branch `feat/project-owners-deployers`, built on `feat/standard-ui`). Migration `0012` adds the `owner` and `deployer` roles; `0013` adds `profiles.can_contribute`, `projects.owner_id`, `project_deployers`, the scoped helpers (`can_request_for`, `can_deploy_for`, `require_deploy`, `can_manage_shortlist`), owner-scoped staffing-need policies with `staffing.requested`/`staffing.changed` events and notifications, Deployer-scoped shortlist/contact policies and assignment functions, `set_user_can_contribute` and `project_team`. UI: User access (new roles, "Can also edit workers"), project Team panel (Admin sets owner and Deployers), project-scoped actions on Project, Assignments, Find workers and Shortlist, Help and Home for both roles, View as for both. `create-account` Edge Function accepts the new roles. Local gate after `supabase db reset`: typecheck ✓, lint ✓, unit 47/47, DB 80/80 (13 new; Edge Function tests need `supabase functions serve`). **Not applied to the cloud**; `0012` and `0013` and the `create-account` function need applying/deploying when requested.

## Handoff to Day 5

- Start from `docs/requirements-checklist.md`: its blockers list covers username-only accounts (no email), password changes and live notifications.
- Account provisioning: the first Admin is created with `npm run create:admin`; everyone else is added by an Admin in **User access → Add account**. There is no email, so there are no invitations or reset links by design.
- Still open for `v1.0.0`: the signed-in end-to-end scenario on the live site (Day 5 tasks 3 and 9), and the supervisor's testing.
- Before real worker data goes in: disable the legacy JWT API keys (see the 2026-10-06 incident), and take a first backup (README → Backups).

## Handoff to Day 4 (archived)

- Events for applications, projects, assignments (`details.worker_id`/`project_id`), contacts and settings are written in the same transactions — use them for notifications and reports.
- Reports can read `project_staffing`, `assignment_list`, `applications`, `worker_directory`.
- Not built yet: Reports, notifications, User access, View as, own profile, CSV export.

## Handoff to Day 3 (archived)

- Replace `private.reserved_worker_ids()` with active Proposed/Confirmed/Deployed assignments; `match_workers` already excludes them and reports a "reserved" count.
- Application parser reuse: `parseMessage(text, messageDate, aliases)` returns `ParseResult`; `draftFromParse`, `notesFromParse` and `ParsedSource` in `src/features/parser/ParsePage.tsx` render the review UI. Applications should store `original_text`, `message_date` and `parser_version` themselves.
- Find workers accepts `rowActions` and `shortlistStep` props for the Admin Shortlist step.

## Handoff to Day 2 (archived)

- Worker search: query the `worker_directory` view (security_invoker). Filter skills with `.contains("skill_ids", [id])`; names with `name_norm` ilike; location with `province`/`city` ilike. Day 2 adds a matching RPC on top of the same tables.
- Parser draft save: build a `WorkerDraft` (`src/features/workers/api.ts`) and render `<WorkerEditor embedded initial={draft} fieldNotes={…} aside={source} onSaved={…} />`. Saving goes through `save_worker`, so validation, duplicates and role rules apply unchanged.
- Freshness: `src/lib/availability.ts` (default 7 days) and `useFreshDays()` — Day 2 turns this into an Admin setting.
- Not yet built (later phases, shown as "Not built yet"): Find workers, Update availability, Applications, Projects, Assignments, Reports, User access, notifications.

## Known limitations

- The free Supabase project pauses after about a week without activity (it happened before 2026-11-16); restore it from the dashboard.
- The Supabase CLI on this machine is signed in to the kc-kova account and can't reach `kayelens-workforce`; cloud migrations are applied in the SQL Editor and recorded by hand until the CLI is signed in to the right account.
- Vercel deploys are manual (the project isn't connected to GitHub). Moving to a free host that allows commercial use (Cloudflare Pages suggested) is planned.
- Main JS bundle is ~716 kB (build warning). Route-level code splitting can come later; not a correctness issue.
- Test runs leave throwaway test accounts and records in the local database; `supabase db reset` clears them.
