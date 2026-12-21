/* ============================================================
   RIF · ЯДРО: канвас, ссылки на модули, настройки вида,
   хранилище персонажей/миров, состояние мира, ОСТРОВА,
   ФЛОРА И КАМНИ АБСОЛЮТНОГО РАЗМЕРА, ЕДИНАЯ СИСТЕМА ТЕНЕЙ,
   коллизии у стволов/кустов/камней, корректное перекрытие крон.
   Логика плота вынесена в raft.js.

   СВЕТ И ТЕНИ
   Один источник света на весь мир (солнце слева-сверху).
   Тень = контактное пятно у основания + мягкая отброшенная
   тень по направлению света, длина зависит от высоты объекта.
   Крупные тени запекаются в ковёр острова (бесплатно каждый кадр),
   мелкие рисуются вживую под растениями. Тени всегда ПОД всем.

   ПЕРЕКРЫТИЕ
   Кроны и верх камней рисуются поверх существ, но если игрок
   стоит СПЕРЕДИ (южнее) и его силуэт пересекает крону — она
   плавно растворяется (листва) или скрывается (камень).

   КОЛЛИЗИИ
   Стволы, кусты, камни, брёвна и пни имеют радиус; земля
   определяется с тем же сплющиванием, что и отрисовка.
   Для крупных скал (crag) используется форма основания
   (горизонтальный отрезок с радиусом и поправкой по Y),
   чтобы убрать невидимый овал снизу и щели по краям.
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
threat:'normal',tiles:old.tiles||[],got:old.got||0,tr:old.tr||0,nx:old.nx||0,sq:old.sq||1,an:old.an||0,isl:old.isl||[]});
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

/* ---------- разрыв: авторитет у хоста (анти-дюп) ---------- */
const TEARING={};
function tearRestore(from){
const rec=TEARING[from];if(!rec)return;
delete TEARING[from];
if(rec.src.type==='world'){if(lReady()&&LOOT.restore)LOOT.restore(rec.snap)}
else if(rec.src.type==='island'){const isl=islandById(rec.src.id);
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
const isl=islandById(src.id);
if(!isl||!Array.isArray(isl.loot)||!isl.loot[src.idx]||isl.loot[src.idx].taken)return;
const nd=isl.loot[src.idx];nd.taken=true;
item={k:nd.k,n:1,w:nd.w};
}else{
item=takeFromRec(from,src);if(!item)return;
}
if(!LOOT.isWear(item.k)){
if(src.type==='world'&&LOOT.restore)LOOT.restore(snap);
else if(src.type==='island'){const isl=islandById(src.id);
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
   БИОМЫ
   ============================================================ */
function fallbackStartTiles(){const s=new Set();for(let x=-1;x<=1;x++)for(let y=0;y<=1;y++)s.add(x+','+y);return s}
if(typeof window.startTiles!=='function')window.startTiles=fallbackStartTiles;

const BIOMES=[
{id:'sand',n:'Зелёная коса',ic:'🏝',
 bias:{wood:14,leaf:12,rope:9,plastic:7,can:5,glass:4,stone:5,cloth:4,w_hat_straw:5,w_top_tee:4,w_bot_shorts:4,w_shoes_sandals:4},
 fauna:['crab','gull','tentacle'],
 flora:{leaf:'#57a84e',deep:'#2c6b34',lit:'#8fd06a',trunk:'#7d5a34',accent:'#ffd166',accent2:'#ff8fa8',
        ground:'#6fae55',soil:'#c9a86a',stone:'#9a9384',stone2:'#7d766a',shadow:'26,34,20',canopy:'palm',moss:.85}},
{id:'rock',n:'Мшистые скалы',ic:'🪨',
 bias:{stone:16,scrap:14,glass:10,can:6,rope:5,wood:5,circuit:4,w_shoes_boots:5,w_top_jacket:4,w_gloves_work:4},
 fauna:['gull','tentacle','moss_stalker'],
 flora:{leaf:'#3f8a55',deep:'#1f4d38',lit:'#79c07a',trunk:'#5a4a3a',accent:'#9fd8e8',accent2:'#e8f0f4',
        ground:'#4f8f5c',soil:'#8b8578',stone:'#8b949c',stone2:'#6a737b',shadow:'20,26,22',canopy:'pine',moss:1}},
{id:'coral',n:'Коралловый атолл',ic:'🪸',
 bias:{glass:15,can:8,plastic:6,rope:5,stone:4,net:6,leaf:5,w_hat_cap:4,w_top_long:4,w_shoes_sneakers:4},
 fauna:['crab','tentacle','gull'],
 flora:{leaf:'#3fb096',deep:'#1c6b60',lit:'#86e2c0',trunk:'#6b5a3a',accent:'#ff7fa8',accent2:'#ffd166',
        ground:'#5cbfa0',soil:'#d8c79a',stone:'#c2b39a',stone2:'#a2937c',shadow:'24,38,32',canopy:'palm',moss:.8}},
{id:'trash',n:'Нанос, заросший травой',ic:'🗑',
 bias:{plastic:14,cloth:12,scrap:11,stone:5,crate:6,can:5,wood:5,w_top_hoodie:4,w_top_vest:4,w_bot_pants:4,w_gloves_mittens:3,w_hat_beanie:3},
 fauna:['gull','tentacle','moss_stalker'],
 flora:{leaf:'#74a83f',deep:'#3d6b28',lit:'#b6d95c',trunk:'#5a4a2a',accent:'#e8c24a',accent2:'#ff9a3c',
        ground:'#7fae4f',soil:'#9a8a6a',stone:'#8a8578',stone2:'#6b665c',shadow:'26,30,18',canopy:'broad',moss:.9}},
{id:'spider',n:'Паучий остров',ic:'🕷',
 uniqueLoot:['spider_silk','spider_fang','cocoon_core'],
 bias:{rope:15,cloth:13,scrap:9,stone:5,crate:6,circuit:4,w_gloves_work:4,w_top_jacket:3},
 fauna:['spider','gull'],
 flora:{leaf:'#3c5244',deep:'#141d18',lit:'#6d8a72',trunk:'#2b2521',accent:'#b06fd8',accent2:'#d94a6a',
        ground:'#3a4a40',soil:'#4a4238',stone:'#5a5a56',stone2:'#43433f',shadow:'14,16,14',canopy:'dead',moss:.55}},
{id:'volcano',n:'Вулканический остров',ic:'🌋',
 bias:{stone:16,scrap:12,glass:8,circuit:5,can:4,w_top_vest:3,w_gloves_work:3,w_shoes_boots:3},
 fauna:['volcano_scorpion','magma_slug'],
 flora:{leaf:'#e8611f',deep:'#4a1c14',lit:'#e8611f',trunk:'#5a4332',accent:'#ffd166',accent2:'#ff8fa8',
        ground:'#4a4246',soil:'#2f2a2e',stone:'#4d444a',stone2:'#4d444a',shadow:'18,22,20',canopy:'palm',moss:0.8}},
{id:'snow',n:'Снежный остров',ic:'❄',
 bias:{cloth:12,wood:10,stone:8,rope:6,glass:5,w_hat_beanie:4,w_top_hoodie:4,w_bot_pants:4,w_gloves_mittens:4,w_shoes_boots:3},
 fauna:['snow_golem','ice_slug'],
 flora:{leaf:'#f4fbff',deep:'#2b5560',lit:'#f4fbff',trunk:'#5a4332',accent:'#ffd166',accent2:'#ff8fa8',
        ground:'#e6eef3',soil:'#cfe4ee',stone:'#8fa6b5',stone2:'#8fa6b5',shadow:'18,22,20',canopy:'pine',moss:0.95}},
{id:'swamp',n:'Мангровое болото',ic:'🐸',
 bias:{leaf:14,wood:12,rope:10,plastic:6,cloth:4,w_hat_straw:3,w_bot_rolled:4,w_shoes_boots:4,w_gloves_work:3},
 fauna:['gull','tentacle','swamp_slug','leecher'],
 flora:{leaf:'#6f8a38',deep:'#2c3f22',lit:'#6f8a38',trunk:'#5a4332',accent:'#ffd166',accent2:'#ff8fa8',
        ground:'#5e6a3c',soil:'#7d6b48',stone:'#7c7a62',stone2:'#7c7a62',shadow:'18,22,20',canopy:'palm',moss:0.9}},
{id:'ruins',n:'Руины в джунглях',ic:'🗿',
 bias:{stone:12,scrap:10,circuit:7,glass:6,crate:5,w_hat_cap:3,w_top_long:3,w_bot_shorts:3,w_shoes_sneakers:3},
 fauna:['scorpion','gull','tentacle'],
 flora:{leaf:'#3f9a45',deep:'#14522f',lit:'#3f9a45',trunk:'#5a4332',accent:'#ffd166',accent2:'#ff8fa8',
        ground:'#6f9c45',soil:'#e3cf9c',stone:'#a8a38c',stone2:'#a8a38c',shadow:'18,22,20',canopy:'palm',moss:0.8}}
];
const biomeOf=id=>BIOMES.find(b=>b.id===id)||BIOMES[0];
function wpickD(b,seed,salt){let s=0;for(const k in b)s+=b[k];let r=hs(seed,salt)*s;for(const k in b){if((r-=b[k])<0)return k}return Object.keys(b)[0]}

/* ---------- форма и размер ---------- */
const ISL_SQUASH=.82;
function islR(i,a){
return i.r*(0.86
+0.10*Math.sin(3*a+i.seed)
+0.065*Math.cos(5*a+i.seed*2.3)
+0.04*Math.sin(7*a+i.seed*1.7)
+0.028*Math.cos(2*a-i.seed*0.9));
}
function islandTier(seed){
const h=hs(seed,9);
if(h<0.20)return'tiny';
if(h>0.62)return'major';
return'medium';
}
function islandRadius(seed,tier){
if(tier==='tiny')return 340+hs(seed,2)*130;
if(tier==='major')return 1080+hs(seed,2)*420;
return 660+hs(seed,2)*240;
}
function buildSpiderPoi(isl,savedPoi){
const sd=isl.seed,R=isl.r;
const kinds=['chest_web','cocoon','den'];
const count=isl.tier==='major'?7:isl.tier==='tiny'?3:5;
const out=[];
for(let i=0;i<count;i++){
const saved=Array.isArray(savedPoi)?savedPoi[i]:null;
const ang=hs(sd,710+i*19)*TAU;
const dist=R*(0.20+hs(sd,720+i*23)*0.52);
const ox=Math.cos(ang)*dist,oy=Math.sin(ang)*dist*ISL_SQUASH;
const kind=kinds[i%kinds.length];
const uniqPool=isl.uniqueLoot||['spider_silk','spider_fang','cocoon_core'];
const uniqKey=uniqPool[i%uniqPool.length];
const loot=[{k:uniqKey,n:1+(i%2)},{k:i%2===0?'rope':'cloth',n:3+((i*2)%4)}];
out.push({
id:saved&&saved.id?saved.id:(isl.id+'poi'+i),
kind:saved&&saved.kind?saved.kind:kind,
ox:saved&&typeof saved.ox==='number'?saved.ox:ox,
oy:saved&&typeof saved.oy==='number'?saved.oy:oy,
webHp:saved&&typeof saved.webHp==='number'?saved.webHp:(kind==='chest_web'?68:0),
opened:!!(saved&&saved.opened),
cleared:!!(saved&&saved.cleared),
loot:saved&&Array.isArray(saved.loot)?saved.loot:loot,
seed:sd+i*37
});
}
return out;
}
function makeIsland(id,wx,y,seed,taken,opts){
const forcedBio=opts&&opts.bio;
const b=forcedBio
?(BIOMES.find(x=>x.id===forcedBio)||BIOMES[Math.min(BIOMES.length-1,Math.floor(hs(seed,1)*BIOMES.length))])
:BIOMES[Math.min(BIOMES.length-1,Math.floor(hs(seed,1)*BIOMES.length))];
const tier=(opts&&opts.tier)||islandTier(seed);
const baseR=opts&&opts.r!=null?opts.r:islandRadius(seed,tier);
const landmark=hs(seed,11)>(tier==='major'?0.10:0.40);
const isl={
id,wx,y,r:baseR,seed,tier,landmark,
bio:b.id,name:b.n,ic:b.ic,bias:b.bias,uniqueLoot:b.uniqueLoot||null,
taken:(taken|0),_seeded:false,x:wx-travel
};
if(isl.bio==='spider')isl.poi=buildSpiderPoi(isl,opts&&opts.poi);
return isl;
}

/* ---------- разведение островов ---------- */
const ISL_CLEAR=170;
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
isl.wx=x0;isl.y=y0+dy*0.6;isl.wx=x0+t*900;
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
const h=hs(seed,29);
return['sand','rock','coral','trash','spider','volcano','snow','swamp','ruins'][Math.min(8,h*9|0)];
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
const side=hs(seed,4)<.5?-1:1;
main.y=side*(r*0.42+240+hs(seed,5)*520);
if(!pushUniqueIsland(main)){nextIsl+=r*0.9+ISL_GAP[0];islSeq++;continue}
changed=true;islSeq++;
const cluster=[main];
const satCount=tier==='major'?3+(hs(seed,13)>.45?1:0):(tier==='medium'?1+(hs(seed,14)>.45?1:0):0);
for(let sIdx=0;sIdx<satCount;sIdx++){
while(islands.some(x=>x.id===islSeq))islSeq++;
const sSeed=seed+101*(sIdx+1)+hs(seed,20+sIdx)*19;
const satR=Math.max(260,r*(0.24+hs(sSeed,2)*0.16));
let placed=null;
for(let attempt=0;attempt<14&&!placed;attempt++){
const ang=hs(sSeed,3+attempt)*TAU;
const dist=islExtent(main)+satR+ISL_CLEAR+hs(sSeed,7+attempt)*260;
const cand=makeIsland(islSeq,main.wx+Math.cos(ang)*dist,main.y+Math.sin(ang)*dist*ISL_SQUASH,
sSeed,0,{tier:'tiny',r:satR,bio:main.bio});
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

/* ============================================================
   ФЛОРА И КАМНИ · абсолютные размеры, 12 пород камня
   ============================================================ */
const ROCK_POOL=['boulder','boulder','boulder','mossStone','mossStone','cluster','cluster',
'flatRock','flatRock','slab','slab','spire','crag','cairn','pebbles','pebbles',
'splitRock','monolith','arch'];
const STONE_KINDS=new Set(['column','idol','ice','boulder','splitRock','mossStone','flatRock','slab','spire',
'monolith','crag','cairn','arch','cluster','pebbles']);

function islandProps(isl){
if(isl._props&&isl._q===quality)return isl._props;
const sd=isl.seed,R=isl.r,bio=isl.bio,props=[];
const area=Math.PI*R*R*ISL_SQUASH/1e6;
const push=(kind,x,y,o)=>props.push(Object.assign({kind,ox:x,oy:y,seed:hs(sd,props.length*2.9+7)*997,cr:0,sy:.6,_fade:1},o));
const inside=(x,y,k)=>Math.hypot(x,y/ISL_SQUASH)<islR(isl,Math.atan2(y/ISL_SQUASH,x))*k;
const clear=(x,y)=>!(isl.poi||[]).some(q=>Math.hypot(q.ox-x,q.oy-y)<130);
const main=bio==='rock'||bio==='snow'?'pine':'tree';
const palms=bio==='sand'||bio==='coral'||bio==='ruins';
const tree=(kind,x,y,k)=>{
if(!inside(x,y,.84)||!clear(x,y))return;
if(props.some(p=>p.big&&Math.hypot(p.ox-x,p.oy-y)<p.r+62))return;
if(props.some(p=>p.trunk&&Math.hypot(p.ox-x,(p.oy-y)/ISL_SQUASH)<58))return;
const h=(kind==='palmTree'?165:150)+hs(sd,k)*55,w=h*(kind==='pine'?.5:.64),trunk=h*.075;
push(kind,x,y,{h,w,trunk,cr:trunk*.55,tone:hs(sd,k+1),sway:hs(sd,k+2)*TAU,lean:(hs(sd,k+3)-.5)*.12,layers:5});
};
const feature=(count,salt,d0,d1,fn)=>{
for(let i=0;i<count;i++){
const k=salt+i*13,a=hs(sd,k)*TAU,d=R*(d0+hs(sd,k+1)*(d1-d0));
const x=Math.cos(a)*d,y=Math.sin(a)*d*ISL_SQUASH;
if(inside(x,y,.95)&&clear(x,y))fn(x,y,k);
}
};
if(bio==='rock'||bio==='volcano'||bio==='snow')feature(Math.round(area*(bio==='rock'?1.4:.75))+2,20000,.16,.78,(x,y,k)=>{
const dir=hs(sd,k+2)*TAU;
for(let j=0;j<4;j++){
const px=x+Math.cos(dir)*j*76,py=y+Math.sin(dir)*j*52;
const r=48+hs(sd,k+3+j)*44;
if(!inside(px,py,.84)||!clear(px,py))continue;
const shape=hs(sd,k+j*7+40)*5|0;
const tall=[1.45,2.4,2.05,1.25,2.5][shape]*(.82+hs(sd,k+j*3+60)*.55);
const h=Math.min(285,r*tall);
const w=256*r/100;
const baseHalfX=w*0.28; // сужено по краям (было 0.36)
push('crag',px,py,{
big:true,shape,r,h,
cr:r*0.50,
sy:0.52,
cliffShape:{halfX:baseHalfX,yTop:-26,yBot:-8,yScale:0.50}, // сдвинуто вверх
tone:hs(sd,k+j+2),peaks:4
});
}
});
const flat=(kind,x,y,r,solid)=>{if(inside(x,y,.8)&&clear(x,y))push(kind,x,y,{flat:true,big:true,r,cr:solid?r*.85:0})};
const tall=(kind,x,y,r,h)=>{if(inside(x,y,.85)&&clear(x,y))push(kind,x,y,{big:true,r,h,cr:r*.8})};
if(bio==='volcano'){
if(clear(0,0))flat('lava',0,0,R*.14,true);
feature(Math.round(area*2)+3,28000,.25,.75,(x,y,k)=>flat('lava',x,y,28+hs(sd,k+2)*40,true));
}
if(bio==='snow'){
feature(Math.round(area*5)+4,28000,.1,.85,(x,y,k)=>flat('drift',x,y,30+hs(sd,k+2)*50));
feature(Math.round(area*2)+3,29000,.2,.85,(x,y,k)=>{for(let j=0;j<3;j++)tall('ice',x+j*34-34,y+(j%2)*16,14+hs(sd,k+j+3)*12,45+hs(sd,k+j+6)*80)});
}
if(bio==='swamp')feature(Math.round(area*7)+6,28000,.05,.85,(x,y,k)=>flat('pool',x,y,35+hs(sd,k+2)*60));
if(bio==='ruins'){
feature(Math.round(area*1.2)+2,28000,.1,.6,(x,y,k)=>{
flat('paving',x,y,100+hs(sd,k+2)*50);
for(let j=0;j<6;j++){const t=j/6*TAU;tall('column',x+Math.cos(t)*105,y+Math.sin(t)*70,17,50+hs(sd,k+j+3)*110)}
tall('idol',x,y,34,120+hs(sd,k+12)*50);
});
}
if(bio==='coral'){
const reef=(x,y,k)=>{for(let j=0;j<4;j++){
const r=16+hs(sd,k+j+4)*20,px=x+Math.cos(j*2.4)*j*24,py=y+Math.sin(j*2.4)*j*18;
if(inside(px,py,.97))push('coralHead',px,py,{big:true,r,h:r*1.3,cr:r*.55,pick:hs(sd,k+j),tone:hs(sd,k+j+9)});
}};
feature(Math.round(area*5)+8,22000,.82,.9,reef);
feature(Math.round(area*1.2),24000,.2,.6,reef);
}
if(bio==='trash')feature(Math.round(area*3.5)+5,26000,.15,.9,(x,y,k)=>{
for(let j=0;j<5;j++){
const r=(j?15:34)+hs(sd,k+j+4)*16,px=x+Math.cos(j*2.4)*(j?52:0),py=y+Math.sin(j*2.4)*(j?34:0);
if(inside(px,py,.93)&&clear(px,py))push('trashPile',px,py,{big:true,r,h:r*.95,cr:r*.7,pick:hs(sd,k+j),tone:hs(sd,k+j+9)});
}
});
const n=Math.round(area*(bio==='trash'||bio==='volcano'?1.3:bio==='coral'?1.8:2.4))+5;
for(let g=0;g<n;g++){
const a=(g+hs(sd,g+1)*.7)/n*TAU,d=R*(g%4===3?.34+hs(sd,g+2)*.18:.66+hs(sd,g+3)*.16);
const cx=Math.cos(a)*d,cy=Math.sin(a)*d*ISL_SQUASH;
const count=Math.round((bio==='trash'||bio==='volcano'?3+hs(sd,g+4)*5:bio==='coral'?4+hs(sd,g+4)*5:7+hs(sd,g+4)*9)*(.5+floraQ()*.5));
for(let i=0;i<count;i++){
const k=1000+g*97+i*7,t=i*2.4,rr=44*Math.sqrt(i)*(.9+hs(sd,k)*.3);
tree(bio==='coral'?'palmTree':main,cx+Math.cos(t)*rr*1.25,cy+Math.sin(t)*rr*.8,k);
}
for(let i=0;i<5;i++){
const k=5000+g*53+i*5,t=hs(sd,k)*TAU,rr=130+hs(sd,k+1)*70;
const x=cx+Math.cos(t)*rr,y=cy+Math.sin(t)*rr*.75;
if(inside(x,y,.85)&&clear(x,y))push('bush',x,y,{r:16+hs(sd,k+2)*12,tone:hs(sd,k+3),sway:0});
}
}
const scatter=(count,salt,fn)=>{
for(let i=0;i<count;i++){
const k=salt+i*11,a=hs(sd,k)*TAU,d=R*(.3+hs(sd,k+1)*.55);
const x=Math.cos(a)*d,y=Math.sin(a)*d*ISL_SQUASH;
if(inside(x,y,.85)&&clear(x,y))fn(x,y,k);
}
};
if(palms)scatter(Math.round(area*5),9000,(x,y,k)=>{tree('palmTree',x,y,k);tree('palmTree',x+62,y+18,k+4)});
scatter(Math.round(area*(bio==='rock'?4:1.4))+2,12000,(x,y,k)=>{
for(let j=0;j<3;j++){
const r=(30-j*8)+hs(sd,k+j)*10;
push(j?'boulder':'mossStone',x+j*r*1.5,y+(j%2)*14,{r,h:r*(j?.85:.6),cr:r*.8,tone:hs(sd,k+5),mossy:true});
}
});
if(bio==='spider'){
scatter(Math.round(area*1.5),15000,(x,y,k)=>push('web',x,y,{r:40+hs(sd,k+2)*30,ang:hs(sd,k+3)*TAU}));
scatter(Math.round(area*1.5),17000,(x,y,k)=>push('cocoon',x,y,{r:11+hs(sd,k+2)*8,sway:hs(sd,k+3)*TAU}));
}
props.sort((a,b)=>a.oy-b.oy);
isl._props=props;isl._q=quality;
isl._solids=props.filter(p=>p.cr>0);
isl._ground=props.filter(p=>GROUND.has(p.kind)).sort((a,b)=>(b.flat?1:0)-(a.flat?1:0)||a.oy-b.oy);
isl._canopy=props.filter(p=>TOP.has(p.kind));
return props;
}
const GROUND=new Set(['lava','drift','pool','paving','column','idol','ice','grass','flower','scree','shroom','log','stump','bone','pebbles',
'bush','shrub','fern','tree','pine','palmTree','deadTree',
'boulder','splitRock','mossStone','flatRock','slab','spire','monolith','crag','cairn','arch','cluster',
'coralHead','trashPile','cocoon']);
const TOP=new Set(['column','idol','ice','bush','shrub','fern','reed','tree','pine','palmTree','deadTree',
'boulder','splitRock','mossStone','slab','spire','monolith','crag','cairn','arch','cluster',
'coralHead','trashPile','web','cocoon']);

/* ---------- коллизии по форме скалы ---------- */
function resolveCragCollision(rx,ry,pr,cx,cy,p){
const cs=p.cliffShape||{halfX:p.r*0.62,yTop:-26,yBot:-8,yScale:0.50};
const edgeTrim=p.cr*0.30; // лёгкое сужение по краям сегмента
const segX=Math.max(0,cs.halfX-edgeTrim);
const closestX=clamp(rx,cx-segX,cx+segX);
const dx=rx-closestX;
const refY=cy+(ry<cy?cs.yTop:cs.yBot);
let dy=ry-refY;
if(ry<cy+cs.yTop)dy=(ry-(cy+cs.yTop))/cs.yScale;
else if(ry>cy+cs.yBot)dy=(ry-(cy+cs.yBot))/cs.yScale;
else dy=0;
const minD=p.cr*0.9+pr; // слегка поджатый радиус по краям
const d=Math.hypot(dx,dy);
if(d>=minD)return null;
const nx=d>0.001?dx/d:0;
const ny=d>0.001?dy/d:(ry<cy?-1:1);
const push=minD-d;
const yPushScale=(ry<cy)?cs.yScale*0.85:cs.yScale;
return{x:rx+nx*push,y:ry+ny*push*yPushScale};
}

function resolveIslandCollisions(x,y,bodyR){
const pr=bodyR||9;
let rx=x,ry=y;
for(const isl of islands){
if(Math.abs(rx-isl.x)>isl.r*1.35||Math.abs(ry-isl.y)>isl.r*1.2)continue;
islandProps(isl);
const solids=isl._solids||isl._props.filter(p=>p.cr>0);
for(let pass=0;pass<2;pass++)for(const p of solids){
const cx=isl.x+p.ox,cy=isl.y+p.oy;
if(p.kind==='crag'&&p.cliffShape){
const padX=p.cliffShape.halfX+p.cr+pr+12;
if(Math.abs(rx-cx)>padX)continue;
const res=resolveCragCollision(rx,ry,pr,cx,cy,p);
if(res){rx=res.x;ry=res.y}
continue;
}
const syq=p.sy||0.62;
const minD=p.cr+pr;
const dx0=rx-cx;
if(Math.abs(dx0)>minD+12)continue;
const dy=(ry-cy)/syq;
if(Math.abs(dy)>minD+6)continue;
const d=Math.hypot(dx0,dy);
if(d<minD){
const nx=d>0.001?dx0/d:1,ny=d>0.001?dy/d:0;
const push=minD-d;
rx+=nx*push;ry+=ny*push*syq;
}
}
}
return{x:rx,y:ry};
}

function projectileHit(x,y,rad,opts){
const pr=rad==null?6:rad;
const o=opts||{};
const z=typeof o.z==='number'?o.z:0;
const hitLava=!!o.lava;
const checkHeights=!!o.checkHeights;
for(const isl of islands){
if(Math.abs(x-isl.x)>isl.r*1.35||Math.abs(y-isl.y)>isl.r*1.2)continue;
islandProps(isl);
const solids=isl._solids||isl._props.filter(p=>p.cr>0);
for(const p of solids){
if(p.kind==='lava'&&!hitLava)continue;
if(checkHeights&&p.flat)continue;
const cx=isl.x+p.ox,cy=isl.y+p.oy;
if(p.kind==='crag'&&p.cliffShape){
if(checkHeights&&z>(p.h||140)*0.65)continue;
const padX=p.cliffShape.halfX+p.cr+pr+12;
if(Math.abs(x-cx)>padX)continue;
if(resolveCragCollision(x,y,pr,cx,cy,p)){
return{hit:true,kind:p.kind,island:isl,x,y,ox:cx,oy:cy,h:p.h||140};
}
continue;
}
const syq=p.sy||0.62;
const dx=x-cx;
const dy=(y-cy)/syq;
if(Math.hypot(dx,dy)<p.cr+pr){
const topH=p.h||(p.r?p.r*1.1:28);
if(checkHeights&&z>topH*0.72)continue;
return{hit:true,kind:p.kind,island:isl,x,y,ox:cx,oy:cy,h:topH};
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
const step=Math.max(4,pr*0.75);
const steps=Math.max(1,Math.ceil(distSeg/step));
for(let i=1;i<=steps;i++){
const t=i/steps;
const px=x0+(x1-x0)*t;
const py=y0+(y1-y0)*t;
const pz=z0+(z1-z0)*t;
const hit=projectileHit(px,py,pr,{
lava:!!o.lava,
checkHeights:!!o.checkHeights,
z:pz
});
if(hit){
hit.t=t;
hit.x=px;
hit.y=py;
hit.z=pz;
return hit;
}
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

/* ============================================================
   ТЕНИ · один источник света, контакт + отброшенная
   ============================================================ */
const LIGHT={x:.56,y:.32};
function shadowSpec(p){
switch(p.kind){
case 'tree':return{w:p.w*.52,h:p.h*.92,d:.95};
case 'pine':return{w:p.w*.48,h:p.h*.95,d:.95};
case 'palmTree':return{w:p.w*.5,h:p.h*.95,d:.8};
case 'deadTree':return{w:p.w*.44,h:p.h*.9,d:.6};
case 'bush':return{w:p.r*1.0,h:p.r*1.15,d:.85};
case 'shrub':return{w:p.r*.9,h:p.r*1.3,d:.6};
case 'fern':return{w:p.r*1.15,h:p.r*1.2,d:.55};
case 'grass':return{w:p.r*.9,h:p.r*1.1,d:.42};
case 'flower':return{w:p.r*.8,h:p.r*2.0,d:.42};
case 'reed':return{w:p.r*.7,h:p.r*2.6,d:.45};
case 'scree':return{w:p.r*1.0,h:p.r*.35,d:.5};
case 'pebbles':return{w:p.r*1.2,h:p.r*.28,d:.45};
case 'shroom':return{w:p.r*.9,h:p.r*1.4,d:.5};
case 'boulder':case 'splitRock':return{w:p.r,h:p.h,d:1};
case 'mossStone':return{w:p.r,h:p.h,d:.95};
case 'flatRock':return{w:p.w*.5,h:p.h,d:.9};
case 'slab':return{w:p.w*.5,h:p.h,d:.95};
case 'spire':return{w:p.w*.5,h:p.h,d:1};
case 'monolith':return{w:p.w*.55,h:p.h,d:1};
case 'crag':return{w:p.r*1.05,h:p.h,d:1};
case 'cairn':return{w:p.r*.85,h:p.h,d:.95};
case 'arch':return{w:p.r*1.15,h:p.h,d:.9};
case 'cluster':return{w:p.r*1.4,h:p.h,d:.9};
case 'log':return{w:p.len*.5,h:p.w*.9,d:.9,rot:(p.ang||0)*.35};
case 'stump':return{w:p.r,h:p.r*.9,d:.9};
case 'coralHead':return{w:p.r,h:p.h,d:.7};
case 'trashPile':return{w:p.r,h:p.r*.95,d:.85};
case 'web':return{w:p.r,h:p.r*.3,d:.22};
case 'cocoon':return{w:p.r*.8,h:p.r*2.6,d:.5};
case 'bone':return{w:p.r,h:p.r*.3,d:.5};
default:return null;
}
}
function softEllipse(g,x,y,rx,ry,rot,a,col){
if(a<=.004||rx<=.2||ry<=.2)return;
g.save();
g.translate(x,y);g.rotate(rot);g.scale(1,Math.max(.08,ry/rx));
const gr=g.createRadialGradient(0,0,rx*.10,0,0,rx);
gr.addColorStop(0,'rgba('+col+','+a.toFixed(3)+')');
gr.addColorStop(.52,'rgba('+col+','+(a*.70).toFixed(3)+')');
gr.addColorStop(1,'rgba('+col+',0)');
g.fillStyle=gr;g.beginPath();g.arc(0,0,rx,0,TAU);g.fill();
g.restore();
}
function drawShadow(g,X,Y,sp,F,kind){
const col=F.shadow;
if(kind==='tree'||kind==='pine'||kind==='palmTree'||kind==='deadTree'){
const ex=X+sp.h*LIGHT.x*.75,ey=Y+sp.h*LIGHT.y*.75,t=sp.w*.13;
g.fillStyle='rgba('+col+','+(.26*sp.d).toFixed(3)+')';
g.beginPath();g.moveTo(X-t*.5,Y+t*.5);g.lineTo(ex,ey+t*.4);g.lineTo(ex+t*.3,ey-t*.4);g.lineTo(X+t*.5,Y-t*.5);g.closePath();g.fill();
const thin=kind==='deadTree'?.45:1;
for(const[dx,dy,k]of[[0,0,1],[-.55,-.1,.7],[.55,.18,.68],[.1,-.32,.6]])
softEllipse(g,ex+dx*sp.w,ey+dy*sp.w,sp.w*1.15*k,sp.w*.7*k,.45,.27*sp.d*thin,col);
softEllipse(g,X,Y+1,sp.w*.45,sp.w*.2,0,.4*sp.d,col);
return;
}
const rot=sp.rot!=null?sp.rot:.30;
softEllipse(g,X+sp.h*LIGHT.x*.45,Y+1.4+sp.h*LIGHT.y*.45,
sp.w*.85+sp.h*.3,sp.w*.34+sp.h*.085,sp.rot!=null?rot:.52,.24*sp.d,col);
softEllipse(g,X,Y+1.5,sp.w*.82,sp.w*.32,0,.32*sp.d,col);
}
function tinyShadow(g,X,Y,sp,F){
g.fillStyle='rgba('+F.shadow+','+(.24*sp.d).toFixed(3)+')';
g.beginPath();g.ellipse(X+sp.h*LIGHT.x*.7,Y+1.2+sp.h*LIGHT.y*.7,
sp.w*.86+sp.h*.22,sp.w*.32+sp.h*.06,.3,0,TAU);g.fill();
}

/* ============================================================
   КАМЕНЬ · породы
   ============================================================ */
function stoneGrad(g,x,y,w,h,F,tone){
const base=tone<.5?F.stone:F.stone2;
const gr=g.createLinearGradient(x-w,y-h,x+w*.8,y+h);
gr.addColorStop(0,shade(base,.32));
gr.addColorStop(.40,shade(base,.08));
gr.addColorStop(.72,base);
gr.addColorStop(1,shade(base,-.42));
return gr;
}
function jitterPoly(g,X,Y,rx,ry,sd,n,amp){
g.beginPath();
for(let i=0;i<n;i++){
const a=i/n*TAU,j=1+(hs(sd,i+3)-.5)*amp;
const x=X+Math.cos(a)*rx*j,y=Y+Math.sin(a)*ry*j;
i?g.lineTo(x,y):g.moveTo(x,y);
}
g.closePath();
}
function lichen(g,X,Y,w,h,sd,n){
for(let i=0;i<n;i++){
const a=hs(sd,i+61)*TAU,d=w*(.2+hs(sd,i+71)*.6);
const x=X+Math.cos(a)*d,y=Y-h*.34+Math.sin(a)*d*.5;
g.fillStyle=i%2?'rgba(150,168,120,.22)':'rgba(198,206,180,.16)';
g.beginPath();g.ellipse(x,y,w*(.08+hs(sd,i+81)*.12),w*(.05+hs(sd,i+91)*.07),a,0,TAU);g.fill();
}
}
function cracks(g,X,Y,w,h,sd,n){
g.strokeStyle='rgba(18,20,18,.42)';g.lineWidth=.8;
for(let i=0;i<n;i++){
const a=hs(sd,i+31)*TAU;
const x0=X+Math.cos(a)*w*.45,y0=Y-h*.42+Math.sin(a)*h*.34;
g.beginPath();g.moveTo(x0,y0);
g.lineTo(x0+Math.cos(a+1.1)*w*.32,y0+Math.sin(a+1.1)*h*.26);
g.lineTo(x0+Math.cos(a+.4)*w*.5,y0+Math.sin(a+.4)*h*.44);
g.stroke();
}
}
function drawRock(g,p,X,Y,F){
const sd=p.seed,h=p.h||p.r*.7;
switch(p.kind){
case 'slab':{
const w=p.w,tilt=p.tilt||0;
g.save();g.translate(X,Y);g.rotate(tilt);
g.fillStyle=shade(F.stone2,-.44);
g.beginPath();g.moveTo(-w*.5,0);g.lineTo(w*.5,-h*.2);g.lineTo(w*.46,h*.5);g.lineTo(-w*.46,h*.62);g.closePath();g.fill();
g.fillStyle=stoneGrad(g,0,-h*.3,w*.5,h,F,p.tone);
g.beginPath();g.moveTo(-w*.5,-h*.5);g.lineTo(w*.5,-h*.8);g.lineTo(w*.5,-h*.2);g.lineTo(-w*.5,0);g.closePath();g.fill();
g.strokeStyle='rgba(16,20,18,.5)';g.lineWidth=.8;g.stroke();
g.strokeStyle='rgba(232,240,246,.22)';g.lineWidth=.7;
g.beginPath();g.moveTo(-w*.4,-h*.46);g.lineTo(w*.4,-h*.72);g.stroke();
lichen(g,0,-h*.2,w*.4,h*.5,sd,3);
g.restore();return;
}
case 'flatRock':{
const w=p.w;
g.save();g.translate(X,Y);g.rotate((p.ang||0)*.2);
g.fillStyle=shade(F.stone2,-.40);
jitterPoly(g,0,h*.30,w*.52,h*.42,sd+5,9,.22);g.fill();
g.fillStyle=stoneGrad(g,0,-h*.2,w*.5,h,F,p.tone);
jitterPoly(g,0,-h*.16,w*.5,h*.40,sd,9,.22);g.fill();
g.strokeStyle='rgba(16,20,18,.48)';g.lineWidth=.8;g.stroke();
cracks(g,0,-h*.1,w*.45,h*.5,sd,3);
lichen(g,0,-h*.2,w*.4,h*.4,sd+9,4);
g.restore();return;
}
case 'spire':case 'monolith':{
const w=p.w,lean=p.lean||0,mono=p.kind==='monolith';
g.save();g.translate(X,Y);
g.fillStyle=shade(F.stone2,-.46);
g.beginPath();g.moveTo(-w*.5,2);g.lineTo(w*.5,2);
g.lineTo(w*.34+lean*h,-h);g.lineTo(-w*.2+lean*h,-h*.94);g.closePath();g.fill();
const gr=g.createLinearGradient(-w*.5,0,w*.5,-h);
gr.addColorStop(0,shade(F.stone,-.24));gr.addColorStop(.5,F.stone);gr.addColorStop(1,shade(F.stone,.30));
g.fillStyle=gr;
g.beginPath();g.moveTo(-w*.46,0);g.lineTo(w*.16,0);
g.lineTo(w*.3+lean*h,-h);g.lineTo(-w*.18+lean*h,-h*.96);g.closePath();g.fill();
g.strokeStyle='rgba(14,18,16,.55)';g.lineWidth=.8;g.stroke();
if(mono){
g.fillStyle='rgba(236,244,250,.18)';
g.beginPath();g.moveTo(-w*.18+lean*h,-h*.96);g.lineTo(w*.3+lean*h,-h);g.lineTo(w*.22+lean*h,-h*.86);g.lineTo(-w*.12+lean*h,-h*.82);g.closePath();g.fill();
}
g.strokeStyle='rgba(20,24,22,.36)';g.lineWidth=.6;
for(let i=1;i<4;i++){const yy=-h*i/4;
g.beginPath();g.moveTo(-w*.4+lean*(-yy),yy);g.lineTo(w*.2+lean*(-yy),yy-h*.03);g.stroke();}
lichen(g,0,-h*.15,w*.5,h*.3,sd,3);
g.restore();return;
}
case 'crag':{
const r=p.r,n=p.peaks||4;
g.fillStyle=shade(F.stone2,-.42);
g.beginPath();g.ellipse(0,Y-X+X+h*.16,r*1.05,h*.24,0,0,TAU);g.fill();
for(let i=0;i<n;i++){
const f=(i/(n-1)-.5)*2;
const bx=X+f*r*.62;
const ph=h*(.55+hs(sd,i+7)*.55);
const pw=r*(.34+hs(sd,i+13)*.22);
g.fillStyle=shade(F.stone2,-.30);
g.beginPath();g.moveTo(bx-pw,Y+2);g.lineTo(bx+pw,Y+2);
g.lineTo(bx+pw*.22,Y-ph);g.closePath();g.fill();
g.fillStyle=stoneGrad(g,bx,Y-ph*.5,pw,ph,F,hs(sd,i+21));
g.beginPath();g.moveTo(bx-pw*.92,Y);g.lineTo(bx+pw*.18,Y);
g.lineTo(bx+pw*.2,Y-ph);g.closePath();g.fill();
g.strokeStyle='rgba(14,18,16,.5)';g.lineWidth=.7;g.stroke();
}
lichen(g,X,Y-h*.2,r,h*.4,sd,4);
return;
}
case 'cairn':{
const n=p.n||4;let yy=Y;
for(let i=0;i<n;i++){
const t=i/(n-1||1);
const rr=p.r*(1-t*.52),rh=rr*.62;
yy-=rh*.92;
const ox=(hs(sd,i+9)-.5)*p.r*.28;
g.fillStyle=shade(F.stone2,-.36);
g.beginPath();g.ellipse(X+ox,yy+rh*.42,rr*1.02,rh*.5,0,0,TAU);g.fill();
g.fillStyle=stoneGrad(g,X+ox,yy,rr,rh,F,hs(sd,i+17));
jitterPoly(g,X+ox,yy,rr,rh,sd+i*7,7,.20);g.fill();
g.strokeStyle='rgba(14,18,16,.5)';g.lineWidth=.7;g.stroke();
g.fillStyle='rgba(236,244,250,.16)';
g.beginPath();g.ellipse(X+ox-rr*.28,yy-rh*.34,rr*.34,rh*.2,-.3,0,TAU);g.fill();
}
lichen(g,X,Y-h*.4,p.r,h*.4,sd,3);
return;
}
case 'arch':{
const r=p.r,legW=r*.30;
g.save();g.translate(X,Y);g.rotate((p.ang||0)*.18);
g.fillStyle=shade(F.stone2,-.40);
g.beginPath();g.roundRect(-r-legW*.2,-h,legW*1.15,h+2,3);g.fill();
g.beginPath();g.roundRect(r-legW*.95,-h,legW*1.15,h+2,3);g.fill();
g.fillStyle=stoneGrad(g,0,-h*.5,r,h,F,p.tone);
g.beginPath();g.roundRect(-r-legW*.3,-h,legW,h,3);g.fill();
g.beginPath();g.roundRect(r-legW*.7,-h,legW,h,3);g.fill();
g.beginPath();g.moveTo(-r-legW*.3,-h*.86);
g.quadraticCurveTo(0,-h*1.32,r+legW*.3,-h*.86);
g.lineTo(r+legW*.3,-h*.62);
g.quadraticCurveTo(0,-h*1.02,-r-legW*.3,-h*.62);
g.closePath();g.fill();
g.strokeStyle='rgba(14,18,16,.52)';g.lineWidth=.8;g.stroke();
g.strokeStyle='rgba(236,244,250,.2)';g.lineWidth=.7;
g.beginPath();g.moveTo(-r*.8,-h*.94);g.quadraticCurveTo(0,-h*1.24,r*.8,-h*.94);g.stroke();
lichen(g,0,-h*.6,r,h*.4,sd,4);
g.restore();return;
}
case 'cluster':{
const n=p.n||4;
for(let i=0;i<n;i++){
const a=hs(sd,i+11)*TAU,d=p.r*(.3+hs(sd,i+23)*.8);
const rr=p.r*(.42+hs(sd,i+37)*.42),hh=rr*(.6+hs(sd,i+51)*.4);
const cx=X+Math.cos(a)*d,cy=Y+Math.sin(a)*d*.6;
jitterPoly(g,cx,cy,rr,hh,sd+i*7,6,.24);
g.fillStyle=stoneGrad(g,cx,cy,rr,hh,F,hs(sd,i+67));g.fill();
g.strokeStyle='rgba(16,20,18,.45)';g.lineWidth=.6;g.stroke();
g.fillStyle='rgba(236,244,250,.14)';
g.beginPath();g.ellipse(cx-rr*.26,cy-hh*.32,rr*.3,hh*.18,-.3,0,TAU);g.fill();
}
lichen(g,X,Y,p.r*1.2,p.h,sd,3);
return;
}
case 'pebbles':{
const n=p.n||10;
for(let i=0;i<n;i++){
const a=hs(sd,i+5)*TAU,d=p.r*hs(sd,i+15);
const rr=p.r*(.12+hs(sd,i+25)*.16);
const cx=X+Math.cos(a)*d,cy=Y+Math.sin(a)*d*.6;
g.fillStyle=stoneGrad(g,cx,cy,rr,rr*.7,F,hs(sd,i+35));
jitterPoly(g,cx,cy,rr,rr*.7,sd+i*3,6,.3);g.fill();
g.strokeStyle='rgba(16,20,18,.35)';g.lineWidth=.5;g.stroke();
}
return;
}
case 'splitRock':{
const r=p.r,gap=p.gap||.2,ang=p.ang||0;
g.save();g.translate(X,Y);g.rotate(ang*.12);
for(const s of[-1,1]){
g.save();g.translate(s*r*gap*.5,0);
jitterPoly(g,0,-h*.18,r*(1-gap*.4),h*.82,sd+(s>0?9:0),8,.22);
g.fillStyle=stoneGrad(g,0,-h*.3,r,h,F,p.tone+(s>0?.1:-.1));g.fill();
g.strokeStyle='rgba(14,18,16,.55)';g.lineWidth=.9;g.stroke();
g.restore();
}
g.strokeStyle='rgba(10,12,10,.6)';g.lineWidth=Math.max(1.4,r*gap*.5);
g.beginPath();g.moveTo(0,-h*.9);g.lineTo(r*.06,h*.4);g.stroke();
cracks(g,0,-h*.2,r,h,sd,2);
if(p.tone>.5)lichen(g,0,-h*.3,r,h,sd,3);
g.restore();return;
}
case 'mossStone':{
const r=p.r;
jitterPoly(g,X,Y,r,h,sd,7,.22);
g.fillStyle=stoneGrad(g,X,Y,r,h,F,p.tone);g.fill();
g.strokeStyle='rgba(16,20,18,.45)';g.lineWidth=.7;g.stroke();
g.fillStyle=F.leaf;g.globalAlpha=.6;
g.beginPath();g.ellipse(X-r*.1,Y-h*.6,r*.78,h*.42,-.12,0,TAU);g.fill();
g.globalAlpha=.35;g.fillStyle=F.lit;
g.beginPath();g.ellipse(X-r*.3,Y-h*.78,r*.4,h*.2,-.2,0,TAU);g.fill();
g.globalAlpha=1;return;
}
default:{
const r=p.r;
jitterPoly(g,X,Y,r,h,sd,8,.26);
g.fillStyle=stoneGrad(g,X,Y,r,h,F,p.tone);g.fill();
g.strokeStyle='rgba(14,18,16,.55)';g.lineWidth=.9;g.stroke();
cracks(g,X,Y,r,h,sd,2);
g.fillStyle='rgba(236,244,250,.2)';
g.beginPath();g.ellipse(X-r*.3,Y-h*.5,r*.36,h*.24,-.35,0,TAU);g.fill();
if(p.mossy){
g.fillStyle=F.leaf;g.globalAlpha=.5;
g.beginPath();g.ellipse(X-r*.16,Y-h*.66,r*.5,h*.26,-.2,0,TAU);g.fill();
g.globalAlpha=1;
}
lichen(g,X,Y,r,h,sd,3);
}
}
}

/* ============================================================
   ФЛОРА · отрисовка
   ============================================================ */
const floraCache=new Map();
const swayOf=p=>reduceMotion?0:Math.sin(tm*1.05+(p.sway||0))*.05;

const PAL={volcano:['#1c1416','#3a2628','#7a3424','#4a4246'],snow:['#2b5560','#4d7f86','#a9ccd4','#e6eef3'],
swamp:['#2c3f22','#4d6330','#8a9a4a','#5e6a3c'],ruins:['#14522f','#237a3e','#62b84e','#6f9c45'],
sand:['#3f7d22','#62a62c','#9ccf3f','#93c23e'],rock:['#173d38','#235a4c','#477f66','#7d8a80'],
coral:['#177a64','#24a883','#6fe0b0','#c9dc86'],trash:['#5c5a22','#84802c','#b9a843','#a68d5a'],
spider:['#2b2438','#453a58','#6a5a82','#55604f']};
const SHORE={volcano:['#2f2a2e',.92],snow:['#cfe4ee',.90],swamp:['#7d6b48',.92],ruins:['#e3cf9c',.91],sand:['#f1dfa6',.91],rock:['#aeb4b2',.93],coral:['#ffe6d2',.80],trash:['#c7b48c',.90],spider:['#9a9078',.91]};
const PATCH={volcano:['rgba(255,100,30,.2)','rgba(20,12,14,.42)'],snow:['rgba(255,255,255,.7)','rgba(150,185,210,.35)'],
swamp:['rgba(150,150,70,.3)','rgba(40,45,20,.4)'],ruins:['rgba(215,200,140,.3)','rgba(20,80,40,.28)'],rock:['rgba(190,198,196,.5)','rgba(40,70,58,.3)'],coral:['rgba(255,236,190,.45)','rgba(40,170,120,.2)'],
trash:['rgba(112,78,40,.34)','rgba(196,190,170,.3)']};
const SPR=new Map();
function sprite(bio,kind,v){
const key=bio+kind+v;let cn=SPR.get(key);if(cn)return cn;
cn=document.createElement('canvas');cn.width=cn.height=256;
const c=cn.getContext('2d'),[dk,md,lt]=PAL[bio]||PAL.sand;
const blob=(x,y,r,col)=>{c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,TAU);c.fill()};
if(kind==='palmTree'){
c.translate(128,128);
for(let i=0;i<8;i++){
c.save();c.rotate(i/8*TAU+v*.4);
for(const[col,k]of[[dk,1],[i%2?md:lt,-.55]]){
c.fillStyle=col;c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(58,-42,120,14);c.quadraticCurveTo(62,-10*k,0,0);c.fill();
}
c.restore();
}
blob(0,0,13,'#8a6a2c');
}else if(kind==='pine'){
const tri=(col,pts)=>{c.fillStyle=col;c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.fill()};
for(let i=0;i<4;i++){
const y=240-i*48,w=112-i*20,top=y-92+i*4;
tri(dk,[[128,top],[128+w,y],[128+w*.5,y-12],[128,y+10],[128-w*.5,y-12],[128-w,y]]);
tri(md,[[128,top],[128,y-8],[128-w*.5,y-22],[128-w*.88,y-8]]);
tri(lt,[[128,top],[128-w*.3,y-40],[128-w*.08,y-36]]);
}
}else{
const pts=[[128,128,70]];
for(let i=0;i<11;i++){const a=i/11*TAU+v;pts.push([128+Math.cos(a)*(62+hs(v,i)*14),128+Math.sin(a)*(58+hs(v,i+20)*12),34+hs(v,i+40)*12])}
for(const[x,y,r]of pts)blob(x,y+7,r+3,dk);
for(const[x,y,r]of pts)blob(x-4,y-5,r*.88,md);
for(let i=0;i<26;i++){
const a=hs(v+3,i)*TAU,d=Math.sqrt(hs(v+5,i))*68,x=110+Math.cos(a)*d,y=104+Math.sin(a)*d*.85;
blob(x,y,12+hs(v,i+60)*8,md);blob(x-3,y-4,8+hs(v,i+80)*5,lt);
}
if(bio==='snow'){
if(kind==='pine')for(let i=0;i<4;i++){const y=240-i*48,w=112-i*20,top=y-88+i*4;
c.fillStyle='#f4fbff';c.beginPath();c.moveTo(128,top);c.lineTo(128+w*.55,y-38);c.lineTo(128+w*.2,y-44);c.lineTo(128,y-32);c.lineTo(128-w*.25,y-46);c.lineTo(128-w*.55,y-36);c.fill()}
else{blob(108,88,34,'#f4fbff');blob(148,82,28,'#f4fbff');blob(82,116,20,'#f4fbff')}
}
if(bio==='swamp'&&kind!=='palmTree'){
c.strokeStyle=md;c.lineWidth=7;c.lineCap='round';
for(let i=0;i<9;i++){const x=52+i*19;c.beginPath();c.moveTo(x,150);c.quadraticCurveTo(x+9,190,x-3,214+hs(v,i)*32);c.stroke()}
}
if(bio==='ruins'&&kind!=='palmTree'){
for(let i=0;i<12;i++)blob(70+hs(v,i)*116,80+hs(v,i+30)*100,6,i%3?'#b7e06a':'#ff8fa8');
}
if(bio==='volcano')for(let i=0;i<14;i++)blob(66+hs(v,i)*124,70+hs(v,i+30)*110,3+hs(v,i+60)*4,i%2?'#ff7a1f':'#ffc94a');
if(bio==='spider'){
c.strokeStyle='rgba(232,236,244,.42)';c.lineWidth=2;
const ox=92+v*30,oy=96;c.beginPath();
for(let i=0;i<7;i++){const a=i/7*TAU;c.moveTo(ox,oy);c.lineTo(ox+Math.cos(a)*52,oy+Math.sin(a)*52)}
for(const r of[17,32,46])for(let i=0;i<=7;i++){const a=i/7*TAU,x=ox+Math.cos(a)*r,y=oy+Math.sin(a)*r;i?c.lineTo(x,y):c.moveTo(x,y)}
c.stroke();
}
}
SPR.set(key,cn);return cn;
}
const CLIFF=[
[[-100,0],[-92,110],[-70,172],[-15,180],[45,176],[80,160],[94,80],[100,0]],
[[-100,0],[-70,70],[-42,96],[-8,190],[22,128],[48,112],[76,52],[100,0]],
[[-100,0],[-78,120],[-48,184],[-18,92],[10,104],[46,150],[82,96],[100,0]],
[[-100,0],[-90,66],[-58,116],[-8,138],[44,122],[84,76],[100,0]],
[[-90,0],[-54,62],[-28,124],[30,192],[46,178],[44,110],[68,54],[100,0]]
];
function cliffSprite(bio,shape,v,F){
const key='cl'+bio+shape+v;let cn=SPR.get(key);if(cn)return cn;
cn=document.createElement('canvas');cn.width=cn.height=256;
const c=cn.getContext('2d');
const pts=CLIFF[shape].map(([x,y],i)=>y?[128+x+(hs(v+shape,i)-.5)*18,220-y+(hs(v+shape,i+9)-.5)*16]:[128+x,220]);
const path=()=>{c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.quadraticCurveTo(128,252,pts[0][0],220);c.closePath()};
path();c.fillStyle=F.stone;c.fill();
c.save();path();c.clip();
const top=pts.reduce((a,b)=>b[1]<a[1]?b:a),mid=128+(hs(v,shape)-.5)*40;
c.fillStyle=shade(F.stone,-.25);c.beginPath();c.moveTo(top[0],top[1]);c.lineTo(mid+18,150);c.lineTo(mid,256);c.lineTo(256,256);c.lineTo(256,0);c.fill();
c.fillStyle=shade(F.stone,.2);c.beginPath();c.moveTo(top[0],top[1]);c.lineTo(top[0]-46,top[1]+52);c.lineTo(mid-30,128);c.lineTo(mid+6,110);c.fill();
c.strokeStyle='rgba(20,26,24,.35)';c.lineWidth=2.5;
for(let i=0;i<6;i++){
let x=50+hs(v+i,shape+3)*156,y=60+hs(v+i,shape+5)*120;
c.beginPath();c.moveTo(x,y);for(let j=0;j<3;j++){x+=(hs(i,j+v)-.5)*26;y+=14+hs(j,i)*14;c.lineTo(x,y)}c.stroke();
}
c.fillStyle=F.leaf;c.globalAlpha=.85;
for(let i=1;i<pts.length-1;i++)if(hs(v+i,shape)>.4){c.beginPath();c.ellipse(pts[i][0],pts[i][1]+6,22+hs(i,v)*16,9,0,0,TAU);c.fill()}
for(let i=0;i<5;i++){c.beginPath();c.ellipse(40+i*44,226+hs(i,v)*8,20+hs(v,i)*16,11,0,0,TAU);c.fill()}
c.restore();
path();c.strokeStyle=shade(F.stone,-.45);c.lineWidth=3;c.stroke();
SPR.set(key,cn);return cn;
}
const TALL=new Set(['crag','spire','column','idol','ice']);
const isCliff=p=>p.big&&TALL.has(p.kind);
function decoSprite(kind,v){
const key='dc'+kind+v;let cn=SPR.get(key);if(cn)return cn;
cn=document.createElement('canvas');cn.width=cn.height=256;
const c=cn.getContext('2d');
const poly=(col,pts)=>{c.fillStyle=col;c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fill()};
if(kind==='ice'){
const t=30+v*14;
poly('#7fc4e0',[[40,220],[66,90],[128+v*12,t],[196,100],[216,220]]);
poly('#b9e6f5',[[40,220],[66,90],[128+v*12,t],[116,220]]);
poly('#eefbff',[[76,110],[128+v*12,t+10],[100,180]]);
}else if(kind==='column'){
const t=v?50+v*16:30;
poly('#8f8a74',[[52,220],[64,t+20],[104,t],[140,t+26],[192,t+8],[204,220]]);
poly('#bcb69b',[[52,220],[64,t+20],[104,t],[108,220]]);
c.fillStyle='#77725e';for(let x=88;x<190;x+=32)c.fillRect(x,t+34,7,180-t);
poly('#a8a38c',[[34,232],[40,204],[216,204],[222,232]]);
poly('#3f8a3a',[[64,t+24],[104,t],[120,t+30],[96,t+70],[88,t+34]]);
}else{
poly('#8f8a74',[[44,226],[52,70],[84,34],[172,34],[204,70],[212,226]]);
poly('#bcb69b',[[44,226],[52,70],[84,34],[112,34],[100,226]]);
poly('#4a4638',[[70,88],[114,96],[108,116],[76,110]]);poly('#4a4638',[[186,88],[142,96],[148,116],[180,110]]);
poly('#a8a38c',[[118,96],[140,96],[152,158],[106,158]]);
poly('#4a4638',[[84,178],[172,178],[160,196],[96,196]]);
poly('#3f8a3a',[[52,70],[84,34],[150,34],[120,56],[74,62],[64,120]]);
}
SPR.set(key,cn);return cn;
}
function drawFlat(g,p,X,Y){
const r=p.r,oval=(col,dx,dy,k)=>{g.fillStyle=col;g.beginPath();g.ellipse(X+dx,Y+dy,r*k,r*k*.6,0,0,TAU);g.fill()};
if(p.kind==='lava'){
oval('#1d1618',0,0,1.15);oval('#c8381a',0,0,.95);oval('#ff7a1f',-r*.08,0,.68);
oval('#ffc94a',r*.15*Math.sin(tm+p.seed),0,.28);
}else if(p.kind==='pool'){
oval('#4a4a2c',0,0,1.12);oval('#3d6458',0,0,1);oval('#5f8a78',-r*.2,-r*.08,.5);
oval('#8fbf4a',r*.35,r*.12,.16);oval('#8fbf4a',-r*.3,r*.22,.12);
}else if(p.kind==='drift'){
oval('rgba(150,185,210,.55)',r*.12,r*.1,1);oval('#f7fbfd',0,0,.92);
}else{
oval('#8f8a70',0,0,1.3);oval('#b5ae8e',0,-3,1.22);
g.strokeStyle='rgba(70,66,50,.4)';g.lineWidth=2;
for(const k of[.45,.85]){g.beginPath();g.ellipse(X,Y-3,r*k,r*k*.6,0,0,TAU);g.stroke()}
}
}
function drawCliff(g,p,X,Y,F){
const bio=Object.keys(PAL).find(b=>biomeOf(b).flora===F)||'rock';
const w=256*p.r/100,h=256*p.h/190,v=(p.seed|0)%3;
const img=p.kind==='crag'||p.kind==='spire'?cliffSprite(bio,p.shape|0,v,F):decoSprite(p.kind,v);
g.drawImage(img,X-w/2,Y-h*220/256,w,h);
}
function bakeGround(isl){
const P=PAL[isl.bio]||PAL.sand,R=isl.r,px=quality==='low'?640:1024,k=px/(2*R*1.12);
const mk=()=>{const n=document.createElement('canvas');n.width=n.height=px;const x=n.getContext('2d');x.translate(px/2,px/2);x.scale(k,k);return[n,x]};
const[cn,c]=mk();
c.fillStyle=P[3];c.fillRect(-R*1.2,-R*1.2,R*2.4,R*2.4);
for(let i=0;i<40;i++){
const a=hs(isl.seed,200+i)*TAU,d=R*Math.sqrt(hs(isl.seed,300+i))*.9,x=Math.cos(a)*d,y=Math.sin(a)*d*ISL_SQUASH,r=R*(.1+hs(isl.seed,400+i)*.14);
const gr=c.createRadialGradient(x,y,0,x,y,r);
gr.addColorStop(0,(PATCH[isl.bio]||['rgba(255,240,110,.16)','rgba(40,110,30,.13)'])[i%2]);
if(PATCH[isl.bio])gr.addColorStop(.7,PATCH[isl.bio][i%2]);gr.addColorStop(1,'rgba(0,0,0,0)');
c.fillStyle=gr;c.fillRect(x-r,y-r,r*2,r*2);
}
const[sn,h]=mk();h.fillStyle='#14401c';
const oval=(x,y,rx,ry)=>{h.beginPath();h.ellipse(x,y,rx,ry,0,0,TAU);h.fill()};
for(const p of islandProps(isl)){
if(p.trunk){oval(p.ox+p.h*.3,p.oy+p.h*.1,p.w*.75,p.w*.42);oval(p.ox+p.h*.1,p.oy+p.h*.03,p.w*.3,p.w*.17)}
else if(isCliff(p))oval(p.ox+p.h*.25,p.oy+p.h*.06,p.r+p.h*.18,p.r*.55);
else if(p.r&&p.kind!=='web'&&!p.flat)oval(p.ox+p.r*.45,p.oy+p.r*.15,p.r*1.15,p.r*.55);
}
c.setTransform(1,0,0,1,0,0);c.globalAlpha=.34;c.drawImage(sn,0,0);c.globalAlpha=1;
return cn;
}
function groundOf(isl){
let e=floraCache.get(isl.id);
if(e&&e.r===isl.r&&e.q===quality)return e;
e={r:isl.r,q:quality,bake:bakeGround(isl)};
floraCache.set(isl.id,e);
return e;
}
function islandPath(g,isl,cx,cy,scale){
const N=64;
g.beginPath();
for(let i=0;i<=N;i++){
const a=i/N*TAU,rr=islR(isl,a)*scale;
const x=cx+Math.cos(a)*rr,y=cy+Math.sin(a)*rr*ISL_SQUASH;
i?g.lineTo(x,y):g.moveTo(x,y);
}
g.closePath();
}
function drawBase(g,p,X,Y,F,q){
if(p.flat){drawFlat(g,p,X,Y);return}
if(isCliff(p)){drawCliff(g,p,X,Y,F);return}
if(p.kind==='bush')return;
const sw=swayOf(p);
switch(p.kind){
case 'grass':{
const r=p.r,s=sw*r;
g.strokeStyle=p.tone<.4?F.deep:p.tone<.8?F.leaf:F.lit;
g.lineWidth=Math.max(1,r*.17);g.lineCap='round';
const n=3+(p.tone*3|0);
g.beginPath();
for(let i=0;i<n;i++){const o=(i-(n-1)/2)*r*.34;
g.moveTo(X+o,Y);g.quadraticCurveTo(X+o+s*.5,Y-r*.7,X+o+s+o*.4,Y-r*(1.1+p.tone*.5));}
g.stroke();return;
}
case 'flower':{
const r=p.r,s=sw*r;
g.strokeStyle=F.deep;g.lineWidth=Math.max(1,r*.22);g.lineCap='round';
g.beginPath();g.moveTo(X,Y);g.quadraticCurveTo(X+s*.5,Y-r*1.2,X+s,Y-r*2.1);g.stroke();
const col=p.pick<.4?F.accent:p.pick<.75?F.accent2:'#fff4e0';
g.fillStyle=col;const hx=X+s,hy=Y-r*2.1;
for(let i=0;i<5;i++){const a=i/5*TAU+p.seed;
g.beginPath();g.ellipse(hx+Math.cos(a)*r*.5,hy+Math.sin(a)*r*.5,r*.42,r*.3,a,0,TAU);g.fill();}
g.fillStyle='#ffe9a8';g.beginPath();g.arc(hx,hy,r*.3,0,TAU);g.fill();return;
}
case 'scree':{
const r=p.r;
for(let i=0;i<4;i++){
const a=hs(p.seed,i)*TAU,d=r*hs(p.seed,i+9),rr=r*(.3+hs(p.seed,i+17)*.4);
g.fillStyle=stoneGrad(g,X,Y,r,r*.7,F,p.tone);
g.beginPath();g.ellipse(X+Math.cos(a)*d,Y+Math.sin(a)*d*.6,rr,rr*.7,a,0,TAU);g.fill();
g.strokeStyle='rgba(16,20,18,.32)';g.lineWidth=.5;g.stroke();
}
return;
}
case 'shroom':{
const r=p.r,cap=p.pick<.5?F.accent2:p.pick<.8?'#e8dcc6':F.accent;
g.fillStyle='#e6dcc6';g.fillRect(X-r*.22,Y-r*1.3,r*.44,r*1.3);
g.fillStyle=cap;g.beginPath();g.ellipse(X,Y-r*1.3,r,r*.72,0,Math.PI,0);g.fill();
g.fillStyle='rgba(255,255,255,.35)';
g.beginPath();g.ellipse(X-r*.3,Y-r*1.5,r*.24,r*.14,0,0,TAU);g.fill();return;
}
case 'bone':{
const r=p.r;
g.save();g.translate(X,Y);g.rotate(p.ang*.4);
g.fillStyle='#ddd6c4';
g.beginPath();g.roundRect(-r,-r*.16,r*2,r*.32,r*.16);g.fill();
g.beginPath();g.arc(-r,0,r*.28,0,TAU);g.arc(r,0,r*.28,0,TAU);g.fill();
g.fillStyle='rgba(120,112,96,.4)';
g.beginPath();g.roundRect(-r*.6,-r*.05,r*1.2,r*.1,r*.05);g.fill();
g.restore();return;
}
case 'log':{
const L=p.len,w=p.w;
g.save();g.translate(X,Y);g.rotate(p.ang*.35);
const gr=g.createLinearGradient(0,-w,0,w);
gr.addColorStop(0,shade(F.trunk,.20));gr.addColorStop(1,shade(F.trunk,-.36));
g.fillStyle=gr;g.beginPath();g.roundRect(-L/2,-w/2,L,w,w*.45);g.fill();
g.strokeStyle='rgba(20,14,8,.5)';g.lineWidth=.8;g.stroke();
g.fillStyle=shade(F.trunk,.32);g.beginPath();g.ellipse(-L/2,0,w*.24,w*.5,0,0,TAU);g.fill();
g.strokeStyle=shade(F.trunk,-.42);g.lineWidth=Math.max(.6,w*.08);
g.beginPath();g.moveTo(-L*.3,-w*.1);g.lineTo(L*.34,-w*.16);g.stroke();
g.fillStyle=F.leaf;g.globalAlpha=.5;
g.beginPath();g.ellipse(L*.1,-w*.4,L*.24,w*.24,0,0,TAU);g.fill();g.globalAlpha=1;
g.restore();return;
}
case 'stump':{
const r=p.r;
g.fillStyle=shade(F.trunk,-.28);g.fillRect(X-r*.8,Y-r*.9,r*1.6,r*.95);
g.fillStyle=shade(F.trunk,.22);g.beginPath();g.ellipse(X,Y-r*.9,r*.8,r*.34,0,0,TAU);g.fill();
g.strokeStyle=shade(F.trunk,-.38);g.lineWidth=Math.max(.7,r*.08);
g.beginPath();g.ellipse(X,Y-r*.9,r*.5,r*.2,0,0,TAU);g.stroke();
g.fillStyle=F.leaf;g.globalAlpha=.5;
g.beginPath();g.ellipse(X-r*.5,Y-r*.2,r*.4,r*.2,0,0,TAU);g.fill();g.globalAlpha=1;return;
}
case 'boulder':case 'splitRock':case 'slab':case 'spire':case 'monolith':
case 'crag':case 'cairn':case 'arch':case 'cluster':case 'mossStone':
case 'flatRock':case 'pebbles':{
drawRock(g,p,X,Y,F);return;
}
case 'coralHead':{
const r=p.r;
g.fillStyle=shade(F.stone2,-.22);
g.beginPath();g.ellipse(X,Y,r*.8,r*.42,0,0,TAU);g.fill();
return;
}
case 'trashPile':{
const r=p.r;
g.fillStyle='#6b5a44';
g.beginPath();g.ellipse(X,Y,r*.9,r*.45,0,0,TAU);g.fill();
return;
}
case 'bush':{
const r=p.r;
g.fillStyle=F.deep;
g.beginPath();g.ellipse(X,Y-r*.2,r*.94,r*.62,0,0,TAU);g.fill();
return;
}
case 'shrub':{
const r=p.r;
g.strokeStyle=shade(F.trunk,-.1);g.lineWidth=Math.max(1,r*.12);g.lineCap='round';
g.beginPath();
for(let i=0;i<4;i++){const a=-Math.PI/2+(i-1.5)*.4;
g.moveTo(X,Y);g.lineTo(X+Math.cos(a)*r*.6,Y+Math.sin(a)*r*.7);}
g.stroke();return;
}
case 'fern':{
const r=p.r;
g.fillStyle=F.deep;g.globalAlpha=.6;
g.beginPath();g.ellipse(X,Y,r*.3,r*.18,0,0,TAU);g.fill();g.globalAlpha=1;
return;
}
case 'cocoon':{
const r=p.r,s=sw*r;
g.strokeStyle='rgba(226,232,238,.3)';g.lineWidth=Math.max(.6,r*.1);
g.beginPath();g.moveTo(X,Y-r*3.4);g.lineTo(X+s,Y-r*1.2);g.stroke();
return;
}
case 'tree':case 'pine':case 'palmTree':case 'deadTree':{
const h=p.h,w=p.w,s=sw*h*.16,trunk=p.trunk||Math.max(7,h*.105);
if(p.kind==='palmTree'){
g.strokeStyle=shade(F.trunk,-.1);g.lineCap='round';g.lineWidth=Math.max(2.4,trunk*.62);
g.beginPath();g.moveTo(X,Y);
g.quadraticCurveTo(X+p.lean*h*.6+s*.4,Y-h*.55,X+p.lean*h+s,Y-h*.88);g.stroke();
g.strokeStyle='rgba(60,40,20,.35)';g.lineWidth=Math.max(.7,h*.014);
for(let i=1;i<6;i++){const t2=i/6;
const bx=X+(p.lean*h+s)*t2*t2,by=Y-h*.88*t2;
g.beginPath();g.moveTo(bx-h*.03,by);g.lineTo(bx+h*.03,by-h*.01);g.stroke();}
return;
}
const tg=g.createLinearGradient(X-trunk*.6,0,X+trunk*.6,0);
tg.addColorStop(0,shade(F.trunk,-.34));
tg.addColorStop(.42,F.trunk);
tg.addColorStop(1,shade(F.trunk,.20));
g.strokeStyle=tg;g.lineCap='round';
g.lineWidth=trunk*(p.kind==='pine'?.62:.86);
g.beginPath();g.moveTo(X,Y);
g.quadraticCurveTo(X+p.lean*h*.4+s*.3,Y-h*.45,X+p.lean*h+s,Y-h*(p.kind==='pine'?.3:.62));g.stroke();
g.strokeStyle='rgba(24,16,10,.32)';g.lineWidth=Math.max(.6,trunk*.12);
for(let i=1;i<4;i++){
const t2=i/4,bx=X+(p.lean*h+s)*t2*t2,by=Y-h*.6*t2;
g.beginPath();g.moveTo(bx-trunk*.22,by);g.lineTo(bx+trunk*.18,by-h*.02);g.stroke();
}
if(p.kind==='tree'||p.kind==='deadTree'){
g.strokeStyle=shade(F.trunk,-.12);g.lineWidth=Math.max(1.2,trunk*.36);
g.beginPath();
g.moveTo(X+p.lean*h*.5+s*.5,Y-h*.42);g.lineTo(X+p.lean*h+s-w*.26,Y-h*.6);
g.moveTo(X+p.lean*h*.6+s*.6,Y-h*.5);g.lineTo(X+p.lean*h+s+w*.28,Y-h*.66);
g.stroke();
}
return;
}
}
}
function drawTop(g,p,X,Y,F,q,alpha){
const sw=swayOf(p);
g.save();
g.globalAlpha=alpha;
if(isCliff(p)){drawCliff(g,p,X,Y,F);g.restore();return}
if(p.kind==='tree'||p.kind==='pine'||p.kind==='palmTree'||p.kind==='bush'){
const bush=p.kind==='bush',palm=p.kind==='palmTree';
const bio=Object.keys(PAL).find(b=>biomeOf(b).flora===F)||'sand';
const R=bush?p.r*1.5:p.w*(palm?.95:.85),sw=bush||reduceMotion?0:Math.sin(tm*.9+p.sway)*2.5;
const ry=p.kind==='pine'?R*1.25:R*(palm?.8:.95);
const Y0=bush?Y-p.r*.6:Y-p.h*(palm?.88:.7);
g.drawImage(sprite(bio,bush?'tree':p.kind,(p.seed|0)%3),X-R+sw+(palm?p.lean*p.h:0),Y0-ry,R*2,ry*2);
g.restore();return;
}
switch(p.kind){
case 'bush':{
const r=p.r,s=sw*r*.6;
const n=4+(p.tone*3|0);
for(let i=0;i<n;i++){
const a=i/n*TAU+p.tone*3;
const bx=X+Math.cos(a)*r*.5+s,by=Y-r*.5+Math.sin(a)*r*.3;
const rr=r*(.52+hs(p.seed,i)*.36);
g.fillStyle=i%2?F.deep:F.leaf;
g.beginPath();g.ellipse(bx,by,rr,rr*.86,0,0,TAU);g.fill();
}
g.fillStyle=F.lit;g.globalAlpha=alpha*.5;
g.beginPath();g.ellipse(X-r*.24+s,Y-r*.94,r*.48,r*.3,-.3,0,TAU);g.fill();
g.globalAlpha=alpha;
if(p.berry&&q>.6){
g.fillStyle=F.accent2;
for(let i=0;i<4;i++){const a=hs(p.seed,i+31)*TAU,d=r*.7;
g.beginPath();g.arc(X+Math.cos(a)*d,Y-r*.6+Math.sin(a)*d*.6,Math.max(1,r*.13),0,TAU);g.fill();}
}
break;
}
case 'shrub':{
const r=p.r,s=sw*r;
g.strokeStyle=shade(F.trunk,.05);g.lineWidth=Math.max(1,r*.1);g.lineCap='round';
g.beginPath();
for(let i=0;i<6;i++){const a=-Math.PI/2+(i-2.5)*.34;
g.moveTo(X,Y-r*.2);
g.quadraticCurveTo(X+Math.cos(a)*r*.5+s*.5,Y-r*.7,
X+Math.cos(a)*r+s,Y-r*(.9+hs(p.seed,i)*.5));}
g.stroke();
g.fillStyle=p.tone<.5?F.leaf:F.lit;
for(let i=0;i<7;i++){
const a=-Math.PI/2+(hs(p.seed,i+9)-.5)*1.9;
const d=r*(.6+hs(p.seed,i+17)*.6);
g.globalAlpha=alpha*.85;
g.beginPath();g.ellipse(X+Math.cos(a)*d+s,Y-r*.6+Math.sin(a)*d*.8,r*.2,r*.13,a,0,TAU);g.fill();
}
break;
}
case 'fern':{
const r=p.r,s=sw;
g.lineCap='round';
const n=5+(p.tone*3|0);
for(let i=0;i<n;i++){
const a=-Math.PI/2+(i-(n-1)/2)*.42+s;
const L=r*(1.5+p.tone*.9);
const ex=X+Math.cos(a)*L,ey=Y+Math.sin(a)*L;
g.strokeStyle=i%2?F.leaf:F.deep;g.lineWidth=Math.max(1,r*.2);
g.beginPath();g.moveTo(X,Y);g.quadraticCurveTo(X+Math.cos(a)*L*.5,Y+Math.sin(a)*L*.75,ex,ey);g.stroke();
if(q>.6){
g.strokeStyle=F.lit;g.lineWidth=Math.max(.7,r*.1);
g.beginPath();
for(let t2=.3;t2<.95;t2+=.22){
const bx=X+(ex-X)*t2,by=Y+(ey-Y)*t2*t2;
g.moveTo(bx,by);g.lineTo(bx+Math.cos(a+1.2)*r*.34,by+Math.sin(a+1.2)*r*.34);
g.moveTo(bx,by);g.lineTo(bx+Math.cos(a-1.2)*r*.34,by+Math.sin(a-1.2)*r*.34);
}
g.stroke();
}
}
break;
}
case 'reed':{
const r=p.r,s=sw*r*1.5;
g.strokeStyle=p.tone<.5?F.leaf:F.lit;g.lineWidth=Math.max(1,r*.14);g.lineCap='round';
for(let i=0;i<4;i++){
const o=(i-1.5)*r*.28;
g.beginPath();g.moveTo(X+o,Y);
g.quadraticCurveTo(X+o+s*.6,Y-r*1.6,X+o+s,Y-r*(2.6+i*.35));g.stroke();
}
g.fillStyle=F.deep;
g.beginPath();g.ellipse(X+s,Y-r*3.4,r*.2,r*.6,0,0,TAU);g.fill();
break;
}
case 'tree':{
const h=p.h,w=p.w,s=sw*h*.16,tx=X+p.lean*h+s;
const n=p.layers;
for(let i=0;i<n;i++){
const a=i/n*TAU+p.tone*4;
const bx=tx+Math.cos(a)*w*.4,by=Y-h*.78+Math.sin(a)*w*.24;
const rr=w*(.42+hs(p.seed,i)*.26);
g.fillStyle=i%2?F.deep:F.leaf;
g.beginPath();g.ellipse(bx,by,rr,rr*.84,0,0,TAU);g.fill();
}
g.fillStyle=F.lit;g.globalAlpha=alpha*.5;
g.beginPath();g.ellipse(tx-w*.22,Y-h*.95,w*.42,w*.28,-.3,0,TAU);g.fill();
break;
}
case 'pine':{
const h=p.h,w=p.w,s=sw*h*.1,tx=X+p.lean*h+s;
for(let i=0;i<4;i++){
const t2=i/4,yy=Y-h*.24-t2*h*.72,ww=w*(1-t2*.6);
g.fillStyle=i%2?F.deep:F.leaf;
g.beginPath();g.moveTo(tx+s*t2,yy-h*.34);
g.lineTo(tx+ww*.5+s*t2,yy);g.lineTo(tx-ww*.5+s*t2,yy);g.closePath();g.fill();
}
g.fillStyle=F.lit;g.globalAlpha=alpha*.4;
g.beginPath();g.moveTo(tx+s,Y-h*1.02);
g.lineTo(tx+w*.2+s,Y-h*.72);g.lineTo(tx-s*.2,Y-h*.74);g.closePath();g.fill();
break;
}
case 'palmTree':{
const h=p.h,w=p.w,s=sw*h*.2;
const tx=X+p.lean*h+s,ty=Y-h*.88;
const n=7;
for(let i=0;i<n;i++){
const a=-Math.PI/2+(i-(n-1)/2)*.52+(reduceMotion?0:Math.sin(tm*.8+p.sway)*.04);
const L=w*(.85+hs(p.seed,i)*.4);
const ex=tx+Math.cos(a)*L,ey=ty+Math.sin(a)*L*.7+L*.22;
g.strokeStyle=i%2?F.deep:F.leaf;g.lineWidth=Math.max(2,w*.11);g.lineCap='round';
g.beginPath();g.moveTo(tx,ty);
g.quadraticCurveTo(tx+Math.cos(a)*L*.6,ty+Math.sin(a)*L*.5-L*.12,ex,ey);g.stroke();
if(q>.6){
g.strokeStyle=F.lit;g.lineWidth=Math.max(.7,w*.035);
g.beginPath();
for(let t2=.35;t2<.95;t2+=.2){
const bx=tx+(ex-tx)*t2,by=ty+(ey-ty)*t2-Math.sin(t2*Math.PI)*L*.1;
g.moveTo(bx,by);g.lineTo(bx+Math.cos(a+1.3)*w*.16,by+Math.sin(a+1.3)*w*.16);
g.moveTo(bx,by);g.lineTo(bx+Math.cos(a-1.3)*w*.16,by+Math.sin(a-1.3)*w*.16);
}
g.stroke();
}
}
g.fillStyle=F.accent;
for(let i=0;i<3;i++){g.beginPath();g.arc(tx+(i-1)*w*.1,ty+w*.08,w*.06,0,TAU);g.fill();}
break;
}
case 'deadTree':{
const h=p.h,w=p.w,s=sw*h*.1,tx=X+p.lean*h+s;
g.strokeStyle=F.trunk;g.lineCap='round';g.lineWidth=Math.max(1.2,h*.032);
for(let i=0;i<6;i++){
const t2=.4+i*.1;
const bx=X+p.lean*h*t2+s*t2,by=Y-h*t2;
const dir=i%2?1:-1,L=w*(.45+hs(p.seed,i)*.5);
g.beginPath();g.moveTo(bx,by);
g.quadraticCurveTo(bx+dir*L*.5,by-h*.1,bx+dir*L,by-h*(.14+hs(p.seed,i+7)*.18));g.stroke();
}
if(q>.6){
g.strokeStyle='rgba(220,225,230,.24)';g.lineWidth=Math.max(.6,h*.012);
g.beginPath();g.moveTo(tx-w*.4,Y-h*.62);
g.quadraticCurveTo(tx,Y-h*.5,tx+w*.4,Y-h*.7);g.stroke();
}
break;
}
case 'coralHead':{
const r=p.r,h=p.h;
const cols=[[F.accent,'#c04a70'],[F.accent2,'#c98a2a'],[F.lit,'#2f8f7a']];
const c=cols[Math.floor(p.pick*cols.length)%cols.length];
const n=5+(p.tone*3|0);
for(let i=0;i<n;i++){
const a=-Math.PI/2+(i-(n-1)/2)*.42;
const L=h*(.6+hs(p.seed,i)*.5);
g.strokeStyle=i%2?c[0]:c[1];g.lineWidth=Math.max(2,r*.2);g.lineCap='round';
g.beginPath();g.moveTo(X,Y);
g.quadraticCurveTo(X+Math.cos(a)*L*.4,Y-L*.5,X+Math.cos(a)*L*.7,Y-L);g.stroke();
g.lineWidth=Math.max(1,r*.11);
g.beginPath();
g.moveTo(X+Math.cos(a)*L*.4,Y-L*.6);
g.lineTo(X+Math.cos(a)*L*.4-r*.24,Y-L*.86);
g.moveTo(X+Math.cos(a)*L*.4,Y-L*.6);
g.lineTo(X+Math.cos(a)*L*.4+r*.24,Y-L*.9);g.stroke();
}
g.fillStyle='rgba(255,255,255,.4)';
for(let i=0;i<4;i++){
const a=hs(p.seed,i+21)*TAU,d=r*.5;
g.beginPath();g.arc(X+Math.cos(a)*d,Y-h*.5+Math.sin(a)*d*.5,r*.07,0,TAU);g.fill();
}
break;
}
case 'trashPile':{
const r=p.r,h=p.h;
g.save();g.translate(X,Y);
g.fillStyle='#a8763f';
g.save();g.rotate(-.18);g.fillRect(-r*.7,-h*.7,r*1.1,h*.6);
g.strokeStyle='#5c3a1c';g.lineWidth=1.2;g.strokeRect(-r*.7,-h*.7,r*1.1,h*.6);g.restore();
g.fillStyle='#3d4348';
g.beginPath();g.ellipse(r*.4,-h*.3,r*.4,r*.28,.3,0,TAU);g.fill();
g.fillStyle='#20252a';
g.beginPath();g.ellipse(r*.4,-h*.3,r*.2,r*.13,.3,0,TAU);g.fill();
g.fillStyle='#c0392b';
g.beginPath();g.roundRect(-r*.2,-h*1.0,r*.34,h*.44,2);g.fill();
g.fillStyle='rgba(150,215,245,.6)';
g.beginPath();g.roundRect(r*.05,-h*.55,r*.5,h*.24,2);g.fill();
g.strokeStyle=F.leaf;g.lineWidth=Math.max(1,r*.09);g.lineCap='round';
g.beginPath();g.moveTo(-r*.5,-h*.2);
g.quadraticCurveTo(-r*.1,-h*.9,r*.3,-h*.5);g.stroke();
g.restore();
break;
}
case 'web':{
const r=p.r;
g.save();g.translate(X,Y);g.rotate(p.ang*.3);
g.strokeStyle='rgba(226,232,238,.36)';g.lineWidth=Math.max(.6,r*.022);
const sp=8;
g.beginPath();
for(let i=0;i<sp;i++){const a=i/sp*TAU;
g.moveTo(0,0);g.lineTo(Math.cos(a)*r,Math.sin(a)*r*.8);}
g.stroke();
g.beginPath();
for(let ring=1;ring<=4;ring++){
const rr=r*ring/4.4;
for(let i=0;i<=sp;i++){const a=i/sp*TAU;
const px=Math.cos(a)*rr,py=Math.sin(a)*rr*.8;
i?g.lineTo(px,py):g.moveTo(px,py);}
}
g.stroke();g.restore();
break;
}
case 'cocoon':{
const r=p.r,s=sw*r;
const gr=g.createLinearGradient(X-r,Y-r*2,X+r,Y);
gr.addColorStop(0,'#e8e2d6');gr.addColorStop(1,'#9a9488');
g.fillStyle=gr;
g.beginPath();g.ellipse(X+s,Y-r*1.1,r*.7,r*1.15,s*.05,0,TAU);g.fill();
g.strokeStyle='rgba(120,116,108,.5)';g.lineWidth=Math.max(.5,r*.07);
g.beginPath();
for(let i=-1;i<=1;i++){g.moveTo(X+s-r*.6,Y-r*1.1+i*r*.4);g.lineTo(X+s+r*.6,Y-r*1.1+i*r*.4);}
g.stroke();
break;
}
default:{
if(!STONE_KINDS.has(p.kind))break;
const h=p.h||p.r*.7;
if(h<12)break;
const w=(p.r||p.w*.5)+4;
g.beginPath();g.rect(X-w*1.8,Y-h*2.6,w*3.6,h*2.6-h*.32);g.clip();
drawRock(g,p,X,Y,F);
break;
}
}
g.restore();
}

/* ---------- перекрытие: точные силуэты ---------- */
function topBox(p){
if(isCliff(p))return{x:p.r*1.15,y0:-p.h,y1:p.r*.18};
switch(p.kind){
case 'bush':return{x:p.r*1.3,y0:-p.r*1.5,y1:p.r*.4};
case 'shrub':return{x:p.r*1.25,y0:-p.r*1.8,y1:-p.r*.05};
case 'fern':return{x:p.r*2.0,y0:-p.r*2.1,y1:p.r*.2};
case 'reed':return{x:p.r*1.3,y0:-p.r*3.8,y1:0};
case 'tree':return{x:p.w*1.0,y0:-p.h*1.15,y1:-p.h*.40};
case 'pine':return{x:p.w*.8,y0:-p.h*1.18,y1:-p.h*.18};
case 'palmTree':return{x:p.w*1.2,y0:-p.h*1.18,y1:-p.h*.58};
case 'deadTree':return{x:p.w*1.05,y0:-p.h*1.08,y1:-p.h*.28};
case 'coralHead':return{x:p.r*1.15,y0:-p.h*1.25,y1:0};
case 'trashPile':return{x:p.r*1.15,y0:-p.h*1.25,y1:0};
case 'web':return{x:p.r,y0:-p.r*.9,y1:p.r*.9};
case 'cocoon':return{x:p.r*.95,y0:-p.r*2.5,y1:0};
default:{
const w=(p.r||p.w*.5)*1.2,h=p.h||p.r;
return{x:w,y0:-h*1.15,y1:-h*.28};
}
}
}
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
function drawGround(g,isl){
const cx=sx(isl.x),cy=sy(isl.y),R=isl.r;
if(cx<-R*1.3-140||cx>W+R*1.3+140||cy<-R*1.3-180||cy>H+R*1.3+180)return;
const F=biomeOf(isl.bio).flora,q=floraQ(),P=PAL[isl.bio]||PAL.sand;
islandProps(isl);
g.save();
islandPath(g,isl,cx,cy,1);
g.lineJoin='round';g.strokeStyle='rgba(255,255,255,.55)';g.lineWidth=14;g.stroke();
g.fillStyle=(SHORE[isl.bio]||SHORE.sand)[0];g.fill();
islandPath(g,isl,cx,cy,(SHORE[isl.bio]||SHORE.sand)[1]);
g.strokeStyle=P[2];g.lineWidth=10;g.stroke();
g.clip();
const ext=R*1.12;
g.drawImage(groundOf(isl).bake,cx-ext,cy-ext,ext*2,ext*2);
g.restore();
for(const p of isl._ground){
const X=cx+p.ox,Y=cy+p.oy;
if(X<-240||X>W+240||Y<-150||Y>H+320)continue;
drawBase(g,p,X,Y,F,q);
}
}
function drawCanopy(g){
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
canopyList.push({p,X,Y,F,wy:isl.y+p.oy,wx:isl.x+p.ox});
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
const p=it.p,tb=topBox(p);
const stone=STONE_KINDS.has(p.kind);
const tree=p.kind==='tree'||p.kind==='pine'||p.kind==='palmTree'||p.kind==='deadTree';
let target=1,inFront=false;
for(const s of pl){
const dx=Math.abs(s.x-it.wx),pTop=s.y+PLAYER_BOX.y0-28,pBot=s.y+PLAYER_BOX.y1;
const front=s.y>it.wy;
if(front&&tree&&dx<p.trunk+PLAYER_BOX.x+Math.abs(p.lean*p.h)&&pTop<it.wy&&pBot>it.wy-p.h*.8)inFront=true;
if(dx>tb.x+PLAYER_BOX.x||pTop>=it.wy+tb.y1||pBot<=it.wy+tb.y0)continue;
target=Math.min(target,front?(stone?0.22:.3):(stone?(isCliff(p)?.38:.85):.45));
}
if(p._fade==null)p._fade=1;
p._fade+=(target-p._fade)*Math.min(1,dt*10);
if(target===1&&p._fade>.995)p._fade=1;
if(target===0&&p._fade<.006)p._fade=0;
if(p._fade<=.02)continue;
if(tree&&!inFront){g.globalAlpha=p._fade;drawBase(g,p,it.X,it.Y,it.F,q);g.globalAlpha=1}
drawTop(g,p,it.X,it.Y,it.F,q,p._fade);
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
if(window.RaftMagmaSlug&&typeof window.RaftMagmaSlug.drawTrails==='function'){
window.RaftMagmaSlug.drawTrails(g,isl,sx,sy);
}
if(window.RaftVolcanoScorpion&&typeof window.RaftVolcanoScorpion.drawPrints==='function'){
window.RaftVolcanoScorpion.drawPrints(g,isl,sx,sy);
}
if(window.RaftMossStalker&&typeof window.RaftMossStalker.drawCraters==='function'){
  window.RaftMossStalker.drawCraters(g,isl,sx,sy);
}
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
if(window.RaftGull&&typeof window.RaftGull.drawAir==='function'){
window.RaftGull.drawAir(g,sx,sy);
}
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
function biomeAllows(bio,type){
if(bio==='spider')return biomeOf(bio).fauna.includes(type)||/spider/i.test(type);
const ES=window.EnemySystem;
const def=ES&&ES.types?ES.types[type]:null;
if(def&&Array.isArray(def.biomes))return def.biomes.indexOf(bio)>=0;
const list=biomeOf(bio).fauna;
if(!Array.isArray(list))return true;
return list.indexOf(type)>=0;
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
if(isCliff(p)&&Math.abs(x-p.ox)<p.r+16&&y-p.oy>-p.h-16&&y-p.oy<p.r*.6+16)return true;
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
if(p.kind==='crag'&&p.cliffShape){
const res=resolveCragCollision(x,y,rad,p.ox,p.oy,p);
if(res)return true;
}
if(p.cr>0&&Math.hypot(x-p.ox,(y-p.oy)/(p.sy||.62))<p.cr+rad+10)return true;
if(isCliff(p))return Math.abs(x-p.ox)<p.r+rad&&y-p.oy>-p.h-rad&&y-p.oy<p.r*.6+rad;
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
if(now<unstickAt||(NET.on&&!NET.host)||!ES||!Array.isArray(ES.mobs))return;
unstickAt=now+1000;
const by=new Map(islands.map(i=>[islKeyOf(i),i]));
for(const m of ES.mobs){
const isl=m&&!m.dead&&m.type!=='gull'&&m.type!=='tentacle'&&m.type!=='leecher'&&by.get(String(m.islandId));
if(!isl)continue;
const rad=m.radius||15;
let deep=false,touch=false;
for(const p of isl._solids||[]){
if(p.kind==='crag'&&p.cliffShape){
const res=resolveCragCollision(m.lx,m.ly,rad,p.ox,p.oy,p);
if(res){deep=true;touch=true}
continue;
}
const d=Math.hypot(m.lx-p.ox,(m.ly-p.oy)/(p.sy||.62))-p.cr-rad;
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