# Project memory — KREW (Kayelen’s Records & Employee Workspace)

Updated: 2026-10-05 (Asia/Manila).
Purpose: preserve decisions and context for future work. This file is project documentation, not an instruction to bypass user approval or access controls.

## Current objective

Kayelen’s Construction has no reliable worker list. When a job becomes available, finding a suitable worker by skill and location is difficult. Build a searchable worker directory with trustworthy availability and matching, retaining the full operational scope in the supplied briefing.

## User-confirmed decisions

| Decision | Current state |
| --- | --- |
| Organization | Kayelen’s Construction |
| UI | Supplied KOVA design specification; light mode only |
| Cost | Everything must be free; do not use paid services |
| Database/auth | Supabase; user is more familiar with it |
| Hosting | Vercel, for testing |
| Roles | Admin highest; Contributor adds/edits workers only; Viewer read-only |
| Scope | Whatever is included in the attached workforce-system-briefing.md, plus informal parser and worker matching emphasis |
| Current deliverables | architecture.md, design.md, prd.md, memory.md, rules.md |
| Implementation status | Authorized 2026-10-05; building phase by phase with local Supabase testing. See `progress.md`. |

## Decision history

1. User supplied the KOVA design and initially requested Vercel/Supabase, a parser and three roles.
2. User requested a plan before creation.
3. User required an all-free implementation and no paid APIs.
4. Firebase Spark was explored as an alternative, with its constraints discussed.
5. User clarified the actual business problem: missing worker directory and difficulty matching skill/location/availability.
6. User chose Supabase instead of Firebase.
7. User requested five Markdown documents, then paused creation to resolve uncertainty.
8. User confirmed Vercel is for testing, Contributor is only for workers, and the full attached briefing defines scope.
9. These documents implement those clarifications. They do not authorize building or deploying the app.

## Source material and known limitations

The supplied file is workforce-system-briefing.md (local attachment upload/workforce-system-briefing.md). It describes a BuildCrew in-memory browser demo and disconnected optional Firebase/Node scaffold. Reloading resets the demo. Existing authentication/access controls in the demo are simulated. Only the briefing was supplied/read; the referenced source code, ZIP archives, credentials and live data were not inspected.

BuildCrew is the source project name, not a confirmed final public brand. Use Kayelen’s Construction as the organization. Final logo/short product label is undecided and not blocking the planning documents.

## Retained source workflows

Applications: New/Under review → Approved/Rejected; approval creates an available worker once. Workers carry contact, skills, experience and location. Projects have requirements/headcount. Assignments run Proposed → Confirmed → Deployed → Completed, with cancellation from active stages and dismissal recorded in history. Proposed/Confirmed/Deployed reserve the worker. Reports, notifications, activity, profiles and Admin access management remain in scope.

## Intentional changes from source demo

- Supabase persistence replaces in-memory state and the disconnected Firebase scaffold.
- Database authorization replaces simulated role controls.
- Contributors can modify workers only; broader earlier proposed permissions are superseded.
- Archive projects/workers rather than cascading deletion of assignment history.
- Reports use actual data; illustrative historical series are excluded.
- Inline feedback replaces demo toasts.
- Worker matching, preferred work areas, availability freshness, shortlists and contact outcomes support the clarified business goal.
- Completing an assignment preserves an explicit unavailable/inactive override instead of blindly marking Available.

## Proposed implementation defaults

These are design recommendations, not explicit user statements: React/TypeScript/Vite, browser-side deterministic parsing, seven-day availability freshness, name plus one skill required for initial worker intake, Admin-only exports, controlled dashboard account provisioning initially, and explicit location-based ranking without distances. Validate these during implementation/testing if they materially affect the user’s workflow.

## Important boundaries

Free Vercel Hobby eligibility was discussed; commercial production is not approved. The user clarified testing, which must still comply with provider terms. Verify current free-tier restrictions before deployment rather than treating this document as a pricing guarantee. No credentials are needed for these documents. Do not request keys until an implementation step actually requires configuration; never ask for secrets in source files.

Supabase email invitations/recovery, quota behavior and testing host eligibility remain deployment verification items. They are not claimed to be configured or verified now. No real worker data exists in this task. No migrations/imports have run.

