import { describe, expect, it } from 'vitest';
import type { DeliveryTrip, GameState, Vehicle } from '../game/domain/types';
import { StationSimulation } from '../game/simulation/StationSimulation';
import { createVehicle, RandomSource } from '../game/simulation/traffic';
import { StationSoundTracker } from './stationSound';

const record = () => new StationSimulation().snapshot();
const vehicle = (id: number, status: Vehicle['status']) => ({ ...createVehicle(id, 0, new RandomSource(id)), status });
const delivery = (status: DeliveryTrip['status']): DeliveryTrip => ({ id: 'delivery-1', cargo: { ai92: 100_000 }, arrivalGameSeconds: 100, status });

describe('station sound from game events', () => {
  it('does not replay snapshot events when loading or interacting with paused UI', () => {
    const tracker = new StationSoundTracker();
    const state = record();
    state.vehicles.push(vehicle(1, 'fueling'));
    state.deliveries = [delivery('unloading')];
    expect(tracker.sample(state, true).cues).toEqual([]);
    state.stats.purchases++;
    state.vehicles.push(vehicle(2, 'entering'));
    expect(tracker.sample(state, false).cues).toEqual([]);
    expect(tracker.sample(state, true).cues).toEqual([]);
    tracker.reset();
    expect(tracker.sample(state, true).cues).toEqual([]);
  });

  it('emits one cue per kind and infers aggregate loops from active work', () => {
    const tracker = new StationSoundTracker();
    const state = record();
    state.vehicles = [vehicle(1, 'road'), vehicle(2, 'road'), vehicle(3, 'toPump')];
    state.deliveries = [delivery('enroute')];
    tracker.sample(state, true);
    const next: GameState = {
      ...state, gameSeconds: state.gameSeconds + 30,
      vehicles: [vehicle(1, 'toPump'), vehicle(2, 'entering'), { ...vehicle(3, 'fueling'), servicePhase: 'dispensing' }],
      deliveries: [delivery('unloading')],
      stats: { ...state.stats, purchases: 3 },
    };
    next.commerce!.venues.shop.revenueKopeks = 100;
    const frame = tracker.sample(next, true);
    expect(frame.pumps).toBe(1);
    expect(frame.unloading).toBe(true);
    expect(frame.cues.map(({ effect }) => effect)).toEqual(['tanker', 'finish', 'nozzle', 'register', 'vehicle']);
    expect(tracker.sample(next, true).cues).toEqual([]);
  });
});
