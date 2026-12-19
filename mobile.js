'use strict';
// Permission is requested only from a user gesture. Orientation is preferred,
// with gravity from DeviceMotion as an independent fallback. No sensor data
// goes into settings, multiplayer updates or telemetry.
class MotionInput {
  constructor(env,clock,changed){
    this.env=env;this.clock=clock;this.changed=changed;
    this.tilt=new MobileKit.Tilt();this.status='idle';this.epoch=0;
    this.orientation=e=>this.accept(this.tilt.orientation(e,this.angle(),clock()));
    this.motion=e=>this.accept(this.tilt.motion(e,this.angle(),clock()));
    this.rotate=()=>{this.neutral=null;if(this.listening){this.tilt.reset();this.set('waiting')}};
  }
  angle(){
    const a=this.env.screen?.orientation?.angle;
    return Number.isFinite(a)?a:(Number(this.env.orientation)||0);
  }
  set(s){if(this.status!==s){this.status=s;this.changed()}}
  accept(ok){
    if(!ok)return;
    const t=this.tilt,n=this.neutral;
    if(n&&n.angle!==t.angle)this.neutral=null;
    if(this.status!=='ready'&&n&&n.angle===t.angle&&n.source===t.source)t.zero=n.zero;
    this.set('ready');
  }
  calibrate(){
    if(!this.tilt.live(this.clock()))return false;
    this.tilt.calibrate();const {angle,source,zero}=this.tilt;
    this.neutral={angle,source,zero};this.changed();return true;
  }
  async start(gesture){
    if(this.listening||this.status==='asking')return;
    const w=this.env,version=++this.epoch;
    const types=[['deviceorientation',w.DeviceOrientationEvent,this.orientation],
      ['devicemotion',w.DeviceMotionEvent,this.motion]].filter(v=>v[1]);
    if(w.isSecureContext===false||!types.length){this.set('unavailable');return}
    this.set('asking');
    // Invoke both requests while the initiating tap still has activation.
    const allowed=await Promise.all(types.map(async ([,api])=>{
      if(typeof api.requestPermission!=='function')return true;
      if(!gesture)return false;
      try{return await api.requestPermission()==='granted'}catch{return false}
    }));
    if(version!==this.epoch)return;
    if(!allowed.some(Boolean)){this.set(gesture?'denied':'permission');return}
    this.listening=true;this.tilt.reset();this.set('waiting');
    types.forEach(([name,,fn],i)=>{if(allowed[i])w.addEventListener(name,fn,{passive:true})});
    w.addEventListener('orientationchange',this.rotate);
    w.screen?.orientation?.addEventListener?.('change',this.rotate);
    const since=this.clock();
    this.watch=w.setInterval(()=>{
      if(!this.tilt.live(this.clock())&&this.clock()-since>1200)this.set('fallback');
    },250);
  }
  stop(){
    const w=this.env;++this.epoch;
    if(this.listening){
      w.removeEventListener('deviceorientation',this.orientation);
      w.removeEventListener('devicemotion',this.motion);
      w.removeEventListener('orientationchange',this.rotate);
      w.screen?.orientation?.removeEventListener?.('change',this.rotate);
      w.clearInterval(this.watch);
    }
    this.listening=false;this.tilt.reset();this.set('idle');
  }
}

