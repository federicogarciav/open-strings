import { chordName } from '../../theory';
import { defineDiagram, useDiagramTuning } from './diagram';
import { powerChordNotes } from './positions';
import { powerChordSchema as schema } from './schemas';
import { ShapeBoard } from './ShapeBoard';

/** `<PowerChord root="G" string={6}>`: root, 5th and octave, placed by src/theory. */
export const PowerChord = defineDiagram('PowerChord', schema, function PowerChordView(p) {
  const tuning = useDiagramTuning();
  return (
    <ShapeBoard
      tuning={tuning}
      notes={powerChordNotes(p, tuning)}
      label={p.label ?? `${chordName(p.root, '5')}, root on string ${p.string}`}
    />
  );
});
