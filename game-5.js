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
  }
  // piers for the approaches
  for(const sx of [-1,1])for(let x=TX+40;x<HALF;x+=46)for(const sd of [-1,1])bx(stone,sx*x,(DECK+1.4)/2,DZ+sd*14,6,DECK+1.4,2,true);
  for(const sd of [-1,1])bx(steel,0,DECK-1.55,DZ+sd*13.3,HALF*2,5.9,1.2,true);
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
  const surf=WATER_Y+.2,swimming=Math.abs(P.pos.x)<RIVER&&P.pos.y<surf+.35&&!P.climb;
  if(swimming&&!P.swim){burst(new V3(P.pos.x,WATER_Y+.4,P.pos.z),26,0xbfe8ff);flash(P.vel.y<-12?'SPLASH!':'SWIMMING!');P.vel.y*=.25;P.vel.x*=.6;P.vel.z*=.6;P.grounded=false}
  P.swim=swimming;
  if(P.climb){
    const c=P.climb,up=new V3(0,1,0),r=new V3().crossVectors(c.n.clone().negate(),up);
    const vv=(keys.KeyW?1:0)-(keys.KeyS?1:0),hh=(keys.KeyD?1:0)-(keys.KeyA?1:0);
    P.cs=(vv||hh)?Math.min(1,(P.cs||0)+dt*.9):0;
    P.vel.set(0,0,0).addScaledVector(up,vv*(14+16*P.cs)*EF).addScaledVector(r,hh*(9+6*P.cs)*EF).addScaledVector(c.n,-4);
    P.climbSpeed=Math.hypot(vv,hh*.7)*9*(1+.5*P.cs);
    if(jumpPressed){P.vel.copy(c.n).multiplyScalar(12).add(new V3(0,10,0));P.climb=null;flash('LEAP!')}
  }else if(swimming){
    const tv=wish.clone().multiplyScalar(10*EF),a=Math.min(1,dt*3);
    P.vel.x+=(tv.x-P.vel.x)*a;P.vel.z+=(tv.z-P.vel.z)*a;
    P.vel.y+=((surf-.15-P.pos.y)*30-P.vel.y*7)*dt;
    if(jumpPressed){P.vel.y=16;P.swim=false;P.pos.y+=.6}
  }else{
  if(P.grounded){
      P.run=wish.lengthSq()>0?Math.min(1,(P.run||0)+dt/7):Math.max(0,(P.run||0)-dt*2.5);
      const tv=wish.clone().multiplyScalar((15+85*Math.pow(P.run,1.25))*EF),a=Math.min(1,dt*(P.run>.3?5:10));
      P.vel.x+=(tv.x-P.vel.x)*a;P.vel.z+=(tv.z-P.vel.z)*a;
      if(jumpPressed&&dt>0){P.vel.y=15*(EF<1?.82:1);P.grounded=false}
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
      if(keys.KeyW&&EF>=1){const s=P.vel.length();if(s>1)P.vel.addScaledVector(P.vel,9*dt/s)}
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
    if(f.dot(wallC.n)<-.25){P.climb={n:wallC.n.clone(),box:wallC.box,lost:0};P.cs=0;if(P.web){P.web=null}P.vel.set(0,0,0);flash('CLING!')}
  }
  if(P.grounded&&P.web&&P.vel.y<=0.01&&!webKey()&&!P.hang)P.web=null;
  if(!P.web)P.hang=false;
  // fell in the river
  if(P.pos.y<-30){respawn('LOST IN THE RIVER!')}
  if(Math.abs(P.pos.z)>1500||Math.abs(P.pos.x)>1000)respawn('TOO FAR!');
}
function respawn(msg){P.run=0;P.climb=null;P.hang=false;P.pos.copy(P.safe);P.pos.y+=1;P.vel.set(0,0,0);P.web=null;flash(msg)}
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
  if(P.climb)lean=.02;if(P.hang)lean=0;if(P.swim&&!P.web)lean=1.45;
  body.rotation.x+=(lean-body.rotation.x)*Math.min(1,dt*8);
  // roll toward anchor side
  let roll=0;if(P.hang)roll=Math.PI;
  if(P.web&&!P.hang){const toA=_v.copy(P.web.a).sub(P.pos);const side=toA.x*Math.cos(P.heading)-toA.z*Math.sin(P.heading);roll=clamp(side*.01,-.5,.5)}
  body.rotation.z+=(roll-body.rotation.z)*Math.min(1,dt*(P.hang?8:6));
  P.anim+=dt*(P.climb?P.climbSpeed*.5:hv*.55);
  const ph=P.anim;
  if(P.swim&&!P.web&&!P.climb){
    const sw=time*7;armL.rotation.set(-(1.7+Math.sin(sw)*1.3),0,.1);armR.rotation.set(-(1.7-Math.sin(sw)*1.3),0,-.1);
    legL.rotation.set(Math.sin(time*15)*.35,0,.05);legR.rotation.set(-Math.sin(time*15)*.35,0,-.05);hero.position.y+=.3;
  }else if(P.climb){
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

/* ---------------- rescue missions, navigation, food & energy ---------------- */
const M={active:null,rescued:0,missed:0,score:0,streak:0,cool:3,done:false,last:'',n:0,started:false};
let energy=100,EF=1,bannerT=0,hudT=0;
const retiring=[],emitters=[],parts=[],FOODS=[];
const TALLB=boxes.filter(b=>b.y0===0&&b.y1>45&&Math.abs((b.x0+b.x1)/2)>RIVER+4&&(b.x1-b.x0)>12&&(b.z1-b.z0)>12);
const insideAny=(x,y,z,m)=>{for(const b of boxes)if(x>b.x0-m&&x<b.x1+m&&y>b.y0-m&&y<b.y1+m&&z>b.z0-m&&z<b.z1+m)return true;return false};
const ORD=n=>n+((n%100>=11&&n%100<=13)?'TH':['TH','ST','ND','RD','TH','TH','TH','TH','TH','TH'][n%10]);
const streetName=(x,z)=>ORD(clamp(Math.round((Math.abs(x)-84)/56),0,13)+1)+' AVE '+(x<0?'W':'E')+' & '+ORD(clamp(Math.round((z+1484)/56),0,54)+1)+' ST';
function glowTex(a,b){const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,a);r.addColorStop(1,b);g.fillStyle=r;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)}
const FIRE_T=glowTex('rgba(255,244,170,1)','rgba(255,90,20,0)'),SMOKE_T=glowTex('rgba(60,50,75,.9)','rgba(60,50,75,0)'),GLOW_T=glowTex('rgba(255,255,255,1)','rgba(255,255,255,0)');
let windX=.9;

