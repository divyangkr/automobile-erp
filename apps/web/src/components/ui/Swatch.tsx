import styles from './Swatch.module.css';

/** Paint by the colour word in its name ("Fiery Red", "Pristine White"). The first match wins. */
const PAINT: [RegExp, string][] = [
  [/white|pearl|ivory/i, '#f8f8f5'],
  [/black|onyx/i, '#1d2026'],
  [/silver/i, '#c3c8ce'],
  [/grey|gray|graphite|titanium/i, '#6b7078'],
  [/maroon|burgundy|wine/i, '#6d1f2c'],
  [/\bred\b/i, '#c62631'],
  [/orange|copper/i, '#d96a24'],
  [/brown|bronze/i, '#6f4c36'],
  [/beige|champagne/i, '#d8c7a6'],
  [/gold|yellow/i, '#d9a928'],
  [/green/i, '#2f6b4a'],
  [/blue|navy/i, '#2459a6'],
  [/purple|violet/i, '#5b4391'],
];

/** A vehicle colour: a small swatch before its name. A name without a known colour word is text only. */
export function ColourName({ name }: { name: string }) {
  const paint = PAINT.find(([word]) => word.test(name))?.[1];
  return (
    <span className={styles.name}>
      {paint && <span className={styles.swatch} style={{ background: paint }} aria-hidden="true" />}
      {name}
    </span>
  );
}

/** "Sedan VX · Midnight Black": a vehicle label whose last part is its colour. */
export function VehicleName({ label }: { label: string }) {
  const at = label.lastIndexOf(' · ');
  if (at < 0) return label;
  return (
    <>
      {label.slice(0, at)} · <ColourName name={label.slice(at + 3)} />
    </>
  );
}

/** Several colours, e.g. those a variant comes in. */
export function ColourList({ names }: { names: string[] }) {
  return (
    <span className={styles.list}>
      {names.map((name) => (
        <ColourName key={name} name={name} />
      ))}
    </span>
  );
}
