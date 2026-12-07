import type { Page } from '@playwright/test';

/** Saves this value under a storage key before the app starts, on the first load only. */
async function seedKey(page: Page, key: string, value: unknown) {
  await page.addInitScript(
    ([k, v]) => {
      const { localStorage: storage } = globalThis as unknown as {
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void };
      };
      if (storage.getItem(k) === null) storage.setItem(k, v);
    },
    [key, JSON.stringify(value)] as const,
  );
}

/**
 * Starts the page with this saved progress, as if played before. Only on the first load: a reload
 * keeps whatever the app saved since. The repository fills in the fields left out.
 */
export async function seedProgress(page: Page, progress: Record<string, unknown>) {
  await seedKey(page, 'os:v1:progress', progress);
}

/** Starts the page with this attempt log (see seedProgress). */
export async function seedAttempts(page: Page, attempts: unknown[]) {
  await seedKey(page, 'os:v1:attempts', attempts);
}

/** Starts the page with these lessons already done (see seedProgress). */
export async function seedCompleted(page: Page, lessonIds: string[]) {
  await seedProgress(page, {
    completedLessons: Object.fromEntries(
      lessonIds.map((id) => [
        id,
        { firstAt: '2026-12-01T10:00:00.000Z', bestAccuracy: 1, timesDone: 1 },
      ]),
    ),
  });
}
