'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { RegistrationCandidate, RegistrationType } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { FieldGroup, RupeeField, SelectField, TextField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { createRegistration, listRegistrationCandidates } from '@/lib/api/registrations';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { REGISTRATION_TYPE } from '@/lib/registrations/labels';
import { BOOKING_STATUS, labelOptions } from '@/lib/sales/labels';
import records from '@/components/ui/Records.module.css';

export const DEFAULT_RTO_OFFICE = 'MH-12 Pune';
const optional = (value: string) => value.trim() || undefined;

/** Starts a registration for a booking; the customer and vehicle come from the booking's records. */
export function NewRegistration({ bookingId, onClose }: { bookingId?: string; onClose: () => void }) {
  const candidates = useApiQuery((signal) => listRegistrationCandidates(signal), []);
  return (
    <Modal title="New registration" description="For an allocated or delivered booking" size="lg" onClose={onClose}>
      <AsyncContent
        state={candidates.state}
        onRetry={candidates.reload}
        loadingLabel="Loading bookings…"
        isEmpty={(rows) => rows.length === 0}
        empty={<EmptyState art="papers" title="No bookings to register">Every allocated or delivered booking already has a registration.</EmptyState>}
      >
        {(rows) => <RegistrationForm candidates={rows} bookingId={rows.some((c) => c.bookingId === bookingId) ? bookingId : undefined} onClose={onClose} />}
      </AsyncContent>
    </Modal>
  );
}

function RegistrationForm({ candidates, bookingId, onClose }: { candidates: RegistrationCandidate[]; bookingId?: string; onClose: () => void }) {
  const router = useRouter();
  const first = bookingId ?? (candidates.length === 1 ? candidates[0].bookingId : '');
  const [initialValues] = useState({
    bookingId: first,
    rtoOffice: DEFAULT_RTO_OFFICE,
    registrationType: 'permanent',
    hypothecatedTo: '',
    insurer: '',
    policyNumber: '',
    policyValidFrom: '',
    policyValidTo: '',
    feeAmount: String(candidates.find((c) => c.bookingId === first)?.registrationCharges ?? ''),
  });
  const form = useForm({
    initialValues,
    rules: {
      bookingId: [rules.required('Booking')],
      rtoOffice: [rules.required('RTO office')],
    },
    onSubmit: async (values) => {
      const created = await createRegistration({
        bookingId: values.bookingId,
        rtoOffice: values.rtoOffice.trim(),
        registrationType: values.registrationType as RegistrationType,
        hypothecatedTo: optional(values.hypothecatedTo),
        insurer: optional(values.insurer),
        policyNumber: optional(values.policyNumber),
        policyValidFrom: optional(values.policyValidFrom),
        policyValidTo: optional(values.policyValidTo),
        feeAmount: values.feeAmount.trim() ? Number(values.feeAmount) : undefined,
      });
      router.push(`/rto/${created.id}?created=1`);
    },
  });
  const chosen = candidates.find((c) => c.bookingId === form.values.bookingId);

  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <SelectField
        label="Booking"
        required
        placeholder="Choose a booking"
        options={candidates.map((c) => ({ value: c.bookingId, label: `${c.bookingReference} · ${c.customerName} · ${c.model} ${c.variant}` }))}
        {...form.field('bookingId')}
        onChange={(event) => {
          form.setValue('bookingId', event.target.value);
          const picked = candidates.find((c) => c.bookingId === event.target.value);
          if (picked) form.setValue('feeAmount', String(picked.registrationCharges));
        }}
      />
      {chosen && (
        <dl className={records.details}>
          <div>
            <dt>Customer</dt>
            <dd>
              {chosen.customerName} · {chosen.customerPhone}
            </dd>
          </div>
          <div>
            <dt>Vehicle</dt>
            <dd>
              {chosen.model} {chosen.variant} · {chosen.colour}
            </dd>
          </div>
          <div>
            <dt>VIN</dt>
            <dd>{chosen.vin}</dd>
          </div>
          <div>
            <dt>Booking</dt>
            <dd>{BOOKING_STATUS[chosen.bookingStatus].label}</dd>
          </div>
        </dl>
      )}
      <div className={records.formGrid}>
        <FieldGroup title="Application">
          <TextField label="RTO office" required maxLength={60} {...form.field('rtoOffice')} />
          <SelectField label="Registration type" options={labelOptions(REGISTRATION_TYPE)} {...form.field('registrationType')} />
          <TextField label="Financier" hint="Only for a car on a loan" maxLength={100} {...form.field('hypothecatedTo')} />
          <RupeeField label="Government fees (₹)" hint="Road tax and registration" {...form.field('feeAmount')} />
        </FieldGroup>
        <FieldGroup title="Insurance">
          <TextField label="Insurer" maxLength={100} {...form.field('insurer')} />
          <TextField label="Policy number" maxLength={40} {...form.field('policyNumber')} />
          <TextField label="Policy start" type="date" {...form.field('policyValidFrom')} />
          <TextField label="Policy end" type="date" min={form.values.policyValidFrom || undefined} {...form.field('policyValidTo')} />
        </FieldGroup>
      </div>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onClose} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Start registration
        </Button>
      </div>
    </form>
  );
}
