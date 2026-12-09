import { useEffect, useMemo, useRef, useState, type Ref } from 'react';
import { useNavigate } from 'react-router';
import { contentRegistry, type ContentRegistry } from '../../content';
import { streakStatus, todayXp } from '../../engine';
import { currentStorage, useProgressStore } from '../../storage';
import {
  Button,
  CheckIcon,
  Docked,
  GoalRing,
  LockIcon,
  PAGE,
  ProgressBar,
  StreakFlame,
  Toast,
  useDock,
  useTitle,
} from '../../ui';
import { FOCUS_RING } from '../../ui/Button';
import { useDueCount } from '../practice/useSrsItems';
import { learnPath, nextUpMessage, type PathNode, type PathUnit } from './path';

type Content = Pick<ContentRegistry, 'units' | 'lessonSummary'>;

const STATE_TEXT: Record<PathNode['state'], string> = {
  completed: 'Done',
  current: 'Up next',
  available: 'Open',
  locked: 'Locked',
};

// Gold is for what's done; ink marks the one to do now (section 7).
const DOT: Record<PathNode['state'], string> = {
  completed: 'border-gold bg-gold text-on-primary',
  current: 'border-text bg-text text-on-primary',
  available: 'border-text bg-surface text-text',
  locked: 'border-border bg-surface-2 text-muted',
};

function LessonNode({
  lesson,
  last,
  onOpen,
  nodeRef,
}: {
  lesson: PathNode;
  last: boolean;
  onOpen: (lesson: PathNode, from: HTMLElement) => void;
  nodeRef?: Ref<HTMLButtonElement>;
}) {
  const locked = lesson.state === 'locked';
  return (
    <li className="relative">
      {/* The rail to the next lesson, gold once this one is done. */}
      {!last && (
        <span
          aria-hidden="true"
          className={`absolute top-1/2 left-[29px] h-full w-0.5 ${
            lesson.state === 'completed' ? 'bg-gold' : 'bg-border'
          }`}
        />
      )}
      <button
        ref={nodeRef}
        type="button"
        data-state={lesson.state}
        aria-label={`${lesson.number} ${lesson.title}, ${lesson.state}`}
        onClick={(e) => onOpen(lesson, e.currentTarget)}
        className={`relative flex min-h-16 w-full scroll-my-2 items-center gap-4 rounded-ui px-2 py-2 text-left hover:bg-surface-2 active:bg-surface-2 ${FOCUS_RING}`}
      >
        <span
          aria-hidden="true"
          className={`flex size-11 shrink-0 items-center justify-center rounded-full border-2 text-caption font-semibold tabular-nums ${DOT[lesson.state]}`}
        >
          {lesson.state === 'completed' ? (
            <CheckIcon size={22} />
          ) : locked ? (
            <LockIcon size={18} />
          ) : (
            lesson.number
          )}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className={`text-body font-semibold ${locked ? 'text-muted' : 'text-text'}`}>
            {lesson.title}
          </span>
          <span
            className={`text-caption tabular-nums ${
              lesson.state === 'current' ? 'font-semibold text-gold-text' : 'text-muted'
            }`}
          >
            {`${lesson.number} ${STATE_TEXT[lesson.state]}`}
          </span>
        </span>
      </button>
    </li>
  );
}

function UnitSection({
  unit,
  onOpen,
  currentRef,
}: {
  unit: PathUnit;
  onOpen: (lesson: PathNode, from: HTMLElement) => void;
  currentRef: Ref<HTMLButtonElement>;
}) {
  return (
    <section aria-label={`Unit ${unit.number}: ${unit.title}`} className="flex flex-col gap-3">
      <header className="flex flex-col gap-3">
        {/* The body binding is the one ornament (section 7). */}
        <div className="binding" aria-hidden="true" />
        <div className="flex gap-3">
          {/* A songbook chapter: a large Caslon unit number heads it (section 7). */}
          <p
            data-testid="unit-number"
            className="shrink-0 font-display text-title leading-none font-bold text-gold-text tabular-nums"
          >
            <span className="sr-only">Unit </span>
            {unit.number}
          </p>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="text-heading leading-tight">{unit.title}</h2>
            <p className="text-caption text-muted">{unit.summary}</p>
            <div className="mt-1 flex items-center gap-3">
              <ProgressBar
                value={unit.total === 0 ? 0 : unit.done / unit.total}
                label={`Unit ${unit.number} progress`}
              />
              <span className="shrink-0 text-caption text-muted tabular-nums">
                {`${unit.done} of ${unit.total} done`}
              </span>
            </div>
          </div>
        </div>
      </header>
      <ol className="flex flex-col">
        {unit.lessons.map((lesson, i) => (
          <LessonNode
            key={lesson.id}
            lesson={lesson}
            last={i === unit.lessons.length - 1}
            onOpen={onOpen}
            nodeRef={lesson.state === 'current' ? currentRef : undefined}
          />
        ))}
      </ol>
    </section>
  );
}

