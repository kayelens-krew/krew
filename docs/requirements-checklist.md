# Requirement-to-screen/test checklist

Handoff from Day 4 to Day 5. Each row maps a requirement in `prd.md` to the screen that delivers it and the test that verifies it. **Auto** means a passing automated test on the local stack (2026-10-06). **Manual** means a person checked it; the Day 4 manual review (2026-10-06) covered every Manual row below. Updated 2026-10-06 after the cloud setup.

Test files: `tests/db/day1-foundation`, `day2-matching`, `day3-operations`, `day4-supporting` (`.test.ts`); `tests/e2e/day1`–`day4` and `day4-ux` (`.spec.ts`); `tests/unit/*.test.ts`.

## Functional requirements

| Req | Requirement | Screen / route | Verified by | Status |
| --- | --- | --- | --- | --- |
| FR-01 | Manual add/edit, name + one skill required, duplicate warnings | `/workers/new`, `/workers/:id/edit` | db day1 "requires a name and at least one skill", "flags likely duplicates"; e2e day1 "Contributor adds a worker…" | Auto |
| FR-01 | Directory filters, pagination, profile, current assignment, work history | `/workers`, `/workers/:id` | e2e day1, day3 "Admin staffs a project" | Auto |
| FR-01 | Stale edit is not silently overwritten | Worker editor | db day1 "detects a stale edit" | Auto |
| FR-02 | Find workers leads Home; strict skills; matches vs needs confirmation; reasons; no distances or scores | `/`, `/workers/find` | db day2 "matching"; e2e day2 "Viewer finds welders near Capas", "no matches shows guidance" | Auto |
| FR-03 | Shortlist doesn't reserve; contact outcomes recorded, append-only | `/workers/find` (Admin), `/shortlists/:id` | db day3 "shortlists and contact outcomes"; e2e day3 "Admin shortlists…" | Auto |
| FR-04 | Taglish parser, flags, original text kept, message-date relative dates | `/workers/parse`, application parse | unit parser; db day2 "parser source retention"; e2e day2 "Contributor parses a Taglish message" | Auto |
| FR-05 | Applications: tabs, review, approve once, reject with reason | `/applications` | db day3 "applications" (incl. 5 simultaneous approvals); e2e day3 approve/reject | Auto |
| FR-06 | Projects, staffing needs, proposed/confirmed vs deployed, archive | `/projects`, `/projects/:id` | db day3 "staffing summary", "archiving is blocked while active"; e2e day3 | Auto |
| FR-07 | Assignment lifecycle, one active per worker, reasons, overrides kept | `/assignments`, project detail | db day3 "assignments and reservations"; e2e day3 staff/cancel | Auto |
| FR-08 | Home totals, available, gaps, pending applications, recent activity | `/` | e2e day1/day3 (counts, directory after Home) | Auto (counts); Manual, reviewed 2026-10-06 (panels) |
| FR-08 | Reports: workforce, skills, pipeline, staffing, deployment/dismissal history; factual only | `/reports` | db day4 "report numbers reconcile with fixture records"; e2e day4 "reports for everyone…" | Auto |
| FR-08 | Admin CSV export, formula-safe, logged | `/reports` (Admin) | unit csv; db day4 "only Admins export, and each export is logged"; e2e day4 CSV download | Auto |
| FR-08 | A4 worker-profile print hides shell/controls | `/workers/:id` → Print profile | e2e day4 "printing a worker profile…" (PDF saved to `test-screens/`) | Auto; Manual, reviewed 2026-10-06 (PDF) |
| FR-09 | Sign-in/out, safe redirect, pending-access screen | `/sign-in` | e2e day1 redirect tests; e2e day4 suspended user sees pending screen | Auto |
| FR-09 | Own profile: display name, password | `/profile` | db day1 "users edit their own display name only"; e2e day4 "own profile" | Auto |
| FR-09 | Username-only sign-in; Admin invites people by email and sets new passwords in the site | `/sign-in`, `/join`, `/settings/access` → Invite people / Set password | unit accounts, unit invites; db invites (3 tests: real email, join, link used once, resend/cancel, Admin-only, weak input); db accounts (2 Set password tests: Admin-only, not own account, weak passwords, audit + notification); e2e accounts (invite → join → Set password); e2e day1 email refused | Auto |
| FR-09 | Admin access management; not self; last active Admin protected incl. concurrent | `/settings/access` | db day4 "access management" (concurrent last-Admin test); e2e day4 "User access" | Auto |
| Roles matrix | Admin manages the skill dictionary (add, rename, turn off/on, parser words); case-insensitive names; one skill per word; audited | `/settings/skills` | db skills "skill dictionary" (4 tests); e2e skills (2 tests) | Auto. Missed in the Day 4 checklist; added 2026-10-06 |
| FR-09 | View as changes UI only; audit stays with real Admin | `/profile` → View as; blue banner + Return | e2e day4 "View as…"; database rights unchanged because the role is never sent to the server | Auto (UI); by design (DB) |
| FR-10 | Notifications from transaction events; per-user read state; bell, popover, Mark all read | Top bar bell | db day4 "notifications"; e2e day4 "notifications…" | Auto |
| FR-10 | Bell updates live; each person receives only their own notifications | Top bar bell | db live-notifications "pushes a new notification to its recipient only" | Auto |
| FR-10 | Inline notices, last updated time, loading/empty states, retry | All screens | e2e day4 "a failed refresh keeps the data on screen" | Auto (directory); Manual, reviewed 2026-10-06 (other screens) |
| FR-10 | Help explains each role's workflow | Sidebar → Help | — | Manual, reviewed 2026-10-06 (all three roles) |

