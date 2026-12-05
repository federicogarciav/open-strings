import { Interval as TonalInterval, Note as TonalNote } from 'tonal';
import { formatNote, isPitchClass, mod12, parseNote } from './notes';
import type { Interval, IntervalQuality, Note, PitchClass } from './types';

/** The named intervals m2 to P8, with the tritone spelled both ways (A4 and d5). */
export const INTERVAL_NAMES = [
  'm2',
  'M2',
  'm3',
  'M3',
  'P4',
  'A4',
  'd5',
  'P5',
  'm6',
  'M6',
  'm7',
  'M7',
  'P8',
] as const;
export type IntervalName = (typeof INTERVAL_NAMES)[number];

const NAME_PATTERN = /^(dd|d|m|M|P|A|AA)([1-9]\d*)$/;
// Semitones of the major/perfect interval for each simple number 1..7.
const BASE_SEMITONES = [0, 2, 4, 5, 7, 9, 11] as const;
const PERFECT_OFFSET: Partial<Record<IntervalQuality, number>> = {
  dd: -2,
  d: -1,
  P: 0,
  A: 1,
  AA: 2,
};
const MAJOR_OFFSET: Partial<Record<IntervalQuality, number>> = {
  dd: -3,
  d: -2,
  m: -1,
  M: 0,
  A: 1,
  AA: 2,
};
const INVERTED_QUALITY: Record<IntervalQuality, IntervalQuality> = {
  dd: 'AA',
  d: 'A',
  m: 'M',
  M: 'm',
  P: 'P',
  A: 'd',
  AA: 'dd',
};

/** 1..7: the interval number reduced into one octave (9 -> 2, 8 -> 1). */
const simpleNumber = (number: number): number => ((number - 1) % 7) + 1;
const isPerfectable = (number: number): boolean => [1, 4, 5].includes(simpleNumber(number));

/** Parses an interval name such as "M3", "d5", "P8" or "M9". */
export function interval(name: string): Interval {
  const match = NAME_PATTERN.exec(name);
  if (!match) throw new Error(`Not an interval: ${JSON.stringify(name)}`);
  const quality = match[1] as IntervalQuality;
  const number = Number(match[2]);
  const offset = (isPerfectable(number) ? PERFECT_OFFSET : MAJOR_OFFSET)[quality];
  if (offset === undefined) throw new Error(`Not an interval: ${JSON.stringify(name)}`);
  const octaves = Math.floor((number - 1) / 7);
  const semitones = (BASE_SEMITONES[simpleNumber(number) - 1] as number) + offset + 12 * octaves;
  return { name, number, quality, semitones };
}

const toInterval = (iv: Interval | string): Interval =>
  typeof iv === 'string' ? interval(iv) : iv;

/** tonal writes "3M"; we write "M3". */
const fromTonal = (tonalName: string): Interval => {
  const parsed = TonalInterval.get(tonalName);
  if (parsed.dir < 0)
    throw new Error('intervalBetween only measures upward: the pair is descending');
  return interval(`${parsed.q}${parsed.num}`);
};

/**
 * The interval from a up to b, spelled by letter (C to Fb is d4, not M3). Two pitch classes give
 * the ascending simple interval (E to C is m6); two notes give the real distance (C4 to D5 is M9).
 */
export function intervalBetween(a: PitchClass, b: PitchClass): Interval;
export function intervalBetween(a: Note, b: Note): Interval;
export function intervalBetween(a: PitchClass | Note, b: PitchClass | Note): Interval {
  if (typeof a === 'string' && typeof b === 'string') {
    const iv = fromTonal(TonalInterval.distance(a, b));
    // Same letter with the second one lower (C# to C): tonal says d1; going up it is d8.
    return iv.semitones < 0 ? interval(`${iv.quality}8`) : iv;
  }
  if (typeof a === 'object' && typeof b === 'object') {
    return fromTonal(TonalInterval.distance(formatNote(a), formatNote(b)));
  }
  throw new Error(
    'intervalBetween needs two values of the same kind (two notes or two pitch classes)',
  );
}

/** Moves a note or pitch class up by an interval, keeping the letter spelling. */
export function transposeBy(note: PitchClass, iv: Interval | string): PitchClass;
export function transposeBy(note: Note, iv: Interval | string): Note;
export function transposeBy(note: PitchClass | Note, iv: Interval | string): PitchClass | Note {
  const { number, quality } = toInterval(iv);
  const source = typeof note === 'string' ? note : formatNote(note);
  const result = TonalNote.transpose(source, `${number}${quality}`);
  if (typeof note === 'string') {
    if (!isPitchClass(result)) throw new Error(`Cannot spell ${source} + ${quality}${number}`);
    return result;
  }
  try {
    return parseNote(result);
  } catch {
    throw new Error(`Cannot spell ${source} + ${quality}${number}`);
  }
}

/** Turns a simple interval upside down: M3 <-> m6, A4 <-> d5, P1 <-> P8. */
export function invert(iv: Interval | string): Interval {
  const { number, quality } = toInterval(iv);
  if (number > 8) throw new Error('Only simple intervals (up to an octave) can be inverted');
  return interval(`${INVERTED_QUALITY[quality]}${9 - number}`);
}

/** Six semitones, however it is spelled (A4, d5, or an octave plus one). */
export const isTritone = (iv: Interval): boolean => mod12(iv.semitones) === 6;
