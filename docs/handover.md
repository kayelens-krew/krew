# Handover checklist — KREW

For a developer taking over KREW. Tick an item only after you've done or checked it yourself; "Status" records what was verified at the last review (2026-11-26).

## Where to find the answers

| Question | Read |
| --- | --- |
| What does the system do, and for whom? | [README](../README.md), [prd.md](./prd.md) |
| How is it structured, and what technologies does it use? | [README → Project structure](../README.md#project-structure), [architecture.md](./architecture.md) |
| How do I install and run it locally? | [README → Getting started](../README.md#getting-started) |
| How does the database work? | [database.md](./database.md) |
| What can the browser call? | [api.md](./api.md) |
| What are the modules, and how does each feature work? | [README → Modules](../README.md#modules), [prd.md](./prd.md) (FR-01–FR-10), [user-guide.md](./user-guide.md) |
| What are the business rules? | [architecture.md → Transactional workflows](./architecture.md#transactional-workflows), [rules.md §4–5](./rules.md#4-database-integrity) |
| How do roles and permissions work? | [user-guide.md → Roles at a glance](./user-guide.md#roles-at-a-glance), [architecture.md → Access model](./architecture.md#access-model) |
| How do I add or change a feature? | [README → Development guidelines](../README.md#development-guidelines), [AGENTS.md](../AGENTS.md) |
| How do I test it? | [testing.md](./testing.md) |
| How do I deploy it, and how is it configured? | [deployment.md](./deployment.md) |
| How do I troubleshoot problems? | [troubleshooting.md](./troubleshooting.md) |
| What are the known issues? | [known-issues.md](./known-issues.md) |
| Why was something decided this way? | [memory.md](./memory.md), [progress.md](./progress.md) log |
| Which docs do I update when I change something? | [AGENTS.md → Documentation and Code Quality Maintenance Rules](../AGENTS.md#documentation-and-code-quality-maintenance-rules) |

## Access to hand over

These are held by the project owner and aren't in the repository. Get each one through the owner; never by copying secrets into files or chat.

| Item | Status |
| --- | --- |
| GitHub repository (`zylestial/kayelens-workforce`, private) | Exists; access is granted by the owner |
| Supabase project `kayelens-workforce` (dashboard + CLI login) | Exists; CLI access verified 2026-11-26 (`migration list --linked`) |
| Vercel project `kayelens-workforce` | Exists; deploys are manual |
| Gmail account and App password used for SMTP | Set as Supabase secrets by the owner 2026-11-18 |
| A KREW Admin account on the live site | First Admin exists (`npm run create:admin`); new Admins are invited |

## Developer checklist

- [ ] Read README, then `rules.md`, `architecture.md`, `database.md` and `api.md`
- [ ] Get access to GitHub, Supabase and Vercel from the owner
- [ ] Local setup: `npm install`, `supabase start`, `npm run db:reset`, `.env.local`, `npm run seed:users`, `npm run dev`
- [ ] All checks pass locally: `lint`, `typecheck`, `test`, `build`, `check:docs`, `test:db`, `test:e2e`
- [ ] Serve the Edge Functions locally and send yourself an invite through Mailpit
- [ ] Sign in as each of the five seeded roles and walk through [user-guide.md](./user-guide.md)
- [ ] Run `supabase migration list --linked` and confirm it matches [database.md](./database.md#migrations)
- [ ] Read [known-issues.md](./known-issues.md), especially S2 and O4, and agree with the owner when they'll be done
- [ ] Do one small change end to end: branch → code, test and docs → PR (CI green) → merge → `vercel --prod` → progress.md

## State at last review (2026-11-26)

| Item | Status |
| --- | --- |
| `master` at `0e02d1b` (after the handover PR #33) | Lint ✓, typecheck ✓, unit 70/70 ✓, build ✓, docs check ✓ (2026-11-26) |
| DB and e2e suites | Not rerun in this review (they need the local stack). Last recorded results in [progress.md](./progress.md) |
| Cloud migrations | `0001`–`0022` applied (verified 2026-11-26) |
| Unmerged work | Branch `feat/skill-years` with migration `0023_skill_years.sql`, uncommitted on the owner's machine. Not on `master`, not in the cloud |
| Live site commit | `0e02d1b` (master after PR #33), deployed 2026-11-26 with `vercel --prod`; checked: 200 on a deep link, `noindex` and `X-Frame-Options` headers, bundle points at the cloud project only |
| Real email delivery, backups | Open; see [known-issues.md](./known-issues.md) S2, O4. Legacy service_role key turned off 2026-11-19 (S1) |
