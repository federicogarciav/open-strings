import { useState } from 'react';
import { z } from 'zod';
import { Fretboard, type FretMarker } from '../../fretboard';
import { TUNINGS, type TuningId } from '../../theory';
import { Chip } from '../../ui';
import { defineDiagram, useDiagramTuning } from './diagram';
import { fretboardSpots } from './positions';
import { fretboardSchema as schema } from './schemas';

type Props = z.infer<typeof schema>;

/** Toggle labels: short enough for three chips side by side on a phone. */
const SHORT_NAMES: Record<TuningId, string> = {
  standard: 'Standard',
  dropD: 'Drop D',
  facgce: 'FACGCE',
};

function LessonFretboardView(props: Props) {
  const lessonTuning = useDiagramTuning();
  const toggle = props.tunings;
  const [picked, setPicked] = useState<TuningId | undefined>(() =>
    toggle ? (toggle.includes(lessonTuning.id) ? lessonTuning.id : toggle[0]) : undefined,
  );
  const tuning = picked ? TUNINGS[picked] : lessonTuning;
  const notes = props.notes ?? [];
  const { range, found } = fretboardSpots(props, tuning);
  const markers: FretMarker[] = [
    ...found.flatMap((spotsOfNote, i) =>
      spotsOfNote.map((p) => ({
        ...p,
        name: notes[i],
        degree: notes[i] === props.root ? '1' : undefined,
      })),
    ),
    ...(props.markers ?? []).map(({ degree, ...m }) => ({
      ...m,
      degree: degree === undefined ? undefined : String(degree),
    })),
  ];
  const board = (
    <Fretboard
      tuning={tuning}
      fretRange={range}
      markers={markers}
      labels={props.labels ?? 'names'}
      label={props.label ?? 'Fretboard'}
    />
  );
  if (!toggle) return board;
  return (
    // The chips go under the board, next to the low strings a tuning changes most: on a short
    // landscape screen the card scrolls, and both stay in view together.
    <div className="flex flex-col gap-3">
      {board}
      <div role="group" aria-label="Tuning" className="flex flex-wrap gap-2">
        {toggle.map((id) => (
          <Chip key={id} selected={id === picked} onClick={() => setPicked(id)}>
            {SHORT_NAMES[id]}
          </Chip>
        ))}
      </div>
    </div>
  );
}

/**
 * `<Fretboard>` in a lesson: the app's fretboard in the lesson's tuning, notes placed by src/theory.
 * With `tunings` it gets a toggle to redraw it in each of them.
 */
export const LessonFretboard = defineDiagram('Fretboard', schema, LessonFretboardView);
