import { nearestFuelDeliverySeconds } from '../game/domain/deliveryMotion';
import type { DeliveryTrip } from '../game/domain/types';

export const FUEL_DELIVERY_STAGES:Record<NonNullable<DeliveryTrip['status']>,string>={
  enroute:'в пути',
  waiting:'ожидает площадку',
  approaching:'подъезжает',
  connecting:'подключает рукав',
  unloading:'идёт разгрузка',
  disconnecting:'отключает рукав',
  leaving:'выезжает',
};

export function fuelDeliveryStatus(deliveries:readonly DeliveryTrip[],gameSeconds:number):string{
  if(!deliveries.length)return 'ПОСТАВОК НЕТ';
  const seconds=nearestFuelDeliverySeconds(deliveries,gameSeconds);
  const onSite=deliveries.find(d=>d.status&&d.status!=='enroute'&&d.status!=='waiting')
    ??deliveries.find(d=>d.status==='waiting');
  const current=onSite?.status?FUEL_DELIVERY_STAGES[onSite.status]:null;
  const next=seconds===null?null:`Бензовоз через ${Math.ceil(seconds/60)} игровых мин`;
  return [next,current].filter(Boolean).join(' · ')||'Бензовоз в пути';
}
