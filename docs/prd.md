# Product requirements — KREW (Kayelen’s Records & Employee Workspace)

Status: ready for implementation planning. Updated: 2026-10-05.

## Problem

Kayelen’s Construction has no centralized, reliable worker list. When work becomes available, staff struggle to find suitable workers based on skill, location and availability. The product must make this search practical while retaining the complete operations workflow in the supplied workforce-system-briefing.md.

## Outcome

Staff can maintain a reusable worker directory, identify suitable candidates, confirm availability, and track assignments without losing records on reload. Matching assists human decisions; it does not promise a perfect worker or make hiring decisions automatically.

Success measures to collect during testing: time from job requirement to usable shortlist, proportion of workers with skill/location/contact data, percentage with recently confirmed availability, and prevented duplicate assignments. Establish baselines during testing; numerical improvement targets are not yet agreed.

## Confirmed constraints

- Supabase backend; Netlify (Free plan) hosting for the static site.
- All services must remain free; no paid AI, APIs, upgrades or required paid tooling.
- Five roles: Admin, Contributor, Project owner, Deployer and Viewer (Project owner and Deployer added 2026-11-17). Contributor adds/edits workers only.
- Retain the full attached briefing’s workflow, not just a directory MVP.
- Follow the supplied KOVA UI/UX specification; no dark mode.
- Current authorization covers these planning files. Building/deploying the application awaits a subsequent request.

## Users and permissions

| Capability | Admin | Contributor | Project owner | Deployer | Viewer |
| --- | --- | --- | --- | --- | --- |
| Read operational dashboard, workers, projects, applications, assignments and reports | Yes | Yes | Yes | Yes | Yes |
| Add/edit workers, skills on worker, contact/location, availability | Yes | Yes | Switch | Switch | No |
| Parse messages into worker drafts | Yes | Yes | Switch | Switch | No |
| Create/edit/review applications; parse application drafts | Yes | No | No | No | No |
| Approve/reject applications | Yes | No | No | No | No |
| Create/edit/archive projects; set a project's owner and Deployers | Yes | No | No | No | No |
| Add/change/remove staffing needs (request workers) | Yes | No | Own projects | No | No |
| Create shortlists and record contact outcomes | Yes | No | No | Own projects | No |
| Create or transition assignments | Yes | No | No | Own projects | No |
| Export bulk worker data | Yes | No | No | No | No |
| Manage access, roles, settings, skill dictionary | Yes | No | No | No | No |
| View as another role | Yes | No | No | No | No |
| Update own permitted profile fields / notification read state | Yes | Yes | Yes | Yes | Yes |

**Project owner and Deployer (added 2026-11-17).** An Admin creates each project and sets its owner, an account with the Project owner role. The owner requests workers by adding or changing the project's staffing needs. There's no approval step: the request goes straight to the project's Deployers, its owner and the Admins as a notification. An Admin also gives each Deployer specific projects; there the Deployer shortlists, records contact and proposes, confirms, deploys, completes or cancels assignments. "Own projects" means the projects an Admin gave that person. Both roles read everything, like a Viewer. **Switch** means "Can also edit workers": a per-account checkbox an Admin sets in User access. It gives a Project owner or Deployer the Contributor's worker rights, and does nothing for other roles.

Contributor parsing writes a worker draft only; it does not grant application permissions. Sensitive account-management information remains Admin-only. Read access to worker contact details is part of this internal-tool baseline; any later field-level privacy change must update the matrix and database policies together.

## Functional requirements

### FR-01 Worker directory

Provide manual worker creation/editing, name/skill/location/availability filters, pagination, readable profiles, current assignment and work history. Capture name, contact, primary/additional skills, province/city, preferred work areas, travel willingness, experience, availability, available-from date and last availability confirmation. Permit incomplete intake with visible missing-data warnings; require at least a name and one skill to save the initial worker record. A reachable contact is required before treating a candidate as ready to contact. Flag duplicate normalized phone/email or similar names for human review; never auto-merge.

