importScripts('mesh.js','japan-scenery.js','japan-buildings.js','japan-pages.js');
self.onmessage=({data:{id,items,lod}})=>{
  const mesh=JapanPages.compile(items,lod);
  const transfers=[...mesh.opaque,...mesh.glass].map(g=>g.data.buffer);
  self.postMessage({id,lod,mesh},transfers);
};
