# mock-data

Seed datasets for the API's mock data layer. Only the API reads these files, through one repository class per
entity (`apps/api/src/modules/<module>/<entity>.repository.ts`). The web app never reads them directly.

| File | Model (`@erp/shared-types`) | Id prefix |
| --- | --- | --- |
| `roles.json` | `Role` (id is the role key; read-only through the API) | — |
| `users.json` | `User` plus `passwordHash` (scrypt; never sent to clients) | `USR` |
| `employees.json` | `Employee` (one `departmentId`; status `active`/`inactive`) | `EMP` |
| `departments.json` | `Department` (name unique) | `DEP` |
| `attendance.json` | `AttendanceRecord` (one per employee and date; present, absent or leave) | `ATT` |
| `customers.json` | `Customer` | `CUS` |
| `leads.json` | `Lead` | `LEAD` |
| `follow-ups.json` | `FollowUp` (belongs to a lead or a customer) | `FUP` |
| `test-drives.json` | `TestDrive` (belongs to a lead or a customer; uses a vehicle) | `TD` |
| `vehicle-variants.json` | `VehicleVariant` (the catalogue; model + variant unique) | `VAR` |
| `vehicles.json` | `Vehicle` (belongs to a variant; copies its model, variant and fuel type; VIN and engine number unique) | `VEH` |
| `quotations.json` | `Quotation` (belongs to a customer; `bookingId` once converted) | `QTN` |
| `bookings.json` | `Booking` (from a quotation; reference `BK/26-27/0001`, unique) | `BKG` |
| `invoices.json` | `Invoice` (from a booking; number `INV/26-27/0001`; one `active` invoice per booking) | `INV` |
| `payments.json` | `Payment` (`purpose`: `booking_amount` or `payment`; shared by Sales and Finance; `invoiceId` once the booking is invoiced) | `PAY` |
| `gst-rates.json` | `GstRate` (per model, optionally per fuel type; **illustrative rates, not verified**) | `GST` |
| `expenses.json` | `Expense` (basic dealership running costs; `paid: false` or no date = a due payment) | `EXP` |
| `ai-conversations.json` | `Conversation` (AI-3: one user, one agent, its messages; may link a customer or lead; empty in the seed) | `CNV` + random UUID |
| `registrations.json` | `Registration` (REG-0001 to REG-0005 for BKG-0001, 0008, 0011, 0012, 0013: RC received, RC generated, pending with an objection, submitted, preparing; customer and vehicle as the booking) | `REG` |
| `purchase-orders.json` | `PurchaseOrder` (PO-0001 and PO-0002 placed, their dispatched units are VEH-0025 to VEH-0029; PO-0003 a draft; VINs unique across vehicles and orders) | `PO` |
| `notifications.json` | `AppNotification` (one user's message about a booking: allocation pending/needed, car allocated; empty in the seed) | `NTF` |
| `founder-notes.json` | `FounderNote` (what the founder teaches the WhatsApp assistant: one `core` note always read, `advice` and `example` notes picked by meaning; their embeddings are kept in `.runtime/founder-note-vectors.json` (`id` = the note's), made by the API, no seed) | `FN` |
| `whatsapp-messages.json` | `WhatsAppMessageLog` (AI-4: one row per Twilio message, for duplicates and delivery status; no message text; empty in the seed) | `WAM` + random UUID |

## How the files are used

- These files are the **seed** and are never changed by the API.
- On first use, the API copies each file to `mock-data/.runtime/` (git-ignored) and works on that copy, so data
  created through the app survives restarts.
- `npm run data:reset` deletes `.runtime/` to return to the seed data. Restart the API afterwards.
- With `DATABASE_URL` set (PostgreSQL), each table is filled once, on first use, from `.runtime/` or else the seed file;
  after that the files are not used. `data:reset` does not reset the database.

## Conventions

- One file per entity, named in plural kebab-case, for example `sales-orders.json`.
- Each file holds a JSON array of records with a string `id`, `createdAt` and `updatedAt` (ISO 8601).
- Record shapes must match a type exported from `packages/shared-types`.
- Amounts are whole rupees (INR) as numbers. Dates are `YYYY-MM-DD`; timestamps are full ISO 8601.
- Records refer to each other by id, for example `lead.customerId → customers.json`. Keep references valid when
  editing seeds.
- Customer phone numbers must be unique: the CRM uses the phone to spot duplicate customers.
- Inventory data must stay consistent: a vehicle's model, variant and fuel type match its variant and its colour is
  one of the variant's colours; `received` vehicles have a `receivedOn` and no passed inspection; `in_stock`,
  `allotted` and `sold` vehicles have a passed inspection.
- Sales data must stay consistent: an allocated or completed booking's vehicle is `allotted` or `sold`; no vehicle
  is held by two active bookings; payments on a booking never exceed its total plus adjustments; a completed
  booking is fully paid.
- Finance data must stay consistent: an invoice's amounts are the booking's agreed price split with the GST rate
  for its model (prices include GST; GST takes the rounding remainder); every payment on an invoiced booking carries
  that invoice's `invoiceId`; cancelled invoices keep their number and a `cancellationReason`.
- The sample dates run up to 8 December 2026 ("today" in the demo): some follow-ups are overdue, some due that day
  and some upcoming, so every CRM and dashboard state has data.
- The password for every sample user is `Demo@123`. To add a user with a known password, create them on the
  **Users & roles** page, or through `POST /api/admin/users`, and copy the record from `.runtime/users.json`.
