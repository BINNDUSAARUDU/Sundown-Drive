/* A depth-buffered triangle renderer for browsers that cannot create a WebGL
   context. It consumes the same meshes, physics, cameras and checkpoint data. */
class SoftwareRenderer{
  constructor(canvas){
    this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});
    this.quality='standard';this.weather='summer';this.map='solana';this.fps=60;
    this.profile=null;this.slowFrames=0;this.fastFrames=0;
    this.cycle=daylightAt(0);this.sun=this.cycle.sun;this.light=this.cycle.light;
    this.cloud=new Float32Array(256*256);
    let seed=1447;for(let i=0;i<this.cloud.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;this.cloud[i]=seed/4294967296}
    this.skyW=512;this.skyH=192;this.sky=new Uint32Array(this.skyW*this.skyH);
    this.shadow=null;
  }
  configure(options={}){
    const {quality=this.quality,weather=this.weather,map=this.map,fps=this.fps}=options;
    const first=!this.profile,weatherChanged=weather!==this.weather;
    const profile=driveGraphicsProfiles[quality]||driveGraphicsProfiles.standard;
    const fx=typeof WeatherGraphics==='undefined'?{reflection:1,cloud:1}:WeatherGraphics.prefs;
    const bins=[64,96,144,224][fx.reflection];
    if(this.bins!==bins){this.bins=bins;this.probe=null}
    const skyW=[384,512,704,960][fx.cloud];
    if(this.skyW!==skyW){
      this.skyW=skyW;this.skyH=skyW*3/8;this.sky=new Uint32Array(this.skyW*this.skyH);this.skyKey=null;
    }
    if(first||this.profile!==profile||this.fps!==fps){
      this.resolution=profile.cpuScale*Math.min(1,Math.sqrt(60/fps));
      this.fastFrames=0;this.slowFrames=0;
    }
    if(first||weatherChanged||this.profile!==profile||this.map!==map)this.invalidateWorld();
    this.quality=quality;this.weather=weather;this.map=map;this.fps=fps;this.profile=profile;
    if(first||weatherChanged)this.skyKey=null;
  }
  invalidateWorld(){this.shadow=null;this.pendingShadow=null;this.reflectCells=null;this.probe=null;this.snowScene=null;this.snowLanes=null}
  releaseMesh(mesh){if(mesh)mesh.length=0
  }
  upload(builder){
    const out=[];
    for(const g of builder.batches.values()){
      out.push({road:g.road,data:g.data instanceof Float32Array?g.data:new Float32Array(g.data),min:g.min,max:g.max});
    }
    // Lay asphalt into the Z-buffer before the underlying terrain.
    if(builder.tiled)out.sort((a,b)=>Number(b.road)-Number(a.road));
    builder.batches.clear();return out;
  }
  pack(r,g,b){return (255<<24)|(Math.min(255,Math.max(0,b))<<16)|(Math.min(255,Math.max(0,g))<<8)|Math.min(255,Math.max(0,r))}
  noise(x,y){
    const i=Math.floor(x),j=Math.floor(y),a=this.cloud;
    let f=x-i,h=y-j;f=f*f*(3-2*f);h=h*h*(3-2*h);
    const p=a[(i&255)+((j&255)<<8)],q=a[((i+1)&255)+((j&255)<<8)],r=a[(i&255)+(((j+1)&255)<<8)],s=a[((i+1)&255)+(((j+1)&255)<<8)];
    return (p+(q-p)*f)*(1-h)+(r+(s-r)*f)*h;
  }
  makeSky(){
    const [sx,sy,sz]=this.sun,{day,warm}=this.cycle;
    for(let j=0;j<this.skyH;j++){
      const latitude=(j/(this.skyH-1)-.5)*Math.PI,y=Math.sin(latitude),ring=Math.cos(latitude);
      for(let i=0;i<this.skyW;i++){
        const angle=(i/this.skyW*2-1)*Math.PI,x=Math.sin(angle)*ring,z=-Math.cos(angle)*ring;
        const mu=Math.max(0,sx*x+sy*y+sz*z),mix=Math.min(1,Math.pow(Math.max(0,y),.76)*1.14);
        let r=(201+49*mu*mu)*(1-mix)+52*mix,g=(177+4*mu*mu)*(1-mix)+117*mix,b=(190-58*mu*mu)*(1-mix)+155*mix;
        r+=(174*(1-mix)+28*mix-r)*(1-warm);
        g+=(210*(1-mix)+101*mix-g)*(1-warm);
        b+=(232*(1-mix)+175*mix-b)*(1-warm);
        if(this.air.storm>.001){
          const clearR=r,clearG=g,clearB=b;
          const rain=this.air.rain>this.air.snow;
          const qx=x/(Math.max(0,y)+.10)*1.45+13.2+this.cloudTime*.012,qy=z/(Math.max(0,y)+.1)*2-4.7;
          const f=this.noise(qx,qy)*.56+this.noise(qx*2.08+7,qy*2.08+7)*.29+this.noise(qx*4.1,qy*4.1)*.15;
          const skyMix=Math.min(1,Math.max(0,y*1.22));
          r=rain?140-84*skyMix:190-81*skyMix;g=rain?163-81*skyMix:209-59*skyMix;b=rain?176-71*skyMix:224-40*skyMix;
          const bounds=Math.min(1,Math.max(0,(f-.22)/.55))*Math.min(1,Math.max(0,y*7));
          r+=((rain?73:232)-r)*bounds;g+=((rain?85:240)-g)*bounds;b+=((rain?99:245)-b)*bounds;
          const glow=(rain?14:43)*mu**(rain?8:23);r+=glow;g+=glow;b+=glow*.85;
          const fade=Math.min(1,this.air.rain+this.air.snow);
          if(y<0){const fall=Math.min(1,-y*2.4);r+=((rain?40:139)-r)*fall;g+=((rain?52:162)-g)*fall;b+=((rain?64:182)-b)*fall}
          r=clearR+(r-clearR)*fade;g=clearG+(g-clearG)*fade;b=clearB+(b-clearB)*fade;
        }else if(y>0){
          const qx=x/(y+.075)*1.5+2.5+this.cloudTime*.009,qy=z/(y+.075)*2.7-7.4;
          const f=this.noise(qx,qy)*.5+this.noise(qx*2.08+7,qy*2.08+7)*.255+this.noise(qx*4.1+3,qy*4.1+3)*.134+this.noise(qx*8.24,qy*8.24)*.072+this.noise(qx*17,qy*17)*.039;
          const cover=Math.max(0,Math.min(1,(f-.45)*4.4))*Math.min(1,y*15)*.83,shade=Math.min(1,Math.max(0,(f-.49)*3.3));
          r+=(226+26*warm-89*shade-r)*cover;g+=(231-37*warm-47*shade-g)*cover;b+=(238-75*warm-26*shade-b)*cover;
          const fold=Math.acos(Math.cos(angle*3+.3))/Math.PI;
          const pi=(Math.min(95,Math.floor((y*2.55+.07)*96))*160+Math.min(159,Math.floor(fold*160)))*3;
          const wt=warm*(.23+.72*mu*mu)*(1-Math.min(1,Math.max(0,(y-.38)/.45)));
          r+=(cloudPlate[pi]-r)*wt;g+=(cloudPlate[pi+1]-g)*wt;b+=(cloudPlate[pi+2]-b)*wt;
          const glow=mu**145;r+=53*glow;g+=29*glow;b+=6*glow;
          // Draw the sun at the live angle in the final atmospheric pass.
        }else{const shade=Math.min(1,-y*3.2);r+=(62-r)*shade;g+=(75-g)*shade;b+=(78-b)*shade}
        if(day<1){
          const horizon=1-Math.max(0,y),moonDist=Math.sqrt(Math.max(0,2+2*(sx*x+sy*y+sz*z)));
          const moon=(1-lightRamp(.012,.025,moonDist))*(this.weather==='rain'?.12:this.weather==='winter'?.54:1);
          const grain=this.cloud[(i*89+j*131)&65535];
          const star=this.weather==='summer'&&y>.12&&grain>.994?(grain-.994)*19000:0;
          const dusk=4*day*(1-day)*horizon;
          r=r*day+(3+18*horizon+22*dusk+star+174*moon)*(1-day);
          g=g*day+(6+20*horizon+9*dusk+star+202*moon)*(1-day);
          b=b*day+(17+27*horizon+15*dusk+star+245*moon)*(1-day);
        }
        this.sky[j*this.skyW+i]=this.pack(r,g,b);
      }
    }
  }
  skyColor(x,y,z){
    let c;
    if(this.japanClimate)c=this.panorama.sample(x,y,z);
    else {
      const w=this.skyW,u=(Math.atan2(x,-z)/(2*Math.PI)+.5)*w;
      const v=Math.min(this.skyH-1.0001,Math.max(0,(Math.asin(Math.min(1,Math.max(-1,y)))/Math.PI+.5)*(this.skyH-1)));
      const i=(u|0)%w,j=(v|0)*w,k=(i+1)%w,a=u-(u|0),b=v-(v|0);
      const t=this.sky,A=t[i+j],B=t[k+j],C=t[i+j+w],D=t[k+j+w];
      c=0xff000000;
      for(let shift=0;shift<24;shift+=8)c|=Math.round(((A>>>shift&255)*(1-a)+(B>>>shift&255)*a)*(1-b)+((C>>>shift&255)*(1-a)+(D>>>shift&255)*a)*b)<<shift;
    }
    return this.polar.strength>.002?this.polar.tint(c,Math.atan2(x,-z),y):c;
  }
  newShadow(){
    const bounds=this.japanStream?{minX:this.car.x-184,maxX:this.car.x+184,minZ:this.car.z-184,maxZ:this.car.z+184}:world.bounds,margin=70;
    const parts=this.japanStream?[...this.japanStream.ground,...this.japanStream.opaque]:this.world;
    const cell=this.quality==='smooth'?1.6:this.quality==='ultra'?.85:1.2;
    const originX=bounds.minX-margin,originZ=bounds.minZ-margin;
    const w=Math.ceil((bounds.maxX+margin-originX)/cell),h=Math.ceil((bounds.maxZ+margin-originZ)/cell);
    const data=new Float32Array(w*h);data.fill(-180);
    return {cell,w,h,data,parts,left:originX,top:originZ,dx:-this.light[0]/this.light[1],dz:-this.light[2]/this.light[1],next:0,key:this.cycle.shadowKey};
  }
  updateShadow(){
    if(this.shadow?.key===this.cycle.shadowKey&&!this.pendingShadow)return;
    const layer=this.pendingShadow??=this.newShadow();
    const deadline=this.shadow?performance.now()+3:Infinity;
    const {cell,w,h,data,left:originX,top:originZ}=layer;
    do{
      const chunk=layer.parts[layer.next++];
      const d=chunk.data;
      for(let k=0;k<d.length;k+=30){
        if(d[k+9]===6||d[k+9]===7||Math.max(d[k+1],d[k+11],d[k+21])<.27)continue;
        const p=[];
        for(let j=0;j<30;j+=10){const x=d[k+j],y=d[k+j+1],z=d[k+j+2];p.push([(x+y*layer.dx-originX)/cell,(z+y*layer.dz-originZ)/cell,y])}
        const [a,b,c]=p,det=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);if(Math.abs(det)<.001)continue;
        const left=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0]))),right=Math.min(w-1,Math.floor(Math.max(a[0],b[0],c[0])));
        const top=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1]))),bottom=Math.min(h-1,Math.floor(Math.max(a[1],b[1],c[1])));
        for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
          const u=((x-a[0])*(c[1]-a[1])-(y-a[1])*(c[0]-a[0]))/det,v=((b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]))/det;
          if(u>=0&&v>=0&&u+v<=1){const idx=y*w+x,z=a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]);if(z>data[idx])data[idx]=z}
        }
      }
    }
    while(layer.next<layer.parts.length&&performance.now()<deadline);
    if(layer.next===layer.parts.length){this.shadow=layer;this.pendingShadow=null}
  }
  shadowAt(x,y,z){
    const s=this.shadow,u=(x+y*s.dx-s.left)/s.cell,v=(z+y*s.dz-s.top)/s.cell;
    if(u<0||v<0||u>=s.w-1||v>=s.h-1)return 1;
    const i=u|0,j=v|0,k=j*s.w+i,fx=u-i,fy=v-j,h=y+.72,t=s.data;
    const block=((t[k]>h)*(1-fx)+(t[k+1]>h)*fx)*(1-fy)+((t[k+s.w]>h)*(1-fx)+(t[k+s.w+1]>h)*fx)*fy;
    return 1-block*this.cycle.shadow*(this.weather==='rain'?.18:this.weather==='winter'?.26:.38);
  }
  // Reduce roadside geometry to a local horizon for paint, glass and wet surfaces.
  updateProbe(car){
    if(this.probe&&Math.hypot(car.x-this.probe.x,car.z-this.probe.z)<12)return;
    if(!this.reflectCells){
      const cells=new Map();
      for(const chunk of this.japanStream?.opaque||this.world){
        const data=chunk.data;
        for(let k=0;k<data.length;k+=90){
          const x=data[k],y=data[k+1],z=data[k+2];if(y<2.8)continue;
          const key=Math.floor(x/6)+','+Math.floor(z/6),old=cells.get(key);
          if(!old||y>old.y)cells.set(key,{x,y,z,r:data[k+6],g:data[k+7],b:data[k+8]});
        }
      }
      this.reflectCells=Array.from(cells.values());
    }
    const bins=this.bins||96,height=new Float32Array(bins),colors=new Uint32Array(bins);
    for(const cell of this.reflectCells){
      const x=cell.x-car.x,z=cell.z-car.z,d=Math.hypot(x,z);
      if(d<3||d>190)continue;
      const middle=Math.floor((Math.atan2(x,-z)/(2*Math.PI)+.5)*bins);
      const width=Math.min(15,Math.ceil(Math.atan2(3.3,d)*bins/(2*Math.PI)));
      const slope=(cell.y-1.1-(car.heave||0))/d;
      for(let j=-width;j<=width;j++){
        const bin=(middle+j+bins)%bins;
        if(slope<=height[bin])continue;
        height[bin]=slope;colors[bin]=this.pack(32+cell.r*134,32+cell.g*136,40+cell.b*140);
      }
    }
    this.probe={x:car.x,z:car.z,height,colors};
  }
  reflectedColor(x,y,z){
    const az=Math.atan2(x,-z)/(2*Math.PI)+.5;
    const i=Math.floor(az*this.probe.height.length)%this.probe.height.length;
    if(y<-.035||y>=this.probe.height[i]*Math.hypot(x,z))return this.skyColor(x,y,z);
    const c=this.probe.colors[i],ex=this.cycle.exposure;
    return this.pack((c&255)*ex[0],(c>>>8&255)*ex[1],(c>>>16&255)*ex[2]);
  }
  adapt(dt){
    if(!this.profile)return;
    // A software renderer can be geometry bound. Hold enough pixels for
    // legibility, then trade distant detail for time instead of shrinking forever.
    const budget=1/(this.japanStream?Math.min(this.fps,30):this.fps);
    if(dt>budget*1.18){this.slowFrames++;this.fastFrames=0}
    else if(dt<budget*1.07){this.fastFrames++;this.slowFrames=0}
    if(this.slowFrames>6){this.resolution=Math.max(this.japanStream?.27:.22,this.resolution-.06);this.slowFrames=0}
    if(this.fastFrames>180){this.resolution=Math.min(this.profile.cpuScale,this.resolution+.025);this.fastFrames=0}
  }
  setVehicleLights(v,local=false){
    this.braking=v.braking;this.paint=v.paint;this.lampPose=v;
    this.signals=v.indicator&&v.tick%270<136?v.indicator:0;
    this.reverseLight=v.reverse||v.power?.gear<0;
    this.running=local?this.effects.lights.head:v.parked?0:v.lights??this.effects.lights.lamps;
  }
  // The CPU stores inverse Z. Only skip a batch when every covered pixel
  // already has a closer opaque surface. The first uncovered pixel aborts.
  occluded(group){
    if(group.data.length<2000)return false;
    const w=this.width,h=this.height,b=screenBox(group,this.view,w/h);
    if(!b||b.near<10)return false;
    const x0=Math.max(0,Math.floor((1+b.left)*w*.5)-1),x1=Math.min(w-1,Math.ceil((1+b.right)*w*.5)+1);
    const y0=Math.max(0,Math.floor((1-b.high)*h*.5)-1),y1=Math.min(h-1,Math.ceil((1-b.low)*h*.5)+1);
    const depth=1/(b.near-.02);
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)if(this.depth[y*w+x]<=depth)return false;
    return true;
  }
  frame(car,traffic,camera,gate,time,friends=[],cycle=daylightAt(time)){
    this.view=camera;this.air=this.effects.air;this.lights=this.effects.lights;this.car=car;this.lightField();
    if(!this.profile)this.configure();
    this.cycle=cycle;this.sun=cycle.sun;this.light=cycle.light;this.cloudTime=time;
    this.polar??=new PolarLight();
    this.polar.update(time,1-lightRamp(.01,.34,cycle.day),this.japanClimate?.aurora??(world.id==='summit'?.9:0),this.air.storm);
    if(this.japanClimate){
      this.panorama??=new JapanSky.Panorama(false);
      if(!this.signs){
        const atlas=JapanSigns.pixels();
        this.signs=new Uint32Array(atlas.data.buffer);this.signW=atlas.width;this.signH=atlas.height;
      }
      this.panorama.update(this.japanClimate,cycle);this.skyKey=null;
      if(!this.probe||Math.hypot(car.x-this.probe.x,car.z-this.probe.z)>12)this.reflectCells=null;
      if(this.shadow&&Math.hypot(car.x-this.shadow.left-254,car.z-this.shadow.top-254)>86)this.shadow.key=-1;
    }
    else {
      const skyKey=[cycle.skyKey,this.weather,Math.round(this.air.rain*10),Math.round(this.air.snow*10)].join('/');
      if(this.skyKey!==skyKey){this.makeSky();this.skyKey=skyKey}
    }
    this.updateShadow();this.updateProbe(car);
    if(this.japanStream){
      // Probes are metres apart. Reuse irradiance within 12.5 cm cells for
      // tightly tessellated seams. Flush whenever the light field changes.
      const gi=this.japanStream.gi;
      if(!this.probeCache)this.probeCache=new Float64Array(8192*4);
      if(this.cachedGI!==gi||gi.revision!==this.cachedRevision){
        this.probeCache.fill(NaN);this.cachedRevision=gi.revision;this.cachedGI=gi;
      }
    }
    this.fleet??=new Fleet();
    this.fleet.prepare(this,car,traffic,friends,camera,time);
    this.fleet.software();this.streetShadows();
    this.carCos=Math.cos(car.yaw);this.carSin=Math.sin(car.yaw);
    if(!this.drawingHero&&this.air.powder>.015&&this.snowScene!==world){this.snowLanes=driveSnowLanes(world);this.snowScene=world}
    const canvas=this.canvas,maxPixels=this.profile.cpuPixels*Math.min(1,60/this.fps);
    const ratio=Math.min(this.resolution,Math.sqrt(maxPixels/Math.max(1,canvas.clientWidth*canvas.clientHeight)));
    const w=Math.max(1,Math.round(canvas.clientWidth*ratio)),h=Math.max(1,Math.round(canvas.clientHeight*ratio));
    if(canvas.width!==w||canvas.height!==h||!this.img){
      canvas.width=w;canvas.height=h;this.img=this.ctx.createImageData(w,h);this.color=new Uint32Array(this.img.data.buffer);this.depth=new Float32Array(w*h);
    }
    this.width=w;this.height=h;this.depth.fill(0);this.eye=camera.eye;this.time=time;
    this.f=Vec.unit(Vec.sub(camera.target,camera.eye));this.r=camera.right;this.u=camera.up;
    this.focal=h/(2*Math.tan(camera.fov*.5));this.sx=w/(2*this.focal);this.sy=h/(2*this.focal);
    this.shutter??=new Shutter();
    this.shutter.begin(camera,car,w,h,time);
    if(this.heroPixels?.length!==w*h)this.heroPixels=new Uint8Array(w*h);
    if(this.shutter.mask)this.heroPixels.fill(0);
    this.drawingHero=0;
    this.film=this.effects.film?.active?this.effects.film:null;
    this.inCabin=camera.mode===4||camera.mode===6;
    const f=this.f,r=this.r,u=this.u;
    for(const v of traffic)if(Math.hypot(v.x-car.x,v.z-car.z)<this.profile.traffic){
      this.setVehicleLights(v);this.drawMesh(this.vehicles[v.color],v.renderPose);
    }
    if(gate)this.drawMesh(this.gate,modelMatrix(gate.x,.04+(gate.y||0),gate.z,gate.yaw));
    const object=(mesh,mat)=>this.drawMesh(mesh,mat);
    drawFriends(this,friends,car,object);this.setVehicleLights(car,true);this.drawingHero=1;if(camera.mode!==3&&((camera.mode!==4&&camera.mode!==6)||car.model==='supra')&&(!camera.bank?.cut||camera.mode<2))
      drawPlayerCar(this,car,object,camera);
    Windshield.draw(this,car,camera,object);this.drawingHero=0;
    this.paint=null;this.signals=0;this.reverseLight=false;
    if(this.japanStream)this.drawMesh(this.japanStream.opaque,null);
    this.drawMesh(this.japanStream?.ground||this.world,null);
    // Fill the visible sky only. Opaque pixels already own their depth.
    // This pass must precede alpha blending with windows.
    for(let y=0;y<h;y++){
      const dy=(h*.5-y)/this.focal;
      for(let x=0;x<w;x++){
        const offset=y*w+x;
        if(this.depth[offset])continue;
        const dx=(x-w*.5)/this.focal,inv=1/Math.sqrt(1+dx*dx+dy*dy);
        this.color[offset]=this.skyColor((f[0]+r[0]*dx+u[0]*dy)*inv,(f[1]+r[1]*dx+u[1]*dy)*inv,(f[2]+r[2]*dx+u[2]*dy)*inv);
      }
    }
    if(this.japanStream)this.drawMesh(this.japanStream.glass,null);
    if(this.landmarkGlass)this.drawMesh(this.landmarkGlass,null);
    if(this.garage?.has('supra'))SupraAsset.finishGlass(this);
    this.shutter.cpu(this);
    this.fleet.glowCPU();
    this.effects.glass.distortCPU(this.color,w,h);
    this.ctx.putImageData(this.img,0,0);
  }
  drawMesh(mesh,m){
    const e=this.eye,f=this.f,r=this.r,u=this.u,w=this.width,h=this.height;
    for(const group of mesh){
      if(!m){
        const x=(group.min[0]+group.max[0])*.5-e[0],y=(group.min[1]+group.max[1])*.5-e[1],z=(group.min[2]+group.max[2])*.5-e[2];
        const radius=group.radius??=.5*Math.hypot(group.max[0]-group.min[0],group.max[1]-group.min[1],group.max[2]-group.min[2]);
        const forward=x*f[0]+y*f[1]+z*f[2];
        if(forward+radius<.15||forward-radius>this.profile.far||Math.abs(x*r[0]+y*r[1]+z*r[2])>Math.max(0,forward)*this.sx+radius*(1+this.sx)||Math.abs(x*u[0]+y*u[1]+z*u[2])>Math.max(0,forward)*this.sy+radius*(1+this.sy))continue;
        if(this.occluded(group))continue;
      }
      const d=group.data,verts=this.vertices??=[new Float64Array(13),new Float64Array(13),new Float64Array(13)];
      for(let k=0;k<d.length;k+=30){
        const mat=d[k+9];let before=0,left=0,right=0,top=0,bottom=0;
        for(let j=0;j<3;j++){
          const i=k+10*j,v=verts[j],x=d[i],y=d[i+1],z=d[i+2];
          const X=m?m[0]*x+m[4]*y+m[8]*z+m[12]:x,Y=m?m[1]*x+m[5]*y+m[9]*z+m[13]:y,Z=m?m[2]*x+m[6]*y+m[10]*z+m[14]:z;
          const dx=X-e[0],dy=Y-e[1],dz=Z-e[2];v[0]=dx*r[0]+dy*r[1]+dz*r[2];v[1]=dx*u[0]+dy*u[1]+dz*u[2];v[2]=dx*f[0]+dy*f[1]+dz*f[2];
          v[3]=X;v[4]=Y;v[5]=Z;
          const nx=d[i+3],ny=d[i+4],nz=d[i+5];
          v[6]=m?m[0]*nx+m[4]*ny+m[8]*nz:nx;v[7]=m?m[1]*nx+m[5]*ny+m[9]*nz:ny;v[8]=m?m[2]*nx+m[6]*ny+m[10]*nz:nz;
          before+=v[2]<.19;left+=v[0]<-v[2]*this.sx;right+=v[0]>v[2]*this.sx;
          top+=v[1]>v[2]*this.sy;bottom+=v[1]<-v[2]*this.sy;
        }
        if(before===3||left===3||right===3||top===3||bottom===3)continue;
        if(!before&&(this.japanStream||m)){
          // Cull subpixel triangles before shading and multi-probe sampling.
          const a=verts[0],b=verts[1],c=verts[2];
          const area=(b[0]*a[2]-a[0]*b[2])*(c[1]*a[2]-a[1]*c[2])-
                     (c[0]*a[2]-a[0]*c[2])*(b[1]*a[2]-a[1]*b[2]);
          if(Math.abs(area)*this.focal*this.focal<(m?.13:this.resolution<.35?.64:.38)*a[2]*a[2]*b[2]*c[2])continue;
        }
        const smooth=mat===1||mat===2||mat===3||mat===8||mat===5&&m&&this.lampPose?.model==='supra';
        if(mat===16){
          for(let j=0;j<3;j++){
            verts[j][9]=d[k+10*j+6];verts[j][10]=d[k+10*j+7];
          }
        }else{
          this.shade(verts[0],d,k,mat);
          for(let j=1;j<3;j++){
            if(smooth)this.shade(verts[j],d,k,mat);
            else{verts[j][9]=verts[0][9];verts[j][10]=verts[0][10];verts[j][11]=verts[0][11]}
          }
        }
        if(!before){this.triangle(verts[0],verts[1],verts[2],mat);continue}
        const clipped=[];
        for(let j=0;j<3;j++){
          const a=verts[j],b=verts[(j+1)%3],aIn=a[2]>=.19,bIn=b[2]>=.19;
          if(aIn)clipped.push(a);
          if(aIn!==bIn){const t=(.19-a[2])/(b[2]-a[2]),v=new Float64Array(13);for(let n=0;n<12;n++)v[n]=a[n]+t*(b[n]-a[n]);clipped.push(v)}
        }
        for(let j=1;j+1<clipped.length;j++)this.triangle(clipped[0],clipped[j],clipped[j+1],mat);
      }
    }
  }
  shade(v,d,k,mat){
    const x=v[3],y=v[4],z=v[5],eye=this.eye;
    let nx=v[6],ny=v[7],nz=v[8];
    let dx=eye[0]-x,dy=eye[1]-y,dz=eye[2]-z;
    const len=Math.hypot(dx,dy,dz)||1;dx/=len;dy/=len;dz/=len;
    let nv=nx*dx+ny*dy+nz*dz;if(nv<0){nx=-nx;ny=-ny;nz=-nz;nv=-nv}
    const ex=this.cycle.exposure,L=this.light,light=Math.max(0,nx*L[0]+ny*L[1]+nz*L[2]);
    let red=d[k+6]*255,green=d[k+7]*255,blue=d[k+8]*255;
    if(mat===1&&this.paint){red=this.paint[0]*250;green=this.paint[1]*250;blue=this.paint[2]*250}
    const direct=light*(y<.25?1:this.shadowAt(x,y,z)),amb=.38+(ny*.5+.5)*.37;
    let a=red*(amb+direct*.65),b=green*(amb+.02+direct*.42),c=blue*(amb+.085+direct*.23);
    const rain=this.weather==='rain',snow=this.weather==='winter';
    const moist=this.air.rain,ice=this.air.snow;
    if(moist){a+=(red*(amb+.13*direct)-a)*moist;b+=(green*(amb+.055+.17*direct)-b)*moist;c+=(blue*(amb+.11+.19*direct)-c)*moist}
    if(ice){a+=(red*(amb+.03+.41*direct)-a)*ice;b+=(green*(amb+.09+.40*direct)-b)*ice;c+=(blue*(amb+.16+.42*direct)-c)*ice}
    a*=ex[0];b*=ex[1];c*=ex[2];
    if(this.japanStream&&len<58&&mat!==4&&mat!==13){
      const u=Math.round(x*8),v=Math.round(y*8),w=Math.round(z*8);
      const id=(u*65536+w)*8192+v,idx=((u*73^v*493^w*1731)&8191)*4;
      const cache=this.probeCache;
      if(cache[idx]!==id){
        const L=this.cachedGI.sample(u*.125,v*.125,w*.125,this.indirect??=new Float32Array(3));
        cache[idx]=id;cache[idx+1]=L[0];cache[idx+2]=L[1];cache[idx+3]=L[2];
      }
      a+=red*cache[idx+1];b+=green*cache[idx+2];c+=blue*cache[idx+3];
    }
    if(mat===1||mat===2||mat===3||mat===8){
      const rx=2*nv*nx-dx,ry=2*nv*ny-dy,rz=2*nv*nz-dz;
      const sk=this.reflectedColor(rx,ry,rz);
      const er=sk&255,eg=(sk>>>8)&255,eb=(sk>>>16)&255;
      const fres=(1-Math.min(1,nv))**4;
      const refl=mat===1?.32+.54*fres:mat===3?.75:mat===8?.34+.17*fres:.50+.37*fres;
      const spec=(.10+.90*this.cycle.day)*Math.max(0,rx*L[0]+ry*L[1]+rz*L[2])**75*(rain?.12:snow?.48:1);
      a=a*(1-refl)+er*refl+spec*115;b=b*(1-refl)+eg*refl+spec*68;c=c*(1-refl)+eb*refl+spec*36;
    }else if(mat===4){a=red*1.24;b=green*1.24;c=blue*1.24}
    else if(mat===17){const mix=this.lights.lamps;a+=(311-a)*mix;b+=(260-b)*mix;c+=(191-c)*mix}
    else if(mat===18){const power=.23+.54*this.running;a=this.braking?255:red*power;b=this.braking?66:green*power;c=this.braking?36:blue*power;
      if(this.signals||this.reverseLight){
        const lat=(x-this.lampPose.x)*Math.cos(this.lampPose.yaw)-(z-this.lampPose.z)*Math.sin(this.lampPose.yaw);
        if(this.reverseLight&&Math.abs(lat)<.64){a=239;b=246;c=255}
        if(lat*this.signals>.56){a=255;b=136;c=13}
      }
    }
    else if(mat===20){
      a=this.braking?255:85+121*this.running;b=this.braking?46:9;c=this.braking?22:16;
    }else if(mat===21){
      const lat=(x-this.lampPose.x)*Math.cos(this.lampPose.yaw)-(z-this.lampPose.z)*Math.sin(this.lampPose.yaw);
      const lit=this.signals*lat>0;
      a=lit?255:147;b=lit?160:61;c=lit?17:9;
    }else if(mat===22){
      a=this.reverseLight?245:115;b=this.reverseLight?250:120;c=this.reverseLight?255:124;
    }
    else if(mat===19){const power=.39+this.running;a=red*power;b=green*power;c=blue*power}
    else if(mat===9&&!rain&&!snow){a=red*(.59+.49*light)*ex[0];b=green*(.62+.39*light)*ex[1];c=blue*(.59+.22*light)*ex[2]}
    else if(mat===7){a=43*ex[0];b=92*ex[1];c=104*ex[2]}
    if(!this.drawingHero&&this.air.powder>.015&&(mat===0||mat===9||mat===10||mat===11)){
      const slope=mat===9?Math.abs(v[7]):Math.max(0,v[7]);
      let covered=Math.min(1,Math.max(0,(slope-.28)*1.8))*(mat===9?.79:.89)*lightRamp(0,.7,this.air.powder);
      if(mat===0&&y<.04)covered*=.27;
      const variation=this.noise(x*.36,z*.36)*15;
      a+=((201+variation)*ex[0]-a)*covered;b+=((216+variation)*ex[1]-b)*covered;c+=((230+variation)*ex[2]-c)*covered;
    }
    if(this.fleet.count&&len<125&&mat!==19&&mat!==18&&mat!==6&&mat!==10&&mat!==11){
      const beam=this.fleet.beam(x,y,z);a+=78*beam;b+=85*beam;c+=95*beam;
    }
    if(len<96&&mat<16&&mat!==6&&mat!==10&&mat!==11&&(this.lights.head||this.fleet.signal||this.lights.brake)){
      const X=x-this.car.x,Z=z-this.car.z,F=-X*this.carSin-Z*this.carCos,S=X*this.carCos-Z*this.carSin;
      const rig=this.fleet,lat=Math.abs(S),H=y-this.car.heave;
      if(this.lights.head&&F>1.6){
        const b0=rig.lowBeam(F,S,y);
        if(b0>0){
          const Z0=F-rig.nose,X0=Math.sign(S)*rig.lampWidth-S;
          const lx=X0*this.carCos+Z0*this.carSin,lz=Z0*this.carCos-X0*this.carSin,ly=rig.lampHeight+rig.nose*this.car.pitch-y;
          const inv=1/Math.max(.001,Math.sqrt(lx*lx+ly*ly+lz*lz));
          const facing=Math.max(0,(nx*lx+ny*ly+nz*lz)*inv);
          const spec=Math.max(0,2*facing*nv-(dx*lx+dy*ly+dz*lz)*inv)**26;
          const incident=b0*(.34+.56*facing+spec*(mat===1?1.1:.24))*(1-.59*this.cycle.day);
          a+=181*incident;b+=202*incident;c+=226*incident;
        }
      }
      if(rig.signal*S>0){
        const dist=Math.min(Math.abs(F-rig.nose),Math.abs(F+rig.rear));
        const amber=1-lightRamp(.01,1,.19*dist*dist+.83*(lat-.79)**2+.73*H*H);
        a+=113*amber;b+=38*amber;
      }
      if(F< -rig.rear+.33&&F> -5&&Math.abs(H)<1.3){
        const redPool=(1-lightRamp(.1,1.15,Math.abs(lat-.68)))*(1-lightRamp(2.26,5,-F))*(.17*this.lights.head+this.lights.brake);
        a+=73*redPool;b+=2*redPool;
      }
    }
    const fog=(1-Math.exp(-Math.max(0,len-(rain?13:snow?18:40))*(rain?.004:snow?.0038:.0017)))*(rain||snow?1:.82);
    v[9]=a+((rain?141:snow?189:215)*ex[0]-a)*fog;v[10]=b+((rain?163:snow?209:178)*ex[1]-b)*fog;v[11]=c+((rain?176:snow?224:167)*ex[2]-c)*fog;
  }
  lightField(){
    if(!this.lights.count)return;
    const x0=Math.floor(this.car.x)-64,z0=Math.floor(this.car.z)-64;
    const key=x0+','+z0+','+Math.round(this.lights.lamps*32);
    if(this.poolKey===key&&this.poolMap===world)return;
    this.poolKey=key;this.poolMap=world;
    this.poolX=x0;this.poolZ=z0;
    const pool=this.pool??=new Float32Array(256*256);
    pool.fill(0);
    for(let i=0;i<this.lights.count*4;i+=4){
      const data=this.lights.data,X=2*(data[i]-x0),Z=2*(data[i+2]-z0);
      const h2=(data[i+1]-(world.terrainHeight?.(data[i],data[i+2])||0))**2;
      for(let j=Math.max(0,Math.floor(Z)-38);j<=Math.min(255,Z+38);j++){
        const d=h2+(j-Z)*(j-Z)*.25;
        for(let k=Math.max(0,Math.floor(X)-38);k<=Math.min(255,X+38);k++){
          const ds=d+(k-X)*(k-X)*.25;
          if(ds<350)pool[j*256+k]+=data[i+3]*(1-ds/350)*h2/(ds+.01);
        }
      }
    }
  }
  // Update just the footprint of each nearby moving caster, leaving the
  // static street-light field intact. Bilinear filtering hides cell boundaries.
  streetShadows(){
    if(!this.lights.count)return;
    const P=this.shadedPool??=new Float32Array(256*256);
    P.set(this.pool);
    const fleet=this.fleet,a=fleet.volumes,b=this.lights.data;
    for(let k=0;k<fleet.casters;k++){
      const x=a[k*8],z=a[k*8+2],y=a[k*8+1]-1/a[k*8+6]-.1;
      const col=Math.round(2*(x-this.poolX)),row=Math.round(2*(z-this.poolZ));
      for(let i=0;i<this.lights.count*4;i+=4){
        if((x-b[i])**2+(z-b[i+2])**2>385)continue;
        const h2=(b[i+1]-y)**2;
        for(let j=Math.max(0,row-12);j<=Math.min(255,row+12);j++){
          const Z=this.poolZ+j*.5,d=h2+(Z-b[i+2])**2;
          for(let u=Math.max(0,col-12);u<=Math.min(255,col+12);u++){
            const X=this.poolX+u*.5,ds=d+(X-b[i])**2;
            if(ds>=350)continue;
            const blocked=1-fleet.transmission(X,y,Z,b[i],b[i+1],b[i+2],k,k+1);
            const n=j*256+u;
            P[n]=Math.max(.1*this.pool[n],P[n]-blocked*b[i+3]*(1-ds/350)*h2/(ds+.01));
          }
        }
      }
    }
  }
  groundPixel(mat,X,Y,Z,red,green,blue){
    const {day,exposure:ex}=this.cycle;
    let shade=this.shadowAt(X,Y,Z);
    if(mat===6){
      const grain=this.cloud[((X*29|0)&255)+(((Z*29|0)&255)<<8)]-.5;
      shade*=.94+grain*.105;
      const viewX=X-this.eye[0],viewZ=Z-this.eye[2],range=Math.sqrt(viewX*viewX+viewZ*viewZ)+.15;
      const along=Math.max(0,(viewX*this.light[0]+viewZ*this.light[2])/range);
      const wet=this.cloud[((X*1.6|0)&255)+(((Z*.32|0)&255)<<8)];
      if(this.air.wet>.015){
        const puddle=this.noise(X*.18,Z*.13);
        const phase=this.time*2.3+Math.floor(X*1.7)*.21+Math.floor(Z*1.7)*.37;
        const ripple=Math.sin(phase*4+range*7.2)*.045;
        const mirror=(.19+puddle*.46+ripple)*Math.min(1,range/6.5);
        const sky=this.reflectedColor(viewX/range,Math.min(.99,(this.eye[1]-Y)/range+ripple),viewZ/range);
        const amount=lightRamp(0,.8,this.air.wet);
        red+=(red*.71*(1-mirror)+(sky&255)*mirror-red)*amount;
        green+=(green*.74*(1-mirror)+(sky>>>8&255)*mirror-green)*amount;
        blue+=(blue*.76*(1-mirror)+(sky>>>16&255)*mirror-blue)*amount;
      }
      if(this.air.powder>.015){
        const lanes=this.snowLanes,ix=Math.floor((X-lanes.left)/lanes.cell),iz=Math.floor((Z-lanes.top)/lanes.cell);
        const lane=ix<0||iz<0||ix>=lanes.width||iz>=lanes.height?16:lanes.data[iz*lanes.width+ix]*(16/255);
        const tracks=Math.abs((lane+1.95)%3.9-1.95);
        const packed=Math.max(0,Math.min(1,(Math.abs(tracks-.82)-.16)*1.3));
        const drift=this.noise(X*.4,Z*.4);
        const cover=lightRamp(0,.7,this.air.powder)*Math.min(.90,.14+packed*.45+Math.max(0,Math.min(1,(lane-7)/4))*.29+(drift-.5)*.34);
        red+=((188+drift*22)*ex[0]-red)*cover;green+=((205+drift*19)*ex[1]-green)*cover;blue+=((220+drift*16)*ex[2]-blue)*cover;
      }else{
        const gleam=(1-this.air.wet)*along**27*(.4+.6*wet)*Math.min(1,8/range+.24)*38*(.13+.87*day);
        red+=gleam;green+=gleam*.59;blue+=gleam*.29;
      }
    }
    return this.shadeLights(X,Y,Z,red,green,blue,shade);
  }
  shadeLights(X,Y,Z,red,green,blue,shade){
    if(this.japanStream||Math.abs(Y)<.45){
      shade*=this.fleet.shadow(X,Y,Z);
      const dx=X-this.car.x,dz=Z-this.car.z,ahead=-this.carSin*dx-this.carCos*dz,side=Math.abs(this.carCos*dx-this.carSin*dz);
      if(this.fleet.count){
        const e=this.fleet.beam(X,Y,Z)*(1+.55*this.air.wet);
        red+=119*e;green+=129*e;blue+=139*e;
      }
      const lamps=this.lights;
      if(lamps.head&&ahead>1.7&&ahead<61){
        const beam=this.fleet.lowBeam(ahead,this.carCos*dx-this.carSin*dz,Y)*(1-.49*this.cycle.day)*(1+.23*this.air.wet);
        red+=135*beam;green+=148*beam;blue+=161*beam;
      }
      if(this.fleet.signal*(this.carCos*dx-this.carSin*dz)>0&&Math.abs(ahead)<5){
        const d=Math.min(Math.abs(ahead-this.fleet.nose),Math.abs(ahead+this.fleet.rear));
        const pulse=(1-lightRamp(.01,1,.19*d*d+.83*(side-.79)**2))*(.62+.38*this.air.wet);
        red+=132*pulse;green+=42*pulse;blue+=3*pulse;
      }
      if((lamps.brake||lamps.head)&&ahead< -2&&ahead> -7){
        const tail=(lamps.brake+.16*lamps.head)*(1-lightRamp(.0,.61+.24*(-ahead-2),Math.abs(side-.71)))*(1-lightRamp(2,6.8,-ahead));
        red+=tail*(53+this.air.wet*54);green+=tail*3;
      }
      if(lamps.count){
        // Cached radiance field decouples street lighting work from
        // image resolution and the number of overlapping lamp cones.
        const u=(X-this.poolX)*2,v=(Z-this.poolZ)*2;
        if(u>=0&&u<255&&v>=0&&v<255){
          const a=u|0,b=v|0,j=a+(b<<8),sx=u-a,sy=v-b,P=this.shadedPool;
          const energy=(P[j]*(1-sx)+P[j+1]*sx)*(1-sy)+(P[j+256]*(1-sx)+P[j+257]*sx)*sy;
          red+=104*energy;green+=69*energy;blue+=37*energy;
        }
      }
    }
    return this.pack(red*shade,green*shade,blue*shade);
  }
  coatPixel(film,a,b,c,k0,k1,k2,mat,red,green,blue){
    const owner=this.effects.pose,day=this.cycle.day;
    const X=k0*a[3]+k1*b[3]+k2*c[3]-owner.x,H=k0*a[4]+k1*b[4]+k2*c[4]-(owner.heave||0)-(owner.model==='supra'?0:.034),Z=k0*a[5]+k1*b[5]+k2*c[5]-owner.z;
    const lat=X*film.c-Z*film.s,long=X*film.s+Z*film.c,side=Math.abs(lat);
    if((!this.inCabin||long<-.65)&&(mat===1||mat===2||mat===13||side>.62||H<.42||H>1.02||Math.abs(long)>.83)){
      const up=Math.max(0,k0*a[7]+k1*b[7]+k2*c[7]),u=up>.52||side<.64?lat:long,v=up>.52?long:H;
      const lower=Math.max(0,Math.min(1,1.25-1.55*H));
      const fx=WeatherGraphics.prefs;
      const grain=this.noise(u*(11+fx.dirt*4),v*(11+fx.dirt*4));
      const light=.26+.74*day;
      const mud=Math.min(.93,film.mud*lower*(.23+grain*1.56)),dust=film.dust*(.11+lower*.51);
      let swept=0;
      if((mat===13||mat===2)&&long<-.06){
        const supra=owner.model==='supra',proto=owner.model==='vortex';
        const t=(H-(supra?.882:proto?.683:.789))/(supra?.274:proto?.4:.376);
        const u=.5+lat/(supra?1.37-.32*t:proto?.845-.11*t:1.43-.31*t);
        if(t>0&&t<1&&u>0&&u<1)swept=this.effects.glass.exterior(u,1-t);
      }
      const snow=film.snow>0?(1-swept)*Math.max(0,Math.min(.95,(film.snow*up-.48*this.noise(u*17,v*(17+fx.snow*6)))*2)):0;
      const wet=Math.max(film.wet,film.lower*lower)*(1-swept);
      let drop=0;
      if(wet>.01){
        const dx=(u-(up>.52||side<.64?film.cross:film.flow))*(17+fx.drops*5);
        const dy=(v-(up>.52?film.flow:-film.fall))*(17+fx.drops*5);
        const seed=this.cloud[(Math.floor(dx)&255)+((Math.floor(dy)&255)<<8)];
        const bx=dx%1-(dx<0?-1:0)-.20-seed*.58,by=dy%1-(dy<0?-1:0)-.38-seed*.19;
        if(seed<wet)drop=Math.max(0,1-18*(bx*bx+by*by))*light*68;
      }
      const keep=(1-.12*wet)*(1-mud)*(1-dust),add=(drop+light*(mud*60+dust*160));
      red=(red*keep+add)*(1-snow)+211*light*snow;
      green=(green*keep+add*.78)*(1-snow)+225*light*snow;
      blue=(blue*keep+add*.61)*(1-snow)+239*light*snow;
    }
    return this.pack(red,green,blue);
  }
  triangle(a,b,c,mat){
    const w=this.width,h=this.height,f=this.focal;
    const az=1/a[2],bz=1/b[2],cz=1/c[2];
    const ax=w*.5+a[0]*f*az,ay=h*.5-a[1]*f*az,bx=w*.5+b[0]*f*bz,by=h*.5-b[1]*f*bz,cx=w*.5+c[0]*f*cz,cy=h*.5-c[1]*f*cz;
    const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(det)<.085)return;
    const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),x1=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5)),y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),y1=Math.min(h-1,Math.floor(Math.max(ay,by,cy)-.5));
    const uX=(cy-ay)/det,vX=(ay-by)/det,uY=(ax-cx)/det,vY=(bx-ax)/det;
    const baseU=(x0+.5-ax)*uX+(y0+.5-ay)*uY,baseV=(x0+.5-ax)*vX+(y0+.5-ay)*vY;
    const solid=this.pack(a[9],a[10],a[11]),dB=bz-az,dC=cz-az,depth=this.depth,buf=this.color;
    const floor=mat===14||mat===13||mat===6||mat===7||mat===8||mat===11||mat===10&&Math.abs(a[7])>.6;
    const film=this.drawingHero&&this.film&&(mat===13||mat<=5&&mat!==4)?this.film:null;
    const smooth=!!film||mat===1||mat===2||mat===3||mat===5&&this.lampPose?.model==='supra';
    const day=this.cycle.day;
    for(let y=y0;y<=y1;y++){
      let previousX=-10;
      let t=baseU+(y-y0)*uY,s=baseV+(y-y0)*vY,idx=y*w+x0;
      // Clip the scan to the three barycentric half-planes. Large highway
      // triangles otherwise walk most of the screen even on narrow rows.
      let start=x0,end=x1;
      if(x1-x0>23){
        let lo=0,hi=x1-x0;
        if(uX>0)lo=Math.max(lo,(-.000003-t)/uX);else if(uX<0)hi=Math.min(hi,(-.000003-t)/uX);
        if(vX>0)lo=Math.max(lo,(-.000003-s)/vX);else if(vX<0)hi=Math.min(hi,(-.000003-s)/vX);
        if(uX+vX<0)lo=Math.max(lo,(1.000003-t-s)/(uX+vX));else if(uX+vX>0)hi=Math.min(hi,(1.000003-t-s)/(uX+vX));
        if(lo>hi)continue;
        const skip=Math.floor(lo);start+=skip;end=x0+Math.floor(hi);
        idx+=skip;t+=skip*uX;s+=skip*vX;
      }
      for(let x=start;x<=end;x++,idx++,t+=uX,s+=vX){
        if(t<-.000002||s<-.000002||t+s>1.000002)continue;
        const iz=az+t*dB+s*dC;if(iz<=depth[idx])continue;
        if(mat===13&&this.shutter.mask&&this.drawingHero)this.heroPixels[idx]=1;
        if(mat!==13){depth[idx]=iz;if(this.shutter.mask)this.heroPixels[idx]=this.drawingHero}
        if(mat===16){
          const wa=(1-t-s)*az/iz,wb=t*bz/iz,wc=s*cz/iz;
          const col=Math.max(0,Math.min(this.signW-1,Math.floor((wa*a[9]+wb*b[9]+wc*c[9])*this.signW)));
          const row=Math.max(0,Math.min(this.signH-1,Math.floor((wa*a[10]+wb*b[10]+wc*c[10])*this.signH)));
          buf[idx]=this.signs[row*this.signW+col];continue;
        }
        if(!floor&&!smooth){buf[idx]=solid;continue}
        const k0=(1-t-s)*az/iz,k1=t*bz/iz,k2=s*cz/iz;
        let red=k0*a[9]+k1*b[9]+k2*c[9],green=k0*a[10]+k1*b[10]+k2*c[10],blue=k0*a[11]+k1*b[11]+k2*c[11];
        if(floor){
          const X=k0*a[3]+k1*b[3]+k2*c[3],Y=k0*a[4]+k1*b[4]+k2*c[4],Z=k0*a[5]+k1*b[5]+k2*c[5];
          let shade=1;
          if(mat===13){
            let vx=X-this.eye[0],vy=Y-this.eye[1],vz=Z-this.eye[2];
            const length=Math.hypot(vx,vy,vz)||1;vx/=length;vy/=length;vz/=length;
            const nx=a[6],ny=a[7],nz=a[8],incidence=vx*nx+vy*ny+vz*nz;
            const reflection=this.reflectedColor(vx-2*incidence*nx,vy-2*incidence*ny,vz-2*incidence*nz);
            const amount=(this.japanStream?.19:.05)+.79*(1-Math.min(1,Math.abs(incidence)))**5;
            const back=buf[idx];
            red=(back&255)*(1-amount)+(reflection&255)*amount;
            green=(back>>>8&255)*(1-amount)+(reflection>>>8&255)*amount;
            blue=(back>>>16&255)*(1-amount)+(reflection>>>16&255)*amount;
          }else if(mat===14){
            const across=Math.abs(a[6])>.55?Z:X;
            const row=Math.floor(Y/.087),u=across/.255+(row&1)*.5,v=Y/.087;
            const joint=Math.min((u-Math.floor(u))*.255,(v-Math.floor(v))*.087);
            const fade=lightRamp(.012,.045,iz);
            const noise=this.cloud[(Math.floor(u)&255)+((row&255)<<8)];
            shade=1+((joint<.007?.34:(noise-.5)*.28)*fade);
          }else if(mat===8){
            const uv=Math.abs(a[6])>.5?Z:X,gx=uv/2.7,gy=Y/3,cellX=gx-Math.floor(gx),cellY=gy-Math.floor(gy);
            shade=cellX<.045||cellY<.075?.66:.88+.15*this.cloud[(Math.floor(gx)&255)+((Math.floor(gy)&255)<<8)];
            if(cellX>.06&&cellY>.08&&this.cloud[(Math.floor(gx)&255)+((Math.floor(gy)&255)<<8)]>.62+.28*day){red=red*.65+84;green=green*.65+60;blue=blue*.65+38}
          }else if(mat===7){
            const stripe=Math.sin(X*.5+Z*.34+this.time)*Math.sin(X*1.7-Z*.8+this.time);
            const vx=X-this.eye[0],vz=Z-this.eye[2],range=Math.hypot(vx,vz)||1,ry=Math.min(.98,this.eye[1]/range+stripe*.065);
            const reflection=this.reflectedColor(vx/range,ry,vz/range),weight=.54+stripe*.09;
            red+=( (reflection&255)-red)*weight;green+=((reflection>>>8&255)-green)*weight;blue+=((reflection>>>16&255)-blue)*weight;
          }else{
            // Coarse material sampling on tight budgets. Coverage, depth,
            // lane paint and silhouettes still use the full pixel grid.
            if(mat===6&&this.resolution<.41&&x===previousX+1&&iz>.024){
              buf[idx]=buf[idx-1];
            }else{
              buf[idx]=this.groundPixel(mat,X,Y,Z,red,green,blue);previousX=x;
            }
            continue;
          }
          red*=shade;green*=shade;blue*=shade;
        }
        if(film){buf[idx]=this.coatPixel(film,a,b,c,k0,k1,k2,mat,red,green,blue);continue}
        buf[idx]=this.pack(red,green,blue);
      }
    }
  }
}
