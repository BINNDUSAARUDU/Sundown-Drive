/* Architectural geometry. All dimensions are in metres. */
function buildCity(b, world) {
  const ground = 0.21;
  const concrete = '#cbb9a9';
  const cream = '#f5d6b2';
  const dark = '#293b47';
  const trimMetal = '#838a8c';
  const visit = (n, draw) => { for (let i = 0; i < n; ++i) draw(i); };

  // Frontage coordinates: u runs along the shopfront, k goes into the lot.
  function frontage(x, z, direction) {
    const axes = [[0, 1, 1, 0], [0, -1, -1, 0], [-1, 0, 0, 1], [1, 0, 0, -1]];
    const [ux, uz, kx, kz] = axes[direction];
    const p = (u, y, k) => [x + ux*u + kx*k, ground+y, z + uz*u + kz*k];
    const box = (u, y, k, w, h, d, c, m=0) => {
      const v = p(u, y, k);
      b.box(...v, Math.abs(ux)*w + Math.abs(kx)*d, h, Math.abs(uz)*w + Math.abs(kz)*d, c, m);
    };
    const face = (u, y, k, w, h, c, m=0) => b.quad(
      p(u-w/2,y,k), p(u+w/2,y,k), p(u+w/2,y+h,k), p(u-w/2,y+h,k), c,m);
    function shell(u,y,k,w,h,d,c,m=0) {
      const a=u-w/2, t=u+w/2;
      face(u,y,k,w,h,c,m);
      b.quad(p(t,y,k+d),p(a,y,k+d),p(a,y+h,k+d),p(t,y+h,k+d),c,m);
      b.quad(p(a,y,k+d),p(a,y,k),p(a,y+h,k),p(a,y+h,k+d),c,m);
      b.quad(p(t,y,k),p(t,y,k+d),p(t,y+h,k+d),p(t,y+h,k),c,m);
    }
    function bounds(w,d,k=0,u=0) {
      const a=p(u,0,k+d/2);
      world.solids.push({x:a[0],z:a[2],w:Math.abs(ux)*w+Math.abs(kx)*d,d:Math.abs(uz)*w+Math.abs(kz)*d});
    }
    return {p,box,face,shell,bounds};
  }

  // Single-line architectural letterforms for signs, formed from thin metal strips.
  const lettering = {
    A:['0401102124','0222'], B:['04001020211202','1222231404'],
    C:['2021000103041424'], D:['04001021231404'], E:['20000424','0212'],
    F:['040020','0212'], G:['2010000103041424232212'], H:['0004','2024','0222'],
    I:['0020','1014','0424'], L:['000424'], M:['0400122024'],
    N:['04002420'], O:['1020212324140403010010'], P:['0400102021221202'],
    R:['0400102021221202','1224'], S:['2010000102122223241404'],
    T:['0020','1014'], U:['00030414242320'], V:['001420'],
    W:['0004112420'], Y:['001220','1214']
  };
  // Each pair is a point on a 2x4 grid, with y measured downward.
  function sign(f, text, u, y, k, height, color) {
    const step=height*.8, stroke=height*.078;
    Array.from(text).forEach((letter,i)=>{
      for(const line of lettering[letter] || []) {
        const pts=[];
        for(let j=0;j<line.length;j+=2)
          pts.push([u+(i-(text.length-1)/2)*step+(Number(line[j])-1)*height*.22, y+(4-Number(line[j+1]))*height/4]);
        for(let j=1;j<pts.length;j++) {
          const [a,c]=pts[j-1], [d,e]=pts[j];
          const len=Math.hypot(d-a,e-c);
          if(!len) continue;
          const du=-(e-c)*stroke/(2*len), dy=(d-a)*stroke/(2*len);
          b.quad(f.p(a+du,c+dy,k),f.p(a-du,c-dy,k),f.p(d-du,e-dy,k),f.p(d+du,e+dy,k),color,4);
        }
      }
    });
  }
  function roofUnits(f,u,y,k,number) {
    visit(number,i=>{
      const v=u+i*2.5;
      f.box(v,y+.4,k,1.9,.8,1.25,'#959a94',10);
      f.box(v,y+.83,k,1.65,.12,1,'#505959');
      f.face(v,y+.21,k-.637,1.45,.19,'#525b60');
    });
  }
  function storefront(f,w,d,accent,variant) {
    f.box(0,1.7,d/2,w-1.5,3.4,d-1.2,'#ded1b9',10);
    f.face(0,.25,.57,w-2.4,2.68,'#355461',2);
    const n=Math.ceil((w-2.4)/3.25);
    visit(n+1,i=>f.box(-(w-2.4)/2+(w-2.4)*i/n,1.68,.52,.14,2.8,.16,'#9baca6',3));
    visit(3,i=>f.box((i-1)*(w*.33),1.7,-.1,.52,3.4,.54,cream,10));
    f.box(0,3.62,d/2-1.15,w+.8,.46,d+2.45,accent,10);
    f.box(0,3.44,-2.38,w+.95,.13,.15,cream,4);
    if(variant%2===0) {
      f.box(0,.09,.1,5.5,.18,1.65,concrete,10);
      f.face(0,.27,.54,2.85,2.59,'#1e3240',2);
      f.box(0,1.53,.48,.12,2.59,.14,trimMetal,3);
    }
  }

  const hotels = [
    ['PALMA','#e9b69e','#9ad1c6','#345762'], ['RIVIERA','#b6d5ca','#e3b6a0','#42616e'],
    ['SOL','#efccab','#e8a38e','#496573'], ['TIDE','#9cbec7','#e2c695','#37576b'],
    ['SOLA','#e7b8a9','#a5c7ce','#435a6a'], ['ORBIT','#e1c7a7','#dfab9e','#52606b'],
    ['DUNE','#c7d7bd','#e4c990','#375561'], ['ALTO','#edbca4','#9dbfbf','#3a5863']
  ];
  function decoHotel(f,w,d,floors,id) {
    const [name,stucco,accent,glazing] = hotels[id%hotels.length];
    const y=3.88, h=3.14*floors, top=y+h;
    f.bounds(w,d);
    storefront(f,w,d,accent,id);
    f.box(0,y+h/2,d/2,w,h,d,stucco,10);
    const columns = id%3===1 ? 4 : 3;
    const bay=(w-2.1)/columns;
    visit(columns,i=>{
      const u=-(w-2.1)/2+bay*(i+.5);
      f.face(u,y+.26,-.031,bay-1.1,h-.8,glazing,8);
    });
    // The end walls continue the window treatment around the corners.
    visit(2,i=>{
      const u=(i?1:-1)*(w/2+.027);
      const k1=2.3,k2=d-2.7, bottom=y+.42,upper=top-.58;
      const a=f.p(u,bottom,k1), a2=f.p(u,bottom,k2), c=f.p(u,upper,k2), e=f.p(u,upper,k1);
      if(i) b.quad(a,a2,c,e,glazing,8);
      else b.quad(a2,a,e,c,glazing,8);
    });
    visit(floors,i=>{
      const elevation=y+3.14*i+.37;
      f.box(0,elevation,d/2,w+.42,.24,d+.42,cream,10);
      if(id%3===1 || id%4===2) {
        f.box(0,elevation-.15,-.39,w-.65,.14,1.05,accent,10);
        f.face(0,elevation+.14,-.81,w-2,.44,'#88a5a5',2);
        f.box(0,elevation+.59,-.81,w-1.78,.05,.08,'#e1cdb0',3);
      }
    });
    const finU=(id%2===0?1:-1)*(w*.28);
    // Streamline Moderne crown, a stepped vertical pylon and a cantilevered marquee.
    f.box(0,top+.16,d/2,w+.63,.38,d+.6,accent,10);
    f.box(0,top+.48,d/2,w+.23,.25,d+.24,cream,10);
    f.box(0,top+1.25,d*.57,w*.62,1.55,d*.45,stucco,10);
    f.box(0,top+2.1,d*.57,w*.65,.25,d*.48,accent,10);
    visit(3,i=>{
      const finH=h+3.1-Math.abs(i-1)*1.28;
      f.box(finU+(i-1)*.59,y+finH/2,-.19,.43,finH,.68,cream,10);
    });
    if(id%3===0) {
      f.box(finU,top+2.43,1.4,3.1,.7,3.4,accent,10);
      f.box(finU,top+3.01,1.4,1.9,.46,2.5,cream,10);
    }
    const signU= -Math.sign(finU)*w*.13;
    f.box(signU,4.62,-.58,w*.49,1.66,.68,stucco,10);
    sign(f,name,signU,4.12,-.93,1.08,'#fff0ce');
    roofUnits(f,-w*.18,top+.66,d*.87,2);
  }

  const glass = ['#456877','#496985','#5c777a','#52687f','#637985','#405f76'];
  const towerClad = ['#d0bcae','#a7b4b1','#c6bba7','#b5b9b9','#cdb7a5','#9baaae'];
  function glassTower(f,w,d,floors,id) {
    const wall=towerClad[id%6], panes=glass[id%6], podium=6;
    f.bounds(w,d);
    f.box(0,podium/2,d/2,w,podium,d,wall,10);
    f.face(0,.45,-.022,w-2.4,4.65,'#365564',8);
    f.box(0,4.08,-.8,w*.82,.35,3.0,wall,10);
    visit(4,i=>f.box((i-1.5)*w*.225,2.08,-.43,.48,4.12,1.2,cream,10));
    f.box(0,podium+.15,d/2,w+.42,.38,d+.45,wall,10);
    const tiers=id%3===0?2:1;
    let y=podium+.34,tw=w*.84,td=d*.84,k=(d-td)/2,offset=0;
    for(let t=0;t<tiers;t++) {
      const count=tiers===1?floors:(t===0?Math.round(floors*.67):floors-Math.round(floors*.67));
      const h=count*3.04;
      f.shell(offset,y,k,tw,h,td,panes,8);
      f.box(offset,y+h-.14,k+td/2,tw+.18,.34,td+.18,wall,10);
      const spacing=id%3===1?1:3;
      for(let floor=0;floor<count;floor+=spacing) {
        const elevation=y+3.04*floor+.14;
        f.box(offset,elevation,k+td/2,tw+.45,.29,td+.45,wall,10);
        if(id%4===1) {
          f.box(offset,elevation-.11,k-.46,tw-.25,.15,1.22,cream,10);
          f.face(offset,elevation+.13,k-.87,tw-.46,.53,'#64868e',2);
        }
      }
      const fins=id%2===0?4:2;
      visit(fins,i=>{
        const u=offset-tw/2+(tw)*(i+.5)/fins;
        f.box(u,y+h/2,k-.12,.39,h,.44,wall,10);
      });
      for(const u of [offset-tw/2,offset+tw/2]) {
        for(const edge of [k,k+td])
          f.box(u,y+h/2,edge,.51,h,.51,wall,10);
      }
      y+=h;
      k+=td*.09;
      offset+=tw*.035;
      tw*=.82;
      td*=.8;
    }
    f.box(offset,y+1,k+td/2,tw*.61,2.0,td*.52,wall,10);
    f.box(offset,y+2.1,k+td/2,tw*.64,.25,td*.55,panes,2);
    roofUnits(f,-tw*.29,y+.06,k+td*.88,2);
    if(floors>=15 && id%2===0) {
      f.box(offset,y+3.05,k+td/2,tw*.26,1.7,td*.3,wall,10);
      b.beam(f.p(offset,y+3.85,k+td/2),f.p(offset,y+8.55,k+td/2),.14,.045,trimMetal,3,6);
    }
  }

  // A lower inland building with deep, shaded, continuous apartment balconies.
  function residence(f,w,d,floors,id) {
    const stucco=towerClad[id%6], panels=glass[(id+3)%6], h=floors*3.1;
    f.bounds(w,d);
    f.box(0,1.55,d/2,w-1.35,3.1,d-1.05,stucco,10);
    f.face(0,.52,.51,w-3,2.13,'#395563',8);
    f.box(0,3.15+h/2,d/2,w-.65,h,d-.72,stucco,10);
    f.face(0,3.35,.34,w-2.65,h-.5,panels,8);
    visit(floors,i=>{
      const y=3.2+i*3.1;
      f.box(0,y,d/2-.48,w+.45,.23,d+1.0,cream,10);
      f.face(0,y+.13,-.92,w-1.4,.63,'#72909a',2);
      f.box(0,y+.81,-.92,w-1.3,.08,.1,'#d9d1bc',3);
      for(const side of [-1,1])f.box(side*w*.36,y+1.48,-.39,.29,3,.82,stucco,10);
    });
    f.box(0,3.23+h,d*.5,w+.35,.35,d+.25,cream,10);
    roofUnits(f,-w*.23,3.41+h,d*.66,2);
  }

  const xs=world.xs,zs=world.zs;
  for(let row=0;row<zs.length-1;row++) {
    const middle=(zs[row]+zs[row+1])/2;
    for(let col=0;col<xs.length-1;col++) {
      const west=xs[col]+11.6,east=xs[col+1]-11.6, north=zs[row]+11.6,south=zs[row+1]-11.6;
      const midX=(west+east)/2;
      b.box(midX,.085,middle,east-west,.17,south-north,'#c1b09f',10);
      // Pale curb and concrete paving are distinct from the asphalt at street level.
      for(const x of [west+.10,east-.10])b.box(x,.13,middle,.20,.22,south-north,'#d8c9ad',10);
      for(const z of [north+.10,south-.10])b.box(midX,.13,z,east-west,.22,.20,'#d8c9ad',10);
      if(col===0) {
        const fronts=[north+18.7,south-18.4];
        visit(2,j=>{
          const id=row*2+j, w=28+(id*7%5),d=18+(id*5%7);
          // The Meridian's front doors face Ocean Drive on this lot.
          if(id===8){world.solids.push({x:23.8,z:30.3,w:16,d:21});return}
          const f=frontage(west+4.35+(id%3)*.48,fronts[j],0);
          decoHotel(f,w,d,3+((row*3+j)%4),id);
        });
        const eastFront=east-3.15, id=row+9;
        residence(frontage(eastFront,middle,1),40+(id%3)*3,17.3,3+(row%4),id);
      } else {
        const id=row*5+col;
        const w=(east-west)-10-(id%3)*1.4;
        const southSide=frontage(midX,south-4,3),northSide=frontage(midX,north+4,2);
        const downtown=row>1 && row<6;
        const towerFloors=(downtown?10:6)+(id*7%11)+(col===2?2:0);
        if(id%2===0) {
          glassTower(northSide,w*.84,28,towerFloors,id);
          residence(southSide,w,27,4+(id%4),id+2);
        } else {
          glassTower(southSide,w*.92,29,towerFloors,id);
          if(id%3===1)glassTower(northSide,w*.72,26,6+id%6,id+3);
          else residence(northSide,w,28,3+id%4,id+1);
        }
      }
    }
  }

  // Distant, less detailed buildings close the metro skyline past the playable grid.
  function skyline(x,z,w,d,h,id) {
    const f=frontage(x-d/2,z,0), color=glass[id%glass.length];
    f.shell(0,0,0,w,h,d,color,8);
    f.box(0,h-.08,d/2,w+.45,.35,d+.45,towerClad[id%6],10);
    f.box(0,h+1.35,d/2,w*.62,2.6,d*.57,towerClad[id%6],10);
    for(let y=8;y<h-3;y+=12)f.box(0,y,d/2,w+.18,.32,d+.18,'#8c9698',10);
  }
  for(let i=0;i<30;i++) {
    const band=i%2===0?-1:1, index=Math.floor(i/2);
    const x=24+index*24+(index%3)*3,z=band*(474+((index*37)%98));
    skyline(x,z,13+(i*7%15),13+(i*3%11),20+((i*31)%66),i);
  }
  for(let i=0;i<18;i++)skyline(307+(i*37%69),-390+i*46,21+(i%9),19+(i*5%13),26+(i*21%70),i+2);
}
