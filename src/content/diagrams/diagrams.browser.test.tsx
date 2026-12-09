import type { ComponentType } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, type RenderResult } from 'vitest-browser-react';
import '../../index.css';
import { LocalStorageAdapter, configureStorage, resetStores } from '../../storage';
import { MemoryStorage } from '../../storage/memoryStorage';
import { countTapTargets, smallTapTargets } from '../../ui/testing/tapTargets';
import { LessonTuning, MDX_COMPONENTS } from '.';

// docs/PLAN.md F8.2: every lesson diagram renders with valid props, and shows an error box (in
// development) with invalid ones. Notes and positions come from src/theory, never from the props.

const engine = vi.hoisted(() => ({
  init: vi.fn(async () => {}),
  playNote: vi.fn(),
  playNotes: vi.fn(),
  stopAll: vi.fn(),
  ready: true,
}));
vi.mock('../../audio', () => ({ useAudio: () => engine }));

beforeEach(() => {
  configureStorage(new LocalStorageAdapter(new MemoryStorage()));
  resetStores();
  engine.init.mockClear();
  engine.playNotes.mockClear();
});

type AnyProps = Record<string, unknown>;
const C = MDX_COMPONENTS as unknown as Record<keyof typeof MDX_COMPONENTS, ComponentType<AnyProps>>;

const draw = (name: string, props: AnyProps) => {
  const Diagram = C[name as keyof typeof C];
  return render(<Diagram {...props} />);
};

const all = (screen: RenderResult, selector: string) => [
  ...screen.container.querySelectorAll<HTMLElement | SVGElement>(selector),
];
const texts = (screen: RenderResult, selector: string) =>
  all(screen, selector).map((e) => e.textContent?.trim());
/** Fretboard markers as "s<string>f<fret>:<label>". */
const markers = (screen: RenderResult) =>
  all(screen, '[data-marker]').map(
    (m) => `s${m.dataset.stringPos}f${m.dataset.fretPos}:${m.textContent?.trim() ?? ''}`,
  );
const errorBox = (screen: RenderResult, name: string) =>
  screen.container.querySelector(`[data-diagram-error="${name}"]`);

async function expectError(name: string, props: AnyProps) {
  const screen = await draw(name, props);
  await expect.poll(() => errorBox(screen, name)).not.toBeNull();
  expect(errorBox(screen, name)?.textContent).toContain(`<${name}>`);
}

async function expectNoError(screen: RenderResult) {
  await expect.poll(() => all(screen, '[data-diagram-error]')).toEqual([]);
}

it('offers every diagram section 7 lists, plus Card and the lesson Fretboard', () => {
  expect(Object.keys(MDX_COMPONENTS).sort()).toEqual(
    [
      'Callout',
      'Card',
      'ChordBox',
      'CircleOfFifths',
      'DegreeRow',
      'Fretboard',
      'IntervalShape',
      'IntervalTable',
      'NoteRing',
      'PianoStrip',
      'PlayButton',
      'PowerChord',
      'ScaleShape',
      'StepPattern',
      'Tab',
    ].sort(),
  );
});

