import { DEFAULT_AUDIO, normalizeAudio, type AudioPreferences } from './preferences';
import type { Effect, Loop, StationSoundCue, StationSoundFrame } from './stationSound';

type Clip = Loop | Effect;
type Source = { source: AudioBufferSourceNode; gain: GainNode; pan?: StereoPannerNode };
type BufferLoader = (clip: Clip) => Promise<ArrayBuffer>;
type AudioFactory = () => AudioContext | undefined;
const FX_FILES: readonly Effect[] = ['vehicle', 'nozzle', 'finish', 'tanker', 'register'];

const EFFECTS: Record<Effect, { gain: number; interval: number }> = {
  vehicle: { gain: 0.36, interval: 3.0 },
  nozzle: { gain: 0.62, interval: 0.65 },
  finish: { gain: 0.52, interval: 0.85 },
  tanker: { gain: 0.55, interval: 2 },
  register: { gain: 0.42, interval: 1.15 },
};

async function loadClip(clip: Clip, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(`${import.meta.env.BASE_URL}audio/${clip}.ogg`, { signal });
  if (!response.ok) throw new Error('Audio clip unavailable');
  return response.arrayBuffer();
}

/** One context, four aggregate loops, at most two one-shot sources. */
export class GameAudio {
  private prefs: AudioPreferences = { ...DEFAULT_AUDIO };
  private context: AudioContext | undefined;
  private musicBus: GainNode | undefined;
  private effectsBus: GainNode | undefined;
  private transition: Promise<void> | undefined;
  private buffers = new Map<Clip, AudioBuffer | null>();
  private queued = new Set<Clip>();
  private decoding = false;
  private preloading: ReturnType<typeof setTimeout> | undefined;
  private abort = new AbortController();
  private loops = new Map<Loop, Source>();
  private transients = new Set<Source>();
  private lastEffect = new Map<Effect, number>();
  private lastStart = -Infinity;
  private previousLoopLevel = new Map<Loop, number>();
  private visible = true;
  private musicActive = true;
  private stationActive = false;
  private world: StationSoundFrame = { traffic: 0, pumps: 0, unloading: false, cues: [] };
  private disposed = false;

  constructor(
    private readonly configure: AudioFactory = () => typeof AudioContext === 'undefined' ? undefined : new AudioContext({ latencyHint: 'playback' }),
    private readonly bytes: BufferLoader = clip => loadClip(clip, this.abort.signal),
  ) {}

  unlock(): void {
    if (this.disposed || !this.wantsPlayback()) return;
    if (!this.context) {
      try {
        this.context = this.configure();
        if (!this.context) return;
        this.musicBus = this.context.createGain();
        this.effectsBus = this.context.createGain();
        this.musicBus.gain.value = this.effectsBus.gain.value = 0;
        this.musicBus.connect(this.context.destination);
        this.effectsBus.connect(this.context.destination);
      } catch {
        if (this.context) void this.context.close().catch(() => undefined);
        this.context = undefined;
        return;
      }
    }
    this.reconcile();
  }

  setPreferences(value: AudioPreferences): void {
    this.prefs = normalizeAudio(value);
    this.reconcile();
  }

  setMode({ visible, music, station }: { visible?: boolean; music?: boolean; station?: boolean }): void {
    if (visible !== undefined) this.visible = visible;
    if (music !== undefined) this.musicActive = music;
    if (station !== undefined) this.stationActive = station;
    this.reconcile();
  }

  isStationAudible(): boolean {
    return this.context?.state === 'running' && this.visible && this.stationActive && !this.prefs.muted && this.prefs.effects > 0;
  }

  updateWorld(frame: StationSoundFrame): void {
    this.world = frame;
    if (!this.isStationAudible()) return;
    this.updateLoops();
    for (const cue of frame.cues) {
      if (this.play(cue)) break; // Drop, rather than queue, repeated sounds at high game speed.
    }
  }

  resetWorld(): void {
    this.world = { traffic: 0, pumps: 0, unloading: false, cues: [] };
    this.stopEffects();
    this.updateLoops();
  }

  private wantsPlayback(): boolean {
    return !this.prefs.muted && this.visible && (
      (this.musicActive && this.prefs.music > 0) || (this.stationActive && this.prefs.effects > 0)
    );
  }

  private reconcile(): void {
    const ctx = this.context;
    if (!ctx || !this.musicBus || !this.effectsBus || this.disposed) return;
    const shouldPlay = this.wantsPlayback();
    const audibleMusic = shouldPlay && this.musicActive && this.prefs.music > 0;
    const audibleStation = shouldPlay && this.stationActive && this.prefs.effects > 0;
    this.setLevel(this.musicBus.gain, audibleMusic ? 0.66 * this.prefs.music / 100 : 0, !shouldPlay);
    this.setLevel(this.effectsBus.gain, audibleStation ? 0.74 * this.prefs.effects / 100 : 0, !shouldPlay);
    if (!audibleStation) this.stopEffects();
    if (ctx.state === 'running' && shouldPlay) {
      if (audibleMusic) this.enqueue('music');
      if (audibleStation) {
        this.enqueue('road');
        for (const effect of FX_FILES) this.enqueue(effect);
      }
      this.updateLoops();
      this.scheduleDecode();
    }
    if (this.transition || ctx.state === 'closed') return;
    const needsTransition = shouldPlay ? ctx.state !== 'running' : ctx.state === 'running';
    if (!needsTransition) return;
    try {
      const transition = shouldPlay ? ctx.resume() : ctx.suspend();
      this.transition = transition;
      void transition.then(() => {
        this.transition = undefined;
        if (this.disposed) return;
        if (ctx.state === 'running' || this.wantsPlayback() !== shouldPlay) this.reconcile();
      }, () => {
        this.transition = undefined; // Try again on the next real gesture, not a spin loop.
        if (this.wantsPlayback() !== shouldPlay) this.reconcile();
      });
    } catch { /* Browsers without audio permissions can still run the game. */ }
  }

