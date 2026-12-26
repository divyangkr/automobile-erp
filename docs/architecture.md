# Architecture

_Last updated: 8 December 2026 (Phase 6B). Related: [requirements](requirements.md), [data model](data-model.md),
[workflows](workflows.md), [coding guidelines](coding-guidelines.md), [status](development-status.md)._

## Overview

The ERP is a **modular monolith**: one backend process and one frontend app, deployed together, with clear
internal module boundaries. The code is in a single **npm-workspaces monorepo**.

```text
 Browser
   │  HTTP (JSON) + Authorization: Bearer <token>
   ▼
┌──────────────────────────┐        ┌────────────────────────────────────────────┐
│ apps/web  (Next.js)      │ ─────▶ │ apps/api  (NestJS)                          │
│ UI, routing, display     │  CORS  │ AuthGuard → PermissionsGuard → controller   │
│ formatting, form checks  │        │ → ValidationPipe → service → repository     │
└──────────┬───────────────┘        └──────────────┬─────────────────────────────┘
           │   import type                         │  import type
           └────────────► packages/shared-types ◄──┘
                                                   │
                              JsonFileStore: mock-data/*.json (seed, read-only)
                                             mock-data/.runtime/*.json (working copy)
                              → PostgreSQL later (only the repositories change)
```

### Responsibilities

| Layer | Owns | Does not own |
| --- | --- | --- |
| `apps/web` | Pages, layout, reusable UI, display formatting, calling the API, form checks for quick feedback, hiding what a role cannot use | Business rules, data storage, security decisions |
| `apps/api` | HTTP endpoints, authentication, permission checks, validation, business rules, data access, error format | Presentation |
| `packages/shared-types` | Data models, request/response and error types used by both apps | Runtime code |

Inside the API each request passes through the same layers:

| Layer | File pattern | Job |
| --- | --- | --- |
| Guards | `auth/auth.guard.ts`, `auth/permissions.guard.ts` | Who is calling, and may they do this? |
| Controller | `*.controller.ts` | HTTP only: route, permission, validation pipe, wrap the response |
| Validation | `*.schema.ts` + `ValidationPipe` | Reject malformed or incomplete bodies (400) |
| Service | `*.service.ts` | Business rules: references exist, uniqueness, not-found handling |
| Repository | `*.repository.ts` | Read and write records. The only code that knows about storage |

## Folder structure

```text
automobile-erp/
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── main.ts                      # Starts the server
│   │   │   ├── app.setup.ts                 # /api prefix, CORS, error filter, security headers (shared with tests)
│   │   │   ├── app.module.ts                # Root module; imports every module below
│   │   │   ├── config/configuration.ts      # Typed, validated env config
│   │   │   ├── common/
│   │   │   │   ├── data/                    # Repository interface, JsonRepository, JsonFileStore, CrudService
│   │   │   │   ├── validation/              # Schema validator, ValidationPipe, ValidationException
│   │   │   │   ├── http/responses.ts        # ok() / list() response wrappers
│   │   │   │   └── filters/                 # Every error → ApiErrorResponse
│   │   │   ├── auth/                        # Login/logout, tokens, passwords, guards, decorators
│   │   │   ├── health/                      # GET /api/health (public)
│   │   │   └── modules/
│   │   │       ├── users/                   # /api/admin/users, /api/admin/roles
│   │   │       ├── employees/               # /api/employees
│   │   │       ├── crm/                     # /api/crm/customers, /api/crm/leads
│   │   │       ├── inventory/               # /api/inventory/{variants,vehicles,summary}
│   │   │       ├── sales/                   # /api/sales/quotations, bookings, summary, catalogue; payments repository
│   │   │       ├── finance/                 # /api/finance/{invoices,payments,expenses,gst-rates,summary}; GST table
│   │   │       └── dashboard/               # /api/dashboard/* read-only summaries (no data of its own)
│   │   ├── test/                            # node:test unit and end-to-end tests
│   │   └── tsconfig.test.json               # Compiles src + test to dist-test/
│   └── web/
│       └── src/
│           ├── app/
│           │   ├── layout.tsx               # AuthProvider → AuthGate → AppShell
│           │   ├── login/                   # Sign-in page (public, no shell)
│           │   ├── admin/users/             # Users & roles (needs users:read)
│           │   ├── dashboard/               # Dashboard (live figures from /api/dashboard)
│           │   ├── crm/ sales/ inventory/ finance/  # Built modules (each with a sub-navigation layout)
│           │   └── employees/               # Directory, attendance, departments
│           ├── components/
│           │   ├── auth/                    # AuthGate, LoginForm, UserMenu, AccessDenied, FullPageState
│           │   ├── admin/                   # UsersAdmin, CreateUserForm
│           │   ├── layout/                  # AppShell, Sidebar, TopBar, BottomBar, icons
│           │   ├── ui/                      # Card, PageHeader, Badge, Chips, TableCard, DataTable, FilterBar,
│           │   │                            # Button, FormField, Alert, AsyncStates, SubNav,
│           │   │                            # Records.module.css (shared list/form/detail layout)
│           │   ├── crm/ sales/ inventory/ finance/ employees/  # Module pages and panels
│           │   └── dashboard/               # DashboardView, MetricCard, DateRangeFilter, tables, task list, TeamToday
│           └── lib/
│               ├── api/                     # client.ts (the only fetch), resource.ts, one file per module
│               ├── auth/                    # AuthProvider/useAuth, token storage, permission helpers
│               ├── forms/                   # useForm, validation rules
│               ├── hooks/                   # useApiQuery
│               ├── navigation.ts            # Sidebar items and the permission each needs
│               ├── dashboard/date-range.ts  # Period presets (this month, last month, last 90 days, financial year)
│               ├── format.ts                # INR (lakh/crore), number, date and plural formatting
│               └── config.ts                # Public runtime config
├── packages/shared-types/src/               # api, records, auth, crm, inventory, sales, finance, employees, …
├── mock-data/                               # Seed JSON (committed) and .runtime/ (git-ignored)
├── e2e/                                     # Playwright browser tests
└── docs/                                    # Architecture, requirements, data model, workflows, guidelines, status
```

## Key decisions

| Decision | Choice | Reason |
| --- | --- | --- |
| Package manager | **npm workspaces** | npm was the only package manager installed. Workspaces cover what this repo needs without extra tooling. |
| TypeScript version | **6.0** across the repo | The Nest CLI requires `~6.0`. One compiler version avoids differences between the two apps. |
| Shared types | Compiled to `dist/` (`.d.ts`), consumed with `import type` | Both bundlers resolve it the same way, and no shared runtime code exists yet. |
| API prefix | `/api` | Leaves room for later versioning (`/api/v1`) and keeps API routes distinct from web routes. |
| Web → API | Direct browser calls with CORS restricted to `CORS_ORIGIN` | Simple and explicit; no proxy layer needed yet. Only `npm run share` proxies `/api` through Next.js, so one public link is enough. |
| Styling | CSS Modules + CSS custom properties | No UI library dependency; tokens keep spacing, type and colour consistent. |
| Config | `@nestjs/config` with a typed `registerAs` namespace, validated at startup | An invalid value fails fast; no stringly-typed lookups. |
| Errors | Global `AllExceptionsFilter` → `ApiErrorResponse` | One error shape for the web client; internals of unexpected errors are logged, not returned. |
| Mock data | JSON files behind a `Repository<T>` interface; seed files copied to a git-ignored working folder | CRUD works and survives restarts, seed data never changes, and PostgreSQL can replace only the repositories. |
| Validation | Small in-house schema validator (`common/validation/schema.ts`) | Avoids `class-validator`/`class-transformer`; schemas are type-checked against the shared models. |
| Tokens | HMAC-SHA256 signed bearer tokens with `node:crypto` | Avoids `@nestjs/jwt`/`passport` for a demo; stateless, survives API restarts. |
| Passwords | scrypt with a random salt (`node:crypto`) | Built into Node; no native `bcrypt` build. |
| Tests | Node's built-in `node:test` runner and `fetch` | No Jest/Supertest needed; tests run against the real compiled app. |

**Dependencies.** The only package added after Phase 1 is `@playwright/test` (dev dependency for the browser tests,
agreed with the user). Validation, tokens, passwords and security headers use Node built-ins.

## Mock data layer

| Piece | File | Role |
| --- | --- | --- |
| `Repository<T>` | `common/data/repository.ts` | The contract services depend on: `findAll`, `findById`, `create`, `update`, `delete`. All async. |
| `JsonRepository<T>` | `common/data/json-repository.ts` | Implements the contract on one JSON file. Assigns ids (`CUS-0007`), `createdAt` and `updatedAt`. |
| `JsonFileStore` | `common/data/json-file-store.ts` | File access: seeding, in-memory cache, one change at a time per collection, atomic writes. With `DATABASE_URL` set it hands every read and change to `PostgresStore`. `transaction()` makes a request all-or-nothing in both modes. |
| `PostgresStore` | `common/data/postgres-store.ts` | PostgreSQL (`pg`, a pool of `DATABASE_POOL_SIZE` connections, default 10): one table per collection (`id`, `seq`, `data jsonb`), created on first use and filled from the runtime JSON file, else the seed file. A change locks its collection until the transaction ends and writes only the records that differ. |
| `UNIQUE_RULES` | `common/data/postgres-rules.ts` | Unique indexes PostgreSQL enforces: one active booking per car, one active invoice per booking, one registration per booking, unique booking, invoice, order, application and registration numbers, VINs, engine numbers, customer phones and user emails. Broken: 409 on the field. |
| `WriteLockInterceptor` | `common/data/write-lock.interceptor.ts` | Global (registered by `DataModule`): requests that change data (anything but GET, HEAD, OPTIONS) run one at a time across the app; reads are not delayed. |
| Entity repositories | `modules/<module>/<entity>.repository.ts` | One class per entity, e.g. `CustomersRepository`, naming the file and id prefix. |
| `CrudService<T>` | `common/data/crud.service.ts` | Standard service behaviour (404s, reference checks) that entity services extend. |

How the files are used:

- **Seed files** live in `mock-data/<collection>.json` and are committed. The API never writes to them.
- On first use, each collection is copied to **`mock-data/.runtime/<collection>.json`** (git-ignored). All reads and
  writes go to this copy, so changes survive restarts.
- `npm run data:reset` deletes `.runtime/` to start again from the seed data (restart the API afterwards).
- Writes to a collection are queued, so concurrent requests cannot lose each other's changes. Each write goes to a
  temporary file that then replaces the original.
- **Business rules that check one collection and write another** (a vehicle on one booking, one invoice per
  booking, payments within the balance) are protected by `WriteLockInterceptor`: two such requests arriving together
  run one after the other, so both cannot pass the check (Phase 6A fix; before, two simultaneous requests could raise
  two invoices for one booking).
- **All-or-nothing requests:** each request in that queue runs as one transaction (`JsonFileStore.transaction`). If it
  fails unexpectedly (a 5xx, a crash, a database error) none of its changes are kept: with PostgreSQL the transaction
  rolls back; with files the collections it changed are written back as they were. Expected refusals (4xx) keep what was
  written, as before (a failed sign-in is still counted). Routes outside the queue (AI chat, WhatsApp webhooks, the
  background follow-ups) save each change on its own.
- Records reference each other by id. Services check that referenced records exist (for example a lead's
  `customerId`) and answer 400 with a field error if not.

**PostgreSQL** (26 December 2026). With `DATABASE_URL` set, records are kept in PostgreSQL behind the same store, so
repositories, services and the web app did not change; without it (development, tests) the JSON files are used. Records
are stored whole as JSON for now; columns per field can come later where reports need them. Reads load a whole
collection, as with the files, which is fine at one dealership's size. See `docs/deployment.md` for Railway.

## API conventions

### URLs

`/api/<module>/<resource>` for module resources. A module with one resource of the same name uses `/api/<module>`.

| Module | Endpoints |
| --- | --- |
| Auth | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `GET /auth/demo-accounts`, `POST /auth/demo-login` |
| Users (admin) | `/admin/users`, `GET /admin/roles` |
| Dashboard | `GET /dashboard/{sales,bookings,leads,stock,tasks,team}` (read-only) |
| CRM | `/crm/summary`, `/crm/sales-executives`, `/crm/customers`, `/crm/leads`, `/crm/follow-ups`, `/crm/test-drives` |
| Sales | `/sales/summary`, `/sales/catalogue`, `/sales/quotations`, `/sales/bookings` |
| Inventory | `/inventory/summary`, `/inventory/variants`, `/inventory/vehicles` |
| Finance | `/finance/summary`, `/finance/tasks`, `/finance/forecast`, `/finance/invoices`, `/finance/invoiceable-bookings`, `/finance/payments`, `/finance/expenses`, `/finance/gst-rates` |
| Employees | `/employees`, `/employees/departments`, `/employees/attendance` |
| Health | `GET /health` (public) |

Plain resources support `GET /` (list), `GET /:id`, `POST /` (create), `PATCH /:id` (partial update) and
`DELETE /:id`; state changes are actions (`POST /:id/convert`, `/allocate`, `/deliver`, `/cancel`, …). Roles are
read-only. Each module's section below lists its endpoints and permissions.

### Responses

| Case | Status | Body |
| --- | --- | --- |
| One record (`GET /:id`, `PATCH`, login) | 200 | `ApiResponse<T>`: `{ "data": { … } }` |
| Created | 201 | `{ "data": { … } }` |
| List | 200 | `ApiListResponse<T>`: `{ "data": [ … ], "meta": { "total": 6 } }` |
| Deleted, logged out | 204 | No body |
| Any error | 4xx / 5xx | `ApiErrorResponse` (below) |

`GET /api/health` is the one exception: it returns `HealthCheckResponse` unwrapped, so monitoring tools can read it.