describe('Fretboard', () => {
  it('marks notes where src/theory finds them, in the lesson tuning', async () => {
    const screen = await render(
      <LessonTuning value="dropD">
        <C.Fretboard notes={['D']} strings={[6]} fretRange={[0, 12]} root="D" />
      </LessonTuning>,
    );
    await expect.poll(() => markers(screen)).toEqual(['s6f0:D', 's6f12:D']);
    expect(all(screen, '[data-marker]')[0]?.dataset.degree).toBe('1');
  });

  it('labels each note with its degree from the root, worked out by src/theory', async () => {
    const screen = await render(
      <LessonTuning value="standard">
        <C.Fretboard
          notes={['E', 'A', 'D', 'G', 'B', 'F']}
          strings={[3, 6]}
          fretRange={[0, 1]}
          root="G"
          labels="degrees"
        />
      </LessonTuning>,
    );
    // G is the root; E is its 6th, F its b7.
    await expect
      .poll(() =>
        all(screen, '[data-marker]')
          .map((m) => `s${m.dataset.stringPos}f${m.dataset.fretPos}:${m.dataset.degree}`)
          .sort(),
      )
      .toEqual(['s3f0:1', 's6f0:6', 's6f1:b7']);
  });

  it('labels hand-placed spots with their degree too, in the lesson tuning', async () => {
    const open = [6, 3, 2].map((string) => ({ string, fret: 0 }));
    const degrees = async (tuning: 'standard' | 'facgce') => {
      const screen = await render(
        <LessonTuning value={tuning}>
          <C.Fretboard markers={open} root="G" labels="degrees" fretRange={[0, 4]} />
        </LessonTuning>,
      );
      await expect.poll(() => all(screen, '[data-marker]').length).toBe(3);
      const found = all(screen, '[data-marker]')
        .map((m) => `s${m.dataset.stringPos}:${m.dataset.degree}`)
        .sort();
      await screen.unmount();
      return found;
    };
    // Standard: E, G, B are the 6th, root and 3rd of G. FACGCE: F, G, C are the b7, root and 4th.
    expect(await degrees('standard')).toEqual(['s2:3', 's3:1', 's6:6']);
    expect(await degrees('facgce')).toEqual(['s2:4', 's3:1', 's6:b7']);
  });

  it('spells hand-placed spots from the root, so sharp keys get the right degree', async () => {
    // String 3 fret 1 is G# (the 3rd of E), string 2 fret 4 is D# (the 7th of E). Spelled with no
    // key they would read Ab and Eb, a b4 and a b8.
    const screen = await render(
      <C.Fretboard
        markers={[
          { string: 3, fret: 1 },
          { string: 2, fret: 4 },
        ]}
        root="E"
        labels="degrees"
        fretRange={[0, 4]}
      />,
    );
    await expect.poll(() => all(screen, '[data-marker]').length).toBe(2);
    const found = all(screen, '[data-marker]')
      .map((m) => `s${m.dataset.stringPos}:${m.dataset.degree}`)
      .sort();
    expect(found).toEqual(['s2:7', 's3:3']);
  });

  it('shows an error box for bad props', async () => {
    await expectError('Fretboard', { fretRange: [5, 2] });
    await expectError('Fretboard', { fretRange: [0, 5], notes: ['H'] });
  });

  it('takes no hand-typed degree: the board works it out (section 8)', async () => {
    await expectError('Fretboard', {
      fretRange: [0, 4],
      markers: [{ string: 6, fret: 0, degree: 6 }],
    });
  });

  describe('tuning toggle', () => {
    const OPEN = [1, 2, 3, 4, 5, 6].map((string) => ({ string, fret: 0 }));
    const ALL = ['standard', 'dropD', 'facgce'];
    const toggle = (screen: RenderResult) => screen.getByRole('group', { name: 'Tuning' });

    it('switches the board between its tunings, names worked out by src/theory', async () => {
      const screen = await draw('Fretboard', { fretRange: [0, 3], markers: OPEN, tunings: ALL });
      await expectNoError(screen);
      await expect
        .poll(() => markers(screen).sort())
        .toEqual(['s1f0:E', 's2f0:B', 's3f0:G', 's4f0:D', 's5f0:A', 's6f0:E']);
      await expect
        .element(toggle(screen).getByRole('button', { name: 'Standard' }))
        .toHaveAttribute('aria-pressed', 'true');

      await toggle(screen).getByRole('button', { name: 'Drop D' }).click();
      await expect.poll(() => markers(screen)).toContain('s6f0:D');
      await expect.element(screen.getByRole('group', { name: /^Fretboard: Drop D/ })).toBeVisible();

      await toggle(screen).getByRole('button', { name: 'FACGCE' }).click();
      await expect
        .poll(() => markers(screen).sort())
        .toEqual(['s1f0:E', 's2f0:C', 's3f0:G', 's4f0:C', 's5f0:A', 's6f0:F']);
      await expect
        .element(toggle(screen).getByRole('button', { name: 'Standard' }))
        .toHaveAttribute('aria-pressed', 'false');
    });

    it('starts in the lesson tuning when the toggle has it', async () => {
      const inList = await render(
        <LessonTuning value="dropD">
          <C.Fretboard fretRange={[0, 3]} markers={OPEN} tunings={ALL} />
        </LessonTuning>,
      );
      await expect
        .element(toggle(inList).getByRole('button', { name: 'Drop D' }))
        .toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => markers(inList)).toContain('s6f0:D');
    });

    it("starts in its first tuning when it doesn't have the lesson's", async () => {
      const notInList = await render(
        <LessonTuning value="dropD">
          <C.Fretboard fretRange={[0, 3]} markers={OPEN} tunings={['facgce', 'standard']} />
        </LessonTuning>,
      );
      await expect
        .element(toggle(notInList).getByRole('button', { name: 'FACGCE' }))
        .toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => markers(notInList)).toContain('s6f0:F');
    });

    it('places notes again in each tuning', async () => {
      const screen = await draw('Fretboard', {
        notes: ['D'],
        strings: [6],
        fretRange: [0, 12],
        tunings: ['standard', 'dropD'],
      });
      await expect.poll(() => markers(screen)).toEqual(['s6f10:D']);
      await toggle(screen).getByRole('button', { name: 'Drop D' }).click();
      await expect.poll(() => markers(screen)).toEqual(['s6f0:D', 's6f12:D']);
    });

    it('has big enough tap targets', async () => {
      const screen = await draw('Fretboard', { fretRange: [0, 3], markers: OPEN, tunings: ALL });
      await expect.element(toggle(screen)).toBeVisible();
      expect(countTapTargets(toggle(screen).element() as HTMLElement)).toBe(3);
      expect(smallTapTargets(toggle(screen).element() as HTMLElement)).toEqual([]);
    });

    it('sits under the board, next to the low strings a tuning changes', async () => {
      // In landscape the card scrolls: the chips must be in view with the strings they change.
      const screen = await draw('Fretboard', { fretRange: [0, 3], markers: OPEN, tunings: ALL });
      const board = screen.getByTestId('fretboard').element().getBoundingClientRect();
      const chips = toggle(screen).element().getBoundingClientRect();
      expect(chips.top).toBeGreaterThanOrEqual(board.bottom);
      expect(chips.top - board.bottom).toBeLessThanOrEqual(16);
    });

    it('has no toggle without the prop', async () => {
      const screen = await draw('Fretboard', { fretRange: [0, 3], markers: OPEN });
      await expect.poll(() => markers(screen)).toHaveLength(6);
      expect(toggle(screen).query()).toBeNull();
    });

    it('shows an error box for a bad tunings list', async () => {
      await expectError('Fretboard', { fretRange: [0, 3], tunings: ['standard'] });
      await expectError('Fretboard', { fretRange: [0, 3], tunings: ['standard', 'openG'] });
      await expectError('Fretboard', { fretRange: [0, 3], tunings: ['dropD', 'dropD'] });
    });
  });
});

