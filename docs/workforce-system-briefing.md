# BuildCrew Workforce: System Guide

This guide describes the files and workflows in the current BuildCrew project. There are two different operating setups in the folder: the **standalone browser demo** currently running, and an **optional Firebase/Node backend scaffold**. They are not currently connected to each other.

## 1. The short version

BuildCrew manages applicants, workers, project sites, worker deployments, user-access examples, system notifications, and reports.

In the current standalone demo:

- Open `workforce-frontend.html` to enter the dashboard directly. There is no login page.
- The HTML/CSS/JavaScript run without Firebase or the Node API.
- The JavaScript starts with example records from `workforce-frontend.js` and holds edits in memory.
- Reloading the page resets edits to the example data. The app does not use `localStorage` for persistence.
- User access, invitation, role, and status controls are only simulated in the current browser session. They do not create protected accounts.
- A static HTTP file server can serve the page locally. It does not provide an application API or save data.

The `workforce-backend/` folder contains separate server code that uses Firestore. The present frontend no longer calls that API or displays its login UI. Therefore, the Firebase backend scaffold should be treated as a separate, currently disconnected setup until the front and back ends are integrated again.

## 2. Main business workflow

```mermaid
flowchart TD
    A[Applicant added or application received] --> B[Review application]
    B -->|Reject| C[Application marked Rejected]
    B -->|Approve| D[Create worker profile]
    D --> E[Worker status Available]
    E --> F[Choose project and role]
    F --> G{Worker is Available and has no active assignment?}
    G -->|No| H[Worker is not offered for deployment]
    G -->|Yes| I[Create assignment: Proposed]
    I -->|Worker accepts| J[Confirmed]
    J -->|Work starts| K[Deployed]
    K -->|Work finishes| L[Completed]
    K -->|Dismiss worker| M[Cancelled / dismissed]
    I -->|Cancel proposal| M
    J -->|Cancel assignment| M
    L --> N[Return worker to Available]
    M --> N
    B --> O[Activity and notification history]
    I --> O
    J --> O
    K --> O
    L --> O
    M --> O
    D --> P[Reports and dashboard counts update]
    N --> P
    O --> P
```

### What each record means

| Record | Meaning | Main relationship |
| --- | --- | --- |
| Application | A candidate waiting for review | Approval creates a worker profile. |
| Worker | A person in the worker directory | Has skills, contact details, experience, and availability/status. |
| Project | A site that needs workers | Holds location, dates, skill/role needs, and target headcount. |
| Assignment | A worker's deployment history at a project | Connects one worker to one project, with role, dates, and lifecycle status. |
| Event | A human-readable record of an important action | Used for recent activity and deployment/dismissal history. |
| Notification | An alert entry for a system event | Current standalone implementation is in memory. |
| User | A workspace account/profile | Demo roles and status can be changed in-session; currently not authenticated. |

## 3. Worker availability and deployment rules

The frontend uses these core rules:

1. A worker is assignable only when their worker status is `Available`.
2. A worker is considered reserved if they have an assignment in `Proposed`, `Confirmed`, or `Deployed` status.
3. The assignment picker filters out workers who are unavailable or already reserved. If a worker's state changes after the picker opens, `saveAssignment()` checks again before creating the assignment.
4. A new assignment starts as `Proposed`.
5. The allowed status path is `Proposed → Confirmed → Deployed → Completed`, with cancellation allowed from Proposed, Confirmed, or Deployed.
6. Moving an assignment to `Confirmed` or `Deployed` checks that the worker is still available and has no other active assignment.
7. Moving the final active assignment to `Completed` or `Cancelled` returns that worker to `Available`. If another active assignment exists, the worker remains reserved.
8. Dismissing a worker from a project marks the assignment `Cancelled`; if they have no other active assignment, it makes them available again.

`activeAssignment()` in the frontend treats Proposed, Confirmed, and Deployed as active/reserving states. `workerReserved()` and `workerAssignable()` use that rule to protect the worker picker and save operation.

## 4. Frontend architecture (what is running now)

