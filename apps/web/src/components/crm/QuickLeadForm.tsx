'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { Customer, Lead, LeadSource, LeadStatus, LeadView, SalesExecutive } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { SuggestField } from '@/components/ui/SuggestField';
import { listVariants } from '@/lib/api/inventory';
import { createLead, listCustomers, listLeads } from '@/lib/api/crm';
import { useAuth } from '@/lib/auth/AuthProvider';
import { EDITABLE_LEAD_STATUSES, LEAD_SOURCE, LEAD_STATUS, options } from '@/lib/crm/labels';
import { localToday } from '@/lib/dashboard/date-range';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { executiveOptions, optional } from './shared';
import styles from '@/components/ui/Records.module.css';

/** What to open on the new lead's page once it is saved. */
export type LeadNext = 'quote' | 'test-drive';

interface QuickLeadFormProps {
  executives: SalesExecutive[];
  onSaved: (lead: Lead, next?: LeadNext) => void;
  onCancel: () => void;
}

/** The day after today, `YYYY-MM-DD`. */
function tomorrow(): string {
  const [y, m, d] = localToday().split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return next.toISOString().slice(0, 10);
}

/** The 10-digit mobile number in what was typed, or undefined while it is incomplete. */
function mobileDigits(value: string): string | undefined {
  const digits = value.replace(/\D/g, '');
  const last10 = digits.slice(-10);
  return last10.length === 10 && /^[6-9]/.test(last10) ? last10 : undefined;
}

interface Match {
  customer?: Customer;
  openLeads: LeadView[];
}

/**
 * A new enquiry in a few fields: phone first (an existing customer fills in their name and email, and an open enquiry on
 * the same number is pointed out), then name, model and source. Today, Walk-in, the signed-in executive and a follow-up
 * tomorrow are set already; the rest is under "More details". The API keeps its own checks.
 */
