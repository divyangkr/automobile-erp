# Project instructions

Sample ERP for a single-location, manufacturer-authorised new car dealership in India. npm-workspaces monorepo:
`apps/api` (NestJS), `apps/web` (Next.js App Router; read `apps/web/AGENTS.md` before Next.js work),
`packages/shared-types`. Data is JSON files in `mock-data/` behind repository classes (no database yet).

## How work is delivered

- Work arrives one spec at a time (Phase 4 = one business module per spec). Build only that spec, then **stop**. Do
  not start the next module or "improve" other modules beyond what the spec needs.
- Done: Phases 1–6, the MVP (Phase 4 modules: Dashboard, CRM, Sales, Inventory, Finance, Employees; Phase 5:
  workflow integration; 6A: testing and bug fixing; 6B: UI refinement, technical review, documentation). Further
  work only when a spec arrives.
- **No new npm packages or technologies without explaining why and getting agreement first.**
- Do not introduce PostgreSQL, payment gateways, RTO or insurance integrations, full accounting, or extra
  abstractions unless a spec asks for them.
- Specs may name docs in capitals (`REQUIREMENTS.md`, `DATA_MODEL.md`, `WORKFLOWS.md`, `CODING_GUIDELINES.md`,
  `DEVELOPMENT_STATUS.md`, `ARCHITECTURE.md`). The real files are lower-case in `docs/`: `requirements.md`,
  `data-model.md`, `workflows.md`, `coding-guidelines.md`, `development-status.md`, `architecture.md`.

## Every module must have

- **API:** NestJS module in `apps/api/src/modules/<module>/` on `JsonRepository`; request schemas with the in-house
  `validate()`; business rules in the service or a pure `<module>.calculations.ts`; RBAC with `@RequirePermissions`;
  responses through `ok()`/`list()`; errors as `ValidationException.forField` (400 on a field) or
  `FieldConflictException` (409 on a field). Reuse other modules' repositories and ids; never copy records between
  modules.
- **Web:** pages in `apps/web/src/app/<module>/` with a `SubNav`; components in `components/<module>/`; layout
  classes from `components/ui/Records.module.css`; data through `lib/api/<module>.ts` and `useApiQuery`; forms
  through `useForm`; tables in `TableCard` with filters in `FilterBar`; a `phone` row on every `DataTable`. Every screen has loading, empty,
  error and validation states, hides actions the role cannot use, and works at 375 px wide. Keep subtitles and
  hints to a few words. Details: `docs/coding-guidelines.md`.
- **Shared types** in `packages/shared-types/src/` (run `npm run build:types` after changing them).
- **Seed data** consistent across files (see `mock-data/README.md`); "today" in the demo is 8 December 2026.

## Checks before reporting

1. `npm run typecheck`, `npm test` (API unit + end-to-end), `npm run build`.
2. `npm run test:ui` (Playwright, `e2e/`): add or update the spec file for the module being built. Run the whole
   suite when shared code changed (shared types, `components/ui`, `lib/`, dashboard, cross-module rules);
   otherwise running the new module's file is enough: `npm run test:ui -- e2e/<file>`.
3. Cross-module rules: keep `apps/api/test/integrity.ts` and `workflows.e2e.spec.ts` passing, and extend them when a
   rule spans modules (see `docs/workflows.md`). New routes must pass
   `route-permissions.spec.ts` (a permission, or listed there as public or signed-in-only); new pages go in the
   `e2e/09-smoke.spec.ts` page list.
4. When a change alters figures another module shows (e.g. Dashboard), update that module's tests and say why.

## Final report (keep it short)

What it does; files changed; API endpoints; integrations; test and build results; known issues; assumptions; and
remind the user to restart and run `npm run data:reset` when seed data changed. Update `docs/development-status.md`
(a short section per module) and `docs/architecture.md` (data, endpoints, rules, assumptions); also
`docs/data-model.md`, `docs/workflows.md` or `docs/requirements.md` when the change touches them.

## Decisions made during the build (2026-12-08; all implemented)

- **Inventory:** users add vehicles and mark them received (in transit → in stock). `allotted` and `sold` change
  **only** through Sales actions (allocate, cancel, deliver), never by editing a vehicle's status directly.
- **Finance:** a vehicle invoice is **created from a booking** (allocated or completed) by Accounts; amounts come
  from the booking's agreed price; one active invoice per booking.
- **GST:** a **per-model rate table** (GST % + cess %, `gst-rates.json`) replaced the demo flat 28%; it is used by
  Sales revenue, the Dashboard and Finance invoices.

## Conventions

- Amounts are whole rupees; dates `YYYY-MM-DD`; "today" and month boundaries use India time in the API.
- Write UI text and docs in plain British-style English ("colour"); format money with `formatInr` (headline) or
  exact rupees (prices, balances); counts in text with `plural()`.
- Commit or push only when asked (the folder is not yet a git repository).
