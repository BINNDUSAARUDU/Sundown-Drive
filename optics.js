'use strict';
// GPU-only material baking avoids a large download and generates seamless
// metre-scale height, aggregate, roughness and pore maps in one packed texture.
const materialBake=`#version 300 es
precision highp float;
in vec2 clip;
out vec4 pixel;
float grain(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787));
  a+=dot(a,a.yzx+19.19);
  return fract((a.x+a.y)*a.z);
}
float tile(vec2 st,float count){
  vec2 p=st*count,b=floor(p),u=fract(p);
  u=u*u*(3.-2.*u);
  return mix(mix(grain(mod(b,count)),grain(mod(b+vec2(1,0),count)),u.x),
    mix(grain(mod(b+vec2(0,1),count)),grain(mod(b+1.,count)),u.x),u.y);
}
void main(){
  vec2 st=clip*.5+.5;
  float grit=grain(floor(st*2048.)),small=tile(st,708.),medium=tile(st,210.);
  float binder=tile(st,41.),warp=tile(st,13.);
  float chips=smoothstep(.61,.86,small*.75+grit*.25);
  float aggregate=.28*grit+.35*small+.19*medium+.12*binder+.06*warp;
  float height=.39*binder+.31*medium+.14*warp+.16*small;
  float roughness=.22*small+.35*grit+.27*medium+.16*chips;
  float pores=smoothstep(.10,.44,medium*.46+small*.54)*.63+grit*.37;
  pixel=vec4(height,aggregate,roughness,pores);
}`;

// Integrate sunlight through the camera frustum, testing each sample against
// the moving shadow map. Use scene depth to stop the beam at the first surface.
const airScatter=skyHeader+`
uniform highp sampler2D depths;
uniform highp sampler2DShadow shadows;
uniform mat4 lightVP;
uniform vec3 eye,sun,carPos;
uniform float farZ,day,sunset,storm,head,level,pitch;
uniform int steps,lampCount;
uniform vec4 lamps[12];
void main(){
  vec2 uv=clip*.5+.5;
  float depth=texture(depths,uv).r;
  vec3 ray=forward+right*clip.x*scale.x+up*clip.y*scale.y;
  float reach=min(102.,length(ray)*(.18*farZ)/(farZ-(farZ-.18)*depth));
  ray=normalize(ray);
  float mu=max(0.,dot(ray,sun));
  float phase=.021+.185*pow(mu,11.)+.24*pow(mu,100.);
  float salt=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
  float stride=reach/float(steps),shaft=0.,headMist=0.;
  // Integrate the visible sky aperture toward the sun in the same
  // low-resolution volume as the world-space shadow samples. Fine branches
  // are too thin to occupy the static light map at road distances.
  float sunZ=dot(forward,sun);
  vec2 source=.5+.5*vec2(dot(right,sun),dot(up,sun))/(scale*max(.12,sunZ));
  float litAir=0.,support=0.;
  bool shafts=sunZ>.14&&sun.y>0.&&mu>.60&&reach>2.5;
  vec2 front=-vec2(sin(carPos.y),cos(carPos.y));
  vec2 side=vec2(-front.y,front.x);
  for(int i=0;i<16;i++){
    if(i>=steps)break;
    float distanceAlong=(float(i)+salt)*stride;
    vec3 point=eye+ray*distanceAlong;
    float fog=exp(-max(0.,point.y-level)*.054-distanceAlong*.009);
    if(sun.y>0.){
      vec3 q=(lightVP*vec4(point,1.)).xyz*.5+.5;
      float visible=1.;
      if(all(greaterThan(q,vec3(.001)))&&all(lessThan(q,vec3(.999))))
        visible=textureLod(shadows,q-vec3(0,0,.0004),0.);
      shaft+=visible*fog;
      if(shafts){
        float t=(float(i)+.45+.27*salt)/float(steps);
        vec2 at=mix(uv,source,t*.94);
        if(all(greaterThan(at,vec2(0.)))&&all(lessThan(at,vec2(1.)))){
          float z=textureLod(depths,at,0.).r;
          float clearAir=smoothstep(.9985,.99998,z);
          litAir+=clearAir*(1.-.52*t);
          support+=1.-.52*t;
        }
      }
    }
    if(head>.001){
      vec2 rel=point.xz-carPos.xz;
      float z=dot(front,rel)-2.,x=abs(dot(side,rel))-.69;
      if(z>0.&&z<43.){
        float h=point.y-level-.59+z*(.043-pitch);
        vec2 cone=vec2(x,h*2.9)/(.26+.21*z);
        headMist+=max(0.,1.-dot(cone,cone))*(1.-smoothstep(7.,43.,z));
      }
    }
  }
  vec3 sum=mix(vec3(1.,.92,.75),vec3(1.,.59,.22),sunset)
    *shaft*stride*.015*phase*day*(1.-.82*storm)*smoothstep(0.,.09,sun.y);
  if(shafts){
    float aperture=litAir/max(1.,support);
    float edge=smoothstep(.60,.94,mu)*smoothstep(.14,.42,sunZ);
    float lightPath=smoothstep(2.5,29.,reach)*(.22+.78*shaft/float(steps));
    sum+=mix(vec3(1.,.93,.74),vec3(1.,.60,.29),sunset)*edge*lightPath
      *aperture*aperture*(.053+.108*sunset)*(1.-.82*storm)*smoothstep(.003,.084,sun.y);
  }
  sum+=vec3(.78,.90,1.)*headMist*head*stride*(.0014+.011*storm);
  // Analytical integration through a spherical lamp glow, clipped to depth.
  for(int i=0;i<12;i++){
    if(i>=lampCount)break;
    vec3 v=lamps[i].xyz-eye;
    float t=clamp(dot(ray,v),0.,reach);
    vec3 d=v-t*ray;
    float d2=dot(d,d);
    sum+=vec3(1.,.68,.31)*lamps[i].w*(.036+.105*storm)
      *(1.-smoothstep(1.,32.,d2))/(1.+.39*d2);
  }
  pixel=vec4(sum,depth);
}`;

