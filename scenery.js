/* Alpine valley road network. Road, minimap, recovery and checkpoint data share coordinates. */
function alpineMap() {
  const west=-82,east=150,north=-80,south=154;
  const pass=[[west,north],[-82,-139],[-103,-163],[-170,-184],[-202,-209],[-200,-234],
    [-174,-249],[-137,-252],[-107,-238],[-70,-209],[-43,-207],[-20,-219],[-2,-237],
    [80,-237],[113,-253],[152,-246],[174,-221],[184,-176],[173,-145],[151,-113],[east,north]];
  const town=[[west,north],[west,south],[east,south],[east,north]];
  const village=[[west,north],[-157,north],[-157,south],[west,south]];
  function rounded(points) {
    const path=[points[0]];
    for(let i=1;i<points.length-1;i++){
      const a=points[i-1],c=points[i],d=points[i+1];
      const la=Math.hypot(a[0]-c[0],a[1]-c[1]),ld=Math.hypot(d[0]-c[0],d[1]-c[1]);
      const r=Math.min(13.5,la*.38,ld*.38);
      const enter=c.map((v,j)=>v+(a[j]-v)*r/la),leave=c.map((v,j)=>v+(d[j]-v)*r/ld);
      for(let j=0;j<=5;j++){
        const t=j/5,u=1-t;
        path.push(c.map((v,k)=>u*u*enter[k]+2*u*t*v+t*t*leave[k]));
      }
    }
    return [...path,points.at(-1)];
  }
  const curvedPass=rounded(pass);
  const roads=[curvedPass,[[west,north],[west,south]],[[east,north],[east,south]],[[west,north],[east,north]],
    [[west,25],[east,25]],[[west,south],[east,south]],rounded(village)];
  const course=[[west,100],...curvedPass,[east,25],[east,south],[west,south]];
  const locations=[[west,32],[west,-118],[-150,-178],[-180,-246],[-62,-208],
    [41,-237],[176,-214],[152,-121],[150,78],[-23,154]];
  const gates=locations.map(([x,z])=>{
    let best=Infinity,gate;
    for(let i=1;i<course.length;i++){
      const [ax,az]=course[i-1],[bx,bz]=course[i],dx=bx-ax,dz=bz-az,l=Math.hypot(dx,dz);
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(l*l)));
      const px=ax+dx*t,pz=az+dz*t,dist=Math.hypot(x-px,z-pz);
      if(dist<best){best=dist;gate={x:px-dz/l*3.3,z:pz+dx/l*3.3,yaw:Math.atan2(-dx,-dz)}}
    }
    return gate;
  });
  return {xs:[],zs:[],roads,roadWidth:7.4,spawn:{x:-78.3,z:100,yaw:0},solids:[],
    bounds:{minX:-224,maxX:207,minZ:-270,maxZ:174},
    trafficRoutes:[town,[...village].reverse(),[...pass,[east,25],[west,25]].reverse(),
      [[west,25],[east,25],[east,south],[west,south]]],gates,trialRoute:[...course.slice(0,-1),[gates.at(-1).x,gates.at(-1).z]],
    districtAt(x,z){
      if(z < -176&&x < -60)return 'Granite Switchbacks';
      if(z < -120)return 'North Pass';
      if(Math.abs(x-29-7*Math.sin(z/41))<27)return 'Silver Creek';
      if(x>85)return 'Larchwood Forest';
      return z>120&&x> -68?'Cedar Meadow':'Juniper Village';
    }
  };
}
function buildAlpine(b,world) {
  let seed=5327491;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const range=(a,c)=>a+(c-a)*random(),pick=list=>list[Math.floor(random()*list.length)],tau=2*Math.PI;
  const routes=world.roads,half=world.roadWidth,solids=world.solids;
  const obstacle=(x,z,w,d)=>solids.push({x,z,w,d});
  const segments=routes.flatMap(path=>path.slice(1).map(([x,z],i)=>{
    const [ax,az]=path[i],dx=x-ax,dz=z-az;return {ax,az,dx,dz,l2:dx*dx+dz*dz};
  }));
  function roadDistance(x,z) {
    let best=Infinity;
    for(const {ax,az,dx,dz,l2} of segments){
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/l2));
      best=Math.min(best,(ax+dx*t-x)**2+(az+dz*t-z)**2);
    }
    return Math.sqrt(best);
  }
  const riverX=z=>29+7*Math.sin(z/41)+5*Math.sin(z/88+.5);
  const riverW=z=>8+1.5*Math.cos(z/31),crossings=[-237,-80,25,154];
  const riverClear=(x,z,margin)=>Math.abs(x-riverX(z))>riverW(z)+margin;
  const onLot=(x,z,r)=>solids.some(s=>Math.abs(x-s.x)<s.w/2+r&&Math.abs(z-s.z)<s.d/2+r);
  const grass=['#88956b','#8b966d','#89956b','#889369'];
  for(let z=-544;z<544;z+=16){
    const next=z+16;
    for(const side of [-1,1]){
      const p=(s,k,y)=>[riverX(s)+side*(riverW(s)+k),y,s];
      for(let i=0;i<12;i++){
        const a=4.4+i*47,c=a+47;
        b.quad(p(z,a,-.13),p(next,a,-.13),p(next,c,-.13),p(z,c,-.13),pick(grass),10);
      }
      b.quad(p(z,4.4,-.13),p(next,4.4,-.13),p(next,2.6,-.52),p(z,2.6,-.52),'#aa9e7c',10);
      b.quad(p(z,2.6,-.52),p(next,2.6,-.52),p(next,-.6,-2.15),p(z,-.6,-2.15),'#94938a',10);
    }
    const w=(s,d)=>[riverX(s)+d*(riverW(s)+.22),-1.82,s];
    b.quad(w(z,-1),w(next,-1),w(next,1),w(z,1),'#458982',7);
  }
  for(let z=-269;z<176;z+=3.6)if(crossings.every(c=>Math.abs(c-z)>half+4))obstacle(riverX(z),z,riverW(z)*1.64,4.1);

  function mountain(x,z,rx,rz,h){
    const n=17,phase=random()*tau,levels=[0,.2,.43,.64,.8,.92],radii=[1,.73,.54,.33,.19,.087];
    const angles=Array.from({length:n},(_,i)=>(i+range(-.2,.2))*tau/n+phase);
    const ridges=angles.map(()=>range(.77,1.15)),snow=angles.map(()=>range(-.14,.08));
    const rock=['#68747e','#7a8388','#8c9292','#737b7e'],shale=['#69776b','#75816e','#808977'],ice=['#e3e7e1','#f0eee4','#cfdad9','#c3d2d2'];
    const rings=levels.map((level,k)=>angles.map((a,i)=>{
      const r=radii[k]*ridges[i]*range(.91,1.05);
      return [x+Math.cos(a)*rx*r+h*.12*level,k===0?-2:h*(level+(k===3?snow[i]:range(-.028,.028))),z+Math.sin(a)*rz*r-h*.08*level];
    }));
    for(let k=1;k<rings.length;k++)for(let i=0;i<n;i++){
      const j=(i+1)%n,a=rings[k-1],c=rings[k],palette=k<2?shale:k<4?rock:ice;
      b.tri(a[i],c[i],c[j],pick(palette),10);
      b.tri(a[i],c[j],a[j],pick(k===4&&i%5===0?rock:palette),10);
    }
    for(let i=0;i<n;i++)b.tri(rings.at(-1)[i],[x+h*.14,h,z-h*.1],rings.at(-1)[(i+1)%n],pick(ice),10);
  }
  for(const m of [[-243,-439,158,167,161],[-118,-428,141,153,207],[8,-451,148,164,171],[121,-446,164,169,225],[266,-390,129,150,166],
    [347,-270,123,153,143],[371,-70,158,165,157],[369,70,151,157,126],[295,286,138,143,175],[99,355,139,152,166],
    [-75,375,167,150,202],[-210,327,145,151,142],[-341,230,143,140,155],[-382,50,147,148,176],[-372,-113,132,154,148],[-392,-267,150,144,168]])mountain(...m);
  const junctions=[];
  for(const x of [-82,150])for(const z of [-80,25,154])junctions.push([x,z]);
  function road(path){
    const count=path.length;
    const normals=path.slice(1).map(([x,z],i)=>{
      const [ax,az]=path[i],l=Math.hypot(x-ax,z-az);return [-(z-az)/l,(x-ax)/l,l];
    });
    const corner=path.map((_,i)=>{
      const a=normals[Math.max(0,i-1)],c=normals[Math.min(i,count-2)],x=a[0]+c[0],z=a[1]+c[1],f=x*c[0]+z*c[1];
      return [x/f,z/f];
    });
    const edge=(i,d,y)=>[path[i][0]+corner[i][0]*d,y,path[i][1]+corner[i][1]*d];
    const strip=(i,a,c,y,tint,m)=>b.quad(edge(i,a,y),edge(i+1,a,y),edge(i+1,c,y),edge(i,c,y),tint,m);
    let chain=0;
    for(let i=0;i<count-1;i++){
      for(const side of [-1,1])strip(i,side*half,side*(half+1.55),-.036,'#afa68e',10);
      strip(i,-half,half,.009,'#494f53',6);
      const [x,z]=path[i],[nx,nz,l]=normals[i];
      const point=(t,off,y)=>[x+nz*t+nx*off,y,z-nx*t+nz*off];
      const cuts=[0,l];
      for(const [jx,jz] of junctions){
        const proj=(jx-x)*nz-(jz-z)*nx,perp=(jx-x)*nx+(jz-z)*nz;
        if(Math.abs(perp)<half+2)cuts.push(Math.max(0,Math.min(l,proj-half-1.7)),Math.max(0,Math.min(l,proj+half+1.7)));
      }
      cuts.sort((a,c)=>a-c);
      const paint=(a,c,off,w,tint)=>b.quad(point(a,off-w,.033),point(c,off-w,.033),point(c,off+w,.033),point(a,off+w,.033),tint);
      for(let j=1;j<cuts.length;j++){
        const a=cuts[j-1],c=cuts[j],p=point((a+c)/2,0,0);
        if(c-a<.01||junctions.some(([x,z])=>Math.abs(p[0]-x)<half+1.6&&Math.abs(p[2]-z)<half+1.6))continue;
        for(const off of [-half+.48,half-.48])paint(a,c,off,.083,'#e8e5d0');
        for(let s=Math.floor((chain+a)/10)*10-chain;s<c;s+=10)if(Math.min(c,s+4.4)>Math.max(a,s))paint(Math.max(a,s),Math.min(c,s+4.4),0,.116,'#e9be72');
      }
      chain+=l;
    }
  }
  routes.forEach(road);
  for(const [x,z] of junctions){
    b.box(x,-.019,z,half*2,.064,half*2,'#494f53',6);
    if(x===-82)for(const side of [-1,1]){
      if((z===154&&side>0)||(z===-80&&side<0))continue;
      for(let i=-5.5;i<6;i+=1.4)b.box(x+i,.034,z+side*(half+2.1),.6,.012,2.08,'#e4dfcb');
    }
  }
  for(const z of crossings){
    const x=riverX(z),span=riverW(z)+5.25,arch=Math.min(8,span*.67);
    for(const side of [-1,1]){
      const edge=z+side*(half+.12),f=edge+side*.47;
      b.box(x,.42,edge,span*2,.82,.86,'#9f9f92',10);
      b.box(x,.89,edge,span*2+.4,.15,1.03,'#cac7af',10);
      obstacle(x,edge,span*2,.83);
      for(let i=0;i<13;i++){
        const a=i*Math.PI/13,c=(i+1)*Math.PI/13;
        const p=(t,outer)=>[x+Math.cos(t)*(arch+outer*.7),-2.44+Math.sin(t)*(2.22+outer*.54),f];
        b.quad(p(a,0),p(c,0),p(c,1),p(a,1),i%3?'#77807d':'#b9b8a3',10);
        b.quad(p(a,1),p(c,1),[p(c,1)[0],.78,f],[p(a,1)[0],.78,f],'#9f9f92',10);
      }
      for(const end of [-1,1]){
        b.box(x+end*(span+arch)/2,-1,edge,span-arch,3.8,.93,'#95988c',10);
        b.box(x+end*span,.62,edge,1.3,1.72,1.23,'#788078',10);
        b.box(x+end*span,1.57,edge,1.49,.21,1.41,'#c9c7b1',10);
      }
      for(let xx=-span+2;xx<span;xx+=2.45)b.box(x+xx,.37,f,.048,.72,.026,'#7b837b',10);
    }
  }
  function lodge(x,z,w,d,h,face,id){
    const along=[[1,0],[0,1],[-1,0],[0,-1]][face],right=[-along[1],along[0]];
    const p=(u,y,k)=>[x+u*along[0]+k*right[0],y,z+u*along[1]+k*right[1]];
    const dims=(u,k)=>[Math.abs(along[0])*u+Math.abs(right[0])*k,Math.abs(along[1])*u+Math.abs(right[1])*k];
    const box=(u,y,k,uw,height,kd,c,m=10)=>{
      const [ww,dd]=dims(uw,kd);b.box(...p(u,y,k),ww,height,dd,c,m);
    };
    const beam=(u,y,k,U,Y,K,r,c)=>b.beam(p(u,y,k),p(U,Y,K),r,r,c,10,4);
    const front=-d/2,ridge=h+w*.36,frame=['#704e3b','#76503a','#684c39','#82583d'][id%4];
    const wall=['#dac99f','#dfceaa','#bbc0a4','#d7bb90'][id%4],roof=['#536567','#8b5143','#515862','#4e6461'][id%4];
    const trim='#e4d4b3',stone='#96917c';
    const window=(u,y,k,ww,hh,sign)=>{
      box(u,y,k,ww+.25,hh+.24,.19,frame);
      const f=k+sign*.112,l=u-ww/2,r=u+ww/2,bt=y-hh/2,t=y+hh/2;
      b.quad(p(l,bt,f),p(r,bt,f),p(r,t,f),p(l,t,f),id%4?'#d6b383':'#9db9b5',id%4?0:2);
      box(u,y,f+sign*.045,.09,hh+.02,.09,trim);
      box(u,y,f+sign*.045,ww,.09,.09,trim);
    };
    box(0,.49,0,w+.3,1,d+.3,stone);
    box(0,(h+.88)/2,0,w,h-.88,d,wall);
    for(const s of [-1,1]){
      const k=s*d/2,f=k+s*.035;
      b.tri(p(-w/2,h,k),p(w/2,h,k),p(0,ridge,k),frame,10);
      b.tri(p(-w*.39,h+.16,f),p(w*.39,h+.16,f),p(0,ridge-.64,f),wall,10);
      for(const u of [-w*.47,0,w*.47])box(u,h/2,k,.25,h,.24,frame);
      const n=w>11?4:2;
      for(let j=0;j<n;j++){
        const u=(j+.5-n/2)*w*.83/n;
        window(u,2.29,k,1.31,1.51,s);
        if(h>5.9)window(u,4.72,k,1.13,1.17,s);
      }
      for(const v of [-1,1])beam(v*w*.37,h+.13,f,v*w*.19,h+w*.16,f,.09,frame);
      box(0,h+w*.145,f,.2,w*.29,.14,frame);
      const gutter=s*(w/2+.88),k0=front-1.04,k1=d/2+1.04;
      b.quad(p(gutter,h-.32,k0),p(gutter,h-.32,k1),p(0,ridge+.15,k1),p(0,ridge+.15,k0),roof,10);
      box(gutter,h-.36,0,.19,.25,d+2.12,frame);
      for(const end of [k0,k1])beam(gutter,h-.30,end,0,ridge+.15,end,.125,trim);
      for(const kk of [-d*.24,d*.24]){
        box(s*w/2,2.4,kk,.15,1.9,1.69,frame);
        box(s*(w/2+.09),2.4,kk,.06,1.51,1.38,'#9bacaa',2);
      }
    }
    box(-w*.26,ridge-.16,d*.2,.86,2.5,1.15,stone);
    box(-w*.26,ridge+1.12,d*.2,1.13,.23,1.38,frame);
    box(0,1.4,front-.13,1.29,2.51,.21,frame);
    box(0,1.77,front-.25,.70,.83,.04,'#9db4b1',2);
    box(0,.20,front-.97,w*.66,.44,2.21,stone);
    box(0,3.35,front-1.16,w*.68,.19,2.42,roof);
    for(const s of [-1,1])box(s*w*.29,1.81,front-2.05,.19,3.04,.21,frame);
    if(id%3===1){
      box(0,4.1,front-.75,w*.85,.22,1.67,frame);
      box(0,4.89,front-1.51,w*.85,.15,.15,frame);
      for(let u=-w*.4;u<w*.43;u+=.82)box(u,4.53,front-1.51,.1,.76,.1,trim);
    }
    const c=p(0,0,-.8),[ww,dd]=dims(w+.5,d+2.2);obstacle(c[0],c[2],ww,dd);
  }
  let house=0;
  function plot(x,z,face,small=false){
    lodge(x,z,range(small?9:10.5,small?12:14.5),range(small?8.5:10,small?10.5:13),range(4.4,7.4),face,house++);
  }
  for(const z of [-55,-28,0,50,77,104,130]){
    plot(-103,z,1);if(z!==77)plot(-61,z+2,3);
  }
  for(const z of [-51,-11,34,83,124]){plot(-176,z,1,true);plot(-137,z+2,3,true)}
  for(const [x,z,face] of [[-31,-61,0],[-6,-61,0],[71,-62,0],[107,-62,0],[-31,44,0],[-6,42,0],
    [66,5,2],[103,7,2],[-28,135,2],[73,135,2],[127,-43,1],[173,53,3],[173,106,3],[126,96,1],
    [-60,-112,3],[-105,-118,1]])plot(x,z,face,true);
  function clockTower(x,z) {
    b.box(x,.36,z,5.8,.8,5.8,'#999b90',10);
    b.box(x,4.24,z,4.46,8.13,4.46,'#dccca9',10);
    b.box(x,8.36,z,4.82,.37,4.82,'#765541',10);
    b.box(x,10.49,z,4.37,4.16,4.37,'#aa8b66',10);
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const p=(u,y,k)=>[x+dx*k+dz*u,y,z+dz*k-dx*u],point=(a,r,k)=>p(Math.sin(a)*r,10.53+Math.cos(a)*r,k);
      for(let i=0;i<12;i++){
        b.tri(p(0,10.53,2.21),point(i*tau/12,1.43,2.21),point((i+1)*tau/12,1.43,2.21),'#efdeaf');
        b.beam(point(i*tau/12,1.12,2.25),point(i*tau/12,1.30,2.25),.045,.045,'#38433f',0,4);
      }
      b.beam(p(0,10.53,2.31),p(.31,11.44,2.31),.08,.051,'#38433f',0,4);
      b.beam(p(0,10.53,2.31),p(-.68,10.82,2.31),.095,.054,'#38433f',0,4);
    }
    b.box(x,12.69,z,4.94,.4,4.94,'#72553f',10);
    const ring=[[-2.72,-2.72],[2.72,-2.72],[2.72,2.72],[-2.72,2.72]];
    for(let i=0;i<4;i++){
      const a=ring[i],c=ring[(i+1)%4];b.tri([x+a[0],12.83,z+a[1]],[x+c[0],12.83,z+c[1]],[x,18.6,z],'#517879',10);
    }
    b.beam([x,18.3,z],[x,20,z],.086,.035,'#bc9c68',3,5);obstacle(x,z,5.8,5.8);
  }
  clockTower(-60,82);
  const pathBox=(x,z,w,d)=>b.box(x,-.047,z,w,.17,d,'#b9b39c',10);
  for(const x of [-92,-72,-167,-147]) {
    if(x===-92||x===-72){
      pathBox(x,-26,2.55,83);pathBox(x,89,2.55,106);
    }else pathBox(x,37,2.55,208);
  }
  for(const z of [-70,35,144])for(const [x,w] of [[-27,83],[83,80]])pathBox(x,z,w,2.4);
  pathBox(-62,83,13,10);
  for(let z=-65;z<145;z+=26)for(const x of [-92,-72]){
    if(Math.abs(z-25)<10)continue;
    b.box(x,1.99,z,.18,3.98,.18,'#514d42',10);
    b.box(x,4.08,z,.67,.19,.67,'#424c49',10);
    b.box(x,4.4,z,.40,.5,.40,'#f3d29b',17);
    world.fixtures.push([x,4.4,z]);
    b.box(x,4.72,z,.67,.15,.67,'#4d605a',10);
    obstacle(x,z,.3,.3);
  }
  function sign(x,z,angle) {
    const p=(u,y,k)=>[x+Math.cos(angle)*u-Math.sin(angle)*k,y,z+Math.sin(angle)*u+Math.cos(angle)*k];
    for(const y of [2.26,2.89]){
      const side=y>2.4?1:-1;
      const pts=[[-1.32,-.23],[.91,-.23],[1.38,0],[.91,.23],[-1.32,.23]].map(([u,h])=>p(u*side,y+h,0));
      for(let i=1;i<pts.length-1;i++)b.tri(pts[0],pts[i],pts[i+1],'#40685b',10);
      b.quad(p(-.61,y-.035,-.02),p(.54,y-.035,-.02),p(.54,y+.035,-.02),p(-.61,y+.035,-.02),'#e6ddbe');
    }
    b.box(x,1.52,z,.20,3.04,.20,'#60523d',10);obstacle(x,z,.29,.29);
  }
  for(const p of [[-93,-92,.2],[-71,37,0],[137,37,.3],[137,-93,2.9],[138,142,3],[97,-254,1],[-150,-170,2.5],[-176,-235,0]])if(roadDistance(p[0],p[1])>half+1)sign(...p);
  const needles=[['#31544d','#40675a','#527663'],['#355749','#486a50','#627d58'],['#294e48','#3e6258','#547766'],['#405947','#4e6b50','#66815b']];
  function spruce(x,z,h,id){
    const colors=needles[id%4],phase=random()*tau,n=7,spread=h*range(.18,.245);
    b.beam([x,-.14,z],[x,h*.77,z],h*.026,h*.009,'#675642',10,5);
    for(let k=0;k<4;k++){
      const y=h*(.16+k*.17),r=spread*(1-k*.18),angle=phase+k*.51,apex=[x+.12*k,y+h*(.36-k*.025),z-.06*k];
      const rim=Array.from({length:n*2},(_,i)=>{
        const a=angle+i*Math.PI/n,tip=i%2===0,rr=r*(tip?range(.91,1.07):range(.62,.78));
        return [x+Math.cos(a)*rr,y+(tip?range(-.07,.02):range(.035,.081))*h,z+Math.sin(a)*rr];
      });
      for(let i=0;i<rim.length;i++)b.tri(rim[i],apex,rim[(i+1)%rim.length],colors[(k>1?1:0)+(i%7===0?1:0)],9);
    }
    obstacle(x,z,h*.06,h*.06);
  }
  const rocks=['#969b95','#838a82','#a2a29b','#7b847f','#a6a594'];
  function rock(x,z,w,h,solid=true){
    const phase=random()*tau,n=6,foot=[],mid=[],top=[];
    for(let i=0;i<n;i++){
      const a=phase+tau*i/n,r=w*range(.76,1.05);
      foot.push([x+Math.cos(a)*r,-.2,z+Math.sin(a)*r*.76]);
      mid.push([x+Math.cos(a)*r*.84,range(.47,.8)*h,z+Math.sin(a)*r*.67]);
      top.push([x+Math.cos(a)*r*.34,h*range(.8,1.04),z+Math.sin(a)*r*.33]);
    }
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      b.quad(foot[i],mid[i],mid[j],foot[j],pick(rocks),10);
      b.quad(mid[i],top[i],top[j],mid[j],pick(rocks),10);
      b.tri(top[i],[x,h,z],top[j],pick(rocks),10);
    }
    if(solid)obstacle(x,z,w*1.56,w*1.17);
  }
  for(const [cx,cz,r,h] of [[-112,-205,9,13],[-135,-215,6,9],[-84,-172,6,8],[-162,-267,10,15],[123,-190,13,14],
    [103,-153,9,13],[173,-102,5,6],[-217,-171,10,12],[190,-242,9,16],[202,-209,7,9],[198,13,7,7]]){
    for(let i=0;i<5;i++){
      const x=cx+range(-10,10),z=cz+range(-9,9),w=r*range(.55,1.08);
      if(roadDistance(x,z)>half+w*1.5&&riverClear(x,z,w))rock(x,z,w,h*range(.6,1.05));
    }
  }
  for(let i=0;i<240;i++){
    const z=range(-301,213),side=random()<.5?-1:1,inset=range(-.7,4.8),x=riverX(z)+side*(riverW(z)+inset);
    if(roadDistance(x,z)<half+3.8||onLot(x,z,1))continue;
    if(inset<1)b.beam([x,-1.66,z],[x,-.94,z],.81,.34,pick(rocks),10,5);
    else rock(x,z,range(.37,1.28),range(.32,1.03),false);
  }
  let trees=0;
  for(let i=0;i<3300&&trees<505;i++){
    const x=range(-290,287),z=range(-321,247),town=x>-192&&x<102&&z>-96&&z<169;
    if(town&&random()<.8)continue;
    const h=range(7.5,20.5)*(town?.74:1),r=h*.2;
    if(roadDistance(x,z)<half+r+2.1||!riverClear(x,z,r+1)||onLot(x,z,r+1.5))continue;
    if(town&&((Math.abs(x+82)<12)||(x> -72&&x< -50&&z>69&&z<95)))continue;
    spruce(x,z,h,trees++);
  }
  let travelled=0;
  const pass=routes[0];
  for(let i=1;i<pass.length;i++){
    const [ax,az]=pass[i-1],[cx,cz]=pass[i],dx=cx-ax,dz=cz-az,l=Math.hypot(dx,dz);
    for(let d=11-travelled;d<=l;d+=11)for(const side of [-1,1]){
      const ox=ax+d*dx/l-dz/l*(half+1.03)*side,oz=az+d*dz/l+dx/l*(half+1.03)*side;
      if(!riverClear(ox,oz,4)||roadDistance(ox,oz)<half+.55)continue;
      b.box(ox,.55,oz,.17,1.13,.19,'#d7d6be',10);
      b.box(ox,.90,oz,.18,.25,.20,'#455456',10);
      b.box(ox,.94,oz,.183,.08,.207,'#f5bf73',4);
    }
    travelled=(travelled+l)%11;
  }
}
function enrichSolana(b,world){
  const mint='#79ad9f',coral='#dc9175',cream='#f0d9b6',metal='#374d50';
  const obstacle=(x,z,w,d)=>world.solids.push({x,z,w,d});
  function kiosk(x,z,id){
    const accent=[mint,coral,'#e1ad58'][id%3];
    b.box(x,.28,z,2.46,.4,3.99,'#a58d77',10);
    b.box(x,1.04,z,1.96,1.18,3.47,accent,10);
    b.box(x,1.69,z,2.31,.18,3.77,cream,10);
    for(const dz of [-1.6,1.6])for(const dx of [-.86,.86])b.box(x+dx,2.32,z+dz,.11,1.46,.11,metal,10);
    for(let i=0;i<8;i++){
      const a=z-2.12+i*.53,c=a+.53,t=i%2===0?accent:cream;
      for(const s of [-1,1]){
        const e=x+s*1.49;
        b.quad([x,3.55,a],[x,3.55,c],[e,3.12,c],[e,3.12,a],t,10);
        b.quad([e,3.12,a],[e,3.12,c],[e,2.88,c],[e,2.88,a],t,10);
      }
    }
    for(const [j,t] of [coral,mint,'#e5aa63'].entries()){
      b.box(x,1.88,z+(j-1)*.82,1.23,.23,.66,'#977158',10);
      for(let i=0;i<3;i++)b.box(x+(i-1)*.31,2.08,z+(j-1)*.82,.29,.22,.45,t);
    }
    obstacle(x,z,2.46,3.99);
  }
  for(const [i,z] of [-361,-218,-84,41,176,276,369].entries())kiosk(-22.25,z,i);
  function panel(x,z,accent){
    const f=x+.17;
    b.box(x,1.54,z,.34,2.88,1.89,metal,10);
    const q=(off,y0,y1,d0,d1,t)=>b.quad([f+off,y0,z+d0],[f+off,y0,z+d1],[f+off,y1,z+d1],[f+off,y1,z+d0],t);
    q(.01,.64,2.76,-.79,.79,cream);q(.02,1.02,2.57,-.70,.70,accent);
    for(let i=0;i<8;i++){
      const circle=a=>[f+.03,2.18+.23*Math.sin(a),z-.30+.23*Math.cos(a)];
      b.tri([f+.03,2.18,z-.30],circle(i*Math.PI/4),circle((i+1)*Math.PI/4),'#ffe3a7');
    }
    const v=(y,d)=>[f+.039,y,z+d];
    b.tri(v(1.11,-.70),v(1.95,-.13),v(1.11,.65),'#52867d');
    b.tri(v(1.11,-.42),v(1.78,.34),v(1.11,.70),'#37656b');
    for(const y of [.80,.91])q(.035,y,y+.045,-.6,.6,metal);
    obstacle(x,z,.38,1.89);
  }
  for(const [i,z] of [-329,-133,-18,94,228,322].entries())panel(-14.3,z,i%2?coral:mint);
  function signal(x,z,s,index){
    const px=x+s*13.25,pz=z+s*13.6,head=px-s*8.2;
    b.box(px,.38,pz,.46,.7,.46,metal,10);
    b.beam([px,.45,pz],[px,7.43,pz],.16,.099,'#59676b',3,6);
    b.beam([px,6.13,pz],[px-s*1.72,7.11,pz],.073,.075,'#59676b',3,5);
    b.beam([px,7.14,pz],[head,7.14,pz],.107,.071,'#59676b',3,6);
    b.box(head,6.83,pz,.11,.59,.13,metal);
    b.box(head,6.12,pz,.62,1.57,.39,'#293b40');
    b.box(head,6.12,pz,.77,1.74,.14,'#c1ac7a');
    for(let i=0;i<3;i++){
      const y=6.63-i*.5,tint=i===index?['#ee7966','#efc066','#81d5a8'][i]:['#624e49','#675a42','#43594d'][i];
      for(const side of [-1,1]){
        b.beam([head,y,pz+side*.19],[head,y,pz+side*.237],.164,.164,tint,i===index?4:0,8);
        b.box(head,y+.18,pz+side*.25,.43,.08,.31,'#344649');
      }
    }
    b.box(px-s*.42,3.02,pz,.57,.68,.33,metal);
    b.box(px-s*.42,3.06,pz+.18,.24,.30,.045,'#e2b084',4);
    b.box(px-s*1.1,4.89,pz,2.33,.46,.11,x===0?mint:'#39776c',10);
    b.box(px-s*1.1,4.89,pz+.066,1.54,.07,.022,cream);
    obstacle(px,pz,.43,.43);
  }
  for(const z of [-300,-200,-100,0,100,200,300])for(const x of [0,82,164]){
    if(x!==164||z%200===0)signal(x,z,(x+z/100)%2===0?1:-1,Math.abs(z/100+x)%3===1?0:2);
  }
  function planter(x,z,tint){
    b.box(x,.43,z,1.40,.57,3.5,'#ae9e87',10);b.box(x,.75,z,1.48,.12,3.62,cream,10);
    b.box(x,.81,z,1.21,.12,3.27,'#665c4d',10);
    for(let i=0;i<5;i++){
      const f=z+(i-2)*.55;
      b.beam([x,.84,f],[x,1.25+((i+1)%3)*.11,f],.47,.24,'#637958',9,5);
      b.beam([x+.14,.98,f],[x+.09,1.47+i%2*.12,f],.27,.08,tint,9,5);
    }
    obstacle(x,z,1.4,3.5);
  }
  for(let i=0;i<8;i++)for(const x of [69.1,94.9,150.9,177.1,232.9])planter(x,-400+i*100+(x<100?23:72),x<100?'#9c9f69':'#75a187');
}
