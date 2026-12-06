import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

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

for (const tab of ['practice', 'jam', 'profile']) {
  test(`${tab} tab has no axe violations`, async ({ page }) => {
    await page.goto(`./#/${tab}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    expect(await axeViolations(page)).toEqual([]);
  });
}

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
