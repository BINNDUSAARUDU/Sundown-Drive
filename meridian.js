// Place the glTF street facade (+Z) on the east side of Ocean Drive, facing west.
const meridianLot={x:23.8,y:.18,z:30.3};
function meridianBytes(base64){
  return Uint8Array.from(atob(base64),c=>c.charCodeAt(0)).buffer;
}
function buildMeridianProxy(software){
  const opaque=new MeshBuilder(),glass=new MeshBuilder();
  const model=MeridianModel.low;
  for(const part of model.parts){
    const mat=model.materials[part.mat];
    if(mat.glass&&!software)continue;
    const builder=mat.glass?glass:opaque;
    const vertices=new Int16Array(meridianBytes(part.v));
    const bytes=meridianBytes(part.i);
    const ids=part.wide?new Uint32Array(bytes):new Uint16Array(bytes);
    const positions=[],normals=[];
    for(let i=0;i<vertices.length;i+=6){
      positions.push([meridianLot.x-vertices[i+2]/1024,meridianLot.y+vertices[i+1]/1024,meridianLot.z+vertices[i]/1024]);
      normals.push([-vertices[i+5]/32767,vertices[i+4]/32767,vertices[i+3]/32767]);
    }
    const emissive=mat.emission.some(c=>c>.05);
    const tint=(emissive?mat.emission:mat.mean).map(c=>Math.round(255*Math.min(1,c)).toString(16).padStart(2,'0')).join('');
    const kind=mat.glass?13:emissive?4:software&&/brick/i.test(mat.name)?14:mat.metal>.55?3:0;
    for(let j=0;j<ids.length;j+=3){
      const a=ids[j],b=ids[j+1],c=ids[j+2];
      builder.face(positions[a],positions[b],positions[c],normals[a],normals[b],normals[c],tint,kind);
    }
  }
  return {opaque,glass};
}
