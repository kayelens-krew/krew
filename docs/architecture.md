# Architecture — KREW (Kayelen’s Records & Employee Workspace)

Status: implementation specification; no application built or deployed.
Updated: 2026-10-05. Timezone: Asia/Manila.

## Purpose and scope

Create a persistent worker directory so Kayelen’s Construction can find available workers by skill and location. Retain the application, project, assignment, account, notification and reporting workflows described in `workforce-system-briefing.md`. See `prd.md` for requirements, `design.md` for interface specifications, `rules.md` for implementation constraints and `memory.md` for decisions.

## Selected architecture

| Layer | Choice |
| --- | --- |
| Web client | React + TypeScript + Vite |
| UI | Tailwind CSS 4, untouched shadcn/ui new-york components, lucide-react |
| Hosting | Vercel, testing deployment only |
| Database | Supabase Postgres, free plan only |
| Identity | Supabase Auth |
| Authorization | Postgres Row Level Security (RLS), SQL privileges and validated database functions |
| Parser | Deterministic browser-side extraction; no remote AI API |
| Reporting | Authorized SQL queries/views and browser CSV/print output |

The browser uses the Supabase client with its public project URL and publishable key. All exposed database objects require appropriate permissions. Never ship a service-role key to the browser. Critical multi-record mutations use database functions inside transactions; they do not depend on a continuously running Node server or paid service.

Vercel is selected for testing, not approved for commercial production. Confirm current provider terms, quotas and actual test eligibility before deployment. Do not enable paid upgrades, paid APIs or billing to overcome a limit. Account email delivery and password recovery must be verified against free service restrictions before claiming they work.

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

Shortlists, contact outcomes, structured work areas and availability confirmation extend the source workflow to address the stated matching problem. Store operational history as records rather than an entire mutable workspace JSON blob. Avoid storing passwords outside Supabase Auth.

## Access model

Admin manages all operational entities and access. Contributor may add/edit worker information only, including skills, contact/location and availability; cannot archive, approve applications, modify projects, make shortlists/contact records, or operate assignments. Viewer reads authorized operational records only. Project owner (migration 0013) reads like a Viewer and adds, changes or removes staffing needs only on projects whose `owner_id` is them (`private.can_request_for`); each change logs `staffing.requested`/`staffing.changed`, which notifies the project's Deployers, its owner and Admins. Deployer reads like a Viewer and, only on projects listed for them in `project_deployers`, creates shortlists, adds or removes shortlist items, records contact and runs `create_assignment`/`transition_assignment` (`private.can_deploy_for` / `require_deploy`). Contact without a project stays Admin-only. Only an Admin sets `owner_id` (which must be a Project owner account) and the Deployer list (which must hold Deployer accounts); both checks run in triggers. Project rights also check the person's current role, so a role change removes them without deleting the links. `profiles.can_contribute`, set only through `set_user_can_contribute` (Admin, never on yourself), gives a Project owner or Deployer the Contributor's worker rights through `private.can_edit_workers()`; it has no effect for other roles. `project_team(project_id)` exposes only the owner's and Deployers' names, because profiles otherwise stay private to their owner and Admins. Non-admins do not manage accounts or inspect authentication metadata. Users may update their own permitted profile fields and notification read state.

Implement a protected active-profile lookup for policies. Role and active status are never writable through a general self-profile update. Suspended/unapproved users must fail database access even if their session token remains valid. Avoid recursive profiles policies. Read-only views must preserve caller authorization. Any privileged SQL function must check auth.uid(), active status and role, use a fixed safe search_path, restrict execution grants and validate inputs. A client-selected role or View as setting never confers database rights.

## Transactional workflows

### Application approval

Lock/recheck the pending application, require Admin, create a linked available worker once, copy reviewed fields and skills, set application Approved and write the event/notification atomically. Enforce uniqueness on workers.source_application_id. Retries return the existing result or a clear already-approved response. Rejection retains the application.

### Worker reservation and assignment lifecycle

Active statuses are Proposed, Confirmed and Deployed. A partial unique index on assignments.worker_id for active statuses prevents multiple active reservations. Creation and transitions run through functions that lock the worker and relevant assignment, enforce role/state rules, and write history in the same transaction.

Allowed transitions: Proposed → Confirmed → Deployed → Completed; Proposed/Confirmed/Deployed → Cancelled. Dismissal is cancellation with a reason. Worker assignability requires Available status, no archive/inactive flag, date compatibility and no active assignment. Completion/cancellation releases the reservation. Preserve an explicit unavailable/inactive override rather than overwriting it. Contributor edits cannot bypass active reservation checks or alter assignment-owned fields.

Use one active assignment per worker regardless of future date overlap, consistent with the briefing. More permissive date-based scheduling is outside this release.

### Record retention

