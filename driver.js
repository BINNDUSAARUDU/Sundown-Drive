'use strict';
// Separate versioned preferences leave graphics, rooms and per-car tunes intact.
const Driver=(()=>{
  const layout={gas:'KeyW',brake:'KeyS',left:'KeyA',right:'KeyD',hand:'Space',shiftDown:'KeyQ',shiftUp:'KeyE',clutch:'ShiftLeft',nitro:'KeyN',rear:'KeyB',orbitLeft:'KeyJ',orbitRight:'KeyU',recover:'KeyR'};
  const labels={gas:'Accelerate',brake:'Brake',left:'Left',right:'Right',hand:'Handbrake',shiftDown:'Shift down',shiftUp:'Shift up',clutch:'Clutch',nitro:'Nitro',rear:'Look back',orbitLeft:'Orbit left',orbitRight:'Orbit right',recover:'Recover vehicle'};
  const fields=[
    ['gearbox','Transmission',{auto:'Automatic',manual:'Manual',clutch:'Manual + clutch'}],
    ['revMatch','Rev matching',true],['tcs','Traction control',0,100,5],['esc','Stability control',true],
    ['sensitivity','Steering response',45,190,5],['deadzone','Stick dead zone',0,35,1],
    ['device','Controller',{gamepad:'Gamepad',wheel:'Wheel · axes 0 / 1 / 2'}],['vibration','Vibration',0,100,5],
    ['cameraGain','Camera response',50,180,5],['distance','Chase distance',65,155,5],
    ['height','Chase height',70,150,5],['shake','Camera shake',0,100,1],['fovScale','Field of view',80,125,5],['blurQuality','Motion blur',{off:'Off',low:'Low',medium:'Medium',high:'High',ultra:'Ultra'}],
    ['blurIntensity','Blur intensity',0,100,1],
    ['boostButton','Nitro button',{1:'B / Circle',3:'Y / Triangle',8:'View / Select',10:'Left stick'}]
  ];
  const prefs={gearbox:'auto',revMatch:true,tcs:.55,esc:true,sensitivity:1,deadzone:.07,device:'gamepad',vibration:.7,
    cameraGain:1,distance:1,height:1,shake:.6,blurQuality:'medium',blurIntensity:.75,fovScale:1,boostButton:'1'};
  const defaults={...prefs},keys={...layout};
  const valid=k=>/^(Key[A-Z]|Digit[0-9]|ShiftLeft|ShiftRight|Space|Comma|Period|Slash|BracketLeft|BracketRight)$/.test(k)&&
    !['KeyL','KeyK','KeyT','KeyV','KeyM','KeyP','KeyC','KeyZ','KeyX'].includes(k);
  const pretty=s=>s.replace('Key','').replace('Digit','').replace('ShiftLeft','Left Shift').replace('ShiftRight','Right Shift');
  let pad=null,pulse=0,capture=null;
  function init(){
    try{
      const saved=JSON.parse(readSaved('driver.1','{}'));
      for(const [k,,type,max] of fields){
        const v=saved[k];
        if(typeof type==='number'?Number.isFinite(v)&&v>=type/100&&v<=max/100:
            type===true?typeof v==='boolean':Object.hasOwn(type,v))prefs[k]=v;
      }
      if(Number.isFinite(saved.shake)&&saved.shake>1)prefs.shake=1;
      if(saved.blurQuality===undefined&&Number.isFinite(saved.blur))prefs.blurQuality=['off','low','medium','high','ultra'][Math.round(saved.blur*4)]||'medium';
      // Retain valid old bindings even if a new action defaults to that key.
      const used=new Set(),assigned=new Set();
      for(const k in layout){
        const value=saved.keys?.[k];
        if(valid(value)&&!used.has(value)){keys[k]=value;used.add(value);assigned.add(k)}
      }
      for(const k in layout)if(!assigned.has(k)){
        const free=[layout[k],...'NBUJYGHIOWFDAQES'.split('').map(x=>'Key'+x),'Digit8','Digit9'].find(x=>!used.has(x));
        if(free){keys[k]=free;used.add(free)}
      }
    }catch{}
    apply();
    document.addEventListener('keydown',e=>{
      if(!capture||panel!=='driver'||!$('dialog').open||e.repeat)return;
      e.preventDefault();e.stopImmediatePropagation();
      if(e.code==='Escape'){capture=null;renderKeys();return}
      if(!valid(e.code)){$('bindInfo').textContent='Reserved key. Choose another letter, digit or Shift.';return}
      const prior=Object.keys(keys).find(k=>keys[k]===e.code);
      if(prior)keys[prior]=keys[capture];keys[capture]=e.code;capture=null;apply();renderKeys();
    },true);
  }
  function apply(){
    for(const k in bindings)if(!k.startsWith('Arrow'))delete bindings[k];
    for(const [k,v] of Object.entries(keys))bindings[v]=k;
    Object.assign(car.options,prefs);
    $('touch').dataset.transmission=prefs.gearbox;
    save('driver.1',JSON.stringify({...prefs,keys}));
  }
  function renderKeys(){
    $('bindInfo').textContent=capture?'Press a key or Esc to cancel.':'Select a key to change it. Arrow keys always work.';
    $('keyGrid').replaceChildren();
    for(const [k,v] of Object.entries(keys)){
      const b=document.createElement('button');
      b.textContent=labels[k]+' · '+(capture===k?'…':pretty(v));
      b.onclick=()=>{capture=k;renderKeys()};$('keyGrid').append(b);
    }
  }
  function open(){
    capture=null;
    const entries=fields.map(([k,label,type,max,step],i)=>{
      const value=prefs[k],items=type===true?{true:'On',false:'Off'}:type;
      const control=typeof type==='number'?'<input type="range" min="'+type+'" max="'+max+'" step="'+step+'" value="'+Math.round(value*100)+'" id="opt-'+k+'"><output>'+Math.round(value*100)+'%</output>':
        '<select id="opt-'+k+'">'+Object.entries(items).map(([id,title])=>'<option value="'+id+'" '+(id===String(value)?'selected':'')+'>'+title+'</option>').join('')+'</select>';
      return (i===8?'<h3>Camera & effects</h3>':'')+'<label for="opt-'+k+'">'+label+control+'</label>';
    });
    showPanel('driver','Driver setup','<div class="driverFields">'+entries.join('')+
      '<h3>Key bindings</h3><small id="bindInfo"></small><div id="keyGrid"></div></div>',
      [['Done',backFromDialog],['Restore defaults',()=>{Object.assign(keys,layout);Object.assign(prefs,defaults);apply();open()}]]);
    for(const [k,,type] of fields){
      const el=$('opt-'+k);
      el.oninput=()=>{
        if(typeof type==='number'){prefs[k]=+el.value/100;el.nextElementSibling.textContent=el.value+'%'}
        else prefs[k]=type===true?el.value==='true':el.value;
        apply();
      };
    }
    renderKeys();$('dialog').scrollTop=0;
  }
  // Standard controllers use analogue triggers. Non-standard wheels opt in
  // to separate axes with released pedals at +1 and fully pressed at -1.
  function sample(base){
    pad=null;
    try{const devices=Array.from(navigator.getGamepads?.()||[]);
      pad=prefs.device==='wheel'
        ?devices.find(p=>p&&p.axes.length>=3&&p.mapping!=='standard')||
          devices.find(p=>p&&p.axes.length>=3&&/wheel|racing|pedals/i.test(p.id))||
          devices.find(p=>p?.mapping==='standard')
        :devices.find(p=>p?.mapping==='standard');
    }catch{}
    if(!pad)return base;
    const axis=pad.axes[0]||0,dead=prefs.deadzone;
    const turn=Math.abs(axis)>dead?-Math.sign(axis)*(Math.abs(axis)-dead)/(1-dead):0;
    const button=i=>pad.buttons?.[i]?.value||0;
    // Sensor noise at rest must not start a race or engage reverse.
    // Re-scale the remaining travel so a full press still reaches 100%.
    const wheel=prefs.device==='wheel'&&(pad.mapping!=='standard'||/wheel|racing|pedals/i.test(pad.id));
    const pedal=(i,b)=>{
      const raw=wheel&&Number.isFinite(pad.axes[i])?(1-pad.axes[i])*.5:button(b);
      const floor=Math.min(.12,dead*.5);
      return Math.max(0,Math.min(1,(raw-floor)/(1-floor)));
    };
    return {...base,nitro:base.nitro||button(+prefs.boostButton)>.5,rear:base.rear||button(11)>.5,
      orbit:!wheel&&Math.abs(pad.axes[2]||0)>.16?pad.axes[2]:0,analogSteer:!!turn,steerAxis:turn||Number(base.left)-Number(base.right),
      gas:Math.max(+base.gas,pedal(1,7)),brake:Math.max(+base.brake,pedal(2,6)),clutch:Math.max(+base.clutch,pedal(3,2)),
      shiftDown:base.shiftDown||button(4)>.5,shiftUp:base.shiftUp||button(5)>.5,hand:Math.max(+base.hand,button(0))};
  }
  function rumble(p,now){
    const actuator=pad?.vibrationActuator||pad?.hapticActuators?.[0];
    if(!actuator||now<pulse||!prefs.vibration)return;
    pulse=now+62;
    let buzz=0,bump=0;
    for(const w of p.wheels){
      buzz=Math.max(buzz,Math.abs(w.slipRatio)*.6+Math.abs(w.slipAngle)+(w.surface==='Gravel'||w.surface==='Grass'?.25:.03));
      bump=Math.max(bump,Math.abs(w.damperSpeed||0)*.22);
    }
    const strongMagnitude=Math.min(1,bump+(p.impact||0)*.25)*prefs.vibration;
    const weakMagnitude=Math.min(1,buzz*Math.min(1,Math.abs(p.speed)/6))*prefs.vibration;
    if(strongMagnitude+weakMagnitude<.025)return;
    try{const playing=actuator.playEffect?actuator.playEffect('dual-rumble',{duration:72,strongMagnitude,weakMagnitude}):actuator.pulse(Math.max(strongMagnitude,weakMagnitude),72);
      playing?.catch(()=>{})}catch{}
  }
  return {prefs,init,apply,open,sample,rumble,labels,keys,pretty};
})();
