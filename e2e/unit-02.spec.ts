import { expect, test } from '@playwright/test';
import { hiddenDots, playEndToEnd } from './unit-lesson';

// docs/PLAN.md C2: unit 2's first lesson and its checkpoint play end to end on the built app.

const UNIT = 'content/units/02-low-strings';
const SEED = 7;

const LESSONS = [
  '01-low-e.mdx',
  '02-a-string.mdx',
  '03-landmarks.mdx',
  '04-sharps-flats.mdx',
  '05-checkpoint.mdx',
];

test('every dot on a unit 2 card is in view without panning', async ({ page }) => {
  test.slow();
  const paths = LESSONS.map((name) => `${UNIT}/${name}`);
  expect(await hiddenDots(page, paths, SEED)).toEqual([]);
});

for (const name of ['01-low-e.mdx', '05-checkpoint.mdx']) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    await playEndToEnd(page, `${UNIT}/${name}`, SEED);
  });
}
