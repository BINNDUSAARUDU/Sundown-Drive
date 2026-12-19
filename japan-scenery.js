/* Original environment meshes for the Japan world. Each descriptor owns a seed,
   so rebuilding or evicting a zone never changes its silhouette. Units are m. */
const JapanScenery=(()=>{
  const tau=Math.PI*2;
  const pick=(colors,random)=>colors[Math.floor(random()*colors.length)];
  function geometry(builder,x,y,z,yaw){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const p=([u,v,w])=>[x+c*u-s*w,y+v,z+s*u+c*w];
    function quad(a,b,d,e,col,mat){builder.quad(p(a),p(b),p(d),p(e),col,mat)}
    function tri(a,b,d,col,mat){builder.tri(p(a),p(b),p(d),col,mat)}
    function box(u,v,w,width,height,depth,col,mat=0){
      if(!yaw){builder.box(x+u,y+v,z+w,width,height,depth,col,mat);return}
      const corners=[];
      for(const j of [-1,1])for(const k of [-1,1])for(const i of [-1,1])
        corners.push(p([u+i*width/2,v+j*height/2,w+k*depth/2]));
      for(const f of [[0,1,3,2],[4,6,7,5],[0,4,5,1],[2,3,7,6],[0,2,6,4],[1,5,7,3]])
        builder.quad(...f.map(i=>corners[i]),col,mat);
    }
    // Open-ended extrusions omit invisible caps on every lattice joint.
    function rod(a,b,r,tip,col,mat=0,n=4){
      const A=p(a),B=p(b),axis=Vec.unit(Vec.sub(B,A)),side=Vec.unit(Vec.cross(axis,Math.abs(axis[1])>.88?[1,0,0]:[0,1,0])),up=Vec.cross(axis,side);
      const low=[],high=[];
      for(let i=0;i<n;i++){
        const angle=tau*i/n,dx=side.map((v,k)=>v*Math.cos(angle)+up[k]*Math.sin(angle));
        low.push(A.map((v,k)=>v+dx[k]*r));high.push(B.map((v,k)=>v+dx[k]*tip));
      }
      for(let i=0;i<n;i++){
        const j=(i+1)%n;
        if(tip===0)builder.tri(low[i],low[j],B,col,mat);
        else builder.quad(low[i],low[j],high[j],high[i],col,mat);
      }
    }
    // Faceted masses use a common edge ring but independent, softly varying
    // upward normals. This removes polygonal black seams in leaves and snow.
    function mass(u,v,w,rx,ry,rz,col,mat,n=7,phase=0){
      const rings=[];
      function vertex(i,k){
        const a=tau*i/n+phase,lat=k===0?-.38:.44;
        const wobble=1+.105*Math.sin(3*a+phase)+.075*Math.cos(5*a-k);
        const r=Math.sqrt(1-lat*lat)*wobble,xx=Math.cos(a)*r,zz=Math.sin(a)*r;
        const nx=xx/rx,nz=zz/rz;
        return [p([u+rx*xx,v+ry*(lat+.10*Math.sin(3*a)),w+rz*zz]),Vec.unit([c*nx-s*nz,lat/ry,s*nx+c*nz])];
      }
      for(let k=0;k<2;k++)rings.push(Array.from({length:n},(_,i)=>vertex(i,k)));
      const top=[p([u+.06*rx,v+ry,w]),[0,1,0]],base=[p([u,v-ry,w+.07*rz]),[0,-1,0]];
      function face(a,b,d){builder.face(a[0],b[0],d[0],a[1],b[1],d[1],col,mat)}
      for(let i=0;i<n;i++){
        const j=(i+1)%n,a=rings[0][i],b=rings[0][j],d=rings[1][j],e=rings[1][i];
        face(base,a,b);face(a,e,d);face(a,d,b);face(e,top,d);
      }
    }
    return {box,quad,tri,rod,mass};
  }

  function cedar(g,l,r,S){
    const h=11+S*8;
    g.rod([0,0,0],[.12,h*.87,0],.29,.09,'#655144',0,l?4:6);
    const layers=l===0?5:l===1?3:2,n=l===0?8:6;
    const cols=['#294f43','#315446','#385c48','#476650','#547258'];
    for(let j=0;j<layers;j++){
      const t=j/layers,yy=h*(.19+.68*t),radius=h*(.19-.115*t);
      const tip=[.12*t,Math.min(h,yy+h*(.36+.16*t)),.1];
      if(j===layers-1)tip[1]=h;
      const ring=Array.from({length:n},(_,i)=>{
        const a=tau*i/n+j*.58,rad=radius*(.88+.17*r());
        return [Math.cos(a)*rad,yy+(i%2?.035:-.03)*h,Math.sin(a)*rad];
      });
      for(let i=0;i<n;i++)g.tri(ring[i],tip,ring[(i+1)%n],cols[Math.min(4,Math.round(t*4)+(i%3===0?1:0))],9);
    }
  }
  function cherry(g,l,r,S){
    const h=4.9+1.8*S,n=l===2?3:5;
    g.rod([0,0,0],[.15,h*.70,.08],.26,.13,'#524439',0,l===0?6:4);
    const blossom=['#dea9ac','#edbec2','#d397a7','#e9b9b3','#f2d2c5'];
    const phase=S*tau;
    for(let i=0;i<n;i++){
      const a=phase+tau*i/n,len=h*(.35+.13*r()),x=Math.cos(a)*len,z=Math.sin(a)*len,y=h*(.72+.18*r());
      g.rod([.11,h*.44,.08],[x,y,z],.145,.045,'#58443f');
      g.mass(x,y+.36,z,h*.39,h*.24,h*.36,blossom[i],9,l?5:7,a);
      if(l===0){
        g.mass(x*.94+.9,y+1.03,z*.90+.21,.95,.68,1.04,blossom[(i+2)%5],9,5,a);
      }
    }
    g.mass(.13,h+.34,0,h*.41,h*.24,h*.38,'#edc2c0',9,l?5:7,phase);
  }
  function bamboo(g,l,r,S){
    const stems=l===2?3:l===1?5:8;
    for(let i=0;i<stems;i++){
      const a=tau*i*.382+S*4,rr=i===0?.1:1.5+.6*r(),x=rr*Math.cos(a),z=rr*Math.sin(a),h=5.5+r()*4.5;
      const bendX=x*.29,bendZ=z*.30;
      g.rod([x,0,z],[x+bendX,h,z+bendZ],.11,.055,i%3?'#74774a':'#526542',9,l?3:5);
      if(l===0)for(const t of [.27,.49,.68]){
        g.rod([x+bendX*t,h*t,z+bendZ*t],[x+bendX*t,h*t+.07,z+bendZ*t],.118-.045*t,.114-.045*t,'#999768',0,5);
      }
      const leaf=pick(['#667a43','#62794d','#778553','#536f4e'],r);
      for(let j=0;j<(l===2?1:3);j++){
        const a2=a+j*2.3,t=.61+j*.14;
        const O=[x+bendX*t,h*t,z+bendZ*t],T=[O[0]+1.5*Math.cos(a2),O[1]+.38,O[2]+1.5*Math.sin(a2)];
        g.tri(O,[T[0]-.32*Math.sin(a2),T[1]+.46,T[2]+.32*Math.cos(a2)],T,leaf,9);
        g.tri(O,T,[T[0]+.45*Math.sin(a2),T[1]-.38,T[2]-.45*Math.cos(a2)],leaf,9);
      }
    }
  }
  function rock(g,l,r,S){
    const rx=1.7+S*3.2;
    g.mass(0,.18,0,rx,rx*.56,rx*.74,pick(['#77786e','#75786f','#666c65'],r),10,l===2?5:8,S*tau);
    if(l<2)g.mass(-rx*.77,.12,rx*.46,rx*.48,rx*.32,rx*.35,'#858478',10,5,S*3);
    if(l===0)g.mass(rx*.04,rx*.47,rx*.05,rx*.63,rx*.16,rx*.42,'#758063',9,6,S*tau);
  }
  function field(g,l,r,S,tea){
    const half=8+S*3,depth=11+S*4;
    // Paddy water and earthen levees are individually laid in landscape space.
    if(!tea){
      g.quad([-half,.14,-depth],[-half,.14,depth],[half,.14,depth],[half,.14,-depth],'#779188',7);
      for(const side of [-1,1]){
        g.box(half*side,.2,0,.65,.44,2*depth+.6,'#7f835d',10);
        g.box(0,.18,depth*side,half*2,.38,.62,'#909069',10);
      }
      const rows=l===0?14:l===1?8:4;
      for(let i=0;i<rows;i++){
        const xx=half*(-.89+1.78*i/(rows-1));
        const tip=.32+.07*r(),col=i%3?'#8b9c54':'#9ca656';
        g.quad([xx-.10,.16,-depth+.35],[xx-.10,.16,depth-.35],[xx+.05,tip,depth-.35],[xx+.05,tip,-depth+.35],col,9);
        if(!l)for(let j=-2;j<=2;j++){const zz=j*depth/2.7;g.tri([xx,.23,zz],[xx+.24,.55,zz+.16],[xx+.08,.23,zz+.22],col,9)}
      }
      return;
    }
    const rows=l===2?3:6,step=2*depth/rows;
    for(let i=0;i<rows;i++){
      const zz=-depth+step*(i+.5),yy=.40+.25*i,w=half*(.89+.06*Math.sin(i+S));
      g.box(0,yy/2,zz,2*w,yy,step,'#958662',10);
      const top=yy+.72,shoulder=step*.32;
      const strip=(x,z,h)=>[x,h,z];
      g.quad(strip(-w,zz-shoulder,yy+.08),strip(-w,zz-.38,top),strip(w,zz-.38,top),strip(w,zz-shoulder,yy+.08),'#54744e',9);
      g.quad(strip(-w,zz-.38,top),strip(-w,zz+.38,top),strip(w,zz+.38,top),strip(w,zz-.38,top),'#7e9859',9);
      g.quad(strip(-w,zz+.38,top),strip(-w,zz+shoulder,yy+.08),strip(w,zz+shoulder,yy+.08),strip(w,zz+.38,top),'#617f4e',9);
    }
  }
  function gate(g,l,r,S,shrine){
    const span=shrine?6.2:4.8,h=shrine?7.3:6.5,red=shrine?'#864538':'#be5438';
    for(const sign of [-1,1]){
      const x=span*.63*sign;
      g.rod([x,0,0],[x*.90,h,0],.38,.29,red,0,l?6:8);
      g.rod([x,0,0],[x*.985,.76,0],.45,.41,'#4d5150',10,l?5:8);
    }
    g.box(0,h*.74,0,span*1.72,.35,.33,red);
    g.box(0,h*.85,.01,.38,h*.19,.36,red);
    g.box(0,h,0,span*1.98,.43,.59,red);
    for(const sign of [-1,1]){
      g.rod([0,h+.26,0],[sign*span*.82,h+.35,0],.31,.32,'#423f3a');
      g.rod([sign*span*.82,h+.35,0],[sign*span*1.07,h+.58,0],.32,.23,'#423f3a');
    }
    if(shrine){
      for(const sign of [-1,1])g.box(sign*span*.46,h*.91,0,.22,h*.33,.38,'#643b30');
      // A gabled tiled canopy extends beyond the pair of columns.
      for(const sign of [-1,1])g.quad([-span*1.10,h+.33,1.36*sign],[-span,h+1.48,0],[span,h+1.48,0],[span*1.10,h+.33,1.36*sign],'#515957',10);
    }
    if(l===0){
      g.box(0,h*.88,-.25,.79,.89,.115,'#b39c64',3);
      g.box(0,h*.88,-.316,.58,.68,.035,'#3b4642');
      for(const side of [-1,1])for(const sign of [-1,1])g.box(sign*span*.87,h*.74,side*.185,.34,.43,.055,'#493e36');
    }
  }
  function gantry(g,l){
    const steel='#7f9294',dark='#465c62';
    for(const x of [-12,12]){
      g.box(x,.27,0,1,.54,1.14,'#a6a29a',10);
      g.rod([x,.35,0],[x,7.6,0],.25,.19,steel,3,l?4:6);
    }
    for(const y of [6.55,7.55])g.box(0,y,0,24.45,.19,.28,steel,3);
    const n=l===2?6:12;
    for(let i=0;i<n;i++)g.rod([-12+24*i/n,6.65+(i%2)*.78,0],[-12+24*(i+1)/n,7.43-(i%2)*.78,0],.11,.11,dark);
    for(const x of [-3.6,2.9]){
      g.box(x,7.29,-.23,5.55,2.1,.19,'#ccdbcc');
      g.box(x,7.29,-.35,5.38,1.94,.085,'#326d61');
      if(l<2){
        g.box(x+.50,7.78,-.411,2.68,.115,.035,'#e5e7d9');
        g.box(x+.18,7.44,-.411,2.03,.085,.035,'#d9e1d0');
        g.box(x-1.59,7.28,-.42,.11,.7,.035,'#eceddc');
        g.tri([x-1.89,7.55,-.45],[x-1.59,7.90,-.45],[x-1.29,7.55,-.45],'#eceddc');
      }
    }
  }
  function tower(g,l){
    // Four tapered open trusses, a broad observation deck, then a striped mast.
    const levels=[[0,10.2],[10,6.1],[23,3.35],[34,2.18],[45,1.25],[57,.46]];
    const red='#b34d36',ivory='#d8cbb3',corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
    for(let i=0;i<levels.length-1;i++){
      const [a,w]=levels[i],[b,d]=levels[i+1],col=i===2||i===4?ivory:red;
      for(let k=0;k<4;k++){
        const [x,z]=corners[k],[nx,nz]=corners[(k+1)%4];
        g.rod([x*w,a,z*w],[x*d,b,z*d],.17+w*.067,.17+d*.067,col);
        g.rod([x*d,b,z*d],[nx*d,b,nz*d],.19,.19,col);
        g.rod([x*w,a,z*w],[nx*d,b,nz*d],.10+w*.027,.13,col,0,3);
        if(l===0)g.rod([nx*w,a,nz*w],[x*d,b,z*d],.10+w*.026,.13,col,0,3);
      }
    }
    for(const [h,w] of [[23,9.6],[45,4.3]]){
      g.box(0,h,0,w,.64,w,ivory);
      for(const sign of [-1,1]){
        g.box(sign*(w/2-.16),h+.62,0,.32,.65,w,red);
        g.box(0,h+.62,sign*(w/2-.16),w-.65,.65,.32,red);
      }
    }
    for(let i=0;i<4;i++)g.rod([0,57+i*1.9,0],[0,58.9+i*1.9,0],.34-.07*i,.27-.07*i,i%2?red:ivory);
    g.box(0,64.72,0,.27,.31,.27,'#ff9b69',4);
  }
  function beacon(g,l){
    const ring=[[-1,-1],[1,-1],[1,1],[-1,1]],levels=[[.25,2.1],[5,1.55],[9.8,1.05],[13,.79]];
    g.box(0,.24,0,5,.48,5,'#a39b84',10);
    for(let i=1;i<levels.length;i++){
      const [a,w]=levels[i-1],[h,d]=levels[i],col=i%2?'#b95845':'#e2d9c6';
      for(let j=0;j<4;j++){
        const [x,z]=ring[j],[nx,nz]=ring[(j+1)%4];
        g.rod([x*w,a,z*w],[x*d,h,z*d],.14,.1,col);
        g.rod([x*d,h,z*d],[nx*d,h,nz*d],.115,.115,col);
        if(l<2)g.rod([x*w,a,z*w],[nx*d,h,nz*d],.08,.07,col,0,3);
      }
    }
    g.box(0,13.1,0,3.0,.24,3.0,'#b65c45');
    g.rod([0,13.22,0],[0,14.48,0],.65,.63,'#ffe5ad',4,8);
    g.rod([0,14.48,0],[0,15.30,0],1.12,0,'#994d3e',0,8);
  }
  function snowbank(g,l,r,S){
    const n=l?4:7,len=6+4*S,w=2.2+S*1.7;
    let prev;
    for(let i=0;i<=n;i++){
      const t=i/n,zz=len*(2*t-1),h=.25+Math.sin(Math.PI*t)*(.9+S*.85)*(1+.12*Math.sin(zz));
      const section=[[-w,-.12,zz],[-w*.59,h*.83,zz],[w*.26,h,zz],[w,-.12,zz]];
      if(prev)for(let j=0;j<3;j++)g.quad(prev[j],section[j],section[j+1],prev[j+1],['#dce2e5','#e9e9e7','#d7dfe3'][j],10);
      prev=section;
    }
  }
  function port(g,l,r,S){
    const paint='#b36b51',steel='#5f7779',span=7.6;
    // A portal crane and container stacks flank the service road.
    for(const x of [-span,span])for(const z of [-3.8,3.8]){
      g.box(x,.46,z,1.8,.92,2.2,'#47585a');
      g.rod([x,.8,z],[x*.86,12.8,z*.84],.47,.36,paint);
    }
    for(const x of [-span,span])g.box(x*.86,12.55,0,.8,.7,7.7,paint);
    for(const z of [-3.18,3.18]){
      g.box(0,12.8,z,14.5,.86,.75,paint);
      g.rod([-6.55,13.12,z],[4.0,20,z],.26,.23,paint);
      g.rod([4.0,20,z],[17.1,16.8,z],.23,.17,paint);
      g.rod([4.0,20,z],[6.55,13.05,z],.18,.17,steel);
    }
    g.box(10.3,16.55,0,14.3,.63,.82,steel);
    g.rod([15.2,16.55,0],[15.2,7.22,0],.06,.06,steel);
    g.box(15.2,7.16,0,2.7,.30,1.3,'#a78a4b');
    const colors=['#996454','#546d71','#938f6f','#718678'];
    for(let i=0;i<3;i++){
      const x=-4.3+3.7*i,z=4.6+1.4*Math.cos(i+S),stack=i===1?2:1;
      for(let j=0;j<stack;j++){
        const y=1.19+2.38*j,col=colors[(i+j)%4];g.box(x,y,z,3.17,2.34,6.4,col);
        if(l===0)for(let d=-2.72;d<3;d+=1.08)g.box(x+1.59,y,z+d,.065,2.06,.08,'#7c7970');
      }
    }
  }
  function turbine(g,l,r,S){
    const h=16+6*S,rr=h*.52;
    g.rod([0,0,0],[0,h,0],.70,.32,'#d6d8cd',0,l?5:8);
    g.box(0,h,0,1.08,1.08,2.3,'#dcded6');
    for(let i=0;i<3;i++){
      const a=S*tau+i*tau/3,v=[Math.cos(a),Math.sin(a)],w=[-v[1],v[0]];
      const p=(t,width,depth)=>[rr*t*v[0]+width*w[0],h+rr*t*v[1]+width*w[1],-1.22+depth];
      g.quad(p(.035,-.14,0),p(.30,-.43,0),p(1,.19,.31),p(.26,.49,.05),'#e1dfd0');
      if(l===0)g.tri(p(.94,.15,.28),p(.87,.05,.24),p(1,.19,.31),'#ba6d55');
    }
  }
  function streetlamp(g,l){
    g.rod([0,0,0],[0,6.5,0],.15,.094,'#656f70',3,l?4:6);
    g.rod([0,6.40,0],[1.55,6.96,0],.11,.075,'#737f7d',3);
    g.box(1.62,6.92,0,.75,.19,.38,'#626f70',3);
    g.box(1.64,6.80,0,.62,.045,.27,'#f3ddac',17);
  }
  const builders={cedar,cherry,bamboo,rock,rice:(g,l,r,S)=>field(g,l,r,S,false),tea:(g,l,r,S)=>field(g,l,r,S,true),torii:(g,l,r,S)=>gate(g,l,r,S,false),shrinegate:(g,l,r,S)=>gate(g,l,r,S,true),gantry,tower,lighthouse:beacon,snowbank,port,turbine,streetlamp};
  return {build(builder,descriptor,lod=0){
    const {x,y,z,kind}=descriptor,generate=builders[kind];
    if(!generate)return;
    let seed=Number(descriptor.seed)>>>0;
    const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
    // Explicit orientation lets an asset follow the road tangent. Default
    // orientation for gantries is over an unobstructed Z-aligned carriageway.
    const angle=Number.isFinite(descriptor.yaw)?descriptor.yaw:0;
    generate(geometry(builder,x,y||0,z,angle),Math.max(0,Math.min(2,lod|0)),random,random());
  }};
})();
