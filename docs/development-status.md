# Development status

_Last updated: 8 December 2026_

## Roadmap

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Project foundation: monorepo, Next.js and NestJS apps, shared types, health check, error handling | ✅ Complete |
| 2 | Application shell: layout, navigation, dashboard (sample data), module placeholder pages | ✅ Complete |
| 3 | Core infrastructure: mock data layer, shared models, API conventions, authentication and roles, validation | ✅ Complete |
| 4 | Business modules, one at a time. Module 1: **Dashboard** ✅. Module 2: **CRM** ✅. Module 3: **Sales** ✅. Module 4: **Inventory** ✅. Module 5: **Finance** ✅. Module 6: **Employees** ✅ | ✅ Complete |
| 5 | Workflow integration: the modules connected along the four core workflows, cross-module rules and tests | ✅ Complete |
| 6 | 6A: testing and bug fixing ✅. 6B: final refinement and documentation ✅ | ✅ Complete (MVP) |

> The MVP is complete. Not built, and candidates for a next stage: PostgreSQL, production-grade authentication,
> deployment and CI, linting, printing, refunds and accounting (full list in
> [requirements.md](requirements.md#not-built-out-of-scope-or-incomplete)).

## Completed

### Phase 1: Project foundation ✅

- npm-workspaces monorepo: `apps/web`, `apps/api`, `packages/shared-types`, `mock-data`, `docs`
- Next.js 16 (App Router) web app with strict TypeScript
- NestJS 12 API with strict TypeScript, `/api` global prefix
- Shared types package (`@erp/shared-types`) used by both apps
- Root scripts: `dev` (both apps together), `dev:api`, `dev:web`, `build`, `start`, `typecheck`
- Health check endpoint: `GET /api/health`
- Web app calls the health endpoint (header indicator and dashboard System status card)
- `.env.example` for both apps; typed env config in the API, validated at startup
- Error handling:
  - API: global exception filter returns a consistent `ApiErrorResponse`
  - Web: typed `ApiError` with timeouts in the API client, plus route-level `error.tsx` and `not-found.tsx`
- Conventions: `.editorconfig`, `.gitignore`, `.nvmrc`, shared `tsconfig.base.json`

### Phase 2: Application shell ✅

- Layout: dark left sidebar (collapsible on desktop, with the choice remembered; slide-in drawer on mobile), sticky
  header and main content area
- Sidebar navigation: Dashboard, CRM, Sales, Inventory, Finance, Employees, with the active state highlighted
- Dashboard with sample metrics, recent sales table, pending tasks list and live API status
- Placeholder pages for CRM, Sales, Inventory, Finance and Employees
- Reusable UI: `Card`, `PageHeader`, `StatCard` (later replaced by the Dashboard `MetricCard`), `Badge`, `DataTable`, `ModulePage` (removed once every module was built)
- Responsive layout checked at 1440 px and 375 px widths

### Phase 3: Core infrastructure ✅

**Mock data layer**

- `Repository<T>` interface with a JSON-file implementation (`JsonRepository`, `JsonFileStore`): async CRUD,
  generated ids (`CUS-0007`), timestamps, writes queued per collection, atomic file writes.
- Seed data in `mock-data/*.json` for all 9 collections. The API works on a git-ignored copy in
  `mock-data/.runtime/`. `npm run data:reset` starts again from the seed data.
- `CrudService<T>` base class for services, with not-found handling and checks that referenced records exist.

**Shared data models** (`packages/shared-types`)

- Customers, Leads, Vehicles, Bookings, Invoices, Payments, Employees, Users and Roles, with permissions.
- Common record types `BaseRecord`, `NewRecord<T>` and `RecordChanges<T>`.
- API envelopes `ApiResponse<T>` and `ApiListResponse<T>`, and `ApiErrorResponse` with field `details`.

**API infrastructure**

- Business modules: `users` (admin), `employees`, `crm`, `inventory`, `sales`, `finance`.
- Full CRUD for 8 resources under `/api/<module>/<resource>`, plus read-only roles.
- Consistent responses: `{ data }`, `{ data, meta: { total } }` and 204 for deletes. Consistent errors with field
  details. Readable messages for invalid JSON.
- New environment variables: `MOCK_DATA_DIR`, `MOCK_DATA_RUNTIME_DIR`, `AUTH_TOKEN_SECRET`,
  `AUTH_TOKEN_TTL_HOURS` and `AUTH_DEMO_LOGIN`. They are validated at startup, and a production start without a
  token secret fails.

**Authentication and role-based access**

- Login and logout with scrypt-hashed passwords and HMAC-signed bearer tokens. Logout revokes the token.
- Four roles: Administrator, Sales Executive, Inventory Manager and Accounts Executive. Five sample users, one of
  them deactivated.
- Global guards protect every endpoint. Permissions are declared per route with `@RequirePermissions`.
- Web: login page with one-click sample users, and a header user menu to switch users or sign out.
- Signed-out visitors are redirected to the login page, and pages a role cannot open show **Access restricted**.
- The sidebar shows only permitted areas, and actions are hidden by permission.
- New admin page **Users & roles**: list, create, activate/deactivate and delete users, and view role permissions.

**Validation and error handling**

- API: type-checked request schemas. They reject unknown fields, normalise emails, phones and VINs, and return a
  400 with one message per field. 409 for duplicate VINs and emails.
- Web:
  - a single API client (`lib/api/client.ts`) and resource factory;
  - `useApiQuery` with `AsyncContent`, `LoadingState`, `ErrorState` and `EmptyState`;
  - `useForm` with validation rules, with API field errors shown under the matching inputs;
  - `Button`, `TextField`, `SelectField` and `Alert` components;
  - a **Cannot connect** screen when the API is down.

**Tests.** API test suite on Node's built-in test runner (`npm test`). No new npm packages were added in this
phase.

### Verification performed (Phase 3)

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass: shared types, API and web |
| `npm test` | **47 passed, 0 failed**: validation (8), repository (5), passwords and tokens (4), end to end (30) |
| `npm run build` | Pass: API compiled; all 11 web routes prerendered as static pages |
| `npm run dev` | API and web both start from one command |
| Browser checks (headless Edge, scripted) | **15 of 15 passed** |
| `GET /api/health` | Still public, 200 with the unchanged `HealthCheckResponse` (Phase 1 behaviour) |

The browser checks covered:

- Signed-out redirect to the login page.
- Login form errors: client-side checks, and the API's message for a wrong password.
- Sign-in, and the session surviving a reload.
- Each role's sidebar, and **Access restricted** on pages the role cannot open.
- Switching user from the header menu.
- The Users & roles page: client errors, a duplicate email shown under its field, create, deactivate and delete.
- Sign-out, and a forged token leading to "session has ended".
- The 375 px mobile layout.
- The **Cannot connect** screen and the login page's error state with the API stopped.

## AI

### AI-1: AI foundation (12 December 2026) ✅

- **What:** an AI module in the API: provider interface, Claude provider on the official Anthropic SDK
  (`@anthropic-ai/sdk` 1.20, agreed in the spec), orchestrator, a test agent with fixed instructions, and
  `GET /api/ai/status` and `POST /api/ai/test-agent` for administrators (`ai:write`, new in `roles.json`).
  Details in `architecture.md` (AI foundation).
- **Config:** `ANTHROPIC_API_KEY`, `AI_PROVIDER`, `AI_MODEL`, `AI_TIMEOUT_SECONDS` in `apps/api/.env`
  (see `.env.example`). The API runs without a key; AI routes then answer 503.
- **Checks:** typecheck, API build, and all 216 API unit and end-to-end tests (new: `test/ai.spec.ts`,
  `test/ai.e2e.spec.ts`, with a fake provider; no network). A live call with an invalid key reached Anthropic and
  came back as a clear 503. A real reply needs a valid key.
- **Not in AI-1:** ERP data or tools for agents, conversation memory, WhatsApp, a chat screen, rate limiting.

### AI-2: Agent management (12 December 2026) ✅

- **What:** an agent registry with four configured agents (Sales, Customer Engagement, Finance, Management), each
  with its own instructions, modules, declared actions, permission level and required permissions; backend
  permission checks; keyword routing in the orchestrator; `GET /api/ai/agents` and `POST /api/ai/chat` for signed-in
  users. New agents are a file plus a line in `agents/index.ts`. Details in `architecture.md` (Agents).
- **Reuses AI-1** unchanged: provider, Claude, config, errors, logging. No new package, seed or workflow change.
- **Checks:** typecheck, API build, all 233 API tests (new `test/ai-agents.spec.ts`; `ai.e2e.spec.ts` and
  `route-permissions.spec.ts` extended). No network calls in tests.
- **Not yet:** actions are declared but do not run; no memory; the Inventory Manager has no agent.

### AI-3: Conversation management (12 December 2026) ✅

- **What:** conversations between a signed-in user and one agent: create, list, read, send a message, end.
  Random IDs (`CNV-` + UUID), owner-only access, history sent to Claude within a size limit, idle expiry, a message
  limit, credentials removed from messages, and a link to a CRM customer or lead when one can be identified.
  Stored in `ai-conversations.json` behind a `ConversationStore` interface. Details in `architecture.md`
  (Conversations).
- **Changes to AI-1/AI-2:** the orchestrator gained `converse()` (several turns) and a public `selectAgent()`; AI
  routes now skip the app-wide write queue (`@SkipWriteLock()`), so a slow answer no longer holds up ERP changes.
  No new package; no ERP workflow change.
- **Checks:** typecheck, API build, all 256 API tests (new `test/ai-conversations.spec.ts`; `ai.e2e.spec.ts`,
  `ai.spec.ts`, `route-permissions.spec.ts` and `integrity.ts` extended). No network calls in tests.
- **Not yet:** no chat screen; WhatsApp conversations (the `whatsapp` channel is reserved); no long-term memory.

### AI-4: WhatsApp through Twilio (12 December 2026) ✅

- **What:** customers write to the dealership's WhatsApp number (Twilio sandbox for now). Each message is checked by
  its Twilio signature and logged once by its SID. It is answered in the background by the Sales Assistant or
  Customer Engagement agent, with its AI-3 history, and the reply is sent back through Twilio's REST API. Messages
  without text get a polite notice. "Talk to a person", or an agent that cannot answer, hands the conversation to
  staff, who reply (inside the 24-hour window) or send an approved template (any time). Delivery statuses come back
  by callback and are logged. Details in `architecture.md` (WhatsApp).
- **No new package:** Twilio's REST API through `fetch`, signatures with `node:crypto`. Seed: empty
  `whatsapp-messages.json`. No ERP workflow change; CRM is only read (number → customer or lead, never created).
- **Changes to AI-3:** conversations gain `contact` and `handover`, and messages an `author` (agent, staff or
  system); the service gained the customer-channel methods; consecutive same-side messages are joined into one turn.
- **Checks:** typecheck, API build, all 279 API tests (new `whatsapp.spec.ts` and `whatsapp.e2e.spec.ts`;
  `integrity.ts` and `route-permissions.spec.ts` extended). Twilio is faked in tests; nothing is sent.
- **Not yet:** no staff screen for WhatsApp (API only); media is not read; no live sandbox test from here.

### AI-5: OpenAI provider and two model tiers (17 December 2026)

- **What:** OpenAI is now the default provider, on its official SDK (`openai` 7.76, agreed with the user); Claude
  remains available with `AI_PROVIDER=claude`. Agents have a model tier: `small` (GPT-6 Luna) for Sales and Finance,
  `medium` (GPT-6.1 Terra) for Customer Engagement, Management and every WhatsApp reply. Details in
  `architecture.md` (AI foundation).
- **Config:** `OPENAI_API_KEY`, `AI_MODEL_SMALL`, `AI_MODEL_MEDIUM` in `apps/api/.env` (see `.env.example`).
  `GET /api/ai/status` now returns `models` (one per tier) instead of `model`.
- **Checks:** typecheck. The AI and WhatsApp tests are updated and compile, but have not been run. Through the real
  SDK, a local stand-in server got the right request and a fake key was rejected by OpenAI. A real reply needs a key.
- **Not yet:** moving up to `medium` for drafts and record changes (it comes with the actions); the chat panel is not
  connected.

### AI-6: read-only lookups (17 December 2026)

- **What:** agents can look up customers, leads, bookings, stock, invoices and the total outstanding for signed-in
  staff, within the user's own permissions. Nothing changes records. Off on WhatsApp. Details in `architecture.md`
  (Lookups).
- **Changes elsewhere:** CRM, Sales, Inventory and Finance modules export the services the lookups read. The Sales
  Assistant gains find customer; the Management Assistant gains booking, stock, invoice and outstanding lookups.
- **Checks:** typecheck. Every lookup, the refusals, the limits and WhatsApp were checked through the running API and the
  real OpenAI SDK against a local stand-in server. New `ai-lookups.spec.ts` and updated tests compile but have not
  been run. Whether the models choose the right lookup can only be judged with a key.

### AI-7: chat panel connected (17 December 2026)

- **What:** the floating chat now uses the conversations API, so staff can ask about records. Sales, Finance and Admin
  tabs go to the Sales, Finance and Management assistants. Without a key it says that AI is not set up. Details in
  `architecture.md` (Conversations, Chat panel).
- **Also:** (since 18 December the panel shows simple formatting: headings, lists, bold); tests and browser tests set
  empty AI keys, so a key in `apps/api/.env` is never billed by them.
- **Checks:** typecheck and web build; tried in a browser (desktop and phone) with a local stand-in for OpenAI. New
  `e2e/11-chat.spec.ts` compiles but has not been run.

### AI-8: management summaries and RTO lookup (17 December 2026)

- **What:** the Management Assistant can summarise a period (key figures, sales by model and person, finance, team); the
  Finance Assistant has the finance report; Sales and Management can look up RTO registrations. Read-only. Details in
  `architecture.md` (Lookups). The planned expense summary is dropped: the finance report covers it.
- **Changes elsewhere:** Dashboard, Finance, Employees and Registrations modules export the services these read.
- **Checks:** typecheck; every lookup run through the API against a local stand-in for OpenAI. Tests updated and
  compiled, not run.
- **Not yet:** listing follow-ups.

### AI-9: add a lead and draft a quotation from the chat (17 December 2026)

- **What:** the Sales tab can prepare a lead or a draft quotation and shows it as a card; it is saved only on Confirm,
  through the usual CRM and Sales rules. GPT-6.1 Terra prepares changes; Luna still answers questions. Details in
  `architecture.md` (Changes the user confirms).
- **Changes elsewhere:** `LeadsService` and `QuotationsService` gain `check()` (the rules of `create()` without
  saving); `@UseWriteLock()` puts one route back in the write queue. No workflow or seed change.
- **Checks:** typecheck and builds; run through the API and in a browser against a local stand-in for OpenAI. New
  `ai-actions.spec.ts` and updated tests compile but have not been run.
- **Not yet:** WhatsApp enquiries becoming leads; sending quotations; bookings, follow-ups and payments from the chat.

## Refinements

### Finance overview and phone navigation (12 December 2026)

- **Phone bottom bar:** dark like the desktop sidebar, with a shadow and a filled pill behind the current page's icon.
- **Finance overview:** first row Accounts receivable (outstanding by age: 0–15, 15–30, 30+ days, one coloured bar)
  and Expenses (paid expenses by category, one coloured bar; fixed colour per category, small ones as Other). Second
  row Invoiced (renamed, compact) with small Payables and Output GST cards. Cards no longer repeat the period.
- **Due payments:** expenses gain `paid` and an optional date; unpaid or undated ones are due payments, shown with a
  badge and a Status filter on Expenses, counted in Payables and left out of spending and the expense report.
  Seed: `paid` on every expense, plus two due ones (EXP-0015, EXP-0016).
- **Checks:** typecheck only (tests not run, as asked). `api.e2e`, `finance.spec`, `e2e/01-auth` and
  `e2e/06-finance` updated for the new figures and card names.

### Calculated targets and forecast (17 December 2026)

Figures that were typed into the web app are now worked out by the API wherever the records allow. This replaces the
"fixed sample figures" described in the two sections below.

- **Targets** (`GET /api/dashboard/targets`, Dashboard and Finance): sales revenue, units delivered, new bookings,
  completed test drives, loans, the month, its pace, each status and the daily revenue line.
- **Forecast** (`GET /api/finance/forecast`, needs invoices and expenses read): next month's cash.
  Out: average running costs of the last three full months, unpaid bills, vehicles on order not yet arrived (expected by
  the end of that month), GST on this month's invoices. In: balances on undelivered bookings, outstanding invoices,
  average booking advances.
- **Still fixed, marked "sample":** service revenue, job cards and financing commission (not recorded in the ERP), and the
  working capital reserve (no bank balance). The targets themselves are settings in `targets.calculations.ts`.
- **Assumptions:** everything owed is paid next month; no new sales beyond current bookings, so the forecast is cautious;
  GST is before input tax credit; running costs fall on the day they were last paid.
- **Showroom floor** count leaves out delivered cars.

### Finance forecast (12 December 2026)

- **What:** a Forecast tab in Finance (`/finance/forecast`, roles that can read invoices) for January 2027:
  working capital position (reserve ₹1.15 Cr against a ₹1.24 Cr requirement, ₹9.20 L more to set aside), expected
  expenditure by type with what the reserve covers item by item, and the cash flow forecast (inflows, outflows, net).
- **Fixed sample figures**, not calculated: `apps/web/src/lib/finance/forecast.ts`, sized to the demo data. No API.
- **Checks:** typecheck only (tests not run). `e2e/06-finance` and the smoke page list updated.

### Department colours and targets (13 December 2026)

- **Department colours** (`lib/departments.ts`): Sales, Inventory, Finance, Service, CRM, HR. On the Dashboard each
  metric card and department card has a stripe in its colour and the department's name; a key sits under the heading.
  The palette passes the colour-blind check; the name always goes with the colour.
- **Targets** (`lib/targets.ts`, **fixed sample figures** for December 2026, no logic): a Dashboard Targets card
  (revenue: total, sales, service, financing; quantities: cars delivered, bookings, test drives, service jobs, loans)
  and a Finance "Revenue against target" card. Each meter shows the figure, the target, the share reached, a mark for
  where the month should be by 8 December, and a status (ahead, on track, behind). Shown by role: revenue to roles that
  read invoices, each quantity to roles that read its department's records.
- **More stock in the seed data (14 December 2026).** 30 more vehicles (`VEH-0031`–`VEH-0060`), three in stock per variant, received and passed inspection on 6 Nov, 18 Nov or 2 Dec; VINs and engine numbers continue each series. 60 vehicles in all. Stock figures on the Dashboard, Inventory and Sales catalogue rise accordingly; tests that count stock need updating.
- **Allocation notifications (15 December 2026).** A bell (sidebar; top bar below 1100 px) lists the signed-in user's notifications, checked every minute: a new booking sends "Allocate a car" to Inventory roles (`vehicles:write`, not Administrators) and "Allocation pending" to the booking's sales executive; allocating sends them "Car allocated" (or "Car changed") and marks the pending ones read, as does cancelling. The booking's Next step card says "Allocation pending" to roles that cannot allocate, and "Car allocated <date>" once done. API: `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all` (signed-in, own only). Data: `notifications.json` (empty seed). One more stock car, `VEH-0061` (Hatchback ZX, Ocean Blue).
- **Tasks: follow-ups and to-dos (14 December 2026).** "Add a task" (lead and customer Activity, the lead's Actions menu, the Follow-ups page) offers Follow-up or To-do. A to-do has a title (suggestions: Send brochure, Send price list, …) and how it is sent; it is a follow-up record with `kind: 'todo'`, so it appears wherever follow-ups do (Activity, Follow-ups page, CRM overview, dashboard tasks). Completing a to-do does not move a New lead to Contacted, and to-dos are not shown on the lead's journey. Older records without `kind` are follow-ups.
- **Quick new lead (14 December 2026).** "New lead" (CRM overview, Leads, and "+" in the top bar below 1100 px) opens a short form: phone first (an existing customer fills in name and email; an open enquiry on the number is linked), name, model, source. Defaults: today, Walk-in, the signed-in executive, a follow-up tomorrow; email, date, assignee, follow-up, status and notes sit under "More details". "Save and quote" / "Save and book test drive" open that popup on the new lead (`?next=`). Editing still uses `LeadForm`.
- **Dashboard metrics regrouped (14 December 2026).** The four metric cards, the Targets card and the department key
  and stripes are gone from the Dashboard. In their place:
  - **Revenue:** a ring split into Sales, Service and Financing with the total in the middle, and a thin outer ring
    for progress to the monthly target with a mark at today's pace.
  - **Month pace:** the only line chart. It shows revenue to date against the target pace, how far ahead or behind
    that is today, and the month-end figure at the current rate. Daily figures are the sample `REVENUE_TO_DATE`.
  - **Stock:** blocks (a treemap) sized by vehicle count in each stock state.
  - **Service:** a gauge for service revenue against target, and average revenue per job card.
  - **Finance & insurance:** a gauge for financing revenue against target. Insurance revenue is not tracked.
  - **Targets:** a slim strip with counts behind, on track and ahead, naming only those behind. "See all targets"
    opens every meter in a popup.

  All figures and role rules are unchanged. `MetricCard` is still used by Sales, Inventory and Finance.
- **Dashboard Total revenue** now shows the fixed target figure (₹20.75 L of ₹86.50 L, with its meter) instead of
  the calculated revenue from deliveries; the Targets card no longer repeats it. It no longer changes with the period.
- **Shared UI:** `Card` gained an optional `department`; new `DepartmentTag`/`DepartmentLegend` and `TargetMeter`.
- **Checks:** typecheck only (tests not run). `e2e/02-dashboard` (value helper, new test) and `e2e/06-finance` updated.

### Business terminology (13 December 2026)

Display wording only (data keys and API fields unchanged), across Finance, the Forecast, the Dashboard and Sales:

| Was | Now |
| --- | --- |
| Reserve set aside / Forecast requirement | Working capital reserve / Projected requirement |
| Covered / Short / Needs funding; additional funding needed | Funded / Partly funded · gap / Unfunded; funding gap |
| Expected expenditure; Inflows / Outflows / Net | Projected expenditure; Cash inflows / Cash outflows / Net cash flow |
| Balance on deliveries; New booking amounts | Vehicle sales receipts; Booking advances |
| Outstanding today; Spent; Owed today | Total receivables; Total expenses; Total payables |
| Payables; Due payment(s) | Accounts payable; Payable / Payables (unpaid) |
| GST collected | Output GST |
| received / still due | collected / outstanding |
| Revenue against target; Expected by 8 Dec | Revenue vs target; Pro-rata target to 8 Dec |
| Total sales; Cars delivered; Service jobs; Loans arranged | Units sold; Units delivered; Job cards; Loans disbursed |
| Road to delivery; What happened; Team today | Delivery pipeline; Daily activity; Workforce |
| Car allocated; Missed due dates; Got this far | Vehicle allocated; Overdue tasks; Reached this stage |
| Booking amount | Booking advance (also the API's validation label) |

Checks: typecheck only (tests not run); the browser tests that named these texts were updated.

## Phase 4 to 6

### Phase 4, module 1: Dashboard ✅

**What it does**

- Four key metrics, each linking to its module:
  - **Total revenue** → Finance;
  - **Vehicles in stock** → Inventory;
  - **Total sales** → Sales;
  - **Active leads** → CRM.
- Period filter: this month (default), last month, last 90 days, this financial year (from 1 April), or a custom
  range. The custom range is checked so that the start is on or before the end. The filter changes revenue, sales,
  recent sales, recent bookings and new leads. Stock, active leads and tasks are marked as current and do not change.
- Sections:
  - **Recent sales**: the 8 newest completed sales, with payment status.
  - **Recent bookings**: the 8 newest bookings, with status.
  - **Pending tasks**: sorted by due date, with overdue, due today and upcoming badges, a link to the module, and
    **Show all**.
  - **Stock and demand**: per model, with **Low stock** and **High demand** indicators.
  - **System status**: unchanged from Phase 2.
- Every section has its own loading, empty and error states with retry, so one failing request does not blank
  the page.
- Each role sees only the sections it can read:

| Role | Sees |
| --- | --- |
| Administrator | Everything |
| Sales Executive | Stock, active leads, bookings, lead follow-ups and deliveries |
| Inventory Manager | Stock, bookings and vehicle allotments |
| Accounts Executive | Revenue, sales, bookings, and invoice and payment tasks |

- Responsive: four metric columns on desktop, two on tablet, one on mobile. Long vehicle names wrap in tables.

**How it is built**

- **API:** new read-only `dashboard` module with 5 endpoints under `/api/dashboard`. It reuses the existing
  repositories, so there is no dashboard-specific data.
  - Business rules are pure functions in `dashboard.calculations.ts`.
  - The rules and assumptions are documented in `docs/architecture.md`, "Dashboard".
- **Shared types:** dashboard response types in `shared-types/src/dashboard.ts`.
  - The Phase 2 placeholder types `DashboardMetric` and `MetricFormat` were removed.
  - `Lead` gained an optional `nextFollowUpOn` date, which the leads schema validates.
- **Web:**
  - `DashboardView` with `MetricCard`, `DateRangeFilter`, `RecentSalesTable`, `RecentBookingsTable`,
    `PendingTaskList` and `StockDemandTable`.
  - `useApiQuery` gained an `enabled` option.
  - `DataTable` gained `compact` and per-column `wrap` options.
  - The sample data in `lib/placeholder/dashboard.ts` was deleted.
- **Mock data:** the business seed files were expanded to realistic volumes. Users, roles and employees are
  unchanged.
  - 29 customers, 16 leads, 28 vehicles, 19 bookings, 15 invoices and 30 payments, from September to
    8 December 2026, all references valid.
  - 13 completed sales, plus 1 draft and 1 cancelled invoice to show the rules.

**Assumptions** (also in `docs/architecture.md`)

- **Sales and revenue:**
  - A sale is complete when its invoice is issued or paid, which is Indian retail practice.
  - Revenue excludes GST.
  - Bookings and advances are never revenue.
- **Stock and leads:**
  - "Available" means status `in_stock` only.
  - "Converted" means a won lead; there is no separate "closed" status.
- **Indicators:**
  - Low stock means 1 or fewer in stock.
  - High demand means 3 or more active leads plus bookings waiting for a vehicle.
  - Leads match a model by the start of their model-of-interest text.
- **Tasks and time:**
  - Task due dates use fixed demonstration allowances.
  - Tasks are shown to the role that can act on them, based on write permission.
  - Dates use India time.

**Verification performed**

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | **70 passed, 0 failed**, 23 of them new: 16 rule tests in `dashboard.spec.ts` and 7 end-to-end dashboard tests (figures on the seed data, role access, date validation) |
| `npm run build` | Pass; all 11 routes are static |
| Browser checks, dashboard (headless Edge, scripted) | **14 of 14 passed** |
| Browser checks, Phase 3 regression | **15 of 15 passed**, including the two API-down screens |

The dashboard browser checks covered:

- all four metrics with the right figures for this month, last month and a custom range;
- the custom-range error and empty periods;
- tasks and **Show all**;
- stock indicators;
- each metric card opening its module;
- the dashboard as seen by each of the four roles;
- 375 px and 1024 px layouts with no page overflow;
- the loading state;
- one section failing while the others still load.

### Phase 4, module 2: CRM ✅

**What it does** (pages under **CRM**, with a sub-menu: Overview, Leads, Customers, Follow-ups, Test drives)

- **Overview:** active leads, follow-ups due (overdue · today · later), scheduled test drives and customers; the
  lead pipeline by status (each stage opens the filtered list); follow-ups due today or overdue; upcoming test drives.
- **Leads:**
  - a list with search (name, phone digits, email, model or id) and filters for status (including "active"),
    source and assigned executive (including "unassigned");
  - a create form with an optional first follow-up date, and an edit form;
  - a lead page with details, **Convert to customer**, **Mark lost**, **Delete** (administrators), and the lead's
    follow-ups and test drives.
- **Customers:** a searchable list, **Add customer**, and a profile page with edit, delete (administrators), the
  customer's enquiries, follow-up history, test drives and bookings (for roles that can read bookings).
- **Follow-ups:** Overdue, Due today, Upcoming, Completed and All tabs. Schedule (for a lead or customer, with a
  channel, purpose and assignee), complete with the outcome and an optional next follow-up, or cancel.
- **Test drives:** Scheduled, Completed, Cancelled and All tabs. Schedule an in-stock vehicle with a date, time and
  sales executive; complete with feedback and a rating; or cancel.
- **Conversion:** links the lead to an existing customer (same phone, or one already linked) or creates a new
  customer, says which happened, and keeps the lead's whole history. It never creates a duplicate.
- Every list and page has loading, empty and error states; form errors from the API appear under the field they
  are about (for example a duplicate phone or a test-drive slot that is taken).
- **Roles:** Sales Executives can do everything except delete; administrators can also delete; Inventory and
  Accounts users cannot open CRM. Buttons a role cannot use are hidden, and the API enforces the same rules.
- **Dashboard integration:** "Active leads" counts New, Contacted and Interested leads. Pending tasks now come
  from CRM follow-ups and scheduled test drives, plus "Plan a follow-up" for active leads with none scheduled.
  CRM tasks link to the follow-ups page, the test-drives page or the lead.

**How it is built**

- **API** (`modules/crm`): leads, customers, follow-ups and test drives services and controllers, an overview
  service (`/crm/summary`, `/crm/sales-executives`) and shared rules in `crm.rules.ts`. 24 endpoints; see
  `docs/architecture.md`, "CRM", for endpoints, rules and assumptions.
- **Shared types:** `shared-types/src/crm.ts` rewritten (lead statuses, follow-ups, test drives, request and
  response types, `CrmSummary`). `Lead.nextFollowUpOn` was removed: it is now worked out from follow-ups.
- **Common code:**
  - a `'time'` (HH:MM) string format;
  - `validateQuery()` for query strings;
  - `FieldConflictException` (409 with a field);
  - India-time date helpers moved to `common/dates.ts`.
  `GET /api/sales/bookings` accepts `?customerId=`.
- **Web:**
  - pages in `app/crm/` and components in `components/crm/`;
  - `lib/api/crm.ts` and `lib/crm/labels.ts`;
  - new `TextAreaField`, `withQuery`, `formatTime`, `useDebouncedValue`, and a `keepData` option for
    `useApiQuery`.
  - The CRM placeholder text was removed from `lib/modules.ts`.
- **Mock data:**
  - new `follow-ups.json` (18) and `test-drives.json` (8);
  - leads and customers reworked: 17 leads, of which 9 active, 6 converted and 2 lost; 19 customers.
  - Prospects that were stored as customers are now leads, and every converted lead points to its customer.
  - Other files unchanged.
- No new npm packages.

**Assumptions** are listed in `docs/architecture.md`, "CRM". In short:
- statuses follow the spec;
- phone is the duplicate key;
- follow-ups are the single source of the next follow-up date;
- follow-ups and test drives use the leads permissions;
- a converted lead stays converted;
- marking a lead lost cancels its open follow-ups and test drives;
- vehicle of interest stays free text, with suggestions from stock.

**Verification performed**

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | **88 passed, 0 failed**. 12 new end-to-end CRM tests cover filters, the contact rule, phone auto-link, duplicate-free conversion with history kept, conversion without a phone, the follow-up lifecycle, lost-lead cancellation, test-drive rules, customer duplicates, search and deletion, the bookings filter and sales executives, dashboard figures, and admin delete. Dashboard tests were updated for the new statuses and task sources. |
| `npm run build` | Pass; 16 web routes (2 of them dynamic: lead and customer pages) |
| Browser checks, CRM (headless Edge, scripted) | **21 of 21 passed** |
| Browser checks, Dashboard regression | **14 of 14 passed** (figures updated for the new seed data) |
| Browser checks, Phase 3 regression | **13 of 13 passed** (sign-in, roles, users admin, sessions, mobile) |

The CRM browser checks covered:

- overview counts and the pipeline;
- leads search and every filter, plus the empty-filter state;
- client and API validation on the lead form;
- creating a lead with its first follow-up, then editing it;
- scheduling a test drive and the slot clash shown on the time field;
- completing a follow-up (status moves to Contacted);
- converting (customer created, history kept, no new activity on the converted lead);
- the customer profile;
- a duplicate customer phone shown on the field;
- customer delete blocked while enquiries exist;
- follow-up tabs, the lead/customer picker and cancel;
- the test-drive tabs, and refusal to complete a future drive;
- mark lost cancelling open activity;
- the dashboard reflecting the changes;
- Sales Executive rights, administrator delete, and Inventory and Accounts blocked;
- lead not found;
- 375 px layouts of five CRM pages;
- a failing list showing its error and retry.

**Note:** `REQUIREMENTS.md`, named in the CRM brief, does not exist in the project. Requirements and rules are
recorded in this file and in `docs/architecture.md` instead.

### Phase 4, module 3: Sales ✅

**What it does** (pages under **Sales**, with a sub-menu: Overview, Quotations, Bookings, Deliveries)

- **Overview:** open quotations (value, and accepted but not booked), active bookings (awaiting a vehicle, ready to
  deliver), outstanding balance, sales this month (delivered, with revenue excluding GST); bookings ready for
  delivery; bookings waiting for a vehicle; availability by variant from Inventory.
- **Quotations:**
  - a list with search (customer, phone, model, id) and filters for status (including "open"), sales executive
    and booked or not;
  - a form that picks a CRM customer and a model and variant from the catalogue, fills in the current
    ex-showroom price, takes the charges and discount, and shows the on-road total as you type;
  - a quotation page with edit (draft or sent), **Mark sent**, **Customer accepted**, **Customer rejected**,
    delete (administrators), and, once accepted, a **Convert to booking** form showing availability.
  - Quotations past their validity show as Expired; moving "Valid until" forward reopens them.
- **Bookings:**
  - a list with search (reference, customer, phone, model, VIN) and filters for status (including "active"),
    delivery stage, balance and sales executive;
  - a booking page with details, edit, cancel with a reason, delete (cancelled, no payments, administrators);
  - **Account:** payable, received, outstanding, adjustments and every payment (booking advance and later
    payments as separate records); **Record payment** (Accounts, Administrator) and **Adjust payable**
    (Administrator only);
  - **Vehicle:** allocate or change from matching stock, in the yard first (Inventory, Administrator);
  - **Delivery:** the readiness checklist, preparation (PDI, documents, accessories, delivery date, notes) and,
    once ready, **Mark delivered**, which completes the sale.
- **Deliveries:** bookings by stage (Scheduled, Ready, Preparing, Awaiting vehicle, Delivered) with what is still to
  do for each.
- Loading, empty and error states throughout; API errors appear on the field they are about.
- **CRM integration:** the customer profile lists the customer's quotations (with a **New quotation** shortcut
  that preselects them) and bookings, and sums their purchases (delivered bookings). Customers with quotations or
  bookings cannot be deleted.
- **Inventory integration:** prices, colours and availability come from vehicles; allocation reserves the vehicle
  (`allotted`), cancellation releases it, delivery marks it `sold`.
- **Finance integration:** payments are the shared `payments.json` records (Finance lists them), and
  `POST /api/finance/payments` applies the same balance rule when a booking is given. Completed bookings are what
  Finance will invoice and summarise.
- **Dashboard integration:** a completed sale is now a **delivered booking**; revenue is the delivered sale value
  excluding GST; bookings tasks (allocate, invoice, collect payment, hand over) follow the new statuses and link to
  the booking page.

**How it is built**

- **API** (`modules/sales`): quotations and bookings services and controllers, an overview service
  (`/sales/summary`, `/sales/catalogue`), schemas, and pure rules in `sales.calculations.ts`. 20 endpoints; see
  `docs/architecture.md`, "Sales", for endpoints, rules, roles and assumptions.
- **Shared types:** `shared-types/src/sales.ts` rewritten (price breakdown, quotation, booking with delivery and
  adjustments, views, requests, catalogue, overview). `Payment.purpose` added; `PermissionAction` gains `approve`;
  `RecentSale` is now a delivered booking and `RecentBooking` carries the reference.
- **Other API changes:**
  - the payments repository moved from Finance to Sales;
  - Finance's payment service checks the booking balance;
  - CRM blocks deleting customers with quotations or bookings;
  - Dashboard sales figures and booking tasks use the new rules.
- **Web:**
  - pages in `app/sales/` and components in `components/sales/`;
  - `lib/api/sales.ts` and `lib/sales/labels.ts`;
  - shared `ui/SubNav` (CRM and Sales sub-menus);
  - `Crm.module.css` became `ui/Records.module.css` so CRM and Sales share one layout;
  - card headers now wrap their buttons under the title on narrow screens;
  - the Dashboard tables, captions and task links and the CRM customer profile were updated;
  - the Sales placeholder text was removed from `lib/modules.ts`.
- **Mock data:**
  - new `quotations.json` (25: 19 booked, 1 accepted and not booked, 2 drafts, 1 sent, 1 expired, 1 rejected);
  - `bookings.json` rebuilt: 19 bookings, of which 11 completed, 1 cancelled, 3 allocated and 4 confirmed;
  - `payments.json` rebuilt: 32 payments, each booking with its booking-amount payment;
  - `roles.json`: the Administrator gains `bookings:approve`.
  - Customers, leads, follow-ups, test drives, vehicles and invoices are unchanged.
- No new npm packages.

**Verification performed**

| Check | Result |
| --- | --- |
| `npm run typecheck` / `npm run build` | Pass; 23 web routes (4 new static Sales pages, 2 dynamic: quotation and booking) |
| `npm test` | **114 passed, 0 failed**. New: `sales.spec.ts` unit tests (pricing, statuses, balances, references, readiness, availability), 9 Sales end-to-end tests (quotation validation and statuses, conversion and its booking-amount payment, availability refusal, allocation and the single-active-booking rule, balance enforcement in Sales and Finance, admin adjustment, cancellation releasing the vehicle, delivery readiness and completion on the Dashboard, list filters) and 6 role checks. Dashboard tests updated for delivery-based sales. |
| Browser checks, Sales (headless Edge, scripted) | **18 of 18 passed** |
| Browser checks, Dashboard regression | **14 of 14 passed** (figures updated: sales now counted at delivery) |
| Browser checks, CRM regression | **21 of 21 passed** |
| Browser checks, Phase 3 regression | **13 of 13 passed** |

The Sales browser checks covered:

- the overview;
- quotation filters (including expired) and search;
- the quotation form: client errors, the price filled from Inventory, the live total, and an API error shown on
  "Valid until";
- sent → accepted → convert, landing on the new booking with its payment;
- allocation from matching stock;
- an over-balance payment refused, an admin adjustment, then full payment;
- delivery preparation and **Mark delivered**;
- the sale on the Dashboard;
- booking filters and the deliveries stages;
- cancelling with a reason;
- the CRM profile's quotations, bookings and purchases;
- what Sales Executive, Accounts and Inventory users can and cannot do;
- not-found pages;
- 375 px layouts of seven Sales pages;
- a failing list's error and retry.

**Note:** `REQUIREMENTS.md`, named in the Sales brief, does not exist in the project. Requirements and rules are
recorded here and in `docs/architecture.md`.

### Phase 4, module 4: Inventory ✅

**What it does** (pages under **Inventory**, with a sub-menu: Overview, Stock, Receiving, Catalogue)

- **Overview:** available, reserved, incoming (in transit, awaiting inspection, failed) and total stock; stock value
  at cost; deliveries this month; ageing buckets; the receiving queue; variants low on stock.
- **Stock:** every vehicle by VIN with search (VIN, engine number, model, colour, booking, customer) and filters for
  status and variant; "Add incoming vehicle".
- **Vehicle page:** record, arrival and inspection, the booking holding it (linked to Sales), the variant's
  specification; **Record arrival**, **Inspect** (passed or failed with notes, inspect again), edit, delete
  (administrators, mistakes only).
- **Receiving:** queues for in transit (with expected dates), awaiting inspection and inspection failed.
- **Catalogue:** models and variants with manufacturer, fuel, transmission, colours, indicative price,
  specifications and stock (available, reserved, incoming, bookings waiting, low stock); add, edit, deactivate,
  delete when unused.

**Rules:** unique VIN and engine number; only received and inspected vehicles are available; only available
vehicles can be allocated (Sales); reserved and delivered statuses change only through Sales; a reserved vehicle
cannot change colour; delivered vehicles are not stock. Details in `docs/architecture.md`, "Inventory".

**Integration**

- Sales: the catalogue (price, colours, availability) now comes from Inventory variants; allocation needs an
  available vehicle; cancelling returns it to available; the vehicle on a booking links to its Inventory page.
- Dashboard: the stock card shows "awaiting inspection" and "reserved"; `LOW_STOCK_THRESHOLD` moved to Inventory.
- CRM: test drives list available vehicles; lead model suggestions come from the catalogue.
- Finance (later): vehicles carry a purchase price and manufacturer reference.

**Files**

- API: `modules/inventory/` (`inventory.calculations.ts`, `vehicles.schema.ts`, variants repository, service and
  controller; vehicles service and controller rewritten); a `list` rule in the validator (colours); Sales
  `sales.calculations.ts` (`catalogue`, `isAllocatable`), `bookings.service.ts`, `quotations.service.ts`,
  `sales-overview.service.ts`; Dashboard `dashboard.calculations.ts`.
- Shared types: `inventory.ts` (variants, vehicle fields, `received` status, views, requests, summary);
  `CatalogueItem` and `StockSummary` gain fields.
- Web: `app/inventory/*`, `components/inventory/*`, `lib/api/inventory.ts`, `lib/inventory/labels.ts`; small changes
  to Sales (booking vehicle card, overview, availability text), CRM (vehicle lists) and the Dashboard caption.
  The Inventory placeholder was removed from `lib/modules.ts`.
- Seed: new `vehicle-variants.json` (10 variants); `vehicles.json` migrated (variant, engine number, manufacturer
  reference, purchase price, inspection, expected arrival) plus VEH-0029 (awaiting inspection) and VEH-0030
  (inspection failed). Dashboard and Sales figures are unchanged, except the new "awaiting inspection: 2".

**Tests**

- API: 127 tests (unit: `inventory.spec.ts`, validator lists, Sales catalogue and allocation; end to end: catalogue,
  vehicle create and checks, receive and inspect, allocation refused until inspected, filters and summary).
- Browser: `05-inventory.spec.ts` (11 tests). In `04-sales`, the in-transit allocation test now expects refusal
  (05 receives, inspects and allocates that vehicle); a delivered vehicle reads "Delivered". 78 tests in all, passing.

### Phase 4, module 5: Finance ✅

**What it does** (pages under **Finance**, with a sub-menu: Overview, Invoices, Payments, Expenses, GST rates)

- **Overview:** invoiced, collected, outstanding (unpaid and part-paid counts) and expenses for a chosen period;
  tax on invoices (taxable, GST, cess); bookings still to invoice; expenses by category; the largest outstanding
  invoices.
- **Invoices:** list with search (number, customer, booking, VIN), a status filter (not fully paid, unpaid,
  partially paid, paid, cancelled) and dates. **New invoice** from an allocated or delivered booking, showing the
  total, rate and amount already received. **Invoice page:** customer, booking, vehicle and VIN, price lines, tax
  split, payments with total received and outstanding, **Record payment** (amount, mode, date, transaction
  reference) and **Cancel invoice** (with a reason).
- **Payments:** the full payment history with search, mode and date filters, linked to bookings and invoices.
- **Expenses:** add, edit, filter by category and dates; administrators delete.
- **GST rates:** the per-model table with an "illustrative rates" notice; administrators add, edit and delete rows.

**Rules:** one active invoice per booking; only allocated or delivered bookings; amounts from the booking's agreed
price and the model's GST/cess rate; payments only on active invoices and never above the outstanding balance;
payment status worked out from payments; a delivered sale's invoice cannot be cancelled; while invoiced, Sales cannot
adjust, re-allocate or cancel the booking. Details in `docs/architecture.md`, "Finance".

**Integration**

- Sales: the flat 28% (`DEMO_GST_RATE`) is replaced by the rate table for revenue; the booking page links to its
  invoice and hides adjust, change-vehicle and cancel while invoiced; payments are one shared collection.
- Dashboard: **revenue figures changed** because GST now uses per-model rates (for example November ₹31.70 L →
  ₹34.09 L, December ₹19.85 L → ₹19.06 L); the revenue card adds collected and outstanding; "Issue the invoice"
  tasks cover allocated and delivered bookings without an active invoice and open New invoice with the booking.
- Inventory: invoices show the booking's vehicle and VIN, linked to its Inventory page.

**Files**

- API: `modules/finance/` (`gst.ts`, `finance.calculations.ts`, `finance.schema.ts`, invoices, payments, expenses,
  GST rates and summary services, three controllers, repositories); Sales `sales.calculations.ts`,
  `bookings.service.ts`, `sales-overview.service.ts`, `sales.module.ts`; Dashboard calculations and service.
- Shared types: `finance.ts` rewritten; `PermissionResource` gains `expenses`; `SalesSummary` gains `collected`
  and `receivables`; `BookingDetail` gains `invoice`.
- Web: `app/finance/*`, `components/finance/*`, `lib/api/finance.ts`, `lib/finance/labels.ts`; booking page and
  account card, Dashboard revenue card and task links. The Finance placeholder was removed from `lib/modules.ts`.
- Seed: new `gst-rates.json` (6 illustrative rows) and `expenses.json` (14 records, Sept–Dec 2026);
  `invoices.json` migrated (numbers, amounts at the table rates, active/cancelled; the old draft for BKG-0015 is
  gone, so that booking is "to invoice"); payments of invoiced bookings carry `invoiceId`; `roles.json` adds
  `expenses` and `invoices:approve`.

**Tests**

- API: 146 tests (unit: `finance.spec.ts` for rate lookup, tax split, invoice amounts and lines, payment status and
  numbering; Dashboard and Sales tests updated for rates, collections and invoice tasks; end to end: invoice list
  and detail, eligibility and duplicates, Sales locks, payments within balance, cancel and re-invoice, summary,
  expenses, GST rates and roles).
- Browser: new `06-finance.spec.ts` (11 tests); `02-dashboard` revenue values and `01-auth` Finance page updated;
  `04-sales` uses BKG-0015 for the Sales Executive cancel check (BKG-0013 is invoiced). 89 tests in all, passing.

### Finance: compact pages, floating actions and reports (11 December 2026) ✅

Since 17 December 2026 the floating buttons are beside the page title on wider screens (the chat button took that
corner); phones keep the bottom bar.

Web only; no API, data or permission change.

- **Invoice page:** buttons (Record payment, Cancel invoice) float in a row at the bottom (`ActionBar`); the Collection
  card is gone; details, amounts and tax are one "Invoice details" card; Payments is a received/still-due bar over a
  compact row list (tap for the full payment).
- **New invoice:** the "Waiting for a vehicle" list is removed; a booking that cannot be invoiced gets one short notice.
- **Overview:** one card with Invoiced, Collected and Outstanding (and this period's paid vs still-due bar), one
  Expenses card; Tax on invoices, Collection, the four metric cards and the outstanding table are gone. Floating bar:
  Reports, Outstanding (opens a box of every invoice not fully paid, largest first) and New invoice.
- **Reports:** a form to pick reports, Excel or PDF and a timeframe (see `architecture.md`, Finance assumptions).
- **Checks:** typecheck; pages looked at at 1440 and 375 px; an Excel file opened and read back (six sheets) and the
  PDF page printed. Test suites not run; `06-finance`, `08-workflows`, `01-auth` and the `rows()` helper in
  `e2e/support.ts` were updated for the new layout, and `06-finance` has a new reports test.

### Phone design (11 December 2026) ✅

Presentation only; no data, rule, permission or API change. Desktop was compared page by page with the version before.

- **Navigation:** sections in a bottom bar (the role's own; four, then "More"); the top bar has the section's name, the
  needs-attention count and the user; sub-tabs are chips that swipe, fading on the side with more.
- **Lists:** every table is a list of compact rows (`PhoneList`), grouped by month or day with totals where dated, under a
  summary card (`SummaryCard`) with the page's key figure. Late rows have a red edge and "6 days late".
- **Filters** open in a bottom sheet beside the search; the main action floats above the bottom bar.
- **Records:** status, next step and a compact stepper first; the main action stays in a bar at the bottom.
- **Overviews** start with what needs attention. The road to delivery is a count per stage and a short "stuck" list (also
  on small tablets).
- **Forms** stay boxes, with grouped fields and Save and Cancel always in view.
- **Different on phones:** filter choices use the phone's own picker, so they are not narrowed by typing.
- **Checks:** typecheck; every page, tab, record and form looked at at 375 px; pages at 320 px and in each role; main
  actions tried by touch on a private copy. The test suites were not run; the phone test in `e2e/06-finance.spec.ts` is new.

### Shared table style (11 December 2026) ✅

Presentation only: data, sorting, filtering, links and actions are unchanged.

- **One header** per table (`TableCard`): title and count, search and filters, main action.
- **Rows:** normal-case column labels, lighter dividers, a hover highlight; the main item in dark underlined text with
  its reference below; codes in a fixed-width font; finished or switched-off rows faded.
- **Icons:** initials for people, cars for vehicles, role icons on Users, channel icons on Follow-ups.
- **Statuses:** a dot and a word; amber and red keep the filled badge. Lost leads are now red.
- **Bookings:** one status, with a note only when a step is late. The step bar and "Next: …" line are gone from the
  list; a booking's own page still shows both.
- **Checks:** typecheck, and every page looked at on desktop and phone widths on a private copy. The browser tests were
  updated to match but have **not been run** yet.

### UI polish pass (10 December 2026) ✅

Presentation only: no API, data, calculation, workflow or permission changes.

- **Lists:** text left, amounts right; one title per page with its count; compact filters with one "Clear filters"
  (also inside "no results"); counted filter pills that open on the first one with records.
- **Colour:** one meaning per status colour (see `ui/Badge.tsx`); red is for late or wrong only; chart green is a teal
  that stays apart from red for colour-blind readers; vehicle colours have a swatch.
- **Detail pages:** a "Next step" strip with the existing action; one badge and one reference; cancel and delete in a
  "⋯" menu. Leads and customers have one Activity card (planned, then history) instead of separate tables.
- **Forms:** focus starts in the first field; long forms are grouped with Save and the total in view; rupee fields
  group digits while typing.
- **Pages:** one-tap attendance register; permission grid on Users & roles; compact road to delivery on Sales overview
  and Deliveries, and a list on phones.
- **Phones:** a Sections menu, table rows as cards, filters folded, main action fixed at the bottom.
- **Removed:** the API indicator, the System status card and file names in captions. `GET /api/health` is unchanged.
- **Checks:** typecheck, and screens and main actions tried on a private copy. The browser tests were updated to
  match but have **not been run** yet.

### UI consistency pass (10 December 2026) ✅

- **Top bar** replaces the sidebar: brand, section tabs (underlined when active), user. Pages use the full width.
- **Needs attention** strip on every page of each module and on the Dashboard (replaced by the top-bar menu below).
- **Summary cards:** label, big number, one context line; the whole card links. No "Open X →" footers or "Current" tags.
- **Period picker** (a dropdown since 2026-12-17: Today / This week / This month / Custom dates) in the header of Dashboard, Finance and Attendance; the range shows
  once under the title. "Last month", "Last 90 days" and "This financial year" presets were replaced by Custom.
- **Badges for status only;** counts, dates, tax and filter notes are plain text.
- **Tables:** main identifier first with its reference underneath; Users & roles dropped its Employee column.
- **Tasks:** Dashboard tasks, CRM follow-ups and test drives, Sales bookings use one task row with an action button.
  Sales "Ready for delivery" and "Waiting for a vehicle", and Dashboard recent sales and bookings, are tabbed cards.
- Login: sample users above the email form.

### Charts and the needs-attention menu (10 December 2026) ✅

- **Charts** (`components/charts/`, plain CSS, no new package): `SegmentedBar` (parts of a whole), `BarList` (ranked
  or staged bars), `ActivityChart` (stacked daily columns). Hover or focus shows details; each has a text legend and
  screen-reader text. Fixed palette in `charts/palette.ts`.
- **Where:** Dashboard (collected vs still due, stock mix, follow-ups on track vs overdue, "Daily activity" by day,
  task ages, attendance); CRM (follow-ups, lead pipeline); Sales (active bookings, booking progress); Inventory
  (incoming, stock mix); Finance (collected vs due, unpaid vs part paid, expenses by category); Attendance summary.
- **API:** `GET /api/dashboard/activity?from&to` (signed in; series filtered by the role's read permissions).
- **Needs attention** is now one menu in the top bar: overdue and due-today work grouped into actions ("Call 8
  leads", "Allocate 2 vehicles", "Inspect a vehicle"), each counted once, longest wait first, top five, linking to the
  record (one) or the filtered list (several); "All caught up" when empty. The per-module strips were removed.
- Browser: `02-dashboard` gains a charts and menu test (not yet run).

### Illustrated graphics (10 December 2026) ✅

Custom SVG drawings replace most plain charts (`components/charts/`, no new package); all drawn from live records.

- **Delivery pipeline** (Dashboard, Sales, Deliveries): four interlocking arrows, Booked → Allocated → Invoiced →
  Delivered (this month, green), each with its number of bookings and a red "N late" tag below. Redrawn 17 December
  2026, with Finance's Revenue vs target card (total first, then a line per source). Single-record tracks on booking, quotation, vehicle and
  lead pages; a small car on the tracker in the bookings list.
- **Lead funnel** (CRM): leads that got at least as far as each stage. CRM has the funnel because enquiries drop out;
  bookings mostly do not, so Sales has the road. A lost lead's last stage is not recorded: it counts as an enquiry only.
- **Showroom floor** (Inventory; small on the Dashboard): a car per vehicle by status and body shape.
- **Collection gauge** (Dashboard, Finance, invoice): paid share of the invoices dated in the period, so both parts
  share one total.
- **Lead and team figures**, **task ring** (share and lateness), **day strip** (enquiries, bookings, deliveries, and due
  dates missed by tasks still open), **empty-state pictures** on every list.
- **API:** `BookingView.journey` and `invoicedOn`; `invoiced.received` in the Finance summary; `invoiced` in the
  dashboard sales summary. No seed data change.
- Tests written, not yet run: `bookingJourney` (`sales.spec.ts`); graphics checks in `02`, `03` and `05`.
- Browser tests edited to match (not run).

### Feedback round: CRM fixes, form boxes, typed filters (8 December 2026) ✅

- **CRM overview:** the Follow-ups metric now counts every open follow-up (overdue + today + later), so adding or
  completing any follow-up changes it; the "Follow-ups due" card still lists overdue and today.
- **New invoice:** confirmed bookings without a vehicle are listed as "Waiting for a vehicle" (with links) instead of
  silently missing; the rule is unchanged (a vehicle must be allocated before invoicing).
- **Vehicle allocation:** an explicit "Allocate vehicle" / "Change vehicle" button on the booking's Vehicle card opens
  the picker (Administrator and Inventory Manager).
- **Confirmation box:** `ConfirmDialog` / `useConfirm()` replaced all 18 `window.confirm` calls.
- **Form boxes:** every create, edit and action form opens in a centred `Modal`; `/new` routes show the list with the
  box open. Delivery ("Prepare handover", "Hand over"), arrival ("Record arrival") and inspection ("Inspect vehicle")
  now open from buttons.
- **Typed filters:** `ComboField` replaces drop-downs in every `FilterBar` and the dashboard period.
- Browser tests updated for the above (helpers `dialog()` and `chooseFilter()`; confirmations accepted with a locator
  handler); typecheck passes. The suites were not run in this round.

### Phase 6B: Final refinement and documentation ✅

**UI refinement** (every page checked at 375, 768 and 1440 px; no page scrolls sideways):

- **Phones:** list filters fold behind a "More filters" toggle (new `FilterBar`, used by all 11 lists), so the list
  starts near the top; tables drop minor columns (`hideOnPhone` on `DataTable`) and show a scroll shadow; compact
  list rows and booking advance boxes. The slide-in menu and scrolling sub-navigation were already in place.
- **Text:** page and card subtitles, field hints, empty states and notes cut to a few words across all modules.
- **Consistency:** counts read "1 invoice" / "3 invoices" (new `plural()`; fixed "1 invoices" on Finance and
  Inventory); cards that hold a table are flush to the edges; the desktop Dashboard columns are balanced (Stock and
  demand moved to the left column).

**Technical review**

- Production start (`npm run build`, `npm start`) checked: health, sign-in, data with a token, 401 on a wrong
  password and without a token, CORS allowed for the web app and refused for other origins, web pages served.
- **New:** basic security headers on the API (`app.setup.ts`; `X-Powered-By` hidden, `Cache-Control: no-store`) and
  the web app (`next.config.ts`), without new packages. Unchanged and sound: validated config, token secret required
  in production, demo sign-in off in production, no stack traces in responses.
- `npm audit`: 2 low advisories (`minimatch` in the dev-only Nest CLI), unchanged; fix would be a breaking
  downgrade.

**Documentation:** new [requirements.md](requirements.md), [data-model.md](data-model.md),
[workflows.md](workflows.md) (the workflow section moved here from architecture) and
[coding-guidelines.md](coding-guidelines.md). README, architecture (endpoint list, role permissions, security,
responsive patterns), this file and `CLAUDE.md` updated.

**Files:** web `components/ui/FilterBar.tsx` (new), `DataTable.tsx`, `DataTable.module.css`,
`Records.module.css`, `lib/format.ts`, `next.config.ts`, 11 list components, the Dashboard view and about 30 module
components (text, columns); `sales/Sales.module.css`; API `app.setup.ts`; tests `api.e2e.spec.ts` (headers) and
`e2e/08-workflows.spec.ts` (plural wording). No seed data changed.

**Tests:** API 193 (new: security headers), browser 109, all passing. Typecheck and build pass.

### Phase 6A: Testing and bug fixing ✅

**What was done:** every module and the four workflows were tested again, and new tests were added that sweep the
whole app (every route, every page, every role, simultaneous and malformed requests). Unused code was removed.

**Issues found and fixed**

| Priority | Issue | Fix |
| --- | --- | --- |
| Critical (data corruption) | Two requests arriving together could both pass a cross-collection check: **two active invoices for one booking** was reproduced; double allocation and overpayment had the same weakness. | `WriteLockInterceptor`: changes run one at a time across the app (reads unaffected). |
| High (access / wrong data) | Sales pages asked for `/crm/sales-executives`, which needed `leads:read`, so **Accounts and Inventory got 403s** and saw ids (`EMP-0002`) instead of names, with an empty executive filter. Every role saw ids for **former staff** (Kavita Deshmukh) and for hand-overs by non-sales staff. | The endpoint returns every employee's name with `assignable`; any signed-in user may read it. Pickers offer only assignable people (keeping a record's current person, marked "cannot take new work"); list filters include former staff; form defaults never pick someone inactive. |

No other failures were found: all existing tests passed before the changes. The new sweeps found no route answering
500, no route without an access rule, and no page error for any role.

**Clean-up:** removed the unused `StatCard` component and styles, the web `updateAttendance` call (the register
replaces it), Finance's unused `rangeQuerySchema`, and the unused `AllocationOption` type; removed dead imports.
`noUnusedLocals` and `noUnusedParameters` are now on for every project, so `npm run typecheck` reports unused code.

**Tests:** API 192 (new: `route-permissions`, `concurrency`, `robustness`; shared `routes.ts`); browser 109 (new
`09-smoke`, 5). Typecheck and build pass. No seed data changed.

### Phase 5: Workflow integration ✅

**What was done:** the modules were checked and tested as one ERP along the four workflows (customer to sale,
vehicle management, financial management, employee management). Most links were already in place from Phase 4;
testing found two gaps, now fixed, and one missing Dashboard figure. Details in `docs/architecture.md`, "Workflow
integration (Phase 5)".

**Fixes and additions**

- **A booking closes the customer's open enquiry** for the booked model (lead → Converted). Before, a repeat
  customer's lead stayed active after booking, so the Dashboard counted the demand twice and kept a "Plan a
  follow-up" task.
- **A vehicle with a scheduled test drive cannot be delivered** (409 with the test drive named). Before, a car could be
  sold with a test drive still booked on it.
- **Dashboard:** the Active leads card now shows follow-ups due and overdue (`LeadsSummary.pendingFollowUps`,
  `overdueFollowUps`).
- Docs: the "deleting referenced records" known issue was out of date (vehicles on bookings or test drives are
  already kept) and is removed.

**Files:** API `sales.calculations.ts` (`leadsWonByBooking`), `quotations.service.ts`, `bookings.service.ts`,
`dashboard.calculations.ts`, `dashboard.service.ts`; shared type `LeadsSummary`; web `DashboardView.tsx`. Tests:
new `test/integrity.ts`, `integrity.spec.ts`, `workflows.e2e.spec.ts`, `e2e/08-workflows.spec.ts`; `sales.spec.ts`,
`dashboard.spec.ts` and `api.e2e.spec.ts` (integrity check at the end) extended. No seed data changed.

**Tests:** API 183 (new: 16 workflow steps, 2 integrity, 2 unit); browser 104 (new `08-workflows`, 6). All passing.
Typecheck and build pass.

### Phase 4, module 6: Employees ✅

**What it does** (pages under **Employees**, with a sub-menu: Directory, Attendance, Departments; Administrator only)

- **Directory:** search (name, ID, designation, phone, email), department and status filters (active by default);
  **Add employee**; **employee page** with profile, Edit, Make inactive / Reactivate, Delete (only without
  history), **Application access** (give access with a role, change role, disable or enable) and this month's
  attendance.
- **Attendance:** a **daily register** for active staff (status and notes, "Mark the rest present", save the day),
  a summary for a period, and records filtered by employee, status and dates.
- **Departments:** add, rename, describe; delete only when empty (Sales is kept).

**Rules:** unique employee IDs (system ids), emails and phones; one department per employee; only active employees
can sign in or use the app; every account has a role and one employee at most; no duplicate attendance for an
employee and date; inactive employees cannot be given new leads, follow-ups, test drives, quotations, bookings or
deliveries. Details in `docs/architecture.md`, "Employees".

**Integration**

- Auth/Users: making an employee inactive disables their account at once, and sign-in checks the employee too;
  accounts are the existing users and roles, linked by `employeeId`. Users admin shows each account's employee.
- CRM and Sales: sales executives are active Sales-department employees; assigning inactive staff is refused.
- Inventory: inspectors are employees and cannot be deleted while referenced.
- Dashboard: new "Workforce" card (administrators): active staff, per department and today's attendance. Other
  Dashboard figures are unchanged.

**Files**

- API: `modules/employees/` (departments and attendance repositories, `employees.rules.ts`,
  `employees.calculations.ts`, `employees.schema.ts`, three services, three controllers); `users.service.ts`;
  `auth.service.ts` and `auth.module.ts`; CRM leads, follow-ups, test drives, overview; Sales quotations and
  bookings; Dashboard controller and service.
- Shared types: `employees.ts` rewritten (departments, attendance, summaries).
- Web: `app/employees/*`, `components/employees/*`, `lib/api/employees.ts`, `lib/employees/labels.ts`,
  `components/dashboard/TeamToday.tsx`, Dashboard view, Users admin. The last placeholders (`lib/modules.ts`,
  `components/modules/`) were removed.
- Seed: new `departments.json` (5) and `attendance.json` (42 records, 1–7 December 2026); `employees.json` uses
  `departmentId`, adds two employees and marks Kavita Deshmukh inactive.

**Tests**

- API: 162 tests (unit: `employees.spec.ts`; end to end: employees, duplicates, departments, attendance and the
  register, summary, deactivation removing access, inactive staff refused for new work, delete rules, roles).
- Browser: new `07-employees.spec.ts` (9 tests). 98 tests in all, passing.

### Tooling: browser tests and project instructions (8 December 2026)

- **Playwright** (`@playwright/test`, dev dependency, agreed with the user) replaces the ad-hoc browser scripts:
  `npm run test:ui`, 68 tests in `e2e/` (auth and API-down screens 15, dashboard 14, CRM 21, Sales 18), all passing in about a minute
  once the servers are up. See `docs/architecture.md`, "Browser tests".
- **`CLAUDE.md`** at the root holds the standing instructions (scope, checks, report, conventions), so module specs
  only need to describe the module.
- **Decisions for coming modules**, recorded in `CLAUDE.md`:
  - Inventory: vehicles are added and received in Inventory; allotted and sold change only through Sales actions.
  - Finance: invoices are created from a booking, with amounts from its agreed price, one per booking.
  - GST: a per-model rate table (GST % + cess %) replaces the demo flat 28%, for Sales, the Dashboard and Finance.

### Deal workflow: one page from enquiry to handover (14 December 2026)

- **Deal page** (`/crm/leads/:id`): the lead page carries the sale to delivery. Eight-stage track (New, Contacted,
  Interested, Quotation, Booked, Allocated, Invoiced, Delivered) with follow-up markers; once booked, the
  booking's Account, Vehicle and Delivery cards (reused from Sales) on the same page.
- **One next step**: the booking's step once booked; otherwise anything due, then book an accepted quotation, chase a
  sent one, send a draft, raise a quotation (customer and vehicle of interest prefilled), then planning. Each opens its
  popup on the page (quotation, booking, invoice, payment, allocation, handover).
- **Hand-offs**: booking tasks carry `leadId` (API `leadOfBooking`); users who can read leads open the deal page from
  the dashboard, others keep the Sales or Finance page.
- **Pipelines** (`/crm/pipeline`): every open deal by stage, in Leads (New to Quotation) and Bookings tabs; walk-in bookings without a lead too; Delivered shows
  this month only.
- **Quote a lead directly**: no "Convert to customer" before a quotation; booking a lead's quotation makes the customer
  and confirms the lead. Convert stays available in the lead page's **Actions** menu (with follow-up, test drive, new
  quotation, mark lost, delete). `RowMenu` takes `text` for a worded trigger.
- **Quotation form**: "Save draft" and "Mark as sent" buttons replace the "Save as" field (editing a draft shows both;
  a sent one shows "Save changes"). On the lead page the Quotations card is replaced by a "View quotation" button by Edit (a menu
  when there are several; a draft opens in a popup there, others open the quotation page).
- **CRM overview**: Lead pipeline beside Follow-ups due and Upcoming test drives (stacked); the Active leads and
  Follow-ups metric cards are gone. Those two lists show "8 days overdue" right after the name (`TaskList tagBesideTitle`).

### Procurement in Inventory (15 December 2026)

- **Pages:** `/inventory/procurement` (purchase planning with suggested quantities, purchase orders list),
  `/inventory/procurement/new`, `/inventory/procurement/:id` (order, allocation and dispatch, one next step).
- **Flow:** plan → draft order → place → manufacturer allocates units (VINs optional at first) → dispatch creates the
  vehicle in transit → the existing Receiving and inspection. Counts ordered, allocated, dispatched, in transit and
  received per order and line.
- **Rules:** unique PO reference; VIN and engine number unique across vehicles and orders; only drafts edit or
  delete; no cancel once dispatched; vehicles from an order cannot be deleted. Sales reads only; Accounts no access;
  Finance keeps manufacturer bills as expenses.
- **Data:** `purchase-orders.json` (`PO`); `VehicleView.purchaseOrder`.
- **Tests:** `procurement.spec.ts`, API end-to-end, integrity checks, `05-inventory` browser tests, smoke pages.
  Fixed: the inspection dialog now closes after saving a failed result.

### Registrations (RTO), ready for VAHAN (15 December 2026)

- **Pages:** an **RTO** entry in the sidebar (roles with `bookings:read`): `/rto` (list, status filter, search),
  `/rto/new?bookingId=`, `/rto/:id` (checklist, application, remarks, number and RC, history, one next step). A booking's
  Delivery card shows its registration or "Start registration".
- **Flow:** start from an allocated or delivered booking (customer and vehicle filled from their records) → tick
  documents, record insurance and fees → submit with the VAHAN application number → approved and numbered at once while VAHAN is
  not connected (remarks, objections and rejection remain for pending ones) → registration number → RC generated
  → RC received.
- **VAHAN:** a separate gateway (`vahan/`) with a "not connected" implementation and a tested `applyVahanUpdate`; no
  real or simulated connection. Every step records its source (manual today).
- **Data:** `registrations.json` (`REG`). Permissions reuse `bookings:*`.
- **Tests:** `registrations.spec.ts`, API end-to-end, integrity checks, `e2e/10-registrations.spec.ts`, smoke pages.

### Records can be kept in PostgreSQL (26 December 2026)

- With `DATABASE_URL` set, records are kept in PostgreSQL instead of JSON files; without it nothing changes. On first
  start each table is filled from the existing files, so the data moves across by itself.
- Each request that changes data is all-or-nothing: an unexpected failure half-way keeps none of its changes (with
  PostgreSQL or files).
- PostgreSQL enforces key rules itself (one active booking per car, one active invoice per booking, unique numbers,
  VINs, phones, emails), even if two requests arrive together.
- New package: `pg` (with `@types/pg` for development). Backups: Railway's scheduled database backups
  (`docs/deployment.md`).
- Not yet: the "someone else changed this" check on edits (step 7), and columns per field.
- Typecheck passes; the app was tried on JSON files. PostgreSQL itself is untested here (none installed); its tests
  run when `TEST_DATABASE_URL` is set. Tests written (`data-store.spec.ts`), not run.

### The founder trains the WhatsApp assistant (26 December 2026)

- **CRM → Founder's notes** (administrators): the founder writes notes in their own words. One "Always read" note (how
  they talk to buyers) goes into every reply; advice and example notes are picked by meaning for what the customer said
  lately (best 5 that match well enough). The assistant puts the advice in its own words.
- **Try a question** shows which notes a customer's message would bring in, with how well each matches.
- **WhatsApp inbox:** each AI reply lists the notes it used; "I'd say it like this" saves the founder's version as an
  example note, used the next time someone asks something similar.
- Starting notes are the earlier consultation playbook, split into nine notes (`founder-notes.json`).
- Someone writing for the first time, or after 24 hours of silence, gets a fixed welcome above the reply.
- Search uses OpenAI embeddings (`text-embedding-3-small`, the existing `openai` package). Without them (Claude, no
  key, an error) notes are read in order up to a limit; a failure never stops a reply.
- Typecheck passes; tried with the real AI and a fake sender on scratch data, and in the browser at desktop and 375 px.
  Tests written (`founder-notes.spec.ts`, `e2e/12-founder-notes.spec.ts`, smoke page), not run.

### Quotations go to the customer automatically (18 December 2026)

- **Save and send** in Sales, and a quotation made by the assistant (no Confirm), go out on WhatsApp at once and are marked
  sent. **Save draft** still keeps one back; "Send to customer" sends it later.
- When the 24-hour rule blocks it, it stays a draft and a prompt opens the user's own WhatsApp with the message typed in,
  then "I sent it".
- The chat's example questions are grouped under headings that open one at a time.
- `GET /api/whatsapp/quotations/:id`, `POST …/send` (`whatsapp.quotations.ts`). Test added (`whatsapp.spec`), not run.

### WhatsApp: automatic quotations and follow-ups; staff can send through the AI (18 December 2026)

- A customer who asks for a quotation gets one at once at the catalogue price, saved as sent (`send_quotation`). Discounts
  and on-road prices stay with staff.
- Due WhatsApp follow-ups are written and sent by the AI (`whatsapp.follow-ups.ts`), then completed with the next one in
  3 days. Those needing a person stay on the task list.
- In the ERP chat, "follow up with … on WhatsApp" shows the message on a card; Confirm sends it (`send_whatsapp`).
- WhatsApp allows free messages only within 24 hours of the customer's last one; after that it stays with staff.
- Typecheck passes; tried with the real AI on scratch data with sending replaced. Tests added (`whatsapp.spec`,
  `ai-lookups.spec`); the suites have not been run.

### Follow-ups from WhatsApp; all tasks in the chat (18 December 2026)

- After each WhatsApp message, a small AI call notes what the customer asks of staff (description, date, channel) as a
  follow-up on their open lead, or on the customer. One per contact, updated while pending; staff's own are not touched.
  `ai/follow-up-reader.ts`, `WhatsAppEnquiries.noteFollowUp`.
- The chat's **Tasks** button (Sales and Finance tabs) lists Pending (overdue) and New (today and later) at any time.
- Overdue demo follow-ups, test drives and delivery dates moved to 19-26 December on the live site and locally.
- Typecheck passes; tried with the real AI on scratch data and in a browser (desktop and phone). Tests added
  (`whatsapp.spec`); the suites have not been run.

### AI runs a whole sale; chat opens with today's tasks (18 December 2026)

- New assistant actions: schedule a follow-up, book an accepted quotation, allocate a car, issue the invoice, hand the car
  over (`tools/deal-actions.ts`). With the lead, quotation, payment and registration actions, a sale can go from lead to RC
  through the chat, each card confirmed by staff.
- Several registration steps on one card, saved in order; after a failure, confirming again carries on.
- An empty chat lists the tab's overdue and due-today tasks (`TodayTasks`); each asks the assistant to prepare it.
- Typecheck passes. Tests added (`ai-actions.spec`: a whole mocked sale, multi-step and partial failure); not yet run.

### AI takes registration steps; final test (18 December 2026)

- The Sales Assistant can take a registration through every step (start, documents, insurance, fees, submit, RTO
  response, number, RC generated and received, customer told), one card at a time; nothing is saved until the user
  confirms, and each step is recorded under their name. `tools/registration-steps.ts`; tests in `ai-actions.spec`.
- Final test: typecheck and build pass; API 369 of 369; browser 129 of 129. The browser tests were brought up to date
  with the current screens and seed data and now follow the real date.

### WhatsApp answers from the catalogue and the customer's own records (18 December 2026)

- Customers on WhatsApp get the car catalogue (prices, specs, colours, in stock or not) and their own enquiry, test
  drives, bookings, balance and registration, matched by their WhatsApp number only. Tried with the real AI on scratch
  data: a list of SUVs, a customer's delivery and balance, and a refusal for a friend's booking. Tests added
  (`ai-lookups.spec`); passing.

### Ready for Railway; code on GitHub (18 December 2026)

- `railway.json` and `scripts/railway.mjs`: one service; the web app passes `/api` to the API inside the machine; data on a
  Railway volume. Guide in `deployment.md`. Tried locally in production mode (sign-in, data folder, streamed answers).

### Formatted AI answers (18 December 2026)

- The chat panel shows headings, bullet and numbered lists, bold and code; assistants lead with the answer and bold the
  key figures. WhatsApp replies use WhatsApp's own bold. Tried with the real AI; test added (`whatsapp.spec`), passing.

### WhatsApp inbox, lead assignment, payment reminders, stock to bookings (18 December 2026)

- **CRM → WhatsApp:** chat list (Needs reply / Open / All) and a chat page: thread, reply inside the 24-hour window,
  Take over / Hand back to AI, link to the lead or customer. The API list now carries the CRM name, last message and
  `needsReply`.
- **WhatsApp leads** go to the active sales executive with the fewest open leads, with the follow-up.
- **Remind** on bookings and invoices that owe money: a prepared WhatsApp message staff check and send themselves.
- **Waiting for this car** on an available car: matching confirmed bookings, with Allocate for Inventory.
- Tried on scratch data (signed test webhooks, a stand-in for Twilio, 1280 and 375 px); integrity clean. Tests added
  (`whatsapp.spec`, `e2e/03-crm`, `05-inventory`, `06-finance`, smoke list); not yet run.

### AI records payments; WhatsApp enquiries become leads (18 December 2026)

- **Finance Assistant:** prepares a payment card from a booking reference, invoice number or customer name, amount and
  mode; Confirm records it on the booking (and its invoice). Asks for missing amount or mode.
- **WhatsApp:** an unknown Indian number becomes a lead (source WhatsApp, profile name or "WhatsApp enquiry 1234",
  follow-up today to reply on WhatsApp). New lead source `whatsapp` in CRM forms and filters.
- Tried on scratch data (real AI for the payment, signed test webhooks for WhatsApp); integrity clean. Tests added
  (`ai-actions.spec`, `whatsapp.spec`); not yet run.

### Record payment on Finance → Payments; quickest routes for the AI (18 December 2026)

- **Payments tab:** a Record payment button (`payments:write` and `bookings:read`) opens a popup: choose a booking with a
  balance (invoiced or not, largest first), then the booking's own payment form. Saved through
  `POST /api/sales/bookings/:id/payments`, so an invoiced booking's payment is on its invoice too.
- **AI:** staff assistants get `agents/erp-guide.ts`: the quickest screen route for each common task, only those the
  user's role may do. They prepare what they can straight away and give a one-line route for the rest.
- Tests added (`ai-agents.spec`, `e2e/06-finance`); not yet run. Tried on scratch data and with the real AI.

### Chat: answers appear as they are written (17 December 2026)

- Answers stream into the panel, with a status line during lookups; messages stay on the panel until "New chat". Details
  in `architecture.md` (Conversations: Streamed answers, Chat panel).
- Tried with the real OpenAI key on scratch data. Tests added (`ai.spec`, `ai-conversations.spec`, `e2e/11-chat`); not yet run.

### Finance to-do list (17 December 2026)

- First card on the Finance overview (`FinanceToDo`, `GET /api/finance/tasks`): bookings to invoice, balances to collect,
  bills to pay, overdue first; each button opens its form there and the page's figures refresh.
- Forecast: the Projected expenditure card shows only the split by type; funding stays on Working capital position.
- Tests added (`finance.spec`, API end-to-end, `e2e/06-finance`); not yet run.

### Registration workflow and details page (17 December 2026)

- **Workflow:** starts on invoicing; customer's papers ticked early on the booking (`Booking.customerDocuments`); "Stuck
  N days" and what it needs on the list, with a Stuck filter; ready-to-send customer message at the number and the RC.
- **Details page:** current step first, finished steps folded (`ui/FoldCard`), empty facts left out, customer and vehicle at
  the side with copy buttons (`ui/CopyButton`).
- **Tests:** extended (`registrations.spec`, API and workflow end-to-end, `integrity.ts`, `e2e/10-registrations`); not yet run.

### Chat panel, not connected to AI (15 December 2026; connected in AI-7)

- A floating button (bottom right; since 2026-12-17 a button in the top bar on phones, where the floating one covered list rows) opens a small chat panel on every
  page. Topics by role: **Sales** (`leads:read`), **Finance** (`invoices:read`), **Admin** (`users:read`); Inventory
  Managers see no button. Each topic has suggested questions.
- **No AI yet:** every question gets a fixed "AI isn't connected yet" reply; nothing is sent to the API. Conversations
  live in the page only and are lost on reload. Component: `components/chat/ChatLauncher.tsx` (in `AppShell`).

### Procurement and registration screens in the bookings style (15 December 2026)

- Purchase orders and registrations lists: a car icon coloured by state (red late or with an objection, green done, grey
  draft or preparing), two-line cells, exact rupees, a red "N days late" or "N objections" line under the status, and a
  phone summary card. Detail pages: "Purchase order PO/…" and "Registration BK/…" titles, a progress track like the
  booking's, stat boxes on the order card, and round check marks on the document checklist (still ).
- Not re-run: the 05-inventory and 10-registrations browser tests (two heading assertions updated to the new titles).

## Placeholders to replace later

| Item | Location |
| --- | --- |
| Dealership name and location | `apps/web/src/lib/config.ts` |

The Phase 2 "signed-in user" placeholder in the header has been replaced by the real signed-in user.

## Known issues and open decisions

- **Browser tests out of date (15 December 2026):** 01-auth, 02-dashboard, 03-crm, 04-sales, 06-finance, 07-employees
  and 08-workflows fail on assertions written before the dashboard, CRM overview, finance and filter redesigns
  (05-inventory and 09-smoke pass). API tests pass.
- **Dashboard and the calendar:** the sample data ends on 8 December 2026.
  - As real time passes, "This month" will be empty and every task will show as overdue.
  - Use a custom range, or move the seed dates forward.
- **Dashboard thresholds and due-date allowances** are fixed constants in `dashboard.calculations.ts`. Make them
  settings if the business wants to change them.
- **Model matching for demand:** leads store the model of interest as free text. A lead whose text does not start
  with a stocked model name, such as a typo, is not counted. The CRM form now suggests models from stock, which
  makes typos less likely; a strict model list would need a model catalogue (Inventory).
- **Dashboard performance:** each request reads whole collections. This is fine for mock volumes; with PostgreSQL,
  move these sums into queries.

- **Deleting referenced records:** records used by another module are kept (409): customers with enquiries,
  quotations or bookings; vehicles on bookings or test drives; employees with accounts or work; converted
  quotations; bookings with payments. Deleting a lead also deletes its follow-ups and test drives. Only
  administrators can delete.
- **Workflow limits (Phase 5):** a cancelled booking does not reopen its lead; refunds are not recorded. A test
  drive can be booked on a vehicle that is later reserved; it then blocks the hand-over until moved or cancelled.
- **CRM:**
  - "Today" on the web pages (badges and date limits) uses the device's date, while the API uses India time. They
    differ only for a device outside India near midnight; the API remains the judge.
  - Lists are not paginated, which is fine for demo volumes. Add paging with PostgreSQL.
  - Follow-ups and test drives cannot be deleted from the web pages; they are cancelled instead, which keeps the
    history. The API has delete endpoints for administrators.
  - There is no reminder or notification when a follow-up falls due; it appears on the Dashboard and the CRM
    overview.
- **Sales:**
  - Refunds for cancelled bookings are not recorded; payments stay on the cancelled booking for the accounts team.
  - Quotations are not printable or sent by email or WhatsApp from the app.
- **Demo-grade authentication** (see `docs/architecture.md`):
  - tokens are kept in `localStorage`;
  - there is no limit on login attempts;
  - the logout deny list is in memory;
  - there is no password reset flow.
- **Mock data store:** each collection is rewritten whole on every change. This is fine for demo volumes;
  PostgreSQL would replace it (not started).
  Changes run one at a time (`WriteLockInterceptor`), but there are no transactions: a request that fails half-way
  (for example a disk error between updating the vehicle and the booking) is not rolled back.
- **Finance:**
  - The GST table holds **illustrative, unverified** rates. Revenue figures use the current table, so changing a
    rate changes past revenue on the Dashboard and Sales overview, while issued invoices keep their rate.
  - Invoices are not printable, and there are no credit notes, refunds, GST returns or ledgers.
  - A payment recorded in Sales on an invoiced booking is linked to the invoice; Finance's own form also limits the
    amount to the invoice's outstanding balance.
- **Browser tests run on Edge only** (the installed browser, so nothing is downloaded). They use the real clock,
  so like the Dashboard they assume the demo's December 2026 dates.
- **Seed dates vs. real time:** the Dashboard and browser tests expect "this month" to be December 2026. Once real
  time moves on, move the seed dates forward (or fix the clock in tests).
- **Linting and formatting:** ESLint and Prettier are still not set up.
- **Git hosting and CI:** not decided. The project folder is not yet a git repository.
- `npm audit` reports 2 **low**-severity advisories in `minimatch`, used only by the dev-time `@nestjs/cli`. The
  suggested fix downgrades the CLI, so it has not been applied.
- **Security headers:** basic headers are set, but there is no Content-Security-Policy yet (Next.js needs nonces
  for a strict one) and HTTPS is left to the hosting.
- **Two `rupees()` helpers** (Sales and Inventory `shared.tsx`) do the same thing; merge into `lib/format.ts` when
  next touched.
- Next.js 16 writes `apps/web/AGENTS.md` on `next dev`. It is a framework-generated file and has been left as is.
