import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render, type RenderResult } from 'vitest-browser-react';
import '../index.css';
import { parseItemId, type QuizSpec } from '../engine';
import {
  AttemptLog,
  KEYS,
  LocalStorageAdapter,
  SrsRepo,
  configureStorage,
  defaultProgress,
  defaultSettings,
  resetStores,
  useProgressStore,
  useSettingsStore,
} from '../storage';
import { MemoryStorage } from '../storage/memoryStorage';
import { MotionProvider } from '../ui';
import { countTapTargets, smallTapTargets } from '../ui/testing/tapTargets';
import { FIXTURE_LESSON_ID, contentRegistry } from '../content';
import { LessonPlayer } from './LessonPlayer';
import type { Lesson } from './types';

// docs/PLAN.md F7.2 and F7.3: cards with swipe or Next, a progress bar and a confirmed quit; then
// the quiz with hearts, the refill round and the results, saved through the repositories.

const engine = vi.hoisted(() => ({
  init: vi.fn(async () => {}),
  playNote: vi.fn(),
  playNotes: vi.fn(),
  stopAll: vi.fn(),
  ready: true,
}));
vi.mock('../audio', () => ({ useAudio: () => engine }));

const ask = (prompt: string): QuizSpec => ({
  type: 'static',
  question: { kind: 'multipleChoice', prompt, options: ['right', 'wrong'], answer: 0 },
});

const LESSON: Lesson = {
  id: 'test-lesson',
  unitId: 'test',
  order: 1,
  title: 'Test lesson',
  goals: ['Pass the test'],
  xp: 10,
  srsTags: ['note'],
  quiz: [ask('First?'), ask('Second?')],
  cards: [
    { title: 'Card one', Body: () => <p>Body one</p> },
    { title: 'Card two', Body: () => <p>Body two</p> },
    { title: 'Card three', Body: () => <p>Body three</p> },
  ],
};

/** The test clock's local day. Hearts refilled on it stay as they are (section 5). */
const TODAY = '2026-12-06';

let storage: MemoryStorage;
let onExit: ReturnType<typeof vi.fn<() => void>>;
/** The app's clock: still unless a test moves it. */
let now: Date;
/** Moves the clock on, once the screen on show has noted when it appeared. */
async function advance(ms: number) {
  await new Promise((r) => setTimeout(r, 50));
  now = new Date(now.getTime() + ms);
}

