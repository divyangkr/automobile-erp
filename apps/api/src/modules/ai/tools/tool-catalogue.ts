import type { ErpModuleKey, Permission } from '@erp/shared-types';

/**
 * Tools (actions) agents may be given. Built so far: the read-only lookups (erp-lookups.ts), and adding a
 * lead, a follow-up, a quotation, a booking, allocation, payment, invoice, handover and registration steps (erp-actions.ts),
 * which the user confirms.
 * Each names its module, the user permission it needs, and whether it reads or changes records.
 */
export interface AgentTool {
  name: string;
  description: string;
  module: ErpModuleKey;
  permission: Permission;
  access: 'read' | 'write';
}

export const TOOL_CATALOGUE: readonly AgentTool[] = [
  // CRM
  { name: 'find_customer', description: 'Look up the contact details of a customer', module: 'crm', permission: 'customers:read', access: 'read' },
  { name: 'find_lead', description: 'Look up a lead and its status', module: 'crm', permission: 'leads:read', access: 'read' },
  { name: 'add_lead', description: 'Add a new lead', module: 'crm', permission: 'leads:write', access: 'write' },
  { name: 'list_follow_ups', description: 'List follow-ups due or overdue', module: 'crm', permission: 'leads:read', access: 'read' },
  { name: 'schedule_follow_up', description: 'Schedule a follow-up for a lead', module: 'crm', permission: 'leads:write', access: 'write' },
  { name: 'send_whatsapp', description: 'Send a WhatsApp message to a lead or customer', module: 'crm', permission: 'customers:write', access: 'write' },
  { name: 'draft_customer_message', description: 'Draft a message to a customer (not sent)', module: 'crm', permission: 'customers:read', access: 'read' },
  // Sales
  { name: 'find_booking', description: 'Look up a booking, its balance and delivery', module: 'sales', permission: 'bookings:read', access: 'read' },
  { name: 'draft_quotation', description: 'Make a quotation for a lead or customer and send it to them', module: 'sales', permission: 'bookings:write', access: 'write' },
  { name: 'create_booking', description: 'Book a quotation the customer accepted', module: 'sales', permission: 'bookings:write', access: 'write' },
  { name: 'allocate_vehicle', description: 'Allocate a car from the yard to a booking', module: 'inventory', permission: 'vehicles:write', access: 'write' },
  { name: 'mark_delivered', description: 'Hand over the car and complete the sale', module: 'sales', permission: 'bookings:write', access: 'write' },
  // RTO
  { name: 'find_registration', description: 'Look up a vehicle registration with the RTO', module: 'rto', permission: 'bookings:read', access: 'read' },
  { name: 'update_registration', description: 'Take the next step on a vehicle registration', module: 'rto', permission: 'bookings:write', access: 'write' },
  // Inventory
  { name: 'check_stock', description: 'Check stock and incoming vehicles for a variant', module: 'inventory', permission: 'vehicles:read', access: 'read' },
  // Finance
  { name: 'find_invoice', description: 'Look up an invoice and its payments', module: 'finance', permission: 'invoices:read', access: 'read' },
  { name: 'outstanding_summary', description: 'Summarise outstanding invoices', module: 'finance', permission: 'invoices:read', access: 'read' },
  { name: 'record_payment', description: 'Record a payment against an invoice', module: 'finance', permission: 'payments:write', access: 'write' },
  { name: 'issue_invoice', description: 'Issue the vehicle invoice for a booking', module: 'finance', permission: 'invoices:write', access: 'write' },
  // Management
  { name: 'dashboard_summary', description: 'Give the key figures across the dealership for a period', module: 'dashboard', permission: 'bookings:read', access: 'read' },
  { name: 'sales_report', description: 'Report bookings and deliveries for a period', module: 'sales', permission: 'bookings:read', access: 'read' },
  { name: 'finance_report', description: 'Report what was invoiced, collected, spent and is outstanding for a period', module: 'finance', permission: 'invoices:read', access: 'read' },
  { name: 'team_summary', description: 'Summarise staff, departments and attendance', module: 'employees', permission: 'employees:read', access: 'read' },
];

export function findTool(name: string): AgentTool | undefined {
  return TOOL_CATALOGUE.find((t) => t.name === name);
}
