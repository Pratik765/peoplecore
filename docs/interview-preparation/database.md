# Database

Eight services configure separate logical MongoDB databases. The default development configuration puts them on one MongoDB instance. `config/db.js` in each service owns the connection. The gateway has no MongoDB connection. Schema declarations describe intended indexes. This review did not inspect a live index catalog or records.

## Logical entity relationships

Cross-service lines describe shared identifiers and application relationships. MongoDB has no foreign-key constraint for these lines. The two user models deliberately share the same `_id`. OTP lookup is by email and code, with no ObjectId link.

```mermaid
erDiagram
    AUTH_USER ||--o| EMPLOYEE_PROFILE : "shares id when synced"
    EMPLOYEE_PROFILE ||--o{ LEAVE : "requests by employeeId"
    EMPLOYEE_PROFILE o|--o{ LEAVE : "reviews by reviewedBy"
    EMPLOYEE_PROFILE ||--o{ ATTENDANCE : "clocks by employeeId"
    EMPLOYEE_PROFILE ||--o{ ANNOUNCEMENT : "posts by postedBy"
    EMPLOYEE_PROFILE ||--o{ NOTIFICATION : "receives by userId"
    EMPLOYEE_PROFILE ||--o| SALARY_STRUCTURE : "has by employeeId"
    EMPLOYEE_PROFILE ||--o{ PAYSLIP : "receives by employeeId"
    AUTH_USER o|..o{ OTP : "email only"
    AUTH_USER {
      ObjectId _id PK
      string email UK
      string password
      string role
      string status
      boolean isActive
    }
    EMPLOYEE_PROFILE {
      ObjectId _id PK
      string email UK
      string name
      string department
      string designation
    }
    LEAVE {
      ObjectId _id PK
      ObjectId employeeId
      string lrid UK
      string status
    }
    ATTENDANCE {
      ObjectId _id PK
      ObjectId employeeId
      string date
      date checkInTimestamp
    }
    PAYSLIP {
      ObjectId _id PK
      string payslipId UK
      ObjectId employeeId
      string payMonth
      number payYear
    }
    NOTIFICATION {
      ObjectId _id PK
      ObjectId userId
      boolean isRead
    }
    ANNOUNCEMENT {
      ObjectId _id PK
      ObjectId postedBy
      boolean isPinned
    }
    SALARY_STRUCTURE {
      ObjectId _id PK
      ObjectId employeeId UK
      number annualCtc
      number netSalary
    }
    OTP {
      ObjectId _id PK
      string email
      string otp
      date expiresAt
    }
```

## Schema and validation reference

All active models use MongoDB's `_id`. Mongoose timestamps add `createdAt` and `updatedAt` to all active models except OTP. Index uniqueness is enforced by MongoDB when the declared index exists. A `unique` declaration does not run as a Mongoose field validator.

| Database and collection | Fields and validation | Declared indexes beyond _id |
| --- | --- | --- |
| `pc_auth_db.users` | Required name, email and password hash. Role enum defaults to EMPLOYEE. Status enum PENDING, ACCEPTED, REJECTED defaults to PENDING. `isActive` defaults true. Also declares phone, department, designation, join date string, location, bio and avatar. Name is trimmed. | Unique email |
| `pc_user_db.users` | `EmployeeProfile` uses the same identity, status, role and profile field definitions, with optional password and `strict: false`. Normal registration sync sends identity, role, status, and active flag without the password. | Unique email within User's DB |
| `pc_admin_db.announcements` | Required trimmed title, required content and poster ID/name/role. Poster role ADMIN or HR. Priority INFO/URGENT/EVENT with INFO default. Pin flag defaults false. | None declared |
| `pc_otp_db.otps` | Required email and OTP strings and expiry Date. Controller enforces expiry at verify time. Multiple codes per email may exist before a successful verify deletes them. | No TTL or email/code index declared |
| `pc_notification_db.notifications` | Required userId, type, trimmed title and message. Type supports account approved/rejected, leave applied/approved/rejected, announcement and system. `isRead` defaults false. Flexible Mixed metadata defaults to an empty object. | Non-unique userId |
| `pc_leave_db.leaves` | Required lrid, employeeId, employeeName, start/end strings and remark. Optional employeeEmail and reviewer ID/name/time. Type enum Paid Annual Leave, Sick Leave, Casual Leave, Emergency Leave. Status PENDING, APPROVED, REJECTED. Defaults include PENDING, one day and an ISO-derived application date string. | Unique lrid |
| `pc_attendance_db.attendances` | Required employeeId, employeeName, date string and check-in display string. Optional employeeEmail, check-out display string, timestamps, hours, late flag and remarks. Status PRESENT, HALF_DAY, ABSENT or LATE. Runtime check-in writes PRESENT and a separate `isLate` flag. | Unique employeeId + date |
| `pc_payroll_db.salarystructures` | Required employee ID/name/email and numeric CTC, components, deductions, gross and net. Currency defaults INR. Bank name, account and IFSC strings default empty. | Unique employeeId |
| `pc_payroll_db.payslips` | Required payslipId, employee ID/name/email/department/designation, payMonth string, numeric payYear and salary snapshot values. Status PAID or PROCESSING. Defaults include paid date, payment-method label, and empty bank/account strings. | Unique payslipId and unique employeeId + payMonth |

