import { useId, useRef, type PointerEvent } from 'react';
import { Button } from '../ui';
import type { LessonCard } from './types';

/** How far a finger must travel across before a drag counts as a swipe. */
const SWIPE_PX = 50;

type CardsViewProps = {
  cards: readonly LessonCard[];
  index: number;
  onNext: () => void;
  onPrev: () => void;
};

/**
 * The lesson's cards, one at a time (docs/PLAN.md F7.2): swipe left or tap Next to go on, swipe
 * right or tap Back to go back. Next is pinned to the bottom for the thumb; on the last card it starts the quiz.
 */
export function CardsView({ cards, index, onNext, onPrev }: CardsViewProps) {
  const card = cards[index]!;
  const last = index === cards.length - 1;
  const titleId = useId();
  const start = useRef<{ x: number; y: number } | null>(null);

  const down = (e: PointerEvent<HTMLElement>) => {
    // A drag on the fretboard pans the neck; it isn't a swipe between cards.
    const onBoard = (e.target as Element).closest('[data-testid="fretboard"]') !== null;
    start.current = onBoard ? null : { x: e.clientX, y: e.clientY };
  };
  const up = (e: PointerEvent<HTMLElement>) => {
    const from = start.current;
    start.current = null;
    if (!from) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= Math.abs(dy)) return;
    if (dx < 0) onNext();
    else onPrev();
  };

  return (
    <section
      aria-labelledby={titleId}
      data-testid="lesson-card"
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={() => (start.current = null)}
      // Vertical scrolling stays with the browser; sideways drags come here as swipes.
      className="flex flex-1 touch-pan-y flex-col gap-4 px-4 pt-4"
    >
      <p className="text-caption font-semibold tracking-[0.12em] text-gold-text uppercase">
        {`Card ${index + 1} of ${cards.length}`}
      </p>
      <h2 id={titleId} className="text-title leading-tight">
        {card.title}
      </h2>
      <div className="flex flex-col gap-4 text-body">
        <card.Body key={index} />
      </div>
      <div className="sticky bottom-0 -mx-4 mt-auto border-t border-border bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] phone-landscape:static">
        <div className="flex gap-3">
          {/* Swiping right does the same; the button is there for anyone who can't swipe. */}
          {index > 0 && (
            <Button variant="secondary" onClick={onPrev}>
              Back
            </Button>
          )}
          <Button block className="flex-1" onClick={onNext}>
            {last ? 'Start quiz' : 'Next'}
          </Button>
        </div>
      </div>
    </section>
  );
}
