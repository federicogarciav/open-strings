import { useEffect, useRef, useState } from 'react';
import {
  PRACTICE_SET_SIZE,
  createPractice,
  practiceProgress,
  practiceReducer,
  practiceSummary,
  type DrillLevel,
  type PracticeEvent,
  type PracticeLength,
  type PracticeState,
} from '../../engine';
import { QuestionView } from '../../quiz';
import { TUNINGS, type TuningId } from '../../theory';
import { CloseIcon, IconButton, ProgressBar } from '../../ui';
import { PracticeResults } from './PracticeResults';
import { TuningBadge } from './TuningBadge';
import { usePracticeRecorder, type PracticeOutcome } from './usePracticeRecorder';

type PracticeRunProps = {
  title: string;
  level: DrillLevel;
  tuning: TuningId;
  length: PracticeLength;
  /** Seeds the questions: the same seed gives the same run. */
  seed: number;
  /** Leaves after the results. */
  onExit: () => void;
};

/**
 * A practice run (docs/PLAN.md F11.2): questions from one drill level, no hearts, a set of 20 or
 * endless. End practice is always there and goes straight to the results: every answer is saved
 * as it is given, so nothing is lost. The run lives in this component's state, above anything
 * that changes with the orientation, so rotating the phone keeps it where it was.
 */
export function PracticeRun({ title, level, tuning, length, seed, onExit }: PracticeRunProps) {
  const recorder = usePracticeRecorder();
  const [run, setRun] = useState<PracticeState>(() =>
    createPractice({
      level,
      tuning: TUNINGS[tuning],
      seed,
      length,
      startedAt: recorder.clock().getTime(),
    }),
  );
  const [outcome, setOutcome] = useState<PracticeOutcome | null>(null);

  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = recorder.clock().getTime();
  }, [run.question, recorder]);

  // A new question starts at the top with its heading focused, as in the lesson player.
  const mainRef = useRef<HTMLElement>(null);
  // Which question is up, from 0: the same between Check and Continue, so checking keeps focus.
  const shownIndex = run.answers.length - (run.pending ? 1 : 0);
  const screenKey = run.phase === 'results' ? 'results' : `question:${shownIndex}`;
  useEffect(() => {
    window.scrollTo(0, 0);
    const heading = mainRef.current?.querySelector<HTMLElement>('h2');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [screenKey]);

  const latest = useRef(run);
  const dispatch = (event: PracticeEvent) => {
    const before = latest.current;
    const next = practiceReducer(before, event);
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

  const progress = practiceProgress(run);
  const answeredCount = run.answers.length;
  const questionNumber = Math.min(PRACTICE_SET_SIZE, shownIndex + 1);

  return (
    <main
      ref={mainRef}
      aria-label={title}
      className="mx-auto flex min-h-dvh w-full max-w-xl flex-col landscape:max-w-5xl pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]"
    >
      {run.phase === 'question' && (
        <>
          <header className="sticky top-0 z-10 flex items-center gap-3 bg-bg px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pr-4 pb-2">
            <IconButton
              label="End practice"
              onClick={() => dispatch({ type: 'end', at: recorder.clock().getTime() })}
            >
              <CloseIcon />
            </IconButton>
            <div className="flex-1">
              {progress === null ? (
                <p data-testid="practice-count" className="text-body font-semibold tabular-nums">
                  {`${answeredCount} answered`}
                </p>
              ) : (
                <ProgressBar
                  value={progress}
                  label={`Question ${questionNumber} of ${PRACTICE_SET_SIZE}`}
                />
              )}
            </div>
            <TuningBadge tuning={tuning} />
          </header>
          <div className="flex flex-1 flex-col">
            <QuestionView
              fill
              question={run.question}
              onAnswered={({ correct }) => answered(correct)}
              onContinue={() => dispatch({ type: 'continue', at: recorder.clock().getTime() })}
            />
          </div>
        </>
      )}

      {run.phase === 'results' && outcome && (
        <PracticeResults
          summary={practiceSummary(run)}
          outcome={outcome}
          seed={seed}
          onContinue={onExit}
        />
      )}
    </main>
  );
}
