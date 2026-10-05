# Changelog

All notable changes are recorded here. Versions follow the milestones in `docs/prd.md`.

## Unreleased

### Added
- Starter scaffold: Vite, React, TypeScript, Tailwind CSS 4, lucide-react, React Router and a Supabase client helper.
- KOVA design tokens and patterns in `src/styles/globals.css`, shell (topbar, page header, footer) and KOVA wrapper components.
- Role-preview home and component style guide (`/style-guide`), using no stored data.
- Day 1: sign-in and sign-out, access-pending screen for unapproved or suspended accounts, role-aware home with real counts, Help dialog.
- Day 1: worker directory with name/skill/province/city/status filters and pagination; add/edit worker with skills, primary skill, preferred work areas, availability confirmation, duplicate warnings, a missing-information checklist and unsaved-change protection; worker profile with history, printing, and Admin-only archive/restore with a required reason.
- Database-enforced roles (Admin, Contributor, Viewer) with row-level security, column-level grants and an append-only event log.
- Day 2: Find workers — strict required skills, start-date check, confirmed matches separated from workers needing an availability check, plain-language reasons, no distances or scores.
- Day 2: Parse a message — local English/Filipino/Taglish parser with side-by-side review, flagged fields and relative dates shown against the message date; the original message is kept with the worker.
- Day 2: Update availability screen and an Admin-adjustable freshness window (default 7 days).
- Day 3: Applications with status tabs, manual and parsed intake, review, approval (exactly one linked worker, retry-safe) and rejection with a reason.
- Day 3: Projects and sites with staffing needs, coverage summaries and archive/restore; assignments from proposal to completion with cancel and dismiss reasons; one active assignment per worker enforced by the database.
- Day 3: Shortlists from Find workers and manual contact outcomes; worker work history and contact log.
- Tooling: ESLint, Vitest unit and database permission tests, Playwright browser tests, local Supabase config and fictional seed data.

### Changed
- Upgraded react-router-dom 7, Vite 7 and Vitest 5 to clear security advisories.
- Opening a screen always loads its data; only automatic tab-return reloads are throttled to 15 seconds.

### Security
- The browser refuses to start with a secret or service-role key.
- Post-sign-in redirects only go to paths inside the app.
- Vercel security headers and `noindex` for the testing deployment.

### Migrations
- `0001_foundation.sql` — profiles, authorization helpers, skills and aliases, workers, worker skills, work areas, events, `save_worker`, `archive_worker`, `restore_worker`, `find_worker_duplicates`, `worker_directory` view. Applied locally only.
- Migration files renamed to `NNNN_name.sql`.
- `0003_operations.sql` — applications, projects, project requirements, assignments, shortlists, contact attempts, workflow functions, `project_staffing` and `assignment_list` views. Applied locally only.
- `0002_matching_availability_parser.sql` — `app_settings`, freshness helpers, `needs_confirmation` on `worker_directory`, `confirm_worker_availability`, `match_workers`, `worker_intake_sources`, `save_worker` with parser source. Applied locally only.
