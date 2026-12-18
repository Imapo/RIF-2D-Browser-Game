/* ============================================================
   RIF · ИНТЕРФЕЙС: масштаб/канвас, применение персонажа и мира,
   автосейв, панели/окна/вкладки, HUD комнаты и списка игроков,
   жизненные полоски (всегда видимы), тосты и статус, частички,
   урон/всплески, контекстное меню предмета.
   ============================================================ */
'use strict';
function ui(){stat();dirty=true;if(upReady())UPG.render();if(INV&&INV.isReady())INV.render()}
function recalcZoom(){
 ZOOM=Math.max(.6,Math.min(3.2,Math.max(1,Math.min(2,680/Math.min(W,H)))*zoomUser));
 viewR=Math.hypot(W,H)/2/ZOOM;
 document.getElementById('zoomVal').textContent=ZOOM.toFixed(1)+'×';
 const r=document.getElementById('zoomRange'),pv=Math.round(zoomUser*100);
 if(+r.value!==pv)r.value=pv}
function rs(){
 DPR=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;
 cv.width=W*DPR;cv.height=H*DPR;g.setTransform(DPR,0,0,DPR,0,0);
 recalcZoom();if(INTRO&&INTRO.isReady())INTRO.resize()}
addEventListener('resize',rs);
function setZoomUser(v){zoomUser=Math.min(2,Math.max(.6,v));recalcZoom();
 try{localStorage.setItem('raft_zoom',String(zoomUser))}catch(e){}}
document.getElementById('zoomRange').oninput=e=>setZoomUser(parseInt(e.target.value,10)/100);
document.getElementById('zoomOut').onclick=()=>setZoomUser(zoomUser-.1);
document.getElementById('zoomIn').onclick=()=>setZoomUser(zoomUser+.1);

/* ---------- HUD: комната и список игроков ----------
   Заголовок «Экипаж» убран — остаются только карточки игроков
   со статусом (на плоту / плывёт / в кальмаре) и их здоровьем.
   Полоска жизни в HUD видна всегда, даже при нулевом HP. */
let ROOM_CODE='',roomBox=null,roomCodeEl=null,roomCopyBtn=null,
    crewBox=null,crewListEl=null,crewSig='',crewRows=[],hudStyled=false;

['join','enter'].forEach(fn=>{
 if(RNET&&typeof RNET[fn]==='function'&&!RNET['__tap_'+fn]){
  const orig=RNET[fn];
  RNET[fn]=function(code){if(code)ROOM_CODE=String(code);return orig.apply(this,arguments)};
  RNET['__tap_'+fn]=true;
 }});

