# Design specification — KREW (Kayelen’s Records & Employee Workspace)

Updated: 2026-10-05 (revision 2). Based on the user-supplied KOVA UI/UX specification, revised version supplied 2026-10-05.
Companion files: `prd.md`, `architecture.md`, `memory.md`, `rules.md`.
Starter implementation: `src/styles/globals.css` holds these tokens and patterns; keep the two in sync.

## Feel

Light, flat and businesslike. The page is cool gray, content sits on white panels with thin borders, and one strong blue marks everything a person can act on. Shadows are almost absent. There is no dark mode. The tone is calm and direct: each screen does one job, labels say exactly what will happen, and there are no sidebars or deep menus. The visual language is KOVA; the organization shown is Kayelen’s Construction. A final logo and short product label have not been supplied, so use a simple text wordmark rather than inventing a brand asset.

## Implementation conventions

Tailwind CSS 4, shadcn/ui new-york style with Radix primitives, lucide-react icons (15–24px). Leave generated shadcn component source in `src/components/ui` untouched; compose wrappers in `src/components/kova` and use screen-scoped classes in the one global stylesheet. Screen namespaces: `.home-shell`, `.worker-directory`, `.worker-matching`, `.worker-editor`, `.applications-shell`, `.projects-shell`, `.assignments-shell`, `.reports-shell`, `.settings-shell`, `.signin-shell`.

## Color tokens

```css
:root {
  --background: #f4f6f9;          /* page */
  --foreground: #16243a;          /* main text, headings */
  --card: #ffffff;                /* panels, dialogs, menus */
  --popover: #ffffff;
  --primary: #2357d9;             /* buttons, links, active, focus ring, eyebrows */
  --primary-foreground: #ffffff;
  --secondary: #edf1f7;           /* quiet surfaces, count chips */
  --secondary-foreground: #263750;
  --muted: #edf1f7;
  --muted-foreground: #56647a;    /* body copy, helper text, labels */
  --accent: #eaf0ff;              /* hover and selected backgrounds */
  --accent-foreground: #2357d9;
  --destructive: #bd3131;         /* errors, destructive text */
  --border: #dfe5ed;              /* panels, cards */
  --input: #d7dfea;               /* field outlines */
  --ring: #2357d9;
  --wordmark: #173f9f;            /* logo text only */
  --unread: #f5f8ff;              /* unread list items */
  --radius: .5rem;
}
```

### Status pills and notices

| Purpose | Background | Text | Border |
| --- | --- | --- | --- |
| Info | #edf3ff | #456aaa | #e0e9fc |
| Success | #edf8f2 | #247053 | #d6edde |
| Pending | #fff3d6 | #8a6300 | none |
| Approved / active | #e3f3ec | #0f6e55 | none |
| Error / urgent | #fbe4e4 | #a3312b | #f3c9c9 |
| Neutral / cancelled | #eef1f6 | #55647d | none |
| Warning | #fff2ea | #8e431c | #f4d6bf |
| Danger button | #c0392b (hover #a5301f) | #ffffff | none |

Supporting surfaces: table header and panel footer #fafbfd; row hover #f8faff; read-only field fill #f3f5f9.

Status mapping for this product: Pending — application New/Under review, availability Needs confirmation, assignment Proposed. Approved/active — application Approved, worker Available, assignment Confirmed/Deployed. Neutral — Cancelled, Completed, Archived, Inactive. Error/urgent — Rejected, staffing gap, Dismissed. Pill text always names the status; color is never the only cue.

## Typography

Arial, Helvetica, sans-serif (system sans) at a 16px base. No web fonts.

| Element | Specification |
| --- | --- |
| Page title (h1) | 36px, weight 700, letter-spacing −1.4px, line-height 1.15. Always ends in a blue period via `.title-dot` (“Workers.”). 30px under 850px. |
| Eyebrow above h1 | 12px, weight 800, uppercase, letter-spacing 1.8px, primary blue. Names the section or role. |
| Section title (h2) | 18px, weight 650 |
| Card title (h3) | 19–20px, weight 650 |
| Body | 16px, muted color, line-height 1.6 |
| Table header | 12px, weight 650, letter-spacing 0.5px, #5f6b80 |
| Table cell | 15px; optional 13px muted second line |
| Field label | 14px, muted, 9px above the input |
| Badges | 12px |
| Step labels | 11px, weight 800, uppercase, letter-spacing 1.4px, blue |

Preserve intentional intermediate weights (650, 800, 900).

## Shape, spacing and elevation

