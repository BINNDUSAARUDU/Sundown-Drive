'use strict';
// Device-local preferences. Share the shake slider with Driver setup so
// keyboard, controller and touch users adjust the same camera.
const CameraSettings=(()=>{
  const key='camera.1';
  const groups=[
    ['Motion',[
      ['inertia','Camera inertia'],['lag','Camera lag'],['accel','Acceleration kickback'],['brake','Braking impact'],
      ['weight','Weight transfer'],['shift','Gear shift jerk'],['fov','Dynamic FOV'],['nitro','Nitro camera effects']
    ]],
    ['Handling',[
      ['horizon','Horizon stabilization'],['body','Body roll feedback'],['corner','Cornering tilt'],
      ['drift','Drift movement'],['slip','Wheel slip feedback'],['air','Airborne camera motion']
    ]],
    ['Impacts',[
      ['collision','Collision feedback'],['direction','Directional impacts'],['landing','Landing impact'],
      ['suspension','Suspension feedback'],['road','Road surface feedback'],['speed','High-speed shake'],['engine','Cockpit engine vibration']
    ]]
  ];
  function init(){
    try{CameraFX.configure(JSON.parse(readSaved(key,'{}')))}catch{CameraFX.configure({})}
  }
  function persist(){
    const text=JSON.stringify(CameraFX.options);
    save(key,text);
    let ok=readSaved(key,'')===text;
    try{ok=ok&&JSON.parse(readSaved('driver.1','{}')).shake===Driver.prefs.shake}catch{ok=false}
    $('rideStatus').textContent=ok?'Saved on this device':'Changes apply for this session';
  }
  function open(){
    const toggle=([name,label])=>'<label class="ride-switch"><span>'+label+'</span><input type="checkbox" role="switch" id="ride-'+name+'"'+(CameraFX.options[name]?' checked':'')+'></label>';
    const intensity=Math.round(100*Driver.prefs.shake);
    const body='<div class="ride-master">'+toggle(['enabled','Camera effects'])+
      '<label for="ride-shake">Camera shake intensity<output id="ride-percent" for="ride-shake">'+intensity+'%</output></label>'+
      '<input type="range" id="ride-shake" min="0" max="100" step="1" value="'+intensity+'"></div>'+
      '<div class="ride-tabs" role="group" aria-label="Camera effect groups">'+groups.map(([title],i)=>
        '<button id="ride-tab'+i+'" aria-controls="ride-set'+i+'" aria-pressed="'+(i===0)+'">'+title+'</button>').join('')+'</div>'+
      groups.map(([title,rows],i)=>'<fieldset id="ride-set'+i+'" class="ride-set" aria-label="'+title+'"'+(i?' hidden':'')+'>'+rows.map(toggle).join('')+'</fieldset>').join('')+
      '<div id="rideStatus" role="status">Changes save automatically</div>';
    showPanel('cameraFX','Camera Effects',body,[['Done',Mobile.settingsMenu],['Restore defaults',()=>{
      CameraFX.configure({});Driver.prefs.shake=.6;Driver.apply();open();persist();
    }]]);
    const sync=()=>{
      const o=CameraFX.options;
      $('ride-shake').disabled=!o.enabled;
      for(const [,rows] of groups)for(const [k] of rows)
        $('ride-'+k).disabled=!o.enabled||(k==='direction'&&!o.collision);
    };
    function bind(k){
      const b=$('ride-'+k);
      b.onchange=()=>{CameraFX.configure({...CameraFX.options,[k]:b.checked});sync();persist()};
    }
    bind('enabled');
    groups.forEach(([,rows],i)=>{
      for(const [k] of rows)bind(k);
      $('ride-tab'+i).onclick=()=>groups.forEach((_,j)=>{
        $('ride-tab'+j).setAttribute('aria-pressed',String(j===i));$('ride-set'+j).hidden=j!==i;
      });
    });
    $('ride-shake').oninput=e=>{
      Driver.prefs.shake=Number(e.target.value)/100;
      $('ride-percent').textContent=e.target.value+'%';
      Driver.apply();persist();
    };
    sync();
  }
  return {init,open,groups};
})();
