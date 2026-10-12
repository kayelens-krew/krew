# Kayelen’s Construction Workforce System

Worker directory, matching and workforce operations for Kayelen’s Construction. Built in phases — see `docs/progress.md` for what is done and verified.

## What’s here

| Path | Contents |
| --- | --- |
| `docs/` | prd, architecture, design (revision 2), rules, memory, progress, role guides, and `phases/` with the daily plans and Claude prompts |
| `src/styles/globals.css` | All KOVA tokens and patterns (topbar, page header, panels, tables → mobile cards, pill tabs, forms, pills, notices, steps, sticky bar, checklist, empty state, popover, date tiles, print) |
| `src/components/kova/` | PageHeader, Panel, Notice (8-second success dismiss), StatusPill, EmptyState, PillTabs, StepIndicator, StickyActionBar, Checklist |
| `src/app/` | Shell: topbar (refresh with "Updated …" tooltip, notifications popover capped at 9+, help, sign out), footer |
| `src/hooks/` | `useRefresh` (15-second throttle on automatic reloads, keeps data on failure) and `useUnsavedChanges` (beforeunload + router blocker) |
| `src/lib/` | Supabase client (public config only), UI role map, Manila-time helpers |
| `src/features/` | Role-preview home and `/style-guide` showing every pattern with fictional sample rows |
| `supabase/` | `config.toml` (local stack), numbered `migrations/` (`NNNN_name.sql`), fictional `seed.sql` |
| `tests/` | `unit/` (Vitest), `db/` (permission tests with real sessions), `e2e/` (Playwright) |

## Role user guides

See [docs/user-guides/README.md](./docs/user-guides/README.md) for quick-reference guides for the Admin, Contributor, and Viewer roles.

## Run it locally

Needs Node 20+, Docker Desktop and the Supabase CLI.

```bash
npm install
supabase start               # local Supabase in Docker (ports 553xx)
supabase db reset            # migrations + fictional sample data
# .env.local: VITE_SUPABASE_URL=http://127.0.0.1:55321 and the local PUBLISHABLE_KEY from `supabase status`
npm run seed:users           # needs $env:LOCAL_TEST_PASSWORD set first; creates 3 local test logins
npm run dev                  # http://localhost:5173
```

Checks: `npm run build`, `npm run lint`, `npm test`, `npm run test:db`, `npm run test:e2e`.

## Add shadcn/ui components

`components.json` is set to new-york with Tailwind CSS 4. Generate components as needed and leave their source untouched:

```bash
npx shadcn@latest add dialog alert-dialog
```

Style them through composition and `globals.css`, per `docs/rules.md`.

## Cloud testing environment

- Site: https://kc-workforce.vercel.app (also reachable at kayelens-workforce.vercel.app; Vercel Hobby, private testing, `noindex`).
- Database: Supabase project `kayelens-workforce` (ref `wuzutyxmpxkjurkxtreo`). Its auth settings live in `supabase/config.toml` under `[remotes.testing]`. Preview changes with `supabase config diff`. `config push` applies without asking in non-interactive shells.
- Vercel environment variables (Production and Preview): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (the `sb_publishable_` key). Nothing else goes in the browser.
- Migrations: `supabase link --project-ref wuzutyxmpxkjurkxtreo`, then `supabase db push --linked --dry-run` and `supabase db push --linked`. Never push `seed.sql` to the cloud.

### Accounts

Sign-up is off. People sign in with a **username only**; the sign-in page refuses email addresses. Behind the scenes Supabase stores each username as `<username>@accounts.kayelens.internal`. That address receives no email, so an Admin sets a new password in **User access → Set password** (the `set-password` Edge Function). Usernames use lowercase letters, numbers, dots, underscores or hyphens.

1. **First Admin** (once, in a terminal signed in with `supabase login`): `npm run create:admin`. It asks for a username, name and password; the password is never shown.
2. **Everyone else:** an Admin opens **User access → Add account** in the app, enters the full name, username, role and a starting password, and shares the username and password with the person. The account works straight away. This runs through the `create-account` Supabase Edge Function (`supabase/functions/create-account`), which holds the secret key server-side and only acts for an active Admin. Deploy it with `supabase functions deploy create-account --project-ref wuzutyxmpxkjurkxtreo`.

## Next step

See `docs/progress.md` → Handoff for the next phase.

## Never commit

`.env.local`, service-role keys, passwords, real worker data, exports or backups. `.gitignore` covers the common cases.
