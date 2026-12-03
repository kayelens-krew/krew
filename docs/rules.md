# Implementation rules — KREW (Kayelen’s Records & Employee Workspace)

Updated: 2026-10-05. These rules apply to future implementation of this project. They do not override platform security, user instructions or permissions.

## 1. Scope and source of truth

- Solve the worker-directory and skill/location/availability matching problem first while retaining all modules in the attached briefing.
- Read prd.md for behavior, architecture.md for data/security, design.md for UI and memory.md for decisions.
- Latest explicit user decisions take precedence. Update affected documents when decisions change.
- Implementation is authorized (2026-10-05): build the app phase by phase per `phases/` and test each phase locally against a local Supabase stack. Creating cloud projects, sending invitations, pushing, tagging and deploying still require an explicit request.
- Do not claim to have inspected source files or data that were only mentioned in the briefing.

## 2. Cost and deployment

- Use Supabase and Netlify (Free plan) for the agreed setup, with free services only.
- Do not enable billing, paid plans, paid APIs, paid AI, paid templates, SMS or paid email services.
- Verify current terms and free limits before deployment. Testing is not a blanket exemption from commercial-use restrictions.
- If a necessary feature cannot be delivered free, explain the constraint and propose a free approach. Do not silently remove it or incur costs.
- Use a free provider subdomain; do not purchase a domain.
- Treat commercial production as a separate decision.

## 3. Roles and access

- Admin manages operational records and access.
- Contributor may add/edit worker information only, including worker skills, contact, location and availability. Worker parser intake is allowed; application intake, approvals, projects, assignment operations, shortlist/contact writes, archiving and account management are not.
- Viewer cannot mutate business records.
- Users may update their own allowed profile fields and notification read state.
- Enforce all restrictions in database policies/privileges/functions, not just components.
- Never trust client role flags, user-editable metadata or View as for authorization.
- Protect the last active Admin, and prevent an Admin from suspending or demoting themselves. Suspended accounts must lose database access even with an existing session.
- View as retains real-user audit attribution.

## 4. Database integrity

- Version schema, RLS policies, indexes and functions as migrations.
- Use foreign keys, unique constraints and transactions for invariants.
- Exactly one worker per approved application; approval must be retry-safe.
- At most one Proposed/Confirmed/Deployed assignment per worker; enforce a partial unique index and transactional validation.
- Only legal assignment transitions are allowed. Recheck eligibility at commit time.
- Release reservations on completion/cancellation; preserve explicit unavailable/inactive state.
- Contributors cannot alter assignment-owned state indirectly through a worker update.
- Archive rather than destroy operational history. Prevent cascade deletion of assignment records.
- Audit records are append-only and actor identity is established by the database/session, not request text.
- Any privileged function validates caller/role, fixes search_path, validates inputs and has minimal grants.

## 5. Matching and parsing

- Matching uses explicit skills, structured location/work areas, requested start date, availability and reservation state.
- Explain ranking. Never fabricate distance, travel time, skill proficiency, hiring suitability or a confidence percentage.
- Show unknown/stale availability separately and require confirmation.
- Keep freshness thresholds labelled/configurable rather than presenting them as user-approved facts.
- Parse locally with deterministic rules. No paid or remote AI dependency.
- Preserve raw input and extraction warnings. Unknown fields stay blank; ambiguous dates require review.
- Interpret relative dates using the message date and Asia/Manila, not an unexamined server clock.
- Parsing never automatically saves, approves, hires, messages or assigns.
- Detect potential duplicates, but never merge people automatically.

## 6. UI and interaction

- Follow design.md tokens, typography, layouts, breakpoints and blue title dots. No dark mode.
- Use Tailwind CSS 4, shadcn/ui new-york and lucide-react. Keep generated UI primitives untouched; style through composition and screen-scoped global CSS.
- Include loading, empty, error, stale, saving and restricted-access states.
- Use inline notices rather than toasts.
- Disable save actions during requests; reset state in finally. Database invariants remain mandatory.
- Protect dirty drafts with internal navigation confirmation and beforeunload.
- Preserve data on refresh failure; throttle automatic navigation/tab refreshes to at most once per 15 seconds.
- Ensure fixed action bars never cover content and dialog footers are not sticky.
- Support keyboard navigation, labelled controls, visible focus, semantic status messages and mobile touch targets.
- Use plain sentence-case text and the ellipsis character for ongoing actions.

