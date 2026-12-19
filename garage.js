const garageCars={
  vermilion:{name:'Vermilion GT',kind:'Sport coupe',detail:'Balanced grip and power',engine:8.9,grip:1,drag:.00135},
  apex:{name:'Apex Sprint',kind:'Open-wheel',detail:'Quick launch and turn-in',engine:11.9,grip:1.17,drag:.00142},
  vortex:{name:'Vortex R',kind:'Endurance prototype',detail:'Low drag on long straights',engine:10.4,grip:1.1,drag:.00104},
  supra:{name:'Toyota Supra MK4',kind:'1994 · Twin turbo',detail:'Arcade tune · 300 km/h'}
};
let selectedModel='vermilion';
try{const saved=localStorage.getItem('sundown.car');if(Object.hasOwn(garageCars,saved))selectedModel=saved}catch{}
const finishes={Factory:null,Glacier:'#e8f0f5',Ink:'#18212c',Lagoon:'#009b96',Solar:'#f2ac28',Iris:'#7663d2',Ember:'#e23920'};
function carPaint(model){
  const key=readSaved('paint.'+model,'Factory');
  return Object.hasOwn(finishes,key)&&finishes[key]?rgb(finishes[key]):null;
}
function openGarage(){
  const options=Object.entries(garageCars).map(([id,item])=>
    '<button class="garage-card" data-car="'+id+'" aria-pressed="'+(id===selectedModel)+'"><img src="garage-'+id+(id==='supra'?'.jpg':'.png')+'" alt=""><span><small>'+item.kind+'</small><b>'+item.name+'</b><em>'+item.detail+'</em></span></button>').join('');
  showPanel('garage','Choose your car','<div class="garage-grid">'+options+'</div><h3>Tire compound</h3><div class="garage-compounds"></div><h3>Body paint</h3><div class="paints"></div>',[['Done',backFromDialog]]);
  function colors(){
    const row=document.querySelector('.paints');row.replaceChildren();
    for(const [name,color] of Object.entries(finishes)){
      const b=document.createElement('button');b.textContent=name;b.style.setProperty('--paint',color||'#b6b5ae');
      b.setAttribute('aria-pressed',String(readSaved('paint.'+selectedModel,'Factory')===name));
      b.onclick=()=>{save('paint.'+selectedModel,name);colors()};row.append(b);
    }
  }
  function tires(){
    const row=document.querySelector('.garage-compounds');row.replaceChildren();
    for(const choice of Progression.compoundChoices(selectedModel)){
      const b=document.createElement('button');b.textContent=choice.label;
      b.disabled=!choice.unlocked;b.setAttribute('aria-pressed',String(choice.selected));
      if(!choice.unlocked)b.title='Upgrade tire setup to unlock this compound.';
      b.onclick=()=>{
        const result=Progression.selectCompound(selectedModel,choice.id);
        if(result.ok)notify(result.message,1800);
        tires();
      };
      row.append(b);
    }
  }
  colors();
  tires();
  document.querySelectorAll('[data-car]').forEach(b=>b.onclick=()=>{
    selectedModel=b.dataset.car;save('car',selectedModel);colors();tires();selectMode(mode);$('carValue').textContent=garageCars[selectedModel].name;
    document.querySelectorAll('[data-car]').forEach(button=>button.setAttribute('aria-pressed',String(button===b)));
  });
}
function raceMeshes(renderer,model){
  renderer.garage??=new Map();
  if(!renderer.garage.has(model)){
    if(model==='supra') {
      const car=SupraAsset.bind(renderer);
      renderer.garage.set(model,car);
      return car;
    }
    const parts=[],hero=renderer.upload(buildRaceCar(model,parts));
    renderer.garage.set(model,{hero,wheels:parts.map(w=>({...w,mesh:renderer.upload(w.mesh)}))});
  }
  return renderer.garage.get(model);
}
function drawFriends(renderer,nearby,player,draw){
  for(const other of nearby){
    if(Math.hypot(other.x-player.x,other.z-player.z)>renderer.profile.traffic)continue;
    if(other.ghost&&Math.hypot(other.x-player.x,other.z-player.z)<4)continue;
    renderer.setVehicleLights(other);
    drawPlayerCar(raceMeshes(renderer,other.model),other,draw,null,true);
  }
}
