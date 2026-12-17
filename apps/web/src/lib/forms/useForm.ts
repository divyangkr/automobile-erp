'use client';

import { useCallback, useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiError, errorMessage } from '@/lib/api/client';
import { validateValues, type FormErrors, type Validator } from './validation';

interface UseFormOptions<K extends string> {
  initialValues: Record<K, string>;
  /** Client-side rules per field. */
  rules?: Partial<Record<K, Validator[]>>;
  /** Called with valid values. Throw (e.g. let an ApiError through) to show errors. */
  onSubmit: (values: Record<K, string>) => Promise<void>;
}

/**
 * Small form helper used by every form:
 * - validates on submit with the given rules;
 * - shows API validation errors (400 `details`) next to the matching fields;
 * - shows any other failure as a form-level message;
 * - tracks the submitting state to disable the submit button.
 */
export function useForm<K extends string>({ initialValues, rules, onSubmit }: UseFormOptions<K>) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<FormErrors<K>>({});
  const [formError, setFormError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  const setValue = useCallback((field: K, value: string) => {
    setValues((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => (previous[field] ? { ...previous, [field]: undefined } : previous));
  }, []);

  /** Props for an input, select or textarea: name, value, onChange and error. */
  const field = (name: K) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setValue(name, event.target.value),
  });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(undefined);
    const clientErrors = rules ? validateValues(values, rules) : {};
    setErrors(clientErrors);
    if (Object.values(clientErrors).some(Boolean)) return;

    setSubmitting(true);
    try {
      await onSubmit(values);
    } catch (error) {
      const fieldErrors = error instanceof ApiError ? error.fieldErrors : {};
      const known = Object.keys(fieldErrors).filter((name) => name in values) as K[];
      if (known.length > 0) {
        setErrors(Object.fromEntries(known.map((name) => [name, fieldErrors[name]])) as FormErrors<K>);
        const other = Object.keys(fieldErrors).filter((name) => !(name in values));
        if (other.length > 0) setFormError(other.map((name) => fieldErrors[name]).join(' '));
      } else {
        setFormError(errorMessage(error));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const reset = useCallback(() => {
    setValues(initialValues);
    setErrors({});
    setFormError(undefined);
  }, [initialValues]);

  return { values, errors, formError, submitting, field, setValue, handleSubmit, reset };
}
