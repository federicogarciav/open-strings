import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render, type RenderResult } from 'vitest-browser-react';
import '../../index.css';
import { OVERDRIVE_ATTRIBUTION, SAMPLE_ATTRIBUTION } from '../../audio';
import {
  KEYS,
  LocalStorageAdapter,
  configureStorage,
  defaultProgress,
  defaultSettings,
  exportBackup,
  hydrateStores,
  resetStores,
  useProgressStore,
  useSettingsStore,
} from '../../storage';
import { MemoryStorage } from '../../storage/memoryStorage';
import { countTapTargets, smallTapTargets } from '../../ui/testing/tapTargets';
import { ProfileScreen } from './ProfileScreen';

let storage: MemoryStorage;
let adapter: LocalStorageAdapter;

beforeEach(async () => {
  storage = new MemoryStorage();
  adapter = new LocalStorageAdapter(storage);
  configureStorage(adapter);
  resetStores();
  await hydrateStores();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const settings = () => useSettingsStore.getState().settings;
const stored = (key: string) => JSON.parse(storage.getItem(key) ?? 'null');

async function open() {
  const screen = await render(<ProfileScreen />);
  const region = screen.getByRole('region', { name: 'Settings' });
  await expect.element(region).toBeVisible();
  return { screen, region };
}

const group = (screen: RenderResult, name: string) => screen.getByRole('group', { name });

it('has a settings section with the iPhone silent switch hint', async () => {
  const { region } = await open();
  const hint = region.getByText(/silent switch/i);
  await expect.element(hint).toBeVisible();
  expect(hint.element().textContent).toMatch(/iPhone.*silent switch.*mutes/i);
});

describe('a control for every setting, saved as soon as it changes', () => {
  it.each([
    ['Tuning', 'Drop D (D A D G B E)', { tuning: 'dropD' }],
    ['Tuning', 'FACGCE', { tuning: 'facgce' }],
    ['Fretboard labels', 'Note names', { labels: 'names' }],
    ['Fretboard labels', 'None', { labels: 'none' }],
    ['Guitar sound', 'Overdrive', { guitarSound: 'overdrive' }],
    ['Guitar sound', 'High gain', { guitarSound: 'highGain' }],
    ['Sharps or flats', 'Flats', { accidentals: 'flats' }],
    ['Sharps or flats', 'Sharps', { accidentals: 'sharps' }],
    ['Frets on your guitar', '24', { fretCount: 24 }],
    ['Frets on your guitar', '12', { fretCount: 12 }],
  ])('%s: %s', async (groupName, option, expected) => {
    const { screen } = await open();
    const button = group(screen, groupName).getByRole('button', { name: option, exact: true });
    await button.click();
    await expect.element(button).toHaveAttribute('aria-pressed', 'true');
    expect(settings()).toMatchObject(expected);
    expect(stored(KEYS.settings)).toMatchObject(expected);
  });

  it('shows the saved choice as selected', async () => {
    await useSettingsStore.getState().update({ tuning: 'facgce', guitarSound: 'highGain' });
    const { screen } = await open();
    await expect
      .element(group(screen, 'Tuning').getByRole('button', { name: 'FACGCE' }))
      .toHaveAttribute('aria-pressed', 'true');
    await expect
      .element(group(screen, 'Tuning').getByRole('button', { name: /^Standard/ }))
      .toHaveAttribute('aria-pressed', 'false');
    await expect
      .element(group(screen, 'Guitar sound').getByRole('button', { name: 'High gain' }))
      .toHaveAttribute('aria-pressed', 'true');
  });

  it.each([
    ['Sound', 'sound', true],
    ['Reduce motion', 'reduceMotion', false],
  ] as const)('%s is a switch', async (name, field, initial) => {
    const { screen } = await open();
    const toggle = screen.getByRole('switch', { name });
    await expect.element(toggle).toHaveAttribute('aria-checked', String(initial));
    await toggle.click();
    await expect.element(toggle).toHaveAttribute('aria-checked', String(!initial));
    expect(settings()[field]).toBe(!initial);
    expect(stored(KEYS.settings)[field]).toBe(!initial);
  });

  it('volume is a slider from 0 to 100 that saves 0 to 1', async () => {
    const { screen } = await open();
    const slider = screen.getByRole('slider', { name: 'Volume' });
    await expect.element(slider).toHaveValue(String(defaultSettings().volume * 100));
    const input = slider.element() as HTMLInputElement;
    expect([input.min, input.max]).toEqual(['0', '100']);
    // Keyboard steps of 5: 80 down to 35.
    input.focus();
    for (let i = 0; i < 9; i++) await userEvent.keyboard('{ArrowLeft}');
    await expect.element(slider).toHaveValue('35');
    expect(settings().volume).toBe(0.35);
    expect(stored(KEYS.settings).volume).toBe(0.35);
  });

  it('daily goal is saved to progress', async () => {
    const { screen } = await open();
    const goals = group(screen, 'Daily goal');
    await expect
      .element(goals.getByRole('button', { name: '20 XP' }))
      .toHaveAttribute('aria-pressed', 'true');
    await goals.getByRole('button', { name: '50 XP' }).click();
    expect(useProgressStore.getState().progress.dailyGoalXp).toBe(50);
    expect(stored(KEYS.progress).dailyGoalXp).toBe(50);
    expect(group(screen, 'Daily goal').getByRole('button').all()).toHaveLength(4);
  });

  it('every control is at least 44 by 44 px', async () => {
    const { region } = await open();
    expect(countTapTargets(region.element())).toBeGreaterThanOrEqual(20);
    expect(smallTapTargets(region.element())).toEqual([]);
  });
});

it('credits both guitar sounds', async () => {
  const { region } = await open();
  await expect
    .element(region.getByText(OVERDRIVE_ATTRIBUTION.text, { exact: false }))
    .toBeVisible();
  await expect.element(region.getByText(SAMPLE_ATTRIBUTION.text, { exact: false })).toBeVisible();
  const links = region
    .getByRole('link')
    .all()
    .map((l) => l.element().getAttribute('href'));
  expect(links).toEqual(
    expect.arrayContaining([OVERDRIVE_ATTRIBUTION.sourceUrl, OVERDRIVE_ATTRIBUTION.licenseUrl]),
  );
});

describe('backup', () => {
  const backupRegion = (screen: RenderResult) => screen.getByRole('region', { name: 'Backup' });

  it('exports a dated JSON file with everything stored', async () => {
    await useSettingsStore.getState().update({ tuning: 'facgce' });
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:backup';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const downloads: { href: string; download: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push({ href: this.href, download: this.download });
    });
    const { screen } = await open();
    await backupRegion(screen).getByRole('button', { name: 'Export progress' }).click();
    await vi.waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0]!.href).toBe('blob:backup');
    expect(downloads[0]!.download).toMatch(/^open-strings-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(blobs[0]!.type).toBe('application/json');
    const file = JSON.parse(await blobs[0]!.text());
    expect(file.app).toBe('open-strings');
    expect(file.settings.tuning).toBe('facgce');
  });

  async function importFile(screen: RenderResult, text: string) {
    // What the Import button opens: the browser's own file picker, which a test can't drive.
    const element = backupRegion(screen)
      .element()
      .querySelector<HTMLInputElement>('input[type="file"]')!;
    const opened = vi.spyOn(element, 'click').mockImplementation(() => {});
    await backupRegion(screen).getByRole('button', { name: 'Import progress' }).click();
    expect(opened).toHaveBeenCalledTimes(1);
    expect(element.accept).toBe('application/json,.json');
    const transfer = new DataTransfer();
    transfer.items.add(new File([text], 'backup.json', { type: 'application/json' }));
    element.files = transfer.files;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }

  it('imports a backup and shows it at once', async () => {
    const source = new LocalStorageAdapter(new MemoryStorage());
    configureStorage(source);
    await useSettingsStore.getState().update({ tuning: 'dropD' });
    await useProgressStore.getState().update({ dailyGoalXp: 30 });
    const text = JSON.stringify(await exportBackup(source, () => new Date()));
    configureStorage(adapter);
    resetStores();
    await hydrateStores();

    const { screen } = await open();
    await importFile(screen, text);
    await expect.element(screen.getByRole('status').getByText(/restored/i)).toBeVisible();
    await expect
      .element(group(screen, 'Tuning').getByRole('button', { name: /^Drop D/ }))
      .toHaveAttribute('aria-pressed', 'true');
    expect(stored(KEYS.progress).dailyGoalXp).toBe(30);
  });

  it('rejects a bad file with a message and changes nothing', async () => {
    await useSettingsStore.getState().update({ tuning: 'facgce' });
    const before = storage.getItem(KEYS.settings);
    const { screen } = await open();
    await importFile(screen, '{"app":"something-else"}');
    await expect
      .element(screen.getByRole('alert').getByText('This is not an Open Strings backup.'))
      .toBeVisible();
    expect(storage.getItem(KEYS.settings)).toBe(before);
    expect(settings().tuning).toBe('facgce');
  });

  it('resets only after confirming', async () => {
    await useSettingsStore.getState().update({ tuning: 'facgce' });
    await useProgressStore.getState().update({ dailyGoalXp: 50 });
    const { screen } = await open();
    const reset = backupRegion(screen).getByRole('button', { name: 'Reset everything' });

    await reset.click();
    const dialog = screen.getByRole('dialog', { name: 'Reset everything?' });
    await expect.element(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect.element(dialog).not.toBeInTheDocument();
    expect(settings().tuning).toBe('facgce');
    expect(storage.getItem(KEYS.settings)).not.toBeNull();

    await reset.click();
    await screen
      .getByRole('dialog', { name: 'Reset everything?' })
      .getByRole('button', { name: 'Erase everything' })
      .click();
    await expect.element(screen.getByRole('status').getByText(/erased/i)).toBeVisible();
    expect(storage.length).toBe(0);
    expect(settings()).toEqual(defaultSettings());
    expect(useProgressStore.getState().progress).toEqual(defaultProgress());
    await expect
      .element(group(screen, 'Tuning').getByRole('button', { name: /^Standard/ }))
      .toHaveAttribute('aria-pressed', 'true');
  });
});

it('titles the settings groups in the sans-serif, like the switch and slider labels', async () => {
  const { screen } = await open();
  const title = screen.getByRole('heading', { name: 'Daily goal' }).element();
  const label = screen.getByText('Volume', { exact: true }).element();
  expect(getComputedStyle(title).fontFamily).toBe(getComputedStyle(label).fontFamily);
  expect(getComputedStyle(title).fontFamily).toMatch(/Instrument Sans/);
});
