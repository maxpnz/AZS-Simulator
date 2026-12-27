import { Capacitor } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import type { GameEngine } from '../game/simulation/GameEngine';
import { GameAudio } from './GameAudio';
import { normalizeAudio, readAudio, writeAudio, type AudioPreferences } from './preferences';
import { StationSoundTracker } from './stationSound';

export function useStationAudio(engine: GameEngine, paused: boolean, station: boolean) {
  const [preferences, setPreferences] = useState(readAudio);
  const audio = useRef<GameAudio | undefined>(undefined);
  const tracker = useRef<StationSoundTracker | undefined>(undefined);

  useEffect(() => {
    const mixer = new GameAudio();
    const events = new StationSoundTracker();
    audio.current = mixer;
    tracker.current = events;
    const native = Capacitor.isNativePlatform();
    const syncVisibility = () => mixer.setMode({ visible: !document.hidden && (!native || document.hasFocus()) });
    const onHide = () => mixer.setMode({ visible: false });
    const onGesture = (event: Event) => { if (event.isTrusted) mixer.unlock(); };
    mixer.setPreferences(readAudio());
    syncVisibility();
    const unsubscribe = engine.subscribeState(state => mixer.updateWorld(events.sample(state, mixer.isStationAudible())));
    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', syncVisibility);
    if (native) {
      window.addEventListener('blur', onHide);
      window.addEventListener('focus', syncVisibility);
    }
    const unlockEvents = ['pointerup', 'click', 'keydown'];
    for (const event of unlockEvents) document.addEventListener(event, onGesture, true);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', syncVisibility);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', syncVisibility);
      window.removeEventListener('blur', onHide);
      window.removeEventListener('focus', syncVisibility);
      for (const event of unlockEvents) document.removeEventListener(event, onGesture, true);
      audio.current = undefined;
      tracker.current = undefined;
      mixer.dispose();
    };
  }, [engine]);

  useEffect(() => {
    audio.current?.setMode({ music: !paused, station: !paused && station });
  }, [paused, station]);

  const changePreferences = (value: AudioPreferences) => {
    const next = normalizeAudio(value);
    setPreferences(next);
    writeAudio(next);
    audio.current?.setPreferences(next);
    // Slider/toggle changes can be the first activation after unmuting.
    audio.current?.unlock();
  };

  const resetStationAudio = () => {
    tracker.current?.reset();
    audio.current?.resetWorld();
  };

  return { preferences, changePreferences, resetStationAudio };
}
