import type { FollowUp, FollowUpChannel, FollowUpKind, FollowUpStatus, LeadSource, LeadStatus, TestDriveStatus } from '@erp/shared-types';
import type { BadgeTone } from '@/components/ui/Badge';
import type { SelectOption } from '@/components/ui/FormField';

/** Display labels and badge colours for CRM values. */

export const LEAD_STATUS: Record<LeadStatus, { label: string; tone: BadgeTone }> = {
  new: { label: 'New', tone: 'info' },
  contacted: { label: 'Contacted', tone: 'info' },
  interested: { label: 'Interested', tone: 'info' },
  converted: { label: 'Confirmed', tone: 'success' },
  lost: { label: 'Lost', tone: 'danger' },
};

export const LEAD_SOURCE: Record<LeadSource, string> = {
  walk_in: 'Walk-in',
  phone: 'Phone',
  website: 'Website',
  oem_portal: 'Manufacturer portal',
  referral: 'Referral',
  whatsapp: 'WhatsApp',
};

export const FOLLOW_UP_CHANNEL: Record<FollowUpChannel, string> = {
  call: 'Call',
  whatsapp: 'WhatsApp',
  email: 'Email',
  visit: 'Showroom visit',
};

export const FOLLOW_UP_KIND: Record<FollowUpKind, string> = {
  follow_up: 'Follow-up',
  todo: 'To-do',
};

/** Common to-dos, offered as suggestions (anything else can be typed). */
export const TODO_PRESETS = ['Send brochure', 'Send price list', 'Send on-road price', 'Share loan options', 'Collect documents', 'Send booking receipt'];

/** A task as one line: a to-do by its title ("To-do: Send brochure"), a follow-up by its channel and purpose ("Call: Share on-road price"). */
export function taskTitle(f: Pick<FollowUp, 'kind' | 'channel' | 'purpose'>): string {
  if (f.kind === 'todo') return `To-do: ${f.purpose ?? ''}`;
  return `${FOLLOW_UP_CHANNEL[f.channel]}${f.purpose ? `: ${f.purpose}` : ''}`;
}

/** "follow-up" or "to-do", for messages. */
export const taskNoun = (f: Pick<FollowUp, 'kind'>) => (f.kind === 'todo' ? 'to-do' : 'follow-up');

export const FOLLOW_UP_STATUS: Record<FollowUpStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Pending', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export const TEST_DRIVE_STATUS: Record<TestDriveStatus, { label: string; tone: BadgeTone }> = {
  scheduled: { label: 'Scheduled', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export function options<K extends string>(labels: Record<K, string | { label: string }>): SelectOption[] {
  return (Object.keys(labels) as K[]).map((value) => {
    const entry = labels[value];
    return { value, label: typeof entry === 'string' ? entry : entry.label };
  });
}

/**
 * Statuses a user can pick in the lead form. "Confirmed" comes only from converting, and "Interested" only from
 * booking a test drive or sending a quotation (the API sets both).
 */
export const EDITABLE_LEAD_STATUSES: SelectOption[] = options(LEAD_STATUS).filter((o) => o.value !== 'converted' && o.value !== 'interested');
