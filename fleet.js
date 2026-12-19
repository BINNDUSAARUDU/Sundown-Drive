'use strict';
// Lighting and shadows read poses after interpolation. Nothing here drives
// traffic, changes suspension or feeds the simulation.
class Fleet {
  constructor(){
    this.beams=new Float32Array(8*8);
    this.volumes=new Float32Array(6*8);
    this.casters=0;
    this.beamMasks=new Uint8Array(8);
    this.contacts=new Float32Array(32*4);
    this.points=new Float32Array(128*8);
    this.tri=new Float32Array(9);
  }
  prepare(r,p,traffic,friends,view,time){
    this.p=p;this.view=view;this.renderer=r;
    const mk=p.model==='supra',open=p.model==='apex',gt=p.model==='vortex';
    this.lampWidth=mk?.56:gt?.79:.71;
    this.lampHeight=(p.heave||0)+(mk?.626:open?.297:gt?.514:.553);
    this.nose=mk?2.10:open?2.236:gt?2.15:2.245;
    this.rear=mk?2.20:open?1.98:gt?2.26:2.32;
    this.signal=p.indicator&&p.tick%270<136?p.indicator:0;
    const {air,lights}=r.effects;
    const auto=lights.auto??lights.lamps;
    this.casters=this.count=this.tires=this.nLights=0;
    this.sn=Math.sin(p.yaw);this.cs=Math.cos(p.yaw);
    this.cars=[{v:p,dist:0,driver:true}];
    // Reserve the player's outlets before allocating distant halos.
    if(p.nitro?.active&&(view.mode<2||view.mode===5))this.jet(p,Windshield.mount(p),time);
    const visible=[];
    for(const list of [traffic,friends])for(const v of list){
      const dx=v.x-p.x,dz=v.z-p.z,d=Math.hypot(dx,dz);
      if(d>340)continue;
      const npc=list===traffic,c=Math.cos(v.yaw),s=Math.sin(v.yaw);
      if(npc){
        const h=world.terrainHeight;
        v.pitch=h?Math.atan2(world.terrainHeight(v.x-1.4*s,v.z-1.4*c)-world.terrainHeight(v.x+1.4*s,v.z+1.4*c),2.8):0;
        v.lights=v.parked?0:auto;
        v.tick=Math.floor(time*360);
        v.reverse=v.motion<-.01;
      }
      const m=npc?modelMatrix(v.x,.03+(v.elevation||0),v.z,v.yaw,0,v.pitch):Windshield.mount(v);
      if(npc)v.renderPose=m;
      const front=(dx*s+dz*c)/Math.max(.01,d);
      const on=v.parked?0:v.lights??auto;
      const visibleLight=(1-lightRamp(215,330,d))*(1-(air.storm||0)*.3);
      const intensity=on*visibleLight;
      const supra=v.model==='supra';
      if((intensity>.01||v.braking||v.indicator||v.reverse)&&d>1){
        const ahead=front>.02;
        const facing=lightRamp(.02,.63,Math.abs(front));
        for(const sign of [-1,1]){
          const x=sign*(supra?(ahead?.52:.44):.705);
          const center=Windshield.transform(m,[x,supra?(ahead?.63:.793):(ahead?.49:.72),supra?(ahead?-2.159:2.224):(ahead?-2.37:2.375)]);
          const blink=v.indicator===sign&&v.tick%270<136;
          const reversing=!ahead&&v.reverse;
          const rgb=blink?[1,.31,.015]:ahead||reversing?[.86,.94,1]:[1,.055,.018];
          const power=facing*visibleLight*(blink||reversing?1:ahead?on*1.17:v.braking?1:.52*on);
          if(power>.002)this.point(center,rgb,power);
        }
      }
      if(v.nitro?.active)this.jet(v,m,time);
      if(d<110)visible.push({v,m,npc,dist:d,c,s,intensity,front});
    }
    visible.sort((a,b)=>a.dist-b.dist);
    this.cars.push(...visible);
    for(const obj of this.cars){
      const {v,m,c,s,intensity,dist}=obj;
      if(this.casters<6&&dist<54&&!v.ghost){
        const apex=v.model==='apex',compact=v.model==='supra',racer=v.model==='vortex';
        const h=apex?.425:racer?.534:compact?.58:.59;
        this.volumes.set([v.x,(v.heave??v.elevation??0)+h+.10,v.z,Math.cos(v.yaw),Math.sin(v.yaw),
          1/(compact?.905:apex?.88:.99),1/h,1/(compact?2.257:apex?2.06:2.32)],this.casters++*8);
      }
      if(this.tires<32&&dist<42){
        const sn=Math.sin(v.yaw),cs=Math.cos(v.yaw);
        for(let i=0;i<4;i++){
          const w=v.wheels?.[i],side=i%2?1:-1,front=i<2;
          const x=w?.x??side*(v.model==='supra'?.76:.88),z=w?.z??(v.model==='supra'?(front?-1.22:1.32):(front?-1.36:1.435));
          this.contacts.set([v.x+cs*x+sn*z,v.z-sn*x+cs*z,(v.heave??v.elevation??0),w&&w.load<5?0:1],4*this.tires++);
        }
      }
      if(!m||intensity<.001||this.count===8)continue;
      // Aim low near approaching traffic and in rain. High beams taper on
      // as the road clears and the approaching driver's distance increases.
      const high=lightRamp(45,95,dist)*(1-air.storm)*(1-lightRamp(.3,.88,obj.front));
      const pos=Windshield.transform(m,[0,v.model==='supra'?.62:.49,v.model==='supra'?-2.14:-2.34]);
      this.beams.set([...pos,intensity*(1-lightRamp(72,110,dist)),s,c,Math.tan(v.pitch||0)-.035+.022*high,46+31*high],8*this.count++);
    }
    // The software path culls whole bodies outside a light cone once
    // per frame, before testing the remaining segments at shaded points.
    this.playerMask=this.coneMask(p.x-this.sn*this.nose,p.z-this.cs*this.nose,this.sn,this.cs,58)&~1;
    const beam=this.beams;
    for(let k=0;k<this.count;k++){
      const i=k*8;
      this.beamMasks[k]=this.coneMask(beam[i],beam[i+2],beam[i+4],beam[i+5],beam[i+7]);
    }
  }
  coneMask(x,z,s,c,reach){
    const a=this.volumes;
    let bits=0;
    for(let k=0;k<this.casters;k++){
      const dx=x-a[k*8],dz=z-a[k*8+2],d=dx*s+dz*c;
      if(d> -2.5&&d<reach+2.5&&Math.abs(dx*c-dz*s)<3.8+.24*Math.max(0,d))bits|=1<<k;
    }
    return bits;
  }
  point(x,rgb,power,diameter=1.16){
    if(this.nLights<128)this.points.set([...x,...rgb,power,diameter],this.nLights++*8);
  }
  jet(v,m,t){
    // Local metre coordinates at the actual outlet rims. No visible exhaust
    // opening is authored on the open-wheel or prototype body.
    const supra=v.model==='supra';
    if(!supra&&v.model!=='vermilion')return;
    const strength=(.85+.1*Math.sin(86*t)+.05*Math.cos(111*t))*Math.max(v.nitro.level??1,.84*(1-lightRamp(0,125,v.nitro.run??125)));
    const length=(supra?.34:.29)*strength;
    for(const x of (supra?[-.5285]:[-.625,.625])){
      const y=supra?.3148:.37,z=supra?2.2907:2.332;
      for(let i=0;i<8;i++){
        const u=i/7;
        const centre=Windshield.transform(m,[x,y+(supra?.078:0)*length*u,z+length*u]);
        this.point(centre,[.06+.55*(1-u)**4,.27+.52*(1-u),1],strength*(.56-.46*u),(supra?.48:.36)*(1-.72*u));
      }
    }
  }
  // The same submit path handles all four animated hubs, spoilers and mirrors.
  // The depth pass excludes transmissive glass and cabin-only instruments.
  cast(o,send,full=false){
    const r=this.renderer;
    if(o.npc){send(r.vehicles[o.v.color],o.m);return}
    if(o.v.ghost)return;
    const parts=o.driver?r:raceMeshes(r,o.v.model);
    if(o.v.model==='supra')SupraAsset.draw(parts.supra,o.v,send,full?{mode:0}:null,!o.driver,true);
    else drawPlayerCar(parts,o.v,send);
  }
  // Local light-space height buffers. Projecting both caster and receiver
  // along the same ray naturally handles slopes and elevated roads.
  software(){
    const r=this.renderer,L=r.light;
    this.dx=-L[0]/L[1];this.dz=-L[2]/L[1];
    this.near??=new Float32Array(320*320);
    this.far??=new Float32Array(576*576);
    this.near.fill(-1000);this.far.fill(-1000);
    if(r.cycle.shadow<.003)return;
    for(const o of this.cars){
      if(o.dist>66)break;
      if(o.dist>14){
        const delta=[o.v.x-this.view.eye[0],(o.v.elevation??o.v.heave??0)-this.view.eye[1],o.v.z-this.view.eye[2]];
        const z=Vec.dot(delta,this.view.forward);
        // Keep a low-sun shadow even when its caster is off screen.
        const reach=Math.max(12,1.55*Math.max(Math.abs(this.dx),Math.abs(this.dz))+3);
        if(z< -reach||Math.abs(Vec.dot(delta,this.view.right))>Math.max(0,z)*2+reach+1)continue;
      }
      const scale=o.driver?16:4,size=o.driver?320:576;
      this.cast(o,(mesh,m)=>this.raster(mesh,m,o.driver?this.near:this.far,scale,size));
    }
  }
  raster(mesh,m,buf,scale,size){
    const q=this.tri;
    const hh=m[13]-this.p.heave;
    const xc=size/2+(m[12]-this.p.x+hh*this.dx)*scale,zc=size/2+(m[14]-this.p.z+hh*this.dz)*scale;
    const xx=scale*(m[0]+m[1]*this.dx),xy=scale*(m[4]+m[5]*this.dx),xz=scale*(m[8]+m[9]*this.dx);
    const zx=scale*(m[2]+m[1]*this.dz),zy=scale*(m[6]+m[5]*this.dz),zz=scale*(m[10]+m[9]*this.dz);
    for(const part of mesh){
      const d=part.data;
      for(let k=0;k<d.length;k+=30){
        for(let j=0;j<3;j++){
          const n=k+j*10,x=d[n],y=d[n+1],z=d[n+2],h=m[1]*x+m[5]*y+m[9]*z+m[13]-this.p.heave;
          q[j*3]=xc+xx*x+xy*y+xz*z;
          q[j*3+1]=zc+zx*x+zy*y+zz*z;
          q[j*3+2]=h;
        }
        const ax=q[0],az=q[1],bx=q[3]-ax,bz=q[4]-az,cx=q[6]-ax,cz=q[7]-az;
        const area=bx*cz-bz*cx;if(Math.abs(area)<.0001)continue;
        const x0=Math.max(0,Math.ceil(Math.min(ax,q[3],q[6]))),x1=Math.min(size-1,Math.max(ax,q[3],q[6]));
        const z0=Math.max(0,Math.ceil(Math.min(az,q[4],q[7]))),z1=Math.min(size-1,Math.max(az,q[4],q[7]));
        if(x1<x0||z1<z0)continue;
        const inv=1/area,da=cz*inv,db=-bz*inv;
        for(let z=z0;z<=z1;z++){
          let a=((x0-ax)*cz-(z-az)*cx)*inv,b=((z-az)*bx-(x0-ax)*bz)*inv;
          for(let x=x0;x<=x1;x++,a+=da,b+=db){
            if(a<0||b<0||a+b>1)continue;
            const idx=z*size+x;
            buf[idx]=Math.max(buf[idx],q[2]+a*(q[5]-q[2])+b*(q[8]-q[2]));
          }
        }
      }
    }
  }
  sample(buf,size,x,z,h){
    if(x<0||z<0||x>=size-1||z>=size-1)return 0;
    const i=(z|0)*size+(x|0),u=x-(x|0),v=z-(z|0);
    return ((buf[i]>h)*(1-u)+(buf[i+1]>h)*u)*(1-v)+((buf[i+size]>h)*(1-u)+(buf[i+size+1]>h)*u)*v;
  }
  shadow(x,y,z){
    const h=y-this.p.heave,X=x-this.p.x+this.dx*h,Z=z-this.p.z+this.dz*h;
    let value=this.sample(this.near,320,160+X*16,160+Z*16,h+.024);
    if(this.cars.length>1)value=Math.max(value,this.sample(this.far,576,288+X*4,288+Z*4,h+.045));
    let contact=0;
    const a=this.contacts;
    for(let i=0;i<this.tires*4;i+=4){
      const dx=x-a[i],dz=z-a[i+1];
      if(Math.abs(dx)>.4||Math.abs(dz)>.4||Math.abs(y-a[i+2])>.45)continue;
      contact=Math.max(contact,a[i+3]*Math.max(0,1-8*(dx*dx+dz*dz)));
    }
    return 1-Math.max(.66*contact,.51*this.renderer.cycle.shadow*value*(1-.6*this.renderer.air.storm));
  }
  // Intersect the finite light segment with an oriented volume fitted to
  // the chassis. Work in unit radii to soften the silhouettes consistently
  // at different scales. Do not shadow a lamp with its own body.
  transmission(x,y,z,lx,ly,lz,start=0,end=this.casters,bits=63){
    const a=this.volumes;
    let through=1;
    for(let i=start*8;i<end*8;i+=8){
      if(!(bits&(1<<(i>>3))))continue;
      const X=x-a[i],Z=z-a[i+2],Y=y-a[i+1];
      const dx=lx-a[i],dz=lz-a[i+2];
      if((X>2.5&&dx>2.5)||(X< -2.5&&dx< -2.5)||(Z>2.5&&dz>2.5)||(Z< -2.5&&dz< -2.5))continue;
      const c=a[i+3],s=a[i+4],rx=a[i+5],ry=a[i+6],rz=a[i+7];
      const ax=(X*c-Z*s)*rx,az=(X*s+Z*c)*rz,ay=Y*ry;
      const bx=(dx*c-dz*s)*rx,bz=(dx*s+dz*c)*rz,by=(ly-a[i+1])*ry;
      if(bx*bx+by*by+bz*bz<1.06||ax*ax+ay*ay+az*az<1.01)continue;
      const u=bx-ax,v=by-ay,w=bz-az;
      const t=-(ax*u+ay*v+az*w)/(u*u+v*v+w*w+.000001);
      if(t<=0||t>=1)continue;
      const d=(ax+t*u)**2+(ay+t*v)**2+(az+t*w)**2;
      if(d<1.12)through=Math.min(through,.105+.895*lightRamp(.72,1.12,d));
      if(through<=.106)break;
    }
    return through;
  }
  // Soft-edged twin low beams with a dipped cutoff and a near-field lobe.
  lowBeam(ahead,lat,y){
    const side=Math.abs(lat);
    const z=ahead-this.nose;if(z<-.38||z>=58)return 0;
    const h=y-this.lampHeight-ahead*this.p.pitch+z*.036;
    const spread=.34+.215*z,off=Math.abs(side-this.lampWidth-z*.021);
    if(off>spread||h>.28+.046*z)return 0;
    const core=1-lightRamp(.16*spread,spread,off);
    const cut=1-lightRamp(.068+.016*z,.24+.043*z,h);
    const v=1-lightRamp(.24+.052*z,.68+.094*z,Math.abs(h));
    const sig=lat<0?-1:1,l=sig*this.lampWidth,cs=this.cs,sn=this.sn;
    const pass=!this.playerMask?1:this.transmission(
      this.p.x+cs*lat-sn*ahead,y,this.p.z-sn*lat-cs*ahead,
      this.p.x+cs*l-sn*this.nose,this.lampHeight+this.nose*this.p.pitch,this.p.z-sn*l-cs*this.nose,1,this.casters,this.playerMask);
    return pass*this.renderer.lights.head*core*v*cut*lightRamp(-.38,.22,z)*(1-lightRamp(11,58,z))/(1+.00059*z*z);
  }
  beam(x,y,z){
    const b=this.beams;let sum=0;
    for(let i=0;i<this.count*8;i+=8){
      const X=x-b[i],Z=z-b[i+2],q=-X*b[i+4]-Z*b[i+5],range=b[i+7];
      if(q<0||q>range)continue;
      const edge=Math.abs(Math.abs(X*b[i+5]-Z*b[i+4])-.705);
      const width=.27+q*.184;if(edge>width)continue;
      const h=Math.abs(y-b[i+1]-q*b[i+6]);
      if(h>=.33+.086*q)continue;
      const mask=this.beamMasks[i>>3];
      const pass=mask?this.transmission(x,y,z,b[i],b[i+1],b[i+2],0,this.casters,mask):1;
      sum+=pass*b[i+3]*(1-lightRamp(width*.23,width,edge))*(1-lightRamp(.12+.036*q,.33+.086*q,h))*(1-lightRamp(6,range,q));
    }
    return sum;
  }
  // Project individual subpixel bulbs. Occlude them against the final scene,
  // including traffic in front of another vehicle, before drawing the halo.
  glowCPU(){
    const r=this.renderer,a=this.points,w=r.width,h=r.height;
    for(let i=0;i<8*this.nLights;i+=8){
      const d=[a[i]-r.eye[0],a[i+1]-r.eye[1],a[i+2]-r.eye[2]],z=Vec.dot(d,r.f);
      if(z<.4)continue;
      const X=w/2+Vec.dot(d,r.r)*r.focal/z,Y=h/2-Vec.dot(d,r.u)*r.focal/z;
      const size=Math.max(2,Math.min(22,.405*a[i+7]*r.focal/z+1.6));
      for(let y=Math.max(0,Math.floor(Y-size));y<Math.min(h,Y+size);y++)for(let x=Math.max(0,Math.floor(X-size));x<Math.min(w,X+size);x++){
        const k=y*w+x;if(r.depth[k]*(z-.19)>1)continue;
        const u=((x-X)**2+(y-Y)**2)/(size*size);
        const lum=a[i+6]*(195*Math.exp(-25*u)+52*Math.exp(-3.5*u));
        const base=r.color[k];
        r.color[k]=r.pack((base&255)+lum*a[i+3],(base>>>8&255)+lum*a[i+4],(base>>>16&255)+lum*a[i+5]);
      }
    }
  }
}