/** The Learn tab (docs/PLAN.md F9.2): every unit and lesson in order, and Start for the next one. */
export function LearnScreen({ content = contentRegistry }: { content?: Content }) {
  useTitle('Learn');
  const progress = useProgressStore((s) => s.progress);
  const path = useMemo(() => learnPath(progress, content), [progress, content]);
  // Read at each render: the header follows the day without saving anything (F10.2).
  const now = currentStorage().clock();
  const streak = streakStatus(progress, now);
  const navigate = useNavigate();
  // The message, numbered so each locked tap shows it afresh (a new 5 s and a new announcement).
  const [message, setMessage] = useState<{ text: string; n: number } | null>(null);
  // The locked lesson that brought it up, to hand focus back to when it closes.
  const tapped = useRef<HTMLElement | null>(null);
  const toastBox = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLButtonElement>(null);
  const dock = useDock();
  const next = path.current;
  const currentId = next?.id;
  const due = useDueCount();

  // Bring the lesson to do next into view, above the pinned Start button, when the path opens.
  useEffect(() => {
    const node = currentRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const bottom = dock ? dock.getBoundingClientRect().top : window.innerHeight;
    if (rect.top < 0 || rect.bottom > bottom) {
      node.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }, [currentId, dock]);

  const open = (lesson: PathNode, from: HTMLElement) => {
    if (lesson.state === 'locked') {
      tapped.current = from;
      setMessage((m) => ({ text: nextUpMessage(path), n: (m?.n ?? 0) + 1 }));
    } else navigate(`/lesson/${lesson.id}`);
  };

  const dismiss = () => {
    // Focus inside the message would fall to the page when it goes: put it back on the lesson.
    if (toastBox.current?.contains(document.activeElement)) tapped.current?.focus();
    setMessage(null);
  };

  const start = next && (
    <Button
      block
      aria-label={`Start ${next.number} ${next.title}`}
      onClick={() => navigate(`/lesson/${next.id}`)}
    >
      <span>Start</span>
      <span className="truncate font-normal opacity-80">{`${next.number} ${next.title}`}</span>
    </Button>
  );
  const goal = (
    <>
      <StreakFlame days={streak.current} active={streak.activeToday} />
      <GoalRing xp={todayXp(progress, now)} goal={progress.dailyGoalXp} />
    </>
  );

  return (
    // F16.5: from 1024 px the path keeps its column and an Up next column sits beside it.
    <main className={`${PAGE} gap-8 lg:max-w-5xl lg:flex-row lg:items-start lg:gap-12`}>
      <div className="flex min-w-0 flex-1 flex-col gap-8 lg:max-w-xl">
        <div data-testid="learn-header" className="flex items-end gap-3 px-1">
          <h1 className="min-w-0 flex-1 text-title leading-tight">Learn</h1>
          <div className="flex items-end gap-3 lg:hidden">{goal}</div>
        </div>
        {path.units.map((unit) => (
          <UnitSection key={unit.id} unit={unit} onOpen={open} currentRef={currentRef} />
        ))}
      </div>
      <aside
        aria-label="Up next"
        className="sticky top-8 hidden w-72 shrink-0 flex-col gap-4 rounded-ui border border-border bg-surface p-4 lg:flex"
      >
        <h2 className="text-heading">Up next</h2>
        <div className="flex items-end gap-3">{goal}</div>
        {start}
        {due > 0 && (
          <Button variant="secondary" block onClick={() => navigate('/review')}>
            {`Review ${due} due`}
          </Button>
        )}
      </aside>
      {(message || next) && (
        <Docked>
          {/* From 1024 px Start lives in Up next: the dock is only for the locked message. */}
          <div className={`bg-bg px-4 pt-2 pb-2 ${message ? '' : 'lg:hidden'}`}>
            <div className="mx-auto flex w-full max-w-xl flex-col gap-2">
              {message && (
                <div ref={toastBox}>
                  <Toast
                    key={message.n}
                    message={message.text}
                    onDismiss={dismiss}
                    duration={5000}
                  />
                </div>
              )}
              {next && <div className="lg:hidden">{start}</div>}
            </div>
          </div>
        </Docked>
      )}
    </main>
  );
}
