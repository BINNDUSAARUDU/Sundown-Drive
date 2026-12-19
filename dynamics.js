'use strict';
// Read-only camera telemetry. A sample follows each 120 Hz control batch,
// so a short contact, shift or launch survives missed display frames.
const CameraFX=(()=>{
  const defaults=Object.freeze({enabled:true,inertia:true,accel:true,brake:true,collision:true,direction:true,
    landing:true,air:true,suspension:true,road:true,body:true,weight:true,slip:true,fov:true,lag:true,
    horizon:true,nitro:true,shift:true,corner:true,drift:true,engine:true,speed:true});
  let options={...defaults};
  function configure(values){
    options={...defaults};
    for(const k in defaults)if(typeof values?.[k]==='boolean')options[k]=values[k];
  }
  const limit=(x,max=1)=>Math.max(-max,Math.min(max,x));
  // Road amplitude, wavelength and second harmonic. The tire solver groups
  // unpaved areas, so use the map and wetness to distinguish visual materials.
  const roads={
    Asphalt:[.06,3.2,1.35],Gravel:[.57,1.55,1.82],Sand:[.33,5.4,1.23],
    Mud:[.47,6.8,1.49],Grass:[.38,3.8,1.71],Snow:[.22,4.9,1.4],Rock:[.85,2.65,1.92]
  };
  function surface(w,p,scene,air){
    const name=w.surface;
    if(name==='Snow'||name==='Ice')return 'Snow';
    if(name==='Rocky'||name==='Rock'||name==='Rocks')return 'Rock';
    if(name==='Mud'||name==='Sand')return name;
    if(name!=='Grass'&&name!=='Gravel')return 'Asphalt';
    const pt=w.samples?.[0],x=pt?.x??p.x;
    if(scene.id==='solana'&&x< -26)return 'Sand';
    if((air.wet??pt?.wetness??0)>.42)return 'Mud';
    if(name==='Gravel'&&(scene.id==='summit'||air.region==='legends'||air.region==='sotoyama'))return 'Rock';
    return name;
  }
  class Sensor {
    constructor(){this.data={}}
    sample(p,scene,dt,air={}){
      const a=this.data,c=Math.cos(p.yaw),s=Math.sin(p.yaw),speed=Math.hypot(p.vx,p.vz);
      const reset=!this.ready||this.body!==p.body||Math.hypot(p.x-this.x,p.z-this.z)>8+120*dt;
      const first=reset||dt<=0;
      const dx=first?0:p.vx-this.vx,dz=first?0:p.vz-this.vz;
      const peak=p.impact||0,vy=p.vy||0,gear=p.power?.gear??p.gear;
      a.reset=reset;a.speed=speed;
      a.hit=!first&&peak>.32+this.peak*Math.exp(-12*dt)?1-Math.exp(-peak/8):0;
      // The solver publishes the peak normal impulse divided by mass.
      // Use the measured change of velocity for the direction in the body frame.
      const launch=p.nitro?.active&&!this.boost&&p.nitro.jump>0?p.nitro.jump/3.6:0;
      const dvx=dx+s*launch,dvz=dz+c*launch,dvy=first?0:vy-this.vy;
      const norm=Math.max(.1,Math.hypot(dvx,dvy,dvz));
      a.side=-(dvx*c-dvz*s)/norm;a.back=-(dvx*s+dvz*c)/norm;a.up=-dvy/norm;
      const f=p.body?.F;
      const lateral=f?(c*f[0]-s*f[2])/(p.preset.mass*9.81):-p.speed*(p.yawRate||0)/9.81;
      a.lat=limit(lateral,1.65);
      // The accelerometer includes the collision delta. Suppress that tail
      // here so an impact cannot trigger a second, false braking jolt.
      a.g=limit((p.longAccel||0)/9.81,1.65)*(1-lightRamp(.15,.55,peak));
      a.drift=limit(Math.atan2(p.vx*c-p.vz*s,Math.max(4,p.speed))/.65)*lightRamp(4,14,p.speed);
      a.gear=!first&&gear!==this.gear&&gear>0&&this.gear>0?Math.sign(gear-this.gear)*lightRamp(1,15,speed):0;
      a.boost=!!p.nitro?.active;a.fire=!first&&a.boost&&!this.boost;
      a.rpm=p.ignitionOff?0:(p.power?.rpm??p.rpm??0);
      let load=0,front=0,side=0,travel=0,velocity=0,twist=0,traction=0,rough=0,wave=0,ratio=0;
      for(const w of p.wheels||[]){
        if(!(w.load>10))continue;
        const weight=w.load,rate=w.damperSpeed||0;
        load+=weight;front+=w.front?weight:0;side+=w.side*weight;
        travel+=w.heave||0;velocity+=rate;twist+=rate*w.side;
        traction=Math.max(traction,Math.abs(w.slipRatio||0),Math.abs(w.slipAngle||0)*1.6);
        const r=roads[surface(w,p,scene,air)];
        rough+=weight*r[0];wave+=weight*r[1];ratio+=weight*r[2];
      }
      const grounded=load>0||!p.wheels;
      if(reset){this.flight=0;this.down=0;this.travel=travel}
      a.land=0;
      if(!grounded&&(p.body?.R[4]??1)>.36){
        this.flight+=dt;this.down=Math.max(this.down,-vy);
      }else{
        if(grounded&&this.flight>=.05)a.land=lightRamp(.45,9,this.down);
        this.flight=this.down=0;
      }
      a.flight=lightRamp(.01,.16,this.flight);a.climb=limit(vy/9)*a.flight;
      a.rollLoad=load?limit(side/load):0;
      a.pitchLoad=load?limit((p.preset.frontWeight-front/load)*4):0;
      a.bump=grounded&&!first?limit(.17*velocity+2.4*(travel-this.travel)):0;
      a.twist=grounded&&!first?limit(.22*twist):0;
      a.spin=grounded?lightRamp(.065,.52,traction)*lightRamp(.2,6,speed):0;
      a.rough=load?rough/load*lightRamp(.5,12,speed):0;
      a.freq=load?Math.min(7.4,speed/(wave/load)):0;a.harmonic=load?ratio/load:1;
      this.travel=travel;this.ready=true;this.body=p.body;this.x=p.x;this.z=p.z;
      this.gear=gear;this.vx=p.vx;this.vy=vy;this.vz=p.vz;this.peak=peak;this.boost=a.boost;
      return a;
    }
  }
  // Exact damped impulse response for local X/Y/Z, yaw, pitch and roll.
  // Independent of the lens mount, so changing views cannot retrigger a hit.
  class Motion {
    constructor(){
      this.x=new Float64Array(6);this.v=new Float64Array(6);
      this.hold={};this.clock=this.tread=this.detail=this.motor=0;
    }
    step(a,dt,o=options){
      if(a.reset||this.config!==o){
        this.x.fill(0);this.v.fill(0);this.hold={};this.config=o;
      }
      this.clock+=dt;
      this.tread+=dt*6.283185*a.freq;this.detail+=dt*6.283185*a.freq*a.harmonic;
      this.motor+=dt*6.283185*(4+Math.min(7,a.rpm/1200));
      const x=this.x,v=this.v,h=this.hold;
      if(!o.enabled)return;
      const hit=o.collision?a.hit:0,dir=o.direction?hit:0,land=o.landing?a.land:0;
      const shift=o.shift?a.gear:0;
      if(hit||land||shift){
        v[0]+=dir*9*a.side;
        v[1]+=hit*3.2+dir*5*a.up-9*land;
        v[2]+=dir*10*a.back-1.6*shift;
        v[3]+=dir*.9*a.side;
        v[4]+=dir*.88*a.back+hit*.53-.96*land-.19*shift;
        v[5]-=dir*1.26*a.side;
      }
      const damping=10.5,w=24,decay=Math.exp(-damping*dt),sn=Math.sin(w*dt)/w,cs=Math.cos(w*dt);
      for(let i=0;i<6;i++){
        const y=x[i],speed=v[i];
        x[i]=decay*(cs*y+sn*(speed+damping*y));
        v[i]=decay*(cs*speed-sn*(damping*speed+(w*w+damping*damping)*y));
      }
      // Slow weight transfer and fast transients have separate time scales.
      const track=(key,target,rate)=>DriveView.follow(h,key,target,rate,dt);
      const brake=a.g<0;
      this.push=track('push',(brake?o.brake:o.accel)&&!hit?a.g:0,brake?20:15);
      this.sway=track('sway',o.inertia?a.lat:0,9);
      this.drift=track('drift',o.drift?a.drift:0,8);
      this.corner=track('corner',o.corner?a.lat:0,13);
      this.weight=track('weight',o.weight?a.pitchLoad:0,13);
      this.lean=track('lean',o.weight?a.rollLoad:0,13);
      this.float=track('float',o.air?a.flight:0,11);
      this.climb=track('climb',o.air?a.climb:0,14);
      this.bump=track('bump',o.suspension?a.bump:0,38);
      this.twist=track('twist',o.suspension?a.twist:0,34);
      this.spin=track('spin',o.slip?a.spin:0,23);
      this.grain=track('grain',o.road?a.rough:0,19);
      this.buffet=track('buffet',o.speed?lightRamp(20,86,a.speed):0,10);
      this.engine=track('engine',o.engine&&a.rpm>0?.2+.8*lightRamp(500,8500,a.rpm):0,18);
      this.boost=track('boost',o.nitro&&a.boost?1:0,19);
      if(a.fire&&o.nitro)(h.kick??={x:0,v:0}).v+=23;
      this.kick=track('kick',0,12);
    }
    pose(cabin,hood,shake,dt){
      if(this.push===undefined)return null;
      const t=this.clock,x=this.x,fast=shake*(1-.82*lightRamp(.042,.105,dt));
      const grain=this.grain*(.75*Math.sin(this.tread)+.32*Math.sin(this.detail+1.2));
      const buzz=this.buffet*(.63*Math.sin(37*t)+.37*Math.sin(51*t))+.9*this.boost*Math.sin(44*t);
      const spin=this.spin*Math.sin(54*t+.3*Math.sin(27*t));
      const rpm=cabin?this.engine*Math.sin(this.motor):0;
      const hx=shake*x[0]+fast*(.016*buzz+.032*spin+.024*grain);
      const hy=shake*(x[1]-.104*this.bump)+fast*(.054*grain+.014*buzz+.023*spin+.011*rpm);
      const hz=shake*x[2]+fast*.007*rpm;
      const scale=hood?(cabin?.19:.15):1;
      return {
        side:limit(scale*hx-(hood?.014:.19)*this.sway-(hood?.016:.46)*this.drift,hood?.047:.83),
        lift:limit((hood?.20:1)*hy-(hood?.009:.083)*this.weight+(hood?.014:.16)*this.float-(hood?.018:.19)*this.climb,hood?.053:.48),
        back:limit(scale*hz+(hood?.021:.37)*this.push+(hood?.029:.48)*this.kick+(hood?.012:.19)*this.boost,hood?.069:1.18),
        yaw:limit(shake*x[3]+fast*(.0022*spin+.0007*buzz),.026),
        pitch:limit(shake*(x[4]-.009*this.bump)+.008*this.weight+.023*this.climb+fast*(.0019*grain+.001*buzz+.00048*rpm),.046),
        roll:limit(shake*(x[5]+.012*this.twist)+.011*this.lean-.016*this.corner+fast*(.002*spin+.001*grain),.065),
        fov:3.1*this.boost+1.9*this.kick
      };
    }
  }
  // Keep the last 36 seconds of input samples in memory for the 35 s replay.
  // Saved ghosts, room messages and the car object do not contain camera state.
  class Feed {
    constructor(){this.sensor=new Sensor();this.motion=new Motion();this.rows=[];this.count=0;this.cap=4320}
    reset(){this.sensor=new Sensor();this.motion=new Motion()}
    sample(p,scene,dt,air,time){
      const a=this.sensor.sample(p,scene,dt,air);
      this.motion.step(a,dt);
      if(time==null)return;
      const k=this.count++%this.cap;
      Object.assign(this.rows[k]??={},a,{time,dt});
    }
    replay(){
      let i=Math.max(0,this.count-this.cap);
      const m=new Motion();
      return time=>{
        while(i<this.count){
          const a=this.rows[i%this.cap];
          if(a.time>time+1e-8)break;
          m.step(a,a.dt);i++;
        }
        return m;
      };
    }
  }
  return {Sensor,Motion,Feed,get options(){return options},configure,defaults,surface};
})();

