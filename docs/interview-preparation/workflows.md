# Business workflows

Each sequence shows the active browser path unless it is explicitly labeled as a separate API. Internal MongoDB operations sit behind service handlers. Examples describe source behavior.

- [Sign in, restore a session, and sign out](#sign-in-restore-a-session-and-sign-out)
- [Register and verify an email code](#register-and-verify-an-email-code)
- [Browse employees and approve or reject onboarding](#browse-employees-and-approve-or-reject-onboarding)
- [Read and edit an employee profile](#read-and-edit-an-employee-profile)
- [Apply for, review, and cancel leave](#apply-for-review-and-cancel-leave)
- [Check in, check out, and review attendance](#check-in-check-out-and-review-attendance)
- [Publish and maintain announcements](#publish-and-maintain-announcements)
- [Read and clear notifications](#read-and-clear-notifications)
- [Configure salary, generate payslips, and view payroll](#configure-salary-generate-payslips-and-view-payroll)
- [Razorpay order API and subscription simulation](#razorpay-order-api-and-subscription-simulation)
- [Build dashboard cards and health summary](#build-dashboard-cards-and-health-summary)
- [AI workflow assessment](#ai-workflow-assessment)

## Sign in, restore a session, and sign out

1. `LoginPage.handleSubmit` calls `loginUser` with email and password.
2. Auth reads `pc_auth_db.users` by email, requires ACCEPTED and active, compares the bcrypt hash, and signs a one-day JWT.
3. The browser stores the bearer, dispatches `userAction.login`, and navigates to `/home`. On app initialization `App` decodes the saved token and attempts `fetchMyProfile`. User reads the profile by token ID.
4. `Navbar.handleLogout` removes the browser copy of the token and clears Redux user state.

**API.** `POST /pc/auth/login`, `GET /pc/user/user/me`.

**Errors and edge cases.** Missing input → 400. Unknown email or bad password → 401. Ineligible account → 403. Missing profile → 404 with app fallback on initialization. Invalid/expired bearer → 401 at protected backend endpoints. Logout does not revoke an already issued JWT.

Sources [pages/LoginPage.jsx](../../frontend/peoplecore/src/pages/LoginPage.jsx), [App.jsx](../../frontend/peoplecore/src/App.jsx), [components/layout/Navbar.jsx](../../frontend/peoplecore/src/components/layout/Navbar.jsx), [auth-service/index.js](../../backend/auth-service/index.js), [user-service/index.js](../../backend/user-service/index.js).

```mermaid
sequenceDiagram
    actor B as Browser or API caller
    participant G as API gateway
    participant A as Auth service
    participant D as Auth users
    participant U as User service
    B->>G: Submit login
    G->>A: POST /login
    A->>D: Load credential account
    A-->>B: JWT and basic user via gateway
    opt Restore on app load
    B->>G: GET own profile
    G->>U: Verify token and read User DB
    U-->>B: Profile via gateway
    end
```

```mermaid
flowchart TD
    Submit --> Eligible{Account eligible and password valid?}
    Eligible -->|No| Error[Show server message]
    Eligible -->|Yes| Token[Save bearer and Redux identity]
    Token --> Home[Open dashboard]
    Home --> Logout[Clear browser session on logout]
```

## Register and verify an email code

1. `SignupPage.handleSubmit` checks required fields and matching passwords, then posts form state including password confirmation. Auth prechecks email, hashes the password, and creates an EMPLOYEE/PENDING credential record.
2. `createUserProfile` sends the shared ID and basic profile fields to User. User inserts its own `users` record. Auth still returns 201 if profile sync fails.
3. Signup shows an OTP-sent message and navigates to `VerifyOtpPage`. Neither signup nor Auth requests a code. The page sends only `otp`, while `otpController.verifyOtp` looks up email plus OTP.
4. The independent send operation inserts email, code and expiry before calling Gmail. Successful verification deletes all OTP records for the email. It does not update approval status or issue proof to Auth.

**API.** `POST /pc/auth/register`, `POST /pc/otp/send` (separate API), `POST /pc/otp/verify`.

**Errors and edge cases.** Missing register fields → 400, known duplicate email → 409, model errors → generally 500. Missing, wrong or expired OTP fails ordinary verification. An SMTP exception can leave an inserted OTP and lacks a feature-specific response. Case mismatch in the SMTP import can prevent startup on case-sensitive systems.

Sources [pages/SignupPage.jsx](../../frontend/peoplecore/src/pages/SignupPage.jsx), [pages/VerifyOtpPage.jsx](../../frontend/peoplecore/src/pages/VerifyOtpPage.jsx), [api/authApi.js](../../frontend/peoplecore/src/api/authApi.js), [auth-service/index.js](../../backend/auth-service/index.js), [otp-service/controllers/otpController.js](../../backend/otp-service/controllers/otpController.js).

```mermaid
sequenceDiagram
    actor B as Browser or API caller
    participant G as API gateway
    participant A as Auth service
    participant U as User service
    participant O as OTP service
    B->>G: POST registration
    G->>A: POST /register
    A->>A: Insert pending credential
    A->>U: Attempt profile creation
    A-->>B: 201 via gateway
    B->>G: Submit code only
    G->>O: POST /verify
    O->>O: Match email and code in OTP DB
    O-->>B: Verification fails for the incomplete payload
```

```mermaid
flowchart TD
    Signup --> Auth[Save pending credential then attempt profile sync]
    Auth --> Page[Open verification page]
    Page --> Check{Email and matching unexpired OTP?}
    Check -->|Current page sends code only| Error[Show verification failure]
    Check -->|Direct request with matching pair| Delete[Delete OTP rows for email]
    Delete --> Return[Return OTP success]
```

## Browse employees and approve or reject onboarding

1. `UsersPage` reads the directory through `useFetch`. `PendingRequestPage.loadData` calls `fetchPendingApprovals`. Admin checks JWT and HR/Admin role, then calls User's roster query with no status filter for directory and PENDING for approvals.
2. `handleConfirmApprove` sends ID and role. `handleConfirmReject` sends ID. Admin invokes the Auth update followed by the User update.
3. The two services update `users` by shared ID. Approval sets ACCEPTED and the chosen role, and rejection sets REJECTED. `sendNotification` starts the inbox write after both updates.
4. The page refreshes pending records. A successfully accepted employee can sign in using existing credentials.

**API.** `GET /pc/admin/users`, `GET /pc/admin/account-approval`, `PUT /pc/admin/approve-user/:id`, `PUT /pc/admin/reject-user/:id`.

**Errors and edge cases.** 401 with missing/invalid bearer, 403 with wrong role, 400 for invalid approval role. A downstream update failure can leave divergent status and returns 500. A failed roster read can look like an empty list.

Sources [pages/UsersPage.jsx](../../frontend/peoplecore/src/pages/UsersPage.jsx), [pages/PendingRequestPage.jsx](../../frontend/peoplecore/src/pages/PendingRequestPage.jsx), [api/userApi.js](../../frontend/peoplecore/src/api/userApi.js), [admin-service/index.js](../../backend/admin-service/index.js), [auth-service/index.js](../../backend/auth-service/index.js), [user-service/index.js](../../backend/user-service/index.js).

```mermaid
sequenceDiagram
    actor B as Browser or API caller
    participant G as API gateway
    participant A as Admin service
    participant U as User service
    participant H as Auth service
    participant N as Notification service
    B->>G: Load pending accounts
    G->>A: GET /account-approval
    A->>U: List pending profiles from User DB
    A-->>B: Pending roster via gateway
    B->>G: Submit account decision
    G->>A: PUT approve or reject
    A->>H: Update Auth users
    A->>U: Update User users
    A-)N: Attempt inbox insert
    A-->>B: Return result and refresh queue
```

```mermaid
flowchart TD
    OpenQueue[Open queue] --> Role{HR or Admin?}
    Role -->|No| Deny[403]
    Role -->|Yes| List[Load pending roster]
    List --> Decision[Submit approval role or rejection]
    Decision --> Auth[Update Auth DB]
    Auth --> User[Update User DB]
    User --> Result{Both succeeded?}
    Result -->|Yes| Refresh[Attempt alert and reload queue]
    Result -->|No| Error[Show failure]
```

## Read and edit an employee profile

1. `ProfilePage.loadProfile` fetches `/user/me`. User verifies the bearer and reads the projected profile using the token ID.
2. `ProfilePage.handleSubmit` builds a field payload and calls `updateMyProfile`. User allowlists editable profile fields and updates the selected document.
3. On a response object, the page shows success and dispatches the submitted name and email to Redux. The form keeps its entered values. Credential email continues to come from Auth, while profile email comes from User.

**API.** `GET /pc/user/user/me`, `PUT /pc/user/user/update`.

**Errors and edge cases.** Missing profile read → 404. Update can return null when no target matches. An API-supplied body ID is accepted without a separate ownership check. Database and casting errors can give 500.

Sources [pages/ProfilePage.jsx](../../frontend/peoplecore/src/pages/ProfilePage.jsx), [api/userApi.js](../../frontend/peoplecore/src/api/userApi.js), [user-service/index.js](../../backend/user-service/index.js).

```mermaid
sequenceDiagram
    actor B as Browser or API caller
    participant G as API gateway
    participant U as User service
    participant D as User DB
    B->>G: Read own profile
    G->>U: GET /user/me
    U->>D: Find by token ID with projection
    U-->>B: Profile via gateway
    B->>G: Save edited profile
    G->>U: PUT /user/update
    U->>D: Update allowlisted fields
    U-->>B: Updated profile via gateway
```

```mermaid
flowchart TD
    OpenProfile[Open profile] --> Read[Find by token ID]
    Read --> Exists{Found?}
    Exists -->|No| Error[Show read error]
    Exists -->|Yes| Edit[Fill controlled form]
    Edit --> Save[PUT allowed profile fields]
    Save --> Sync[Reflect returned values]
```

## Apply for, review, and cancel leave

1. `LeavesPage` uses `useLeaveData`. `handleApplyLeave` checks that both dates are present, and `applyForLeave` maps them to the API's underscore fields. The service checks that the reason is present.
2. Leave loads the profile, counts inclusive calendar days, and creates a PENDING document in `leaves`. It obtains HR/Admin recipients from User and starts notification writes.
3. Employees read their own history. `handleApprove` or `handleReject` sends the MongoDB ID in company scope. Leave updates status and reviewer fields and attempts an employee inbox item.
4. `handleDeleteLeave` calls the primary cancellation API. The service finds by `_id` or `lrid`, checks owner or privileged role, and deletes the document. The hook reloads the list.

**API.** `POST /pc/leave/leaves`, `GET /pc/leave/leaves/my`, `GET /pc/leave/leaves/all`, `PUT /pc/leave/leaves/:id/approve`, `PUT /pc/leave/leaves/:id/reject`, `DELETE /pc/leave/leaves/:id`.

**Errors and edge cases.** Missing fields → 400. Invalid type or colliding lrid can be a 500. Unauthorized review/cancel → 403, unknown item → 404. Server accepts reversed dates via absolute difference. Review and cancellation do not enforce a pending-only state. The review route does not store a rejection reason.

Sources [pages/LeavesPage.jsx](../../frontend/peoplecore/src/pages/LeavesPage.jsx), [hooks/useLeaveData.js](../../frontend/peoplecore/src/hooks/useLeaveData.js), [api/leaveApi.js](../../frontend/peoplecore/src/api/leaveApi.js), [leave-service/index.js](../../backend/leave-service/index.js), [leave-service/models/leave.js](../../backend/leave-service/models/leave.js).

```mermaid
sequenceDiagram
    actor B as Browser or API caller
    participant G as API gateway
    participant L as Leave service
    participant U as User service
    participant D as Leave DB
    participant N as Notification service
    B->>G: Submit leave form
    G->>L: POST /leaves
    L->>U: Look up profile and reviewer roster
    L->>D: Insert PENDING leave
    L-)N: Attempt reviewer notifications
    L-->>B: 201 via gateway
    B->>G: HR submits a decision
    G->>L: PUT approve or reject
    L->>D: Set decision and reviewer
    L-)N: Attempt employee notification
    L-->>B: 200, refresh list
```

```mermaid
flowchart TD
    Submit --> Valid{Required fields valid?}
    Valid -->|No| Error[Display error]
    Valid -->|Yes| Pending[Store PENDING leave]
    Pending --> Action{Review or cancel?}
    Action -->|HR or Admin review| Decision[Set approved or rejected and notify]
    Action -->|Owner or privileged cancel| Delete[Delete leave]
    Decision & Delete --> Reload[Reload history]
```

## Check in, check out, and review attendance

1. `AttendancePage` uses `useAttendanceData.loadData` to fetch today and personal history. HR/Admin can switch to company history and summary.
2. `handleCheckIn` sends the check-in call. Attendance checks employee ID and server-local date, fetches profile details, then inserts display time and timestamp. It records lateness as a flag.
3. `handleCheckOut` requests checkout. Attendance reads the same record, computes elapsed hours, sets checkout and optionally HALF_DAY, and saves. Page refreshes data and shows action feedback.
4. The stats route reads today's records and the User roster size, then derives present, late, half-day, and absent counts.

**API.** `GET /pc/attendance/attendance/today`, `GET /pc/attendance/attendance/my`, `GET /pc/attendance/attendance/all`, `GET /pc/attendance/attendance/stats`, `POST /pc/attendance/attendance/checkin`, `PUT /pc/attendance/attendance/checkout`.

**Errors and edge cases.** Sequential repeat check-in or checkout → 400. Checkout without check-in → 400. Company scope without role → 403. A duplicate-key insert race can surface as 500. Stats may use an all-users or zero fallback if roster retrieval gives no accepted rows.

Sources [pages/AttendancePage.jsx](../../frontend/peoplecore/src/pages/AttendancePage.jsx), [hooks/useAttendanceData.js](../../frontend/peoplecore/src/hooks/useAttendanceData.js), [api/attendanceApi.js](../../frontend/peoplecore/src/api/attendanceApi.js), [attendance-service/index.js](../../backend/attendance-service/index.js), [attendance-service/models/attendance.js](../../backend/attendance-service/models/attendance.js).

```mermaid
sequenceDiagram
    actor B as Browser or API caller
    participant G as API gateway
    participant A as Attendance service
    participant D as Attendance DB
    participant U as User service
    B->>G: Click check-in
    G->>A: POST attendance/checkin
    A->>U: Look up employee
    A->>D: Insert today if absent
    A-->>B: 201 via gateway
    B->>G: Click check-out
    G->>A: PUT attendance/checkout
    A->>D: Read and save worked hours
    A-->>B: 200 and refresh
```

```mermaid
flowchart TD
    Check-in --> Exists{Record exists today?}
    Exists -->|Yes| Reject[400]
    Exists -->|No| Row[Insert record with late flag]
    Row --> Checkout[Later checkout]
    Checkout --> Open{Open record found?}
    Open -->|No| Reject
    Open -->|Yes| Save[Save duration and status]
```

## Publish and maintain announcements

1. `AnnouncementsPage.loadData` reads announcements ordered by pin and date. HR/Admin opens a modal and `handleSubmit` calls create or edit with title, content, priority and pin state.
2. On create, Admin gets the poster profile, writes `announcements`, retrieves accepted users, and starts notification creates with a short excerpt. Edit uses a validated update.
3. `handlePin` toggles and saves the document. `handleDelete` removes it by ID. The page reloads. Home separately reads up to two announcements.

**API.** `GET/POST /pc/admin/announcements`, `PUT/DELETE /pc/admin/announcements/:id`, `PUT /pc/admin/announcements/:id/pin`.

**Errors and edge cases.** Missing title/content on create → 400. No role → 403 for mutations. Missing target → 404. Invalid schema enum may return 500. A published announcement can exist even when some alerts fail.

Sources [pages/AnnouncementsPage.jsx](../../frontend/peoplecore/src/pages/AnnouncementsPage.jsx), [api/announcementApi.js](../../frontend/peoplecore/src/api/announcementApi.js), [admin-service/index.js](../../backend/admin-service/index.js), [admin-service/models/announcement.js](../../backend/admin-service/models/announcement.js).

```mermaid
sequenceDiagram
    actor B as Browser or API caller
    participant G as API gateway
    participant A as Admin service
    participant D as Admin DB
    participant U as User service
    participant N as Notification service
    B->>G: Submit new announcement
    G->>A: POST /announcements
    A->>U: Fetch author profile
    A->>D: Insert announcement
    A->>U: Find accepted recipients
    A-)N: Attempt one inbox item per recipient
    A-->>B: 201 via gateway and reload
```

```mermaid
flowchart TD
    OpenBoard[Open board] --> List[Read pinned then newest]
    List --> Change{HR or Admin selects a mutation?}
    Change -->|Yes| Store[Create, edit, pin, or delete]
    Store --> New{New announcement?}
    New -->|Yes| Fanout[Attempt accepted-user alerts]
    New -->|No| Reload[Reload board]
    Fanout --> Reload
```

## Read and clear notifications

1. Admin or Leave starts `sendNotification` after a business change. Notification verifies the forwarded token and inserts a `notifications` row.
2. `NotificationBell` polls unread count every 30 seconds using the caller's token. Opening it fetches the inbox. `NotificationsPage.loadData` also fetches the list.
3. `handleMarkRead`, `handleMarkAllRead`, `handleDelete`, and `handleClearAll` call owner-scoped changes. The page updates its local presentation. The shared bell view has its own fetching cycle.

**API.** `POST/GET /pc/notification/notifications`, `GET /pc/notification/notifications/unread-count`, `PUT /pc/notification/notifications/:id/read`, `PUT /pc/notification/notifications/read-all`, `DELETE /pc/notification/notifications/:id`, `DELETE /pc/notification/notifications/clear-all`.

**Errors and edge cases.** Missing/expired bearer → 401. Single-item changes on a missing or other-owner record → 404. Database errors → 500. Bell and page can disagree until refreshed.

Sources [pages/NotificationsPage.jsx](../../frontend/peoplecore/src/pages/NotificationsPage.jsx), [components/NotificationBell.jsx](../../frontend/peoplecore/src/components/NotificationBell.jsx), [api/notificationApi.js](../../frontend/peoplecore/src/api/notificationApi.js), [notification-service/index.js](../../backend/notification-service/index.js).

```mermaid
sequenceDiagram
    actor B as Browser or API caller
    participant G as API gateway
    participant S as Admin or Leave service
    participant N as Notification service
    participant D as Notification DB
    S->>N: Create alert with initiating token
    N->>D: Insert recipient item
    B->>G: Poll unread count
    G->>N: GET unread-count
    N->>D: Count unread by token ID
    N-->>B: Count via gateway
    B->>G: Mark item read
    G->>N: PUT item read
    N->>D: Update by owner and ID
    N-->>B: Result via gateway
```

```mermaid
flowchart TD
    BusinessChange[Business change] --> Insert[Attempt notification insert]
    Insert --> Poll[Bell polls unread count]
    Poll --> Open[Load inbox on open]
    Open --> Action{Read or delete?}
    Action -->|Read| Mark[Set isRead in owner scope]
    Action -->|Delete| Remove[Delete in owner scope]
```

## Configure salary, generate payslips, and view payroll

1. HR/Admin uses the CTC modal. `handleConfigureCtc` calls the API, which checks the profile and upserts the calculated structure. Employees can read their own structure.
2. `handleGenerateBatch` sends current month name and year. Payroll calls `getAcceptedUsers`, finds each salary structure and attempts one payslip snapshot per eligible roster entry with a structure.
3. The response returns the inserted count. `usePayrollData.loadData` refreshes own or company slips. The separate detail endpoint enforces owner or HR/Admin. The table's download icon displays an alert.

**API.** `POST /pc/payroll/payroll/salary-structure`, `POST /pc/payroll/payroll/generate-payslips`, `GET /pc/payroll/payroll/{my-structure,my-payslips,all-structures,all-payslips,payslip/:id}`.

**Errors and edge cases.** Missing CTC payload → 400. Missing employee → 404. Role mismatch → 403. Users without structures are skipped. Unique index collisions and other insert errors are all suppressed within the batch. PAID comes from snapshot generation.

Sources [pages/PayrollPage.jsx](../../frontend/peoplecore/src/pages/PayrollPage.jsx), [hooks/usePayrollData.js](../../frontend/peoplecore/src/hooks/usePayrollData.js), [api/payrollApi.js](../../frontend/peoplecore/src/api/payrollApi.js), [components/payroll/PayslipTable.jsx](../../frontend/peoplecore/src/components/payroll/PayslipTable.jsx), [payroll-service/index.js](../../backend/payroll-service/index.js).

```mermaid
sequenceDiagram
    actor B as Browser or API caller
    participant G as API gateway
    participant P as Payroll service
    participant U as User service
    participant D as Payroll DB
    B->>G: Configure employee CTC
    G->>P: POST salary-structure
    P->>U: Verify profile
    P->>D: Upsert calculated salary
    P-->>B: Return structure
    B->>G: Generate monthly slips
    G->>P: POST generate-payslips
    P->>U: Load roster
    P->>D: Find structures and insert snapshots
    P-->>B: Generated count and reload
```

```mermaid
flowchart TD
    CtcForm[CTC form] --> Role{Privileged caller?}
    Role -->|No| Deny[403]
    Role -->|Yes| Calc[Calculate and upsert structure]
    Calc --> Batch[Batch gets roster]
    Batch --> Structure{Structure exists?}
    Structure -->|No| Skip[Skip entry]
    Structure -->|Yes| Insert[Attempt payslip snapshot]
    Insert & Skip --> List[Return count and reload list]
```

## Razorpay order API and subscription simulation

1. `SubscriptionPage.handleOpenCheckout` selects a plan. `handleSimulatePayment` delays, then updates local active plan and modal success state. It sends no HTTP request and refresh resets local state.
2. Separately, `payrollApi.createRazorpayPaymentOrder` wraps an HR/Admin API without a routed screen calling it. The handler requires amount, currency and receipt and calls the provider with an amount scaled by 100.
3. An order object is returned to the caller. There is no database write in the order handler, no verified settlement, and no relationship to the local simulated plan or payslip generation.

**API.** `POST /pc/payroll/payroll/create-payment-order` for the separate API. No subscription endpoint.

**Errors and edge cases.** Missing fields → 400, unauthorized → 401/403, provider not configured → 503, SDK failure → 500. A successful simulation gives no persisted subscription. Provider order creation establishes an order only.

Sources [pages/SubscriptionPage.jsx](../../frontend/peoplecore/src/pages/SubscriptionPage.jsx), [api/payrollApi.js](../../frontend/peoplecore/src/api/payrollApi.js), [payroll-service/index.js](../../backend/payroll-service/index.js), [payroll-service/config/razorpayInstance.js](../../backend/payroll-service/config/razorpayInstance.js).

```mermaid
sequenceDiagram
    actor B as Browser or API caller
    participant G as API gateway
    participant P as Payroll service
    participant R as Razorpay
    alt Routed subscription simulation
    B->>B: Select plan and set local success after delay
    else Separate authorized API request
    B->>G: Submit amount, currency and receipt
    G->>P: POST create-payment-order
    P->>R: Create provider order
    R-->>P: Order or error
    P-->>B: Result via gateway
    end
```

```mermaid
flowchart TD
    Start --> Path{UI simulation or separate API?}
    Path -->|Simulation| Local[Change local plan state]
    Path -->|API| Check{Role, fields and provider configured?}
    Check -->|No| Err[Return corresponding error]
    Check -->|Yes| Create[Request provider order]
    Create --> Result[Return order or provider failure]
```

## Build dashboard cards and health summary

1. `HomePage` calls `useDashboardMetrics.fetchDynamicMetrics`. It attempts a profile lookup, legacy leave query when user ID is available, and direct health requests with `Promise.allSettled`.
2. The legacy Leave handler reads `leaves` by the provided employee ID. Privileged branch calls Admin's directory and account approval APIs, which query the User database. The announcements request reads Admin's collection and takes two items.
3. React builds role-specific cards. The employee balance uses 18 minus the number of approved requests. The HR pending-leave label uses pending account approvals. The displayed database status is static.

**API.** `GET /pc/user/user/me`, `GET /pc/leave/api1/leaverequest/getById`, `GET /pc/admin/users`, `GET /pc/admin/account-approval`, `GET /pc/admin/announcements`, direct `GET /health` on ports 5000–5008.

**Errors and edge cases.** Individual reads may fall back to preset values. A health fetch can fail due to CORS, process downtime, or network connectivity. Health response proves the HTTP process responded, with database readiness unverified.

Sources [pages/HomePage.jsx](../../frontend/peoplecore/src/pages/HomePage.jsx), [hooks/useDashboardMetrics.js](../../frontend/peoplecore/src/hooks/useDashboardMetrics.js), [components/home/SystemActivityFeed.jsx](../../frontend/peoplecore/src/components/home/SystemActivityFeed.jsx), [leave-service/index.js](../../backend/leave-service/index.js), [admin-service/index.js](../../backend/admin-service/index.js).

```mermaid
sequenceDiagram
    actor B as Browser or API caller
    participant G as API gateway
    participant L as Leave service
    participant A as Admin service
    participant H as Local health endpoints
    B->>G: Request available dashboard data
    G->>L: Legacy leave history by employee ID
    L->>L: Read Leave DB and return rows
    B->>H: Probe all backend ports directly
    opt HR or Admin
    G->>A: Directory and pending approvals
    A->>A: Read profiles through User service
    end
    G->>A: List announcements from Admin DB
    G-->>B: Data used in dashboard cards
```

```mermaid
flowchart TD
    Mount --> Requests[Fetch metrics and announcements]
    Requests --> Read{Individual request succeeds?}
    Read -->|Yes| Data[Derive counts and select records]
    Read -->|No| Defaults[Retain configured fallback values]
    Data & Defaults --> Cards[Render role-specific dashboard]
```

## AI workflow assessment

The current checkout has no implemented AI request path. See [AI integration assessment](ai-integration.md) for the source coverage and an optional policy-search design.
