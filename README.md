# Kayelen’s Construction Workforce System — starter

A starting point for the five-day build. It contains the KOVA design system, app shell and project documents. It does **not** yet contain authentication, database schema, RLS or real screens — Day 1 builds those.

## What’s here

| Path | Contents |
| --- | --- |
| `docs/` | prd, architecture, design (revision 2), rules, memory, progress, and `phases/` with the daily plans and Claude prompts |
| `src/styles/globals.css` | All KOVA tokens and patterns (topbar, page header, panels, tables → mobile cards, pill tabs, forms, pills, notices, steps, sticky bar, checklist, empty state, popover, date tiles, print) |
| `src/components/kova/` | PageHeader, Panel, Notice (8-second success dismiss), StatusPill, EmptyState, PillTabs, StepIndicator, StickyActionBar, Checklist |
| `src/app/` | Shell: topbar (refresh with "Updated …" tooltip, notifications popover capped at 9+, help, sign out), footer |
| `src/hooks/` | `useRefresh` (15-second throttle on automatic reloads, keeps data on failure) and `useUnsavedChanges` (beforeunload + router blocker) |
| `src/lib/` | Supabase client (public config only), UI role map, Manila-time helpers |
| `src/features/` | Role-preview home and `/style-guide` showing every pattern with fictional sample rows |
| `supabase/migrations/` | Empty — Day 1 adds the first timestamped migration |

## Run it

```bash
npm install
cp .env.example .env.local   # add your Supabase URL and publishable key
npm run dev                  # http://localhost:5173 — try /style-guide
npm run build                # type check + production build
```

The app runs without Supabase configured; Home shows a notice until it is.

## Add shadcn/ui components

`components.json` is set to new-york with Tailwind CSS 4. Generate components as needed and leave their source untouched:

```bash
npx shadcn@latest add dialog alert-dialog
```

Style them through composition and `globals.css`, per `docs/rules.md`.

## Next step

Open `docs/phases/01-day-one-foundation.md` and paste its prompt into Claude with this repository open.

## Never commit

`.env.local`, service-role keys, passwords, real worker data, exports or backups. `.gitignore` covers the common cases.
