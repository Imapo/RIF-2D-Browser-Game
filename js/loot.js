/* ============================================================
RIF — ЛУТ: ЕДИНАЯ система для воды, плота и островов.
window.RaftLoot

КАТАЛОГИ (без JSON и без fetch):
  • loot_wear.js   → window.RIF_WEAR_DATA
  • loot_items.js  → window.RIF_LOOT_ITEMS_DATA
Модуль находит данные сам и, если нужно, сам подключает файлы.
Ключи и строки данных очищаются от случайных пробелов.

БРОСОК ПО ДУГЕ — ОДИН РОВНО ОДИН ПОЛЁТ:
  • никакого клиентского «предсказанного» предмета больше нет:
    бросок создаёт ТОЛЬКО хост, гости получают его снапшотом.
    Двух предметов (локальный + хостовый) не существует в принципе,
    поэтому анимация не может проиграться дважды;
  • защита от повтора на уровне снапшотов: пара (id, srcT0)
    запоминается как «уже проиграна» — предмет, исчезнувший и
    вернувшийся в кадр, никогда не запускает полёт заново;
  • защита от дублей: повторный act 'idrop' (тот же автор, предмет,
    цель или tid) в течение 600 мс игнорируется;
  • летящие и hooked предметы всегда попадают в снапшот первыми,
    их не срезает лимит количества;
  • автор броска передаётся явно (from + x0/y0 внутри конверта),
    поэтому дуга всегда стартует из тела бросившего, а не хоста;
  • полёт параметрический — одна формула у хоста и гостей,
    плавно при любой частоте снапшотов;
  • летящий предмет рисуется сам в существующих проходах отрисовки.

СОХРАНЕНИЕ: выброшенный лут пишется в мировых координатах
(localStorage, ключ мира) и возвращается на те же места.

Совместимо со старым boot.js — правки других файлов не нужны.
============================================================ */
(function(){
'use strict';
const TAU=Math.PI*2;
const SCRIPT_SRC=(typeof document!=='undefined'&&document.currentScript&&document.currentScript.src)||'';
const SCRIPT_DIR=SCRIPT_SRC.slice(0,SCRIPT_SRC.split('?')[0].lastIndexOf('/')+1);
const WEAR_GLOBAL='RIF_WEAR_DATA';
const ITEMS_GLOBAL='RIF_LOOT_ITEMS_DATA';
const WEAR_ALIASES=['RIF_WEAR_DATA','RIF_WEAR','RIF_WEAR_ITEMS','RAFT_WEAR_DATA','RaftWearData','WEAR_DATA','LOOT_WEAR','RIF_WEAR_CATALOG'];
const ITEM_ALIASES=['RIF_LOOT_ITEMS_DATA','RIF_LOOT_ITEMS','RIF_ITEMS_DATA','RAFT_LOOT_ITEMS_DATA','RaftLootItemsData','LOOT_ITEMS_DATA','ITEMS_DATA','RIF_ITEMS'];
const WEAR_FILES=['loot_wear.js','wear.js','loot_wear.json','wear.json'];
const ITEM_FILES=['loot_items.js','items.js','loot_items.json','items.json'];
const NAME={},ALLW={},CONT={},WEAR={},TOOL={},BODY={},CUSTOM={};
const ISLAND_ONLY=new Set(),CRAFT_ONLY=new Set(),CHEST_ONLY=new Set();
const EXT={wear:null,items:null};
let RARE_BOOST=['glass','can','rope'],RARE_MULT=1.6;
let catalogReady=false,catalogPromise=null,catalogResolve=null,worldGen=0,LAST_ITEMS=null;
let catalogSource='',catalogWarned=false,probeRunning=false,seedQueued=false;
const triedUrls=[],injectedUrls=new Set();
const WET_MIN=.15;
const isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const nowMs=()=>(typeof performance!=='undefined'&&performance.now)?performance.now():Date.now();
function trimDeep(v){
if(Array.isArray(v))return v.map(trimDeep);
if(isObj(v)){const o={};for(const k in v)o[String(k).trim()]=trimDeep(v[k]);return o}
return typeof v==='string'?v.trim():v;
}
function field(o,name){
if(!isObj(o))return undefined;
if(o[name]!==undefined)return o[name];
for(const k in o){if(String(k).trim()===name)return o[k]}
return undefined;
}
const SLOTS={hat:1,top:1,bottom:1,shoes:1,gloves:1};
function looksLikeWear(o){
if(!isObj(o))return false;
const ks=Object.keys(o);
if(ks.length<3||ks.length>500)return false;
let hit=0,n=0;
for(const k of ks){
const v=o[k];if(!isObj(v))continue;
if(++n>16)break;
const slot=field(v,'slot'),s=field(v,'s');
if(typeof slot==='string'&&SLOTS[String(slot).trim()]&&typeof s==='string')hit++;
if(hit>=3)return true;
}
return false;
}
function looksLikeItems(o){
if(!isObj(o))return false;
const r=field(o,'resources');
if(!isObj(r))return false;
const ks=Object.keys(r);if(ks.length<3)return false;
let ok=0;
for(const k of ks.slice(0,8)){
const v=r[k];
if(isObj(v)&&(field(v,'n')!==undefined||field(v,'weight')!==undefined))ok++;
}
return ok>=2&&(isObj(field(o,'containers'))||isObj(field(o,'tools')));
}
function safeWin(k){try{return window[k]}catch(e){return null}}
function scanWindow(){
const out={wear:null,items:null};
if(typeof window==='undefined')return out;
let keys=[];
try{keys=Object.getOwnPropertyNames(window)}catch(e){return out}
for(const k of keys){
if(out.wear&&out.items)break;
let v;try{v=window[k]}catch(e){continue}
if(!v||typeof v!=='object')continue;
if(!out.wear&&looksLikeWear(v))out.wear=v;
if(!out.items&&looksLikeItems(v))out.items=v;
}
for(const cn of['RIF','Raft','RAFT','RIF_DATA','RaftData','LOOT','DATA','RIF_CATALOGS']){
let c;try{c=window[cn]}catch(e){continue}
if(!isObj(c))continue;
for(const k in c){
let v;try{v=c[k]}catch(e){continue}
if(!out.wear&&looksLikeWear(v))out.wear=v;
if(!out.items&&looksLikeItems(v))out.items=v;
}
}
return out;
}
function lexical(names,test){
for(const n of names){
try{
const v=(0,eval)('typeof '+n+'!=="undefined"?'+n+':null');
if(test(v))return v;
}catch(e){return null}
}
return null;
}
function readCatalogs(){
let w=null,l=null;
if(looksLikeWear(EXT.wear))w=EXT.wear;
if(looksLikeItems(EXT.items))l=EXT.items;
if(!w)for(const k of WEAR_ALIASES){const v=safeWin(k);if(looksLikeWear(v)){w=v;break}}
if(!l)for(const k of ITEM_ALIASES){const v=safeWin(k);if(looksLikeItems(v)){l=v;break}}
if(!w||!l){
const s=scanWindow();
if(!w&&looksLikeWear(s.wear))w=s.wear;
if(!l&&looksLikeItems(s.items))l=s.items;
}
if(!w)w=lexical(WEAR_ALIASES,looksLikeWear);
if(!l)l=lexical(ITEM_ALIASES,looksLikeItems);
return(w&&l)?{wear:trimDeep(w),loot:trimDeep(l)}:null;
}
function applyCatalogs(wearJson,lootJson){
for(const k of Object.keys(ALLW))delete ALLW[k];
for(const k of Object.keys(NAME))delete NAME[k];
for(const k of Object.keys(CONT))delete CONT[k];
for(const k of Object.keys(WEAR))delete WEAR[k];
for(const k of Object.keys(TOOL))delete TOOL[k];
for(const k of Object.keys(BODY))delete BODY[k];
ISLAND_ONLY.clear();CRAFT_ONLY.clear();CHEST_ONLY.clear();
const meta=lootJson.meta||{};
RARE_BOOST=Array.isArray(meta.rareBoostItems)?meta.rareBoostItems.slice():['glass','can','rope'];
RARE_MULT=typeof meta.rareBoostMult==='number'?meta.rareBoostMult:1.6;
const res=lootJson.resources||{};
for(const k in res){
const r=res[k];if(!r)continue;
NAME[k]=r.n||k;
if(r.islandOnly)ISLAND_ONLY.add(k);
if(r.craftOnly)CRAFT_ONLY.add(k);
if(r.chestOnly)CHEST_ONLY.add(k);
if(typeof r.weight==='number'&&r.weight>0)ALLW[k]=r.weight;
if(r.body)BODY[k]=Object.assign({rad:12,mass:1},r.body);
}
const cont=lootJson.containers||{};
for(const k in cont){
const c=cont[k];if(!c)continue;
NAME[k]=c.n||k;
if(typeof c.weight==='number'&&c.weight>0)ALLW[k]=c.weight;
if(Array.isArray(c.countRange)&&c.countRange.length>=2)CONT[k]=[c.countRange[0],c.countRange[1]];
if(c.body)BODY[k]=Object.assign({rad:15,mass:2.2},c.body);
}
const tools=lootJson.tools||{};
for(const k in tools){
const t=tools[k];if(!t)continue;
NAME[k]=t.n||k;
TOOL[k]={n:t.n||k,tool:t.tool||k};
if(t.body)BODY[k]=Object.assign({rad:13,mass:.9},t.body);
}
for(const k in wearJson){
const w=wearJson[k];if(!w)continue;
WEAR[k]=Object.assign({warm:0},w);
NAME[k]=w.n||k;
if(typeof w.w==='number'&&w.w>0)ALLW[k]=w.w;
if(w.body)BODY[k]=Object.assign({rad:13,mass:.9},w.body);
}
for(const k in CUSTOM){
const def=CUSTOM[k];
if(def&&def.name)NAME[k]=def.name;
if(def&&def.tool){TOOL[k]={n:(def&&def.name)||k,tool:def.tool};if(!NAME[k])NAME[k]=TOOL[k].n}
}
LAST_ITEMS=lootJson;
catalogReady=true;
}
function baseDirs(){
const dirs=[],push=u=>{if(u&&dirs.indexOf(u)<0)dirs.push(u)};
if(SCRIPT_DIR)push(SCRIPT_DIR);
try{push(new URL('.',document.baseURI).href)}catch(e){}
for(const d of['js/','./js/','data/','./data/','scripts/','./scripts/','src/','assets/','assets/js/'])push(d);
return dirs;
}
function candidateUrls(files){
const out=[];
const base=(typeof document!=='undefined'&&document.baseURI)||location.href;
for(const d of baseDirs())for(const f of files){
let u;try{u=new URL(f,d||base).href}catch(e){u=d+f}
if(out.indexOf(u)<0)out.push(u);
}
return out.slice(0,20);
}
function alreadyTagged(url){
if(typeof document==='undefined')return false;
const list=document.getElementsByTagName('script');
for(let i=0;i<list.length;i++){
const s=list[i];if(!s.src)continue;
try{if(new URL(s.src,document.baseURI).href===url)return true}catch(e){}
}
return false;
}
function injectScript(url){
return new Promise(res=>{
if(typeof document==='undefined'){res(false);return}
let done=false;
const fin=v=>{if(done)return;done=true;res(v)};
const s=document.createElement('script');
s.src=url;s.async=false;s.dataset.rifCatalog='1';
s.onload=()=>fin(true);
s.onerror=()=>{try{s.remove()}catch(e){}fin(false)};
try{(document.head||document.documentElement).appendChild(s)}catch(e){fin(false)}
setTimeout(()=>fin(false),6000);
});
}
function ingestJson(j){
if(looksLikeWear(j))EXT.wear=j;
else if(looksLikeItems(j))EXT.items=j;
}
function finishCatalogs(d,src){
try{applyCatalogs(d.wear,d.loot)}catch(e){console.error('RaftLoot: ошибка каталога',e);return false}
catalogSource=src||'global';
if(src&&src!=='global')console.info('RaftLoot: каталоги подключены из '+src);
const r=catalogResolve;catalogResolve=null;catalogPromise=null;
if(r)r({wear:WEAR,lootItems:LAST_ITEMS});
return true;
}
async function runProbe(){
if(probeRunning||catalogReady)return;
probeRunning=true;
for(const[files]of[[WEAR_FILES],[ITEM_FILES]]){
for(const url of candidateUrls(files)){
if(catalogReady)break;
if(readCatalogs())break;
if(injectedUrls.has(url)||alreadyTagged(url))continue;
injectedUrls.add(url);triedUrls.push(url);
if(/\.json(\?|#|$)/i.test(url)){
try{const r=await fetch(url);if(r.ok)ingestJson(await r.json())}catch(e){}
}else{
await injectScript(url);
}
const d=readCatalogs();
if(d){finishCatalogs(d,url);probeRunning=false;return}
}
}
probeRunning=false;
const d=readCatalogs();
if(d)finishCatalogs(d,'fallback');
}
function ensureCatalogs(){
if(catalogReady)return Promise.resolve({wear:WEAR,lootItems:LAST_ITEMS});
const d=readCatalogs();
if(d){finishCatalogs(d,'global');return Promise.resolve({wear:WEAR,lootItems:LAST_ITEMS})}
if(catalogPromise)return catalogPromise;
catalogPromise=new Promise(res=>{catalogResolve=res});
const t0=nowMs();
let phase=0;
const tick=()=>{
if(catalogReady)return;
const cur=readCatalogs();
if(cur){finishCatalogs(cur,'global');return}
const el=nowMs()-t0;
if(phase===0&&el>1200){phase=1;runProbe()}
if(!catalogWarned&&el>10000){
catalogWarned=true;
console.warn('RaftLoot: каталоги пока не найдены. Проверьте, что loot_wear.js и loot_items.js '+
'отдаются сервером (200) и определяют window.'+WEAR_GLOBAL+' / window.'+ITEMS_GLOBAL+'. '+
'Модуль продолжает поиск и подключит их сам, как только они будут доступны.');
}
setTimeout(tick,phase>=1?400:80);
};
tick();
return catalogPromise;
}
function loadCatalogs(opts){
opts=opts||{};
if(isObj(opts.wearData)&&isObj(opts.lootData)){
EXT.wear=opts.wearData;EXT.items=opts.lootData;
finishCatalogs({wear:trimDeep(opts.wearData),loot:trimDeep(opts.lootData)},'setData');
return Promise.resolve({wear:WEAR,lootItems:LAST_ITEMS});
}
return ensureCatalogs();
}
const whenReady=fn=>ensureCatalogs().then(fn,()=>{});
ensureCatalogs();
const nameOf=k=>NAME[k]||(CUSTOM[k]&&CUSTOM[k].name)||k;
function wearStats(slot,s){
for(const k in WEAR){
const w=WEAR[k];
if(w.slot===slot&&w.s===s)return Object.assign({id:k,n:w.n,draw:w.draw||w.s},w.stats);
}
return null;
}
function tearInfo(k){
const w=WEAR[k];if(!w)return null;
if(w.tear&&typeof w.tear==='object')return Object.assign({dur:2,min:0,max:0,note:''},w.tear);
if(w.diver)return{dur:5,min:0,max:0,note:'Резина и неопрен — ткани не будет'};
if(w.slot==='shoes')return{dur:1.5,min:0,max:0,note:'Обувь ткани не даёт'};
if(w.slot==='gloves')return{dur:1.1,min:1,max:1,note:'Максимум 1 ткань'};
if(w.slot==='hat')return{dur:1.4,min:1,max:2,note:'1–2 ткани'};
if(w.slot==='top')return{dur:2.4,min:1,max:3,note:'1–3 ткани'};
if(w.slot==='bottom')return{dur:2.2,min:1,max:3,note:'1–3 ткани'};
return{dur:2,min:1,max:2,note:'1–2 ткани'};
}
const CLOTH_COLORS=['#d9772b','#c0392b','#3b82c4','#2f8f5b','#e8c24a','#7a4fa0','#e9e6df','#2b2f36','#3b4a63','#8a6a3a','#2fa8e0','#5fd0c8'];
const LOOT_AHEAD=380,LOOT_BACK=340,LOOT_INTERP=.12,ISL_ID_BASE=1000000;
/* ---------- бросок по дуге ---------- */
const THROW_MIN=46,THROW_MAX=250,THROW_PICK_CD=.9,THROW_ORIGIN_LEASH=140;
const SNAP_MAX=96,DROP_DEDUPE_MS=600,GUEST_DROP_GUARD_MS=150;
let THROW_SEQ=0;
let D=null,ready=false,items=[],IID=0,spawnT=1.2,lootTrail=[];
let hookLock=false,hookLockT=0,clockOffL=null;
const removedRecent=new Map();
/* (id предмета, t0 полёта) → уже проигран. Гасит любой повтор. */
const flightSeen=new Map();
/* дубли сетевых бросков */
const dropDedupe=new Map();
let lastLocalDrop={k:'',t:0};
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const meId=()=>{if(D&&D.meId)return D.meId();const m=D&&D.me?D.me():null;return m?m.id:'me'};
const isWear=k=>!!WEAR[k],isTool=k=>!!TOOL[k],isUnique=k=>isWear(k)||isTool(k);
function islandList(){
if(D&&D.islands){const l=D.islands();if(Array.isArray(l))return l}
return(typeof islands!=='undefined'&&Array.isArray(islands))?islands:[];
}
const islandById=id=>islandList().find(i=>i&&i.id===id)||null;
function allPlayers(){
try{if(typeof allP==='function'){const l=allP();if(Array.isArray(l)&&l.length)return l}}catch(e){}
try{if(typeof PLRS!=='undefined'&&Array.isArray(PLRS)&&PLRS.length)return PLRS}catch(e){}
const m=D&&D.me?D.me():null;return m?[m]:[];
}
function shadeHex(hex,k){
const n=parseInt(hex.slice(1),16);let r=n>>16&255,g=n>>8&255,b=n&255;
if(k>=0){r+=(255-r)*k;g+=(255-g)*k;b+=(255-b)*k}else{r*=1+k;g*=1+k;b*=1+k}
const f=v=>clamp(v|0,0,255).toString(16).padStart(2,'0');return '#'+f(r)+f(g)+f(b);
}
function rollWear(k){
if(WEAR[k]&&WEAR[k].diver)return{c:'#16323f',c2:'#5fd0c8'};
const c=CLOTH_COLORS[(Math.random()*CLOTH_COLORS.length)|0];return{c,c2:shadeHex(c,-.3)};
}
function rollWearSeeded(k,seed){
if(WEAR[k]&&WEAR[k].diver)return{c:'#16323f',c2:'#5fd0c8'};
const c=CLOTH_COLORS[Math.floor(hs(seed,7.31)*CLOTH_COLORS.length)%CLOTH_COLORS.length];
return{c,c2:shadeHex(c,-.3)};
}
const wearEnc=w=>w?(w.c||'').replace('#','')+':'+(w.c2||'').replace('#','')+(w.wet>0?':'+Math.round(w.wet*100):''):'';
function wearDec(s){
if(!s)return undefined;const a=String(s).split(':');if(!a[0])return undefined;
const o={c:'#'+a[0],c2:a[1]?'#'+a[1]:undefined};
if(a[2])o.wet=clamp(a[2]/100,0,1);
return o;
}
/* ---------- ИКОНКИ ИНСТРУМЕНТОВ ---------- */
function drawTool(c,k,r){
c.save();c.lineJoin='round';c.lineCap='round';
if(k==='t_spear'){
c.rotate(-.5);
c.strokeStyle='rgba(12,24,34,.28)';c.lineWidth=r*.24;
c.beginPath();c.moveTo(-r*1.12,r*.64);c.lineTo(r*.78,-r*.36);c.stroke();
const sg=c.createLinearGradient(-r*1.15,-r*.2,r*.75,r*.2);
sg.addColorStop(0,'#5a3b1b');sg.addColorStop(.45,'#bd8848');sg.addColorStop(1,'#7d5428');
c.strokeStyle=sg;c.lineWidth=r*.23;
c.beginPath();c.moveTo(-r*1.15,r*.5);c.lineTo(r*.75,-r*.5);c.stroke();
c.strokeStyle='rgba(255,226,182,.35)';c.lineWidth=r*.06;
c.beginPath();c.moveTo(-r*1.05,r*.4);c.lineTo(r*.68,-r*.51);c.stroke();
c.strokeStyle='#4a3016';c.lineWidth=r*.28;
c.beginPath();c.moveTo(-r*.38,r*.08);c.lineTo(-r*.08,-r*.08);c.stroke();
const bg=c.createLinearGradient(r*.7,-r*.95,r*1.32,-r*.24);
bg.addColorStop(0,'#eef4f8');bg.addColorStop(.55,'#b8c6d0');bg.addColorStop(1,'#6d7c87');
c.fillStyle=bg;
c.beginPath();c.moveTo(r*.72,-r*.52);c.lineTo(r*1.34,-r*.96);c.lineTo(r*1.02,-r*.22);c.closePath();c.fill();
c.strokeStyle='rgba(26,38,48,.75)';c.lineWidth=1.1;c.stroke();
c.fillStyle='#c93b2b';
c.beginPath();c.moveTo(-r*1.15,r*.5);c.quadraticCurveTo(-r*1.42,r*.82,-r*1.52,r*.55);
c.quadraticCurveTo(-r*1.3,r*.44,-r*1.15,r*.5);c.fill();
}else if(k==='t_hammer'){
c.rotate(-.42);
c.strokeStyle='rgba(12,24,34,.28)';c.lineWidth=r*.24;
c.beginPath();c.moveTo(-r*1.12,r*.56);c.lineTo(r*.52,-.04);c.stroke();
const hg=c.createLinearGradient(-r*1.15,-r*.2,r*.5,r*.2);
hg.addColorStop(0,'#5d3d1e');hg.addColorStop(.5,'#be8949');hg.addColorStop(1,'#7d5529');
c.strokeStyle=hg;c.lineWidth=r*.23;
c.beginPath();c.moveTo(-r*1.15,r*.42);c.lineTo(r*.5,-r*.18);c.stroke();
c.strokeStyle='#422a13';c.lineWidth=r*.28;
c.beginPath();c.moveTo(-r*1.15,r*.42);c.lineTo(-r*.72,r*.27);c.stroke();
c.strokeStyle='rgba(255,232,192,.35)';c.lineWidth=r*.065;
c.beginPath();c.moveTo(-r*1.02,r*.32);c.lineTo(r*.42,-r*.25);c.stroke();
c.save();c.translate(r*.66,-r*.24);c.rotate(.32);
const mg=c.createLinearGradient(-r*.36,0,r*.36,0);
mg.addColorStop(0,'#5c3a19');mg.addColorStop(.28,'#cf9854');
mg.addColorStop(.62,'#a46f35');mg.addColorStop(1,'#533416');
c.fillStyle=mg;c.beginPath();c.roundRect(-r*.36,-r*.72,r*.72,r*1.44,r*.18);c.fill();
c.strokeStyle='rgba(40,24,8,.85)';c.lineWidth=1.1;c.stroke();
for(const s of[-1,1]){
c.fillStyle=s<0?'#b58244':'#8d602c';
c.beginPath();c.ellipse(0,s*r*.67,r*.32,r*.13,0,0,TAU);c.fill();
c.strokeStyle='rgba(52,30,10,.65)';c.lineWidth=.75;
c.beginPath();c.ellipse(0,s*r*.67,r*.19,r*.075,0,0,TAU);c.stroke();
}
c.strokeStyle='rgba(46,27,10,.55)';c.lineWidth=r*.09;
for(const y of[-r*.42,r*.42]){c.beginPath();c.moveTo(-r*.33,y);c.lineTo(r*.33,y);c.stroke()}
c.strokeStyle='rgba(255,228,184,.22)';c.lineWidth=r*.05;
for(const x of[-r*.14,r*.14]){c.beginPath();c.moveTo(x,-r*.52);c.lineTo(x,r*.52);c.stroke()}
c.restore();
}else if(k==='t_oar'){
c.rotate(-.5);
c.strokeStyle='rgba(12,24,34,.28)';c.lineWidth=r*.24;
c.beginPath();c.moveTo(-r*1.2,r*.62);c.lineTo(r*1.0,-r*.5);c.stroke();
const og=c.createLinearGradient(-r*1.2,-r*.2,r*.9,r*.2);
og.addColorStop(0,'#5d3d1e');og.addColorStop(.5,'#c08a4a');og.addColorStop(1,'#7d5529');
c.strokeStyle=og;c.lineWidth=r*.2;
c.beginPath();c.moveTo(-r*1.22,r*.5);c.lineTo(r*.62,-r*.36);c.stroke();
c.strokeStyle='rgba(255,226,182,.32)';c.lineWidth=r*.055;
c.beginPath();c.moveTo(-r*1.1,r*.42);c.lineTo(r*.56,-r*.4);c.stroke();
c.strokeStyle='#3f2a14';c.lineWidth=r*.26;
c.beginPath();c.moveTo(-r*1.22,r*.5);c.lineTo(-r*.86,r*.34);c.stroke();
c.save();c.translate(r*.92,-r*.52);c.rotate(-.46);
const bg=c.createLinearGradient(-r*.5,0,r*.6,0);
bg.addColorStop(0,'#d3a066');bg.addColorStop(.5,'#b07c42');bg.addColorStop(1,'#7a5227');
c.fillStyle=bg;
c.beginPath();c.moveTo(-r*.55,-r*.2);
c.quadraticCurveTo(r*.2,-r*.46,r*.62,-r*.28);
c.quadraticCurveTo(r*.79,0,r*.62,r*.28);
c.quadraticCurveTo(r*.2,r*.46,-r*.55,r*.2);
c.closePath();c.fill();
c.strokeStyle='rgba(40,24,8,.8)';c.lineWidth=1.1;c.stroke();
c.strokeStyle='rgba(255,228,184,.3)';c.lineWidth=r*.05;
c.beginPath();c.moveTo(-r*.4,0);c.lineTo(r*.5,0);c.stroke();
c.strokeStyle='rgba(60,34,12,.35)';c.lineWidth=r*.04;
c.beginPath();c.moveTo(-r*.3,-r*.13);c.lineTo(r*.44,-r*.16);
c.moveTo(-r*.3,r*.13);c.lineTo(r*.44,r*.16);c.stroke();
c.restore();
}else{
c.rotate(-.45);
const ug=c.createLinearGradient(-r,-r*.2,r*.6,r*.2);
ug.addColorStop(0,'#5d3d1e');ug.addColorStop(.5,'#be8949');ug.addColorStop(1,'#7d5529');
c.strokeStyle=ug;c.lineWidth=r*.23;
c.beginPath();c.moveTo(-r*1.05,r*.34);c.lineTo(r*.5,-r*.2);c.stroke();
const bg=c.createLinearGradient(r*.34,-r*.62,r*1.04,r*.22);
bg.addColorStop(0,'#be8949');bg.addColorStop(.55,'#986832');bg.addColorStop(1,'#67431d');
c.fillStyle=bg;c.beginPath();c.roundRect(r*.34,-r*.62,r*.7,r*.84,r*.18);c.fill();
c.strokeStyle='rgba(42,25,8,.85)';c.lineWidth=1.1;c.stroke();
c.strokeStyle='rgba(255,226,180,.28)';c.lineWidth=r*.05;
c.beginPath();c.moveTo(r*.44,-r*.52);c.lineTo(r*.44,r*.12);c.stroke();
}
c.restore();
}
/* ---------- ИКОНКИ ОДЕЖДЫ ---------- */
function drawWear(c,k,r,col){
const st=WEAR[k].draw||WEAR[k].s,dark=shadeHex(col,-.32),light=shadeHex(col,.32);
const bodyGrad=(x0,y0,x1,y1)=>{
const g=c.createLinearGradient(x0,y0,x1,y1);
g.addColorStop(0,light);g.addColorStop(.5,col);g.addColorStop(1,dark);
return g;
};
c.save();c.lineJoin='round';c.lineWidth=1.05;
if(WEAR[k].diver){
const base='#16323f',acc='#5fd0c8';
if(st==='divermask'){
c.fillStyle='#0e2530';c.beginPath();c.roundRect(-r*.95,-r*.72,r*1.9,r*1.4,r*.4);c.fill();
const vg=c.createLinearGradient(-r*.7,-r*.5,r*.7,r*.3);
vg.addColorStop(0,'rgba(210,245,255,.92)');vg.addColorStop(1,'rgba(95,185,215,.72)');
c.fillStyle=vg;c.beginPath();c.roundRect(-r*.7,-r*.5,r*1.4,r*.8,r*.26);c.fill();
c.fillStyle='rgba(255,255,255,.65)';c.beginPath();c.ellipse(-r*.3,-r*.24,r*.24,r*.14,-.4,0,TAU);c.fill();
c.strokeStyle=acc;c.lineWidth=r*.15;
c.beginPath();c.moveTo(-r*.95,-r*.1);c.lineTo(-r*1.3,-r*.24);c.moveTo(r*.95,-r*.1);c.lineTo(r*1.3,-r*.24);c.stroke();
c.strokeStyle='#0e2530';c.lineWidth=r*.2;
c.beginPath();c.moveTo(r*.7,r*.6);c.quadraticCurveTo(r*1.2,r*.95,r*.6,r*1.2);c.stroke();
}else if(st==='divertop'||st==='diverpants'){
const ng=c.createLinearGradient(-r*.8,-r*.7,r*.8,r*.7);
ng.addColorStop(0,'#244e61');ng.addColorStop(.5,base);ng.addColorStop(1,'#0c1e27');
c.fillStyle=ng;
if(st==='divertop'){
c.beginPath();c.roundRect(-r*.62,-r*.78,r*1.24,r*1.56,r*.24);c.fill();
c.beginPath();c.roundRect(-r*1.12,-r*.7,r*.5,r*1.0,r*.18);c.fill();
c.beginPath();c.roundRect(r*.62,-r*.7,r*.5,r*1.0,r*.18);c.fill();
c.strokeStyle=acc;c.lineWidth=r*.13;c.beginPath();c.moveTo(0,-r*.7);c.lineTo(0,r*.72);c.stroke();
c.fillStyle=acc;c.globalAlpha=.55;c.fillRect(-r*.6,r*.3,r*1.2,r*.14);c.globalAlpha=1;
}else{
c.beginPath();c.roundRect(-r*.58,-r*.8,r*1.16,r*.44,r*.14);c.fill();
c.beginPath();c.roundRect(-r*.56,-r*.42,r*.46,r*1.3,r*.14);c.fill();
c.beginPath();c.roundRect(r*.1,-r*.42,r*.46,r*1.3,r*.14);c.fill();
c.strokeStyle=acc;c.lineWidth=r*.1;c.beginPath();c.moveTo(-r*.34,-r*.3);c.lineTo(-r*.34,r*.8);c.moveTo(r*.34,-r*.3);c.lineTo(r*.34,r*.8);c.stroke();
}
}else if(st==='divergloves'){
for(const s of[-1,1]){const x=s*r*.46;
c.fillStyle=base;c.beginPath();c.roundRect(x-r*.32,-r*.46,r*.64,r*.9,r*.2);c.fill();
c.fillStyle=acc;c.beginPath();c.roundRect(x-r*.3,r*.24,r*.6,r*.2,r*.08);c.fill();
}
}else{
for(const s of[-1,1]){const x=s*r*.5;
c.fillStyle='#0e2530';c.beginPath();c.roundRect(x-r*.26,-r*.75,r*.52,r*.62,r*.16);c.fill();
const fg=c.createLinearGradient(x-r*.35,0,x+r*.35,0);
fg.addColorStop(0,'#4fc3f7');fg.addColorStop(.5,'#2fa8e0');fg.addColorStop(1,'#186f99');
c.fillStyle=fg;
c.beginPath();c.moveTo(x-r*.3,-r*.2);c.quadraticCurveTo(x-r*.42,r*.9,x-r*.1,r*1.15);
c.lineTo(x+r*.24,r*1.1);c.quadraticCurveTo(x+r*.4,r*.5,x+r*.3,-r*.2);c.closePath();c.fill();
c.strokeStyle='rgba(255,255,255,.4)';c.lineWidth=r*.08;
c.beginPath();c.moveTo(x,-r*.1);c.lineTo(x+r*.04,r*1.0);c.stroke();
}
}
c.restore();return;
}
if(st==='cap'){
c.fillStyle=bodyGrad(-r*.85,-r*.7,r*.85,r*.15);c.beginPath();c.arc(0,r*.15,r*.85,Math.PI,0);c.closePath();c.fill();
c.strokeStyle='rgba(20,24,28,.45)';c.stroke();
c.fillStyle=dark;c.beginPath();c.ellipse(r*.55,r*.2,r*.75,r*.26,0,0,TAU);c.fill();
c.fillStyle=light;c.beginPath();c.arc(0,-r*.58,r*.16,0,TAU);c.fill();
}else if(st==='beanie'){
c.fillStyle=bodyGrad(-r*.82,-r*.72,r*.82,r*.1);c.beginPath();c.arc(0,r*.1,r*.82,Math.PI,0);c.closePath();c.fill();
c.strokeStyle='rgba(20,24,28,.45)';c.stroke();
c.fillStyle=dark;c.beginPath();c.roundRect(-r*.9,r*.05,r*1.8,r*.42,r*.2);c.fill();
c.fillStyle=light;c.beginPath();c.arc(0,-r*.78,r*.24,0,TAU);c.fill();
}else if(st==='bandana'){
c.fillStyle=bodyGrad(-r*1.0,-r*.6,r*1.0,r*.5);
c.beginPath();c.moveTo(-r*1.02,r*.12);
c.quadraticCurveTo(0,-r*.98,r*1.02,r*.12);
c.quadraticCurveTo(0,r*.52,-r*1.02,r*.12);
c.closePath();c.fill();
c.strokeStyle='rgba(20,24,28,.45)';c.stroke();
c.save();
c.beginPath();c.moveTo(-r*1.02,r*.12);
c.quadraticCurveTo(0,-r*.98,r*1.02,r*.12);
c.quadraticCurveTo(0,r*.52,-r*1.02,r*.12);c.closePath();c.clip();
c.fillStyle=light;c.globalAlpha=.5;
for(const p of[[-r*.5,-r*.16],[-r*.16,-r*.44],[r*.2,-r*.44],[r*.54,-r*.16],[-r*.32,r*.08],[r*.04,r*.1],[r*.4,r*.08]]){
c.beginPath();c.arc(p[0],p[1],r*.085,0,TAU);c.fill();
}
c.globalAlpha=1;c.restore();
c.fillStyle=dark;c.beginPath();c.arc(r*.94,r*.2,r*.22,0,TAU);c.fill();
c.fillStyle=col;c.beginPath();c.moveTo(r*.98,r*.24);c.quadraticCurveTo(r*1.42,r*.52,r*1.16,r*.98);
c.quadraticCurveTo(r*.96,r*.6,r*.84,r*.36);c.closePath();c.fill();
c.beginPath();c.moveTo(r*.86,r*.3);c.quadraticCurveTo(r*.7,r*.76,r*.42,r*.94);
c.quadraticCurveTo(r*.62,r*.5,r*.72,r*.28);c.closePath();c.fill();
c.strokeStyle='rgba(20,24,28,.4)';c.lineWidth=.9;
c.beginPath();c.moveTo(-r*.98,r*.14);c.quadraticCurveTo(0,r*.46,r*.98,r*.14);c.stroke();
}else if(st==='straw'){
c.fillStyle=dark;c.beginPath();c.ellipse(0,r*.28,r*1.15,r*.34,0,0,TAU);c.fill();
c.fillStyle=bodyGrad(-r*.66,-r*.55,r*.66,r*.1);c.beginPath();c.arc(0,r*.1,r*.66,Math.PI,0);c.closePath();c.fill();
c.fillStyle='#963325';c.fillRect(-r*.66,-r*.1,r*1.32,r*.2);
}else if(st==='pirate'){
c.fillStyle=bodyGrad(-r*1.1,-r*.7,r*1.1,r*.3);
c.beginPath();c.moveTo(-r*1.1,r*.3);c.quadraticCurveTo(-r*.5,-r*.95,0,-r*.45);
c.quadraticCurveTo(r*.5,-r*.95,r*1.1,r*.3);c.quadraticCurveTo(0,r*.05,-r*1.1,r*.3);c.fill();
c.strokeStyle='#d4ad42';c.lineWidth=1.2;
c.beginPath();c.moveTo(-r*1.05,r*.28);c.quadraticCurveTo(0,r*.02,r*1.05,r*.28);c.stroke();
c.fillStyle='#f2efe8';c.beginPath();c.arc(0,-r*.28,r*.18,0,TAU);c.fill();
}else if(st==='captain'){
c.fillStyle=bodyGrad(-r*.8,-r*.75,r*.8,r*.02);c.beginPath();c.arc(0,r*.02,r*.8,Math.PI,0);c.closePath();c.fill();
c.fillStyle='#22303c';c.fillRect(-r*.86,-r*.02,r*1.72,r*.24);
c.beginPath();c.ellipse(r*.2,r*.34,r*.9,r*.24,0,0,TAU);c.fill();
c.fillStyle='#d4ad42';c.beginPath();c.arc(0,-r*.24,r*.16,0,TAU);c.fill();
}else if(st==='tee'||st==='long'||st==='jacket'||st==='hoodie'||st==='vest'||st==='tank'){
if(st==='tank'){
c.fillStyle=bodyGrad(-r*.6,-r*.7,r*.6,r*.85);
c.beginPath();c.moveTo(-r*.56,-r*.5);
c.quadraticCurveTo(-r*.52,-r*.76,-r*.34,-r*.76);
c.quadraticCurveTo(-r*.2,-r*.38,0,-r*.38);
c.quadraticCurveTo(r*.2,-r*.38,r*.34,-r*.76);
c.quadraticCurveTo(r*.52,-r*.76,r*.56,-r*.5);
c.lineTo(r*.62,r*.78);c.quadraticCurveTo(0,r*.98,-r*.62,r*.78);
c.closePath();c.fill();
c.strokeStyle='rgba(15,20,25,.42)';c.stroke();
c.strokeStyle=light;c.lineWidth=r*.09;
c.beginPath();c.moveTo(-r*.33,-r*.7);c.quadraticCurveTo(-r*.2,-r*.4,0,-r*.4);
c.quadraticCurveTo(r*.2,-r*.4,r*.33,-r*.7);c.stroke();
c.globalAlpha=.45;c.fillStyle=dark;c.fillRect(-r*.6,r*.52,r*1.2,r*.12);c.globalAlpha=1;
}else{
const sleeves=st==='tee'||st==='vest'?r*.42:r*.95;
c.fillStyle=bodyGrad(-r*.9,-r*.72,r*.9,r*.78);
c.beginPath();c.roundRect(-r*.62,-r*.72,r*1.24,r*1.5,r*.22);c.fill();
c.beginPath();c.roundRect(-r*.62-sleeves*.55,-r*.66,sleeves*.6,r*.8,r*.16);c.fill();
c.beginPath();c.roundRect(r*.62-sleeves*.05,-r*.66,sleeves*.6,r*.8,r*.16);c.fill();
c.strokeStyle='rgba(15,20,25,.42)';
c.beginPath();c.roundRect(-r*.62,-r*.72,r*1.24,r*1.5,r*.22);c.stroke();
if(st==='jacket'){
c.fillStyle=dark;c.beginPath();c.moveTo(-r*.16,-r*.72);c.lineTo(r*.16,-r*.72);c.lineTo(0,r*.78);c.closePath();c.fill();
c.strokeStyle=light;c.lineWidth=1.1;c.beginPath();c.moveTo(0,-r*.6);c.lineTo(0,r*.7);c.stroke();
c.fillStyle=dark;c.fillRect(-r*.5,r*.24,r*.3,r*.22);c.fillRect(r*.2,r*.24,r*.3,r*.22);
}else if(st==='hoodie'){
c.fillStyle=dark;c.beginPath();c.ellipse(0,-r*.66,r*.44,r*.24,0,0,TAU);c.fill();
c.fillStyle=light;c.beginPath();c.roundRect(-r*.34,r*.1,r*.68,r*.4,r*.12);c.fill();
}else if(st==='vest'){
c.fillStyle=dark;c.beginPath();c.moveTo(-r*.2,-r*.72);c.lineTo(r*.2,-r*.72);c.lineTo(0,r*.3);c.closePath();c.fill();
c.fillStyle='#d4ad42';c.fillRect(-r*.42,-r*.1,r*.12,r*.12);c.fillRect(r*.3,-r*.1,r*.12,r*.12);
}else if(st==='long'){
c.globalAlpha=.65;c.fillStyle=light;c.fillRect(-r*.6,-r*.1,r*1.2,r*.12);c.fillRect(-r*.6,r*.24,r*1.2,r*.12);c.globalAlpha=1;
}
}
}else if(st==='pants'||st==='shorts'||st==='rolled'){
const len=st==='shorts'?r*.42:r*.92;
c.fillStyle=bodyGrad(-r*.6,-r*.8,r*.6,r*.5);
c.beginPath();c.roundRect(-r*.56,-r*.8,r*1.12,r*.42,r*.12);c.fill();
c.beginPath();c.roundRect(-r*.54,-r*.44,r*.44,len+r*.44,r*.12);c.fill();
c.beginPath();c.roundRect(r*.1,-r*.44,r*.44,len+r*.44,r*.12);c.fill();
c.strokeStyle='rgba(15,20,25,.42)';c.beginPath();c.roundRect(-r*.54,-r*.44,r*.44,len+r*.44,r*.12);c.roundRect(r*.1,-r*.44,r*.44,len+r*.44,r*.12);c.stroke();
c.fillStyle='#16110c';c.fillRect(-r*.56,-r*.82,r*1.12,r*.14);
c.fillStyle='#d4ad42';c.fillRect(-r*.09,-r*.84,r*.18,r*.18);
if(st==='rolled'){
c.fillStyle=light;c.fillRect(-r*.54,r*.72,r*.44,r*.18);c.fillRect(r*.1,r*.72,r*.44,r*.18);
}
}else if(st==='boots'||st==='sneakers'||st==='sandals'){
for(const s of[-1,1]){const x=s*r*.46;
if(st==='boots'){
c.fillStyle=dark;c.beginPath();c.roundRect(x-r*.26,-r*.86,r*.52,r*.86,r*.12);c.fill();
c.fillStyle=bodyGrad(x-r*.3,-r*.1,x+r*.42,r*.4);c.beginPath();c.roundRect(x-r*.3,-r*.1,r*.72,r*.5,[r*.1,r*.22,r*.1,r*.1]);c.fill();
c.fillStyle='#16110c';c.fillRect(x-r*.32,r*.34,r*.78,r*.16);
}else if(st==='sneakers'){
c.fillStyle=bodyGrad(x-r*.32,-r*.34,x+r*.42,r*.32);c.beginPath();c.roundRect(x-r*.32,-r*.34,r*.74,r*.66,[r*.14,r*.26,r*.12,r*.12]);c.fill();
c.fillStyle='#f6f6f2';c.fillRect(x-r*.34,r*.24,r*.8,r*.2);c.fillRect(x-r*.16,-r*.14,r*.3,r*.1);
}else{
c.fillStyle='#e6b286';c.beginPath();c.ellipse(x,r*.16,r*.34,r*.2,0,0,TAU);c.fill();
c.strokeStyle=col;c.lineWidth=1.4;
c.beginPath();c.moveTo(x-r*.3,r*.3);c.lineTo(x+r*.34,r*.3);
c.moveTo(x-r*.16,-r*.06);c.lineTo(x+r*.18,r*.18);c.stroke();
}
}
}else{
for(const s of[-1,1]){const x=s*r*.44;
c.fillStyle=bodyGrad(x-r*.32,-r*.42,x+r*.32,r*.42);
if(st==='mittens'){
c.beginPath();c.ellipse(x,0,r*.34,r*.46,0,0,TAU);c.fill();
c.fillStyle=dark;c.beginPath();c.roundRect(x-r*.3,r*.3,r*.6,r*.24,r*.1);c.fill();
}else{
c.beginPath();c.roundRect(x-r*.3,-r*.42,r*.6,r*.78,r*.16);c.fill();
c.fillStyle=dark;c.beginPath();c.roundRect(x-r*.28,r*.24,r*.56,r*.22,r*.08);c.fill();
if(st==='fingerless'){c.fillStyle='#e6b286';c.beginPath();c.arc(x,-r*.4,r*.16,0,TAU);c.fill()}
}
}
}
c.restore();
}
function drawDrop(c,x,y,s){
c.save();c.fillStyle='#55c3ff';c.strokeStyle='#08324f';c.lineWidth=1;
c.beginPath();c.moveTo(x,y-s);c.quadraticCurveTo(x+s,y+s*.2,x,y+s*.7);c.quadraticCurveTo(x-s,y+s*.2,x,y-s);
c.fill();c.stroke();c.restore();
}
/* ---------- влажность вещей ---------- */
const player=()=>window.RaftPlayer,myself=()=>typeof ME!=='undefined'?ME:(D&&D.me?D.me():null);
function invWet(k,w){
const d=WEAR[k],P=player();
if(!d)return(w&&w.wet)||0;
const known=P&&P.wetOf?P.wetOf(myself(),d.slot,d.s,w&&w.c,w&&w.wet):null;
return known!=null?known:(w&&w.wet)||0;
}
const withWet=c=>c&&WEAR[c.k]?Object.assign({},c,{w:Object.assign({},c.w,{wet:invWet(c.k,c.w)})}):c;
function wetBar(c,wet,y,half,h){
if(!(wet>.02))return;
c.save();
c.fillStyle='rgba(4,18,30,.85)';c.beginPath();c.roundRect(-half-1,y-1,half*2+2,h+2,(h+2)/2);c.fill();
c.fillStyle='#4cc3ff';c.beginPath();c.roundRect(-half,y,Math.max(h,half*2*Math.min(1,wet)),h,h/2);c.fill();
c.restore();
}
function icon(c,k,r,w,world){
if(CUSTOM[k]){CUSTOM[k].draw(c,k,r,w);return}
if(TOOL[k]){drawTool(c,k,r);return}
if(WEAR[k]){
const amount=world?(w&&w.wet)||0:invWet(k,w),wet=amount>WET_MIN,base=(w&&w.c)||'#c9a45a';
drawWear(c,k,r,wet?shadeHex(base,-.3):base);
if(wet&&!world)drawDrop(c,r*.85,-r*.55,r*.42);
if(!world)wetBar(c,amount,r*.86,r,Math.max(2.5,r*.26));
return;
}
c.save();c.lineJoin='round';c.lineCap='round';
if(k==='wood'){
const d=c.createLinearGradient(0,-r*.5,0,r*.5);
d.addColorStop(0,'#d29b62');d.addColorStop(.5,'#a66f3d');d.addColorStop(1,'#6d421d');
c.fillStyle=d;c.beginPath();c.roundRect(-r*1.3,-r*.45,r*2.6,r*.9,3.5);c.fill();
c.strokeStyle='rgba(45,22,7,.65)';c.lineWidth=1.1;c.stroke();
c.strokeStyle='rgba(255,224,180,.28)';c.lineWidth=.9;
c.beginPath();c.moveTo(-r*1.22,-r*.34);c.lineTo(r*1.22,-r*.34);c.stroke();
c.strokeStyle='rgba(60,30,10,.45)';c.lineWidth=1;
for(let i=-1;i<=1;i++){
c.beginPath();c.moveTo(-r*1.2,i*r*.22);
c.bezierCurveTo(-r*.4,i*r*.22+2,r*.4,i*r*.22-2,r*1.2,i*r*.22);c.stroke();
}
c.fillStyle='#3f2611';[-1,1].forEach(s=>{c.beginPath();c.arc(s*r,0,r*.13,0,7);c.fill()});
}else if(k==='plastic'){
const pg=c.createLinearGradient(-r*1.2,-r*.5,r*1.2,r*.5);
pg.addColorStop(0,'rgba(210,242,255,.78)');pg.addColorStop(.5,'rgba(135,205,240,.52)');pg.addColorStop(1,'rgba(85,165,215,.68)');
c.fillStyle=pg;c.strokeStyle='rgba(255,255,255,.88)';c.lineWidth=1.2;
c.beginPath();c.roundRect(-r*1.2,-r*.5,r*1.6,r,r*.35);c.fill();c.stroke();
c.beginPath();c.roundRect(r*.4,-r*.22,r*.5,r*.44,2);c.fill();c.stroke();
c.fillStyle='#eef5f9';c.fillRect(r*.9,-r*.26,r*.35,r*.52);
c.fillStyle='rgba(55,135,198,.58)';c.fillRect(-r*.9,-r*.5,r*.25,r);
c.strokeStyle='rgba(255,255,255,.7)';c.lineWidth=.9;
c.beginPath();c.moveTo(-r*1.05,-r*.24);c.lineTo(r*.25,-r*.24);c.stroke();
}else if(k==='leaf'){
const d=c.createLinearGradient(-r,-r*.9,r,r*.9);
d.addColorStop(0,'#2b732b');d.addColorStop(.55,'#5da838');d.addColorStop(1,'#8fd154');
c.fillStyle=d;c.beginPath();c.moveTo(-r*1.4,0);
c.quadraticCurveTo(0,-r*1.2,r*1.4,0);c.quadraticCurveTo(0,r*1.2,-r*1.4,0);c.fill();
c.strokeStyle='rgba(20,58,20,.72)';c.lineWidth=1.1;c.stroke();
c.strokeStyle='rgba(215,250,175,.45)';c.lineWidth=1;
c.beginPath();c.moveTo(-r*1.25,0);c.lineTo(r*1.25,0);c.stroke();
c.strokeStyle='rgba(22,64,22,.45)';c.lineWidth=.85;
for(const ox of[-r*.55,0,r*.55]){
c.beginPath();c.moveTo(ox,0);c.lineTo(ox+r*.25,-r*.45);
c.moveTo(ox,0);c.lineTo(ox+r*.25,r*.45);c.stroke();
}
}else if(k==='rope'){
c.lineWidth=r*.3;c.strokeStyle='rgba(45,30,10,.35)';
[.85,.5,.18].forEach(m=>{c.beginPath();c.arc(0,r*.06,r*m,0,7);c.stroke()});
const rg=c.createLinearGradient(-r,-r,r,r);
rg.addColorStop(0,'#e2c68b');rg.addColorStop(.5,'#c4a264');rg.addColorStop(1,'#8e6f3a');
c.lineWidth=r*.27;c.strokeStyle=rg;
[.85,.5,.18].forEach(m=>{c.beginPath();c.arc(0,0,r*m,0,7);c.stroke()});
}else if(k==='scrap'){
const d=c.createLinearGradient(-r,-r,r*1.1,r*1.1);
d.addColorStop(0,'#d4dde2');d.addColorStop(.45,'#8d99a1');d.addColorStop(1,'#4d575e');
c.fillStyle=d;c.beginPath();c.moveTo(-r,-r*.6);c.lineTo(r*.4,-r*.9);c.lineTo(r*1.1,-r*.1);
c.lineTo(r*.7,r*.8);c.lineTo(-r*.6,r*.7);c.lineTo(-r*1.1,r*.1);c.closePath();c.fill();
c.strokeStyle='rgba(28,34,39,.72)';c.lineWidth=1.15;c.stroke();
c.strokeStyle='rgba(255,255,255,.45)';c.lineWidth=.9;
c.beginPath();c.moveTo(-r*.85,-r*.52);c.lineTo(r*.35,-r*.78);c.lineTo(r*.92,-r*.14);c.stroke();
c.fillStyle='rgba(168,78,26,.65)';c.beginPath();c.arc(r*.4,r*.3,r*.35,0,7);c.fill();
}else if(k==='cloth'){
const cg=c.createLinearGradient(-r,-r*.8,r,r*.8);
cg.addColorStop(0,'#f4f6f8');cg.addColorStop(.55,'#d6dce0');cg.addColorStop(1,'#aeb7be');
c.fillStyle=cg;c.beginPath();c.moveTo(-r,-r*.7);
c.quadraticCurveTo(0,-r*1.1,r,-r*.6);c.lineTo(r*1.1,0);c.lineTo(r*.8,r*.2);c.lineTo(r,r*.7);
c.quadraticCurveTo(0,r*.4,-r,r*.8);c.lineTo(-r*.8,0);c.closePath();c.fill();
c.strokeStyle='rgba(55,65,75,.45)';c.lineWidth=1;c.stroke();
c.strokeStyle='rgba(186,58,58,.82)';c.lineWidth=2;
c.beginPath();c.moveTo(-r*.8,-r*.1);c.quadraticCurveTo(0,-r*.3,r*.9,0);c.stroke();
}else if(k==='can'){
const d=c.createLinearGradient(-r*.7,0,r*.7,0);
d.addColorStop(0,'#78838a');d.addColorStop(.32,'#f2f6f8');d.addColorStop(.68,'#aeb8bf');d.addColorStop(1,'#5f6970');
c.fillStyle=d;c.beginPath();c.roundRect(-r*.7,-r*.9,r*1.4,r*1.8,3.5);c.fill();
c.strokeStyle='rgba(30,36,42,.65)';c.lineWidth=1.1;c.stroke();
c.fillStyle='#c4392b';c.fillRect(-r*.68,-r*.3,r*1.36,r*.6);
c.fillStyle='#dfe6ea';c.beginPath();c.ellipse(0,-r*.86,r*.66,r*.18,0,0,TAU);c.fill();
}else if(k==='glass'){
const gg=c.createLinearGradient(-r*1.2,-r*.5,r*1.1,r*.5);
gg.addColorStop(0,'rgba(145,235,175,.78)');gg.addColorStop(.5,'rgba(72,168,106,.56)');gg.addColorStop(1,'rgba(42,118,72,.74)');
c.fillStyle=gg;c.strokeStyle='rgba(225,255,235,.88)';c.lineWidth=1.2;
c.beginPath();c.roundRect(-r*1.2,-r*.5,r*1.5,r,r*.3);c.fill();c.stroke();
c.beginPath();c.roundRect(r*.3,-r*.2,r*.8,r*.4,2);c.fill();c.stroke();
c.strokeStyle='rgba(255,255,255,.72)';c.lineWidth=.9;
c.beginPath();c.moveTo(-r*1.02,-r*.24);c.lineTo(r*.14,-r*.24);c.stroke();
}else if(k==='net'){
c.strokeStyle='rgba(28,36,24,.35)';c.lineWidth=2.4;
c.beginPath();c.ellipse(0,r*.06,r*1.3,r*.95,0,0,7);c.stroke();
c.strokeStyle='#8e9c7e';c.lineWidth=1.35;c.save();
c.beginPath();c.ellipse(0,0,r*1.3,r*.95,0,0,7);c.clip();
for(let i=-5;i<=5;i++){
c.beginPath();c.moveTo(i*r*.4-r*1.5,-r*1.5);c.lineTo(i*r*.4+r*1.5,r*1.5);
c.moveTo(i*r*.4+r*1.5,-r*1.5);c.lineTo(i*r*.4-r*1.5,r*1.5);c.stroke();
}
c.restore();c.lineWidth=2.1;c.strokeStyle='#a5b393';
c.beginPath();c.ellipse(0,0,r*1.3,r*.95,0,0,7);c.stroke();
}else if(k==='circuit'){
const bg=c.createLinearGradient(-r*1.1,-r*.8,r*1.1,r*.8);
bg.addColorStop(0,'#278959');bg.addColorStop(1,'#144d31');
c.fillStyle=bg;c.beginPath();c.roundRect(-r*1.1,-r*.8,r*2.2,r*1.6,3.5);c.fill();
c.strokeStyle='rgba(12,38,24,.75)';c.lineWidth=1.1;c.stroke();
c.strokeStyle='#e5be54';c.lineWidth=1.05;
c.beginPath();c.moveTo(-r,-r*.4);c.lineTo(-r*.5,-r*.4);c.lineTo(-r*.3,-r*.1);
c.moveTo(r,r*.4);c.lineTo(r*.5,r*.4);c.lineTo(r*.3,r*.1);c.stroke();
c.fillStyle='#1a1e22';c.fillRect(-r*.35,-r*.35,r*.7,r*.7);
c.fillStyle='rgba(255,255,255,.35)';c.fillRect(-r*.28,-r*.28,r*.22,r*.12);
}else if(k==='crate'){
const cg=c.createLinearGradient(-r*.95,-r*.95,r*.95,r*.95);
cg.addColorStop(0,'#c68f4f');cg.addColorStop(.55,'#a37039');cg.addColorStop(1,'#6f481f');
c.fillStyle=cg;c.fillRect(-r*.95,-r*.95,r*1.9,r*1.9);
c.strokeStyle='#4e2f14';c.lineWidth=2.1;c.strokeRect(-r*.95,-r*.95,r*1.9,r*1.9);
c.strokeStyle='rgba(255,224,180,.28)';c.lineWidth=1;
c.strokeRect(-r*.78,-r*.78,r*1.56,r*1.56);
c.strokeStyle='#5c3a1c';c.lineWidth=1.6;
c.beginPath();c.moveTo(-r*.95,-r*.95);c.lineTo(r*.95,r*.95);
c.moveTo(r*.95,-r*.95);c.lineTo(-r*.95,r*.95);c.stroke();
}else if(k==='chest'){
const bg=c.createLinearGradient(-r*1.1,-r*.3,r*1.1,r*.8);
bg.addColorStop(0,'#824e25');bg.addColorStop(1,'#4d2b11');
c.fillStyle=bg;c.beginPath();c.roundRect(-r*1.1,-r*.3,r*2.2,r*1.1,3.5);c.fill();
c.strokeStyle='rgba(34,18,6,.75)';c.lineWidth=1.1;c.stroke();
const lg=c.createLinearGradient(0,-r*1.3,0,-r*.3);
lg.addColorStop(0,'#a66b3a');lg.addColorStop(1,'#734420');
c.fillStyle=lg;c.beginPath();c.moveTo(-r*1.1,-r*.3);
c.quadraticCurveTo(0,-r*1.4,r*1.1,-r*.3);c.closePath();c.fill();
c.strokeStyle='rgba(34,18,6,.75)';c.stroke();
c.strokeStyle='#dfb548';c.lineWidth=2.5;
[-.6,.6].forEach(m=>{c.beginPath();c.moveTo(m*r,-r*.85);c.lineTo(m*r,r*.8);c.stroke()});
c.fillStyle='#f0ca5b';c.beginPath();c.arc(0,r*.12,r*.18,0,TAU);c.fill();
}else if(k==='barrel'){
const d=c.createLinearGradient(-r*.85,0,r*.85,0);
d.addColorStop(0,'#772419');d.addColorStop(.32,'#e3654e');d.addColorStop(.68,'#b53e2b');d.addColorStop(1,'#5c1910');
c.fillStyle=d;c.beginPath();c.roundRect(-r*.85,-r*1.05,r*1.7,r*2.1,r*.5);c.fill();
c.strokeStyle='rgba(36,12,8,.75)';c.lineWidth=1.1;c.stroke();
c.strokeStyle='#2b3338';c.lineWidth=2.1;
[-.6,0,.6].forEach(m=>{c.beginPath();c.ellipse(0,m*r,r*.85,r*.18,0,0,7);c.stroke()});
c.fillStyle='rgba(255,220,205,.24)';c.beginPath();c.ellipse(-r*.34,0,r*.14,r*.82,0,0,TAU);c.fill();
}else if(k==='stone'){
const sg=c.createLinearGradient(-r,-r*.9,r*1.05,r*.95);
sg.addColorStop(0,'#b8b5ae');sg.addColorStop(.52,'#7c7a74');sg.addColorStop(1,'#474642');
c.fillStyle=sg;c.beginPath();c.moveTo(-r*1.05,r*.12);c.quadraticCurveTo(-r*.92,-r*.85,-r*.15,-r*.92);
c.quadraticCurveTo(r*.75,-r*.85,r*1.08,-.1);c.quadraticCurveTo(r*.88,r*.82,.1,r*.88);
c.quadraticCurveTo(-r*.84,r*.8,-r*1.05,r*.12);c.closePath();c.fill();
c.strokeStyle='rgba(22,21,19,.72)';c.lineWidth=1.1;c.stroke();
c.fillStyle='rgba(235,233,225,.28)';c.beginPath();c.ellipse(-r*.28,-r*.32,r*.38,r*.2,-.35,0,TAU);c.fill();
}else{
const ug=c.createLinearGradient(-r,-r,r,r);
ug.addColorStop(0,'#9fb2c0');ug.addColorStop(1,'#5b6b78');
c.fillStyle=ug;c.beginPath();c.roundRect(-r*.95,-r*.8,r*1.9,r*1.6,r*.22);c.fill();
c.strokeStyle='rgba(18,26,32,.7)';c.lineWidth=1.1;c.stroke();
c.strokeStyle='rgba(230,244,252,.5)';c.lineWidth=r*.12;
c.beginPath();c.moveTo(-r*.95,0);c.lineTo(r*.95,0);c.moveTo(0,-r*.8);c.lineTo(0,r*.8);c.stroke();
}
c.restore();
}
function bodyFor(k){
if(BODY[k])return BODY[k];
return CONT[k]?{rad:15,mass:2.2}:isUnique(k)?{rad:13,mass:.9}:{rad:12,mass:1};
}
/* ---------- выбор предметов по данным каталога ---------- */
function pickRes(rare){
const e={};let s=0;
for(const k in ALLW){
if(CONT[k]||isUnique(k)||CRAFT_ONLY.has(k)||CHEST_ONLY.has(k))continue;
e[k]=ALLW[k]*(rare&&RARE_BOOST.includes(k)?RARE_MULT:1);s+=e[k];
}
if(rare)for(const k of CHEST_ONLY){const w=Math.max(6,Math.round(s*.22));e[k]=w;s+=w}
if(!(s>0))return 'wood';
let r=Math.random()*s;for(const k in e){if((r-=e[k])<0)return k}return 'wood';
}
function pick(){
let s=0;
for(const k in ALLW)if(!isUnique(k)&&!CRAFT_ONLY.has(k)&&!CHEST_ONLY.has(k))s+=ALLW[k];
if(!(s>0))return 'wood';
let r=Math.random()*s;
for(const k in ALLW){
if(isUnique(k)||CRAFT_ONLY.has(k)||CHEST_ONLY.has(k))continue;
if((r-=ALLW[k])<0)return k;
}
return 'wood';
}
function pickWear(){
const ks=Object.keys(WEAR).filter(k=>!WEAR[k].diver&&(WEAR[k].w||0)>0);
if(!ks.length)return null;
let s=0;for(const k of ks)s+=WEAR[k].w;
let r=Math.random()*s;
for(const k of ks){if((r-=WEAR[k].w)<0)return k}
return ks[0];
}
function wpickD(b,seed,salt){
let s=0;
for(const k in b){if(CRAFT_ONLY.has(k)||CHEST_ONLY.has(k))continue;s+=b[k]}
if(!(s>0))return 'wood';
let r=hs(seed,salt)*s;
for(const k in b){if(CRAFT_ONLY.has(k)||CHEST_ONLY.has(k))continue;if((r-=b[k])<0)return k}
return 'wood';
}
function flowTarget(){const v=D.viewport();return Math.max(7,Math.min(22,Math.round(v.w*v.h/30000)))}
function flowInterval(){
const v=D.viewport(),rs=D.raftSpeed();
if(!(rs>0))return 999999;
return Math.max(.9,Math.min(8,((v.w/2+LOOT_AHEAD)/Math.max(8,rs))/flowTarget()));
}
function mkItem(o){
const b=bodyFor(o.k);
return Object.assign({id:++IID,k:o.k,n:o.n||1,w:o.w,wx:o.wx,y:o.y,x:o.wx-D.travel(),
vx:0,vy:0,rad:b.rad,mass:b.mass,hitCd:0,px:null,py:0,td:0,
r:o.r!=null?o.r:Math.random()*TAU,ph:o.ph!=null?o.ph:Math.random()*TAU,
hook:false,hb:null,deck:false,rest:false,park:false,deckT:0,age:0,cd:0,fly:0,
isl:null,ii:0,ioy:0,opt:0,ox:0,oy:0,throw:null},o.extra||{});
}
function pushItem(wx,y){
const k=pick();
items.push(mkItem({k,wx,y,w:WEAR[k]?Object.assign(rollWear(k),{wet:(WEAR[k].stats||{}).soak>0?1:0}):undefined}));
}
function spawnFlow(){
if(!catalogReady)return;
const v=D.viewport();
pushItem(D.travel()+v.w/2+60+Math.random()*LOOT_AHEAD,D.camY()+(Math.random()*2-1)*(v.h/2+180));
}
function seedFlow(){
if(!catalogReady){
if(seedQueued)return;
seedQueued=true;const g=worldGen;
whenReady(()=>{seedQueued=false;if(g===worldGen)seedFlow()});
return;
}
if(D.net.on()&&!D.net.host())return;
const v=D.viewport(),n=flowTarget();
for(let i=0;i<n;i++)pushItem(D.travel()+(Math.random()*2-1)*(v.w/2+200),D.camY()+(Math.random()*2-1)*(v.h/2+120));
spawnT=flowInterval()*(.4+Math.random()*.6);
}
/* ---------- ОСТРОВА ---------- */
function islandNodes(isl){return 6+Math.floor(hs(isl.seed,3)*7)}
function seedIsland(isl){
if(!isl||isl._seeded)return;
if(!catalogReady){
if(isl._q)return;
isl._q=true;const g=worldGen;
whenReady(()=>{isl._q=false;if(g===worldGen)seedIsland(isl)});
return;
}
if(D.net.on()&&!D.net.host()){isl._seeded=true;return}
isl._seeded=true;
const bias=isl.bias||{wood:12,leaf:8,rope:6,scrap:6,stone:8,glass:5,can:4,cloth:4};
const n=islandNodes(isl),mask=isl.taken|0;
for(let i=0;i<n;i++){
if(mask&(1<<i))continue;
const id=ISL_ID_BASE+isl.id*100+i;
if(items.some(it=>it.id===id))continue;
const a=hs(isl.seed,10+i)*TAU,rr=isl.r*(0.14+hs(isl.seed,30+i)*0.60);
let ox=Math.cos(a)*rr,oy=Math.sin(a)*rr*.78;
const sd=isl.seed*13.7+i*7.3;
if(window.RaftIslands&&window.RaftIslands.freeSpot)({ox,oy}=window.RaftIslands.freeSpot(isl,ox,oy));
const k=wpickD(bias,isl.seed,50+i);
items.push(mkItem({k,wx:isl.wx+ox,y:isl.y+oy,w:WEAR[k]?rollWearSeeded(k,sd):undefined,
r:hs(sd,3.7)*TAU,ph:hs(sd,9.1)*TAU,
extra:{id,rest:true,isl:isl.id,ii:i,ioy:oy}}));
}
markDirty();
}
function islandMark(it,taken){
if(it&&it.isl!=null&&D.islandMark)D.islandMark(it.isl,it.ii|0,!!taken);
}
function findIslandAt(x,y){
for(const isl of islandList()){
if(!isl)continue;
const ix=(isl.wx!=null?isl.wx:isl.x)-D.travel();
const dx=x-ix,dy=(y-isl.y)/.78;
if(Math.hypot(dx,dy)<=isl.r)return isl;
}
return null;
}
/* ============================================================
СОХРАНЕНИЕ ЛУТА МЕЖДУ СЕССИЯМИ
============================================================ */
const PERSIST_VER=3,PERSIST_MAX=240,PERSIST_EVERY=5000,PERSIST_DEBOUNCE=700,PERSIST_GRACE=260;
let sessionKey=null,restorePending=false,restoreAt=0,persistAt=0,lastPersist=0,prevMode='';
function curMode(){try{return typeof mode!=='undefined'?mode:''}catch(e){return ''}}
function driftNow(){try{return(window.Raft&&Raft.driftY)?Raft.driftY():0}catch(e){return 0}}
function worldKey(){
try{
const w=(typeof CUR!=='undefined'&&CUR&&CUR.world)?CUR.world:null;
if(w)return 'rif_loot_v3_w_'+w;
const c=(typeof CUR!=='undefined'&&CUR&&CUR.char)?CUR.char:null;
return 'rif_loot_v3_s_'+(c||'default');
}catch(e){return 'rif_loot_v3_s_default'}
}
function persistAllowed(){return !!D&&!!D.net&&(!D.net.on()||D.net.host())}
function markDirty(){if(D&&D.dirty)D.dirty();persistAt=nowMs()+PERSIST_DEBOUNCE}
function packPersist(){
const out=[];
for(const it of items){
if(out.length>=PERSIST_MAX)break;
let wx=it.wx,y=it.y;
if(it.throw){wx=it.throw.x1+D.travel();y=it.throw.y1}
out.push({id:it.id,k:it.k,n:it.n||1,w:it.w||null,wx:Math.round(wx),y:Math.round(y),
r:+(it.r||0).toFixed(2),ph:+(it.ph||0).toFixed(2),
deck:it.deck?1:0,rest:it.rest?1:0,isl:it.isl!=null?it.isl:null,ii:it.ii|0,ioy:Math.round(it.ioy||0)});
}
return{v:PERSIST_VER,t:Math.round(D.travel()),d:Math.round(driftNow()),i:out};
}
function persistNow(){
if(!persistAllowed())return false;
const m=curMode();if(m!=='play'&&m!=='pause')return false;
if(!sessionKey)sessionKey=worldKey();
try{localStorage.setItem(sessionKey,JSON.stringify(packPersist()));lastPersist=nowMs();return true}catch(e){return false}
}
function restorePersist(data){
if(!D)return 0;
const arr=Array.isArray(data)?data:(data&&Array.isArray(data.i)?data.i:null);
if(!arr||!arr.length)return 0;
const st=Array.isArray(data)?0:(+data.t||0),sd=Array.isArray(data)?0:(+data.d||0);
const dT=D.travel()-st,dD=driftNow()-sd;
let added=0;
for(const s of arr){
if(!s||!s.k||(!NAME[s.k]&&!CUSTOM[s.k]))continue;
if(items.length>=PERSIST_MAX+80)break;
const islItem=s.id>=ISL_ID_BASE;
if(islItem&&items.some(i=>i.id===s.id))continue;
const b=bodyFor(s.k);
const id=islItem?s.id:++IID;
let wx=+s.wx||0,y=+s.y||0;
if(!islItem){wx+=dT;y-=dD}
items.push({id,k:s.k,n:isUnique(s.k)?1:(s.n||1),w:s.w||undefined,wx,y,x:wx-D.travel(),
vx:0,vy:0,rad:b.rad,mass:b.mass,hitCd:0,px:null,py:0,td:0,
r:+s.r||0,ph:+s.ph||Math.random()*TAU,hook:false,hb:null,cd:.35,
deck:!!s.deck,rest:!!s.rest,park:!s.deck&&!s.rest,deckT:0,age:0,fly:0,
isl:s.isl!=null?s.isl:null,ii:s.ii|0,ioy:+s.ioy||0,opt:0,ox:0,oy:0,throw:null});
added++;
}
if(added&&D.dirty)D.dirty();
return added;
}
function restoreSession(){
if(!sessionKey)sessionKey=worldKey();
try{
const raw=localStorage.getItem(sessionKey);
if(!raw)return 0;
return restorePersist(JSON.parse(raw));
}catch(e){return 0}
}
function clearPersist(){try{localStorage.removeItem(sessionKey||worldKey())}catch(e){}}
function persistTick(){
if(!D)return;
const m=curMode();
if(m!==prevMode){
if(m==='play'&&prevMode!=='play'&&prevMode!=='pause'&&items.length===0){
restorePending=true;restoreAt=nowMs()+PERSIST_GRACE;
}
prevMode=m;
}
if(!persistAllowed()){restorePending=false;sessionKey=null;return}
if(m!=='play'&&m!=='pause')return;
if(!sessionKey)sessionKey=worldKey();
if(restorePending){
if(catalogReady&&nowMs()>=restoreAt){restorePending=false;restoreSession();lastPersist=nowMs()}
return;
}
const t=nowMs();
if(persistAt&&t>=persistAt){persistAt=0;persistNow()}
else if(t-lastPersist>PERSIST_EVERY)persistNow();
}
if(typeof window!=='undefined'){
const flush=()=>{persistNow()};
window.addEventListener('beforeunload',flush);
window.addEventListener('pagehide',flush);
try{document.addEventListener('visibilitychange',()=>{if(document.hidden)persistNow()})}catch(e){}
}
/* ============================================================
БРОСОК ПО ДУГЕ
Полёт создаёт только хост. Гость получает его снапшотом.
Локальных дублирующих предметов нет — повтор невозможен.
============================================================ */
let aimC=null;
(function bindAim(){
if(typeof window==='undefined')return;
const worldTarget=t=>!!t&&(t.tagName==='CANVAS'||t===document.body||t===document.documentElement);
const upd=e=>{if(worldTarget(e.target))aimC={x:e.clientX,y:e.clientY}};
window.addEventListener('pointermove',upd,{passive:true});
window.addEventListener('pointerdown',upd,{passive:true});
})();
function aimWorld(){
if(!aimC||!D||!D.s2w)return null;
try{return D.s2w(aimC.x,aimC.y)}catch(e){return null}
}
function throwPlan(me,aim){
let dx,dy;
if(aim&&isFinite(aim.x)&&isFinite(aim.y)){dx=aim.x-me.x;dy=aim.y-me.y}
else{dx=1;dy=0}
let d=Math.hypot(dx,dy);
if(!(d>1e-3)){dx=1;dy=0;d=1}
const dist=clamp(d,THROW_MIN,THROW_MAX);
return{
x0:me.x,y0:me.y,
x1:me.x+dx/d*dist,y1:me.y+dy/d*dist,
dur:.42+.5*(dist/THROW_MAX),
h:22+dist*.22
};
}
function flightPos(it,now){
const f=it.throw,t=clamp((now-f.t0)/f.dur,0,1);
return{x:f.x0+(f.x1-f.x0)*t,y:f.y0+(f.y1-f.y0)*t,t,lift:4*f.h*t*(1-t)};
}
/* конверт броска внутри w: старый boot.js передаёт только {k,n,w} */
function throwMetaPack(w,meta){
const o=w?Object.assign({},w):{};
o.__t=[meta.from,Math.round(meta.x0),Math.round(meta.y0),
Math.round(meta.dur*1000),Math.round(meta.h),meta.tid];
return o;
}
function throwMetaTake(c){
const w=c&&c.w;
if(!w||!Array.isArray(w.__t))return null;
const a=w.__t;
const meta={from:a[0],x0:+a[1],y0:+a[2],dur:+a[3],h:+a[4],tid:a[5]};
const rest=Object.assign({},w);delete rest.__t;
c.w=(rest.c||rest.c2||rest.wet!=null)?rest:null;
return meta;
}
function startThrow(c,plan,opts){
const o=opts||{};
const nid=IID+1;
const tid=o.tid!=null?o.tid:null;
const seed=tid!=null?tid:nid;
const th={t0:D.time(),srcT0:null,dur:plan.dur,x0:plan.x0,y0:plan.y0,x1:plan.x1,y1:plan.y1,
h:plan.h,spin:(hs(seed,8.8)-.5)*11,tid};
const it=mkItem({k:c.k,n:isUnique(c.k)?1:(c.n||1),w:c.w,wx:plan.x0+D.travel(),y:plan.y0,
extra:{throw:th,cd:THROW_PICK_CD,park:true,r:hs(seed,4.2)*TAU,ph:hs(seed,5.5)*TAU}});
items.push(it);
if(D.burst)D.burst(plan.x0,plan.y0,'#eaf7ff',3,44,.22);
markDirty();return it;
}
function landThrow(it){
const f=it.throw;it.throw=null;
it.wx=f.x1+D.travel();it.y=f.y1;it.x=f.x1;
it.vx=(Math.random()-.5)*26;it.vy=(Math.random()-.5)*26;
it.deck=!!D.raftAt(it.x,it.y);it.rest=false;it.park=!it.deck;
it.cd=Math.max(it.cd||0,THROW_PICK_CD);it.px=null;
if(it.deck){
it.vx=0;it.vy=0;it.deckT=0;
if(D.burst)D.burst(it.x,it.y,'#eaf7ff',4,40,.3);
}else if(window.RaftIslands&&window.RaftIslands.at(it.x,it.y)){
it.rest=true;it.vx=0;it.vy=0;
const isl=findIslandAt(it.x,it.y);
if(isl){it.isl=isl.id;it.ioy=it.y-isl.y}
if(D.burst)D.burst(it.x,it.y,'#d9c9a3',5,46,.32);
}else{
D.splash(it.x,it.y);
}
if((!D.net||!D.net.on()||D.net.host())&&typeof D.onLootLand==='function'){
D.onLootLand({
id:it.id,
k:it.k,
n:it.n||1,
x:it.x,
y:it.y,
deck:!!it.deck,
rest:!!it.rest,
val:(ALLW[it.k]||1)*(CONT[it.k]?3:1)
});
}
markDirty();
}
function throwItem(c,aim){
if(!c)return null;
c=withWet(c);
return startThrow(c,throwPlan(D.me(),aim||aimWorld()));
}
function nearestThrower(x,y){
let best=null,bd=THROW_MAX*1.3;
for(const p of allPlayers()){
if(!p||p.eaten||p.dead)continue;
const d=Math.hypot(p.x-x,p.y-y);
if(d<bd){bd=d;best=p}
}
return best;
}
function netThrow(d,from){
const p=D.pById(from);
if(!p||!d||!d.k)return false;
const x1=+d.x1,y1=+d.y1;
if(!isFinite(x1)||!isFinite(y1))return false;
return !!spawnDropped({k:d.k,n:d.n,w:d.w},x1,y1,
{from,x0:+d.x0,y0:+d.y0,dur:+d.dur,h:+d.h,tid:d.tid});
}
/* opts.from — КТО бросил; opts.x0/y0 — его координаты в момент броска */
function spawnDropped(c,x,y,opts){
if(!c)return null;
const inner=throwMetaTake(c);
const o=opts||{};
const from=o.from!=null?o.from:(inner?inner.from:null);
const gx=o.x0!=null?+o.x0:(inner?inner.x0:NaN);
const gy=o.y0!=null?+o.y0:(inner?inner.y0:NaN);
const gd=o.dur!=null?+o.dur:(inner?inner.dur:NaN);
const gh=o.h!=null?+o.h:(inner?inner.h:NaN);
const tid=o.tid!=null?o.tid:(inner?inner.tid:null);
/* антидубль: повторный сетевой бросок того же автора/предмета/цели */
if(from!=null||tid!=null){
const key=(from!=null?from:'?')+'|'+c.k+'|'+Math.round(x)+'|'+Math.round(y)+'|'+(tid!=null?tid:'');
const prev=dropDedupe.get(key),t=nowMs();
if(prev!=null&&t-prev<DROP_DEDUPE_MS)return null;
dropDedupe.set(key,t);
if(dropDedupe.size>120){
let n=dropDedupe.size-120;
for(const k of dropDedupe.keys()){dropDedupe.delete(k);if(--n<=0)break}
}
}
if(WEAR[c.k]&&(!c.w||c.w.wet==null))c=withWet(c);
if(o.arc!==false){
let p=null;
if(from!=null&&D.pById)p=D.pById(from);
if(!p)p=nearestThrower(x,y);
if(p){
let ox=p.x,oy=p.y;
if(isFinite(gx)&&isFinite(gy)){
const dx=gx-p.x,dy=gy-p.y,d=Math.hypot(dx,dy);
if(d<=THROW_ORIGIN_LEASH){ox=gx;oy=gy}
else if(d>1e-3){ox=p.x+dx/d*THROW_ORIGIN_LEASH;oy=p.y+dy/d*THROW_ORIGIN_LEASH}
}
const plan=throwPlan({x:ox,y:oy},{x,y});
if(isFinite(gd))plan.dur=clamp(gd/1000,.3,1.1);
if(isFinite(gh))plan.h=clamp(gh,10,90);
return startThrow(c,plan,{tid});
}
}
const deck=D.raftAt(x,y);
const it=mkItem({k:c.k,n:isUnique(c.k)?1:(c.n||1),w:c.w,wx:x+D.travel(),y,
extra:{deck,cd:deck?0:1.2,park:!deck}});
items.push(it);D.splash(x,y);markDirty();return it;
}
function spitOut(c,x,y,vx,vy){
const it=mkItem({k:c.k,n:1,w:c.w||(WEAR[c.k]?rollWear(c.k):undefined),wx:x+D.travel(),y,
extra:{vx:vx||0,vy:vy||0,cd:1.4,fly:.55,spin:(Math.random()-.5)*10}});
items.push(it);
if(D.burst)D.burst(x,y,'#dff2fb',6,80,.4);
markDirty();return it;
}
function netDrop(k,n,x,y){
let w;
if(WEAR[k]){w={c:'#'+((n|0)>>>0).toString(16).padStart(6,'0')};w.c2=shadeHex(w.c,-.3)}
spawnDropped({k,n:isUnique(k)?1:(n||1),w},x,y);
}
function dropNearPlayer(c,p){
const t=p||D.me(),a=Math.random()*TAU,d=22+Math.random()*16;
spawnDropped(c,t.x+Math.cos(a)*d,t.y+Math.sin(a)*d,{arc:false});
}
/* гость НЕ создаёт свой предмет — только отправляет бросок хосту */
function dropItemNet(c,src,aim){
if(!c)return;
c=withWet(c);
const me=D.me(),plan=throwPlan(me,aim||aimWorld());
if(D.net.on()&&!D.net.host()){
const gk=c.k+'|'+(src?src.type+':'+src.i:'-')+'|'+Math.round(plan.x1)+':'+Math.round(plan.y1);
const t=nowMs();
if(lastLocalDrop.k===gk&&t-lastLocalDrop.t<GUEST_DROP_GUARD_MS)return;
lastLocalDrop={k:gk,t};
const tid=++THROW_SEQ;
const meta={from:meId(),x0:plan.x0,y0:plan.y0,dur:plan.dur,h:plan.h,tid};
if(D.burst)D.burst(me.x,me.y,'#eaf7ff',3,40,.2);
if(D.sfxMe)D.sfxMe('throw',null,1,me.x,me.y);
D.net.send('act',{a:'idrop',src:src||null,k:c.k,n:c.n||1,
w:throwMetaPack(c.w,meta),
x:Math.round(plan.x1),y:Math.round(plan.y1),
x0:Math.round(plan.x0),y0:Math.round(plan.y0),
dur:Math.round(plan.dur*1000),h:Math.round(plan.h),tid,from:meId()});
}else startThrow(c,plan);
D.ui();
}
function dropItem(c,aim){
if(!c)return;
if(D.net.on()&&!D.net.host()){dropItemNet(c,null,aim);return}
c=withWet(c);
startThrow(c,throwPlan(D.me(),aim||aimWorld()));
D.ui();
}
function requestDrop(i){const c=D.inv.takeAt(i);if(!c)return;dropItemNet(c,{type:'grid',i})}
function snapOf(it){
return{id:it.id,k:it.k,n:it.n||1,w:it.w,x:it.x,y:it.y,wx:it.wx,
r:it.r,ph:it.ph,deck:!!it.deck,rest:!!it.rest,isl:it.isl,ii:it.ii|0,ioy:it.ioy||0};
}
function take(it){
const i=items.indexOf(it);if(i<0)return null;
const s=snapOf(it);items.splice(i,1);islandMark(it,true);markDirty();return s;
}
function takeWithId(it){return take(it)}
function takeById(id){const it=items.find(i=>i.id===id);return it?take(it):null}
function consumeById(id){
if(id==null)return false;
const i=items.findIndex(it=>it.id===id);
if(i<0)return false;
const it=items[i];
items.splice(i,1);
islandMark(it,true);
removedRecent.set(it.id,nowMs()/1000);
markDirty();
return true;
}
function restore(s){
if(!s||s.id==null)return null;
if(items.some(i=>i.id===s.id))return null;
const b=bodyFor(s.k),wx=s.wx!=null?s.wx:(s.x||0)+D.travel();
const it={id:s.id,k:s.k,n:s.n||1,w:s.w,wx,y:s.y||0,x:wx-D.travel(),
vx:0,vy:0,rad:b.rad,mass:b.mass,hitCd:0,px:null,py:0,td:0,
r:s.r||0,ph:s.ph||0,hook:false,hb:null,cd:1.2,deck:!!s.deck,rest:!!s.rest,
park:false,deckT:0,age:0,fly:0,isl:s.isl!=null?s.isl:null,ii:s.ii|0,ioy:s.ioy||0,
opt:0,ox:0,oy:0,throw:null};
items.push(it);islandMark(it,false);markDirty();return it;
}
function nearestWear(x,y,r){
let best=null,bd=r;
for(const it of items){
if(it.hook||it.throw||it.dying>0||!WEAR[it.k])continue;
const d=Math.hypot(it.x-x,it.y-y);if(d<bd){bd=d;best=it}
}
return best;
}
function snd(n,k,q,x,y){if(D.sfxAt)D.sfxAt(n,k,q,x,y);else if(D.sfx)D.sfx(n,k,q)}
function collect(it,p){
p=p||D.me();if(!catalogReady||!p||p.eaten||p.dead)return false;
const mine=p.id===meId();
if(isUnique(it.k)){
const gift={k:it.k,n:1,w:it.w||(WEAR[it.k]?rollWearSeeded(it.k,it.id*3.1):undefined)};
if(mine&&WEAR[it.k]&&gift.w&&player()&&player().rememberWet)
player().rememberWet(p,WEAR[it.k].slot,WEAR[it.k].s,gift.w.c,gift.w.wet);
const left=D.placePlayer(p.id,[gift]);
if(!left.length){
D.addGot();snd('pick',it.k,1,it.x,it.y);islandMark(it,true);
if(mine)D.toast((TOOL[it.k]?'🛠 ':'🧥 ')+nameOf(it.k)+(gift.worn?' — надето':' — в инвентаре'));
D.fx({x:it.x,y:it.y,t:0,txt:'+'+nameOf(it.k)+(mine?' ':' · '+(p.name||'Друг'))});
D.net.send('ev',{k:it.k,x:Math.round(it.x),y:Math.round(it.y),who:p.id,nm:p.name||'',n:1});
D.ui();markDirty();return true;
}
it.hook=false;it.hb=null;it.rest=false;it.deck=D.raftAt(it.x,it.y);it.park=!it.deck;
it.cd=2.5;it.wx=it.x+D.travel();it.px=null;
if(mine)D.toast('Мест нет — '+nameOf(it.k)+' остался рядом');
snd('no',null,1,it.x,it.y);markDirty();return false;
}
if(CONT[it.k]){
const isChest=it.k==='chest';
const n=CONT[it.k][0]+(Math.random()*(CONT[it.k][1]-CONT[it.k][0]+1)|0);
const list=[];for(let i=0;i<n;i++)list.push({k:pickRes(isChest),n:1});
if(isChest&&list.length){
const chestKeys=[...CHEST_ONLY];
if(chestKeys.length&&!list.some(g=>CHEST_ONLY.has(g.k))&&Math.random()<.55)
list[0]={k:chestKeys[0],n:1};
if(Math.random()<.35){
const wk=pickWear();
if(wk)list[(Math.random()*list.length)|0]={k:wk,n:1,w:rollWear(wk)};
}
}
const left=D.placePlayer(p.id,list);
const got={};list.forEach(g=>{if(!left.some(l=>l.k===g.k))got[g.k]=(got[g.k]||0)+1});
const lost={};left.forEach(g=>lost[g.k]=(lost[g.k]||0)+g.n);
if(mine)D.toast(nameOf(it.k)+': '+(Object.keys(got).map(k=>'+'+got[k]+' '+nameOf(k)).join(', ')||'пусто'));
D.addGot();snd('barrel',null,1,it.x,it.y);if(isChest)snd('up',null,1,it.x,it.y);
islandMark(it,true);
D.fx({x:it.x,y:it.y,t:0,txt:(mine?'':(p.name||'Друг')+' · ')+nameOf(it.k)});
D.net.send('ev',{k:it.k,x:Math.round(it.x),y:Math.round(it.y),who:p.id,nm:p.name||'',got});
const lk=Object.keys(lost);
if(lk.length){
for(const k of lk)spawnDropped({k,n:lost[k]},it.x+(Math.random()-.5)*40,it.y+(Math.random()-.5)*40,{arc:false});
if(mine)D.toast('Не влезло — брошено рядом');
}
D.ui();markDirty();return true;
}
const qty=it.n||1;
const left=D.placePlayer(p.id,[{k:it.k,n:qty,w:it.w}]);
const placed=qty-(left.length?left[0].n:0);
if(placed>0){
D.addGot();snd('pick',it.k,1,it.x,it.y);
if(mine)D.toast('+'+placed+' '+nameOf(it.k));
D.fx({x:it.x,y:it.y,t:0,txt:'+'+placed+' '+nameOf(it.k)+(mine?'':' · '+(p.name||'Друг'))});
D.net.send('ev',{k:it.k,x:Math.round(it.x),y:Math.round(it.y),who:p.id,nm:p.name||'',n:placed});
D.ui();
}
if(left.length){
it.n=left[0].n;it.hook=false;it.hb=null;it.rest=false;it.deck=D.raftAt(it.x,it.y);
it.park=!it.deck;it.cd=2.5;it.wx=it.x+D.travel();it.px=null;
if(mine)D.toast('Нет места — '+nameOf(it.k)+' остался рядом');
markDirty();return false;
}
islandMark(it,true);markDirty();
return true;
}
function collectById(id,pid){
const it=items.find(i=>i.id===id);if(!it)return false;
if(!it.hook||it.hb!==pid)return false;
const p=D.pById(pid);if(!p)return false;
if(Math.hypot(it.x-p.x,it.y-p.y)>95)return false;
const ok=collect(it,p);
if(ok){const i=items.indexOf(it);if(i>=0)items.splice(i,1);markDirty()}
return ok;
}
function hasActiveHook(pid){for(const it of items)if(it.hook&&it.hb===pid)return true;return false}
function hookedFor(pid){for(const it of items)if(it.hook&&it.hb===pid)return it;return null}
function lockHook(){hookLock=true;hookLockT=D.time()}
function applyHook(it,from){
if(!it||it.hook||it.throw)return false;if(hasActiveHook(from))return false;
it.hook=true;it.hb=from;it.deck=false;it.rest=false;it.park=false;it.cd=0;it.deckT=0;it.fly=0;return true;
}
function hookItem(it){
if(it.hook||it.throw||it.dying>0)return false;
const me=meId();
if(hookLock||hasActiveHook(me)){D.toast('Крюк занят — ждём подтверждение');snd('no',null,1,it.x,it.y);return false}
const mp=D.me();if(mp.eaten||mp.dead)return false;
if(Math.hypot(it.x-mp.x,it.y-mp.y)>D.rangeFor(me))return false;
if(D.sfxMe)D.sfxMe('throw',null,1,mp.x,mp.y);else snd('throw',null,1,mp.x,mp.y);
if(D.net.on()&&!D.net.host()){
it.hook=true;it.hb=me;it.opt=1;it.optT=D.time();
it.deck=false;it.rest=false;it.park=false;it.ox=0;it.oy=0;
lockHook();D.net.send('act',{a:'hook',id:it.id,from:me});return true;
}
return applyHook(it,me);
}
function netHook(id,from){
const it=items.find(i=>i.id===id),p=D.pById(from);if(!it||!p)return false;
if(Math.hypot(it.x-p.x,it.y-p.y)>D.rangeFor(from)+80)return false;
return applyHook(it,from);
}
function raftCols(){
const m=new Map();
for(const k of D.tiles()){
const[a,b]=k.split(',').map(Number);const e=m.get(a);
if(e){if(b<e.min)e.min=b;if(b>e.max)e.max=b}else m.set(a,{min:b,max:b});
}
return m;
}
function solveItem(it,dt,rs,cols){
const T=D.TS,R=it.rad,inv=1/it.mass;let impact=0,cxp=0,cyp=0,touched=false;
for(let pass=0;pass<2;pass++){
const tx=Math.round(it.x/T),ty=Math.round(it.y/T);let best=null;
for(let a=tx-1;a<=tx+1;a++)for(let b=ty-1;b<=ty+1;b++){
if(!D.tiles().has(a+','+b))continue;
const cx=a*T,cy=b*T,h=T/2,qx=clamp(it.x,cx-h,cx+h),qy=clamp(it.y,cy-h,cy+h);
const dx=it.x-qx,dy=it.y-qy,d=Math.hypot(dx,dy);let nx,ny,pen;
if(d>1e-4){if(d>=R)continue;nx=dx/d;ny=dy/d;pen=R-d}
else{
const ox=(h+R)-Math.abs(it.x-cx),oy=(h+R)-Math.abs(it.y-cy);
if(ox<oy){nx=(it.x-cx)>=0?1:-1;ny=0;pen=ox}else{nx=0;ny=(it.y-cy)>=0?1:-1;pen=oy}
}
if(!best||pen>best.pen)best={nx,ny,pen,qx,qy};
}
if(!best)break;touched=true;
const nx=best.nx,ny=best.ny,rvx=it.vx-rs,rvy=it.vy,vn=rvx*nx+rvy*ny;
if(vn<0){
const j=-(1+.08)*vn*inv;it.vx+=nx*j;it.vy+=ny*j;
const tvx=-ny,tvy=nx,vt=rvx*tvx+rvy*tvy;
it.vx-=tvx*vt*.42*inv*.5;it.vy-=tvy*vt*.42*inv*.5;
if(-vn>impact){impact=-vn;cxp=best.qx;cyp=best.qy}
}
const corr=Math.min(best.pen,best.pen*.42+.28);it.x+=nx*corr;it.y+=ny*corr;
if(Math.abs(nx)>.55){
const c=cols.get(Math.round(it.x/T));
if(c){
const top=c.min*T-T/2,bot=c.max*T+T/2;
it.vy+=((it.y-(top+bot)/2)>=0?1:-1)*118*dt*inv;
}
}
}
it.vx=clamp(it.vx,-260,260);it.vy=clamp(it.vy,-260,260);it.wx=it.x+D.travel();
if(touched&&impact>11&&it.hitCd<=0){it.hitCd=.34;if(D.burst)D.burst(cxp,cyp,'#eaf7ff',4,58,.4)}
return touched;
}
function simTick(dt,rs,travel,dY){
const v=D.viewport(),hw=v.w/2+LOOT_BACK,hh=v.h/2+760,cols=raftCols();
const shift=dY||0,farRight=hw+LOOT_AHEAD+260;
for(let i=items.length-1;i>=0;i--){
const it=items[i];it.age+=dt;
if(it.cd>0)it.cd-=dt;if(it.hitCd>0)it.hitCd-=dt;
if(it.throw){
const p=flightPos(it,D.time());
it.x=p.x;it.y=p.y;it.wx=p.x+travel;
it.r+=(it.throw.spin||0)*dt;
if(p.t>=1)landThrow(it);
continue;
}
if(WEAR[it.k]&&it.w&&!it.hook&&!(it.fly>0)&&player()&&player().wetStep)
it.w.wet=player().wetStep(WEAR[it.k].slot,WEAR[it.k].s,it.w.wet||0,!it.deck&&!it.rest,dt);
if(it.fly>0){
it.fly-=dt;it.wx+=it.vx*dt;it.y+=it.vy*dt-shift;
it.vx*=Math.exp(-1.6*dt);it.vy*=Math.exp(-1.6*dt);
it.r+=(it.spin||0)*dt;it.x=it.wx-travel;
if(it.fly<=0){D.splash(it.x,it.y);it.vx*=.35;it.vy*=.35;it.deck=!!D.raftAt(it.x,it.y);it.rest=false}
continue;
}
if(it.hook){
it.x=it.wx-travel;const h=D.pById(it.hb);
if(!h||h.eaten||h.dead){
it.hook=false;it.hb=null;it.deck=D.raftAt(it.x,it.y);it.rest=false;it.park=!it.deck;
it.wx=it.x+travel;it.px=null;
}else{
const vx=h.x-it.x,vy=h.y-it.y,d=Math.hypot(vx,vy)||1;
if(d<16){
if(collect(it,h)){items.splice(i,1);continue}
it.hook=false;it.hb=null;it.deck=D.raftAt(it.x,it.y);it.rest=false;it.park=!it.deck;
it.cd=1.2;it.wx=it.x+travel;it.px=null;
}else{
const sp=D.hookSpFor(it.hb);
it.x+=vx/d*sp*dt;it.y+=vy/d*sp*dt;it.wx=it.x+travel;
it.vx=vx/d*sp;it.vy=vy/d*sp;
}
}
}
else if(it.rest){
const isl=it.isl!=null?islandById(it.isl):null;
if(isl)it.y=isl.y+(it.ioy||0);else it.y-=shift;
it.x=it.wx-travel;
}
else if(it.deck){it.wx+=rs*dt;it.deckT+=dt;it.x=it.wx-travel}
else{
it.vx+=Math.sin(D.time()*.6+it.ph)*.9*dt;
it.vy+=Math.cos(D.time()*.5+it.ph)*.9*dt;
it.wx+=it.vx*dt;it.y+=it.vy*dt-shift;
it.vx*=Math.exp(-1.7*dt/it.mass);it.vy*=Math.exp(-2.3*dt/it.mass);
it.x=it.wx-travel;solveItem(it,dt,rs,cols);
}
if(!it.deck&&!it.rest&&!it.hook&&window.RaftIslands&&window.RaftIslands.at(it.x,it.y)){
it.rest=true;it.park=false;it.vx=0;it.vy=0;
const home=it.isl!=null?islandById(it.isl):findIslandAt(it.x,it.y);
if(home){it.isl=home.id;it.ioy=it.y-home.y}
}
if(it.deck&&it.deckT>60){
if(D.burst)D.burst(it.x,it.y,'#dff2fb',5,40,.4);items.splice(i,1);markDirty();continue;
}
if(it.rest){if(it.x<-hw-1600){items.splice(i,1);markDirty()}continue}
if(!it.deck&&!it.hook&&(it.x<-hw||it.x>farRight||Math.abs(it.y-D.camY())>hh)){items.splice(i,1);continue}
}
if(rs>0){
spawnT-=dt;
if(spawnT<=0){
let n=0;for(const it of items)if(!it.deck&&!it.rest)n++;
if(n<flowTarget()+10)spawnFlow();
let base=flowInterval();
if(n<flowTarget()*.55)base*=.5;else if(n>flowTarget()*1.2)base*=1.8;
spawnT=base*(.55+Math.random()*.95);
}
}
persistTick();
}
/* ---------- ГОСТЬ ---------- */
function guestTick(dt,travel){
const now=D.time?D.time():0,rt=now-LOOT_INTERP,dead=[],me=meId();
for(const it of items){
it.age+=dt;
if(it.throw){
const p=flightPos(it,now);
it.wx=p.x+travel;it.y=p.y;it.x=p.x;
it.r+=(it.throw.spin||0)*dt;
if(p.t>=1){
const src=it.throw.srcT0;
it.throw=null;
if(src!=null)flightSeen.set(it.id,{srcT0:src,done:true});
it.deck=!!D.raftAt(it.x,it.y);it.rest=false;
if(!it.deck&&window.RaftIslands&&window.RaftIslands.at(it.x,it.y)){
it.rest=true;const isl=findIslandAt(it.x,it.y);
if(isl){it.isl=isl.id;it.ioy=it.y-isl.y}
}
if(!it.deck&&!it.rest){if(D.splashLocal)D.splashLocal(it.x,it.y);else if(D.splash)D.splash(it.x,it.y)}
else if(D.burst)D.burst(it.x,it.y,'#eaf7ff',4,36,.3);
it.cd=Math.max(it.cd||0,.6);it.px=null;
}
continue;
}
if(it.dying!=null&&it.dying>0){
it.dying-=dt;
const h=D.me();
if(h){it.wx=h.x+travel;it.y=h.y;it.x=h.x}
if(it.dying<=0){dead.push(it);removedRecent.set(it.id,now);hookLock=false}
continue;
}
if(it.fly>0){
it.fly=Math.max(0,it.fly-dt);
if(it.fly===0&&!it._spl){it._spl=1;if(D.splashLocal)D.splashLocal(it.x,it.y);else if(D.splash)D.splash(it.x,it.y)}
}
if(it.hook){
const h=it.hb===me?D.me():D.pById(it.hb);
if(!h||h.eaten||h.dead){
it.hook=false;it.hb=null;it.deck=!!D.raftAt(it.x,it.y);it.rest=false;it.cd=1;
it.wx=it.x+travel;it.px=null;
}else{
const tx=h.x+travel,ty=h.y;
const dx=tx-it.wx,dy=ty-it.y,d=Math.hypot(dx,dy)||1;
const sp=D.hookSpFor?D.hookSpFor(it.hb):260;
const stp=Math.min(d,sp*dt);
it.wx+=dx/d*stp;it.y+=dy/d*stp;
if(it.s1wx!=null){
const corr=Math.min(1,dt*2.4);
let cx=(it.s1wx-it.wx)*corr,cy=(it.s1y-it.y)*corr;
const cm=Math.hypot(cx,cy),cap=sp*dt*.4;
if(cm>cap){cx*=cap/cm;cy*=cap/cm}
it.wx+=cx;it.y+=cy;
}
it.x=it.wx-travel;it.ox=0;it.oy=0;
if(it.hb===me&&d<18){
if(!it._csT||now-it._csT>.35){
it._csT=now;
if(D.net.on()&&!D.net.host())D.net.send('act',{a:'collect',id:it.id,from:me});
}
}
}
continue;
}
const t0=it.s0t!=null?it.s0t:now,t1=it.s1t!=null?it.s1t:now;
let bx,by;
if(it.rest){bx=it.s1wx!=null?it.s1wx:it.wx;by=it.s1y!=null?it.s1y:it.y}
else if(rt<=t0){bx=it.s0wx;by=it.s0y}
else if(rt<=t1){const f=t1>t0?clamp((rt-t0)/(t1-t0),0,1):1;bx=lerp(it.s0wx,it.s1wx,f);by=lerp(it.s0y,it.s1y,f)}
else{
const dts=Math.max(1e-3,t1-t0),vx=(it.s1wx-it.s0wx)/dts,vy=(it.s1y-it.s0y)/dts,e=Math.min(rt-t1,.5);
bx=it.s1wx+vx*e;by=it.s1y+vy*e;
}
let wx=bx+(it.ox||0),wy=by+(it.oy||0);
if(it.ox||it.oy){
const f=Math.exp(-dt*4);it.ox*=f;it.oy*=f;
if(Math.abs(it.ox)<.3&&Math.abs(it.oy)<.3){it.ox=0;it.oy=0}
}
it.wx=wx;it.y=wy;it.x=wx-travel;
if(!it.deck&&!it.rest&&!it.hook&&!(it.fly>0)&&window.RaftIslands&&window.RaftIslands.at(it.x,it.y)){
it.rest=true;it.park=false;it.vx=0;it.vy=0;
}
}
if(dead.length)items=items.filter(i=>dead.indexOf(i)<0);
persistTick();
}
let trailDY=null;
function trailTick(dt,rs){
const cur=(window.Raft&&Raft.driftY)?Raft.driftY():0;
let side=trailDY==null?0:cur-trailDY;trailDY=cur;
if(Math.abs(side)>50)side=0;
for(const it of items){
if(it.px==null){it.px=it.x;it.py=it.y;continue}
const dxr=it.x-it.px,dyr=it.y-it.py;it.px=it.x;it.py=it.y;
if(it.deck||it.rest||it.throw)continue;
const mvt=Math.hypot(dxr+rs*dt,dyr+side);
if(mvt>.4){
it.td=(it.td||0)+mvt;
while(it.td>7){
it.td-=7;
lootTrail.push({x:it.x,y:it.y,a:.82,r:1.5+Math.random()*1.2,s:Math.random()*TAU,
slip:1+Math.random()*2.5,vdy:(Math.random()-.5)*2});
}
}
}
for(let i=lootTrail.length-1;i>=0;i--){
const q=lootTrail[i];
q.x-=(rs+q.slip)*dt;q.y+=q.vdy*dt-side;q.a-=dt*.55;q.r+=dt*4.2;
if(q.a<=0)lootTrail.splice(i,1);
}
if(lootTrail.length>140)lootTrail.splice(0,lootTrail.length-140);
}
/* ---------- ОТРИСОВКА ---------- */
const PASS_IDX={trail:0,floating:1,deck:2,hooks:3,hooked:4,thrown:5};
let lastPassIdx=99,thrownDone=false,sawLatePass=false;
function passStart(name){
const idx=PASS_IDX[name]!=null?PASS_IDX[name]:9;
if(idx<=lastPassIdx)thrownDone=false;
lastPassIdx=idx;
if(idx>=2)sawLatePass=true;
}
function thrownPass(g){
if(thrownDone||!g)return;
let any=false;
for(const it of items)if(it.throw){any=true;break}
if(!any)return;
thrownDone=true;
for(const it of items)if(it.throw)drawItem(g,it);
}
function drawTrail(g){
passStart('trail');
if(!lootTrail.length)return;
g.save();
for(const q of lootTrail){
const X=D.sx(q.x),Y=D.sy(q.y),a=Math.max(0,q.a);
g.globalAlpha=a*.34;g.fillStyle='#e8f6ff';
g.beginPath();g.ellipse(X,Y,q.r*1.5,q.r*.62,0,0,TAU);g.fill();
g.strokeStyle='rgba(255,255,255,.35)';g.lineWidth=.8;
g.beginPath();g.ellipse(X,Y,q.r*1.85,q.r*.78,0,0,TAU);g.stroke();
g.globalAlpha=a*.48;g.fillStyle='#ffffff';
g.beginPath();g.arc(X+Math.cos(q.s)*q.r*.45,Y+Math.sin(q.s)*q.r*.2,q.r*.36,0,TAU);g.fill();
}
g.globalAlpha=1;g.restore();
}
function drawItem(g,it){
const solid=it.deck||it.rest,t=D.time();
const th=it.throw;
const fly=!!th||it.fly>0;
const fade=it.dying>0?clamp(it.dying/.22,0,1):1;
const fp=th?flightPos(it,t):null;
const lift=th?fp.lift:(it.fly>0?Math.sin(Math.min(1,(0.55-it.fly)/0.55)*Math.PI)*18:0);
const settleBob=solid&&!fly?Math.sin(t*1.1+it.ph)*.55:0;
const waterBob=!solid&&!fly?Math.sin(t*1.85+it.ph)*2.2:0;
const x=D.sx(it.x),y=D.sy(it.y)-lift+settleBob+waterBob;
const base=CONT[it.k]?17:isUnique(it.k)?15:14;
const r=base*(th?1+lift/560:1);
const rot=it.r+(fly?0:solid?Math.sin(t*1.1+it.ph)*.012:Math.sin(t*1.35+it.ph)*.055);
if(th&&fp.t>.05&&fp.t<.985){
for(let k=2;k>=1;k--){
const tt=clamp(fp.t-k*.075,0,1);
const gx=lerp(th.x0,th.x1,tt),gy=lerp(th.y0,th.y1,tt);
const gl=4*th.h*tt*(1-tt);
g.save();
g.globalAlpha=(.17/k)*fade;
g.translate(D.sx(gx),D.sy(gy)-gl);
g.rotate(it.r-(th.spin||0)*k*.075);
icon(g,it.k,base*(1+gl/560)*.94,it.w,true);
g.restore();
}
}
g.save();g.translate(x,y);
if(fade<1){g.globalAlpha=fade;const sc=.7+.3*fade;g.scale(sc,sc)}
if(it.rest){
g.fillStyle='rgba(16,11,5,.34)';
g.beginPath();g.ellipse(1.8,4.2,r*.92,r*.38,0,0,TAU);g.fill();
}else if(it.deck&&!fly){
g.fillStyle='rgba(20,13,6,.24)';
g.beginPath();g.ellipse(1.2,3.2,r*.84,r*.34,0,0,TAU);g.fill();
}
if(fly){
const sh=clamp(1-lift/120,.28,1);
g.fillStyle='rgba(3,22,38,'+(.34*sh).toFixed(3)+')';
g.beginPath();g.ellipse(0,lift+5,r*.86*sh,r*.36*sh,0,0,TAU);g.fill();
}
if(solid||fly){
g.save();g.rotate(rot);g.globalAlpha=.98*fade;icon(g,it.k,r,it.w,true);g.restore();
}else{
g.save();
g.globalAlpha=.28*fade;g.strokeStyle='#dff4ff';g.lineWidth=1;
g.beginPath();g.ellipse(0,r*.25,r*1.18,r*.44,0,0,TAU);g.stroke();
g.restore();
const wl=r*.24,dep=r*1.45,SL=6,half=r*2.3;
g.save();g.beginPath();g.rect(-half,-half*1.7,half*2,wl+half*1.7);g.clip();
g.rotate(rot);g.globalAlpha=.98*fade;icon(g,it.k,r,it.w,true);g.restore();
for(let i=0;i<SL;i++){
const y0=wl+dep*i/SL,y1=wl+dep*(i+1)/SL,f=(i+.5)/SL,a=.46*Math.pow(1-f,1.65);
if(a<=.012)continue;
const wob=Math.sin(t*2.15+it.ph+i*.85)*Math.pow(i/SL,1.45)*1.25;
g.save();g.beginPath();g.rect(-half,y0-.4,half*2,y1-y0+.8);g.clip();
g.translate(wob,0);g.rotate(rot);g.globalAlpha=a*fade;icon(g,it.k,r,it.w,true);g.restore();
}
}
g.globalAlpha=fade;
if(WEAR[it.k])wetBar(g,(it.w&&it.w.wet)||0,r+4,13,4);
if(it.n>1){
g.font='700 11px system-ui';g.textAlign='center';
g.fillStyle='rgba(0,20,40,.78)';g.fillText('×'+it.n,1,r+13);
g.fillStyle='#ffd28a';g.fillText('×'+it.n,0,r+12);
}
g.globalAlpha=1;g.restore();
}
function drawFloating(g){
passStart('floating');
for(const it of items)if(!it.deck&&!it.rest&&!it.hook&&!it.throw)drawItem(g,it);
if(!sawLatePass)thrownPass(g);
}
function drawDeck(g){
passStart('deck');
for(const it of items)if((it.deck||it.rest)&&!it.hook&&!it.throw)drawItem(g,it);
thrownPass(g);
}
function drawThrown(g){passStart('thrown');thrownPass(g)}
function drawHooked(g){
passStart('hooked');
for(const it of items){
if(!it.hook)continue;
if(it.dying>0){drawItem(g,it);continue}
const h=D.pById(it.hb)||D.me();
const hand=D.handOf?D.handOf(h,'off'):null;
const x1=D.sx(hand?hand.x:h.x),y1=D.sy(hand?hand.y:h.y-8);
const x2=D.sx(it.x),y2=D.sy(it.y);
const sag=Math.min(20,Math.hypot(x2-x1,y2-y1)*.12);
g.strokeStyle='#d8c69a';g.lineWidth=2;
g.beginPath();g.moveTo(x1,y1);
g.quadraticCurveTo((x1+x2)/2,(y1+y2)/2+sag,x2,y2);g.stroke();
const an=Math.atan2(y2-(y1+y2)/2-sag*.5,x2-(x1+x2)/2);
g.save();g.translate(x2,y2);g.rotate(an);
g.strokeStyle='#555e66';g.lineWidth=2.5;g.lineCap='round';
g.beginPath();g.moveTo(-6,0);g.lineTo(2,0);g.stroke();
g.beginPath();g.arc(2,0,5,-Math.PI*.5,Math.PI*.9);g.stroke();
g.restore();
drawItem(g,it);
}
thrownPass(g);
}
function drawHooks(g){
passStart('hooks');
for(const it of items){
if(!it.hook||it.dying>0)continue;
const h=D.pById(it.hb)||D.me();
const hand=D.handOf?D.handOf(h,'off'):null;
const x1=D.sx(hand?hand.x:h.x),y1=D.sy(hand?hand.y:h.y-8);
const x2=D.sx(it.x),y2=D.sy(it.y);
const sag=Math.min(20,Math.hypot(x2-x1,y2-y1)*.12);
g.strokeStyle='rgba(216,198,154,.55)';g.lineWidth=1.4;
g.beginPath();g.moveTo(x1,y1);
g.quadraticCurveTo((x1+x2)/2,(y1+y2)/2+sag,x2,y2);g.stroke();
}
thrownPass(g);
}
function itemAt(px,py,tol){
const w=D.s2w(px,py),wt=tol/D.zoom();let best=null,bd=wt;
for(const it of items){
if(it.hook||it.throw||it.dying>0)continue;
const d=Math.hypot(it.x-w.x,it.y-w.y);if(d<bd){bd=d;best=it}
}
return best;
}
/* ---------- снапшоты ----------
v[13..19] — параметры броска, v[20] — tid.
Летящие и hooked предметы отправляются первыми и не срезаются.
Пара (id, srcT0) запоминается как проигранная — повтора не будет. */
function packState(){
const pri=[],rest=[];
for(const it of items){if(it.throw||it.hook)pri.push(it);else rest.push(it)}
return pri.concat(rest).slice(0,SNAP_MAX).map(it=>{
const v=[it.id,it.k,Math.round(it.wx),Math.round(it.y),+it.r.toFixed(2),
it.hook?it.hb:0,it.n||0,(it.deck&&!it.hook)?1:0,wearEnc(it.w),
Math.round((it.vx||0)*10)/10,Math.round((it.vy||0)*10)/10,
it.fly>0?Math.round(it.fly*100):0,(it.rest&&!it.hook)?1:0];
if(it.throw){
v[13]=Math.round(it.throw.t0*1000);v[14]=Math.round(it.throw.dur*1000);
v[15]=Math.round(it.throw.x0);v[16]=Math.round(it.throw.y0);
v[17]=Math.round(it.throw.x1);v[18]=Math.round(it.throw.y1);
v[19]=Math.round(it.throw.h);
if(it.throw.tid!=null)v[20]=it.throw.tid;
}
return v;
});
}
function unpackState(arr,tms){
if(!Array.isArray(arr))return;
const now=D.time?D.time():0,me=meId();
let st=now;
if(typeof tms==='number'){
const raw=now-tms/1000;
if(clockOffL==null)clockOffL=raw;
st=tms/1000+clockOffL;clockOffL+=(raw-clockOffL)*.15;
if(st>now)st=now;
}
const old=new Map(items.map(i=>[i.id,i])),inArr=new Set(),next=[];
for(const v of arr){
const id=v[0];
inArr.add(id);
const wx=v[2],y=v[3],b=bodyFor(v[1]),w=wearDec(v[8]),ih=!!v[5],ib=v[5]||null,
fly=(v[11]||0)/100,rest=!!v[12],tid=v[20]!=null?v[20]:null;
let th=v[13]!=null?{srcT0:v[13],t0:v[13]/1000+(clockOffL||0),dur:Math.max(.1,(v[14]||520)/1000),
x0:v[15]||0,y0:v[16]||0,x1:v[17]||0,y1:v[18]||0,h:v[19]||30,
spin:(hs(tid!=null?tid:id,8.8)-.5)*11,tid}:null;
/* этот полёт уже проигран — второй раз не запускаем никогда */
const seen=flightSeen.get(id);
if(th&&seen&&seen.srcT0===th.srcT0&&seen.done)th=null;
const o=old.get(id);
if(o){
o.s0wx=o.s1wx;o.s0y=o.s1y;o.s0t=o.s1t;
o.s1wx=wx;o.s1y=y;o.s1t=st;
if(!o.hook&&!(o.fly>0)&&!o.rest&&!o.throw)o.r=v[4];
o.n=v[6]||undefined;o.deck=!!v[7]&&!o.hook;o.rest=rest&&!o.hook;
if(w)o.w=w;
if(fly>0&&!(o.fly>0))o.fly=fly;
o.missT=null;o.missF=null;
if(th){
if(!o.throw||o.throw.srcT0!==th.srcT0)o.throw=th;
}else if(o.throw){
flightSeen.set(id,{srcT0:o.throw.srcT0,done:true});
o.throw=null;
o.ox=(o.wx!=null?o.wx:wx)-wx;o.oy=(o.y!=null?o.y:y)-y;
o.s0wx=wx;o.s0y=y;o.s0t=st;o.s1wx=wx;o.s1y=y;o.s1t=st;
o.px=null;
}
if(o.opt){
if(ih&&ib===me){o.opt=0;o.hook=true;o.hb=ib;o.falseN=0;o.ox=0;o.oy=0;hookLock=false}
else if(ih&&ib!==me){
o.opt=0;o.hook=ih;o.hb=ib;o.ox=(o.wx!=null?o.wx:wx)-wx;o.oy=(o.y!=null?o.y:y)-y;hookLock=false;
}else{
o.falseN=(o.falseN||0)+1;
if(now-(o.optT||0)>1.2&&o.falseN>=3){
o.opt=0;o.hook=false;o.hb=null;o.ox=(o.wx!=null?o.wx:wx)-wx;o.oy=(o.y!=null?o.y:y)-y;hookLock=false;
}
}
}else{
if(o.hook!==ih||o.hb!==ib){o.ox=(o.wx!=null?o.wx:wx)-wx;o.oy=(o.y!=null?o.y:y)-y}
o.hook=ih;o.hb=ib;
if(!ih&&o.dying>0){o.dying=0;o._csT=0}
}
next.push(o);
}else{
if(removedRecent.has(id)&&now-removedRecent.get(id)<3)continue;
const islId=id>=ISL_ID_BASE?Math.floor((id-ISL_ID_BASE)/100):null;
const isl=islId!=null?islandById(islId):null;
next.push({id,k:v[1],wx,y,x:wx-D.travel(),
s0wx:wx,s0y:y,s0t:st,s1wx:wx,s1y:y,s1t:st,
vx:0,vy:0,rad:b.rad,mass:b.mass,hitCd:0,px:null,py:0,td:0,w,
r:v[4],ph:hs(id,5.5)*TAU,hook:ih,hb:ib,n:v[6]||undefined,
deck:!!v[7]&&!ih,rest:rest&&!ih,
park:false,deckT:0,age:0,fly,isl:islId,ii:islId!=null?(id-ISL_ID_BASE)%100:0,
ioy:isl?y-isl.y:0,
opt:0,ox:0,oy:0,missT:null,missF:null,_spl:0,throw:th});
}
}
for(const o of old.values()){
if(inArr.has(o.id))continue;
/* пропал из кадра во время полёта: немного ждём, потом гасим навсегда */
if(o.throw){
if(o.missF==null)o.missF=now;
if(now-o.missF<.6){o.s0wx=o.s1wx;o.s0y=o.s1y;o.s0t=o.s1t;o.s1t=st;next.push(o);continue}
flightSeen.set(o.id,{srcT0:o.throw.srcT0,done:true});
removedRecent.set(o.id,now);continue;
}
const mineHook=o.hb===me&&(o.opt||o.hook);
if(mineHook){
if(o.missT==null){o.missT=now;o.dying=.26;o._csT=0}
if(now-o.missT<.3){o.s0wx=o.s1wx;o.s0y=o.s1y;o.s0t=o.s1t;o.s1t=st;next.push(o);continue}
removedRecent.set(o.id,now);hookLock=false;continue;
}
if(o.opt)hookLock=false;
removedRecent.set(o.id,now);
}
if(flightSeen.size>240){
let n=flightSeen.size-240;
for(const k of flightSeen.keys()){flightSeen.delete(k);if(--n<=0)break}
}
if(hookLock&&now-hookLockT>1.5)hookLock=false;
if(removedRecent.size>80)removedRecent.clear();
items=next;
}
function reset(){
persistNow();
worldGen++;items=[];lootTrail=[];IID=0;spawnT=1.2;hookLock=false;
clockOffL=null;removedRecent.clear();flightSeen.clear();dropDedupe.clear();
trailDY=null;seedQueued=false;lastPassIdx=99;thrownDone=false;
lastLocalDrop={k:'',t:0};
sessionKey=null;restorePending=true;restoreAt=nowMs()+PERSIST_GRACE;
persistAt=0;lastPersist=0;
}
function init(d){if(ready)return true;D=d;ready=true;ensureCatalogs();return true}
window.RaftLoot={NAME,WEAR,TOOL,icon,
isCatalogReady:()=>catalogReady,
loadCatalogs,wearStats,WET_MIN,
setData:(w,l)=>{
if(!isObj(w)||!isObj(l))return false;
EXT.wear=w;EXT.items=l;
return finishCatalogs({wear:trimDeep(w),loot:trimDeep(l)},'setData');
},
catalogStatus:()=>({ready:catalogReady,source:catalogSource,
wear:Object.keys(WEAR).length,items:Object.keys(NAME).length,
tried:triedUrls.slice()}),
catalogFlags:()=>({islandOnly:[...ISLAND_ONLY],craftOnly:[...CRAFT_ONLY],chestOnly:[...CHEST_ONLY]}),
register:(k,def)=>{
CUSTOM[k]=def;
if(def&&def.name)NAME[k]=def.name;
if(def&&def.tool){TOOL[k]={n:(def&&def.name)||k,tool:def.tool};if(!NAME[k])NAME[k]=TOOL[k].n}
return true;
},
init,reset,seedFlow,spawnFlow,seedIsland,islandNodes,
simTick,guestTick,trailTick,packState,unpackState,
requestDrop,dropItem,dropItemNet,dropNearPlayer,spawnDropped,spitOut,netDrop,
throwItem,netThrow,aimWorld,THROW_MIN,THROW_MAX,
packPersist,restorePersist,persistNow,clearPersist,
persistInfo:()=>({key:sessionKey||worldKey(),allowed:persistAllowed(),pending:restorePending}),
collect,collectById,consumeById,take,takeWithId,takeById,restore,nearestWear,tearInfo,
itemAt,hookItem,netHook,applyHook,hasActiveHook,hookedFor,lockHook,
isWear,isTool,isUnique,rollWear,rollWearSeeded,toolOf:k=>TOOL[k]?TOOL[k].tool:null,
drawTrail,drawFloating,drawDeck,drawThrown,drawHooked,drawHooks,count:()=>items.length};
})();
