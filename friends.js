// Every driver owns their car. The room relays snapshots and each client
// interpolates its friends between updates, independently of the frame cap.
const friendColors=['#ff986c','#75e2d5','#ffdd70','#c6a9ff'];
let room=null, friends=[], roomAttempt=0, beforeRoom=null;

async function roomRequest(action,body) {
  const response=await fetch('/api/rooms/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(9500)});
  const data=await response.json();
  if(!response.ok) throw Object.assign(new Error(data.error||'Room request failed.'),{status:response.status});
  return data;
}
function inviteCode(){
  const value=new URLSearchParams(location.search).get('room')?.trim().toUpperCase();
  return /^[A-HJ-NP-Z2-9]{6}$/.test(value||'')?value:'';
}
function openFriends() {
  if(location.protocol==='file:'){
    showPanel('friends','Drive with friends','<p>Open the online game to create or join a room.</p>',[['Play online',()=>location.assign('https://sundown-drive-marina.tastypecan128.chatgpt.site/')],['Back',backFromDialog]]);return;
  }
  const code=inviteCode();
  const body='<p>Up to four drivers can explore together. Create a room on your selected map, or enter a friend’s code.</p>'+
    '<label class="join-label" for="joinCode">Room code</label><div class="join-field"><input id="joinCode" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="6 characters"><button id="joinButton">Join room</button></div><p class="room-error" id="roomError" role="status"></p>';
  showPanel('friends','Drive with friends',body,[['Create room',()=>enterRoom('create')],['Back',backFromDialog]]);
  $('joinCode').value=code;
  $('joinButton').onclick=()=>enterRoom('join');
  $('joinCode').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();enterRoom('join')}};
  if(code)$('joinButton').focus();
}
async function enterRoom(action) {
  const field=$('joinCode'),status=$('roomError');
  if(!field||field.disabled)return;
  const code=field.value.trim().toUpperCase();
  if(action==='join'&&!/^[A-HJ-NP-Z2-9]{6}$/.test(code)){status.textContent='Enter the six-character code from your friend.';field.focus();return}
  const attempt=++roomAttempt;
  field.disabled=true;$('joinButton').disabled=true;$('panelActions').firstElementChild.disabled=true;
  status.textContent=action==='join'?'Joining room…':'Creating room…';
  try {
    const requestStart=performance.now();
    const data=await roomRequest(action,{code,map:settings.map,weather:settings.weather,model:selectedModel});
    if(attempt!==roomAttempt||panel!=='friends'){releaseSeat(data);return}
    beforeRoom={map:settings.map,weather:settings.weather};
    settings={...settings,map:data.map,weather:data.weather};syncSetupMenu();
    const received=performance.now();
    const solarStart=received-(data.serverTime-data.created)-(received-requestStart)/2;
    room={...data,solarStart,seq:0,count:1,timer:0,peers:new Map(),online:true};
    selectMode('friends');start();
  } catch(error) {
    if(attempt!==roomAttempt||panel!=='friends')return;
    status.textContent=error.status?error.message:'Could not reach the room. Check your connection and try again.';
    field.disabled=false;$('joinButton').disabled=false;$('panelActions').firstElementChild.disabled=false;
  }
}
function releaseSeat(session){
  const body=JSON.stringify({code:session.code,token:session.token});
  fetch('/api/rooms/leave',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body}).catch(()=>{});
}
function leaveFriends(){
  ++roomAttempt;
  if(!room)return;
  const last=room;room=null;clearTimeout(last.timer);friends=[];releaseSeat(last);
  if(beforeRoom){settings={...settings,...beforeRoom};beforeRoom=null;syncSetupMenu()}
  $('roomHud').hidden=true;
}
function updateRoomBadge(){
  if(!room)return;
  $('roomHud').hidden=false;
  $('roomCode').textContent=room.code;
  $('roomCount').textContent=room.online?room.count+' / 4':'Reconnecting…';
}
async function syncFriends(session){
  if(!session||room!==session)return;
  const began=performance.now(),paused=state!=='drive',n=Nitro.tank(car);
  const submitted=n.units;
  try{
    const data=await roomRequest('sync',{code:session.code,token:session.token,seq:++session.seq,
      pose:{nitro:{active:n.active&&!paused,locked:n.locked,units:submitted},x:car.x,z:car.z,yaw:car.yaw,vx:car.vx,vz:car.vz,speed:car.speed,steer:car.steer,
        paint:car.paint,indicator:car.indicator||0,reverse:car.power.gear<0,lights:effects.lights?.head||0,
        wheelAngle:car.wheelAngle,roll:car.roll,pitch:car.pitch,heave:car.heave,braking:car.braking,paused,
        throttle:!paused&&!!car.pedalGas,handbrake:!paused&&!!car.handbrake}});
    if(room!==session)return;
    const now=performance.now(),current=new Set();
    if(Number.isFinite(data.serverTime)&&now-began<1200){
      const anchor=(began+now)/2-(data.serverTime-session.created);
      session.solarStart+=(anchor-session.solarStart)*.08;
    }
    for(const player of data.players){
      if(player.seat===session.seat){
        const saved=player.pose?.nitro;
        if(saved&&saved.units<submitted-560)n.units=Math.max(0,n.units-(submitted-saved.units));
        if(saved?.locked&&(input.nitro||Mobile.held('nitro')))n.locked=true;
        continue;
      }
      if(!player.pose||!Object.hasOwn(garageCars,player.model))continue;
      current.add(player.seat);
      let peer=session.peers.get(player.seat);
      if(!peer||peer.model!==player.model||player.revision<peer.rev){peer={model:player.model,spin:0,rev:0,target:null,from:null};session.peers.set(player.seat,peer)}
      if(peer.rev===player.revision)continue;
      const snap=player.pose;
      const jump=!peer.target||Math.hypot(peer.target.x-snap.x,peer.target.z-snap.z)>24;
      peer.from=jump?snap:sampleFriend(peer,now);
      const arrival=Math.max(100,Math.min(450,now-(peer.time||now-200)));
      peer.span=jump?arrival:.67*peer.span+.33*arrival;peer.time=now;peer.target=snap;peer.rev=player.revision;
    }
    for(const seat of session.peers.keys())if(!current.has(seat))session.peers.delete(seat);
    session.count=data.players.length;session.online=true;
  }catch(e){
    if(room!==session)return;
    if(e.status===410||e.status===403){toMenu();$('failure').textContent='Room session ended. Use Friends to join again.';return}
    session.online=false;
  }
  updateRoomBadge();
  const delay=session.online?(paused?1800:220):1300;
  session.timer=setTimeout(()=>syncFriends(session),Math.max(45,delay-(performance.now()-began)));
}
function sampleFriend(peer,now){
  const dest=peer.target,src=peer.from,u=Math.min(1,Math.max(0,(now-peer.time)/peer.span)),v={...dest};
  for(const key of ['x','z','roll','pitch','steer','wheelAngle','vx','vz','speed'])v[key]=src[key]+u*(dest[key]-src[key]);
  // Bounded cubic Hermite interpolation uses both velocity snapshots.
  // Limit the tangents near a stop or a recovered car to prevent overshoot.
  for(const axis of ['x','z']){
    const diff=dest[axis]-src[axis],span=peer.span*.001;
    const tangent=p=>p.paused||!diff?0:diff*Math.max(0,Math.min(2,(p['v'+axis]||0)*span/diff));
    v[axis]=src[axis]+u*u*(3-2*u)*diff+u*(1-u)*((1-u)*tangent(src)-u*tangent(dest));
  }
  v.heave=(src.heave||0)+u*((dest.heave||0)-(src.heave||0));
  const delta=dest.yaw-src.yaw;v.yaw=src.yaw+u*Math.atan2(Math.sin(delta),Math.cos(delta));
  if(!dest.paused&&u===1){const extra=Math.min(.18,Math.max(0,(now-peer.time-peer.span)/1000));v.x+=dest.vx*extra;v.z+=dest.vz*extra}
  return v;
}
function friendPoses(now,dt){
  if(!room)return [];
  const poses=[];
  for(const [id,peer] of room.peers){
    if(!peer.target)continue;
    const v=sampleFriend(peer,now);
    if(!v.paused&&now-peer.time<1300)peer.spin-=v.speed/(peer.model==='supra'?.3265:.348)*Math.min(dt,.15);
    if(v.nitro){
      const age=Math.max(0,now-peer.time);
      const units=Math.max(0,Math.min(12600,v.nitro.units+age*(v.nitro.active?-1.8:2.52)));
      v.nitro={units,active:v.nitro.active&&units>0&&age<1300};
    }
    poses.push({...v,id,tick:Math.floor(now*.36),model:peer.model,wheelSpin:peer.spin,rearSpin:peer.spin});
  }
  return poses;
}
function shareRoom(){
  if(!room)return;
  const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('room',room.code);
  const msg=()=>notify('Room '+room.code+' · share this code with friends',4500);
  if(navigator.clipboard?.writeText)navigator.clipboard.writeText(url.href).then(()=>notify('Invite link copied',2200),msg);
  else msg();
}
window.addEventListener('pagehide',()=>{if(room)leaveFriends()});
