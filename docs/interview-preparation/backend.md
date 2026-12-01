# Backend services

The gateway paths below show the browser-facing prefix. Route tables show the handler path inside each service. Combine the two for the complete URL. Every business service also exposes public `GET /health` at its own root. That route returns process identity, status, and a timestamp. Most handlers use `try/catch` and produce service-specific JSON errors. JWT details are in [Security](security.md).

- [API gateway](#api-gateway)
- [Authentication](#authentication)
- [Administration and announcements](#administration-and-announcements)
- [One-time email code](#one-time-email-code)
- [Employee profiles](#employee-profiles)
- [Notifications](#notifications)
- [Leave management](#leave-management)
- [Attendance](#attendance)
- [Payroll and payment-order creation](#payroll-and-payment-order-creation)

## API gateway

**Process.** `backend/api-gateway/` on port `5000`. **Client prefix.** `Gateway root`.

**Folder contents.** `index.js`, `middleware/verifyToken.js`, package files.

**Dependencies.** Express 5, CORS, dotenv, http-proxy-middleware 3. jsonwebtoken is declared for the unused verifier.

Single browser-facing reverse proxy. `createProxy(target, pathPrefix)` builds the forwarder with `changeOrigin`, prefix rewriting, and a proxy error callback. Domain targets default to local ports and can be configured individually.

| Method | Handler path | Access | Effect |
| --- | --- | --- | --- |
| USE | `/pc/{auth,admin,otp,user,notification,leave,attendance,payroll}/*` | Gateway allows forwarding | Strip domain prefix and relay method, headers, body, and response. |
| GET | `/health` | Public | Return process identity and timestamp. |

**Implementation.** CORS and method/path logging run before proxying. The gateway imports `verifyToken` but never mounts it. Business services own authentication and payload parsing. There is no gateway database, body parser, or domain controller.

**Errors and limits.** The registered proxy error hook attempts to return 502 with service and error details if headers have not been sent. The generic prefix forwarding includes internal handlers.

**Example.** A profile read goes through `/pc/user/user/me` and reaches User as `/user/me`, with its bearer token.

Sources [entry point and handlers](../../backend/api-gateway/index.js), [package manifest](../../backend/api-gateway/package.json).

### Service dependencies

```mermaid
flowchart LR
    Browser --> GW[Gateway proxy]
    GW --> S[Selected Express service]
    GW --> H[Health response]
```

### Example request sequence

```mermaid
sequenceDiagram
    actor C as Caller
    participant G as Gateway
    participant U as User service
    C->>G: GET /pc/user/user/me
    G->>U: GET /user/me with bearer
    U-->>G: Status and JSON
    G-->>C: Relay response
```

### Request lifecycle

```mermaid
flowchart TD
    Request --> Route{Local health or service prefix?}
    Route -->|Health| OK[Return process health]
    Route -->|Service| Proxy[Rewrite and forward]
    Proxy --> Reply{Upstream reachable?}
    Reply -->|Yes| Relay[Relay upstream response]
    Reply -->|Proxy error| Err[Attempt 502]
```

## Authentication

**Process.** `backend/auth-service/` on port `5001`. **Client prefix.** `/pc/auth`.

**Folder contents.** `index.js`, `config/db.js`, `models/user.js`, `middleware/{accessLogger,errorLogger,verifyToken,authorizeRoles}.js`, `seed.js`, `logs/`, package files.

**Dependencies.** Express 5, Mongoose 9, bcryptjs, jsonwebtoken, CORS, dotenv. Morgan is declared. Logging in the active entry point uses custom middleware.

Owns credential accounts, password verification, account eligibility, and token issuance. The route handlers are inline. `createUserProfile` calls User with the Auth-generated `_id`.

| Method | Handler path | Access | Effect |
| --- | --- | --- | --- |
| POST | `/register` | Public | Require name, email, password. Check duplicate, bcrypt-hash, create pending Auth account, and attempt User profile creation. |
| POST | `/login` | Public | Find email, check accepted and active, compare hash, sign one-day identity and role token. |
| GET | `/profile/:id` | Public | Find and return Auth document by ID. |
| PUT | `/internal/users/:id/approve` | No service auth | Set role and ACCEPTED with validators. Exclude password from response. |
| PUT | `/internal/users/:id/reject` | No service auth | Set REJECTED with validators. Exclude password from response. |

**Implementation.** `user.findOne`, `user.create`, and `findByIdAndUpdate` access Auth's `users`. bcrypt uses cost 10. The file loads access/error middleware and parses JSON. Imported route-verification and role helpers are unused here. Auth logs registration input to the console.

**Errors and limits.** Missing inputs give 400, named duplicate precheck 409, unknown email or bad password 401, and ineligible status 403. Profile sync catches and logs downstream failure, so 201 can leave a credential row alone. Unhandled database errors are generally reported as 500.

**Example.** A new hire registers, waits for approval, then can receive a token after entering the correct password.

Sources [entry point and handlers](../../backend/auth-service/index.js), [package manifest](../../backend/auth-service/package.json).

### Service dependencies

```mermaid
flowchart LR
    Gateway --> A[Auth handlers]
    A --> DB[(Auth users)]
    A --> U[User profile service]
    Admin --> A
```

### Example request sequence

```mermaid
sequenceDiagram
    actor C as Caller
    participant A as Auth
    participant D as Auth DB
    participant U as User service
    C->>A: POST /register
    A->>D: Check email and insert bcrypt hash
    A->>U: Create profile with shared ID
    U-->>A: Result or failure logged
    A-->>C: 201 after credential creation
```

### Request lifecycle

```mermaid
flowchart TD
    Login --> Fields{Email and password?}
    Fields -->|No| Bad[400]
    Fields -->|Yes| Find[Read by email]
    Find --> Eligible{Accepted and active?}
    Eligible -->|Missing account or ineligible| Stop[401 or 403]
    Eligible -->|Yes| Compare{bcrypt match?}
    Compare -->|No| Deny[401]
    Compare -->|Yes| Token[Sign JWT and return 200]
```

## Administration and announcements

**Process.** `backend/admin-service/` on port `5002`. **Client prefix.** `/pc/admin`.

**Folder contents.** `index.js`, `config/db.js`, `models/announcement.js`, `middleware/{accessLogger,authorizeRoles,verifyToken}.js`, `seedAnnouncements.js`, `logs/`, package files.

**Dependencies.** Express 5, Mongoose 9, jsonwebtoken, CORS, dotenv, native fetch, and filesystem logging.

Admin is an orchestration layer for directory and onboarding, and a data owner for announcements. Its Express router mounts token verification. `getUsers` and `getUserById` call User. `approveUserInAuth`, `approveUserInUserService`, and their reject counterparts update the two stores in order.

| Method | Handler path | Access | Effect |
| --- | --- | --- | --- |
| GET | `/users` | HR/Admin | Directory via User, returned as users and length. |
| GET | `/account-approval` | HR/Admin | Pending profiles via User. |
| PUT | `/approve-user/:id` | HR/Admin | Validate supplied role, approve in Auth then User, start account notification. |
| PUT | `/reject-user/:id` | HR/Admin | Reject in Auth then User, start account notification. |
| GET | `/announcements` | Bearer | List pinned items first, then newest. |
| POST | `/announcements` | HR/Admin | Require title/content, look up poster, save, then start inbox fan-out. |
| PUT | `/announcements/:id` | HR/Admin | Update title, content, priority, pinned state with schema validators. |
| DELETE | `/announcements/:id` | HR/Admin | Delete by ID. |
| PUT | `/announcements/:id/pin` | HR/Admin | Read record, invert isPinned, and save. |

**Implementation.** `Announcement.find`, `create`, `findByIdAndUpdate`, `findByIdAndDelete`, and document `save` operate on the Admin database. `sendNotification` forwards the initiating bearer to Notification. Only accepted profiles are selected for announcement fan-out. Request audit fields are written on response finish.

**Errors and limits.** JWT and role failures return 401 or 403, missing or invalid inputs 400, and missing announcements on item mutations 404. User lookups may fall back to an empty result. A failure after the Auth update returns 500 and can leave the two account records divergent.

**Example.** HR approves a new employee, the credential account becomes eligible, the profile is updated, and an approval alert is attempted.

Sources [entry point and handlers](../../backend/admin-service/index.js), [package manifest](../../backend/admin-service/package.json).

### Service dependencies

```mermaid
flowchart LR
    Gateway --> A[Admin router]
    A --> U[User service]
    A --> H[Auth service]
    A --> N[Notification service]
    A --> DB[(Announcements)]
```

### Example request sequence

```mermaid
sequenceDiagram
    actor C as Caller
    participant A as Admin
    participant H as Auth
    participant U as User
    participant N as Notification
    C->>A: PUT /approve-user/:id
    A->>H: Set role and ACCEPTED
    A->>U: Mirror role and ACCEPTED
    A-)N: Attempt approval notification
    A-->>C: 200
```

### Request lifecycle

```mermaid
flowchart TD
    Request --> JWT{Valid bearer?}
    JWT -->|No| X[401]
    JWT -->|Yes| Scope{Mutation or restricted read?}
    Scope -->|Yes| Role{HR or Admin?}
    Role -->|No| Y[403]
    Role -->|Yes| Work[Handle request and call dependencies]
    Scope -->|Announcement list| Work
    Work --> Response[Return data or mapped error]
```

## One-time email code

**Process.** `backend/otp-service/` on port `5003`. **Client prefix.** `/pc/otp`.

**Folder contents.** `index.js`, `index.html`, `config/db.js`, `controllers/otpController.js`, `models/Otp.js`, `services/{otpService,emailService}.js`, package files.

**Dependencies.** Express 5, Mongoose 9, Nodemailer with Gmail transport, dotenv. uuid is declared but the generator uses Math.random.

Exposes email code send and verify operations. `sendOtp` calls `generateOtp`, saves a six-digit string with a five-minute expiry, then awaits `sendOtpEmail`. `verifyOtp` matches email plus code and removes all code records for the email on success.

| Method | Handler path | Access | Effect |
| --- | --- | --- | --- |
| POST | `/send` | Public | Create OTP record and send email. |
| POST | `/verify` | Public | Find email/code, check expiration, and delete matching email records on success. |

**Implementation.** The entry point has JSON parsing and request logging. This is the one service with explicit controllers and business/integration helpers. OTP uses its own database. Neither Auth nor Signup calls `/send`, and no success proof is passed to Auth registration.

**Errors and limits.** Invalid or expired codes get 400. Controller database or SMTP failures have no feature-specific error mapping. The send wrapper does not return the async handler promise. The controller imports `emailservice` while the tracked file is `emailService.js`, a case-sensitive filesystem portability issue.

**Example.** A direct API client can ask for a code and verify it with the same email, assuming the service starts and SMTP is configured.

Sources [entry point and handlers](../../backend/otp-service/index.js), [package manifest](../../backend/otp-service/package.json), [controller](../../backend/otp-service/controllers/otpController.js), [code generator](../../backend/otp-service/services/otpService.js), [SMTP adapter](../../backend/otp-service/services/emailService.js).

### Service dependencies

```mermaid
flowchart LR
    Gateway --> O[OTP router]
    O --> C[otpController]
    C --> G[generateOtp]
    C --> DB[(OTPs)]
    C --> E[Nodemailer Gmail]
```

### Example request sequence

```mermaid
sequenceDiagram
    actor C as Caller
    participant O as OTP controller
    participant D as OTP DB
    participant M as Gmail
    C->>O: POST /send with email
    O->>D: Insert code and expiry
    O->>M: Send email
    O-->>C: 200 if delivery call succeeds
    C->>O: POST /verify with email and code
    O->>D: Find and on success delete by email
    O-->>C: 200 or 400
```

### Request lifecycle

```mermaid
flowchart TD
    Verify --> Find[Find email and code]
    Find --> Valid{Found and unexpired?}
    Valid -->|No| Invalid[400]
    Valid -->|Yes| Consume[Delete codes for email]
    Consume --> Success[200]
```

## Employee profiles

**Process.** `backend/user-service/` on port `5004`. **Client prefix.** `/pc/user`.

**Folder contents.** `index.js`, `config/db.js`, `models/user.js`, `middleware/verifyToken.js`, package files.

**Dependencies.** Express 5, Mongoose 9, jsonwebtoken, CORS, dotenv.

Owns employee profile data and provides lookup endpoints to other domains. The `EmployeeProfile` model explicitly uses the `users` collection. Public-facing profile handlers verify JWT individually. API handlers are inline.

| Method | Handler path | Access | Effect |
| --- | --- | --- | --- |
| GET | `/user/me` | Bearer | Find profile by JWT userId and exclude password. |
| PUT | `/user/update` | Bearer | Use supplied body id or JWT userId, pick editable fields, update profile and return it. |
| POST | `/internal/users` | No service auth | Create profile from request body. |
| GET | `/internal/users` | No service auth | List projected profiles, optionally filter by comma-separated role and status. |
| GET | `/internal/users/:id` | No service auth | Return projected profile by ID. |
| PUT | `/internal/users/:id/approve` | No service auth | Update role and status with validators. |
| PUT | `/internal/users/:id/reject` | No service auth | Set REJECTED with validators. |

**Implementation.** JSON and URL-encoded body limits are 10 MB for avatar payloads. The profile update allows name, email, phone, department, designation, join date, location, bio, and avatar. `.lean()` gives plain objects on selected reads. Core consumers include Auth, Admin, Leave, Attendance, and Payroll.

**Errors and limits.** Missing read targets get 404. Duplicate internal create gets 409. A missing update target can return 200 with `updatedUser: null`. Profile email edits affect only User. The update target and internal routes have access-control gaps.

**Example.** An employee changes their location. The profile store changes and the UI refreshes displayed profile state.

Sources [entry point and handlers](../../backend/user-service/index.js), [package manifest](../../backend/user-service/package.json).

### Service dependencies

```mermaid
flowchart LR
    Gateway --> P[Profile routes]
    Auth & Admin & Leave & Attendance & Payroll --> I[Internal routes]
    P & I --> DB[(Employee profiles)]
```

### Example request sequence

```mermaid
sequenceDiagram
    actor C as Caller
    participant U as User service
    participant D as User DB
    C->>U: GET /user/me with bearer
    U->>D: findById using token userId
    D-->>U: Projected profile
    U-->>C: 200 profile or 404
```

### Request lifecycle

```mermaid
flowchart TD
    Profile --> Token{Bearer valid?}
    Token -->|No| Unauthorized[401]
    Token -->|Yes| Type{Read or edit?}
    Type -->|Read| Read[Find profile by token ID]
    Type -->|Edit| Edit[Pick fields and update target]
    Read & Edit --> Result[Return JSON]
```

## Notifications

**Process.** `backend/notification-service/` on port `5005`. **Client prefix.** `/pc/notification`.

**Folder contents.** `index.js`, `config/db.js`, `models/notification.js`, `middleware/verifyToken.js`, `seed.js`, package files.

**Dependencies.** Express 4, Mongoose 8, jsonwebtoken, CORS, dotenv.

Persists per-user inbox items and unread count. All route handlers after health use JWT verification. Admin and Leave use the create handler, passing the initiating token.

| Method | Handler path | Access | Effect |
| --- | --- | --- | --- |
| GET | `/notifications` | Bearer owner | List own items newest first. |
| GET | `/notifications/unread-count` | Bearer owner | Count own unread items. |
| PUT | `/notifications/read-all` | Bearer owner | Mark own unread items read. |
| DELETE | `/notifications/clear-all` | Bearer owner | Delete all own items. |
| PUT | `/notifications/:id/read` | Bearer owner | Update item by ID and userId together. |
| DELETE | `/notifications/:id` | Bearer owner | Delete item by ID and userId together. |
| POST | `/notifications` | Any bearer | Validate required recipient, type, title, and message, then save. |

**Implementation.** Uses `find`, `countDocuments`, `updateMany`, `deleteMany`, `findOneAndUpdate`, `findOneAndDelete`, and `create`. Metadata is schema Mixed. The browser bell polls count and fetches the inbox when opened.

**Errors and limits.** Missing create fields yield 400. Unknown or other-owner item IDs yield 404 for single-item actions. Model or database errors generally yield 500. Recipient selection is unrestricted for authenticated creation.

**Example.** After HR approves leave, the employee sees an unread badge on a later poll and marks the inbox entry read.

Sources [entry point and handlers](../../backend/notification-service/index.js), [package manifest](../../backend/notification-service/package.json).

### Service dependencies

```mermaid
flowchart LR
    Admin & Leave -->|Create alert| N[Notification handlers]
    Browser -->|Poll and read via gateway| N
    N --> DB[(Notifications)]
```

### Example request sequence

```mermaid
sequenceDiagram
    actor C as Caller
    participant N as Notification service
    participant D as Notification DB
    C->>N: GET /notifications/unread-count
    N->>D: Count userId and isRead false
    N-->>C: Return count
    C->>N: PUT /notifications/:id/read
    N->>D: Update by item ID and owner
    N-->>C: Return updated item or 404
```

### Request lifecycle

```mermaid
flowchart TD
    Request --> Auth{Bearer valid?}
    Auth -->|No| Deny[401]
    Auth -->|Yes| Action{Inbox action or create?}
    Action -->|Inbox| Own[Scope query by token owner]
    Action -->|Create| Body[Validate fields and save recipient item]
    Own & Body --> Reply[Return result or error]
```

## Leave management

**Process.** `backend/leave-service/` on port `5006`. **Client prefix.** `/pc/leave`.

**Folder contents.** `index.js`, `config/db.js`, `models/leave.js`, `middleware/{verifyToken,authorizeRoles}.js`, package files.

**Dependencies.** Express 4, Mongoose 8, jsonwebtoken, CORS, dotenv, native fetch.

Owns leave applications and decisions. `getUserById` enriches requester or reviewer details. `getUsersByRole` finds HR/Admin recipients. `sendNotification` forwards the caller's bearer to Notification.

| Method | Handler path | Access | Effect |
| --- | --- | --- | --- |
| POST | `/leaves` | Bearer | Insert pending leave with inclusive calendar-day count and notify reviewers. |
| GET | `/leaves/my` | Bearer owner | List own leaves newest first. |
| GET | `/leaves/all` | HR/Admin | List all leaves newest first. |
| PUT | `/leaves/:id/approve` | HR/Admin | Update status and reviewer information, notify owner. |
| PUT | `/leaves/:id/reject` | HR/Admin | Update status and reviewer information, notify owner. |
| DELETE | `/leaves/:id` | Owner or HR/Admin | Find by Mongo ID or lrid and delete. |
| GET | `/api1/leaverequest/getById` | Bearer | Legacy query by mongoid, falling back to token ID. |
| DELETE | `/api1/leaverequest/delete` | Bearer | Legacy delete by lrid. |

**Implementation.** The service uses required-field checks for dates and reason. It calculates absolute date difference in days, plus one, with a fallback of one day. The primary review updates by ID without checking current status. The primary delete checks ownership or privileged role and allows any status. There is no leave-balance ledger.

**Errors and limits.** Missing input yields 400. Unknown review/deletion yields 404 and unauthorized primary cancellation yields 403. A colliding timestamp-derived `lrid` or schema validation error can give 500. Notification writes are best effort.

**Example.** An employee requests two calendar days, HR approves it, and the employee can see the saved decision and a separate inbox alert.

Sources [entry point and handlers](../../backend/leave-service/index.js), [package manifest](../../backend/leave-service/package.json).

### Service dependencies

```mermaid
flowchart LR
    Gateway --> L[Leave handlers]
    L --> U[User service]
    L --> N[Notification service]
    L --> DB[(Leaves)]
```

### Example request sequence

```mermaid
sequenceDiagram
    actor C as Caller
    participant L as Leave
    participant U as User
    participant D as Leave DB
    participant N as Notification
    C->>L: POST /leaves
    L->>U: Look up employee
    L->>D: Insert pending request
    L->>U: List HR and Admin profiles
    L-)N: Attempt reviewer alerts
    L-->>C: 201 and leave
```

### Request lifecycle

```mermaid
flowchart TD
    Request --> JWT{Valid bearer?}
    JWT -->|No| Deny[401]
    JWT -->|Yes| Verb{Create, review, or cancel?}
    Verb -->|Create| Inputs[Check required data and compute days]
    Verb -->|Review| Role[Check HR or Admin]
    Verb -->|Cancel| Owner[Check owner or privileged role]
    Inputs & Role & Owner --> Store[Read or change leave records and return]
```

## Attendance

**Process.** `backend/attendance-service/` on port `5007`. **Client prefix.** `/pc/attendance`.

**Folder contents.** `index.js`, `config/db.js`, `models/attendance.js`, `middleware/{verifyToken,authorizeRoles}.js`, package files.

**Dependencies.** Express 4, Mongoose 8, jsonwebtoken, CORS, dotenv, native fetch.

Tracks a daily attendance record by employee and server-local date. `getTodayDateString` builds the date and `getTimeString` formats a 12-hour display value. `getUserById` fetches a profile snapshot. `getActiveUsersCount` uses accepted profiles, with an all-profiles fallback.

| Method | Handler path | Access | Effect |
| --- | --- | --- | --- |
| POST | `/attendance/checkin` | Bearer owner | Insert today's record unless one exists. Record late flag after minute 09:30. |
| PUT | `/attendance/checkout` | Bearer owner | Require prior check-in and no checkout, compute elapsed hours, and mark under five hours HALF_DAY. |
| GET | `/attendance/today` | Bearer owner | Return today's record or null. |
| GET | `/attendance/my` | Bearer owner | List own history by date and creation descending. |
| GET | `/attendance/all` | HR/Admin | Company records, optional date filter. |
| GET | `/attendance/stats` | HR/Admin | Combine today's MongoDB records with a User roster count. |

**Implementation.** `Attendance.findOne`, `create`, `find`, and `save` manage records. The employee/date unique index is the database-level duplicate guard. Late is a separate flag, so it can overlap a present or half-day count. Absent is derived as max of roster minus check-ins and zero.

**Errors and limits.** Duplicate check-in, missing check-in, and repeat checkout return 400 in sequential use. Concurrent inserts can lead to a duplicate-key 500. The timestamp and grouping rules depend on the server timezone. Profile lookup failure can produce fallback display values.

**Example.** Clocking in at 09:45 and out at 13:45 produces a late flag and HALF_DAY.

Sources [entry point and handlers](../../backend/attendance-service/index.js), [package manifest](../../backend/attendance-service/package.json).

### Service dependencies

```mermaid
flowchart LR
    Gateway --> A[Attendance handlers]
    A --> U[User service]
    A --> DB[(Attendance records)]
```

### Example request sequence

```mermaid
sequenceDiagram
    actor C as Caller
    participant A as Attendance
    participant D as Attendance DB
    participant U as User service
    C->>A: POST /attendance/checkin
    A->>D: Find by employee and local date
    A->>U: Fetch profile
    A->>D: Insert timestamp and late flag
    A-->>C: 201 attendance row
    C->>A: PUT /attendance/checkout
    A->>D: Read then save duration and status
    A-->>C: 200 updated row
```

### Request lifecycle

```mermaid
flowchart TD
    Checkout --> Find[Find today's employee row]
    Find --> Can{Exists and checkout empty?}
    Can -->|No| Bad[400]
    Can -->|Yes| Hours[Compute hours to two decimals]
    Hours --> Short{Under five hours?}
    Short -->|Yes| Half[Set HALF_DAY]
    Short -->|No| Keep[Keep status]
    Half & Keep --> Save[Save and reply]
```

## Payroll and payment-order creation

**Process.** `backend/payroll-service/` on port `5008`. **Client prefix.** `/pc/payroll`.

**Folder contents.** `index.js`, `config/{db,razorpayInstance}.js`, `models/{salaryStructure,payslip,paymentTransaction}.js`, `middleware/{verifyToken,authorizeRoles}.js`, package files.

**Dependencies.** Express 4, Mongoose 8, jsonwebtoken, CORS, dotenv, Razorpay SDK, native fetch.

Owns salary structures and payslip snapshots. `calculateSalaryComponents` rounds annual CTC divided by 12, assigns 50% basic and 25% HRA, and uses the balance for special allowance. PF is 12% of basic capped at 6,000, and tax is 5% of monthly gross under the code's simplified rules.

| Method | Handler path | Access | Effect |
| --- | --- | --- | --- |
| GET | `/payroll/my-structure` | Bearer owner | Return salary structure or null. |
| GET | `/payroll/my-payslips` | Bearer owner | Return own slips descending by year and creation. |
| GET | `/payroll/payslip/:id` | Owner or HR/Admin | Return one slip after ownership check. |
| GET | `/payroll/all-structures` | HR/Admin | List all salary structures. |
| POST | `/payroll/salary-structure` | HR/Admin | Check employee via User, calculate components, upsert structure. |
| POST | `/payroll/generate-payslips` | HR/Admin | Get roster, skip users without structures, create paid-labelled snapshots, return count. |
| GET | `/payroll/all-payslips` | HR/Admin | List all pay slips. |
| POST | `/payroll/create-payment-order` | HR/Admin | Require amount, currency, and receipt. Convert amount by multiplying by 100 and create Razorpay order. |

**Implementation.** `getCurrentPayPeriod` produces a month-plus-year string and numeric year. `getAcceptedUsers` falls back to all profiles after an empty or non-OK accepted-users response. `getUserById` validates a profile exists before structure upsert. Batch generation copies name, email, department, designation, and salary amounts. It neither calls Razorpay nor sends inbox alerts. `paymentTransaction.js` has no active import and lacks a Mongoose import.

**Errors and limits.** Missing required fields produce 400, unknown employee or slip 404, unprivileged access 403, and missing Razorpay setup 503. The batch inner catch swallows every row insert error. An order error gives 500. The code contains no capture, webhook, signature verification, or settlement reconciliation.

**Example.** Annual CTC of 1,200,000 yields monthly gross 100,000, basic 50,000, HRA 25,000, allowance 25,000, PF 6,000, tax 5,000, and net 89,000.

Sources [entry point and handlers](../../backend/payroll-service/index.js), [package manifest](../../backend/payroll-service/package.json).

### Service dependencies

```mermaid
flowchart LR
    Gateway --> P[Payroll handlers]
    P --> U[User service]
    P --> DB[(Structures and payslips)]
    P --> R[Razorpay order API]
```

### Example request sequence

```mermaid
sequenceDiagram
    actor C as Caller
    participant P as Payroll
    participant U as User service
    participant D as Payroll DB
    C->>P: POST /payroll/generate-payslips
    P->>U: Get eligible roster with fallback
    loop Each profile
    P->>D: Find salary structure
    P->>D: Insert snapshot when configured
    end
    P-->>C: Return generated count
```

### Request lifecycle

```mermaid
flowchart TD
    Batch --> Role{HR or Admin?}
    Role -->|No| Deny[403]
    Role -->|Yes| Roster[Determine period and fetch users]
    Roster --> Structure{Salary configured?}
    Structure -->|No| Next[Skip row]
    Structure -->|Yes| Insert[Attempt payslip insert]
    Insert --> Result{Succeeded?}
    Result -->|Yes| Count[Increment count]
    Result -->|No| Next
    Count & Next --> Finish[Continue roster and return count]
```
