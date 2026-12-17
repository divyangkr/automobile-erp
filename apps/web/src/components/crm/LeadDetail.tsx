'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Customer, LeadView } from '@erp/shared-types';
import { SERIES, STATUS } from '@/components/charts/palette';
import { PersonIcon } from '@/components/charts/People';
import { JourneyTrack, type JourneyMarker } from '@/components/charts/JourneyTrack';
import { Alert } from '@/components/ui/Alert';
import { AsyncContent } from '@/components/ui/AsyncStates';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { errorMessage } from '@/lib/api/client';
import { convertLead, deleteLead, getLead, updateLead } from '@/lib/api/crm';
import { useAuth } from '@/lib/auth/AuthProvider';
import { LEAD_SOURCE, LEAD_STATUS } from '@/lib/crm/labels';
import { formatDate, formatShortDate } from '@/lib/format';
import { daysBetween, localToday } from '@/lib/dashboard/date-range';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { ActivityCard, pendingStep, useActivity } from './Activity';
import { DealSections, ViewQuotation, dealNextStep, useDeal, type Deal, type DealPanel, type DealStep } from './Deal';
import { dealStageIndex } from '@/lib/crm/deals';
import { LeadForm } from './LeadForm';
import { dealEvents } from './dealEvents';
import { executiveName, useSalesExecutives } from './shared';
import styles from '@/components/ui/Records.module.css';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { NextStep } from '@/components/ui/NextStep';
import { RowMenu } from '@/components/ui/RowMenu';

interface Notice {
  tone: 'success' | 'error' | 'info';
  text: string;
  customer?: Customer;
}

/**
 * One deal, from enquiry to handover: the lead (details, edit, convert, mark lost, delete, follow-ups and test drives),
 * then its quotations and booking. One "Next step" at the top always names the single action due, and opens its popup
 * here, so the salesperson never has to leave the page.
 */
