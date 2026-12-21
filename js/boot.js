/* ============================================================
RIF · СБОРКА: подключение модулей к приложению (deps),
стартовое состояние и единственный игровой цикл.
Важно для бросков по сети: actIdrop передаёт в LOOT.spawnDropped
ЯВНОГО автора броска (from) и его координаты (x0/y0) — иначе
дуга стартует от «ближайшего игрока», то есть иногда из хоста.
Сохранение выброшенного лута живёт внутри loot.js (ключ мира).
СВЯЗКА ЛУТ → КРАКЕН: onLootLand (приземление броска)注册ит
приманку через WORLD.bait, а consumeLoot реально убирает
съеденный предмет из мира. Оба вызываются только на хосте.
============================================================ */
'use strict';
/* ---------- пауза, звук и сеть ---------- */
let _modeBeforePause = 'play';
function isNetActive(){
return !!(typeof NET!=='undefined' && NET && NET.on);
}
function isNetHost(){
return !isNetActive()||!!(NET && NET.host);
}
function canControlPause(){
return isNetHost();
}
function syncPauseUi(){
const pBtn=document.getElementById('pauseBtn');
if(pBtn){
const isP=(typeof mode!=='undefined' && mode==='pause');
pBtn.textContent=isP?'▶':'⏸';
pBtn.classList.toggle('on',isP);
pBtn.disabled=!canControlPause();
pBtn.title=canControlPause()
?(isP?'Продолжить игру':'Пауза')
:'Паузой управляет хост';
}
}
function applyPauseAudio(paused){
try{
if(typeof setGamePaused==='function'){setGamePaused(!!paused);return}
if(typeof MUS!=='undefined' && MUS && typeof MUS.setSuspended==='function'){
MUS.setSuspended(!!paused || !!document.hidden);
}
}catch(e){}
}
function broadcastHostPause(paused){
if(!isNetActive()||!isNetHost())return;
try{
if(typeof NET.send==='function')NET.send('pause',{paused:!!paused,by:(typeof ME!=='undefined' && ME)?ME.id:null});
}catch(e){}
}
function setSettingsModalOpen(open){
const m=(typeof modal!=='undefined' && modal)?modal:document.getElementById('modal');
if(!m)return;
if(open){
m.classList.add('open');
if(typeof renderBinds==='function')try{renderBinds()}catch(e){}
const st=document.getElementById('settings');
if(st && typeof st.focus==='function')try{st.focus({preventScroll:true})}catch(e){}
}else{
m.classList.remove('open');
if(typeof closeModal==='function')try{closeModal()}catch(e){}
}
syncPauseUi();
if(typeof ui==='function')try{ui()}catch(e){}
}
function toggleSettings(forceState){
const currentlyOpen=(typeof isSettingsOpen==='function')?isSettingsOpen():false;
const next=(typeof forceState==='boolean')?forceState:!currentlyOpen;
setSettingsModalOpen(next);
return next;
}
function applyLocalPause(paused,{fromHost=false}={}){
if(paused){
if(typeof mode!=='undefined' && mode==='pause'){
applyPauseAudio(true);
syncPauseUi();
return;
}
_modeBeforePause=(typeof mode!=='undefined' && mode==='play')?'play':'play';
mode='pause';
if(typeof hold!=='undefined')hold=null;
if(typeof joy!=='undefined')joy=null;
if(typeof tear!=='undefined' && tear && typeof cancelTear==='function')try{cancelTear(true)}catch(e){}
if(typeof closeCtx==='function')try{closeCtx()}catch(e){}
applyPauseAudio(true);
syncPauseUi();
if(fromHost && typeof toast==='function')toast('⏸ Хост поставил игру на паузу');
if(typeof ui==='function')try{ui()}catch(e){}
}else{
if(typeof mode!=='undefined' && mode==='pause'){
mode=_modeBeforePause||'play';
}
last=performance.now();
applyPauseAudio(false);
syncPauseUi();
if(fromHost && typeof toast==='function')toast('▶ Игра продолжена');
if(typeof ui==='function')try{ui()}catch(e){}
}
}
function setPaused(paused,{fromHost=false}={}){
if(!fromHost && !canControlPause()){
if(typeof toast==='function')toast('Паузой управляет хост');
syncPauseUi();
return false;
}
applyLocalPause(!!paused,{fromHost});
if(!fromHost && isNetActive() && isNetHost()){
broadcastHostPause(!!paused);
}
return typeof mode!=='undefined' && mode==='pause';
}
function togglePause(){
if(!canControlPause()){
if(typeof toast==='function')toast('Паузой управляет хост');
syncPauseUi();
return typeof mode==='undefined'||mode!=='pause';
}
return setPaused(typeof mode==='undefined'||mode!=='pause');
}
(function bindPauseAndSettingsButtons(){
const pBtn=document.getElementById('pauseBtn');
if(pBtn && !pBtn.dataset.rifBound){
pBtn.dataset.rifBound='1';
pBtn.addEventListener('click',()=>togglePause());
}
const sClose=document.getElementById('setClose');
if(sClose && !sClose.dataset.rifBound){
sClose.dataset.rifBound='1';
sClose.addEventListener('click',()=>setSettingsModalOpen(false));
}
})();
/* ---------- инвентарь ---------- */
if(INV){try{INV.init({NAME,icon:ICON,toast,sfx,isWear:LOOT.isWear,isTool:LOOT.isTool,
wheelOk:e=>wheelOk(e),
requestDrop:i=>{const c=INV.peekAt(i);if(!c)return;INV.takeAt(i);
if(lReady())LOOT.dropItemNet(c,{type:'grid',i})},
dropItem:(c,aim)=>{if(lReady())LOOT.dropItem(c,aim)},
dropItemNet:(it,src,aim)=>{if(lReady())LOOT.dropItemNet(it,src,aim)},
give:(to,it,src)=>giveItem(to,it,src),
netMut:d=>{if(NET.on && !NET.host)NET.send('act',Object.assign({from:ME.id},d))},
context:(x,y,src,item)=>openCtx(x,y,src,item),
onChanged:()=>{dirty=true;applyLook();applyHold();ui()}})}catch(e){}}
/* ---------- сеть ---------- */
if(RNET){try{RNET.init({inv:invProxy,upg:UPG,me:()=>ME,meId:()=>ME.id,time:()=>tm,toast,ui:()=>ui(),
onHostPause:p=>applyLocalPause(!!p,{fromHost:true}),
netProbe:(st,info)=>{
if(st==='ok'){
pick.net.state='ok';pick.net.code=(info && info.code)||pick.net.code;
pick.net.players=(info && info.players)||1;
const cc=pick.net.code||'';
const pc=document.getElementById('pickCode');if(pc)pc.value=cc;
const sc=document.getElementById('code');if(sc)sc.value=cc;
toast('✅ Соединение установлено · комната '+cc);
}else{pick.net.state='err';toast('❌ '+(info||'Не удалось подключиться'))}
renderPick()},
packPresence:()=>{const o=PLR?PLR.netOut(ME):{};o.eaten=ME.eaten?1:0;return o},
plrNetIn:(q,d)=>{const wasDead=!!q.dead;if(PLR)PLR.netIn(q,d);q.eaten=!!d.eaten;
if(wasDead && !q.dead)spawnParts(q.x,q.y,q.col||'#ffd28a',30,true)},
plrStep:(q,dt,ox,oy)=>{if(PLR && !q.eaten)PLR.animate(q,dt,true)},
peerJoined:q=>{spawnParts(q.x,q.y,q.col,26,true);fx.push({x:q.x,y:q.y-14,t:0,txt:q.name+' на плоту'})},
peerLeft:q=>{if(NET.host && TEARING[q.id])tearRestore(q.id);
spawnParts(q.x,q.y,q.col,44,false);splashLocal(q.x,q.y)},
onConnected:(code,players)=>{
if(!NET.host){
if(tear)cancelTear(true);hold=null;
if(wReady())WORLD.restore();
if(lReady())LOOT.reset();
islands=[];travel=0;travelBias=0;nextIsl=1150;islSeq=1;
NET.send('inv',{from:ME.id,slots:INV.getSlots(),belt:INV.getBelt(),eq:INV.getEquip(),lv:{...myLv()}});
}else if(lReady() && LOOT.count()===0)LOOT.seedFlow();
dirty=true;applyLook();syncPauseUi();
const sc=document.getElementById('code');if(sc && code)sc.value=code;
RNET.setStatus((NET.host?'Вы хозяин · ':'Вы гость · ')+code+' · игроков: '+players);
toast(NET.host?'Комната создана: '+code:'Подключено к комнате '+code);
RNET.renderPlayers();stat()},
onRosterMsg:(p,j)=>{RNET.setStatus((NET.host?'Хозяин':'Гость')+' · игроков: '+p);
toast(j?'Игрок подключился!':'Игрок отключился')},
onRoster:()=>{stat();if(modal.classList.contains('open'))RNET.renderPlayers()},
onLeft:()=>{
if(lReady() && LOOT.persistNow)LOOT.persistNow();
if(tear)cancelTear(true);hold=null;
for(const k in TEARING)delete TEARING[k];
applyLocalPause(false);
if(CUR.mode==='guest' && CUR.char){const base=getChar(CUR.char)||{};
setChar(CUR.char,Object.assign(base,charSnap(),{id:CUR.char,name:ME.name,playMs:(base.playMs||0)+playAcc}))}
else save();
playAcc=0;CUR={char:null,world:null,mode:'solo'};
resetLocalWorld();
RNET.setStatus('Вы вышли из комнаты');RNET.renderPlayers();stat();
toMenu();toast('Комната покинута · персонаж сохранён')},
onEv:d=>onEv(d),
onSound:d=>{if(typeof mode!=='undefined' && mode==='pause')return;return onSound(d)},
packSt,unpackSt,packSy,unpackSy,
packLoot:()=>lReady()?LOOT.packState():[],
unpackLt:d=>{if(!lReady())return;
if(d && Array.isArray(d.i))LOOT.unpackState(d.i,d.t);else LOOT.unpackState(d)},
actWe:d=>{if(wReady())WORLD.applyEvent(d)},
actInv:d=>{
if(!NET.host||!d)return;
if(Array.isArray(d.slots)){
const cl=cleanSlots(d.slots);
const a=RNET.INVS[d.from]||(RNET.INVS[d.from]=INV.newArr());
for(let i=0;i<a.length;i++)a[i]=cl[i]||null}
if(Array.isArray(d.belt)){
const b=RNET.BELTS[d.from]||(RNET.BELTS[d.from]=new Array(5).fill(null));
for(let i=0;i<5;i++)b[i]=d.belt[i]||null}
if(d.eq)RNET.WORNS[d.from]=d.eq;
if(d.lv && upReady()){const L=UPG.levelsFor(d.from);L.hook=clamp(d.lv.hook|0,0,3)}
dirty=true;ui()},
actCollect:(id,from)=>{if(lReady())LOOT.collectById(id,from)},
actTear:(from,p,d)=>actTear(from,p,d),
actImove:(from,src,dst)=>{if(src && dst)applyMoveOn(from,src,dst);
if(from===ME.id)INV.refresh();dirty=true;ui()},
/* КЛЮЧЕВОЕ: from + x0/y0 — дуга всегда стартует от бросившего игрока */
actIdrop:(from,src,d)=>{takeFromRec(from,src);
if(lReady())LOOT.spawnDropped({k:d.k,n:d.n||1,w:d.w},d.x||0,d.y||0,
{from:from,x0:d.x0,y0:d.y0,dur:d.dur,h:d.h,tid:d.tid});
if(from===ME.id)INV.refresh();dirty=true;ui()},
actIthrow:(from,src,d)=>{takeFromRec(from,src);
if(lReady() && LOOT.netThrow)LOOT.netThrow(d,from);
if(from===ME.id)INV.refresh();dirty=true;ui()},
actIgive:(from,src,to,d)=>{takeFromRec(from,src);
const left=placePlayer(to,[{k:d.k,n:d.n||1,w:d.w||null}]);
if(left.length && lReady())LOOT.dropNearPlayer(left[0],pById(to)||ME);
if(NET.host)NET.send('ev',{k:d.k,x:0,y:0,who:to,nm:(pById(from)||{}).name||'Друг',n:d.n||1});
dirty=true;ui()},
actGain:(from,list)=>{if(Array.isArray(list) && list.length)placePlayer(from,list);
if(from===ME.id)INV.refresh();dirty=true;ui()},
pullDirty:()=>{const d=dirty;dirty=false;return d},
actHook:(id,from)=>{if(lReady())LOOT.netHook(id,from)},
actBuy:d=>hostApply('hook',d.from,d.bagTake,d.beltTake,false,null),
actCraft:d=>hostApply('craft',d.from,d.bagTake,d.beltTake,d.grantBelt,d.r),
actTile:(tx,ty,m,from)=>tileAction(tx,ty,m,from),
actGive:(from,to,k,n,w,belt)=>{
const rec=recOf(from),arr=belt?rec.belt:rec.grid;
for(let i=0;i<arr.length;i++){const s=arr[i];
if(s && s.k===k){const t=Math.min(s.n,n||1);s.n-=t;if(s.n<=0)arr[i]=null;break}}
const left=placePlayer(to,[{k,n:n||1,w}]);
if(left.length && lReady())LOOT.dropNearPlayer(left[0],pById(to)||ME);
if(NET.host)NET.send('ev',{k,x:0,y:0,who:to,nm:(pById(from)||{}).name||'Друг',n:n||1});
dirty=true;ui()},
actDrop:(k,n,x,y)=>{if(lReady())LOOT.netDrop(k,n,x,y)},
actIslandLoot:(id,idx,from)=>{if(lReady() && LOOT.netIslandLoot)LOOT.netIslandLoot(id,idx,from)},
actIslandTear:(id,idx,back)=>{const isl=islandById(id);
if(!isl||!isl.loot||!isl.loot[idx])return;isl.loot[idx].taken=!back;dirty=true;ui()},
actNoise:(x,y,n)=>{if(canNoise())WORLD.noise(x,y,n)},
actStrike:(from,x,y)=>{if(wReady())WORLD.strikeFrom(from,x,y)},
playerMeta:p=>{const me=p===ME,col=/^#[0-9a-f]{6}$/i.test(p.col)?p.col:'#3b82c4';
return{name:me?(ME.name||'Вы'):(p.name||'Игрок'),col,
tag:p.eaten?'в пасти':(p.dead?(p.dead.water?'тонет':'без сознания'):
(me?(NET.on?(NET.host?'хозяин':'гость'):'вы'):((p.hold && p.hold.main)||'без инструмента')))}},
setNick:v=>{ME.name=v;RNET.renderPlayers()}})}catch(e){}}
/* ---------- мастерская ---------- */
try{UPG.init({NAME,icon:ICON,container:'#ups',meId:()=>ME.id,
countRes:k=>INV.countAll(k),craft:rid=>doCraft(rid),buyHook:()=>doHook()})}catch(e){}
/* ---------- лут ---------- */
if(LOOT){try{LOOT.init({TS,tiles:()=>S.tiles,raftAt,raftSpeed,travel:()=>travel,camY:()=>cam.y,
time:()=>tm,view:()=>({W,H}),sx,sy,s2w,zoom:()=>ZOOM,viewport:()=>({w:W/ZOOM,h:H/ZOOM}),
islands:()=>islands,me:()=>ME,meId:()=>ME.id,pById,bagFor,
handOf:(p,side)=>handOf(p,side),
addGot:()=>{S.got++},inv:invProxy,
rangeFor:id=>UPG.range(UPG.levelsFor(id)),hookSpFor:id=>UPG.hookSp(UPG.levelsFor(id)),
placePlayer:(id,list)=>placePlayer(id,list),
islandMark:(islId,ii,taken)=>{const s=islandById(islId);if(!s)return;
const bit=1<<(ii|0);const was=!!(s.taken&bit);
if(taken)s.taken|=bit;else s.taken&=~bit;
if(was!==!!taken)dirty=true},
toast,sfx,sfxAt:(n,k,q,x,y)=>sfxAt(n,k,q,x,y,'world',NET.on),
sfxMe:(n,k,q,x,y)=>sfxMe(n,k,q,x,y),
fx:o=>fx.push(o),burst:burstAt,splash,splashLocal,
/* ПРИЗЕМЛЕНИЕ БРОСКА → ПРИМАНКА ДЛЯ КРАКЕНА.
landThrow сам зовёт это только на хосте; лут на плоту не агрит. */
onLootLand:info=>{if(!info||info.deck)return;
if(wReady() && WORLD.bait)WORLD.bait(info.x,info.y,info)},
net:{on:()=>NET.on,host:()=>NET.host,send:(t,d)=>NET.send(t,d)},
dirty:()=>{dirty=true},ui:()=>ui()})}catch(e){}}
/* ---------- мир / кальмар ---------- */
if(WORLD){try{WORLD.init({NAME,TS,inv:invProxy,toast,ui:()=>ui(),
sfx:(n,k,q)=>{if(NET.on && !NET.host)return;
const kp=(wReady() && WORLD.krakenPos)?WORLD.krakenPos():null;
sfxAt(n,k,q,kp?kp.x:ME.x,kp?kp.y:ME.y,'world',NET.on)},
upg:{levelsFor:id=>({spear:holdsTool(id,'spear')?1:0,hook:(UPG.levelsFor(id)||{}).hook|0})},
me:()=>ME,players:()=>allP(),pById,bagFor,tiles:()=>S.tiles,got:()=>S.got,solid,
islands:()=>islands,onRaft:()=>raftAt(ME.x,ME.y),travel:()=>travel,splash,
hurt:(a,kx,ky)=>hurtPlayer(a,kx,ky),knock:(id,kx,ky)=>knockPlayer(id,kx,ky),
shake:v=>{shake=Math.max(shake,v)},fx:o=>fx.push(o),time:()=>tm,view:()=>({W,H,ZOOM,cam}),
sx,sy,s2w,rangeFor:id=>UPG.range(UPG.levelsFor(id)),
/* КРАКЕН СЪЕДАЕТ ПРИМАНКУ: реально убираем предмет из мира.
false = лут уже подобрали — кракен просто хватанёт воду. */
consumeLoot:id=>{if(lReady() && LOOT.consumeById)return LOOT.consumeById(id);return false},
takeEatable:id=>{
const out=[];
if(id===ME.id && (!NET.on||NET.host)){
const eq=INV.getEquip();
for(const s of EQ_KEYS){const e=eq[s];if(e && e.k)out.push({k:e.k,w:{c:e.c,c2:e.c2}})}
INV.setEquip({hat:null,top:null,bottom:null,shoes:null,gloves:null});
const belt=INV.getBelt();
for(let i=0;i<belt.length;i++){const it=belt[i];
if(it && LOOT.isTool(it.k)){out.push({k:it.k,w:it.w});INV.takeBelt(i)}}
applyLook();applyHold();
}else{
const rec=recOf(id);
for(const s of EQ_KEYS){const e=rec.eq[s];
if(e && e.k){out.push({k:e.k,w:{c:e.c,c2:e.c2}});rec.eq[s]=null}}
for(let i=0;i<rec.belt.length;i++){const it=rec.belt[i];
if(it && LOOT.isTool(it.k)){out.push({k:it.k,w:it.w});rec.belt[i]=null}}}
dirty=true;ui();return out},
setEaten:(id,on)=>{
const p=pById(id);if(!p)return;
p.eaten=!!on;
if(on){p.vx=0;p.vy=0;p.act=null;p.tear=null;p.dead=null;
if(id===ME.id){if(tear)cancelTear(true);hold=null;closeCtx();if(INV)INV.close()}}},
respawnEaten:id=>{
const p=pById(id);if(!p)return;
p.eaten=false;p.dead=null;p.hp=45;p.cold=0;p.immune=8;
const k=[...S.tiles][0];
if(k){const[a,b]=k.split(',').map(Number);p.x=a*TS;p.y=b*TS}else{p.x=0;p.y=0}
p.vx=0;p.vy=0;p.sw=false;p.assemble=.9;
spawnParts(p.x,p.y,p.col||'#ffd28a',34,true);
if(id===ME.id){
INV.setEquip({hat:null,top:null,bottom:null,shoes:null,gloves:null});
if(PLR)PLR.setLook(ME,{bottom:{s:'shorts',c:'#2f6f8f'}},false);
applyLook();applyHold();INV.refresh();
toast('🩲 Ты выбрался на плот в плавках. Лови свои вещи!')}
splashLocal(p.x,p.y);dirty=true;ui()},
spitItem:(it,x,y,vx,vy)=>{if(lReady() && LOOT.spitOut && (!NET.on||NET.host))
LOOT.spitOut({k:it.k,w:it.w},x,y,vx,vy)},
net:{on:()=>NET.on,host:()=>NET.host,send:(t,d)=>NET.send(t,d)}})}catch(e){}}
/* ---------- заставка ---------- */
if(INTRO){try{introOK=INTRO.init({hs,lerpHex,shade,sfx,initAudio,isTouch,reduceMotion,
isActive:()=>mode==='intro'})}catch(e){introOK=false}}
if(!introOK)introEl.classList.add('hide');
/* ---------- старт ---------- */
mode='intro';document.body.classList.add('in-intro');
rs();resetLocalWorld();applyLook();applyHold();
syncLook();stat();ui();refreshIntroHint();renderPick();
syncPauseUi();
let last=performance.now();
function loop(n){
const dt=Math.min(.05,(n-last)/1000);last=n;
if(!document.hidden){
if(mode==='intro' && introOK){tm+=dt;INTRO.tick(dt);INTRO.draw()}
else if(mode==='play'){tm+=dt;update(dt);draw()}
else if(mode==='pause'){draw()}
}
requestAnimationFrame(loop)}
requestAnimationFrame(loop);