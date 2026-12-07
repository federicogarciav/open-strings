import { expect, it } from 'vitest';
import { formatDuration } from './LessonResults';

// docs/PLAN.md F7.3: the results show the lesson's time as minutes and seconds.
it.each([
  [0, '0:00'],
  [59_499, '0:59'],
  [59_500, '1:00'],
  [75_000, '1:15'],
  [600_000, '10:00'],
  [3_600_000, '60:00'],
  [-500, '0:00'],
])('%i ms reads %s', (ms, text) => {
  expect(formatDuration(ms)).toBe(text);
});