// Reprojection transports today's visible point into the previous lens.
// Only camera transforms survive a frame, never color history.
class Shutter {
  constructor(){
    this.rows=new Float32Array(12);
    this.rays=new Float32Array(96);
    this.boost=0;
  }
  // Each screen edge has twelve radial lanes. CPU and GPU use the same
  // deterministic ray centres, extents and energy, independent of frame rate.
  flow(p,time,dt){
    const n=p.nitro;
    if(n?.active){
      this.boost=.76+.24*(1-lightRamp(0,132,n.run??132));
    }else this.boost=dt>0?Math.max(0,this.boost-7*dt):0;
    if(!this.boost)return;
    for(let i=0;i<24;i++){
      const seed=(i*37+13)%97/97;
      // Stagger four rays per speed group, so the edges never go dark.
      const phase=(time*(1.26+.31*(i%3))+.25*Math.floor(i/3)+.14*(i%3)+.16*(i>=12))%1;
      const k=i*4;
      this.rays[k]=(i%12-6+.23+.54*seed)/8;
      this.rays[k+1]=.32+1.18*phase;
      this.rays[k+2]=.26+.26*seed;
      this.rays[k+3]=this.boost*(.74+.35*seed)*lightRamp(0,.19,phase)*(1-lightRamp(.78,1,phase));
    }
  }
  begin(v,p,w,h,time){
    const previous=this.last,aspect=w/h;
    const sy=Math.tan(v.fov/2),sx=aspect*sy;
    this.last={v,time,sx,sy,cut:!!v.bank?.cut};
    this.taps=({off:0,low:3,medium:5,high:9,ultra:13})[p.options?.blurQuality??'medium']??0;
    this.amount=this.extra=0;
    this.flow(p,time,previous?time-previous.time:0);
    this.mask=!!this.boost;
    if(!this.taps||!previous||previous.cut||v.bank?.cut||previous.v.bank!==v.bank||previous.v.mode!==v.mode)return;
    const dt=time-previous.time,old=previous.v,delta=Vec.sub(v.eye,old.eye);
    if(dt<=0||dt>.17||Math.hypot(...delta)>Math.min(24,3+145*dt)||Vec.dot(v.forward,old.forward)<.86)return;
    const speed=Math.abs(p.speed);
    const rush=.68*lightRamp(4,47,speed)+.32*lightRamp(26,84,speed);
    if(!rush)return;
    const intensity=Math.max(0,Math.min(1,p.options?.blurIntensity??.75));
    this.amount=(.009+.010*rush)*rush*intensity/dt;
    this.extra=.0045*this.boost*intensity/dt;
    this.mask=this.mask||this.amount>0;
    for(const [i,row,scale] of [[0,old.right,previous.sx],[4,old.up,previous.sy],[8,old.forward,1]]){
      this.rows.set([Vec.dot(v.right,row)*sx/scale,Vec.dot(v.up,row)*sy/scale,
        Vec.dot(v.forward,row)/scale,Vec.dot(delta,row)/scale],i);
    }
  }
  streaks(r){
    const w=r.width,h=r.height,mask=r.heroPixels,buf=r.color;
    const core=Math.max(.75,h*.00135),halo=core*4;
    for(let i=0;i<24;i++){
      const k=i*4,slope=this.rays[k],head=this.rays[k+1],length=this.rays[k+2],power=this.rays[k+3];
      const first=Math.max(.35,head-length);
      if(first>=1||head<=.35||power<.01)continue;
      for(let col=Math.floor(first*w*.5);col<Math.min(w*.5,head*w*.5);col++){
        const x=i<12?Math.floor(w*.5)-1-col:Math.floor(w*.5)+col;
        if(x<0||x>=w)continue;
        const u=Math.abs(2*(x+.5)/w-1),t=(head-u)/length;
        const gain=power*lightRamp(.35,.84,u)*lightRamp(0,.11,t)*(1-lightRamp(.12,1,t));
        const center=(1.04-slope*u)*.5*h;
        for(let y=Math.max(0,Math.floor(center-halo));y<Math.min(h,center+halo);y++){
          const j=y*w+x;
          if(mask[j])continue;
          const d=Math.abs(y+.5-center)/core;
          const a=gain*(1-lightRamp(.05,1.12,d)),b=gain*(1-lightRamp(0,4,d));
          const c=buf[j],base=1-.48*b;
          buf[j]=r.pack((c&255)*base+43*a+4*b,(c>>8&255)*base+145*a+55*b,(c>>16&255)*base+178*a+158*b);
        }
      }
    }
  }
  cpu(r){
    if(this.amount)this.blurScene(r);
    if(this.boost)this.streaks(r);
  }
  blurScene(r){
    const w=r.width,h=r.height,mask=r.heroPixels,d=r.depth,M=this.rows;
    if(this.saved?.length!==d.length)this.saved=new Uint32Array(d.length);
    const src=this.saved;src.set(r.color);
    const taps=Math.ceil(this.taps*.6);
    for(let y=0,k=0;y<h;y++){
      const cy=1-2*(y+.5)/h;
      for(let x=0;x<w;x++,k++){
        const iz=d[k];if(iz<.009||mask[k])continue;
        const cx=2*(x+.5)/w-1,z=M[8]*cx+M[9]*cy+M[10]+M[11]*iz;
        if(z<=.1)continue;
        const gain=this.amount*lightRamp(.009,.033,iz)+this.extra*lightRamp(1/45,1/12,iz);
        const dx=Math.max(-22,Math.min(22,((M[0]*cx+M[1]*cy+M[2]+M[3]*iz)/z-cx)*w*.5*gain));
        const dy=Math.max(-22,Math.min(22,(cy-(M[4]*cx+M[5]*cy+M[6]+M[7]*iz)/z)*h*.5*gain));
        if(dx*dx+dy*dy<.8)continue;
        let a=src[k]&255,b=src[k]>>8&255,c=src[k]>>16&255,n=1;
        for(let j=1;j<=taps;j++){
          const xx=Math.round(x+dx*j/taps),yy=Math.round(y+dy*j/taps),i=yy*w+xx;
          if(xx<0||xx>=w||yy<0||yy>=h||mask[i]||Math.abs(d[i]-iz)>.21*iz)continue;
          a+=src[i]&255;b+=src[i]>>8&255;c+=src[i]>>16&255;n++;
        }
        r.color[k]=r.pack(a/n,b/n,c/n);
      }
    }
  }
}

