import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameAudio } from './GameAudio';
import { DEFAULT_AUDIO, normalizeAudio } from './preferences';
import type { StationSoundFrame } from './stationSound';

class FakeParam {
  value = 0;
  cancelScheduledValues() {}
  setValueAtTime(value: number) { this.value = value; }
  setTargetAtTime(value: number) { this.value = value; }
}

class FakeGain {
  gain = new FakeParam();
  connect() {}
  disconnect() {}
}

class FakeVoice {
  buffer: { clip: number } | null = null;
  loop = false;
  started = false;
  stopped = false;
  onended: (() => void) | null = null;
  connect() {}
  disconnect() {}
  start() { this.started = true; }
  stop() { this.stopped = true; this.onended?.(); }
}

class FakeContext {
  state: AudioContextState = 'suspended';
  currentTime = 0;
  destination = {};
  sources: FakeVoice[] = [];
  resume = vi.fn(async () => { this.state = 'running'; });
  suspend = vi.fn(async () => { this.state = 'suspended'; });
  close = vi.fn(async () => { this.state = 'closed'; });
  createGain() { return new FakeGain(); }
  createBufferSource() { const source = new FakeVoice(); this.sources.push(source); return source; }
  async decodeAudioData(bytes: ArrayBuffer) { return { clip: new Uint8Array(bytes)[0] }; }
}

const frame = (value: Partial<StationSoundFrame> = {}): StationSoundFrame =>
  ({ traffic: 2, pumps: 0, unloading: false, cues: [], ...value });
const clipIds = { music: 1, road: 2, pump: 3, unload: 4, vehicle: 5, nozzle: 6, finish: 7, tanker: 8, register: 9 };
const build = (missing?: keyof typeof clipIds) => {
  const ctx = new FakeContext();
  const configure = vi.fn(() => ctx as unknown as AudioContext);
  const bytes = vi.fn(async (clip: keyof typeof clipIds) => {
    if (clip === missing) throw new Error('not found');
    return Uint8Array.of(clipIds[clip]).buffer;
  });
  const engine = new GameAudio(configure, bytes);
  return { ctx, bytes, configure, engine, voices: (name: keyof typeof clipIds) => ctx.sources.filter(s => s.buffer?.clip === clipIds[name]) };
};

afterEach(() => vi.useRealTimers());

describe('Web Audio activation', () => {
  it('creates no context and loads nothing until an allowed interaction', async () => {
    vi.useFakeTimers();
    const { ctx, voices, configure, engine, bytes } = build();
    engine.setMode({ station: true });
    engine.updateWorld(frame({ pumps: 1 }));
    await vi.runAllTimersAsync();
    expect(configure).not.toHaveBeenCalled();
    expect(bytes).not.toHaveBeenCalled();
    engine.unlock();
    await vi.runAllTimersAsync();
    expect(configure).toHaveBeenCalledTimes(1);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(voices('music')).toHaveLength(1);
    expect(voices('road')).toHaveLength(1);
    expect(voices('pump')).toHaveLength(1);
    expect(voices('pump')[0].loop).toBe(true);
    engine.dispose();
  });

  it('stops tails in background, resumes without duplicate loops, and caps event bursts', async () => {
    vi.useFakeTimers();
    const { ctx, voices, engine } = build();
    engine.setMode({ station: true });
    engine.unlock();
    await vi.runAllTimersAsync();
    const burst = frame({ cues: [{ effect: 'vehicle' }, { effect: 'nozzle' }] });
    for (let i = 0; i < 10; i++) engine.updateWorld(burst);
    expect(voices('vehicle')).toHaveLength(1);
    expect(voices('nozzle')).toHaveLength(0);
    ctx.currentTime += 1;
    engine.updateWorld(burst);
    expect(voices('nozzle')).toHaveLength(1);
    ctx.currentTime += 1;
    engine.updateWorld(frame({ cues: [{ effect: 'tanker' }] }));
    expect(voices('tanker')).toHaveLength(0); // Two still active.
    engine.setMode({ visible: false });
    expect(ctx.state).toBe('suspended');
    expect(voices('vehicle')[0].stopped).toBe(true);
    engine.updateWorld(burst);
    engine.setMode({ visible: true });
    await vi.runAllTimersAsync();
    expect(ctx.state).toBe('running');
    expect(voices('music')).toHaveLength(1);
    expect(voices('road')).toHaveLength(1);
    expect(voices('vehicle')).toHaveLength(1);
    engine.setMode({ music: false, station: false });
    expect(ctx.state).toBe('suspended');
    engine.dispose();
  });

  it('handles missing files and rejected unlock without throwing or spinning', async () => {
    vi.useFakeTimers();
    const { ctx, voices, engine, bytes } = build('road');
    ctx.resume.mockRejectedValueOnce(new Error('user gesture required'));
    engine.setMode({ station: true });
    engine.unlock();
    await vi.runAllTimersAsync();
    expect(voices('music')).toHaveLength(0);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    engine.unlock();
    await vi.runAllTimersAsync();
    expect(voices('music')).toHaveLength(1);
    expect(voices('road')).toHaveLength(0);
    for (let i = 0; i < 10; i++) engine.updateWorld(frame());
    expect(bytes.mock.calls.filter(([clip]) => clip === 'road')).toHaveLength(1);
    engine.dispose();
  });

  it('keeps preferences independent, with no fetch while muted', async () => {
    vi.useFakeTimers();
    const { ctx, bytes, voices, engine } = build();
    engine.setPreferences({ music: 0, effects: 61, muted: true });
    engine.setMode({ station: true });
    engine.unlock();
    await vi.runAllTimersAsync();
    expect(bytes).not.toHaveBeenCalled();
    engine.setPreferences({ music: 0, effects: 61, muted: false });
    engine.unlock();
    await vi.runAllTimersAsync();
    expect(voices('music')).toHaveLength(0);
    expect(voices('road')).toHaveLength(1);
    expect(ctx.state).toBe('running');
    engine.dispose();
  });

  it('sanitizes corrupt settings without losing explicit mute or zero', () => {
    expect(normalizeAudio({ music: 0, effects: -10, muted: true })).toEqual({ music: 0, effects: 0, muted: true });
    expect(normalizeAudio({ music: NaN, effects: Infinity })).toEqual(DEFAULT_AUDIO);
  });
});