describe('NoteRing', () => {
  it('draws the 12 notes on a circle, sharps by default', async () => {
    const screen = await draw('NoteRing', {});
    await expectNoError(screen);
    expect(texts(screen, '[data-ring-note]')).toEqual([
      'C',
      'C#',
      'D',
      'D#',
      'E',
      'F',
      'F#',
      'G',
      'G#',
      'A',
      'A#',
      'B',
    ]);
    await expect.element(screen.getByRole('img', { name: /12 notes/ })).toBeVisible();
  });

  it('can show naturals only, or both names for the black keys', async () => {
    const naturals = await draw('NoteRing', { naturalsOnly: true });
    expect(texts(naturals, '[data-ring-note]')).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
    // The gaps stay: twelve spots, five of them empty.
    expect(all(naturals, '[data-ring-spot]')).toHaveLength(12);
    const both = await draw('NoteRing', { labels: 'both', highlight: ['C#'] });
    expect(texts(both, '[data-ring-note]')[1]).toBe('C#/Db');
    expect(all(both, '[data-ring-spot][data-highlight]').map((e) => e.dataset.ringSpot)).toEqual([
      '1',
    ]);
  });

  it('marks roots by sound, whatever the spelling', async () => {
    const screen = await draw('NoteRing', { roots: ['C', 'A'], labels: 'flats' });
    expect(all(screen, '[data-ring-spot][data-root]').map((e) => e.dataset.ringSpot)).toEqual([
      '0',
      '9',
    ]);
  });

  it('shows an error box for bad props', async () => {
    await expectError('NoteRing', { labels: 'greek' });
    await expectError('NoteRing', { highlight: ['H'] });
  });
});

