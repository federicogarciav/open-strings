// Fretboard shapes, all computed from the tuning and the scale: nothing is a hardcoded fret list, so
// every shape works in any tuning (FACGCE shapes look different from standard ones, as they should).
import { interval, transposeBy } from './intervals';
import { chroma, midi, mod12, noteWithPc } from './notes';
import { degreeLabel, scaleDegreeLabels, scaleNotes } from './scales';
import { assertFretRange, midiAt, noteAt, openNote, stringCount } from './tunings';
import type {
  ChordQuality,
  FretPos,
  FretRange,
  Interval,
  Note,
  PitchClass,
  ScaleId,
  Tuning,
} from './types';

export type ShapeNote = FretPos & { note: Note; label: string };
export type PentatonicBox = { box: number; complete: boolean; positions: ShapeNote[] };

type Pos = FretPos & { midi: number };

/** Inclusive number of frets a shape covers: 5..8 is 4. */
export function fretSpan(positions: readonly FretPos[]): number {
  if (positions.length === 0) return 0;
  const frets = positions.map((p) => p.fret);
  return Math.max(...frets) - Math.min(...frets) + 1;
}

const shift = (positions: readonly Pos[], frets: number): Pos[] =>
  positions.map((p) => ({ string: p.string, fret: p.fret + frets, midi: p.midi + frets }));

const minFretOf = (positions: readonly Pos[]): number => Math.min(...positions.map((p) => p.fret));

/** Moves a shape up by octaves until its lowest fret is at or above minFret. */
function placeAt(positions: readonly Pos[], minFret: number): Pos[] {
  let placed = [...positions];
  while (minFretOf(placed) < minFret) placed = shift(placed, 12);
  return placed;
}

/** Spells each position with the scale's own spelling and labels it with its degree. */
// Callers only pass positions they built from the scale's own pitch classes, so the lookup always hits.
function inScale(positions: readonly Pos[], root: PitchClass, id: ScaleId): ShapeNote[] {
  const notes = scaleNotes(root, id);
  const chromas = notes.map(chroma);
  const labels = scaleDegreeLabels(id);
  return positions.map((p) => {
    const i = chromas.indexOf(mod12(p.midi));
    const pc = notes[i] as PitchClass;
    return {
      string: p.string,
      fret: p.fret,
      note: noteWithPc(p.midi, pc),
      label: labels[i] as string,
    };
  });
}

/**
 * N notes per string, walking the scale upward from one scale note on the lowest string. This is
 * how both the pentatonic boxes (2 per string) and the 3-notes-per-string areas are built.
 */
function perString(
  root: PitchClass,
  id: ScaleId,
  startIndex: number,
  notesPerString: number,
  t: Tuning,
): Pos[] {
  const scale = scaleNotes(root, id).map(chroma);
  const strings = stringCount(t);
  const lowOpen = midi(openNote(t, strings));
  let current = lowOpen + mod12((scale[startIndex] as number) - lowOpen);
  const positions: Pos[] = [];
  for (let string = strings; string >= 1; string--) {
    const open = midi(openNote(t, string));
    for (let k = 0; k < notesPerString; k++) {
      positions.push({ string, fret: current - open, midi: current });
      do current++;
      while (!scale.includes(mod12(current)));
    }
  }
  return placeAt(positions, 0);
}

function checkDegree(n: number, max: number, what: string): void {
  if (!Number.isInteger(n) || n < 1 || n > max) throw new RangeError(`No ${what} ${n} (1..${max})`);
}

/**
 * One of the 5 pentatonic boxes, 2 notes per string. Box 1 starts on the root on the lowest string
 * (box 1 of A minor = frets 5 to 8 in standard). Placed at the first spot at or above minFret.
 */
export function pentatonicBox(
  root: PitchClass,
  id: 'minorPent' | 'majorPent',
  box: number,
  t: Tuning,
  minFret = 0,
): ShapeNote[] {
  checkDegree(box, 5, 'pentatonic box');
  return inScale(placeAt(perString(root, id, box - 1, 2, t), minFret), root, id);
}

/**
 * Every box that has notes in the range, lowest first, clipped to the range. `complete` is false
 * for a box cut off at either end. Together they cover every scale note in the range.
 */
export function pentatonicBoxes(
  root: PitchClass,
  id: 'minorPent' | 'majorPent',
  t: Tuning,
  range: FretRange,
): PentatonicBox[] {
  assertFretRange(range);
  const [from, to] = range;
  const found: { start: number; box: PentatonicBox }[] = [];
  for (let box = 1; box <= 5; box++) {
    const base = perString(root, id, box - 1, 2, t);
    for (let octave = -4; octave <= 4; octave++) {
      const placed = shift(base, 12 * octave);
      const visible = placed.filter((p) => p.fret >= from && p.fret <= to);
      if (visible.length === 0) continue;
      found.push({
        start: minFretOf(placed),
        box: {
          box,
          complete: visible.length === placed.length,
          positions: inScale(visible, root, id),
        },
      });
    }
  }
  return found.sort((a, b) => a.start - b.start || a.box.box - b.box.box).map((f) => f.box);
}

