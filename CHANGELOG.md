# Changelog

All notable changes are recorded here. Versions follow the milestones in `docs/prd.md`.

## Unreleased

### Added
- **Years for each skill.** Every skill a worker has can carry its own years. On Add/Edit worker and on applications, each skill is a row with a Years box (the first row is the main skill). The public apply form asks "Ilang taon?" for each skill, and the longest one also fills in overall experience. Approving an application copies the years to the worker, and skills show them, e.g. "Mason · 5 yrs". Migration `0023`.
- **Apply links.** Staff make a link (Applications → Apply links, or on a project's page for its Deployers), copy it and post it on Facebook or in a group chat. Workers open it on their phone, no account needed, and fill in a short form in Filipino and English: name, mobile number, where they live, skills (the project's still-needed skills come first), experience and start date. Each one arrives under Applications as New, says which link it came through, and Admins are notified. Links can be turned off. Limits: one application per mobile number a day (+63 and 09 count as the same), 300 a day per link, and a hidden field against bots. Migration `0022`.
- **Forgot password by email**, as in KOVA. Sign in has a **Forgot your password?** link: enter a username or email and KREW emails a one-time link that works for 1 hour. Choosing a new password signs you out everywhere. Admins can add or change the email on any account (User access → Add email), for accounts made before invites. Migration `0019`; new `account-email` Edge Function.
- **Import workers from a spreadsheet** (Workers → Import): a CSV file or cells pasted from Excel or Google Sheets, with English or Filipino headers; KREW's own export imports back. Each row is checked first (missing name or skill, unknown skills, likely duplicates already in KREW or in the file) before anything is added. Up to 500 rows.
- **Certification expiry alerts.** Home shows certifications expiring in the next 30 days (or expired in the last 30) to people who keep worker records, and a daily job (07:00 Manila) notifies them at 30 days left, 7 days left and on expiry. Migration `0017` (pg_cron).
- **Rehire notes.** Marking a job completed or dismissing a worker asks "Would you hire them again?" (yes/no and an optional note). It shows in the worker's work history, where the Admin or the project's Deployer can change it, and next to their name in Find workers. Migration `0018`.
- A daily GitHub Actions job keeps the free Supabase project from pausing when nobody uses KREW for a week.
- **Worker requests for Deployers.** A Deployer's Home opens with every open request on their projects: the skill, how many are still needed out of how many asked for, the site, when it was asked, and a **Find workers** button that opens the search already filled in. A **Workers requested** tile totals them. Project owners see the same list for their own requests.
- `npm run seed:users` also creates `owner` and `deployer` logins and a demo project with open requests.

