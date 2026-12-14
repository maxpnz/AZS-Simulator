import {describe,it,expect} from 'vitest';
import {cloneLegacyStation} from '../domain/config';
import {StationSimulation} from './StationSimulation';
import {pumpQueuePoint} from '../domain/roadNetwork';
import {createVehicle,RandomSource} from './traffic';
import {footprintBlocked} from './collisions';

describe('v0.8.2 pump dispatch',()=>{
 it('preserves pump wear counters through a v0.8.2 save',()=>{
  const sim=new StationSimulation(1,cloneLegacyStation());
  sim.station.pumps[0].condition=72;
  sim.station.pumps[0].pumpedMlSinceRepair=123_456;
  const restored=StationSimulation.importSave(sim.exportSave());
  expect(restored.station.pumps[0].condition).toBe(72);
  expect(restored.station.pumps[0].pumpedMlSinceRepair).toBe(123_456);
 });
 it('keeps a full ten-pump station moving without prolonged approach stalls',()=>{
  const station=cloneLegacyStation();
  for(let slot=2;slot<10;slot++)station.pumps.push({id:`pump-${slot+1}`,slot,fuels:['ai92','ai95'],status:'ready',flowMultiplier:1,enabled:true});
  for(const tank of station.tanks){
   tank.capacityMl=1_000_000_000;tank.stockMl=1_000_000_000;
   station.fuels[tank.fuel].capacityMl=1_000_000_000;station.fuels[tank.fuel].stockMl=1_000_000_000;
  }
  const sim=new StationSimulation(1,station);
  for(let step=0;step<1000;step++){
   sim.step(30);
   expect(sim.trafficDiagnostics(1000),`step ${step}, game second ${sim.gameSeconds}`).toEqual([]);
  }
 });
 it.each([1,2,7,42,99,12345])('avoids prolonged stalls in dense traffic with seed %s',seed=>{
  const station=cloneLegacyStation();
  for(let slot=2;slot<10;slot++)station.pumps.push({id:`pump-${slot+1}`,slot,fuels:['ai92','ai95'],status:'ready',flowMultiplier:1,enabled:true});
  for(const tank of station.tanks){
   tank.capacityMl=1_000_000_000;tank.stockMl=1_000_000_000;
   station.fuels[tank.fuel].capacityMl=1_000_000_000;station.fuels[tank.fuel].stockMl=1_000_000_000;
  }
  const sim=new StationSimulation(seed,station);
  for(let step=0;step<6000;step++){
   sim.step(30);
   expect(sim.trafficDiagnostics(1200),`seed ${seed}, step ${step}`).toEqual([]);
   if(step%100===0)for(const vehicle of sim.vehicles){
    expect(footprintBlocked(vehicle,vehicle.x,vehicle.y,vehicle.angle,
      sim.vehicles.filter(other=>other.id!==vehicle.id)),`seed ${seed}, step ${step}, car ${vehicle.id}`).toBe(false);
   }
  }
  expect(sim.stats.purchases,`seed ${seed}: service throughput`).toBeGreaterThan(25);
 },30000);
 it('keeps dense traffic and accounting valid across repeated saves and loads',()=>{
  const station=cloneLegacyStation();
  for(let slot=2;slot<10;slot++)station.pumps.push({id:`pump-${slot+1}`,slot,fuels:['ai92','ai95'],status:'ready',flowMultiplier:1,enabled:true});
  for(const tank of station.tanks){
   tank.capacityMl=1_000_000_000;tank.stockMl=1_000_000_000;
   station.fuels[tank.fuel].capacityMl=1_000_000_000;station.fuels[tank.fuel].stockMl=1_000_000_000;
  }
  let sim=new StationSimulation(42,station);
  for(let step=0;step<6000;step++){
   sim.step(30);
   expect(sim.trafficDiagnostics(1200),`step ${step}`).toEqual([]);
   if(step%1000!==999)continue;
   const before=sim.snapshot();
   sim=StationSimulation.importSave(sim.exportSave());
   expect(sim.station.balanceKopeks).toBe(before.station.balanceKopeks);
   expect(sim.station.fuels.ai92.stockMl).toBe(before.station.fuels.ai92.stockMl);
   expect(sim.station.fuels.ai95.stockMl).toBe(before.station.fuels.ai95.stockMl);
   expect(sim.stats.purchases).toBe(before.stats.purchases);
   expect(sim.queueIds).toEqual([]);
  }
  expect(sim.stats.purchases).toBeGreaterThan(0);
 },30000);
 it('lets an exiting car enter the bend while through traffic ahead clears the merge',()=>{
  const sim=new StationSimulation(1,cloneLegacyStation());
  const exiting=createVehicle(100,sim.gameSeconds,new RandomSource(100));
  Object.assign(exiting,{status:'leaving',pumpId:'pump-1',x:320,y:650,angle:Math.PI,route:['exit_lane','exit','exit_merge','west_lane_1_west'],routeIndex:0});
  const through=createVehicle(101,sim.gameSeconds,new RandomSource(101));
  Object.assign(through,{status:'road',laneId:'west_lane_1',westbound:true,x:300,y:940,angle:Math.PI,route:['west_lane_1_west'],routeIndex:0});
  sim.vehicles.push(exiting,through);
  sim.step(3);
  expect(exiting.routeIndex).toBeGreaterThan(0);
  for(let i=0;i<100&&sim.vehicles.includes(exiting)&&sim.vehicles.includes(through);i++){
   expect(footprintBlocked(exiting,exiting.x,exiting.y,exiting.angle,[through])).toBe(false);
   sim.step(3);
  }
 });
 it('holds a queue bay until a car on the crossing exit lane passes',()=>{
  const sim=new StationSimulation(1,cloneLegacyStation());
  const bay=pumpQueuePoint(0);
  const head=createVehicle(100,sim.gameSeconds,new RandomSource(100));
  Object.assign(head,{status:'queued',pumpId:'pump-1',fuel:'ai92',x:bay.x,y:bay.y,route:['pump_1_queue'],routeIndex:1,tankCapacityMl:50000,currentFuelMl:10000,budgetKopeks:1000000});
  const departing=createVehicle(101,sim.gameSeconds,new RandomSource(101));
  Object.assign(departing,{status:'leaving',pumpId:'pump-6',x:bay.x+60,y:650,route:['exit_lane','exit'],routeIndex:0});
  sim.vehicles.push(head,departing);sim.queueIds.push(head.id);
  const dispatch=()=> (sim as unknown as {dispatchQueue:()=>void}).dispatchQueue();
  dispatch();
  expect(head.status).toBe('queued');
  expect(sim.queueIds).toContain(head.id);
  departing.x=bay.x+300;
  dispatch();
  expect(head.status).toBe('toPump');
  expect(sim.queueIds).not.toContain(head.id);
 });
 it.each([1,2,4,5,10])('keeps reservations unique during traffic at %s×',speed=>{
  const sim=new StationSimulation(0x41a25,cloneLegacyStation());
  for(let i=0;i<1200;i++){
   sim.step(3*speed);
   if(i%100===0){
    const active=sim.vehicles.filter(v=>v.pumpId&&['toPump','fueling','finishing'].includes(v.status));
    expect(new Set(active.map(v=>v.pumpId)).size).toBe(active.length);
   }
   expect(sim.trafficDiagnostics(1000)).toEqual([]);
  }
 });
});
