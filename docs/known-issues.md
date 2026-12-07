# Known issues, limitations and technical debt — KREW

Last full review: 2026-11-26 (handover audit). Don't delete an item because it's inconvenient; mark it resolved with the date and the commit or PR, or move it to "Resolved" below.

**Verified** means someone checked it in the code, the cloud project or a test run. **To be confirmed** means it's believed true but hasn't been checked.

## Bugs

No open functional bugs are known. The 2026-11-26 audit ran lint, typecheck, the 70 unit tests and the build, all passing. The DB and e2e suites weren't rerun in that audit; their last recorded results are in [progress.md](./progress.md). Report new bugs here with steps to reproduce.

## Security and data

| # | Issue | Where | Impact | Priority | Recommended action | Verified |
| --- | --- | --- | --- | --- | --- | --- |
| S1 | **Resolved 2026-11-19:** the legacy service_role JWT (printed into a local terminal session in the 2026-10-06 incident) was turned off; `scripts/live-check.mjs` now refuses it. The app and scripts use only `sb_publishable_` / `sb_secret_` keys | Supabase dashboard → API keys | — | Done | Keep legacy JWT keys off | Per the note in `scripts/live-check.mjs`; confirm in the dashboard |
| S2 | No backup has been taken and restored yet (the owner put it off in 2026-11) | [deployment.md → Backups](./deployment.md#backups) | Worker data could be lost; the free plan has no backup guarantee | High before real data | Take and test-restore a dump; then weekly and before every migration | Owner's statement; confirm before go-live |
| S3 | Edge Function CORS is `*` | `supabase/functions/_shared/http.ts` | Low: Admin functions need an Admin bearer token, and public ones are token-proofed and rate-limited | Low | Restrict to the site origin once hosting is final | Verified; accepted 2026-11-16 |
| S4 | `set-password` returns the auth server's raw error text to the Admin | `supabase/functions/set-password/index.ts:56` | Admin sees an untranslated message; no secrets | Low | Map to a plain message like `account-email` does; needs a function deploy | Verified |

## Operations and hosting

| # | Issue | Impact | Priority | Recommended action | Verified |
| --- | --- | --- | --- | --- | --- |
| O1 | Hosting is moving from Vercel Hobby (non-commercial only) to Netlify Free on its own account (decided 2026-12-03). Done 2026-12-03: the Netlify account, first deploy, Auth URLs and `APP_URL`. Done 2026-12-07: linked to GitHub, merges into `master` deploy (PR #7). Still to do: a signed-in check on the new site, tell users, delete the Vercel project ([deployment.md → Moving to Netlify](./deployment.md#moving-to-netlify)) | Users may still open the old vercel.app address | Medium | Finish those steps, then mark this resolved | Verified 2026-12-07 |
| O8 | The cloud project has a Twilio SMS provider switched on. Phone sign-in is off, so nothing can send SMS, and KREW doesn't use SMS. `supabase config push` can't switch the provider off, so `config diff` always shows `auth.sms.twilio.enabled` | One expected difference in every `config diff` | Low | Turn off Twilio in the dashboard (**Authentication → Sign In / Providers → Phone**). Until then, treat that one line as expected | Verified 2026-12-03 |
| O2 | Every merge into `master` that changes more than docs deploys and costs 15 of 300 monthly Netlify credits (since 2026-12-07; it used to be the `release` branch) | Many small merges can use up the credits, and the site stops until the next month | Medium | Batch changes into fewer merges, check Netlify → Usage, keep the progress.md "current deploy" line up to date. Keep branch deploys and Deploy Previews off in Netlify | Verified (repo) |
| O3 | Free Supabase project pauses after ~1 week idle | Site can't load data | Mitigated | Keep-alive workflow runs daily; restore from the dashboard if it fails | Verified |
| O4 | Real Gmail delivery of invites and resets hasn't been confirmed end to end on the live site | Invites may fail silently for real addresses | Medium | Send a real invite and reset to an outside address and confirm receipt | To be confirmed |
| O5 | `v1.0.0` waits on the supervisor's live testing of the signed-in flows | No full-scope acceptance yet | Medium | Run the acceptance criteria in [prd.md](./prd.md) on the live site | Verified (progress.md) |
| O6 | Gmail sending limit is about 500 emails a day; 100 invites an hour per Admin | Bulk invites need spreading out | Low | Fine at current scale | Verified (code) |
| O7 | Netlify Free has 300 credits a month and stops every site on the account when they run out | Site offline until the next month | Medium | KREW has its own account (not KOVA's); deploy only when needed; check **Usage** after busy weeks | Verified (plan terms, 2026-12) |

## Testing and tooling

| # | Issue | Where | Priority | Recommended action | Verified |
| --- | --- | --- | --- | --- | --- |
| T1 | DB and e2e suites need Docker and a local Supabase. CI now runs them on a throwaway stack (added 2026-12-03, not yet seen green on GitHub); e2e runs only on `master` and by hand, to save Actions minutes | `.github/workflows/checks.yml` | Medium | Run e2e locally, or by hand in Actions, before merging a PR that changes screens. Move this to Resolved once both jobs have passed on GitHub | Not yet run in CI |
| T2 | Edge Functions (Deno) aren't linted or type-checked by `npm run lint` / `typecheck` | `eslint.config.js` ignores `supabase/functions` | Low | Add `deno check` / `deno lint` if Deno is available | Verified |
| T3 | Local test runs leave data behind | Local DB | Low | `npm run db:reset` | Verified |
| T4 | Vitest needs an uppercase drive path on Windows and the `vmThreads` pool on Node 26 | `vitest.config.ts` | Low | See [troubleshooting.md](./troubleshooting.md) | Verified |
| T5 | npm now asks before running install scripts (`esbuild` postinstall was skipped on a fresh `npm ci`). The build still works because esbuild ships platform packages | `npm ci` output | Low | `npm install-scripts approve esbuild` if a build ever fails to find esbuild | Verified 2026-11-26 |
| T6 | The installed Supabase CLI is v2.117; v3 exists. `functions serve` is known to work with `supabase@2.122.1` | Developer machine | Low | Upgrade the CLI deliberately and recheck `functions serve` | Verified |

## Product limitations (by design or not yet built)

| # | Limitation | Source |
| --- | --- | --- |
| P1 | One active assignment per worker regardless of dates; date-based scheduling is out of scope | [architecture.md](./architecture.md#worker-reservation-and-assignment-lifecycle) |
| P2 | Parser gaps: barangay-level places, misspelled skills, more than one person per message, dates written as words ("ika-lima") | progress.md, Day 2 |
| P3 | A failed refresh takes about 7 s to show, because the Supabase client retries 3 times | requirements-checklist.md |
| P4 | Live notifications depend on Supabase Realtime; without it the bell updates on load, Refresh and tab return | requirements-checklist.md |
| P5 | Changing your own password leaves other devices able to read for up to an hour (their current access token) | requirements-checklist.md |
| P6 | Matching ranks by explicit location fields; there's no distance or travel time (on purpose: [rules.md §5](./rules.md#5-matching-and-parsing)) | rules.md |

## Code quality: candidates for refactoring

None of these is a bug. Refactor them only together with a feature that touches them, and keep behaviour identical.

| # | Item | Location | Note |
| --- | --- | --- | --- |
| C1 | Large files | `src/styles/globals.css` (~990 lines), `src/features/operations/api.ts` (~470), `src/features/parser/parse.ts` (~390), `src/features/workers/WorkerEditor.tsx` (~380), `src/features/home/HomePage.tsx` (~360) | `operations/api.ts` could split into applications / projects / assignments modules |
| C2 | About 30 symbols are exported but used only in their own file | e.g. `PARSER_VERSION`, `statusTone`, `AUTO_REFRESH_MIN_MS` | Harmless; drop `export` when you're in the file |
| C3 | `package.json` has `"name": "kayelen-workforce"` and version `0.0.0`, while releases are Git tags (`v0.7.0`) | `package.json` | Cosmetic; leave it unless publishing |

## Resolved

| Date | Item | How |
| --- | --- | --- |
| 2026-11-26 | Eight copies of the same `db()` guard | Moved to `db()` in `src/lib/supabase.ts` |
| 2026-11-26 | Unused `uploadWorkerPhoto` / `resizePhoto` (replaced by the crop dialog) | Removed |
| 2026-11-26 | Unused `src/lib/utils.ts` and the `clsx` / `tailwind-merge` dependencies (the shadcn components use the `cn` package) | Removed |
| 2026-11-26 | progress.md and architecture.md described an older state (migrations to 0015; "no application built") | Updated |
| 2026-11-19 | S1: legacy service_role key still enabled | Turned off by the owner (recorded 2026-11-26) |
