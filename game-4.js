'use strict';
/* Scarlet Swing 3D — sunset city, river, bridge, web swinging. Needs three.min.js (r149). */
const V3=THREE.Vector3;
const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
let seed=1337;const rnd=(a=0,b=1)=>{seed=(seed*1664525+1013904223)>>>0;return a+(seed/4294967296)*(b-a)};

/* ---------------- renderer / scene ---------------- */
const renderer=new THREE.WebGLRenderer({canvas:$('c'),antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
const scene=new THREE.Scene();
scene.fog=new THREE.FogExp2(0xd48aa6,.0011);
const camera=new THREE.PerspectiveCamera(70,1,.5,7000);
function resize(){renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()}
addEventListener('resize',resize);resize();

const SUN=new V3(.55,.12,-.83).normalize();
const U={uTime:{value:0},uSun:{value:SUN}};

/* ---------------- shared GLSL ---------------- */
const GLSL=`
uniform float uTime;uniform vec3 uSun;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
float fbm3(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
vec3 skyBase(vec3 d){
  float h=clamp(d.y,-.2,1.);
  vec3 top=vec3(.06,.12,.78),mid=vec3(.2,.2,.88),vio=vec3(.52,.24,.82),pink=vec3(.94,.36,.66),org=vec3(1.,.62,.4),hor=vec3(1.,.78,.6);
  vec3 c=mix(hor,org,smoothstep(0.,.05,h));
  c=mix(c,pink,smoothstep(.03,.18,h));c=mix(c,vio,smoothstep(.12,.34,h));
  c=mix(c,mid,smoothstep(.28,.55,h));c=mix(c,top,smoothstep(.5,1.,h));
  float s=max(dot(d,uSun),0.);
  c+=vec3(1.,.5,.3)*pow(s,5.)*.5+vec3(1.,.78,.5)*pow(s,36.)*.7+vec3(1.,.97,.85)*pow(s,700.)*2.2;
  return c;
}
vec3 skyColor(vec3 d){
  vec3 c=skyBase(d);
  float m=smoothstep(.015,.09,d.y)*(1.-smoothstep(.5,.78,d.y));
  if(m>0.){
    vec2 uv=d.xz/(d.y+.1);
    vec2 q=vec2(uv.x*.32,uv.y*.95)+vec2(uTime*.008,0.);
    float f=fbm(q+fbm(q*1.7)*.9);
    float dens=smoothstep(.46,.64,f);
    float rim=smoothstep(.42,.54,f)*(1.-smoothstep(.54,.68,f));
    vec3 cc=mix(vec3(.98,.46,.52),vec3(.33,.13,.6),smoothstep(.48,.8,f));
    cc=mix(cc,vec3(.9,.38,.6),smoothstep(.0,.25,d.y)*.0);
    cc+=vec3(1.,.6,.3)*pow(max(dot(d,uSun),0.),3.)*.35;
    c=mix(c,cc,dens*m*.93);
    c+=vec3(1.,.55,.3)*rim*m*.4;
  }
  return c;
}
vec3 fogCol(vec3 v){
  vec3 dd=normalize(vec3(v.x,0.,v.z));float s=max(dot(dd,normalize(vec3(uSun.x,0.,uSun.z))),0.);
  return mix(vec3(.78,.46,.72),vec3(1.,.74,.56),pow(s,2.));
}
vec3 applyFog(vec3 col,vec3 wp){
  vec3 v=wp-cameraPosition;float d=length(v);
  float f=1.-exp(-pow(d*.0011,1.4));
  return mix(col,fogCol(v),clamp(f,0.,1.)*.96);
}
`;

/* ---------------- sky dome ---------------- */
const sky=new THREE.Mesh(new THREE.SphereGeometry(3500,32,20),new THREE.ShaderMaterial({
  uniforms:U,side:THREE.BackSide,depthWrite:false,fog:false,
  vertexShader:'varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:GLSL+'varying vec3 vD;void main(){gl_FragColor=vec4(skyColor(normalize(vD)),1.);}'}));
sky.renderOrder=-10;sky.frustumCulled=false;scene.add(sky);

/* ---------------- water ---------------- */
const WATER_Y=-2,RIVER=80;
const water=new THREE.Mesh(new THREE.PlaneGeometry(9000,9000),new THREE.ShaderMaterial({
  uniforms:U,
  vertexShader:'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
  fragmentShader:GLSL+`varying vec3 vW;
  float hgt(vec2 p){float t=uTime;return fbm3(p*.045+vec2(t*.03,t*.02))+.5*fbm3(p*.18-vec2(t*.05,0.))+.25*vn(p*.7+t*.3);}
  void main(){
    vec3 V=normalize(cameraPosition-vW);vec2 p=vW.xz;float e=.6;
    float h0=hgt(p),hx=hgt(p+vec2(e,0.)),hz=hgt(p+vec2(0.,e));
    vec3 n=normalize(vec3(-(hx-h0)*2.2,1.,-(hz-h0)*2.2));
    vec3 R=reflect(-V,n);R.y=abs(R.y)+.015;
    vec3 refl=skyColor(normalize(R));
    float fr=.1+.9*pow(1.-max(dot(V,n),0.),4.);
    vec3 deep=mix(vec3(.1,.09,.42),vec3(.32,.18,.58),clamp(.5+.5*n.x,0.,1.));
    vec3 col=mix(deep,refl,fr);
    gl_FragColor=vec4(applyFog(col,vW),1.);
  }`}));
water.rotation.x=-Math.PI/2;water.position.y=WATER_Y;water.frustumCulled=false;scene.add(water);

/* ---------------- ground (banks) ---------------- */
const groundMat=new THREE.ShaderMaterial({uniforms:U,
  vertexShader:'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
  fragmentShader:GLSL+`varying vec3 vW;void main(){
    vec3 col=vec3(.16,.13,.3);
    float px=abs(fract(vW.x/56.+.5)-.5)*56.,pz=abs(fract(vW.z/56.)-.5)*56.;
    float line=(1.-smoothstep(.0,.35,px))*step(8.,mod(vW.z,10.))+(1.-smoothstep(.0,.35,pz))*step(8.,mod(vW.x,10.));
    col+=vec3(.9,.7,.3)*line*.25;
    col+=vec3(1.,.55,.4)*.12*h21(floor(vW.xz*.25));
    gl_FragColor=vec4(applyFog(col,vW),1.);}`});
for(const sgn of [-1,1]){
  const g=new THREE.Mesh(new THREE.PlaneGeometry(1600,3600),groundMat);
  g.rotation.x=-Math.PI/2;g.position.set(sgn*(RIVER+800),0,0);scene.add(g);
}

/* ---------------- lights (hero / bridge use standard materials) ---------------- */
const sunLight=new THREE.DirectionalLight(0xffa070,1.15);sunLight.position.copy(SUN).multiplyScalar(100);scene.add(sunLight);
scene.add(new THREE.HemisphereLight(0x8a7cff,0xe08a8a,.9));

/* ---------------- city ---------------- */
const boxes=[]; // colliders {x0,x1,y0,y1,z0,z1}
const inst=[];  // render instances {x,y,z,sx,sy,sz,r,g,b,solid}
function addBox(cx,y0,cz,w,h,d,col,solid){
  boxes.push({x0:cx-w/2,x1:cx+w/2,y0,y1:y0+h,z0:cz-d/2,z1:cz+d/2});
  inst.push({x:cx,y:y0+h/2,z:cz,sx:w,sy:h,sz:d,c:col,solid:solid?1:0});
}
const WALLS=[[.58,.3,.34],[.82,.64,.5],[.3,.42,.8],[.46,.3,.74],[.5,.52,.7],[.7,.4,.5],[.35,.5,.75]];
function building(cx,cz,w,d,h,hand){
  const col=WALLS[(rnd(0,WALLS.length))|0].map(v=>clamp(v+rnd(-.06,.06),0,1));
  addBox(cx,0,cz,w,h,d,col,0);let top=h,tw=w,td=d;
  if(rnd()<.6){tw*=.72;td*=.72;const h2=h*rnd(.2,.5);addBox(cx,top,cz,tw,h2,td,col,0);top+=h2}
  if(rnd()<.35){tw*=.6;td*=.6;const h3=h*rnd(.1,.25);addBox(cx,top,cz,tw,h3,td,col,0);top+=h3}
  if(rnd()<.18&&h>90){const sp=rnd(14,30);addBox(cx,top,cz,2.2,sp,2.2,[.8,.7,.8],1);top+=sp}
  const n=(rnd(0,3))|0;
  for(let i=0;i<n;i++){const a=rnd(3,7),b=rnd(2,4);addBox(cx+rnd(-tw/2+4,tw/2-4),top,cz+rnd(-td/2+4,td/2-4),a,b,rnd(3,7),[.55,.5,.6],1)}
  return top;
}
const PITCH=56,BRIDGE_Z=-224;
for(const sgn of [-1,1])for(let k=0;k<14;k++){
  const cx=sgn*(RIVER+4+PITCH/2+k*PITCH);
  for(let j=0;j<55;j++){
    const cz=-1512+j*PITCH;
    if(Math.abs(cz-BRIDGE_Z)<30)continue;
    if(sgn<0&&k===0&&cz===-112)continue; // start tower
    const far=k/14,mid=Math.max(0,1-Math.abs(cz)/900);
    const base=16+Math.pow(rnd(),2.8)*105*(.5+mid*1.0)*(k<2?(sgn>0?.3:.55):1)*(1+(k>=3&&k<9?.8:0)+(k>9?.4:0));
    if(rnd()<.35){
      const w=rnd(18,24),d=rnd(28,40);
      building(cx-w/2-3,cz+rnd(-4,4),w,d,base*rnd(.7,1.2));
      building(cx+w/2+3,cz+rnd(-4,4),w,d,base*rnd(.7,1.2));
    }else building(cx+rnd(-3,3),cz+rnd(-3,3),rnd(30,42),rnd(30,42),base);
  }
}
// start tower (left bank, facing the river)
const START_TOP=building(-112,-112,40,40,125);
const START=new V3(-100,START_TOP+1.2,-112);

/* building shader (instanced) */
{
  const n=inst.length,geo=new THREE.BoxGeometry(1,1,1);
  const ig=new THREE.InstancedBufferGeometry().copy(geo);
  const mats=new Float32Array(n*16),col=new Float32Array(n*4);
  const m=new THREE.Matrix4();
  inst.forEach((b,i)=>{m.makeScale(b.sx,b.sy,b.sz);m.setPosition(b.x,b.y,b.z);m.toArray(mats,i*16);col.set([b.c[0],b.c[1],b.c[2],b.solid],i*4)});
  const mesh=new THREE.InstancedMesh(geo,new THREE.ShaderMaterial({uniforms:U,
    vertexShader:`attribute vec4 iCol;varying vec3 vW,vN;varying vec4 vC;
      void main(){vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vW=w.xyz;vN=normal;vC=iCol;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:GLSL+`varying vec3 vW,vN;varying vec4 vC;
      void main(){
        vec3 n=normalize(vN),V=normalize(cameraPosition-vW);
        vec3 amb=mix(vec3(.34,.28,.56),vec3(.95,.7,.92),smoothstep(-.2,1.,n.y));
        float sf=max(dot(n,uSun),0.);
        vec3 lightc=amb+vec3(1.,.62,.4)*sf*1.15;
        vec3 base=vC.rgb;vec3 col;
        if(n.y>.5){
          float rh=h21(vec2(floor(vC.r*97.+vC.g*53.),floor(vC.b*71.)));
          vec3 roof=rh<.25?vec3(.92,.56,.5):rh<.5?vec3(.42,.5,.85):rh<.75?vec3(.82,.66,.52):vec3(.6,.48,.78);
          col=mix(base,roof,.75)*lightc;
          vec2 g=abs(fract(vW.xz/4.)-.5);col*=.92+.08*step(.46,max(g.x,g.y));
        }else{
          float ao=.5+.5*smoothstep(0.,60.,vW.y);
          col=base*lightc*ao;
          if(vC.w<.5){
            vec2 uv=vec2(abs(n.x)>.5?vW.z:vW.x,vW.y);
            vec2 cell=floor(uv/vec2(3.4,4.2)),f=fract(uv/vec2(3.4,4.2));
            float win=step(.16,f.x)*step(f.x,.84)*step(.2,f.y)*step(f.y,.82);
            float hc=h21(cell+vC.r*31.);
            vec3 R=reflect(-V,n);R.y=abs(R.y);
            vec3 glass=mix(vec3(.18,.28,.7),skyBase(normalize(R)),.55)*(.65+.7*hc);
            if(hc>.78)glass=vec3(1.,.82,.5)*.95;
            col=mix(col,glass,win*.9);
          }
        }
        gl_FragColor=vec4(applyFog(col,vW),1.);
      }`}),n);
  mesh.instanceMatrix.array.set(mats);mesh.instanceMatrix.needsUpdate=true;
  mesh.geometry.setAttribute('iCol',new THREE.InstancedBufferAttribute(col,4));
  mesh.frustumCulled=false;scene.add(mesh);
}

/* ---------------- bridge ---------------- */
const stone=new THREE.MeshLambertMaterial({color:0xc79a86});
const steel=new THREE.MeshLambertMaterial({color:0x9a7aa8});
const deckMat=new THREE.MeshLambertMaterial({color:0xd8b08a});
const road=new THREE.MeshBasicMaterial({color:0x2c2147});
const glow=new THREE.MeshBasicMaterial({color:0xffb867});
function bx(mat,cx,cy,cz,w,h,d,collide){
  const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(cx,cy,cz);scene.add(m);
  if(collide)boxes.push({x0:cx-w/2,x1:cx+w/2,y0:cy-h/2,y1:cy+h/2,z0:cz-d/2,z1:cz+d/2});return m;
}
{
  const DZ=BRIDGE_Z,DECK=34,TOWER=124,TX=64,HALF=430;
  bx(deckMat,0,DECK-1.5,DZ,HALF*2,3,26,true);
  bx(road,0,DECK+.05,DZ,HALF*2,.2,21,false);
  for(const s of [-1,1]){bx(glow,0,DECK+.3,DZ+s*10.5,HALF*2,.5,.6,false);bx(steel,0,DECK+2.4,DZ+s*13,HALF*2,4.4,.6,false)}
  bx(glow,0,DECK+.25,DZ,HALF*2,.4,.4,false);
  // towers: two legs, cross beams, arches
  for(const sx of [-1,1]){
    const x=sx*TX;
    for(const s of [-1,1]){bx(stone,x,TOWER/2-6,DZ+s*9,10,TOWER+12,8,true)}
    bx(stone,x,TOWER+2,DZ,10,6,26,false);bx(stone,x,TOWER-34,DZ,10,5,26,false);bx(stone,x,DECK+30,DZ,10,5,26,false);
    for(let i=0;i<9;i++){const u=(i-4)/4,ay=DECK+55+Math.sqrt(Math.max(0,1-u*u))*20;bx(stone,x,ay,DZ+u*9.2,10,3.5,3.2,false)}
    boxes.push({x0:x-5,x1:x+5,y0:0,y1:TOWER+4,z0:DZ-13,z1:DZ+13});
  }
  // piers for the approaches
  for(const sx of [-1,1])for(let x=TX+40;x<HALF;x+=46){bx(stone,sx*x,(DECK-3)/2,DZ,6,DECK-3,10,true)}
  // main cables + hangers + stays
  const cableMat=new THREE.MeshBasicMaterial({color:0xd7b0c8});
  const hang=[];
  for(const s of [-1,1]){
    const z=DZ+s*12.5,pts=[];
    pts.push(new V3(-HALF,DECK+4,z));
    for(let x=-TX;x<=TX;x+=8)pts.push(new V3(x,DECK+22+(TOWER-DECK-16)*Math.pow(x/TX,2),z));
    pts.push(new V3(HALF,DECK+4,z));
    // side spans (straight, slight sag) are built by sampling between tower top and anchors
    const all=[];
    for(let i=0;i<=24;i++){const u=i/24,x=-HALF+(HALF-TX)*u;all.push(new V3(x,DECK+4+(TOWER-DECK-4+2)*Math.pow(u,1.6)+.0,z))}
    for(let x=-TX+8;x<TX;x+=8)all.push(new V3(x,DECK+22+(TOWER-DECK-16)*Math.pow(x/TX,2),z));
    for(let i=0;i<=24;i++){const u=i/24,x=TX+(HALF-TX)*u;all.push(new V3(x,DECK+4+(TOWER-DECK-4+2)*Math.pow(1-u,1.6),z))}
    all.sort((a,b)=>a.x-b.x);
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(all),120,.75,6),cableMat));
    for(let x=-TX+6;x<TX-3;x+=7){const y=DECK+22+(TOWER-DECK-16)*Math.pow(x/TX,2);hang.push(x,y,z,x,DECK+1,z)}
    for(let j=1;j<=14;j++){const d=j*(HALF-TX)/16;
      hang.push(-TX,TOWER-2,z,-TX-d,DECK+4+0,z);hang.push(TX,TOWER-2,z,TX+d,DECK+4,z)}
  }
  const hg=new THREE.BufferGeometry();hg.setAttribute('position',new THREE.Float32BufferAttribute(hang,3));
  scene.add(new THREE.LineSegments(hg,new THREE.LineBasicMaterial({color:0xe8c0d0,transparent:true,opacity:.75})));
  // cars
  var cars=new THREE.InstancedMesh(new THREE.BoxGeometry(3.6,1.4,1.7),new THREE.MeshBasicMaterial({color:0xffffff}),90);
  var carData=[];const cc=new THREE.Color();
  for(let i=0;i<90;i++){const dir=i%2?1:-1;carData.push({x:rnd(-HALF,HALF),z:DZ+dir*(3+(i%3)*2.6),v:dir*rnd(10,18)});
    cc.set(dir>0?0xfff0c0:0xff4a3a);cars.setColorAt(i,cc)}
  scene.add(cars);
  var _m=new THREE.Matrix4();
  var updateCars=dt=>{carData.forEach((c,i)=>{c.x+=c.v*dt;if(c.x>HALF)c.x=-HALF;if(c.x<-HALF)c.x=HALF;_m.makeTranslation(c.x,DECK+1,c.z);cars.setMatrixAt(i,_m)});cars.instanceMatrix.needsUpdate=true};
}

/* ---------------- hero ---------------- */
const hero=new THREE.Group(),body=new THREE.Group();hero.add(body);scene.add(hero);
const suit=new THREE.MeshLambertMaterial({color:0x1a1c46,emissive:0x0a1030}),red=new THREE.MeshLambertMaterial({color:0xe01c2e,emissive:0x400008}),
  black=new THREE.MeshLambertMaterial({color:0x0c0c18}),eye=new THREE.MeshBasicMaterial({color:0xcfefff}),cyanM=new THREE.MeshBasicMaterial({color:0x40d8ff});
function part(geo,mat,x,y,z,parent){const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);(parent||body).add(m);return m}
const torso=part(new THREE.CapsuleGeometry(.27,.42,4,10),suit,0,.12,0);torso.scale.z=.72;
part(new THREE.TorusGeometry(.25,.1,8,16),red,0,.5,0).rotation.x=Math.PI/2;
const hood=part(new THREE.SphereGeometry(.27,12,8,0,Math.PI*2,0,Math.PI*.55),red,0,.52,-.07);hood.rotation.x=-.5;hood.scale.set(1.05,.8,.9);
part(new THREE.BoxGeometry(.08,.3,.02),cyanM,0,.18,.2);
const head=part(new THREE.SphereGeometry(.2,14,12),black,0,.78,.0);
part(new THREE.SphereGeometry(.205,14,10,0,Math.PI*2,0,Math.PI*.42),new THREE.MeshLambertMaterial({color:0x2a1608}),0,.8,-.01);
for(const s of [-1,1]){const e=part(new THREE.SphereGeometry(.05,8,6),eye,s*.075,.78,.17);e.scale.set(1.3,.6,.5)}
function limb(x,y,len,r,mat,tip){
  const piv=new THREE.Group();piv.position.set(x,y,0);body.add(piv);
  part(new THREE.CapsuleGeometry(r,len,4,8),mat,0,-len/2-r*.6,0,piv);
  if(tip){const t=part(tip.g,tip.m,0,-len-r*1.2,tip.z||0,piv);t.name='tip'}
  return piv;
}
const armL=limb(-.37,.42,.46,.085,suit,{g:new THREE.SphereGeometry(.09,8,6),m:cyanM}),armR=limb(.37,.42,.46,.085,suit,{g:new THREE.SphereGeometry(.09,8,6),m:cyanM});
const legL=limb(-.14,-.2,.5,.115,suit,{g:new THREE.BoxGeometry(.2,.14,.36),m:red,z:.06}),legR=limb(.14,-.2,.5,.115,suit,{g:new THREE.BoxGeometry(.2,.14,.36),m:red,z:.06});
hero.visible=false;

/* ---------------- web visuals (silk strands + wall splats) ---------------- */
const SEG=22,STR=3;
const strandGeo=new THREE.CylinderGeometry(1,1,1,5);
const strands=new THREE.InstancedMesh(strandGeo,new THREE.MeshBasicMaterial({color:0xf6fcff,fog:false}),SEG*STR);
const glowM=new THREE.InstancedMesh(strandGeo,new THREE.MeshBasicMaterial({color:0xa8e4ff,transparent:true,opacity:.2,depthWrite:false,fog:false}),SEG);
strands.frustumCulled=glowM.frustumCulled=false;strands.visible=glowM.visible=false;scene.add(strands,glowM);
const _mt=new THREE.Matrix4(),_qq=new THREE.Quaternion(),_sc=new V3(),_dr=new V3(),_md=new V3(),_UP=new V3(0,1,0);
function setSeg(mesh,i,a,b,r){
  _dr.copy(b).sub(a);const len=_dr.length();
  if(len<1e-4){_sc.set(0,0,0)}else{_dr.multiplyScalar(1/len);_qq.setFromUnitVectors(_UP,_dr);_sc.set(r,len,r)}
  _md.copy(a).add(b).multiplyScalar(.5);_mt.compose(_md,_qq,_sc);mesh.setMatrixAt(i,_mt);
}
function webTex(){
  const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');g.translate(128,128);g.lineCap='round';
  const N=11,ang=[];for(let i=0;i<N;i++)ang.push(i/N*Math.PI*2+(Math.random()-.5)*.18);
  g.strokeStyle='rgba(255,255,255,.95)';g.lineWidth=2.4;
  for(const a of ang){g.beginPath();g.moveTo(0,0);g.lineTo(Math.cos(a)*120,Math.sin(a)*120);g.stroke()}
  g.lineWidth=1.5;g.strokeStyle='rgba(235,248,255,.85)';
  for(let r=14;r<118;r+=r<50?11:15){
    g.beginPath();
    for(let i=0;i<=N;i++){
      const a=ang[i%N]+(i===N?Math.PI*2:0),px=Math.cos(a)*r,py=Math.sin(a)*r;
      if(i===0){g.moveTo(px,py);continue}
      const pa=ang[i-1],m=(pa+a)/2,cr=r*.8;g.quadraticCurveTo(Math.cos(m)*cr,Math.sin(m)*cr,px,py);
    }
    g.stroke();
  }
  const t=new THREE.CanvasTexture(c);return t;
}
const WEBTEX=webTex(),splats=[];
function makeSplat(p,n){
  const m=new THREE.Mesh(new THREE.PlaneGeometry(7,7),new THREE.MeshBasicMaterial({map:WEBTEX,transparent:true,depthWrite:false,side:THREE.DoubleSide,fog:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}));
  m.position.copy(p).addScaledVector(n,.09);
  m.quaternion.setFromUnitVectors(new V3(0,0,1),n);m.rotateZ(Math.random()*6.28);m.scale.setScalar(.2);scene.add(m);
  const sp={mesh:m,age:0,grow:0};splats.push(sp);
  while(splats.length>16){const o=splats.shift();scene.remove(o.mesh);o.mesh.material.dispose()}
  return sp;
}

/* ---------------- speed streaks ---------------- */
const NS=140,streakPos=new Float32Array(NS*6),streakSeed=[];
for(let i=0;i<NS;i++)streakSeed.push(new V3(rnd(-1,1),rnd(-1,1),rnd(-1,1)).normalize().multiplyScalar(rnd(10,48)));
const streakGeo=new THREE.BufferGeometry();streakGeo.setAttribute('position',new THREE.BufferAttribute(streakPos,3));
const streakMat=new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:0,fog:false,depthWrite:false});
const streaks=new THREE.LineSegments(streakGeo,streakMat);streaks.frustumCulled=false;scene.add(streaks);
const streakWorld=streakSeed.map(v=>v.clone());let streakInit=false;

/* ---------------- input ---------------- */
const keys={};let yaw=Math.PI/2+.45,pitch=.12,locked=false,mouseWeb=false,state='menu';
const GAMEKEYS=['KeyW','KeyA','KeyS','KeyD','Space','ShiftLeft','ShiftRight','KeyF','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyC'];
addEventListener('keydown',e=>{if(GAMEKEYS.includes(e.code))e.preventDefault();if(!keys[e.code]&&e.code==='Space')jumpPressed=true;keys[e.code]=true});
addEventListener('keyup',e=>{keys[e.code]=false});
addEventListener('blur',()=>{for(const k in keys)keys[k]=false;mouseWeb=false});
let jumpPressed=false,dragging=false,hangPressed=false;
addEventListener('keydown',e=>{if(e.code==='KeyC'&&!e.repeat)hangPressed=true});
const cvs=$('c');
cvs.addEventListener('mousedown',e=>{if(state!=='play')return;if(e.button===2){dragging=true}else mouseWeb=true});
addEventListener('mouseup',e=>{if(e.button===2)dragging=false;else mouseWeb=false});
cvs.addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('mousemove',e=>{if(state!=='play')return;if(locked||dragging){yaw+=e.movementX*.0022;pitch=clamp(pitch-e.movementY*.0022,-1.5,1.5)}});
document.addEventListener('pointerlockchange',()=>{locked=document.pointerLockElement===cvs;if(!locked&&state==='play')pause()});
const webKey=()=>mouseWeb||keys.ShiftLeft||keys.ShiftRight||keys.KeyF;

/* ---------------- physics ---------------- */
const R=.9,G=36;
const P={chain:false,pos:START.clone(),vel:new V3(),grounded:false,web:null,climb:null,hang:false,climbSpeed:0,safe:START.clone(),heading:0,anim:0,swingBlend:0};
let flashT=0,best=0,topSpeed=0;
try{best=+localStorage.getItem('scarletBest3d')||0}catch(e){}
$('best').textContent=best;
function forwardVec(y,p){return new V3(Math.sin(y)*Math.cos(p),Math.sin(p),-Math.cos(y)*Math.cos(p))}

function rayBoxes(o,d,maxT){
  let bestT=maxT,hit=null;
  for(const b of boxes){
    let t0=0,t1=bestT,ok=true;
    for(let a=0;a<3;a++){
      const oo=a===0?o.x:a===1?o.y:o.z,dd=a===0?d.x:a===1?d.y:d.z,lo=a===0?b.x0:a===1?b.y0:b.z0,hi=a===0?b.x1:a===1?b.y1:b.z1;
      if(Math.abs(dd)<1e-8){if(oo<lo||oo>hi){ok=false;break}}
      else{let ta=(lo-oo)/dd,tb=(hi-oo)/dd;if(ta>tb){const s=ta;ta=tb;tb=s}t0=Math.max(t0,ta);t1=Math.min(t1,tb);if(t0>t1){ok=false;break}}
    }
    if(ok&&t0<bestT&&t0>0){bestT=t0;hit=b}
  }
  return hit?{t:bestT,box:hit}:null;
}
const _o=new V3(),_d=new V3();
function hitNormal(p,b){
  const d=[[Math.abs(p.x-b.x0),-1,0,0],[Math.abs(p.x-b.x1),1,0,0],[Math.abs(p.y-b.y0),0,-1,0],[Math.abs(p.y-b.y1),0,1,0],[Math.abs(p.z-b.z0),0,0,-1],[Math.abs(p.z-b.z1),0,0,1]];
  d.sort((u,v)=>u[0]-v[0]);return new V3(d[0][1],d[0][2],d[0][3]);
}
const TRIES=[];for(let b=-.04;b<=.62;b+=.11)for(let a=-.48;a<=.48;a+=.12)TRIES.push([a,b]);
const QUICK=TRIES.filter(t=>Math.abs(t[0])<.25&&t[1]<.4);
function findAnchor(quick){
  camera.getWorldDirection(_d);const o=camera.position;
  const right=new V3().crossVectors(_d,camera.up).normalize(),up=new V3().crossVectors(right,_d).normalize();
  const fh=new V3(_d.x,0,_d.z).normalize(),vh=new V3(P.vel.x,0,P.vel.z);const vs=vh.length();if(vs>4)vh.multiplyScalar(1/vs);
  let best=null,bs=1e9;
  for(const [ox,oy] of (quick?QUICK:TRIES)){
    const dir=_d.clone().addScaledVector(right,ox).addScaledVector(up,oy).normalize();
    const h=rayBoxes(o,dir,340);if(!h)continue;
    const p=o.clone().addScaledVector(dir,h.t),to=p.clone().sub(P.pos),dist=to.length();
    if(p.y<P.pos.y+6||dist<10||dist>270)continue;
    const ahead=(to.x*fh.x+to.z*fh.z)/dist;if(ahead<.05)continue;
    let sc=Math.hypot(ox,oy*1.1)+Math.abs(dist-95)*.0016-ahead*.25;
    if(vs>4)sc-=((to.x*vh.x+to.z*vh.z)/dist)*.18;
    if(sc<bs){bs=sc;best={p,n:hitNormal(p,h.box)}}
  }
  return best;
}
function attach(){
  const f=findAnchor();
  if(!f){flash('NO ANCHOR!');return}
  P.climb=null;P.chain=false;
  P.web={a:f.p,n:f.n,L:Math.max(8,f.p.distanceTo(P.pos)),t:0,vib:.45,splat:makeSplat(f.p,f.n)};
}
function detach(boost){
  if(!P.web)return;P.web=null;P.hang=false;
  if(boost){P.vel.multiplyScalar(1.12);if(P.vel.y>0)P.vel.y+=3}
}
function step(dt){
  const fwd=forwardVec(yaw,0),rgt=new V3(-fwd.z,0,fwd.x);
  const wish=new V3();
  if(keys.KeyW)wish.add(fwd);if(keys.KeyS)wish.sub(fwd);if(keys.KeyD)wish.add(rgt);if(keys.KeyA)wish.sub(rgt);
  if(wish.lengthSq()>0)wish.normalize();
  if(P.climb){
    const c=P.climb,up=new V3(0,1,0),r=new V3().crossVectors(c.n.clone().negate(),up);
    const vv=(keys.KeyW?1:0)-(keys.KeyS?1:0),hh=(keys.KeyD?1:0)-(keys.KeyA?1:0);
    P.vel.set(0,0,0).addScaledVector(up,vv*9).addScaledVector(r,hh*6.5).addScaledVector(c.n,-4);
    P.climbSpeed=Math.hypot(vv*9,hh*6.5);
    if(jumpPressed){P.vel.copy(c.n).multiplyScalar(12).add(new V3(0,10,0));P.climb=null;flash('LEAP!')}
  }else{
  if(P.grounded){
      const tv=wish.clone().multiplyScalar(15),a=Math.min(1,dt*10);
      P.vel.x+=(tv.x-P.vel.x)*a;P.vel.z+=(tv.z-P.vel.z)*a;
      if(jumpPressed&&dt>0){P.vel.y=15;P.grounded=false}
    }else{
      P.vel.addScaledVector(wish,(P.web?26:12)*dt);
    }
    P.vel.y-=G*dt;
  }
  if(P.web){
    const w=P.web,d=P.pos.clone().sub(w.a),dist=d.length();
    if(P.hang){
      P.vel.multiplyScalar(Math.max(0,1-dt*1.6));
      w.L=clamp(w.L+((keys.KeyS?1:0)-(keys.KeyW?1:0))*8*dt,5,160);
    }else{
      if(keys.KeyW){const s=P.vel.length();if(s>1)P.vel.addScaledVector(P.vel,9*dt/s)}
      w.L=Math.max(7,w.L-(keys.KeyS?-14:2)*dt);
      if(dist>w.L*.97){const nn=d.clone().multiplyScalar(1/dist);P.vel.addScaledVector(nn,-11*dt);
        if(P.vel.y<-2&&P.vel.length()<55)P.vel.multiplyScalar(1+.3*dt)}
    }
    if(dist>w.L){const n=d.multiplyScalar(1/dist);P.pos.copy(w.a).addScaledVector(n,w.L);const vr=P.vel.dot(n);if(vr>0)P.vel.addScaledVector(n,-vr)}
  }
  const sp=P.vel.length();if(sp>110)P.vel.multiplyScalar(110/sp);
  P.pos.addScaledVector(P.vel,dt);
  P.grounded=false;let wallC=null;
  // collisions
  for(const b of boxes){
    if(P.pos.x<b.x0-R||P.pos.x>b.x1+R||P.pos.y<b.y0-R||P.pos.y>b.y1+R||P.pos.z<b.z0-R||P.pos.z>b.z1+R)continue;
    const cx=clamp(P.pos.x,b.x0,b.x1),cy=clamp(P.pos.y,b.y0,b.y1),cz=clamp(P.pos.z,b.z0,b.z1);
    let dx=P.pos.x-cx,dy=P.pos.y-cy,dz=P.pos.z-cz;const d2=dx*dx+dy*dy+dz*dz;
    if(d2>=R*R)continue;
    let nx,ny,nz;
    if(d2>1e-8){const d=Math.sqrt(d2);nx=dx/d;ny=dy/d;nz=dz/d;P.pos.x+=nx*(R-d);P.pos.y+=ny*(R-d);P.pos.z+=nz*(R-d)}
    else{ // center inside box: push out the shortest way
      const c=[P.pos.x-b.x0,b.x1-P.pos.x,P.pos.y-b.y0,b.y1-P.pos.y,P.pos.z-b.z0,b.z1-P.pos.z];let mi=0;for(let i=1;i<6;i++)if(c[i]<c[mi])mi=i;
      nx=ny=nz=0;if(mi===0){nx=-1;P.pos.x=b.x0-R}else if(mi===1){nx=1;P.pos.x=b.x1+R}else if(mi===2){ny=-1;P.pos.y=b.y0-R}else if(mi===3){ny=1;P.pos.y=b.y1+R}else if(mi===4){nz=-1;P.pos.z=b.z0-R}else{nz=1;P.pos.z=b.z1+R}
    }
    const vn=P.vel.x*nx+P.vel.y*ny+P.vel.z*nz;
    if(vn<0){P.vel.x-=nx*vn;P.vel.y-=ny*vn;P.vel.z-=nz*vn}
    if(Math.abs(ny)<.35&&nx*nx+nz*nz>.5)wallC={n:new V3(nx,0,nz).normalize(),box:b};
    if(ny>.6){P.grounded=true;if(b.y1>6&&P.pos.y>b.y1)P.safe.copy(P.pos)}
  }
  // street level on the banks
  if(Math.abs(P.pos.x)>=RIVER&&P.pos.y<R){P.pos.y=R;if(P.vel.y<0)P.vel.y=0;P.grounded=true}
  if(P.web&&!P.hang){
    const dd=P.pos.clone().sub(P.web.a),dl=dd.length(),ang=Math.acos(clamp(-dd.y/dl,-1,1));
    if(ang>1.3&&P.vel.y>0&&P.web.t>.4){const keep=webKey();detach(true);flash('LAUNCH!');if(keep)P.chain=true}
  }
  // climbing: stick to walls, mantle over the top
  if(P.climb){
    if(wallC){P.climb.n.copy(wallC.n);P.climb.lost=0}
    else{P.climb.lost+=dt;
      if(P.climb.lost>.03){if(keys.KeyW){P.vel.copy(P.climb.n).multiplyScalar(-6).add(new V3(0,6,0));flash('MANTLE!')}P.climb=null}}
    if(P.climb&&P.grounded&&keys.KeyS&&!keys.KeyW)P.climb=null;
  }else if(wallC&&keys.KeyW&&!P.hang&&wallC.box.y1-P.pos.y>5){
    const f=forwardVec(yaw,0);
    if(f.dot(wallC.n)<-.25){P.climb={n:wallC.n.clone(),box:wallC.box,lost:0};if(P.web){P.web=null}P.vel.set(0,0,0);flash('CLING!')}
  }
  if(P.grounded&&P.web&&P.vel.y<=0.01&&!webKey()&&!P.hang)P.web=null;
  if(!P.web)P.hang=false;
  // fell in the river
  if(P.pos.y<WATER_Y+R*.6){respawn('SPLASH!')}
  if(Math.abs(P.pos.z)>1500||Math.abs(P.pos.x)>1000)respawn('TOO FAR!');
}
function respawn(msg){P.climb=null;P.hang=false;P.pos.copy(P.safe);P.pos.y+=1;P.vel.set(0,0,0);P.web=null;flash(msg)}
function flash(msg){const f=$('flash');f.textContent=msg;f.style.display='block';flashT=1.1}

/* ---------------- hero pose ---------------- */
const _q=new THREE.Quaternion(),_v=new V3(),DOWN=new V3(0,-1,0);
function poseHero(dt,time){
  hero.visible=true;hero.position.copy(P.pos);
  if(P.climb)hero.position.addScaledVector(P.climb.n,-.5);
  const hv=Math.hypot(P.vel.x,P.vel.z);
  const sw=P.web?1:0;P.swingBlend+=(sw-P.swingBlend)*Math.min(1,dt*9);
  if(P.climb){P.heading=Math.atan2(-P.climb.n.x,-P.climb.n.z)}
  else if(!P.hang&&(hv>2.5||P.web)){const th=Math.atan2(P.vel.x,P.vel.z);let dh=th-P.heading;dh=Math.atan2(Math.sin(dh),Math.cos(dh));P.heading+=dh*Math.min(1,dt*(P.web?5:12))}
  hero.rotation.y=P.heading;
  const air=!P.grounded;
  let lean=air?.45:Math.min(.4,hv*.03);
  lean=lean*(1-P.swingBlend)+1.25*P.swingBlend;
  if(air&&!P.web)lean=clamp(.3+P.vel.y*-.03,-.2,1.0);
  if(P.climb)lean=.02;if(P.hang)lean=0;
  body.rotation.x+=(lean-body.rotation.x)*Math.min(1,dt*8);
  // roll toward anchor side
  let roll=0;if(P.hang)roll=Math.PI;
  if(P.web&&!P.hang){const toA=_v.copy(P.web.a).sub(P.pos);const side=toA.x*Math.cos(P.heading)-toA.z*Math.sin(P.heading);roll=clamp(side*.01,-.5,.5)}
  body.rotation.z+=(roll-body.rotation.z)*Math.min(1,dt*(P.hang?8:6));
  P.anim+=dt*(P.climb?P.climbSpeed*.5:hv*.55);
  const ph=P.anim;
  if(P.climb){
    const a=Math.sin(ph)*.4,b=Math.sin(ph+3.1)*.45;
    armL.rotation.set(-2.5+a,0,.25);armR.rotation.set(-2.5-a,0,-.25);legL.rotation.set(-.7+b,0,.2);legR.rotation.set(-.7-b,0,-.2);
  }else if(P.hang){
    const sw=Math.sin(time*1.7)*.1;
    armL.rotation.set(Math.PI-.2+sw,0,.35);armR.rotation.set(Math.PI-.2-sw,0,-.35);legL.rotation.set(.06,0,.1);legR.rotation.set(.06,0,-.1);
  }else if(P.grounded&&!P.web){
    const a=hv>1?Math.sin(ph)*.95:0;
    legL.rotation.set(a,0,0);legR.rotation.set(-a,0,0);armL.rotation.set(-a*.8,0,0);armR.rotation.set(a*.8,0,0);
  }else if(P.web){
    legL.rotation.set(-.7,0,.08);legR.rotation.set(.55,0,-.08);
    armL.rotation.set(-.4,0,.3);
    // web arm points at the anchor
    hero.updateMatrixWorld(true);
    if(!P.hang){const loc=body.worldToLocal(P.web.a.clone()).sub(armR.position).normalize();
    armR.quaternion.setFromUnitVectors(DOWN,loc);}
  }else{
    const f=Math.sin(time*5)*.08;
    legL.rotation.set(-.25+f,0,.25);legR.rotation.set(.35-f,0,-.25);
    armL.rotation.set(-.2,0,1.25);armR.rotation.set(-.2,0,-1.25);
  }
}

/* ---------------- camera ---------------- */
const camTarget=new V3(),camPos=new V3();let camInit=false;
function updateCamera(dt,menu,time){
  let y=yaw,p=pitch,dist=14;
  if(menu){y=time*.12+2.2;p=.1;dist=9}
  const sp=P.vel.length();
  camera.fov+=((68+clamp(sp-20,0,80)*.4)-camera.fov)*Math.min(1,dt*3);camera.updateProjectionMatrix();
  dist+=clamp(sp*.07,0,6);
  const f=forwardVec(y,p),right=new V3(-f.z,0,f.x).normalize();
  const tgt=P.pos.clone().add(new V3(0,1.3,0)).addScaledVector(right,menu?0:1.1);
  if(!camInit){camTarget.copy(tgt);camInit=true}
  camTarget.lerp(tgt,Math.min(1,dt*14));
  let d=dist;
  const hit=rayBoxes(camTarget,f.clone().negate(),dist+1);if(hit)d=Math.max(2.2,hit.t-1.2);
  const want=camTarget.clone().addScaledVector(f,-d);
  if(camPos.lengthSq()===0)camPos.copy(want);
  camPos.copy(want);
  camera.position.copy(camPos);camera.lookAt(camTarget.clone().addScaledVector(f,6));
  if(camera.position.y<WATER_Y+1)camera.position.y=WATER_Y+1;
}

/* ---------------- web + streak update ---------------- */
const _h=new V3(),_e=new V3(),_e1=new V3(),_e2=new V3(),_pa=[],_pb=[];
for(let i=0;i<=SEG;i++){_pa.push(new V3());_pb.push(new V3())}
function updateWeb(dt,time){
  const w=P.web;
  for(let i=splats.length-1;i>=0;i--){const sp=splats[i];
    if(w&&w.splat===sp){sp.grow=Math.min(1,sp.grow+dt*9);const k=1-(1-sp.grow)*(1-sp.grow);sp.mesh.scale.setScalar(.2+.8*k)}
    else{sp.age+=dt;sp.mesh.material.opacity=clamp(1-(sp.age-9)/7,0,1);if(sp.age>16){scene.remove(sp.mesh);sp.mesh.material.dispose();splats.splice(i,1)}}}
  strands.visible=glowM.visible=!!w;if(!w)return;
  w.t+=dt;w.vib=Math.max(0,(w.vib||0)*Math.exp(-dt*3.5));
  const tip=(P.hang?legR:armR).getObjectByName('tip');tip.updateWorldMatrix(true,false);tip.getWorldPosition(_h);
  const k=Math.min(1,w.t/.09),ease=1-(1-k)*(1-k);
  _e.copy(_h).lerp(w.a,ease);
  const dir=_dr.copy(_e).sub(_h),len=dir.length();if(len<.02){strands.visible=glowM.visible=false;return}
  dir.multiplyScalar(1/len);
  _e1.crossVectors(dir,_UP);if(_e1.lengthSq()<1e-4)_e1.set(1,0,0);_e1.normalize();_e2.crossVectors(dir,_e1);
  const cd=camera.position.distanceTo(_h.clone().lerp(w.a,.5)),sr=clamp(cd*.0014,.03,.32);
  const dist=_h.distanceTo(w.a),slack=clamp((w.L-dist)*.3,0,3)+(1-ease)*1.2;
  const taut=dist>w.L*.97?.55:1;
  for(let s=0;s<=STR;s++){ // s==STR -> glow center line
    const arr=s===STR?_pb:_pa;
    for(let i=0;i<=SEG;i++){
      const u=i/SEG,sn=Math.sin(u*Math.PI),p=arr[i];
      p.lerpVectors(_h,_e,u);p.y-=sn*slack;
      p.addScaledVector(_e1,w.vib*sn*Math.sin(time*40-u*15)*taut);
      if(s<STR){const ph=s*2.094+u*26+time*7,r=sr*2.6*sn*(1+.5*(1-taut));p.addScaledVector(_e1,Math.cos(ph)*r).addScaledVector(_e2,Math.sin(ph)*r)}
    }
    if(s<STR)for(let i=0;i<SEG;i++)setSeg(strands,s*SEG+i,_pa[i],_pa[i+1],sr);
    else for(let i=0;i<SEG;i++)setSeg(glowM,i,_pb[i],_pb[i+1],sr*5);
  }
  strands.instanceMatrix.needsUpdate=true;glowM.instanceMatrix.needsUpdate=true;
}
function updateStreaks(dt){
  const sp=P.vel.length(),a=clamp((sp-28)/45,0,.75);streakMat.opacity=a;
  if(a<=0)return;
  const vd=P.vel.clone().normalize(),L=sp*.045,c=camera.position;
  for(let i=0;i<NS;i++){
    const s=streakWorld[i];
    if(!streakInit||s.distanceTo(c)>50){ // respawn mostly ahead of travel
      const r=streakSeed[(Math.random()*NS)|0].clone();s.copy(c).add(r).addScaledVector(vd,18);
    }
    streakPos.set([s.x,s.y,s.z,s.x-vd.x*L,s.y-vd.y*L,s.z-vd.z*L],i*6);
  }
  streakInit=true;streakGeo.attributes.position.needsUpdate=true;
}

/* ---------------- flow ---------------- */
function enterMenu(paused){
  state='menu';['hudL','hudR','hint','cross','alt'].forEach(i=>$(i).classList.add('hide'));
  $('menu').classList.remove('hide');$('startBtn').textContent=paused?'RESUME!':'START!';
  if(!paused)P.pos.copy(START);
}
function pause(){mouseWeb=false;dragging=false;for(const k in keys)keys[k]=false;enterMenu(true)}
function begin(){
  state='play';$('menu').classList.add('hide');['hudL','hudR','hint','cross','alt'].forEach(i=>$(i).classList.remove('hide'));
  try{cvs.requestPointerLock()}catch(e){}
}
$('startBtn').addEventListener('click',begin);
let prevWeb=false,last=performance.now(),time=0,acc=0,lastHud=0;
function loop(now){
  requestAnimationFrame(loop);
  const dt=Math.min(.05,(now-last)/1000);last=now;time+=dt;U.uTime.value=time;
  if(window.__forceW)keys.KeyW=true;
  if(state==='play'){
    if(keys.ArrowLeft)yaw-=dt*1.9;if(keys.ArrowRight)yaw+=dt*1.9;if(keys.ArrowUp)pitch=clamp(pitch+dt*1.4,-1.5,1.5);if(keys.ArrowDown)pitch=clamp(pitch-dt*1.4,-1.5,1.5);
    const w=webKey();
    if(w&&!prevWeb)attach();
    if(hangPressed){hangPressed=false;
      if(P.hang){P.hang=false;if(!webKey())detach(false)}
      else{if(!P.web)attach();if(P.web){P.hang=true;P.climb=null;flash('HANGING')}}}
    if(!w&&prevWeb&&!P.hang)detach(true);
    if(!w)P.chain=false;
    if(P.chain&&w&&!P.web&&!P.grounded&&P.vel.y<3){P.chain=false;attach()}
    prevWeb=w;
    if(jumpPressed&&P.web&&!P.grounded){P.hang=false;detach(true)}
    const n=3;for(let i=0;i<n;i++){step(dt/n);if(i===0)jumpPressed=false}
    jumpPressed=false;
    if(flashT>0){flashT-=dt;if(flashT<=0)$('flash').style.display='none'}
    const sp=P.vel.length();topSpeed=Math.max(topSpeed,sp);
    if(now-lastHud>100){lastHud=now;$('score').textContent=Math.round(sp);$('altN').textContent=Math.max(0,Math.round(P.pos.y-R));
      if(topSpeed>best){best=Math.round(topSpeed);$('best').textContent=best;try{localStorage.setItem('scarletBest3d',best)}catch(e){}}
      document.querySelectorAll('#hint [data-st]').forEach(el=>{const st=el.dataset.st;el.classList.toggle('on',st==='climb'?!!P.climb:st==='hang'?P.hang:st==='web'?!!P.web&&!P.hang:false)});
      $('cross').classList.toggle('ok',!P.web&&!!findAnchor(true))}
  }
  if(typeof updateCars==='function')updateCars(dt);
  poseHero(dt,time);
  updateCamera(dt,state==='menu',time);
  updateWeb(dt,time);
  updateStreaks(dt);
  sky.position.copy(camera.position);
  renderer.render(scene,camera);
}
// debug/screenshot hook:  ?shot=menu|swing
{
  const q=new URLSearchParams(location.search).get('shot');
  if(q==='play'||q==='swing'){state='play';$('menu').classList.add('hide');yaw=Math.PI/2-.5;pitch=.1;
    if(q==='swing'){P.pos.set(-30,100,-150);P.vel.set(38,6,-6);P.web={a:new V3(10,170,-190),L:100,t:1}}}
}
if(new URLSearchParams(location.search).get('shot')==='climb'||new URLSearchParams(location.search).get('shot')==='climbtest'){
  state='play';$('menu').classList.add('hide');
  const tb=boxes.find(b=>Math.abs(b.x1+92)<.01&&Math.abs((b.z0+b.z1)/2+112)<.01&&b.y0===0);
  P.pos.set(-92+R-.03,40,-112);P.climb={n:new V3(1,0,0),box:tb,lost:0};yaw=-Math.PI/2+.5;pitch=.15;
  if(new URLSearchParams(location.search).get('shot')==='climbtest')window.__forceW=true;
}
if(new URLSearchParams(location.search).get('shot')==='hang'){
  state='play';$('menu').classList.add('hide');P.pos.set(-30,110,-150);P.web={a:new V3(-30,170,-150),n:new V3(0,0,1),L:60,t:1,vib:.3};P.hang=true;yaw=Math.PI/2-.9;pitch=.1;
}
if(new URLSearchParams(location.search).get('shot')==='climbtest'){
  window.__forceW=false;keys.KeyW=true;const tr=[];
  for(let f=0;f<900;f++){keys.KeyW=true;for(let i=0;i<3;i++)step(1/180);if(f%60===0)tr.push(P.pos.y.toFixed(0)+(P.climb?'C':P.grounded?'G':'A'))}
  window.__trace=tr.join(' ')+' final '+P.pos.x.toFixed(1)+','+P.pos.y.toFixed(1)+','+P.pos.z.toFixed(1)+(P.climb?' climbing':' free')+(P.grounded?' grounded':'');
  setTimeout(()=>{document.title=window.__trace},300);
}
if(new URLSearchParams(location.search).get('shot')==='web2'){
  state='play';$('menu').classList.add('hide');['hudL','hudR','hint','cross','alt'].forEach(i=>$(i).classList.remove('hide'));
  P.pos.set(-50,100,-112);yaw=-Math.PI/2+.25;pitch=.3;P.vel.set(-10,-3,0);
  camera.position.set(-36,103,-100);camera.lookAt(-90,118,-112);camera.updateMatrixWorld(true);
  attach();if(P.web)P.web.t=.2;
}
if(new URLSearchParams(location.search).get('shot')==='web'){
  state='play';$('menu').classList.add('hide');['hudL','hudR','hint','cross','alt'].forEach(i=>$(i).classList.remove('hide'));
  P.pos.copy(START);yaw=Math.PI/2+.1;pitch=.5;setTimeout(()=>{attach();P.vel.set(14,0,0)},700);
}
if(new URLSearchParams(location.search).get('shot')==='swingtest'){
  P.pos.set(-100,125,-112);P.vel.set(10,0,0);yaw=Math.PI/2;pitch=.55;
  camera.position.set(-114,128,-112);camera.lookAt(-60,170,-112);camera.updateMatrixWorld(true);
  const log=[];let nanb=false;
  P.vel.set(-8,-2,0);P.pos.set(-40,100,-112);
  for(let f=0;f<1500;f++){
    if(f%240===5||f===0){camera.position.copy(P.pos).add(new V3(14,3,0));camera.lookAt(P.pos.clone().add(new V3(-60,35,0)));camera.updateMatrixWorld(true);}
    if(f===1){attach();keys.ShiftLeft=true}
    keys.ShiftLeft=true;
    if(f%240===0)keys.ShiftLeft=true;
    if(P.web&&P.web.t<9)P.web.t+=1/60;
    const wb=webKey();
    for(let i=0;i<3;i++){step(1/180)}
    if(!P.web&&P.chain&&wb&&!P.grounded&&P.vel.y<3){P.chain=false;attach()}
    if(isNaN(P.pos.x+P.pos.y+P.pos.z))nanb=true;
    if(f%100===0)log.push(f+':'+P.pos.y.toFixed(0)+'/'+P.vel.length().toFixed(0)+(P.web?'W':'-'));
  }
  window.__trace=log.join(' ')+(nanb?' NAN!':' ok')+' last '+P.pos.x.toFixed(0)+','+P.pos.y.toFixed(0)+','+P.pos.z.toFixed(0);
  setTimeout(()=>{document.title=window.__trace},300);
}
if(new URLSearchParams(location.search).has('dbg'))setInterval(()=>{document.title='y='+P.pos.y.toFixed(1)+' climb='+(!!P.climb)+' gr='+P.grounded},200);
camera.position.set(0,50,0);
requestAnimationFrame(loop);
