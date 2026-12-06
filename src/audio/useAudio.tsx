import { createContext, useContext, type ReactNode } from 'react';
import type { AudioEngine } from './engine';
import { NOOP_ENGINE } from './noopEngine';
import { SoundfontEngine } from './soundfontEngine';
import { ToneSamplerEngine } from './toneEngine';

let toneEngine: ToneSamplerEngine | null = null;
const soundfontEngines = new Map<string, SoundfontEngine>();

/** The app's sampler engine, made on first use. It loads nothing until it is asked to play. */
export function getAudioEngine(): ToneSamplerEngine {
  return (toneEngine ??= new ToneSamplerEngine());
}

/** A soundfont engine for the A/B on the audition page, one per instrument and kit. */
export function getSoundfontEngine(
  instrument = 'electric_guitar_clean',
  kit: 'MusyngKite' | 'FluidR3_GM' = 'MusyngKite',
): SoundfontEngine {
  const key = `${kit}/${instrument}`;
  let engine = soundfontEngines.get(key);
  if (!engine) {
    engine = new SoundfontEngine({ instrument, kit });
    soundfontEngines.set(key, engine);
  }
  return engine;
}

// Silent unless the app says otherwise, so a component rendered on its own never makes a sound.
const SoundOn = createContext(false);

/** Turns sound on or off for everything inside. The Sound setting will drive it (F5). */
export function AudioProvider({ sound, children }: { sound: boolean; children: ReactNode }) {
  return <SoundOn.Provider value={sound}>{children}</SoundOn.Provider>;
}

/** The engine to play through: the sampler when sound is on, a no-op when it is off. */
export function useAudio(): AudioEngine {
  return useContext(SoundOn) ? getAudioEngine() : NOOP_ENGINE;
}