### Changed
- **Deploys work like KOVA's.** Netlify builds `master`, so merging a pull request is the deploy, from any computer with a browser; the `release` branch is retired. A push that changes only docs, Markdown or `.github/` skips the build (`ignore` in `netlify.toml`), so it costs no 15-credit deploy. No migration.
- **Settings looks and works like KOVA's.** User access and Skills each have a column of lists on the left, with a count on each (All accounts, each role, Can edit workers, No access, Pending invites; All skills, No parser words, Turned off), and the open list on the right with its own search and status filter. **Search every list** finds a person, invite or skill in any list. Pending invites moves from its own panel into the lists, and a banner flags expired invites. **Add skill** is now a button that opens a short form. On a phone the lists come first and a list opens on its own. No migration.
- **Hosting moves to Netlify** (Free plan, on KREW's own account, https://kc-krew.netlify.app), replacing Vercel Hobby, which is for non-commercial use only. `netlify.toml` replaces `vercel.json`: same SPA fallback and security headers, plus long caching for built files. Netlify deploys the `release` branch of the company's GitHub copy, so merges into `master` cost nothing; moving `release` up to `master` deploys (15 of 300 monthly credits), batched. Every build runs `scripts/check-bundle.mjs`, which fails a bundle that points at the local stack or holds a secret key. `npm run deploy` is a fallback deploy from a PC. The cloud Auth URLs in `supabase/config.toml` and the `APP_URL` secret change to the new address; the old vercel.app addresses stay allowed until that site is deleted. No migration.
- **Forms in clear numbered parts.** Add/Edit worker, Add/Edit application (also after parsing a message) and Add/Edit project are split into numbered sections, filled top to bottom: personal details → where they live → skills and experience → availability → where they can work → pay, tools and languages → emergency contact → notes (workers); project → site → schedule → notes (projects). Each part has a short hint, and the full name / project name gets its own row.
- The phone menu button's icon is centred again.
- **Every province, city and town, from KLICO.** The province and city pickers, the message parser and spreadsheet import use KLICO's PSGC list (84 provinces, all cities and municipalities) instead of the short list of big cities. Names are matched loosely ("Angeles" finds Angeles City). A town found in several provinces (e.g. San Jose) is settled by the province, or flagged for a person to choose. The parser no longer reads the sender's own name as a town.
- **Deploy in one tap, no approval.** Find workers and shortlists now have a **Deploy** button: the worker goes straight to Deployed, skipping Proposed and Confirmed. Older proposed or confirmed assignments still move on as before. Migration `0021`.
- **A filled request stays closed.** Workers who finish the job (Completed) still count toward their staffing need, so the request no longer comes back as "short" afterwards; a cancelled or dismissed worker still reopens it. Once a request is filled, its notifications are marked read in everyone's bell. The staffing bar shows finished workers as **Done**.
- **Staffing needs read at a glance.** Each need shows the skill, filled/needed (e.g. 2/3), a bar with one block per worker (deployed, confirmed, proposed, still needed), icon counts per stage and a short/filled pill, with a colour key. On Projects & sites each line opens Find workers for a Deployer's need that's still short, or the project otherwise. Project cards show the site and dates with icons and one "workers needed" or "Fully staffed" pill.
- **Icons throughout Home and activity.** Each Home tile has an icon for what it counts, and activity lists show an icon per kind of change (new request, proposed, confirmed, deployed, completed, cancelled, project, worker).
- **KOVA-style logo.** The Kayelen's Construction logo beside a heavy, wide KREW wordmark with the full name below, on Sign in, Join, Forgot password, loading and the phone top bar (logo and KREW only on phones). The sidebar uses KOVA's white-lettered logo on the role colour. Home's welcome banner no longer repeats the date.
- Unit tests run again on Node 26 (vitest `vmThreads` pool), and two end-to-end tests use unique names so leftovers from earlier runs don't match twice.
- **Set password signs the person out everywhere.** Devices still signed in lose access at once (the database refuses older sessions) and return to Sign in with an explanation within a minute. Changing your own password signs out your other devices. Migration `0016`.

### Internal
- **Handover documentation.** New `docs/README.md` index, `database.md` (ERD, tables, migration index), `api.md` (RPC and Edge Functions), `deployment.md`, `testing.md`, `troubleshooting.md`, `known-issues.md`, `handover.md`, and a root `AGENTS.md` with documentation maintenance rules. The README is now the onboarding guide; its cloud, email and backup sections moved to `deployment.md`. No app behaviour changed.
- `npm run check:docs` checks links, migration and API coverage, Mermaid blocks and likely secrets. A GitHub Actions **Checks** workflow runs lint, typecheck, unit tests, build and the docs check on pull requests, and there's a PR template with a documentation checklist.
- `npm run reset:admin-password` sets a new password for an Admin who can't sign in, from a terminal signed in to Supabase. It shares its setup with `create:admin` (`scripts/cloud-admin.mjs`).
- **CI runs the database and browser tests**, as KOVA's does, on a throwaway local Supabase with the Edge Functions served (`scripts/ci-local-stack.sh`). The DB suite runs on every pull request; e2e runs on `master` and by hand. Docs-only changes skip CI, to save Actions minutes. No migration.
- Code cleanup: one shared `db()` in `src/lib/supabase.ts` instead of eight copies; unused photo-resize code and `src/lib/utils.ts` removed; `clsx` and `tailwind-merge` dependencies dropped.

## v0.7.0 — 2026-11-18

Refinement release on the way to `v1.0.0`, which still waits on the supervisor's live testing. Deployed from `master` after PR #14. Migration `0015` is applied to the cloud project, the `invites` and `join` Edge Functions are deployed, and `create-account` is removed.

### Added
- **Email invites, as in KOVA.** In User access, **Invite people** replaces Add account. Enter one or more email addresses and a role, and each person gets an email (sent from a Gmail account over SMTP) with a one-time link that works for 7 days. On **Join KREW** they choose their own name, username and password and are signed in with that role. **Waiting to join** lists unused invites with Resend and Cancel invite. Admins are notified when someone joins. Migration `0015`; new `invites` and `join` Edge Functions; needs the SMTP secrets in README → Email invites.
- **My projects** for Project owners and Deployers. Projects & sites opens on a "My projects" tab showing only the projects they own or deploy to, with "All current" one click away. Their Home shows "My projects" and "My projects short of workers" tiles, and a gaps panel limited to their projects.

### Changed
- Faster first load, especially on phones: screens other than Sign-in, Home and the menu load the first time they're opened, and libraries are cached separately, so after an update only changed screens are downloaded again. First visit is about 186 kB instead of 225 kB. If KREW is open during a deploy, opening a screen reloads once to pick up the new version.
- **Add account is gone.** Accounts are added only by email invite, and the `create-account` Edge Function is deleted. Set password stays.

### Fixed
- Home's "Projects short of workers" count and gaps list no longer stop at the 20 biggest gaps when counting projects.

## v0.6.0 — 2026-11-17

Refinement release on the way to `v1.0.0`, which still waits on the supervisor's live testing. Deployed from `master` after PR #10. Migrations `0010`–`0014` are applied to the cloud project `kayelens-workforce`, and the `create-account` Edge Function is redeployed with the new roles.

### Added
- **Worker photos.** Add, change or remove a worker's photo on their profile; it shows there and next to their name in Workers, Find workers and shortlists (their initial when there's none). Photos are shrunk before upload and kept private to signed-in users. Migration `0014`.
- **Past jobs.** Record sites or projects a worker did before KREW (company, location, role, dates, notes) on their profile. The KREW work history now also shows each assignment's site, dates and days on site.
- Two new roles. A **Project owner** requests workers for the projects an Admin gives them by adding or changing staffing needs. A **Deployer** finds, shortlists and assigns workers on the projects an Admin gives them (propose, confirm, deploy, complete, cancel). Both can see everything, like a Viewer. An Admin picks each project's owner and Deployers in its new Team panel. A request notifies that project's Deployers and the Admins right away. Migrations `0012` and `0013`.
- **Can also edit workers**: a checkbox in User access that lets a Project owner or Deployer add and update workers like a Contributor.
- The notification bell updates live: a new notification, or one read in another tab, shows within a moment without a refresh (Supabase Realtime, migration `0011`). Realtime applies the existing RLS, so each person only receives their own notifications.
- Workers have an expected daily rate, own tools/PPE, languages, certifications (with optional expiry dates) and an emergency contact. They show on the worker profile and are included in the CSV export.
- The worker directory has more filters: several skills at once (a worker must have all of them), sorting, an option to include preferred work areas, and a **More filters** section (experience, available by, assignment, max daily rate, certification, language, willing to travel, has contact details, own tools). Expired certifications don't count for the certification filter.

