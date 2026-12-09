import { chordName, chordSymbol } from '../../theory';
import { degreeColor, degreeLabelColor, degreeRole } from '../../ui';
import { defineDiagram, useDiagramTuning } from './diagram';
import { chordBoxNotes } from './positions';
import { chordBoxSchema as schema, defaultChordString } from './schemas';

const STRINGS = 6;
const GAP = 28;
const ROW = 32;
const LEFT = 48;
const TOP = 30;
const DOT = 11;
/** Rows drawn at least. Standard-tuning shapes span at most 4 frets; wider ones get more rows. */
const MIN_ROWS = 4;

/**
 * `<ChordBox root="C" quality="maj">`: a classic chord chart, strings standing up with low E on the
 * left, x for muted and o for open strings. The shape is src/theory's (chordShape).
 */
export const ChordBox = defineDiagram('ChordBox', schema, function ChordBoxView(p) {
  const tuning = useDiagramTuning();
  const rootString = p.triad ? 3 : (p.rootString ?? defaultChordString(p.quality));
  const shape = chordBoxNotes(p, tuning);
  const fretted = shape.filter((n) => n.fret > 0).map((n) => n.fret);
  const highest = Math.max(0, ...fretted);
  // Near the nut, or with open strings ringing, the chart starts at fret 1 and draws the nut;
  // higher up it says where it starts.
  const open = shape.some((n) => n.fret === 0);
  const first = open || highest <= MIN_ROWS ? 1 : Math.min(...fretted);
  const rows = Math.max(MIN_ROWS, highest - first + 1);
  const x = (string: number) => LEFT + (STRINGS - string) * GAP;
  const y = (fret: number) => TOP + (fret - first + 0.5) * ROW;
  const width = LEFT + (STRINGS - 1) * GAP + DOT + 6;
  const height = TOP + rows * ROW + 8;
  const chart = [6, 5, 4, 3, 2, 1]
    .map((s) => shape.find((n) => n.string === s)?.fret ?? 'x')
    .join(' ');
  const name = p.label ?? `${chordName(p.root, p.quality)}, root on string ${rootString}: ${chart}`;

  return (
    <figure className="flex flex-col items-center gap-1">
      <figcaption className="font-display text-heading font-bold">
        {chordSymbol(p.root, p.quality)}
      </figcaption>
      <svg
        role="img"
        aria-label={name}
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
      >
        {Array.from({ length: rows + 1 }, (_, i) => (
          <line
            key={`fret${i}`}
            x1={x(6)}
            x2={x(1)}
            y1={TOP + i * ROW}
            y2={TOP + i * ROW}
            className="stroke-muted"
            strokeWidth={1}
          />
        ))}
        {first === 1 && (
          <line
            data-chord-nut=""
            x1={x(6)}
            x2={x(1)}
            y1={TOP}
            y2={TOP}
            className="stroke-text"
            strokeWidth={5}
          />
        )}
        {[6, 5, 4, 3, 2, 1].map((s) => (
          <line
            key={`s${s}`}
            x1={x(s)}
            x2={x(s)}
            y1={TOP}
            y2={TOP + rows * ROW}
            className="stroke-text"
            strokeWidth={1}
          />
        ))}
        {first > 1 && (
          <text
            x={LEFT - DOT - 6}
            y={y(first) + 4}
            textAnchor="end"
            className="fill-muted text-caption"
          >
            {`${first}fr`}
          </text>
        )}
        {[6, 5, 4, 3, 2, 1].map((s) => {
          const note = shape.find((n) => n.string === s);
          if (note && note.fret > 0) return null;
          const muted = !note;
          return (
            <text
              key={`top${s}`}
              {...(muted ? { 'data-chord-muted': '' } : { 'data-chord-open': '' })}
              x={x(s)}
              y={TOP - 10}
              textAnchor="middle"
              className="fill-text text-caption font-semibold"
            >
              {muted ? 'x' : 'o'}
            </text>
          );
        })}
        {shape
          .filter((n) => n.fret > 0)
          .map((n) => {
            const cx = x(n.string);
            const cy = y(n.fret);
            const fill = { fill: degreeColor(n.label) };
            return (
              <g key={`${n.string}:${n.fret}`} data-chord-dot="" data-degree={n.label}>
                {degreeRole(n.label) === 'root' ? (
                  <rect
                    x={cx - DOT}
                    y={cy - DOT}
                    width={DOT * 2}
                    height={DOT * 2}
                    rx={4}
                    style={fill}
                  />
                ) : (
                  <circle cx={cx} cy={cy} r={DOT} style={fill} />
                )}
                <text
                  x={cx}
                  y={cy + 4}
                  textAnchor="middle"
                  className="text-[11px] font-semibold"
                  style={{ fill: degreeLabelColor(n.label) }}
                >
                  {n.label}
                </text>
              </g>
            );
          })}
      </svg>
    </figure>
  );
});
