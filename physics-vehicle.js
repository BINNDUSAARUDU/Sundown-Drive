// A deterministic fixed tick. The only external inputs are the pedals, steering,
// current map/weather, and traffic poses supplied to this tick. No wall clock.
const VehicleDynamics=(()=>{
  const stepSize=1/360,gravity=9.80665;
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  function create(model,pose,options={}){
    const p=VehicleTuning.presets[model],tune=VehicleTuning.load(model);
    const s={model,preset:p,tune,options:{steering:'normal',wear:true,abs:true,...options},
      ...pose,y:p.cgHeight,vx:0,vy:0,vz:0,speed:0,steer:0,steerAngle:0,wheelAngle:0,
      roll:0,pitch:0,yawRate:0,rollRate:0,pitchRate:0,longAccel:0,heave:0,
      wheelSpin:0,rearSpin:0,braking:false,ffbNm:0,tick:0,draft:0,reverse:false,
      directionTimer:0,damage:{suspension:0,engine:0,transmission:0,driveline:0,body:0,aero:0}};
    s.wheels=TireDynamics.createWheels(p,tune);s.power=VehiclePower.create(p);
    resetPose(s,pose);return s;
  }
  function resetPose(s,pose){
    const location=VehicleTrack.surfaceFor(world);
    s.x=pose.x;s.z=pose.z;s.yaw=pose.yaw;s.y=s.preset.cgHeight+location(s.x,s.z).height;
    s.vx=s.vy=s.vz=s.speed=s.roll=s.pitch=s.heave=s.steer=s.steerAngle=s.ffbNm=0;
    s.heave=s.y-s.preset.cgHeight;
    s.wheelAngle=s.yawRate=s.rollRate=s.pitchRate=s.longAccel=s.wheelSpin=s.rearSpin=0;
    // Recover a vehicle without repairing its components or replacing its tune.
    const fresh=TireDynamics.createWheels(s.preset,s.tune);
    fresh.forEach((w,i)=>{const old=s.wheels[i];w.wear=old.wear;
      w.brakeTemp=old.brakeTemp??24;w.brakeFade=old.brakeFade??1;
      w.samples.forEach((sample,j)=>{const prev=old.samples[j];for(const key of ['surfaceTemp','carcassTemp','temp','wear'])if(key in prev)sample[key]=prev[key]});
    });
    s.impact=0;s.pedalGas=0;s.handbrake=0;s.indicator=0;s.draft=0;
    s.wheels=fresh;s.reverse=false;s.braking=false;s.directionTimer=0;
    s.power=VehiclePower.create(s.preset);s.body=VehicleBody.create(s,pose.yaw,location);
  }
  function driver(s,input,dt){
    const gas=clamp(Number(input.gas)||0,0,1),stop=clamp(Number(input.brake)||0,0,1);
    // Holding the opposite pedal brakes first. Only engage reverse/drive once
    // the car has nearly stopped, with a short delay to allow trail braking.
    const manual=s.options.gearbox && s.options.gearbox!=='auto';
    if(manual)s.reverse=s.power.gear<0;
    const change=manual?false:s.reverse?gas>0&&stop===0:stop>0&&gas===0;
    s.directionTimer=change&&Math.abs(s.speed)<.35?s.directionTimer+dt:0;
    if(s.directionTimer>(s.reverse?.09:.36)){s.reverse=!s.reverse;s.directionTimer=0}
    const command=clamp(input.steerAxis??(Number(input.left||0)-Number(input.right||0)),-1,1);
    const normal=s.options.steering!=='simulation';
    const limit=normal?.57/(1+.021*Math.abs(s.speed)):.59;
    // A physical rack speed limit smooths digital keys. Analogue simulation
    // steering retains the driver's full angle at every speed.
    const sensitivity=s.options.sensitivity??1;
    const desired=command*limit;
    // A quick return through centre lets the driver catch rear slip without
    // adding the same gain to small mid-corner corrections.
    const returning=command*s.steerAngle<=0;
    const slew=(normal?(returning?3.6:2.42):3.9)*sensitivity;
    const movement=normal?(desired-s.steerAngle)*(1-Math.exp(-(returning?24:15)*sensitivity*dt)):desired-s.steerAngle;
    if(!normal&&input.analogSteer)s.steerAngle=desired;
    else s.steerAngle+=clamp(movement,-dt*slew,dt*slew);
    s.steer=s.steerAngle/limit;s.wheelAngle=s.steerAngle;
    return {steer:s.steer,throttle:!manual&&s.reverse?stop:gas,brake:!manual&&s.reverse?gas:stop,
      shift:Number(!!input.shiftUp)-Number(!!input.shiftDown),tap:input.shiftTap||0,clutch:clamp(+input.clutch||0,0,1),
      hand:clamp(Number(input.hand)||0,0,1),reverse:s.reverse};
  }
  function aerodynamics(s,leaders){
    const b=s.body,p=s.preset;
    const velocity=b.local(s.vx,s.vy,s.vz),forward=-velocity[2];
    let draft=0;
    if(forward>7){
      for(const v of leaders){
        const dx=v.x-s.x,dz=v.z-s.z;
        if(dx*dx+dz*dz>58*58||Math.cos(v.yaw-s.yaw)<.8||(v.motion??v.speed)<5)continue;
        const along=-Math.sin(s.yaw)*dx-Math.cos(s.yaw)*dz;
        const across=Math.abs(dx*Math.cos(s.yaw)-dz*Math.sin(s.yaw));
        if(along>1.8&&along<58)draft=Math.max(draft,.35*Math.exp(-along/23)*Math.exp(-((across/(1.1+along*.025))**2)));
      }
    }
    s.draft=draft;
    const factor=.5*1.225,airSpeed=Math.hypot(s.vx,s.vy,s.vz);
    const drag=factor*p.dragArea*(1+.48*s.damage.body+.15*s.damage.aero)*(1-draft)*airSpeed;
    b.force(-drag*s.vx,-drag*s.vy,-drag*s.vz,s.x,s.y,s.z);
    const pressure=factor*Math.max(0,forward)**2*(1-.7*s.damage.aero)*(1-.6*draft);
    s.downforceFront=pressure*s.tune.aero.front;s.downforceRear=pressure*s.tune.aero.rear;
    for(const [force,z] of [[s.downforceFront,-p.wheelbase*(1-p.frontWeight)],[s.downforceRear,p.wheelbase*p.frontWeight]]){
      b.force(...b.vector(0,-force,0),...b.point(0,0,z));
    }
  }
  function impactDamage(s,impulse,r){
    // Convert the collision's normal impulse to equivalent delta-v (m/s).
    // Side, end and front hits have different exposure. Six persistent health
    // channels each lose a fraction of the remaining undamaged component.
    s.impact=Math.max(s.impact||0,impulse/s.preset.mass);
    const dv=Math.max(0,impulse/s.preset.mass-1.65);if(!dv)return;
    const [x,,z]=s.body.local(...r),side=clamp(Math.abs(x),0,1),front=clamp(-z/1.5,0,1);
    const dose=Math.min(2,(dv/15)**1.55);
    const factors={suspension:.29+.45*side,engine:.12+.32*front,transmission:.17,driveline:.14+.17*side,body:.85,aero:.3+.22*Math.min(1,Math.abs(z))};
    for(const part of Object.keys(factors))s.damage[part]+=(1-s.damage[part])*(1-Math.exp(-dose*factors[part]));
  }
  function strike(s,r,n,obstacleVelocity,bounce){
    const b=s.body,vel=b.velocity(s.x+r[0],s.y+r[1],s.z+r[2]).map((v,i)=>v-obstacleVelocity[i]);
    const approach=Vec.dot(vel,n);if(approach>=0)return;
    const impulse=-(1+bounce)*approach/b.impulseDenom(r,n);
    b.impulse(r,n.map(v=>v*impulse));
    const tangent=vel.map((v,i)=>v-approach*n[i]),speed=Math.hypot(...tangent);
    if(speed>.005){
      const dir=tangent.map(v=>v/speed),friction=Math.min(impulse*.32,speed/b.impulseDenom(r,dir));
      b.impulse(r,dir.map(v=>-v*friction));
    }
    impactDamage(s,impulse,r);
  }
  function collisions(s,traffic){
    const b=s.body;
    for(let i=0;i<4;i++){
      const c=carContact(s,s.x,s.z,traffic);if(!c)break;
      s.x+=(c.depth+.00015)*c.nx;s.z+=(c.depth+.00015)*c.nz;
      strike(s,[c.rx,-s.preset.cgHeight*.48,c.rz],[c.nx,0,c.nz],[c.obstacleVx,0,c.obstacleVz],.13);
    }
    // Wheels hold the chassis in normal driving; roof and sill contacts support a rollover.
    if(b.R[4]>.85&&s.y>b.surfaceLocation(s.x,s.z).height+s.preset.cgHeight-.15)return;
    const halfTrack=Math.max(s.preset.trackF,s.preset.trackR)*.48;
    for(const x of [-halfTrack,halfTrack])for(const z of [-1.55,1.55])for(const h of [.14,1.03]){
      const pos=b.point(x,h-s.preset.cgHeight,z),height=b.surfaceLocation(pos[0],pos[2]).height;
      if(pos[1]>=height)continue;
      const r=[pos[0]-s.x,pos[1]-s.y,pos[2]-s.z];s.y+=(height-pos[1])*.65;
      strike(s,r,[0,1,0],[0,0,0],0);
    }
  }
  function tick(s,input,traffic,weather,leaders){
    const dt=stepSize,b=s.body,oldSpeed=s.speed,controls=driver(s,input,dt);
    s.impact=(s.impact||0)*Math.exp(-dt*12);
    s.pedalGas=controls.throttle;s.handbrake=controls.hand;
    b.begin();TireDynamics.step(s,controls,weather,dt,b);
    VehiclePower.step(s,controls,dt,weather);
    aerodynamics(s,leaders);
    if(s.options.steering==='normal'&&s.options.esc!==false&&!controls.hand&&Math.abs(s.speed)>2){
      // Modest viscous yaw stabilizer. Damping acts only against excess yaw
      // relative to bicycle kinematics and does not inject a turn at rest.
      const nominal=s.speed*Math.tan(s.steerAngle)/s.preset.wheelbase;
      const rate=b.W[1],excess=rate-clamp(nominal,Math.min(0,rate),Math.max(0,rate));
      b.T[1]-=excess*s.preset.inertia[4]*.95;
    }
    b.integrate(dt);collisions(s,traffic);
    const R=b.R;
    // R = Ry(yaw) Rz(roll) Rx(pitch), matching the existing graphics transform.
    // Unwrap yaw continuously for the chase camera and network snapshots.
    const angle=Math.atan2(-R[6],R[0]),diff=angle-s.yaw;
    s.yaw+=Math.atan2(Math.sin(diff),Math.cos(diff));
    s.roll=Math.asin(clamp(R[3],-1,1));s.pitch=Math.atan2(-R[5],R[4]);
    s.speed=-(R[2]*s.vx+R[5]*s.vy+R[8]*s.vz);
    s.heave=s.y-s.preset.cgHeight;s.longAccel+=( (s.speed-oldSpeed)/dt-s.longAccel)*(1-Math.exp(-14*dt));
    s.yawRate=b.W[1];s.rollRate=b.omega[2];s.pitchRate=b.omega[0];
    s.wheelSpin=-(s.wheels[0].spin+s.wheels[1].spin)*.5;s.rearSpin=-(s.wheels[2].spin+s.wheels[3].spin)*.5;
    s.tick++;
  }
  return {create,resetPose,tick,stepSize};
})();