describe('StepPattern', () => {
  it('works out the steps of a scale from src/theory', async () => {
    const screen = await draw('StepPattern', { scale: 'major', root: 'C' });
    await expectNoError(screen);
    expect(texts(screen, '[data-step]')).toEqual(['W', 'W', 'H', 'W', 'W', 'W', 'H']);
    expect(texts(screen, '[data-step-note]')).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C']);
  });

  it('names a step and a half', async () => {
    const screen = await draw('StepPattern', { scale: 'minorPent' });
    expect(texts(screen, '[data-step]')).toEqual(['W+H', 'W', 'W', 'W+H', 'W']);
    expect(all(screen, '[data-step-note]')).toHaveLength(0);
  });

  it('takes plain steps too', async () => {
    const screen = await draw('StepPattern', { steps: ['W', 'H'] });
    expect(texts(screen, '[data-step]')).toEqual(['W', 'H']);
  });

  it('shows an error box for bad props', async () => {
    await expectError('StepPattern', {});
    await expectError('StepPattern', { scale: 'klingon' });
    await expectError('StepPattern', { scale: 'major', steps: ['W'] });
    await expectError('StepPattern', { steps: ['Q'] });
  });
});

describe('IntervalShape', () => {
  it('places the root and every spot for the interval with src/theory', async () => {
    const screen = await draw('IntervalShape', { root: 'A', interval: 'P5', string: 6 });
    await expectNoError(screen);
    // A on string 6 is fret 5; its 5th is on the same string, one string up and two up.
    await expect
      .poll(() => markers(screen).sort())
      .toEqual(['s4f2:5', 's5f7:5', 's6f12:5', 's6f5:1'].sort());
  });

  it('follows the lesson tuning', async () => {
    const screen = await render(
      <LessonTuning value="facgce">
        <C.IntervalShape root="F" interval="M3" string={6} />
      </LessonTuning>,
    );
    await expect.poll(() => markers(screen)).toContain('s6f0:1');
    expect(markers(screen)).toContain('s5f0:3');
  });

  it('shows an error box when src/theory cannot place props that pass the schema', async () => {
    // No A on string 6 at fret 24 or above: the props are valid, the theory call throws.
    const screen = await draw('IntervalShape', {
      root: 'A',
      interval: 'P5',
      string: 6,
      minFret: 24,
    });
    await expect.poll(() => errorBox(screen, 'IntervalShape')?.textContent).toMatch(/string 6/);
  });

  it('draws the one shape that lands on the `to` string', async () => {
    const next = await draw('IntervalShape', { root: 'A', interval: 'P5', string: 6, to: 5 });
    await expectNoError(next);
    await expect.poll(() => markers(next).sort()).toEqual(['s5f7:5', 's6f5:1']);
    const same = await draw('IntervalShape', { root: 'A', interval: 'm3', string: 6, to: 6 });
    await expect.poll(() => markers(same).sort()).toEqual(['s6f5:1', 's6f8:b3']);
  });

  it('shows an error box when the interval has no spot on the `to` string', async () => {
    // A major 3rd above A (fret 5, string 6) would be below the nut on string 4.
    const screen = await draw('IntervalShape', {
      root: 'A',
      interval: 'M3',
      string: 6,
      to: 4,
    });
    await expect.poll(() => errorBox(screen, 'IntervalShape')?.textContent).toMatch(/string 4/);
  });

  it('shows an error box for bad props', async () => {
    await expectError('IntervalShape', { root: 'A', interval: 'P9', string: 6 });
    await expectError('IntervalShape', { root: 'A', interval: 'P5', string: 0 });
    await expectError('IntervalShape', { root: 'A', interval: 'P5', string: 6, to: 7 });
  });
});

