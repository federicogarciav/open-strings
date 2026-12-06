// Sound (docs/PLAN.md section 6). Tests mock this module at the AudioEngine interface.
export { SAMPLE_ATTRIBUTION } from './attribution';
export { createUnlocker, sharedAudioContext, type AudioUnlocker } from './context';
export type { AudioEngine, EngineState, PlayOptions } from './engine';
export { NOOP_ENGINE } from './noopEngine';
export { SAMPLE_FILES, SAMPLE_NOTES, nearestSample, sampleBaseUrl, sampleUrls } from './samples';
export { SoundfontEngine } from './soundfontEngine';
export { DRIVE, ToneSamplerEngine, type GuitarVoice } from './toneEngine';
export { AudioProvider, getAudioEngine, getSoundfontEngine, useAudio } from './useAudio';
