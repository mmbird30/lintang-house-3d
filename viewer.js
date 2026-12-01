(() => {
  const $=s=>document.querySelector(s), canvas=$('canvas'), stage=$('main'), angles=$('#angle');
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true});
  const presets={
    perspective:['北侧透视',-.30,.21],north:['北立面',0,0],east:['东立面',-Math.PI/2,0],
    south:['南立面',Math.PI,0],west:['西立面',Math.PI/2,0],roof:['屋面俯视',0,Math.PI/2-.0001],
    cut:['剖切鸟瞰',-.19,1.04],plan:['垂直俯视',0,Math.PI/2-.0001]
  };
  // Camera positions in model space. Outside grade is roughly 0.25 m below 1F.
  const viewpoints={
    pond:{title:'塘边正视',eye:[0,1.088,27],at:[0,3.12,5],vfov:28,hfov:38,image:'塘边正视.webp',detail:'从示意对岸看四扇正窗、壁柱和中央檐口'},
    entry:{title:'门前入户',eye:[1.14,1.35,8.76],at:[.05,1.31,4.40],vfov:57,hfov:60,image:'门前入户.webp',detail:'从入户步道看台阶、门厅和双扇门'},
    balcony:{title:'二楼望塘',eye:[-.82,5.05,3.83],at:[.65,3.05,13.4],vfov:52,hfov:58,image:'二楼望塘.webp',detail:'站在二楼阳台，从栏杆上方向北看鱼塘'}
  };
  let mode='all',preset='perspective',yaw=-.34,pitch=.28,zoom=1,showNames=true,frame=0;
  const add=(a,b)=>a.map((x,i)=>x+b[i]), sub=(a,b)=>a.map((x,i)=>x-b[i]), scale=(a,k)=>a.map(x=>x*k);
  const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
  const unit=a=>scale(a,1/(Math.hypot(...a)||1));
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  function multiply(a,b) {
    const c=new Float32Array(16);
    for(let j=0;j<4;j++)for(let i=0;i<4;i++)for(let k=0;k<4;k++)c[j*4+i]+=a[k*4+i]*b[j*4+k];
    return c;
  }
  function lookAt(eye,at) {
    const z=unit(sub(eye,at)),x=unit(cross([0,1,0],z)),y=cross(z,x);
    return [x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1];
  }
  function camera(eye,at,width,height,far=140) {
    return multiply([2/width,0,0,0,0,2/height,0,0,0,0,-2/far,0,0,0,-1,1],lookAt(eye,at));
  }
  function selected(g) {
    if(g.layer==='pondBank')return !!viewpoints[preset];
    if(g.layer==='ground')return true;
    if(mode==='all')return true;
    if(g.layer==='stairs')return true;
    return (mode==='one'?['base','lower','lowerFit']:['upperSlab','upper','upperFit']).includes(g.layer)&&!g.cut;
  }
  const light=unit([-.58,1.03,.70]),lp=camera(scale(light,43),[0,0,0],35,35,90);
  let scene=[],program,skyProgram,shadowProgram,shadowTex,shadowFb,lastShadow='',shadowSize;
  // An illustrative landscape beyond the measured house. Coordinates also drive
  // the shoreline in the ground shader, keeping the context stable as users look around.
  const landscapeNoise=`
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
  `;
  const skyFragment=`#version 300 es
  precision highp float;
  in vec2 ndc;out vec4 pixel;
  uniform vec3 forward,right,up;uniform vec2 spread;
  ${landscapeNoise}
  void main(){
    vec3 ray=normalize(forward+right*ndc.x*spread.x+up*ndc.y*spread.y);
    vec2 d=normalize(ray.xz+vec2(.00001));float h=ray.y;
    vec3 col=mix(vec3(.86,.89,.85),vec3(.56,.72,.78),smoothstep(-.02,.72,h));
    col+=.025*noise(d*3.+h*10.)+.06*pow(max(dot(ray,normalize(vec3(-.58,1.03,.70))),0.),12.);
    float farHill=.062+.060*noise(d*4.1)+.045*noise(d*8.4);
    float hill=.015+.050*noise(d*5.+1.)+.032*noise(d*12.);
    col=mix(col,vec3(.64,.72,.67),1.-smoothstep(farHill-.001,farHill+.001,h));
    col=mix(col,vec3(.51,.61,.54)+.023*noise(d*50.+h*32.),1.-smoothstep(hill-.001,hill+.001,h));
    float trees=.012+.016*noise(d*37.)+.005*noise(d*120.);
    col=mix(col,vec3(.40,.51,.43)+.060*noise(d*135.+h*53.),1.-smoothstep(trees-.001,trees+.001,h));
    pixel=vec4(col,1.);
  }`;
  const vertex=`#version 300 es
  layout(location=0) in vec3 p;layout(location=1) in vec3 n;
  uniform mat4 camera,lightSpace;out vec3 pos,nor;out vec4 lightPos;
  void main(){pos=p;nor=n;lightPos=lightSpace*vec4(p,1.);gl_Position=camera*vec4(p,1.);}`;
  const fragment=`#version 300 es
  precision highp float;
  in vec3 pos,nor;in vec4 lightPos;out vec4 pixel;
  uniform vec3 base,sun,eye;uniform sampler2D shadows;uniform float texel,kind,alpha,groundY;
  uniform bool onsite;
  ${landscapeNoise}
  vec3 pondWater(vec2 p){
    float ripple=noise(p*vec2(1.2,11.))+.32*noise(p*vec2(2.5,27.));
    return vec3(.48,.65,.63)+.033*ripple+.035*noise(p*.29);
  }
  float visibility(vec3 n){vec3 q=lightPos.xyz*.5+.5;
    if(any(lessThan(q,vec3(0)))||any(greaterThan(q,vec3(1))))return 1.;
    float bias=max(.00010,.00040*(1.-max(dot(n,sun),0.)));
    float sum=0.;float radius=kind==8.?3.5:1.9;
    for(int i=0;i<20;i++){float t=float(i)+.5;vec2 o=vec2(cos(t*2.39996),sin(t*2.39996))*sqrt(t/20.);
      sum+=smoothstep(-.00014,.00014,texture(shadows,q.xy+o*radius*texel).r-q.z+bias);}
    return sum*.05;
  }
  void main(){vec3 n=normalize(nor);float lit=visibility(n),nd=max(0.,dot(n,sun));
    float grain=noise((pos.xz+pos.y*vec2(.33,.75))*115.);
    vec3 c=base*(vec3(.72,.747,.75)+vec3(.355,.316,.275)*nd*lit+(.05*n.y+.023*n.z-.017*n.x));
    if(kind==1. || kind==2.){
      vec3 r=reflect(-normalize(eye-pos),n);vec2 e=r.xz*vec2(2.9,3.6);
      float ridge=-.20+.23*noise(e*3.)+.11*noise(e*12.)+.032*noise(e*55.);
      float sky=smoothstep(ridge-.035,ridge+.04,r.y);
      vec3 reflection=mix(vec3(.245,.304,.254)+noise(e*21.)*.105,vec3(.61,.69,.71)+.07*r.y,sky);
      c=mix(c,reflection,kind==1.?.63:.38)*(1.-.17*(1.-lit));
    }else if(kind==3.){
      c+=.024*(noise(pos.xz*vec2(1.2,18.))-.48)+.013*sin(pos.z*70.+3.*sin(pos.x*2.));
    }else if(kind==4.){c+=.032*(noise(pos.xz*4.+pos.y*.76)-.5);
    }else if(kind==5.){c+=.024*(noise(vec2(pos.x+pos.z,pos.y*.12)*43.)-.5);
    }else if(kind==8.){
      vec2 d=max(abs(pos.xz-vec2(0.,1.32))-vec2(7.85,9.03),0.);
      float occ=exp(-dot(d,d)*1.12)*.12;
      if(groundY>0.)occ=0.;
      c=vec3(.932,.928,.900)*(1.-occ-(1.-lit)*(groundY>0.?.035:.13));
    }else{c+=(grain-.5)*.014+(noise((pos.xz+pos.y)*3.)-.5)*.010;}
    if(kind!=8. && abs(pos.x)<1.965 && pos.z<5.01 && pos.z>3.09 && pos.y>0.){
      float back=clamp((5.-pos.z)*.60,0.,1.);
      float ceiling=exp(-abs(pos.y-(pos.y>3.45?6.48:3.28))*1.9);
      c*=1.-back*(.075+.08*ceiling);
    }
    if(onsite && kind==3.)c=pondWater(pos.xz)*(1.-.14*(1.-lit));
    if(onsite && kind==8.){
      vec2 p=pos.xz;float end=23.+2.*sin(p.x*.13)+.85*noise(p*.28);
      float shore=min(min(p.y-8.91,end-p.y),29.+2.*sin(p.y*.41)-abs(p.x));
      vec3 meadow=vec3(.59,.65,.48)+.09*noise(p*.48)+.025*grain;
      vec3 bank=mix(vec3(.61,.60,.48),meadow,smoothstep(.0,.85,-shore));
      c=mix(bank,pondWater(p),smoothstep(-.03,.09,shore))*(1.-.14*(1.-lit));
      c=mix(c,vec3(.58,.66,.57),smoothstep(32.,150.,distance(p,eye.xz))*.83);
    }
    pixel=vec4(clamp(c,0.,1.),alpha);
  }`;
  function makeProgram(v,f,names) {
    const p=gl.createProgram();
    for(const [type,src] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){
      const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p,sh);
    }
    gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    const uniforms={};for(const n of names)uniforms[n]=gl.getUniformLocation(p,n);
    return {p,...uniforms};
  }
  function init(){
    program=makeProgram(vertex,fragment,['camera','lightSpace','base','sun','eye','shadows','texel','kind','alpha','groundY','onsite']);
    skyProgram=makeProgram(`#version 300 es
      out vec2 ndc;void main(){
        ndc=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
        gl_Position=vec4(ndc,0.,1.);
      }`,skyFragment,['forward','right','up','spread']);
    shadowProgram=makeProgram(`#version 300 es
      layout(location=0) in vec3 p;uniform mat4 lightSpace;void main(){gl_Position=lightSpace*vec4(p,1.);}`,
      '#version 300 es\nprecision highp float;void main(){}',['lightSpace']);
    const ground={mat:'stone',layer:'ground',positions:[-160,0,160,160,0,160,160,0,-160,-160,0,160,160,0,-160,-160,0,-160],normals:Array.from({length:6},()=>[0,1,0]).flat()};
    scene=[ground,...house.chunks].map(g=>{
      const vao=gl.createVertexArray();gl.bindVertexArray(vao);
      for(const [i,data] of [g.positions,g.normals].entries()){
        const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
        gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,0,0);
      }
      const hex=house.materials[g.mat].slice(1),rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255);
      const kind=g.layer==='ground'?8:({glass:1,railGlass:2,water:3,meadow:4,leaf:4,shrub:4,oak:5,walnut:5})[g.mat]||0;
      return {...g,vao,rgb,kind,alpha:g.mat==='glass'?.86:g.mat==='railGlass'?.25:1,count:g.positions.length/3};
    });
    gl.bindVertexArray(null);shadowSize=Math.min(3072,gl.getParameter(gl.MAX_TEXTURE_SIZE));
    shadowTex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,shadowTex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,shadowSize,shadowSize,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
    for(const i of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,i,gl.NEAREST);
    for(const i of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,i,gl.CLAMP_TO_EDGE);
    shadowFb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,shadowFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadowTex,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('阴影缓冲区创建失败');
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);
  }
  function shadow(objects){
    gl.bindFramebuffer(gl.FRAMEBUFFER,shadowFb);gl.viewport(0,0,shadowSize,shadowSize);gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(shadowProgram.p);gl.uniformMatrix4fv(shadowProgram.lightSpace,false,lp);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,1);
    for(const g of objects)if(g.layer!=='ground' && g.alpha===1){gl.bindVertexArray(g.vao);gl.drawArrays(gl.TRIANGLES,0,g.count);}
    gl.disable(gl.POLYGON_OFFSET_FILL);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  function draw(){
    frame=0;if(!available)return;
    const w=stage.clientWidth,h=stage.clientHeight,ratio=w/h,dpr=Math.min(devicePixelRatio||1,2);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
    const objects=scene.filter(selected),shadowKey=viewpoints[preset]?'onsite':mode;
    if(shadowKey!==lastShadow){shadow(objects);lastShadow=shadowKey;}
    const all=mode==='all',straight=['north','east','south','west'].includes(preset),planTop=preset==='roof';
    const cy=all?(straight?3.30:2.65):mode==='two'?3.72:.48;
    const target=[0,cy,all&&!straight?1.20:0];
    const dir=[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)];
    const shot=viewpoints[preset], eye=shot?shot.eye:add(target,scale(dir,39));
    gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(.932,.928,.900,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    let cam;
    if(shot){
      const v=Math.max(Math.tan(shot.vfov*Math.PI/360),Math.tan(shot.hfov*Math.PI/360)/ratio)/zoom;
      const near=.06,far=320,span=far-near;
      const projection=[1/(ratio*v),0,0,0,0,1/v,0,0,0,0,-(far+near)/span,-1,0,0,-2*near*far/span,0];
      cam=multiply(projection,lookAt(eye,add(eye,dir)));
      const right=unit(cross(dir,[0,1,0]));
      gl.useProgram(skyProgram.p);gl.uniform3fv(skyProgram.forward,dir);gl.uniform3fv(skyProgram.right,right);
      gl.uniform3fv(skyProgram.up,cross(right,dir));gl.uniform2f(skyProgram.spread,v*ratio,v);
      gl.bindVertexArray(null);gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.drawArrays(gl.TRIANGLES,0,3);
      gl.depthMask(true);gl.enable(gl.DEPTH_TEST);
    }else{
      const minH=all?(planTop?20.7:straight?10.6:13.5):14.1;
      const extent=Math.max(minH,(all?(straight?16.9:23.3):16.0)/ratio)/zoom;
      cam=camera(eye,target,extent*ratio,extent);
    }
    gl.useProgram(program.p);gl.uniformMatrix4fv(program.camera,false,cam);gl.uniformMatrix4fv(program.lightSpace,false,lp);
    gl.uniform1i(program.onsite,shot?1:0);
    gl.uniform3fv(program.eye,eye);gl.uniform3fv(program.sun,light);gl.uniform1f(program.texel,1/shadowSize);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,shadowTex);gl.uniform1i(program.shadows,0);
    const groundY=shot?-.512:all?-.911:mode==='two'?-.12:-.32;
    function renderGroup(g){
      gl.uniform1f(program.kind,g.kind);gl.uniform1f(program.alpha,g.alpha);gl.uniform3fv(program.base,g.rgb);
      const ground=g.layer==='ground';
      if(ground){const gm=cam.slice();for(let i=0;i<4;i++)gm[12+i]+=cam[4+i]*groundY;
        gl.uniformMatrix4fv(program.camera,false,gm);
        const lm=lp.slice();for(let i=0;i<4;i++)lm[12+i]+=lp[4+i]*groundY;gl.uniformMatrix4fv(program.lightSpace,false,lm);
        gl.uniform1f(program.groundY,all?-1:1);}
      gl.bindVertexArray(g.vao);gl.drawArrays(gl.TRIANGLES,0,g.count);
      if(ground){gl.uniformMatrix4fv(program.camera,false,cam);gl.uniformMatrix4fv(program.lightSpace,false,lp);}
    }
    for(const g of objects)if(g.alpha===1)renderGroup(g);
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
    // Draw glazing behind the balcony guard before the guard itself.
    for(const type of ['glass','railGlass'])for(const g of objects)if(g.mat===type)renderGroup(g);
    gl.depthMask(true);gl.disable(gl.BLEND);gl.bindVertexArray(null);
    const tags=$('.tags');tags.replaceChildren();
    if(!all&&showNames){const f=mode==='one'?0:1;
      for(const [x,y,name] of house.labels[f]){const p=house.world([x,y,f?4.02:.63]);
        const at=i=>cam[i]*p[0]+cam[i+4]*p[1]+cam[i+8]*p[2]+cam[i+12];
        const el=document.createElement('span');el.className='tag';el.textContent=name;el.style.left=(at(0)+1)*w/2+'px';el.style.top=(1-at(1))*h/2+'px';tags.append(el);}
    }
    canvas.dataset.ready='true';
  }
  let available=!!gl;
  if(available){try{init();}catch(e){console.error(e);available=false;}}
  const redraw=()=>{if(!frame&&available)frame=requestAnimationFrame(draw)};
  function applyPreset(p){
    const shot=viewpoints[p],all=mode==='all',two=mode==='two';
    preset=p;zoom=1;
    let title;
    if(shot){
      const dir=unit(sub(shot.at,shot.eye));yaw=Math.atan2(dir[0],dir[2]);pitch=Math.asin(dir[1]);title=shot.title;
    }else{[title,yaw,pitch]=presets[p];}
    stage.classList.toggle('onsite',!!shot);
    document.querySelectorAll('[data-view]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.view===p));
    $('#viewTitle').textContent=(mode==='all'?'':mode==='one'?'一楼 · ':'二楼 · ')+title;
    $('#measure').textContent=shot?'站姿视高 1.60 m':all?'11.70 × 10.00 m':two?'楼面 +3.45 m':'楼面 ±0.00 m';
    $('#detail').textContent=shot?shot.detail:all?'三开间　｜　中央檐口 +7.45 m':two?'三卧室　｜　内凹阳台 3.90 × 1.65 m':'两卧室　｜　门厅内退 0.60 m';
    $('#source').textContent=shot?'塘岸与远景为示意':all?'A-05 / A-06　四向立面':two?'A-02 / A-03　二楼布置':'A-01 / A-03　一楼布置';
    $('#hint').textContent=!available?'点选位置或楼层可切换预览':shot?'拖动环顾 · 滚轮或双指缩放':'拖动旋转 · 滚轮或双指缩放';
    if(!available)$('#backup').src=shot?shot.image:{all:'北侧透视.png',one:'一楼剖视.png',two:'二楼剖视.png'}[mode];
    const hash=shot?'#'+p:'';
    if(location.hash!==hash)history.replaceState(null,'',location.href.split('#')[0]+hash);
    angles.value=p;redraw();
  }
  function switchMode(m,initial){
    mode=m;const all=m==='all';
    document.querySelectorAll('[data-mode]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.mode===m));
    angles.replaceChildren();
    for(const k of all?['perspective',...Object.keys(viewpoints),'north','east','south','west','roof']:['cut','plan']){
      const opt=new Option(viewpoints[k]?.title||presets[k][0],k);angles.add(opt);}
    const free=new Option('自由视角','free');free.hidden=true;angles.add(free);
    $('#labels').hidden=all;
    $('.views').hidden=!all;
    applyPreset(initial||(all?'perspective':'cut'));
    if(!available){$('#backup').hidden=false;
      $('.controls').hidden=true;$('.controls').style.display='none';$('#failure').hidden=false;}
  }
  document.querySelectorAll('[data-mode]').forEach(el=>el.onclick=()=>switchMode(el.dataset.mode));
  document.querySelectorAll('[data-view]').forEach(el=>el.onclick=()=>applyPreset(el.dataset.view));
  angles.onchange=()=>applyPreset(angles.value);$('#reset').onclick=()=>applyPreset(preset!=='free'?preset:mode==='all'?'perspective':'cut');
  $('#labels').onclick=()=>{showNames=!showNames;$('#labels').setAttribute('aria-pressed',showNames);redraw();};
  function magnify(f){zoom=Math.max(.55,Math.min(3.6,zoom*f));redraw();}
  $('#plus').onclick=()=>magnify(1.16);$('#minus').onclick=()=>magnify(1/1.16);
  function rotate(dx,dy){
    if(viewpoints[preset]){yaw+=dx*.004;pitch=Math.max(-1.4,Math.min(1.4,pitch+dy*.004));redraw();return;}
    yaw-=dx*.008; pitch=Math.max(0,Math.min(Math.PI/2-.0001,pitch+dy*.006));
    document.querySelectorAll('[data-view]').forEach(el=>el.setAttribute('aria-pressed','false'));
    preset='free';angles.value='free';$('#viewTitle').textContent=(mode==='all'?'':mode==='one'?'一楼 · ':'二楼 · ')+'自由视角';redraw();}
  const pointers=new Map();
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);};
  canvas.onpointermove=e=>{
    if(!pointers.has(e.pointerId))return;const old=pointers.get(e.pointerId),next=[e.clientX,e.clientY];
    if(pointers.size===2){const other=[...pointers.entries()].find(([id])=>id!==e.pointerId)[1];
      const before=Math.hypot(...sub(old,other)),after=Math.hypot(...sub(next,other));if(before>2)magnify(after/before);
    }else if(pointers.size===1)rotate(next[0]-old[0],next[1]-old[1]);pointers.set(e.pointerId,next);
  };
  canvas.onpointercancel=canvas.onpointerup=canvas.onlostpointercapture=e=>pointers.delete(e.pointerId);
  canvas.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(-Math.sign(e.deltaY)*.095));},{passive:false});
  canvas.onkeydown=e=>{const dirs={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,10],ArrowDown:[0,-10]};
    if(dirs[e.key]){e.preventDefault();rotate(...dirs[e.key]);}else if(e.key==='+'||e.key==='=')magnify(1.12);else if(e.key==='-')magnify(1/1.12);};
  function openLocation(){
    const key=location.hash.slice(1);
    switchMode('all',Object.hasOwn(viewpoints,key)?key:'perspective');
  }
  new ResizeObserver(redraw).observe(stage);window.addEventListener('hashchange',openLocation);openLocation();
})();
