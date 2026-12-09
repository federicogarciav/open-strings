import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../../index.css';
import { AppShell } from '../../app/AppShell';
import type { ContentRegistry } from '../../content';
import {
  LocalStorageAdapter,
  configureStorage,
  hydrateStores,
  resetStores,
  useProgressStore,
} from '../../storage';
import { MemoryStorage } from '../../storage/memoryStorage';
import { smallTapTargets } from '../../ui/testing/tapTargets';
import { LearnScreen } from './LearnScreen';

// docs/PLAN.md F9.2: the Learn path. Node states, unit progress, the pinned Start button, the
// message on a locked tap and the scroll to the current lesson.

type Content = Pick<ContentRegistry, 'units' | 'lessonSummary'>;

function content(units: { id: string; title: string; lessons: string[] }[]): Content {
  return {
    units: units.map((u, i) => ({
      id: u.id,
      order: i + 1,
      title: u.title,
      summary: `About ${u.title}`,
      color: i === 0 ? 'cherry' : 'pelhamBlue',
      checkpointLessonId: u.lessons[u.lessons.length - 1]!,
      lessonIds: u.lessons,
    })),
    lessonSummary: (id) => ({
      id,
      unit: 'u',
      order: 1,
      title: `Lesson ${id}`,
      goals: ['g'],
      xp: 10,
    }),
  };
}

// Unit A's checkpoint (a3) is done but a2 isn't: a content change after the fact. That gives every
// state at once: a1 completed, a2 current, a3 completed, b1 available, b2 locked.
const MIXED = content([
  { id: 'ua', title: 'Unit A', lessons: ['a1', 'a2', 'a3'] },
  { id: 'ub', title: 'Unit B', lessons: ['b1', 'b2'] },
]);

async function complete(...ids: string[]) {
  await useProgressStore.getState().update({
    completedLessons: Object.fromEntries(
      ids.map((id) => [id, { firstAt: '2026-12-01T10:00:00.000Z', bestAccuracy: 1, timesDone: 1 }]),
    ),
  });
}

beforeEach(async () => {
  configureStorage(new LocalStorageAdapter(new MemoryStorage()));
  resetStores();
  await hydrateStores();
  await page.viewport(390, 844);
});

function Lesson() {
  const { pathname } = useLocation();
  return <h1>{`Lesson at ${pathname}`}</h1>;
}

/** The Learn tab inside the real shell (tab bar and all), plus a stand-in lesson route. */
const openLearn = (path?: Content) =>
  render(
    <MemoryRouter initialEntries={['/learn']}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/learn" element={<LearnScreen content={path} />} />
        </Route>
        <Route path="/lesson/:lessonId" element={<Lesson />} />
      </Routes>
    </MemoryRouter>,
  );

const node = (screen: Awaited<ReturnType<typeof openLearn>>, name: string) =>
  screen.getByRole('button', { name: new RegExp(`^${name.replace('.', '\\.')}\\b`) });

it('renders each node state, named for screen readers', async () => {
  await complete('a1', 'a3');
  const screen = await openLearn(MIXED);
  const expected = [
    ['1.1', 'completed'],
    ['1.2', 'current'],
    ['1.3', 'completed'],
    ['2.1', 'available'],
    ['2.2', 'locked'],
  ] as const;
  for (const [number, state] of expected) {
    const el = node(screen, number);
    await expect.element(el).toHaveAttribute('data-state', state);
    await expect.element(el).toHaveAccessibleName(new RegExp(`, ${state}$`));
  }
  await expect.element(node(screen, '1.2')).toHaveAccessibleName('1.2 Lesson a2, current');
  // Locked still takes a tap (it explains why), so it says so in words, not by being disabled.
  const caption = (number: string) => node(screen, number).element().textContent;
  expect(caption('2.2')).toMatch(/2\.2 Locked$/);
  expect(caption('1.2')).toMatch(/1\.2 Up next$/);
  expect(caption('2.1')).toMatch(/2\.1 Open$/);
  expect(caption('1.1')).toMatch(/1\.1 Done$/);
});

it('unit headers show the unit and how much of it is done', async () => {
  await complete('a1', 'a3');
  const screen = await openLearn(MIXED);
  const unitA = screen.getByRole('region', { name: 'Unit 1: Unit A' });
  await expect.element(unitA.getByRole('heading', { level: 2, name: 'Unit A' })).toBeVisible();
  await expect.element(unitA.getByText('2 of 3 done')).toBeVisible();
  await expect.element(unitA.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '67');
  const unitB = screen.getByRole('region', { name: 'Unit 2: Unit B' });
  await expect.element(unitB.getByText('0 of 2 done')).toBeVisible();

  // F16.7: the unit number in the header names the unit; there is no color swatch.
  expect(unitB.getByTestId('unit-swatch').query()).toBeNull();

  // Section 7: a songbook chapter, headed by a large Caslon unit number.
  const number = unitB.getByTestId('unit-number').element();
  expect(number.textContent).toBe('Unit 2');
  const style = getComputedStyle(number);
  expect(style.fontFamily).toContain('Libre Caslon');
  const title = unitB.getByRole('heading', { level: 2 }).element();
  expect(parseFloat(style.fontSize)).toBeGreaterThan(parseFloat(getComputedStyle(title).fontSize));
});

