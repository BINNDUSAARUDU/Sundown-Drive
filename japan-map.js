// One continuous, original road network. North is -Z. Positions and heights
// are shared by the renderer, road atlas, collision and tire contact solvers.
const Japan = (() => {
  const regions = [
    ['tokyo','Tokyo Metropolis',0,0,'Shibuya crossing · C1 Loop'],
    ['nangan','Nangan',-1090,1020,'Wind farms and coastal bends'],
    ['shimanoyama','Shimanoyama',-1470,-220,'Bamboo forest switchbacks'],
    ['ohtani','Ohtani',-670,-100,'Cherry groves and a drift circuit'],
    ['minamino','Minamino',-190,830,'Terraced tea and rice fields'],
    ['ito','Ito',1200,820,'Fishing port and ocean road'],
    ['legends','Legends Island',1200,1730,'Suspension bridge and island circuit'],
    ['hokubu','Hokubu',-730,-1030,'Cedar forest and shrine gates'],
    ['takashiro','Takashiro',830,-840,'Hilltop inns and mountain roads'],
    ['sotoyama','Sotoyama Snow Alps',0,-1720,'Snow walls and alpine hairpins']
  ].map(([id,name,x,z,description])=>({id,name,x,z,description}));
  const stops = [...regions,
    {id:'daikoku',name:'Daikoku PA',x:530,z:310,description:'Harbor parking and car meet'},
    {id:'c1',name:'C1 Loop',x:-275,z:0,description:'Downtown express circuit'}];
  function regionAt(x,z) {
    let best=regions[0],d=Infinity;
    for(const r of regions){
      const next=(x-r.x)**2+(z-r.z)**2;
      if(next<d){best=r;d=next}
    }
    return best;
  }
  const smooth=(v)=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t)};
  function climate(x,z,time,season) {
    const region=regionAt(x,z).id, high=smooth((-z-1150)/315);
    const cloud=Math.sin(time*.043+x*.0023+z*.0014)+.35*Math.sin(.071*time+x*.001);
    const rain=(season==='winter'?0:season==='rain'?.75+.22*cloud:smooth((cloud-.53)*1.55))*(1-high);
    const snow=Math.max(season==='winter'?.8:0,high*(.46+.33*cloud));
    const weather=high>.48||season==='winter'?'winter':rain>.27?'rain':'summer';
    return {region,time,rain:Math.min(1,rain),snow:Math.min(1,snow),weather,
      aurora:Math.min(1,.24+high*.76+(region==='hokubu'?.48:0))};
  }

  // Short quadratic fillets keep broad sweeps and hairpins tangent to straights.
  function curve(points,radius=54,closed=false){
    const path=[];
    for(let i=0;i<points.length;i++){
      const [x,z]=points[i];
      if(!closed&&(i===0||i===points.length-1)){path.push([x,z]);continue}
      const [ax,az]=points[(i+points.length-1)%points.length], [bx,bz]=points[(i+1)%points.length];
      const a=Math.hypot(ax-x,az-z),b=Math.hypot(bx-x,bz-z);
      const r=Math.min(radius,a*.44,b*.44),count=Math.max(4,Math.ceil(r/8));
      for(let j=0;j<=count;j++){
        const t=j/count, u=(1-t)**2*r/a, v=t*t*r/b;
        path.push([x+u*(ax-x)+v*(bx-x),z+u*(az-z)+v*(bz-z)]);
      }
    }
    if(closed)path.push(path[0]);
    return path;
  }
  // National tour starts on the south side of Shibuya and returns via the bay.
  const tour=curve([[0,68],[0,-430],[620,-430],[830,-840],[1040,-990],[780,-1250],
    [310,-1310],[180,-1420],[510,-1490],[540,-1620],[0,-1720],[-310,-1850],[-485,-1740],
    [-240,-1540],[-580,-1500],[-880,-1340],[-730,-1030],[-1120,-880],[-1500,-1020],
    [-1680,-810],[-1290,-625],[-1610,-490],[-1470,-220],[-1120,-280],[-1000,-50],
    [-670,-100],[-550,180],[-950,300],[-1330,520],[-1550,890],[-1090,1020],[-590,900],
    [-190,830],[125,1000],[610,890],[920,980],[1200,820],[1200,1570],[1200,1730],
    [1450,1840],[1585,1610],[1500,1500],[1200,1500],[1200,820],[1370,480],[960,340],
    [530,310],[0,310],[0,68]],66);
  const c1=curve([[-275,70],[-275,-215],[-165,-315],[172,-315],[300,-195],
    [300,154],[207,242],[-150,242],[-275,165]],68,true);
  const drift=curve([[-905,-93],[-900,-260],[-760,-294],[-685,-210],[-565,-310],
    [-455,-200],[-495,10],[-659,66],[-744,-30]],58,true);
  const roads=[tour,c1,drift];
  // City grid, mountain shortcuts, tea valley, harbor and coastal back roads.
  for(const x of [-180,-90,90,180])roads.push([[x,-315],[x,242]]);
  for(const z of [-180,-90,0,90,165])roads.push([[-275,z],[300,z]]);
  roads.push(
    [[-275,0],[-495,0]],[[300,0],[530,0],[530,310]],
    [[-180,-315],[-180,-430],[0,-430]],[[300,-180],[635,-180],[635,310]],
    [[0,-430],[-560,-430],[-760,-294]],
    curve([[-730,-1030],[-430,-992],[-490,-750],[-260,-627],[0,-650],[0,-430]]),
    curve([[830,-840],[1380,-945],[1620,-580],[1240,-395],[1540,-100],[1370,480]]),
    curve([[-1470,-220],[-1760,138],[-1330,520]]),curve([[-550,180],[-374,530],[-190,830]]),
    curve([[0,310],[0,560],[310,725],[610,890]]),
    curve([[530,310],[710,513],[865,488],[1200,820]]),
    curve([[-1090,1020],[-830,635],[-590,900]]),
    curve([[1200,1570],[965,1495],[860,1640],[905,1820],[1200,1730]]),
    curve([[-730,-1030],[-715,-715],[-1050,-520],[-1000,-50]]),
    curve([[780,-1250],[350,-1070],[385,-822],[0,-650]]));
  // Connectors meet the filleted paths with short paved junction aprons.
  for(const [i,road] of roads.entries()){
    if(i<3)continue;
    for(const n of [0,road.length-1]){
      const [x,z]=road[n];
      let best,dist=60;
      for(const through of roads.slice(0,i)){
        for(let j=1;j<through.length;j++){
          const [a,b]=through[j-1],dx=through[j][0]-a,dz=through[j][1]-b;
          const t=Math.min(1,Math.max(0,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
          const d=Math.hypot(x-a-dx*t,z-b-dz*t);
          if(d<dist){dist=d;best=[a+t*dx,b+t*dz]}
        }
      }
      if(best&&dist>.001)road[n]=best;
    }
  }
  function routeInfo(road,spacing) {
    const gates=[];
    let next=spacing*.60, distance=0;
    for(let i=1;i<road.length;i++){
      const [x,z]=road[i-1],dx=road[i][0]-x,dz=road[i][1]-z,len=Math.hypot(dx,dz);
      while(next<=distance+len){
        const t=(next-distance)/len;
        gates.push({x:x+t*dx,z:z+t*dz,yaw:Math.atan2(-dx,-dz)});next+=spacing;
      }
      distance+=len;
    }
    const last=road.at(-1),prev=road.at(-2);
    if(distance-(next-spacing)<spacing*.36)gates.pop();
    gates.push({x:last[0],z:last[1],yaw:Math.atan2(prev[0]-last[0],prev[1]-last[1])});
    return {trialRoute:road,gates,distance};
  }
  const courses={tour:routeInfo(tour,208),c1:routeInfo(c1,104),drift:routeInfo(drift,88)};
  function isLand(x,z){
    return z<=1140 || ((x-1210)/515)**2+((z-1670)/319)**2<1;
  }
  function map(course='tour'){
    return {roads,...courses[course],roadWidth:8.6,spawn:{x:-3.35,z:68,yaw:0},
      bounds:{minX:-1880,maxX:1880,minZ:-1990,maxZ:2010},
      trafficRoutes:[c1.slice(0,-1),[[-180,-180],[180,-180],[180,165],[-180,165]],
        [[-90,0],[90,0],[90,-180],[-90,-180]],drift.slice(0,-1)],
      districtAt(x,z){
        if(Math.hypot(x-530,z-310)<124)return 'Daikoku PA';
        if(Math.abs(x)<84&&Math.abs(z)<105)return 'Shibuya';
        if(Math.abs(x)<370&&Math.abs(z)<390&&c1.some(([a,b])=>Math.hypot(a-x,b-z)<62))return 'C1 Loop';
        if(Math.abs(x+275)<30&&z>-208&&z<132)return 'C1 Loop';
        return regionAt(x,z).name;
      }};
  }
  function spawnFor(scene,stop,course=null) {
    if(course){
      const path=courses[course].trialRoute;
      return {x:path[0][0],z:path[0][1],yaw:Math.atan2(path[0][0]-path[1][0],path[0][1]-path[1][1])};
    }
    if(stop==='tokyo')return {x:-3.35,z:68,yaw:0};
    const r=stops.find(q=>q.id===stop)||regions[0];
    let best=Infinity,result;
    for(const s of scene.segments){
      const t=along(s,r.x,r.z),x=s.x+t*s.dx,z=s.z+t*s.dz;
      const d=(x-r.x)**2+(z-r.z)**2;
      if(d<best){best=d;result={x:x+s.dz*2.85,z:z-s.dx*2.85,yaw:Math.atan2(-s.dx,-s.dz)}}
    }
    return result;
  }
  return {map,regions,regionAt,climate,stops,spawnFor,courses,isLand,smooth,roads};
})();
