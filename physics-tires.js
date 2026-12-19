/* Eight independently sampled tread elements, four massless wheel sweeps and
   progressive suspension. SI units throughout, temperatures in degrees Celsius.
   This is an original brush-style model, calibrated for this game's cars. */
const TireDynamics=(()=>{
  'use strict';
  const g=9.80665,rad=Math.PI/180,clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
  // Reference mu (dimensionless), rolling coefficient and sideslip stiffness scale.
  const surfaces=Object.freeze({
    'Dry Asphalt':{mu:1.06,rolling:.012,lateral:1},
    'Wet Asphalt':{mu:.84,rolling:.016,lateral:.86},
    'Standing Water':{mu:.53,rolling:.028,lateral:.67},
    Snow:{mu:.40,rolling:.040,lateral:.57},
    Ice:{mu:.155,rolling:.015,lateral:.40},
    Grass:{mu:.52,rolling:.063,lateral:.56},
    Gravel:{mu:.65,rolling:.045,lateral:.66}
  });
  // Compound temperature window, peak dry coefficient multiplier and water response.
  const compounds={
    road:{opt:48,grip:1.00,wet:.97,pressure:230},
    sport:{opt:64,grip:1.17,wet:.86,pressure:198},
    slick:{opt:83,grip:1.42,wet:.63,pressure:170}
  };
  function compoundFor(id,fallback){
    const known=value=>Object.prototype.hasOwnProperty.call(compounds,value);
    return compounds[known(id)?id:known(fallback)?fallback:'road'];
  }
  // Representative central positions of two shoulders by four longitudinal strips.
  const strips=[-.75,-.25,.25,.75],shoulders=[-.52,.52];
  const axle=(i)=>i<2?'front':'rear';
  // Solve k*x*(1+.32*(x/travel)^2)=static corner weight at design ride height.
  function sag(load,rate,travel){
    let x=load/rate;
    for(let i=0;i<5;i++){const q=.32*(x/travel)**2;x-=(rate*x*(1+q)-load)/(rate*(1+3*q))}
    return x;
  }
  function createWheels(p,t){
    return Array.from({length:4},(_,i)=>{
      const front=i<2,side=i%2?1:-1,restLoad=p.mass*g*(front?p.frontWeight:1-p.frontWeight)/2;
      const travel=front?p.travelF:p.travelR;
      // Calibrate the neutral strut length from factory springs; live changes in
      // wheel rate then change equilibrium height as they would on a real car.
      const stock=VehicleTuning.defaults(t.model);
      const restTravel=sag(restLoad,stock.springs[axle(i)],travel);
      const samples=[];
      for(const longitudinal of strips)for(const lateral of shoulders){
        samples.push({longitudinal,lateral,load:0,slipRatio:0,slipAngle:0,fx:0,fy:0,limit:0,
          surfaceTemp:24,carcassTemp:24,wear:0,surface:'Dry Asphalt',wetness:0});
      }
      return {front,side,x:side*(front?p.trackF:p.trackR)/2,
        z:(front?-(1-p.frontWeight):p.frontWeight)*p.wheelbase,restLoad,travel,restTravel,
        omega:0,spin:0,load:restLoad,reactionTorque:0,steer:0,camber:0,toe:0,caster:0,
        fx:0,fy:0,limit:0,slipAngle:0,slipRatio:0,alignTorque:0,temp:24,carcassTemp:24,
        wear:0,absActive:false,compression:restTravel/travel,springTravel:restTravel,heave:0,
        surface:'Dry Asphalt',samples};
    });
  }

  // A deterministic rain/snow field with local drainage. Tires clear the visited
  // cells, and unvisited cells return to their seasonal moisture over 40 seconds.
  // Each car owns its surface history; no browser timers or random draws are used.
  function classify(sample,road,x,z,s,season,dt){
    sample.wetness=0;
    if(!road.paved && season!=='winter'){sample.surface=road.distance>road.width+3?'Grass':'Gravel';sample.wetness=s.waterMix;return}
    if(season==='summer'){sample.surface='Dry Asphalt';return}
    const cellX=Math.floor(x/2),cellZ=Math.floor(z/2),key=(cellX+8192)*32768+cellZ;
    const history=s.dryingLines;
    let cell=history.get(key);
    if(!cell){
      if(history.size>=8192)history.delete(history.keys().next().value);
      cell={clear:0,tick:s.tick,pending:0};history.set(key,cell);
    }
    if(cell.tick!==s.tick){
      cell.clear=clamp((cell.clear+cell.pending)*Math.exp(-(s.tick-cell.tick)/(360*40)),0,.84);
      cell.tick=s.tick;cell.pending=0;
    }
    cell.pending+=Math.min(1,Math.abs(s.speed)*.16)*dt*.48;
    const laneSpacing=road.width>10?5.5:3.6;
    const grooveDistance=Math.abs(((road.distance+laneSpacing*.5)%laneSpacing)-laneSpacing*.5);
    const line=Math.exp(-((grooveDistance-.83)**2)/.30);
    const hollow=.5+.5*Math.sin(.086*x+.72*Math.sin(.061*z))*Math.cos(.075*z-.033*x);
    if(season==='winter'){
      const ice=road.paved&&hollow>.81&&line+cell.clear>.39;
      sample.surface=ice?'Ice':'Snow';
      sample.wetness=clamp(.89-.36*line-cell.clear,0,1);
      return;
    }
    const water=clamp(.27+.71*hollow-.32*line-cell.clear,0,1);
    sample.wetness=water;
    sample.surface=water>.72?'Standing Water':water<.14?'Dry Asphalt':'Wet Asphalt';
  }

  // First sweep the ground footprint and calculate each strut's stroke.
  // The wheel's unloaded reach is its ride-height contact plane plus static sag.
  function sweep(s,w,weather,dt,api){
    const p=s.preset,t=s.tune,front=w.front,side=w.side,ax=front?'front':'rear';
    const key=front?'F':'R',angle=s.steerAngle,turn=Math.tan(angle);
    const ackermann=front?Math.atan2(turn,1+side*(p.trackF*.5/p.wheelbase)*turn):0;
    const damage=s.damage.suspension;
    w.caster=front?t.alignment.caster*rad:0;
    w.toe=t.alignment['toe'+key]*rad+damage*.032+(w.springTravel-w.restTravel)*.055;
    w.steer=ackermann+side*w.toe;
    const f=api.vector(-Math.sin(w.steer),0,-Math.cos(w.steer));
    const flat=Math.hypot(f[0],f[2])||1;
    w.fwdX=f[0]/flat;w.fwdZ=f[2]/flat;w.rightX=-w.fwdZ;w.rightZ=w.fwdX;
    const normal=api.vector(0,1,0),anchor=api.point(w.x,-p.cgHeight,w.z);
    w.camber=t.alignment['camber'+key]*rad-.48*(w.springTravel-w.restTravel)
      -side*Math.atan2(normal[0]*w.rightX+normal[2]*w.rightZ,normal[1])
      -side*Math.sin(w.caster)*Math.sin(ackermann)+damage*.042;
    const pressure=t.tires[ax]*((273.15+w.carcassTemp)/297.15);
    w.hotPressure=pressure;
    // Area = load / pressure. Limit footprint dimensions at full droop and overload.
    const patchLength=clamp(Math.max(w.restLoad*.4,w.load)/(pressure*1000*p.width*.76),.065,.27);
    const ride=t.springs['ride'+key],up=normal[1];
    let compressionSum=0,weightSum=0;
    for(const sample of w.samples){
      const lx=sample.lateral*p.width*.5,lf=sample.longitudinal*patchLength*.5;
      sample.x=anchor[0]+w.rightX*lx+w.fwdX*lf;
      sample.z=anchor[2]+w.rightZ*lx+w.fwdZ*lf;
      const road=api.surfaceLocation(sample.x,sample.z);
      // Fixed spatial wavelengths keep the two axles in phase at a given
      // location. Fade at walking pace to preserve the static equilibrium.
      const grain=(road.paved?.00125:.008)*Math.min(1,Math.abs(s.speed)*.18);
      const ripple=grain*(Math.sin(sample.x*1.9+sample.z*2.6)+.38*Math.sin(sample.x*5.8-sample.z*4.9));
      sample.y=road.height+ripple;sample.gradeX=road.gradeX||0;sample.gradeZ=road.gradeZ||0;
      classify(sample,road,sample.x,sample.z,s,weather,dt);
      // A vertical sweep intersects the local height field. In a rollover the
      // downward strut no longer points at the terrain, so chassis contacts take over.
      const stroke=up>.25?w.restTravel+ride+(sample.y-anchor[1])/up:-w.travel;
      sample.stroke=stroke;compressionSum+=stroke;
      const shoulderLoad=clamp(1+side*sample.lateral*Math.tan(w.camber)*3.2,.25,1.75);
      sample.weight=clamp(stroke/.025,0,1)*shoulderLoad*(1-.18*sample.longitudinal**2);
      weightSum+=sample.weight;
    }
    const raw=compressionSum/8,stroke=clamp(raw,0,w.travel);
    // Finite swept-height difference also sees curbs. Limit shaft velocity on
    // ideal discontinuities to the finite damper piston speed used by the model.
    const rate=w.lastRaw===undefined?0:clamp((raw-w.lastRaw)/dt,-6,6);w.lastRaw=raw;
    const damper=rate>=0?t.damping['bump'+key]:t.damping['rebound'+key];
    const spring=t.springs[ax]*(1-.26*damage);
    const elastic=spring*stroke*(1+.32*(stroke/w.travel)**2);
    const bump=spring*7*Math.max(0,raw-w.travel);
    w.springTravel=stroke;w.heave=stroke-w.restTravel;w.compression=stroke/w.travel;
    w.damperSpeed=rate;
    w.strutForce=raw>0?Math.max(0,elastic+bump+damper*rate*(1-.36*damage)/Math.sqrt(1+.35*rate*rate)):0;
    w.weightSum=weightSum;w.raw=raw;
  }

  // Evaluate the brush forces in the wheel frame, projecting their vector onto
  // the per-element Coulomb disk before applying it at its own ground position.
  function contact(s,w,compound,weather,dt,api){
    const p=s.preset,ambient=weather==='winter'?-3:weather==='rain'?17:25;
    const pressureGrip=clamp(1-.18*Math.abs(w.hotPressure/compound.pressure-1),.80,1);
    let fx=0,fy=0,totalLimit=0,kappa=0,alpha=0,rolling=0,moment=0;
    let skin=0,core=0,wear=0,representative=w.samples[0],highest=-1;
    for(const c of w.samples){
      const n=w.weightSum?w.load*c.weight/w.weightSum:0;
      const vel=api.velocity(c.x,c.y,c.z);
      const vf=vel[0]*w.fwdX+vel[2]*w.fwdZ,vr=vel[0]*w.rightX+vel[2]*w.rightZ;
      const contactSpeed=Math.abs(vf),rim=w.omega*p.radius,dv=rim-vf;
      // Regularization avoids a singular slip ratio in a stationary contact.
      c.slipRatio=dv/Math.max(1.3,contactSpeed,Math.abs(rim)*.30);
      c.slipAngle=Math.atan2(vr,Math.max(1.3,contactSpeed));
      const base=surfaces[c.surface],dry=surfaces['Dry Asphalt'];
      const fraction=c.surface==='Snow'||c.surface==='Ice'?s.snowMix:
        c.surface==='Standing Water'||c.surface==='Wet Asphalt'?s.waterMix:1;
      const mu=dry.mu+(base.mu-dry.mu)*fraction,rollingCoeff=dry.rolling+(base.rolling-dry.rolling)*fraction;
      const lateral=dry.lateral+(base.lateral-dry.lateral)*fraction;
      const wet=weather==='rain'?c.wetness*fraction:0;
      const hydro=c.surface==='Standing Water'?1-.48*fraction*clamp((contactSpeed-12)/42,0,1):1;
      const snowLine=c.surface==='Snow'?1+.46*fraction*(1-c.wetness):1;
      const temperatureGrip=clamp(1-.000055*(c.surfaceTemp-compound.opt)**2,.69,1);
      const loadGrip=clamp(1-.082*(w.load/w.restLoad-1),.78,1.13);
      const loose=c.surface==='Grass'||c.surface==='Gravel';
      const grip=mu*(loose?1-.27*wet:1)*compound.grip*(s.options.gripScale||1)*loadGrip*temperatureGrip*pressureGrip*hydro*snowLine*
        (1-wet*(1-compound.wet))*(1-(s.options.wear?.33*c.wear:0));
      c.limit=n*grip;
      // An implicit first-order correction of wheel angular speed gives a stable
      // discrete longitudinal stiffness even on a light stopped wheel.
      const stableSpeed=Math.max(1.3,contactSpeed)+dt*9*w.load*grip*p.radius**2/p.wheelInertia;
      const trialX=9*dv/stableSpeed;
      const camberThrust=-w.side*Math.sin(w.camber)*.43*Math.min(1,contactSpeed/3);
      const trialY=-8.3*lateral*c.slipAngle+camberThrust;
      const magnitude=Math.hypot(trialX,trialY);
      // A rounded peak and a progressive slide plateau give a recoverable
      // breakaway instead of a flat saturated force at every slip angle.
      const slide=Math.max(0,magnitude-1.85);
      const plateau=1-(loose?.055:.135)*slide*slide/(2+slide*slide);
      const scale=magnitude>1e-8?c.limit*plateau*Math.tanh(magnitude)/magnitude:c.limit;
      c.fx=trialX*scale;c.fy=trialY*scale;c.load=n;
      if(n>0){
        // Project the tire forces onto the same slope as the eight sweeps.
        const fxWorld=w.fwdX*c.fx+w.rightX*c.fy, fzWorld=w.fwdZ*c.fx+w.rightZ*c.fy;
        const inv=1/Math.sqrt(1+c.gradeX*c.gradeX+c.gradeZ*c.gradeZ);
        const vertical=fxWorld*c.gradeX+fzWorld*c.gradeZ;
        api.force((fxWorld-n*c.gradeX)*inv,(n+vertical)*inv,(fzWorld-n*c.gradeZ)*inv,c.x,c.y,c.z);
        if(n>highest){highest=n;representative=c}
      }
      fx+=c.fx;fy+=c.fy;totalLimit+=c.limit;kappa+=n*c.slipRatio;alpha+=n*c.slipAngle;
      rolling+=rollingCoeff*n*(compound.pressure/w.hotPressure)**.45;
      // Pneumatic trail decreases as the tread slides. Positive rack moment
      // steers left, so a leftward contact force produces a restoring moment.
      const pneumatic=.044*(1-clamp(magnitude/2.3,0,1));
      moment+=(.008+p.radius*Math.sin(w.caster)+pneumatic)*c.fy;
      // Dissipated slip work and rolling hysteresis heat the tread. Heat then
      // conducts into the carcass and convects to the air/water and pavement.
      const work=Math.max(0,c.fx*dv-c.fy*vr);
      const rollingHeat=.27*rollingCoeff*n*contactSpeed;
      const transfer=5.0*(c.surfaceTemp-c.carcassTemp);
      const convection=(.65+.072*contactSpeed+1.8*wet)*(c.surfaceTemp-ambient);
      c.surfaceTemp=clamp(c.surfaceTemp+dt*(.68*work+rollingHeat-transfer-convection)/205,-35,210);
      c.carcassTemp=clamp(c.carcassTemp+dt*(transfer-.52*(c.carcassTemp-ambient))/760,-35,175);
      if(s.options.wear){
        const heatFactor=1+Math.max(0,c.surfaceTemp-compound.opt-12)*.018;
        c.wear=clamp(c.wear+dt*(work+rollingHeat*.3)*heatFactor/2.3e7,0,1);
      }
      skin+=c.surfaceTemp;core+=c.carcassTemp;wear+=c.wear;
    }
    w.fx=fx;w.fy=fy;w.limit=totalLimit;w.slipRatio=w.load?kappa/w.load:0;w.slipAngle=w.load?alpha/w.load:0;
    w.temp=skin/8;w.carcassTemp=core/8;w.wear=wear/8;w.surface=representative.surface;
    w.alignTorque=moment;
    // Rolling loss acts as a torque on the wheel. The driveline integrates this
    // together with the equal-and-opposite tire contact reaction each tick.
    w.reactionTorque=-p.radius*(fx+rolling*Math.tanh(w.omega*p.radius/.7));
  }
  function step(s,input,weather,dt,api){
    s.dryingLines??=new Map();
    // Preserve named weather inputs for offline telemetry and replay tools.
    const dynamic=typeof weather==='object';
    s.waterMix=dynamic?clamp(weather.wet*1.4,0,1):1;
    s.snowMix=dynamic?clamp(weather.powder*2.4,0,1):1;
    if(dynamic)weather=weather.weather;
    const wheels=s.wheels,compound=compoundFor(s.options.tireCompound,s.preset.compound);
    for(const w of wheels)sweep(s,w,weather,dt,api);
    for(let i=0;i<4;i+=2){
      const l=wheels[i],r=wheels[i+1],rate=s.tune.antiRoll[axle(i)];
      // The antisymmetric bar load stiffens roll without changing axle heave.
      const shift=rate*((l.springTravel-l.restTravel)-(r.springTravel-r.restTravel));
      l.load=l.weightSum?Math.max(0,l.strutForce+shift):0;
      r.load=r.weightSum?Math.max(0,r.strutForce-shift):0;
    }
    for(const w of wheels)contact(s,w,compound,weather,dt,api);
    // Divide steering-axis moment by steering ratio and apply rack efficiency.
    s.ffbNm=(wheels[0].alignTorque+wheels[1].alignTorque)*.78/15;
  }
  return Object.freeze({createWheels,step,surfaces,compoundFor});
})();
