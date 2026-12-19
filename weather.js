'use strict';
const WeatherGraphics=(()=>{
  const labels={rain:'Rain',drops:'Water droplets',snow:'Snow accumulation',splash:'Water splashes',
    dirt:'Mud and dust',reflection:'Reflections',cloud:'Clouds',particles:'Weather particles',glass:'Windshield effects'};
  const levels=['Low','Medium','High','Ultra'];
  function normalize(raw={}){
    const clean={};
    for(const k in labels)clean[k]=Number.isInteger(raw?.[k])&&levels[raw[k]]?raw[k]:1;
    clean.fixed=raw?.fixed===true;
    return clean;
  }
  const prefs=normalize();
  function load(){
    try{Object.assign(prefs,normalize(JSON.parse(localStorage.getItem('sundown.visual.1'))))}catch{}
  }
  function apply(v){
    Object.assign(prefs,normalize(v));
    try{localStorage.setItem('sundown.visual.1',JSON.stringify(prefs))}catch{}
  }
  load();
  return {prefs,levels,labels,normalize,apply,load};
})();
// Accumulated lens droplets live in normalized glass coordinates. Both renderers
// consume the same packed refraction field and wiper sweep, independent of DPI.
// A shared curved pane keeps wet pixels and physical blades in the same
// coordinates. The Supra profile was measured from its original glazing.
const Windshield=(()=>{
  function mount(p){
    const h=p.preset?.cgHeight??.48;
    return multiply(modelMatrix(p.x,h+(p.heave||0)+(p.model==='supra'?0:.034),p.z,p.yaw,p.roll,p.pitch),modelMatrix(0,-h,0,0));
  }
  function onGlass(id,u,v,lift=0){
    const t=1-v,supra=id==='supra',prototype=id==='vortex';
    const x=(u-.5)*(supra?1.37-.32*t:prototype?.845-.11*t:1.43-.31*t);
    if(supra)return [x,.882+.274*t+lift,-.693+.57*t+.34*x*x-lift*.6];
    if(prototype)return [x,.683+.40*t+lift,-1.08+.586*t+.13*x*x-lift*.6];
    return [x,.789+.376*t+lift,-1.0+.49*t+.09*x*x-lift*.65];
  }
  function transform(m,a){
    return [0,1,2].map(i=>m[i]*a[0]+m[i+4]*a[1]+m[i+8]*a[2]+m[i+12]);
  }
  function projection(p,view,aspect){
    const m=mount(p),s=.5/Math.tan(view.fov/2);
    return (u,v)=>{
      const point=Vec.sub(transform(m,onGlass(p.model,u,v)),view.eye),depth=Vec.dot(point,view.forward);
      return depth<.12?[-1,-1]:[.5+s*Vec.dot(point,view.right)/(aspect*depth),.5-s*Vec.dot(point,view.up)/depth];
    };
  }
  function draw(r,p,view,submit){
    if(p.model==='apex'||view.mode===3||view.bank?.cut||!r.effects.glass)return;
    if(!r.blade){
      const b=new MeshBuilder();
      b.box(0,0,.5,1,1,1,'#121920',5);
      b.box(0,.48,.5,.39,.15,1,'#54606b',3);
      r.blade=r.upload(b);
    }
    const m=mount(p),glass=r.effects.glass;
    function bar(a,b,size){
      const v=Vec.sub(b,a),k=Vec.unit(v),i=Vec.unit(Vec.cross([0,1,0],k)),j=Vec.cross(k,i);
      submit(r.blade,multiply(m,new Float32Array([...i.map(x=>x*size),0,...j.map(x=>x*size),0,...v,0,...a,1])));
    }
    for(const pivot of [.115,.523]){
      const at=(t,lift)=>onGlass(p.model,...glass.endpoints(pivot,t),lift);
      for(let i=0;i<5;i++)bar(at(.16+i*.168,.012),at(.16+(i+1)*.168,.012),.014);
      bar(at(0,.025),at(.28,.036),.013);
      bar(at(.28,.036),at(.57,.018),.013);
    }
  }
  return {mount,onGlass,transform,projection,draw};
})();
class RainGlass {
  constructor(){this.reset()}
  reset(){
    this.clearArc=new Float32Array(32);
    this.drops=[];this.phase=0;this.rest=0;this.angle=.072;this.rate=0;
    this.carry=0;this.active=false;this.seed=71583;this.moving=false;
  }
  rand(){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;return this.seed/4294967296}
  endpoints(x,t){return [x+.445*t*Math.cos(this.angle),.994-.922*t*Math.sin(this.angle)]}
  swept(x,y,lo,hi){
    for(const pivot of [.115,.523]){
      const dx=(x-pivot)/.445,dy=(.994-y)/.922;
      const d=dx*dx+dy*dy;
      if(d<.0256||d>1.005)continue;
      const a=Math.atan2(dy,dx);
      if(a>=lo-.027&&a<=hi+.027)return true;
    }
    return false;
  }
  exterior(u,v){
    let wiped=0;
    for(const pivot of [.115,.523]){
      const dx=(u-pivot)/.445,dy=(.994-v)/.922,r=dx*dx+dy*dy;
      if(r<.0256||r>1.005)continue;
      const k=Math.floor(Math.atan2(dy,dx)*32/1.84);
      if(k>=0&&k<32)wiped=Math.max(wiped,this.clearArc[k]);
    }
    return wiped;
  }
  step(dt,air,car,view,mode,aspect,quality){
    const fx=WeatherGraphics.prefs;
    const h=Math.min(quality==='ultra'?768:quality==='standard'?544:352,[216,336,480,704][fx.glass]);
    const w=Math.max(80,Math.min(1152,Math.round(h*aspect)));
    if(!this.field||w!==this.w||h!==this.h){
      this.field=new Uint8Array(w*h*4);this.w=w;this.h=h;
    }
    const ms=Math.abs(car.speed),hood=view.mode===4||view.mode===6;
    const inside=hood&&!view.bank?.cut&&car.model!=='apex';
    const project=inside?Windshield.projection(car,view,aspect):null;
    const wet=air.rain+.18*air.snow;
    const speed=car.model==='apex'?0:mode==='on'||mode==='high'?1.42:mode==='low'?.67:mode==='auto'&&wet>.065?.60+wet*.7:0;
    const before=this.angle;
    this.rest=Math.max(0,this.rest-dt);
    if((speed&&this.rest===0)||this.phase){
      this.phase+=dt*(speed||1.12);
      if(this.phase>=1){
        this.phase=0;this.rest=mode==='auto'?1.55*(1-wet)**2:.07;
      }
    }
    this.angle=.072+1.705*(.5-.5*Math.cos(2*Math.PI*this.phase));
    this.rate=Math.min(1,Math.abs(this.angle-before)/Math.max(.001,dt)*.19);
    this.moving=this.phase>0;
    let lo=Math.min(this.angle,before),hi=Math.max(this.angle,before);
    // Include the turning point even if it occurred between two frames.
    if(this.phase>=.5&&this.phase-dt*(speed||1.12)<.5)hi=1.777;
    for(let j=0;j<32;j++){
      const a=(j+.5)*1.84/32;
      this.clearArc[j]=(this.moving||before!==this.angle)&&a>=lo-.03&&a<=hi+.03?1:
        Math.max(0,this.clearArc[j]-dt*wet*.72);
    }
    const cross=air.windX*view.right[0]+air.windZ*view.right[2];
    const amount=(car.model==='apex'?0:[40,65,89,116][fx.drops])*wet*(1+ms*.018)*Math.min(1.4,aspect*.78);
    this.carry+=amount*dt;
    while(this.carry>=1){
      this.carry--;
      if(this.drops.length>=[130,250,395,565][fx.glass])continue;
      const size=this.rand()**3;
      this.drops.push({x:this.rand(),y:this.rand(),r:.0032+.0094*size,
        life:1.9+this.rand()*4.2,seed:this.rand()*6.28,v:0,sticky:this.rand()*.78});
    }
    if(!this.drops.length){this.active=false;return}
    if(inside)this.field.fill(0);
    let count=0;
    for(const d of this.drops){
      d.life-=dt;
      const free=Math.max(0,d.r*94+ms*.007-d.sticky);
      d.v+=(free*(.105-ms*.0039)-d.v)*(1-Math.exp(-dt*5));
      d.x+=dt*free*(.016*cross+.015*Math.sin(d.life*6+d.seed)+ms*.003*(d.x-.5)-.072*(car.yawRate||0));
      d.y+=dt*d.v;
      if(d.life<0||d.x<-.02||d.x>1.02||d.y<-.02||d.y>1.02)continue;
      if((this.moving||before!==this.angle)&&this.swept(d.x,d.y,lo,hi))continue;
      this.drops[count++]=d;
      if(!inside)continue;
      const r=Math.max(1.15,d.r*h*Math.min(1,d.life*2.7));
      const yRadius=r*(1+.35*free+Math.abs(d.v)*3.6);
      const [u,v]=project(d.x,d.y),cx=u*w,cy=v*h;
      const X=Math.min(w-1,Math.ceil(cx+r)),Y=Math.min(h-1,Math.ceil(cy+yRadius));
      for(let y=Math.max(0,Math.floor(cy-yRadius));y<=Y;y++){
        const v=(y-cy)/yRadius;
        for(let x=Math.max(0,Math.floor(cx-r));x<=X;x++){
          const u=(x-cx)/r,dist=u*u+v*v;
          if(dist>=1)continue;
          const k=(y*w+x)*4,mix=Math.min(1,(1-dist)*3.9,d.life*3);
          const shine=Math.max(0,1-((u+.31)**2+(v+.52)**2)*9);
          this.field[k]=128-u*107;this.field[k+1]=128-v*111;
          this.field[k+2]=Math.min(255,76+shine*165+Math.max(0,v)*97);
          this.field[k+3]=mix*232;
        }
      }
    }
    this.drops.length=count;this.active=inside&&count>0;
  }
  distortCPU(image,w,h){
    if(!this.active)return;
    if(this.copy?.length!==image.length)this.copy=new Uint32Array(image.length);
    this.copy.set(image);
    const field=this.field,scale=h*.017;
    for(let y=0;y<h;y++){
      const row=Math.floor(y*this.h/h)*this.w;
      for(let x=0;x<w;x++){
        const k=4*(row+Math.floor(x*this.w/w));
        if(!field[k+3])continue;
        const xx=Math.max(0,Math.min(w-1,Math.round(x+(field[k]-128)*scale/128)));
        const yy=Math.max(0,Math.min(h-1,Math.round(y+(field[k+1]-128)*scale/128)));
        const a=this.copy[y*w+x],b=this.copy[yy*w+xx],t=field[k+3]/255,shine=(field[k+2]-99)*.85;
        let rgb=0xff000000;
        for(let shift=0;shift<=16;shift+=8){
          const value=(a>>>shift&255)*(1-t)+((b>>>shift&255)+shine)*t;
          rgb|=Math.min(255,Math.max(0,value))<<shift;
        }
        image[y*w+x]=rgb;
      }
    }
  }
}

