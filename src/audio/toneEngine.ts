import { sharedAudioContext } from './context';
import { LazyEngine, type Strike } from './engine';
import { sampleBaseUrl, sampleUrls, toneNoteName } from './samples';

/** The parts of a Tone.Sampler the engine uses. */
type SamplerLike = {
  triggerAttack(note: string, time: number, velocity: number): unknown;
  triggerRelease(note: string, time: number): unknown;
  releaseAll(time: number): unknown;
  connect(node: unknown): unknown;
  disconnect(): unknown;
};

type NodeLike = { connect(node: unknown): unknown };
type VolumeLike = NodeLike & { volume: { value: number } };
type ReverbLike = { toDestination(): unknown; ready: Promise<void> };

/** The parts of Tone the engine uses, so tests can hand in a fake. */
export type ToneLike = {
  setContext(context: AudioContext, disposeOld?: boolean): void;
  getContext(): { rawContext: unknown };
  Sampler: new (options: {
    urls: Record<string, string>;
    baseUrl: string;
    release: number;
    onload: () => void;
    onerror: (error: Error) => void;
  }) => SamplerLike;
  Reverb: new (options: { decay: number; wet: number }) => ReverbLike;
  Distortion: new (options: { distortion: number; oversample: '4x' }) => NodeLike;
  Filter: new (options: {
    type: 'highpass' | 'lowpass';
    frequency: number;
    rolloff: -12 | -24;
  }) => NodeLike;
  Volume: new (options: { volume: number }) => VolumeLike;
};

/** The sounds the sampler can make (docs/PLAN.md F4.4): clean, or the clean samples driven. */
export type GuitarVoice = 'clean' | 'crunch' | 'highGain';

type Drive = {
  /** Hz cut below, before the drive: keeps the low end tight once distorted. */
  lowCut: number;
  /** Tone.Distortion amount, 0 to 1. */
  drive: number;
  /** Hz cut above, after the drive, like a guitar speaker: takes the fizz off. */
  highCut: number;
  /** dB, so a distorted note peaks about as loud as a clean one. */
  trimDb: number;
};

export const DRIVE: Record<Exclude<GuitarVoice, 'clean'>, Drive> = {
  crunch: { lowCut: 80, drive: 0.4, highCut: 5000, trimDb: 4 },
  highGain: { lowCut: 120, drive: 0.9, highCut: 4000, trimDb: 2 },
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
  private tone: ToneLike | null = null;
  private reverb: ReverbLike | null = null;
  private currentVoice: GuitarVoice = 'clean';
  /** The first node of each voice's chain, built when first used. */
  private readonly chains = new Map<GuitarVoice, unknown>();
  /** The level trim at the end of each driven voice's chain, which also carries the volume. */
  private readonly trims = new Map<Exclude<GuitarVoice, 'clean'>, VolumeLike>();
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
    // Close the context Tone opened on import, so the app keeps its one AudioContext. On a retry
    // Tone already wraps the app's context, and closing "the old one" would silence the app.
    Tone.setContext(context, Tone.getContext().rawContext !== context);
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
    await reverb.ready;
    this.context = context;
    this.tone = Tone;
    this.reverb = reverb;
    this.sampler = sampler!;
    this.route();
  }

  get voice(): GuitarVoice {
    return this.currentVoice;
  }

  /** Changes the sound from the next note on. The samples stay loaded; only the effects change. */
  setVoice(voice: GuitarVoice): void {
    // Rerouting cuts off ringing notes, so only do it for a real change.
    if (voice === this.currentVoice) return;
    this.currentVoice = voice;
    if (this.sampler) this.route();
  }

  private route(): void {
    const sampler = this.sampler!;
    sampler.disconnect();
    sampler.connect(this.chainFor(this.currentVoice));
  }

  private chainFor(voice: GuitarVoice): unknown {
    if (voice === 'clean') return this.reverb;
    let input = this.chains.get(voice);
    if (!input) {
      const Tone = this.tone!;
      const { lowCut, drive, highCut } = DRIVE[voice];
      const trim = new Tone.Volume({ volume: this.trimDb(voice) });
      this.trims.set(voice, trim);
      const nodes: NodeLike[] = [
        new Tone.Filter({ type: 'highpass', frequency: lowCut, rolloff: -12 }),
        new Tone.Distortion({ distortion: drive, oversample: '4x' }),
        new Tone.Filter({ type: 'lowpass', frequency: highCut, rolloff: -24 }),
        trim,
      ];
      nodes.forEach((node, i) => node.connect(nodes[i + 1] ?? this.reverb));
      input = nodes[0];
      this.chains.set(voice, input);
    }
    return input;
  }

  /**
   * A distorted note is about as loud however hard it hits the drive, so on a driven voice the
   * volume is a gain after the drive, on the trim, like an amp's master volume. Clean scales the
   * velocity as usual.
   */
  protected override atVolume(velocity: number): number {
    return this.currentVoice === 'clean' ? super.atVolume(velocity) : velocity;
  }

  protected override volumeChanged(): void {
    this.trims.forEach((trim, voice) => (trim.volume.value = this.trimDb(voice)));
  }

  /** The voice's level trim with the volume on top, in dB (-Infinity at 0). */
  private trimDb(voice: Exclude<GuitarVoice, 'clean'>): number {
    return this.volume === 1
      ? DRIVE[voice].trimDb
      : DRIVE[voice].trimDb + 20 * Math.log10(this.volume);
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
