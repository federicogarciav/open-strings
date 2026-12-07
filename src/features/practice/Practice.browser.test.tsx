import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router';
import { render } from 'vitest-browser-react';
import '../../index.css';
import { contentRegistry } from '../../content';
import { createPractice, findDrill, type ChoiceQuestion } from '../../engine';
import {
  AttemptLog,
  KEYS,
  LocalStorageAdapter,
  SrsRepo,
  configureStorage,
  defaultProgress,
  resetStores,
  useProgressStore,
  useSettingsStore,
  type SrsItem,
} from '../../storage';
import { MemoryStorage } from '../../storage/memoryStorage';
import { TUNINGS } from '../../theory';
import { MotionProvider } from '../../ui';
import { countTapTargets, smallTapTargets } from '../../ui/testing/tapTargets';
import { PracticeResults } from './PracticeResults';
import { PracticeRoute } from './PracticeRoute';
import { PracticeScreen } from './PracticeScreen';

// docs/PLAN.md F11.2: drill cards, the level picker, 20 questions or endless, the tuning badge; a
// run with no hearts, 1 XP per right answer through awardXp, attempts and SRS saved as it goes.

const engine = vi.hoisted(() => ({
  init: vi.fn(async () => {}),
  playNote: vi.fn(),
  playNotes: vi.fn(),
  stopAll: vi.fn(),
  ready: true,
}));
vi.mock('../../audio', () => ({ useAudio: () => engine }));

let storage: MemoryStorage;
let now: Date;

const UNIT_1 = contentRegistry.units[0]!.lessonIds;
function complete(ids: readonly string[]) {
  useProgressStore.setState({
    progress: {
      ...defaultProgress(),
      completedLessons: Object.fromEntries(
        ids.map((id) => [
          id,
          { firstAt: '2026-12-01T10:00:00.000Z', bestAccuracy: 1, timesDone: 1 },
        ]),
      ),
    },
  });
}