**Photos and past jobs (added 2026-11-17).** A worker can have one photo, which shows on their profile, in the directory, in Find workers results and on shortlists, falling back to their initial. Anyone who can edit the worker adds, changes or removes it. Photos are resized in the browser to 512px JPEG (which also strips EXIF location data) and stored in a private bucket readable only by signed-in, active users. Past jobs record work done before KREW (site or project, company, location, role, dates, notes); only the site or project is required, and anyone who can edit the worker manages them. The KREW work history shows each assignment's site location, start and end dates, and days on site (from deployment to completion or cancellation, counting both Manila days).

### FR-02 Find workers

Home leads with Find workers. Capture required skill(s), site province/city, start date and headcount. Show explicit matches and a separate group needing availability confirmation. Display skill match, location relationship, experience, freshness and contact readiness. Required skills are not silently relaxed. If no match exists, offer explicit filter changes. Avoid exact-distance claims and opaque match percentages.

### FR-03 Shortlist and contact

Admin saves candidates against a requirement or project, records manual contact attempts and outcomes such as not contacted, no response, interested, declined and availability confirmed. The app does not send messages or place calls automatically. Shortlisting does not reserve a worker; creating a Proposed assignment does.

### FR-04 Informal parser

Support one pasted applicant/worker message at a time in common English, Filipino and Taglish. Extract explicit name, phone, email, trade/skills, location, experience, availability and notes. Preserve original text, extracted source evidence, parser version and warnings. Display a review form before save. Unknown fields remain blank. Relative dates use the original message date and Asia/Manila. Ambiguous dates require confirmation. Skill aliases map to canonical terms with an editable draft result. No paid or external AI service.

Admin can save an application draft or worker draft; Contributor can save a worker draft only. Parser output cannot bypass form validation, duplicate checks or role rules.

### FR-05 Applications

Retain New, Under review, Approved and Rejected statuses, search/status tabs, intake, review and historical decisions. Admin approval creates exactly one available worker with a source application link. Rejection never creates a worker. Approved records cannot be reapproved or silently rewritten into a second worker.

### FR-06 Projects and sites

Store site name, location, dates, status and role/skill headcount requirements. Show staffing summaries, assigned workers and assignment entry points. Distinguish proposed/confirmed reservations from deployed headcount. Archive rather than delete history.

### FR-07 Assignments

Retain Proposed → Confirmed → Deployed → Completed and cancellation from active stages. Active assignments reserve the worker. Recheck eligibility on creation and transition, including concurrent requests. Completion/cancellation releases reservation; dismissal requires a reason and retains history. Preserve explicit unavailable/inactive overrides.

### FR-08 Dashboard and reports

Provide totals, available workers, staffing gaps, pending applications and recent activity. Reports include skills distribution, recruitment pipeline, staffing and deployment/dismissal history. Use actual records; do not reproduce the source demo’s illustrative historical chart as factual data. Admin can export CSV and print worker profiles in A4 format.

### FR-09 Accounts and role preview

Provide sign-in/out, session handling, own-profile editing, role-aware home and Admin access management. Provision initial users through controlled setup. Verify free email/recovery capabilities before enabling those flows. Unapproved/suspended accounts have no operational access. Protect the last active Admin; an Admin cannot suspend or demote themselves. View as changes the UI and permitted UI actions without impersonating a different identity; audit attribution stays with the real Admin.

### FR-10 Activity, notifications and feedback

Persist event history and per-user read state. Use the bell/popover and mark-all-read. Use inline notices for success/error, not toasts. Show last update time, loading and empty states, stale-data warning and retry. Explain each role’s workflow in Help.

## Nonfunctional requirements