`backend/payroll-service/models/paymentTransaction.js` defines intended user ID, amount, currency, payment ID, and pending/completed/failed status. It has no active import, contains no Mongoose import, and the order endpoint does not persist transactions.

## Important queries and design implications

| Operation | Query shape | Why it matters |
| --- | --- | --- |
| Login and signup | Auth `findOne({ email })` and `create` | The precheck handles common duplicate cases. The unique index is the concurrency-safe rule. |
| Onboarding | Auth creates first. User creates using Auth's `_id`. Admin later updates both by the same ID. | A partial write can leave a credential account without a profile or stores with different roles/status. |
| Internal roster | User builds an optional role `$in` and status query, then uses a field projection. | Profile data is resolved by HTTP. The internal list serves several domains and has no declared role/status index. |
| Announcements | `find().sort({ isPinned: -1, createdAt: -1 })` | Pins rise to the top, then creation time determines order. |
| OTP verification | `findOne({ email, otp })`, date comparison, then `deleteMany({ email })` | Expired codes can remain stored and concurrent verifications can race. |
| Inbox | UserId-scoped reads and mutations, `countDocuments({ userId, isRead: false })` | The owner filter both scopes access and matches the indexed key. |
| Leave | Owner list by employeeId, history sort by createdAt, reviews by ID, primary cancellation by ID or lrid. | The owner list has no declared employeeId index. Review writes can overwrite an earlier decision. |
| Attendance | `findOne({ employeeId, date })`, daily `find({ date })`, history sorts by date and creation. | The index supports the employee/date check. Totals are calculated in JavaScript after retrieving today's rows. |
| Salary | `findOneAndUpdate({ employeeId }, ..., { upsert: true, new: true })` | One current structure per employee. The route does not request update validators. |
| Payroll | Find structure per roster entry, then create payslip. Own slips filter by employeeId. | Slips retain historical salary/profile details. Unique period enforcement depends on the exact `payMonth` string. |

Names and emails are copied into some domain records. This makes history readable without live joins and also creates copies whose retention and correction policies need explicit ownership. Date-only fields use strings in several domains. Attendance keeps actual timestamps as BSON Dates so duration uses elapsed time even when the display string is localized.

Sources [Auth model](../../backend/auth-service/models/user.js), [User profile](../../backend/user-service/models/user.js), [Announcement](../../backend/admin-service/models/announcement.js), [OTP](../../backend/otp-service/models/Otp.js), [Notification](../../backend/notification-service/models/notification.js), [Leave](../../backend/leave-service/models/leave.js), [Attendance](../../backend/attendance-service/models/attendance.js), [SalaryStructure](../../backend/payroll-service/models/salaryStructure.js), [Payslip](../../backend/payroll-service/models/payslip.js), [PaymentTransaction](../../backend/payroll-service/models/paymentTransaction.js).
