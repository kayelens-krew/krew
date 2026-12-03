# AGENTS.md — KREW

Instructions for anyone working in this repository, people and coding assistants alike. The project rules in [docs/rules.md](./docs/rules.md) are binding and take precedence over convenience. The [README](./README.md) is the onboarding guide; [docs/README.md](./docs/README.md) indexes every doc.

## Essentials

- **Stack:** React + TypeScript + Vite SPA on Netlify (Free, its own account); Supabase (Postgres + RLS + SQL functions, Auth, Storage, Realtime, Edge Functions). No app server. Free services only.
- **Authorization is in the database.** Never rely on `src/lib/roles.ts` or hidden buttons; every rule needs RLS / grants / a function check and a `tests/db` test.
- **Data access** goes through `src/features/<area>/api.ts` using `db()` and `must()`; show errors with `friendlyError()` in an inline `Notice`.
- **Migrations** are `supabase/migrations/NNNN_name.sql` and immutable once applied to the cloud. Fix with a new migration.
- **Don't edit** `src/components/ui/` (generated shadcn primitives).
- **Never** commit or print secrets, service-role keys, passwords or real worker data. Never push `supabase/seed.sql` to the cloud.
- **Ask first** before anything that touches shared systems: `supabase db push`, `supabase secrets set`, `supabase config push`, deploying Edge Functions, sending real emails. The project owner's standing instructions on shipping (commit → PR → merge; deploying (pushing `master` to `release`) costs Netlify credits, see docs/deployment.md) are recorded outside the repo; follow what they've told you.
- **Uncommitted work belongs to someone.** Inspect it; don't overwrite, revert or discard it.

## Commands

```
npm run dev | build | lint | typecheck | test | check:docs
npm run db:reset | test:db | test:e2e        # local Supabase stack (supabase start)
```

On Windows run Vitest from `D:\…` (uppercase), and don't run tsc, eslint, vitest and vite all at once. See [docs/troubleshooting.md](./docs/troubleshooting.md).

## Documentation and Code Quality Maintenance Rules

These are mandatory for every development task. **A task isn't complete until the affected documentation has been reviewed and updated.** If no doc needs a change, say why in the final response.

1. Before changing functionality, read the docs that describe it (start from the table below).
2. Work out every doc the change affects before you finish.
3. Update docs whenever functionality changes, in the same commit or PR as the code.
4. Endpoints: a new or changed RPC, its grants, or an Edge Function → [docs/api.md](./docs/api.md).
5. Schema: a new migration, table, view, column with a meaning or an integrity rule → [docs/database.md](./docs/database.md) (including the migration table) and, for major changes, the data model in [docs/architecture.md](./docs/architecture.md).
6. Business rules (workflows, transitions, matching, limits) → [docs/architecture.md](./docs/architecture.md) and [docs/prd.md](./docs/prd.md).
7. Roles or permissions → the roles table in [docs/user-guide.md](./docs/user-guide.md), the access model in [docs/architecture.md](./docs/architecture.md), and `src/lib/roles.ts` if the UI map changes.
8. Major architectural changes → [docs/architecture.md](./docs/architecture.md), plus a dated decision in [docs/memory.md](./docs/memory.md).
9. User-facing screens or workflows → [docs/user-guide.md](./docs/user-guide.md) and, when the look changes, [docs/design.md](./docs/design.md).
10. Configuration, secrets, hosting or deployment steps → [docs/deployment.md](./docs/deployment.md), and `.env.example` if a browser variable changes.
11. A problem found or solved that someone could hit again → [docs/troubleshooting.md](./docs/troubleshooting.md). A new limitation or piece of debt → [docs/known-issues.md](./docs/known-issues.md). Never delete an unresolved item; move it to Resolved with the date.
12. Significant or user-visible changes → `CHANGELOG.md` under `## Unreleased` (include required migrations). Verified outcomes, migration state and deploys → [docs/progress.md](./docs/progress.md).
13. Keep code readable and in the project's conventions (README → Development guidelines): small focused modules, existing patterns, plain names.
14. Don't add duplication. Reuse `db()`, `must()`, `friendlyError()`, the KOVA components and the `private.*` SQL helpers before writing new ones.
15. Update or add tests when behaviour changes: `tests/db` for permissions and integrity, `tests/e2e` for workflows, `tests/unit` for pure logic.
16. Validate before calling it done: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:docs`, and `npm run test:db` / `test:e2e` when the database or a workflow changed. Report what ran and what didn't; never claim a check passed that wasn't run.
17. Clean up as you go, in the same task: remove dead code you made obsolete, debug output and stray files.

`npm run check:docs` (also in CI) mechanically catches broken links, a migration missing from database.md, an RPC or Edge Function missing from api.md, a broken Mermaid block, a missing `## Unreleased`, and likely secrets. It can't tell whether prose is still true; that's your job.

| You changed… | Update |
| --- | --- |
| `supabase/migrations/*` | database.md, api.md (if functions/grants), architecture.md (if the model or rules changed), CHANGELOG, progress.md (migration state) |
| `supabase/functions/*` | api.md, deployment.md (if secrets or deploy steps changed), CHANGELOG |
| `src/features/*` screens | user-guide.md, CHANGELOG; prd.md if a requirement changed |
| `src/lib/roles.ts` or any policy | user-guide.md roles table, architecture.md access model |
| `netlify.toml`, `vite.config.ts`, `supabase/config.toml`, `.env.example`, workflows | deployment.md |
| `package.json` scripts or test setup | testing.md, README |
