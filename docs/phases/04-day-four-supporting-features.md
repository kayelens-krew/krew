# Day 4 — Reports, notifications, access management and UX completion

Target gate: v0.4.0. Depends on: verified Days 1–3 and audit events from Day 3.

## Deliverable

All remaining briefing modules are connected to real stored data, and shared UX behavior is complete. This day completes features so Day 5 can focus on acceptance and deployment.

## Tasks in order

1. Review the requirement list and progress; resolve integration issues from Day 3 before adding polish.
2. Build home totals, available workers, staffing gaps, pending applications and recent activity. Lead with Find workers. Keep role-based actions consistent.
3. Build factual reports for skills, availability, application pipeline, staffing and deployment/dismissal history. Use bounded authorized queries; do not fabricate historical chart values. Simple clear tables are acceptable where they communicate the required report fully.
4. Build Admin CSV export and A4 worker-profile printing. Escape formula-like CSV cells; respect record permissions. Print hides navigation, controls and dialogs.
5. Implement notification recipients/read state from important events. Reuse transaction-generated events; do not rely solely on a browser callback that might fail after a save. Add bell count, unread styles, popover and Mark all read, with per-user ownership checks.
6. Implement Admin user list/role/access controls and safe final-active-Admin protection, including concurrent updates. Controlled Supabase account provisioning is acceptable; do not implement unsafe browser admin-key operations to meet the deadline. Verify free password reset/email capability before enabling those flows; document restrictions honestly.
7. Add own-profile editing and Admin View as. Preview changes visible actions but not actual identity/permissions; audit remains attributed to the real user. Add the blue preview banner and Return.
8. Finish contextual Help with numbered role workflows, updated timestamp, quiet refresh throttling, preserved-data refresh errors, inline feedback and draft guards across all editors.
9. Audit KOVA styles and responsive behavior: blue title dots, aligned controls, mobile table cards, readable forms, visible focus, no covered content and non-sticky dialog actions.

## Acceptance gate

- Report numbers reconcile with fictional fixture records and lifecycle changes.
- Unauthorized users cannot export or administer roles/access through direct calls.
- Last active Admin cannot be removed, including concurrent attempts.
- Users can mark only their own notifications read; unread counts persist correctly.
- Role preview does not impersonate another account or grant database authority.
- Refresh failures retain existing data and show inline errors; throttling works.
- CSV is usable and formula-safe; A4 print hides app controls.
- All agreed modules are present, with no dead buttons or mock-only results presented as real.
- Phone and keyboard paths work for primary tasks.

## Handoff

Produce a requirement-to-screen/test checklist for Day 5. Document any missing workflow as a blocker, not a cosmetic issue. Update progress/changelog and tag v0.4.0 only after acceptance and authorized tagging.

## Prompt to paste into the coding assistant

> Implement Day 4 using docs/phases/04-day-four-supporting-features.md. Read progress and the project specs, preserve existing operational workflows, and complete factual reports, notifications, Admin access management, View as, exports/printing, Help and shared UX states. Use real authorized data and free services only. Keep Contributor worker-only and account admin secrets out of the frontend. Prefer simple complete reports to elaborate charts. Verify the acceptance criteria and produce a requirement-to-screen/test checklist for Day 5. Update docs/progress.md and CHANGELOG.md with observed results and blockers.
