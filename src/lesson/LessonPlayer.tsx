import { useEffect, useId, useRef, useState } from 'react';
import {
  RESUME_HEARTS,
  createLessonSession,
  currentQuestion,
  quizProgress,
  sessionReducer,
  sessionSummary,
  type SessionEvent,
  type SessionState,
} from '../engine';
import { LessonTuning } from '../content/diagrams/diagram';
import { TuningBadge } from '../features/practice/TuningBadge';
import { QuestionView } from '../quiz';
import { useSettingsStore, type SrsItem } from '../storage';
import { TUNINGS } from '../theory';
import {
  Button,
  CloseIcon,
  HeartBar,
  IconButton,
  ProgressBar,
  Sheet,
  useShortcuts,
  useTitle,
} from '../ui';
import { CardsView } from './CardsView';
import { LessonResults } from './LessonResults';
import type { Lesson } from './types';
import { useLessonRecorder, type LessonOutcome } from './useLessonRecorder';

type LessonPlayerProps = {
  lesson: Lesson;
  /** Seeds the questions: the same seed gives the same lesson. */
  seed: number;
  /** Leaves the lesson: after the results, or a confirmed quit. */
  onExit: () => void;
  /** Every lesson of this lesson's unit, to tell when finishing it completes the unit. */
  unitLessonIds?: readonly string[];
  /** The player's SRS items: the refill round asks the strongest first (F12.3). */
  srsItems?: readonly SrsItem[];
};

/**
 * The lesson player (docs/PLAN.md F7): cards, then the quiz with hearts and the refill round, then
 * the results. The whole session lives in this one component's state, above anything that changes
 * with the orientation, so rotating the phone keeps the player where they were.
 */
