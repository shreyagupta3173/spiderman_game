(()=>{
'use strict';
const INK='#0b0020',YEL='#ffe600',PINK='#ff2bd6',CYAN='#00f0ff',RED='#ff1a2d';
const FEET=44,HEAD=50,HW=9,G=1500,HS=1.15;
const REDUCE=matchMedia('(prefers-reduced-motion: reduce)').matches;
const cv=document.getElementById('c'),ctx=cv.getContext('2d');
const $=id=>document.getElementById(id);
let W=1280,H=720,S=1,DY=0;
function resize(){
  const dpr=Math.min(devicePixelRatio||1,2);
  cv.width=Math.round(innerWidth*dpr);cv.height=Math.round(innerHeight*dpr);
  S=Math.min(cv.height/720,cv.width/820);
  W=cv.width/S;H=cv.height/S;DY=H-720;
}
addEventListener('resize',resize);resize();

const rnd=(a,b)=>a+Math.random()*(b-a);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const hash=n=>{const s=Math.sin(n*127.1+311.7)*43758.5453;return s-Math.floor(s)};

/* ---------- halftone pattern ---------- */
const htc=document.createElement('canvas');htc.width=htc.height=9;
{const h=htc.getContext('2d');h.fillStyle=INK;h.beginPath();h.arc(4.5,4.5,2.1,0,7);h.fill();}
const HT=ctx.createPattern(htc,'repeat');

/* ---------- state ---------- */
let state='menu',t=0,camX=0,best=0,score=0,orbsGot=0,bonus=0,maxX=0;
let P,buildings=[],orbs=[],parts=[],pops=[],lines=[];
let lastX=0,lastRoof=460,shake=0,chain=0,deadT=0,overAt=0,hintT=0,whooshCD=0,bumpCD=0,flashT=0;
let aimWorld=null,mouseDown=false,prevWant=false,jumpBuf=0,jumpHeld=false;
const keys={};
try{best=+localStorage.getItem('scarletBest')||0}catch(e){}
$('best').textContent=best;

const PAL=[
 {c:'#12c8ff',d:'#0a6fd6',n:'#ff2bd6',w:'#fff36b'},
 {c:'#8a3dff',d:'#4a16b8',n:'#00f0ff',w:'#fff36b'},
 {c:'#ff3df0',d:'#a0129a',n:'#ffe600',w:'#bff7ff'},
 {c:'#19e68c',d:'#0a8a62',n:'#ff2bd6',w:'#fffbb0'},
 {c:'#ffd400',d:'#e08a00',n:'#00f0ff',w:'#ff2bd6'}];
const SIGNS=['RAMEN','HOTEL','BAR','24H','DISCO','NOODLE','ARCADE','POW!','PIZZA','KAPOW'];

/* ---------- level ---------- */
function addBuilding(first){
  const gap=first?0:rnd(110,170+Math.min(lastX/60,170));
  const w=first?1300:rnd(180,430);
  const x=first?-400:lastX+gap;
  const roof=first?460:clamp(lastRoof+rnd(-170,170),290,570);
  const b={x,w,roof,pal:PAL[(Math.random()*PAL.length)|0]};
  b.cols=Math.max(1,Math.floor((w-26)/34));b.rows=Math.max(1,Math.floor((770-roof-36)/46));
  b.lit=[];for(let i=0;i<b.cols*b.rows;i++)b.lit.push(Math.random()<.58);
  b.sign=Math.random()<.55?{t:SIGNS[(Math.random()*SIGNS.length)|0],x:rnd(.18,.55)*w,ph:Math.random()*9}:null;
  b.ant=Math.random()<.5?rnd(.15,.85)*w:-1;
  b.tank=!b.sign&&Math.random()<.5?rnd(.2,.7)*w:-1;
  b.tube=Math.random()<.6;
  if(!first){ // orbs over the gap
    const n=3+(Math.random()<.4?1:0),x0=lastX+4,y0=lastRoof;
    for(let i=0;i<n;i++){const u=(i+1)/(n+1);orbs.push({x:x0+(x-x0)*u,y:y0+(roof-y0)*u-120-Math.sin(u*Math.PI)*80,got:false,ph:Math.random()*6})}
  }
  buildings.push(b);lastX=x+w;lastRoof=roof;
}
function genUntil(x){while(lastX<x)addBuilding(false)}
function resetLevel(){buildings=[];orbs=[];lastX=0;lastRoof=460;addBuilding(true);genUntil(5000)}

/* ---------- input ---------- */
const GAMEKEYS=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyA','KeyD','KeyW','KeyS','ShiftLeft','ShiftRight','KeyF','KeyZ','KeyE'];
addEventListener('keydown',e=>{
  if(GAMEKEYS.includes(e.code))e.preventDefault();
  if(e.repeat)return;
  keys[e.code]=true;
  const jk=e.code==='Space'||e.code==='ArrowUp'||e.code==='KeyW';
  if(state==='menu'&&(e.code==='Space'||e.code==='Enter')){start();return}
  if(state==='over'&&(e.code==='Space'||e.code==='Enter')&&performance.now()-overAt>600){start();return}
  if(jk){jumpBuf=.14;jumpHeld=true}
});
addEventListener('keyup',e=>{keys[e.code]=false;if(e.code==='Space'||e.code==='ArrowUp'||e.code==='KeyW')jumpHeld=false});
addEventListener('blur',()=>{for(const k in keys)keys[k]=false;mouseDown=false;jumpHeld=false});
const webKey=()=>keys.ShiftLeft||keys.ShiftRight||keys.KeyF||keys.KeyZ||keys.KeyE||keys.TW;
function toWorld(e){return{x:e.clientX/innerWidth*cv.width/S+camX,y:e.clientY/innerHeight*cv.height/S-DY}}
cv.addEventListener('pointerdown',e=>{if(state!=='play')return;e.preventDefault();mouseDown=true;aimWorld=toWorld(e);try{cv.setPointerCapture(e.pointerId)}catch(_){}});
cv.addEventListener('pointermove',e=>{if(mouseDown)aimWorld=toWorld(e)});
const upM=()=>{mouseDown=false;aimWorld=null};
cv.addEventListener('pointerup',upM);cv.addEventListener('pointercancel',upM);
// touch buttons
function hold(id,key,cb){const el=$(id);
  const on=e=>{e.preventDefault();keys[key]=true;el.classList.add('on');if(cb)cb()};
  const off=e=>{e.preventDefault();keys[key]=false;el.classList.remove('on');if(key==='TJ')jumpHeld=false};
  el.addEventListener('pointerdown',on);el.addEventListener('pointerup',off);el.addEventListener('pointercancel',off);el.addEventListener('pointerleave',off);
  el.addEventListener('contextmenu',e=>e.preventDefault())}
hold('tl','TL');hold('tr','TR');hold('tw','TW');hold('tj','TJ',()=>{jumpBuf=.14;jumpHeld=true});
const touchy=matchMedia('(pointer:coarse)').matches;
$('startBtn').addEventListener('click',()=>{if(state==='menu')start()});
$('retryBtn').addEventListener('click',()=>{if(state==='over')start()});

/* ---------- game flow ---------- */
function start(){
  if(state==='play')return;
  resetLevel();
  P={x:220,y:460-FEET,vx:0,vy:0,st:'run',ax:0,ay:0,L:0,anim:0,face:1,rot:0,webT:1,coy:0,jumping:false,spin:0};
  camX=P.x-W*.4;score=0;orbsGot=0;bonus=0;maxX=P.x;chain=0;parts=[];pops=[];shake=0;prevWant=false;jumpBuf=0;hintT=9;
  state='play';
  $('menu').classList.add('hide');$('over').classList.add('hide');
  for(const id of ['hudL','hudR','hint'])$(id).classList.remove('hide');
  $('hint').style.opacity=1;
  if(touchy)for(const id of ['tl','tr','tj','tw'])$(id).classList.remove('hide');
  lines=[];for(let i=0;i<16;i++)lines.push({x:rnd(0,W),y:rnd(0,H),len:rnd(90,260),sp:rnd(.7,1.3)});
}
function die(){
  if(P.st==='dead')return;
  P.st='dead';P.vy=Math.min(P.vy,-260);P.vx*=.4;deadT=0;chain=0;shake=REDUCE?0:.6;
  pop('AAAAH!',P.x,Math.min(P.y,700),{burst:true,col:PINK,sz:50});
}
function gameOver(){
  state='over';overAt=performance.now();
  const total=Math.round(score);
  if(total>best){best=total;try{localStorage.setItem('scarletBest',best)}catch(e){}}
  $('best').textContent=best;
  const words=['AAAH!','SPLAT!','OOPS!','FALLEN!'];
  $('overWord').textContent=words[(Math.random()*words.length)|0];
  $('overTxt').textContent='SCORE '+total+(total>=best&&total>0?'  ·  NEW BEST!':'  ·  BEST '+best);
  burstPts($('burst'));
  $('over').classList.remove('hide');
  for(const id of ['hint','chain','flash','tl','tr','tj','tw'])$(id).classList.add('hide');
  $('retryBtn').focus({preventScroll:true});
}
function burstPts(el){let s='';const n=16;for(let i=0;i<n*2;i++){const a=i/(n*2)*Math.PI*2-Math.PI/2,r=(i%2?95:150)*(.9+Math.random()*.2);s+=(260+Math.cos(a)*r*1.5).toFixed(1)+','+(150+Math.sin(a)*r).toFixed(1)+' '}el.setAttribute('points',s.trim())}

/* ---------- effects ---------- */
function pop(text,x,y,o){pops.push(Object.assign({text,x,y,t:0,life:.95,col:YEL,tc:INK,rot:rnd(-.2,.2),sz:40,burst:false,j:Array.from({length:12},()=>.82+Math.random()*.3)},o))}
function spark(x,y,n,cols,sp){for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,v=rnd(.3,1)*sp;parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-sp*.2,life:rnd(.3,.7),max:.7,c:cols[(Math.random()*cols.length)|0],r:rnd(2.5,5.5)})}}

