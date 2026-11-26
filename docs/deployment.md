# Deployment and configuration — KREW

KREW is a static single-page app (Vite build) on Vercel, backed by one Supabase project. There is no app server. Everything here needs the project owner's go-ahead: deploying, pushing migrations, setting secrets and sending email all touch shared, live systems ([rules.md §1](./rules.md#1-scope-and-source-of-truth)).

```mermaid
flowchart LR
  Browser["Browser (React SPA)"] -->|static files| Vercel["Vercel Hobby<br/>kc-workforce.vercel.app"]
  Browser -->|"PostgREST, RPC, Realtime, Storage<br/>(publishable key + user session)"| Supabase["Supabase project<br/>kayelens-workforce"]
  Browser -->|functions.invoke| Edge["Edge Functions<br/>invites, join, account-email, set-password"]
  Edge -->|secret key| Supabase
  Edge -->|SMTP 465| Gmail["Gmail (App password)"]
  Cron["pg_cron 07:00 Manila"] --> Supabase
  GH["GitHub Actions<br/>Keep database awake (daily)"] -->|POST join| Edge
```

## Environments

| | Local | Cloud testing |
| --- | --- | --- |
| Site | `npm run dev` → http://localhost:5173 | https://kc-workforce.vercel.app (also kayelens-workforce.vercel.app). Vercel Hobby, private testing, `noindex` |
| Database | Supabase CLI stack in Docker: API `127.0.0.1:55321`, DB `55322`, Studio `55323`, Mailpit `55324` | Supabase project `kayelens-workforce` (ref `wuzutyxmpxkjurkxtreo`, Sydney, free plan, no sample data) |
| Data | Fictional `supabase/seed.sql` plus `npm run seed:users` | Real accounts only; **never push `seed.sql`** |

Vercel Hobby is for non-commercial use. The owner chose it for private testing (decision of 2026-10-06 in [memory.md](./memory.md)). Production hosting is an open decision ([known-issues.md](./known-issues.md)).

## Configuration

### Browser (`.env.local`, Vercel env vars)

Copy `.env.example` to `.env.local`. Only public values go here: anything prefixed `VITE_` ends up in the bundle.

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Local: `http://127.0.0.1:55321`. Cloud: `https://wuzutyxmpxkjurkxtreo.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The `sb_publishable_…` key (`supabase status` locally; dashboard → API keys in the cloud) |

`src/lib/supabase.ts` refuses to start if this holds a secret or service-role key, and trims whitespace and byte-order marks. Set the same two values in Vercel for Production and Preview. Nothing else goes in the browser.

### Edge Function secrets

Set with `supabase secrets set --project-ref wuzutyxmpxkjurkxtreo NAME=value …`. Locally, put them in `supabase/functions/.env` (git-ignored).

| Secret | Purpose |
| --- | --- |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Gmail SMTP (`smtp.gmail.com`, `465`). Supabase blocks ports 25 and 587 |
| `MAIL_FROM` | Optional; defaults to `KREW · Kayelen's Construction <SMTP_USER>` |
| `APP_URL` | Base for links in emails: `https://kc-workforce.vercel.app` (local `http://localhost:5173`) |
| `SUPABASE_*` | Provided by Supabase; don't set them |

Without `SMTP_HOST` and `APP_URL`, **Invite people** and **Forgot your password?** say email isn't set up and send nothing.

### Supabase Auth settings

They live in `supabase/config.toml`, under `[remotes.testing]` for the cloud. Public sign-up is off, the site URL and redirects point at the Vercel site, and the minimum password length is 8. Preview a change with `supabase config diff`. **Careful:** `supabase config push` applies without asking in non-interactive shells. It once overwrote cloud settings (see the 2026-10-06 entry in [progress.md](./progress.md)).

### Other config files

| File | What it controls |
| --- | --- |
| `vercel.json` | SPA rewrite to `index.html` and security headers (`X-Frame-Options: DENY`, `nosniff`, referrer and permissions policy, `X-Robots-Tag: noindex`) |
| `vite.config.ts` | `@` alias to `src/`, Tailwind plugin, vendor chunk split (`react`, `supabase`, `radix`, `icons`, `vendor`) |
| `supabase/config.toml` | Local stack ports, Storage on, Edge Functions (`verify_jwt = false`, checked in code), cloud auth under `[remotes.testing]` |
| `.github/workflows/keep-alive.yml` | Daily ping so the free project doesn't pause |
| `.github/workflows/checks.yml` | Lint, typecheck, unit tests, build and docs check on pull requests |

## Deploying the site

Vercel **isn't connected to GitHub**: merging to `master` doesn't update the site.

1. `git checkout master && git pull`
2. Run the checks ([testing.md](./testing.md)).
3. If the change needs a migration or function, deploy those first (below), since the old site keeps working against an added column but new code can't work without it.
4. `vercel --prod` from the repository root (the `.vercel/` folder links it to the `kayelens-workforce` project).
5. Record the commit in [progress.md](./progress.md) → Current state.

