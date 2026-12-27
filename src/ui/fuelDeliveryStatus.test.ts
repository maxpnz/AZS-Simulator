import { describe, expect, it } from 'vitest';
import type { DeliveryTrip } from '../game/domain/types';
import { fuelDeliveryStatus } from './fuelDeliveryStatus';

const trip=(status:DeliveryTrip['status'],arrivalGameSeconds=180):DeliveryTrip=>({
  id:status??'legacy',cargo:{ai92:500_000},arrivalGameSeconds,status,
});

describe('fuel delivery status',()=>{
  it('only declares no deliveries when there are no trips',()=>{
    expect(fuelDeliveryStatus([],0)).toBe('ПОСТАВОК НЕТ');
    expect(fuelDeliveryStatus([trip(undefined)],0)).toBe('Бензовоз в пути');
    expect(fuelDeliveryStatus([trip('waiting')],0)).toBe('ожидает площадку');
    expect(fuelDeliveryStatus([trip('unloading')],0)).toBe('идёт разгрузка');
    expect(fuelDeliveryStatus([trip('leaving')],0)).toBe('выезжает');
  });
  it('shows the nearest incoming tanker alongside the active one',()=>{
    expect(fuelDeliveryStatus([trip('waiting'),trip('unloading'),trip('enroute',300),trip('enroute',121)],60))
      .toBe('Бензовоз через 2 игровых мин · идёт разгрузка');
  });
});
