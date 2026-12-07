import { expect, test } from '@playwright/test';
import { UNIT_1_TO_5, seedCompleted } from '../progress';

// F11.2: the Practice tab after lessons 1.1 to 1.5 (level 1 of the two note drills open), and its
// level sheet. Baselines come from Linux in CI (section 10).
test('Practice tab', async ({ page }) => {
  await seedCompleted(page, UNIT_1_TO_5);
  await page.goto('./#/practice');
  await expect(page.getByRole('button', { name: /^Find the note/ })).toContainText('1 of 5');
  await expect(page).toHaveScreenshot('practice.png', { animations: 'disabled' });
});

test('Practice level sheet', async ({ page }) => {
  await seedCompleted(page, UNIT_1_TO_5);
  await page.goto('./#/practice');
  await page.getByRole('button', { name: /^Find the note/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Find the note' });
  await expect(sheet.getByRole('radio', { name: /^Level 1\b/ })).toBeChecked();
  await expect(page).toHaveScreenshot('practice-sheet.png', { animations: 'disabled' });
});