describe('IntervalTable', () => {
  const rows = (screen: RenderResult) =>
    all(screen, 'tbody tr').map((tr) =>
      [...tr.querySelectorAll('th, td')].map((c) => c.textContent?.trim()).join(' '),
    );

  it('lists the twelve intervals by their half steps, counted by src/theory', async () => {
    const screen = await draw('IntervalTable', {});
    await expectNoError(screen);
    expect(rows(screen)).toEqual([
      '1 minor 2nd',
      '2 major 2nd',
      '3 minor 3rd',
      '4 major 3rd',
      '5 perfect 4th',
      '6 augmented 4th',
      '7 perfect 5th',
      '8 minor 6th',
      '9 major 6th',
      '10 minor 7th',
      '11 major 7th',
      '12 octave',
    ]);
    await expect
      .element(screen.getByRole('table', { name: 'Intervals by half steps' }))
      .toBeVisible();
    expect(texts(screen, 'thead th')).toEqual(['Half steps', 'Interval']);
  });

  it('lists only the intervals asked for, smallest first', async () => {
    const screen = await draw('IntervalTable', {
      intervals: ['P8', 'd5', 'P4'],
      label: 'Perfect and tritone',
    });
    expect(rows(screen)).toEqual(['5 perfect 4th', '6 diminished 5th', '12 octave']);
    await expect.element(screen.getByRole('table', { name: 'Perfect and tritone' })).toBeVisible();
  });

  it('shows an error box for bad props', async () => {
    await expectError('IntervalTable', { intervals: [] });
    await expectError('IntervalTable', { intervals: ['P9'] });
    await expectError('IntervalTable', { intervals: ['P5', 'P5'] });
    await expectError('IntervalTable', { rows: [['7', 'perfect 5th']] });
  });
});

describe('ScaleShape', () => {
  it('a pentatonic box by position', async () => {
    const screen = await draw('ScaleShape', { root: 'A', scale: 'minorPent', position: 1 });
    await expectNoError(screen);
    await expect.poll(() => markers(screen)).toHaveLength(12);
    expect(markers(screen)).toContain('s6f5:1');
    expect(markers(screen)).toContain('s6f8:b3');
    expect(all(screen, '[data-marker]').every((m) => Number(m.dataset.fretPos) >= 5)).toBe(true);
  });

  it('any scale with its root on string 6 or 5', async () => {
    const screen = await draw('ScaleShape', { root: 'G', scale: 'major', rootString: 6 });
    await expect.poll(() => markers(screen)).toContain('s6f3:1');
    const frets = all(screen, '[data-marker]').map((m) => Number(m.dataset.fretPos));
    // The window is frets 2 to 6 (one below the root, three above); fret 6 has no G major note.
    expect(Math.min(...frets)).toBe(2);
    expect(Math.max(...frets)).toBe(5);
    expect(markers(screen)).toContain('s1f2:7');
  });

  it('shows an error box for bad props', async () => {
    await expectError('ScaleShape', { root: 'A', scale: 'minorPent', position: 6 });
    await expectError('ScaleShape', { root: 'C', scale: 'major', position: 2 });
    await expectError('ScaleShape', { root: 'C', scale: 'major', rootString: 4 });
  });
});

