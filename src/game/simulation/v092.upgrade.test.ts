import { describe, expect, it } from 'vitest';
import { cloneLegacyStation } from '../domain/config';
import { StationSimulation } from './StationSimulation';
import { createVehicle, RandomSource } from './traffic';
import { version } from '../../../package.json';

describe('0.9.x save upgrade', () => {
  it.each(['0.9.1','0.9.2'])('keeps pump wear, active fueling and deliveries but clears transient traffic from %s', (previousVersion) => {
    const sim = new StationSimulation(7, cloneLegacyStation());
    const pump = sim.station.pumps[0];
    pump.condition = 72;
    pump.pumpedMlSinceRepair = 123_456;
    sim.station.fuels.ai92.stockMl = 500_000;
    sim.station.tanks.find(t => t.fuel === 'ai92')!.stockMl = 500_000;
    const fueling = createVehicle(101, sim.gameSeconds, new RandomSource(101));
    Object.assign(fueling, {
      status: 'fueling', pumpId: pump.id, fuel: 'ai92',
      reservedMl: 20_000, deliveredMl: 4_000, chargedKopeks: 24_000, servicePhase: 'dispensing',
    });
    sim.vehicles.push(fueling, createVehicle(102, sim.gameSeconds, new RandomSource(102)));
    sim.deliveries.push({ id: 'delivery-1', cargo: { ai92: 35_000 }, arrivalGameSeconds: 100, status: 'enroute' });
    const old = { ...sim.exportSave(), version: previousVersion };
    const restored = StationSimulation.importSave(old);

    expect(restored.exportSave().version).toBe(version);
    expect(restored.station.balanceKopeks).toBe(sim.station.balanceKopeks);
    expect(restored.station.pumps[0]).toMatchObject({ condition: 72, pumpedMlSinceRepair: 123_456 });
    expect(restored.station.tanks.find(t => t.fuel === 'ai92')?.stockMl).toBe(500_000);
    expect(restored.deliveries).toMatchObject([{ id: 'delivery-1', status: 'enroute', cargo: { ai92: 35_000 } }]);
    expect(restored.vehicles.map(v => v.id)).toEqual([101]);
    expect(restored.vehicles[0]).toMatchObject({ pumpId: pump.id, deliveredMl: 4_000, chargedKopeks: 24_000 });
  });
});
