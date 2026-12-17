/**
 * Client-side form validation. These checks give instant feedback; the API
 * validates again and remains the source of truth (its field errors are shown
 * the same way, see useForm).
 */
export type Validator = (value: string) => string | undefined;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_MOBILE = /^(\+91|0)?[6-9]\d{9}$/;

export const rules = {
  required:
    (label: string): Validator =>
    (value) =>
      value.trim() ? undefined : `${label} is required`,
  email:
    (label = 'Email'): Validator =>
    (value) =>
      !value.trim() || EMAIL.test(value.trim()) ? undefined : `${label} must be a valid email address`,
  phone:
    (label = 'Phone'): Validator =>
    (value) =>
      !value.trim() || INDIAN_MOBILE.test(value.replace(/[\s-]/g, ''))
        ? undefined
        : `${label} must be a 10-digit Indian mobile number`,
  minLength:
    (label: string, min: number): Validator =>
    (value) =>
      !value || value.trim().length >= min ? undefined : `${label} must be at least ${min} characters`,
};

export type FormErrors<K extends string> = Partial<Record<K, string>>;

/** Runs each field's validators in order and keeps the first message per field. */
export function validateValues<K extends string>(
  values: Record<K, string>,
  schema: Partial<Record<K, Validator[]>>,
): FormErrors<K> {
  const errors: FormErrors<K> = {};
  for (const field of Object.keys(schema) as K[]) {
    for (const validator of schema[field] ?? []) {
      const message = validator(values[field] ?? '');
      if (message) {
        errors[field] = message;
        break;
      }
    }
  }
  return errors;
}
