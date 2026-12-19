'use strict';
// Listener axes use Web Audio's right-handed -Z forward convention. Doppler
// is calculated explicitly, because panners only handle direction and range.
class MotorAudio {
  constructor(){
    const a=this.ctx=new (window.AudioContext||window.webkitAudioContext)();
    this.volume=a.createGain();this.volume.gain.value=0;
    const limiter=a.createDynamicsCompressor();
    limiter.threshold.value=-13;limiter.ratio.value=4;
    this.volume.connect(limiter);limiter.connect(a.destination);
    // A short, decorrelated stereo impulse approximates roadside and tunnel
    // reflections. Send only the dry sources back through the convolver.
    if(a.createConvolver){
      const ir=a.createBuffer(2,Math.floor(.86*a.sampleRate),a.sampleRate);
      for(let ch=0;ch<2;ch++){
        const samples=ir.getChannelData(ch);
        for(let i=0;i<samples.length;i++){
          const t=i/a.sampleRate;
          if(t>.018)samples[i]=(Math.random()*2-1)*Math.exp(-6.8*t)*.35;
        }
        for(const d of [.027,.051,.079])samples[Math.round((d+ch*.002)*a.sampleRate)]=.85;
      }
      this.verb=a.createConvolver();this.verb.buffer=ir;this.send=a.createGain();
      this.send.gain.value=0;this.verb.connect(this.send);this.send.connect(this.volume);
    }
    this.engine=this.voice(7,true);
    this.near=Array.from({length:5},()=>this.voice(4,false));
    const buffer=a.createBuffer(1,Math.floor(2*a.sampleRate),a.sampleRate),channels=buffer.getChannelData(0);
    for(let i=0;i<channels.length;i++)channels[i]=Math.random()*2-1;
    this.noise=(type,frequency,Q)=>{
      const output=this.source(5),sound=a.createBufferSource();
      sound.buffer=buffer;sound.loop=true;
      output.filter.type=type;output.filter.frequency.value=frequency;output.filter.Q.value=Q;
      sound.connect(output.filter);sound.start(0,Math.random());
      return output;
    };
    this.road=this.noise('lowpass',810,.7);
    this.wind=this.noise('lowpass',550,.55);
    this.rain=this.noise('bandpass',3700,.65);
    this.slide=this.noise('bandpass',1330,6);
    this.nitroJet=this.noise('bandpass',1200,.8);
    this.blade=this.noise('bandpass',410,1.7);
    this.spool=this.noise('bandpass',1700,12);
    this.discharge=this.noise('highpass',1900,.7);
    this.bump=this.noise('lowpass',240,1.1);
    this.clack=this.noise('bandpass',560,1.6);
    this.verge=this.noise('bandpass',2400,.72);
    // Bake original sample loops at 1800 RPM. Each period models two
    // rotations of a four-stroke crank, with an individual firing pattern.
    this.pipes=this.source(6);this.layers=[];
    for(const [id,count,decay] of [['vermilion',8,14],['vortex',6,21],['apex',4,28],['supra',6,15]]){
      const sound=a.createBufferSource(),mix=a.createGain(),n=Math.round(a.sampleRate/15);
      const buf=a.createBuffer(1,n,a.sampleRate),wave=buf.getChannelData(0);
      for(let i=0;i<n;i++){
        let v=0;
        for(let j=0;j<count;j++){
          const t=(i/n+1-(j+(j%2)*.065)/count)%1;
          v+=(1+.17*Math.cos(j*2.1))*Math.exp(-t*decay)*
            (Math.sin(2*Math.PI*(count+1)*t)+.36*Math.sin(2*Math.PI*count*2*t));
        }
        wave[i]=Math.tanh(v*1.8);
      }
      sound.buffer=buf;sound.loop=true;mix.gain.value=0;
      sound.connect(mix);mix.connect(this.pipes.filter);sound.start();
      this.layers.push({id,sound,mix});
    }
  }
  source(reference){
    const a=this.ctx,filter=a.createBiquadFilter(),gain=a.createGain(),pan=a.createPanner();
    filter.type='lowpass';filter.Q.value=.72;gain.gain.value=0;
    try{pan.panningModel='HRTF'}catch{pan.panningModel='equalpower'}
    pan.distanceModel='inverse';pan.refDistance=reference;pan.rolloffFactor=.85;pan.maxDistance=145;
    filter.connect(gain);gain.connect(pan);pan.connect(this.volume);if(this.verb)pan.connect(this.verb);
    return {filter,gain,pan};
  }
  voice(reference,player){
    const out=this.source(reference),a=this.ctx;
    const tone=(type,level)=>{
      const wave=a.createOscillator(),mix=a.createGain();wave.type=type;mix.gain.value=level;
      wave.connect(mix);mix.connect(out.filter);wave.start();return wave;
    };
    out.base=tone('sawtooth',.56);out.harmonic=tone('triangle',.42);
    if(player)out.low=tone('sine',.23);
    return out;
  }
  // Two sustained trumpet pitches with independent attack and release.
  // Reuse the nodes for the entire drive, including multi-finger presses.
  horn(on){
    if(!this.trumpet){
      if(!on)return;
      const h=this.trumpet=this.voice(6,false);
      h.base.frequency.value=405;h.harmonic.frequency.value=507;
      h.filter.frequency.value=1940;h.filter.Q.value=1.2;
    }
    this.honking=on;
    this.set(this.trumpet.gain.gain,on?.31:0,on?.008:.025);
  }
  static doppler(rx,ry,rz,listener,source){
    const length=Math.hypot(rx,ry,rz)||1;
    const radial=v=>Math.min(130,Math.max(-130,(rx*v[0]+ry*v[1]+rz*v[2])/length));
    return (343+radial(listener))/(343+radial(source));
  }
  // A small ramp removes zipper noise as position updates arrive.
  set(param,value,time=.036){param.setTargetAtTime(value,this.ctx.currentTime,time)}
  vector(node,name,xyz){
    if(node[name+'X'])for(let i=0;i<3;i++)this.set(node[name+'XYZ'[i]],xyz[i],.017);
    else if(name==='position')node.setPosition(...xyz);
  }
  place(out,pos,level){
    this.vector(out.pan,'position',pos);this.set(out.gain.gain,level);
  }
  motor(out,pitch,tone){
    this.set(out.base.frequency,pitch);this.set(out.harmonic.frequency,pitch*2.012);
    if(out.low)this.set(out.low.frequency,pitch*.502);
    this.set(out.filter.frequency,tone,.06);
  }
  tick(speed,load,on,view=camera,p=car,others=[],climate=null,blade=0){
    if(this.audible!==Boolean(on&&view)){
      this.audible=Boolean(on&&view);
      this.set(this.volume.gain,this.audible ? .65 : 0,.04);
    }
    if(!on||!view||!climate)return;
    // At most 60 spatial updates/sec. AudioParams interpolate between them.
    if(this.lastMix!=null&&this.ctx.currentTime-this.lastMix<.015)return;
    const mixStep=this.ctx.currentTime-(this.lastMix??this.ctx.currentTime);
    this.lastMix=this.ctx.currentTime;
    const listener=this.ctx.listener,e=view.eye;
    this.vector(listener,'position',e);
    if(listener.forwardX){
      this.vector(listener,'forward',view.forward);this.vector(listener,'up',view.up);
    }else listener.setOrientation(...view.forward,...view.up);
    const rpm=p.power.rpm,ms=Math.abs(speed),loadNow=p.power.throttle??p.pedalGas??+load??0;
    const cabin=view.mode===4||view.mode===6,tunnel=climate.tunnel||0;
    if(this.send)this.set(this.send.gain,.042+.48*tunnel+(world.districtAt?.(p.x,p.z)==='Shibuya'?.072:0),.115);
    const engineHz=rpm/(p.model==='apex'?30:p.model==='vortex'?39:p.model==='supra'?40:45);
    const s=Math.sin(p.yaw),c=Math.cos(p.yaw),vel=[p.vx,p.vy,p.vz];
    const behind=(d,h)=>[p.x+s*d,p.heave+h,p.z+c*d];
    if(this.trumpet)this.place(this.trumpet,behind(-1.6,.68),this.honking?.31:0);
    const running=p.ignitionOff?0:1;
    this.place(this.engine,behind(p.model==='supra'?-1.14:.92,.7),running*(.103+.085*loadNow));
    this.motor(this.engine,engineHz,(280+.115*rpm+loadNow*320)*(cabin?.56:1));
    for(const layer of this.layers){
      if(layer.sound.playbackRate)this.set(layer.sound.playbackRate,rpm/1800,.024);
      this.set(layer.mix.gain,layer.id===p.model?1:0);
    }
    this.place(this.pipes,behind(2.26,.28),running*(.096+loadNow*.219)*(cabin?.47:1));
    this.set(this.pipes.filter.frequency,(cabin?315:670)+rpm*(cabin?.044:.16));
    const boost=p.power.boostKPa/100,turbo=p.preset.aspiration==='Turbo';
    this.place(this.spool,behind(-1,.74),running*boost*(turbo?.11:.045));
    this.set(this.spool.filter.frequency,920+boost*1650+rpm*.16);
    const vent=turbo&&this.prevLoad-loadNow>.27?boost:0;
    this.prevLoad=loadNow;
    this.vent=Math.max(vent,(this.vent||0)*Math.exp(-mixStep*7));
    this.place(this.discharge,behind(-1,.78),running*this.vent*.14);
    const shunt=p.wheels.reduce((m,w)=>Math.max(m,Math.abs(w.damperSpeed||0)),0);
    this.place(this.bump,behind(.5,.3),Math.min(.68,Math.max(0,shunt-.19)*.23+(p.impact||0)*.15));
    const shift=p.power.shiftLeft/(p.power.shiftPeriod||1);
    this.place(this.clack,behind(.2,.34),.33*shift*shift+.016*(ms/30));
    this.set(this.clack.filter.frequency,460+ms*22);
    const surf=p.wheels[0].surface;
    const grit=surf==='Gravel'?1:surf==='Grass'?.62:0,soft=surf==='Snow'||surf==='Ice';
    const shore=world.id==='solana'?1-lightRamp(0,85,p.x):world.id==='japan'?lightRamp(800,1200,p.z):0;
    this.place(this.verge,[p.x-5,p.heave+1,p.z+2],(1-tunnel)*(.025+shore*.052)*(1-lightRamp(8,42,ms)));
    this.set(this.verge.filter.frequency,shore?430+50*Math.sin(p.tick*.003):1850);
    this.place(this.road,behind(1.2,.18),Math.min(.34,.0043*ms)*(1+.75*climate.wet+grit*.9)*(cabin?.54:1));
    this.set(this.road.filter.frequency,(soft?290:surf==='Grass'?440:grit?1760:610)+ms*11+1040*climate.wet);
    const slip=Math.max(...p.wheels.map(w=>Math.abs(w.slipAngle)+.45*Math.abs(w.slipRatio)));
    this.place(this.slide,behind(1.5,.27),(grit||soft?.095:.23)*lightRamp(.08,.34,slip)*lightRamp(.5,6,ms));
    this.set(this.slide.filter.frequency,1020+ms*10+Math.min(380,190*slip));
    this.place(this.rain,[e[0]+.5,e[1]+2,e[2]-.3],climate.rain*.105);
    this.place(this.wind,[e[0]-climate.windX,e[1]+.6,e[2]-climate.windZ],
      (cabin?.33:1)*Math.min(.32,.0037*ms+.011*Math.hypot(climate.windX,climate.windZ)));
    const jet=p.nitro?.level||0;
    this.place(this.nitroJet,behind(2,.34),jet*(cabin?.095:.19));
    this.set(this.nitroJet.filter.frequency,730+rpm*.13+jet*800);
    this.place(this.blade,behind(-1,1),blade*.09);
    // Stable voice ownership prevents two passing cars swapping sides in stereo.
    const picks=others.filter(v=>!v.parked&&!v.paused).map(v=>({v,
      key:v.id!=null?'peer'+v.id:v,range:Math.hypot(v.x-e[0],v.z-e[2])}))
      .filter(o=>o.range<106).sort((a,b)=>a.range-b.range).slice(0,this.near.length);
    for(const out of this.near)if(!picks.some(q=>q.key===out.key)){
      out.key=null;this.set(out.gain.gain,0,.055);
    }
    for(const {v,key,range} of picks){
      const out=this.near.find(n=>n.key===key)||this.near.find(n=>n.key==null);
      out.key=key;
      const motion=v.motion??v.speed,pos=[v.x,(v.heave??v.elevation??0)+.67,v.z];
      const velocity=[v.vx??-Math.sin(v.yaw)*motion,0,v.vz??-Math.cos(v.yaw)*motion];
      const shift=MotorAudio.doppler(pos[0]-e[0],pos[1]-e[1],pos[2]-e[2],vel,velocity);
      const blocked=DriveView.obstruction(world,e,pos)<.995;
      this.place(out,pos,(blocked?.037:.117)*(1-lightRamp(74,106,range)));
      this.motor(out,(42+Math.abs(motion)*3.1+(v.throttle?24:0))*shift,
          blocked?285:Math.max(760,2300-13*range));
    }
  }
}
