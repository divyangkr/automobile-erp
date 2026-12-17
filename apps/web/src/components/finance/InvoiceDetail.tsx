'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { InvoiceDetail as Detail, Payment, PaymentMode } from '@erp/shared-types';
import { SegmentedBar } from '@/components/charts/SegmentedBar';
import { NEUTRAL, SERIES } from '@/components/charts/palette';
import { optional } from '@/components/crm/shared';
import { VehicleName } from '@/components/ui/Swatch';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent, EmptyState } from '@/components/ui/AsyncStates';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Code, type Column } from '@/components/ui/DataTable';
import { ActionBar } from '@/components/ui/ActionBar';
import { PhoneList } from '@/components/ui/PhoneList';
import { FieldGroup, RupeeField, SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { cancelInvoice, getInvoice, recordInvoicePayment } from '@/lib/api/finance';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday } from '@/lib/dashboard/date-range';
import { formatDate, formatShortDate, plural } from '@/lib/format';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { PAYMENT_MODE, PAYMENT_PURPOSE, labelOptions } from '@/lib/sales/labels';
import { PaymentReminder } from './PaymentReminder';
import { BookingLink, InvoiceStatusBadge, parseRupees, rupees, wholeRupees } from './shared';
import records from '@/components/ui/Records.module.css';
import sales from '@/components/sales/Sales.module.css';
import { Modal } from '@/components/ui/Modal';
import { NextStep } from '@/components/ui/NextStep';
import { PAYMENT_PHONE } from '@/components/sales/BookingPanels';
import styles from './Finance.module.css';

interface Notice {
  tone: 'success' | 'error' | 'info';
  text: string;
}

const PAYMENT_COLUMNS: Column<Payment>[] = [
  { key: 'date', header: 'Received', render: (p) => formatShortDate(p.receivedOn) },
  { key: 'purpose', header: 'For', render: (p) => PAYMENT_PURPOSE[p.purpose ?? 'payment'] },
  { key: 'mode', header: 'Mode', render: (p) => PAYMENT_MODE[p.mode] },
  { key: 'reference', header: 'Reference', render: (p) => (p.reference ? <Code>{p.reference}</Code> : <span className={records.muted}>—</span>) },
  { key: 'amount', header: 'Amount', align: 'right', render: (p) => rupees(p.amount) },
];