function injectHudStyle(){
 if(hudStyled)return;hudStyled=true;
 const st=document.createElement('style');
 st.textContent=`
#leftcol{max-height:calc(100dvh - 104px);padding-right:2px;
 scrollbar-width:thin;scrollbar-color:var(--acc2) rgba(255,255,255,.12)}
#leftcol>*{flex:0 0 auto}
#leftcol::-webkit-scrollbar{width:7px}
#leftcol::-webkit-scrollbar-track{background:rgba(255,255,255,.10);border-radius:4px}
#leftcol::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--acc2),var(--acc));border-radius:4px}
#leftcol::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,#ffe0b0,#f0a43c)}
#leftcol #roomBox #roomCode {font-size:11px;}
#hud .hrow{display:flex}
#hpb{transition:width .18s ease-out,background .3s}
#hpb.low{animation:hpLow .85s ease-in-out infinite}
@keyframes hpLow{0%,100%{filter:brightness(1)}50%{filter:brightness(1.55)}}
#hud .bar.empty{background:rgba(217,72,60,.28);box-shadow:inset 0 0 0 1px rgba(255,138,122,.45)}
#roomBox{display:flex;align-items:center;gap:6px;margin-top:7px;padding:5px 6px 5px 7px;border-radius:10px;
 background:linear-gradient(135deg,rgba(95,208,200,.22),rgba(47,168,224,.12));
 border:1px solid rgba(95,208,200,.38);box-shadow:inset 0 1px 0 rgba(255,255,255,.22)}
#roomBox[hidden]{display:none}
#roomBox .rdot{width:7px;height:7px;border-radius:50%;flex:0 0 auto;background:#5fd08a;
 box-shadow:0 0 8px #5fd08a;animation:roomPulse 2.1s ease-in-out infinite}
@keyframes roomPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.8)}}
#roomBox .rlbl{font-size:9px;letter-spacing:.1em;text-transform:uppercase;flex:0 0 auto}
#roomBox b{flex:1;min-width:0;font:700 13px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
 letter-spacing:.16em;overflow:hidden;text-overflow:ellipsis}
#roomCopy{width:24px;height:24px;min-width:24px;font-size:11px;border-radius:7px}
#roomCopy.done{background:linear-gradient(135deg,#b6ffd4,#2f8f5b);color:#062812;border-color:transparent}
#crewBox{margin-top:6px}
#crewBox[hidden]{display:none}
.crewList{display:flex;flex-direction:column;gap:3px;max-height:150px;overflow-y:auto;padding-right:2px;
 scrollbar-width:thin;scrollbar-color:var(--acc2) rgba(255,255,255,.12)}
.crewList::-webkit-scrollbar{width:6px}
.crewList::-webkit-scrollbar-track{background:rgba(255,255,255,.10);border-radius:3px}
.crewList::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--acc2),var(--acc));border-radius:3px}
.crewList::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,#ffe0b0,#f0a43c)}
.crewRow{display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:9px;
 background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.14);transition:opacity .2s,background .2s}
.crewRow.me{background:linear-gradient(135deg,rgba(255,196,107,.22),rgba(224,146,47,.10));
 border-color:rgba(255,196,107,.42)}
.crewRow.gone{opacity:.48}
.cdot{width:9px;height:9px;flex:0 0 auto;box-shadow:0 0 0 1.5px rgba(255,255,255,.4);margin-top: -14px;}
.cmeta{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.cline{display:flex;align-items:center;gap:4px;min-width:0}
.cname{font-size:11px;font-weight:600;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ctag{font-style:normal;font-size:8px;letter-spacing:.05em;padding:1px 4px;border-radius:6px;flex:0 0 auto;
 background:rgba(255,255,255,.2);color:var(--ink);opacity:.85}
.ctag[hidden]{display:none}
.ctag.host{background:linear-gradient(135deg,#ffd28a,#e0922f);color:#2a1602;font-weight:800;opacity:1}
.csub{font-size:9px;line-height:1.2;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chp{height:3px;border-radius:2px;background:rgba(4,18,30,.34);overflow:hidden}
.chp[hidden]{display:none}
.chp i{display:block;height:100%;border-radius:2px;background:linear-gradient(90deg,#b8352b,#ff7a63);
 transition:width .25s ease-out}
#toast{bottom:auto;top:calc(14px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);
 max-width:min(460px,calc(100vw - 420px));font-size:12px;padding:7px 13px}
@media (max-width:820px){
 #toast{left:auto;right:8px;transform:none;top:calc(112px + env(safe-area-inset-top,0px));
  max-width:calc(100vw - 180px);text-align:right}
}
@media (max-height:620px){.crewList{max-height:96px}}
@media (max-width:380px){.csub{display:none}.crewList{max-height:112px}}`;
 document.head.appendChild(st);
}
function buildHud(){
 const hud=document.getElementById('hud');if(!hud)return;
 ['suit','drift','stat'].forEach(id=>{
  const el=document.getElementById(id);if(el&&el.parentNode)el.parentNode.removeChild(el)});
 injectHudStyle();
 if(document.getElementById('roomBox'))return;
 roomBox=document.createElement('div');roomBox.id='roomBox';roomBox.hidden=true;
 roomBox.innerHTML='<span class="rdot"></span><span class="rlbl">Комната</span>'+
  '<b id="roomCode">—</b>'+
  '<button class="icon-btn sm" id="roomCopy" type="button" title="Скопировать код комнаты">⧉</button>';
 hud.appendChild(roomBox);
 crewBox=document.createElement('div');crewBox.id='crewBox';crewBox.hidden=true;
 crewBox.innerHTML='<div class="crewList" id="crewList"></div>';
 hud.appendChild(crewBox);
 roomCodeEl=roomBox.querySelector('#roomCode');
 roomCopyBtn=roomBox.querySelector('#roomCopy');
 crewListEl=crewBox.querySelector('#crewList');
 roomCopyBtn.onclick=copyRoomCode;
}
function roomCode(){
 if(!NET.on)return '';
 const c=(NET&&NET.code)||ROOM_CODE||(CUR&&CUR.code)||'';
 return String(c||'').trim();
}
function copyRoomCode(){
 const code=roomCode();
 if(!code){toast('Код комнаты недоступен');return}
 const done=()=>{
  roomCopyBtn.textContent='✓';roomCopyBtn.classList.add('done');
  toast('📋 Код комнаты '+code+' скопирован');
  setTimeout(()=>{roomCopyBtn.textContent='⧉';roomCopyBtn.classList.remove('done')},1500)};
 if(navigator.clipboard&&navigator.clipboard.writeText)
  navigator.clipboard.writeText(code).then(done).catch(()=>fallbackCopy(code,done));
 else fallbackCopy(code,done);
}
function fallbackCopy(text,done){
 try{
  const ta=document.createElement('textarea');ta.value=text;
  ta.style.position='fixed';ta.style.top='-100px';ta.style.opacity='0';
  document.body.appendChild(ta);ta.focus();ta.select();
  document.execCommand('copy');ta.remove();done();
 }catch(e){toast('Скопируй вручную: '+text)}
}
function crewStatus(p){
 if(p.eaten)return{ic:'🦑',txt:'в кальмаре'};
 if(p.dead)return{ic:'💀',txt:p.dead.water?'тонет':'без сил'};
 if((p.immune||0)>0&&(p.immune||0)<20)return{ic:'🩲',txt:'собирается'};
 if(p.sw)return{ic:'🌊',txt:'плывёт'};
 if(islandAt(p.x,p.y))return{ic:'🏝',txt:'на острове'};
 return{ic:'🛶',txt:'на плоту'};
}
function syncRoom(){
 if(!roomBox||!crewBox)return;
 const on=!!NET.on&&mode==='play';
 roomBox.hidden=!on;crewBox.hidden=!on;
 if(!on){
  if(crewSig){crewSig='';crewRows=[];if(crewListEl)crewListEl.textContent=''}
  return}
 roomCodeEl.textContent=roomCode()||'—';
 const ps=allP().slice().sort((a,b)=>
  a===ME?-1:b===ME?1:String(a.name||'').localeCompare(String(b.name||'')));
 const sig=ps.map(p=>p.id).join('|');
 if(sig!==crewSig){
  crewSig=sig;crewListEl.textContent='';crewRows=[];
  for(const p of ps){
   const row=document.createElement('div');row.className='crewRow';
   row.innerHTML='<span class="cdot"></span><span class="cmeta">'+
    '<span class="cline"><b class="cname"></b><i class="ctag"></i></span>'+
    '<span class="csub"></span><span class="chp"><i></i></span></span>';
   crewListEl.appendChild(row);
   crewRows.push({p,row,dot:row.querySelector('.cdot'),name:row.querySelector('.cname'),
    tag:row.querySelector('.ctag'),sub:row.querySelector('.csub'),
    hp:row.querySelector('.chp'),hpi:row.querySelector('.chp i')});
  }
 }
 const hostId=(NET&&NET.hostId)||(NET.host?ME.id:null);
 for(const r of crewRows){
  const p=r.p,me=p===ME;
  r.row.classList.toggle('me',me);
  r.row.classList.toggle('gone',!!(p.eaten||p.dead));
  r.dot.style.background=p.col||'#d9772b';
  r.name.textContent=me?(ME.name||'Вы'):(p.name||'Друг');
  const isHost=hostId?p.id===hostId:(me&&!!NET.host);
  if(isHost){r.tag.textContent='хост';r.tag.className='ctag host';r.tag.hidden=false}
  else if(me){r.tag.textContent='вы';r.tag.className='ctag';r.tag.hidden=false}
  else{r.tag.hidden=true}
  const s=crewStatus(p);
  r.sub.textContent=s.ic+' '+s.txt;
  const hp=clamp(p.hp==null?100:p.hp,0,100),hurt=hp<99.5&&!p.dead&&!p.eaten;
  r.hp.hidden=!hurt;
  if(hurt)r.hpi.style.width=hp.toFixed(0)+'%';
 }
}
/* полоски жизни и тепла: обновляются каждый кадр во всех состояниях,
   включая смерть и поедание — HUD никогда не «пустеет» незаметно */
