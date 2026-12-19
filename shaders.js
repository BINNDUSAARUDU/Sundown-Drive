/* Surface and atmosphere programs for WebGL 2. */
const vertexSource = `#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 surface;
layout(location=3) in vec3 triA;
layout(location=4) in vec3 triB;
layout(location=5) in vec3 triC;
layout(location=6) in vec4 authored;
out vec4 modelUV;
uniform int micro;
uniform vec3 gust;
uniform highp sampler2D detailMap;
uniform vec3 eye;
uniform mat4 vp, model, lightVP;
out vec3 p,n,lightPos;
out vec3 tint;
flat out int mat;
void main(){
  modelUV=authored;
  vec3 vertex=pos;
  if(micro==1){
    vertex=triA*pos.x+triB*pos.y+triC*pos.z;
    float edge=smoothstep(0.,.085,min(pos.x,min(pos.y,pos.z)));
    float height=textureLod(detailMap,vertex.xz/6.,4.).r;
    vertex.y+=.016*(height-.5)*edge*(1.-smoothstep(12.,45.,distance(vertex,eye)));
  }
  if(int(surface.a+.5)==9){
    float t=gust.z*1.7+dot(vertex.xz,vec2(.45,.21));
    vertex.xz+=gust.xy*.011*(sin(t)+.33*sin(3.4*t+vertex.y))*smoothstep(0.,1.1,abs(vertex.y));
  }
  vec4 world=model*vec4(vertex,1.0);
  p=world.xyz;n=mat3(model)*normal;tint=surface.rgb;mat=int(surface.a+0.5);
  lightPos=(lightVP*world).xyz*0.5+0.5;
  gl_Position=vp*world;
}`;
const noiseSource=`
float hash(vec2 p){
  vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}`;
