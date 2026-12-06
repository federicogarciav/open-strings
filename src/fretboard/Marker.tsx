import { degreeColor, degreeLabelColor, degreeRole } from '../ui/degreeColor';

export type MarkerVariant = 'filled' | 'ghost' | 'outline';

type MarkerProps = {
  cx: number;
  cy: number;
  string: number;
  fret: number;
  degree?: string;
  /** Text inside the marker, if any. */
  text?: string;
  /** What a screen reader hears. */
  description: string;
  variant: MarkerVariant;
  pulse: boolean;
  motion: 'full' | 'reduced';
  /** Turns the label about its centre, in degrees: -90 on the vertical board keeps it upright. */
  textRotation?: number;
};

/** Fits a 44 px row with room for the ivory ring. */
export const MARKER_RADIUS = 15;
// The root square is a touch smaller than the circle's box, so both read as the same size.
const ROOT_SIDE = MARKER_RADIUS * 1.8;
const ROOT_CORNER = 5;
const RING = 2;
const OUTLINE = 3;

/**
 * One note on the neck, in its degree color with a 2 px ivory ring (section 7). The root is a
 * rounded square so it reads without color. Ghost is a faint hint; outline is a ring only.
 */
export function Marker(props: MarkerProps) {
  const { cx, cy, degree, text, variant, pulse, motion, textRotation = 0 } = props;
  const color = degreeColor(degree ?? '');
  const isRoot = degreeRole(degree ?? '') === 'root';
  const outline = variant === 'outline';
  const shapeStyle = {
    // Outline shows the wood inside the ring, not the string running through the label.
    fill: outline ? 'var(--wood)' : color,
    stroke: outline ? color : 'var(--on-primary)',
    strokeWidth: outline ? OUTLINE : RING,
    // Ghost fades the shape only: its label stays full ivory so it can still be read.
    opacity: variant === 'ghost' ? 0.45 : 1,
  };
  // Outline drops the ivory ring for the degree color, so a thin ivory halo keeps it off the wood.
  const halo = outline ? MARKER_RADIUS + OUTLINE / 2 + 1 : 0;
  const labelColor = variant === 'filled' ? degreeLabelColor(degree ?? '') : 'var(--on-primary)';
  const animate = pulse && motion === 'full';

  return (
    <g
      data-marker=""
      data-degree={degree}
      data-variant={variant}
      data-string-pos={props.string}
      data-fret-pos={props.fret}
      data-motion={motion}
      role="img"
      aria-label={props.description}
      className="pointer-events-none"
      style={{
        // Scale about the marker's own centre, given in board units. transform-box: fill-box would
        // do the same but makes the browser measure the label text first, which cost most of a
        // frame on a busy 24-fret board.
        transformOrigin: `${cx}px ${cy}px`,
        animation: animate ? 'pulse-once 250ms ease-out' : 'none',
      }}
    >
      {outline &&
        (isRoot ? (
          <rect
            x={cx - ROOT_SIDE / 2 - OUTLINE / 2 - 1}
            y={cy - ROOT_SIDE / 2 - OUTLINE / 2 - 1}
            width={ROOT_SIDE + OUTLINE + 2}
            height={ROOT_SIDE + OUTLINE + 2}
            rx={ROOT_CORNER + 1}
            style={{ fill: 'none', stroke: 'var(--on-primary)', strokeWidth: 1 }}
          />
        ) : (
          <circle
            cx={cx}
            cy={cy}
            r={halo}
            style={{ fill: 'none', stroke: 'var(--on-primary)', strokeWidth: 1 }}
          />
        ))}
      {isRoot ? (
        <rect
          data-marker-shape=""
          x={cx - ROOT_SIDE / 2}
          y={cy - ROOT_SIDE / 2}
          width={ROOT_SIDE}
          height={ROOT_SIDE}
          rx={ROOT_CORNER}
          style={shapeStyle}
        />
      ) : (
        <circle data-marker-shape="" cx={cx} cy={cy} r={MARKER_RADIUS} style={shapeStyle} />
      )}
      {text !== undefined && (
        <text
          x={cx}
          y={cy}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={13}
          fontWeight={600}
          transform={textRotation === 0 ? undefined : `rotate(${textRotation} ${cx} ${cy})`}
          style={{ fill: labelColor }}
        >
          {text}
        </text>
      )}
    </g>
  );
}
