'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ChangeEvent, type KeyboardEvent } from 'react';
import { TextField } from './FormField';
import styles from './ComboField.module.css';

interface SuggestFieldProps {
  label: string;
  name?: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  suggestions: string[];
  /** Called instead of onChange when a suggestion is picked (e.g. to fill other fields from it). */
  onPick?: (suggestion: string) => void;
  /** The down arrow that says there is a list (default on); off for a box whose suggestions come only as you type. */
  arrow?: boolean;
  error?: string;
  hint?: string;
  placeholder?: string;
  maxLength?: number;
  required?: boolean;
}

/**
 * Free text with suggestions. Clicking or focusing the field shows every suggestion, even when it already holds one
 * (a browser datalist only shows those matching the text); typing narrows the list. Anything typed is kept.
 */
export function SuggestField({ suggestions, onChange, onPick, arrow = true, value, ...field }: SuggestFieldProps) {
  const id = useId();
  const listId = `${id}-list`;
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLUListElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // Whether the list was open when the mouse went down, before focusing could open it.
  const wasOpen = useRef(false);
  const [place, setPlace] = useState<CSSProperties>();

  // The list floats over everything (a popup's scrolling body would cut it off): below the field, or above it when
  // there is more room there.
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const input = wrapRef.current?.querySelector('input');
      if (!input) return;
      const r = input.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const up = below < 180 && above > below;
      setPlace({
        position: 'fixed',
        left: r.left,
        width: r.width,
        right: 'auto',
        maxHeight: Math.min(256, up ? above : below),
        ...(up ? { top: 'auto', bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      });
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open]);

  const query = typed ? value.trim().toLowerCase() : '';
  const shown = query ? suggestions.filter((s) => s.toLowerCase().includes(query)) : suggestions;

  useEffect(() => {
    if (active >= 0) listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const show = () => {
    if (open) return;
    setTyped(false);
    setOpen(true);
    setActive(suggestions.indexOf(value));
  };

  const pick = (text: string) => {
    if (onPick) onPick(text);
    else onChange({ target: { name: field.name ?? '', value: text } } as ChangeEvent<HTMLInputElement>);
    setOpen(false);
    setTyped(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return show();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (shown.length ? (i + step + shown.length) % shown.length : -1));
    } else if (event.key === 'Enter' && open && shown[active] !== undefined) {
      event.preventDefault();
      pick(shown[active]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div ref={wrapRef} className={styles.wrap}>
      <TextField
        {...field}
        value={value}
        role="combobox"
        aria-expanded={open && shown.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        className={arrow ? styles.suggest : undefined}
        autoComplete="off"
        onChange={(event) => {
          onChange(event);
          setTyped(true);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={show}
        onMouseMove={(event) => {
          // A pointer over the arrow, the usual text cursor elsewhere.
          const input = event.currentTarget;
          input.style.cursor = arrow && event.clientX > input.getBoundingClientRect().right - 36 ? 'pointer' : '';
        }}
        onMouseDown={() => {
          wasOpen.current = open;
        }}
        onClick={(event) => {
          // The arrow works like a select's: it opens the list, and closes it again.
          const r = event.currentTarget.getBoundingClientRect();
          if (arrow && wasOpen.current && event.clientX > r.right - 36) setOpen(false);
          else show();
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {open && place && shown.length > 0 && (
        <ul ref={listRef} id={listId} role="listbox" aria-label={field.label} className={styles.list} style={place}>
          {shown.map((s, i) => (
            <li
              key={s}
              data-index={i}
              role="option"
              aria-selected={s === value}
              className={[styles.option, i === active && styles.active].filter(Boolean).join(' ')}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(s)}
            >
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
