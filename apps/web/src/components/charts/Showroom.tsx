'use client';

import Link from 'next/link';
import type { RecentSale, StockState, VehicleView } from '@erp/shared-types';
import { formatNumber, formatShortDate, plural } from '@/lib/format';
import { STOCK_STATE } from '@/lib/inventory/labels';
import { bodyOf, CarIcon, STOCK_COLOUR } from './CarIcon';
import { TipBody, useChartTooltip } from './Tooltip';
import charts from './Charts.module.css';
import styles from './Graphics.module.css';

interface Zone {
  key: string;
  label: string;
  short: string;
  states: StockState[];
  href: string;
  empty: string;
}

const ZONES: Zone[] = [
  { key: 'ready', label: 'Ready to sell', short: 'ready', states: ['available'], href: '/inventory/stock?state=available', empty: 'Floor is empty' },
  { key: 'reserved', label: 'Reserved', short: 'reserved', states: ['reserved'], href: '/inventory/stock?state=reserved', empty: 'None reserved' },
  { key: 'transit', label: 'In transit', short: 'in transit', states: ['incoming'], href: '/inventory/receiving?tab=incoming', empty: 'Nothing on the way' },
  {
    key: 'inspect',
    label: 'Needs inspection',
    short: 'to inspect',
    states: ['awaiting_inspection', 'inspection_failed'],
    href: '/inventory/receiving?tab=awaiting_inspection',
    empty: 'All inspected',
  },
];

/** Cars drawn per zone (or per card) before the rest become "+n". */
const ZONE_LIMIT = 24;
const MINI_LIMIT = 36;

function where(v: VehicleView): string {
  if (v.stockState === 'incoming') return v.expectedOn ? `Expected ${formatShortDate(v.expectedOn)}` : 'Arrival not known';
  return v.ageDays === undefined ? 'In the yard' : `${plural(v.ageDays, 'day')} in the yard`;
}

function tipFor(v: VehicleView) {
  return (
    <TipBody
      title={`${v.model} ${v.variant}`}
      lines={[
        { label: STOCK_STATE[v.stockState].label, value: where(v), colour: STOCK_COLOUR[v.stockState] },
        { label: v.id, value: v.colour },
        ...(v.booking ? [{ label: 'Booking', value: v.booking.reference }] : []),
      ]}
    />
  );
}

/** The showroom floor: one car per vehicle, parked in the zone for its status. Each car opens its record. */
export function ShowroomFloor({ vehicles }: { vehicles: VehicleView[] }) {
  const tip = useChartTooltip();
  return (
    <div className={styles.floor} ref={tip.ref}>
      {ZONES.map((zone) => {
        const cars = vehicles.filter((v) => zone.states.includes(v.stockState));
        return (
          <div key={zone.key} className={styles.zone}>
            <Link href={zone.href} className={styles.zoneTitle}>
              <strong>{formatNumber(cars.length)}</strong> {zone.label}
            </Link>
            {cars.length === 0 ? (
              <p className={styles.zoneEmpty}>{zone.empty}</p>
            ) : (
              <ul className={styles.bays}>
                {cars.slice(0, ZONE_LIMIT).map((v) => (
                  <li key={v.id}>
                    <Link
                      href={`/inventory/stock/${v.id}`}
                      className={styles.bay}
                      aria-label={`${v.model} ${v.variant}, ${v.colour}: ${STOCK_STATE[v.stockState].label}, ${where(v)}`}
                      {...tip.bind(tipFor(v))}
                    >
                      <CarIcon body={bodyOf(v.model)} state={v.stockState} width={48} />
                    </Link>
                  </li>
                ))}
                {cars.length > ZONE_LIMIT && (
                  <li>
                    <Link href={zone.href} className={styles.more}>
                      +{formatNumber(cars.length - ZONE_LIMIT)}
                    </Link>
                  </li>
                )}
              </ul>
            )}
          </div>
        );
      })}
      {tip.node}
    </div>
  );
}

/** The same cars, tiny, for a summary card (the card itself is the link). */
export function MiniShowroom({ vehicles }: { vehicles: VehicleView[] }) {
  const tip = useChartTooltip();
  const zones = ZONES.map((zone) => ({ zone, cars: vehicles.filter((v) => zone.states.includes(v.stockState)) }));
  const ordered = zones.flatMap((z) => z.cars);
  return (
    <div className={styles.mini} ref={tip.ref}>
      <div className={styles.miniCars} role="img" aria-label={`Stock: ${zones.map((z) => `${z.cars.length} ${z.zone.short}`).join(', ')}`}>
        {ordered.slice(0, MINI_LIMIT).map((v) => (
          <span key={v.id} {...tip.bind(tipFor(v))}>
            {/* Failed inspections share the "to inspect" colour here, to match the legend. */}
            <CarIcon body={bodyOf(v.model)} state={v.stockState === 'inspection_failed' ? 'awaiting_inspection' : v.stockState} width={26} />
          </span>
        ))}
        {ordered.length > MINI_LIMIT && <span className={styles.miniMore}>+{ordered.length - MINI_LIMIT}</span>}
      </div>
      <ul className={charts.legend} aria-hidden="true">
        {zones.map(({ zone, cars }) => (
          <li key={zone.key}>
            <span className={charts.key} style={{ background: STOCK_COLOUR[zone.states[0]] }} />
            <strong>{cars.length}</strong> {zone.short}
          </li>
        ))}
      </ul>
      {tip.node}
    </div>
  );
}

/** One car per completed sale in the period. Only the latest are listed by the API; the rest are counted as "+n". */
export function SoldCars({ sales, count }: { sales: RecentSale[]; count: number }) {
  const tip = useChartTooltip();
  // A few cars are drawn larger, so a quiet month does not leave the card empty.
  const width = sales.length <= 2 ? 88 : sales.length <= 4 ? 60 : 40;
  return (
    <div className={styles.mini} ref={tip.ref}>
      <div className={styles.miniCars} role="img" aria-label={plural(count, 'car delivered', 'cars delivered')}>
        {sales.map((s) => (
          <span
            key={s.bookingId}
            {...tip.bind(
              <TipBody title={s.customerName} lines={[{ label: `${s.model} ${s.variant}`, value: formatShortDate(s.deliveredOn), colour: STOCK_COLOUR.delivered }]} />,
            )}
          >
            <CarIcon body={bodyOf(s.model)} state="delivered" width={width} />
          </span>
        ))}
        {count > sales.length && <span className={styles.miniMore}>+{count - sales.length}</span>}
      </div>
      {tip.node}
    </div>
  );
}
