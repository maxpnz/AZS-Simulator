import type { AudioPreferences } from '../audio/preferences';
import './audioSettings.css';

interface Props {
  preferences: AudioPreferences;
  onChange: (value: AudioPreferences) => void;
}

export function AudioSettings({ preferences, onChange }: Props) {
  const setVolume = (key: 'music' | 'effects', value: string) => onChange({ ...preferences, [key]: Number(value) });
  return (
    <div className="settings-card audio-settings">
      <h3>Звук</h3>
      <label className="audio-setting">
        <span>Музыка</span><output aria-hidden="true">{preferences.music}%</output>
        <input aria-label="Музыка" type="range" min={0} max={100} value={preferences.music}
          onChange={event => setVolume('music', event.target.value)} />
      </label>
      <label className="audio-setting">
        <span>Звуки игры</span><output aria-hidden="true">{preferences.effects}%</output>
        <input aria-label="Звуки игры" type="range" min={0} max={100} value={preferences.effects}
          onChange={event => setVolume('effects', event.target.value)} />
      </label>
      <button type="button" className="panel-action" onClick={() => onChange({ ...preferences, muted: !preferences.muted })}>
        {preferences.muted ? 'Включить звук' : 'Выключить звук'}
      </button>
    </div>
  );
}
