# Database — KREW

Supabase Postgres. The schema lives entirely in `supabase/migrations/NNNN_name.sql`. This page is a map: the migrations themselves are the source of truth for columns, checks, policies and grants. Data rules and access live in the database (RLS, privileges, triggers and functions), not in the browser. For why it's built this way, see [architecture.md](./architecture.md). For callable functions, see [api.md](./api.md).

## Schemas

| Schema | What's in it |
| --- | --- |
| `public` | Tables, views and functions the app reads and calls through PostgREST, each behind RLS and grants |
| `private` | Helper functions used by policies, triggers and other functions (`is_admin`, `can_edit_worker`, `log_event`, …), plus `private.certification_alerts`. Not exposed through the API. |
| `auth`, `storage` | Supabase's own. `profiles.id` references `auth.users`; worker photos are in the `worker-photos` Storage bucket |

## Relationships

Only the main links are shown. `profiles` is also referenced by many `created_by` / `updated_by` / `actor_id` columns, which are left out here.

```mermaid
erDiagram
  profiles ||--o{ projects : "owns (owner_id)"
  profiles ||--o{ project_deployers : "deploys"
  profiles ||--o{ notifications : "receives"
  profiles ||--o{ account_invites : "sends"
  profiles ||--o{ password_reset_tokens : "has"
  projects ||--o{ project_deployers : "has"
  projects ||--o{ project_requirements : "needs"
  projects ||--o{ assignments : "staffs"
  projects ||--o{ shortlists : "may link"
  projects ||--o{ apply_links : "may link"
  skills ||--o{ skill_aliases : "has"
  skills ||--o{ worker_skills : ""
  skills ||--o{ project_requirements : ""
  skills ||--o{ assignments : "role"
  workers ||--o{ worker_skills : "has"
  workers ||--o{ worker_work_areas : "prefers"
  workers ||--o{ worker_intake_sources : "parsed from"
  workers ||--o{ worker_past_jobs : "worked"
  workers ||--o{ worker_days : "week plan"
  workers ||--o{ assignments : "assigned"
  workers ||--o{ shortlist_items : "listed"
  workers ||--o{ contact_attempts : "contacted"
  applications |o--o| workers : "approved into (source_application_id)"
  apply_links ||--o{ applications : "brings in"
  shortlists ||--o{ shortlist_items : "holds"
  shortlists ||--o{ contact_attempts : "context"
  events ||--o{ notifications : "fans out to"
```

## Tables

| Table | Purpose | Added in |
| --- | --- | --- |
| `profiles` | One row per sign-in account: display name, `role` (`app_role`: admin, contributor, owner, deployer, viewer), `active`, `can_contribute` ("Can also edit workers"), `contact_email`, `sessions_revoked_at` | 0001, 0012–0016 |
| `events` | Append-only activity log: actor (from the session), action, entity, summary and minimal details. Feeds notifications, history and reports | 0001 |
| `skills`, `skill_aliases` | The skill dictionary and the words (English/Filipino) that map to each skill. Admin-managed | 0001, 0007 |
| `workers` | The worker directory: contact, location, travel, experience, explicit availability (`available`/`unavailable`/`inactive`), `available_from`, confirmation time, rate/tools/languages/certifications, emergency contact, `photo_path`, archive fields, `source_application_id` | 0001, 0010, 0014 |
| `worker_skills`, `worker_work_areas` | Each worker's skills (unique pair, with `years` per skill since 0023) and the provinces/cities they'll work in | 0001, 0023 |
| `app_settings` | Key/value settings; currently `availability_fresh_days` (default 7, 1–90) | 0002 |
| `worker_intake_sources` | The original message a worker was parsed from, with parser version, evidence and warnings | 0002 |
| `applications` | Applicants: details, skills, original message, status (`new`, `under_review`, `approved`, `rejected`), decision fields, `apply_link_id` / `project_id` for link applications, `skill_years` (`{skill_id: years}`) | 0003, 0022, 0023 |
| `projects`, `project_requirements` | Projects/sites and their staffing needs (skill + headcount, unique per project) | 0003 |
| `assignments` | A worker on a project: status (`proposed`, `confirmed`, `deployed`, `completed`, `cancelled`), stage timestamps, cancel reason, `dismissed`, rehire answer. No direct writes, no deletes | 0003, 0018 |
| `shortlists`, `shortlist_items` | Saved candidate lists for a job; don't reserve anyone | 0003 |
| `contact_attempts` | Append-only contact log; "availability confirmed" refreshes the worker | 0003 |
| `notifications` | One row per (event, recipient) with `read_at`, written by a trigger on `events`. In the `supabase_realtime` publication | 0004, 0011 |
| `project_deployers` | Which Deployers work on which projects (Admin-managed) | 0013 |
| `worker_past_jobs` | Work done before KREW | 0014 |
| `account_invites` | Email invites: role, sha256 of the link token, expiry, accept/cancel state | 0015 |
| `private.certification_alerts` | Which expiry alerts were already sent (30/7/0 days) so the daily job doesn't repeat them | 0017 |
| `password_reset_tokens`, `password_reset_requests` | Hashed forgot-password links and per-network request log for rate limits | 0019 |
| `worker_days` | Week plan: one status per worker per day (`free`, `busy`, `leave`) | 0020 |
| `apply_links` | Public apply links: random token, label, optional project, on/off | 0022 |

## Views

All views are `security_invoker`, so the caller's RLS applies.

