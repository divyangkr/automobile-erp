import { Fragment, type ReactNode } from 'react';
import styles from './FormattedText.module.css';

/**
 * The small part of Markdown the assistants use: "### " headings, "- " and "1. " lists, **bold** and `code`.
 * Built as React elements (never HTML), so a reply cannot inject markup. Half-written text while streaming is fine.
 */
type Block = { kind: 'heading' | 'para'; lines: string[] } | { kind: 'bullets' | 'steps'; lines: string[] };

const BULLET = /^\s*[-*•]\s+/;
const STEP = /^\s*\d+[.)]\s+/;
const HEADING = /^\s*#{1,6}\s+/;

function blocks(text: string): Block[] {
  const out: Block[] = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    const last = out.at(-1);
    if (!line.trim()) {
      if (last) out.push({ kind: 'para', lines: [] });
      continue;
    }
    const kind = HEADING.test(line) ? 'heading' : BULLET.test(line) ? 'bullets' : STEP.test(line) ? 'steps' : 'para';
    const body = line.replace(kind === 'heading' ? HEADING : kind === 'bullets' ? BULLET : kind === 'steps' ? STEP : /^/, '');
    if (kind !== 'heading' && last?.kind === kind) last.lines.push(body);
    else if (kind === 'para' && last?.kind === 'para' && last.lines.length === 0) last.lines.push(body);
    else out.push({ kind, lines: [body] });
  }
  return out.filter((b) => b.lines.length > 0);
}

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (/^`[^`]+`$/.test(part)) return <code key={i} className={styles.code}>{part.slice(1, -1)}</code>;
    return <Fragment key={i}>{part.replace(/\*\*/g, '')}</Fragment>;
  });
}

export function FormattedText({ text }: { text: string }) {
  return (
    <div className={styles.text}>
      {blocks(text).map((b, i) => {
        if (b.kind === 'heading') return <p key={i} className={styles.heading}>{inline(b.lines[0])}</p>;
        if (b.kind === 'bullets' || b.kind === 'steps') {
          const List = b.kind === 'bullets' ? 'ul' : 'ol';
          return (
            <List key={i} className={styles.list}>
              {b.lines.map((line, j) => (
                <li key={j}>{inline(line)}</li>
              ))}
            </List>
          );
        }
        return (
          <p key={i} className={styles.para}>
            {b.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {inline(line)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
