import type { BadgeTone } from './Badge';
import { formatNumber } from '@/lib/format';
import styles from './Card.module.css';

/** A short fact beside a card's title: "19 enquiries", or "5 overdue" in red when it needs attention. */
export type CardTagItem = string | { label: string; tone?: BadgeTone };

/** The tags beside a card title. Falsy items are skipped, so facts can be added conditionally. */
export function CardTags({ items }: { items: (CardTagItem | false | null | undefined)[] }) {
  const tags = items.filter(Boolean).map((item) => (typeof item === 'string' ? { label: item } : (item as { label: string; tone?: BadgeTone })));
  return (
    <>
      {tags.map((tag) => (
        <span
          key={tag.label}
          className={`${styles.tag} ${tag.tone === 'danger' ? styles.tagDanger : tag.tone === 'warning' ? styles.tagWarning : tag.tone === 'success' ? styles.tagSuccess : ''}`}
        >
          <Label text={tag.label} />
        </span>
      ))}
    </>
  );
}

/** The figure a label opens with ("19 enquiries", "4 of 8", "₹1.24 Cr") stands out from its words. */
function Label({ text }: { text: string }) {
  const figure = /^₹?[\d,.]+(?: (?:Cr|L)\b)?(?: of \d+)?(?= |$)/.exec(text)?.[0];
  if (!figure) return text;
  return (
    <>
      <strong>{figure}</strong>
      {text.slice(figure.length)}
    </>
  );
}

/** The usual tags for a list of things due: "5 overdue" in red, "2 today" in amber. */
export function dueTags(overdue: number, today: number): CardTagItem[] {
  return [
    ...(overdue > 0 ? [{ label: `${formatNumber(overdue)} overdue`, tone: 'danger' as const }] : []),
    ...(today > 0 ? [{ label: `${formatNumber(today)} today`, tone: 'warning' as const }] : []),
  ];
}
