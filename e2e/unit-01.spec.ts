import { expect, test } from '@playwright/test';
import { hiddenDots, playEndToEnd } from './unit-lesson';

// docs/PLAN.md C1: unit 1's first lesson and its checkpoint play end to end on the built app.

const UNIT = 'content/units/01-alphabet';
const SEED = 7;

const LESSONS = [
  '01-seven-letters.mdx',
  '02-half-steps.mdx',
  '03-sharps-flats.mdx',
  '04-open-strings.mdx',
  '05-one-fret.mdx',
  '06-checkpoint.mdx',
];

test('every dot on a unit 1 card is in view without panning', async ({ page }) => {
  test.slow();
  const paths = LESSONS.map((name) => `${UNIT}/${name}`);
  expect(await hiddenDots(page, paths, SEED)).toEqual([]);
});

for (const name of ['01-seven-letters.mdx', '06-checkpoint.mdx']) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    await playEndToEnd(page, `${UNIT}/${name}`, SEED);
  });
}
