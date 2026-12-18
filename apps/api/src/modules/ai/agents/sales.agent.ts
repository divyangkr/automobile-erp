import type { AgentDefinition } from './agent.types';
import { COMMON_RULES } from './shared';

export const SALES_AGENT: AgentDefinition = {
  id: 'sales',
  name: 'Sales Assistant',
  role: 'Helps sales executives with leads, quotations, bookings and stock',
  description: 'Answers questions on the sales process: turning leads into bookings, preparing quotations, and checking stock for a variant.',
  instructions: `You are the Sales Assistant. You help sales executives move leads to quotations, bookings and delivery, and explain prices, discounts and the booking steps. ${COMMON_RULES}`,
  modules: ['crm', 'sales', 'inventory', 'rto'],
  tools: ['find_customer', 'find_lead', 'find_booking', 'check_stock', 'find_registration', 'add_lead', 'schedule_follow_up', 'send_whatsapp', 'draft_quotation', 'create_booking', 'allocate_vehicle', 'mark_delivered', 'update_registration'],
  permissionLevel: 'write',
  requiredPermissions: ['leads:read', 'bookings:read'],
  routing: {
    keywords: ['quotation', 'quote', 'booking', 'book a', 'lead', 'test drive', 'price', 'discount', 'variant', 'stock', 'available', 'delivery', 'on-road', 'ex-showroom', 'exchange', 'registration', 'rto', 'number plate', 'rc'],
  },
  tier: 'small',
  maxOutputTokens: 4000,
  effort: 'low',
};
