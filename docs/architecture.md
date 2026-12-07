# Architecture — KREW (Kayelen’s Records & Employee Workspace)

Status: built and running as a private testing deployment (see `progress.md`). This file started as the specification (2026-10-05) and is kept in line with the implementation. Column-level detail is in `database.md`, callable functions in `api.md`.
Updated: 2026-11-26. Timezone: Asia/Manila.

```mermaid
flowchart TB
  subgraph Browser["Browser: React SPA (src/)"]
    Screens["features/*/ screens"] --> Api["features/*/api.ts<br/>db(), must(), friendlyError()"]
  end
  Api -->|"tables / views (RLS)"| PG[("Postgres<br/>public + private schemas")]
  Api -->|"rpc: workflow functions"| PG
  Api -->|functions.invoke| Edge["Edge Functions<br/>invites · join · account-email · set-password"]
  Api -->|signed URLs| Storage["Storage: worker-photos"]
  PG -->|"notifications (Realtime)"| Screens
  Edge -->|secret key| PG
  Edge --> SMTP["Gmail SMTP"]
  PG --> Events["events → notifications trigger"]
```

## Purpose and scope

Create a persistent worker directory so Kayelen’s Construction can find available workers by skill and location. Retain the application, project, assignment, account, notification and reporting workflows described in `workforce-system-briefing.md`. See `prd.md` for requirements, `design.md` for interface specifications, `rules.md` for implementation constraints and `memory.md` for decisions.

## Selected architecture

| Layer | Choice |
| --- | --- |
| Web client | React + TypeScript + Vite |
| UI | Tailwind CSS 4, untouched shadcn/ui new-york components, lucide-react |
| Hosting | Netlify Free plan (static files only), on its own account |
| Database | Supabase Postgres, free plan only |
| Identity | Supabase Auth |
| Authorization | Postgres Row Level Security (RLS), SQL privileges and validated database functions |
| Parser | Deterministic browser-side extraction; no remote AI API |
| Reporting | Authorized SQL queries/views and browser CSV/print output |

The browser uses the Supabase client with its public project URL and publishable key. All exposed database objects require appropriate permissions. Never ship a service-role key to the browser. Critical multi-record mutations use database functions inside transactions; they do not depend on a continuously running Node server or paid service.

Netlify (Free plan) hosts the static site (decided 2026-12-03), replacing Vercel Hobby, which is for non-commercial use only. The account holds only KREW, so its 300 monthly credits are KREW's alone; each production deploy costs 15. Confirm current provider terms, quotas and actual test eligibility before deployment. Do not enable paid upgrades, paid APIs or billing to overcome a limit. Account email delivery and password recovery must be verified against free service restrictions before claiming they work.

## Data model

Use UUID primary keys, foreign keys, created_at/updated_at timestamps, and actor attribution where relevant. Store instants in UTC and display them in Asia/Manila; use date columns for calendar-only dates.

| Table | Main fields / relationships |
| --- | --- |
| profiles | auth user ID, display name, role (admin/contributor/owner/deployer/viewer), active flag, can_contribute ("Can also edit workers", owner/Deployer only) |
| project_deployers | project ID, Deployer's user ID, who added them and when (Admin-managed; `projects.owner_id` holds the one Project owner) |
| applications | name, contact, location, requested trade, experience, availability, original message, parser version, review status, decision details |
| workers | identity/contact, province/city, experience, availability, available_from, availability_confirmed_at, notes, archived_at, optional unique source_application_id, photo_path (set only through `set_worker_photo`) |
| worker_past_jobs | work before KREW: worker, site/project (required), company, site province/city, role, start/end dates, notes; editable by anyone who can edit the worker; changes logged on the worker |
| storage `worker-photos` | private bucket, 2 MB, JPEG/PNG/WebP; files at `<worker id>/<uuid>.<ext>`; read: any active user (signed URLs); add/remove: `can_edit_worker` of that worker; no updates (a new photo is a new file) |
| skills | canonical skill label and active flag |
| skill_aliases | alias to canonical skill mapping |
| worker_skills | worker/skill relationship; unique pair |
| worker_work_areas | worker and preferred province/city; willingness to travel recorded on worker |
| projects | name, location, dates, status, archive timestamp |
| project_requirements | project, skill/role, target headcount |
| assignments | worker, project, role, proposed dates, status, decision timestamps, cancellation/dismissal reason |
| shortlists / shortlist_items | job requirement and saved candidate workers; optional linked project |
| contact_attempts | worker, shortlist/project context, actor, time, outcome, notes |
| events | append-only actor, action, entity, timestamp and minimal change details |
| notifications | event reference, intended recipient, read_at |
| app_settings | Admin settings, e.g. `availability_fresh_days` |
| worker_intake_sources | original message, message date, parser version, evidence and warnings behind a parsed worker |
| worker_days | week plan: one Free / Busy / On leave status per worker per day |
| account_invites | email invites (role, sha256 of the link token, expiry, accepted/cancelled) |
| password_reset_tokens / password_reset_requests | hashed one-hour reset links and the per-network request log for rate limits |
| apply_links | public apply links (random token, label, optional project, on/off); applications record which link they came through |
| private.certification_alerts | expiry alerts already sent, so the daily job doesn't repeat them |