describe('ChordBox', () => {
  it('draws a chord chart from src/theory', async () => {
    const screen = await draw('ChordBox', { root: 'C', quality: 'maj', rootString: 5 });
    await expectNoError(screen);
    await expect
      .element(screen.getByRole('img', { name: 'C major, root on string 5: x 3 5 5 5 3' }))
      .toBeVisible();
    expect(all(screen, '[data-chord-dot]')).toHaveLength(5);
    expect(all(screen, '[data-chord-muted]')).toHaveLength(1);
    expect(screen.container.textContent).toContain('3fr');
  });

  it('open chords show the nut and open strings', async () => {
    const screen = await draw('ChordBox', { root: 'E', quality: 'min' });
    await expect
      .element(screen.getByRole('img', { name: 'E minor, root on string 6: 0 2 2 0 0 0' }))
      .toBeVisible();
    expect(all(screen, '[data-chord-open]')).toHaveLength(4);
    expect(all(screen, '[data-chord-nut]')).toHaveLength(1);
    expect(all(screen, '[data-chord-dot]')).toHaveLength(2);
  });

  it('keeps the nut when a shape has open strings and no note below fret 3', async () => {
    // F add9 in FACGCE: strings 6 and 2 ring open, the fretted notes sit at frets 2 to 5.
    const screen = await render(
      <LessonTuning value="facgce">
        <C.ChordBox root="F" quality="add9" />
      </LessonTuning>,
    );
    await expect.element(screen.getByRole('img', { name: /: 0 3 5 2 0 3$/ })).toBeVisible();
    expect(all(screen, '[data-chord-open]')).toHaveLength(2);
    expect(all(screen, '[data-chord-nut]')).toHaveLength(1);
    expect(all(screen, '[data-chord-dot]')).toHaveLength(4);
    expect(screen.container.textContent).not.toContain('fr');
  });

  // docs/PLAN.md C8: a small triad on the top three strings, drawn as a chord chart.
  it('draws a triad on the top three strings with the low strings muted', async () => {
    const screen = await draw('ChordBox', { root: 'D', quality: 'min', triad: true });
    await expectNoError(screen);
    await expect
      .element(screen.getByRole('img', { name: 'D minor, root on string 3: x x x 7 6 5' }))
      .toBeVisible();
    expect(all(screen, '[data-chord-dot]')).toHaveLength(3);
    expect(all(screen, '[data-chord-muted]')).toHaveLength(3);
    expect(screen.container.textContent).toContain('5fr');
  });

  it('shows an error box for a triad that is not major or minor, or has a root string', async () => {
    await expectError('ChordBox', { root: 'D', quality: 'dim', triad: true });
    await expectError('ChordBox', { root: 'D', quality: 'maj', triad: true, rootString: 6 });
  });

  it('shows an error box for bad props, or a shape src/theory does not have', async () => {
    await expectError('ChordBox', { root: 'C', quality: 'maj13' });
    await expectError('ChordBox', { root: 'C', quality: 'maj', rootString: 4 });
    await expectError('ChordBox', { root: 'E', quality: 'sus2', rootString: 6 });
  });
});

describe('shapes near the top of the neck', () => {
  it('shows an error box for a shape that would run past fret 24', async () => {
    // The root sits at fret 23; the 5th and octave would be at 25.
    const screen = await draw('PowerChord', { root: 'D#', string: 6, minFret: 12 });
    await expect.poll(() => errorBox(screen, 'PowerChord')?.textContent).toMatch(/fret 24/);
  });
});

describe('PowerChord', () => {
  it('root, 5th and octave from src/theory', async () => {
    const screen = await draw('PowerChord', { root: 'G', string: 6 });
    await expectNoError(screen);
    await expect.poll(() => markers(screen)).toEqual(['s6f3:1', 's5f5:5', 's4f5:1']);
  });

  it('without the octave, in the lesson tuning', async () => {
    const screen = await render(
      <LessonTuning value="dropD">
        <C.PowerChord root="D" string={6} octave={false} />
      </LessonTuning>,
    );
    await expect.poll(() => markers(screen)).toEqual(['s6f0:1', 's5f0:5']);
  });

  it('shows an error box for bad props', async () => {
    await expectError('PowerChord', { root: 'G', string: 1 });
    await expectError('PowerChord', { root: 'Gb#', string: 6 });
  });
});

