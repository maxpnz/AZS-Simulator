import {describe,expect,it} from 'vitest';
import {StationSimulation} from './StationSimulation';
import {nefteoptDiscount} from '../domain/market';

describe('fuel supplier roles at the initial market',()=>{
  const sim=new StationSimulation(1);
  const offer=(fuel:'ai92'|'ai95plus'|'ai100'|'diesel',supplier:string)=>sim.getOffers(fuel).find(o=>o.supplierId===supplier)!;

  it('offers useful small, regular, specialist, urgent and long-range choices',()=>{
    expect(offer('ai100','discount').availableLitres).toBeGreaterThan(0);
    expect(offer('ai100','discount').priceKopeks).toBeLessThan(offer('ai100','distant').priceKopeks);
    expect(offer('ai100','express').availableLitres).toBeGreaterThan(0);
    expect(offer('ai100','express').etaGameSeconds).toBeLessThan(offer('ai100','regional').etaGameSeconds);

    expect(offer('ai92','regional').availableLitres).toBeGreaterThan(1000);
    expect(offer('ai92','regional').etaGameSeconds).toBeLessThan(offer('ai92','distant').etaGameSeconds);
    expect(offer('ai92','distant').priceKopeks).toBeLessThan(offer('ai92','regional').priceKopeks);
    expect(offer('ai92','reserve').availableLitres).toBeGreaterThan(22_000);
    expect(offer('ai92','reserve').etaGameSeconds).toBeLessThan(offer('ai92','nefteopt').etaGameSeconds);

    expect(offer('diesel','north').availableLitres).toBeGreaterThan(5000);
    expect(offer('diesel','north').priceKopeks).toBeLessThan(offer('diesel','regional').priceKopeks);
    expect(offer('ai95plus','prime').availableLitres).toBeGreaterThan(3000);
    expect(offer('ai95plus','prime').priceKopeks).toBeLessThan(offer('ai95plus','regional').priceKopeks);
    expect(offer('ai95plus','discount').availableLitres).toBeLessThan(3000);
  });

  it('makes a 20,000 litre bulk order cheaper per litre than a small discount order',()=>{
    const bulk=offer('ai100','nefteopt');
    expect(bulk.availableLitres).toBeGreaterThan(20_000);
    expect(Math.round(bulk.priceKopeks*(1-nefteoptDiscount(20_000)))).toBeLessThan(offer('ai100','discount').priceKopeks);
  });
});
