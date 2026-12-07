import { expect, test, type Page, type Response } from '@playwright/test';
import { readLessonFile } from './lesson-file';

// docs/PLAN.md F8.1: lesson content is split out of the first-load bundle, one chunk per unit, and
// only downloaded when a lesson opens.

const FIXTURE = readLessonFile('content/fixtures/low-e.mdx');
/** A sentence from one of the fixture's cards: it doesn't belong in the first load. */
const CARD_TEXT = 'Music uses seven letters';
/**
 * The fixture's quiz prompt. Only checked in the lesson's chunk: the #/dev/quiz playground ships the
 * same sentence as its multipleChoice example, so it is in the first load for that reason.
 */
const QUIZ_TEXT = 'How many letters are in the musical alphabet?';

/** Every script the page downloads, with its text. */
function recordScripts(page: Page) {
  const scripts: { url: string; text: Promise<string> }[] = [];
  page.on('response', (r: Response) => {
    if (r.request().resourceType() === 'script') scripts.push({ url: r.url(), text: r.text() });
  });
  return scripts;
}

const isContentChunk = (url: string) => /\/assets\/content-[^/]*\.js$/.test(url);

test('first-load bundle excludes lesson content', async ({ page }) => {
  const scripts = recordScripts(page);
  await page.goto('./#/learn');
  await expect(page.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
  await page.waitForLoadState('networkidle');

  expect(scripts.length).toBeGreaterThan(0);
  expect(scripts.map((s) => s.url).filter(isContentChunk)).toEqual([]);
  for (const s of scripts) {
    const text = await s.text;
    expect(text, s.url).not.toContain(CARD_TEXT);
  }

  // Opening the lesson downloads its unit's chunk, which has the cards and the quiz.
  const before = scripts.length;
  await page.goto(`./#/lesson/${FIXTURE.id}`);
  await expect(page.getByRole('heading', { level: 2, name: 'Seven letters' })).toBeVisible();
  const loaded = scripts.slice(before).filter((s) => isContentChunk(s.url));
  expect(loaded.length).toBeGreaterThan(0);
  const texts = await Promise.all(loaded.map((s) => s.text));
  expect(texts.join('\n')).toContain(CARD_TEXT);
  expect(texts.join('\n')).toContain(QUIZ_TEXT);
});