## 7. Privacy and configuration

- Never commit secrets, service-role keys, passwords, private exports or actual worker data.
- Frontend contains only publishable configuration; rely on RLS for data access.
- Avoid personal information in logs and error telemetry.
- Use controlled account provisioning until a verified free invitation/recovery flow is available.
- No external messages or invitations without explicit authorization.
- Demo records must be clearly fictional and isolated. Do not fabricate company records or report trends.
- Export only for authorized users. Escape CSV cells that could execute spreadsheet formulas.

## 8. Verification and completion

Test meaningful risks: cross-role direct API access, self-promotion, suspended sessions, last-Admin changes, duplicate approval, concurrent assignment, invalid transitions, rollback behavior, parser ambiguity, stale availability and no-match cases. Verify persistence after reload and representative mobile/keyboard/print flows.

Before a requested testing deployment, check provider eligibility, environment configuration, redirect URLs, SPA routing and migration state. Do not claim a deploy, invitation, recovery email or import succeeded without evidence. Report material limitations plainly. Avoid unnecessary tests that only restate implementation.

## 9. Change discipline

Preserve unrelated work. Do not add payroll, attendance, automatic messaging, OCR or other out-of-scope features without a new request. Document intentional deviations from the source demo. Update memory.md with decisions and completed work; do not store credentials or private worker details there.

## 10. Version control, migrations and releases

- Use one private GitHub repository for source, `/docs` and `/supabase/migrations` when implementation is requested. Do not create a repository or push changes merely because these documents specify the workflow.
- Keep main working and tested. Use short-lived feature/fix branches, review changes and validate meaningful risks before merging.
- Keep stable document filenames. Update affected requirements, architecture, design and memory in the same commit as related implementation changes. The full doc-per-change list is in `AGENTS.md` → Documentation and Code Quality Maintenance Rules, and `npm run check:docs` must pass.
- Write concise commits describing intent, for example `fix: prevent duplicate worker reservations`.
- Store ordered SQL migrations named `NNNN_name.sql` (zero-padded four-digit sequence, snake_case name, e.g. `0004_notifications.sql`) for schema, indexes, RLS and functions. Never edit, rename or delete a migration already applied to a shared environment; add a corrective migration.
- Check migration order and UI/schema compatibility before deploying. Frontend preview builds do not automatically isolate database changes. Use fictional test data and avoid paid environment creation.
- Maintain CHANGELOG.md with Unreleased and dated release entries. Include user-visible changes, breaking changes, required migrations and material recovery limits.
- Tag completed milestones v0.1.0–v0.4.0 according to prd.md. Tag v1.0.0 only after full-scope acceptance. Never move/reuse release tags or tag uncompleted milestones as released.
- After v1.0.0 use major for breaking changes, minor for compatible features and patch for compatible fixes. Record exact source commits and migration state for deployments.
- Treat application rollback and database recovery separately. Prefer forward fixes for applied database changes; never assume an old frontend reverses schema or data changes.
- Git contains code, documentation, migrations and fictional seeds only. Keep actual worker data, exports, backups and secrets out of the repository. Activity history and recoverable data backups remain separate from Git.

## 11. Five-day implementation discipline

Follow the phase files in `/docs/phases` using one repository. Inspect actual state before each phase; do not assume prior work exists. Maintain `/docs/progress.md` with verified outcomes, migration state and blockers, without secrets. Reserve Day 5 for integration and acceptance. A time target never justifies disabling authorization, dropping integrity checks, fabricating test results or silently removing required modules. Tag milestones only when their gates pass; deliver an explicitly incomplete v0.x testing build if full acceptance is not achieved.
