import {describe,expect,it} from 'vitest';
import {StationSimulation} from './StationSimulation';

describe('new game tutorial',()=>{
  it('uses ordinary purchases, deliveries and sales and survives reloads',()=>{
    let sim=new StationSimulation(1);
    sim.startTutorial();
    expect(sim.snapshot().tutorial?.startStep).toBe(0);
    sim.continueTutorial();
    expect(sim.buildTank('ai92')).toBe(true);
    expect(sim.snapshot().tutorial?.startStep).toBe(2);
    expect(sim.buildPump(0)).toBe(true);
    expect(sim.snapshot().tutorial?.startStep).toBe(3);
    const balance=sim.station.balanceKopeks;
    sim=StationSimulation.importSave(sim.exportSave());
    expect(sim.station.balanceKopeks).toBe(balance);
    expect(sim.snapshot().tutorial?.startStep).toBe(3);
    sim.step(900);
    expect(sim.setPumpFuels('pump-1',['ai92'])).toBe(true);
    sim.step(200);
    expect(sim.snapshot().tutorial?.startStep).toBe(4);
    expect(sim.orderTrip('regional',[{fuel:'ai92',litres:100}])).toBe(true);
    expect(sim.snapshot().tutorial?.startStep).toBe(5);
    expect(sim.setRetailPrice('ai92',5800)).toBe(true);
    expect(sim.snapshot().tutorial?.startStep).toBe(6);
    sim=StationSimulation.importSave(sim.exportSave());
    for(let i=0;i<4000&&sim.snapshot().tutorial!.startStep<9;i++)sim.step(30);
    expect(sim.station.fuels.ai92.stockMl,JSON.stringify({deliveries:sim.deliveries,diagnostics:sim.trafficDiagnostics(60),tutorial:sim.tutorial})).toBeGreaterThan(0);
    expect(sim.stats.revenueKopeks).toBeGreaterThan(0);
    expect(sim.snapshot().tutorial?.startStep).toBe(9);
  },30000);
  it('can skip, disable and reenable without purchasing again',()=>{
    const sim=new StationSimulation(2);sim.startTutorial();sim.continueTutorial();
    sim.skipTutorialSection();expect(sim.snapshot().tutorial?.startStep).toBe(9);
    sim.setTutorialEnabled(false);expect(sim.snapshot().tutorial?.disabled).toBe(true);
    const balance=sim.station.balanceKopeks;
    sim.setTutorialEnabled(true);
    expect(sim.station.balanceKopeks).toBe(balance);
    expect(sim.snapshot().tutorial?.startStep).toBe(9);
  });
  it('does not automatically start when a legacy save has no tutorial field',()=>{
    const old=new StationSimulation(3).exportSave();old.version='0.8.4';
    expect(StationSimulation.importSave(old).snapshot().tutorial).toBeUndefined();
  });
});