function syncVitals(){
 const me=(typeof ME!=='undefined')?ME:null;
 const hb=document.getElementById('hpb');
 if(hb){
  const hp=clamp(me?(me.hp||0):0,0,100);
  hb.style.width=(hp>0?Math.max(2.5,hp):0)+'%';
  hb.classList.toggle('low',hp>0&&hp<=25);
  const track=hb.parentNode;
  if(track&&track.classList)track.classList.toggle('empty',hp<=0);
 }
 const cb=document.getElementById('coldb');
 if(cb){
  const warm=100-clamp(me?(me.cold||0):0,0,100);
  cb.style.width=warm+'%';
  cb.style.background=warm>50?'linear-gradient(90deg,#4aa8e8,#8fd0ff)':
   (warm>25?'linear-gradient(90deg,#c98a2a,#e8b13a)':'linear-gradient(90deg,#b3382c,#ff8a7a)');
 }
}
buildHud();

/* ---------- применение персонажа / мира ---------- */
function applyChar(d){
 if(!d)return;
 ME.name=String(d.name||'Игрок').slice(0,16);
 if(d.look&&PLR.unpack){const L=PLR.unpack(d.look);if(L)PLR.setLook(ME,L,false)}
 else PLR.setLook(ME,PLR.defaults(),false);
 INV.setSlots((d.inv&&d.inv.slots)||INV.newArr());
 INV.setBelt((d.inv&&d.inv.belt)||[]);
 INV.setSel((d.inv&&d.inv.sel)|0);
 INV.setEquip(d.eq||{});INV.setSkin(d.skin||'#f3cfa6');
 if(upReady())UPG.setLevels(d.lv||UPG.newLevels());
 ME.eaten=false;ME.dead=null;ME.immune=0;ME.assemble=0;
 applyLook();applyHold();syncVitals()}