```mermaid
flowchart LR
    U[You in browser] --> H[workforce-frontend.html<br/>page elements and containers]
    H --> C[workforce-frontend.css<br/>theme and responsive layout]
    H --> J[workforce-frontend.js<br/>seed data, rendering, interactions]
    J --> D[(In-memory JavaScript object: db)]
    J --> N[Activity and notifications<br/>in the same memory]
    S[Static file server, optional] --> H
    J -. no API requests in standalone mode .-> X[No Node API / no Firestore]
```

### How the page starts

1. The browser loads `workforce-frontend.html`.
2. The HTML loads `workforce-frontend.css` for styling and `workforce-frontend.js` for behavior.
3. The JavaScript clones its built-in `seed` object into `db` so that UI edits do not modify the source seed object.
4. `render()` fills the `#page` element with the current screen (Overview at startup).
5. `syncCurrentUser()` refreshes the avatar/name/role labels from the demo user records. It does not sign anyone in.
6. `syncNotifications()` updates the notification badge and visible notification panel.
7. User actions mutate `db`, then call `render()` or update a specific section. The current `save()` function intentionally does nothing, so a reload starts again from the seed.

## 5. File and folder structure

```text
outputs/
├── workforce-frontend.html       Browser page skeleton; loads CSS and JS
├── workforce-frontend.css        Colors, typography, cards, tables, charts, layout, breakpoints
├── workforce-frontend.js         Demo data, page rendering, workflow logic, forms, notifications
├── workforce-system-briefing.md  This system and workflow guide
├── firebase-client.js             Firebase Web SDK configuration scaffold; unused by current UI
├── firebase.json                  Firebase Hosting, Cloud Functions, Firestore rules/deploy mapping
├── start-buildcrew.ps1            Windows launcher for the Firebase-backed Node server
├── buildcrew-firebase-ready.zip   Previously packaged Firebase/backend build; check bundle before use
├── workforce-frontend-files.zip   Earlier frontend-only package; may predate latest changes
└── workforce-backend/
    ├── server.mjs                 Node HTTP handler, auth/session/API, Firestore reads and writes
    ├── dev-server.mjs              Starts the Node HTTP server on 127.0.0.1:4173
    ├── functions.mjs               Wraps the API handler as Firebase HTTPS Cloud Function
    ├── firestore.rules             Denies direct browser reads/writes to Firestore
    ├── seed.json                   Initial sample content for a new Firestore workspace
    ├── store.json                  Private historical migration input; not used by normal runtime
    ├── migrate-firestore.mjs       One-time importer from store.json into Firestore
    ├── package.json                Backend dependencies and npm commands
    ├── package-lock.json           Exact dependency versions
    ├── README.md                   Firebase setup, backend instructions, and security notes
    └── node_modules/               Installed packages; generated by npm, do not edit manually
```

The backend folder may contain `.env`, credential files, or installed packages on your machine even though they are not listed above. Keep Firebase service-account credentials and `.env` values private. Do not put them in a public download or frontend JavaScript.

## 6. Frontend functions (in `workforce-frontend.js`)

### Shared state, formatting, and navigation

| Function | Purpose |
| --- | --- |
| `esc(value)` | Escapes HTML-sensitive characters before user/data values are inserted into rendered markup. |
| `initials(name)` | Produces the short avatar initials. |
| `worker(id)`, `project(id)` | Finds a worker/project record by ID in `db`. |
| `skillTags(skills)` | Builds skill chips for a list. |
| `activeAssignment(a)` | Returns whether an assignment is Proposed, Confirmed, or Deployed. |
| `workerReserved(id)` | Checks whether a worker has an active assignment. |
| `workerAssignable(worker)` | Requires Available status and no active assignment. |
| `pill(status)` | Renders a status badge with color based on status. |
| `save()` | No-op in standalone mode; mutations remain only in memory. |
| `log(text)` | Adds an event and notification in memory, then refreshes the notification badge/panel. |
| `toast(text)` | Shows a short-lived confirmation message. |
| `syncNotifications()` / `notificationMarkup()` | Update and render the alert list and unread count. |
| `toggleNotifications()` / `markNotificationsRead()` | Open/close notifications and mark the in-memory notifications read. |
| `go(page)` | Changes the selected screen, updates navigation and breadcrumb, then renders. |
| `activeUser()` / `syncCurrentUser()` | Read the selected demo profile and update names, avatars, role labels, and admin-only navigation. This is display logic, not authentication. |
| `render()` | Chooses the screen renderer for the current page and refreshes shared labels/badges. |

