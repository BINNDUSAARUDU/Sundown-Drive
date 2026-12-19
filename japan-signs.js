// The six original panels share a single mipmapped atlas. The sign material
// reuses the RGB vertex channels for local UVs on these emissive faces.
const JapanSigns=(()=>{
  const width=512,height=192,rows=6;
  function pixels(){
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height*rows;
    const ctx=canvas.getContext('2d');
    const text=(value,x,y,size,color)=>{
      ctx.fillStyle=color;ctx.font='800 '+size+'px Arial, sans-serif';ctx.fillText(value,x,y);
    };
    const rect=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)};
    for(let i=0;i<rows;i++){
      ctx.save();ctx.translate(0,i*height);
      const bg=['#18445c','#a91a31','#ede4ca','#31274c','#186655','#17624e'][i];
      rect(0,0,width,height,bg);
      if(i<4){
        const fg=i===2?'#1d2b3c':'#fff3d7';
        ctx.beginPath();ctx.arc(418,68,59,0,Math.PI*2);ctx.fillStyle=['#f28b6e','#ff945e','#cc3d32','#e880aa'][i];ctx.fill();
        for(let j=0;j<3;j++){
          ctx.beginPath();ctx.moveTo(250,192);
          for(let x=250;x<=520;x+=6)ctx.lineTo(x,154+21*j-82*Math.exp(-((x-408)**2)/2380)+7*Math.cos(x*.05+j));
          ctx.lineTo(520,192);ctx.closePath();ctx.fillStyle=['#d5e7db','#52768b','#152d40'][j];ctx.fill();
        }
        text(['TOKYO','HIKARI','SORA','NIGHT'][i],24,112,76,fg);
        text(['SHIBUYA   /   35° N','CITY  RECORDS','KISSA  COFFEE','MUSIC  HALL'][i],29,151,22,fg);
        rect(29,32,46,4,fg);
      }else{
        const fg='#f2f2dd';ctx.strokeStyle=fg;ctx.lineWidth=5;ctx.strokeRect(8,8,496,176);
        text(i===4?'C1':'E1',28,76,44,fg);text(i===4?'Tokyo':'Daikoku',126,78,60,fg);
        text(i===4?'LOOP LINE':'PARKING AREA',130,135,26,fg);
        ctx.beginPath();ctx.moveTo(431,147);ctx.lineTo(431,47);ctx.moveTo(405,77);ctx.lineTo(431,46);ctx.lineTo(457,77);ctx.lineWidth=9;ctx.stroke();
      }
      ctx.restore();
    }
    return ctx.getImageData(0,0,width,height*rows);
  }
  function panel(b,center,normal,span,row){
    const [x,y,z]=center,[nx,nz]=normal,h=span*height/width;
    function corner(u,v){return [x+nz*span*(u-.5),y+h*(.5-v),z-nx*span*(u-.5)]}
    const group=b.tiled?Math.floor(x/70)+','+Math.floor(z/70):'0';
    let part=b.batches.get(group);
    if(!part){part={data:[],min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};b.batches.set(group,part)}
    for(const [u,v] of [[0,1],[1,1],[1,0],[0,1],[1,0],[0,0]]){
      const point=corner(u,v);
      part.data.push(...point,nx,0,nz,u,(row+.02+v*.96)/rows,0,16);
      for(let i=0;i<3;i++){part.min[i]=Math.min(part.min[i],point[i]);part.max[i]=Math.max(part.max[i],point[i])}
    }
  }
  return {pixels,panel};
})();
