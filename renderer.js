/* Batch static geometry by location, cache the moving sky and sample the actual
   streets around the car in a second cubemap for bodywork and glass. */
const driveGraphicsProfiles = {
  smooth:   {width:1280,height:720, shadow:768,  shadowStep:38,envSize:40,  envStep:75, wetScale:.23,far:620,traffic:135,cpuPixels:160000,cpuScale:.49},
  standard: {width:1920,height:1080,shadow:1536, shadowStep:24,envSize:96,  envStep:50,wetScale:.32,far:790,traffic:205,cpuPixels:260000,cpuScale:.58},
  ultra:    {width:3840,height:2160,shadow:2048, shadowStep:15,envSize:192, envStep:28,wetScale:.40,far:980,traffic:260,cpuPixels:405000,cpuScale:.72}
};
const driveWeatherIds={summer:0,rain:1,winter:2};
// Periodic 3D value noise. Upload once, then let hardware trilinear filtering
// sample the volume at the native sky pixel density.
function driveCloudVolume(){
  const size=48,out=new Uint8Array(size**3);
  let seed=7141;
  for(const [cells,weight] of [[6,.53],[12,.29],[24,.18]]){
    const grid=Uint8Array.from({length:cells**3},()=>((seed=Math.imul(1664525,seed)+1013904223)>>>24));
    const at=(x,y,z)=>grid[(z%cells*cells+y%cells)*cells+x%cells];
    const blend=(a,b,t)=>a+(b-a)*t*t*(3-2*t);
    let k=0;
    for(let iz=0;iz<size;iz++)for(let iy=0;iy<size;iy++)for(let ix=0;ix<size;ix++){
      const u=ix*cells/size,v=iy*cells/size,w=iz*cells/size;
      const x=u|0,y=v|0,z=w|0;
      const row=(j,l)=>blend(at(x,j,l),at(x+1,j,l),u-x);
      const plane=l=>blend(row(y,l),row(y+1,l),v-y);
      out[k++]+=Math.round(weight*blend(plane(z),plane(z+1),w-z));
    }
  }
  return out;
}
function driveRenderSize(width,height,profile,maxWidth,maxHeight){
  const portrait=height>width;
  const capX=Math.min(maxWidth,portrait?profile.height:profile.width);
  const capY=Math.min(maxHeight,portrait?profile.width:profile.height);
  const scale=Math.min(capX/Math.max(1,width),capY/Math.max(1,height));
  return [Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale))];
}
// Cache road centerline distances once so tire paths curve with both maps' roads.
function driveSnowLanes(scene){
  const bounds=scene.bounds,margin=16,range=16;
  const left=bounds.minX-margin,top=bounds.minZ-margin;
  const spanX=bounds.maxX+margin-left,spanZ=bounds.maxZ+margin-top;
  const cell=Math.max(.38,spanX/2048,spanZ/2048);
  const width=Math.ceil(spanX/cell),height=Math.ceil(spanZ/cell);
  const data=new Uint8Array(width*height);data.fill(255);
  for(const line of scene.segments){
    const endX=line.x+line.len*line.dx,endZ=line.z+line.len*line.dz;
    const x0=Math.max(0,Math.floor((Math.min(line.x,endX)-range-left)/cell));
    const x1=Math.min(width-1,Math.ceil((Math.max(line.x,endX)+range-left)/cell));
    const z0=Math.max(0,Math.floor((Math.min(line.z,endZ)-range-top)/cell));
    const z1=Math.min(height-1,Math.ceil((Math.max(line.z,endZ)+range-top)/cell));
    for(let z=z0;z<=z1;z++){
      const dz=top+(z+.5)*cell-line.z;
      for(let x=x0;x<=x1;x++){
        const dx=left+(x+.5)*cell-line.x;
        const t=Math.max(0,Math.min(line.len,dx*line.dx+dz*line.dz));
        const d2=(dx-t*line.dx)**2+(dz-t*line.dz)**2;
        if(d2<range*range){const index=z*width+x;data[index]=Math.min(data[index],Math.round(Math.sqrt(d2)*(255/range)))}
      }
    }
  }
  return {width,height,cell,left,top,data,scale:[left,top,1/(width*cell),1/(height*cell)]};
}
class Renderer {
  constructor(canvas){
    this.canvas=canvas;
    const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,stencil:true,powerPreference:'high-performance'});
    if(!gl)throw new Error('This game needs WebGL 2. Enable graphics acceleration in your browser and reload.');
    this.gl=gl;
    const compile=(vs,fs,names)=>{
      const p=gl.createProgram();
      for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
        const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p,s);gl.deleteShader(s);
      }
      gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
      return {p,...Object.fromEntries(names.split(' ').map(n=>[n,gl.getUniformLocation(p,n)]))};
    };
    this.compile=compile;
    this.surface=compile(vertexSource,fragmentSource,'vp model lightVP eye time brake skyTex reflections dynamicEnv shadows carPos wetScene wetEnabled gust finishPaint rearSignal lampPose viewport reflectedPass weather roadGrid roadTex coastal sunVector keyLight daylight warmth shadowPower motorMap nearMotor farMotor contactCount contacts[0] beamCount beams[0] volumes[0] casterCount playerMask coatState runoff filmDetail filmGravity pane clearArc[0] probeVolume probeOrigin probePitch japanActive roadLevel signAtlas micro detailMap head headPitch lampRig signalSide tailOffset street climate stopLight localLamp lamps[0] lampCount lodFade supraTex supraRect[0] supraReady');
    this.signAtlas=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,this.signAtlas);
    const signs=JapanSigns.pixels();
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,signs.width,signs.height,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(signs.data.buffer));
    gl.generateMipmap(gl.TEXTURE_2D);
    this.probeTexture=gl.createTexture();
    gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_3D,this.probeTexture);
    gl.texImage3D(gl.TEXTURE_3D,0,gl.RGBA16F,1,1,1,0,gl.RGBA,gl.FLOAT,null);
    for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_3D,key,gl.LINEAR);
    for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(gl.TEXTURE_3D,key,gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    this.depth=compile(shadowVertex,shadowFragment,'vp model');
    this.atmo=compile(skyVertex,atmosphereSource,'forward right up scale cloudPlateTex weather sunVector daylight warmth precipitation cloudTime');
    this.sky=compile(skyVertex,skySampleSource,'forward right up scale skyTex liveSun transmission skyMotion cloudNoise cloudSteps');
    this.skyPanorama=compile(skyVertex,JapanSky.fragment,'forward right up scale japanSkyTex');
    this.japanTexture=gl.createTexture();
    this.empty=gl.createVertexArray();
    this.cubeFbo=gl.createFramebuffer();this.depthFbo=gl.createFramebuffer();
    this.cubeDepth=gl.createRenderbuffer();
    this.shadowMap=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.shadowMap);
    for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL]])gl.texParameteri(gl.TEXTURE_2D,k,v);
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.depthFbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.shadowMap,0);
    gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
    this.wetFbo=gl.createFramebuffer();this.wetDepth=gl.createRenderbuffer();this.wetMap=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,this.wetMap);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    for(const [key,val] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,key,val);
    this.cycle=daylightAt(0);this.skySize=384;this.skyMap=this.makeCube(this.skySize);this.envMap=null;
    this.lightVP=identity;this.shadowCenter=null;this.envCenter=null;
    this.volumeTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_3D,this.volumeTexture);
    gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,48,48,48,0,gl.RED,gl.UNSIGNED_BYTE,driveCloudVolume());
    gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    this.cloudTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.cloudTexture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,160,96,0,gl.RGB,gl.UNSIGNED_BYTE,cloudPlate);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.enable(gl.DEPTH_TEST);
    const viewportLimit=gl.getParameter(gl.MAX_VIEWPORT_DIMS),renderLimit=gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    this.maxWidth=Math.min(viewportLimit[0],renderLimit);this.maxHeight=Math.min(viewportLimit[1],renderLimit);
    this.maxTexture=gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.optics=new DriveOptics(this);
    this.profile=null;this.quality='standard';this.weather='summer';this.map='solana';this.fps=60;
  }
  configure(options={}){
    const {quality=this.quality,weather=this.weather,map=this.map,fps=this.fps}=options;
    const gl=this.gl,profile=driveGraphicsProfiles[quality]||driveGraphicsProfiles.standard;
    const first=!this.profile,changeWeather=weather!==this.weather;
    const fx=WeatherGraphics.prefs,reflectChanged=fx.reflection!==this.reflectQuality;
    this.locked=fx.fixed;this.reflectQuality=fx.reflection;
    if(first||profile!==this.profile||fps!==this.fps||this.locked){
      this.resolution=1;this.samples=[];this.goodWindows=0;
    }
    if(first||profile!==this.profile||reflectChanged){
      this.shadowSize=Math.min(profile.shadow,this.maxTexture,this.maxWidth,this.maxHeight);
      gl.bindTexture(gl.TEXTURE_2D,this.shadowMap);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,this.shadowSize,this.shadowSize,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
      if(this.envMap)gl.deleteTexture(this.envMap);
      this.envCenter=null;
      this.envSize=Math.round(profile.envSize*[.67,1,1.5,2][fx.reflection]);this.envMap=this.envSize?this.makeCube(this.envSize):null;
      if(this.envSize){
        gl.bindRenderbuffer(gl.RENDERBUFFER,this.cubeDepth);
        gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,this.envSize,this.envSize);
      }
    }
    if(first||changeWeather||this.profile!==profile||this.map!==map)this.invalidateWorld();
    this.profile=profile;this.quality=quality;this.weather=weather;this.map=map;this.fps=fps;
    if(first||changeWeather)this.skyKey=null;
  }
  invalidateWorld(){this.shadowCenter=null;this.envCenter=null;this.snowScene=null}
  releaseMesh(mesh){
    for(const part of mesh||[]){if(part.query)this.gl.deleteQuery(part.query);if(part.sub)this.gl.deleteVertexArray(part.sub);this.gl.deleteVertexArray(part.vao);this.gl.deleteBuffer(part.buffer);if(part.index)this.gl.deleteBuffer(part.index)}
  }
  upload(builder){
    const gl=this.gl, result=[];
    for(const group of builder.batches.values()){
      const data=group.data instanceof Float32Array?group.data:new Float32Array(group.data);const vao=gl.createVertexArray();gl.bindVertexArray(vao);
      const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      for(const [i,size,offset] of [[0,3,0],[1,3,12],[2,4,24]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,40,offset)}
      result.push({vao,buffer,road:group.road,count:data.length/10,min:group.min,max:group.max});
    }
    builder.batches.clear();return result;
  }
  makeCube(size){
    const gl=this.gl, tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_CUBE_MAP,tex);
    for(let i=0;i<6;i++)gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,gl.RGBA8,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    for(const [key,val] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_R,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_CUBE_MAP,key,val);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);return tex;
  }
  basis(forward,upHint){
    const right=Vec.unit(Vec.cross(forward,upHint));return {forward,right,up:Vec.cross(right,forward)};
  }
  skyPass(program,basis,sx,sy,primary=false){
    const gl=this.gl;gl.disable(gl.DEPTH_TEST);gl.useProgram(program.p);gl.bindVertexArray(this.empty);
    for(const n of ['forward','right','up'])gl.uniform3fv(program[n],basis[n]);
    gl.uniform2f(program.scale,sx,sy);
    if(program.cloudTime)gl.uniform1f(program.cloudTime,this.renderTime||0);
    if(program.skyMotion){
      const steps=[3,6,10,14][WeatherGraphics.prefs.cloud];
      const budget=primary?(this.resolution<.61?4:this.quality==='smooth'?6:14):4;
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_3D,this.volumeTexture);
      gl.uniform1i(program.cloudNoise,1);gl.uniform1i(program.cloudSteps,Math.min(steps,budget));
      const night=1-lightRamp(.01,.34,this.cycle.day);
      const strength=this.japanClimate?.aurora??(this.map==='summit'?.9:0);
      gl.uniform2f(program.skyMotion,this.renderTime||0,night*strength*(1-lightRamp(.05,.77,this.effects.air.storm)));
    }
    if(program.cloudPlateTex){gl.uniform2f(program.precipitation,this.effects.air.rain,this.effects.air.snow);gl.uniform3fv(program.sunVector,this.cycle.sun);gl.uniform1f(program.daylight,this.cycle.day);gl.uniform1f(program.warmth,this.cycle.warm);gl.uniform1i(program.weather,driveWeatherIds[this.weather]||0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.cloudTexture);gl.uniform1i(program.cloudPlateTex,0)}
    if(program.skyTex){gl.uniform3fv(program.liveSun,this.cycle.sun);gl.uniform1f(program.transmission,1-this.effects.air.storm);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_CUBE_MAP,this.skyMap);gl.uniform1i(program.skyTex,0)}
    gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);
  }
  cubePass(texture,size,withDepth,draw){
    const gl=this.gl;
    const directions=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    const ups=[[0,-1,0],[0,-1,0],[0,0,1],[0,0,-1],[0,-1,0],[0,-1,0]];
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.cubeFbo);gl.viewport(0,0,size,size);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,withDepth?this.cubeDepth:null);
    for(let face=0;face<6;face++){
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_CUBE_MAP_POSITIVE_X+face,texture,0);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);draw(this.basis(directions[face],ups[face]));
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_CUBE_MAP,texture);gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  }
  japanSkyPass(cycle){
    this.panorama??=new JapanSky.Panorama(true);
    if(!this.panorama.update(this.japanClimate,cycle))return;
    const gl=this.gl,m=this.panorama.current,q=this.skyPanorama;
    gl.useProgram(q.p);gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,this.japanTexture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,m.w,m.h,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(m.bytes.buffer));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.uniform1i(q.japanSkyTex,0);
    this.cubePass(this.skyMap,this.skySize,false,b=>this.skyPass(q,b,1,1));
  }
  makeSky(){this.cubePass(this.skyMap,this.skySize,false,b=>this.skyPass(this.atmo,b,1,1))}
  // AABB testing with unnormalized clip planes avoids allocating clip-space corners.
  planes(m){
    return [0,1,2].flatMap(i=>[-1,1].map(s=>[m[3]+s*m[i],m[7]+s*m[4+i],m[11]+s*m[8+i],m[15]+s*m[12+i]]));
  }
  draw(mesh,planes=null){
    const gl=this.gl;
    for(const part of mesh){
      if(planes&&planes.some(([a,b,c,d])=>a*(a>0?part.max[0]:part.min[0])+b*(b>0?part.max[1]:part.min[1])+c*(c>0?part.max[2]:part.min[2])+d<0))continue;
      if(this.mainView&&planes){
        if(this.optics.occluded(part,this))continue;
        if(part.road){
          const [x,,z]=this.mainView.eye;
          const dx=Math.max(0,part.min[0]-x,x-part.max[0]),dz=Math.max(0,part.min[2]-z,z-part.max[2]);
          if(dx*dx+dz*dz<45*45){
            const div=this.resolution<.64?8:this.quality==='ultra'?32:this.quality==='standard'?20:10;
            this.optics.tessellate(part,this.surface,div);continue;
          }
        }
        if(part.fade)gl.uniform1f(this.surface.lodFade,part.fade);
      }
      gl.bindVertexArray(part.vao);
      if(part.index)gl.drawElements(gl.TRIANGLES,part.count,gl.UNSIGNED_SHORT,0);
      else gl.drawArrays(gl.TRIANGLES,0,part.count);
      if(this.mainView&&planes&&part.fade)gl.uniform1f(this.surface.lodFade,0);
    }
  }
  drawEnvironment(planes,includeLandmark=true){
    this.draw(this.japanStream?.ground||this.world,planes);
    if(this.japanStream)this.draw(this.japanStream.opaque,planes);
    if(includeLandmark&&this.map==='solana'&&this.landmarkProxy)this.draw(this.landmarkProxy,planes);
  }
  showMeridian(eye,planes){
    if(this.map!=='solana'||!this.landmarkProxy)return false;
    const range=this.quality==='ultra'?155:this.quality==='smooth'?65:110;
    if(Math.hypot(eye[0]-23.8,eye[2]-30.3)>range)return false;
    // A conservative sphere includes the parapets, steps and canopy.
    return !planes.some(([a,b,c,d])=>a*23.8+b*6.5+c*30.3+d < -19*Math.hypot(a,b,c));
  }
  // Dynamic casters have separate depth storage. Reusing a static map for
  // moving cars would leave stale shadows between scenery refreshes.
  vehicleShadows(car){
    const gl=this.gl,q=this.depth;
    const size=Math.min(this.maxTexture>>1,this.quality==='ultra'?1536:this.quality==='standard'?1024:640);
    if(!this.motorMap){
      this.motorMap=gl.createTexture();this.motorFbo=gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D,this.motorMap);
      for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL]])gl.texParameteri(gl.TEXTURE_2D,k,v);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.motorFbo);
    if(this.motorSize!==size){
      this.motorSize=size;
      gl.bindTexture(gl.TEXTURE_2D,this.motorMap);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,size,2*size,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.motorMap,0);
      gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
    }
    gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(q.p);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.4,3);
    const center=[car.x,car.heave+.62,car.z];
    const view=lookAt(center.map((x,i)=>x+this.cycle.light[i]*150),center);
    const send=(mesh,m)=>{gl.uniformMatrix4fv(q.model,false,m);this.draw(mesh)};
    for(let pass=0;pass<2;pass++){
      const w=pass?95:12;
      const mat=multiply(new Float32Array([1/w,0,0,0,0,1/w,0,0,0,0,-2/300,0,0,0,-1,1]),view);
      if(pass)this.farMotor=mat;else this.nearMotor=mat;
      gl.viewport(0,pass*size,size,size);
      gl.uniformMatrix4fv(q.vp,false,mat);
      if(this.cycle.shadow<.002)continue;
      for(const o of this.fleet.cars){
        if(o.dist>w+6)break;
        if(pass&&o.dist<5)continue;
        this.fleet.cast(o,send,!pass&&o.driver);
      }
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  // Depth-tested emissive cores remain legible below the mesh pixel size.
  bulbs(vp,h){
    const gl=this.gl,b=this.fleet;if(!b.nLights)return;
    if(!this.bulb){
      this.bulb=this.compile(bulbVertex,bulbFragment,'vp focal');
      this.bulbBuffer=gl.createBuffer();this.bulbVAO=gl.createVertexArray();
      gl.bindVertexArray(this.bulbVAO);gl.bindBuffer(gl.ARRAY_BUFFER,this.bulbBuffer);
      gl.bufferData(gl.ARRAY_BUFFER,b.points.byteLength,gl.DYNAMIC_DRAW);
      for(const i of [0,1,2]){
        gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,[3,4,1][i],gl.FLOAT,false,32,[0,12,28][i]);
      }
    }
    const q=this.bulb;
    gl.useProgram(q.p);gl.bindVertexArray(this.bulbVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.bulbBuffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,b.points);
    gl.uniformMatrix4fv(q.vp,false,vp);gl.uniform1f(q.focal,h/(2*Math.tan(this.mainView.fov/2)));
    gl.enable(gl.DEPTH_TEST);gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
    gl.drawArrays(gl.POINTS,0,b.nLights);
    gl.disable(gl.BLEND);gl.depthMask(true);
  }
  updateShadows(car){
    const gl=this.gl, q=this.depth,center=[car.x,6+(car.heave||0),car.z];
    const pos=center.map((v,i)=>v+this.cycle.light[i]*205);
    const ortho=new Float32Array([1/94,0,0,0,0,1/94,0,0,0,0,-2/440,0,0,0,-1,1]);
    this.lightVP=multiply(ortho,lookAt(pos,center));
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.depthFbo);gl.viewport(0,0,this.shadowSize,this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.useProgram(q.p);gl.uniformMatrix4fv(q.vp,false,this.lightVP);
    gl.uniformMatrix4fv(q.model,false,identity);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.1,2);
    this.drawEnvironment(this.planes(this.lightVP));gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);this.shadowCenter=[car.x,car.z];
  }
  setupScene(vp,eye,car,time,env){
    const gl=this.gl,q=this.surface;gl.useProgram(q.p);
    for(const [loc,mat] of [[q.vp,vp],[q.model,identity],[q.lightVP,this.lightVP]])gl.uniformMatrix4fv(loc,false,mat);
    const {lights,air,pose}=this.effects;
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D,this.supraMaps?.texture||this.signAtlas);
    gl.uniform1i(q.supraTex,8);gl.uniform1i(q.supraReady,this.supraMaps?1:0);
    if(this.supraMaps)gl.uniform4fv(q['supraRect[0]'],this.supraMaps.rects);
    gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,this.optics.detail);gl.uniform1i(q.detailMap,7);
    gl.uniform4f(q.finishPaint,0,0,0,0);gl.uniform2f(q.rearSignal,0,0);
    gl.uniform3f(q.gust,air.windX,air.windZ,time);
    gl.uniform1f(q.street,lights.lamps);gl.uniform1f(q.head,lights.head);gl.uniform1f(q.headPitch,pose.pitch);
    const rig=this.fleet;
    gl.uniform4f(q.lampRig,rig.lampWidth,rig.lampHeight,rig.nose,car.heave||0);
    gl.uniform1f(q.signalSide,rig.signal);gl.uniform1f(q.tailOffset,rig.rear);
    gl.uniform1f(q.stopLight,lights.brake);gl.uniform1f(q.localLamp,lights.lamps);
    gl.uniform4fv(q['lamps[0]'],lights.data);gl.uniform1i(q.lampCount,lights.count);
    gl.uniform4f(q.climate,air.rain,air.snow,air.wet,air.powder);
    gl.uniform1i(q.micro,0);gl.uniform1f(q.lodFade,0);
    gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,this.signAtlas);gl.uniform1i(q.signAtlas,6);
    gl.uniform1i(q.probeVolume,5);gl.uniform1i(q.japanActive,this.japanStream?1:0);
    gl.uniform1f(q.roadLevel,this.roadLevel);
    gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_3D,this.probeTexture);
    if(this.japanStream){
      const gi=this.japanStream.gi;
      gl.uniform3fv(q.probeOrigin,gi.origin);gl.uniform3fv(q.probePitch,gi.spacing);
      if(this.lastGI!==gi||this.probeRevision!==gi.revision){
        gl.texImage3D(gl.TEXTURE_3D,0,gl.RGBA16F,...gi.dimensions,0,gl.RGBA,gl.FLOAT,gi.data);
        this.lastGI=gi;this.probeRevision=gi.revision;
      }
    }
    gl.uniform1f(q.wetEnabled,0);gl.uniform1f(q.reflectedPass,0);gl.uniform1i(q.wetScene,3);
    gl.activeTexture(gl.TEXTURE0+3);gl.bindTexture(gl.TEXTURE_2D,this.cloudTexture);
    gl.uniform1i(q.weather,driveWeatherIds[this.weather]||0);gl.uniform1i(q.coastal,this.map==='solana'?1:0);
    gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,this.snowTex||this.cloudTexture);gl.uniform1i(q.roadTex,4);
    if(this.snowScene)gl.uniform4fv(q.roadGrid,this.snowScale);
    gl.uniform3fv(q.sunVector,this.cycle.sun);gl.uniform3fv(q.keyLight,this.cycle.light);
    gl.uniform1f(q.daylight,this.cycle.day);gl.uniform1f(q.warmth,this.cycle.warm);gl.uniform1f(q.shadowPower,this.cycle.shadow);
    gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D,this.motorMap);gl.uniform1i(q.motorMap,9);
    gl.uniformMatrix4fv(q.nearMotor,false,this.nearMotor);gl.uniformMatrix4fv(q.farMotor,false,this.farMotor);
    gl.uniform1i(q.contactCount,this.fleet.tires);gl.uniform4fv(q['contacts[0]'],this.fleet.contacts);
    gl.uniform1i(q.casterCount,this.fleet.casters);gl.uniform4fv(q['volumes[0]'],this.fleet.volumes);
    gl.uniform1i(q.beamCount,this.fleet.count);gl.uniform4fv(q['beams[0]'],this.fleet.beams);
    gl.uniform1f(q.playerMask,0);
    gl.uniform3fv(q.eye,eye);gl.uniform1f(q.time,time);gl.uniform1f(q.dynamicEnv,env?1:0);
    gl.uniform3f(q.carPos,car.x,car.yaw,car.z);gl.uniform1f(q.brake,0);
    for(const [i,loc,target,texture] of [[0,q.skyTex,gl.TEXTURE_CUBE_MAP,this.skyMap],[1,q.reflections,gl.TEXTURE_CUBE_MAP,env?this.envMap:this.skyMap],[2,q.shadows,gl.TEXTURE_2D,this.shadowMap]]){
      gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(target,texture);gl.uniform1i(loc,i);
    }
  }
  updateReflection(car,time){
    const gl=this.gl,eye=[car.x,1.25+(car.heave||0),car.z];
    this.cubePass(this.envMap,this.envSize,true,b=>{
      this.skyPass(this.sky,b,1,1);
      const {right:r,up:u,forward:f}=b;
      const view=new Float32Array([r[0],u[0],-f[0],0,r[1],u[1],-f[1],0,r[2],u[2],-f[2],0,-Vec.dot(r,eye),-Vec.dot(u,eye),Vec.dot(f,eye),1]);
      const vp=multiply(perspective(Math.PI/2,1,.4,390),view);
      this.setupScene(vp,eye,car,time,false);this.drawEnvironment(this.planes(vp));
    });this.envCenter=[car.x,car.z];
  }
  wetReflection(car,traffic,camera,time,w,h,friends){
    const gl=this.gl,q=this.surface;
    const scale=this.profile.wetScale*[.67,1,1.29,1.64][this.reflectQuality];
    const width=Math.max(32,Math.round(w*scale)),height=Math.max(24,Math.round(h*scale));
    if(width!==this.wetW||height!==this.wetH){
      this.wetW=width;this.wetH=height;gl.activeTexture(gl.TEXTURE0+3);gl.bindTexture(gl.TEXTURE_2D,this.wetMap);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.bindRenderbuffer(gl.RENDERBUFFER,this.wetDepth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,width,height);
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.wetFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.wetMap,0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.wetDepth);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.wetFbo);gl.viewport(0,0,width,height);gl.clear(gl.DEPTH_BUFFER_BIT);
    const flip=p=>[p[0],2*this.roadLevel-p[1],p[2]],eye=flip(camera.eye),f=Vec.unit(Vec.sub(flip(camera.target),eye));
    const hint=[-camera.up[0],camera.up[1],-camera.up[2]];
    const r=Vec.unit(Vec.cross(f,hint)),u=Vec.cross(r,f),tan=Math.tan(camera.fov*.5);
    this.skyPass(this.sky,{forward:f,right:r,up:u},tan*w/h,tan);
    const vp=multiply(perspective(camera.fov,w/h,.18,630),lookAt(eye,flip(camera.target),hint));
    this.setupScene(vp,eye,car,time,!!this.envMap);gl.uniform1f(q.reflectedPass,1);
    this.drawEnvironment(this.planes(vp));
    for(const v of traffic)if(Math.hypot(v.x-car.x,v.z-car.z)<100){
      this.setVehicleLights(v);gl.uniformMatrix4fv(q.model,false,v.renderPose);this.draw(this.vehicles[v.color]);
    }
    const object=(mesh,mat)=>{gl.uniformMatrix4fv(q.model,false,mat);this.draw(mesh)};
    drawFriends(this,friends,car,object);this.setVehicleLights(car,true);
    if(camera.mode!==3&&camera.mode!==4&&camera.mode!==6&&(!camera.bank?.cut||camera.mode<2))
      drawPlayerCar(this,car,object,car.model==='supra'?null:camera);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  prepareSnow(){
    const gl=this.gl,lanes=driveSnowLanes(world);
    if(!this.snowTex)this.snowTex=gl.createTexture();
    gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,this.snowTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,lanes.width,lanes.height,0,gl.RED,gl.UNSIGNED_BYTE,lanes.data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);
    for(const [key,value] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,key,value);
    this.snowScene=world;this.snowScale=lanes.scale;
  }
  setVehicleLights(v,local=false){
    const gl=this.gl,q=this.surface;
    gl.uniform1f(q.brake,v.braking?1:0);
    const paint=v.paint;gl.uniform3f(q.lampPose,v.x,v.yaw,v.z);
    if(paint)gl.uniform4f(q.finishPaint,paint[0],paint[1],paint[2],1);
    else gl.uniform4f(q.finishPaint,0,0,0,0);
    gl.uniform2f(q.rearSignal,v.reverse||v.power?.gear<0?1:0,v.indicator&&v.tick%270<136?v.indicator:0);
    gl.uniform1f(q.localLamp,local?this.effects.lights.head:v.parked?0:v.lights??this.effects.lights.lamps);
  }
  // Hysteresis avoids resizing on a single shader compile, GC or streamed block.
  // Account for a 60 Hz display even if a 120 Hz target was requested.
  adapt(dt){
    if(this.locked){this.resolution=1;return}
    if(!this.profile||dt<=0||dt>.30)return;
    this.samples.push(dt);
    if(this.samples.length<30)return;
    const sorted=this.samples.sort((a,b)=>a-b);
    const budget=Math.max(1/this.fps,Math.min(1/60,sorted[2]));
    const cost=sorted[20]/budget;this.samples=[];
    if(cost>1.16){
      this.resolution=Math.max(.44,this.resolution-(cost>1.65?.14:.07));this.goodWindows=0;
    }else if(cost<1.055){
      if(++this.goodWindows>=4){this.resolution=Math.min(1,this.resolution+.04);this.goodWindows=0}
    }else this.goodWindows=0;
  }
  frame(car,traffic,camera,gate,time,friends=[],cycle=daylightAt(time)){
    if(!this.profile)this.configure();
    const gl=this.gl,c=this.canvas,q=this.surface,profile=this.profile;
    this.cycle=cycle;
    this.fleet??=new Fleet();
    this.renderTime=time;
    this.fleet.prepare(this,car,traffic,friends,camera,time);
    this.roadLevel=world.terrainHeight?.(car.x,car.z)||0;
    if(this.japanClimate){this.japanSkyPass(cycle);this.skyKey=null}
    else {
      const skyKey=[cycle.skyKey,this.weather,Math.round(this.effects.air.rain*15),Math.round(this.effects.air.snow*15)].join('/');
      if(this.skyKey!==skyKey){this.makeSky();this.skyKey=skyKey}
    }
    if(this.shadowKey!==cycle.shadowKey){this.shadowCenter=null;this.shadowKey=cycle.shadowKey}
    if(this.reflectionKey!==cycle.shadowKey){this.envCenter=null;this.reflectionKey=cycle.shadowKey}
    if((this.japanStream||this.effects.air.powder>.015)&&this.snowScene!==world)this.prepareSnow();
    const [baseW,baseH]=driveRenderSize(c.clientWidth,c.clientHeight,profile,this.maxWidth,this.maxHeight);
    const width=Math.max(1,Math.round(baseW*this.resolution)),height=Math.max(1,Math.round(baseH*this.resolution));
    if(c.width!==width||c.height!==height){c.width=width;c.height=height}
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    if(!this.shadowCenter||Math.hypot(car.x-this.shadowCenter[0],car.z-this.shadowCenter[1])>profile.shadowStep*(this.resolution<.72?1.6:1))this.updateShadows(car);
    this.vehicleShadows(car);
    if(this.envMap&&(!this.envCenter||Math.hypot(car.x-this.envCenter[0],car.z-this.envCenter[1])>profile.envStep*[1.65,1,.8,.58][this.reflectQuality]*(this.resolution<.72?1.9:1)))this.updateReflection(car,time);
    const useWet=this.effects.air.wet>.025&&this.resolution>.53;
    if(useWet)this.wetReflection(car,traffic,camera,time,w,h,friends);
    this.optics.begin(w,h,this.quality,camera);
    const basis=camera,tan=Math.tan(camera.fov/2);
    this.skyPass(this.sky,basis,tan*w/h,tan,true);
    const vp=multiply(perspective(camera.fov,w/h,.18,profile.far),lookAt(camera.eye,camera.target,camera.up));
    this.setupScene(vp,camera.eye,car,time,!!this.envMap);
    gl.activeTexture(gl.TEXTURE0+3);gl.bindTexture(gl.TEXTURE_2D,this.wetMap);
    gl.uniform1f(q.wetEnabled,useWet?1:0);gl.uniform2f(q.viewport,w,h);
    const planes=this.planes(vp),meridian=this.showMeridian(camera.eye,planes);
    this.mainView=camera;this.drawEnvironment(planes,!meridian);
    const object=(mesh,mat)=>{gl.uniformMatrix4fv(q.model,false,mat);this.draw(mesh)};
    for(const v of traffic){
      if(Math.hypot(v.x-car.x,v.z-car.z)>profile.traffic)continue;
      this.setVehicleLights(v);object(this.vehicles[v.color],v.renderPose);
    }
    drawFriends(this,friends,car,object);
    if(gate)object(this.gate,modelMatrix(gate.x,.04+(gate.y||0),gate.z,gate.yaw));
    this.setVehicleLights(car,true);gl.uniform1f(q.playerMask,1);
    const film=this.effects.film,fx=WeatherGraphics.prefs;
    const inside=camera.mode===4||camera.mode===6;
    if(film?.active){
      gl.uniform4f(q.coatState,film.wet,film.snow,film.mud,film.dust);
      gl.uniform4f(q.runoff,film.lower,film.cross,film.flow,(car.heave||0)+(car.model==='supra'?0:.034));
      gl.uniform1f(q.filmGravity,film.fall);
      gl.uniform1fv(q['clearArc[0]'],this.effects.glass.clearArc);
      if(car.model==='supra')gl.uniform4f(q.pane,.882,.274,1.37,.32);
      else if(car.model==='vortex')gl.uniform4f(q.pane,.683,.40,.845,.11);
      else gl.uniform4f(q.pane,.789,.376,1.43,.31);
    }
    gl.uniform4f(q.filmDetail,fx.drops,fx.snow,fx.dirt,film?.active?Number(inside):-1);
    if(camera.mode!==3&&((camera.mode!==4&&camera.mode!==6)||car.model==='supra')&&(!camera.bank?.cut||camera.mode<2))
      drawPlayerCar(this,car,object,camera);
    gl.uniform4f(q.filmDetail,0,0,0,-1);
    Windshield.draw(this,car,camera,object);gl.uniform1f(q.playerMask,0);
    if(this.japanStream){
      gl.uniformMatrix4fv(q.model,false,identity);
      gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
      this.draw(this.japanStream.glass,planes);
      gl.depthMask(true);gl.disable(gl.BLEND);
    }
    if(meridian){
      this.meridian??=new MeridianGPU(gl,this.compile);
      this.meridian.render(this,vp,camera.eye);
    }
    this.bulbs(vp,h);
    this.mainView=null;this.optics.finish(this,car);
    this.effects.cabin?.gpu(this,car,w,h,time);
  }
}
