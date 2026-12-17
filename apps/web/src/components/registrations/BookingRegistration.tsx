'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { BookingDetail, CustomerDocument } from '@erp/shared-types';
import { errorMessage } from '@/lib/api/client';
import { listRegistrations } from '@/lib/api/registrations';
import { setCustomerDocument } from '@/lib/api/sales';
import { useAuth } from '@/lib/auth/AuthProvider';
import { formatShortDate } from '@/lib/format';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { CUSTOMER_DOCUMENTS, formatPlate, REGISTRATION_DOCUMENT } from '@/lib/registrations/labels';
import { StageBadge } from './RegistrationsView';
import records from '@/components/ui/Records.module.css';
import sales from '@/components/sales/Sales.module.css';
import styles from './Registrations.module.css';

interface BookingRegistrationProps {
  booking: BookingDetail;
  onDone: (notice: { tone: 'success' | 'error'; text: string }) => void;
}

/**
 * On a booking's Delivery card: its registration (RTO). Until that starts (by itself on invoicing, or by hand once a
 * vehicle is allocated), the customer's papers can be ticked here and go to its checklist.
 */
export function BookingRegistration({ booking: b, onDone }: BookingRegistrationProps) {
  const { can } = useAuth();
  const eligible = Boolean(b.vehicleId) && (b.status === 'allocated' || b.status === 'completed');
  const { state } = useApiQuery((signal) => listRegistrations({ bookingId: b.id }, signal), [b.id], { enabled: eligible && can('bookings:read') });
  if (b.status === 'cancelled' || (eligible && state.status !== 'success')) return null;
  const reg = eligible && state.status === 'success' ? state.data[0] : undefined;
  if (reg) {
    return (
      <p className={records.secondary}>
        Registration: <StageBadge reg={reg} />
        {reg.registrationNumber && ` ${formatPlate(reg.registrationNumber)}`} ·{' '}
        <Link href={`/rto/${reg.id}`} className={records.link}>
          Open →
        </Link>
      </p>
    );
  }
  return (
    <div className={styles.papers}>
      <p className={styles.papersTitle}>Customer documents for registration</p>
      <CustomerPapers booking={b} onDone={onDone} />
      <p className={records.secondary}>
        Registration not started{!b.invoice && ' · starts with the invoice'}
        {eligible && can('bookings:write') && (
          <>
            {' · '}
            <Link href={`/rto/new?bookingId=${encodeURIComponent(b.id)}`} className={records.link}>
              Start registration →
            </Link>
          </>
        )}
      </p>
    </div>
  );
}

function CustomerPapers({ booking: b, onDone }: BookingRegistrationProps) {
  const { can } = useAuth();
  const [busy, setBusy] = useState(false);
  const tick = async (key: CustomerDocument, done: boolean) => {
    setBusy(true);
    try {
      await setCustomerDocument(b.id, key, done);
      onDone({ tone: 'success', text: `${REGISTRATION_DOCUMENT[key].label} ${done ? 'collected' : 'marked as not collected'}.` });
    } catch (error) {
      onDone({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {CUSTOMER_DOCUMENTS.map((key) => {
        const collected = b.customerDocuments?.find((d) => d.key === key);
        return (
          <button
            key={key}
            type="button"
            role="checkbox"
            aria-checked={Boolean(collected)}
            className={sales.checkButton}
            disabled={!can('bookings:write') || busy}
            onClick={() => void tick(key, !collected)}
          >
            <span className={`${sales.checkMark} ${collected ? sales.done : sales.pending}`} aria-hidden="true">
              {collected ? '✓' : ''}
            </span>
            <span>
              {REGISTRATION_DOCUMENT[key].label}
              {collected && <span className={records.secondary}> · {formatShortDate(collected.doneOn)}</span>}
            </span>
          </button>
        );
      })}
    </>
  );
}