function applyWorld(d){
 d=d||{};
 S.tiles=new Set(Array.isArray(d.tiles)&&d.tiles.length?d.tiles:[...startTiles()]);
 S.got=d.got|0;S.anchored=!!d.an;
 travel=d.tr|0;travelBias=0;
 const rawIsl=Array.isArray(d.isl)?d.isl:[];
 islands=[];
 let maxId=0,maxWx=travel+1150;
 for(const v of rawIsl){
  const opts=(v[5]||v[6]||v[7])?{tier:v[5],r:v[6],bio:v[7]}:undefined;
  const i=makeIsland(v[0],v[1],v[2],v[3],v[4]|0,opts);
  i.x=i.wx-travel;
  if(pushUniqueIsland(i)){
   if((+i.id||0)>maxId)maxId=+i.id||0;
   if((+i.wx||0)>maxWx)maxWx=+i.wx||maxWx;
  }
 }
 islSeq=Math.max(d.sq|0,maxId+1,1);
 if(fin(d.iv)&&d.iv>0)islVer=Math.max(islVer,d.iv|0);
 nextIsl=Math.max(d.nx||0,maxWx+1150,travel+1150);
 if(wReady())WORLD.setDifficulty(d.threat||'normal');
 fx.length=0;parts.length=0;hold=null;if(tear)cancelTear(true);
 for(const k in TEARING)delete TEARING[k];
 ME.x=ME.y=ME.vx=ME.vy=0;ME.hp=100;ME.cold=0;ME.sw=false;ME.tear=null;ME.act=null;
 ME.eaten=false;ME.dead=null;ME.immune=0;
 if(ME.trail)ME.trail.length=0;
 cam.x=cam.y=0;shake=0;setAlert('');
 if(lReady())LOOT.reset();
 if(wReady())WORLD.restore();
 genIslands();
 const hasSavedWorld=!!(d.ts||(Array.isArray(d.tiles)&&d.tiles.length)||rawIsl.length);
 const needFlowSeed=hasSavedWorld?!d.flowSeeded:true;
 if(lReady()){
  if(needFlowSeed&&(!NET.on||NET.host))LOOT.seedFlow();
  if((!NET.on||NET.host)&&Array.isArray(d.dropped)&&d.dropped.length){
   const restoreDrop=()=>LOOT.importDropped(d.dropped,travel);
   if(LOOT.isCatalogReady())restoreDrop();
   else if(LOOT.loadCatalogs)LOOT.loadCatalogs().then(restoreDrop,()=>{});
  }
  if(!NET.on||NET.host)for(const s of islands)LOOT.seedIsland(s);
 }
 if(!solid(ME.x,ME.y)){const k=[...S.tiles][0];if(k){const[a,b]=k.split(',').map(Number);ME.x=a*TS;ME.y=b*TS}}
 dirty=true;ui();syncVitals()}