### Screens and display helpers

| Function | Purpose |
| --- | --- |
| `overview()` | Computes availability and dashboard totals, then renders summary cards, available workers, staffing, and recent activity. |
| `availableRows(list)`, `siteRow(project)` | Render reusable table rows and project staffing summaries. |
| `dashFilter()` | Filters the Overview available-worker list by name, skill, or location. |
| `workersPage()` / `workerRows(list)` | Render the worker directory, filters, and CSV export control. |
| `filterWorkers()` / `allSkills()` | Apply directory filters and collect the skills available for dropdowns. |
| `applicationsPage()` | Render applications and status tabs. |
| `projectsPage()` | Render project/site cards, staffing levels, needs, details, and assignment entry points. |
| `assignmentsPage()` | Render assignment history and only the valid next-state choices. |
| `assignmentNextStates(status)` | Defines legal next assignment statuses. |
| `reportsPage()` | Calculates skill counts and creates the illustrative multi-line skill chart, project staffing summary, recruitment pipeline, and deployment/dismissal history. Historical chart points are illustrative; the latest value is the current count. |
| `focusSkill(index)` | Highlights one chart series when a user focuses or hovers over its legend item. |

### Editing, review, assignment, and project actions

| Function | Purpose |
| --- | --- |
| `openModal(content, wide)` / `closeModal()` | Show or close the shared dialog. |
| `openWorker(id)` / `saveWorker(id)` / `viewWorker(id)` | Add/edit a worker, validate/save fields into `db`, and display the worker biodata. |
| `openApplication()` / `saveApplication()` | Add an application record. |
| `reviewApplication(id)` / `decideApplication(id, status)` | Review an application and record a decision. |
| `approveApplication(id)` | Marks the application approved and creates the corresponding available worker profile. |
| `openProject()` / `saveProject()` / `editProject(id)` / `updateProject(id)` | Create or update project/site information. |
| `viewProject(id)` / `projectDetailPage()` | Open project details and show assigned workers and related project actions. |
| `deleteProject(id)` | Confirms and removes a project plus its assignment records from this in-memory demo. |
| `dismissWorker(assignmentId)` | Cancels a worker's active assignment on the project and returns the worker to Available when no other active assignment exists. |
| `openAssignment(projectId)` | Opens the deployment form, optionally preselecting a project. |
| `refreshWorkerOptions()` | Builds the worker dropdown from available, unreserved workers matching the requested skill. |
| `saveAssignment()` | Validates project/role/worker, rechecks availability, creates an assignment in Proposed state, and logs activity. |
| `updateAssignment(id, status)` | Enforces allowed status transitions and updates worker availability on completion/cancellation. |
| `exportWorkers()` | Downloads the currently available worker data as a CSV file. |

### Profile and user-access demo actions

| Function | Purpose |
| --- | --- |
| `openProfile()` / `saveProfile()` | Show and update the current demo user's profile in memory. |
| `usersPage()` | Display demo users with search/role/status filters and admin-only controls. |
| `openUserForm()` / `addUser()` | Add an invited demo user. No email is sent and no server account is created. |
| `setUserRole(id, role)` | Update a demo user's displayed role for the current session. |
| `toggleUser(id)` | Switch a demo user's displayed status between Active and Inactive. |
| `openManagedUser(id)` | Show a demo account summary. |

## 7. Current click paths

### Applications to workers

1. Open **Applications**.
2. Use the status tabs to find New or Under review items.
3. Open **Review** and approve or reject.
4. Approval creates a worker profile in **Workers**, initially Available, using applicant details such as name, role, phone, skills, experience, and location.
5. Rejection keeps the application as a historical rejected record and does not add a worker.

### Workers to projects

1. Open **Projects & Sites** and choose **Assign worker** or open **Assignments** and choose **Create assignment**.
2. Select a project and enter a role or matching skill.
3. The worker dropdown contains workers who are Available and not reserved by an active assignment.
4. Submit to create a Proposed assignment.
5. Move the assignment through Confirmed, then Deployed as work progresses.
6. Mark Completed or Cancelled, or dismiss the worker from the project's worker list. The worker returns to Available if no other Proposed, Confirmed, or Deployed assignment remains.

