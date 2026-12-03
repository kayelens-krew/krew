# KREW user guide

This guide explains the permissions and common workflows for each role in the
KREW (Kayelen’s Records & Employee Workspace). Use the section for the role assigned
to your account.

## Roles at a glance

| Feature | Admin | Contributor | Project owner | Deployer | Viewer |
| --- | --- | --- | --- | --- | --- |
| Dashboard, reports, worker search and operational records | View and manage | View | View | View | View |
| Worker details, photo, past jobs, skills, contact information and location | View and edit | View and edit | View* | View* | View |
| Worker availability | View and edit | View and edit | View* | View* | View |
| Applications | Review and decide | View | View | View | View |
| Projects and sites | Manage | View | View | View | View |
| Staffing needs (how many workers a project needs) | Manage | View | Manage on own projects | View | View |
| Shortlists, contact records and assignments | Manage | View | View | Manage on own projects | View |
| User accounts and access | Manage | No access | No access | No access | No access |
| Skill catalog | Manage | No access | No access | No access | No access |
| Export | Yes | No | No | No | No |

\* An Admin can turn on **Can also edit workers** for a Project owner or Deployer.
They can then add and edit workers, photos, past jobs and availability like a
Contributor.

"Own projects" means the projects an Admin gave that person: a project has one
Project owner and any number of Deployers.

The app also provides **Your profile** to users for their own permitted profile
and password changes. Role and active access status are managed by an Admin.
Role checks are enforced by the app and database; a hidden or unavailable
control cannot be enabled by changing a screen preference.

## Admin

Admins manage operational records and system access. This role is intended for
people responsible for the full workforce workflow.

### Common tasks

#### Manage user access

1. Open **Settings** at the bottom of the menu. **User access** is the first tab.
2. Pick a list on the left: **All accounts**, one role (Admins, Contributors,
   Project owners, Deployers, Viewers), **Can edit workers**, **No access**
   (waiting to be let in, or suspended) or **Pending invites**. Each shows how many
   it holds. The list opens on the right with its own search and an
   **Active / No access / All** filter; it starts on Active. **Search every list**
   at the top of the left column finds a person or invite in any list. On a phone
   the lists come first; pick one, and use **All lists** to go back.
3. Select **Invite people**, enter their email addresses (one per line, or
   separated by commas), choose the role, and select **Send invite**.
4. Each person gets an email with a link that works for 7 days. They choose
   their own name, username and password, and can then sign in. Until they do,
   they appear under **Pending invites** (KREW opens it after you send), where
   you can **Resend** the email (the earlier link stops working) or
   **Cancel invite**. A yellow banner says when an invite has expired.
5. Use **Set password** when a user needs a password reset. It also signs them
   out on every phone or computer, within a minute, so the old password stops
   working everywhere. Users can also change their password in **Your profile**,
   which signs out their other devices.
6. Use **Add email** (or **Change email**) to set the address a forgotten-password
   link goes to. People who joined by invite already have one. Check the address
   with the person first.
7. Change another user's role or suspend/restore access when required.
8. For a Project owner or Deployer who should also keep worker records up to
   date, tick **Can also edit workers** under their role.

You cannot change your own account through User access, and the last active
Admin cannot be suspended or removed.

#### Set up a project's team

1. Give the people involved the **Project owner** or **Deployer** role in
   **User access**.
2. Open the project in **Projects & sites**.
3. In the **Team** panel, choose the **Project owner**. Only accounts with that
   role are listed.
4. Under **Add a Deployer**, choose each person who will assign workers to this
   project, then select **Add Deployer**. Use **Remove** to take someone off.

The owner and each Deployer get a notification when you add them. Changing a
person's role removes their project rights straight away.

#### Review applications

1. Open **Applications** and review the submitted details.
2. Check the applicant's trade, experience, contact, location and availability.
3. Approve an application to create its linked worker record, or reject it
   when it does not meet current needs.
4. Preserve a clear, accurate decision history.

Approval is protected against duplicate worker creation.

#### Maintain workers