function resetLocalWorld(){
 S.tiles=startTiles();S.got=0;S.anchored=false;
 travel=0;travelBias=0;nextIsl=1150;islSeq=1;islands=[];
 for(const k in TEARING)delete TEARING[k];
 ME.x=ME.y=ME.vx=ME.vy=0;ME.hp=100;ME.cold=0;ME.sw=false;ME.tear=null;ME.act=null;
 ME.eaten=false;ME.dead=null;ME.immune=0;ME.hold={main:null,off:'hook'};
 if(ME.trail)ME.trail.length=0;
 cam.x=cam.y=0;shake=0;hold=null;if(tear)cancelTear(true);
 fx.length=0;parts.length=0;setAlert('');
 if(lReady())LOOT.reset();
 if(wReady())WORLD.restore();
 genIslands();
 if(lReady()&&(!NET.on||NET.host)){LOOT.seedFlow();for(const s of islands)LOOT.seedIsland(s)}
 dirty=true;syncVitals()}

/* ---------- автосейв ---------- */
function charSnap(){return{name:ME.name,look:PLR?PLR.pack(ME.look):null,skin:INV.getSkin(),eq:INV.getEquip(),
 inv:{slots:INV.getSlots(),belt:INV.getBelt(),sel:INV.getSel()},lv:{...myLv()},ts:Date.now()}}
function worldSnap(){return{name:curWorldName(),threat:wReady()?WORLD.difficulty():'normal',
 tiles:[...S.tiles],got:S.got,an:S.anchored?1:0,tr:Math.round(travel),nx:Math.round(nextIsl),sq:islSeq,iv:islVer,
 flowSeeded:true,
 dropped:(lReady()&&LOOT.exportDropped)?LOOT.exportDropped(80):[],
 isl:islands.map(i=>[i.id,Math.round(i.wx),Math.round(i.y),i.seed,i.taken|0,i.tier,Math.round(i.r),i.bio]),ts:Date.now()}}
let noPrompt=false;
function save(){
 if(noPrompt||!INV||mode!=='play')return;
 if(CUR.char){const base=getChar(CUR.char)||{};
  setChar(CUR.char,Object.assign(base,charSnap(),{id:CUR.char,name:ME.name,playMs:(base.playMs||0)+playAcc}));playAcc=0}
 if(CUR.mode!=='guest'&&CUR.world){const base=getWorld(CUR.world)||{};
  setWorld(CUR.world,Object.assign(base,worldSnap(),{id:CUR.world}))}}
setInterval(save,3000);
addEventListener('pagehide',save);
document.addEventListener('visibilitychange',()=>{if(document.hidden)save()});
addEventListener('beforeunload',e=>{save();if(!noPrompt&&mode==='play'){e.preventDefault();e.returnValue=''}});

