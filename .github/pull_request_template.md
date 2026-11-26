## What and why

<!-- What changes for users, and why. Link the request or issue. -->

## Database, permissions and config

<!-- New migrations (number and what they do), changed functions/grants/policies, new secrets or env vars. "None" is fine. Say whether the cloud needs `supabase db push` or a function deploy, and in which order. -->

## Checks run

<!-- Paste what you actually ran, e.g. lint ✓, typecheck ✓, unit 70/70, build ✓, check:docs ✓, test:db 120/120, test:e2e 45/45. Say what you didn't run and why. -->

## Checklist

- [ ] Application changes reviewed
- [ ] Code quality reviewed (no dead code, debug output or duplication left behind)
- [ ] Tests updated where necessary (`tests/db` for permissions and integrity, `tests/e2e` for workflows, `tests/unit` for logic)
- [ ] Documentation reviewed (AGENTS.md → Documentation and Code Quality Maintenance Rules)
- [ ] API documentation updated, if applicable (`docs/api.md`)
- [ ] Database documentation updated, if applicable (`docs/database.md`, migration table)
- [ ] User manual updated, if applicable (`docs/user-guide.md`)
- [ ] Business workflows updated, if applicable (`docs/architecture.md`, `docs/prd.md`)
- [ ] Changelog updated, if applicable (`CHANGELOG.md` → Unreleased)
- [ ] No secrets, real worker data or exports in the diff
