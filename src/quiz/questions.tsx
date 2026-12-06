// One component per question type (docs/PLAN.md F6.4). Types that answer the same way share a body.
import type { ComponentType } from 'react';
import type {
  ChoiceQuestion,
  QuestionType,
  SpellChordQuestion as SpellChordQ,
  SpellScaleQuestion as SpellScaleQ,
  TapQuestion,
} from '../engine';
import { ChoiceBody, OrderBody, PickBody, TapBody, type BodyProps } from './bodies';

type Choice = BodyProps<ChoiceQuestion> & { labelledBy: string };

/** "Tap every C on strings 5 and 6." */
export const FindNoteQuestion = (p: BodyProps<TapQuestion>) => <TapBody {...p} />;
/** A dot on the neck: pick its name. */
export const NameNoteQuestion = (p: Choice) => <ChoiceBody {...p} />;
/** Root shown: tap the interval above it. */
export const BuildIntervalQuestion = (p: BodyProps<TapQuestion>) => <TapBody {...p} />;
/** Two dots: name the interval. */
export const NameIntervalQuestion = (p: Choice) => <ChoiceBody {...p} />;
/** A scale shape with gaps: tap the missing notes. */
export const CompleteScaleQuestion = (p: BodyProps<TapQuestion>) => <TapBody {...p} />;
/** Put the notes of a scale in order. */
export const SpellScaleQuestion = (p: BodyProps<SpellScaleQ>) => <OrderBody {...p} />;
/** Pick the notes of a chord. */
export const SpellChordQuestion = (p: BodyProps<SpellChordQ>) => <PickBody {...p} />;
/** Chords in a key, key signatures, relative keys, the key of some notes. */
export const KeyQuestionView = (p: Choice) => <ChoiceBody {...p} />;
/** Tap the root to place a power chord or octave shape. */
export const PlaceShapeQuestion = (p: BodyProps<TapQuestion>) => <TapBody {...p} />;
/** Concept checks, authored or generated. */
export const MultipleChoiceQuestion = (p: Choice) => <ChoiceBody {...p} />;

type Family<T extends QuestionType> = T extends TapQuestion['type']
  ? BodyProps<TapQuestion>
  : T extends ChoiceQuestion['type']
    ? Choice
    : T extends 'spellScale'
      ? BodyProps<SpellScaleQ>
      : BodyProps<SpellChordQ>;

export const QUESTION_COMPONENTS: { [T in QuestionType]: ComponentType<Family<T>> } = {
  findNote: FindNoteQuestion,
  nameNote: NameNoteQuestion,
  buildInterval: BuildIntervalQuestion,
  nameInterval: NameIntervalQuestion,
  completeScale: CompleteScaleQuestion,
  spellScale: SpellScaleQuestion,
  spellChord: SpellChordQuestion,
  keyQuestion: KeyQuestionView,
  placeShape: PlaceShapeQuestion,
  multipleChoice: MultipleChoiceQuestion,
};
