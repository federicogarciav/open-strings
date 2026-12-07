import { Fretboard, type FretMarker } from '../../fretboard';
import { useSettingsStore } from '../../storage';
import { TUNINGS, positionsOf, type FretRange, type PitchClass } from '../../theory';
import type { Lesson } from '../types';
import { FIXTURE_LESSON } from './data';

const RANGE: FretRange = [0, 5];
const LOW_STRING = 6;

/** The spots of these notes on the low string, worked out by src/theory for the current tuning. */
function useLowStringMarkers(
  notes: readonly PitchClass[],
  root?: PitchClass,
  range: FretRange = RANGE,
): FretMarker[] {
  const tuning = TUNINGS[useSettingsStore((s) => s.settings.tuning)];
  return notes.flatMap((pc) =>
    positionsOf(pc, tuning, range)
      .filter((p) => p.string === LOW_STRING)
      .map((p) => ({ ...p, name: pc, degree: pc === root ? '1' : undefined })),
  );
}

function Board({
  markers,
  label,
  range = RANGE,
}: {
  markers: FretMarker[];
  label: string;
  range?: FretRange;
}) {
  const tuning = TUNINGS[useSettingsStore((s) => s.settings.tuning)];
  return (
    <Fretboard tuning={tuning} fretRange={range} markers={markers} labels="names" label={label} />
  );
}

const NATURALS: PitchClass[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

function SevenLetters() {
  const markers = useLowStringMarkers(NATURALS);
  return (
    <>
      <Board markers={markers} label="Natural notes on the low string" />
      <p>Music uses seven letters, A to G. After G comes A again.</p>
    </>
  );
}

function HalfSteps() {
  const markers = useLowStringMarkers(NATURALS);
  return (
    <>
      <Board markers={markers} label="Natural notes on the low string, with gaps" />
      <p>Each fret is one half step. Most letters sit two frets apart, with a sharp between.</p>
    </>
  );
}

/** Frets 0 to 5, or a window that slides up to where E is on the low string (fret 11 on FACGCE). */
function useWindowAroundE(): FretRange {
  const tuning = TUNINGS[useSettingsStore((s) => s.settings.tuning)];
  const e = positionsOf('E', tuning, [0, 11]).find((p) => p.string === LOW_STRING)!.fret;
  return e + 1 <= RANGE[1] ? RANGE : [e - 2, e + 3];
}

function NoSharp() {
  const range = useWindowAroundE();
  const markers = useLowStringMarkers(['E', 'F'], 'E', range);
  return (
    <>
      <Board markers={markers} label="E and F on the low string" range={range} />
      <p>E and F sit side by side: no sharp between them. Same for B and C.</p>
    </>
  );
}

export const fixtureLesson: Lesson = {
  ...FIXTURE_LESSON,
  cards: [
    { title: 'Seven letters', Body: SevenLetters },
    { title: 'One fret, one half step', Body: HalfSteps },
    { title: 'No sharp between E and F', Body: NoSharp },
  ],
};

export { FIXTURE_LESSON, FIXTURE_LESSON_ID } from './data';