### Reports and notifications

- Reports are computed from the current arrays in `db`; there is no separate analytics service.
- `log()` feeds recent activity, deployment/dismissal history, and notifications.
- Marking notifications read only changes the current in-memory notification records.

## 8. Optional Firebase/backend architecture in the source tree

This is the design of the backend code, **not the active path of the current no-login frontend**:

```mermaid
flowchart LR
    Browser[Browser frontend] -->|HTTP /api requests with session cookie| Node[Node API: server.mjs]
    Node -->|Firebase Admin SDK| Firestore[(Cloud Firestore)]
    Local[dev-server.mjs] --> Node
    Hosting[Firebase Hosting] --> Static[HTML, CSS, JavaScript]
    Hosting -->|/api/** rewrite| Function[Cloud Function: functions.mjs]
    Function --> Node
    Rules[firestore.rules] -. denies direct client access .-> Browser
```

In the backend implementation, `server.mjs` initializes the Firestore connection before handling requests. It loads the workspace, user documents, and notifications into a process memory cache, then persists updates to Firestore. The browser should call the Node API; the Admin SDK is trusted server-side and bypasses Firestore Rules. This makes server-side authorization checks essential.

### Backend data layout

| Firestore location | Intended data |
| --- | --- |
| `buildcrew/workspace` | One workspace document containing worker, application, project, assignment, and event arrays. |
| `buildcrew_users/{userId}` | User profile, role/status, and password hash/salt; API responses remove secret fields. |
| `buildcrew_notifications/{notificationId}` | Activity notification content and read state. |
| `buildcrew_sessions/{sha256-of-token}` | Session user ID and expiry. The browser cookie contains the random token; Firestore stores its digest as the document ID. |
| `buildcrew_meta/setup` | One-time record that claims first-administrator setup. |

The rules in `firestore.rules` deny direct client access to all Firestore documents. Authorization is intended to happen in `server.mjs` according to the current account role.

