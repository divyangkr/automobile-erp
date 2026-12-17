import type { Permission } from '@erp/shared-types';

/** One common task and the quickest way to do it in the ERP's screens. */
interface GuideEntry {
  /** The user needs this to do it; the task is left out otherwise. */
  permission: Permission;
  text: string;
}

/**
 * The shortest route to each everyday task, as the screens name it. Agents give it when they cannot do something
 * themselves. Keep it in step with the web app's menus and button labels.
 */
export const ERP_GUIDE: GuideEntry[] = [
  { permission: 'leads:write', text: 'Add a lead: CRM, then New lead.' },
  { permission: 'leads:write', text: 'Log a call or plan the next step on a lead: open the lead and use its activity section; everything due today is in CRM, Follow-ups.' },
  { permission: 'leads:write', text: 'Book a test drive: CRM, Test drives, then Schedule test drive.' },
  { permission: 'bookings:write', text: 'Prepare a quotation: Sales, then New quotation. When the customer accepts, open it and press Create booking.' },
  { permission: 'bookings:write', text: 'Move a booking on (allocate a car, prepare and hand over): open the booking; its next step is at the top with the button to press (Allocate vehicle, Prepare handover, Hand over).' },
  { permission: 'invoices:write', text: 'Invoice a booking: Finance, To do, then Invoice beside it; or Finance, then New invoice.' },
  { permission: 'payments:write', text: 'Record a payment: Finance, Payments, then Record payment and choose the booking (invoiced or not). Balances due are also on Finance, To do.' },
  { permission: 'expenses:write', text: 'Add a bill or expense: Finance, Expenses, then Add expense. Pay a bill: Finance, To do, then Mark paid.' },
  { permission: 'vehicles:write', text: 'Add a car that is on its way: Inventory, then Add incoming vehicle. Order cars from the manufacturer: Inventory, Procurement, then New order. Cars arriving are listed under Inventory, Receiving.' },
  { permission: 'bookings:write', text: 'Registrations start by themselves when a booking is invoiced; work on them under RTO, opening one to tick documents and add the number and RC.' },
  { permission: 'employees:write', text: "Mark today's attendance: Employees, Attendance, then Save register." },
];

/** The guide lines this user may act on. */
export function erpGuideFor(permissions: readonly Permission[]): string[] {
  return ERP_GUIDE.filter((e) => permissions.includes(e.permission)).map((e) => e.text);
}

/** Added to the instructions of staff conversations: do it, or point to the quickest way. */
export function guideInstructions(permissions: readonly Permission[], canPrepare: boolean): string | undefined {
  const lines = erpGuideFor(permissions);
  if (lines.length === 0) return undefined;
  return [
    canPrepare
      ? 'When the user asks for something you can prepare, prepare it straight away, asking only for required details that are missing, instead of explaining how to do it.'
      : undefined,
    'When they ask how to do something you cannot do here, give the quickest route below in one short line, not a long walk-through. Only describe screens and buttons listed here.',
    'Quickest routes in the ERP for this user:',
    ...lines.map((l) => `- ${l}`),
  ]
    .filter(Boolean)
    .join('\n');
}