/* ---------- physics ---------- */
const runSpeed=()=>Math.min(520,330+maxX/70);
function roofUnder(x){for(const b of buildings){if(x>=b.x-4&&x<=b.x+b.w+4)return b}return null}
function pickAnchor(){
  if(aimWorld){
    let dx=aimWorld.x-P.x,dy=aimWorld.y-P.y;const d=Math.hypot(dx,dy)||1;
    if(d>540){dx*=540/d;dy*=540/d}
    if(dy>-70)dy=-70;
    return{x:P.x+dx,y:Math.max(0,P.y+dy),kind:'aim'};
  }
  const f=P.face||1,ix=P.x+f*150+P.vx*.12,iy=Math.max(24,P.y-250);
  let best=null,bd=150;
  for(const b of buildings){
    if(b.x>P.x+560||b.x+b.w<P.x-560)continue;
    for(const cx of [b.x,b.x+b.w]){
      const cy=b.roof,dx=(cx-P.x)*f;
      if(cy-P.y>-90||dx<30||Math.hypot(cx-P.x,cy-P.y)>470)continue;
      const d=Math.hypot(cx-ix,cy-iy);
      if(d<bd){bd=d;best={x:cx,y:cy-4,kind:'building'}}
    }
  }
  return best||{x:ix,y:iy,kind:'sky'};
}
function shoot(){
  if(P.st==='dead'||P.st==='swing')return;
  const a=pickAnchor();
  P.ax=a.x;P.ay=a.y;P.L=Math.max(80,Math.hypot(a.x-P.x,a.y-P.y));P.webT=0;
  if(P.st==='run'){P.vy=-360;P.y-=2}
  P.st='swing';P.jumping=false;chain++;
  if(chain>=2){bonus+=chain*5}
  pop('THWIP!',P.x+90*P.face,P.y-130,{rot:-.18,sz:32,burst:true,life:.6});
  spark(P.ax,P.ay,8,['#fff',CYAN],180);
  hintT=Math.min(hintT,1.5);
}
function releaseWeb(boost){
  if(P.st!=='swing')return;
  P.st='air';
  if(boost){P.vy=Math.min(P.vy,0)-300;P.jumping=false}
  const sp=Math.hypot(P.vx,P.vy);
  if(sp>720&&whooshCD<=0){pop('WHOOSH!',P.x,P.y-80,{rot:-.1,sz:44,col:CYAN,burst:true});whooshCD=3}
}
function land(b){
  const fell=P.vy;
  P.y=b.roof-FEET;P.vy=0;
  if(P.st==='swing')P.st='run';else P.st='run';
  P.jumping=false;
  spark(P.x,b.roof,fell>500?14:6,['#fff',YEL],140);
  if(chain>=2){const bn=chain*10;bonus+=bn;pop('NICE! +'+bn,P.x,P.y-70,{sz:36,col:PINK,burst:true})}
  chain=0;
}
function collide(px,py){
  for(const b of buildings){
    if(b.x>P.x+200||b.x+b.w<P.x-200)continue;
    const l=P.x-HW,r=P.x+HW,bot=P.y+FEET;
    if(r<=b.x||l>=b.x+b.w||bot<=b.roof)continue;
    const prevBot=py+FEET;
    if((prevBot<=b.roof+3||bot-b.roof<=16)&&(P.vy>=-100||prevBot<=b.roof+3)){land(b);continue}
    if(px+HW<=b.x+2)P.x=b.x-HW;
    else if(px-HW>=b.x+b.w-2)P.x=b.x+b.w+HW;
    else P.y=b.roof-FEET;
    if(Math.abs(P.vx)>420&&bumpCD<=0){pop('WHAM!',P.x,P.y-60,{sz:44,col:RED,tc:'#fff',burst:true});shake=REDUCE?0:.35;bumpCD=1}
    P.vx=P.vx>0?-P.vx*.12:Math.abs(P.vx)*.12;
  }
}
function update(dt){
  t+=dt;whooshCD-=dt;bumpCD-=dt;
  updateFx(dt);
  if(state==='menu'){camX+=dt*50;return}
  const left=keys.ArrowLeft||keys.KeyA||keys.TL,right=keys.ArrowRight||keys.KeyD||keys.TR;
  const dir=(right?1:0)-(left?1:0);
  const reelIn=keys.ArrowUp||keys.KeyW,reelOut=keys.ArrowDown||keys.KeyS;
  if(dir&&P.st!=='dead')P.face=dir;
  jumpBuf-=dt;
  if(P.st==='dead'){
    deadT+=dt;P.vy+=G*dt;P.x+=P.vx*dt;P.y+=P.vy*dt;P.spin+=dt*9;
    if(deadT>1&&state==='play')gameOver();
    updateCamera(dt);return;
  }
  const want=!!(webKey()||mouseDown);
  if(want&&!prevWant)shoot();
  if(!want&&prevWant&&P.st==='swing')releaseWeb(false);
  prevWant=want;
  const sp=runSpeed();
  // jump
  if(P.st==='run')P.coy=.1;else P.coy-=dt;
  if(jumpBuf>0){
    if(P.st==='run'||(P.st==='air'&&P.coy>0&&!P.jumping)){P.vy=-640;P.st='air';P.jumping=true;P.coy=0;jumpBuf=0;spark(P.x,P.y+FEET,6,['#fff',CYAN],120)}
    else if(P.st==='swing'){releaseWeb(true);jumpBuf=0;prevWant=true}
  }
  if(P.jumping&&!jumpHeld&&P.vy<-260){P.vy*=.55;P.jumping=false}
  const px=P.x,py=P.y;
  if(P.st==='run'){
    P.vx+=(dir*sp-P.vx)*Math.min(1,dt*(dir?9:13));
    P.x+=P.vx*dt;P.anim+=dt*Math.abs(P.vx)/24;
    const b=roofUnder(P.x);
    if(!b){P.st='air';P.vy=0}else P.y=b.roof-FEET;
    if(b&&Math.abs(P.vx)>sp*.6&&Math.random()<dt*14)parts.push({x:P.x-P.face*8,y:b.roof,vx:-P.face*40,vy:-30,life:.35,max:.35,c:'#fff',r:3});
  }else{
    P.vy+=G*dt;
    if(P.st==='air'){
      if(dir){if(dir*P.vx<sp*1.2)P.vx+=dir*1200*dt}else P.vx*=1-.35*dt;
    }else{ // swing
      if(dir)P.vx+=dir*800*dt;
      if(reelIn)P.L-=260*dt;if(reelOut)P.L+=260*dt;
      P.L=clamp(P.L,70,560);
      P.webT+=dt;
    }
    const spd=Math.hypot(P.vx,P.vy);if(spd>980){P.vx*=980/spd;P.vy*=980/spd}
    P.x+=P.vx*dt;P.y+=P.vy*dt;
    if(P.st==='swing'){
      const dx=P.x-P.ax,dy=P.y-P.ay,d=Math.hypot(dx,dy)||1;
      if(d>P.L){
        const nx=dx/d,ny=dy/d;P.x=P.ax+nx*P.L;P.y=P.ay+ny*P.L;
        const vr=P.vx*nx+P.vy*ny;if(vr>0){P.vx-=vr*nx;P.vy-=vr*ny}
      }
    }
    collide(px,py);
    if(P.st==='air'||P.st==='swing')P.anim+=dt*8;
  }
  maxX=Math.max(maxX,P.x);
  // orbs
  for(const o of orbs){
    if(o.got||Math.abs(o.x-P.x)>60)continue;
    if(Math.hypot(o.x-P.x,o.y-(P.y-6))<34){o.got=true;orbsGot++;spark(o.x,o.y,10,[YEL,'#fff',CYAN],220);pop('+25',o.x,o.y-20,{sz:30,burst:false,life:.7,tc:INK})}
  }
  score=Math.max(0,(maxX-220)/40)+orbsGot*25+bonus;
  genUntil(P.x+3200);
  if(P.y>820)die();
  // falling hint
  if(P.st==='air'&&P.vy>520&&P.y>520&&!want){flashT=.3;}
  if(flashT>0)flashT-=dt;
  if(P.st==='swing'&&(Math.abs(P.vx)>740)&&whooshCD<=0){pop('WHOOSH!',P.x,P.y-80,{rot:-.1,sz:44,col:CYAN,burst:true});whooshCD=3}
  hintT-=dt;
  updateCamera(dt);
  updateHud();
}
function updateCamera(dt){
  const target=P.x-W*(.4)+P.vx*.12;
  camX+=(target-camX)*Math.min(1,dt*7);
  shake=Math.max(0,shake-dt*1.6);
}
let lastScore=-1,lastChain=-1;
function updateHud(){
  const s=Math.round(score);if(s!==lastScore){lastScore=s;$('score').textContent=s}
  if(chain!==lastChain){lastChain=chain;const c=$('chain');if(chain>=2){c.style.display='block';$('chainN').textContent=chain}else c.style.display='none'}
  $('flash').style.display=flashT>0&&state==='play'&&P.st!=='dead'?'block':'none';
  $('hint').style.opacity=hintT>0?1:0;
}
function updateFx(dt){
  for(let i=parts.length-1;i>=0;i--){const p=parts[i];p.life-=dt;if(p.life<=0){parts.splice(i,1);continue}p.vy+=500*dt;p.x+=p.vx*dt;p.y+=p.vy*dt}
  for(let i=pops.length-1;i>=0;i--){const p=pops[i];p.t+=dt;p.y-=18*dt;if(p.t>p.life)pops.splice(i,1)}
  if(!REDUCE&&state!=='menu'){
    const sp=P?Math.hypot(P.vx,P.vy):0;
    for(const l of lines){l.x-=sp*l.sp*dt*1.1+60*dt;if(l.x+l.len<0){l.x=W+rnd(0,300);l.y=rnd(0,H)}}
  }
}