/* ---------- мастерская / настройки ---------- */
const scrim=document.getElementById('scrim'),shopEl=document.getElementById('shop'),tgBtn=document.getElementById('tg');
const narrow=()=>matchMedia('(max-width:820px)').matches;
function syncScrim(){scrim.classList.toggle('on',narrow()&&shopEl.classList.contains('open'))}
function closeShop(){shopEl.classList.remove('open');if(!narrow())shopEl.classList.add('hide');tgBtn.classList.remove('on');syncScrim()}
function toggleShop(){
 if(narrow()){const o=shopEl.classList.contains('open');closeShop();
  if(!o){shopEl.classList.add('open');tgBtn.classList.add('on')}}
 else{shopEl.classList.toggle('hide');tgBtn.classList.toggle('on',!shopEl.classList.contains('hide'))}
 syncScrim();if(upReady())UPG.render()}
scrim.onclick=closeShop;tgBtn.onclick=toggleShop;
document.getElementById('shopClose').onclick=closeShop;
const modal=document.getElementById('modal'),setEl=document.getElementById('settings'),setBtn=document.getElementById('setBtn');
function openModal(tab){closeShop();closeCtx();if(INV)INV.close();
 modal.classList.add('open');setBtn.classList.add('on');
 if(tab)selectTab(tab);if(RNET)RNET.renderPlayers();syncLook();setTimeout(()=>setEl.focus(),40)}
function closeModal(){modal.classList.remove('open');setBtn.classList.remove('on');capture=null;renderBinds()}
setBtn.onclick=()=>modal.classList.contains('open')?closeModal():openModal();
document.getElementById('setClose').onclick=closeModal;
modal.addEventListener('pointerdown',e=>{if(e.target===modal)closeModal()});
function selectTab(n){
 document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('on',t.dataset.tab===n));
 document.querySelectorAll('.pane').forEach(p=>p.classList.toggle('on',p.id==='pane-'+n));
 if(n==='net'&&RNET)RNET.renderPlayers();if(n==='ctrl')renderBinds()}
document.querySelectorAll('.tab').forEach(t=>t.onclick=()=>selectTab(t.dataset.tab));
const threatSel=document.getElementById('threatSel');

/* ---------- тосты / статус ---------- */
let tt;
function toast(m){const t=document.getElementById('toast');t.textContent=m;t.style.opacity=1;
 clearTimeout(tt);tt=setTimeout(()=>t.style.opacity=0,2100)}
const alertEl=document.getElementById('alert');
function setAlert(m){if(m){alertEl.textContent=m;alertEl.classList.add('on')}else alertEl.classList.remove('on')}
function stat(){
 const b=document.getElementById('setBadge');
 if(b)b.textContent=NET.on?(NET.host?'хозяин комнаты':'гость комнаты')
  :(mode==='intro'?'заставка':'одиночная игра');
 syncRoom();syncVitals()}
setInterval(()=>{
 stat();
 if(modal.classList.contains('open')&&RNET)RNET.renderPlayers();
 if(INV&&INV.isReady()&&RNET){
  INV.setNear(Object.values(NET.rp)
   .filter(p=>Math.hypot(p.x-ME.x,p.y-ME.y)<150&&!p.eaten&&!p.dead)
   .map(p=>({id:p.id,name:p.name||'Друг'})))}},400);

/* ---------- частички / урон / всплески ---------- */
function burstAt(x,y,col,n,sp,life){
 for(let i=0;i<n;i++){const a=Math.random()*TAU,v=sp*(.35+Math.random());
  parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,g:0,life:life*(.6+Math.random()*.7),max:life,col,sz:1.2+Math.random()*2.2})}}
function spawnParts(x,y,col,n,imp){
 const c=/^#[0-9a-f]{6}$/i.test(col)?col:'#e0922f';
 for(let i=0;i<n;i++){
  const a=Math.random()*TAU,sp=imp?(70+Math.random()*90):(28+Math.random()*120),
   r=imp?(24+Math.random()*26):Math.random()*6,life=imp?.5:(.85+Math.random()*.6);
  parts.push({x:x+Math.cos(a)*r,y:y+Math.sin(a)*r-8,
   vx:imp?-Math.cos(a)*sp:Math.cos(a)*sp,vy:imp?-Math.sin(a)*sp:Math.sin(a)*sp-46,
   g:imp?0:120,life,max:life,col:c,sz:1.3+Math.random()*2.8})}}
function partsTick(dt){
 for(let i=parts.length-1;i>=0;i--){const p=parts[i];
  p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=(p.g||0)*dt;p.vx*=.99;p.life-=dt;
  if(p.life<=0)parts.splice(i,1)}}
