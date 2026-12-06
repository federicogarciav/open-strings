import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import '../index.css';
import { formatNote, type Note } from '../theory';
import { countTapTargets, smallTapTargets } from '../ui/testing/tapTargets';
import { DevAudio } from './DevAudio';

// Two fake engines behind our own AudioEngine interface: the sampler and the A/B soundfont.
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
  return {
    tone: make(),
    soundfont: make(),
    context: null as null | (EventTarget & { state: string }),
  };
});
vi.mock('../audio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../audio')>()),
  getAudioEngine: () => fakes.tone,
  getSoundfontEngine: () => fakes.soundfont,
  sharedAudioContext: { current: () => fakes.context, unlock: vi.fn() },
}));

beforeEach(() => {
  for (const fake of [fakes.tone, fakes.soundfont]) {
    fake.playNote.mockClear();
    fake.playNotes.mockClear();
    fake.stopAll.mockClear();
    fake.state = 'idle';
  }
  fakes.context = null;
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

  it('stops both engines', async () => {
    const screen = await render(<DevAudio />);
    await screen.getByRole('button', { name: 'Stop' }).click();
    expect(fakes.tone.stopAll).toHaveBeenCalledTimes(1);
    expect(fakes.soundfont.stopAll).toHaveBeenCalledTimes(1);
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
