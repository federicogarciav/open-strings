import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import '../index.css';
import { formatNote, type Note } from '../theory';
import { countTapTargets, smallTapTargets } from '../ui/testing/tapTargets';
import { DevAudio } from './DevAudio';

// Fake engines behind our own AudioEngine interface: the sampler, and one per soundfont instrument and kit.
const fakes = vi.hoisted(() => {
  const make = () => {
    const listeners = new Set<() => void>();
    return {
      state: 'idle' as string,
      ready: false,
      init: vi.fn(async () => {}),
      playNote: vi.fn(),
      playNotes: vi.fn(),
      stopAll: vi.fn(),
      setVoice: vi.fn(),
      subscribe: vi.fn((fn: () => void) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      }),
      emit(state: string) {
        this.state = state;
        listeners.forEach((fn) => fn());
      },
    };
  };
  const soundfont = make();
  return {
    make,
    tone: make(),
    /** The clean MusyngKite soundfont, the default A/B candidate. */
    soundfont,
    /** Every soundfont engine, keyed kit/instrument as the real cache is. */
    fontEngines: new Map([['MusyngKite/electric_guitar_clean', soundfont]]),
    context: null as null | (EventTarget & { state: string }),
    /** The instrument and kit of each soundfont engine asked for, in order. */
    fonts: [] as [string | undefined, string | undefined][],
  };
});
vi.mock('../audio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../audio')>()),
  getAudioEngine: () => fakes.tone,
  getSoundfontEngine: (instrument?: string, kit?: string) => {
    fakes.fonts.push([instrument, kit]);
    const key = `${kit ?? 'MusyngKite'}/${instrument ?? 'electric_guitar_clean'}`;
    let engine = fakes.fontEngines.get(key);
    if (!engine) {
      engine = fakes.make();
      fakes.fontEngines.set(key, engine);
    }
    return engine;
  },
  sharedAudioContext: { current: () => fakes.context, unlock: vi.fn() },
}));

beforeEach(() => {
  for (const fake of [fakes.tone, ...fakes.fontEngines.values()]) {
    fake.playNote.mockClear();
    fake.playNotes.mockClear();
    fake.stopAll.mockClear();
    fake.setVoice.mockClear();
    fake.state = 'idle';
  }
  fakes.context = null;
  fakes.fonts = [];
});

const names = (notes: Note[]) => notes.map(formatNote);

describe('#/dev/audio', () => {
  it('has a button per open string of each tuning, low to high', async () => {
    const screen = await render(<DevAudio />);
    const strings = (group: string) =>
      [...screen.getByRole('group', { name: group }).element().querySelectorAll('button')].map(
        (b) => b.textContent,
      );
    expect(strings('Standard')).toEqual(['E2', 'A2', 'D3', 'G3', 'B3', 'E4', 'All six']);
    expect(strings('Drop D')).toEqual(['D2', 'A2', 'D3', 'G3', 'B3', 'E4', 'All six']);
    expect(strings('FACGCE')).toEqual(['F2', 'A2', 'C3', 'G3', 'C4', 'E4', 'All six']);
  });

  it('plays one open string on the sampler', async () => {
    const screen = await render(<DevAudio />);
    await screen.getByRole('group', { name: 'Drop D' }).getByRole('button', { name: 'D2' }).click();
    expect(fakes.tone.playNote).toHaveBeenCalledTimes(1);
    expect(formatNote(fakes.tone.playNote.mock.calls[0]![0])).toBe('D2');
    expect(fakes.soundfont.playNote).not.toHaveBeenCalled();
  });

  it('plays all six strings low to high as an arpeggio', async () => {
    const screen = await render(<DevAudio />);
    await screen
      .getByRole('group', { name: 'FACGCE' })
      .getByRole('button', { name: 'All six' })
      .click();
    const [notes, mode] = fakes.tone.playNotes.mock.calls[0]!;
    expect(names(notes)).toEqual(['F2', 'A2', 'C3', 'G3', 'C4', 'E4']);
    expect(mode).toBe('arp');
  });

  it('runs chromatically from E2 to E6', async () => {
    const screen = await render(<DevAudio />);
    await screen.getByRole('button', { name: 'Chromatic E2 to E6' }).click();
    const [notes, mode] = fakes.tone.playNotes.mock.calls[0]!;
    expect(mode).toBe('arp');
    expect(notes).toHaveLength(49);
    expect(formatNote(notes[0])).toBe('E2');
    expect(formatNote(notes[1])).toBe('F2');
    expect(formatNote(notes.at(-1))).toBe('E6');
  });

  it('switches the same buttons to the soundfont for the A/B', async () => {
    const screen = await render(<DevAudio />);
    const soundfont = screen.getByRole('button', { name: 'Soundfont (MusyngKite)' });
    await soundfont.click();
    await expect.element(soundfont).toHaveAttribute('aria-pressed', 'true');
    await screen
      .getByRole('group', { name: 'Standard' })
      .getByRole('button', { name: 'E2' })
      .click();
    expect(formatNote(fakes.soundfont.playNote.mock.calls[0]![0])).toBe('E2');
    expect(fakes.tone.playNote).not.toHaveBeenCalled();
  });

  it('stops the sampler and every soundfont engine', async () => {
    const screen = await render(<DevAudio />);
    await screen.getByRole('button', { name: 'Stop' }).click();
    expect(fakes.tone.stopAll).toHaveBeenCalledTimes(1);
    for (const key of [
      'MusyngKite/electric_guitar_clean',
      'MusyngKite/distortion_guitar',
      'MusyngKite/overdriven_guitar',
      'FluidR3_GM/distortion_guitar',
      'FluidR3_GM/overdriven_guitar',
    ]) {
      expect(fakes.fontEngines.get(key)?.stopAll, key).toHaveBeenCalledTimes(1);
    }
  });

  it('shows the audio context and the sample state as they change', async () => {
    const screen = await render(<DevAudio />);
    const status = screen.getByTestId('audio-status');
    await expect.element(status).toHaveTextContent('Audio: not started. Sound: idle.');

    const ctx = Object.assign(new EventTarget(), { state: 'suspended' });
    fakes.context = ctx;
    fakes.tone.emit('loading');
    await expect.element(status).toHaveTextContent('Audio: suspended. Sound: loading.');

    ctx.state = 'running';
    ctx.dispatchEvent(new Event('statechange'));
    await expect.element(status).toHaveTextContent('Audio: running. Sound: loading.');
  });

  it('credits the samples and shows the silent switch hint', async () => {
    const screen = await render(<DevAudio />);
    await expect
      .element(screen.getByText(/tonejs-instruments by Nicholaus Brosowsky/))
      .toBeVisible();
    await expect.element(screen.getByText(/silent switch/i)).toBeVisible();
  });

  it('keeps every control at least 44 px', async () => {
    const screen = await render(<DevAudio />);
    expect(countTapTargets(screen.container)).toBeGreaterThan(20);
    expect(smallTapTargets(screen.container)).toEqual([]);
  });
});

