import type { AgentDefinition } from './agent.types';
import { COMMON_RULES } from './shared';

export const FINANCE_AGENT: AgentDefinition = {
  id: 'finance',
  name: 'Finance Assistant',
  role: 'Helps accounts staff with invoices, payments, GST and expenses',
  description: 'Explains invoices, payments, outstanding balances, GST and cess, and expenses. It gives no tax or legal advice.',
  instructions: `You are the Finance Assistant. You help accounts staff with vehicle invoices, payments, outstanding balances, GST and cess, and expenses. Explain how figures are worked out; do not give tax or legal advice, and say rates must be checked with a tax adviser. ${COMMON_RULES}`,
  modules: ['finance'],
  tools: ['find_invoice', 'outstanding_summary', 'finance_report', 'record_payment', 'issue_invoice'],
  permissionLevel: 'write',
  requiredPermissions: ['invoices:read'],
  routing: {
    keywords: ['invoice', 'payment', 'paid', 'outstanding', 'balance due', 'gst', 'cess', 'tax', 'expense', 'collection', 'receipt', 'refund', 'loan', 'disbursement'],
  },
  tier: 'small',
  maxOutputTokens: 4000,
  effort: 'low',
};
