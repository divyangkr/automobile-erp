'use client';

import { useState } from 'react';
import type { PurchaseOrderDetail, PurchaseOrderLineInput, VariantView } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { RupeeField, SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { createPurchaseOrder, updatePurchaseOrder } from '@/lib/api/inventory';
import { localToday } from '@/lib/dashboard/date-range';
import { formatInr } from '@/lib/format';
import { useForm } from '@/lib/forms/useForm';
import { nullable, optional, rupees, variantOptions, wholeNumber } from './shared';
import records from '@/components/ui/Records.module.css';

export interface DraftLine {
  variantId: string;
  colour?: string;
  quantity?: number;
  unitCost?: number;
}

interface LineState {
  key: number;
  variantId: string;
  colour: string;
  quantity: string;
  unitCost: string;
}

type LineErrors = Partial<Record<'variantId' | 'colour' | 'quantity' | 'unitCost', string>>;

interface PurchaseOrderFormProps {
  /** The draft being edited; omit for a new order. */
  order?: PurchaseOrderDetail;
  variants: VariantView[];
  /** Lines to start a new order with, e.g. from purchase planning. */
  start?: DraftLine[];
  onSaved: (order: PurchaseOrderDetail) => void;
  onCancel: () => void;
}

let nextKey = 1;
const blank = (line: Partial<DraftLine> = {}, variants: VariantView[] = []): LineState => ({
  key: nextKey++,
  variantId: line.variantId ?? '',
  colour: line.colour ?? variants.find((v) => v.id === line.variantId)?.colours[0] ?? '',
  quantity: String(line.quantity ?? 1),
  unitCost: line.unitCost ? String(line.unitCost) : '',
});

/**
 * A new purchase order or a change to a draft: vehicles to order (variant, colour, quantity, dealer cost) and the
 * expected delivery. It is saved as a draft (the planned requirement) and placed from its page.
 */
export function PurchaseOrderForm({ order, variants, start, onSaved, onCancel }: PurchaseOrderFormProps) {
  const today = localToday();
  const [lines, setLines] = useState<LineState[]>(() =>
    order ? order.lines.map((l) => blank(l, variants)) : start?.length ? start.map((l) => blank(l, variants)) : [blank()],
  );
  const [lineErrors, setLineErrors] = useState<Record<number, LineErrors>>({});
  const [initialValues] = useState(() => ({
    manufacturer: order?.manufacturer ?? '',
    expectedDeliveryDate: order?.expectedDeliveryDate ?? '',
    notes: order?.notes ?? '',
  }));

  const setLine = (key: number, field: keyof Omit<LineState, 'key'>, value: string) => {
    setLines((rows) => rows.map((r) => (r.key !== key ? r : field === 'variantId' ? { ...r, variantId: value, colour: '' } : { ...r, [field]: value })));
    setLineErrors((errors) => (errors[key]?.[field as keyof LineErrors] ? { ...errors, [key]: { ...errors[key], [field]: undefined } } : errors));
  };

  const checkLines = (): PurchaseOrderLineInput[] | undefined => {
    const errors: Record<number, LineErrors> = {};
    const seen = new Set<string>();
    for (const l of lines) {
      const e: LineErrors = {};
      if (!l.variantId) e.variantId = 'Choose the model and variant';
      if (!l.colour) e.colour = 'Choose a colour';
      const qty = Number(l.quantity);
      if (!/^\d+$/.test(l.quantity.trim()) || qty < 1 || qty > 50) e.quantity = 'Between 1 and 50';
      if (l.unitCost.trim() && !/^\d+$/.test(l.unitCost.trim())) e.unitCost = 'Enter whole rupees';
      const key = `${l.variantId}|${l.colour}`;
      if (l.variantId && l.colour && seen.has(key)) e.colour = 'Already on the order';
      seen.add(key);
      if (Object.keys(e).length > 0) errors[l.key] = e;
    }
    setLineErrors(errors);
    if (Object.keys(errors).length > 0) return undefined;
    return lines.map((l) => ({ variantId: l.variantId, colour: l.colour, quantity: Number(l.quantity), unitCost: wholeNumber(l.unitCost) }));
  };

  const form = useForm({
    initialValues,
    rules: {},
    onSubmit: async (values) => {
      const checked = checkLines();
      if (!checked) return;
      if (order) {
        onSaved(
          await updatePurchaseOrder(order.id, {
            lines: checked,
            ...(values.manufacturer.trim() ? { manufacturer: values.manufacturer.trim() } : {}),
            expectedDeliveryDate: nullable(values.expectedDeliveryDate),
            notes: nullable(values.notes),
          }),
        );
      } else {
        onSaved(
          await createPurchaseOrder({
            lines: checked,
            manufacturer: optional(values.manufacturer),
            expectedDeliveryDate: optional(values.expectedDeliveryDate),
            notes: optional(values.notes),
          }),
        );
      }
    },
  });

  const total = lines.reduce((sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.unitCost) || 0), 0);
  const count = lines.reduce((sum, l) => sum + (Number(l.quantity) || 0), 0);

  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <fieldset className={records.group}>
        <legend className={records.groupTitle}>Vehicles to order</legend>
        {lines.map((l, index) => {
          const variant = variants.find((v) => v.id === l.variantId);
          const errors = lineErrors[l.key] ?? {};
          return (
            <div key={l.key} className={records.formGrid} aria-label={`Line ${index + 1}`} role="group">
              <SelectField
                label={`Model and variant (line ${index + 1})`}
                required
                placeholder="Choose from the catalogue"
                options={variantOptions(variants, true)}
                value={l.variantId}
                error={errors.variantId}
                onChange={(e) => setLine(l.key, 'variantId', e.target.value)}
              />
              <SelectField
                label="Colour"
                required
                placeholder={variant ? 'Choose a colour' : 'Choose the variant first'}
                options={(variant?.colours ?? []).map((c) => ({ value: c, label: c }))}
                disabled={!variant}
                value={l.colour}
                error={errors.colour}
                onChange={(e) => setLine(l.key, 'colour', e.target.value)}
              />
              <TextField label="Quantity" required inputMode="numeric" maxLength={2} value={l.quantity} error={errors.quantity} onChange={(e) => setLine(l.key, 'quantity', e.target.value)} />
              <RupeeField
                label="Unit cost (₹)"
                hint={variant ? `Dealer cost; list price ${rupees(variant.exShowroomPrice)}` : 'Dealer cost, if known'}
                value={l.unitCost}
                error={errors.unitCost}
                onChange={(e) => setLine(l.key, 'unitCost', e.target.value)}
              />
              {lines.length > 1 && (
                <div className={records.full}>
                  <button type="button" className={records.linkButton} onClick={() => setLines((rows) => rows.filter((r) => r.key !== l.key))}>
                    Remove line {index + 1}
                  </button>
                </div>
              )}
            </div>
          );
        })}
        <div>
          <Button variant="secondary" size="sm" onClick={() => setLines((rows) => [...rows, blank()])} disabled={lines.length >= 20}>
            Add a line
          </Button>
        </div>
      </fieldset>
      <fieldset className={records.group}>
        <legend className={records.groupTitle}>Order</legend>
        <div className={records.formGrid}>
          <TextField label="Manufacturer" maxLength={60} placeholder="From the catalogue" {...form.field('manufacturer')} />
          <TextField label="Expected delivery" type="date" min={today} {...form.field('expectedDeliveryDate')} />
          <div className={records.full}>
            <TextAreaField label="Notes" maxLength={1000} {...form.field('notes')} />
          </div>
        </div>
      </fieldset>
      <p className={records.muted}>
        {count} {count === 1 ? 'vehicle' : 'vehicles'}
        {total > 0 ? ` · ${formatInr(total)} at dealer cost` : ''}. Saved as a draft; place it from its page.
      </p>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          {order ? 'Save draft' : 'Save draft order'}
        </Button>
      </div>
    </form>
  );
}
