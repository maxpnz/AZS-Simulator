import {describe, expect, it} from 'vitest';
import {StationSimulation} from './StationSimulation';
import {createVehicle, RandomSource} from './traffic';

describe('traffic restoration',()=>{
  it('keeps an active sale but clears transient traffic and queue reservations',()=>{
    const sim=new StationSimulation(7);
    const make=(id:number,status:'fueling'|'queued'|'road')=>{
      const car=createVehicle(id,sim.gameSeconds,new RandomSource(id));
      car.status=status;
      car.route=['entrance'];
      car.pumpId='pump-1';
      return car;
    };
    const fueling=make(101,'fueling');
    fueling.reservedMl=20_000;
    fueling.deliveredMl=4_000;
    fueling.chargedKopeks=24_000;
    fueling.servicePhase='dispensing';
    const queued=make(102,'queued');
    const road=make(103,'road');
    sim.vehicles.push(fueling,queued,road);
    sim.queueIds.push(queued.id);
    const save=sim.exportSave();
    const restored=StationSimulation.importSave(save);
    expect(restored.vehicles.map(v=>v.id)).toEqual([101]);
    expect(restored.queueIds).toEqual([]);
    expect(restored.vehicles[0]).toMatchObject({deliveredMl:4_000,chargedKopeks:24_000,servicePhase:'dispensing'});
    expect(StationSimulation.importSave(restored.exportSave()).vehicles.map(v=>v.id)).toEqual([101]);
  });
  it('does not apply obsolete queue migration to a 0.8.4 save',()=>{
    const sim=new StationSimulation(1);
    const save=sim.exportSave();
    save.version='0.8.4';
    expect(StationSimulation.importSave(save).station.pumps.length).toBe(sim.station.pumps.length);
  });
});
