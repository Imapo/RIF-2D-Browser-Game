/* ============================================================
RIF · ЛУТ → КРАКЕН (window.RaftLootBait) v3
Автономный мост RaftLoot ↔ RaftKraken. boot.js править не нужно.

ГЛАВНОЕ В v3 — ШТОРМ:
на storm кальмар почти не бывает в 'roam', а старый кракен умеет
переключаться на лут только из 'roam'/'retreat'. Мост принудительно
освобождает его (kick → roam) и тут же отдаёт приманку, поэтому
отвлечение срабатывает из dash / approach / windup / feel / retreat
на любой сложности. Захват и поедание игрока не прерываются.

Совместимость:
• новый кракен (есть setLootBridge) — лут берёт/жуёт/выплёвывает он;
• старый кракен — мост сам забирает предмет щупальцем, держит его
  во рту и выплёвывает порциями, ничего не уничтожая.

Подключение: после loot.js и enemy_kraken.js, до boot.js.
Отладка: RaftLootBait.debug(true) или ?baitdebug=1
============================================================ */
(function(){
'use strict';
const VER='3.0.0';
if(window.RaftLootBait&&typeof window.RaftLootBait.destroy==='function'){
try{window.RaftLootBait.destroy()}catch(e){}
}

const CFG={
ttl:30,             // жизнь приманки в мосте
pollHz:30,
maxBaits:12,
reach:22,           // px: щупальце коснулось лута
trackMove:14,       // px: насколько лут должен уплыть, чтобы уточнить цель
kickCdStorm:.4,     // шторм: настойчивее
kickCd:.65,
chew:1.5,           // жевание до первого плевка (старый кракен)
spitEvery:[.5,.85]
};

let enabled=true,diffOverride=null,raf=0,acc=0,last=0;
let panel=null,panelOn=false,bridgeAt=0;
let cargo=null;                       // добыча во рту (для старого кракена)
let lastEvent='—',kicks=0,grabs=0;
const baits=new Map();
const flying=new Map();
let lastState='';

const nowS=()=>(typeof performance!=='undefined'&&performance.now?performance.now():Date.now())/1000;
function netOn(){try{return typeof NET!=='undefined'&&!!NET&&!!NET.on}catch(e){return false}}
function isHost(){try{return !netOn()||!!NET.host}catch(e){return true}}
function travelNow(){try{return typeof travel!=='undefined'&&isFinite(travel)?travel:0}catch(e){return 0}}
function gotNow(){try{return typeof S!=='undefined'&&S?(S.got|0):0}catch(e){return 0}}
function playing(){try{return typeof mode==='undefined'||mode==='play'}catch(e){return true}}
function say(m){try{if(typeof toast==='function')toast(m)}catch(e){}}
function K(){return window.RaftKraken||null}
function L(){return window.RaftLoot||null}
function nativeKr(){const k=K();return !!(k&&typeof k.setLootBridge==='function')}

function detectDifficulty(){
if(diffOverride)return diffOverride;
const cands=[
()=>window.RaftWorld&&typeof window.RaftWorld.difficulty==='function'?window.RaftWorld.difficulty():null,
()=>typeof WORLD!=='undefined'&&WORLD&&typeof WORLD.difficulty==='function'?WORLD.difficulty():null,
()=>typeof S!=='undefined'&&S?(S.diff||S.difficulty||null):null,
()=>typeof DIFF!=='undefined'&&typeof DIFF==='string'?DIFF:null,
()=>window.RaftSettings&&window.RaftSettings.difficulty||null
];
for(const f of cands){let v=null;try{v=f()}catch(e){}
if(v==='calm'||v==='normal'||v==='storm')return v}
return 'normal';
}
function threshold(){const d=detectDifficulty();return d==='storm'?2:d==='calm'?8:4}
function nameOf(k){const l=L();return (l&&l.NAME&&l.NAME[k])||k}

function valueOf(k){
let w=0;
const cat=window.RIF_LOOT_ITEMS_DATA||window.RIF_LOOT_ITEMS||null;
if(cat){
const r=cat.resources&&cat.resources[k];
if(r&&typeof r.weight==='number')w=r.weight;
const c=cat.containers&&cat.containers[k];
if(c&&typeof c.weight==='number')w=c.weight*3;
}
const l=L();
if(!w&&l){
if(l.WEAR&&l.WEAR[k])w=2.2;
else if(l.TOOL&&l.TOOL[k])w=2.6;
}
if(!w)w=(k==='meat'||k==='fish')?3:1;
return Math.max(1,Math.min(9,w));
}

/* ---------- мост для нового кракена ---------- */
function applyBridge(){
const k=K(),l=L();
if(!k||typeof k.setLootBridge!=='function')return false;
k.setLootBridge({
take:id=>{
if(!isHost()||!l||typeof l.takeById!=='function')return null;
return l.takeById(id)||null;
},
spit:(it,x,y,vx,vy)=>{
if(!isHost()||!l||typeof l.spitOut!=='function')return false;
l.spitOut({k:it.k,w:it.w||undefined},x,y,vx,vy);
return true;
},
icon:(g,key,r,w,world)=>{
if(!l||typeof l.icon!=='function')return false;
l.icon(g,key,r,w,world);return true;
},
name:(l&&l.NAME)||{},
difficulty:()=>detectDifficulty()
});
bridgeAt=nowS();
return true;
}

/* ---------- ПРИМАНКИ ---------- */
function baitTTL(){return nativeKr()?CFG.ttl:12}
function ping(b,force){
const k=K();
if(!k||typeof k.bait!=='function')return false;
const t=nowS();
const cd=detectDifficulty()==='storm'?CFG.kickCdStorm:CFG.kickCd;
if(!force&&t-b.pinged<cd)return false;
b.pinged=t;
try{return !!k.bait(b.x,b.y,{id:b.id,k:b.k,val:b.val,ttl:baitTTL()})}catch(e){return false}
}

/* ПРИНУДИТЕЛЬНОЕ ОСВОБОЖДЕНИЕ: без него на шторме не переагрится */
function kickToRoam(st){
const k=K();
if(!k||typeof k.applyState!=='function'||!st||!Array.isArray(st.k))return false;
const a=st.k.slice();
a[3]='roam';   // состояние
a[5]=0;        // щупальце убрано
a[8]='';       // жертвы нет
a[11]='';      // фаза сброшена
a[14]=0;       // не тащит
a[15]='tile';  // режим сброшен
try{
k.applyState({k:a,n:st.n,e:st.e,gp:null});
kicks++;
return true;
}catch(e){return false}
}

function register(id,v){
if(detectDifficulty()==='calm')return;
const key=v[1],val=valueOf(key);
const b={id,k:key,val,x:v[2]-travelNow(),y:v[3],born:nowS(),pinged:0,
tries:0,seenState:'',tx:v[2]-travelNow(),ty:v[3]};
baits.set(id,b);
if(baits.size>CFG.maxBaits)baits.delete(baits.keys().next().value);
lastEvent='приманка: '+nameOf(key)+' · вес '+val.toFixed(1);
ping(b,true);
}

function bestBait(kx,ky){
let best=null,score=-1;
for(const b of baits.values()){
const d=Math.hypot(b.x-kx,b.y-ky);
const s=(b.val*2.2)/(1+d/220);
if(s>score){score=s;best=b}
}
return best;
}

/* ---------- добыча во рту (старый кракен) ---------- */
function mouthPos(){
const k=K();
let p=null,a=0;
try{
p=k&&k.krakenPos?k.krakenPos():null;
const st=k&&k.netState?k.netState():null;
if(st&&st.k)a=st.k[2]||0;
}catch(e){}
if(!p)return null;
return{x:p.x+Math.cos(a)*26,y:p.y+Math.sin(a)*26,a};
}
function grabCargo(b){
const l=L();
if(!l||typeof l.takeById!=='function')return false;
let snap=null;
try{snap=l.takeById(b.id)}catch(e){return false}
if(!snap||!snap.k)return false;
const n=Math.max(1,snap.n|0||1);
cargo={k:snap.k,n,w:snap.w||null,left:n,t:0,next:CFG.chew};
grabs++;
baits.delete(b.id);
lastEvent='схвачено: '+nameOf(snap.k)+' ×'+n;
say('🦑 Кальмар схватил '+nameOf(snap.k)+' и тащит ко рту');
return true;
}
function cargoTick(dt){
if(!cargo)return;
cargo.t+=dt;
if(cargo.t<cargo.next)return;
const l=L(),m=mouthPos();
if(!l||typeof l.spitOut!=='function'||!m){cargo.next=cargo.t+.4;return}
const a=m.a+(Math.random()-.5)*2.2;
const sp=140+Math.random()*120;
l.spitOut({k:cargo.k,w:cargo.w||undefined},m.x,m.y,Math.cos(a)*sp,Math.sin(a)*sp);
cargo.left--;
cargo.next=cargo.t+CFG.spitEvery[0]+Math.random()*(CFG.spitEvery[1]-CFG.spitEvery[0]);
if(cargo.left<=0){
lastEvent='выплюнуто: '+nameOf(cargo.k)+' ×'+cargo.n;
say('🦑 Кальмар всё выплюнул и потерял интерес');
cargo=null;
}else lastEvent='выплёвывает: '+nameOf(cargo.k)+' · осталось '+cargo.left;
}

/* ---------- ОСНОВНОЙ ОПРОС ---------- */
function poll(dt){
const k=K(),l=L();
if(!enabled||!k||!l||typeof l.packState!=='function')return;
if(!isHost()){baits.clear();flying.clear();cargo=null;return}
if(!playing())return;
if(typeof k.isReady==='function'&&!k.isReady())return;
const t=nowS();
if(nativeKr()&&t-bridgeAt>2)applyBridge();
cargoTick(dt);

let arr=null;
try{arr=l.packState()}catch(e){return}
if(!Array.isArray(arr))return;
const tr=travelNow();
const live=new Map(),stillFlying=new Set();
for(const v of arr){
if(!v||v[0]==null)continue;
live.set(v[0],v);
if(v[13]!=null){
stillFlying.add(v[0]);
if(!flying.has(v[0]))flying.set(v[0],1);
}
}
for(const id of [...flying.keys()]){
if(stillFlying.has(id))continue;
flying.delete(id);
const v=live.get(id);
if(!v||v[7]||v[5])continue;   // на плоту или сразу на крюке — не приманка
register(id,v);
}
for(const b of [...baits.values()]){
const v=live.get(b.id);
if(!v||v[5]||v[13]!=null||t-b.born>CFG.ttl){
if(!v)lastEvent='лут исчез: '+nameOf(b.k);
baits.delete(b.id);
continue;
}
b.x=v[2]-tr;b.y=v[3];
}

let st=null;
try{st=typeof k.netState==='function'?k.netState():null}catch(e){}
const kk=st&&st.k;
if(!kk)return;
const state=kk[3],mode=kk[15],tipX=kk[6],tipY=kk[7];
const busyCargo=kk.length>33?kk[33]:'';
if(state!==lastState){lastState=state;for(const b of baits.values())b.tries=0}
if(!baits.size)return;
const b=bestBait(kk[0],kk[1]);
if(!b)return;

/* старый кракен: касание щупальцем = забираем предмет сами */
if(!nativeKr()&&!cargo&&mode==='loot'&&state==='feel'){
if(Math.hypot(tipX-b.x,tipY-b.y)<CFG.reach){grabCargo(b);return}
}

/* уже идёт за лутом — только уточняем координаты дрейфующего предмета */
if(mode==='loot'){
b.tries=0;
if(Math.hypot(b.x-b.tx,b.y-b.ty)>CFG.trackMove){
if(ping(b,true)){b.tx=b.x;b.ty=b.y}
}
return;
}

/* занят игроком — не трогаем */
if(state==='grab'||state==='maw'||state==='eat'||busyCargo||cargo)return;

/* СВОБОДНЫЕ СОСТОЯНИЯ: старый кракен сам возьмёт приманку */
if(state==='roam'||state==='retreat'){ping(b,false);return}

/* БОЕВЫЕ СОСТОЯНИЯ (шторм): освобождаем и сразу отдаём приманку */
if(b.tries>=6)return;
const cd=detectDifficulty()==='storm'?CFG.kickCdStorm:CFG.kickCd;
if(t-b.pinged<cd)return;
b.tries++;
if(nativeKr()){ping(b,true);return}
if(kickToRoam(st)){
ping(b,true);
lastEvent='переагровка ('+state+') → лут';
}
}

/* ---------- ПАНЕЛЬ ОТЛАДКИ ---------- */
const CSS=`
.rlb-panel{position:fixed;right:14px;bottom:14px;z-index:9999;pointer-events:none;
min-width:262px;padding:11px 13px;border-radius:12px;
background:linear-gradient(160deg,rgba(7,17,28,.94),rgba(10,30,44,.94));
border:1px solid rgba(95,208,200,.34);
box-shadow:0 12px 34px rgba(0,10,20,.55),inset 0 1px 0 rgba(255,255,255,.06);
font:600 12px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
color:#cfe6f2;letter-spacing:.2px}
.rlb-h{display:flex;align-items:center;gap:7px;margin-bottom:7px;
padding-bottom:6px;border-bottom:1px solid rgba(95,208,200,.2);
font-size:12px;color:#5fd0c8;text-transform:uppercase;letter-spacing:1.1px}
.rlb-dot{width:7px;height:7px;border-radius:50%;background:#5fd0c8;box-shadow:0 0 9px #5fd0c8}
.rlb-row{display:flex;justify-content:space-between;gap:12px}
.rlb-row span:last-child{color:#eaf6ff}
.rlb-hot{color:#ff7a5c!important}.rlb-ok{color:#7ee08a!important}.rlb-amber{color:#ffd28a!important}
.rlb-ev{margin-top:7px;padding-top:6px;border-top:1px solid rgba(95,208,200,.16);
color:#8fb3c6;font-weight:500;font-size:11px}
`;
function ensurePanel(){
if(panel||typeof document==='undefined')return;
const s=document.createElement('style');s.textContent=CSS;document.head.appendChild(s);
panel=document.createElement('div');panel.className='rlb-panel';
panel.innerHTML='<div class="rlb-h"><i class="rlb-dot"></i>Приманки кракена</div><div class="rlb-body"></div>';
document.body.appendChild(panel);
}
function drawPanel(){
if(!panelOn)return;
ensurePanel();if(!panel)return;
const k=K();
let st=null;try{st=k&&k.netState?k.netState():null}catch(e){}
const kk=st&&st.k,d=detectDifficulty(),got=gotNow(),th=threshold();
let near='—';
if(kk&&baits.size){const b=bestBait(kk[0],kk[1]);if(b)near=Math.round(Math.hypot(b.x-kk[0],b.y-kk[1]))+' px'}
const krTxt=kk?(kk[3]+(kk[15]&&kk[15]!=='tile'?' / '+kk[15]:'')):'нет';
const cg=cargo?(nameOf(cargo.k)+' ×'+cargo.left):(kk&&kk.length>33&&kk[33]?kk[33]+' ×'+(kk[34]|0):'—');
const rows=[
['сложность',d+(diffOverride?' (ручная)':''),d==='storm'?'rlb-hot':''],
['кракен',krTxt,kk?'rlb-ok':(got>=th?'':'rlb-hot')],
['собрано / порог',got+' / '+th,''],
['приманок',String(baits.size),baits.size?'rlb-amber':''],
['дистанция',near,''],
['во рту',cg,cg!=='—'?'rlb-amber':''],
['переагровок',String(kicks),'']
];
panel.querySelector('.rlb-body').innerHTML=
rows.map(r=>'<div class="rlb-row"><span>'+r[0]+'</span><span class="'+r[2]+'">'+r[1]+'</span></div>').join('')+
'<div class="rlb-ev">'+lastEvent+'</div>';
}

/* ---------- ЦИКЛ ---------- */
function frame(n){
raf=requestAnimationFrame(frame);
if(!last)last=n;
const dt=Math.min(.25,(n-last)/1000);last=n;
acc+=dt;
const step=1/CFG.pollHz;
let guard=0;
while(acc>=step&&guard++<4){acc-=step;try{poll(step)}catch(e){}}
if(panelOn&&Math.floor(n/200)!==Math.floor((n-16)/200))drawPanel();
}
raf=requestAnimationFrame(frame);
applyBridge();

function setDebug(v){
panelOn=v==null?!panelOn:!!v;
if(panelOn){ensurePanel();drawPanel()}
else if(panel){panel.remove();panel=null}
return panelOn;
}
try{if(typeof location!=='undefined'&&/[?&]baitdebug=1/.test(location.search))setDebug(true)}catch(e){}

window.RaftLootBait={
version:VER,
enable:v=>{enabled=v==null?true:!!v;if(!enabled){baits.clear();flying.clear();cargo=null}return enabled},
setDifficulty:v=>{
if(v===null||v==='auto'){diffOverride=null}
else if(v==='calm'||v==='normal'||v==='storm'){
diffOverride=v;
if(v==='calm'){baits.clear();flying.clear();cargo=null}
}
applyBridge();
const k=K();
if(k&&typeof k.onDifficultyChange==='function')try{k.onDifficultyChange(detectDifficulty())}catch(e){}
return detectDifficulty();
},
setTTL:s=>{if(isFinite(s)&&s>2)CFG.ttl=Math.min(180,s);return CFG.ttl},
debug:setDebug,
state:()=>{
const k=K();
let st=null;try{st=k&&k.netState?k.netState():null}catch(e){}
const kk=st&&st.k;
return{
version:VER,enabled,difficulty:detectDifficulty(),native:nativeKr(),
got:gotNow(),threshold:threshold(),host:isHost(),kicks,grabs,
kraken:kk?{state:kk[3],mode:kk[15],phase:kk[11]}:null,
cargo:cargo?{k:cargo.k,left:cargo.left}:null,
baits:[...baits.values()].map(b=>({id:b.id,k:b.k,val:+b.val.toFixed(1),
x:Math.round(b.x),y:Math.round(b.y),tries:b.tries,age:+(nowS()-b.born).toFixed(1)})),
lastEvent
};
},
/* ручная проверка без броска: навести кракена на точку */
probe:(x,y,val)=>{
const k=K();
if(!k||typeof k.bait!=='function')return false;
let st=null;try{st=k.netState?k.netState():null}catch(e){}
if(st&&st.k&&['dash','approach','windup','feel'].indexOf(st.k[3])>=0&&!nativeKr())kickToRoam(st);
return !!k.bait(x,y,{k:'probe',val:val||3,ttl:baitTTL()});
},
destroy:()=>{if(raf)cancelAnimationFrame(raf);raf=0;if(panel){panel.remove();panel=null}baits.clear();flying.clear();cargo=null}
};
})();