import type { AiTier, AuthUser, ConversationChannel, Permission } from '@erp/shared-types';

/** Channels where the other side is a customer, not an ERP user. */
export type CustomerChannel = Exclude<ConversationChannel, 'erp'>;

/**
 * Who the agents work for on a customer channel. Its permissions pick the agents that may answer, through the same
 * policy as for staff: on WhatsApp the Sales Assistant and Customer Engagement, never Finance or Management.
 * Only this label reaches the prompt, never the customer's name or number.
 * These permissions cover every customer's records, so agents are never given the staff lookups or actions on a customer
 * channel (anyone could ask about somebody else's booking): only the customer lookups (tools/customer-lookups.ts), whose
 * "my records" is fixed to the number the message came from.
 */
const WHATSAPP_PERMISSIONS: Permission[] = ['customers:read', 'leads:read', 'bookings:read'];

export const CHANNEL_CALLERS: Record<CustomerChannel, AuthUser> = {
  whatsapp: {
    id: 'whatsapp',
    name: 'WhatsApp customer',
    email: '',
    roleName: 'a customer writing to the dealership on WhatsApp',
    permissions: WHATSAPP_PERMISSIONS,
    active: true,
  } as unknown as AuthUser,
};

/** Added to the agent's instructions on each channel. */
export const CHANNEL_NOTES: Record<CustomerChannel, string> = {
  whatsapp: [
    'You are replying on WhatsApp, directly to a customer or enquirer, on behalf of the dealership (not to a member of staff).',
    'Write for a phone screen: short paragraphs, at most about 120 words. Use WhatsApp formatting only: *single asterisks* for bold, "- " lists; never ** or # headings or tables.',
    'Discounts, exchange values, loan approval, final on-road prices and anything your lookups do not show: offer to have a member of the team follow up.',
    'Never ask for card numbers, OTPs, passwords or bank details. If the customer asks to speak to a person, say a member of the team will reply here.',
    "You speak for the founder: when someone is unsure which car to buy, guide them as the founder would, by the founder's notes below. Facts (cars, prices, stock) come only from your lookups.",
  ].join(' '),
};

/** Put above the first reply to someone writing on the channel for the first time. Fixed text, not the model's. */
export const CHANNEL_WELCOME: Record<CustomerChannel, string> = {
  whatsapp: "Quick heads-up 👋 I'm the Demo Motors assistant, the founder's pocket-sized sidekick. Every bit of car advice I give comes straight from them (minus the chai).",
};

/** The model on each channel, whichever agent answers: customers always get the better one. */
export const CHANNEL_TIER: Record<CustomerChannel, AiTier> = {
  whatsapp: 'medium',
};

/** How long a customer conversation stays open without a message: the 24-hour WhatsApp customer-service window. */
export const CHANNEL_IDLE_MS: Record<CustomerChannel, number> = {
  whatsapp: 24 * 60 * 60_000,
};