it('Start opens the current lesson', async () => {
  await complete('a1', 'a3');
  const screen = await openLearn(MIXED);
  const start = screen.getByRole('button', { name: /^Start/ });
  await expect.element(start).toHaveAccessibleName('Start 1.2 Lesson a2');
  await start.click();
  await expect.element(screen.getByRole('heading', { name: 'Lesson at /lesson/a2' })).toBeVisible();
});

it('Start opens lesson 1.1 of the real content for a new user', async () => {
  const screen = await openLearn();
  await expect.element(node(screen, '1.1')).toHaveAttribute('data-state', 'current');
  await expect.element(node(screen, '1.2')).toHaveAttribute('data-state', 'locked');
  await screen.getByRole('button', { name: /^Start/ }).click();
  await expect
    .element(screen.getByRole('heading', { name: 'Lesson at /lesson/u1-l1-seven-letters' }))
    .toBeVisible();
});

it('a completed or available lesson opens when tapped', async () => {
  await complete('a1', 'a3');
  const screen = await openLearn(MIXED);
  await node(screen, '2.1').click();
  await expect.element(screen.getByRole('heading', { name: 'Lesson at /lesson/b1' })).toBeVisible();
});

it('a completed lesson opens for a replay', async () => {
  await complete('a1', 'a3');
  const screen = await openLearn(MIXED);
  await node(screen, '1.1').click();
  await expect.element(screen.getByRole('heading', { name: 'Lesson at /lesson/a1' })).toBeVisible();
});

