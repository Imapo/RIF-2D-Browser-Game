/* ============================================================
   RIF · ЯДРО: канвас, ссылки на модули, настройки вида,
   хранилище персонажей/миров, состояние мира, острова,
   точки интереса (POI) паучьего острова, записи инвентаря
   (host-authoritative) и авторитет разрыва.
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
   setChar(cid,{id:cid,name:old.name||p.name,created:old.ts||Date.now(),ts:old.ts||Date.now(),playMs:0,
    look:old.look||null,skin:old.skin||'#f3cfa6',eq:old.eq||{},
    inv:{slots:old.slots||[],belt:old.belt||[],sel:old.sel||0},lv:old.lv||{hook:0}});
   setWorld(wid,{id:wid,name:(p.name)+' — мир',created:old.ts||Date.now(),ts:old.ts||Date.now(),
    threat:'normal',tiles:old.tiles||[],got:old.got||0,tr:old.tr||0,nx:old.nx||0,sq:old.sq||1,an:old.an||0,isl:old.isl||[]});
  });
  if(any){saveReg(CHARS,chars);saveReg(WORLDS,worlds)}
 }catch(e){}
})();

let CUR={char:null,world:null,mode:'solo'},playAcc=0;
const curWorldName=()=>CUR.mode==='guest'?'мир друга':(CUR.world?(getWorld(CUR.world)||{}).name||'мир':'—');

/* ---------- мир ---------- */
const ISL_GAP=[2700,4700],LOST_WARN=620,LOST_HURT=1150;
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
/* одежду в свободный слот надеваем сразу; занятый слот не трогаем */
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

/* ---------- острова ---------- */
function fallbackStartTiles(){const s=new Set();for(let x=-1;x<=1;x++)for(let y=0;y<=1;y++)s.add(x+','+y);return s}
if(typeof window.startTiles!=='function')window.startTiles=fallbackStartTiles;

const BIOMES=[
 {id:'sand',n:'Песчаная коса',ic:'🏖',bias:{wood:14,leaf:12,rope:9,plastic:7,can:5,glass:4,w_hat_straw:5,w_top_tee:4,w_bot_shorts:4,w_shoes_sandals:4}},
 {id:'rock',n:'Скалистый остров',ic:'🪨',bias:{scrap:14,glass:10,circuit:7,net:7,can:5,rope:4,w_shoes_boots:5,w_top_jacket:4,w_gloves_work:4}},
 {id:'coral',n:'Коралловый атолл',ic:'🪸',bias:{glass:14,net:12,circuit:9,can:7,plastic:5,w_hat_cap:4,w_top_long:4,w_shoes_sneakers:4}},
 {id:'trash',n:'Мусорный нанос',ic:'🗑',bias:{plastic:14,cloth:12,scrap:10,circuit:7,crate:5,can:5,w_top_hoodie:4,w_top_vest:4,w_bot_pants:4,w_gloves_mittens:3,w_hat_beanie:3}},
 {id:'spider',n:'Паучий остров',ic:'🕷',
  uniqueLoot:['spider_silk','spider_fang','cocoon_core'],
  bias:{rope:15,cloth:13,scrap:9,crate:6,circuit:4,w_gloves_work:4,w_top_jacket:3}}];