// Lens, steering, and listener share one physical camera basis. Solve a
// critically damped spring exactly over dt (no frame-dependent lerp constants).
const DriveView=(()=>{
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  function follow(bank,key,target,rate,dt) {
    const spring=bank[key]??={x:target,v:0};
    const offset=spring.x-target,j=spring.v+rate*offset,decay=Math.exp(-rate*dt);
    spring.x=target+(offset+j*dt)*decay;
    spring.v=(spring.v-rate*j*dt)*decay;
    return spring.x;
  }
  // Test the actual obstacle footprint along a segment through the collision
  // grid. Thin signposts do not muffle a vehicle or push the camera forward.
  function obstruction(scene,a,b,pad=0) {
    const dx=b[0]-a[0],dz=b[2]-a[2];
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/2));
    let prev='',limit=1;
    for(let i=0;i<=steps&&i/steps<=limit+.1;i++){
      const key=Math.floor((a[0]+i*dx/steps)/24)+','+Math.floor((a[2]+i*dz/steps)/24);
      if(key===prev)continue;
      prev=key;
      const items=scene.obstacles.get(key);
      if(!items)continue;
      for(const s of items){
        if(Math.max(s.w,s.d)<2.6)continue;
        const X=s.x-a[0],Z=s.z-a[2],w=s.w*.5+pad,d=s.d*.5+pad;
        const nx=dx||1e-9,nz=dz||1e-9;
        const near=Math.max(0,X/nx-w/Math.abs(nx),Z/nz-d/Math.abs(nz));
        const far=Math.min(limit,X/nx+w/Math.abs(nx),Z/nz+d/Math.abs(nz));
        if(near<=far)limit=near;
      }
    }
    return limit;
  }
  function update(last,p,scene,mode,interval,prefs={}){
    const bank=last?.bank||{},dt=Math.min(interval,.16),hood=(mode>=2&&mode<=4)||mode===6,wide=mode===1;
    const bumper=mode===3,dash=mode===6,cabin=mode===4||dash,film=mode===5;
    const gain=prefs.cameraGain??1,shake=clamp(prefs.shake??.6,0,1);
    const opts=prefs.effects??CameraFX.options,on=opts.enabled;
    let motion=prefs.motion;
    if(!motion){
      bank.sensor??=new CameraFX.Sensor();
      motion=bank.motion??=new CameraFX.Motion();
      motion.step(bank.sensor.sample(p,scene,dt),dt,opts);
    }
    const move=on&&motion.pose(cabin,hood,shake,dt)||{side:0,lift:0,back:0,yaw:0,pitch:0,roll:0,fov:0};
    const lag=on&&opts.lag,stabilize=!on||opts.horizon;
    // Keep the orbit unwrapped while held and choose the nearest return path.
    let angle=bank.orbit||0;
    if(!hood&&!film&&prefs.orbit&&!prefs.rear)angle+=dt*prefs.orbit*2.45*gain;
    else if(!film){
      const target=prefs.rear?Math.PI:0;
      angle+=Math.atan2(Math.sin(target-angle),Math.cos(target-angle))*(1-Math.exp(-dt*13));
    }
    bank.orbit=angle;
    const orbit=film?Math.sin((prefs.time||0)*.62)*1.16:angle;
    // Store mode changes in vehicle coordinates. A moving car never drives
    // out from under an old world-space camera during a blend.
    if(last&&last.mode!==mode){
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
      bank.cut={age:0,offsets:[last.eye,last.target].map(pt=>{
        const x=pt[0]-p.x,z=pt[2]-p.z;
        return [x*c-z*s,pt[1]-p.heave,x*s+z*c];
      })};
      delete bank.yaw;
    }
    const speed=Math.hypot(p.vx,p.vz),rush=on&&opts.fov?lightRamp(2,69,speed):0;
    const spring=(key,v,w)=>follow(bank,key,v,w,dt);
    // Only the mount angle, user orbit and the existing replay orbit can
    // set the yaw target. No steering, yaw-rate or slip look-ahead.
    const free=!hood&&!film&&!prefs.rear;
    const desired=p.yaw+orbit+(free?prefs.freeYaw||0:0);
    if(bank.yaw){
      const error=bank.yaw.x-desired;
      bank.yaw.x=desired+Math.atan2(Math.sin(error),Math.cos(error));
    }
    if(!lag||hood)delete bank.yaw;
    const yaw=hood?p.yaw:lag?spring('yaw',desired,(wide?10.8:14)*gain):desired;
    const c=Math.cos(yaw),s=Math.sin(yaw),ground=(x,z)=>scene.terrainHeight?.(x,z)||0;
    const height=ground(p.x,p.z),float=p.heave-height,bounce=clamp(float,-.2,.45);
    const airborne=float-bounce;
    // Model anchors use the existing springs, shake and transition bank.
    const mk4=p.model==='supra';
    const open=p.model==='apex',prototype=p.model==='vortex';
    const anchor=mk4?(bumper?-2.33:dash?.055:cabin?.323:-.852):
      bumper?(open?-2.42:prototype?-2.49:-2.52):dash?-.30:cabin?-.05:open?-.46:prototype?-.74:-.81;
    const distance=(film?8.8:wide?10.4:mk4?6.34:6.85)*(prefs.distance??1);
    const radius=hood?anchor:spring('distance',distance+.65*rush,8);
    const shoulder=hood?(cabin?(mk4?-.34:open||prototype?0:.31):0):(wide?1.15:.35);
    const offsetX=c*move.side+s*move.back,offsetZ=-s*move.side+c*move.back;
    let ex=p.x+s*radius+c*shoulder+offsetX,ez=p.z+c*radius-s*shoulder+offsetZ;
    const mount=hood?(mk4?(bumper?.485:dash?1.018:cabin?1.032:1.067):
      (bumper?.49:cabin?(open?.89:prototype?1.0:1.104):(open?.93:prototype?1.08:1.155))):
      (film?1.74+1.1*Math.cos(orbit*2):wide?4.15:mk4?2.36:2.62)*(prefs.height??1);
    // Follow actual height during a jump. A clamped ground-relative mount
    // alone would leave the camera below the cabin on tall jumps.
    const pitchBody=clamp(p.pitch,-.48,.48),rollBody=clamp(p.roll,-.55,.55);
    const rise=mount+bounce*(hood?.95:.47)+(hood?-anchor*Math.sin(pitchBody)+shoulder*Math.sin(rollBody):0);
    const delayed=lag?spring('rise',rise,hood?38:13):rise;
    // Do not leave the camera behind when the wheels unload. Bound the
    // damped tracking error relative to the mount rather than to world Y.
    const up=hood?rise+clamp(delayed-rise,-.018,.018):delayed;
    if(!lag)delete bank.rise;
    let ey=(hood?height:Math.max(height,ground(ex,ez)))+airborne+up+move.lift;
    const elevation=free?prefs.freePitch||0:0;
    if(elevation){
      const length=Math.hypot(radius,up-1.1);
      const a=clamp(Math.atan2(up-1.1,radius)+elevation,-.12,1.46);
      const change=length*Math.cos(a)-radius;
      ex+=s*change;ez+=c*change;
      ey=height+airborne+1.1+length*Math.sin(a)+move.lift;
    }
    const blend=bank.cut;
    const mix=(pt,i)=>{
      const [x,y,z]=blend.offsets[i],sn=Math.sin(p.yaw),cs=Math.cos(p.yaw);
      const old=[p.x+cs*x+sn*z,p.heave+y,p.z+cs*z-sn*x],u=lightRamp(0,.47,blend.age);
      return pt.map((v,j)=>old[j]+(v-old[j])*u);
    };
    if(blend){blend.age+=dt;[ex,ey,ez]=mix([ex,ey,ez],0)}
    const origin=[p.x,height+airborne+1.1,p.z];
    const cutoff=hood&&!blend?1:obstruction(scene,origin,[ex,ey,ez],.42);
    const requested=cutoff<1?Math.max(.06,cutoff-.055):1;
    // Collision compression is instant. Extension is damped and never clips.
    const pull=Math.min(requested,spring('pull',requested,10));
    if(pull<bank.pull.x){bank.pull.x=pull;bank.pull.v=0}
    const eye=[p.x+(ex-p.x)*pull,ey+.48*(1-pull),p.z+(ez-p.z)*pull];
    eye[1]=Math.max(eye[1],ground(eye[0],eye[2])+(bumper?.36:.8));
    const aim=yaw+move.yaw,range=hood?20:film?1.7:wide?6:5.6;
    const x=p.x-Math.sin(aim)*range,z=p.z-Math.cos(aim)*range;
    const response=stabilize?(hood?.48:.20):(hood?.87:.54);
    const tilt=spring('pitch',on&&opts.weight?clamp(p.pitch,-.18,.18)*response:0,hood?18:11);
    const slope=clamp((ground(x,z)-height)/range,-.38,.38);
    const reach=hood?range:range+radius;
    // Translate eye and target together for a slide instead of steering the lens.
    let target=[x+offsetX,height+airborne+(hood?1.18:1.22)+range*(slope*(hood?.42:.76)+tilt)
        +reach*move.pitch+move.lift*.34,z+offsetZ];
    if(elevation){
      const k=lightRamp(0,.46,Math.abs(elevation));
      target=target.map((v,i)=>v+(origin[i]-v)*k);
    }
    if(mk4&&hood){
      if(cabin){target[0]-=.34*c;target[2]+=.34*s}
      target[1]-=cabin?1.02:bumper?.89:1.63;
    }
    // Looking at the real mirror glass or the Supra's console only
    // changes the direction of the existing cabin camera, never its mount.
    const headYaw=cabin?clamp(prefs.headYaw||0,-1.35,1.35):0;
    const down=cabin&&mk4?clamp(prefs.headDown||0,-.34,.91):0;
    if(headYaw||down){
      const d=Vec.sub(target,eye),r=Math.hypot(d[0],d[2]);
      const sn=Math.sin(headYaw),cs=Math.cos(headYaw);
      const vertical=clamp(Math.atan2(d[1],r)-down,-1.14,.83);
      target=[eye[0]+cs*d[0]+sn*d[2],eye[1]+r*Math.tan(vertical),eye[2]-sn*d[0]+cs*d[2]];
    }
    if(blend){target=mix(target,1);if(blend.age>=.47)delete bank.cut}
    const body=on&&opts.body?rollBody*(stabilize?(hood?.58:.3):(hood?.95:.63)):0;
    const cap=stabilize?.076:.185;
    const roll=clamp(spring('roll',clamp(body,-cap,cap),13)+move.roll,-cap,cap);
    const scale=clamp(prefs.fovScale||1,.8,1.25);
    const base=(hood?(dash?71:cabin?77:68):film?46:wide?63:56)*scale;
    const fov=(spring('fov',base+rush*11,7)+(opts.fov?move.fov:0))*Math.PI/180;
    const forward=Vec.unit(Vec.sub(target,eye)),axis=Vec.unit(Vec.cross(forward,[0,1,0]));
    const upHint=Vec.cross(axis,forward).map((v,i)=>v*Math.cos(roll)-axis[i]*Math.sin(roll));
    const right=Vec.unit(Vec.cross(forward,upHint)),upVector=Vec.cross(right,forward);
    return {eye,target,fov,bank,forward,right,up:upVector,mode,headYaw};
  }
  return {update,obstruction,follow};
})();

