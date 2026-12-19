// Index finite road segments once per map. Every tire ray uses the local road
// distance and actual ground height, including the raised coastal sidewalks.
const VehicleTrack=(()=>{
  let cachedMap,cache;
  function surfaceFor(map){
    if(map===cachedMap)return cache;
    const size=20,margin=map.roadWidth+5,cells=new Map();
    const key=(x,z)=>(x+128)*512+(z+128);
    for(const s of map.segments){
      const ex=s.x+s.len*s.dx,ez=s.z+s.len*s.dz;
      for(let x=Math.floor((Math.min(s.x,ex)-margin)/size);x<=Math.floor((Math.max(s.x,ex)+margin)/size);x++){
        for(let z=Math.floor((Math.min(s.z,ez)-margin)/size);z<=Math.floor((Math.max(s.z,ez)+margin)/size);z++){
          const k=key(x,z);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(s);
        }
      }
    }
    const none=[];let last=NaN,segments=none;
    cachedMap=map;
    cache=(x,z)=>{
      const k=key(Math.floor(x/size),Math.floor(z/size));
      if(k!==last){segments=cells.get(k)||none;last=k}
      let d2=1e6;
      for(const s of segments){
        const t=Math.max(0,Math.min(s.len,(x-s.x)*s.dx+(z-s.z)*s.dz));
        const dx=x-s.x-t*s.dx,dz=z-s.z-t*s.dz;d2=Math.min(d2,dx*dx+dz*dz);
      }
      const distance=Math.sqrt(d2),paved=distance<=map.roadWidth;
      let height=map.terrainHeight?map.terrainHeight(x,z):0;
      if(map.terrainHeight){
        const gradeX=(map.terrainHeight(x+.2,z)-map.terrainHeight(x-.2,z))*2.5;
        const gradeZ=(map.terrainHeight(x,z+.2)-map.terrainHeight(x,z-.2))*2.5;
        const apron=Math.abs(x-531)<73&&Math.abs(z-310)<44;
        return {distance,width:map.roadWidth,height,paved:paved||apron,gradeX,gradeZ};
      }
      if(map.id==='solana'&&!paved){
        if(x>11.6&&x<245&&z>-400&&z<400)height=.17;
        else if(x< -11.4)height=x< -26?-.045:.055;
      }
      return {distance,width:map.roadWidth,height,paved};
    };
    return cache;
  }
  return {surfaceFor};
})();
