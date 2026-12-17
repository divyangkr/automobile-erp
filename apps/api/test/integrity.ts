import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  AttendanceRecord,
  Booking,
  Conversation,
  WhatsAppMessageLog,
  Customer,
  Department,
  Employee,
  FollowUp,
  Invoice,
  Lead,
  Payment,
  PurchaseOrder,
  Quotation,
  Registration,
  Role,
  TestDrive,
  User,
  Vehicle,
  VehicleVariant,
} from '@erp/shared-types';
import { bookingAccount } from '../src/modules/sales/sales.calculations';
import { invoiceAmounts } from '../src/modules/finance/finance.calculations';
import { ERP_AGENTS } from '../src/modules/ai/agents';
import { CONVERSATION_ID } from '../src/modules/ai/conversations/conversation.safety';

/** Every collection, as stored. */
export interface DataSet {
  roles: Role[];
  users: User[];
  employees: Employee[];
  departments: Department[];
  attendance: AttendanceRecord[];
  customers: Customer[];
  leads: Lead[];
  followUps: FollowUp[];
  testDrives: TestDrive[];
  variants: VehicleVariant[];
  vehicles: Vehicle[];
  purchaseOrders: PurchaseOrder[];
  quotations: Quotation[];
  bookings: Booking[];
  invoices: Invoice[];
  payments: Payment[];
  registrations: Registration[];
  aiConversations: Conversation[];
  whatsappMessages: WhatsAppMessageLog[];
}

const FILES: Record<keyof DataSet, string> = {
  roles: 'roles.json',
  users: 'users.json',
  employees: 'employees.json',
  departments: 'departments.json',
  attendance: 'attendance.json',
  customers: 'customers.json',
  leads: 'leads.json',
  followUps: 'follow-ups.json',
  testDrives: 'test-drives.json',
  variants: 'vehicle-variants.json',
  vehicles: 'vehicles.json',
  purchaseOrders: 'purchase-orders.json',
  quotations: 'quotations.json',
  bookings: 'bookings.json',
  invoices: 'invoices.json',
  payments: 'payments.json',
  registrations: 'registrations.json',
  aiConversations: 'ai-conversations.json',
  whatsappMessages: 'whatsapp-messages.json',
};

/** Reads every collection; a file missing from `dir` (not yet copied to the runtime folder) comes from `fallbackDir`. */
export async function loadDataSet(dir: string, fallbackDir?: string): Promise<DataSet> {
  const entries = await Promise.all(
    Object.entries(FILES).map(async ([key, file]) => {
      const read = (folder: string) => readFile(path.join(folder, file), 'utf8');
      const text = await read(dir).catch((error: unknown) => (fallbackDir ? read(fallbackDir) : Promise.reject(error)));
      return [key, JSON.parse(text)] as const;
    }),
  );
  return Object.fromEntries(entries) as unknown as DataSet;
}

/**
 * Cross-module consistency: every reference resolves, and the records of CRM, Sales, Inventory, Finance and
 * Employees agree with each other. Returns a list of problems (empty when consistent).
 */
