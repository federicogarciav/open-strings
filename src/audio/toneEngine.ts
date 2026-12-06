import { sharedAudioContext } from './context';
import { LazyEngine, type Strike } from './engine';
import { sampleBaseUrl, sampleUrls, toneNoteName } from './samples';

/** The parts of a Tone.Sampler the engine uses. */
type SamplerLike = {
  triggerAttack(note: string, time: number, velocity: number): unknown;
  triggerRelease(note: string, time: number): unknown;
  releaseAll(time: number): unknown;
  connect(node: unknown): unknown;
};

/** The parts of Tone the engine uses, so tests can hand in a fake. */
export type ToneLike = {
  setContext(context: AudioContext): void;
  Sampler: new (options: {
    urls: Record<string, string>;
    baseUrl: string;
    release: number;
    onload: () => void;
    onerror: (error: Error) => void;
  }) => SamplerLike;
  Reverb: new (options: { decay: number; wet: number }) => {
    toDestination(): unknown;
    ready: Promise<void>;
  };
};

/** Seconds the note takes to fade once released. Short, so fast taps don't smear together. */
export const RELEASE_SECONDS = 0.6;
/** A small room: enough to hide the edges of pitch-shifted samples, not enough to blur notes. */
export const REVERB = { decay: 1.4, wet: 0.15 };

export type ToneEngineDeps = {
  /** Tone is about 100 KB, so it loads on the first sound, not with the app. */
  loadTone?: () => Promise<ToneLike>;
  unlock?: () => AudioContext;
  baseUrl?: string;
};

/** The real engine: the clean electric samples through Tone.Sampler (docs/PLAN.md section 6). */
export class ToneSamplerEngine extends LazyEngine {
  private readonly loadTone: () => Promise<ToneLike>;
  private readonly baseUrl: string;
  private context: AudioContext | null = null;
  private sampler: SamplerLike | null = null;
  /** Pending release per note name, so Stop can cancel them and a re-strike can push one back. */
  private readonly releases = new Map<string, ReturnType<typeof setTimeout>>();

  constructor({
    loadTone = () => import('tone'),
    unlock = sharedAudioContext.unlock,
    baseUrl = sampleBaseUrl(),
  }: ToneEngineDeps = {}) {
    super(unlock);
    this.loadTone = loadTone;
    this.baseUrl = baseUrl;
  }

  protected async load(context: AudioContext): Promise<void> {
    const Tone = await this.loadTone();
    Tone.setContext(context);
    const reverb = new Tone.Reverb(REVERB);
    reverb.toDestination();
    let sampler: SamplerLike | undefined;
    await new Promise<void>((resolve, reject) => {
      sampler = new Tone.Sampler({
        urls: sampleUrls(),
        baseUrl: this.baseUrl,
        release: RELEASE_SECONDS,
        onload: resolve,
        onerror: reject,
      });
    });
    sampler!.connect(reverb);
    await reverb.ready;
    this.context = context;
    this.sampler = sampler!;
  }

  // Attacks go on the context's own clock: Tone.now() adds a 0.1 s look-ahead to every tap.
  // Releases are timers, not Tone's triggerAttackRelease: that hands the notes over to their
  // scheduled stop at once, so releaseAll could no longer reach them and Stop did nothing.
  protected strike(strikes: Strike[]): void {
    const sampler = this.sampler!;
    const now = this.context!.currentTime;
    for (const { note, offset, duration, velocity } of strikes) {
      const name = toneNoteName(note);
      sampler.triggerAttack(name, now + offset, velocity);
      // A note struck again rings until its newest release; an older one would cut it short.
      clearTimeout(this.releases.get(name));
      this.releases.set(
        name,
        setTimeout(
          () => {
            this.releases.delete(name);
            sampler.triggerRelease(name, this.context!.currentTime);
          },
          (offset + duration) * 1000,
        ),
      );
    }
  }

  /** Stops what is sounding and what is scheduled to start, so nothing sounds after Stop. */
  protected release(): void {
    this.releases.forEach((timer) => clearTimeout(timer));
    this.releases.clear();
    this.sampler!.releaseAll(this.context!.currentTime);
  }
}
