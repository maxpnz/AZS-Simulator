import type { GameState, VehicleStatus } from '../game/domain/types';

export type Loop = 'music' | 'road' | 'pump' | 'unload';
export type Effect = 'vehicle' | 'nozzle' | 'finish' | 'tanker' | 'register';
export interface StationSoundCue { effect: Effect; pan?: number }
export interface StationSoundFrame {
  traffic: number;
  pumps: number;
  unloading: boolean;
  cues: StationSoundCue[];
}

type StationState = Pick<GameState, 'vehicles' | 'deliveries' | 'stats' | 'commerce' | 'gameSeconds'>;
const approaching = (status: VehicleStatus) => status === 'entering' || status === 'queued' || status === 'toPump' || status === 'fueling';
const panAt = (x: number) => Number.isFinite(x) ? Math.min(0.65, Math.max(-0.65, (x / 1000 - 1) * 0.65)) : 0;

/** Observe published station snapshots, not the renderer or every physics step. */
export class StationSoundTracker {
  private vehicles = new Map<number, VehicleStatus>();
  private deliveries = new Map<string, NonNullable<StationState['deliveries']>[number]['status']>();
  private sampled: { gameSeconds: number; fuelSales: number; sales: number } | undefined;

  reset(): void {
    this.vehicles.clear();
    this.deliveries.clear();
    this.sampled = undefined;
  }

  sample(state: StationState, allowCues: boolean): StationSoundFrame {
    const currentVehicles = new Map<number, VehicleStatus>();
    const currentDeliveries = new Map<string, NonNullable<StationState['deliveries']>[number]['status']>();
    const sales = (state.commerce?.venues.shop.revenueKopeks ?? 0) + (state.commerce?.venues.cafe.revenueKopeks ?? 0);
    const previous = this.sampled;
    const play = allowCues && previous !== undefined && state.gameSeconds >= previous.gameSeconds && state.gameSeconds - previous.gameSeconds < 1800;
    const cues = new Map<Effect, StationSoundCue>();
    const add = (effect: Effect, pan?: number) => { if (!cues.has(effect)) cues.set(effect, { effect, pan }); };
    let pumps = 0;
    let traffic = 0;
    for (const car of state.vehicles) {
      if (car.status === 'fueling' && car.servicePhase === 'dispensing') pumps++;
      if (car.status === 'road' || car.status === 'entering') traffic++;
      currentVehicles.set(car.id, car.status);
      if (!play) continue;
      const before = this.vehicles.get(car.id);
      if ((before === undefined || before === 'road') && approaching(car.status)) add('vehicle', panAt(car.x));
      if (car.status === 'fueling' && before !== 'fueling') add('nozzle', panAt(car.x));
    }
    let unloading = false;
    for (const delivery of state.deliveries ?? []) {
      if (delivery.status === 'unloading') unloading = true;
      if (play && (delivery.status === 'approaching' || delivery.status === 'connecting' || delivery.status === 'unloading')) {
        const before = this.deliveries.get(delivery.id);
        if (before === undefined || before === 'enroute' || before === 'waiting') add('tanker', 0.5);
      }
      currentDeliveries.set(delivery.id, delivery.status);
    }
    if (play && state.stats.purchases > previous.fuelSales) add('finish');
    if (play && sales > previous.sales) add('register', -0.25);
    this.sampled = { gameSeconds: state.gameSeconds, fuelSales: state.stats.purchases, sales };
    this.vehicles = currentVehicles;
    this.deliveries = currentDeliveries;
    const priority: Effect[] = ['tanker', 'finish', 'nozzle', 'register', 'vehicle'];
    return { traffic, pumps, unloading, cues: priority.flatMap(effect => cues.has(effect) ? [cues.get(effect)!] : []) };
  }
}
