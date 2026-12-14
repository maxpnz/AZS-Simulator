import {expect,it} from 'vitest';
import {StationSimulation} from './StationSimulation';
import {cloneLegacyStation} from '../domain/config';
it('shows meaningful pump wear after 30 game days of real customer sales',()=>{
  const station=cloneLegacyStation();
  for(const tank of station.tanks){
    tank.capacityMl=1_000_000_000;tank.stockMl=1_000_000_000;
    station.fuels[tank.fuel].capacityMl=1_000_000_000;
    station.fuels[tank.fuel].stockMl=1_000_000_000;
  }
  const sim=new StationSimulation(42,station);
  for(let i=0;i<86_400;i++)sim.step(30);
  expect(sim.stats.purchases).toBeGreaterThan(1000);
  expect(sim.station.pumps[0].condition).toBeGreaterThan(45);
  expect(sim.station.pumps[0].condition).toBeLessThan(60);
  expect(sim.station.pumps[1].condition).toBeGreaterThan(80);
  expect(sim.station.pumps[1].condition).toBeLessThan(90);
  expect(sim.trafficDiagnostics(1200)).toEqual([]);
},120000);