If a tab is open during a deploy, opening a not-yet-loaded screen reloads once to pick up the new files (`src/app/RouteError.tsx`).

## Database migrations

1. `supabase link --project-ref wuzutyxmpxkjurkxtreo` (once per machine).
2. `supabase migration list --linked` shows what's applied.
3. Take a backup (below) before every migration.
4. `supabase db push --linked --dry-run`, then `supabase db push --linked`.
5. Update the "Applied" line in [database.md](./database.md#migrations) and [progress.md](./progress.md).

Never edit, rename or delete a migration that's already applied. Fix it with a new one.

## Edge Functions

```
supabase functions deploy invites join account-email set-password --project-ref wuzutyxmpxkjurkxtreo
```

Deploy only the functions that changed.

## Accounts

Sign-up is off. People sign in with a **username only**; the sign-in page refuses email addresses. Behind the scenes Supabase stores each username as `<username>@accounts.kayelens.internal`. Usernames use lowercase letters, numbers, dots, underscores or hyphens.

1. **First Admin** (once, in a terminal signed in with `supabase login`): `npm run create:admin`. It asks for a username, name and password; the password is never shown.
2. **Everyone else, by email invite:** an Admin opens **Settings → User access → Invite people**, enters one or more email addresses and a role, and sends. Each person gets an email with a one-time link (7 days) to `/join`, where they choose their own name, username and password and are signed in with the role the Admin picked. **Waiting to join** lists unused invites with **Resend** (a new link; the old one stops working) and **Cancel invite**. Their email is kept in `profiles.contact_email`, only so the same address can't be invited twice. Only the sha256 of each link's token is stored (migration `0015`).
3. **Forgotten passwords:** on Sign in, **Forgot your password?** emails a one-time link (1 hour) to the account's email, found by username or email (`account-email`, migration `0019`). An Admin adds an email to older accounts with **User access → Add email**. The answer is the same whether or not the account exists. An Admin can also use **Set password** and pass the new password on. Both sign the person out everywhere.

### Setting up invite email (Gmail)

1. On the Gmail account that should send the invites, turn on 2-Step Verification, then create an App password at <https://myaccount.google.com/apppasswords>.
2. Set the secrets. Type the password only into this command, never into a file in the repo:
   ```
   supabase secrets set --project-ref wuzutyxmpxkjurkxtreo SMTP_HOST=smtp.gmail.com SMTP_PORT=465 SMTP_USER=<the gmail address> SMTP_PASS=<the app password> APP_URL=https://kc-workforce.vercel.app
   ```
3. Deploy the functions (above).

Gmail allows about 500 emails a day; each Admin can send 100 invites an hour.

**Locally**, emails go to the stack's Mailpit (http://127.0.0.1:55324). See [testing.md](./testing.md#edge-functions-and-email-locally).

## Scheduled jobs

- `pg_cron` runs `private.send_certification_alerts()` daily at 07:00 Manila (migration `0017`).
- GitHub Actions **Keep database awake** (`.github/workflows/keep-alive.yml`) calls `join` with a made-up token once a day, expecting HTTP 410. A failure usually means the project is paused: restore it from the Supabase dashboard. Run it by hand from GitHub → Actions.

## Backups

Don't rely on Supabase for backups on the free plan (check **Database → Backups** in the dashboard to see what's offered), and Git is not a backup of worker data. Take a manual dump before real worker data goes in, then weekly and before every migration. This follows Supabase's "Backup and restore using the CLI" guide.

1. In the Supabase dashboard, open **Connect** and copy the **Session pooler** connection string. Put it in an environment variable rather than pasting it into a command, for example `$env:KREW_DB_URL = "<connection string>"` in PowerShell.
2. Create a folder **outside this repository**, for example `D:\Backups\krew\2026-11-16`, and run from there:
   ```
   npx supabase db dump --db-url "$env:KREW_DB_URL" -f roles.sql --role-only
   npx supabase db dump --db-url "$env:KREW_DB_URL" -f schema.sql
   npx supabase db dump --db-url "$env:KREW_DB_URL" -f data.sql --use-copy --data-only
   ```
3. Keep at least the last four dumps somewhere private (an encrypted drive or private cloud folder). They contain personal data and account records.
4. **Check that a dump restores** at least once: restore it into the local stack (`supabase db reset`, then load `data.sql` with `psql`) and open the app against it. A backup that has never been restored is unverified.

## Rollback

- **Site:** redeploy an earlier commit (`git checkout <commit> && vercel --prod`) or promote an earlier deployment in the Vercel dashboard. First check that the commit still works with the current database schema.
- **Database:** prefer a forward-fix migration. Restoring an older site doesn't undo migrations. Destructive recovery needs a verified backup.
