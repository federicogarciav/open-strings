import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { fixtureAttempts, fixtureProgress } from '../src/features/profile/stats.fixture';
import { UNIT_1_TO_5, seedAttempts, seedCompleted, seedProgress } from './progress';
import { TYPE_URLS, startingWith } from './quiz-cases';

// Scans the settled page. Toasts and sheets fade in, and axe reads half-transparent text as low
// contrast, so wait until no animation is running.
async function axeViolations(page: Page) {
  await page.waitForFunction(() => {
    const { document: doc } = globalThis as unknown as { document: { getAnimations(): unknown[] } };
    return doc.getAnimations().length === 0;
  });
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  return results.violations;
}

test('home has no axe violations', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  expect(await axeViolations(page)).toEqual([]);
});

// F9.2: the Learn path, for a new user and part way through unit 1 with the locked message up.
test('learn tab has no axe violations', async ({ page }) => {
  await page.goto('./#/learn');
  await expect(page.getByRole('button', { name: /^Start/ })).toBeVisible();

  expect(await axeViolations(page)).toEqual([]);
});

test('learn tab mid-unit with the locked message has no axe violations', async ({ page }) => {
  await seedCompleted(page, ['u1-l1-seven-letters', 'u1-l2-half-steps']);
  await page.goto('./#/learn');
  // The seed took: this is the mid-unit path, not a new user's.
  await expect(page.getByRole('button', { name: /^1\.2\b/ })).toHaveAttribute(
    'data-state',
    'completed',
  );
  await expect(page.getByRole('button', { name: /^1\.3\b/ })).toHaveAttribute(
    'data-state',
    'current',
  );
  await page.getByRole('button', { name: /^1\.5\b/ }).click();
  await expect(page.getByRole('status')).toBeVisible();

  expect(await axeViolations(page)).toEqual([]);
});

test('UI showcase has no axe violations', async ({ page }) => {
  await page.goto('./#/dev/ui');
  await expect(page.getByRole('heading', { level: 1, name: 'UI showcase' })).toBeVisible();

  expect(await axeViolations(page)).toEqual([]);
});

test('UI showcase with the sheet open has no axe violations', async ({ page }) => {
  await page.goto('./#/dev/ui');
  await page.getByRole('button', { name: 'Open sheet' }).click();
  await expect(page.getByRole('dialog', { name: 'Tuning' })).toBeVisible();

  expect(await axeViolations(page)).toEqual([]);
});

test('fretboard playground has no axe violations', async ({ page }) => {
  await page.goto('./#/dev/fretboard?range=0-12&markers=pent&labels=degrees');
  await expect(page.getByRole('heading', { level: 1, name: 'Fretboard playground' })).toBeVisible();

  expect(await axeViolations(page)).toEqual([]);
});

test('diagram gallery has no axe violations', async ({ page }) => {
  await page.goto('./#/dev/diagrams');
  await expect(page.getByRole('heading', { level: 1, name: 'Diagram gallery' })).toBeVisible();

  expect(await axeViolations(page)).toEqual([]);
});

for (const tab of ['practice', 'jam', 'profile']) {
  test(`${tab} tab has no axe violations`, async ({ page }) => {
    await page.goto(`./#/${tab}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    expect(await axeViolations(page)).toEqual([]);
  });
}

// F13: Jam in landscape with a chord picked, then with the controls sheet open.
test('jam screen with a chord and the controls sheet has no axe violations', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('./#/jam');
  await page.getByRole('button', { name: 'Em', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Em', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await axeViolations(page)).toEqual([]);

  await page.getByRole('button', { name: 'Controls' }).click();
  await expect(page.getByRole('dialog', { name: 'Jam controls' })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});

// F11.2: the Practice tab with a level open, its level sheet, a practice question and the results.
test('practice tab with open levels and the level sheet has no axe violations', async ({
  page,
}) => {
  await seedCompleted(page, UNIT_1_TO_5);
  await page.goto('./#/practice');
  await expect(page.getByRole('button', { name: /^Find the note/ })).toContainText('1 of 5');
  expect(await axeViolations(page)).toEqual([]);

  await page.getByRole('button', { name: /^Find the note/ }).click();
  await expect(page.getByRole('dialog', { name: 'Find the note' })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});

test('practice run and its results have no axe violations', async ({ page }) => {
  await seedCompleted(page, UNIT_1_TO_5);
  await page.goto('./#/practice/nameNote/1?length=endless&seed=3');
  await expect(page.getByRole('button', { name: 'End practice' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  await page.getByRole('button', { name: 'End practice' }).click();
  await expect(page.getByRole('region', { name: 'Practice done' })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});

// F10.3: the Profile stats with the seeded fixture: tiles, the 30 XP bars and accuracy rows.
test('profile screen with stats has no axe violations', async ({ page }) => {
  await seedProgress(page, fixtureProgress);
  await seedAttempts(page, fixtureAttempts);
  await page.goto('./#/profile');
  const stats = page.getByRole('region', { name: 'Stats' });
  await expect(stats.getByTestId('stat-lessons')).toHaveText('3');
  await expect(stats.getByRole('list', { name: 'Accuracy by question type' })).toBeVisible();

  expect(await axeViolations(page)).toEqual([]);
});

test('settings screen has no axe violations', async ({ page }) => {
  await page.goto('./#/profile');
  await expect(page.getByRole('region', { name: 'Settings' })).toBeVisible();

  expect(await axeViolations(page)).toEqual([]);
});

test('settings screen with the reset sheet open has no axe violations', async ({ page }) => {
  await page.goto('./#/profile');
  await page.getByRole('button', { name: 'Reset everything' }).click();
  await expect(page.getByRole('dialog', { name: 'Reset everything?' })).toBeVisible();

  expect(await axeViolations(page)).toEqual([]);
});

// F6.4: each question type is screen-reader labelled: its answer area is named by the prompt.
for (const [type, query] of Object.entries(TYPE_URLS)) {
  test(`quiz playground with a ${type} question has no axe violations`, async ({ page }) => {
    await page.goto(`./#/dev/quiz?tuning=standard&seed=3&${query}`);
    const json = (await page.getByTestId('question-json').textContent())!;
    const { prompt } = JSON.parse(json) as { prompt: string };
    await expect(page.getByRole('group', { name: startingWith(prompt) }).first()).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });
}

for (const [result, option] of [
  ['right', '7'],
  ['wrong', '12'],
] as const) {
  test(`quiz feedback after a ${result} answer has no axe violations`, async ({ page }) => {
    await page.goto(`./#/dev/quiz?seed=3&${TYPE_URLS.multipleChoice}`);
    await page.getByRole('radio', { name: option, exact: true }).click();
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });
}

// F16.2: the lesson quiz on its rosewood stage, before and after a wrong answer.
test('lesson quiz on the wood stage has no axe violations', async ({ page }) => {
  await page.goto('./#/lesson/u2-l1-low-e?seed=3');
  for (;;) {
    const next = page.getByRole('button', { name: /^(Next|Start quiz)$/ });
    const label = await next.innerText();
    await next.click();
    if (label === 'Start quiz') break;
  }
  await expect(page.getByRole('button', { name: 'Check' })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await page.getByRole('radio').first().click({ force: true });
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});

// F16.5: the desktop layout, rail and Up next column.
test('learn at 1280x800 has no axe violations', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./#/learn');
  await expect(page.getByRole('complementary', { name: 'Up next' })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});
