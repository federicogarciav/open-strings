import { intervalLongName } from '../../theory';
import { defineDiagram, useDiagramTuning } from './diagram';
import { intervalShapeNotes } from './positions';
import { intervalShapeSchema as schema } from './schemas';
import { ShapeBoard } from './ShapeBoard';

/**
 * `<IntervalShape root="A" interval="P5" string={6}>`: the root and every nearby spot for the
 * interval, or with `to` just the spot on that string.
 */
export const IntervalShape = defineDiagram('IntervalShape', schema, function IntervalShapeView(p) {
  const tuning = useDiagramTuning();
  return (
    <ShapeBoard
      tuning={tuning}
      notes={intervalShapeNotes(p, tuning)}
      label={p.label ?? `${intervalLongName(p.interval)} above ${p.root}`}
    />
  );
});
