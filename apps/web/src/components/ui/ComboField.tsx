'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { usePhone } from '@/lib/hooks/usePhone';
import { SelectField, type SelectOption } from './FormField';
import field from './FormField.module.css';
import styles from './ComboField.module.css';

interface ComboFieldProps {
  label: string;
  options: SelectOption[];
  /** The "everything" choice, e.g. "All statuses". Shown as the placeholder and as the first option. */
  placeholder?: string;
  value: string;
  /** Same shape as a select's change event, so a SelectField can be swapped for a ComboField. */
  onChange: (event: { target: { value: string } }) => void;
  hint?: string;
  disabled?: boolean;
  /** Extra class on the outer element, for compact toolbars. */
  className?: string;
}

/** A filter: a list you can type into, or the phone's own picker. */
export function ComboField({ className, ...props }: ComboFieldProps) {
  const phone = usePhone();
  if (!phone) return <TypeableField {...props} className={className} />;
  const { onChange, ...select } = props;
  return <SelectField {...select} onChange={(event) => onChange({ target: { value: event.target.value } })} />;
}

/**
 * A filter you can type into: the list narrows to the options containing what was typed.
 * Enter or a click picks one; clearing the text (or picking the placeholder) goes back to "all".
 * Leaving the field picks the first match, or puts back the current choice if nothing matches.
 */
function TypeableField({ label, options, placeholder, value, onChange, hint, disabled, className }: ComboFieldProps) {
  const id = useId();
  const listId = `${id}-list`;
  const all = useMemo(() => (placeholder !== undefined ? [{ value: '', label: placeholder }, ...options] : options), [options, placeholder]);
  const selectedLabel = options.find((o) => o.value === value)?.label ?? '';
  const [text, setText] = useState(selectedLabel);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  // Follow changes made elsewhere (clear filters, links that set a filter).
  useEffect(() => {
    if (!open) setText(selectedLabel);
  }, [selectedLabel, open]);

  const query = typed ? text.trim().toLowerCase() : '';
  const shown = query ? all.filter((o) => o.value !== '' && o.label.toLowerCase().includes(query)) : all;

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const choose = (option: SelectOption | undefined) => {
    const next = option ?? all.find((o) => o.value === value);
    setOpen(false);
    setTyped(false);
    setText(next && next.value !== '' ? next.label : '');
    if (next && next.value !== value) onChange({ target: { value: next.value } });
  };

  const settle = () => {
    if (!open && !typed) return;
    const q = text.trim().toLowerCase();
    if (!q) return choose(all.find((o) => o.value === '') ?? undefined);
    choose(all.find((o) => o.label.toLowerCase() === q) ?? shown.find((o) => o.value !== '') ?? undefined);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(Math.max(shown.findIndex((o) => o.value === value), 0));
        return;
      }
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (shown.length ? (i + step + shown.length) % shown.length : 0));
    } else if (event.key === 'Enter') {
      if (open) {
        event.preventDefault();
        choose(shown[active] ?? undefined);
      }
    } else if (event.key === 'Escape') {
      if (open) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        setTyped(false);
        setText(selectedLabel);
      }
    }
  };

  return (
    <div className={[field.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={id} className={field.label}>
        {label}
      </label>
      <div className={styles.wrap}>
        <input
          id={id}
          className={[field.control, styles.input].join(' ')}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${id}-opt-${active}` : undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          autoComplete="off"
          placeholder={placeholder ?? 'Type to search'}
          value={text}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            setTyped(true);
            setOpen(true);
            setActive(0);
          }}
          onFocus={(e) => e.target.select()}
          onClick={() => {
            if (!open) {
              setOpen(true);
              setActive(Math.max(shown.findIndex((o) => o.value === value), 0));
            }
          }}
          onBlur={settle}
          onKeyDown={onKeyDown}
        />
        <span className={styles.chevron} aria-hidden="true" />
        {open && (
          <ul ref={listRef} id={listId} role="listbox" aria-label={label} className={styles.list}>
            {shown.length === 0 ? (
              <li className={styles.none}>No matches</li>
            ) : (
              shown.map((o, i) => (
                <li
                  key={o.value || '__all'}
                  id={`${id}-opt-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={o.value === value}
                  className={[styles.option, i === active && styles.active, o.value === '' && styles.all].filter(Boolean).join(' ')}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(o)}
                >
                  {o.label}
                </li>
              ))
            )}
          </ul>
        )}
      </div>
      {hint && (
        <p id={`${id}-hint`} className={field.hint}>
          {hint}
        </p>
      )}
    </div>
  );
}
