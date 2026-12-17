'use client';

import { useCallback, useRef, useState, type FocusEvent, type MouseEvent, type ReactNode } from 'react';
import styles from './Charts.module.css';

export interface TipLine {
  label: string;
  value: string;
  colour?: string;
}

/** Tooltip body: an optional heading, then one line per value (key, label, value). */
export function TipBody({ title, lines }: { title?: string; lines: TipLine[] }) {
  return (
    <>
      {title && <span className={styles.tipTitle}>{title}</span>}
      {lines.map((line) => (
        <span key={line.label} className={styles.tipLine}>
          {line.colour && <span className={styles.key} style={{ background: line.colour }} aria-hidden="true" />}
          <span className={styles.tipLabel}>{line.label}</span>
          <strong className={styles.tipValue}>{line.value}</strong>
        </span>
      ))}
    </>
  );
}

/** Slides a tooltip sideways when it would run off the window (it is centred on its mark by the stylesheet). */
function keepOnScreen(el: HTMLElement | null) {
  if (!el) return;
  el.style.marginLeft = '0px';
  const { left, right } = el.getBoundingClientRect();
  const shift = Math.max(8 - left, Math.min(document.documentElement.clientWidth - 8 - right, 0));
  el.style.marginLeft = `${shift}px`;
}

/**
 * One tooltip per chart. `bind(content)` gives a mark hover and focus handlers; `node` is rendered inside the
 * element that carries `ref` (which must be position: relative).
 */
export function useChartTooltip() {
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; content: ReactNode } | null>(null);

  const show = useCallback((target: Element, content: ReactNode) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const r = target.getBoundingClientRect();
    setTip({ x: r.left + r.width / 2 - box.left, y: r.top - box.top, content });
  }, []);
  const hide = useCallback(() => setTip(null), []);

  const bind = (content: ReactNode) => ({
    onMouseEnter: (e: MouseEvent<Element>) => show(e.currentTarget, content),
    onMouseLeave: hide,
    onFocus: (e: FocusEvent<Element>) => show(e.currentTarget, content),
    onBlur: hide,
  });

  const node = tip ? (
    <span key={`${tip.x},${tip.y}`} ref={keepOnScreen} className={styles.tooltip} style={{ left: tip.x, top: tip.y }} role="tooltip">
      {tip.content}
    </span>
  ) : null;

  return { ref, bind, show, hide, node };
}
