'use client';

import { useState } from 'react';
import type { EmployeeDetail } from '@erp/shared-types';
import { nullable, optional } from '@/components/crm/shared';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { FieldGroup, SelectField, TextAreaField, TextField } from '@/components/ui/FormField';
import { createEmployee, updateEmployee } from '@/lib/api/employees';
import { localToday } from '@/lib/dashboard/date-range';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useDepartmentOptions } from './shared';
import records from '@/components/ui/Records.module.css';

interface EmployeeFormProps {
  employee?: EmployeeDetail;
  onSaved: (employee: EmployeeDetail) => void;
  onCancel: () => void;
}

/** Create or edit an employee profile. Status changes are separate (Make inactive / Reactivate). */
export function EmployeeForm({ employee, onSaved, onCancel }: EmployeeFormProps) {
  const departments = useDepartmentOptions();
  const [initialValues] = useState(() => ({
    fullName: employee?.fullName ?? '',
    designation: employee?.designation ?? '',
    departmentId: employee?.departmentId ?? '',
    phone: employee?.phone ?? '',
    email: employee?.email ?? '',
    joinedOn: employee?.joinedOn ?? localToday(),
    address: employee?.address ?? '',
  }));
  const form = useForm({
    initialValues,
    rules: {
      fullName: [rules.required('Full name'), rules.minLength('Full name', 2)],
      designation: [rules.required('Designation'), rules.minLength('Designation', 2)],
      departmentId: [rules.required('Department')],
      phone: [rules.required('Phone'), rules.phone()],
      email: [rules.required('Email'), rules.email()],
      joinedOn: [rules.required('Joining date')],
    },
    onSubmit: async (values) => {
      const fields = {
        fullName: values.fullName.trim(),
        designation: values.designation.trim(),
        departmentId: values.departmentId,
        phone: values.phone.replace(/[\s-]/g, ''),
        email: values.email.trim(),
        joinedOn: values.joinedOn,
      };
      const saved = employee
        ? await updateEmployee(employee.id, { ...fields, address: nullable(values.address) })
        : await createEmployee({ ...fields, address: optional(values.address) });
      onSaved(saved);
    },
  });

  return (
    <form className={records.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={records.formGrid}>
        <FieldGroup title="Job">
          <TextField label="Full name" required maxLength={100} autoComplete="off" {...form.field('fullName')} />
          <TextField label="Designation" required maxLength={100} placeholder="e.g. Sales Consultant" {...form.field('designation')} />
          <SelectField label="Department" required placeholder="Choose a department" options={departments} {...form.field('departmentId')} />
          <TextField label="Joining date" type="date" required max={localToday()} {...form.field('joinedOn')} />
        </FieldGroup>
        <FieldGroup title="Contact">
          <TextField label="Phone" required inputMode="tel" autoComplete="off" hint="10-digit mobile number" {...form.field('phone')} />
          <TextField label="Email" type="email" required autoComplete="off" {...form.field('email')} />
        </FieldGroup>
      </div>
      <TextAreaField label="Address" maxLength={300} {...form.field('address')} />
      <div className={records.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          {employee ? 'Save employee' : 'Add employee'}
        </Button>
      </div>
    </form>
  );
}