// Subpixel low-contrast blending and an oriented edge filter. A 3x3
// luminance stencil chooses an edge tangent and rejects halo-producing taps.
const lensResolve=`#version 300 es
precision highp float;
in vec2 clip;out vec4 pixel;
uniform sampler2D scene,air,water;
uniform vec2 texel;
uniform float glass,blur,rangeZ,ssr,occlusion;
uniform int taps;
uniform vec4 previousLens[3];
uniform vec2 boostFlow;
uniform vec4 rays[24];
uniform highp sampler2D depthMap;
uniform vec2 lens;
uniform vec3 roadUp;
float readZ(vec2 uv){
  float d=textureLod(depthMap,uv,0.).r;
  return .18*rangeZ/(rangeZ-d*(rangeZ-.18));
}
// Sparse screen-space ray march on the wet roadway mask. Accept hits only
// within a thin depth interval and fade near the viewport edges.
vec3 roadReflection(vec2 uv,vec3 base,float z){
  vec3 start=vec3((uv*2.-1.)*lens,1.)*z;
  vec3 dir=reflect(normalize(start),roadUp);
  float t=.32;
  for(int i=0;i<13;i++){
    vec3 hit=start+t*dir;
    if(hit.z<=.19)break;
    vec2 coord=.5+.5*hit.xy/(lens*hit.z);
    vec2 bound=min(coord,1.-coord);
    float border=min(bound.x,bound.y);
    if(border<=0.)break;
    float diff=hit.z-readZ(coord);
    if(diff>=0.){
      if(diff<.19+t*.18){
        float weight=.29*ssr*smoothstep(0.,.09,border)*(1.-smoothstep(28.,90.,t));
        return mix(base,textureLod(scene,coord,0.).rgb,weight);
      }
      break;
    }
    t=t*1.48+.12;
  }
  return base;
}
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec3 readScene(vec2 uv){return textureLod(scene,uv,0.).rgb;}
vec3 filtered(vec2 uv){
  vec3 c=readScene(uv);
  float m=lum(c),n=lum(readScene(uv+vec2(0,texel.y))),s=lum(readScene(uv-vec2(0,texel.y)));
  float e=lum(readScene(uv+vec2(texel.x,0))),w=lum(readScene(uv-vec2(texel.x,0)));
  float minY=min(m,min(min(e,w),min(n,s))),maxY=max(m,max(max(e,w),max(n,s)));
  float delta=maxY-minY;
  if(delta<max(.024,.089*maxY))return c;
  float nw=lum(readScene(uv+texel*vec2(-1,1))),ne=lum(readScene(uv+texel));
  float sw=lum(readScene(uv-texel)),se=lum(readScene(uv+texel*vec2(1,-1)));
  vec2 grad=vec2(2.*(e-w)+ne+se-nw-sw,2.*(n-s)+ne+nw-se-sw);
  vec2 tangent=vec2(-grad.y,grad.x)/(max(abs(grad.x),abs(grad.y))+.0001)*texel;
  vec3 narrow=(readScene(uv+tangent*.44)+readScene(uv-tangent*.44))*.5;
  vec3 wide=narrow*.5+.25*(readScene(uv+tangent*1.46)+readScene(uv-tangent*1.46));
  float l=lum(wide);
  vec3 edge=l<minY||l>maxY?narrow:wide;
  float sub=smoothstep(.10,.93,abs((2.*(n+s+e+w)+nw+ne+sw+se)/12.-m)/delta);
  vec2 across=abs(grad.x)>abs(grad.y)?vec2(e+w>2.*m?.5:-.5,0.):vec2(0.,n+s>2.*m?.5:-.5);
  return mix(edge,(readScene(uv+texel*across)+readScene(uv-texel*across))*.5,sub*.73);
}
void main(){
  vec2 uv=clip*.5+.5;
  vec4 drop=glass>.5?texture(water,vec2(uv.x,1.-uv.y)):vec4(0.);
  vec2 bend=(drop.rg-.502)*vec2(.036*texel.x/texel.y,-.036)*drop.a;
  vec2 from=uv+bend;
  vec3 color=filtered(from);
  float z=readZ(from);
  if(occlusion>.5&&z<75.){
    float shadow=0.;
    for(int i=0;i<6;i++){
      float phase=float(i)*2.399;
      vec2 r=vec2(cos(phase),sin(phase))*texel*(3.+float(i)*1.4);
      float gap=z-readZ(from+r);
      shadow+=smoothstep(.05,.34,gap)*(1.-smoothstep(.38,1.7,gap));
    }
    color*=1.-.032*shadow;
  }
  if(ssr>.01&&z<90.&&abs(textureLod(scene,from,0.).a-.5)<.03)
    color=roadReflection(from,color,z);
  bool outside=(blur>.00001||boostFlow.x>0.)&&abs(textureLod(scene,from,0.).a-.25)>.025;
  if(blur>.00001 && z<118. && outside){
    vec4 point=vec4(from*2.-1.,1.,1./z);
    float oldDepth=dot(previousLens[2],point);
    vec2 old=vec2(dot(previousLens[0],point),dot(previousLens[1],point))/max(.1,oldDepth);
    float exposure=blur*(1.-smoothstep(35.,118.,z))+boostFlow.y*smoothstep(1./45.,1./12.,1./z);
    vec2 delta=(old-point.xy)*(.5*exposure);
    // Limit sample spacing and reject translations behind the old lens.
    delta*=step(.1,oldDepth)*min(1.,min(.055,(2.+float(taps)*3.5)*texel.y)/max(length(delta),.0001));
    vec3 trail=color;float total=1.;
    if(dot(delta/texel,delta/texel)>.52)for(int i=1;i<=13;i++){
      if(i>taps)break;
      float f=float(i)/float(taps);
      vec2 at=from+delta*f;
      if(any(lessThan(at,vec2(0.)))||any(greaterThan(at,vec2(1.))))break;
      float weight=(1.-.46*f)*(1.-smoothstep(.05,.21,abs(readZ(at)-z)/z));
      vec4 sampleColor=textureLod(scene,at,0.);
      if(abs(sampleColor.a-.25)<.026)continue;
      trail+=sampleColor.rgb*weight;total+=weight;
    }
    color=trail/total;
  }
  // Streaks are composited after motion samples. Leave the entire player
  // silhouette and the centre of the road clear, including during free look.
  float u=abs(clip.x);
  if(boostFlow.x>0.&&outside&&u>.35){
    float slope=(clip.y+.04)/u;
    if(abs(slope)<.75){
      int lane=int(floor(slope*8.)+6.)+(clip.x<0.?0:12);
      vec4 ray=rays[clamp(lane,0,23)];
      float t=(ray.y-u)/ray.z;
      float gain=ray.w*smoothstep(.35,.84,u)*smoothstep(0.,.11,t)*(1.-smoothstep(.12,1.,t));
      float d=abs(clip.y+.04-ray.x*u)/max(1.5*texel.y,.0027);
      float core=gain*(1.-smoothstep(.05,1.12,d)),glow=gain*(1.-smoothstep(0.,4.,d));
      color=color*(1.-.48*glow)+vec3(.17,.57,.70)*core+vec3(.016,.216,.62)*glow;
    }
  }
  color+=texture(air,from).rgb;
  // Compress bright scattering and lamp highlights with a soft shoulder.
  vec3 radiance=max(color-vec3(.71),vec3(0.));
  color=min(color,vec3(.71))+.29*(1.-exp(-radiance/.29));
  color+=vec3(.87,.95,1.)*(drop.b-.39)*drop.a*.92;
  float shade=1.-.068*smoothstep(.34,1.75,dot(clip,clip));
  pixel=vec4(max(vec3(0.),color*shade),1.);
}`;

