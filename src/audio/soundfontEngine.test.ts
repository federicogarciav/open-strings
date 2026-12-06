import { describe, expect, it, vi } from 'vitest';
import { parseNote } from '../theory';
import { SoundfontEngine, type SmplrLike } from './soundfontEngine';

function setup() {
  const start = vi.fn();
  const stop = vi.fn();
  let finish!: () => void;
  let fail!: (e: Error) => void;
  const Soundfont = vi.fn(() => ({
    load: new Promise<void>((resolve, reject) => {
      finish = resolve;
      fail = reject;
    }),
    start,
    stop,
  }));
  const smplr: SmplrLike = { Soundfont };
  const context = { state: 'running', currentTime: 5 } as AudioContext;
  const engine = new SoundfontEngine({ loadSmplr: async () => smplr, unlock: () => context });
  return {
    engine,
    Soundfont,
    start,
    stop,
    context,
    finish: () => finish(),
    fail: () => fail(new Error('404')),
  };
}

async function ready() {
  const s = setup();
  const done = s.engine.init();
  await vi.waitUntil(() => s.Soundfont.mock.calls.length > 0);
  s.finish();
  await done;
  return s;
}

describe('SoundfontEngine (A/B candidate)', () => {
  it('loads the MusyngKite clean electric guitar on the shared context', async () => {
    const { engine, Soundfont, context } = await ready();
    expect(Soundfont).toHaveBeenCalledWith(context, {
      instrument: 'electric_guitar_clean',
      kit: 'MusyngKite',
    });
    expect(engine.state).toBe('ready');
  });

  it('ends in error when the soundfont fails to load', async () => {
    const s = setup();
    const done = s.engine.init();
    await vi.waitUntil(() => s.Soundfont.mock.calls.length > 0);
    s.fail();
    await done;
    expect(s.engine.state).toBe('error');
  });

  it('plays MIDI numbers at the context time, velocity scaled to 0..127', async () => {
    const { engine, start } = await ready();
    engine.playNote(parseNote('E2'), { velocity: 0.5, duration: 2 });
    expect(start).toHaveBeenCalledWith({ note: 40, time: 5, duration: 2, velocity: 64 });
  });

  it('spreads an arpeggio from the context time', async () => {
    const { engine, start } = await ready();
    engine.playNotes(['E2', 'A2'].map(parseNote), 'arp', 500);
    expect(start.mock.calls.map((c) => [c[0].note, c[0].time])).toEqual([
      [40, 5],
      [45, 5.5],
    ]);
  });

  it('stops everything', async () => {
    const { engine, stop } = await ready();
    engine.stopAll();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

describe('SoundfontEngine instruments', () => {
  it('loads the instrument and kit it was made with', async () => {
    const Soundfont = vi.fn(() => ({ load: Promise.resolve(), start: vi.fn(), stop: vi.fn() }));
    const context = { state: 'running', currentTime: 0 } as AudioContext;
    const engine = new SoundfontEngine({
      loadSmplr: async () => ({ Soundfont }),
      unlock: () => context,
      instrument: 'distortion_guitar',
      kit: 'FluidR3_GM',
    });
    await engine.init();
    expect(Soundfont).toHaveBeenCalledWith(context, {
      instrument: 'distortion_guitar',
      kit: 'FluidR3_GM',
    });
    expect(engine.state).toBe('ready');
  });
});
