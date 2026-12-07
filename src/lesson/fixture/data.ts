import type { LessonData } from '../types';

// The fixture lesson the player is built and tested with (docs/PLAN.md F7.2). F8.1 moves it to
// MDX. Kept apart from its cards so the e2e tests can read the quiz without React.

export const FIXTURE_LESSON_ID = 'fixture-low-e';

export const FIXTURE_LESSON: LessonData = {
  id: FIXTURE_LESSON_ID,
  unitId: 'fixture',
  order: 1,
  title: 'Notes on the low string',
  goals: ['Name the natural notes on the low string', 'Know where there is no sharp'],
  xp: 10,
  srsTags: ['note'],
  quiz: [
    {
      type: 'generated',
      generator: 'nameNote',
      params: { strings: [6], frets: [0, 5], naturalsOnly: true },
      count: 2,
    },
    {
      type: 'generated',
      generator: 'findNote',
      params: { strings: [6], frets: [0, 5], naturalsOnly: true },
      count: 1,
    },
    {
      type: 'static',
      question: {
        kind: 'multipleChoice',
        prompt: 'How many letters are in the musical alphabet?',
        options: ['7', '12', '5'],
        answer: 0,
      },
    },
    {
      type: 'generated',
      generator: 'alphabetStep',
      params: { mode: 'letters', steps: [1, 1], direction: 'up' },
      count: 1,
    },
  ],
};
