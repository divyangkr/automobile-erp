import type { BodyType, StockState } from '@erp/shared-types';
import { SERIES, STATUS } from './palette';

/** Side views facing right, on a 48 × 24 grid. */
const SHAPES: Record<BodyType, { body: string; windows: string }> = {
  sedan: {
    body: 'M2.5 18V15C2.5 12.6 4.5 12 9 11.4L14.5 6.6C15.8 5.5 17 5 19 5H27C29 5 30.2 5.6 31.6 7L35.8 11L42 12C44.8 12.5 45.8 13.6 45.8 16V18Z',
    windows: 'M15.6 11L19 7.9Q19.7 7.2 20.8 7.2H23.4V11ZM25.2 7.2H27.4Q28.8 7.2 29.8 8.1L32.6 11H25.2Z',
  },
  hatchback: {
    body: 'M5 18V10C5 6.8 7 5 10.4 5H24.8C27 5 28.4 5.7 30 7L34.6 11L41 12C43.8 12.5 44.8 13.6 44.8 16V18Z',
    windows: 'M8.4 11V9.4Q8.4 7.2 10.8 7.2H18.4V11ZM20.2 7.2H24.8Q26.6 7.2 27.8 8.2L31.2 11H20.2Z',
  },
  suv: {
    body: 'M9 1.2H26V2.4H27.4C29.4 2.4 30.6 3.2 31.8 4.6L35.8 9.4L42 10.4C44.9 10.9 46 12 46 14.6V18H3.4V6.6C3.4 3.8 4.8 2.4 7.8 2.4H9Z',
    windows: 'M6.6 9.4V6.8Q6.6 4.8 8.8 4.8H17V9.4ZM18.8 4.8H27Q28.6 4.8 29.6 5.9L32.4 9.4H18.8Z',
  },
  mpv: {
    body: 'M2.6 18V6C2.6 3.4 4.2 2.2 7 2.2H27.6C30.8 2.2 32.8 3.4 34.8 5.4L40 10.8L43.6 12C45.6 12.8 46 14 46 16V18Z',
    windows: 'M5.6 9.8V6.6Q5.6 4.6 7.8 4.6H13.4V9.8ZM15.2 4.6H22.6V9.8H15.2ZM24.4 4.6H27.6Q30.2 4.6 32 6.4L35.4 9.8H24.4Z',
  },
};

/** Body shape from the model name (vehicle and booking records carry the name, not the body type). */
export function bodyOf(model: string): BodyType {
  if (/suv/i.test(model)) return 'suv';
  if (/mpv/i.test(model)) return 'mpv';
  if (/hatch/i.test(model)) return 'hatchback';
  return 'sedan';
}

export const STOCK_COLOUR: Record<StockState, string> = {
  available: SERIES[0],
  reserved: SERIES[1],
  incoming: SERIES[2],
  awaiting_inspection: SERIES[3],
  inspection_failed: STATUS.critical,
  delivered: STATUS.good,
};

interface CarIconProps {
  body?: BodyType;
  colour?: string;
  /** Adds a second cue to the colour: dashed outline in transit, a tag when reserved, a mark when it needs inspection. */
  state?: StockState;
  width?: number;
}

/** A small car, always decorative: put the meaning in text or an aria-label next to it. */
export function CarIcon({ body = 'sedan', state, colour, width = 48 }: CarIconProps) {
  const fill = colour ?? (state ? STOCK_COLOUR[state] : SERIES[0]);
  const shape = SHAPES[body];
  const dashed = state === 'incoming';
  const check = state === 'awaiting_inspection' || state === 'inspection_failed';
  return (
    <svg width={width} height={width / 2} viewBox="0 0 48 24" aria-hidden="true" focusable="false" style={{ display: 'block', flex: 'none' }}>
      <path
        d={shape.body}
        fill={dashed ? '#ffffff' : fill}
        stroke={fill}
        strokeWidth={dashed ? 1.6 : 0.6}
        strokeDasharray={dashed ? '3 1.6' : undefined}
        strokeLinejoin="round"
      />
      <path d={shape.windows} fill={dashed ? fill : '#ffffff'} opacity={dashed ? 0.35 : 0.85} />
      {[12, 37].map((x) => (
        <g key={x}>
          <circle cx={x} cy={18} r={4.4} fill="#344054" />
          <circle cx={x} cy={18} r={1.7} fill="#ffffff" />
        </g>
      ))}
      {state === 'reserved' && <path d="M38 0.8H45V9L41.5 6.4L38 9Z" fill="#344054" stroke="#ffffff" strokeWidth="1" />}
      {check && (
        <g>
          <circle cx={42} cy={5} r={4.6} fill="#344054" stroke="#ffffff" strokeWidth="1" />
          <path d="M42 2.5V5.5M42 7.2V7.4" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}
