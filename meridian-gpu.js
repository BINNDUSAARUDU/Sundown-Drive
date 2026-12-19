/* Port Solana's Meridian building. Indexed, millimetre-quantized mesh and
   tiled glTF material maps. The main pass shares the world's shadow and sky. */
const meridianVertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
uniform mat4 vp, model, lightVP;
out vec3 localPos, worldPos, worldNormal, shadowUV;
out vec2 texUV;
void main() {
  localPos=position*(1./1024.);
  vec4 p=model*vec4(localPos,1.);
  worldPos=p.xyz;
  worldNormal=mat3(model)*normal;
  texUV=uv;
  shadowUV=(lightVP*p).xyz*.5+.5;
  gl_Position=vp*p;
}`;

const meridianLighting = `
precision highp float;
precision highp int;
in vec3 localPos,worldPos,worldNormal,shadowUV;
in vec2 texUV;
out vec4 pixel;
uniform vec3 eye,light;
uniform float day,warm,shadowStrength;
uniform int weather;
uniform samplerCube streets;
uniform highp sampler2DShadow shadows;

float visibility(vec3 n){
  if(any(lessThan(shadowUV,vec3(.002))) || any(greaterThan(shadowUV,vec3(.998)))) return 1.;
  vec3 s=shadowUV;
  s.z-=.00032+.00075*(1.-abs(dot(n,light)));
  vec2 stepUV=.65/vec2(textureSize(shadows,0));
  float shade=texture(shadows,s+vec3(stepUV,0.))+texture(shadows,s-vec3(stepUV,0.));
  return mix(1.,.5*shade,shadowStrength);
}
vec3 sunRadiance(){
  vec3 sun=mix(vec3(2.45,2.28,2.04),vec3(2.65,1.28,.56),warm);
  if(weather==1) sun=vec3(.54,.61,.70);
  if(weather==2) sun=vec3(1.62,1.62,1.62);
  return mix(vec3(.055,.083,.15),sun,day);
}
vec3 toSRGB(vec3 c){
  return mix(12.92*c,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(vec3(.0031308),c));
}
vec3 fromSRGB(vec3 c){
  return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
}
vec3 haze(vec3 c){
  float d=length(eye-worldPos);
  vec3 fog=weather==1?vec3(.55,.64,.69):weather==2?vec3(.74,.82,.88):mix(vec3(.69,.76,.84),vec3(.91,.72,.58),warm);
  float density=weather==0?.0016:.0039;
  return mix(c,fog*mix(vec3(.19,.28,.48),vec3(1.),day),1.-exp(-max(d-18.,0.)*density));
}`;

const meridianOpaque = '#version 300 es\n'+meridianLighting+`
uniform sampler2D baseMap,normalMap,ormMap,aoMap;
uniform vec3 baseFactor,emission;
uniform vec2 metallicRoughness;
uniform float normalScale;
vec3 mappedNormal(vec3 n){
  vec3 q1=dFdx(worldPos),q2=dFdy(worldPos);
  vec2 st1=dFdx(texUV),st2=dFdy(texUV);
  float det=st1.x*st2.y-st1.y*st2.x;
  if(abs(det)<1e-12 || normalScale<=0.) return n;
  vec3 tangent=(q1*st2.y-q2*st1.y)*sign(det);
  tangent-=n*dot(n,tangent);
  if(dot(tangent,tangent)<1e-12) return n;
  tangent=normalize(tangent);
  vec3 bitangent=cross(n,tangent);
  if(dot(bitangent,(q2*st1.x-q1*st2.x)*sign(det))<0.) bitangent=-bitangent;
  vec3 detail=texture(normalMap,texUV).xyz*2.-1.;
  return normalize(mat3(tangent,bitangent,n)*vec3(detail.xy*normalScale,detail.z));
}
void main(){
  vec3 v=normalize(eye-worldPos), face=normalize(worldNormal);
  if(dot(face,v)<0.) face=-face;
  vec3 n=mappedNormal(face), l=light, h=normalize(v+l);
  vec3 base=texture(baseMap,texUV).rgb*baseFactor;
  vec3 orm=texture(ormMap,texUV).rgb;
  float ao=texture(aoMap,texUV).r;
  float metal=clamp(orm.b*metallicRoughness.x,0.,1.);
  float rough=clamp(orm.g*metallicRoughness.y,.065,1.);
  float vis=visibility(face);
  // Daylight falls off towards the interior. Lamps add warm bounce after dusk.
  float depth=min(min(10.5-abs(localPos.x),8.-abs(localPos.z)),12.5-localPos.y);
  float indoors=smoothstep(.40,3.4,depth);
  if(weather==1) rough=mix(rough,max(.12,rough*.60),(1.-indoors)*.65);
  if(weather==2 && face.y>.7) base=mix(base,vec3(.73,.81,.88),(1.-indoors)*vis*.72);
  float nv=max(dot(n,v),.001),nl=max(dot(n,l),0.),nh=max(dot(n,h),0.),vh=max(dot(v,h),0.);
  vec3 f0=mix(vec3(.04),base,metal);
  vec3 F=f0+(1.-f0)*pow(1.-vh,5.);
  float a2=pow(rough,4.);
  float den=nh*nh*(a2-1.)+1.;
  float D=a2/max(3.14159*den*den,1e-6);
  float gVis=.5/max(nl*sqrt(a2+(1.-a2)*nv*nv)+nv*sqrt(a2+(1.-a2)*nl*nl),.0001);
  vec3 direct=((1.-F)*(1.-metal)*base/3.14159+D*gVis*F)*sunRadiance()*nl*vis;
  vec3 hemi=mix(vec3(.31,.27,.24),vec3(.62,.68,.77),.5+.5*n.y);
  vec3 roomBounce=mix(vec3(.48,.30,.15),vec3(.31,.25,.19),day);
  hemi=mix(hemi*mix(vec3(.065,.11,.23),vec3(1.),day),roomBounce,indoors);
  vec3 ambient=base*hemi*(1.-metal)*ao;
  vec3 reflection=fromSRGB(textureLod(streets,reflect(-v,n),4.*rough).rgb);
  vec3 fres=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-nv,5.);
  vec3 c=ambient+direct+reflection*fres*ao+emission;
  pixel=vec4(haze(toSRGB(max(c,vec3(0.)))),1.);
}`;

const meridianGlass = '#version 300 es\n'+meridianLighting+`
uniform highp sampler2D geometry;
uniform int nodeCount;
vec4 recordAt(int i){return texelFetch(geometry,ivec2(i&255,i>>8),0);}
vec3 traceStreet(vec3 origin,vec3 direction,vec3 fallback){
  vec3 invDir=1./(mix(vec3(-1.),vec3(1.),step(vec3(0.),direction))*max(abs(direction),vec3(1e-6)));
  float best=110.;
  int node=0,hit=-1;
  vec3 hitN=vec3(0.,1.,0.);
  for(int stepNum=0;stepNum<512;stepNum++){
    if(node>=nodeCount) break;
    vec4 lo=recordAt(node*2),hi=recordAt(node*2+1);
    vec3 t1=(lo.xyz-origin)*invDir,t2=(hi.xyz-origin)*invDir;
    vec3 entry=min(t1,t2),exitT=max(t1,t2);
    float enter=max(0.,max(entry.x,max(entry.y,entry.z)));
    float leave=min(best,min(exitT.x,min(exitT.y,exitT.z)));
    if(enter>leave){node=int(hi.w);continue;}
    node++;
    if(lo.w<0.) continue;
    int first=nodeCount*2+int(lo.w)*4;
    vec3 a=recordAt(first).xyz,e1=recordAt(first+1).xyz-a,e2=recordAt(first+2).xyz-a;
    vec3 h=cross(direction,e2),s=origin-a;
    float det=dot(e1,h);
    if(abs(det)<.00001) continue;
    float u=dot(s,h)/det;
    if(u<0. || u>1.) continue;
    vec3 q=cross(s,e1);
    float v=dot(direction,q)/det;
    if(v<0. || u+v>1.) continue;
    float t=dot(e2,q)/det;
    if(t>.04 && t<best){best=t;hit=first+3;hitN=cross(e1,e2);}
  }
  if(hit<0) return fallback;
  hitN=normalize(hitN);
  if(dot(hitN,direction)>0.) hitN=-hitN;
  vec4 surface=recordAt(hit);
  if(int(surface.a)==4) return surface.rgb;
  vec3 lightTint=mix(vec3(.11,.16,.25),vec3(.55,.60,.65)+sunRadiance()*max(dot(hitN,light),0.)*.26,day);
  vec3 colored=toSRGB(fromSRGB(surface.rgb)*lightTint);
  return mix(colored,fallback,smoothstep(58.,110.,best)*.45);
}
void main(){
  vec3 v=normalize(eye-worldPos),n=normalize(worldNormal);
  if(dot(n,v)<0.) n=-n;
  vec3 r=reflect(-v,n);
  vec3 env=textureLod(streets,r,.55).rgb;
  if(nodeCount>0 && length(eye-worldPos)<60.) env=traceStreet(worldPos+n*.045,r,env);
  float fres=.042+.958*pow(1.-clamp(dot(n,v),0.,1.),5.);
  float sun=pow(max(dot(r,light),0.),590.)*day*visibility(n)*(weather==1?.1:1.);
  pixel=vec4(haze(env+vec3(1.,.85,.64)*sun),min(.97,.024+fres));
}`;

// All material textures live above the texture units reserved by the world renderer.
class MeridianGPU {
  constructor(gl,compile){
    this.gl=gl;
    this.model=modelMatrix(23.8,.18,30.3,-Math.PI/2);
    const common='vp model lightVP eye light day warm shadowStrength weather streets shadows';
    this.opaque=compile(meridianVertex,meridianOpaque,common+' baseMap normalMap ormMap aoMap baseFactor emission metallicRoughness normalScale');
    this.glass=compile(meridianVertex,meridianGlass,common+' geometry nodeCount');
    this.parts=MeridianModel.high.parts.map(part=>this.upload(part));
    this.white=this.solidPixel([255,255,255,255]);
    this.flat=this.solidPixel([128,128,255,255]);
    this.textures=[];
    this.loadImages();
  }
  upload(part){
    const gl=this.gl;
    const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,bytes(part.v),gl.STATIC_DRAW);
    for(const [i,n,type,normalized,offset] of [[0,3,gl.SHORT,false,0],[1,3,gl.SHORT,true,6],[2,2,gl.HALF_FLOAT,false,12]]){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,type,normalized,16,offset);
    }
    const indices=bytes(part.i);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
    return {vao,count:indices.length/(part.wide?4:2),type:part.wide?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,material:MeridianModel.high.materials[part.mat]};
  }
  solidPixel(color){
    const gl=this.gl,tex=gl.createTexture();
    gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(color));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    return tex;
  }
  loadImages(){
    const gl=this.gl,asset=MeridianModel.high;
    const colors=new Set(asset.materials.map(mat=>mat.base));
    const anisotropy=gl.getExtension('EXT_texture_filter_anisotropic');
    asset.images.forEach((encoded,i)=>{
      const img=new Image();
      img.onload=()=>{
        if(gl.isContextLost())return;
        const unit=gl.getParameter(gl.ACTIVE_TEXTURE);
        gl.activeTexture(gl.TEXTURE5);
        const prior=gl.getParameter(gl.TEXTURE_BINDING_2D);
        const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.texImage2D(gl.TEXTURE_2D,0,colors.has(i)?gl.SRGB8_ALPHA8:gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,img);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        if(anisotropy)gl.texParameterf(gl.TEXTURE_2D,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        this.textures[i]=texture;
        gl.bindTexture(gl.TEXTURE_2D,prior);gl.activeTexture(unit);
      };
      img.src='data:image/jpeg;base64,'+encoded;
    });
  }
  pass(program,renderer,vp,eye){
    const gl=this.gl,q=program,cycle=renderer.cycle;
    gl.useProgram(q.p);
    gl.uniformMatrix4fv(q.vp,false,vp);gl.uniformMatrix4fv(q.model,false,this.model);
    gl.uniformMatrix4fv(q.lightVP,false,renderer.lightVP);
    gl.uniform3fv(q.eye,eye);gl.uniform3fv(q.light,cycle.light);
    gl.uniform1f(q.day,cycle.day);gl.uniform1f(q.warm,cycle.warm);gl.uniform1f(q.shadowStrength,cycle.shadow);
    gl.uniform1i(q.weather,driveWeatherIds[renderer.weather]);
    gl.uniform1i(q.streets,1);gl.uniform1i(q.shadows,2);
  }
  render(renderer,vp,eye){
    const gl=this.gl,q=this.opaque;
    this.pass(q,renderer,vp,eye);
    for(const [i,name] of ['baseMap','normalMap','ormMap','aoMap'].entries())gl.uniform1i(q[name],5+i);
    for(const part of this.parts){
      const m=part.material;
      if(m.glass)continue;
      for(const [i,id] of [m.base,m.normal,m.orm,m.ao].entries()){
        gl.activeTexture(gl.TEXTURE5+i);gl.bindTexture(gl.TEXTURE_2D,this.textures[id]||(i===1?this.flat:this.white));
      }
      // Keep the facade's base tone while the texture's mip chain is loading.
      const mean=m.base>=0&&!this.textures[m.base];
      gl.uniform3fv(q.baseFactor,mean?m.mean.map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4):m.color);
      gl.uniform3fv(q.emission,m.emission);gl.uniform2f(q.metallicRoughness,m.metal,m.rough);
      gl.uniform1f(q.normalScale,this.textures[m.normal]?m.normalScale:0);
      gl.bindVertexArray(part.vao);gl.drawElements(gl.TRIANGLES,part.count,part.type,0);
    }
    this.pass(this.glass,renderer,vp,eye);
    const trace=renderer.quality==='ultra'&&Math.hypot(eye[0]-23.8,eye[2]-30.3)<78;
    gl.activeTexture(gl.TEXTURE9);
    if(trace&&!this.rayTexture)this.rayTexture=MeridianRays.createTexture(gl);
    gl.bindTexture(gl.TEXTURE_2D,this.rayTexture||this.white);
    gl.uniform1i(this.glass.geometry,9);gl.uniform1i(this.glass.nodeCount,trace?MeridianRays.nodeCount:0);
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
    for(const part of this.parts)if(part.material.glass){
      gl.bindVertexArray(part.vao);gl.drawElements(gl.TRIANGLES,part.count,part.type,0);
    }
    gl.depthMask(true);gl.disable(gl.BLEND);gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(renderer.surface.p);
  }
}
