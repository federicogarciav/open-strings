import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { render } from 'vitest-browser-react';
import '../../index.css';
import { TabBar } from '../../app/TabBar';
import { createReview, isChoiceQuestion, type ChoiceQuestion } from '../../engine';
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
import { PracticeScreen } from './PracticeScreen';
import { ReviewRoute } from './ReviewRoute';

// docs/PLAN.md F12.3: a review card with the due count at the top of Practice, a badge on the
// tab, and a review session of the due items, then the weakest, up to 15. Answers move the items
// between Leitner boxes (F12.1), pay 1 XP each and are logged as review attempts.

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
const SEED = 9;

const iso = (d: Date) => d.toISOString();
const daysFromNow = (days: number) => iso(new Date(now.getTime() + days * 86_400_000));

function srs(id: string, kind: SrsItem['kind'], patch: Partial<SrsItem> = {}): SrsItem {
  return {
    id,
    kind,
    box: 2,
    due: daysFromNow(-1),
    seen: 3,
    correct: 2,
    lastAt: daysFromNow(-4),
    updatedAt: daysFromNow(-4),
    ...patch,
  };
}

const seed = (items: SrsItem[]) => storage.setItem(KEYS.srs, JSON.stringify(items));
const saved = () => new SrsRepo(new LocalStorageAdapter(storage)).load();