### Changed
- Every screen now uses the same look as the sidebar and Home: one blue, the Inter font, rounder panels with soft shadows, dotted status pills, clearer field borders and focus rings, and blurred dialog backdrops. Only the look changed: no features, wording or layouts.
- Renamed to **KREW — Kayelen’s Records & Employee Workspace**, with the same brand lockup and favicon as KOVA.
- Location fields everywhere ask for the province first; city suggestions are then limited to that province.
- The README has a manual backup procedure, and the docs use the KREW name.

### Fixed
- Right after signing in, a loading card shows instead of a brief "Couldn't load your account". An account with no profile now says it isn't set up in KREW and offers Sign out.

## v0.5.0 — 2026-10-06

Cloud testing release, tagged at the user's request (an extra milestone between `v0.4.0` and `v1.0.0`). Deployed to https://kc-workforce.vercel.app with Supabase project `kayelens-workforce` (migrations `0001`–`0009`, Edge Functions `create-account` and `set-password`). `v1.0.0` waits on the supervisor's live testing.

### Fixed
- Saving a worker someone else just changed now shows the conflict message straight away. PostgREST 14 retried the old error code (40001) until the request timed out; the stale-edit check now raises `PT409` (409 Conflict).
- Account-management events (new accounts, role and access changes) are visible only to Admins and the person concerned.
- Help steps show their numbers.
- Printed history and contact logs show exact dates instead of "3m ago".
- Home's User access count says "without access", since it includes suspended accounts.

