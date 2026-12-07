// A seeded attempt log and progress for the Profile stats (docs/PLAN.md F10.3). The unit test, the
// Profile screen test and the a11y scan all use it, and check the numbers worked out by hand below.
import type { Attempt, Progress, QuestionType } from '../../storage';
import { defaultProgress } from '../../storage';

/** 6 pm local on Dec 7, 2026: the 30 days shown run from Nov 8 to Dec 7. */
export const FIXTURE_NOW = new Date(2026, 11, 7, 18, 0);

export const fixtureProgress: Progress = {
  ...defaultProgress(),
  completedLessons: {
    'u1-l1-seven-letters': { firstAt: '2026-12-01T15:00:00.000Z', bestAccuracy: 1, timesDone: 2 },
    'u1-l2-half-steps': { firstAt: '2026-12-06T15:00:00.000Z', bestAccuracy: 0.8, timesDone: 1 },
    'u1-l3-sharps-flats': { firstAt: '2026-12-07T15:00:00.000Z', bestAccuracy: 0.75, timesDone: 1 },
  },
  xp: {
    total: 102,
    // Nov 7 is one day too old for the 30-day bars.
    byDay: {
      '2026-11-07': 40,
      '2026-11-08': 5,
      '2026-12-01': 20,
      '2026-12-06': 25,
      '2026-12-07': 12,
    },
  },
  streak: { current: 4, longest: 9, lastActiveDay: '2026-12-07', freezes: 1 },
  dailyGoalXp: 20,
  updatedAt: '2026-12-07T23:00:00.000Z',
};

/** [type, correct, source] for each answer, oldest first. */
const LOG: [QuestionType, boolean, Attempt['source']][] = [
  ['nameNote', true, 'lesson'],
  ['nameNote', false, 'lesson'],
  ['nameNote', true, 'lesson'],
  ['findNote', true, 'lesson'],
  ['nameNote', false, 'lesson'],
  ['nameNote', true, 'refill'],
  ['findNote', false, 'lesson'],
  ['multipleChoice', true, 'lesson'],
  ['multipleChoice', true, 'lesson'],
  ['nameNote', true, 'lesson'],
  ['findNote', true, 'lesson'],
  ['multipleChoice', true, 'lesson'],
  ['nameInterval', false, 'practice'],
  ['multipleChoice', true, 'lesson'],
  ['findNote', true, 'lesson'],
  ['nameInterval', false, 'practice'],
  ['multipleChoice', true, 'lesson'],
];

export const fixtureAttempts: Attempt[] = LOG.map(([questionType, correct, source], i) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
  at: new Date(Date.UTC(2026, 11, 1 + Math.floor(i / 3), 15, i)).toISOString(),
  questionType,
  correct,
  ms: 2000 + i * 100,
  source,
}));

/** Worked out by hand from the log and progress above. */
export const FIXTURE_EXPECTED = {
  streak: 4,
  longest: 9,
  lessonsDone: 3,
  /** Nov 8 + Dec 1 + Dec 6 + Dec 7. */
  xpLast30Days: 62,
  accuracy: [
    { type: 'findNote', correct: 3, total: 4, percent: 75 },
    { type: 'nameNote', correct: 4, total: 6, percent: 67 },
    { type: 'nameInterval', correct: 0, total: 2, percent: 0 },
    { type: 'multipleChoice', correct: 5, total: 5, percent: 100 },
  ],
} as const;
