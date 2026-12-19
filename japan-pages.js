// Geometry pages can be created in a background worker or, for file:// play,
// in bounded batches by the main thread. Float32 vertex buffers transfer by
// ownership so the renderer never has to copy the worker's object graph.
const JapanPages=(()=>{
  function compile(items,lod){
    const opaque=new MeshBuilder(),glass=new MeshBuilder();
    for(const item of items){
      if(item.w){
        if(item.y>.08)opaque.box(item.x,item.y-1.53,item.z,item.w,3.06,item.d,'#756f67',10);
        JapanBuildings.build(opaque,glass,item,lod);
      }else JapanScenery.build(opaque,item,lod);
    }
    const pack=b=>Array.from(b.batches.values(),p=>({...p,data:Float32Array.from(p.data)}));
    return {opaque:pack(opaque),glass:pack(glass)};
  }
  return {compile};
})();
