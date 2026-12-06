import { describe, expect, it } from 'vitest';
import {
  FRET_RATIO,
  MAX_FRET_WIDTH,
  MIN_FRET_WIDTH,
  VERTICAL_FRET_SCALE,
  fitWindow,
  fretAtX,
  layoutFrets,
  relativeFretWidth,
  scrollLeftToCenter,
  snapLayout,
  stringWidth,
  inlaysFor,
  type FretLayout,
} from './layout';

const widths = (layout: FretLayout) => layout.columns.map((c) => c.width);
const frets = (layout: FretLayout) => layout.columns.map((c) => c.fret);

describe('relativeFretWidth', () => {
  it('compresses the real 2^(1/12) ratio: each fret is a little narrower than the last', () => {
    // Real frets shrink by 2^(-1/12) = 0.944 each; ours shrink by half as much on a log scale.
    expect(FRET_RATIO).toBeCloseTo(2 ** (-0.5 / 12), 10);
    expect(FRET_RATIO).toBeGreaterThan(2 ** (-1 / 12));
    expect(FRET_RATIO).toBeLessThan(1);
    expect(relativeFretWidth(1)).toBe(1);
    expect(relativeFretWidth(2)).toBeCloseTo(FRET_RATIO, 10);
    expect(relativeFretWidth(13)).toBeCloseTo(FRET_RATIO ** 12, 10);
  });

  it('makes the open column narrower than fret 1', () => {
    expect(relativeFretWidth(0)).toBeGreaterThan(0);
    expect(relativeFretWidth(0)).toBeLessThan(relativeFretWidth(1));
  });
});

