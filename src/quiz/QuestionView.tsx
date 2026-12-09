import { useEffect, useId, useRef, useState, type ComponentType } from 'react';
import { useAudio, type AudioEngine } from '../audio';
import { isChoiceQuestion, isTapQuestion, type Question, type Sound } from '../engine';
import { parseNote } from '../theory';
import { Button, useShortcuts } from '../ui';
import { useMotionAttr } from '../ui/motion';
import type { BodyProps, Result } from './bodies';
import { canCheck, checkAnswer, emptyResponse, type Response } from './check';
import { QUESTION_COMPONENTS } from './questions';

export type QuestionViewProps = {
  question: Question;
  /** Called once, when the player checks. */
  onAnswered?: (result: { correct: boolean; response: Response }) => void;
  /** Called with Continue, after the feedback. */
  onContinue?: () => void;
  /**
   * Fill the rest of a full-height flex column (a player with its own header) instead of a whole
   * screen of its own, so the header and the question together never overflow the screen.
   */
  fill?: boolean;
  /** The lesson's rosewood stage: the prompt on wood, and a board question's neck edge to edge. */
  stage?: boolean;
  /** One more line for the verdict, like a lost heart. */
  note?: string | null;
};

function play(audio: AudioEngine, sound: Sound) {
  const notes = sound.notes.map(parseNote);
  if (notes.length === 1) audio.playNote(notes[0]!);
  else audio.playNotes(notes, sound.mode);
}

/** The right answer in words, for the wrong-answer panel. */
function answerText(q: Question): string {
  if (isTapQuestion(q)) return 'The right spots are marked on the board.';
  if (isChoiceQuestion(q)) return `Answer: ${q.payload.options[q.answer]}`;
  return `Answer: ${q.answer.join(' ')}`;
}

/**
 * One question, one-handed: the prompt, the way to answer, and the Check button pinned to the
 * bottom, on a phone and on a computer alike. A phone on its side is too short to pin it over the
 * neck, so there it follows.
 * Right = green pulse and the note sound; wrong = a short shake and the right answer shown
 * (docs/PLAN.md section 7).
 */
// One key per question object: a new question starts from nothing (no leftover taps, picks or
// feedback), even when it is the same question again, like a missed one coming back in a lesson.
const runKeys = new WeakMap<Question, number>();
let nextRunKey = 0;
function runKey(q: Question): number {
  let k = runKeys.get(q);
  if (k === undefined) {
    k = nextRunKey++;
    runKeys.set(q, k);
  }
  return k;
}

export function QuestionView(props: QuestionViewProps) {
  return <QuestionRun key={runKey(props.question)} {...props} />;
}

/** Questions that draw a neck, so the stage can run it edge to edge. */
const hasBoard = (q: Question) => isTapQuestion(q) || (isChoiceQuestion(q) && !!q.payload.board);

function QuestionRun({
  question: q,
  onAnswered,
  onContinue,
  fill = false,
  stage = false,
  note,
}: QuestionViewProps) {
  const [response, setResponse] = useState<Response>(() => emptyResponse(q));
  const [result, setResult] = useState<Result>(null);
  const audio = useAudio();
  const motion = useMotionAttr();
  const promptId = useId();
  // The map pairs each type with its own component; the question's type picks the right pair.
  const Body = QUESTION_COMPONENTS[q.type] as unknown as ComponentType<
    BodyProps<Question> & { labelledBy: string }
  >;

  const check = () => {
    const correct = checkAnswer(q, response);
    setResult(correct ? 'correct' : 'wrong');
    if (correct && q.sound) play(audio, q.sound);
    onAnswered?.({ correct, response });
  };
  // F16.4: 1 to 9 pick an option; Enter checks, then continues.
  useShortcuts((e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (result !== null) onContinue?.();
      else if (canCheck(response)) check();
      return;
    }
    const n = Number(e.key);
    if (result === null && isChoiceQuestion(q) && n >= 1 && n <= q.payload.options.length) {
      setResponse({ kind: 'choice', index: n - 1 });
    }
  });
  const animate = motion === 'full';
  const onWood = stage && hasBoard(q);

  // Bring the verdict and the button into view: the verdict sits above the pinned bar, and in
  // phone landscape the bar follows the content.
  const verdictRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!result) return;
    verdictRef.current?.scrollIntoView({ block: 'nearest' });
    barRef.current?.scrollIntoView({ block: 'nearest' });
  }, [result]);

  // F16.3: a sound still ringing belongs to this question; the next one starts quiet.
  useEffect(() => () => audio.stopAll(), [audio]);

  return (
    <section
      aria-labelledby={promptId}
      // F16.3: the first tap or key starts loading the sound, so it is ready by Check.
      onPointerDownCapture={() => void audio.init()}
      onKeyDownCapture={() => void audio.init()}
      // Landscape: the neck gets the full width (frets 0 to 12 at once) and the bar follows it.
      className={`mx-auto flex w-full max-w-xl flex-col gap-4 px-4 landscape:max-w-5xl ${onWood ? '' : 'pt-4'} ${fill ? 'flex-1' : 'min-h-dvh'}`}
    >
      <h2
        id={promptId}
        className={`text-heading leading-snug ${onWood ? 'on-wood -mx-4 -mb-4 px-4 pt-3 pb-4' : ''} ${animate ? 'animate-[fade-in_var(--dur-base)_var(--ease-out)]' : ''}`}
      >
        {q.prompt}
      </h2>
      <div
        data-testid="question-body"
        data-result={result ?? undefined}
        data-motion={motion}
        className={
          result === 'wrong' && animate ? 'animate-[shake_var(--dur-slow)_var(--ease-out)]' : ''
        }
      >
        <Body
          question={q}
          response={response}
          onChange={setResponse}
          result={result}
          labelledBy={promptId}
          stage={onWood}
        />
      </div>
      {/* The verdict sits in the page above the bar, so it never covers the answer it explains. */}
      <div role="status" aria-live="polite" ref={verdictRef} className="mt-auto scroll-mb-24">
        {result && (
          <div
            data-testid="feedback"
            data-result={result}
            data-motion={motion}
            className={`rounded-ui border px-4 py-3 ${animate ? 'animate-[verdict-rise_var(--dur-base)_var(--ease-out)]' : ''} ${
              result === 'correct'
                ? 'border-success bg-success-bg text-success'
                : 'border-error bg-surface text-error'
            }`}
          >
            <p className="font-display text-heading">
              {result === 'correct' ? 'Correct' : 'Not quite'}
            </p>
            {result === 'wrong' && <p className="text-body text-text">{answerText(q)}</p>}
            {note && <p className="text-body text-text">{note}</p>}
          </div>
        )}
      </div>
      <div
        ref={barRef}
        className="sticky bottom-0 -mx-4 phone-landscape:static flex flex-col border-t border-border bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        {result === null ? (
          <Button block disabled={!canCheck(response)} onClick={check}>
            Check
          </Button>
        ) : (
          <Button block onClick={onContinue}>
            Continue
          </Button>
        )}
      </div>
    </section>
  );
}