### Changed
- The sidebar is grouped into sections: Overview, Workforce, Projects and Admin. The View as notice is a chip above them.
- Admin Home shows a Total workers tile instead of Accounts without access.
- Update availability has a name search, so a worker can be found even when many need a check.
- The app shell and Home match KOVA: a role-tinted left sidebar (a drawer on phones and tablets) with Help, the account and Sign out; a slim header with the date, Refresh and Notifications; and a Home welcome banner and stat tiles, followed directly by Recent activity and Staffing gaps (no Quick actions cards).
- Sign-in uses a username only, like KOVA. Email addresses are refused with an inline message, and accounts show by username in User access and Your profile.
- The sign-in page matches the KOVA sign-in: blue gradient background, the Kayelen's Construction logo, a Show password toggle, and "Forgot your password, or need an account? Ask an Admin."

### Added
- Admins set a new password for someone in **User access → Set password**, since username accounts have no email for reset links. The `set-password` Edge Function only acts for an active Admin and never on their own account; the change is recorded under the Admin's name and the person gets a notification.
- Admins add accounts from **User access → Add account** (username, name, role, starting password). A `create-account` Edge Function holds the secret key and only acts for an active Admin; the role and access are set through the Admin's own session, so the history shows who did it.
- Skills screen for Admins: add, rename, turn off or back on, and manage the words the message parser recognizes for each skill. Names are unique regardless of case, a word belongs to one skill, and every change is recorded in the history.
- `npm run create:admin` creates the first Admin on the cloud project with an internal address (`<username>@accounts.kayelens.internal`).

### Migrations
- `0009_password_reset_event.sql` — `record_password_reset` (Admin, not self, audited) and a notification for the person whose password was set. Applied locally and to the cloud testing project.
- `0008_stale_edit_error_code.sql` — `save_worker` raises `PT409` for a stale edit instead of `40001`. Applied locally and to the cloud testing project.
- `0007_skill_dictionary.sql` — case-insensitive unique skill names, `skill_dictionary` view (words and current worker count), audit triggers for skill and word changes. Applied locally and to the cloud testing project.
- `0006_service_role_grants.sql` — gives the service role read/write on app tables, which newer Supabase projects no longer grant by default. Browser roles are unchanged. Applied locally and to the cloud testing project.
- `0005_account_event_privacy.sql` — restricts `events` rows about user accounts. Applied locally and to the cloud testing project.

## v0.4.0 — 2026-10-06

Local testing milestone (no deployment). v0.1.0 (Day 1), v0.2.0 (Day 2) and v0.3.0 (Day 3) were tagged on their original commits at the same time; their changes are listed here together.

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
- Day 4: notifications from recorded changes, with a bell count, unread styling, deep links and Mark all read; each person's read state is their own.
- Day 4: Reports for workforce, skills, recruitment pipeline, staffing by project and deployment/dismissal history, from current records only; printable.
- Day 4: Admin CSV export of workers (formula-safe, opens correctly in Excel, logged).
- Day 4: User access for Admins: search, filters, role changes, give and suspend access. You can't change your own account, and the last active Admin is protected even against simultaneous changes.
- Day 4: Your profile (display name and password) and Admin View as, a role preview with a banner. It changes what the screens show, never identity or database rights.
- Day 4: Home recent activity and staffing gaps; Help covers the new features; unknown addresses show "Page not found".
- Tooling: ESLint, Vitest unit and database permission tests, Playwright browser tests, local Supabase config and fictional seed data.

### Fixed
- Closing a dialog returns keyboard focus to the button that opened it.
- The notifications popover fits on phone screens.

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
- `0004_supporting_features.sql` — `notifications` + event trigger, `my_notifications`, `mark_notifications_read`, `set_user_role`, `set_user_active`, new-account event, `report_summary`, `export_workers`. Applied locally only.