describe('layoutFrets', () => {
  it('has one column per fret in the range, laid end to end from x = 0', () => {
    const layout = layoutFrets([0, 12], 60);
    expect(frets(layout)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(layout.columns[0]!.x).toBe(0);
    for (let i = 1; i < layout.columns.length; i++) {
      const prev = layout.columns[i - 1]!;
      expect(layout.columns[i]!.x).toBeCloseTo(prev.x + prev.width, 10);
    }
    const last = layout.columns.at(-1)!;
    expect(layout.width).toBeCloseTo(last.x + last.width, 10);
  });

  it('starts at the first fret of a range away from the nut', () => {
    expect(frets(layoutFrets([5, 8], 60))).toEqual([5, 6, 7, 8]);
  });

  it('scales the relative widths', () => {
    const layout = layoutFrets([1, 3], 100);
    expect(widths(layout)[0]).toBeCloseTo(100, 10);
    expect(widths(layout)[1]).toBeCloseTo(100 * FRET_RATIO, 10);
  });

  it('gets slightly narrower up the neck but never under 44 px', () => {
    for (const scale of [30, 50, 70, 120]) {
      const w = widths(layoutFrets([1, 24], scale));
      for (let i = 1; i < w.length; i++) expect(w[i]).toBeLessThanOrEqual(w[i - 1]!);
      for (const width of w) expect(width).toBeGreaterThanOrEqual(MIN_FRET_WIDTH);
    }
    expect(MIN_FRET_WIDTH).toBe(44);
    // At a roomy scale the fall is real but gentle: fret 12 keeps over 70% of fret 1.
    const w = widths(layoutFrets([1, 12], 120));
    expect(w[11]!).toBeLessThan(w[0]!);
    expect(w[11]! / w[0]!).toBeGreaterThan(0.7);
  });

  it('keeps the open column at least 44 px too', () => {
    expect(widths(layoutFrets([0, 3], 20))[0]).toBe(MIN_FRET_WIDTH);
  });

  it('keeps a fitted short range under the maximum width and still decreasing', () => {
    const fit = fitWindow({ range: [0, 3], viewportWidth: 2000, orientation: 'landscape' });
    const w = widths(layoutFrets([0, 3], fit.scale));
    for (const width of w) expect(width).toBeLessThanOrEqual(MAX_FRET_WIDTH);
    expect(Math.max(...w)).toBeCloseTo(MAX_FRET_WIDTH, 5);
    expect(w[3]!).toBeLessThan(w[1]!);
  });

  it('rejects a bad range', () => {
    expect(() => layoutFrets([5, 2], 60)).toThrow(RangeError);
    expect(() => layoutFrets([-1, 2], 60)).toThrow(RangeError);
  });
});

describe('snapLayout', () => {
  it('puts every column edge on a whole pixel and keeps every column at least 44 px', () => {
    for (const scale of [44.3, 51.7, 63.21, 88.9]) {
      const exact = layoutFrets([0, 24], scale);
      const snapped = snapLayout(exact);
      expect(frets(snapped)).toEqual(frets(exact));
      for (const [i, col] of snapped.columns.entries()) {
        expect(Number.isInteger(col.x)).toBe(true);
        expect(Number.isInteger(col.width)).toBe(true);
        expect(col.width).toBeGreaterThanOrEqual(MIN_FRET_WIDTH);
        // Never more than half a pixel from where the exact layout puts it.
        expect(Math.abs(col.x - exact.columns[i]!.x)).toBeLessThanOrEqual(0.5);
        if (i > 0) {
          const prev = snapped.columns[i - 1]!;
          expect(col.x).toBe(prev.x + prev.width);
        }
      }
      expect(snapped.width).toBe(Math.round(exact.width));
      expect(snapped.range).toEqual(exact.range);
    }
  });
});

describe('fitWindow in portrait', () => {
  const portrait = (range: readonly [number, number], focus?: readonly [number, number]) =>
    fitWindow({ range, focus, viewportWidth: 350, orientation: 'portrait' });

  it('shows 5 to 7 frets of a long range and fills the width', () => {
    const fit = portrait([0, 12]);
    const shown = fit.window[1] - fit.window[0] + 1;
    expect(shown).toBeGreaterThanOrEqual(5);
    expect(shown).toBeLessThanOrEqual(7);
    expect(fit.window[0]).toBe(0);
    const layout = layoutFrets([0, 12], fit.scale);
    const visible = layout.columns.filter(
      (c) => c.fret >= fit.window[0] && c.fret <= fit.window[1],
    );
    const visibleWidth = visible.reduce((sum, c) => sum + c.width, 0);
    expect(visibleWidth).toBeCloseTo(350, 5);
    for (const c of visible) expect(c.width).toBeGreaterThanOrEqual(MIN_FRET_WIDTH);
  });

  it('centres the window on the focus range', () => {
    const fit = portrait([0, 24], [9, 10]);
    expect(fit.window[0]).toBeLessThanOrEqual(9);
    expect(fit.window[1]).toBeGreaterThanOrEqual(10);
    // Centred: the frets left over split evenly (to within one) either side.
    const before = 9 - fit.window[0];
    const after = fit.window[1] - 10;
    expect(Math.abs(before - after)).toBeLessThanOrEqual(1);
  });

  it('keeps the window inside the range near either end', () => {
    expect(portrait([0, 24], [0, 1]).window[0]).toBe(0);
    const high = portrait([0, 24], [23, 24]);
    expect(high.window[1]).toBe(24);
    expect(high.window[1] - high.window[0] + 1).toBeGreaterThanOrEqual(5);
  });

  it('starts at the focus when the focus is longer than the window', () => {
    const fit = portrait([0, 24], [3, 15]);
    expect(fit.window[0]).toBe(3);
  });

  it('shows the whole range when it is shorter than a window', () => {
    const fit = portrait([5, 8]);
    expect(fit.window).toEqual([5, 8]);
    // 4 frets in 350 px would be 87 px each, under the cap: they fill the width.
    const total = layoutFrets([5, 8], fit.scale).width;
    expect(total).toBeCloseTo(350, 5);
  });

  it('does not blow a single fret up past the maximum width', () => {
    const fit = portrait([3, 3]);
    expect(layoutFrets([3, 3], fit.scale).width).toBeLessThanOrEqual(MAX_FRET_WIDTH);
  });

  it('uses fewer frets when 7 would be under 44 px', () => {
    const narrow = fitWindow({ range: [0, 12], viewportWidth: 260, orientation: 'portrait' });
    const shown = narrow.window[1] - narrow.window[0] + 1;
    expect(shown).toBeLessThan(7);
    expect(shown).toBeGreaterThanOrEqual(5);
  });

  it('falls back to 5 frets at 44 px when even 5 do not fit', () => {
    const tiny = fitWindow({ range: [0, 12], viewportWidth: 150, orientation: 'portrait' });
    expect(tiny.window).toEqual([0, 4]);
    for (const w of widths(layoutFrets([0, 12], tiny.scale))) expect(w).toBe(MIN_FRET_WIDTH);
  });
});

describe('fitWindow in landscape', () => {
  const landscape = (viewportWidth: number, range: readonly [number, number] = [0, 24]) =>
    fitWindow({ range, viewportWidth, orientation: 'landscape' });

  it('shows 0 to 12 on a phone in landscape, every fret at least 44 px', () => {
    const fit = landscape(780);
    expect(fit.window).toEqual([0, 12]);
    const layout = layoutFrets([0, 24], fit.scale);
    const visible = layout.columns.filter((c) => c.fret <= 12);
    expect(visible.reduce((sum, c) => sum + c.width, 0)).toBeCloseTo(780, 5);
    for (const c of visible) expect(c.width).toBeGreaterThanOrEqual(MIN_FRET_WIDTH);
  });

  it('shows 0 to 15 when that fits', () => {
    expect(landscape(1000).window).toEqual([0, 15]);
  });

  it('shows the whole range when it is shorter', () => {
    const fit = landscape(780, [0, 5]);
    expect(fit.window).toEqual([0, 5]);
  });

  it('shows fewer frets on a narrow landscape screen', () => {
    const fit = landscape(500);
    expect(fit.window[0]).toBe(0);
    expect(fit.window[1]).toBeLessThan(12);
    const layout = layoutFrets([0, 24], fit.scale);
    for (const c of layout.columns) expect(c.width).toBeGreaterThanOrEqual(MIN_FRET_WIDTH);
  });

  it('moves the window to the focus high on the neck', () => {
    const fit = fitWindow({
      range: [0, 24],
      focus: [17, 22],
      viewportWidth: 780,
      orientation: 'landscape',
    });
    expect(fit.window[0]).toBeLessThanOrEqual(17);
    expect(fit.window[1]).toBeGreaterThanOrEqual(22);
    expect(fit.window[1]).toBeLessThanOrEqual(24);
  });

  it('ignores a focus outside the range', () => {
    const fit = fitWindow({
      range: [0, 12],
      focus: [20, 22],
      viewportWidth: 780,
      orientation: 'landscape',
    });
    expect(fit.window).toEqual([0, 12]);
  });
});

describe('fitWindow with no width yet', () => {
  it('uses the minimum width before the container is measured', () => {
    const fit = fitWindow({ range: [0, 12], viewportWidth: 0, orientation: 'portrait' });
    expect(fit.window).toEqual([0, 4]);
  });
});

describe('the vertical board', () => {
  it('fits frets 0 to 12 in a portrait phone with room to spare, fret 1 at 56 px', () => {
    const layout = snapLayout(layoutFrets([0, 12], VERTICAL_FRET_SCALE));
    expect(layout.columns[1]!.width).toBe(56);
    expect(layout.width).toBeLessThanOrEqual(640);
  });

  it('never draws a fret under 44 px, all the way to 24', () => {
    const layout = snapLayout(layoutFrets([0, 24], VERTICAL_FRET_SCALE));
    for (const width of widths(layout)) expect(width).toBeGreaterThanOrEqual(MIN_FRET_WIDTH);
  });
});

describe('fretAtX', () => {
  const layout = layoutFrets([3, 8], 60);

  it('finds the column under an x position', () => {
    expect(fretAtX(layout, 0)).toBe(3);
    expect(fretAtX(layout, layout.columns[2]!.x + 1)).toBe(5);
    expect(fretAtX(layout, layout.columns[2]!.x - 0.5)).toBe(4);
  });

  it('clamps to the first and last frets', () => {
    expect(fretAtX(layout, -50)).toBe(3);
    expect(fretAtX(layout, layout.width + 50)).toBe(8);
    expect(fretAtX(layout, layout.width)).toBe(8);
  });
});

describe('scrollLeftToCenter', () => {
  const layout = layoutFrets([0, 24], 60);

  it('centres a fret in the viewport', () => {
    const col = layout.columns[10]!;
    expect(scrollLeftToCenter(layout, 10, 300)).toBeCloseTo(col.x + col.width / 2 - 150, 10);
  });

  it('never scrolls before the start or past the end', () => {
    expect(scrollLeftToCenter(layout, 0, 300)).toBe(0);
    expect(scrollLeftToCenter(layout, 24, 300)).toBeCloseTo(layout.width - 300, 10);
    expect(scrollLeftToCenter(layout, 5, layout.width + 100)).toBe(0);
  });

  it('treats a fret outside the range as the nearest end', () => {
    expect(scrollLeftToCenter(layout, 40, 300)).toBe(scrollLeftToCenter(layout, 24, 300));
  });
});

describe('stringWidth', () => {
  it('gets thicker from string 1 (high e) to string 6 (low E)', () => {
    const w = [1, 2, 3, 4, 5, 6].map((s) => stringWidth(s));
    for (let i = 1; i < w.length; i++) expect(w[i]).toBeGreaterThan(w[i - 1]!);
    expect(w[0]).toBeGreaterThanOrEqual(1);
    expect(w[5]).toBeLessThanOrEqual(4);
  });
});

describe('inlaysFor', () => {
  it('puts single dots on 3, 5, 7, 9, 15, 17, 19, 21 and doubles on 12 and 24', () => {
    expect(inlaysFor([0, 24])).toEqual([
      { fret: 3, double: false },
      { fret: 5, double: false },
      { fret: 7, double: false },
      { fret: 9, double: false },
      { fret: 12, double: true },
      { fret: 15, double: false },
      { fret: 17, double: false },
      { fret: 19, double: false },
      { fret: 21, double: false },
      { fret: 24, double: true },
    ]);
  });

  it('only lists inlays in the range', () => {
    expect(inlaysFor([4, 8])).toEqual([
      { fret: 5, double: false },
      { fret: 7, double: false },
    ]);
    expect(inlaysFor([0, 2])).toEqual([]);
  });
});
