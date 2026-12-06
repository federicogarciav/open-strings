import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { parseNote } from '../theory';
import type { AudioEngine } from './engine';
import { NOOP_ENGINE } from './noopEngine';
import { ToneSamplerEngine } from './toneEngine';
import { SoundfontEngine } from './soundfontEngine';
import { AudioProvider, getAudioEngine, getSoundfontEngine, useAudio } from './useAudio';

function Probe({ onEngine }: { onEngine: (e: AudioEngine) => void }) {
  onEngine(useAudio());
  return null;
}

async function engineFor(sound: boolean | undefined) {
  let engine: AudioEngine | undefined;
  const probe = <Probe onEngine={(e) => (engine = e)} />;
  await render(sound === undefined ? probe : <AudioProvider sound={sound}>{probe}</AudioProvider>);
  return engine!;
}

describe('useAudio', () => {
  it('is silent outside a provider', async () => {
    expect(await engineFor(undefined)).toBe(NOOP_ENGINE);
  });

  it('gives the no-op engine when sound is off', async () => {
    expect(await engineFor(false)).toBe(NOOP_ENGINE);
  });

  it('gives the shared sampler engine when sound is on, without loading anything yet', async () => {
    const engine = await engineFor(true);
    expect(engine).toBeInstanceOf(ToneSamplerEngine);
    expect(engine).toBe(getAudioEngine());
    expect((engine as ToneSamplerEngine).state).toBe('idle');
  });
});

describe('the no-op engine', () => {
  it('accepts every call and never makes a sound', async () => {
    await expect(NOOP_ENGINE.init()).resolves.toBeUndefined();
    expect(() => {
      NOOP_ENGINE.playNote(parseNote('E2'));
      NOOP_ENGINE.playNotes([parseNote('E2')], 'chord');
      NOOP_ENGINE.stopAll();
    }).not.toThrow();
    expect(NOOP_ENGINE.ready).toBe(true);
  });
});

describe('getSoundfontEngine', () => {
  it('keeps one engine per instrument and kit, clean MusyngKite by default', () => {
    const clean = getSoundfontEngine();
    expect(clean).toBeInstanceOf(SoundfontEngine);
    expect(getSoundfontEngine('electric_guitar_clean', 'MusyngKite')).toBe(clean);
    const distortion = getSoundfontEngine('distortion_guitar', 'FluidR3_GM');
    expect(distortion).not.toBe(clean);
    expect(getSoundfontEngine('distortion_guitar', 'FluidR3_GM')).toBe(distortion);
    expect(getSoundfontEngine('distortion_guitar', 'MusyngKite')).not.toBe(distortion);
    // Making one loads nothing.
    expect(distortion.state).toBe('idle');
  });
});
