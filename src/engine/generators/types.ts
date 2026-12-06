// The runtime question model (docs/PLAN.md section 4). A generator turns params, a tuning, a seeded
// rng and a difficulty into one Question; the UI in src/quiz draws it and checks the answer.
import type { FretPos, FretRange, PitchClass, TuningId } from '../../theory';

export type QuestionType =
  | 'findNote' // "Tap every C on strings 5-6, frets 0-12"
  | 'nameNote' // fretboard shows a dot, pick the name
  | 'buildInterval' // root shown, tap the major 3rd
  | 'nameInterval' // two dots shown, name the interval
  | 'completeScale' // shape with gaps, tap missing notes
  | 'spellScale' // order note chips: D major
  | 'spellChord' // pick the notes of A minor
  | 'keyQuestion' // "IV in G?", "which key has 2 sharps?"
  | 'placeShape' // tap the root to place a power chord / octave shape
  | 'multipleChoice'; // concept checks: authored, or generated (alphabet, enharmonics, degrees)

export const QUESTION_TYPES: readonly QuestionType[] = [
  'findNote',
  'nameNote',
  'buildInterval',
  'nameInterval',
  'completeScale',
  'spellScale',
  'spellChord',
  'keyQuestion',
  'placeShape',
  'multipleChoice',
];

export type Difficulty = 1 | 2 | 3 | 4 | 5;
export const DIFFICULTIES: readonly Difficulty[] = [1, 2, 3, 4, 5];

/** A marker the question draws. degree picks the color ('1' = root); name is the spelled note. */
export type BoardMarker = FretPos & { degree?: string; name?: PitchClass };

/** What a fretboard question shows. */
export type Board = {
  tuning: TuningId;
  fretRange: FretRange;
  /** The strings the question is about, high to low (1 = high e). */
  strings: number[];
  /** Markers drawn before answering. */
  shown: BoardMarker[];
  /** What the markers show inside: the generator decides, so a label never gives the answer away. */
  labels: 'names' | 'degrees' | 'none';
};

/** Notes to play when the answer is right, in scientific pitch ("E2"), worked out by src/theory. */
export type Sound = { notes: string[]; mode: 'chord' | 'arp' };

type Base<T extends QuestionType> = {
  /** Stable for the same question: generator, content and seed decide it. */
  id: string;
  type: T;
  prompt: string;
  /** The SRS fact this question practises (section 4 ids: "note:standard:s6f5", "interval:M3"). */
  srsItemId?: string;
  difficulty: Difficulty;
  sound?: Sound;
  /** Practice level 5 answers against a clock (section 9 drill table). */
  timeLimitMs?: number;
};

export type TapPayload = {
  board: Board;
  /** 'all': tap every answer position, and nothing else. 'any': tap one of them. */
  mode: 'all' | 'any';
  /** One marker per answer position, same order, labelled for showing the correct answer. */
  reveal: BoardMarker[];
  /** placeShape: the whole shape for each answer position, same order. */
  shapes?: BoardMarker[][];
};

export type ChoicePayload = {
  options: string[];
  board?: Board;
  /** Notes shown as chips with the prompt (keyFromNotes). */
  notes?: PitchClass[];
};

export type ChipsPayload = { chips: PitchClass[] };

export type TapQuestion = Base<'findNote' | 'buildInterval' | 'completeScale' | 'placeShape'> & {
  payload: TapPayload;
  answer: FretPos[];
};

/** answer is the index of the right option. */
export type ChoiceQuestion = Base<
  'nameNote' | 'nameInterval' | 'keyQuestion' | 'multipleChoice'
> & {
  payload: ChoicePayload;
  answer: number;
};

/** The notes in order: spelling counts (A# is not Bb in F major). */
export type SpellScaleQuestion = Base<'spellScale'> & {
  payload: ChipsPayload;
  answer: PitchClass[];
};

/** The chord tones in any order, spelled. */
export type SpellChordQuestion = Base<'spellChord'> & {
  payload: ChipsPayload;
  answer: PitchClass[];
};

export type Question = TapQuestion | ChoiceQuestion | SpellScaleQuestion | SpellChordQuestion;

export const TAP_TYPES: readonly TapQuestion['type'][] = [
  'findNote',
  'buildInterval',
  'completeScale',
  'placeShape',
];
export const CHOICE_TYPES: readonly ChoiceQuestion['type'][] = [
  'nameNote',
  'nameInterval',
  'keyQuestion',
  'multipleChoice',
];

export const isTapQuestion = (q: Question): q is TapQuestion =>
  (TAP_TYPES as readonly string[]).includes(q.type);
export const isChoiceQuestion = (q: Question): q is ChoiceQuestion =>
  (CHOICE_TYPES as readonly string[]).includes(q.type);

export type GeneratorId =
  | 'findNote'
  | 'nameNote'
  | 'alphabetStep'
  | 'enharmonic'
  | 'findOctave'
  | 'buildInterval'
  | 'nameInterval'
  | 'completeScale'
  | 'spellScale'
  | 'scaleDegree'
  | 'spellChord'
  | 'keyQuestion'
  | 'keyFromNotes'
  | 'placeShape'
  | 'multipleChoice';