/* particles: fire, smoke, sparks */
function spawnP(e){
  if(parts.length>280)return;const fire=e.kind!=='smoke';
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:fire?FIRE_T:SMOKE_T,color:e.col||0xffffff,transparent:true,depthWrite:false,blending:fire?THREE.AdditiveBlending:THREE.NormalBlending}));
  sp.position.set(e.p.x+rnd(-1,1)*e.w,e.p.y,e.p.z+rnd(-1,1)*e.w);sp.scale.setScalar(e.s);scene.add(sp);
  parts.push({sp,life:0,max:fire?rnd(.5,.9):rnd(1.8,3.2),vy:e.kind==='spark'?rnd(-2,8):fire?rnd(3,6):rnd(2.5,4.5),vx:(e.kind==='spark'?rnd(-5,5):rnd(-.5,.5))+(e.kind==='spark'?0:windX),vz:e.kind==='spark'?rnd(-5,5):rnd(-.4,.4),s:e.s*rnd(.8,1.2),fire,spark:e.kind==='spark'});
}
function burst(p,n,col){for(let i=0;i<n;i++)spawnP({p,kind:'spark',w:.3,s:1.4,col})}
function updateParts(dt){
  for(const e of emitters){if(camera.position.distanceTo(e.p)>520)continue;e.acc=(e.acc||0)+dt*e.rate;while(e.acc>=1){e.acc-=1;spawnP(e)}}
  for(let i=parts.length-1;i>=0;i--){
    const q=parts[i];q.life+=dt;const k=q.life/q.max;
    if(k>=1){scene.remove(q.sp);q.sp.material.dispose();parts.splice(i,1);continue}
    q.sp.position.x+=q.vx*dt;q.sp.position.y+=q.vy*dt;q.sp.position.z+=q.vz*dt;if(q.spark)q.vy-=14*dt;
    q.sp.scale.setScalar(q.s*(q.spark?1-k*.7:q.fire?1-.45*k:1+1.7*k));
    q.sp.material.opacity=q.fire?(1-k)*.95:(1-k)*.5;
  }
}

/* civilians */
function makeCivilian(col){
  const g=new THREE.Group(),bm=new THREE.MeshLambertMaterial({color:col,emissive:col,emissiveIntensity:.3}),sk=new THREE.MeshLambertMaterial({color:0xe3a173}),dk=new THREE.MeshLambertMaterial({color:0x2a2a48});
  const add=(geo,mat,x,y,z,par)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);(par||g).add(m);return m};
  add(new THREE.CapsuleGeometry(.3,.55,4,8),bm,0,.1,0);add(new THREE.SphereGeometry(.23,10,8),sk,0,.76,0);
  add(new THREE.SphereGeometry(.245,10,8,0,Math.PI*2,0,Math.PI*.5),new THREE.MeshLambertMaterial({color:0x3a2312}),0,.79,-.02);
  g.userData.arms=[];g.userData.legs=[];
  for(const s of [-1,1]){const p=new THREE.Group();p.position.set(s*.38,.34,0);g.add(p);add(new THREE.CapsuleGeometry(.08,.45,4,6),sk,0,.3,0,p);g.userData.arms.push(p)}
  for(const s of [-1,1]){const p=new THREE.Group();p.position.set(s*.15,-.28,0);g.add(p);add(new THREE.CapsuleGeometry(.11,.45,4,6),dk,0,-.3,0,p);g.userData.legs.push(p)}
  return g;
}
function animCiv(g,time,mode){
  const a=g.userData.arms,l=g.userData.legs;
  if(mode==='flail'){a[0].rotation.z=.4+Math.sin(time*16)*.7;a[1].rotation.z=-.4-Math.sin(time*16+1)*.7;l[0].rotation.x=Math.sin(time*14)*.6;l[1].rotation.x=-Math.sin(time*14)*.6}
  else if(mode==='cheer'){a[0].rotation.z=.12+Math.sin(time*12)*.12;a[1].rotation.z=-.12-Math.sin(time*12)*.12;g.position.y+=Math.sin(time*14)*.02}
  else{a[0].rotation.z=.2+Math.sin(time*8)*.3;a[1].rotation.z=-.2-Math.sin(time*8+1)*.3}
  if(mode!=='flail'){l[0].rotation.x=l[1].rotation.x=0}
  g.rotation.y=Math.atan2(P.pos.x-g.position.x,P.pos.z-g.position.z);
}

