// alphabetStep and enharmonic: the musical alphabet and note names (unit 1).
import { z } from 'zod';
import {
  FLAT_NAMES,
  LETTERS,
  SHARP_NAMES,
  chroma,
  midi,
  noteWithPc,
  spellChroma,
  stepLetter,
  type Letter,
  type PitchClass,
} from '../../theory';
import { int, pick, type Rng } from '../rng';
import {
  NATURAL_NAMES,
  accidentalsSchema,
  arp,
  countRangeSchema,
  direction,
  noteNames,
  withDistractors,
  type Generator,
} from './common';
import type { ChoiceQuestion, Difficulty } from './types';

const alphabetParams = z.strictObject({
  /** 'letters': A to G and round again. 'halfSteps': the 12 notes, a half or whole step away. */
  mode: z.enum(['letters', 'halfSteps']),
  /** How far to step: letters, or half steps. */
  steps: countRangeSchema(1, 6),
  direction: z.enum(['up', 'down', 'both']),
  /** halfSteps: start from a natural note only. */
  naturalsOnly: z.boolean(),
  accidentals: accidentalsSchema,
});
type AlphabetParams = z.infer<typeof alphabetParams>;

function alphabetLadder(d: Difficulty): Partial<AlphabetParams> {
  const base = { accidentals: 'auto' as const, naturalsOnly: true };
  switch (d) {
    case 1:
      return { ...base, mode: 'letters', steps: [1, 1], direction: 'up' };
    case 2:
      return { ...base, mode: 'letters', steps: [1, 2], direction: 'both' };
    case 3:
      return { ...base, mode: 'halfSteps', steps: [1, 1], direction: 'up' };
    case 4:
      return { ...base, mode: 'halfSteps', steps: [1, 2], direction: 'both', naturalsOnly: false };
    case 5:
      return { ...base, mode: 'halfSteps', steps: [1, 3], direction: 'both', naturalsOnly: false };
  }
}

const HALF_STEP_WORDS: Record<number, string> = { 1: 'a half step', 2: 'a whole step' };

function letterQuestion(p: AlphabetParams, rng: Rng, difficulty: Difficulty): ChoiceQuestion {
  const start = pick(rng, LETTERS);
  const n = int(rng, ...p.steps);
  const dir = direction(rng, p.direction);
  const right = stepLetter(start, dir === 'up' ? n : -n);
  const word = dir === 'up' ? 'after' : 'before';
  const prompt =
    n === 1 ? `What letter comes ${word} ${start}?` : `What letter is ${n} ${word} ${start}?`;
  const { options, answer } = withDistractors<Letter>(rng, right, LETTERS);
  return {
    id: `alphabetStep:${start}${dir === 'up' ? '+' : '-'}${n}:${options.join('|')}`,
    type: 'multipleChoice',
    prompt,
    payload: { options },
    answer,
    difficulty,
  };
}

function halfStepQuestion(p: AlphabetParams, rng: Rng, difficulty: Difficulty): ChoiceQuestion {
  const names = noteNames(p.accidentals);
  const start = pick(rng, p.naturalsOnly ? NATURAL_NAMES : names);
  const n = int(rng, ...p.steps);
  const dir = direction(rng, p.direction);
  const semitones = dir === 'up' ? n : -n;
  // Keep the start's accidental: a whole step above C# is D# (the next letter), not Eb.
  const accidentals = start.includes('#')
    ? 'sharps'
    : start.includes('b')
      ? 'flats'
      : p.accidentals;
  const right = spellChroma(chroma(start) + semitones, { accidentals });
  const amount = HALF_STEP_WORDS[n] ?? `${n} half steps`;
  // The start note can't be an option: "a half step above E" is never E.
  const pool = names.filter((pc) => chroma(pc) !== chroma(start));
  const { options, answer } = withDistractors<PitchClass>(rng, right, pool, chroma);
  const from = midi({ pc: start, octave: 4 });
  return {
    id: `alphabetStep:${start}${dir === 'up' ? '+' : '-'}${n}h:${options.join('|')}`,
    type: 'multipleChoice',
    prompt: `What note is ${amount} ${dir === 'up' ? 'above' : 'below'} ${start}?`,
    payload: { options },
    answer,
    difficulty,
    sound: arp([noteWithPc(from, start), noteWithPc(from + semitones, right)]),
  };
}

export const alphabetStep: Generator<AlphabetParams> = {
  id: 'alphabetStep',
  produces: 'multipleChoice',
  schema: alphabetParams,
  defaults: alphabetLadder,
  generate: (p, _t, rng, difficulty) =>
    p.mode === 'letters'
      ? letterQuestion(p, rng, difficulty)
      : halfStepQuestion(p, rng, difficulty),
};

const enharmonicParams = z.strictObject({
  /** Ask from sharp names, flat names or both. */
  from: z.enum(['sharps', 'flats', 'both']),
  /** Also ask about E#, B#, Fb and Cb. */
  whiteKeys: z.boolean(),
});
type EnharmonicParams = z.infer<typeof enharmonicParams>;

function enharmonicLadder(d: Difficulty): Partial<EnharmonicParams> {
  if (d === 1) return { from: 'sharps', whiteKeys: false };
  if (d === 2) return { from: 'flats', whiteKeys: false };
  if (d === 3) return { from: 'both', whiteKeys: false };
  return { from: 'both', whiteKeys: true };
}

const BLACK_SHARPS: PitchClass[] = ['C#', 'D#', 'F#', 'G#', 'A#'];
const BLACK_FLATS: PitchClass[] = ['Db', 'Eb', 'Gb', 'Ab', 'Bb'];

/** The everyday other name: C# <-> Db, and E# -> F, Cb -> B. */
function otherName(pc: PitchClass): PitchClass {
  const c = chroma(pc);
  const sharp = SHARP_NAMES[c] as PitchClass;
  const flat = FLAT_NAMES[c] as PitchClass;
  if (sharp === flat) return sharp; // a white key: E#, B#, Fb and Cb become their natural
  return pc === sharp ? flat : sharp;
}

export const enharmonic: Generator<EnharmonicParams> = {
  id: 'enharmonic',
  produces: 'multipleChoice',
  schema: enharmonicParams,
  defaults: enharmonicLadder,
  generate(p, _t, rng, difficulty) {
    const sharps = [...BLACK_SHARPS, ...(p.whiteKeys ? (['E#', 'B#'] as PitchClass[]) : [])];
    const flats = [...BLACK_FLATS, ...(p.whiteKeys ? (['Fb', 'Cb'] as PitchClass[]) : [])];
    const pool = p.from === 'sharps' ? sharps : p.from === 'flats' ? flats : [...sharps, ...flats];
    const pc = pick(rng, pool);
    const right = otherName(pc);
    const names = right.includes('b') ? FLAT_NAMES : SHARP_NAMES;
    const { options, answer } = withDistractors<PitchClass>(rng, right, names, chroma);
    return {
      id: `enharmonic:${pc}:${options.join('|')}`,
      type: 'multipleChoice',
      prompt: `Which name is the same note as ${pc}?`,
      payload: { options },
      answer,
      difficulty,
      sound: arp([noteWithPc(midi({ pc: right, octave: 4 }), right)]),
    };
  },
};
