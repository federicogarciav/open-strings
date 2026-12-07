import type { Page } from '@playwright/test';

/**
 * Starts the page with these lessons already done, as if played before. Only on the first load:
 * a reload keeps whatever the app saved since. The repository fills in the other progress fields.
 */
export async function seedCompleted(page: Page, lessonIds: string[]) {
  const progress = {
    completedLessons: Object.fromEntries(
      lessonIds.map((id) => [
        id,
        { firstAt: '2026-12-01T10:00:00.000Z', bestAccuracy: 1, timesDone: 1 },
      ]),
    ),
  };
  await page.addInitScript((value) => {
    const { localStorage: storage } = globalThis as unknown as {
      localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void };
    };
    if (storage.getItem('os:v1:progress') === null) storage.setItem('os:v1:progress', value);
  }, JSON.stringify(progress));
}