/* scenes */
function carMesh(col,x,y,z,ry,rz){
  const g=new THREE.Group();
  const b=new THREE.Mesh(new THREE.BoxGeometry(4.2,1.1,1.9),new THREE.MeshLambertMaterial({color:col}));b.position.y=.8;g.add(b);
  const c=new THREE.Mesh(new THREE.BoxGeometry(2.1,.8,1.7),new THREE.MeshLambertMaterial({color:0x1d1d33}));c.position.set(-.2,1.6,0);g.add(c);
  g.position.set(x,y,z);g.rotation.set(0,ry,rz);scene.add(g);return g;
}
function lightSpr(col,x,y,z){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:GLOW_T,color:col,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));s.scale.setScalar(6);s.position.set(x,y,z);scene.add(s);return s}
function pickStreet(minD,maxD){
  for(let t=0;t<120;t++){
    const sgn=rnd()<.5?-1:1,k=(rnd(0,14))|0,j=(rnd(0,55))|0,x=sgn*(84+56*k),z=-1484+56*j;
    if(Math.abs(z-BRIDGE_Z)<40)continue;
    const d=Math.hypot(x-P.pos.x,z-P.pos.z);if(d<minD||d>maxD)continue;
    if(insideAny(x,2,z,5))continue;return new V3(x,0,z);
  }
  return new V3(-84,0,-1484+56*27);
}
function pickTall(minD,maxD){
  const c=TALLB.filter(b=>{const d=Math.hypot((b.x0+b.x1)/2-P.pos.x,(b.z0+b.z1)/2-P.pos.z);return d>=minD&&d<=maxD});
  const L=c.length?c:TALLB;return L[(rnd(0,L.length))|0];
}
function mkCrash(first){
  let p,y0=0,place;
  if(!first&&rnd()<.22){const sg=rnd()<.5?-1:1;p=new V3(sg*rnd(110,360),34,BRIDGE_Z+rnd(-4,4));y0=34;place='THE BRIDGE'}
  else{p=pickStreet(first?160:220,first?340:520);place=streetName(p.x,p.z)}
  const objs=[carMesh(0xd8332a,p.x-2.6,y0,p.z-1.2,.5,0),carMesh(0x2f6fd0,p.x+2.4,y0,p.z+1.8,-1.15,.16),carMesh(0xf2f2f8,p.x-8,y0,p.z+5,.15,0)];
  for(let i=0;i<7;i++){const d=new THREE.Mesh(new THREE.BoxGeometry(rnd(.2,.7),.12,rnd(.2,.7)),new THREE.MeshLambertMaterial({color:0x444455}));d.position.set(p.x+rnd(-5,5),y0+.1,p.z+rnd(-5,5));d.rotation.y=rnd(0,6);scene.add(d);objs.push(d)}
  const L1=lightSpr(0xff2030,p.x-8,y0+2.6,p.z+5),L2=lightSpr(0x3060ff,p.x-8,y0+2.6,p.z+5.8);objs.push(L1,L2);
  const em=[{p:new V3(p.x-1.6,y0+1.5,p.z-1.2),kind:'fire',rate:16,w:.6,s:2.4},{p:new V3(p.x-1.6,y0+2.2,p.z-1.2),kind:'smoke',rate:5,w:.5,s:3.4},{p:new V3(p.x+2.4,y0+1.7,p.z+1.8),kind:'smoke',rate:4,w:.5,s:2.8}];
  const vp=new V3(p.x+5,y0+1,p.z-3.4),vic=makeCivilian(0xffa020);vic.position.copy(vp);scene.add(vic);objs.push(vic);
  return {lab:{x:p.x,y:y0+17,z:p.z},type:'crash',title:'CAR ACCIDENT',place,pos:vp,vic,objs,em,lights:[L1,L2],r:7.5,hold:1.4,color:0xff5a30,msg:'CAR CRASH AT '+place+'!'};
}
function mkFall(){
  const b=pickTall(170,430),cx=(b.x0+b.x1)/2,cz=(b.z0+b.z1)/2,sx=P.pos.x>cx?1:-1,hw=(b.x1-b.x0)/2;
  const vz=cz+rnd(-5,5),rx=cx+sx*(hw-1.8),fx=cx+sx*(hw+1.2),y=b.y1+1;
  const vic=makeCivilian(0x35d0a0);vic.position.set(rx,y,vz);scene.add(vic);
  const place=streetName(cx,cz);
  return {type:'fall',title:'PERSON ON A LEDGE',place,pos:new V3(rx,y,vz),vic,objs:[vic],em:[],r:4.6,state:'wait',fx,vy:0,color:0x35e0ff,msg:'SOMEONE IS ABOUT TO FALL AT '+place+'!'};
}
function mkFire(){
  const b=pickTall(170,450),cx=(b.x0+b.x1)/2,cz=(b.z0+b.z1)/2,hw=(b.x1-b.x0)/2,hd=(b.z1-b.z0)/2,dx=P.pos.x-cx,dz=P.pos.z-cz;
  let n,t,fx,fz,half;
  if(Math.abs(dx)/hw>Math.abs(dz)/hd){const s=dx>0?1:-1;n=new V3(s,0,0);t=new V3(0,0,1);fx=cx+s*hw;fz=cz;half=hd}else{const s=dz>0?1:-1;n=new V3(0,0,s);t=new V3(1,0,0);fx=cx;fz=cz+s*hd;half=hw}
  const off=rnd(-half*.5,half*.5),y=rnd(24,Math.max(30,Math.min(b.y1-10,115)));
  const base=new V3(fx,y,fz).addScaledVector(t,off),vp=base.clone().addScaledVector(n,1.2);
  const vic=makeCivilian(0xff6090);vic.position.copy(vp);scene.add(vic);
  const em=[];for(const o of [-6,6,0]){const q=base.clone().addScaledVector(t,o).addScaledVector(n,.8);q.y+=o===0?-5:rnd(-2,2);
    em.push({p:q,kind:'fire',rate:22,w:1.2,s:3.8},{p:q.clone().add(new V3(0,2.5,0)),kind:'smoke',rate:7,w:1,s:5})}
  const place=streetName(cx,cz);
  return {box:b,type:'fire',title:'FIRE! PERSON TRAPPED',place,pos:vp,vic,objs:[vic],em,r:7,hold:1.3,color:0xff7a20,msg:'FIRE! SOMEONE IS TRAPPED AT '+place+'!'};
}
function mkRoof(){
  const b=pickTall(170,450),cx=(b.x0+b.x1)/2,cz=(b.z0+b.z1)/2,hw=(b.x1-b.x0)/2,hd=(b.z1-b.z0)/2,sx=P.pos.x>cx?1:-1,sz=P.pos.z>cz?1:-1;
  const pos=new V3(cx+sx*(hw-.9),b.y1+1,cz+sz*(hd-.9)),vic=makeCivilian(0xb070ff);vic.position.copy(pos);scene.add(vic);
  const place=streetName(cx,cz);
  return {box:b,type:'roof',title:'STRANDED ON A ROOF',place,pos,vic,objs:[vic],em:[{p:pos.clone().add(new V3(-1,.2,-.6)),kind:'fire',rate:9,w:.1,s:1.3,col:0xff4040}],r:5.2,hold:1.2,color:0xc080ff,msg:'SOMEONE IS STRANDED ON A ROOF AT '+place+'!'};
}
function banner(t,s,sec){$('bTxt').textContent=t;$('bSub').textContent=s||'';$('banner').classList.remove('hide');bannerT=sec||4}
function startMission(force){
  let type=force;
  if(!type){if(M.n===0)type='crash';else{const L=['fire','roof','crash'].filter(x=>x!==M.last);type=L[(rnd(0,L.length))|0]}}
  M.last=type;M.n++;
  const m={crash:mkCrash,fall:mkFall,fire:mkFire,roof:mkRoof}[type](M.n===1);
  m.prog=0;m.age=0;m.limit=type==='fall'?0:120+Math.hypot(m.pos.x-P.pos.x,m.pos.z-P.pos.z)/6;m.t=m.limit;
  emitters.push(...m.em);M.active=m;
  beacon.material.color.setHex(m.color);ring.material.color.setHex(m.color);
  banner('DISPATCH: '+m.msg,'Follow the yellow arrows!',5);
}
function endMission(ok,msg,sub){
  const m=M.active;M.active=null;M.cool=3.6;
  for(const e of m.em){const i=emitters.indexOf(e);if(i>=0)emitters.splice(i,1)}
  retiring.push({objs:m.objs,vic:m.vic,t:ok?2.4:1.2,ok,follow:m.type==='fall'&&ok});
  if(ok){
    M.rescued++;M.streak++;const pts=(m.type==='fall'?150:100+Math.round(Math.max(0,m.t))*2)+M.streak*25;M.score+=pts;energy=Math.min(100,energy+12);
    burst(m.vic.position.clone(),26,0xffe600);
    const S={1:'Nice save! But the calls keep coming.',3:"Word's spreading... they call you the Scarlet Swing.",5:'Odd. All these accidents tonight... someone is causing them.',7:'Last call tonight. Make it count!'};
    banner(msg+'  +'+pts,S[M.rescued]||(M.streak>1?M.streak+' IN A ROW!':'DISPATCH: Great work!'),4);
    if(M.rescued===8&&!M.done){M.done=true;M.cool=6;setTimeout(()=>banner('THE CITY IS SAFE... FOR TONIGHT','Keep swinging - more calls will come in.',8),3800)}
  }else{M.missed++;M.streak=0;banner(msg,sub||'Dispatch: Next call is coming in...',3.5)}
  $('best').textContent=M.rescued;
}
function updateMissions(dt,time){
  for(let i=retiring.length-1;i>=0;i--){const r=retiring[i];r.t-=dt;
    if(r.vic){if(r.ok){if(r.follow)r.vic.position.copy(hero.position).add(new V3(.6,.2,.6));animCiv(r.vic,time,'cheer')}else animCiv(r.vic,time,'wave')}
    if(r.t<=0){r.objs.forEach(o=>scene.remove(o));retiring.splice(i,1)}}
  const m=M.active;
  if(!m){M.cool-=dt;if(M.cool<=0)startMission();return}
  m.age+=dt;
  for(const l of m.lights||[]){l.visible=Math.floor(time*4+(l===m.lights[0]?0:1))%2===0}
  let dist=P.pos.distanceTo(m.pos);
  if(m.type==='fall'){
    if(m.state==='wait'){animCiv(m.vic,time,'wave');if(dist<175){m.state='falling';m.vic.position.x=m.fx;banner("THEY'RE FALLING!",'CATCH THEM!',3)}}
    else{
      m.vy-=3.6*dt;m.vic.position.y+=m.vy*dt;m.pos.copy(m.vic.position);animCiv(m.vic,time,'flail');dist=P.pos.distanceTo(m.pos);
      if(dist<m.r){endMission(true,'CAUGHT!');return}
      if(m.vic.position.y<=1){endMission(false,'TOO LATE!','They landed hard... Dispatch: Next call is coming in.');return}
    }
  }else{
    animCiv(m.vic,time,m.prog>.05?'cheer':'wave');
    if(energy>=30)m.t-=dt;if(m.t<=0){endMission(false,'TIME UP!');return}
    if(dist<m.r)m.prog+=dt/m.hold;else m.prog=Math.max(0,m.prog-dt*1.5);
    if(m.prog>=1){endMission(true,'RESCUED!');return}
  }
}

