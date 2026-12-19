// Descriptor pages are virtual: only nearby geometry has resident vertex data.
// The current LOD stays visible until its replacement is complete. A velocity
// look-ahead requests the next cells before they enter the high-detail ring.
class JapanStream {
  constructor(renderer,scene) {
    this.renderer=renderer;
    this.scene=scene;
    this.pages=new Map();
    this.active=new Set();
    this.queue=[];
    this.ready=[];
    this.pending=0;
    this.cpu=!renderer.gl;
    this.gi=JapanGI.create(scene);
    this.skidSegments=[];this.lastTracks=[];this.tracks=[];
    this.lastX=Infinity;this.lastZ=Infinity;
    this.nextUpdate=0;
    const cells=new Map();
    for(const asset of scene.japanAssets){
      const x=Math.floor(asset.x/64),z=Math.floor(asset.z/64),key=x+','+z;
      let page=cells.get(key);
      if(!page||page.items.length>=6){
        page={x:x*64+32,z:z*64+32,items:[],id:this.pages.size,lod:3,requested:3};
        cells.set(key,page);this.pages.set(page.id,page);
      }
      page.items.push(asset);
    }
    if(typeof Worker!=='undefined' && location.protocol!=='file:'){
      try{
        this.worker=new Worker('japan-worker.js');
        this.worker.onmessage=({data})=>{this.pending--;this.ready.push(data)};
        this.worker.onerror=event=>{
          event.preventDefault();this.worker?.terminate();this.worker=null;this.pending=0;
          for(const p of this.pages.values())p.busy=false;
          this.nextUpdate=0;
        };
      }catch{this.worker=null}
    }
  }
  dropPrevious(page){
    if(!page.old)return;
    this.renderer.releaseMesh(page.old.opaque);
    this.renderer.releaseMesh(page.old.glass);page.old=null;
  }
  release(page) {
    this.dropPrevious(page);
    if(!page.opaque)return;
    this.renderer.releaseMesh(page.opaque);this.renderer.releaseMesh(page.glass);
    page.opaque=null;page.glass=null;page.lod=3;this.active.delete(page);
  }
  dispose(){
    this.worker?.terminate();
    this.renderer.releaseMesh(this.tracks);
    for(const p of this.active)this.release(p);
    this.renderer.japanClimate=null;this.renderer.japanStream=null;this.renderer.lastGI=null;
  }
  commit({id,lod,mesh}) {
    const page=this.pages.get(id);
    page.busy=false;
    if(page.requested===3)return;
    const upload=groups=>this.renderer.upload({batches:new Map(groups.map((part,i)=>[i,part]))});
    const opaque=upload(mesh.opaque),glass=upload(mesh.glass);
    this.dropPrevious(page);
    if(page.opaque&&!this.cpu){
      page.old={opaque:page.opaque,glass:page.glass,at:this.clock};
    }else this.release(page);
    Object.assign(page,{opaque,glass,lod});this.active.add(page);
  }
  request(car,time,initial){
    const r=this.renderer;
    const tight=this.cpu&&r.resolution<.38;
    const radius=this.cpu?(tight?205:260):Math.min(r.profile.far,730);
    const near=this.cpu?(tight?36:52):r.quality==='ultra'?123:86,mid=this.cpu?(tight?83:103):232;
    // Coarse culling once per movement interval limits all secondary passes.
    const reach=radius+80;
    this.ground=r.world.filter(p=>p.min[0]<car.x+reach&&p.max[0]>car.x-reach&&p.min[2]<car.z+reach&&p.max[2]>car.z-reach);
    const queued=[];
    for(const p of this.pages.values()){
      const dx=p.x-car.x,dz=p.z-car.z,d=Math.hypot(dx,dz);
      const forward=Math.hypot(dx-car.vx*.95,dz-car.vz*.95);
      const range=Math.min(d,forward+12);
      p.distance=d;
      p.requested=range<near+(p.lod===0?18:0)?0:range<mid+(p.lod===1?26:0)?1:
        range<radius+(p.lod===2?44:0)?2:3;
      if(p.requested===3){this.release(p);continue}
      if(p.lod===p.requested||p.busy)continue;
      p.priority=range+(p.lod<3?35:0);
      queued.push(p);
    }
    this.queue=queued.sort((a,b)=>a.priority-b.priority);
    this.lastX=car.x;this.lastZ=car.z;this.nextUpdate=time+.32;
    if(initial) {
      // Seed the starting blocks before the first camera frame.
      while(this.queue.length&&this.queue[0].priority<105){
        const p=this.queue.shift();
        this.commit({id:p.id,lod:p.requested,mesh:JapanPages.compile(p.items,p.requested)});
      }
    }
  }
  // Retain a bounded strip history. A trail follows the actual contact patch
  // and ends when load disappears, the wheel grips, or the vehicle recovers.
  updateTracks(car,weather,initial) {
    if(!car.wheels)return;
    const r=this.renderer;
    let changed=false;
    if(initial){
      this.lastTracks=[];this.skidSegments=[];changed=true;
    }
    car.wheels.forEach((w,i)=>{
      const active=w.load>280&&Math.abs(car.speed)>3&&
        (Math.abs(w.slipRatio)>.19||Math.abs(w.slipAngle)>.15);
      if(!active){this.lastTracks[i]=null;return}
      const x=(w.samples[0].x+w.samples[7].x)*.5,z=(w.samples[0].z+w.samples[7].z)*.5;
      const prev=this.lastTracks[i],distance=prev?Math.hypot(x-prev.x,z-prev.z):0;
      if(prev&&distance<.45)return;
      const edge=q=>[x+w.rightX*q,this.scene.terrainHeight(x+w.rightX*q,z+w.rightZ*q)+.06,z+w.rightZ*q];
      const next={x,z,l:edge(-.105),r:edge(.105)};
      if(prev&&distance<6){
        const color=weather==='winter'?'#758491':weather==='rain'?'#34393b':'#272728';
        this.skidSegments.push({prev,next,color});changed=true;
      }
      this.lastTracks[i]=next;
    });
    if(!changed)return;
    if(this.skidSegments.length>384)this.skidSegments.splice(0,this.skidSegments.length-384);
    const b=new MeshBuilder();
    for(const {prev,next,color} of this.skidSegments)b.quad(prev.l,prev.r,next.r,next.l,color,5);
    r.releaseMesh(this.tracks);this.tracks=r.upload(b);
  }
  update(car,climate,cycle,initial=false) {
    const renderer=this.renderer;
    if(initial){
      for(const p of this.active)if(p.old){
        this.dropPrevious(p);
        for(const mesh of [p.opaque,p.glass])for(const part of mesh)part.fade=0;
      }
    }
    this.clock=climate.time;
    renderer.japanClimate=climate;
    renderer.weather=climate.weather;
    const moved=Math.hypot(car.x-this.lastX,car.z-this.lastZ);
    if(initial||moved>13||climate.time>=this.nextUpdate)this.request(car,climate.time,initial);
    const deadline=performance.now()+1.7;
    while(this.ready.length&&performance.now()<deadline)this.commit(this.ready.shift());
    while(this.queue.length&&this.pending+this.ready.length<10&&performance.now()<deadline){
      const p=this.queue.shift(),lod=p.requested;
      p.busy=true;
      if(this.worker){
        this.pending++;this.worker.postMessage({id:p.id,items:p.items,lod});
      }else this.commit({id:p.id,lod,mesh:JapanPages.compile(p.items,lod)});
    }
    this.updateTracks(car,climate.weather,initial);
    this.opaque=[...this.tracks];this.glass=[];
    for(const page of this.active){
      // Keep both levels for a quarter second and crossfade with
      // complementary masks. Only one level owns each opaque sample.
      if(page.old){
        const blend=Math.min(1,Math.max(.001,(this.clock-page.old.at)/.27));
        for(const mesh of [page.opaque,page.glass])for(const p of mesh)p.fade=blend===1?0:blend;
        if(blend===1)this.dropPrevious(page);
        else{
          for(const mesh of [page.old.opaque,page.old.glass])for(const p of mesh)p.fade=blend-1;
          this.opaque.push(...page.old.opaque);this.glass.push(...page.old.glass);
        }
      }
      this.opaque.push(...page.opaque);
      this.glass.push(...page.glass);
    }
    const depth=g=>(g.min[0]+g.max[0]-2*car.x)**2+(g.min[2]+g.max[2]-2*car.z)**2;
    this.glass.sort((a,b)=>depth(b)-depth(a));
    this.opaque.sort((a,b)=>depth(a)-depth(b));
    this.gi.update(car.x,car.y,car.z,cycle,climate);
  }
}
