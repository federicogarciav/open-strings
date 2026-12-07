import { degreeLabelIsInk, degreeRole } from '../ui/degreeColor';
import './fretboard.css';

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
/** The outline ring, as .mk-outline draws it in fretboard.css. */
const OUTLINE = 3;

/**
 * One note on the neck, in its degree color with a 2 px ivory ring (section 7). The root is a
 * rounded square so it reads without color. Ghost is a faint hint; outline is a ring only.
 */
export function Marker(props: MarkerProps) {
  const { cx, cy, degree = '', text, variant, pulse, motion, textRotation = 0 } = props;
  const isRoot = degreeRole(degree) === 'root';
  const outline = variant === 'outline';
  const animate = pulse && motion === 'full';
  // Paint comes from shared rules in fretboard.css, keyed on these classes (see there for why).
  const ink = variant === 'filled' && degreeLabelIsInk(degree);
  const className = `mk mk-${degreeRole(degree)} mk-${variant}${ink ? ' mk-ink' : ''}${animate ? ' mk-pulse' : ''}`;

  return (
    <g
      data-marker=""
      data-degree={props.degree}
      data-variant={variant}
      data-string-pos={props.string}
      data-fret-pos={props.fret}
      data-motion={motion}
      role="img"
      aria-label={props.description}
      className={className}
      // Scale about the marker's own centre, given in board units. transform-box: fill-box would
      // do the same but makes the browser measure the label text first, which cost most of a
      // frame on a busy 24-fret board.
      style={animate ? { transformOrigin: `${cx}px ${cy}px` } : undefined}
    >
      {outline &&
        (isRoot ? (
          <rect
            className="mk-halo"
            x={cx - ROOT_SIDE / 2 - OUTLINE / 2 - 1}
            y={cy - ROOT_SIDE / 2 - OUTLINE / 2 - 1}
            width={ROOT_SIDE + OUTLINE + 2}
            height={ROOT_SIDE + OUTLINE + 2}
            rx={ROOT_CORNER + 1}
          />
        ) : (
          <circle className="mk-halo" cx={cx} cy={cy} r={MARKER_RADIUS + OUTLINE / 2 + 1} />
        ))}
      {isRoot ? (
        <rect
          data-marker-shape=""
          className="mk-shape"
          x={cx - ROOT_SIDE / 2}
          y={cy - ROOT_SIDE / 2}
          width={ROOT_SIDE}
          height={ROOT_SIDE}
          rx={ROOT_CORNER}
        />
      ) : (
        <circle data-marker-shape="" className="mk-shape" cx={cx} cy={cy} r={MARKER_RADIUS} />
      )}
      {text !== undefined && (
        <text
          className="mk-text"
          x={cx}
          y={cy}
          transform={textRotation === 0 ? undefined : `rotate(${textRotation} ${cx} ${cy})`}
        >
          {text}
        </text>
      )}
    </g>
  );
}
