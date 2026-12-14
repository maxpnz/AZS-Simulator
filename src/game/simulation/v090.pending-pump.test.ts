import {describe,expect,it} from 'vitest';
import {cloneLegacyStation} from '../domain/config';
import {PUMP_SLOTS} from '../domain/world';
import {createVehicle,RandomSource} from './traffic';
import {StationSimulation} from './StationSimulation';

function servingStation(){
  const sim=new StationSimulation(17,cloneLegacyStation());
  const tank=sim.station.tanks.find(t=>t.fuel==='ai92')!;
  tank.stockMl=100_000;
  sim.station.fuels.ai92.stockMl=100_000;
  const car=createVehicle(9001,sim.gameSeconds,new RandomSource(9001));
  Object.assign(car,{modelId:'city-hatch',category:'car',fuel:'ai92',pumpId:'pump-1',
    status:'fueling',x:PUMP_SLOTS[0].stopX,y:PUMP_SLOTS[0].stopY,angle:Math.PI,
    route:['pump_1_approach','pump_1_turn','pump_1_align','pump_1'],routeIndex:4,
    reservedMl:10_000,deliveredMl:0,chargedKopeks:0,costKopeks:0,
    salePriceKopeks:sim.station.fuels.ai92.retailKopeks,tankIds:[tank.id],
    servicePhase:'dispensing',phaseRemainingSeconds:0,serviceRemainingSeconds:10,
    wantsShop:false,wantsCafe:false});
  sim.vehicles.push(car);
  return {sim,car};
}

describe('busy pump pending actions',()=>{
  it('finishes the active sale before switching the dispenser off',()=>{
    const {sim,car}=servingStation();
    expect(sim.setPumpEnabled('pump-1',false)).toBe(true);
    expect(sim.station.pumps[0].enabled).toBe(true);
    sim.step(30);
    expect(sim.stats.purchases).toBe(1);
    expect(sim.station.pumps[0].enabled).toBe(true);
    for(let i=0;i<200&&sim.station.pumps[0].enabled;i++)sim.step(30);
    expect(sim.station.pumps[0].enabled).toBe(false);
    expect(sim.financeEvents.filter(e=>e.kind==='sale'&&e.objectId==='pump-1')).toHaveLength(1);
    expect(sim.vehicles.some(v=>v.id===car.id&&v.status==='fueling')).toBe(false);
  });
  it('charges once and upgrades only after the current sale',()=>{
    const {sim}=servingStation();
    const balance=sim.station.balanceKopeks;
    expect(sim.upgradePump('pump-1')).toBe(true);
    expect(sim.station.balanceKopeks).toBe(balance);
    sim.step(30);
    expect(sim.stats.purchases).toBe(1);
    expect(sim.station.pumps[0].status).toBe('ready');
    for(let i=0;i<200&&sim.station.pumps[0].status==='ready';i++)sim.step(30);
    expect(sim.station.pumps[0].status).toBe('upgrading');
    expect(sim.financeEvents.filter(e=>e.kind==='upgrade'&&e.objectId==='pump-1')).toHaveLength(1);
  });
});