/* ---------- drawing: sky & skyline ---------- */
function star(c,cx,cy,R,r,n,j,rot){c.beginPath();for(let i=0;i<n*2;i++){const a=i/(n*2)*Math.PI*2+(rot||0),rad=(i%2?r:R)*(j?j[i%j.length]:1);const x=cx+Math.cos(a)*rad,y=cy+Math.sin(a)*rad;i?c.lineTo(x,y):c.moveTo(x,y)}c.closePath()}
function drawSky(){
  const g=ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0,'#14004d');g.addColorStop(.42,'#7b12d9');g.addColorStop(.8,'#ff2bd6');g.addColorStop(1,'#ff9a3c');
  ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  const mx=W*.74,my=DY+190;
  // comic sunburst rays
  ctx.save();ctx.translate(mx,my);ctx.rotate(REDUCE?0:t*.025);
  ctx.fillStyle='rgba(255,255,255,.075)';const R=Math.hypot(W,H)*1.1;
  for(let i=0;i<22;i++){const a=i/22*Math.PI*2;ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,R,a,a+Math.PI/22);ctx.closePath();ctx.fill()}
  ctx.restore();
  // halftone sky
  ctx.save();ctx.globalAlpha=.2;ctx.fillStyle=HT;ctx.fillRect(0,0,W,H*.72);ctx.restore();
  // sparkles
  for(let i=0;i<34;i++){
    const x=(hash(i)*W*1.2-camX*.03*(1+hash(i+9)))%(W*1.2),y=hash(i+50)*(H*.55);
    const tw=.5+.5*Math.sin(t*2+i*3.1),r=2+hash(i+80)*4*tw;
    ctx.fillStyle=i%3?'#fff':CYAN;star(ctx,(x+W*1.2)%(W*1.2)-W*.1,y,r*1.8,r*.4,4);ctx.fill();
  }
  // moon
  ctx.save();ctx.shadowColor=CYAN;ctx.shadowBlur=60;
  const mg=ctx.createLinearGradient(mx-110,my-110,mx+110,my+110);mg.addColorStop(0,'#fff9a0');mg.addColorStop(1,'#ff9a3c');
  ctx.fillStyle=mg;ctx.beginPath();ctx.arc(mx,my,112,0,7);ctx.fill();ctx.restore();
  ctx.save();ctx.beginPath();ctx.arc(mx,my,112,0,7);ctx.clip();
  ctx.fillStyle='rgba(255,43,214,.35)';for(const [cx,cy,r] of [[-40,-30,26],[35,10,18],[-10,50,14],[50,-55,12]]){ctx.beginPath();ctx.arc(mx+cx,my+cy,r,0,7);ctx.fill()}
  ctx.globalAlpha=.55;ctx.fillStyle=HT;ctx.fillRect(mx-10,my-30,140,160);ctx.restore();
  ctx.lineWidth=7;ctx.strokeStyle=INK;ctx.beginPath();ctx.arc(mx,my,112,0,7);ctx.stroke();
}
function skyline(f,col,edge,hMin,hMax,step,lit){
  const off=camX*f,i0=Math.floor(off/step)-1,base=DY+720;
  for(let i=i0;i<i0+W/step+3;i++){
    const w=step*(.7+hash(i*f+3)*.5),h=hMin+hash(i*7.3+f*100)*(hMax-hMin),x=i*step-off,y=base-h;
    ctx.fillStyle=col;ctx.fillRect(x,y,w+1,h+(H-base)+4);
    ctx.fillStyle=edge;ctx.fillRect(x,y,w+1,3);
    if(lit){for(let yy=y+14;yy<base-10;yy+=20)for(let xx=x+6;xx<x+w-8;xx+=14){if(hash(xx*.37+yy*1.7+i)>.72){ctx.fillStyle=hash(xx+yy)>.5?'#ffe600':CYAN;ctx.fillRect(xx,yy,6,8)}}}
  }
}

