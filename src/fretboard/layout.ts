// Fretboard geometry in CSS pixels: fret widths, the window a screen shows, scrolling helpers.
// Pure, no DOM. Which note sits where is src/theory's job; this file only places columns.
import { assertFretRange, type FretRange } from '../theory';

/** Smallest fret column and string row, in px: the minimum tap target (section 7). */
export const MIN_FRET_WIDTH = 44;
/** A short range is not stretched past this, so one fret never fills a whole phone. */
export const MAX_FRET_WIDTH = 96;
/** Height of one string's row. Also the tap target's height. */
export const STRING_SPACING = 44;
/**
 * Fret 1's length on the vertical board (nut on top), which the page scrolls instead of the board:
 * 0 to 12 comes to about 630 px, so it fits a portrait phone with the frets still taller than wide.
 */
export const VERTICAL_FRET_SCALE = 56;

/**
 * Each fret is this much narrower than the one before. A real neck uses 2^(-1/12) = 0.944; we
 * compress that by half on a log scale so frets high up the neck stay easy to tap.
 */
export const FRET_RATIO = 2 ** (-0.5 / 12);
/** The open column, left of the nut, is a little narrower than fret 1. */
const OPEN_WEIGHT = 0.8;

/** Width of a fret relative to fret 1. */
export const relativeFretWidth = (fret: number): number =>
  fret === 0 ? OPEN_WEIGHT : FRET_RATIO ** (fret - 1);

export type FretColumn = { fret: number; x: number; width: number };
export type FretLayout = { range: FretRange; columns: FretColumn[]; width: number };

const columnWidth = (fret: number, scale: number) =>
  Math.max(MIN_FRET_WIDTH, scale * relativeFretWidth(fret));

/** Columns for every fret in the range, at `scale` px for fret 1, none under 44 px. */
export function layoutFrets(range: FretRange, scale: number): FretLayout {
  assertFretRange(range);
  const columns: FretColumn[] = [];
  let x = 0;
  for (let fret = range[0]; fret <= range[1]; fret++) {
    const width = columnWidth(fret, scale);
    columns.push({ fret, x, width });
    x += width;
  }
  return { range, columns, width: x };
}

/**
 * The same layout with every column edge on a whole pixel, for drawing. Fractional edges let a
 * browser round a 44 px column down to 43.99; round(x + w) - round(x) is never under 44 when w is.
 */
export function snapLayout(layout: FretLayout): FretLayout {
  const columns = layout.columns.map((col) => {
    const x = Math.round(col.x);
    return { fret: col.fret, x, width: Math.round(col.x + col.width) - x };
  });
  return { range: layout.range, columns, width: Math.round(layout.width) };
}

export type Orientation = 'portrait' | 'landscape';
export type FitInput = {
  /** The frets the board draws. */
  range: FretRange;
  /** The frets the question is about. The window is centred on them. Defaults to the range. */
  focus?: FretRange;
  /** Width the board has on screen, in px. */
  viewportWidth: number;
  orientation: Orientation;
};
export type Fit = { window: FretRange; scale: number };

// Portrait: a window of 5 to 7 frets. Landscape: 0 to 15 if it fits, else 0 to 12, else fewer.
const PORTRAIT_SIZES = [7, 6, 5];
const LANDSCAPE_SIZES = [16, 13, 12, 11, 10, 9, 8, 7, 6, 5];

function frets([from, to]: FretRange): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

/** The focus clipped to the range; the whole range if they don't overlap. */
function clipFocus(range: FretRange, focus: FretRange | undefined): FretRange {
  if (!focus) return range;
  const from = Math.max(range[0], focus[0]);
  const to = Math.min(range[1], focus[1]);
  return from <= to ? [from, to] : range;
}

/** A window of `size` frets centred on the focus, kept inside the range. */
function placeWindow(range: FretRange, focus: FretRange, size: number): FretRange {
  const focusSize = focus[1] - focus[0] + 1;
  const wanted = focusSize >= size ? focus[0] : focus[0] - Math.floor((size - focusSize) / 2);
  const start = Math.min(Math.max(wanted, range[0]), range[1] - size + 1);
  return [start, start + size - 1];
}

