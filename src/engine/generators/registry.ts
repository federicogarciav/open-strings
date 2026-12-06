// Every question generator by id (docs/PLAN.md section 8). Lessons name a generator and its params;
// practice drills pick a difficulty and let the defaults fill the rest.
import type { Tuning } from '../../theory';
import type { Rng } from '../rng';
import { alphabetStep, enharmonic } from './alphabet';
import { keyFromNotes, keyQuestion, spellChord } from './chordsKeys';
import type { Generator } from './common';
import { buildInterval, nameInterval } from './intervals';
import { findNote, findOctave, nameNote } from './notes';
import { completeScale, scaleDegree, spellScale } from './scales';
import { multipleChoice, placeShape } from './shapes';
import type { Difficulty, GeneratorId, Question } from './types';

/**
 * The registry. Each entry keeps its own params type; this map only needs what every generator
 * shares, and resolveParams checks the params against the entry's own schema before generating.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- params differ per generator; the schema parse below is what types them
export const GENERATORS: Record<GeneratorId, Generator<any>> = {
  findNote,
  nameNote,
  alphabetStep,
  enharmonic,
  findOctave,
  buildInterval,
  nameInterval,
  completeScale,
  spellScale,
  scaleDegree,
  spellChord,
  keyQuestion,
  keyFromNotes,
  placeShape,
  multipleChoice,
} as Record<GeneratorId, Generator<unknown>>;

export const GENERATOR_IDS = Object.keys(GENERATORS) as readonly GeneratorId[];

function generatorFor(id: GeneratorId): Generator<unknown> {
  const g = (GENERATORS as Partial<Record<string, Generator<unknown>>>)[id];
  if (!g) throw new Error(`Unknown generator ${JSON.stringify(id)}`);
  return g;
}

/** The difficulty's defaults with the given params on top, checked. Throws on bad params. */
export function resolveParams(
  id: GeneratorId,
  params: Record<string, unknown>,
  difficulty: Difficulty,
) {
  const g = generatorFor(id);
  return g.schema.parse({ ...g.defaults(difficulty), ...params });
}

/** One question: `(params, tuning, rng, difficulty) => Question` for the named generator. */
export function generateQuestion(
  id: GeneratorId,
  params: Record<string, unknown>,
  tuning: Tuning,
  rng: Rng,
  difficulty: Difficulty,
): Question {
  return generatorFor(id).generate(resolveParams(id, params, difficulty), tuning, rng, difficulty);
}
