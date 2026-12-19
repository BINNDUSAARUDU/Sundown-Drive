/* Architectural kit for the Japan world. Dimensions are metres. The window
   envelope is a separate mesh so opaque interiors finish their depth pass first.
   Every LOD is generated from the same lot, roofline and floor elevations. */
const JapanBuildings = (() => {
  const wood = ['#876246', '#795742', '#664e3f', '#93745a'];
  const plaster = ['#dbcbb5', '#d8d9cd', '#bbbeb9', '#c9bcad'];
  const stone = ['#898782', '#777e7d', '#9c9689'];
  const roofTile = ['#3e464c', '#40484e', '#55565a'];
  const cloth = ['#65596d', '#283e51', '#844b44', '#465f50'];
  const sign = ['#eff0da', '#e7a17a', '#9ac4c8', '#e8ca87'];
  const glassColor = '#bdcfd2';
  // Stroke paths used on independent signboards and entrance curtains.
  // 山, 本, 木, and 井 form four small geometric sign designs.
  const emblems = [
    [[[.13,.65],[.13,.16],[.87,.16],[.87,.65]],[[.50,.12],[.50,.89]]],
    [[[.09,.67],[.91,.67]],[[.51,.90],[.51,.08]],[[.49,.66],[.29,.40],[.07,.20]],[[.52,.65],[.72,.39],[.93,.24]],[[.29,.29],[.74,.29]]],
    [[[.12,.64],[.88,.64]],[[.50,.90],[.50,.10]],[[.48,.62],[.30,.40],[.09,.23]],[[.54,.60],[.72,.41],[.91,.25]]],
    [[[.08,.70],[.92,.70]],[[.07,.34],[.94,.34]],[[.35,.90],[.35,.44],[.31,.25],[.20,.10]],[[.70,.90],[.70,.08]]]
  ];
  function random(seed) {
    let value = seed >>> 0;
    return () => {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }
  function build(opaque, glass, lot, lod = 0) {
    const next = random(lot.seed), pick = options => options[Math.floor(next()*options.length)];
    const turn = ((lot.facing ?? Math.floor(next()*4)) & 3);
    const timber = pick(wood), stucco = pick(plaster), base = pick(stone), tiles = pick(roofTile);
    const curtain = pick(cloth), letters = pick(sign), glyph = Math.floor(next()*emblems.length);
    const kind = lot.kind, tower = kind === 'tower', shop = kind === 'shop';
    const warehouse = kind === 'warehouse', inn = kind === 'inn', lodge = kind === 'lodge';
    const pitched = inn || lodge || kind === 'house' || warehouse;
    const width = turn%2 ? lot.d : lot.w, depth = turn%2 ? lot.w : lot.d;
    const W = width*.5, D = depth*.5, H = lot.h;
    const frame = tower || warehouse ? '#535e60' : timber;
    const roofHeight = pitched ? Math.min(H*.27, width*(lodge?.36:warehouse?.13:.21)) : 0;
    const eave = H-roofHeight, plinth = Math.min(.24, H*.035);
    const floors = Math.max(1, Math.min(24, Math.round((eave-plinth)/(warehouse?10:tower?3.65:3.1))));
    const rise = (eave-plinth)/floors, sill = Math.min(.80,rise*.22);
    // Quarter turns preserve the caller's axis-aligned collision footprint.
    const cs = [1,0,-1,0][turn], sn = [0,1,0,-1][turn];
    const point = (x,y,z) => [lot.x+cs*x-sn*z,(lot.y??0)+y,lot.z+sn*x+cs*z];
    function quad(builder,a,b,c,d,color,mat=0) {
      builder.quad(point(...a),point(...b),point(...c),point(...d),color,mat);
    }
    function tri(a,b,c,color,mat=0) { opaque.tri(point(...a),point(...b),point(...c),color,mat); }
    // Boxes use the shared builder so triangle winding and normals match the renderer.
    function box(x,y,z,w,h,d,color,mat=0) {
      opaque.box(...point(x,y,z),turn%2?d:w,h,turn%2?w:d,color,mat);
    }
    function floorFace(x0,x1,z0,z1,y,color,mat=0) {
      quad(opaque,[x0,y,z0],[x0,y,z1],[x1,y,z1],[x1,y,z0],color,mat);
    }
    function faceZ(builder,x0,x1,y0,y1,z,color,mat=0,reverse=false) {
      const a=[x0,y0,z], b=[x1,y0,z], c=[x1,y1,z], d=[x0,y1,z];
      if(reverse)quad(builder,d,c,b,a,color,mat);
      else quad(builder,a,b,c,d,color,mat);
    }
    function faceX(builder,z0,z1,y0,y1,x,color,mat=0,reverse=false) {
      const a=[x,y0,z1], b=[x,y0,z0], c=[x,y1,z0], d=[x,y1,z1];
      if(reverse)quad(builder,d,c,b,a,color,mat);else quad(builder,a,b,c,d,color,mat);
    }
    function wrap(builder,hw,hd,y0,y1,color,mat=0) {
      faceZ(builder,-hw,hw,y0,y1,hd,color,mat);
      faceZ(builder,-hw,hw,y0,y1,-hd,color,mat,true);
      faceX(builder,-hd,hd,y0,y1,hw,color,mat);
      faceX(builder,-hd,hd,y0,y1,-hw,color,mat,true);
    }
    // A table has a raised top and two real supports, visible through the glazing.
    function table(x,y,z,w,d,h,top) {
      box(x,y+h,z,w,.09,d,top);
      for(const side of [-1,1])box(x+w*.35*side,y+h*.49,z,.085,h,d*.70,frame);
    }
    function mark(x,y,z,size,color,index) {
      // Expand each pen segment to a thin coplanar quad.
      for(const path of emblems[index%emblems.length]){
        for(let i=1;i<path.length;i++){
          const a=path[i-1], b=path[i], dx=b[0]-a[0], dy=b[1]-a[1];
          const len=Math.hypot(dx,dy), nx=-dy/len*.038, ny=dx/len*.038;
          quad(opaque,[x+(a[0]+nx)*size,y+(a[1]+ny)*size,z],[x+(a[0]-nx)*size,y+(a[1]-ny)*size,z],
            [x+(b[0]-nx)*size,y+(b[1]-ny)*size,z],[x+(b[0]+nx)*size,y+(b[1]+ny)*size,z],color,4);
        }
      }
    }
    box(0,plinth*.5,0,width,plinth,depth,base,10);
    // A single sided sheet per facade avoids sorting hundreds of coplanar panes.
    wrap(glass,W-.06,D-.06,plinth,eave,glassColor,13);
    if(pitched){
      const cap=Math.min(.48,W*.06), roofW=W+cap, roofD=D+cap;
      const roofColor=warehouse?'#687570':tiles;
      for(const side of [-1,1]){
        const edge=side*roofW;
        quad(opaque,[edge,eave,-roofD],[edge,eave,roofD],[0,H,roofD],[0,H,-roofD],roofColor,10);
        faceX(opaque,-roofD,roofD,eave-.13,eave,edge,frame,0,side<0);
      }
      for(const side of [-1,1])tri([-W,eave,side*D],[W,eave,side*D],[0,H,side*D],warehouse?stucco:timber);
      if(lod===0){
        box(0,H,0,.18,.14,2*roofD+.16,tiles);
        // Raised roofing seams / tile courses follow the same pitch as the roof.
        for(const side of [-1,1])for(let j=1;j<5;j++){
          const t=j/5, x=side*roofW*t, y=H-roofHeight*t;
          box(x,y+.015,0,.075,.07,roofD*2,roofColor,10);
        }
      }
    }else{
      box(0,eave-.095,0,width+.18,.19,depth+.18,tower?base:frame,10);
      if(lod<2){
        const rh=Math.min(1.7,rise*.44);
        box(-W*.28,H+rh*.5,-D*.25,width*.28,rh,depth*.24,'#838d8c',10);
        if(lod===0)for(const q of [-1,1])box(W*.35,H+.27,q*D*.30,width*.16,.54,depth*.19,'#9fa7a7',3);
      }
    }
    // Corner posts, slab edges and a central circulation core keep an actual
    // silhouette and opacity behind the glass even when the building is distant.
    const post=Math.min(tower?.42:.23,width*.035,depth*.035);
    for(const x of [-W,W])for(const z of [-D,D])box(x,(plinth+eave)/2,z,post,eave-plinth,post,frame);
    box(0,(plinth+eave)/2,-D*.21,width*(tower?.27:.20),eave-plinth,depth*(tower?.32:.20),stucco);
    // Solid service walls, lobby cladding, corner spandrels and recessed glass
    // give the facade weight while keeping windows into rooms on all sides.
    for(const side of [-1,1]){
      faceX(opaque,-D*.98,-D*.49,plinth,eave,side*(W+.015),tower?base:stucco,10,side<0);
      faceZ(opaque,-W*.99,-W*.63,plinth,eave,side*(D+.015),tower?base:stucco,10,side<0);
      faceZ(opaque,W*.71,W*.99,plinth,eave,side*(D+.015),tower?frame:timber,10,side<0);
      if(lod===0){
        for(let j=0;j<5;j++){
          const x=-W*(.96-.06*j);
          faceZ(opaque,x,x+.074,plinth,eave,side*(D+.034),frame,3,side<0);
        }
      }
    }
    const skip=lod===2&&tower?Math.max(1,Math.ceil(floors/8)):1;
    for(let f=0;f<floors;f+=skip){
      const y=plinth+f*rise, band=Math.min(tower?.87:.70,rise*.24);
      wrap(opaque,W+.025,D+.025,y,y+band,tower?base:warehouse?'#78837e':stucco,10);
      floorFace(-W,W,-D,D,y+.04,inn||lodge?'#a68d68':shop?'#bbb6a4':'#a29a89');
      if(lod===2)continue;
      const ceiling=y+rise-.12;
      // Visible ceilings and partitions give every floor a bounded room volume.
      quad(opaque,[-W,ceiling,D],[-W,ceiling,-D],[W,ceiling,-D],[W,ceiling,D],stucco);
      faceX(opaque,-D*.91,D*.51,y+.05,ceiling,W*.14,stucco);
      faceZ(opaque,-W*.97,-W*.28,y+.05,ceiling,-D*.14,stucco);
      const bulk=warehouse?.27:tower?.22:.34;
      faceZ(opaque,-W,-W+width*bulk,y+band,ceiling,D,warehouse?'#71807d':stucco);
      faceZ(opaque,W-width*(bulk*.62),W,y+band,ceiling,-D,stucco,0,true);
      if(!tower){
        faceX(opaque,-D,-D+depth*bulk,y+band,ceiling,W,stucco);
        faceX(opaque,D-depth*bulk,D,y+band,ceiling,-W,stucco,0,true);
      }
      if(lod===0){
        // Proper interiors at driving distance. Furnishing is scaled to each room
        // and repeated per occupied storey rather than painted onto the glazing.
        const hUnit=Math.min(1,rise/2.95,width/6,depth/5), surface=y+.07;
        const left=-W*.40, right=W*.54, front=D*.53;
        if(warehouse){
          for(const q of [-1,1]){
            const x=q*W*.52;
            box(x,surface+.48*hUnit,D*.34,width*.19,.96*hUnit,depth*.20,'#af8561');
            box(x,surface+1.18*hUnit,D*.34,width*.13,.44*hUnit,depth*.14,'#bfa47c');
          }
          box(0,surface+.16*hUnit,-D*.69,width*.65,.3*hUnit,depth*.30,timber);
        }else if(shop&&f===0){
          box(left,surface+.52*hUnit,front,width*.24,1.04*hUnit,depth*.18,timber);
          box(left,surface+1.08*hUnit,front,width*.26,.08*hUnit,depth*.20,'#d1c0a8');
          for(let j=0;j<3;j++)box(right,surface+(.45+j*.43)*hUnit,-D*.49,width*.31,.07*hUnit,depth*.17,frame);
          for(const q of [-1,1])box(right+q*width*.071,surface+.64*hUnit,-D*.49,width*.08,.32*hUnit,depth*.10,q>0?letters:curtain);
        }else if(tower){
          table(left,surface,front,width*.27,depth*.17,.76*hUnit,'#ba9a77');
          box(left,surface+1.08*hUnit,front,width*.105,.44*hUnit,.07,'#353f43');
          box(left,surface+.40*hUnit,front-depth*.14,width*.11,.18*hUnit,depth*.075,curtain);
          box(right,surface+.52*hUnit,-D*.51,width*.23,1.03*hUnit,depth*.15,'#696a63');
        }else{
          // Folded duvet, pillow and low tea table read separately through the windows.
          box(left,surface+.11*hUnit,front,width*.31,.22*hUnit,depth*.33,'#d5cdb7');
          box(left,surface+.25*hUnit,front+depth*.04,width*.31,.12*hUnit,depth*.20,curtain);
          box(left,surface+.26*hUnit,front-depth*.115,width*.18,.10*hUnit,depth*.06,'#f0e9da');
          table(right,surface,front,width*.20,depth*.18,.39*hUnit,timber);
          floorFace(right-width*.13,right+width*.13,-D*.74,-D*.39,surface+.015,'#a9a681');
        }
        // Luminous ceiling fixtures remain physical geometry and contribute to
        // the emissive-bounce path whenever the renderer samples this material.
        floorFace(W*.32,W*.69,D*.18,D*.34,ceiling-.018,'#eaca96',4);
        if(!warehouse)faceZ(opaque,-W*.71,W*.71,y+sill,y+sill+.07,D+.012,frame);
      }
    }
    // Mullions run continuously through each bay to suppress z fighting and
    // keep the workload proportional to facade width rather than facade area.
    if(lod<2){
      const xbays=Math.max(2,Math.min(9,Math.round(width/(tower?3.4:3.0))));
      const zbays=Math.max(2,Math.min(7,Math.round(depth/3.45)));
      for(let i=1;i<xbays;i++){
        const x=-W+width*i/xbays;
        for(const q of [-1,1])faceZ(opaque,x-.055,x+.055,plinth,eave,q*D,frame,0,q<0);
      }
      for(let i=1;i<zbays;i++){
        const z=-D+depth*i/zbays;
        for(const q of [-1,1])faceX(opaque,z-.055,z+.055,plinth,eave,q*W,frame,0,q<0);
      }
    }
    // Backlit blades are three-dimensional signs with extruded aluminium
    // frames and individual luminous strokes facing the shopping street.
    if(lot.region==='tokyo'&&lod<2&&H>6){
      const palette=['#bb3446','#19797e','#314676','#c85826','#cd4260','#246458'];
      const hue=palette[lot.seed%palette.length],accent=['#ff6a58','#8cfcf6','#ffdb88'][lot.seed%3];
      const x=(lot.seed%2===0?1:-1)*(W-1.05),h=Math.min(12,H-3.7);
      box(x,3.5+h/2,D+.41,1.75,h,.65,frame,3);
      faceZ(opaque,x-.79,x+.79,3.58,3.4+h,D+.745,hue,4);
      for(let i=0;i<Math.floor(h/1.58);i++)mark(x-.68,3.7+1.54*i,D+.76,1.34,'#fff3cb',glyph+i);
      faceZ(opaque,-W+.3,W-.3,3.13,3.27,D+.20,accent,4);
      if(tower){
        const level=Math.min(H*.56,17.5);
        faceX(opaque,-D*.93,D*.93,level,level+.24,W+.10,accent,4);
        faceX(opaque,-D*.93,D*.93,level,level+.24,-W-.10,accent,4,true);
        for(const q of [-1,1])faceZ(opaque,-W,W,level,level+.24,(D+.1)*q,accent,4,q<0);
      }
    }
    if(lod>0)return;
    const entranceY=plinth+rise*.76;
    if(shop||inn){
      // Sign fascia, letterforms, a tiled canopy and split noren over the entrance.
      const signW=width*.61, signH=Math.min(rise*.24,signW*.24), signX=W*.22;
      box(signX,entranceY, D+.14,signW,signH,.23,shop?curtain:timber);
      const size=signH*.77;
      for(let i=0;i<2;i++)mark(signX+(i-.93)*size,entranceY-size*.50,D+.27,size,letters,glyph+i);
      const p=Math.min(.79,D*.18), edge=entranceY-signH*.57;
      quad(opaque,[signX-signW*.54,edge,D+.05],[signX-signW*.54,edge-.17,D+p],
        [signX+signW*.54,edge-.17,D+p],[signX+signW*.54,edge,D+.05],tiles,10);
      for(let i=0;i<4;i++){
        const x=signX+(i-1.5)*signW*.16;
        faceZ(opaque,x-signW*.075,x+signW*.075,edge-rise*.21,edge-.15,D+p-.025,curtain);
      }
    }else if(warehouse){
      const rollH=Math.min(eave*.72,4.0);
      box(W*.21,plinth+rollH*.5,D+.02,width*.43,rollH,.08,'#87908d');
      for(let i=1;i<7;i++)faceZ(opaque,-W*.22,W*.64,plinth+rollH*i/7,plinth+rollH*i/7+.035,D+.075,'#64706d');
    }else if(tower){
      box(0,entranceY,D+.27,width*.52,.15,.76,'#657273',3);
      faceZ(opaque,-W*.94,-W*.51,plinth+.3,entranceY-.12,D+.04,base,10);
      const size=Math.min(W*.30,rise*.42);
      mark(-W*.88,plinth+rise*.31,D+.055,size,letters,glyph);
    }else{
      // Low engawa / covered porch across the glazed living room.
      box(0,plinth+.04,D+.21,width*.72,.12,.55,timber);
      if(lodge)box(W*.59,H-roofHeight*.5,D*.26,.45,roofHeight*.82,.55,base,10);
    }
  }
  return {build};
})();