beforeEach(() => {
  storage = new MemoryStorage();
  now = new Date(2026, 11, 8, 18, 0);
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
          <Route path="/review" element={<ReviewRoute />} />
        </Routes>
        <TabBar />
        <Where />
      </MemoryRouter>
    </MotionProvider>,
  );

describe('review card', () => {
  it('says how many items are due, and Start review opens the review', async () => {
    seed([
      srs('note:standard:s6f5', 'note'),
      srs('interval:P5', 'interval'),
      srs('interval:M3', 'interval', { due: daysFromNow(2) }),
    ]);
    const screen = await openAt('/practice');
    const card = screen.getByRole('region', { name: 'Review' });
    await expect.element(card.getByText('2 due', { exact: true })).toBeVisible();
    await card.getByRole('button', { name: 'Start review' }).click();
    await expect.element(screen.getByTestId('where')).toHaveTextContent('/review');
  });

  it('passes ?seed= on to the review', async () => {
    seed([srs('interval:P5', 'interval')]);
    const screen = await openAt('/practice?seed=4');
    await screen.getByRole('button', { name: 'Start review' }).click();
    await expect.element(screen.getByTestId('where')).toHaveTextContent('/review?seed=4');
  });

  it('offers the weakest items when nothing is due', async () => {
    seed([srs('interval:P5', 'interval', { due: daysFromNow(3) })]);
    const screen = await openAt('/practice');
    const card = screen.getByRole('region', { name: 'Review' });
    await expect.element(card.getByText('Nothing due', { exact: true })).toBeVisible();
    await expect.element(card.getByRole('button', { name: 'Start review' })).toBeEnabled();
  });

  it('explains where reviews come from before any lesson made an item', async () => {
    const screen = await openAt('/practice');
    const card = screen.getByRole('region', { name: 'Review' });
    await expect.element(card.getByText(/Facts from your lessons come back here/)).toBeVisible();
    await expect.element(card.getByRole('button', { name: 'Start review' })).toBeDisabled();
  });

  it('counts only items of the tuning played now', async () => {
    useSettingsStore.setState({
      settings: { ...useSettingsStore.getState().settings, tuning: 'facgce' },
    });
    seed([
      srs('note:standard:s6f5', 'note'),
      srs('note:facgce:s6f5', 'note'),
      srs('interval:P5', 'interval'),
    ]);
    const screen = await openAt('/practice');
    await expect.element(screen.getByText('2 due', { exact: true })).toBeVisible();
  });

  it('keeps every control at 44 px', async () => {
    seed([srs('interval:P5', 'interval')]);
    const screen = await openAt('/practice');
    await expect.element(screen.getByRole('button', { name: 'Start review' })).toBeVisible();
    expect(smallTapTargets(screen.container)).toEqual([]);
  });
});

describe('due badge on the Practice tab', () => {
  it('shows the due count, and is read with the tab name', async () => {
    seed([srs('note:standard:s6f5', 'note'), srs('interval:P5', 'interval')]);
    const screen = await openAt('/practice');
    const tab = screen.getByRole('navigation', { name: 'Main' }).getByRole('link', {
      name: 'Practice, 2 due',
    });
    await expect.element(tab).toBeVisible();
    await expect.element(tab.getByTestId('due-badge')).toHaveTextContent('2');
  });

  it('shows no badge when nothing is due', async () => {
    seed([srs('interval:P5', 'interval', { due: daysFromNow(1) })]);
    const screen = await openAt('/practice');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    await expect.element(nav.getByRole('link', { name: 'Practice', exact: true })).toBeVisible();
    expect(nav.getByTestId('due-badge').query()).toBeNull();
  });

  it('caps the number shown at 99+', async () => {
    const items = Array.from({ length: 120 }, (_, i) =>
      srs(`note:standard:s${(i % 6) + 1}f${Math.floor(i / 6)}`, 'note'),
    );
    seed(items);
    const screen = await openAt('/practice');
    await expect.element(screen.getByTestId('due-badge')).toHaveTextContent('99+');
    await expect.element(screen.getByRole('link', { name: 'Practice, 120 due' })).toBeVisible();
  });
});

describe('review run', () => {
  const items = () => [
    srs('note:standard:s6f5', 'note', { box: 2, due: daysFromNow(-2) }),
    srs('interval:P5', 'interval', { box: 3, due: daysFromNow(-1) }),
  ];
  /** The same review the screen builds from these items and SEED. */
  const mirror = () =>
    createReview({
      items: items(),
      tuning: TUNINGS.standard,
      seed: SEED,
      now,
      startedAt: now.getTime(),
    });

  async function answer(
    screen: Awaited<ReturnType<typeof openAt>>,
    q: ChoiceQuestion,
    right: boolean,
  ) {
    await expect.element(screen.getByRole('heading', { level: 2, name: q.prompt })).toBeVisible();
    const index = right ? q.answer : (q.answer + 1) % q.payload.options.length;
    await screen.getByRole('radio', { name: q.payload.options[index]!, exact: true }).click();
    await screen.getByRole('button', { name: 'Check' }).click();
    await expect.element(screen.getByTestId('feedback')).toBeVisible();
  }

  it('asks the due items oldest first, with how far through it is', async () => {
    seed(items());
    const screen = await openAt(`/review?seed=${SEED}`);
    const first = mirror().questions[0]!;
    expect(first.srsItemId).toBe('note:standard:s6f5');
    await expect
      .element(screen.getByRole('heading', { level: 2, name: first.prompt }))
      .toBeVisible();
    await expect
      .element(screen.getByRole('progressbar', { name: 'Question 1 of 2' }))
      .toBeVisible();
    expect(screen.container.querySelector('[aria-label$="hearts"]')).toBeNull();
  });

  it('moves a right answer up a box through the scheduler, pays 1 XP and logs a review', async () => {
    seed(items());
    const screen = await openAt(`/review?seed=${SEED}`);
    const q = mirror().questions[0]!;
    if (!isChoiceQuestion(q)) throw new Error(q.type);
    // Slower than the fast-answer skip, so the note goes up exactly one box.
    now = new Date(now.getTime() + 3000);
    await answer(screen, q, true);
    await vi.waitFor(async () => {
      const item = (await saved()).find((i) => i.id === 'note:standard:s6f5')!;
      expect(item).toMatchObject({ box: 3, seen: 4, correct: 3, lastAt: iso(now) });
      expect(Date.parse(item.due)).toBeGreaterThan(now.getTime());
    });
    await vi.waitFor(async () => {
      const [attempt] = await new AttemptLog(new LocalStorageAdapter(storage)).list();
      expect(attempt).toMatchObject({
        source: 'review',
        correct: true,
        srsItemId: 'note:standard:s6f5',
      });
    });
    expect(useProgressStore.getState().progress.xp.total).toBe(1);
  });

  it('sends a wrong answer back to box 1, due tomorrow', async () => {
    seed(items());
    const screen = await openAt(`/review?seed=${SEED}`);
    const q = mirror().questions[0]!;
    if (!isChoiceQuestion(q)) throw new Error(q.type);
    await answer(screen, q, false);
    const tomorrow = iso(new Date(2026, 11, 9));
    await vi.waitFor(async () => {
      const item = (await saved()).find((i) => i.id === 'note:standard:s6f5')!;
      expect(item).toMatchObject({ box: 1, seen: 4, correct: 2, due: tomorrow });
    });
    expect(useProgressStore.getState().progress.xp.total).toBe(0);
  });

  it('ends any time with the stats, and Continue goes back to Practice', async () => {
    seed(items());
    useProgressStore.setState({ progress: defaultProgress() });
    const screen = await openAt(`/review?seed=${SEED}`);
    await screen.getByRole('button', { name: 'End review' }).click();
    await expect.element(screen.getByRole('heading', { name: 'Review done' })).toBeVisible();
    await screen.getByRole('button', { name: 'Continue' }).click();
    await expect.poll(() => screen.getByTestId('where').element().textContent).toBe('/practice');
  });

  it('goes back to Practice when there is nothing to review', async () => {
    const screen = await openAt('/review');
    await expect.poll(() => screen.getByTestId('where').element().textContent).toBe('/practice');
  });

  it('keeps every control at 44 px', async () => {
    seed(items());
    const screen = await openAt(`/review?seed=${SEED}`);
    await expect.element(screen.getByRole('button', { name: 'End review' })).toBeVisible();
    expect(countTapTargets(screen.container)).toBeGreaterThan(0);
    expect(smallTapTargets(screen.container)).toEqual([]);
  });
});
