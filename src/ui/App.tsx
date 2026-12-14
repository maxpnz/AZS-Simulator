import { Toast, toast } from './Toast';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FUEL_IDS } from '../game/domain/config';
import type { FuelId } from '../game/domain/types';
import { GameEngine } from '../game/simulation/GameEngine';
import { getClock } from '../game/simulation/time';
import { CommercePanel } from './CommercePanel';
import { FinancePanel } from './FinancePanel';
import { TechnicalPanel } from './TechnicalPanel';
import { installWakeLock } from '../platform/wakeLock';
import { CompetitorsPanel } from './CompetitorsPanel';
import { VehiclePanel } from './VehiclePanel';
import { GameMenu } from './GameMenu';
import { ObjectPanel } from './ObjectPanel';
import { OverviewPanel } from './OverviewPanel';
import { TopBar } from './TopBar';
import { UpdateNotice } from './UpdateNotice';
import { StationCanvas } from './scene/StationCanvas';
import type { ObjectId } from './scene/createStationScene';
import { useUiStore } from './store';
import { InteractionGate } from './interactionGate';
import { TutorialPanel, TUTORIAL_SECTIONS } from './TutorialPanel';
const engine=new GameEngine();
const interactionGate=new InteractionGate();
useUiStore.setState({speed:engine.getSpeed()});
type Screen='menu'|'overview'|'finances'|'competitors'|'technical'|'settings'|'start'|ObjectId|null;
export function App() {
  const [gameState,setGameState]=useState(engine.getState());
  const [fuelOpen,setFuelOpen]=useState(false);
  const [screen,setScreen]=useState<Screen>(null);

  const [sceneKey,setSceneKey]=useState(0);
  const [cameraVersion,setCameraVersion]=useState(0);
  const [selectedVehicle,setSelectedVehicle]=useState<number|null>(null);
  const [selectedTechnician,setSelectedTechnician]=useState<string|null>(null);
  const lastTechnicalNotice=useRef(gameState.technical?.noticeId);
  const constructionJobs=useRef(gameState.station.jobs??[]);
  const manualPause=useUiStore((s)=>s.paused),backgroundPause=useUiStore((s)=>s.backgroundPause),interfacePause=useUiStore((s)=>s.interfacePause),speed=useUiStore((s)=>s.speed);
  const togglePause=useUiStore((s)=>s.togglePause),cycleSpeed=useUiStore((s)=>s.cycleSpeed),resetControls=useUiStore((s)=>s.resetControls);
  useEffect(()=>{if(engine.getLoadError())toast('Не удалось загрузить сохранение. Проверьте хранилище браузера.','error');const unsubscribe=engine.subscribeState(setGameState);engine.start();return()=>{unsubscribe();engine.stop();};},[]);
  useEffect(()=>interactionGate.attach(document),[]);
  useEffect(()=>installWakeLock(),[]);
  useEffect(()=>{
    const technical=gameState.technical;
    if(!technical?.notice||!technical.noticeId||technical.noticeId===lastTechnicalNotice.current)return;
    lastTechnicalNotice.current=technical.noticeId;
    toast(technical.notice,technical.notice.startsWith('Недостаточно')?'error':technical.notice.includes('заверш')?'success':'info');
  },[gameState.technical?.noticeId]);
  useEffect(()=>{
    const current=gameState.station.jobs??[];
    const completed=constructionJobs.current.filter(job=>!current.some(next=>next.id===job.id));
    if(completed.length){
      const title=(job:typeof completed[number])=>{
        const pump=gameState.station.pumps.find(p=>p.id===job.targetId);
        const tankIndex=gameState.station.tanks.findIndex(t=>t.id===job.targetId);
        const object=job.kind.startsWith('pump')||job.kind==='rewire'?`ТРК №${(pump?.slot??Number(job.targetId.split('-').at(-1))-1)+1}`:`резервуар №${tankIndex+1}`;
        return `${object}: ${job.kind==='pump'||job.kind==='tank'?'строительство':job.kind==='rewire'?'подключение':'модернизация'} завершено`;
      };
      toast(completed.map(title).join(' · ')+'.','success');
    }
    constructionJobs.current=current;
  },[gameState.station.jobs]);
  const loadSlot=(slot:number)=>{
    const ok=engine.loadSlot(slot);
    if(ok){
      const loaded=engine.getState();
      lastTechnicalNotice.current=loaded.technical?.noticeId;
      constructionJobs.current=loaded.station.jobs??[];
      setGameState(loaded);
      setSceneKey(k=>k+1);
    }
    return ok;
  };
  const resetGame=()=>{
    engine.reset();
    resetControls();
    const state=engine.getState();
    lastTechnicalNotice.current=state.technical?.noticeId;
    constructionJobs.current=state.station.jobs??[];
    setGameState(state);
    setSceneKey(k=>k+1);
    toast('Новая игра начата.','success');
  };
  useLayoutEffect(()=>{interactionGate.transition();},[screen]);
  const tutorial=gameState.tutorial;
  const tutorialActive=!!tutorial&&!tutorial.disabled&&tutorial.startStep<9;
  const tutorialWaiting=tutorialActive&&(tutorial!.startStep>=6||tutorial!.startStep===3&&(gameState.station.jobs??[]).some(job=>job.kind==='pump'||job.kind==='tank'||job.kind==='rewire'));
  const tutorialSection=screen?.startsWith('pump-')?'pump':screen?.startsWith('slot-')?'slot':screen&&TUTORIAL_SECTIONS[screen]?screen:null;
  const contextReview=!!tutorial&&!tutorial.disabled&&!tutorialActive&&!!tutorialSection&&!tutorial.seenSections.includes(tutorialSection);
  useEffect(()=>{
    if(!tutorialActive)return;
    const selector=({1:'.tank-summary button, .tank-empty .panel-action',2:screen?.startsWith('slot-')?'.object-panel .panel-action':'',3:'.fuel-choice',4:'.delivery-sections',5:'.price-card-actions'} as Record<number,string>)[tutorial!.startStep];
    if(!selector)return;
    const target=document.querySelector<HTMLElement>(selector);
    target?.classList.add('tutorial-highlight');
    return()=>target?.classList.remove('tutorial-highlight');
  },[screen,tutorialActive,tutorial?.startStep]);
  useEffect(()=>{
    if(!tutorialActive||tutorialWaiting)return;
    const step=tutorial!.startStep;
    const guard=(event:MouseEvent)=>{
      const target=event.target as Element;
      if(target.closest('.tutorial-panel,.menu-trigger,.screen-header'))return;
      if(screen==='menu'||screen==='settings'||screen==='start')return;
      const button=target.closest('button');
      const allowed=step===1&&screen==='tank'?'.tank-summary button,.tank-empty button,.tank-modal':
        step===2&&screen?.startsWith('slot-')?'.object-panel button':
        step===3&&screen?.startsWith('pump-')?'.fuel-choice':
        step===4&&screen==='delivery'?'.supplier-grid,.delivery-sections,.order-steps':
        step===5&&screen==='price-sign'?'.price-card-actions':'';
      if(allowed&&target.closest(allowed))return;
      if(step===3&&screen?.startsWith('pump-')&&button&&/Переподключить каналы|Включить ТРК/.test(button.textContent??''))return;
      if(step===4&&screen==='delivery'&&button&&(button.textContent??'').includes('Заказать бензовоз'))return;
      event.preventDefault();event.stopImmediatePropagation();
    };
    document.addEventListener('click',guard,true);
    return()=>document.removeEventListener('click',guard,true);
  },[tutorialActive,tutorialWaiting,tutorial?.startStep,screen]);
  useEffect(()=>{useUiStore.getState().setInterfacePause((screen!==null&&!contextReview&&!tutorialWaiting)||(tutorialActive&&!tutorialWaiting));engine.setControls(manualPause||backgroundPause||useUiStore.getState().interfacePause,speed);},[manualPause,backgroundPause,interfacePause,screen,speed,contextReview,tutorialActive,tutorialWaiting]);
  useEffect(()=>{
    const onVisibility=()=>{const hidden=document.visibilityState==='hidden';const wasHidden=useUiStore.getState().backgroundPause;useUiStore.getState().setBackgroundPause(hidden);engine.setControls(useUiStore.getState().paused||hidden||useUiStore.getState().interfacePause,useUiStore.getState().speed);engine.resetClock();if(hidden)engine.save();else if(wasHidden){toast('Симуляция возобновлена после автопаузы');}};
    const onHide=()=>{useUiStore.getState().setBackgroundPause(true);engine.setControls(true,useUiStore.getState().speed);engine.save();};
    const onShow=()=>onVisibility();
    document.addEventListener('visibilitychange',onVisibility);window.addEventListener('pagehide',onHide);window.addEventListener('pageshow',onShow);
    if(document.visibilityState==='hidden')onVisibility();
    return()=>{document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('pagehide',onHide);window.removeEventListener('pageshow',onShow);};
  },[]);
  const clock=getClock(gameState.gameSeconds);
  const time=String(clock.hour).padStart(2,'0')+':'+String(clock.minute).padStart(2,'0');
  const prices=Object.fromEntries(FUEL_IDS.map((id)=>[id,gameState.station.fuels[id].retailKopeks])) as Record<FuelId,number>;
  const openSection=(name:string)=>{if(name==='Обзор')setScreen('overview');else if(name==='Цены')setScreen('price-sign');else if(name==='Конкуренты')setScreen('competitors');else if(name==='Техническая служба')setScreen('technical');else if(name==='Магазин'||name==='Закупки магазина')setScreen('shop');else if(name==='Кафе'||name==='Закупки кафе')setScreen('cafe');else if(name==='Настройки')setScreen('settings');};
  const objectId=screen!==null&&!['menu','overview','finances','competitors','technical','settings','start','shop','cafe'].includes(screen)?screen as ObjectId:null;
  return <div className="app-shell">
    <TopBar clock={clock} time={time} station={gameState.station} stats={gameState.stats} queueCount={gameState.queueIds.length} paused={manualPause} speed={speed} fuelOpen={fuelOpen}
      onPause={togglePause} onSpeed={cycleSpeed} onFuel={()=>setFuelOpen(v=>!v)} onFinance={()=>{setFuelOpen(false);setScreen('finances');}} onMenu={()=>{setFuelOpen(false);setScreen(current=>current==='menu'?null:'menu');}} />
    <main className="game-stage" aria-label="Территория АЗС">
      <StationCanvas key={sceneKey} resetCameraVersion={cameraVersion} stationName={gameState.station.name??'АЗС'} pumps={gameState.station.pumps} jobs={gameState.station.jobs??[]} tanks={gameState.station.tanks} deliveries={gameState.deliveries??[]} technical={gameState.technical!} stocks={Object.fromEntries(FUEL_IDS.map(id=>[id,gameState.station.fuels[id].stockMl])) as Record<FuelId,number>} gameSeconds={gameState.gameSeconds} prices={prices} engine={engine}
        onObject={setScreen} onVehicle={setSelectedVehicle} onTechnician={id=>{setSelectedTechnician(id);setScreen('technical');}} />
    </main>
    {screen==='start'&&<section className="full-screen" role="dialog" aria-label="Стартовый экран"><div className="start-content"><img src="/icon-app-192.png" alt="AZS Simulator" width="128" height="128" /><h1>AZS Simulator</h1><button className="panel-action" onClick={()=>setScreen(null)}>Продолжить игру</button><button className="panel-action" onClick={()=>{if(window.confirm('Начать новую игру? Текущий прогресс будет сброшен.')){resetGame();setScreen(null);}}}>Новая игра</button></div></section>}
    {screen==='menu'&&<GameMenu onClose={()=>setScreen(null)} onSection={openSection} onSaveSlot={slot=>engine.saveSlot(slot)} onLoadSlot={loadSlot} getSlot={slot=>engine.getSlot(slot)} onExit={()=>{engine.save();setScreen('start');}} onReset={resetGame} />}
    {screen==='settings'&&<GameMenu settings stationName={gameState.station.name??'АЗС'} tutorialEnabled={!!tutorial&&!tutorial.disabled} onTutorialEnabled={enabled=>engine.setTutorialEnabled(enabled)} onCameraReset={()=>setCameraVersion(n=>n+1)} onStationName={name=>{engine.setStationName(name);setGameState(engine.getState());toast('Название АЗС сохранено.','success');}} onBack={()=>setScreen('menu')} onClose={()=>setScreen(null)} onSection={openSection} onSaveSlot={slot=>engine.saveSlot(slot)} onLoadSlot={loadSlot} getSlot={slot=>engine.getSlot(slot)} onExit={()=>{engine.save();setScreen('start');}} onReset={resetGame} />}
    {screen==='overview'&&<OverviewPanel state={gameState} onClose={()=>setScreen(null)} onBack={()=>setScreen('menu')} />}
    {screen==='finances'&&<FinancePanel state={gameState} onClose={()=>setScreen(null)} onBack={()=>setScreen('menu')} />}
    {(screen==='shop'||screen==='cafe')&&<CommercePanel key={screen} venue={screen} state={gameState} engine={engine} refresh={()=>setGameState(engine.getState())} onClose={()=>setScreen(null)} onBack={()=>setScreen('menu')} onVenue={setScreen} />}
    {screen==='technical'&&<TechnicalPanel state={gameState} engine={engine} focusedId={selectedTechnician} refresh={()=>setGameState(engine.getState())} onClose={()=>{setSelectedTechnician(null);setScreen(null);}} onBack={()=>{setSelectedTechnician(null);setScreen('menu');}} />}
    {screen==='competitors'&&<CompetitorsPanel state={gameState} onClose={()=>setScreen(null)} onBack={()=>setScreen('menu')} />}
    {objectId&&<ObjectPanel key={objectId} id={objectId} state={gameState} prices={prices} vehicles={gameState.vehicles}
      onPrice={(fuel,kopeks)=>{engine.setRetailPrice(fuel,kopeks);setGameState(engine.getState());}}
      onBuildPump={(slot)=>{const ok=engine.buildPump(slot);setGameState(engine.getState());return ok;}}
      onUpgradePump={(id)=>{const ok=engine.upgradePump(id);setGameState(engine.getState());return ok;}}
      onSetPumpFuels={(id,fuels)=>{const ok=engine.setPumpFuels(id,fuels);setGameState(engine.getState());return ok;}}
      onBuildTank={(fuel)=>{const ok=engine.buildTank(fuel);setGameState(engine.getState());return ok;}}
      onUpgradeTank={(id)=>{const ok=engine.upgradeTank(id);setGameState(engine.getState());return ok;}}
      onDelivery={(supplier,cargo)=>{const ok=engine.orderTrip(supplier,cargo);setGameState(engine.getState());return ok;}}
      onSetPumpEnabled={(id,enabled)=>{const ok=engine.setPumpEnabled(id,enabled);setGameState(engine.getState());return ok;}}
      onCompetitors={()=>setScreen('competitors')}
      onTechnical={()=>setScreen('technical')} onCommerce={()=>setScreen('shop')}
      onSellPump={id=>{const ok=engine.sellPump(id);setGameState(engine.getState());return ok;}}
      onSellTank={id=>{const ok=engine.sellTank(id);setGameState(engine.getState());return ok;}}
      onBack={()=>setScreen('menu')} onClose={()=>setScreen(null)} />}
    {selectedVehicle!==null&&gameState.vehicles.some(v=>v.id===selectedVehicle)&&<VehiclePanel vehicle={gameState.vehicles.find(v=>v.id===selectedVehicle)!} fuelName={Object.fromEntries(FUEL_IDS.map(id=>[id,gameState.station.fuels[id].name])) as Record<FuelId,string>} prices={prices} customer={gameState.commerce?.customers[selectedVehicle]} onClose={()=>setSelectedVehicle(null)} />}
    {tutorial&&screen!=='start'&&<TutorialPanel progress={tutorial} section={tutorialSection} waiting={tutorialWaiting}
      onOpen={target=>setScreen(target==='slot-1'?(`slot-${Array.from({length:10},(_,i)=>i).find(slot=>!gameState.station.pumps.some(p=>p.slot===slot))??0}` as Screen):target==='pump-1'?(gameState.station.pumps[0]?.id??'slot-0') as Screen:target as Screen)}
      onContinue={()=>engine.continueTutorial()} onSkip={()=>engine.skipTutorialSection()} onDisable={()=>engine.setTutorialEnabled(false)} onDismiss={section=>engine.markTutorialSection(section)} />}
    <Toast /><UpdateNotice />
  </div>;
}
