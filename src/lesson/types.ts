import type { ComponentType } from 'react';
import type { QuizSpec } from '../engine';
import type { SrsItem } from '../storage';
import type { TuningId } from '../theory';

/** One lesson card: a title and its body (a visual and a sentence or two, section 8). */
export type LessonCard = { title: string; Body: ComponentType };

/** A lesson's data without its cards: everything but the React parts (section 4). */
export type LessonData = {
  id: string;
  unitId: string;
  order: number;
  title: string;
  goals: string[];
  xp: number;
  quiz: QuizSpec[];
  /** The SRS item kinds the lesson creates for the facts it asks about (section 5). */
  srsTags: SrsItem['kind'][];
  /** Asks the lesson in this tuning whatever the settings say (frontmatter `tuning`, F8.1). */
  tuning?: TuningId;
};

export type Lesson = LessonData & { cards: LessonCard[] };
