# KREW — Kayelen’s Records & Employee Workspace

Worker directory, matching and workforce operations for Kayelen’s Construction. Built in phases — see `docs/progress.md` for what is done and verified.

## What’s here

| Path | Contents |
| --- | --- |
| `docs/` | prd, architecture, design (revision 2), rules, memory, progress, the consolidated role user guide, and `phases/` with the daily plans and Claude prompts |
| `src/styles/globals.css` | All KOVA tokens and patterns (topbar, page header, panels, tables → mobile cards, pill tabs, forms, pills, notices, steps, sticky bar, checklist, empty state, popover, date tiles, print) |
| `src/components/kova/` | PageHeader, Panel, Notice (8-second success dismiss), StatusPill, EmptyState, PillTabs, StepIndicator, StickyActionBar, Checklist |
| `src/app/` | Shell: topbar (refresh with "Updated …" tooltip, notifications popover capped at 9+, help, sign out), footer |
| `src/hooks/` | `useRefresh` (15-second throttle on automatic reloads, keeps data on failure) and `useUnsavedChanges` (beforeunload + router blocker) |
| `src/lib/` | Supabase client (public config only), UI role map, Manila-time helpers |
| `src/features/` | Role-preview home and `/style-guide` showing every pattern with fictional sample rows |
| `supabase/` | `config.toml` (local stack), numbered `migrations/` (`NNNN_name.sql`), fictional `seed.sql` |
| `tests/` | `unit/` (Vitest), `db/` (permission tests with real sessions), `e2e/` (Playwright) |

## Role user guides

See [docs/user-guide.md](./docs/user-guide.md) for the Admin, Contributor, and Viewer role guide.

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
- Keep-alive: `.github/workflows/keep-alive.yml` calls the `join` Edge Function once a day so the free project doesn't pause. Run it by hand from GitHub → Actions → Keep database awake.
- Scheduled jobs: `pg_cron` runs `private.send_certification_alerts()` daily at 07:00 Manila (migration `0017`).

### Accounts

Sign-up is off. People sign in with a **username only**; the sign-in page refuses email addresses. Behind the scenes Supabase stores each username as `<username>@accounts.kayelens.internal`. Usernames use lowercase letters, numbers, dots, underscores or hyphens.

1. **First Admin** (once, in a terminal signed in with `supabase login`): `npm run create:admin`. It asks for a username, name and password; the password is never shown.
2. **Everyone else, by email invite (as in KOVA):** an Admin opens **User access → Invite people**, enters one or more email addresses and a role, and sends. Each person gets an email with a one-time link (7 days) to `/join`, where they choose their own name, username and password and are signed in with the role the Admin picked. **Waiting to join** lists unused invites with **Resend** (a new link; the old one stops working) and **Cancel invite**. Their email is kept in `profiles.contact_email`, only so the same address can't be invited twice. The `invites` (Admin only) and `join` (public; the token is the proof) Edge Functions do the work; only the sha256 of each link's token is stored (migration `0015`).
3. **Forgotten passwords:** on Sign in, **Forgot your password?** emails a one-time link (1 hour) to the account's email, by username or email (the `account-email` Edge Function, migration `0019`). Invited accounts have an email; an Admin adds one to older accounts with **User access → Add email**. The answer is the same whether or not the account exists, and there are limits of 3 links an hour per account and 20 requests per 15 minutes per network. An Admin can still use **Set password** (the `set-password` Edge Function) and pass the new password on. Both sign the person out everywhere.


### Email invites

Invites are sent by KREW itself over SMTP, not by Supabase Auth's mailer (its free sender only reaches the project's team members). In the cloud this is a Gmail account with an **App password**:

1. On the Gmail account that should send the invites, turn on 2-Step Verification, then create an App password at <https://myaccount.google.com/apppasswords>.
2. Set the secrets on the Supabase project (the password is typed only into this command, never into a file in the repo):
   ```
   supabase secrets set --project-ref wuzutyxmpxkjurkxtreo SMTP_HOST=smtp.gmail.com SMTP_PORT=465 SMTP_USER=<the gmail address> SMTP_PASS=<the app password> APP_URL=https://kc-workforce.vercel.app
   ```
   `MAIL_FROM` is optional; it defaults to `KREW · Kayelen's Construction <SMTP_USER>`. Use port 465: Supabase blocks 25 and 587.
3. Apply migration `0015` (`supabase db push --linked`) and deploy the functions: `supabase functions deploy invites join --project-ref wuzutyxmpxkjurkxtreo`.

Without `SMTP_HOST` and `APP_URL`, **Invite people** says email isn't set up and sends nothing. Gmail allows about 500 emails a day; each Admin can send 100 invites an hour.

**Locally**, emails go to the stack's Mailpit (http://127.0.0.1:55324). Create `supabase/functions/.env` (git-ignored) with `SMTP_HOST=<Mailpit's container IP>` (`docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' supabase_inbucket_kayelens-workforce`; the edge runtime can't resolve container names), `SMTP_PORT=1025` and `APP_URL=http://localhost:5173`, then run `supabase functions serve --env-file supabase/functions/.env`. The invite DB and e2e tests read the emails from Mailpit.

## Backups

Don't rely on Supabase for backups on the free plan (check **Database → Backups** in the dashboard to see what's offered), and Git is not a backup of worker data. Before real worker data goes in, and then weekly and before every migration, take a manual dump. This follows Supabase's "Backup and restore using the CLI" guide.

1. In the Supabase dashboard, open **Connect** and copy the **Session pooler** connection string. Put it in an environment variable rather than pasting it into a command, for example `$env:KREW_DB_URL = "<connection string>"` in PowerShell.
2. Create a folder **outside this repository**, for example `D:\Backups\krew\2026-11-16`, and run from there:
   ```
   npx supabase db dump --db-url "$env:KREW_DB_URL" -f roles.sql --role-only
   npx supabase db dump --db-url "$env:KREW_DB_URL" -f schema.sql
   npx supabase db dump --db-url "$env:KREW_DB_URL" -f data.sql --use-copy --data-only
   ```
3. Keep at least the last four dumps somewhere private (an encrypted drive or private cloud folder). They contain personal data and account records.
4. **Check that a dump restores** at least once: restore it into the local stack (`supabase db reset`, then load `data.sql` with `psql`) and open the app against it. A backup that has never been restored is unverified.

Recovery: prefer a forward-fix migration. Restoring an older app version doesn't undo database migrations (see `docs/architecture.md`).

## Next step

See `docs/progress.md` → Handoff for the next phase.

## Never commit

`.env.local`, service-role keys, passwords, real worker data, exports or backups. `.gitignore` covers the common cases.