| View | Used for |
| --- | --- |
| `worker_directory` | Workers with skills, search columns, `needs_confirmation`, `active_assignment` and filter columns. Rebuilt in 0002, 0003, 0010 and 0023 (skills carry their years) |
| `project_staffing` | Needed vs filled per requirement (Completed counts as filled since 0021) |
| `assignment_list` | Assignments joined with worker/project/skill names |
| `my_notifications` | The caller's own notifications |
| `skill_dictionary` | Skills with aliases and usage |
| `worker_rehire` | Latest "would you hire them again" answers per worker |

## Integrity rules enforced in the database

- **One active assignment per worker:** partial unique index on `assignments.worker_id` for Proposed/Confirmed/Deployed, plus row locks in `create_assignment`.
- **One worker per approved application:** unique `workers.source_application_id`; `approve_application` is idempotent.
- **Legal transitions only:** `transition_assignment`. A transaction-local flag (`private.enter_workflow`) lets only the workflow functions change decisions and assignments; direct writes are refused even for Admins.
- **No hard deletes of history:** workers and projects are archived; foreign keys use `on delete restrict`.
- **Append-only audit:** `events` and `contact_attempts` can't be updated or deleted, and the actor comes from `auth.uid()`.
- **Last active Admin is protected:** `set_user_role` / `set_user_active` take an advisory lock. Admins can't demote or suspend themselves.
- **Suspended accounts lose access at once:** policies call `private.is_active()`. Since 0016, sessions older than `profiles.sessions_revoked_at` are refused (`private.session_current`).
- **Optimistic concurrency:** `save_worker` takes the expected `updated_at` and raises `PT409` when someone else saved first.

## Scheduled job

`pg_cron` job `krew-certification-alerts` runs `private.send_certification_alerts()` at `0 23 * * *` UTC (07:00 Manila). Added in migration 0017.

## Migrations

Applied to the cloud testing project: **0001–0022** (checked with `supabase migration list --linked` on 2026-11-26). Migrations are immutable once applied; fix a mistake with a new migration. See [deployment.md](./deployment.md#database-migrations).

| # | File | What it does |
| --- | --- | --- |
| 0001 | `0001_foundation.sql` | Profiles, roles, private auth helpers, skills, workers, skills/areas, events, `worker_directory`, `save_worker`, archive/restore, duplicates, `my_access` |
| 0002 | `0002_matching_availability_parser.sql` | `app_settings`, freshness, `worker_intake_sources`, `match_workers`, `confirm_worker_availability` |
| 0003 | `0003_operations.sql` | Applications, projects, requirements, assignments, shortlists, contact log, workflow functions and views |
| 0004 | `0004_supporting_features.sql` | Notifications, user role/access functions, `report_summary`, `export_workers` |
| 0005 | `0005_account_event_privacy.sql` | Account events readable by Admins only |
| 0006 | `0006_service_role_grants.sql` | Table grants for the service role (the cloud doesn't give them by default) |
| 0007 | `0007_skill_dictionary.sql` | Case-insensitive unique skill names, `skill_dictionary`, skill audit |
| 0008 | `0008_stale_edit_error_code.sql` | Stale edit raises `PT409` instead of `40001` |
| 0009 | `0009_password_reset_event.sql` | `record_password_reset` and its notification |
| 0010 | `0010_worker_profile_fields.sql` | Rate, tools, languages, certifications, emergency contact, directory filters |
| 0011 | `0011_live_notifications.sql` | Notifications in the realtime publication |
| 0012 | `0012_project_roles_enum.sql` | `owner` and `deployer` role values |
| 0013 | `0013_project_owners_deployers.sql` | Project owner/Deployer rights, `project_deployers`, `can_contribute`, `project_team` |
| 0014 | `0014_worker_photos_past_jobs.sql` | Photo bucket and policies, `set_worker_photo`, `worker_past_jobs` |
| 0015 | `0015_email_invites.sql` | `account_invites`, `contact_email`, `finish_invite` |
| 0016 | `0016_end_sessions_on_password_set.sql` | `sessions_revoked_at`, `session_current`, `end_user_sessions` |
| 0017 | `0017_certification_alerts.sql` | `expiring_certifications`, daily alert job |
| 0018 | `0018_rehire_notes.sql` | `review_assignment`, `worker_rehire` |
| 0019 | `0019_password_reset_email.sql` | Forgot-password tokens and rate limits, `set_contact_email` |
| 0020 | `0020_worker_week_plan.sql` | `worker_days`, `set_worker_day`, `copy_worker_week` |
| 0021 | `0021_direct_deploy.sql` | `create_assignment` can deploy directly; filled requests stay closed |
| 0022 | `0022_apply_links.sql` | `apply_links`, public `apply_link_info` / `submit_application` with limits |
| 0023 | `0023_skill_years.sql` | Years for each skill: `worker_skills.years`, `applications.skill_years`; `save_worker`, `approve_application`, `submit_application` and `worker_directory` carry them |

`npm run check:docs` fails if a migration file is missing from this table.

## Adding a migration

1. Create `supabase/migrations/NNNN_short_name.sql` with the next unused number.
2. Put the schema, RLS policies, grants and functions for the change together. Privileged (`security definer`) functions check the caller's role, set `search_path`, validate input and grant execute only to the roles that need it.
3. `npm run db:reset` locally, then add or extend a test in `tests/db/`.
4. Add the migration to the table above, and update [api.md](./api.md) if it adds or changes a callable function.
5. Apply it to the cloud only with the project owner's okay ([deployment.md](./deployment.md#database-migrations)).
