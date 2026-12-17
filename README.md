# Automobile Dealership ERP (sample)

A simple, functional sample ERP for a single-location, manufacturer-authorised **new car dealership in India**.

Built as a **modular monolith** in an **npm-workspaces monorepo**:

| Part | Path | Stack | Default URL |
| --- | --- | --- | --- |
| Web app | `apps/web` | Next.js 16 (App Router), React 19, TypeScript | http://localhost:3000 |
| API | `apps/api` | NestJS 12, TypeScript | http://localhost:4000/api |
| Shared types | `packages/shared-types` | TypeScript (types only) | — |

Current status: **MVP complete (Phases 1 to 5, 6A and 6B).** The foundation, the application shell, the core
infrastructure (mock data layer, shared models, API conventions, sign-in with role-based access, validation), the six
business modules, workflow integration across them, a testing and bug-fixing pass, and a final UI, technical and
documentation review. Data is kept in JSON files and sign-in is demonstration-grade: see
[what is not built](docs/requirements.md#not-built-out-of-scope-or-incomplete).

Business modules:

- Module 1, the **Dashboard**, shows live figures from the API:
  - revenue, stock, sales and active leads;
  - recent sales and bookings;
  - pending tasks;
  - low-stock and high-demand indicators;
  - date-range filtering.
- Module 2, **CRM**:
  - leads with search and filters;
  - customers with profiles;
  - follow-ups and test drives;
  - lead-to-customer conversion without duplicates.
- Module 3, **Sales**:
  - quotations with an on-road price breakdown;
  - bookings from accepted quotations, with vehicle availability and allocation;
  - the booking amount and later payments, with the outstanding balance;
  - delivery readiness and handover, which completes the sale.
- Module 4, **Inventory**:
  - a vehicle catalogue (models, variants, specifications, colours, indicative prices);
  - vehicle records by VIN, receiving and arrival inspection;
  - stock monitoring (availability, reservations, incoming, ageing, low stock); allocation stays in Sales.
- Module 5, **Finance**: invoices from bookings, payments against invoices, outstanding balances, expenses and a
  per-model GST rate table.
- Module 6, **Employees**: staff directory, departments, application access and roles, daily attendance.

The app works on phones (from 375 px), tablets and desktops.

## Documentation

| Document | Contents |
| --- | --- |
| [docs/requirements.md](docs/requirements.md) | What the MVP does, roles, non-functional requirements, what is not built |
| [docs/architecture.md](docs/architecture.md) | Structure, API conventions, security, each module's data, endpoints and rules |
| [docs/data-model.md](docs/data-model.md) | Collections, fields, relationships, statuses, derived values |
| [docs/workflows.md](docs/workflows.md) | The four business workflows across modules and the rules that join them |
| [docs/coding-guidelines.md](docs/coding-guidelines.md) | How to write API, web, data and test code here |
| [docs/development-status.md](docs/development-status.md) | Progress by phase, test results, known issues |
| [docs/deployment.md](docs/deployment.md) | Hosting on Railway: variables, volume, resetting the data |
| [mock-data/README.md](mock-data/README.md) | Seed files and their consistency rules |
| [CLAUDE.md](CLAUDE.md) | Standing instructions for AI-assisted work |

## Prerequisites

- **Node.js 20.9 or later** (developed on Node 24; see `.nvmrc`)
- **npm 10 or later** (ships with Node)

## Setup

```bash
# from the repository root
npm install
```

Optional: copy the example environment files. Every value has a sensible default, so this step is
only needed if you want to change ports or URLs.

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

| Variable | File | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | `apps/api/.env` | `4000` | API port |
| `CORS_ORIGIN` | `apps/api/.env` | `http://localhost:3000` | Comma-separated origins allowed to call the API |
| `NODE_ENV` | `apps/api/.env` | `development` | Environment name reported by the health check |
| `MOCK_DATA_DIR` | `apps/api/.env` | `../../mock-data` | Folder with the seed JSON files |
| `MOCK_DATA_RUNTIME_DIR` | `apps/api/.env` | `../../mock-data/.runtime` | Working copy the API reads and writes |
| `AUTH_TOKEN_SECRET` | `apps/api/.env` | development-only value | Signs login tokens. **Required** when `NODE_ENV=production` |
| `AUTH_TOKEN_TTL_HOURS` | `apps/api/.env` | `8` | How long a sign-in lasts |
| `AUTH_DEMO_LOGIN` | `apps/api/.env` | `true` (except production) | One-click sign-in as a sample user |
| `NEXT_PUBLIC_API_BASE_URL` | `apps/web/.env.local` | `http://localhost:4000/api` | API base URL used by the browser |

If you change the web port, update `CORS_ORIGIN`. If you change the API port, update `NEXT_PUBLIC_API_BASE_URL`.

## Running

```bash
npm run dev
```

This builds the shared types, then starts the API and web app together (output is prefixed `[api]` / `[web]`).
Open http://localhost:3000. You are taken to the **sign-in page**. Click one of the sample users, or sign in with
an email below and the password `Demo@123`. You then land on the dashboard. If the web app cannot reach
the API, each page says so and offers **Try again**.

### Sample users

| Email | Role | Can open |
| --- | --- | --- |
| admin@demomotors.in | Administrator | Everything, including **Users & roles**; only role that can delete or adjust a booking's payable amount |
| priya.sharma@demomotors.in | Sales Executive | Dashboard, CRM, Sales (quotations, bookings, delivery), Inventory (view) |
| amit.patil@demomotors.in | Inventory Manager | Dashboard, Inventory, Sales (view; allocates vehicles to bookings) |
| sneha.iyer@demomotors.in | Accounts Executive | Dashboard, Finance, Sales (view; records payments against bookings) |
| vikram.joshi@demomotors.in | Sales Executive | Deactivated, so sign-in is refused |

Only the Administrator opens **Employees**.

To switch users, open the user menu at the top right and pick another sample user, or choose **Sign out**.

| Command (run from root) | What it does |
| --- | --- |
| `npm run dev` | Run API and web together in watch mode |
| `npm run dev:api` | Run only the API |
| `npm run dev:web` | Run only the web app |
| `npm run build` | Production build of shared types, API and web |
| `npm start` | Run the production builds (run `npm run build` first) |
| `npm run share` | Share the app on a temporary public link (needs `cloudflared`: `winget install Cloudflare.cloudflared`). Runs its own copy on ports 4200 and 3200 with fresh seed data; Ctrl+C stops it. Anyone with the link can sign in, so keep to sample data. |
| `npm run typecheck` | Type-check every workspace and the browser tests |
| `npm test` | Run the API unit and end-to-end tests |
| `npm run test:ui` | Run the browser tests (Playwright, in Microsoft Edge). Starts its own API and web app on ports 4100 and 3100 with fresh seed data; add a file to run one module, e.g. `npm run test:ui -- e2e/04-sales.spec.ts`. The report is in `playwright-report/`. |
| `npm run data:reset` | Discard data changes and start again from the seed files (restart the API afterwards) |
| `npm run build:types` | Rebuild `@erp/shared-types` (needed after editing shared types) |

Check the API directly:

```bash
curl http://localhost:4000/api/health
# {"status":"ok","service":"automobile-erp-api","version":"0.1.0","environment":"development","uptimeSeconds":12,"timestamp":"..."}

# Every other endpoint needs a token from /auth/login
curl -X POST http://localhost:4000/api/auth/login -H "Content-Type: application/json" \
  -d '{"email":"admin@demomotors.in","password":"Demo@123"}'
# {"data":{"token":"eyJ…","expiresAt":"…","user":{…}}}

curl http://localhost:4000/api/crm/customers -H "Authorization: Bearer <token>"
# {"data":[…],"meta":{"total":6}}
```

The endpoints, response format and error format are listed in [docs/architecture.md](docs/architecture.md#api-conventions).

## Project structure

```text
automobile-erp/
├── apps/
│   ├── web/                 # Next.js frontend
│   └── api/                 # NestJS backend
├── packages/
│   └── shared-types/        # Types shared by web and api
├── mock-data/               # Seed JSON data; the API's working copy goes in mock-data/.runtime/
├── e2e/                     # Browser tests (Playwright)
├── docs/                    # Requirements, architecture, data model, workflows, guidelines, status
├── package.json             # Workspaces and root scripts
└── tsconfig.base.json       # Shared compiler settings
```

Details: [docs/architecture.md](docs/architecture.md).

## Conventions

Full guidelines: [docs/coding-guidelines.md](docs/coding-guidelines.md). In short:

- TypeScript `strict` everywhere; avoid `any`.
- Types used by both apps live in `packages/shared-types`. After changing them, run `npm run build:types`
  (or restart `npm run dev`).
- Only the API reads data, through repository classes. UI components contain no business logic.
- The web app calls the API only through `apps/web/src/lib/api/` (one shared client).
- Successful responses are `{ data }` or `{ data, meta }`. Errors always use the `ApiErrorResponse` shape from
  shared types.
- Every API route needs a signed-in user, unless it is marked `@Public()`. Routes declare
  `@RequirePermissions(...)`.
- Each business area is its own Nest module (`apps/api/src/modules/<name>`) and its own route in
  `apps/web/src/app/<name>`.
- Styling uses CSS Modules and the design tokens in `apps/web/src/app/globals.css`; there is no UI library.
- Amounts are in whole rupees and are formatted in lakh/crore (`formatInr`).
- No new npm packages without agreement; the only one added since Phase 1 is Playwright (browser tests).

## Troubleshooting

- **"API offline" in the header**: make sure the API is running on the port in `NEXT_PUBLIC_API_BASE_URL`,
  and that `CORS_ORIGIN` includes the address the web app runs on.
- **Port already in use**: change `PORT` (API) or the `--port` flag in `apps/web/package.json` (web), then update
  the matching URL as described above.
- **`Cannot find module '@erp/shared-types'`**: run `npm run build:types`.
- **"Cannot connect to the ERP server"** after signing in: the API is not reachable. Start it, then click
  **Try again**.
- **Sent back to the sign-in page with "Your session has ended"**: your token expired, you were signed out
  elsewhere, or your account was deactivated. Sign in again.
- **Data looks wrong after experimenting**: run `npm run data:reset` and restart the API.
- **Dashboard or CRM sections say "Could not load" with a 404**: the API is running older code. Restart `npm run dev`.
- **CRM shows no follow-ups or test drives, or old lead statuses**: your data copy predates the CRM module. Run
  `npm run data:reset` and restart the API.
- **Dashboard sales lists are empty**: the sample sales run from September to 8 December 2026. Pick a period that
  covers them, such as **This financial year** or a custom range. Overdue task badges are worked out against
  today's date.