Radius steps of 4, 6, 8 and 12px, applied by role: buttons 6px; cards and list items 8px; panels 10px; date tiles 12px; form cards 16px; pills 20px. Borders are 1px solid everywhere.

Only two shadows exist: under the primary button `0 3px 7px rgb(35 87 217 / .10)`, and under hero/sign-in cards `0 18px 45px rgb(22 36 58 / .07)`. Nothing else casts a shadow.

Width: content maxes out at 1320px, centred, with 5% side padding and 30px top padding. Forms max out at 1000px. Spacing is generous: panels 25–30px padding, form grids 24px gaps, table cells 20px × 24px.

## Shell

**Revised 2026-10-06 to match KOVA (user request).** The shell, sign-in page and Home copy kc-kova's layout.

**Sidebar:** 256px, fixed, gradient in the role's colors (Admin blue #22398a→#1b2e6e, Contributor teal #136f7c→#0b4650, Viewer purple #5b3fb0→#33236e; View as uses the previewed role). Top: the Kayelen's Construction logo on a white rounded tile, “KREW” and the subtitle (“Kayelen’s Records & Employee Workspace”). Then the role's screens in sections (Overview: Dashboard, Reports; Workforce: Find workers, Workers, Update availability, Applications; Projects: Projects & sites, Assignments; Admin: User access, Skills), each under a small uppercase heading; a section with no screens for the role is hidden, and a “Viewing as …” chip sits above them during View as. The current screen is a white pill. Bottom: Help, then an account card (initial, name, role; links to Your profile) with an icon Sign out button. Below 1024px it's a drawer opened from a menu button, closed by Escape, the close button or the scrim, and not focusable while closed.

**Topbar:** 64px, sticky, translucent white, bottom border. Left: today's date (Manila); below 1024px the menu button and logo instead. Right: Refresh and Notifications.