/** 3 notes per string through all strings, starting on a scale degree on the lowest string. */
export function threeNotesPerString(
  root: PitchClass,
  id: ScaleId,
  degree: number,
  t: Tuning,
  minFret = 0,
): ShapeNote[] {
  checkDegree(degree, scaleNotes(root, id).length, 'scale degree');
  return inScale(placeAt(perString(root, id, degree - 1, 3, t), minFret), root, id);
}

/** Lowest fret at or above minFret where pc sits on a string. */
function rootFret(pc: PitchClass, t: Tuning, string: number, minFret: number): number {
  let fret = mod12(chroma(pc) - midi(openNote(t, string)));
  while (fret < minFret) fret += 12;
  return fret;
}

/**
 * A one-position scale shape with its root on string 6 or 5: every scale note in a 5-fret window
 * from one fret below the root (G major, root on 6 = frets 2 to 6).
 */
export function scaleShape(
  root: PitchClass,
  id: ScaleId,
  rootString: 5 | 6,
  t: Tuning,
  minFret = 0,
): ShapeNote[] {
  const r = rootFret(root, t, rootString, minFret);
  const start = Math.max(minFret, r - 1);
  const scale = scaleNotes(root, id).map(chroma);
  const positions: Pos[] = [];
  for (let string = stringCount(t); string >= 1; string--) {
    for (let fret = start; fret <= start + 4; fret++) {
      const m = midiAt(t, { string, fret });
      if (scale.includes(mod12(m))) positions.push({ string, fret, midi: m });
    }
  }
  return inScale(positions, root, id);
}

/**
 * Notes stacked on consecutive strings above a root, each `semitones` above the root and spelled
 * by its interval. The whole shape moves up an octave if a note would fall below the nut.
 */
function stackedShape(
  root: PitchClass,
  rootString: number,
  t: Tuning,
  minFret: number,
  parts: readonly { stringsUp: number; interval: Interval; label: string }[],
): ShapeNote[] {
  const top = rootString - Math.max(...parts.map((p) => p.stringsUp));
  if (top < 1 || rootString > stringCount(t)) {
    throw new RangeError(`String ${rootString} has no room for this shape`);
  }
  let r = rootFret(root, t, rootString, minFret);
  for (;;) {
    const rootMidi = midiAt(t, { string: rootString, fret: r });
    const notes = parts.map((p) => {
      const string = rootString - p.stringsUp;
      const m = rootMidi + p.interval.semitones;
      return { string, fret: m - midi(openNote(t, string)), midi: m, part: p };
    });
    if (notes.every((n) => n.fret >= 0)) {
      return notes.map((n) => ({
        string: n.string,
        fret: n.fret,
        note: noteWithPc(n.midi, transposeBy(root, n.part.interval)),
        label: n.part.label,
      }));
    }
    r += 12;
  }
}

const P1 = interval('P1');
const P5 = interval('P5');
const P8 = interval('P8');

/** Root, fifth on the next string up, and (by default) the octave on the string after that. */
export function powerChordShape(
  root: PitchClass,
  rootString: number,
  t: Tuning,
  options: { minFret?: number; octave?: boolean } = {},
): ShapeNote[] {
  const parts = [
    { stringsUp: 0, interval: P1, label: '1' },
    { stringsUp: 1, interval: P5, label: '5' },
  ];
  if (options.octave ?? true) parts.push({ stringsUp: 2, interval: P8, label: '1' });
  return stackedShape(root, rootString, t, options.minFret ?? 0, parts);
}

/** Root and its octave two strings up (skipping one string). */
export const octaveShape = (
  root: PitchClass,
  rootString: number,
  t: Tuning,
  minFret = 0,
): ShapeNote[] =>
  stackedShape(root, rootString, t, minFret, [
    { stringsUp: 0, interval: P1, label: '1' },
    { stringsUp: 2, interval: P8, label: '1' },
  ]);

export type TriadQuality = 'maj' | 'min';

/**
 * A small triad on the top three strings, root position: the root on string 3, the 3rd on string
 * 2 and the 5th on string 1 (D major is 7 7 5).
 */
export const triadShape = (
  root: PitchClass,
  quality: TriadQuality,
  t: Tuning,
  minFret = 0,
): ShapeNote[] =>
  stackedShape(root, 3, t, minFret, [
    { stringsUp: 0, interval: P1, label: '1' },
    quality === 'maj'
      ? { stringsUp: 1, interval: interval('M3'), label: '3' }
      : { stringsUp: 1, interval: interval('m3'), label: 'b3' },
    { stringsUp: 2, interval: P5, label: '5' },
  ]);

