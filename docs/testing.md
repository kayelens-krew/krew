# Testing — KREW

| Command | What it checks | Needs |
| --- | --- | --- |
| `npm run lint` | ESLint (TypeScript + React hooks). `src/components/ui` and `supabase/functions` are skipped | — |
| `npm run typecheck` | `tsc -b --noEmit` | — |
| `npm test` | Unit tests in `tests/unit` (Vitest): parser, CSV, import, invites, week plan, work history, route errors | — |
| `npm run build` | Typecheck + production build | — |
| `npm run check:docs` | Docs links, required docs, migration/API coverage, Mermaid blocks, secret scan ([below](#documentation-check)) | — |
| `npm run test:db` | `tests/db`: RLS and workflow rules with real signed-in sessions | Local stack (`supabase start`, `npm run db:reset`) |
| `npm run test:e2e` | `tests/e2e`: Playwright (Chromium) against `npm run dev` and the local stack | Local stack, `npx playwright install chromium` once |
| `npm run check:live` | Read-only tour of the live site per role, using throwaway accounts it deletes afterwards | `KREW_SECRET_KEY` for that run only. The owner runs it |
| `npm run deploy` | Not a test: the fallback Netlify deploy from a PC (the usual way is pushing `master` to `release`). Refuses anything but a clean, pushed master; the build runs `scripts/check-bundle.mjs` ([deployment.md](./deployment.md#deploying-the-site)) | Netlify login and link; 15 credits, so ask first |

CI (`.github/workflows/checks.yml`, the same layout as KOVA's) has three jobs:

| Job | Runs | When |
| --- | --- | --- |
| `checks` | Docs check, lint, typecheck, unit tests, build | Every pull request and push to `master` |
| `database` | `npm run test:db` | Every pull request and push to `master` |
| `e2e` | `npm run test:e2e` (Chromium) | Pushes to `master`, and by hand: **Actions → Checks → Run workflow** |

`database` and `e2e` start a throwaway local Supabase with `scripts/ci-local-stack.sh`: Supabase CLI 2.117.0, every migration and `seed.sql`, the Edge Functions served with email going to the stack's Mailpit, and `.env.local` written from `supabase status`. No secrets and no cloud access. Docs-only changes (`docs/**`, `*.md`) skip the workflow, and a newer push cancels the older run. GitHub's free plan has 2,000 Actions minutes a month, and KOVA once ran out. Run e2e locally or by hand before merging a PR that changes screens.

## Local stack

```
supabase start          # Docker; ports 553xx so it doesn't clash with other projects
npm run db:reset        # all migrations + fictional supabase/seed.sql
```

DB tests read the local URL and keys from `supabase status -o env` and refuse to run against anything that isn't `127.0.0.1`/`localhost` (`tests/db/helpers.ts`). The service-role client is used only to set up data, never to prove a permission.

Tests leave throwaway accounts and records behind. When runs slow down or start finding look-alike names, `npm run db:reset`.

Manual logins: `$env:LOCAL_TEST_PASSWORD="…"; npm run seed:users` creates `admin`, `contributor`, `owner`, `deployer` and `viewer` accounts with that password, plus a demo project with open requests (local only).

## Edge Functions and email locally

The invite, join, forgot-password and set-password tests call the Edge Functions, which have to be served:

1. Find Mailpit's container IP (the edge runtime can't resolve container names, and the IP changes when the stack restarts):
   `docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' supabase_inbucket_kayelens-workforce`
2. Create `supabase/functions/.env` (git-ignored): `SMTP_HOST=<that IP>`, `SMTP_PORT=1025`, `APP_URL=http://localhost:5173`.
3. `supabase functions serve --env-file supabase/functions/.env`. If the newest CLI fails to serve, `npx supabase@2.122.1 functions serve …` is known to work.

Emails land in Mailpit at http://127.0.0.1:55324; the tests read them from there.

## What the suites cover

- **DB:** anonymous, unapproved and suspended sessions read nothing. Each role is refused what it may not do, through RPC and direct table writes. No self-promotion. The last Admin is protected. Duplicate and concurrent approvals produce one worker; concurrent proposals produce one active assignment. Illegal transitions are refused. Rollback on failure. Append-only audit with the session actor. Stale-edit conflicts. Project-scoped owner/Deployer rights. Invites, password reset, apply links and their limits, photos, week plan, rehire.
- **E2E:** sign-in and safe redirects, add/edit/reload persistence, unsaved-change guard, Viewer has no write actions, archive/restore, phone layouts (375 px), keyboard-only flows, refresh throttling, live notifications, invites, password reset, apply links, project roles, week plan, photos and past jobs.

[requirements-checklist.md](./requirements-checklist.md) maps each requirement to the screen and test that covers it.

## Writing tests

- A new database rule or permission gets a `tests/db/*.test.ts` case that uses a real session for the role in question (`helpers.ts` → `createUser`, `expectDenied`).
- A new screen or workflow gets a Playwright spec in `tests/e2e/`. Use unique names (the suite runs against a database that keeps old rows), and the fixtures in `fixtures.ts`.
- Pure logic (parsing, CSV, dates) gets a unit test in `tests/unit/`.
- Don't write tests that only restate the implementation ([rules.md §8](./rules.md#8-verification-and-completion)).

## Documentation check

`npm run check:docs` (`scripts/check-docs.mjs`) fails when:

- a required doc is missing, or a relative link or `#anchor` in a Markdown file doesn't resolve
- a migration file isn't listed in [database.md](./database.md#migrations)
- a `public` function with an execute grant, or an Edge Function folder, isn't in [api.md](./api.md)
- a Mermaid block doesn't start with a known diagram type
- `CHANGELOG.md` has no `## Unreleased` section
- a tracked file looks like it holds a secret (`sb_secret_…`, a JWT, a private key, an SMTP password)

It has no dependencies and runs in under a second.
