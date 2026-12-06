import { expect, test, type Page } from '@playwright/test';

async function openSettings(page: Page) {
  await page.goto('./#/profile');
  const settings = page.getByRole('region', { name: 'Settings' });
  await expect(settings).toBeVisible();
  return settings;
}

const pressed = (page: Page, group: string, name: string | RegExp) =>
  page.getByRole('group', { name: group }).getByRole('button', { name });

// docs/PLAN.md F5.2: the stores write through and hydrate again on load.
test('settings and the daily goal survive a reload', async ({ page }) => {
  await openSettings(page);
  await pressed(page, 'Daily goal', '30 XP').tap();
  await page.getByRole('switch', { name: 'Sound' }).tap();
  await pressed(page, 'Guitar sound', 'High gain').tap();
  await expect(pressed(page, 'Daily goal', '30 XP')).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(page.getByRole('region', { name: 'Settings' })).toBeVisible();
  await expect(pressed(page, 'Daily goal', '30 XP')).toHaveAttribute('aria-pressed', 'true');
  await expect(pressed(page, 'Daily goal', '20 XP')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('switch', { name: 'Sound' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(pressed(page, 'Guitar sound', 'High gain')).toHaveAttribute('aria-pressed', 'true');
});

// docs/PLAN.md F5.3.
test('a new tuning survives a reload and the fretboard playground uses it', async ({ page }) => {
  await openSettings(page);
  await pressed(page, 'Tuning', /^Drop D/).tap();
  await expect(pressed(page, 'Tuning', /^Drop D/)).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(pressed(page, 'Tuning', /^Drop D/)).toHaveAttribute('aria-pressed', 'true');

  await page.goto('./#/dev/fretboard?range=0-5');
  await expect(page.getByRole('heading', { level: 1, name: 'Fretboard playground' })).toBeVisible();
  await expect(pressed(page, 'Tuning', 'Drop D')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-open-label="6"]')).toHaveText('D');
});

test('export downloads a backup file', async ({ page }) => {
  await openSettings(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export progress' }).tap();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^open-strings-backup-\d{4}-\d{2}-\d{2}\.json$/);
});

test('the result of a reset shows above the tab bar, on screen', async ({ page }) => {
  await openSettings(page);
  await page.getByRole('button', { name: 'Reset everything' }).tap();
  await page
    .getByRole('dialog', { name: 'Reset everything?' })
    .getByRole('button', { name: 'Erase everything' })
    .tap();
  const toast = page.getByRole('status').filter({ hasText: 'Everything was erased.' });
  await expect(toast).toBeVisible();
  const tabs = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!;
  // It rises in from a little lower, so measure once it has settled.
  await expect.poll(async () => (await toast.boundingBox())!.y).toBeGreaterThan(0);
  await expect
    .poll(async () => {
      const box = (await toast.boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(tabs.y);
});
