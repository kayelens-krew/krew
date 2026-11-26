# Five-day implementation plan

Project: KREW — Kayelen’s Records & Employee Workspace (originally “Kayelen’s Construction Workforce System”).
Target: complete agreed scope as a testing build in five working days.
Planning date: 2026-10-05, Asia/Manila. Day labels are relative; no start date is assumed.

## How to use this package

Put architecture.md, design.md, prd.md, memory.md and rules.md in the repository’s `/docs` directory. Put these phase files in `/docs/phases`. In the coding assistant, open the repository and give it the prompt at the end of the current phase file. Work in one repository across all days. Each phase depends on the previous phase’s verified result. Do not ask the assistant to independently rebuild the app every day.

Each prompt instructs the assistant to inspect the existing repository, report actual state and implement the phase. It must not assume earlier work exists simply because a plan says so. Record completed work and blockers in `/docs/progress.md`. Keep secrets out of prompts and committed files.

## Scope and feasibility

Five days is an aggressive target for the full attached briefing plus matching and parsing. Aim for a usable, integrated testing release; this schedule is not a guarantee of production readiness. Use the supplied KOVA components consistently and choose the smallest complete implementation of each required workflow. No new features beyond the agreed scope. Reserve Day 5 for integration and fixes, not routine feature development.

| Day | Phase | Outcome | Version gate |
| --- | --- | --- | --- |
| 1 | Foundation and worker directory | Auth, RLS, three roles, persistent worker CRUD and shell | v0.1.0 |
| 2 | Matching, availability and parser | Search by skill/location, freshness, reviewed parser drafts | v0.2.0 |
| 3 | Applications, projects and assignments | Complete recruitment-to-deployment workflow, shortlist/contact history | v0.3.0 |
| 4 | Reports, notifications and administration | Remaining briefing modules and UX integrations | v0.4.0 |
| 5 | Acceptance, fixes and testing deployment | Full-scope validation, Vercel test release and handoff | v1.0.0 only if all gates pass |

Version labels are completion gates, not automatic daily tags. Never mark a phase complete or create its release tag because the day ended. v1.0.0 does not authorize commercial production.

## Before Day 1

The user needs access to a GitHub repository, a free Supabase project and a Vercel account suitable for the planned testing deployment. Verify current provider terms, free limits and authentication restrictions. Configure public project URL/publishable key via environment variables. Keep service-role keys and account credentials out of browser code, chat and git. Have an authorized way to run SQL migrations. Prepare three fictional test accounts, or a controlled way to create them. Public self-registration is not required.

No existing application code is supplied in this document package. The attached workforce-system-briefing.md describes behavior, not a connected codebase. Use real source if the user supplies it; otherwise create the specified React/TypeScript/Vite implementation.

## Daily working pattern

1. Inspect code, git state, migrations, current progress and phase prerequisites.
2. State a short implementation plan and blockers that actually prevent work.
3. Deliver end-to-end workflows; connect UI to Supabase rather than stopping at mock screens.
4. Run meaningful phase checks and fix failures.
5. Update related docs and CHANGELOG.md; record commands/results, migration status and remaining issues.
6. Commit reviewed work when authorized. Tag only after the phase gate passes. Continue with the next phase using the same repository.

Suggested daily effort split: approximately 60% implementation, 25% integration/testing and 15% fixes/handoff. If work slips, report incomplete requirements and carry them forward explicitly. Do not silently weaken RLS, concurrency guarantees, contributor restrictions or persistence to meet the deadline.

## Deadline priorities

Keep all agreed modules but simplify their presentation: factual summary tables can precede elaborate charts; a rule-based parser can support common patterns with manual correction; account provisioning can remain a controlled dashboard procedure with in-app role/suspension controls. No OCR, paid AI, exact-distance maps, messaging integration, payroll, attendance or extra scheduling features.

If the full scope is not verified by Day 5, deliver a clearly labelled v0.x testing build and an explicit remaining-work list. Do not claim v1.0.0 readiness. Protect a final recovery window for permissions, duplicate reservations, failed migrations and broken sign-in.

## Required handoff at the end of every phase

- Completed requirements and files changed.
- Commands/tests run and observed results; label anything untested.
- Applied migration filenames and target environment (no secrets).
- Known issues and exact next actions.
- Current source commit, tag if earned and deployment URL if actually deployed.
- Updated `/docs/progress.md`, relevant planning documents and CHANGELOG.md.
