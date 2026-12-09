import { expect, test } from '@playwright/test';
import { expectAudioStarted, openAudioPage } from './audio-status';

const LANDSCAPE = { width: 844, height: 390 };

test('pick a preset in landscape, tap a note, hear it', async ({ page, browserName }) => {
  await page.setViewportSize(LANDSCAPE);
  await page.goto('./#/jam');
  await page.getByRole('button', { name: 'Controls' }).click();
  const sheet = page.getByRole('dialog', { name: 'Jam controls' });
  await sheet.getByRole('button', { name: 'D Phrygian (drop D)' }).click();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();

  const board = page.getByTestId('fretboard');
  await expect(board).toHaveAttribute('data-tuning', 'dropD');
  // Low D, the root, as a square marker on the open string 6.
  await expect(
    board.locator('[data-marker][data-string-pos="6"][data-fret-pos="0"]'),
  ).toHaveAttribute('data-degree', '1');
  await page.getByRole('button', { name: 'String 6, fret 0' }).click();
  await openAudioPage(page);
  await expectAudioStarted(page, browserName);
});

test('the jam settings survive a reload', async ({ page }) => {
  await page.goto('./#/jam');
  await page.getByRole('button', { name: 'Controls' }).click();
  await page.getByRole('button', { name: 'F major (FACGCE)' }).click();
  await page.reload();
  await expect(page.getByTestId('fretboard')).toHaveAttribute('data-tuning', 'facgce');
  await expect(page.getByText('F major in FACGCE')).toBeVisible();
});