## Next work when requested

Read rules.md, then prd.md, architecture.md and design.md. Establish the repository and current provider constraints, implement versioned schema/RLS and shell, then worker directory/matching/parser, followed by applications, projects/assignments and supporting features. Use role/concurrency tests before a testing deployment. Keep documents synchronized with any new user decisions. Ask only for unresolved choices that materially block the requested work.

## Accepted versioning decision — 2026-10-05

The user accepted the proposed versioning approach and requested it be included in the appropriate documents. Use a private GitHub repository for code and `/docs`, `/supabase/migrations` for ordered SQL changes, a working/tested main branch, short-lived feature/fix branches, and milestone release tags. Keep document filenames stable and update affected documents in the same commit as code changes.

Planned milestones: v0.1.0 directory/auth/roles; v0.2.0 matching/availability/parser; v0.3.0 applications/projects/assignments; v0.4.0 supporting reports/notifications/access features; v1.0.0 full-scope acceptance. These are planned labels, not evidence of completed releases. After v1.0.0 use major/minor/patch for breaking changes, compatible features and fixes.

Applied shared-environment migrations are immutable; changes require new migrations. Git history is separate from database activity history and worker-data backups. CHANGELOG.md will track releases when implementation starts. Suggested first commit: `docs: define workforce system requirements and architecture`.

This documentation update does not create a repository, commit, tag, changelog file, migration or deployment. Persistent saving of the original five files failed; their current copies were delivered as downloads. Versioning policy is detailed in architecture.md, release milestones in prd.md and mandatory practices in rules.md. design.md remains unchanged because the decision does not alter the interface specification.

## Five-day implementation plan — 2026-10-05

User requested a file for each phase and stated they will build it with a coding assistant and need to finish in five days. Created a master plan plus five daily phase documents under phases/, with copyable prompts, dependencies, tasks, acceptance gates and handoff requirements. Day 1 foundation/directory; Day 2 matching/parser; Day 3 operational workflows; Day 4 supporting features; Day 5 acceptance/fixes/testing release. No start date is assumed. This task writes planning files only; no app, repository, migrations or deployments were created. Existing documents are linked to the schedule.

## Design revision and starter kit — 2026-10-05

User supplied a revised KOVA specification and asked for design.md to be updated and a downloadable starter created. design.md now reflects the revision (topbar composition, radius-by-role, two-shadow rule, Approved/active pill, step/checklist/dialog wording patterns, 8-second success notices, deep links, revised breakpoints). Label case kept as sentence case per rules.md; the spec's “Sign Out” is noted as a pending choice.

A starter repository was created as a ZIP: Vite + React + TypeScript, Tailwind CSS 4, lucide-react, React Router, Supabase client helper, KOVA global stylesheet, shell (topbar, page header, footer), KOVA wrapper components, a role-preview home and a component style-guide page. It contains no migrations, authentication, real data or secrets; Day 1 still owns schema, RLS and sign-in. shadcn/ui components are not generated in the starter (components.json is configured; add them with the shadcn CLI). No repository, cloud project or deployment was created.

## Implementation authorized — 2026-10-05

The user approved the audit follow-up and asked to proceed through every phase with local testing. Building uses a local Supabase stack (Docker) for migrations and RLS tests; no cloud project is created or linked at this stage. The source briefing is now in `docs/workforce-system-briefing.md`. Gaps added from it: Admins cannot suspend or demote themselves; the User access screen has search and role/status filters; Home intentionally has no inline worker search because Find workers replaces the demo’s Overview filter.

## Migration naming — 2026-10-05

User standardized migration filenames to `NNNN_name.sql` (zero-padded four-digit sequence, snake_case), replacing timestamp prefixes. The three existing migrations were renamed to `0001_`–`0003_`; this was allowed because none had been applied to a shared environment. Next migration is `0004_`.

## Testing hosting decision — 2026-10-06

Told that Vercel Hobby is limited to non-commercial personal use and that this is an internal tool for a business, the user chose to deploy the private testing site to Vercel Hobby anyway. The site keeps `noindex` and the security headers in `vercel.json`. This is not a commercial-production approval; production hosting remains an open decision. The app's Supabase project is in a separate Supabase account from the CLI's default login, whose only project ("kc-kova") belongs to another app and must not be used.

