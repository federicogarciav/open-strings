import { describe, expect, it } from 'vitest';
import { chordNotes } from './chords';
import { formatNote, midi, parseNote } from './notes';
import {
  CHORD_SHAPE_QUALITIES,
  chordShape,
  fretSpan,
  intervalShapes,
  octaveShape,
  pentatonicBox,
  pentatonicBoxes,
  powerChordShape,
  scaleShape,
  threeNotesPerString,
  triadShape,
  type ShapeNote,
} from './shapes';
import { TUNINGS } from './tunings';
import type { PitchClass, Tuning } from './types';

const { standard, dropD, facgce } = TUNINGS;
const frets = (shape: ShapeNote[]) => shape.map((n) => `s${n.string}f${n.fret}`);
// Frets per string, string 6 first, for compact shape tables.
const byString = (shape: ShapeNote[]) =>
  [6, 5, 4, 3, 2, 1].map((s) => shape.filter((n) => n.string === s).map((n) => n.fret));

const ROOTS: PitchClass[] = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

describe('pentatonic boxes', () => {
  it('box 1 of A minor pentatonic in standard tuning', () => {
    const box = pentatonicBox('A', 'minorPent', 1, standard);
    expect(frets(box)).toEqual([
      's6f5',
      's6f8',
      's5f5',
      's5f7',
      's4f5',
      's4f7',
      's3f5',
      's3f7',
      's2f5',
      's2f8',
      's1f5',
      's1f8',
    ]);
    expect(box.map((n) => formatNote(n.note))).toEqual([
      'A2',
      'C3',
      'D3',
      'E3',
      'G3',
      'A3',
      'C4',
      'D4',
      'E4',
      'G4',
      'A4',
      'C5',
    ]);
    expect(box.map((n) => n.label)).toEqual([
      '1',
      'b3',
      '4',
      '5',
      'b7',
      '1',
      'b3',
      '4',
      '5',
      'b7',
      '1',
      'b3',
    ]);
  });

  it.each([
    [
      2,
      [
        [8, 10],
        [7, 10],
        [7, 10],
        [7, 9],
        [8, 10],
        [8, 10],
      ],
    ],
    [
      3,
      [
        [10, 12],
        [10, 12],
        [10, 12],
        [9, 12],
        [10, 13],
        [10, 12],
      ],
    ],
    [
      4,
      [
        [0, 3],
        [0, 3],
        [0, 2],
        [0, 2],
        [1, 3],
        [0, 3],
      ],
    ],
    [
      5,
      [
        [3, 5],
        [3, 5],
        [2, 5],
        [2, 5],
        [3, 5],
        [3, 5],
      ],
    ],
  ] as const)('box %i of A minor pentatonic', (n, expected) => {
    expect(byString(pentatonicBox('A', 'minorPent', n, standard))).toEqual(expected);
  });

  it('moves a box up to the first place at or above minFret', () => {
    expect(byString(pentatonicBox('A', 'minorPent', 4, standard, 5))[0]).toEqual([12, 15]);
    expect(byString(pentatonicBox('A', 'minorPent', 1, standard, 6))[0]).toEqual([17, 20]);
  });

  it('box 1 of a major pentatonic starts on its root', () => {
    const box = pentatonicBox('C', 'majorPent', 1, standard);
    expect(byString(box)[0]).toEqual([8, 10]);
    expect(box[0]?.label).toBe('1');
    expect(box.map((n) => n.label)).toContain('6');
  });

  it.each(ROOTS.flatMap((r) => [1, 2, 3, 4, 5].map((b) => [r, b] as const)))(
    '%s minor and major box %i span at most 5 frets in standard tuning',
    (root, box) => {
      expect(fretSpan(pentatonicBox(root, 'minorPent', box, standard))).toBeLessThanOrEqual(5);
      expect(fretSpan(pentatonicBox(root, 'majorPent', box, standard))).toBeLessThanOrEqual(5);
    },
  );

  it('lists every box overlapping a fret range, in neck order', () => {
    const boxes = pentatonicBoxes('A', 'minorPent', standard, [0, 15]);
    expect(boxes.map((b) => b.box)).toEqual([3, 4, 5, 1, 2, 3, 4, 5]);
    expect(boxes.map((b) => b.complete)).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(byString(boxes[0]?.positions ?? [])).toEqual([[0], [0], [0], [0], [1], [0]]);
    for (const b of boxes) {
      for (const n of b.positions) {
        expect(n.fret).toBeGreaterThanOrEqual(0);
        expect(n.fret).toBeLessThanOrEqual(15);
      }
    }
  });

  it('refuses a box number outside 1..5', () => {
    expect(() => pentatonicBox('A', 'minorPent', 0, standard)).toThrow(RangeError);
    expect(() => pentatonicBox('A', 'minorPent', 6, standard)).toThrow(RangeError);
  });
});

