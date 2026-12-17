# Workflows

_Last updated: 8 December 2026 (Phase 6B)_

The six modules work as one ERP along four business workflows. They are tested end to end in
`apps/api/test/workflows.e2e.spec.ts` (API) and `e2e/08-workflows.spec.ts` (browser), and cross-module consistency
is checked by `apps/api/test/integrity.ts` on the seed and after every end-to-end run.

## Who owns what

Each entity has **one owner and one record**. Other modules refer to it by id and change it only through the owner's
actions.

| Entity | Owner | Changed by other modules only through |
| --- | --- | --- |
| Customer, lead, follow-up, test drive | CRM | Sales: a booking closes the customer's open enquiry for that model |
| Variant, vehicle | Inventory | Sales: allocate (→ `allotted`), cancel or change vehicle (→ `in_stock`), deliver (→ `sold`) |
| Quotation, booking, payment | Sales | Finance: payments against invoices are Sales payment records with `invoiceId` |
| Invoice, expense, GST rate | Finance | None (Sales reads the invoice to lock the booking price) |
| Employee, department, attendance | Employees | Users: accounts link by `employeeId`; making an employee inactive disables the account |
| User, role | Users (admin) | None |

## A. Customer to sale

| Step | Module | Who | What happens |
| --- | --- | --- | --- |
| 1. Enquiry | CRM | Sales Executive | A lead is recorded (phone or email needed). A phone matching a customer links them straight away. |
| 2. Follow-ups and test drives | CRM | Sales Executive | Tasks are follow-ups (contact) or to-dos (e.g. send a brochure). Completing a follow-up moves New → Contacted (a to-do does not); booking a test drive or sending a quotation moves to Interested (never picked by hand); cancelling that test drive moves it back to Contacted or New unless another test drive or a quotation still counts. Test drives use vehicles in stock. |
| 3. Convert | CRM | Sales Executive | The lead becomes a customer; an existing customer with the same phone is reused, never duplicated. History is kept. A confirmed lead with no booking (or only a cancelled one) can still be marked lost; the customer stays. |
| 4. Quotation | Sales | Sales Executive | Price breakdown from the catalogue; draft → sent → accepted. |
| 5. Booking | Sales | Sales Executive | An accepted quotation is converted once, with a booking advance (a payment). The customer's open enquiry for that model becomes Converted. Needs a vehicle available, on its way or awaiting inspection. |
| 6. Allocation | Sales (Inventory stock) | Inventory Manager | A matching available vehicle is reserved (`allotted`). |
| 7. Invoice | Finance | Accounts | Raised from the booking's agreed price; one active invoice per booking. Locks the booking's price, vehicle and cancellation. |
| 8. Payments | Finance or Sales | Accounts | Recorded against the invoice (or booking); never more than the balance. |
| 8a. Registration | Sales (Registrations) | Sales Executive | Starts by itself when the booking is invoiced (or earlier by hand), with the customer's papers already ticked on the booking: document checklist, insurance, fees, VAHAN application number (approved and numbered on submission while VAHAN is not connected), RTO remarks, registration number, RC; a ready-to-send customer message at the number and the RC. Entered by hand; no VAHAN connection. |
| 9. Delivery | Sales | Sales Executive | Needs: vehicle allocated and in the yard, paid in full, PDI, documents, accessories (if sold), no scheduled test drive on the car. The booking becomes Completed and the vehicle `sold`. |

**Guarantees:** no duplicate customers; a booking is not a sale; only delivery completes a sale, and it is counted
once.

