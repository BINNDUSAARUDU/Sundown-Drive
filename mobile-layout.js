'use strict';
// The editor uses the driving surface's exact sizing, icon set and placement
// function. Its nodes are separate so a drag never sends live vehicle input.
const MobileLayout=(()=>{
  const K=MobileKit;
  const paths={
    left:'M17 4L8 12l9 8M10 4l-8 8 8 8',right:'M7 4l9 8-9 8M14 4l8 8-8 8',
    signalL:'M11 4 2 12l9 8v-5h10V9H11Z',signalR:'M13 4l9 8-9 8v-5H3V9h10Z',
    ignition:'M12 2v9M7 4a9 9 0 1 0 10 0',
    horn:'M2 10h6l8-5v14l-8-5H2zM5 14l1 5h3l-1-5M19 9q3 3 0 6M21 6q5 6 0 12',
    hand:'M5 4a11 11 0 0 0 0 16M19 4a11 11 0 0 1 0 16M12 5a7 7 0 1 1 0 14 7 7 0 1 1 0-14M12 8v5m0 2v.4',
    rear:'M2 6h20l-2 11H4zM5 14l4-4 3 3 3-2 4 3M12 17v3',
    calibrate:'M12 2v5m0 10v5M2 12h5m10 0h5M12 4a8 8 0 1 0 .01 0M11 12h2',
    stick:'M12 2a4 4 0 1 1 0 8 4 4 0 1 1 0-8M12 10v6M6 12l-4 6v3h20v-3l-4-6M2 18h20',
    wheel:'M12 2a10 10 0 1 0 .01 0M3 10h18M8 10l3 11m5-11-3 11M11 13h2',
    buttons:'M8 6l-6 6 6 6M16 6l6 6-6 6',gyro:'M3 8v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2M18 11v2M7 3q5-3 10 0M7 21q5 3 10 0',
    orbitLeft:'M5 4a10 10 0 1 0 14 1M5 11V4h7',orbitRight:'M19 4a10 10 0 1 1-14 1m14 6V4h-7',
    recover:'M4 12a8 8 0 1 1 3 6M4 5v7h7',tune:'M3 6h4m4 0h10M7 4v4h4V4zM3 17h10m4 0h4M13 15v4h4v-4z',
    edit:'M3 8h18v11H3zM8 11v5m-2.5-2.5h5M15 14h.2m2.8-2h.1M12 8V5h4',
    settings:'M9 4l1-2h4l1 2 3 1 2 1 2 4-2 2 1 4-3 3-3 .5-1 2.5h-4l-1-2.5L6 19l-3-3 1-4-2-2 2-4 2-1zM12 8a4 4 0 1 0 .01 0'
  };
  const symbol={wiper:'wipers',sound:'speaker',camera:'camera',lamps:'lamps',pause:'pause',telemetry:'route',atlas:'pin'};
  function icon(id){
    return '<svg viewBox="0 0 24 24" aria-hidden="true">'+(symbol[id]?'<use href="#'+symbol[id]+'"/>':'<path d="'+paths[id]+'"/>')+'</svg>';
  }
  const wheel='<svg class="rim" viewBox="0 0 120 120" aria-hidden="true">'+
    '<circle cx="60" cy="60" r="50" stroke="#adb8bd" stroke-width="17"/><circle cx="60" cy="60" r="50" stroke="#141c23" stroke-width="14"/>'+
    '<path fill="#68757a" stroke="#b2babc" d="M15 48Q60 54 105 48L101 62 79 69 68 104H52L41 69 19 62Z"/>'+
    '<path stroke="#252c30" stroke-width="6" d="M25 56L47 60M95 56L73 60M60 79V96"/>'+
    '<circle cx="60" cy="61" r="19" fill="#152129"/><use href="#sunmark" x="49" y="52" width="22" height="19" style="color:#ffab71"/>'+
    '<path d="M60 4V16" stroke="#ff995c" stroke-width="6"/></svg>';
  function face(id){
    if(id==='wheel')return wheel;
    if(id==='stick')return '<span class="rail"></span><span class="knob"></span>';
    if(id==='gas'||id==='brake')return '<span class="tread"></span><b>'+id+'</b>';
    return ({nitro:'N₂O',reverse:'R',shiftUp:'+',shiftDown:'−',clutch:'CL'})[id]||icon(id);
  }
  const place=(b,r)=>{
    b.style.left=r.x+'px';b.style.top=r.y+'px';
    b.style.width=r.w+'px';b.style.height=r.h+'px';
    b.style.setProperty('--d',Math.round(r.w)+'px');
    b.style.setProperty('--alpha',r.opacity);
  };
  function draw(layer,p,gear,map){
    const W=layer.clientWidth,H=layer.clientHeight;
    if(!W||!H)return {};
    const bank=window.innerWidth>window.innerHeight?'wide':'tall';
    const boxes=K.plan(p,bank,W,H,gear,map),nodes={};
    layer.replaceChildren();
    for(const box of boxes){
      const b=document.createElement('button'),id=box.id;
      b.type='button';b.className='road-key';b.dataset.control=id;
      b.title=K.labels[id];b.setAttribute('aria-label',b.title);b.innerHTML=face(id);
      place(b,box);layer.append(b);nodes[id]=b;
    }
    return {bank,boxes,nodes,W,H};
  }
  let page,work,surface,chosen,drag,done,commit,gear;
  const by=id=>page.querySelector('#mc-'+id);
  const cell=()=>work.banks[surface.bank][K.key(work,chosen)]??={size:1,opacity:.85};
  function inspect(){
    if(!surface?.boxes)return;
    for(const [id,b] of Object.entries(surface.nodes)){
      b.classList.toggle('chosen',chosen===id);b.setAttribute('aria-pressed',String(chosen===id));
    }
    const s=cell(),shown=K.shown(chosen,s);
    by('which').value=chosen;by('show').checked=shown;by('show').disabled=K.required.includes(chosen);
    for(const name of ['size','opacity']){
      const percent=Math.round(100*s[name]);by(name).value=percent;by(name+'Value').textContent=percent+'%';
      by(name).disabled=!shown;
    }
    if(!shown)message('Switch on Show to place this button.');
    else if(!K.available(chosen,work,Driver.prefs.gearbox,false,settings.map))
      message(chosen==='atlas'?'Visible in Japan.':chosen==='clutch'?'Visible in Manual + clutch.':'Visible in manual gears.');
    else message('Drag to position · Tap to select');
  }
  function message(text){by('status').textContent=text}
  function redraw(){
    if(!page?.open)return;
    drag=null;
    // Preview exactly the current setup unless explicitly editing a hidden shifter or map.
    gear=['shiftUp','shiftDown','clutch'].includes(chosen)?'clutch':Driver.prefs.gearbox;
    surface=draw(by('surface'),work,gear,chosen==='atlas'?'japan':settings.map);
    if(!surface.boxes)return;
    const select=by('which');select.replaceChildren();
    for(const id in K.labels)if(K.available(id,work,gear,true)){
      select.add(new Option(K.labels[id],id));
    }
    if(!K.available(chosen,work,gear,true))chosen='gas';
    by('hand').value=work.hand;
    inspect();
  }
  function move(x,y){
    const r=surface.boxes.find(v=>v.id===chosen);if(!r)return;
    const dest=K.free(x,y,r.w,r.h,surface.W,surface.H,surface.boxes.filter(v=>v!==r),3);
    if(!dest)return;
    Object.assign(r,dest);
    const s=cell();s.x=work.hand==='left'?1-r.x/surface.W:r.x/surface.W;s.y=r.y/surface.H;
    place(surface.nodes[chosen],r);
  }
  function open(p,save,exit){
    work=K.normalize(p);chosen='gas';done=exit;commit=save;gear='clutch';
    page=$('layoutEditor');
    page.dataset.back=state==='paused'?'road':'title';
    page.innerHTML='<div class="mc-bar"><div class="mc-name"><strong>Customize Controls</strong><small id="mc-status" role="status"></small></div>'+
      '<select id="mc-which" aria-label="Control to edit"></select><select id="mc-hand" aria-label="Layout"><option value="right">Right-handed</option><option value="left">Left-handed</option></select>'+
      '<label class="mc-check"><input id="mc-show" type="checkbox"> Show</label>'+
      ['size','opacity'].map(k=>'<label class="mc-scale mc-'+k+'">'+(k==='size'?'Size':'Opacity')+'<input id="mc-'+k+'" type="range" min="'+(k==='size'?60:10)+'" max="'+(k==='size'?180:100)+'" step="5"><output id="mc-'+k+'Value"></output></label>').join('')+
      '<div class="mc-actions"><button id="mc-reset">Reset to Default</button><button id="mc-cancel">Cancel</button><button id="mc-apply">Apply</button><button id="mc-save">Save</button></div></div>'+
      '<div class="road-pad" id="mc-surface" aria-label="Live control layout"></div>';
    page.showModal();redraw();
    const stop=()=>{drag=null;page.close();page.replaceChildren();surface=null;done()};
    page.oncancel=e=>{e.preventDefault();stop()};
    by('cancel').onclick=stop;
    by('apply').onclick=()=>message(commit(work)?'Applied and saved on this device':'Applied for this session');
    by('save').onclick=()=>{commit(work);stop()};
    by('reset').onclick=()=>{work.banks[surface.bank]={};work.hand='right';chosen='gas';redraw();message('Defaults restored · Save to keep')};
    by('hand').onchange=e=>{work.hand=e.target.value;redraw()};
    by('which').onchange=e=>{chosen=e.target.value;redraw()};
    by('show').onchange=e=>{cell().show=e.target.checked;redraw()};
    by('size').oninput=e=>{cell().size=+e.target.value/100;redraw()};
    by('opacity').oninput=e=>{
      const a=cell().opacity=+e.target.value/100;
      surface.nodes[chosen]?.style.setProperty('--alpha',a);
      by('opacityValue').textContent=Math.round(100*a)+'%';
    };
    const zone=by('surface');
    zone.onpointerdown=e=>{
      const b=e.target.closest('[data-control]');if(!b||drag||e.button!==0)return;
      e.preventDefault();chosen=b.dataset.control;inspect();
      const r=surface.boxes.find(v=>v.id===chosen);
      drag={id:e.pointerId,x:r.x-e.clientX,y:r.y-e.clientY};
      zone.setPointerCapture(e.pointerId);b.focus({preventScroll:true});
    };
    zone.onpointermove=e=>{if(e.pointerId===drag?.id)move(e.clientX+drag.x,e.clientY+drag.y)};
    zone.onpointercancel=zone.onlostpointercapture=zone.onpointerup=e=>{
      if(e.pointerId===drag?.id){drag=null;message('Position updated')}
    };
    zone.oncontextmenu=e=>e.preventDefault();
    zone.onkeydown=e=>{
      const b=e.target.closest('[data-control]');if(!b)return;
      chosen=b.dataset.control;inspect();
      const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(!d)return;
      e.preventDefault();const r=surface.boxes.find(v=>v.id===chosen),step=e.shiftKey?12:3;
      move(r.x+d[0]*step,r.y+d[1]*step);
    };
  }
  return {icon,draw,open,redraw};
})();