/* ---------- drawing: buildings & props ---------- */
function drawBuilding(b){
  const {x,w,roof,pal}=b,h=900-roof;
  ctx.fillStyle=INK;ctx.fillRect(x+12,roof+12,w,h);
  ctx.fillStyle=pal.c;ctx.fillRect(x,roof,w,h);
  ctx.fillStyle=pal.d;ctx.fillRect(x+w*.72,roof,w*.28,h);
  ctx.save();ctx.beginPath();ctx.rect(x,roof,w,h);ctx.clip();
  ctx.globalAlpha=.4;ctx.fillStyle=HT;ctx.fillRect(x+w*.5,roof,w*.5,h);
  const bg=ctx.createLinearGradient(0,roof,0,roof+360);bg.addColorStop(0,'rgba(255,255,255,.22)');bg.addColorStop(1,'rgba(255,255,255,0)');
  ctx.globalAlpha=1;ctx.fillStyle=bg;ctx.fillRect(x,roof,w,360);
  // windows
  const gx=x+(w-b.cols*34)/2;
  for(let j=0;j<b.rows;j++)for(let i=0;i<b.cols;i++){
    const wx=gx+i*34+5,wy=roof+30+j*46;
    const on=b.lit[j*b.cols+i];
    ctx.fillStyle=on?pal.w:'#1a0a55';ctx.fillRect(wx,wy,22,30);
    ctx.lineWidth=3;ctx.strokeStyle=INK;ctx.strokeRect(wx,wy,22,30);
    if(on){ctx.fillStyle='rgba(255,255,255,.55)';ctx.fillRect(wx+3,wy+3,6,10)}
  }
  ctx.restore();
  ctx.lineWidth=6;ctx.strokeStyle=INK;ctx.lineJoin='miter';ctx.strokeRect(x,roof,w,h);
  // vertical neon tube
  if(b.tube){ctx.save();ctx.shadowColor=pal.n;ctx.shadowBlur=18;ctx.fillStyle=pal.n;ctx.fillRect(x+w-14,roof+18,6,Math.min(h,320));ctx.restore()}
  // antenna
  if(b.ant>=0){const ax=x+b.ant;ctx.strokeStyle=INK;ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(ax,roof-8);ctx.lineTo(ax,roof-70);ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=2.5;ctx.stroke();
    const bl=Math.sin(t*5+b.x)>0;ctx.fillStyle=bl?RED:'#7a0010';ctx.beginPath();ctx.arc(ax,roof-72,6,0,7);ctx.fill();ctx.lineWidth=3;ctx.strokeStyle=INK;ctx.stroke()}
  // water tank
  if(b.tank>=0){const tx=x+b.tank;ctx.strokeStyle=INK;ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(tx-16,roof-8);ctx.lineTo(tx-20,roof-34);ctx.moveTo(tx+16,roof-8);ctx.lineTo(tx+20,roof-34);ctx.stroke();
    ctx.fillStyle='#ff9a3c';ctx.fillRect(tx-24,roof-72,48,40);ctx.lineWidth=4;ctx.strokeRect(tx-24,roof-72,48,40);
    ctx.fillStyle=pal.d;ctx.beginPath();ctx.moveTo(tx-28,roof-72);ctx.lineTo(tx,roof-92);ctx.lineTo(tx+28,roof-72);ctx.closePath();ctx.fill();ctx.stroke()}
  // roof neon strip
  ctx.save();ctx.shadowColor=pal.n;ctx.shadowBlur=26;ctx.fillStyle=pal.n;ctx.fillRect(x-5,roof-10,w+10,11);ctx.restore();
  ctx.lineWidth=3.5;ctx.strokeStyle=INK;ctx.strokeRect(x-5,roof-10,w+10,11);
  // rooftop sign
  if(b.sign){const s=b.sign,sx=x+s.x,fl=Math.sin(t*3+s.ph)>-.85?1:.35;
    ctx.strokeStyle=INK;ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(sx+10,roof-10);ctx.lineTo(sx+10,roof-44);ctx.moveTo(sx+s.t.length*17,roof-10);ctx.lineTo(sx+s.t.length*17,roof-44);ctx.stroke();
    ctx.font='34px Bangers, Impact, sans-serif';const tw=ctx.measureText(s.t).width+22;
    ctx.fillStyle=INK;ctx.fillRect(sx-4,roof-92,tw,50);
    ctx.save();ctx.globalAlpha=fl;ctx.shadowColor=pal.n;ctx.shadowBlur=20;ctx.lineWidth=4;ctx.strokeStyle=pal.n;ctx.strokeRect(sx-4,roof-92,tw,50);
    ctx.fillStyle=pal.n==='#ffe600'?'#fff':pal.n;ctx.textBaseline='middle';ctx.fillText(s.t,sx+7,roof-66);ctx.restore();}
}
function drawOrb(o){
  const bob=Math.sin(t*3+o.ph)*5,x=o.x,y=o.y+bob;
  ctx.save();ctx.shadowColor=YEL;ctx.shadowBlur=22;
  ctx.fillStyle=YEL;ctx.beginPath();ctx.arc(x,y,13,0,7);ctx.fill();ctx.restore();
  ctx.lineWidth=4;ctx.strokeStyle=INK;ctx.beginPath();ctx.arc(x,y,13,0,7);ctx.stroke();
  ctx.fillStyle='#fff';star(ctx,x-3,y-3,7,2,4);ctx.fill();
}

