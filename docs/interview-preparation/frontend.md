# Frontend

The React SPA is in `frontend/peoplecore`. `src/main.jsx` creates the browser router, installs `peopleCoreStore` through React Redux Provider, and mounts the root. `App` displays the sidebar and navbar for signed-in app routes, restores saved sessions, applies the theme CSS class, and renders the active child through `Outlet`.

## Component hierarchy and routing

```mermaid
flowchart TD
    Root["main.jsx · Redux Provider and RouterProvider"] --> App["App · theme, session and shell"]
    App --> Shell["Sidebar and Navbar"]
    Shell --> Bell["NotificationBell"]
    App --> Public["Public pages"]
    Public --> Login & Signup & VerifyOtp
    App --> Guard["ProtectedRoute"]
    Guard --> Pages["Home, Profile, Attendance, Payroll, Leaves, Notifications, Announcements"]
    Guard --> Role["AdminRoute"]
    Role --> Priv["Users, PendingRequest, Subscription"]
    App --> Unauthorized
    Pages & Priv --> Domain["Domain components and PageLayout"]
    Public --> AuthLayout
    Domain & AuthLayout --> UI["Shared UI primitives"]
```

| Access | Route | Page and behavior |
| --- | --- | --- |
| Public | `/` | `LoginPage` checks input, calls Auth, stores token and navigates home. |
| Public | `/signup` | `SignupPage` registers a pending account and then navigates to verification. |
| Public | `/verify-otp` | `VerifyOtpPage` submits code without email. Its current payload does not match OTP verify. |
| Public | `/unauthorized` | `Unauthorized` provides the denial screen. |
| Signed in | `/home` | `HomePage` composes role cards, quick actions, activity feed, subscription callout and recent notices. |
| Signed in | `/profile` | `ProfilePage.loadProfile` fills six editable fields. `handleSubmit` saves and dispatches the submitted name and email into Redux when the API returns a response object. |
| Signed in | `/attendance` | `AttendancePage` combines today's status, clock actions, filters and history. |
| Signed in | `/my-leaves` | `LeavesPage` combines summary, application form, history, and privileged review scope. |
| Signed in | `/payroll` | `PayrollPage` shows own salary and slips, plus HR/Admin company scope, batch action, and CTC modal. |
| Signed in | `/notifications` | `NotificationsPage` loads, filters, reads and removes inbox items. |
| Signed in | `/announcements` | `AnnouncementsPage` loads posts and exposes create/edit, pin and delete to HR/Admin. |
| HR/Admin | `/users` | `UsersPage` loads directory with `useFetch`; renders users and role/status information. |
| HR/Admin | `/pending-request` | `PendingRequestPage` lists pending profiles and confirms approve or reject. |
| HR/Admin | `/subscription` | `SubscriptionPage` simulates plan changes with local state. |

`ProtectedRoute` checks for a localStorage token. `AdminRoute` also reads the Redux role and redirects a loaded employee to `/unauthorized`. It temporarily renders its outlet when there is a token and no loaded user. The backend enforces actual data permissions.

Most feature components at the root of `components/` are compatibility re-exports. The current route table imports pages directly. `components/Navbar.jsx` and `Sidebar.jsx` re-export the active layout implementations. `TestPay.jsx` is an unrouted placeholder.

`utils/constants.js` centralizes filter and role values. `utils/formatters.js` formats dates, times, relative timestamps, and currency. `utils/roleConfig.js` supplies role badge presentation. The sign-in layout includes `QuickFillButtons` for local demo accounts.

## State and hooks

| Location | Responsibilities |
| --- | --- |
| `store/userSlice.js` | `login` replaces the user/token payload. `logout` clears it. Browser persistence is managed by page and shell code. |
| `store/themeSlice.js` | Initializes from localStorage, defaults to dark, and persists theme changes. `App` sets the root CSS classes. |
| `store/notificationSlice.js` | Stores bell notifications and unread count. Reducers support setting counts and lists, and clearing or marking items. |
| `useAuth.js` and `useTheme.js` | Shared selectors and derived values. `isHR` includes both HR and Admin. |
| `useAttendanceData.js` | Loads today, personal or company history, and company stats. Holds a one-second display clock. Runs check-in/out and filters local rows. |
| `useLeaveData.js` | Manages leave form, scope, local summaries, and per-row mutation state. `handleApplyLeave`, `handleDeleteLeave`, `handleApprove`, and `handleReject` call the domain API and refresh. |
| `usePayrollData.js` | Loads the personal structure and scope-specific slips. `handleConfigureCtc` converts the form amount to a number. `handleGenerateBatch` sends month name and year. |
| `useDashboardMetrics.js` | Loads profile, legacy leave counts, direct health probes, privileged account counts, and recent announcements. Some cards show fallbacks and static labels. |
| `usePagination.js` | Calculates pages and slices an in-memory array. Screens can reset the current page. |
| `useFetch.jsx` | Directory's raw fetch hook. Its unawaited `loadData()` makes loading reset before fetch completion and prevents the outer catch from handling async failures reliably. |
| `useDebounce.js` | Exports a timeout-based value hook. No tracked consumer was found. |

