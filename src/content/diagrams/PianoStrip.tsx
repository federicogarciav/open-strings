import { FLAT_NAMES, SHARP_NAMES, chroma } from '../../theory';
import { defineDiagram } from './diagram';
import { pianoStripSchema as schema } from './schemas';

const WHITE_W = 36;
const WHITE_H = 112;
const BLACK_W = 22;
const BLACK_H = 70;

/**
 * `<PianoStrip>`: a strip of piano keys, there to show the gaps: no black key between E and F or
 * between B and C. Which keys are white comes from the note names in src/theory.
 */
export const PianoStrip = defineDiagram('PianoStrip', schema, function PianoStripView(p) {
  const octaves = p.octaves ?? 1;
  const lit = new Set((p.highlight ?? []).map(chroma));
  const names = p.accidentals === 'flats' ? FLAT_NAMES : SHARP_NAMES;
  const keys = Array.from({ length: 12 * octaves }, (_, n) => {
    const c = n % 12;
    return { n, c, white: SHARP_NAMES[c]!.length === 1, note: names[c]! };
  });
  let whiteIndex = 0;
  const placed = keys.map((k) => {
    const x = k.white ? whiteIndex++ * WHITE_W : whiteIndex * WHITE_W - BLACK_W / 2;
    return { ...k, x };
  });
  const width = whiteIndex * WHITE_W;
  const litNames = keys.filter((k) => k.n < 12 && lit.has(k.c)).map((k) => k.note);
  const name =
    p.label ??
    `Piano keys from C to B: no black key between E and F, or between B and C${
      litNames.length > 0 ? `; highlighted: ${litNames.join(', ')}` : ''
    }`;
  const key = (k: (typeof placed)[number]) => (
    <g
      key={k.n}
      data-key={k.white ? 'white' : 'black'}
      data-note={k.note}
      {...(lit.has(k.c) ? { 'data-highlight': '' } : {})}
    >
      <rect
        x={k.x + (k.white ? 0.5 : 0)}
        y={0.5}
        width={(k.white ? WHITE_W : BLACK_W) - 1}
        height={k.white ? WHITE_H : BLACK_H}
        rx={3}
        className={`stroke-text ${lit.has(k.c) ? 'fill-degree-third' : k.white ? 'fill-surface' : 'fill-text'}`}
        strokeWidth={1}
      />
      {k.white && (
        <text
          x={k.x + WHITE_W / 2}
          y={WHITE_H - 10}
          textAnchor="middle"
          className="fill-text text-caption font-semibold"
        >
          {k.note}
        </text>
      )}
    </g>
  );
  return (
    <svg
      role="img"
      aria-label={name}
      viewBox={`0 0 ${width + 1} ${WHITE_H + 1}`}
      className="mx-auto w-full"
      style={{ maxWidth: width + 1 }}
    >
      {placed.filter((k) => k.white).map(key)}
      {placed.filter((k) => !k.white).map(key)}
    </svg>
  );
});
