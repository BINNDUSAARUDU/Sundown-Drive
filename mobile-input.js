'use strict';
// Pure control geometry and input processing. No mutation of the vehicle or its tune.
const MobileKit=(()=>{
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const numeric=(v,min,max,otherwise)=>Number.isFinite(v)?clamp(v,min,max):otherwise;
  const one=(v,values,otherwise)=>values.includes(v)?v:otherwise;
  const modes={buttons:'Buttons',stick:'Joystick',wheel:'Wheel',gyro:'Gyroscope'};
  const labels={gas:'Accelerator',brake:'Brake',reverse:'Reverse',hand:'Handbrake',nitro:'Nitro',
    left:'Steer left',right:'Steer right',stick:'Joystick',wheel:'Steering wheel',calibrate:'Center gyro',
    shiftDown:'Gear down',shiftUp:'Gear up',clutch:'Clutch',camera:'Camera',rear:'Look back',
    orbitLeft:'Orbit left',orbitRight:'Orbit right',horn:'Horn',lamps:'Headlights',wiper:'Wipers',
    signalL:'Left indicator',signalR:'Right indicator',ignition:'Engine start / stop',pause:'Pause',
    telemetry:'Telemetry',recover:'Recover vehicle',tune:'Vehicle tuning',atlas:'Japan map',sound:'Sound'};
  const optional=['orbitLeft','orbitRight','recover','tune','atlas','sound'];
  const required=['gas','brake','pause','left','right','wheel','stick','ignition','calibrate'];
  const presets={low:.72,medium:1,high:1.45};
  const empty=()=>({wide:{},tall:{}});
  function normalize(v){
    const p=v&&typeof v==='object'?v:{};
    const mode=one(p.mode,Object.keys(modes),'buttons');
    const dead=numeric(p.dead,0,10,2);
    const preset=one(p.preset,['low','medium','high','custom'],'medium');
    const config={mode,source:one(p.source,['auto','touch','keyboard','controller'],'auto'),
      hand:one(p.hand,['left','right'],'right'),preset,dead,angle:numeric(p.angle,12,65,32),
      gyroGain:presets[preset]??numeric(p.gyroGain,.4,2.5,1),gain:numeric(p.gain,.4,2,1),
      curve:numeric(p.curve,.6,2.4,1.25),speed:p.speed===true,returnTime:numeric(p.returnTime,30,260,80),
      wheelTravel:numeric(p.wheelTravel,45,270,135),banks:empty()};
    for(const bank of ['wide','tall'])for(const id in labels){
      const b=p.banks?.[bank]?.[id];if(!b||typeof b!=='object')continue;
      const out=config.banks[bank][id]={size:numeric(b.size,.6,1.8,1),opacity:numeric(b.opacity,.1,1,.85)};
      if(Number.isFinite(b.x)&&Number.isFinite(b.y)){out.x=clamp(b.x,0,1);out.y=clamp(b.y,0,1)}
      if(typeof b.show==='boolean')out.show=b.show;
    }
    return config;
  }
  function available(id,p,gear,edit=false,map='japan'){
    if(id==='stick'||id==='wheel')return id===p.mode;
    if(id==='left'||id==='right')return ['buttons','gyro'].includes(p.mode);
    if(id==='calibrate')return p.mode==='gyro';
    if(edit)return true;
    if(id==='clutch')return gear==='clutch';
    if(id==='shiftDown'||id==='shiftUp')return gear!=='auto';
    return id!=='atlas'||map==='japan';
  }
  const shown=(id,b)=>required.includes(id)||(b?.show??!optional.includes(id));
  // Search the edges of occupied rectangles. A closest free center always
  // lies at the requested coordinate, a boundary or a neighbour's edge.
  function free(x,y,w,h,W,H,others,gap=4){
    if(w>W||h>H)return null;
    const xs=[clamp(x,w/2,W-w/2),w/2,W-w/2],ys=[clamp(y,h/2,H-h/2),h/2,H-h/2];
    for(const o of others){
      const a=(o.w+w)/2+gap,b=(o.h+h)/2+gap;
      for(const s of [-1,1]){
        if(o.x+s*a>=w/2&&o.x+s*a<=W-w/2)xs.push(o.x+s*a);
        if(o.y+s*b>=h/2&&o.y+s*b<=H-h/2)ys.push(o.y+s*b);
      }
    }
    let best=Infinity,answer=null;
    for(const u of xs)for(const v of ys){
      const d=(x-u)**2+(y-v)**2;if(d>=best)continue;
      let blocked=false;
      for(const o of others)if(Math.abs(o.x-u)<(o.w+w)/2+gap-.001&&Math.abs(o.y-v)<(o.h+h)/2+gap-.001){blocked=true;break}
      if(!blocked){best=d;answer={x:u,y:v,w,h};if(!d)return answer}
    }
    return answer;
  }
  // Handedness reflects the complete arrangement, then exchanges directional
  // targets so that left always stays to the left within its pair.
  const pairs={left:'right',right:'left',orbitLeft:'orbitRight',orbitRight:'orbitLeft',signalL:'signalR',signalR:'signalL'};
  const key=(p,id)=>p.hand==='left'&&pairs[id]||id;
  function plan(p,bank,W,H,gear,map='japan'){
    const settings=p.banks[bank],wide=bank==='wide';
    const unit=Math.min(70,wide?Math.min(W/12,H/4.65):Math.min(W/7.6,H/7.5));
    const bar=['pause','camera','rear','lamps','wiper','telemetry','ignition','signalL','signalR','horn','calibrate'];
    const ids=Object.keys(labels).filter(id=>available(id,p,gear,false,map)&&shown(id,settings[key(p,id)]));
    // Place explicit choices before untouched defaults. Densely packed layouts
    // reduce as a group only when no legal position exists on this screen.
    const rank=id=>settings[key(p,id)]?.x!=null?0:required.includes(id)?1:optional.includes(id)?4:bar.includes(id)?3:2;
    ids.sort((a,b)=>rank(a)-rank(b));
    for(let f=1;f>.19;f*=.94){
      const u=unit*f,X=W/u,Y=H/u,at={
        gas:[X-.81,Y-1.13,1.44,2.14],brake:[X-2.36,Y-.92,1.36,1.72],
        reverse:[X-3.77,Y-.59,1.07],hand:[X-3.85,Y-1.89,1.24],nitro:[X-2.36,Y-2.50,1.15],
        left:[.91,Y-1.04,1.62],right:[2.78,Y-1.04,1.62],wheel:[1.82,Y-1.79,3.46],stick:[1.65,Y-1.65,3.05],
        clutch:[X/2-1.23,Y-.65,1.07],shiftDown:[X/2,Y-.65,1.07],shiftUp:[X/2+1.23,Y-.65,1.07],
        orbitLeft:[.6,Y-3.42],orbitRight:[1.78,Y-3.42]
      };
      const row=bar.filter(id=>ids.includes(key(p,id))),cols=wide?row.length:Math.ceil(row.length/2);
      // Keep a gap over the vanishing point in landscape.
      const pitch=Math.min(1.13,X/cols);
      row.forEach((id,i)=>{
        const x=wide?(i<cols/2?(i+.5)*pitch:X-(cols-i-.5)*pitch):(i%cols+.5)*X/cols;
        at[id]=[x,.54+1.14*Math.floor(i/cols),.96];
      });
      const boxes=[];
      for(const id of ids){
        const k=key(p,id),s=settings[k]||{};
        const [cx,cy,bw=1,bh=bw]=at[k]||[X/2,Y/2];
        const size=(s.size??1)*u;
        const w=Math.max(Math.min(36,u),bw*size),h=Math.max(Math.min(36,u),bh*size);
        const x=(s.x??cx/X)*W,y=(s.y??cy/Y)*H;
        const rect=free(p.hand==='left'?W-x:x,y,w,h,W,H,boxes,3);
        if(!rect)break;
        boxes.push({...rect,id,opacity:s.opacity??.85});
      }
      if(boxes.length===ids.length)return boxes;
    }
    return [];
  }
  // Positive is left in the existing rack. Project the vertical vector onto
  // the current screen's right edge, independent of compass heading.
  const rad=Math.PI/180;
  function projection(x,y,angle){
    return Math.asin(clamp(x*Math.cos(angle*rad)-y*Math.sin(angle*rad),-1,1))/rad;
  }
  class Tilt {
    constructor(){this.reset()}
    reset(){this.angle=null;this.time=-Infinity;this.raw=this.zero=this.filtered=0;this.ready=false;this.source=''}
    calibrate(){this.zero=this.raw;this.filtered=0}
    read(x,y,angle,time,source){
      if(![x,y,angle,time].every(Number.isFinite))return false;
      if(this.source==='orientation'&&source==='motion'&&time-this.time<500)return false;
      const raw=projection(x,y,angle),delta=time-this.time;
      const fresh=!this.ready||this.angle!==angle||delta>800||source!==this.source;
      this.raw=raw;this.time=time;this.angle=angle;this.source=source;this.ready=true;
      if(fresh)this.calibrate();
      else this.filtered+=(raw-this.zero-this.filtered)*(1-Math.exp(-clamp(delta,1,90)/46));
      return true;
    }
    orientation(e,a,t){
      if(!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return false;
      const b=e.beta*rad,g=e.gamma*rad;
      return this.read(-Math.cos(b)*Math.sin(g),Math.sin(b),a,t,'orientation');
    }
    motion(e,a,t){
      const v=e.accelerationIncludingGravity;
      if(!v||![v.x,v.y,v.z].every(Number.isFinite))return false;
      const m=Math.hypot(v.x,v.y,v.z);if(m<6.3||m>13.2)return false;
      // Some motion-only sources report the inverted gravity vector.
      const up=v.x*Math.sin(a*rad)+v.y*Math.cos(a*rad);
      const sign=(Math.abs(up)>Math.abs(v.z)?up:v.z)<0?-1:1;
      return this.read(v.x*sign/m,v.y*sign/m,a,t,'motion');
    }
    live(t){return this.ready&&t-this.time<700}
    axis(p,t){
      if(!this.live(t))return 0;
      return Math.sign(this.filtered)*clamp((Math.abs(this.filtered)-p.dead)*p.gyroGain/(p.angle-p.dead),0,1);
    }
  }
  class Fingers {
    constructor(){this.points=new Map();this.values=Object.create(null);this.wheel=0;this.axis=0}
    clear(){this.points.clear();this.values=Object.create(null);this.wheel=this.axis=0}
    down(id,key,x,y,rect,p){
      if(this.points.has(id)||(key==='stick'||key==='wheel')&&this.has(key))return false;
      const cx=rect.left+rect.width/2,cy=rect.top+rect.height/2;
      this.points.set(id,{key,cx,cy,r:rect.width/2,origin:y,h:rect.height,value:1,theta:null});
      this.move(id,x,y,p);return true;
    }
    has(key){for(const q of this.points.values())if(q.key===key)return true;return false}
    move(id,x,y,p){
      const q=this.points.get(id);if(!q)return;
      const dx=x-q.cx,dy=y-q.cy;
      if(q.key==='stick')q.value=clamp(-dx/(q.r*.72),-1,1);
      else if(q.key==='wheel'){
        // Unwrap the polar angle so a finger can cross the -180° seam.
        if(Math.hypot(dx,dy)>q.r*.18){
          const theta=Math.atan2(dy,dx);
          if(q.theta!==null){
            const d=theta-q.theta;
            this.wheel=clamp(this.wheel-Math.atan2(Math.sin(d),Math.cos(d))/(p.wheelTravel*rad),-1,1);
          }
          q.theta=theta;
        }else q.theta=null;
        q.value=this.wheel;
      }else if(['gas','brake','clutch','reverse','hand','left','right'].includes(q.key))
        q.value=clamp(1-(y-q.origin-5)/Math.max(42,q.h*.8),0,1);
      this.collect(q.key);
    }
    collect(key){
      let value=0;
      for(const q of this.points.values())if(q.key===key&&Math.abs(q.value)>Math.abs(value))value=q.value;
      this.values[key]=value;
    }
    up(id){
      const q=this.points.get(id);if(!q)return;
      this.points.delete(id);this.collect(q.key);return q.key;
    }
    steer(p,gyro,speed,dt){
      const v=this.values,keys=(v.left||0)-(v.right||0);
      if(!this.has('wheel'))this.wheel*=Math.exp(-dt*2200/p.returnTime);
      const raw=p.mode==='gyro'&&!this.has('left')&&!this.has('right')?gyro:
        p.mode==='stick'?v.stick||0:p.mode==='wheel'?this.has('wheel')?this.wheel:0:keys;
      const stability=p.speed?1/(1+Math.abs(speed)*.012):1;
      const goal=clamp(Math.sign(raw)*Math.pow(Math.abs(raw),p.curve)*p.gain,-1,1)*stability;
      const tau=goal===0?p.returnTime/1000:p.mode==='buttons'?.034:.016;
      this.axis+=(goal-this.axis)*(1-Math.exp(-dt/tau));
      if(Math.abs(this.axis)<.0003)this.axis=0;
      return this.axis;
    }
  }
  // Map a distinct mobile brake and R pedal to the existing bidirectional
  // automatic transmission. Manual reverse requests use normal shift events.
  function pedals(out,p,v){
    if(p.ignitionOff){out.gas=out.brake=0;out.hand=1;out.clutch=1;out.nitro=false;out.shiftUp=out.shiftDown=false;return}
    if(v.brake){
      out.gas=0;out.brake=v.brake;
      if(p.options.gearbox==='auto'){
        if(Math.abs(p.speed)<.3){out.hand=Math.max(+out.hand||0,v.brake);out.brake=0}
        else if(p.reverse){out.gas=v.brake;out.brake=0}
      }
      out.nitro=false;
    }else if(v.reverse){
      out.nitro=false;out.gas=out.brake=0;
      if(p.options.gearbox==='auto')out.brake=v.reverse;
      else if(p.power.gear<0)out.gas=v.reverse;
      else if(Math.abs(p.speed)>.32)out.brake=v.reverse;
      else{
        out.hand=1;
        if(!p.power.shiftLeft&&!out.shiftUp)out.shiftDown=true;
      }
    }else if(v.gas)out.gas=Math.max(+out.gas||0,v.gas);
  }
  return {modes,labels,required,presets,normalize,available,shown,key,plan,free,Tilt,Fingers,pedals,clamp};
})();
