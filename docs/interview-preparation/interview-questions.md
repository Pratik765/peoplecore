# Interview questions and answers

Use the examples to describe what the code does today. Treat the suggested fixes as design follow-ups.

## Beginner

### 1. What problem does PeopleCore solve?

It gives employees one place to manage attendance, leave, profile, announcements, notifications and payslips. HR and Admin can handle account approvals, organization views and payroll preparation.

### 2. What runs in the local architecture?

A Vite-served React SPA, the gateway on 5000, eight business services on 5001–5008, and service-owned logical databases on MongoDB.

### 3. What are the eight business services?

Auth, Admin, OTP, User, Notification, Leave, Attendance and Payroll. The gateway is a ninth backend process.

### 4. What distinguishes HR and Admin from Employee?

Both privileged roles can use the primary management routes, including account approvals, company views and announcement writes. Employee uses self-service and reads announcements. The dashboard varies by role.

### 5. Where does the browser router live?

`frontend/peoplecore/src/main.jsx` creates the router and root. `App.jsx` displays the shell and its `Outlet`.

### 6. What does the gateway do to `/pc/user/user/me`?

It selects User via `/pc/user`, forwards to that service's `/user/me`, and relays the result.

### 7. Where are credentials and profiles stored?

Auth stores credentials in `pc_auth_db.users`; User owns `pc_user_db.users` for profiles. Synchronization uses the same ObjectId.

### 8. What is the default account state?

Registration uses defaults EMPLOYEE, PENDING and active true. Login requires ACCEPTED plus active.

### 9. What does the JWT contain?

The application supplies `userId` and `role`. The library adds issuance/expiry claims, with an expiration configured for one day.

### 10. Why is `jwtDecode` used in React?

`App` needs claims to recover identity on reload. Reading claims in the browser is for UI state. Services verify token integrity.

### 11. What does Redux hold?

Current user/token payload, theme and shared notification state. Most feature rows and forms live in hooks or page state.

### 12. Where is the API request wrapper?

`api/apiClient.js` normalizes the token, adds headers, parses JSON and throws errors for failed HTTP responses.

### 13. What is unique about a daily attendance row?

The `(employeeId, date)` pair has a unique compound index, declared in `models/attendance.js`.

### 14. How does an employee submit a leave request?

`useLeaveData.handleApplyLeave` calls `applyForLeave`. The service computes inclusive days and writes a PENDING leave.

### 15. What types of leaves are modeled?

Paid Annual Leave, Sick Leave, Casual Leave and Emergency Leave are the model enum.

### 16. Where do announcement posts live?

Admin owns the `announcements` collection. It lists items by pin first and creation time second.

### 17. How does the bell update?

`NotificationBell` polls unread count every 30 seconds and fetches the list on demand. Redux holds its shared state.

### 18. What is a salary structure?

It is the current compensation breakdown for an employee. Payroll upserts it by employee ID after calculating monthly values from annual CTC.

### 19. What does the payslip record represent?

A pay-period snapshot of salary amounts and employee details. It can preserve those values after a structure changes.

### 20. Does PeopleCore use Gemini or another LLM?

No provider, prompt pipeline, model endpoint or chat screen was found in this checkout. Current decisions are implemented as explicit rules.

## Intermediate

### 21. Why split authentication and profiles?

The code gives separate responsibilities to credentials and employee data. This keeps credential logic localized but introduces shared identity and consistency across two stores.

### 22. Which backend service has a controller and service layer?

OTP has `controllers/otpController.js`, `services/otpService.js` and `services/emailService.js`. Most other processes keep handlers and helpers in `index.js`.

### 23. What happens when profile creation fails during signup?

`createUserProfile` logs the failure and resolves. Auth can return 201 after inserting credentials, leaving User without the corresponding profile.

### 24. How does admin approval move through the system?

Admin checks bearer and role, updates Auth first, updates User second, and starts a best-effort notification after both calls succeed.

### 25. What happens if HR changes a profile email?

Profile edits update User's database. The Auth account email used for login remains as stored in Auth.

### 26. How does OTP work when called directly?

Send generates a six-digit code and stores it with five-minute expiry before emailing. Verify finds by email/code, checks time, and deletes all codes for the email on success.

### 27. Why is OTP onboarding incomplete?

Signup creates the account before the verify screen, no active path sends a code, verify submits only the code, and Auth has no successful-verification proof requirement.

### 28. What is the difference between 401 and 403 here?

401 means missing or invalid authentication, or a bad credential during login. 403 means a recognized request or account fails a role, ownership or eligibility condition.

### 29. How does the UI prevent employees from opening management screens?

`ProtectedRoute` checks local token presence. `AdminRoute` redirects loaded employees. Backend middleware supplies the actual permission boundary.

### 30. How are notifications generated?

Admin and Leave call Notification over HTTP with the original bearer and recipient payload. The business action does not wait for confirmed alert delivery.

### 31. How does Notification prevent cross-user item deletion?

