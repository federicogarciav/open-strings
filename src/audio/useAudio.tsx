import { createContext, useContext, useEffect, type ReactNode } from 'react';
import type { AudioEngine } from './engine';
import { NOOP_ENGINE } from './noopEngine';
import { OVERDRIVE, overdriveUrl } from './overdrive';
import { SoundfontEngine } from './soundfontEngine';
import { ToneSamplerEngine } from './toneEngine';

/** The guitar sounds the app offers (docs/PLAN.md section 4, `Settings.guitarSound`). */
export type GuitarSound = 'clean' | 'overdrive' | 'highGain';

let toneEngine: ToneSamplerEngine | null = null;
let overdriveEngine: SoundfontEngine | null = null;
const soundfontEngines = new Map<string, SoundfontEngine>();

/** The app's sampler engine, made on first use. It loads nothing until it is asked to play. */
export function getAudioEngine(): ToneSamplerEngine {
  return (toneEngine ??= new ToneSamplerEngine());
}

/** The overdrive sound: the self-hosted FluidR3 soundfont, made on first use, loaded on first note. */
export function getOverdriveEngine(): SoundfontEngine {
  return (overdriveEngine ??= new SoundfontEngine({
    instrument: OVERDRIVE.instrument,
    kit: OVERDRIVE.kit,
    instrumentUrl: overdriveUrl(),
    extraGain: OVERDRIVE.extraGain,
  }));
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

export type AudioSettings = {
  sound: boolean;
  /** Defaults to the clean samples. */
  voice?: GuitarSound;
  /** 0 to 1; defaults to full. */
  volume?: number;
};

// Silent unless the app says otherwise, so a component rendered on its own never makes a sound.
const Settings = createContext<Required<AudioSettings>>({
  sound: false,
  voice: 'clean',
  volume: 1,
});

/** The sound settings for everything inside: on or off, which guitar, how loud. */
export function AudioProvider({
  sound,
  voice = 'clean',
  volume = 1,
  children,
}: AudioSettings & { children: ReactNode }) {
  return <Settings.Provider value={{ sound, voice, volume }}>{children}</Settings.Provider>;
}

const engineFor = (voice: GuitarSound) =>
  voice === 'overdrive' ? getOverdriveEngine() : getAudioEngine();

/**
 * The engine to play through: the one for the chosen guitar sound when sound is on, a no-op when
 * it is off. Clean and high gain share the sampler; it gets the voice and the volume here, again on
 * every mount, since the audition page may have changed them.
 */
export function useAudio(): AudioEngine {
  const { sound, voice, volume } = useContext(Settings);
  useEffect(() => {
    if (!sound) return;
    const engine = engineFor(voice);
    if (engine instanceof ToneSamplerEngine)
      engine.setVoice(voice === 'highGain' ? 'highGain' : 'clean');
    engine.volume = volume;
  }, [sound, voice, volume]);
  return sound ? engineFor(voice) : NOOP_ENGINE;
}
