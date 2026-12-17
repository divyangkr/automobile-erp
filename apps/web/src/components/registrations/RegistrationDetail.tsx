'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import type { CustomerUpdateKind, RegistrationDetail as Detail, RegistrationDocument, RegistrationType, RtoRemark } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { CopyButton } from '@/components/ui/CopyButton';
import { Code } from '@/components/ui/DataTable';
import { FoldCard } from '@/components/ui/FoldCard';
import { FieldGroup, RupeeField, SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { NextStep } from '@/components/ui/NextStep';
import { RowMenu } from '@/components/ui/RowMenu';
import { errorMessage } from '@/lib/api/client';
import {
  addRemark,
  allotNumber,
  deleteRegistration,
  getRegistration,
  getRegistrationIntegration,
  recordCustomerUpdate,
  recordDecision,
  recordRc,
  resolveRemark,
  setChecklistItem,
  submitRegistration,
  updateRegistration,
} from '@/lib/api/registrations';
import { useAuth } from '@/lib/auth/AuthProvider';
import { localToday } from '@/lib/dashboard/date-range';
import { formatDate, formatNumber, formatShortDate, plural } from '@/lib/format';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import {
  customerMessage,
  dueCustomerUpdate,
  FEE_STATUS,
  formatPlate,
  REGISTRATION_DOCUMENT,
  REGISTRATION_EVENT,
  REGISTRATION_TYPE,
  whatsAppLink,
} from '@/lib/registrations/labels';
import { BOOKING_STATUS, labelOptions } from '@/lib/sales/labels';
import { RegistrationCar, StageBadge } from './RegistrationsView';
import { JourneyTrack } from '@/components/charts/JourneyTrack';
import { SegmentedBar } from '@/components/charts/SegmentedBar';
import { NEUTRAL, STATUS } from '@/components/charts/palette';
import records from '@/components/ui/Records.module.css';
import sales from '@/components/sales/Sales.module.css';
import styles from './Registrations.module.css';

interface Notice {
  tone: 'success' | 'error' | 'info';
  text: string;
}

type Dialog =
  | { kind: 'edit' }
  | { kind: 'submit' }
  | { kind: 'decision' }
  | { kind: 'remark' }
  | { kind: 'resolve'; remark: RtoRemark }
  | { kind: 'number' }
  | { kind: 'rc'; stage: 'generated' | 'received' };

interface DialogProps {
  reg: Detail;
  onClose: () => void;
  onDone: (text: string) => void;
}

const rupees = (amount: number) => `₹${formatNumber(amount)}`;
const optional = (value: string) => value.trim() || undefined;
const nullable = (value: string) => value.trim() || null;
const open = (r: Detail) => r.status === 'preparing' || r.status === 'rejected';

/**
 * One registration. The card for the current step comes first (documents, then the application, then the number and
 * RC); finished steps fold away below it, empty ones are left out, and the customer and vehicle stay at the side.
 */
export function RegistrationDetail({ id, created = false }: { id: string; created?: boolean }) {
  const confirm = useConfirm();
  const { can } = useAuth();
  const router = useRouter();
  const canWrite = can('bookings:write');
  const { state, reload } = useApiQuery((signal) => getRegistration(id, signal), [id], { keepData: true });
  const integration = useApiQuery((signal) => getRegistrationIntegration(signal), []);
  const [dialog, setDialog] = useState<Dialog>();
  const [notice, setNotice] = useState<Notice | undefined>(
    created ? { tone: 'success', text: 'Registration started. Tick the documents as you collect them.' } : undefined,
  );
  const [busy, setBusy] = useState<string>();
  // A ticked box shows at once; the saved record replaces it when it reloads.
  const [ticked, setTicked] = useState<Partial<Record<RegistrationDocument, boolean>>>({});

  const done = (text: string) => {
    setNotice({ tone: 'success', text });
    setDialog(undefined);
    reload();
  };

  const tick = async (key: RegistrationDocument, checked: boolean) => {
    setBusy(key);
    setTicked((previous) => ({ ...previous, [key]: checked }));
    try {
      await setChecklistItem(id, key, checked);
      setNotice(undefined);
      reload();
    } catch (error) {
      setTicked((previous) => ({ ...previous, [key]: undefined }));
      setNotice({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(undefined);
    }
  };

  const told = async (r: Detail, kind: CustomerUpdateKind) => {
    setBusy('told');
    try {
      await recordCustomerUpdate(r.id, kind);
      done('Recorded: the customer has been told.');
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(undefined);
    }
  };

  const remove = async (r: Detail) => {
    if (!(await confirm({ title: `Delete the registration for ${r.bookingReference}?`, message: 'The checklist and details are removed. This cannot be undone.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    setBusy('delete');
    try {
      await deleteRegistration(r.id);
      router.push('/rto');
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
      setBusy(undefined);
    }
  };

  const notFound = state.status === 'error' && /not found/i.test(state.message);
  const vahan = integration.state.status === 'success' ? integration.state.data.vahan : undefined;

  return (
    <>
      <Link href="/rto" className={records.back}>
        ← Registrations
      </Link>
      {notFound ? (
        <Alert tone="error" title="Registration not found">
          There is no registration with ID {id}. It may have been deleted.
        </Alert>
      ) : (
        <AsyncContent state={state} onRetry={reload} loadingLabel="Loading registration…">
          {(r) => {
            const documents = r.checklist.filter((i) => i.key !== 'form_34' || r.hypothecatedTo);
            const missing = r.checklistTotal - r.checklistDone;
            // While the application is being prepared, the documents are the work: shown first and outlined.
            const focusDocs = open(r) && missing > 0;
            const checklist = (
              <div className={records.form}>
              <SegmentedBar
                label="Documents"
                legend={false}
                segments={[
                  { key: 'collected', label: 'collected', value: r.checklistDone, colour: STATUS.good },
                  { key: 'missing', label: 'missing', value: missing, colour: NEUTRAL },
                ]}
              />
              <ul className={records.list}>
                {documents.map((item) => {
                  const doc = REGISTRATION_DOCUMENT[item.key];
                  const locked = !canWrite || Boolean(busy) || (item.done && !open(r));
                  const checked = ticked[item.key] ?? item.done;
                  return (
                    <li key={item.key} className={records.listItem} style={{ paddingInline: 0 }}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        className={sales.checkButton}
                        disabled={locked}
                        onClick={() => void tick(item.key, !checked)}
                      >
                        <span className={`${sales.checkMark} ${checked ? sales.done : sales.pending}`} aria-hidden="true">
                          {checked ? '✓' : ''}
                        </span>
                        <span className={checked ? undefined : sales.missing}>
                          {doc.label}
                          <span className={records.secondary}> · {doc.hint}</span>
                        </span>
                      </button>
                      {item.doneOn && <span className={records.muted} style={{ flexShrink: 0 }}>{formatDate(item.doneOn)}</span>}
                    </li>
                  );
                })}
              </ul>
              </div>
            );
            const checklistCard = open(r) ? (
              <div className={focusDocs ? sales.focus : undefined}>
                <Card
                  title="Document checklist"
                  tag={[`${r.checklistDone} of ${r.checklistTotal}`, missing > 0 && { label: `${missing} missing`, tone: 'warning' }]}
                >
                  {checklist}
                  {canWrite && !r.hypothecatedTo && <p className={`${records.muted} ${styles.footnote}`}>Car on a loan? Add the financier under Edit.</p>}
                </Card>
              </div>
            ) : (
              <FoldCard title="Document checklist" tag={`${r.checklistDone} of ${r.checklistTotal}`}>
                {checklist}
              </FoldCard>
            );

            const application = (
              <>
                <Facts
                  facts={[
                    ['VAHAN application no.', r.applicationNumber && <Copyable value={r.applicationNumber} what="application number" />],
                    ['Submitted', r.submittedOn && formatDate(r.submittedOn)],
                    [r.status === 'rejected' ? 'Rejected' : 'Approved', r.decidedOn && formatDate(r.decidedOn)],
                    ['RTO office', r.rtoOffice],
                    ['Type', REGISTRATION_TYPE[r.registrationType]],
                    ['Financier', r.hypothecatedTo],
                    ['Government fees', r.feeAmount !== undefined && rupees(r.feeAmount)],
                    [
                      'Fee payment',
                      r.feeAmount !== undefined && (
                        <>
                          <Badge tone={FEE_STATUS[r.feeStatus].tone}>{FEE_STATUS[r.feeStatus].label}</Badge>
                          {r.feePaidOn && ` ${formatDate(r.feePaidOn)}`}
                        </>
                      ),
                    ],
                    ['Receipt', r.feeReceipt],
                    ['Insurer', r.insurer],
                    ['Policy number', r.policyNumber],
                    ['Policy period', r.policyValidFrom && `${formatDate(r.policyValidFrom)}${r.policyValidTo ? ` to ${formatDate(r.policyValidTo)}` : ''}`],
                  ]}
                />
                <p className={`${records.muted} ${styles.footnote}`}>{vahan?.message ?? 'Not connected to VAHAN.'}</p>
              </>
            );
            const applicationCard = r.registrationNumber ? (
              <FoldCard title="RTO application">{application}</FoldCard>
            ) : (
              <Card title="RTO application">{application}</Card>
            );

            const numberCard = r.registrationNumber && (
              <Card title="Number and RC">
                <Facts
                  facts={[
                    ['Registration no.', <Copyable key="number" value={formatPlate(r.registrationNumber)} what="registration number" />],
                    ['Allotted', r.numberAllottedOn && formatDate(r.numberAllottedOn)],
                    ['RC generated', r.rcGeneratedOn && formatDate(r.rcGeneratedOn)],
                    ['RC received', r.rcReceivedOn && formatDate(r.rcReceivedOn)],
                    ['Customer told', r.customerUpdates?.map((u) => `${u.kind === 'rc' ? 'RC' : 'Number'} ${formatShortDate(u.on)}`).join(' · ')],
                  ]}
                />
              </Card>
            );

            const remarksCard = r.remarks.length > 0 && (
              <Card
                title="RTO remarks"
                tag={r.openObjections > 0 ? { label: `${r.openObjections} open`, tone: 'danger' } : undefined}
                actions={canWrite ? <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'remark' })}>Add remark</Button> : undefined}
                flush
              >
                <ul className={records.list}>
                {r.remarks.map((m) => (
                  <li key={m.id} className={records.listItem}>
                    <span>
                      {m.objection && (
                        <>
                          <Badge tone={m.resolvedOn ? 'success' : 'danger'}>{m.resolvedOn ? 'Resolved' : 'Objection'}</Badge>{' '}
                        </>
                      )}
                      {m.text}
                      <span className={records.secondary}>
                        {' '}
                        · {formatDate(m.recordedOn)}
                        {m.resolvedOn && ` · resolved ${formatDate(m.resolvedOn)}`}
                      </span>
                    </span>
                    {canWrite && m.objection && !m.resolvedOn && (
                      <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'resolve', remark: m })} aria-label={`Resolve: ${m.text}`}>
                        Resolve
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              </Card>
            );
            const update = canWrite ? dueCustomerUpdate(r) : undefined;

            return (
              <div className={records.stack}>
                <div className={records.titleRow}>
                  <h1 className={records.heading}>Registration {r.booking.reference}</h1>
                  {r.registrationNumber && (
                    <span className={styles.plate} title="Registration number">
                      <span className="visually-hidden">Registration number </span>
                      {formatPlate(r.registrationNumber)}
                    </span>
                  )}
                  <StageBadge reg={r} />
                  <span className={records.muted}>
                    {r.model} {r.variant} for {r.customerName}
                  </span>
                  <div className={records.titleActions}>
                    {canWrite && (
                      <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'edit' })} disabled={Boolean(busy)}>
                        Edit
                      </Button>
                    )}
                    <RowMenu
                      label={`More actions for ${r.id}`}
                      disabled={Boolean(busy)}
                      items={[
                        canWrite && r.status !== 'preparing' && r.remarks.length === 0 && { label: 'Add RTO remark', onSelect: () => setDialog({ kind: 'remark' }) },
                        canWrite && Boolean(r.registrationNumber) && !r.rcGeneratedOn && { label: 'Change registration number', onSelect: () => setDialog({ kind: 'number' }) },
                        can('bookings:delete') && r.status === 'preparing' && { label: 'Delete', onSelect: () => void remove(r), danger: true },
                      ]}
                    />
                  </div>
                </div>

                {canWrite && nextStep(r, setDialog)}
                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
                {r.status === 'rejected' && (
                  <Alert tone="error" title="Rejected by the RTO">
                    {r.history.filter((h) => h.kind === 'rejected').at(-1)?.note ?? 'See the RTO remarks.'} Fix the documents and submit again.
                  </Alert>
                )}

                {r.status !== 'rejected' && <RegistrationJourneyCard reg={r} />}

                <div className={styles.layout}>
                  <div className={styles.main}>
                    {update && <TellCustomer key={update} reg={r} kind={update} busy={busy === 'told'} onTold={() => void told(r, update)} />}
                    {open(r) ? (
                      <>
                        {r.status === 'rejected' && remarksCard}
                        {checklistCard}
                        {applicationCard}
                      </>
                    ) : (
                      <>
                        {r.openObjections > 0 && remarksCard}
                        {numberCard}
                        {applicationCard}
                        {r.openObjections === 0 && remarksCard}
                        {checklistCard}
                      </>
                    )}
                    {r.notes && (
                      <Card title="Notes">
                        <p style={{ margin: 0, whiteSpace: 'pre-line' }}>{r.notes}</p>
                      </Card>
                    )}
                    <FoldCard title="History" tag={plural(r.history.length, 'step')} flush>
                      <ul className={records.list}>
                      {[...r.history].reverse().map((h, index) => (
                        <li key={index} className={records.listItem}>
                          <span>
                            {REGISTRATION_EVENT[h.kind]}
                            {h.note && <span className={records.secondary}> · {h.note}</span>}
                          </span>
                          <span className={records.muted} style={{ flexShrink: 0 }}>
                            {formatDate(h.on)}
                            {h.source === 'vahan' ? ' · VAHAN' : h.by ? ` · ${h.by}` : ''}
                          </span>
                        </li>
                      ))}
                      </ul>
                    </FoldCard>
                  </div>
                  <CustomerVehicleCard reg={r} />
                </div>

                {dialog?.kind === 'edit' && <EditDialog reg={r} onClose={() => setDialog(undefined)} onDone={done} />}
                {dialog?.kind === 'submit' && <SubmitDialog reg={r} onClose={() => setDialog(undefined)} onDone={done} />}
                {dialog?.kind === 'decision' && <DecisionDialog reg={r} onClose={() => setDialog(undefined)} onDone={done} />}
                {dialog?.kind === 'remark' && <RemarkDialog reg={r} onClose={() => setDialog(undefined)} onDone={done} />}
                {dialog?.kind === 'resolve' && <ResolveDialog reg={r} remark={dialog.remark} onClose={() => setDialog(undefined)} onDone={done} />}
                {dialog?.kind === 'number' && <NumberDialog reg={r} onClose={() => setDialog(undefined)} onDone={done} />}
                {dialog?.kind === 'rc' && <RcDialog reg={r} stage={dialog.stage} onClose={() => setDialog(undefined)} onDone={done} />}
              </div>
            );
          }}
        </AsyncContent>
      )}
    </>
  );
}

/** Label and value pairs; those without a value are left out. */
function Facts({ facts, stacked = false }: { facts: [label: string, value: ReactNode][]; stacked?: boolean }) {
  return (
    <dl className={stacked ? styles.facts : records.details}>
      {facts
        .filter(([, value]) => Boolean(value))
        .map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** A number staff type again elsewhere (VAHAN, the insurer), with a copy button. */
function Copyable({ value, what, href }: { value: string; what: string; href?: string }) {
  return (
    <span className={styles.copyable}>
      {href ? (
        <Link href={href} className={records.link}>
          <Code>{value}</Code>
        </Link>
      ) : (
        <Code>{value}</Code>
      )}
      <CopyButton value={value} what={what} />
    </span>
  );
}

/** Beside the work: who and which car, with the numbers VAHAN asks for ready to copy. */
function CustomerVehicleCard({ reg: r }: { reg: Detail }) {
  return (
    <aside className={styles.side}>
      <Card title="Customer and vehicle">
        <Facts
          stacked
          facts={[
            ['Customer', r.customer.fullName],
            ['Phone', r.customer.phone && <Copyable value={r.customer.phone} what="phone number" />],
            ['Address', [r.customer.address, r.customer.city].filter(Boolean).join(', ')],
            ['Vehicle', `${r.vehicle.model} ${r.vehicle.variant} · ${r.vehicle.colour}`],
            ['Maker', r.vehicle.manufacturer],
            ['VIN', r.vehicle.vin && <Copyable value={r.vehicle.vin} what="VIN" href={`/inventory/stock/${r.vehicle.id}`} />],
            ['Engine number', r.vehicle.engineNumber && <Copyable value={r.vehicle.engineNumber} what="engine number" />],
            [
              'Booking',
              <span key="booking">
                <Link href={`/sales/bookings/${r.booking.id}`} className={records.link}>
                  {r.booking.reference}
                </Link>{' '}
                · {BOOKING_STATUS[r.booking.status].label}
              </span>,
            ],
            ['Invoice', r.invoice ? `${r.invoice.invoiceNumber} · ${formatDate(r.invoice.invoiceDate)}` : 'Not invoiced yet'],
          ]}
        />
      </Card>
    </aside>
  );
}

/** A message for the customer, ready to send by hand: the number once allotted, the RC once it arrives. */
function TellCustomer({ reg: r, kind, busy, onTold }: { reg: Detail; kind: CustomerUpdateKind; busy: boolean; onTold: () => void }) {
  const message = customerMessage(r, kind);
  const whatsApp = whatsAppLink(r.customer.phone, message);
  return (
    <Card title="Tell the customer" tag={kind === 'rc' ? 'RC has arrived' : 'Number allotted'}>
      <p className={styles.message}>{message}</p>
      <div className={styles.messageActions}>
        {whatsApp && (
          <a className={styles.whatsApp} href={whatsApp} target="_blank" rel="noopener noreferrer">
            Open in WhatsApp
          </a>
        )}
        <CopyButton value={message} what="message" label="Copy message" />
        <Button size="sm" variant="secondary" onClick={onTold} loading={busy}>
          Mark as told
        </Button>
      </div>
    </Card>
  );
}

/** The registration's road: documents, submission, approval, number, then the RC. */
function RegistrationJourneyCard({ reg: r }: { reg: Detail }) {
  const day = (date?: string) => (date ? formatShortDate(date) : undefined);
  const submitted = r.status !== 'preparing';
  return (
    <Card>
      <JourneyTrack
        label="Registration progress"
        steps={[
          { label: 'Documents', done: true, note: `${r.checklistDone} of ${r.checklistTotal}` },
          { label: 'Submitted', done: submitted, note: day(r.submittedOn) },
          { label: 'Approved', done: r.status === 'approved', note: day(r.status === 'approved' ? r.decidedOn : undefined) },
          { label: 'Number', done: Boolean(r.registrationNumber), note: r.registrationNumber ? formatPlate(r.registrationNumber) : undefined },
          { label: 'RC received', done: Boolean(r.rcReceivedOn), note: day(r.rcReceivedOn) ?? (r.rcGeneratedOn ? `Generated ${formatShortDate(r.rcGeneratedOn)}` : undefined) },
        ]}
        marker={<RegistrationCar reg={r} width={44} />}
        late={r.openObjections > 0 ? plural(r.openObjections, 'objection') : undefined}
      />
    </Card>
  );
}

function nextStep(r: Detail, show: (d: Dialog) => void) {
  const late = r.stuck ? `No progress for ${plural(r.daysWaiting, 'day')}` : undefined;
  if (open(r)) {
    const left = r.checklistTotal - r.checklistDone;
    if (left > 0 || !r.policyNumber) {
      const parts = [left > 0 && `${left} of ${r.checklistTotal} documents to tick`, !r.policyNumber && 'insurance policy to record'].filter(Boolean);
      return (
        <NextStep late={late} title={r.status === 'rejected' ? 'Fix the documents' : 'Complete the checklist'} detail={parts.join(' · ')}>
          {!r.policyNumber && <Button onClick={() => show({ kind: 'edit' })}>Add insurance</Button>}
        </NextStep>
      );
    }
    return (
      <NextStep late={late} title={r.status === 'rejected' ? 'Submit the application again' : 'Submit the application on VAHAN'} detail="Approved and numbered at once while VAHAN is not connected">
        <Button onClick={() => show({ kind: 'submit' })}>Record submission</Button>
      </NextStep>
    );
  }
  if (r.status === 'submitted' || r.status === 'pending') {
    return (
      <NextStep
        late={late}
        title={r.openObjections > 0 ? 'Resolve the RTO objection' : "Record the RTO's response"}
        detail={r.openObjections > 0 ? 'Then record the approval' : `Application ${r.applicationNumber} · submitted ${formatDate(r.submittedOn as string)}`}
      >
        <Button onClick={() => show({ kind: 'decision' })}>Record response</Button>
      </NextStep>
    );
  }
  if (r.stage === 'approved') {
    return (
      <NextStep late={late} title="Record the registration number" detail={`Approved ${formatDate(r.decidedOn as string)}`}>
        <Button onClick={() => show({ kind: 'number' })}>Record number</Button>
      </NextStep>
    );
  }
  if (r.stage === 'number_allotted') {
    return (
      <NextStep late={late} title="Record the RC when it is generated" detail={formatPlate(r.registrationNumber as string)}>
        <Button onClick={() => show({ kind: 'rc', stage: 'generated' })}>RC generated</Button>
      </NextStep>
    );
  }
  if (r.stage === 'rc_generated') {
    return (
      <NextStep late={late} title="Receive the RC" detail="Then hand it to the customer">
        <Button onClick={() => show({ kind: 'rc', stage: 'received' })}>RC received</Button>
      </NextStep>
    );
  }
  return null;
}

function FormButtons({ onClose, submitting, label }: { onClose: () => void; submitting: boolean; label: string }) {
  return (
    <div className={records.formActions}>
      <Button variant="secondary" onClick={onClose} disabled={submitting}>
        Cancel
      </Button>
      <Button type="submit" loading={submitting}>
        {label}
      </Button>
    </div>
  );
}

function EditDialog({ reg, onClose, onDone }: DialogProps) {
  const today = localToday();
  const locked = !open(reg);
  const [initialValues] = useState({
    rtoOffice: reg.rtoOffice,
    registrationType: reg.registrationType as string,
    hypothecatedTo: reg.hypothecatedTo ?? '',
    insurer: reg.insurer ?? '',
    policyNumber: reg.policyNumber ?? '',
    policyValidFrom: reg.policyValidFrom ?? '',
    policyValidTo: reg.policyValidTo ?? '',
    feeAmount: reg.feeAmount !== undefined ? String(reg.feeAmount) : '',
    feePaidOn: reg.feePaidOn ?? '',
    feeReceipt: reg.feeReceipt ?? '',
    notes: reg.notes ?? '',
  });
  const form = useForm({
    initialValues,
    rules: { rtoOffice: [rules.required('RTO office')] },
    onSubmit: async (values) => {
      await updateRegistration(reg.id, {
        ...(locked
          ? {}
          : { rtoOffice: values.rtoOffice.trim(), registrationType: values.registrationType as RegistrationType, hypothecatedTo: nullable(values.hypothecatedTo) }),
        insurer: nullable(values.insurer),
        policyNumber: nullable(values.policyNumber),
        policyValidFrom: nullable(values.policyValidFrom),
        policyValidTo: nullable(values.policyValidTo),
        feeAmount: values.feeAmount.trim() ? Number(values.feeAmount) : null,
        feePaidOn: nullable(values.feePaidOn),
        feeReceipt: nullable(values.feeReceipt),
        notes: nullable(values.notes),
      });
      onDone('Registration saved.');
    },
  });
  return (
    <Modal title="Edit registration" description={`${reg.bookingReference} · ${reg.customerName}`} size="lg" onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <div className={records.formGrid}>
          <FieldGroup title="Application">
            <TextField label="RTO office" required maxLength={60} disabled={locked} {...form.field('rtoOffice')} />
            <SelectField label="Registration type" options={labelOptions(REGISTRATION_TYPE)} disabled={locked} {...form.field('registrationType')} />
            <TextField label="Financier" hint={locked ? 'Fixed once submitted' : 'Only for a car on a loan'} maxLength={100} disabled={locked} {...form.field('hypothecatedTo')} />
          </FieldGroup>
          <FieldGroup title="Insurance">
            <TextField label="Insurer" maxLength={100} {...form.field('insurer')} />
            <TextField label="Policy number" maxLength={40} {...form.field('policyNumber')} />
            <TextField label="Policy start" type="date" {...form.field('policyValidFrom')} />
            <TextField label="Policy end" type="date" min={form.values.policyValidFrom || undefined} {...form.field('policyValidTo')} />
          </FieldGroup>
          <FieldGroup title="Government fees">
            <RupeeField label="Fees (₹)" hint="Road tax and registration" {...form.field('feeAmount')} />
            <TextField label="Paid on" type="date" max={today} {...form.field('feePaidOn')} />
            <TextField label="Receipt number" maxLength={60} {...form.field('feeReceipt')} />
          </FieldGroup>
        </div>
        <TextAreaField label="Notes" maxLength={1000} {...form.field('notes')} />
        <FormButtons onClose={onClose} submitting={form.submitting} label="Save" />
      </form>
    </Modal>
  );
}

function SubmitDialog({ reg, onClose, onDone }: DialogProps) {
  const today = localToday();
  const [initialValues] = useState({ applicationNumber: reg.applicationNumber ?? '', submittedOn: today });
  const form = useForm({
    initialValues,
    rules: { applicationNumber: [rules.required('VAHAN application number')], submittedOn: [rules.required('Submitted on')] },
    onSubmit: async (values) => {
      const updated = await submitRegistration(reg.id, { applicationNumber: values.applicationNumber.trim(), submittedOn: values.submittedOn });
      onDone(
        updated.registrationNumber
          ? `Application submitted and approved; number ${formatPlate(updated.registrationNumber)} allotted.`
          : updated.status === 'approved'
            ? 'Application submitted and approved. Record the registration number when it is allotted.'
            : 'Application recorded as submitted.',
      );
    },
  });
  return (
    <Modal title="Record submission" description={`${reg.bookingReference} · ${reg.rtoOffice}`} onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <div className={records.formGrid}>
          <TextField label="VAHAN application number" required maxLength={30} {...form.field('applicationNumber')} />
          <TextField label="Submitted on" type="date" required max={today} {...form.field('submittedOn')} />
        </div>
        <FormButtons onClose={onClose} submitting={form.submitting} label="Save" />
      </form>
    </Modal>
  );
}

function DecisionDialog({ reg, onClose, onDone }: DialogProps) {
  const today = localToday();
  const choices = [
    reg.status !== 'pending' && { value: 'pending', label: 'Pending (with the RTO)' },
    reg.openObjections === 0 && { value: 'approved', label: 'Approved' },
    { value: 'rejected', label: 'Rejected' },
  ].filter((c): c is { value: string; label: string } => Boolean(c));
  const [initialValues] = useState({ status: choices[0].value, on: today, note: '' });
  const form = useForm({
    initialValues,
    rules: {
      status: [rules.required('RTO status')],
      on: [rules.required('Date')],
    },
    onSubmit: async (values) => {
      await recordDecision(reg.id, { status: values.status as 'pending' | 'approved' | 'rejected', on: values.on, note: optional(values.note) });
      onDone(values.status === 'approved' ? 'Approval recorded. Record the registration number when it is allotted.' : 'RTO response recorded.');
    },
  });
  return (
    <Modal title="Record RTO response" description={`Application ${reg.applicationNumber}`} onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        {reg.openObjections > 0 && <Alert tone="info">Resolve the open objection before recording approval.</Alert>}
        <div className={records.formGrid}>
          <SelectField label="RTO status" required options={choices} {...form.field('status')} />
          <TextField label="Date" type="date" required min={reg.submittedOn} max={today} {...form.field('on')} />
        </div>
        <TextAreaField label="Note" required={form.values.status === 'rejected'} maxLength={500} {...form.field('note')} />
        <FormButtons onClose={onClose} submitting={form.submitting} label="Save" />
      </form>
    </Modal>
  );
}

function RemarkDialog({ reg, onClose, onDone }: DialogProps) {
  const today = localToday();
  const [initialValues] = useState({ recordedOn: today, text: '', objection: 'yes' });
  const form = useForm({
    initialValues,
    rules: { recordedOn: [rules.required('Date')], text: [rules.required('Remark')] },
    onSubmit: async (values) => {
      await addRemark(reg.id, { recordedOn: values.recordedOn, text: values.text.trim(), objection: values.objection === 'yes' });
      onDone('Remark recorded.');
    },
  });
  return (
    <Modal title="Add RTO remark" description={`Application ${reg.applicationNumber}`} onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <div className={records.formGrid}>
          <SelectField
            label="Kind"
            options={[
              { value: 'yes', label: 'Objection (must be resolved)' },
              { value: 'no', label: 'Remark only' },
            ]}
            {...form.field('objection')}
          />
          <TextField label="Date" type="date" required min={reg.submittedOn} max={today} {...form.field('recordedOn')} />
        </div>
        <TextAreaField label="Remark" required maxLength={500} {...form.field('text')} />
        <FormButtons onClose={onClose} submitting={form.submitting} label="Save" />
      </form>
    </Modal>
  );
}

function ResolveDialog({ reg, remark, onClose, onDone }: DialogProps & { remark: RtoRemark }) {
  const today = localToday();
  const [initialValues] = useState({ resolvedOn: today });
  const form = useForm({
    initialValues,
    rules: { resolvedOn: [rules.required('Resolved on')] },
    onSubmit: async (values) => {
      await resolveRemark(reg.id, remark.id, values.resolvedOn);
      onDone('Objection resolved.');
    },
  });
  return (
    <Modal title="Resolve objection" description={remark.text} onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <TextField label="Resolved on" type="date" required min={remark.recordedOn} max={today} {...form.field('resolvedOn')} />
        <FormButtons onClose={onClose} submitting={form.submitting} label="Resolve" />
      </form>
    </Modal>
  );
}

function NumberDialog({ reg, onClose, onDone }: DialogProps) {
  const today = localToday();
  const [initialValues] = useState({ registrationNumber: reg.registrationNumber ?? '', allottedOn: today });
  const form = useForm({
    initialValues,
    rules: { registrationNumber: [rules.required('Registration number')], allottedOn: [rules.required('Allotted on')] },
    onSubmit: async (values) => {
      await allotNumber(reg.id, { registrationNumber: values.registrationNumber, allottedOn: values.allottedOn });
      onDone('Registration number recorded.');
    },
  });
  return (
    <Modal title={reg.registrationNumber ? 'Change registration number' : 'Record registration number'} description={`${reg.model} ${reg.variant} · ${reg.vin}`} onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <div className={records.formGrid}>
          <TextField label="Registration number" required placeholder="MH 12 AB 1234" maxLength={16} {...form.field('registrationNumber')} />
          <TextField label="Allotted on" type="date" required min={reg.decidedOn} max={today} {...form.field('allottedOn')} />
        </div>
        <FormButtons onClose={onClose} submitting={form.submitting} label="Save" />
      </form>
    </Modal>
  );
}

function RcDialog({ reg, stage, onClose, onDone }: DialogProps & { stage: 'generated' | 'received' }) {
  const today = localToday();
  const [initialValues] = useState({ on: today });
  const form = useForm({
    initialValues,
    rules: { on: [rules.required('Date')] },
    onSubmit: async (values) => {
      await recordRc(reg.id, { stage, on: values.on });
      onDone(stage === 'generated' ? 'RC recorded as generated.' : 'RC received. Hand it to the customer.');
    },
  });
  const label = stage === 'generated' ? 'RC generated' : 'RC received';
  return (
    <Modal title={label} description={formatPlate(reg.registrationNumber ?? '')} onClose={onClose}>
      <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
        {form.formError && <Alert tone="error">{form.formError}</Alert>}
        <TextField
          label={stage === 'generated' ? 'Generated on' : 'Received on'}
          type="date"
          required
          min={stage === 'generated' ? reg.numberAllottedOn : reg.rcGeneratedOn}
          max={today}
          {...form.field('on')}
        />
        <FormButtons onClose={onClose} submitting={form.submitting} label="Save" />
      </form>
    </Modal>
  );
}