const queryVertex=`#version 300 es
uniform vec4 bounds;
uniform float nearZ;
void main(){
  vec2 bit=vec2(gl_VertexID&1,(gl_VertexID>>1)&1);
  gl_Position=vec4(mix(bounds.xy,bounds.zw,bit),nearZ,1.);
}`;
const queryFragment=`#version 300 es
precision mediump float;
out vec4 pixel;
void main(){pixel=vec4(0.);}
`;

// Conservative screen bounds for both asynchronous GPU occlusion and CPU
// depth rejection. Never prune a batch intersecting the eye plane.
function screenBox(batch,view,aspect){
  const {eye,forward,right,up}=view,tan=Math.tan(view.fov/2);
  let left=1,rightEdge=-1,low=1,high=-1,near=Infinity;
  for(let j=0;j<8;j++){
    const x=(j&1?batch.max:batch.min)[0]-eye[0],y=(j&2?batch.max:batch.min)[1]-eye[1],z=(j&4?batch.max:batch.min)[2]-eye[2];
    const d=x*forward[0]+y*forward[1]+z*forward[2];
    if(d<.2)return null;
    const a=(x*right[0]+y*right[1]+z*right[2])/(d*tan*aspect);
    const b=(x*up[0]+y*up[1]+z*up[2])/(d*tan);
    left=Math.min(a,left);rightEdge=Math.max(a,rightEdge);low=Math.min(b,low);high=Math.max(b,high);near=Math.min(near,d);
  }
  return {left,right:rightEdge,low,high,near};
}