// Material history belongs to the local car and survives camera/season changes.
// Water depth comes from the solver's contact patches, read only.
class VehicleFilm{
  constructor(){
    this.spray=Array.from({length:224},()=>({life:0}));
    this.depth=new Float32Array(4);this.credit=new Float32Array(4);
    this.reset();
  }
  reset(){
    this.wet=this.snow=this.mud=this.dust=this.lower=this.flow=this.cross=this.fall=this.next=0;
    this.depth.fill(0);this.credit.fill(0);
    for(const q of this.spray)q.life=0;
  }
  step(dt,p,a,sun){
    const sat=x=>Math.max(0,Math.min(1,x)),speed=Math.abs(p.speed),move=sat(speed/22);
    const c=this.c=Math.cos(p.yaw),s=this.s=Math.sin(p.yaw);
    const wx=a.windX||0,wz=a.windZ||0,side=wx*c-wz*s,along=wx*s+wz*c;
    const exposed=1-(a.tunnel||0),rain=a.rain*exposed;
    const highland=(a.region==='sotoyama'||a.region==='takashiro')?9:0;
    const temp=this.temp=a.temperature??(7+13*sun.day-28*a.snow-4*a.rain-highland-Math.min(8,Math.max(0,p.heave||0)*.006));
    const melt=Math.min(this.snow,dt*(.007*Math.max(0,temp)+.08*rain));
    this.snow=sat(this.snow-melt+dt*(.068*a.snow*exposed*sat((3-temp)/4)*(1-this.snow)-this.snow*(.001+speed*speed*.000057)));
    this.wet=sat(this.wet+melt*.82+dt*(.49*rain*(1-this.wet)-this.wet*(.029+.003*Math.max(0,temp)+.0017*speed)));
    this.flow+=dt*(p.speed+along)*.0036;this.cross+=dt*side*.004;this.fall+=dt*.046;
    let water=0,loose=0;
    const budget=WeatherGraphics.prefs.splash,rate=12+budget*15;
    for(let i=0;i<4;i++){
      // Replay samples carry pose and speed, without tire telemetry.
      const w=p.wheels?.[i];
      if(!w){this.depth[i]=0;continue}
      const off=w.surface==='Grass'||w.surface==='Gravel';
      let depth=0;
      if(w.load>20){
        if(off)loose+=.25;
        if(w.surface!=='Ice'&&w.surface!=='Snow'){
          for(const patch of w.samples)depth+=patch.wetness||0;
          depth=sat(Math.max(depth/w.samples.length,a.wet*(off?.54:.18),w.surface==='Standing Water'?.81:0));
        }
      }
      this.depth[i]=depth;water+=depth*.25;
      this.credit[i]+=dt*rate*depth*sat((speed-1.8)/19);
      while(this.credit[i]>=1){
        this.credit[i]--;
        const q=this.spray[this.next++%this.spray.length],l=w.x+w.side*.155;
        const kick=w.side*(.65+depth*move*(1.4+Math.random()*4)),trail=Math.random()*.48;
        q.x=p.x+c*l+s*w.z;q.z=p.z-s*l+c*w.z;q.y=(p.heave||0)+.09;
        q.vx=p.vx*trail+c*kick+wx*.25;q.vz=p.vz*trail-s*kick+wz*.25;
        q.vy=1+Math.random()*(1.1+4*depth*move);q.life=.18+Math.random()*.3;q.side=w.side;
      }
    }
    for(const q of this.spray)if(q.life>0){
      q.life-=dt;q.vy-=12*dt;q.x+=q.vx*dt;q.z+=q.vz*dt;q.y+=q.vy*dt;
    }
    this.lower=sat(this.lower+dt*(water*move*2*(1-this.lower)-this.lower*(.07+.002*speed)));
    const wash=rain*.19+water*move*.48;
    this.mud=sat(this.mud+dt*(loose*move*water*.62*(1-this.mud)-wash*this.mud*(1-.88*loose)));
    this.dust=sat(this.dust+dt*(loose*move*(1-water)*(1-rain)*.21*(1-this.dust)-this.dust*(2.4*wash+.003)));
  }
  draw(ctx,project,p,view,F){
    if(view.mode===4||view.mode===6||view.mode===3)return;
    const side=(view.eye[0]-p.x)*this.c-(view.eye[2]-p.z)*this.s;
    ctx.save();ctx.strokeStyle='#cbe5f5';ctx.lineCap='round';
    for(const q of this.spray){
      if(q.life<=0||q.y<p.heave||side*q.side<-.8)continue;
      const a=project(q.x,q.y,q.z);if(!a)continue;
      const b=project(q.x-q.vx*.004,q.y-q.vy*.017,q.z-q.vz*.004);if(!b)continue;
      ctx.globalAlpha=Math.min(.54,q.life*1.9);ctx.lineWidth=Math.max(.65,Math.min(3,F*.009/a[2]));
      ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();
    }
    ctx.restore();
  }
  get active(){return this.wet+this.lower+this.snow+this.mud+this.dust>.003}
}

