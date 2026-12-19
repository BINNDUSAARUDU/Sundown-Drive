function coastalMap(){
const {xs,zs}={xs:[0,82,164,246],zs:[-400,-300,-200,-100,0,100,200,300,400],solids:[]};
const gates=[
  {x:4,z:-63,yaw:0},{x:4,z:-183,yaw:0},{x:65,z:-196,yaw:-Math.PI/2},
  {x:86,z:-261,yaw:0},{x:148,z:-296,yaw:-Math.PI/2},{x:160,z:-218,yaw:Math.PI},
  {x:160,z:-90,yaw:Math.PI},{x:94,z:-4,yaw:Math.PI/2},{x:34,z:-4,yaw:Math.PI/2},
  {x:-4,z:72,yaw:Math.PI}
];

  const roads=xs.map(x=>[[x,-409],[x,409]]).concat(zs.map(z=>[[-9,z],[255,z]]));
  const nearest=(list,v)=>list.reduce((a,b)=>Math.abs(a-v)<Math.abs(b-v)?a:b);
  return {xs,zs,roads,gates,roadWidth:11.5,spawn:{x:3.8,z:63,yaw:0},trafficRoutes:[
    [[0,-400],[82,-400],[82,300],[0,300]],
    [[0,400],[246,400],[246,-200],[0,-200]],
    [[82,-300],[164,-300],[164,200],[82,200]],
    [[0,100],[164,100],[164,-100],[0,-100]],
    [[82,0],[246,0],[246,-400],[82,-400]]
  ],
    bounds:{minX:-45,maxX:256.6,minZ:-410.6,maxZ:410.6},
    trialRoute:[[3.8,63],[3.8,-196],[86,-196],[86,-296],[160,-296],[160,-4],[-4,-4],[-4,72]],
    districtAt(x,z){
      if(x< -12)return 'Beachwalk';
      const xi=nearest(xs,x),zi=nearest(zs,z);
      if(Math.abs(z-zi)<Math.abs(x-xi))return ['North Point','Coral Street','Marina Way','Palmetto Street','Solana Avenue','Bay Street','Cove Avenue','Palm Street','South Point'][zs.indexOf(zi)];
      return ['Ocean Drive','Palm Avenue','Marina Boulevard','Skyline Avenue'][xs.indexOf(xi)];
    }};
}
function loadWorld(id){
  const data=id==='japan'?Japan.map():id==='summit'?alpineMap():coastalMap(),segments=[];
  for(const road of data.roads)for(let i=1;i<road.length;i++){
    const [x,z]=road[i-1],[endX,endZ]=road[i],dx=endX-x,dz=endZ-z,len=Math.hypot(dx,dz);
    if(len>.01)segments.push({x,z,dx:dx/len,dz:dz/len,len});
  }
  return {...data,id,segments,fixtures:[],solids:[],obstacles:new Map()};
}
let world=loadWorld('solana');
function indexObstacles(){
  world.obstacles.clear();
  for(const s of world.solids)for(let x=Math.floor((s.x-s.w/2-1)/24);x<=Math.floor((s.x+s.w/2+1)/24);x++)
    for(let z=Math.floor((s.z-s.d/2-1)/24);z<=Math.floor((s.z+s.d/2+1)/24);z++){
      const key=x+','+z;
      if(!world.obstacles.has(key))world.obstacles.set(key,[]);
      world.obstacles.get(key).push(s);
    }
}
function along(s,x,z){return Math.max(0,Math.min(s.len,(x-s.x)*s.dx+(z-s.z)*s.dz))}
function onRoad(x,z){
  return world.segments.some(s=>{const t=along(s,x,z);return (x-s.x-s.dx*t)**2+(z-s.z-s.dz*t)**2<=world.roadWidth**2});
}
function buildGround(b) {
  if(world.id==='japan'){JapanGround.generate(world,b);buildGalleries(b);indexObstacles();return}
  if(world.id==='summit'){buildAlpine(b,world);buildGalleries(b);indexObstacles();return}

  function tile(x1,x2,z1,z2,y,c,m=0){b.quad([x1,y,z1],[x1,y,z2],[x2,y,z2],[x2,y,z1],c,m)}
  for(let z=-750;z<750;z+=50){
    tile(-47,-26,z,z+50,-.045,'#cdb897',11);
    tile(-26,-11.4,z,z+50,.055,'#c4ab96',10);
    tile(-11.4,270,z,z+50,0,'#44464a',6);
    tile(270,650,z,z+50,-.04,'#7e8872',10);
    tile(-950,-47,z,z+50,-.09,'#376976',7);
    for(let j=0;j<50;j+=4)tile(-26,-11.5,z+j,z+j+.045,.061,'#998f87',10);
  }
  const paint='#d5cbb7',yellow='#daad63';
  for(const x of world.xs){
    for(let z=-410;z<=410;z+=5){
      if(world.zs.some(c=>Math.abs(c-z)<13))continue;
      for(const d of [-.14,.14])tile(x+d-.065,x+d+.065,z-2.51,z+2.51,.014,yellow);
      for(const d of [-5.55,5.55])tile(x+d-.07,x+d+.07,z-1.23,z+1.23,.013,paint);
      for(const d of [-10.5,10.5])tile(x+d-.055,x+d+.055,z-2.51,z+2.51,.012,paint);
    }
  }
  for(const z of world.zs){
    for(let x=0;x<=251;x+=5){
      if(world.xs.some(c=>Math.abs(x-c)<13))continue;
      for(const d of [-.14,.14])tile(x-2.51,x+2.51,z+d-.065,z+d+.065,.014,yellow);
      for(const d of [-5.55,5.55])tile(x-1.23,x+1.23,z+d-.07,z+d+.07,.013,paint);
    }
    for(const x of world.xs)for(const sign of [-1,1]){
      // Ladder crossings at the edge of each intersection.
      for(let n=-9;n<10;n+=1.5){
        tile(x+n,x+n+.52,z+sign*12-1.25,z+sign*12+1.25,.017,paint);
        if((x>0||sign>0)&&(x<246||sign<0))tile(x+sign*12-1.25,x+sign*12+1.25,z+n,z+n+.52,.017,paint);
      }
    }
  }
  // Planters at street ends make the city limits legible, with gaps at each corner.
  for(const z of [-412,412])for(let x=-9;x<257;x+=7){
    b.box(x,.44,z,6.5,.88,1.18,'#b4a595',10);
    b.box(x,.99,z,5.8,.45,.96,'#5e694b',9);
  }
  for(let z=-404;z<=404;z+=8){
    b.box(258,.48,z,1.1,.96,7.75,'#b4a595',10);
  }
  buildCity(b,world);buildCoast(b,world);enrichSolana(b,world);buildGalleries(b);indexObstacles();
}
// Lit concrete road galleries. Length and orientation follow existing
// uninterrupted straights. Piers also enter the shared physical collision grid.
function buildGalleries(b){
  const jp=world.id==='japan',pass=world.id==='summit';
  const galleries=jp?[[360,-430,140,true],[0,-550,96,false]]:
    pass?[[39,-237,40,true]]:[[164,-150,52,false]];
  world.galleries=[];
  for(const [x,z,length,horizontal] of galleries){
    const r=world.roadWidth-.22,depth=length*.5;
    const box=(along,side,h,l,w,t,color,m=10)=>{
      const X=x+(horizontal?along:side),Z=z+(horizontal?side:along);
      const y=(world.terrainHeight?.(X,Z)||0)+h;
      b.box(X,y,Z,horizontal?l:w,t,horizontal?w:l,color,m);
      return {x:X,y,z:Z,w:horizontal?l:w,d:horizontal?w:l};
    };
    world.galleries.push({x,z,horizontal,r,depth});
    for(let n=-depth+2;n<depth;n+=4){
      box(n,0,6.36,4.06,r*2+1.8,.72,'#858887');
      box(n,0,6,4.03,r*2,.13,'#39414a');
      for(const side of [-1,1]){
        box(n,side*r,.44,4.01,.51,.89,'#84878a');
        box(n,side*(r-.27),.68,3.94,.05,.1,'#ffaf56',4);
        if(side===1||pass||n===2-depth||n===depth-2){
          box(n,side*r,3.18,4.06,.45,5.94,'#696f73');
          box(n,side*(r-.25),1.78,3.92,.075,.32,pass?'#ee9048':'#4ea69d');
        }
        if((n+depth-2)%12===0||n===depth-2){
          box(n,side*r,3.14,.82,.8,6.36,'#abb2b3');
          box(n,side*r*.49,5.86,2.9,.24,.12,'#ffe4bc',4);
          box(n,side*(r-.43),1.18,.17,.1,.29,'#f6bf65',4);
        }
      }
    }
    for(const side of [-1,1]){
      world.solids.push({x:x+(horizontal?0:side*r),z:z+(horizontal?side*r:0),
        w:horizontal?length:.75,d:horizontal?.75:length});
    }
    for(let k=-depth+4;k<depth;k+=12){
      const X=x+(horizontal?k:0),Z=z+(horizontal?0:k);
      world.fixtures.push([X,(world.terrainHeight?.(X,Z)||0)+5.7,Z]);
    }
  }
  // Alternating reflective road studs and tufts on rural shoulders.
  for(const seg of world.segments){
    if(seg.len<64)continue;
    for(let k=13;k<seg.len-10;k+=14){
      const x=seg.x+seg.dx*k,z=seg.z+seg.dz*k;
      if(jp&&Math.abs(x)<320&&Math.abs(z)<340)continue;
      const side=(Math.floor(k/14)%2?1:-1),edge=side*(world.roadWidth-1);
      const X=x+seg.dz*edge,Z=z-seg.dx*edge;
      b.box(X,(world.terrainHeight?.(X,Z)||0)+.04,Z,.14,.026,.14,'#e6d4a4',3);
      if(!pass&&!jp)continue;
      const cx=X+side*seg.dz*3.6,cz=Z-side*seg.dx*3.6;
      if(onRoad(cx,cz)||jp&&!Japan.isLand(cx,cz))continue;
      const y=world.terrainHeight?.(cx,cz)||0;
      for(let j=0;j<6;j++){
        const a=j*2.4,dx=.29*Math.cos(a),dz=.29*Math.sin(a);
        b.tri([cx+dx,y,cz+dz],[cx+dx+.11,y,cz+dz+.08],
          [cx+dx*1.55,y+.24+.15*Math.sin(j*7),cz+dz*1.55],j%2?'#92964a':'#698049',9);
      }
    }
  }
}
function buildGate(){
  const b=new MeshBuilder();
  for(const side of [-1,1]){
    const x=side*4.65;
    b.box(x,.06,0,.46,.12,.63,'#282e30');
    b.box(x,.98,0,.13,1.8,.14,'#edb870',4);
    b.box(x,2.10,0,.27,.59,.16,'#ffd887',4);
    for(let i=0;i<3;i++){
      const y=2.55+i*.36;
      b.quad([x,y,0],[x,y+.18,0],[x-side*.32,y+.36,0],[x-side*.32,y+.18,0],'#ffcb7b',4);
    }
  }
  for(let i=-4;i<=4;i++)b.box(i,.021,0,.52,.018,.16,'#e7bf80',4);
  return b;
}
function laneRoute(points){
  const corners=points.filter(([x,z],i)=>!i||Math.hypot(x-points[i-1][0],z-points[i-1][1])>.01);
  if(Math.hypot(corners[0][0]-corners.at(-1)[0],corners[0][1]-corners.at(-1)[1])<.01)corners.pop();
  const offset=Math.min(3.7,world.roadWidth*.42);
  const path=[];
  const add=(x,z)=>{const prev=path.at(-1);path.push({x,z,s:prev?prev.s+Math.hypot(x-prev.x,z-prev.z):0})};
  for(let i=0;i<corners.length;i++){
    const [x,z]=corners[i],a=corners[(i+corners.length-1)%corners.length],b=corners[(i+1)%corners.length];
    const lenA=Math.hypot(a[0]-x,a[1]-z),lenB=Math.hypot(b[0]-x,b[1]-z);
    for(let j=0;j<=10;j++){
      const t=j/10, r=Math.min(12,lenA*.38,lenB*.38), ax=(a[0]-x)*r/lenA,az=(a[1]-z)*r/lenA,bx=(b[0]-x)*r/lenB,bz=(b[1]-z)*r/lenB;
      const dx=-(1-t)*ax+t*bx,dz=-(1-t)*az+t*bz,n=Math.hypot(dx,dz);
      add(x+(1-t)**2*ax+t*t*bx-dz/n*offset,z+(1-t)**2*az+t*t*bz+dx/n*offset);
    }
  }
  add(path[0].x,path[0].z);
  return path;
}
function placeTraffic(v){
  const path=v.route, length=path.at(-1).s;v.s=(v.s+length)%length;
  let a=0,b=path.length-1;
  while(b-a>1){const mid=(a+b)>>1;if(path[mid].s<=v.s)a=mid;else b=mid}
  const p=path[a],q=path[b],t=(v.s-p.s)/(q.s-p.s);
  v.x=p.x+(q.x-p.x)*t;v.z=p.z+(q.z-p.z)*t;v.yaw=Math.atan2(-(q.x-p.x),-(q.z-p.z));
  // Sample the already planned route for turn signals without changing AI.
  let j=b;
  while(j<path.length-1&&path[j].s<v.s+Math.max(7,1.55*(v.motion??v.speed)))j++;
  const turn=Math.sin(Math.atan2(-(path[j].x-v.x),-(path[j].z-v.z))-v.yaw);
  v.indicator=Math.abs(turn)>.17?-Math.sign(turn):0;
  if(world.terrainHeight)v.elevation=world.terrainHeight(v.x,v.z);
}
function makeTraffic(){
  const layouts=world.trafficRoutes.map(laneRoute);
  const cars=layouts.flatMap((route,k)=>Array.from({length:k<2?4:3},(_,j)=>{
    const v={route,s:route.at(-1).s*((j+.21+k*.09)/(k<2?4:3)),speed:8.2+((j+k)%4)*1.17,color:(j+k)%4};
    placeTraffic(v);return v;
  }));
  // Parked coupes occupy the curb lane, leaving through lanes and crossings clear.
  if(world.id==='solana')for(const [i,z] of [-331,-246,-158,-73,18,141,237,348].entries()){
    cars.push({x:i%3===2?-8.8:8.8,z,yaw:i%3===2?Math.PI:0,speed:0,color:(i+1)%4,parked:true});
  }
  if(world.id==='japan')for(let j=-7;j<=7;j++){
    cars.push({x:531+j*3.6,z:338,yaw:0,speed:0,color:(j+8)%4,parked:true});
  }
  return cars;
}
// Bounded following and braking replace the old instantaneous stop switch.
// Re-evaluate hazards at 12 Hz per car and integrate motion at the host step.
function trafficStep(traffic,car,dt){
  for(let i=0;i<traffic.length;i++){
    const v=traffic[i];if(v.parked)continue;
    v.motion??=v.speed;v.think=(v.think??0)-dt;
    if(v.think<=0){
      v.think=1/12+(i%4)*.003;
      let target=v.speed;
      const sn=Math.sin(v.yaw),cs=Math.cos(v.yaw);
      for(let j=-1;j<traffic.length;j++){
        const o=j<0?car:traffic[j];if(o===v)continue;
        const dx=o.x-v.x,dz=o.z-v.z;
        if(dx*dx+dz*dz>40*40)continue;
        const d=-sn*dx-cs*dz,lateral=cs*dx-sn*dz;
        if(d<.8||d>32)continue;
        const velocity=o.motion??o.speed,dir=o.yaw-v.yaw;
        const along=velocity*Math.cos(dir);
        const crossing=Math.abs(lateral-Math.sin(dir)*velocity*Math.min(1.6,d/Math.max(2,v.motion)))<2.6;
        if(Math.abs(lateral)<2.1||(crossing&&(j<i||j<0))){
          const gap=Math.max(0,d-5.8);
          const safe=Math.sqrt(Math.max(0,along)**2+2*5.7*gap);
          target=Math.min(target,safe,gap*.82+Math.max(0,along)*.43);
          if(d<5.8)target=0;
        }
      }
      v.target=target;
    }
    v.braking=v.motion>v.target+.5;
    v.motion+=Math.max(-8.3*dt,Math.min(2.25*dt,v.target-v.motion));
    v.s+=v.motion*dt;placeTraffic(v);
  }
}
function newCar(model='vermilion',options={}){
  return VehicleDynamics.create(model,world.spawn,options);
}

