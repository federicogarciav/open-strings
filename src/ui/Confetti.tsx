import { useMemo } from 'react';
import { createRng } from '../engine/rng';
import { useReducedMotion } from './motion';

type ConfettiProps = {
  /** Small for a lesson, big for a unit or a streak milestone (section 5). */
  size: 'small' | 'big';
  /** Places the pieces: the same seed gives the same confetti. */
  seed: number;
};

const COUNT = { small: 24, big: 64 } as const;

// The degree colors and gold: the guitar finishes of section 7.
const COLORS = [
  'var(--degree-root)',
  'var(--degree-third)',
  'var(--degree-fifth)',
  'var(--degree-seventh)',
  'var(--degree-blue)',
  'var(--gold)',
];

/**
 * Confetti falling once over the screen (docs/PLAN.md F10.2). Decoration only: hidden from screen
 * readers, never in the way of a tap, and not drawn at all when motion is reduced.
 */
export function Confetti({ size, seed }: ConfettiProps) {
  const reduced = useReducedMotion();
  const pieces = useMemo(() => {
    const rng = createRng(seed);
    return Array.from({ length: COUNT[size] }, (_, i) => ({
      left: Math.round(rng() * 1000) / 10,
      delay: Math.round(rng() * 400),
      duration: 1200 + Math.round(rng() * 900),
      drift: Math.round((rng() - 0.5) * 120),
      spin: Math.round(360 + rng() * 540),
      wide: rng() < 0.5,
      color: COLORS[i % COLORS.length]!,
    }));
  }, [size, seed]);

  if (reduced) return null;
  return (
    <div
      data-testid="confetti"
      data-size={size}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-20 overflow-hidden"
    >
      {pieces.map((p, i) => (
        <i
          key={i}
          className={`confetti-piece absolute -top-4 block rounded-[1px] ${p.wide ? 'h-1.5 w-2.5' : 'h-2.5 w-1.5'}`}
          style={
            {
              left: `${p.left}%`,
              backgroundColor: p.color,
              animationDelay: `${p.delay}ms`,
              animationDuration: `${p.duration}ms`,
              '--drift': `${p.drift}px`,
              '--spin': `${p.spin}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
