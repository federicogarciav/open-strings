import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import {
  createReview,
  reviewItems,
  reviewProgress,
  reviewReducer,
  reviewSummary,
  type ReviewEvent,
  type ReviewState,
} from '../../engine';
import { QuestionView } from '../../quiz';
import { currentStorage, useSettingsStore, type SrsItem } from '../../storage';
import { TUNINGS, type TuningId } from '../../theory';
import { CloseIcon, IconButton, ProgressBar, useTitle } from '../../ui';
import { PracticeResults } from './PracticeResults';
import { TuningBadge } from './TuningBadge';
import { usePracticeRecorder, type PracticeOutcome } from './usePracticeRecorder';
import { useSrsItems } from './useSrsItems';

/**
 * `#/review`, full screen with no tab bar (docs/PLAN.md F12.3): the due SRS items, then the
 * weakest, up to 15. `?seed=` pins the questions (the e2e tests use it). With nothing to review it
 * goes back to the Practice tab. Leaving replaces it in the history, as a practice run does.
 */
export function ReviewRoute() {
  useTitle('Review');
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const tuning = useSettingsStore((s) => s.settings.tuning);
  const items = useSrsItems();
  const [seed] = useState(() => {
    const pinned = Number.parseInt(query.get('seed') ?? '', 10);
    return Number.isSafeInteger(pinned) ? pinned : currentStorage().clock().getTime() % 2 ** 31;
  });

  if (items === null) return <main aria-busy="true" className="min-h-dvh" />;
  if (reviewItems(items, tuning, currentStorage().clock()).length === 0) {
    return <Navigate to="/practice" replace />;
  }
  return (
    <ReviewRun
      items={items}
      tuning={tuning}
      seed={seed}
      onExit={() => navigate('/practice', { replace: true })}
    />
  );
}

/**
 * A review: like a practice run (no hearts, 1 XP per right answer, End review any time), but each
 * answer moves its item between Leitner boxes. Everything is saved as it is answered.
 */
function ReviewRun({
  items,
  tuning,
  seed,
  onExit,
}: {
  items: SrsItem[];
  tuning: TuningId;
  seed: number;
  onExit: () => void;
}) {
  const recorder = usePracticeRecorder('review');
  const [run, setRun] = useState<ReviewState>(() => {
    const now = recorder.clock();
    return createReview({ items, tuning: TUNINGS[tuning], seed, now, startedAt: now.getTime() });
  });
  const [outcome, setOutcome] = useState<PracticeOutcome | null>(null);

  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = recorder.clock().getTime();
  }, [run.index, recorder]);

  // A new question starts at the top with its heading focused, as in a practice run.
  const mainRef = useRef<HTMLElement>(null);
  const screenKey = run.phase === 'results' ? 'results' : `question:${run.index}`;
  useEffect(() => {
    window.scrollTo(0, 0);
    const heading = mainRef.current?.querySelector<HTMLElement>('h2');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [screenKey]);

  const latest = useRef(run);
  const dispatch = (event: ReviewEvent) => {
    const before = latest.current;
    const next = reviewReducer(before, event);
    latest.current = next;
    setRun(next);
    if (next.phase === 'results' && before.phase !== 'results') {
      setOutcome({ ...recorder.outcome });
    }
    return { before, next };
  };

  const answered = (correct: boolean) => {
    const at = recorder.clock().getTime();
    const { before, next } = dispatch({ type: 'answer', correct, ms: at - shownAt.current, at });
    if (next !== before) recorder.answered(next.answers.at(-1)!);
  };

  return (
    <main
      ref={mainRef}
      aria-label="Review"
      className="mx-auto flex min-h-dvh w-full max-w-xl flex-col landscape:max-w-5xl pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]"
    >
      {run.phase === 'question' && (
        <>
          <header className="sticky top-0 z-10 flex items-center gap-3 bg-bg px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pr-4 pb-2">
            <IconButton
              label="End review"
              onClick={() => dispatch({ type: 'end', at: recorder.clock().getTime() })}
            >
              <CloseIcon />
            </IconButton>
            <div className="flex-1">
              <ProgressBar
                value={reviewProgress(run)}
                label={`Question ${run.index + 1} of ${run.questions.length}`}
              />
            </div>
            <TuningBadge tuning={tuning} />
          </header>
          <div className="flex flex-1 flex-col">
            <QuestionView
              fill
              key={run.index}
              question={run.questions[run.index]!}
              onAnswered={({ correct }) => answered(correct)}
              onContinue={() => dispatch({ type: 'continue', at: recorder.clock().getTime() })}
            />
          </div>
        </>
      )}

      {run.phase === 'results' && outcome && (
        <PracticeResults
          title="Review done"
          summary={reviewSummary(run)}
          outcome={outcome}
          seed={seed}
          onContinue={onExit}
        />
      )}
    </main>
  );
}
