# PeopleCore technical interview handbook

PeopleCore is an HR management application with a React client, an Express API gateway, eight backend services, and service-owned MongoDB databases. This handbook follows the checked-out source and uses fictional examples. It covers active features, partially wired features, and the design trade-offs they expose.

| Chapter | What to learn |
| --- | --- |
| [Architecture](architecture.md) | What runs, what talks to what, and where the code lives |
| [Backend services](backend.md) | Route inventory, middleware, business logic, and three diagrams for each backend process |
| [Frontend](frontend.md) | Router, components, hooks, Redux, forms, API calls, and error states |
| [Database](database.md) | Collections, indexes, query patterns, and logical relationships |
| [Business workflows](workflows.md) | End-to-end traces from the screen to storage and back |
| [Security](security.md) | Implemented controls, privacy boundaries, and proposed hardening |
| [AI integration assessment](ai-integration.md) | Evidence from this checkout and a clearly marked future design |
| [Interview questions and answers](interview-questions.md) | 60 questions plus 30-second, 2-minute, and 5-minute walkthroughs |
| [Visual handbook](handbook.html) | Single-file reading view with embedded diagrams |

**60-minute revision path.** Spend 10 minutes on Architecture, 20 minutes tracing sign-in, onboarding, leave, attendance, and payroll, 15 minutes on Database and Security, and 15 minutes rehearsing the pitches and scenario questions.

**Evidence scope.** This handbook describes a static review of tracked source and manifests. It does not claim live service, SMTP, payment, database, or deployment verification. Ports and database names are local source defaults. The documentation omits environment values, demo credentials, employee records, and log contents.
