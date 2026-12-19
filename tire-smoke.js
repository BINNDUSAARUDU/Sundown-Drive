/* Rear-wheel smoke and spray. The particles stay in world space while the
   camera or the vehicle moves. All vehicle distances are in metres. */
class TireSmoke {
  constructor(canvas){
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d',{alpha:true});
    this.pool=Array.from({length:112},()=>({life:0,age:0}));
    this.emitters=new Map();
    this.sprites=new Map();
    this.next=0;
    this.time=0;
    this.weather=null;
    this.wasDrawn=false;
  }
  reset(){
    for(const puff of this.pool)puff.life=0;
    this.emitters.clear();
    this.next=0;this.time=0;
    if(this.ctx)this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);
    this.wasDrawn=false;
  }
  sprite(kind,variant){
    const key=kind+variant;
    if(this.sprites.has(key))return this.sprites.get(key);
    const sheet=document.createElement('canvas'),size=80;
    sheet.width=sheet.height=size;
    const ctx=sheet.getContext('2d');
    const colors={rubber:[201,195,191],dust:[199,167,126],rain:[182,204,211],winter:[229,237,243]};
    const [r,g,b]=colors[kind];
    // Several soft lobes give each puff a ragged, translucent edge.
    let seed=9215+variant*793;
    const random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
    for(let i=0;i<11;i++){
      const angle=random()*Math.PI*2,dist=random()*18,rad=14+random()*11;
      const x=size/2+Math.cos(angle)*dist,y=size/2+Math.sin(angle)*dist;
      const grad=ctx.createRadialGradient(x,y,0,x,y,rad);
      const shade=Math.floor(14*random())-7;
      const ink=(alpha)=>'rgba('+(r+shade)+','+(g+shade)+','+(b+shade)+','+alpha+')';
      grad.addColorStop(0,ink(.40));grad.addColorStop(.43,ink(.25));grad.addColorStop(.82,ink(.06));grad.addColorStop(1,ink(0));
      ctx.fillStyle=grad;ctx.fillRect(x-rad,y-rad,rad*2,rad*2);
    }
    this.sprites.set(key,sheet);
    return sheet;
  }
  emit(car,id,dt,weather,eye){
    if(!Number.isFinite(car.x)||!Number.isFinite(car.z)||!Number.isFinite(car.yaw))return;
    const distance=Math.hypot(eye[0]-car.x,eye[2]-car.z);
    if(distance>88)return;
    let state=this.emitters.get(id);
    if(!state){
      state={credit:0,wasDown:false,burst:0,access:this.time,side:1};
      this.emitters.set(id,state);
    }
    state.access=this.time;
    const gas=Math.max(0,Math.min(1,Number(car.throttle??car.gas??0)||0));
    const speed=Math.abs(car.speed||0),sin=Math.sin(car.yaw),cos=Math.cos(car.yaw);
    if(gas>.15&&!state.wasDown)state.burst=speed<13?1:0;
    state.wasDown=gas>.15;state.burst=Math.max(0,state.burst-dt*.8);
    if(!state.wasDown&&speed<2){state.credit=0;return}
    const vx=Number.isFinite(car.vx)?car.vx:-sin*speed,vz=Number.isFinite(car.vz)?car.vz:-cos*speed;
    const lateralVelocity=vx*cos-vz*sin,yawRate=Math.abs(car.yawRate||0);
    const lateral=Math.abs(lateralVelocity+1.4*(car.yawRate||0));
    const slide=Math.min(1,Math.max(0,(lateral-.68)/4.3));
    const handAmount=Math.max(0,Math.min(1,Number(car.handbrake||car.hand)||0));
    const handSlide=handAmount*Math.min(1,speed/8);
    const launch=(.16+.84*state.burst)*Math.max(0,1-speed/14);
    let intensity=gas*Math.max(launch,slide*.91,handSlide*.90);
    const paved=car.onRoad??(typeof onRoad==='function'?onRoad(car.x,car.z):true);
    const kind=weather==='winter'?'winter':weather==='rain'?'rain':paved?'rubber':'dust';
    if(!paved)intensity=Math.max(intensity,.23*gas*Math.min(1,speed/5));
    const wheels=car.wheels||[];
    const rearStart=wheels.length>=4?2:0;
    let rearAngle=0,rearRatio=0,legacySlip=0;
    for(let i=0;i<wheels.length;i++){
      const angle=Math.abs(wheels[i].slipAngle||0),ratio=Math.abs(wheels[i].slipRatio||0);
      legacySlip=Math.max(legacySlip,angle,ratio*.75);
      if(i>=rearStart){rearAngle=Math.max(rearAngle,angle);rearRatio=Math.max(rearRatio,ratio)}
    }
    const tireSlip=Math.max(Math.min(1,Math.max(0,(rearAngle-.10)/.48)),
      Math.min(1,Math.max(0,(rearRatio-.12)/.68)));
    const lateralSlip=Math.min(1,Math.max(0,(Math.abs(lateralVelocity)-1.1)/5.2));
    const yawSlip=Math.min(1,Math.max(0,(yawRate-.22)/1.15));
    const drift=Math.min(1,tireSlip*.44+lateralSlip*.34+yawSlip*.14+handSlide*.20);
    const heavyDrift=Math.min(1,Math.max(0,(drift-.22)/.62));
    intensity=Math.max(intensity,Math.min(1,Math.max(0,legacySlip-.18)*2)*Math.min(1,speed/6),
      drift*.88,handSlide*.82);
    if(kind!=='rubber')intensity=Math.max(intensity*.68,Math.min(.8,speed*.024));
    if(intensity<.07){state.credit=0;return}
    if(kind==='rain'&&car.sprayDepth)intensity*=.33+Math.max(...car.sprayDepth);
    const density=(id==='@driver'?1:.74)*Math.max(.25,1-distance/125);
    const rate=(8+26*intensity+34*heavyDrift)*density*(kind==='rain'&&car.sprayDepth?[.55,1,1.38,1.8][WeatherGraphics.prefs.splash]:1);
    state.credit=Math.min(4,state.credit+dt*rate);
    while(state.credit>=1){
      state.credit--;
      const p=this.pool[this.next];this.next=(this.next+1)%this.pool.length;
      const side=state.side;state.side=-side;
      const lateralOffset=side*((car.model==='supra'?.765:1)+Math.random()*.12);
      const rear=(car.model==='supra'?1.32:1.41)+Math.random()*.31;
      const free=kind==='rubber'||kind==='dust';
      p.x=car.x+cos*lateralOffset+sin*rear;
      p.z=car.z-sin*lateralOffset+cos*rear;
      p.y=(car.heave||0)+.10+Math.random()*.09;
      const back=.54+Math.random()*.9,out=.38+Math.random()*.76;
      p.vx=vx*.13+sin*back+cos*out*side;
      p.vz=vz*.13+cos*back-sin*out*side;
      p.vy=(free?.49:.31)+Math.random()*.35;
      p.age=0;p.life=(free?1.14:1.02)+Math.random()*.79+heavyDrift*.85;
      p.radius=(.28+Math.random()*.15)*(1+intensity*.16+heavyDrift*1.25);
      p.growth=(free?.74:.61)+Math.random()*.46+heavyDrift*.55;
      p.seed=Math.random()*6.28;
      p.strength=(.30+.42*intensity+heavyDrift*.22)*(kind==='rain'?.70:1);
      p.sprite=this.sprite(kind,(Math.random()*4)|0);
      p.owner=id;
    }
  }
  project(x,y,z,view){
    const dx=x-view.eye[0],dy=y-view.eye[1],dz=z-view.eye[2];
    const depth=dx*view.f[0]+dy*view.f[1]+dz*view.f[2];
    if(depth<.35)return null;
    const k=view.focal/depth;
    return {x:view.width*.5+(dx*view.r[0]+dz*view.r[2])*k,
      y:view.height*.5-(dx*view.u[0]+dy*view.u[1]+dz*view.u[2])*k,k,depth};
  }
  maskCar(car,view){
    const center=this.project(car.x,(car.heave||0)+.6,car.z,view);
    if(!center||center.depth>75)return;
    const cos=Math.cos(car.yaw),sin=Math.sin(car.yaw),points=[];
    // Form a screen-space hull of the bumper, shoulder and cabin. Smoke can
    // spread beyond the tires without painting over glass or body panels.
    for(const [along,height,halfWidth] of [[-2.27,.26,.71],[-1.70,.71,.91],[-.58,1.17,.72],[.48,1.28,.66],[1.21,.90,.88],[2.20,.66,.90],[2.24,.28,.84]]){
      for(const side of [-1,1]){
        const x=side*halfWidth;
        const pt=this.project(car.x+x*cos+along*sin,(car.heave||0)+height,car.z-x*sin+along*cos,view);
        if(pt)points.push(pt);
      }
    }
    if(points.length<3)return;
    points.sort((a,b)=>a.x-b.x||a.y-b.y);
    const cross=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
    const hull=[];
    for(const p of points){while(hull.length>=2&&cross(hull[hull.length-2],hull[hull.length-1],p)<=0)hull.pop();hull.push(p)}
    const lower=hull.length;
    for(let i=points.length-2;i>=0;i--){const p=points[i];while(hull.length>lower&&cross(hull[hull.length-2],hull[hull.length-1],p)<=0)hull.pop();hull.push(p)}
    const ctx=this.ctx;
    ctx.beginPath();ctx.moveTo(hull[0].x,hull[0].y);
    for(let i=1;i<hull.length;i++)ctx.lineTo(hull[i].x,hull[i].y);
    ctx.closePath();ctx.fill();
  }
  frame(dt,camera,local,remotes=[],weather='summer'){
    if(!camera||!local||!this.ctx||this.canvas.hidden)return;
    if(weather!==this.weather){this.reset();this.weather=weather}
    dt=Math.max(0,Math.min(.10,dt||0));this.time+=dt;
    const canvas=this.canvas,cw=canvas.clientWidth,ch=canvas.clientHeight;
    if(!cw||!ch)return;
    const scale=Math.min(1,1200/cw,850/ch);
    const width=Math.max(1,Math.round(cw*scale)),height=Math.max(1,Math.round(ch*scale));
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;this.wasDrawn=false}
    const ctx=this.ctx;
    if(this.wasDrawn){ctx.clearRect(0,0,width,height);this.wasDrawn=false}
    this.emit(local,'@driver',dt,weather,camera.eye);
    const remoteCount=Math.min(12,remotes?.length||0);
    for(let i=0;i<remoteCount;i++)if(remotes[i])this.emit(remotes[i],'remote:'+(remotes[i].id??i),dt,weather,camera.eye);
    for(const [id,state] of this.emitters)if(this.time-state.access>3)this.emitters.delete(id);
    const f=Vec.unit(Vec.sub(camera.target,camera.eye)),r=camera.right||Vec.unit(Vec.cross(f,[0,1,0])),u=Vec.cross(r,f);
    const view={f,r,u,eye:camera.eye,width,height,focal:height/(2*Math.tan(camera.fov*.5))};
    const hood=Math.hypot(camera.eye[0]-local.x,camera.eye[2]-local.z)<2.1;
    const ordered=[];
    for(const p of this.pool){
      if(p.age>=p.life)continue;
      p.age+=dt;if(p.age>=p.life)continue;
      const drag=1/(1+dt*.76);
      p.vx*=drag;p.vz*=drag;
      p.x+=(p.vx+.17+Math.sin(p.seed+p.age*2)*.22)*dt;
      p.z+=(p.vz+Math.cos(p.seed+p.age*1.6)*.13)*dt;p.y+=p.vy*dt;
      if(hood&&p.owner==='@driver')continue;
      const screen=this.project(p.x,p.y,p.z,view);
      if(!screen||screen.depth<.65)continue;
      const radius=(p.radius+p.growth*p.age)*screen.k;
      if(radius<.6||screen.x+radius<0||screen.x-radius>width||screen.y+radius<0||screen.y-radius>height)continue;
      p.screen=screen;p.pixelRadius=Math.min(radius,height*.23);ordered.push(p);
    }
    if(!ordered.length)return;
    ordered.sort((a,b)=>b.screen.depth-a.screen.depth);
    for(const p of ordered){
      const t=p.age/p.life,radius=p.pixelRadius;
      ctx.globalAlpha=p.strength*Math.min(1,t*9)*(1-t)*(1-t);
      ctx.drawImage(p.sprite,p.screen.x-radius,p.screen.y-radius*.81,radius*2,radius*1.62);
    }
    ctx.globalAlpha=1;ctx.globalCompositeOperation='destination-out';ctx.fillStyle='#000';
    if(!hood)this.maskCar(local,view);
    for(let i=0;i<remoteCount;i++)if(remotes[i])this.maskCar(remotes[i],view);
    ctx.globalCompositeOperation='source-over';this.wasDrawn=true;
  }
}
