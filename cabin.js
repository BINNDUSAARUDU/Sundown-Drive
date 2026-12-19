'use strict';
// A mouse orbit changes the view bank only. Capture belongs to the scene,
// so dragging a slider, the map or a virtual pedal can never start an orbit.
const cabinClamp=(x,a,b)=>Math.max(a,Math.min(b,x));
class ChaseLook {
  constructor(canvas,allowed,interior=()=>false){
    this.canvas=canvas;this.allowed=allowed;this.interior=interior;this.reset();
    canvas.addEventListener('pointerdown',e=>{
      if(this.id!=null||!allowed()||e.button!==0||(e.pointerType!=='mouse'&&!(interior()&&e.pointerType==='touch')))return;
      this.id=e.pointerId;this.x=e.clientX;this.y=e.clientY;
      canvas.setPointerCapture(this.id);canvas.style.cursor='grabbing';e.preventDefault();
    });
    canvas.addEventListener('pointermove',e=>{
      if(e.pointerId!==this.id)return;
      if(!allowed()||!(e.buttons&1))return this.release();
      this.az-=(e.clientX-this.x)*Math.PI*2/Math.max(360,canvas.clientWidth);
      if(interior())this.az=cabinClamp(this.az,-1.35,1.35);
      this.el=cabinClamp(this.el+(e.clientY-this.y)*3/Math.max(220,canvas.clientHeight),-.48,1.29);
      this.x=e.clientX;this.y=e.clientY;
    });
    for(const key of ['pointerup','pointercancel','lostpointercapture'])
      canvas.addEventListener(key,e=>{if(e.pointerId===this.id)this.release()});
    window.addEventListener('blur',()=>this.release());
  }
  release(){
    const id=this.id;this.id=null;
    if(id!=null)this.canvas.style.cursor='';
    if(id!=null&&this.canvas.hasPointerCapture(id))this.canvas.releasePointerCapture(id);
    this.az=this.yaw=Math.atan2(Math.sin(this.yaw),Math.cos(this.yaw));
    this.el=this.pitch;
  }
  reset(){this.release();this.az=this.el=this.yaw=this.pitch=0}
  read(dt){
    if(!this.allowed()){this.reset();return {}}
    const held=this.id!=null,k=1-Math.exp(-(held?24:7)*dt);
    this.yaw+=((held?this.az:0)-this.yaw)*k;
    this.pitch+=((held?this.el:0)-this.pitch)*k;
    if(!held&&Math.abs(this.yaw)+Math.abs(this.pitch)<.0002)this.reset();
    return this.interior()?{headYaw:this.yaw,headDown:this.pitch}:{freeYaw:this.yaw,freePitch:this.pitch};
  }
}

