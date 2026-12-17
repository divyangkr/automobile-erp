import { config } from '@/lib/config';
import { formatDate } from '@/lib/format';

export interface ReminderFor {
  customerName: string;
  amount: number;
  /** e.g. "booking BKG-2026-0016 (Compact SUV ZX AT)". */
  subject: string;
  /** Bookings: when the car is expected; the balance is due before delivery. */
  deliveryDate?: string;
}

const exactRupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

/** A polite payment reminder for staff to check and send from their own WhatsApp. */
export function reminderMessage({ customerName, amount, subject, deliveryDate }: ReminderFor): string {
  return [
    `Dear ${customerName},`,
    '',
    `This is ${config.dealershipName}. A balance of ${exactRupees(amount)} is due on your ${subject}.${deliveryDate ? ` Your car is expected on ${formatDate(deliveryDate)}, and the balance is needed before delivery.` : ''}`,
    '',
    'You can pay by UPI, bank transfer or at the showroom. Please share the payment reference once paid.',
    '',
    'Thank you.',
  ].join('\n');
}
