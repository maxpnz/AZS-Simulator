import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {cloneLegacyStation} from '../game/domain/config';
import {StationSimulation} from '../game/simulation/StationSimulation';
import {TankManagement} from './TankManagement';

describe('tank maintenance threshold',()=>{
  it('warns only below 20 percent',()=>{
    const sim=new StationSimulation(1,cloneLegacyStation());
    const render=(condition:number)=>{
      const state=sim.snapshot();state.station.tanks[0].condition=condition;
      return renderToStaticMarkup(<TankManagement state={state} onBuild={()=>false} onUpgrade={()=>false} onSell={()=>false} onTechnical={()=>{}} report={()=>{}} />);
    };
    expect(render(20)).not.toContain('Нужно обслуживание');
    expect(render(99.99)).not.toContain('Нужно обслуживание');
    expect(render(19.99)).toContain('Нужно обслуживание');
    expect(render(0)).not.toContain('Нужно обслуживание');
  });
});