/* navigation: beacon + 3D arrows + waypoint + radar */
const beacon=new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.5,420,16,1,true),new THREE.MeshBasicMaterial({color:0xff5a30,transparent:true,opacity:.4,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false}));
const ring=new THREE.Mesh(new THREE.RingGeometry(2.6,3.4,32),new THREE.MeshBasicMaterial({color:0xff5a30,transparent:true,opacity:.7,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false}));
ring.rotation.x=-Math.PI/2;beacon.visible=ring.visible=false;scene.add(beacon,ring);
const chev=new THREE.Shape();[[0,1.2],[1,.1],[.45,.1],[.45,-1],[-.45,-1],[-.45,.1],[-1,.1]].forEach((q,i)=>i?chev.lineTo(q[0],q[1]):chev.moveTo(q[0],q[1]));
const chevGeo=new THREE.ExtrudeGeometry(chev,{depth:.3,bevelEnabled:false});chevGeo.center();
const NAVA=[];
for(let i=0;i<9;i++){
  const a=new THREE.Mesh(chevGeo,new THREE.MeshBasicMaterial({color:0xffe600,transparent:true,opacity:.95,depthTest:false,fog:false}));a.renderOrder=62;
  const o=new THREE.Mesh(chevGeo,new THREE.MeshBasicMaterial({color:0x0b0020,transparent:true,opacity:.8,depthTest:false,fog:false}));o.scale.setScalar(1.3);o.position.z=-.05;o.renderOrder=61;a.add(o);
  a.visible=false;scene.add(a);NAVA.push(a);
}
const HEADA=new THREE.Mesh(chevGeo,new THREE.MeshBasicMaterial({color:0xffe600,transparent:true,opacity:1,depthTest:false,fog:false}));HEADA.renderOrder=66;
{const o=new THREE.Mesh(chevGeo,new THREE.MeshBasicMaterial({color:0x0b0020,transparent:true,opacity:.85,depthTest:false,fog:false}));o.scale.setScalar(1.22);o.position.z=-.06;o.renderOrder=65;HEADA.add(o)}
HEADA.visible=false;scene.add(HEADA);
const pathMesh=new THREE.InstancedMesh(strandGeo,new THREE.MeshBasicMaterial({color:0xffe600,transparent:true,opacity:.55,depthTest:false,fog:false}),40);
pathMesh.renderOrder=58;pathMesh.frustumCulled=false;pathMesh.visible=false;scene.add(pathMesh);
const _a=new V3(),_b=new V3(),_tg=new V3(),Zax=new V3(0,0,1),_nm=new THREE.Matrix4();
const _dc=new V3(),_tq=new THREE.Quaternion(),_zq=new THREE.Quaternion();
function wpUpdate(el,T,txt){
  const v=T.clone().project(camera),cam=T.clone().applyMatrix4(camera.matrixWorldInverse),behind=cam.z>0;
  let x=v.x,y=v.y;if(behind){x=-x;y=-y}
  if(behind&&Math.abs(x)<.05&&Math.abs(y)<.05){x=0;y=-1}
  const on=!behind&&Math.abs(x)<.92&&Math.abs(y)<.8;
  if(!on){const sc=Math.max(Math.abs(x)/.9,y<0?Math.abs(y)/.45:y/.7,.001);x/=sc;y/=sc}
  el.style.display='block';el.style.left=((x*.5+.5)*innerWidth)+'px';el.style.top=((-y*.5+.5)*innerHeight)+'px';
  el.classList.toggle('off',!on);el.querySelector('.ar').style.transform='rotate('+Math.atan2(x,y)+'rad)';el.querySelector('.d').textContent=txt;
}
const rcv=$('radar'),rg=rcv.getContext('2d');
function drawRadar(T){
  const S=150,c=S/2,R=64,sc=R/380;rg.clearRect(0,0,S,S);rg.save();rg.beginPath();rg.arc(c,c,R+4,0,7);rg.fillStyle='rgba(11,0,32,.74)';rg.fill();rg.clip();
  const f=forwardVec(yaw,0),rx=-f.z,rz=f.x,tr=(x,z)=>{const dx=x-P.pos.x,dz=z-P.pos.z;return [c+(dx*rx+dz*rz)*sc,c-(dx*f.x+dz*f.z)*sc]};
  const pz=P.pos.z,pts=[[-RIVER,pz-600],[RIVER,pz-600],[RIVER,pz+600],[-RIVER,pz+600]].map(q=>tr(q[0],q[1]));
  rg.fillStyle='rgba(90,110,255,.4)';rg.beginPath();pts.forEach((q,i)=>i?rg.lineTo(q[0],q[1]):rg.moveTo(q[0],q[1]));rg.fill();
  const b1=tr(-430,BRIDGE_Z),b2=tr(430,BRIDGE_Z);rg.strokeStyle='rgba(255,190,130,.8)';rg.lineWidth=2;rg.beginPath();rg.moveTo(b1[0],b1[1]);rg.lineTo(b2[0],b2[1]);rg.stroke();
  rg.strokeStyle='rgba(255,255,255,.14)';rg.lineWidth=1;for(const r of [R/3,2*R/3,R]){rg.beginPath();rg.arc(c,c,r,0,7);rg.stroke()}
  rg.fillStyle='#5dff7a';for(const fd of FOODS)if(!fd.taken){const q=tr(fd.pos.x,fd.pos.z);if(Math.hypot(q[0]-c,q[1]-c)<R-2){rg.beginPath();rg.arc(q[0],q[1],2.6,0,7);rg.fill()}}
  if(T){let q=tr(T.x,T.z);const dx=q[0]-c,dy=q[1]-c,d=Math.hypot(dx,dy),edge=d>R-7;if(edge)q=[c+dx/d*(R-7),c+dy/d*(R-7)];
    rg.fillStyle='#ff3b3b';rg.strokeStyle='#fff';rg.lineWidth=2;rg.beginPath();rg.arc(q[0],q[1],edge?5:5+Math.sin(performance.now()/160)*1.6,0,7);rg.fill();rg.stroke()}
  rg.fillStyle='#ffe600';rg.beginPath();rg.moveTo(c,c-7);rg.lineTo(c+5,c+6);rg.lineTo(c-5,c+6);rg.closePath();rg.fill();rg.restore();
  rg.strokeStyle='rgba(255,255,255,.75)';rg.lineWidth=3;rg.beginPath();rg.arc(c,c,R+4,0,7);rg.stroke();
}
function nearestFood(){let b=null,bd=1e9;for(const f of FOODS){if(f.taken)continue;const d=f.pos.distanceTo(P.pos);if(d<bd){bd=d;b=f}}return b?{f:b,d:bd}:null}
let NAVV=0,routeTT=-9;const RX=new Float32Array(49),RZ=new Float32Array(49),RR=new Float32Array(49),RY=new Float32Array(49);
const _L=new Float32Array(49),_R=[];for(let i=0;i<=48;i++)_R.push(new V3());
function buildRoute(T,time){
  const A=P.pos;
  if(time-routeTT>.35){
    routeTT=time;
    for(let i=0;i<=48;i++){const u=i/48,x=A.x+(T.x-A.x)*u,z=A.z+(T.z-A.z)*u;RX[i]=x;RZ[i]=z;let r=0;
      if(u<.94)for(const b of boxes)if(x>b.x0-7&&x<b.x1+7&&z>b.z0-7&&z<b.z1+7&&b.y1>r)r=b.y1;RR[i]=r}
  }
  for(let i=0;i<=48;i++){const u=i/48;RY[i]=Math.max(A.y+(T.y-A.y)*u,RR[i]>0?RR[i]+13:0)}
  RY[0]=A.y+.4;RY[48]=T.y;
  const step=Math.hypot(T.x-A.x,T.z-A.z)/48+.01;
  for(let i=47;i>=1;i--)RY[i]=Math.max(RY[i],RY[i+1]-step*.7);
  for(let i=1;i<=47;i++)RY[i]=Math.max(RY[i],RY[i-1]-step*.7);
  RY[48]=T.y;
  let acc=0;
  for(let i=0;i<=48;i++){
    if(i===0)_R[0].set(A.x,RY[0],A.z);else _R[i].set(RX[i],RY[i],RZ[i]);
    if(i)acc+=_R[i].distanceTo(_R[i-1]);_L[i]=acc;
  }
  return acc;
}
function routeAt(d,outP,outT){
  let i=1;while(i<48&&_L[i]<d)i++;
  const s=clamp((d-_L[i-1])/Math.max(1e-4,_L[i]-_L[i-1]),0,1);outP.lerpVectors(_R[i-1],_R[i],s);outT.subVectors(_R[i],_R[i-1]).normalize();
}
const vtxt=dy=>Math.abs(dy)<8?'':(dy>0?'  ▲ '+Math.round(dy)+' m UP':'  ▼ '+Math.round(-dy)+' m DOWN');
function updateNav(time){
  const m=M.active;camera.updateMatrixWorld(true);
  const nf=nearestFood(),goFood=!!nf&&energy<30,T=goFood?nf.f.pos:(m?m.pos:null);
  if(m){
    const dist=P.pos.distanceTo(m.pos);
    beacon.visible=ring.visible=true;beacon.position.set(m.pos.x,m.pos.y+195,m.pos.z);ring.position.set(m.pos.x,m.pos.y-.9,m.pos.z);ring.scale.setScalar(1+.15*Math.sin(time*5));
    beacon.material.opacity=dist<45?.12:.38+.08*Math.sin(time*4);
    wpUpdate($('wp'),m.pos,Math.round(dist)+' m'+vtxt(m.pos.y-P.pos.y));$('mission').style.display='block';
  }else{beacon.visible=ring.visible=false;$('wp').style.display='none';$('mission').style.display='none'}
  if(T){
    const hx=T.x-P.pos.x,hz=T.z-P.pos.z,hd=Math.hypot(hx,hz)||1,col=goFood?0x6bff8a:0xffe600,show=hd>20;
    pathMesh.visible=false;
    const dirH=_tg.set(hx/hd,0,hz/hd),SP=26,phase=(time*16)%SP,span=NAVA.length*SP;
    const rt=_a.crossVectors(dirH,_UP).normalize(),nz=_b.set(0,1,0);
    _nm.makeBasis(rt,dirH,nz);_tq.setFromRotationMatrix(_nm);
    for(let i=0;i<NAVA.length;i++){
      const a=NAVA[i],d=phase+i*SP;a.visible=show&&d<hd-8;if(!a.visible)continue;
      a.material.color.setHex(col);a.quaternion.copy(_tq);
      a.position.copy(P.pos).addScaledVector(dirH,d);a.position.y=P.pos.y-5.5+Math.sin(time*3+i)*.25;
      a.scale.setScalar(clamp(camera.position.distanceTo(a.position)*.07,2,10));
      a.material.opacity=clamp(d/8,0,1)*(1-.75*d/span);
    }
    HEADA.visible=hd>14;HEADA.material.color.setHex(col);HEADA.quaternion.copy(_tq);
    HEADA.position.copy(P.pos);HEADA.position.y+=3.4+Math.sin(time*4)*.2;HEADA.scale.setScalar(1.7);
    NAVV=T.y-P.pos.y;
  }else{NAVA.forEach(a=>a.visible=false);HEADA.visible=false;pathMesh.visible=false;NAVV=0}
  if(nf&&energy<45)wpUpdate($('fwp'),nf.f.pos,'FOOD '+Math.round(nf.d)+' m'+vtxt(nf.f.pos.y-P.pos.y));else $('fwp').style.display='none';
  drawRadar(m?m.pos:null);
}
/* street signs & building address signs */
const labelTex=new Map();
function labelTexture(txt,kind){
  const key=kind+'|'+txt;let t=labelTex.get(key);if(t)return t;
  const c=document.createElement('canvas');c.width=512;c.height=128;const g=c.getContext('2d');
  const bg={st:'#0d7a3c',bd:'#16144a',hl:'#ffe600'}[kind],fg=kind==='hl'?'#0b0020':'#fff';
  g.fillStyle=bg;g.strokeStyle=kind==='hl'?'#ff1a2d':'#fff';g.lineWidth=8;
  g.beginPath();if(g.roundRect)g.roundRect(8,8,496,112,22);else g.rect(8,8,496,112);g.fill();g.stroke();
  let fs=60;g.font=fs+'px Bangers, Impact, sans-serif';while(g.measureText(txt).width>450&&fs>22){fs-=2;g.font=fs+'px Bangers, Impact, sans-serif'}
  g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';g.fillText(txt,256,68);
  t=new THREE.CanvasTexture(c);labelTex.set(key,t);return t;
}
const LBL=[];for(let i=0;i<40;i++){const sp=new THREE.Sprite(new THREE.SpriteMaterial({transparent:true,depthWrite:false,fog:false}));sp.visible=false;scene.add(sp);LBL.push(sp)}
let lblT=0;
function updateLabels(dt){
  const m=M.active;
  if((lblT-=dt)<=0){
    lblT=.5;const px=P.pos.x,pz=P.pos.z,items=[];
    if(m){
      if(m.lab)items.push({x:m.lab.x,y:m.lab.y,z:m.lab.z,txt:m.place,k:'hl'});
      else if(m.box){const b=m.box,cx=(b.x0+b.x1)/2,cz=(b.z0+b.z1)/2,hw=(b.x1-b.x0)/2,hd=(b.z1-b.z0)/2,dx=px-cx,dz=pz-cz,y=clamp(b.y1*.5,14,80);
        if(Math.abs(dx)/hw>Math.abs(dz)/hd)items.push({x:cx+Math.sign(dx||1)*(hw+3),y,z:cz,txt:m.place,k:'hl'});else items.push({x:cx,y,z:cz+Math.sign(dz||1)*(hd+3),txt:m.place,k:'hl'})}
    }
    const bl=[];for(const b of TALLB){const cx=(b.x0+b.x1)/2,cz=(b.z0+b.z1)/2,d=Math.hypot(cx-px,cz-pz);if(d<500&&!(m&&m.box===b))bl.push({d,b,cx,cz})}
    bl.sort((a,c)=>a.d-c.d);
    for(const e of bl.slice(0,26)){const b=e.b,hw=(b.x1-b.x0)/2,hd=(b.z1-b.z0)/2,dx=px-e.cx,dz=pz-e.cz,y=clamp(b.y1*.5,14,80),t=streetName(e.cx,e.cz);
      if(Math.abs(dx)/hw>Math.abs(dz)/hd)items.push({x:e.cx+Math.sign(dx||1)*(hw+3),y,z:e.cz,txt:t,k:'bd'});else items.push({x:e.cx,y,z:e.cz+Math.sign(dz||1)*(hd+3),txt:t,k:'bd'})}
    const il=[];for(const sg of [-1,1])for(let k=0;k<14;k++)for(let j=0;j<55;j++){const x=sg*(84+56*k),z=-1484+56*j;if(Math.abs(z-BRIDGE_Z)<40)continue;const d=Math.hypot(x-px,z-pz);if(d<340)il.push({d,x,z})}
    il.sort((a,c)=>a.d-c.d);
    for(const e of il.slice(0,12))if(!(m&&m.lab&&Math.hypot(m.lab.x-e.x,m.lab.z-e.z)<2))items.push({x:e.x,y:17,z:e.z,txt:streetName(e.x,e.z),k:'st'});
    LBL.forEach((sp,i)=>{const it=items[i];if(!it){sp.visible=false;sp.userData.it=null;return}
      sp.material.map=labelTexture(it.txt,it.k);sp.material.needsUpdate=true;sp.position.set(it.x,it.y,it.z);sp.userData.it=it;sp.visible=true;sp.material.depthTest=it.k!=='hl'})
  }
  for(const sp of LBL){if(!sp.visible)continue;const d=sp.position.distanceTo(camera.position),k=sp.userData.it.k==='hl'?1.5:1,w=clamp(d*.06,9,42)*k;sp.scale.set(w,w/4,1)}
}
function hudTick(dt){
  hudT-=dt;if(bannerT>0){bannerT-=dt;if(bannerT<=0)$('banner').classList.add('hide')}
  if(hudT>0)return;hudT=.1;
  const m=M.active;
  if(m){
    $('mTitle').textContent=m.title;$('mPlace').textContent=m.place;$('mDist').textContent=Math.round(P.pos.distanceTo(m.pos))+' m'+vtxt(m.pos.y-P.pos.y);
    $('mTime').textContent=m.type==='fall'?(m.state==='wait'?'GET CLOSER!':'CATCH THEM!'):Math.max(0,Math.ceil(m.t))+' s';
    $('mBar').style.width=(m.type==='fall'?100:clamp(m.t/m.limit,0,1)*100)+'%';
    $('mProg').style.width=clamp(m.prog||0,0,1)*100+'%';
    $('mState').textContent=energy<30&&m.type!=='fall'?'LOW ENERGY! EAT FIRST (TIMER PAUSED)':m.prog>.02?'HOLD ON! RESCUING...':'REACH THEM!';
  }
  $('eBar').style.width=energy+'%';$('eBar').style.background=energy>50?'#44e070':energy>25?'#ffd23a':'#ff3b3b';
  $('energy').classList.toggle('low',energy<25);$('eNum').textContent=Math.round(energy);
  $('best').textContent=M.rescued;
}