Controllers build responses with `ok(data)` and `list(items)` from `common/http/responses.ts`.

### Errors

Every error uses one shape, produced by `AllExceptionsFilter`:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Full name must be at least 2 characters; Phone must be a 10-digit Indian mobile number",
  "details": [
    { "field": "fullName", "message": "Full name must be at least 2 characters" },
    { "field": "phone", "message": "Phone must be a 10-digit Indian mobile number" }
  ],
  "path": "/api/crm/customers",
  "timestamp": "2026-12-07T08:13:10.925Z"
}
```

| Status | When |
| --- | --- |
| 400 | Invalid body, unknown field, invalid JSON, reference to a missing record. `details` lists the fields. |
| 401 | No token, invalid or expired token, signed out, account deactivated, wrong email or password |
| 403 | Signed in, but the role lacks the permission |
| 404 | Unknown route or record id |
| 409 | Duplicate of a unique value (vehicle VIN, user email) |
| 500 | Unexpected error. Logged on the server; the client gets a generic message. |

Messages are written for end users, so the web app can show them as they are.

### Validation

Each resource has a schema next to its controller, typed against the shared model:

```ts
export const customerSchema: Schema<NewRecord<Customer>> = {
  fullName: { type: 'string', minLength: 2, maxLength: 100 },
  phone: { type: 'string', format: 'phone' },
  email: { type: 'string', format: 'email', optional: true },
  city: { type: 'string', maxLength: 60, optional: true },
};
```

- Supported rules: `string` (`minLength`, `maxLength`, `format`: `email` / `phone` / `date` / `vin`), `enum`
  (`values`), `number` (`min`, `max`, `integer`), `boolean`. Strings are limited to 200 characters unless stated.
- In **create** mode every non-optional field is required. In **update** mode any subset is allowed, and `null`
  clears an optional field.
- Unknown fields, including `id`, `createdAt` and `updatedAt`, are rejected.
- Values are trimmed and normalised: emails lower-cased, phone numbers reduced to 10 digits, VINs upper-cased.
- Apply it with `@Body(new ValidationPipe(customerSchema, 'create'))`.
- Leaving a field out of a schema, or a wrong `optional` flag, is a compile error.

## Authentication and role-based access

This is demonstration-level authentication: deliberately simple, with no SSO or external identity provider.

**Sign-in.** `POST /api/auth/login` checks the email and an scrypt password hash stored in `mock-data/users.json`.
It returns a signed token, the expiry time and the user with their role's permissions. The browser stores the token
in `localStorage` and sends it as `Authorization: Bearer <token>`. Tokens last `AUTH_TOKEN_TTL_HOURS` (default 8).

**Token format.** `base64url(payload).base64url(HMAC-SHA256(payload, AUTH_TOKEN_SECRET))`, where the payload is
`{ sub, jti, iat, exp }`.

**Sign-out.** `POST /api/auth/logout` puts the token's id on an in-memory deny list until it expires. The list
clears when the API restarts.

**Every request.** `AuthGuard` (global) verifies the token and reloads the user, so deactivating a user or their
employee, or changing their role, takes effect on their next request. Routes marked `@Public()` skip it: health, login and the demo
endpoints. `PermissionsGuard` (global) then checks `@RequirePermissions('customers:write')` on the route.

**Permissions** have the form `<resource>:<action>`, where the action is `read`, `write` (create and update) or
`delete`. Roles and their permissions are data, in `mock-data/roles.json`:

| Role | Permissions |
| --- | --- |
| Administrator | Everything: read, write and delete on every resource, `bookings:approve`, `invoices:approve`, users, employees, and `ai:write` (the AI test routes) |
| Sales Executive | customers, leads, bookings: read and write. vehicles: read |
| Inventory Manager | vehicles: read and write. bookings: read |
| Accounts Executive | invoices, payments, expenses: read and write. customers, bookings: read |

Only administrators can delete records. Administrators cannot deactivate, delete or change the role of their own
account, so nobody can lock themselves out.

**Sample users** (password `Demo@123` for all):

| User | Email | Role |
| --- | --- | --- |
| Rajesh Kulkarni | admin@demomotors.in | Administrator |
| Priya Sharma | priya.sharma@demomotors.in | Sales Executive |
| Amit Patil | amit.patil@demomotors.in | Inventory Manager |
| Sneha Iyer | sneha.iyer@demomotors.in | Accounts Executive |
| Vikram Joshi | vikram.joshi@demomotors.in | Sales Executive (deactivated: shows that sign-in is refused) |

**Demo login.** When `AUTH_DEMO_LOGIN` is true (the default outside production), `GET /auth/demo-accounts` lists
active users and `POST /auth/demo-login` signs in as one without a password. The login page and the header's user
menu use these for one-click switching. When it is off, both endpoints answer 404 and the web app hides the
sample-user lists.

**Front end.** `AuthProvider` holds the session and exposes `useAuth()` (`user`, `can(permission)`, `login`,
`loginAsDemoUser`, `logout`). `AuthGate`, used in the root layout:

- sends signed-out visitors to `/login?next=<page>`;
- shows **Access restricted** when the role lacks the permission the page's nav item requires
  (`lib/navigation.ts`);
- shows **Cannot connect** with a retry button when the API is unreachable.

The sidebar hides items the role cannot open, and pages hide actions it cannot perform, using `can('users:delete')`
and similar checks. Any API response of 401 ends the session and returns to the login page with a "session has
ended" message.

The front-end checks are for usability only. **The API is the security boundary.** It enforces the same
permissions on every request, whatever the browser does.

**Known limits, acceptable for a demo:**

- Tokens in `localStorage` can be read by injected scripts. An httpOnly cookie is the usual production choice.
- There is no limit on login attempts.
- The deny list is lost when the API restarts.
- There is no password reset flow.

## Security and configuration

- **Configuration** is typed and validated at startup (`config/configuration.ts`). In production a token secret of
  at least 16 characters is required, and demo sign-in is off.
- **CORS** allows only the origins in `CORS_ORIGIN`.
- **Headers:** the API sends `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy:
  no-referrer` and `Cache-Control: no-store`, and hides `X-Powered-By` (`app.setup.ts`). The web app sends
  `nosniff`, `DENY`, `strict-origin-when-cross-origin` and a `Permissions-Policy` (`next.config.ts`), with Next's
  `X-Powered-By` off. No extra package (such as Helmet) is used.
- **Errors:** unexpected errors are logged on the server; clients get a generic 500 message.
- **Dependencies:** `npm audit` reports 2 low advisories in `minimatch` via the dev-only `@nestjs/cli`; the offered
  fix is a breaking downgrade, so it is not applied. Neither running app includes it.
- **AI keys:** `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` live only in the API's environment; see AI foundation.
- **Not yet:** a Content-Security-Policy (Next.js needs nonces for a strict one; add it with production hosting),
  HTTPS (left to the hosting), login rate limiting.

## Web app conventions

| Need | Use |
| --- | --- |
| Call the API | Endpoint functions in `lib/api/<module>.ts`. CRUD resources use `createResourceApi<T>(path)`. Only `lib/api/client.ts` calls `fetch`. It adds the token, applies the timeout and turns every failure into an `ApiError` with a readable `message` and `fieldErrors`. |
| Load data in a component | `useApiQuery((signal) => customersApi.list(signal), deps, { enabled, keepData })` returns `{ state, reload }`. With `enabled: false` nothing is requested, e.g. for a section the role cannot see. With `keepData: true` a reload keeps the current data on screen (detail pages that refresh after an edit). Build query strings with `withQuery(path, params)`; debounce search boxes with `useDebouncedValue`. |
| Show loading, error and empty states | `<AsyncContent state={state} onRetry={reload} isEmpty={…} empty={<EmptyState …/>}>{(data) => …}</AsyncContent>`, or `LoadingState`, `ErrorState` and `EmptyState` on their own. |
| Forms | `useForm({ initialValues, rules, onSubmit })` with `rules.required/email/phone/minLength`, plus `TextField`, `SelectField` and `TextAreaField`. Client rules run first. API `details` errors appear under the matching fields, and other errors appear in an `Alert`. |
| Check a permission | `const { can } = useAuth(); can('vehicles:write')` |
| Protect a page | Give its nav item a `permission` in `lib/navigation.ts`. |
| Tables | `TableCard` + `DataTable`. `TableCard` is the one compact header: title and `count`, `filters` (a `FilterBar`, `CardTabs` or both) and the main `action` (floats above the bottom bar on phones). On a list page pass `page` (its title is the `h1`) and leave out `PageHeader`. Text on the left; amounts, counts and row actions `align: 'right'`. First column: `IdentityCell`, dark text with its reference underneath; `icon` is an `Avatar` for people or a `CarIcon` for vehicles. Codes (IDs, VINs, references) in `Code`. `isFaded` greys rows that are finished or switched off. On phones the table is a `PhoneList`: the required `phone` prop says what each row shows (`icon`, `title`, one line of `detail`, and `value` over `note` at the right), what is `late`, and how rows are grouped (`group`, `groupNote`). A row with `href` opens its record; otherwise a tap opens a sheet with every column and the row's `actions`. `summary` on `TableCard` is the key figure for the phone's summary card. |
| Filters | `FilterBar`: below 640 px only the first control (search) shows, with a "More filters" toggle ("(on)" when a folded filter is set). Each filter is a `ComboField`: the user types to narrow the options, picks with the mouse or arrow keys and Enter; empty text means "all". |
| Forms on screen | `Modal` (`components/ui/`): a centred box over the page, rendered into `document.body`; Escape or × closes it, Tab stays inside, the page behind does not scroll, and clicking the backdrop does nothing (so typed work is not lost). "New …" forms (`NewLead`, `NewQuotation`, `NewInvoice`, `NewVehicle`, `NewVariant`, `NewEmployee`) take an optional `onClose`: list buttons open them in place, and the `/new` routes (deep links) show the list with the box open. Edit, payment, cancel, allocation, delivery, arrival and inspection forms on detail pages open the same way. |
| Shared page pieces | `Sidebar` (wide screens: sections and user menu), `TopBar` (narrower screens), `PageHeader`, `PeriodSwitch`, charts in `components/charts/` (`DeliveryRoad`, `JourneyTrack`, `LeadFunnel`, `ShowroomFloor`, `CollectionGauge`, `LeadPeople`, `TaskRing`, `DayStrip`, `Illustration`, `SegmentedBar`, `BarList`), `MetricCard`, `DataTable` + `IdentityCell`, `CardTabs`, `NextStep`, `RowMenu`, `Swatch`, `Badge` (status only), `Chips`/`Fact` (plain facts), `TaskList`. |
| Ask before acting | `useConfirm()` from `ConfirmProvider` (wrapped round the app in `app/layout.tsx`) shows a centred confirmation box (`role="alertdialog"`) and resolves `true` or `false`. It replaces `window.confirm`. |
| Counts in text | `plural(count, 'invoice')` from `lib/format.ts` ("1 invoice", "3 invoices"). |

**Responsive layout.** Breakpoints are 480, 640, 900 and 1100 px. A top bar (brand, section tabs, user) replaced the
sidebar; below 1100 px its tabs move to a second, sideways-scrolling row; module sub-navigation scrolls sideways; forms and detail grids drop to one column. Pages are
checked at 375, 768 and 1440 px with no sideways page scrolling. Guidelines: [coding-guidelines.md](coding-guidelines.md).

## CRM

The CRM module (`apps/api/src/modules/crm/`) holds customers, leads, follow-ups and test drives. Business rules live
in the services and in `crm.rules.ts`. The web pages are under `/crm` (`apps/web/src/app/crm/`,
components in `components/crm/`).

### Data

| Collection | Model | Notes |
| --- | --- | --- |
| `customers.json` | `Customer` | Name, phone (unique), email, address, city |
| `leads.json` | `Lead` | An enquiry: name, phone and/or email, vehicle of interest (free text), source, status, assigned sales executive, enquiry date, linked customer, conversion date, notes |
| `follow-ups.json` | `FollowUp` | A planned contact with a lead or customer: due date, channel, purpose, assignee, status, outcome |
| `test-drives.json` | `TestDrive` | A lead or customer, an in-stock vehicle, date, time, sales executive, status, feedback and a 1–5 rating |

A lead's **next follow-up date is not stored on the lead**. It is the due date of its earliest pending follow-up,
returned as `nextFollowUpOn` in `LeadView`. Follow-ups are the single source, so the date can never disagree with
the follow-up list.

### Endpoints

| Endpoint | Permission | Notes |
| --- | --- | --- |
| `GET /api/crm/summary` | `leads:read` | `CrmSummary`: counts for the overview page |
| `GET /api/crm/sales-executives` | Signed in | Every employee's name with `assignable` (active, Sales department). Pages use it to show who a record belongs to (including former staff) and offer only assignable people for new work. Names only |
| `GET /api/crm/customers?search=` | `customers:read` | Search by id, name, email, city, address, or 3+ phone digits; sorted by name |
| `GET/POST/PATCH/DELETE /api/crm/customers[/:id]` | `customers:read/write/delete` | Duplicate phone → 409 on `phone`; delete → 409 while leads, follow-ups or test drives refer to the customer |
| `GET /api/crm/leads?search=&status=&source=&assignedToId=&customerId=` | `leads:read` | `assignedToId=unassigned` finds leads with no executive; newest enquiry first |
| `GET/POST/PATCH /api/crm/leads[/:id]` | `leads:read/write` | `POST` accepts an optional `nextFollowUpOn` that creates the first follow-up |
| `POST /api/crm/leads/:id/convert` | `leads:write` + `customers:write` | Optional body `{ customerId }`; returns `{ lead, customer, customerCreated }` |
| `DELETE /api/crm/leads/:id` | `leads:delete` | Also deletes the lead's follow-ups and test drives. Converted leads cannot be deleted (409) |
| `GET /api/crm/follow-ups?status=&when=&leadId=&customerId=&assignedToId=` | `leads:read` | `when` = `overdue`, `today` or `upcoming` (pending only). `customerId` includes follow-ups on that customer's leads |
| `POST/PATCH/DELETE /api/crm/follow-ups[/:id]` | `leads:write`, delete `leads:delete` | `PATCH` edits a pending follow-up or cancels it (`status: "cancelled"`) |
| `POST /api/crm/follow-ups/:id/complete` | `leads:write` | Body `{ outcome, completedOn?, nextFollowUpOn? }`; returns `{ completed, next? }` |
| `GET /api/crm/test-drives?status=&leadId=&customerId=` | `leads:read` | Scheduled first (soonest first), then the rest (newest first) |
| `POST/PATCH/DELETE /api/crm/test-drives[/:id]` | `leads:write`, delete `leads:delete` | `PATCH` reschedules, completes (`status`, `feedback`, `rating`) or cancels |
| `GET /api/sales/bookings?customerId=` | `bookings:read` | Used by the customer profile; filtering stays in the Sales module |

Follow-ups and test drives are lead activity, so they use the **leads** permissions rather than new permission
resources. The Sales Executive role can do everything in CRM except delete. Only administrators can delete.
Inventory Manager and Accounts Executive cannot open CRM pages, because the CRM area needs `leads:read`.

### Business rules

| Rule | Where it is enforced |
| --- | --- |
| A lead needs a name (2–100 characters) and at least a phone **or** an email. The rule is re-checked after every edit. | `assertContactMethod`, 400 on `phone` and `email` |
| Lead status is one of New, Contacted, Interested, Converted, Lost. **Converted is set only by the convert action** and is then permanent; its customer link cannot change. | Schema enum; `LeadsService.update` |
| The enquiry date cannot be in the future; a new follow-up or test drive cannot be in the past; a completion date cannot be in the future. | `assertNotAfter` / `assertNotBefore` |
| A new lead whose phone matches a customer is linked to that customer straight away (a returning customer's new enquiry). | `LeadsService.create` |
| **Conversion never creates a duplicate.** The customer is chosen in this order: the `customerId` in the request, the lead's linked customer, then a customer with the same phone. Only if none exists is a customer created from the lead. A lead with no phone cannot create a customer (400 on `phone`: add a phone first). | `LeadsService.convert` |
| Converting keeps the lead record, its follow-ups and its test drives. The customer profile shows them through the lead. | Lead is updated, not replaced |
| A lost lead cannot be converted or get new follow-ups or test drives. Marking a lead lost **cancels** its pending follow-ups and scheduled test drives, which keeps the dashboard's task list clean. A lost lead can be reopened by editing its status. | `assertLeadOpenForActivity`, `closeOpenActivity` |
| Customers are identified by **phone number**: a second customer with the same phone is refused (409 on `phone`, naming the existing customer). | `CustomersService` |
| Every follow-up and test drive belongs to a lead or a customer that exists; a test drive also needs a vehicle and a sales executive. | `assertHasContact`, reference checks |
| Test drives use vehicles **in stock** only. One vehicle cannot have two scheduled drives at the same date and time (409 on `scheduledTime`). | `TestDrivesService.checkSlot` |
| Only pending follow-ups and scheduled test drives can be changed. A test drive cannot be completed before its date. Feedback and rating can be added at completion or later. | Services |
| Completing a follow-up moves a **New** lead to **Contacted**; booking a test drive (for the lead, or for its customer) or sending a quotation (to its customer, any model) moves a New or Contacted lead to **Interested** (`leadsMadeInterested` in `crm.rules.ts`); users cannot pick Interested themselves. The UI labels Converted as **Confirmed**. Statuses are never moved backwards automatically. | Services |
| A new follow-up's assignee defaults to the lead's sales executive. | `FollowUpsService.create` |

### Assumptions

- **Status names.** The spec's statuses (New, Contacted, Interested, Converted, Lost) replace the earlier
  placeholder set. "Converted" means the enquiry became a customer, not that a vehicle was sold; sales are counted
  in Sales and Finance.
- **Where customers come from.** Usually from converting a lead. A customer can also be added directly on the
  Customers page, for example a walk-in who buys straight away; such a customer has no enquiry history.
- **Vehicle of interest** stays free text, with suggestions from the Inventory catalogue.
- **Phone is the duplicate key**; email is not unique, because families often share one email address.
- **India time** decides "today", "overdue" and "this month", as on the Dashboard.

## Sales

The Sales module (`apps/api/src/modules/sales/`) holds **quotations**, **bookings**, **payments against bookings**
and **delivery**. Pure rules (pricing, balances, readiness, availability, references) are in `sales.calculations.ts`
and unit-tested in `test/sales.spec.ts`; the services apply them to records. Web pages are under `/sales`
(Overview, Quotations, Bookings, Deliveries), with components in `components/sales/`.

### Data

| Collection | Model | Notes |
| --- | --- | --- |
| `quotations.json` | `Quotation` | Customer and/or lead, sales executive, model, variant, colour (optional), price breakdown, total, quotation date, valid until, status, the booking it became |
| `bookings.json` | `Booking` | Unique reference, quotation, customer, the vehicle requirement (model, variant, colour), the agreed price breakdown and total, booking date, booking advance, expected delivery, status, allocated vehicle, adjustments, delivery checklist, completion or cancellation |
| `payments.json` | `Payment` | Shared with Finance: one record per receipt. `purpose` is `booking_amount` (collected at booking) or `payment` (later) |

No data is copied between modules: a booking refers to its customer (CRM) and vehicle (Inventory) by id, and its
payments are the same `payments.json` records Finance lists. The payments repository moved from Finance into Sales
so that Finance can depend on Sales (to apply the balance rule) without a circular import.

**Price** (whole rupees, `PriceBreakdown`): ex-showroom price (includes GST, as Indian price lists do), registration
(RTO), insurance, accessories, extended warranty, other charges, discount.
`total = ex-showroom + registration + insurance + accessories + warranty + other − discount`. The API always works the
total out itself.

### Endpoints

| Endpoint | Permission | Notes |
| --- | --- | --- |
| `GET /api/sales/summary` | `bookings:read` | `SalesOverview` for the overview page |
| `GET /api/sales/catalogue` | `bookings:read` | Active variants of the Inventory catalogue: indicative ex-showroom price, colours, in stock, awaiting inspection, in transit, bookings waiting, available |
| `GET /api/sales/quotations?search=&status=&customerId=&leadId=` | `bookings:read` | Newest first; `status` is the effective status (expired included) |
| `GET/POST/PATCH/DELETE /api/sales/quotations[/:id]` | `bookings:read/write/delete` | Edit only draft or sent; delete refused once booked |
| `POST /api/sales/quotations/:id/status` | `bookings:write` | `{ status: sent \| accepted \| rejected \| expired }` |
| `POST /api/sales/quotations/:id/convert` | `bookings:write` | `ConvertQuotationRequest`; returns the new `BookingDetail` (201) |
| `GET /api/sales/bookings?search=&status=&handoverStatus=&customerId=` | `bookings:read` | `BookingView`: with payable, received, outstanding and handover status |
| `GET/PATCH /api/sales/bookings/:id` | `bookings:read/write` | `BookingDetail` adds payments, the vehicle and the readiness checklist. `PATCH` changes expected delivery, executive and notes |
| `POST /api/sales/bookings/:id/cancel` | `bookings:write` | `{ reason }`; releases the vehicle |
| `DELETE /api/sales/bookings/:id` | `bookings:delete` | Only cancelled bookings with no payments |
| `GET /api/sales/bookings/:id/allocation-options` | `bookings:read` + `vehicles:read` | Matching available vehicles, longest in the yard first |
| `POST /api/sales/bookings/:id/allocate` | `bookings:read` + `vehicles:write` | `{ vehicleId }` (Inventory Manager, Administrator) |
| `POST /api/sales/bookings/:id/payments` | `bookings:read` + `payments:write` | `{ amount, mode, receivedOn, reference? }` (Accounts, Administrator) |
| `POST /api/sales/bookings/:id/adjustments` | `bookings:approve` | `{ amount, reason }`, amount ± (Administrator only) |
| `PATCH /api/sales/bookings/:id/delivery` | `bookings:write` | Delivery date, PDI, documents, accessories, notes |
| `POST /api/sales/bookings/:id/deliver` | `bookings:write` | `{ deliveredOn, handedOverById?, notes? }`; completes the sale |
| `POST /api/finance/payments` with an `invoiceId` | `payments:write` | Same rules as above, and no more than the invoice's outstanding balance (see Finance) |

`approve` is a new permission action; `bookings:approve` is granted to the Administrator only (`roles.json`).

### Business rules

| Rule | Where |
| --- | --- |
| A quotation belongs to an existing customer, or to a lead that is not lost (`leadId`; the lead's customer is filled in when it has one). Neither can change later. A lead with quotations cannot be deleted (409). The sales executive, if given, must exist. Model and variant must be in the catalogue (Inventory). Quotation date not in the future; valid until on or after it and at most 90 days later; total at least ₹1. | `QuotationsService.checkFields` |
| Statuses: draft → sent → accepted or rejected; draft or sent can also be marked expired. A **draft or sent quotation past "valid until" reads as expired** without being stored as such; moving the date forward reopens it. Accepted, rejected and expired are final. | `effectiveQuotationStatus`, `QUOTATION_TRANSITIONS` |
| Only an **accepted** quotation can be converted, once (409 after that). The booking needs a colour, a booking date between the quotation date and today, an expected delivery on or after the booking date, and a booking advance no more than the total. | `QuotationsService.convert` |
| **Availability:** a new booking needs a matching vehicle (model and variant) in stock, awaiting inspection or in transit that no other waiting booking is counting on: `in stock + awaiting inspection + in transit − confirmed bookings without a vehicle ≥ 1`. | `catalogue()` |
| Conversion closes the customer's active leads for the booked model and the quotation's own lead (see "Workflow integration"). A lead's quotation with no customer first converts the lead (`LeadsService.convert`: same phone reused, else a new customer). It creates the booking (status Confirmed, reference `BK/<financial year>/<number>`, e.g. `BK/26-27/0021`, numbered per Indian financial year) and a separate **booking-amount payment**. The price breakdown is copied from the quotation, so later price changes do not alter it. | `BookingsService.createFromQuotation` |
| **Allocation:** the vehicle must match model, variant and colour, be **available** (received and passed inspection in Inventory), and not be held by another active (confirmed or allocated) booking (409). It becomes `allotted` in Inventory and the booking becomes Vehicle allocated. Changing the vehicle releases the old one. | `BookingsService.allocate` |
| **Payments:** only on active bookings, dated between the booking date and today, for the booking's customer. **The total received cannot exceed the payable amount** (`total + adjustments`) unless an Administrator first records an adjustment with a reason. An adjustment cannot bring the payable below what has been received. | `assertWithinBalance`, `addAdjustment` |
| **Delivery readiness:** vehicle allocated, vehicle in the yard (not in transit), paid in full, PDI done, documents ready, accessories fitted (only if accessories were sold). Handover status: awaiting vehicle → preparing → ready → scheduled (ready with a date) → delivered. | `deliveryReadiness` |
| **A sale is completed only by delivery**, and delivery needs every check. Delivering sets the booking to Completed with `completedOn`, and the vehicle to `sold`. The delivery date is between allocation and today. A vehicle with a scheduled test drive cannot be delivered (409). | `BookingsService.deliver` |
| **Cancellation** (confirmed or allocated only) needs a reason, releases the vehicle (back to available stock) and keeps payments on record for the accounts team. Cancelled bookings are not sales and take no payments. | `BookingsService.cancel` |
| A customer with quotations or bookings cannot be deleted (409). | `CustomersService.remove` |

### Roles in Sales

| Role | Can |
| --- | --- |
| Sales Executive | Quotations (create, edit, status, convert), booking edits, delivery preparation and handover, cancellation. Sees vehicles, but cannot allocate or record payments. |
| Inventory Manager | Read bookings and quotations; allocate and change vehicles. |
| Accounts Executive | Read bookings and quotations; record payments. |
| Administrator | Everything, including adjustments and deleting. |

### Assumptions

- **GST is included in the ex-showroom price.** For revenue, the sale value is ex-showroom + accessories + extended
  warranty − discount + adjustments; registration, insurance and other charges are collected on behalf of the RTO,
  insurer and others and are not dealership revenue. GST and cess come from the **per-model rate table** in Finance
  (`gst-rates.json`; see Finance), included in that value. Revenue = sale value − GST − cess (`revenueOf(booking, rate)`).
- **Payment modes:** the Sales forms offer Cash, UPI, Bank transfer and Cheque. The API also accepts card and loan
  disbursement, which existing Finance records use.
- **Invoices** are created in Finance from allocated or delivered bookings, never by Sales. While a booking has an
  active invoice, Sales cannot adjust its payable amount, change its vehicle or cancel it (409): Accounts cancel the
  invoice first. The booking page links to its invoice.
- The catalogue price is the Inventory variant's indicative price; prices are not kept per colour.
- "Today" is India time; the web forms use the device date for limits only, and the API decides.

## Registrations (RTO)

The Registrations module (`apps/api/src/modules/registrations/`) tracks vehicle registration with the RTO for Sales
bookings. Pure rules are in `registrations.calculations.ts` (`test/registrations.spec.ts`). Web pages are under
`/rto` (its own **RTO** sidebar entry, shown to roles with `bookings:read`), with components in `components/registrations/`; a booking's Delivery card
shows its registration or, before it starts, the customer's papers to tick and a "Start registration" link.

### Data

| Collection | Model | Notes |
| --- | --- | --- |
| `registrations.json` | `Registration` (`REG`) | `bookingId`, `customerId`, `vehicleId` (ids only), RTO office, type (permanent, temporary), financier, insurer and policy (number, dates), document checklist, status, VAHAN application number, submitted and decided dates, government fees (amount, paid on, receipt), registration number and date, RC generated and received dates, RTO remarks (objection, resolved), history (each step with its source and user), `customerUpdates` (told the number, the RC), `vahanCheckedAt`, notes |

Customer, vehicle, booking and invoice details are read from their own records for every view (`RegistrationDetail`).

### Endpoints

| Endpoint | Permission | Notes |
| --- | --- | --- |
| `GET /api/registrations?search=&stage=&bookingId=&stuck=true` | `bookings:read` | `RegistrationView`: stage, booking reference, customer, vehicle, documents ticked, fee status, open objections, days waiting, stuck |
| `GET /api/registrations/candidates` | `bookings:read` | Allocated or delivered bookings with a vehicle and no registration |
| `GET /api/registrations/integration` | `bookings:read` | `{ vahan: { connected, message } }`; not connected today |
| `GET /api/registrations/:id` | `bookings:read` | `RegistrationDetail` with customer, vehicle (VIN, engine number, maker), booking and invoice |
| `POST /api/registrations` | `bookings:write` | `{ bookingId, rtoOffice, registrationType?, hypothecatedTo?, insurer?, policyNumber?, policyValidFrom?, policyValidTo?, feeAmount?, notes? }`; fees default to the booking's registration charges |
| `PATCH /api/registrations/:id` | `bookings:write` | Details, insurance, fee payment, notes |
| `PATCH /api/registrations/:id/checklist/:key` | `bookings:write` | `{ done }` |
| `POST /api/registrations/:id/submit` | `bookings:write` | `{ applicationNumber, submittedOn }` |
| `POST /api/registrations/:id/decision` | `bookings:write` | `{ status: pending \| approved \| rejected, on, note? }` |
| `POST /api/registrations/:id/remarks`, `…/remarks/:remarkId/resolve` | `bookings:write` | RTO remark or objection; resolve an objection |
| `POST /api/registrations/:id/number`, `…/rc` | `bookings:write` | Registration number; RC `generated` then `received` |
| `POST /api/registrations/:id/customer-updates` | `bookings:write` | `{ kind: number \| rc }`: the customer was told (once each; a corrected number is told again) |
| `PATCH /api/sales/bookings/:id/documents/:key` | `bookings:write` | `{ done }`: identity proof, address proof, PAN or Form 60, before the registration starts |
| `DELETE /api/registrations/:id` | `bookings:delete` | Only while preparing |

### Business rules

| Rule | Where |
| --- | --- |
| One registration per booking; the booking must be allocated or delivered and have a vehicle. **It starts by itself when the booking is invoiced** (RTO office MH-12 Pune, no financier; both can be edited), or earlier by hand. | `newRegistration`, `InvoicesService.create`, `RegistrationsService.create` |
| The customer's own papers can be ticked on the booking from day one; they are copied to the checklist when the registration starts and ticked there from then on (409 on the booking). | `BookingsService.setCustomerDocument` |
| **Stuck:** nothing moved (step, ticked document, remark) for more than 3 days when the next move is ours (preparing, rejected, approved, open objection), or 7 when it is the RTO's. Never once the RC is received or the booking cancelled. | `registrationWait` |
| Changing the booking's car updates a registration not with the RTO and unticks the car's papers; once with the RTO the car cannot change (409). Cancelling the booking removes a registration still being prepared. | `BookingsService.allocate`, `cancel` |
| Checklist: Forms 20, 21 and 22, invoice, insurance, identity proof, address proof, PAN or Form 60; Form 34 only with a financier. **Submitting needs every document ticked and the insurance policy number.** | `requiredDocuments`, `submissionBlockers` |
| Status: preparing → submitted → pending → approved or rejected; a rejected application can be submitted again. **While VAHAN is not connected, submitting approves at once and allots the first free number for the RTO office** (`nextRegistrationNumber`: "MH-12 Pune" → `MH12AA0001`, `MH12AA0002` …; history notes both as automatic). The number can be corrected until the RC is generated; pending, objections and rejection stay available for records already with the RTO. Once submitted, the RTO office, type and financier are fixed and documents stay ticked. | `RegistrationsService` |
| The VAHAN application number and the registration number are unique (409 on the field). Numbers are stored without spaces and must look like `MH12AB1234` or `22BH1234AA`. | `isValidRegistrationNumber` |
| An open objection blocks approval; a rejection needs a reason. The number comes after approval; RC generated after the number, received after generated. Dates are not in the future nor before the previous step. | `RegistrationsService` |
| Every step is logged in `history` with `source: manual` and the user's name. | `event()` |

### VAHAN integration (not built)

No VAHAN connection exists and none is simulated: access depends on official authorisation and on whatever interface
is actually offered. The module is ready for one:

- `vahan/vahan.gateway.ts` defines `VahanGateway` and `VahanApplicationUpdate` (our own field names: status,
  remarks, registration number, fee payment, RC generation), injected under `VAHAN_GATEWAY`.
- `NotConnectedVahanGateway` is provided today: it makes no network calls and reports "Not connected".
- `applyVahanUpdate` (pure, unit-tested with a hand-built update) applies only facts the record lacks, never overwriting
  manual entries, and logs them with `source: vahan`.
- An authorised integration would add its own gateway (credentials in `apps/api/.env`), map the official responses,
  and call it from a sync action or schedule; the rest of the module stays as it is.

### Assumptions

- Registration is part of the sale, so it uses the booking permissions: Sales and Admin change, Inventory and Accounts
  view, Admin deletes one not yet submitted. No role changes.
- Government fees default to the booking's registration charges; paying them is recorded here, not in Finance.
- Delivery keeps its own "documents ready" check; registration does not block handover.
- Cancelling a booking keeps a registration already sent to the RTO, for the record.
- Customer messages are opened in WhatsApp (`wa.me`) or copied; an employee sends them and marks the customer as told. The
  ERP sends nothing itself.
- Older delivered bookings in the seed have no registration record.

## Inventory

The Inventory module (`apps/api/src/modules/inventory/`) owns the **vehicle catalogue** (models and variants) and
the **vehicle records** (one per VIN). Pure rules (stock state, ageing, stock by variant, low stock) are in
`inventory.calculations.ts` and unit-tested in `test/inventory.spec.ts`. Web pages are under `/inventory`
(Overview, Stock, Procurement, Receiving, Catalogue), with components in `components/inventory/`.

### Data

| Collection | Model | Notes |
| --- | --- | --- |
| `vehicle-variants.json` | `VehicleVariant` (`VAR`) | Manufacturer, model, variant, body type, fuel, transmission, colours offered, indicative ex-showroom price, engine, power, mileage or range, seats, active |
| `vehicles.json` | `Vehicle` (`VEH`) | Catalogue variant, VIN, engine number, colour, manufacturer reference, purchase price (dealer cost), status, expected arrival, arrival date, inspection (result, date, inspector, notes), notes |
| `purchase-orders.json` | `PurchaseOrder` (`PO`) | Reference `PO/26-27/0001` (unique), manufacturer, status (draft, placed, cancelled), order and expected delivery dates, lines (variant, colour, quantity, unit cost), units (one per car the manufacturer allocates: allocation date, VIN, engine number, dispatch date and reference, `vehicleId` once dispatched), notes, cancellation |

A vehicle keeps a copy of its variant's model, variant and fuel type (set by the API, kept in step if the variant is
renamed) because Sales, CRM and the Dashboard match vehicles to bookings and leads by those names. Quotations and
bookings still name the model and variant; the catalogue is the source for their price, colours and availability.

**Status** (`VehicleStatus`) and what people see (`StockState`):

| Status | Stock state | Set by |
| --- | --- | --- |
| `in_transit` | Incoming (in transit) | Inventory: adding a vehicle without an arrival date |
| `received` | Awaiting inspection, or Inspection failed | Inventory: recording arrival; a failed inspection |
| `in_stock` | Available | Inventory: a passed inspection. Sales: cancelling or changing an allocation |
| `allotted` | Reserved | **Sales only:** allocation to a booking |
| `sold` | Delivered | **Sales only:** delivery |

### Endpoints

| Endpoint | Permission | Notes |
| --- | --- | --- |
| `GET /api/inventory/summary` | `vehicles:read` | `InventorySummary`: total, available, reserved, in transit, awaiting inspection, inspection failed, delivered this month, stock value at cost, ageing buckets, aged vehicles, low-stock variants |
| `GET /api/inventory/variants?search=&active=` | `vehicles:read` | `VariantView`: the variant with available, reserved, incoming, bookings waiting, low stock |
| `GET/POST/PATCH/DELETE /api/inventory/variants[/:id]` | `vehicles:read/write/delete` | Delete only when nothing uses the variant |
| `GET /api/inventory/vehicles?search=&state=&variantId=&model=` | `vehicles:read` | `VehicleView`: with stock state, age in days and the booking holding it. Search covers VIN, engine number, model, colour, manufacturer reference, booking reference and customer |
| `GET /api/inventory/vehicles/:id` | `vehicles:read` | `VehicleDetail`: adds the variant's specification and the inspector's name |
| `POST /api/inventory/vehicles` | `vehicles:write` | `CreateVehicleRequest`; in transit, or awaiting inspection when `receivedOn` is given |
| `PATCH /api/inventory/vehicles/:id` | `vehicles:write` | VIN, engine number, colour, manufacturer reference, purchase price, expected arrival, notes. **No status** |
| `POST /api/inventory/vehicles/:id/receive` | `vehicles:write` | `{ receivedOn, notes? }` |
| `POST /api/inventory/vehicles/:id/inspect` | `vehicles:write` | `{ result: passed \| failed, inspectedOn, notes? }` |
| `DELETE /api/inventory/vehicles/:id` | `vehicles:delete` | For records entered by mistake only |
| `GET /api/inventory/purchase-planning` | `vehicles:read` | `PurchasePlanRow` per active variant: available, incoming, on order, bookings waiting, target, suggested quantity |
| `GET /api/inventory/purchase-orders?search=&status=` | `vehicles:read` | `PurchaseOrderView`: with progress (draft, placed, partly received, received, cancelled), counts (ordered, allocated, dispatched, in transit, received) and order value |
| `GET /api/inventory/purchase-orders/:id` | `vehicles:read` | `PurchaseOrderDetail`: adds counts per line and each unit's state and vehicle |
| `POST /api/inventory/purchase-orders`, `PATCH …/:id` | `vehicles:write` | Draft order: manufacturer, expected delivery, notes, lines (max 20; quantity 1–50). Edit only while draft |
| `POST …/:id/place`, `POST …/:id/cancel` | `vehicles:write` | Place: `{ orderDate, expectedDeliveryDate? }`. Cancel: `{ reason }`, only with nothing dispatched |
| `POST …/:id/units`, `PATCH …/:id/units/:unitId` | `vehicles:write` | Manufacturer allocation: `{ lineId, allocatedOn, quantity?, vins? }`; edit a unit's VIN and engine number until dispatch |
| `POST …/:id/units/:unitId/dispatch` | `vehicles:write` | `{ vin, engineNumber, dispatchedOn, expectedOn?, dispatchRef? }`: creates the vehicle in transit |
| `DELETE /api/inventory/purchase-orders/:id` | `vehicles:delete` | Drafts only |

### Business rules

| Rule | Where |
| --- | --- |
| **VIN and engine number are unique** (409 on the field). VINs are 17 characters without I, O or Q; both are stored in upper case. | `VehiclesService.assertUnique` |
| A new vehicle needs an **active** catalogue variant and one of its colours. An arrival date cannot be in the future. | `VehiclesService.create` |
| **Status is never edited directly**: the create and edit schemas have no `status` field (400). Inventory moves a vehicle only through receive and inspect; **allotted and sold change only through Sales** (allocate, cancel, deliver). | `vehicles.schema.ts`, `BookingsService` |
| Receive: only a vehicle in transit (409 otherwise). Inspect: only a received vehicle, on or after its arrival and not in the future; **a failed inspection needs notes** and keeps it out of stock; it can be inspected again. **Only a passed inspection makes a vehicle available** (`in_stock`). | `VehiclesService.receive/inspect` |
| **Only available vehicles can be allocated** to a booking. In transit or awaiting inspection: 409 with the reason. A reserved vehicle cannot go to another booking, and a vehicle has at most one active allocation (Sales checks both). Cancelling or changing an allocation returns the vehicle to available. | `isAllocatable`, `BookingsService.allocate/releaseVehicle` |
| A reserved vehicle's colour cannot change; a delivered vehicle's record cannot change (409). Delivered vehicles are not stock (not in totals or ageing). | `VehiclesService.update`, `isInYard` |
| Delete: not reserved or delivered, and no booking or test drive refers to it (409). | `VehiclesService.remove` |
| Catalogue: model + variant is unique (case ignored, 409). Once vehicles, quotations or bookings use a variant its model, variant and fuel type cannot change, and it cannot be deleted (mark it inactive instead). A colour that vehicles in stock or on order have cannot be removed. Inactive variants are not quoted or ordered. | `VariantsService` |
| **Low stock:** an active variant with at most `LOW_STOCK_THRESHOLD` (1) available vehicles. The Dashboard uses the same constant per model. | `variantStock`, `LOW_STOCK_THRESHOLD` |
| **Ageing:** days since arrival for vehicles in the yard (received, available, reserved), in buckets 0–30, 31–60, 61–90, over 90 days; over `AGEING_ALERT_DAYS` (60) is flagged. | `ageingBuckets` |
| **Stock value:** sum of purchase prices of vehicles in the yard. | `VehiclesService.summary` |
| **Purchase planning:** suggested = bookings waiting + target stock (`TARGET_STOCK`, 2) − (available + incoming + on order), not below 0. On order = ordered − dispatched on draft and placed orders. | `purchasePlan` |
| **Purchase orders:** the reference is unique per financial year. Lines need an active variant and one of its colours, no repeated variant and colour. Only drafts change or are deleted; an order date cannot be in the future and the expected date not before it. | `PurchaseOrdersService` |
| **Allocation and dispatch:** only placed orders; never more units than ordered. **A VIN or engine number is used once** across vehicles and all orders (409 on the field). Dispatch creates the vehicle (in transit, cost = unit cost, manufacturer reference = dispatch reference or the PO); from then on the normal receive and inspect rules apply. A dispatched unit cannot change; an order with dispatched units cannot be cancelled; a vehicle from an order cannot be deleted. | `PurchaseOrdersService`, `VehiclesService.remove` |

### Integration

- **Sales:** the Sales catalogue (`GET /api/sales/catalogue`) is the active Inventory variants with their indicative
  price, colours and stock. Availability for a new booking = available + awaiting inspection + in transit − confirmed
  bookings waiting for a vehicle (a booking may wait for a vehicle on its way); allocation itself needs an available
  vehicle. A quotation must name an active catalogue variant.
- **Dashboard:** the stock card adds "awaiting inspection" and says "reserved"; per-model figures are unchanged.
- **CRM:** test drives use available vehicles; lead model suggestions come from the catalogue.
- **Finance:** an invoice takes the vehicle from the booking (shown with its VIN); the vehicle record is not copied.
- **Procurement → stock:** dispatch is the only link: it creates the vehicle record; the order keeps the
  `vehicleId`, and the vehicle page links back to its order (`VehicleView.purchaseOrder`). Received counts come
  from the vehicles' own status, not stored on the order.
- **Sales** can view orders and the plan (read only); **Finance** keeps manufacturer invoices and payments as
  expenses; Accounts has no access to procurement.

### Roles in Inventory

| Role | Can |
| --- | --- |
| Inventory Manager | Everything except deleting: catalogue, add vehicles, receive, inspect; allocates in Sales. |
| Sales Executive | View the catalogue and stock. |
| Accounts Executive | No access. |
| Administrator | Everything, including deleting. |

### Assumptions

- The manufacturer is fictional ("Navika Motors"); the dealership sells one brand, but the field allows others.
- Procurement is tracked up to dispatch (order, manufacturer allocation, VIN, dispatch); no transporter or GPS
  tracking, no supplier bills or payables in Inventory. One manufacturer per order.
- The catalogue price is indicative; quotations can change it, and bookings keep the agreed price.
- One arrival inspection per vehicle (the latest result is kept). The Sales pre-delivery inspection (PDI) is a
  separate delivery step.
- Ageing counts from the arrival date, not from dispatch.

## Finance

The Finance module (`apps/api/src/modules/finance/`) holds **customer invoices**, **payments against invoices**,
**expenses**, the **GST rate table** and a **summary**. Pure rules are in `finance.calculations.ts` and `gst.ts`,
unit-tested in `test/finance.spec.ts`. Web pages are under `/finance` (Overview, Invoices, Payments, Expenses,
GST rates), with components in `components/finance/`. It is an MVP: no ledger, GST returns, payment gateway or
accounting entries.

### Data

| Collection | Model | Notes |
| --- | --- | --- |
| `invoices.json` | `Invoice` | Number `INV/<financial year>/<number>`, booking, customer, vehicle, invoice date, sale value, taxable value, GST rate and amount, cess rate and amount, other charges, total, status `active` or `cancelled` (with date and reason), notes |
| `payments.json` | `Payment` | The Sales records (one source). `invoiceId` is set on every payment of an invoiced booking |
| `gst-rates.json` | `GstRate` | Model, optional fuel type, GST %, cess %, notes. **Illustrative demo rates, not verified** |
| `expenses.json` | `Expense` | Category, description, amount, date, paid to, mode, reference |

Customer, booking and vehicle are referenced by id and shown through their own repositories; nothing is copied
except the invoice amounts, which are fixed when the invoice is raised (an invoice is a legal snapshot).

### Endpoints

| Endpoint | Permission | Notes |
| --- | --- | --- |
| `GET /api/finance/tasks` | `invoices:read` | `FinanceTask[]`, longest wait first: bookings to invoice (due 14 days after booking, as the Dashboard), invoices with a balance (due by the expected delivery date) and, with `expenses:read`, unpaid bills (due 7 days after the bill date, or the day added: `BILL_DUE_DAYS`) (`tasks.calculations.ts`) |
| `GET /api/finance/forecast` | `invoices:read`, `expenses:read` | `FinanceForecast`: cash expected in and out next month, from what is owed, ordered and booked and average running costs; the reserve is a constant (`forecast.calculations.ts`) |
| `GET /api/finance/summary?from=&to=` | `invoices:read` | `FinanceSummary`: invoiced (active invoices dated in range, with taxable, GST, cess), collected (payments received in range), receivables with ageing by invoice date (0–15, 16–30, over 30 days), payables (due expenses) and bookings to invoice (current), paid expenses in range by category. Range as the Dashboard. An expense that is unpaid (`paid: false`) or has no date is a due payment; `GET /finance/expenses?status=due` lists them |
| `GET /api/finance/invoices?search=&status=&paymentStatus=&from=&to=` | `invoices:read` | `InvoiceView` with customer, booking reference, vehicle, VIN, received, outstanding, payment status. Newest first |
| `GET /api/finance/invoices/:id` | `invoices:read` | `InvoiceDetail` adds the booking's payments and price lines |
| `GET /api/finance/invoiceable-bookings` | `invoices:write` | Allocated or delivered bookings with no active invoice, with the total and the rate that would apply |
| `POST /api/finance/invoices` | `invoices:write` | `{ bookingId, invoiceDate?, notes? }` → `InvoiceDetail` (201) |
| `POST /api/finance/invoices/:id/cancel` | `invoices:write` | `{ reason }` → `InvoiceDetail` (200) |
| `GET /api/finance/payments?search=&mode=&invoiceId=&from=&to=` | `payments:read` | `PaymentView` (customer, booking reference, invoice number). Newest first |
| `POST /api/finance/payments` | `payments:write` | `{ invoiceId, amount, mode, receivedOn, reference? }` (201) |
| `GET/POST/PATCH/DELETE /api/finance/expenses[/:id]` | `expenses:read/write/delete` | Filters `?search=&category=&from=&to=` |
| `GET /api/finance/gst-rates` | `invoices:read` | The rate table |
| `POST/PATCH/DELETE /api/finance/gst-rates[/:id]` | `invoices:approve` | Administrator only. `PATCH` changes rates and notes, not the model or fuel type |

Invoices are never edited or deleted; a wrong invoice is cancelled and raised again. `expenses` is a new permission
resource; `invoices:approve` and `expenses:delete` are granted to the Administrator, `expenses:read/write` also to
the Accounts Executive (`roles.json`).

### Business rules

| Rule | Where |
| --- | --- |
| **Eligible bookings:** allocated or completed (delivered) with a vehicle. Cancelled bookings and bookings still waiting for a vehicle cannot be invoiced (400 on `bookingId`). | `isInvoiceable`, `InvoicesService.create` |
| **One active invoice per booking** (409 on `bookingId`). A cancelled invoice keeps its number; the booking can then be invoiced again. | `InvoicesService.create` |
| **Amounts come from the booking's agreed price:** sale value = ex-showroom + accessories + warranty − discount + adjustments (as Sales); total = booking total + adjustments; other charges = total − sale value (registration, insurance, other, not taxed by the dealer). The sale value is split with the model's rate: `taxable = round(sale × 100 / (100 + GST% + cess%))`, `cess = round(taxable × cess%)`, GST = the rest, so the parts always add up. | `invoiceAmounts`, `taxSplit` |
| Invoice date between the booking date and today (default today). Number per Indian financial year of the invoice date. | `InvoicesService.create`, `nextInvoiceNumber` |
| **Received** = every payment on the booking, including the booking advance paid before the invoice. **Payment status** is derived, never stored: Unpaid (nothing received), Partially paid, Paid (received ≥ total). Outstanding = total − received. | `invoiceReceived`, `paymentStatusOf` |
| **Payments** need an active invoice, an amount of at least ₹1 and **no more than the outstanding balance**, a date between the booking date and today, and pass the Sales rules (active booking, its customer, within the booking balance). They are stored as Sales payments with `invoiceId`, so Sales shows them too. | `PaymentsService.record` |
| Raising an invoice links the booking's existing payments to it; cancelling unlinks them. | `InvoicesService.linkPayments` |
| **Cancelling** needs a reason and is refused once the vehicle is delivered (409). While an invoice is active, Sales refuses adjustments, vehicle changes and booking cancellation (409). | `InvoicesService.cancel`, `BookingsService` |
| **Expenses:** category from a fixed list, description, amount ≥ ₹1, date not in the future. | `ExpensesService` |
| **GST rate lookup:** the row for model + fuel type, else the row for the model, else the default 28% GST, 0% cess (`DEFAULT_GST_RATE`). One row per model + fuel type (409 on `model`). The same lookup is used by invoices, Sales revenue and the Dashboard. | `rateFor`, `bookingRate`, `GstRatesService` |

### Roles in Finance

| Role | Can |
| --- | --- |
| Accounts Executive | Everything except deleting expenses and changing GST rates: invoices, payments, expenses. |
| Administrator | Everything, including deleting expenses and editing the GST table. |
| Sales Executive, Inventory Manager | No access (they see an invoice link on bookings only as text from Sales). |

### Assumptions

- **GST rates are illustrative, not verified.** The seed (Hatchback 18%; Compact SUV, Sedan, Mid-size SUV and MPV 40%;
  electric Compact SUV 5%; cess 0%) only demonstrates a per-model table. Check rates with a tax adviser; administrators
  can change them. Issued invoices keep their rate; revenue figures use the current table.
- Prices include GST (Indian ex-showroom prices do), so tax is worked out backwards from the price.
- A dealership-issued invoice covers the whole booking total; registration and insurance are shown as pass-through
  charges, not split by tax.
- Collections include booking advances; refunds of cancelled bookings are not modelled.
- No GST filing, credit notes, e-invoicing, ledgers or bank reconciliation.
- **Downloadable reports** are built in the browser from the endpoints above (no new API): Finance summary,
  invoice register, payments received, outstanding invoices (dated in the range, still unpaid today, with age),
  expense statement and GST on invoices (active invoices grouped by GST and cess rate). Each is offered only with its
  read permission. The timeframe is this or last month, this quarter, this or last financial year (April to March),
  or custom dates. **Excel** is a real `.xlsx` written by `lib/export/xlsx.ts` (no library: a stored zip of XML,
  one sheet per report, amounts as numbers in rupees, dates as Excel dates). **PDF** is a print-ready page
  (`lib/export/printReport.ts`) opened in a new tab with the print dialog, whose "Save as PDF" makes the file; if the
  browser blocks the tab, it prints from a hidden frame. Report rules are in `components/finance/reports.ts`.

## Employees

The Employees module (`apps/api/src/modules/employees/`) holds **employee profiles**, **departments** and
**attendance**. Sign-in accounts and roles stay in the existing Users module (`users.json`, `roles.json`); an account
links to its employee through `employeeId`, so nothing is duplicated. Pure rules are in `employees.calculations.ts`
and `employees.rules.ts`, unit-tested in `test/employees.spec.ts`. Web pages are under `/employees` (Directory,
Attendance, Departments), with components in `components/employees/`. MVP only: no payroll, leave balances,
recruitment or performance management.

### Data

| Collection | Model | Notes |
| --- | --- | --- |
| `employees.json` | `Employee` | Full name, designation, `departmentId`, phone, email, optional address, joining date, status `active`/`inactive`, `inactiveFrom` |
| `departments.json` | `Department` | Name (unique, case-insensitive), optional description. Seed: Administration, Sales, Accounts, Inventory, Service |
| `attendance.json` | `AttendanceRecord` | Employee, date, status `present`/`absent`/`leave`, optional notes. One record per employee and date |
| `users.json` | `User` | Existing. `employeeId` links an account to its employee; the role comes from `roles.json` |

### Endpoints

| Endpoint | Permission | Notes |
| --- | --- | --- |
| `GET /api/employees?search=&departmentId=&status=` | `employees:read` | `EmployeeView` with department name and linked account (email, role, active) |
| `GET /api/employees/:id` | `employees:read` | `EmployeeDetail` adds this month's attendance counts and the latest 14 records |
| `POST /api/employees`, `PATCH /api/employees/:id` | `employees:write` | New employees start active |
| `POST /api/employees/:id/status` | `employees:write` | `{ status }` (200). Make inactive or reactivate |
| `DELETE /api/employees/:id` | `employees:delete` | Only for a record with no history (409 otherwise) |
| `GET/POST/PATCH/DELETE /api/employees/departments[/:id]` | `employees:read/write/delete` | List includes active and inactive counts |
| `GET /api/employees/attendance?employeeId=&departmentId=&status=&date=&from=&to=` | `employees:read` | `AttendanceView`, newest first |
| `GET /api/employees/attendance/summary?from=&to=` | `employees:read` | Present/absent/leave per employee and in total. Range as the Dashboard |
| `POST /api/employees/attendance` | `employees:write` | One record (201) |
| `POST /api/employees/attendance/register` | `employees:write` | `{ date, entries[] }`: marks a whole day, adding or updating records (200) |
| `PATCH/DELETE /api/employees/attendance/:id` | `employees:write` / `employees:delete` | |

User accounts are given and changed through the existing `/api/admin/users` endpoints (`users:*`); the employee
page calls them.

### Business rules

| Rule | Where |
| --- | --- |
| **Employee ID** is the system id `EMP-0001…`, unique by construction. Email and phone are unique among employees (409 on the field). Joining date not in the future, and not after the employee's first attendance record. | `EmployeesService` |
| **One department per employee:** `departmentId` must exist (400). Department names are unique (409 on `name`). A department with employees, or Sales, cannot be deleted (409). | `EmployeesService`, `DepartmentsService` |
| **Only active employees can use the app.** Making an employee inactive disables their accounts at once; sign-in, demo sign-in and every request (`AuthGuard` → `loadAuthUser`) also check the employee's status. Reactivating does not re-enable access: an administrator enables it. An account cannot be created or enabled for an inactive employee (400), and an employee has at most one account (409). Nobody can make themselves inactive. | `EmployeesService.changeStatus`, `AuthService`, `UsersService` |
| **Every user has a role:** the role is required and must exist (existing Users rule). The employee page suggests one from the department (Sales → Sales Executive, Accounts → Accounts Executive, Inventory → Inventory Manager). | `UsersService`, `lib/employees/labels.ts` |
| **No new work for inactive employees:** assigning one to a lead, follow-up, test drive, quotation, booking or delivery hand-over is refused (400 on the field). Existing assignments stay and can still be saved unchanged. CRM pickers list only active Sales employees. | `assertActiveEmployee` in `employees.rules.ts`, CRM and Sales services |
| **Attendance:** one record per employee and date (409 on `date`); only for active employees, from their joining date up to today. The register marks a day in one request. | `AttendanceService`, `attendanceDateProblem` |
| **Deleting an employee** is refused once they have an account, attendance, CRM or Sales records or vehicle inspections: make them inactive instead. | `EmployeesService.remove` |

### Integration

- Auth and Users: accounts link by `employeeId`; the Users admin page shows each account's employee.
- CRM and Sales: sales executives are active employees in the Sales department (`SALES_DEPARTMENT_ID`); inactive
  employees cannot be given new work.
- Inventory: inspections keep their `inspectedById`; such employees cannot be deleted.
- Dashboard: `GET /api/dashboard/team` (`employees:read`) gives active and inactive counts, staff per department and
  today's attendance (present, absent, leave, not marked), shown as the "Workforce" card.

### Roles in Employees

| Role | Can |
| --- | --- |
| Administrator | Everything: profiles, departments, attendance, application access and roles. |
| Sales Executive, Inventory Manager, Accounts Executive | No access (the module is HR data). |

### Assumptions

- The employee ID is the system id; there is no separate HR code.
- The Sales department is identified by its id (`DEP-0002`), so it cannot be deleted; renaming it is allowed.
- Attendance is marked by an administrator for a whole day; there are no shifts, times or half days (use notes).
- Inactive employees keep their history; past records still show their name.

## Dashboard

The dashboard is a read-only module. `DashboardService` loads records through the other modules' repositories
(customers, leads, follow-ups, test drives, vehicles, bookings, invoices, payments, employees). It stores nothing and has no dataset of its
own. Every business rule is a pure function in `modules/dashboard/dashboard.calculations.ts`, unit-tested in
`test/dashboard.spec.ts`.

### Endpoints

| Endpoint | Permission | Date range | Returns (`ApiResponse<…>`) |
| --- | --- | --- | --- |
| `GET /api/dashboard/sales` | `invoices:read` | Yes | `SalesSummary`: revenue, GST, sales count, collected (payments in range), receivables (current), 8 most recent sales (delivered bookings) |
| `GET /api/dashboard/bookings` | `bookings:read` | Yes | `BookingsSummary`: bookings count, 8 most recent bookings |
| `GET /api/dashboard/leads` | `leads:read` | Yes (new leads only) | `LeadsSummary`: active leads (current), new leads in range, pending and overdue follow-ups (current) |
| `GET /api/dashboard/stock` | `vehicles:read` | No | `StockSummary`: in stock, in transit, awaiting inspection, allotted (reserved), per-model stock and demand |
| `GET /api/dashboard/tasks` | Signed in | No | `TasksSummary`: open tasks the user's role can act on |
| `GET /api/dashboard/targets` | Signed in | No (current month) | `MonthTargets`: progress against each monthly target the role may read, the month's pace, total revenue by day (invoices:read). Targets and the service and financing actuals are constants in `targets.calculations.ts`; a target is on track within one point of the pace |
| `GET /api/dashboard/activity` | Signed in | Yes (max 366 days) | `ActivitySummary`: per day enquiries (leads:read), bookings and deliveries (bookings:read), collected rupees (invoices:read) |
| `GET /api/dashboard/team` | `employees:read` | No | `TeamSummary`: active and inactive employees, staff per department, today's attendance |

- **Date range:** `?from=YYYY-MM-DD&to=YYYY-MM-DD`. Both ends are inclusive.
  - If `to` is missing, it is today in India. If `from` is missing, it is the 1st of `to`'s month.
  - A bad date, a `from` after `to`, or an unknown parameter returns 400 with field details.
- **Role views:** a role sees only the sections whose records it can read. The web app does not request the other
  sections.
- **Time zone:** "today", month boundaries and the creation day of a lead use India time (`Asia/Kolkata`).

### Business rules

| Figure | Definition |
| --- | --- |
| **Completed sale** | A booking with status **completed**, dated by its delivery date (`completedOn`). The Sales requirements say a sale is complete only after delivery, so open, allocated and cancelled bookings are not sales, whatever their invoice status. (Until the Sales module this was counted at invoicing.) |
| **Total sales** | Number of completed sales in the range. One booking is one vehicle. |
| **Total revenue** | Revenue **excluding GST** of completed sales in the range, as defined in "Sales", Assumptions (`revenueOf`), at each model's rate in the Finance GST table. GST is shown separately and is not revenue, because it is collected for the government. Booking advances and other payments are never revenue. |
| **Collected / outstanding** | Shown on the revenue card. Collected = customer payments received in the range. Outstanding = total of active invoices less everything received on their bookings, as of today (the same figure as Finance receivables). |
| **Vehicles in stock** | Vehicles with status **in_stock**: received, inspected and not reserved (see Inventory). In-transit, awaiting-inspection, reserved and delivered vehicles are excluded. Always the current position; the date range has no effect. |
| **Active leads** | Leads with status **new, contacted or interested** (`ACTIVE_LEAD_STATUSES` in `crm.rules.ts`, shared with the CRM module). Converted and lost leads are excluded. Always current; the card also shows new enquiries in the range, by **enquiry date**, and the follow-ups still pending (and how many are overdue). |
| **Low stock** | A model with **1 or fewer** vehicles in stock (`LOW_STOCK_THRESHOLD`, defined in Inventory). |
| **Demand / high demand** | Demand for a model = active leads for it + confirmed bookings with no vehicle allocated. **3 or more** is high demand (`HIGH_DEMAND_THRESHOLD`). Leads match a model when their free-text model of interest starts with the model name, e.g. "Compact SUV ZX AT" → "Compact SUV". |

### Pending tasks

Tasks are worked out from the records each time; there is no task table. A completed activity cannot appear:

- converted or lost leads, completed or cancelled follow-ups and test drives give no tasks;
- cancelled bookings give no tasks; completed bookings give only "Issue the invoice" until they are invoiced.

| Task | Created when | Due | Shown to roles with |
| --- | --- | --- | --- |
| Follow up with a lead or customer | A CRM follow-up is pending | The follow-up's due date | `leads:write` |
| Plan a follow-up | An active lead has no pending follow-up | Enquiry date + 1 day | `leads:write` |
| Test drive | A test drive is scheduled | Its date | `leads:write` |
| Allocate a vehicle | A booking is confirmed with no vehicle | Booking date + 7 days | `vehicles:write` |
| Issue the invoice | A booking is allocated or delivered with no active invoice. Links to New invoice with the booking chosen. | Booking date + 14 days | `invoices:write` |
| Collect payment | A booking is allocated and has an outstanding balance. Shows the amount. | Expected delivery date | `payments:write` |
| Hand over the vehicle | A booking is allocated and fully paid | Scheduled delivery date, else expected delivery | `bookings:write` |

Booking tasks link to the booking page.

Urgency is **overdue** (due before today), **due today** or **upcoming**. Tasks are sorted by due date. The day
allowances live in `TASK_DUE_DAYS` and are demonstration assumptions.

## AI foundation (AI-1)

The AI module (`apps/api/src/modules/ai/`) lets the API talk to an AI model. Signed-in staff's questions can
use read-only ERP lookups (AI-6). The chat panel in the web app talks to it (Chat panel, below); no business module depends on it.

| Part | File | Role |
| --- | --- | --- |
| Provider interface | `providers/ai-provider.ts` | `AiProvider` (`isConfigured`, `generate`), provider-neutral request and result types, `AiProviderError` with a `kind` |
| OpenAI provider (default) | `providers/openai.provider.ts` | The official OpenAI SDK (`openai`, Responses API, `store: false`). Client created on first use; SDK errors mapped to kinds |
| Claude provider | `providers/claude.provider.ts` | The official Anthropic TypeScript SDK (`@anthropic-ai/sdk`, Messages API). Client created on first use; SDK errors mapped to kinds |
| Orchestrator | `ai.orchestrator.ts` | Runs an agent: its fixed instructions plus one user message, through the configured provider. Logs and maps errors to HTTP |
| Test agent | `agents/test.agent.ts` | Fixed instructions; says it cannot see ERP data; three sentences at most |
| Config | `ai.config.ts` | `AI_PROVIDER` (`openai` or `claude`), `AI_MODEL_SMALL` (default `gpt-6-luna`) and `AI_MODEL_MEDIUM` (default `gpt-6.1-terra`), or `AI_MODEL` for both; `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`, `AI_TIMEOUT_SECONDS` (60); AI-3 adds `AI_CONVERSATION_IDLE_MINUTES` (30) and `AI_CONVERSATION_MAX_MESSAGES` (40) |

| Endpoint | Permission | Notes |
| --- | --- | --- |
| `GET /api/ai/status` | `ai:write` | `AiStatus`: provider, the model for each tier, `configured`. Never the key |
| `POST /api/ai/test-agent` | `ai:write` | `{ message }` (1 to 4,000 characters) → `AiReply`: reply, provider, model, stop reason, token usage, duration |

**Rules and behaviour**

- The key is read only on the server (`apps/api/.env`, git-ignored) and is never logged, returned or sent to the web
  app. Without a key the API starts normally and AI routes answer **503**.
- **Model choice:** each agent has a `tier`. Sales, Finance and the test agent use `small`; Customer Engagement and
  Management use `medium`. Customer channels always use `medium` (`CHANNEL_TIER`), whichever agent answers. When the
  small model wants to prepare a change (AI-9), the medium one answers instead, from the start.
- Errors: missing or rejected key, or no credit left, 503; provider rate limit 429; timeout 504; provider outage or rejected request
  502. The SDK itself retries connection errors, 429 and 5xx twice. Messages are safe to show.
- Logs: one line per call with agent, user ID, model, stop reason, token counts, message length and time; never the
  message or reply text.
- Claude requests use the model's adaptive thinking with the agent's effort (`low` for the test agent), and, on
  models that support it, the server-side refusal fallback (`fallbacks: "default"`), so a declined request is retried
  on a suitable model. A refusal or empty answer becomes a short apology.
- Another provider: add a class implementing `AiProvider`, its name in `AI_PROVIDER_NAMES`, and a case in
  `AiModule`'s factory.

**Assumptions:** administrators only, because each call is billed; no rate limiting of our own yet; one request,
one reply.

### Agents (AI-2)

| Part | File | Role |
| --- | --- | --- |
| Agent configuration | `agents/agent.types.ts` | ID, name, role, description, instructions, permitted ERP modules, tools, permission level (`read` or `write`), the permissions a user needs, routing keywords (and `fallback`), output limit and effort |
| Agents | `agents/*.agent.ts`, listed in `agents/index.ts` | The only place to add an agent. Instructions share `COMMON_RULES` (no invented data, rupees, British English, stay in your area) |
| Tool catalogue | `tools/tool-catalogue.ts` | Declared actions, each with module, permission and read/write. Only the ones built as lookups (AI-6) are offered to the model |
| Registry | `agent.registry.ts` | Loads `ERP_AGENTS` at startup; refuses invalid agents (bad ID, duplicate, unknown tool, tool outside the agent's modules, write tool on a read-only agent); freezes them |
| Policy | `agent.policy.ts` | `canUseAgent` (user holds every required permission), `permittedTools`, `authoriseAction` (403 with the reason) |
| Router | `agent.router.ts` | Picks among the user's agents by whole-word keyword matches; ties go to the earlier agent; no match → the fallback agent, else the first. No model call |
| Orchestrator | `ai.orchestrator.ts` | `handle()`: chosen agent (404 unknown, 403 not allowed) or routed agent (403 when none), then runs it with its own instructions plus its modules, the user's role name and the actions open to this user. `authoriseAction()` is checked on every tool call |

| Agent | Modules | Actions | Level | User needs | Default for |
| --- | --- | --- | --- | --- | --- |
| Sales Assistant (`sales`) | CRM, Sales, Inventory, RTO | find customer, find lead, find booking, check stock, find registration, draft quotation | write | `leads:read`, `bookings:read` | Sales Executive |
| Customer Engagement (`customer-engagement`) | CRM | find customer, list follow-ups, draft message (not sent) | read | `customers:read` | Accounts Executive |
| Finance Assistant (`finance`) | Finance | find invoice, outstanding summary, finance report, record payment | write | `invoices:read` | |
| Management Assistant (`management`) | Dashboard, Sales, Finance, Inventory, Employees, RTO | find booking, check stock, find invoice, find registration, outstanding summary; dashboard, sales, finance and team summaries | read | `users:read`, `employees:read` | Administrator (fallback) |

Who gets which agent follows from the roles: the Administrator all four, the Sales Executive Sales and Customer
Engagement, the Accounts Executive Customer Engagement and Finance, the Inventory Manager none yet.

| Endpoint | Access | Notes |
| --- | --- | --- |
| `GET /api/ai/agents` | Signed in | `AgentSummary[]`: only the agents the caller may use, each with the actions open to the caller |
| `POST /api/ai/chat` | Signed in; agent checked | `{ message, agentId? }` → `AiChatReply` (the AI-1 reply plus `routing`: `chosen` or `auto`, agent and reason) |

**Rules:** an agent never has more rights than its user: an action needs the agent to list it, its module to be
the agent's, a `write` level for write actions, and the user's own permission. Refused requests never reach the
provider. Only the user's role name is put in the prompt, never their name, email or phone number.
**Not yet:** follow-ups, messages and payments as actions, agent-to-agent calls, model-based routing.

### Lookups (AI-6)

| Part | File | Role |
| --- | --- | --- |
| Lookups | `tools/erp-lookups.ts` | The read-only tools, on the services behind the ERP's own pages, so figures agree |
| Runner interface | `tools/tool-runner.ts` | `ToolRunner` (`spec`, `run`) and its token. A catalogue tool without a spec is not built and is never offered |
| Loop | `ai.orchestrator.ts` | The model asks for lookups, the orchestrator checks and runs them and sends the results back, until it answers |

| Lookup | Finds | Permission |
| --- | --- | --- |
| `find_customer` | Customers by name, phone, city or ID | `customers:read` |
| `find_lead` | Leads by the same and model, by status | `leads:read` |
| `find_booking` | Car, delivery, next step and balance; or all active, late, without a car, with a balance, delivered, cancelled | `bookings:read` |
| `check_stock` | Ready, incoming and free cars with colours, per variant | `vehicles:read` |
| `find_invoice` | GST, received and balance; by payment status | `invoices:read` |
| `outstanding_summary` | Total owed on active invoices, largest first | `invoices:read` |
| `find_registration` | RTO stage, missing documents, objections, fee, number and RC; or cars with no registration yet | `bookings:read` |
| `dashboard_summary` | Revenue, deliveries, collections, bookings, leads and stock for a period. Each part only if the user may read its records | `bookings:read` |
| `sales_report` | Cars booked, cancelled and delivered in a period, by model and sales executive | `bookings:read` |
| `finance_report` | The Finance page summary for a period, with expenses by category | `invoices:read` |
| `team_summary` | Head count, today's attendance and who is away | `employees:read` |

**Rules**

- Every call goes through `authoriseAction` and the in-house `validate()`, whatever the model was offered. Only `read`
  tools run. A refused or failed lookup is reported to the model in safe words; other errors are only logged.
- Limits: 10 records in a result (with the total), 5 lookups in a round, 4 rounds in an answer (`LOOKUP_LIMITS`). Each
  round is another billed call; `usage` is the sum and `AiReply.lookups` names what was used. The log has the names
  only, never the search text or results.
- **Privacy:** results are sent to the AI provider. They include names, phone numbers (customers and leads) and
  amounts, but not notes, emails or street addresses.
- **WhatsApp has no lookups.** The channel's permissions cover every customer's records, so anyone could ask about
  somebody else's booking. `converse()` leaves them off unless asked; staff conversations ask.
- Periods default to month to date (`parseDateRange`). Revenue is car sales only; the Dashboard's total revenue also
  adds sample service and financing figures, so it is higher.
- To add one: declare it in the catalogue, list it on an agent, build it in `erp-lookups.ts`.

**Assumption:** "Today" is the real date, as elsewhere in the API, so demo bookings show as late after 8 December.

### Changes the user confirms (AI-9)

The Sales Assistant can add a lead (`add_lead`, `leads:write`) and draft a quotation (`draft_quotation`,
`bookings:write`); the Finance Assistant can record a payment (`record_payment`, `payments:write`): the booking is found by
reference, invoice number or customer name (several matches are listed back to ask), checked as Sales checks it, and
saved with `BookingsService.recordPayment` (so it is on the invoice too); the card links to the booking. The Sales Assistant can
also schedule a follow-up (`schedule_follow_up`, `leads:write`), book an accepted quotation (`create_booking`), allocate a car
(`allocate_vehicle`, `vehicles:write`, so admins only among chat users), hand a car over (`mark_delivered`) and take
registration steps (`update_registration`, all `bookings:write`); the Finance Assistant can issue an invoice (`issue_invoice`,
`invoices:write`). Together they cover a sale from lead to RC. The model can only **prepare** one: the ERP checks it and the answer carries a card
(`AiProposal` on the message) with Confirm and Cancel. Nothing is saved until the user confirms.

| Part | File | Role |
| --- | --- | --- |
| Actions | `tools/erp-actions.ts` | Builds the request with the forms' defaults, checks it with `LeadsService.check` or `QuotationsService.check`, and saves it with their `create` |
| Deal actions | `tools/deal-actions.ts` | Follow-up, booking, allocation, invoice and handover through their modules' services |
| Registration steps | `tools/registration-steps.ts` | One or more steps per card, saved in order through `RegistrationsService` as the confirming user (`apply` receives the user) |
| Runner interface | `tools/action-runner.ts` | `ActionRunner` (`spec`, `prepare`, `apply`) and its token |
| Decision | `ConversationService.decide` | Confirm or cancel. Owner only; permission and every rule checked again |

| Endpoint | Access | Notes |
| --- | --- | --- |
| `POST /api/ai/conversations/:id/messages/:messageId/confirm` | Owner; action checked | Saves it → the message, with `recordId`. In the app-wide write queue, so it saves once |
| `POST /api/ai/conversations/:id/messages/:messageId/cancel` | Owner | Drops it |

- One change per answer. Preparing another closes the earlier card (`replaced`, 409 on confirm). An expired
  conversation cannot be confirmed (409). The model is told what became of each card.
- **Lead:** name and a phone or email. Source defaults to Walk-in, follow-up to tomorrow, the executive to the user if in
  Sales. Warns when the number belongs to a customer or has an open lead; neither blocks it.
- **Quotation:** for an existing lead or customer, always a draft. The ex-showroom price comes from the catalogue, never
  from the model; other charges only as the user stated them, with a note when registration or insurance is missing.
- **Booking:** a draft or sent quotation is marked accepted on the same card; the advance and its mode are needed; expected
  delivery defaults to 30 days. **Allocation:** the oldest matching car in the yard unless one is named. **Handover:** needs
  the car allocated, in the yard and paid in full; unticked delivery checks (PDI, documents, accessories) are ticked on the
  same card. **Follow-up:** an open lead or a customer, by ID or name; tomorrow by a call unless said.
- **Registration steps:** several on one card ("documents, fees_paid, submit"); each is checked against the registration as
  the earlier ones will leave it. On confirmation they are saved in order; a step already made is skipped, so if one fails
  the card says what was saved and where it stopped, and confirming again carries on. The registration is found by REG ID,
  booking reference, registration or application number, or customer name. Steps: start (from an allocated or delivered booking; RTO office defaults to MH-12 Pune), tick documents
  (named or "all"), insurance, fees paid, submit, RTO response, number, RC generated, RC received, customer told. Each is
  checked before the card is shown, and again by the service on confirmation. While
  VAHAN is not connected, submitting also approves and numbers it, as on the screens; the card says so. Application,
  policy and registration numbers come only from the user.
- Only in staff conversations: not on WhatsApp, nor in the one-off `POST /api/ai/chat`.

### Conversations (AI-3)

| Part | File | Role |
| --- | --- | --- |
| Store | `conversations/conversation.store.ts` | `ConversationStore` interface (`create`, `findById`, `findByUser`, atomic `update`) and `JsonConversationStore` on `ai-conversations.json`. A PostgreSQL store would implement the same interface |
| Service | `conversations/conversation.service.ts` | Ownership, expiry, message limit, busy check; stores a message and its answer together once the answer arrives |
| Context | `conversations/conversation.context.ts` | The newest history within 20 messages and 24,000 characters, starting with a user turn; a note tells the agent when older messages were left out |
| Safety | `conversations/conversation.safety.ts` | ID format, credential removal, Indian mobile numbers in text |
| CRM links | `conversations/conversation.contacts.ts` | Reads `CustomersRepository` and `LeadsRepository`; never writes CRM |

| Endpoint | Access | Notes |
| --- | --- | --- |
| `POST /api/ai/conversations` | Signed in; agent checked | `{ agentId?, message?, customerId?, leadId? }` (a message or an agent) → `ConversationTurn` (summary, reply, routing). 201 |
| `GET /api/ai/conversations` | Signed in | The caller's own, most recent first, without messages |
| `GET /api/ai/conversations/:id` | Owner | `ConversationDetail` with messages |
| `POST /api/ai/conversations/:id/messages` | Owner; agent checked | `{ message }` → `ConversationTurn` (with `historyTrimmed`) |
| `POST /api/ai/conversations/:id/end` | Owner | Ends it; again changes nothing |

**Rules**

- IDs are `CNV-` and a random UUID; anything else is 400. Another user's conversation is 404, like a missing one,
  for every role including the Administrator.
- The agent is fixed at the start; the user's right to use it is checked on every message (403 once lost).
- Status `active` → `ended` (by the user, or `limit` at `AI_CONVERSATION_MAX_MESSAGES`, 40) or `expired` (no message
  for `AI_CONVERSATION_IDLE_MINUTES`, 30; checked when read). Messages to either get 409; so does a second message
  while one is being answered.
- If the provider fails, nothing is stored. API keys, bearer tokens, JWTs and `password: …` values are replaced by
  `[removed]` before a message is stored or sent.
- CRM links: IDs given on create must exist (400) and be readable by the user (403). Without them, a mobile number in
  the first message links the single matching customer, else the single matching lead; several matches link
  nothing. The agent is told the record IDs only.
- AI routes skip the app-wide write queue (`@SkipWriteLock()` in `common/data/write-lock.interceptor.ts`): they
  touch no ERP rule, and the JSON store still writes each collection one change at a time.

**Quickest routes** (`agents/erp-guide.ts`): staff conversations add the shortest route through the screens for each
common task, filtered by the user's permissions. Agents that can prepare changes are told to do so rather than explain;
for anything else they give one line from the guide. Not on WhatsApp. Keep it in step with menu and button labels.

**Streamed answers** (`conversation.stream.ts`): creating and messaging answer in one JSON reply, or with `Accept:
application/x-ndjson` as the answer is written, one `ConversationStreamEvent` per line: `lookup` (tools running; clears any
text so far), `text`, then `done` with the same `ConversationTurn`, or `error`. A failure before the first event is an
ordinary HTTP error. If the browser leaves, the answer is still stored. OpenAI streams; the Claude provider does not yet,
so its answers arrive whole. The chat panel uses this and shows what is being checked ("Checking stock…").

**Chat panel** (`components/chat/ChatLauncher.tsx`, `lib/api/ai.ts`): the tabs pick the agent: Sales `sales`, Finance
`finance`, Admin `management`, each shown only with the permissions that agent requires. An open conversation comes back
after a reload. If it has ended or expired, the next message starts a new one; "New chat" ends it. A failed question
stays with the reason and "Try again". Messages stay on the panel until "New chat": asking something else keeps a
failed question ("Not answered"), and a conversation started after an ended one goes below the earlier messages, with a
note that the assistant no longer remembers them. The panel waits up to two minutes for an answer.
Answers are formatted (`components/chat/FormattedText.tsx`, React elements only, never HTML): "### " headings, "- " and
"1. " lists, **bold** and `code`. The agents are told to lead with the answer and bold key figures, names and
statuses. On WhatsApp they use WhatsApp's own *bold*; `toWhatsAppText` turns any **bold** or heading into it before
sending.

**Assumptions:** time is real time (not the demo's 8 December); memory lasts only for the conversation.
WhatsApp conversations (AI-4) have no ERP user and cannot be reached through these routes.

## WhatsApp (AI-4)

`apps/api/src/modules/whatsapp/`, on Twilio. It owns the transport only and reaches AI through
`ConversationService` (AI-3); the AI module does not know it exists.

| Part | File | Role |
| --- | --- | --- |
| Config | `whatsapp.config.ts` | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_NUMBER` (sandbox `+14155238886`), `TWILIO_WEBHOOK_URL`. All four or WhatsApp stays off |
| Signatures | `twilio.signature.ts` | `X-Twilio-Signature`: HMAC-SHA1 of the configured URL plus sorted form fields, compared in constant time |
| Sender | `twilio.sender.ts` | `WhatsAppSender` interface; Twilio Messages REST API through `fetch` (Basic auth, 15 s timeout), text or template |
| Log | `whatsapp.log.ts` | `whatsapp-messages.json`: one row per Twilio message (SID, direction, number, status, error, conversation and message IDs; no text) |
| Rules | `whatsapp.messages.ts` | Reading webhook fields, status order, "talk to a person", splitting at 1,600 characters, fixed notices, number masking |
| Service | `whatsapp.service.ts` | Webhooks, background answering (one message at a time per number), delivery and retry, staff actions, the window |

| Endpoint | Access | Notes |
| --- | --- | --- |
| `POST /api/whatsapp/webhook` | Public, Twilio signature | Incoming message → empty TwiML at once; the answer follows by REST |
| `POST /api/whatsapp/webhook/status` | Public, Twilio signature | Delivery status for a message we sent |
| `GET /api/whatsapp/status` | `ai:write` | Configured, sandbox, number, webhook URLs. Never the token |
| `GET /api/whatsapp/conversations`, `/:id` | `customers:read` | WhatsApp conversations with the window, the CRM name (`contactName`), the last message and `needsReply`; the detail adds messages and the delivery log |
| `POST /api/whatsapp/conversations/:id/reply` | `customers:write` | `{ message }`: staff free text, inside the window only (409 after); takes the conversation over |
| `POST /api/whatsapp/conversations/:id/template` | `customers:write` | `{ contentSid, variables? }`: an approved template, any time |
| `POST /api/whatsapp/conversations/:id/handover`, `/resume` | `customers:write` | Staff take over; give back to the agent |

**Rules**

- Unsigned or wrongly signed webhooks get 403, as does every webhook while WhatsApp is not set up. A message SID is
  logged once, in one step, so Twilio's retries are not answered twice.
- A customer's message continues their active conversation, or starts one when there is none (conversations stay
  open 24 hours after the customer's last message, the WhatsApp customer-service window). The agent is routed among
  those the WhatsApp channel may use: Sales Assistant and Customer Engagement (by permissions `customers:read`,
  `leads:read`, `bookings:read`). It is told it is writing to a customer on WhatsApp, and is given record IDs only.
- **Customer lookups** (`ai/tools/customer-lookups.ts`), the only tools on WhatsApp (never the staff lookups or actions):
  `car_catalogue` (models, variants, body type, fuel, gearbox, colours, engine, mileage, seats, indicative ex-showroom
  price, in stock yes/no; no counts or costs) and `my_records` (the writer's name, open enquiry, upcoming test drives,
  bookings with status, expected delivery, paid and balance, and registration stage and number). `my_records` has no
  input: the orchestrator binds it to the conversation's number, so no message can reach another person's records.
  Discounts, exchange, finance and on-road prices go to staff as a follow-up.
- An Indian number that is neither a customer's nor on an open lead becomes a **lead** first (`whatsapp.leads.ts`, through
  `LeadsService`): source `whatsapp`, given to the active sales executive with the fewest open leads (ties by name;
  unassigned when there is none), the WhatsApp profile name or the placeholder "WhatsApp enquiry" and the
  last four digits (staff edit it on the lead), the first message in the notes, and a WhatsApp follow-up due today for
  the same executive. A
  failure is logged and the message is still answered. Existing customers get no automatic lead.
- **Founder's notes** (`ai/knowledge/`): `FounderKnowledge.briefFor` gives the agent on a customer channel (answers and
  follow-ups) the `core` notes plus the `advice`/`example` notes that best match the customer's last three messages
  (cosine of OpenAI embeddings, at most 5, score 0.25 or more; `founder-notes.calculations.ts`). Embeddings are kept in the
  runtime collection `founder-note-vectors` and remade when a note's text changes. Providers without `embed` (Claude) or
  any failure: notes in order up to 8,000 characters, or none; the reply always goes ahead. The reply stores `notesUsed`.
  Routes `/ai/founder-notes`: GET, POST, PATCH `:id`, POST `search` (`ai:write`); DELETE `:id` (`ai:write` and `users:delete`). `CHANNEL_WELCOME` is put above the first answer a number
  ever gets, and again when it writes after 24 hours of silence (no conversation active in the last day); it is fixed text, not the model's.
- **Quotations sent by staff:** `GET /whatsapp/quotations/:id` (message and any reason it is blocked) and `POST …/send`
  (`bookings:write` and `customers:write`): fixed wording from the saved figures, no AI; a draft becomes sent. The Sales form
  and the assistant send without asking; `draft_quotation` is the one action in `AUTOMATIC_ACTIONS`, made without Confirm.
- **Automatic quotations:** `send_quotation` (`customer-lookups.ts`) is the only thing the agent may save for a customer without
  staff: for the writer's own number, at the catalogue price (the model gives a car and colour, never an amount), valid 15
  days, status sent. The same one asked for again that day is reused.
- **Automatic follow-ups:** every 10 minutes from 09:00 to 20:00 India time, pending WhatsApp follow-ups due today or earlier are
  written by the agent and sent if the 24-hour window is open, staff have not taken over and the chat has been quiet for 3
  hours. The follow-up is completed and the next planned in 3 days. Ones that need a person are left to staff.
- **Sent by staff through the assistant:** `send_whatsapp` (`customers:write`), confirmed on a card; the agent keeps answering
  afterwards. The AI module reaches the channel through `CustomerMessenger`, which WhatsApp connects to at start-up.
- **Follow-ups from messages:** after answering (also during a handover), `FollowUpReader` makes one extra small-model call on
  the last 12 messages. Its JSON is checked (bad or past dates become today) and saved through `FollowUpsService`. One
  `fromWhatsApp` follow-up per contact is updated while pending. A failure is logged and never affects the reply.
- The number links the single CRM customer with that mobile, else the single open lead (or the only lead).
- No text (media only, location): a fixed notice, no agent. Text with attachments: the text is answered.
- Handover: "talk to a person", "call me" and the like, or an agent failure, stop the agent and send a notice once.
  Later messages are stored without a reply until staff hand the conversation back.
- Sending: split into 1,600-character parts; a busy or unreachable Twilio is retried once; failures are logged and
  stored with Twilio's error code, and delivery callbacks only move a status forward (read is not undone by a late
  delivered).
- Numbers in logs are masked (`+91******1001`); the token is never logged or returned.
- **Needs reply:** handed over, still open, and the customer wrote after the last staff or agent reply (automatic
  notices do not count).

**Screens (CRM → WhatsApp):** `/crm/whatsapp` lists chats (Needs reply, Open, All; refreshed every 15 s) with the
CRM name or number, last message and status. `/crm/whatsapp/:id` shows the thread (refreshed every 10 s), links the
lead or customer, Take over / Hand back to AI, and a reply box inside the 24-hour window (`customers:write`). Templates
are not offered on screen yet.

**Trying it locally:** `npm run whatsapp:tunnel` (`scripts/whatsapp-tunnel.mjs`) opens a temporary public address with
`cloudflared` and lets only the two webhook addresses through. The address changes each time: set it in
`TWILIO_WEBHOOK_URL` and in the Twilio sandbox settings.

**Assumptions:** the WhatsApp number is taken as the customer's identity (WhatsApp verifies it); there is no further check.

## Payment reminders and stock to bookings (18 December 2026)

- **Remind** (web only, no API): on a booking's Account card (`payments:write` or `bookings:write`) and an invoice's
  actions (`payments:write`) when the record is active, owes money and has a phone. A popup shows a prepared message
  (`lib/finance/reminders.ts`: balance, booking or invoice, expected delivery) with Open in WhatsApp (a wa.me link) and
  Copy. Staff send it from their own WhatsApp, so WhatsApp's rules on businesses writing first do not apply. Nothing is
  logged.
- **Waiting for this car** (`components/inventory/WaitingBookings.tsx`): on an available, unreserved car
  (`bookings:read`), the confirmed bookings for the same model, variant and colour, oldest booking first. Allocate
  (`vehicles:write` and `bookings:read`, the same as the booking page) calls `POST /api/sales/bookings/:id/allocate`,
  so all of Sales' allocation rules still apply.

## Workflow integration (Phase 5)

The modules work as one ERP: each entity has **one owner and one record**, and other modules change it only through
the owner's actions. The four workflows (customer to sale, vehicle management, financial management, employee
management), the ownership table, the cross-module rules and the Dashboard's figure sources are in
[workflows.md](workflows.md). Consistency is checked by `apps/api/test/integrity.ts` and the workflows by
`test/workflows.e2e.spec.ts`.

## Request flow (signed-in request)

1. A component calls, for example, `usersApi.list()` → `apiGet('/admin/users')` in `lib/api/client.ts`, which adds
   `Authorization: Bearer …`.
2. `AuthGuard` verifies the token and loads the user. `PermissionsGuard` checks `users:read`.
3. `UsersController.findAll()` calls `UsersService`, which reads `UsersRepository` (JSON file through
   `JsonFileStore`) and removes password hashes.
4. The controller returns `list(users)` → `{ data, meta }`.
5. On failure, the filter returns an `ApiErrorResponse` and the client throws an `ApiError`. A 401 ends the session.

## Adding a business module (Phase 4 onwards)

1. **Types**: add or extend models in `packages/shared-types/src/<module>.ts` and export them from `index.ts`.
   Run `npm run build:types`.
2. **Data**: add `mock-data/<entities>.json` (array of records with `id`, `createdAt`, `updatedAt`).
3. **API**: in `apps/api/src/modules/<module>/` add, per entity:
   - a repository extending `JsonRepository`;
   - a schema;
   - a service extending `CrudService` (add business rules here);
   - a controller with `@RequirePermissions` on every route.

   Register them in the module, and import the module in `AppModule`.
4. **Permissions**: add new `PermissionResource` values in `shared-types/src/auth.ts` and grant them in
   `mock-data/roles.json`.
5. **Web**: add endpoint functions in `apps/web/src/lib/api/<module>.ts` and build the page from `useApiQuery`,
   `AsyncContent`, `DataTable` and `useForm`. Use `can()` to hide actions.
6. **Tests**: add cases to `apps/api/test/`.

## Testing

`npm test` compiles the API and its tests to `apps/api/dist-test/` and runs them with `node --test`:

| File | Covers |
| --- | --- |
| `validation.spec.ts` | Schema validation: required fields, unknown fields, formats, update mode |
| `json-repository.spec.ts` | Seeding, CRUD, id generation, persistence, concurrent writes |
| `auth-unit.spec.ts` | Password hashing; token signing, tampering, expiry and revocation |
| `inventory.spec.ts` | Inventory rules: stock states, availability, ageing buckets, stock by variant, low stock |
| `dashboard.spec.ts` | Dashboard rules with fixed data and a fixed "today": completed sales, revenue, stock, demand, tasks, date ranges |
| `api.e2e.spec.ts` | The real app on a random port: login/logout, role access matrix, CRUD, validation and error responses, user administration, dashboard figures on the seed data, CRM rules (contact rule, duplicate-free conversion, follow-up and test-drive lifecycles, lost-lead cancellation, customer duplicates and deletion), security headers |
| `sales.spec.ts` | Sales rules: totals, quotation statuses, balances, booking references, delivery readiness, availability, leads closed by a booking |
| `integrity.spec.ts` | Cross-module consistency of the seed (`integrity.ts`: references, booking ↔ vehicle ↔ invoice ↔ payment, users ↔ employees, attendance). The same check runs at the end of every end-to-end file |
| `route-permissions.spec.ts` | Every route (read from the Nest metadata, `routes.ts`) needs a permission unless listed as public or signed-in-only; changes need write/delete/approve; deletes and approvals are Administrator-only |
| `concurrency.e2e.spec.ts` | Simultaneous requests: one vehicle allocated twice, two invoices for one booking, payments over the balance |
| `robustness.e2e.spec.ts` | Malformed bodies, queries and ids on every route: always a 4xx, never a 500, and the data stays consistent |
| `workflows.e2e.spec.ts` | The four Phase 5 workflows across modules on a fresh copy of the data, with Dashboard/module figures compared after each step: sale from lead to delivery, cancellation release, duplicate allocation, invoice and payments, revenue counted once, test drive blocking hand-over, employee accounts, roles and inactive staff |
| `employees.spec.ts` | Employees rules: attendance counts and summary, attendance dates, team summary, the active-employee check |
| `finance.spec.ts` | Finance rules: invoice amounts and tax split, GST rate lookup, received and payment status, summary |

End-to-end tests use a temporary data folder, so they never change `mock-data/`.

### Browser tests

`npm run test:ui` runs Playwright (`playwright.config.ts`, tests in `e2e/`) in the installed Microsoft Edge, so no
browser download is needed. It starts:

- the API on port 4100 with a fresh copy of the seed data in `e2e/.runtime/` (`e2e/start-api.mjs`);
- the web app on port 3100, built into `apps/web/.next-e2e` (`NEXT_DIST_DIR`), so the normal build is untouched.

| File | Covers |
| --- | --- |
| `01-auth.spec.ts` | Sign-in and validation, sessions, role-based navigation and access, switching user, user administration, "API down" screens |
| `02-dashboard.spec.ts` | Figures for this month, last month and custom ranges, empty states, tasks, stock indicators, role views, layouts, loading and error states |
| `03-crm.spec.ts` | Leads, conversion, customers, follow-ups, test drives, roles, layouts and errors |
| `04-sales.spec.ts` | Quotation to delivery, payments and adjustments, lists, deliveries, cancellation, CRM profile, roles, layouts and errors |
| `05-inventory.spec.ts` | Catalogue, adding an incoming vehicle, receiving queue, arrival and inspection, allocation through Sales, stock filters, deleting, roles, not-found and error states, layouts |
| `06-finance.spec.ts` | Invoices, payments, expenses, GST rates, roles, layouts and errors |
| `07-employees.spec.ts` | Directory filters, adding an employee, giving access and changing role, the attendance register, making inactive (access removed), departments, Dashboard team card, roles, error state, layouts |
| `08-workflows.spec.ts` | One booking followed across Sales, Finance, Inventory and CRM (same balance, links between pages), Dashboard follow-ups, cross-module role limits |
| `09-smoke.spec.ts` | Every page for every role: works or shows "Access restricted", with no page or console errors, failed API calls or load errors; missing records show "not found" |

Each file is one story whose tests run in order on one page (`sharedPage()` in `e2e/support.ts`); a failing step
stops its file and attaches a screenshot. Files run in name order against the same data, and each also passes on
its own. Figures in the tests come from the seed data and the demo's "today" (8 December 2026).

