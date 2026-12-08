import { expect, type Page } from '@playwright/test';

/**
 * Checks, on the audio audition page, that a tap earlier on the page started the AudioContext.
 * Playwright's WebKit on Windows ships without Web Audio. Every other browser here has it and
 * must reach `running`; WebKit without it must carry on silently.
 */
export async function expectAudioStarted(page: Page, browserName: string) {
  const status = page.getByTestId('audio-status');
  const webAudio = await page.evaluate(() => 'AudioContext' in globalThis);
  expect(webAudio || browserName === 'webkit').toBe(true);
  if (webAudio) await expect(status).toContainText('Audio: running');
  else await expect(status).toHaveText('Audio: not started. Sound: error.');
}

/** Moves to the audition page without a reload, so the engine the app started is the one read. */
export async function openAudioPage(page: Page) {
  await page.evaluate(() => {
    (globalThis as unknown as { location: { hash: string } }).location.hash = '#/dev/audio';
  });
}