Archive workers/projects instead of cascading hard deletion. Preserve completed/cancelled assignments and application decisions. This intentionally replaces the source demo’s destructive project deletion behavior.

## Matching and parser

Required skills and assignment eligibility are filters. Rank eligible candidates by explicit location compatibility (same city, preferred area, same province with travel willingness), availability freshness and relevant experience. Show reasons and unknowns; do not invent geographic distance or a suitability probability. Require a requested start date for date compatibility. Unknown or stale availability belongs in a separate needs-confirmation result group. Proposed freshness default: seven days, configurable and labelled as a product default.

Parser runs locally, normalizes common English/Filipino/Taglish phrases, extracts candidate fields and retains source snippets and warnings. Users review all extracted values before saving. Dates use a supplied message date and Manila timezone. Missing or ambiguous data stays unresolved. No automatic save, approval, contact or deployment.

## Loading, persistence and errors

Use paginated queries and indexes on searchable fields/statuses. Search by normalized name, skill and structured location. Request only screen-relevant data; avoid full-database realtime listeners. Quiet refresh on navigation/tab return is throttled to at most once per 15 seconds. Preserve last successful data on failure, show inline error and offer retry. Critical writes require connectivity. Handle conflict, expired session and quota errors explicitly. Client-side guards prevent double clicks; database constraints protect against retries and concurrent users.

## Account operations and deployment

Initial accounts and first Admin are established using controlled Supabase dashboard/setup operations. Role changes and app-access suspension use restricted Admin database functions, protecting the final active Admin and preventing self-suspension or self-demotion (retained from the source backend). Automated invitations are not promised: verify a free, secure delivery path first; otherwise use dashboard provisioning. Never expose an administrative key to implement account creation in-browser.

Expected source layout: src/components/ui (generated components), src/features, src/lib, src/styles/globals.css, supabase/migrations and security/workflow tests. Keep SQL migrations versioned. Separate demo seed records from real data. Configure Vercel SPA route fallback, Supabase allowed origins/redirect URLs and only public frontend configuration. Test locally before a testing deployment. Secrets and real worker records must not enter git or build logs.

## Validation gates

Verify RLS with anonymous, suspended and all three role sessions; direct API bypass attempts; simultaneous assignment requests; duplicate approvals; rollback on partial failure; transition permissions; last-Admin protection; matching unknown/stale availability; parser ambiguity; mobile layouts and keyboard navigation. See `prd.md` for acceptance criteria.

## Source boundary

Only the attached briefing has been inspected. Referenced HTML/JS/Firebase files are not supplied. Their behavior is a reference, not verified implementation. Supabase replaces the disconnected Firebase scaffold. No data migration can be claimed until an actual export is supplied and reviewed.

## Version control and release architecture

Keep application source, these five documents under `/docs`, and SQL migrations under `/supabase/migrations` in one private GitHub repository. Git provides document history; retain stable filenames instead of numbered copies. Never commit actual worker records, database exports, credentials or service-role keys.

Use `main` for the working, tested baseline and short-lived branches such as `feature/worker-search` or `fix/availability-filter`. Review and validate changes before merging. A pull request should describe behavior, affected permissions/schema, validation and any migration requirements. Update relevant documentation in the same commit as the implementation change.

Name SQL migrations with a zero-padded four-digit sequence and a short snake_case name: `NNNN_name.sql`, for example `0004_notifications.sql`. Take the next unused number; never reuse or renumber one. Version schema, indexes, RLS policies and database functions together. Apply and verify migrations in the intended testing environment before deploying code that requires them. Once applied to a shared environment, a migration is immutable; corrections are new migrations. Record the applied migration state alongside release notes.

Use Git release tags in `vMAJOR.MINOR.PATCH` form. During initial development, milestone tags are v0.1.0 through v0.4.0; v1.0.0 denotes acceptance of the full agreed scope. After v1.0.0, increase major for breaking changes, minor for backward-compatible features and patch for backward-compatible fixes. Tags identify completed source states, not planned work, and must not be moved or reused.

Maintain a root `CHANGELOG.md` with an Unreleased section and dated release entries for features, fixes, breaking changes and migration notes. Connect each deployment to its exact commit and, when tagged, release version. Vercel preview builds are for branch review when available within the agreed free setup. Supabase schema changes are not isolated automatically by a frontend preview; previews must use compatible test schema and fictional data. Do not create extra paid database environments.

For rollback, restore a known compatible application commit only after checking database compatibility. Prefer forward corrective migrations; restoring an older frontend does not reverse a database migration. Destructive changes require a recoverable backup and an explicit recovery plan. Git is not a worker-data backup, and backups must remain outside the repository.

## Five-day execution package

See `phases/00-five-day-plan.md` and its five daily phase files for the implementation sequence and Claude handoffs. Phases implement this architecture without changing the free-only, authorization or integrity requirements. The target is a testing build; a deadline does not waive release gates.
