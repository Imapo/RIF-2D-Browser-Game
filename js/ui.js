/* ============================================================
   RIF · ИНТЕРФЕЙС: масштаб/канвас, применение персонажа и мира,
   автосейв, панели/окна/вкладки, тосты и статус, частички,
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
 applyLook();applyHold()}
function applyWorld(d){
 d=d||{};
 S.tiles=new Set(Array.isArray(d.tiles)&&d.tiles.length?d.tiles:[...startTiles()]);
 S.got=d.got|0;S.anchored=!!d.an;
 travel=d.tr|0;travelBias=0;nextIsl=d.nx||travel+1150;islSeq=d.sq||1;
 islands=Array.isArray(d.isl)?d.isl.map(v=>{const i=makeIsland(v[0],v[1],v[2],v[3],v[4]|0);i.x=i.wx-travel;return i}):[];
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
 if(lReady()){LOOT.seedFlow();if(!NET.on||NET.host)for(const s of islands)LOOT.seedIsland(s)}
 if(!solid(ME.x,ME.y)){const k=[...S.tiles][0];if(k){const[a,b]=k.split(',').map(Number);ME.x=a*TS;ME.y=b*TS}}
 dirty=true;ui()}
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
 dirty=true}

/* ---------- автосейв ---------- */
function charSnap(){return{name:ME.name,look:PLR?PLR.pack(ME.look):null,skin:INV.getSkin(),eq:INV.getEquip(),
 inv:{slots:INV.getSlots(),belt:INV.getBelt(),sel:INV.getSel()},lv:{...myLv()},ts:Date.now()}}
function worldSnap(){return{name:curWorldName(),threat:wReady()?WORLD.difficulty():'normal',
 tiles:[...S.tiles],got:S.got,an:S.anchored?1:0,tr:Math.round(travel),nx:Math.round(nextIsl),sq:islSeq,
 isl:islands.map(i=>[i.id,Math.round(i.wx),Math.round(i.y),i.seed,i.taken|0]),ts:Date.now()}}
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
threatSel.onchange=()=>{if(wReady())WORLD.setDifficulty(threatSel.value);dirty=true};

/* ---------- тосты / статус ---------- */
let tt;
function toast(m){const t=document.getElementById('toast');t.textContent=m;t.style.opacity=1;
 clearTimeout(tt);tt=setTimeout(()=>t.style.opacity=0,2100)}
const alertEl=document.getElementById('alert');
function setAlert(m){if(m){alertEl.textContent=m;alertEl.classList.add('on')}else alertEl.classList.remove('on')}
function stat(){
 document.getElementById('stat').textContent='👤 '+ME.name+' · 🗺 '+curWorldName()+
  ' · Собрано: '+S.got+' · Плит: '+S.tiles.size+(NET.on?' · '+(NET.host?'хозяин':'гость'):'');
 document.getElementById('driftVal').textContent=Math.round(travel)+' м';
 const dn=PLR?PLR.diverCount(ME):0;
 document.getElementById('suitN').textContent=dn+'/5'+(dn>=5?' · холод off':'');
 document.getElementById('setBadge').textContent=NET.on?(NET.host?'хозяин комнаты':'гость комнаты')
  :(mode==='intro'?'заставка':'одиночная игра')}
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
 spawnParts(ME.x,ME.y,'#c0392b',10,false);fx.push({x:ME.x,y:ME.y-16,t:0,txt:'−'+a})}
function knockPlayer(id,kx,ky){if(id!==ME.id||ME.dead)return;ME.vx+=kx;ME.vy+=ky;shake=Math.max(shake,7)}
function splash(x,y){sfxMe('splash',null,1,x,y);fx.push({x,y,t:0,ring:1})}
function splashLocal(x,y){sfxAt('splash',null,1,x,y,'env',false);fx.push({x,y,t:0,ring:1})}
function islandById(id){return islands.find(i=>i.id===id)||null}
function restoreIslandNode(id,idx){const isl=islandById(id);
 if(isl&&isl.loot&&isl.loot[idx]){isl.loot[idx].taken=false;dirty=true}}

/* ---------- контекстное меню ---------- */
const ctxEl=document.getElementById('ctxMenu');
let ctxOpen=false;
function closeCtx(){ctxOpen=false;ctxEl.classList.remove('open');ctxEl.innerHTML=''}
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