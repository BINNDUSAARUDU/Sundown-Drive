/* Sundown GT. Dimensions are metres; the nose points along local -Z. */
function buildCar(paint = '#dc4934', traffic = false, wheelParts = null) {
  const body=new MeshBuilder();
  let mesh=body;
  const carbon = '#24262a';
  const rubber = '#202125';
  const trim = '#131820';
  const glass = '#263b48';
  const silver = '#aeb8bd';
  const taillight = '#ff2a37';

  function cross(a, b, c) {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
    const u = c[0] - a[0], v = c[1] - a[1], w = c[2] - a[2];
    return [y*w-z*v, z*u-x*w, x*v-y*u];
  }

  // An outward direction keeps mirrored trim and both wheels correctly lit.
  function quad(a, b, c, d, color, mat, outward) {
    const n = cross(a, b, c);
    if (n[0]*outward[0] + n[1]*outward[1] + n[2]*outward[2] < 0) {
      mesh.quad(d, c, b, a, color, mat);
    } else {
      mesh.quad(a, b, c, d, color, mat);
    }
  }

  function loft(rows, color, mat, smooth = true) {
    // Each row runs from left to right. Its next row lies toward the tail.
    const width = rows[0].length;
    const normals = rows.map(row => row.map(() => [0, 0, 0]));
    const triangles = [];
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < width - 1; j++) {
        for (const ids of [[[i,j],[i+1,j],[i,j+1]], [[i,j+1],[i+1,j],[i+1,j+1]]]) {
          const pts = ids.map(([r,k]) => rows[r][k]);
          const n = cross(...pts);
          triangles.push(ids);
          for (const [r,k] of ids) {
            for (let a = 0; a < 3; a++) normals[r][k][a] += n[a];
          }
        }
      }
    }
    if (smooth && typeof mesh.face === 'function') {
      for (const row of normals) {
        for (const n of row) {
          const length = Math.hypot(...n) || 1;
          for (let i = 0; i < 3; i++) n[i] /= length;
        }
      }
      for (const ids of triangles) {
        mesh.face(...ids.map(([i,j]) => rows[i][j]), ...ids.map(([i,j]) => normals[i][j]), color, mat);
      }
    } else {
      for (const ids of triangles) mesh.tri(...ids.map(([i,j]) => rows[i][j]), color, mat);
    }
  }

  // Longitudinal stations: half-width, hood/deck crown, fender shoulder, sill.
  const stations = [
    [-2.33,.82,.49,.49,.25],[-2.17,.94,.59,.62,.24],[-1.87,.99,.65,.73,.22],
    [-1.42,1.005,.69,.814,.225],[-1.06,.964,.735,.77,.22],[-.70,.945,.77,.73,.207],
    [-.12,.926,.77,.72,.20],[.53,.967,.79,.746,.209],[.92,1.008,.82,.804,.22],
    [1.39,1.035,.845,.885,.23],[1.80,1.015,.825,.865,.23],[2.11,.969,.81,.852,.25],
    [2.31,.915,.783,.815,.285]
  ];
  const axles = [-1.405, 1.39];
  const tireRadius = .348;
  const hubY = .351;

  function section(z) {
    let i = 0;
    while (i < stations.length - 2 && z > stations[i+1][0]) i++;
    const a = stations[i], b = stations[i+1];
    const t = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0])));
    return a.slice(1).map((v,j) => v + (b[j+1] - v)*t);
  }

  let zValues = stations.map(s => s[0]);
  for (const axle of axles) {
    for (let k = 0, count = traffic ? 8 : 16; k <= count; k++) {
      zValues.push(axle - .393*Math.cos(k*Math.PI/count));
    }
    zValues.push(axle - .399, axle + .399);
  }
  zValues = [...new Set(zValues)].sort((a,b) => a-b);
  const bodyRows = zValues.map(z => {
    const [w,crown,shoulder,sill] = section(z);
    const distance = Math.min(...axles.map(a => Math.abs(z-a)));
    const cut = distance <= .393001 ? hubY + Math.sqrt(Math.max(0,.393*.393-distance*distance)) : sill;
    const rail = Math.max(cut+.009, shoulder-.136);
    const mid = Math.max(cut+.006, shoulder-.313);
    const side = [
      [w*.969,cut,z],[w*.990,mid,z],[w,rail,z],[w*.970,shoulder-.035,z],
      [w*.86,shoulder+.005,z],[w*.65,(shoulder+crown)/2,z],[w*.43,crown-.008,z]
    ];
    return [...side.map(([x,y,d]) => [-x,y,d]),[0,crown,z],...side.slice().reverse()];
  });
  loft(bodyRows, paint, 1);
  mesh.box(0,.246,0,1.61,.16,4.43,carbon,5);

  // Under the lip of each wheel arch is a recessed, rubber-lined fender.
  for (const s of [-1,1]) {
    for (const axle of axles) {
      let prev;
      for (let k=0, count=traffic?8:20; k<=count; k++) {
        const a = k*Math.PI/count;
        const z = axle + .393*Math.cos(a);
        const y = hubY+.393*Math.sin(a);
        const w = section(z)[0];
        const pts = [[s*w*.970,y,z],[s*(w*.970-.145),y-.006,z]];
        if (prev) quad(prev[0],prev[1],pts[1],pts[0],trim,5,[0,-Math.sin(a),-Math.cos(a)]);
        prev = pts;
      }
    }
  }

  // Single continuous teardrop cabin. The narrow roof stands above broad rear hips.
  const cabin = [
    [-1.035,.772,.746,.749],[-.90,.771,.747,.82],[-.49,.716,.75,1.165],
    [-.385,.688,.757,1.212],[-.21,.680,.758,1.236],[.22,.674,.763,1.235],
    [.405,.682,.775,1.20],[.745,.736,.792,1.066],[1.19,.772,.823,.877],
    [1.27,.769,.836,.846]
  ];
  const canopy = cabin.map(([z,w,base,peak]) => [
    [-w,base,z],[-w*.897,base+(peak-base)*.45,z],[-w*.809,base+(peak-base)*.89,z],
    [-w*.70,base+(peak-base)*.965,z],[0,peak,z],
    [w*.70,base+(peak-base)*.965,z],[w*.809,base+(peak-base)*.89,z],
    [w*.897,base+(peak-base)*.45,z],[w,base,z]
  ]);
  loft(canopy,glass,2);
  const roofIndices = [3,4,5,6];
  const roof = roofIndices.map(i => {
    const [z,w,base,peak] = cabin[i];
    return [-.825,-.72,0,.72,.825].map(f => [
      f*w,peak+.009-(peak-base)*Math.pow(Math.abs(f)/.825,5)*.106,z
    ]);
  });
  loft(roof, paint, 1);
  for (const s of [-1,1]) {
    function rail(points, width, color, material) {
      for (let i=1; i<points.length; i++) {
        mesh.beam(points[i-1],points[i],width,width,color,material,traffic ? 4 : 6);
      }
    }
    const glassEdge = cabin.map(([z,w,base]) => [s*w,base+.004,z]);
    rail(glassEdge,.012,trim,0);
    const pillarLine = cabin.slice(0,5).map(([z,w,base,peak]) =>
      [s*w*.82,base+(peak-base)*.89+.003,z]);
    rail(pillarLine,.021,paint,1);
    // Rear sail panels flare out toward the rear fenders, framing the engine cover.
    let prev;
    for (const ind of [5,6,7,8,9]) {
      const [z,w,base,peak] = cabin[ind];
      const flare = Math.max(0,(z-.22)/1.05);
      const pair = [
        [s*w*.83,base+(peak-base)*.89+.012,z],
        [s*(w*(.915+.22*flare)),base+.011+(peak-base)*(.63*(1-flare)),z]
      ];
      if (prev) quad(prev[0],prev[1],pair[1],pair[0],paint,1,[s,.7,0]);
      prev=pair;
    }
    if (!traffic) {
      rail([[s*.614,1.177,.21],[s*.681,1.002,.17],[s*.694,.768,.14]],.017,trim,0);
      rail([[s*.775,.758,-.861],[s*.901,.813,-.86]],.024,carbon,0);
      const mirrorRows = [[-.985,.962,.841,.047],[-.927,.951,.847,.107],[-.805,.944,.832,.077]]
        .map(([z,x,y,r]) => [[s*(x-r),y,z],[s*x,y+.037,z],[s*(x+r),y,z]]);
      if (s === -1) mirrorRows.forEach(r => r.reverse());
      loft(mirrorRows,paint,1);
      quad([s*.88,.834,-.805],[s*1.015,.827,-.805],[s*1.006,.802,-.813],[s*.893,.81,-.813],
        silver,3,[0,0,1]);
      const sidePoint = (y,z,extra=0) => [s*(section(z)[0]*.993+extra),y,z];
      // A thin shut line follows the edge of the door above the inset rocker.
      rail([sidePoint(.684,-.94),sidePoint(.602,-.86),sidePoint(.315,-.79),
        sidePoint(.287,-.63),sidePoint(.285,.43),sidePoint(.389,.66),sidePoint(.641,.78)],
        .0055,'#492c2a',0);
      mesh.box(s*.952,.651,.405,.018,.024,.147,carbon,3);
      const intake = [[.126,.342],[.74,.63],[.90,.662],[.746,.359],[.58,.305]];
      const pts = intake.map(([z,y]) => sidePoint(y,z,.009));
      for (let j=1;j<pts.length-1;j++) {
        const ordered = s===1 ? [pts[0],pts[j+1],pts[j]] : [pts[0],pts[j],pts[j+1]];
        mesh.tri(...ordered,trim,5);
      }
      rail([sidePoint(.333,.114,.011),sidePoint(.548,.58,.011),sidePoint(.654,.865,.012)],
        .012,paint,1);
    }
    const rocker = [[-.998,.271],[.21,.227],[.93,.272]];
    for (let i=1;i<rocker.length;i++) {
      const [za,ya] = rocker[i-1], [zb,yb] = rocker[i];
      const wa = section(za)[0], wb=section(zb)[0];
      quad([s*wa*.985,ya,za],[s*wb*.985,yb,zb],[s*(wb+.011),yb-.043,zb],
        [s*(wa+.011),ya-.043,za],carbon,0,[s,.2,0]);
    }
  }

  // Each axle uses a lathed tyre and wheel barrel around the X axis.
  for (const s of [-1,1]) {
    for (const axle of axles) {
      const rimX = axle>0 ? .991 : .972;
      // Keep the wheel geometry in hub coordinates for player steering and spin.
      const hubX=s*(rimX-.095);
      if(wheelParts){mesh=new MeshBuilder();wheelParts.push({mesh,x:hubX,y:hubY,z:axle})}
      const steps = traffic ? 12 : 32;
      const profile = [
        [-.197,.246],[-.19,.313],[-.166,.343],[-.135,tireRadius],[-.049,tireRadius],
        [-.017,.341],[.0,.316],[.001,.274],[-.006,.249]
      ];
      function wp(x,r,a){
        return [s*(rimX+x)-(wheelParts?hubX:0),(wheelParts?0:hubY)+Math.cos(a)*r,(wheelParts?0:axle)+Math.sin(a)*r];
      }
      for (let k=0;k<steps;k++) {
        const a=2*Math.PI*k/steps, b=2*Math.PI*(k+1)/steps;
        for (let j=1;j<profile.length;j++) {
          const [x0,r0]=profile[j-1], [x1,r1]=profile[j];
          const normal=[s*(r0-r1),Math.cos((a+b)/2)*(x1-x0),Math.sin((a+b)/2)*(x1-x0)];
          quad(wp(x0,r0,a),wp(x1,r1,a),wp(x1,r1,b),wp(x0,r0,b),rubber,5,normal);
        }
        quad(wp(-.006,.255,a),wp(.003,.242,a),wp(.003,.242,b),wp(-.006,.255,b),
          '#898e94',3,[s,0,0]);
        quad(wp(.003,.243,a),wp(-.055,.224,a),wp(-.055,.224,b),wp(.003,.243,b),
          '#333940',3,[s,0,0]);
        const center=wp(-.063,0,0);
        const d1=wp(-.063,.225,a), d2=wp(-.063,.225,b);
        if (s>0) mesh.tri(center,d1,d2,'#5e6264',0);
        else mesh.tri(center,d2,d1,'#5e6264',0);
      }
      for (let k=0;k<5;k++) {
        const a=k*Math.PI*2/5+.18;
        for (const fork of traffic ? [1] : [-1,1]) {
          const t=a+fork*.22;
          quad(wp(.009,.058,a-.14),wp(.005,.136,a-.068),wp(.004,.246,t-.044),
            wp(.004,.24,t+.065),silver,3,[s,0,0]);
        }
      }
      mesh.beam(wp(-.012,0,0),wp(.017,0,0),.061,.051,'#30343c',3,traffic?8:12);
      if (!traffic) {
        mesh.beam(wp(.018,0,0),wp(.021,0,0),.027,.027,silver,3,8);
        for (let k=0;k<5;k++) {
          const a=k*2*Math.PI/5;
          mesh.beam(wp(.014,.041,a),wp(.018,.041,a),.005,.005,trim,0,5);
        }
        body.box(s*(rimX-.048),hubY+.006,axle-.172,.042,.132,.056,'#be4430',1);
      }
    }
  }

  mesh=body;

  // Close both ends with shaped valances instead of a square block.
  for (const direction of [-1,1]) {
    const z = direction<0 ? -2.33 : 2.31;
    const [w,crown,peak,base]=section(z);
    const end = [[-.97*w,peak-.036],[-.86*w,peak+.005],[-.65*w,(peak+crown)/2],
      [-.43*w,crown-.008],[0,crown],[.43*w,crown-.008],[.65*w,(peak+crown)/2],
      [.86*w,peak+.005],[.97*w,peak-.036]];
    for (let i=1;i<end.length;i++) {
      const [x0,y0]=end[i-1],[x1,y1]=end[i];
      quad([x0,y0,z],[x1,y1,z],[x1*.981,base,z],[x0*.981,base,z],paint,1,[0,0,direction]);
    }
  }

  function fascia(points,z,color,mat,facing) {
    for (let i=1;i<points.length-1;i++) {
      const pts=[points[0],points[i],points[i+1]].map(([x,y])=>[x,y,z]);
      const n=cross(...pts);
      if (n[2]*facing<0) pts.reverse();
      mesh.tri(...pts,color,mat);
    }
  }
  function ribbon(points, height, z, color, material, face) {
    for (let i=1;i<points.length;i++) {
      const [x,y]=points[i-1], [u,v]=points[i];
      quad([x,y,z],[u,v,z],[u,v-height,z],[x,y-height,z],color,material,[0,0,face]);
    }
  }
  const rear = 2.314;
  fascia([[-.86,.726],[-.79,.584],[-.58,.553],[.58,.553],[.79,.584],[.86,.726]],
    rear,trim,5,1);
  const lightPath=[[-.873,.753],[-.765,.749],[-.59,.697],[-.28,.694],[0,.698],
    [.28,.694],[.59,.697],[.765,.749],[.873,.753]];
  ribbon(lightPath,.049,rear+.001,'#430c1a',0,1);
  ribbon(lightPath.map(([x,y])=>[x,y-.007]),.018,rear+.004,taillight,18,1);
  fascia([[-.84,.451],[-.73,.291],[-.53,.222],[.53,.222],[.73,.291],[.84,.451],
    [.55,.486],[-.55,.486]],rear+.001,carbon,0,1);
  if (!traffic) {
    for (let i=-16;i<=16;i++) {
      const x=i*.046;
      const low=.572+Math.max(0,Math.abs(x)-.55)*.20;
      ribbon([[x,low+.087],[x+.019,low+.087]],.075,rear+.002,'#353940',0,1);
    }
    const plateZ=rear+.010;
    mesh.box(0,.508,plateZ,.323,.089,.016,'#12171b',0);
    mesh.box(0,.510,plateZ+.011,.303,.071,.005,'#d7cfaf',0);
    const letters={S:['111','100','111','001','111'],N:['101','111','111','111','101'],
      D:['110','101','101','101','110'],W:['101','101','111','111','101']};
    const plate='SNDWN';
    for (let i=0;i<plate.length;i++) for(let row=0;row<5;row++) for(let col=0;col<3;col++) {
      if (letters[plate[i]][row][col]==='1') {
        const x=-.116+i*.050+col*.010, y=.526-row*.009;
        quad([x,y,plateZ+.014],[x+.009,y,plateZ+.014],[x+.009,y-.008,plateZ+.014],
          [x,y-.008,plateZ+.014],'#33373c',0,[0,0,1]);
      }
    }
    // A two-piece chevron above the plate is the car's own badge.
    ribbon([[-.064,.657],[0,.637],[.064,.657]],.009,rear+.007,silver,3,1);
    for (let j=-2;j<=2;j++) {
      const x=j*.144;
      quad([x,.34,2.03],[x,.374,2.335],[x,.218,2.345],[x,.216,2.17],carbon,0,[1,0,0]);
    }
    for (const s of [-1,1]) {
      const cx=s*.625, cy=.370;
      for(let k=0;k<16;k++) {
        const a=k*Math.PI/8,b=(k+1)*Math.PI/8;
        const p=(rx,ry,t,z)=>[cx+rx*Math.cos(t),cy+ry*Math.sin(t),z];
        quad(p(.096,.039,a,2.325),p(.096,.039,b,2.325),p(.079,.025,b,2.332),
          p(.079,.025,a,2.332),'#797f85',3,[0,0,1]);
        mesh.tri([cx,cy,2.326],p(.08,.026,a,2.326),p(.08,.026,b,2.326),trim,5);
      }
    }
  }
  // Deck vents and a short ducktail catch highlights in the chase camera.
  for (let k=0;k<(traffic?3:8);k++) {
    const z=1.35+k*(traffic ? .12 : .063), h=section(z)[1]+.006;
    const w=.49-(z-1.35)*.15;
    quad([-w,h,z],[w,h,z],[w-.012,h,z+.024],[-w+.012,h,z+.024],carbon,0,[0,1,.2]);
  }
  const lip = [-1,-.79,0,.79,1].map(t=> {
    const x=t*.921, y=.813+Math.abs(t)*.024;
    return [[x,y,2.17-Math.abs(t)*.028],[x,y+.036,2.29-Math.abs(t)*.049],
      [x,y+.016,2.305-Math.abs(t)*.049]];
  });
  for(let i=1;i<lip.length;i++) for(let j=1;j<3;j++) {
    quad(lip[i-1][j-1],lip[i][j-1],lip[i][j],lip[i-1][j],paint,1,[0,1,.7]);
  }
  // Nose intakes, splitter and the swept daytime running lamps.
  const front=-2.333;
  fascia([[-.52,.425],[-.40,.268],[.40,.268],[.52,.425]],front,trim,5,-1);
  for (const s of [-1,1]) {
    fascia([[s*.565,.428],[s*.61,.276],[s*.78,.28],[s*.791,.426]],front,carbon,0,-1);
    const path=[[s*.581,.472],[s*.74,.486],[s*.793,.473]];
    ribbon(path,.035,front-.002,trim,0,-1);
    ribbon(path,.012,front-.005,'#fff2d3',19,-1);
    if(traffic){
      // Reflector housings remain visible at road distance.
      mesh.box(s*.698,.481,front-.008,.226,.059,.022,'#d7e9ff',19);
      mesh.box(s*.822,.479,front-.007,.038,.041,.016,'#f09226',21);
    }
    if(!traffic) {
      mesh.box(s*.796,.488,front-.012,.057,.022,.018,'#cc6924',21);
      const lamp=[[s*.757,.498,-2.315],[s*.805,.534,-2.246],[s*.87,.61,-2.155],
        [s*.83,.6,-2.151],[s*.744,.523,-2.243],[s*.70,.503,-2.308]];
      for(let i=1;i<lamp.length-1;i++) {
        const pts=[lamp[0],lamp[i],lamp[i+1]];
        if (cross(...pts)[1]<0) pts.reverse();
        mesh.tri(...pts,'#d5e9e9',3);
      }
    }
  }
  quad([-.87,.26,-2.323],[.87,.26,-2.323],[.81,.229,-2.371],[-.81,.229,-2.371],
    carbon,0,[0,1,-1]);
  return mesh;
}

