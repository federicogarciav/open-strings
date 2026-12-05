import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('home has no axe violations', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();

  expect(results.violations).toEqual([]);
});

test('UI showcase has no axe violations', async ({ page }) => {
  await page.goto('./#/dev/ui');
  await expect(page.getByRole('heading', { level: 1, name: 'UI showcase' })).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();

  expect(results.violations).toEqual([]);
});

test('UI showcase with the sheet open has no axe violations', async ({ page }) => {
  await page.goto('./#/dev/ui');
  await page.getByRole('button', { name: 'Open sheet' }).click();
  await expect(page.getByRole('dialog', { name: 'Tuning' })).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();

  expect(results.violations).toEqual([]);
});

for (const tab of ['practice', 'jam', 'profile']) {
  test(`${tab} tab has no axe violations`, async ({ page }) => {
    await page.goto(`./#/${tab}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();

    expect(results.violations).toEqual([]);
  });
}