export function LeadDetail({ id, start }: { id: string; start?: 'quote' | 'test-drive' }) {
  const confirm = useConfirm();
  const { can } = useAuth();
  const router = useRouter();
  const executives = useSalesExecutives();
  const { state, reload } = useApiQuery((signal) => getLead(id, signal), [id], { keepData: true });
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  const activity = useActivity({
    contact: { leadId: id },
    executives,
    defaultAssigneeId: state.status === 'success' ? state.data.assignedToId : undefined,
    onChanged: reload,
  });

  const canWrite = can('leads:write');
  const deal = useDeal(state.status === 'success' ? state.data : undefined);
  const [panel, setPanel] = useState<DealPanel>();
  const [stepBusy, setStepBusy] = useState(false);

  // Straight from "New lead": open the quotation or test drive popup once, then drop it from the address.
  const started = useRef(false);
  const loaded = state.status === 'success' && activity.state.status === 'success';
  useEffect(() => {
    if (!start || started.current || !loaded) return;
    started.current = true;
    router.replace(`/crm/leads/${encodeURIComponent(id)}`);
    if (start === 'quote' && can('bookings:write')) setPanel({ kind: 'quotation' });
    if (start === 'test-drive' && can('leads:write')) activity.drives.schedule();
  }, [start, loaded]);

  /** After a Sales action on this page: show the message and reload the lead, its deal and its activity. */
  const dealDone = (next: Notice) => {
    setNotice(next);
    setPanel(undefined);
    reload();
    deal.reload();
    activity.reload();
  };

  const runStep = async (step: DealStep) => {
    if (step.open) return setPanel(step.open);
    if (!step.run) return;
    setStepBusy(true);
    try {
      await step.run();
      reload();
      deal.reload();
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    } finally {
      setStepBusy(false);
    }
  };

  const run = async (action: () => Promise<Notice | void>) => {
    setBusy(true);
    setNotice(undefined);
    try {
      const result = await action();
      if (result) setNotice(result);
      reload();
      // Marking a lead lost cancels its activity.
      activity.setNotice(undefined);
      activity.reload();
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const convert = async (lead: LeadView) => {
    const message = lead.customerId
      ? 'The lead is linked to their existing customer record.'
      : 'A customer with the same phone is reused; otherwise a new customer is created.';
    if (!(await confirm({ title: `Convert ${lead.fullName} to a customer?`, message, confirmLabel: 'Convert' }))) return;
    void run(async () => {
      const result = await convertLead(lead.id);
      return {
        tone: 'success',
        customer: result.customer,
        text: result.customerCreated
          ? `Confirmed. New customer ${result.customer.fullName} (${result.customer.id}) created.`
          : `Confirmed and linked to existing customer ${result.customer.fullName} (${result.customer.id}). No duplicate was created.`,
      };
    });
  };

  const markLost = async (lead: LeadView) => {
    const message = `Pending follow-ups and scheduled test drives are cancelled.${lead.customerId ? ' The customer record is kept.' : ''}`;
    if (!(await confirm({ title: `Mark ${lead.fullName} as lost?`, message, confirmLabel: 'Mark lost', tone: 'danger' }))) return;
    void run(async () => {
      await updateLead(lead.id, { status: 'lost' });
      return { tone: 'info', text: `${lead.fullName} marked as lost. Open follow-ups and test drives were cancelled.` };
    });
  };

  const remove = async (lead: LeadView) => {
    if (!(await confirm({ title: `Delete ${lead.fullName}'s lead?`, message: 'Its follow-ups and test drives are deleted too. This cannot be undone.', confirmLabel: 'Delete lead', tone: 'danger' }))) return;
    setBusy(true);
    try {
      await deleteLead(lead.id);
      router.push('/crm/leads');
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
      setBusy(false);
    }
  };

  const notFound = state.status === 'error' && /not found/i.test(state.message);

  return (
    <>
      <Link href="/crm/leads" className={styles.back}>
        ← All leads
      </Link>
      {notFound ? (
        <Alert tone="error" title="Lead not found">
          There is no lead with ID {id}. It may have been deleted.
        </Alert>
      ) : (
        <AsyncContent state={state} onRetry={reload} loadingLabel="Loading lead…">
          {(lead) => {
            const open = lead.status !== 'converted' && lead.status !== 'lost';
            const canConvert = canWrite && can('customers:write') && open;
            // Something due comes first, then converting an interested lead, then whatever is planned.
            const first = canWrite && open ? activity.pending[0] : undefined;
            const due = first && first.date <= localToday();
            const salesStep = dealNextStep(lead, deal, can, setNotice);
            const booked = Boolean(deal.bookingDetail);
            const canPlan = canWrite && open && activity.state.status === 'success';
            const canQuote = can('bookings:write') && lead.status !== 'lost' && !booked;
            // "View quotation" sits in the Next step card, beside its button; in the title row when there is no card.
            const viewQuote = <ViewQuotation deal={deal} setPanel={setPanel} size="md" />;
            const nextStep =
              salesStep && (booked || !due) ? (
                <NextStep title={salesStep.title} detail={salesStep.detail} late={salesStep.late}>
                  {viewQuote}
                  {salesStep.button && (
                    <Button onClick={() => void runStep(salesStep)} loading={stepBusy}>
                      {salesStep.button}
                    </Button>
                  )}
                </NextStep>
              ) : first ? (
                <NextStep {...pendingStep(first)}>
                  {viewQuote}
                  <Button onClick={first.complete}>{first.button}</Button>
                </NextStep>
              ) : canWrite && open && activity.state.status === 'success' && lead.status === 'contacted' ? (
                <NextStep title="Book a test drive" detail="Contacted, and nothing is planned">
                  {viewQuote}
                  <Button onClick={activity.drives.schedule}>Schedule test drive</Button>
                </NextStep>
              ) : canWrite && open && activity.state.status === 'success' ? (
                <NextStep title="Plan the next contact" detail="Nothing is planned with this lead">
                  {viewQuote}
                  <Button onClick={activity.followUps.schedule}>Plan a follow-up</Button>
                </NextStep>
              ) : null;
            return (
              <div className={styles.stack}>
                <div className={styles.titleRow}>
                  <div className={styles.titleName}>
                    <h1 className={styles.heading}>{lead.fullName}</h1>
                    <span>
                      {lead.id} · <Badge tone={LEAD_STATUS[lead.status].tone}>{LEAD_STATUS[lead.status].label}</Badge>
                    </span>
                  </div>
                  <div className={styles.titleActions}>
                    {!nextStep && <ViewQuotation deal={deal} setPanel={setPanel} />}
                    {canWrite && (
                      <Button size="sm" variant="secondary" onClick={() => setEditing(true)} disabled={busy}>
                        Edit
                      </Button>
                    )}
                    <RowMenu
                      text="Actions"
                      label={`Actions for ${lead.fullName}`}
                      disabled={busy}
                      items={[
                        canPlan && { label: 'Add a task', onSelect: activity.followUps.schedule },
                        canPlan && { label: 'Schedule test drive', onSelect: activity.drives.schedule },
                        canQuote && { label: 'New quotation', onSelect: () => setPanel({ kind: 'quotation' }) },
                        canConvert && { label: 'Convert to customer', onSelect: () => void convert(lead) },
                        canWrite && (open || (lead.status === 'converted' && (!booked || deal.bookingDetail?.status === 'cancelled'))) && { label: 'Mark lost', onSelect: () => void markLost(lead), danger: true },
                        can('leads:delete') && lead.status !== 'converted' && { label: 'Delete', onSelect: () => void remove(lead), danger: true },
                      ]}
                    />
                  </div>
                </div>

                {/* One next step: the booking's once booked; otherwise anything due, then the quotation work, then planning. */}
                {nextStep}

                {lead.status !== 'lost' && <LeadJourney lead={lead} activity={activity} deal={deal} />}

                {notice && (
                  <Alert tone={notice.tone}>
                    {notice.text}{' '}
                    {notice.customer && (
                      <Link href={`/crm/customers/${notice.customer.id}`} className={styles.link}>
                        Open customer profile →
                      </Link>
                    )}
                  </Alert>
                )}

                {lead.status === 'lost' && (
                  <Alert tone="info">
                    Lost: no new follow-ups or test drives. Edit the status to reopen.
                  </Alert>
                )}

                <DealSections
                  lead={lead}
                  deal={deal}
                  executives={executives}
                  panel={panel}
                  setPanel={setPanel}
                  next={salesStep?.open}
                  onDone={dealDone}
                />

                <div className={styles.columns}>
                  <Card title="Lead details">
                    {editing && (
                      <Modal title="Edit lead" size="lg" onClose={() => setEditing(false)}>
                      <LeadForm
                        lead={lead}
                        executives={executives}
                        onCancel={() => setEditing(false)}
                        onSaved={(saved) => {
                          setEditing(false);
                          void run(async () => ({
                            tone: 'success',
                            text:
                              saved.status === 'lost' && lead.status !== 'lost'
                                ? 'Lead saved and marked lost. Open follow-ups and test drives were cancelled.'
                                : 'Lead saved.',
                          }));
                        }}
                      />
                      </Modal>
                    )}
                    <LeadDetails lead={lead} executiveLabel={executiveName(executives, lead.assignedToId)} />
                  </Card>
                  <ActivityCard
                    activity={activity}
                    canSchedule={open}
                    events={[
                      { key: 'enquiry', date: lead.enquiryDate, title: `Enquiry: ${lead.modelOfInterest ?? 'no model chosen'}`, detail: LEAD_SOURCE[lead.source], rank: 0 },
                      ...(lead.convertedOn ? [{ key: 'converted', date: lead.convertedOn, title: 'Became a customer', rank: 2 }] : []),
                      ...dealEvents(deal.quotationList, deal.bookingDetail ? [deal.bookingDetail] : []),
                    ]}
                  />
                </div>
              </div>
            );
          }}
        </AsyncContent>
      )}
    </>
  );
}

function LeadDetails({ lead, executiveLabel }: { lead: LeadView; executiveLabel: string }) {
  return (
    <dl className={styles.details}>
      <div>
        <dt>Phone</dt>
        <dd>{lead.phone ?? '—'}</dd>
      </div>
      <div>
        <dt>Email</dt>
        <dd>{lead.email ?? '—'}</dd>
      </div>
      <div>
        <dt>Vehicle of interest</dt>
        <dd>{lead.modelOfInterest ?? '—'}</dd>
      </div>
      <div>
        <dt>Source</dt>
        <dd>{LEAD_SOURCE[lead.source]}</dd>
      </div>
      <div>
        <dt>Assigned to</dt>
        <dd>{executiveLabel}</dd>
      </div>
      <div>
        <dt>Enquiry date</dt>
        <dd>{formatDate(lead.enquiryDate)}</dd>
      </div>
      <div>
        <dt>Customer</dt>
        <dd>
          {lead.customerId ? (
            <Link href={`/crm/customers/${lead.customerId}`} className={styles.link}>
              {lead.customerId}
            </Link>
          ) : (
            'Not a customer yet'
          )}
        </dd>
      </div>
      {lead.notes && (
        <div className={styles.wide}>
          <dt>Notes</dt>
          <dd>{lead.notes}</dd>
        </div>
      )}
    </dl>
  );
}

const MONTH_DAY = (date: string) => formatShortDate(date);

/**
 * How far the deal has come, from enquiry to handover: New, Contacted (a follow-up done), Interested (a test drive
 * booked or a quotation sent; the API sets it), Quotation (sent or accepted), then the booking's Booked, Allocated,
 * Invoiced and Delivered. Each stage
 * shows the date it was reached when known. Follow-ups sit on the road between the stages by date, with the date on hover.
 */
function LeadJourney({ lead, activity, deal }: { lead: LeadView; activity: ReturnType<typeof useActivity>; deal: Deal }) {
  const today = localToday();
  const b = deal.bookingDetail;
  const data = activity.state.status === 'success' ? activity.state.data : undefined;
  const first = (dates: (string | undefined)[]) => dates.filter((d): d is string => Boolean(d) && d! <= today).sort()[0];
  const firstDone = first((data?.followUps ?? []).filter((f) => f.status === 'completed').map((f) => f.completedOn));
  const interested = first([
    ...(data?.drives ?? []).filter((d) => d.status !== 'cancelled').map((d) => d.scheduledOn),
    ...deal.quotationList.filter((q) => q.status !== 'draft').map((q) => q.quotationDate),
  ]);
  // Quotation: the first quotation the customer was given (not a draft).
  const quoted = first(deal.quotationList.filter((q) => q.status !== 'draft').map((q) => q.quotationDate));
  // A booked test drive or a quotation is contact too, so Contacted is never later than Interested.
  const contacted = first([firstDone, interested]);
  const stages: { label: string; date?: string }[] = [
    { label: 'New', date: lead.enquiryDate },
    { label: 'Contacted', date: contacted },
    { label: 'Interested', date: interested },
    { label: 'Quotation', date: quoted },
    { label: 'Booked', date: b?.bookingDate },
    { label: 'Allocated', date: b?.allocatedOn },
    { label: 'Invoiced', date: b?.journey?.stage === 'invoiced' ? b.journey.since : undefined },
    { label: 'Delivered', date: b?.completedOn },
  ];
  const at = dealStageIndex(lead, b, deal.quotationList.some((q) => q.status === 'sent' || q.status === 'accepted'));

  // Which stretch of road each follow-up sits on (0 = New to Contacted, 1 = Contacted to Interested, ...).
  // Until the lead is contacted every follow-up is on the first stretch. After that, the follow-up that made contact
  // (the first one done, on the Contacted date) and any before it stay there; every later one, done or not, sits on
  // Contacted to Interested, or past a later stage reached before its date.
  const follows = (data?.followUps ?? [])
    // Contact only: to-dos are not follow-ups on the journey.
    .filter((f) => f.status !== 'cancelled' && f.kind !== 'todo')
    .map((f) => ({ f, date: f.completedOn ?? f.dueOn }))
    .sort((x, y) => x.date.localeCompare(y.date) || x.f.id.localeCompare(y.f.id));
  const contactIndex =
    at >= 1 && contacted !== undefined ? follows.findIndex(({ f, date }) => f.status === 'completed' && date <= contacted) : -1;
  const stretch = (date: string, index: number) => {
    if (at === 0 || index <= contactIndex) return 0;
    let i = 1;
    stages.forEach((s, n) => {
      if (n >= 2 && n <= at && s.date !== undefined && s.date < date) i = n;
    });
    return Math.min(i, stages.length - 2);
  };
  const stretches = follows.map(({ date }, index) => stretch(date, index));
  // Spread evenly inside each stretch: k of total sits at k / (total + 1) of the way.
  const perStretch = new Map<number, number>();
  stretches.forEach((i) => perStretch.set(i, (perStretch.get(i) ?? 0) + 1));
  const seen = new Map<number, number>();
  const markers: JourneyMarker[] = follows.map(({ f, date }, index) => {
    const i = stretches[index];
    const k = (seen.get(i) ?? 0) + 1;
    seen.set(i, k);
    const total = perStretch.get(i) ?? 1;
    const done = f.status !== 'pending';
    const late = !done && f.dueOn < today;
    return {
      key: f.id,
      position: (i + k / (total + 1)) / (stages.length - 1),
      text: `Follow-up ${done ? 'done' : late ? 'was due' : 'due'} ${MONTH_DAY(date)}`,
      tone: done ? 'done' : late ? 'late' : 'due',
    };
  });
  // The filled road runs up to the last follow-up done, when that is past the current stage.
  const progress = Math.max(0, ...markers.filter((m) => m.tone === 'done').map((m) => m.position));

  const delivered = b?.status === 'completed';
  const lateDays = lead.status !== 'converted' && lead.nextFollowUpOn ? daysBetween(lead.nextFollowUpOn, today) : (b?.journey?.daysLate ?? 0);
  return (
    <Card>
      <JourneyTrack
        label="Deal progress"
        steps={stages.map((s, i) => ({ label: s.label, done: i <= at, note: i <= at && s.date ? MONTH_DAY(s.date) : undefined }))}
        markers={markers}
        progress={progress}
        marker={<PersonIcon colour={delivered ? STATUS.good : lateDays > 0 ? STATUS.critical : SERIES[0]} pose={lateDays > 0 ? 'waving' : undefined} />}
      />
    </Card>
  );
}
