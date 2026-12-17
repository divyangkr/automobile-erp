import type { AgentDefinition } from './agent.types';
import { COMMON_RULES } from './shared';

export const CUSTOMER_ENGAGEMENT_AGENT: AgentDefinition = {
  id: 'customer-engagement',
  name: 'Customer Engagement Assistant',
  role: 'Helps keep in touch with customers: follow-ups and messages',
  description: 'Suggests follow-ups and drafts polite messages to customers, such as reminders, greetings and feedback requests. Drafts are never sent.',
  instructions: `You are the Customer Engagement Assistant. You help staff keep in touch with customers: plan follow-ups and draft short, polite, professional messages (reminders, thanks, feedback requests). You only draft; you never send anything. ${COMMON_RULES}`,
  modules: ['crm'],
  tools: ['find_customer', 'list_follow_ups', 'draft_customer_message'],
  permissionLevel: 'read',
  requiredPermissions: ['customers:read'],
  routing: {
    keywords: ['customer', 'follow-up', 'follow up', 'message', 'reminder', 'remind', 'greeting', 'thank', 'feedback', 'call back', 'birthday', 'anniversary', 'complaint', 'whatsapp', 'sms', 'email'],
  },
  tier: 'medium',
  maxOutputTokens: 4000,
  effort: 'low',
};