function wpickD(b,seed,salt){let s=0;for(const k in b)s+=b[k];let r=hs(seed,salt)*s;for(const k in b){if((r-=b[k])<0)return k}return Object.keys(b)[0]}
function islR(i,a){
 return i.r*(0.82
  +0.11*Math.sin(3*a+i.seed)
  +0.07*Math.cos(5*a+i.seed*2.3)
  +0.045*Math.sin(7*a+i.seed*1.7)
  +0.03*Math.cos(2*a-i.seed*0.9));
}
function islandTier(seed){
 const h=hs(seed,9);
 if(h<0.16)return'tiny';
 if(h>0.72)return'major';
 return'medium';
}
function buildSpiderPoi(isl,savedPoi){
 const sd=isl.seed,R=isl.r;
 const kinds=['chest_web','cocoon','den'];
 const count=isl.tier==='major'?5:isl.tier==='tiny'?2:3;
 const out=[];
 for(let i=0;i<count;i++){
  const saved=Array.isArray(savedPoi)?savedPoi[i]:null;
  const ang=hs(sd,710+i*19)*TAU;
  const dist=R*(0.24+hs(sd,720+i*23)*0.44);
  const ox=Math.cos(ang)*dist,oy=Math.sin(ang)*dist*0.8;
  const kind=kinds[i%kinds.length];
  const uniqPool=isl.uniqueLoot||['spider_silk','spider_fang','cocoon_core'];
  const uniqKey=uniqPool[i%uniqPool.length];
  const loot=[
   {k:uniqKey,n:1+(i%2)},
   {k:i%2===0?'rope':'cloth',n:3+((i*2)%4)}
  ];
  out.push({
   id:saved&&saved.id?saved.id:(isl.id+'_poi_'+i),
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
 const baseR=opts&&opts.r!=null?opts.r:(
  tier==='tiny'?175+hs(seed,2)*75:
  tier==='major'?620+hs(seed,2)*240:
  360+hs(seed,2)*170
 );
 const landmark=hs(seed,11)>(tier==='major'?0.15:0.45);
 const isl={
  id,wx,y,r:baseR,seed,tier,landmark,
  bio:b.id,name:b.n,ic:b.ic,bias:b.bias,uniqueLoot:b.uniqueLoot||null,
  taken:(taken|0),_seeded:false,x:wx-travel
 };
 if(isl.bio==='spider'){
  isl.poi=buildSpiderPoi(isl,opts&&opts.poi);
 }
 return isl;
}
function pushUniqueIsland(isl,force){
 if(!isl)return false;
 if(!force&&islands.some(x=>x.id===isl.id||(Math.hypot(x.wx-isl.wx,x.y-isl.y)<80)))return false;
 islands.push(isl);
 return true;
}
function islandProps(isl){
 if(isl._props)return isl._props;
 const sd=isl.seed,R=isl.r,props=[];
 const bumps=isl.tier==='major'?6:isl.tier==='tiny'?2:3;
 for(let b=0;b<bumps;b++){
  const ba=hs(sd,300+b)*TAU;
  const br=R*(0.14+hs(sd,310+b)*0.36);
  const bx=Math.cos(ba)*br,by=Math.sin(ba)*br*.72;
  const rad=R*(0.16+hs(sd,320+b)*0.15);
  props.push({kind:'hill',ox:bx,oy:by,r:rad,cr:0,sy:0.7});
 }
 if(isl.bio==='coral'){
  const cCols=[['#d95b78','#8f2e47'],['#e3943c','#995816'],['#4eb8b0','#246e69'],['#a966c4','#65327a']];
  const cCount=isl.tier==='major'?16:isl.tier==='tiny'?5:10;
  for(let p=0;p<cCount;p++){
   const a=hs(sd,190+p)*TAU;
   const edgeBoost=p%2===0?0.92:0.58;
   const rr=R*edgeBoost*(0.55+hs(sd,200+p)*.35);
   const sc=(isl.tier==='major'?1.15:.92)*(0.75+hs(sd,210+p)*.45);
   props.push({kind:'coral',ox:Math.cos(a)*rr,oy:Math.sin(a)*rr*.78,sc,col:cCols[p%cCols.length],seed:sd+p*17,cr:0});
  }
 }
 if(isl.bio==='sand'||isl.bio==='coral'){
  const palmCount=isl.bio==='sand'?(isl.tier==='major'?9:isl.tier==='tiny'?2:5):(isl.tier==='major'?3:1);
  for(let p=0;p<palmCount;p++){
   const a=hs(sd,260+p)*TAU,rr=R*(.12+hs(sd,270+p)*.52);
   const tall=isl.landmark&&p===0?1.35:1;
   const hgt=R*(.24+hs(sd,280+p)*.18)*tall;
   const lean=(hs(sd,290+p)-.5)*hgt*.32;
   const trunkR=Math.max(7,hgt*0.055);
   props.push({kind:'palm',ox:Math.cos(a)*rr,oy:Math.sin(a)*rr*.72,hgt,lean,fl:R*(.21+tall*.03),cr:trunkR,sy:0.65,seed:sd,idx:p});
  }
 }
 if(isl.bio==='rock'){
  const rockCount=isl.tier==='major'?11:isl.tier==='tiny'?3:6;
  for(let p=0;p<rockCount;p++){
   const a=hs(sd,350+p)*TAU,rr=R*(.1+hs(sd,360+p)*.58);
   const r=R*(.09+hs(sd,370+p)*.08);
   props.push({kind:'rock',ox:Math.cos(a)*rr,oy:Math.sin(a)*rr*.72,r,tall:isl.landmark&&p===0,cr:r*0.78,sy:0.62,seed:sd+p*11});
  }
 }
 if(isl.bio==='trash'){
  const tCount=isl.tier==='major'?10:isl.tier==='tiny'?3:6;
  for(let p=0;p<tCount;p++){
   const a=hs(sd,450+p)*TAU,rr=R*(.1+hs(sd,460+p)*.58);
   const r=R*(.065+hs(sd,470+p)*.045);
   props.push({kind:'trash',ox:Math.cos(a)*rr,oy:Math.sin(a)*rr*.72,r,landmark:isl.landmark&&p===0,cr:r*0.72,sy:0.62,seed:sd+p*13});
  }
 }
 isl._props=props;
 return props;
}
function resolveIslandCollisions(x,y,bodyR){
 const pr=bodyR||9;
 let rx=x,ry=y;
 for(const isl of islands){
  if(Math.abs(rx-isl.x)>isl.r*1.3||Math.abs(ry-isl.y)>isl.r*1.1)continue;
  for(const p of islandProps(isl)){
   if(!p.cr||p.cr<=0)continue;
   const cx=isl.x+p.ox,cy=isl.y+p.oy;
   const sy=p.sy||0.65;
   const dx=rx-cx,dy=(ry-cy)/sy;
   const minD=p.cr+pr;
   const d=Math.hypot(dx,dy);
   if(d<minD){
    const nx=d>0.001?dx/d:1,ny=d>0.001?dy/d:0;
    const push=minD-d;
    rx+=nx*push;
    ry+=ny*push*sy;
   }
  }
 }
 return{x:rx,y:ry};
}
function islandAt(x,y){
 for(const i of islands){
  const dx=x-i.x,dy=y-i.y,d=Math.hypot(dx,dy);
  if(d<i.r*1.16&&d<islR(i,Math.atan2(dy,dx)))return i;
 }
 return null;
}
const solid=(x,y)=>(typeof window.raftAt==='function'&&window.raftAt(x,y))||!!islandAt(x,y);
function genIslands(){
 if(NET.on&&!NET.host){
  for(let i=islands.length-1;i>=0;i--){
   const s=islands[i];s.x=s.wx-travel;
   if(s.x<-(viewR+2600))islands.splice(i,1);
  }
  return;
 }
 let changed=false;
 const ahead=travel+viewR+3400;
 let guard=0;
 while(nextIsl<ahead&&guard++<200){
  while(islands.some(x=>x.id===islSeq))islSeq++;
  const seed=islSeq*7.13+3.77;
  const tier=islandTier(seed);
  const pickSpider=hs(seed,29)<0.18;
  const main=makeIsland(islSeq,nextIsl,0,seed,0,{tier,bio:pickSpider?'spider':undefined});
  const side=hs(seed,4)<.5?-1:1;
  main.y=side*(main.r+240+hs(seed,5)*380);
  main.x=main.wx-travel;
  if(pushUniqueIsland(main))changed=true;
  islSeq++;

  const satCount=tier==='major'?3+(hs(seed,13)>.45?1:0):(tier==='medium'?1+(hs(seed,14)>.45?1:0):0);
  for(let sIdx=0;sIdx<satCount;sIdx++){
   while(islands.some(x=>x.id===islSeq))islSeq++;
   const sSeed=seed+101*(sIdx+1)+hs(seed,20+sIdx)*19;
   const ang=hs(sSeed,3)*TAU;
   const satR=Math.max(125,main.r*(0.28+hs(sSeed,2)*0.24));
   const distFromMain=main.r+satR+85+hs(sSeed,7)*130;
   const swx=main.wx+Math.cos(ang)*distFromMain;
   const sy=main.y+Math.sin(ang)*distFromMain*0.85;
   const sat=makeIsland(islSeq,swx,sy,sSeed,0,{tier:'tiny',r:satR,bio:main.bio});
   sat.bio=main.bio;sat.name=main.name;sat.ic=main.ic;sat.bias=main.bias;
   sat.x=sat.wx-travel;
   if(pushUniqueIsland(sat))changed=true;
   islSeq++;
  }

  nextIsl+=ISL_GAP[0]+hs(seed,6)*(ISL_GAP[1]-ISL_GAP[0])+(tier==='major'?950:350);
  changed=true;
 }
 for(let i=islands.length-1;i>=0;i--){
  const s=islands[i];s.x=s.wx-travel;
  if(s.x<-(viewR+1900)){islands.splice(i,1);changed=true;continue}
  if(lReady()&&LOOT.seedIsland&&(!NET.on||NET.host))LOOT.seedIsland(s);
 }
 if(changed)bumpIslVer();
}