/* ============================================================
RIF — КАЛЬМАР-ЗАГАДКА (window.RaftKraken) v2
Поведение, бой, поедание, отрисовка и сетевая синхронизация.
ЛУТ-ДОБЫЧА:
• переагровка на брошенный лут из dash/approach/windup/feel,
  а также из grab, если лут упал рядом (можно спасти друга);
• щупальце берёт предмет ТОЛЬКО в точке его реального положения
  (живые координаты + проверка досягаемости, иначе переподход);
• предмет не уничтожается: поднос ко рту → жевание → выплёвывание
  порциями, стак делится на порции, ничего не теряется;
• setLootBridge() — прямой мост к RaftLoot, не зависит от того,
  пробрасывает ли WORLD-фасад deps.
============================================================ */
(function(){
'use strict';
const TAU=Math.PI*2;
const TENT_HP=50,SPEAR_DMG=10,BITE_CD=.5,MAW_R=46,GRAB_R=26,MELEE=140,MAX_TENT_LEN=178,HUNT_STAND=150;
const HEAR_R=620,SRC_R=340,HEAR_ON=.5,HEAR_OFF=.16,HEAR_GRACE=1.2;
const INTERP=0.15;
const CHEW_TIME=2.4,EAT_MIN=5,EAT_MAX=7,SPIT_BREAK=.35;
const BITE_MIN=3,BITE_MAX=15;
const BY_BORED=[10,30],BY_SCARED=[60,180],BY_FED=[10,60],BY_RAID=[10,30];
const BORED_MIN=18,BORED_MAX=34;
const SATED_MIN=4,SATED_MAX=6.5;
const NEAR_SW=620;
const NOTICE_R=340,DASH_TRIGGER_R=MAX_TENT_LEN+35,DASH_STOP_R=HUNT_STAND+10,DASH_MAX_T=3.2;
/* --- лут-добыча --- */
const LOOT_GRAB_R=30;            // точность касания щупальцем
const LOOT_HAUL_SPD=215;         // поднос ко рту
const LOOT_CHEW_MIN=1.6;         // жевание до первого плевка
const LOOT_SPIT_EVERY=[.5,.85];
const LOOT_MAX_PORTIONS=6;
const GRAB_DISTRACT_R=340;       // радиус спасения жертвы броском
const INTERRUPTIBLE={dash:1,approach:1,windup:1,feel:1};
const DIFF_CFG={
calm:{hearMul:0,hearR:0,decay:.35,coolMul:2.0,raftCd:999,noAgro:99,crawls:0,maxAtk:0,notice:99,pull:45,bite:.7,reaggro:99,byeMul:1.4,tries:0,hearOn:99,dashSpd:0},
normal:{hearMul:1,hearR:1,decay:.22,coolMul:1.0,raftCd:12,noAgro:4,crawls:2,maxAtk:3,notice:1.4,pull:60,bite:1,reaggro:4,byeMul:1,tries:3,hearOn:HEAR_ON,dashSpd:290},
storm:{hearMul:1.45,hearR:1.25,decay:.13,coolMul:.65,raftCd:5.5,noAgro:.6,crawls:3,maxAtk:5,notice:.65,pull:80,bite:1.3,reaggro:1.2,byeMul:.45,tries:4,hearOn:HEAR_ON*.85,dashSpd:375}
};
let D=null,BRIDGE=null,ready=false,wasHost=null;
let kr=null,cdHidden=5,farSpawn=false,hits=[],hitSeq=0,lastHit=0,pushes=[],pushSeq=0,lastPush=0;
let parts=[],rings=[],shakeReq=0;
let ambientHeat=0,ambientX=0,ambientY=0,noiseFlash=0,earshot=0;
let GT=0,clockOff=null,buf=[],lastVX=0,lastVY=0,lastVA=0;
const playerNoise=new Map();
const lootBaits=[];
let lootSeq=0;
const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const dist=(a,b,c,d)=>Math.hypot(a-c,b-d);
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const rng=(r)=>r[0]+Math.random()*(r[1]-r[0]);
function mix(a,b,t){const p=h=>[1,3,5].map(i=>parseInt(h.substr(i,2),16)),A=p(a),B=p(b);
return 'rgb('+A.map((v,i)=>Math.round(v+(B[i]-v)*t)).join(',')+')'}
const ARMA=(()=>{const o=[];for(let i=0;i<10;i++)o.push(mix('#8a3a58','#200c1a',i/9));return o})();
const ARMB=(()=>{const o=[];for(let i=0;i<10;i++)o.push(mix('#63263f','#160710',i/9));return o})();
const FEELA=(()=>{const o=[];for(let i=0;i<13;i++)o.push(mix('#94405e','#2a0f1e',i/12));return o})();
const ARMBASE=[98,110,86,118,116,88,108,96];
const armLenOf=si=>ARMBASE.map((v,i)=>v*(0.88+hs(si,i*7+3)*0.24));
const netOn=()=>!!(D&&D.net&&typeof D.net.on==='function'&&D.net.on());
const isHost=()=>!netOn()||!(D.net&&typeof D.net.host==='function')||!!D.net.host();
const nowTime=()=>D&&typeof D.time==='function'?D.time():GT;
const meObj=()=>D&&typeof D.me==='function'?D.me():null;
const meId=()=>{const m=meObj();return m&&m.id!=null?m.id:null};
const playersList=()=>D&&typeof D.players==='function'?(D.players()||[]):[];
const pById=id=>id!=null&&D&&typeof D.pById==='function'?D.pById(id):null;
const isSolid=(x,y)=>D&&typeof D.solid==='function'?!!D.solid(x,y):false;
/* --- острова: твёрдая коллизия --- */
const BODY_R=56;
const islandList=()=>{
if(D&&typeof D.islands==='function'){const v=D.islands();if(Array.isArray(v))return v}
if(D&&Array.isArray(D.islands))return D.islands;
return (typeof islands!=='undefined'&&Array.isArray(islands))?islands:[];
};
const islandPos=isl=>{
const ES=window.EnemySystem;
if(ES&&typeof ES.getIslandPos==='function'){const p=ES.getIslandPos(isl);if(p)return p}
return{x:isl.x||0,y:isl.y||0};
};
const islSquash=()=>typeof ISL_SQUASH==='number'?ISL_SQUASH:.82;
function landInfo(x,y,pad){
const ES=window.EnemySystem,p=pad||0;
for(const isl of islandList()){
if(!isl)continue;
if(ES&&typeof ES.isPointOnLand==='function'&&ES.isPointOnLand(isl,x,y,p))return isl;
if(typeof islandAt==='function'&&islandAt(x,y)===isl&&p<=0)return isl;
const ip=islandPos(isl),sq=islSquash();
const dx=x-ip.x,dy=(y-ip.y)/sq;
if(Math.hypot(dx,dy)>(isl.r||180)+90)continue;
const rMax=typeof islR==='function'?islR(isl,Math.atan2(dy,dx)):(isl.r||180);
if(Math.hypot(dx,dy)<=Math.max(0,rMax-p))return isl;
}
return null;
}
const onLand=(x,y,pad)=>!!landInfo(x,y,pad);
/* точка вне берега острова в направлении от его центра */
function shoreOut(isl,x,y,extra){
const ip=islandPos(isl),sq=islSquash();
let dx=x-ip.x,dy=(y-ip.y)/sq;const d=Math.hypot(dx,dy)||1;dx/=d;dy/=d;
const rMax=typeof islR==='function'?islR(isl,Math.atan2(dy,dx)):(isl.r||180);
const rr=rMax+(extra||0);
return{x:ip.x+dx*rr,y:ip.y+dy*rr*sq};
}
/* тело не входит в остров: выталкивание + скольжение вдоль берега */
function collideIslands(s){
for(let pass=0;pass<2;pass++)for(const isl of islandList()){
if(!isl)continue;
const ip=islandPos(isl),sq=islSquash();
const dx=s.x-ip.x,dy=(s.y-ip.y)/sq,d=Math.hypot(dx,dy);
if(d>(isl.r||180)+BODY_R+90)continue;
const rMax=typeof islR==='function'?islR(isl,Math.atan2(dy,dx)):(isl.r||180);
const minD=rMax+BODY_R;
if(d>=minD)continue;
const nx=d>1?dx/d:1,ny=d>1?dy/d:0;
s.x=ip.x+nx*minD;s.y=ip.y+ny*minD*sq;
let wx=nx,wy=ny*sq;const wl=Math.hypot(wx,wy)||1;wx/=wl;wy/=wl;
const vn=s.vx*wx+s.vy*wy;
if(vn<0){s.vx-=vn*wx;s.vy-=vn*wy}
}
}
/* руление вокруг острова, если цель за ним */
function steerAround(s,gx,gy,dt,power){
const dx=gx-s.x,dy=gy-s.y,d=Math.hypot(dx,dy)||1;
const px=s.x+dx/d*110,py=s.y+dy/d*110;
const isl=landInfo(px,py,-BODY_R*.6);
if(!isl)return;
const ip=islandPos(isl);
let tx=-(s.y-ip.y),ty=(s.x-ip.x);const tl=Math.hypot(tx,ty)||1;tx/=tl;ty/=tl;
if(tx*dx+ty*dy<0){tx=-tx;ty=-ty}
s.vx+=tx*power*dt;s.vy+=ty*power*dt;
}
/* щупальце не тянется сквозь почву: обрезать цель до берега */
function clampTipTarget(s){
const R=rootOf(s,s.fk),dx=s.ax-R.x,dy=s.ay-R.y,d=Math.hypot(dx,dy);
if(d<20)return;
const steps=Math.ceil(d/12);
for(let i=1;i<=steps;i++){
const f=i/steps,x=R.x+dx*f,y=R.y+dy*f;
if(onLand(x,y,2)){
const bf=Math.max(0,(i-1)/steps);
s.ax=R.x+dx*bf;s.ay=R.y+dy*bf;
return;
}
}
}
function abortLoot(s,msg){
const id=s.lootId;
for(let i=lootBaits.length-1;i>=0;i--)if(lootBaits[i].id===id)lootBaits.splice(i,1);
s.lootId=null;s.mode='tile';s.baitX=null;s.baitY=null;s.baitT=0;s.baitChecked=false;
if(msg)toastMsg(msg);
if(s.st==='feel'){s.ph='back';s.t=0}
else if(s.st==='dash'||s.st==='approach'||s.st==='windup')toRoam(5);
}
const toastMsg=m=>{if(m&&D&&typeof D.toast==='function')D.toast(m)};
const sfxPlay=s=>{if(s&&D&&typeof D.sfx==='function')D.sfx(s)};
/* --- мост к луту (не зависит от фасада WORLD) --- */
function setLootBridge(b){BRIDGE=b||null;return true}
const bridgeTake=id=>{
if(BRIDGE&&typeof BRIDGE.take==='function')return BRIDGE.take(id);
if(D&&typeof D.takeLoot==='function')return D.takeLoot(id);
return null;
};
const bridgeSpit=(it,x,y,vx,vy)=>{
if(BRIDGE&&typeof BRIDGE.spit==='function')return BRIDGE.spit(it,x,y,vx,vy);
if(D&&typeof D.spitItem==='function')return D.spitItem(it,x,y,vx,vy);
};
const bridgeIcon=(g,k,r,w)=>{
try{
if(BRIDGE&&typeof BRIDGE.icon==='function')return BRIDGE.icon(g,k,r,w,true)!==false;
if(D&&typeof D.lootIcon==='function')return D.lootIcon(g,k,r,w,true)!==false;
}catch(e){}
return false;
};
const lootName=k=>(BRIDGE&&BRIDGE.name&&BRIDGE.name[k])||(D&&D.NAME&&D.NAME[k])||k;
function diffVal(){
if(BRIDGE&&typeof BRIDGE.difficulty==='function'){
const v=BRIDGE.difficulty();
if(v==='calm'||v==='normal'||v==='storm')return v;
}
return D&&typeof D.difficulty==='function'?D.difficulty():'normal';
}
const cfg=()=>DIFF_CFG[diffVal()]||DIFF_CFG.normal;
function aggr(){
const b={calm:.6,normal:1,storm:1.45}[diffVal()]||1;
const got=D&&typeof D.got==='function'?(D.got()||0):0;
return b*(.4+.6*Math.min(1,got/110));
}
const enraged=()=>diffVal()==='storm'||aggr()>1.15;
function threshold(){const df=diffVal();return df==='storm'?2:df==='calm'?8:4}
function recordPlayerNoise(id,x,y,amt){
if(id==null||!(amt>0))return;
const cur=playerNoise.get(id)||{heat:0,x,y,t:GT};
const age=Math.max(0,GT-cur.t);
cur.heat=Math.min(2.5,cur.heat*Math.exp(-age*.28)+amt);
cur.x=x;cur.y=y;cur.t=GT;
playerNoise.set(id,cur);
}
function swimmers(){return playersList().filter(p=>p&&p.sw&&!p.eaten&&!p.dead)}
function nearestSwimmer(){let b=null,bd=1e9;for(const p of swimmers()){const d=dist(kr.x,kr.y,p.x,p.y);if(d<bd){bd=d;b=p}}return b}
function loudestSwimmer(maxR){
let best=null,bestScore=-1;
for(const p of swimmers()){
const d=dist(kr.x,kr.y,p.x,p.y);
if(d>maxR)continue;
const pn=playerNoise.get(p.id);
const nh=(pn&&(GT-pn.t)<10)?pn.heat*Math.exp(-(GT-pn.t)*.2):0;
const score=(1+nh*2.8)/(1+d/280);
if(score>bestScore){bestScore=score;best=p}
}
return best;
}
const baitScore=(b,x,y)=>(b.val*2.2)/(1+dist(x,y,b.x,b.y)/220);
/* ---------- РЕГИСТРАЦИЯ ПРИМАНКИ + ПЕРЕАГРОВКА ---------- */
function registerLootBait(x,y,meta){
if(!ready||!isHost()||diffVal()==='calm')return null;
if(typeof x!=='number'||typeof y!=='number')return null;
const m=meta||{};
if(m.deck||m.land||m.island||m.ground||onLand(x,y,-4)||isSolid(x,y)){
const lid=m.id!=null?m.id:null;
if(lid!=null){
for(let i=lootBaits.length-1;i>=0;i--)if(lootBaits[i].id===lid)lootBaits.splice(i,1);
if(kr&&kr.mode==='loot'&&kr.lootId===lid)abortLoot(kr,'🦑 Добыча на берегу — кальмар не может её достать');
}
return null;
}
const val=Math.max(1,Number(m.val||m.value||(m.k==='meat'||m.k==='fish'?3:1))||1);
const id=m.id!=null?m.id:(++lootSeq);
let item=lootBaits.find(b=>b.id===id);
if(item&&item.claimed)return null;
const fresh=!item;
if(!item){
item={id,x,y,k:m.k||'loot',val,t:GT,expires:GT+(m.ttl||26),claimed:false};
lootBaits.push(item);
}else{
item.x=x;item.y=y;item.val=Math.max(item.val,val);
if(m.k)item.k=m.k;
}
if(lootBaits.length>32)lootBaits.shift();
const s=kr;
if(!s)return item;
/* рот занят / уже несёт добычу — только обновили координаты */
if(s.cargo||s.st==='eat'||s.st==='maw')return item;
if(s.mode==='loot'&&s.lootId===item.id)return item;
const d=dist(s.x,s.y,x,y);
const canTake=s.st==='roam'||(s.st==='retreat'&&!s.postEat)||
!!INTERRUPTIBLE[s.st]||(s.st==='grab'&&d<=GRAB_DISTRACT_R);
if(!canTake)return item;
/* уже летит за другой приманкой — переключаемся только на заметно лучшую */
if(s.mode==='loot'&&s.lootId!=null){
const cur=lootBaits.find(b=>b.id===s.lootId&&!b.claimed);
if(cur&&baitScore(cur,s.x,s.y)>baitScore(item,s.x,s.y)*1.1)return item;
}
const wasHunt=s.mode==='hunt',wasGrab=s.st==='grab';
if(wasGrab){
release(false);
toastMsg('🦑 Кальмар бросил жертву — его отвлёк брошенный лут!');
}
s.lootId=item.id;s.mode='loot';s.ax=x;s.ay=y;
s.noAgro=0;s.bored=0;s.cool=0;s.alert=1;s.tries=0;s.target=null;
s.baitX=x;s.baitY=y;s.baitT=14;s.baitChecked=false;
if(fresh)s.heat=Math.min(2.4,(s.heat||0)+.35*val);
s.ph=null;s.t=0;s.fk=Math.random()<.5?0:1;s.eye=1;s.tw=.8;
if(d>DASH_TRIGGER_R){
s.st='dash';s.ext=Math.min(s.ext||0,.6);
sfxPlay('charge');emitWe({e:'warn',k:'loot'});
}else if(d>MAX_TENT_LEN-26){
s.st='approach';s.sx=x;s.sy=y;
sfxPlay('warn');emitWe({e:'warn',k:'loot'});
}else{
s.st='windup';
sfxPlay('warn');emitWe({e:'warn',k:'loot'});
}
if(wasHunt&&!wasGrab){
inkAt(s.x,s.y,5,26);
toastMsg('🦑 Кальмар отвлёкся на брошенный лут!');
}
return item;
}
function bestLootBait(maxR){
for(let i=lootBaits.length-1;i>=0;i--){
const b=lootBaits[i];
if(b.claimed||b.expires<=GT||onLand(b.x,b.y,-4)||isSolid(b.x,b.y))lootBaits.splice(i,1);
}
if(D&&typeof D.loot==='function'){
const ext=D.loot()||[];
for(const it of ext){
if(!it||it.picked||it.gone||it.deck||onLand(it.x,it.y,-4)||isSolid(it.x,it.y))continue;
if(!lootBaits.some(b=>b.id===it.id&&it.id!=null)){
lootBaits.push({id:it.id,x:it.x,y:it.y,k:it.k||'loot',val:it.val||1,t:GT,expires:GT+25,claimed:false});
}
}
}
if(!kr||!lootBaits.length)return null;
let best=null,bestScore=-1;
for(const b of lootBaits){
if(dist(kr.x,kr.y,b.x,b.y)>maxR)continue;
const sc=baitScore(b,kr.x,kr.y);
if(sc>bestScore){bestScore=sc;best=b}
}
return best;
}
/* ---------- ВЗЯТЬ ЛУТ ЩУПАЛЬЦЕМ (без уничтожения) ---------- */
function takeLootBait(b){
const s=kr;if(!s)return;
if(onLand(b.x,b.y,-4)||isSolid(b.x,b.y)){abortLoot(s,'🦑 Добыча на берегу — кальмар не может её достать');return}
b.claimed=true;
let snap=null;
try{snap=bridgeTake(b.id)}catch(e){snap=null}
if(!snap||!snap.k){
/* лут уже подобрали — кракен хватает воду */
burst(s.tx,s.ty,'#dff2fb',6,52,.3);sfxPlay('splash');
s.lootId=null;s.mode='tile';s.ph='back';s.tw=.4;
return;
}
s.cargo={k:snap.k,n:Math.max(1,snap.n|0||1),w:snap.w||null};
s.cargoLeft=s.cargo.n;
s.ph='haul';s.slack=.15;s.tw=.7;s.ext=1;
s.lootId=null;s.baitX=null;s.baitY=null;s.baitT=0;s.baitChecked=false;
s.heat=Math.max(0,(s.heat||0)*.6);
burst(s.tx,s.ty,'#dff2fb',9,74,.36);sfxPlay('splash');
emitWe({e:'lootTake',x:Math.round(s.tx),y:Math.round(s.ty),k:s.cargo.k,n:s.cargo.n});
toastMsg('🦑 Кальмар схватил '+lootName(s.cargo.k)+' и тащит ко рту');
}
function startLootEating(){
const s=kr;if(!s)return;
const c=s.cargo;
if(!c){s.ph='back';return}
const total=Math.max(1,c.n|0);
const chunks=Math.min(total,LOOT_MAX_PORTIONS);
const list=[];let left=total;
for(let i=0;i<chunks;i++){
const q=i===chunks-1?left:Math.max(1,Math.floor(total/chunks));
const take=Math.min(left,q);list.push(take);left-=take;
}
s.st='eat';s.eatKind='loot';s.eatT=0;s.eatIdx=0;s.eatList=list;
s.eatDur=LOOT_CHEW_MIN+chunks*.62;
s.eatNext=LOOT_CHEW_MIN;
s.chew=1;s.swallow=0;s.sated=0;s.satedT=0;
s.ext=0;s.ph=null;s.slack=.42;s.dragging=false;s.gp=null;s.victim=null;s.eatId=null;
s.reveal=1;s.heat=0;s.bored=0;s.mode='loot';
shakeReq=Math.max(shakeReq,5);sfxPlay('gulp');
inkAt(s.x,s.y,7,34);
emitWe({e:'lootChew',k:c.k,n:total});
toastMsg('🦑 Кальмар жуёт '+lootName(c.k)+'…');
}
/* выплёвываем порцию: ни один предмет не теряется */
function spitLootPortion(){
const s=kr,c=s.cargo;if(!s||!c)return;
const q=s.eatList[s.eatIdx++]||1;
const M=mouthOf(s);
for(let i=0;i<q;i++){
const a=s.a+(Math.random()-.5)*2.2;
const sp=140+Math.random()*120;
const vx=Math.cos(a)*sp,vy=Math.sin(a)*sp;
const it={k:c.k,n:1,w:c.w||null};
bridgeSpit(it,M.x,M.y,vx,vy);
emitWe({e:'spit',x:Math.round(M.x),y:Math.round(M.y),k:c.k,b:0,
vx:Math.round(vx),vy:Math.round(vy),w:c.w||null});
}
s.cargoLeft=Math.max(0,(s.cargoLeft||0)-q);
s.chew=1;s.tw=Math.max(s.tw,.55);
burst(M.x,M.y,'#dff2fb',6,86,.36);sfxPlay('spit');
}
function finishLootEating(){
const s=kr;if(!s)return;
while(s.eatIdx<s.eatList.length)spitLootPortion();
s.cargo=null;s.cargoLeft=0;s.eatKind=null;s.eatList=[];s.eatIdx=0;
s.chew=0;s.swallow=0;s.sated=0;s.satedT=0;s.eatId=null;
s.mode='tile';s.lootId=null;
s.noAgro=Math.max(s.noAgro||0,2.5);
s.raftCd=Math.max(s.raftCd||0,6);
toRoam(5+Math.random()*3);
toastMsg('🦑 Кальмар всё выплюнул и потерял интерес');
emitWe({e:'lootDone'});
}
function burst(x,y,col,n,sp,life){for(let i=0;i<n;i++){const a=Math.random()*TAU,v=sp*(.35+Math.random());
parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,l:life*(.6+Math.random()*.7),m:life,c:col,s:1.2+Math.random()*2.4})}}
function inkAt(x,y,n,sp){for(let i=0;i<n;i++){const a=Math.random()*TAU,v=(sp||26)*(.2+Math.random());
parts.push({x:x+Math.cos(a)*9,y:y+Math.sin(a)*9,vx:Math.cos(a)*v,vy:Math.sin(a)*v,
l:1.5+Math.random()*1.8,m:3.3,c:'#130818',s:5+Math.random()*10,ink:1})}}
function ringAt(x,y,r,col,life){rings.push({x,y,r:r||10,maxR:(r||10)*3.2,l:life||.7,m:life||.7,c:col||'rgba(223,242,251,'})}
function tickParts(dt){
for(let i=rings.length-1;i>=0;i--){const r=rings[i];r.l-=dt;r.r+=(r.maxR-r.r)*Math.min(1,dt*5);if(r.l<=0)rings.splice(i,1)}
for(let i=parts.length-1;i>=0;i--){const p=parts[i];
p.x+=p.vx*dt;p.y+=p.vy*dt;const f=p.ink?Math.exp(-1.1*dt):Math.exp(-2.4*dt);
p.vx*=f;p.vy*=f;if(p.ink)p.s+=7*dt;p.l-=dt;if(p.l<=0)parts.splice(i,1)}
if(parts.length>340)parts.splice(0,parts.length-340)}
const attackable=st=>st==='dash'||st==='windup'||st==='feel'||st==='grab'||st==='maw';
function emitWe(o){if(netOn()&&isHost()&&D.net&&typeof D.net.send==='function')D.net.send('we',o)}
function cub(p0,p1,p2,p3,n,out){for(let i=1;i<=n;i++){const t=i/n,u=1-t;
out.push([u*u*u*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t*t*t*p3[0],
u*u*u*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t*t*t*p3[1]])}}
function quad(p0,p1,p2,n,out){for(let i=1;i<=n;i++){const t=i/n,u=1-t;
out.push([u*u*p0[0]+2*u*t*p1[0]+t*t*p2[0],u*u*p0[1]+2*u*t*p1[1]+t*t*p2[1]])}}
const MANTLE=(()=>{const o=[[20,0]];
cub([20,0],[4,-32],[-62,-38],[-112,-19],8,o);
cub([-112,-19],[-142,-9],[-168,-4],[-192,0],6,o);
cub([-192,0],[-168,4],[-142,9],[-112,19],6,o);
cub([-112,19],[-62,38],[4,32],[20,0],8,o);return o})();
const FIN=sd=>{const o=[[-124,sd*11]];
quad([-124,sd*11],[-172,sd*40],[-198,sd*13],7,o);
o.push([-186,sd*9],[-192,sd*5],[-178,sd*6]);
quad([-178,sd*6],[-152,sd*3],[-124,sd*2],6,o);return o};
const FINA=FIN(-1),FINB=FIN(1);
const HEAD=(()=>{const o=[];for(let i=0;i<18;i++){const a=i/18*TAU;o.push([8+Math.cos(a)*24,Math.sin(a)*19])}return o})();
function ellipsePts(cx,cy,rx,ry,rot,n){const o=[],c=Math.cos(rot),s=Math.sin(rot);
for(let i=0;i<n;i++){const a=i/n*TAU,x=Math.cos(a)*rx,y=Math.sin(a)*ry;o.push([cx+x*c-y*s,cy+x*s+y*c])}return o}
function armPoly(s,i,t,conv){
const spread=(i-3.5)*0.34;
const base=s.a+spread*(1-conv)+(conv?(s.angTip-s.a)*conv+(i-3.5)*0.11:0);
const len=s.armLen[i]*(1-conv*0.35);
const tw=(s.tw||0)*(i%2?1:-1);
const pts=[];
for(let f=0;f<=1.001;f+=0.125){
const wave=Math.sin(f*2.7+t*2.0+i*0.42)*0.17*f+Math.sin(t*0.8+i*0.3)*0.04;
const curl=conv?Math.sin(f*2.2+t*3+i*0.5)*0.16*f:0;
const jerk=tw*0.3*f*f+Math.sin(f*9+t*13+i)*0.03*f*(s.hurt||0);
const ang=base+wave+curl+jerk,r=len*f;
pts.push({x:s.x+Math.cos(ang)*r,y:s.y+Math.sin(ang)*r});
}
return pts;
}
const angDiff=(a,b)=>{let d=(b-a)%TAU;if(d>Math.PI)d-=TAU;if(d<-Math.PI)d+=TAU;return d};
const turnTo=(a,b,m)=>a+clamp(angDiff(a,b),-m,m);
const lerpAng=(a,b,f)=>a+angDiff(a,b)*f;
const MOUTH=26,mouthOf=s=>({x:s.x+Math.cos(s.a)*MOUTH,y:s.y+Math.sin(s.a)*MOUTH});
const rootOf=(s,k)=>{const c=Math.cos(s.a),n=Math.sin(s.a);return{x:s.x+c*24-n*(k?9:-9),y:s.y+n*24+c*(k?9:-9)}};
const idleTip=(s,k,t,m)=>{const r=rootOf(s,k),c=Math.cos(s.a),n=Math.sin(s.a),
w=Math.sin(t*1.25+k*2.4)*(13+(m||0))+(s.tw||0)*(k?8:-8);
return{x:r.x+c*132-n*w,y:r.y+n*132+c*w}};
function feelerPts(s,k,t){
const R=rootOf(s,k),act=k===s.fk&&s.ext>.02,T=act?{x:s.tx,y:s.ty}:idleTip(s,k,t,s.st==='windup'?9:0);
const dx=T.x-R.x,dy=T.y-R.y,L=Math.hypot(dx,dy)||1,nx=-dy/L,ny=dx/L,sl=act?s.slack:.42,
amp=Math.min(26,L*.11)*(.3+sl)+2+(s.tw||0)*4,pts=[];
for(let i=0;i<=12;i++){const f=i/12,
w=Math.sin(f*4.6-t*2.9+k*2.2)*amp*Math.sin(Math.PI*f)*.5+Math.sin(Math.PI*f)*sl*L*.08*(k?1:-1);
pts.push({x:R.x+dx*f+nx*w,y:R.y+dy*f+ny*w})}
return pts;
}
/* ---------- РУКИ: живые щупальца ---------- */
const ARM_CODE={idle:0,probe:1,touch:2,back:3,raise:4,slam:5};
const ARM_NAME=['idle','probe','touch','back','raise','slam'];
function ensureArms(s){
if(!s.arms||s.arms.length!==8){
s.arms=[];
for(let i=0;i<8;i++)s.arms.push({st:'idle',t:Math.random()*3,dur:1,x:s.x,y:s.y,vx:0,vy:0,gx:s.x,gy:s.y,z:0,seed:Math.random()*9,cool:Math.random()*2});
}
return s.arms;
}
function armRoot(s,i){
const spread=(i-3.5)*0.34,a=s.a+spread*.45;
return{x:s.x+Math.cos(a)*20,y:s.y+Math.sin(a)*20};
}
function armIdleTip(s,i,t){
const poly=armPoly(s,i,t,s.conv||.1);
return poly[poly.length-1];
}
function armPts(s,i,t){
const arm=s.arms&&s.arms[i];
if(!arm||(arm.st==='idle'&&(arm.z||0)<.02))return armPoly(s,i,t,s.conv||.1);
const R=armRoot(s,i),T={x:arm.x,y:arm.y};
const dx=T.x-R.x,dy=T.y-R.y,L=Math.hypot(dx,dy)||1,nx=-dy/L,ny=dx/L,pts=[];
for(let j=0;j<=12;j++){
const f=j/12;
const sway=Math.sin(f*4.2-t*2.6+arm.seed)*Math.min(20,L*.1)*Math.sin(Math.PI*f);
const lift=f<.7?Math.sin(f/.7*Math.PI*.5):1-(f-.7)/.3*.22;
pts.push({x:R.x+dx*f+nx*sway,y:R.y+dy*f+ny*sway,z:(arm.z||0)*lift});
}
return pts;
}
function armSend(s,i,st,gx,gy,dur){
const arm=ensureArms(s)[i];
arm.st=st;arm.t=0;arm.dur=dur||1;arm.gx=gx;arm.gy=gy;
if(arm.st!=='idle'&&arm.z<.05){ringAt(arm.x,arm.y,12);burst(arm.x,arm.y,'#dff2fb',5,55,.4)}
}
function armGoal(s,i,t){
const arm=s.arms[i];
if(arm.st==='idle'||arm.st==='back')return armIdleTip(s,i,t);
if(arm.st==='touch')return{x:arm.gx+Math.cos(t*3.4+arm.seed)*8,y:arm.gy+Math.sin(t*2.6+arm.seed)*5.5};
if(arm.st==='raise')return{x:arm.gx-Math.cos(s.a)*16,y:arm.gy-Math.sin(s.a)*16};
return{x:arm.gx,y:arm.gy};
}
function armZTarget(arm){
switch(arm.st){
case 'probe':{const f=clamp(arm.t/Math.max(.01,arm.dur),0,1);return .18+Math.sin(f*Math.PI)*.5}
case 'touch':return .1;
case 'back':return .38;
case 'raise':return 1;
case 'slam':return 0;
default:return 0;
}
}
function armsTick(s,dt,host){
const arms=ensureArms(s),t=GT;
for(let i=0;i<8;i++){
const arm=arms[i];arm.t+=dt;arm.cool=Math.max(0,(arm.cool||0)-dt);
const g=armGoal(s,i,t);
if(arm.st==='idle'){
arm.x=g.x;arm.y=g.y;arm.vx=0;arm.vy=0;
}else{
const stiff=arm.st==='slam'?90:arm.st==='raise'?11:arm.st==='touch'?22:15;
const damp=2*Math.sqrt(stiff)*(arm.st==='slam'?.55:.82);
arm.vx+=((g.x-arm.x)*stiff-arm.vx*damp)*dt;
arm.vy+=((g.y-arm.y)*stiff-arm.vy*damp)*dt;
const vm=arm.st==='slam'?620:300,v=Math.hypot(arm.vx,arm.vy);
if(v>vm){arm.vx*=vm/v;arm.vy*=vm/v}
arm.x+=arm.vx*dt;arm.y+=arm.vy*dt;
}
const zt=armZTarget(arm),zr=arm.st==='slam'?11:arm.st==='raise'?3.2:2.6;
const pz=arm.z;
arm.z+=(zt-arm.z)*Math.min(1,dt*zr);
if(pz<.16&&arm.z>=.16&&arm.st!=='idle'){ringAt(arm.x,arm.y,13);burst(arm.x,arm.y,'#dff2fb',6,60,.42)}
if(pz>=.16&&arm.z<.16&&(arm.st==='back'||arm.st==='idle'))ringAt(arm.x,arm.y,11);
if(host)armPhase(s,i,dt);
}
if(host)armDirector(s,dt);
}
function armPhase(s,i,dt){
const arm=s.arms[i],d=dist(arm.x,arm.y,arm.gx,arm.gy);
if(arm.st==='probe'){
if(d<17||arm.t>arm.dur+1.2){
armSend(s,i,'touch',arm.gx,arm.gy,1.1+Math.random()*1.2);
ringAt(arm.x,arm.y,15);burst(arm.x,arm.y,'#dff2fb',7,70,.4);sfxPlay('splash');
armTouchHit(s,i);
}
}else if(arm.st==='touch'){
if(arm.t>arm.dur){
const nt=armNextTile(s,arm);
if(nt&&Math.random()<.55)armSend(s,i,'probe',nt.x,nt.y,.9);
else armSend(s,i,'back',arm.gx,arm.gy,1.1);
}
}else if(arm.st==='back'){
const g=armIdleTip(s,i,GT);
if(dist(arm.x,arm.y,g.x,g.y)<26||arm.t>arm.dur+1){arm.st='idle';arm.t=0;arm.cool=.6+Math.random()*1.4}
}else if(arm.st==='raise'){
if(arm.t>=arm.dur)armSend(s,i,'slam',arm.gx,arm.gy,.17);
}else if(arm.st==='slam'){
if(arm.t>=arm.dur){
doSlamImpact(arm.gx,arm.gy);
armSend(s,i,'back',arm.gx,arm.gy,1.2);
if(s.ph==='angry')s.slamHit=true;
}
}
}
function armTouchHit(s,i){
const arm=s.arms[i];
for(const p of playersList()){
if(!p||p.eaten||p.dead||(p.immune||0)>0)continue;
if(dist(p.x,p.y,arm.x,arm.y)<30+(p.sw?8:0)){
if(s.st==='feel'&&s.mode==='tile'){startGrab(p);return}
if((s.st==='grab'||s.st==='maw')&&p.id!==s.victim){
const dx=p.x-arm.x,dy=p.y-arm.y,d=Math.hypot(dx,dy)||1;
knockPlayer(p,dx/d*230,dy/d*230);
burst(p.x,p.y,'#dff2fb',10,110,.45);
}
return;
}
}
}
function knockPlayer(p,kx,ky){
const my=meId();
if(my!=null&&p.id===my&&typeof D.knock==='function')D.knock(p.id,kx,ky);
else{pushes.push([++pushSeq,p.id,Math.round(kx),Math.round(ky)]);if(pushes.length>12)pushes.shift()}
}
function armNextTile(s,arm){
if(!D||!D.TS)return null;
const per=perimeter(),c=[];
for(const[a,b]of per){
const x=a*D.TS,y=b*D.TS;
if(dist(x,y,arm.gx,arm.gy)<D.TS*1.6&&dist(x,y,s.x,s.y)<205&&dist(x,y,arm.gx,arm.gy)>8)c.push({x,y});
}
return c.length?c[(Math.random()*c.length)|0]:null;
}
function armDirector(s,dt){
if(diffVal()==='calm')return;
s.armT=(s.armT||0)-dt;
const arms=s.arms,df=diffVal();
const busy=arms.filter(a=>a.st==='probe'||a.st==='touch').length;
const free=arms.map((a,i)=>i).filter(i=>arms[i].st==='idle'&&arms[i].cool<=0);
if(!free.length||s.armT>0)return;
const pick=()=>free[(Math.random()*free.length)|0];
if(s.mode==='tile'&&s.ph!=='angry'&&(s.st==='feel'||s.st==='approach'||s.st==='windup')){
const want=df==='storm'?3:2;
if(busy>=want)return;
const per=perimeter();if(!per.length||!D.TS)return;
const c=per.map(([a,b])=>({x:a*D.TS,y:b*D.TS}))
.filter(p=>dist(p.x,p.y,s.x,s.y)<205&&dist(p.x,p.y,s.ax,s.ay)>34)
.filter(p=>!arms.some(a=>(a.st==='probe'||a.st==='touch')&&dist(p.x,p.y,a.gx,a.gy)<36));
if(!c.length)return;
c.sort((p,q)=>dist(p.x,p.y,s.hx0||0,s.hy0||0)-dist(q.x,q.y,s.hx0||0,s.hy0||0));
const tgt=c[(Math.random()*Math.min(4,c.length))|0];
armSend(s,pick(),'probe',tgt.x,tgt.y,1.15);
s.armT=.65+Math.random()*.7;
}else if((s.st==='grab'||s.st==='maw')&&busy<2){
let best=null,bd=280;
for(const p of playersList()){
if(!p||p.dead||p.eaten||p.id===s.victim)continue;
const d=dist(p.x,p.y,s.x,s.y);if(d<bd){bd=d;best=p}
}
if(!best)return;
armSend(s,pick(),'probe',best.x,best.y,.8);
s.armT=1.1+Math.random()*.8;
}else if(s.st==='roam'&&busy<1&&Math.hypot(s.x,s.y)<580&&Math.random()<dt*.16){
const a=s.a+(Math.random()-.5)*1.6,r=120+Math.random()*60;
const x=s.x+Math.cos(a)*r,y=s.y+Math.sin(a)*r;
if(onLand(x,y,-6))return;
armSend(s,pick(),'probe',x,y,1.3);
s.armT=2.5+Math.random()*3;
}
}
function doSlamImpact(x,y){
ringAt(x,y,26,'rgba(255,214,170,',.85);
ringAt(x,y,14,'rgba(223,242,251,',1.1);
burst(x,y,'#dff2fb',26,210,.7);burst(x,y,'#8a5a44',10,130,.55);
shakeReq=Math.max(shakeReq,15);sfxPlay('slam');sfxPlay('splash');
toastMsg('🦑 Кальмар со злости бьёт по плоту!');
emitWe({e:'slam',x:Math.round(x),y:Math.round(y)});
if(!isHost())return;
const R=158;
for(const p of playersList()){
if(!p||p.eaten||p.dead)continue;
const d=dist(p.x,p.y,x,y);
if(d>R)continue;
const f=1-d/R,dx=(p.x-x)/(d||1),dy=(p.y-y)/(d||1);
const pow=170+330*f;
knockPlayer(p,dx*pow,dy*pow);
burst(p.x,p.y,'#dff2fb',8,100,.45);
}
}
function startAngrySlam(){
const s=kr;
let tx=s.ax,ty=s.ay;
const per=perimeter();
if(per.length&&D.TS){
let bd=1e9;
for(const[a,b]of per){
const x=a*D.TS,y=b*D.TS,d=dist(x,y,s.x,s.y);
if(d<bd){bd=d;tx=x;ty=y}
}
}
const arms=ensureArms(s);
let bi=0,bd=1e9;
for(let i=0;i<8;i++){const d=dist(arms[i].x,arms[i].y,tx,ty);if(d<bd){bd=d;bi=i}}
for(let i=0;i<8;i++)if(i!==bi&&(arms[i].st==='probe'||arms[i].st==='touch'))armSend(s,i,'back',arms[i].gx,arms[i].gy,1);
armSend(s,bi,'raise',tx,ty,.9);
s.ph='angry';s.slamHit=false;s.ext=Math.max(s.ext,.35);s.tw=1;s.eye=1;
toastMsg('🦑 Никого не нашёл… он в ярости!');
emitWe({e:'warn',k:'angry'});
}
function finishRaftAttack(){
const s=kr,C=cfg(),df=diffVal();
s.attacks++;s.heat=0;s.raftCd=C.raftCd+Math.random()*4;
if(s.attacks>=(s.maxAtk||C.maxAtk)){depart(BY_RAID,null,7+Math.random()*4);return}
toRoam(df==='storm'?3:7+Math.random()*5);
}
function tentacleNear(wx,wy){
if(!kr||!attackable(kr.st))return null;
let best=null,bd=36;const t=GT;
if(kr.ext>.15)for(const p of feelerPts(kr,kr.fk,t)){const d=dist(wx,wy,p.x,p.y);if(d<bd){bd=d;best=p}}
if(kr.arms)for(let i=0;i<8;i++){const a=kr.arms[i];if(a.st==='idle')continue;
for(const p of armPts(kr,i,t)){const d=dist(wx,wy,p.x,p.y-(p.z||0)*52);if(d<bd){bd=d;best=p}}}
if(!best)for(let i=0;i<8;i+=2){const poly=armPoly(kr,i,t,kr.conv||.2);
for(let j=4;j<poly.length;j++){const d=dist(wx,wy,poly[j].x,poly[j].y);if(d<bd){bd=d;best=poly[j]}}}
return best;
}
const feelReveal=(s,k)=>clamp(Math.max(s.reveal||0,k===s.fk?(s.frv||0):0),0,1);
function noise(x,y,amt,actorId){
if(!ready||!isHost()||!(amt>0)||!D||typeof D.tiles!=='function'||!D.TS)return;
const df=diffVal(),C=cfg();
const onRaftSrc=D.tiles().has(Math.round(x/D.TS)+','+Math.round(y/D.TS));
const srcW=onRaftSrc?1:clamp(1-Math.hypot(x,y)/SRC_R,0,1)*.55;
if(srcW<=.02)return;
noiseFlash=1;
ambientHeat=clamp(ambientHeat+amt*srcW*(df==='storm'?1.25:1),0,2.2);
ambientX=x;ambientY=y;
if(actorId!=null)recordPlayerNoise(actorId,x,y,amt*srcW*(df==='storm'?1.3:1));
if(df==='calm'||!kr)return;
const s=kr;
if(s.st==='grab'||s.st==='maw'||s.st==='eat')return;
const dR=Math.hypot(s.x,s.y);
const hearR=HEAR_R*C.hearR;
if(dR>hearR)return;
const fall=.65+.35*(1-dR/hearR);
s.heat=clamp((s.heat||0)+amt*srcW*fall*2.8*C.hearMul,0,2.4);
s.hx0=x;s.hy0=y;s.alert=1;s.cool=0;s.bored=0;
if(s.st==='retreat'&&!s.postEat&&df==='storm'&&s.heat>=C.hearOn){
s.noAgro=0;s.raftCd=0;
startRaftAttack();
}
}
function splash(x,y,amt,actorId){
if(!ready||!isHost()||!(amt>0)||!kr)return;
const df=diffVal(),C=cfg();
if(df==='calm')return;
const s=kr;
if(s.st==='grab'||s.st==='maw'||s.st==='eat')return;
if(s.st==='retreat'&&s.postEat)return;
if((s.splashCd||0)>0)return;
if(onLand(x,y,-4))return;
const hearR=HEAR_R*C.hearR;
const d=dist(s.x,s.y,x,y);
if(d>hearR)return;
const fall=.65+.35*(1-d/hearR);
noiseFlash=Math.max(noiseFlash,.75);
s.alert=1;
s.baitX=x;s.baitY=y;s.baitT=9.0;s.baitChecked=false;s.splashCd=1.8;
s.heat=clamp((s.heat||0)+amt*fall*1.1*C.hearMul,0,2.0);
if(actorId!=null)recordPlayerNoise(actorId,x,y,amt*.35);
if(s.st==='roam'&&!((s.noAgro||0)>C.reaggro)){s.wx=x;s.wy=y;s.t=0}
}
function aggro(){
const s=kr;if(!s)return;
const df=diffVal();if(df==='calm')return;
const st=s.st,C=cfg();
if(st==='grab'||st==='maw'||st==='eat'||st==='retreat')return;
if(s.cargo||s.ph==='haul')return;
if(s.mode==='loot'&&st!=='roam'){
const b=lootBaits.find(x=>x.id===s.lootId&&!x.claimed);
if(b)return;
}
const canReaggro=df==='storm'&&(s.heat>=C.hearOn*.85||s.noAgro<=C.reaggro);
if((s.noAgro||0)>0&&!canReaggro)return;
if(s.mode==='hunt'&&st!=='roam'){
const q=pById(s.target);
if(q&&q.sw&&!q.eaten&&!q.dead){
if(df!=='storm')return;
const loud=loudestSwimmer(NOTICE_R*1.3);
if(!loud||loud.id===q.id)return;
const qN=playerNoise.get(q.id),lN=playerNoise.get(loud.id);
if((lN?lN.heat:0)>(qN?qN.heat:0)*1.45){s.target=loud.id;s.tries=0}
return;
}
}
if(st==='roam')return;
const p=loudestSwimmer(NOTICE_R*1.3)||nearestSwimmer();if(!p)return;
s.agro=true;s.bored=0;
if(st==='feel'){s.mode='hunt';s.target=p.id;s.tries=0;s.ph='back';sfxPlay('warn');return}
startHunt(p);
}
function spawnKraken(){
const a=Math.random()*TAU;
const R=farSpawn?900+Math.random()*130:520+Math.random()*170;
farSpawn=false;
const si=(Math.random()*2147483647)|0;
kr={x:Math.cos(a)*R,y:Math.sin(a)*R,a,vx:0,vy:0,nx:0,ny:0,na:a,ntx:0,nty:0,
st:'roam',cd:4+Math.random()*3,hp:TENT_HP,t:0,vis:0,sub:1,jet:0,pt:0,reveal:0,frv:0,
z:.6,zT:.5,zW:5+Math.random()*6,heat:0,cool:0,hx0:0,hy0:0,
baitX:null,baitY:null,baitT:0,splashCd:0,baitChecked:false,lootId:null,
cargo:null,cargoLeft:0,eatKind:null,
raftCd:0,alert:0,postEat:false,
ext:0,slack:.42,fk:0,ph:null,tx:0,ty:0,ax:0,ay:0,sx:0,sy:0,wx:null,wy:0,
wd:Math.random()<.5?1:-1,mode:'tile',tile:null,tries:0,attacks:0,maxAtk:2+(Math.random()*2|0),notice:0,
conv:.1,angTip:a,target:null,victim:null,biteT:0,rd:0,gp:null,dragging:false,tipV:140,crawls:0,pt2:0,noAgro:0,
blinkLeft:2+Math.random()*4,blinking:false,twT:1+Math.random()*3,tw:0,breath:Math.random()*9,hurt:0,
eatT:0,eatDur:0,eatList:[],eatIdx:0,eatNext:0,chew:0,swallow:0,eatId:null,sated:0,satedT:0,
bored:0,boredMax:BORED_MIN+Math.random()*(BORED_MAX-BORED_MIN),bye:0,
seedInt:si,armLen:armLenOf(si)};
collideIslands(kr);ensureArms(kr);kr.fz=0;kr.tvx=0;kr.tvy=0;
kr.nx=kr.x;kr.ny=kr.y;const i=idleTip(kr,0,0);kr.tx=kr.ntx=i.x;kr.ty=kr.nty=i.y;
inkAt(kr.x,kr.y,6,20);
emitWe({e:'spawn'});
}
function integrate(s,dt,drag){
s.x+=s.vx*dt;s.y+=s.vy*dt;const f=Math.exp(-drag*dt);s.vx*=f;s.vy*=f;
collideIslands(s);
if(isSolid(s.x,s.y)){const r=Math.hypot(s.x,s.y)||1;s.x+=s.x/r*150*dt;s.y+=s.y/r*150*dt}
const R=Math.hypot(s.x,s.y);if(R>1060){s.x*=1060/R;s.y*=1060/R}
}
function jetTo(s,gx,gy,spd,dt){
const br=Math.atan2(gy-s.y,gx-s.x);s.a=turnTo(s.a,br+Math.PI,1.25*dt);s.pt-=dt;
if(s.pt<=0&&dist(s.x,s.y,gx,gy)>40&&Math.abs(angDiff(s.a,br+Math.PI))<.6){
s.pt=1.7+Math.random()*.9;s.jet=1;
s.vx+=Math.cos(s.a+Math.PI)*spd*1.5;s.vy+=Math.sin(s.a+Math.PI)*spd*1.5;
if(s.z<.5)burst(s.x+Math.cos(s.a)*22,s.y+Math.sin(s.a)*22,'#dff2fb',3,30,.8);
if(Math.random()<.4)inkAt(s.x-Math.cos(s.a)*40,s.y-Math.sin(s.a)*40,2,14);
}
steerAround(s,gx,gy,dt,260);
integrate(s,dt,1.5);
}
function dashTo(s,gx,gy,spd,dt){
const dx=gx-s.x,dy=gy-s.y,d=Math.hypot(dx,dy)||1;
const br=Math.atan2(dy,dx);
s.a=turnTo(s.a,br,6.5*dt);
const k=Math.min(1,dt*4.5);
s.vx+=(dx/d*spd-s.vx)*k;s.vy+=(dy/d*spd-s.vy)*k;
s.jet=Math.max(s.jet||0,.85);
if(Math.random()<dt*9)burst(s.x-Math.cos(s.a)*32,s.y-Math.sin(s.a)*32,'#dff2fb',2,45,.45);
if(Math.random()<dt*2.5)inkAt(s.x-Math.cos(s.a)*42,s.y-Math.sin(s.a)*42,1,16);
steerAround(s,gx,gy,dt,520);
integrate(s,dt,.75);
}
function finTo(s,gx,gy,spd,dt,fc){
const dx=gx-s.x,dy=gy-s.y,d=Math.hypot(dx,dy)||1,sp=Math.min(spd,d*1.4),k=Math.min(1,dt*1.8);
s.vx+=(dx/d*sp-s.vx)*k;s.vy+=(dy/d*sp-s.vy)*k;
s.a=turnTo(s.a,fc?Math.atan2(fc.y-s.y,fc.x-s.x):Math.atan2(dy,dx),1.9*dt);steerAround(s,gx,gy,dt,340);integrate(s,dt,.6);
}
function newWay(s){
if(Math.random()<.34){
const ang=Math.atan2(s.y,s.x)+(Math.random()-.5)*1.1,r=600+Math.random()*230;
s.wx=Math.cos(ang)*r;s.wy=Math.sin(ang)*r;
}else{
const ang=Math.atan2(s.y,s.x)+s.wd*(.6+Math.random()*.8),r=300+Math.random()*260;
s.wx=Math.cos(ang)*r;s.wy=Math.sin(ang)*r;
}
if(Math.random()<.3)s.wd=-s.wd;
const isl=landInfo(s.wx,s.wy,-90);
if(isl){const o=shoreOut(isl,s.wx,s.wy,BODY_R+46);s.wx=o.x;s.wy=o.y}
}
function toRoam(cd){const s=kr;s.agro=false;s.st='roam';s.cd=cd;s.t=0;s.wx=null;s.notice=0;s.ph=null;s.ext=0;s.mode='tile';s.lootId=null;s.cool=0}
function depart(range,msg,rd,postEat){
const s=kr;if(!s)return;
const df=diffVal(),C=cfg();
release(false);
s.st='retreat';s.t=0;s.ph=null;s.heat=0;s.bored=0;s.dragging=false;s.postEat=!!postEat;
s.baitX=null;s.baitY=null;s.baitT=0;s.baitChecked=false;s.lootId=null;
s.rd=rd||(7+Math.random()*4);
s.bye=rng(range)*(postEat?1:C.byeMul);
s.noAgro=postEat?12:Math.min(C.noAgro,df==='storm'?C.reaggro:C.noAgro);
s.raftCd=Math.max(s.raftCd||0,postEat?30:C.raftCd);
inkAt(s.x,s.y,10,40);
if(msg){toastMsg(msg);emitWe({e:'lose'})}
}
function loseInterest(){
const s=kr;s.heat=0;s.cool=0;
depart(BY_BORED,'🦑 Кальмар потерял интерес и уходит на глубину');
}
function retract(){const s=kr;s.st='feel';s.ph='back';s.ext=1;s.t=0}
function retractTick(s,dt){
if(!(s.ext>0))return;
s.ext=Math.max(0,s.ext-dt*3.2);
const i=idleTip(s,s.fk,GT);
moveTip(s,i,260,dt);
s.slack=lerp(s.slack,.35,dt*3);
}
function perimeter(){
if(!D||typeof D.tiles!=='function')return[];
const S=D.tiles(),o=[];
for(const k of S){const[a,b]=k.split(',').map(Number);
if(![[1,0],[-1,0],[0,1],[0,-1]].every(d=>S.has((a+d[0])+','+(b+d[1]))))o.push([a,b,k])}
return o;
}
function startRaftAttack(){
if(diffVal()==='calm')return;
const s=kr,C=cfg(),per=perimeter();if(!per.length||!D||!D.TS){s.cd=8;return}
const T=D.TS,fx=s.hx0||0,fy=s.hy0||0;let tot=0;
const w=per.map(p=>{const v=Math.exp(-dist(p[0]*T,p[1]*T,fx,fy)/240)*1.7+.12;tot+=v;return v});
let r=Math.random()*tot,i=0;while(i<per.length-1&&(r-=w[i])>0)i++;
const[a,b,k]=per[i],S=D.tiles();let nd=[1,0],bd=-1e9;
for(const d of[[1,0],[-1,0],[0,1],[0,-1]])if(!S.has((a+d[0])+','+(b+d[1]))){
const q=d[0]*(s.x-a*T)+d[1]*(s.y-b*T);if(q>bd){bd=q;nd=d}}
s.tile=k;s.ax=a*T;s.ay=b*T;s.sx=s.ax+nd[0]*(T/2+96);s.sy=s.ay+nd[1]*(T/2+96);
s.mode='tile';s.lootId=null;s.st='approach';s.t=0;s.tries=0;s.cool=0;
s.crawls=(Math.random()*Math.max(1,C.crawls))|0+(diffVal()==='storm'?1:0);
s.maxAtk=C.maxAtk;s.tw=1;s.bored=0;s.postEat=false;s.slamDone=false;
sfxPlay('warn');toastMsg('🦑 Он услышал шаги и идёт к плоту!');
emitWe({e:'warn',k:'raft'});
}
function startDash(s,p){
s.target=p.id;s.mode='hunt';s.lootId=null;s.st='dash';s.ph=null;s.ext=0;
s.t=0;s.cool=0;s.bored=0;s.postEat=false;
s.fk=Math.random()<.5?0:1;s.eye=1;s.tw=.75;
sfxPlay('charge');emitWe({e:'warn',k:'dash'});
}
function startHunt(p){
if(diffVal()==='calm'||!p)return;
const s=kr,C=cfg();
s.target=p.id;s.mode='hunt';s.lootId=null;s.tries=0;s.cool=0;s.bored=0;s.maxAtk=C.maxAtk;s.postEat=false;
s.fk=Math.random()<.5?0:1;s.eye=1;s.tw=.6;
if(dist(s.x,s.y,p.x,p.y)>DASH_TRIGGER_R){startDash(s,p);return}
s.st='windup';s.ph=null;s.ext=0;s.t=0;
sfxPlay('warn');emitWe({e:'warn',k:'hunt'});
}
function huntPrey(s){
let p=pById(s.target);
if(!p||!p.sw||p.eaten||p.dead){p=loudestSwimmer(NOTICE_R*1.5)||nearestSwimmer();if(p)s.target=p.id}
return p;
}
function launch(){
const s=kr,t=GT,tip=idleTip(s,s.fk,t);s.tx=tip.x;s.ty=tip.y;s.tvx=0;s.tvy=0;s.ext=1;s.st='feel';s.ph='out';s.t=0;s.slack=.2;
if(s.mode==='hunt'){const p=pById(s.target);if(!p){toRoam(6);return}
s.ax=p.x+(p.vx||0)*.25;s.ay=p.y+(p.vy||0)*.25;s.tipV=diffVal()==='storm'?520:440;sfxPlay('charge')}
else if(s.mode==='loot'){s.tipV=330;sfxPlay('charge')}
else if(s.mode==='bait'){s.tipV=220;sfxPlay('splash')}
else{s.tipV=140;sfxPlay('splash')}
const R=rootOf(s,s.fk),d=dist(R.x,R.y,s.ax,s.ay);
if(d>MAX_TENT_LEN){s.ax=R.x+(s.ax-R.x)/d*MAX_TENT_LEN;s.ay=R.y+(s.ay-R.y)/d*MAX_TENT_LEN}
if(s.mode!=='tile')clampTipTarget(s);
}
function moveTip(s,g,sp,dt){
const stiff=clamp(sp*sp/850,7,95),damp=2*Math.sqrt(stiff)*.84;
s.tvx=(s.tvx||0)+((g.x-s.tx)*stiff-(s.tvx||0)*damp)*dt;
s.tvy=(s.tvy||0)+((g.y-s.ty)*stiff-(s.tvy||0)*damp)*dt;
const vm=sp*1.3,v=Math.hypot(s.tvx,s.tvy);
if(v>vm){s.tvx*=vm/v;s.tvy*=vm/v}
s.tx+=s.tvx*dt;s.ty+=s.tvy*dt;
}
function touch(d){const s=kr;s.ph='touch';s.pt2=d;s.slack=.6;burst(s.tx,s.ty,'#dff2fb',5,64,.32);sfxPlay('splash')}
function nextTile(){
if(!D||typeof D.tiles!=='function'||!D.TS||!kr||!kr.tile)return null;
const S=D.tiles(),T=D.TS,[a,b]=kr.tile.split(',').map(Number),R=rootOf(kr,kr.fk),c=[];
for(const d of[[1,0],[-1,0],[0,1],[0,-1]]){const k=(a+d[0])+','+(b+d[1]);
if(S.has(k)&&dist(R.x,R.y,(a+d[0])*T,(b+d[1])*T)<MAX_TENT_LEN-12)c.push([a+d[0],b+d[1],k])}
return c.length?c[(Math.random()*c.length)|0]:null;
}
function grabCheck(){const s=kr;let best=null,bd=1e9;
for(const p of playersList()){
if(!p||p.eaten||p.dead||(p.immune||0)>0)continue;
const d=dist(p.x,p.y,s.tx,s.ty);if(d<GRAB_R+(p.sw?10:0)&&d<bd){bd=d;best=p}}
return best}
function finishFeel(){
const s=kr,C=cfg(),df=diffVal();s.ext=0;s.ph=null;
if(s.mode==='loot'){
s.mode='tile';s.lootId=null;s.baitX=null;s.baitY=null;s.baitT=0;s.baitChecked=false;
toRoam(df==='storm'?3:5.5+Math.random()*2.5);
return;
}
if(s.mode==='bait'){
s.mode='tile';s.baitX=null;s.baitY=null;s.baitT=0;s.baitChecked=false;
toRoam(df==='storm'?2.5:4.5+Math.random()*2.5);
return;
}
if(s.mode==='hunt'){
s.tries++;
const p=loudestSwimmer(360)||pById(s.target);
if(p&&p.sw&&!p.dead&&s.tries<C.tries&&(s.agro||dist(p.x,p.y,s.x,s.y)<(df==='storm'?540:380))){
s.target=p.id;
if(dist(s.x,s.y,p.x,p.y)>DASH_TRIGGER_R){startDash(s,p);return}
s.st='windup';s.t=0;s.fk=Math.random()<.5?0:1;s.eye=1;return;
}
toRoam(df==='storm'?3:7+Math.random()*4);
s.noAgro=df==='storm'?C.reaggro:6;
return;
}
if(!s.slamDone){s.slamDone=true;startAngrySlam();return}
finishRaftAttack();
}
function release(scared){
const s=kr;if(!s||s.victim==null)return;
const v=pById(s.victim),my=meId();
if(v&&!v.eaten&&!v.dead){const dx=v.x-s.x,dy=v.y-s.y,d=Math.hypot(dx,dy)||1,k=scared?260:130,kx=dx/d*k,ky=dy/d*k;
if(my!=null&&v.id===my&&typeof D.knock==='function')D.knock(v.id,kx,ky);
else pushes.push([++pushSeq,v.id,Math.round(kx),Math.round(ky)]);
if(pushes.length>12)pushes.shift();
burst(v.x,v.y,'#dff2fb',14,140,.6)}
s.victim=null;s.gp=null;s.dragging=false;
}
function scare(){
release(true);const s=kr;if(!s)return;
const C=cfg();
s.st='retreat';s.rd=9+Math.random()*5;s.t=0;s.ph=null;s.heat=0;s.bored=0;s.postEat=false;
s.baitX=null;s.baitY=null;s.baitT=0;s.baitChecked=false;s.lootId=null;
s.bye=rng(BY_SCARED)*C.byeMul;
s.raftCd=40+Math.random()*20;s.noAgro=Math.min(8,C.reaggro*2);
inkAt(s.x,s.y,14,48);
sfxPlay('warn');toastMsg('🦑 Тварь отступает и растворяется в глубине!');
emitWe({e:'scare'});
}
function damageKr(amount,hx,hy){
const s=kr;if(!s)return;
s.hp-=amount;s.hurt=1;s.tw=1;
if(s.arms)for(let i=0;i<8;i++){const a=s.arms[i];if(a.st==='probe'||a.st==='touch')armSend(s,i,'back',a.gx,a.gy,.9)}
burst(hx,hy,'#8a3a52',12,140,.6);inkAt(hx,hy,5,30);
if(D&&typeof D.fx==='function')D.fx({x:hx,y:hy,t:0,txt:'−'+amount});
if(s.hp<=0)scare();
}
function startGrab(p){
const s=kr;s.st='grab';s.victim=p.id;s.t=0;s.biteT=BITE_CD;s.dragging=!p.sw;s.ext=1;s.slack=0;s.ph=null;s.tw=1;
s.baitX=null;s.baitY=null;s.baitT=0;s.baitChecked=false;s.lootId=null;
s.reveal=0;s.heat=0;s.bored=0;s.gp=[p.id,p.x,p.y];
inkAt(p.x,p.y,10,44);shakeReq=11;sfxPlay('warn');
const my=meId();
if(my!=null&&p.id===my)toastMsg('🦑 КАЛЬМАР! Он схватил тебя — бей копьём или брось лут рядом!');
else toastMsg('🦑 Кальмар вырвался из глубины и схватил '+((p.name||'друга'))+'!');
emitWe({e:'grab',v:p.id});
}
/* --- поедание игрока (без изменений) --- */
function startEating(v){
const s=kr;
const list=(D&&typeof D.takeEatable==='function'?D.takeEatable(v.id):[])||[];
s.st='eat';s.eatKind=null;s.cargo=null;s.cargoLeft=0;
s.eatT=0;s.eatDur=EAT_MIN+Math.random()*(EAT_MAX-EAT_MIN);
s.eatList=list;s.eatIdx=0;s.chew=1;s.swallow=1;
s.eatNext=CHEW_TIME+.35;
s.sated=0;s.satedT=0;
s.ext=0;s.slack=.42;s.ph=null;s.dragging=false;s.gp=null;
s.heat=0;s.reveal=1;s.bored=0;
const id=v.id;
s.eatId=id;s.victim=null;
if(D&&typeof D.setEaten==='function')D.setEaten(id,true,s.eatDur+SATED_MAX);
shakeReq=13;sfxPlay('gulp');
inkAt(v.x,v.y,12,50);
const my=meId();
if(my!=null&&id===my)toastMsg('🦑 Кальмар проглотил тебя…');
else toastMsg('🦑 Кальмар проглотил '+((v.name||'друга'))+'!');
emitWe({e:'eat',v:id,dur:s.eatDur+SATED_MAX});
}
function spitOne(){
const s=kr,M=mouthOf(s);
const it=s.eatList[s.eatIdx++];
if(!it)return;
const broken=Math.random()<SPIT_BREAK;
const a=s.a+(Math.random()-.5)*2.4;
const sp=150+Math.random()*130;
const vx=Math.cos(a)*sp,vy=Math.sin(a)*sp;
if(!broken)bridgeSpit(it,M.x,M.y,vx,vy);
if(broken){burst(M.x,M.y,'#c9b79a',10,120,.5);sfxPlay('crunch')}
else{burst(M.x,M.y,'#dff2fb',7,90,.4);sfxPlay('spit')}
s.chew=1;s.tw=Math.max(s.tw,.6);s.swallow=Math.max(0,s.swallow-.18);
emitWe({e:'spit',x:Math.round(M.x),y:Math.round(M.y),k:it.k,b:broken?1:0,
vx:Math.round(vx),vy:Math.round(vy),w:it.w||null});
}
function finishEating(){
const s=kr;
while(s.eatIdx<s.eatList.length)spitOne();
const id=s.eatId;
if(id!=null){
if(D&&typeof D.setEaten==='function')D.setEaten(id,false,0);
if(D&&typeof D.respawnEaten==='function')D.respawnEaten(id);
emitWe({e:'done',v:id});
}
s.eatId=null;s.eatList=[];s.eatIdx=0;s.swallow=0;s.sated=0;s.satedT=0;
s.st='retreat';s.rd=8+Math.random()*5;s.t=0;s.ph=null;s.heat=0;s.bored=0;s.postEat=true;
s.bye=rng(BY_FED);
s.raftCd=30+Math.random()*16;s.noAgro=12;
inkAt(s.x,s.y,12,44);
toastMsg('🦑 Тварь уходит на глубину. Лови свои вещи!');
}
function holds(id){
if(!kr||id==null)return false;
if(kr.st!=='grab'&&kr.st!=='maw'&&kr.st!=='eat')return false;
if(kr.victim!==id&&kr.eatId!==id)return false;
const v=pById(id);
return !(v&&v.dead);
}
function dropDead(){
if(!kr||kr.victim==null)return;
const v=pById(kr.victim);if(!v||v.eaten)return;
if(v.hp<=0&&!v.dead){kr.eatId=v.id;startEating(v);return}
if(v.dead){release(false);retract()}
}
function playerDied(id){
if(!kr||id==null)return false;
const v=pById(id);if(!v||v.eaten||v.dead)return false;
if(kr.st==='eat'&&kr.eatId===id)return true;
if(kr.victim!==id&&kr.eatId!==id)return false;
kr.eatId=id;startEating(v);return true;
}
function cosmeticTick(s,dt){
s.blinkLeft=(s.blinkLeft==null?3:s.blinkLeft)-dt;
if(s.blinkLeft<=-0.15)s.blinkLeft=2.6+Math.random()*5.2;
s.blinking=s.blinkLeft<=0;
s.twT=(s.twT==null?2:s.twT)-dt*(1+(1-s.hp/TENT_HP)*1.6);
if(s.twT<=0){s.tw=1;s.twT=1.3+Math.random()*3.2}
s.tw=Math.max(0,(s.tw||0)-dt*4.2);
s.hurt=Math.max(0,(s.hurt||0)-dt*1.5);
s.alert=Math.max(0,(s.alert||0)-dt*1.4);
if(s.st==='eat'&&!s.sated){
s.chew=Math.max(s.chew||0,.35+.35*Math.abs(Math.sin((s.eatT||0)*5.2)));
}else s.chew=Math.max(0,(s.chew||0)-dt*3.4);
if(s.eatKind==='loot')s.swallow=0;
else s.swallow=Math.max(0,(s.swallow||0)-dt*(s.st==='eat'&&!s.sated?.12:.5));
s.breath=(s.breath||0)+dt*(.85+.55*aggr());
}
function depthTick(s,dt){
s.zW=(s.zW==null?5:s.zW)-dt;
if(s.zW<=0){s.zW=5+Math.random()*8;s.zT=.22+Math.random()*.72}
let target,rate=.7;
switch(s.st){
case 'roam':target=s.zT==null?.6:s.zT;break;
case 'approach':target=.34;break;
case 'dash':target=.28;rate=2.4;break;
case 'windup':target=.26;break;
case 'feel':target=s.ph==='haul'?.05:.2;rate=s.ph==='haul'?3:0.7;break;
case 'grab':case 'maw':target=0;rate=3.2;break;
case 'eat':target=s.sated?1:0;rate=s.sated?.55:3.2;break;
default:target=1;
}
s.z=(s.z==null?.7:s.z)+(target-(s.z||0))*Math.min(1,dt*rate);
}
function visTick(s,dt,full){
const dR=Math.hypot(s.x,s.y);let sub=1,vt=.9;
switch(s.st){
case 'roam':vt=clamp(1.3-(dR-260)/430,.6,1);break;
case 'approach':sub=.8;vt=1;break;
case 'dash':sub=.55;vt=1;break;
case 'windup':case 'feel':sub=s.ph==='haul'?.25:.6;vt=1;break;
case 'grab':case 'maw':sub=0;vt=1;break;
case 'eat':if(s.sated){sub=.85;vt=.5}else{sub=0;vt=1}break;
default:vt=clamp((1060-dR)/300,0,.6);
}
s.vis+=(vt-s.vis)*Math.min(1,dt*1.6);s.sub+=(sub-s.sub)*Math.min(1,dt*1.4);
const cT=(s.st==='eat'&&s.sated)?.25:(({grab:.7,maw:.75,eat:.8,dash:.48,feel:.3,windup:.25})[s.st]||.08);
s.conv+=(Math.max(cT,.55*s.jet)-s.conv)*Math.min(1,dt*4);
s.angTip=(s.jet>.2||s.ext<.02)?s.a:Math.atan2(s.ty-s.y,s.tx-s.x);
const rt=(s.st==='grab'||s.st==='maw'||(s.st==='eat'&&!s.sated)||(s.st==='feel'&&s.ph==='haul'))?1:0;
s.reveal=(s.reveal||0)+(rt-(s.reveal||0))*Math.min(1,dt*(rt>(s.reveal||0)?4.6:1.5));
if(s.reveal<.002)s.reveal=0;
const fzT=s.st==='feel'?(s.ph==='out'?.55:s.ph==='touch'||s.ph==='crawl'?.1:s.ph==='sweep'?.32:s.ph==='haul'?.35:.4)
:(s.st==='grab'||s.st==='maw'?.18:0);
s.fz=(s.fz||0)+(fzT-(s.fz||0))*Math.min(1,dt*3.4);
const onDeck=s.ext>.12&&s.st==='feel'&&(s.ph==='touch'||s.ph==='crawl'||isSolid(s.tx,s.ty));
const ft=onDeck?1:0;
s.frv=(s.frv||0)+(ft-(s.frv||0))*Math.min(1,dt*(ft?(s.ph==='out'?3.2:5.5):2.6));
if(s.frv<.002)s.frv=0;
s.lurkT=0;
const eyes=s.st==='dash'||s.st==='windup'||(s.st==='feel'&&(s.mode==='hunt'||s.mode==='loot'))?1:0;
s.eye=(s.eye||0)+(eyes-(s.eye||0))*Math.min(1,dt*(eyes?7.5:5));
if(full!==false){depthTick(s,dt);cosmeticTick(s,dt)}
}
function pushBufK(k,tms){
const q={t:tms/1000,
x:k[0],y:k[1],a:k[2],tx:k[6],ty:k[7],
ext:(k[5]|0)/100,slack:(k[13]|0)/100,
conv:(k[22]!=null?k[22]:10)/100,
angTip:(k[23]!=null?k[23]:k[2]),
jet:(k[12]|0)/100,z:(k[19]|0)/100,reveal:(k[18]|0)/100,frv:(k[20]|0)/100,
tw:(k[17]|0)/100,hurt:(k[25]!=null?k[25]:0)/100,
breath:(k[24]!=null?k[24]:0),biteT:(k[9]|0)/10,
st:k[3],ph:k[11]||null,mode:k[15]||'tile',fk:k[10]|0,
bl:!!k[16],dr:!!k[14],vic:k[8]||'',hp:k[4],
chew:(k[26]!=null?k[26]:0)/100,swallow:(k[27]!=null?k[27]:0)/100,
eatId:k[28]||'',sat:!!k[29],
eatT:(k[30]!=null?k[30]:0)/10,eatDur:(k[31]!=null?k[31]:60)/10,satT:(k[32]!=null?k[32]:0)/10,
cargoK:k[33]||'',cargoN:k[34]|0,eatKind:k[35]?'loot':null};
if(buf.length){const p=buf[buf.length-1],ddt=Math.max(1e-3,q.t-p.t);
lastVX=(q.x-p.x)/ddt;lastVY=(q.y-p.y)/ddt;lastVA=angDiff(p.a,q.a)/ddt;
const mv=Math.hypot(lastVX,lastVY);if(mv>420){lastVX*=420/mv;lastVY*=420/mv}
lastVA=clamp(lastVA,-6,6);
}
buf.push(q);if(buf.length>40)buf.shift();
}
function mixSnap(a,b,f){
const o={};
o.x=lerp(a.x,b.x,f);o.y=lerp(a.y,b.y,f);o.a=lerpAng(a.a,b.a,f);
o.tx=lerp(a.tx,b.tx,f);o.ty=lerp(a.ty,b.ty,f);
o.ext=lerp(a.ext,b.ext,f);o.slack=lerp(a.slack,b.slack,f);o.conv=lerp(a.conv,b.conv,f);
o.angTip=lerpAng(a.angTip,b.angTip,f);o.jet=lerp(a.jet,b.jet,f);o.z=lerp(a.z,b.z,f);
o.reveal=lerp(a.reveal,b.reveal,f);o.frv=lerp(a.frv,b.frv,f);o.tw=lerp(a.tw,b.tw,f);
o.hurt=lerp(a.hurt,b.hurt,f);o.breath=lerp(a.breath,b.breath,f);o.biteT=lerp(a.biteT,b.biteT,f);
o.chew=lerp(a.chew||0,b.chew||0,f);o.swallow=lerp(a.swallow||0,b.swallow||0,f);
o.eatT=lerp(a.eatT||0,b.eatT||0,f);o.eatDur=lerp(a.eatDur||6,b.eatDur||6,f);
o.satT=lerp(a.satT||0,b.satT||0,f);
const d=f<.5?a:b;
o.st=d.st;o.ph=d.ph;o.mode=d.mode;o.fk=d.fk;o.bl=d.bl;o.dr=d.dr;o.vic=d.vic;o.hp=d.hp;
o.eatId=d.eatId||'';o.sat=d.sat;
o.cargoK=d.cargoK;o.cargoN=d.cargoN;o.eatKind=d.eatKind;
return o;
}
function extrap(s,dtE){
const o=mixSnap(s,s,0);
o.x=s.x+lastVX*dtE;o.y=s.y+lastVY*dtE;o.a=s.a+lastVA*dtE;
return o;
}
function sampleState(rt){
const n=buf.length;if(!n)return null;
const last=buf[n-1];
if(n===1)return last;
if(rt>=last.t){const dtE=clamp(rt-last.t,0,.5);return dtE>0?extrap(last,dtE):last}
if(rt<=buf[0].t)return buf[0];
let i=n-2;while(i>0&&buf[i].t>rt)i--;
const a=buf[i],b=buf[i+1];
return mixSnap(a,b,clamp((rt-a.t)/((b.t-a.t)||1),0,1));
}
function krakenTick(dt){
const A=aggr(),sws=swimmers(),t=GT,df=diffVal(),C=cfg();
ambientHeat=Math.max(0,ambientHeat-dt*.16);
noiseFlash=Math.max(0,noiseFlash-dt*2.2);
if(!kr){
earshot=0;
const got=D&&typeof D.got==='function'?(D.got()||0):0;
if(got>=threshold()){
cdHidden-=dt;
if(cdHidden<=0)spawnKraken();
}
return;
}
const s=kr;s.t+=dt;s.jet=Math.max(0,s.jet-dt*1.7);
if(s.st==='roam'||s.st==='dash'||s.st==='approach'||s.st==='windup')retractTick(s,dt);
s.noAgro=Math.max(0,(s.noAgro||0)-dt);
s.raftCd=Math.max(0,(s.raftCd||0)-dt);
s.splashCd=Math.max(0,(s.splashCd||0)-dt);
if((s.baitT||0)>0){
s.baitT=Math.max(0,s.baitT-dt);
if(s.baitT===0){s.baitX=null;s.baitY=null;s.baitChecked=false}
}
s.heat=Math.max(0,(s.heat||0)-dt*C.decay);
if(s.heat<HEAR_OFF)s.cool=(s.cool||0)+dt*C.coolMul;else s.cool=0;
earshot=df==='calm'?0:(Math.hypot(s.x,s.y)<HEAR_R*C.hearR?1:0);
if(s.mode==='loot'&&s.lootId!=null&&s.st!=='eat'){
const b=lootBaits.find(x=>x.id===s.lootId&&!x.claimed);
if(b&&(onLand(b.x,b.y,-4)||isSolid(b.x,b.y)))abortLoot(s,'🦑 Добыча на берегу — кальмар не может её достать');
}
if(s.baitX!=null&&onLand(s.baitX,s.baitY,-4)){s.baitX=null;s.baitY=null;s.baitT=0;s.baitChecked=false}
aggro();
armsTick(s,dt,true);
switch(s.st){
case 'roam':{
if(s.wx==null||dist(s.x,s.y,s.wx,s.wy)<70||s.t>12){newWay(s);s.t=0}
jetTo(s,s.wx,s.wy,95,dt);s.cd-=dt;
if(df==='calm')break;
if(!((s.noAgro||0)>C.reaggro)){
const bait=bestLootBait(HEAR_R*C.hearR);
if(bait){registerLootBait(bait.x,bait.y,bait);break}
}
let seen=null,sd=1e9,nearSw=false;
for(const p of sws){const d=dist(s.x,s.y,p.x,p.y);if(d<NEAR_SW)nearSw=true;if(d<sd){sd=d;seen=p}}
const loud=loudestSwimmer(NOTICE_R*(df==='storm'?1.25:1));
if(loud){seen=loud;sd=dist(s.x,s.y,loud.x,loud.y)}
if(seen&&sd<NOTICE_R*(df==='storm'?1.25:1)&&!((s.noAgro||0)>C.reaggro)){
s.notice+=dt;
if(s.notice>C.notice){s.agro=true;startHunt(seen);break}
}else s.notice=Math.max(0,s.notice-dt*.5);
if(s.heat>=C.hearOn&&s.raftCd<=0){startRaftAttack();break}
if((s.baitT||0)>0&&s.baitX!=null&&!s.baitChecked&&!((s.noAgro||0)>C.reaggro)){
s.wx=s.baitX;s.wy=s.baitY;
const bd=dist(s.x,s.y,s.baitX,s.baitY);
if(bd<MAX_TENT_LEN+110){
s.baitChecked=true;s.baitT=0;
s.mode=s.lootId!=null?'loot':'bait';s.ax=s.baitX;s.ay=s.baitY;
s.fk=Math.random()<.5?0:1;s.eye=1;s.tw=.45;
launch();
break;
}
}
const quiet=!nearSw&&(s.heat||0)<HEAR_OFF&&(s.notice||0)<=0;
s.bored=quiet?(s.bored||0)+dt:Math.max(0,(s.bored||0)-dt*2);
if(s.bored>=(s.boredMax||BORED_MAX)){
depart(BY_BORED,'🦑 Кальмару стало скучно — уходит на глубину');break}
if(s.cd<=0){
if(sws.length&&!((s.noAgro||0)>C.reaggro)&&Math.random()<(df==='storm'?.85:.6)){
startHunt(loud||sws[(Math.random()*sws.length)|0]);
}else s.cd=df==='storm'?1.5+Math.random()*2:3+Math.random()*3;
}
break}
case 'dash':{
if(s.mode==='loot'){
const b=lootBaits.find(x=>x.id===s.lootId&&!x.claimed);
if(!b){toRoam(6);break}
s.ax=b.x;s.ay=b.y;
const d=dist(s.x,s.y,b.x,b.y);
dashTo(s,b.x,b.y,C.dashSpd||310,dt);
if(d<=DASH_STOP_R||s.t>=DASH_MAX_T){
s.st='windup';s.t=0;s.fk=Math.random()<.5?0:1;s.eye=1;
}
break;
}
const p=huntPrey(s);if(!p){toRoam(6);break}
const d=dist(s.x,s.y,p.x,p.y);
dashTo(s,p.x+(p.vx||0)*.2,p.y+(p.vy||0)*.2,C.dashSpd||310,dt);
if(d<=DASH_STOP_R||s.t>=DASH_MAX_T){
s.st='windup';s.t=0;s.fk=Math.random()<.5?0:1;s.eye=1;
}
break}
case 'approach':{
if(s.mode==='tile'&&s.cool>HEAR_GRACE*(df==='storm'?2.2:1)){loseInterest();break}
let gx,gy,fc;
if(s.mode==='loot'){
const b=lootBaits.find(x=>x.id===s.lootId&&!x.claimed);
if(!b){toRoam(6);break}
s.ax=b.x;s.ay=b.y;
const d=dist(b.x,b.y,s.x,s.y)||1;
const stand=Math.min(HUNT_STAND,MAX_TENT_LEN-46);
gx=b.x+(s.x-b.x)/d*stand;gy=b.y+(s.y-b.y)/d*stand;fc=b;
}else if(s.mode==='hunt'){let p=pById(s.target);
if(!p||!p.sw||p.eaten||p.dead){p=loudestSwimmer(HEAR_R)||nearestSwimmer();if(!p){toRoam(6);break}s.target=p.id}
const d=dist(p.x,p.y,s.x,s.y)||1;gx=p.x+(s.x-p.x)/d*HUNT_STAND;gy=p.y+(s.y-p.y)/d*HUNT_STAND;fc=p}
else{gx=s.sx;gy=s.sy;fc={x:s.ax,y:s.ay}}
finTo(s,gx,gy,s.mode==='hunt'?(df==='storm'?130:100):95,dt,fc);
if(s.t>24){toRoam(8);break}
if(dist(s.x,s.y,gx,gy)<34&&Math.abs(angDiff(s.a,Math.atan2(fc.y-s.y,fc.x-s.x)))<.45){
s.st='windup';s.t=0;s.fk=Math.random()<.5?0:1}
break}
case 'windup':{
if(s.mode==='tile'&&s.cool>HEAR_GRACE*(df==='storm'?2.2:1)){loseInterest();break}
let f;
if(s.mode==='loot'){
const b=lootBaits.find(x=>x.id===s.lootId&&!x.claimed);
if(!b){toRoam(6);break}
s.ax=b.x;s.ay=b.y;f=b;
const Rr=rootOf(s,s.fk),dd=dist(Rr.x,Rr.y,b.x,b.y);
if(dd>MAX_TENT_LEN-6){
s.st=dd>DASH_TRIGGER_R?'dash':'approach';
s.t=0;s.ext=0;s.ph=null;break;
}
}else{
f=s.mode==='hunt'?pById(s.target):{x:s.ax,y:s.ay};
if(!f||(s.mode==='hunt'&&(!f.sw||f.eaten||f.dead))){toRoam(6);break}
if(s.mode==='hunt'&&dist(s.x,s.y,f.x,f.y)>DASH_TRIGGER_R){startDash(s,f);break}
}
s.a=turnTo(s.a,Math.atan2(f.y-s.y,f.x-s.x),2.4*dt);integrate(s,dt,3);
if(s.t>=(s.mode==='hunt'?(df==='storm'?.38:.55):(s.mode==='loot'?.4:.95)))launch();
break}
case 'feel':{
const k=s.fk,R=rootOf(s,k);let done=false;
if(s.mode==='tile'&&s.cool>HEAR_GRACE*(df==='storm'?2.2:1)&&s.ph!=='back'&&s.ph!=='angry'){
s.ph='back';s.raftCd=C.raftCd;toastMsg('🦑 Кальмар потерял интерес и уплывает')}
if(s.mode==='hunt'&&s.ph==='out'){
const p=pById(s.target);
if(p&&p.sw&&!p.dead&&dist(s.x,s.y,p.x,p.y)>DASH_TRIGGER_R+40){s.ext=0;s.ph=null;startDash(s,p);break}
}
if(s.ph==='out'){
if(s.mode==='loot'){
const b=lootBaits.find(x=>x.id===s.lootId&&!x.claimed);
if(!b){s.mode='tile';s.lootId=null;s.ph='back'}
else{
/* ЖИВЫЕ координаты лута + предел досягаемости щупальца */
const dx=b.x-R.x,dy=b.y-R.y,dd=Math.hypot(dx,dy)||1,lim=MAX_TENT_LEN;
s.ax=dd>lim?R.x+dx/dd*lim:b.x;
s.ay=dd>lim?R.y+dy/dd*lim:b.y;
moveTip(s,{x:s.ax,y:s.ay},s.tipV,dt);
s.slack=lerp(s.slack,.12,dt*4);
if(dist(s.tx,s.ty,b.x,b.y)<=LOOT_GRAB_R){takeLootBait(b)}
else if(dist(s.tx,s.ty,s.ax,s.ay)<9){
s.tries++;
if(s.tries>=3||dd>lim+40){s.lootId=null;s.mode='tile';s.ph='back'}
else{s.st='approach';s.t=0;s.ext=0;s.ph=null}
}
}
}else{
moveTip(s,{x:s.ax,y:s.ay},s.tipV,dt);
s.slack=lerp(s.slack,s.mode==='hunt'?.05:.3,dt*4);
if(dist(s.tx,s.ty,s.ax,s.ay)<18){
if(s.mode==='hunt'){s.ph='sweep';s.t=0}
else if(s.mode==='bait'){touch(.45)}
else touch(2+Math.random()*1.4);
}
}
}
else if(s.ph==='angry'){
s.ext=Math.max(.3,s.ext-dt*1.6);
const i2=idleTip(s,k,t);moveTip(s,i2,200,dt);s.slack=lerp(s.slack,.3,dt*3);
integrate(s,dt,2);
if(s.slamHit){s.slamHit=false;s.ext=0;s.ph=null;finishRaftAttack()}
break;
}
else if(s.ph==='haul'){
const M=mouthOf(s);
moveTip(s,M,LOOT_HAUL_SPD,dt);
s.slack=lerp(s.slack,.06,dt*3);
if(!s.cargo){s.ph='back'}
else if(dist(s.tx,s.ty,M.x,M.y)<22)startLootEating();
}
else if(s.ph==='touch'){s.pt2-=dt;const px=s.ax+Math.cos(t*3.1)*9,py=s.ay+Math.sin(t*2.3)*6,kk=Math.min(1,dt*6.5);s.tx+=(px-s.tx)*kk;s.ty+=(py-s.ty)*kk;s.slack=.6;
if(s.pt2<=0){
if(s.mode==='bait'){s.ph='back'}
else{const nt=s.crawls>0?nextTile():null;
if(nt){s.crawls--;s.tile=nt[2];s.ax=nt[0]*D.TS;s.ay=nt[1]*D.TS;s.ph='crawl'}else s.ph='back'}}}
else if(s.ph==='crawl'){moveTip(s,{x:s.ax,y:s.ay},62,dt);if(dist(s.tx,s.ty,s.ax,s.ay)<4)touch(1+Math.random()*1.2)}
else if(s.ph==='sweep'){const f=Math.sin(s.t*9)*34,ux=s.ax-R.x,uy=s.ay-R.y,l=Math.hypot(ux,uy)||1;
s.tx=s.ax-uy/l*f;s.ty=s.ay+ux/l*f;if(s.t>.4)s.ph='back'}
else{const i=idleTip(s,k,t);moveTip(s,i,s.mode==='hunt'?240:150,dt);s.slack=lerp(s.slack,.1,dt*3);
if(dist(s.tx,s.ty,i.x,i.y)<8)done=true}
integrate(s,dt,2);
if(!done&&s.ph!=='back'&&s.ph!=='haul'&&s.mode!=='loot'){const v=grabCheck();if(v){startGrab(v);break}}
if(done)finishFeel();
break}
case 'grab':{
const v=pById(s.victim);
if(!v||v.eaten||v.dead){release(false);retract();break}
if(v.hp<=0){s.eatId=v.id;startEating(v);break}
s.ext=1;s.slack=0;
if(!s.gp||s.gp[0]!==v.id)s.gp=[v.id,v.x,v.y];
let px=s.gp[1],py=s.gp[2];
const M=mouthOf(s),dx=M.x-px,dy=M.y-py,d=Math.hypot(dx,dy)||1,
pull=C.pull+(enraged()?8:0),o=Math.hypot(s.x,s.y)||1,k=Math.min(1,dt*2),
step=Math.min(d,pull*dt);
s.a=turnTo(s.a,Math.atan2(py-s.y,px-s.x),2.2*dt);
s.vx+=(s.x/o*14-s.vx)*k;s.vy+=(s.y/o*14-s.vy)*k;integrate(s,dt,.5);
const npx=px+dx/d*step,npy=py+dy/d*step;
if(!onLand(npx,npy,4)){px=npx;py=npy}
else if(!onLand(npx,py,4))px=npx;
else if(!onLand(px,npy,4))py=npy;
v.x=px;v.y=py;v.vx=0;v.vy=0;
s.gp=[v.id,px,py];
moveTip(s,v,420,dt);
const my=meId();
if(d<=MAW_R||s.t>10){s.st='maw';s.biteT=.25;s.t=0;
if(my!=null&&v.id===my)toastMsg('🦑 Ты у пасти! Копьё освободит!')}
break}
case 'maw':{
const v=pById(s.victim);
if(!v||v.eaten||v.dead){release(false);retract();break}
if(v.hp<=0){s.eatId=v.id;startEating(v);break}
s.ext=1;s.slack=0;
if(!s.gp||s.gp[0]!==v.id)s.gp=[v.id,v.x,v.y];
const M=mouthOf(s),k=Math.min(1,dt*3);
v.x=s.gp[1]+(M.x-s.gp[1])*k;v.y=s.gp[2]+(M.y-s.gp[2])*k;v.vx=0;v.vy=0;
s.gp=[v.id,v.x,v.y];
moveTip(s,v,420,dt);
integrate(s,dt,2);s.biteT-=dt;
if(s.biteT<=0){
s.biteT=BITE_CD+Math.random()*.25;
const raw=BITE_MIN+(Math.random()*(BITE_MAX-BITE_MIN+1)|0);
const dmg=Math.max(1,Math.round(raw*C.bite));
const seq=++hitSeq;
hits.push([seq,v.id,dmg,0,0]);if(hits.length>16)hits.shift();
const my=meId();
if(my!=null&&v.id===my&&typeof D.hurt==='function'){lastHit=seq;D.hurt(dmg,0,0)}
s.chew=1;s.tw=Math.max(s.tw,.5);
burst(v.x,v.y,'#c0392b',6,90,.45);sfxPlay('nibble');shakeReq=Math.max(shakeReq,4);
emitWe({e:'bite',v:v.id,d:dmg});
if(v.hp<=0){s.eatId=v.id;startEating(v);break}}
break}
case 'eat':{
s.eatT+=dt;
s.ext=Math.max(0,(s.ext||0)-dt*2.2);
const i0=idleTip(s,s.fk,t,6);
s.tx+=(i0.x-s.tx)*Math.min(1,dt*3);
s.ty+=(i0.y-s.ty)*Math.min(1,dt*3);
s.slack=lerp(s.slack,s.sated?.6:.5,dt*2);
if(s.eatKind==='loot'){
/* ЛУТ: жуём и выплёвываем, НИЧЕГО не глотаем */
s.swallow=0;
integrate(s,dt,2.4);
s.eatNext-=dt;
if(s.eatNext<=0&&s.eatIdx<s.eatList.length){
spitLootPortion();
s.eatNext=LOOT_SPIT_EVERY[0]+Math.random()*(LOOT_SPIT_EVERY[1]-LOOT_SPIT_EVERY[0]);
}
if(s.eatIdx>=s.eatList.length&&s.eatT>=s.eatDur)finishLootEating();
break;
}
if(!s.sated){
integrate(s,dt,2.4);
s.eatNext-=dt;
if(s.eatNext<=0&&s.eatIdx<s.eatList.length){
spitOne();
const left=Math.max(1,s.eatList.length-s.eatIdx);
const room=Math.max(.6,s.eatDur-s.eatT-.5);
s.eatNext=clamp(room/left,.42,1.15);
}
if(s.eatIdx>=s.eatList.length&&s.eatT>=Math.min(s.eatDur,CHEW_TIME+.6)){
s.sated=1;s.satedT=rng([SATED_MIN,SATED_MAX]);s.chew=.5;
toastMsg('🦑 Тварь насытилась и уходит на глубину…');
emitWe({e:'sated',v:s.eatId,dur:s.satedT});
}
}else{
const d=Math.hypot(s.x,s.y)||1,k=Math.min(1,dt*1.2);
s.vx+=(s.x/d*46-s.vx)*k;s.vy+=(s.y/d*46-s.vy)*k;
s.a=turnTo(s.a,Math.atan2(s.y,s.x)+Math.PI,1.1*dt);
integrate(s,dt,1.1);
if(Math.random()<dt*2.2)inkAt(s.x-Math.cos(s.a)*36,s.y-Math.sin(s.a)*36,1,12);
s.satedT-=dt;
if(s.satedT<=0)finishEating();
}
break}
case 'retreat':{
if(s.ext>0){const i=idleTip(s,s.fk,t);moveTip(s,i,260,dt);if(dist(s.tx,s.ty,i.x,i.y)<8)s.ext=0}
const d=Math.hypot(s.x,s.y)||1;jetTo(s,s.x/d*1150,s.y/d*1150,175,dt);
s.rd-=dt;
if(s.rd<=0||Math.hypot(s.x,s.y)>1040){
const bye=s.bye||clamp(10-A*3,5,12)+Math.random()*3;
farSpawn=bye>=60;
kr=null;buf.length=0;cdHidden=bye;
}
break}
}
if(kr)visTick(kr,dt,true);
}
function strike(from,wx,wy){
const lv=D&&D.upg&&typeof D.upg.levelsFor==='function'?D.upg.levelsFor(from):{};
if(!(lv.spear|0)){toastMsg('Нужно копьё в выбранном слоте пояса');sfxPlay('no');return false}
if(!kr||!attackable(kr.st))return false;
const p=pById(from);if(!p)return false;
const hp=tentacleNear(wx,wy),db=dist(wx,wy,kr.x,kr.y),nearBody=db<70;
if(!hp&&!nearBody)return false;
const hx=hp?hp.x:kr.x,hy=hp?hp.y:kr.y;
if(dist(p.x,p.y,hx,hy)>MELEE){toastMsg('Подойди ближе для удара копьём');sfxPlay('no');return true}
sfxPlay('harpoon');shakeReq=4;damageKr(SPEAR_DMG,hx,hy);
emitWe({e:'stab',x:Math.round(hx),y:Math.round(hy)});
return true;
}
function hit(px,py){
if(!ready||!kr||!attackable(kr.st)||!D||typeof D.s2w!=='function')return false;
const me=meObj(),w=D.s2w(px,py);
const tp=tentacleNear(w.x,w.y),db=dist(w.x,w.y,kr.x,kr.y);
if(!tp&&db>=70)return false;
if(netOn()&&!isHost()){
if(me&&me.id!=null&&D.net&&typeof D.net.send==='function'){
D.net.send('act',{a:'strike',from:me.id,x:Math.round(w.x),y:Math.round(w.y)});
}
return true;
}
if(!me||me.id==null)return false;
return strike(me.id,w.x,w.y);
}
function danger(){
if(!kr||diffVal()==='calm')return 0;
switch(kr.st){
case 'maw':return .8;case 'eat':return kr.eatKind==='loot'?.2:(kr.sated?.12:.35);case 'grab':return .7;
case 'feel':return kr.ph==='angry'?.62:(kr.ph==='haul'?.2:(kr.mode==='hunt'?.5:.35));
case 'dash':return .45;
case 'windup':return .3;
case 'approach':return kr.mode==='hunt'?.25:.18;
case 'retreat':return .08;default:return 0;
}
}
function tick(dt){
if(!ready)return;
const hNow=isHost();
if(wasHost!==null&&wasHost!==hNow){
buf.length=0;clockOff=null;
if(hNow&&kr){kr.vx=0;kr.vy=0;kr.t=0}
}
wasHost=hNow;
tickParts(dt);
if(shakeReq>0&&D&&typeof D.shake==='function'){D.shake(shakeReq);shakeReq=0}
if(!hNow){
noiseFlash=Math.max(0,noiseFlash-dt*2.2);
const nt=nowTime()+(clockOff||0);GT=nt-INTERP;
if(kr){
const tgt=sampleState(GT);
if(tgt){
const kp=Math.min(1,dt*22),ka=Math.min(1,dt*18),ks=Math.min(1,dt*14);
const active=kr.st==='feel'||kr.st==='grab'||kr.st==='maw'||kr.st==='eat';
const kExt=active?Math.min(1,dt*40):ks;
kr.x+=(tgt.x-kr.x)*kp;kr.y+=(tgt.y-kr.y)*kp;
kr.a+=angDiff(kr.a,tgt.a)*ka;
kr.tx+=(tgt.tx-kr.tx)*kp;kr.ty+=(tgt.ty-kr.ty)*kp;
kr.ext+=(tgt.ext-kr.ext)*kExt;kr.slack+=(tgt.slack-kr.slack)*kExt;
kr.conv+=(tgt.conv-kr.conv)*ks;kr.angTip+=angDiff(kr.angTip,tgt.angTip)*ka;
kr.jet+=(tgt.jet-kr.jet)*ks;kr.z+=(tgt.z-kr.z)*ks;kr.reveal+=(tgt.reveal-kr.reveal)*ks;
kr.frv+=(tgt.frv-kr.frv)*ks;kr.tw+=(tgt.tw-kr.tw)*ks;kr.hurt+=(tgt.hurt-kr.hurt)*ks;
kr.breath+=(tgt.breath-kr.breath)*ks;kr.biteT+=(tgt.biteT-kr.biteT)*ks;
kr.chew+=(tgt.chew-kr.chew)*ks;kr.swallow+=(tgt.swallow-kr.swallow)*ks;
kr.eatT+=(tgt.eatT-kr.eatT)*Math.min(1,dt*10);
kr.eatDur=tgt.eatDur;kr.satedT+=(tgt.satT-kr.satedT)*Math.min(1,dt*10);
const last=buf[buf.length-1];
kr.st=last.st;kr.ph=last.ph;kr.mode=last.mode;kr.fk=last.fk;
kr.blinking=last.bl;kr.dragging=last.dr;kr.victim=last.vic||null;kr.hp=last.hp;
kr.eatId=last.eatId||null;kr.sated=last.sat?1:0;
kr.eatKind=last.eatKind;
kr.cargo=last.cargoK?{k:last.cargoK,n:last.cargoN,w:null}:null;
kr.cargoLeft=last.cargoN|0;
kr.nx=kr.x;kr.ny=kr.y;
}else if(kr.nx!=null){
const k=Math.min(1,dt*8);
kr.x+=(kr.nx-kr.x)*k;kr.y+=(kr.ny-kr.y)*k;kr.a+=angDiff(kr.a,kr.na)*k;
kr.tx+=(kr.ntx-kr.tx)*k;kr.ty+=(kr.nty-kr.ty)*k;
}
armsTick(kr,dt,false);
visTick(kr,dt,false);
const m=meObj();
if(kr.gp&&m&&m.id!=null&&kr.gp[0]===m.id&&!m.dead){
m.x=kr.gp[1];m.y=kr.gp[2];m.vx=0;m.vy=0;
}
}
return;
}
GT=nowTime();
krakenTick(dt);
}
function silStyle(z){
return{sc:1.06-z*.32,am:1-z*.46,soft:1+z*1.15,
core:mix('#070d1a','#123246',z*.55),deep:mix('#0a1220','#173d55',z*.62)};
}
function areaOf(p){let a=0;for(let i=0,n=p.length;i<n;i++){const q=p[(i+1)%n];a+=p[i][0]*q[1]-q[0]*p[i][1]}return a*.5}
function emitPoly(g,p){
if(p.length<3)return;
const pts=areaOf(p)<0?p.slice().reverse():p;
g.moveTo(pts[0][0],pts[0][1]);
for(let i=1;i<pts.length;i++)g.lineTo(pts[i][0],pts[i][1]);
g.closePath();
}
function ribbonPts(poly,w0,w1){
const n=poly.length,pts=[];
const nrm=j=>{const q=poly[Math.min(n-1,j+1)],r=poly[Math.max(0,j-1)];
const dx=q.x-r.x,dy=q.y-r.y,d=Math.hypot(dx,dy)||1;return[-dy/d,dx/d]};
for(let j=0;j<n;j++){const f=j/(n-1),w=(w0+(w1-w0)*f)*.5,nn=nrm(j);pts.push([poly[j].x+nn[0]*w,poly[j].y+nn[1]*w])}
for(let j=n-1;j>=0;j--){const f=j/(n-1),w=(w0+(w1-w0)*f)*.5,nn=nrm(j);pts.push([poly[j].x-nn[0]*w,poly[j].y-nn[1]*w])}
return pts;
}
function silUnion(g,s,t,sc,alpha,col){
const X=D.sx(s.x),Y=D.sy(s.y),ca=Math.cos(s.a),sa=Math.sin(s.a),br=Math.sin(s.breath||0)*.5+.5;
const sxk=sc*(1+.05*s.jet),syk=sc*(1-.13*s.jet+br*.03);
const L=(lx,ly)=>[X+(lx*ca-ly*sa)*sxk,Y+(lx*sa+ly*ca)*syk];
const T=p=>p.map(q=>L(q[0],q[1]));
const W=p=>({x:X+(D.sx(p.x)-X)*sc,y:Y+(D.sy(p.y)-Y)*sc});
g.beginPath();
emitPoly(g,T(MANTLE));emitPoly(g,T(FINA));emitPoly(g,T(FINB));emitPoly(g,T(HEAD));
const conv=s.conv||.1;
for(let i=0;i<8;i++)emitPoly(g,ribbonPts(armPts(s,i,t).map(W),14*sc,1.6*sc));
for(let k=0;k<2;k++){
const poly=feelerPts(s,k,t).map(W),n=poly.length;
emitPoly(g,ribbonPts(poly,7*sc,1.2*sc));
const tip=poly[n-1],pv=poly[n-2],an=Math.atan2(tip.y-pv.y,tip.x-pv.x);
emitPoly(g,ellipsePts(tip.x+Math.cos(an)*5*sc,tip.y+Math.sin(an)*5*sc,11*sc,4.6*sc,an,12));
}
g.fillStyle=col;g.globalAlpha=alpha;g.fill();
}
function silBody(g,s,a,t){
if(a<=0.02)return;
const z=clamp(s.z||0,0,1),S=silStyle(z),X=D.sx(s.x),Y=D.sy(s.y),am=a*S.am;
g.save();
g.globalAlpha=Math.min(1,am*.95);
const R=(200+z*40)*S.sc;
const halo=g.createRadialGradient(X,Y,10,X,Y,R);
halo.addColorStop(0,'rgba(3,7,16,'+(.62-z*.22).toFixed(2)+')');
halo.addColorStop(.42,'rgba(4,9,20,.26)');halo.addColorStop(1,'rgba(3,7,16,0)');
g.fillStyle=halo;g.beginPath();g.arc(X,Y,R,0,TAU);g.fill();
silUnion(g,s,t,S.sc*(1+.105*S.soft),am*.11,S.deep);
silUnion(g,s,t,S.sc*(1+.045*S.soft),am*.20,S.deep);
silUnion(g,s,t,S.sc,am*.86,S.core);
g.globalAlpha=1;g.restore();
}
function eyePair(g,s,base,t,dmgR){
const hurt=s.hurt||0,ea=Math.max(base,.5);
const me=meObj(),look=me?clamp(angDiff(s.a,Math.atan2(me.y-s.y,me.x-s.x)),-.55,.55):0;
const happy=(s.st==='eat')?(s.eatKind==='loot'?.45:(s.sated?.85:.6)):0;
for(const sd of[-1,1]){
const ex=10,ey=sd*15,R=11.5;
g.save();g.translate(ex,ey);
const hg=g.createRadialGradient(0,0,1,0,0,R*2.5);
hg.addColorStop(0,'rgba(255,64,44,.52)');
hg.addColorStop(.45,'rgba(190,26,20,.20)');hg.addColorStop(1,'rgba(0,0,0,0)');
g.globalAlpha=ea;g.fillStyle=hg;g.beginPath();g.arc(0,0,R*2.5,0,TAU);g.fill();
g.fillStyle='#0a0510';g.beginPath();g.ellipse(0,0,R+2.6,R+1.9,0,0,TAU);g.fill();
const sg=g.createRadialGradient(-R*.3,-R*.35,1,0,0,R);
sg.addColorStop(0,'#f6d2c0');sg.addColorStop(.62,'#c98f74');sg.addColorStop(1,'#5c4a3a');
g.fillStyle=sg;g.beginPath();g.ellipse(0,0,R,R*.9,0,0,TAU);g.fill();
g.strokeStyle='rgba(150,26,26,'+(.34+.4*dmgR+.3*hurt).toFixed(2)+')';g.lineWidth=.8;
for(let v=0;v<5;v++){const a0=hs(v+sd*3,17)*TAU;
g.beginPath();g.moveTo(Math.cos(a0)*R*.94,Math.sin(a0)*R*.84);
g.quadraticCurveTo(Math.cos(a0+.4)*R*.5,Math.sin(a0+.4)*R*.45,Math.cos(a0+.1)*R*.2,Math.sin(a0+.1)*R*.18);g.stroke()}
g.save();g.rotate(look*.5);
const ig=g.createRadialGradient(0,0,1,0,0,R*.72);
ig.addColorStop(0,'#ff7a3c');ig.addColorStop(.7,'#b32a12');ig.addColorStop(1,'#3a1a08');
g.fillStyle=ig;g.beginPath();g.ellipse(0,0,R*.72,R*.66,0,0,TAU);g.fill();
const pw=1.5,ph=R*.52*(1-happy*.45);
g.fillStyle='#050208';g.beginPath();
g.moveTo(-ph,0);g.quadraticCurveTo(-ph*.4,-pw,0,-pw*.85);
g.quadraticCurveTo(ph*.4,-pw,ph,0);g.quadraticCurveTo(ph*.4,pw,0,pw*.85);
g.quadraticCurveTo(-ph*.4,pw,-ph,0);g.closePath();g.fill();g.restore();
g.fillStyle='rgba(255,255,255,.72)';g.beginPath();g.ellipse(-R*.34,-R*.4,2.5,1.7,-.5,0,TAU);g.fill();
g.fillStyle='rgba(255,255,255,.3)';g.beginPath();g.arc(R*.3,R*.34,1.2,0,TAU);g.fill();
if(s.blinking||happy>.6){
g.fillStyle='#2a1220';g.beginPath();g.ellipse(0,0,R+1,R*(happy>.6?.46:.96),0,0,TAU);g.fill();
g.strokeStyle='rgba(10,4,10,.9)';g.lineWidth=1.4;g.beginPath();g.moveTo(-R,0);g.lineTo(R,0);g.stroke()}
g.strokeStyle='rgba(8,3,10,.85)';g.lineWidth=2.6;
g.beginPath();g.moveTo(-R*.95,-R*.72*sd);g.quadraticCurveTo(0,-R*(1.12+happy*.35)*sd,R*.95,-R*.5*sd);g.stroke();
g.restore();
}
}
function mawDraw(g,s,t){
const chew=s.chew||0,eating=s.st==='eat'&&!s.sated;
const open=eating?(.42+chew*.5):(s.st==='eat'?.18+chew*.2:(s.st==='maw')?(.5+chew*.5):(s.st==='grab'?.5:.12));
g.save();g.translate(MOUTH,0);
if(open>.2){
const gg=g.createRadialGradient(0,0,1,0,0,26+open*12);
gg.addColorStop(0,'rgba(255,58,40,'+(.42*open).toFixed(2)+')');gg.addColorStop(1,'rgba(120,10,10,0)');
g.fillStyle=gg;g.beginPath();g.arc(0,0,26+open*12,0,TAU);g.fill()}
const rr=(6+open*9)*(1-chew*.2);
g.fillStyle='#1a0710';g.beginPath();g.ellipse(0,0,rr+3,rr+2,0,0,TAU);g.fill();
const ig=g.createRadialGradient(0,0,1,0,0,rr);
ig.addColorStop(0,'#7d1418');ig.addColorStop(.6,'#3d070c');ig.addColorStop(1,'#120306');
g.fillStyle=ig;g.beginPath();g.ellipse(0,0,rr,rr*.9,0,0,TAU);g.fill();
for(let i=0;i<10;i++){
const a=i/10*TAU+t*(open>.4?.9:.25),L2=3.4+open*6.5;
g.save();g.rotate(a);g.fillStyle='#e6d8c2';
g.beginPath();g.moveTo(rr*.92,-1.9);g.lineTo(rr*.92-L2,0);g.lineTo(rr*.92,1.9);g.closePath();g.fill();
g.strokeStyle='rgba(60,20,20,.5)';g.lineWidth=.5;g.stroke();g.restore()}
g.fillStyle='#0d0409';
g.beginPath();g.moveTo(-2,-rr*.55);g.quadraticCurveTo(rr*.85,-rr*.2,rr*.5,0);
g.quadraticCurveTo(rr*.85,rr*.2,-2,rr*.55);g.quadraticCurveTo(rr*.2,0,-2,-rr*.55);g.closePath();g.fill();
g.strokeStyle='rgba(226,206,180,'+(.3+open*.5).toFixed(2)+')';g.lineWidth=1;g.stroke();
if((s.swallow||0)>.05){
g.globalAlpha=Math.min(1,s.swallow);
const bulge=1+chew*.22;
g.fillStyle='#2b1a24';g.beginPath();g.ellipse(-rr*.2,0,rr*.55*bulge,rr*.42*bulge,0,0,TAU);g.fill();
g.strokeStyle='rgba(255,190,170,.25)';g.lineWidth=.8;g.stroke();
g.globalAlpha=1}
g.restore();
}
function detailBody(g,s,alpha,above,t){
if(alpha<=0.02)return;
const conv=s.conv||.1,dmgR=clamp(1-s.hp/TENT_HP,0,1);
const breath=Math.sin(s.breath||0)*.5+.5,jerk=(s.tw||0),chew=s.chew||0;
const X=D.sx(s.x),Y=D.sy(s.y);
g.save();g.globalAlpha=alpha;
g.save();g.translate(X,Y);g.rotate(s.a);
g.scale(1+.06*s.jet+jerk*.02+chew*.06,1-.15*s.jet+breath*.035-jerk*.02-chew*.05);
const mg=g.createLinearGradient(-190,0,30,0);
mg.addColorStop(0,'#0d0512');mg.addColorStop(.32,'#2a0f26');
mg.addColorStop(.62,'#5c1c30');mg.addColorStop(.88,'#6b2a44');mg.addColorStop(1,'#7d3450');
g.fillStyle=mg;
g.beginPath();g.moveTo(20,0);
g.bezierCurveTo(4,-32,-62,-38,-112,-19);g.bezierCurveTo(-142,-9,-168,-4,-192,0);
g.bezierCurveTo(-168,4,-142,9,-112,19);g.bezierCurveTo(-62,38,4,32,20,0);g.closePath();g.fill();
g.fillStyle='#3a1020';
for(const sd of[-1,1]){
g.beginPath();g.moveTo(-124,sd*11);g.quadraticCurveTo(-172,sd*40,-198,sd*13);
g.lineTo(-186,sd*9);g.lineTo(-192,sd*5);g.lineTo(-178,sd*6);
g.quadraticCurveTo(-152,sd*3,-124,sd*2);g.closePath();g.fill()}
g.strokeStyle='rgba(6,2,10,.55)';g.lineWidth=1.7;
for(let i=0;i<6;i++){g.beginPath();g.moveTo(-104+i*22,-22+i*1.6);
g.quadraticCurveTo(-76+i*22,0,-104+i*22,22-i*1.6);g.stroke()}
for(let i=0;i<11;i++){
const px=-150+hs(i,3)*160,py=(hs(i,7)-.5)*46,rr=3+hs(i,11)*7;
g.fillStyle='rgba(196,182,158,'+(.05+.07*hs(i,13)).toFixed(3)+')';
g.beginPath();g.ellipse(px,py,rr,rr*.6,hs(i,17)*3,0,TAU);g.fill()}
const ag=aggr();
for(let i=0;i<20;i++){
const px=-160+hs(i,37)*180,py=(hs(i,41)-.5)*48,w=Math.abs(Math.sin(t*2.9-px*.045+i*.6));
g.fillStyle='rgba(226,46,52,'+(.10+(.26*ag+.3*dmgR)*w).toFixed(3)+')';
g.beginPath();g.arc(px,py,1.5+hs(i,43)*2.4,0,TAU);g.fill()}
const wounds=Math.round(dmgR*5);
for(let i=0;i<wounds;i++){
const px=-130+hs(i,53)*140,py=(hs(i,59)-.5)*40,a0=hs(i,61)*TAU,L2=8+hs(i,67)*12;
g.strokeStyle='rgba(12,3,8,.85)';g.lineWidth=3.2;g.lineCap='round';
g.beginPath();g.moveTo(px,py);g.lineTo(px+Math.cos(a0)*L2,py+Math.sin(a0)*L2*.6);g.stroke();
g.strokeStyle='rgba(178,32,32,'+(.4+.35*(s.hurt||0)).toFixed(2)+')';g.lineWidth=1.4;
g.beginPath();g.moveTo(px,py);g.lineTo(px+Math.cos(a0)*L2,py+Math.sin(a0)*L2*.6);g.stroke()}
g.restore();
g.lineCap='round';
const pal=[ARMA,ARMB];
for(let i=0;i<8;i++){
const poly=armPoly(s,i,t,conv),cols=pal[i%2];
for(let j=1;j<poly.length;j++){
const f=j/(poly.length-1);
g.strokeStyle=cols[Math.min(9,j)];g.lineWidth=(13*(1-f*.86)+1.5)*(1+dmgR*.06);
g.beginPath();g.moveTo(D.sx(poly[j-1].x),D.sy(poly[j-1].y));g.lineTo(D.sx(poly[j].x),D.sy(poly[j].y));g.stroke()}
for(let j=2;j<poly.length-1;j+=3){
const f=j/(poly.length-1);
const dx=poly[j].x-poly[j-1].x,dy=poly[j].y-poly[j-1].y,dl=Math.hypot(dx,dy)||1;
const nx=-dy/dl,ny=dx/dl,w=(13*(1-f*.86))*.36;
for(const sd of[-1,1]){
const cx=D.sx(poly[j].x+nx*w*sd),cy=D.sy(poly[j].y+ny*w*sd),rr=Math.max(1.1,w*.44);
g.fillStyle='rgba(232,206,214,'+(.72*alpha).toFixed(3)+')';g.beginPath();g.arc(cx,cy,rr,0,TAU);g.fill();
g.fillStyle='rgba(28,8,16,.8)';g.beginPath();g.arc(cx,cy,rr*.44,0,TAU);g.fill()}}
}
g.save();g.translate(X,Y);g.rotate(s.a);
const hg2=g.createLinearGradient(-14,0,30,0);
hg2.addColorStop(0,'#4a1a30');hg2.addColorStop(1,'#8a3a52');
g.fillStyle=hg2;g.beginPath();g.ellipse(8,0,24,19,0,0,TAU);g.fill();
g.strokeStyle='rgba(8,3,10,.5)';g.lineWidth=1.4;g.stroke();
mawDraw(g,s,t);eyePair(g,s,alpha,t,dmgR);
g.restore();
if(above){
g.save();g.globalAlpha=alpha*(.2+.14*Math.sin(t*6));
g.strokeStyle='#ff4a34';g.lineWidth=2.4;g.translate(X,Y);g.rotate(s.a);
g.beginPath();g.moveTo(22,0);
g.bezierCurveTo(4,-34,-64,-40,-114,-21);g.bezierCurveTo(-144,-10,-170,-4,-194,0);
g.bezierCurveTo(-170,4,-144,10,-114,21);g.bezierCurveTo(-64,40,4,34,22,0);
g.closePath();g.stroke();g.restore()}
g.globalAlpha=1;g.restore();
}
function detailArm(g,s,i,t,a){
const arm=s.arms&&s.arms[i];
if(!arm||(arm.st==='idle'&&arm.z<.03))return;
const poly=armPts(s,i,t),tip=poly[poly.length-1];
const alpha=a*clamp(.25+arm.z*1.1,0,1);
g.save();g.lineCap='round';
/* тень и телеграф удара */
const shA=arm.st==='raise'?.42:.3;
g.globalAlpha=a*shA;g.fillStyle='#03101e';
g.beginPath();g.ellipse(D.sx(tip.x)+4,D.sy(tip.y)+7,15+arm.z*9,6+arm.z*3.5,0,0,TAU);g.fill();
if(arm.st==='raise'){
const f=clamp(arm.t/Math.max(.01,arm.dur),0,1);
g.globalAlpha=a*(.35+.45*f);g.strokeStyle='#ff5a3c';g.lineWidth=2.4;
g.beginPath();g.ellipse(D.sx(arm.gx),D.sy(arm.gy),58*(1-f*.55),58*(1-f*.55)*.62,0,0,TAU);g.stroke();
}
g.globalAlpha=alpha;
for(let j=1;j<poly.length;j++){
const f=j/(poly.length-1);
const p0=poly[j-1],p1=poly[j];
g.strokeStyle=ARMA[Math.min(9,Math.floor(f*10))];
g.lineWidth=(11*(1-f*.78)+1.4)*(1+(p1.z||0)*.12);
g.beginPath();
g.moveTo(D.sx(p0.x),D.sy(p0.y)-(p0.z||0)*52);
g.lineTo(D.sx(p1.x),D.sy(p1.y)-(p1.z||0)*52);
g.stroke();
if(j%2===0&&f>.25){
g.fillStyle='rgba(236,214,220,.55)';
g.beginPath();g.arc(D.sx(p1.x),D.sy(p1.y)-(p1.z||0)*52+2,Math.max(.8,2.4*(1-f)),0,TAU);g.fill();
}
}
g.restore();
}
function detailFeeler(g,s,k,t,a,above){
if(a<=0.02)return;
const poly=feelerPts(s,k,t),tip=poly[poly.length-1],pv=poly[poly.length-2];
const hunt=(s.mode==='hunt'||s.mode==='loot')&&k===s.fk&&s.ext>.02;
g.save();g.lineCap='round';g.globalAlpha=a;
if(above&&k===s.fk&&s.ext>.02&&isSolid(tip.x,tip.y)){
g.fillStyle='rgba(3,22,38,.34)';g.beginPath();g.ellipse(D.sx(tip.x)+3,D.sy(tip.y)+6,14,5.5,0,0,TAU);g.fill()}
if(hunt){
const gg=g.createRadialGradient(D.sx(tip.x),D.sy(tip.y),1,D.sx(tip.x),D.sy(tip.y),26);
gg.addColorStop(0,'rgba(255,60,44,.28)');gg.addColorStop(1,'rgba(255,60,44,0)');
g.fillStyle=gg;g.beginPath();g.arc(D.sx(tip.x),D.sy(tip.y),26,0,TAU);g.fill()}
for(let j=1;j<poly.length;j++){
const f=j/(poly.length-1);
const fz=(k===s.fk?(s.fz||0):0)*Math.sin(Math.PI*Math.min(1,f*1.12));
const fz0=(k===s.fk?(s.fz||0):0)*Math.sin(Math.PI*Math.min(1,(j-1)/(poly.length-1)*1.12));
g.strokeStyle=FEELA[Math.min(12,j)];g.lineWidth=(6.2*(1-f*.72)+1.1)*(1+fz*.14);
g.beginPath();g.moveTo(D.sx(poly[j-1].x),D.sy(poly[j-1].y)-fz0*46);g.lineTo(D.sx(poly[j].x),D.sy(poly[j].y)-fz*46);g.stroke();
if(j%3===0){
const dx=poly[j].x-poly[j-1].x,dy=poly[j].y-poly[j-1].y,dl=Math.hypot(dx,dy)||1;
const nx=-dy/dl,ny=dx/dl,w=(6.2*(1-f*.72))*.4;
g.fillStyle='rgba(236,214,220,.6)';
g.beginPath();g.arc(D.sx(poly[j].x+nx*w),D.sy(poly[j].y+ny*w),Math.max(.8,w*.42),0,TAU);g.fill()}}
g.translate(D.sx(tip.x),D.sy(tip.y)-(k===s.fk?(s.fz||0):0)*30);g.rotate(Math.atan2(tip.y-pv.y,tip.x-pv.x));
const cg=g.createLinearGradient(-6,0,20,0);
cg.addColorStop(0,'#6b2440');cg.addColorStop(1,'#a84a62');
g.fillStyle=cg;g.beginPath();g.ellipse(6,0,12,5.4,0,0,TAU);g.fill();
g.strokeStyle='rgba(10,3,10,.55)';g.lineWidth=1;g.stroke();
g.fillStyle='rgba(240,216,222,.85)';
for(let q=0;q<6;q++){g.beginPath();g.arc(1+q*2.2,(q%2?2.2:-2.2),1.3,0,TAU);g.fill()}
g.strokeStyle='#e8d8be';g.lineWidth=1.6;
for(const sd of[-1,1]){g.beginPath();g.moveTo(15,sd*2.4);g.quadraticCurveTo(21,sd*6,25,sd*1.2);g.stroke()}
g.restore();
}
function eyesDeep(g,s,t){
const e=s.eye||0;if(e<=.02)return;
const pulse=.82+.18*Math.sin(t*7);
g.save();g.translate(D.sx(s.x),D.sy(s.y));g.rotate(s.a);
for(const sd of[-1,1]){
const gl=g.createRadialGradient(10,sd*15,1,10,sd*15,26);
gl.addColorStop(0,'rgba(255,60,40,.65)');gl.addColorStop(1,'rgba(180,10,10,0)');
g.globalAlpha=e*pulse;g.fillStyle=gl;g.beginPath();g.arc(10,sd*15,26,0,TAU);g.fill();
g.fillStyle='#ff8a4a';g.beginPath();g.ellipse(10,sd*15,6.5,3.6*e,sd*.35,0,TAU);g.fill();
g.fillStyle='#14040a';g.beginPath();g.ellipse(10,sd*15,5,.9,sd*.35,0,TAU);g.fill();
}
g.restore();
}
/* ---------- ДОБЫЧА В ЩУПАЛЬЦЕ / У ПАСТИ ---------- */
function drawCargo(g,x,y,c,t,chew){
if(!c)return;
const X=D.sx(x),Y=D.sy(y),r=c.n>1?15:13;
g.save();g.translate(X,Y);
g.rotate(Math.sin(t*2.2)*.13);
const sc=1-.14*(chew||0);
g.scale(sc,sc);
g.fillStyle='rgba(3,18,30,.32)';
g.beginPath();g.ellipse(1.6,3.6,r*.9,r*.36,0,0,TAU);g.fill();
if(!bridgeIcon(g,c.k,r,c.w)){
const cg=g.createLinearGradient(-r,-r*.8,r,r*.8);
cg.addColorStop(0,'#d9a763');cg.addColorStop(.55,'#a9762f');cg.addColorStop(1,'#6d4718');
g.fillStyle=cg;g.strokeStyle='rgba(28,16,6,.8)';g.lineWidth=1.2;
g.beginPath();
if(g.roundRect)g.roundRect(-r*.9,-r*.7,r*1.8,r*1.4,r*.28);
else g.rect(-r*.9,-r*.7,r*1.8,r*1.4);
g.fill();g.stroke();
g.strokeStyle='rgba(255,228,184,.35)';g.lineWidth=1;
g.beginPath();g.moveTo(-r*.7,-r*.3);g.lineTo(r*.7,-r*.3);g.stroke();
}
if(c.n>1){
g.font='700 10px system-ui';g.textAlign='center';
g.fillStyle='rgba(0,20,40,.8)';g.fillText('×'+c.n,1,r+11);
g.fillStyle='#ffd28a';g.fillText('×'+c.n,0,r+10);
}
g.restore();
}
function drawSea(g){
if(!ready||!kr||!D||typeof D.sx!=='function'||typeof D.sy!=='function')return;
const s=kr;
silBody(g,s,s.vis*.92*(1-clamp(s.reveal||0,0,1)),GT);
eyesDeep(g,s,GT);
}
function drawTop(g){
if(!ready||!D||typeof D.sx!=='function'||typeof D.sy!=='function')return;
const t=GT,s=kr;
if(s&&s.vis>0.03){
const a=s.vis*.95;
if(s.st==='grab'||s.st==='maw'||s.st==='eat'||(s.st==='feel'&&s.ph==='haul'))
detailBody(g,s,a*clamp(s.reveal||0,0,1),true,t);
if(s.arms)for(let i=0;i<8;i++)detailArm(g,s,i,t,a);
for(let k=0;k<2;k++){
const rv=feelReveal(s,k);
if(rv>.005)detailFeeler(g,s,k,t,a*rv,true);
}
if(s.cargo&&(s.cargoLeft|0)>0){
if(s.st==='feel'&&s.ph==='haul'){
const poly=feelerPts(s,s.fk,t),tip=poly[poly.length-1];
drawCargo(g,tip.x,tip.y,s.cargo,t,0);
}else if(s.st==='eat'&&s.eatKind==='loot'){
const M=mouthOf(s);
drawCargo(g,M.x,M.y,s.cargo,t,s.chew||0);
}
}
}
for(const r of rings){
const a=Math.max(0,r.l/r.m);
g.globalAlpha=a*.75;g.strokeStyle=r.c+'1)';g.lineWidth=2.2;
g.beginPath();g.ellipse(D.sx(r.x),D.sy(r.y),r.r,r.r*.62,0,0,TAU);g.stroke();
}
g.globalAlpha=1;
for(const p of parts){
const a=Math.max(0,p.l/p.m);
g.globalAlpha=a*(p.ink?.46:1);g.fillStyle=p.c;
g.beginPath();g.arc(D.sx(p.x),D.sy(p.y),p.s*(p.ink?(1.3-a*.3):(.4+a*.8)),0,TAU);g.fill()}
g.globalAlpha=1;
}
function netState(){
const s=kr;
return{
c:Math.round(nowTime()*1000),
k:s?[Math.round(s.x),Math.round(s.y),+s.a.toFixed(2),s.st,s.hp,Math.round(s.ext*100),
Math.round(s.tx),Math.round(s.ty),s.victim||'',Math.round(s.biteT*10),s.fk|0,s.ph||'',
Math.round(s.jet*100),Math.round(s.slack*100),s.dragging?1:0,s.mode,
s.blinking?1:0,Math.round((s.tw||0)*100),Math.round((s.reveal||0)*100),Math.round((s.z||0)*100),
Math.round((s.frv||0)*100),s.seedInt|0,Math.round(s.conv*100),Math.round(s.angTip*100)/100,
Math.round(s.breath*100)/100,Math.round((s.hurt||0)*100),
Math.round((s.chew||0)*100),Math.round((s.swallow||0)*100),
s.eatId||'',s.sated?1:0,Math.round((s.eatT||0)*10),Math.round((s.eatDur||6)*10),
Math.round((s.satedT||0)*10),
s.cargo?s.cargo.k:'',s.cargoLeft|0,s.eatKind==='loot'?1:0,
s.arms?s.arms.map(a=>[ARM_CODE[a.st]|0,Math.round(a.gx),Math.round(a.gy),Math.round(a.t*10),Math.round(a.dur*10)]):null]:null,
gp:s&&s.gp?[s.gp[0],Math.round(s.gp[1]*10)/10,Math.round(s.gp[2]*10)/10]:null,
h:hits.slice(-12),u:pushes.slice(-6),
et:(s&&s.st==='eat'&&s.eatId)?[[s.eatId,Math.max(.5,(s.sated?(s.satedT||0):((s.eatDur||6)-(s.eatT||0)))+.8)]]:[],
n:Math.round((s?(s.heat||0):0)*100),e:earshot
};
}
function applyState(s){
if(!s||!ready)return;
if(typeof s.c==='number'){
const co=s.c/1000-nowTime();
clockOff=(clockOff==null||Math.abs(co-(clockOff||0))>2)?co:clockOff+(co-clockOff)*.25;
}
if(s.k){
const k=s.k,si=k[21]|0;
if(!kr){
kr={x:k[0],y:k[1],nx:k[0],ny:k[1],a:k[2],na:k[2],st:k[3],hp:k[4],ext:0,tx:k[6],ty:k[7],
ntx:k[6],nty:k[7],victim:null,biteT:0,vis:0,sub:1,jet:0,slack:.42,fk:0,ph:null,conv:.1,angTip:k[2],
t:0,gp:null,seedInt:si,armLen:armLenOf(si),mode:'tile',dragging:false,blinkLeft:3,blinking:false,twT:2,tw:0,breath:0,hurt:0,reveal:0,frv:0,
chew:0,swallow:0,eatT:0,eatDur:6,eatList:[],eatIdx:0,eatNext:0,eatId:null,sated:0,satedT:0,
cargo:null,cargoLeft:0,eatKind:null,
bored:0,boredMax:BORED_MAX,bye:0,postEat:false,
baitX:null,baitY:null,baitT:0,splashCd:0,baitChecked:false,lootId:null,
z:.7,zT:.6,zW:6,heat:0,cool:0,raftCd:0,alert:0,hx0:0,hy0:0,wd:1,tries:0,attacks:0,maxAtk:3,notice:0,noAgro:0,agro:false,cd:0,pt:0,pt2:0,crawls:0,tipV:140,rd:0,ax:0,ay:0,sx:0,sy:0,wx:null,wy:0,target:null};
buf.length=0;
}
if((kr.seedInt|0)!==si){kr.seedInt=si;kr.armLen=armLenOf(si)}
if(k[3]==='grab'&&kr.st!=='grab'){kr.reveal=0;inkAt(kr.x,kr.y,8,40);buf.length=0}
if(k[3]!==kr.st&&(k[3]==='retreat'||k[3]==='roam')&&buf.length)buf.length=0;
kr.st=k[3];
if(k[4]<kr.hp)kr.hurt=1;
kr.hp=k[4];kr.victim=k[8]||null;kr.biteT=(k[9]|0)/10;
kr.fk=k[10]|0;kr.ph=k[11]||null;kr.dragging=!!k[14];kr.mode=k[15]||'tile';
kr.blinking=!!k[16];kr.sated=k[29]?1:0;
kr.eatDur=(k[31]!=null?k[31]:60)/10;
kr.eatKind=k[35]?'loot':null;
kr.cargo=k[33]?{k:k[33],n:k[34]|0,w:null}:null;
kr.cargoLeft=k[34]|0;
kr.nx=k[0];kr.ny=k[1];kr.na=k[2];kr.ntx=k[6];kr.nty=k[7];
if(Array.isArray(k[36])){
const arms=ensureArms(kr);
for(let i=0;i<8;i++){
const na=k[36][i];if(!na)continue;
const st=ARM_NAME[na[0]|0]||'idle';
if(arms[i].st!==st||Math.abs(arms[i].gx-na[1])>3||Math.abs(arms[i].gy-na[2])>3){
arms[i].st=st;arms[i].gx=na[1];arms[i].gy=na[2];
arms[i].t=(na[3]|0)/10;arms[i].dur=Math.max(.1,(na[4]|0)/10);
}
}
}
pushBufK(k,s.c!=null?s.c:Math.round(nowTime()*1000));
if(buf.length===1){kr.x=k[0];kr.y=k[1];kr.a=k[2];kr.tx=k[6];kr.ty=k[7];
kr.ext=(k[5]|0)/100;kr.slack=(k[13]|0)/100;kr.z=(k[19]|0)/100;kr.reveal=(k[18]|0)/100;kr.frv=(k[20]|0)/100;
kr.eatT=(k[30]!=null?k[30]:0)/10;kr.satedT=(k[32]!=null?k[32]:0)/10}
}else{kr=null;buf.length=0}
if(typeof s.n==='number'&&kr)kr.heat=s.n/100;
earshot=s.e?1:0;
if(kr)kr.gp=s.gp||null;
if(Array.isArray(s.et)&&D&&typeof D.setEaten==='function'){
const map=new Map(s.et.map(e=>[e[0],e[1]]));
for(const p of playersList()){
if(!p||p.id==null)continue;
const t=map.get(p.id);
if(t!=null&&t>0)D.setEaten(p.id,true,t);
else if(p.eaten)D.setEaten(p.id,false,0);
}
}
const my=meId();
if(Array.isArray(s.h)){
for(const h of s.h){
if(!h||h[0]<=lastHit)continue;
lastHit=h[0];
if(my!=null&&h[1]===my&&typeof D.hurt==='function')D.hurt(h[2],h[3],h[4]);
}
}
if(Array.isArray(s.u)){
for(const u of s.u){
if(!u||u[0]<=lastPush)continue;
lastPush=u[0];
if(my!=null&&u[1]===my&&typeof D.knock==='function')D.knock(my,u[2],u[3]);
}
}
}
function applyEvent(e){
if(!e||!ready)return;
if(netOn()&&isHost())return;
const my=meId();
switch(e.e){
case 'spawn':buf.length=0;sfxPlay('warn');break;
case 'grab':buf.length=0;shakeReq=11;sfxPlay('warn');
if(my!=null&&e.v===my)toastMsg('🦑 КАЛЬМАР! Он схватил тебя — бей копьём или брось лут рядом!');
else toastMsg('🦑 Кальмар схватил игрока!');break;
case 'eat':shakeReq=13;sfxPlay('gulp');
if(D&&typeof D.setEaten==='function')D.setEaten(e.v,true,e.dur||10);
if(my!=null&&e.v===my)toastMsg('🦑 Кальмар проглотил тебя…');
else toastMsg('🦑 Кальмар проглотил игрока!');break;
case 'spit':
if(!e.b&&e.k)bridgeSpit({k:e.k,w:e.w||null},e.x,e.y,e.vx||0,e.vy||0);
if(e.b){burst(e.x,e.y,'#c9b79a',10,120,.5);sfxPlay('crunch')}
else{burst(e.x,e.y,'#dff2fb',7,90,.4);sfxPlay('spit')}
break;
case 'lootTake':
burst(e.x,e.y,'#dff2fb',9,74,.36);sfxPlay('splash');
toastMsg('🦑 Кальмар схватил '+lootName(e.k)+' и тащит ко рту');break;
case 'lootChew':
shakeReq=Math.max(shakeReq,5);sfxPlay('gulp');
toastMsg('🦑 Кальмар жуёт '+lootName(e.k)+'…');break;
case 'lootDone':
toastMsg('🦑 Кальмар всё выплюнул и потерял интерес');break;
case 'sated':
toastMsg('🦑 Тварь насытилась и уходит на глубину…');break;
case 'done':
if(D&&typeof D.setEaten==='function')D.setEaten(e.v,false,0);
if(D&&typeof D.respawnEaten==='function')D.respawnEaten(e.v);
toastMsg('🦑 Тварь уходит на глубину. Лови свои вещи!');break;
case 'scare':buf.length=0;sfxPlay('warn');toastMsg('🦑 Тварь отступает и растворяется в глубине!');break;
case 'warn':sfxPlay('warn');toastMsg(
e.k==='loot'?'🦑 Кальмар отвлёкся на брошенный лут!':
(e.k==='angry'?'🦑 Никого не нашёл… он в ярости!':(e.k==='dash'?'🦑 Оно рвётся к пловцу!':
(e.k==='hunt'?'🦑 Оно бросается к пловцу!':'🦑 Он услышал шаги и идёт к плоту!'))));break;
case 'lose':toastMsg('🦑 Кальмар потерял интерес и уходит на глубину');break;
case 'bite':sfxPlay('nibble');shakeReq=Math.max(shakeReq,4);break;
case 'slam':shakeReq=Math.max(shakeReq,15);sfxPlay('slam');sfxPlay('splash');
ringAt(e.x,e.y,26,'rgba(255,214,170,',.85);ringAt(e.x,e.y,14,'rgba(223,242,251,',1.1);
burst(e.x,e.y,'#dff2fb',26,210,.7);
toastMsg('🦑 Кальмар со злости бьёт по плоту!');break;
case 'stab':sfxPlay('harpoon');shakeReq=Math.max(shakeReq,3);
burst(e.x,e.y,'#8a3a52',10,140,.5);burst(e.x,e.y,'#ffd9d3',4,80,.35);break;
}
}
function statusInfo(me){
let cls='',txt='Океан спокоен';
const df=diffVal(),C=cfg();
const heat=kr?(kr.heat||0):0;
const full=df!=='calm'&&heat>=C.hearOn;
const mx=me&&me.x!=null?me.x:0,my=me&&me.y!=null?me.y:0;
if(kr){
const rv=kr.reveal||0;
switch(kr.st){
case 'roam':{
const d=Math.hypot(kr.x-mx,kr.y-my);
if(df==='calm')txt='🦑 Кальмар равнодушно кружит в глубине';
else if(full){cls='hot';txt='🦑 Он услышал! Идёт к плоту'}
else if(earshot&&heat>.08){cls='warn';txt='🦑 Он слышит шаги…'}
else if((kr.bored||0)>(kr.boredMax||BORED_MAX)*.6){cls='eye';txt='🦑 Кружит без дела… кажется, заскучал'}
else if(d<430){cls='eye';txt='🦑 Что-то кружит под плотом'}
else if(Math.hypot(kr.x,kr.y)<620){cls='eye';txt='🦑 Тень скользит в глубине'}
else txt='Глубина тихо дышит…';break}
case 'approach':cls='hot';txt=kr.mode==='loot'?'🦑 Плывёт за лутом!':(kr.mode==='hunt'?'🦑 Оно плывёт к пловцу!':'🦑 Идёт на шум шагов');break;
case 'dash':cls='hot';txt=kr.mode==='loot'?'🦑 Рвётся за лутом!':'🦑 Рвётся к пловцу!';break;
case 'windup':cls='warn';txt=kr.mode==='loot'?'🦑 Замерло над лутом…':'🦑 Замерло… готовится';break;
case 'feel':
if(kr.ph==='haul'){cls='warn';txt='🦑 Тащит добычу ко рту…'}
else{cls=kr.mode==='hunt'?'hot':'warn';
txt=kr.ph==='angry'?'🦑 ЗАМАХ! Удар по плоту!':(kr.mode==='loot'?'🦑 Хватает лут!':(kr.mode==='hunt'?'🦑 Бросок щупальца!':(kr.mode==='bait'?'🦑 Проверяет всплеск…':'🦑 Щупальца ощупывают плот')))}
break;
case 'grab':cls='hot';txt=kr.dragging?'🦑 КАЛЬМАР! Тащит к пасти!':'🦑 КАЛЬМАР! Бей копьём или брось лут!';break;
case 'maw':cls='hot';txt='🦑 Кусает! Бей копьём!';break;
case 'eat':{
cls='warn';
if(kr.eatKind==='loot'){
const left=(kr.eatList&&kr.eatList.length)?Math.max(0,kr.eatList.length-(kr.eatIdx||0))
:Math.max(0,Math.ceil(((kr.eatDur||0)-(kr.eatT||0))/.62));
txt=(kr.eatT||0)<LOOT_CHEW_MIN?'🦑 Жуёт добычу…':'🦑 Выплёвывает порциями · '+left;
break;
}
if(kr.sated)txt='🦑 Насытилась… уходит на глубину · '+Math.max(0,Math.ceil(kr.satedT||0))+'с';
else{
const chewing=(kr.eatT||0)<CHEW_TIME;
txt=chewing?'🦑 Жуёт…':'🦑 Выплёвывает вещи · '+Math.max(0,Math.ceil((kr.eatDur||6)-(kr.eatT||0)))+'с';
}
break}
case 'retreat':cls=rv>.2?'warn':'';txt=rv>.2?'🦑 Тварь уходит на глубину':'🦑 Скрылось в глубине';break;
}
if(attackable(kr.st)&&(kr.hp<TENT_HP||rv>.3))txt+=' · '+Math.max(0,kr.hp)+'/'+TENT_HP;
}else if(D&&typeof D.got==='function'&&(D.got()||0)>=threshold()&&cdHidden>1){
txt='🌊 Глубина спокойна · '+Math.ceil(cdHidden)+'с';
}
return{
cls,txt,heat,full,
pct:df==='calm'?0:Math.round(clamp(heat/C.hearOn,0,1)*100),
flash:noiseFlash>.35,
earshot:!!earshot,
earText:kr?(df==='calm'?'игнорирует':(earshot?(full?'СЛЫШИТ!':'слышит'):'вне слуха')):'—'
};
}
function restore(){
kr=null;cdHidden=5;farSpawn=false;ambientHeat=0;noiseFlash=0;earshot=0;
playerNoise.clear();lootBaits.length=0;lootSeq=0;
parts.length=0;rings.length=0;hits=[];hitSeq=0;lastHit=0;pushes=[];pushSeq=0;lastPush=0;buf.length=0;
clockOff=null;lastVX=lastVY=lastVA=0;shakeReq=0;wasHost=null;
}
function onDifficultyChange(v){
if(!isHost())return;
if(v==='calm'&&kr&&kr.st!=='retreat'&&kr.st!=='roam'&&kr.st!=='eat'){
depart(BY_BORED,'🦑 В спокойном океане кракен уходит',6);
}
}
function init(d){D=d;GT=0;wasHost=null;ready=!!D;return ready}
function krakenPhase(){
if(!kr)return null;
const my=meId();
if(my!=null&&(kr.victim===my||kr.eatId===my))return kr.st;
return null;
}
window.RaftKraken={
lootVersion:'2.0.0',
init,tick,drawSea,drawTop,hit,danger,noise,splash,
bait:(x,y,meta)=>registerLootBait(x,y,meta),
setLootBridge,
strikeFrom:(id,x,y)=>strike(id,x,y),
playerDied,holds,dropDead,krakenPhase,
krakenPos:()=>kr?{x:kr.x,y:kr.y}:null,
isGrabbed:()=>kr&&(kr.st==='grab'||kr.st==='maw')?kr.victim:null,
hasCargo:()=>!!(kr&&kr.cargo),
netState,applyState,applyEvent,restore,onDifficultyChange,statusInfo,
isReady:()=>ready
};
})();