Feature pages use local React state for forms, filters, row data, modals, and loading/error messages. The dashboard counts approved leave requests as days, starts from a fixed allowance, labels pending account approvals as pending leave for HR, and includes static status/activity content. Use the actual leave or attendance views to explain business records.

## API and session flow

```mermaid
flowchart LR
    Input["Form or page event"] --> Local["Page or domain hook"]
    Local --> Adapter["Domain API function"]
    Adapter --> Fetch["apiFetch"]
    Saved["localStorage token"] --> Fetch
    Fetch --> Gateway --> Express --> DB[(Domain MongoDB)]
    DB --> Express --> Gateway --> Fetch
    Fetch -->|JSON data| Local
    Fetch -->|Thrown API error| Alert["Error text or fallback"]
    Local --> View["Table, card or modal"]
    Local -.-> Shared["Redux for shared state where used"]
```

- `api/apiConfig.js` constructs domain base URLs from the local gateway. Domain modules serialize requests and map paths. `apiClient.getAuthToken` normalizes the bearer prefix. `apiFetch` attaches JSON and authorization headers, returns null for 204, parses JSON, and throws a user-readable Error for non-OK responses.
- `LoginPage.handleSubmit` dispatches the response and stores the bearer token. Login returns name and role with the token. Full profile data is fetched on app initialization or by page-specific code. `App` decodes the token, tries `fetchMyProfile`, and falls back to decoded ID and role if the profile fetch fails. It clears an undecodable token. `Navbar.handleLogout` removes the local token, clears Redux user state, and navigates to sign-in.
- `NotificationBell` uses direct fetch calls to the gateway and polls unread count every 30 seconds. It loads the inbox when opened and can mark all read. `NotificationsPage` maintains its own list and mutation state, so page and bell can update at different times.
- `useDashboardMetrics` polls no event channel. It performs health requests with `Promise.allSettled` as part of loading metrics. The requests go directly to the listed ports. OTP's entry point has no CORS middleware, which can affect a direct cross-origin browser probe.

## Forms, feedback, and reuse

Login, signup and OTP use reducer-backed fields with browser and submit checks. Signup compares the two entered passwords before sending the form. OTP checks that a code was entered. Profile uses controlled fields and sends name, email, phone, department, designation, and location. Leave's form modal holds dates, type and reason in `useLeaveData`. The submit handler checks that both dates are present. The server checks whether the reason is present and accepts reversed dates. Payroll CTC uses a modal and expects an employee identifier and amount. The browser helper sends those two fields, while the server API also accepts bank details. Announcement and account-review actions use page-local modal state.

`components/ui/` contains buttons, inputs, selects, cards, alerts, spinners, modal, table, empty state, filter/search bars, badges, headings, stats, accordion, pagination and toggle. `common/` supplies `AnnouncementCard`, `RoleBadge`, `ThemeToggle`, `UserAvatar`, and `ViewScopeToggle`. Domain subfolders hold attendance status/actions/history, leave form/stats/history, payroll salary/CTC/payslip views, home cards, and the shared auth layout.

Loading flags disable actions or trigger spinners. Alert messages surface many submit failures. Some read paths deliberately fall back to `[]`, `null` or preset values, so an empty screen can also represent a failed read. The payslip table's download button displays a browser alert. Its month filter checks `slip.month`, while backend records use `payMonth`.

Sources [route table](../../frontend/peoplecore/src/main.jsx), [app shell](../../frontend/peoplecore/src/App.jsx), [store](../../frontend/peoplecore/src/store/peopleCoreStore.js), [HTTP client](../../frontend/peoplecore/src/api/apiClient.js), [dashboard hook](../../frontend/peoplecore/src/hooks/useDashboardMetrics.js), [notification bell](../../frontend/peoplecore/src/components/NotificationBell.jsx), [payslip table](../../frontend/peoplecore/src/components/payroll/PayslipTable.jsx).