### Backend API routes implemented in `server.mjs`

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/health` | GET | Reports that the API handler is available. |
| `/api/auth/signup` | POST | Creates the initial Administrator using a bootstrap secret, or completes an invited account using its invite code; hashes password and starts a session. |
| `/api/auth/login` | POST | Checks password hash, account status, rate limit, logs sign-in, and issues a session cookie. |
| `/api/auth/session` | GET | Returns the current session's public user profile. |
| `/api/auth/logout` | POST | Logs out and removes the stored session. |
| `/api/state` | GET | Reads workspace records for an authenticated user. |
| `/api/state` | PUT | Saves allowed workspace arrays based on role. Administrator can update workers/applications/projects/assignments; Project manager and Recruiter roles have narrower writes; Viewer is read-only. |
| `/api/activity` | POST | Adds activity and notification records. |
| `/api/notifications` | GET | Lists notifications with per-user read state. |
| `/api/notifications/read` | PATCH | Marks notifications read for the signed-in user. |
| `/api/profile` | PATCH | Updates the signed-in user's profile fields. |
| `/api/users` | GET | Lists user accounts for an Administrator. |
| `/api/users` | POST | Creates an invitation and returns its one-time invite token to the Administrator. |
| `/api/users/{userId}` | PATCH | Changes role/status, while protecting the last active Administrator and preventing self-suspension. |

### Backend helper functions

| Function | Purpose |
| --- | --- |
| `initialize()` | Requires Firebase project credentials, opens Firestore, loads collections, or seeds an empty database. |
| `persist()` | Serializes writes and saves workspace/users/notifications to Firestore in batches. |
| `body(req)` | Reads a request body with a size limit and parses JSON. |
| `addActivity(text, actor)` | Adds the event and notification records used by activity feeds. |
| `cookieToken(req)` / `userFor(req)` | Extract and validate the session token, expiry, account, and Active status. |
| `setSession()` / `clearSession()` | Create/remove random server sessions and set/expire HttpOnly cookies. |
| `rateLimited(req)` | Limits repeated auth attempts in the current process memory. |
| `claimInitialAdmin(user)` | Uses a Firestore transaction to ensure only one first-admin setup can be claimed. |
| `handleApi(req, res, url)` | Applies origin checks and routes API requests, including role checks and workflow validation. |
| `serve(req, res)` | Routes `/api/*` to the API; serves only allowlisted frontend files for other GET/HEAD requests. |
| `handler(req, res)` | Adds security headers, waits for Firebase initialization, then calls `serve()`. Exported for the Cloud Function. |

## 9. Firebase/deployment files

- `firebase.json` tells Firebase Hosting which files to publish, rewrites `/api/**` to the Cloud Function in `asia-southeast1`, and points Firebase to the Firestore rules.
- `functions.mjs` exports the HTTP API as a Firebase HTTPS Function. The configuration sets `maxInstances: 1` and declares the administrator bootstrap secret.
- `dev-server.mjs` starts `server.mjs` on `127.0.0.1:4173`. It is the **Node backend server**, not the Python static server currently serving the demo.
- `start-buildcrew.ps1` checks for Node.js 22+, `.env`, a Firebase project ID, Google Application Default Credentials via a service-account file path, and the first-admin bootstrap code, then starts `npm start`.
- `migrate-firestore.mjs` is a one-time importer for existing `store.json` data; it deliberately stops if target BuildCrew Firestore data already exists.
- `seed.json` is used to initialize a Firestore database that has no BuildCrew records.
- `firebase-client.js` contains the public Firebase Web SDK config scaffold. The current frontend does not load it, and the backend accesses Firestore through Firebase Admin SDK instead.
- `package.json` defines Node 22 and scripts (`npm start`, `npm run migrate:firestore`). `package-lock.json` pins dependency versions.
- `workforce-backend/README.md` has backend setup steps and security caveats. Treat it as describing the backend scaffold, not the running standalone demo.

## 10. Run modes and what they require

### Standalone demo (current)

- Open `workforce-frontend.html` or serve the `outputs` folder with a static file server.
- No database credentials, Node API, login, or network database is needed.
- Every edit is temporary and resets on reload.
- Do not use it to manage real accounts or sensitive worker records; the UI is not protected by authentication.

### Firebase-backed setup (separate scaffold)

- Requires a configured Firebase project, Firestore, Firebase CLI for deployment, Node.js 22+, and server-side credentials/configuration described in `workforce-backend/README.md`.
- The backend source implements its own password/session authentication; Firebase Authentication is not integrated.
- The Firebase backend source is not automatically reconnected by merely loading the current frontend. Its UI/API integration needs to be restored deliberately before using the full-stack flow.
- Firestore Rules deny client access, and the backend uses Admin SDK. Never expose a service-account key in browser code.

## 11. Useful debugging order

For the standalone demo:

1. Confirm HTML, CSS, and JS are in the same `outputs` folder.
2. Open the page and look for JavaScript errors in the browser console if the main view is blank.
3. Check that `workforce-frontend.js` loads after the HTML elements exist (`defer` is set on the script).
4. Remember that a reload resets all changes. This is expected in standalone mode.

For the optional backend:

1. Start with `outputs/workforce-backend/README.md` and check Node.js version/configuration.
2. The backend does not start unless `FIREBASE_PROJECT_ID` and Google credentials are configured.
3. Use `/api/health` to check the API process after it starts.
4. Check the server terminal for Firestore initialization errors.
5. Verify Firebase project ID, service-account/runtime IAM permissions, Firestore existence, Hosting rewrite, and Firestore rules.
6. Remember that the current frontend is standalone and does not call those endpoints; backend health alone will not reconnect the UI.

## 12. Key terms

- **Seed data:** Example records copied into the browser's in-memory `db` on every standalone page load.
- **In-memory:** Data kept only in the currently running page; it disappears on reload or when the page is closed.
- **Static server:** Sends HTML/CSS/JavaScript files to the browser. It does not authenticate users, expose `/api` endpoints, or persist records.
- **Backend/API server:** Accepts application requests, validates identity/roles, and reads/writes a database.
- **Firestore:** Firebase's hosted document database. In the backend scaffold, it is accessed through the trusted server using the Admin SDK.
- **Session cookie:** In the backend scaffold, a browser cookie identifies a server-side session. It is not used by the current standalone interface.
- **Assignment reservation:** Proposed, Confirmed, and Deployed assignments reserve a worker so the worker cannot be deployed twice at once.
