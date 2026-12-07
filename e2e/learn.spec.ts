import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readLessonFile } from './lesson-file';
import { LessonMirror, answer, throughCards } from './lesson-play';

// docs/PLAN.md F9.2: the Learn path on the built app. Finishing lesson 1.1 unlocks lesson 1.2.

const UNIT = 'content/units/01-alphabet';
const SEED = 7;

function lessonFile(name: string) {
  const path = `${UNIT}/${name}`;
  const cards = [...readFileSync(path, 'utf8').matchAll(/<Card title="([^"]+)">/g)].length;
  return { meta: readLessonFile(path), cards };
}

const FIRST = lessonFile('01-seven-letters.mdx');
const SECOND = lessonFile('02-half-steps.mdx');

const node = (page: Page, number: string) =>
  page.getByRole('button', { name: new RegExp(`^${number.replace('.', '\\.')}\\b`) });

async function openLearn(page: Page) {
  await page.goto('./#/learn');
  await expect(page.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
}

test('a new user starts at 1.1; Start opens it and a locked lesson says why', async ({ page }) => {
  await openLearn(page);
  await expect(node(page, '1.1')).toHaveAttribute('data-state', 'current');
  await expect(node(page, '1.2')).toHaveAttribute('data-state', 'locked');

  await node(page, '1.2').click();
  await expect(page.getByRole('status')).toHaveText(/Next up: 1\.1 Seven letters\./);
  await expect(page).toHaveURL(/#\/learn$/);

  await page.getByRole('button', { name: /^Start/ }).click();
  await expect(page).toHaveURL(new RegExp(`#/lesson/${FIRST.meta.id}$`));
});

test('finish lesson 1.1, lesson 1.2 unlocks', async ({ page }) => {
  // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openLearn(page);
  await expect(node(page, '1.2')).toHaveAttribute('data-state', 'locked');

  // The seed pins the questions so the mirror knows the answers; Start would pick a fresh seed.
  const m = new LessonMirror(FIRST.meta.quiz, { seed: SEED, cardCount: FIRST.cards });
  await page.goto(`./#/lesson/${FIRST.meta.id}?seed=${SEED}`);
  await throughCards(page, m, FIRST.cards);
  while (m.s.phase === 'quiz') await answer(page, m, true);
  await expect(page.getByRole('heading', { level: 2, name: 'Lesson complete' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page).toHaveURL(/#\/learn$/);
  await expect(node(page, '1.1')).toHaveAttribute('data-state', 'completed');
  await expect(node(page, '1.2')).toHaveAttribute('data-state', 'current');
  await expect(node(page, '1.3')).toHaveAttribute('data-state', 'locked');
  await expect(
    page.getByRole('region', { name: 'Unit 1: The musical alphabet' }).getByText('1 of 6 done'),
  ).toBeVisible();
  // F10.2: the lesson's XP (with the no-mistake bonus) fills the daily goal ring.
  const earned = FIRST.meta.xp + 5;
  await expect(page.getByRole('progressbar', { name: 'Daily goal' })).toHaveAttribute(
    'aria-valuetext',
    new RegExp(`^${earned} of 20 XP today`),
  );

  // Still unlocked after a reload, and Start now opens 1.2.
  await page.reload();
  await expect(node(page, '1.2')).toHaveAttribute('data-state', 'current');
  await page.getByRole('button', { name: /^Start/ }).click();
  await expect(page).toHaveURL(new RegExp(`#/lesson/${SECOND.meta.id}$`));
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  expect(errors).toEqual([]);
});