The single-item delete filters by both document `_id` and the token's `userId`, and returns 404 if nothing matches.

### 32. What does `.lean()` do in reads?

It returns plain JavaScript objects from Mongoose queries. PeopleCore uses it for data returned directly, such as projected profiles and many list endpoints.

### 33. How does checkout compute worked time?

It subtracts the stored check-in timestamp from now, clamps to zero, converts to hours, and rounds to two decimals. Under five hours changes status to HALF_DAY.

### 34. Can late and half-day both count?

Yes. `isLate` is a separate flag. Attendance stats count flags and status independently.

### 35. Does the leave counter exclude weekends?

The service uses inclusive calendar days from the two input dates. No holiday, business-day or balance policy is implemented.

### 36. How does the payroll formula work?

It rounds CTC divided by 12, uses 50% basic, 25% HRA and residual allowance, then subtracts capped PF and 5% tax. These are application demo rules.

### 37. How does payroll avoid generating duplicate payslips?

It declares a unique `(employeeId, payMonth)` index plus unique `payslipId`. The batch catches per-row insert errors.

### 38. Can an employee download a real payslip PDF?

`PayslipTable` has a download icon whose click handler shows an alert. There is no wired PDF generation or file response.

### 39. Is the subscription screen connected to Razorpay?

It updates React state in `handleSimulatePayment`. A separate privileged payroll endpoint can create a Razorpay order.

### 40. Does `/health` confirm MongoDB readiness?

It sends static process metadata and a timestamp. The dashboard additionally probes local ports, and its database status label is static.

## Advanced

### 41. Auth approves a user and User is unavailable. What happens?

Admin returns 500 after the first write may already have succeeded. Auth can allow login while the profile still appears pending or is missing. A proposed fix is an idempotent workflow with durable retry and reconciliation.

### 42. What would you change first before an internet deployment?

Prioritize protecting internal routes, constraining profile updates to authorized targets, eliminating public credential-document responses, and redacting sensitive logs. Validate deployment routing and transport separately.

### 43. What does the current interservice trust boundary assume?

Internal Auth and User calls are accepted without service authentication. Isolation would have to come from deployment and gateway policy, and the generic proxy currently has no internal-path exclusion.

### 44. What is the impact of a stale JWT role?

A previously issued token carries its original role until expiry. Downstream services generally trust the claim and do not reload account status or role on each request.

### 45. How could you design token revocation?

Use short-lived access tokens plus controlled session refresh, a revocation check for sensitive operations, or account versions. The present code performs local signature verification only.

### 46. Why is a unique index important even after `findOne`?

Two requests can both see no matching row before they insert. The database index allows one winner. An explicit duplicate-key handler could return a stable conflict or existing success response.

### 47. How would you make leave reviews concurrency-safe?

Use a conditional update matching ID and PENDING status, return conflict if another review applied, and send an alert only for the committed transition. This is a proposed change.

### 48. What is wrong with treating the legacy leave endpoints as equivalent to the primary ones?

Both legacy handlers authenticate the caller, but they do not constrain the request-selected employee or leave to that caller. Primary self reads and cancellation enforce stronger ownership rules.

### 49. How could checkout be made safe under simultaneous requests?

Use one conditional update keyed by employee/date and a missing checkout field, or coordinate updates with optimistic concurrency. Existing code reads, calculates and saves.

### 50. How would you handle multiple office time zones?

Store UTC instants and explicitly select an office timezone to derive the business date. Define overnight shift behavior and test boundary cases. Current attendance uses the server's timezone.

### 51. What makes distributed notifications unreliable here?

The producer starts an HTTP request without awaiting success and does not check non-OK status. The event has no durable retry. A transactional outbox and idempotent consumer would improve delivery.

### 52. How would you scale announcement fan-out?

Keep the initial save synchronous and hand recipient work to a durable background job. Use bounded batches and deduplicate by announcement and recipient. The current route starts a request per selected user.

### 53. Why can pay periods duplicate logically?

The unique index uses the exact `payMonth` string. The UI sends a month name and separate year, while the backend default embeds the year in `payMonth`. Normalize to one period key such as YYYY-MM before indexing.

### 54. Why can payroll report misleading success?

It returns the count of created rows, and catches every per-row insert error. Missing structures are explicitly skipped. The response gives no failure breakdown or confirmed payment state.

### 55. What would verified payment require?

Persist a trusted order linked to the underlying business record, validate amount and currency, verify signed provider events and reconcile idempotently before marking settled. Current code creates an order only.

### 56. How would you support audit-friendly payroll history?

Keep immutable generated snapshots, record who generated them, separate retries and revisions from settlement, and restrict employee pay data with projections and auditing.

### 57. How would you fix the dashboard's leave balance claim?

Define the policy and period, count actual approved durations rather than rows, handle holidays and type eligibility, and expose an authoritative API or ledger. The display currently uses a fixed allowance and request counts.

### 58. Which query indexes would you evaluate first?

