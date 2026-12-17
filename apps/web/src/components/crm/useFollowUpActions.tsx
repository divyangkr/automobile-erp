'use client';

import { useState } from 'react';
import type { FollowUpChannel, FollowUpKind, FollowUpView, SalesExecutive } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { RowMenu } from '@/components/ui/RowMenu';
import { FieldGroup, SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { errorMessage } from '@/lib/api/client';
import { completeFollowUp, createFollowUp, updateFollowUp } from '@/lib/api/crm';
import { FOLLOW_UP_CHANNEL, FOLLOW_UP_KIND, TODO_PRESETS, options, taskNoun, taskTitle } from '@/lib/crm/labels';
import { SuggestField } from '@/components/ui/SuggestField';
import segmented from '@/components/ui/Segmented.module.css';
import { localToday } from '@/lib/dashboard/date-range';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { formatDate } from '@/lib/format';
import { executiveOptions, optional, parseContact, useContactOptions } from './shared';
import styles from '@/components/ui/Records.module.css';
import { useConfirm } from '@/components/ui/ConfirmDialog';

export interface ActionNotice {
  tone: 'success' | 'error';
  text: string;
}

export interface ActivityOptions {
  executives: SalesExecutive[];
  /** Who new records are for. Without it the form asks for a lead or customer. */
  contact?: { leadId?: string; customerId?: string };
  defaultAssigneeId?: string;
  onNotice: (notice: ActionNotice | undefined) => void;
  /** Called after any change, to reload. */
  onChanged: () => void;
}

/** Add a task (follow-up or to-do), complete and cancel it, with their popups. Used by the Follow-ups page and by lead and customer pages. */
export function useFollowUpActions({ executives, contact, defaultAssigneeId, onNotice, onChanged }: ActivityOptions) {
  const confirm = useConfirm();
  const [mode, setMode] = useState<{ kind: 'schedule' } | { kind: 'complete'; followUp: FollowUpView }>();
  const [busyId, setBusyId] = useState<string>();

  const changed = (text: string) => {
    setMode(undefined);
    onNotice({ tone: 'success', text });
    onChanged();
  };

  const cancel = async (f: FollowUpView) => {
    const noun = taskNoun(f);
    if (!(await confirm({ title: `Cancel this ${noun}?`, message: `${taskTitle(f)} · ${f.contactName}, due ${formatDate(f.dueOn)}. It stays on record as cancelled.`, confirmLabel: `Cancel ${noun}`, tone: 'danger' }))) return;
    setBusyId(f.id);
    onNotice(undefined);
    try {
      await updateFollowUp(f.id, { status: 'cancelled' });
      changed(f.kind === 'todo' ? `To-do for ${f.contactName} cancelled.` : `Follow-up with ${f.contactName} cancelled.`);
    } catch (error) {
      onNotice({ tone: 'error', text: errorMessage(error) });
    } finally {
      setBusyId(undefined);
    }
  };

  return {
    schedule: () => setMode({ kind: 'schedule' }),
    complete: (followUp: FollowUpView) => setMode({ kind: 'complete', followUp }),
    cancel,
    /** Complete, and Cancel in the row's menu. */
    rowActions: (f: FollowUpView) => (
      <div className={styles.rowActions}>
        <Button size="sm" variant="secondary" onClick={() => setMode({ kind: 'complete', followUp: f })} disabled={busyId === f.id}>
          Complete
        </Button>
        <RowMenu label={`More for ${f.contactName}'s ${taskNoun(f)}`} disabled={busyId === f.id} items={[{ label: `Cancel ${taskNoun(f)}`, onSelect: () => void cancel(f), danger: true }]} />
      </div>
    ),
    /** Complete and Cancel, both in the row's menu (the Follow-ups list). */
    rowMenu: (f: FollowUpView) => (
      <RowMenu
        label={`Actions for ${f.contactName}'s ${taskNoun(f)}`}
        disabled={busyId === f.id}
        items={[
          { label: 'Complete', onSelect: () => setMode({ kind: 'complete', followUp: f }) },
          { label: `Cancel ${taskNoun(f)}`, onSelect: () => void cancel(f), danger: true },
        ]}
      />
    ),
    dialogs: (
      <>
        {mode?.kind === 'schedule' && (
          <Modal title="Add a task" onClose={() => setMode(undefined)}>
            <ScheduleFollowUpForm
              contact={contact}
              executives={executives}
              defaultAssigneeId={defaultAssigneeId}
              onCancel={() => setMode(undefined)}
              onDone={(kind) => changed(kind === 'todo' ? 'To-do added.' : 'Follow-up scheduled.')}
            />
          </Modal>
        )}
        {mode?.kind === 'complete' && (
          <Modal
            title={mode.followUp.kind === 'todo' ? `Complete to-do for ${mode.followUp.contactName}` : `Complete follow-up with ${mode.followUp.contactName}`}
            description={`${taskTitle(mode.followUp)}, due ${formatDate(mode.followUp.dueOn)}`}
            onClose={() => setMode(undefined)}
          >
            <CompleteFollowUpForm
              key={mode.followUp.id}
              followUp={mode.followUp}
              onCancel={() => setMode(undefined)}
              onDone={(nextScheduled) =>
                changed(
                  `${mode.followUp.kind === 'todo' ? `To-do for ${mode.followUp.contactName}` : `Follow-up with ${mode.followUp.contactName}`} completed${nextScheduled ? ' and a follow-up scheduled' : ''}.`,
                )
              }
            />
          </Modal>
        )}
      </>
    ),
  };
}

function ScheduleFollowUpForm({
  contact,
  executives,
  defaultAssigneeId,
  onCancel,
  onDone,
}: {
  contact?: { leadId?: string; customerId?: string };
  executives: SalesExecutive[];
  defaultAssigneeId?: string;
  onCancel: () => void;
  onDone: (kind: FollowUpKind) => void;
}) {
  const needsContact = !contact;
  const [kind, setKind] = useState<FollowUpKind>('follow_up');
  const todo = kind === 'todo';
  const contacts = useContactOptions(needsContact);
  const form = useForm({
    initialValues: { contact: '', dueOn: localToday(), channel: 'call', purpose: '', assignedToId: executives.find((e) => e.id === defaultAssigneeId && e.assignable)?.id ?? '' },
    rules: {
      contact: needsContact ? [rules.required('Lead or customer')] : [],
      dueOn: [rules.required('Due date')],
      purpose: todo ? [rules.required('Task'), rules.minLength('Task', 2)] : [],
    },
    onSubmit: async (values) => {
      await createFollowUp({
        kind,
        ...(contact ?? parseContact(values.contact)),
        dueOn: values.dueOn,
        channel: values.channel as FollowUpChannel,
        purpose: optional(values.purpose),
        assignedToId: optional(values.assignedToId),
      });
      onDone(kind);
    },
  });

  return (
    <form className={styles.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={segmented.switch} style={{ display: 'flex' }} role="group" aria-label="Type of task">
        {(['follow_up', 'todo'] as const).map((k) => (
          <button
            key={k}
            type="button"
            className={segmented.option}
            style={{ flex: 1 }}
            aria-pressed={kind === k}
            onClick={() => {
              setKind(k);
              // WhatsApp is the usual way to send something; a call the usual follow-up.
              if (form.values.channel === (k === 'todo' ? 'call' : 'whatsapp')) form.setValue('channel', k === 'todo' ? 'whatsapp' : 'call');
            }}
          >
            {FOLLOW_UP_KIND[k]}
          </button>
        ))}
      </div>
      <div className={styles.formGrid}>
        <FieldGroup title={needsContact ? 'Who and when' : 'When'}>
          {needsContact && (
            <div className={styles.full}>
              <SelectField
                label="Lead or customer"
                required
                placeholder={contacts.state.status === 'loading' ? 'Loading…' : 'Choose who to follow up with'}
                options={contacts.state.status === 'success' ? contacts.state.data : []}
                hint={contacts.state.status === 'error' ? contacts.state.message : undefined}
                {...form.field('contact')}
              />
            </div>
          )}
          <TextField label="Due on" type="date" required min={localToday()} {...form.field('dueOn')} />
        </FieldGroup>
        <FieldGroup title="Details">
          {todo ? (
            <>
              <SuggestField label="Task" required suggestions={TODO_PRESETS} placeholder="e.g. Send brochure" maxLength={200} {...form.field('purpose')} />
              <SelectField label="Via" options={options(FOLLOW_UP_CHANNEL)} {...form.field('channel')} />
            </>
          ) : (
            <>
              <SelectField label="Channel" options={options(FOLLOW_UP_CHANNEL)} {...form.field('channel')} />
              <TextField label="Purpose" placeholder="e.g. Share on-road price" maxLength={200} {...form.field('purpose')} />
            </>
          )}
          <SelectField label="Assigned to" placeholder="Unassigned" options={executiveOptions(executives)} {...form.field('assignedToId')} />
        </FieldGroup>
      </div>
      <div className={styles.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          {todo ? 'Add to-do' : 'Schedule follow-up'}
        </Button>
      </div>
    </form>
  );
}

function CompleteFollowUpForm({ followUp, onCancel, onDone }: { followUp: FollowUpView; onCancel: () => void; onDone: (nextScheduled: boolean) => void }) {
  const form = useForm({
    initialValues: { outcome: '', completedOn: localToday(), nextFollowUpOn: '' },
    rules: {
      outcome: [rules.required(followUp.kind === 'todo' ? 'Note' : 'Outcome'), rules.minLength(followUp.kind === 'todo' ? 'Note' : 'Outcome', 2)],
      completedOn: [rules.required('Completed on')],
    },
    onSubmit: async (values) => {
      const result = await completeFollowUp(followUp.id, {
        outcome: values.outcome.trim(),
        completedOn: values.completedOn,
        nextFollowUpOn: optional(values.nextFollowUpOn),
      });
      onDone(Boolean(result.next));
    },
  });

  return (
    <form className={styles.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <TextAreaField
        label={followUp.kind === 'todo' ? 'Note' : 'Outcome'}
        required
        placeholder={followUp.kind === 'todo' ? 'e.g. Sent on WhatsApp' : 'What was discussed and agreed'}
        maxLength={1000}
        {...form.field('outcome')}
      />
      <div className={styles.formGrid}>
        <TextField label="Completed on" type="date" required max={localToday()} {...form.field('completedOn')} />
        <TextField
          label="Next follow-up (optional)"
          type="date"
          min={localToday()}
          hint="Schedules the next follow-up"
          {...form.field('nextFollowUpOn')}
        />
      </div>
      <div className={styles.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Back
        </Button>
        <Button type="submit" loading={form.submitting}>
          Mark completed
        </Button>
      </div>
    </form>
  );
}
