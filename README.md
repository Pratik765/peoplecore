# PeopleCore

PeopleCore is a human resources workspace for employees, HR teams, and administrators. Employees can manage their profiles, record attendance, request leave, and view payslips. HR and admins can review onboarding and leave requests, manage payroll records, and publish announcements. A standalone AI service answers questions about the signed-in user's leave history today. The roadmap extends it across the HR workspace.

## Table of contents

- [Features and roles](#features-and-roles)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Repository structure](#repository-structure)
- [Backend service reference](#backend-service-reference)
- [Frontend guide](#frontend-guide)
- [Local setup and configuration](#local-setup-and-configuration)
- [End-to-end walkthrough](#end-to-end-walkthrough)
- [Testing and troubleshooting](#testing-and-troubleshooting)

## Features and roles

The backend defines three roles. The frontend uses them to decide what to show, and protected API handlers apply their own session, role, or ownership checks.

| Workflow | EMPLOYEE | HR | ADMIN |
| --- | --- | --- | --- |
| Profile, personal attendance, leave history, payslips, notifications | Own records | Own records | Own records |
| Read company announcements | Yes | Yes | Yes |
| Browse employee directory and review registrations | — | Yes | Yes |
| Review company leave requests and attendance | — | Yes | Yes |
| Configure salary structures and generate payslips | — | Yes | Yes |
| Publish, edit, delete, and pin announcements | — | Yes | Yes |
| Open the subscription screen | — | Direct URL | Sidebar or direct URL |
| Ask AI about personal leave using the direct API | Yes | Yes | Yes |

This matrix describes the supported workflows. The [service reference](#backend-service-reference) identifies legacy routes and handlers with broader access. The subscription distinction comes from the shared HR/admin route guard and the admin-only sidebar link.

## Tech stack

| Layer | Implementation |
| --- | --- |
| Frontend | React 19, React Router 7, Redux Toolkit 2, Tailwind CSS 4, Lucide icons |
| Backend | Node.js, CommonJS, Express 4 and 5 |
| Persistence | MongoDB via Mongoose, with separate databases for the services that own records |
| Authentication | bcryptjs password hashing, HS256 JWT in an HttpOnly cookie, Express role middleware |
| Service communication | HTTP, native Fetch, and `http-proxy-middleware` at the edge |
| Integrations | Gmail via Nodemailer, Google Gemini via `@google/genai`, optional Razorpay order creation |
| Tooling | npm lockfiles, Vite 7, ESLint, nodemon in development |
| API documentation | Route tables below. No tracked Swagger or OpenAPI definition. |
| Runtime | Local Node.js processes and MongoDB. No tracked Docker, Compose, or Spring Boot configuration. |

## Architecture

```mermaid
flowchart TB
    subgraph Client["Browser"]
        User["Employee, HR, or admin"] --> React["React SPA :5173"]
    end
    subgraph Edge["HTTP entry point"]
        GW["Express gateway :5000"]
    end
    subgraph Services["Node.js services"]
        Auth["Auth :5001"]
        Admin["Admin :5002"]
        OTP["OTP :5003"]
        Profile["User :5004"]
        Notify["Notification :5005"]
        Leave["Leave :5006"]
        Attend["Attendance :5007"]
        Pay["Payroll :5008"]
        AI["AI :5009"]
    end
    subgraph Mongo["Local MongoDB :27017"]
        DAuth[("pc_auth_db")]
        DAdmin[("pc_admin_db")]
        DOtp[("pc_otp_db")]
        DUser[("pc_user_db")]
        DNote[("pc_notification_db")]
        DLeave[("pc_leave_db")]
        DAttend[("pc_attendance_db")]
        DPay[("pc_payroll_db")]
    end
    subgraph Providers["External providers"]
        Gmail["Gmail SMTP"]
        Gemini["Gemini API"]
        Razorpay["Razorpay Orders API"]
    end
    React -->|"HTTP /pc/* and session cookie"| GW
    GW -->|/pc/auth| Auth
    GW -->|/pc/admin| Admin
    GW -->|/pc/otp| OTP
    GW -->|/pc/user| Profile
    GW -->|/pc/notification| Notify
    GW -->|/pc/leave| Leave
    GW -->|/pc/attendance| Attend
    GW -->|/pc/payroll| Pay
    Auth --- DAuth
    Admin --- DAdmin
    OTP --- DOtp
    Profile --- DUser
    Notify --- DNote
    Leave --- DLeave
    Attend --- DAttend
    Pay --- DPay
    AI -.->|"Current startup connection"| DLeave
    Auth -->|"HTTP create profile"| Profile
    Admin -->|"HTTP account decision"| Auth
    Admin -->|"HTTP profiles and account decisions"| Profile
    Admin -->|"HTTP notifications"| Notify
    Leave -->|"HTTP users and reviewers"| Profile
    Leave -->|"HTTP notifications"| Notify
    Attend -->|"HTTP employee data"| Profile
    Pay -->|"HTTP employee data"| Profile
    AI -->|"HTTP GET /leaves/my"| Leave
    OTP -->|"SMTP"| Gmail
    Pay -->|"HTTPS optional order creation"| Razorpay
    AI -->|"HTTPS generateContent"| Gemini
```

The SPA calls `http://localhost:5000`. The gateway strips the matching `/pc/<service>` prefix and proxies the remaining path, so `/pc/leave/leaves/my` reaches `/leaves/my`. The services handle validation, authorization, and database access. Auth and User store the same employee ObjectId in their respective collections. Several other services use it as an employee or notification recipient ID.

AI has a direct HTTP entry point. It opens a connection to the leave database at startup, but the chat handler reads leave data through the Leave service. Gateway and browser integration for AI are pending.

```mermaid
sequenceDiagram
    actor Employee
    participant UI as React SPA
    participant GW as API gateway
    participant Auth as Auth service
    participant ADB as pc_auth_db
    participant Leave as Leave service
    participant LDB as pc_leave_db

    Employee->>UI: Sign in
    UI->>GW: POST /pc/auth/login
    GW->>Auth: POST /login
    Auth->>ADB: Look up account by email
    ADB-->>Auth: User record and password hash
    Auth->>Auth: Check active status and password, sign JWT
    Auth-->>GW: 200, user JSON and Set-Cookie
    GW-->>UI: Browser stores HttpOnly peoplecore_session
    Employee->>UI: Open My Leaves
    UI->>GW: GET /pc/leave/leaves/my with cookie
    GW->>Leave: GET /leaves/my with cookie
    Leave->>Leave: Verify JWT and read userId
    Leave->>LDB: Find leaves for employeeId
    LDB-->>Leave: Personal leave records
    Leave-->>GW: 200 and JSON array
    GW-->>UI: Render the leave list
```

Login issues a one-day cookie with `SameSite=Lax`, path `/`, and `Secure` when Auth runs with `NODE_ENV=production`. React restores the session via `/pc/auth/session` before rendering protected routes. HR/admin handlers check `req.user.role` after JWT verification.

## Repository structure

```text
peoplecore/
├── backend/
│   ├── api-gateway/
│   ├── auth-service/
│   ├── admin-service/
│   ├── otp-service/
│   ├── user-service/
│   ├── notification-service/
│   ├── leave-service/
│   ├── attendance-service/
│   ├── payroll-service/
│   ├── ai-service/
│   └── session.js               Shared JWT and browser request policy
├── frontend/peoplecore/
│   ├── src/                     Pages, routes, components, API modules, store
│   ├── vite.config.js
│   └── eslint.config.js
├── docs/interview-preparation/
├── start-all.js
└── README.md
```

## Backend service reference

Each service starts from its own `index.js` and publishes `GET /health`. Run a service individually with `npm --prefix backend/<directory> start` from the repository root. Attendance, Notification, and AI also define `dev`. The gateway and the other services started with nodemon use it in their `start` scripts.

| Service | Directory | Framework | Port | Gateway prefix | Default datastore | Responsibility |
| --- | --- | --- | ---: | --- | --- | --- |
| Gateway | [api-gateway](backend/api-gateway) | Express 5 | 5000 | N/A | N/A | Proxy, CORS, browser origin checks |
| Auth | [auth-service](backend/auth-service) | Express 5 | 5001 | `/pc/auth` | `pc_auth_db` | Credentials and sessions |
| Admin | [admin-service](backend/admin-service) | Express 5 | 5002 | `/pc/admin` | `pc_admin_db` | Directory, onboarding, announcements |
| OTP | [otp-service](backend/otp-service) | Express 5 | 5003 | `/pc/otp` | `pc_otp_db` | Email verification codes |
| User | [user-service](backend/user-service) | Express 5 | 5004 | `/pc/user` | `pc_user_db` | Employee profiles |
| Notification | [notification-service](backend/notification-service) | Express 4 | 5005 | `/pc/notification` | `pc_notification_db` | In-app messages |
| Leave | [leave-service](backend/leave-service) | Express 4 | 5006 | `/pc/leave` | `pc_leave_db` | Leave requests and reviews |
| Attendance | [attendance-service](backend/attendance-service) | Express 4 | 5007 | `/pc/attendance` | `pc_attendance_db` | Check-ins, check-outs, and stats |
| Payroll | [payroll-service](backend/payroll-service) | Express 4 | 5008 | `/pc/payroll` | `pc_payroll_db` | Salary structures, payslips, payment orders |
| AI | [ai-service](backend/ai-service) | Express 5 | 5009 | N/A | `pc_leave_db` (startup connection) | Authenticated leave Q&A via Gemini |

**Access terms** — Public requires no session. Session requires a valid cookie. HR/Admin additionally requires one of those two roles. Internal describes the intended service caller. The current broad gateway proxies can also route to `/internal/*`, and those handlers lack their own session checks. Treat this setup as local development until the internal boundary and legacy access checks are hardened.

### API gateway

[Entry point](backend/api-gateway/index.js). Applies shared browser origin checks and proxies requests over HTTP. There is no datastore. The service receiving the request verifies sessions on protected routes. A proxy connection error returns `502`.

**Environment** — `PORT` (5000), `FRONTEND_ORIGINS`, `NODE_ENV`, and the eight backend URL overrides listed under [configuration](#local-setup-and-configuration).

| Method | Service path | Gateway path | Access | Purpose |
| --- | --- | --- | --- | --- |
| GET | `/health` | `/health` | Public | Gateway status |
| Any | — | `/pc/<service>/*` | Per service | Forward the HTTP method, remaining path, body, and cookie to the mapped service |

### Auth

[Entry point](backend/auth-service/index.js). Owns credentials in `users`. Registration hashes the password, creates a `PENDING` account, and posts a profile with the same ID to User. Admin calls the internal decision routes to set `ACCEPTED` or `REJECTED`. Login requires an active, accepted account.

**Environment** — `PORT` (5001), `MONGO_URI`, `JWT_SECRET`, `FRONTEND_ORIGINS`, `NODE_ENV`, `USER_SERVICE_URL`.

| Method | Service path | Gateway path | Access | Purpose |
| --- | --- | --- | --- | --- |
| GET | `/health` | `/pc/auth/health` | Public | Service status |
| POST | `/register` | `/pc/auth/register` | Public | Create a pending account |
| POST | `/login` | `/pc/auth/login` | Public | Validate credentials and issue the session cookie |
| GET | `/session` | `/pc/auth/session` | Session | Recheck account state and return profile fields |
| POST | `/logout` | `/pc/auth/logout` | Public | Expire the browser cookie with `204` |
| GET | `/profile/:id` | `/pc/auth/profile/:id` | Public legacy | Read the auth record. This handler is unguarded and requires review before deployment |
| PUT | `/internal/users/:id/approve` | `/pc/auth/internal/users/:id/approve` | Internal · Admin | Set role and accept account |
| PUT | `/internal/users/:id/reject` | `/pc/auth/internal/users/:id/reject` | Internal · Admin | Reject account |

### Admin

[Entry point](backend/admin-service/index.js). Owns `announcements`, with `INFO`, `URGENT`, or `EVENT` priority, a pinned flag and poster metadata. Reads directory and pending profiles from User, forwards decisions to both Auth and User, and posts notifications with the request's session cookie.

**Environment** — `PORT` (5002), `MONGO_URI`, `JWT_SECRET`, `FRONTEND_ORIGINS`, `NODE_ENV`, `AUTH_SERVICE_URL`, `USER_SERVICE_URL`, `NOTIFICATION_SERVICE_URL`.

| Method | Service path | Gateway path | Access | Purpose |
| --- | --- | --- | --- | --- |
| GET | `/health` | `/pc/admin/health` | Public | Service status |
| GET | `/users` | `/pc/admin/users` | HR/Admin | List employee profiles |
| GET | `/account-approval` | `/pc/admin/account-approval` | HR/Admin | List pending registrations |
| PUT | `/approve-user/:id` | `/pc/admin/approve-user/:id` | HR/Admin | Approve and assign a role |
| PUT | `/reject-user/:id` | `/pc/admin/reject-user/:id` | HR/Admin | Reject a registration |
| GET | `/announcements` | `/pc/admin/announcements` | Session | List announcements |
| POST | `/announcements` | `/pc/admin/announcements` | HR/Admin | Publish an announcement |
| PUT | `/announcements/:id` | `/pc/admin/announcements/:id` | HR/Admin | Edit an announcement |
| DELETE | `/announcements/:id` | `/pc/admin/announcements/:id` | HR/Admin | Delete an announcement |
| PUT | `/announcements/:id/pin` | `/pc/admin/announcements/:id/pin` | HR/Admin | Toggle the pinned flag |

### OTP

[Entry point](backend/otp-service/index.js). Stores codes and expiration times in `otps`. The controller creates a five-minute code and sends it via Gmail SMTP. Verification matches the submitted email and code and removes the email's codes on success. No downstream PeopleCore API call follows verification.

**Environment** — `PORT` (5003), `MONGO_URI`, and `EMAIL_USER` plus `EMAIL_PASS` for sending via Gmail. Use `sender@example.com` and a placeholder for the Gmail app password in examples.

| Method | Service path | Gateway path | Access | Purpose |
| --- | --- | --- | --- | --- |
| GET | `/health` | `/pc/otp/health` | Public | Service status |
| POST | `/send` | `/pc/otp/send` | Public | Accept `email`, store and email a code |
| POST | `/verify` | `/pc/otp/verify` | Public | Accept `email` and `otp`, return `200` or `400` for an invalid or expired code |

### User

[Entry point](backend/user-service/index.js). Owns profile records in its own `users` collection. Auth creates the profile, Admin synchronizes account decisions, and Leave, Attendance and Payroll read profiles by ID or list them. User has no outbound service dependency.

**Environment** — `PORT` (5004), `MONGO_URI`, `JWT_SECRET`, `FRONTEND_ORIGINS`, `NODE_ENV`.

| Method | Service path | Gateway path | Access | Purpose |
| --- | --- | --- | --- | --- |
| GET | `/health` | `/pc/user/health` | Public | Service status |
| GET | `/user/me` | `/pc/user/user/me` | Session | Read profile using the session user ID |
| PUT | `/user/update` | `/pc/user/user/update` | Session | Update profile fields. The current handler accepts a body ID and lacks a separate ownership check |
| POST | `/internal/users` | `/pc/user/internal/users` | Internal · Auth | Create a profile using the Auth ID |
| PUT | `/internal/users/:id/approve` | `/pc/user/internal/users/:id/approve` | Internal · Admin | Accept a profile and update its role |
| PUT | `/internal/users/:id/reject` | `/pc/user/internal/users/:id/reject` | Internal · Admin | Reject a profile |
| GET | `/internal/users/:id` | `/pc/user/internal/users/:id` | Internal | Read a profile by ID |
| GET | `/internal/users` | `/pc/user/internal/users` | Internal | List profiles, optionally filtered by `role` and `status` |

### Notification

[Entry point](backend/notification-service/index.js). Owns `notifications`, keyed by recipient `userId`, and tracks read state. Admin and Leave submit events with the initiating user's cookie. Recipient-scoped read and delete handlers use the verified session ID; creation currently checks for a session and required fields.

**Environment** — `PORT` (5005), `MONGO_URI`, `JWT_SECRET`, `FRONTEND_ORIGINS`, `NODE_ENV`.

| Method | Service path | Gateway path | Access | Purpose |
| --- | --- | --- | --- | --- |
| GET | `/health` | `/pc/notification/health` | Public | Service status |
| GET | `/notifications` | `/pc/notification/notifications` | Session | List your notifications |
| GET | `/notifications/unread-count` | `/pc/notification/notifications/unread-count` | Session | Return `{ count }` |
| PUT | `/notifications/read-all` | `/pc/notification/notifications/read-all` | Session | Mark all of yours read |
| DELETE | `/notifications/clear-all` | `/pc/notification/notifications/clear-all` | Session | Delete all of yours |
| PUT | `/notifications/:id/read` | `/pc/notification/notifications/:id/read` | Session · recipient | Mark one read |
| DELETE | `/notifications/:id` | `/pc/notification/notifications/:id` | Session · recipient | Delete one |
| POST | `/notifications` | `/pc/notification/notifications` | Session · intended for services | Create an event for a recipient |

### Leave

[Entry point](backend/leave-service/index.js). Owns `leaves`. Requests have a MongoDB ID, an `lrid`, and an `employeeId`. Creation records `PENDING` and computes inclusive calendar days from the dates. Review sets `APPROVED` or `REJECTED` and saves reviewer metadata. Leave reads profiles and reviewer lists from User and sends events to Notification.

**Environment** — `PORT` (5006), `MONGO_URI`, `JWT_SECRET`, `FRONTEND_ORIGINS`, `NODE_ENV`, `USER_SERVICE_URL`, `NOTIFICATION_SERVICE_URL`.

| Method | Service path | Gateway path | Access | Purpose |
| --- | --- | --- | --- | --- |
| GET | `/health` | `/pc/leave/health` | Public | Service status |
| POST | `/leaves` | `/pc/leave/leaves` | Session | Submit a request with dates and a remark |
| GET | `/leaves/my` | `/pc/leave/leaves/my` | Session | List leave for the session user |
| GET | `/leaves/all` | `/pc/leave/leaves/all` | HR/Admin | List company-wide leave |
| PUT | `/leaves/:id/approve` | `/pc/leave/leaves/:id/approve` | HR/Admin | Approve by MongoDB ID |
| PUT | `/leaves/:id/reject` | `/pc/leave/leaves/:id/reject` | HR/Admin | Reject by MongoDB ID |
| DELETE | `/leaves/:id` | `/pc/leave/leaves/:id` | Owner or HR/Admin | Delete by MongoDB ID or request ID |
| GET | `/api1/leaverequest/getById` | `/pc/leave/api1/leaverequest/getById` | Session · legacy | List by employee filter. Uses a legacy path with weaker scoping |
| DELETE | `/api1/leaverequest/delete` | `/pc/leave/api1/leaverequest/delete` | Session · legacy | Delete by request ID through the legacy handler |

### Attendance

[Entry point](backend/attendance-service/index.js). Owns `attendances`, with a unique record per employee and date. Check-in uses the server's local date, and checkout stores hours and can classify the record as `HALF_DAY`. The model also defines `PRESENT`, `LATE`, and `ABSENT`. User supplies employee metadata and counts. No payroll write occurs here.

**Environment** — `PORT` (5007), `MONGO_URI`, `JWT_SECRET`, `FRONTEND_ORIGINS`, `NODE_ENV`, `USER_SERVICE_URL`.

| Method | Service path | Gateway path | Access | Purpose |
| --- | --- | --- | --- | --- |
| GET | `/health` | `/pc/attendance/health` | Public | Service status |
| POST | `/attendance/checkin` | `/pc/attendance/attendance/checkin` | Session | Start today's record |
| PUT | `/attendance/checkout` | `/pc/attendance/attendance/checkout` | Session | Close today's record |
| GET | `/attendance/today` | `/pc/attendance/attendance/today` | Session | Return today's record or `null` |
| GET | `/attendance/my` | `/pc/attendance/attendance/my` | Session | List personal history |
| GET | `/attendance/all` | `/pc/attendance/attendance/all` | HR/Admin | List attendance, optionally filtered by `date` |
| GET | `/attendance/stats` | `/pc/attendance/attendance/stats` | HR/Admin | Get today's organization counts |

### Payroll

[Entry point](backend/payroll-service/index.js). Owns `salarystructures` and `payslips`, linked by employee ID. It looks up profiles and eligible employees in User. Generation skips employees without salary structures and avoids duplicate employee/month payslips. Generated records carry a `PAID` status. The optional Razorpay order call is separate from generation, and the entry point does not use the repository's payment transaction model for settlement.

**Environment** — `PORT` (5008), `MONGO_URI`, `JWT_SECRET`, `FRONTEND_ORIGINS`, `NODE_ENV`, `USER_SERVICE_URL`, and `RAZORPAY_KEY_ID` plus `RAZORPAY_KEY_SECRET` for payment order creation.

| Method | Service path | Gateway path | Access | Purpose |
| --- | --- | --- | --- | --- |
| GET | `/health` | `/pc/payroll/health` | Public | Service status |
| GET | `/payroll/my-structure` | `/pc/payroll/payroll/my-structure` | Session | Read your salary structure |
| GET | `/payroll/my-payslips` | `/pc/payroll/payroll/my-payslips` | Session | List your payslips |
| GET | `/payroll/payslip/:id` | `/pc/payroll/payroll/payslip/:id` | Owner or HR/Admin | Read a payslip by MongoDB ID |
| GET | `/payroll/all-structures` | `/pc/payroll/payroll/all-structures` | HR/Admin | List salary structures |
| POST | `/payroll/salary-structure` | `/pc/payroll/payroll/salary-structure` | HR/Admin | Upsert salary structure for `employeeId` and `annualCtc` |
| POST | `/payroll/generate-payslips` | `/pc/payroll/payroll/generate-payslips` | HR/Admin | Generate payslips for `payMonth` and `payYear` or the current period |
| GET | `/payroll/all-payslips` | `/pc/payroll/payroll/all-payslips` | HR/Admin | List company payslips |
| POST | `/payroll/create-payment-order` | `/pc/payroll/payroll/create-payment-order` | HR/Admin | Create a Razorpay order from `amount`, `currency`, and `receipt` |

### AI

[Entry point](backend/ai-service/index.js). Verifies the session, forwards the cookie to Leave's `/leaves/my` endpoint, counts pending requests, and sends Gemini only the question and selected leave fields. The database connection is configured at startup and the chat handler does not write chat records. The planned assistant will answer across PeopleCore for employees, HR, and admins, including attendance, payroll, onboarding, announcements and company policy, within each role's data access. Only personal leave Q&A is wired today.

**Environment** — `GEMINI_API_KEY` is required for startup. Optional `PORT` (5009), `GEMINI_MODEL` (`gemini-3.5-flash-lite`), `LEAVE_SERVICE_URL` (`http://localhost:5006`), `JWT_SECRET`, and `MONGO_URI` (defaults to `pc_leave_db`).

| Method | Service path | Gateway path | Access | Purpose |
| --- | --- | --- | --- | --- |
| GET | `/health` | N/A | Public | Service status |
| POST | `/ai/chat` | N/A | Session | Accept `{ message }` and return `{ aiRes }`. Leave or model failures can return `502` |

## Frontend guide

[The React entry point](frontend/peoplecore/src/main.jsx) defines browser routes. [App](frontend/peoplecore/src/App.jsx) restores the session and renders the signed-in shell. The [Redux store](frontend/peoplecore/src/store/peopleCoreStore.js) holds user, theme, and notification state. Pages use hooks, controlled inputs, and local state or reducers for forms. Reusable layouts and widgets live under [components](frontend/peoplecore/src/components). [API modules](frontend/peoplecore/src/api) group requests by domain and the shared native Fetch client sends credentials with `credentials: "include"`.

| URL | Page | Access and API connection |
| --- | --- | --- |
| `/` | Sign in | Public · Auth login |
| `/signup` | Request access | Public · Auth registration |
| `/verify-otp` | Verify email code | Public · OTP verification UI with an incomplete signup handoff |
| `/home` | Dashboard | Session · personal metrics and HR/admin summaries from multiple services |
| `/profile` | Profile | Session · User profile read/update |
| `/attendance` | Attendance | Session · own history; HR/admin can view organization data |
| `/my-leaves` | Leave | Session · personal requests; HR/admin can review requests |
| `/payroll` | Payroll | Session · personal pay; HR/admin can configure and generate records |
| `/notifications` | Notifications | Session · list and update notification state |
| `/announcements` | Announcements | Session · read, with publication controls for HR/admin |
| `/users` | Directory | HR/Admin · Admin users |
| `/pending-request` | Registration queue | HR/Admin · Admin account review |
| `/subscription` | Subscription UI | HR/Admin route guard; sidebar link shown to Admin |
| `/unauthorized` | Access denied | Public fallback |

The gateway URL is hardcoded to `http://localhost:5000` in [apiConfig.js](frontend/peoplecore/src/api/apiConfig.js). There is no frontend `VITE_*` override in the current client. The dashboard health widget also probes backend ports directly. The subscription screen and the optional payment-order API do not establish a complete payment verification or settlement workflow.

## Local setup and configuration

### Prerequisites

- Node.js 22.12+ on the Node 22 line, or a newer compatible line such as Node 24. npm ships with Node. The project uses npm lockfiles.
- A running MongoDB instance at `127.0.0.1:27017` or a configured URI for each service. Start your local MongoDB server before starting PeopleCore.
- PowerShell for the commands below. The tracked OTP controller imports `emailservice` with different casing from `emailService.js`. A case-sensitive filesystem will prevent OTP from starting until that import matches.

### Install and start

From a new PowerShell terminal:

```powershell
git clone https://github.com/Pratik765/peoplecore.git
cd peoplecore

$services = "api-gateway", "auth-service", "admin-service", "otp-service",
  "user-service", "notification-service", "leave-service", "attendance-service",
  "payroll-service", "ai-service"
foreach ($service in $services) {
  npm.cmd --prefix "backend/$service" ci
  if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed for $service" }
}
npm.cmd --prefix frontend/peoplecore ci
```

For a disposable local database, seed an accepted admin, HR user, and employees. The auth script prints the sample sign-in details. These scripts use the default local MongoDB databases and **replace existing records in the collections they seed**. If you use a custom database URI, these scripts still target their hardcoded local databases.

```powershell
node backend/auth-service/seed.js
node backend/admin-service/seedAnnouncements.js
node backend/notification-service/seed.js
```

Start the gateway and eight core services from the root. The launcher starts them concurrently and prints launch messages before they are necessarily ready. Use `/health` to confirm the processes respond.

```powershell
node start-all.js
```

Then open a second terminal at the root and start Vite:

```powershell
npm.cmd --prefix frontend/peoplecore run dev
```

Open [http://localhost:5173](http://localhost:5173). Use the **Quick Sign In** buttons with seeded accounts or enter the test credentials printed by the auth seed.

### Environment settings

Create `.env` files inside the services you need to configure. A local demo uses the built-in loopback URLs and development JWT fallback. To override the JWT secret, set the **same** value in Auth, Admin, User, Notification, Leave, Attendance, Payroll, and AI.

```dotenv
JWT_SECRET=replace_with_one_shared_random_secret
```

| Setting | Default or example |
| --- | --- |
| `PORT` | Use the default port in the service inventory unless you are also updating its callers. |
| `MONGO_URI` | `mongodb://127.0.0.1:27017/pc_leave_db` for Leave. Substitute the service's database name from the inventory for the other MongoDB services. |
| `FRONTEND_ORIGINS` | Comma-separated exact origins, for example `http://localhost:5173`. The shared development policy allows localhost and 127.0.0.1 on ports 5173 and 4173. Set it consistently in the gateway and applicable services for custom origins. |
| `NODE_ENV` | Use development mode for the HTTP demo. In production Auth sets a `Secure` cookie and shared CORS has no default allowed frontend origins. |
| Service URLs | Gateway reads `AUTH_SERVICE_URL`, `ADMIN_SERVICE_URL`, `OTP_SERVICE_URL`, `USER_SERVICE_URL`, `NOTIFICATION_SERVICE_URL`, `LEAVE_SERVICE_URL`, `ATTENDANCE_SERVICE_URL`, and `PAYROLL_SERVICE_URL`. Each defaults to `http://localhost:<port>` from the inventory. Other services read the subset named in their reference sections. |
| `EMAIL_USER`, `EMAIL_PASS` | Required to deliver OTP emails. Use a Gmail address and the associated application credential. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Optional for normal payroll. Required by the order-creation integration, which returns `503` if it is unconfigured. |

### Start AI separately

With MongoDB, Auth, and Leave running, add `GEMINI_API_KEY=replace_with_your_key` to `backend/ai-service/.env`. Match any custom JWT and Leave URL settings used by the core services.

```powershell
npm.cmd --prefix backend/ai-service run dev
```

The launcher and frontend currently omit the AI service. Use an HTTP client against `http://localhost:5009/ai/chat` and keep the cookie from the gateway sign-in on the same `localhost` hostname.

## End-to-end walkthrough

1. Sign in as a seeded employee. A successful `POST /pc/auth/login` returns `200`, a `user` object with `_id`, `email`, `name`, and `role`, and the `Set-Cookie` header.
2. Open **My Leaves** and submit a request. The UI posts to `/pc/leave/leaves`. Use a leave type offered by the form and enter a start date, end date, and remark.
3. Sign in as HR or Admin in a separate browser profile or private window. Open the organization leave view and approve the request. The approval API returns `200` with `message` and `leave`. Its ID is the request's MongoDB `_id`.
4. Return to the employee session. The leave should show `APPROVED`, and the notification bell or Notifications page should show the approval after its next fetch.

Representative leave submission:

```http
POST /pc/leave/leaves
Content-Type: application/json

{"leaveType":"Casual Leave","start_date":"2027-01-11","end_date":"2027-01-12","remark":"Personal appointment"}
```

The browser includes its cookie. A `201 Created` response has this shape (selected fields):

```json
{
  "message": "Leave request submitted successfully",
  "leave": {
    "_id": "<leave-object-id>",
    "lrid": "<leave-request-id>",
    "employeeId": "<employee-object-id>",
    "status": "PENDING",
    "totalDays": 2
  }
}
```

Keep the employee and HR sessions in separate browser profiles so their cookies stay separate.

### Explore leave chat

While a demo request is still pending, sign in through the gateway and reuse the cookie jar for the AI request:

```powershell
$credential = Get-Credential -Message "Enter a seeded PeopleCore email and password"
$loginBody = @{
  email = $credential.UserName
  password = $credential.GetNetworkCredential().Password
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri http://localhost:5000/pc/auth/login `
  -ContentType application/json -Body $loginBody -SessionVariable peoplecoreSession
Remove-Variable loginBody, credential

Invoke-RestMethod -Method Post -Uri http://localhost:5009/ai/chat `
  -ContentType application/json -WebSession $peoplecoreSession `
  -Body '{"message":"How many pending leave requests do I have?"}'
```

A successful response has status `200` and an `aiRes` string. The wording varies by model. The cookie authenticates the Leave request and stays outside the Gemini prompt.

### Registration and approval

Registration writes a pending account in Auth and attempts to create the mirrored User profile. HR or Admin can approve or reject it from **Pending Requests**. The frontend navigates from signup to the OTP screen, but signup does not call the OTP send endpoint and the verification form does not supply the email expected by the OTP API. Use the seeded sign-in for the first run. For isolated OTP testing, the send and verify endpoints accept `{ email }` and `{ email, otp }` with Gmail configured.

## Testing and troubleshooting

Run these commands from the repository root:

```powershell
npm.cmd --prefix frontend/peoplecore run lint
npm.cmd --prefix frontend/peoplecore run build
npm.cmd --prefix frontend/peoplecore run preview
Invoke-RestMethod http://localhost:5000/health
Invoke-RestMethod http://localhost:5000/pc/leave/health
```

Preview serves a built frontend, normally on port 4173. The tracked backend `npm test` scripts that exist are placeholders. Use health checks and the walkthrough to exercise behavior. An HTTP health response confirms that the listener responded, and the walkthrough verifies database-backed behavior.

| Symptom | Check |
| --- | --- |
| Gateway returns `502` | Check the destination service's startup log, port, and configured gateway target. |
| Login returns `403` | The user must be active and `ACCEPTED`. Use a seeded account or ask HR/Admin to review it. |
| Protected APIs return `401` | Sign in again. Use the same hostname across requests and the same JWT secret across services. |
| Browser blocks a request or receives `403` after changing the frontend URL | Set `FRONTEND_ORIGINS` to the exact frontend origin and restart the gateway and applicable services. Keep the local gateway and browser on `localhost` so the session cookie works as expected. |
| OTP process fails with a module lookup error | On a case-sensitive filesystem, check the OTP controller import against the tracked `emailService.js` filename. |
| OTP email never arrives after signup | Use the OTP send endpoint to test delivery separately and check the Gmail settings. |
| Payroll shows empty payslips | Configure a salary structure for the employee, then generate payslips for a pay period. |
| AI chat returns `401` or `502` | Check that the session cookie is attached and accepted by Leave, that Leave is reachable, and that the Gemini key and model are valid. |