Measure with real query plans. Likely candidates include leave by employee and createdAt, notifications by user and read status, and attendance by date for daily organization queries.

### 59. How would you add an HR AI assistant safely?

Start with read-only, approved policy content, check authorization in the server, provide narrowly selected context, ask for citations and validate references. Keep sensitive employee and payroll data outside the initial scope.

### 60. What integration tests would give the most confidence?

Cover signup and approval with a failed second write, login status, token roles, profile ownership, leave review concurrency, duplicate attendance, payroll period retries, and notification access. Exercise the gateway and downstream boundaries together.

## 30-second explanation

PeopleCore is an HR management system that combines employee self-service and HR operations. Employees can manage profiles, attendance and leave, read announcements and notifications, and view payslips. HR and Admin can approve onboarding, review leave, and prepare payroll. The React app calls an Express gateway that routes to eight services, each with its own MongoDB database. One design trade-off is keeping Auth and employee profiles in two stores and synchronizing their shared identity.

## 2-minute explanation

PeopleCore centralizes common HR work for employees, HR staff and administrators. The frontend is a React SPA built with Vite, React Router and Redux Toolkit. Router guards select the screens. Redux keeps user, theme and notification state, while hooks such as `useLeaveData` own feature data, filters and mutations.

The client generally goes through one Express gateway. It strips a domain prefix and forwards the request to the appropriate backend service. There are eight business services. Each owns its MongoDB database, and services call each other over HTTP for profile or notification operations.

Take onboarding. Auth hashes the password using bcrypt and creates a pending credential account. It then attempts to create a matching User profile using the same ID. A privileged account decision updates Auth and User in sequence. Once accepted and active, the employee can sign in and get a JWT containing ID and role. The services verify that token locally and apply their own role or ownership checks.

For leave, the employee submits dates and a reason. The service stores a pending leave, attempts to notify HR, and records the eventual decision. Attendance uses one record per employee and local day. Payroll calculates a salary structure and snapshots it into a payslip. Razorpay order creation is separate, and the subscription screen is simulated.

The design makes domain ownership clear. The most important areas to strengthen are interservice authentication, record ownership and consistency across multiple services.

## 5-minute explanation

**About 45 seconds on the problem.** PeopleCore is an HR management system. An employee signs in and can manage their profile, request leave, log attendance, view payslips, and read announcements. HR and Admin can review accounts and leave, browse company records, and prepare payroll. Notifications carry results of actions like account approval and leave decisions.

**About 55 seconds on the architecture.** The frontend uses React, Vite and React Router. A top-level shell displays navigation, restores session information and applies theme. Redux holds shared user, theme and inbox state. Feature hooks fetch data and track interactions like a pending leave submission. The browser's main API calls go to an Express gateway. It forwards each path prefix to a business service. The eight data services own separate MongoDB databases, which default to a single MongoDB host with distinct database names. Plain HTTP calls let services look up a user profile without reading User's database directly.

**About 60 seconds on registration and login.** Signup sends name, email and password to Auth. Auth checks email, hashes the password and creates a pending account. It sends the generated ID to User to create a parallel profile. HR/Admin loads pending profiles and submits an account decision. Admin updates the Auth copy followed by the User copy. The main edge case is a failed second write. That can leave the user able to sign in while the directory still shows a different status. After approval, Auth checks the login password and signs a one-day token for accepted, active accounts. Each protected service verifies the token, then performs role or ownership checks. There is a standalone email OTP service, and the current signup screen does not wire a complete email verification flow.

**About 60 seconds on leave and attendance.** For leave, the React hook submits dates, type and reason. Leave computes calendar-day duration, stores the request, and looks up privileged recipients for notifications. HR reviews it, and the employee's history reflects the stored status. Inbox notifications use a separate HTTP write and the browser bell polls for unread count. For attendance, the service records a daily row using the employee ID and server-local date. The compound index protects against duplicate rows. Checkout uses timestamp arithmetic and sets half-day status if the rounded hours fall under five. Late is a separate flag.

**About 40 seconds on payroll.** Payroll maps an annual CTC to monthly components and deductions. HR can generate payslip snapshots for profiles with a configured structure. The index is based on employee and pay-month string, so a normalized period key would make retries safer. The generation routine sets a PAID label by design. The separate Razorpay API creates an order. The checkout does not implement settlement or connect the subscription simulation to the provider.

**About 40 seconds on trade-offs.** Splitting the code by business domain clarifies ownership and makes it easier to trace a workflow. It also means approvals need reliable synchronization, and notifications need explicit delivery guarantees. I would start with service-to-service authentication and record-level access improvements, then add idempotency and reconciliation for multi-service writes. The repository contains no AI integration. A read-only policy assistant would be a separate design with authorization and limited data access.

Source map [architecture](architecture.md), [backend](backend.md), [frontend](frontend.md), [database](database.md), [workflows](workflows.md), [security](security.md), [AI assessment](ai-integration.md).
