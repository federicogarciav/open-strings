import { expect, test, type Page } from '@playwright/test';
import { TYPE_URLS } from './quiz-cases';

type Pos = { string: number; fret: number };
// The question JSON the playground prints: just what the test needs to answer it.
type Shown = {
  type: string;
  prompt: string;
  answer: Pos[] | number | string[];
  payload: { mode?: 'all' | 'any'; options?: string[] };
};

async function open(page: Page, query: string) {
  await page.goto(`./#/dev/quiz?tuning=standard&${query}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Quiz playground' })).toBeVisible();
}

async function shownQuestion(page: Page): Promise<Shown> {
  return JSON.parse((await page.getByTestId('question-json').textContent())!) as Shown;
}

/** Answers the question on screen the right way, through the UI. */
async function answerRight(page: Page, q: Shown) {
  if (Array.isArray(q.answer) && typeof q.answer[0] === 'object') {
    const spots = q.payload.mode === 'any' ? q.answer.slice(0, 1) : q.answer;
    for (const p of spots as Pos[]) {
      await page
        .getByRole('button', { name: `String ${p.string}, fret ${p.fret}`, exact: true })
        .click();
    }
  } else if (typeof q.answer === 'number') {
    const option = q.payload.options![q.answer]!;
    await page.getByRole('radio', { name: option, exact: true }).click();
  } else if (q.type === 'spellScale') {
    for (const pc of q.answer as string[]) {
      await page.getByRole('button', { name: `Add ${pc}`, exact: true }).click();
    }
  } else {
    for (const pc of q.answer as string[]) {
      await page.getByRole('button', { name: pc, exact: true }).click();
    }
  }
  await page.getByRole('button', { name: 'Check' }).click();
}

for (const [type, query] of Object.entries(TYPE_URLS)) {
  test(`the playground generates and answers a ${type} question`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page, `${query}&seed=3`);
    const q = await shownQuestion(page);
    expect(q.type).toBe(type);
    await expect(page.getByRole('heading', { level: 2, name: q.prompt })).toBeVisible();

    await answerRight(page, q);
    await expect(page.getByRole('status')).toContainText('Correct');
    await expect(page.getByTestId('answer-readout')).toHaveText('Answered: right.');

    // Continue moves on to the next seed.
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/seed=4/);
    await expect(page.getByRole('button', { name: 'Check' })).toBeDisabled();
    expect(errors).toEqual([]);
  });
}

test('picks a generator, applies JSON params, and regenerates with a new seed', async ({
  page,
}) => {
  await open(page, 'gen=findNote&seed=1');
  await page.getByRole('button', { name: 'findOctave', exact: true }).click();
  await expect(page).toHaveURL(/gen=findOctave/);

  await page.getByLabel('Params (JSON)').fill('{"strings": [4, 6], "frets": [0, 2]}');
  await page.getByRole('button', { name: 'Apply params' }).click();
  // Polled for the same reason as the tuning test below: the JSON updates after the click.
  await expect
    .poll(async () => (await shownQuestion(page)).prompt)
    .toBe('Tap every E one octave above or below this one, on strings 6 and 4.');

  await page.getByRole('button', { name: 'Level 3' }).click();
  await expect(page).toHaveURL(/d=3/);
  await page.getByRole('button', { name: 'Regenerate' }).click();
  await expect(page).toHaveURL(/seed=2/);
  await expect(page.getByLabel('Seed')).toHaveValue('2');
});

test('shows why params are refused instead of a question', async ({ page }) => {
  await open(page, 'gen=findNote');
  await page.getByLabel('Params (JSON)').fill('{"strings": [9]}');
  await page.getByRole('button', { name: 'Apply params' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check' })).toHaveCount(0);

  await page.getByLabel('Params (JSON)').fill('not json');
  await page.getByRole('button', { name: 'Apply params' }).click();
  await expect(page.getByRole('alert')).toHaveText('Params are not valid JSON.');
});

test('the same seed gives the same question, and the tuning changes it', async ({ page }) => {
  await open(
    page,
    'gen=nameNote&seed=5&params=%7B%22strings%22%3A%5B6%5D%2C%22frets%22%3A%5B0%2C0%5D%7D',
  );
  const first = await shownQuestion(page);
  await page.reload();
  expect(await shownQuestion(page)).toEqual(first);
  await page.getByRole('button', { name: 'Drop D' }).click();
  // Polled: the JSON re-renders after the click, so a single read can still see standard tuning.
  await expect
    .poll(async () => {
      const dropD = await shownQuestion(page);
      return dropD.payload.options![dropD.answer as number];
    })
    .toBe('D');
});

test('dev routes are not in the tab bar but load by URL', async ({ page }) => {
  await page.goto('./');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveCount(4);
  for (const link of await nav.getByRole('link').all()) {
    expect(await link.getAttribute('href')).not.toContain('dev');
  }
  for (const [path, title] of [
    ['quiz', 'Quiz playground'],
    ['fretboard', 'Fretboard playground'],
    ['ui', 'UI showcase'],
  ]) {
    await page.goto(`./#/dev/${path}`);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
  }
});