it('a locked lesson stays shut and says what to finish first', async () => {
  await complete('a1', 'a3');
  const screen = await openLearn(MIXED);
  await node(screen, '2.2').click();
  await expect
    .element(screen.getByRole('status'))
    .toHaveTextContent('Lessons open in order. Next up: 1.2 Lesson a2.');
  await expect.element(screen.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
  // It can be dismissed.
  await screen.getByRole('button', { name: 'Dismiss' }).click();
  await expect.element(screen.getByRole('status')).not.toBeInTheDocument();
});

it('with every lesson done there is no Start button', async () => {
  await complete('a1', 'a2', 'a3', 'b1', 'b2');
  const screen = await openLearn(MIXED);
  await expect.element(node(screen, '2.2')).toHaveAttribute('data-state', 'completed');
  await expect.element(screen.getByRole('button', { name: /^Start/ })).not.toBeInTheDocument();
});

it('a second locked tap brings the message back for its full time', async () => {
  await complete('a1', 'a3');
  const screen = await openLearn(MIXED);
  await node(screen, '2.2').click();
  await expect.element(screen.getByRole('status')).toBeVisible();
  // The message lasts 5 s. A tap 3.5 s in starts the count again, so it's still up at 5.5 s.
  await new Promise((r) => setTimeout(r, 3500));
  await node(screen, '2.2').click();
  await new Promise((r) => setTimeout(r, 2000));
  expect(screen.container.querySelector('[role="status"]')).not.toBeNull();
});

it('dismissing the message puts focus back on the lesson that was tapped', async () => {
  await complete('a1', 'a3');
  const screen = await openLearn(MIXED);
  await node(screen, '2.2').click();
  await screen.getByRole('button', { name: 'Dismiss' }).click();
  await expect.element(screen.getByRole('status')).not.toBeInTheDocument();
  expect(document.activeElement).toBe(node(screen, '2.2').element());
});

const ORIENTATIONS = [
  ['portrait', 390, 844],
  ['landscape', 844, 390],
] as const;

it.each(ORIENTATIONS)(
  'a lesson focused from the keyboard is never hidden under the footer (%s)',
  async (_, width, height) => {
    await page.viewport(width, height);
    const ids = Array.from({ length: 20 }, (_, i) => `a${i + 1}`);
    const screen = await openLearn(content([{ id: 'ua', title: 'Unit A', lessons: ids }]));
    const footer = screen.getByRole('navigation', { name: 'Main' }).element().parentElement!;
    await expect.element(screen.getByRole('button', { name: /^Start/ })).toBeVisible();
    // Let the footer settle (the size observer reports a frame later), as it has long before
    // anyone presses Tab.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    window.scrollTo(0, 0);
    // Tab order: down the path one lesson at a time.
    for (let i = 1; i <= ids.length; i++) {
      const el = node(screen, `1.${i}`).element() as HTMLElement;
      el.focus();
      const rect = el.getBoundingClientRect();
      expect(rect.bottom, `1.${i}`).toBeLessThanOrEqual(footer.getBoundingClientRect().top);
    }
  },
);

it.each(ORIENTATIONS)(
  'Start is pinned just above the tab bar while the path scrolls (%s)',
  async (_, width, height) => {
    await page.viewport(width, height);
    const long = content([
      { id: 'ua', title: 'Unit A', lessons: Array.from({ length: 30 }, (_, i) => `a${i + 1}`) },
    ]);
    const screen = await openLearn(long);
    const start = screen.getByRole('button', { name: /^Start/ });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    await expect.element(start).toBeVisible();
    for (const y of [0, document.documentElement.scrollHeight]) {
      window.scrollTo(0, y);
      const button = start.element().getBoundingClientRect();
      const bar = nav.element().getBoundingClientRect();
      expect(Math.round(bar.bottom)).toBe(window.innerHeight);
      expect(button.bottom).toBeLessThanOrEqual(bar.top);
      expect(button.top).toBeGreaterThan(window.innerHeight / 2);
    }
  },
);

it.each(ORIENTATIONS)(
  'scrolls the current lesson into view, clear of the Start button (%s)',
  async (_, width, height) => {
    await page.viewport(width, height);
    const ids = Array.from({ length: 40 }, (_, i) => `a${i + 1}`);
    await complete(...ids.slice(0, 30));
    const screen = await openLearn(content([{ id: 'ua', title: 'Unit A', lessons: ids }]));
    const current = node(screen, '1.31');
    await expect.element(current).toHaveAttribute('data-state', 'current');
    await expect
      .poll(() => {
        const rect = current.element().getBoundingClientRect();
        const start = screen.getByRole('button', { name: /^Start/ }).element();
        return rect.top >= 0 && rect.bottom <= start.getBoundingClientRect().top;
      })
      .toBe(true);
    expect(window.scrollY).toBeGreaterThan(0);
  },
);

it('every node and button is a big enough tap target, in portrait and landscape', async () => {
  await complete('a1', 'a3');
  const screen = await openLearn(MIXED);
  await expect.element(node(screen, '1.1')).toBeVisible();
  expect(smallTapTargets(screen.container)).toEqual([]);
  await page.viewport(844, 390);
  await expect.element(node(screen, '1.1')).toBeVisible();
  expect(smallTapTargets(screen.container)).toEqual([]);
});

// F10.2: the daily goal ring and the streak flame in the Learn header, read at the app's clock.
describe('header', () => {
  const now = new Date(2026, 11, 7, 18, 0);

  async function at(progress: Partial<ReturnType<typeof useProgressStore.getState>['progress']>) {
    configureStorage(new LocalStorageAdapter(new MemoryStorage()), () => now);
    resetStores();
    await hydrateStores();
    await useProgressStore.getState().update(progress);
    return openLearn(MIXED);
  }

  it('a new user sees an empty ring and a 0-day streak, not lit', async () => {
    const screen = await at({});
    const ring = screen.getByRole('progressbar', { name: 'Daily goal' });
    await expect.element(ring).toHaveAttribute('aria-valuetext', '0 of 20 XP today');
    await expect
      .element(screen.getByRole('img', { name: '0 day streak, not extended today' }))
      .toBeVisible();
  });

  it("shows today's XP against the chosen goal, and a lit flame once today counts", async () => {
    const screen = await at({
      dailyGoalXp: 30,
      xp: { total: 70, byDay: { '2026-12-06': 50, '2026-12-07': 35 } },
      streak: { current: 4, longest: 9, lastActiveDay: '2026-12-07', freezes: 0 },
    });
    await expect
      .element(screen.getByRole('progressbar', { name: 'Daily goal' }))
      .toHaveAttribute('aria-valuetext', '35 of 30 XP today, goal reached');
    await expect.element(screen.getByRole('img', { name: '4 day streak' })).toBeVisible();
  });

  it('a streak from yesterday shows, unlit; one past its freezes shows 0', async () => {
    const live = await at({
      streak: { current: 6, longest: 6, lastActiveDay: '2026-12-06', freezes: 0 },
    });
    await expect
      .element(live.getByRole('img', { name: '6 day streak, not extended today' }))
      .toBeVisible();
    await live.unmount();
    const lost = await at({
      streak: { current: 6, longest: 6, lastActiveDay: '2026-12-04', freezes: 1 },
    });
    await expect
      .element(lost.getByRole('img', { name: '0 day streak, not extended today' }))
      .toBeVisible();
  });

  it('sits beside the title, inside the screen, in portrait and landscape', async () => {
    for (const [w, h] of [
      [390, 844],
      [844, 390],
    ] as const) {
      await page.viewport(w, h);
      const screen = await at({});
      const title = screen.getByRole('heading', { level: 1, name: 'Learn' }).element();
      const ring = screen.getByRole('progressbar', { name: 'Daily goal' }).element();
      const t = title.getBoundingClientRect();
      const r = ring.getBoundingClientRect();
      expect(r.right).toBeLessThanOrEqual(w);
      expect(r.left).toBeGreaterThan(t.left);
      expect(r.bottom).toBeGreaterThan(t.top);
      await screen.unmount();
    }
  });
});
