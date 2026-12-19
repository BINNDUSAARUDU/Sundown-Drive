// Atmospheric panoramas live in world space. The same radiance field lights the
// WebGL sky/reflection cubemaps and supplies the software renderer's horizon.
const JapanSky = (() => {
  const TAU = 2 * Math.PI;
  const saturate = x => Math.max(0, Math.min(1, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = x => { const t = saturate(x); return t * t * (3 - 2 * t); };

  // Aerosol, sea spray, mountain clarity, cloud cover, cloud origin, city glow.
  // Panoramas meet continuously: these six optical controls interpolate when
  // the driver crosses a region boundary.
  const profiles = Object.freeze({
    tokyo:      [.70,.16,.04,.36, 2.3,.94],
    nangan:     [.33,.88,.08,.30, 7.4,.19],
    shimanoyama:[.61,.25,.38,.62,12.2,.08],
    ohtani:     [.35,.11,.23,.38,15.7,.27],
    minamino:   [.48,.38,.14,.45,20.1,.13],
    ito:        [.42,.79,.17,.43,23.6,.31],
    legends:    [.24,.96,.11,.31,29.1,.03],
    hokubu:     [.29,.14,.59,.52,33.5,.07],
    takashiro:  [.36,.21,.50,.35,39.8,.24],
    sotoyama:   [.10,.04,.98,.25,44.6,.025]
  });

  const lattice = new Float32Array(256 * 256);
  let seed = 10683;
  for (let i = 0; i < lattice.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    lattice[i] = seed / 4294967296;
  }
  function noise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const u = smooth(x - ix), v = smooth(z - iz);
    const a = ((iz & 255) << 8), b = (((iz + 1) & 255) << 8);
    const left = ix & 255, right = (ix + 1) & 255;
    return mix(mix(lattice[a + left], lattice[a + right], u),
               mix(lattice[b + left], lattice[b + right], u), v);
  }
  function features(x, z) {
    // The rotated second octave breaks the grid orientation of the first.
    return .54 * noise(x,z) + .28 * noise(1.61*x-1.22*z+11,1.22*x+1.61*z) +
           .13 * noise(3.3*x+2.6*z,3.3*z-2.6*x+14) + .05 * noise(x*8.2,z*8.2);
  }

  function model(optics, climate, cycle) {
    return {optics:optics.slice(), rain:saturate(climate.rain || 0),
      snow:saturate(climate.snow || 0), aurora:saturate(climate.aurora || 0),
      t:climate.time || 0, day:cycle.day, warm:cycle.warm, sun:cycle.sun.slice()};
  }
  function writeSample(s, x, y, z, az, out, k) {
    const [haze, marine, alpine, coverage, offset, urban] = s.optics;
    const h = Math.max(0, y), horizon = Math.exp(-6*h);
    const mu = Math.max(-1,Math.min(1,x*s.sun[0]+y*s.sun[1]+z*s.sun[2]));
    const storm = saturate(.90*s.rain + .64*s.snow);
    // Rayleigh-rich zenith and thicker, forward-scattering lower atmosphere.
    const elevation = Math.sqrt(smooth(h)), dusk = s.warm;
    const glow = Math.max(0, mu) ** 7 * (1 - .87*storm);
    let r = mix(177+34*haze+12*marine,38-21*alpine,elevation);
    let g = mix(207+9*marine-10*haze,103-28*alpine,elevation);
    let b = mix(222+12*marine,166-16*alpine,elevation);
    r += (23+32*horizon)*dusk + (12+23*dusk)*glow;
    g += (-20*horizon+3)*dusk + (9+4*dusk)*glow;
    b -= (32*horizon+7)*dusk;
    const opacity = saturate(storm*(.86+.12*horizon));
    r=mix(r,152-81*elevation+22*s.snow,opacity);
    g=mix(g,166-78*elevation+23*s.snow,opacity);
    b=mix(b,177-73*elevation+24*s.snow,opacity);

    let cloud = 0;
    if (y > -.025) {
      // Two atmospheric layers intersect the viewing ray at different depths.
      // At very low elevations, haze hides the compressed horizontal plane.
      const alt = 1/(h+.115), drift=s.t*.011;
      const u=x*alt*1.4+offset+drift, v=z*alt*1.27-offset*.41+drift*.36;
      const f=features(u,v);
      const base=.651-coverage*.19-.20*storm;
      cloud=smooth((f-base)*5.6)*smooth((y+.022)*9)*(1-.22*horizon);
      const rim=smooth((f-base)*13)*(1-smooth((f-base-.035)*12));
      const glowEdge=rim*Math.max(0,mu)**4*(1-storm);
      const depth=saturate((f-base)*3.3 + storm*.36);
      r=mix(r,243-99*depth-27*storm+12*dusk+17*glowEdge,cloud);
      g=mix(g,246-90*depth-24*storm-20*dusk+14*glowEdge,cloud);
      b=mix(b,246-77*depth-19*storm-45*dusk+9*glowEdge,cloud);
      const feather=smooth((noise(x*alt*1.26-drift*.45+17,z*alt*4.8+offset*.11)-.56)*2.8);
      const cirrus=feather*smooth(h*3)*(.14+.07*marine)*(1-cloud)*(1-storm);
      r=mix(r,240,cirrus);g=mix(g,238,cirrus);b=mix(b,234,cirrus);
    } else {
      const ground = smooth(-y*3);
      r=mix(r,51+45*s.snow,ground);g=mix(g,62+51*s.snow,ground);b=mix(b,71+53*s.snow,ground);
    }
    // The angular disc is slightly enlarged so the lower-resolution driving
    // mirror still resolves it. Pixel footprint filtering preserves highlights.
    const distance=Math.sqrt(Math.max(0,2-2*mu));
    const through=(1-cloud*.85)*(1-storm*.89);
    // The final pass places the disc at the current solar angle.
    const halo=Math.exp(-distance*(16+10*alpine)) * through;
    r+=36*halo;g+=26*halo;b+=12*halo;

    if (s.day<.999) {
      const low=Math.exp(-4.2*h), city=urban*low*(.3+.7*(.5+.5*z));
      const twilight=4*s.day*(1-s.day)*low;
      let nr=3+14*low+42*city+29*twilight, ng=7+17*low+13*city+12*twilight;
      let nb=18+25*low+7*city+14*twilight;
      const moonDist=Math.sqrt(Math.max(0,2+2*mu));
      const moon=(smooth((.034-moonDist)/.018)+.13*Math.exp(-24*moonDist))*(1-cloud*.92)*(1-storm*.9);
      nr+=177*moon;ng+=201*moon;nb+=228*moon;
      if (y>.025) {
        // Hash direction-space cells for a stationary stellar field. Night
        // clouds and metropolitan light pollution diminish both polar light and stars.
        const fixed=lattice[(((Math.floor((y+1)*153)+Math.floor(z*123)*17)&255)<<8)+(Math.floor(x*497)&255)];
        const stars=smooth((fixed-.987)*78)*(.74-.46*urban)*smooth(h*5)*(1-cloud)*(1-storm);
        nr+=103*stars;ng+=114*stars;nb+=134*stars;
        if(s.aurora>.006 && storm<.99) {
          // Two folded, north-facing curtains. The bright green lower edge
          // spreads upward into quieter violet columns over the dark sky.
          const north=smooth((-z+.49)/1.25), a=az, phase=s.t*.052;
          const fold=.22+.065*Math.sin(3*a+phase)+.047*Math.sin(7*a-phase*.36);
          const rib=.53+.47*noise(a*41+phase*.8,y*2+offset*.08);
          const veil=(e,span) => smooth((e+.015)/.028)*Math.exp(-Math.max(0,e)/span);
          const first=y-fold, second=y-fold-.085-.037*Math.sin(4*a-phase);
          const band=(veil(first,.12)+.58*veil(second,.16))*rib;
          const violet=smooth((Math.max(first,second)-.055)*6);
          const strength=.14*band*north*s.aurora*(1-storm)*(1-cloud*.85)*(.94-.62*urban);
          nr+=strength*(14+75*violet);ng+=strength*(132-65*violet);nb+=strength*(77+47*violet);
        }
      }
      r=mix(nr,r,s.day);g=mix(ng,g,s.day);b=mix(nb,b,s.day);
    }
    // The outer ranges sit beyond the streamed road mesh. Two distinct
    // ridges maintain a continuous horizon during a 360-degree camera turn.
    if(alpine>.10&&y>-.01&&y<.34){
      const relief=features(3.1*x+9,3.1*z+6);
      const striation=noise(x*47+1,z*47+9);
      const ridge=(.06+.26*relief+.036*striation)*alpine;
      const edge=smooth((ridge-y)*150);
      if(edge>0){
        const sunward=.5+.5*Math.sin(az*7+striation*3);
        const shade=.46+.30*sunward+.12*striation;
        const ice=smooth((y-.11+.055*striation)*17)*alpine;
        const depth=smooth((ridge*.60-y+.035*noise(9*x,9*z))*65);
        const peak=ice*(1-depth*.68);
        const opacity=edge*(.86-.42*storm);
        const light=(.12+.88*s.day)*shade;
        r=mix(r,light*(143+120*peak-39*depth)+8,opacity);
        g=mix(g,light*(165+97*peak-26*depth)+11,opacity);
        b=mix(b,light*(185+78*peak-20*depth)+19,opacity);
      }
    }
    out[k]=Math.max(0,Math.min(255,r));out[k+1]=Math.max(0,Math.min(255,g));
    out[k+2]=Math.max(0,Math.min(255,b));out[k+3]=255;
  }

  function panorama(w,h) {
    const bytes = new Uint8ClampedArray(w*h*4);
    const az = new Float32Array(w), sin = new Float32Array(w), cos = new Float32Array(w);
    for(let i=0;i<w;i++){az[i]=((i+.5)/w-.5)*TAU;sin[i]=Math.sin(az[i]);cos[i]=Math.cos(az[i]);}
    return {w,h,bytes,packed:new Uint32Array(bytes.buffer),az,sin,cos};
  }
  function fillRow(map, row, snapshot) {
    const lat=((row+.5)/map.h-.5)*Math.PI, y=Math.sin(lat), ring=Math.cos(lat);
    for(let i=0;i<map.w;i++)writeSample(snapshot,map.sin[i]*ring,y,-map.cos[i]*ring,map.az[i],map.bytes,(row*map.w+i)*4);
  }

  class Panorama {
    constructor(gpu) { this.gpu=gpu; this.lastTime=null; this.current=null; this.back=null; this.job=null; }
    update(c,cycle) {
      const target=profiles[c.region] || profiles.ohtani, t=Number.isFinite(c.time)?c.time:0;
      const reset=this.lastTime===null || t<this.lastTime || t-this.lastTime>20;
      const factor=reset?1:1-Math.exp(-(t-this.lastTime)*.75);
      this.lastTime=t;
      if(reset){this.optics=target.slice();this.job=null;this.current=null;this.nextTime=t;}
      else for(let i=0;i<target.length;i++)this.optics[i]=mix(this.optics[i],target[i],factor);
      let changed=false;
      if(!this.current) {
        // Show a complete coarse panorama immediately, then refine it across frames.
        this.current=panorama(this.gpu?288:160,this.gpu?108:60);
        const s=model(this.optics,c,cycle);
        for(let j=0;j<this.current.h;j++)fillRow(this.current,j,s);
        changed=true;
      }
      if(!this.job && t>=this.nextTime) {
        const level=typeof WeatherGraphics==='undefined'?1:WeatherGraphics.prefs.cloud;
        const w=this.gpu?[640,896,1152,1536][level]:[320,416,512,640][level],h=Math.round(w*.40625);
        if(this.back?.w!==w)this.back=panorama(w,h);
        this.job={row:0,snapshot:model(this.optics,c,cycle)};
      }
      if(this.job) {
        const end=performance.now()+(this.gpu?1.65:.84);
        do {fillRow(this.back,this.job.row++,this.job.snapshot);}
        while(this.job.row<this.back.h && performance.now()<end);
        if(this.job.row===this.back.h) {
          const old=this.current;this.current=this.back;this.back=old;
          this.job=null;this.nextTime=t+(cycle.day<.3 && c.aurora>.05?.60:1.05);changed=true;
        }
      }
      return changed;
    }
    sample(x,y,z) {
      const m=this.current;
      // Bilinear angular filtering also wraps the panorama's meridian.
      const u=(Math.atan2(x,-z)/TAU+.5)*m.w-.5;
      const v=Math.max(0,Math.min(m.h-1,(Math.asin(Math.max(-1,Math.min(1,y)))/Math.PI+.5)*m.h-.5));
      const x0=Math.floor(u),y0=Math.floor(v),a=u-x0,b=v-y0;
      const left=(x0+m.w)%m.w,right=(left+1)%m.w;
      const base=y0*m.w,below=Math.min(y0+1,m.h-1)*m.w;
      const i=(base+left)*4,j=(base+right)*4,k=(below+left)*4,l=(below+right)*4;
      const data=m.bytes,wa=(1-a)*(1-b),wb=a*(1-b),wc=(1-a)*b,wd=a*b;
      let rgb=0xff000000;
      for(let channel=0;channel<3;channel++){
        const value=data[i+channel]*wa+data[j+channel]*wb+data[k+channel]*wc+data[l+channel]*wd;
        rgb|=Math.round(value)<<(8*channel);
      }
      return rgb;
    }
  }
  const fragment = `#version 300 es
precision highp float;
in vec2 clip; out vec4 pixel; uniform vec3 forward,right,up;
uniform vec2 scale; uniform sampler2D japanSkyTex;
void main(){
  vec3 d=normalize(forward+right*clip.x*scale.x+up*clip.y*scale.y);
  vec2 uv=vec2(atan(d.x,-d.z)*0.15915494309+.5,asin(clamp(d.y,-1.,1.))*0.31830988618+.5);
  pixel=textureLod(japanSkyTex,uv,0.);
}`;
  return Object.freeze({Panorama,fragment});
})();
