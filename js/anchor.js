/* ============================================================
   RIF · ЯКОРЬ: установка на свободную клетку, спуск/подъём,
   глубина, звук, сеть, отрисовка люка/стойки/лебёдки.
   • Якорь ставится на свободную клетку рядом с плотом и
     добавляет её в S.tiles (согласовано с input.js и gameplay.js);
   • addCell / removeCell / hasCell / tileAction / drawOnRaft;
   • плавный спуск до дна → плот плавно стоит; подъём → плот
     плавно идёт, как только якорь оторвался от дна;
   • управление якорем — только подойдя ближе к нему.
   ============================================================ */
(function(){
'use strict';
const KIT='raft_kit',ANC='anchor';
const ST={UP:0,LOW:1,DOWN:2,RAISE:3};
const ST_NAME=['поднят','опускается','на дне','поднимается'];
let A={cells:{}},ease=1,BTN=[],locks={},hoverBtn=false;
let panelEl=null,uiRefs=null,styled=false;
const ANCH_REACH=70;
const HOLE={x:-6,y:8,rx:11,ry:8};
const BTN_UP={x:17,y:-9},BTN_DN={x:17,y:4},BTN_W=11,BTN_H=11;
const clamp01=v=>v<0?0:v>1?1:v;
const key=(a,b)=>a+','+b;
const tileXY=k=>{const a=k.split(',');return[+a[0],+a[1]]};
const now=()=>performance.now()/1000;
const moving=c=>c&&(c.st===ST.LOW||c.st===ST.RAISE);
const anyDown=()=>{for(const k in A.cells)if(A.cells[k].st===ST.DOWN)return true;return false};
function nearAnchor(k){
 const[tx,ty]=tileXY(k);
 return Math.hypot(ME.x-tx*TS,ME.y-ty*TS)<=ANCH_REACH;
}

/* ---------- иконки предметов ---------- */
function drawKitShape(c,r){
 c.save();c.lineJoin='round';
 for(let i=0;i<3;i++){
  const y=-r*.62+i*r*.55,h=((i*37)%13)/13;
  const d=c.createLinearGradient(0,y,0,y+r*.44);
  d.addColorStop(0,'hsl('+(26+h*8)+','+(44+h*10)+'%,'+(32+h*12)+'%)');
  d.addColorStop(1,'hsl('+(26+h*8)+','+(44+h*10)+'%,'+(22+h*8)+'%)');
  c.fillStyle=d;c.beginPath();c.roundRect(-r*1.15,y,r*2.3,r*.44,2);c.fill();
  c.strokeStyle='rgba(28,14,5,.5)';c.lineWidth=1;c.stroke();
 }
 c.strokeStyle='#c9ac72';c.lineWidth=r*.16;c.lineCap='round';
 c.beginPath();c.moveTo(-r*.55,-r*.85);c.lineTo(-r*.55,r*.85);
 c.moveTo(r*.55,-r*.85);c.lineTo(r*.55,r*.85);c.stroke();
 c.strokeStyle='rgba(255,228,186,.35)';c.lineWidth=r*.06;
 c.beginPath();c.moveTo(-r*1.05,-r*.6);c.lineTo(r*1.05,-r*.6);c.stroke();
 c.restore();
}
function line(c,pts,w,col){
 c.strokeStyle=col;c.lineWidth=w;c.beginPath();
 c.moveTo(pts[0],pts[1]);
 if(pts.length===4)c.lineTo(pts[2],pts[3]);
 else c.quadraticCurveTo(pts[2],pts[3],pts[4],pts[5]);
 c.stroke();
}
function rod(c,pts,w,dark,mid,hi){
 line(c,pts,w+1,dark);line(c,pts,w,mid);
 c.save();c.translate(-w*.18,-w*.18);line(c,pts,w*.28,hi);c.restore();
}
function lashing(c,x,y,w,h,n){
 for(let i=0;i<n;i++){
  const yy=y-h/2+h*(i+.5)/n;
  line(c,[x-w/2,yy+.5,x+w/2,yy-.5],h/n+.35,'#4a3519');
  line(c,[x-w/2+.2,yy+.4,x+w/2-.2,yy-.6],h/n-.15,i%2?'#c2a266':'#d6ba7e');
 }
}
/* самодельный якорь: (0,0) — верх кольца, высота 22, полуширина 8.5 */
function anchorShape(c){
 c.save();c.lineCap='round';c.lineJoin='round';
 c.strokeStyle='#241a14';c.lineWidth=2.3;c.beginPath();c.arc(0,2.4,2.3,0,TAU);c.stroke();
 c.strokeStyle='#8a6a54';c.lineWidth=1.2;c.stroke();
 rod(c,[0,5,.2,19.5],3,'#1e140f','#7a4a30','#c08a62');
 rod(c,[-8,13.4,-7,21,.2,20.5],2.3,'#1e140f','#6e4431','#b07c58');
 rod(c,[.2,20.5,7.4,21,8,13],2.3,'#1e140f','#623c2c','#a5714f');
 for(const[x,y]of[[-5.4,18.2],[-2.7,20],[3,20.1],[5.6,18]])
  line(c,[x-.5,y-1,x+.5,y+1],.55,'#2c1a10');
 const plate=(pts,col)=>{
  c.fillStyle=col;c.strokeStyle='#1e140f';c.lineWidth=.8;
  c.beginPath();c.moveTo(pts[0],pts[1]);
  for(let i=2;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
  c.closePath();c.fill();c.stroke();
 };
 plate([-8.8,10,-5.2,14.2,-6.8,16.6,-9,15],'#75808a');
 plate([8.8,9.6,9,14.8,6.8,16.4,5.2,13.8],'#69737c');
 c.fillStyle='#d5dbe0';
 for(const x of[-7.4,7.4]){c.beginPath();c.arc(x,14,.65,0,TAU);c.fill()}
 rod(c,[-8,7.8,-1,5.8,8,6.6],2.4,'#24160b','#835c36','#bd935f');
 c.fillStyle='#d0a974';c.beginPath();c.ellipse(8,6.6,.8,1.2,0,0,TAU);c.fill();
 lashing(c,0,6.8,4.6,3.6,4);
 c.save();c.translate(0,12);c.scale(.78,.74);c.translate(0,-12.6);
 const sg=c.createLinearGradient(-5,9,5,17);
 sg.addColorStop(0,'#a9a89c');sg.addColorStop(.55,'#74756c');sg.addColorStop(1,'#43453f');
 c.fillStyle=sg;c.strokeStyle='#22231f';c.lineWidth=.8;
 c.beginPath();c.moveTo(-3.6,9.6);c.lineTo(1.2,9);c.lineTo(4.8,11.4);c.lineTo(4.2,15.4);
 c.lineTo(.6,16.8);c.lineTo(-4.2,15.2);c.lineTo(-5,12);c.closePath();c.fill();c.stroke();
 line(c,[-2.8,10.6,.4,10.1],.6,'rgba(235,235,215,.55)');
 line(c,[-4.8,11.6,4.4,15],1.5,'#4a3519');line(c,[-4.8,11.6,4.4,15],.85,'#d0b377');
 line(c,[4.6,11.6,-4,15],1.5,'#4a3519');line(c,[4.6,11.6,-4,15],.85,'#bd9d60');
 c.restore();
 c.restore();
}
function drawAnchorIcon(c,r){
 c.save();c.rotate(-.25);c.scale(r*.092,r*.092);c.translate(0,-11);
 anchorShape(c);
 c.restore();
}
const L=window.RaftLoot;
if(L){
 if(L.NAME){L.NAME[KIT]='Секция плота';L.NAME[ANC]='Якорь'}
 if(typeof L.register==='function'){
  L.register(KIT,{name:'Секция плота',draw:(c,k,r)=>drawKitShape(c,r)});
  L.register(ANC,{name:'Якорь',draw:(c,k,r)=>drawAnchorIcon(c,r)});
 }
}
if(window.RaftUp&&Array.isArray(UPG.recipes)){
 if(!UPG.recipes.some(r=>r.id===KIT))
  UPG.recipes.push({id:KIT,n:'Секция плота',
   d:'Возьми в руки и кликни по свободной клетке рядом с плотом.',
   cost:{wood:4,rope:1}});
 if(!UPG.recipes.some(r=>r.id===ANC))
  UPG.recipes.push({id:ANC,n:'Якорь',
   d:'Возьми в руки и кликни по свободной клетке. Опущенный якорь держит плот.',
   cost:{scrap:8,rope:4,wood:2}});
}

/* ---------- глубина места ---------- */
function depthT(){
 let near=1e9;
 for(const i of islands){const d=Math.hypot(travel-i.wx,i.y)-i.r;if(d<near)near=d}
 const dn=Math.abs(nextIsl-travel)-260;if(dn<near)near=dn;
 return clamp01((near-60)/1500);
}
const depthMeters=t=>Math.round(7+57*Math.pow(t,.85));
const ropeLen=t=>40+t*190;
const downDur=t=>1.8+t*3.6;
const upDur=t=>1.5+t*3.0;

/* ---------- звуки якоря ---------- */
const _playSfx=window.playSfx;
window.playSfx=function(n,k,v,pan,src){
 if(typeof n==='string'&&n.indexOf('anchor')===0){
  if(!AC||muted||volume<=0||AC.state!=='running'||!(v>0))return;
  const t=AC.currentTime,B=voiceBus(pan,v);
  const T=(f,d,ty,vol,f2,dl)=>tone(f,t+(dl||0),d,ty,vol,f2,B);
  const N=(d,fq,q,vol,ty,f2,dl)=>burst(t+(dl||0),d,fq,q,vol,ty,f2,B);
  if(n==='anchorChain'){
   const up=k==='up',j=Math.random();
   for(let i=0;i<3;i++){
    const f=(up?520:400)+j*260+i*(up?90:-60);
    T(f,.045,'square',.11,f*.6,i*.028);
    N(.035,2400+j*900,2.4,.09,'bandpass',900,i*.028);
   }
   T(up?150:120,.1,'triangle',.07,up?200:90);return;
  }
  if(n==='anchorDrop'){N(.34,900,.9,.26,'bandpass',260);T(180,.22,'sine',.16,70);
   N(.2,2600,1.4,.1,'bandpass',700,.05);T(90,.3,'triangle',.12,52,.06);return}
  if(n==='anchorHit'){T(62,.34,'sine',.42,34);N(.26,320,1,.3,'lowpass',110);
   T(240,.16,'triangle',.16,120,.02);N(.18,1500,1.6,.12,'bandpass',420,.04);
   T(410,.5,'sine',.07,300,.05);return}
  if(n==='anchorLift'){T(70,.36,'sine',.3,150);N(.34,420,1.1,.24,'lowpass',900);
   N(.2,1800,1.8,.1,'bandpass',600,.1);T(300,.2,'triangle',.1,520,.14);return}
  if(n==='anchorMount'){T(168,.09,'triangle',.32,72);N(.06,780,1.5,.24,'bandpass',260);
   T(520,.16,'square',.12,300,.03);N(.14,1900,1.3,.12,'bandpass',600,.04);
   T(96,.24,'sine',.2,54,.05);return}
  if(n==='anchorUi'){T(760,.05,'sine',.12,1080);N(.03,2600,2,.06,'bandpass',1200);return}
  if(n==='anchorDeny'){T(190,.2,'sawtooth',.11,120);N(.1,420,1.2,.08,'lowpass',220);return}
  return;
 }
 return _playSfx.apply(this,arguments);
};
function anchorSfx(name,k,q){
 const[tx,ty]=tileXY(k);
 sfxMe(name,null,q==null?1:q,tx*TS,ty*TS);
}
function splashRing(k){
 const[tx,ty]=tileXY(k);
 fx.push({x:tx*TS,y:ty*TS,t:0,ring:1});
 burstAt(tx*TS,ty*TS,'#dff2fb',8,60,.45);
}

/* ---------- ячейки и действия (хост авторитетен) ---------- */
function addCell(k){
 if(A.cells[k])return;
 A.cells[k]={p:0,tp:0,st:ST.UP,depth:0,rope:0,dur:1,snd:0};
 dirty=true;
}
function removeCell(k){
 if(!A.cells[k])return;
 delete A.cells[k];
 dirty=true;
}
const hasCell=k=>!!A.cells[k];

function takeFromPlayer(from,k,n){
 if(from===ME.id){
  if(INV.countAll(k)<n)return false;
  INV.takeAll(k,n);INV.refresh();return true;
 }
 const rec=recOf(from);let need=n;
 for(const arr of[rec.belt,rec.grid])
  for(let i=0;i<arr.length&&need>0;i++){
   const s=arr[i];
   if(s&&s.k===k&&!s.w){const t=Math.min(s.n,need);s.n-=t;need-=t;if(s.n<=0)arr[i]=null}
  }
 dirty=true;return need===0;
}
function placeAnchorOnFreeCell(tx,ty,from){
 const k=key(tx,ty),mine=from===ME.id;
 if(Math.abs(tx)>30||Math.abs(ty)>30||S.tiles.has(k)||hasCell(k))return false;
 if(!isAdj(tx,ty)){if(mine){toast('Якорь должен примыкать к плоту');sfx('no')}return false}
 if(mine&&!inReach(tx,ty))return false;
 if(!takeFromPlayer(from,ANC,1)){if(mine){toast('Нет якоря в инвентаре');sfx('no')}return false}
 S.tiles.add(k);
 addCell(k);
 anchorSfx('anchorMount',k);
 splashRing(k);
 burstAt(tx*TS,ty*TS,'#c9b79a',10,70,.45);
 if(canNoise())WORLD.noise(tx*TS,ty*TS,.22);
 if(mine)toast('⚓ Якорь установлен — опускай кнопкой ▼');
 dirty=true;ui();return true;
}
function tooFar(from,tx,ty){
 const p=pById(from);
 if(!p)return false;
 return Math.hypot(p.x-tx*TS,p.y-ty*TS)>ANCH_REACH+30;
}
function tileAction(m,tx,ty,from){
 const k=key(tx,ty),t=now();
 if(m==='anchor')return placeAnchorOnFreeCell(tx,ty,from);
 const a=A.cells[k];
 if(m==='adown'){
  if(!a||a.st!==ST.UP)return false;
  if(locks[k]&&t<locks[k])return false;
  if(from&&tooFar(from,tx,ty)){
   if(from===ME.id){toast('Подойди ближе к якорю');sfx('no')}
   return false;
  }
  locks[k]=t+.35;
  const d=depthT();
  a.depth=depthMeters(d);a.rope=ropeLen(d);a.dur=downDur(d);
  a.st=ST.LOW;a.p=0;a.tp=0;a.snd=0;
  anchorSfx('anchorDrop',k);splashRing(k);
  dirty=true;return true;
 }
 if(m==='aup'){
  if(!a||a.st!==ST.DOWN)return false;
  if(locks[k]&&t<locks[k])return false;
  if(from&&tooFar(from,tx,ty)){
   if(from===ME.id){toast('Подойди ближе к якорю');sfx('no')}
   return false;
  }
  locks[k]=t+.35;
  a.st=ST.RAISE;a.dur=upDur(depthT());a.snd=0;
  anchorSfx('anchorLift',k);
  burstAt(tx*TS,ty*TS,'#bfe6f5',10,55,.5);
  dirty=true;return true;
 }
 return false;
}
function sendTile(m,tx,ty){
 if(NET.on&&!NET.host)NET.send('act',{a:'tile',tx,ty,mode:m,from:ME.id});
 else if(typeof window.tileAction==='function')window.tileAction(tx,ty,m,ME.id);
 else tileAction(m,tx,ty,ME.id);
}

/* ---------- защита при демонтаже (breakTile) ---------- */
const _breakTile=window.breakTile;
if(typeof _breakTile==='function'){
 window.breakTile=function(tx,ty,from){
  const k=key(tx,ty),a=A.cells[k];
  if(a&&a.st!==ST.UP){
   if(from===ME.id){toast('Сначала подними якорь');sfx('no')}
   return false;
  }
  return _breakTile.apply(this,arguments);
 };
}

/* ---------- тик: анимации и плавная остановка плота ---------- */
function tickAnchors(dt,auth){
 for(const k in A.cells){
  const a=A.cells[k],[tx,ty]=tileXY(k);
  if(auth){
   if(a.st===ST.LOW){
    a.p=Math.min(1,a.p+dt/Math.max(.4,a.dur));a.tp=a.p;
    chainTick(a,dt,k);
    if(a.p>=1){a.st=ST.DOWN;anchorSfx('anchorHit',k);splashRing(k);dirty=true}
   }else if(a.st===ST.RAISE){
    a.p=Math.max(0,a.p-dt/Math.max(.4,a.dur));a.tp=a.p;
    chainTick(a,dt,k);
    if(a.p<=0){a.p=0;a.st=ST.UP;anchorSfx('anchorMount',k,.5);dirty=true}
   }
  }else{
   const dir=a.st===ST.LOW?1:a.st===ST.RAISE?-1:0;
   if(dir)a.p=clamp01(a.p+dir*dt/Math.max(.4,a.dur));
   const tgt=a.st===ST.DOWN?1:a.st===ST.UP?0:a.tp;
   a.p+=(tgt-a.p)*Math.min(1,dt*6);
  }
 }
 const down=anyDown(),target=down?0:1,tau=target<ease?1.25:2.0;
 ease+=(target-ease)*Math.min(1,dt/tau);
 if(Math.abs(target-ease)<.002)ease=target;
}
function chainTick(a,dt,k){
 a.snd-=dt;
 if(a.snd>0)return;
 a.snd=.2+Math.random()*.05;
 if(NET.on&&!NET.host)return;
 const[tx,ty]=tileXY(k);
 sfxMe('anchorChain',a.st===ST.RAISE?'up':'dn',.55,tx*TS,ty*TS);
 if(Math.random()<.6)burstAt(tx*TS+(Math.random()-.5)*8,ty*TS+6,'#dff2fb',2,26,.45);
}
const _update=window.update;
window.update=function(dt){
 const active=Object.keys(A.cells).length>0;
 if(mode==='play'){
  if(active){
   // Tick anchor animations first so ease & S.anchored reflect current state before world/player step
   tickAnchors(dt,!NET.on||NET.host);
   S.anchored=anyDown()&&ease<.05;
  }else{
   S.anchored=false;
   ease=1;
  }
 }else if(active){
  S.anchored=false;
 }
 const before=travel;
 _update(dt);
 if(mode==='play'){
  if(active){
   const moved=travel-before;
   travel=before+moved*ease;
   S.anchored=anyDown()&&ease<.05;
  }
  syncPanel(false);
 }else if(panelEl&&!panelEl.hidden)panelEl.hidden=true;
};

/* ---------- сеть и сохранения ---------- */
function anchPack(){
 const out=[];
 for(const k in A.cells){const a=A.cells[k];
  out.push([k,Math.round(a.p*1000),a.st,a.depth,Math.round(a.rope),Math.round(a.dur*100)])}
 return out;
}
function anchApply(arr,snap){
 if(!Array.isArray(arr))return;
 const seen={};
 for(const v of arr){
  const k=v[0];seen[k]=1;
  let a=A.cells[k];
  if(!a)a=A.cells[k]={p:0,tp:0,st:ST.UP,depth:0,rope:0,dur:1,snd:0};
  a.tp=(v[1]|0)/1000;a.st=v[2]|0;a.depth=v[3]|0;a.rope=v[4]|0;
  a.dur=Math.max(.4,(v[5]|0)/100);
  if(snap)a.p=a.tp;
 }
 for(const k in A.cells)if(!seen[k])delete A.cells[k];
}
const _packSt=window.packSt;window.packSt=function(){const o=_packSt()||{};o.anch=anchPack();return o};
const _unpackSt=window.unpackSt;window.unpackSt=function(d){if(d&&d.anch)anchApply(d.anch,false);return _unpackSt(d)};
const _packSy=window.packSy;window.packSy=function(){const o=_packSy()||{};o.anch=anchPack();return o};
const _unpackSy=window.unpackSy;window.unpackSy=function(d){if(d&&d.anch)anchApply(d.anch,true);return _unpackSy(d)};
const _worldSnap=window.worldSnap;window.worldSnap=function(){const o=_worldSnap()||{};o.anch=anchPack();return o};
const _applyWorld=window.applyWorld;window.applyWorld=function(d){
 const r=_applyWorld(d);
 A={cells:{}};ease=1;S.anchored=false;
 if(d&&d.anch)anchApply(d.anch,true);
 syncPanel(true);return r};
const _resetLocal=window.resetLocalWorld;window.resetLocalWorld=function(){
 const r=_resetLocal();
 A={cells:{}};ease=1;S.anchored=false;
 syncPanel(true);return r};

/* ============================================================
   ОТРИСОВКА ЯКОРНОГО БЛОКА (вызывает render.js внутри raft())
   ============================================================ */
function drawChain(g,x0,y0,x1,y1,run){
 const dx=x1-x0,dy=y1-y0,Ln=Math.hypot(dx,dy);
 if(Ln<.5)return;
 const step=2.5,ang=Math.atan2(dy,dx);
 for(let n=Math.ceil(-run/step);n*step+run<=Ln;n++){
  const t=(n*step+run)/Ln;
  g.save();g.translate(x0+dx*t,y0+dy*t);g.rotate(ang);
  if(n&1){
   g.lineCap='round';
   line(g,[-1.5,0,1.5,0],1.8,'#1c120c');line(g,[-1.3,0,1.3,0],.8,'#a06a48');
  }else{
   g.strokeStyle='#1c120c';g.lineWidth=1.8;
   g.beginPath();g.ellipse(0,0,1.8,1.35,0,0,TAU);g.stroke();
   g.strokeStyle='#b4825c';g.lineWidth=.8;g.stroke();
  }
  g.restore();
 }
}
function nail(g,x,y){
 g.fillStyle='#231a14';g.beginPath();g.arc(x,y,1,0,TAU);g.fill();
 g.fillStyle='#b9aea0';g.beginPath();g.arc(x-.25,y-.3,.4,0,TAU);g.fill();
}
function log(g,x0,y0,x1,y1,w){
 g.lineCap='round';
 rod(g,[x0,y0,x1,y1],w,'#24160b','#7d5733','#b48a58');
 const dx=x1-x0,dy=y1-y0,L2=Math.hypot(dx,dy)||1,nx=-dy/L2,ny=dx/L2;
 for(const[a,b,o]of[[.12,.38,.18],[.5,.82,-.12],[.62,.7,.28]])
  line(g,[x0+dx*a+nx*w*o,y0+dy*a+ny*w*o,x0+dx*b+nx*w*o,y0+dy*b+ny*w*o],.6,'rgba(45,25,10,.7)');
}
function pulley(g,x,y,r,ang){
 g.fillStyle='#20140d';g.beginPath();g.arc(x,y,r+.7,0,TAU);g.fill();
 g.fillStyle='#8d5436';g.beginPath();g.arc(x,y,r,0,TAU);g.fill();
 g.fillStyle='#3a2518';g.beginPath();g.arc(x,y,r*.65,0,TAU);g.fill();
 for(let i=0;i<3;i++){
  const a=ang+i*TAU/3;
  line(g,[x,y,x+Math.cos(a)*r*.7,y+Math.sin(a)*r*.7],.8,'#b77c55');
 }
 nail(g,x,y);
}
function hatchFrame(g){
 const{x,y,rx,ry}=HOLE,N=8;
 const pt=(i,e)=>{const a=(i+.5)*TAU/N,m=1/Math.cos(Math.PI/N);
  return[x+Math.cos(a)*(rx+e)*m,y+Math.sin(a)*(ry+e)*m]};
 const tone_=['#8a6238','#76512e','#946d41','#6d4a2b'];
 g.fillStyle='rgba(15,8,3,.35)';g.beginPath();g.ellipse(x+1,y+2,rx+5,ry+4.5,0,0,TAU);g.fill();
 for(let i=0;i<N;i++){
  const a=pt(i,-.3),b=pt(i+1,-.3),c=pt(i+1,3.8+(i%3)*.35),d=pt(i,3.8+((i+1)%3)*.35);
  g.fillStyle=tone_[i%4];g.strokeStyle='#2a190c';g.lineWidth=.8;
  g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.lineTo(c[0],c[1]);g.lineTo(d[0],d[1]);
  g.closePath();g.fill();g.stroke();
  nail(g,(a[0]+b[0]+c[0]+d[0])/4,(a[1]+b[1]+c[1]+d[1])/4);
 }
}
function holeWater(g,t){
 const{x:hx,y:hy,rx,ry}=HOLE;
 g.save();
 g.beginPath();g.ellipse(hx,hy,rx,ry,0,0,TAU);g.clip();
 const wg=g.createLinearGradient(0,hy-ry,0,hy+ry);
 wg.addColorStop(0,'#06202e');wg.addColorStop(.5,'#0d4056');wg.addColorStop(1,'#14586c');
 g.fillStyle=wg;g.fillRect(hx-rx,hy-ry,rx*2,ry*2);
 for(let i=0;i<4;i++){
  const yy=hy-ry*.4+i*ry*.4,xx=hx+Math.sin(t*1.2+i*2.1)*3.5;
  line(g,[xx-4,yy,xx,yy-1.4,xx+4,yy],.7,'rgba(170,230,240,.2)');
 }
 g.restore();
}
function holeWall(g){
 const{x,y,rx,ry}=HOLE;
 g.save();g.beginPath();g.ellipse(x,y,rx,ry,0,0,TAU);g.clip();
 g.fillStyle='#35200f';
 g.beginPath();g.rect(x-rx,y-ry,rx*2,ry*2);g.ellipse(x,y+3,rx,ry,0,0,TAU);g.fill('evenodd');
 g.restore();
 g.strokeStyle='#1d1108';g.lineWidth=1.1;g.beginPath();g.ellipse(x,y,rx,ry,0,0,TAU);g.stroke();
}
function drawRig(g,run,busy){
 const hx=HOLE.x,L0=-19,R0=8,TOP=-39,turn=run*.22;
 g.fillStyle='rgba(15,8,3,.3)';
 for(const x of[L0,R0]){g.beginPath();g.ellipse(x+2,8,5,2.2,.2,0,TAU);g.fill()}
 log(g,L0-5,10,L0,-4,2.2);log(g,R0+4,10,R0,-4,2.2);
 log(g,L0,7,L0+.4,TOP-3,4.2);log(g,R0,7,R0-.4,TOP-2,4.2);
 for(const x of[L0,R0]){
  g.fillStyle='#664427';g.strokeStyle='#24160b';g.lineWidth=.8;
  g.beginPath();g.roundRect(x-4,5,8,4,1);g.fill();g.stroke();
  nail(g,x-2,7);nail(g,x+2,7);
 }
 log(g,L0-4,TOP+.6,R0+4,TOP-.6,4);
 lashing(g,L0+.4,TOP,6,6,5);lashing(g,R0-.4,TOP,6,6,5);
 const w=Math.sin(tm*3.1)*1.3;
 g.fillStyle='#a8402f';g.beginPath();g.moveTo(R0+2,TOP-3);
 g.quadraticCurveTo(R0+7,TOP-5+w,R0+12,TOP-2+w);g.lineTo(R0+9,TOP-1+w*.6);
 g.lineTo(R0+10,TOP+2+w*.7);g.quadraticCurveTo(R0+6,TOP,R0+2,TOP);g.fill();
 const dx=L0+.2,dy=-11;
 g.fillStyle='#5d3e23';g.strokeStyle='#24160b';g.lineWidth=.9;
 g.beginPath();g.roundRect(dx-4.5,dy-4.5,9,9,2);g.fill();g.stroke();
 for(let i=-3;i<=3;i+=2)line(g,[dx+i,dy-3.6,dx+i*.9,dy+3.6],1.4,'#8a5b40');
 line(g,[dx-4.5,dy-5,dx-4.5,dy+5],1.8,'#3b2a1d');line(g,[dx+4.5,dy-5,dx+4.5,dy+5],1.8,'#3b2a1d');
 drawChain(g,L0+2.6,TOP+3,dx+2.6,dy-4,run);
 drawChain(g,hx,TOP+1.2,L0+4,TOP+1.2,run);
 pulley(g,L0+4,TOP+3,2.2,-turn*1.6);
 line(g,[hx,TOP,hx,TOP+3],2,'#3b2a1d');
 pulley(g,hx+.2,TOP+5,3.8,-turn);
 const kx=dx-6+Math.cos(turn)*1.6,ky=dy+Math.sin(turn)*5;
 g.lineCap='round';
 rod(g,[dx-4.5,dy,kx,ky],1.8,'#1c120c','#7d5540','#bd8c6c');
 rod(g,[kx,ky,kx-4,ky],2.6,'#24160b','#9a7048','#cca374');
 nail(g,dx-4.5,dy);
 if(!busy)line(g,[dx+3,dy-3,dx+6,dy-8],1.4,'#2a211c');
}
function drawHanging(g,a,p,seed){
 const{x:hx,y:hy,rx,ry}=HOLE,SPLIT=.38,WL=hy+1,TOPR=-23,PY=-34;
 const run=p*90,q=clamp01(p/SPLIT),d=clamp01((p-SPLIT)/(1-SPLIT));
 const busy=a.st===ST.LOW||a.st===ST.RAISE;
 const sway=Math.sin(tm*1.5+seed)*1.1*(1-q);
 const ringY=TOPR+(WL-TOPR)*q;
 const rot=-sway*.035+(busy?Math.sin(tm*5+seed)*.025*(1-q):0);
 const ax=hx+.2+sway;
 g.save();g.beginPath();g.ellipse(hx,hy,rx,ry,0,0,TAU);g.clip();
 const wob=Math.sin(tm*2.6+seed)*(.5+d);
 const deepY=WL-11*Math.min(1,d*1.6),sc=1-.62*d;
 if(q>=1)drawChain(g,hx+.2,WL,hx+wob*.6,d<1?deepY+1:hy-ry,run);
 const al=d<.75?1-d*.55:Math.max(0,.59*(1-(d-.75)/.25));
 if(al>0){
  g.save();
  if(d===0){g.beginPath();g.rect(hx-rx,WL,rx*2,ry*2);g.clip()}
  g.translate(ax+wob,q<1?ringY:deepY);g.rotate(rot+Math.sin(tm+seed)*.12*d);
  g.scale(sc*1.12,sc*1.12);g.globalAlpha=al;anchorShape(g);g.restore();
 }
 if(q>0){
  g.fillStyle='rgba(12,78,98,'+(.38+.22*d).toFixed(2)+')';
  if(d===0)g.fillRect(hx-rx,WL,rx*2,ry*2);
  else g.fillRect(hx-rx,hy-ry,rx*2,ry*2);
 }
 g.restore();
 g.save();g.beginPath();g.rect(hx-16,PY-8,32,WL-PY+8);g.clip();
 const endY=q<1?ringY+1:WL;
 drawChain(g,hx+.2,PY,q<1?ax:hx+.2,endY,run);
 if(q<1){g.translate(ax,ringY);g.rotate(rot);g.scale(1.12,1.12);anchorShape(g)}
 g.restore();
}
function drawSplash(g,a,p,seed){
 const{x:hx,y:hy,rx,ry}=HOLE,WL=hy+1,busy=a.st===ST.LOW||a.st===ST.RAISE;
 g.save();g.beginPath();g.ellipse(hx,hy,rx,ry,0,0,TAU);g.clip();
 if(busy){
  const entering=p>.08&&p<.42,r=entering?1:.45;
  for(let i=0;i<2;i++){
   const t=(tm*1.7+i*.5)%1;
   g.strokeStyle='rgba(215,245,255,'+((entering?.6:.3)*(1-t)).toFixed(2)+')';g.lineWidth=1.2;
   g.beginPath();g.ellipse(hx,WL,rx*r*(.3+.8*t),ry*r*(.2+.6*t),0,0,TAU);g.stroke();
  }
  g.fillStyle='rgba(220,248,255,.7)';
  for(let i=0;i<(entering?10:4);i++){
   const t=(tm*(1.1+i*.07)+i*.37)%1;
   g.beginPath();
   g.arc(hx+Math.sin(i*2.4+seed)*(entering?7:3)*(.5+t*.5),WL+4-t*6,.4+(i%3)*.35*(1-t),0,TAU);
   g.fill();
  }
 }else if(p>=1){
  const s=Math.sin(tm*3+seed)*.8;
  line(g,[hx-5,WL+4+s,hx,WL-1,hx+5,WL+4-s],.9,'rgba(215,245,255,.55)');
 }
 g.restore();
 if(a.st===ST.RAISE&&p<.38){
  g.fillStyle='rgba(190,232,250,.9)';
  const TOPR_Y=-23;
  const base=TOPR_Y+(WL-TOPR_Y)*p/.38;
  for(let i=0;i<5;i++){
   const t=(tm*2.2+i*.23)%1,x=hx+[-7,-3,0,4,7][i];
   const y=base+20+t*t*14;
   if(y<WL){g.beginPath();g.ellipse(x,y,.6,1.1,0,0,TAU);g.fill()}
  }
 }
}
function sqBtn(g,x,y,w,h,dir,enabled,hover,prog){
 g.save();g.translate(x,y);
 g.fillStyle='rgba(15,8,3,.35)';g.beginPath();g.roundRect(-w/2+1,-h/2+2,w,h,2);g.fill();
 const bg=g.createLinearGradient(0,-h/2,0,h/2);
 bg.addColorStop(0,enabled?'#b98d58':'#766350');bg.addColorStop(1,enabled?'#7a542f':'#4c3f33');
 g.fillStyle=bg;g.beginPath();g.roundRect(-w/2,-h/2,w,h,2);g.fill();
 g.strokeStyle=enabled&&hover?'#ffe2a6':'#2a190c';g.lineWidth=enabled&&hover?1.7:1;g.stroke();
 if(prog!=null){
  g.fillStyle='rgba(95,208,200,.55)';
  const ph=Math.max(1.5,(h-2)*clamp01(prog));
  g.fillRect(-w/2+1,h/2-1-ph,w-2,ph);
 }
 line(g,[-w/2+1.5,-h*.18,w/2-2.5,-h*.22],.5,'rgba(60,34,14,.55)');
 g.globalAlpha=enabled?1:.5;
 const s=Math.min(w,h)*.3;
 g.fillStyle=enabled?(dir==='up'?'#fff0cc':'#c9fff6'):'#c3b6a6';
 g.strokeStyle='#2a190c';g.lineWidth=1;g.lineJoin='round';
 g.beginPath();
 if(dir==='up'){g.moveTo(0,-s);g.lineTo(s,s*.8);g.lineTo(-s,s*.8)}
 else{g.moveTo(0,s);g.lineTo(s,-s*.8);g.lineTo(-s,-s*.8)}
 g.closePath();g.stroke();g.fill();
 g.restore();
}
function raftScreen(tx,ty,lx,ly){
 const rot=Math.sin(tm*1.1)*.012,bob=Math.sin(tm*1.6)*1.5;
 const ox=sx(0),oy=sy(0)+bob;
 const X=tx*TS+lx,Y=ty*TS+ly,c=Math.cos(rot),s=Math.sin(rot);
 const x1=ox+X*c-Y*s,y1=oy+X*s+Y*c;
 return{x:(x1-W/2)*ZOOM+W/2,y:(y1-H/2)*ZOOM+H/2};
}
function drawOnRaft(g){
 BTN=[];hoverBtn=false;
 if(!Object.keys(A.cells).length)return;
 const alive=!ME.dead&&!ME.eaten;
 for(const k in A.cells){
  const a=A.cells[k],[tx,ty]=tileXY(k);
  const seed=tx*1.7+ty*.9;
  g.save();g.translate(tx*TS,ty*TS);
  hatchFrame(g);
  holeWater(g,tm+tx*.7);
  holeWall(g);
  drawRig(g,a.p*90,moving(a));
  drawHanging(g,a,a.p,seed);
  drawSplash(g,a,a.p,seed);
  const busy=moving(a),near=nearAnchor(k);
  const items=[
   {b:BTN_UP,dir:'up',st:ST.DOWN,act:'aup'},
   {b:BTN_DN,dir:'dn',st:ST.UP,act:'adown'}
  ];
  for(const it of items){
   const ok=alive&&!busy&&a.st===it.st&&near;
   const sp=raftScreen(tx,ty,it.b.x,it.b.y);
   const hv=mouse.has&&Math.abs(mouse.x-sp.x)<=BTN_W*ZOOM/2+3&&
    Math.abs(mouse.y-sp.y)<=BTN_H*ZOOM/2+3;
   let prog=null;
   if(busy)prog=(it.dir==='dn'&&a.st===ST.LOW)?a.p:(it.dir==='up'&&a.st===ST.RAISE)?1-a.p:null;
   sqBtn(g,it.b.x,it.b.y,BTN_W,BTN_H,it.dir,ok,hv&&ok,prog);
   if(!near){
    g.save();g.globalAlpha=.55;g.translate(it.b.x,it.b.y);
    g.fillStyle='#ffd76a';
    g.beginPath();g.roundRect(BTN_W/2-5,-BTN_H/2-1,4.5,3.6,1);g.fill();
    g.strokeStyle='#ffd76a';g.lineWidth=1;
    g.beginPath();g.arc(BTN_W/2-2.8,-BTN_H/2-1,1.6,Math.PI,0);g.stroke();
    g.restore();
   }
   BTN.push({x:sp.x,y:sp.y,hw:BTN_W*ZOOM/2+4,hh:BTN_H*ZOOM/2+4,k,act:it.act,ok,locked:!near});
   if(hv&&ok)hoverBtn=true;
  }
  g.restore();
 }
}

/* ---------- подписи статуса и клики по кнопкам ▲▼ ---------- */
function pill(g,x,y,txt,col){
 g.save();g.font='600 10px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';
 const w=g.measureText(txt).width+14;
 g.fillStyle='rgba(6,24,38,.82)';g.beginPath();g.roundRect(x-w/2,y-8,w,16,8);g.fill();
 g.strokeStyle='rgba(255,255,255,.16)';g.lineWidth=1;g.stroke();
 g.fillStyle=col;g.fillText(txt,x,y+.5);g.restore();
}
const _drawOverlay=window.drawOverlay;
window.drawOverlay=function(){
 _drawOverlay.apply(this,arguments);
 if(mode!=='play')return;
 for(const k in A.cells){
  const a=A.cells[k],[tx,ty]=tileXY(k);
  const sp=raftScreen(tx,ty,0,26);
  const near=nearAnchor(k);
  const txt=!near?'⚓ подойди ближе':
   a.st===ST.DOWN?('⚓ на дне · '+a.depth+' м'):
   a.st===ST.UP?'⚓ поднят':
   ('⚓ '+(a.st===ST.LOW?'спуск':'подъём')+' '+Math.round((a.st===ST.LOW?a.p:1-a.p)*100)+'%');
  pill(g,sp.x,sp.y,txt,near?(a.st===ST.DOWN?'#8ff0e6':'#ffd76a'):'#ffb3a6');
 }
 cv.style.cursor=hoverBtn?'pointer':'';
};
addEventListener('pointerdown',e=>{
 if(e.button!==0||mode!=='play'||e.target!==cv)return;
 for(const b of BTN){
  if(Math.abs(e.clientX-b.x)<=b.hw&&Math.abs(e.clientY-b.y)<=b.hh){
   e.preventDefault();e.stopPropagation();initAudio();
   if(b.locked){toast('Подойди ближе к якорю');sfx('anchorDeny');return}
   if(!b.ok){sfx('anchorDeny');return}
   sfx('anchorUi',null,.5,ME.x,ME.y);
   const[tx,ty]=tileXY(b.k);
   sendTile(b.act,tx,ty);
   return;
  }
 }
},true);

/* ---------- панель якорей ---------- */
function injectStyle(){
 if(styled)return;styled=true;
 const st=document.createElement('style');st.id='anchorStyle';
 st.textContent=`
#anchorPanel{position:static;width:100%;padding:7px 9px}
#anchorPanel[hidden]{display:none}
#apHead{display:flex;align-items:center;gap:6px;margin-bottom:5px;font-size:11px;font-weight:700}
#apDepth{margin-left:auto;font-size:9px;font-weight:700;letter-spacing:.04em;padding:1px 6px;
border-radius:8px;color:#2a1602;white-space:nowrap;
background:linear-gradient(135deg,#9fe8ff,#2fa8e0)}
#apList{display:flex;flex-direction:column;gap:3px;max-height:132px;overflow-y:auto;padding-right:2px;
scrollbar-width:thin;scrollbar-color:var(--acc,#e0922f) rgba(127,127,127,.15)}
#apList::-webkit-scrollbar{width:6px}
#apList::-webkit-scrollbar-track{background:rgba(127,127,127,.15);border-radius:3px}
#apList::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--acc2,#ffc46b),var(--acc,#e0922f));
border-radius:3px;border:1.5px solid transparent;background-clip:padding-box}
#apList::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,#ffe6bd,#f2a63e);background-clip:padding-box}
.anRow{display:flex;align-items:center;gap:4px;padding:3px 5px;border-radius:8px;
background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.16)}
.anRow.down{border-color:rgba(95,208,200,.5);background:rgba(95,208,200,.16)}
.anRow.busy{border-color:rgba(255,196,107,.5)}
.anPos{font:700 9.5px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.04em;
padding:2px 4px;border-radius:5px;background:rgba(10,26,40,.24);flex:0 0 auto}
.anSt{flex:1;min-width:0;font-size:9.5px;font-weight:600;color:var(--mut,#4b6a78);
white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.anBtn{width:22px;height:22px;min-width:22px;border-radius:7px;padding:0;flex:0 0 auto;
border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.16);color:inherit;
font-size:10px;cursor:pointer;display:flex;align-items:center;justify-content:center;
transition:background .15s,transform .1s}
.anBtn:not(:disabled):hover{background:rgba(255,196,107,.34)}
.anBtn:not(:disabled):active{transform:scale(.92)}
.anBtn:disabled{opacity:.35;cursor:default}
@media (prefers-color-scheme:dark){#apDepth{color:#04283c}}
@media (max-height:620px){#apList{max-height:84px}}`;
 document.head.appendChild(st);
}
function buildPanel(){
 const col=document.getElementById('leftcol');
 if(!col||panelEl)return;
 injectStyle();
 panelEl=document.createElement('div');panelEl.id='anchorPanel';panelEl.className='p';panelEl.hidden=true;
 panelEl.innerHTML='<div id="apHead"><span>⚓</span><span>Якоря</span><span id="apDepth">—</span></div>'+
  '<div id="apList"></div>';
 col.appendChild(panelEl);
 uiRefs={depth:panelEl.querySelector('#apDepth'),list:panelEl.querySelector('#apList'),sig:'',rows:[]};
}
function syncPanel(force){
 if(!panelEl)buildPanel();
 if(!panelEl||!uiRefs)return;
 const ks=Object.keys(A.cells).sort();
 const show=mode==='play'&&ks.length>0;
 if(panelEl.hidden===show)panelEl.hidden=!show;
 if(!show)return;
 uiRefs.depth.textContent='глубина '+depthMeters(depthT())+' м';
 const sig=ks.join('|');
 if(sig!==uiRefs.sig||force){
  uiRefs.sig=sig;uiRefs.list.textContent='';uiRefs.rows=[];
  for(const k of ks){
   const row=document.createElement('div');row.className='anRow';
   row.innerHTML='<span class="anPos">'+k+'</span><span class="anSt"></span>'+
    '<button class="anBtn dn" type="button" title="Опустить">▼</button>'+
    '<button class="anBtn up" type="button" title="Поднять">▲</button>';
   uiRefs.list.appendChild(row);
   const[tx,ty]=tileXY(k);
   const up=row.querySelector('.up'),dn=row.querySelector('.dn');
   up.onclick=()=>{initAudio();sfx('anchorUi',null,.5,ME.x,ME.y);sendTile('aup',tx,ty)};
   dn.onclick=()=>{initAudio();sfx('anchorUi',null,.5,ME.x,ME.y);sendTile('adown',tx,ty)};
   uiRefs.rows.push({k,row,st:row.querySelector('.anSt'),up,dn});
  }
 }
 const alive=!ME.dead&&!ME.eaten;
 for(const r of uiRefs.rows){
  const a=A.cells[r.k];if(!a)continue;
  const busy=moving(a),near=nearAnchor(r.k);
  r.row.classList.toggle('down',a.st===ST.DOWN);
  r.row.classList.toggle('busy',busy);
  r.st.textContent=!near?'подойди ближе':
   a.st===ST.DOWN?ST_NAME[a.st]+' · '+a.depth+' м':
   busy?ST_NAME[a.st]+' '+Math.round((a.st===ST.LOW?a.p:1-a.p)*100)+'%':ST_NAME[a.st];
  r.up.disabled=!alive||busy||a.st!==ST.DOWN||!near;
  r.dn.disabled=!alive||busy||a.st!==ST.UP||!near;
 }
}
const _ui=window.ui;
window.ui=function(){const r=_ui.apply(this,arguments);syncPanel(false);return r};

/* ---------- карточки крафта ---------- */
function fixCards(){
 const box=document.getElementById('ups');if(!box)return;
 for(const id of[KIT,ANC]){
  const b=box.querySelector('[data-craft="'+id+'"]');
  if(b)b.textContent='Собрать';
  const ic=box.querySelector('[data-ic="'+id+'"]');
  if(ic&&!ic.firstChild){
   const cv2=document.createElement('canvas');cv2.width=cv2.height=38;
   const c2=cv2.getContext('2d');c2.translate(19,19);
   if(id===KIT)drawKitShape(c2,15);else drawAnchorIcon(c2,15);
   ic.appendChild(cv2);
  }
 }
}
if(window.RaftUp&&typeof UPG.render==='function'){
 const _r=UPG.render;
 UPG.render=function(){const v=_r.apply(this,arguments);fixCards();return v};
}
buildPanel();
window.RaftAnchor={
 addCell,removeCell,hasCell,tileAction,drawOnRaft,
 cells:()=>A,depth:()=>depthMeters(depthT()),ease:()=>ease,
 driftFactor:()=>(Object.keys(A.cells).length>0?ease:1),reach:()=>ANCH_REACH,
 lower:k=>{const[tx,ty]=tileXY(k);sendTile('adown',tx,ty)},
 raise:k=>{const[tx,ty]=tileXY(k);sendTile('aup',tx,ty)}
};
window.RaftBuild=window.RaftAnchor;
})();