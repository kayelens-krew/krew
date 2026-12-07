# Troubleshooting — KREW

Problems that have actually come up, with what fixed them. Add new ones here when you solve them.

## Local development

| Symptom | Cause and fix |
| --- | --- |
| Every Vitest file fails ("Cannot read properties of undefined (reading 'config')", or the runner loads twice) | Run from an uppercase drive path (`D:\…`, not `d:\…`). On Node 26 the `vmThreads` pool in `vitest.config.ts` is needed |
| Node crashes with a native stack trace while running checks | Several heavy Node processes (tsc, eslint, vitest, vite) at once on this machine. Run them one after another |
| App shows "The app isn't connected to its database" | `.env.local` is missing or still has the example values. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` and restart `npm run dev` |
| App refuses to start: "holds a secret/service-role key" | A secret key was put in `VITE_SUPABASE_PUBLISHABLE_KEY`. Use the `sb_publishable_` key |
| `npm run test:db` says "DB tests only run against a local Supabase stack" | `supabase start` isn't running, or `supabase status` points elsewhere |
| DB or e2e tests slow down or match the wrong row | Leftover test data. `npm run db:reset` |
| DB tests fail at setup with `fetch failed` / `AuthRetryableFetchError`, or time out at 30 s, while `curl http://127.0.0.1:55321/auth/v1/health` works | The local stack stalls under load, especially with other projects' Supabase stacks running in the same Docker (only ~3.7 GB by default). `supabase stop` + `supabase start` + `npm run db:reset` (then update Mailpit's IP), stop stacks you aren't using, and rerun the failed files on their own |
| A Realtime DB test sometimes gets no events (`live-notifications`: "expected 0 to be greater than 0") | `SUBSCRIBED` only means the channel joined; Postgres changes start streaming a moment later. Wait for the channel's `system` message with `extension: "postgres_changes"` and `status: "ok"` before writing, as `tests/db/live-notifications.test.ts` does, not a fixed sleep |
| An e2e test types into the wrong screen's field right after switching a tab or route | React Router 7 updates the address before the new tab renders, so a field with the same label on the old tab can still be on screen. Wait for something only the new tab shows before filling (see `tests/e2e/week-plan.spec.ts`) |
| Invite / reset tests time out waiting for email | Edge Functions aren't being served, or Mailpit's IP changed after a restart. Redo [testing.md → Edge Functions](./testing.md#edge-functions-and-email-locally) |
| `supabase functions serve` fails on the newest CLI | Use `npx supabase@2.122.1 functions serve --env-file supabase/functions/.env` |
| Ports clash with another Supabase project | This one uses 553xx (`supabase/config.toml`); stop the other stack or change the ports |

## Cloud / live site

| Symptom | Cause and fix |
| --- | --- |
| A merged change isn't on the live site | Netlify deploys each merge into `master`. Check **Deploys**: a canceled "no content change" build means the merge was docs-only; a failed one shows why in its log. To deploy again, **Trigger deploy** (15 credits; ask first) ([deployment.md](./deployment.md#deploying-the-site)) |
| "That username and password don't match" for the only Admin | The password is wrong; nothing else gives this message. Use **Forgot your password?** if the account has an email, otherwise `npm run reset:admin-password` ([deployment.md → Accounts](./deployment.md#accounts)) |
| The site answers 401 or sends visitors to a Netlify login page | The project's visitor access is team-only (Netlify set this on a project created from the CLI). Open the project → **Project configuration → Access & security → Project visibility** and set Production visibility to Public. The team's "Default project visibility" only affects new projects |
| Live site can't load any data; Keep database awake fails | The free Supabase project paused. Restore it in the dashboard |
| Every request says "offline" although the network is fine | An env value has a byte-order mark or whitespace (PowerShell piping added U+FEFF once). Set Netlify env values from Git Bash or the dashboard; the app also trims them now |
| Invite people / Forgot password says email isn't set up | `SMTP_HOST` or `APP_URL` secret missing on the project |
| Gmail refuses to send | App password wrong or revoked, 2-Step Verification off, or the ~500/day limit was hit. Use port 465 |
| A cloud auth setting changed by itself | `supabase config push` applies without asking in non-interactive shells. Check with `supabase config diff` first |
| Service role gets "permission denied" in the cloud but not locally | The cloud doesn't grant table rights to the service role by default; migration `0006` does. New tables may need the same grant |
| A tab open during a deploy shows an error opening a screen | It reloads once automatically to fetch the new files; if it doesn't, refresh |

## Errors users see

| Message | Meaning |
| --- | --- |
| "Someone else changed this record. Reload…" | `PT409`: stale edit. Reload and redo the change |
| "You don't have permission to do this." | `42501` from RLS or a privilege. Check the person's role, active state and project links |
| "The service is busy or a free-tier limit was reached." | Rate limit or quota (`53400`/429) |
| "Something went wrong…" | Anything unmapped in `src/lib/errors.ts`. Check the browser console and the Supabase logs |