Shortlists, contact outcomes, structured work areas and availability confirmation extend the source workflow to address the stated matching problem. Store operational history as records rather than an entire mutable workspace JSON blob. Avoid storing passwords outside Supabase Auth.

## Access model

Admin manages all operational entities and access. Contributor may add/edit worker information only, including skills, contact/location and availability; cannot archive, approve applications, modify projects, make shortlists/contact records, or operate assignments. Viewer reads authorized operational records only. Project owner (migration 0013) reads like a Viewer and adds, changes or removes staffing needs only on projects whose `owner_id` is them (`private.can_request_for`); each change logs `staffing.requested`/`staffing.changed`, which notifies the project's Deployers, its owner and Admins. Deployer reads like a Viewer and, only on projects listed for them in `project_deployers`, creates shortlists, adds or removes shortlist items, records contact and runs `create_assignment`/`transition_assignment` (`private.can_deploy_for` / `require_deploy`). Contact without a project stays Admin-only. Only an Admin sets `owner_id` (which must be a Project owner account) and the Deployer list (which must hold Deployer accounts); both checks run in triggers. Project rights also check the person's current role, so a role change removes them without deleting the links. `profiles.can_contribute`, set only through `set_user_can_contribute` (Admin, never on yourself), gives a Project owner or Deployer the Contributor's worker rights through `private.can_edit_workers()`; it has no effect for other roles. `project_team(project_id)` exposes only the owner's and Deployers' names, because profiles otherwise stay private to their owner and Admins. Non-admins do not manage accounts or inspect authentication metadata. Users may update their own permitted profile fields and notification read state.

Implement a protected active-profile lookup for policies. Role and active status are never writable through a general self-profile update. Suspended/unapproved users must fail database access even if their session token remains valid. Avoid recursive profiles policies. Read-only views must preserve caller authorization. Any privileged SQL function must check auth.uid(), active status and role, use a fixed safe search_path, restrict execution grants and validate inputs. A client-selected role or View as setting never confers database rights.

## Transactional workflows

### Application approval

Lock/recheck the pending application, require Admin, create a linked available worker once, copy reviewed fields and skills, set application Approved and write the event/notification atomically. Enforce uniqueness on workers.source_application_id. Retries return the existing result or a clear already-approved response. Rejection retains the application.

```mermaid
stateDiagram-v2
  [*] --> New: added by staff, parsed, or sent through an apply link
  New --> UnderReview: Start review
  New --> Approved: approve_application
  UnderReview --> Approved: approve_application (creates one worker)
  New --> Rejected: reject_application (reason)
  UnderReview --> Rejected: reject_application (reason)
  Approved --> [*]
  Rejected --> [*]
```

Applications through an apply link (`submit_application`, anonymous) arrive as New with the link and project recorded. Limits run in the database: one per mobile number a day (`+63` and `09` count as the same), 300 a day per link and 1000 a day in total, plus a hidden bot field in the form.

### Worker reservation and assignment lifecycle

Active statuses are Proposed, Confirmed and Deployed. A partial unique index on assignments.worker_id for active statuses prevents multiple active reservations. Creation and transitions run through functions that lock the worker and relevant assignment, enforce role/state rules, and write history in the same transaction.

Allowed transitions: Proposed → Confirmed → Deployed → Completed; Proposed/Confirmed/Deployed → Cancelled. Dismissal is cancellation with a reason. Worker assignability requires Available status, no archive/inactive flag, date compatibility and no active assignment. Completion/cancellation releases the reservation. Preserve an explicit unavailable/inactive override rather than overwriting it. Contributor edits cannot bypass active reservation checks or alter assignment-owned fields.

Since migration `0021` (2026-11-25, user decision), `create_assignment` deploys directly: a new assignment starts as Deployed. Older Proposed/Confirmed assignments still move on as before. A staffing need counts Completed workers as filled, so it doesn't reopen when they finish; a cancelled or dismissed worker reopens it. Finishing or dismissing asks for a rehire note (`review_assignment`, migration `0018`).

```mermaid
stateDiagram-v2
  [*] --> Deployed: create_assignment (since 0021)
  Proposed --> Confirmed: confirm (rechecks eligibility)
  Confirmed --> Deployed: deploy (rechecks eligibility)
  Deployed --> Completed: complete (releases worker)
  Proposed --> Cancelled: cancel / dismiss (reason)
  Confirmed --> Cancelled: cancel / dismiss (reason)
  Deployed --> Cancelled: cancel / dismiss (reason)
  Completed --> [*]
  Cancelled --> [*]
  note right of Proposed: Proposed and Confirmed exist only on older assignments
```

Use one active assignment per worker regardless of future date overlap, consistent with the briefing. More permissive date-based scheduling is outside this release.

### Record retention

Archive workers/projects instead of cascading hard deletion. Preserve completed/cancelled assignments and application decisions. This intentionally replaces the source demo’s destructive project deletion behavior.

