'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { QuotationView } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { useSalesExecutives } from '@/components/crm/shared';
import { useAuth } from '@/lib/auth/AuthProvider';
import { QuotationForm } from './QuotationForm';

/**
 * "New quotation" box. `customerId` (or ?customerId= on the /sales/quotations/new page) preselects the customer.
 * Without `onClose`, closing goes back to the quotations list.
 */
export function NewQuotation({
  customerId,
  modelOfInterest,
  lead,
  onClose,
  onSaved,
}: {
  customerId?: string;
  modelOfInterest?: string;
  /** Quote a lead directly; a customer is made when the quotation is booked. */
  lead?: { id: string; label: string };
  onClose?: () => void;
  /** Stay where the box was opened (e.g. the lead page) instead of opening the new quotation. One that could not be sent is opened, to send it another way. */
  onSaved?: (quotation: QuotationView) => void;
}) {
  const { can } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const executives = useSalesExecutives();
  const close = onClose ?? (() => router.push('/sales/quotations'));

  return (
    <Modal title="New quotation" description="On-road price for a customer" size="lg" onClose={close}>
      {can('bookings:write') ? (
        <QuotationForm
          customerId={customerId ?? params.get('customerId') ?? undefined}
          modelOfInterest={modelOfInterest}
          lead={lead}
          executives={executives}
          onCancel={close}
          onSaved={(q, unsent) => (onSaved && !unsent ? onSaved(q) : router.push(`/sales/quotations/${q.id}?created=1${unsent ? '&send=1' : ''}`))}
        />
      ) : (
        <Alert tone="error" title="Not allowed">
          Your role cannot create quotations.
        </Alert>
      )}
    </Modal>
  );
}
