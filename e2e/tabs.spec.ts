import { expect, test, type Page } from '@playwright/test';

// Jam last: in landscape it hides the tab bar, so nothing can be tapped after it.
const TABS = ['Learn', 'Practice', 'Profile', 'Jam'] as const;

// Runs in the page; e2e is typed for Node, so the DOM globals come from globalThis.
const noHorizontalOverflow = (page: Page) =>
  page.evaluate(() => {
    const { document: doc, innerWidth } = globalThis as unknown as {
      document: { documentElement: { scrollWidth: number } };
      innerWidth: number;
    };
    return doc.documentElement.scrollWidth <= innerWidth;
  });

test('every tab is reachable from the tab bar with no horizontal overflow', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('./');
  await expect(page).toHaveURL(/#\/learn$/);
  const nav = page.getByRole('navigation', { name: 'Main' });
  const landscape = page.viewportSize()!.width > page.viewportSize()!.height;

  for (const name of TABS) {
    await nav.getByRole('link', { name }).click();
    await expect(page).toHaveURL(new RegExp(`#/${name.toLowerCase()}$`));
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    expect(await noHorizontalOverflow(page), `${name} overflows horizontally`).toBe(true);
    if (name === 'Jam' && landscape) await expect(nav).toBeHidden();
    else await expect(nav.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
  }

  expect(errors).toEqual([]);
});

test('a tab survives a refresh', async ({ page }) => {
  await page.goto('./#/practice');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Practice' })).toBeVisible();
});

test('the tab bar comes back when leaving Jam', async ({ page }) => {
  await page.goto('./#/jam');
  await expect(page.getByRole('heading', { level: 1, name: 'Jam' })).toBeVisible();
  await page.goto('./#/learn');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
});

test('the UI showcase fits the screen width', async ({ page }) => {
  await page.goto('./#/dev/ui');
  await expect(page.getByRole('heading', { level: 1, name: 'UI showcase' })).toBeVisible();
  expect(await noHorizontalOverflow(page)).toBe(true);
});
