# KREW — Kayelen’s Records & Employee Workspace

KREW is the internal workforce system of **Kayelen’s Construction**. Before it, there was no reliable list of workers, so when a job came up it was hard to find someone with the right skill, near the site, who was free. KREW keeps that list and runs the work around it:

- **Worker directory**: skills, location, work areas, availability (with freshness), week plan, photos, certifications, past jobs and rehire notes
- **Find workers**: match by skills, location and start date, with reasons, never a made-up score
- **Intake**: parse informal Filipino/English/Taglish messages, import spreadsheets, and take applications through public **apply links**
- **Applications → workers**: review, approve (creates the worker once) or reject
- **Projects and assignments**: staffing needs, shortlists, contact log, and Proposed → Confirmed → Deployed → Completed / Cancelled
- **Dashboard, reports, notifications** (live), activity history and CSV export
- **Accounts**: username sign-in, email invites, forgot-password by email, five roles enforced in the database

It's used by Kayelen’s office staff and site people in five roles: Admin, Contributor, Project owner, Deployer and Viewer. Workers themselves only see the public apply form. It is currently a **private testing deployment** at https://kc-krew.netlify.app; `v1.0.0` waits on the supervisor's live testing.

## Technology

| Layer | Choice |
| --- | --- |
| Frontend | React 18, TypeScript 5.6, Vite 7, React Router 7 (data router, lazy screens) |
| UI | Tailwind CSS 4, shadcn/ui (new-york) primitives in `src/components/ui`, KOVA components in `src/components/kova`, lucide-react icons, self-hosted Inter |
| Backend | Supabase: Postgres with Row Level Security, SQL functions, Auth, Storage, Realtime, pg_cron, and Deno Edge Functions. No app server |
| Email | Gmail over SMTP from Edge Functions |
| Hosting | Netlify Free (static SPA, its own account), deployed from `master`: merging a pull request is the deploy |
| Tests | Vitest (unit, DB/RLS), Playwright (end to end) |
| Constraint | Free services only ([rules.md §2](./docs/rules.md#2-cost-and-deployment)) |

## Getting started

### Prerequisites

- Node.js 20 or newer (developed on 26; CI uses 22) and npm
- Docker Desktop, running
- Supabase CLI (`npm i -g supabase`, or use `npx supabase`)
- Git. On Windows, run Vitest from an uppercase drive path (`D:\…`); see [troubleshooting](./docs/troubleshooting.md)

### Run it locally

```bash
git clone <repository URL> kayelens-workforce   # the company's copy; see docs/handover.md
cd kayelens-workforce
npm install
supabase start                 # local Supabase in Docker (ports 553xx)
npm run db:reset               # applies every migration + fictional seed data
cp .env.example .env.local     # then set the two values below
```

In `.env.local`, set `VITE_SUPABASE_URL=http://127.0.0.1:55321` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the publishable key that `supabase status` prints. Then:

```bash
# PowerShell: $env:LOCAL_TEST_PASSWORD="choose-one"   (bash: export LOCAL_TEST_PASSWORD=…)
npm run seed:users             # local logins: admin, contributor, owner, deployer, viewer
npm run dev                    # http://localhost:5173
```

Sign in with one of those usernames and the password you chose. Invites and password-reset emails need the Edge Functions served locally ([testing.md](./docs/testing.md#edge-functions-and-email-locally)).

### Checks

```bash
npm run lint && npm run typecheck && npm test && npm run build && npm run check:docs
npm run test:db                # needs the local stack
npm run test:e2e               # needs the local stack; npx playwright install chromium once
```

More in [docs/testing.md](./docs/testing.md). Deploying and the cloud are covered in [docs/deployment.md](./docs/deployment.md).

## Project structure

| Path | Contents |
| --- | --- |
| `src/main.tsx`, `src/App.tsx` | Entry point and the route table (lazy-loaded screens, old-address redirects) |
| `src/app/` | Shell: sidebar, top bar (refresh, notifications, help, sign out), `RequireAuth`, route error/reload, nav items |
| `src/features/<area>/` | One folder per module: its screens (`*Page.tsx`), parts, and `api.ts` with all its Supabase calls |
| `src/components/kova/` | Shared KOVA components: PageHeader, Panel, Notice, StatusPill, EmptyState, Tabs, Steps, Dialogs, WorkerAvatar… |
| `src/components/ui/` | Generated shadcn/ui primitives. **Don't edit**; style through composition and `globals.css` |
| `src/components/ProvinceCityFields.tsx` | Province/city picker shared by every location form |
| `src/hooks/` | `useRefresh` (15 s throttled reloads, keeps data on failure), `useScreenData`, `useSettings`, `useUnsavedChanges` |
| `src/lib/` | Supabase client and `db()`, `errors.ts` (`friendlyError`, `must`), `roles.ts` (UI-only capability map), `auth.tsx`, places (PSGC list), Manila time, CSV, availability |
| `src/styles/globals.css` | All design tokens and screen patterns |
| `supabase/migrations/` | Numbered SQL migrations `NNNN_name.sql`: the whole schema, RLS and functions |
| `supabase/functions/` | Edge Functions `invites`, `join`, `account-email`, `set-password`, plus `_shared/` |
| `supabase/seed.sql`, `config.toml` | Fictional local seed; local stack and cloud auth settings |
| `scripts/` | `create-admin`, `seed-local-users`, `live-check`, `check-docs` |
| `tests/` | `unit/` (Vitest), `db/` (RLS with real sessions), `e2e/` (Playwright) |
| `docs/` | All documentation; start at [docs/README.md](./docs/README.md) |

## Modules

| Module | Folder | Routes | Requirement |
| --- | --- | --- | --- |
| Dashboard | `features/home` | `/` | FR-08 |
| Workers: directory, profile, editor, import, availability, week plan, photos, past jobs | `features/workers` | `/workers…` | FR-01 |
| Find workers / matching | `features/matching`, `operations/FindWorkersRoute` | `/workers/find` | FR-02 |
| Parse a message | `features/parser` | `/workers/parse`, `/applications/parse` | FR-04 |
| Applications and apply links | `features/operations`, `features/apply` | `/applications…`, public `/apply/:token` | FR-05 |
| Projects & sites, shortlists, assignments | `features/operations` | `/projects…`, `/shortlists/:id`, `/assignments` | FR-03, FR-06, FR-07 |
| Reports and export | `features/reports` | `/reports` | FR-08 |
| Notifications | `features/notifications` | top bar | FR-10 |
| Sign in, join, forgot/reset password | `features/auth` | `/sign-in`, `/join`, `/forgot-password`, `/reset-password` | FR-09 |
| User access, skills, profile | `features/access`, `features/skills`, `features/settings` | `/settings/access`, `/settings/skills`, `/profile` | FR-09 |
| Style guide | `features/styleguide` | `/style-guide` | — |

How each works for users: [docs/user-guide.md](./docs/user-guide.md). The requirements: [docs/prd.md](./docs/prd.md).

## Development guidelines

The binding rules are in [docs/rules.md](./docs/rules.md); this is the practical summary.

- **Permissions live in the database.** Every restriction is an RLS policy, grant or a check inside a SQL function. `src/lib/roles.ts` only hides buttons; it grants nothing. A new rule needs a migration *and* a `tests/db` test with a real session.
- **Multi-row or rule-heavy writes go through a SQL function** (`security definer`, fixed `search_path`, role check, input validation, minimal grants) so they run in one transaction. Simple single-table writes can use RLS directly.
- **Data access sits in `src/features/<area>/api.ts`.** Use `db()` from `@/lib/supabase`, and `must(await db().from(…))` or `must(await db().rpc(…))`. Screens call these functions, never Supabase directly.
- **Errors:** catch in the screen and show `friendlyError(e)` in an inline `Notice` (no toasts). Our SQL functions raise readable messages with codes `22023`/`P0001`/`P0002`/`42501`; `friendlyError` passes those through and hides raw database text.
- **Validation:** the database is the final check (column checks, functions). Forms add friendly checks before sending. Disable the submit button while saving and reset it in `finally`.
- **Screens:** loading, empty, error, saving and no-access states; `useRefresh` / `useScreenData` for loading; `useUnsavedChanges` for forms; KOVA components and `globals.css` for the look ([design.md](./docs/design.md)); plain sentence-case text.
- **Naming:** components and screen files in `PascalCase.tsx` (`WorkersPage.tsx`), hooks `useX`, other modules `camelCase.ts`; SQL in `snake_case`; migrations `NNNN_name.sql`; branches `feat/…`, `fix/…`, `chore/…`, `docs/…`; commits like `feat: deploy in one tap`.
- **Adding a feature:** put it in the closest `src/features/<area>` (or a new folder), add its route in `src/App.tsx` with `screen(...)` and its nav entry in `src/app/navItems.ts`. Put shared UI in `src/components/kova`, shared logic in `src/lib`. A new shadcn primitive comes from the CLI (`npx shadcn@latest add dialog`; `components.json` is set to new-york + Tailwind 4) and stays untouched.
- **Tests:** unit tests for pure logic, DB tests for every permission or integrity rule, an e2e spec for each new workflow ([testing.md](./docs/testing.md)).
- **Docs are part of the change.** Update the affected docs and `CHANGELOG.md` in the same PR. [AGENTS.md](./AGENTS.md#documentation-and-code-quality-maintenance-rules) lists which doc goes with which change, and `npm run check:docs` catches the mechanical gaps.
- **Never commit** `.env.local`, secret or service-role keys, passwords, real worker data, exports or backups. `.gitignore` covers the common cases, and `check:docs` scans for keys.

## Documentation

| | |
| --- | --- |
| Index of all docs | [docs/README.md](./docs/README.md) |
| Taking over the project | [docs/handover.md](./docs/handover.md) |
| How it's built | [architecture.md](./docs/architecture.md), [database.md](./docs/database.md), [api.md](./docs/api.md) |
| Running it | [deployment.md](./docs/deployment.md), [testing.md](./docs/testing.md), [troubleshooting.md](./docs/troubleshooting.md) |
| What it does | [prd.md](./docs/prd.md), [user-guide.md](./docs/user-guide.md), [design.md](./docs/design.md) |
| Rules and history | [rules.md](./docs/rules.md), [memory.md](./docs/memory.md), [progress.md](./docs/progress.md), [CHANGELOG.md](./CHANGELOG.md), [known-issues.md](./docs/known-issues.md) |

## Troubleshooting

The common ones: Vitest fails on `d:\` (use `D:\`); "The app isn't connected to its database" (check `.env.local`); DB tests refuse to run (start the local stack); merged changes not live (check Netlify → Deploys); live site has no data (the free project paused). Full list: [docs/troubleshooting.md](./docs/troubleshooting.md).