class DriveOptics {
  constructor(renderer){
    const gl=this.gl=renderer.gl,compile=renderer.compile;
    this.floatColor=!!gl.getExtension('EXT_color_buffer_float');
    this.volume=compile(skyVertex,airScatter,'forward right up scale depths shadows eye sun lightVP carPos farZ day sunset storm head level pitch steps lamps[0] lampCount');
    this.resolve=compile(skyVertex,lensResolve,'scene air water texel glass blur taps boostFlow rays[0] previousLens[0] rangeZ ssr depthMap lens roadUp occlusion');
    this.box=compile(queryVertex,queryFragment,'bounds nearZ');
    this.surfaceFbo=gl.createFramebuffer();this.lightFbo=gl.createFramebuffer();
    this.color=this.texture();this.depth=this.texture(true);this.scatter=this.texture();this.water=this.texture();
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    this.detail=this.texture();
    const bake=compile(skyVertex,materialBake,'');
    const size=Math.min(2048,renderer.maxTexture);
    this.attach(this.lightFbo,this.detail,size,size);
    gl.viewport(0,0,size,size);gl.useProgram(bake.p);gl.bindVertexArray(renderer.empty);
    gl.disable(gl.DEPTH_TEST);gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteProgram(bake.p);
    gl.bindTexture(gl.TEXTURE_2D,this.detail);gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    for(const dim of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,dim,gl.REPEAT);
    const ext=gl.getExtension('EXT_texture_filter_anisotropic');
    if(ext)gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(16,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    this.samples=0;this.frameId=0;this.divisions=new Map();
  }
  texture(depth=false){
    const gl=this.gl,tex=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,tex);
    for(const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,filter,depth?gl.NEAREST:gl.LINEAR);
    for(const dim of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,dim,gl.CLAMP_TO_EDGE);
    return tex;
  }
  attach(fbo,texture,w,h,depth=false){
    const gl=this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.bindTexture(gl.TEXTURE_2D,texture);
    // Keep the bright end of the lighting range in half floats when the
    // target and memory budget permit. All paths use the same final curve.
    const hdr=this.floatColor&&texture===this.color&&this.quality!=='smooth'&&w*h<=4700000;
    gl.texImage2D(gl.TEXTURE_2D,0,depth?gl.DEPTH_COMPONENT24:hdr?gl.RGBA16F:gl.RGBA8,w,h,0,
      depth?gl.DEPTH_COMPONENT:gl.RGBA,depth?gl.UNSIGNED_INT:hdr?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,depth?gl.DEPTH_ATTACHMENT:gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
  }
  begin(w,h,quality,view){
    const gl=this.gl;
    this.view=view;this.frameId++;this.samples=0;
    if(w!==this.w||h!==this.h||this.quality!==quality){
      this.w=w;this.h=h;this.quality=quality;
      const factor=quality==='ultra'?.40:quality==='smooth'?.25:.33;
      this.lw=Math.max(1,Math.round(w*factor));this.lh=Math.max(1,Math.round(h*factor));
      gl.activeTexture(gl.TEXTURE0);
      this.attach(this.lightFbo,this.scatter,this.lw,this.lh);
      this.attach(this.surfaceFbo,this.depth,w,h,true);
      this.attach(this.surfaceFbo,this.color,w,h);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.surfaceFbo);gl.viewport(0,0,w,h);gl.clear(gl.DEPTH_BUFFER_BIT);
  }
  // Each instance is an input triangle. Integer barycentric grids are shared
  // across road tiles. The vertex stage reconstructs and displaces each sample.
  tessellate(part,q,divisions){
    const gl=this.gl;
    let grid=this.divisions.get(divisions);
    if(!grid){
      const data=[];
      const add=(i,j)=>data.push(i/divisions,j/divisions,1-(i+j)/divisions);
      for(let j=0;j<divisions;j++)for(let i=0;i+j<divisions;i++){
        add(i,j);add(i+1,j);add(i,j+1);
        if(i+j+1<divisions){add(i+1,j);add(i+1,j+1);add(i,j+1)}
      }
      grid=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,grid);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
      this.divisions.set(divisions,grid);
    }
    if(!part.sub){part.sub=gl.createVertexArray();gl.bindVertexArray(part.sub);
      gl.bindBuffer(gl.ARRAY_BUFFER,part.buffer);
      for(const [loc,size,offset] of [[1,3,12],[2,4,24],[3,3,0],[4,3,40],[5,3,80]]){
        gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,120,offset);gl.vertexAttribDivisor(loc,1);
      }
      gl.enableVertexAttribArray(0);
    }else gl.bindVertexArray(part.sub);
    gl.bindBuffer(gl.ARRAY_BUFFER,grid);gl.vertexAttribPointer(0,3,gl.FLOAT,false,12,0);
    gl.uniform1i(q.micro,1);
    gl.drawArraysInstanced(gl.TRIANGLES,0,3*divisions*divisions,part.count/3);
    gl.uniform1i(q.micro,0);
  }
  // Query a padded rectangle at the nearest depth of the entire batch. A
  // negative result is reusable only for a short interval with a steady eye.
  occluded(part,renderer){
    if(part.count<225||part.road||part.fade)return false;
    const gl=this.gl,q=this.box,v=this.view;
    const bounds=screenBox(part,v,this.w/this.h);
    if(!bounds||bounds.near<24)return false;
    if(part.pending&&gl.getQueryParameter(part.query,gl.QUERY_RESULT_AVAILABLE)){
      part.hidden=!gl.getQueryParameter(part.query,gl.QUERY_RESULT);
      part.pending=false;part.tested=part.sent;
    }
    const last=part.tested;
    const hidden=part.hidden&&last&&this.frameId-last.id<7&&
      Vec.dot(last.f,v.forward)>.99985&&Math.abs(last.fov-v.fov)<.012&&Math.abs(last.aspect-this.w/this.h)<.01&&
      Math.hypot(...Vec.sub(last.eye,v.eye))<.75;
    if(!part.pending&&this.samples<26&&(!last||this.frameId-last.id>=(hidden?2:7))){
      const {left,right,low,high,near}=bounds;
      const far=renderer.profile.far;
      if(left>right||low>high)return true;
      part.query??=gl.createQuery();
      gl.useProgram(q.p);gl.bindVertexArray(renderer.empty);
      gl.uniform4f(q.bounds,left-.069,low-.069,right+.069,high+.069);
      gl.uniform1f(q.nearZ,(far+.18-2*far*.18/(near-1.2))/(far-.18));
      gl.depthMask(false);gl.colorMask(false,false,false,false);
      gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE,part.query);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
      gl.depthMask(true);gl.colorMask(true,true,true,true);gl.useProgram(renderer.surface.p);
      part.pending=true;part.sent={id:this.frameId,f:v.forward,eye:v.eye,fov:v.fov,aspect:this.w/this.h};this.samples++;
    }
    return hidden;
  }
  finish(renderer,p){
    const gl=this.gl,v=this.view,q=this.volume,{air,lights,glass}=renderer.effects;
    const {w,h}=this,tan=Math.tan(v.fov/2);
    const bind=(unit,loc,texture)=>{
      gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture);gl.uniform1i(loc,unit);
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.lightFbo);gl.viewport(0,0,this.lw,this.lh);
    gl.disable(gl.DEPTH_TEST);gl.useProgram(q.p);gl.bindVertexArray(renderer.empty);
    bind(0,q.depths,this.depth);bind(1,q.shadows,renderer.shadowMap);
    for(const name of ['forward','up','right','eye'])gl.uniform3fv(q[name],v[name]);
    gl.uniform2f(q.scale,tan*w/h,tan);
    gl.uniformMatrix4fv(q.lightVP,false,renderer.lightVP);
    gl.uniform3fv(q.sun,renderer.cycle.sun);gl.uniform3f(q.carPos,p.x,p.yaw,p.z);
    gl.uniform4fv(q['lamps[0]'],lights.data);gl.uniform1i(q.lampCount,lights.count);
    for(const [name,n] of Object.entries({farZ:renderer.profile.far,day:renderer.cycle.day,sunset:renderer.cycle.warm,
      storm:air.storm,head:lights.head,level:renderer.roadLevel,pitch:p.pitch}))gl.uniform1f(q[name],n);
    gl.uniform1i(q.steps,renderer.resolution<.65?5:this.quality==='ultra'?16:this.quality==='standard'?11:7);
    gl.drawArrays(gl.TRIANGLES,0,3);
    const a=this.resolve;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);
    gl.useProgram(a.p);bind(0,a.scene,this.color);bind(1,a.air,this.scatter);bind(2,a.water,this.water);
    bind(3,a.depthMap,this.depth);gl.activeTexture(gl.TEXTURE2);
    gl.uniform2f(a.lens,tan*w/h,tan);gl.uniform3f(a.roadUp,v.right[1],v.up[1],v.forward[1]);
    gl.uniform1f(a.rangeZ,renderer.profile.far);
    const high=this.quality!=='smooth'&&renderer.resolution>.76;
    gl.uniform1f(a.ssr,high?air.wet:0);gl.uniform1f(a.occlusion,high?1:0);
    this.shutter??=new Shutter();
    this.shutter.begin(v,p,w,h,renderer.renderTime);
    gl.uniform1f(a.blur,this.shutter.amount);gl.uniform1i(a.taps,this.shutter.taps);
    gl.uniform2f(a.boostFlow,this.shutter.boost,this.shutter.extra);
    if(this.shutter.boost)gl.uniform4fv(a['rays[0]'],this.shutter.rays);
    gl.uniform4fv(a['previousLens[0]'],this.shutter.rows);
    gl.uniform2f(a.texel,1/w,1/h);gl.uniform1f(a.glass,glass.active?1:0);
    if(glass.active){
      if(this.waterW!==glass.w||this.waterH!==glass.h){
        this.waterW=glass.w;this.waterH=glass.h;
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,glass.w,glass.h,0,gl.RGBA,gl.UNSIGNED_BYTE,glass.field);
      }else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,glass.w,glass.h,gl.RGBA,gl.UNSIGNED_BYTE,glass.field);
    }
    gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);gl.activeTexture(gl.TEXTURE0);
  }
}
