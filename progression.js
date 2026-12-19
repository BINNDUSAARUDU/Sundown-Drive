'use strict';
const Progression = (() => {
  const categories = {
    engine: {label:'Engine tune', cost:650, max:3},
    tires: {label:'Tire setup', cost:520, max:3},
    cooling: {label:'Cooling package', cost:430, max:2}
  };
  const compounds = Object.freeze({
    street:{unlock:0},
    'semi-slick':{unlock:1},
    slick:{unlock:2},
    wet:{unlock:1},
    winter:{unlock:2}
  });
  const safeInt = (value, max=100000000) => Math.max(0, Math.min(max, Math.floor(Number(value) || 0)));
  function profile() {
    try {
      const value = JSON.parse(readSaved('career', '{}'));
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const savedCompounds=value.compounds&&typeof value.compounds==='object'&&!Array.isArray(value.compounds)?value.compounds:{};
        return {
          credits:value.credits===undefined?1200:safeInt(value.credits, 100000000), completed:safeInt(value.completed),
          achievements:Array.isArray(value.achievements) ? value.achievements.filter(v=>typeof v==='string').slice(0,64) : [],
          regions:Array.isArray(value.regions) ? value.regions.filter(v=>typeof v==='string').slice(0,32) : [],
          upgrades:value.upgrades && typeof value.upgrades==='object'&&!Array.isArray(value.upgrades) ? value.upgrades : {},
          compounds:savedCompounds
        };
      }
    } catch {}
    return {credits:1200,completed:0,achievements:[],regions:[],upgrades:{},compounds:{}};
  }
  function store(data) { save('career', JSON.stringify(data)); }
  function levels(data, model) {
    const current=data.upgrades[model]||{};
    return Object.fromEntries(Object.keys(categories).map(key=>[key,safeInt(current[key],categories[key].max)]));
  }
  function vehicleOptions(model) {
    const value=profile(),level=levels(value,model);
    return {
      enginePowerScale:1+level.engine*.035,
      gripScale:1+level.tires*.018,
      coolingScale:1+level.cooling*.18,
      tireCompound:compoundChoices(model,value).find(choice=>choice.selected)?.id||VehicleTuning.presets[model].compound
    };
  }
  function compoundChoices(model,data=profile()) {
    const level=levels(data,model),factory=VehicleTuning.compoundId(VehicleTuning.presets[model].compound);
    const saved=VehicleTuning.compoundId(data.compounds?.[model],null);
    const selected=saved&&(saved==='street'||saved===factory||level.tires>=compounds[saved].unlock)?saved:factory;
    return Object.entries(compounds).map(([id,item])=>({
      id,label:VehicleTuning.tireCompounds[id].label,selected:selected===id,
      unlocked:id==='street'||id===factory||level.tires>=item.unlock
    }));
  }
  function selectCompound(model,id) {
    const selected=VehicleTuning.compoundId(id,null);
    if(!selected||!Object.prototype.hasOwnProperty.call(compounds,selected))return {ok:false,message:'Unknown tire compound.'};
    if(!compoundChoices(model).some(choice=>choice.id===selected&&choice.unlocked))
      return {ok:false,message:'Upgrade tire setup to unlock that compound.'};
    const data=profile();data.compounds={...(data.compounds||{}),[model]:selected};store(data);
    return {ok:true,message:VehicleTuning.tireCompounds[selected].label+' compound selected'};
  }
  function awardRun(result={}) {
    const data=profile(),earned=250+(result.record?250:0)+(result.clean?120:0)+(result.won?180:0);
    data.credits=safeInt(data.credits+earned);
    data.completed++;
    const unlock=key=>{if(!data.achievements.includes(key))data.achievements.push(key)};
    if(data.completed===1)unlock('first-finish');
    if(result.record)unlock('personal-best');
    if(result.clean)unlock('clean-run');
    if(result.won)unlock('race-winner');
    if(result.region&&!data.regions.includes(result.region))data.regions.push(result.region);
    store(data);
    if(DriveServices.leaderboardConfigured){
      DriveServices.submitResult({...result,credits:earned}).catch(()=>{});
    }
    return earned;
  }
  function visit(region) {
    if(!region)return;
    const data=profile();
    if(!data.regions.includes(region)){data.regions.push(region);store(data)}
  }
  const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  function purchase(model, category) {
    const data=profile(),item=categories[category],level=levels(data,model);
    if(!item||level[category]>=item.max)return {ok:false,message:'Maximum level reached.'};
    const cost=item.cost*(level[category]+1);
    if(data.credits<cost)return {ok:false,message:'Not enough credits.'};
    data.credits-=cost;data.upgrades[model]={...level,[category]:level[category]+1};store(data);
    return {ok:true,message:item.label+' upgraded · −'+cost+' credits'};
  }
  function service(vehicle) {
    if(!vehicle)return {ok:false,message:'Service is available between drives.'};
    if(Math.abs(vehicle.speed)>.8)return {ok:false,message:'Stop the car before pit service.'};
    const wear=vehicle.wheels.reduce((sum,w)=>sum+(w.wear||0),0)/vehicle.wheels.length;
    const damage=Object.values(vehicle.damage||{}).reduce((sum,v)=>sum+(Number(v)||0),0);
    const cost=Math.ceil(90+wear*360+damage*210);
    const data=profile();
    if(data.credits<cost)return {ok:false,message:'Not enough credits for pit service.'};
    data.credits-=cost;store(data);
    for(const wheel of vehicle.wheels){
      wheel.wear=0;wheel.temp=24;wheel.carcassTemp=24;
      for(const sample of wheel.samples||[]){sample.wear=0;sample.surfaceTemp=24;sample.carcassTemp=24;sample.temp=24}
    }
    for(const part of Object.keys(vehicle.damage||{}))vehicle.damage[part]=0;
    vehicle.power=VehiclePower.create(vehicle.preset);
    return {ok:true,message:'Pit service complete · −'+cost+' credits'};
  }
  function openCareer(vehicle, back=backFromDialog) {
    const data=profile(),level=levels(data,selectedModel);
    const achievements={ 'first-finish':'First finish','personal-best':'Personal best','clean-run':'Clean run','race-winner':'Race winner' };
    const rows=Object.entries(categories).map(([key,item])=>
      '<button data-upgrade="'+key+'">'+item.label+' · Lv '+level[key]+'/'+item.max+' <small>Upgrade · '+item.cost*(level[key]+1)+' credits</small></button>').join('');
    const tireChoices=compoundChoices(selectedModel).map(choice=>
      '<button data-compound="'+choice.id+'" aria-pressed="'+choice.selected+'" '+(choice.unlocked?'':'disabled')+'>'+choice.label+(choice.unlocked?'': ' · Unlock at tire Lv '+compounds[choice.id].unlock)+'</button>').join('');
    const regions=data.regions.length?data.regions.map(escapeHtml).join(' · '):'No regions logged yet';
    const earned=data.achievements.map(key=>achievements[key]||'').filter(Boolean);
    const achievementText=earned.length?earned.join(' · '):'Complete events to earn achievements.';
    const offline=DriveServices.leaderboardConfigured?'Online leaderboard configured.':'Online leaderboard unavailable; local personal bests are saved on this device.';
    showPanel('career','Career & service',
      '<p><b>'+data.credits.toLocaleString()+' credits</b> · '+data.completed+' completed events</p>'+
      '<h3>Vehicle upgrades · '+garageCars[selectedModel].name+'</h3><div class="career-upgrades">'+rows+'</div>'+
      '<h3>Tire compound</h3><p>Selection applies at the next drive. Tire setup upgrades unlock more compounds.</p><div class="career-compounds">'+tireChoices+'</div>'+
      '<p><b>Achievements</b> · '+achievementText+'</p><p><b>Tour regions</b> · '+regions+'</p>'+
      '<h3>Pit service</h3><p>Repair wear and collision damage for <button id="pitService">service cost</button>. Service is a local between-drives option.</p>'+
      '<h3>Leaderboards</h3><button data-board="global" '+(DriveServices.leaderboardConfigured?'':'disabled')+'>Global</button> <button data-board="friends" '+(DriveServices.leaderboardConfigured?'':'disabled')+'>Friends</button><ol id="leaderboardRows"></ol>'+
      '<button id="shareCareer">Share career progress</button>'+
      '<p>'+offline+'</p>',
      [['Done',back]]);
    for(const button of document.querySelectorAll('[data-upgrade]'))button.onclick=()=>{
      const outcome=purchase(selectedModel,button.dataset.upgrade);
      if(outcome.ok)notify(outcome.message,2400);else notify(outcome.message,1800);
      openCareer(vehicle,back);
    };
    for(const button of document.querySelectorAll('[data-compound]'))button.onclick=()=>{
      const outcome=selectCompound(selectedModel,button.dataset.compound);
      if(outcome.ok)notify(outcome.message,1800);
      openCareer(vehicle,back);
    };
    for(const button of document.querySelectorAll('[data-board]'))button.onclick=async()=>{
      const list=document.getElementById('leaderboardRows');
      list.replaceChildren();
      const loading=document.createElement('li');loading.textContent='Loading…';list.append(loading);
      try{
        const result=await DriveServices.leaderboard({scope:button.dataset.board,map:settings.map});
        list.replaceChildren();
        const entries=Array.isArray(result.entries)?result.entries.slice(0,10):[];
        if(!entries.length){const empty=document.createElement('li');empty.textContent='No scores yet.';list.append(empty)}
        for(const entry of entries){
          const row=document.createElement('li'),name=document.createElement('span'),score=document.createElement('b');
          name.textContent=String(entry.name||'Driver').slice(0,32);
          score.textContent=Number.isFinite(Number(entry.time))?formatTime(Number(entry.time)):'—';
          row.append(name,score);list.append(row);
        }
      }catch{
        list.replaceChildren();
        const unavailable=document.createElement('li');unavailable.textContent='Leaderboard unavailable; local records are unaffected.';list.append(unavailable);
      }
    };
    const share=document.getElementById('shareCareer');
    share.onclick=async()=>{
      const text='Sundown Drive · '+data.completed+' events · '+data.credits.toLocaleString()+' credits · '+data.achievements.length+' achievements';
      try{
        if(navigator.share)await navigator.share({title:'Sundown Drive career',text});
        else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);notify('Career summary copied',1800)}
        else notify(text,3500);
      }catch{}
    };
    const pit=document.getElementById('pitService');
    if(pit){
      const wear=vehicle?.wheels.reduce((sum,w)=>sum+(w.wear||0),0)/(vehicle?.wheels.length||1)||0;
      const damage=Object.values(vehicle?.damage||{}).reduce((sum,v)=>sum+(Number(v)||0),0);
      pit.textContent=vehicle?'−'+Math.ceil(90+wear*360+damage*210)+' credits':'available in pause menu';
      pit.disabled=!vehicle||Math.abs(vehicle.speed)>.8;
      if(vehicle&&pit.disabled)pit.title='Stop the car before pit service.';
      pit.onclick=()=>{const outcome=service(vehicle);notify(outcome.message,2200);openCareer(vehicle,back)};
    }
  }
  return Object.freeze({profile,vehicleOptions,compoundChoices,selectCompound,purchase,awardRun,visit,service,openCareer});
})();