/* food */
function foodMesh(kind){
  const g=new THREE.Group(),L=c=>new THREE.MeshLambertMaterial({color:c,emissive:c,emissiveIntensity:.4});
  const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m};
  if(kind===0){const s=add(new THREE.CylinderGeometry(1.1,1.1,.22,3,1),L(0xffb830),0,0,0);s.rotation.y=Math.PI/6;add(new THREE.BoxGeometry(.28,.28,2.1),L(0xc87a2a),.0,0,.0).position.set(-1.1*.5,.0,0);for(const q of [[-.3,.0],[.1,.35],[.1,-.35]])add(new THREE.CylinderGeometry(.2,.2,.08,10),L(0xd02820),q[0],.14,q[1])}
  else if(kind===1){add(new THREE.CylinderGeometry(.85,.85,.3,16),L(0xd9a050),0,-.4,0);add(new THREE.CylinderGeometry(.9,.9,.22,16),L(0x5a2a14),0,-.15,0);add(new THREE.CylinderGeometry(.95,.95,.08,4),L(0xffd23a),0,.0,0).rotation.y=Math.PI/4;add(new THREE.CylinderGeometry(.92,.92,.12,16),L(0x4cc040),0,.1,0);add(new THREE.SphereGeometry(.9,16,8,0,Math.PI*2,0,Math.PI/2),L(0xe0a85a),0,.18,0).scale.y=.8}
  else if(kind===2){const t=add(new THREE.TorusGeometry(.65,.3,10,20),L(0xff6fb0),0,0,0);t.rotation.x=Math.PI/2.4;for(let i=0;i<9;i++){const a=i/9*6.28,s=add(new THREE.BoxGeometry(.18,.06,.06),L([0xffffff,0x40e0ff,0xffe600][i%3]),Math.cos(a)*.65,Math.sin(a)*.65*Math.sin(Math.PI/2.4)+.28*Math.cos(Math.PI/2.4),Math.sin(a)*.65*Math.cos(Math.PI/2.4)*-1);s.rotation.z=a}}
  else{add(new THREE.SphereGeometry(.75,14,12),L(0xe02828),0,0,0);add(new THREE.SphereGeometry(.4,8,6),L(0xe02828),.0,.35,0);add(new THREE.BoxGeometry(.5,.08,.25),L(0x40c040),.3,.85,0);add(new THREE.CylinderGeometry(.04,.04,.4,5),L(0x6a3a1a),0,.85,0)}
  g.scale.setScalar(1.35);return g;
}
const GAIN=[35,40,25,20],FNAME=['PIZZA','BURGER','DONUT','APPLE'];
function addFood(x,y,z){
  const kind=FOODS.length%4,g=foodMesh(kind);g.position.set(x,y,z);scene.add(g);
  const gl=new THREE.Sprite(new THREE.SpriteMaterial({map:GLOW_T,color:0x6bff8a,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));gl.scale.setScalar(7);g.add(gl);gl.scale.setScalar(5);
  const bm=new THREE.Mesh(new THREE.CylinderGeometry(.35,.35,46,8,1,true),new THREE.MeshBasicMaterial({color:0x6bff8a,transparent:true,opacity:.28,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false}));bm.position.y=22;bm.scale.set(1/1.35,1/1.35,1/1.35);g.add(bm);
  FOODS.push({g,pos:g.position,kind,taken:false,rt:0,ph:rnd(0,6)});
}
{
  addFood(-120,START_TOP+1.8,-122);addFood(-84,1.8,-140);addFood(-84,1.8,-60);
  let tries=0;
  while(FOODS.length<64&&tries++<900){
    const r=rnd();let x,y,z;
    if(r<.48){const sg=rnd()<.5?-1:1,k=(rnd(0,14))|0;x=sg*(84+56*k);z=rnd(-1400,1400);y=1.8;if(Math.abs(z-BRIDGE_Z)<30||insideAny(x,y,z,1.5))continue}
    else if(r<.9){const b=TALLB[(rnd(0,TALLB.length))|0];x=rnd(b.x0+3,b.x1-3);z=rnd(b.z0+3,b.z1-3);y=b.y1+1.8;if(insideAny(x,y-.8,z,.6))continue}
    else{x=(rnd()<.5?-1:1)*rnd(100,380);z=BRIDGE_Z+rnd(-8,8);y=34+1.8}
    addFood(x,y,z);
  }
}
function updateFood(dt,time){
  for(const f of FOODS){
    if(f.taken){f.rt-=dt;if(f.rt<=0){f.taken=false;f.g.visible=true}continue}
    const d=f.pos.distanceTo(P.pos);f.g.visible=d<700;if(!f.g.visible)continue;
    f.g.rotation.y=time*1.6+f.ph;f.g.children[0]&&0;
    if(d<3.2){f.taken=true;f.rt=70;f.g.visible=false;energy=Math.min(100,energy+GAIN[f.kind]);burst(f.pos.clone(),16,0x6bff8a);flash('YUM! '+FNAME[f.kind]+' +'+GAIN[f.kind]+' ENERGY');exhaustedShown=false}
  }
}
let exhaustedShown=false,hungryShown=false,dropCD=0;
function supplyDrop(dt){
  dropCD-=dt;if(energy>=40||dropCD>0)return;
  const nf=nearestFood();if(nf&&nf.d<150)return;
  const p=pickStreet(45,120);addFood(p.x,1.8,p.z);dropCD=20;banner('A CITIZEN LEFT FOOD NEARBY!','Follow the green arrows.',3.5);
}
function drainEnergy(dt){
  const hv=Math.hypot(P.vel.x,P.vel.z);
  let r=.3;if(P.web&&!P.hang)r+=.4;if(P.climb)r+=.9;if(P.hang)r=.12;if(P.grounded&&hv>8)r+=.2;if(P.swim)r+=.7;
  energy=Math.max(0,energy-r*dt);EF=energy<=0?.6:1;
  if(energy<30&&!hungryShown){hungryShown=true;banner('GETTING HUNGRY!','Follow the GREEN arrows to food. The rescue timer is paused.',4.5)}
  if(energy>=45)hungryShown=false;
  if(energy<=0&&!exhaustedShown){exhaustedShown=true;banner('EXHAUSTED!','You move slower. Find food NOW!',4)}
}
function startStory(){
  energy=100;M.cool=2.5;
  banner('SCARLET SWING','The city needs you tonight. Follow the arrows. Save everyone.',5);
}

/* ---------------- flow ---------------- */
function enterMenu(paused){
  state='menu';LBL.forEach(sp=>sp.visible=false);lblT=0;['hudL','hudR','hint','cross','alt','energy','radar','banner'].forEach(i=>$(i).classList.add('hide'));['mission','wp','fwp'].forEach(i=>$(i).style.display='none');
  $('menu').classList.remove('hide');$('startBtn').textContent=paused?'RESUME!':'START!';
  if(!paused)P.pos.copy(START);
}
function pause(){mouseWeb=false;dragging=false;for(const k in keys)keys[k]=false;enterMenu(true)}
function begin(){
  state='play';$('menu').classList.add('hide');['hudL','hudR','hint','cross','alt','energy','radar'].forEach(i=>$(i).classList.remove('hide'));
  if(!M.started){M.started=true;startStory()}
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
    updateMissions(dt,time);updateFood(dt,time);drainEnergy(dt);supplyDrop(dt);updateLabels(dt);
    if(flashT>0){flashT-=dt;if(flashT<=0)$('flash').style.display='none'}
    const sp=P.vel.length();topSpeed=Math.max(topSpeed,sp);
    if(now-lastHud>100){lastHud=now;$('score').textContent=Math.round(sp);$('altN').textContent=Math.max(0,Math.round(P.pos.y-R));
      document.querySelectorAll('#hint [data-st]').forEach(el=>{const st=el.dataset.st;el.classList.toggle('on',st==='climb'?!!P.climb:st==='hang'?P.hang:st==='web'?!!P.web&&!P.hang:false)});
      $('cross').classList.toggle('ok',!P.web&&!!findAnchor(true))}
  }
  if(typeof updateCars==='function')updateCars(dt);
  poseHero(dt,time);
  updateCamera(dt,state==='menu',time);
  updateWeb(dt,time);
  updateStreaks(dt);
  updateParts(dt);if(state==='play'){updateNav(time);hudTick(dt)}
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
{const sh=new URLSearchParams(location.search).get('shot');
 if(['crash','fall','fire','roof','story','food'].includes(sh)){
  state='play';$('menu').classList.add('hide');['hudL','hudR','hint','cross','alt','energy','radar'].forEach(i=>$(i).classList.remove('hide'));M.started=true;
  if(sh==='food'){energy=20;const f=FOODS[1];P.pos.set(f.pos.x+14,40,f.pos.z+16);yaw=Math.atan2(-14,16);pitch=-.3;}
  else{startMission(sh==='story'?'crash':sh);const T=M.active.pos;
    if(sh==='story'){P.pos.copy(START);}else{P.pos.set(T.x+9,T.y+3,T.z+16)}
    yaw=Math.atan2(T.x-P.pos.x,-(T.z-P.pos.z));pitch=sh==='story'?.1:.02;if(sh==='fall'||sh==='fire'||sh==='roof'){P.pos.set(T.x+26,T.y+10,T.z+30);yaw=Math.atan2(T.x-P.pos.x,-(T.z-P.pos.z));pitch=.05}}
 }}
if(new URLSearchParams(location.search).get('shot')==='bridgetest'){
  const tr=[];P.pos.set(150,.9,-208.1);P.vel.set(0,0,0);yaw=0;
  for(let f=0;f<900;f++){keys.KeyW=f<420;for(let i=0;i<3;i++)step(1/180);if(f%60===0)tr.push(P.pos.y.toFixed(0)+(P.climb?'C':P.grounded?'G':'A')+'@z'+P.pos.z.toFixed(0))}
  setTimeout(()=>{document.title=tr.join(' ')},300);
}
if(new URLSearchParams(location.search).get('shot')==='towertest'){
  const tr=[];P.pos.set(-95,35,-224);P.vel.set(0,0,0);yaw=Math.PI/2;
  for(let f=0;f<1100;f++){keys.KeyW=f<700;for(let i=0;i<3;i++)step(1/180);if(f%70===0)tr.push(P.pos.x.toFixed(0)+'/'+P.pos.y.toFixed(0)+(P.climb?'C':P.swim?'S':P.grounded?'G':'A'))}
  setTimeout(()=>{document.title=tr.join(' ')},300);
}
if(new URLSearchParams(location.search).get('shot')==='runtest'){
  const tr=[];P.pos.set(-100,126.5,-112);P.vel.set(0,0,0);yaw=-Math.PI/2;
  for(let f=0;f<900;f++){keys.KeyW=true;for(let i=0;i<3;i++)step(1/180);if(f%90===0)tr.push((f/60).toFixed(1)+'s:'+Math.hypot(P.vel.x,P.vel.z).toFixed(0))}
  setTimeout(()=>{document.title=tr.join(' ')},300);
}
if(new URLSearchParams(location.search).get('shot')==='swimtest'){
  const tr=[];P.pos.set(-20,30,-100);P.vel.set(0,0,0);yaw=Math.PI/2;
  for(let f=0;f<1200;f++){keys.KeyW=f>240;for(let i=0;i<3;i++)step(1/180);
    if(f%120===0)tr.push(P.pos.x.toFixed(0)+','+P.pos.y.toFixed(1)+(P.swim?'S':P.grounded?'G':'A'))}
  setTimeout(()=>{document.title=tr.join(' ')},300);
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