  private enqueue(clip: Clip): void {
    if (this.queued.has(clip) || this.buffers.has(clip) || this.disposed) return;
    this.queued.add(clip);
    this.scheduleDecode();
  }

  private scheduleDecode(): void {
    if (this.decoding || this.preloading !== undefined || !this.queued.size || this.disposed) return;
    // Load one sample at a time outside the simulation/Pixi update callback.
    this.preloading = setTimeout(() => {
      this.preloading = undefined;
      void this.decodeNext();
    }, 0);
  }

  private async decodeNext(): Promise<void> {
    const ctx = this.context;
    if (!ctx || !this.wantsPlayback() || this.disposed) return;
    const clip = this.queued.values().next().value;
    if (!clip) return;
    this.decoding = true;
    try {
      const bytes = await this.bytes(clip);
      if (!this.disposed) {
        const buffer = await ctx.decodeAudioData(bytes);
        if (!this.disposed) this.buffers.set(clip, buffer);
      }
    } catch {
      if (!this.disposed) this.buffers.set(clip, null); // No repeated network requests/errors.
    } finally {
      this.queued.delete(clip);
      this.decoding = false;
      if (!this.disposed && this.wantsPlayback()) {
        this.updateLoops();
        this.scheduleDecode();
      }
    }
  }

  private updateLoops(): void {
    if (this.context?.state !== 'running' || !this.visible || this.prefs.muted || this.disposed) return;
    this.setLoop('music', this.musicActive && this.prefs.music > 0 ? 1 : 0);
    const active = this.stationActive && this.prefs.effects > 0;
    // A single collective pump/weather bed instead of a source per rendered object.
    this.setLoop('road', active ? Math.min(0.63, 0.30 + this.world.traffic * 0.033) : 0);
    this.setLoop('pump', active && this.world.pumps ? Math.min(0.60, 0.25 + 0.058 * this.world.pumps) : 0);
    this.setLoop('unload', active && this.world.unloading ? 0.48 : 0);
  }

  private setLoop(clip: Loop, level: number): void {
    const existing = this.loops.get(clip);
    if (existing) {
      if (this.previousLoopLevel.get(clip) !== level) this.setLevel(existing.gain.gain, level);
      this.previousLoopLevel.set(clip, level);
      return;
    }
    if (level <= 0) return;
    this.enqueue(clip);
    const buffer = this.buffers.get(clip);
    if (!buffer) return;
    const source = this.startSource(buffer, clip === 'music' ? this.musicBus : this.effectsBus, true, level);
    if (source) {
      this.loops.set(clip, source);
      this.previousLoopLevel.set(clip, level);
    }
  }

  private play({ effect, pan }: StationSoundCue): boolean {
    const buffer = this.buffers.get(effect);
    const ctx = this.context;
    if (!buffer || !ctx || this.transients.size >= 2 || ctx.currentTime - this.lastStart < 0.16) return false;
    const { gain, interval } = EFFECTS[effect];
    if (ctx.currentTime - (this.lastEffect.get(effect) ?? -Infinity) < interval) return false;
    const source = this.startSource(buffer, this.effectsBus, false, gain, pan);
    if (!source) return false;
    this.transients.add(source);
    this.lastEffect.set(effect, ctx.currentTime);
    this.lastStart = ctx.currentTime;
    source.source.onended = () => {
      this.transients.delete(source);
      this.disconnect(source);
    };
    return true;
  }

  private startSource(buffer: AudioBuffer, output: GainNode | undefined, loop: boolean, level: number, position?: number): Source | undefined {
    const ctx = this.context;
    if (!ctx || !output) return;
    let voice: Source | undefined;
    try {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      voice = { source, gain };
      source.buffer = buffer;
      source.loop = loop;
      gain.gain.value = loop ? 0 : level;
      source.connect(gain);
      if (position && typeof ctx.createStereoPanner === 'function') {
        voice.pan = ctx.createStereoPanner();
        voice.pan.pan.value = position;
        gain.connect(voice.pan);
        voice.pan.connect(output);
      } else gain.connect(output);
      source.start();
      if (loop) this.setLevel(gain.gain, level);
      return voice;
    } catch {
      if (voice) this.disconnect(voice);
    }
  }

  private setLevel(parameter: AudioParam, level: number, instant = false): void {
    const now = this.context?.currentTime ?? 0;
    try {
      parameter.cancelScheduledValues(now);
      if (instant) parameter.setValueAtTime(level, now);
      else parameter.setTargetAtTime(level, now, 0.075);
    } catch { /* A closed or interrupted audio graph should not stop gameplay. */ }
  }

  private stopEffects(): void {
    for (const voice of this.transients) {
      voice.source.onended = null;
      try { voice.source.stop(); } catch { /* Already ended. */ }
      this.disconnect(voice);
    }
    this.transients.clear();
  }

  private disconnect(voice: Source): void {
    try { voice.source.disconnect(); voice.gain.disconnect(); voice.pan?.disconnect(); } catch { /* Already disposed. */ }
  }

  dispose(): void {
    this.disposed = true;
    this.abort.abort();
    if (this.preloading !== undefined) clearTimeout(this.preloading);
    this.stopEffects();
    for (const voice of this.loops.values()) {
      try { voice.source.stop(); } catch { /* Already stopped. */ }
      this.disconnect(voice);
    }
    this.loops.clear();
    this.buffers.clear();
    this.queued.clear();
    if (this.context) void this.context.close().catch(() => undefined);
  }
}