describe('scale shapes rooted on strings 6 and 5', () => {
  it('G major, root on string 6', () => {
    expect(byString(scaleShape('G', 'major', 6, standard))).toEqual([
      [2, 3, 5],
      [2, 3, 5],
      [2, 4, 5],
      [2, 4, 5],
      [3, 5],
      [2, 3, 5],
    ]);
  });

  it('A minor, root on string 6', () => {
    expect(byString(scaleShape('A', 'naturalMinor', 6, standard))).toEqual([
      [5, 7, 8],
      [5, 7, 8],
      [5, 7],
      [4, 5, 7],
      [5, 6, 8],
      [5, 7, 8],
    ]);
  });

  it('C major, root on string 5', () => {
    const shape = scaleShape('C', 'major', 5, standard);
    expect(byString(shape)).toEqual([
      [3, 5],
      [2, 3, 5],
      [2, 3, 5],
      [2, 4, 5],
      [3, 5, 6],
      [3, 5],
    ]);
    expect(shape.find((n) => n.string === 5 && n.fret === 3)?.label).toBe('1');
  });

  it('an open-position root keeps the window on the neck', () => {
    const shape = scaleShape('E', 'major', 6, standard);
    expect(Math.min(...shape.map((n) => n.fret))).toBe(0);
    expect(fretSpan(shape)).toBeLessThanOrEqual(5);
  });

  it('respects minFret', () => {
    const shape = scaleShape('G', 'major', 6, standard, 10);
    expect(byString(shape)[0]).toEqual([14, 15, 17]);
  });

  it('works in drop D', () => {
    // The root on string 6 moves up two frets (G is fret 5 on low D), and the window moves with it.
    expect(byString(scaleShape('G', 'major', 6, dropD))).toEqual([
      [4, 5, 7],
      [5, 7],
      [4, 5, 7],
      [4, 5, 7],
      [5, 7, 8],
      [5, 7, 8],
    ]);
  });
});

describe('3 notes per string', () => {
  it('G major from the root', () => {
    expect(byString(threeNotesPerString('G', 'major', 1, standard))).toEqual([
      [3, 5, 7],
      [3, 5, 7],
      [4, 5, 7],
      [4, 5, 7],
      [5, 7, 8],
      [5, 7, 8],
    ]);
  });

  it('starts on the given degree', () => {
    const shape = threeNotesPerString('G', 'major', 2, standard);
    expect(byString(shape)[0]).toEqual([5, 7, 8]);
    expect(shape[0]?.label).toBe('2');
    expect(shape).toHaveLength(18);
  });

  it('refuses a degree the scale does not have', () => {
    expect(() => threeNotesPerString('G', 'major', 8, standard)).toThrow(RangeError);
    expect(() => threeNotesPerString('G', 'major', 0, standard)).toThrow(RangeError);
  });
});

