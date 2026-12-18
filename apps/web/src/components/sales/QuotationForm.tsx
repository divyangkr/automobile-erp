'use client';

import { useEffect, useRef, useState } from 'react';
import type { PriceBreakdown, QuotationView, SalesExecutive } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { sendQuotationOnWhatsApp } from '@/lib/api/whatsapp';
import { useAuth } from '@/lib/auth/AuthProvider';
import { RupeeField, SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { executiveOptions, nullable, optional } from '@/components/crm/shared';
import { listCustomers } from '@/lib/api/crm';
import { createQuotation, setQuotationStatus, updateQuotation } from '@/lib/api/sales';
import { localToday } from '@/lib/dashboard/date-range';
import { useForm } from '@/lib/forms/useForm';
import { rules, type Validator } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import { PRICE_LINES, priceTotal } from '@/lib/sales/labels';
import { addDays, availabilityText, catalogueKey, findCatalogueItem, rupees, useCatalogue } from './shared';
import records from '@/components/ui/Records.module.css';

const DEFAULT_VALIDITY_DAYS = 15;

type PriceField = keyof PriceBreakdown;

const wholeRupees =
  (label: string): Validator =>
  (value) =>
    !value.trim() || /^\d+$/.test(value.trim()) ? undefined : `${label} must be a whole number of rupees`;

interface QuotationFormProps {
  /** The quotation being edited; omit to create one. */
  quotation?: QuotationView;
  /** Preselected customer for a new quotation (from ?customerId=). */
  customerId?: string;
  /** A lead's "vehicle of interest": preselects that model and variant when it is in the catalogue. */
  modelOfInterest?: string;
  /** Quote a lead that is not a customer yet: booking the quotation makes them one. */
  lead?: { id: string; label: string };
  executives: SalesExecutive[];
  /** `unsent`: it was to be sent on WhatsApp but could not be, so it is still a draft. */
  onSaved: (quotation: QuotationView, unsent: boolean) => void;
  onCancel: () => void;
}

/**
 * Create or edit a quotation. Picking a model fills in its current ex-showroom price from
 * Inventory; the total updates as charges are entered. The API checks the customer, the
 * catalogue, the dates and works out the total itself.
 */
export function QuotationForm({ quotation, customerId, modelOfInterest, lead, executives, onSaved, onCancel }: QuotationFormProps) {
  const { user } = useAuth();
  const editing = Boolean(quotation);
  const catalogue = useCatalogue();
  const customers = useApiQuery(
    async (signal) => (await listCustomers('', signal)).map((c) => ({ value: c.id, label: `${c.fullName} · ${c.phone}` })),
    [],
    { enabled: !editing && !lead },
  );
  const selfAsExecutive = executives.find((e) => e.id === user?.employeeId && e.assignable)?.id;

  const [initialValues] = useState(() => {
    const today = localToday();
    const price = (field: PriceField) => (quotation ? String(quotation[field]) : field === 'exShowroomPrice' ? '' : '0');
    return {
      customerId: quotation?.customerId ?? customerId ?? '',
      salesExecutiveId: quotation ? (quotation.salesExecutiveId ?? '') : (selfAsExecutive ?? ''),
      vehicle: quotation ? catalogueKey(quotation) : '',
      colour: quotation?.colour ?? '',
      quotationDate: quotation?.quotationDate ?? today,
      validUntil: quotation?.validUntil ?? addDays(today, DEFAULT_VALIDITY_DAYS),
      exShowroomPrice: price('exShowroomPrice'),
      registrationCharges: price('registrationCharges'),
      insuranceCharges: price('insuranceCharges'),
      accessoriesCharges: price('accessoriesCharges'),
      extendedWarrantyCharges: price('extendedWarrantyCharges'),
      otherCharges: price('otherCharges'),
      discount: price('discount'),
      notes: quotation?.notes ?? '',
    };
  });

  const { can } = useAuth();
  const canSend = can('customers:write');
  // Which button saved the form: "Save draft" (also Enter) or "Save and send".
  const sendAs = useRef<'draft' | 'sent'>('draft');
  const isDraft = !quotation || quotation.status === 'draft';

  const form = useForm({
    initialValues,
    rules: {
      // Only a new quotation picks its customer; an edited one keeps its customer or lead.
      customerId: lead || editing ? [] : [rules.required('Customer')],
      vehicle: [rules.required('Model and variant')],
      quotationDate: [rules.required('Quotation date')],
      validUntil: [rules.required('Valid until')],
      exShowroomPrice: [rules.required('Ex-showroom price'), wholeRupees('Ex-showroom price')],
      registrationCharges: [wholeRupees('Registration')],
      insuranceCharges: [wholeRupees('Insurance')],
      accessoriesCharges: [wholeRupees('Accessories')],
      extendedWarrantyCharges: [wholeRupees('Extended warranty')],
      otherCharges: [wholeRupees('Other charges')],
      discount: [wholeRupees('Discount')],
    },
    onSubmit: async (values) => {
      const [model = '', variant = ''] = values.vehicle.split('|');
      const amount = (field: PriceField) => Number(values[field].trim() || 0);
      const price: PriceBreakdown = {
        exShowroomPrice: amount('exShowroomPrice'),
        registrationCharges: amount('registrationCharges'),
        insuranceCharges: amount('insuranceCharges'),
        accessoriesCharges: amount('accessoriesCharges'),
        extendedWarrantyCharges: amount('extendedWarrantyCharges'),
        otherCharges: amount('otherCharges'),
        discount: amount('discount'),
      };
      const saved = quotation
        ? await updateQuotation(quotation.id, {
            ...price,
            salesExecutiveId: nullable(values.salesExecutiveId),
            model,
            variant,
            colour: nullable(values.colour),
            quotationDate: values.quotationDate,
            validUntil: values.validUntil,
            notes: nullable(values.notes),
          })
        : await createQuotation({
            ...price,
            customerId: optional(values.customerId),
            leadId: lead?.id,
            salesExecutiveId: optional(values.salesExecutiveId),
            model,
            variant,
            colour: optional(values.colour),
            quotationDate: values.quotationDate,
            validUntil: values.validUntil,
            status: 'draft',
            notes: optional(values.notes),
          });
      if (!isDraft || sendAs.current === 'draft') return onSaved(saved, false);
      // Roles that cannot message customers only mark it sent.
      if (!canSend) return onSaved(await setQuotationStatus(saved.id, 'sent'), false);
      // Already saved, so a failure here must not bring the form back: it would be made twice.
      const sent = await sendQuotationOnWhatsApp(saved.id).catch(() => undefined);
      onSaved(sent ?? saved, !sent);
    },
  });

  const items = catalogue.state.status === 'success' ? catalogue.state.data : [];
  const selected = findCatalogueItem(items, form.values.vehicle);
  const vehicleOptions = items.map((item) => ({
    value: catalogueKey(item),
    label: `${item.model} ${item.variant} · ${rupees(item.exShowroomPrice)}`,
  }));
  if (quotation && !selected && items.length > 0) {
    vehicleOptions.unshift({ value: catalogueKey(quotation), label: `${quotation.model} ${quotation.variant} (no longer in stock lists)` });
  }
  const colours = [...new Set([...(selected?.colours ?? []), ...(quotation?.colour ? [quotation.colour] : [])])];

  const chooseVehicle = (key: string) => {
    form.setValue('vehicle', key);
    const item = findCatalogueItem(items, key);
    if (item) form.setValue('exShowroomPrice', String(item.exShowroomPrice));
    if (item && form.values.colour && !item.colours.includes(form.values.colour)) form.setValue('colour', '');
  };

  // Started from a lead: pick its vehicle of interest once the catalogue has loaded.
  const prefilled = useRef(false);
  useEffect(() => {
    if (prefilled.current || quotation || !modelOfInterest || items.length === 0) return;
    prefilled.current = true;
    const wanted = modelOfInterest.trim().toLowerCase();
    const match = items.find((item) => `${item.model} ${item.variant}`.toLowerCase() === wanted);
    if (match && !form.values.vehicle) chooseVehicle(catalogueKey(match));
  });

  const numericPrice = Object.fromEntries(
    PRICE_LINES.map((line) => [line.key, Number(form.values[line.key].trim()) || 0]),
  ) as unknown as PriceBreakdown;
  const total = priceTotal(numericPrice);

  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      {catalogue.state.status === 'error' && (
        <Alert tone="error" title="Could not load the vehicle list">
          {catalogue.state.message}{' '}
          <Button size="sm" variant="secondary" onClick={catalogue.reload}>
            Retry
          </Button>
        </Alert>
      )}
      <fieldset className={records.group}>
        <legend className={records.groupTitle}>Customer</legend>
        <div className={records.formGrid}>
          {editing || lead ? (
            <TextField
              label={(quotation ? quotation.customerId : customerId) ? 'Customer' : 'Lead'}
              value={lead ? lead.label : `${quotation?.customerName ?? ''} · ${quotation?.customerPhone ?? ''}`}
              disabled
              readOnly
              hint={editing ? 'A quotation stays with its customer' : undefined}
            />
          ) : (
            <SelectField
              label="Customer"
              required
              placeholder={customers.state.status === 'loading' ? 'Loading customers…' : 'Choose a customer'}
              options={customers.state.status === 'success' ? customers.state.data : []}
              hint={customers.state.status === 'error' ? customers.state.message : 'Add new customers in CRM first'}
              {...form.field('customerId')}
            />
          )}
          <SelectField label="Sales executive" placeholder="Not assigned" options={executiveOptions(executives, initialValues.salesExecutiveId)} {...form.field('salesExecutiveId')} />
        </div>
      </fieldset>
      <fieldset className={records.group}>
        <legend className={records.groupTitle}>Car</legend>
        <div className={records.formGrid}>
          <SelectField
            label="Model and variant"
            required
            placeholder={catalogue.state.status === 'loading' ? 'Loading models…' : 'Choose a model'}
            options={vehicleOptions}
            hint={selected ? `${availabilityText(selected)}${selected.available < 1 ? ' · none free to book right now' : ''}` : undefined}
            {...form.field('vehicle')}
            onChange={(e) => chooseVehicle(e.target.value)}
          />
          <SelectField
            label="Colour"
            placeholder="Not decided yet"
            options={colours.map((c) => ({ value: c, label: c }))}
            hint="Needed before booking"
            disabled={!form.values.vehicle}
            {...form.field('colour')}
          />
        </div>
      </fieldset>
      <fieldset className={records.group}>
        <legend className={records.groupTitle}>Price</legend>
        <div className={records.formGrid3}>
          {PRICE_LINES.map((line) => (
            <RupeeField
              key={line.key}
              label={line.label}
              required={line.key === 'exShowroomPrice'}
              hint={line.key === 'exShowroomPrice' ? 'From Inventory; includes GST' : undefined}
              {...form.field(line.key)}
            />
          ))}
        </div>
      </fieldset>
      <fieldset className={records.group}>
        <legend className={records.groupTitle}>Validity and notes</legend>
        <div className={records.formGrid}>
          <TextField label="Quotation date" type="date" required max={localToday()} {...form.field('quotationDate')} />
          <TextField
            label="Valid until"
            type="date"
            required
            min={form.values.quotationDate}
            max={form.values.quotationDate ? addDays(form.values.quotationDate, 90) : undefined}
            hint="At most 90 days"
            {...form.field('validUntil')}
          />
          <div className={records.full}>
            <TextAreaField label="Notes" maxLength={1000} placeholder="Exchange vehicle, finance, offers discussed…" {...form.field('notes')} />
          </div>
        </div>
      </fieldset>
      <div className={records.formActions}>
        <span className={records.formTotal} aria-live="polite">
          On-road total <strong>{rupees(total)}</strong>
        </span>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        {isDraft ? (
          <>
            <Button type="submit" variant="secondary" loading={form.submitting && sendAs.current === 'draft'} disabled={form.submitting} onClick={() => (sendAs.current = 'draft')}>
              Save draft
            </Button>
            <Button type="submit" loading={form.submitting && sendAs.current === 'sent'} disabled={form.submitting} onClick={() => (sendAs.current = 'sent')}>
              {canSend ? 'Save and send' : 'Mark as sent'}
            </Button>
          </>
        ) : (
          <Button type="submit" loading={form.submitting}>
            Save changes
          </Button>
        )}
      </div>
    </form>
  );
}
