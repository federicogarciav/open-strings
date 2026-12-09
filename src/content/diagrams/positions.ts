// Where each fretboard diagram's notes go, worked out by src/theory. Pure (no React), so the
// components draw from it and the Node content check can run it in every tuning: props that pass
// the schema can still have no place on the neck, and a production build shows no error box.
import type { z } from 'zod';
import {
  chordShape,
  intervalShapes,
  pentatonicBox,
  positionsOf,
  powerChordShape,
  scaleShape,
  triadShape,
  type FretPos,
  type FretRange,
  type PitchClass,
  type ShapeNote,
  type TriadQuality,
  type Tuning,
} from '../../theory';
import {
  defaultChordString,
  isPentatonic,
  type chordBoxSchema,
  type fretboardSchema,
  type intervalShapeSchema,
  type powerChordSchema,
  type scaleShapeSchema,
} from './schemas';

/** The highest fret the app's fretboard draws. */
export const TOP_FRET = 24;

/** Throws when a shape would run off the neck, which the board would cut off without a word. */
function onNeck<T extends { fret: number }>(notes: T[]): T[] {
  const high = Math.max(...notes.map((n) => n.fret));
  if (high > TOP_FRET)
    throw new RangeError(`The shape runs to fret ${high}, past fret ${TOP_FRET}`);
  return notes;
}

export function intervalShapeNotes(p: z.infer<typeof intervalShapeSchema>, t: Tuning): ShapeNote[] {
  const rootPos = positionsOf(p.root, t, [p.minFret ?? 0, TOP_FRET]).find(
    (pos) => pos.string === p.string,
  );
  if (!rootPos)
    throw new RangeError(`No ${p.root} on string ${p.string} from fret ${p.minFret ?? 0}`);
  const shapes = intervalShapes(t, rootPos, p.interval).filter(
    (s) => p.to === undefined || s.target.string === p.to,
  );
  if (shapes.length === 0) {
    const where = p.to === undefined ? '' : ` on string ${p.to}`;
    throw new RangeError(`No room for a ${p.interval}${where} above fret ${rootPos.fret}`);
  }
  return onNeck([shapes[0]!.root, ...shapes.map((s) => s.target)]);
}

export function scaleShapeNotes(p: z.infer<typeof scaleShapeSchema>, t: Tuning): ShapeNote[] {
  const minFret = p.minFret ?? 0;
  return onNeck(
    isPentatonic(p.scale) && p.rootString === undefined
      ? pentatonicBox(p.root, p.scale, p.position ?? 1, t, minFret)
      : scaleShape(p.root, p.scale, p.rootString ?? 6, t, minFret),
  );
}

export function powerChordNotes(p: z.infer<typeof powerChordSchema>, t: Tuning): ShapeNote[] {
  return onNeck(powerChordShape(p.root, p.string, t, { minFret: p.minFret, octave: p.octave }));
}

export function chordBoxNotes(p: z.infer<typeof chordBoxSchema>, t: Tuning): ShapeNote[] {
  // The schema has already limited a triad to major and minor.
  if (p.triad) return onNeck(triadShape(p.root, p.quality as TriadQuality, t, p.minFret ?? 0));
  const rootString = p.rootString ?? defaultChordString(p.quality);
  return onNeck(chordShape(p.root, p.quality, rootString, t, p.minFret ?? 0));
}

type FretboardProps = z.infer<typeof fretboardSchema>;
const ALL_STRINGS = [1, 2, 3, 4, 5, 6];

function spots(notes: readonly PitchClass[], t: Tuning, strings: number[], range: FretRange) {
  return notes.map((pc) => positionsOf(pc, t, range).filter((p) => strings.includes(p.string)));
}

/** The first window as wide as `range`, from its start up, where every note shows. */
function fitted(notes: readonly PitchClass[], t: Tuning, strings: number[], range: FretRange) {
  const width = range[1] - range[0];
  for (let from = range[0]; from + width <= TOP_FRET; from++) {
    const window: FretRange = [from, from + width];
    if (spots(notes, t, strings, window).every((s) => s.length > 0)) return window;
  }
  return range;
}

/** `<Fretboard>`'s window and the spots of its `notes`, one list per note. */
export function fretboardSpots(
  p: FretboardProps,
  t: Tuning,
): { range: FretRange; found: FretPos[][] } {
  const strings = p.strings ?? ALL_STRINGS;
  const notes = p.notes ?? [];
  const range = p.fit ? fitted(notes, t, strings, p.fretRange) : p.fretRange;
  return { range, found: spots(notes, t, strings, range) };
}

/**
 * Runs a diagram's placement in a tuning, for the content check. Throws if src/theory has no
 * place for it, or if a fretboard asked to mark notes would come out blank.
 */
export function placeDiagram(name: string, props: object, t: Tuning): void {
  switch (name) {
    case 'IntervalShape':
      intervalShapeNotes(props as z.infer<typeof intervalShapeSchema>, t);
      return;
    case 'ScaleShape':
      scaleShapeNotes(props as z.infer<typeof scaleShapeSchema>, t);
      return;
    case 'PowerChord':
      powerChordNotes(props as z.infer<typeof powerChordSchema>, t);
      return;
    case 'ChordBox':
      chordBoxNotes(props as z.infer<typeof chordBoxSchema>, t);
      return;
    case 'Fretboard': {
      const p = props as FretboardProps;
      const { range, found } = fretboardSpots(p, t);
      if (p.notes && !p.markers?.length && found.every((f) => f.length === 0)) {
        throw new RangeError(
          `none of its notes are in frets ${range[0]} to ${range[1]}: widen fretRange or add fit`,
        );
      }
    }
  }
}
