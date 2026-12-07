import { expect, test } from '@playwright/test';
import { seedCompleted } from '../progress';

// F9.2: the Learn tab part way through unit 1, as the phone first shows it (Start pinned above the
// tab bar). Baselines come from Linux in CI (section 10).
test('Learn tab', async ({ page }) => {
  await seedCompleted(page, ['u1-l1-seven-letters', 'u1-l2-half-steps']);
  await page.goto('./#/learn');
  await expect(page.getByRole('button', { name: /^1\.3\b/ })).toHaveAttribute(
    'data-state',
    'current',
  );
  await expect(page).toHaveScreenshot('learn.png', { animations: 'disabled' });
});