describe('power chords and octaves', () => {
  it('power chord rooted on string 6 and 5', () => {
    expect(frets(powerChordShape('G', 6, standard))).toEqual(['s6f3', 's5f5', 's4f5']);
    expect(frets(powerChordShape('C', 5, standard))).toEqual(['s5f3', 's4f5', 's3f5']);
    expect(powerChordShape('G', 6, standard).map((n) => n.label)).toEqual(['1', '5', '1']);
    expect(powerChordShape('G', 6, standard).map((n) => formatNote(n.note))).toEqual([
      'G2',
      'D3',
      'G3',
    ]);
  });

  it('power chord without the octave, and rooted on string 4 across the B string', () => {
    expect(frets(powerChordShape('G', 6, standard, { octave: false }))).toEqual(['s6f3', 's5f5']);
    expect(frets(powerChordShape('E', 4, standard))).toEqual(['s4f2', 's3f4', 's2f5']);
  });

  it('drop D power chords are one finger on string 6', () => {
    expect(frets(powerChordShape('D', 6, dropD))).toEqual(['s6f0', 's5f0', 's4f0']);
    expect(frets(powerChordShape('G', 6, dropD))).toEqual(['s6f5', 's5f5', 's4f5']);
  });

  it('power chord respects minFret', () => {
    expect(frets(powerChordShape('G', 6, standard, { minFret: 4 }))).toEqual([
      's6f15',
      's5f17',
      's4f17',
    ]);
  });

  it('refuses a root string with no room above it', () => {
    expect(() => powerChordShape('E', 1, standard)).toThrow(RangeError);
    expect(() => powerChordShape('B', 2, standard)).toThrow(RangeError);
    expect(frets(powerChordShape('B', 2, standard, { octave: false }))).toEqual(['s2f0', 's1f2']);
  });

  it('moves up an octave when a note would fall below the nut', () => {
    // An extreme tuning with an octave between strings 6 and 5: the fifth of C at fret 0 would be
    // at fret -5 on string 5, so the shape is placed at fret 12 instead.
    const wide: Tuning = {
      id: 'standard',
      name: 'Wide test tuning',
      strings: ['C2', 'C3', 'G3', 'D4', 'A4', 'E5'].map(parseNote),
    };
    expect(frets(powerChordShape('C', 6, wide))).toEqual(['s6f12', 's5f7', 's4f5']);
  });

  it('octave shape skips one string', () => {
    expect(frets(octaveShape('A', 6, standard))).toEqual(['s6f5', 's4f7']);
    expect(frets(octaveShape('C', 5, standard))).toEqual(['s5f3', 's3f5']);
    expect(frets(octaveShape('G', 4, standard))).toEqual(['s4f5', 's2f8']);
    expect(frets(octaveShape('F', 6, facgce))).toEqual(['s6f0', 's4f5']);
    expect(frets(octaveShape('A', 6, standard, 6))).toEqual(['s6f17', 's4f19']);
    expect(() => octaveShape('A', 2, standard)).toThrow(RangeError);
  });
});

describe('interval shapes', () => {
  it('a major 3rd from A on string 6', () => {
    const options = intervalShapes(standard, { string: 6, fret: 5 }, 'M3');
    expect(options.map((o) => frets([o.root, o.target]))).toEqual([
      ['s6f5', 's6f9'],
      ['s6f5', 's5f4'],
    ]);
    expect(options[0]?.target.label).toBe('3');
    expect(formatNote(options[0]?.target.note ?? { pc: 'C', octave: 0 })).toBe('C#3');
  });

  it('a perfect 5th from A on string 6 has three places', () => {
    expect(
      intervalShapes(standard, { string: 6, fret: 5 }, 'P5').map(
        (o) => `s${o.target.string}f${o.target.fret}`,
      ),
    ).toEqual(['s6f12', 's5f7', 's4f2']);
  });

  it('looks at most two strings up', () => {
    const at = (rootFret: number, name: string, maxFret?: number) =>
      intervalShapes(standard, { string: 6, fret: rootFret }, name, maxFret).map(
        (o) => `s${o.target.string}f${o.target.fret}`,
      );
    // An octave from A on string 6 would also fit at s3f2, three strings up: not included.
    expect(at(5, 'P8')).toEqual(['s6f17', 's5f12', 's4f7']);
    // An open-string target counts (fret 0).
    expect(at(0, 'P4')).toEqual(['s6f5', 's5f0']);
    // A target exactly on maxFret counts.
    expect(at(5, 'P5', 12)).toEqual(['s6f12', 's5f7', 's4f2']);
  });

  it('drops places past maxFret', () => {
    expect(
      intervalShapes(standard, { string: 6, fret: 5 }, 'P5', 10).map((o) => o.target.string),
    ).toEqual([5, 4]);
  });

  it('a minor 3rd from string 3 crosses the B string', () => {
    expect(
      intervalShapes(standard, { string: 3, fret: 2 }, 'm3').map(
        (o) => `s${o.target.string}f${o.target.fret}`,
      ),
    ).toEqual(['s3f5', 's2f1']);
  });
});

describe('fretSpan', () => {
  it('counts frets inclusively', () => {
    expect(fretSpan([])).toBe(0);
    expect(fretSpan([{ string: 1, fret: 5 }])).toBe(1);
    expect(
      fretSpan([
        { string: 1, fret: 5 },
        { string: 2, fret: 8 },
      ]),
    ).toBe(4);
  });
});

