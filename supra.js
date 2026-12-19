// Toyota Supra MK4. Source geometry by DRIVER-FIRE, supplied with the game.
// Scripts load on demand even on file: URLs, without fetch, an OBJ parser
// or a server. Each renderer owns one shared set of static GPU buffers.
const SupraAsset=(()=>{
  const payload=new Map(),pending=new Map(),resources=new WeakMap();
  function receive(key,data){payload.set(key,data)}
  async function load(key){
    if(payload.has(key))return payload.get(key);
    if(!pending.has(key))pending.set(key,new Promise((resolve,reject)=>{
      const el=document.createElement('script');
      el.src='supra-'+key+'.js';
      const done=()=>{
        el.remove();pending.delete(key);
        if(payload.has(key))resolve(payload.get(key));
        else reject(Object.assign(new Error('Missing Supra '+key),{supra:true}));
      };
      el.onload=el.onerror=done;document.head.append(el);
    }));
    return pending.get(key);
  }
  async function unpack(key){
    const [table,text]=await load(key),full=key==='detail';
    const binary=atob(text);
    let bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    if(full){
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
      bytes=new Uint8Array(await new Response(stream).arrayBuffer());
    }
    // The stream is little endian. UVs, positions and normal components
    // are independently delta coded, with unsigned wrap at 16 bits.
    const view=new DataView(bytes.buffer),parts={};
    let offset=0;
    for(const [name,count,n,slots] of table){
      const stride=full?14:10,fields=full?7:5;
      const data=new Float32Array(count*stride),indices=new Uint16Array(n);
      for(let field=0;field<fields;field++){
        let value=0;
        const scale=field<3?12500:field<5?4095:8192;
        for(let i=field<5?field:field+5;i<data.length;i+=stride){
          value=((value+view.getInt16(offset,true))<<16)>>16;offset+=2;
          data[i]=value/scale;
        }
      }
      for(let i=0;i<data.length;i+=stride){
        let a=data[i+3],b=data[i+4],c=1-Math.abs(a)-Math.abs(b);
        if(c<0){const old=a;a=(1-Math.abs(b))*(a<0?-1:1);b=(1-Math.abs(old))*(b<0?-1:1)}
        const inv=1/Math.sqrt(a*a+b*b+c*c);
        data[i+3]=a*inv;data[i+4]=b*inv;data[i+5]=c*inv;
        const slot=slots[bytes[offset++]];
        data[i+6]=slot[0]/255;data[i+7]=slot[1]/255;data[i+8]=slot[2]/255;
        data[i+9]=slot[3]===18?20:slot[3];
        if(full){data[i+12]=slot[4];data[i+13]=slot[5]}
      }
      let last=0;
      for(let i=0;i<n;i++){
        last=(last+view.getUint16(offset,true))&65535;offset+=2;
        if(last>=count)throw new Error('Invalid Supra index');
        indices[i]=last;
      }
      parts[name]={data,indices,stride};
    }
    if(offset!==bytes.length)throw new Error('Invalid Supra data size');
    return parts;
  }
  function upload(renderer,parts){
    const gl=renderer.gl,out={};
    for(const [key,{data,indices,stride}] of Object.entries(parts)){
      if(!gl){
        // Expand once for the existing CPU rasterizer. No frame allocations.
        const vertices=new Float32Array(indices.length*10);
        for(let i=0;i<indices.length;i++)
          for(let j=0;j<10;j++)vertices[10*i+j]=data[indices[i]*stride+j];
        out[key]=[{data:vertices}];continue;
      }
      const vao=gl.createVertexArray(),buffer=gl.createBuffer(),index=gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
      for(const [loc,size,first] of [[0,3,0],[1,3,3],[2,4,6],[6,4,10]]){
        if(first>=stride)continue;
        gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,4*stride,4*first);
      }
      out[key]=[{vao,buffer,index,count:indices.length}];
    }
    if(gl)gl.bindVertexArray(null);
    return out;
  }

  // Keep every supplied PNG at native dimensions. No resampling to squares.
  async function materialAtlas(gl){
    const files=await load('maps');
    const maps=await Promise.all(files.map(async (src,i)=>{
      const img=new Image();img.src='data:image/png;base64,'+src;await img.decode();
      return {img,slot:i+1};
    }));
    const width=2048,rects=new Float32Array(32*4);
    let x=0,y=0,row=0;
    for(const entry of maps.sort((a,b)=>b.img.height-a.img.height)){
      const {width:w,height:h}=entry.img;
      if(x+8+w>width){x=0;y+=row;row=0}
      entry.x=x+4;entry.y=y+4;row=Math.max(row,h+8);x+=w+8;
    }
    const height=y+row;
    if(height>gl.getParameter(gl.MAX_TEXTURE_SIZE))throw new Error('Texture atlas exceeds GPU limits');
    const texture=gl.createTexture();
    gl.activeTexture(gl.TEXTURE8);gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    for(const {x,y,img,slot} of maps){
      gl.texSubImage2D(gl.TEXTURE_2D,0,x,y,gl.RGBA,gl.UNSIGNED_BYTE,img);
      rects.set([(x+.5)/width,(y+.5)/height,(img.width-1)/width,(img.height-1)/height],slot*4);
    }
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
    return {texture,rects};
  }
  // A modelled instrument cluster mounted just ahead of the three authored
  // binnacles. The needles use telemetry and live behind the steering rim.
  function cluster(renderer){
    const dial=new MeshBuilder(),hand=new MeshBuilder(),trim=new MeshBuilder();
    // Raised, legible SD 94 registration instead of the broken decal tiles.
    trim.box(0,.606,2.281,.293,.138,.004,'#1f2931',5);
    const glyphs=[[7,4,7,1,7],[6,5,5,5,6],[7,5,7,1,7],[5,5,7,1,1]];
    for(let g=0;g<4;g++)for(let row=0;row<5;row++)for(let col=0;col<3;col++){
      if(!(glyphs[g][row]&(4>>col)))continue;
      const x=-.115+g*.063+(g>1?.015:0)+.016*col,y=.641-.017*row;
      trim.quad([x,y,2.284],[x+.016,y,2.284],[x+.016,y+.017,2.284],[x,y+.017,2.284],'#e6ddc9',4);
    }
    for(const [cx,cy] of [[-.459,.791],[-.34,.818],[-.221,.792]]){
      const pt=(r,a,z)=>[cx+Math.cos(a)*r,cy+Math.sin(a)*r,z];
      for(let i=0;i<48;i++){
        const a=i*Math.PI/24,b=(i+1)*Math.PI/24;
        dial.tri(pt(0,a,-.293),pt(.054,a,-.293),pt(.054,b,-.293),'#090c0e',5);
        dial.quad(pt(.054,a,-.293),pt(.056,a,-.293),pt(.056,b,-.293),pt(.054,b,-.293),'#75746e',3);
        if(i>40)continue;
        const t=3.82-4.5*i/40,l=i%5?.044:.038,w=i%5?.013:.028;
        dial.quad(pt(l,t-w,-.291),pt(.05,t-w,-.291),pt(.05,t+w,-.291),pt(l,t+w,-.291),
          i>=34&&cx===-.34?'#f53119':'#d5d3be',4);
      }
    }
    hand.tri([-.009,.003,0],[-.009,-.003,0],[.045,0,0],'#f94e18',4);
    return {dial:renderer.upload(dial),hand:renderer.upload(hand),reg:renderer.upload(trim)};
  }
  async function prepare(renderer,local){
    let kit=resources.get(renderer);
    if(!kit){
      kit={gl:renderer.gl,glassQueue:[]};resources.set(renderer,kit);
      try{kit.road=upload(renderer,await unpack('road'));Object.assign(kit,cluster(renderer))}
      catch(e){resources.delete(renderer);throw Object.assign(e,{supra:true})}
    }
    if(local&&kit.gl&&!kit.detail&&typeof DecompressionStream!=='undefined'){
      const [detail,maps]=await Promise.allSettled([unpack('detail'),materialAtlas(kit.gl)]);
      if(detail.status==='fulfilled')kit.detail=upload(renderer,detail.value);
      else console.warn('Using Supra road mesh',detail.reason);
      if(maps.status==='fulfilled')renderer.supraMaps=maps.value;
      else console.warn('Using Supra base materials',maps.reason);
    }
  }
  function bind(renderer){
    const supra=resources.get(renderer);
    if(!supra?.road)throw new Error('Supra has not loaded');
    return {supra,hero:supra.road.shell,wheels:[]};
  }
  const steerTilt=modelMatrix(0,0,0,0,0,-.34);
  const steerBack=modelMatrix(0,0,0,0,0,.34);
  // Rotate the supplied knob, boot and stem around the foot of the boot.
  // Both the hand and mesh consume this same chassis-local transformation.
  function selectorMatrix(gate){
    return modelMatrix(.0308,.4448,-.0566,0,-.16*(gate?.[0]||0),.23*(gate?.[1]||0));
  }
  function draw(kit,p,submit,camera,remote,shadow=false){
    const dash=camera?.mode===6,cabin=camera?.mode===4||dash,hood=camera?.mode===2;
    const detail=!remote&&kit.detail&&camera;
    const m=detail?kit.detail:kit.road;
    const h=p.preset?.cgHeight??.485;
    const base=modelMatrix(p.x,h+(p.heave||0),p.z,p.yaw,p.roll,p.pitch);
    const body=multiply(base,modelMatrix(0,-h,0,0));
    submit(m.shell,body);submit(m.trim,body);
    if(hood)return;
    submit(m.cabin,body);
    submit(m.selector,multiply(body,selectorMatrix(p.selectorPose)));
    if(!remote&&!dash){
      const wheel=modelMatrix(0,0,0,0,p.driverAngle??(p.wheelAngle||0)*5.2);
      submit(m.steering,multiply(body,multiply(modelMatrix(-.34,.785,-.04472,0),multiply(steerTilt,multiply(wheel,steerBack)))));
    }
    if(cabin){
      submit(kit.dial,body);
      const needle=(x,y,t)=>submit(kit.hand,multiply(body,modelMatrix(x,y,-.288,0,3.82-4.5*Math.min(1,t))));
      needle(-.459,.791,Math.hypot(p.vx,p.vz)*3.6/300);
      needle(-.34,.818,p.power.rpm/p.preset.engine.redlineRPM);
      needle(-.221,.792,(p.power.boostKPa||0)/p.preset.engine.maxBoostKPa);
      return;
    }
    submit(m.lights,body);submit(m.plate,body);submit(kit.reg,body);
    if(detail)submit(m.engine,body);
    for(let i=0;i<4;i++){
      const w=p.wheels?.[i],front=i<2,side=i%2?1:-1;
      const x=w?.x??side*(front?.75835:.76335),z=w?.z??(front?-1.21872:1.32028);
      const rise=w?w.heave-p.tune.springs[front?'rideF':'rideR']:0;
      const hub=modelMatrix(x,(front?.32713:.32593)+rise,z,w?w.steer:front?p.wheelAngle:0,w?-side*w.camber-p.roll:0);
      const carrier=multiply(body,hub);
      submit(m['fixed'+i],carrier);
      const spin=w?-w.spin:front?p.wheelSpin:p.rearSpin;
      submit(m['spin'+i],multiply(carrier,modelMatrix(0,0,0,0,0,spin)));
    }
    // Transparent glass uses the scene reflection probe and opaque depth.
    if(shadow)return;
    const gl=kit.gl;
    if(gl){gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE);gl.depthMask(false)}
    if(gl){submit(m.lenses,body);submit(m.windows,body)}
    else kit.glassQueue.push([m,body,!remote]);
    if(gl){gl.depthMask(true);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.disable(gl.BLEND)}
  }
  // The software pass draws vehicles before the scenery. Delay windows so
  // that they always blend with this frame's sky, opaque interiors and road.
  function finishGlass(renderer){
    const kit=resources.get(renderer);
    if(!kit)return;
    for(const [m,body,local] of kit.glassQueue){
      renderer.drawingHero=local?1:0;
      renderer.drawMesh(m.lenses,body);renderer.drawMesh(m.windows,body);
    }
    renderer.drawingHero=0;kit.glassQueue.length=0;
  }
  return {receive,prepare,bind,draw,unpack,finishGlass,selectorMatrix};
})();