describe('#/dev/audio distorted candidates (F4.4)', () => {
  const sound = (screen: Awaited<ReturnType<typeof render>>, name: string) =>
    screen.getByRole('group', { name: 'Sound' }).getByRole('button', { name, exact: true });
  const playE2 = (screen: Awaited<ReturnType<typeof render>>) =>
    screen.getByRole('group', { name: 'Standard' }).getByRole('button', { name: 'E2' }).click();

  it('lists the clean, sampler and soundfont candidates', async () => {
    const screen = await render(<DevAudio />);
    const chips = [
      ...screen.getByRole('group', { name: 'Sound' }).element().querySelectorAll('button'),
    ].map((b) => b.textContent);
    expect(chips).toEqual([
      'Electric samples',
      'Crunch',
      'High gain',
      'Soundfont (MusyngKite)',
      'Distortion (MusyngKite)',
      'Overdrive (MusyngKite)',
      'Distortion (FluidR3)',
      'Overdrive (FluidR3)',
    ]);
  });

  it('plays crunch and high gain through the sampler with that voice', async () => {
    const screen = await render(<DevAudio />);
    for (const [name, voice] of [
      ['Crunch', 'crunch'],
      ['High gain', 'highGain'],
      ['Electric samples', 'clean'],
    ] as const) {
      await sound(screen, name).click();
      await expect.element(sound(screen, name)).toHaveAttribute('aria-pressed', 'true');
      expect(fakes.tone.setVoice).toHaveBeenLastCalledWith(voice);
      fakes.tone.playNote.mockClear();
      await playE2(screen);
      expect(formatNote(fakes.tone.playNote.mock.calls[0]![0])).toBe('E2');
    }
    expect(fakes.soundfont.playNote).not.toHaveBeenCalled();
  });

  it('plays each soundfont candidate through the engine for its instrument and kit', async () => {
    const screen = await render(<DevAudio />);
    for (const [name, instrument, kit] of [
      ['Distortion (MusyngKite)', 'distortion_guitar', 'MusyngKite'],
      ['Overdrive (MusyngKite)', 'overdriven_guitar', 'MusyngKite'],
      ['Distortion (FluidR3)', 'distortion_guitar', 'FluidR3_GM'],
      ['Overdrive (FluidR3)', 'overdriven_guitar', 'FluidR3_GM'],
      ['Soundfont (MusyngKite)', 'electric_guitar_clean', 'MusyngKite'],
    ] as const) {
      await sound(screen, name).click();
      for (const fake of fakes.fontEngines.values()) fake.playNote.mockClear();
      await playE2(screen);
      const chosen = fakes.fontEngines.get(`${kit}/${instrument}`)!;
      expect(chosen.playNote).toHaveBeenCalledTimes(1);
      expect(formatNote(chosen.playNote.mock.calls[0]![0])).toBe('E2');
      // No other soundfont played it.
      const others = [...fakes.fontEngines.values()].filter((f) => f !== chosen);
      expect(others.every((f) => f.playNote.mock.calls.length === 0)).toBe(true);
    }
    expect(fakes.tone.playNote).not.toHaveBeenCalled();
  });

  it('plays E5, A5 and D5 as power chords', async () => {
    const screen = await render(<DevAudio />);
    const chords = screen.getByRole('group', { name: 'Power chords' });
    for (const [name, notes] of [
      ['E5', ['E2', 'B2', 'E3']],
      ['A5', ['A2', 'E3', 'A3']],
      ['D5', ['D3', 'A3', 'D4']],
    ] as const) {
      fakes.tone.playNotes.mockClear();
      await chords.getByRole('button', { name }).click();
      const [played, mode] = fakes.tone.playNotes.mock.calls[0]!;
      expect(names(played)).toEqual(notes);
      expect(mode).toBe('chord');
    }
  });
});
