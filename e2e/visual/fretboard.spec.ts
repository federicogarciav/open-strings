import { expect, test, type Page } from '@playwright/test';

// Baselines come from Linux in CI (fonts differ per OS), docs/PLAN.md section 10.
const LANDSCAPE = { width: 844, height: 390 };

async function board(page: Page, query: string) {
  await page.goto(`./#/dev/fretboard?${query}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Fretboard playground' })).toBeVisible();
  return page.getByTestId('fretboard');
}

test('standard tuning, frets 0 to 12', async ({ page }) => {
  await page.setViewportSize(LANDSCAPE);
  const fretboard = await board(page, 'tuning=standard&range=0-12');
  await expect(fretboard).toHaveScreenshot('standard-0-12.png', { animations: 'disabled' });
});

test('FACGCE, frets 0 to 5', async ({ page }) => {
  const fretboard = await board(page, 'tuning=facgce&range=0-5');
  await expect(fretboard).toHaveScreenshot('facgce-0-5.png', { animations: 'disabled' });
});

test('A minor pentatonic box 1 with degree colors', async ({ page }) => {
  await page.setViewportSize(LANDSCAPE);
  const fretboard = await board(page, 'range=0-12&markers=pent&labels=degrees');
  await expect(fretboard).toHaveScreenshot('a-minor-pent-box-1.png', { animations: 'disabled' });
});

// The root has to stand out by shape alone (section 7), so check the same board with no color.
test('A minor pentatonic box 1 in grayscale', async ({ page }) => {
  await page.setViewportSize(LANDSCAPE);
  const fretboard = await board(page, 'range=0-12&markers=pent&labels=none');
  await page.addStyleTag({ content: 'html { filter: grayscale(1); }' });
  await expect(fretboard).toHaveScreenshot('a-minor-pent-box-1-grayscale.png', {
    animations: 'disabled',
  });
});

// Portrait, where the vertical view is offered for ranges that don't fit across.
test('standard tuning, frets 0 to 12, vertical', async ({ page }) => {
  const fretboard = await board(page, 'tuning=standard&range=0-12&view=vertical');
  await expect(fretboard).toHaveScreenshot('standard-0-12-vertical.png', {
    animations: 'disabled',
  });
});

test('A minor pentatonic box 1, vertical', async ({ page }) => {
  const fretboard = await board(page, 'range=0-12&markers=pent&labels=degrees&view=vertical');
  await expect(fretboard).toHaveScreenshot('a-minor-pent-box-1-vertical.png', {
    animations: 'disabled',
  });
});