/* ---------- drawing: hero ---------- */
function limb(a,b,c,w,col){
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);if(c)ctx.lineTo(c[0],c[1]);
  ctx.strokeStyle=INK;ctx.lineWidth=w+5;ctx.stroke();
  ctx.strokeStyle=col;ctx.lineWidth=w;ctx.stroke();
}
function drawLeg(hx,hy,a,b,boot){
  const k=[hx+Math.sin(a)*18,hy+Math.cos(a)*18],f=[k[0]+Math.sin(a+b)*18,k[1]+Math.cos(a+b)*18];
  limb([hx,hy],k,f,8,RED);
  ctx.fillStyle=boot;ctx.strokeStyle=INK;ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(f[0]+3,f[1]+1,8,4.6,0,0,7);ctx.fill();ctx.stroke();
}
function drawArm(sx,sy,a,b){
  const e=[sx+Math.sin(a)*14,sy+Math.cos(a)*14],h=[e[0]+Math.sin(a+b)*13,e[1]+Math.cos(a+b)*13];
  limb([sx,sy],e,h,6.5,RED);
  ctx.fillStyle=CYAN;ctx.strokeStyle=INK;ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(h[0],h[1],4.6,0,7);ctx.fill();ctx.stroke();
}
function drawHero(o){
  const {x,y,face,st,anim,vx,vy,sc}=o;let rot=o.rot||0;
  const bob=st==='run'&&Math.abs(vx)>30?Math.abs(Math.sin(anim))*-3:(st==='run'?Math.sin(t*3)*1:0);
  ctx.save();ctx.translate(x,y+bob);ctx.rotate(rot);ctx.scale(face*sc,sc);
  // local velocity for scarf
  const c=Math.cos(-rot),s=Math.sin(-rot);let lvx=(vx*c-vy*s)*face,lvy=vx*s+vy*c;
  const sl=Math.hypot(lvx,lvy);let tdx=-1,tdy=.15;if(sl>60){tdx=-lvx/sl;tdy=-lvy/sl}
  const len=clamp(22+sl*.055,22,60),wv=Math.sin(t*14)*5,nx=-2,ny=-28;
  const ex=nx+tdx*len,ey=ny+tdy*len,px=-tdy,py=tdx;
  ctx.save();ctx.lineCap='round';ctx.shadowColor=CYAN;ctx.shadowBlur=14;
  ctx.beginPath();ctx.moveTo(nx,ny);ctx.bezierCurveTo(nx+tdx*len*.4+px*wv,ny+tdy*len*.4+py*wv,nx+tdx*len*.75-px*wv,ny+tdy*len*.75-py*wv,ex,ey);
  ctx.strokeStyle=INK;ctx.lineWidth=11;ctx.stroke();ctx.shadowBlur=0;ctx.strokeStyle=CYAN;ctx.lineWidth=6;ctx.stroke();ctx.restore();
  // limbs
  let la,lb,la2,lb2,aa,ab,aa2,ab2;
  if(st==='run'){
    if(Math.abs(vx)>30){const p=anim;
      la=.85*Math.sin(p);lb=-(.35+.6*(.5+.5*Math.sin(p+1.6)));la2=.85*Math.sin(p+Math.PI);lb2=-(.35+.6*(.5+.5*Math.sin(p+Math.PI+1.6)));
      aa=.9*Math.sin(p+Math.PI);ab=.9;aa2=.9*Math.sin(p);ab2=.9;
    }else{la=.1;lb=-.05;la2=-.1;lb2=-.05;aa=.15;ab=.2;aa2=-.12;ab2=.2}
  }else if(st==='dead'){
    const p=o.spin||0;la=Math.sin(p)*1.1;lb=-.5;la2=Math.sin(p+2)*1.1;lb2=-.7;aa=Math.sin(p+1)*2;ab=.5;aa2=Math.sin(p+3)*2;ab2=.5;
  }else{
    const w=Math.sin(t*7)*.08;la=.55+w;lb=-1;la2=-.4-w;lb2=-.55;aa=-.7;ab=-.3;aa2=.6;ab2=.8;
  }
  drawArm(2,-27,aa2,ab2); // back arm
  drawLeg(-1,2,la2,lb2,'#1b1b2f');
  // torso
  ctx.beginPath();ctx.moveTo(-10,-28);ctx.quadraticCurveTo(0,-33,10,-28);ctx.lineTo(7,2);ctx.quadraticCurveTo(0,6,-7,2);ctx.closePath();
  ctx.fillStyle=RED;ctx.fill();
  ctx.save();ctx.clip();ctx.fillStyle='rgba(120,0,20,.55)';ctx.fillRect(1,-34,12,42);
  ctx.strokeStyle=INK;ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(0,-30);ctx.lineTo(0,4);
  for(const yy of [-22,-14,-6]){ctx.moveTo(-10,yy);ctx.quadraticCurveTo(0,yy+5,10,yy)}ctx.stroke();ctx.restore();
  ctx.lineWidth=3.5;ctx.strokeStyle=INK;ctx.stroke();
  // lightning emblem + belt
  ctx.fillStyle=YEL;ctx.beginPath();ctx.moveTo(3,-26);ctx.lineTo(-3,-16);ctx.lineTo(0,-16);ctx.lineTo(-2,-8);ctx.lineTo(4,-19);ctx.lineTo(1,-19);ctx.closePath();ctx.fill();ctx.lineWidth=1.5;ctx.stroke();
  ctx.fillStyle=YEL;ctx.fillRect(-7,-2,14,4);ctx.lineWidth=1.5;ctx.strokeRect(-7,-2,14,4);
  drawLeg(1,2,la,lb,'#1b1b2f');
  // head
  ctx.beginPath();ctx.arc(1,-40,10.5,0,7);ctx.fillStyle=RED;ctx.fill();
  ctx.save();ctx.clip();ctx.fillStyle='rgba(120,0,20,.5)';ctx.fillRect(5,-52,8,24);
  ctx.strokeStyle=INK;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(1,-51);ctx.lineTo(1,-30);ctx.moveTo(-10,-40);ctx.quadraticCurveTo(1,-36,12,-40);ctx.moveTo(-9,-46);ctx.quadraticCurveTo(1,-43,11,-46);ctx.stroke();ctx.restore();
  ctx.lineWidth=3.5;ctx.strokeStyle=INK;ctx.beginPath();ctx.arc(1,-40,10.5,0,7);ctx.stroke();
  ctx.fillStyle='#fff';ctx.lineWidth=2;
  for(const [ex2,ey2,rx,ry] of [[4,-41.5,4.4,2.7],[10,-40,3.4,2.3]]){ctx.beginPath();ctx.ellipse(ex2,ey2,rx,ry,-.3,0,7);ctx.fill();ctx.stroke()}
  drawArm(2,-27,aa,ab); // front arm (for swing, replaced below)
  ctx.restore();
}