// Each sample represents a north-facing ray, never a screen coordinate.
// Fold the luminous lower edge independently of the higher, slower filaments.
class PolarLight {
  constructor(){this.sheets=new Float32Array(1024*4);this.strength=0}
  update(t,night,intensity,storm){
    this.strength=night*intensity*(1-lightRamp(.05,.77,storm));
    if(this.strength<.002)return;
    for(let i=0;i<1024;i++){
      const a=(i-512)*.0035,drift=t*.107;
      const fold=a+.105*Math.sin(4*a+drift)+.035*Math.cos(a*8-drift*.61);
      const edge=.252+.103*Math.sin(2.75*fold-drift)+.034*Math.sin(9*fold+.63*drift)+.009*Math.cos(19*a+drift);
      const power=.66+.16*Math.sin(37*fold+1.5*drift)+.1*Math.cos(59*a-2.4*drift)+.08*Math.sin(161*fold+drift);
      const k=i*4;
      this.sheets[k]=edge;this.sheets[k+1]=power;
      this.sheets[k+2]=.415+.088*Math.sin(fold*4.4+.75*drift)+.055*Math.cos(6*a+drift);
      this.sheets[k+3]=.46+.20*Math.sin(fold*28-drift)+.11*Math.sin(a*119+drift);
    }
  }
  tint(c,az,y){
    if(this.strength<.002||y<.07||y>.91||Math.abs(az)>1.64)return c;
    const k=4*Math.floor(512+(az+.025*y)/.0035),b=this.sheets;
    const h=y-b[k],j=y-b[k+2];
    const near=b[k+1]*lightRamp(-.024,.021,h)*Math.exp(-Math.max(0,h)*8.7);
    const far=b[k+3]*lightRamp(-.04,.019,j)*Math.exp(-Math.max(0,j)*6.4);
    const gain=this.strength*(1-lightRamp(.55,1.64,Math.abs(az)));
    const purple=lightRamp(.04,.31,h)*near;
    return (255<<24)|Math.min(255,((c&255)+(18*near+36*far+152*purple)*gain)|0)|
      (Math.min(255,(c>>>8&255)+(167*near+64*far-94*purple)*gain)<<8)|
      (Math.min(255,(c>>>16&255)+(83*near+124*far+104*purple)*gain)<<16);
  }
}
