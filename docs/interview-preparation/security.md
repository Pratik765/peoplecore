# Security and employee data

## Implemented controls

| Boundary | What the source does |
| --- | --- |
| Password storage | Auth hashes with bcryptjs at cost 10 and uses `bcrypt.compare` on login. The login response excludes the password. |
| Account eligibility | Auth requires status ACCEPTED and an active flag before issuing a token. |
| Token verification | Auth signs a one-day JWT with userId and role. Service verifiers read the bearer header and call `jwt.verify`. The gateway verifier exists but is unused. |
| Role checks | Primary Admin, Leave review, company Attendance, and Payroll admin handlers use `authorizeRoles("ADMIN", "HR")`. |
| Owner checks | Self reads normally use the JWT userId. Notification item mutations match both ID and recipient. Primary leave cancellation allows owner or HR/Admin. Single payslip detail allows owner or HR/Admin. |
| Field selection | Profile reads and account-review responses exclude password. Internal profile reads use a named projection. Profile update builds an allowlist of fields. |
| File logging | Auth and Admin access logs record method, URL, authenticated user ID/role if available, status, and IP. Auth has an error logger with stack traces. |
| Email code | The OTP controller compares email, code and expiry, and deletes codes for the email after successful verification. The browser-to-registration wiring is incomplete. |
| Provider configuration | SMTP and Razorpay settings are read from the service environment. |

```mermaid
flowchart LR
    A[Auth checks account and password] --> B[Signs JWT with userId and role]
    B --> C[Browser saves bearer token]
    C --> D[Gateway forwards request]
    D --> E[Service verifies signature and expiry]
    E --> F{Role or ownership required?}
    F -->|Yes| G[Apply handler-specific check]
    F -->|No| H[Run handler]
    G --> H
```

## Observed gaps and possible improvements

| Area | Observed behavior | Proposed improvement |
| --- | --- | --- |
| Internal service trust | Auth and User `/internal/*` handlers do not validate a service identity. The generic gateway prefixes can forward them. | Keep internal routes outside public mounts and use authenticated service identities and scoped permissions. Verify network policy separately. |
| Credential data | Auth's public `GET /profile/:id` returns the unprojected credential document. Registration logs its raw request body. | Return explicit safe DTOs, redact sensitive log fields, restrict historical log access and review retention. |
| Profile writes | `PUT /user/update` accepts an optional body ID and does not authorize ownership of the supplied target. It logs the body and accepts large avatar payloads. | Derive self-update target from the token, provide separate privileged operations, validate input and restrict payload and log data. |
| Legacy leave | The compatibility read accepts the caller's query ID. The legacy deletion queries only by lrid. Both require JWT. | Move callers to owner-scoped endpoints and retire compatibility paths, or apply the same record-level access policy. |
| Notification creation | Any valid bearer can submit an arbitrary recipient and allowed notification type. | Limit creation to authenticated service actors with explicit source-to-type permissions. |
| Role escalation and stale claims | The account approval route permits either privileged role to assign any of the three roles. Token role is a snapshot. No refresh, revocation, or live status lookup is wired into service verifiers. | Define delegation rules, separate privileged operations, and consider shorter token lives and a revocation or session strategy. |
| Browser session and shared secret | The browser stores the bearer in localStorage. Source has a development fallback for signing and verification. | Inject real secrets without a fallback, rotate them, and consider asymmetric token signing and an explicit browser session strategy. |
| Demo credentials | The quick-fill UI contains bundled demo credentials and the local seed creates sample accounts. | Exclude demo quick-fill and seed accounts from deployed builds and environments, and rotate any values reused outside the demo. |
| OTP | Six-digit `Math.random` code stored directly, no TTL or attempt limit, non-atomic verify/delete, and no registration proof. | Use a cryptographic generator, hashed codes, send/verify throttling, TTL, atomic consume, and a short-lived registration proof tied to the email. |
| Employee privacy | Profile, leave, attendance and payroll store personal data. User internal projections include contact details. Salary structure endpoints return bank-related fields to authorized callers. | Minimize returned fields, mask bank details where possible, define retention, and audit sensitive reads. |
| Edge and errors | CORS is broad where mounted. Some catch blocks return exception text. No repository-level rate limiter, TLS termination config, or central audit pipeline is wired. | Limit configured origins, standardize safe errors, enforce a deployment transport policy, and add request IDs and throttling. |
| Payroll integrity | Creating payslips writes PAID labels. The separate provider handler creates orders and does not verify settlement. | Separate generated, processing, and settled states, persist orders, verify provider events and reconcile idempotently. |

Client route guards are navigation controls. Service-side checks determine data access. Profile name, email, phone, location, bio, avatar, leave reason, attendance history, compensation, and bank fields deserve different projections according to purpose. The source review can establish code behavior. Deployment exposure, transport settings, and runtime access require separate verification.

Sources [Gateway](../../backend/api-gateway/index.js), [Auth](../../backend/auth-service/index.js), [User](../../backend/user-service/index.js), [Leave](../../backend/leave-service/index.js), [Notification](../../backend/notification-service/index.js), [Payroll](../../backend/payroll-service/index.js), [OTP controller](../../backend/otp-service/controllers/otpController.js), [browser API wrapper](../../frontend/peoplecore/src/api/apiClient.js).