// Weather water, powder and wind are integrated at the same fixed tick as the
// controls. This also blends the surface response on either side of a storm.
class DriveClimate {
  sample(scene,car,time,season,dt){
    const target=scene.id==='japan'?Japan.climate(car.x,car.z,time,season):
      {time,region:scene.id,rain:season==='rain'?1:0,snow:season==='winter'?1:0,aurora:0};
    const first=!this.current,old=this.current||target;
    const approach=(a,b,t)=>first?b:a+(b-a)*(1-Math.exp(-dt/t));
    let tunnel=0;
    for(const g of scene.galleries||[]){
      const dx=Math.abs(car.x-g.x),dz=Math.abs(car.z-g.z);
      if((g.horizontal?dz:dx)<g.r)tunnel=Math.max(tunnel,lightRamp(0,5,g.depth-(g.horizontal?dx:dz)));
    }
    const rain=approach(old.rain,target.rain*(1-tunnel),tunnel?.12:1.65);
    const snow=approach(old.snow,target.snow*(1-tunnel),tunnel?.16:2.1);
    const wet=approach(old.wet??rain,rain,rain>old.wet?2.4:11);
    const powder=approach(old.powder??snow,snow,snow>old.powder?3:9);
    const storm=Math.min(1,rain+.7*snow);
    const wave=1.7+Math.sin(.62*time+.001*car.z)+.34*Math.sin(1.83*time);
    const wind=(.7+1.2*storm)*wave;
    const windX=wind*Math.cos(.17*time),windZ=wind*Math.sin(.17*time+.81);
    const altitude=Math.max(0,Number(car.y)||0);
    const pressureKPa=101.325*Math.pow(Math.max(.75,1-2.25577e-5*altitude),5.2559);
    const ambientC=target.ambientC??(19-24*snow-3*rain+4*Math.sin(time*.018));
    this.current={...target,tunnel,rain,snow,wet,powder,windX,windZ,storm,pressureKPa,ambientC,
      weather:powder>.14&&powder>wet?'winter':wet>.055?'rain':'summer'};
    return this.current;
  }
}

