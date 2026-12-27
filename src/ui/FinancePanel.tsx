import { useState } from 'react';
import { FinanceTrend } from './FinanceTrend';
import type { FinanceKind, FuelId, GameState } from '../game/domain/types';
import { FUEL_IDS } from '../game/domain/config';
import { getClock } from '../game/simulation/time';

const money=(kopeks:number)=>(kopeks/100).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
const litres=(ml:number)=>(ml/1000).toLocaleString('ru-RU',{maximumFractionDigits:1})+' л';
const expenseKinds:FinanceKind[]=['lighting','pumpElectricity','tankMaintenance','pumping','equipmentRepair','goodsSalary','goodsMaintenance'];
const labels:Record<FinanceKind,string>={sale:'Продажа топлива',lighting:'Освещение',pumpElectricity:'Электроэнергия ТРК',tankMaintenance:'Обслуживание резервуаров',pumping:'Прокачка топлива',purchase:'Закупка топлива',construction:'Строительство',upgrade:'Модернизация',technicianSalary:'Прежние расходы',equipmentRepair:'Ремонт оборудования',technicianStaff:'Прежние расходы',resale:'Продажа оборудования',goodsPurchase:'Закупка товаров',goodsSale:'Продажа товаров',goodsSalary:'Зарплата магазина и кафе',goodsMaintenance:'Содержание магазина и кафе',goodsCapital:'Открытие и развитие',purchaseRefund:'Возврат за топливо',goodsRefund:'Возврат за товары'};
const periods=[['День',86400],['Неделя',604800],['Месяц',2592000],['Всё время',Infinity]] as const;
interface Props {state:GameState;onClose:()=>void;onBack:()=>void}
export function FinancePanel({state,onClose,onBack}:Props){
  const [period,setPeriod]=useState(0);
  const range=periods[period][1];
  const events=(state.financeEvents??[]).filter(e=>range===Infinity||e.gameSeconds>state.gameSeconds-range);
  const sum=(kind:FinanceKind)=>events.filter(e=>e.kind===kind).reduce((total,e)=>total+e.amountKopeks,0);
  const revenue=sum('sale')+sum('goodsSale'),cost=events.reduce((total,e)=>total+(e.kind==='sale'||e.kind==='goodsSale'?e.costKopeks??0:0),0);
  const operating=expenseKinds.reduce((total,kind)=>total+sum(kind),0);
  const profit=revenue-cost-operating;
  const purchases=sum('purchase')+sum('goodsPurchase'),refunds=sum('purchaseRefund')+sum('goodsRefund'),construction=sum('construction'),upgrades=sum('upgrade')+sum('goodsCapital'),resale=sum('resale');
  const clock=(seconds:number)=>{const c=getClock(seconds);return `День ${c.day}, ${String(c.hour).padStart(2,'0')}:${String(c.minute).padStart(2,'0')}`;};
  const eventTime=(event:{gameSeconds:number;aggregated?:number})=>event.aggregated?(event.gameSeconds===0?'Архив':`Неделя ${Math.floor(event.gameSeconds/604800)+1}`):clock(event.gameSeconds);
  return <section className="full-screen finance-screen" role="dialog" aria-label="Финансы АЗС">
    <header className="screen-header"><button type="button" onClick={onBack}>← Меню</button><div><h2>Финансы АЗС</h2><small>Прибыль, запасы и движение денег</small></div><button type="button" onClick={onClose} aria-label="Вернуться к игре">×</button></header>
    <div className="screen-content">
      <div className="periods" role="group" aria-label="Период отчёта">{periods.map(([name],index)=><button key={name} type="button" className={period===index?'active':''} onClick={()=>setPeriod(index)}>{name}</button>)}</div>
      <div className="finance-cards">
        {[['Выручка',revenue],['Себестоимость продаж',cost],['Расходы на работу АЗС',operating],['Операционная прибыль',profit]].map(([name,value])=><div className="finance-card" key={name}><span>{name}</span><strong className={Number(value)<0?'negative':''}>{money(Number(value))}</strong></div>)}
      </div>
      <div className="finance-summary"><span>Валовая прибыль: <b>{money(revenue-cost)}</b></span><span>Рентабельность: <b>{revenue?((profit/revenue)*100).toFixed(1):'0,0'}%</b></span><span>Деньги на счёте: <b>{money(state.station.balanceKopeks)}</b></span></div>
      <h3>Как менялись доходы и расходы</h3><FinanceTrend events={state.financeEvents??[]} gameSeconds={state.gameSeconds}/>
      <h3>Выручка по видам топлива</h3><div className="finance-table-wrap"><table><thead><tr><th>Топливо</th><th>Литры</th><th>Выручка</th><th>Средняя цена</th><th>Себестоимость</th><th>Валовая прибыль</th><th>Маржа</th></tr></thead><tbody>{FUEL_IDS.map(fuel=>{
        const rows=events.filter(e=>e.kind==='sale'&&e.fuel===fuel);const ml=rows.reduce((v,e)=>v+(e.volumeMl??0),0);const r=rows.reduce((v,e)=>v+e.amountKopeks,0);const c=rows.reduce((v,e)=>v+(e.costKopeks??0),0);
        return <tr key={fuel}><th>{state.station.fuels[fuel as FuelId].name}</th><td>{litres(ml)}</td><td>{money(r)}</td><td>{ml?money(Math.round(r*1000/ml)):'—'}</td><td>{money(c)}</td><td>{money(r-c)}</td><td>{r?((r-c)/r*100).toFixed(1):'0,0'}%</td></tr>;
      })}</tbody></table></div>
      <div className="finance-columns"><div><h3>Расходы на работу АЗС</h3>{expenseKinds.map(kind=><div className="finance-line" key={kind}><span>{labels[kind]}</span><b>{money(sum(kind))}</b></div>)}</div><div><h3>Движение денег</h3><div className="finance-line"><span>Поступления от продаж</span><b>{money(revenue)}</b></div><div className="finance-line"><span>Продажа оборудования</span><b>{money(resale)}</b></div><div className="finance-line"><span>Оплаченные закупки</span><b>{money(-purchases)}</b></div><div className="finance-line"><span>Возвраты заказов</span><b>{money(refunds)}</b></div><div className="finance-line"><span>Платежи за работу АЗС</span><b>{money(-operating)}</b></div><div className="finance-line"><span>Строительство</span><b>{money(-construction)}</b></div><div className="finance-line"><span>Модернизация</span><b>{money(-upgrades)}</b></div><div className="finance-line total"><span>Изменение остатка денег</span><b>{money(revenue+resale+refunds-purchases-operating-construction-upgrades)}</b></div></div></div>
      <p>Стоимость запасов: {money(Object.values(state.expenses?.stockValueKopeks??{}).reduce((a,b)=>a+b,0))}. Оплаченные закупки и стройку видно в разделе «Движение денег». В расходы на проданное топливо попадает только то, что уже купили водители.</p>
      <h3>История операций</h3>{events.length?<div className="event-list">{[...events].reverse().slice(0,150).map((event,index)=><div className="finance-line" key={index}><span>{eventTime(event)} · {labels[event.kind]}{event.aggregated?` · ${event.aggregated} операций`:''}{event.fuel?` · ${state.station.fuels[event.fuel].name}`:''}{event.volumeMl?` · ${litres(event.volumeMl)}`:''}</span><b>{event.kind==='sale'||event.kind==='goodsSale'||event.kind==='resale'||event.kind==='purchaseRefund'||event.kind==='goodsRefund'?'+':'−'}{money(event.amountKopeks)}</b></div>)}</div>:<p>За выбранный период операций нет. Если игра начата в старой версии, часть истории может не отображаться.</p>}
    </div>
  </section>;
}
