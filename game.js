'use strict';
const $=id=>document.getElementById(id);
const input={nitro:false,rear:false,orbitLeft:false,orbitRight:false,gas:false,brake:false,left:false,right:false,hand:false,shiftUp:false,shiftDown:false,clutch:false};
const bindings={KeyW:'gas',ArrowUp:'gas',KeyS:'brake',ArrowDown:'brake',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',Space:'hand'};
let queuedShift='',shiftSerial=0;
let cameraMotion=new CameraFX.Feed();
const held=new Set();
const readSaved=(key,fallback)=>{try{return localStorage.getItem('sundown.'+key)??fallback}catch{return fallback}};
const save=(key,value)=>{try{localStorage.setItem('sundown.'+key,value)}catch{}};
let state='menu',mode='roam',renderer=null,car=newCar(),traffic=[],cam=0,camera=null;
let elapsed=0,gateIndex=0,simTime=0,lastFrame=0,accumulator=0,toastUntil=0,mapAt=0,frameId=0;
let audio=null,sound=readSaved('sound','on')==='on',panel='',soundWarm=false;
const map=$('map').getContext('2d');
const formatTime=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+'.'+Math.floor((t%1)*10);
let loadedMap=null,frameDeadline=null,renderedAt=0;
const frameMetrics=new RuntimeMetrics.FrameMetrics();
let previous={...car},raceStarted=false,clockBank=0,activeSince=null,preferSoftware=false;
const fixedStep=1/120;
const poseFields=['x','z','yaw','roll','pitch','heave','wheelAngle','wheelSpin','rearSpin'];
let soloDaySeconds=0;
let lastVisitedRegion='';
const smoke=new TireSmoke($('tireSmoke'));
function bestKey(){return (DriveEvents.type==='time'?'best.':'event.'+DriveEvents.type+'.')+settings.map+'.'+(settings.map==='japan'?settings.course+'.':'')+settings.weather+(selectedModel==='vermilion'?'':'.'+selectedModel)}
function personalBest(){
  const legacy=DriveEvents.type==='time'&&selectedModel==='vermilion'&&settings.map==='solana'&&settings.weather==='summer'?readSaved('best',0):0;
  const best=Number(readSaved(bestKey(),legacy));return Number.isFinite(best)&&best>0?best:0;
}
function resetTiming(){lastFrame=0;frameDeadline=null;renderedAt=0;frameMetrics.reset();accumulator=0;previous={...car}}
function raceTime(now){return clockBank+(activeSince===null?0:Math.max(0,now-activeSince)/1000)}
function lostGraphics(event){
  event?.preventDefault?.();
  if(state==='replay')DriveEvents.returnLive();
  renderer?.japanStream?.dispose();
  preferSoftware=true;renderer=null;loadedMap=null;toMenu();
  $('failure').textContent='Graphics were interrupted. Press Start engine to resume in compatibility mode.';
}
const effects=new DriveWeatherFX($('weatherLayer'));
const mouseView=typeof ChaseLook==='function'?new ChaseLook($('scene'),()=>state==='drive'&&(cam<=1||cam===4||cam===6)&&!input.rear,()=>cam===4||cam===6):null;
let skyState=new DriveClimate();
function unlockSound(){if(!sound)return;try{if(!audio)audio=new MotorAudio();if(audio.ctx.state==='suspended')audio.ctx.resume().catch(()=>{});soundWarm=true}catch{soundWarm=false}}
function syncSound(){
  document.querySelectorAll('[data-sound]').forEach(b=>{
    const label=sound?'Turn sound off':'Turn sound on';b.title=label;b.setAttribute('aria-label',label);
    b.querySelector('use').setAttribute('href',sound?'#speaker':'#muted');
  });
}
function toggleSound(){sound=!sound;save('sound',sound?'on':'off');syncSound();if(sound)unlockSound();audio?.tick(car.speed,false,sound&&state==='drive')}
function reconcile(){
  const active=new Set([...held].map(code=>bindings[code]));
  for(const k of Object.keys(input))input[k]=active.has(k);
}
function clearInput(){if(typeof mouseView!=='undefined')mouseView?.reset();queuedShift='';held.clear();Mobile.clear();reconcile()}
function notify(message,ms=1600){$('toast').textContent=message;$('toast').classList.add('show');toastUntil=performance.now()+ms}
function selectMode(value){
  mode=value;document.querySelectorAll('[data-mode]').forEach(b=>{const on=b.dataset.mode===mode;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on))});
  const best=personalBest();
  $('startLabel').textContent=mode==='friends'?'Open room menu':'Start engine';
  $('description').textContent=mode==='friends'?'Drive together in a room for up to four friends.':(settings.map==='summit'?'Explore the alpine roads at your own pace.':'Explore the city at your own pace.');
  if(settings.map==='japan'){
    const place=Japan.stops.find(r=>r.id===settings.destination);
    $('regionName').textContent=(mode==='trial'?DriveEvents.title:mode==='friends'?'Shibuya · Tokyo':place.id==='tokyo'?'Shibuya · Tokyo':place.name).toUpperCase();
    if(mode==='roam')$('description').textContent='Explore ten regions from Tokyo to the Snow Alps.';
  }
  if(mode==='trial'){
    const route=settings.map==='japan'?JapanAtlas.courseNames[settings.course]:maps[settings.map].name;
    const score=Number(readSaved('score.'+bestKey(),0));
    const record=DriveEvents.type==='drift'?(score?score+' pts':''):(best?formatTime(best):'');
    $('description').textContent=DriveEvents.title+' · '+route+(record?' · Best '+record:'');
  }
}
function closePanel(){if(panel==='controls')Mobile.dismiss();if(panel==='friends')++roomAttempt;if($('dialog').open)$('dialog').close();panel=''}
function showPanel(name,title,body,actions){
  if(panel==='controls'&&name!=='controls')Mobile.dismiss();
  panel=name;$('dialog').dataset.panel=name;$('panelTitle').textContent=title;$('panelBody').innerHTML=body;$('panelActions').replaceChildren();
  for(const [label,action] of actions){
    const b=document.createElement('button');b.textContent=label;b.onclick=action;$('panelActions').append(b);
  }
  if(!$('dialog').open)$('dialog').showModal();
  $('panelActions').firstElementChild?.focus({preventScroll:true});
  $('dialog').scrollTop=0;
}
function controls(){
  const rows=[...Object.entries(Driver.labels).map(([k,name])=>[name,Driver.pretty(Driver.keys[k])]),['Indicators','Z / X'],['Change camera','C'],['Headlamps','L · Auto / On / Off'],['Wipers','K · Auto / Low / High / Off'],['Vehicle tuning','T'],['Telemetry','V'],['Gamepad','Left stick · RT gas · LT brake · A handbrake · LB/RB shift · X clutch'],['Chase free-look','Drag with left mouse · release to center'],['Look','Right stick to orbit · click to look back'],['Boost button',({1:'B / Circle',3:'Y / Triangle',8:'View / Select',10:'Left stick'})[Driver.prefs.boostButton]],['Pause','Esc / P']];
  if(settings.map==='japan')rows.splice(5,0,['Japan map','M / Tap minimap']);
  showPanel('controls','Controls',Mobile.content()+'<details class="mc-guide"><summary>Keyboard and controller guide</summary><p>Hold nitro with the throttle above 5.4 km/h for an instant +40 km/h, then keep holding for extra power. Speed limits still apply. To rearm the jump, release nitro for half a second and slow to your pre-boost speed. Tapping only resumes extra power. A full tank lasts 7 seconds and recharges in 5.</p><p>Drag the scene in Cockpit or Dashboard to glance at the side mirrors. In the Supra cockpit, drag down and right to see the original gear lever. Release to look ahead.</p><p>Shift down through neutral to reverse manually. Hold the clutch when changing gear in clutch mode.</p><dl>'+rows.map(([a,b])=>'<dt>'+a+'</dt><dd>'+b+'</dd>').join('')+'</dl></details>',[['Driver setup',Driver.open],['Back',backFromDialog]]);
  Mobile.bind();
}
function backFromDialog(){
  if(panel==='cameraFX'){Mobile.settingsMenu();return}
  if((panel==='preferences'||panel==='driver'||panel==='setup'||panel==='controls'||panel==='tuning')&&state==='paused'){pauseMenu();return}
  if(state==='finished'){toMenu();return}
  closePanel();if(state==='paused')resume();
}
function pauseMenu(){
  if(state==='drive'){clockBank=raceTime(performance.now());activeSince=null;elapsed=clockBank}
  state='paused';stopClock();clearInput();Mobile.leave();audio?.tick(0,false,false);
  showPanel('pause','Paused',mode==='trial'?'<p>Checkpoint '+(gateIndex+1)+' of '+world.gates.length+' · '+formatTime(elapsed)+'</p>':room?'<p>Friends · Room '+room.code+' · '+room.count+' / 4 drivers</p>':'<p>Free roam · '+maps[settings.map].name+'</p>',[
    ['Resume drive',resume],['Career & pit service',()=>Progression.openCareer(car,pauseMenu)],['Settings',Mobile.settingsMenu],...DriveEvents.actions(),...(world.id==='japan'?[['Japan map',JapanAtlas.open]]:[]),['Driver setup',Driver.open],['Vehicle tuning',tuneCar],...(room?[['Copy invite link',shareRoom]]:[['Drive setup',()=>openSetup('graphics')]]),['Recover vehicle',()=>{recover();resume()}],['Controls',controls],[sound?'Mute sound':'Enable sound',()=>{toggleSound();pauseMenu()}],[room?'Leave room':'Title screen',toMenu]
  ]);
}
function resume(){closePanel();state='drive';Mobile.refresh(true);resetTiming();if(raceStarted)activeSince=performance.now();unlockSound();schedule()}
function toMenu(){
  PhysicsUI.onMenu();leaveFriends();smoke.reset();$('tireSmoke').hidden=true;closePanel();state='menu';clearInput();Mobile.leave();audio?.tick(0,false,false);
  stopClock();$('weatherLayer').hidden=true;$('hud').hidden=true;$('menu').hidden=false;selectMode(mode);$('start').focus();
}
function recover(){
  if(!Recovery.inPlace(car,traffic)){notify('Space blocked · try again when clear');return}
  clearInput();
  if(renderer.japanStream)renderer.japanStream.lastTracks=[];
  previous={...car};camera=null;cameraMotion.reset();smoke.reset();notify('Vehicle upright');
}

