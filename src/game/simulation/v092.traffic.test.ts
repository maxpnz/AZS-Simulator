import {describe,expect,it} from 'vitest';
import {cloneLegacyStation} from '../domain/config';
import {footprintBlocked} from './collisions';
import {StationSimulation} from './StationSimulation';
import {createVehicle,RandomSource} from './traffic';

describe('AZS-H03: shared approach and exit corridor',()=>{
  it('lets the departing car clear a follower without rotating its rear into it',()=>{
    const sim=new StationSimulation(710,cloneLegacyStation());
    (sim as unknown as {nextSpawnSeconds:number}).nextSpawnSeconds=Infinity;
    const departing=createVehicle(998,sim.gameSeconds,new RandomSource(998));
    Object.assign(departing,{status:'leaving',pumpId:'pump-5',category:'sedan',modelId:'budget-sedan',
      x:1004.6703590554089,y:650,angle:2.977173443688694,speed:0.8,
      route:['exit_lane','exit','exit_merge','west_lane_1_west'],routeIndex:0});
    const arriving=createVehicle(1008,sim.gameSeconds,new RandomSource(1008));
    Object.assign(arriving,{status:'toPump',pumpId:'pump-1',fuel:'ai92',category:'sedan',modelId:'business-sedan',
      x:1093.9280234360251,y:685.1490254698597,angle:3.1419535529594937,speed:0.8,
      route:['pump_1_approach','pump_1_turn','pump_1_align','pump_1'],routeIndex:0});
    sim.vehicles.push(departing,arriving);
    for(let i=0;i<20;i++){
      sim.step(30);
      expect(footprintBlocked(departing,departing.x,departing.y,departing.angle,[arriving])).toBe(false);
    }
    expect(departing.x).toBeLessThan(950);
    expect(arriving.x).toBeLessThan(1050);
  });

  it('keeps the original ten-pump reproduction moving after two save/load cycles',()=>{
    const station=cloneLegacyStation();
    for(let slot=2;slot<10;slot++)station.pumps.push({id:`pump-${slot+1}`,slot,fuels:['ai92','ai95'],status:'ready',flowMultiplier:1,enabled:true});
    for(const tank of station.tanks){
      tank.capacityMl=tank.stockMl=1_000_000_000;
      station.fuels[tank.fuel].capacityMl=station.fuels[tank.fuel].stockMl=1_000_000_000;
    }
    let sim=new StationSimulation(710,station);
    for(let step=1;step<=3600;step++){
      sim.step(30);
      expect(sim.trafficDiagnostics(1200),`step ${step}`).toEqual([]);
      if(step%25===0)for(const car of sim.vehicles){
        expect(footprintBlocked(car,car.x,car.y,car.angle,sim.vehicles.filter(other=>other.id!==car.id)),`step ${step}, car ${car.id}`).toBe(false);
      }
      if(step===1400||step===2600){
        const {balanceKopeks}=sim.station;
        const {purchases}=sim.stats;
        sim=StationSimulation.importSave(sim.exportSave());
        expect(sim.station.balanceKopeks).toBe(balanceKopeks);
        expect(sim.stats.purchases).toBe(purchases);
      }
    }
    expect(sim.stats.purchases).toBeGreaterThan(25);
  },30000);
});
