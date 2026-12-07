import { chroma, circleOfFifths, keySignature, relativeKey } from '../../theory';
import { defineDiagram } from './diagram';
import { circleOfFifthsSchema as schema } from './schemas';

const SIZE = 300;
const C = SIZE / 2;
/** Radii: the keys, their signatures just inside, then the minor ring. */
const KEYS = 124;
const SIGNATURES = 100;
const MINOR_EDGE = 84;
const MINORS = 64;

const at = (i: number, r: number) => {
  const angle = ((i * 30 - 90) * Math.PI) / 180;
  return { x: C + r * Math.cos(angle), y: C + r * Math.sin(angle) };
};

/**
 * `<CircleOfFifths highlight={['G']}>`: the twelve major keys a 5th apart, with how many sharps or
 * flats each has, all from src/theory. Each step clockwise adds a sharp.
 */
export const CircleOfFifths = defineDiagram('CircleOfFifths', schema, function CircleView(p) {
  const lit = new Set((p.highlight ?? []).map(chroma));
  const keys = circleOfFifths('major').map((tonic, i) => {
    const sig = keySignature({ tonic, mode: 'major' });
    const mark = sig.type === 'sharps' ? '#' : 'b';
    return {
      i,
      tonic,
      signature: sig.count === 0 ? '' : `${sig.count}${mark}`,
      minor: `${relativeKey({ tonic, mode: 'major' }).tonic}m`,
      lit: lit.has(chroma(tonic)),
    };
  });
  const name =
    p.label ??
    `Circle of fifths: ${keys.map((k) => k.tonic).join(', ')}${p.minor ? `; relative minors ${keys.map((k) => k.minor).join(', ')}` : ''}`;
  return (
    <svg
      role="img"
      aria-label={name}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="mx-auto w-full max-w-[300px]"
    >
      <circle cx={C} cy={C} r={KEYS + 22} className="fill-surface stroke-border" strokeWidth={1} />
      {p.minor && (
        <circle
          cx={C}
          cy={C}
          r={MINOR_EDGE}
          className="fill-surface-2 stroke-border"
          strokeWidth={1}
        />
      )}
      {keys.map((k) => {
        const outer = at(k.i, KEYS);
        const sig = at(k.i, SIGNATURES);
        const inner = at(k.i, MINORS);
        return (
          <g key={k.tonic}>
            {k.lit && <circle cx={outer.x} cy={outer.y} r={17} className="fill-text" />}
            <text
              data-circle-key=""
              {...(k.lit ? { 'data-highlight': '' } : {})}
              x={outer.x}
              y={outer.y + 5}
              textAnchor="middle"
              className={`font-display text-body font-bold ${k.lit ? 'fill-on-primary' : 'fill-text'}`}
            >
              {k.tonic}
            </text>
            <text
              data-circle-signature=""
              x={sig.x}
              y={sig.y + 4}
              textAnchor="middle"
              className="fill-muted text-[11px]"
            >
              {k.signature}
            </text>
            {p.minor && (
              <text
                data-circle-minor=""
                x={inner.x}
                y={inner.y + 4}
                textAnchor="middle"
                className="fill-text text-[12px] font-semibold"
              >
                {k.minor}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
});