/** One invoice: details, amounts and tax in one card, payments received, and its actions beside the title. */
export function InvoiceDetail({ id, created = false }: { id: string; created?: boolean }) {
  const { can } = useAuth();
  const { state, reload } = useApiQuery((signal) => getInvoice(id, signal), [id], { keepData: true });
  const [notice, setNotice] = useState<Notice | undefined>(
    created ? { tone: 'success', text: 'Invoice created. Payments already made count towards it, and the registration is open in RTO.' } : undefined,
  );
  const [mode, setMode] = useState<'view' | 'payment' | 'cancel'>('view');

  const done = (next: Notice) => {
    setNotice(next);
    setMode('view');
    reload();
  };

  const notFound = state.status === 'error' && /not found/i.test(state.message);

  return (
    <>
      <Link href="/finance/invoices" className={records.back}>
        ← All invoices
      </Link>
      {notFound ? (
        <Alert tone="error" title="Invoice not found">
          There is no invoice with ID {id}.
        </Alert>
      ) : (
        <AsyncContent state={state} onRetry={reload} loadingLabel="Loading invoice…">
          {(i) => {
            const active = i.status === 'active';
            const canPay = can('payments:write') && active && i.outstanding > 0;
            const canCancel = can('invoices:write') && active && i.paymentStatus !== 'paid';
            const canRemind = can('payments:write') && active && i.outstanding > 0 && Boolean(i.customerPhone);
            return (
              <div className={records.stack}>
                <div className={records.titleRow}>
                  <h1 className={records.heading}>Invoice {i.invoiceNumber}</h1>
                  <InvoiceStatusBadge status={i.status} paymentStatus={i.paymentStatus} />
                  <span className={records.muted}>
                    {i.vehicleLabel} for {i.customerName}
                  </span>
                  {(canPay || canCancel || canRemind) && (
                    <ActionBar label="Invoice actions">
                      {canCancel && (
                        <Button variant="secondary" onClick={() => setMode('cancel')}>
                          Cancel invoice
                        </Button>
                      )}
                      {canRemind && (
                        <PaymentReminder phone={i.customerPhone!} customerName={i.customerName} amount={i.outstanding} subject={`invoice ${i.invoiceNumber} (${i.vehicleLabel})`} />
                      )}
                      {canPay && <Button onClick={() => setMode('payment')}>Record payment</Button>}
                    </ActionBar>
                  )}
                </div>

                {active && i.outstanding > 0 && (
                  <NextStep title={`Collect ${rupees(i.outstanding)}`} detail={`${rupees(i.received)} of ${rupees(i.totalAmount)} received`} />
                )}

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
                {i.status === 'cancelled' && (
                  <Alert tone="info" title="Invoice cancelled">
                    Cancelled{i.cancelledOn ? ` on ${formatDate(i.cancelledOn)}` : ''}: {i.cancellationReason ?? 'no reason recorded'}. It no longer counts in
                    the figures; payments stay with the booking.
                  </Alert>
                )}

                <Card title="Invoice details" tag="GST included">
                  <div className={records.columns}>
                    <div>
                      <InvoiceFacts invoice={i} />
                    </div>
                    <div>
                      <table className={sales.price}>
                        <caption className="visually-hidden">Invoice lines</caption>
                        <tbody>
                          {i.lines.map((line) => (
                            <tr key={line.label}>
                              <th scope="row">{line.label}</th>
                              <td className={line.amount < 0 ? sales.deduct : undefined}>
                                {line.amount < 0 ? '− ' : ''}
                                {rupees(Math.abs(line.amount))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <th scope="row">Invoice total</th>
                            <td>{rupees(i.totalAmount)}</td>
                          </tr>
                        </tfoot>
                      </table>
                      <ul className={styles.tax} aria-label="Tax">
                        <li>
                          Taxable <strong>{rupees(i.taxableAmount)}</strong>
                        </li>
                        <li>
                          GST {i.gstRate}% <strong>{rupees(i.gstAmount)}</strong>
                        </li>
                        <li>
                          Cess {i.cessRate}% <strong>{rupees(i.cessAmount)}</strong>
                        </li>
                      </ul>
                    </div>
                  </div>
                </Card>

                <Card
                  title="Payments"
                  tag={plural(i.payments.length, 'payment')}
                >
                  <div className={styles.payments}>
                    {active && (
                      <SegmentedBar
                        label="Invoice total"
                        segments={[
                          { key: 'received', label: 'received', value: i.received, colour: SERIES[0], display: rupees(i.received) },
                          { key: 'due', label: 'outstanding', value: i.outstanding, colour: NEUTRAL, display: rupees(i.outstanding) },
                        ]}
                      />
                    )}
                    {i.payments.length === 0 ? (
                      <EmptyState art="papers" title="No payments recorded" />
                    ) : (
                      <PhoneList phone={PAYMENT_PHONE} columns={PAYMENT_COLUMNS} rows={i.payments} shown={i.payments.length} getRowKey={(p) => p.id} label="Payments" />
                    )}
                  </div>
                </Card>

                {mode === 'payment' && (
                  <Modal title="Record a payment" description={`Invoice ${i.invoiceNumber} · outstanding ${rupees(i.outstanding)}`} onClose={() => setMode('view')}>
                    <PaymentForm invoice={i} onCancel={() => setMode('view')} onSaved={(text) => done({ tone: 'success', text })} />
                  </Modal>
                )}
                {mode === 'cancel' && (
                  <Modal title={`Cancel invoice ${i.invoiceNumber}`} onClose={() => setMode('view')}>
                    <CancelForm
                      invoice={i}
                      onCancel={() => setMode('view')}
                      onCancelled={() => done({ tone: 'info', text: `Invoice ${i.invoiceNumber} cancelled. The booking can be invoiced again.` })}
                    />
                  </Modal>
                )}
              </div>
            );
          }}
        </AsyncContent>
      )}
    </>
  );
}

function InvoiceFacts({ invoice: i }: { invoice: Detail }) {
  return (
    <dl className={records.details}>
      <div>
        <dt>Invoice date</dt>
        <dd>{formatDate(i.invoiceDate)}</dd>
      </div>
      <div>
        <dt>Customer</dt>
        <dd>
          <Link href={`/crm/customers/${i.customerId}`} className={records.link}>
            {i.customerName}
          </Link>
          {i.customerPhone ? ` · ${i.customerPhone}` : ''}
        </dd>
      </div>
      <div>
        <dt>Booking</dt>
        <dd>
          <BookingLink id={i.bookingId} reference={i.bookingReference} />
        </dd>
      </div>
      <div>
        <dt>Vehicle</dt>
        <dd>
          <VehicleName label={i.vehicleLabel} />
        </dd>
      </div>
      <div>
        <dt>VIN</dt>
        <dd>
          {i.vin ? (
            <Link href={`/inventory/stock/${i.vehicleId}`} className={records.link}>
              <Code>{i.vin}</Code>
            </Link>
          ) : (
            i.vehicleId
          )}
        </dd>
      </div>
      {i.notes && (
        <div className={records.wide}>
          <dt>Notes</dt>
          <dd>{i.notes}</dd>
        </div>
      )}
    </dl>
  );
}

/** A payment against an invoice; also opened from the Finance to-do list. */
export function PaymentForm({ invoice, onSaved, onCancel }: { invoice: Pick<Detail, 'id' | 'outstanding'>; onSaved: (text: string) => void; onCancel: () => void }) {
  const [initialValues] = useState(() => ({ amount: String(invoice.outstanding), mode: 'bank_transfer', receivedOn: localToday(), reference: '' }));
  const form = useForm({
    initialValues,
    rules: {
      amount: [
        rules.required('Amount'),
        wholeRupees('Amount'),
        (v) => ((parseRupees(v) ?? 0) <= invoice.outstanding ? undefined : `The amount is more than the outstanding balance of ${rupees(invoice.outstanding)}`),
      ],
      mode: [rules.required('Mode')],
      receivedOn: [rules.required('Received date')],
    },
    onSubmit: async (values) => {
      const amount = parseRupees(values.amount) ?? 0;
      await recordInvoicePayment({
        invoiceId: invoice.id,
        amount,
        mode: values.mode as PaymentMode,
        receivedOn: values.receivedOn,
        reference: optional(values.reference),
      });
      const left = invoice.outstanding - amount;
      onSaved(`${rupees(amount)} recorded. ${left > 0 ? `Outstanding now ${rupees(left)}.` : 'The invoice is paid in full.'}`);
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        <FieldGroup title="Payment">
          <RupeeField label="Amount (₹)" required hint={`Outstanding ${rupees(invoice.outstanding)}`} {...form.field('amount')} />
          <SelectField label="Mode" required options={labelOptions(PAYMENT_MODE)} {...form.field('mode')} />
        </FieldGroup>
        <FieldGroup title="Receipt">
          <TextField label="Received on" type="date" required max={localToday()} {...form.field('receivedOn')} />
          <TextField label="Transaction reference" maxLength={100} placeholder="UTR, cheque or receipt number" {...form.field('reference')} />
        </FieldGroup>
      </div>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Record payment
        </Button>
      </div>
    </form>
  );
}

function CancelForm({ invoice, onCancelled, onCancel }: { invoice: Detail; onCancelled: () => void; onCancel: () => void }) {
  const [initialValues] = useState({ reason: '' });
  const form = useForm({
    initialValues,
    rules: { reason: [rules.required('Reason'), rules.minLength('Reason', 3)] },
    onSubmit: async (values) => {
      await cancelInvoice(invoice.id, values.reason.trim());
      onCancelled();
    },
  });
  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <Alert tone="warning">
        It stays on record as cancelled. Payments stay with the booking.
      </Alert>
      <TextAreaField label="Reason" required maxLength={500} placeholder="e.g. Raised with the wrong price" {...form.field('reason')} />
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Keep invoice
        </Button>
        <Button type="submit" variant="danger" loading={form.submitting}>
          Cancel invoice
        </Button>
      </div>
    </form>
  );
}