export function integrityProblems(d: DataSet): string[] {
  const problems: string[] = [];
  const fail = (message: string) => problems.push(message);
  const ids = <T extends { id: string }>(rows: T[]) => new Set(rows.map((r) => r.id));
  const customers = ids(d.customers);
  const employees = new Map(d.employees.map((e) => [e.id, e]));
  const vehicles = new Map(d.vehicles.map((v) => [v.id, v]));
  const bookings = new Map(d.bookings.map((b) => [b.id, b]));
  const invoices = new Map(d.invoices.map((i) => [i.id, i]));
  const ref = (owner: string, kind: string, id: string | undefined, set: { has(id: string): boolean }) => {
    if (id && !set.has(id)) fail(`${owner}: ${kind} ${id} does not exist`);
  };

  // Employees and users
  const departments = ids(d.departments);
  const roles = ids(d.roles);
  for (const e of d.employees) ref(e.id, 'department', e.departmentId, departments);
  const linked = new Set<string>();
  for (const u of d.users) {
    ref(u.id, 'role', u.role, roles);
    if (!u.employeeId) continue;
    ref(u.id, 'employee', u.employeeId, employees);
    if (linked.has(u.employeeId)) fail(`${u.employeeId} has more than one user account`);
    linked.add(u.employeeId);
    if (u.active && employees.get(u.employeeId)?.status !== 'active') fail(`${u.id} is active but ${u.employeeId} is inactive`);
  }
  const marked = new Set<string>();
  for (const a of d.attendance) {
    ref(a.id, 'employee', a.employeeId, employees);
    const key = `${a.employeeId} ${a.date}`;
    if (marked.has(key)) fail(`Attendance for ${key} is recorded twice`);
    marked.add(key);
  }

  // CRM
  for (const l of d.leads) {
    ref(l.id, 'customer', l.customerId, customers);
    ref(l.id, 'employee', l.assignedToId, employees);
    if (l.status === 'converted' && (!l.customerId || !l.convertedOn)) fail(`${l.id} is converted without a customer`);
  }
  const leads = ids(d.leads);
  for (const f of d.followUps) {
    ref(f.id, 'lead', f.leadId, leads);
    ref(f.id, 'customer', f.customerId, customers);
    ref(f.id, 'employee', f.assignedToId, employees);
    if (!f.leadId && !f.customerId) fail(`${f.id} belongs to neither a lead nor a customer`);
  }
  for (const t of d.testDrives) {
    ref(t.id, 'lead', t.leadId, leads);
    ref(t.id, 'customer', t.customerId, customers);
    ref(t.id, 'vehicle', t.vehicleId, vehicles);
    ref(t.id, 'employee', t.salesExecutiveId, employees);
    if (t.status === 'scheduled' && vehicles.get(t.vehicleId)?.status === 'sold') fail(`${t.id} is scheduled on ${t.vehicleId}, which is sold`);
  }

  // Inventory
  const variants = ids(d.variants);
  for (const v of d.vehicles) {
    ref(v.id, 'variant', v.variantId, variants);
    ref(v.id, 'inspector', v.inspection?.inspectedById, employees);
  }

  // Procurement: unique references; lines from the catalogue; allocation within the ordered quantity; one VIN per
  // vehicle across orders and stock; a dispatched unit is its vehicle (same VIN, engine number, variant and colour)
  const references = new Set<string>();
  const vins = new Map(d.vehicles.map((v) => [v.vin, v.id]));
  const dispatchedVehicles = new Set<string>();
  const variantsById = new Map(d.variants.map((v) => [v.id, v]));
  // Registrations (RTO): one per booking, matching its customer and vehicle; numbers unique; steps in order
  const registered = new Set<string>();
  const applications = new Set<string>();
  const plates = new Set<string>();
  for (const r of d.registrations) {
    const b = bookings.get(r.bookingId);
    if (!b) fail(`${r.id}: booking ${r.bookingId} does not exist`);
    // A cancelled booking has released its car; a registration already with the RTO stays on record.
    else if (b.customerId !== r.customerId || (b.status !== 'cancelled' && b.vehicleId !== r.vehicleId)) fail(`${r.id}: customer or vehicle differs from ${b.id}`);
    if (registered.has(r.bookingId)) fail(`${r.bookingId} has more than one registration`);
    registered.add(r.bookingId);
    if (r.applicationNumber) {
      if (applications.has(r.applicationNumber)) fail(`${r.id}: application number ${r.applicationNumber} is used twice`);
      applications.add(r.applicationNumber);
    }
    if (r.registrationNumber) {
      if (plates.has(r.registrationNumber)) fail(`${r.id}: registration number ${r.registrationNumber} is used twice`);
      plates.add(r.registrationNumber);
    }
    if (r.status !== 'preparing' && (!r.applicationNumber || !r.submittedOn)) fail(`${r.id}: submitted without an application number and date`);
    if (r.registrationNumber && r.status !== 'approved') fail(`${r.id}: number allotted but not approved`);
    if (r.rcGeneratedOn && !r.registrationNumber) fail(`${r.id}: RC generated without a registration number`);
    if (r.rcReceivedOn && !r.rcGeneratedOn) fail(`${r.id}: RC received before it was generated`);
    if (r.feePaidOn && r.feeAmount === undefined) fail(`${r.id}: fees paid without an amount`);
  }

  for (const o of d.purchaseOrders) {
    if (references.has(o.reference)) fail(`${o.reference} is used by more than one purchase order`);
    references.add(o.reference);
    if (o.status === 'placed' && !o.orderDate) fail(`${o.id}: a placed order needs an order date`);
    if (o.status === 'draft' && o.units.length > 0) fail(`${o.id}: a draft has allocated vehicles`);
    for (const l of o.lines) {
      const variant = variantsById.get(l.variantId);
      if (!variant) fail(`${o.id} line ${l.id}: variant ${l.variantId} does not exist`);
      else if (variant.model !== l.model || variant.variant !== l.variant || !variant.colours.includes(l.colour)) fail(`${o.id} line ${l.id}: does not match the catalogue`);
      const allocated = o.units.filter((u) => u.lineId === l.id).length;
      if (allocated > l.quantity) fail(`${o.id} line ${l.id}: ${allocated} allocated, ${l.quantity} ordered`);
    }
    for (const u of o.units) {
      const line = o.lines.find((l) => l.id === u.lineId);
      if (!line) fail(`${o.id} unit ${u.id}: line ${u.lineId} does not exist`);
      if (!u.vehicleId) {
        if (u.vin && vins.has(u.vin)) fail(`${o.id} unit ${u.id}: VIN ${u.vin} is already ${vins.get(u.vin)}`);
        if (u.vin) vins.set(u.vin, `${o.id} unit ${u.id}`);
        continue;
      }
      if (o.status !== 'placed') fail(`${o.id} unit ${u.id}: dispatched on an order that is not placed`);
      if (dispatchedVehicles.has(u.vehicleId)) fail(`${u.vehicleId} is dispatched on more than one order unit`);
      dispatchedVehicles.add(u.vehicleId);
      const v = vehicles.get(u.vehicleId);
      if (!v) fail(`${o.id} unit ${u.id}: vehicle ${u.vehicleId} does not exist`);
      else if (v.vin !== u.vin || v.engineNumber !== u.engineNumber || v.variantId !== line?.variantId || v.colour !== line?.colour) {
        fail(`${o.id} unit ${u.id}: does not match ${u.vehicleId}`);
      }
    }
  }

  // Sales: quotations ↔ bookings, bookings ↔ vehicles
  const quotations = new Map(d.quotations.map((q) => [q.id, q]));
  for (const q of d.quotations) {
    ref(q.id, 'customer', q.customerId, customers);
    ref(q.id, 'lead', q.leadId, leads);
    if (!q.customerId && !q.leadId) fail(`${q.id} belongs to neither a customer nor a lead`);
    if (q.bookingId && !q.customerId) fail(`${q.id} is booked but has no customer`);
    ref(q.id, 'employee', q.salesExecutiveId, employees);
    if (q.bookingId && bookings.get(q.bookingId)?.quotationId !== q.id) fail(`${q.id} and booking ${q.bookingId} do not point at each other`);
  }
  const holder = new Map<string, Booking>();
  for (const b of d.bookings) {
    ref(b.id, 'customer', b.customerId, customers);
    ref(b.id, 'employee', b.salesExecutiveId, employees);
    ref(b.id, 'hand-over employee', b.delivery?.handedOverById, employees);
    if (b.quotationId && quotations.get(b.quotationId)?.bookingId !== b.id) fail(`${b.id} and quotation ${b.quotationId} do not point at each other`);
    const needsVehicle = b.status === 'allocated' || b.status === 'completed';
    if (needsVehicle !== Boolean(b.vehicleId)) fail(`${b.id} is ${b.status} ${b.vehicleId ? 'with' : 'without'} a vehicle`);
    if (b.status === 'completed' && !b.completedOn) fail(`${b.id} is completed without a delivery date`);
    if (b.status !== 'completed' && b.completedOn) fail(`${b.id} has a delivery date but is ${b.status}`);
    if (b.status === 'cancelled' && !b.cancelledOn) fail(`${b.id} is cancelled without a date`);
    if (!b.vehicleId) continue;
    const vehicle = vehicles.get(b.vehicleId);
    if (!vehicle) {
      fail(`${b.id}: vehicle ${b.vehicleId} does not exist`);
      continue;
    }
    if (holder.has(b.vehicleId)) fail(`${b.vehicleId} is on ${holder.get(b.vehicleId)!.id} and ${b.id}`);
    holder.set(b.vehicleId, b);
    if (vehicle.model !== b.model || vehicle.variant !== b.variant || vehicle.colour !== b.colour) fail(`${b.id} and ${vehicle.id} do not match`);
  }
  for (const v of d.vehicles) {
    const booking = holder.get(v.id);
    const expected = booking?.status === 'allocated' ? 'allotted' : booking?.status === 'completed' ? 'sold' : undefined;
    if (expected && v.status !== expected) fail(`${v.id} is ${v.status}, but ${booking!.id} is ${booking!.status}`);
    if (!expected && (v.status === 'allotted' || v.status === 'sold')) fail(`${v.id} is ${v.status} with no booking holding it`);
  }

  // Finance: invoices ↔ bookings, payments ↔ bookings and invoices
  const activeInvoice = new Map<string, Invoice>();
  for (const i of d.invoices) {
    const booking = bookings.get(i.bookingId);
    if (!booking) {
      fail(`${i.id}: booking ${i.bookingId} does not exist`);
      continue;
    }
    if (i.customerId !== booking.customerId) fail(`${i.id} is for another customer than ${booking.id}`);
    if (i.status !== 'active') continue;
    if (activeInvoice.has(i.bookingId)) fail(`${i.bookingId} has two active invoices`);
    activeInvoice.set(i.bookingId, i);
    if (booking.status !== 'allocated' && booking.status !== 'completed') fail(`${i.id} is active on a ${booking.status} booking`);
    if (i.vehicleId !== booking.vehicleId) fail(`${i.id} names ${i.vehicleId} but ${booking.id} holds ${booking.vehicleId}`);
    const expected = invoiceAmounts(booking, { gstRate: i.gstRate, cessRate: i.cessRate });
    for (const key of Object.keys(expected) as (keyof typeof expected)[]) {
      if (i[key] !== expected[key]) fail(`${i.id} ${key} is ${i[key]}, the booking gives ${expected[key]}`);
    }
  }
  for (const p of d.payments) {
    ref(p.id, 'customer', p.customerId, customers);
    const booking = p.bookingId ? bookings.get(p.bookingId) : undefined;
    if (p.bookingId && !booking) fail(`${p.id}: booking ${p.bookingId} does not exist`);
    if (booking && p.customerId !== booking.customerId) fail(`${p.id} is from another customer than ${booking.id}`);
    if (p.invoiceId) {
      const invoice = invoices.get(p.invoiceId);
      if (!invoice) fail(`${p.id}: invoice ${p.invoiceId} does not exist`);
      else if (invoice.bookingId !== p.bookingId) fail(`${p.id} is on ${p.bookingId} but its invoice is for ${invoice.bookingId}`);
    }
    const active = p.bookingId ? activeInvoice.get(p.bookingId) : undefined;
    if ((active?.id ?? undefined) !== (p.invoiceId ?? undefined)) {
      fail(`${p.id} should be linked to ${active?.id ?? 'no invoice'}, not ${p.invoiceId ?? 'none'}`);
    }
  }
  for (const b of d.bookings) {
    const account = bookingAccount(b, d.payments);
    if (account.received > account.payable) fail(`${b.id} has received ${account.received}, more than ${account.payable}`);
  }
  // AI conversations: link only to existing users, agents and CRM records
  const users = ids(d.users);
  const agents = new Set(ERP_AGENTS.map((a) => a.id));
  const leadsById = new Map(d.leads.map((l) => [l.id, l]));
  for (const c of d.aiConversations) {
    if (!CONVERSATION_ID.test(c.id)) fail(`${c.id}: not a valid conversation ID`);
    ref(c.id, 'user', c.userId, users);
    ref(c.id, 'agent', c.agentId, agents);
    ref(c.id, 'customer', c.customerId, customers);
    ref(c.id, 'lead', c.leadId, leadsById);
    const lead = c.leadId ? leadsById.get(c.leadId) : undefined;
    if (lead?.customerId && c.customerId && lead.customerId !== c.customerId) fail(`${c.id}: ${c.leadId} belongs to another customer`);
    if (c.channel === 'erp' && !c.userId) fail(`${c.id}: an ERP conversation needs a user`);
    if (c.channel === 'whatsapp' && (c.userId || !/^\+[1-9]\d{6,14}$/.test(c.contact ?? ''))) fail(`${c.id}: a WhatsApp conversation needs a number and no user`);
  }

  // WhatsApp log: each row belongs to a WhatsApp conversation of the same number; an inbound SID is logged once
  const conversationsById = new Map(d.aiConversations.map((c) => [c.id, c]));
  const inboundSids = new Set<string>();
  for (const m of d.whatsappMessages) {
    if (m.conversationId) {
      const c = conversationsById.get(m.conversationId);
      if (!c) fail(`${m.id}: conversation ${m.conversationId} does not exist`);
      else if (c.channel !== 'whatsapp' || c.contact !== m.contact) fail(`${m.id}: belongs to another number's conversation`);
      else if (m.messageId && !c.messages.some((x) => x.id === m.messageId)) fail(`${m.id}: message ${m.messageId} is not in ${c.id}`);
    }
    if (m.direction === 'inbound') {
      if (inboundSids.has(m.sid)) fail(`${m.sid} is logged twice`);
      inboundSids.add(m.sid);
    }
  }

  return problems;
}
