/* ============================================================
RIF · ЯДРО: канвас, ссылки на модули, настройки вида,
хранилище персонажей/миров, состояние мира, ОСТРОВА.
Рендер биома ПОЛНОСТЬЮ автономен: растения, тени, коллизии,
силуэты и рельеф живут в js/boimes/* (registry + props + биомы).
Ядро лишь вызывает диспетчеры RaftIslandsBridge.
Логика плота вынесена в raft.js.
============================================================ */
'use strict';
const cv=document.getElementById('c'),g=cv.getContext('2d');
const isTouch=matchMedia('(pointer:coarse)').matches,
reduceMotion=matchMedia('(prefers-reduced-motion:reduce)').matches;
const INTRO=window.RaftIntro||null,MUS=window.RaftMusic||null,INV=window.RaftInv||null,
WORLD=window.RaftWorld||null,PLR=window.RaftPlayer||null,LOOT=window.RaftLoot||null,
RNET=window.RaftNet||null,UPG=window.RaftUp;
const NAME=(LOOT&&LOOT.NAME)||{},ICON=LOOT?LOOT.icon:null;
const NET=RNET?RNET.NET:{on:false,host:true,rp:{},send(){}};
const lReady=()=>!!(LOOT&&LOOT.count),
wReady=()=>!!(WORLD&&WORLD.isReady&&WORLD.isReady()),
upReady=()=>!!(UPG&&UPG.isReady&&UPG.isReady());
const canNoise=()=>wReady()&&typeof WORLD.noise==='function';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* ---------- модули биомов (js/boimes/*) ---------- */
const BIOMES_REG=window.RaftBiomes||null;
const BRIDGE=window.RaftIslandsBridge||null;
const U=BIOMES_REG?BIOMES_REG.utils:null;
if(!BIOMES_REG||!BRIDGE){
console.error('[RIF] Не загружены модули биомов (js/boimes/registry.js, props.js, *.js, index.js). Проверьте порядок <script> в index.html.');
}
/* ---------- вид / качество ---------- */
let W,H,DPR,ZOOM=1,viewR=600,zoomUser=1,volume=.8,stepGain=1,
quality='high',showNames=true,stereo=true,mode='intro',shake=0;
try{
const z=parseFloat(localStorage.getItem('raft_zoom'));if(z>0)zoomUser=Math.min(2,Math.max(.6,z));
const v=parseFloat(localStorage.getItem('raft_vol'));if(v>=0&&v<=1)volume=v;
const sg=parseFloat(localStorage.getItem('raft_stepvol'));if(sg>=0&&sg<=1.5)stepGain=sg;
const q=localStorage.getItem('raft_qual');if(['high','med','low'].includes(q))quality=q;
if(localStorage.getItem('raft_names')==='0')showNames=false;
}catch(e){}
const QP={high:{wy:16,wx:20,G:90,glint:1},med:{wy:24,wx:28,G:132,glint:.8},low:{wy:34,wx:42,G:0,glint:0}};
const floraQ=()=>quality==='high'?1:quality==='med'?.68:.44;
function shade(hex,k){const n=parseInt(hex.slice(1),16);let r=(n>>16)&255,gg=(n>>8)&255,b=n&255;
if(k>=0){r+=(255-r)*k;gg+=(255-gg)*k;b+=(255-b)*k}else{r*=1+k;gg*=1+k;b*=1+k}
return 'rgb('+(r|0)+','+(gg|0)+','+(b|0)+')'}
function lerpHex(a,b,t){const p=h=>[1,3,5].map(i=>parseInt(h.substr(i,2),16)),A=p(a),B=p(b);
return 'rgb('+A.map((v,i)=>Math.round(v+(B[i]-v)*t)).join(',')+')'}
const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const TAU=Math.PI*2,clamp=(v,a,b)=>v<a?a:v>b?b:v;
const fin=v=>typeof v==='number'&&isFinite(v);
/* ---------- хранилище ---------- */
const CHARS='rif_chars_v1',WORLDS='rif_worlds_v1',LASTK='rif_last_v1';
const charKey=id=>'rif_char_'+id,worldKey=id=>'rif_world_'+id;
function loadReg(k){try{const p=JSON.parse(localStorage.getItem(k)||'null');if(p&&Array.isArray(p.list))return p}catch(e){}return{list:[]}}
function saveReg(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
let chars=loadReg(CHARS),worlds=loadReg(WORLDS);
function getChar(id){try{return JSON.parse(localStorage.getItem(charKey(id))||'null')}catch(e){return null}}
function setChar(id,d){try{localStorage.setItem(charKey(id),JSON.stringify(d));return true}catch(e){return false}}
function getWorld(id){try{return JSON.parse(localStorage.getItem(worldKey(id))||'null')}catch(e){return null}}
function setWorld(id,d){try{localStorage.setItem(worldKey(id),JSON.stringify(d));return true}catch(e){return false}}
(function migrate(){
if(chars.list.length||worlds.list.length)return;
try{
const pf=JSON.parse(localStorage.getItem('rif_profiles_v1')||'null');
const list=pf&&Array.isArray(pf.list)&&pf.list.length?pf.list:[{id:'p1',name:'Основной'}];
let any=false;
list.forEach(p=>{
const old=JSON.parse(localStorage.getItem('raft_save_v1:'+p.id)||'null');
if(!old)return;any=true;
const cid='c'+p.id,wid='w'+p.id;
chars.list.push({id:cid,name:old.name||p.name,created:old.ts||Date.now()});
worlds.list.push({id:wid,name:(p.name)+' — мир',created:old.ts||Date.now()});
setChar(cid,{id:cid,name:old.name||p.name,created:old.ts||Date.now(),ts:Date.now(),playMs:0,
look:old.look||null,skin:old.skin||'#f3cfa6',eq:old.eq||{},
inv:{slots:old.slots||[],belt:old.belt||[],sel:old.sel||0},lv:old.lv||{hook:0}});
setWorld(wid,{id:wid,name:(p.name)+' — мир',created:old.ts||Date.now(),ts:Date.now(),
threat:'normal',startBiomes:null,worldSeed:(old.ts||Date.now())|0,
tiles:old.tiles||[],got:old.got||0,tr:old.tr||0,nx:old.nx||0,sq:old.sq||1,an:old.an||0,isl:old.isl||[]});
});
if(any){saveReg(CHARS,chars);saveReg(WORLDS,worlds)}
}catch(e){}
})();
let CUR={char:null,world:null,mode:'solo'},playAcc=0;
const curWorldName=()=>CUR.mode==='guest'?'мир друга':(CUR.world?(getWorld(CUR.world)||{}).name||'мир':'—');
/* ---------- мир ---------- */
const ISL_GAP=[900,2000];
const LOST_WARN=620,LOST_HURT=1150;
const HOLD_DEL=4,SWING_EVERY=.55,TEAR_REACH=110;
const S=window.S||(window.S={tiles:new Set(),got:0,anchored:false});
if(!(S.tiles instanceof Set))S.tiles=new Set();
let travel=0,travelBias=0,islands=[],islSeq=1,nextIsl=1150,islVer=1;
let startBiomePool=null,startBiomeSeed=0,startBiomeCount=3;
function bumpIslVer(){islVer++;dirty=true}
const myLv=()=>upReady()?UPG.levels():{hook:0};
const range=()=>UPG.range(myLv());
let cam={x:0,y:0},tm=0,fx=[],parts=[],keys={},joy=null,dirty=false;
let mouseDown=false,hold=null,tear=null,mouse={x:0,y:0,has:false};
const sx=x=>x-cam.x+W/2,sy=y=>y-cam.y+H/2;
const RPO={a:0,va:0,bumpT:0};
function bagFor(id){return RNET?RNET.bagFor(id):null}
const allP=()=>RNET?RNET.allP():[ME],pById=id=>RNET?RNET.byId(id):ME;
const s2w=(px,py)=>({x:(px-W/2)/ZOOM+cam.x,y:(py-H/2)/ZOOM+cam.y});
function holdsTool(id,tool){const p=pById(id);return !!(p&&p.hold&&p.hold.main===tool)}
function handOf(p,side){return PLR&&PLR.handWorld?PLR.handWorld(p,side,tm):{x:p.x,y:p.y-8}}
function tileAfford(){
const cost=window.TILE_COST||(window.Raft&&window.Raft.TILE_COST)||{wood:4,rope:1};
for(const k in cost)if(INV.countAll(k)<cost[k])return false;
return true;
}
function wheelOk(e){const t=e.target;return !!t&&(t===cv||t===document.body||t===document.documentElement)}
const invProxy={
addIn:(bag,k,n)=>bag===bagFor(ME.id)?INV.addAny({k,n}):INV.addIn(bag,k,n),
addItem:(bag,it)=>bag===bagFor(ME.id)?INV.addAny(it):INV.addItem(bag,it),
countIn:(bag,k)=>INV.countIn(bag,k),takeIn:(bag,k,n)=>INV.takeIn(bag,k,n),
newArr:()=>INV.newArr(),slotsArray:()=>INV.slotsArray(),beltArray:()=>INV.beltArray(),eqObj:()=>INV.eqObj(),
takeAt:i=>INV.takeAt(i),countAll:k=>INV.countAll(k),takeAll:(k,n)=>INV.takeAll(k,n)};
/* ---------- записи инвентаря: авторитет у хоста ---------- */
function recOf(id){return{grid:(RNET&&RNET.INVS[id])||[],belt:(RNET&&RNET.BELTS[id])||[],eq:(RNET&&RNET.WORNS[id])||{}}}
function autoWear(id,it){
if(!LOOT.isWear(it.k))return false;
const slot=INV.wearSlot(it.k);if(!slot)return false;
const item={k:it.k,c:(it.w&&it.w.c)||'#c9a45a',c2:it.w&&it.w.c2};
if(id===ME.id){
const eq=INV.eqObj()||{};if(eq[slot])return false;
INV.setEquip(Object.assign({},eq,{[slot]:item}));INV.refresh();
if(typeof applyLook==='function')applyLook();
}else{
if(!RNET||!RNET.WORNS)return false;
const eq=RNET.WORNS[id]||(RNET.WORNS[id]={});if(eq[slot])return false;
eq[slot]=item;
}
dirty=true;return true}
function placePlayer(id,list){
const left=[];
for(const it0 of list){
if(autoWear(id,it0)){it0.worn=true;continue}
if(id===ME.id){const rem=INV.addAny({k:it0.k,n:it0.n||1,w:it0.w});if(rem>0)left.push({k:it0.k,n:rem,w:it0.w})}
else{
const rec=recOf(id);let n=it0.n||1;
if(LOOT.isUnique(it0.k)){
let placed=false;
for(let i=0;i<rec.belt.length&&!placed;i++)if(!rec.belt[i]){rec.belt[i]={k:it0.k,n:1,w:it0.w};placed=true}
if(!placed)for(let i=0;i<rec.grid.length&&!placed;i++)if(!rec.grid[i]){rec.grid[i]={k:it0.k,n:1,w:it0.w};placed=true}
if(!placed)left.push({k:it0.k,n:1,w:it0.w});
continue}
for(const arr of[rec.belt,rec.grid])for(let i=0;i<arr.length&&n>0;i++){const s=arr[i];
if(s&&s.k===it0.k&&!s.w&&s.n<99){const p=Math.min(99-s.n,n);s.n+=p;n-=p}}
for(let i=0;i<rec.belt.length&&n>0;i++)if(!rec.belt[i]){const p=Math.min(99,n);rec.belt[i]={k:it0.k,n:p,w:it0.w};n-=p}
for(let i=0;i<rec.grid.length&&n>0;i++)if(!rec.grid[i]){const p=Math.min(99,n);rec.grid[i]={k:it0.k,n:p,w:it0.w};n-=p}
if(n>0)left.push({k:it0.k,n,w:it0.w})}}
if(id!==ME.id)dirty=true;
return left}
function takeFromRec(id,src){
const rec=recOf(id);if(!src)return null;
if(src.type==='grid'){const s=rec.grid[src.i];if(!s)return null;rec.grid[src.i]=null;return s}
if(src.type==='belt'){const s=rec.belt[src.i];if(!s)return null;rec.belt[src.i]=null;return s}
if(src.type==='eq'){const s=rec.eq[src.slot];if(!s)return null;rec.eq[src.slot]=null;return s}
return null}
function putBackRec(id,src,it){
const rec=recOf(id);
if(src.type==='grid'&&src.i!=null&&!rec.grid[src.i]){rec.grid[src.i]=it;return}
if(src.type==='belt'&&src.i!=null&&!rec.belt[src.i]){rec.belt[src.i]=it;return}
if(src.type==='eq'&&src.slot&&!rec.eq[src.slot]&&LOOT.isWear(it.k)){
rec.eq[src.slot]={k:it.k,c:(it.w&&it.w.c)||'#c9a45a',c2:it.w&&it.w.c2};return}
const left=placePlayer(id,[it]);
if(left.length&&lReady())LOOT.dropNearPlayer(left[0],pById(id)||ME);
}
function applyMoveOn(id,src,dst){
const rec=recOf(id),get=t=>t.type==='grid'?rec.grid:t.type==='belt'?rec.belt:null;
if(src.type==='eq'&&dst.type!=='eq'){
const cur=rec.eq[src.slot];if(!cur)return;rec.eq[src.slot]=null;
const arr=get(dst);if(arr){const old=arr[dst.i];arr[dst.i]={k:cur.k,n:1,w:{c:cur.c,c2:cur.c2}};
if(old&&LOOT.isWear(old.k)&&INV.wearSlot(old.k)===src.slot)rec.eq[src.slot]={k:old.k,c:(old.w&&old.w.c)||'#c9a45a',c2:old.w&&old.w.c2}}
}else if(src.type!=='eq'&&dst.type==='eq'){
const A=get(src);if(!A)return;const it=A[src.i];
if(!it||!LOOT.isWear(it.k)||INV.wearSlot(it.k)!==dst.slot)return;
A[src.i]=null;const old=rec.eq[dst.slot];
rec.eq[dst.slot]={k:it.k,c:(it.w&&it.w.c)||'#c9a45a',c2:it.w&&it.w.c2};
if(old)A[src.i]={k:old.k,n:1,w:{c:old.c,c2:old.c2}};
}else{
const A=get(src),B=get(dst);if(!A||!B)return;
const a=A[src.i],b=B[dst.i];
if(a&&b&&a.k===b.k&&!a.w&&!b.w){const p=Math.min(99-b.n,a.n);b.n+=p;a.n-=p;if(a.n<=0)A[src.i]=null}
else{A[src.i]=b||null;B[dst.i]=a}}
dirty=true}
/* ---------- разрыв: авторитет у хоста (анти-дюп) ----------
ВАЖНО: хелпер назван findIslandById, чтобы НЕ конфликтовать
с function islandById() из ui.js (общая глобальная область). */
const findIslandById=id=>islands.find(i=>String(i.id)===String(id))||null;
const TEARING={};
function tearRestore(from){
const rec=TEARING[from];if(!rec)return;
delete TEARING[from];
if(rec.src.type==='world'){if(lReady()&&LOOT.restore)LOOT.restore(rec.snap)}
else if(rec.src.type==='island'){const isl=findIslandById(rec.src.id);
if(isl&&Array.isArray(isl.loot)&&isl.loot[rec.src.idx])isl.loot[rec.src.idx].taken=false}
else putBackRec(from,rec.src,rec.item);
if(from===ME.id)INV.refresh();
dirty=true;
}
function actTear(from,p,d){
if(!NET.host||!from)return;
if(p===0){
if(TEARING[from])tearRestore(from);
const src=(d&&d.src)||{};let snap=null,item=null;
if(src.type==='world'){
if(!lReady()||!LOOT.takeById)return;
snap=LOOT.takeById(src.id);if(!snap)return;
item={k:snap.k,n:snap.n||1,w:snap.w};
}else if(src.type==='island'){
const isl=findIslandById(src.id);
if(!isl||!Array.isArray(isl.loot)||!isl.loot[src.idx]||isl.loot[src.idx].taken)return;
const nd=isl.loot[src.idx];nd.taken=true;
item={k:nd.k,n:1,w:nd.w};
}else{
item=takeFromRec(from,src);if(!item)return;
}
if(!LOOT.isWear(item.k)){
if(src.type==='world'&&LOOT.restore)LOOT.restore(snap);
else if(src.type==='island'){const isl=findIslandById(src.id);
if(isl&&Array.isArray(isl.loot)&&isl.loot[src.idx])isl.loot[src.idx].taken=false}
else putBackRec(from,src,item);
return}
TEARING[from]={src,snap,item};
if(from===ME.id)INV.refresh();
dirty=true;ui();return;
}
if(p===1){
if(!TEARING[from])return;
delete TEARING[from];
const n=clamp((d&&d.n)|0,0,12);
if(n>0){const rem=placePlayer(from,[{k:'cloth',n}]);
if(rem.length&&lReady())LOOT.dropNearPlayer(rem[0],pById(from)||ME)}
if(from===ME.id)INV.refresh();
dirty=true;ui();return;
}
if(p===2){tearRestore(from);ui()}
}
/* ============================================================
БИОМЫ И ФАБРИКА ОСТРОВОВ (делегировано в js/boimes/*)
============================================================ */
function fallbackStartTiles(){const s=new Set();for(let x=-1;x<=1;x++)for(let y=0;y<=1;y++)s.add(x+','+y);return s}
if(typeof window.startTiles!=='function')window.startTiles=fallbackStartTiles;
const ISL_SQUASH=BIOMES_REG?BIOMES_REG.ISL_SQUASH:.82;
const LIGHT=BIOMES_REG?BIOMES_REG.LIGHT:{x:.56,y:.32};
const ROCK_POOL=BRIDGE?BRIDGE.ROCK_POOL:[];
const STONE_KINDS=BRIDGE?BRIDGE.STONE_KINDS:new Set();
const BIOMES=BRIDGE?BRIDGE.biomes():[];
const biomeOf=id=>BRIDGE?BRIDGE.biomeOf(id):null;
const biomeAllows=(bio,type)=>BRIDGE?BRIDGE.biomeAllows(bio,type):true;
const islR=(i,a)=>BRIDGE?BRIDGE.islR(i,a):i.r*.86;
const islandTier=seed=>BRIDGE?BRIDGE.islandTier(seed):'medium';
const islandRadius=(seed,tier)=>BRIDGE?BRIDGE.islandRadius(seed,tier):660;
const makeIsland=(id,wx,y,seed,taken,opts)=>BRIDGE?BRIDGE.makeIsland(id,wx,y,seed,taken,opts):null;
const islandProps=isl=>BRIDGE?BRIDGE.islandProps(isl):[];
const sprite=(bio,kind,v)=>BRIDGE?BRIDGE.getSprite(bio,kind,v):null;
const drawGround=(g2,isl)=>BRIDGE?BRIDGE.drawGround(g2,isl):null;
/* тени: общий стиль из utils, спецификации — из kind'ов биомов */
const shadowSpec=p=>BRIDGE?BRIDGE.shadowSpec(p):null;
function drawShadow(g2,X,Y,sp,F,kind){if(U)U.drawShadow(g2,X,Y,sp,F,kind)}
function tinyShadow(g2,X,Y,sp,F){if(U)U.tinyShadow(g2,X,Y,sp,F)}
const tallProp=(isl,p)=>!!(BRIDGE&&BRIDGE.isTall(isl.bio,p.kind)&&p.big);
function wpickD(b,seed,salt){let s=0;for(const k in b)s+=b[k];let r=hs(seed,salt)*s;for(const k in b){if((r-=b[k])<0)return k}return Object.keys(b)[0]}
/* ---------- разведение островов ---------- */
const ISL_CLEAR=170;
const floraCache=new Map();
function islExtent(i){return i.r*1.06}
function overlaps(a,b,pad){
const need=islExtent(a)+islExtent(b)+(pad==null?ISL_CLEAR:pad);
const dx=a.wx-b.wx,dy=(a.y-b.y)/ISL_SQUASH;
return Math.hypot(dx,dy)<need;
}
function clearanceOk(isl,pad){
for(const o of islands){if(o===isl||o.id===isl.id)continue;if(overlaps(isl,o,pad))return false}
return true;
}
function separateIsland(isl,tries){
if(clearanceOk(isl))return true;
const y0=isl.y,x0=isl.wx,n=tries||26;
for(let i=1;i<=n;i++){
const t=i/n,side=i%2?1:-1,dy=side*(180+t*1500);
isl.y=y0+dy;if(clearanceOk(isl))return true;
isl.y=y0;isl.wx=x0+t*1400;if(clearanceOk(isl))return true;
isl.wx=x0;isl.y=y0+dy*.6;isl.wx=x0+t*900;
if(clearanceOk(isl))return true;
isl.wx=x0;isl.y=y0;
}
return false;
}
function pushUniqueIsland(isl,force){
if(!isl)return false;
if(islands.some(x=>x.id===isl.id))return false;
const free=separateIsland(isl,force?34:22);
if(!free&&!force)return false;
islands.push(isl);isl.x=isl.wx-travel;floraCache.delete(isl.id);
return true;
}
function clusterRightEdge(list){let m=-1e9;for(const i of list)m=Math.max(m,i.wx+islExtent(i));return m}
function pickBiome(seed){
const list=BIOMES.length?BIOMES:[{id:'sand'}];
if(Array.isArray(startBiomePool)&&startBiomePool.length&&islSeq<=startBiomeCount){
const valid=startBiomePool.filter(id=>list.some(b=>b.id===id));
if(valid.length){
const idx=Math.floor(hs(seed+(startBiomeSeed||0),29)*valid.length)%valid.length;
return valid[idx];
}
}
const h=hs(seed+(startBiomeSeed||0),29);
return list[Math.min(list.length-1,Math.floor(h*list.length))].id;
}
function genIslands(){
if(NET.on&&!NET.host){
for(let i=islands.length-1;i>=0;i--){
const s=islands[i];s.x=s.wx-travel;
if(s.x<-(viewR+2600+s.r)){islands.splice(i,1);floraCache.delete(s.id)}
}
return;
}
let changed=false;
const ahead=travel+viewR+3600;
let maxRight=-1e9;
for(const s of islands)maxRight=Math.max(maxRight,s.wx+islExtent(s));
if(maxRight>-1e8)nextIsl=Math.max(nextIsl,maxRight+ISL_GAP[0]);
let guard=0;
while(nextIsl<ahead&&guard++<40){
while(islands.some(x=>x.id===islSeq))islSeq++;
const seed=islSeq*7.13+3.77;
const tier=islandTier(seed);
const r=islandRadius(seed,tier);
const bio=pickBiome(seed);
const main=makeIsland(islSeq,nextIsl+r,0,seed,0,{tier,bio});
if(!main)break;
const side=hs(seed,4)<.5?-1:1;
main.y=side*(r*.42+240+hs(seed,5)*520);
if(!pushUniqueIsland(main)){nextIsl+=r*.9+ISL_GAP[0];islSeq++;continue}
changed=true;islSeq++;
const cluster=[main];
const satCount=tier==='major'?3+(hs(seed,13)>.45?1:0):(tier==='medium'?1+(hs(seed,14)>.45?1:0):0);
for(let sIdx=0;sIdx<satCount;sIdx++){
while(islands.some(x=>x.id===islSeq))islSeq++;
const sSeed=seed+101*(sIdx+1)+hs(seed,20+sIdx)*19;
const satR=Math.max(260,r*(.24+hs(sSeed,2)*.16));
let placed=null;
for(let attempt=0;attempt<14&&!placed;attempt++){
const ang=hs(sSeed,3+attempt)*TAU;
const dist=islExtent(main)+satR+ISL_CLEAR+hs(sSeed,7+attempt)*260;
const cand=makeIsland(islSeq,main.wx+Math.cos(ang)*dist,main.y+Math.sin(ang)*dist*ISL_SQUASH,
sSeed,0,{tier:'tiny',r:satR,bio:main.bio});
if(!cand)continue;
cand.name=main.name;cand.ic=main.ic;cand.bias=main.bias;cand.uniqueLoot=main.uniqueLoot;
if(clearanceOk(cand)){placed=cand;break}
}
if(placed){islands.push(placed);placed.x=placed.wx-travel;cluster.push(placed);changed=true}
islSeq++;
}
nextIsl=clusterRightEdge(cluster)+ISL_GAP[0]+hs(seed,6)*ISL_GAP[1];
}
for(let i=islands.length-1;i>=0;i--){
const s=islands[i];s.x=s.wx-travel;
if(s.x<-(viewR+2200+s.r)){islands.splice(i,1);floraCache.delete(s.id);changed=true;continue}
if(lReady()&&LOOT.seedIsland&&(!NET.on||NET.host))LOOT.seedIsland(s);
}
if(floraCache.size>8){
const live=new Set(islands.map(i=>i.id));
for(const k of floraCache.keys())if(!live.has(k))floraCache.delete(k);
}
if(changed)bumpIslVer();
}
/* ---------- коллизии: форма приходит из kind'а растения ---------- */
function resolveIslandCollisions(x,y,bodyR){
const pr=bodyR||9;
let rx=x,ry=y;
if(!BRIDGE)return{x:rx,y:ry};
for(const isl of islands){
if(Math.abs(rx-isl.x)>isl.r*1.35||Math.abs(ry-isl.y)>isl.r*1.2)continue;
islandProps(isl);
const solids=isl._solids||isl._props.filter(p=>p.cr>0);
for(let pass=0;pass<2;pass++)for(const p of solids){
const cx=isl.x+p.ox,cy=isl.y+p.oy;
const pad=(p.cliffShape?p.cliffShape.halfX:0)+Math.max(p.cr||0,(p.r||0)*1.2,(p.w||0)*.6)+pr+16;
if(Math.abs(rx-cx)>pad)continue;
const res=BRIDGE.collideProp(isl.bio,p,rx,ry,pr,cx,cy);
if(res){rx=res.x;ry=res.y}
}
}
return{x:rx,y:ry};
}
function projectileHit(x,y,rad,opts){
const pr=rad==null?6:rad;
const o=opts||{};
const z=typeof o.z==='number'?o.z:0;
if(!BRIDGE)return null;
for(const isl of islands){
if(Math.abs(x-isl.x)>isl.r*1.35||Math.abs(y-isl.y)>isl.r*1.2)continue;
islandProps(isl);
const solids=isl._solids||isl._props.filter(p=>p.cr>0);
for(const p of solids){
if(p.kind==='lava'&&!o.lava)continue;
if(o.checkHeights&&p.flat)continue;
const cx=isl.x+p.ox,cy=isl.y+p.oy;
if(BRIDGE.hitProp(isl.bio,p,x,y,pr,cx,cy,{z,checkHeights:!!o.checkHeights})){
return{hit:true,kind:p.kind,island:isl,x,y,ox:cx,oy:cy,h:BRIDGE.propHeight(p,isl.bio)};
}
}
}
return null;
}
function segmentHit(x0,y0,x1,y1,rad,opts){
const pr=rad==null?6:rad;
const o=opts||{};
const z0=typeof o.z0==='number'?o.z0:(typeof o.z==='number'?o.z:0);
const z1=typeof o.z1==='number'?o.z1:z0;
const distSeg=Math.hypot(x1-x0,y1-y0);
const step=Math.max(4,pr*.75);
const steps=Math.max(1,Math.ceil(distSeg/step));
for(let i=1;i<=steps;i++){
const t=i/steps;
const px=x0+(x1-x0)*t,py=y0+(y1-y0)*t,pz=z0+(z1-z0)*t;
const hit=projectileHit(px,py,pr,{lava:!!o.lava,checkHeights:!!o.checkHeights,z:pz});
if(hit){hit.t=t;hit.x=px;hit.y=py;hit.z=pz;return hit}
}
return null;
}
const SHORE_PAD=10,FEET=12;
function islandAt(x,y){
for(const i of islands){
for(const fy of[0,FEET]){
const dx=x-i.x,dy=(y+fy-i.y)/ISL_SQUASH;
const d=Math.hypot(dx,dy);
if(d<i.r*1.1+SHORE_PAD&&d<islR(i,Math.atan2(dy,dx))+SHORE_PAD)return i;
}
}
return null;
}
const solid=(x,y)=>(typeof window.raftAt==='function'&&window.raftAt(x,y))||!!islandAt(x,y);
/* ---------- привязка контекста к RaftBiomes ---------- */
if(BIOMES_REG&&typeof BIOMES_REG.bindContext==='function'){
BIOMES_REG.bindContext({
get travel(){return travel},
get quality(){return quality},
get W(){return W},
get H(){return H},
get tm(){return tm},
reduceMotion,
floraQ,floraCache,sx,sy,sprite,
shadowSpec,drawShadow,tinyShadow,
drawIslandPropsBase(ctx2d,isl,cx,cy,F){
const q=floraQ();
for(const p of isl._ground){
const X=cx+p.ox,Y=cy+p.oy;
if(X<-240||X>W+240||Y<-150||Y>H+320)continue;
if(BRIDGE)BRIDGE.drawPropBase(ctx2d,p,X,Y,F,q,isl.bio);
}
}
});
}
/* ---------- перекрытие: силуэты из kind'ов ---------- */
const PLAYER_BOX={x:15,y0:-30,y1:11};
let canopyList=[],lastCanopyT=0;
function playersNear(){
const out=[];
try{const list=allP();for(const p of list)if(p&&!p.dead&&!p.eaten)out.push(p)}catch(e){}
const ES=window.EnemySystem;
if(ES&&Array.isArray(ES.mobs)){
const by=new Map(islands.map(i=>[islKeyOf(i),i]));
for(const m of ES.mobs){
const i=m&&!m.dead&&by.get(String(m.islandId));
if(i)out.push({x:i.x+m.lx,y:i.y+m.ly});
}
}
return out;
}
function drawCanopy(g){
if(!BRIDGE)return;
canopyList.length=0;
const x0=-120,x1=W+120,y0=-220,y1=H+150;
for(const isl of islands){
const cx=sx(isl.x),cy=sy(isl.y),R=isl.r;
if(cx<-R*1.3-160||cx>W+R*1.3+160||cy<-R*1.3-240||cy>H+R*1.3+220)continue;
islandProps(isl);
const F=biomeOf(isl.bio).flora;
for(const p of isl._canopy){
const X=cx+p.ox,Y=cy+p.oy;
const reach=(p.h||p.r||20)*1.6;
if(X+reach<x0||X-reach>x1||Y<y0||Y-reach*2>y1)continue;
canopyList.push({p,X,Y,F,bio:isl.bio,wy:isl.y+p.oy,wx:isl.x+p.ox});
}
}
if(!canopyList.length){lastCanopyT=tm;return}
let dt=tm-lastCanopyT;lastCanopyT=tm;
if(!(dt>0)||dt>.25)dt=.016;
canopyList.sort((a,b)=>a.wy-b.wy);
const pl=playersNear(),q=floraQ();
g.save();
if(worldMat){try{g.setTransform(worldMat)}catch(e){}}
for(const it of canopyList){
const p=it.p,tb=BRIDGE.propTopBox(it.bio,p);
const stone=BRIDGE.isStone(it.bio,p.kind);
const tree=BRIDGE.isTree(it.bio,p.kind);
const tall=BRIDGE.isTall(it.bio,p.kind);
let target=1,inFront=false;
for(const s of pl){
const dx=Math.abs(s.x-it.wx),pTop=s.y+PLAYER_BOX.y0-28,pBot=s.y+PLAYER_BOX.y1;
const front=s.y>it.wy;
if(front&&tree&&dx<(p.trunk||8)+PLAYER_BOX.x+Math.abs((p.lean||0)*p.h)&&pTop<it.wy&&pBot>it.wy-p.h*.8)inFront=true;
if(dx>tb.x+PLAYER_BOX.x||pTop>=it.wy+tb.y1||pBot<=it.wy+tb.y0)continue;
target=Math.min(target,front?(stone?.22:.3):(stone?(tall?.38:.85):.45));
}
if(p._fade==null)p._fade=1;
p._fade+=(target-p._fade)*Math.min(1,dt*10);
if(target===1&&p._fade>.995)p._fade=1;
if(target===0&&p._fade<.006)p._fade=0;
if(p._fade<=.02)continue;
if(tree&&!inFront){g.globalAlpha=p._fade;BRIDGE.drawPropBase(g,p,it.X,it.Y,it.F,q,it.bio);g.globalAlpha=1}
BRIDGE.drawPropTop(g,p,it.X,it.Y,it.F,q,p._fade,it.bio);
}
g.restore();
}
/* ---------- порядок слоёв ---------- */
let worldMat=null,floraHooked=false,overlayHooked=false;
function islKeyOf(isl){
if(isl&&isl.id!=null)return String(isl.id);
const ES=window.EnemySystem;
return ES&&typeof ES.islandKey==='function'?ES.islandKey(isl):'';
}
function drawIslandMobs(g,isl){
const ES=window.EnemySystem;
if(!ES||!Array.isArray(ES.mobs))return;
const key=islKeyOf(isl),ip={x:isl.wx-travel,y:isl.y};
for(const m of ES.mobs){
if(!m||m.dead||m._predDead||String(m.islandId)!==key)continue;
const def=ES.types&&ES.types[m.type];
if(!def||typeof def.draw!=='function')continue;
def.draw(g,m,sx(ip.x+m.lx),sy(ip.y+m.ly));
}
}
function playing(){return typeof mode==='undefined'||mode==='play'}
function ensureFloraHooks(){
if(!floraHooked&&typeof window.drawIslandGround==='function'&&!window.drawIslandGround._flora){
const base=window.drawIslandGround;
const w=function(isl){
const ES=window.EnemySystem;
let held=null;
if(ES&&Array.isArray(ES.mobs)&&isl){
const key=islKeyOf(isl);held=[];
for(let i=ES.mobs.length-1;i>=0;i--){
const m=ES.mobs[i];
if(m&&String(m.islandId)===key){held.push([i,m]);ES.mobs.splice(i,1)}
}
}
const res=base.apply(this,arguments);
try{
if(isl&&typeof g!=='undefined'&&g){
if(!worldMat&&typeof g.getTransform==='function')worldMat=g.getTransform();
drawGround(g,isl);
if(window.RaftMagmaSlug&&typeof window.RaftMagmaSlug.drawTrails==='function')
window.RaftMagmaSlug.drawTrails(g,isl,sx,sy);
if(window.RaftVolcanoScorpion&&typeof window.RaftVolcanoScorpion.drawPrints==='function')
window.RaftVolcanoScorpion.drawPrints(g,isl,sx,sy);
if(window.RaftMossStalker&&typeof window.RaftMossStalker.drawCraters==='function')
window.RaftMossStalker.drawCraters(g,isl,sx,sy);
}
}catch(e){}
if(held)for(let i=held.length-1;i>=0;i--)ES.mobs.splice(held[i][0],0,held[i][1]);
try{if(isl&&!window.RaftRenderDrawsMobs)drawIslandMobs(g,isl)}catch(e){}
return res;
};
w._flora=true;window.drawIslandGround=w;floraHooked=true;
}
if(!overlayHooked&&typeof window.drawOverlay==='function'&&!window.drawOverlay._floraTop){
const base=window.drawOverlay;
const w=function(){
const res=base.apply(this,arguments);
try{
if(typeof g!=='undefined'&&g&&playing()){
drawCanopy(g);
if(window.RaftGull&&typeof window.RaftGull.drawAir==='function')
window.RaftGull.drawAir(g,sx,sy);
}
}catch(e){}
worldMat=null;
return res;
};
w._floraTop=true;window.drawOverlay=w;overlayHooked=true;
}
}
/* ============================================================
ФАУНА ПО БИОМАМ
============================================================ */
function sweepFauna(){
const ES=window.EnemySystem;
if(!ES||!Array.isArray(ES.mobs)||!ES.types||!Object.keys(ES.types).length)return;
const by=new Map(islands.map(i=>[islKeyOf(i),i]));
for(let i=ES.mobs.length-1;i>=0;i--){
const m=ES.mobs[i],isl=m&&by.get(String(m.islandId));
if(isl&&ES.types[m.type]&&!biomeAllows(isl.bio,m.type))ES.mobs.splice(i,1);
}
}
let faunaHooked=false;
function hookFauna(){
const ES=window.EnemySystem;
if(!ES||faunaHooked)return;
const gate=(name,def)=>{
if(!def||typeof def.populate!=='function'||def.populate._bioGate)return;
const orig=def.populate;
const w=function(isl){
if(isl&&!biomeAllows(isl.bio,name))return;
return orig.apply(this,arguments);
};
w._bioGate=true;def.populate=w;
};
if(typeof ES.registerType==='function'&&!ES.registerType._bioGate){
const reg=ES.registerType;
const w=function(name,def){gate(name,def);return reg.apply(this,arguments)};
w._bioGate=true;ES.registerType=w;
}
if(ES.types)for(const name in ES.types)gate(name,ES.types[name]);
if(typeof ES.spawnMob==='function'&&!ES.spawnMob._bioGate){
const sp=ES.spawnMob;
const w=function(type,isl){
if(isl&&!biomeAllows(isl.bio,type))return null;
return sp.apply(this,arguments);
};
w._bioGate=true;ES.spawnMob=w;
}
if(Array.isArray(ES.mobs)){
for(let i=ES.mobs.length-1;i>=0;i--){
const m=ES.mobs[i];
if(!m||m.islandId==null)continue;
const isl=islands.find(x=>islKeyOf(x)===String(m.islandId));
if(isl&&!biomeAllows(isl.bio,m.type))ES.mobs.splice(i,1);
}
}
faunaHooked=true;
}
function coreFrame(){
unstickMobs(performance.now());
sweepFauna();
ensureFloraHooks();
hookFauna();
if(!playing())worldMat=null;
requestAnimationFrame(coreFrame);
}
requestAnimationFrame(coreFrame);
function freeSpot(isl,ox,oy){
const props=islandProps(isl);
const ok=(x,y)=>Math.hypot(x,y/ISL_SQUASH)<islR(isl,Math.atan2(y/ISL_SQUASH,x))*.86&&!props.some(p=>{
if(p.trunk)return Math.abs(x-p.ox)<p.w*.95+16&&y-p.oy>-p.h*1.15&&y-p.oy<34;
if(tallProp(isl,p)&&Math.abs(x-p.ox)<p.r+16&&y-p.oy>-p.h-16&&y-p.oy<p.r*.6+16)return true;
return p.kind!=='web'&&(!p.flat||p.cr>0)&&p.r&&Math.hypot(x-p.ox,y-p.oy)<p.r*1.5+18;
});
for(let i=0;i<600;i++){
const a=i*2.4,d=12*Math.sqrt(i),x=ox+Math.cos(a)*d,y=oy+Math.sin(a)*d*ISL_SQUASH;
if(ok(x,y))return{ox:x,oy:y};
}
return{ox,oy};
}
function openSpot(isl,ox,oy,rad){
const props=islandProps(isl);
const land=(x,y,k)=>Math.hypot(x,y/ISL_SQUASH)<islR(isl,Math.atan2(y/ISL_SQUASH,x))*k;
if(!land(ox,oy,.98))return{ox,oy};
const ok=(x,y)=>land(x,y,.86)&&!props.some(p=>{
if(BRIDGE){
const res=BRIDGE.collideProp(isl.bio,p,x,y,rad,p.ox,p.oy);
if(res&&res.custom)return true;
}
if(p.cr>0&&Math.hypot(x-p.ox,(y-p.oy)/(p.sy||.62))<p.cr+rad+10)return true;
if(tallProp(isl,p))return Math.abs(x-p.ox)<p.r+rad&&y-p.oy>-p.h-rad&&y-p.oy<p.r*.6+rad;
return !!p.trunk&&Math.abs(x-p.ox)<p.w*.8&&y-p.oy>-p.h*1.1&&y-p.oy<20;
});
for(let i=0;i<700;i++){
const a=i*2.4,d=12*Math.sqrt(i),x=ox+Math.cos(a)*d,y=oy+Math.sin(a)*d*ISL_SQUASH;
if(ok(x,y))return{ox:x,oy:y};
}
return{ox,oy};
}
let unstickAt=0;
function unstickMobs(now){
const ES=window.EnemySystem;
if(now<unstickAt||(NET.on&&!NET.host)||!ES||!Array.isArray(ES.mobs)||!BRIDGE)return;
unstickAt=now+1000;
const by=new Map(islands.map(i=>[islKeyOf(i),i]));
for(const m of ES.mobs){
const isl=m&&!m.dead&&m.type!=='gull'&&m.type!=='tentacle'&&m.type!=='leecher'&&by.get(String(m.islandId));
if(!isl)continue;
const rad=m.radius||15;
let deep=false,touch=false;
for(const p of isl._solids||[]){
const res=BRIDGE.collideProp(isl.bio,p,m.lx,m.ly,rad,p.ox,p.oy);
if(res&&res.custom){deep=true;touch=true;continue}
const d=Math.hypot(m.lx-p.ox,(m.ly-p.oy)/(p.sy||.62))-(p.cr||0)-rad;
if(d<-4)deep=true;
if(d<3)touch=true;
}
const still=m._last&&Math.hypot(m.lx-m._last[0],m.ly-m._last[1])<6;
m._last=[m.lx,m.ly];
m._stuck=deep||(touch&&still)?(m._stuck||0)+1:0;
if(m._stuck<(deep?2:5))continue;
const q=openSpot(isl,m.lx,m.ly,rad);
m.lx=m.homeLx=m.targetLx=q.ox;m.ly=m.homeLy=m.targetLy=q.oy;
m.x=isl.x+q.ox;m.y=isl.y+q.oy;
if(m._mind){m._mind.tx=m.x;m._mind.ty=m.y}
m._stuck=0;
}
}
window.RaftIslands={
openSpot,
at:islandAt,
freeSpot,
projectileHit,
segmentHit,
resolveCollisions:resolveIslandCollisions,
biomes:BIOMES,biomeOf,biomeAllows,
radius:islandRadius,tier:islandTier,
props:islandProps,clearanceOk,separate:separateIsland,
rockKinds:ROCK_POOL.filter((v,i,a)=>a.indexOf(v)===i),
redraw:isl=>{floraCache.delete(isl.id);isl._props=null;isl._solids=null;isl._ground=null;isl._canopy=null},
flush:()=>floraCache.clear(),
setStartBiomes(biomes,seed,count){
startBiomePool=Array.isArray(biomes)&&biomes.length?biomes.slice():null;
startBiomeSeed=(seed|0)||0;
if(typeof count==='number'&&count>0)startBiomeCount=count|0;
},
getStartBiomes:()=>startBiomePool?startBiomePool.slice():null,
debug(){
let solids=0,shadowed=0,total=0;
for(const i of islands){
islandProps(i);
total+=i._props.length;
solids+=i._solids.length;
for(const p of i._props)if(shadowSpec(p))shadowed++;
}
return{
islands:islands.length,
sizes:islands.map(i=>{islandProps(i);return{id:i.id,bio:i.bio,tier:i.tier,r:Math.round(i.r),
props:i._props.length,solids:i._solids.length}}),
overlaps:(()=>{let n=0;for(let i=0;i<islands.length;i++)for(let j=i+1;j<islands.length;j++)if(overlaps(islands[i],islands[j],0))n++;return n})(),
props:total,solids,shadowed,
rockVariety:ROCK_POOL.filter((v,i,a)=>a.indexOf(v)===i).length,
light:LIGHT,bakes:floraCache.size,quality,floraQ:floraQ(),
twoLayer:floraHooked&&overlayHooked,faunaGate:faunaHooked,
nextIsl:Math.round(nextIsl),travel:Math.round(travel)
};
}
};