'use client';

import type { Role, RoleKey, User } from '@erp/shared-types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { FieldGroup, SelectField, TextField } from '@/components/ui/FormField';
import { usersApi } from '@/lib/api/admin';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import styles from '@/components/ui/Records.module.css';

const INITIAL_VALUES = { name: '', email: '', role: '', password: '' };

interface CreateUserFormProps {
  roles: Role[];
  onCreated: (user: User) => void;
  onCancel: () => void;
}

/** Example of the standard form pattern: client rules, API errors on fields, busy state. */
export function CreateUserForm({ roles, onCreated, onCancel }: CreateUserFormProps) {
  const form = useForm({
    initialValues: INITIAL_VALUES,
    rules: {
      name: [rules.required('Name'), rules.minLength('Name', 2)],
      email: [rules.required('Email'), rules.email()],
      role: [rules.required('Role')],
      password: [rules.required('Password'), rules.minLength('Password', 8)],
    },
    onSubmit: async (values) => {
      const user = await usersApi.create({
        name: values.name.trim(),
        email: values.email.trim(),
        role: values.role as RoleKey,
        password: values.password,
      });
      onCreated(user);
    },
  });

  return (
    <form className={styles.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
      {form.formError && <Alert tone="error">{form.formError}</Alert>}
      <div className={styles.formGrid}>
        <FieldGroup title="Person">
          <TextField label="Full name" autoComplete="off" required {...form.field('name')} />
          <TextField label="Email" type="email" autoComplete="off" required {...form.field('email')} />
        </FieldGroup>
        <FieldGroup title="Access">
          <SelectField
            label="Role"
            required
            placeholder="Choose a role"
            options={roles.map((role) => ({ value: role.id, label: role.name }))}
            {...form.field('role')}
          />
          <TextField
            label="Temporary password"
            type="password"
            autoComplete="new-password"
            hint="At least 8 characters"
            required
            {...form.field('password')}
          />
        </FieldGroup>
      </div>
      <div className={styles.formActions}>
        <Button variant="secondary" onClick={onCancel} disabled={form.submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={form.submitting}>
          Create user
        </Button>
      </div>
    </form>
  );
}
