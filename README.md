# PeopleCore

PeopleCore is a full-stack human resource management system for employees, HR teams, and administrators. It brings employee profiles, attendance, leave, payroll, announcements, and notifications into one workspace.

[Explore PeopleCore AI](#peoplecore-ai-assistant) · [Run locally](#run-locally) · [API quick reference](#api-quick-reference)

## What you can do

| Role | Workflows |
| --- | --- |
| Employee | Update your profile, check in and out, request leave, track approvals, and view payslips. |
| HR | Review onboarding requests and leave applications, manage employee records, publish announcements, and run payroll workflows. |
| Admin | Manage access and approvals, maintain employee records, and review organization-wide HR activity. |

## Architecture

The React 19 frontend uses Vite, Redux Toolkit, and Tailwind CSS. The Node.js and Express backend uses an API gateway and separate MongoDB databases for the services that own HR records. Services exchange data over HTTP.

| Component | Local port | Responsibility |
| --- | ---: | --- |
| Frontend | 5173 | Employee, HR, and admin workspace |
| API gateway | 5000 | Routes requests under `/pc/*` |
| Auth | 5001 | Registration, sign-in, and sessions |
| Admin | 5002 | Directory, approvals, and announcements |
| OTP | 5003 | Email verification |
| User | 5004 | Employee profiles |
| Notification | 5005 | In-app notifications |
| Leave | 5006 | Leave requests and reviews |
| Attendance | 5007 | Check-ins, check-outs, and attendance history |
| Payroll | 5008 | Salary structures and payslips |
| AI | 5009 | Authenticated Gemini chat backed by the leave service |

Sign-in sets a JWT in an HttpOnly `peoplecore_session` cookie. The frontend sends the cookie with API requests, restores the session through `GET /pc/auth/session`, and signs out through `POST /pc/auth/logout`. Protected routes verify the cookie and enforce the relevant role or record ownership checks.

## PeopleCore AI assistant

PeopleCore AI is being built as a single place for employees, HR teams, and admins to ask questions across the HR workspace. The planned production version will support questions across all PeopleCore workflows, including leave, attendance, payroll, employee records, onboarding, announcements, and company policy. Answers will use the records and policies available to the signed-in role. When information is missing or outside that role’s access, the assistant should explain what it can confirm.

| Role | Example questions for the planned assistant |
| --- | --- |
| Employee | “How many leave requests are pending?” · “When was my last payslip issued?” · “What is the remote-work policy?” |
| HR | “Which requests need review this week?” · “Which new hires are still awaiting approval?” |
| Admin | “How many employees checked in today?” · “Are any payroll records missing for this pay period?” |

### Available today

The AI service accepts authenticated requests at `POST /ai/chat` on port `5009`. It retrieves the signed-in user’s leave history from the leave service, counts pending requests, and sends Gemini the question and selected leave details. For example, a user can ask **“How many pending leave requests do I have?”** The AI service currently runs separately from the gateway and frontend. The broader assistant is in development.

### Run the AI service locally

Start the auth and leave services first. In `backend/ai-service/.env`, set `GEMINI_API_KEY` and use the same `JWT_SECRET` as the auth and leave services. Optionally override `GEMINI_MODEL`, `PORT`, or `LEAVE_SERVICE_URL` (default `http://localhost:5006`).

```powershell
npm.cmd --prefix backend/ai-service ci
npm.cmd --prefix backend/ai-service run dev
```

Send a JSON body with a `message` field and include the `peoplecore_session` cookie issued at sign-in. The response contains an `aiRes` field. The health endpoint is `GET /health` on port `5009`.

## Run locally

Use Node.js 22.12 or newer, npm, and a local MongoDB instance on `127.0.0.1:27017`.

1. Clone the repository and open the project root.

   ```sh
   git clone https://github.com/Pratik765/peoplecore.git
   cd peoplecore
   ```

2. Install dependencies. Run this PowerShell block from the project root.

   ```powershell
   $services = @("api-gateway", "auth-service", "admin-service", "otp-service",
     "user-service", "notification-service", "leave-service", "attendance-service", "payroll-service")
   foreach ($service in $services) {
     npm.cmd --prefix "backend/$service" ci
   }
   npm.cmd --prefix frontend/peoplecore ci
   ```

3. For a disposable local database, optionally load demo users, announcements, and notifications. These scripts replace existing records in the collections they seed.

   ```sh
   node backend/auth-service/seed.js
   node backend/admin-service/seedAnnouncements.js
   node backend/notification-service/seed.js
   ```

4. Start the backend and frontend in separate terminals from the project root.

   ```sh
   node start-all.js
   ```

   ```powershell
   npm.cmd --prefix frontend/peoplecore run dev
   ```

5. Open [PeopleCore locally](http://localhost:5173). If you ran the seeds, use the Quick Sign In buttons or the accounts printed by the auth seed script.

### Environment configuration

Each service reads its own `.env` file. The services default to local ports and MongoDB databases. Use `MONGO_URI` for database overrides and the same `JWT_SECRET` across services that sign or verify sessions. Set `FRONTEND_ORIGINS` to a comma-separated list when the frontend uses a custom browser origin. Production sessions require HTTPS when `NODE_ENV=production`.

## API quick reference

| Method | Gateway route | Purpose |
| --- | --- | --- |
| POST | `/pc/auth/login` | Start a cookie-based session |
| GET | `/pc/auth/session` | Get the current session profile |
| POST | `/pc/auth/logout` | Clear the session cookie |
| GET | `/pc/user/user/me` | Get your employee profile |
| GET | `/pc/leave/leaves/my` | List your leave requests |
| GET | `/pc/attendance/attendance/my` | View your attendance history |
| GET | `/pc/payroll/payroll/my-payslips` | List your payslips |
| GET | `/pc/admin/announcements` | Read company announcements |
| GET | `/pc/notification/notifications` | List your notifications |