beforeEach(() => {
  storage = new MemoryStorage();
  now = new Date(2026, 11, 7, 18, 0);
  configureStorage(new LocalStorageAdapter(storage), () => now);
  resetStores();
});

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search}`}</p>;
}

const openAt = (path: string) =>
  render(
    <MotionProvider reduceMotion>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/practice" element={<PracticeScreen />} />
          <Route path="/practice/:drillId/:level" element={<PracticeRoute />} />
        </Routes>
        <Where />
      </MemoryRouter>
    </MotionProvider>,
  );

describe('Practice tab', () => {
  it('shows every drill, locked for a new user, with the lesson that opens it', async () => {
    const screen = await openAt('/practice');
    await expect.element(screen.getByRole('heading', { level: 1, name: 'Practice' })).toBeVisible();
    for (const title of [
      'Find the note',
      'Name the note',
      'Intervals',
      'Scale patterns',
      'Chords and keys',
      'Power chords',
    ]) {
      await expect
        .element(screen.getByRole('button', { name: new RegExp(`^${title}`) }))
        .toBeVisible();
    }
    await expect
      .element(
        screen
          .getByRole('button', { name: /^Find the note/ })
          .getByText('Locked · finish lesson 1.5', { exact: true }),
      )
      .toBeVisible();
  });

  it('shows the current tuning as a badge', async () => {
    useSettingsStore.setState({
      settings: { ...useSettingsStore.getState().settings, tuning: 'dropD' },
    });
    const screen = await openAt('/practice');
    await expect.element(screen.getByTestId('tuning-badge')).toHaveTextContent('Tuning: Drop D');
  });

  it('counts the open levels once their lessons are done', async () => {
    complete(UNIT_1.slice(0, 5));
    const screen = await openAt('/practice');
    await expect
      .element(
        screen
          .getByRole('button', { name: /^Find the note/ })
          .getByText('1 of 5 levels open', { exact: true }),
      )
      .toBeVisible();
    await expect
      .element(
        screen
          .getByRole('button', { name: /^Intervals/ })
          .getByText('Locked · finish lesson 4.1', { exact: true }),
      )
      .toBeVisible();
  });

  it('picks the highest open level and 20 questions, and Start opens the run', async () => {
    complete(UNIT_1.slice(0, 5));
    const screen = await openAt('/practice?seed=9');
    await screen.getByRole('button', { name: /^Find the note/ }).click();
    const sheet = screen.getByRole('dialog', { name: 'Find the note' });
    await expect.element(sheet.getByRole('radio', { name: /^Level 1\b/ })).toBeChecked();
    await expect.element(sheet.getByRole('radio', { name: /^Level 2\b/ })).toBeDisabled();
    await expect.element(sheet.getByText('Finish lesson 2.2 to open it.')).toBeVisible();
    await expect.element(sheet.getByRole('radio', { name: '20 questions' })).toBeChecked();

    await sheet.getByRole('radio', { name: 'Endless' }).click();
    await sheet.getByRole('button', { name: 'Start' }).click();
    await expect
      .element(screen.getByTestId('where'))
      .toHaveTextContent('/practice/findNote/1?length=endless&seed=9');
  });

  it("names a level's own tuning, and nothing starts while every level is locked", async () => {
    const screen = await openAt('/practice');
    await screen.getByRole('button', { name: /^Power chords/ }).click();
    const sheet = screen.getByRole('dialog', { name: 'Power chords' });
    await expect.element(sheet.getByTestId('tuning-badge')).toHaveTextContent('Tuning: Standard');
    await expect
      .element(sheet.getByRole('radio', { name: /^Level 4\b.*Plays in Drop D/ }))
      .toBeDisabled();
    await expect
      .element(sheet.getByRole('radio', { name: /^Level 5\b.*Plays in FACGCE/ }))
      .toBeDisabled();
    await expect
      .element(sheet.getByRole('radio', { name: /^Level 1\b.*Plays in/ }))
      .not.toBeInTheDocument();
    await expect.element(sheet.getByRole('button', { name: 'Start' })).toBeDisabled();
  });

  it('has 44 px tap targets, sheet included', async () => {
    complete(UNIT_1.slice(0, 5));
    const screen = await openAt('/practice');
    expect(countTapTargets(screen.container)).toBeGreaterThan(0);
    expect(smallTapTargets(screen.container)).toEqual([]);
    await screen.getByRole('button', { name: /^Find the note/ }).click();
    const dialog = document.querySelector('dialog[open]')!;
    expect(countTapTargets(dialog)).toBeGreaterThan(0);
    expect(smallTapTargets(dialog)).toEqual([]);
  });
});

describe('practice run', () => {
  const level = findDrill('nameNote')!.levels[0]!;
  const firstQuestion = (seed: number) =>
    createPractice({ level, tuning: TUNINGS.standard, seed, length: 'endless', startedAt: 0 })
      .question as ChoiceQuestion;

  async function answerFirst(screen: Awaited<ReturnType<typeof openAt>>, right: boolean) {
    const q = firstQuestion(5);
    await expect.element(screen.getByRole('heading', { level: 2, name: q.prompt })).toBeVisible();
    const index = right ? q.answer : (q.answer + 1) % q.payload.options.length;
    await screen.getByRole('radio', { name: q.payload.options[index]!, exact: true }).click();
    await screen.getByRole('button', { name: 'Check' }).click();
    await expect.element(screen.getByTestId('feedback')).toBeVisible();
    return q;
  }

  it('sends a locked level or an unknown drill back to the Practice tab', async () => {
    for (const path of ['/practice/nameNote/1', '/practice/nope/1', '/practice/nameNote/9']) {
      complete(path.endsWith('9') ? UNIT_1 : []);
      const screen = await openAt(path);
      await expect.element(screen.getByTestId('where')).toHaveTextContent('/practice');
      await screen.unmount();
    }
  });

  it('has no hearts and pays 1 XP per right answer through the goal and streak', async () => {
    complete(UNIT_1.slice(0, 5));
    useProgressStore.setState({
      progress: { ...useProgressStore.getState().progress, dailyGoalXp: 10 },
    });
    const screen = await openAt('/practice/nameNote/1?length=endless&seed=5');
    await expect.element(screen.getByRole('button', { name: 'End practice' })).toBeVisible();
    expect(screen.container.querySelector('[aria-label$="hearts"]')).toBeNull();

    await answerFirst(screen, true);
    const { progress } = useProgressStore.getState();
    expect(progress.xp.total).toBe(1);
    expect(progress.xp.byDay['2026-12-07']).toBe(1);

    await screen.getByRole('button', { name: 'Continue' }).click();
    await expect.element(screen.getByTestId('practice-count')).toHaveTextContent('1 answered');
  });

  it('logs every answer as practice and updates the SRS items it already has', async () => {
    complete(UNIT_1.slice(0, 5));
    const q = firstQuestion(5);
    const existing: SrsItem = {
      id: q.srsItemId!,
      kind: 'note',
      box: 1,
      due: '2026-12-08T00:00:00.000Z',
      seen: 2,
      correct: 1,
      lastAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    };
    storage.setItem(KEYS.srs, JSON.stringify([existing]));
    const screen = await openAt('/practice/nameNote/1?length=endless&seed=5');
    await answerFirst(screen, false);

    await vi.waitFor(async () => {
      const [attempt] = await new AttemptLog(new LocalStorageAdapter(storage)).list();
      expect(attempt).toMatchObject({ source: 'practice', correct: false, srsItemId: q.srsItemId });
    });
    await vi.waitFor(async () => {
      const [item] = await new SrsRepo(new LocalStorageAdapter(storage)).load();
      expect(item).toMatchObject({ box: 1, seen: 3, correct: 1, lastAt: now.toISOString() });
    });
    expect(useProgressStore.getState().progress.xp.total).toBe(0);
  });

  it('creates no SRS item for a fact never met in a lesson', async () => {
    complete(UNIT_1.slice(0, 5));
    const screen = await openAt('/practice/nameNote/1?length=endless&seed=5');
    await answerFirst(screen, true);
    await vi.waitFor(async () => {
      expect(await new AttemptLog(new LocalStorageAdapter(storage)).list()).toHaveLength(1);
    });
    expect(await new SrsRepo(new LocalStorageAdapter(storage)).load()).toEqual([]);
  });

  it('ends anytime with the stats, and Continue goes back to the Practice tab', async () => {
    complete(UNIT_1.slice(0, 5));
    const screen = await openAt('/practice/nameNote/1?length=endless&seed=5');
    await answerFirst(screen, true);
    now = new Date(now.getTime() + 65_000);
    await screen.getByRole('button', { name: 'End practice' }).click();

    const results = screen.getByRole('region', { name: 'Practice done' });
    await expect.element(results.getByTestId('result-correct')).toHaveTextContent('1/1');
    await expect.element(results.getByTestId('result-accuracy')).toHaveTextContent('100%');
    await expect.element(results.getByTestId('result-time')).toHaveTextContent('1:05');
    await expect.element(results.getByText('+1 XP')).toBeVisible();
    await results.getByRole('button', { name: 'Continue' }).click();
    await expect.element(screen.getByTestId('where')).toHaveTextContent('/practice');
  });

  it('celebrates the daily goal and a streak milestone reached in practice', async () => {
    complete(UNIT_1.slice(0, 5));
    useProgressStore.setState({
      progress: {
        ...useProgressStore.getState().progress,
        dailyGoalXp: 10,
        xp: { total: 9, byDay: { '2026-12-07': 9 } },
        streak: { current: 6, longest: 6, lastActiveDay: '2026-12-06', freezes: 0 },
      },
    });
    const screen = await openAt('/practice/nameNote/1?length=set&seed=5');
    await answerFirst(screen, true);
    await screen.getByRole('button', { name: 'End practice' }).click();
    const results = screen.getByRole('region', { name: 'Practice done' });
    await expect.element(results.getByText('Daily goal reached')).toBeVisible();
    await expect.element(results.getByText('7-day streak')).toBeVisible();
    expect(useProgressStore.getState().progress.streak.current).toBe(7);
  });

  it('shows how far through a set it is', async () => {
    complete(UNIT_1.slice(0, 5));
    const screen = await openAt('/practice/nameNote/1?length=set&seed=5');
    await expect
      .element(screen.getByRole('progressbar', { name: 'Question 1 of 20' }))
      .toBeVisible();
  });

  it('has 44 px tap targets', async () => {
    complete(UNIT_1.slice(0, 5));
    const screen = await openAt('/practice/nameNote/1?length=set&seed=5');
    await expect.element(screen.getByRole('button', { name: 'End practice' })).toBeVisible();
    expect(smallTapTargets(screen.container)).toEqual([]);
  });
});

describe('practice route', () => {
  it('starts a new run when the URL moves to another drill or level', async () => {
    complete(UNIT_1.slice(0, 5));
    function Nav() {
      const navigate = useNavigate();
      return (
        <button
          type="button"
          onClick={() => navigate('/practice/nameNote/1?length=endless&seed=5')}
        >
          Other drill
        </button>
      );
    }
    const screen = await render(
      <MotionProvider reduceMotion>
        <MemoryRouter initialEntries={['/practice/findNote/1?length=set&seed=5']}>
          <Routes>
            <Route path="/practice/:drillId/:level" element={<PracticeRoute />} />
          </Routes>
          <Nav />
        </MemoryRouter>
      </MotionProvider>,
    );
    await expect
      .element(screen.getByRole('heading', { level: 2, name: /^Tap every/ }))
      .toBeVisible();
    await screen.getByRole('button', { name: 'Other drill' }).click();
    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Which note is this?' }))
      .toBeVisible();
    await expect.element(screen.getByTestId('practice-count')).toHaveTextContent('0 answered');
  });
});

describe('practice results', () => {
  it('fits a long endless score in its tile at 390 px', async () => {
    // Endless runs reach three-digit counts; the tiles must still hold them.
    await document.fonts.ready;
    const screen = await render(
      <MotionProvider reduceMotion>
        <PracticeResults
          summary={{ answered: 124, correct: 118, accuracy: 118 / 124, xp: 118, ms: 3_599_000 }}
          outcome={{ goalReached: false, milestone: null }}
          seed={1}
          onContinue={() => {}}
        />
      </MotionProvider>,
    );
    await expect.element(screen.getByTestId('result-correct')).toHaveTextContent('118/124');
    await document.fonts.ready;
    for (const id of ['result-correct', 'result-accuracy', 'result-time']) {
      const value = screen.getByTestId(id).element() as HTMLElement;
      const tile = value.parentElement!;
      expect(value.scrollWidth, id).toBeLessThanOrEqual(value.clientWidth);
      expect(tile.scrollWidth, id).toBeLessThanOrEqual(tile.clientWidth);
    }
  });
});
