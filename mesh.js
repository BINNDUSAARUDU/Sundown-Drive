/* Small geometry toolkit. Distances are metres and the positive Y axis is up. */
const Vec = {
  sub:(a,b)=>a.map((v,i)=>v-b[i]),
  cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
  unit(a){const n=Math.hypot(...a)||1;return a.map(v=>v/n)},
  dot:(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
};
const colorCache=new Map();
function rgb(hex) {
  if(colorCache.has(hex)) return colorCache.get(hex);
  let value=hex.replace('#','');
  if(value.length===3) value=Array.from(value,c=>c+c).join('');
  const num=parseInt(value,16), color=[(num>>16)/255,((num>>8)&255)/255,(num&255)/255];
  colorCache.set(hex,color); return color;
}
class MeshBuilder {
  constructor(tiled=false){this.tiled=tiled;this.batches=new Map()}
  face(a,b,c,na,nb,nc,color,material=0) {
    const road=this.tiled&&material===6&&Math.abs(na[1])>.8;
    const key=road?'p'+Math.floor((a[0]+b[0]+c[0])/108)+','+Math.floor((a[2]+b[2]+c[2])/108):this.tiled ? Math.floor((a[0]+b[0]+c[0])/210)+','+Math.floor((a[2]+b[2]+c[2])/210) : '0';
    let group=this.batches.get(key);
    if(!group){group={road,data:[],min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};this.batches.set(key,group)}
    const tint=rgb(color);
    for(const [p,n] of [[a,na],[b,nb],[c,nc]]){
      group.data.push(p[0],p[1],p[2],n[0],n[1],n[2],tint[0],tint[1],tint[2],material);
      for(let i=0;i<3;i++){group.min[i]=Math.min(group.min[i],p[i]);group.max[i]=Math.max(group.max[i],p[i])}
    }
  }
  tri(a,b,c,color,material=0){
    const n=Vec.unit(Vec.cross(Vec.sub(b,a),Vec.sub(c,a)));
    this.face(a,b,c,n,n,n,color,material);
  }
  quad(a,b,c,d,color,material=0){this.tri(a,b,c,color,material);this.tri(a,c,d,color,material)}
  box(x,y,z,w,h,d,color,material=0){
    const p=[];for(const j of [-1,1])for(const k of [-1,1])for(const i of [-1,1])p.push([x+i*w/2,y+j*h/2,z+k*d/2]);
    for(const ids of [[0,1,3,2],[4,6,7,5],[0,4,5,1],[2,3,7,6],[0,2,6,4],[1,5,7,3]])this.quad(...ids.map(i=>p[i]),color,material);
  }
  beam(a,b,r1,r2,color,material=0,sides=8){
    const axis=Vec.unit(Vec.sub(b,a)), t=Vec.unit(Vec.cross(axis,Math.abs(axis[1])>.9?[1,0,0]:[0,1,0])),u=Vec.cross(axis,t);
    const ring=(p,r)=>Array.from({length:sides},(_,i)=>p.map((v,k)=>v+r*(t[k]*Math.cos(i*2*Math.PI/sides)+u[k]*Math.sin(i*2*Math.PI/sides))));
    const lo=ring(a,r1),hi=ring(b,r2);
    for(let i=0;i<sides;i++){const j=(i+1)%sides;this.quad(lo[i],lo[j],hi[j],hi[i],color,material);if(r1)this.tri(a,lo[j],lo[i],color,material);if(r2)this.tri(b,hi[i],hi[j],color,material)}
  }
}
const identity=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
function multiply(a,b){
  const out=new Float32Array(16);
  for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)out[c*4+r]+=a[k*4+r]*b[c*4+k];
  return out;
}
function lookAt(eye,target,upHint=[0,1,0]){
  const z=Vec.unit(Vec.sub(eye,target)),x=Vec.unit(Vec.cross(upHint,z)),y=Vec.cross(z,x);
  return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-Vec.dot(x,eye),-Vec.dot(y,eye),-Vec.dot(z,eye),1]);
}
function perspective(fov,aspect,near,far){
  const s=1/Math.tan(fov/2);
  return new Float32Array([s/aspect,0,0,0,0,s,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);
}
function modelMatrix(x,y,z,yaw,roll=0,pitch=0){
  const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(roll),b=Math.sin(roll);
  const cp=Math.cos(pitch),sp=Math.sin(pitch);
  return new Float32Array([c*a,b,-s*a,0, -c*b*cp+s*sp,a*cp,s*b*cp+c*sp,0, c*b*sp+s*cp,-a*sp,-s*b*sp+c*cp,0, x,y,z,1]);
}
