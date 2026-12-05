import { expect, test } from '@playwright/test';

// Baselines come from Linux in CI (fonts differ per OS), docs/PLAN.md section 10.
test('UI showcase', async ({ page }) => {
  await page.goto('./#/dev/ui');
  await expect(page.getByRole('heading', { level: 1, name: 'UI showcase' })).toBeVisible();
  await expect(page).toHaveScreenshot('showcase.png', { fullPage: true, animations: 'disabled' });
});
