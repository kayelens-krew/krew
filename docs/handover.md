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
| GitHub repository | The owner's `zylestial/kayelens-workforce` (private) stays; the company gets its own copy (below) |
| Supabase project `kayelens-workforce` (dashboard + CLI login) | Exists; CLI access verified 2026-11-26 (`migration list --linked`) |
| Netlify site `kc-krew` on KREW's own free Netlify account | To create (2026-12-03); deploys are manual, 15 of 300 monthly credits each. The old Vercel project is deleted after the move |
| Gmail account and App password used for SMTP | Set as Supabase secrets by the owner 2026-11-18 |
| A KREW Admin account on the live site | First Admin exists (`npm run create:admin`); new Admins are invited |

## Developer checklist

- [ ] Read README, then `rules.md`, `architecture.md`, `database.md` and `api.md`
- [ ] Get access to GitHub, Supabase and Netlify from the owner
- [ ] Local setup: `npm install`, `supabase start`, `npm run db:reset`, `.env.local`, `npm run seed:users`, `npm run dev`
- [ ] All checks pass locally: `lint`, `typecheck`, `test`, `build`, `check:docs`, `test:db`, `test:e2e`
- [ ] Serve the Edge Functions locally and send yourself an invite through Mailpit
- [ ] Sign in as each of the five seeded roles and walk through [user-guide.md](./user-guide.md)
- [ ] Run `supabase migration list --linked` and confirm it matches [database.md](./database.md#migrations)
- [ ] Read [known-issues.md](./known-issues.md), especially S2 and O4, and agree with the owner when they'll be done
- [ ] Do one small change end to end: branch → code, test and docs → PR (CI green) → merge → push `master` to `release` (only if it's worth 15 credits) → progress.md

## Copying the code to the company

The owner's GitHub repository stays theirs. The company gets a full copy (every branch, tag and the history) in a repository it owns, and its computers clone from that.

1. The company makes a free GitHub account, creates an **empty private** repository (no README, licence or .gitignore), for example `kayelens-workforce`, and adds the owner as a collaborator.
2. The owner copies everything into it, from any folder outside this repository (`push --all` and `--tags`, because GitHub refuses `push --mirror` of its hidden pull-request refs), then creates the `release` branch that Netlify deploys:
   ```
   git clone --mirror https://github.com/zylestial/kayelens-workforce.git krew-mirror.git
   cd krew-mirror.git
   git push --all https://github.com/<company>/kayelens-workforce.git
   git push --tags https://github.com/<company>/kayelens-workforce.git
   git push https://github.com/<company>/kayelens-workforce.git master:refs/heads/release
   ```
   Check that the branch and tag counts match on both sides, then delete `krew-mirror.git`.
3. On the company's computer: install the [prerequisites](../README.md#prerequisites), then `git clone https://github.com/<company>/kayelens-workforce.git` and follow [README → Run it locally](../README.md#run-it-locally).
4. Things that aren't in Git and have to be set up on that computer: `.env.local` (from `.env.example`), `supabase login` and `supabase link --project-ref wuzutyxmpxkjurkxtreo`. Netlify needs nothing there: it deploys from GitHub. Secrets are never copied as files; each person signs in with their own access.
5. GitHub Actions on the company copy: **Keep database awake** needs no secrets, but check it's enabled under **Actions** (GitHub turns scheduled workflows off on copies until someone enables them).
6. Once the company copy is the one in use, point the old remote at it on the owner's machine (`git remote set-url origin …`) or keep both, and decide which one PRs go to.

## State at last review (2026-11-26)

| Item | Status |
| --- | --- |
| `master` at `e05eb30` (after the skill-years PR #37) | Lint ✓, typecheck ✓, unit 70/70 ✓, build ✓, docs check ✓, DB 113/113, e2e all specs (2026-11-27) |
| DB and e2e suites | Not rerun in this review (they need the local stack). Last recorded results in [progress.md](./progress.md) |
| Cloud migrations | `0001`–`0023` applied (`0023` pushed and verified 2026-11-27) |
| Unmerged work | None |
| Live site commit | `e05eb30` (master after PR #37, years for each skill), deployed 2026-11-27 with `vercel --prod`; checked: production alias points at it, 200 on a deep link, live CSS has the phone fix, cloud has the new `years` / `skill_years` columns |
| Real email delivery, backups | Open; see [known-issues.md](./known-issues.md) S2, O4. Legacy service_role key turned off 2026-11-19 (S1) |
