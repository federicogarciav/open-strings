import { expect, test } from '@playwright/test';
import { seedCompleted, seedProgress } from '../progress';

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

// F10.2: the goal ring and streak flame in the Learn header. The clock is pinned so "today" is the
// day the seeded XP was earned.
const HEADER_STATES = {
  'new user': {},
  'part of the goal, streak from yesterday': {
    dailyGoalXp: 20,
    xp: { total: 62, byDay: { '2026-12-06': 50, '2026-12-07': 12 } },
    streak: { current: 4, longest: 9, lastActiveDay: '2026-12-06', freezes: 0 },
  },
  'goal reached, streak lit': {
    dailyGoalXp: 20,
    xp: { total: 75, byDay: { '2026-12-06': 50, '2026-12-07': 25 } },
    streak: { current: 5, longest: 9, lastActiveDay: '2026-12-07', freezes: 0 },
  },
};

for (const [state, progress] of Object.entries(HEADER_STATES)) {
  test(`Learn header: ${state}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 11, 7, 18, 0));
    await seedProgress(page, progress);
    await page.goto('./#/learn');
    const header = page.getByTestId('learn-header');
    await expect(header.getByRole('progressbar', { name: 'Daily goal' })).toBeVisible();
    await expect(header).toHaveScreenshot(`learn-header-${state.replaceAll(/\W+/g, '-')}.png`, {
      animations: 'disabled',
    });
  });
}
