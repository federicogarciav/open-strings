import { expect, test } from '@playwright/test';

// docs/PLAN.md F8.2. Baselines come from Linux in CI (fonts differ per OS), section 10.
test('diagram gallery', async ({ page }) => {
  await page.goto('./#/dev/diagrams');
  await expect(page.getByRole('heading', { level: 1, name: 'Diagram gallery' })).toBeVisible();
  await expect(page.locator('[data-diagram-error]')).toHaveCount(0);
  await expect(page).toHaveScreenshot('diagrams.png', { fullPage: true, animations: 'disabled' });
});
