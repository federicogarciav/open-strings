import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseNote } from '../theory';
import { DEFAULT_DURATION, DEFAULT_VELOCITY } from './engine';
import { DRIVE, RELEASE_SECONDS, REVERB, ToneSamplerEngine, type ToneLike } from './toneEngine';

type SamplerOptions = ConstructorParameters<ToneLike['Sampler']>[0];

/** A sound the fake sampler started: when it starts and when it is told to stop. */
type Source = { note: string; start: number; velocity: number; stop: number };

/**
 * A stand-in for the parts of Tone the engine uses, with Tone's real release rules
 * (tone/build/esm/instrument/Sampler.js): triggerRelease and releaseAll stop only the sources still
 * listed as active, and triggerAttackRelease releases its own sources at once, scheduling the stop.
 * The test decides when samples finish loading.
 */
function fakeTone() {
  const calls = {
    setContext: vi.fn(),
    triggerRelease: vi.fn(),
    releaseAll: vi.fn(),
    connect: vi.fn(),
    toDestination: vi.fn(),
    sampler: [] as SamplerOptions[],
    reverb: [] as { decay: number; wet: number }[],
  };
  const sources: Source[] = [];
  /** Every effect node made, in order, with what it is connected to. */
  const nodes: FakeNode[] = [];
  class FakeNode {
    outputs: unknown[] = [];
    constructor(
      readonly kind: string,
      readonly options: Record<string, unknown>,
    ) {
      nodes.push(this);
    }
    connect(node: unknown) {
      this.outputs.push(node);
      return this;
    }
  }
  class Distortion extends FakeNode {
    constructor(options: Record<string, unknown>) {
      super('distortion', options);
    }
  }
  class Filter extends FakeNode {
    constructor(options: Record<string, unknown>) {
      super(`${options.type as string}`, options);
    }
  }
  class Volume extends FakeNode {
    /** Tone.Volume's gain in dB, as a signal the engine can set later. */
    volume: { value: number };
    constructor(options: Record<string, unknown>) {
      super('volume', options);
      this.volume = { value: options.volume as number };
    }
  }
  const samplers: Sampler[] = [];
  const reverbs: Reverb[] = [];
  class Sampler {
    outputs: unknown[] = [];
    private active = new Map<string, Source[]>();
    constructor(options: SamplerOptions) {
      calls.sampler.push(options);
      samplers.push(this);
    }
    triggerAttack(note: string, start: number, velocity: number) {
      const source = { note, start, velocity, stop: Infinity };
      sources.push(source);
      this.active.set(note, [...(this.active.get(note) ?? []), source]);
      return this;
    }
    triggerRelease(note: string, time: number) {
      calls.triggerRelease(note, time);
      for (const source of this.active.get(note) ?? []) source.stop = Math.min(source.stop, time);
      this.active.set(note, []);
      return this;
    }
    triggerAttackRelease(note: string, duration: number, time: number, velocity: number) {
      this.triggerAttack(note, time, velocity);
      return this.triggerRelease(note, time + duration);
    }
    releaseAll(time: number) {
      calls.releaseAll(time);
      for (const note of this.active.keys()) this.triggerRelease(note, time);
      return this;
    }
    connect(node: unknown) {
      calls.connect(node);
      this.outputs.push(node);
      return this;
    }
    disconnect() {
      this.outputs = [];
      return this;
    }
  }
  class Reverb {
    ready = Promise.resolve();
    constructor(options: { decay: number; wet: number }) {
      calls.reverb.push(options);
      reverbs.push(this);
    }
    toDestination() {
      calls.toDestination();
      return this;
    }
  }
  // Tone's own clock runs 0.1 s ahead of the context (its default lookAhead).
  let context: { currentTime: number } = { currentTime: 0 };
  const tone = {
    setContext: (c: { currentTime: number }, disposeOld?: boolean) => {
      calls.setContext(c, disposeOld);
      context = c;
    },
    getContext: () => ({ rawContext: context }),
    now: () => context.currentTime + 0.1,
    Sampler,
    Reverb,
    Distortion,
    Filter,
    Volume,
  };
  const lastSampler = () => calls.sampler.at(-1)!;
  return {
    tone,
    calls,
    sources,
    nodes,
    sampler: () => samplers.at(-1)!,
    reverb: () => reverbs.at(-1)!,
    loaded: () => lastSampler().onload(),
    failed: () => lastSampler().onerror(new Error('404')),
  };
}