function drawPlayer(){
  let rot=0;
  if(P.st==='run')rot=Math.abs(P.vx)>30?.2:0;
  else if(P.st==='swing'){const dx=P.ax-P.x,dy=P.ay-P.y;rot=Math.atan2(dx,-dy)*.55}
  else if(P.st==='air')rot=clamp(P.vy/1600,-.3,.5);
  else if(P.st==='dead')rot=P.spin*P.face;
  const base={x:P.x,y:P.y,face:P.face,st:P.st,anim:P.anim,vx:P.vx,vy:P.vy,sc:HS,rot,spin:P.spin};
  if(P.st==='swing'){
    // sky/anchor splat
    ctx.save();ctx.shadowColor=CYAN;ctx.shadowBlur=16;ctx.fillStyle='#fff';star(ctx,P.ax,P.ay,11,4,6);ctx.fill();ctx.restore();
    ctx.lineWidth=3;ctx.strokeStyle=INK;star(ctx,P.ax,P.ay,11,4,6);ctx.stroke();
    // shoulder & hand in world
    const c=Math.cos(rot),s=Math.sin(rot),lx=2*P.face*HS,ly=-27*HS;
    const sh=[P.x+lx*c-ly*s,P.y+lx*s+ly*c];
    const dx=P.ax-sh[0],dy=P.ay-sh[1],d=Math.hypot(dx,dy)||1,hand=[sh[0]+dx/d*26*HS,sh[1]+dy/d*26*HS];
    // draw hero (its own front arm is covered by the raised arm below)
    drawHero(base);
    limb(sh,[sh[0]+dx/d*13*HS,sh[1]+dy/d*13*HS],hand,6.5*HS,RED);
    ctx.fillStyle=CYAN;ctx.strokeStyle=INK;ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(hand[0],hand[1],4.8,0,7);ctx.fill();ctx.stroke();
    // web
    const u=clamp(P.webT/.09,0,1),ex=hand[0]+(P.ax-hand[0])*u,ey=hand[1]+(P.ay-hand[1])*u;
    ctx.lineCap='round';ctx.beginPath();ctx.moveTo(hand[0],hand[1]);ctx.lineTo(ex,ey);
    ctx.strokeStyle=INK;ctx.lineWidth=7;ctx.stroke();
    ctx.save();ctx.shadowColor=CYAN;ctx.shadowBlur=14;ctx.strokeStyle='#fff';ctx.lineWidth=3.2;ctx.stroke();ctx.restore();
  }else drawHero(base);
}
function drawReticle(){
  if(P.st==='swing'||P.st==='dead')return;
  const a=pickAnchor(),p=.5+.5*Math.sin(t*6);
  ctx.save();ctx.setLineDash([4,9]);ctx.strokeStyle='rgba(255,255,255,.35)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(P.x,P.y-27);ctx.lineTo(a.x,a.y);ctx.stroke();ctx.setLineDash([]);
  ctx.shadowColor=CYAN;ctx.shadowBlur=12;ctx.strokeStyle=a.kind==='building'?YEL:CYAN;ctx.lineWidth=3;
  ctx.beginPath();ctx.arc(a.x,a.y,9+p*3,0,7);ctx.stroke();
  ctx.beginPath();ctx.moveTo(a.x-17,a.y);ctx.lineTo(a.x-7,a.y);ctx.moveTo(a.x+7,a.y);ctx.lineTo(a.x+17,a.y);ctx.moveTo(a.x,a.y-17);ctx.lineTo(a.x,a.y-7);ctx.moveTo(a.x,a.y+7);ctx.lineTo(a.x,a.y+17);ctx.stroke();
  ctx.restore();
}
function drawFx(){
  for(const p of parts){const a=clamp(p.life/p.max,0,1);ctx.globalAlpha=a;ctx.fillStyle=p.c;ctx.beginPath();ctx.arc(p.x,p.y,p.r*(.4+a*.6),0,7);ctx.fill()}
  ctx.globalAlpha=1;
  for(const p of pops){
    const u=p.t/p.life,sc=u<.14?u/.14*1.25:(u<.25?1.25-(u-.14)/.11*.25:1),al=u>.72?1-(u-.72)/.28:1;
    ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.rot);ctx.scale(sc,sc);ctx.globalAlpha=al;
    ctx.font=p.sz+'px Bangers, Impact, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    const tw=ctx.measureText(p.text).width;
    if(p.burst){star(ctx,0,0,tw/2+34,tw/2*.55+16,12,p.j);ctx.fillStyle=p.col;ctx.fill();ctx.lineWidth=5;ctx.strokeStyle=INK;ctx.lineJoin='round';ctx.stroke();
      ctx.lineWidth=5;ctx.strokeStyle=INK;ctx.strokeText(p.text,0,2);ctx.fillStyle=p.tc;ctx.fillText(p.text,0,2)}
    else{ctx.lineWidth=6;ctx.strokeStyle=INK;ctx.lineJoin='round';ctx.strokeText(p.text,0,0);ctx.fillStyle=p.col;ctx.fillText(p.text,0,0)}
    ctx.restore();
  }
  ctx.textAlign='start';ctx.textBaseline='alphabetic';
}