function drawParts(){
 for(const p of parts){const a=Math.max(0,p.life/p.max);
  g.globalAlpha=a;g.fillStyle=p.col;g.beginPath();g.arc(sx(p.x),sy(p.y),p.sz*(.4+a*.8),0,7);g.fill()}
 g.globalAlpha=1}
function hurtPlayer(a,kx,ky){
 if(ME.eaten||ME.dead)return;
 ME.hp-=a;ME.vx+=kx;ME.vy+=ky;shake=Math.max(shake,9);
 spawnParts(ME.x,ME.y,'#c0392b',10,false);fx.push({x:ME.x,y:ME.y-16,t:0,txt:'−'+a});syncVitals()}
function knockPlayer(id,kx,ky){if(id!==ME.id||ME.dead)return;ME.vx+=kx;ME.vy+=ky;shake=Math.max(shake,7)}
function splash(x,y){sfxMe('splash',null,1,x,y);fx.push({x,y,t:0,ring:1,under:true})}
function splashLocal(x,y){sfxAt('splash',null,1,x,y,'env',false);fx.push({x,y,t:0,ring:1,under:true})}
function islandById(id){return islands.find(i=>i.id===id)||null}
function restoreIslandNode(id,idx){const isl=islandById(id);
 if(isl&&isl.loot&&isl.loot[idx]){isl.loot[idx].taken=false;dirty=true}}

/* ---------- контекстное меню ---------- */
const ctxEl=document.getElementById('ctxMenu');
let ctxOpen=false;
function closeCtx(){ctxOpen=false;ctxEl.classList.remove('open');ctxEl.innerHTML=''}
/* ---------- характеристики одежды (из wear.js) ----------
   wearInfoEl годится и для всплывающей подсказки в инвентаре */
function wearInfoEl(k,src){
 const w=LOOT.WEAR[k],st=w&&LOOT.wearStats?LOOT.wearStats(w.slot,w.s):null;
 if(!st)return null;
 const box=document.createElement('div');
 box.style.cssText='padding:0 7px 6px;font-size:11px;line-height:1.55;color:#dff2fb;max-width:240px';
 const line=(label,text,color)=>{const d=document.createElement('div');
  d.style.cssText='display:flex;justify-content:space-between;gap:12px';
  const a=document.createElement('span'),b=document.createElement('span');
  a.textContent=label;a.style.color='#9fd8e8';b.textContent=text;b.style.textAlign='right';
  if(color)b.style.color=color;d.append(a,b);box.appendChild(d)};
 const good='#7ee0a0',bad='#ff9a8a';
 const sign=v=>(v>0?'+':'−')+Math.abs(v);
 const pct=v=>Math.round((v||0)*100);
 /* шкала тепла — относительно самой тёплой вещи этого слота */
 const max=Math.max(1,...Object.values(LOOT.WEAR).filter(o=>o.slot===w.slot).map(o=>(o.stats&&o.stats.cold)||0));
 const cold=st.cold||0,n=cold>0?Math.max(1,Math.round(cold/max*5)):0;
 line('Тепло','●'.repeat(n)+'○'.repeat(5-n)+' '+cold);
 const speed=(label,v)=>{const p=pct(v);if(p)line(label,sign(p)+'%',p>0?good:bad)};
 speed('Скорость в воде',st.waterSpeed);speed('Скорость по суше',st.landSpeed);
 if(st.seal)line('Защита в воде',pct(st.seal)+'%',good);
 const soak=st.soak||0,dryK=st.dry!=null?st.dry:1;
 if(!soak)line('Намокание','не промокает',good);
 else{line('Намокание',soak>=.85?'быстрое':soak>=.6?'среднее':'медленное');
  line('Сушка',dryK>=1.3?'быстрая':dryK>=.8?'средняя':'долгая')}
 /* влажность известна только у надетой вещи или если инвентарь хранит w.wet */
 const worn=src&&src.type==='eq'&&ME.look[w.slot];
 if(worn){const wet=worn.wet||0;
  line('Состояние',wet>LOOT.WET_MIN?'мокрая, '+Math.round(wet*100)+'%':'сухая',wet>LOOT.WET_MIN?bad:good)}
 /* сравнение с тем, что сейчас на этом слоте */
 else if(ME.look[w.slot]){
  const on=LOOT.wearStats(w.slot,ME.look[w.slot].s)||{},diff=[];
  const add=(v,unit,name)=>{if(v)diff.push({t:sign(v)+unit+' '+name,c:v>0?good:bad})};
  add(cold-(on.cold||0),'','тепла');
  add(pct(st.waterSpeed)-pct(on.waterSpeed),'%','в воде');
  add(pct(st.landSpeed)-pct(on.landSpeed),'%','на суше');
  diff.forEach((d,i)=>line(i?'':'К надетому',d.t,d.c))}
 return box}

