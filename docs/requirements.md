# Requirements

_Last updated: 8 December 2026 (Phase 6B). Describes what the MVP implements; the detailed rules are in
[architecture.md](architecture.md)._

## Purpose

A simple, working ERP for a **single-location, manufacturer-authorised new car dealership in India**. It covers the
day-to-day path from enquiry to delivery, the vehicle stock, the money and the staff. It is a sample: data lives in
JSON files and sign-in is demonstration-grade.

## Users and roles

| Role | Uses |
| --- | --- |
| Administrator | Everything, including users and roles, employees, deletions, booking adjustments and GST rates |
| Sales Executive | CRM, quotations, bookings, delivery, registration; views stock |
| Inventory Manager | Catalogue, vehicles, receiving and inspection; allocates vehicles to bookings |
| Accounts Executive | Invoices, payments, expenses; views bookings and customers |

Every screen hides what the role cannot do, and the API enforces the same permissions on every request.

## Functional scope (implemented)

### Dashboard

- Revenue (excluding GST), completed sales, collected and outstanding amounts, stock, active leads with follow-ups
  due and overdue, team today.
- Recent sales and bookings, pending tasks per role, low-stock and high-demand indicators.
- Date range: this month, last month, last 90 days, this financial year or custom.

### CRM

- Leads with search and filters; status New, Contacted, Interested, Confirmed (stored as `converted`), Lost; converted leads leave the leads list.
- Follow-ups (due, overdue, completed with outcome) and test drives (on vehicles in stock, with feedback and rating).
- Lead-to-customer conversion without duplicates (the phone number identifies a customer).
- Customer profiles with enquiries, activity, quotations and bookings.

### Sales

- Quotations with an on-road price breakdown and validity; draft, sent, accepted, rejected, expired.
- Bookings from accepted quotations with a booking advance, availability check and vehicle allocation.
- Payments against the booking, outstanding balance, administrator adjustments.
- Delivery checklist (PDI, documents, accessories, payment) and hand-over, which completes the sale.
- Cancellation with a reason, releasing the vehicle.
- Vehicle registration (RTO): checklist, insurance, fees, VAHAN application number, RTO remarks and objections,
  approval or rejection, registration number, RC. Ready for an authorised VAHAN integration; none built.

### Inventory

- Vehicle catalogue (models, variants, specification, colours, indicative price).
- Vehicle records by VIN and engine number; incoming, receiving and arrival inspection.
- Procurement: purchase planning, purchase orders, manufacturer allocation (VINs), dispatch into incoming stock.
- Stock monitoring: available, reserved, incoming, ageing, low stock, stock value at cost.

### Finance

- Invoices raised from allocated or delivered bookings; GST and cess split with a per-model rate table.
- Payments against invoices; outstanding balances and payment status.
- Expenses by category; a summary for a date range.

### Employees

- Staff directory, departments, active and inactive status.
- Application access: an account with a role per employee; deactivating an employee ends access at once.
- Daily attendance register and summaries.

### Users and roles (administration)

- Create, enable or disable and delete accounts; view role permissions.

## Non-functional requirements (implemented)

| Area | What the MVP does |
| --- | --- |
| Responsive UI | Works from 375 px (phone) to desktop; on phones a bottom bar of sections, summary cards, lists in place of tables, filters in a sheet and a floating main action |
| States | Every screen has loading, empty, error and validation states |
| Validation | The API checks every request (400 with one message per field; 409 for duplicates); forms check first for quick feedback |
| Security | Signed tokens, scrypt passwords, permission checks on every route, CORS limited to the web app, basic security headers, no stack traces in responses |
| Consistency | One owner per record; changes run one at a time; cross-module integrity checked by tests |
| Language and formats | British English; amounts in whole rupees (lakh/crore for headline figures); India time for "today" |
| Tests | API unit and end-to-end tests (193), browser tests (109) |

## Not built (out of scope or incomplete)

| Item | Status |
| --- | --- |
| Database (PostgreSQL) | Not started. JSON files behind repositories; only the repositories would change |
| Production-grade authentication | Not built: tokens in `localStorage`, no login rate limit, no password reset, logout list in memory |
| Deployment, CI, git hosting | Not set up; the folder is not a git repository |
| Linting and formatting (ESLint, Prettier) | Not set up |
| Printing and sharing | Quotations and invoices cannot be printed, emailed or sent by WhatsApp |
| Refunds and credit notes | Not recorded; payments stay on a cancelled booking |
| Accounting | No ledgers, GST returns, e-invoicing or bank reconciliation |
| GST rates | Illustrative and unverified |
| Integrations | No payment gateway, RTO, insurance or manufacturer systems (procurement and registration are entered by hand; VAHAN is not connected) |
| HR beyond attendance | No payroll, leave balances, shifts, recruitment or appraisals |
| Notifications | Booking allocation only (bell); other due work appears as Dashboard tasks |
| Pagination | Lists are not paginated (fine for demo volumes) |
| Service, spare parts, used cars, multi-branch | Out of scope |
