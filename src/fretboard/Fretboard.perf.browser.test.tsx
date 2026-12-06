import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import '../index.css';
import { TUNINGS } from '../theory';
import { Fretboard, type FretMarker } from './Fretboard';

// One frame at 60 Hz.
const FRAME_BUDGET_MS = 1000 / 60;

// 40 markers on 40 different spots, spread over all six strings and frets 1 to 24. At most two
// share a fret, and those two are on different strings.
const MARKERS: FretMarker[] = Array.from({ length: 40 }, (_, i) => ({
  string: (i % 6) + 1,
  fret: Math.floor((i * 24) / 40) + 1,
  degree: ['1', 'b3', '5', 'b7', '4'][i % 5],
  pulse: i % 10 === 0,
}));

/** Mounts the board, commits it (layout effects and their re-render included) and lays it out. */
function mountAndLayout(): number {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const start = performance.now();
  flushSync(() => {
    root.render(
      <Fretboard
        tuning={TUNINGS.standard}
        fretRange={[0, 24]}
        markers={MARKERS}
        labels="degrees"
        onTap={() => {}}
      />,
    );
  });
  // Reading layout forces style and layout for the new DOM, which is part of the frame.
  host.getBoundingClientRect();
  host.querySelectorAll('[data-marker]').forEach((m) => m.getBoundingClientRect());
  const elapsed = performance.now() - start;
  expect(host.querySelectorAll('[data-marker]')).toHaveLength(40);
  expect(host.querySelectorAll('[data-fret-column]')).toHaveLength(25);
  flushSync(() => root.unmount());
  host.remove();
  return elapsed;
}

it('uses 40 distinct positions up to fret 24', () => {
  expect(new Set(MARKERS.map((m) => `${m.string}:${m.fret}`)).size).toBe(40);
  expect(Math.max(...MARKERS.map((m) => m.fret))).toBe(24);
});

it('renders 24 frets with 40 markers within one frame budget', () => {
  // Warm up first. The suite runs React's development build, whose JSX runtime takes about ten
  // mounts to be optimised: before that a mount costs 2 to 3 times what it does after, which
  // measures V8 warming up, not the board. Then take the median of several mounts.
  for (let i = 0; i < 20; i++) mountAndLayout();
  const runs = Array.from({ length: 9 }, mountAndLayout).sort((a, b) => a - b);
  const median = runs[Math.floor(runs.length / 2)]!;
  expect(median).toBeLessThan(FRAME_BUDGET_MS);
});