// Street fixture positions are derived from their meshes, in world metres.
// Only the nearest twelve lamps need per-fragment illumination.
function driveLights(scene,p,cycle,climate,mode){
  if(!scene.lights){
    scene.lights=scene.fixtures.slice();
    for(const a of scene.japanAssets||[])if(a.kind==='streetlamp'){
      scene.lights.push([a.x+1.64*Math.cos(a.yaw),a.y+6.8,a.z+1.64*Math.sin(a.yaw)]);
    }
  }
  if(!scene.fixtureCells){
    scene.fixtureCells=new Map();
    for(const pt of scene.lights){
      const key=Math.floor(pt[0]/128)+','+Math.floor(pt[2]/128);
      if(!scene.fixtureCells.has(key))scene.fixtureCells.set(key,[]);
      scene.fixtureCells.get(key).push(pt);
    }
  }
  const lamps=Math.max(climate.tunnel||0,1-lightRamp(.01,.23,cycle.sun[1]),.52*climate.storm);
  const auto=Math.max(climate.tunnel||0,1-lightRamp(.04,.26,cycle.sun[1]),lightRamp(.08,.43,climate.storm));
  const head=mode==='auto'?auto:mode==='on'?1:0;
  const list=[];
  if(lamps>.001)for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
    for(const pt of scene.fixtureCells.get((Math.floor(p.x/128)+i)+','+(Math.floor(p.z/128)+j))||[]){
    const d=(pt[0]-p.x)**2+(pt[2]-p.z)**2;
    if(d<126*126)list.push({pt,d});
  }
  list.sort((a,b)=>a.d-b.d);
  const close=list.slice(0,12);
  const data=new Float32Array(48);
  close.forEach(({pt,d},i)=>data.set([...pt,lamps*(1-lightRamp(47,94,Math.sqrt(d)))],i*4));
  return {head,auto,lamps,list,data,count:close.length,brake:p.braking?1:0};
}
