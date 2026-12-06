import { expect, test, type Page } from '@playwright/test';

// The one real-audio check (docs/PLAN.md section 10): everything else mocks the AudioEngine.
// Playwright's WebKit on Windows ships without Web Audio. Every other browser here has it and
// must reach `running`; WebKit without it must carry on silently.
async function expectAudioStarted(page: Page, browserName: string) {
  const status = page.getByTestId('audio-status');
  const webAudio = await page.evaluate(() => 'AudioContext' in globalThis);
  expect(webAudio || browserName === 'webkit').toBe(true);
  if (webAudio) await expect(status).toContainText('Audio: running');
  else await expect(status).toHaveText('Audio: not started. Sound: error.');
}

test('a tap starts the AudioContext', async ({ page, browserName }) => {
  await page.goto('./#/dev/audio');
  await expect(page.getByTestId('audio-status')).toHaveText('Audio: not started. Sound: idle.');
  await page.getByRole('group', { name: 'Standard' }).getByRole('button', { name: 'E2' }).tap();
  await expectAudioStarted(page, browserName);
});

test('tapping a fret starts the AudioContext', async ({ page, browserName }) => {
  await page.goto('./#/dev/fretboard?range=0-5');
  await page.getByRole('button', { name: 'String 6, fret 0' }).tap();
  // The tap still does its job whether or not sound could start.
  await expect(page.getByTestId('tap-readout')).toHaveText('Tapped string 6, fret 0');
  // Same page, same engine: the audition page reads the context the fretboard started.
  await page.evaluate(() => {
    (globalThis as unknown as { location: { hash: string } }).location.hash = '#/dev/audio';
  });
  await expectAudioStarted(page, browserName);
});
