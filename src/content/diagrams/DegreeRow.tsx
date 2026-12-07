import { scaleDegreeLabels, scaleName, scaleNotes } from '../../theory';
import { degreeColor, degreeLabelColor } from '../../ui';
import { defineDiagram } from './diagram';
import { degreeRowSchema as schema } from './schemas';

/** `<DegreeRow root="A" scale="minorPent">`: the scale's notes in order, each with its degree. */
export const DegreeRow = defineDiagram('DegreeRow', schema, function DegreeRowView(p) {
  const notes = scaleNotes(p.root, p.scale);
  const labels = scaleDegreeLabels(p.scale);
  const lit = new Set(p.highlight ?? []);
  const name =
    p.label ??
    `${p.root} ${scaleName(p.scale)}: ${notes.map((pc, i) => `${labels[i]} ${pc}`).join(', ')}`;
  return (
    <ul aria-label={name} className="flex w-full flex-wrap justify-center gap-2">
      {notes.map((pc, i) => {
        const degree = labels[i]!;
        const faded = lit.size > 0 && !lit.has(degree);
        return (
          <li
            key={degree}
            data-degree={degree}
            {...(lit.has(degree) ? { 'data-highlight': '' } : {})}
            // Outside the highlight a chip goes plain: no degree color, still easy to read.
            className={`flex min-w-11 flex-col items-center rounded-ui border px-2 py-1 ${lit.has(degree) ? 'border-2 border-text' : 'border-border'} ${faded ? 'bg-surface-2 text-text' : ''}`}
            style={
              faded
                ? undefined
                : { background: degreeColor(degree), color: degreeLabelColor(degree) }
            }
          >
            <span data-degree-label="" className="text-caption font-semibold">
              {degree}
            </span>
            <span data-degree-note="" className="font-display text-heading font-bold">
              {pc}
            </span>
          </li>
        );
      })}
    </ul>
  );
});
