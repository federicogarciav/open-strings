import { Fretboard, type FretMarker } from '../../fretboard';
import type { FretRange, ShapeNote, Tuning } from '../../theory';

/** The frets a shape covers, with one spare fret either side when the neck has it. */
export function rangeAround(notes: readonly { fret: number }[]): FretRange {
  const frets = notes.map((n) => n.fret);
  return [Math.max(0, Math.min(...frets) - 1), Math.min(24, Math.max(...frets) + 1)];
}

/** A short stretch of fretboard showing a shape src/theory worked out, labelled by degree. */
export function ShapeBoard({
  tuning,
  notes,
  label,
}: {
  tuning: Tuning;
  notes: readonly ShapeNote[];
  label: string;
}) {
  const markers: FretMarker[] = notes.map((n) => ({
    string: n.string,
    fret: n.fret,
    degree: n.label,
    name: n.note.pc,
  }));
  return (
    <Fretboard
      tuning={tuning}
      fretRange={rangeAround(notes)}
      markers={markers}
      labels="degrees"
      label={label}
    />
  );
}