describe('chord shapes (E and A barre families)', () => {
  // Frets per string, string 6 first, 'x' for a muted string: the way chord charts write them.
  const chart = (shape: ShapeNote[]) =>
    [6, 5, 4, 3, 2, 1].map((s) => shape.find((n) => n.string === s)?.fret ?? 'x').join(' ');
  const labels = (shape: ShapeNote[]) => shape.map((n) => n.label).join(' ');
  const notes = (shape: ShapeNote[]) => shape.map((n) => formatNote(n.note)).join(' ');

  it('E shape, root on string 6, in open position', () => {
    expect(chart(chordShape('E', 'maj', 6, standard))).toBe('0 2 2 1 0 0');
    expect(labels(chordShape('E', 'maj', 6, standard))).toBe('1 5 1 3 5 1');
    expect(notes(chordShape('E', 'maj', 6, standard))).toBe('E2 B2 E3 G#3 B3 E4');
    expect(chart(chordShape('E', 'min', 6, standard))).toBe('0 2 2 0 0 0');
    expect(chart(chordShape('E', '7', 6, standard))).toBe('0 2 0 1 0 0');
    expect(chart(chordShape('E', 'min7', 6, standard))).toBe('0 2 0 0 0 0');
    expect(chart(chordShape('E', 'maj7', 6, standard))).toBe('0 x 1 1 0 x');
    expect(chart(chordShape('E', 'sus4', 6, standard))).toBe('0 2 2 2 0 0');
    expect(chart(chordShape('E', 'add9', 6, standard))).toBe('0 2 2 1 0 2');
    expect(labels(chordShape('E', 'add9', 6, standard))).toBe('1 5 1 3 5 9');
    expect(chart(chordShape('E', 'aug', 6, standard))).toBe('0 x 2 1 1 x');
    expect(notes(chordShape('E', 'aug', 6, standard))).toBe('E2 E3 G#3 B#3');
    expect(chart(chordShape('E', '5', 6, standard))).toBe('0 2 2 x x x');
  });

  it('E shape moved up the neck is a barre chord', () => {
    expect(chart(chordShape('G', 'maj', 6, standard))).toBe('3 5 5 4 3 3');
    expect(chart(chordShape('F#', 'min', 6, standard))).toBe('2 4 4 2 2 2');
    expect(chart(chordShape('G', 'dim', 6, standard))).toBe('3 x 5 3 2 x');
    expect(labels(chordShape('G', 'dim', 6, standard))).toBe('1 1 b3 b5');
    expect(notes(chordShape('G', 'dim', 6, standard))).toBe('G2 G3 Bb3 Db4');
    expect(chart(chordShape('G', 'm7b5', 6, standard))).toBe('3 x 3 3 2 x');
    expect(labels(chordShape('G', 'm7b5', 6, standard))).toBe('1 b7 b3 b5');
  });

  it('A shape, root on string 5', () => {
    const a = (q: Parameters<typeof chordShape>[1]) => chart(chordShape('A', q, 5, standard));
    expect(a('maj')).toBe('x 0 2 2 2 0');
    expect(a('min')).toBe('x 0 2 2 1 0');
    expect(a('7')).toBe('x 0 2 0 2 0');
    expect(a('min7')).toBe('x 0 2 0 1 0');
    expect(a('maj7')).toBe('x 0 2 1 2 0');
    expect(a('sus2')).toBe('x 0 2 2 0 0');
    expect(a('sus4')).toBe('x 0 2 2 3 0');
    expect(a('add9')).toBe('x 0 2 4 2 0');
    expect(a('dim')).toBe('x 0 1 2 1 x');
    expect(a('m7b5')).toBe('x 0 1 0 1 x');
    expect(a('aug')).toBe('x 0 3 2 2 x');
    expect(a('5')).toBe('x 0 2 2 x x');
    expect(labels(chordShape('A', 'aug', 5, standard))).toBe('1 #5 1 3');
    expect(notes(chordShape('A', 'aug', 5, standard))).toBe('A2 E#3 A3 C#4');
    expect(labels(chordShape('A', 'sus2', 5, standard))).toBe('1 5 1 2 5');
    expect(chart(chordShape('C', 'maj', 5, standard))).toBe('x 3 5 5 5 3');
    expect(chart(chordShape('Bb', 'min7', 5, standard))).toBe('x 1 3 1 2 1');
  });

  it('respects minFret', () => {
    expect(chart(chordShape('G', 'maj', 6, standard, 4))).toBe('15 17 17 16 15 15');
    expect(chart(chordShape('A', 'maj', 5, standard, 1))).toBe('x 12 14 14 14 12');
  });

  it('keeps the same sound in other tunings, moving up when a note would fall below the nut', () => {
    // Drop D: the 5th and octave on strings 5 and 4 are open, but the 3rd would be at fret -1.
    expect(chart(chordShape('D', 'maj', 6, dropD))).toBe('12 12 12 11 10 10');
    expect(chart(chordShape('D', '5', 6, dropD))).toBe('0 0 0 x x x');
    expect(notes(chordShape('F', 'maj', 6, facgce))).toBe('F2 C3 F3 A3 C4 F4');
  });

  it('refuses a quality with no shape on that string', () => {
    expect(() => chordShape('E', 'sus2', 6, standard)).toThrow(RangeError);
    expect(() => chordShape('E', 'sus2', 6, standard)).toThrow(/sus2 shape .*string 6/);
  });

  it('has an A-shape for every quality and an E-shape for all but sus2', () => {
    expect(CHORD_SHAPE_QUALITIES[5]).toHaveLength(12);
    expect(CHORD_SHAPE_QUALITIES[6]).not.toContain('sus2');
    expect(CHORD_SHAPE_QUALITIES[6]).toHaveLength(11);
  });
});

