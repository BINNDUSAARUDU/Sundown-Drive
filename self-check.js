'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function script(name) { return fs.readFileSync(path.join(__dirname,name), 'utf8'); }

const storage = new Map();
const career = vm.createContext({
  readSaved:(key,fallback)=>storage.get(key)??fallback,
  save:(key,value)=>storage.set(key,String(value)),
  DriveServices:{leaderboardConfigured:false},
  garageCars:{vermilion:{name:'Vermilion GT'},supra:{name:'Toyota Supra MK4'}},
  selectedModel:'vermilion'
});
vm.runInContext(script('physics-tune.js'),career);
vm.runInContext(script('progression.js'),career);
const profile=vm.runInContext('Progression.profile()',career);
assert.equal(profile.credits,1200,'new local career receives starter credits');
const upgrade=vm.runInContext("Progression.purchase('vermilion','engine')",career);
assert.equal(upgrade.ok,true);
assert.ok(vm.runInContext("Progression.vehicleOptions('vermilion').enginePowerScale",career)>1);
const earned=vm.runInContext("Progression.awardRun({record:true,clean:true,won:true,region:'tokyo'})",career);
assert.equal(earned,800);
assert.equal(vm.runInContext('Progression.profile().completed',career),1);
assert.ok(vm.runInContext("Progression.profile().achievements.includes('clean-run')",career));
assert.equal(vm.runInContext("Progression.vehicleOptions('vermilion').tireCompound",career),'street');
assert.equal(vm.runInContext("Progression.selectCompound('vermilion','semi-slick').ok",career),false,'locked compounds cannot be selected');
assert.equal(vm.runInContext("Progression.selectCompound('vermilion','unknown').ok",career),false,'arbitrary compound names are rejected');
assert.equal(vm.runInContext("Progression.selectCompound('vermilion','winter').ok",career),false,'winter tires remain locked before tire upgrades');
assert.equal(vm.runInContext("Progression.purchase('vermilion','tires').ok",career),true);
assert.equal(vm.runInContext("Progression.selectCompound('vermilion','sport').ok",career),true);
assert.equal(vm.runInContext("Progression.vehicleOptions('vermilion').tireCompound",career),'semi-slick');
assert.equal(vm.runInContext("Progression.selectCompound('vermilion','wet').ok",career),true,'wet tires unlock at tire level one');
assert.equal(vm.runInContext("Progression.selectCompound('supra','road').ok",career),true);
assert.equal(vm.runInContext("Progression.vehicleOptions('vermilion').tireCompound",career),'wet','compound selection is stored per vehicle');
assert.equal(vm.runInContext("Progression.vehicleOptions('supra').tireCompound",career),'street');
vm.runInContext("Progression.awardRun({})",career);
assert.equal(vm.runInContext("Progression.purchase('vermilion','tires').ok",career),true);
assert.equal(vm.runInContext("Progression.selectCompound('vermilion','slick').ok",career),true,'slick compound unlocks with tire level two');
assert.equal(vm.runInContext("Progression.vehicleOptions('vermilion').tireCompound",career),'slick');
assert.equal(vm.runInContext("Progression.selectCompound('vermilion','winter').ok",career),true,'winter tires unlock at tire level two');
assert.equal(vm.runInContext("Progression.compoundChoices('vermilion').filter(choice=>choice.unlocked).length",career),5,
  'all five compounds unlock by tire level two');
const legacyCareer=JSON.parse(storage.get('career'));
legacyCareer.compounds={vermilion:'sport',supra:'road'};
storage.set('career',JSON.stringify(legacyCareer));
assert.equal(vm.runInContext("Progression.vehicleOptions('vermilion').tireCompound",career),'semi-slick',
  'legacy sport career selections map to semi-slick');
assert.equal(vm.runInContext("Progression.vehicleOptions('supra').tireCompound",career),'street',
  'legacy road career selections map to street');
vm.runInContext("Progression.visit('sotoyama');Progression.visit('sotoyama')",career);
assert.equal(vm.runInContext("Progression.profile().regions.length",career),2,'region visits are idempotent');