function openCtx(x,y,src,item){
 if(!item)return;closeCtx();ctxOpen=true;
 const wear=LOOT.isWear(item.k),info=wear?LOOT.tearInfo(item.k):null;
 ctxEl.innerHTML='';
 const ttl=document.createElement('div');ttl.className='ttl';
 const cv2=document.createElement('canvas');cv2.width=cv2.height=26;
 const c2=cv2.getContext('2d');c2.translate(13,13);if(ICON)ICON(c2,item.k,9,item.w);
 ttl.appendChild(cv2);
 const nm=document.createElement('span');nm.textContent=NAME[item.k]||item.k;ttl.appendChild(nm);
 ctxEl.appendChild(ttl);
 if(info){const s=document.createElement('div');s.className='sub';
  s.textContent='✂️ '+info.dur.toFixed(1)+' с · '+info.note;ctxEl.appendChild(s)}
 if(wear){const el=wearInfoEl(item.k,src);if(el)ctxEl.appendChild(el)}
 const add=(label,cls,fn)=>{const b=document.createElement('button');b.type='button';b.className=cls||'';
  b.textContent=label;b.onclick=()=>{closeCtx();fn()};ctxEl.appendChild(b)};
 if(src.type==='world'){
  add('🪝 Зацепить крюком','',()=>{
   if(LOOT.hookItem(item))PLR.act(ME,'throw',Math.atan2(item.y-ME.y,item.x-ME.x));
   else toast('Слишком далеко — подплыви ближе')});
  if(wear)add('✂️ Разорвать','tear',()=>{const t=LOOT.takeWithId(item);if(t)startTear(t,{type:'world',id:t.id},false)});
 }else{
  if(src.type==='eq')add('👕 Снять в рюкзак','',()=>INV.unequipFirst(src.slot));
  else if(wear)add('👕 Надеть','wear',()=>INV.equipFromSrc(src));
  if(src.type==='grid')add('✋ В пояс','',()=>INV.toBelt(src.i));
  if(src.type==='belt')add('✋ В рюкзак','',()=>INV.beltToBag(src.i));
  add('🗑 Выбросить','danger',()=>{const it=INV.takeFrom(src);if(it&&lReady())LOOT.dropItemNet(it,src)});
  if(wear)add('✂️ Разорвать','tear',()=>{const it=INV.takeFrom(src);if(it)startTear(it,src,false)})}
 ctxEl.classList.add('open');
 const r=ctxEl.getBoundingClientRect();
 ctxEl.style.left=Math.max(8,Math.min(x,W-r.width-8))+'px';
 ctxEl.style.top=Math.max(8,Math.min(y,H-r.height-8))+'px';
 sfx('pick','cloth')}
addEventListener('pointerdown',e=>{if(ctxOpen&&!(e.target.closest&&e.target.closest('#ctxMenu')))closeCtx()},true);
addEventListener('blur',()=>{closeCtx();keys={};joy=null;mouseDown=false;hold=null;if(tear)cancelTear(true)});

/* шкалы намокания в инвентаре: перерисовываем, когда влажность надетого изменилась */
let wetSig='';
setInterval(()=>{
 const sig=Object.entries((typeof ME!=='undefined'&&ME.wet)||{}).map(([s,v])=>s+Math.ceil(v*10)).join();
 if(sig!==wetSig){wetSig=sig;if(INV&&INV.isReady())INV.render()}},500);