const cycleUniforms='uniform vec3 sunVector, keyLight; uniform float daylight, warmth, shadowPower;';
const fragmentSource=`#version 300 es
precision highp float;
in vec3 p,n,lightPos,tint;
in vec4 modelUV;
uniform int supraReady;
uniform sampler2D supraTex;
uniform vec4 supraRect[32];
// Source UVs have a negative V axis. Sample in the native PNG dimensions
// and keep the derivatives continuous at repeated material boundaries.
vec3 materialSample(int id,vec2 uv,vec2 dx,vec2 dy){
  vec4 rect=supraRect[id];
  return textureGrad(supraTex,rect.xy+fract(uv)*rect.zw,dx*rect.zw,dy*rect.zw).rgb;
}
flat in int mat;
out vec4 pixel;
uniform vec3 eye, carPos;
uniform vec4 finishPaint;
uniform vec2 rearSignal;
uniform vec3 lampPose;
uniform float time, brake, dynamicEnv, wetEnabled, reflectedPass;
uniform vec2 viewport;
uniform int weather, coastal, japanActive;
uniform highp sampler3D probeVolume;
uniform vec3 probeOrigin,probePitch;
uniform float roadLevel,head,street,headPitch,stopLight,lodFade,localLamp;
uniform vec4 lampRig;
uniform float signalSide,tailOffset;
uniform highp sampler2D detailMap;
uniform vec4 climate,lamps[12];
uniform int lampCount;
uniform vec4 roadGrid;
uniform sampler2D wetScene, roadTex, signAtlas;
uniform highp sampler2DShadow shadows;
uniform samplerCube skyTex, reflections;
uniform highp sampler2DShadow motorMap;
uniform mat4 nearMotor,farMotor;
uniform vec4 contacts[32],beams[16];
uniform int contactCount,beamCount;
uniform vec4 volumes[12];
uniform int casterCount;
float transmittance(vec3 receiver, vec3 lamp,int first){
  float passLight=1.;
  for(int i=0;i<6;++i){
    if(i>=casterCount)break;
    if(i<first)continue;
    vec4 pose=volumes[2*i],shape=volumes[2*i+1];
    vec3 a=receiver-pose.xyz,b=lamp-pose.xyz;
    if(any(greaterThan(min(a.xz,b.xz),vec2(2.5)))||any(lessThan(max(a.xz,b.xz),vec2(-2.5))))continue;
    mat2 turn=mat2(pose.w,shape.x,-shape.x,pose.w);
    a.xz=turn*a.xz;b.xz=turn*b.xz;
    a*=shape.yzw;b*=shape.yzw;
    if(dot(a,a)<1.01||dot(b,b)<1.06)continue;
    vec3 ray=b-a;
    float t=-dot(a,ray)/(dot(ray,ray)+.000001);
    if(t<=0.||t>=1.)continue;
    vec3 q=a+t*ray;
    passLight=min(passLight,.105+.895*smoothstep(.72,1.12,dot(q,q)));
    if(passLight<=.106)break;
  }
  return passLight;
}
uniform float playerMask,filmGravity;
uniform vec4 coatState,runoff,filmDetail,pane;
uniform float clearArc[32];
float carShadow(mat4 transform,float strip,vec3 P,float bias){
  vec3 coord=(transform*vec4(P,1.)).xyz*.5+.5;
  float edge=max(abs(coord.x-.5),abs(coord.y-.5));
  if(edge>.495||coord.z<0.||coord.z>1.)return 0.;
  vec3 pt=vec3(coord.x,(strip+coord.y)*.5,coord.z-bias);
  vec2 d=.61/vec2(textureSize(motorMap,0));
  float vis=texture(motorMap,pt+vec3(d,0.))+texture(motorMap,pt-vec3(d,0.))
     +texture(motorMap,pt+vec3(d.x,-d.y,0.))+texture(motorMap,pt+vec3(-d.x,d.y,0.));
  return (1.-vis*.25)*(1.-smoothstep(.43,.494,edge));
}
`+cycleUniforms+noiseSource+`

// Project in chassis space so paint detail follows the car through every view.
float sweptPane(float pivot,vec2 xy){
  vec2 pt=(xy-vec2(pivot,.006))/vec2(.445,.922);
  float r=dot(pt,pt);
  if(r<.0256||r>1.005)return 0.;
  int k=int(floor(atan(pt.y,pt.x)*32./1.84));
  return (k<0||k>31)?0.:clearArc[clamp(k,0,31)];
}
vec4 weatherCoat(vec3 base,vec3 N,vec3 env,vec3 light){
  vec2 offset=p.xz-carPos.xz;
  float c=cos(carPos.y),s=sin(carPos.y);
  vec2 local=vec2(dot(offset,vec2(c,-s)),dot(offset,vec2(s,c)));
  float h=p.y-runoff.w,side=abs(local.x),up=max(0.,N.y);
  if((filmDetail.w>.5 && local.y>-.65)||(h>.42&&side<.62&&abs(local.y)<.83&&h<1.02&&mat!=1&&mat!=2&&mat!=13))return vec4(base,0.);
  float skirt=1.-smoothstep(.16,.84,h);
  vec2 uv=up>.52?local:side>.64?vec2(local.y,h):vec2(local.x,h);
  float grain=noise(uv*11.4);
  float chips=filmDetail.z<.5?grain:mix(grain,noise(uv*(24.+filmDetail.z*17.)),.46);
  float dirt=skirt*(.25+1.38*smoothstep(.25,.75,chips));
  float dust=coatState.w*min(1.,.13+dirt*.68);
  float mud=clamp(coatState.z*dirt*(.71+.72*grain),0.,.96);
  vec3 rgb=mix(base,vec3(.63,.50,.35)*light,dust*.66);
  rgb=mix(rgb,vec3(.24,.148,.082)*light*(.52+grain),mud);
  float swept=0.;
  if((mat==2||mat==13)&&local.y<-.06){
    float t=(h-pane.x)/pane.y;
    vec2 xy=vec2(.5+local.x/max(.16,pane.z-pane.w*t),t);
    if(t>.0&&t<1.&&xy.x>0.&&xy.x<1.)swept=max(sweptPane(.115,xy),sweptPane(.523,xy));
  }
  float wet=max(coatState.x,runoff.x*skirt)*(1.-swept);
  float bead=0.;
  if(wet>.004){
    vec2 slide=up>.52?runoff.yz:vec2(side>.64?runoff.z:runoff.y,-filmGravity);
    vec2 grid=(uv-slide)*(19.+filmDetail.x*5.);
    vec2 cell=floor(grid);
    float a=hash(cell),b=hash(cell+2.);
    vec2 d=fract(grid)-.25-.5*vec2(a,b);
    float radius=(.065+.14*a)*smoothstep(b*.81,b*.81+.17,wet);
    float rim=length(d);
    bead=(1.-smoothstep(.64,1.24,rim/max(.001,radius)))*smoothstep(.005,.035,radius);
    vec2 stream=normalize(slide*vec2(.6,1.)+vec2(.0001,.0001));
    float trail=exp(-abs(dot(d,vec2(-stream.y,stream.x)))*51.)*max(0.,1.-length(d)*2.)*wet;
    float highlight=bead*max(.0,1.-length(d+vec2(.042,.058))*10.);
    rgb=mix(rgb*(1.-.14*wet),env,wet*.15+bead*.32+trail*.09);
    rgb+=light*(highlight*.86+bead*.064+trail*.042);
  }
  float cover=0.;
  if(coatState.y>.001){
    float fleck=filmDetail.y<.5?grain:grain*.66+noise(uv*(35.+filmDetail.y*13.))*.34;
    float amount=coatState.y*(1.-swept)*smoothstep(.28,.91,up);
    cover=smoothstep(.0,.27,amount-.61*fleck)*min(1.,amount*7.);
    rgb=mix(rgb,light*(vec3(.71,.78,.86)+.21*fleck),cover*.96);
  }
  return vec4(rgb,max(cover,max(mud,bead)));
}

void main(){
  // Complementary dither masks allow incoming and outgoing LODs to
  // share the depth buffer without rendering one mesh through the other.
  if(lodFade!=0.){
    float screen=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.005837))));
    if((lodFade>0.&&screen>=lodFade)||(lodFade<0.&&screen<1.+lodFade))discard;
  }
  if(reflectedPass>.5 && (p.y<roadLevel+.19||mat==6))discard;
  if(mat==16){
    vec3 panel=texture(signAtlas,tint.xy).rgb;
    vec3 light=panel*(1.04+.18*(1.-daylight));
    pixel=vec4(mix(light,vec3(.34,.41,.43),smoothstep(80.,420.,distance(eye,p))*.60),1.);
    return;
  }
  vec3 N=normalize(n), V=normalize(eye-p);
  if(dot(N,V)<0.) N=-N;
  vec3 sun=sunVector, lit=keyLight;
  vec3 exposure=mix(vec3(.19,.28,.48),vec3(1.),daylight);
  float moisture=climate.x,powder=climate.y,wet=climate.z,coverSnow=climate.w;
  bool rain=wet>.015, snow=coverSnow>.015;
  vec4 detail=vec4(.5);
  if(mat==6||mat==10||mat==11){
    vec2 uv=abs(N.y)>.55?p.xz:abs(N.x)>.55?p.zy:p.xy;
    float fade=1.-smoothstep(30.,140.,distance(eye,p));
    detail=texture(detailMap,uv/(mat==6?6.:3.));
    vec2 tilt=(detail.bg-.5)*fade*(mat==6?.14:.085);
    vec3 perturb=abs(N.y)>.55?vec3(tilt.x,0.,tilt.y):abs(N.x)>.55?vec3(0.,tilt.y,tilt.x):vec3(tilt,0.);
    N=normalize(N+perturb);
  }
  float tone=1.;
  // Generic VAOs supply (0,0,0,1). Only the textured car uses attribute 6.
  if(supraReady==1&&(modelUV.z>.5||modelUV.w>1.5)){
    vec2 uv=modelUV.xy*vec2(1.,-1.);
    vec2 dx=dFdx(uv),dy=dFdy(uv);
    float blend=1.-smoothstep(7.,20.,distance(eye,p));
    if(modelUV.z>.5){
      vec3 bump=materialSample(int(modelUV.z+.5),uv,dx,dy)*2.-1.;
      vec3 du=dFdx(p),dv=dFdy(p);
      vec3 a=cross(dv,N),b=cross(N,du);
      vec3 T=a*dx.x+b*dy.x,B=a*dx.y+b*dy.y;
      float scale=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-15));
      N=normalize(N+blend*.19*scale*(T*bump.x-B*bump.y));
    }
    if(modelUV.w>1.5){
      // The export contains discontinuous color tiles, so retain their
      // fine luminance variation over calibrated paint and trim colors.
      vec3 texel=materialSample(int(modelUV.w+.5),uv,dx,dy);
      tone+=blend*.19*(dot(texel,vec3(.299,.587,.114))-.45);
    }
  }
  vec3 R=reflect(-V,N);
  float fres=pow(1.-clamp(dot(N,V),0.,1.),4.);
  float dist=distance(p,eye);
  float visibility=1.;
  if(all(greaterThan(lightPos,vec3(0.002))) && all(lessThan(lightPos,vec3(.998)))){
    float bias=.00020+.00062*(1.-abs(dot(N,lit)));
    vec3 ls=vec3(lightPos.xy,lightPos.z-bias);
    vec2 tex=mix(.61,1.04,smoothstep(8.,85.,dist))/vec2(textureSize(shadows,0));
    visibility=(texture(shadows,ls+vec3(tex,0))+texture(shadows,ls-vec3(tex,0))+
      texture(shadows,ls+vec3(tex.x,-tex.y,0))+texture(shadows,ls+vec3(-tex.x,tex.y,0)))*.25;
  }
  visibility=mix(1.,visibility,shadowPower);
  vec3 color=mat==1?mix(tint,finishPaint.rgb*(.78+.22*max(tint.r,max(tint.g,tint.b))),finishPaint.a):tint*tone;
  vec3 ambient=mix(vec3(.38,.38,.48),vec3(.73,.76,.79),N.y*.5+.5);
  float direct=max(dot(N,lit),0.)*visibility;
  vec3 directColor=mix(vec3(.65,.63,.55),vec3(.81,.43,.19),warmth);
  ambient=mix(ambient,mix(vec3(.40,.46,.53),vec3(.68,.75,.81),N.y*.5+.5),moisture);
  directColor=mix(directColor,vec3(.14,.17,.19),moisture);
  ambient=mix(ambient,mix(vec3(.41,.49,.60),vec3(.78,.84,.91),N.y*.5+.5),powder);
  directColor=mix(directColor,vec3(.41,.40,.42),powder);
  ambient*=exposure;directColor=mix(vec3(.13,.17,.25),directColor,daylight);
  if(japanActive==1){
    // Smoothly fade the moving irradiance grid over one probe spacing.
    vec3 cell=(p-probeOrigin)/probePitch;
    vec3 dims=vec3(textureSize(probeVolume,0));
    vec3 border=min(cell+1.,dims-cell);
    float edge=clamp(min(min(border.x,border.y),border.z),0.,1.);
    if(edge>0.){
      vec3 bounce=textureLod(probeVolume,(cell+.5)/dims,0.).rgb;
      ambient+=bounce*edge;
    }
  }
  vec3 diffuse=color*(ambient+directColor*direct);
  vec3 env=textureLod(skyTex,R,1.).rgb;
  if(dynamicEnv>.5 && (mat==1||mat==2||mat==3||mat==6||mat==8||mat==13)) env=textureLod(reflections,R,mat==6?2.8:mat==8?2.2:1.25).rgb;
  float glint=pow(max(dot(R,lit),0.),90.)*(.13+.87*daylight)*visibility*max(.12,1.-.88*moisture-.52*powder);
  // GGX specular lobe, Schlick Fresnel and separable Smith visibility.
  // Paint uses a dielectric top coat above a colored metallic base.
  if(mat==1||mat==3){
    vec3 H=normalize(V+lit);
    float nv=max(dot(N,V),.01),nl=max(dot(N,lit),.001);
    float nh=clamp(dot(N,H),0.,1.),hv=clamp(dot(H,V),0.,1.);
    float rough=mat==1?.255:.31,alpha=rough*rough,a2=alpha*alpha;
    float d=nh*nh*(a2-1.)+1.;
    float D=a2/(3.14159*d*d+.00001),k=.125*(rough+1.)*(rough+1.);
    float G=nv/(nv*(1.-k)+k)*nl/(nl*(1.-k)+k);
    vec3 f0=mix(vec3(.04),color*color,mat==1?.24:.87);
    vec3 F=f0+(1.-f0)*pow(1.-hv,5.);
    vec3 spec=F*D*G*visibility/(4.*nv)*directColor;
    float coat=.04+.96*pow(1.-nv,5.);
    vec3 base=mix(diffuse,env*mix(vec3(1.),color,.31),mat==1?.18:.73);
    diffuse=mix(base,env,coat)+sqrt(max(vec3(0.),spec))*.64+glint*vec3(.65,.51,.34);
    if(mat==1)diffuse+=.009*(hash(floor(p.xz*1024.))-.5)*(1.-smoothstep(3.,16.,dist));
  }else if(mat==2){
    diffuse=mix(color*.50*exposure,env,.47+fres*.42)+vec3(1.,.66,.32)*glint*.65;

  }else if(mat==4){
    diffuse=color*1.14+color*color*.18;
  }else if(mat==17){
    diffuse=mix(color*ambient,vec3(1.5,1.18,.8),street);
  }else if(mat==18){
    diffuse=mix(color*(.23+.54*localLamp),vec3(2.65,.16,.052),brake);
    float side=dot(p.xz-lampPose.xz,vec2(cos(lampPose.y),-sin(lampPose.y)));
    if(rearSignal.x>.5&&abs(side)<.64)diffuse=vec3(1.3,1.32,1.38);
    if(side*rearSignal.y>.56)diffuse=vec3(1.65,.56,.014);
  }else if(mat==20){
    diffuse=mix(color*(.31+.49*localLamp),vec3(2.55,.157,.054),brake);
  }else if(mat==21){
    float side=dot(p.xz-lampPose.xz,vec2(cos(lampPose.y),-sin(lampPose.y)));
    diffuse=side*rearSignal.y>0.?vec3(2.,.64,.022):color*.54;
  }else if(mat==22){
    diffuse=rearSignal.x>.5?vec3(1.4,1.45,1.52):color*.51;
  }else if(mat==19){
    diffuse=mix(color*.39*exposure,vec3(1.32,1.39,1.46),localLamp);
  }else if(mat==5){
    diffuse*=.84;diffuse+=vec3(.04,.043,.05)*fres;
  }else if(mat==6){
    float patches=noise(p.xz*vec2(.55,.13))*.55+noise(p.xz*.078)*.45;
    float grain=(detail.g-.5)*(1.-smoothstep(16.,100.,dist));
    diffuse*=.77+detail.a*.31;
    float gloss=smoothstep(.48,.85,patches);
    if(dist<110.){
      // Aggregate, repairs and worn tire paths use metres in the road plane.
      float wear=japanActive==1||snow?texture(roadTex,(p.xz-roadGrid.xy)*roadGrid.zw).r*16.:0.;
      float tracks=1.-smoothstep(.06,.45,abs(abs(mod(wear+2.,4.)-2.)-.99));
      float aggregate=(noise(p.xz*21.)-.5)*(1.-smoothstep(8.,49.,dist));
      float joint=abs(fract((p.z+noise(p.xz*.38)*.31)/16.)-.5);
      float seam=1.-smoothstep(.0004,.0025,joint);
      float fade=1.-smoothstep(30.,110.,dist);
      diffuse*=1.+fade*(.19*aggregate-.26*seam-.061*tracks);
      gloss=clamp(gloss+.18*tracks,0.,1.);
    }
    diffuse=diffuse*(.82+.30*patches+grain*.87);
    vec3 baseRoad=diffuse;
    diffuse=mix(diffuse,env,(.02+.12*gloss)*fres);
    diffuse+=vec3(.34,.15,.052)*pow(max(dot(R,sun),0.),26.)*gloss*visibility;
    if(rain){
      vec3 reflected=env;
      if(wetEnabled>.5){
        vec2 coord=gl_FragCoord.xy/viewport;
        vec2 cell=p.xz*1.65;
        float phase=fract(time*1.3+hash(floor(cell)));
        vec2 offset=fract(cell)-.5;
        float ring=sin((length(offset)-phase*.59)*42.)*(1.-phase)*exp(-14.*abs(length(offset)-phase*.59));
        vec2 ripple=offset*ring*.012+vec2(noise(p.xz*1.4+time*.23)-.5,noise(p.xz*.62)-.5)*.004;
        reflected=texture(wetScene,clamp(vec2(coord.x,1.-coord.y)+ripple,vec2(.001),vec2(.999))).rgb;
      }
      float puddle=smoothstep(.31,.67,patches);
      vec3 slick=mix(baseRoad*.69,reflected,(.18+.65*puddle)*(.42+.52*fres));
      diffuse=mix(diffuse,slick,smoothstep(0.,.79,wet));
    }
    if(snow){
      float roadDist=texture(roadTex,(p.xz-roadGrid.xy)*roadGrid.zw).r*16.;
      float tracks=abs(mod(roadDist+1.95,3.9)-1.95);
      float packedSnow=smoothstep(.18,.97,abs(tracks-.82)+.20*(patches-.50));
      float cover=clamp(.14+packedSnow*.43+smoothstep(7.,11.,roadDist)*.34+(patches-.5)*.36,0.,.93);
      vec3 slush=mix(vec3(.53,.62,.70),vec3(.84,.89,.94),.42+patches*.50)*(.79+.21*visibility);
      diffuse=mix(diffuse,slush*exposure,cover*smoothstep(0.,.70,coverSnow));
    }
  }else if(mat==7){
    vec2 q=p.xz;
    float wave=sin(q.x*.93+q.y*.48+time*1.7)+sin(q.x*1.48-q.y*.62+time*2.1)*.45;
    float ripple=(noise(q*2.2+time*.62)-.5)*(1.-smoothstep(12.,80.,dist));
    vec3 waveN=normalize(vec3(wave*.063+ripple*.15,1.,sin(q.x*.8+q.y*.92+time)*.10-ripple*.13));
    vec3 r=reflect(-V,waveN);
    vec3 waterReflection=dynamicEnv>.5?textureLod(reflections,r,2.).rgb:textureLod(skyTex,r,1.).rgb;
    float glitter=pow(max(0.,dot(r,lit)),130.)*mix(.27,1.2,daylight);
    diffuse=mix((rain?vec3(.12,.20,.23):vec3(.075,.27,.30))*exposure,waterReflection,.44+.41*fres)+vec3(1.,.60,.27)*glitter*(rain?.12:1.);
    if(coastal==1)diffuse=mix(diffuse,vec3(.83,.78,.66)*exposure,.58*(1.-smoothstep(0.,2.3,abs(q.x+47.+sin(q.y*.26+time)*.65))));
  }else if(mat==8){
    float u=abs(N.x)>.5?p.z:p.x;
    vec2 panels=vec2(u/2.7,p.y/3.), cell=fract(panels);
    float interior=hash(floor(panels));
    float frame=smoothstep(.015,.045,min(cell.x,1.-cell.x))*smoothstep(.035,.066,min(cell.y,1.-cell.y));
    vec3 glass=mix(tint*.56*exposure,env,.34+.22*fres)*(.85+.19*interior);
    if(interior>mix(.62,.92,daylight))glass=mix(glass,vec3(.98,.74,.43),mix(.85,.38,daylight));
    diffuse=mix(tint*.48*exposure,glass,frame);
  }else if(mat==13){
    // Transmitted color is the resolved room geometry in the framebuffer.
    float reflectance=.10+.76*fres;
    vec3 glassColor=mix(env*tint,env,.62)+glint*.62;
    if(playerMask>.5&&filmDetail.w>=0.){
      vec4 film=weatherCoat(glassColor,N,env,exposure);
      glassColor=film.rgb;reflectance=max(reflectance,.76*film.a);
    }
    pixel=vec4(glassColor,reflectance);
    return;
  }else if(mat==9){
    float vein=noise(p.xz*2.8+p.y*.52);
    float rim=pow(max(dot(-V,lit),0.),4.);
    diffuse=color*(ambient+directColor*abs(dot(N,lit))*(.25+.75*visibility))*(.86+vein*.27);
    diffuse+=vec3(.19,.23,.047)*rim*visibility*daylight*vein;
  }else if(mat==10||mat==11){
    vec2 uv=abs(N.y)>.55?p.xz:abs(N.x)>.55?p.zy:p.xy;
    diffuse*=.72+.095*noise(uv*.63)+.20*detail.a+.31*(detail.g-.25);
    if(dist<85.){
      float grit=hash(floor(uv*42.))-.5;
      float stain=noise(uv*vec2(1.3,.38))-.5;
      diffuse*=1.+(.14*grit+.26*stain)*(1.-smoothstep(15.,85.,dist));
    }
  }
  if(playerMask<.5 && snow && (mat==0||mat==9||mat==10||mat==11)){
    float slope=mat==9?abs(n.y):max(n.y,0.);
    float flake=noise(p.xz*.37)*.65+noise(p.xz*2.4)*.35;
    float accumulation=smoothstep(.33,.85,slope+(.35*flake-.18));
    if(mat==0 && p.y<.04)accumulation*=.27;
    vec3 powder=mix(vec3(.65,.74,.83),vec3(.93,.96,.98),.31+.61*flake)*(.79+.21*visibility);
    diffuse=mix(diffuse,powder*exposure,accumulation*(mat==9?.81:.92)*smoothstep(0.,.70,coverSnow));
  }
  if(dist<123.&&mat!=4&&mat!=17&&mat<18){
    float penumbra=0.;
    if(shadowPower>.002){
      float bias=.000048+.00010*(1.-abs(dot(lit,N)));
      penumbra=max(carShadow(nearMotor,0.,p,bias),carShadow(farMotor,1.,p,bias*4.));
    }
    float contact=0.;
    if(abs(N.y)>.5&&playerMask<.5&&dist<60.){
      for(int i=0;i<32;i++){
        if(i>=contactCount)break;
        vec4 hub=contacts[i];vec2 v=p.xz-hub.xy;
        if(abs(p.y-hub.z)<.46)contact=max(contact,hub.w*(1.-smoothstep(.008,.136,dot(v,v))));
      }
    }
    diffuse*=1.-max(.68*contact,penumbra*shadowPower*(.51-.26*moisture));
    for(int i=0;i<8;i++){
      if(i>=beamCount)break;
      vec4 lamp=beams[2*i],axis=beams[2*i+1];
      vec3 delta=p-lamp.xyz;
      float d=-dot(delta.xz,axis.xy);
      if(d<=0.||d>=axis.w)continue;
      float side=dot(delta.xz,vec2(axis.y,-axis.x));
      float spread=.27+.184*d;
      float cone=(1.-smoothstep(.23*spread,spread,abs(abs(side)-.705)))
          *(1.-smoothstep(.12+.036*d,.33+.086*d,abs(delta.y-d*axis.z)));
      float flux=lamp.w*cone*(1.-smoothstep(6.,axis.w,d));
      if(flux<.0001)continue;
      flux*=transmittance(p,lamp.xyz,0);
      vec3 L=normalize(-delta);
      float sheen=pow(max(0.,dot(reflect(-L,N),V)),20.);
      diffuse+=vec3(.74,.83,.99)*flux*(.39+.51*max(0.,dot(N,L))+wet*(.26+2.4*sheen));
    }
  }
  if(dist<124.&&mat!=4&&mat!=17&&mat!=18&&mat!=19){
    vec2 d=p.xz-carPos.xz;float c=cos(carPos.y),s=sin(carPos.y);
    float ahead=-(s*d.x+c*d.y),side=c*d.x-s*d.y;
    float z=ahead-lampRig.z;
    if(head>.001&&z>-.38&&z<58.){
      float h=p.y-lampRig.y-ahead*headPitch+.036*z;
      float cut=1.-smoothstep(.068+.016*z,.24+.043*z,h);
      float vertical=1.-smoothstep(.24+.052*z,.68+.094*z,abs(h));
      float width=.34+.215*z;
      vec2 off=abs(vec2(side-lampRig.x-.021*z,side+lampRig.x+.021*z))/width;
      vec2 cone=1.-smoothstep(vec2(.16),vec2(1.),off);
      float beam=(max(cone.x,cone.y)+.19*min(cone.x,cone.y))*vertical*cut*smoothstep(-.38,.22,z)
        *(1.-smoothstep(11.,58.,z))/(1.+.00059*z*z);
      vec2 delta=vec2(sign(side)*lampRig.x-side,z);
      vec3 toLamp=vec3(c*delta.x+s*delta.y,lampRig.y+lampRig.z*headPitch-p.y,s*-delta.x+c*delta.y);
      if(beam>.0001&&casterCount>1)beam*=transmittance(p,p+toLamp,1);
      vec3 L=normalize(toLamp);
      float gloss=pow(max(0.,dot(reflect(-L,N),V)),32.);
      float power=.37+.46*max(0.,dot(L,N))+(.17+wet*1.15+float(mat==1)*.91)*gloss;
      diffuse+=vec3(.83,.91,1.)*beam*head*power*(1.-.58*daylight);
    }
    float back=-ahead-tailOffset;
    float height=p.y-lampRig.w;
    if(back>-.35&&back<5.&&height<1.55){
      float width=.57+.22*back;
      float halo=(1.-smoothstep(.0,width,abs(abs(side)-lampRig.x)))*(1.-smoothstep(.67,1.48,abs(height)));
      diffuse+=vec3(.57,.014,.003)*halo*(1.-smoothstep(.01,4.65,back))*(.41+.59*wet)
        *(.16*head+stopLight)*smoothstep(-.35,-.03,back);
    }
    if(signalSide*side>0.&&abs(height)<1.44){
      float distLamp=min(abs(back),abs(z));
      float lateral=abs(side)-.79;
      float pool=1.-smoothstep(.01,1.,.19*distLamp*distLamp+.83*lateral*lateral+.73*height*height);
      diffuse+=vec3(.60,.19,.009)*pool*(.61+.39*wet);
    }
    for(int i=0;i<12;i++){
      if(i>=lampCount)break;
      vec3 l=lamps[i].xyz-p;
      float d2=dot(l,l);
      if(d2>350.||l.y<-.2)continue;
      vec3 direction=l*inversesqrt(d2+.001);
      float pool=lamps[i].w*smoothstep(.20,.74,direction.y)*(1.-smoothstep(96.,350.,d2));
      if(pool<.0001)continue;
      pool*=transmittance(p,lamps[i].xyz,0);
      float spec=pow(max(0.,dot(R,direction)),mix(18.,74.,detail.b));
      diffuse+=vec3(1.,.68,.34)*pool*(.58*max(0.,dot(N,direction))/(1.+.012*d2)
        +spec*(.14+.68*wet));
    }
  }
  if(playerMask>.5&&filmDetail.w>=0.&&mat<=5&&mat!=4)
    diffuse=weatherCoat(diffuse,N,env,exposure).rgb;
  vec3 fog=mix(vec3(.69,.65,.69),vec3(.99,.73,.53),clamp(dot(normalize(p-eye),sun)*.65+.28,0.,1.));
  float haze=(1.-exp(-max(0.,dist-36.)*.00135))*.83;
  fog=mix(fog,vec3(.55,.64,.69),moisture);haze=mix(haze,1.-exp(-max(0.,dist-13.)*.0040),moisture);
  fog=mix(fog,vec3(.74,.82,.88),powder);haze=mix(haze,1.-exp(-max(0.,dist-18.)*.0038),powder);
  if(japanActive==1){
    float air=.00170+.0027*moisture+.0015*powder;
    float veil=1.-exp(-max(0.,dist-45.)*air);
    vec3 horizon=textureLod(skyTex,normalize(p-eye),2.).rgb;
    pixel=vec4(mix(diffuse,horizon,veil),playerMask>.5?.25:mat==6?.5:1.);
    return;
  }
  pixel=vec4(mix(diffuse,fog*exposure,haze),playerMask>.5?.25:mat==6?.5:1.);
}`;
const panelVertex=`#version 300 es
uniform vec2 panel[40];
void main(){gl_Position=vec4(panel[gl_VertexID],0.,1.);}`;
const panelFragment=`#version 300 es
precision mediump float;
out vec4 pixel;
void main(){pixel=vec4(0.);}`;
const bulbVertex=`#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec4 intensity;
layout(location=2) in float diameter;
uniform mat4 vp;
uniform float focal;
out vec4 light;
void main(){
  gl_Position=vp*vec4(pos,1.);
  gl_Position.z-=.057/max(1.,gl_Position.w);
  gl_PointSize=clamp(min(4.,diameter*4.)+focal*diameter/max(.1,gl_Position.w),2.,112.);
  light=intensity;
}`;
const bulbFragment=`#version 300 es
precision highp float;
in vec4 light;
out vec4 pixel;
void main(){
  vec2 d=gl_PointCoord*2.-1.;
  float q=dot(d,d);
  pixel=vec4(light.rgb*light.a*(1.8*exp(-38.*q)+.31*exp(-4.8*q)),0.);
}`;
const shadowVertex=`#version 300 es
layout(location=0) in vec3 pos;
uniform mat4 vp,model;
void main(){gl_Position=vp*model*vec4(pos,1.);}`;
const shadowFragment=`#version 300 es
precision mediump float;
void main(){}`;
const skyVertex=`#version 300 es
out vec2 clip;
void main(){
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  clip=p*2.-1.;gl_Position=vec4(clip,1.,1.);
}`;
const skyHeader=`#version 300 es
precision highp float;
in vec2 clip;out vec4 pixel;
uniform vec3 forward,right,up;
uniform vec2 scale;
`;
const atmosphereSource=skyHeader+cycleUniforms+'uniform sampler2D cloudPlateTex; uniform float cloudTime; uniform int weather; uniform vec2 precipitation;\n'+noiseSource+`
float clouds(vec2 p){return noise(p)*.5+noise(p*2.08+7.)*.255+noise(p*4.1+3.)*.134+noise(p*8.24)*.072+noise(p*17.18)*.039;}
vec3 cycleSky(vec3 sky,vec3 ray,float cloud){
  float high=smoothstep(0.,.85,max(0.,ray.y));
  vec3 dusk=mix(vec3(.18,.14,.24),vec3(.026,.054,.12),high);
  vec3 night=mix(vec3(.080,.105,.168),vec3(.012,.022,.065),high);
  night=mix(night,dusk,4.*daylight*(1.-daylight));
  if(weather==0 && ray.y>.025){
    vec3 grid=ray*164.,cell=floor(grid);
    float seed=hash(cell.xy+cell.z*31.);
    float star=smoothstep(.982,1.,seed)*(1.-smoothstep(.08,.43,length(fract(grid)-.5)));
    night+=vec3(.75,.81,.99)*star*smoothstep(.04,.25,ray.y)*(1.-cloud*.7);
  }
  float moonDist=length(ray+sunVector);
  float moon=(1.-smoothstep(.014,.024,moonDist))+.14*exp(-13.*moonDist);
  night+=vec3(.68,.79,1.)*moon*(weather==1?.12:weather==2?.54:1.);
  return mix(night,sky,daylight);
}
void main(){
  vec3 ray=normalize(forward+right*clip.x*scale.x+up*clip.y*scale.y);
  vec3 sun=sunVector;
  float h=max(0.,ray.y),mu=max(0.,dot(ray,sun));
  float cloudiness=clamp(precipitation.x+precipitation.y,0.,1.);
  vec3 stormy=vec3(0.);
  if(cloudiness>.001){
    bool rain=precipitation.x>precipitation.y;
    vec3 horizon=rain?vec3(.55,.64,.69):vec3(.74,.82,.88);
    vec3 zenith=rain?vec3(.22,.32,.41):vec3(.43,.59,.72);
    vec3 sky=mix(horizon,zenith,smoothstep(.0,.82,h));
    vec2 uv=ray.xz/max(.09,h+.10)*vec2(1.45,2.0);
    float billow=clouds(uv+vec2(13.2+.012*cloudTime,-4.7-.006*cloudTime));
    float veil=smoothstep(.22,.78,billow)*smoothstep(.008,.17,h);
    sky=mix(sky,rain?vec3(.28,.33,.39):vec3(.91,.94,.96),veil*(rain?.88:.91));
    sky+=(rain?vec3(.056,.061,.063):vec3(.23,.22,.19))*pow(mu,rain?8.:21.);
    sky=mix(sky,vec3(.93,.93,.98),precipitation.y*.08);
    if(ray.y<0.)sky=mix(horizon,rain?vec3(.14,.20,.23):vec3(.56,.65,.72),smoothstep(0.,.45,-ray.y));
    stormy=cycleSky(sky,ray,veil);
  }
  vec3 horizon=mix(vec3(.79,.70,.73),vec3(1.,.71,.48),pow(mu,2.));
  horizon=mix(vec3(.68,.82,.91),horizon,warmth);
  vec3 sky=mix(horizon,mix(vec3(.10,.38,.70),vec3(.18,.42,.58),warmth),smoothstep(0.,.85,pow(h,.78)));
  sky+=mix(vec3(.12,.14,.15),vec3(.19,.083,.027),warmth)*pow(mu,8.);
  vec2 uv=ray.xz/max(.035,h+.075)*vec2(1.29,2.64);
  float f=clouds(uv+vec2(2.5+.009*cloudTime,-7.4-.005*cloudTime));
  float cover=smoothstep(.48,.66,f)*smoothstep(.005,.12,h);
  vec3 cloud=mix(vec3(1.,.75,.57),vec3(.55,.52,.58),smoothstep(.49,.77,f));
  cloud=mix(cloud,vec3(.83,.77,.77),h*.45);
  sky=mix(sky,mix(vec3(.86,.90,.94)-smoothstep(.49,.77,f)*.26,cloud,warmth),cover*.78);
  float az=atan(ray.x,-ray.z);
  float fold=acos(cos(az*3.+.3))*(1./3.141593);
  float sy=clamp(h*2.55+.07,0.,1.);
  vec3 plate=texture(cloudPlateTex,vec2(fold,sy)).rgb;
  float weight=(.23+.72*pow(mu,2.))*(1.-smoothstep(.38,.83,h));
  sky=mix(sky,plate,weight*warmth);
  float angle=length(ray-sun);
  sky+=vec3(.27,.16,.05)*exp(-angle*13.);
  // The solar disc is drawn in the final sky pass, independently of caching.
  if(ray.y<0.)sky=mix(horizon,vec3(.17,.24,.26),smoothstep(.0,.35,-ray.y));
  pixel=vec4(mix(cycleSky(sky,ray,cover),stormy,cloudiness),1.);
}`;
const skySampleSource=skyHeader+`uniform samplerCube skyTex;
uniform vec3 liveSun;
uniform vec2 skyMotion;
vec3 polar(vec3 ray){
  if(skyMotion.y<.001||ray.y<.07||ray.z>.08)return vec3(0.);
  float drift=skyMotion.x*.107;
  float a=atan(ray.x,-ray.z)+.025*ray.y;
  float fold=a+.105*sin(4.*a+drift)+.035*cos(a*8.-drift*.61);
  float edge=.252+.103*sin(2.75*fold-drift)+.034*sin(9.*fold+.63*drift)+.009*cos(19.*a+drift);
  float high=.415+.088*sin(4.4*fold+.75*drift)+.055*cos(6.*a+drift);
  float u=ray.y-edge,v=ray.y-high;
  float rayA=.66+.16*sin(37.*fold+1.5*drift)+.10*cos(59.*a-2.4*drift)+.08*sin(161.*fold+drift);
  float rayB=.46+.20*sin(28.*fold-drift)+.11*sin(119.*a+drift);
  float body=rayA*smoothstep(-.024,.021,u)*exp(-max(0.,u)*8.7);
  float veil=rayB*smoothstep(-.04,.019,v)*exp(-max(0.,v)*6.4);
  vec3 color=mix(vec3(.07,.65,.33),vec3(.65,.28,.74),smoothstep(.04,.31,u));
  return (body*color+veil*vec3(.14,.25,.49))*skyMotion.y*(1.-smoothstep(.55,1.64,abs(a)));
}
uniform float transmission;

// A short view ray through a moving layer of tileable, three-dimensional
// density. Per-sample sun transmittance shades cloud interiors at grazing light.
uniform highp sampler3D cloudNoise;
uniform int cloudSteps;
vec4 integrateCloud(vec3 ray,float day,float sunward){
  if(ray.y<.021||cloudSteps==0)return vec4(0.);
  vec2 drift=skyMotion.x*vec2(.0011,.00037);
  float storm=1.-transmission;
  float depth=0.,brightness=0.,span=1./float(cloudSteps);
  for(int i=0;i<14;i++){
    if(i>=cloudSteps||depth>.975)break;
    float f=(float(i)+.5)*span;
    vec3 loc=ray*((.36+.135*f)/max(.09,ray.y));
    loc.xz+=drift;
    float density=textureLod(cloudNoise,loc,0.).r;
    if(cloudSteps>=6)density+=.24*(textureLod(cloudNoise,loc*3.81-drift.xyx*.37,0.).r-.5);
    float taper=smoothstep(0.,.27,f)*(1.-smoothstep(.62,1.,f));
    float amount=smoothstep(.49,.7,density+.12*storm-.17*(1.-taper));
    if(amount<.002)continue;
    float cap=textureLod(cloudNoise,loc+liveSun*.055,0.).r;
    float shadow=exp(-4.8*max(0.,cap-.39)*(1.-.87*f));
    float opacity=(1.-depth)*(1.-exp(-amount*span*3.9));
    brightness+=opacity*(.29+.20*f+.51*shadow);
    depth+=opacity;
  }
  float rim=pow(sunward,14.)*transmission;
  vec3 light=mix(vec3(1.22,.60,.31),vec3(1.,.995,.98),smoothstep(.0,.38,liveSun.y));
  vec3 color=mix(vec3(.085,.11,.18),vec3(.42,.52,.65),day);
  color=mix(color,light*(.20+.86*day)+vec3(.38,.21,.07)*rim,brightness/max(depth,.001));
  return vec4(color*(1.-.28*storm),depth*smoothstep(.03,.19,ray.y)*.85);
}

void main(){
  vec3 ray=normalize(forward+right*clip.x*scale.x+up*clip.y*scale.y);
  vec3 sky=textureLod(skyTex,ray,0.).rgb;
  sky+=polar(ray);
  float night=1.-smoothstep(-.24,.02,liveSun.y);
  float moon=length(ray+liveSun);
  vec3 cell=ray*301.;
  float star=fract(sin(dot(floor(cell),vec3(12.9898,78.233,44.71)))*43758.54);
  float spark=smoothstep(.991,1.,star)*(1.-smoothstep(.08,.47,length(fract(cell)-.5)));
  sky+=night*transmission*smoothstep(.015,.24,ray.y)*vec3(.64,.81,1.)*
    (spark*.74+.29*(1.-smoothstep(.014,.017,moon))+.11*exp(-18.*moon));
  float day=smoothstep(-.21,.13,liveSun.y);
  float mu=max(0.,dot(ray,liveSun));
  float path=1./max(.09,.12+ray.y);
  vec3 scatter=1.-exp(-vec3(.021,.044,.093)*path);
  sky+=day*transmission*(scatter*(.09+.047*mu*mu)+vec3(.19,.105,.043)*pow(mu,34.));
  vec4 layer=integrateCloud(ray,day,mu);
  sky=mix(sky,layer.rgb,layer.a);
  sky+=(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5)/255.;
  float separation=length(ray-liveSun);
  float width=max(.00055,fwidth(separation));
  float disc=1.-smoothstep(.017-width,.017+width,separation);
  float light=(1.-layer.a)*transmission*smoothstep(-.018,.025,liveSun.y);
  sky+=vec3(.19,.12,.05)*exp(-separation*17.)*light;
  pixel=vec4(mix(sky,vec3(2.05,1.63,1.21),disc*light),1.);
}`;
