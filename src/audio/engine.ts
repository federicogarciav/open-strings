import type { Note } from '../theory';

export type PlayOptions = {
  /** 0 to 1. */
  velocity?: number;
  /** Seconds before the note is released. */
  duration?: number;
};

/** Docs/PLAN.md section 6. Tests mock this interface, never Tone. */
export interface AudioEngine {
  /** Call from a user gesture: it unlocks the AudioContext (iOS needs that) and loads the sound. */
  init(): Promise<void>;
  playNote(n: Note, opts?: PlayOptions): void;
  playNotes(ns: Note[], mode: 'chord' | 'arp', gapMs?: number): void;
  stopAll(): void;
  readonly ready: boolean;
}

export type EngineState = 'idle' | 'loading' | 'ready' | 'error';

/** One note to sound, `offset` seconds from now. */
export type Strike = { note: Note; offset: number; duration: number; velocity: number };

export const DEFAULT_VELOCITY = 0.8;
export const DEFAULT_DURATION = 1.5;
export const DEFAULT_GAP_MS = 150;
/** A note still waiting this long after it was asked for is late enough to sound wrong: drop it. */
export const STALE_MS = 300;

/**
 * Shared behaviour of the real engines: load on first use, unlock the context on every gesture,
 * hold the latest note asked for while loading and play it once ready.
 */
export abstract class LazyEngine implements AudioEngine {
  private current: EngineState = 'idle';
  private loading: Promise<void> | null = null;
  private waiting: Strike[] | null = null;
  private waitingSince = 0;
  private readonly listeners = new Set<() => void>();
  private level = 1;

  protected constructor(private readonly unlock: () => AudioContext) {}

  /** 0 to 1, the Volume setting: a gain on every note from the next one on. */
  get volume(): number {
    return this.level;
  }

  set volume(value: number) {
    this.level = Math.min(1, Math.max(0, value));
    this.volumeChanged();
  }

  /** Called after every volume change, for an engine that applies it somewhere other than velocity. */
  protected volumeChanged(): void {}

  /**
   * The velocity to strike with at the current volume. Velocity is a linear gain in Tone, so the
   * volume multiplies it; an engine that maps velocity to gain differently overrides this.
   */
  protected atVolume(velocity: number): number {
    return velocity * this.level;
  }

  get state(): EngineState {
    return this.current;
  }

  get ready(): boolean {
    return this.current === 'ready';
  }

  /** Calls `listener` whenever the state changes. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  init(): Promise<void> {
    if (this.loading) return this.loading;
    let context: AudioContext;
    try {
      // Synchronous, so it still runs inside the tap that called us.
      context = this.unlock();
    } catch {
      this.setState('error');
      return Promise.resolve();
    }
    this.setState('loading');
    this.loading = this.load(context).then(
      () => {
        this.setState('ready');
        const strikes = this.waiting;
        this.waiting = null;
        if (strikes && performance.now() - this.waitingSince <= STALE_MS) this.strike(strikes);
      },
      () => {
        this.loading = null;
        this.waiting = null;
        this.setState('error');
      },
    );
    return this.loading;
  }

  playNote(n: Note, opts: PlayOptions = {}): void {
    this.play([
      {
        note: n,
        offset: 0,
        duration: opts.duration ?? DEFAULT_DURATION,
        velocity: this.atVolume(opts.velocity ?? DEFAULT_VELOCITY),
      },
    ]);
  }

  playNotes(ns: Note[], mode: 'chord' | 'arp', gapMs = DEFAULT_GAP_MS): void {
    const gap = mode === 'arp' ? gapMs / 1000 : 0;
    this.play(
      ns.map((note, i) => ({
        note,
        offset: i * gap,
        duration: DEFAULT_DURATION,
        velocity: this.atVolume(DEFAULT_VELOCITY),
      })),
    );
  }

  stopAll(): void {
    this.waiting = null;
    if (this.ready) this.release();
  }

  private play(strikes: Strike[]): void {
    if (this.ready) {
      // iOS can suspend the context (a call, the lock screen); every tap may resume it.
      this.unlock();
      this.strike(strikes);
      return;
    }
    this.waiting = strikes;
    this.waitingSince = performance.now();
    void this.init();
  }

  private setState(next: EngineState): void {
    this.current = next;
    this.listeners.forEach((listener) => listener());
  }

  /** Loads the instrument on the unlocked context. Rejects if it can't. */
  protected abstract load(context: AudioContext): Promise<void>;
  protected abstract strike(strikes: Strike[]): void;
  protected abstract release(): void;
}
