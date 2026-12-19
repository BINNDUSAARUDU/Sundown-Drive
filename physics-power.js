// Mechanical powertrain at the vehicle tick rate. Torques are N·m, angular
// velocities rad/s and inertias kg·m². Positive wheel speed means forward.
const VehiclePower = (() => {
  'use strict';
  const rpmPerRad = 60 / (2 * Math.PI);
  const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
  const brakeHeatCapacity=6800;

  function ambientTemperature(weather='summer'){
    const condition=typeof weather==='object'?weather.weather:weather;
    return clamp(typeof weather==='object'&&Number.isFinite(weather.ambientC)?weather.ambientC:
      typeof weather==='object'&&Number.isFinite(weather.temperature)?weather.temperature:
      condition==='winter'?-3:condition==='rain'?17:25,-40,60);
  }
  function brakeFade(temperature){
    return 1-.38*clamp((temperature-440)/460,0,1);
  }
  function updateBrakeTemperature(temperature,torque,omega,speed,dt,ambient){
    const heat=Math.max(0,torque)*Math.abs(omega);
    const cooling=(5+1.05*Math.abs(speed))*(temperature-ambient);
    return clamp(temperature+dt*(heat-cooling)/brakeHeatCapacity,ambient-20,1100);
  }

  function create(preset) {
    const rpm = preset.engine.idleRPM;
    return {omega:rpm/rpmPerRad, rpm, gear:1, boostKPa:0, torqueNm:0, powerKW:0,
      coolantC:85,oilC:92,
      clutchNm:0, clutchSlip:0, throttle:0, limiter:false, shiftLeft:0, shiftPeriod:0,
      shiftCooldown:0,lastShift:0,lastTap:0,pendingShift:0,cut:0,esc:0,blip:0, freeWheel:new Float64Array(4), weights:new Float64Array(4),
      brakeLimit:new Float64Array(4), absPressure:new Float64Array([1,1,1,1])};
  }

  // Piecewise linear dyno curve measured at atmospheric intake pressure.
  function curveTorque(curve, rpm) {
    if (rpm <= curve[0][0]) return curve[0][1];
    for (let i=1;i<curve.length;i++) {
      const [r,t] = curve[i];
      if (rpm<=r) {
        const [previousR,previousT]=curve[i-1];
        return previousT+(t-previousT)*(rpm-previousR)/(r-previousR);
      }
    }
    return curve.at(-1)[1];
  }

  // The automatic shift schedule measures road and driven-wheel speeds.
  // Downshift only if the next lower ratio is safe; clutch engagement ramps
  // after a gear change, and worn synchros lengthen the interruption.
  function selectGear(s, controls, dt) {
    const p=s.preset, g=s.tune.gearing, e=s.power, redline=p.engine.redlineRPM;
    e.shiftLeft=Math.max(0,e.shiftLeft-dt);
    e.shiftCooldown=Math.max(0,e.shiftCooldown-dt);
    let next=e.gear;
    const manual=s.options.gearbox&&s.options.gearbox!=='auto';
    if(!manual)e.pendingShift=e.lastShift=0;
    if(manual){
      const request=controls.shift||0;
      const newTap=controls.tap&&controls.tap!==e.lastTap;
      if(controls.tap)e.lastTap=controls.tap;
      const open=s.options.gearbox!=='clutch'||controls.clutch>.6;
      // Remember one distinct shift pressed during the previous engagement.
      // Releasing the clutch cancels a queued manual-clutch shift.
      if(!open)e.pendingShift=0;
      if(open&&request&&(newTap||request!==e.lastShift)&&e.shiftLeft<=.25)
        e.pendingShift=request;
      if(!e.shiftLeft&&e.pendingShift){
        const desired=clamp(e.gear+e.pendingShift,-1,p.gearCount);
        e.pendingShift=0;
        if(desired===0||desired<0&&s.speed<1.5||desired>0&&s.speed>-1.5)next=desired;
      }
      e.lastShift=request;
    }else if (!e.gear)next=1;
    else if (controls.reverse && Math.abs(s.speed)<1.5) next=-1;
    else if (!controls.reverse && e.gear<0 && Math.abs(s.speed)<1.5) next=1;
    else if (e.gear>0 && e.shiftCooldown===0 && !controls.reverse) {
      const roadRPM=Math.abs(s.speed)/p.radius*rpmPerRad*g.finalDrive;
      const upRPM=redline*(.57+.38*controls.throttle);
      if (e.gear<p.gearCount && roadRPM*g['gear'+e.gear]>upRPM) next++;
      else if(e.gear>1 && roadRPM*g['gear'+e.gear]<redline*(.26+.19*controls.throttle)
        && roadRPM*g['gear'+(e.gear-1)]<redline*.86) next--;
    }
    if (next!==e.gear) {
      e.blip=manual&&s.options.revMatch&&next>0&&next<e.gear?
        Math.min(redline*.98,Math.abs(s.speed)/p.radius*rpmPerRad*g.finalDrive*g['gear'+next]):0;
      e.gear=next;
      if(manual)s.reverse=next<0;
      e.shiftPeriod=(p.layout==='FWD'?.24:.13)*(1+2.6*s.damage.transmission);
      e.shiftLeft=e.shiftPeriod;e.shiftCooldown=e.shiftPeriod+.21;
    }
  }

  function engineTorque(s, controls, dt, weather) {
    const p=s.preset,e=s.power, spec=p.engine;
    const rpm=e.omega*rpmPerRad;
    const match=e.shiftLeft>0?clamp((e.blip-rpm)/600,0,1):0;
    const load=Math.max(match,controls.throttle*(1-e.cut));
    // Positive-displacement blower delivers low-rpm boost and takes crank
    // power. Turbo shaft energy builds with exhaust flow and decays on lift.
    const turbo=p.aspiration==='Turbo', blower=p.aspiration==='Supercharger';
    const flow=turbo?clamp((rpm/spec.redlineRPM-.13)/.43,0,1):
      blower?clamp(.70+.48*rpm/spec.redlineRPM,0,1):0;
    const desired=spec.maxBoostKPa*flow*(turbo?load**1.45:load);
    const tau=turbo?(desired>e.boostKPa?.39:.095):.048;
    e.boostKPa+=(desired-e.boostKPa)*(1-Math.exp(-dt/tau));
    const idle=clamp((spec.idleRPM-rpm)/(spec.idleRPM*.23),0,1);
    const pedal=Math.max(load, .095+.62*idle);
    if (rpm>=spec.redlineRPM) e.limiter=true;
    if (rpm<spec.redlineRPM*.973) e.limiter=false;
    const ambientPressure=clamp((weather?.pressureKPa||101.325)/101.325,.72,1.08);
    const charge=p.aspiration==='NA'?ambientPressure**.85:
      ambientPressure+e.boostKPa/101.325*.83;
    const ambientC=clamp(weather?.ambientC??weather?.temperature??20,-35,48);
    const cooling=clamp(s.options.coolingScale||1,1,1.8);
    const coolantTarget=clamp(84+controls.throttle*20+Math.max(0,rpm/spec.redlineRPM)*7+(ambientC-20)*.35,55,120);
    const oilTarget=clamp(96+controls.throttle*25+Math.max(0,rpm/spec.redlineRPM)*8+(ambientC-20)*.45,60,145);
    e.coolantC+=(coolantTarget-e.coolantC)*(1-Math.exp(-dt*(.012+Math.min(Math.abs(s.speed),55)*.00042)*cooling));
    e.oilC+=(oilTarget-e.oilC)*(1-Math.exp(-dt*(.007+Math.min(Math.abs(s.speed),55)*.00028)*cooling));
    const heatDerate=1-clamp((e.coolantC-108)/70,0,.32)-clamp((e.oilC-142)/85,0,.18);
    const indicated=e.limiter?0:curveTorque(spec.curve,rpm)*charge*pedal*(s.options.enginePowerScale||1)*
      heatDerate*(1-.81*s.damage.engine);
    const drag=spec.brakeTorque*(.17+.83*rpm/spec.redlineRPM);
    const compressor=blower?.080*curveTorque(spec.curve,rpm)*(e.boostKPa/101.325):0;
    const net=indicated-drag-compressor;
    // Fuel cut prevents free revving past redline. A mechanically back-driven
    // engine can still overspeed, with damage integrated over the exposure.
    const overspeed=Math.max(0,rpm/spec.redlineRPM-1.025);
    if (overspeed>0) s.damage.engine=1-(1-s.damage.engine)*Math.exp(-2.5*overspeed*overspeed*dt);
    e.throttle=load;e.torqueNm=net;
    return net;
  }

  function brakeCapacity(s, controls, dt, i, ambient) {
    const wheel=s.wheels[i],e=s.power,tune=s.tune.brakes;
    const front=i<2, bias=front?tune.bias:1-tune.bias;
    // Positive yaw torque requires braking a left wheel. Use the outer
    // front for oversteer and the inner rear for understeer.
    const target=(e.oversteer?0:2)+(e.esc>0?0:1);
    const service=(controls.brake+(i===target?Math.abs(e.esc):0))*s.preset.brakeTorque*2*bias*tune.pressure;
    const hand=front?0:controls.hand*s.preset.brakeTorque*1.22;
    // Pulse-and-hold hydraulic modulator at 12 Hz, independent of render FPS.
    // Reverse braking flips the slip sign; intentional handbrake stays direct.
    const abs=s.options.abs && service>0 && Math.abs(s.speed)>2.5 && !(hand>0);
    const lockSlip=-Math.sign(s.speed)*wheel.slipRatio;
    const phase=(s.tick+3*i)%30;
    let pressure=e.absPressure[i];
    if(!abs) pressure=1;
    else if(lockSlip>.13 && phase<20) pressure=Math.max(.09,pressure-21*dt);
    else if(lockSlip<.09 && phase>=12) pressure=Math.min(1,pressure+8.5*dt);
    e.absPressure[i]=pressure;
    wheel.absActive=!!abs && pressure<.985;
    const requested=service*pressure+hand;
    wheel.brakeTemp=updateBrakeTemperature(wheel.brakeTemp,requested*brakeFade(wheel.brakeTemp),
      wheel.omega,s.speed,dt,ambient);
    wheel.brakeFade=brakeFade(wheel.brakeTemp);
    wheel.brakeTorque=requested*wheel.brakeFade;
    return wheel.brakeTorque;
  }

  // Clutch-type LSD: transfer an equal/opposite impulse from the faster shaft
  // towards the slower one. The half-difference bound prevents speed inversion.
  function coupleAxle(vel, left, right, lock, axleTorque, tickOverInertia) {
    const maxTransfer=(18+Math.abs(axleTorque)*.48)*lock*tickOverInertia;
    const transfer=clamp((vel[left]-vel[right])*.5,-maxTransfer,maxTransfer);
    vel[left]-=transfer;vel[right]+=transfer;
  }

  function step(s, controls, dt, weather='summer') {
    const e=s.power,p=s.preset,engine=p.engine,tune=s.tune;
    const ambient=ambientTemperature(weather);
    selectGear(s,controls,dt);
    // Closed-loop traction control senses only driven wheels, after tire
    // contacts and before combustion. Quick cut, slower reapplication.
    let spin=0;
    for(let i=0;i<4;i++){
      if(i<2?p.layout==='RWD':p.layout==='FWD')continue;
      spin=Math.max(spin,s.wheels[i].slipRatio*Math.sign(e.gear));
    }
    const strength=clamp(s.options.tcs||0,0,1);
    const cut=strength&&!controls.hand&&controls.throttle&&e.gear?
      clamp((spin-(.24-.135*strength))*4,0,1)*(.46+.51*strength):0;
    e.cut+=(cut-e.cut)*(1-Math.exp(-dt/(cut>e.cut?.021:.096)));
    const nominal=clamp(s.speed*Math.tan(s.steerAngle)/p.wheelbase,-9.3/Math.max(1,s.speed),9.3/Math.max(1,s.speed));
    const sideslip=Math.atan2(s.vx*Math.cos(s.yaw)-s.vz*Math.sin(s.yaw),Math.max(4,s.speed));
    const error=nominal-s.yawRate-sideslip*1.6;
    e.oversteer=error*s.yawRate<0;
    const correction=s.options.esc&&!controls.hand&&s.speed>5?Math.sign(error)*clamp((Math.abs(error)-.13)*.46,0,.31):0;
    e.esc+=(correction-e.esc)*(1-Math.exp(-dt*23));
    const ratio=(e.gear===0?0:e.gear<0?-p.reverseRatio:tune.gearing['gear'+e.gear])*tune.gearing.finalDrive;
    const split=p.layout==='FWD'?1:p.layout==='RWD'?0:tune.differential.center;
    const weights=e.weights,vel=e.freeWheel,dtOverI=dt/p.wheelInertia;
    let shaftSpeed=0, reflectedInverseInertia=0;
    for(let i=0;i<4;i++) {
      weights[i]=.5*(i<2?split:1-split);
      vel[i]=s.wheels[i].omega+s.wheels[i].reactionTorque*dtOverI;
      e.brakeLimit[i]=brakeCapacity(s,controls,dt,i,ambient);
      shaftSpeed+=weights[i]*vel[i]*ratio;
      reflectedInverseInertia+=weights[i]*weights[i]/p.wheelInertia;
    }
    const torque=engineTorque(s,controls,dt,weather);
    const freeEngine=Math.max(0,e.omega+torque*dt/engine.inertia);
    const slip=freeEngine-shaftSpeed;
    // Clutch reaction solves the two inertias together over one tick. The
    // impulse required for exact synchronism is capped by friction capacity.
    // During backdrive the wheels pay the mesh losses (power flows upstream).
    const efficiency=engine.efficiency*(1-.65*s.damage.driveline);
    const transmissionFactor=slip>=0?efficiency:1/efficiency;
    const inverseEffective=1/engine.inertia+transmissionFactor*ratio*ratio*reflectedInverseInertia;
    // The driver can slip the clutch at higher launch RPM with a deep pedal.
    // As road speed builds the clutch returns to its normal idle threshold.
    const launchBlend=1-clamp(Math.abs(s.speed)/11,0,1);
    const target=engine.idleRPM+(engine.redlineRPM*.34-engine.idleRPM)*controls.throttle*launchBlend;
    const launch=clamp((e.rpm/target-.68)/.58,0,1);
    // With the pedal released, uncouple below the idle shaft speed. Otherwise
    // the idle controller amplifies tiny tire impulses into uncommanded creep.
    const coastEngagement=clamp((shaftSpeed*rpmPerRad/engine.idleRPM-.82)/.4,0,1);
    const pedalOrMoving=clamp(Math.max(controls.throttle*2.4,coastEngagement),0,1);
    const shiftEngagement=e.shiftLeft>0?clamp((1-e.shiftLeft/e.shiftPeriod-.40)/.60,0,1):1;
    const capacity=(!e.gear?0:s.options.gearbox==='clutch'?1-controls.clutch:1)*engine.clutchTorque*launch*pedalOrMoving*shiftEngagement;
    const impulse=clamp(slip/inverseEffective,-capacity*dt,capacity*dt);
    e.omega=Math.max(0,freeEngine-impulse/engine.inertia);
    e.clutchNm=impulse/dt;e.clutchSlip=slip;e.rpm=e.omega*rpmPerRad;
    e.powerKW=e.torqueNm*e.omega/1000;
    const axleTorque=e.clutchNm*ratio*transmissionFactor;
    for(let i=0;i<4;i++) vel[i]+=axleTorque*weights[i]*dtOverI;
    const diff=tune.differential, drive=e.clutchNm>=0;
    if(split>0) coupleAxle(vel,0,1,drive?diff.powerF:diff.coastF,axleTorque*split,dtOverI);
    if(split<1) coupleAxle(vel,2,3,drive?diff.powerR:diff.coastR,axleTorque*(1-split),dtOverI);
    if(p.layout==='AWD') {
      // Viscous centre coupling limits front/rear axle speed disparity.
      const speedDifference=(vel[0]+vel[1]-vel[2]-vel[3])*.5;
      const cap=(30+.12*Math.abs(axleTorque))*dtOverI*.5;
      const transfer=clamp(speedDifference*.5,-cap,cap);
      vel[0]-=transfer;vel[1]-=transfer;vel[2]+=transfer;vel[3]+=transfer;
    }
    for(let i=0;i<4;i++) {
      const wheel=s.wheels[i];
      // Coulomb brake constraint also holds at zero. A brake alone cannot
      // reverse a wheel when its stopping torque exceeds the wheel momentum.
      const slowed=vel[i]-clamp(vel[i],-e.brakeLimit[i]*dtOverI,e.brakeLimit[i]*dtOverI);
      wheel.spin+=(wheel.omega+slowed)*.5*dt;
      wheel.omega=slowed;
    }
    s.braking=controls.brake>.015 || controls.hand>.015;
  }
  return Object.freeze({create,step,brakeFade,updateBrakeTemperature,ambientTemperature});
})();