beforeEach(() => {
  storage = new MemoryStorage();
  now = new Date(2026, 11, 6, 10, 0);
  configureStorage(new LocalStorageAdapter(storage), () => now);
  resetStores();
  onExit = vi.fn<() => void>();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const open = (lesson: Lesson = LESSON, unitLessonIds?: string[]) =>
  render(<LessonPlayer lesson={lesson} seed={1} onExit={onExit} unitLessonIds={unitLessonIds} />);

const cardHeading = (screen: RenderResult, name: string) =>
  screen.getByRole('heading', { level: 2, name });

/** A horizontal drag across the card, as a finger would make it. */
function swipe(screen: RenderResult, dx: number, dy = 4) {
  const card = screen.getByTestId('lesson-card').element();
  const box = card.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + 40;
  const opts = { bubbles: true, pointerId: 1, isPrimary: true, pointerType: 'touch' };
  card.dispatchEvent(new PointerEvent('pointerdown', { ...opts, clientX: x, clientY: y }));
  card.dispatchEvent(new PointerEvent('pointerup', { ...opts, clientX: x + dx, clientY: y + dy }));
}

const progressValue = (screen: RenderResult) =>
  screen.getByRole('progressbar').element().getAttribute('aria-valuenow');

async function toQuiz(screen: RenderResult) {
  for (let i = 0; i < LESSON.cards.length - 1; i++) {
    await screen.getByRole('button', { name: 'Next' }).click();
  }
  await screen.getByRole('button', { name: 'Start quiz' }).click();
}

async function answer(screen: RenderResult, right: boolean) {
  await screen.getByRole('radio', { name: right ? 'right' : 'wrong', exact: true }).click();
  await screen.getByRole('button', { name: 'Check' }).click();
  await screen.getByRole('button', { name: 'Continue' }).click();
}

const hearts = (screen: RenderResult, n: number) =>
  screen.getByRole('img', { name: `${n} of 5 hearts` });

// Section 7: the primary button is pinned at the bottom. On a computer the browser window is wider
// than tall, and the Check bar used to sit below the fold there, under the header's height.
describe('the bottom button stays in reach', () => {
  afterEach(async () => {
    await page.viewport(390, 844);
  });

  const onScreen = (screen: RenderResult, name: string) => {
    const box = screen.getByRole('button', { name }).element().getBoundingClientRect();
    return box.top >= 0 && box.bottom <= window.innerHeight;
  };
  const scrolls = () => document.documentElement.scrollHeight > window.innerHeight;

  const boardLesson: Lesson = {
    ...LESSON,
    cards: [],
    quiz: [
      {
        type: 'generated',
        generator: 'nameNote',
        params: { strings: [6], frets: [0, 12] },
        count: 1,
      },
    ],
  };

  it.each([
    [390, 844],
    [1280, 720],
    [2400, 1300],
  ])('a short question fits at %ix%i: no scrolling, Check at the bottom', async (w, h) => {
    await page.viewport(w, h);
    const screen = await open({ ...LESSON, cards: [] });
    await expect.element(screen.getByRole('button', { name: 'Check' })).toBeVisible();
    expect(scrolls()).toBe(false);
    const check = screen.getByRole('button', { name: 'Check' }).element().getBoundingClientRect();
    expect(check.bottom).toBeGreaterThan(window.innerHeight - 40);
    expect(check.bottom).toBeLessThanOrEqual(window.innerHeight);
  });

  it.each([
    [1280, 720],
    [1280, 600],
    [1024, 768],
  ])('a question with a board keeps Check on screen at %ix%i', async (w, h) => {
    await page.viewport(w, h);
    const screen = await open(boardLesson);
    await expect.element(screen.getByRole('button', { name: 'Check' })).toBeVisible();
    expect(onScreen(screen, 'Check')).toBe(true);
  });

  it('keeps Continue on screen with the feedback showing, on a computer', async () => {
    await page.viewport(1280, 600);
    const screen = await open(boardLesson);
    await screen.getByRole('radio').first().click();
    await screen.getByRole('button', { name: 'Check' }).click();
    await expect.element(screen.getByTestId('feedback')).toBeVisible();
    expect(onScreen(screen, 'Continue')).toBe(true);
  });

  it('keeps Next on screen under a long card, on a computer', async () => {
    await page.viewport(1280, 600);
    const long = () => (
      <>
        {Array.from({ length: 30 }, (_, i) => (
          <p key={i}>A long line of lesson text to make the card taller than the window.</p>
        ))}
      </>
    );
    const screen = await open({ ...LESSON, cards: [{ title: 'Long card', Body: long }] });
    await expect.element(screen.getByRole('heading', { name: 'Long card' })).toBeVisible();
    expect(scrolls()).toBe(true);
    expect(onScreen(screen, 'Start quiz')).toBe(true);
  });
});

describe('cards', () => {
  it('Next moves through the cards and the last one starts the quiz', async () => {
    const screen = await open();
    await expect.element(cardHeading(screen, 'Card one')).toBeVisible();
    await expect.element(screen.getByRole('progressbar', { name: 'Card 1 of 3' })).toBeVisible();
    expect(progressValue(screen)).toBe('33');
    await screen.getByRole('button', { name: 'Next' }).click();
    await expect.element(cardHeading(screen, 'Card two')).toBeVisible();
    await expect.element(screen.getByText('Body two')).toBeVisible();
    expect(progressValue(screen)).toBe('67');
    await screen.getByRole('button', { name: 'Next' }).click();
    await expect.element(cardHeading(screen, 'Card three')).toBeVisible();
    expect(progressValue(screen)).toBe('100');
    await expect.element(screen.getByRole('button', { name: 'Next' })).not.toBeInTheDocument();
    await screen.getByRole('button', { name: 'Start quiz' }).click();
    await expect
      .element(screen.getByRole('heading', { level: 2, name: /First\?|Second\?/ }))
      .toBeVisible();
    expect(progressValue(screen)).toBe('0');
  });

  it('swiping left goes to the next card and right goes back', async () => {
    const screen = await open();
    swipe(screen, -120);
    await expect.element(cardHeading(screen, 'Card two')).toBeVisible();
    swipe(screen, -120);
    await expect.element(cardHeading(screen, 'Card three')).toBeVisible();
    swipe(screen, 120);
    await expect.element(cardHeading(screen, 'Card two')).toBeVisible();
    swipe(screen, 120);
    await expect.element(cardHeading(screen, 'Card one')).toBeVisible();
    // Already on the first card: nowhere to go back to.
    swipe(screen, 120);
    await expect.element(cardHeading(screen, 'Card one')).toBeVisible();
  });

  it('a short or mostly vertical drag is not a swipe', async () => {
    const screen = await open();
    swipe(screen, -20);
    swipe(screen, -80, 200);
    await new Promise((r) => setTimeout(r, 50));
    await expect.element(cardHeading(screen, 'Card one')).toBeVisible();
  });

  it('a swipe left on the last card starts the quiz', async () => {
    const screen = await open();
    swipe(screen, -120);
    swipe(screen, -120);
    await expect.element(cardHeading(screen, 'Card three')).toBeVisible();
    swipe(screen, -120);
    await expect.element(screen.getByRole('button', { name: 'Check' })).toBeVisible();
  });

  it('each new card and the quiz start at the top of the page', async () => {
    const tall = () => <div style={{ height: 2000 }}>Tall body</div>;
    const screen = await open({
      ...LESSON,
      cards: [
        { title: 'Tall one', Body: tall },
        { title: 'Tall two', Body: tall },
      ],
    });
    window.scrollTo(0, 5000);
    await expect.poll(() => window.scrollY).toBeGreaterThan(0);
    await screen.getByRole('button', { name: 'Next' }).click();
    await expect.element(cardHeading(screen, 'Tall two')).toBeInTheDocument();
    await expect.poll(() => window.scrollY).toBe(0);
    window.scrollTo(0, 5000);
    await expect.poll(() => window.scrollY).toBeGreaterThan(0);
    await screen.getByRole('button', { name: 'Start quiz' }).click();
    await expect.element(screen.getByRole('button', { name: 'Check' })).toBeInTheDocument();
    await expect.poll(() => window.scrollY).toBe(0);
  });

  it('every control is at least 44 px', async () => {
    const screen = await open();
    await expect.element(cardHeading(screen, 'Card one')).toBeVisible();
    expect(countTapTargets(screen.container)).toBeGreaterThan(0);
    expect(smallTapTargets(screen.container)).toEqual([]);
  });
});

describe('reaching every screen', () => {
  it('a Back button returns to the previous card, from the second card on', async () => {
    const screen = await open();
    await expect.element(screen.getByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    await screen.getByRole('button', { name: 'Next' }).click();
    await expect.element(cardHeading(screen, 'Card two')).toBeVisible();
    await screen.getByRole('button', { name: 'Back' }).click();
    await expect.element(cardHeading(screen, 'Card one')).toBeVisible();
  });

  it('moves focus to the heading of each new card and question', async () => {
    const screen = await open();
    await screen.getByRole('button', { name: 'Next' }).click();
    await expect.poll(() => document.activeElement?.textContent).toBe('Card two');
    await screen.getByRole('button', { name: 'Next' }).click();
    await screen.getByRole('button', { name: 'Start quiz' }).click();
    await expect.poll(() => document.activeElement?.tagName).toBe('H2');
    expect(document.activeElement?.textContent).toMatch(/First\?|Second\?/);
    await answer(screen, true);
    await expect.poll(() => document.activeElement?.tagName).toBe('H2');
    await answer(screen, true);
    await expect.poll(() => document.activeElement?.textContent).toBe('Lesson complete');
  });

  it('keeps the hearts and the quit button on screen while the question scrolls', async () => {
    // A board and four options on a short screen: taller than the screen. Since F16.2 the note
    // names sit in one row of round chips, so a whole iPhone SE screen (667 px) fits them. The two
    // short questions of LESSON fit on screen, so the page would have nothing to scroll.
    await page.viewport(375, 520);
    const tall: Lesson = {
      ...LESSON,
      quiz: [
        {
          type: 'generated',
          generator: 'nameNote',
          params: { strings: [6], frets: [0, 12] },
          count: 1,
        },
      ],
    };
    const screen = await open(tall);
    onTestFinished(() => page.viewport(390, 844));
    await toQuiz(screen);
    window.scrollTo(0, 5000);
    await expect.poll(() => window.scrollY).toBeGreaterThan(0);
    const quit = screen.getByRole('button', { name: 'Quit lesson' }).element();
    expect(quit.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
    const heartsBox = hearts(screen, 5).element().getBoundingClientRect();
    expect(heartsBox.top).toBeGreaterThanOrEqual(0);
  });

  it('shows the XP as a badge, not a full-width bar', async () => {
    const screen = await open();
    await toQuiz(screen);
    await answer(screen, true);
    await answer(screen, true);
    const badge = screen.getByText('+15 XP').element().closest('span.inline-flex')!;
    expect(badge.getBoundingClientRect().width).toBeLessThan(200);
  });
});

describe('quit', () => {
  it('asks first: Keep going stays on the same card', async () => {
    const screen = await open();
    await screen.getByRole('button', { name: 'Next' }).click();
    await screen.getByRole('button', { name: 'Quit lesson' }).click();
    const dialog = screen.getByRole('dialog', { name: 'Quit this lesson?' });
    await expect.element(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep going' }).click();
    // A closed <dialog> leaves the accessibility tree.
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(cardHeading(screen, 'Card two')).toBeVisible();
    expect(onExit).not.toHaveBeenCalled();
  });

  it('Quit in the dialog leaves the lesson', async () => {
    const screen = await open();
    await screen.getByRole('button', { name: 'Quit lesson' }).click();
    await screen
      .getByRole('dialog', { name: 'Quit this lesson?' })
      .getByRole('button', { name: 'Quit', exact: true })
      .click();
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('can quit from the middle of the quiz too', async () => {
    const screen = await open();
    await toQuiz(screen);
    await screen.getByRole('button', { name: 'Quit lesson' }).click();
    await expect.element(screen.getByRole('dialog', { name: 'Quit this lesson?' })).toBeVisible();
  });
});

describe('quiz, refill and results', () => {
  it('a wrong answer costs a heart and the question comes back', async () => {
    const screen = await open();
    await toQuiz(screen);
    await expect.element(hearts(screen, 5)).toBeVisible();
    const first = screen.getByRole('heading', { level: 2, name: /First\?|Second\?/ });
    const prompt = first.element().textContent;
    await answer(screen, false);
    await expect.element(hearts(screen, 4)).toBeVisible();
    await answer(screen, true);
    expect(progressValue(screen)).toBe('50');
    await expect.element(screen.getByRole('heading', { level: 2, name: prompt! })).toBeVisible();
  });

  it('at 0 hearts runs the refill round, then finishes and saves the results', async () => {
    useProgressStore.setState({
      progress: { ...defaultProgress(), hearts: { current: 1, max: 5, lastRefillDay: TODAY } },
    });
    const screen = await open();
    await toQuiz(screen);
    await answer(screen, false);
    await expect.element(hearts(screen, 0)).toBeVisible();
    await expect.element(screen.getByRole('heading', { name: 'Out of hearts' })).toBeVisible();
    await screen.getByRole('button', { name: 'Start refill round' }).click();
    await expect.element(screen.getByText('Refill round', { exact: true })).toBeVisible();
    await answer(screen, true);
    await expect.element(hearts(screen, 1)).toBeVisible();
    await answer(screen, false);
    await answer(screen, true);
    await answer(screen, true);
    await expect.element(hearts(screen, 3)).toBeVisible();
    await expect.element(screen.getByText('Refill round', { exact: true })).not.toBeInTheDocument();
    await answer(screen, true);
    await answer(screen, true);

    await expect.element(screen.getByRole('heading', { name: 'Lesson complete' })).toBeVisible();
    // 2 right of 3 lesson answers; a mistake means no bonus.
    await expect.element(screen.getByText('+10 XP')).toBeVisible();
    await expect.element(screen.getByTestId('result-accuracy')).toHaveTextContent('67%');
    await expect.element(screen.getByTestId('result-time')).toBeVisible();

    const progress = JSON.parse(storage.getItem(KEYS.progress)!) as ReturnType<
      typeof defaultProgress
    >;
    expect(progress.completedLessons['test-lesson']).toMatchObject({
      bestAccuracy: 2 / 3,
      timesDone: 1,
    });
    expect(progress.xp).toEqual({ total: 10, byDay: { '2026-12-06': 10 } });
    expect(progress.hearts.current).toBe(3);

    // The log is written in the background: wait for the last append.
    const log = new AttemptLog(new LocalStorageAdapter(storage));
    await expect.poll(async () => (await log.list()).length).toBe(7);
    const attempts = await log.list();
    expect(attempts.map((a) => [a.source, a.correct])).toEqual([
      ['lesson', false],
      ['refill', true],
      ['refill', false],
      ['refill', true],
      ['refill', true],
      ['lesson', true],
      ['lesson', true],
    ]);
    expect(attempts.every((a) => a.questionType === 'multipleChoice' && a.ms >= 0)).toBe(true);

    await screen.getByRole('button', { name: 'Continue' }).click();
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('a clean run gets the bonus; a replay gets half', async () => {
    let screen = await open();
    await toQuiz(screen);
    await answer(screen, true);
    await answer(screen, true);
    await expect.element(screen.getByText('+15 XP')).toBeVisible();
    await expect.element(screen.getByTestId('result-accuracy')).toHaveTextContent('100%');
    await screen.unmount();

    screen = await open();
    await toQuiz(screen);
    await answer(screen, true);
    await answer(screen, true);
    await expect.element(screen.getByText('+8 XP')).toBeVisible();
    expect(useProgressStore.getState().progress.xp.total).toBe(23);
    expect(useProgressStore.getState().progress.completedLessons['test-lesson']!.timesDone).toBe(2);
  });

  it('a lesson answer creates SRS items for the tagged kinds, once', async () => {
    const tagged: Lesson = {
      ...LESSON,
      cards: [],
      quiz: [
        {
          type: 'generated',
          generator: 'nameNote',
          params: { strings: [6], frets: [0, 0] },
          count: 2,
        },
      ],
    };
    const screen = await open(tagged);
    // nameNote on the open low E: both questions are the same fact. The first answer is wrong,
    // so the item records that; the right answers after it must not create it again.
    const wrong = screen
      .getByRole('radio')
      .elements()
      .find(
        (r) =>
          // The label may start with its key-number hint (F16.4), which is aria-hidden.
          r.getAttribute('aria-label') !== 'E' && !r.closest('label')?.textContent?.match(/^\d?E$/),
      )!;
    (wrong as HTMLElement).click();
    await screen.getByRole('button', { name: 'Check' }).click();
    await expect.element(screen.getByTestId('feedback')).toHaveAttribute('data-result', 'wrong');
    await screen.getByRole('button', { name: 'Continue' }).click();
    for (let i = 0; i < 2; i++) {
      await screen.getByRole('radio', { name: 'E', exact: true }).click();
      await screen.getByRole('button', { name: 'Check' }).click();
      await screen.getByRole('button', { name: 'Continue' }).click();
    }
    await expect.element(screen.getByRole('heading', { name: 'Lesson complete' })).toBeVisible();
    // All three attempts are logged after the item's write was queued, so it has landed.
    const log = new AttemptLog(new LocalStorageAdapter(storage));
    await expect.poll(async () => (await log.list()).length).toBe(3);
    const items = await new SrsRepo(new LocalStorageAdapter(storage)).load();
    expect(items).toEqual([
      expect.objectContaining({
        id: 'note:standard:s6f0',
        kind: 'note',
        box: 0,
        seen: 1,
        correct: 0,
      }),
    ]);
  });

  it('names each item with a tuning-scoped id that reads back to the same fact (F12.2)', async () => {
    const facgce: Lesson = {
      ...LESSON,
      tuning: 'facgce',
      cards: [],
      quiz: [
        {
          type: 'generated',
          generator: 'nameNote',
          params: { strings: [6], frets: [0, 0] },
          count: 1,
        },
      ],
    };
    const screen = await open(facgce);
    // The open low string is F in FACGCE.
    await screen.getByRole('radio', { name: 'F', exact: true }).click();
    await screen.getByRole('button', { name: 'Check' }).click();
    await screen.getByRole('button', { name: 'Continue' }).click();
    await expect.element(screen.getByRole('heading', { name: 'Lesson complete' })).toBeVisible();
    const repo = new SrsRepo(new LocalStorageAdapter(storage));
    await expect
      .poll(async () => (await repo.load()).map((i) => i.id))
      .toEqual(['note:facgce:s6f0']);
    expect(parseItemId('note:facgce:s6f0')).toEqual({
      kind: 'note',
      tuning: 'facgce',
      pos: { string: 6, fret: 0 },
    });
  });

  it('leaves an SRS item that already exists alone', async () => {
    const existing = {
      id: 'note:standard:s6f0',
      kind: 'note',
      box: 3,
      due: '2026-12-20T10:00:00.000Z',
      seen: 4,
      correct: 4,
      lastAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    };
    storage.setItem(KEYS.srs, JSON.stringify([existing]));
    const tagged: Lesson = {
      ...LESSON,
      cards: [],
      quiz: [
        {
          type: 'generated',
          generator: 'nameNote',
          params: { strings: [6], frets: [0, 0] },
          count: 1,
        },
      ],
    };
    const screen = await open(tagged);
    await screen.getByRole('radio', { name: 'E', exact: true }).click();
    await screen.getByRole('button', { name: 'Check' }).click();
    await screen.getByRole('button', { name: 'Continue' }).click();
    await expect.element(screen.getByRole('heading', { name: 'Lesson complete' })).toBeVisible();
    const log = new AttemptLog(new LocalStorageAdapter(storage));
    await expect.poll(async () => (await log.list()).length).toBe(1);
    expect(await new SrsRepo(new LocalStorageAdapter(storage)).load()).toEqual([existing]);
  });

  it('times each answer from when its question appeared, and the lesson from its start', async () => {
    const screen = await open();
    await advance(10_000);
    await toQuiz(screen);
    await advance(4_000);
    await answer(screen, true);
    await advance(61_000);
    await answer(screen, true);
    await expect.element(screen.getByRole('heading', { name: 'Lesson complete' })).toBeVisible();
    await expect.element(screen.getByTestId('result-time')).toHaveTextContent('1:15');
    const log = new AttemptLog(new LocalStorageAdapter(storage));
    await expect.poll(async () => (await log.list()).length).toBe(2);
    expect((await log.list()).map((a) => a.ms)).toEqual([4_000, 61_000]);
  });

  it('creates no SRS items for kinds the lesson does not tag', async () => {
    const untagged: Lesson = {
      ...LESSON,
      srsTags: ['interval'],
      cards: [],
      quiz: [
        {
          type: 'generated',
          generator: 'nameNote',
          params: { strings: [6], frets: [0, 0] },
          count: 1,
        },
      ],
    };
    const screen = await open(untagged);
    await screen.getByRole('radio', { name: 'E', exact: true }).click();
    await screen.getByRole('button', { name: 'Check' }).click();
    await screen.getByRole('button', { name: 'Continue' }).click();
    await expect.element(screen.getByRole('heading', { name: 'Lesson complete' })).toBeVisible();
    const log = new AttemptLog(new LocalStorageAdapter(storage));
    await expect.poll(async () => (await log.list()).length).toBe(1);
    expect(await new SrsRepo(new LocalStorageAdapter(storage)).load()).toEqual([]);
  });

  it('hearts won in a refill round are saved only once the lesson resumes', async () => {
    // Quitting half-way through the round must not let the next start skip it (section 5: min 3
    // hearts to resume).
    useProgressStore.setState({
      progress: { ...defaultProgress(), hearts: { current: 1, max: 5, lastRefillDay: TODAY } },
    });
    const screen = await open();
    await toQuiz(screen);
    await answer(screen, false);
    await screen.getByRole('button', { name: 'Start refill round' }).click();
    await answer(screen, true);
    await answer(screen, true);
    await expect.element(hearts(screen, 2)).toBeVisible();
    const savedHearts = () =>
      (JSON.parse(storage.getItem(KEYS.progress)!) as ReturnType<typeof defaultProgress>).hearts
        .current;
    expect(savedHearts()).toBe(0);
    await answer(screen, true);
    await expect.element(hearts(screen, 3)).toBeVisible();
    expect(savedHearts()).toBe(3);
  });

  it('saves the hearts as soon as one is lost', async () => {
    const screen = await open();
    await toQuiz(screen);
    await answer(screen, false);
    await expect.element(hearts(screen, 4)).toBeVisible();
    const saved = JSON.parse(storage.getItem(KEYS.progress)!) as ReturnType<typeof defaultProgress>;
    expect(saved.hearts.current).toBe(4);
  });
});

// F10.2: the lesson player runs the section 5 rules: the day's heart refill when a lesson starts,
// the streak when the finish reaches the daily goal, and the celebrations on the results.
describe('streak, goal and celebrations', () => {
  const saved = () =>
    JSON.parse(storage.getItem(KEYS.progress)!) as ReturnType<typeof defaultProgress>;
  const confetti = (screen: RenderResult) =>
    screen.container.querySelector<HTMLElement>('[data-testid="confetti"]');

  async function cleanRun(screen: RenderResult) {
    await toQuiz(screen);
    await answer(screen, true);
    await answer(screen, true);
    await expect.element(screen.getByRole('heading', { name: 'Lesson complete' })).toBeVisible();
  }

  it('the hearts fill up when the first lesson of a new day starts', async () => {
    useProgressStore.setState({
      progress: {
        ...defaultProgress(),
        hearts: { current: 1, max: 5, lastRefillDay: '2026-12-05' },
      },
    });
    const screen = await open();
    await toQuiz(screen);
    await expect.element(hearts(screen, 5)).toBeVisible();
    expect(saved().hearts).toEqual({ current: 5, max: 5, lastRefillDay: TODAY });
  });

  it('reaching the daily goal extends the streak; a lesson gets the small confetti', async () => {
    useProgressStore.setState({
      progress: {
        ...defaultProgress(),
        dailyGoalXp: 10,
        streak: { current: 2, longest: 5, lastActiveDay: '2026-12-05', freezes: 0 },
      },
    });
    const screen = await open();
    await cleanRun(screen);
    expect(saved().streak).toEqual({
      current: 3,
      longest: 5,
      lastActiveDay: TODAY,
      freezes: 0,
    });
    expect(confetti(screen)?.getAttribute('data-size')).toBe('small');
    await expect.element(screen.getByText('Daily goal reached')).toBeVisible();
    expect(screen.container.textContent).not.toMatch(/Unit complete|day streak/);
  });

  it('short of the goal the streak waits, and the lesson still celebrates', async () => {
    useProgressStore.setState({
      progress: {
        ...defaultProgress(),
        dailyGoalXp: 50,
        streak: { current: 2, longest: 5, lastActiveDay: '2026-12-05', freezes: 0 },
      },
    });
    const screen = await open();
    await cleanRun(screen);
    expect(saved().streak.current).toBe(2);
    expect(saved().xp.byDay[TODAY]).toBe(15);
    expect(confetti(screen)?.getAttribute('data-size')).toBe('small');
    expect(screen.container.textContent).not.toMatch(/Daily goal reached/);
  });

  it('a 7-day streak gets the big confetti and says so; the freeze is banked', async () => {
    useProgressStore.setState({
      progress: {
        ...defaultProgress(),
        dailyGoalXp: 10,
        streak: { current: 6, longest: 6, lastActiveDay: '2026-12-05', freezes: 0 },
      },
    });
    const screen = await open();
    await cleanRun(screen);
    await expect.element(screen.getByText('7-day streak')).toBeVisible();
    expect(confetti(screen)?.getAttribute('data-size')).toBe('big');
    expect(saved().streak).toMatchObject({ current: 7, longest: 7, freezes: 1 });
  });

  it("finishing a unit's last lesson gets the big confetti, once", async () => {
    useProgressStore.setState({
      progress: {
        ...defaultProgress(),
        completedLessons: { first: { firstAt: 'x', bestAccuracy: 1, timesDone: 1 } },
      },
    });
    let screen = await open(LESSON, ['first', 'test-lesson']);
    await cleanRun(screen);
    await expect.element(screen.getByText('Unit complete')).toBeVisible();
    expect(confetti(screen)?.getAttribute('data-size')).toBe('big');
    await screen.unmount();

    // A replay doesn't complete the unit again.
    screen = await open(LESSON, ['first', 'test-lesson']);
    await cleanRun(screen);
    expect(screen.container.textContent).not.toMatch(/Unit complete/);
    expect(confetti(screen)?.getAttribute('data-size')).toBe('small');
  });

  it('in landscape, Continue stays on screen under every celebration line', async () => {
    await page.viewport(844, 390);
    useProgressStore.setState({
      progress: {
        ...defaultProgress(),
        dailyGoalXp: 10,
        streak: { current: 6, longest: 6, lastActiveDay: '2026-12-05', freezes: 0 },
        completedLessons: { first: { firstAt: 'x', bestAccuracy: 1, timesDone: 1 } },
      },
    });
    const screen = await open(LESSON, ['first', 'test-lesson']);
    await cleanRun(screen);
    await expect.element(screen.getByText('Unit complete')).toBeVisible();
    await expect.element(screen.getByText('7-day streak')).toBeVisible();
    await expect.element(screen.getByText('Daily goal reached')).toBeVisible();
    const box = screen.getByRole('button', { name: 'Continue' }).element().getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    await page.viewport(390, 844);
  });

  it('with reduced motion the results show no confetti', async () => {
    const screen = await render(
      <MotionProvider reduceMotion>
        <LessonPlayer lesson={LESSON} seed={1} onExit={onExit} />
      </MotionProvider>,
    );
    await cleanRun(screen);
    expect(confetti(screen)).toBeNull();
    expect(document.getAnimations()).toEqual([]);
  });
});

describe('the fixture lesson', () => {
  // Since F8.1 it is an MDX file, loaded through the content registry like every lesson.
  const fixture = async () => (await contentRegistry.loadLesson(FIXTURE_LESSON_ID))!;
  const markerNames = (screen: RenderResult) =>
    [...screen.container.querySelectorAll('[data-marker]')].map((m) => m.textContent);

  it('plays its cards, with notes placed by src/theory for the tuning', async () => {
    const screen = await open(await fixture());
    await expect.element(cardHeading(screen, 'Seven letters')).toBeVisible();
    // Standard tuning: the naturals on the low E string up to fret 5.
    await expect.poll(() => markerNames(screen)).toEqual(['E', 'F', 'G', 'A']);
    await screen.getByRole('button', { name: 'Next' }).click();
    await expect.element(cardHeading(screen, 'One fret, one half step')).toBeVisible();
    await screen.getByRole('button', { name: 'Next' }).click();
    await expect.element(cardHeading(screen, 'No sharp between E and F')).toBeVisible();
    await expect.poll(() => markerNames(screen)).toEqual(['E', 'F']);
    await screen.getByRole('button', { name: 'Start quiz' }).click();
    await expect.element(screen.getByRole('button', { name: 'Check' })).toBeVisible();
  });

  it('follows the tuning in the settings', async () => {
    useSettingsStore.setState({ settings: { ...defaultSettings(), tuning: 'facgce' } });
    const screen = await open(await fixture());
    await expect.element(cardHeading(screen, 'Seven letters')).toBeVisible();
    // FACGCE: the low string is F, so F, G and A sit at frets 0, 2 and 4.
    await expect.poll(() => markerNames(screen)).toEqual(['F', 'G', 'A']);
    // E falls at fret 11 on an F string: the E and F card moves its window there.
    await screen.getByRole('button', { name: 'Next' }).click();
    await screen.getByRole('button', { name: 'Next' }).click();
    await expect.element(cardHeading(screen, 'No sharp between E and F')).toBeVisible();
    await expect.poll(() => markerNames(screen)).toEqual(['E', 'F']);
  });

  it("follows the lesson's own tuning over the settings", async () => {
    const screen = await open({ ...(await fixture()), tuning: 'facgce' });
    await expect.element(cardHeading(screen, 'Seven letters')).toBeVisible();
    await expect.poll(() => markerNames(screen)).toEqual(['F', 'G', 'A']);
    // The quiz is asked in that tuning too.
    for (let i = 0; i < 2; i++) await screen.getByRole('button', { name: 'Next' }).click();
    await screen.getByRole('button', { name: 'Start quiz' }).click();
    await expect.element(screen.getByRole('button', { name: 'Check' })).toBeVisible();
    // The board's name can't carry the tuning here: on an open-string question it would give the
    // answer away (FACGCE spells the open strings), so the tuning is read from the board itself.
    await expect.element(screen.getByTestId('fretboard')).toHaveAttribute('data-tuning', 'facgce');
  });

  it('badges a pinned tuning only when it differs from the settings (F14.1)', async () => {
    const pinned = await open({ ...(await fixture()), tuning: 'dropD' });
    await expect.element(pinned.getByTestId('tuning-badge')).toHaveTextContent('Tuning: Drop D');
    pinned.unmount();
    // Most lessons pin standard: with standard in the settings there is nothing to point out.
    const same = await open({ ...(await fixture()), tuning: 'standard' });
    await expect.element(cardHeading(same, 'Seven letters')).toBeVisible();
    expect(same.container.querySelector('[data-testid="tuning-badge"]')).toBeNull();
    same.unmount();
    // A standard lesson played by someone in FACGCE says so.
    useSettingsStore.setState({ settings: { ...defaultSettings(), tuning: 'facgce' } });
    const standard = await open({ ...(await fixture()), tuning: 'standard' });
    await expect
      .element(standard.getByTestId('tuning-badge'))
      .toHaveTextContent('Tuning: Standard');
  });
});

describe('F16.2 lesson header', () => {
  it('says a lost heart in the verdict and animates the emptied heart once', async () => {
    const screen = await open();
    await toQuiz(screen);
    await screen.getByRole('radio', { name: 'wrong', exact: true }).click();
    await screen.getByRole('button', { name: 'Check' }).click();
    await expect
      .element(screen.getByRole('status').getByText('You lost a heart, 4 left.'))
      .toBeVisible();
    const lost = hearts(screen, 4).element().querySelector('[data-heart-lost]');
    expect(lost).not.toBeNull();
    expect(getComputedStyle(lost!).animationName).toBe('heart-lose');
  });

  it('draws the quiz header on rosewood', async () => {
    const screen = await open();
    await toQuiz(screen);
    const header = screen.container.querySelector('main > header')!;
    const wood = document.createElement('div');
    wood.style.backgroundColor = 'var(--wood)';
    document.body.append(wood);
    expect(getComputedStyle(header).backgroundColor).toBe(getComputedStyle(wood).backgroundColor);
    wood.remove();
  });
});

describe('F16.4 keys', () => {
  it('arrows move between cards and Esc asks to quit', async () => {
    const screen = await open();
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(cardHeading(screen, 'Card two')).toBeVisible();
    await userEvent.keyboard('{ArrowLeft}');
    await expect.element(cardHeading(screen, 'Card one')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect.element(screen.getByRole('dialog', { name: 'Quit this lesson?' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  });

  it('a whole lesson plays from the keyboard', async () => {
    const screen = await open();
    for (let i = 0; i < LESSON.cards.length - 1; i++) await userEvent.keyboard('{ArrowRight}');
    // The last card's button starts the quiz; arrows never skip it.
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(cardHeading(screen, 'Card three')).toBeVisible();
    await userEvent.keyboard('{Enter}');
    for (let i = 0; i < LESSON.quiz.length; i++) {
      await expect.element(screen.getByRole('button', { name: 'Check' })).toBeVisible();
      // Options are shuffled: press the number of the right one.
      const radios = [...document.querySelectorAll<HTMLInputElement>('input[type=radio]')];
      const right = radios.findIndex((r) => r.closest('label')!.textContent!.includes('right'));
      await userEvent.keyboard(String(right + 1));
      await userEvent.keyboard('{Enter}');
      await userEvent.keyboard('{Enter}');
    }
    await expect.poll(() => document.activeElement?.textContent).toBe('Lesson complete');
  });
});

describe('F16.5 reading width', () => {
  it('keeps card text near 65 characters a line on a wide screen', async () => {
    await page.viewport(1280, 800);
    onTestFinished(() => page.viewport(390, 844));
    const screen = await open();
    const p = screen.getByText('Body one').element();
    expect(getComputedStyle(p).maxWidth).toMatch(/px$/);
    expect(p.getBoundingClientRect().width).toBeLessThan(
      screen.getByTestId('lesson-card').element().getBoundingClientRect().width - 40,
    );
  });
});

describe('F16.6 page title', () => {
  it('opening a lesson sets the title to its name', async () => {
    await open();
    await expect.poll(() => document.title).toBe('Test lesson · Open Strings');
  });
});

describe('F16.7 motion', () => {
  it('slides cards in, fades questions in and staggers the results', async () => {
    const screen = await render(
      <MotionProvider reduceMotion={false}>
        <LessonPlayer lesson={LESSON} seed={1} onExit={onExit} />
      </MotionProvider>,
    );
    await screen.getByRole('button', { name: 'Next' }).click();
    const body = screen.getByText('Body two').element().parentElement!;
    expect(getComputedStyle(body).animationName).toBe('card-in');
    await screen.getByRole('button', { name: 'Next' }).click();
    await screen.getByRole('button', { name: 'Start quiz' }).click();
    const prompt = screen.getByRole('heading', { level: 2, name: 'First?' }).element();
    expect(getComputedStyle(prompt).animationName).toBe('fade-in');
    await answer(screen, true);
    await answer(screen, true);
    const heading = screen.getByRole('heading', { level: 2, name: 'Lesson complete' }).element();
    const xp = screen.getByText('+15 XP').element().closest('.self-start')!;
    expect(getComputedStyle(heading).animationName).toBe('rise-in');
    expect(getComputedStyle(xp).animationName).toBe('rise-in');
    expect(parseFloat(getComputedStyle(xp).animationDelay)).toBeGreaterThan(0);
  });
});