## Acceptance criteria (prd.md)

| Scenario | Verified by | Status |
| --- | --- | --- |
| Contributor saves a worker and reloads | e2e day1; db day1 | Auto |
| Contributor calls application/project/assignment write API directly | db day3 "role boundaries" | Auto |
| Viewer or suspended user attempts a write; suspended can't read | db day1, db day4 "suspending through the app…" | Auto |
| Search for welder in a city | e2e day2 | Auto |
| Availability unknown/stale → Needs confirmation | unit day1; db day2 | Auto |
| Two Admins reserve the same worker | db day3 (4 simultaneous proposals) | Auto |
| Approval clicked twice or retried | db day3 (5 simultaneous approvals) | Auto |
| Parser receives incomplete Taglish text | unit parser; e2e day2 | Auto |
| Parser receives "next Monday" | unit parser | Auto |
| Assignment cancelled keeps history and manual unavailability | db day3; e2e day3 cancel | Auto |
| Refresh fails | e2e day4 (directory) | Auto (one screen) |
| Draft navigation or tab close | e2e day1 (in-app navigation); e2e day4-ux "closing or reloading the tab…" | Auto |
| Table below 700 px renders as cards | e2e day1 phone layout; e2e day4 reports at 375 px; e2e day4-ux "phone layout of Day 4 screens" | Auto |
| Keyboard-only primary tasks with visible focus | e2e day4-ux "keyboard only" (Find workers → Shortlist → Record contact; Add worker) | Auto |
| Refresh throttling | e2e day4-ux "tab-return refresh is throttled…" | Auto |
| Official profile printed on A4 | e2e day4 | Auto |

## Manual review (2026-10-06)

Reviewed from screenshots and the generated A4 PDF:

- **Help** for Admin, Contributor and Viewer reads correctly. The step numbers were hidden by the CSS reset; now shown.
- **Home** panels are fine. The access count said "waiting for access" but included suspended accounts; it now says "without access".
- **A4 PDF** is clean, with no app shell. Printed history showed "3m ago"; paper now shows exact dates and times (covered by the print e2e test).
- **Privacy bug:** Viewers and Contributors could read account events (new accounts, role and access changes) in the activity feed. Migration `0005_account_event_privacy.sql` limits them to Admins and the person concerned (db day4 "account events are Admin-only…").

Nothing is left to check by hand on the local build. The cloud deployment still needs its own live checks (Day 5 task 9).

## Bugs found and fixed while closing Day 4

- Closing any dialog dropped keyboard focus on the page body, because dialogs are opened from state and not from a Radix trigger. The shared `InfoDialog`/`ConfirmDialog` now return focus to the control that opened them.
- On phones (≤ 480 px) the notifications popover ran 93 px off the left edge. It is now anchored to the viewport.

## Blockers and restrictions (not cosmetic)

- **Email for invites only.** Sign-in stays username-only (`<username>@accounts.kayelens.internal`). Since migration `0015` an Admin invites people by email (Invite people; `invites` and `join` Edge Functions, Gmail SMTP). Forgotten passwords: an emailed one-time link (migration `0019`, `account-email` Edge Function) for accounts with an email, or an Admin's Set password. An Admin sets new passwords in User access. Server-side work runs in the `invites`, `join` and `set-password` Edge Functions, which hold the secret key; `invites` and `set-password` only act for an active Admin. The browser never holds an admin key.
- **Setting a new password signs the person out everywhere** (migration `0016`). Their refresh tokens are deleted and the database refuses access tokens issued before the reset, so open devices lose access at once. The browser returns them to Sign in within a minute (or on returning to the tab). Changing your own password signs out your other devices; their current access token can still read for up to an hour.
- **Cloud testing environment is live** (Supabase `kayelens-workforce`, Vercel https://kc-workforce.vercel.app, Vercel Hobby by the user's choice). Signed-in flows on the live site still need the supervisor's check before `v1.0.0`.
- **Live notifications depend on Supabase Realtime** (migration `0011`, 2026-11-16). A new or read notification reaches the bell within a moment. If Realtime is unavailable, the bell still updates when a screen loads, on Refresh, on returning to the tab and when the bell is opened.
- **The free Supabase project pauses when idle.** After about a week without activity the database stops until someone clicks **Restore project** in the dashboard. The `Keep database awake` GitHub Actions workflow (`.github/workflows/keep-alive.yml`) calls KREW once a day to prevent this. If it fails, GitHub emails the repository owner.
- **A failed refresh takes about 7 s to show.** The Supabase client retries failed reads three times (1 s, 2 s, 4 s) before the inline error appears.
- **Legacy API keys stay enabled** by the user's choice (accepted risk; see progress.md).
