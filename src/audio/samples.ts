import { formatNote, midi, noteFromMidi, parseNote, type Note } from '../theory';

/**
 * The recorded notes of tonejs-instruments `guitar-electric` (docs/PLAN.md section 6), a minor
 * third apart, except E2 to F#2, a whole step. Self-hosted in public/samples/guitar-electric/.
 */
export const SAMPLE_NOTES: readonly Note[] = [
  'C#2',
  'E2',
  'F#2',
  'A2',
  'C3',
  'D#3',
  'F#3',
  'A3',
  'C4',
  'D#4',
  'F#4',
  'A4',
  'C5',
  'D#5',
  'F#5',
  'A5',
  'C6',
].map(parseNote);

/** The repo names files with `s` for sharp: C#2 is Cs2.mp3. */
const fileFor = (note: Note): string => `${formatNote(note).replace('#', 's')}.mp3`;

export const SAMPLE_FILES: readonly string[] = SAMPLE_NOTES.map(fileFor);

/** The sampler's `urls` map: note name to file, relative to sampleBaseUrl. */
export function sampleUrls(): Record<string, string> {
  return Object.fromEntries(SAMPLE_NOTES.map((n) => [formatNote(n), fileFor(n)]));
}

/** Where the sample files are served, under the app's base path. */
export const sampleBaseUrl = (base: string = import.meta.env.BASE_URL): string =>
  `${base}samples/guitar-electric/`;

/** The note as Tone reads it: plain sharps, octave by pitch (B#3 is C4). */
export const toneNoteName = (note: Note): string => formatNote(noteFromMidi(midi(note)));

/**
 * The recording the sampler pitch-shifts to play `note`, and by how many semitones (+ is up).
 * Ties go to the higher sample, as in Tone.Sampler.
 */
export function nearestSample(note: Note): { file: string; shift: number } {
  const target = midi(note);
  let best = SAMPLE_NOTES[0]!;
  for (const sample of SAMPLE_NOTES) {
    // Ascending, so on a tie the later (higher) sample wins.
    if (Math.abs(target - midi(sample)) <= Math.abs(target - midi(best))) best = sample;
  }
  return { file: fileFor(best), shift: target - midi(best) };
}
