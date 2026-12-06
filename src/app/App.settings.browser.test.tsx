import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import '../index.css';
import { getAudioEngine, getOverdriveEngine } from '../audio';
import {
  KEYS,
  LocalStorageAdapter,
  configureStorage,
  defaultSettings,
  resetStores,
  type Settings,
} from '../storage';
import { MemoryStorage } from '../storage/memoryStorage';
import { formatNote } from '../theory';
import { App } from './App';

// The saved settings reach the app through context (App's SettingsProviders): sound, guitar sound
// and volume through AudioProvider, reduce motion through MotionProvider.

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  configureStorage(new LocalStorageAdapter(storage));
  resetStores();
});

afterEach(() => {
  vi.restoreAllMocks();
  window.location.hash = '';
  getAudioEngine().setVoice('clean');
  getAudioEngine().volume = 1;
  getOverdriveEngine().volume = 1;
});

async function openWith(settings: Partial<Settings>, hash: string) {
  storage.setItem(KEYS.settings, JSON.stringify({ ...defaultSettings(), ...settings }));
  window.location.hash = hash;
  return render(<App />);
}

function spyEngines() {
  return {
    sampler: vi.spyOn(getAudioEngine(), 'playNote').mockImplementation(() => {}),
    overdrive: vi.spyOn(getOverdriveEngine(), 'playNote').mockImplementation(() => {}),
  };
}

const tapLowE = async (screen: Awaited<ReturnType<typeof render>>) =>
  screen.getByRole('button', { name: 'String 6, fret 0' }).click();

describe('saved sound settings', () => {
  it('sound off: a fret tap plays nothing', async () => {
    const { sampler, overdrive } = spyEngines();
    const screen = await openWith({ sound: false }, '#/dev/fretboard?range=0-5');
    await tapLowE(screen);
    // The tap itself went through.
    expect(screen.getByTestId('tap-readout').element().textContent).toBe('Tapped string 6, fret 0');
    expect(sampler).not.toHaveBeenCalled();
    expect(overdrive).not.toHaveBeenCalled();
  });

  it('overdrive at volume 30: the tap plays through the overdrive engine at that volume', async () => {
    const { sampler, overdrive } = spyEngines();
    const screen = await openWith(
      { guitarSound: 'overdrive', volume: 0.3 },
      '#/dev/fretboard?range=0-5',
    );
    await tapLowE(screen);
    expect(overdrive).toHaveBeenCalledTimes(1);
    expect(formatNote(overdrive.mock.lastCall![0])).toBe('E2');
    expect(sampler).not.toHaveBeenCalled();
    expect(getOverdriveEngine().volume).toBe(0.3);
  });

  it('high gain: the tap plays through the sampler with the high gain voice', async () => {
    const { sampler, overdrive } = spyEngines();
    const screen = await openWith(
      { guitarSound: 'highGain', volume: 0.6 },
      '#/dev/fretboard?range=0-5',
    );
    await tapLowE(screen);
    expect(sampler).toHaveBeenCalledTimes(1);
    expect(overdrive).not.toHaveBeenCalled();
    expect(getAudioEngine().voice).toBe('highGain');
    expect(getAudioEngine().volume).toBe(0.6);
  });
});

describe('saved reduce motion', () => {
  it.each([
    [true, 'reduced'],
    [false, 'full'],
  ] as const)('%s: the reset sheet slides in %s', async (reduceMotion, motion) => {
    const screen = await openWith({ reduceMotion }, '#/profile');
    await screen.getByRole('button', { name: 'Reset everything' }).click();
    await expect.element(screen.getByRole('dialog', { name: 'Reset everything?' })).toBeVisible();
    // With the setting off the phone decides; the test browser doesn't ask to reduce motion.
    expect(screen.getByTestId('sheet-panel').element().getAttribute('data-motion')).toBe(motion);
  });
});