1. Open **Workers** or **Find workers** and search by name, skill or location.
2. Review the worker's information before editing.
3. Update contact details, location, skills or availability as needed.
4. Add or change the worker's photo, and record past jobs (see
   [Worker photos and past jobs](#worker-photos-and-past-jobs)).
5. Archive workers who are no longer active rather than deleting records.
6. To add many workers at once, use **Workers → More → Add many from a file** (see
   [Import workers from a spreadsheet](#import-workers-from-a-spreadsheet)).
7. Watch **Certifications expiring** on Home. KREW also sends a notification
   when a certification has 30 days left, 7 days left, and when it expires.

#### Manage projects and assignments

1. Use **Projects & sites** to create and maintain projects and their staffing
   requirements.
2. Use **Assignments** to propose, confirm, deploy, complete or cancel worker
   assignments.
3. Confirm worker availability and eligibility before assigning.
4. Record cancellation or dismissal reasons where required.
5. When you mark a job completed or dismiss a worker, KREW asks **Would you
   hire them again?** (see [Rehire notes](#rehire-notes)).

#### Maintain skills and review reports

- Use **Settings → Skills** to maintain the canonical skill names used by search and
  matching. Keep labels consistent and avoid unnecessary duplicates. It's laid out
  like User access: **All skills** has **Add skill**; **No parser words** (skills the
  message parser can only find by their exact name) and **Turned off** are under
  Needs attention. Open a skill with **Edit** to rename it, add or remove the words
  people use for it, or turn it off.
- Use **Reports** and exports to review workforce status and operational
  activity.

### Admin practices

- Assign the least-privileged role that lets each person do their job.
- Confirm availability before making an assignment.
- Preserve operational history; archive records rather than deleting them.
- Keep account creation and password resets secure.

## Contributor

Contributors maintain worker information and availability. They can use the
operational screens to review applications, projects and assignments, but
cannot make administrative decisions or change those records.

### Common tasks

#### Update a worker record

1. Open **Workers** and search for the worker.
2. Check the existing contact details, location, experience and skills.
3. Edit the worker's permitted profile fields and save.
4. Keep changes accurate and relevant to workforce operations.

Contributors can edit worker skills, but cannot manage the system-wide Skills
catalog. You can also add the worker's photo and past jobs; see
[Worker photos and past jobs](#worker-photos-and-past-jobs).

#### Update availability

1. Open **Update availability** or the worker's record.
2. Review the current availability status and dates.
3. Update the worker's availability details and save.
4. Make updates promptly so matching results reflect current information.

**Week plan.** In **Workers → Update availability → Week plan**, each worker has a row
for the week. Tap a day to change it: **Free**, then **Busy**, then **On leave**, then
back to not set. Each tap saves straight away. Use the arrows to move between weeks, and
**Copy last week** to repeat last week's plan (days you've already set are kept). Find
workers shows the plan for the job's start date, for example "✓ Free on Fri" or
"⚠ Busy on Fri".

#### Find workers

1. Open **Find workers**.
2. Filter by the required skill, location and other available criteria.
3. Review worker details and availability.
4. Share findings with the Admin responsible for project and assignment
   decisions.

### Contributor boundaries

Contributors cannot manage accounts or roles, approve or reject applications,
manage projects or assignments, administer the skill catalog, archive workers,
or export records. Escalate those tasks to an Admin.

## Project owner

Project owners request workers for the projects an Admin gave them. You decide
what each project needs; Deployers find and assign the workers.

### Common tasks

#### Request workers for your project

1. Open **Projects & sites**. It opens on **My projects**, which lists only the
   projects you own (use **All current** to see every project). Select your
   project. Your Home page also shows your projects and which are short of
   workers.
2. In **Staffing needs**, choose the **Skill**, enter how many **Workers
   needed**, and select **Add need**.
3. To change a number, edit it in the box beside the need and click outside
   the box. To drop a need nobody is assigned to yet, select its remove button.

There's no approval step. The project's Deployers and the Admins are notified
as soon as you add or change a need.

#### Follow progress

1. Open your project. Each staffing need shows how many workers are proposed,
   confirmed and deployed, and how many are still missing.
2. **Assigned workers** lists who is on the project now.
3. The bell tells you when workers are proposed, confirmed or deployed.

### Project owner boundaries

You can't edit the project's details, archive it, or choose its Deployers; ask
an Admin. You can't find, shortlist or assign workers; that's the Deployer's
job. You can view all other records, like a Viewer. If an Admin turned on
**Can also edit workers** for you, you can also add and update workers like a
Contributor.

## Deployer

Deployers find workers and assign them to the projects an Admin gave them.

### Common tasks

#### See what's needed

1. Open **Projects & sites**. It opens on **My projects**, which lists only the
   projects you deploy to (use **All current** to see every project). Your Home
   page also shows which of your projects are short of workers.
2. **Staffing needs** shows each skill and how many workers are still missing
   ("2 short"). The bell tells you when the owner adds or changes a need.

#### Find and propose workers

1. On a staffing need that's short, select **Find …** (for example **Find
   masons**). The search opens with the project's skill, location and start
   date filled in.
2. Review the matches. Use **Shortlist** to collect candidates, and **Record
   contact** after you call or message someone.
3. Select **Propose** for a worker who agrees. They're reserved for this project
   and can't be assigned elsewhere.

#### Move workers through the assignment

1. Open the project, or **Assignments**.
2. Use **Mark confirmed** once the worker confirms, **Mark deployed** when they
   start on site, and **Mark completed** when the work is done.
3. Use **Cancel assignment** or **Dismiss worker** when needed, and give the
   reason.
4. After **Mark completed** or **Dismiss worker**, answer **Would you hire them
   again?** (see [Rehire notes](#rehire-notes)).

### Deployer boundaries

You can only shortlist, record contact and assign on your own projects; on
other projects these buttons don't appear. You can't change staffing needs
(that's the owner's or an Admin's job), project details or teams. You can view
all other records, like a Viewer. If an Admin turned on **Can also edit
workers** for you, you can also add and update workers like a Contributor.

## Viewer

Viewers have read-only access to authorized operational records. Use this role
to review workforce information and status without changing records.

### Common tasks

#### Review workforce status

1. Open **Dashboard** for an operational overview.
2. Open **Reports** for a broader view of workforce status and activity.
3. Check when information was last updated before relying on it.

#### Search workers

1. Open **Find workers** or **Workers**.
2. Filter by skill, location or other available criteria. In **Workers**, you
   can pick several skills (workers must have all of them), sort the list, and
   open **More filters** for experience, availability date, assignment,
   daily rate, certification, language, travel, contact details and own tools.
3. Review worker details and availability for planning purposes.

#### Review work in progress

1. Open **Applications** to review intake and decision status.
2. Open **Projects & sites** to review projects and staffing requirements.
3. Open **Assignments** to review current work allocation.

### Viewer boundaries

Viewers cannot edit workers or availability, make application decisions, change
project or assignment state, manage accounts or skills, or export records.
Ask an Admin or Contributor to correct information or make an operational
change.

## Worker photos and past jobs

Anyone who can edit workers (Admin, Contributor, or a Project owner or Deployer
with **Can also edit workers**) can do the following on a worker's profile.

- **Photo:** select **Add photo** (or **Change photo**) and pick a JPG, PNG or
  WebP image. It's shrunk before upload, and any location data from the phone
  is removed. The photo shows on the profile and next to the worker's name in
  **Workers**, **Find workers** and shortlists. Select **Remove photo** to take
  it off. Only signed-in KREW users can see photos.
- **Past jobs:** in the **Past jobs** panel, select **Add past job** to record a
  site or project they worked on before KREW: company, location, role, dates
  and notes. Only the site or project name is required. Use **Edit** or
  **Remove** to change one.

The **Work history** panel lists the worker's KREW assignments automatically,
with each site, its dates and how many days they were on site.

## Years for each skill

Each skill a worker has can carry its own number of years.

- **Add or edit a worker:** in **Skills and experience**, choose each skill from
  the list and enter how many years they've done it. The first row is their
  main skill; use **Add another skill** for more. **Total years in
  construction** is still asked separately.
- **Applications:** the same rows appear when adding or editing an application.
  Workers applying through an apply link are asked "Ilang taon?" for each skill,
  and their longest one also fills in their overall experience.
- **Approving an application** copies each skill's years to the new worker.
- Years show next to each skill, for example **Mason · 5 yrs**, wherever a
  worker's skills are listed, and on the application's details.

Years are optional: a skill without years is still saved.

## Import workers from a spreadsheet

Anyone who can edit workers can add many at once from **Workers → More → Add many from a file**. Select **Download a sample file** for a list to fill in.

1. Choose a CSV file, or select the cells in Excel or Google Sheets (with the
   header row) and paste them into the box. For an Excel file, choose
   **File → Save As → CSV** first, or copy and paste the cells.
2. The first row must name the columns. KREW needs **Name** and **Skills** and
   also reads Phone, Email, City, Province, Experience, Availability, Available
   from, Daily rate, Own tools, Willing to travel, Languages, Certifications,
   Emergency contact and Notes. Filipino headers such as *Pangalan*, *Bayan* and
   *Trabaho* work too, and a file exported from **Reports** imports as it is.
3. Separate several skills with commas or semicolons. Skills are matched to the
   skill list, including the other words recorded for each skill in **Skills**.
4. Select **Check**. KREW marks each row **Ready**, **Already in KREW?** (with
   the reason, such as the same phone number) or in red when it can't be
   imported (no name, or no known skill). Rows that may already be in KREW start
   unticked.
5. Tick the rows you want and select **Import**. Imported workers show **Needs
   confirmation** until someone checks their availability.

At most 500 rows at a time.

## Rehire notes

When a job ends (**Mark completed** or **Dismiss worker**), the Admin or the
project's Deployer is asked **Would you hire them again?** Choose **Yes** or
**No** and add a short note if it helps. Keep it factual: everyone with access to
KREW can read it. **Skip for now** leaves it for later.

The answer shows in the worker's **Work history**, where the same people can
add or change it (**Would you hire again?** / **Change rehire note**), and next
to the worker's name in **Find workers**.

## Access and help

- Accounts must be active to use the system. If you cannot sign in, ask an
  Admin to check your account status.
- **Forgot your password?** On the sign-in page, select **Forgot your
  password?** and enter your username or email. If your account has an email,
  you get a link that works for 1 hour; choosing a new password signs you out on
  every other device. No email on your account? Ask an Admin to set a new
  password or to add your email.
- If a screen or action is unavailable, it may require a different role.
- For a data correction, approval, project or assignment change, contact a
  user with the appropriate role.
- Keep operational information accurate and use it only for workforce work.
