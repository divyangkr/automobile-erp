'use client';

import { useState } from 'react';
import type { BodyType, FuelType, Transmission, VariantView } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { RupeeField, SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { createVariant, updateVariant } from '@/lib/api/inventory';
import { useForm } from '@/lib/forms/useForm';
import { rules, type Validator } from '@/lib/forms/validation';
import { BODY_TYPE, FUEL_TYPE, TRANSMISSION, stringOptions } from '@/lib/inventory/labels';
import { nullable, optional, wholeNumber } from './shared';
import records from '@/components/ui/Records.module.css';

const whole =
  (label: string): Validator =>
  (value) =>
    !value.trim() || /^\d+$/.test(value.trim()) ? undefined : `${label} must be a whole number`;

/** "Polar White, Fiery Red" → ["Polar White", "Fiery Red"] */
const colourList = (value: string) =>
  value
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);

interface VariantFormProps {
  variant?: VariantView;
  onSaved: (variant: VariantView) => void;
  onCancel: () => void;
}

/** Add or edit a catalogue entry. Names cannot change once vehicles, quotations or bookings use them (the API says so). */
export function VariantForm({ variant, onSaved, onCancel }: VariantFormProps) {
  const [initialValues] = useState(() => ({
    manufacturer: variant?.manufacturer ?? 'Navika Motors',
    model: variant?.model ?? '',
    variant: variant?.variant ?? '',
    bodyType: variant?.bodyType ?? '',
    fuelType: variant?.fuelType ?? '',
    transmission: variant?.transmission ?? '',
    colours: variant?.colours.join(', ') ?? '',
    exShowroomPrice: variant ? String(variant.exShowroomPrice) : '',
    engine: variant?.engine ?? '',
    powerBhp: variant?.powerBhp ? String(variant.powerBhp) : '',
    mileage: variant?.mileage ?? '',
    seatingCapacity: variant ? String(variant.seatingCapacity) : '5',
    active: variant ? String(variant.active) : 'true',
    notes: variant?.notes ?? '',
  }));

  const form = useForm({
    initialValues,
    rules: {
      manufacturer: [rules.required('Manufacturer')],
      model: [rules.required('Model')],
      variant: [rules.required('Variant')],
      bodyType: [rules.required('Body type')],
      fuelType: [rules.required('Fuel type')],
      transmission: [rules.required('Transmission')],
      colours: [rules.required('Colours')],
      exShowroomPrice: [rules.required('Ex-showroom price'), whole('Ex-showroom price')],
      powerBhp: [whole('Power')],
      seatingCapacity: [rules.required('Seating capacity'), whole('Seating capacity')],
    },
    onSubmit: async (values) => {
      const common = {
        manufacturer: values.manufacturer,
        model: values.model,
        variant: values.variant,
        bodyType: values.bodyType as BodyType,
        fuelType: values.fuelType as FuelType,
        transmission: values.transmission as Transmission,
        colours: colourList(values.colours),
        exShowroomPrice: Number(values.exShowroomPrice),
        seatingCapacity: Number(values.seatingCapacity),
        active: values.active === 'true',
      };
      const saved = variant
        ? await updateVariant(variant.id, {
            ...common,
            engine: nullable(values.engine),
            powerBhp: wholeNumber(values.powerBhp) ?? null,
            mileage: nullable(values.mileage),
            notes: nullable(values.notes),
          })
        : await createVariant({
            ...common,
            engine: optional(values.engine),
            powerBhp: wholeNumber(values.powerBhp),
            mileage: optional(values.mileage),
            notes: optional(values.notes),
          });
      onSaved(saved);
    },
  });

  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <fieldset className={records.group}>
        <legend className={records.groupTitle}>Model</legend>
        <div className={records.formGrid3}>
          <TextField label="Manufacturer" required maxLength={60} {...form.field('manufacturer')} />
          <TextField label="Model" required maxLength={60} {...form.field('model')} />
          <TextField label="Variant" required maxLength={60} {...form.field('variant')} />
        </div>
      </fieldset>
      <fieldset className={records.group}>
        <legend className={records.groupTitle}>Specification</legend>
        <div className={records.formGrid3}>
          <SelectField label="Body type" required placeholder="Choose" options={stringOptions(BODY_TYPE)} {...form.field('bodyType')} />
          <SelectField label="Fuel type" required placeholder="Choose" options={stringOptions(FUEL_TYPE)} {...form.field('fuelType')} />
          <SelectField label="Transmission" required placeholder="Choose" options={stringOptions(TRANSMISSION)} {...form.field('transmission')} />
          <TextField label="Engine" maxLength={100} hint="e.g. 1197 cc, 4-cylinder petrol" {...form.field('engine')} />
          <TextField label="Power (bhp)" inputMode="numeric" {...form.field('powerBhp')} />
          <TextField label="Mileage or range" maxLength={60} hint="e.g. 19.8 km/l or 452 km range" {...form.field('mileage')} />
          <TextField label="Seating capacity" required inputMode="numeric" {...form.field('seatingCapacity')} />
        </div>
      </fieldset>
      <fieldset className={records.group}>
        <legend className={records.groupTitle}>Sale</legend>
        <div className={records.formGrid}>
          <RupeeField label="Ex-showroom price (₹)" required hint="Including GST" {...form.field('exShowroomPrice')} />
          <SelectField
            label="On sale"
            options={[
              { value: 'true', label: 'Active: can be quoted and ordered' },
              { value: 'false', label: 'Inactive: kept for records only' },
            ]}
            {...form.field('active')}
          />
          <div className={records.full}>
            <TextField label="Colours" required hint="Separate colours with commas" {...form.field('colours')} />
          </div>
          <div className={records.full}>
            <TextAreaField label="Notes" maxLength={1000} {...form.field('notes')} />
          </div>
        </div>
      </fieldset>
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          {variant ? 'Save variant' : 'Add variant'}
        </Button>
      </div>
    </form>
  );
}