**Home:** a gradient welcome banner (role eyebrow, “Welcome back, <name>”, date, and a white Find workers button so Home still leads with Find workers), four role stat tiles linking to their screens (grey at zero, real counts only), then Recent activity and Staffing gaps side by side. No Quick actions cards (removed at the user's request; the sidebar is the menu).

**Sign-in:** blue gradient page with two soft circles; white 20px-radius card with the logo and lockup, Username and Password, “Show password”, full-width Sign in, and “Forgot your password, or need an account? Ask an Admin.” Arial and sentence case are kept (KOVA uses Inter and title case).

Superseded topbar spec (before 2026-10-06), kept for reference: 88px tall, white, bottom border, 5% horizontal padding.
- Left: 32px logo mark and wordmark (24px, weight 900, letter-spacing 2.5px, #173f9f) with a 10px gray subtitle (“Workforce system”).
- Right, in order: icon buttons for Refresh, Notifications and Help, then a text “Sign out” button.
- Refresh spins only while loading; its tooltip and accessible label give the last update time (“Updated 3:42 PM”).
- Notifications show a red count badge capped at “9+”.
- When a refresh fails, the topbar shows “Couldn't refresh. Showing older data.” while keeping current data visible.

**Page header pattern:** a ghost “← Back” button (omitted on Home), the eyebrow, the h1 with its blue period, an optional one-line muted description, and primary actions aligned right.

**Footer:** one row with a top border, 12px gray text; brand name (“KREW”) left and full name (“Kayelen’s Records & Employee Workspace”) right.

## Home

Home leads with Find workers. Dashboard cards are large outlined buttons, at least 145px tall, 25px padding, 8px radius: a 24px blue icon at the top left, a 19px semibold title, and a gray count line summarising waiting work (“3 open · 1 needs confirmation”). Count lines come from real data; when data is unavailable the line is omitted, never invented. On hover: blue border and light blue fill. Three columns on desktop, two at 950px, one on phones.

Card visibility follows the permission matrix in `prd.md`. Every role sees Find workers, Workers, Applications, Projects & sites, Assignments and Reports, because all roles may read them; screens hide write actions the role cannot use. Admin and Contributor also see Update availability. Only Admin sees User access. Never show an action a role cannot use.

## Screen specifications

| Screen | Eyebrow / title — description | Main content |
| --- | --- | --- |
| Home | Role name / Find your next worker. — Find workers by skill, location and availability. | Find workers card first, role cards, staffing gaps, recent activity. Home has no inline worker search (the source demo’s Overview filter); Find workers replaces it. |
| Matching | Find workers / Find workers. — Tell us what the job needs. | Step flow: 1 Job — 2 Results — 3 Shortlist (Admin). Skills, province/city, start date, headcount; matched results and a separate Needs confirmation group |
| Directory | Workers / Workers. — Keep your worker information up to date. | Name/skill/location/status filters, paginated table, permitted Add worker action |
| Worker profile | Workers / Worker details. — Review skills, availability and work history. | Contact, skills, location and work areas, availability freshness, current assignment, history |
| Applications | Recruitment / Applications. — Review people who want to join your workforce. | Pill tabs by status, list, Admin intake/parser/review |
| Projects | Operations / Projects & sites. — See where workers are needed. | Staffing cards, requirements, site details |
| Assignments | Operations / Assignments. — Track workers from proposal to completion. | Filters, lifecycle pills, valid Admin actions only |
| Reports | Insights / Workforce reports. — Review your workforce and staffing. | Factual summaries, recruitment/staffing/history, Admin exports |
| Access | Administration / User access. — Control who can view and update records. | Admin-only account list with name/email search and role/status filters (retained from the source demo), role and status controls |
| Sign-in | — / Sign in. | Centred card, max 440px, 38px padding, hero shadow, wordmark |

**Matching results** show name, relevant skill badges, city/province, experience, availability with its confirmation date, and explicit reasons (“Welding · Same city · Confirmed yesterday”). Unknown or stale availability shows a Pending “Needs confirmation” pill in its own group. Never show a distance, travel time or score. Admin may shortlist, record contact and propose assignment; other roles inspect only. Include No matches and Adjust filters states.

**Parser editor** places the original message and the extracted form side by side when width allows and stacks below 850px. Missing or ambiguous fields are marked beside the field. Relative dates show the message date and the interpreted date for confirmation. Admin chooses application or worker intake; Contributor has worker intake only. Buttons read “Parse worker details” / “Parse application” and “Parsing…” while working.

## Components

### Buttons

Every default button is 44px tall so adjacent buttons line up; radius 6px.
- **Primary:** solid blue, white text, the primary-button shadow.
- **Outline:** white with a border; accent fill on hover.
- **Ghost:** no border; accent fill on hover. Used for “← Back” and topbar actions.
- **Danger:** solid #c0392b, #a5301f on hover. Only confirms a destructive action inside a dialog.
- **Danger outline:** red text and border. Opens a destructive flow (Archive, Cancel assignment).

Buttons say what will happen (“Send back”, “Mark done”, “Approve application”). While working they change text (“Saving…”, “Signing in…”) and are disabled; state resets in `finally`.

### Panels, tables and tabs

Panels: white, 1px border, 10px radius, overflow hidden. A toolbar row sits on top — 20px icon, h2, count chip (#edf1f7, 12px, 6px radius), filters — with a table, list or form below. Panel body padding 25–30px. Filters use auto-fill columns of at least 180px. Panel footer #fafbfd with 12px metadata.

Tables: header #fafbfd with the table-header type style; cells 20px × 24px, 15px text, optional 13px muted second line, 1px row dividers, #f8faff row hover. Each row exposes a keyboard-reachable link or button to open the record; row click is a convenience only.

Tabs: pill-style tab bar on a light blue-gray (#edf1f7) background; the selected tab is a white pill with foreground text; tabs use proper tab semantics.

### Forms

Form area max 1000px. Three-column field grid with 24px gaps (four-column grids allowed for short fields). Field label 9px above the input. Inputs 44px tall, 15px text, 6px radius, #d7dfea outline; read-only fill #f3f5f9. Form cards: white, 1px border, 16px radius, 30px padding. Repeated sub-cards (work areas, skills): 8px radius, 22px padding, a step-label-style heading, actions right.

### Badges, notices and empty states

Badges: 12px, 4px radius, semantic tint. Status pills: 20px radius, no border unless the palette defines one, weight 650.

Notices: 15px × 20px padding, 6px radius, tinted per the palette. Success notices are green and disappear after 8 seconds (pause while hovered or focused, and keep them inline — no toasts). Errors are red text announced to screen readers (`role="alert"`); success uses `role="status"`. The View as notice is Info-blue: “Viewing as Contributor — actions are attributed to you” with a Return button.

Empty states: a short title plus one line of guidance and, if permitted, one action. Distinguish empty database, no search results, no permission and failed loading. Examples: “No workers yet / Add your first worker to start building the directory.” “No assignments for this project / Proposed and confirmed workers will appear here.” “No matches / Try another skill or widen the location.”

### Dialogs

Use shadcn Dialog/AlertDialog. Footers are never sticky. The cancel action sits left and is worded specifically (“Keep worker”, “Keep assignment”, “Go back”); the confirm action sits right. When a comment or reason field is open, “Close” becomes “Back”. Destructive confirmations name the affected record and require a reason. Focus is trapped and restored. On phones, buttons fill the width and stack.

### Notifications popover

340px wide, constrained to the viewport. Header with a “Mark all read” link. Items show the event and a relative time (“5m ago”); unread items use #f5f8ff. Empty state: “Nothing here yet”. Selecting an item deep-links with `?open=<id>` and only to content the user can see.

### Date tiles

If assignment date selection needs them: horizontal 66px tiles, 12px radius, weekday/day/status. Selected is blue with white text; unavailable is 45% opacity with an accessible unavailable state. This does not add a calendar feature beyond the agreed scope.

## UX patterns

1. **One job per screen.** Users only see what their role can use.
2. **Plain language.** Buttons say what will happen; messages say why and what to do next (“This worker was assigned by someone else. Choose another worker.”). Sentence case throughout, per `rules.md`.
3. **Multi-step flows** use one pattern:
   - A step indicator at the top (“1 Job — 2 Results — 3 Shortlist”). The current step is bold blue; others gray, joined by short lines. Step labels use the step-label style.
   - A sticky bottom bar: white at 93% opacity with a 10px backdrop blur and a top border, holding a running summary and a full-width 50px primary button.
   - The button stays disabled until the step is complete, with a live “Still needed: …” line explaining why.
   - Page content reserves bottom padding so the bar never covers fields or notices.
4. **Checklists before submitting.** The box is light blue while items remain and turns green with “Ready to submit” when done. Each item shows ○ or ✓ plus text.
5. **Never lose work silently.** Leaving with unsaved changes opens a confirmation (“Keep editing” / “Leave without saving”); `beforeunload` warns on refresh or close.
6. **Nothing gets deleted.** Records become Inactive, Archived or Cancelled; destructive actions require a reason in a confirmation dialog.
7. **Data freshness.** Data reloads when a screen opens, when the tab regains focus, on Refresh, and after a save. Automatic reloads are at least 15 seconds apart. On failure keep existing data and show the topbar message.
8. **Deep links.** `?open=<id>` opens a specific record; notifications use this.
9. **Accessibility.** Visible focus: 3px #89afff outline with 3px offset. Label icon-only buttons. Full keyboard support. Respect `prefers-reduced-motion` (Refresh stops spinning visually but still announces loading).
10. **Help.** A dialog with numbered workflow steps per role: bold step names, 13px descriptions.
11. **Print.** A4 worker profiles hide the shell, controls and dialogs.

## Responsive behavior

| Width | Change |
| --- | --- |
| ≤ 950px | Wide grids (home cards, three-column groups) go to two columns |
| ≤ 850px | Page header and panel toolbars stack; three- and four-column field grids become two; h1 30px; tables scroll sideways inside their panel; parser editor stacks |
| ≤ 700px | Cards go to one column; brand subtitle hides; the refresh-failure message drops to a strip under the topbar; every button, select and input is at least 44px tall; tables become stacked cards — header row hidden, each row a bordered 8px card of “Label … value” lines via `data-label` |
| ≤ 480px | Topbar 76px with 14px padding; wordmark scales down (14px) so it never collides with the 44px icon buttons; all field grids one column; action rows wrap; content padding 24px × 18px |

## Writing and validation

Address the user as “you”. Short noun-phrase titles with the blue period; one-line descriptions. Use the ellipsis character in Loading…, Saving…, Parsing…. Avoid implementation jargon.

Before release check: desktop and narrow phone layouts, long names and locations, loading/empty/error/stale states, keyboard focus, screen-reader labels, non-color status cues, sticky-bar clearance, the 8-second success notice, the topbar refresh-failure message and printed A4 output.

## Changes in this revision

- Added wordmark and unread tokens, Approved/active pill, revised Success colors (#247053 / #d6edde) and danger hover #a5301f.
- Defined radius by role (6/8/10/12/16/20px), the two-shadow rule and 1000px form width.
- Defined topbar composition, “9+” badge cap, refresh tooltip and refresh-failure message.
- Added page header Back button, pill tabs, step labels, “Still needed” line, ○/✓ checklist, 8-second success notices, specific dialog cancel wording, Close→Back rule, popover relative times and empty text, `?open=<id>` deep links.
- Responsive: 950px now goes to two columns (previously one); tables scroll sideways at 850px before turning into cards at 700px; 480px topbar padding 14px.
- Inputs raised from 43px to 44px to align with buttons.
- The supplied spec writes “Sign Out”; this document keeps “Sign out” to match the sentence-case rule in `rules.md`. Change both together if title case is preferred.