**Deal page.** Sales works the whole sale from the lead page: one "Next step" (follow-up, test drive, quotation, booking,
then the booking's allocation, invoice, payment, preparation and handover), each opened as a popup there. A booking
belongs to the confirmed lead of the same customer and model enquired on or before it (`leadOfBooking`). The CRM
Pipeline board shows every deal by stage. A lead can be quoted before it is a customer (the quotation carries `leadId`);
booking that quotation makes the customer (same phone reused) and confirms the lead. An "Actions" menu on the page
holds follow-up, test drive, quotation, convert, mark lost and delete.

## B. Vehicle management

`Purchase planning (suggested quantities) → purchase order (draft → placed) → manufacturer allocation (VINs) →
dispatch (creates the vehicle, in transit)` → then as below.

`Add (in transit) → receive (awaiting inspection) → inspect: passed (available) or failed (needs notes; re-inspect)
→ allocated (reserved, Sales) → delivered (sold, Sales)`. Cancelling a booking or changing its vehicle returns the
vehicle to available.

**Guarantees:** a vehicle is on at most one active or completed booking (409); `allotted` and `sold` change only
through Sales actions, never by editing the vehicle.
A VIN or engine number is used once across vehicles and purchase orders; Sales cannot change procurement.

## C. Financial management

`Booking price → invoice (amounts from the booking, split with the model's GST rate) → payments linked to the invoice
→ balances derived → revenue at delivery`.

**Guarantees:** balances are worked out from payments, never stored. Invoicing and payments are not revenue; revenue
(excluding GST) is counted once, at delivery, and equals the invoice's taxable value.

## D. Employee management

`Employee → user account with a role → assignments (leads, follow-ups, test drives, quotations, bookings, hand-over)`.

**Guarantees:** every account has a role; only active employees sign in or get new work; making an employee inactive
ends their access at once; existing assignments stay.

## Cross-module rules

| Rule | Where |
| --- | --- |
| A booking closes the customer's active leads for that model (or with no model) made on or before the booking date. | `leadsWonByBooking`, `QuotationsService.convert` |
| A vehicle with a scheduled test drive cannot be handed over (409, naming the test drive). | `BookingsService.deliver` |
| Cancelled bookings release their vehicle, take no payments or invoices, and are never sales. A delivered booking, and its invoice, cannot be cancelled. | Sales, Finance |
| A registration takes the customer and vehicle of its booking (ids only); one per booking, started on invoicing; it follows a change of car until it is with the RTO, and goes if the booking is cancelled while preparing. Application and registration numbers are unique. | `InvoicesService`, `BookingsService`, `RegistrationsService`, `integrity.ts` |
| While a booking has an active invoice, Sales cannot change its price or vehicle, or cancel it. | `BookingsService` |
| Records referenced elsewhere are kept (409 on delete): customers with leads, quotations or bookings; vehicles on bookings or test drives; employees with accounts or work; converted quotations; bookings with payments. | Each owner's `remove` |
| Inactive employees cannot be given new work. | `assertActiveEmployee` |
| Changes run one at a time across the app, so two simultaneous requests cannot both pass a cross-collection check. | `WriteLockInterceptor` |

## Dashboard figures and their sources

| Figure | Source | Same figure in |
| --- | --- | --- |
| Completed sales, revenue (excl. GST), GST | Delivered bookings (Sales) at the Finance GST table | Sales overview; revenue per sale = invoice taxable value |
| Collected, outstanding | Payments; active invoices less received | Finance summary |
| Vehicles in stock, reserved, in transit | Vehicles (Inventory) | Inventory summary |
| Active leads, follow-ups due and overdue | Leads and follow-ups (CRM) | CRM overview |
| Workforce | Employees and attendance | Employees pages |

`workflows.e2e.spec.ts` checks these equalities after every step.

## Not covered

- A cancelled booking does not reopen its lead, and refunds are not recorded.
- A test drive can be booked on a vehicle that is later reserved; it then blocks the hand-over until moved or
  cancelled.
- Notifications cover vehicle allocation only: a new booking notifies Inventory (allocate a car) and its sales executive (allocation pending); allocating notifies the executive and marks both read, as does cancelling. Other due work (follow-ups, overdue payments) appears as Dashboard tasks.

## Delivery pipeline

`bookingJourney` (`sales.calculations.ts`) gives each booking that is not cancelled its stage and how late the next step
is. The due dates are the ones the dashboard tasks use (`BOOKING_STEP_DAYS`).

| Stage | Reached when | Next step due |
| --- | --- | --- |
| Booked | Booking made | Allocate: 7 days after booking |
| Car allocated | Vehicle allocated | Invoice: 14 days after booking, or the delivery date if earlier |
| Invoiced | Active invoice exists | Hand over: scheduled date, else expected delivery date |
| Delivered | Delivery recorded | None |
