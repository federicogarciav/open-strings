import { expect, test } from '@playwright/test';
import { TYPE_URLS } from '../quiz-cases';

// One baseline per question type (F6.4). Baselines come from Linux in CI (section 10).
for (const [type, query] of Object.entries(TYPE_URLS)) {
  test(`quiz ${type}`, async ({ page }) => {
    await page.goto(`./#/dev/quiz?tuning=standard&seed=3&${query}`);
    const question = page.getByRole('region', { name: /./ }).last();
    await expect(page.getByRole('button', { name: 'Check' })).toBeVisible();
    await expect(question).toHaveScreenshot(`quiz-${type}.png`, { animations: 'disabled' });
  });
}
