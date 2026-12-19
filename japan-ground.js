// A resident terrain and road index lets physics keep running independently
// of which detail pages have finished streaming into GPU memory.
const JapanGround=(()=>{
  const step=20, stride=241;
  const colors={tokyo:'#827d75',ohtani:'#738550',shimanoyama:'#435e43',nangan:'#94a366',
    ito:'#7d9161',minamino:'#929f4e',legends:'#56885f',takashiro:'#778553',
    hokubu:'#536d52',sotoyama:'#e7eff0'};
  function generate(scene,b) {
    let seed=7245;
    function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
    const assets=scene.japanAssets=[], heights=new Float32Array(stride*stride);
    const index=(i,j)=>(i+120)+(j+120)*stride;
    const distances=new Float32Array(stride*stride).fill(225);
    for(const s of scene.segments){
      const ex=s.x+s.dx*s.len,ez=s.z+s.dz*s.len;
      for(let j=Math.floor((Math.min(s.z,ez)-224)/step);j<=(Math.max(s.z,ez)+224)/step;j++){
        for(let i=Math.floor((Math.min(s.x,ex)-224)/step);i<=(Math.max(s.x,ex)+224)/step;i++){
          const x=i*step,z=j*step,t=along(s,x,z);
          const d=Math.hypot(x-s.x-s.dx*t,z-s.z-s.dz*t);
          const k=index(i,j);if(d<distances[k])distances[k]=d;
        }
      }
    }
    // Plateau, graded mountain approach, alpine ridge. Road cuts blend with
    // off-road relief over 145 m. All surfaces sample the same triangulation.
    const plateau=z=>82*Japan.smooth((-z-480)/1190);
    for(let j=-120;j<=120;j++)for(let i=-120;i<=120;i++){
      const x=i*step,z=j*step,k=index(i,j),d=distances[k];
      const height=plateau(z);
      const ridge=.60+.17*Math.sin(x*.019+z*.013)+.13*Math.cos(z*.032-x*.008)+.10*Math.sin(x*.041+z*.033);
      const ruggedness=Japan.smooth((-z+290)/1270)+.32*Japan.smooth((-x-650)/780);
      const edge=Japan.smooth((Math.max(Math.abs(x),-z)-1820)/510);
      const relief=(10+100*ruggedness+250*edge)*ridge*Japan.smooth((d-42)/145);
      heights[k]=Japan.isLand(x,z)?height+relief:-5;
    }
    function terrain(x,z) {
      if(z>1110&&Math.abs(x-1200)<14)return 0;
      const u=Math.max(-119,Math.min(119,x/step)),v=Math.max(-119,Math.min(119,z/step));
      const i=Math.floor(u),j=Math.floor(v),k=index(i,j),a=u-i,c=v-j;
      return a<c?heights[k]*(1-c)+heights[k+stride]*(c-a)+heights[k+stride+1]*a:
        heights[k]*(1-a)+heights[k+1]*(a-c)+heights[k+stride+1]*c;
    }
    scene.terrainHeight=terrain;
    const node=(i,j)=>[i*step,heights[index(i,j)]-.032,j*step];
    for(let j=-120;j<120;j++)for(let i=-120;i<120;i++){
      const x=i*step,z=j*step,r=Japan.regionAt(x,z);
      if(z>=1110)b.quad([x,-1,z],[x,-1,z+step],[x+step,-1,z+step],[x+step,-1,z],'#205b68',7);
      if(heights[index(i,j)]<0&&heights[index(i+1,j)]<0&&heights[index(i,j+1)]<0&&heights[index(i+1,j+1)]<0)continue;
      const snowy=z< -1360, rocky=heights[index(i,j)]>plateau(z)+32;
      const c=snowy?rocky?'#b4c0c9':'#d6e3e8':rocky?'#63665c':colors[r.id];
      b.quad(node(i,j),node(i,j+1),node(i+1,j+1),node(i+1,j),c,10);
    }
    const surface=VehicleTrack.surfaceFor(scene);
    // A small utility projects pavement and paint conformally onto the grade.
    function strip(a,d,l,r,y,color,material=0){
      const point=([x,z,nx,nz],offset)=>[x+offset*nx,terrain(x+offset*nx,z+offset*nz)+y,z+offset*nz];
      b.quad(point(a,l),point(d,l),point(d,r),point(a,r),color,material);
    }
    const push=(x,z,kind,extra={})=>{
      const region=Japan.regionAt(x,z).id;
      const obj={kind,x,z,y:terrain(x,z),region,seed:Math.floor(random()*4294967295),...extra};
      assets.push(obj);return obj;
    };
    const solid=(x,z,w,d)=>scene.solids.push({x,z,w,d});
    function building(x,z,w,d,h,kind,facing) {
      if(!Japan.isLand(x,z)||surface(x,z).distance<9.8+Math.hypot(w,d)*.5)return;
      if(scene.solids.some(o=>Math.abs(o.x-x)<(w+o.w)*.5+1.6&&Math.abs(o.z-z)<(d+o.d)*.5+1.6))return;
      const y=Math.max(terrain(x,z+d*.5),terrain(x,z-d*.5),terrain(x+w*.5,z),terrain(x-w*.5,z));
      if(y-terrain(x,z)>1.7)return;
      push(x,z,kind,{w,d,h,y,facing});solid(x,z,w,d);
    }
    for(const road of scene.roads){
      let distance=0;
      const normal=(i)=>{
        const a=road[i===0?0:i-1],d=road[Math.min(road.length-1,i+1)];
        const dx=d[0]-a[0],dz=d[1]-a[1],length=Math.hypot(dx,dz)||1;
        return [-dz/length,dx/length];
      };
      for(let i=1;i<road.length;i++){
        const [x,z]=road[i-1],dx=road[i][0]-x,dz=road[i][1]-z,L=Math.hypot(dx,dz);
        if(L<.001)continue;
        const n=normal(i-1),m=normal(i),count=Math.ceil(L/6);
        const sample=t=>[x+t*dx,z+t*dz,n[0]+(m[0]-n[0])*t,n[1]+(m[1]-n[1])*t];
        let last=sample(0);
        for(let j=1;j<=count;j++){
          const p=sample(j/count),mid=sample((j-.5)/count);
          strip(last,p,-8.65,8.65,.008,'#494c51',6);
          const junction=[-1,1].some(s=>surface(mid[0]+mid[2]*s*10,mid[1]+mid[3]*s*10).distance<6.8);
          if(!junction){
            for(const sign of [-1,1])strip(last,p,sign*8-.09,sign*8+.09,.028,'#e1e2d7');
            strip(last,p,-.105,.105,.027,'#e6ac50');
            if(Math.floor(distance/5)%2===0)for(const sign of [-1,1])strip(last,p,sign*4-.09,sign*4+.09,.026,'#e0ded1');
          }
          const advance=L/count;
          if(Math.floor((distance+advance)/27)!==Math.floor(distance/27)){
            for(const sign of [-1,1]){
              const px=mid[0]+mid[2]*sign*10.4,pz=mid[1]+mid[3]*sign*10.4;
              if(!Japan.isLand(px,pz)||surface(px,pz).distance<9.7)continue;
              const id=Japan.regionAt(px,pz).id;
              const type=id==='tokyo'||id==='ito'?'streetlamp':id==='sotoyama'?'snowbank':id==='shimanoyama'?'bamboo':
                id==='ohtani'||id==='minamino'||id==='takashiro'?'cherry':'cedar';
              push(px,pz,type,{yaw:Math.atan2(-dx,-dz)+(sign>0?Math.PI:0)});
              if(type!=='snowbank')solid(px,pz,.43,.43);
            }
          }
          distance+=advance;last=p;
        }
      }
    }
    // The Shibuya scramble has orthogonal and diagonal crossings.
    for(const angle of [0,Math.PI/2]){
      const c=Math.cos(angle),s=Math.sin(angle);
      for(const side of [-1,1])for(let stripe=-7;stripe<=7;stripe+=1.1){
        const x=side*11.4*c-stripe*s,z=side*11.4*s+stripe*c;
        strip([x-1.6*c,z-1.6*s,-s,c],[x+1.6*c,z+1.6*s,-s,c],-.31,.31,.047,'#e5e3da');
      }
    }
    for(const sign of [-1,1])for(let v=-8;v<=8;v+=1.03){
      strip([v,v*sign,-.707,.707*sign],[v+.48,(v+.48)*sign,-.707,.707*sign],-1.4,1.4,.052,'#cfcec9');
    }
    // Four suspended traffic signals and tactile paving flank Shibuya.
    for(const s of [-1,1])for(const t of [-1,1]){
      const x=s*10.3,z=t*10.3;
      b.box(x,3.3,z,.20,6.6,.20,'#4c585e',3);
      b.box(s*7.2,6.1,z,6.35,.14,.14,'#68747a',3);
      b.box(s*4.4,5.72,z,2.08,.73,.42,'#29333a');
      for(let i=-1;i<=1;i++)b.beam([s*4.4+i*.62,5.72,z-.25],[s*4.4+i*.62,5.72,z+.25],.21,.21,
        i===-1?'#5bf8bc':'#413734',i===-1?4:0,10);
      solid(x,z,.22,.22);
    }
    for(const x of [-1,1])for(const z of [-1,1]){
      b.box(12.2*x,.04,47*z,6.4,.12,70,'#a19c92',10);
      b.box(11.1*x,.11,47*z,.43,.04,70,'#b99953');
      for(let j=16;j<80;j+=4)b.box(9.06*x,.075,j*z,.19,.19,3.92,'#c6bdae',10);
      for(let j=18;j<79;j+=12){
        const px=10*x,pz=z*j;
        b.box(px,.30,pz,.8,.55,2.1,'#786f65',10);
        b.box(px,.74,pz,.77,.42,1.91,'#4f6844',9);
        solid(px,pz,.8,2.1);
      }
    }
    // Bay parking and the elevated approach to Legends Island.
    b.box(531,-.15,310,146,.30,88,'#505457',6);
    for(let j=-17;j<=17;j++)for(const s of [-1,1])b.box(531+j*3.6,.022,310+s*28,.10,.02,6,'#e8e9d9');
    for(const side of [-1,1]){
      const x=1200+side*9.2;
      b.box(x,.51,1265,.5,1.12,276,'#8b949a',10);solid(x,1265,.52,276);
      for(const z of [1170,1360])b.box(x,18,z,2.3,40,3,'#d5553c');
      for(let j=0;j<38;j++){
        const z=1170+j*5, arch=a=>10+27*((a-1265)/95)**2;
        b.beam([x,arch(z),z],[x,arch(z+5),z+5],.14,.14,'#c44836',0,5);
        b.box(x,arch(z)/2,z,.10,arch(z),.10,'#c2c3b8');
      }
    }
    for(const z of [1170,1360])b.box(1200,32,z,18,2.6,2.6,'#ce533e');
    // A continuous shoreline keeps submerged terrain outside the playable area.
    scene.waterAt=(x,z)=>!Japan.isLand(x,z)&&Math.abs(x-1200)>9.5;
    for(const [x,z,kind] of [[-36,-41,'tower'],[0,-227,'gantry'],[-275,49,'gantry'],[488,238,'port'],
      [560,226,'port'],[1152,924,'port'],[1250,912,'port'],[1070,1835,'lighthouse'],
      [-681,-1070,'shrinegate'],[-730,-1110,'torii'],[880,-898,'shrinegate'],[-718,-166,'torii'],
      [1490,1624,'torii'],[1050,930,'lighthouse']]){
      push(x,z,kind);if(kind!=='gantry')solid(x,z,kind==='port'?19:9,kind==='port'?14:8);
    }
    for(let j=0;j<8;j++)push(-1480+j*112,1090,'turbine');
    // A dense retail core, then increasingly small villages around regional roads.
    for(let x=-254;x<=280;x+=30)for(let z=-294;z<=228;z+=30){
      const tall=random()>.36;
      const xx=x+random()*2,zz=z+random()*2;
      if(Math.abs(xx+36)<22&&Math.abs(zz+41)<22)continue;
      building(xx,zz,16+random()*6,15+random()*7,tall?21+random()*60:6+random()*10,tall?'tower':'shop',Math.round(random()*4)%4);
    }
    for(const x of [-1,1])for(const z of [-1,1])building(21*x,22*z,15,16,27+random()*22,'tower',x>0?1:3);
    for(const r of Japan.regions){
      if(r.id==='tokyo')continue;
      const kind={sotoyama:'lodge',ito:'warehouse',takashiro:'inn',hokubu:'inn'}[r.id]||'house';
      for(let i=0;i<130;i++){
        const x=r.x+(random()-.5)*460,z=r.z+(random()-.5)*345;
        const d=surface(x,z).distance;
        if(d>110&&random()>.22||scene.waterAt(x,z))continue;
        building(x,z,9+random()*8,8+random()*6,5.5+random()*5,i%5===0?'shop':kind,i%4);
      }
    }
    // Perimeter shops close gaps in the urban skyline along the radial routes.
    for(let i=-330;i<=330;i+=30){
      for(const side of [-1,1]){
        building(331*side,i,18,19,11+random()*24,i%60?'tower':'shop',side===1?1:3);
        building(i,-358,17,17,14+random()*28,'tower',0);
      }
    }
    // LED panels face approaching traffic along the main Shibuya boulevard.
    for(const lot of assets){
      if(!lot.w||lot.region!=='tokyo'||lot.h<15)continue;
      if(Math.abs(lot.x)>63&&lot.seed%3!==0)continue;
      const side=lot.x>0?-1:1, row=lot.seed%4;
      const h=6.4+(lot.seed%5)*1.3;
      const span=lot.w*.88;
      const z=lot.z+lot.d/2+.31;
      b.box(lot.x,h,z-.1,span+.25,span*.375+.24,.2,'#343638');
      JapanSigns.panel(b,[lot.x,h,z+.015],[0,1],span,row);
      if(Math.abs(lot.x)<62){
        const x=lot.x+side*(lot.w/2+.35);
        b.box(x,h+3.8,lot.z,.24,lot.d*.32+.25,lot.d*.86,'#35393c');
        JapanSigns.panel(b,[x+side*.14,h+3.8,lot.z],[side,0],lot.d*.85,(row+1)%4);
      }
    }
    for(const [x,z] of [[0,-227],[-275,49]]){
      for(const [offset,row] of [[-3.6,4],[2.9,5]])JapanSigns.panel(b,[x+offset,7.29,z+.04],[0,1],5.45,row);
    }
    // Habitat patches: each descriptor becomes geometry only when its page
    // enters the prefetch ring. Forest density follows elevation and the biome.
    for(let j=0;j<5300;j++){
      const x=random()*3750-1875,z=random()*3850-1890;
      if(!Japan.isLand(x,z)||surface(x,z).distance<15)continue;
      const region=Japan.regionAt(x,z).id;
      if(region==='tokyo'||Math.abs(x-1200)<22&&z>1040)continue;
      const kind=region==='minamino'?(j%2?'rice':'tea'):region==='sotoyama'?(j%4?'cedar':'rock'):
        region==='shimanoyama'?'bamboo':region==='ohtani'?'cherry':region==='legends'?'rock':j%7?'cedar':'cherry';
      const radius=kind==='rice'||kind==='tea'?13:2;
      if(scene.solids.some(o=>Math.abs(o.x-x)<o.w*.5+radius&&Math.abs(o.z-z)<o.d*.5+radius))continue;
      if(radius>5&&random()>.48)continue;
      push(x,z,kind);
      if(kind==='cedar'||kind==='cherry'||kind==='rock')solid(x,z,kind==='rock'?1.8:.45,kind==='rock'?1.8:.45);
    }
  }
  return {generate};
})();
