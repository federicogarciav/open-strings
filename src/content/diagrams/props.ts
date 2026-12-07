// Prop schemas shared by the lesson diagrams. Every prop is checked, since MDX gives no types.
import { z } from 'zod';
import {
  CHORD_QUALITIES,
  INTERVAL_NAMES,
  SCALE_IDS,
  isPitchClass,
  type ChordQuality,
  type IntervalName,
  type PitchClass,
  type ScaleId,
} from '../../theory';

export const pitchClass = z.custom<PitchClass>(
  (v) => typeof v === 'string' && isPitchClass(v),
  'not a note name (C, F#, Bb...)',
);
export const scaleId = z.enum(SCALE_IDS as [ScaleId, ...ScaleId[]]);
export const chordQuality = z.enum(CHORD_QUALITIES as [ChordQuality, ...ChordQuality[]]);
export const intervalName = z.enum(INTERVAL_NAMES as unknown as [IntervalName, ...IntervalName[]]);

/** Guitar strings, 1 = high e. */
export const stringNumber = z.number().int().min(1).max(6);
export const fretNumber = z.number().int().min(0).max(24);
export const fretRange = z
  .tuple([fretNumber, fretNumber])
  .refine(([from, to]) => from <= to, 'frets go from low to high');

/** Text the diagram reads out to screen readers in place of the picture. */
export const label = z.string().trim().min(1).optional();
