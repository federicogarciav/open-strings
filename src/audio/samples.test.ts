import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TUNINGS, TUNING_IDS, midi, noteFromMidi, openNote, parseNote } from '../theory';
import { SAMPLE_ATTRIBUTION } from './attribution';
import {
  SAMPLE_FILES,
  SAMPLE_NOTES,
  nearestSample,
  sampleBaseUrl,
  sampleUrls,
  toneNoteName,
} from './samples';

const samplesDir = fileURLToPath(new URL('../../public/samples/guitar-electric/', import.meta.url));
const attributionFile = fileURLToPath(
  new URL('../../public/samples/ATTRIBUTION.md', import.meta.url),
);

describe('sample map', () => {
  it('lists exactly the mp3 files on disk', () => {
    const onDisk = readdirSync(samplesDir)
      .filter((f) => !f.startsWith('.'))
      .sort();
    expect([...SAMPLE_FILES].sort()).toEqual(onDisk);
    expect(onDisk).toHaveLength(17);
  });

  it('covers C#2 to C6 roughly every minor third', () => {
    expect(SAMPLE_NOTES.map((n) => `${n.pc}${n.octave}`)).toEqual([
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
    ]);
  });

  it('maps each sample note to its file, sharps written as s', () => {
    const urls = sampleUrls();
    expect(Object.keys(urls)).toHaveLength(17);
    expect(urls['C#2']).toBe('Cs2.mp3');
    expect(urls['E2']).toBe('E2.mp3');
    expect(urls['D#4']).toBe('Ds4.mp3');
    expect(urls['F#5']).toBe('Fs5.mp3');
    expect(urls['C6']).toBe('C6.mp3');
  });

  it('serves the samples from the app base path', () => {
    expect(sampleBaseUrl('/open-strings/')).toBe('/open-strings/samples/guitar-electric/');
    expect(sampleBaseUrl('/')).toBe('/samples/guitar-electric/');
  });
});

describe('note names for the sampler', () => {
  it('writes sharps plainly and respells flats and double accidentals', () => {
    expect(toneNoteName(parseNote('E2'))).toBe('E2');
    expect(toneNoteName(parseNote('F#3'))).toBe('F#3');
    expect(toneNoteName(parseNote('Bb3'))).toBe('A#3');
    expect(toneNoteName(parseNote('F##4'))).toBe('G4');
    // The octave belongs to the letter: B#3 sounds as C4, Cb4 as B3.
    expect(toneNoteName(parseNote('B#3'))).toBe('C4');
    expect(toneNoteName(parseNote('Cb4'))).toBe('B3');
  });
});

describe('nearest sample', () => {
  it('picks the closest recorded note and the shift to reach the target', () => {
    expect(nearestSample(parseNote('E2'))).toEqual({ file: 'E2.mp3', shift: 0 });
    expect(nearestSample(parseNote('G2'))).toEqual({ file: 'Fs2.mp3', shift: 1 });
    expect(nearestSample(parseNote('D2'))).toEqual({ file: 'Cs2.mp3', shift: 1 });
    expect(nearestSample(parseNote('E6'))).toEqual({ file: 'C6.mp3', shift: 4 });
  });

  it('takes the higher sample on a tie, as Tone.Sampler does', () => {
    // E2 and F#2 are the only samples a whole step apart, so F2 is the only tie.
    expect(nearestSample(parseNote('F2'))).toEqual({ file: 'Fs2.mp3', shift: -1 });
  });

  it('leans to whichever sample is closer between samples a minor third apart', () => {
    // A2 and C3 are three semitones apart: A#2 and B2 lean each way.
    expect(nearestSample(parseNote('A#2'))).toEqual({ file: 'A2.mp3', shift: 1 });
    expect(nearestSample(parseNote('B2'))).toEqual({ file: 'C3.mp3', shift: -1 });
  });

  it('reaches every note from the lowest open string to E6 within 4 semitones', () => {
    const lowest = Math.min(...TUNING_IDS.map((id) => midi(openNote(TUNINGS[id], 6))));
    expect(lowest).toBe(midi(parseNote('D2')));
    const shifts: number[] = [];
    for (let m = lowest; m <= midi(parseNote('E6')); m++) {
      const { file, shift } = nearestSample(noteFromMidi(m));
      expect(SAMPLE_FILES).toContain(file);
      shifts.push(Math.abs(shift));
    }
    expect(Math.max(...shifts)).toBe(4);
    // Up to the top sample, C6, nothing is more than one semitone from a recording.
    const inside = shifts.slice(0, midi(parseNote('C6')) - lowest + 1);
    expect(Math.max(...inside)).toBe(1);
  });
});

describe('attribution', () => {
  it('credits tonejs-instruments, Karoryfer and CC BY 3.0', () => {
    expect(SAMPLE_ATTRIBUTION.text).toBe(
      'Guitar samples: tonejs-instruments by Nicholaus Brosowsky (source: Karoryfer Samples), CC BY 3.0.',
    );
    expect(SAMPLE_ATTRIBUTION.repoUrl).toBe('https://github.com/nbrosowsky/tonejs-instruments');
    expect(SAMPLE_ATTRIBUTION.licenseUrl).toBe('https://creativecommons.org/licenses/by/3.0/');
  });

  it('matches public/samples/ATTRIBUTION.md', () => {
    const md = readFileSync(attributionFile, 'utf8');
    expect(md).toContain(SAMPLE_ATTRIBUTION.text);
    expect(md).toContain(SAMPLE_ATTRIBUTION.repoUrl);
    expect(md).toContain(SAMPLE_ATTRIBUTION.licenseUrl);
  });
});