class DriveWeatherFX {
  constructor(canvas){
    this.canvas=canvas;this.ctx=canvas.getContext('2d');this.glass=new RainGlass();this.film=new VehicleFilm();
    this.cabin=typeof Cabin==='function'?new Cabin():null;
    this.particles=[];this.lightMode='auto';this.wiperMode='auto';
    try{const v=localStorage.getItem('sundown.wipers');if(['high','low','off'].includes(v))this.wiperMode=v}catch{}
  }
  reset(){this.cabin?.reset();this.film.reset();this.glass.reset();this.particles.length=0;this.origin=null}
  cycle(key){
    const names={lightMode:'Headlamps',wiperMode:'Wipers'};
    const modes=key==='wiperMode'?['auto','low','high','off']:['auto','on','off'];
    this[key]=modes[(modes.indexOf(this[key])+1)%modes.length];
    if(key==='wiperMode'){
      this.glass.rest=0;
      try{localStorage.setItem('sundown.wipers',this[key])}catch{}
    }
    notify(names[key]+' · '+this[key].toUpperCase());
  }
  indicators(){
    for(const [key,lit] of [['lightMode',this.lights.head>.05],['wiperMode',this.glass.moving||['low','high'].includes(this.wiperMode)]]){
      const button=$(key),mode=this[key],name=key==='lightMode'?'Headlamps':'Wipers';
      if(button.dataset.switch!==mode){
        button.dataset.switch=mode;
        button.setAttribute('aria-label',name+' '+mode);
        button.title=name+' · '+mode+' ('+(key==='lightMode'?'L':'K')+')';
      }
      button.classList.toggle('lit',lit);
    }
  }
  update(dt,view,p,air,cycle,profile){
    const canvas=this.canvas;
    canvas.hidden=false;
    const scale=Math.min(2,window.devicePixelRatio||1,[1080,1650,2400,3840][WeatherGraphics.prefs.particles]/Math.max(canvas.clientWidth,canvas.clientHeight));
    const w=Math.max(2,Math.round(canvas.clientWidth*scale)),h=Math.max(2,Math.round(canvas.clientHeight*scale));
    if(w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h}
    this.cabin?.prepare(p,view,w,h);
    this.air=air;this.sun=cycle;this.pose=p;this.view=view;this.dt=dt;
    this.lights=driveLights(world,p,cycle,air,this.lightMode);
    if(this.origin&&Math.hypot(this.origin[0]-p.x,this.origin[1]-p.z)>40){
      this.particles.length=0;
      for(const q of this.film.spray)q.life=0;
    }
    this.origin=[p.x,p.z];
    this.film.step(dt,p,air,cycle);
    this.glass.step(dt,air,p,view,this.wiperMode,w/h,profile);
    this.indicators();
    this.particleBudget=(profile==='smooth'?470:profile==='ultra'?1280:825)*[.54,1,1.28,1.65][WeatherGraphics.prefs.particles];
  }
  draw(renderer){
    const ctx=this.ctx,{width:w,height:h}=this.canvas;
    const {air,view,dt,pose:p,lights,sun}=this;
    ctx.clearRect(0,0,w,h);
    const f=view.forward,r=view.right,u=view.up,e=view.eye,F=h*.5/Math.tan(view.fov*.5);
    const project=(x,y,z)=>{
      const delta=[x-e[0],y-e[1],z-e[2]],depth=Vec.dot(delta,f);
      if(depth<.23)return;
      const X=w*.5+Vec.dot(delta,r)*F/depth,Y=h*.5-Vec.dot(delta,u)*F/depth;
      if(X<-.25*w||X>1.25*w||Y<-.25*h||Y>1.25*h)return;
      return [X,Y,depth];
    };
    const visible=pt=>{
      const a=project(...pt);
      if(!a)return;
      if(renderer.depth instanceof Float32Array){
        const ix=Math.floor(a[0]*renderer.width/w),iy=Math.floor(a[1]*renderer.height/h);
        if(ix>=0&&ix<renderer.width&&iy>=0&&iy<renderer.height&&renderer.depth[iy*renderer.width+ix]>1/Math.max(.1,a[2]-.5))return;
      }else if(DriveView.obstruction(world,e,pt)<.993)return;
      return a;
    };
    const glow=(x,y,radius,rgb,strength)=>{
      const g=ctx.createRadialGradient(x,y,0,x,y,radius);
      g.addColorStop(0,'rgba('+rgb+','+strength+')');
      g.addColorStop(.23,'rgba('+rgb+','+(strength*.42)+')');
      g.addColorStop(1,'rgba('+rgb+',0)');
      ctx.fillStyle=g;ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
    };
    ctx.save();ctx.globalCompositeOperation='lighter';
    // Scattered halos remain visible at the subpixel size of distant lamps.
    for(const {pt,d} of lights.list.slice(0,32)){
      const a=visible(pt);if(!a)continue;
      const scale=Math.min(h*.09,F*2.5/a[2]);
      const power=lights.lamps*(1-lightRamp(80,125,Math.sqrt(d)));
      glow(a[0],a[1],scale*(1+.8*air.storm),'255,177,81',power*(.26+.22*air.storm));
      glow(a[0],a[1],Math.max(2,scale*.17),'255,226,176',power*.79);
    }
    if(!renderer.gl&&sun.sun[1]>0){
      // Depth-tested radial scattering fallback for software graphics.
      const a=project(...e.map((v,i)=>v+sun.sun[i]*400));
      if(a){
        this.scatter(ctx,renderer,w,h,a,sun,air);
        const ix=Math.floor(a[0]*renderer.width/w),iy=Math.floor(a[1]*renderer.height/h);
        if(ix>=0&&ix<renderer.width&&iy>=0&&iy<renderer.height&&!renderer.depth[iy*renderer.width+ix]){
          ctx.fillStyle='rgba(255,239,180,'+(1-air.storm)+')';
          ctx.beginPath();ctx.arc(a[0],a[1],F*.017,0,Math.PI*2);ctx.fill();
          glow(a[0],a[1],.48*h,'255,163,67',(.26+.17*sun.warm)*(1-air.storm));
        }
      }
    }
    if((view.mode<2||view.mode===5)&&((e[0]-p.x)*Math.sin(p.yaw)+(e[2]-p.z)*Math.cos(p.yaw))>1.6){
      const m=modelMatrix(p.x,.034+p.heave,p.z,p.yaw,p.roll,p.pitch);
      const dots=p.model==='supra'?[[-.454,.79,2.16],[.454,.79,2.16],[-.358,.79,2.20],[.358,.79,2.20],[0,.921,2.18]]:p.model==='apex'?[[0,.407,1.995]]:p.model==='vortex'?[[-.75,.57,2.267],[.75,.57,2.267],[0,.52,2.3]]:[[-.71,.727,2.32],[.71,.727,2.32],[0,.694,2.32]];
      if(p.indicator&&p.tick%270<136){
        const a=project(...[0,1,2].map(i=>m[i]*p.indicator*(p.model==='apex'?.57:p.model==='supra'?.546:.8)+m[4+i]*dots[0][1]+m[8+i]*dots[0][2]+m[12+i]));
        if(a){glow(a[0],a[1],F*.23/a[2],'255,135,17',.85);glow(a[0],a[1],F*.09/a[2],'255,195,60',1)}
      }
      for(const [x,y,z] of dots){
        const a=project(...[0,1,2].map(i=>m[i]*x+m[4+i]*y+m[8+i]*z+m[12+i]));if(!a)continue;
        const radius=F*.35/a[2];
        glow(a[0],a[1],radius,'255,22,9',lights.brake?.69:.076+.08*lights.head);
        if(lights.brake)glow(a[0],a[1],radius*.27,'255,86,46',.78);
      }
    }
    ctx.restore();
    this.film.draw(ctx,project,p,view,F);
    this.precipitation(ctx,w,h,e,r,u,f,F);

    if((view.mode===4||view.mode===6)&&!view.bank?.cut&&p.model!=='supra')this.dashboard(ctx,w,h,p,view.mode===6);
    this.cabin?.draw(ctx,w,h,renderer,p,view);
  }
  // CPU fallback. Sample the current inverse-depth buffer along solar rays
  // even when a building hides the disk. Near surfaces terminate the path.
  scatter(ctx,r,w,h,sunPoint,sun,air){
    if(air.storm>.96||!r.depth||typeof document==='undefined')return;
    const W=104,H=Math.max(30,Math.round(W*h/w));
    if(this.rays?.height!==H){
      const c=this.rays=document.createElement('canvas');c.width=W;c.height=H;
      this.rayCtx=c.getContext('2d');this.rayImg=this.rayCtx.createImageData(W,H);
    }
    const sx=sunPoint[0]/w,sy=sunPoint[1]/h,buf=this.rayImg.data;
    const power=(27+45*sun.warm)*(1-air.storm)*lightRamp(0,.085,sun.sun[1]);
    const rw=r.width,rh=r.height;
    for(let j=0;j<H;j++)for(let i=0;i<W;i++){
      const x=(i+.5)/W,y=(j+.5)/H,dx=sx-x,dy=sy-y,k=4*(i+j*W);
      const fade=1-lightRamp(.005,.49,dx*dx*w*w/(h*h)+dy*dy);
      const z=r.depth[(x*rw|0)+(y*rh|0)*rw];
      if(!fade||z>.32){buf[k+3]=0;continue}
      let aperture=0;
      for(let t=.05;t<.97;t+=.1){
        const a=x+t*dx,b=y+t*dy;
        if(a<0||a>=1||b<0||b>=1)break;
        const sample=r.depth[(a*rw|0)+(b*rh|0)*rw];
        if(!sample||sample<.006)aperture+=.134*(1-.5*t);
      }
      buf[k]=255;buf[k+1]=235-77*sun.warm;buf[k+2]=178-100*sun.warm;
      buf[k+3]=power*fade*aperture*aperture*(1-lightRamp(.026,.32,z));
    }
    this.rayCtx.putImageData(this.rayImg,0,0);ctx.drawImage(this.rays,0,0,w,h);
  }
  // Screen-space binnacle, live tachometer, A-pillars and a turning rim.
  dashboard(ctx,w,h,p,dash){
    ctx.save();
    const body=ctx.createLinearGradient(0,h*.73,0,h);
    body.addColorStop(0,'#45464b');body.addColorStop(.3,'#181c22');body.addColorStop(1,'#090b11');
    ctx.fillStyle=body;ctx.strokeStyle='#616367';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(0,h*.79);ctx.quadraticCurveTo(w*.55,h*.70,w,h*.8);
    ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.fill();ctx.stroke();
    for(const dir of [1,-1]){
      ctx.save();if(dir<0){ctx.translate(w,0);ctx.scale(-1,1)}
      ctx.fillStyle='#14171d';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(w*.2,0);ctx.lineTo(0,h*.69);
      ctx.lineTo(0,h*.52);ctx.lineTo(w*.14,h*.044);ctx.lineTo(0,h*.04);ctx.fill();ctx.restore();
    }
    ctx.translate(w*.5,h*1.07);ctx.scale(h,h);ctx.textAlign='center';
    ctx.fillStyle='#070e16';ctx.beginPath();ctx.arc(0,-.13,.16,0,Math.PI*2);ctx.fill();
    ctx.lineWidth=.009;ctx.strokeStyle='#46505a';ctx.beginPath();ctx.arc(0,-.13,.13,-2.98,-.16);ctx.stroke();
    ctx.strokeStyle='#ff8447';ctx.beginPath();ctx.arc(0,-.13,.13,-2.98,-2.98+2.82*p.power.rpm/p.preset.engine.redlineRPM);ctx.stroke();
    ctx.fillStyle='#f7efe0';ctx.save();ctx.scale(.001,.001);
    ctx.font='bold 47px monospace';ctx.fillText(Math.round(Math.abs(p.speed)*3.6),0,-170);
    ctx.font='16px monospace';ctx.fillText('KM/H   '+(p.power.gear<0?'R':p.power.gear||'N'),0,-141);ctx.restore();
    if(dash||this.cabin){ctx.restore();return}
    ctx.rotate(-p.wheelAngle*4.8);ctx.lineWidth=.055;ctx.strokeStyle='#090b10';ctx.beginPath();ctx.arc(0,0,.36,0,Math.PI*2);ctx.stroke();
    ctx.strokeStyle='#bb6037';ctx.lineWidth=.009;ctx.beginPath();ctx.arc(0,0,.36,-1.6,-1.54);ctx.stroke();
    ctx.restore();
  }
  // Recycle precipitation in a moving volume around the camera.
  precipitation(ctx,w,h,e,r,u,f,F){
    const {air,dt,pose:p,view,sun}=this,cloud=this.particles;
    const {rain,snow}=air;
    const dry=Math.max(0,1-rain-snow);
    const target=Math.round(this.particleBudget*(rain*[.52,1,1.32,1.57][WeatherGraphics.prefs.rain]+snow*.69+dry*.087));
    const windX=air.windX,windZ=air.windZ;
    const radius=14,span=radius*2;
    ctx.save();ctx.lineCap='round';
    for(let i=0;i<target;i++){
      let q=cloud[i];
      if(!q)q=cloud[i]={x:e[0]+(Math.random()-.5)*span,y:e[1]+Math.random()*11-2,z:e[2]+(Math.random()-.5)*span,
        seed:Math.random(),phase:Math.random()*6.28};
      const wet=q.seed<rain/(rain+snow*.69+dry*.087),flake=!wet&&q.seed<(rain+snow*.69)/(rain+snow*.69+dry*.087);
      const swirl=Math.sin(q.phase+air.time*1.3);
      const vx=windX+(wet?0:swirl),vz=windZ+(wet?0:Math.cos(q.phase+air.time*.94));
      const vy=wet?-13-q.phase:flake?-1.5+.7*swirl:-.34+.49*swirl;
      q.x+=vx*dt;q.y+=vy*dt;q.z+=vz*dt;
      let x=q.x-e[0],y=q.y-e[1],z=q.z-e[2];
      if(Math.abs(x)>radius){q.x-=span*Math.sign(x);x=q.x-e[0]}
      if(Math.abs(z)>radius){q.z-=span*Math.sign(z);z=q.z-e[2]}
      if(y< -2||y>9){q.y+=y< -2?11:-11;y=q.y-e[1]}
      const D=x*f[0]+y*f[1]+z*f[2];
      if(D<.8||D>radius||q.y<p.heave+.08)continue;
      const a=(x*r[0]+y*r[1]+z*r[2])/D,b=(x*u[0]+y*u[1]+z*u[2])/D;
      const X=w*.5+a*F,Y=h*.5-b*F;if(X<0||X>w||Y<0||Y>h)continue;
      const lit=.52+.48*sun.day+.15*this.lights.head;
      ctx.globalAlpha=Math.min(1,lit*(1-lightRamp(8,14,D))*lightRamp(.8,1.5,D));
      if(wet){
        const dx=vx-p.vx,dz=vz-p.vz,d=dx*f[0]+vy*f[1]+dz*f[2];
        const time=Math.min(.008*F/D,h*.035/Math.max(14,Math.abs(p.speed)));
        ctx.strokeStyle='rgba(196,221,245,.49)';ctx.lineWidth=Math.min(2,.42+3/D);
        ctx.beginPath();ctx.moveTo(X,Y);
        ctx.lineTo(X+time*(dx*r[0]+vy*r[1]+dz*r[2]-a*d),Y-time*(dx*u[0]+vy*u[1]+dz*u[2]-b*d));ctx.stroke();
      }else{
        ctx.save();ctx.translate(X,Y);ctx.rotate(swirl*2);
        ctx.fillStyle=flake?'rgba(241,249,255,.85)':air.region==='ohtani'?'#ffbfd0bb':'#ffe7b48c';
        const size=Math.min(4.7,.47+F*.015/D);
        ctx.beginPath();ctx.ellipse(0,0,size,size*(flake?.9:.38),0,0,6.284);ctx.fill();ctx.restore();
      }
    }
    ctx.restore();
  }
}