// Convex hulls measured in chassis metres from the original OBJ glass
// islands 11/111, 12/0 and 12/151. No extra housings or glass geometry.
const cabinPanels=(()=>{
  const supra={"0":[[0.03743,1.10851,-0.05272],[-0.00873,1.10894,-0.07043],[-0.05487,1.10851,-0.08816],[-0.10213,1.10652,-0.10632],[-0.10519,1.10429,-0.10749],[-0.10736,1.10051,-0.10831],[-0.10974,1.09,-0.10922],[-0.11192,1.07668,-0.11008],[-0.11281,1.06839,-0.11041],[-0.11254,1.06301,-0.11032],[-0.11101,1.05968,-0.10971],[-0.10801,1.05806,-0.10855],[-0.1037,1.05735,-0.1069],[-0.05487,1.05661,-0.08816],[-0.00873,1.05618,-0.07043],[0.03743,1.05661,-0.05272],[0.08626,1.05735,-0.03397],[0.09057,1.05806,-0.03232],[0.09358,1.05968,-0.03117],[0.0951,1.06301,-0.03059],[0.09537,1.06839,-0.03046],[0.09448,1.07668,-0.0308],[0.0923,1.09,-0.03165],[0.08992,1.10051,-0.03257],[0.08775,1.10429,-0.03339],[0.08469,1.10652,-0.03457]],"1":[[0.80441,0.96063,-0.22444],[0.80311,0.95259,-0.22529],[0.80232,0.93911,-0.22582],[0.80221,0.92367,-0.2259],[0.80289,0.90965,-0.22546],[0.80422,0.89901,-0.2246],[0.80583,0.89379,-0.22353],[0.80782,0.89129,-0.22221],[0.81069,0.88926,-0.22031],[0.81567,0.88779,-0.21701],[0.82409,0.88705,-0.21145],[0.83603,0.8869,-0.20356],[0.86973,0.88798,-0.1813],[0.89007,0.8899,-0.16793],[0.89915,0.89161,-0.16201],[0.90798,0.89469,-0.15638],[0.91562,0.89901,-0.15165],[0.92216,0.9052,-0.14758],[0.9268,0.91143,-0.14465],[0.93234,0.9233,-0.14059],[0.93578,0.93571,-0.13782],[0.93704,0.94757,-0.13685],[0.93665,0.95731,-0.13711],[0.93527,0.96325,-0.13802],[0.93327,0.967,-0.13935],[0.92901,0.96998,-0.14215],[0.92233,0.97161,-0.14656],[0.89901,0.97299,-0.16197],[0.86913,0.97346,-0.18169],[0.84024,0.97312,-0.20078],[0.81818,0.97159,-0.21535],[0.8109,0.96934,-0.22016],[0.80636,0.96536,-0.22315]],"-1":[[-0.80312,0.95259,-0.22529],[-0.80441,0.96063,-0.22444],[-0.80636,0.96536,-0.22315],[-0.8109,0.96934,-0.22016],[-0.81818,0.97159,-0.21535],[-0.84025,0.97312,-0.20078],[-0.86914,0.97346,-0.18169],[-0.899,0.97299,-0.16197],[-0.92233,0.97161,-0.14656],[-0.92901,0.96999,-0.14215],[-0.93326,0.967,-0.13935],[-0.93527,0.96325,-0.13802],[-0.93665,0.95731,-0.13711],[-0.93704,0.94757,-0.13685],[-0.93578,0.93572,-0.13782],[-0.93235,0.9233,-0.14059],[-0.92679,0.91143,-0.14465],[-0.92215,0.9052,-0.14758],[-0.91563,0.89901,-0.15165],[-0.90798,0.89469,-0.15638],[-0.89915,0.89162,-0.16201],[-0.89007,0.8899,-0.16793],[-0.86974,0.88799,-0.1813],[-0.83602,0.8869,-0.20356],[-0.82408,0.88705,-0.21145],[-0.81567,0.88779,-0.21701],[-0.81069,0.88926,-0.22031],[-0.80781,0.89129,-0.22221],[-0.80583,0.89379,-0.22353],[-0.80421,0.89901,-0.2246],[-0.8029,0.90966,-0.22546],[-0.80221,0.92367,-0.2259],[-0.80232,0.93911,-0.22582]]};
  const panels={supra,vermilion:{},vortex:{},apex:{}};
  for(const s of [-1,1]){
    panels.vermilion[s]=[[s*.88,.834,-.805],[s*1.015,.827,-.805],[s*1.006,.802,-.813],[s*.893,.81,-.813]];
    // car.js closes both pod backs using this exact cross section.
    for(const [id,z,c,w,l,h] of [['apex',-.397,.684,.084,.750,.796],['vortex',-.655,.829,.1,.807,.854]]){
      panels[id][s]=[[-.83,0],[-.97,.14],[-1,.42],[-.95,.66],[-.78,.865],[-.46,.97],
        [0,1],[.46,.97],[.78,.865],[.95,.66],[1,.42],[.97,.14],[.83,0]]
        .map(([x,y])=>[s*c+x*w,l+y*(h-l),z]);
    }
  }
  return panels;
})();
class Cabin {
  constructor(){this.buffers=[];this.reset()}
  reset(){this.buffers.length=0;this.model=null;this.angle=this.velocity=this.reach=0;this.shift=null;this.mirrors=[]}
  gate(g){
    return !g?[0,0]:g<0?[2,1]:[Math.floor((g-1)/2)-1,g%2?-1:1];
  }
  step(p,dt){
    const e=p.power;
    if(this.model!==p.model){
      this.reset();this.model=p.model;this.gear=e.gear;this.lever=this.gate(e.gear);
    }
    // Critically damp the actual rack angle. Limit travel to a two-hand
    // grip rather than crossing the forearms at full road-wheel lock.
    const target=1.34*Math.tanh(3.9*(p.wheelAngle||0)),w=49,d=this.angle-target;
    const speed=this.velocity+w*d,decay=Math.exp(-w*dt);
    this.angle=target+(d+speed*dt)*decay;this.velocity=(this.velocity-speed*w*dt)*decay;
    if(p.model!=='supra'){
      this.gear=e.gear;this.reach=0;this.lever=null;this.shift=null;return;
    }
    if(e.gear!==this.gear){
      this.gear=e.gear;
      this.shift={from:this.lever,to:this.gate(e.gear),reach:this.reach,
        span:e.shiftPeriod||.15,elapsed:0,returning:0,driven:e.shiftLeft>0};
    }
    const q=this.shift;
    if(!q)return;
    q.elapsed+=dt;
    const t=q.driven?cabinClamp(1-e.shiftLeft/q.span,0,1):Math.min(1,q.elapsed/q.span);
    const grab=.48*(1-q.reach),u=(t-grab)/(1-grab);
    this.reach=q.reach+(1-q.reach)*lightRamp(0,Math.max(.001,grab),t);
    const x=lightRamp(.24,.76,u),out=1-lightRamp(0,.30,u),into=lightRamp(.70,1,u);
    this.lever=[q.from[0]+(q.to[0]-q.from[0])*x,q.from[1]*out+q.to[1]*into];
    if(t>=1){
      this.lever=q.to;
      this.reach=1-lightRamp(.045,.29,q.returning);
      q.returning+=dt;if(!this.reach)this.shift=null;
    }
  }
  prepare(p,v,w,h){
    if(this.model!==p.model)this.step(p,0);
    this.mirrors.length=0;
    if((v.mode!==4&&v.mode!==6)||v.bank?.cut)return;
    const m=Windshield.mount(p),F=h*.5/Math.tan(v.fov*.5);
    this.project=pt=>{
      const d=Vec.sub(Windshield.transform(m,pt),v.eye),s=F/Math.max(.08,Vec.dot(d,v.forward));
      return [w*.5+Vec.dot(d,v.right)*s,h*.5-Vec.dot(d,v.up)*s,s];
    };
    // Work in the real mounting frame. An off-screen mirror does not
    // consume a render pass and never gets moved into the player's view.
    const panels=cabinPanels[p.model];
    for(const side of [-1,0,1]){
      const outline=panels?.[side];if(!outline)continue;
      const centre=!side,poly=outline.map(this.project);
      if(poly.some(p=>p[2]>=F/.08))continue;
      const xs=poly.map(c=>c[0]),ys=poly.map(c=>c[1]);
      const X=Math.min(...xs),Y=Math.min(...ys),W=Math.max(...xs)-X,H=Math.max(...ys)-Y;
      if(W<2||H<1||X>=w||Y>=h||X+W<=0||Y+H<=0)continue;
      const mount=[0,1,2].map(i=>{
        const a=outline.map(p=>p[i]);return (Math.min(...a)+Math.max(...a))*.5;
      });
      const eye=Windshield.transform(m,mount);
      // The adjusted centre optic looks over the tail. Sides cover the
      // neighbouring lane. View and roll follow the complete body transform.
      const local=Windshield.transform(m,[mount[0]+side*.34,mount[1]-(centre?.045:.081),mount[2]+1]);
      const f=Vec.unit(Vec.sub(local,eye)),r=Vec.unit(Vec.cross([m[4],m[5],m[6]],f)),u=Vec.cross(f,r);
      const sx=centre?.49:.59,sy=sx*(centre?.245:p.model==='supra'?.55:p.model==='apex'?.275:.226);
      const mask=new Float32Array(poly.length*2);
      for(let i=0;i<poly.length;i++){
        mask[2*i]=2*(poly[i][0]-X)/W-1;
        mask[2*i+1]=1-2*(poly[i][1]-Y)/H;
      }
      this.mirrors.push({side,X:X/w,Y:Y/h,W:W/w,H:H/h,eye,f,r,u,sx,sy,mask});
    }
  }
  traffic(engine,mirror,submit){
    const {eye,f,r,sx}=mirror;
    for(const o of engine.fleet.cars){
      if(o.driver||o.v.ghost)continue;
      const dx=o.v.x-eye[0],dz=o.v.z-eye[2],d=dx*f[0]+dz*f[2];
      if(d< -2.5||Math.abs(dx*r[0]+dz*r[2])>Math.max(0,d)*sx+3)continue;
      engine.setVehicleLights(o.v);
      engine.fleet.cast(o,submit);
    }
  }
  // These are terminal passes. No recursive reflections, local driver,
  // motion blur, cabin glass or screen-space post processing in the mirrors.
  gpu(engine,car,w,h,time){
    if(!this.mirrors.length)return;
    const gl=engine.gl,q=engine.surface;
    if(!engine.panelMask)engine.panelMask=engine.compile(panelVertex,panelFragment,'panel[0]');
    const shader=engine.panelMask;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.enable(gl.STENCIL_TEST);gl.enable(gl.SCISSOR_TEST);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);
    gl.stencilMask(255);gl.clearStencil(0);
    for(const a of this.mirrors){
      const {eye,f,r,u,sx,sy}=a;
      const rect=[Math.round(a.X*w),Math.round((1-a.Y-a.H)*h),Math.ceil(a.W*w),Math.ceil(a.H*h)];
      gl.viewport(...rect);gl.scissor(...rect);gl.clear(gl.DEPTH_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
      gl.stencilFunc(gl.ALWAYS,1,255);gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE);
      gl.disable(gl.DEPTH_TEST);gl.colorMask(false,false,false,false);
      const culling=gl.isEnabled(gl.CULL_FACE);gl.disable(gl.CULL_FACE);
      gl.useProgram(shader.p);gl.bindVertexArray(engine.empty);
      gl.uniform2fv(shader['panel[0]'],a.mask);
      gl.drawArrays(gl.TRIANGLE_FAN,0,a.mask.length/2);
      if(culling)gl.enable(gl.CULL_FACE);
      gl.colorMask(true,true,true,true);gl.stencilFunc(gl.EQUAL,1,255);gl.stencilOp(gl.KEEP,gl.KEEP,gl.KEEP);
      engine.skyPass(engine.sky,{forward:f,right:r,up:u},sx,sy);
      const proj=perspective(2*Math.atan(sy),sx/sy,.18,112);proj[0]*=-1;
      const vp=multiply(proj,lookAt(eye,f.map((x,i)=>x+eye[i]),u));
      engine.setupScene(vp,eye,car,time,!!engine.envMap);
      gl.uniform1f(q.wetEnabled,0);
      gl.frontFace(gl.CW);
      engine.drawEnvironment(engine.planes(vp));
      this.traffic(engine,a,(mesh,m)=>{gl.uniformMatrix4fv(q.model,false,m);engine.draw(mesh)});
      gl.frontFace(gl.CCW);
    }
    gl.disable(gl.STENCIL_TEST);gl.disable(gl.SCISSOR_TEST);gl.activeTexture(gl.TEXTURE0);gl.viewport(0,0,w,h);
  }
  // Filter tiny static details once per streamed batch. Retain road markings,
  // building silhouettes, vegetation, lamp geometry and the real depth order.
  backdrop(mesh,s){
    const coarse=this.coarse??=new WeakMap(),groups=[];
    for(const part of mesh){
      if(part.max[0]<s.eye[0]-74||part.min[0]>s.eye[0]+74||part.max[2]<s.eye[2]-74||part.min[2]>s.eye[2]+74)continue;
      let group=coarse.get(part);
      if(!group){
        const d=part.data,keep=[];
        for(let i=0;i<d.length;i+=30){
          const ax=d[i+10]-d[i],ay=d[i+11]-d[i+1],az=d[i+12]-d[i+2];
          const bx=d[i+20]-d[i],by=d[i+21]-d[i+1],bz=d[i+22]-d[i+2];
          const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx;
          const area=x*x+y*y+z*z;
          if(d[i+9]===16||area<((part.road||d[i+9]===17)?.045:1.44))continue;
          keep.push(i);
        }
        const data=new Float32Array(keep.length*30);
        for(let k=0;k<keep.length;k++)data.set(d.subarray(keep[k],keep[k]+30),30*k);
        group={min:part.min,max:part.max,data};coarse.set(part,group);
      }
      if(group.data.length)groups.push(group);
    }
    return groups;
  }
  // Flat irradiance is sufficient for a mirror texel. Keep lamp materials
  // emissive, depth-test moving triangles, and skip expensive road shader work.
  mirrorShade(v,d,k,mat){
    if(mat>=17)return SoftwareRenderer.prototype.shade.call(this,v,d,k,mat);
    const L=this.light,ex=this.cycle.exposure;
    const light=.58+.13*v[7]+.37*Math.abs(v[6]*L[0]+v[7]*L[1]+v[8]*L[2]);
    const paint=mat===1&&this.paint;
    for(let j=0;j<3;j++)v[9+j]=255*light*ex[j]*(paint?paint[j]:d[k+6+j]);
  }
  mirrorTriangle(a,b,c){SoftwareRenderer.prototype.triangle.call(this,a,b,c,0)}
  vehicle(s,mesh,m){
    const dx=m[12]-s.eye[0],dy=m[13]-s.eye[1],dz=m[14]-s.eye[2];
    const depth=dx*s.f[0]+dy*s.f[1]+dz*s.f[2];
    if(depth<3.25){s.drawMesh(mesh,m);return}
    // Fold the view into each body/wheel transform before rasterization.
    // Reject sub-pixel triangles before normals, material and lamp work.
    const axis=v=>[v[0]*m[0]+v[1]*m[1]+v[2]*m[2],v[0]*m[4]+v[1]*m[5]+v[2]*m[6],
      v[0]*m[8]+v[1]*m[9]+v[2]*m[10],v[0]*dx+v[1]*dy+v[2]*dz];
    const f=axis(s.f),u=axis(s.u),r=axis(s.r),light=axis(s.light),ex=s.cycle.exposure;
    const points=this.points??=Array.from({length:3},()=>new Float64Array(12));
    const [a,b,c]=points;
    for(const g of mesh){
      const d=g.data;
      for(let i=0;i<d.length;i+=30){
        for(let j=0;j<3;j++){
          const v=points[j],k=i+j*10,x=d[k],y=d[k+1],z=d[k+2];
          v[0]=r[0]*x+r[1]*y+r[2]*z+r[3];
          v[1]=u[0]*x+u[1]*y+u[2]*z+u[3];
          v[2]=f[0]*x+f[1]*y+f[2]*z+f[3];
        }
        if(a[2]<=.18||b[2]<=.18||c[2]<=.18)continue;
        const det=(b[0]*a[2]-a[0]*b[2])*(c[1]*a[2]-a[1]*c[2])-
          (c[0]*a[2]-a[0]*c[2])*(b[1]*a[2]-a[1]*b[2]);
        if(Math.abs(det)*s.focal*s.focal<.12*a[2]*a[2]*b[2]*c[2])continue;
        const mat=d[i+9],nx=d[i+3],ny=d[i+4],nz=d[i+5];
        if(mat>=17){
          for(let j=0;j<3;j++){
            a[j+3]=m[j]*d[i]+m[j+4]*d[i+1]+m[j+8]*d[i+2]+m[j+12];
            a[j+6]=m[j]*nx+m[j+4]*ny+m[j+8]*nz;
          }
          s.shade(a,d,i,mat);
        }else{
          const l=255*(.51+.53*Math.abs(light[0]*nx+light[1]*ny+light[2]*nz));
          const paint=mat===1&&s.paint;
          for(let j=0;j<3;j++)a[9+j]=l*ex[j]*(paint?paint[j]:d[i+6+j]);
        }
        s.triangle(a,b,c,0);
      }
    }
  }
  cpu(engine,a,i){
    let b=this.buffers[i];
    if(!b||b.host!==engine||b.viewport.height!==Math.round(b.viewport.width*a.sy/a.sx)){
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      const width=canvas.width=i===1?192:120,height=canvas.height=Math.round(width*a.sy/a.sx);
      const img=ctx.createImageData(width,height),scene=Object.create(SoftwareRenderer.prototype);
      const viewport={width,height,img,vertices:[new Float64Array(13),new Float64Array(13),new Float64Array(13)],color:new Uint32Array(img.data.buffer),depth:new Float32Array(width*height),
        shutter:{mask:false},drawingHero:0,film:null,inCabin:false,profile:{...engine.profile,far:72},
        shade:this.mirrorShade,triangle:this.mirrorTriangle};
      b=this.buffers[i]={canvas,ctx,scene,viewport,host:engine};
    }
    // Keep the main renderer out of the prototype chain. All mutable
    // drawing buffers are private, while the mesh, sky and light resources
    // are shared by reference and refreshed after stream changes.
    const s=Object.assign(b.scene,engine,b.viewport),{width:w,height:h}=s,{f,r,u}=a;
    Object.assign(s,a,{focal:w/(2*a.sx),view:{eye:a.eye,right:r,up:u,forward:f,fov:2*Math.atan(a.sy)}});
    const backdrop=b.background;
    // Reuse only stationary scenery. Dynamic cars and their signals are
    // re-projected against the cached depths on every single display frame.
    const still=backdrop&&engine.time>=backdrop.time&&engine.time-backdrop.time<.25&&
      Vec.dot(backdrop.f,f)>.999995&&Vec.dot(backdrop.u,u)>.999995&&
      Math.abs(backdrop.eye[0]-a.eye[0])+Math.abs(backdrop.eye[2]-a.eye[2])<.055&&
      Math.abs(backdrop.eye[1]-a.eye[1])<.013;
    if(still){s.depth.set(backdrop.depth);s.color.set(backdrop.color)}
    else{
      s.depth.fill(0);s.paint=null;s.signals=0;s.reverseLight=false;s.running=0;s.braking=0;
      if(s.japanStream)s.drawMesh(this.backdrop(s.japanStream.opaque,s),null);
      s.drawMesh(this.backdrop(s.japanStream?.ground||s.world,s),null);
      for(let y=0;y<h;y++){
        const dy=(h*.5-y)/s.focal;
        for(let x=0;x<w;x++){
          if(s.depth[y*w+x])continue;
          const dx=(x-w*.5)/s.focal,k=1/Math.sqrt(1+dx*dx+dy*dy);
          s.color[y*w+x]=s.skyColor((f[0]+r[0]*dx+u[0]*dy)*k,(f[1]+r[1]*dx+u[1]*dy)*k,(f[2]+r[2]*dx+u[2]*dy)*k);
        }
      }
      const cache=b.background??={depth:new Float32Array(w*h),color:new Uint32Array(w*h)};
      cache.depth.set(s.depth);cache.color.set(s.color);cache.eye=a.eye;cache.f=f;cache.u=u;cache.time=engine.time;
    }
    this.traffic(s,a,(mesh,m)=>this.vehicle(s,mesh,m));
    b.ctx.putImageData(s.img,0,0);return b.canvas;
  }
  draw(ctx,w,h,engine,p,v){
    if((v.mode!==4&&v.mode!==6)||v.bank?.cut)return;
    if(!engine.gl)for(const a of this.mirrors){
      const x=a.X*w,y=a.Y*h,d=a.W*w,b=a.H*h;
      ctx.save();ctx.beginPath();
      for(let i=0;i<a.mask.length;i+=2){
        const px=x+(a.mask[i]+1)*.5*d,py=y+(1-a.mask[i+1])*.5*b;
        if(i)ctx.lineTo(px,py);else ctx.moveTo(px,py);
      }
      ctx.closePath();ctx.clip();ctx.drawImage(this.cpu(engine,a,a.side+1),x,y,d,b);ctx.restore();
    }
    if(v.mode===4){
      ctx.save();
      if(p.model!=='supra'&&v.headYaw)ctx.translate(h*.5*Math.tan(v.headYaw)/Math.tan(v.fov*.5),0);
      this.driver(ctx,w,h,p,engine);
      ctx.restore();
    }
  }

  driver(ctx,w,h,p,engine){
    const supra=p.model==='supra',shiftSide=p.model==='vermilion'?-1:1;
    const a=p.driverAngle??this.angle;
    const rim=(theta,r=1)=>{
      const x=r*Math.cos(theta+a),y=r*Math.sin(theta+a);
      if(supra)return this.project([-.34+.164*x,.785+.1546*y,-.04472-.0547*y]);
      const k=h*.269/(1+y*.067);
      return [w*.5+x*k,h*.992-y*k,k/.164];
    };
    const centre=rim(0,0);
    const [knobX,knobY]=supra?this.project(Windshield.transform(
      SupraAsset.selectorMatrix(p.selectorPose??this.lever),[0,.0974,-.0053])):[0,0];
    ctx.save();ctx.lineJoin=ctx.lineCap='round';
    const day=engine.cycle.day,occlusion=engine.gl?1:engine.shadowAt(p.x,p.heave+1,p.z);
    const lit=day*occlusion;
    const seam=lit>.52?'#db733f':lit>.26?'#ba5128':'#943d27';
    const stroke=(colour,width,pts)=>{
      ctx.strokeStyle=colour;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(...pts[0]);
      for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);ctx.stroke();
    };
    const grad=(x0,y0,x1,y1,colors)=>{
      const g=ctx.createLinearGradient(x0,y0,x1,y1);
      colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));return g;
    };
    const box=(x,y,width,height,r,col)=>{
      ctx.fillStyle=col;ctx.beginPath();ctx.roundRect(x,y,width,height,r);ctx.fill();
    };
    if(!supra){
      const arc=[];
      for(let j=0;j<=96;j++)arc.push(rim(j*Math.PI/48).slice(0,2));
      const leather=grad(0,h*.72,0,h,['#30353a','#0a0c10','#181a1d']);
      stroke('#090a0d',h*.046,arc);stroke(leather,h*.039,arc);
      stroke('#464444',h*.0017,arc);
      for(const t of [0,Math.PI,1.5*Math.PI]){
        const pts=[centre.slice(0,2),rim(t,.95).slice(0,2)];
        stroke('#080a0d',.045*h,pts);stroke('#40444b',.026*h,pts);stroke('#161b22',.018*h,pts);
      }
      stroke('#e66f39',.011*h,[rim(1.571,.933).slice(0,2),rim(1.571,1.067).slice(0,2)]);
      ctx.save();ctx.translate(...centre.slice(0,2));ctx.rotate(-a);ctx.scale(h,h);
      box(-.083,-.064,.166,.126,.056,'#3f454a');box(-.078,-.061,.156,.12,.053,'#161b20');
      stroke('#eb7946',.006,[[-.025,.007],[-.008,-.01],[.009,.007],[.026,-.01]]);
      ctx.restore();
    }
    // Project both grip anchors through the same hub axis as the 3D wheel.
    // The wrist follows a curved reach while the fingertips close around the knob.
    for(const side of [-shiftSide,shiftSide]){
      const t=side===shiftSide?this.reach:0;
      const angle=side>0?.32:Math.PI-.32;
      const [px,py,scale]=rim(angle);
      const x=px+(knobX-px)*t,y=py+(knobY-py)*t-h*.27*t*(1-t);
      const size=Math.min(h*.185,scale*.097)*(1-.14*t);
      const tilt=(-a+side*.16)*(1-t)-side*.28*t;
      const wristX=x+size*(side*.18*Math.cos(tilt)-.47*Math.sin(tilt)),wristY=y+size*(side*.18*Math.sin(tilt)+.47*Math.cos(tilt));
      const elbow=[w*.5+side*.42*h,1.20*h];
      const dx=elbow[0]-wristX,dy=elbow[1]-wristY,len=Math.hypot(dx,dy)||1;
      ctx.save();ctx.translate(wristX,wristY);ctx.rotate(-Math.atan2(dx,dy));ctx.scale(size,size);
      const sleeve=grad(-.41,0,.39,0,['#0b0e12','#232a32','#161a20','#07090c']);
      const L=len/size;
      ctx.beginPath();ctx.moveTo(-.31,-.19);ctx.lineTo(-.55,L);ctx.lineTo(.55,L);ctx.lineTo(.31,-.19);
      ctx.fillStyle=sleeve;ctx.fill();
      stroke('#353941',.017,[[side*.22,.06],[side*.32,L]]);
      stroke('#a84725',.023,[[side*.25,.06],[side*.375,L]]);
      ctx.restore();
      ctx.save();ctx.translate(x,y);ctx.rotate(tilt);ctx.scale(size*side,size);
      const inner=grad(-.33,0,.47,0,['#121822','rgb('+Math.round(33+31*lit)+','+Math.round(40+29*lit)+','+Math.round(53+21*lit)+')','#1e252f','#080b11']);
      box(-.179,.185,.684,.54,.115,'#0a0c10');box(-.154,.36,.63,.25,.061,inner);
      stroke('#ac4b2e',.034,[[-.125,.492],[.43,.492]]);
      const curl=.105*Math.sin(t*Math.PI);
      for(let j=3;j>=0;j--){
        const by=-.31+j*.148,tip=-.19+Math.abs(j-1)*.034-curl;
        const knuckle=[[tip,by+.016],[tip+.096,by-.048],[.198-j*.013,by-.027],[.313-j*.009,by+.081]];
        stroke('#080b10',.182,knuckle);stroke(inner,.153,knuckle);stroke('#4b535a',.014,knuckle.slice(1,3));
      }
      box(-.102,-.26,.561,.689,.21,inner);
      stroke('#090c11',.196,[[.091,.264],[-.09,.044],[-.26,-.052],[-.283,-.166]]);
      stroke('#2b313a',.154,[[.091,.264],[-.09,.044],[-.26,-.052],[-.283,-.166]]);
      stroke('#515963',.013,[[.065,.257],[-.112,.068],[-.24,-.025]]);
      stroke('#0f131b',.058,[[.001,-.172],[.075,-.09],[.323,-.082],[.39,-.03]]);
      stroke(seam,.024,[[.008,-.182],[.079,-.104],[.322,-.096],[.395,-.036]]);
      for(let j=0;j<3;j++)stroke('#767d80',.014,[[.159+j*.055,.086],[.101+j*.055,.168]]);
      ctx.restore();
    }
    ctx.restore();
  }
}
