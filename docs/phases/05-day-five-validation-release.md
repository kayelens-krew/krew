# Day 5 — Acceptance, fixes, Vercel testing deployment and handoff

Target gate: v1.0.0 only if the complete scope passes. Depends on: Days 1–4, actual cloud access and authorization for testing deployment.

## Deliverable

A verified testing build, reproducible setup instructions and an honest handoff. No commercial-production readiness claim. If gates fail, retain a v0.x version with documented blockers.

## Tasks in order

1. Inspect current source, progress, requirements checklist, migrations and known failures. Freeze new scope. Prioritize security, persistence, integrity, sign-in and broken main workflows.
2. Run build/lint/type checks and targeted security/workflow tests. Test actual authenticated roles, anonymous and suspended accounts. Do not use a privileged client to claim RLS passes.
3. Run an end-to-end fictional scenario: add/parse candidate → review/approve application → find worker by skill/location/date → shortlist/contact → propose → confirm → deploy → complete; verify availability, audit, notification and report updates.
4. Repeat critical negative/concurrency checks: duplicate approval; simultaneous reservation; illegal transition; Contributor non-worker mutation; Viewer mutation; self-promotion; last-Admin changes; cross-user notification update; explicit unavailable override after completion.
5. Check stale/unknown availability, no matches, malformed parser input, duplicate candidates, session expiry, failed refresh and draft navigation. Ensure data persists after reload and re-login.
6. Check representative desktop/phone layouts, keyboard flows, focus, dialogs, fixed form action bars, CSV output and A4 printing.
7. Verify current Vercel testing eligibility and Supabase free-plan constraints, actual authentication delivery restrictions and usage settings. Do not enable billing or purchase anything. If free hosting is incompatible, report the blocker and deliver the verified local build without silently switching providers or claiming deployment.
8. Apply only reviewed pending migrations to the intended testing database. Record migration state; protect any existing data. Configure Vercel public environment variables, SPA fallback and Supabase auth redirect/origin settings. Never expose a service-role key.
9. When deployment is authorized and feasible, deploy the exact reviewed commit to Vercel and verify the resulting URL: sign-in, direct-route refresh, role behavior, reads/writes and absence of secret exposure. Deployment success alone is not application acceptance.
10. Complete README setup instructions, environment-variable names (no secrets), account provisioning steps, migrations, commands, known limitations, manual backup procedure and release recovery notes. Update CHANGELOG.md and project docs.

## Release gate

All PRD acceptance requirements are either verified passing or explicitly unresolved. Unresolved critical security, integrity, persistence or main-workflow failures block v1.0.0. Required features that are missing also block full-scope acceptance. Tests unavailable because of environment restrictions count as unverified, not passed.

For a passing release, record exact commit, immutable v1.0.0 tag when authorized, applied migrations, test results and verified testing URL. Tagging v1.0.0 does not approve production use. If not passing, provide the working v0.x build, prioritized remaining work and the specific evidence needed to finish.

## Handoff checklist

- Source repository/commit and release tag if earned.
- Verified testing URL if deployed, otherwise exact local run instructions and blocker.
- All five design/requirements documents and phase progress updated.
- Setup/migration/account instructions without credentials.
- Requirement-to-test results and known limitations.
- Current free-tier dependencies and deployment verification date.
- Compatibility/recovery notes and backup instructions.
- No real worker data or secrets in repository, generated downloads or logs.

## Prompt to paste into the coding assistant

> Execute Day 5 using docs/phases/05-day-five-validation-release.md. Freeze new features, inspect all progress and run acceptance against the actual app and database. Fix security, data-integrity and main-workflow failures first. Verify direct role restrictions, concurrent assignments, duplicate approvals, full lifecycle, mobile/keyboard UX, export and printing. Use only free services. If authorized and provider terms permit the testing use, deploy the reviewed commit to Vercel and verify the live flows. Otherwise report the exact deployment blocker. Update setup instructions, docs/progress.md, CHANGELOG.md and release evidence. Never label an unverified or incomplete build v1.0.0, and do not claim commercial-production readiness.