describe('triads on the top three strings', () => {
  it('puts the root on string 3, the 3rd on string 2 and the 5th on string 1', () => {
    expect(frets(triadShape('D', 'maj', standard))).toEqual(['s3f7', 's2f7', 's1f5']);
    expect(frets(triadShape('D', 'min', standard))).toEqual(['s3f7', 's2f6', 's1f5']);
    expect(frets(triadShape('C', 'maj', standard))).toEqual(['s3f5', 's2f5', 's1f3']);
    expect(frets(triadShape('A', 'min', standard))).toEqual(['s3f2', 's2f1', 's1f0']);
    expect(frets(triadShape('E', 'min', standard))).toEqual(['s3f9', 's2f8', 's1f7']);
  });

  it('labels the notes by chord tone and spells them from the root', () => {
    expect(triadShape('D', 'maj', standard).map((n) => n.label)).toEqual(['1', '3', '5']);
    expect(triadShape('D', 'min', standard).map((n) => n.label)).toEqual(['1', 'b3', '5']);
    expect(triadShape('D', 'maj', standard).map((n) => formatNote(n.note))).toEqual([
      'D4',
      'F#4',
      'A4',
    ]);
    expect(triadShape('Eb', 'min', standard).map((n) => formatNote(n.note))).toEqual([
      'Eb4',
      'Gb4',
      'Bb4',
    ]);
  });

  it('moves the whole shape up an octave when a note would fall below the nut', () => {
    // G major would need its 5th at fret -2 of the high e string.
    expect(frets(triadShape('G', 'maj', standard))).toEqual(['s3f12', 's2f12', 's1f10']);
  });

  it('starts at the lowest root fret at or above minFret', () => {
    expect(frets(triadShape('C', 'maj', standard, 6))).toEqual(['s3f17', 's2f17', 's1f15']);
  });

  it('keeps the intervals in every tuning, so a tuning with other top strings changes the frets', () => {
    expect(frets(triadShape('D', 'maj', dropD))).toEqual(['s3f7', 's2f7', 's1f5']);
    expect(frets(triadShape('D', 'maj', facgce))).toEqual(['s3f7', 's2f6', 's1f5']);
  });

  it('is the chord it names: root, 3rd and 5th above the root, in every key and tuning', () => {
    for (const t of [standard, dropD, facgce]) {
      for (const root of ROOTS) {
        for (const quality of ['maj', 'min'] as const) {
          const shape = triadShape(root, quality, t);
          const name = `${root} ${quality} in ${t.id}`;
          expect(
            shape.map((n) => n.string),
            name,
          ).toEqual([3, 2, 1]);
          expect(
            shape.map((n) => midi(n.note) - midi(shape[0]!.note)),
            name,
          ).toEqual([0, quality === 'maj' ? 4 : 3, 7]);
          expect(
            shape.map((n) => n.note.pc),
            name,
          ).toEqual(chordNotes(root, quality));
        }
      }
    }
  });
});
