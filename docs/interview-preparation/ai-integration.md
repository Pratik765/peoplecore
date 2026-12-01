# AI integration assessment

No Gemini or other LLM integration was found in the checked-out source. The inspection covered the tracked application code, backend service entries, frontend routes/API modules, and dependency manifests. There is no model provider SDK, AI endpoint, chat UI, prompt builder, model data access, or model response flow in the current architecture. Nodemailer and Razorpay are the active external integration code paths.

For an interview, say that PeopleCore currently uses explicit business rules. Payroll is a formula, leave and attendance are state changes, and dashboard cards are computed from API data plus fallback values.

## Optional design discussion

A future assistant could start with public policy search. Keep policy content separate from employee records. For authenticated questions, verify the caller on the server and retrieve only fields the caller is authorized to see through existing services. Use a prompt template that identifies retrieved text as reference data and instructs the model to cite passages or report uncertainty. Enforce rules in backend authorization and response handling. Keep leave approvals, profile writes, and payroll actions outside a read-only assistant's permission scope.

```mermaid
flowchart LR
    UI[Future assistant UI] --> Auth[Authenticate and authorize request]
    Auth --> Search[Retrieve allowlisted policy passages]
    Search --> Prompt[Construct prompt with question and approved excerpts]
    Prompt --> Provider[Configured LLM provider]
    Provider --> Check[Validate result and citations]
    Check --> UI
```

This proposal introduces provider data handling, prompt injection, hallucination and latency considerations. Avoid sending payroll data, contact details, employee records, or leave reasons to the provider for policy search. If adding an HR policy feature, define allowed sources, permitted fields, retention, audit logging, and evaluation cases before using employee data.

Source entry points [router](../../frontend/peoplecore/src/main.jsx), [API configuration](../../frontend/peoplecore/src/api/apiConfig.js), [gateway](../../backend/api-gateway/index.js), [process launcher](../../start-all.js).
