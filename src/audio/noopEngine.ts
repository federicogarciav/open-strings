import type { AudioEngine } from './engine';

/** What useAudio gives when sound is off: every call does nothing. */
export const NOOP_ENGINE: AudioEngine = {
  init: () => Promise.resolve(),
  playNote: () => {},
  playNotes: () => {},
  stopAll: () => {},
  ready: true,
};
