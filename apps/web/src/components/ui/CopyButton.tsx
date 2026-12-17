'use client';

import { useEffect, useState } from 'react';
import styles from './CopyButton.module.css';

/** Copies a value for pasting elsewhere. `what` names it for screen readers ("VIN"); `label` shows as text. */
export function CopyButton({ value, what, label = 'Copy' }: { value: string; what: string; label?: string }) {
  const [result, setResult] = useState<'copied' | 'failed'>();
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), 2000);
    return () => clearTimeout(timer);
  }, [result]);

  const copy = async () => setResult((await copyText(value)) ? 'copied' : 'failed');
  return (
    <button type="button" className={styles.copy} data-state={result} onClick={() => void copy()} aria-label={result ? undefined : `Copy ${what}`}>
      <span aria-live="polite">{result === 'copied' ? 'Copied ✓' : result === 'failed' ? 'Not copied' : label}</span>
    </button>
  );
}

/** The clipboard API needs https or localhost; a phone on the showroom network falls back to a hidden text box. */
async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Not allowed: try the older way below.
  }
  const box = document.createElement('textarea');
  box.value = value;
  box.style.position = 'fixed';
  box.style.opacity = '0';
  document.body.append(box);
  box.select();
  const copied = document.execCommand('copy');
  box.remove();
  return copied;
}
