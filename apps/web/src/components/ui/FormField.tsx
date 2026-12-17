'use client';

import {
  useId,
  useLayoutEffect,
  useRef,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import records from './Records.module.css';
import styles from './FormField.module.css';

interface FieldFrameProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  unmet?: boolean;
  children: ReactNode;
}

/** Label, control, hint and error message, wired up for screen readers. */
function FieldFrame({ id, label, hint, error, required, unmet, children }: FieldFrameProps) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {required && <span className={styles.required} aria-hidden="true"> *</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className={styles.error}>
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className={unmet ? styles.error : styles.hint}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}

function describedBy(id: string, error?: string, hint?: string): string | undefined {
  if (error) return `${id}-error`;
  return hint ? `${id}-hint` : undefined;
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  hint?: string;
  error?: string;
  /** The hint states a rule that is not met: the field looks like one with an error. */
  unmet?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function TextField({ label, hint, error, unmet, required, className, ...input }: TextFieldProps) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} required={required} unmet={unmet}>
      <input
        id={id}
        className={[styles.control, className].filter(Boolean).join(' ')}
        aria-invalid={error || unmet ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        aria-required={required || undefined}
        {...input}
      />
    </FieldFrame>
  );
}

/** "1145000" → "11,45,000". Anything that is not a whole number is shown as typed, so its error makes sense. */
function groupRupees(value: string): string {
  const match = /^(-?)(\d+)$/.exec(value);
  return match ? `${match[1]}${match[2].replace(/(\d)(?=(\d\d)+\d$)/g, '$1,')}` : value;
}

interface RupeeFieldProps extends Omit<TextFieldProps, 'value' | 'onChange' | 'type'> {
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}

/**
 * An amount in rupees, grouped the Indian way as it is typed. The form's value stays plain digits ("1145000"), so
 * validating and saving it are the same as for any text field.
 */
export function RupeeField({ value, onChange, className, ...rest }: RupeeFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  // Characters to the right of the cursor, so it stays put when commas come and go.
  const after = useRef<number>(undefined);
  const shown = groupRupees(value);

  useLayoutEffect(() => {
    if (after.current === undefined || !input.current) return;
    let position = shown.length;
    for (let left = after.current; left > 0 && position > 0; position--) if (shown[position - 1] !== ',') left--;
    after.current = undefined;
    if (document.activeElement === input.current) input.current.setSelectionRange(position, position);
  });

  return (
    <TextField
      inputMode="numeric"
      autoComplete="off"
      {...rest}
      ref={input}
      className={[styles.rupees, className].filter(Boolean).join(' ')}
      value={shown}
      onChange={(event) => {
        const { value: typed, selectionStart } = event.target;
        after.current = typed.slice(selectionStart ?? typed.length).replace(/,/g, '').length;
        onChange({ ...event, target: { ...event.target, value: typed.replace(/[,₹\s]/g, '').replace(/^(-?)0+(?=\d)/, '$1') } });
      }}
    />
  );
}

/** Related fields inside a form grid. On phones they get a small heading; wider screens show the grid as one. */
export function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className={records.fields}>
      <legend className={records.fieldsTitle}>{title}</legend>
      {children}
    </fieldset>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  label: string;
  options: SelectOption[];
  /** Text for an empty first option, e.g. "Choose a role". */
  placeholder?: string;
  hint?: string;
  error?: string;
}

export function SelectField({ label, options, placeholder, hint, error, required, className, ...select }: SelectFieldProps) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} required={required}>
      <select
        id={id}
        className={[styles.control, styles.select, className].filter(Boolean).join(' ')}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        aria-required={required || undefined}
        {...select}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldFrame>
  );
}

interface TextAreaFieldProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  label: string;
  hint?: string;
  error?: string;
}

export function TextAreaField({ label, hint, error, required, className, rows = 3, ...textarea }: TextAreaFieldProps) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} required={required}>
      <textarea
        id={id}
        rows={rows}
        className={[styles.control, styles.textarea, className].filter(Boolean).join(' ')}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        aria-required={required || undefined}
        {...textarea}
      />
    </FieldFrame>
  );
}
