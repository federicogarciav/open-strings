/**
 * The overdrive guitar sound the app offers (docs/PLAN.md F4.4 and F5.3): the FluidR3_GM
 * `overdriven_guitar` soundfont, copied from midi-js-soundfonts into
 * public/samples/overdriven-guitar/ so it works offline and loads from no third party.
 */
export const OVERDRIVE = {
  instrument: 'overdriven_guitar',
  kit: 'FluidR3_GM',
  file: 'overdriven_guitar-mp3.js',
  /**
   * Linear output gain. smplr's default of 5 leaves it about 6 dB under the clean samples; at 10 its
   * peak is within 3 dB of clean on the same note. Measured in Chromium on fretboard taps, against
   * clean: E2 +1.4 dB, A2 -1.2 dB, G3 -1.5 dB, E4 -1.5 dB, the same at volume 80 and 40.
   */
  extraGain: 10,
} as const;

/** Where the soundfont file is served, under the app's base path. */
export const overdriveUrl = (base: string = import.meta.env.BASE_URL): string =>
  `${base}samples/overdriven-guitar/${OVERDRIVE.file}`;

/** Credit for the overdrive soundfont (CC BY 3.0). Also in public/samples/ATTRIBUTION.md. */
export const OVERDRIVE_ATTRIBUTION = {
  text: 'Overdrive guitar: FluidR3_GM soundfont by Frank Wen, rendered by midi-js-soundfonts (Benjamin Gleitzman), CC BY 3.0.',
  sourceUrl: 'https://github.com/gleitz/midi-js-soundfonts',
  licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
} as const;