export function LessonPlayer({ lesson, seed, onExit, unitLessonIds, srsItems }: LessonPlayerProps) {
  const recorder = useLessonRecorder(lesson, unitLessonIds);
  const settingsTuning = useSettingsStore((s) => s.settings.tuning);
  // A lesson that sets its own tuning (a drop D lesson, say) is asked in it, cards and quiz alike.
  const tuningId = lesson.tuning ?? settingsTuning;
  const [session, setSession] = useState<SessionState>(() =>
    createLessonSession({
      quiz: lesson.quiz,
      tuning: TUNINGS[tuningId],
      seed,
      hearts: recorder.hearts,
      cardCount: lesson.cards.length,
      startedAt: recorder.clock().getTime(),
      srsItems,
    }),
  );
  const [outcome, setOutcome] = useState<LessonOutcome | null>(null);
  const [quitting, setQuitting] = useState(false);
  useTitle(lesson.title);
  // The verdict's extra line when a wrong answer cost a heart (F16.2).
  const [note, setNote] = useState<string | null>(null);
  const outId = useId();
  const shown = currentQuestion(session);

  // When the question on screen appeared, to time the answer.
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = recorder.clock().getTime();
  }, [shown?.key, recorder]);

  // A new card, screen or question starts at the top, or a landscape phone would open it scrolled
  // to where Next was. Rotating changes none of these, so it keeps the player's place.
  // Focus goes to the new screen's heading too, so screen readers announce it and keyboard users
  // carry on from there instead of from the top of the page.
  const screenKey = `${session.phase}:${session.cardIndex}:${shown?.key ?? ''}`;
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    const heading = mainRef.current?.querySelector<HTMLElement>('h2');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [screenKey]);

  // The latest state, ahead of the next render: two quick swipes must both count, and the saves
  // need the state each event produced.
  const latest = useRef(session);
  const dispatch = (event: SessionEvent): { before: SessionState; next: SessionState } => {
    const before = latest.current;
    const next = sessionReducer(before, event);
    latest.current = next;
    setSession(next);
    return { before, next };
  };

  const answered = (correct: boolean) => {
    const at = recorder.clock().getTime();
    const { before, next } = dispatch({ type: 'answer', correct, ms: at - shownAt.current, at });
    if (next !== before) recorder.answered(next.answers.at(-1)!, next.hearts);
    setNote(next.hearts < before.hearts ? `You lost a heart, ${next.hearts} left.` : null);
  };

  const proceed = () => {
    setNote(null);
    const { before, next } = dispatch({ type: 'continue' });
    if (next.phase === 'results' && before.phase !== 'results') {
      const { accuracy, mistakes } = sessionSummary(next);
      setOutcome(recorder.finished({ accuracy, mistakes, hearts: next.hearts }));
    }
  };

  // F16.4: Esc asks to quit, as the close button does. In the sheet, Esc closes it (the dialog's).
  useShortcuts((e) => {
    if (e.key !== 'Escape' || session.phase === 'results') return;
    // The sheet opens before this key's default action, which would close it again at once.
    e.preventDefault();
    setQuitting(true);
  });

  const inCards = session.phase === 'cards';
  const progress = inCards ? (session.cardIndex + 1) / session.cardCount : quizProgress(session);
  const progressLabel = inCards
    ? `Card ${session.cardIndex + 1} of ${session.cardCount}`
    : 'Quiz progress';

  return (
    <main
      ref={mainRef}
      aria-label={lesson.title}
      className="mx-auto flex min-h-dvh w-full max-w-xl flex-col landscape:max-w-5xl pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]"
    >
      {session.phase !== 'results' && (
        // Rosewood in the quiz, so the question's neck joins it (F16.2); the cards stay on paper.
        <header
          className={`sticky top-0 z-10 flex items-center gap-3 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pr-4 pb-2 ${inCards ? 'bg-bg' : 'on-wood'}`}
        >
          <IconButton
            label="Quit lesson"
            onClick={() => setQuitting(true)}
            className={inCards ? '' : 'text-on-primary! enabled:hover:bg-text/40!'}
          >
            <CloseIcon />
          </IconButton>
          <div className="flex-1">
            <ProgressBar value={progress} label={progressLabel} onWood={!inCards} />
          </div>
          {lesson.tuning && lesson.tuning !== settingsTuning && (
            <TuningBadge tuning={lesson.tuning} />
          )}
          {!inCards && <HeartBar hearts={session.hearts} />}
        </header>
      )}

      {inCards && (
        <LessonTuning value={lesson.tuning}>
          <CardsView
            cards={lesson.cards}
            index={session.cardIndex}
            onNext={() => dispatch({ type: 'nextCard' })}
            onPrev={() => dispatch({ type: 'prevCard' })}
          />
        </LessonTuning>
      )}

      {session.phase === 'outOfHearts' && (
        <section
          aria-labelledby={outId}
          className="flex flex-1 flex-col gap-4 px-4 pt-8 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <h2 id={outId} className="text-title leading-tight">
            Out of hearts
          </h2>
          <p className="text-body">
            {`Refill round: answer ${RESUME_HEARTS} easy questions right to win your hearts back. Then the lesson picks up where you stopped.`}
          </p>
          <div className="mt-auto">
            <Button block onClick={() => dispatch({ type: 'startRefill' })}>
              Start refill round
            </Button>
          </div>
        </section>
      )}

      {shown && (
        <div className="flex flex-1 flex-col">
          {shown.source === 'refill' && (
            <p className="px-4 pt-3 text-caption font-semibold tracking-[0.12em] text-gold-text uppercase">
              Refill round
            </p>
          )}
          <QuestionView
            fill
            key={shown.key}
            question={shown.question}
            onAnswered={({ correct }) => answered(correct)}
            onContinue={proceed}
            stage
            note={note}
          />
        </div>
      )}

      {session.phase === 'results' && outcome && (
        <LessonResults
          summary={sessionSummary(session)}
          outcome={outcome}
          seed={seed}
          onContinue={onExit}
        />
      )}

      <Sheet open={quitting} title="Quit this lesson?" onClose={() => setQuitting(false)}>
        <p className="text-body">
          Your answers so far are saved, but the lesson won't count as done.
        </p>
        <Button block onClick={onExit}>
          Quit
        </Button>
        <Button block variant="secondary" onClick={() => setQuitting(false)}>
          Keep going
        </Button>
      </Sheet>
    </main>
  );
}