Database-enforced authorization and concurrency protection; responsive keyboard-accessible UI; visible focus; transactions for critical multi-record changes; bounded queries; persistence across reload/sign-out; no exposed secrets; no fabricated report data; browser-protected unsaved drafts; working states reset in finally; free-only dependencies/services. Logs must not contain raw applications or unnecessary personal information.

## Acceptance criteria

| Scenario | Expected result |
| --- | --- |
| Contributor saves a worker and reloads | Authorized data persists |
| Contributor calls application/project/assignment write API directly | Database denies it |
| Viewer or suspended user attempts a write | Database denies it; suspended user cannot read operational records |
| Search for welder in a city | Results explain skill/location compatibility and availability freshness |
| Availability is unknown/stale | Worker is marked Needs confirmation, not definitely available |
| Two admins reserve the same worker | Only one active assignment commits |
| Approval is clicked twice or retried | Exactly one worker is linked to the application |
| Parser receives incomplete Taglish text | Missing/ambiguous fields remain flagged for review |
| Parser receives “next Monday” | Message-date-based interpretation is visible and confirmable |
| Assignment is cancelled | History remains; reservation is released without clearing manual unavailability |
| Refresh fails | Existing data remains visible with inline error |
| Draft navigation or tab close | Appropriate unsaved-change protection appears |
| Table is viewed below 700px | Rows render as labelled cards with usable touch targets |
| Official profile is printed | A4 content prints without app shell/dialogs |

## Delivery sequence

1. Schema, migrations, authentication, roles and KOVA shell.
2. Worker directory, matching, availability and parser.
3. Applications, approval and worker linking.
4. Projects, assignments, shortlists and contact history.
5. Reports, notifications, access management, exports/printing and help.
6. Security/workflow validation and Vercel testing deployment when requested.

## Out of scope

Payroll, attendance, payments, automatic hiring, route/distance maps, paid AI, OCR, résumé/photo hosting, automatic messaging, self-service worker portal and commercial production deployment. No migration of unseen files or invented real data.

## Proposed defaults to validate during testing

Seven-day availability freshness, required name plus one skill for worker intake, deterministic location-first ranking after eligibility filters, and Admin-only bulk exports. These are implementation proposals rather than verbatim user requirements.

## Versioned delivery milestones

Versioning is accepted project practice. Store the code and documentation in one private GitHub repository, maintain a tested main branch, review short-lived feature/fix branches and tag completed milestones. The following tags are planned, not released:

| Planned version | Completion scope |
| --- | --- |
| v0.1.0 | Sign-in, role enforcement and persistent worker directory |
| v0.2.0 | Skill/location matching, availability confirmation and informal parser |
| v0.3.0 | Applications, projects and assignment lifecycle, with supporting shortlist/contact workflow |
| v0.4.0 | Reports, notifications, access management, exports/printing and help |
| v1.0.0 | Full agreed scope passes acceptance testing; known limitations documented |

Access restrictions are required from v0.1.0; the later access-management milestone adds the management interface rather than delaying security. v1.0.0 indicates scope acceptance and does not authorize commercial production or paid services.

Each release must identify its source commit, passed validation, relevant database migrations and user-visible changes in CHANGELOG.md. Maintain an Unreleased section between releases. After v1.0.0, use major/minor/patch for breaking changes, compatible features and compatible fixes. Update requirements and other affected documents with the implementation change. Keep filenames stable; Git stores prior versions.

Additional acceptance checks: a release is traceable to an immutable Git tag; its required migrations are documented and applied; the tested UI is compatible with the database state; rollback or forward-fix limitations are recorded. No worker data or secrets are included in version control.

## Five-day delivery target

The user intends to implement this project within five working days. Use `phases/00-five-day-plan.md` and daily phase files. Days 1–4 implement the planned v0.1.0–v0.4.0 milestones; Day 5 is reserved for acceptance, fixes and a Vercel testing release. This is an aggressive target, not a production-readiness promise. Preserve the full agreed scope and report incomplete requirements explicitly; do not claim v1.0.0 if acceptance is incomplete.
