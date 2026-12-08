import { expect, test } from '@playwright/test';

// Baselines come from Linux in CI (fonts differ per OS), docs/PLAN.md section 10.
const LANDSCAPE = { width: 844, height: 390 };

for (const [preset, file] of [
  ['E minor pent', 'jam-e-minor-pent.png'],
  ['D Phrygian (drop D)', 'jam-d-phrygian-dropd.png'],
  ['F major (FACGCE)', 'jam-f-major-facgce.png'],
] as const) {
  test(`jam: ${preset}`, async ({ page }) => {
    await page.setViewportSize(LANDSCAPE);
    await page.goto('./#/jam');
    await page.getByRole('button', { name: 'Controls' }).click();
    const sheet = page.getByRole('dialog', { name: 'Jam controls' });
    await sheet.getByRole('button', { name: preset }).click();
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveScreenshot(file, { animations: 'disabled' });
  });
}
