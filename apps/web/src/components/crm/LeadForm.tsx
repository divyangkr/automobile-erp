'use client';

import { useEffect, useState } from 'react';
import type { Lead, LeadSource, LeadStatus, LeadView, SalesExecutive } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { SuggestField } from '@/components/ui/SuggestField';
import { listVariants } from '@/lib/api/inventory';
import { createLead, updateLead } from '@/lib/api/crm';
import { useAuth } from '@/lib/auth/AuthProvider';
import { EDITABLE_LEAD_STATUSES, LEAD_SOURCE, LEAD_STATUS, options } from '@/lib/crm/labels';
import { localToday } from '@/lib/dashboard/date-range';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { executiveOptions, nullable, optional } from './shared';
import styles from '@/components/ui/Records.module.css';

interface LeadFormProps {
  /** The lead being edited; omit to create one. */
  lead?: LeadView;
  executives: SalesExecutive[];
  onSaved: (lead: Lead) => void;
  onCancel: () => void;
}

/**
 * Create or edit a lead. The API checks the rest: a phone or email is required,
 * the enquiry date cannot be in the future, "Confirmed" is only set by converting, and "Interested" only by a booked
 * test drive or a sent quotation.
 */
export function LeadForm({ lead, executives, onSaved, onCancel }: LeadFormProps) {
  const { can, user } = useAuth();
  const editing = Boolean(lead);
  const converted = lead?.status === 'converted';

  // Model suggestions from the Inventory catalogue, for users who can see it. Free text is still allowed.
  const models = useApiQuery(
    async (signal) => [...new Set((await listVariants({ active: 'true' }, signal)).map((v) => `${v.model} ${v.variant}`))].sort(),
    [],
    { enabled: can('vehicles:read') },
  );

  // A sales executive creating a lead gets it assigned to themselves by default.
  const selfAsExecutive = executives.find((e) => e.id === user?.employeeId && e.assignable)?.id;

  const [leftContact, setLeftContact] = useState(false);

  // Read once: useForm keeps its own state afterwards.
  const [initialValues] = useState(() => ({
    fullName: lead?.fullName ?? '',
    phone: lead?.phone ?? '',
    email: lead?.email ?? '',
    modelOfInterest: lead?.modelOfInterest ?? '',
    source: lead?.source ?? 'walk_in',
    status: lead?.status ?? 'new',
    assignedToId: lead ? (lead.assignedToId ?? '') : (selfAsExecutive ?? ''),
    enquiryDate: lead?.enquiryDate ?? localToday(),
    nextFollowUpOn: '',
    notes: lead?.notes ?? '',
  }));

  const form = useForm({
    initialValues,
    rules: {
      fullName: [rules.required('Full name'), rules.minLength('Full name', 2)],
      phone: [rules.phone()],
      email: [rules.email()],
      enquiryDate: [rules.required('Enquiry date')],
    },
    onSubmit: async (values) => {
      if (lead) {
        const saved = await updateLead(lead.id, {
          fullName: values.fullName.trim(),
          phone: nullable(values.phone),
          email: nullable(values.email),
          modelOfInterest: nullable(values.modelOfInterest),
          source: values.source as LeadSource,
          ...(converted ? {} : { status: values.status as LeadStatus }),
          assignedToId: nullable(values.assignedToId),
          enquiryDate: values.enquiryDate,
          notes: nullable(values.notes),
        });
        onSaved(saved);
      } else {
        const saved = await createLead({
          fullName: values.fullName.trim(),
          phone: optional(values.phone),
          email: optional(values.email),
          modelOfInterest: optional(values.modelOfInterest),
          source: values.source as LeadSource,
          status: values.status as LeadStatus,
          assignedToId: optional(values.assignedToId),
          enquiryDate: values.enquiryDate,
          nextFollowUpOn: optional(values.nextFollowUpOn),
          notes: optional(values.notes),
        });
        onSaved(saved);
      }
    },
  });

  // The executives list may arrive after the form is drawn.
  const { setValue } = form;
  const assignedNow = form.values.assignedToId;
  useEffect(() => {
    if (!editing && selfAsExecutive && !assignedNow) setValue('assignedToId', selfAsExecutive);
    // Runs when the list first provides the user's own entry, not on every keystroke.
  }, [selfAsExecutive]);

  // Once both contact fields have been passed over empty, the rule is shown as an error.
  const noContact = leftContact && !form.values.phone.trim() && !form.values.email.trim();

  return (
    <form className={styles.form} onSubmit={(event) => (setLeftContact(true), void form.handleSubmit(event))} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <fieldset className={styles.group}>
        <legend className={styles.groupTitle}>Contact</legend>
        <div className={styles.formGrid}>
          <div className={styles.full}>
            <TextField label="Full name" required autoComplete="off" maxLength={100} {...form.field('fullName')} />
          </div>
          <TextField
            label="Phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            hint={noContact || !form.values.email.trim() ? 'Phone or email is required' : undefined}
            unmet={noContact}
            {...form.field('phone')}
          />
          <TextField label="Email" type="email" autoComplete="off" {...form.field('email')} onBlur={() => setLeftContact(true)} />
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className={styles.groupTitle}>Enquiry</legend>
        <div className={styles.formGrid}>
          <SuggestField
            label="Vehicle of interest"
            suggestions={models.state.status === 'success' ? models.state.data : []}
            placeholder="e.g. Compact SUV ZX AT"
            maxLength={100}
            {...form.field('modelOfInterest')}
          />
          <SelectField label="Source" required options={options(LEAD_SOURCE)} {...form.field('source')} />
          <TextField label="Enquiry date" type="date" required max={localToday()} {...form.field('enquiryDate')} />
          {converted ? (
            <SelectField
              label="Status"
              options={[{ value: 'converted', label: LEAD_STATUS.converted.label }]}
              disabled
              hint="Confirmed leads keep their status"
              {...form.field('status')}
            />
          ) : (
            <SelectField
              label="Status"
              required
              options={
                lead?.status === 'interested'
                  ? [...EDITABLE_LEAD_STATUSES.slice(0, 2), { value: 'interested', label: LEAD_STATUS.interested.label }, ...EDITABLE_LEAD_STATUSES.slice(2)]
                  : EDITABLE_LEAD_STATUSES
              }
              hint={editing ? 'Marking a lead lost cancels its open follow-ups and test drives' : 'Interested comes from a test drive or quotation'}
              {...form.field('status')}
            />
          )}
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className={styles.groupTitle}>Follow-up</legend>
        <div className={styles.formGrid}>
          <SelectField label="Assigned to" placeholder="Unassigned" options={executiveOptions(executives, initialValues.assignedToId)} {...form.field('assignedToId')} />
          {!editing && (
            <TextField
              label="Next follow-up"
              type="date"
              min={localToday()}
              hint="Schedules the first call"
              {...form.field('nextFollowUpOn')}
            />
          )}
          <div className={styles.full}>
            <TextAreaField label="Notes" maxLength={1000} placeholder="Budget, finance, exchange vehicle, preferences…" {...form.field('notes')} />
          </div>
        </div>
      </fieldset>
      <div className={styles.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          {editing ? 'Save changes' : 'Create lead'}
        </Button>
      </div>
    </form>
  );
}