const tires=vm.createContext({});
vm.runInContext(script('physics-tune.js'),tires);
vm.runInContext(script('physics-tires.js'),tires);
assert.ok(vm.runInContext("TireDynamics.compoundFor('sport','road').grip",tires)>
  vm.runInContext("TireDynamics.compoundFor('road','road').grip",tires));
assert.equal(vm.runInContext("TireDynamics.compoundFor('wet').label",tires),'Wet');
assert.equal(vm.runInContext("TireDynamics.compoundFor('winter').ice",tires)>1,true,'winter compound improves modeled ice grip');
assert.equal(vm.runInContext("TireDynamics.compoundFor('not-a-compound','road').grip",tires),
  vm.runInContext("TireDynamics.compoundFor('street','street').grip",tires),'physics rejects arbitrary compounds');
assert.equal(vm.runInContext("TireDynamics.compoundFor('__proto__','bad-fallback').grip",tires),
  vm.runInContext("TireDynamics.compoundFor('street','street').grip",tires),'invalid fallbacks remain safe');

const climate=vm.createContext({Math});
vm.runInContext(script('dynamics.js'),climate);
const weather=vm.runInContext("new DriveClimate().sample({id:'solana',galleries:[]},{x:0,z:0,y:120},20,'summer',1/120)",climate);
assert.ok(weather.pressureKPa<101.325 && weather.pressureKPa>95);
assert.ok(Number.isFinite(weather.ambientC));

const smokeContext=vm.createContext({});
vm.runInContext(script('tire-smoke.js'),smokeContext);
const Smoke=vm.runInContext('TireSmoke',smokeContext);
function smokePuffs(car){
  const smoke=new Smoke({getContext:()=>({clearRect(){}})});
  smoke.sprite=()=>null;
  smoke.emit(car,'@driver',.1,'summer',[0,0,0]);
  return smoke.pool.filter(puff=>puff.life>0);
}
const smokeWheels=Array.from({length:4},()=>({slipAngle:0,slipRatio:0}));
const ordinaryPuffs=smokePuffs({x:0,z:0,yaw:0,speed:12,vx:0,vz:-12,throttle:.9,onRoad:true,wheels:smokeWheels});
const driftWheels=smokeWheels.map((wheel,index)=>index<2?wheel:{slipAngle:.58,slipRatio:.5});
const driftPuffs=smokePuffs({x:0,z:0,yaw:0,speed:12,vx:5,vz:-11,throttle:.5,yawRate:.8,onRoad:true,wheels:driftWheels});
assert.ok(driftPuffs.length>ordinaryPuffs.length,'heavy rear-wheel drift emits more smoke');
assert.ok(driftPuffs[0].radius>ordinaryPuffs[0].radius*1.5,'heavy drift smoke has a larger plume');
assert.ok(driftPuffs[0].life>ordinaryPuffs[0].life+.5,'heavy drift smoke lasts longer');
const handbrakePuffs=smokePuffs({x:0,z:0,yaw:0,speed:12,vx:0,vz:-12,throttle:0,handbrake:1,onRoad:true,wheels:smokeWheels});
assert.ok(handbrakePuffs.length>0,'handbrake can emit smoke without throttle');

const onlineCalls=[];
const services=vm.createContext({
  window:{SundownDriveConfig:{services:{roomsBaseUrl:'https://rooms.example/api/rooms'}}},
  location:{protocol:'https:',origin:'https://game.example'},
  URLSearchParams,AbortSignal,
  fetch:async(url,options)=>{onlineCalls.push([url,options]);return {ok:true,json:async()=>({ok:true})}}
});
vm.runInContext(script('services.js'),services);
assert.equal(vm.runInContext('DriveServices.roomsConfigured',services),true);
vm.runInContext("DriveServices.room('create',{map:'solana'})",services).then(()=>{
  assert.equal(onlineCalls[0][0],'https://rooms.example/api/rooms/create');
  assert.equal(onlineCalls[0][1].method,'POST');
  console.log('Sundown Drive self-check passed.');
}).catch(error=>{console.error(error);process.exitCode=1});