/**
 * The movable barre shapes, by the interval each string sounds above the root, string by string
 * from the root string up ('-' = muted). Written as intervals, not frets, so a shape keeps its sound
 * in any tuning. Each part is `interval:label`, the label being the chord tone it plays.
 */
const CHORD_TEMPLATES: Record<5 | 6, Partial<Record<ChordQuality, string>>> = {
  // E shape: E major is 0 2 2 1 0 0.
  6: {
    '5': 'P1:1 P5:5 P8:1 - - -',
    maj: 'P1:1 P5:5 P8:1 M10:3 P12:5 P15:1',
    min: 'P1:1 P5:5 P8:1 m10:b3 P12:5 P15:1',
    '7': 'P1:1 P5:5 m7:b7 M10:3 P12:5 P15:1',
    min7: 'P1:1 P5:5 m7:b7 m10:b3 P12:5 P15:1',
    maj7: 'P1:1 - M7:7 M10:3 P12:5 -',
    sus4: 'P1:1 P5:5 P8:1 P11:4 P12:5 P15:1',
    add9: 'P1:1 P5:5 P8:1 M10:3 P12:5 M16:9',
    dim: 'P1:1 - P8:1 m10:b3 d12:b5 -',
    m7b5: 'P1:1 - m7:b7 m10:b3 d12:b5 -',
    aug: 'P1:1 - P8:1 M10:3 A12:#5 -',
  },
  // A shape: A major is x 0 2 2 2 0.
  5: {
    '5': 'P1:1 P5:5 P8:1 - -',
    maj: 'P1:1 P5:5 P8:1 M10:3 P12:5',
    min: 'P1:1 P5:5 P8:1 m10:b3 P12:5',
    '7': 'P1:1 P5:5 m7:b7 M10:3 P12:5',
    min7: 'P1:1 P5:5 m7:b7 m10:b3 P12:5',
    maj7: 'P1:1 P5:5 M7:7 M10:3 P12:5',
    sus2: 'P1:1 P5:5 P8:1 M9:2 P12:5',
    sus4: 'P1:1 P5:5 P8:1 P11:4 P12:5',
    add9: 'P1:1 P5:5 M9:9 M10:3 P12:5',
    dim: 'P1:1 d5:b5 P8:1 m10:b3 -',
    m7b5: 'P1:1 d5:b5 m7:b7 m10:b3 -',
    aug: 'P1:1 A5:#5 P8:1 M10:3 -',
  },
};

/** The qualities each root string has a shape for: all on string 5, all but sus2 on string 6. */
export const CHORD_SHAPE_QUALITIES: Record<5 | 6, readonly ChordQuality[]> = {
  6: Object.keys(CHORD_TEMPLATES[6]) as ChordQuality[],
  5: Object.keys(CHORD_TEMPLATES[5]) as ChordQuality[],
};

/**
 * A barre chord shape with its root on string 6 (E shape) or 5 (A shape), lowest root fret at or
 * above minFret: G major on 6 = 3 5 5 4 3 3, C major on 5 = x 3 5 5 5 3. Muted strings are left
 * out. In another tuning the shape keeps its intervals, so its frets change.
 */
export function chordShape(
  root: PitchClass,
  quality: ChordQuality,
  rootString: 5 | 6,
  t: Tuning,
  minFret = 0,
): ShapeNote[] {
  const template = CHORD_TEMPLATES[rootString][quality];
  if (!template) throw new RangeError(`No ${quality} shape with the root on string ${rootString}`);
  const parts = template.split(' ').flatMap((part, stringsUp) => {
    if (part === '-') return [];
    const [name, label] = part.split(':') as [string, string];
    return [{ stringsUp, interval: interval(name), label }];
  });
  return stackedShape(root, rootString, t, minFret, parts);
}

export type IntervalShape = { root: ShapeNote; target: ShapeNote };

/**
 * Where an interval above a fretted root can be played: on the same string, and on the next one or
 * two strings up, as long as the fret is between 0 and maxFret.
 */
export function intervalShapes(
  t: Tuning,
  rootPos: FretPos,
  iv: Interval | string,
  maxFret = 24,
): IntervalShape[] {
  const ivl = typeof iv === 'string' ? interval(iv) : iv;
  const rootNote = noteAt(t, rootPos);
  const root: ShapeNote = { ...rootPos, note: rootNote, label: '1' };
  const targetNote = transposeBy(rootNote, ivl);
  const targetMidi = midi(targetNote);
  const result: IntervalShape[] = [];
  for (let string = rootPos.string; string >= Math.max(1, rootPos.string - 2); string--) {
    const fret = targetMidi - midi(openNote(t, string));
    if (fret >= 0 && fret <= maxFret) {
      result.push({ root, target: { string, fret, note: targetNote, label: degreeLabel(ivl) } });
    }
  }
  return result;
}
