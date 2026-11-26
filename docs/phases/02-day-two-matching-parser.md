# Day 2 — Worker matching, availability and informal parser

Target gate: v0.2.0. Depends on: verified Day 1 worker/auth/RLS foundation.

## Deliverable

Staff can search by job requirement, understand why workers match and review locally parsed informal messages before saving worker details. Application-parser reuse is prepared for Day 3 without giving Contributor application permissions.

## Tasks in order

1. Read previous progress and test the existing directory/sign-in. Resolve critical inherited blockers first.
2. Implement Find workers with required skill(s), site province/city, requested start date and headcount. Query paginated eligible workers with explicit skill criteria. Do not silently relax filters when results are empty.
3. Show explainable location compatibility: same city, preferred work area or same province with travel willingness. Show experience and available-from date. Do not invent distances, travel times or opaque suitability percentages.
4. Add availability confirmation and date display. Seven days is the proposed freshness default; centralize it as a documented setting. Unknown/stale availability appears in a separate Needs confirmation group. Confirming availability is an authorized worker edit and records its actor/time.
5. Implement a reusable deterministic parser module for one English/Filipino/Taglish message. Extract name, phone/email, trade/skills, location, experience and availability where explicit. Map aliases to canonical skills, retain original text, source snippets, parser version and warnings.
6. Build original-text plus editable-draft review. Require message date for relative-date interpretation, using Asia/Manila. Ambiguity stays flagged. The parser never automatically saves. Contributor may save a worker only; Admin application save is connected in Day 3.
7. Integrate duplicate warnings and missing-field checklist. Include no matches, parsing, failed validation and discard-draft states. Ensure all input is treated as data, not executable HTML.
8. Prepare matching to exclude active assignments when Day 3 adds the assignment data model. Until then, do not present mock reservation logic as implemented. Record this integration dependency explicitly.

## Acceptance gate

- Required skills, location preference, start-date compatibility and availability groups behave correctly.
- Unknown/stale availability is never represented as confirmed availability.
- Contributor can parse/review/save a worker but cannot write applications or other entities.
- Test informal examples such as “ako si Juan Dela Cruz, welder 5 yrs, taga Pasig, available agad”; missing phone remains blank.
- A message with “next Monday” shows the reference date and proposed date for review; ambiguous numeric dates remain flagged.
- Unrecognized wording preserves original text and permits manual completion.
- Duplicate warnings do not auto-merge or silently discard data.
- Parser works without an external AI/network call; corrected worker data persists.
- Keyboard and phone review flow remain usable.

## Handoff

Document parser supported patterns/known gaps, availability default and matching order. Give Day 3 the parser result shape and eligibility-query integration point. Update progress/changelog. Tag v0.2.0 only after verified completion and authorized tagging.

## Prompt to paste into the coding assistant

> Implement Day 2 using docs/phases/02-day-two-matching-parser.md. Read the project docs and progress, inspect existing code and preserve the Day 1 implementation. Complete explainable skill/location/date/availability matching and a local rule-based English/Filipino/Taglish parser with human review. No paid AI, map API or fabricated fields. Contributor may save workers only. Verify the phase acceptance criteria and document the assignment-reservation integration dependency for Day 3. Update docs/progress.md, relevant docs and CHANGELOG.md with actual results and remaining limitations.
