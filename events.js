'use strict';
// Routes use metres of arc length. Both rival braking distances and checkpoint
// progress use this single coordinate, even at a self-intersecting bridge.
const DriveEvents=(()=>{
  const titles={time:'Time trial',circuit:'Circuit race',sprint:'Sprint',drift:'Drift challenge'};
  const descriptions={time:'Set a time and race your saved ghost.',circuit:'Two laps against two rivals.',sprint:'A point-to-point race against two rivals.',drift:'Link slides and clear every gate to bank your score.'};
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const angle=x=>Math.atan2(Math.sin(x),Math.cos(x));
  let type='time',path=[],total=0,finish=0,rivals=[],score=0,chain=0,progress=0,lapCount=1;
  let history=[],ghost=[],recordAt=0,traps=[],movie=null,controlId=0;
  function choose(){
    const html=Object.keys(titles).map(k=>'<button data-event="'+k+'" aria-pressed="'+(type===k)+'"><b>'+titles[k]+'</b><small>'+descriptions[k]+'</small></button>').join('');
    showPanel('events','Race events','<div class="eventGrid">'+html+'</div>',[['Done',backFromDialog]]);
    for(const b of document.querySelectorAll('[data-event]'))b.onclick=()=>{type=b.dataset.event;selectMode('trial');closePanel()};
  }
  // A single course plan feeds both the menu and the actual start grid.
  function plan(distance,existingCount){
    const laps=type==='circuit'?2:1;
    const length=type==='sprint'?Math.min(2250,distance*.63):distance*laps;
    const generated=type==='sprint'||type==='circuit';
    const count=generated?Math.max(5,Math.ceil(length/laps/135))*laps:existingCount;
    return {length,count,laps,generated};
  }
  function line(road){
    let s=0;path=[];
    for(let i=1;i<road.length;i++){
      const [x,z]=road[i-1],dx=road[i][0]-x,dz=road[i][1]-z,len=Math.hypot(dx,dz);
      if(len<.001)continue;
      path.push({x,z,s,len,dx:dx/len,dz:dz/len,yaw:Math.atan2(-dx,-dz)});s+=len;
    }
    total=s;
  }
  function at(d){
    if(d>total&&lapCount>1)d=(d-.000001)%total+.000001;
    d=clamp(d,0,total);
    let a=0,b=path.length;
    while(b-a>1){const m=(a+b)>>1;if(path[m].s<=d)a=m;else b=m}
    const v=path[a];return {x:v.x+v.dx*(d-v.s),z:v.z+v.dz*(d-v.s),yaw:v.yaw};
  }
  function init(){
    history=[];ghost=[];rivals=[];traps=[];recordAt=progress=chain=score=0;
    const original=world.baseEvent??={gates:world.gates,route:world.trialRoute,spawn:world.spawn};
    if(world.id!=='japan'){world.gates=original.gates;world.trialRoute=original.route;world.spawn=original.spawn}
    if(mode!=='trial'){
      const locations=world.id==='japan'?Japan.courses.tour.gates:world.gates;
      traps=locations.filter((_,i)=>i%(world.id==='japan'?5:3)===0).map((g,i)=>({...g,i,ready:true}));
      return;
    }
    let road=world.trialRoute;
    lapCount=type==='circuit'?2:1;
    if(lapCount===2&&world.id==='solana')road=[[3.8,63],[3.8,-196],[86,-196],[86,-296],[160,-296],[160,96],[3.8,96],[3.8,63]];
    if(lapCount===2&&world.id==='summit')road=[...road,[-82,154],road[0]];
    line(road);
    const event=plan(total,world.gates.length);
    finish=event.length;
    if(event.generated){
      world.spawn=at(0);
      world.gates=Array.from({length:event.count},(_,i)=>{
        // Keep the lap boundary exactly at total, even when the
        // intermediate multiplication would introduce rounding error.
        const d=finish*((i+1)/event.count),g=at(d);g.y=world.terrainHeight?.(g.x,g.z)||0;g.s=d;return g;
      });
      world.trialRoute=path.filter(v=>v.s<Math.min(total,finish)).map(v=>[v.x,v.z]);
      const end=at(finish);world.trialRoute.push([end.x,end.z]);
      const cars=Object.keys(garageCars).filter(id=>id!==selectedModel).slice(0,2);
      rivals=cars.map((model,i)=>({model,id:i+1,d:6+i*6,speed:0,lane:i?1.9:-1.9,pace:i?1:.94,
        wheelSpin:0,rearSpin:0,braking:false,roll:0,pitch:0,heave:0,wheelAngle:0,...at(i*6+6)}));
      for(const r of rivals)pilot(r,0,1);
    }
    // Locate the hand-authored flags in sequence. A repeated crossing can
    // belong to several parts of the tour, so disallow earlier segments.
    let after=0;
    if(!event.generated)world.gates=world.gates.map(g=>{
      const s=project(g,after,total);
      after=Math.min(total,s+1);
      return {...g,s};
    });
    if(type==='time'){
      try{
        const saved=JSON.parse(readSaved('ghost.'+bestKey(),'[]'));
        if(Array.isArray(saved)&&saved.length>1&&saved.every((row,i)=>
          Array.isArray(row)&&(row.length===14||row.length===16)&&row.every(Number.isFinite)&&row[0]>=0&&
          (i===0||row[0]>saved[i-1][0])))ghost=saved;
      }catch{}
    }
  }
  // Project onto just the active leg. Euclidean distance to a gate
  // incorrectly puts a stationary driver ahead on hairpins and city blocks.
  function project(p,start,end){
    const lap=start>=total?total:0;
    let best=Infinity,where=start;
    for(const v of path){
      const base=lap+v.s;
      if(base>end)break;
      if(base+v.len<start)continue;
      const dx=p.x-v.x,dz=p.z-v.z;
      const t=clamp(dx*v.dx+dz*v.dz,Math.max(0,start-base),Math.min(v.len,end-base));
      const error=(dx-v.dx*t)**2+(dz-v.dz*t)**2;
      if(error<best){where=base+t;best=error}
    }
    return where;
  }
  function recover(p,traffic){
    const start=world.gates[gateIndex-1]?.s||0,end=world.gates[gateIndex].s;
    const nearest=project(p,start,end);
    // Keep the car on its current leg, facing forward with room to cross
    // the gate. Search backwards if traffic occupies the recovery point.
    for(let d=Math.max(start,Math.min(nearest,end-12));d>=start-1e-6;d=Math.max(start,d-6)){
      const center=at(d),ahead=at(Math.min(d+3,end));
      const yaw=Math.atan2(center.x-ahead.x,center.z-ahead.z);
      for(const offset of [0,2.5,-2.5]){
        const pose={x:center.x+Math.cos(yaw)*offset,z:center.z-Math.sin(yaw)*offset,yaw};
        if(onRoad(pose.x,pose.z)&&!overlaps(pose,pose.x,pose.z,traffic)){
          VehicleDynamics.resetPose(p,pose);chain=0;return true;
        }
      }
      if(d<=start)break;
    }
    return false;
  }
  function pilot(r,dt,grip){
    const x=at(r.d),near=at(r.d+4),far=at(r.d+12);
    const heading=Math.atan2(x.x-near.x,x.z-near.z);
    const turn=angle(far.yaw-x.yaw);
    let target=43*r.pace,desired=r.id===1?-1.75:1.75;
    // Brake before bends, accounting for the radius and available grip.
    for(let j=0;j<7;j++){
      const d=j*14,bend=Math.abs(angle(at(r.d+d+14).yaw-at(r.d+d).yaw));
      const limit=Math.sqrt(grip*(100/Math.max(.04,bend)+12*d));
      target=Math.min(target,limit*r.pace);
    }
    for(const lead of rivals){
      if(lead===r||lead.finished||lead.d<=r.d||lead.d-r.d>21)continue;
      desired=lead.lane>0?-1.85:1.85;
      if(Math.abs(r.lane-lead.lane)<2.3)target=Math.min(target,lead.speed*.93);
    }
    if(typeof car!=='undefined'&&Math.hypot(car.x-r.x,car.z-r.z)<11)
      desired=(car.x-x.x)*Math.cos(heading)-(car.z-x.z)*Math.sin(heading)>0?-2.05:2.05;
    r.lane+=clamp(desired-r.lane,-dt*2.7,dt*2.7);
    r.braking=target<r.speed-1;r.throttle=target>r.speed;
    r.speed+=clamp(target-r.speed,-8.3*grip*dt,dt*6.8*r.pace*(1-r.speed/61));
    r.yaw=heading;r.x=x.x+Math.cos(heading)*r.lane;r.z=x.z-Math.sin(heading)*r.lane;
    r.heave=world.terrainHeight?.(r.x,r.z)||0;
    r.roll=clamp(turn*.07,-.06,.06);r.pitch=Math.atan2((world.terrainHeight?.(near.x,near.z)||0)-r.heave,4);
    r.wheelAngle=clamp(turn*.28,-.52,.52);r.wheelSpin-=r.speed*dt/.34;r.rearSpin=r.wheelSpin;
    r.d=Math.min(finish,r.d+r.speed*dt);
    if(r.d>=finish){r.finished=true;r.speed=0}
  }
  // Ten samples per second, quantized to centimetres and milliradians.
  function capture(p,time){
    return [Math.round(time*1000),Math.round(p.x*100),Math.round(p.z*100),Math.round(p.yaw*1000),
      Math.round(p.heave*100),Math.round(p.pitch*1000),Math.round(p.roll*1000),Math.round(p.wheelAngle*1000),
      Math.round(p.wheelSpin*10),Math.round(p.rearSpin*10),Math.round(p.speed*100),+p.braking,Math.round(p.power.rpm),p.power.gear,+(p.nitro?.active||0),Math.round(255*(p.nitro?.level||0))];
  }
  function playback(frames,t){
    let i=0,j=frames.length-1;
    while(j-i>1){const m=(i+j)>>1;if(frames[m][0]<t*1000)i=m;else j=m}
    const a=frames[i],b=frames[j],u=clamp((t*1000-a[0])/Math.max(1,b[0]-a[0]),0,1);
    // Recovery can relocate a driver instantly. Do not sweep the ghost
    // through buildings or spin through multiple turns between samples.
    const jump=Math.hypot(a[1]-b[1],a[2]-b[2])>2500;
    const mix=k=>a[k]+(b[k]-a[k])*(jump?Math.floor(u):u);
    const pose={x:mix(1)/100,z:mix(2)/100,yaw:jump?mix(3)/1000:a[3]/1000+angle((b[3]-a[3])/1000)*u,heave:mix(4)/100,pitch:mix(5)/1000,
      roll:mix(6)/1000,wheelAngle:mix(7)/1000,wheelSpin:mix(8)/10,rearSpin:mix(9)/10,speed:mix(10)/100,
      braking:!!a[11],model:selectedModel,id:4,rpm:mix(12),gear:a[13],nitro:{active:!!a[14],level:(a[15]||0)/255}};
    pose.vx=-Math.sin(pose.yaw)*pose.speed;pose.vz=-Math.cos(pose.yaw)*pose.speed;
    return pose;
  }
  function tick(p,dt,air,sampleTime){
    if(mode==='friends'||mode==='trial'&&!raceStarted)return;
    const time=mode==='trial'?(sampleTime??elapsed):simTime;
    if(time>=recordAt){
      // End the shot on teleport or recovery. Never interpolate across a
      // city when replaying fast travel.
      const prev=history.at(-1);
      if(prev&&Math.hypot(prev[1]/100-p.x,prev[2]/100-p.z)>55&&mode==='roam')history=[];
      history.push(capture(p,time));recordAt=time+.099;
      if(history.length>(mode==='trial'?18000:450))history.shift();
    }
    if(mode==='roam')for(const g of traps){
      const d=(g.x-p.x)**2+(g.z-p.z)**2;
      if(d>900)g.ready=true;
      if(d<81&&g.ready){
        g.ready=false;
        const key='trap.'+world.id+'.'+g.i,speed=Math.round(Math.hypot(p.vx,p.vz)*3.6),best=Number(readSaved(key,0));
        if(speed>best)save(key,speed);
        notify('Speed trap · '+speed+' km/h · Best '+Math.max(speed,best),2600);
      }
    }
    if(type==='drift'&&mode==='trial'){
      const slip=Math.abs(Math.atan2(p.vx*Math.cos(p.yaw)-p.vz*Math.sin(p.yaw),p.speed));
      if(p.impact>.75){chain=0}
      else if(p.speed>6&&slip>.15&&slip<1.15&&onRoad(p.x,p.z)){
        chain=Math.min(3,chain+dt*.38);score+=dt*slip*p.speed*16*(1+chain);
      }else chain=Math.max(0,chain-dt*2);
    }
    if(!rivals.length)return;
    const g=world.gates[gateIndex],a=world.gates[gateIndex-1]?.s||0;
    progress=project(p,a,g.s);
    for(const r of rivals)if(!r.finished)pilot(r,dt,Math.max(.42,1-.28*air.wet-.5*air.powder));
  }
  function cars(time){
    if(rivals.length)return rivals.filter(v=>!v.finished);
    if(!ghost.length||time*1000>ghost.at(-1)[0])return [];
    const v=playback(ghost,time);
    v.paint=[.52,.93,1];v.ghost=true;
    return Math.hypot(car.x-v.x,car.z-v.z)>3.5?[v]:[];
  }
  function status(done=false){
    if(type==='drift')return Math.floor(score)+' pts · ×'+(1+chain).toFixed(1);
    if(!rivals.length)return ghost.length&&elapsed*1000<=ghost.at(-1)[0]?'Ghost':'';
    const place=1+rivals.filter(r=>r.finished||!done&&r.d>progress).length;
    return (lapCount>1?'Lap '+Math.min(2,1+Math.floor(gateIndex*2/world.gates.length))+'/2 · ':'')+'P'+place+'/3';
  }
  function won(){return rivals.length>0&&rivals.every(r=>r.finished||r.d<=progress)}
  function finishRun(record){
    // Include the finish instead of cutting playback at the previous
    // tenth of a second. Replace a rounded duplicate timestamp.
    if(history.length){
      const end=capture(car,elapsed);
      while(history.length&&history.at(-1)[0]>=end[0])history.pop();
      history.push(end);
    }
    if(type==='time'&&(record||!ghost.length||elapsed*1000<ghost.at(-1)[0])&&history.length>1&&history[0][0]<500)
      save('ghost.'+bestKey(),JSON.stringify(history));
    if(type==='drift'){
      const k='score.'+bestKey(),best=Math.max(Math.floor(score),+readSaved(k,0));save(k,best);
      return '<p>'+Math.floor(score)+' drift points · Best '+best+'</p>';
    }
    return rivals.length?'<p>'+titles[type]+' · '+status(true)+'</p>':'';
  }
  function returnLive(){
    if(!movie)return;
    cancelAnimationFrame(controlId);const back=movie.back;
    Object.assign(effects,movie.live);movie=null;
    $('replayBar').hidden=true;$('hud').hidden=false;audio?.tick(0,0,false);
    state=back.state;showPanel(...back.args);
  }
  function replay(){
    if(movie||history.length<2)return;
    const back={state,args:[panel,$('panelTitle').textContent,$('panelBody').innerHTML,
      Array.from($('panelActions').children).map(b=>[b.textContent,b.onclick])]};
    closePanel();state='replay';$('hud').hidden=true;$('replayBar').hidden=false;
    const end=history.at(-1)[0]/1000,begin=Math.max(history[0][0]/1000,end-35);
    movie={back,start:performance.now(),begin,end,prior:0,view:null,ride:cameraMotion.replay(),climate:new DriveClimate()};
    movie.live={glass:effects.glass,film:effects.film,particles:effects.particles,origin:effects.origin};
    Object.assign(effects,{glass:new RainGlass(),film:new VehicleFilm(),particles:[],origin:null});
    $('replayBar').onclick=returnLive;smoke.reset();
    function play(now){
      if(!movie||state!=='replay')return;
      try{drawFrame(now)}
      catch(error){console.error(error);returnLive()}
    }
    function drawFrame(now){
      const t=movie.begin+(now-movie.start)/1000,dt=movie.prior?Math.min(.1,(now-movie.prior)/1000):.016;
      if(t>=movie.end){returnLive();return}
      const v=playback(history,t),seconds=Math.max(0,simTime+t-movie.end);
      const p={...v,y:v.heave+car.preset.cgHeight,vy:0,longAccel:0,yawRate:0,tick:Math.floor(seconds*360),power:{...car.power,rpm:v.rpm,gear:v.gear,shiftLeft:0},
        preset:car.preset,options:car.options,paint:car.paint};
      const air=movie.climate.sample(world,p,seconds,settings.weather,dt);
      const day=daylightAt(Math.max(0,soloDaySeconds+t-movie.end));
      if(world.id==='japan')renderer.japanStream.update(p,air,day,!movie.prior);
      movie.prior=now;movie.view=DriveView.update(movie.view,p,world,5,dt,{time:t-movie.begin,motion:movie.ride(t),shake:Driver.prefs.shake,fovScale:Driver.prefs.fovScale});
      effects.update(dt,movie.view,p,air,day,settings.quality);renderer.effects=effects;renderer.weather=air.weather;
      renderer.frame(p,[],movie.view,null,seconds,[],day);effects.draw(renderer);
      if(soundWarm&&sound){
        try{audio.tick(p.speed,0,true,movie.view,{...p,wheels:car.wheels},[],air,effects.glass.rate)}
        catch(error){soundWarm=false;audio.volume.gain.value=0;console.warn('Replay audio unavailable',error)}
      }
      controlId=requestAnimationFrame(play);
    }
    controlId=requestAnimationFrame(play);
  }
  return {init,plan,recover,choose,tick,cars,status,won,finishRun,returnLive,actions:()=>history.length>2&&!room?[['Watch replay',replay]]:[],
    get type(){return type},get title(){return titles[type]},get traps(){return traps},get rivals(){return rivals}};
})();