export function QuickLeadForm({ executives, onSaved, onCancel }: QuickLeadFormProps) {
  const { can, user } = useAuth();
  const [more, setMore] = useState(false);
  const [match, setMatch] = useState<Match>();
  const next = useRef<LeadNext | undefined>(undefined);

  const models = useApiQuery(
    async (signal) => [...new Set((await listVariants({ active: 'true' }, signal)).map((v) => `${v.model} ${v.variant}`))].sort(),
    [],
    { enabled: can('vehicles:read') },
  );

  const selfAsExecutive = executives.find((e) => e.id === user?.employeeId && e.assignable)?.id;

  const [initialValues] = useState(() => ({
    phone: '',
    fullName: '',
    modelOfInterest: '',
    source: 'walk_in',
    email: '',
    enquiryDate: localToday(),
    status: 'new',
    assignedToId: selfAsExecutive ?? '',
    nextFollowUpOn: tomorrow(),
    notes: '',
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
      onSaved(saved, next.current);
    },
  });

  const { setValue } = form;
  const assignedNow = form.values.assignedToId;
  useEffect(() => {
    if (selfAsExecutive && !assignedNow) setValue('assignedToId', selfAsExecutive);
    // Runs when the executives list first provides the user's own entry.
  }, [selfAsExecutive]);

  // Look the number up once it is a full mobile number.
  const digits = mobileDigits(form.values.phone);
  const canSeeCustomers = can('customers:read');
  useEffect(() => {
    setMatch(undefined);
    if (!digits) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const [customers, leads] = await Promise.all([
          canSeeCustomers ? listCustomers(digits, controller.signal) : Promise.resolve([] as Customer[]),
          listLeads({ search: digits }, controller.signal),
        ]);
        const customer = customers.find((c) => c.phone === digits);
        const openLeads = leads.filter((l) => l.phone === digits && l.status !== 'converted' && l.status !== 'lost');
        setMatch({ customer, openLeads });
      } catch {
        // The lookup only helps; saving still works without it.
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [digits, canSeeCustomers]);

  // Typing a name suggests existing customers; picking one fills in their name, phone and email (the phone lookup then
  // runs as if the number had been typed).
  const name = form.values.fullName.trim();
  const [nameMatches, setNameMatches] = useState<Customer[]>([]);
  const picked = useRef<string | undefined>(undefined);
  useEffect(() => {
    setNameMatches([]);
    if (!canSeeCustomers || name.length < 2 || name === picked.current) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const found = await listCustomers(name, controller.signal);
        setNameMatches(found.filter((c) => c.fullName.toLowerCase().includes(name.toLowerCase())).slice(0, 8));
      } catch {
        // Suggestions only help.
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [name, canSeeCustomers]);
  const customerLabel = (c: Customer) => `${c.fullName} · ${c.phone}`;
  const pickCustomer = (label: string) => {
    const c = nameMatches.find((m) => customerLabel(m) === label);
    if (!c) return;
    picked.current = c.fullName;
    setValue('fullName', c.fullName);
    setValue('phone', c.phone);
    if (c.email) setValue('email', c.email);
    setNameMatches([]);
  };

  // A number that belongs to a customer offers their details; nothing is filled in until the user says so.
  const customer = match?.customer;
  const usesCustomer =
    customer !== undefined && form.values.fullName.trim() === customer.fullName && (!customer.email || form.values.email.trim() === customer.email);
  const useCustomer = () => {
    if (!customer) return;
    setValue('fullName', customer.fullName);
    if (customer.email) setValue('email', customer.email);
  };

  const submitAs = (intent?: LeadNext) => () => {
    next.current = intent;
  };
  const canQuote = can('bookings:write');

  return (
    <form className={styles.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={styles.formGrid}>
        <TextField label="Phone" type="tel" inputMode="tel" autoComplete="off" autoFocus hint={form.values.email.trim() ? undefined : 'Or an email, under More details'} {...form.field('phone')} />
        <SuggestField
          label="Full name"
          required
          maxLength={100}
          placeholder="Name, or find a customer"
          suggestions={nameMatches.map(customerLabel)}
          onPick={pickCustomer}
          arrow={false}
          {...form.field('fullName')}
        />
        {(customer || (match && match.openLeads.length > 0)) && (
          <div className={`${styles.full} ${styles.stack}`}>
            {customer && (
              <Alert tone="info">
                {usesCustomer ? (
                  <>
                    Existing customer {customer.fullName} ({customer.id}). Their details are filled in.
                  </>
                ) : (
                  <>
                    This number belongs to customer {customer.fullName} ({customer.id}).{' '}
                    <button type="button" className={styles.linkButton} onClick={useCustomer}>
                      Use their details
                    </button>
                  </>
                )}
              </Alert>
            )}
            {match && match.openLeads.length > 0 && (
              <Alert tone="warning" title="Already enquiring">
                {match.openLeads.map((l, i) => (
                  <span key={l.id}>
                    {i > 0 && ', '}
                    <Link href={`/crm/leads/${l.id}`}>
                      {l.fullName}
                      {l.modelOfInterest ? `, ${l.modelOfInterest}` : ''}
                    </Link>{' '}
                    ({LEAD_STATUS[l.status].label})
                  </span>
                ))}
              </Alert>
            )}
          </div>
        )}
        <SuggestField
          label="Vehicle of interest"
          suggestions={models.state.status === 'success' ? models.state.data : []}
          placeholder="e.g. Compact SUV ZX AT"
          maxLength={100}
          {...form.field('modelOfInterest')}
        />
        <SelectField label="Source" required options={options(LEAD_SOURCE)} {...form.field('source')} />
      </div>

      <button type="button" className={styles.linkButton} aria-expanded={more} onClick={() => setMore((v) => !v)}>
        {more ? 'Fewer details' : 'More details'}
      </button>
      {more && (
        <div className={styles.formGrid}>
          <TextField label="Email" type="email" autoComplete="off" {...form.field('email')} />
          <TextField label="Enquiry date" type="date" required max={localToday()} {...form.field('enquiryDate')} />
          <SelectField label="Assigned to" placeholder="Unassigned" options={executiveOptions(executives, initialValues.assignedToId)} {...form.field('assignedToId')} />
          <TextField label="Next follow-up" type="date" min={localToday()} hint="Blank for none" {...form.field('nextFollowUpOn')} />
          <SelectField label="Status" required options={EDITABLE_LEAD_STATUSES} {...form.field('status')} />
          <div className={styles.full}>
            <TextAreaField label="Notes" maxLength={1000} placeholder="Budget, finance, exchange vehicle, preferences…" {...form.field('notes')} />
          </div>
        </div>
      )}

      <div className={styles.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        {canQuote && (
          <Button type="submit" variant="secondary" disabled={form.submitting} onClick={submitAs('quote')}>
            Save and quote
          </Button>
        )}
        <Button type="submit" variant="secondary" disabled={form.submitting} onClick={submitAs('test-drive')}>
          Save and book test drive
        </Button>
        <Button type="submit" loading={form.submitting} onClick={submitAs()}>
          Create lead
        </Button>
      </div>
    </form>
  );
}
