# Day 1 — Foundation, authentication and worker directory

Target gate: v0.1.0. Depends on: project setup/access described in 00-five-day-plan.md.
Read `/docs/rules.md`, `/docs/prd.md`, `/docs/architecture.md`, `/docs/design.md`, `/docs/memory.md` and the supplied briefing if available.

## Deliverable

A working Supabase-backed app with sign-in, database-enforced roles, the KOVA shell and a persistent worker directory. Admin and Contributor can add/edit workers; Viewer cannot. This is not a mock-only milestone.

## Tasks in order

1. Inspect the repository and preserve existing work. Scaffold React/TypeScript/Vite if needed; configure Tailwind CSS 4, shadcn/ui new-york and lucide-react. Add normal build/lint/typecheck scripts, `.env.example` containing placeholders and `.gitignore` covering secrets/private exports.
2. Establish `/docs`, `/docs/phases`, `/supabase/migrations`, CHANGELOG.md and `/docs/progress.md`. Keep stable filenames and short-lived feature branches. Do not create a separate repository per phase.
3. Implement profiles, workers, skills, aliases and worker skill/work-area relationships with RLS, constraints and timestamps. Store availability independently of future assignment reservation state. Separate worker-editable fields from system-owned audit/link fields.
4. Implement active-profile authorization; secure roles/active status against self-editing. Plan protected functions without recursive policies. Provision initial Admin/Contributor/Viewer through controlled setup; no service-role key in frontend. Test session expiry/sign-out and suspended/unapproved access.
5. Build sign-in, shared top bar/footer, role-aware navigation/home tiles and help entry point. Apply the design tokens, blue title dots and responsive panels/tables. Include loading/error/empty states and visible focus.
6. Build worker directory, filters, pagination, add/edit form and profile. Store contact, skills, location, work areas, experience, availability/date and last confirmed time. Flag likely duplicates. Archive is Admin-only. Contributor cannot change protected fields or access administrative writes.
7. Protect unsaved drafts; disable saving buttons during requests; persist data across reload. Do not implement reports or assignments with fake data just to populate navigation.

## Acceptance gate

- Build and type checks succeed.
- Admin and Contributor save/edit a worker and see the change after reload.
- Viewer direct API write attempts fail, not just UI clicks.
- Anonymous, suspended and unapproved users cannot read operational data.
- A user cannot promote themselves or edit protected profile fields.
- Worker filters, empty state and representative phone layout work.
- Real worker data and secrets are absent from git.

Run authorization checks with actual test-user sessions; an Admin/service-role client does not prove RLS. Record any environment limitation explicitly. Do not tag if a critical access check is unverified.

## Handoff

Update progress, changelog and relevant docs. Record migration filenames and test accounts by role only, without passwords. Explain how Day 2 should call worker search and parser draft save. Tag v0.1.0 only after the gate passes and tagging is authorized.

## Prompt to paste into the coding assistant

> Implement Day 1 using docs/phases/01-day-one-foundation.md. First read the five project documents and master five-day plan, inspect the repository and check prerequisites. Build the actual persistent workflows, not just a prototype UI. Use free services only. Enforce Admin/Contributor/Viewer permissions in Supabase, with Contributor limited to workers. Follow the KOVA design and keep generated shadcn components untouched. Complete the phase acceptance checks, report evidence and unresolved issues, and update docs/progress.md and CHANGELOG.md. Do not claim cloud changes or tests succeeded unless verified. Request only access/configuration that actually blocks the work; never ask me to paste secrets into code or chat.
