'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { Modal } from '@/components/ui/Modal';
import { reminderMessage, type ReminderFor } from '@/lib/finance/reminders';
import { whatsAppLink } from '@/lib/registrations/labels';
import styles from './PaymentReminder.module.css';

/**
 * "Remind": a payment reminder ready to send. Staff check it and send it from their own WhatsApp, so the customer
 * gets it from a person they know (and WhatsApp's rules on businesses writing first do not apply).
 */
export function PaymentReminder({ phone, size, ...reminder }: ReminderFor & { phone: string; size?: 'sm' }) {
  const [open, setOpen] = useState(false);
  const message = reminderMessage(reminder);
  const link = whatsAppLink(phone, message);
  return (
    <>
      <Button size={size} variant="secondary" onClick={() => setOpen(true)}>
        Remind
      </Button>
      {open && (
        <Modal title="Payment reminder" description={`To ${reminder.customerName} · ${phone}`} onClose={() => setOpen(false)}>
          <p className={styles.message}>{message}</p>
          <div className={styles.actions}>
            {link && (
              <a className={styles.whatsApp} href={link} target="_blank" rel="noopener noreferrer">
                Open in WhatsApp
              </a>
            )}
            <CopyButton value={message} what="reminder" label="Copy message" />
          </div>
        </Modal>
      )}
    </>
  );
}