/* ---------- frame ---------- */
function render(){
  ctx.setTransform(S,0,0,S,0,0);
  drawSky();
  skyline(.1,'#3d0f9e','#00f0ff',230,430,86,false);
  skyline(.26,'#26087a','#ff2bd6',150,330,74,true);
  ctx.save();
  const sx=shake>0?rnd(-1,1)*shake*14:0,sy=shake>0?rnd(-1,1)*shake*10:0;
  ctx.translate(-camX+sx,DY+sy);
  const l=camX-60,r=camX+W+60;
  for(const b of buildings)if(b.x+b.w+20>l&&b.x-20<r)drawBuilding(b);
  for(const o of orbs)if(!o.got&&o.x>l&&o.x<r)drawOrb(o);
  if(state==='menu'){
    // poster hero swinging from the sky
    const narrow=W<900,ax=camX+W*(narrow?.5:.17),ay=(narrow?H*.46:H*.06)-DY,L=H*(narrow?.2:.36),th=.55*Math.sin(t*1.7);
    const hx=ax+Math.sin(th)*L,hy=ay+Math.cos(th)*L;
    const vx=Math.cos(th)*.75*1.7*L*Math.cos(t*1.7)*1,vy=0;
    const rot=Math.atan2(ax-hx,-(ay-hy))*.55,sc=narrow?1.5:2;
    ctx.save();ctx.translate(hx,hy);ctx.scale(sc,sc);ctx.translate(-hx,-hy);
    // draw hero + web at poster scale
    const c=Math.cos(rot),s=Math.sin(rot),shx=hx+2*c+27*s,shy=hy+2*s-27*c;
    const dx=ax-shx,dy=ay-shy,d=Math.hypot(dx,dy),hand=[shx+dx/d*26,shy+dy/d*26];
    ctx.restore();
    // web (screen scale)
    const k=sc,Hx=hx+(hand[0]-hx)*k,Hy=hy+(hand[1]-hy)*k;
    ctx.save();ctx.shadowColor=CYAN;ctx.shadowBlur=18;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(Hx,Hy);ctx.lineTo(ax,ay);ctx.strokeStyle=INK;ctx.lineWidth=11;ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.stroke();
    ctx.fillStyle='#fff';star(ctx,ax,ay,18,6,6);ctx.fill();ctx.restore();ctx.lineWidth=4;ctx.strokeStyle=INK;star(ctx,ax,ay,18,6,6);ctx.stroke();
    ctx.save();ctx.translate(hx,hy);ctx.scale(sc,sc);ctx.translate(-hx,-hy);
    drawHero({x:hx,y:hy,face:1,st:'swing',anim:t*3,vx:Math.cos(t*1.7)*520,vy:80,sc:1,rot});
    const hand2=[hand[0],hand[1]];
    limb([shx,shy],[shx+dx/d*13,shy+dy/d*13],hand2,6.5,RED);
    ctx.fillStyle=CYAN;ctx.strokeStyle=INK;ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(hand2[0],hand2[1],4.8,0,7);ctx.fill();ctx.stroke();
    ctx.restore();
  }else if(P){
    drawReticle();
    drawPlayer();
  }
  drawFx();
  ctx.restore();
  // speed lines
  if(state!=='menu'&&P&&!REDUCE){
    const sp=Math.hypot(P.vx,P.vy);
    if(sp>430){const a=clamp((sp-430)/450,0,.5);ctx.lineCap='round';
      for(const ln of lines){ctx.strokeStyle='rgba(255,255,255,'+a+')';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(ln.x,ln.y);ctx.lineTo(ln.x+ln.len*(sp/700),ln.y);ctx.stroke()}}
  }
}
let last=performance.now();
function loop(now){
  const dt=Math.min(.033,(now-last)/1000);last=now;
  update(dt/2);update(dt/2);
  render();
  requestAnimationFrame(loop);
}
resetLevel();camX=0;
requestAnimationFrame(loop);
})();
