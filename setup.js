const qualities={
  smooth:{name:'Smooth',size:'720p',pixels:'1280 × 720',rates:[30]},
  standard:{name:'Standard',size:'Full HD',pixels:'1920 × 1080',rates:[60,120]},
  ultra:{name:'Ultra',size:'4K UHD',pixels:'3840 × 2160',rates:[120,60,30]}
};
const maps={japan:{name:'Japan',area:'Shibuya · Tokyo',detail:'Ten regions from Tokyo to the Snow Alps.'},solana:{name:'Port Solana',area:'Florida coast',detail:'Art Deco streets and oceanfront boulevards.'},summit:{name:'Alpine Pass',area:'High country',detail:'Forest switchbacks and a mountain village.'}};
const seasons={summer:{name:'Clear summer',detail:'Clear skies · dry grip'},rain:{name:'Spring rain',detail:'Rainfall · wet asphalt'},winter:{name:'Winter snow',detail:'Snowfall · reduced grip'}};
function normalizeSetup(obj){
  obj=obj&&typeof obj==='object'?obj:{};
  const quality=Object.hasOwn(qualities,obj.quality)?obj.quality:'standard',rates=qualities[quality].rates;
  return {quality,fps:rates.includes(obj.fps)?obj.fps:rates[0],map:Object.hasOwn(maps,obj.map)?obj.map:'japan',
    destination:Japan.stops.some(r=>r.id===obj.destination)?obj.destination:'tokyo',
    course:Object.hasOwn(Japan.courses,obj.course)?obj.course:'tour',weather:Object.hasOwn(seasons,obj.weather)?obj.weather:'summer'};
}
function savedSetup(){try{return normalizeSetup(JSON.parse(localStorage.getItem('sundown.setup')))}catch{return normalizeSetup()}}
let visualDraft;
function graphicsTools(){
  const {labels,levels}=WeatherGraphics;
  const select=(id,name,values,value)=>'<label>'+name+'<select data-fx="'+id+'">'+values.map(([k,v])=>
    '<option value="'+k+'"'+(k===value?' selected':'')+'>'+v+'</option>').join('')+'</select></label>';
  const choices=levels.map((v,i)=>[i,v]);
  const preset=Object.keys(labels).every(k=>visualDraft[k]===visualDraft.rain)?visualDraft.rain:-1;
  return '<div class="fxControls">'+select('fixed','Resolution',[[false,'Adaptive'],[true,'Full target']],visualDraft.fixed)+'</div>'+
    '<fieldset><legend>Motion Blur</legend><div class="fxControls">'+
    select('blurQuality','Quality', ['Off',...levels].map(s=>[s.toLowerCase(),s]),visualDraft.blurQuality)+
    '<label>Intensity<input aria-label="Motion blur intensity" id="blurStrength" type="range" min="0" max="100" value="'+Math.round(100*visualDraft.blurIntensity)+'"><output id="blurOut">'+Math.round(100*visualDraft.blurIntensity)+'%</output></label></div></fieldset>'+
    '<fieldset><legend>Weather Effects</legend><div class="fxControls">'+
    select('preset','Preset',[[-1,'Custom'],...choices],preset)+Object.entries(labels).map(([k,v])=>select(k,v,choices,visualDraft[k])).join('')+'</div></fieldset>';
}
function bindGraphics(){
  const range=$('blurStrength');if(!range)return;
  range.oninput=()=>{visualDraft.blurIntensity=Number(range.value)/100;$('blurOut').textContent=range.value+'%'};
  const list=document.querySelectorAll('[data-fx]');
  for(const sel of list)sel.onchange=()=>{
    const k=sel.dataset.fx;
    if(k==='fixed'){visualDraft.fixed=sel.value==='true';return}
    if(k==='blurQuality'){visualDraft[k]=sel.value;return}
    if(k==='preset'){
      if(sel.value!=='-1')for(const field of list)if(field.dataset.fx in WeatherGraphics.labels){
        field.value=sel.value;visualDraft[field.dataset.fx]=Number(sel.value);
      }
    }else visualDraft[k]=Number(sel.value);
    document.querySelector('[data-fx="preset"]').value=Object.keys(WeatherGraphics.labels).every(i=>visualDraft[i]===visualDraft.rain)?visualDraft.rain:-1;
  };
}
let settings=savedSetup(),draft,setupPage='world';
function syncSetupMenu(){
  const m=maps[settings.map],q=qualities[settings.quality];
  document.body.dataset.map=settings.map;
  $('areaName').textContent=m.name.toUpperCase();$('regionName').textContent=(settings.map==='japan'?Japan.stops.find(r=>r.id===settings.destination).name:m.area).toUpperCase();
  $('mapValue').textContent=m.name;$('seasonValue').textContent=settings.map==='japan'&&settings.weather==='summer'?'Dynamic':seasons[settings.weather].name;
  $('graphicsValue').textContent=q.name+' · '+q.size+' / '+settings.fps;
  $('panelTag').textContent=m.name.toUpperCase();
  $('areaIcon').setAttribute('href',settings.map==='summit'?'#mountain':'#sunmark');
}
function openSetup(page='world'){
  visualDraft={...WeatherGraphics.prefs,blurQuality:Driver.prefs.blurQuality,blurIntensity:Driver.prefs.blurIntensity};
  draft={...settings};setupPage=page;renderSetup();document.querySelector('[data-page="'+page+'"]').focus();
}
function renderSetup(){
  const tabs='<div class="settingsTabs" role="group" aria-label="Drive setup section">'+(room?[['graphics','Graphics']]:[['world','Map & season'],['graphics','Graphics']]).map(([id,label])=>'<button data-page="'+id+'" aria-pressed="'+(id===setupPage)+'">'+label+'</button>').join('')+'</div>';
  function field(name,label,items){
    const choices=items.map(([key,title,detail])=>'<button type="button" data-option="'+name+'" data-value="'+key+'" aria-pressed="'+(key===draft[name])+'">'+(name==='map'?'<i class="mapArt '+key+'"></i>':'')+'<b>'+title+'</b>'+(detail?'<small>'+detail+'</small>':'')+'</button>').join('');
    return '<fieldset><legend>'+label+'</legend><div class="choices '+name+'">'+choices+'</div></fieldset>';
  }
  let content;
  if(setupPage==='world'){
    content=field('map','Map',Object.entries(maps).map(([id,m])=>[id,m.name,m.detail]))+
            (draft.map==='japan'&&mode!=='friends'?JapanAtlas.setupChoices(draft):'')+
            field('weather','Season',Object.entries(seasons).map(([id,v])=>draft.map==='japan'&&id==='summer'?[id,'Dynamic','Sun · showers · alpine snow']:[id,v.name,v.detail]));
  }else{
    content=field('quality','Graphics quality',Object.entries(qualities).map(([id,q])=>[id,q.name,q.size+' · '+q.pixels]))+
            field('fps','Frame-rate target',qualities[draft.quality].rates.map(v=>[v,v+' FPS','']))+
            '<p class="note">Adaptive adjusts to frame time. Full target keeps WebGL at the selected resolution, up to 4K on Ultra. Check FPS and render size on the speedometer.</p>'+graphicsTools();
  }
  const restart=state==='paused'&&(draft.map!==settings.map||(mode==='trial'&&(draft.weather!==settings.weather||draft.course!==settings.course)));
  if(restart)content+='<p class="note">Applying this selection starts a new drive.</p>';
  showPanel('setup','Drive setup',tabs+content,[[restart?'Start new drive':'Apply settings',applySetup],['Cancel',backFromDialog]]);
  bindGraphics();
  const jpLocation=$('jp-location');
  if(jpLocation){
    jpLocation.onchange=()=>{
      draft[jpLocation.dataset.field]=jpLocation.value;
      renderSetup();$('jp-location').focus();
    };
    if(state==='paused'&&mode!=='trial')jpLocation.closest('label').parentElement.querySelector('.jp-description').textContent='Use the Japan map to fast travel during a drive.';
  }
  document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{setupPage=b.dataset.page;renderSetup();document.querySelector('[data-page="'+setupPage+'"]').focus()});
  document.querySelectorAll('[data-option]').forEach(b=>b.onclick=()=>{
    const field=b.dataset.option,value=b.dataset.value;
    draft[field]=field==='fps'?Number(value):value;draft=normalizeSetup(draft);renderSetup();
    document.querySelector('[data-option="'+field+'"][data-value="'+value+'"]').focus();
  });
}
function applySetup(){
  WeatherGraphics.apply(visualDraft);
  Driver.prefs.blurIntensity=visualDraft.blurIntensity;Driver.prefs.blurQuality=visualDraft.blurQuality;Driver.apply();
  const old=settings;settings=normalizeSetup(draft);save('setup',JSON.stringify(settings));syncSetupMenu();if(!room)selectMode(mode);
  if(state==='paused'){
    if(old.map!==settings.map||(mode==='trial'&&(old.weather!==settings.weather||old.course!==settings.course))){toMenu();start();return}
    renderer.configure(settings);resume();notify('Drive setup applied');
  }else closePanel();
}