function setup() {
  const fake = fakeTone();
  const context = { state: 'running', currentTime: 5 } as { currentTime: number } & AudioContext;
  const unlock = vi.fn(() => context);
  const loadTone = vi.fn(async () => fake.tone as unknown as ToneLike);
  const engine = new ToneSamplerEngine({ loadTone, unlock, baseUrl: '/base/samples/' });
  const states: string[] = [];
  engine.subscribe(() => states.push(engine.state));
  return { engine, fake, context, unlock, loadTone, states };
}

/** Lets the engine's awaits run until the sampler exists. */
const samplerCreated = (fake: ReturnType<typeof fakeTone>) =>
  vi.waitUntil(() => fake.calls.sampler.length > 0);

async function readyEngine() {
  const s = setup();
  const done = s.engine.init();
  await samplerCreated(s.fake);
  s.fake.loaded();
  await done;
  return s;
}

describe('ToneSamplerEngine state', () => {
  it('starts idle and does nothing until asked', () => {
    const { engine, unlock, loadTone } = setup();
    expect(engine.state).toBe('idle');
    expect(engine.ready).toBe(false);
    expect(unlock).not.toHaveBeenCalled();
    expect(loadTone).not.toHaveBeenCalled();
  });

  it('goes idle, loading, ready', async () => {
    const { engine, fake, states, unlock, context } = setup();
    const done = engine.init();
    // The context is unlocked right away, inside the user's gesture, before anything async.
    expect(unlock).toHaveBeenCalledTimes(1);
    expect(engine.state).toBe('loading');
    await samplerCreated(fake);
    // The context Tone opened on import is closed, so the app keeps its one AudioContext.
    expect(fake.calls.setContext).toHaveBeenCalledWith(context, true);
    expect(engine.ready).toBe(false);
    fake.loaded();
    await done;
    expect(engine.state).toBe('ready');
    expect(engine.ready).toBe(true);
    expect(states).toEqual(['loading', 'ready']);
  });

  it('loads the sample map from the base URL with a short release and a light reverb', async () => {
    const { fake } = await readyEngine();
    const options = fake.calls.sampler[0]!;
    expect(options.baseUrl).toBe('/base/samples/');
    expect(options.urls['E2']).toBe('E2.mp3');
    expect(Object.keys(options.urls)).toHaveLength(17);
    expect(options.release).toBe(RELEASE_SECONDS);
    expect(RELEASE_SECONDS).toBeGreaterThan(0);
    expect(RELEASE_SECONDS).toBeLessThanOrEqual(1);
    expect(fake.calls.reverb).toEqual([REVERB]);
    expect(REVERB.wet).toBeGreaterThan(0);
    expect(REVERB.wet).toBeLessThanOrEqual(0.3);
    expect(fake.calls.toDestination).toHaveBeenCalledTimes(1);
    expect(fake.calls.connect).toHaveBeenCalledTimes(1);
  });

  it('loads once however often init is called', async () => {
    const { engine, fake, loadTone } = setup();
    const first = engine.init();
    const second = engine.init();
    await samplerCreated(fake);
    fake.loaded();
    await Promise.all([first, second]);
    await engine.init();
    expect(loadTone).toHaveBeenCalledTimes(1);
    expect(fake.calls.sampler).toHaveLength(1);
  });

  it('ends in error when the samples fail, and can try again', async () => {
    const { engine, fake, states, loadTone } = setup();
    const done = engine.init();
    await samplerCreated(fake);
    fake.failed();
    await done;
    expect(engine.state).toBe('error');
    expect(engine.ready).toBe(false);

    const retry = engine.init();
    await vi.waitUntil(() => fake.calls.sampler.length === 2);
    fake.loaded();
    await retry;
    expect(engine.state).toBe('ready');
    expect(loadTone).toHaveBeenCalledTimes(2);
    expect(states).toEqual(['loading', 'error', 'loading', 'ready']);
    // Tone already wraps the app's context by then: closing "the old one" would close the app's.
    expect(fake.calls.setContext.mock.calls.map(([, disposeOld]) => disposeOld)).toEqual([
      true,
      false,
    ]);
  });

  it('ends in error when Tone itself fails to load', async () => {
    const { engine, loadTone } = setup();
    loadTone.mockRejectedValueOnce(new Error('offline'));
    await engine.init();
    expect(engine.state).toBe('error');
  });

  it('ends in error when the context cannot be created', async () => {
    const { engine, unlock } = setup();
    unlock.mockImplementationOnce(() => {
      throw new Error('no Web Audio');
    });
    await engine.init();
    expect(engine.state).toBe('error');
  });

  it('stops telling a listener once it unsubscribes', async () => {
    const { engine, fake } = setup();
    const listener = vi.fn();
    const stop = engine.subscribe(listener);
    stop();
    const done = engine.init();
    await samplerCreated(fake);
    fake.loaded();
    await done;
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('ToneSamplerEngine playing', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A ready engine with fake timers, so the test moves the clock. */
  async function playing() {
    const s = await readyEngine();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    /** Moves both clocks: timers and the audio context. */
    const advance = (ms: number) => {
      s.context.currentTime += ms / 1000;
      vi.advanceTimersByTime(ms);
    };
    return { ...s, advance };
  }

  const shape = (sources: Source[]) => sources.map((x) => [x.note, x.start]);

  it('plays a note at once on the context clock, in sampler spelling', async () => {
    const { engine, fake } = await playing();
    engine.playNote(parseNote('Bb3'));
    // The context's own time: Tone.now() would add its 0.1 s look-ahead to every tap.
    expect(fake.sources).toEqual([
      { note: 'A#3', start: 5, velocity: DEFAULT_VELOCITY, stop: Infinity },
    ]);
  });

  it('releases the note after the default length', async () => {
    const { engine, fake, advance } = await playing();
    engine.playNote(parseNote('E2'));
    advance(DEFAULT_DURATION * 1000 - 1);
    expect(fake.sources[0]!.stop).toBe(Infinity);
    advance(1);
    expect(fake.sources[0]!.stop).toBeCloseTo(5 + DEFAULT_DURATION);
  });

  it('passes velocity and duration through', async () => {
    const { engine, fake, advance } = await playing();
    engine.playNote(parseNote('E2'), { velocity: 0.3, duration: 2 });
    expect(fake.sources[0]!.velocity).toBe(0.3);
    advance(1999);
    expect(fake.sources[0]!.stop).toBe(Infinity);
    advance(1);
    expect(fake.sources[0]!.stop).toBeCloseTo(7);
  });

  it('keeps a re-struck note ringing for its full new length', async () => {
    const { engine, fake, advance } = await playing();
    engine.playNote(parseNote('E2'));
    advance(1000);
    engine.playNote(parseNote('E2'));
    // The first strike's release would fall here, and would cut the second one short.
    advance(DEFAULT_DURATION * 1000 - 1000);
    expect(fake.sources.map((x) => x.stop)).toEqual([Infinity, Infinity]);
    advance(1000);
    expect(fake.sources.every((x) => x.stop !== Infinity)).toBe(true);
  });

  it('re-unlocks the context on every play, so iOS can resume after an interruption', async () => {
    const { engine, unlock } = await readyEngine();
    engine.playNote(parseNote('E2'));
    engine.playNotes([parseNote('E2')], 'chord');
    expect(unlock).toHaveBeenCalledTimes(3);
  });

  it('starts loading on the first play and plays that note once ready', async () => {
    const { engine, fake } = setup();
    engine.playNote(parseNote('A2'));
    expect(engine.state).toBe('loading');
    await samplerCreated(fake);
    expect(fake.sources).toEqual([]);
    fake.loaded();
    await vi.waitUntil(() => engine.ready);
    expect(shape(fake.sources)).toEqual([['A2', 5]]);
  });

  it('plays only the latest request made while loading', async () => {
    const { engine, fake } = setup();
    engine.playNote(parseNote('A2'));
    engine.playNote(parseNote('D3'));
    await samplerCreated(fake);
    fake.loaded();
    await vi.waitUntil(() => engine.ready);
    expect(shape(fake.sources)).toEqual([['D3', 5]]);
  });

  it('drops a note asked for more than 300 ms before the sound is ready (F16.3)', async () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const { engine, fake } = setup();
    engine.playNote(parseNote('A2'));
    await samplerCreated(fake);
    now += 301;
    fake.loaded();
    await vi.waitUntil(() => engine.ready);
    expect(fake.sources).toEqual([]);
    vi.restoreAllMocks();
  });

  it('still plays a note asked for 300 ms or less before the sound is ready', async () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const { engine, fake } = setup();
    engine.playNote(parseNote('A2'));
    await samplerCreated(fake);
    now += 300;
    fake.loaded();
    await vi.waitUntil(() => engine.ready);
    expect(shape(fake.sources)).toEqual([['A2', 5]]);
    vi.restoreAllMocks();
  });

  it('drops a waiting request when loading fails', async () => {
    const { engine, fake } = setup();
    engine.playNote(parseNote('A2'));
    await samplerCreated(fake);
    fake.failed();
    await vi.waitUntil(() => engine.state === 'error');
    const retry = engine.init();
    await vi.waitUntil(() => fake.calls.sampler.length === 2);
    fake.loaded();
    await retry;
    expect(fake.sources).toEqual([]);
  });

  it('plays a chord all at once', async () => {
    const { engine, fake } = await playing();
    engine.playNotes(['E2', 'B2', 'E3'].map(parseNote), 'chord');
    expect(shape(fake.sources)).toEqual([
      ['E2', 5],
      ['B2', 5],
      ['E3', 5],
    ]);
  });

  it('spreads an arpeggio by the gap and releases each note after its own length', async () => {
    const { engine, fake, advance } = await playing();
    engine.playNotes(['E2', 'B2', 'E3'].map(parseNote), 'arp', 250);
    expect(shape(fake.sources)).toEqual([
      ['E2', 5],
      ['B2', 5.25],
      ['E3', 5.5],
    ]);
    advance(DEFAULT_DURATION * 1000 + 250);
    expect(fake.sources.map((x) => x.stop !== Infinity)).toEqual([true, true, false]);
    advance(250);
    expect(fake.sources[2]!.stop).toBeCloseTo(5.5 + DEFAULT_DURATION);
  });

  it('uses a default arpeggio gap', async () => {
    const { engine, fake } = await playing();
    engine.playNotes(['E2', 'B2'].map(parseNote), 'arp');
    const [first, second] = fake.sources.map((x) => x.start);
    expect(second! - first!).toBeGreaterThan(0.05);
    expect(second! - first!).toBeLessThan(0.5);
  });

  it('stops a sounding note right away', async () => {
    const { engine, fake, advance } = await playing();
    engine.playNote(parseNote('E2'));
    advance(200);
    engine.stopAll();
    expect(fake.sources[0]!.stop).toBeCloseTo(5.2);
  });

  it('stops an arpeggio, notes still to come included, and cancels their releases', async () => {
    const { engine, fake, advance } = await playing();
    engine.playNotes(['E2', 'B2', 'E3'].map(parseNote), 'arp', 250);
    advance(100);
    engine.stopAll();
    // B2 and E3 are stopped before they start, so they never sound.
    expect(fake.sources.map((x) => x.stop)).toEqual([5.1, 5.1, 5.1].map((t) => expect.closeTo(t)));
    fake.calls.triggerRelease.mockClear();
    advance(5000);
    expect(fake.calls.triggerRelease).not.toHaveBeenCalled();
  });

  it('stopping before it is ready cancels the waiting note', async () => {
    const { engine, fake } = setup();
    engine.playNote(parseNote('E2'));
    engine.stopAll();
    expect(fake.calls.releaseAll).not.toHaveBeenCalled();
    await samplerCreated(fake);
    fake.loaded();
    await vi.waitUntil(() => engine.ready);
    expect(fake.sources).toEqual([]);
  });
});

/** The kinds of node from the sampler to the reverb, following the sampler's one output. */
function path(fake: ReturnType<typeof fakeTone>): string[] {
  const sampler = fake.sampler();
  expect(sampler.outputs).toHaveLength(1);
  const kinds: string[] = [];
  let node = sampler.outputs[0];
  while (node !== fake.reverb()) {
    const effect = node as { kind: string; outputs: unknown[] };
    kinds.push(effect.kind);
    expect(effect.outputs).toHaveLength(1);
    node = effect.outputs[0];
  }
  return kinds;
}

const nodeOf = (fake: ReturnType<typeof fakeTone>, kind: string) =>
  fake.nodes.filter((n) => n.kind === kind);

describe('ToneSamplerEngine voices', () => {
  it('starts clean: the sampler goes straight to the reverb', async () => {
    const { engine, fake } = await readyEngine();
    expect(engine.voice).toBe('clean');
    expect(path(fake)).toEqual([]);
    expect(fake.nodes).toEqual([]);
  });

  it('crunch runs through low cut, drive, high cut and a level trim before the reverb', async () => {
    const { engine, fake } = await readyEngine();
    engine.setVoice('crunch');
    expect(engine.voice).toBe('crunch');
    expect(path(fake)).toEqual(['highpass', 'distortion', 'lowpass', 'volume']);
    const [lowCut] = nodeOf(fake, 'highpass');
    const [drive] = nodeOf(fake, 'distortion');
    const [highCut] = nodeOf(fake, 'lowpass');
    const [trim] = nodeOf(fake, 'volume');
    expect(lowCut!.options.frequency).toBe(DRIVE.crunch.lowCut);
    expect(drive!.options.distortion).toBe(DRIVE.crunch.drive);
    expect(highCut!.options.frequency).toBe(DRIVE.crunch.highCut);
    expect(trim!.options.volume).toBe(DRIVE.crunch.trimDb);
  });

  it('high gain has more drive than crunch and the same kind of chain', async () => {
    const { engine, fake } = await readyEngine();
    engine.setVoice('highGain');
    expect(path(fake)).toEqual(['highpass', 'distortion', 'lowpass', 'volume']);
    expect(nodeOf(fake, 'distortion')[0]!.options.distortion).toBe(DRIVE.highGain.drive);
    expect(DRIVE.highGain.drive).toBeGreaterThan(DRIVE.crunch.drive);
    // More drive is louder, so it is trimmed more.
    expect(DRIVE.highGain.trimDb).toBeLessThan(DRIVE.crunch.trimDb);
  });

  it('builds each chain once, however often the voice changes', async () => {
    const { engine, fake } = await readyEngine();
    for (const voice of ['crunch', 'clean', 'crunch', 'highGain', 'crunch', 'highGain'] as const) {
      engine.setVoice(voice);
    }
    expect(nodeOf(fake, 'distortion')).toHaveLength(2);
    expect(fake.nodes).toHaveLength(8);
    expect(fake.calls.sampler).toHaveLength(1);
  });

  it('connects the sampler to one chain at a time', async () => {
    const { engine, fake } = await readyEngine();
    engine.setVoice('crunch');
    engine.setVoice('clean');
    expect(fake.sampler().outputs).toEqual([fake.reverb()]);
    engine.setVoice('highGain');
    // path() checks the sampler has exactly one output.
    expect(path(fake)).toEqual(['highpass', 'distortion', 'lowpass', 'volume']);
    // The second chain built (high gain), not the crunch one.
    expect(fake.sampler().outputs).toEqual([nodeOf(fake, 'highpass')[1]]);
  });

  it('keeps a voice chosen before loading and uses it once the samples are in', async () => {
    const { engine, fake } = setup();
    engine.setVoice('highGain');
    expect(engine.state).toBe('idle');
    const done = engine.init();
    await samplerCreated(fake);
    fake.loaded();
    await done;
    expect(engine.voice).toBe('highGain');
    expect(path(fake)).toEqual(['highpass', 'distortion', 'lowpass', 'volume']);
  });
});

describe('ToneSamplerEngine voice changes', () => {
  it('setting the voice it already has leaves the routing alone, so ringing notes go on', async () => {
    const { engine, fake } = await readyEngine();
    engine.setVoice('highGain');
    const connects = fake.calls.connect.mock.calls.length;
    const disconnect = vi.spyOn(fake.sampler(), 'disconnect');
    engine.setVoice('highGain');
    expect(disconnect).not.toHaveBeenCalled();
    expect(fake.calls.connect).toHaveBeenCalledTimes(connects);
  });
});

describe('ToneSamplerEngine volume', () => {
  it('scales the velocity of every note', async () => {
    const { engine, fake } = await readyEngine();
    expect(engine.volume).toBe(1);
    engine.volume = 0.25;
    engine.playNote(parseNote('E2'), { velocity: 0.6 });
    expect(fake.sources.at(-1)!.velocity).toBeCloseTo(0.15);
    engine.playNotes(['A2', 'D3'].map(parseNote), 'chord');
    expect(fake.sources.slice(-2).map((s) => s.velocity)).toEqual([
      DEFAULT_VELOCITY * 0.25,
      DEFAULT_VELOCITY * 0.25,
    ]);
  });

  it('is silent at 0', async () => {
    const { engine, fake } = await readyEngine();
    engine.volume = 0;
    engine.playNote(parseNote('E2'));
    expect(fake.sources.at(-1)!.velocity).toBe(0);
  });
});

describe('ToneSamplerEngine volume on the driven voices', () => {
  const trimOf = (fake: ReturnType<typeof fakeTone>, i: number) =>
    nodeOf(fake, 'volume')[i] as unknown as { volume: { value: number } };

  // Turning the velocity down before the drive barely changes how loud a distorted note is, so
  // the volume goes after it, on the level trim, like an amp's master volume.
  it.each(['crunch', 'highGain'] as const)(
    '%s keeps full velocity and turns the trim down instead',
    async (voice) => {
      const { engine, fake } = await readyEngine();
      engine.setVoice(voice);
      engine.volume = 0.5;
      engine.playNote(parseNote('E2'));
      expect(fake.sources.at(-1)!.velocity).toBe(DEFAULT_VELOCITY);
      expect(trimOf(fake, 0).volume.value).toBeCloseTo(DRIVE[voice].trimDb - 6.02, 2);
    },
  );

  it('builds a chain at the volume already set', async () => {
    const { engine, fake } = await readyEngine();
    engine.volume = 0.25;
    engine.setVoice('highGain');
    expect(trimOf(fake, 0).volume.value).toBeCloseTo(DRIVE.highGain.trimDb - 12.04, 2);
  });

  it('updates every chain built so far, and back up to the plain trim at full volume', async () => {
    const { engine, fake } = await readyEngine();
    engine.setVoice('crunch');
    engine.setVoice('highGain');
    engine.volume = 0.5;
    expect(trimOf(fake, 0).volume.value).toBeCloseTo(DRIVE.crunch.trimDb - 6.02, 2);
    expect(trimOf(fake, 1).volume.value).toBeCloseTo(DRIVE.highGain.trimDb - 6.02, 2);
    engine.volume = 1;
    expect(trimOf(fake, 0).volume.value).toBe(DRIVE.crunch.trimDb);
    expect(trimOf(fake, 1).volume.value).toBe(DRIVE.highGain.trimDb);
  });

  it('mutes at 0', async () => {
    const { engine, fake } = await readyEngine();
    engine.setVoice('highGain');
    engine.volume = 0;
    expect(trimOf(fake, 0).volume.value).toBe(-Infinity);
  });

  it('clean still scales the velocity, and has no trim to set', async () => {
    const { engine, fake } = await readyEngine();
    engine.volume = 0.5;
    engine.playNote(parseNote('E2'));
    expect(fake.sources.at(-1)!.velocity).toBe(DEFAULT_VELOCITY * 0.5);
    expect(nodeOf(fake, 'volume')).toEqual([]);
  });
});
