// A drive begins in late afternoon. One solar day takes six real minutes.
const dayLengthSeconds=360, startHour=16.75;
function lightRamp(low,high,value){
  const t=Math.max(0,Math.min(1,(value-low)/(high-low)));
  return t*t*(3-2*t);
}
function daylightAt(seconds){
  const hour=((seconds/dayLengthSeconds*24+startHour)%24+24)%24;
  const angle=(hour-6)*Math.PI/12, elevation=Math.sin(angle);
  // A tilted orbit keeps the midday light clear of the camera's vertical axis.
  const sun=[.83*Math.cos(angle)+.22*Math.sin(angle),.89*elevation,.51*Math.cos(angle)-.37*Math.sin(angle)];
  const sunDirection=Vec.unit(sun),day=lightRamp(-.19,.18,sunDirection[1]);
  const warm=(1-lightRamp(.04,.53,Math.abs(sunDirection[1])))*lightRamp(-.22,.04,sunDirection[1]);
  const moon=sunDirection.map(v=>-v),sign=sunDirection[1]>=0?1:-1;
  const light=Vec.unit([sign*sunDirection[0],Math.max(.014,Math.abs(sunDirection[1])),sign*sunDirection[2]]);
  // At either horizon one light fades out before the opposite light takes over.
  const shadow=lightRamp(.015,.22,Math.abs(sunDirection[1]))*(sign>0?1:.32);
  return {hour,sun:sunDirection,moon,light,day,warm,shadow,
    exposure:[.19+.81*day,.28+.72*day,.48+.52*day],
    skyKey:Math.floor(hour*60/5),shadowKey:Math.floor(hour*60/14)};
}
function driveClockLabel(hour){
  const minutes=Math.floor(hour*60);
  return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
}
// Pack nearby moving casters once per frame. The first footprint belongs to the driver.
function vehicleCasters(car,traffic,friends){
  const nearby=traffic.concat(friends).map(v=>({v,d:(v.x-car.x)**2+(v.z-car.z)**2})).filter(o=>o.d<65*65).sort((a,b)=>a.d-b.d);
  return [car,...nearby.slice(0,7).map(o=>o.v)].map(c=>({x:c.x,z:c.z,cs:Math.cos(c.yaw),sn:Math.sin(c.yaw)}));
}