// The footprint is three overlapping discs. Transform each probe into an
// obstacle's local space to get a true surface normal at faces and corners.
function carContact(car,x,z,traffic){
  const sin=Math.sin(car.yaw),cos=Math.cos(car.yaw),radius=.92,b=world.bounds;
  let deepest=null;
  for(const axle of [-1.36,0,1.36]){
    const px=x-axle*sin,pz=z-axle*cos;
    function hit(depth,nx,nz,obstacleVx=0,obstacleVz=0){
      if(depth>0&&(!deepest||depth>deepest.depth))
        deepest={depth,nx,nz,rx:px-x-nx*radius,rz:pz-z-nz*radius,obstacleVx,obstacleVz};
    }
    if(world.waterAt?.(px,pz)){
      if(pz<1240)hit(pz-1140,0,-1);
      else{
        const dx=(1210-px)/515,dz=(1670-pz)/319,length=Math.hypot(dx,dz);
        hit(Math.max(.12,(length-1)*318),dx/length,dz/length);
      }
    }
    hit(b.minX-px,1,0);hit(px-b.maxX,-1,0);hit(b.minZ-pz,0,1);hit(pz-b.maxZ,0,-1);
    function box(cx,cz,hw,hl,c,s,ovx,ovz){
      const dx=px-cx,dz=pz-cz,lx=c*dx-s*dz,lz=s*dx+c*dz;
      const ex=Math.abs(lx)-hw,ez=Math.abs(lz)-hl;
      if(ex>=radius||ez>=radius)return;
      let nx=0,nz=0,depth;
      if(ex>0||ez>0){
        const ax=Math.max(0,ex),az=Math.max(0,ez),len=Math.hypot(ax,az);
        if(len>=radius)return;
        nx=Math.sign(lx)*ax/len;nz=Math.sign(lz)*az/len;depth=radius-len;
      }else if(ex>ez){nx=lx<0?-1:1;depth=radius-ex}
      else{nz=lz<0?-1:1;depth=radius-ez}
      hit(depth,c*nx+s*nz,-s*nx+c*nz,ovx,ovz);
    }
    const nearby=world.obstacles.get(Math.floor(px/24)+','+Math.floor(pz/24))||[];
    for(const o of nearby)box(o.x,o.z,o.w*.5,o.d*.5,1,0,0,0);
    for(const v of traffic){
      if(Math.abs(px-v.x)>3.6||Math.abs(pz-v.z)>3.6)continue;
      const c=Math.cos(v.yaw),s=Math.sin(v.yaw),speed=v.motion||0;
      box(v.x,v.z,.98,2.24,c,s,-s*speed,-c*speed);
    }
  }
  return deepest;
}
function overlaps(car,x,z,traffic){return !!carContact(car,x,z,traffic)}
// A host physics step can contain multiple exact 360 Hz substeps. Fractional
// intervals carry into the next call instead of changing the integration dt.
// The stock preset is frozen and shared. Each driver owns an optional transient
// dyno curve. Install it for one solver tick only, before clutch, TCS and tires.
// Integer energy units remove the rounding drift of a seconds-based float tank.
const Nitro=(()=>{
  const max=12600,gains={supra:.37,apex:.24,vermilion:.38,vortex:.225};
  function tank(p){
    return p.nitro??={units:max,active:false,locked:false,level:0,spent:0,run:0,armed:true,released:0,jump:0};
  }
  // One centre-of-mass impulse along the current ground track. Keep
  // suspension travel, vertical speed, angular momentum and tire slip intact.
  function launch(p){
    const {preset:t,body:b}=p,g=p.tune.gearing,v=Math.hypot(p.vx,p.vz);
    const limit=p.model==='supra'?SupraDrive.cap:
      t.engine.redlineRPM*Math.PI*t.radius/(30*g.finalDrive*g['gear'+t.gearCount]);
    const dv=Math.min(40/3.6,limit-v);
    if(!(dv>0&&v>0))return 0;
    const dx=p.vx*dv/v,dz=p.vz*dv/v;
    b.impulse([0,0,0],[dx*t.mass,0,dz*t.mass]);
    for(const w of p.wheels)w.omega+=(dx*w.fwdX+dz*w.fwdZ)/t.radius;
    p.speed=-(b.R[2]*p.vx+b.R[5]*p.vy+b.R[8]*p.vz);
    return dv*3.6;
  }
  function step(p,input){
    const n=tank(p),held=!!input.nitro;
    // A brake, missed frame or quick button bounce cannot repeat the jump.
    if(input.nitroHeld??held)n.released=0;
    else{
      n.locked=false;
      // Tapping can resume sustained boost but cannot bank another impulse
      // on top of the first, even after a full tank recharge.
      if(!n.armed&&++n.released>=.5/VehicleDynamics.stepSize&&Math.hypot(p.vx,p.vz)<=n.entrySpeed)n.armed=true;
    }
    const eligible=held&&!n.locked&&n.units>0&&input.gas>.05&&!(input.brake>.01||input.hand>.01||input.clutch>.15)
      &&!p.ignitionOff&&p.body.R[4]>.48&&p.power.gear>0&&!p.reverse&&p.speed>1.5&&p.damage.engine<.95&&p.damage.driveline<.96;
    n.active=eligible;
    if(!eligible){
      n.run=0;n.level=0;n.jump=0;
      n.units=Math.min(max,n.units+7);
      return 0;
    }
    n.run++;n.spent++;
    n.units=Math.max(0,n.units-5);
    if(!n.units)n.locked=true;
    let slip=0,grip=0;
    for(const w of p.wheels){
      slip=Math.max(slip,Math.abs(w.slipRatio||0));
      grip+=w.load||0;
    }
    if(n.armed&&grip>0){
      n.armed=false;
      n.entrySpeed=Math.hypot(p.vx,p.vz);
      n.jump=launch(p);
    }
    const stability=1/(1+12*Math.max(0,slip-.095)+1.1*Math.abs(p.yawRate)+.65*Math.abs(p.steer));
    const ramp=Math.min(1,n.run/115)*Math.min(1,(n.units+5)/225);
    n.level=ramp*ramp*(3-2*ramp)*stability*Math.min(1,grip/(p.preset.mass*7));
    return n.level*gains[p.model];
  }
  const tuned=new WeakMap();
  function tick(p,input,traffic,weather,leaders){
    const gain=step(p,input);
    if(!gain)return VehicleDynamics.tick(p,input,traffic,weather,leaders);
    const base=p.preset;
    let temp=tuned.get(p);
    if(!temp){
      temp={...base,engine:{...base.engine,curve:base.engine.curve.map(row=>row.slice())}};
      tuned.set(p,temp);
    }
    for(let i=0;i<temp.engine.curve.length;i++)
      temp.engine.curve[i][1]=base.engine.curve[i][1]*(1+gain);
    p.preset=temp;
    try{VehicleDynamics.tick(p,input,traffic,weather,leaders)}finally{p.preset=base}
  }
  return {max,step,tank,tick};
})();
// Arcade drive assist acts through the Supra's centre of mass. The tire,
// clutch, shift schedule and collision solver still run on every fixed tick.
const SupraDrive={
  cap:300/3.6,
  apply(p,input,before){
    const dt=VehicleDynamics.stepSize,R=p.body.R,e=p.power,s=p.speed;
    if(input.gas>0&&!p.reverse&&e.gear>0&&!p.ignitionOff&&!(input.brake>0||input.hand>0||input.clutch>.12)
        &&R[4]>.86&&s>-.3&&s>=before-.12&&p.damage.engine<.96){
      let support=0;
      for(const w of p.wheels){
        const grip=w.surface==='Dry Asphalt'?1:w.surface==='Wet Asphalt'?.63:w.surface==='Gravel'?.32:.12;
        support+=Math.min(1,w.load/(p.preset.mass*1.2))*grip;
      }
      const gearing=p.tune.gearing;
      const revs=s*gearing.finalDrive*gearing['gear'+e.gear]*30/(Math.PI*p.preset.radius);
      const headroom=Math.min(1,Math.max(0,(p.preset.engine.redlineRPM-revs)/350));
      const transfer=(1-.8*p.damage.engine)*(1-p.damage.driveline)*(1-p.damage.transmission*.5);
      const throttle=Math.min(1,input.gas)*Math.min(1,support*.25)*transfer*headroom;
      const load=1/(1+Math.abs(p.steer)*1.3+Math.abs(p.yawRate)*1.8);
      const demand=(15.146-1.6*(s/this.cap)**2)*throttle*load*(1+.21*p.nitro.level)
        *(e.shiftLeft>0?.68:1)*(.76+.24*Math.min(1,Math.max(0,s)/6));
      const dv=Math.max(0,Math.min(20*dt*throttle*load,demand*dt-(s-before)));
      if(dv>0){
        const impulse=-dv*p.preset.mass;
        p.body.impulse([0,0,0],[R[2]*impulse,0,R[8]*impulse]);
      }
    }
    // Regenerative retarder for the extra arcade thrust. Disengage near
    // walking pace and on loose/wet ground so the stock ABS can finish.
    if(input.brake>0&&!p.reverse&&s>2&&R[4]>.9&&p.wheels.every(w=>w.load>100&&w.surface==='Dry Asphalt')){
      const drag=dt*p.preset.mass*4.2*Math.min(1,(s-2)/4)*Math.min(1,input.brake);
      p.body.impulse([0,0,0],[R[2]*drag,0,R[8]*drag]);
    }
    const ground=Math.hypot(p.vx,p.vz);
    if(ground>this.cap){const k=this.cap/ground;p.vx*=k;p.vz*=k}
    p.speed=-(R[2]*p.vx+R[5]*p.vy+R[8]*p.vz);
    p.longAccel+=(p.speed-s)*(1-Math.exp(-14*dt))/dt;
  }
};
const Recovery={
  tipped:p=>p.body.R[4]<.48,
  inPlace(p,traffic=[]){
    const R=p.body.R;
    // Euler yaw reverses on a barrel roll. Project the longitudinal axis instead.
    const yaw=this.tipped(p)&&Math.hypot(R[2],R[8])>.25?Math.atan2(R[2],R[8]):p.yaw;
    let x=p.x,z=p.z;
    for(let i=0;i<20;i++){
      const c=carContact({yaw},x,z,traffic);
      if(!c){
        VehicleDynamics.resetPose(p,{x,z,yaw});
        // Fit a supporting plane to the four contact points, including curbs.
        const floor=w=>{
          const a=p.body.point(w.x,-p.preset.cgHeight,w.z);
          return p.body.surfaceLocation(a[0],a[2]).height;
        };
        const [fl,fr,rl,rr]=p.wheels.map(floor);
        const tilt=x=>Math.atan(Math.max(-.27,Math.min(.27,x)));
        p.pitch=tilt((fl+fr-rl-rr)/(2*p.preset.wheelbase));
        p.roll=tilt((fr+rr-fl-rl)/(p.preset.trackF+p.preset.trackR));
        if(p.pitch||p.roll){
          const a=Math.sin(yaw/2),b=Math.cos(yaw/2),u=Math.sin(p.pitch/2),v=Math.cos(p.pitch/2);
          const r=Math.sin(p.roll/2),t=Math.cos(p.roll/2);
          p.body.q.splice(0,4,b*t*u+a*r*v,a*t*v+b*r*u,b*r*v-a*t*u,b*t*v-a*r*u);
          p.body.impulse([0,0,0],[0,0,0]);
        }
        const pad=Math.max(...p.wheels.map(w=>floor(w)-p.body.point(w.x,-p.preset.cgHeight,w.z)[1]));
        p.y+=pad;p.heave=p.y-p.preset.cgHeight;
        p.stepDebt=0;
        if(p.nitro){p.nitro.level=0;p.nitro.active=false;p.nitro.jump=0;p.nitro.run=0}
        return true;
      }
      x+=c.nx*(c.depth+.001);z+=c.nz*(c.depth+.001);
      if(!(Math.hypot(x-p.x,z-p.z)<2.5))break;
    }
    return false;
  }
};
function drive(car,input,traffic,dt,weather='summer',leaders=traffic){
  car.stepDebt=(car.stepDebt||0)+dt;
  while(car.stepDebt+1e-12>=VehicleDynamics.stepSize){
    const before=car.speed;
    Nitro.tick(car,input,traffic,weather,leaders);
    if(car.model==='supra')SupraDrive.apply(car,input,before);
    car.stepDebt=Math.max(0,car.stepDebt-VehicleDynamics.stepSize);
  }
}
function resetOnRoad(car,traffic){
  const candidates=[];
  for(const s of world.segments){
    const projection=along(s,car.x,car.z),lane=Math.min(3.8,world.roadWidth*.42);
    for(const dir of [-1,1])for(const offset of [0,-10,10]){
      const t=Math.max(0,Math.min(s.len,projection+offset));
      candidates.push({x:s.x+t*s.dx-dir*s.dz*lane,z:s.z+t*s.dz+dir*s.dx*lane,yaw:Math.atan2(-dir*s.dx,-dir*s.dz)});
    }
  }
  // At a junction or on the center stripe, prefer the lane aligned with
  // the current heading instead of whichever segment was generated first.
  const distance=p=>(p.x-car.x)**2+(p.z-car.z)**2+8*(1-Math.cos(p.yaw-car.yaw));
  candidates.sort((a,b)=>distance(a)-distance(b));
  const p=candidates.find(v=>!overlaps(v,v.x,v.z,traffic));
  if(p)VehicleDynamics.resetPose(car,p);
  return !!p;
}
