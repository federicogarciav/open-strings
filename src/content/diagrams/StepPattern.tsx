import { intervalBetween, scaleName, scaleNotes } from '../../theory';
import { defineDiagram } from './diagram';
import { stepPatternSchema as schema } from './schemas';

const STEP_NAME: Record<number, string> = { 1: 'H', 2: 'W', 3: 'W+H' };

/**
 * `<StepPattern scale="major">`: a scale as a row of steps (W W H W W W H), each box as wide as its
 * step, with the notes under the joins when a root is given.
 */
export const StepPattern = defineDiagram('StepPattern', schema, function StepPatternView(p) {
  const notes = p.scale ? scaleNotes(p.root ?? 'C', p.scale) : [];
  const semitones = p.scale
    ? notes.map((pc, i) => intervalBetween(pc, notes[(i + 1) % notes.length]!).semitones)
    : (p.steps ?? []).map((s) => (s === 'W' ? 2 : 1));
  const total = semitones.reduce((a, b) => a + b, 0);
  const shownNotes = p.root ? [...notes, notes[0]!] : [];
  const offsets = semitones.reduce<number[]>((acc, s) => [...acc, acc[acc.length - 1]! + s], [0]);
  const names = semitones.map((s) => STEP_NAME[s] ?? `${s} frets`);
  const name =
    p.label ??
    `${p.scale ? `${p.root ? `${p.root} ` : ''}${scaleName(p.scale)} steps` : 'Steps'}: ${names.join(' ')}`;
  return (
    <figure role="img" aria-label={name} className="flex w-full flex-col gap-1">
      <div className="flex w-full gap-1" aria-hidden="true">
        {names.map((n, i) => (
          <div
            key={i}
            data-step=""
            style={{ flexGrow: semitones[i] }}
            className={`flex h-11 basis-0 items-center justify-center rounded-ui border border-text text-caption font-semibold ${n === 'H' ? 'bg-surface-2' : 'bg-surface'}`}
          >
            {n}
          </div>
        ))}
      </div>
      {shownNotes.length > 0 && (
        <div className="relative h-5 w-full" aria-hidden="true">
          {shownNotes.map((pc, i) => (
            <span
              key={i}
              data-step-note=""
              className="absolute -translate-x-1/2 text-caption font-semibold"
              style={{ left: `${(offsets[i]! / total) * 100}%` }}
            >
              {pc}
            </span>
          ))}
        </div>
      )}
    </figure>
  );
});
