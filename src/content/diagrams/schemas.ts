// The props of every lesson diagram, checked with zod. Pure (zod and src/theory only), so the
// Node content check can run them on a lesson's MDX without loading React components.
import type { ReactNode } from 'react';
import { z } from 'zod';
import {
  CHORD_SHAPE_QUALITIES,
  TUNING_IDS,
  parseNote,
  scaleDegreeLabels,
  scaleName,
  type ChordQuality,
  type Note,
  type TuningId,
} from '../../theory';
import {
  chordQuality,
  fretNumber,
  fretRange,
  intervalName,
  label,
  pitchClass,
  scaleId,
  stringNumber,
} from './props';

export const PENTATONIC = ['minorPent', 'majorPent'] as const;
export const isPentatonic = (s: string): s is (typeof PENTATONIC)[number] =>
  (PENTATONIC as readonly string[]).includes(s);

const TAB_LINE = /^[A-Ga-g][#b]?\s*\|[-0-9|hpbrx/\\~ .]*$/;
/** The tab's non-empty lines, trimmed. */
export const tabLines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');

/** A note in scientific pitch ("E2"), or null. */
export function toNote(text: string): Note | null {
  try {
    return parseNote(text);
  } catch {
    return null;
  }
}

/** ChordBox's root string when none is given: 6, or 5 for qualities with no E shape (sus2). */
export const defaultChordString = (q: ChordQuality): 5 | 6 =>
  CHORD_SHAPE_QUALITIES[6].includes(q) ? 6 : 5;

/** <Fretboard> */
export const fretboardSchema = z.strictObject({
  fretRange,
  /** Notes to mark: src/theory finds them on the strings for the lesson's tuning. */
  notes: z.array(pitchClass).min(1).optional(),
  /** The strings `notes` are marked on. Defaults to all six. */
  strings: z.array(stringNumber).min(1).optional(),
  /** Marks this note as the root (square, cherry). */
  root: pitchClass.optional(),
  /** Slides the window up the neck until every note in `notes` shows (an F string has E at 11). */
  fit: z.boolean().optional(),
  /** Single spots, as in section 8's example. Scales and chords have their own diagrams. */
  markers: z
    .array(
      z.strictObject({
        string: stringNumber,
        fret: fretNumber,
        // No degree: a marked note's degree comes from `notes` and `root`, worked out by theory.
        label: z.string().optional(),
      }),
    )
    .optional(),
  labels: z.enum(['names', 'degrees', 'none']).optional(),
  /**
   * Adds a toggle that redraws the board in each of these tunings. It starts in the lesson's
   * tuning when the list has it, otherwise in the first one.
   */
  tunings: z
    .array(z.enum(TUNING_IDS as [TuningId, ...TuningId[]]))
    .min(2)
    .refine((t) => new Set(t).size === t.length, 'each tuning once')
    .optional(),
  label,
});

/** <IntervalShape> */
export const intervalShapeSchema = z.strictObject({
  root: pitchClass,
  interval: intervalName,
  /** The string the root is on. */
  string: stringNumber,
  /** The root goes at the first fret at or above this one. */
  minFret: fretNumber.optional(),
  /** Draws only the shape whose upper note is on this string. Left out, every nearby one shows. */
  to: stringNumber.optional(),
  label,
});

/** <IntervalTable> */
export const intervalTableSchema = z.strictObject({
  /** The rows. Left out, one per half step up to the octave, the tritone as an augmented 4th. */
  intervals: z
    .array(intervalName)
    .min(1)
    .refine((i) => new Set(i).size === i.length, 'each interval once')
    .optional(),
  label,
});

/** <ScaleShape> */
export const scaleShapeSchema = z
  .strictObject({
    root: pitchClass,
    scale: scaleId,
    /** Pentatonic box 1 to 5. Pentatonic scales only; box 1 if left out. */
    position: z.number().int().min(1).max(5).optional(),
    /** One-position shape with the root on string 6 or 5, for any scale. Defaults to 6. */
    rootString: z.union([z.literal(5), z.literal(6)]).optional(),
    minFret: fretNumber.optional(),
    label,
  })
  .refine((p) => p.position === undefined || isPentatonic(p.scale), {
    message: 'position picks a pentatonic box: use rootString for other scales',
    path: ['position'],
  })
  .refine((p) => p.position === undefined || p.rootString === undefined, {
    message: 'give position or rootString, not both',
    path: ['rootString'],
  });

/** <PowerChord> */
export const powerChordSchema = z.strictObject({
  root: pitchClass,
  /** The string the root is on: 6, 5 or 4 (3 has no room for the octave above). */
  string: z.number().int().min(3).max(6),
  /** Adds the octave on the next string but one. On by default. */
  octave: z.boolean().optional(),
  minFret: fretNumber.optional(),
  label,
});

/** <ChordBox> */
export const chordBoxSchema = z
  .strictObject({
    root: pitchClass,
    quality: chordQuality,
    /** E shape (6) or A shape (5). Defaults to 6, or 5 for sus2, which has no E shape. */
    rootString: z.union([z.literal(5), z.literal(6)]).optional(),
    /** A small major or minor triad on the top three strings, root on string 3, instead. */
    triad: z.boolean().optional(),
    minFret: fretNumber.optional(),
    label,
  })
  .refine(
    (p) =>
      p.triad === true ||
      CHORD_SHAPE_QUALITIES[p.rootString ?? defaultChordString(p.quality)].includes(p.quality),
    { message: 'no shape for this chord with its root on that string', path: ['rootString'] },
  )
  .refine(
    (p) =>
      p.triad !== true ||
      ((p.quality === 'maj' || p.quality === 'min') && p.rootString === undefined),
    { message: 'a triad is major or minor, with no root string', path: ['triad'] },
  );

/** <NoteRing> */
export const noteRingSchema = z.strictObject({
  /** How the five black-key notes are named. */
  labels: z.enum(['sharps', 'flats', 'both']).optional(),
  /** Names only the seven letters; the other five spots stay empty. */
  naturalsOnly: z.boolean().optional(),
  highlight: z.array(pitchClass).optional(),
  /** Notes drawn as roots (two for relative keys, say), matched by sound. */
  roots: z.array(pitchClass).optional(),
  label,
});

/** <StepPattern> */
export const stepPatternSchema = z
  .strictObject({
    /** The scale whose steps to show, worked out by src/theory. */
    scale: scaleId.optional(),
    /** Shows the notes too, spelled from this root. */
    root: pitchClass.optional(),
    /** Plain whole and half steps, for showing steps on their own. */
    steps: z
      .array(z.enum(['W', 'H']))
      .min(1)
      .optional(),
    label,
  })
  .refine((p) => (p.scale === undefined) !== (p.steps === undefined), {
    message: 'give a scale or steps, one of the two',
  })
  .refine((p) => p.root === undefined || p.scale !== undefined, {
    message: 'root needs a scale to spell from',
    path: ['root'],
  });

/** <PianoStrip> */
export const pianoStripSchema = z.strictObject({
  /** One octave (C to B) or two. */
  octaves: z.union([z.literal(1), z.literal(2)]).optional(),
  highlight: z.array(pitchClass).optional(),
  /** How highlighted black keys are spelled (in the name screen readers hear). */
  accidentals: z.enum(['sharps', 'flats']).optional(),
  label,
});

/** <CircleOfFifths> */
export const circleOfFifthsSchema = z.strictObject({
  /** Keys to mark, matched by sound. */
  highlight: z.array(pitchClass).optional(),
  /** Adds the relative minor keys on an inner ring. */
  minor: z.boolean().optional(),
  label,
});

/** <DegreeRow> */
export const degreeRowSchema = z
  .strictObject({
    root: pitchClass,
    scale: scaleId,
    /** Degree labels to pick out ('b3', '5'); the rest lose their color. */
    highlight: z.array(z.string()).optional(),
    label,
  })
  .superRefine((p, ctx) => {
    const labels = scaleDegreeLabels(p.scale);
    for (const h of p.highlight ?? []) {
      if (!labels.includes(h)) {
        ctx.addIssue({
          code: 'custom',
          path: ['highlight'],
          message: `${scaleName(p.scale)} has no degree ${h} (it has ${labels.join(' ')})`,
        });
      }
    }
  });

/** <Tab> */
export const tabSchema = z.strictObject({
  /** Six lines of tab, high e first: `e|---0---|`. */
  text: z
    .string()
    .refine((t) => tabLines(t).length === 6, 'tab needs six lines, high e first')
    .refine(
      (t) => tabLines(t).every((l) => TAB_LINE.test(l)),
      'each line is a string name, a bar and then frets: e|---0---|',
    ),
  label,
});

/** <Callout> */
export const calloutSchema = z.strictObject({
  tone: z.enum(['tip', 'warn']),
  children: z.custom<ReactNode>(
    (v) => v !== undefined && v !== null && v !== false && v !== '',
    'a callout needs something to say',
  ),
});

/** <PlayButton> */
export const playButtonSchema = z.strictObject({
  /** Notes in scientific pitch: "E2", "G#3". */
  notes: z.array(z.string().refine((n) => toNote(n) !== null, 'not a note like E2 or G#3')).min(1),
  /** One after the other (default) or all at once. */
  mode: z.enum(['arp', 'chord']).optional(),
  label,
});

/** Every diagram's props schema, by the name lessons use. */
export const DIAGRAM_SCHEMAS = {
  Fretboard: fretboardSchema,
  NoteRing: noteRingSchema,
  StepPattern: stepPatternSchema,
  IntervalShape: intervalShapeSchema,
  IntervalTable: intervalTableSchema,
  ScaleShape: scaleShapeSchema,
  ChordBox: chordBoxSchema,
  PowerChord: powerChordSchema,
  PianoStrip: pianoStripSchema,
  CircleOfFifths: circleOfFifthsSchema,
  DegreeRow: degreeRowSchema,
  Tab: tabSchema,
  Callout: calloutSchema,
  PlayButton: playButtonSchema,
} satisfies Record<string, z.ZodType>;

/** The diagrams that count as a card's visual (content:check wants one on every card). */
export const VISUAL_COMPONENTS = [
  'Fretboard',
  'NoteRing',
  'StepPattern',
  'IntervalShape',
  'IntervalTable',
  'ScaleShape',
  'ChordBox',
  'PowerChord',
  'PianoStrip',
  'CircleOfFifths',
  'DegreeRow',
  'Tab',
] as const;