## Deploy from master, like KOVA — 2026-12-07

The owner asked for KREW to deploy the same way as KOVA, so anyone can deploy from a browser. Netlify's production branch is `master` of `kayelens-krew/krew`: merging a pull request into `master` is the deploy (15 credits). The `release` branch is retired. Docs-only pushes don't cost a deploy: `netlify.toml`'s `ignore` skips a build when only `docs/`, Markdown or `.github/` changed (it still builds when the two commits match or the diff fails). Branch deploys and Deploy Previews stay off. The repository is public, so Netlify Free's rule that blocks builds of private-repo commits by non-members (which KOVA's private repo hits) doesn't apply. This replaces the `release` part of the decision below.

## Netlify hosting — 2026-12-03

The owner moved KREW from Vercel Hobby (non-commercial only) to Netlify's Free plan, with the same credit rules as KOVA so the 300 monthly credits aren't wasted. Decisions: a **separate** free Netlify account for KREW, not KOVA's, because Free stops every site on an account when credits run out and KOVA alone uses most of its 300; the address `kc-krew.netlify.app`; Netlify deploys only the `release` branch of the company's GitHub copy (branch deploys and previews off), so a deploy means pushing `master` to `release` (15 credits each), batched, and only for changes people need, never for docs. The repository is mirrored to a company-owned GitHub repo (the owner's copy stays), so the company's PC clones from there. This supersedes the 2026-10-06 testing hosting decision below.

## KOVA look — 2026-10-06

The user asked to sign in with a username only (no email) and to copy kc-kova's sign-in page and app shell (sidebar, header, dashboard). Accounts are stored as `<username>@accounts.kayelens.internal`. design.md → Shell holds the revised spec. Arial and sentence case were kept from rules.md/design.md rather than KOVA's Inter and title case; switch them if the user prefers. (Superseded for the font on 2026-11-17, see below.)

## Standard UI — 2026-11-17

The user asked to bring every screen up to the newer KOVA look that the shell already used. The reference was their KOVA UI System Audit, Parts A and B. Decisions: Inter, self-hosted from `@fontsource-variable/inter` 5.3.0 (the latin woff2 plus its OFL license are in `src/assets/fonts`; there's no npm dependency and no Google Fonts link); one blue, `#2b47a8` with hover `#22398a`; the KOVA five-tone status palette, with Pending folded into warning and Approved/active into success; KOVA shadows and radii; KOVA's 2px focus outline. `--input` is `#8592a8`, darker than KOVA's `#d6dce8`, so empty fields reach 3:1 on white. Sentence case is kept. Look only: no feature, copy or layout changes; `src/components/ui` untouched. The branch is `feat/standard-ui`, with one commit per step.

## Project owners and Deployers — 2026-11-17

The user asked for two new roles: someone who requests workers and someone who deploys them to sites. Decisions: they are new roles (`owner` "Project owner", `deployer` "Deployer"), not permissions on the old ones. An Admin creates each project and sets its owner; the owner adds staffing needs (skills and headcount) with no approval step, and the project's Deployers are notified. An Admin gives each Deployer specific projects, where they shortlist, record contact and run the whole assignment workflow. Both roles read everything like a Viewer. A per-account Admin switch, "Can also edit workers" (`profiles.can_contribute`), gives either role the Contributor's worker rights. Built on `feat/project-owners-deployers` (from `feat/standard-ui`); migrations `0012`–`0013` are local only until the user asks to apply them.

## Worker photos and past jobs — 2026-11-17

The user asked for a profile picture for each worker and their history of sites and projects. Decisions: anyone who can edit workers adds, changes or removes the photo; it shows everywhere a worker is listed (the profile, directory, Find workers, shortlists). Work history gets both manually entered past jobs from before KREW and a richer KREW assignment list (site, dates, days on site). Photos are private (signed-in users only, via signed URLs), resized client-side to 512px JPEG, and stored in Supabase Storage on the free plan's 1 GB. Built on `feat/worker-photos-history`; migration `0014` is local only until the user applies it.
