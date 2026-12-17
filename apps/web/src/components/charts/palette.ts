/**
 * Chart colours. Categorical hues are used in this fixed order (never cycled); status colours mean a state and always
 * come with a label. Good is a teal, not a pure green, so it stays apart from the red for colour-blind readers (checked with
 * a validator); text never uses these colours.
 */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'] as const;

export const STATUS = { critical: '#dc3c3d', warning: '#fbb315', good: '#00b894' } as const;

/** The unfilled part of a meter (a lighter step of the blue). */
export const TRACK = '#b6d5f8';

/** For "not counted yet" or "upcoming" parts. */
export const NEUTRAL = '#d0d5dd';

/** Ink for a share printed on top of a fill. */
export function inkOn(fill: string): string {
  return fill === SERIES[0] || fill === STATUS.critical || fill === SERIES[1] ? '#ffffff' : '#101828';
}
