/* ============================================================
   RIF · ХАБ: бэкап, выбор персонажа и мира, редакторы,
   запуск сессий (соло/хост/гость), настройки вида и полный экран.
   ============================================================ */
'use strict';

/* ---------- формат и лицо ---------- */
const fmtDate=ts=>{try{return new Date(ts).toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit',year:'2-digit'})}catch(e){return '—'}};
function fmtPlay(ms){const m=Math.floor((ms||0)/60000);
 if(m<1)return 'меньше минуты';
 const h=Math.floor(m/60);return h>0?(h+' ч '+(m%60)+' мин'):(m+' мин')}
function faceCanvas(d,size){
 const c=document.createElement('canvas'),dpr=Math.min(devicePixelRatio||1,2);
 c.width=size*dpr;c.height=size*dpr;
 const x=c.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);
 const L=(d&&d.look&&PLR.unpack)?PLR.unpack(d.look):null,look=L||PLR.defaults();
 if(d&&d.skin)look.skin=d.skin;
 if(d&&d.eq)for(const s of EQ_KEYS){const e=d.eq[s];
  if(e&&LOOT.WEAR[e.k])look[s]={s:LOOT.WEAR[e.k].s,c:e.c,c2:e.c2}}
 const p=PLR.create({f:1,sw:false,hold:{main:null,off:null},ph:0,sp:0});
 p.look=PLR.sanitize(look);
 x.save();x.translate(size/2,size*1.02);x.scale(size/17,size/17);
 PLR.draw(x,p,{x:0,y:0,t:0,names:false,icon:ICON});x.restore();
 return c}

/* ---------- биомы мира ---------- */
const BIOME_LABELS={
 sand:'Песок',rock:'Скалы',coral:'Кораллы',trash:'Свалка',
 spider:'Паутина',volcano:'Вулкан',snow:'Лёд',swamp:'Болото',ruins:'Руины'
};
function syncStartBiomeSelect(selected){
 const sel=document.getElementById('wStartBiome');
 if(!sel)return;
 const mods=(window.RaftBiomes&&typeof window.RaftBiomes.all==='function')?window.RaftBiomes.all():[];
 const prev=selected!=null?selected:(sel.value||'auto');
 sel.textContent='';
 const oAuto=document.createElement('option');
 oAuto.value='auto';oAuto.textContent='Авто (все биомы)';
 sel.appendChild(oAuto);
 const list=mods.length?mods:Object.keys(BIOME_LABELS).map(id=>({id}));
 list.forEach(m=>{
  const op=document.createElement('option');
  op.value=m.id;
  op.textContent=BIOME_LABELS[m.id]||m.id;
  sel.appendChild(op);
 });
 sel.value=[...sel.options].some(o=>o.value===prev)?prev:'auto';
}
function applyWorldStartBiome(w){
 if(!window.RaftIslands||typeof window.RaftIslands.setStartBiomes!=='function')return;
 const d=w||{};
 const biomes=Array.isArray(d.startBiomes)&&d.startBiomes.length?d.startBiomes:null;
 window.RaftIslands.setStartBiomes(biomes,d.worldSeed||d.created||0,3);
}

/* ---------- экран выбора ---------- */
const pickEl=document.getElementById('pickModal');
let pick={mode:'solo',role:null,charId:null,worldId:null,net:{state:'idle',code:'',isHost:false,players:0}};
let crOpen=false,wOpen=false,cr=null,editCharId=null,editWorldId=null;
const CR_SLOTS=[['hat','Голова'],['top','Верх'],['bottom','Низ'],['shoes','Обувь'],['gloves','Руки']];
const codeVal=()=>(document.getElementById('pickCode').value||'').trim();
const genCode=()=>String(Math.floor(1000+Math.random()*9000));
function wearOptions(slot){const out=[];
 for(const k in LOOT.WEAR){const w=LOOT.WEAR[k];if(w.slot!==slot||w.diver)continue;out.push({k,n:w.n})}
 return out}
function invalidateNet(){if(pick.net.state!=='idle'&&RNET)RNET.abortProbe();
 pick.net={state:'idle',code:'',isHost:false,players:0}}

function crReset(){
 cr={name:'',skin:(PLR.SKINS||['#f3cfa6'])[1],hairS:'short',hairC:(PLR.HAIR_COLORS||['#4b3320'])[1],
  eq:{hat:null,top:null,bottom:null,shoes:null,gloves:null}};
 const box=document.getElementById('crSlots');box.textContent='';
 CR_SLOTS.forEach(([slot,label])=>{
  const row=document.createElement('div');row.className='crRow';
  const lb=document.createElement('label');lb.textContent=label;row.appendChild(lb);
  const sel=document.createElement('select');
  const o0=document.createElement('option');o0.value='';o0.textContent='— нет —';sel.appendChild(o0);
  wearOptions(slot).forEach(o=>{const op=document.createElement('option');op.value=o.k;op.textContent=o.n;sel.appendChild(op)});
  sel.onchange=()=>crPick(slot,sel.value);
  row.appendChild(sel);box.appendChild(row);crPick(slot,null,true)});
 const hs2=document.getElementById('crHairS');hs2.textContent='';
 const HP=PLR.PARTS?PLR.PARTS.hair:{};
 Object.keys(HP).forEach(id=>{const op=document.createElement('option');op.value=id;op.textContent=HP[id].n||id;hs2.appendChild(op)});
 hs2.value='short';hs2.onchange=()=>{cr.hairS=hs2.value;crPreview()};
 const dots=document.getElementById('crSkin');dots.textContent='';
 (PLR.SKINS||[]).forEach(c=>{const b=document.createElement('button');b.type='button';b.style.background=c;b.title=c;
  b.onclick=()=>{cr.skin=c;syncCrSkin();crPreview()};dots.appendChild(b)});
 const hd=document.getElementById('crHairC');hd.textContent='';
 (PLR.HAIR_COLORS||[]).forEach(c=>{const b=document.createElement('button');b.type='button';b.style.background=c;b.title=c;
  b.onclick=()=>{cr.hairC=c;syncCrHair();crPreview()};hd.appendChild(b)});
 document.getElementById('crName').value='';
 syncCrSkin();syncCrHair();crPreviewStart()}
function crPick(slot,key,silent){
 if(!key)cr.eq[slot]=null;
 else{const w=LOOT.rollWear(key);cr.eq[slot]={k:key,c:w.c,c2:w.c2}}
 if(!silent)crPreview()}
function syncCrSkin(){
 document.querySelectorAll('#crSkin button').forEach(b=>
  b.classList.toggle('on',(b.title||'').toLowerCase()===cr.skin.toLowerCase()));
 const n=parseInt(cr.skin.slice(1),16);
 document.getElementById('crR').value=(n>>16)&255;
 document.getElementById('crG').value=(n>>8)&255;
 document.getElementById('crB').value=n&255}
function syncCrHair(){
 document.querySelectorAll('#crHairC button').forEach(b=>
  b.classList.toggle('on',(b.title||'').toLowerCase()===cr.hairC.toLowerCase()))}
function crLook(){
 const L=PLR.defaults();L.skin=cr.skin;L.hair={s:cr.hairS,c:cr.hairC};
 for(const s of EQ_KEYS){const e=cr.eq[s];
  if(e)L[s]={s:LOOT.WEAR[e.k].s,c:e.c,c2:e.c2};else L[s]={s:'none',c:L[s].c}}
 return L}

let crLiveRAF=0;
function crLiveTick(){if(!crOpen||!pickEl.classList.contains('open')){crLiveRAF=0;return}
 crPreview();crLiveRAF=requestAnimationFrame(crLiveTick)}
function crPreviewStart(){if(!crLiveRAF)crLiveRAF=requestAnimationFrame(crLiveTick)}
function crPreviewStop(){if(crLiveRAF){cancelAnimationFrame(crLiveRAF);crLiveRAF=0}}
function crPreview(){
 const c=document.getElementById('crPrev');
 if(!c||!PLR||!INV||!INV.isReady()||!cr)return;
 const dpr=Math.min(devicePixelRatio||1,2),cw=160,ch=200;
 if(c.width!==Math.round(cw*dpr)){c.width=Math.round(cw*dpr);c.height=Math.round(ch*dpr)}
 const pg=c.getContext('2d');pg.setTransform(dpr,0,0,dpr,0,0);pg.clearRect(0,0,cw,ch);
 const sv={look:PLR.pack(ME.look),eq:INV.getEquip(),skin:INV.getSkin(),
  hold:{main:ME.hold?ME.hold.main:null,off:ME.hold?ME.hold.off:'hook'},
  sw:ME.sw,f:ME.f,ph:ME.ph,sp:ME.sp,act:ME.act,tear:ME.tear,hookOut:ME.hookOut};
 PLR.setLook(ME,crLook(),false);
 const eq={};for(const s in cr.eq){const e=cr.eq[s];if(e)eq[s]={k:e.k,c:e.c,c2:e.c2}}
 INV.setEquip(eq);INV.setSkin(cr.skin);applyLook();
 ME.hold={main:null,off:'hook'};ME.sw=false;ME.f=1;ME.act=null;ME.tear=null;ME.hookOut=false;ME.dead=null;
 ME.ph=(performance.now()/1000)*1.6;ME.sp=0;
 pg.save();pg.translate(cw/2,ch*.60);pg.scale(4.2,4.2);
 PLR.draw(pg,ME,{x:0,y:0,t:performance.now()/1000,names:false,icon:ICON});pg.restore();
 const L=PLR.unpack(sv.look);if(L)PLR.setLook(ME,L,false);
 INV.setEquip(sv.eq);INV.setSkin(sv.skin);applyLook();
 ME.hold=sv.hold;ME.sw=sv.sw;ME.f=sv.f;ME.ph=sv.ph;ME.sp=sv.sp;
 ME.act=sv.act;ME.tear=sv.tear;ME.hookOut=sv.hookOut}
['crR','crG','crB'].forEach(id=>{
 document.getElementById(id).oninput=()=>{
  const r=+document.getElementById('crR').value,g2=+document.getElementById('crG').value,
        b=+document.getElementById('crB').value;
  const h=v=>clamp(v,0,255).toString(16).padStart(2,'0');
  cr.skin='#'+h(r)+h(g2)+h(b);
  document.querySelectorAll('#crSkin button').forEach(x=>x.classList.remove('on'));
  crPreview()}});
document.getElementById('crName').oninput=e=>{cr.name=e.target.value};

function openCharEdit(id){
 editCharId=id;crOpen=true;wOpen=false;
 const d=getChar(id)||{};crReset();
 cr.name=d.name||'';document.getElementById('crName').value=cr.name;
 cr.skin=d.skin||cr.skin;
 const L=(d.look&&PLR.unpack)?PLR.unpack(d.look):null;
 if(L){cr.hairS=L.hair.s;cr.hairC=L.hair.c}
 document.getElementById('crHairS').value=cr.hairS;
 for(const s in cr.eq)cr.eq[s]=(d.eq&&d.eq[s])?{k:d.eq[s].k,c:d.eq[s].c,c2:d.eq[s].c2}:null;
 document.querySelectorAll('#crSlots select').forEach((sel,i)=>{
  const slot=CR_SLOTS[i][0];sel.value=cr.eq[slot]?cr.eq[slot].k:''});
 syncCrSkin();syncCrHair();renderPick();crPreviewStart();
 document.getElementById('crCreate').textContent='Сохранить персонажа'}
function openWorldEdit(id){
 editWorldId=id;wOpen=true;crOpen=false;crPreviewStop();
 const d=getWorld(id)||{};
 document.getElementById('wName').value=d.name||'';
 document.getElementById('wThreat').value=d.threat||'normal';
 syncStartBiomeSelect((Array.isArray(d.startBiomes)&&d.startBiomes[0])||'auto');
 document.getElementById('wCreate').textContent='Сохранить мир';
 renderPick()}
document.getElementById('crCancel').onclick=()=>{
 crOpen=false;editCharId=null;crPreviewStop();
 document.getElementById('crCreate').textContent='Создать персонажа';renderPick()};
document.getElementById('crCreate').onclick=()=>{
 const name=(cr.name||'').trim();
 if(!name){toast('Введите ник персонажа');return}
 if(chars.list.some(c=>c.name.toLowerCase()===name.toLowerCase()&&c.id!==editCharId)){
  toast('Такой персонаж уже есть');return}
 const look=crLook(),eq={};
 for(const s in cr.eq){const e=cr.eq[s];if(e)eq[s]={k:e.k,c:e.c,c2:e.c2}}
 if(editCharId){
  const base=getChar(editCharId)||{};
  setChar(editCharId,Object.assign(base,{name,look:PLR.pack(look),skin:cr.skin,eq,ts:Date.now()}));
  const rec=chars.list.find(c=>c.id===editCharId);if(rec)rec.name=name;
  saveReg(CHARS,chars);toast('👤 Персонаж обновлён: '+name);
 }else{
  const id='c'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  const d={id,name,created:Date.now(),ts:Date.now(),playMs:0,look:PLR.pack(look),skin:cr.skin,eq,
   inv:{slots:INV.newArr(),belt:[],sel:0},lv:{hook:0}};
  chars.list.push({id,name,created:d.created});saveReg(CHARS,chars);setChar(id,d);
  pick.charId=id;toast('👤 Персонаж создан: '+name)}
 editCharId=null;crOpen=false;crPreviewStop();
 document.getElementById('crCreate').textContent='Создать персонажа';
 invalidateNet();renderPick()};
document.getElementById('charNew').onclick=()=>{
 editCharId=null;crOpen=true;wOpen=false;crReset();
 document.getElementById('crCreate').textContent='Создать персонажа';renderPick();crPreviewStart()};
document.getElementById('worldNew').onclick=()=>{
 editWorldId=null;wOpen=true;crOpen=false;crPreviewStop();
 document.getElementById('wName').value='';document.getElementById('wThreat').value='normal';
 syncStartBiomeSelect('auto');
 document.getElementById('wCreate').textContent='Создать мир';renderPick()};
document.getElementById('wCancel').onclick=()=>{
 wOpen=false;editWorldId=null;
 document.getElementById('wCreate').textContent='Создать мир';renderPick()};
document.getElementById('wCreate').onclick=()=>{
 const name=(document.getElementById('wName').value||'').trim()||('Мир '+(worlds.list.length+1));
 const threat=document.getElementById('wThreat').value;
 const sbEl=document.getElementById('wStartBiome');
 const sb=sbEl?sbEl.value:'auto';
 const startBiomes=(sb&&sb!=='auto')?[sb]:null;
 if(editWorldId){
  const base=getWorld(editWorldId)||{};
  setWorld(editWorldId,Object.assign(base,{name,threat,startBiomes,ts:Date.now()}));
  const rec=worlds.list.find(w=>w.id===editWorldId);if(rec)rec.name=name;
  saveReg(WORLDS,worlds);
  toast('🗺 Мир обновлён: '+name);
 }else{
  const id='w'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  const worldSeed=(Date.now()^((Math.random()*1e6)|0))|0;
  const d={id,name,created:Date.now(),ts:Date.now(),threat,startBiomes,worldSeed,
   tiles:[...startTiles()],got:0,tr:0,nx:1150,sq:1,an:0,isl:[]};
  worlds.list.push({id,name,created:d.created});saveReg(WORLDS,worlds);setWorld(id,d);
  pick.worldId=id;toast('🗺 Мир создан: '+name)}
 editWorldId=null;wOpen=false;
 document.getElementById('wCreate').textContent='Создать мир';
 invalidateNet();renderPick()};
document.getElementById('roleHost').onclick=()=>{pick.role='host';invalidateNet();renderPick()};
document.getElementById('roleGuest').onclick=()=>{pick.role='guest';invalidateNet();renderPick()};
document.getElementById('pickClose').onclick=closePick;
function closePick(){invalidateNet();crPreviewStop();pickEl.classList.remove('open')}
function openPick(mode){
 invalidateNet();
 pick.mode=mode;pick.role=mode==='net'?null:'solo';
 pick.charId=pick.charId&&chars.list.some(c=>c.id===pick.charId)?pick.charId:(chars.list[0]?chars.list[0].id:null);
 pick.worldId=pick.worldId&&worlds.list.some(w=>w.id===pick.worldId)?pick.worldId:(worlds.list[0]?worlds.list[0].id:null);
 crOpen=false;wOpen=false;editCharId=null;editWorldId=null;crPreviewStop();
 syncStartBiomeSelect('auto');
 document.getElementById('pickTitle').textContent=mode==='net'
  ?'👥 Сетевая игра: выбор персонажа':'💾 Локальная игра: персонаж и мир';
 renderPick();pickEl.classList.add('open')}

function renderPick(){
 const net=pick.mode==='net';
 document.getElementById('roleBtns').style.display=net?'flex':'none';
 document.getElementById('roleHost').classList.toggle('on',pick.role==='host');
 document.getElementById('roleGuest').classList.toggle('on',pick.role==='guest');
 const guest=net&&pick.role==='guest';
 document.getElementById('worldCol').style.display=guest?'none':'flex';
 document.getElementById('worldNote').style.display=guest?'block':'none';
 document.getElementById('pickCode').style.display=net?'block':'none';

 const cl=document.getElementById('charList');cl.textContent='';
 if(!chars.list.length){const e=document.createElement('div');e.className='pickEmpty';
  e.textContent='Персонажей нет — создайте первого: ник станет именем профиля.';cl.appendChild(e)}
 chars.list.forEach(c=>{
  const d=getChar(c.id);
  const row=document.createElement('div');row.className='pickRow'+(pick.charId===c.id?' on':'');
  const ava=document.createElement('span');ava.className='ava';ava.appendChild(faceCanvas(d,40));row.appendChild(ava);
  const meta=document.createElement('span');meta.className='meta';
  meta.innerHTML='<span class="nm">'+esc(c.name)+'</span><span class="sub">создан '+
   fmtDate(c.created||(d&&d.ts))+' · наиграно '+fmtPlay((d&&d.playMs)||0)+
   ' · крюк ур.'+((d&&d.lv&&d.lv.hook)|0)+' · вещей '+
   (((d&&d.inv&&d.inv.slots)||[]).filter(Boolean).length)+'</span>';
  row.appendChild(meta);
  const acts=document.createElement('span');acts.className='acts';
  const ed=document.createElement('button');ed.type='button';ed.className='edit';ed.textContent='✎';ed.title='Редактировать';
  ed.onclick=e=>{e.stopPropagation();openCharEdit(c.id)};acts.appendChild(ed);
  const del=document.createElement('button');del.type='button';del.className='del';del.textContent='🗑';del.title='Удалить';
  del.onclick=e=>{e.stopPropagation();
   if(del.dataset.armed){
    chars.list=chars.list.filter(x=>x.id!==c.id);saveReg(CHARS,chars);
    try{localStorage.removeItem(charKey(c.id))}catch(err){}
    if(pick.charId===c.id)pick.charId=null;
    invalidateNet();renderPick();toast('Персонаж удалён');
   }else{del.dataset.armed='1';del.textContent='?';
    setTimeout(()=>{if(del.isConnected){delete del.dataset.armed;del.textContent='🗑'}},2500)}};
  acts.appendChild(del);row.appendChild(acts);
  row.onclick=()=>{pick.charId=c.id;invalidateNet();renderPick()};
  cl.appendChild(row)});
 document.getElementById('charEdit').classList.toggle('hidden',!crOpen);

 const wl=document.getElementById('worldList');wl.textContent='';
 if(!guest){
  if(!worlds.list.length){const e=document.createElement('div');e.className='pickEmpty';
   e.textContent='Миров нет — создайте первый: плот, острова и дрейф живут здесь.';wl.appendChild(e)}
  worlds.list.forEach(w=>{
   const d=getWorld(w.id);
   const sb=(d&&Array.isArray(d.startBiomes)&&d.startBiomes[0])?(' · старт: '+(BIOME_LABELS[d.startBiomes[0]]||d.startBiomes[0])):'';
   const row=document.createElement('div');row.className='pickRow'+(pick.worldId===w.id?' on':'');
   row.innerHTML='<span class="ava">🗺</span>';
   const meta=document.createElement('span');meta.className='meta';
   meta.innerHTML='<span class="nm">'+esc(w.name)+'</span><span class="sub">создан '+
    fmtDate(w.created||(d&&d.ts))+' · пройдено '+((d&&d.tr)|0)+' м · плит '+
    (((d&&d.tiles)||[]).length)+esc(sb)+'</span>';
   row.appendChild(meta);
   const acts=document.createElement('span');acts.className='acts';
   const ed=document.createElement('button');ed.type='button';ed.className='edit';ed.textContent='✎';
   ed.title='Название';
   ed.onclick=e=>{e.stopPropagation();openWorldEdit(w.id)};acts.appendChild(ed);
   const del=document.createElement('button');del.type='button';del.className='del';del.textContent='🗑';del.title='Удалить мир';
   del.onclick=e=>{e.stopPropagation();
    if(del.dataset.armed){
     worlds.list=worlds.list.filter(x=>x.id!==w.id);saveReg(WORLDS,worlds);
     try{localStorage.removeItem(worldKey(w.id))}catch(err){}
     if(pick.worldId===w.id)pick.worldId=null;
     invalidateNet();renderPick();toast('Мир удалён');
    }else{del.dataset.armed='1';del.textContent='?';
     setTimeout(()=>{if(del.isConnected){delete del.dataset.armed;del.textContent='🗑'}},2500)}};
   acts.appendChild(del);row.appendChild(acts);
   row.onclick=()=>{pick.worldId=w.id;invalidateNet();renderPick()};
   wl.appendChild(row)})}
 document.getElementById('worldEdit').classList.toggle('hidden',!wOpen||guest);

 const play=document.getElementById('pickPlay');
 let ok=false,labelTxt='ИГРАТЬ',cls='playBig';
 if(net){
  const st=pick.net.state;
  if(st==='connecting'){ok=false;labelTxt='Подключение…';cls+=' busy'}
  else if(st==='ok'){ok=true;labelTxt='Войти в мир';cls+=' ok'}
  else if(st==='err'){ok=true;labelTxt='Попробовать снова';cls+=' err'}
  else if(!pick.role){ok=false;labelTxt='Выберите роль'}
  else if(pick.role==='guest'){ok=!!pick.charId&&!!codeVal();labelTxt='Войти по коду'}
  else{ok=!!pick.charId&&!!pick.worldId;labelTxt='Создать комнату'}
 }else{ok=!!pick.charId&&!!pick.worldId;labelTxt='ИГРАТЬ'}
 play.disabled=!ok;play.textContent=labelTxt;play.className=cls}
document.getElementById('pickCode').oninput=()=>{invalidateNet();renderPick()};
document.getElementById('pickPlay').onclick=()=>{
 if(pick.mode==='net'){
  const st=pick.net.state;
  if(st==='connecting')return;
  if(st==='ok'){enterNet();return}
  const isHost=pick.role==='host';
  if(!pick.role){toast('Выберите роль: хост или гость');return}
  if(!pick.charId){toast('Выберите персонажа');return}
  let code=codeVal();
  if(isHost){if(!pick.worldId){toast('Выберите или создайте мир');return}if(!code)code=genCode()}
  else if(!code){toast('Введите код комнаты');return}
  pick.net={state:'connecting',code,isHost,players:0};
  renderPick();
  if(RNET)RNET.join(code,isHost,true);
  return}
 if(!pick.charId||!pick.worldId)return;
 startSolo(pick.charId,pick.worldId)};

/* ---------- сессии ---------- */
const introEl=document.getElementById('intro');
let introOK=false;
function enterPlay(after){
 mode='play';document.body.classList.remove('in-intro');introEl.classList.add('hide');closePick();
 keys={};joy=null;parts.length=0;hold=null;if(tear)cancelTear(true);
 ME.assemble=.9;spawnParts(ME.x,ME.y,ME.col||'#ffd28a',36,true);
 if(MUS)MUS.start();if(introOK&&INTRO)INTRO.reset();
 stat();
 setTimeout(()=>{if(after)after();else toast('👤 '+ME.name+' · 🗺 '+curWorldName())},420)}
function startSolo(charId,worldId){
 if(RNET&&RNET.hardLeave)RNET.hardLeave();
 CUR={char:charId,world:worldId,mode:'solo'};playAcc=0;
 try{localStorage.setItem(LASTK,JSON.stringify({char:charId,world:worldId,mode:'solo'}))}catch(e){}
 applyChar(getChar(charId)||{});
 const w=getWorld(worldId)||{};
 applyWorld(w);
 applyWorldStartBiome(w);
 enterPlay()}
function enterNet(){
 const isHost=pick.net.isHost,code=pick.net.code;
 playAcc=0;
 if(isHost){
  CUR={char:pick.charId,world:pick.worldId,mode:'host'};
  try{localStorage.setItem(LASTK,JSON.stringify({char:pick.charId,world:pick.worldId,mode:'host'}))}catch(e){}
  applyChar(getChar(pick.charId)||{});
  const w=getWorld(pick.worldId)||{};
  applyWorld(w);
  applyWorldStartBiome(w);
 }else{
  CUR={char:pick.charId,world:null,mode:'guest'};
  try{localStorage.setItem(LASTK,JSON.stringify({char:pick.charId,world:null,mode:'guest'}))}catch(e){}
  applyChar(getChar(pick.charId)||{});
  applyWorldStartBiome(null);
  resetLocalWorld()}
 const sc=document.getElementById('code');if(sc&&code)sc.value=code;
 pick.net={state:'idle',code:'',isHost:false,players:0};
 enterPlay(()=>{if(RNET)RNET.enter(code)})}
function toMenu(){
 save();
 if(RNET&&NET.on&&RNET.hardLeave)RNET.hardLeave();
 if(tear)cancelTear(true);hold=null;closeCtx();closeShop();closeModal();if(INV)INV.close();
 for(const k in TEARING)delete TEARING[k];
 mode='intro';document.body.classList.add('in-intro');introEl.classList.remove('hide');
 keys={};joy=null;
 if(INTRO&&introOK)INTRO.reset();
 refreshIntroHint();stat()}
function refreshIntroHint(){
 let last=null;try{last=JSON.parse(localStorage.getItem(LASTK)||'null')}catch(e){}
 const cn=last&&last.char?(chars.list.find(c=>c.id===last.char)||{}).name:null;
 const wn=last&&last.world?(worlds.list.find(w=>w.id===last.world)||{}).name:null;
 document.getElementById('introState').textContent=chars.list.length
  ?('Персонажей: '+chars.list.length+' · Миров: '+worlds.list.length+(cn?(' · последний: '+cn+(wn?' в '+wn:'')):''))
  :'Создайте первого персонажа, чтобы начать'}
document.getElementById('soloBtn').onclick=()=>{initAudio();if(MUS)MUS.start();openPick('solo')};
document.getElementById('netBtn').onclick=()=>{initAudio();if(MUS)MUS.start();openPick('net')};
document.getElementById('setBtn2').onclick=()=>openModal('game');
document.getElementById('menuBtn').onclick=()=>toMenu();

/* ---------- вид / полный экран ---------- */
const qualEl=document.getElementById('qual'),namesSw=document.getElementById('namesSw');
function syncLook(){
 volEl.value=Math.round(volume*100);volVal.textContent=Math.round(volume*100)+'%';
 stepVolEl.value=Math.round(stepGain*100);stepVolVal.textContent=Math.round(stepGain*100)+'%';
 qualEl.value=quality;namesSw.checked=showNames;
 syncMute();recalcZoom();renderBinds();
 
 /* синхронизация выбора источника подзыва */
 const cs=document.getElementById('callSrc');
 if(cs){
  try{
   const cm=localStorage.getItem('raft_callmode');
   cs.value=(cm==='synth')?'synth':'file';
  }catch(e){}
 }
 
 if(MUS){
  const s=MUS.state();
  /* musicSw.checked уже установлен в syncMute() */
  musVolEl.value=Math.round(s.vol*100);
  musVolVal.textContent=Math.round(s.vol*100)+'%';
  musNowEl.textContent=s.title||'—';
 }

 /* синхронизация высоты голоса (в полутонах) */
  const vp = document.getElementById('voicePitch');
  const vpVal = document.getElementById('voicePitchVal');
  if(vp){
   try{
    const n = parseInt(localStorage.getItem('raft_voicepitch'), 10);
    const semitones = isNaN(n) ? 0 : Math.max(-8, Math.min(8, n));
    vp.value = String(semitones);
    if(vpVal) vpVal.textContent = (semitones > 0 ? '+' : '') + semitones;
   }catch(e){}
  }
}
qualEl.onchange=()=>{quality=qualEl.value;try{localStorage.setItem('raft_qual',quality)}catch(e){}};
namesSw.onchange=()=>{showNames=namesSw.checked};
document.getElementById('resetLook').onclick=()=>{
 quality='high';showNames=true;setZoomUser(1);setMute(false);setStepGain(1);setVolume(.8);syncLook()};

/* Полный экран БЕЗ захвата клавиатуры: клавиши не перехватываются,
   рация в Discord продолжает работать. */
const fsBtn=document.getElementById('fs'),fsState=document.getElementById('fsState');
async function toggleFullscreen(){
 try{
  if(document.fullscreenElement){
   await document.exitFullscreen();
   fsBtn.textContent='⛶ Полный экран';
   fsState.textContent='выкл';
  }else{
   await document.documentElement.requestFullscreen();
   fsBtn.textContent='⛶ Выйти из полного экрана';
   fsState.textContent='вкл';
  }
 }catch(e){toast('Браузер не разрешил полный экран')}}
fsBtn.onclick=toggleFullscreen;
document.addEventListener('fullscreenchange',()=>{
 if(!document.fullscreenElement){
  fsBtn.textContent='⛶ Полный экран';
  fsState.textContent='выкл';
 }});