const Mobile=(()=>{
  const K=MobileKit,L=MobileLayout,fingers=new K.Fingers();
  const storage='mobile.1';
  let p=K.normalize(),layer,visible=false,nodes={},resizeId=0,meterId=0,stored=true,lastTouch=false,priorMode='buttons';
  const sensor=new MotionInput(window,()=>performance.now(),status);
  const messages={idle:'Select Gyroscope to enable tilt.',asking:'Allow motion access on this device.',
    permission:'Tap Calibrate to allow motion.',denied:'Motion access denied. Use the steering buttons.',
    waiting:'Hold the phone still at your driving angle.',fallback:'No recent readings. Steering buttons are active.',
    unavailable:'Motion unavailable here. Steering buttons are active.',ready:'Tilt steering active'};
  function status(){
    const m=messages[sensor.status],live=sensor.status==='ready';
    if($('tiltText'))$('tiltText').textContent=m;
    if($('gyroHelp'))$('gyroHelp').textContent=live?'Recalibrate':'Calibrate';
    if($('gyroHud')){
      $('gyroHud').hidden=!visible||p.mode!=='gyro';
      $('gyroHud').textContent=live?'Tilt on':sensor.status==='waiting'?'Centering…':'Touch steering';
    }
  }
  function want(){return p.source==='touch'||(p.source==='auto'&&lastTouch)}
  function savePrefs(){
    const text=JSON.stringify(p);save(storage,text);
    stored=readSaved(storage,'')===text;
    if($('mc-storage'))$('mc-storage').hidden=stored;
    return stored;
  }
  function clear(){
    fingers.clear();
    for(const b of Object.values(nodes))b.classList.remove('held');
    if(audio?.horn)audio.horn(false);
  }
  function leave(){document.body.classList.remove('on-road');clear();dismiss()}
  function paint(){
    if(!visible||$('hud').hidden)return;
    clear();nodes=L.draw(layer,p,Driver.prefs.gearbox,settings.map).nodes||{};
    status();display();
  }
  function refresh(gesture=false){
    const show=want();
    if(visible!==show){clear();visible=show}
    layer.hidden=!show;$('hud').classList.toggle('mobile-drive',show);
    document.body.classList.toggle('on-road',show&&state==='drive');
    if(show&&state==='drive'&&p.mode==='gyro'&&!document.hidden)sensor.start(gesture);
    else if(panel!=='controls')sensor.stop();
    paint();status();
  }
  function begin(){
    if(p.mode==='gyro'&&want())sensor.start(true);
  }
  function keyboard(){
    if(p.source==='auto'&&lastTouch){lastTouch=false;refresh()}
  }
  function settingsMenu(){
    showPanel('preferences','Settings','<p>Adjust controls, camera motion, driving assists and graphics.</p>',
      [['Controls',controls],['Camera Effects',CameraSettings.open],['Driver setup',Driver.open],['Graphics',()=>openSetup('graphics')],...(!room?[['Map & season',()=>openSetup('world')]]:[]),['Back',backFromDialog]]);
  }
  function slider(name,title,min,max,step,mult=1,suffix=''){
    return '<label class="mc-option">'+title+'<input id="mcOpt-'+name+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" data-factor="'+mult+'" data-unit="'+suffix+'" value="'+Math.round(p[name]*mult)+'"><output></output></label>';
  }
  function list(id,label,options,selected){
    return '<label class="mc-row">'+label+'<select id="mcOpt-'+id+'">'+Object.entries(options).map(([k,v])=>
      '<option value="'+k+'" '+(k===selected?'selected':'')+'>'+v+'</option>').join('')+'</select></label>';
  }
  function content(){
    return '<section class="mc-options">'+
      '<button id="customize">'+L.icon('edit')+' Customize Controls</button>'+
      '<div id="mc-storage" role="status" '+(stored?'hidden':'')+'>Storage is unavailable. Changes last for this session.</div>'+
      list('source','Input',{auto:'Auto detect',touch:'Touch',keyboard:'Keyboard',controller:'Controller'},p.source)+
      list('hand','Layout',{right:'Right-handed',left:'Left-handed'},p.hand)+
      '<h3>Steering</h3><div class="mc-modes">'+Object.entries(K.modes).map(([k,v])=>
        '<button data-drive-mode="'+k+'">'+L.icon(k)+v+'</button>').join('')+'</div>'+
      '<label class="mc-row">Gyroscope<input type="checkbox" id="gyroEnabled" role="switch"></label>'+
      '<div id="gyroOptions"><div class="mc-row"><span id="tiltText" role="status"></span><button id="gyroHelp">Calibrate</button></div>'+
      '<div class="mc-meter"><i id="tiltMark"></i></div><div class="mc-readout"><span>Left</span><b id="tiltReadout">0°</b><span>Right</span></div>'+
      list('preset','Tilt sensitivity',{low:'Low',medium:'Medium',high:'High',custom:'Custom'},p.preset)+
      slider('gyroGain','Custom gain',40,250,5,100,'%')+slider('dead','Dead zone',0,10,1,1,'°')+
      slider('angle','Full steering tilt',12,65,1,1,'°')+'</div>'+
      slider('wheelTravel','Wheel travel',45,270,5,1,'°')+slider('gain','Sensitivity',40,200,5,100,'%')+
      slider('curve','Response curve',60,240,5,100,'×')+slider('returnTime','Return time',30,260,10,1,' ms')+
      '<label class="mc-row">Extra steering reduction at speed<input id="mcSpeed" type="checkbox" role="switch" '+(p.speed?'checked':'')+'></label>'+
      '<p class="mc-note">Slide down on a held pedal to ease off. Hold R to reverse. In clutch mode, hold the clutch while shifting. Stop the car to switch off the engine.</p></section>';
  }
  function bind(){
    const opt=k=>$('mcOpt-'+k);
    function update(){
      const gyro=p.mode==='gyro';
      for(const b of document.querySelectorAll('[data-drive-mode]'))b.setAttribute('aria-pressed',String(p.mode===b.dataset.driveMode));
      $('gyroEnabled').checked=gyro;$('gyroOptions').hidden=!gyro;
      opt('wheelTravel').parentElement.hidden=p.mode!=='wheel';
      opt('preset').value=p.preset;opt('gyroGain').value=Math.round(p.gyroGain*100);
      opt('gyroGain').parentElement.hidden=p.preset!=='custom';
      for(const s of document.querySelectorAll('.mc-option input')){
        s.nextElementSibling.textContent=(s.dataset.unit==='×'?(s.value/100).toFixed(2):s.value)+s.dataset.unit;
      }
      status();
    }
    function steer(mode){
      lastTouch=true;
      if(p.mode!=='gyro')priorMode=p.mode;
      p.mode=mode;
      if(['keyboard','controller'].includes(p.source)){p.source='touch';opt('source').value='touch'}
      if(mode==='gyro'){
        if(sensor.status==='fallback')sensor.stop();
        sensor.start(true);
      }else sensor.stop();
      update();savePrefs();
    }
    $('customize').onclick=()=>{
      dismiss();closePanel();$('hud').classList.add('editing-deck');
      L.open(p,next=>{
        p=K.normalize(next);
        // Saving a layout does not silently override an explicit input source.
        if(p.source==='auto'&&navigator.maxTouchPoints)lastTouch=true;
        return savePrefs();
      },()=>{$('hud').classList.remove('editing-deck');refresh();controls()});
    };
    for(const b of document.querySelectorAll('[data-drive-mode]'))b.onclick=()=>steer(b.dataset.driveMode);
    $('gyroEnabled').onchange=e=>steer(e.target.checked?'gyro':priorMode);
    $('gyroHelp').onclick=()=>calibrate();
    for(const name of ['hand','source','preset'])opt(name).onchange=e=>{
      p[name]=e.target.value;
      if(name==='source'){
        if(p.source==='auto')lastTouch=coarse();
        if(!want())sensor.stop();else if(p.mode==='gyro')sensor.start(true);
      }
      if(name==='preset')p.gyroGain=K.presets[p.preset]??p.gyroGain;
      update();savePrefs();
    };
    for(const b of document.querySelectorAll('.mc-option input')){
      b.oninput=()=>{p[b.id.slice(6)]=Number(b.value)/Number(b.dataset.factor);update()};
      b.onchange=savePrefs;
    }
    $('mcSpeed').onchange=e=>{p.speed=e.target.checked;savePrefs()};
    if(p.mode==='gyro'&&want())sensor.start(false);
    update();
    clearInterval(meterId);meterId=setInterval(()=>{
      if(panel!=='controls'||!$('tiltMark')){dismiss();return}
      if(p.mode!=='gyro')return;
      const now=performance.now(),v=sensor.tilt.axis(p,now);
      $('tiltMark').style.left=50-v*48+'%';
      $('tiltReadout').textContent=sensor.tilt.live(now)?Math.round(-sensor.tilt.filtered)+'°':'—';
    },70);
  }
  function dismiss(){clearInterval(meterId);meterId=0;sensor.stop()}
  function calibrate(){
    if(!sensor.calibrate()){sensor.stop();sensor.start(true)}
    else if(state==='drive')notify('Gyro centered',1100);
    else if($('tiltText'))$('tiltText').textContent='Centered · tilt to check';
  }
  function ignition(){
    if(Math.hypot(car.vx,car.vz)>.35){notify('Stop before switching off the engine');return}
    car.ignitionOff=!car.ignitionOff;
    clearInput();
    if(!car.ignitionOff)unlockSound();
    notify(car.ignitionOff?'Engine off · tap power to start':'Engine started');
    display();
  }
  function signal(dir){car.indicator=car.indicator===dir?0:dir}
  const actions={pause:()=>pauseMenu(),camera:()=>changeCamera(),lamps:()=>effects.cycle('lightMode'),wiper:()=>effects.cycle('wiperMode'),
    signalL:()=>signal(-1),signalR:()=>signal(1),ignition,telemetry:()=>PhysicsUI.toggleHud(),recover:()=>recover(),
    tune:()=>tuneCar(),atlas:()=>JapanAtlas.open(),sound:()=>toggleSound(),calibrate};
  function down(e){
    const b=e.target.closest('[data-control]');
    if(!b||!visible||state!=='drive'||$('dialog').open||e.button!==0)return;
    e.preventDefault();
    const key=b.dataset.control;
    if(actions[key]&&fingers.has(key))return;
    if(!fingers.down(e.pointerId,key,e.clientX,e.clientY,b.getBoundingClientRect(),p))return;
    try{b.setPointerCapture(e.pointerId)}catch{}
    b.classList.add('held');
    if(key==='shiftDown'||key==='shiftUp')queuedShift=key;
    if(key==='horn'&&sound){unlockSound();audio?.horn(true)}
    if(actions[key])actions[key]();
  }
  function release(e){
    const key=fingers.up(e.pointerId);
    if(!key||fingers.has(key))return;
    nodes[key]?.classList.remove('held');
    if(key==='horn')audio?.horn(false);
  }
  // Sample once per world step before the three existing solver ticks.
  function read(base,dt){
    if(!visible&&car.ignitionOff&&base.gas>.15)car.ignitionOff=false;
    if(!visible&&!car.ignitionOff)return base;
    if(panel==='tuning'&&!car.ignitionOff)return base;
    const result={...base},v=fingers.values;
    if(visible){
      const a=fingers.steer(p,sensor.tilt.axis(p,performance.now()),car.speed,dt);
      if(!base.left&&!base.right&&!base.analogSteer&&(a||p.mode==='gyro'||fingers.has('stick')||fingers.has('wheel'))){
        result.steerAxis=a;result.analogSteer=true;
      }
      for(const k of ['hand','clutch'])if(v[k])result[k]=Math.max(+result[k]||0,v[k]);
      for(const k of ['nitro','rear','orbitLeft','orbitRight','shiftUp','shiftDown'])if(v[k])result[k]=true;
    }
    // Keep the physical button state across pedal interlocks.
    result.nitroHeld=!!result.nitro;
    K.pedals(result,car,v);
    return result;
  }
  function display(){
    if(!visible)return;
    const v=fingers.values;
    const active=(key,on)=>nodes[key]?.classList.toggle('lit',!!on);
    active('nitro',car.nitro?.active);
    active('recover',!!nodes.recover&&Recovery.tipped(car));
    active('signalL',car.indicator===-1);active('signalR',car.indicator===1);
    active('ignition',!car.ignitionOff);active('reverse',car.reverse);
    active('telemetry',$('diagnosticsBtn').getAttribute('aria-pressed')==='true');
    active('sound',sound);active('calibrate',sensor.status==='ready');
    for(const [id,name] of [['lamps','lightMode'],['wiper','wiperMode']]){
      const b=nodes[id];if(!b)continue;
      const source=$(name);active(id,source.classList.contains('lit'));
      if(b.dataset.switch!==source.dataset.switch)b.dataset.switch=source.dataset.switch||'auto';
    }
    for(const id of ['gas','brake'])if(nodes[id]&&v[id]!==undefined){
      const fill=String(v[id]);
      if(nodes[id].style.getPropertyValue('--pressure')!==fill)nodes[id].style.setProperty('--pressure',fill);
    }
    if(nodes.wheel)nodes.wheel.firstElementChild.style.transform='rotate('+(-fingers.wheel*p.wheelTravel)+'deg)';
    if(nodes.stick)nodes.stick.lastElementChild.style.left=50-(v.stick||0)*36+'%';
  }
  function coarse(){return matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0}
  function init(){
    layer=$('touch');lastTouch=coarse();
    try{p=K.normalize(JSON.parse(readSaved(storage,'{}')))}catch{}
    $('mobileSettings').innerHTML=L.icon('settings');$('mobileSettings').onclick=settingsMenu;
    layer.addEventListener('pointerdown',down);
    layer.addEventListener('pointermove',e=>{
      if(!fingers.points.has(e.pointerId))return;
      e.preventDefault();fingers.move(e.pointerId,e.clientX,e.clientY,p);
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(type,release,true);
    layer.addEventListener('contextmenu',e=>e.preventDefault());
    window.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch'&&p.source==='auto'&&!lastTouch&&state==='drive'&&!$('dialog').open){
        lastTouch=true;refresh(true);
      }
    },true);
    const resize=()=>{
      if(resizeId)return;
      resizeId=requestAnimationFrame(()=>{resizeId=0;if($('layoutEditor').open)L.redraw();else paint()});
    };
    window.addEventListener('resize',resize);
    window.addEventListener('orientationchange',resize);
    window.addEventListener('pagehide',leave);
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden&&panel==='controls')bind();
    });
    refresh();
  }
  return {init,begin,read,display,content,bind,dismiss,refresh,clear,leave,keyboard,settingsMenu,signal,ignition,
    hasRecovery:()=>!!(visible&&nodes.recover),held:key=>fingers.has(key),get active(){return visible}};
})();
