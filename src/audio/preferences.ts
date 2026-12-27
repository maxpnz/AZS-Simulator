export interface AudioPreferences {
  music: number;
  effects: number;
  muted: boolean;
}

const STORAGE_KEY = 'azs-simulator-audio-v1';
export const DEFAULT_AUDIO: Readonly<AudioPreferences> = { music: 24, effects: 68, muted: false };

export function normalizeAudio(value: Partial<AudioPreferences> | null | undefined): AudioPreferences {
  const volume = (v: unknown, fallback: number) => typeof v === 'number' && Number.isFinite(v)
    ? Math.max(0, Math.min(100, Math.round(v))) : fallback;
  return {
    music: volume(value?.music, DEFAULT_AUDIO.music),
    effects: volume(value?.effects, DEFAULT_AUDIO.effects),
    muted: typeof value?.muted === 'boolean' ? value.muted : DEFAULT_AUDIO.muted,
  };
}

export function readAudio(): AudioPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return normalizeAudio(raw === null ? null : JSON.parse(raw));
  } catch {
    return { ...DEFAULT_AUDIO };
  }
}

export function writeAudio(prefs: AudioPreferences): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeAudio(prefs))); }
  catch { /* The game and the in-session controls still work. */ }
}