## Matching and parser

Required skills and assignment eligibility are filters. Rank eligible candidates by explicit location compatibility (same city, preferred area, same province with travel willingness), availability freshness and relevant experience. Show reasons and unknowns; do not invent geographic distance or a suitability probability. Require a requested start date for date compatibility. Unknown or stale availability belongs in a separate needs-confirmation result group. Proposed freshness default: seven days, configurable and labelled as a product default.

Parser runs locally, normalizes common English/Filipino/Taglish phrases, extracts candidate fields and retains source snippets and warnings. Users review all extracted values before saving. Dates use a supplied message date and Manila timezone. Missing or ambiguous data stays unresolved. No automatic save, approval, contact or deployment.

## Loading, persistence and errors

Use paginated queries and indexes on searchable fields/statuses. Search by normalized name, skill and structured location. Request only screen-relevant data; avoid full-database realtime listeners. Quiet refresh on navigation/tab return is throttled to at most once per 15 seconds. Preserve last successful data on failure, show inline error and offer retry. Critical writes require connectivity. Handle conflict, expired session and quota errors explicitly. Client-side guards prevent double clicks; database constraints protect against retries and concurrent users.

## Account operations and deployment

Initial accounts and first Admin are established using controlled Supabase dashboard/setup operations. Role changes and app-access suspension use restricted Admin database functions, protecting the final active Admin and preventing self-suspension or self-demotion (retained from the source backend). Since migration `0015`, everyone after the first Admin (`npm run create:admin`) joins by email invite through the `invites` and `join` Edge Functions, which send Gmail SMTP mail and hold the secret key server-side; forgotten passwords use the `account-email` function (`0019`). See `deployment.md` → Accounts. Never expose an administrative key to implement account creation in-browser.

Expected source layout: src/components/ui (generated components), src/features, src/lib, src/styles/globals.css, supabase/migrations and security/workflow tests. Keep SQL migrations versioned. Separate demo seed records from real data. Configure the SPA route fallback (`netlify.toml`), Supabase allowed origins/redirect URLs and only public frontend configuration. Test locally before a testing deployment. Secrets and real worker records must not enter git or build logs.

## Validation gates

Verify RLS with anonymous, suspended and all three role sessions; direct API bypass attempts; simultaneous assignment requests; duplicate approvals; rollback on partial failure; transition permissions; last-Admin protection; matching unknown/stale availability; parser ambiguity; mobile layouts and keyboard navigation. See `prd.md` for acceptance criteria.

## Source boundary

Only the attached briefing has been inspected. Referenced HTML/JS/Firebase files are not supplied. Their behavior is a reference, not verified implementation. Supabase replaces the disconnected Firebase scaffold. No data migration can be claimed until an actual export is supplied and reviewed.

## Version control and release architecture

Keep application source, these five documents under `/docs`, and SQL migrations under `/supabase/migrations` in one private GitHub repository. Git provides document history; retain stable filenames instead of numbered copies. Never commit actual worker records, database exports, credentials or service-role keys.

Use `master` for the working, tested baseline and short-lived branches such as `feature/worker-search` or `fix/availability-filter`. Review and validate changes before merging. A pull request should describe behavior, affected permissions/schema, validation and any migration requirements. Update relevant documentation in the same commit as the implementation change.

Name SQL migrations with a zero-padded four-digit sequence and a short snake_case name: `NNNN_name.sql`, for example `0004_notifications.sql`. Take the next unused number; never reuse or renumber one. Version schema, indexes, RLS policies and database functions together. Apply and verify migrations in the intended testing environment before deploying code that requires them. Once applied to a shared environment, a migration is immutable; corrections are new migrations. Record the applied migration state alongside release notes.

Use Git release tags in `vMAJOR.MINOR.PATCH` form. During initial development, milestone tags are v0.1.0 through v0.4.0; v1.0.0 denotes acceptance of the full agreed scope. After v1.0.0, increase major for breaking changes, minor for backward-compatible features and patch for backward-compatible fixes. Tags identify completed source states, not planned work, and must not be moved or reused.

Maintain a root `CHANGELOG.md` with an Unreleased section and dated release entries for features, fixes, breaking changes and migration notes. Connect each deployment to its exact commit and, when tagged, release version. Netlify deploys every merge into `master` that changes more than docs, and each deploy costs credits, so branches are reviewed locally, not in preview builds. Supabase schema changes are not isolated automatically by a frontend preview; previews must use compatible test schema and fictional data. Do not create extra paid database environments.

For rollback, restore a known compatible application commit only after checking database compatibility. Prefer forward corrective migrations; restoring an older frontend does not reverse a database migration. Destructive changes require a recoverable backup and an explicit recovery plan. Git is not a worker-data backup, and backups must remain outside the repository.

## Five-day execution package

See `phases/00-five-day-plan.md` and its five daily phase files for the implementation sequence and handoffs. Phases implement this architecture without changing the free-only, authorization or integrity requirements. The target is a testing build; a deadline does not waive release gates.
