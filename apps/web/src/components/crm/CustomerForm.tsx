'use client';

import { useState } from 'react';
import type { Customer } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { FieldGroup, TextField } from '@/components/ui/FormField';
import { customersApi } from '@/lib/api/crm';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { nullable, optional } from './shared';
import styles from '@/components/ui/Records.module.css';

interface CustomerFormProps {
  customer?: Customer;
  onSaved: (customer: Customer) => void;
  onCancel: () => void;
}

/** Create or edit a customer. A phone number already used by another customer is rejected by the API. */
export function CustomerForm({ customer, onSaved, onCancel }: CustomerFormProps) {
  const [initialValues] = useState(() => ({
    fullName: customer?.fullName ?? '',
    phone: customer?.phone ?? '',
    email: customer?.email ?? '',
    address: customer?.address ?? '',
    city: customer?.city ?? '',
  }));

  const form = useForm({
    initialValues,
    rules: {
      fullName: [rules.required('Full name'), rules.minLength('Full name', 2)],
      phone: [rules.required('Phone'), rules.phone()],
      email: [rules.email()],
    },
    onSubmit: async (values) => {
      const saved = customer
        ? await customersApi.update(customer.id, {
            fullName: values.fullName.trim(),
            phone: values.phone.trim(),
            email: nullable(values.email),
            address: nullable(values.address),
            city: nullable(values.city),
          })
        : await customersApi.create({
            fullName: values.fullName.trim(),
            phone: values.phone.trim(),
            email: optional(values.email),
            address: optional(values.address),
            city: optional(values.city),
          });
      onSaved(saved);
    },
  });

  return (
    <form className={styles.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={styles.formGrid}>
        <FieldGroup title="Contact">
          <TextField label="Full name" required autoComplete="off" maxLength={100} {...form.field('fullName')} />
          <TextField label="Phone" type="tel" inputMode="tel" required autoComplete="off" hint="10-digit mobile, unique" {...form.field('phone')} />
          <TextField label="Email" type="email" autoComplete="off" {...form.field('email')} />
        </FieldGroup>
        <FieldGroup title="Address">
          <TextField label="City" maxLength={60} {...form.field('city')} />
          <div className={styles.full}>
            <TextField label="Address" maxLength={200} placeholder="Street and area" {...form.field('address')} />
          </div>
        </FieldGroup>
      </div>
      <div className={styles.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          {customer ? 'Save changes' : 'Add customer'}
        </Button>
      </div>
    </form>
  );
}
