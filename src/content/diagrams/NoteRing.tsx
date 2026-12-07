import { FLAT_NAMES, SHARP_NAMES, chroma, type PitchClass } from '../../theory';
import { defineDiagram } from './diagram';
import { noteRingSchema as schema } from './schemas';

const SIZE = 264;
const CENTER = SIZE / 2;
const RADIUS = 104;
const SPOT = 22;

function nameAt(i: number, labels: 'sharps' | 'flats' | 'both'): string {
  const sharp = SHARP_NAMES[i]!;
  const flat = FLAT_NAMES[i]!;
  if (sharp === flat || labels === 'sharps') return sharp;
  return labels === 'flats' ? flat : `${sharp}/${flat}`;
}

const chromas = (notes: readonly PitchClass[] = []) => new Set(notes.map(chroma));

/** `<NoteRing>`: the 12 notes round a circle like a clock, C at the top, a half step apart. */
export const NoteRing = defineDiagram('NoteRing', schema, function NoteRingView(p) {
  const labels = p.labels ?? 'sharps';
  const highlight = chromas(p.highlight);
  const roots = chromas(p.roots);
  const spots = SHARP_NAMES.map((sharp, i) => {
    const natural = sharp.length === 1;
    const angle = ((i * 30 - 90) * Math.PI) / 180;
    return {
      i,
      natural,
      name: natural || !p.naturalsOnly ? nameAt(i, labels) : null,
      x: CENTER + RADIUS * Math.cos(angle),
      y: CENTER + RADIUS * Math.sin(angle),
    };
  });
  const named = spots.flatMap((s) => (s.name ? [s.name] : []));
  const name =
    p.label ??
    `The 12 notes in a circle, a half step apart${p.naturalsOnly ? ', letters only' : ''}: ${named.join(', ')}`;
  return (
    <svg
      role="img"
      aria-label={name}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="mx-auto w-full max-w-[264px]"
    >
      <circle
        cx={CENTER}
        cy={CENTER}
        r={RADIUS}
        className="fill-none stroke-border"
        strokeWidth={2}
      />
      {spots.map((s) => {
        const isRoot = roots.has(s.i);
        const lit = highlight.has(s.i);
        const fill = isRoot
          ? 'fill-degree-root'
          : lit
            ? 'fill-text'
            : s.natural
              ? 'fill-surface'
              : 'fill-surface-2';
        const ink = isRoot || lit ? 'fill-on-primary' : 'fill-text';
        const r = s.natural || s.name ? SPOT : SPOT / 2;
        return (
          <g
            key={s.i}
            data-ring-spot={s.i}
            {...(lit ? { 'data-highlight': '' } : {})}
            {...(isRoot ? { 'data-root': '' } : {})}
          >
            {isRoot ? (
              <rect
                x={s.x - r}
                y={s.y - r}
                width={r * 2}
                height={r * 2}
                rx={6}
                className={`${fill} stroke-on-primary`}
                strokeWidth={2}
              />
            ) : (
              <circle cx={s.x} cy={s.y} r={r} className={`${fill} stroke-text`} strokeWidth={1} />
            )}
            {s.name && (
              <text
                data-ring-note=""
                x={s.x}
                y={s.y + 4}
                textAnchor="middle"
                className={`${ink} font-semibold ${s.name.length > 2 ? 'text-[10px]' : 'text-caption'}`}
              >
                {s.name}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
});
