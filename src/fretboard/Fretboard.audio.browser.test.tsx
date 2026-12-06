import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, type RenderResult } from 'vitest-browser-react';
import '../index.css';
import { TUNINGS, TUNING_IDS, formatNote, noteAt, type FretPos, type TuningId } from '../theory';
import { Fretboard } from './Fretboard';

// Audio is mocked at our own AudioEngine interface (docs/PLAN.md section 10), never at Tone.
const engine = vi.hoisted(() => ({
  init: vi.fn(async () => {}),
  playNote: vi.fn(),
  playNotes: vi.fn(),
  stopAll: vi.fn(),
  ready: true,
}));
vi.mock('../audio', () => ({ useAudio: () => engine }));

beforeEach(() => {
  engine.playNote.mockClear();
});

async function tap(screen: RenderResult, pos: FretPos) {
  await screen.getByRole('button', { name: `String ${pos.string}, fret ${pos.fret}` }).click();
  return engine.playNote.mock.lastCall?.[0];
}

// Worked out by hand from each tuning's open strings, so the test doesn't just repeat noteAt.
const KNOWN: Record<TuningId, [FretPos, string][]> = {
  standard: [
    [{ string: 6, fret: 0 }, 'E2'],
    [{ string: 6, fret: 5 }, 'A2'],
    [{ string: 3, fret: 2 }, 'A3'],
    [{ string: 1, fret: 5 }, 'A4'],
  ],
  dropD: [
    [{ string: 6, fret: 0 }, 'D2'],
    [{ string: 6, fret: 2 }, 'E2'],
    [{ string: 5, fret: 0 }, 'A2'],
    [{ string: 1, fret: 3 }, 'G4'],
  ],
  facgce: [
    [{ string: 6, fret: 0 }, 'F2'],
    [{ string: 6, fret: 1 }, 'F#2'],
    [{ string: 3, fret: 0 }, 'G3'],
    [{ string: 2, fret: 4 }, 'E4'],
  ],
};

describe.each(TUNING_IDS)('tapping a fret in %s', (id) => {
  const tuning = TUNINGS[id];

  it('plays the note under the finger', async () => {
    const screen = await render(<Fretboard tuning={tuning} fretRange={[0, 5]} onTap={() => {}} />);
    for (const [pos, name] of KNOWN[id]) {
      expect(formatNote(await tap(screen, pos))).toBe(name);
    }
  });

  it('plays the right note on every cell of the first five frets', async () => {
    const screen = await render(<Fretboard tuning={tuning} fretRange={[0, 5]} onTap={() => {}} />);
    for (let string = 1; string <= 6; string++) {
      for (let fret = 0; fret <= 5; fret++) {
        const pos = { string, fret };
        expect(await tap(screen, pos)).toEqual(noteAt(tuning, pos));
      }
    }
    expect(engine.playNote).toHaveBeenCalledTimes(36);
  });
});

it('plays in multi-select mode too, one note per tap', async () => {
  const screen = await render(
    <Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} multiSelect />,
  );
  await tap(screen, { string: 6, fret: 0 });
  await tap(screen, { string: 6, fret: 0 });
  expect(engine.playNote).toHaveBeenCalledTimes(2);
});

it('stays silent on a board that is not interactive', async () => {
  const screen = await render(<Fretboard tuning={TUNINGS.standard} fretRange={[0, 5]} />);
  expect(screen.container.querySelector('[data-cell]')).toBeNull();
  expect(engine.playNote).not.toHaveBeenCalled();
});
