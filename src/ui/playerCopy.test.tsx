import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createVehicle, RandomSource } from '../game/simulation/traffic';
import { TUTORIAL_SECTIONS, TutorialPanel } from './TutorialPanel';
import { VehiclePanel } from './VehiclePanel';

const callbacks={
  onOpen:()=>{},onContinue:()=>{},onDisable:()=>{},onDismiss:()=>{},
};

describe('player-facing wording',()=>{
  it('describes the station and next action on each of the nine mentor steps',()=>{
    for(let startStep=0;startStep<9;startStep++){
      const html=renderToStaticMarkup(<TutorialPanel {...callbacks} progress={{startStep,disabled:false,seenSections:[],priceSet:false}} section={null} waiting={startStep>=6}/>);
      expect(html).toContain(`шаг ${startStep+1} из 9`);
      expect(html).not.toMatch(/симуляци|движок|внутренние правила/i);
      if(startStep===6)expect(html).toContain('как идёт слив топлива');
    }
    const tips=Object.values(TUTORIAL_SECTIONS).flatMap(section=>section.items).join(' ');
    expect(tips).not.toMatch(/симуляци|движок|на сцене|положение сцены/i);
  });

  it('displays the vehicle name instead of internal model and category codes',()=>{
    const vehicle=createVehicle(1,0,new RandomSource(1));
    vehicle.modelId='business-sedan';
    vehicle.category='sedan';
    const fuelName={ai92:'АИ-92',ai95:'АИ-95',ai95plus:'АИ-95+',ai98:'АИ-98',ai100:'АИ-100',diesel:'ДТ'};
    const prices={ai92:6200,ai95:6500,ai95plus:6700,ai98:7000,ai100:7300,diesel:6900};
    const html=renderToStaticMarkup(<VehiclePanel vehicle={vehicle} fuelName={fuelName} prices={prices} onClose={()=>{}} />);
    expect(html).toContain('Бизнес-седан');
    expect(html).not.toContain('business-sedan');
    expect(html).not.toContain('sedan');
  });
});
