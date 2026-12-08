// Jam mode's scale map (docs/PLAN.md section 9). Pure: every position comes from src/theory.
import type { FretMarker } from '../../fretboard';
import type { Jam } from '../../storage';
import {
  degreeOf,
  noteAt,
  parentScale,
  pentatonicBoxes,
  samePitchClass,
  scaleNotes,
  stringCount,
  threeNotesPerString,
  type FretPos,
  type FretRange,
  type PitchClass,
  type ScaleId,
  type Tuning,
} from '../../theory';

/** Frets 0 to 12 fit in a phone's landscape (15 on a wider screen); the rest is a scroll away. */
export const JAM_RANGE: FretRange = [0, 24];

/** The 12 roots, spelled the way the common keys spell them. */
export const JAM_ROOTS: readonly PitchClass[] = [
  'C',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
];

export type Preset = Pick<Jam, 'root' | 'scale' | 'tuning' | 'position'> & { name: string };

export const PRESETS: readonly Preset[] = [
  { name: 'E minor pent', root: 'E', scale: 'minorPent', tuning: 'standard', position: 'all' },
  {
    name: 'A natural minor',
    root: 'A',
    scale: 'naturalMinor',
    tuning: 'standard',
    position: 'all',
  },
  { name: 'D Phrygian (drop D)', root: 'D', scale: 'phrygian', tuning: 'dropD', position: 'all' },
  { name: 'F major (FACGCE)', root: 'F', scale: 'major', tuning: 'facgce', position: 'all' },
];

const isPentatonic = (scale: ScaleId): scale is 'minorPent' | 'majorPent' =>
  scale === 'minorPent' || scale === 'majorPent';

const numbered = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);

/** The whole neck, then the 5 boxes of a pentatonic or the 3NPS areas of a 7-note scale. */
export function positionsFor(scale: ScaleId): string[] {
  if (isPentatonic(scale)) return ['all', ...numbered('box', 5)];
  const size = scaleNotes('C', scale).length;
  return size === 7 ? ['all', ...numbered('3nps', 7)] : ['all'];
}

type MapInput = Pick<Jam, 'root' | 'scale' | 'position'>;

// The fret areas of a position (a box, or a 3NPS area and its octave copy), or null for the neck.
function positionAreas(jam: MapInput, t: Tuning): FretPos[][] | null {
  const { root, scale, position } = jam;
  if (!positionsFor(scale).includes(position) || position === 'all') return null;
  const n = Number(position.at(-1));
  if (isPentatonic(scale)) {
    return pentatonicBoxes(root, scale, t, JAM_RANGE)
      .filter((b) => b.box === n)
      .map((b) => b.positions);
  }
  // The area at its lowest place on the neck, and an octave up when that fits whole.
  return [0, 12]
    .map((minFret) => threeNotesPerString(root, scale, n, t, minFret))
    .filter((area) => area.every((p) => p.fret <= JAM_RANGE[1]));
}

// Within an area's frets on that string: where a chord tone the scale lacks may show.
const insideArea = (area: FretPos[], p: FretPos) => {
  const frets = area.filter((a) => a.string === p.string).map((a) => a.fret);
  return frets.length > 0 && p.fret >= Math.min(...frets) && p.fret <= Math.max(...frets);
};

/**
 * The scale's notes on frets 0 to 24, each with its degree (the root is '1') and its spelling in
 * the scale. A position narrows them to one box or 3NPS area; one the scale lacks shows them all.
 * With a chord picked, its tones are filled and the rest ghosted; tones a pentatonic or the blues
 * lacks are added, labelled as in the parent key.
 */
export function scaleMarkers(jam: MapInput, t: Tuning, chord?: PitchClass[]): FretMarker[] {
  const areas = positionAreas(jam, t);
  const keep = areas && new Set(areas.flat().map((p) => `${p.string}:${p.fret}`));
  const markers: FretMarker[] = [];
  for (let string = 1; string <= stringCount(t); string++) {
    for (let fret = JAM_RANGE[0]; fret <= JAM_RANGE[1]; fret++) {
      const p = { string, fret };
      const note = noteAt(t, p);
      const own = degreeOf(note, jam.root, jam.scale);
      const d = own ?? (chord && degreeOf(note, jam.root, parentScale(jam.scale)));
      if (!d) continue;
      const tone = chord?.some((pc) => samePitchClass(pc, d.pc));
      if (!own && !tone) continue;
      if (areas && !(own ? keep!.has(`${string}:${fret}`) : areas.some((a) => insideArea(a, p)))) {
        continue;
      }
      const marker: FretMarker = { string, fret, degree: d.label, name: d.pc };
      if (chord) marker.variant = tone ? 'filled' : 'ghost';
      markers.push(marker);
    }
  }
  return markers;
}
