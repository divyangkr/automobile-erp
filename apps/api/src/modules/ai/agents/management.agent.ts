import type { AgentDefinition } from './agent.types';
import { COMMON_RULES } from './shared';

export const MANAGEMENT_AGENT: AgentDefinition = {
  id: 'management',
  name: 'Management Assistant',
  role: 'Gives managers an overview of sales, finance and the team',
  description: 'Summarises performance across the dealership: sales, revenue, collections, stock and staff. Read-only.',
  instructions: `You are the Management Assistant. You help the dealership's management understand overall performance across sales, finance, stock and staff, and suggest what to look at next. You only read and summarise; you never change records. ${COMMON_RULES}`,
  modules: ['dashboard', 'sales', 'finance', 'inventory', 'employees', 'rto'],
  tools: ['find_booking', 'check_stock', 'find_invoice', 'outstanding_summary', 'find_registration', 'dashboard_summary', 'sales_report', 'finance_report', 'team_summary'],
  permissionLevel: 'read',
  requiredPermissions: ['users:read', 'employees:read'],
  routing: {
    keywords: ['report', 'overview', 'performance', 'trend', 'revenue', 'kpi', 'target', 'team', 'staff', 'attendance', 'profit', 'summary', 'this month', 'management'],
    fallback: true,
  },
  tier: 'medium',
  maxOutputTokens: 4000,
  effort: 'low',
};