// Body motion pivots near the center of mass. Wheel hubs stay on the road.
function drawPlayerCar(renderer,car,draw,camera=null,remote=false){
  if(car.model==='supra'){
    SupraAsset.draw(renderer.supra,car,draw,camera,remote);
    return;
  }
  const chassis=modelMatrix(car.x,.034+(car.heave||0),car.z,car.yaw);
  const h=car.preset?.cgHeight??.48;
  const tilt=modelMatrix(0,h,0,0,car.roll,car.pitch);
  const body=multiply(chassis,multiply(tilt,modelMatrix(0,-h,0,0)));
  draw(renderer.hero,body);
  for(const wheel of renderer.wheels){
    const front=wheel.z<0;
    const w=car.wheels?.[(front?0:2)+(wheel.x>0?1:0)];
    // Spring displacement is relative to the model's authored static hub.
    const hub=modelMatrix(wheel.x,wheel.y+(w?.heave||0)-(w?car.tune.springs[front?'rideF':'rideR']:0),wheel.z,w?w.steer:front?car.wheelAngle:0,w?-w.side*w.camber-car.roll:0,w?-w.spin:front?car.wheelSpin:car.rearSpin);
    draw(wheel.mesh,multiply(body,hub));
  }
}

// Three independent cars share the same metre scale and wheel hub contract.
// Pass an array to animate the four wheels, or omit it to bake a complete mesh.
function buildRaceCar(model = 'vermilion', wheelParts = null) {
  if (model !== 'apex' && model !== 'vortex') {
    return buildCar('#dd492a', false, wheelParts);
  }
  const body = new MeshBuilder();
  const sprint = model === 'apex';
  const carbon = '#242830';
  const dark = '#121a22';
  const silver = '#a7b5bc';
  const yellow = '#ffbf27';
  const teal = '#14777b';
  const ivory = '#f2ebd6';
  const mint = '#73dccc';

  function panel(points, color, mat, outward, target = body) {
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[0], b = points[i], c = points[i+1];
      const normal = Vec.cross(Vec.sub(b,a), Vec.sub(c,a));
      if (Vec.dot(normal,outward) >= 0) target.tri(a,b,c,color,mat);
      else target.tri(a,c,b,color,mat);
    }
  }

  // Rounded, closed racing bodywork from cross-sections. Each cross-section
  // specifies the longitudinal station, centre X, half width, floor and crest.
  function shell(stations, color, mat = 1) {
    const section = [[-.83,0],[-.97,.14],[-1,.42],[-.95,.66],[-.78,.865],[-.46,.97],
      [0,1],[.46,.97],[.78,.865],[.95,.66],[1,.42],[.97,.14],[.83,0],[0,0]];
    const count = section.length;
    const rings = stations.map(([z,cx,w,base,peak]) =>
      section.map(([x,y]) => [cx+x*w,base+y*(peak-base),z]));
    const normals = rings.map(r=>r.map(()=>[0,0,0]));
    const faces=[];
    for(let r=0;r<rings.length-1;r++) for(let k=0;k<count;k++) {
      const next=(k+1)%count;
      for(const ids of [[[r,k],[r+1,k],[r,next]], [[r,next],[r+1,k],[r+1,next]]]) {
        const [a,b,c]=ids.map(([i,j])=>rings[i][j]);
        const normal=Vec.cross(Vec.sub(b,a),Vec.sub(c,a));
        for(const [i,j] of ids) for(let axis=0;axis<3;axis++) normals[i][j][axis]+=normal[axis];
        faces.push(ids);
      }
    }
    for(const row of normals) for(let i=0;i<row.length;i++) row[i]=Vec.unit(row[i]);
    for(const ids of faces) body.face(...ids.map(([r,k])=>rings[r][k]),
      ...ids.map(([r,k])=>normals[r][k]),color,mat);
    for(const i of [0,rings.length-1]) {
      panel(rings[i],color,mat,[0,0,i===0?-1:1]);
    }
  }

  // Airfoil blade, closed at the leading and trailing edges. The cross-section
  // gets narrower near the tips and has visible camber in the chase camera.
  function wing(span, z, y, chord, color, mat, sweep = .055) {
    const profile = [[-.5,0],[-.30,.033],[.27,.029],[.50,.051],[.49,.023],[-.31,-.012]];
    const xs = [-span,-span*.69,0,span*.69,span];
    const ribs = xs.map(x => profile.map(([along,dy]) =>
      [x,y+dy+.023*(Math.abs(x)/span)**2,z+along*chord+sweep*(Math.abs(x)/span)**2]));
    for(let i=0;i<ribs.length-1;i++) for(let k=0;k<profile.length;k++) {
      const next=(k+1)%profile.length;
      const outward=[0,profile[next][0]-profile[k][0],profile[k][1]-profile[next][1]];
      panel([ribs[i][k],ribs[i+1][k],ribs[i+1][next],ribs[i][next]],color,mat,outward);
    }
    for(const i of [0,ribs.length-1]) panel(ribs[i],color,mat,[i===0?-1:1,0,0]);
  }

  function sidePlate(side, x, outline, thickness, color) {
    const near=outline.map(([z,y])=>[side*(x-thickness),y,z]);
    const far=outline.map(([z,y])=>[side*x,y,z]);
    panel(near,color,1,[-side,0,0]);
    panel(far,color,1,[side,0,0]);
    for(let k=0;k<outline.length;k++){
      const j=(k+1)%outline.length;
      // The outline is clockwise in (z,y).
      const dz=outline[j][0]-outline[k][0],dy=outline[j][1]-outline[k][1];
      panel([near[k],near[j],far[j],far[k]],color,1,[0,dz,-dy]);
    }
  }

  function tube(points,r,color,mat=0) {
    for(let i=1;i<points.length;i++) body.beam(points[i-1],points[i],r,r,color,mat,8);
  }

  function wheel(side,z,halfTrack,radius,width) {
    const y=radius+.004;
    const x=side*halfTrack;
    const target=wheelParts ? new MeshBuilder() : body;
    if(wheelParts) wheelParts.push({mesh:target,x,y,z});
    const origin=wheelParts ? [0,0,0] : [x,y,z];
    function v(offset,rad,ang) {
      return [origin[0]+side*offset,origin[1]+rad*Math.cos(ang),origin[2]+rad*Math.sin(ang)];
    }
    const face=width/2;
    const ring=[[-face*.94,.57],[-face,.82],[-face*.94,.935],[-face*.68,.995],
      [-face*.43,1],[face*.43,1],[face*.69,.991],[face*.94,.936],[face,.85],[face,.68]];
    const cuts=28;
    for(let i=0;i<cuts;i++) {
      const a=i*Math.PI*2/cuts, b=(i+1)*Math.PI*2/cuts, mid=(a+b)/2;
      for(let j=1;j<ring.length;j++){
        const [x0,r0]=ring[j-1],[x1,r1]=ring[j];
        panel([v(x0,radius*r0,a),v(x1,radius*r1,a),v(x1,radius*r1,b),v(x0,radius*r0,b)],
          '#24252a',5,[side*(r0-r1),Math.cos(mid)*(x1-x0),Math.sin(mid)*(x1-x0)],target);
      }
      panel([v(face,radius*.68,a),v(face+.003,radius*.64,a),v(face+.003,radius*.64,b),v(face,radius*.68,b)],
        sprint ? '#838c90' : '#aebdc1',3,[side,0,0],target);
      panel([v(face+.003,radius*.64,a),v(face-.037,radius*.58,a),v(face-.037,radius*.58,b),
        v(face+.003,radius*.64,b)],carbon,0,[side,0,0],target);
      panel([v(face-.04,0,0),v(face-.04,radius*.61,a),v(face-.04,radius*.61,b)],
        '#53565a',0,[side,0,0],target);
      panel([v(-face*.93,0,0),v(-face*.94,radius*.57,a),v(-face*.94,radius*.57,b)],
        carbon,0,[-side,0,0],target);
      // The yellow tyre labels on the exposed slicks rotate with the wheel.
      if(sprint && ((i>=1 && i<=4)||(i>=15 && i<=18))) {
        panel([v(face+.001,radius*.82,a),v(face+.001,radius*.84,a),
          v(face+.001,radius*.84,b),v(face+.001,radius*.82,b)],yellow,0,[side,0,0],target);
      }
    }
    const spokes=sprint ? 9 : 6;
    for(let i=0;i<spokes;i++) {
      const a=i*Math.PI*2/spokes;
      const fork=sprint ? .1 : .23;
      panel([v(face+.008,radius*.14,a-.2),v(face+.003,radius*.39,a-.04),
        v(face+.002,radius*.65,a+fork-.055),v(face+.004,radius*.64,a+fork+.08),
        v(face+.011,radius*.18,a+.27)],sprint?'#929ca1':'#cbd4d1',3,[side,0,0],target);
    }
    target.beam(v(face-.004,0,0),v(face+.021,0,0),radius*.17,radius*.135,
      sprint ? '#ad7140' : '#b27b5c',3,8);
  }

  if(sprint) {
    // Narrow nose, open cockpit, exposed suspension and rear wheels.
    const nose=[[-2.27,0,.146,.29,.382],[-2.08,0,.172,.295,.439],[-1.68,0,.218,.30,.535],
      [-1.12,0,.285,.263,.643],[-.65,0,.389,.191,.742],[-.28,0,.421,.18,.744],
      [.20,0,.401,.183,.755],[.65,0,.347,.19,.785],[1.07,0,.297,.206,.714],
      [1.59,0,.235,.216,.563],[1.95,0,.171,.249,.475]];
    shell(nose,yellow);
    for(let i=0;i<5;i++){
      const a=nose[i], b=nose[i+1];
      const w0=.030+i*.005,w1=w0+.005;
      panel([[-w0,a[4]+.002,a[0]],[w0,a[4]+.002,a[0]],[w1,b[4]+.002,b[0]],
        [-w1,b[4]+.002,b[0]]],carbon,0,[0,1,0]);
    }
    for(const s of [-1,1]) {
      const pod=[[-.585,.51,.13,.21,.47],[-.43,.52,.242,.185,.603],[-.19,.533,.283,.182,.643],
        [.24,.535,.277,.173,.603],[.63,.49,.235,.174,.535],[1.19,.394,.154,.181,.422],
        [1.60,.303,.084,.208,.351]];
      shell(pod.map(([z,c,w,l,h])=>[z,s*c,w,l,h]),carbon);
      for(let i=1;i<pod.length;i++){
        const a=pod[i-1], b=pod[i];
        const at=(p,f,h)=>[s*(p[1]+p[2]*f),p[3]+(p[4]-p[3])*h+.003,p[0]];
        panel([at(a,.37,.976),at(a,.62,.922),at(b,.62,.922),at(b,.37,.976)],yellow,1,[s,1,0]);
      }
      panel([[s*.465,.223,-.73],[s*.797,.196,-.61],[s*.847,.192,.58],
        [s*.657,.205,1.52],[s*.331,.207,1.59]],carbon,0,[0,1,0]);
      panel([[s*.410,.485,-.59],[s*.599,.455,-.59],[s*.627,.344,-.59],
        [s*.424,.345,-.59]],dark,5,[0,0,-1]);
      for(const z of [-1.36,1.38]){
        wheel(s,z,z<0?.863:.894,z<0?.326:.353,z<0?.228:.287);
        // Four wishbones per wheel, attached to the chassis and the upright.
        for(const [pivot,height] of [[z-.28,.259],[z+.245,.266],[z-.19,.47],[z+.19,.469]]) {
          tube([[s*.235,height,pivot],[s*.728,height<.3?.252:.409,z]],.018,carbon);
        }
        tube([[s*.355,.525,z+.34],[s*.729,.286,z+.038]],.012,silver,3);
      }
      tube([[s*.323,.724,-.40],[s*.664,.786,-.43]],.018,carbon);
      shell([[-.512,s*.68,.075,.747,.8],[-.461,s*.687,.09,.748,.81],
        [-.397,s*.684,.084,.75,.796]],yellow);
    }
    // Recessed cockpit surround, seat/headrest, and the visible safety hoop.
    shell([[-.494,0,.155,.689,.739],[-.32,0,.289,.696,.768],
      [.07,0,.301,.696,.784],[.326,0,.227,.733,.819]],dark,5);
    shell([[.08,0,.15,.756,.78],[.19,0,.178,.76,.866],[.28,0,.156,.77,.935],
      [.31,0,.127,.775,.911]],'#343740',5);
    shell([[.327,0,.152,.751,.957],[.452,0,.177,.76,1.083],[.575,0,.153,.754,1.039],
      [.81,0,.147,.711,.944],[1.291,0,.105,.593,.752],[1.67,0,.066,.506,.606]],yellow);
    panel([[-.09,.921,.324],[.09,.921,.324],[.066,.972,.353],[-.066,.972,.353]],dark,5,[0,.2,-1]);
    for(const s of [-1,1]) {
      tube([[s*.254,.772,.313],[s*.243,.891,.106],[s*.21,.922,-.174],[s*.117,.922,-.338],
        [0,.909,-.383]],.028,carbon);
    }
    tube([[0,.746,-.496],[0,.909,-.383]],.026,carbon);
    wing(.927,-2.043,.155,.402,carbon,0);
    wing(.843,-1.907,.204,.159,yellow,1);
    for(const s of [-1,1]) {
      sidePlate(s,.941,[[-2.281,.148],[-2.219,.271],[-1.986,.311],[-1.791,.233],[-1.78,.153]],
        .021,yellow);
      sidePlate(s,.408,[[1.532,.57],[1.59,.578],[1.988,.907],[1.936,.921]],.029,carbon);
      sidePlate(s,.931,[[1.723,.754],[1.748,1.032],[2.143,1.077],[2.175,.786]],.022,yellow);
    }
    wing(.92,1.935,.86,.383,carbon,0);
    wing(.916,2.04,.967,.171,yellow,1,0);
    body.box(0,.405,1.964,.116,.104,.032,dark);
    body.box(0,.406,1.984,.085,.069,.01,'#ff3633',18);
    for(const s of [-1,1]){
      body.box(s*.70,.257,-2.246,.17,.047,.041,'#fff3d7',19);
      body.box(s*.804,.257,-2.246,.046,.041,.043,'#da6918',21);
      body.box(s*.83,.866,2.125,.091,.036,.021,'#da6918',21);
      body.box(s*.70,.866,2.125,.137,.032,.021,'#fe3031',20);
    }
    return body;
  }

  // Closed endurance prototype: low centre nose flanked by tall wheel pods,
  // enclosed bubble canopy, and an engine fin under a full-width rear wing.
  const spine=[[-2.331,0,.413,.17,.343],[-2.17,0,.553,.153,.414],[-1.78,0,.61,.149,.52],
    [-1.19,0,.649,.157,.613],[-.75,0,.686,.149,.682],[-.22,0,.708,.152,.69],
    [.49,0,.735,.148,.713],[1.04,0,.703,.153,.723],[1.55,0,.666,.158,.675],
    [2.02,0,.654,.177,.617],[2.278,0,.641,.19,.591]];
  shell(spine,teal);
  for(let i=1;i<spine.length;i++){
    const a=spine[i-1], b=spine[i];
    if(a[0]>-.75 && b[0]<.85) continue;
    for(const s of [-1,1]){
      const p=(r,x)=>[s*x,r[4]+.003-(r[4]-r[3])*x*.05,r[0]];
      panel([p(a,.031),p(a,.123),p(b,.123),p(b,.031)],ivory,1,[0,1,0]);
    }
  }
  // Longitudinal pods are trimmed to the circular openings at each axle.
  const pods=[[-2.268,.731,.164,.178,.396],[-2.055,.741,.236,.159,.585],
    [-1.74,.761,.252,.163,.743],[-1.39,.764,.254,.168,.82],[-1.06,.753,.223,.164,.756],
    [-.756,.726,.225,.15,.608],[-.37,.697,.233,.15,.54],[.215,.703,.276,.148,.604],
    [.69,.736,.273,.151,.668],[1.08,.752,.265,.158,.777],[1.43,.763,.26,.165,.836],
    [1.82,.754,.249,.178,.763],[2.09,.737,.231,.185,.697],[2.247,.727,.213,.196,.631]];
  const axleZ=[-1.39,1.43];
  function podAt(z) {
    let i=0;
    while(i<pods.length-2 && pods[i+1][0]<z) i++;
    const a=pods[i],b=pods[i+1],f=(z-a[0])/(b[0]-a[0]);
    return a.map((v,k)=>v+(b[k]-v)*f);
  }
  const zCuts=pods.map(r=>r[0]);
  for(const z of axleZ){
    for(let j=0;j<=16;j++) zCuts.push(z+.378*Math.cos(j*Math.PI/16));
    zCuts.push(z-.384,z+.384);
  }
  const sorted=[...new Set(zCuts)].sort((a,b)=>a-b);
  for(const s of [-1,1]){
    let previous;
    for(const z of sorted) {
      const [,x,w,base,h]=podAt(z);
      const d=Math.min(...axleZ.map(a=>Math.abs(z-a)));
      const cut=d<=.378001 ? .348+Math.sqrt(Math.max(0,.378**2-d*d)) : base;
      const pv=(offset,y)=>[s*(x+w*offset),y,z];
      const strip=[pv(-1,base),pv(-.99,h-.155),pv(-.76,h-.064),pv(-.46,h-.017),
        pv(.16,h),pv(.53,h-.016),pv(.76,h-.043),pv(.94,Math.max(cut+.006,h-.095)),pv(1,cut)];
      if(previous) for(let j=1;j<strip.length;j++){
        const c=j===4 ? ivory : j===5 ? mint : teal;
        panel([previous[j-1],strip[j-1],strip[j],previous[j]],c,1,[s*(j-4)*.38,1,0]);
      }
      if(!previous || z===sorted[sorted.length-1]) {
        panel([...strip,pv(.95,base)],teal,1,[0,0,previous?1:-1]);
      }
      previous=strip;
    }
    for(const z of axleZ) wheel(s,z,.905,.344,.202);
    tube([[s*.856,.433,-2.207],[s*.868,.519,-2.096]],.013,'#e97727',21);
    tube([[s*.829,.584,2.262],[s*.898,.573,2.262]],.012,'#e97727',21);
    // Vertical LED triplets appear above each front intake.
    for(let i=0;i<3;i++) {
      const u=.705+i*.052;
      tube([[s*u,.432,-2.207],[s*(u+.012),.531,-2.093]],.012,'#ffebbb',19);
    }
    panel([[s*.508,.228,-2.284],[s*.838,.245,-2.284],[s*.828,.339,-2.284],
      [s*.558,.314,-2.284]],dark,5,[0,0,-1]);
    for(let j=0;j<4;j++) {
      const z=-1.18+j*.076, [,cx,w,,h]=podAt(z);
      const x=s*(cx+w*.31);
      panel([[x-s*.082,h+.003,z],[x+s*.068,h-.009,z],[x+s*.063,h-.012,z+.026],
        [x-s*.074,h+.002,z+.026]],carbon,0,[0,1,0]);
    }
    panel([[s*.932,.455,-.655],[s*.991,.513,.45],[s*.986,.256,.61],
      [s*.945,.226,-.42]],carbon,0,[s,.1,0]);
    tube([[s*.981,.486,.09],[s*.995,.515,.41],[s*1.009,.578,.705]],.013,mint,1);
    panel([[s*.802,.168,-.83],[s*.984,.159,-.842],[s*1.004,.157,.83],
      [s*.823,.169,1.107]],carbon,0,[0,1,0]);
    tube([[s*.525,.734,-.72],[s*.776,.843,-.705]],.019,carbon);
    shell([[-.801,s*.823,.042,.806,.844],[-.734,s*.834,.11,.806,.867],
      [-.655,s*.829,.1,.807,.854]],mint);
    // Separate tail-light blades run down the squared rear of the two pods.
    for(let j=0;j<2;j++){
      const y=.596-j*.052;
      tube([[s*.609,y,2.258],[s*.798,y+.006,2.258],[s*.892,y-.02,2.258]],.013,'#ff303e',18);
    }
  }
  const bubble=[[-1.163,0,.405,.572,.608],[-1.036,0,.468,.565,.693],[-.798,0,.484,.566,.885],
    [-.465,0,.465,.566,1.078],[-.24,0,.458,.576,1.131],[.087,0,.455,.585,1.147],
    [.339,0,.447,.598,1.102],[.616,0,.428,.615,.976],[1.01,0,.398,.635,.798]];
  shell(bubble,'#354a53',2);
  shell([[-.349,0,.263,1.081,1.108],[-.198,0,.302,1.09,1.142],
    [.068,0,.304,1.100,1.158],[.296,0,.277,1.059,1.13],[.467,0,.238,.99,1.061],
    [.81,0,.18,.838,.915],[1.196,0,.13,.7,.752]],ivory);
  for(const s of [-1,1]){
    tube([[s*.392,.655,-1.018],[s*.415,.81,-.775],[s*.363,.995,-.458],
      [s*.274,1.093,-.231]],.016,teal,1);
    tube([[s*.455,.728,.065],[s*.418,.899,.053],[s*.324,1.078,.03]],.018,carbon);
  }
  const fin=[[.299,1.084],[.444,1.191],[.606,1.173],[1.898,.834],[1.944,.636],[1.1,.673]];
  for(const s of [-1,1]) {
    sidePlate(s,.021,fin,.021,ivory);
    panel([[s*.022,1.082,.504],[s*.022,1.094,.675],[s*.022,.823,1.736],
      [s*.022,.769,1.686]],teal,1,[s,0,0]);
    sidePlate(s,.468,[[1.56,.645],[1.619,.655],[1.971,.935],[1.88,.943]],.028,carbon);
    sidePlate(s,1.016,[[1.708,.809],[1.745,1.002],[2.211,1.039],[2.241,.848]],.022,ivory);
    for(let i=0;i<5;i++){
      const z=1.147+i*.108;
      const h=.72-(z-1.1)*.088;
      panel([[s*.171,h,z],[s*.56,h-.012,z],[s*.544,h-.014,z+.043],
        [s*.177,h-.002,z+.043]],carbon,0,[0,1,0]);
    }
  }
  wing(1.005,1.948,.898,.407,carbon,0);
  wing(.992,2.114,.956,.126,teal,1);
  for(let i=-2;i<=2;i++) {
    sidePlate(1,i*.179+.008,[[1.717,.185],[2.281,.313],[2.312,.157],[2.028,.137]],
      .015,carbon);
  }
  wing(.946,-2.151,.147,.407,carbon,0,-.067);
  body.box(0,.399,2.286,1.12,.167,.022,carbon);
  for(let k=-6;k<=6;k++) body.box(k*.078,.415,2.3,.023,.104,.015,'#424a4f');
  body.box(0,.519,2.294,.153,.036,.019,'#ff2d3a',18);
  return body;
}
