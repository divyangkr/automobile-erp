'use client';

import { useEffect, useState } from 'react';
import { formatNumber } from '@/lib/format';
import { useSwipeStrip } from '@/lib/hooks/useSwipeStrip';
import records from './Records.module.css';

export interface CardTab<K extends string> {
  key: K;
  label: string;
  /** How many records the choice shows. */
  count?: number;
}

interface CardTabsProps<K extends string> {
  label: string;
  tabs: CardTab<K>[];
  value: K | undefined;
  onChange: (key: K) => void;
}

/** A row of choices that filters the list below it, each with its count (Overdue 6, Due today 1, Upcoming 9). On phones it swipes sideways. */
export function CardTabs<K extends string>({ label, tabs, value, onChange }: CardTabsProps<K>) {
  const strip = useSwipeStrip<HTMLDivElement>(value);
  return (
    <div ref={strip} className={records.tabs} data-swipe role="group" aria-label={label}>
      {tabs.map((tab) => (
        <button key={tab.key} type="button" className={records.tab} aria-pressed={tab.key === value} onClick={() => onChange(tab.key)}>
          {tab.label} {tab.count !== undefined && <span className={records.tabCount}>{formatNumber(tab.count)}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * The open choice. A page opens on `requested` (e.g. from ?tab=), or else, once every count is in, on the first choice
 * with records. After that only the user changes it: acting on the last record does not move them elsewhere.
 */
export function useOpenTab<K extends string>(tabs: CardTab<K>[], requested?: K): [K | undefined, (key: K) => void] {
  const [tab, setTab] = useState<K | undefined>(requested);
  useEffect(() => {
    if (requested) setTab(requested);
  }, [requested]);
  const opening = tabs.every((t) => t.count !== undefined) ? firstWithRecords(tabs) : undefined;
  useEffect(() => {
    if (opening) setTab((current) => current ?? opening);
  }, [opening]);
  return [tab ?? opening, setTab];
}

/** The first choice with records; the first choice when all are empty. */
function firstWithRecords<K extends string>(tabs: CardTab<K>[]): K {
  return (tabs.find((t) => (t.count ?? 0) > 0) ?? tabs[0]).key;
}
