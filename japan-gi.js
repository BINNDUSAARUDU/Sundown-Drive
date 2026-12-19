// Dynamic diffuse irradiance volume. Each probe integrates sky misses and the
// outgoing radiance at the first opaque surface. A second visibility ray from
// that surface masks its direct sunlight, giving a single diffuse bounce.
// XZ grid traversal and simplified opaque interior geometry keep the ray cost
// independent of the visible triangles. Glass transmits rays to the rooms.
const JapanGI = (() => {
  const dims = [9, 4, 9], pitch = [12, 6, 12], count = dims[0]*dims[1]*dims[2];
  const cellSize = 32, terrainStep = 4, reach = 64, epsilon = .045;
  const clamp = (v,a,b) => Math.min(b,Math.max(a,v));
  const key = (x,z) => x*1048576+z;
  const index = (x,y,z) => x+dims[0]*(y+dims[1]*z);
  const indoor = new Set(['tower','shop','house','lodge','warehouse','inn']);
  const plaster = [.62,.58,.51], timber = [.48,.32,.20], slab = [.42,.42,.39];
  const roof = [.25,.28,.29], field = [.29,.35,.20], concrete = [.43,.43,.41];
  const litFixture = [.91,.75,.48], rayCount = 14;
  // Equal solid angle quadrature pairs opposing latitude bands. A fixed rotation
  // per world-space probe decorrelates adjacent rays without temporal sparkle.
  const directions = Array.from({length:rayCount}, (_,i) => {
    const y = 1-2*(i+.5)/rayCount, r = Math.sqrt(1-y*y), a = i*2.399963229728653;
    return [r*Math.cos(a),y,r*Math.sin(a)];
  });
  function makeGeometry(world) {
    const terrain = world.terrainHeight || (() => 0);
    const buckets = new Map(), heights = new Map();
    for (const b of world.japanAssets || []) {
      if (!indoor.has(b.kind) || !(b.w>0 && b.h>0 && b.d>0)) continue;
      const turn = (b.facing ?? Math.floor(((Math.imul(b.seed>>>0,1664525)+1013904223)>>>0)*4/4294967296))&3;
      const w = turn%2?b.d:b.w, d = turn%2?b.w:b.d;
      const pitched = ['inn','lodge','house','warehouse'].includes(b.kind);
      const eave = b.h-(pitched?Math.min(b.h*.27,w*(b.kind==='lodge'?.36:b.kind==='warehouse'?.13:.21)):0);
      const plinth = Math.min(.24,b.h*.035);
      const floors = clamp(Math.round((eave-plinth)/(b.kind==='warehouse'?10:b.kind==='tower'?3.65:3.1)),1,24);
      const item = {x:b.x,y:b.y??0,z:b.z,w:w/2,d:d/2,eave,plinth,rise:(eave-plinth)/floors,
        cs:[1,0,-1,0][turn], sn:[0,1,0,-1][turn], kind:b.kind, seen:0};
      for (let z=Math.floor((b.z-b.d/2)/cellSize);z<=Math.floor((b.z+b.d/2)/cellSize);z++)
        for (let x=Math.floor((b.x-b.w/2)/cellSize);x<=Math.floor((b.x+b.w/2)/cellSize);x++) {
          const k=key(x,z); if(!buckets.has(k)) buckets.set(k,[]);
          buckets.get(k).push(item);
        }
    }
    // Sample the height field on a coarse lattice. Cache only the player's
    // current working set; entries can always be reconstructed from the map.
    function nodeHeight(x,z) {
      const k=key(x,z);
      let h=heights.get(k);
      if(h===undefined) {
        h=terrain(x*terrainStep,z*terrainStep);
        if(heights.size>=18000) heights.delete(heights.keys().next().value);
        heights.set(k,h);
      }
      return h;
    }
    function height(x,z) {
      const u=x/terrainStep, v=z/terrainStep, i=Math.floor(u), j=Math.floor(v), a=u-i,b=v-j;
      const low=nodeHeight(i,j)*(1-a)+nodeHeight(i+1,j)*a;
      return low*(1-b)+(nodeHeight(i,j+1)*(1-a)+nodeHeight(i+1,j+1)*a)*b;
    }
    let stamp=0;
    // Planar intersections are double sided. Orient the returned normal toward
    // the incident ray so both ceiling and floor samples receive correct light.
    function intersectLot(l,ox,oy,oz,dx,dy,dz,hit) {
      const tx=ox-l.x,tz=oz-l.z;
      const x=tx*l.cs+tz*l.sn,z=-tx*l.sn+tz*l.cs,y=oy-l.y;
      const vx=dx*l.cs+dz*l.sn,vz=-dx*l.sn+dz*l.cs;
      const invX=1/(vx||1e-10), invY=1/(dy||1e-10), invZ=1/(vz||1e-10);
      const ax=(-l.w-x)*invX,bx=(l.w-x)*invX, az=(-l.d-z)*invZ,bz=(l.d-z)*invZ;
      const ay=(l.plinth-y)*invY, by=(l.eave-y)*invY;
      const entry=Math.max(epsilon,Math.min(ax,bx),Math.min(ay,by),Math.min(az,bz));
      const exit=Math.min(hit.t,Math.max(ax,bx),Math.max(ay,by),Math.max(az,bz));
      if(entry>exit) return;
      const accept=(t,nx,ny,nz,albedo,emission=0) => {
        if(t<entry-1e-5||t>exit+1e-5||t>=hit.t) return;
        hit.t=t;hit.nx=nx*l.cs-nz*l.sn;hit.ny=ny;hit.nz=nx*l.sn+nz*l.cs;
        hit.color=albedo;hit.emission=emission;
      };
      if(Math.abs(dy)>1e-7) {
        // Find the first opaque horizontal slab analytically, including the
        // roof. No traversal through a variable number of storeys is needed.
        const level=(y+entry*dy-l.plinth)/l.rise;
        const k=dy>0?Math.ceil(level-1e-6):Math.floor(level+1e-6);
        const f=l.plinth+k*l.rise, t=(f-y)*invY;
        const hx=x+t*vx,hz=z+t*vz;
        const fixture=dy>0&&hx>l.w*.32&&hx<l.w*.69&&hz>l.d*.18&&hz<l.d*.34;
        accept(t,0,-Math.sign(dy),0,fixture?litFixture:f>=l.eave-.01?roof:slab,fixture?1:0);
      }
      function facade(t,sideX,edge) {
        if(t<entry-1e-5||t>exit+1e-5||t>=hit.t) return;
        const h=y+t*dy-l.plinth, along=sideX?z+t*vz:x+t*vx;
        const half=sideX?l.d:l.w, u=(along/half+1)*.5;
        const band=h%l.rise < Math.min(l.kind==='tower'?.55:.46,l.rise*.16);
        const panel=l.kind==='tower'&&sideX?false:edge>0?u<.22:u>.84;
        if(band||panel||Math.abs(along)>half-.22)
          accept(t,sideX?-Math.sign(vx):0,0,sideX?0:-Math.sign(vz),band?concrete:plaster);
      }
      facade(ax,true,-1);facade(bx,true,1);facade(az,false,-1);facade(bz,false,1);
      // Longitudinal and transverse partitions are opaque. Their open ends allow
      // genuine sight paths through glazing, including entry from inside a room.
      const a=(l.w*.14-x)*invX, splitZ=z+a*vz;
      if(splitZ>=-l.d*.91&&splitZ<=l.d*.51) accept(a,-Math.sign(vx),0,0,plaster);
      const b=(-l.d*.14-z)*invZ, splitX=x+b*vx;
      if(splitX>=-l.w*.97&&splitX<=-l.w*.28) accept(b,0,0,-Math.sign(vz),timber);
    }
    function trace(ox,oy,oz,dx,dy,dz,maxDist,hit,shadow=false) {
      hit.t=maxDist;hit.color=null;hit.emission=0;
      let cx=Math.floor(ox/cellSize), cz=Math.floor(oz/cellSize);
      const sx=Math.sign(dx),sz=Math.sign(dz), dtX=cellSize/(Math.abs(dx)||1e-10),dtZ=cellSize/(Math.abs(dz)||1e-10);
      let nextX=sx?((cx+(sx>0?1:0))*cellSize-ox)/dx:Infinity;
      let nextZ=sz?((cz+(sz>0?1:0))*cellSize-oz)/dz:Infinity;
      const serial=++stamp;
      for(let d=0;d<hit.t;) {
        const bucket=buckets.get(key(cx,cz));
        if(bucket)for(const lot of bucket)if(lot.seen!==serial) {
          lot.seen=serial;intersectLot(lot,ox,oy,oz,dx,dy,dz,hit);
          if(shadow&&hit.color) return true;
        }
        if(nextX<nextZ){d=nextX;nextX+=dtX;cx+=sx;}
        else {d=nextZ;nextZ+=dtZ;cz+=sz;}
      }
      // Bracket the first zero of ray.y-height(x,z), then refine on the
      // interpolated terrain. Rays also see a hillside beyond the nearest lot.
      let previous=0;
      for(let t=Math.min(.25,hit.t);;) {
        if(oy+dy*t<=height(ox+dx*t,oz+dz*t)) {
          if(shadow) return true;
          let lo=previous,hi=t;
          for(let j=0;j<5;j++) {const m=(lo+hi)*.5;
            if(oy+dy*m>height(ox+dx*m,oz+dz*m))lo=m;else hi=m;}
          const x=ox+dx*hi,z=oz+dz*hi;
          const nx=(height(x-1,z)-height(x+1,z))*.5,nz=(height(x,z-1)-height(x,z+1))*.5;
          const inv=1/Math.hypot(nx,1,nz);
          Object.assign(hit,{t:hi,nx:nx*inv,ny:inv,nz:nz*inv,color:field,emission:0});
          break;
        }
        if(t>=hit.t)break;
        previous=t;t=Math.min(hit.t,t+terrainStep);
      }
      return !!hit.color;
    }
    return {trace,height};
  }
  function create(world) {
    const geometry=makeGeometry(world), data=new Float32Array(count*4), scratch=new Float32Array(count*4);
    const pending=new Uint8Array(count), nextPending=new Uint8Array(count);
    const origin=[NaN,NaN,NaN], hit={}, blocker={};
    const order=Array.from({length:count},(_,i)=>i);
    const offsets=order.map(i=>[i%dims[0],Math.floor(i/dims[0])%dims[1],Math.floor(i/(dims[0]*dims[1]))]);
    const priority=([x,y,z])=>(x-4)**2+((y-1)*.62)**2+(z-4)**2;
    order.sort((a,b)=>priority(offsets[a])-priority(offsets[b]));
    let next=0,activeKey='',revision=0;
    function relocate(ox,oy,oz) {
      const dx=Math.round((ox-origin[0])/pitch[0]), dy=Math.round((oy-origin[1])/pitch[1]), dz=Math.round((oz-origin[2])/pitch[2]);
      for(let i=0;i<count;i++) {
        const [x,y,z]=offsets[i], a=x+dx,b=y+dy,c=z+dz, dst=i*4;
        if(a>=0&&a<dims[0]&&b>=0&&b<dims[1]&&c>=0&&c<dims[2]) {
          const src=index(a,b,c)*4;
          for(let k=0;k<4;k++) scratch[dst+k]=data[src+k];
          nextPending[i]=pending[src/4];
        } else {
          scratch.fill(0,dst,dst+4);nextPending[i]=1;
        }
      }
      origin[0]=ox;origin[1]=oy;origin[2]=oz;data.set(scratch);pending.set(nextPending);next=0;
    }
    function update(x,y,z,cycle,climate={}) {
      const ox=(Math.round(x/pitch[0])-4)*pitch[0], oy=(Math.floor(y/pitch[1])-1)*pitch[1]+.75, oz=(Math.round(z/pitch[2])-4)*pitch[2];
      let changed=false;
      if(ox!==origin[0]||oy!==origin[1]||oz!==origin[2]) {relocate(ox,oy,oz);changed=true;}
      const rain=clamp(climate?.rain||0,0,1),snow=clamp(climate?.snow||0,0,1);
      const day=cycle.day,warm=cycle.warm,sun=cycle.sun;
      const lightingKey=[Math.floor((cycle.hour??12)*4),Math.round(day*8),Math.round(rain*5),Math.round(snow*5)].join('/');
      if(lightingKey!==activeKey) {activeKey=lightingKey;pending.fill(1);next=0;}
      const sky=[.013+.145*day,.023+.174*day,.043+.213*day].map((c,k)=>c*(1-rain*.29)+warm*[.034,.003,-.022][k]);
      const solar=day*Math.max(0,sun[1])**.25*(1-.88*rain);
      const sunRGB=[1,.94-.33*warm,.87-.48*warm];
      let budget=4;
      // Missing samples take precedence over weather refreshes, even if lighting
      // changes again before every remote probe has been updated.
      for(let pass=0;pass<2&&budget>0;pass++) {
        for(let visited=0;visited<count&&budget>0;visited++) {
          const i=order[next];next=(next+1)%count;
          if(!pending[i]||(pass===0&&data[i*4+3]!==0))continue;
          const [ix,iy,iz]=offsets[i],px=ox+ix*pitch[0],pz=oz+iz*pitch[2];
          const py=Math.max(oy+iy*pitch[1],geometry.height(px,pz)+.30);
          const angle=((Math.imul(Math.round(px),1640531527)^Math.imul(Math.round(pz),2654435761)^Math.imul(Math.round(py),1597334677))>>>0)*Math.PI*2/4294967296;
          const cs=Math.cos(angle),sn=Math.sin(angle),r=[0,0,0];
          for(const dir of directions) {
            const dx=dir[0]*cs-dir[2]*sn, dz=dir[0]*sn+dir[2]*cs,dy=dir[1];
            if(!geometry.trace(px,py,pz,dx,dy,dz,reach,hit)) {
              // Below-horizon misses return weak distant ground radiance.
              const openness=dy>0?.65+.35*dy:.16;
              for(let k=0;k<3;k++)r[k]+=sky[k]*openness;
              continue;
            }
            const lambert=Math.max(0,hit.nx*sun[0]+hit.ny*sun[1]+hit.nz*sun[2]);
            let sunlight=0;
            if(lambert>.001&&solar>.001) {
              const bias=.11;
              if(!geometry.trace(px+dx*hit.t+hit.nx*bias,py+dy*hit.t+hit.ny*bias,pz+dz*hit.t+hit.nz*bias,
                sun[0],sun[1],sun[2],reach,blocker,true))sunlight=lambert*solar*.52;
            }
            const skyFactor=.16+.42*Math.max(0,hit.ny);
            for(let k=0;k<3;k++) {
              const reflectance=hit.color===field?hit.color[k]+snow*(.76-hit.color[k]):hit.color[k];
              r[k]+=reflectance*(sky[k]*skyFactor+sunlight*sunRGB[k])+hit.emission*[.43,.30,.16][k]*(1-.55*day);
            }
          }
          for(let k=0;k<3;k++) data[i*4+k]=r[k]/rayCount;
          data[i*4+3]=1;pending[i]=0;changed=true;budget--;
        }
      }
      if(changed)revision++;return changed;
    }
    // Same texel-centred trilinear interpolation as the GPU. Samples lacking
    // a ray result, or beyond the one-cell boundary fade, contribute zero.
    function sample(x,y,z,out=[0,0,0]) {
      out[0]=out[1]=out[2]=0;if(!Number.isFinite(origin[0]))return out;
      const qx=(x-origin[0])/pitch[0],qy=(y-origin[1])/pitch[1],qz=(z-origin[2])/pitch[2];
      const edge=Math.min(1,1+qx,1+qy,1+qz,dims[0]-qx,dims[1]-qy,dims[2]-qz);
      if(edge<=0)return out;
      const u=clamp(qx,0,dims[0]-1),v=clamp(qy,0,dims[1]-1),w=clamp(qz,0,dims[2]-1);
      const ix=Math.floor(u),iy=Math.floor(v),iz=Math.floor(w);
      const fx=u-ix,fy=v-iy,fz=w-iz;
      for(let k=0;k<8;k++){
        const a=k&1,b=(k>>1)&1,c=k>>2;
        const j=index(Math.min(ix+a,dims[0]-1),Math.min(iy+b,dims[1]-1),Math.min(iz+c,dims[2]-1))*4;
        const weight=edge*(a?fx:1-fx)*(b?fy:1-fy)*(c?fz:1-fz)*data[j+3];
        for(let channel=0;channel<3;channel++)out[channel]+=weight*data[j+channel];
      }
      return out;
    }
    return {update,sample,data,origin,spacing:pitch.slice(),dimensions:dims.slice(),get revision(){return revision;}};
  }
  return {create};
})();