function changeCamera(){
  const cycle=[0,1,4,6,2,3];cam=cycle[(cycle.indexOf(cam)+1)%cycle.length];
  notify(['Chase near','Chase far','Hood','Bumper','Cockpit','','Dashboard'][cam]+' camera');
}
function tuneCar(){
  // Keep a race from running away while a full-screen tuning dialog has
  // keyboard focus. Free roam still supports tuning on a moving car.
  if(mode==='trial'&&state==='drive')pauseMenu();
  const active=state==='drive'||state==='paused';
  clearInput();
  PhysicsUI.openTune(active?car.model:selectedModel,active?car:null,state==='paused'?pauseMenu:closePanel);
}
// Standard gamepads supply graduated pedal force; the keyboard and touch retain
// their familiar controls. Sampling once per physics batch isolates rendering.
function drivingInput(){
  const base={...input};
  if(queuedShift){base[queuedShift]=true;base.shiftTap=++shiftSerial}
  const out=Driver.sample(base);
  if(Mobile.active&&!held.size&&(out.analogSteer||out.gas||out.brake||out.nitro||out.hand||out.clutch||out.orbit||out.rear||out.shiftUp||out.shiftDown)&&!queuedShift)Mobile.keyboard();
  return out;
}
function start(){
  if(state!=='menu'&&state!=='finished')return;
  if(mode==='friends'&&!room){openFriends();return}
  closePanel();Mobile.begin();state='loading';unlockSound();$('failure').textContent='';$('start').disabled=true;$('startLabel').textContent='Starting…';
  // Let the button paint before creating the GPU buffers.
  requestAnimationFrame(()=>requestAnimationFrame(async()=>{
    try{
      if(!renderer){
        let next;
        if(!preferSoftware){try{next=new Renderer($('scene'))}catch(err){console.warn('Using software renderer',err);preferSoftware=true}}
        if(!next){
          const old=$('scene'),canvas=old.cloneNode(false);old.replaceWith(canvas);
          next=new SoftwareRenderer(canvas);
        }
        next.gate=next.upload(buildGate());
        next.vehicles=['#597a86','#e3d8b5','#384953','#9b554e'].map(c=>next.upload(buildCar(c,true)));
        renderer=next;loadedMap=null;
      }
      // Fetch before starting the clock. Rooms also need the road LOD
      // for drivers who join after we have spawned.
      if(selectedModel==='supra'||room){
        const target=renderer;
        await SupraAsset.prepare(target,selectedModel==='supra');
        if(state!=='loading'||target!==renderer)return;
      }
      Object.assign(renderer,raceMeshes(renderer,selectedModel));renderer.configure(settings);
      if(loadedMap!==settings.map){
        renderer.japanStream?.dispose();renderer.panorama=null;
        world=loadWorld(settings.map);const builder=new MeshBuilder(true);buildGround(builder);
        const newMesh=renderer.upload(builder);
        if(renderer.world)renderer.releaseMesh(renderer.world);
        if(renderer.landmarkProxy)renderer.releaseMesh(renderer.landmarkProxy);
        if(renderer.landmarkGlass)renderer.releaseMesh(renderer.landmarkGlass);
        renderer.landmarkProxy=null;renderer.landmarkGlass=null;
        if(world.id==='solana'){
          const cpu=renderer instanceof SoftwareRenderer;
          const {opaque,glass}=buildMeridianProxy(cpu);
          if(cpu){
            newMesh.push(...renderer.upload(opaque));
            renderer.landmarkGlass=renderer.upload(glass);
          }else renderer.landmarkProxy=renderer.upload(opaque);
        }
        renderer.world=newMesh;renderer.invalidateWorld();loadedMap=settings.map;
      }
      const japan=world.id==='japan';
      const atlasButton=$('map').parentElement;
      atlasButton.classList.toggle('jp-open',japan);
      if(japan){
        atlasButton.setAttribute('role','button');atlasButton.setAttribute('aria-label','Japan map');atlasButton.tabIndex=0;
        const race=Japan.courses[settings.course];
        world.gates=race.gates;world.trialRoute=race.trialRoute;
        for(const gate of world.gates)gate.y=world.terrainHeight(gate.x,gate.z);
        world.spawn=Japan.spawnFor(world,room?'tokyo':settings.destination,mode==='trial'?settings.course:null);
        renderer.japanStream??=new JapanStream(renderer,world);
      }else{
        atlasButton.removeAttribute('role');atlasButton.removeAttribute('aria-label');atlasButton.removeAttribute('tabindex');
      }
      DriveEvents.init();friends=[];
      soloDaySeconds=0;car=newCar(selectedModel,{...PhysicsUI.options(),...Driver.prefs,...Progression.vehicleOptions(selectedModel)});car.paint=carPaint(selectedModel);traffic=room||DriveEvents.rivals.length?[]:makeTraffic();
      lastVisitedRegion=world.id==='japan'?Japan.regionAt(car.x,car.z).id:'';
      Progression.visit?.(world.id==='japan'?lastVisitedRegion:world.id);
      for(const other of DriveEvents.rivals)raceMeshes(renderer,other.model);
      if(room){car.z+=(room.seat-1)*6.2;updateRoomBadge()}
      if(japan){
        const initialTime=room?(performance.now()-room.solarStart)/1000:0;
        renderer.panorama=null;
        renderer.japanStream.update(car,Japan.climate(car.x,car.z,initialTime,settings.weather),daylightAt(initialTime),true);
        if(renderer.gl&&renderer.snowScene!==world)renderer.prepareSnow();
        if(!renderer.gl&&renderer.snowScene!==world){renderer.snowLanes=driveSnowLanes(world);renderer.snowScene=world}
      }
      smoke.reset();effects.reset();skyState=new DriveClimate();$('tireSmoke').hidden=false;camera=null;cameraMotion=new CameraFX.Feed();cam=0;elapsed=0;simTime=0;gateIndex=0;
      raceStarted=false;clockBank=0;activeSince=null;clearInput();resetTiming();
      state='drive';PhysicsUI.onDrive();$('hud').hidden=false;$('menu').hidden=true;$('trialHud').hidden=mode!=='trial';mapAt=0;Mobile.refresh();
      $('frameStats').textContent=settings.fps+' FPS target';
      if(room)syncFriends(room);
      notify(room?'Room '+room.code+' · tap the code to copy an invite':mode==='trial'?'Accelerate to start the timer':world.districtAt(car.x,car.z)+' · '+maps[settings.map].name,2100);schedule();
    }catch(error){
      console.error(error);toMenu();
      $('failure').textContent=error.supra?'Supra assets could not load. Check the extracted game folder or reload and retry.':error.message?.includes('WebGL 2')?error.message:'The 3D scene could not start. Try reloading with browser graphics acceleration enabled.';
    }finally{$('start').disabled=false;$('startLabel').textContent=mode==='friends'?'Open room menu':'Start engine'}
  }));
}
function complete(){
  state='finished';clearInput();Mobile.leave();audio?.tick(0,false,false);
  const best=personalBest(),record=!best||elapsed<best;if(record)save(bestKey(),elapsed);
  const earned=Progression.awardRun({record,clean:Object.values(car.damage).every(value=>value<.08),won:DriveEvents.won(),region:world.id==='japan'?Japan.regionAt(car.x,car.z).id:world.id,map:settings.map,weather:settings.weather,model:selectedModel,time:elapsed,event:DriveEvents.type});
  showPanel('result','Run complete',DriveEvents.finishRun(record)+'<p>All '+world.gates.length+' gates cleared in '+maps[settings.map].name+'.</p><p>Career reward · '+earned+' credits</p><dl><dt>Your time</dt><dd>'+formatTime(elapsed)+'</dd><dt>Personal best</dt><dd>'+formatTime(record?elapsed:best)+'</dd></dl>',[['Race again',start],['Career & upgrades',()=>Progression.openCareer(null,()=>{toMenu()})],...DriveEvents.actions(),['Free roam',()=>{selectMode('roam');start()}],['Title screen',toMenu]]);
}
function checkGate(prev,stepEnd){
  const g=world.gates[gateIndex],sin=Math.sin(g.yaw),cos=Math.cos(g.yaw);
  const start=sin*(prev.x-g.x)+cos*(prev.z-g.z),end=sin*(car.x-g.x)+cos*(car.z-g.z);
  if(start<0||end>0||start-end<1e-7)return;
  const t=start/(start-end),x=prev.x+(car.x-prev.x)*t-g.x,z=prev.z+(car.z-prev.z)*t-g.z;
  if(Math.abs(cos*x-sin*z)>5.45)return;
  gateIndex++;if(gateIndex===world.gates.length){
    // A slow render may contain many physics ticks. Stop at the actual
    // crossing instead of charging the rest of the batch to the driver.
    elapsed=Math.max(0,stepEnd-(1-t)*fixedStep);
    complete();
  }else notify('Gate '+gateIndex+' cleared',1000);
}
function drawMap(){
  const c=map,w=320,h=240,zoom=world.id==='japan'?.47:.90,px=x=>(x-car.x)*zoom+w*.5,pz=z=>(z-car.z)*zoom+h*.55;
  c.fillStyle=world.id==='summit'?'#354c3d':'#354143';c.fillRect(0,0,w,h);
  if(world.id==='solana'){
    c.fillStyle='#356b76';c.fillRect(0,0,Math.max(0,px(-47)),h);
    c.fillStyle='#8a9586';c.fillRect(px(-47),0,21*zoom,h);c.fillStyle='#5b756d';c.fillRect(px(-26),0,15*zoom,h);
  }
  if(world.id==='japan'){
    c.fillStyle='#35534a';c.fillRect(0,0,w,h);
    c.fillStyle='#23546a';c.fillRect(0,pz(1140),w,Math.max(0,h-pz(1140)));
    c.fillStyle='#35534a';c.beginPath();c.ellipse(px(1210),pz(1670),515*zoom,319*zoom,0,0,Math.PI*2);c.fill();
  }
  c.lineCap='round';c.lineJoin='round';c.strokeStyle='#82898b';c.lineWidth=world.id==='summit'?6:8;
  c.beginPath();for(const road of world.roads)road.forEach(([x,z],i)=>i?c.lineTo(px(x),pz(z)):c.moveTo(px(x),pz(z)));c.stroke();
  if(world.id==='solana'){
    const mx=px(meridianLot.x),mz=pz(meridianLot.z);
    c.fillStyle='#be866c';c.fillRect(mx-6,mz-9,12,18);
    c.font='bold 12px system-ui';c.fillStyle='#fff0d8';c.fillText('Meridian',mx+10,mz+4);
  }
  if(mode==='trial'&&gateIndex<world.gates.length){
    c.strokeStyle='#ffc782';c.lineWidth=2.7;c.beginPath();world.trialRoute.forEach(([x,z],i)=>i?c.lineTo(px(x),pz(z)):c.moveTo(px(x),pz(z)));c.stroke();
    const g=world.gates[gateIndex],x=Math.max(10,Math.min(w-10,px(g.x))),y=Math.max(10,Math.min(h-10,pz(g.z)));
    c.beginPath();c.arc(x,y,7,0,Math.PI*2);c.fillStyle='#ffad62';c.fill();c.strokeStyle='#fff0cd';c.stroke();
  }
  if(mode==='roam')for(const g of DriveEvents.traps){
    const x=px(g.x),y=pz(g.z);
    c.fillStyle='#f7d660';c.fillRect(x-4,y-3,8,6);c.fillStyle='#413923';c.fillRect(x-1,y-1,2,2);
  }
  for(const friend of friends){
    const x=px(friend.x),y=pz(friend.z);
    c.fillStyle=friendColors[friend.id-1];c.strokeStyle='#152026';c.lineWidth=2;
    c.beginPath();c.arc(Math.max(5,Math.min(w-5,x)),Math.max(5,Math.min(h-5,y)),5,0,2*Math.PI);c.fill();c.stroke();
  }
  c.save();c.translate(w/2,h*.55);c.rotate(-car.yaw);c.fillStyle='#fff4d9';c.strokeStyle='#193433';c.lineWidth=2.8;
  c.beginPath();c.moveTo(0,-10);c.lineTo(7,8);c.lineTo(0,5);c.lineTo(-7,8);c.closePath();c.fill();c.stroke();c.restore();
}
function updateHud(now){
  Mobile.display();
  $('recoverVehicle').hidden=!Recovery.tipped(car)||Mobile.hasRecovery();
  const n=Nitro.tank(car),pct=Math.min(n.units===Nitro.max?100:99,Math.round(100*n.units/Nitro.max));
  const tag=n.units===0?'empty':n.active?'active':n.units===Nitro.max?'ready':'charging';
  const box=$('nitro');
  if(box.dataset.state!==tag)box.dataset.state=tag;
  const label=n.active&&n.jump>=.5&&n.run<216?'Boost +'+Math.round(n.jump):
    n.locked&&n.units?(n.units===Nitro.max?'Release':'Refilling'):({ready:n.armed?'Nitro ready':'Power only',active:'Boost',empty:'Empty',charging:'Charging'})[tag];
  if($('nitroState').textContent!==label)$('nitroState').textContent=label;
  const key=Driver.pretty(Driver.keys.nitro);
  if($('nitroKey').textContent!==key)$('nitroKey').textContent=key;
  if($('nitroPct').textContent!==pct+'%')$('nitroPct').textContent=pct+'%';
  $('nitroFill').style.transform='scaleX('+n.units/Nitro.max+')';
  const speed=Math.round(Math.hypot(car.vx,car.vz)*3.6),gear=car.power.gear;
  $('assistReadout').textContent=[car.options.gearbox!=='auto'?'M':'',car.power.cut>.06?'TCS':'',Math.abs(car.power.esc)>.03?'ESC':'',car.wheels.some(w=>w.absActive)?'ABS':'',car.indicator<0?'◀':car.indicator>0?'▶':''].filter(Boolean).join(' · ');
  $('speed').textContent=speed;$('gear').textContent=car.ignitionOff?'OFF':gear<0?'R':gear||'N';$('rev').style.width=car.ignitionOff?'0%':Math.min(100,100*car.power.rpm/car.preset.engine.redlineRPM)+'%';
  if(mode==='trial'){$('time').textContent=formatTime(elapsed);const target=world.gates[Math.min(gateIndex,world.gates.length-1)];
    const distance=Math.round(Math.hypot(target.x-car.x,target.z-car.z));
    const delta=Math.atan2(car.x-target.x,car.z-target.z)-car.yaw;
    const arrow=Math.cos(delta)<-.25?'↶':Math.abs(Math.sin(delta))<.24?'↑':Math.sin(delta)>0?'↖':'↗';
    $('checkpoints').textContent=(gateIndex===world.gates.length-1?'Finish':'Gate '+(gateIndex+1)+'/'+world.gates.length)+' · '+arrow+' '+distance+' m  '+DriveEvents.status()}
  if(now>=mapAt){
    drawMap();mapAt=now+64;
    $('streetName').textContent=world.districtAt(car.x,car.z);
  }
  if(now>toastUntil)$('toast').classList.remove('show');
}
// Some embedded browsers provide a throttled display callback even while
// visible. A single cancellable timer keeps CPU drawing and input progressing
// in those windows. Never let two clocks advance the same simulation step.
let fallbackTimer=0;
function stopClock(){
  if(frameId)cancelAnimationFrame(frameId);
  clearTimeout(fallbackTimer);fallbackTimer=0;frameId=0;
}
function schedule(){
  if(frameId||state!=='drive'||document.hidden)return;
  frameId=requestAnimationFrame(stamp=>{
    clearTimeout(fallbackTimer);fallbackTimer=0;frame(Math.max(lastFrame,stamp));
  });
  if(renderer instanceof SoftwareRenderer){
    const wait=Math.max(9,(frameDeadline??performance.now())-performance.now()+4);
    fallbackTimer=setTimeout(()=>{
      if(document.hidden||state!=='drive')return;
      cancelAnimationFrame(frameId);fallbackTimer=0;frame(performance.now());
    },wait);
  }
}
function frame(now){
  frameId=0;if(state!=='drive')return;
  const delta=lastFrame?Math.max(0,(now-lastFrame)/1000):0;lastFrame=now;
  soloDaySeconds+=delta;
  // A heavily throttled tab must not bank seconds of stale control input.
  accumulator=Math.min(accumulator+delta,24*fixedStep);
  const sampled=panel==='tuning'?{}:drivingInput();
  let controls=Mobile.read(sampled,0);
  const wakeVehicles=room?friends:DriveEvents.rivals.length?DriveEvents.rivals:traffic;
  let batch=0;
  if(mode==='trial'&&!raceStarted&&(controls.gas>0||controls.brake>0)){raceStarted=true;activeSince=now}
  if(raceStarted)elapsed=raceTime(now);
  const japan=world.id==='japan',roomTime=room?(now-room.solarStart)/1000:null;
  const updateStarted=performance.now();
  while(accumulator+1e-9>=fixedStep&&state==='drive'&&batch++<24){
    queuedShift='';
    controls=Mobile.read(sampled,fixedStep);
    const roadWeather=skyState.sample(world,car,roomTime??simTime,settings.weather,fixedStep);
    // Only the pose participates in interpolation and crossing tests.
    for(const k of poseFields)previous[k]=car[k];
    trafficStep(traffic,car,fixedStep);drive(car,controls,traffic,fixedStep,roadWeather,wakeVehicles);simTime=car.tick*VehicleDynamics.stepSize;
    if(japan){
      const region=Japan.regionAt(car.x,car.z).id;
      if(region!==lastVisitedRegion){lastVisitedRegion=region;Progression.visit(region)}
    }
    const stepEnd=Math.max(0,elapsed-Math.max(0,accumulator-fixedStep));
    const tapeTime=room?null:mode==='trial'?(raceStarted?stepEnd:null):simTime;
    cameraMotion.sample(car,world,fixedStep,roadWeather,tapeTime);
    effects.cabin?.step(car,fixedStep);
    DriveEvents.tick(car,fixedStep,roadWeather,stepEnd);
    if(raceStarted)checkGate(previous,stepEnd);
    accumulator=Math.max(0,accumulator-fixedStep);
  }
  frameMetrics.addUpdate(performance.now()-updateStarted);
  if(state!=='drive')return;
  const interval=1000/settings.fps;
  if(frameDeadline===null)frameDeadline=now;
  if(now+.5>=frameDeadline){
    frameDeadline+=interval*Math.max(1,Math.floor((now+.5-frameDeadline)/interval)+1);
    const dt=renderedAt?Math.max(.001,(now-renderedAt)/1000):interval/1000;renderedAt=now;
    const alpha=Math.min(1,accumulator/fixedStep),pose={...car,driverAngle:effects.cabin?.angle,selectorPose:effects.cabin?.lever};
    if(car.ignitionOff)pose.power={...car.power,rpm:0,powerKW:0,torqueNm:0,boostKPa:0};
    for(const key of poseFields)pose[key]=previous[key]+(car[key]-previous[key])*alpha;
    const renderStarted=performance.now();
    try{
      const daylight=daylightAt(room?(now-room.solarStart)/1000:soloDaySeconds);
      const climate=skyState.current||skyState.sample(world,pose,roomTime??simTime,settings.weather,0);
      if(japan)renderer.japanStream.update(pose,climate,daylight);
      const clock=driveClockLabel(daylight.hour);if($('worldClock').textContent!==clock)$('worldClock').textContent=clock;
      friends=room?friendPoses(now,dt):DriveEvents.cars(elapsed);
      const orbit=(+!!controls.orbitRight)-(+!!controls.orbitLeft)+(controls.orbit||0);
      if(camera&&camera.mode!==(controls.rear?0:cam))mouseView?.reset();
      camera=DriveView.update(camera,pose,world,controls.rear?0:cam,dt,{...Driver.prefs,...mouseView?.read(dt),orbit,rear:controls.rear,motion:cameraMotion.motion});
      effects.update(Math.min(dt,.1),camera,pose,climate,daylight,settings.quality);
      renderer.effects=effects;
      renderer.weather=climate.weather;
      renderer.adapt(dt);renderer.frame(pose,traffic,camera,mode==='trial'?world.gates[gateIndex]:null,simTime,friends,daylight);
      smoke.frame(dt,camera,{...pose,sprayDepth:effects.film.depth,throttle:controls.gas,handbrake:controls.hand},friends,climate?.weather||settings.weather);
      effects.draw(renderer);Driver.rumble(car,now);updateHud(now);PhysicsUI.update(car.ignitionOff?pose:car,now);
    }catch(error){console.error(error);lostGraphics();return}
    const heap=performance.memory?.usedJSHeapSize;
    const report=frameMetrics.sample(performance.now()-renderStarted,now,heap);
    if(report){
      const c=$('scene');
      $('frameStats').textContent=RuntimeMetrics.format(report)+' · '+c.width+'×'+c.height+
        (renderer instanceof SoftwareRenderer?' · CPU':'');
    }
    if(soundWarm&&sound){
      // A suspended or unavailable audio device must never stop input/rendering.
      try{audio.tick(car.speed,controls.gas,true,camera,pose,room||DriveEvents.rivals.length?friends:traffic,effects.air,effects.glass.rate)}
      catch(err){soundWarm=false;audio.volume.gain.value=0;console.warn('Audio interrupted',err)}
    }
  }
  schedule();
}
document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openSetup(b.dataset.open));
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{selectMode(b.dataset.mode);if(mode==='trial')DriveEvents.choose();if(mode==='friends')openFriends()});
document.querySelectorAll('[data-sound]').forEach(b=>b.onclick=toggleSound);
for(const b of document.querySelectorAll('[data-full]')){
  if(!document.fullscreenEnabled){b.hidden=true;continue}
  b.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{}};
  document.addEventListener('fullscreenchange',()=>{const label=document.fullscreenElement?'Exit fullscreen':'Enter fullscreen';b.title=label;b.setAttribute('aria-label',label)});
}
$('recoverVehicle').onclick=recover;
for(const key of ['lightMode','wiperMode'])$(key).onclick=()=>effects.cycle(key);
$('tuneMenu').onclick=tuneCar;$('diagnosticsBtn').onclick=()=>PhysicsUI.toggleHud();$('start').onclick=start;$('help').onclick=controls;$('camBtn').onclick=changeCamera;$('pauseBtn').onclick=pauseMenu;$('closeDialog').onclick=backFromDialog;
$('careerMenu').onclick=()=>Progression.openCareer(null,backFromDialog);
$('dialog').addEventListener('cancel',e=>{e.preventDefault();backFromDialog()});
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||$('layoutEditor').open)return;
  if(state==='replay'&&e.code==='Escape'){e.preventDefault();DriveEvents.returnLive();return}
  if(state==='drive'){
    if($('dialog').open)return;
    if(bindings[e.code]||['KeyX','KeyZ','KeyL','KeyK','KeyC'].includes(e.code))Mobile.keyboard();
    if(car.ignitionOff&&bindings[e.code]==='gas'&&!e.repeat)Mobile.ignition();
    if(!e.repeat&&e.code==='KeyM'&&world.id==='japan'){e.preventDefault();JapanAtlas.open();return}
    if(!e.repeat&&e.code==='KeyT'){tuneCar();return}
    if(!e.repeat&&e.code==='KeyV'){PhysicsUI.toggleHud();return}
    if(bindings[e.code]){if(!e.repeat&&bindings[e.code].startsWith('shift'))queuedShift=bindings[e.code];e.preventDefault();held.add(e.code);reconcile()}
    if(e.repeat)return;
    if(e.code==='KeyZ'||e.code==='KeyX')Mobile.signal(e.code==='KeyZ'?-1:1);
    if(e.code==='KeyL')effects.cycle('lightMode');if(e.code==='KeyK')effects.cycle('wiperMode');
    if(e.code==='KeyC')changeCamera();if(bindings[e.code]==='recover')recover();
    if(e.code==='Escape'||e.code==='KeyP'){e.preventDefault();pauseMenu()}
  }else if(state==='menu'&&!$('dialog').open&&e.code==='Enter'&&!e.repeat&&(document.activeElement===document.body||document.activeElement===$('start'))){e.preventDefault();start()}
  else if(state==='paused'&&panel==='pause'&&e.code==='KeyP'&&!e.repeat){e.preventDefault();resume()}
});
document.addEventListener('keyup',e=>{held.delete(e.code);reconcile()});
function focusLost(){
  if(panel==='controls'&&!document.hidden)return; // A system permission sheet may temporarily take focus.
  clearInput();Mobile.leave();
  if(state==='replay')DriveEvents.returnLive();
  else if(state==='drive')pauseMenu();
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)focusLost()});window.addEventListener('blur',focusLost);
$('scene').addEventListener('webglcontextlost',lostGraphics);
$('map').parentElement.onclick=JapanAtlas.open;
$('map').parentElement.onkeydown=e=>{if(e.code==='Enter'||e.code==='Space'){e.preventDefault();JapanAtlas.open()}};
$('garage').onclick=openGarage;$('roomHud').onclick=shareRoom;$('carValue').textContent=garageCars[selectedModel].name;
Driver.init();CameraSettings.init();Mobile.init();syncSound();syncSetupMenu();selectMode(inviteCode()?'friends':mode);if(inviteCode())openFriends();
