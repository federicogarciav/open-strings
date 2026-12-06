import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import '../index.css';
import { Fretboard } from '../fretboard';
import { TUNINGS, formatNote } from '../theory';
import type { AudioEngine } from './engine';
import { OVERDRIVE, overdriveUrl } from './overdrive';
import { SoundfontEngine } from './soundfontEngine';
import { ToneSamplerEngine } from './toneEngine';
import {
  AudioProvider,
  getAudioEngine,
  getOverdriveEngine,
  useAudio,
  type AudioSettings,
} from './useAudio';

function Probe({ onEngine }: { onEngine: (e: AudioEngine) => void }) {
  onEngine(useAudio());
  return null;
}

async function engineWith(settings: AudioSettings) {
  let engine: AudioEngine | undefined;
  await render(
    <AudioProvider {...settings}>
      <Probe onEngine={(e) => (engine = e)} />
    </AudioProvider>,
  );
  return engine!;
}

afterEach(() => {
  vi.restoreAllMocks();
  getAudioEngine().setVoice('clean');
  getAudioEngine().volume = 1;
  getOverdriveEngine().volume = 1;
});

describe('useAudio with a guitar sound', () => {
  it('overdrive plays through the self-hosted FluidR3 soundfont, not loaded yet', async () => {
    const engine = await engineWith({ sound: true, voice: 'overdrive' });
    expect(engine).toBe(getOverdriveEngine());
    expect(engine).toBeInstanceOf(SoundfontEngine);
    expect(getOverdriveEngine().state).toBe('idle');
    expect(getOverdriveEngine().source).toEqual({
      instrument: OVERDRIVE.instrument,
      kit: OVERDRIVE.kit,
      instrumentUrl: overdriveUrl(),
      extraGain: OVERDRIVE.extraGain,
    });
  });

  it.each(['clean', 'highGain'] as const)(
    '%s plays through the sampler with that voice',
    async (voice) => {
      getAudioEngine().setVoice(voice === 'clean' ? 'highGain' : 'clean');
      const engine = await engineWith({ sound: true, voice });
      expect(engine).toBe(getAudioEngine());
      expect(engine).toBeInstanceOf(ToneSamplerEngine);
      await vi.waitFor(() => expect(getAudioEngine().voice).toBe(voice));
    },
  );

  it('sets the volume on the engine it gives', async () => {
    await engineWith({ sound: true, voice: 'overdrive', volume: 0.3 });
    await vi.waitFor(() => expect(getOverdriveEngine().volume).toBe(0.3));
    await engineWith({ sound: true, voice: 'clean', volume: 0.6 });
    await vi.waitFor(() => expect(getAudioEngine().volume).toBe(0.6));
  });

  it('is silent with sound off, whatever the guitar sound', async () => {
    const engine = await engineWith({ sound: false, voice: 'overdrive' });
    expect(engine).not.toBe(getOverdriveEngine());
    expect(engine).not.toBe(getAudioEngine());
  });
});

describe('the fretboard plays the chosen guitar sound', () => {
  const engines = {
    clean: () => getAudioEngine(),
    highGain: () => getAudioEngine(),
    overdrive: () => getOverdriveEngine(),
  };

  it.each(['clean', 'highGain', 'overdrive'] as const)('%s', async (voice) => {
    // Spies stand in for the real engines' playNote, so nothing loads or sounds.
    const sampler = vi.spyOn(getAudioEngine(), 'playNote').mockImplementation(() => {});
    const overdrive = vi.spyOn(getOverdriveEngine(), 'playNote').mockImplementation(() => {});
    const screen = await render(
      <AudioProvider sound voice={voice}>
        <Fretboard tuning={TUNINGS.dropD} fretRange={[0, 5]} onTap={() => {}} />
      </AudioProvider>,
    );
    await screen.getByRole('button', { name: 'String 6, fret 2' }).click();
    const chosen = engines[voice]() === getOverdriveEngine() ? overdrive : sampler;
    const other = chosen === overdrive ? sampler : overdrive;
    expect(chosen).toHaveBeenCalledTimes(1);
    expect(formatNote(chosen.mock.lastCall![0])).toBe('E2');
    expect(other).not.toHaveBeenCalled();
    if (voice !== 'overdrive') expect(getAudioEngine().voice).toBe(voice);
  });
});
