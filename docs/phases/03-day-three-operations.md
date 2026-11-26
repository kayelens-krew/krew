# Day 3 — Applications, projects, assignments and contact workflow

Target gate: v0.3.0. Depends on: verified Days 1–2.

## Deliverable

A complete application-to-deployment flow with database-protected approvals/reservations. Contributor remains limited to worker writes. Admin operates applications, projects, shortlists, contact history and assignments.

## Tasks in order

1. Read progress and inspect schema, RLS and parser/search integration. Add new immutable migration files rather than changing applied migrations.
2. Create applications, projects, staffing requirements, assignments, shortlists/items and contact attempts. Establish database-generated audit event infrastructure now so Day 4 can display the history.
3. Implement application New/Under review/Approved/Rejected workflow and Admin parser intake using Day 2 extraction. Approval must lock/recheck the application, create one linked worker, copy reviewed data, record the decision/event and commit atomically. Enforce a unique source application link. Rejection retains history.
4. Implement projects/site details, required role/skill headcounts and staffing summaries. Clearly distinguish proposed/confirmed reservations from deployed workers. Archive instead of cascading deletion.
5. Implement active-assignment uniqueness on worker_id for Proposed/Confirmed/Deployed. Create/transition assignments through transactional functions with caller/role/state checks and row locking. Required skills, status and date eligibility are rechecked at save.
6. Enforce Proposed → Confirmed → Deployed → Completed, with cancellation from active stages. Dismissal is cancellation with a reason. Release reservation on terminal states while preserving explicit unavailability/inactivity. Retain history.
7. Connect reservation state to worker directory, profile, matching and assignment picker. Disable conflicting choices and handle races with a clear retry message. One active assignment per worker is the rule even when proposed dates do not overlap.
8. Add Admin shortlist persistence and manual contact outcomes. Shortlisting does not reserve workers. No automatic calls/messages. Associate outcomes with worker and relevant requirement/project.
9. Add workflow forms/checklists, valid actions only, protected drafts, inline notices and responsive detail screens.

## Acceptance gate

- Approving the same application twice creates exactly one worker.
- Rejected applications never create workers.
- Simultaneous reservation attempts for one worker yield exactly one active assignment.
- Invalid transitions and non-Admin operational writes fail at database level.
- Assignment completion/cancellation releases reservation; archived/inactive/unavailable workers do not become assignable accidentally.
- Active workers disappear from eligible matching/assignment lists, including after a concurrent change.
- Project archive preserves assignment and event history.
- Contributor cannot bypass assignment-owned fields by updating the worker directly.
- Shortlist/contact data persists and does not alter reservation by itself.
- Failed critical operations roll back all related changes.

Use meaningful concurrent requests and direct API permission checks, not only sequential UI clicks. If concurrency or authorization is broken, fix it before reports work.

## Handoff

Record function contracts, migrations, status transition tests and concurrent-request results. Leave event data usable by Day 4 notifications/reports. Update progress/changelog and relevant docs. Tag v0.3.0 only after the gate passes and tagging is authorized.

## Prompt to paste into the coding assistant

> Implement Day 3 using docs/phases/03-day-three-operations.md. Inspect existing schema and progress, then connect the full applications/projects/assignments workflow to Supabase. Admin controls all these writes; Contributor remains worker-only. Use transactional database functions, unique constraints and RLS to make approval and reservation concurrency-safe. Integrate active reservations into Day 2 matching. Add shortlists and manual contact outcomes without automatic messaging. Run the phase’s direct API and concurrent-operation checks, fix critical failures and record evidence in docs/progress.md and CHANGELOG.md. Preserve historical data and never edit already-applied migrations.
