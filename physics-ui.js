// Vehicle instruments read a snapshot of the completed physics step. Updating
// DOM and sending telemetry never advances the simulation or changes its clock.
const PhysicsUI = (() => {
  const byId = id => document.getElementById(id);
  const wheelNames = ['FL','FR','RL','RR'];
  const wheelLabels = ['Front left','Front right','Rear left','Rear right'];
  const damageNames = {
    suspension:'Suspension geometry', engine:'Engine', transmission:'Transmission',
    driveline:'Driveline', body:'Body panels', aero:'Aerodynamics'
  };
  const settingsKey = 'sundown.driver.v1';
  const preference = {steering:'normal', abs:true, wear:true};
  let visible = false;
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) || '{}');
    preference.steering = saved.steering === 'simulation' ? 'simulation' : 'normal';
    if (typeof saved.abs === 'boolean') preference.abs = saved.abs;
    if (typeof saved.wear === 'boolean') preference.wear = saved.wear;
    visible = saved.hud === true;
  } catch { /* Private browsing can disable storage. Session controls still work. */ }
  function remember() {
    try { localStorage.setItem(settingsKey, JSON.stringify({...preference,hud:visible})); } catch {}
  }
  const options = () => ({...preference});
  let driving = false, hud = null, tab = 'power', lastPaint = -Infinity;
  let stream = false, inFlight = null, lastSend = -Infinity, streamText = 'Off';
  const bridge = 'http://127.0.0.1:20778/telemetry';
  const short = (n, precision = 2) => Number.isFinite(n) ? Number(n.toFixed(precision)) : 0;
  const signed = n => n > 0 ? '+' + n : String(n);
  const pct = n => Math.round(100 * (n || 0));
  const gear = n => n < 0 ? 'R' : n > 0 ? String(n) : 'N';

  // The export is intentionally one compact datagram per time-stamped sample.
  // Forces are in N, steering feedback is in N·m, and wheel temperatures are °C.
  function packet(s) {
    const p = s.power;
    const damage = {};
    for (const key of Object.keys(damageNames)) damage[key] = short(s.damage[key], 4);
    return {
      schema:'sundown.telemetry.v1', model:s.model, tick:s.tick, timeS:short(s.tick/360, 5),
      speedMps:short(s.speed), rpm:short(p.rpm, 0), gear:p.gear, powerKW:short(p.powerKW),
      torqueNm:short(p.torqueNm), boostKPa:short(p.boostKPa), ffbNm:short(s.ffbNm, 3),
      coolantC:short(p.coolantC,1), oilC:short(p.oilC,1),
      steerRad:short(s.steerAngle, 4), tcsCut:short(p.cut||0,3),escBrake:short(p.esc||0,3),clutchNm:short(p.clutchNm,1), damage,
      wheels:s.wheels.map((w,i) => ({
        corner:wheelNames[i], fxN:short(w.fx, 1), fyN:short(w.fy, 1), limitN:short(w.limit, 1),
        loadN:short(w.load, 1), slipRatio:short(w.slipRatio, 4), slipAngleRad:short(w.slipAngle, 4),
        tempC:short(w.temp, 1), carcassC:short(w.carcassTemp, 1), wear:short(w.wear, 5),
        brakeTempC:short(w.brakeTemp, 1), brakeFade:short(w.brakeFade, 3),
        compression:short(w.compression, 4), abs:!!w.absActive, surface:w.surface
      }))
    };
  }
  function setStreamStatus(text) {
    streamText = text;
    const field = byId('pu-stream-note');
    if (field) field.textContent = text;
    const checkbox = byId('pu-stream-input');
    if (checkbox) checkbox.checked = stream;
    const flag = byId('pu-stream-flag');
    if (flag) flag.textContent = stream ? 'UDP · '+text : '';
  }
  function setStream(enabled) {
    stream = enabled;
    if (inFlight) { inFlight.abort(); inFlight = null; }
    lastSend = -Infinity;
    setStreamStatus(enabled ? 'Waiting for drive' : 'Off');
  }
  async function exportSample(s, now) {
    if (!stream || inFlight || now - lastSend < 50) return;
    lastSend = now;
    const controller = new AbortController();
    inFlight = controller;
    const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch(bridge, {
        method:'POST', credentials:'omit', headers:{'Content-Type':'application/json'},
        body:JSON.stringify(packet(s)), signal:controller.signal
      });
      if (!response.ok) throw new Error('Bridge rejected sample');
      if (inFlight === controller && streamText !== 'Sending') setStreamStatus('Sending');
    } catch {
      if (inFlight === controller) {
        stream = false;
        setStreamStatus('Bridge unavailable. Start the bridge and enable export again.');
        if (driving && typeof notify === 'function') notify('UDP bridge unavailable', 2500);
      }
    } finally {
      clearTimeout(timeout);
      if (inFlight === controller) inFlight = null;
    }
  }
  function ensureHud() {
    if (hud) return;
    hud = document.createElement('section');
    hud.id = 'physics-hud';
    hud.hidden = true;
    hud.setAttribute('aria-label','Live vehicle diagnostics');
    hud.innerHTML = '<div class="pu-hud-head"><h2>Telemetry</h2><span id="pu-stream-flag"></span><button type="button" id="pu-dismiss" aria-label="Close telemetry">×</button></div>'+
      '<div class="pu-tabs" role="group" aria-label="Telemetry view">'+
      [['power','Powertrain'],['wheel','Wheels'],['damage','Damage']].map(([id,name]) =>
        '<button type="button" data-instrument="'+id+'">'+name+'</button>').join('')+
      '</div><div class="pu-instruments"></div>';
    byId('hud').append(hud);
    byId('pu-dismiss').onclick = toggleHud;
    for (const b of hud.querySelectorAll('[data-instrument]')) b.onclick = () => {
      tab = b.dataset.instrument; renderTab();
    };
    renderTab();
  }
  function renderTab() {
    for (const b of hud.querySelectorAll('[data-instrument]')) b.setAttribute('aria-pressed', String(b.dataset.instrument === tab));
    const mounting = hud.querySelector('.pu-instruments');
    if (tab === 'power') {
      const metrics = [['kw','Power','kW'],['torque','Engine torque','N·m'],['boost','Boost','kPa'],['coolant','Coolant','°C'],['oil','Oil','°C'],['gear','Gear',''],['speed','Speed','km/h'],['ffb','Steering torque','N·m']];
      mounting.innerHTML = '<div class="pu-tach"><span>Engine speed</span><div><b data-reading="rpm">0</b> rpm</div><meter id="pu-rpm" min="0" max="10000" value="0" aria-label="Engine RPM"></meter></div>'+
        '<div class="pu-metrics">'+metrics.map(([key,label,unit]) => '<div><span>'+label+'</span><strong data-reading="'+key+'">–</strong> <small>'+unit+'</small></div>').join('')+'</div>';
    } else if (tab === 'damage') {
      mounting.innerHTML = '<div class="pu-damage">'+Object.entries(damageNames).map(([key,label]) =>
        '<div><label for="pu-dmg-'+key+'">'+label+'</label><output data-reading="'+key+'">0%</output><progress aria-label="'+label+' damage" id="pu-dmg-'+key+'" max="100" value="0"></progress></div>').join('')+'</div>';
    } else {
      mounting.innerHTML = '<div class="pu-plots">'+wheelNames.map((name,i) =>
        '<div><span>'+name+'</span><svg viewBox="-1.15 -1.15 2.3 2.3" role="img" aria-label="'+wheelLabels[i]+' friction circle"><circle class="pu-limit" r="1"/><path class="pu-axis" d="M-1 0H1M0-1V1"/><line class="pu-vector" x1="0" y1="0" x2="0" y2="0"/><circle class="pu-force" r=".1" cx="0" cy="0"/></svg></div>').join('')+
        '</div><div class="pu-axis-key">Horizontal · lateral force &nbsp; Vertical · drive / brake</div>'+
        '<table class="pu-wheel-table"><thead><tr><th scope="col">Corner</th>'+wheelNames.map(n=>'<th scope="col">'+n+'</th>').join('')+'</tr></thead><tbody>'+
        [['slip','Slip ratio'],['angle','Slip angle'],['temp','Tread °C'],['core','Carcass °C'],
          ['brakeTemp','Brake °C'],['brakeFade','Brake output'],['wear','Wear'],['comp','Compression'],['load','Load N'],['abs','ABS']].map(([k,title]) =>
          '<tr><th scope="row">'+title+'</th>'+wheelNames.map((_,i)=>'<td data-reading="'+k+i+'">–</td>').join('')+'</tr>').join('')+'</tbody></table>';
    }
    lastPaint = -Infinity;
  }
  function reading(key, value) {
    const el = hud.querySelector('[data-reading="'+key+'"]');
    const text = String(value);
    if (el && el.textContent !== text) el.textContent = text;
  }
  function display(s) {
    if (tab === 'power') {
      const p = s.power, rpm = Math.round(p.rpm);
      reading('rpm', rpm); reading('kw', short(p.powerKW,1)); reading('torque', Math.round(p.torqueNm));
      reading('boost', Math.round(p.boostKPa)); reading('gear', gear(p.gear));
      reading('coolant', short(p.coolantC,1)); reading('oil', short(p.oilC,1));
      reading('speed', Math.round(Math.abs(3.6*s.speed))); reading('ffb', signed(short(s.ffbNm,2)));
      const meter = byId('pu-rpm');
      meter.max = s.preset?.engine?.redlineRPM || Math.max(10000,rpm);
      meter.value = rpm;
    } else if (tab === 'damage') {
      for (const key of Object.keys(damageNames)) {
        const value = short(s.damage[key]*100,1);
        reading(key,value+'%'); byId('pu-dmg-'+key).value = value;
      }
    } else {
      const plots = hud.querySelectorAll('.pu-plots svg');
      s.wheels.forEach((w,i) => {
        // Each vector uses this wheel's actual combined friction budget.
        const x = w.limit > 0 ? w.fy/w.limit : 0, y = w.limit > 0 ? -w.fx/w.limit : 0;
        const svg = plots[i], vector = svg.querySelector('line'), point = svg.querySelector('.pu-force');
        vector.setAttribute('x2',short(x,3)); vector.setAttribute('y2',short(y,3));
        point.setAttribute('cx',short(x,3)); point.setAttribute('cy',short(y,3));
        const used = Math.round(100*Math.hypot(x,y));
        svg.classList.toggle('pu-saturated',used >= 92);
        svg.setAttribute('aria-label', wheelLabels[i]+' grip usage '+used+' percent');
        reading('slip'+i,signed(short(100*w.slipRatio,1))+'%'); reading('angle'+i,signed(short(w.slipAngle*180/Math.PI,1))+'°');
        reading('temp'+i,short(w.temp,1)); reading('core'+i,short(w.carcassTemp,1));
        reading('brakeTemp'+i,short(w.brakeTemp,0));reading('brakeFade'+i,short(100*w.brakeFade,0)+'%');
        reading('wear'+i,short(w.wear*100,1)+'%'); reading('comp'+i,pct(w.compression)+'%');
        reading('load'+i,Math.round(w.load)); reading('abs'+i,w.absActive?'Pulse':'–');
      });
    }
  }
  function toggleHud() {
    visible = !visible; remember();
    if (driving) { ensureHud(); hud.hidden = !visible; lastPaint = -Infinity; }
    const toggle = byId('pu-hud-input'); if (toggle) toggle.checked = visible;
    const external = byId('diagnosticsBtn'); if (external) external.setAttribute('aria-pressed',String(visible));
    return visible;
  }
  function onDrive() {
    driving = true; lastPaint = -Infinity;
    byId('diagnosticsBtn')?.setAttribute('aria-pressed',String(visible));
    if (visible) { ensureHud(); hud.hidden = false; }
  }
  function onMenu() {
    driving = false;
    if (hud) hud.hidden = true;
    if (stream || inFlight) setStream(false);
  }
  function update(s, now) {
    if (!driving || !s?.power || !s.wheels) return;
    if (stream) exportSample(s, now);
    if (!visible || now - lastPaint < 100) return;
    lastPaint = now; display(s);
  }
  // Sliders and numeric inputs share the normalized, versioned setup. A paused
  // drive receives each edit on its existing chassis without rebuilding it.
  function openTune(model, s, back) {
    const preset = VehicleTuning.presets[model];
    const schema = VehicleTuning.schema(model);
    const savedTune=s?.tune||VehicleTuning.load(model);
    let tune = VehicleTuning.normalize(model,{...savedTune,compound:s?.options?.tireCompound||savedTune.compound});
    let group = schema[0], undo = null;
    const sections = schema.map(group => '<option value="'+group.id+'">'+group.label+'</option>').join('');
    const body = '<section class="pu-setup"><div class="pu-car"><b>'+preset.name+'</b><span>'+preset.layout+' · '+(preset.aspiration==='NA'?'Naturally aspirated':preset.aspiration)+' · '+preset.mass+' kg</span></div>'+
      '<label class="pu-group" for="pu-group">Setup section<select id="pu-group">'+sections+
      '<optgroup label="Preferences"><option value="driver">Driver &amp; telemetry</option></optgroup></select></label>'+
      '<div id="pu-controls"></div><div class="pu-file-actions">'+
      '<button type="button" id="pu-export">Export tune</button><button type="button" id="pu-import">Import tune</button>'+
      '<button type="button" id="pu-restore">Reset tune</button><input type="file" hidden id="pu-file" accept=".json,application/json">'+
      '</div><div role="status" id="pu-note"></div></section>';
    showPanel('tuning','Vehicle tuning',body,[['Done',back]]);
    const controls = byId('pu-controls'), note = byId('pu-note');
    function apply(next) {
      tune = VehicleTuning.save(model, next);
      if (s) { s.tune = tune; s.options.tireCompound=tune.compound; }
    }
    function editOptions() {
      preference.steering = byId('pu-steering').value;
      preference.abs = byId('pu-abs').checked;
      preference.wear = byId('pu-wear').checked;
      if (s) Object.assign(s.options, preference);
      remember();
    }
    function driverPage() {
      const check = (id, label, checked) => '<label class="pu-check"><input type="checkbox" id="'+id+'"'+(checked?' checked':'')+'>'+label+'</label>';
      controls.innerHTML = '<label class="pu-group" for="pu-steering">Steering mode<select id="pu-steering">'+
        '<option value="normal">Normal</option><option value="simulation">Simulation</option></select></label>'+
        '<div class="pu-checks">'+check('pu-abs','Anti-lock brakes',preference.abs)+check('pu-wear','Tire wear',preference.wear)+
        check('pu-hud-input','Show telemetry HUD',visible)+check('pu-stream-input','Export UDP telemetry',stream)+'</div>'+
        '<div class="pu-bridge"><b>UDP bridge</b><span role="status" id="pu-stream-note"></span>'+
        '<p>Extract the game source and run this command with Node.js. Listen for JSON packets on UDP port 20777 on this computer.</p>'+
        '<code>node scripts/telemetry-bridge.mjs</code></div>';
      byId('pu-steering').value = preference.steering;
      for (const id of ['pu-steering','pu-abs','pu-wear']) byId(id).onchange = editOptions;
      byId('pu-hud-input').onchange = toggleHud;
      byId('pu-stream-input').onchange = e => setStream(e.target.checked);
      setStreamStatus(streamText);
    }
    function render() {
      const id = byId('pu-group').value;
      group = schema.find(g=>g.id === id);
      if (!group) { driverPage(); return; }
      const supraGears=model==='supra'&&group.id==='gearing';
      const presets=supraGears?'<div class="pu-file-actions"><button type="button" id="pu-v160">Toyota V160 ratios</button><button type="button" id="pu-arcade">Arcade ratios</button></div>':'';
      const compounds=group.id==='tires'?Progression.compoundChoices(model).filter(choice=>choice.unlocked):[];
      const compoundSelector=group.id==='tires'?'<label class="pu-group" for="pu-compound">Tire compound<select id="pu-compound">'+
        compounds.map(compound=>'<option value="'+compound.id+'">'+compound.label+'</option>').join('')+
        '</select></label>':'';
      controls.innerHTML = presets+compoundSelector+group.fields.map(f => {
        const key = 'pu-'+f.key;
        const attr = ' min="'+f.min+'" max="'+f.max+'" step="'+f.step+'"';
        return '<div class="pu-field"><label for="'+key+'">'+f.label+'</label><div class="pu-field-value">'+
          '<input id="'+key+'-value" type="number" aria-label="'+f.label+' value"'+attr+'><span>'+f.unit+'</span></div>'+
          '<input id="'+key+'" type="range"'+attr+'></div>';
      }).join('');
      function sync() {
        for (const f of group.fields) {
          const v = tune[group.id][f.key];
          byId('pu-'+f.key).value = v;
          byId('pu-'+f.key+'-value').value = v;
          byId('pu-'+f.key).setAttribute('aria-valuetext',v+' '+f.unit);
        }
      }
      for (const f of group.fields) {
        const key='pu-'+f.key;
        function change(e) {
          const v = e.currentTarget.valueAsNumber;
          if (!Number.isFinite(v)) { sync(); return; }
          apply({...tune,[group.id]:{...tune[group.id],[f.key]:v}}); sync();
          note.textContent = 'Setup saved for '+preset.name+'.';
        }
        byId(key).oninput = change; byId(key+'-value').onchange = change;
      }
      const compoundInput=byId('pu-compound');
      if(compoundInput){
        compoundInput.value=tune.compound;
        compoundInput.onchange=()=>{
          const outcome=Progression.selectCompound(model,compoundInput.value);
          if(!outcome.ok){compoundInput.value=tune.compound;note.textContent=outcome.message;return}
          apply({...tune,compound:compoundInput.value});
          note.textContent=outcome.message+' · saved for '+preset.name+'.';
        };
      }
      if(supraGears){
        // UK A80 manual. Preserve the existing assists, shift mode and
        // all eight other tuning sections. No change until the user opts in.
        const install=(gearing,name)=>{
          apply({...tune,gearing});sync();note.textContent=name+' ratios saved for this Supra.';
        };
        byId('pu-v160').onclick=()=>install({finalDrive:3.266,gear1:3.827,gear2:2.360,gear3:1.685,gear4:1.312,gear5:1,gear6:.793},'Toyota V160');
        byId('pu-arcade').onclick=()=>install(VehicleTuning.defaults(model).gearing,'Arcade');
      }
      sync();
    }
    byId('pu-group').onchange = () => { note.textContent = ''; render(); };
    byId('pu-export').onclick = () => {
      const url = URL.createObjectURL(new Blob([VehicleTuning.exportJSON(model,tune)],{type:'application/json'}));
      const link = document.createElement('a');
      link.href=url; link.download='sundown-'+model+'-tune.json'; link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    byId('pu-import').onclick = () => byId('pu-file').click();
    byId('pu-file').onchange = async e => {
      const file=e.target.files[0];
      if (!file) return;
      try {
        if (file.size > 65536) throw new Error('Choose a tune file smaller than 64 KB.');
        const value=VehicleTuning.importJSON(model,await file.text());
        // The reader may finish after the driver has left this dialog.
        if (!controls.isConnected) return;
        apply(value); render(); note.textContent='Imported setup for '+preset.name+'.';
      } catch (err) { note.textContent = 'Import failed. '+err.message; }
      e.target.value='';
    };
    byId('pu-restore').onclick = ev => {
      if (undo) {
        apply(undo); undo = null; ev.currentTarget.textContent = 'Reset tune';
        note.textContent = 'Previous setup restored.';
      } else {
        undo = VehicleTuning.normalize(model,tune); apply(VehicleTuning.defaults(model));
        ev.currentTarget.textContent = 'Undo reset'; note.textContent = 'Factory settings restored.';
      }
      render();
    };
    render();
  }
  return Object.freeze({openTune,toggleHud,update,onDrive,onMenu,options,snapshot:packet});
})();