const totalWidth = (window: FretRange, scale: number) =>
  frets(window).reduce((sum, fret) => sum + columnWidth(fret, scale), 0);

/** The scale at which the window's columns add up to `width` (bisection: the total only grows). */
function scaleToFill(window: FretRange, width: number): number {
  const narrowest = Math.min(...frets(window).map(relativeFretWidth));
  let low = 0;
  let high = width / narrowest;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (totalWidth(window, mid) < width) low = mid;
    else high = mid;
  }
  return high;
}

/**
 * Which frets a screen shows at first, and how wide to draw them. The window fills the width,
 * with frets narrowing up the neck and every visible fret at least 44 px. If no window size fits,
 * the smallest one is drawn at 44 px a fret and the player pans.
 */
export function fitWindow({ range, focus, viewportWidth, orientation }: FitInput): Fit {
  assertFretRange(range);
  const rangeSize = range[1] - range[0] + 1;
  const target = clipFocus(range, focus);
  const sizes = [
    ...new Set(
      (orientation === 'portrait' ? PORTRAIT_SIZES : LANDSCAPE_SIZES).map((s) =>
        Math.min(s, rangeSize),
      ),
    ),
  ];
  for (const size of sizes) {
    const window = placeWindow(range, target, size);
    const fretted = frets(window).filter((f) => f > 0);
    const widest = Math.max(...frets(window).map(relativeFretWidth));
    const capped = MAX_FRET_WIDTH / widest;
    const scale = Math.min(scaleToFill(window, viewportWidth), capped);
    // Fits when no fretted column had to be propped up to the 44 px floor. The open column may be.
    if (fretted.every((f) => scale * relativeFretWidth(f) >= MIN_FRET_WIDTH - 1e-9)) {
      return { window, scale };
    }
  }
  return { window: placeWindow(range, target, sizes.at(-1)!), scale: MIN_FRET_WIDTH };
}

/** The fret whose column holds x (clamped to the first and last columns). */
export function fretAtX(layout: FretLayout, x: number): number {
  const hit = layout.columns.find((c) => x < c.x + c.width);
  return (hit ?? layout.columns.at(-1)!).fret;
}

/** The scrollLeft that puts a fret's column in the middle of the viewport, kept in bounds. */
export function scrollLeftToCenter(
  layout: FretLayout,
  fret: number,
  viewportWidth: number,
): number {
  const [from, to] = layout.range;
  const col = layout.columns[Math.min(Math.max(fret, from), to) - from]!;
  const wanted = col.x + col.width / 2 - viewportWidth / 2;
  return Math.min(Math.max(wanted, 0), Math.max(layout.width - viewportWidth, 0));
}

// Gauges of a regular light set, .010 to .046, string 1 first.
const GAUGES = [10, 13, 17, 26, 36, 46];

/** Stroke width in px for a string: thin high e, thick low E. */
export function stringWidth(string: number): number {
  const gauge = GAUGES[Math.min(Math.max(string, 1), GAUGES.length) - 1]!;
  // .010 draws at 1.1 px and .046 at 2.9 px: in proportion, and the high e still shows.
  return 0.6 + gauge / 20;
}

export type Inlay = { fret: number; double: boolean };
const SINGLE_INLAYS = [3, 5, 7, 9, 15, 17, 19, 21];
const DOUBLE_INLAYS = [12, 24];

/** The inlay dots in a fret range: singles on 3, 5, 7, 9, 15...21, doubles on 12 and 24. */
export function inlaysFor([from, to]: FretRange): Inlay[] {
  return [...SINGLE_INLAYS, ...DOUBLE_INLAYS]
    .filter((fret) => fret >= from && fret <= to)
    .sort((a, b) => a - b)
    .map((fret) => ({ fret, double: DOUBLE_INLAYS.includes(fret) }));
}
