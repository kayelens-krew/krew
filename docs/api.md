# API — KREW

KREW has no server of its own. The browser talks to Supabase directly:

| Channel | Used for | Auth |
| --- | --- | --- |
| PostgREST tables and views (`supabase.from(...)`) | Reads, and simple writes where RLS allows them (past jobs, staffing needs, shortlist items, contact log, notifications read state) | The signed-in user's session; RLS decides |
| PostgREST RPC (`supabase.rpc(...)`) | Every multi-row or rule-heavy change (below) | Session; each function checks role, active status and input |
| Edge Functions (`supabase.functions.invoke(...)`) | Anything that needs the secret key or sends email | See each function |
| Storage (`worker-photos` bucket) | Worker photos, read through signed URLs | Session; Storage policies |
| Realtime | Live notification bell (INSERT/UPDATE on the user's `notifications`) | Session |

Browser code calls these only from `src/features/*/api.ts` (and a few small data files such as `photos.ts`, `weekPlanData.ts`). Use `db()` from `src/lib/supabase.ts`, `must()` to throw on error, and `friendlyError()` to show a failure. See the README's [Development guidelines](../README.md#development-guidelines).

Errors come back as Postgres codes. `friendlyError` maps them: `42501` permission, `PT409` someone else saved first, `23505` duplicate, `22023`/`P0001`/`P0002` readable validation messages from our functions, `53400`/429 limits.

## Database functions (RPC)

Granted to `authenticated` unless noted. "Admin" means the function refuses anyone else; Project owner and Deployer rights apply only on their own projects. The migration column is where the current version is defined.

| Function | Who | Does | Migration |
| --- | --- | --- | --- |
| `my_access()` | Any signed-in | The caller's role, active flag and extras | 0001 |
| `save_worker(...)` | Can edit workers | Create or update a worker with skills, areas and optional intake source, atomically. Takes the expected `updated_at` (stale edit → `PT409`). Years per skill in `p_worker.skill_years` | 0023 |
| `find_worker_duplicates(...)` | Can edit workers | Same phone/email or similar name; never merges | 0001 |
| `archive_worker` / `restore_worker` | Admin | Reason required; blocked while the worker is reserved | 0003 / 0001 |
| `confirm_worker_availability(...)` | Can edit workers | Confirm availability (server time, session actor) | 0002 |
| `match_workers(...)` | Any active | Find workers: all chosen skills required, ranked by location, freshness and experience, with excluded counts | 0002 |
| `set_worker_photo(worker, path)` | Can edit that worker | Point the worker at an uploaded photo; returns the old path to delete | 0014 |
| `set_worker_day` / `copy_worker_week` | Can edit workers | Week plan (Free / Busy / On leave) | 0020 |
| `expiring_certifications()` | Any active (invoker; Home shows it to people who edit workers) | Certifications expiring within 30 days, or expired in the last 30 | 0017 |
| `export_workers()` | Admin | CSV export rows; logs `workers.exported` | 0010 |
| `approve_application` / `reject_application` | Admin | Approve creates exactly one worker (retry-safe); reject needs a reason. Approve copies each skill's years | 0023 / 0003 |
| `create_assignment(...)` | Admin, or Deployer on the project | Deploy a worker (since 0021 it always creates the assignment as Deployed). Locks the worker and rechecks eligibility | 0021 |
| `transition_assignment(...)` | Admin, or Deployer on the project | Legal moves only; cancel/dismiss need a reason | 0013 |
| `review_assignment(...)` | Admin, or Deployer on the project | Rehire yes/no and note on a finished assignment | 0018 |
| `archive_project` / `restore_project` | Admin | Blocked while the project has active assignments | 0003 |
| `project_team(project)` | Any active | Owner's and Deployers' names for a project | 0013 |
| `report_summary()` | Any active | Counts for Reports | 0004 |
| `mark_notifications_read(...)` | Any active | Own notifications only | 0004 |
| `set_user_role` / `set_user_active` | Admin, never on self | Protects the last active Admin | 0004 |
| `set_user_can_contribute(...)` | Admin, never on self | "Can also edit workers" for owners/Deployers | 0013 |
| `set_contact_email(...)` | Admin | Add or change an account's email | 0019 |
| `record_password_reset(...)` | Admin (called by `set-password`) | Logs the reset through the Admin's own session | 0009 |
| `apply_link_info(token)` | **anon** + authenticated | Label, project and still-needed skills of an active apply link | 0022 |
| `submit_application(token, ...)` | **anon** + authenticated | Public application through an apply link. Limits: one per mobile number a day, 300 a day per link, 1000 a day overall. Takes years per skill | 0023 |
| `finish_invite(...)` | **service_role** (`join`) | Set the new account's role and access from the invite | 0015 |
| `end_user_sessions(...)` | **service_role** | Sign a person out everywhere | 0016 |
| `record_email_password_reset(...)` | **service_role** (`account-email`) | Log a reset done by email link | 0019 |

`npm run check:docs` fails if a `public` function with an execute grant is missing from this table.

## Edge Functions

All live in `supabase/functions/<name>/index.ts`, with shared code in `supabase/functions/_shared/` (`http.ts` CORS/reply/`requireAdmin`, `keys.ts`, `mail.ts`, `emails.ts`, `email-templates.ts`, `tokens.ts`). `verify_jwt = false` for every function in `supabase/config.toml`: each one checks the caller itself. All take `POST` with a JSON body and answer `{ error: "<plain message>" }` on failure.

| Function | Caller | Actions (body) | Notes |
| --- | --- | --- | --- |
| `invites` | Active Admin (bearer token) | `{action:"send", emails, role, canContribute}` → `{sent, skipped, invalid, failed}`; `{action:"resend", id}`; `{action:"cancel", id}` | 100 emails an hour per Admin. Skips addresses that already have an account or an open invite |
| `join` | Public (the emailed token is the proof) | `{action:"check", token}` → `{email, role, invitedBy}`; `{action:"accept", token, name, username, password}` → `{username}` | Link works once; released again if the account can't be made. Also used by the keep-alive workflow (expects 410) |
| `account-email` | Public | `{action:"forgot", login}` → always `{ok:true}`; `{action:"check", token}`; `{action:"reset", token, password}` | 3 links an hour per account, 20 requests per 15 minutes per network. Reset signs the person out everywhere |
| `set-password` | Active Admin, not for self | `{userId, password}` | Signs the person out everywhere |

Secrets the functions read: `SUPABASE_URL`, `SUPABASE_SECRET_KEYS` / `SUPABASE_PUBLISHABLE_KEYS` (or the legacy `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_ANON_KEY`), all provided by Supabase; `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` (optional) and `APP_URL`, set by us. See [configuration in deployment.md](./deployment.md#configuration).

`npm run check:docs` fails if a function folder is missing from this table.
