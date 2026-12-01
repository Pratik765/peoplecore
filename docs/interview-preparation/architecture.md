# Architecture

## Purpose and roles

PeopleCore brings employee onboarding and day-to-day HR work into one web application. An employee can maintain a profile, clock in and out, request leave, view payslips, and read notices. HR and administrators can review accounts, browse the directory, review leave, see company-wide attendance, prepare salary structures and payslips, and publish notices. Account status controls login independently of role.

| Capability | Employee | HR | Admin |
| --- | --- | --- | --- |
| Own profile, attendance, leave, pay, inbox, and announcement reads | Yes | Yes | Yes |
| Directory and account decisions | — | Yes | Yes |
| Company-wide attendance, leave, and payroll | — | Yes | Yes |
| Announcement publication, editing, pinning, and deletion | — | Yes | Yes |
| Subscription screen simulation | — | Yes | Yes |
| Dashboard | Employee cards | HR cards | Admin cards |

The table describes intended UI and primary service routes. See [Security](security.md) for authorization gaps and compatibility endpoints.

## System at a glance

```mermaid
flowchart LR
    Browser["React SPA · Vite"] -->|REST and bearer JWT| Gateway["Gateway · 5000"]
    Browser -.->|Direct health checks| Health["Ports 5000–5008"]
    subgraph Services["Eight business services"]
        Auth["Auth · 5001"]
        Admin["Admin · 5002"]
        Otp["OTP · 5003"]
        User["User · 5004"]
        Notify["Notification · 5005"]
        Leave["Leave · 5006"]
        Attend["Attendance · 5007"]
        Pay["Payroll · 5008"]
    end
    Gateway --> Auth & Admin & Otp & User & Notify & Leave & Attend & Pay
    Auth -->|Create profile| User
    Admin -->|Review credential account| Auth
    Admin -->|Directory and profile status| User
    Leave -->|Employee and reviewers| User
    Attend -->|Profile and headcount| User
    Pay -->|Profile and payroll roster| User
    Admin & Leave -->|Best-effort inbox writes| Notify
    Otp -->|SMTP via Nodemailer| Mail["Gmail"]
    Pay -->|Create order only| Razor["Razorpay"]
    Auth & Admin & Otp & User & Notify & Leave & Attend & Pay --> DB["Eight logical MongoDB databases · see Database chapter"]
```

1. `main.jsx` mounts the Redux provider and browser router. `App.jsx` supplies the shell and restores a saved session.
2. Most browser API calls pass through `/pc/<domain>`. The gateway strips the service prefix, forwards the request, and returns the service response. Domain paths can repeat the domain, as in `/pc/attendance/attendance/today`.
3. Services own models and connect through their own `config/db.js`. The default configuration uses distinct database names on one local MongoDB host. References across databases are application identifiers, resolved by HTTP where the code needs profile details.
4. The dashboard probes all configured ports directly. The gateway and eight services are nine local processes. `start-all.js` launches each as a child process and reports launch attempts and child errors. The health endpoints primarily report process response, and the launcher performs no readiness polling.

## Patterns and technology decisions

| Technology or pattern | Documented purpose or source evidence | Inferred benefit or trade-off |
| --- | --- | --- |
| React 19, Vite 7, React Router 7 | Root README describes a component-based SPA. Manifests and `main.jsx` confirm the tools. | Routing and reusable UI keep most page changes local. Client-side routing needs an entry-page fallback when hosted. |
| Tailwind CSS 4 and Lucide | Styling, themes, and icons appear in the README and UI. Bootstrap is also declared in the manifest. | Styling tokens and reusable primitives help screens stay consistent. |
| Redux Toolkit 2 | `peopleCoreStore.js` has user, theme, and notification reducers. | UI-wide state is shared, while domain data stays close to the page or hook that fetches it. |
| Node, Express, Mongoose | Backend manifests declare Express 4 or 5 and Mongoose 8 or 9 depending on package. | JavaScript runs through the stack. Version differences affect behaviors such as rejected async handlers. |
| REST gateway and synchronous service calls | `api-gateway/index.js` and service `fetch` helpers. | A common browser host simplifies routing. Downstream latency and outages can still affect callers. |
| Database per service | Root README describes separate ownership. Each data service configures its database independently. | Ownership and per-domain schema changes are clearer. Shared identity and multi-service writes require explicit consistency handling. |
| JWT and bcryptjs | Auth uses bcrypt verification and signs a JWT. Other services verify it locally. | Local verification avoids contacting Auth on each request. Shared signing material and stale claims increase operational risk. |
| Nodemailer and Razorpay | OTP sends email through Gmail SMTP. Payroll can create a Razorpay order. | Integration code stays inside relevant services. Third-party availability and configuration affect these paths. |

Most services use a **thin bootstrap plus inline Express handlers and Mongoose models**. OTP has explicit controller and service modules. There is no message broker or shared ORM layer in the tracked implementation. Notifications are HTTP writes with browser polling.

## Local setup and sample data

`setup-env.js` writes local service environment files. The three seed scripts load sample accounts and profiles, announcements, and notifications. They replace documents in their target collections through `deleteMany` followed by inserts. Treat them as local demo-data tools. Normal feature requests use the running services and their own database connections.

Sources [setup helper](../../setup-env.js), [account seed](../../backend/auth-service/seed.js), [announcement seed](../../backend/admin-service/seedAnnouncements.js), [notification seed](../../backend/notification-service/seed.js).

## Repository structure

This tree covers tracked application directories. The package lockfiles accompany their manifests. The service chapter names route and model files within each directory.

```text
peoplecore/
  .gitignore
  README.md
  setup-env.js                          Local configuration helper
  start-all.js                          Local backend process launcher
  backend/
    api-gateway/                        index.js, middleware/
    auth-service/                       index.js, config/, middleware/, models/, logs/, seed.js
    admin-service/                      index.js, config/, middleware/, models/, logs/, seedAnnouncements.js
    otp-service/                        index.js, index.html, config/, controllers/, models/, services/
    user-service/                       index.js, config/, middleware/, models/
    notification-service/               index.js, config/, middleware/, models/, seed.js
    leave-service/                      index.js, config/, middleware/, models/
    attendance-service/                 index.js, config/, middleware/, models/
    payroll-service/                    index.js, config/, middleware/, models/
  frontend/
    peoplecore/
      .gitignore, package files, index.html, ESLint and Vite configuration
      public/                           Favicon
      src/
        main.jsx, App.jsx, index.css
        api/                            Fetch wrapper, URLs, and domain clients
        assets/                         React SVG
        components/                     Shell, notification bell, and other root-level files
          attendance/, auth/, common/, home/, layout/, leaves/, payroll/, ui/
        hooks/                          Auth, theme, domain loaders, pagination, fetch, and debounce
        pages/                          Routed screens
        routes/                         Browser route guards
        store/                          Redux configuration and slices
        utils/                          Constants, formatting, and role display configuration
  docs/
    interview-preparation/              This handbook
```

Sources [gateway](../../backend/api-gateway/index.js), [launcher](../../start-all.js), [frontend manifest](../../frontend/peoplecore/package.json), [router](../../frontend/peoplecore/src/main.jsx), [original project README](../../README.md).
