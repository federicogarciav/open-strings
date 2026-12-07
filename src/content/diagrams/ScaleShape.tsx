import { scaleName } from '../../theory';
import { defineDiagram, useDiagramTuning } from './diagram';
import { scaleShapeNotes } from './positions';
import { scaleShapeSchema as schema, isPentatonic } from './schemas';
import { ShapeBoard } from './ShapeBoard';

/**
 * `<ScaleShape root="A" scale="minorPent" position={1}>`: a pentatonic box, or any scale's
 * one-position shape with its root on string 6 or 5. Every note comes from src/theory.
 */
export const ScaleShape = defineDiagram('ScaleShape', schema, function ScaleShapeView(p) {
  const tuning = useDiagramTuning();
  const box = isPentatonic(p.scale) && p.rootString === undefined;
  const where = box ? `box ${p.position ?? 1}` : `root on string ${p.rootString ?? 6}`;
  return (
    <ShapeBoard
      tuning={tuning}
      notes={scaleShapeNotes(p, tuning)}
      label={p.label ?? `${p.root} ${scaleName(p.scale)}, ${where}`}
    />
  );
});
