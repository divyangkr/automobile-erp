'use client';

import { useState } from 'react';
import type { BookingView } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { SelectField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { PaymentForm } from '@/components/sales/BookingPanels';
import { listBookings } from '@/lib/api/sales';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { rupees } from './shared';
import records from '@/components/ui/Records.module.css';

/** Bookings that can still take a payment: not cancelled or delivered, with money owed. Largest balance first. */
const owing = (rows: BookingView[]) =>
  rows.filter((b) => b.status !== 'cancelled' && b.status !== 'completed' && b.outstanding > 0).sort((a, b) => b.outstanding - a.outstanding);

/** Finance → Payments: pick the booking (invoiced or not), then record the payment against it. */
export function RecordPayment({ onClose, onSaved }: { onClose: () => void; onSaved: (text: string) => void }) {
  const { state, reload } = useApiQuery((signal) => listBookings({}, signal), []);
  const [bookingId, setBookingId] = useState('');

  return (
    <Modal title="Record payment" description="Against a booking, invoiced or not" onClose={onClose}>
      <AsyncContent state={state} onRetry={reload} loadingLabel="Loading balances…">
        {(rows) => {
          const choices = owing(rows);
          const chosen = choices.find((b) => b.id === bookingId);
          if (choices.length === 0) {
            return (
              <div className={records.form}>
                <Alert tone="success">Nothing is owed: every booking is paid up.</Alert>
                <div className={records.formActions}>
                  <Button variant="secondary" onClick={onClose}>
                    Close
                  </Button>
                </div>
              </div>
            );
          }
          return (
            <div className={records.form}>
              <SelectField
                label="Booking"
                required
                placeholder="Choose a booking"
                options={choices.map((b) => ({
                  value: b.id,
                  label: `${b.customerName} · ${b.reference} · ${rupees(b.outstanding)} due`,
                }))}
                value={bookingId}
                onChange={(e) => setBookingId(e.target.value)}
              />
              {chosen ? (
                <PaymentForm key={chosen.id} booking={chosen} onCancel={onClose} onSaved={(text) => onSaved(`${chosen.customerName}: ${text}`)} />
              ) : (
                <div className={records.formActions}>
                  <Button variant="secondary" onClick={onClose}>
                    Cancel
                  </Button>
                </div>
              )}
            </div>
          );
        }}
      </AsyncContent>
    </Modal>
  );
}
