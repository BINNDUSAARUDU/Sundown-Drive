// Shared destination picker for title setup, pause, and the in-game map.
// Time trials keep the start line fixed, so a tour record always covers
// exactly the same gated route.
const JapanAtlas=(()=>{
  const courseNames={tour:'Japan Grand Tour',c1:'C1 Loop',drift:'Ohtani Circuit'};
  const coursePlan=id=>DriveEvents.plan(Japan.courses[id].distance,Japan.courses[id].gates.length);
  const courseLabel=id=>{
    const {length,laps}=coursePlan(id);
    return courseNames[id]+' · '+Number((length/1000).toFixed(2))+' km'+(laps>1?' · '+laps+' laps':'');
  };
  function setupChoices(selection){
    const race=mode==='trial';
    const field=race?'course':'destination';
    const routes=race?Object.keys(courseNames).map(id=>[id,courseLabel(id)]):
      Japan.stops.map(r=>[r.id,r.id==='tokyo'?'Tokyo Metropolis · Shibuya':r.name]);
    const value=selection[field];
    const desc=race?coursePlan(value).count+' checkpoints':Japan.stops.find(r=>r.id===value).description;
    return '<label class="jp-select">'+(race?'Race route':'Starting point')+
      '<select id="jp-location" data-field="'+field+'">'+routes.map(([id,name])=>
        '<option value="'+id+'" '+(value===id?'selected':'')+'>'+name+'</option>').join('')+
        '</select></label><div class="jp-description">'+desc+'</div>';
  }
  function draw(canvas,selected) {
    const ctx=canvas.getContext('2d'),size=canvas.width,scale=size/4420;
    const px=x=>size/2+x*scale,py=z=>size/2+z*scale;
    ctx.fillStyle='#153442';ctx.fillRect(0,0,size,size);
    ctx.fillStyle='#253e38';ctx.fillRect(0,0,size,py(1140));
    ctx.beginPath();ctx.ellipse(px(1210),py(1670),515*scale,319*scale,0,0,Math.PI*2);ctx.fill();
    const gradient=ctx.createLinearGradient(0,0,0,py(1140));
    gradient.addColorStop(0,'#9bb7b9');gradient.addColorStop(.36,'#425954');
    gradient.addColorStop(.66,'#283d36');gradient.addColorStop(1,'#4d5f42');
    ctx.fillStyle=gradient;ctx.fillRect(0,0,size,py(1140));
    ctx.lineWidth=1;ctx.strokeStyle='#e1fbe41a';
    for(let i=0;i<size;i+=size/12){
      ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,size);ctx.moveTo(0,i);ctx.lineTo(size,i);ctx.stroke();
    }
    function line(road,color,width){
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
      road.forEach(([x,z],i)=>i?ctx.lineTo(px(x),py(z)):ctx.moveTo(px(x),py(z)));ctx.stroke();
    }
    ctx.lineJoin='round';ctx.lineCap='round';
    for(const road of world.roads)line(road,'#142428',8);
    for(const road of world.roads)line(road,'#b3c8bc',3.8);
    if(mode==='trial')line(world.trialRoute,'#ff996d',6);
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 24px system-ui';
    for(const r of Japan.regions){
      const x=px(r.x),y=py(r.z);
      const name=r.id==='tokyo'?'Tokyo':r.id==='sotoyama'?'Sotoyama':r.name;
      ctx.lineWidth=7;ctx.strokeStyle='#1c3438';ctx.strokeText(name,x,y-22);
      ctx.fillStyle='#fff3dc';ctx.fillText(name,x,y-22);
      ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.fill();
    }
    const point=Japan.stops.find(s=>s.id===selected);
    if(point){
      ctx.strokeStyle='#ff9f68';ctx.lineWidth=5;ctx.beginPath();ctx.arc(px(point.x),py(point.z),16,0,Math.PI*2);ctx.stroke();
    }
    const pin=(p,color)=>{
      ctx.save();ctx.translate(px(p.x),py(p.z));ctx.rotate(-p.yaw);
      ctx.beginPath();ctx.moveTo(0,-16);ctx.lineTo(12,12);ctx.lineTo(0,7);ctx.lineTo(-12,12);ctx.closePath();
      ctx.lineWidth=4;ctx.strokeStyle='#13262d';ctx.stroke();ctx.fillStyle=color;ctx.fill();ctx.restore();
    };
    for(const friend of friends)pin(friend,'#79e7df');
    pin(car,'#ff9363');
  }
  function open(){
    if(world.id!=='japan'||(state!=='drive'&&state!=='paused'))return;
    if(state==='drive')pauseMenu();
    const racing=mode==='trial';
    const chosen={...settings,destination:Japan.regionAt(car.x,car.z).id};
    const body='<div class="jp-atlas"><canvas id="jp-atlas" width="860" height="860" aria-label="Japan road network"></canvas><section>'+
      (racing?'<h3>'+courseNames[settings.course]+'</h3><p>'+DriveEvents.title+' · Gate '+(gateIndex+1)+' of '+world.gates.length+'</p>':
        setupChoices(chosen).replace('Starting point','Fast travel'))+
      '<p class="jp-here">Current location<br><strong>'+world.districtAt(car.x,car.z)+'</strong></p></section></div>';
    function travel(){
      const pose=Japan.spawnFor(world,chosen.destination);
      if(overlaps(pose,pose.x,pose.z,traffic)){
        const alternatives=[-6,6,12,-12,18,-18].map(d=>({...pose,x:pose.x+d*Math.sin(pose.yaw),z:pose.z+d*Math.cos(pose.yaw)}));
        const free=alternatives.find(p=>!overlaps(p,p.x,p.z,traffic));
        if(!free){document.querySelector('.jp-description').textContent='Lane occupied. Choose another destination.';return}
        Object.assign(pose,free);
      }
      VehicleDynamics.resetPose(car,pose);camera=null;cameraMotion.reset();smoke.reset();effects.reset();skyState=new DriveClimate();
      renderer.invalidateWorld();renderer.japanStream.lastX=Infinity;
      renderer.panorama=null;
      const time=room?(performance.now()-room.solarStart)/1000:simTime;
      renderer.japanStream.update(car,Japan.climate(car.x,car.z,time,settings.weather),daylightAt(room?time:soloDaySeconds),true);
      resume();notify(world.districtAt(car.x,car.z));
    }
    showPanel('atlas','Japan',body,racing?[['Resume drive',resume]]:[['Travel here',travel],['Resume drive',resume]]);
    const canvas=$('jp-atlas');
    draw(canvas,racing?null:chosen.destination);
    if(racing)return;
    const picker=$('jp-location');
    function choose(id){
      picker.value=chosen.destination=id;
      document.querySelector('.jp-description').textContent=Japan.stops.find(r=>r.id===id).description;
      draw(canvas,id);
    }
    picker.onchange=()=>choose(picker.value);
    canvas.onclick=e=>{
      const rect=canvas.getBoundingClientRect(),x=((e.clientX-rect.left)/rect.width-.5)*4420,z=((e.clientY-rect.top)/rect.height-.5)*4420;
      const dist=r=>(x-r.x)**2+(z-r.z)**2;
      choose(Japan.stops.reduce((a,b)=>dist(a)<dist(b)?a:b).id);
    };
  }
  return {open,setupChoices,courseLabel,courseNames};
})();
