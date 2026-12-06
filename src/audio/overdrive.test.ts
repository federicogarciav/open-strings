import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { OVERDRIVE, OVERDRIVE_ATTRIBUTION, overdriveUrl } from './overdrive';

const file = fileURLToPath(
  new URL(`../../public/samples/overdriven-guitar/${OVERDRIVE.file}`, import.meta.url),
);
const attributionFile = fileURLToPath(
  new URL('../../public/samples/ATTRIBUTION.md', import.meta.url),
);

describe('self-hosted overdrive soundfont', () => {
  it('is the FluidR3_GM overdriven guitar', () => {
    expect(OVERDRIVE).toMatchObject({ instrument: 'overdriven_guitar', kit: 'FluidR3_GM' });
  });

  it('is on disk as a MIDI.js soundfont for that instrument', () => {
    expect(statSync(file).size).toBeGreaterThan(1_000_000);
    const head = readFileSync(file, 'utf8').slice(0, 300);
    expect(head).toContain('MIDI.Soundfont.overdriven_guitar');
    expect(head).toContain('data:audio/mp3;base64,');
  });

  it('is served under the app base path', () => {
    expect(overdriveUrl('/open-strings/')).toBe(
      '/open-strings/samples/overdriven-guitar/overdriven_guitar-mp3.js',
    );
  });

  it('is louder than smplr plays it by default (extra gain 5)', () => {
    expect(OVERDRIVE.extraGain).toBeGreaterThan(5);
  });

  it('carries its CC BY 3.0 credit, in code and in ATTRIBUTION.md', () => {
    expect(OVERDRIVE_ATTRIBUTION.text).toMatch(/FluidR3_GM/);
    expect(OVERDRIVE_ATTRIBUTION.text).toMatch(/Frank Wen/);
    expect(OVERDRIVE_ATTRIBUTION.text).toMatch(/CC BY 3\.0/);
    expect(OVERDRIVE_ATTRIBUTION.licenseUrl).toBe('https://creativecommons.org/licenses/by/3.0/');
    expect(OVERDRIVE_ATTRIBUTION.sourceUrl).toBe('https://github.com/gleitz/midi-js-soundfonts');
    const doc = readFileSync(attributionFile, 'utf8');
    expect(doc).toContain(OVERDRIVE_ATTRIBUTION.text);
    expect(doc).toContain(`overdriven-guitar/${OVERDRIVE.file}`);
  });
});