describe('PianoStrip', () => {
  it('one octave of keys, white and black worked out from the notes', async () => {
    const screen = await draw('PianoStrip', { highlight: ['E', 'F'] });
    await expectNoError(screen);
    expect(all(screen, '[data-key="white"]')).toHaveLength(7);
    expect(all(screen, '[data-key="black"]')).toHaveLength(5);
    expect(all(screen, '[data-highlight]').map((k) => k.dataset.note)).toEqual(['E', 'F']);
    await expect.element(screen.getByRole('img', { name: /piano/i })).toBeVisible();
  });

  it('names the highlighted keys for screen readers, spelled as accidentals says', async () => {
    const flats = await draw('PianoStrip', { highlight: ['A#', 'C'], accidentals: 'flats' });
    await expect.element(flats.getByRole('img', { name: /highlighted: C, Bb$/ })).toBeVisible();
    const sharps = await draw('PianoStrip', { highlight: ['Bb'] });
    await expect.element(sharps.getByRole('img', { name: /highlighted: A#$/ })).toBeVisible();
  });

  it('two octaves', async () => {
    const screen = await draw('PianoStrip', { octaves: 2 });
    expect(all(screen, '[data-key="white"]')).toHaveLength(14);
  });

  it('shows an error box for bad props', async () => {
    await expectError('PianoStrip', { octaves: 3 });
    await expectError('PianoStrip', { highlight: 'E' });
  });
});

describe('CircleOfFifths', () => {
  it('the major keys in fifths from src/theory, with their key signatures', async () => {
    const screen = await draw('CircleOfFifths', { highlight: ['G'] });
    await expectNoError(screen);
    expect(texts(screen, '[data-circle-key]')).toEqual([
      'C',
      'G',
      'D',
      'A',
      'E',
      'B',
      'F#',
      'Db',
      'Ab',
      'Eb',
      'Bb',
      'F',
    ]);
    expect(all(screen, '[data-circle-key][data-highlight]').map((e) => e.textContent)).toEqual([
      'G',
    ]);
    expect(texts(screen, '[data-circle-signature]').slice(0, 3)).toEqual(['', '1#', '2#']);
    expect(texts(screen, '[data-circle-signature]')[11]).toBe('1b');
  });

  it('with the relative minors inside', async () => {
    const screen = await draw('CircleOfFifths', { minor: true });
    expect(texts(screen, '[data-circle-minor]').slice(0, 3)).toEqual(['Am', 'Em', 'Bm']);
  });

  it('shows an error box for bad props', async () => {
    await expectError('CircleOfFifths', { highlight: ['X'] });
    await expectError('CircleOfFifths', { minor: 'yes' });
  });
});

describe('DegreeRow', () => {
  it('the scale degrees and their notes, from src/theory', async () => {
    const screen = await draw('DegreeRow', { root: 'A', scale: 'minorPent', highlight: ['b3'] });
    await expectNoError(screen);
    expect(texts(screen, '[data-degree-label]')).toEqual(['1', 'b3', '4', '5', 'b7']);
    expect(texts(screen, '[data-degree-note]')).toEqual(['A', 'C', 'D', 'E', 'G']);
    expect(all(screen, '[data-degree][data-highlight]').map((e) => e.dataset.degree)).toEqual([
      'b3',
    ]);
  });

  it('spells sharp keys with sharps', async () => {
    const screen = await draw('DegreeRow', { root: 'D', scale: 'major' });
    expect(texts(screen, '[data-degree-note]')).toEqual(['D', 'E', 'F#', 'G', 'A', 'B', 'C#']);
  });

  it('shows an error box for bad props', async () => {
    await expectError('DegreeRow', { root: 'A' });
    await expectError('DegreeRow', { root: 'A', scale: 'major', highlight: ['9'] });
  });
});

describe('Tab', () => {
  const RIFF = ['e|-----|', 'B|-----|', 'G|-----|', 'D|-----|', 'A|-2-2-|', 'E|-0-0-|'].join('\n');

  it('draws six lines of tab', async () => {
    const screen = await draw('Tab', { text: RIFF });
    await expectNoError(screen);
    expect(screen.container.querySelector('pre')?.textContent?.split('\n')).toHaveLength(6);
    await expect.element(screen.getByRole('img', { name: /tab/i })).toBeVisible();
  });

  it('shows an error box for bad props', async () => {
    await expectError('Tab', { text: 'e|---|\nB|---|' });
    await expectError('Tab', { text: RIFF.replace('A|-2-2-|', 'A -2-2-') });
  });
});

describe('Callout', () => {
  it('a tip and a warning', async () => {
    const screen = await render(
      <>
        <C.Callout tone="tip">Count from the nut.</C.Callout>
        <C.Callout tone="warn">The B string is different.</C.Callout>
      </>,
    );
    await expect.element(screen.getByRole('complementary', { name: 'Tip' })).toBeVisible();
    await expect.element(screen.getByRole('complementary', { name: 'Watch out' })).toBeVisible();
    await expectNoError(screen);
  });

  it('shows an error box for bad props', async () => {
    await expectError('Callout', { tone: 'danger', children: 'x' });
    await expectError('Callout', { tone: 'tip' });
  });
});

describe('PlayButton', () => {
  it('plays the notes through the audio engine', async () => {
    const screen = await draw('PlayButton', { notes: ['G2', 'G3'] });
    await expectNoError(screen);
    await screen.getByRole('button', { name: 'Play G2 G3' }).click();
    await expect.poll(() => engine.playNotes.mock.calls.length).toBe(1);
    expect(engine.init).toHaveBeenCalled();
    expect(engine.playNotes).toHaveBeenCalledWith(
      [
        { pc: 'G', octave: 2 },
        { pc: 'G', octave: 3 },
      ],
      'arp',
    );
  });

  it('plays once a slow first load ends, so the first tap is never silent', async () => {
    let loaded!: () => void;
    engine.init.mockImplementationOnce(() => new Promise<void>((resolve) => (loaded = resolve)));
    engine.playNote.mockClear();
    const screen = await draw('PlayButton', { notes: ['E2'] });
    await screen.getByRole('button', { name: 'Play E2' }).click();
    // Asked before the sound is ready, the engine would drop a note this late (F16.3).
    expect(engine.playNote).not.toHaveBeenCalled();
    loaded();
    await expect.poll(() => engine.playNote.mock.calls.length).toBe(1);
  });

  it('is a full-size tap target', async () => {
    const screen = await draw('PlayButton', { notes: ['E2'], mode: 'chord' });
    expect(countTapTargets(screen.container)).toBe(1);
    expect(smallTapTargets(screen.container)).toEqual([]);
  });

  it('shows an error box for bad props', async () => {
    await expectError('PlayButton', { notes: ['H2'] });
    await expectError('PlayButton', { notes: [] });
    await expectError('PlayButton', { notes: ['E2'], mode: 'strum' });
  });
});

// Done when: no diagram accepts hand-typed fret positions for scales or chords.
describe.each([
  ['ScaleShape', { root: 'A', scale: 'minorPent' }],
  ['ChordBox', { root: 'C', quality: 'maj' }],
  ['PowerChord', { root: 'G', string: 6 }],
  ['IntervalShape', { root: 'A', interval: 'P5', string: 6 }],
])('%s refuses hand-typed positions', (name, valid) => {
  it.each([
    ['markers', [{ string: 6, fret: 5 }]],
    ['positions', [{ string: 6, fret: 5 }]],
    ['frets', [5, 7, 7, 6, 5, 5]],
    ['fretRange', [0, 12]],
  ])('rejects %s', async (prop, value) => {
    await expectError(name, { ...valid, [prop]: value });
  });

  it('draws with the valid props alone', async () => {
    const screen = await draw(name, valid);
    await expectNoError(screen);
  });
});
