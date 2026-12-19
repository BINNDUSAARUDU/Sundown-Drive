/* Original vehicle calibrations for Sundown Drive. Dimensions are in metres,
   inertia is in kg m² about the chassis centre of mass, torque is in N m and
   pressure is gauge kPa. Torque curves describe the engine at ambient pressure.
   Body axes are +X right, +Y up, +Z rearward. The symmetric off-diagonal YZ
   entry accounts for fore/aft mass at different heights. */
const VehicleTuning = (() => {
  'use strict';
  const version = 2;
  // Thermal window, dry/wet/snow/ice grip scales, and nominal pressure in kPa.
  const tireCompounds = Object.freeze({
    street:{label:'Street',opt:48,grip:1,wet:.97,snow:1,ice:1,pressure:230},
    'semi-slick':{label:'Semi-Slick',opt:64,grip:1.17,wet:.86,snow:1,ice:1,pressure:198},
    slick:{label:'Slick',opt:83,grip:1.42,wet:.63,snow:1,ice:1,pressure:170},
    wet:{label:'Wet',opt:40,grip:.96,wet:1.30,snow:1,ice:1,pressure:218},
    winter:{label:'Winter / Studded',opt:28,grip:.84,wet:1.03,snow:1.22,ice:1.34,pressure:224}
  });
  const compoundAliases = Object.freeze({road:'street',sport:'semi-slick'});
  const compoundId = (value,fallback) => {
    const id=compoundAliases[value]||value;
    if(Object.hasOwn(tireCompounds,id))return id;
    if(fallback===null)return null;
    const fallbackId=compoundAliases[fallback]||fallback;
    return Object.hasOwn(tireCompounds,fallbackId)?fallbackId:'street';
  };

  const presets = {
    // A80 turbo coupe. Track and wheelbase come from the four tire meshes.
    // The ambient torque curve feeds the existing boost and drag equations.
    supra: {
      name:'Toyota Supra MK4', mass:1570, frontWeight:.52, wheelbase:2.539,
      trackF:1.5167, trackR:1.5267, cgHeight:.485, length:4.514, widthBody:1.81,
      inertia:[2220,0,0, 0,2490,-38, 0,-38,565],
      radius:.3265, width:.263, wheelInertia:1.44, travelF:.178, travelR:.187, compound:'semi-slick',
      dragArea:.64, layout:'RWD', aspiration:'Turbo', gearCount:6, reverseRatio:3.28, brakeTorque:1760,
      engine:{
        idleRPM:800, redlineRPM:8200, inertia:.25, maxBoostKPa:115,
        efficiency:.94, brakeTorque:58, clutchTorque:1040,
        curve:[[0,0],[800,132],[1600,211],[2450,286],[3200,354],[4000,407],[4800,438],[5600,453],[6600,446],[7500,422],[8200,381],[8800,196]]
      }
    },
    vermilion: {
      name:'Vermilion GT', mass:1460, frontWeight:.60, wheelbase:2.795,
      trackF:1.754, trackR:1.792, cgHeight:.51,
      inertia:[2190,0,0, 0,2380,-53, 0,-53,590],
      radius:.348, width:.245, wheelInertia:1.42, travelF:.19, travelR:.20, compound:'street',
      dragArea:.67, layout:'FWD', aspiration:'Supercharger', gearCount:6, reverseRatio:3.42, brakeTorque:1620,
      engine:{
        idleRPM:850, redlineRPM:6800, inertia:.25, maxBoostKPa:58,
        efficiency:.91, brakeTorque:52, clutchTorque:545,
        curve:[[0,0],[850,124],[1600,192],[2600,245],[3800,276],[4900,282],[5700,267],[6400,233],[6800,202],[7350,115]]
      }
    },
    apex: {
      name:'Apex Sprint', mass:730, frontWeight:.44, wheelbase:2.74,
      trackF:1.726, trackR:1.788, cgHeight:.32,
      inertia:[795,0,0, 0,925,18, 0,18,235],
      radius:.34, width:.26, wheelInertia:.88, travelF:.125, travelR:.15, compound:'slick',
      dragArea:.89, layout:'RWD', aspiration:'NA', gearCount:6, reverseRatio:3.08, brakeTorque:910,
      engine:{
        idleRPM:1350, redlineRPM:9200, inertia:.15, maxBoostKPa:0,
        efficiency:.94, brakeTorque:40, clutchTorque:365,
        curve:[[0,0],[1350,76],[2500,117],[4100,174],[5500,210],[6900,232],[7700,238],[8500,228],[9200,201],[9850,118]]
      }
    },
    vortex: {
      name:'Vortex R', mass:1090, frontWeight:.46, wheelbase:2.82,
      trackF:1.81, trackR:1.81, cgHeight:.36,
      inertia:[1420,0,0, 0,1630,37, 0,37,360],
      radius:.344, width:.285, wheelInertia:1.16, travelF:.145, travelR:.165, compound:'semi-slick',
      dragArea:.72, layout:'AWD', aspiration:'Turbo', gearCount:7, reverseRatio:3.14, brakeTorque:1440,
      engine:{
        idleRPM:1050, redlineRPM:7900, inertia:.21, maxBoostKPa:108,
        efficiency:.90, brakeTorque:59, clutchTorque:780,
        curve:[[0,0],[1050,134],[2100,190],[3200,243],[4400,291],[5500,304],[6500,298],[7300,275],[7900,243],[8500,149]]
      }
    }
  };

  // Tune values belong to the chassis preset. Ship a complete alignment and
  // damper specification for each vehicle instead of scaling one generic car.
  const factory = {
    supra: {
      tires:{front:220,rear:225},
      gearing:{finalDrive:3.50,gear1:3.18,gear2:2.27,gear3:1.71,gear4:1.34,gear5:1.11,gear6:.93},
      alignment:{camberF:-1.1,camberR:-1.4,toeF:0,toeR:.12,caster:6.6},
      antiRoll:{front:20500,rear:16400},
      springs:{front:47000,rear:43500,rideF:0,rideR:0},
      damping:{bumpF:2850,bumpR:2600,reboundF:5350,reboundR:4900},
      aero:{front:.035,rear:.14}, brakes:{bias:.63,pressure:1},
      differential:{powerF:0,coastF:0,powerR:.36,coastR:.15,center:0}
    },
    vermilion: {
      tires:{front:235,rear:225},
      gearing:{finalDrive:3.88,gear1:3.25,gear2:2.13,gear3:1.58,gear4:1.24,gear5:1.00,gear6:.81},
      alignment:{camberF:-1.3,camberR:-.9,toeF:0,toeR:.08,caster:6.5},
      antiRoll:{front:19000,rear:15500},
      springs:{front:44000,rear:33500,rideF:0,rideR:0},
      damping:{bumpF:2700,bumpR:2150,reboundF:5050,reboundR:3950},
      aero:{front:.06,rear:.11}, brakes:{bias:.64,pressure:1},
      differential:{powerF:.31,coastF:.10,powerR:0,coastR:0,center:1}
    },
    apex: {
      tires:{front:165,rear:170},
      gearing:{finalDrive:4.12,gear1:2.78,gear2:2.12,gear3:1.69,gear4:1.40,gear5:1.19,gear6:1.02},
      alignment:{camberF:-2.7,camberR:-1.7,toeF:-.06,toeR:.12,caster:7.5},
      antiRoll:{front:17500,rear:12000},
      springs:{front:43000,rear:57000,rideF:0,rideR:0},
      damping:{bumpF:1750,bumpR:2250,reboundF:3300,reboundR:4250},
      aero:{front:.70,rear:1.04}, brakes:{bias:.57,pressure:1},
      differential:{powerF:0,coastF:0,powerR:.47,coastR:.19,center:0}
    },
    vortex: {
      tires:{front:192,rear:198},
      gearing:{finalDrive:3.54,gear1:3.15,gear2:2.25,gear3:1.73,gear4:1.39,gear5:1.15,gear6:.96,gear7:.81},
      alignment:{camberF:-2.2,camberR:-1.6,toeF:-.04,toeR:.10,caster:7},
      antiRoll:{front:23500,rear:20500},
      springs:{front:60000,rear:73000,rideF:0,rideR:0},
      damping:{bumpF:2800,bumpR:3400,reboundF:4750,reboundR:5600},
      aero:{front:.57,rear:.88}, brakes:{bias:.58,pressure:1},
      differential:{powerF:.25,coastF:.09,powerR:.50,coastR:.18,center:.36}
    }
  };

  // The same specification drives the sliders, persisted data and import
  // validation. A key always has the same units at the UI and solver boundary.
  const field = (key,label,unit,min,max,step) => ({key,label,unit,min,max,step});
  const pair = (front,rear,unit,min,max,step) => [
    field('front',front,unit,min,max,step), field('rear',rear,unit,min,max,step)
  ];
  function buildSchema(p){
    // V160 factory ratios are specified to three decimal places.
    const ratioStep=p===presets.supra ? .001 : .01;
    const ratios = Array.from({length:p.gearCount},(_,i) =>
      field('gear'+(i+1),'Gear '+(i+1),'ratio',.40+(p.gearCount-1-i)*.02,5.0-i*.02,ratioStep));
    const diff = [];
    // A mechanical two-wheel-drive car has only one driven differential.
    for(const [layout,suffix,axle] of [['RWD','F','Front'],['FWD','R','Rear']]){
      if(p.layout === layout) continue;
      diff.push(field('power'+suffix,axle+' acceleration lock','fraction',0,1,.01));
      diff.push(field('coast'+suffix,axle+' coast lock','fraction',0,1,.01));
    }
    if(p.layout==='AWD') diff.push(field('center','Front torque share','fraction',.05,.95,.01));
    return [
      {id:'tires',label:'Tire Pressure',fields:pair('Front cold pressure','Rear cold pressure','kPa',120,320,1)},
      {id:'gearing',label:'Gearing',fields:[field('finalDrive','Final drive','ratio',2.2,5.4,ratioStep),...ratios]},
      {id:'alignment',label:'Alignment',fields:[
        field('camberF','Front camber','°',-5,1,.1),field('camberR','Rear camber','°',-5,1,.1),
        field('toeF','Front toe-in','°',-.5,.5,.01),field('toeR','Rear toe-in','°',-.5,.5,.01),
        field('caster','Front caster','°',2,12,.1)]},
      {id:'antiRoll',label:'Anti-Roll Bars',fields:pair('Front bar rate','Rear bar rate','N/m',0,60000,500)},
      {id:'springs',label:'Springs',fields:[...pair('Front wheel rate','Rear wheel rate','N/m',22000,120000,500),
        field('rideF','Front ride-height offset','m',-.035,.050,.005),field('rideR','Rear ride-height offset','m',-.035,.050,.005)]},
      {id:'damping',label:'Damping',fields:[
        field('bumpF','Front bump','N·s/m',500,8000,50),field('bumpR','Rear bump','N·s/m',500,8000,50),
        field('reboundF','Front rebound','N·s/m',750,12000,50),field('reboundR','Rear rebound','N·s/m',750,12000,50)]},
      {id:'aero',label:'Aerodynamics',fields:pair('Front downforce area','Rear downforce area','m²',0,2,.01)},
      {id:'brakes',label:'Brakes',fields:[
        field('bias','Front brake share','fraction',.40,.80,.01), field('pressure','Brake pressure scale','×',.50,1.50,.01)]},
      {id:'differential',label:'Differential',fields:diff}
    ];
  }

  // Protect calibrated engine curves and schemas from accidental UI edits.
  function freezeTree(obj){
    Object.values(obj).forEach(v => { if(v && typeof v==='object') freezeTree(v); });
    return Object.freeze(obj);
  }
  freezeTree(presets);
  freezeTree(factory);
  freezeTree(tireCompounds);
  const schemas=freezeTree(Object.fromEntries(Object.entries(presets).map(([k,p])=>[k,buildSchema(p)])));
  const modelId = id => Object.hasOwn(presets,id) ? id : 'vermilion';
  const storageKey = id => 'sundown.physics.tune.v'+version+'.'+id;
  const sessionTunes=new Map();

  // Plain enumerable fields make this struct portable via JSON.stringify.
  // Schema additions read as the corresponding factory values in older saves.
  class CarTuneData {
    constructor(model,values={}){
      this.version=version;
      this.model=modelId(model);
      const stock=factory[this.model];
      for(const group of schemas[this.model]){
        const normalized={...stock[group.id]};
        for(const f of group.fields){
          const source=values?.[group.id]?.[f.key];
          let value=typeof source==='number' && Number.isFinite(source) ? source : normalized[f.key];
          value=Math.min(f.max,Math.max(f.min,value));
          normalized[f.key]=Number((f.min+Math.round((value-f.min)/f.step)*f.step).toFixed(5));
        }
        this[group.id]=normalized;
      }
      this.compound=compoundId(values?.compound,presets[this.model].compound);
      // Adjacent ratios stay ordered. Per-gear minima leave room for all
      // remaining gears, even if the first slider is set to its minimum.
      for(let gear=2;gear<=presets[this.model].gearCount;gear++){
        const key='gear'+gear,prev=this.gearing['gear'+(gear-1)];
        this.gearing[key]=Math.min(this.gearing[key],Number((prev-.02).toFixed(2)));
      }
    }
  }
  function normalize(model,values){return new CarTuneData(model,values);}
  function defaults(model){return normalize(model);}
  function exportJSON(model,values){return JSON.stringify(normalize(model,values),null,2);}
  function importJSON(model,text){
    const data=JSON.parse(text);
    if(!data || typeof data!=='object' || ![1,version].includes(data.version) || data.model!==modelId(model)){
      throw new Error('Choose a version '+version+' tune for '+presets[modelId(model)].name+'.');
    }
    if(!schemas[data.model].every(g=>data[g.id] && typeof data[g.id]==='object' && !Array.isArray(data[g.id]))){
      throw new Error('The tune file must include all nine tuning categories.');
    }
    return normalize(model,data);
  }
  function load(model){
    const id=modelId(model);
    if(sessionTunes.has(id)) return normalize(id,sessionTunes.get(id));
    try{
      const data=localStorage.getItem(storageKey(id))||localStorage.getItem('sundown.physics.tune.v1.'+id);
      if(data) return importJSON(id,data);
    }catch{/* A damaged or inaccessible local save falls back to factory calibration. */}
    return defaults(id);
  }
  function save(model,values){
    const id=modelId(model),tune=normalize(id,values);
    sessionTunes.set(id,normalize(id,tune));
    try{localStorage.setItem(storageKey(id),JSON.stringify(tune));}
    catch{/* The tune stays usable for this session if browser storage is full. */}
    return tune;
  }
  return Object.freeze({presets,tireCompounds,compoundId,CarTuneData,schema:model=>schemas[modelId(model)],defaults,load,save,normalize,exportJSON,importJSON});
})();
