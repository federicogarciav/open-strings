import { expect, test } from '@playwright/test';
import { expectAudioStarted, openAudioPage } from './audio-status';

// The one real-audio check (docs/PLAN.md section 10): everything else mocks the AudioEngine.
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
  await openAudioPage(page);
  await expectAudioStarted(page, browserName);
});
