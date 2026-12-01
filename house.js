/* Drawing coordinates in metres: x runs east to west, y north to south, h up. */
const house = (() => {
  const materials = {
    lime:'#e4d5ba', trim:'#efe2c9', shadowTrim:'#d0c0a2', plinth:'#aa9e8c',
    roof:'#a9a89d', frame:'#353c3b', glass:'#829b9a', frost:'#adbcb7', railGlass:'#a3bcb6',
    oak:'#a07f5f', walnut:'#554436', panel:'#413c33', brass:'#ae9466', linen:'#e4ddcc',
    white:'#eae6da', wall:'#ede6d7', floor:'#cfbda4', tile:'#bab9a9', stone:'#c6bdab',
    meadow:'#9ea17b', earth:'#ada28b', soil:'#888569', shrub:'#707b57', leaf:'#92966d',
    darkLeaf:'#64745b', bark:'#837762', water:'#8eadaa', glint:'#b2c2b8',
    sage:'#a0aa93', clay:'#b58b72', rug:'#b7aa93', ceramic:'#ded7c5', cook:'#454948'
  };
  const chunks = new Map(), labels = [[],[]];
  let layer='site', cut=0, seed=816913;
  const rand=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  const world=([x,y,h])=>[x-5.85,h,5-y];
  const sub=(a,b)=>a.map((v,i)=>v-b[i]);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norm=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)};
  function triangle(a,b,c,mat,normals) {
    const key=[layer,cut,mat].join('/');
    if(!chunks.has(key)) chunks.set(key,{layer,cut,mat,positions:[],normals:[]});
    const g=chunks.get(key), normal=norm(cross(sub(b,a),sub(c,a)));
    g.positions.push(...a,...b,...c);
    g.normals.push(...(normals||[normal,normal,normal]).flat());
  }
  function face(a,b,c,d,mat) {
    const p=[a,b,c,d].map(world);
    triangle(p[0],p[1],p[2],mat); triangle(p[0],p[2],p[3],mat);
  }
  function block(x,y,h,w,d,t,m) {
    if(w<0.0001||d<0.0001||t<0.0001)return;
    const X=x+w,Y=y+d,H=h+t;
    face([x,y,H],[X,y,H],[X,Y,H],[x,Y,H],m);
    face([x,Y,h],[X,Y,h],[X,y,h],[x,y,h],m);
    face([x,y,h],[X,y,h],[X,y,H],[x,y,H],m);
    face([X,Y,h],[x,Y,h],[x,Y,H],[X,Y,H],m);
    face([x,Y,h],[x,y,h],[x,y,H],[x,Y,H],m);
    face([X,y,h],[X,Y,h],[X,Y,H],[X,y,H],m);
  }
  // Plain wall portions split at the plan cut, keeping a solid top on the cut.
  function wallBox(x,y,h,w,d,t,m) {
    const plane=layer==='upper'?4.55:1.10;
    if(h<plane && h+t>plane) {
      block(x,y,h,w,d,plane-h,m);cut=1;block(x,y,plane,w,d,h+t-plane,m);
    } else {cut=Number(h>=plane-0.00001);block(x,y,h,w,d,t,m);}
    cut=0;
  }
  function stick(a,b,r,m,sides=8,r2=r) {
    const u=world(a),v=world(b),axis=norm(sub(v,u));
    const i=norm(cross(axis,Math.abs(axis[1])>.9?[1,0,0]:[0,1,0])),j=cross(axis,i);
    const point=(p,k,rad)=>p.map((n,t)=>n+rad*(i[t]*Math.cos(k)+j[t]*Math.sin(k)));
    for(let k=0;k<sides;k++) {
      const s=k*2*Math.PI/sides,t=(k+1)*2*Math.PI/sides;
      const A=point(u,s,r),B=point(u,t,r),C=point(v,t,r2),D=point(v,s,r2);
      triangle(A,B,C,m);triangle(A,C,D,m);triangle(v,D,C,m);triangle(u,B,A,m);
    }
  }
  // An opening's u-coordinate is x on N/S walls and y on E/W walls.
  const openings = [
    ['W01',0,'N',.85,2.2,.85,1.7],['W02',0,'N',8.65,2.2,.85,1.7],
    ['D01',0,'P',4.35,3,0,2.85],['W05',0,'S',.8,1.8,1.05,1.15],
    ['W06',0,'S',4.75,2.2,.85,1.55],['W07',0,'S',10.2,.85,1.65,.7],
    ['W11',0,'E',1.8,1.55,.95,1.4],['W12',0,'E',5.17,.9,1.15,1.75],
    ['W14',0,'W',5.04,1.8,.9,1.5],['W03',1,'N',.85,2.2,.85,1.7],
    ['W04',1,'N',8.65,2.2,.85,1.7],['D02',1,'P',4.35,3,0,2.55],
    ['W08',1,'S',1.15,1.6,1.02,1.2],['W09',1,'S',4.95,1.8,.9,1.45],
    ['W10',1,'S',10.2,.85,1.65,.7],['W13',1,'E',5.17,.9,.85,1.6],
    ['W15',1,'W',5.04,1.8,.9,1.5],['W16',1,'E',1.8,1.55,.95,1.4]
  ];
  function longitudinal(side,back,u,depth,h,w,thick,t,mat) {
    // Positive depth points into the wall from its outside face.
    if(side==='S')wallBox(u,back-depth-thick,h,w,thick,t,mat);
    else if(side==='W')wallBox(back-depth-thick,u,h,thick,w,t,mat);
    else if(side==='E')wallBox(back+depth,u,h,thick,w,t,mat);
    else wallBox(u,back+depth,h,w,thick,t,mat);
  }
  function outer(side,back,start,end,f) {
    const floor=f?3.45:0,height=f?3.15:3.45;
    const box=(u,v,z,w,d,t,m)=>longitudinal(side,back,u,v,floor+z,w,d,t,m);
    const list=openings.filter(([,level,s,u])=>level===f&&s===side&&u>=start&&u<end)
      .sort((a,b)=>a[3]-b[3]);
    let cursor=start;
    for(const [id,,,u,w,sill,h] of list) {
      box(cursor,0,0,u-cursor,.24,height,'lime');
      box(u,0,0,w,.24,sill,'lime');box(u,0,sill+h,w,.24,height-sill-h,'lime');
      const bar=(x,z,width,high,m='frame',depth=.080,thick=.067)=>box(u+x,depth,sill+z,width,thick,high,m);
      const door=id[0]==='D',entrance=id==='D01',privacy=id==='W07'||id==='W10';
      const split=side==='N'?(u<4?.62:.38):.5;
      const mullions=entrance?[.55,1.5,2.45]:id==='D02'?[.75,1.5,2.25]:[w*split];
      bar(.032,.03,w-.064,h-.06,privacy?'frost':'glass',.128,.012);
      for(const x of [0,w-.058])bar(x,0,.058,h);
      for(const z of [0,h-.058])bar(.055,z,w-.11,.058);
      for(const x of mullions)bar(x-.024,0,.048,entrance?2.35:h);
      if(entrance) {
        bar(0,2.321,w,.058);
        for(const x of [.575,1.525]) {
          bar(x,.015,.9,2.30,'walnut',.064,.064);
          bar(x+.075,.17,.75,1.94,'panel',.052,.016);
        }
        for(const x of [1.416,1.557])bar(x,.85,.027,.70,'brass',.014,.056);
      }
      if(side==='N') {
        for(const x of [-.08,w])bar(x,-.02,.08,h+.10,'trim',-.043,.092);
        bar(-.08,h,w+.16,.08,'trim',-.048,.10);
        bar(-.115,-.057,w+.23,.057,'trim',-.087,.16);
        const sash=u<4?w*split:0, sw=u<4?w*(1-split):w*split;
        for(const x of [sash+.03,sash+sw-.055])bar(x,.046,.025,h-.092,'frame',.065,.025);
        for(const z of [.045,h-.07])bar(sash+.045,z,sw-.09,.025,'frame',.065,.025);
        // Curtain folds stay behind the glass, leaving the centre clear.
        for(const edge of [0,1])for(let k=0;k<7;k++)
          bar((edge?w-.38:.06)+k*.045,.035,.047,h-.075,k%2?'linen':'white',.285+.025*Math.sin(k*2),.035);
      }
      if(!door && !f && sill>=.45)box(u,-.025,0,w,.032,.21,'plinth');
      cursor=u+w;
    }
    box(cursor,0,0,end-cursor,.24,height,'lime');
    if(!f && side!=='P')box(start,-.027,-.24,end-start,.03,.45,'plinth');
  }
  function interior(x,y,len,alongX,base,height,gaps) {
    const box=(u,z,w,h)=>alongX?wallBox(x+u,y-.06,base+z,w,.12,h,'wall'):
      wallBox(x-.06,y+u,base+z,.12,w,h,'wall');
    let start=0;
    for(const [u,w,door] of gaps) {
      box(start,0,u-start,height);
      if(door) {
        box(u,2.1,w,height-2.1);
        // Door shown open into the room, or parked beside the kitchen opening.
        const xx=x+(alongX?u:0),yy=y+(alongX?0:u);
        if(door==='slide')wallBox(xx-.085,yy+w,base,.035,w,2.065,'oak');
        else if(!alongX)wallBox(door==='left'?xx-w:xx,yy+.015,base,w,.042,2.065,'oak');
      }
      start=u+w;
    }
    box(start,0,len-start,height);
  }
  function roomFinish(x,y,b,w,d,mat) {block(x,y,b-.021,w,d,.022,mat);}
  function bed(x,y,b,w) {
    block(x,y,b+.09,w,2,.20,'oak');block(x+.02,y+.02,b+.29,w-.04,1.96,.16,'white');
    block(x,y+1.96,b+.07,w,.075,.77,'oak'); block(x+.02,y+.02,b+.45,w-.04,1.32,.065,'linen');
    block(x+.02,y+.18,b+.515,w-.04,.32,.018,'sage');
    for(const a of [.06,w/2+.02])block(x+a,y+1.53,b+.45,w/2-.09,.34,.09,'white');
  }
  function sofa(x,y,b,w,d) {
    block(x,y,b+.10,w,d,.26,'sage');block(x,y,b+.36,w,.14,.44,'sage');
    for(const a of [0,w-.13])block(x+a,y+.13,b+.34,.13,d-.13,.27,'sage');
    for(let i=0;i<3;i++)block(x+.14+i*(w-.28)/3,y+.15,b+.36,(w-.30)/3,d-.17,.105,'linen');
  }
  function table(x,y,b,w,d,h) {
    block(x,y,b+h-.065,w,d,.065,'oak');
    for(const xx of [x+.05,x+w-.1])for(const yy of [y+.05,y+d-.10])block(xx,yy,b,.05,.05,h-.06,'walnut');
  }
  function cabinet(x,y,b,w,d,h) {
    block(x,y,b+.08,w,d,h-.104,'oak');block(x-.008,y-.008,b+h-.024,w+.016,d+.016,.024,'stone');
  }
  function basin(x,y,b,w,d) {
    block(x,y,b,w,d,.035,'ceramic');block(x+.043,y+.038,b+.036,w-.086,d-.076,.009,'tile');
    stick([x+w/2,y+d-.025,b+.035],[x+w/2,y+d-.025,b+.22],.014,'frame');
    stick([x+w/2,y+d-.025,b+.22],[x+w/2,y+d-.13,b+.22],.014,'frame');
  }
  for(let f=0;f<2;f++) {
    const b=f?3.45:0,H=f?3.15:3.45,recess=f?1.65:.60;
    layer=f?'upperSlab':'base';
    if(f) {
      block(.015,.015,b-.17,11.67,4.485,.17,'floor');block(.015,7.1,b-.17,11.67,2.885,.17,'floor');
      block(3.9,4.5,b-.17,7.785,2.6,.17,'floor');
    } else block(0,0,-.31,11.7,10,.31,'plinth');
    for(const [x,y,w,d] of [[0,7.16,3.84,2.6],[7.86,7.46,3.60,2.30],[3.9,0,3.9,recess]])roomFinish(x,y,b+.002,w,d,'tile');
    if(!f)for(const [x,y,w,d] of [[.24,.24,3.66,4.2],[3.9,.84,3.9,9.0],[7.86,.24,3.6,7.1],[.24,4.56,3.6,2.48]])roomFinish(x,y,.002,w,d,'floor');
    layer=f?'upper':'lower';
    outer('N',0,0,3.90,f);outer('N',0,7.80,11.70,f);outer('P',recess,3.90,7.80,f);
    outer('E',0,.24,9.76,f);outer('W',11.7,.24,9.76,f);outer('S',10,0,11.7,f);
    wallBox(3.66,.24,b,.24,recess,H,'lime');wallBox(7.80,.24,b,.24,recess,H,'lime');
    interior(7.8,recess+.24,10-recess-.48,false,b,H,[[2.8-recess-.24,.9,'right'],[4.7-recess-.24,.9,'right'],[7.76-recess-.24,1.0,false]]);
    interior(7.80,4.45,3.66,true,b,H,[]);interior(7.80,7.40,3.66,true,b,H,[]);
    interior(9.70,7.4,2.36,false,b,H,[[.26,.85,'right']]);
    if(f)interior(3.9,recess+.24,4.50-recess-.24,false,b,H,[[2.84-recess-.24,.90,'left']]);
    for(const y of [4.50,7.10])interior(.24,y,3.66,true,b,H,[]);
    interior(3.9,4.5,2.6,false,b,H,[f?[1.30,1.16,false]:[.08,1.15,false]]);
    interior(3.9,7.10,2.66,false,b,H,[[.42,f?.90:1.1,f?'left':'slide']]);
    // Continuous shallow pilasters flank the open bay on its solid side walls.
    for(const x of [3.61,7.8]) {
      wallBox(x,-.11,b,.29,.115,H,'trim');
      wallBox(x+.045,-.128,b+.10,.20,.022,H-.20,'lime');
      if(!f) {
        wallBox(x-.036,-.149,-.24,.362,.155,.71,'plinth');
        wallBox(x-.047,-.161,.46,.384,.166,.085,'trim');
      }
    }
    layer=f?'upperFit':'lowerFit';
    bed(9.05,.86,b,1.80);bed(9.53,4.68,b,1.50);
    cabinet(8.03,3.80,b,2.10,.51,1.01);cabinet(8.05,6.72,b,1.2,.49,.91);
    cabinet(8.15,9.11,b,1.16,.54,.82);basin(8.35,9.18,b+.82,.68,.38);
    block(10.28,8.85,b+.012,1.04,.85,.065,'stone');
    block(10.28,8.85,b+.077,.025,.85,1.72,'railGlass');
    block(10.68,7.62,b+.02,.43,.64,.36,'ceramic');block(10.68,7.63,b+.38,.43,.15,.38,'ceramic');
    if(f) {
      bed(1.08,.99,b,1.60);sofa(4.18,4.12,b,2.30,.80);table(4.48,9.02,b,2.14,.62,.75);
      cabinet(1.22,9.08,b,2.2,.60,.86);basin(1.43,9.18,b+.86,.58,.40);
      block(.34,8.98,b,.68,.68,.86,'white');stick([.68,8.965,b+.46],[.68,8.94,b+.46],.20,'frame',20);
    }else{
      sofa(.95,.84,b,2.70,.82);block(1.04,1.75,.009,2.47,1.37,.016,'rug');
      table(1.43,1.93,b+.025,1.48,.64,.38);cabinet(.86,4.05,b,2.46,.32,.43);
      block(1.16,4.335,.52,1.85,.05,.95,'frame');table(4.42,7.85,b,1.6,.85,.76);
      for(const x of [4.56,5.39])for(const y of [7.40,8.75]) {
        table(x,y,b,.43,.42,.45);block(x,y+(y>8?.37:0),.45,.43,.05,.36,'sage');
      }
      cabinet(.24,7.59,b,.60,1.61,.85);cabinet(.24,9.16,b,3.22,.60,.85);
      basin(1.31,9.22,.85,.76,.40);block(.29,7.97,.852,.48,.63,.03,'cook');
      for(const y of [8.12,8.43])stick([.53,y,.883],[.53,y,.887],.102,'frame',18);
      block(2.96,7.24,b,.65,.68,1.75,'tile');cabinet(7.37,1.02,b,.35,1.47,.93);
    }
    labels[f]=[[1.9,2.5,f?'左前卧室':'客厅'],[5.75,f?3.1:2.0,f?'家庭厅':'玄关'],[9.58,2.75,f?'右前卧室':'主卧'],[9.54,5.85,'次卧'],[9.00,8.56,'洗手区'],[10.75,8.37,'公卫'],[1.86,8.35,f?'洗衣储物':'厨房'],[5.86,7.35,f?'书桌区':'餐厅'],[1.9,5.81,'楼梯']];
    if(f)labels[f].push([5.85,.78,'观景阳台']);
  }
  layer='stairs';
  block(.24,4.56,1.565,1.15,2.48,.16,'floor');
  for(let i=0;i<9;i++){
    const x=3.82-(i+1)*.27,h=(i+1)*.1725;
    block(x,4.65,Math.max(0,h-.32),.271,1.1,Math.min(h,.32),'floor');
    block(1.39+i*.27,5.89,1.725+h-.32,.271,1.10,.32,'floor');
  }
  block(3.82,5.89,3.29,.08,1.1,.16,'floor');
  for(const [a,b,h,H,y] of [[3.80,1.39,.1725,1.725,5.74],[1.39,3.82,1.725,3.45,5.90]]) {
    stick([a,y,h+.88],[b,y,H+.88],.026,'walnut');
    for(let n=0;n<=6;n++){const x=a+(b-a)*n/6,z=h+(H-h)*n/6;stick([x,y,z-.02],[x,y,z+.88],.014,'frame');}
  }
  layer='upper';
  for(const x of [3.93,5.21,6.49,7.77])wallBox(x-.017,.105,3.45,.034,.038,1.08,'frame');
  for(let i=0;i<3;i++)wallBox(3.96+i*1.28,.116,3.52,1.225,.015,.94,'railGlass');
  wallBox(3.9,.094,4.51,3.90,.056,.042,'frame');wallBox(3.9,-.075,3.30,3.90,.12,.15,'trim');
  layer='roof';
  // Low pitched hidden roof with a central ridge and two sloped planes.
  block(0,0,6.48,11.7,10,.12,'wall');
  face([.16,.16,6.61],[5.85,.16,6.724],[5.85,9.84,6.724],[.16,9.84,6.61],'roof');
  face([5.85,.16,6.724],[11.54,.16,6.61],[11.54,9.84,6.61],[5.85,9.84,6.724],'roof');
  for(const [z,h,p,m] of [[6.60,.08,.07,'trim'],[6.68,.08,.105,'shadowTrim'],[6.76,.265,.015,'lime'],[7.025,.08,.09,'trim'],[7.105,.095,.165,'trim']]) {
    block(-p,-p,z,11.7+2*p,.19+p,h,m);block(-p,9.81,z,11.7+2*p,.19+p,h,m);
    for(const x of [-p,11.51])block(x,.19,z,.19+p,9.62,h,m);
  }
  for(const [z,h,p,m] of [[6.55,.065,.11,'shadowTrim'],[6.615,.10,.155,'trim'],[6.715,.065,.19,'trim'],[6.78,.44,.09,'lime'],[7.22,.075,.15,'shadowTrim'],[7.295,.075,.19,'trim'],[7.37,.08,.24,'trim']])
    block(3.61-p,-.065-p,z,4.48+2*p,.49+p,h,m);
  for(const x of [3.61,7.8]){block(x-.038,-.153,6.42,.366,.16,.105,'trim');block(x-.061,-.178,6.525,.412,.19,.08,'trim');}
  layer='site';
  block(-2,-3.9,-.90,15.7,15.6,.53,'earth');block(-2,-3.9,-.37,15.7,15.6,.06,'meadow');
  block(-.74,-1.64,-.311,13.18,12.38,.063,'stone');
  for(let i=0;i<3;i++)block(3.84+i*.018,-.90+i*.30,-.25,4.02-i*.036,.91-i*.30,.083*(i+1),'stone');
  block(3.9,0,-.018,3.9,.61,.022,'stone');
  block(3.78,-3.9,-.308,4.14,2.26,.060,'stone');
  // Flagstone joints follow the path and the apron.
  for(let i=0;i<15;i++)block(-.73+i*.93,-1.64,-.248,.009,1.59,.002,'plinth');
  for(const y of [-.79,-1.51])block(-.73,y,-.248,13.16,.009,.002,'plinth');
  for(const y of [-2.38,-3.19])block(3.78,y,-.247,4.14,.009,.002,'plinth');
  for(const x of [4.82,5.85,6.89])block(x,-3.89,-.247,.009,2.25,.002,'plinth');
  block(-2,-6.35,-.90,15.7,2.45,.34,'earth');block(-2,-6.35,-.56,15.7,2.45,.055,'water');
  for(let i=0;i<95;i++){const x=-1.97+rand()*15.0,y=-6.24+rand()*2.21;block(x,y,-.503,.12+rand()*.45,.009,.002,'glint');}
  for(let i=0;i<28;i++)block(-2+i*15.7/28,-3.96,-.53,15.7/28-.012,.13,.24+rand()*.023,'plinth');
  function crown(x,y,h,rx,ry,rh,mat) {
    const bands=7,slices=11,pts=[],ns=[];
    for(let i=0;i<=bands;i++){
      const row=[],nr=[],phi=Math.PI*i/bands;
      for(let j=0;j<slices;j++) {
        const angle=(j+(i%2)*.46)*2*Math.PI/slices, scale=i===0||i===bands?1:.95+rand()*.10;
        const vx=Math.sin(phi)*Math.cos(angle),vy=Math.sin(phi)*Math.sin(angle),vz=Math.cos(phi);
        row.push(world([x+vx*rx*scale,y+vy*ry*scale,h+vz*rh*scale]));nr.push(norm([vx/rx,vz/rh,-vy/ry]));
      }
      pts.push(row);ns.push(nr);
    }
    for(let i=0;i<bands;i++)for(let j=0;j<slices;j++){
      const k=(j+1)%slices;
      triangle(pts[i][j],pts[i+1][j],pts[i+1][k],mat,[ns[i][j],ns[i+1][j],ns[i+1][k]]);
      triangle(pts[i][j],pts[i+1][k],pts[i][k],mat,[ns[i][j],ns[i+1][k],ns[i][k]]);
    }
  }
  function tree(x,y,s,grade=-.31) {
    stick([x,y,grade],[x+.03,y,2.12*s],.105*s,'bark',9,.052*s);
    for(let i=0;i<9;i++){
      const angle=i*2.4,spread=(i>5?.48:.96)*s,dx=Math.cos(angle)*spread,dy=Math.sin(angle)*spread;
      const h=(2.08+i*.155)*s;
      stick([x,y,1.02*s],[x+dx,y+dy,h],.048*s,'bark',7,.019*s);
      crown(x+dx,y+dy,h,.87*s,.84*s,(.83+rand()*.18)*s,i%3?'leaf':'shrub');
    }
  }
  tree(12.48,8.65,1.15); tree(-1.10,9.03,.90);
  for(const [x,y] of [[1.35,-2.59],[9.88,-2.70],[12.77,3.75],[-1.22,4.8]]){
    for(let i=0;i<16;i++){const xx=x+(rand()-.5)*2.2,yy=y+(rand()-.5)*.81; const r=.14+rand()*.20;
      crown(xx,yy,-.30+r*.39,r,r*.85,r*.85,i%4?'shrub':'leaf');}
  }
  // Context only for the eye-level views. The opposite bank is illustrative.
  layer='pondBank';
  for(const [x,y,size] of [[-5.2,-18.70,1.15],[-2.2,-20.30,.82],[12.5,-22.7,.84],[15.1,-22.0,1.22],[18.4,-23.8,.96]])
    tree(x,y,size,-.512);
  return {chunks:[...chunks.values()],materials,labels,openings,world};
})();
