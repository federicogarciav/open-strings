import { z } from 'zod';
import { Fretboard, type FretMarker } from '../../fretboard';
import { defineDiagram, useDiagramTuning } from './diagram';
import { fretboardSpots } from './positions';
import { fretboardSchema as schema } from './schemas';

type Props = z.infer<typeof schema>;

function LessonFretboardView(props: Props) {
  const tuning = useDiagramTuning();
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
  return (
    <Fretboard
      tuning={tuning}
      fretRange={range}
      markers={markers}
      labels={props.labels ?? 'names'}
      label={props.label ?? 'Fretboard'}
    />
  );
}

/** `<Fretboard>` in a lesson: the app's fretboard in the lesson's tuning, notes placed by src/theory. */
export const LessonFretboard = defineDiagram('Fretboard', schema, LessonFretboardView);
