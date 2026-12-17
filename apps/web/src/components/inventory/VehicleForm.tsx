'use client';

import { useState } from 'react';
import type { VariantView, VehicleDetail } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { RupeeField, SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { createVehicle, updateVehicle } from '@/lib/api/inventory';
import { localToday } from '@/lib/dashboard/date-range';
import { useForm } from '@/lib/forms/useForm';
import { rules, type Validator } from '@/lib/forms/validation';
import { nullable, optional, rupees, variantOptions, wholeNumber } from './shared';
import records from '@/components/ui/Records.module.css';

const VIN = /^[A-HJ-NPR-Z0-9]{17}$/;
const vin: Validator = (value) =>
  !value.trim() || VIN.test(value.trim().toUpperCase()) ? undefined : 'VIN must be 17 letters or digits (no I, O or Q)';
const wholeRupees: Validator = (value) => (!value.trim() || /^\d+$/.test(value.trim()) ? undefined : 'Enter whole rupees');

interface VehicleFormProps {
  /** The vehicle being edited; omit to add an incoming vehicle. */
  vehicle?: VehicleDetail;
  variants: VariantView[];
  onSaved: (vehicle: VehicleDetail) => void;
  onCancel: () => void;
}

/**
 * Add an incoming vehicle or edit a vehicle's record. Status is never edited here: arrival and inspection have
 * their own steps, and Sales reserves and delivers vehicles.
 */
export function VehicleForm({ vehicle, variants, onSaved, onCancel }: VehicleFormProps) {
  const editing = Boolean(vehicle);
  const today = localToday();
  const [initialValues] = useState(() => ({
    variantId: vehicle?.variantId ?? '',
    colour: vehicle?.colour ?? '',
    vin: vehicle?.vin ?? '',
    engineNumber: vehicle?.engineNumber ?? '',
    manufacturerRef: vehicle?.manufacturerRef ?? '',
    purchasePrice: vehicle?.purchasePrice ? String(vehicle.purchasePrice) : '',
    arrival: 'transit',
    expectedOn: vehicle?.expectedOn ?? '',
    receivedOn: today,
    notes: vehicle?.notes ?? '',
  }));

  const form = useForm({
    initialValues,
    rules: {
      variantId: [rules.required('Model and variant')],
      colour: [rules.required('Colour')],
      vin: [rules.required('VIN'), vin],
      engineNumber: [rules.required('Engine number'), rules.minLength('Engine number', 6)],
      purchasePrice: [wholeRupees],
    },
    onSubmit: async (values) => {
      if (vehicle) {
        const saved = await updateVehicle(vehicle.id, {
          vin: values.vin,
          engineNumber: values.engineNumber,
          colour: values.colour,
          manufacturerRef: nullable(values.manufacturerRef),
          purchasePrice: wholeNumber(values.purchasePrice) ?? null,
          ...(vehicle.status === 'in_transit' ? { expectedOn: nullable(values.expectedOn) } : {}),
          notes: nullable(values.notes),
        });
        onSaved(saved);
      } else {
        const arrived = values.arrival === 'arrived';
        const saved = await createVehicle({
          variantId: values.variantId,
          vin: values.vin,
          engineNumber: values.engineNumber,
          colour: values.colour,
          manufacturerRef: optional(values.manufacturerRef),
          purchasePrice: wholeNumber(values.purchasePrice),
          expectedOn: arrived ? undefined : optional(values.expectedOn),
          receivedOn: arrived ? values.receivedOn : undefined,
          notes: optional(values.notes),
        });
        onSaved(saved);
      }
    },
  });

  const variant = variants.find((v) => v.id === form.values.variantId);
  const colours = variant?.colours ?? (vehicle ? [vehicle.colour] : []);
  const colourLocked = vehicle?.status === 'allotted';

  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <fieldset className={records.group}>
        <legend className={records.groupTitle}>Car</legend>
        <div className={records.formGrid}>
          <SelectField
            label="Model and variant"
            required
            placeholder="Choose from the catalogue"
            options={variantOptions(variants, !editing)}
            disabled={editing}
            hint={
              editing
                ? 'Fixed once the vehicle is recorded'
                : variant
                  ? `${variant.manufacturer} · indicative price ${rupees(variant.exShowroomPrice)}`
                  : 'Active catalogue variants'
            }
            {...form.field('variantId')}
            onChange={(e) => {
              form.setValue('variantId', e.target.value);
              form.setValue('colour', '');
            }}
          />
          <SelectField
            label="Colour"
            required
            placeholder={variant || vehicle ? 'Choose a colour' : 'Choose the variant first'}
            options={colours.map((c) => ({ value: c, label: c }))}
            disabled={colourLocked || (!variant && !vehicle)}
            hint={colourLocked ? 'Reserved for a booking of this colour' : undefined}
            {...form.field('colour')}
          />
          <TextField label="VIN (chassis number)" required maxLength={17} autoComplete="off" {...form.field('vin')} />
          <TextField label="Engine number" required maxLength={30} autoComplete="off" {...form.field('engineNumber')} />
        </div>
      </fieldset>
      <fieldset className={records.group}>
        <legend className={records.groupTitle}>Supply</legend>
        <div className={records.formGrid}>
          <TextField label="Manufacturer reference" maxLength={60} hint="Dispatch or invoice number" {...form.field('manufacturerRef')} />
          <RupeeField label="Purchase price (₹)" hint="Dealer cost, for Finance" {...form.field('purchasePrice')} />
          {!editing && (
            <SelectField
              label="Arrival"
              options={[
                { value: 'transit', label: 'In transit from the manufacturer' },
                { value: 'arrived', label: 'Already arrived in the yard' },
              ]}
              {...form.field('arrival')}
            />
          )}
          {!editing && form.values.arrival === 'arrived' ? (
            <TextField label="Arrival date" type="date" required max={today} hint="It still needs its inspection" {...form.field('receivedOn')} />
          ) : (
            (!editing || vehicle?.status === 'in_transit') && <TextField label="Expected arrival" type="date" {...form.field('expectedOn')} />
          )}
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
          {editing ? 'Save vehicle' : 'Add vehicle'}
        </Button>
      </div>
    </form>
  );
}
