/* ============================================================
   RIF — СЕТЬ: комнаты, presence, реле состояний/действий/звука.
   window.RaftNet
   • INVS/BELTS/WORNS — записи инвентаря (у хоста для себя живые)
   • presence несёт удар (ac) и смерть (dd) → анимации у всех
   • snd — позиционный звук: {n,k,q,x,y,id} (слышно с того места)
   ============================================================ */
(function(){
'use strict';
const RELAY_URL='wss://raft-2d-browser-game-server.onrender.com';
const NET={on:false,host:true,ws:null,rp:{},t:0,l:0,s:0,pt:0,lastSt:null,
 probe:false,entered:false,joinedInfo:null,lastCode:''};
const INVS={},BELTS={},WORNS={},leaving=[];
let D=null,ready=false;
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function send(tp,d){if(NET.ws&&NET.ws.readyState===1){try{NET.ws.send(JSON.stringify({t:tp,d}))}catch(e){}}}
NET.send=send;
function bagFor(id){if(!D||!D.inv)return null;const me=D.meId();
 if(!id||id===me)return INVS[me];if(!INVS[id])INVS[id]=D.inv.newArr();return INVS[id]}
function beltFor(id){const me=D.meId();if(!id||id===me)return BELTS[me];
 if(!BELTS[id])BELTS[id]=new Array(5).fill(null);return BELTS[id]}
function wornFor(id){const me=D.meId();if(!id||id===me)return WORNS[me];
 if(!WORNS[id])WORNS[id]={hat:null,top:null,bottom:null,shoes:null,gloves:null};return WORNS[id]}
function allP() {
  const me = (D && typeof D.me === 'function') ? D.me() : null;
  const peers = Object.values(NET.rp);
  return me ? [me, ...peers] : peers;
}
function byId(id) {
  const meId = (D && typeof D.meId === 'function') ? D.meId() : null;
  const me = (D && typeof D.me === 'function') ? D.me() : null;
  return (meId != null && id === meId) ? me : NET.rp[id];
}
function setStatus(t){const el=document.getElementById('mps');if(el)el.textContent=t}
function killSocket(){const ws=NET.ws;NET.ws=null;
 if(ws){try{ws.onopen=null;ws.onmessage=null;ws.onerror=null;ws.onclose=null;ws.close()}catch(e){}}}
function clearPeers() {
  const meId = (D && typeof D.meId === 'function') ? D.meId() : null;
  for (const id in NET.rp) delete NET.rp[id];
  for (const k in INVS) if (k !== meId) delete INVS[k];
  for (const k in BELTS) if (k !== meId) delete BELTS[k];
  for (const k in WORNS) if (k !== meId) delete WORNS[k];
  leaving.length = 0;
}
function abortProbe(){if(NET.probe&&!NET.entered){killSocket();NET.probe=false}}
function hardLeave(){
 killSocket();
 NET.on=false;NET.probe=false;NET.entered=false;NET.joinedInfo=null;NET.lastCode='';
 NET.t=0;NET.l=0;NET.s=0;NET.pt=0;NET.lastSt=null;
 clearPeers();setStatus('Вы не в комнате');if(D&&D.onRoster)D.onRoster()}
function join(code,asHost,probe){
 code=(code||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 if(!code){setStatus('Введите код комнаты');if(probe&&D.netProbe)D.netProbe('err','Введите код комнаты');return}
 abortProbe();killSocket();
 NET.host=asHost;NET.rp={};NET.t=0;NET.l=0;NET.s=0;NET.pt=0;NET.lastSt=null;
 NET.probe=!!probe;NET.entered=false;NET.joinedInfo=null;NET.lastCode=code;
 clearPeers();setStatus('Подключение к серверу…');
 const ws=new WebSocket(RELAY_URL);NET.ws=ws;
 ws.onopen=()=>ws.send(JSON.stringify({t:'join',code,host:asHost}));
 ws.onmessage=ev=>{let m;try{m=JSON.parse(ev.data)}catch(e){return}route(m,code)};
 ws.onclose=()=>{
  if(NET.ws!==ws)return;NET.ws=null;
  if(NET.probe&&!NET.entered){NET.probe=false;setStatus('Не удалось подключиться.');
   if(D.netProbe)D.netProbe('err','Сервер недоступен или соединение оборвалось');return}
  if(NET.on){NET.on=false;
   for(const id in NET.rp){D.peerLeft(NET.rp[id]);leaving.push({name:NET.rp[id].name||'Игрок',col:NET.rp[id].col,ts:Date.now()});delete NET.rp[id]}
   NET.rp={};setStatus('Соединение потеряно. Нажмите «Войти» ещё раз.');D.toast('Связь с сервером потеряна');D.onRoster()}};
 ws.onerror=()=>{
  if(NET.probe&&!NET.entered)setStatus('Ошибка соединения…');
  else setStatus('Не удалось подключиться. Сервер на Render просыпается 30–50 секунд.')}}
function enter(code){
 if(!NET.ws||NET.ws.readyState!==1){if(D.netProbe)D.netProbe('err','Нет соединения с сервером');return false}
 NET.probe=false;NET.entered=true;NET.on=true;
 const info=NET.joinedInfo||{code:code||NET.lastCode,players:1};
 D.onConnected(info.code,info.players);return true}
function leave(){killSocket();NET.probe=false;NET.entered=false;NET.joinedInfo=null;NET.on=false;clearPeers();D.onLeft()}
function unpackLt(d){if(D.unpackLt)return D.unpackLt(d);if(window.RaftLoot)window.RaftLoot.unpackState(d)}
function applyWe(d){if(D.actWe)return D.actWe(d);if(window.RaftWorld&&window.RaftWorld.applyEvent)window.RaftWorld.applyEvent(d)}
function ensurePeer(id){
 if(!INVS[id])INVS[id]=D.inv.newArr();
 if(!BELTS[id])BELTS[id]=new Array(5).fill(null);
 if(!WORNS[id])WORNS[id]={hat:null,top:null,bottom:null,shoes:null,gloves:null};
 D.upg.ensure(id)}
function route(m,code){
 if(!m||typeof m!=='object')return;const t=m.t,d=m.d;
 if(t==='joined'){
  const cc=(m.code||NET.lastCode||code);
  if(NET.probe&&!NET.entered){NET.joinedInfo={code:cc,players:m.players||1};
   setStatus('Соединение установлено · комната '+cc);if(D.netProbe)D.netProbe('ok',NET.joinedInfo);return}
  NET.on=true;D.onConnected(cc,m.players||1);return}
 if(t==='peer-joined'){D.onRosterMsg(m.players,true);return}
 if(t==='peer-left'){D.onRosterMsg(m.players,false);return}
 if(t==='pause'){
  if(!NET.on||NET.host)return;
  const p=(d&&typeof d.paused==='boolean')?d.paused:!!m.paused;
  if(D.onHostPause)D.onHostPause(p);
  return}
 if(t==='snd'){if(!NET.on||!d||d.id===D.meId())return;if(D.onSound)D.onSound(d);return}
 if(t==='__p'){
  if(!NET.on)return;
  if(!d||typeof d.x!=='number')return;const id=d.id||'friend';if(id===D.meId())return;
  let q=NET.rp[id],fresh=!q;if(!q)q=NET.rp[id]={id,x:d.x,y:d.y};
  q.tx=d.x;q.ty=d.y;q.sw=!!d.sw;q.cold=+d.cold||0;q.f=d.f<0?-1:1;q.hp=+d.hp||0;
  q.col=/^#[0-9a-f]{6}$/i.test(d.c)?d.c:'#3b82c4';
  q.name=(typeof d.n==='string'?d.n:'').slice(0,16)||'Игрок';q.ts=D.time();
  D.plrNetIn(q,d);if(fresh)D.peerJoined(q);
  if(NET.host)ensurePeer(id);
  return}
 if(t==='inv'){if(!NET.host||!NET.on||!d)return;D.actInv(d);return}
 if(t==='st'){
  if(NET.host||!NET.on)return;
  if(D.unpackSt)D.unpackSt(d);
  else if(typeof window.unpackSt==='function')window.unpackSt(d);
  if(d&&d.mobs&&window.EnemySystem&&typeof window.EnemySystem.applyState==='function'){
   window.EnemySystem.applyState(d.mobs)}
  return}
 if(t==='lt'){if(NET.host||!NET.on)return;unpackLt(d);return}
 if(t==='we'){
  if(NET.host||!NET.on)return;
  if(d&&d._mob&&window.EnemySystem&&typeof window.EnemySystem.applyEvent==='function'){
   window.EnemySystem.applyEvent(d);return}
  applyWe(d);return}
 if(t==='sy'){if(NET.host||!NET.on)return;D.unpackSy(d);return}
 if(t==='ev'){if(NET.host||!NET.on||!d)return;D.onEv(d);return}
 if(t==='act'){
  if(!NET.host||!NET.on||!d)return;ensurePeer(d.from);
  switch(d.a){
   case 'hook':D.actHook(d.id,d.from);break;
   case 'collect':D.actCollect(d.id,d.from);break;
   case 'imove':D.actImove(d.from,d.src,d.dst);break;
   case 'idrop':D.actIdrop(d.from,d.src,d);break;
   case 'igive':D.actIgive(d.from,d.src,d.to,d);break;
   case 'gain':D.actGain(d.from,d.list);break;
   case 'buy':D.actBuy(d);break;
   case 'craft':D.actCraft(d);break;
   case 'tile':D.actTile(d.tx|0,d.ty|0,d.mode,d.from);break;
   case 'give':D.actGive(d.from,d.to,d.k,d.n,d.w,d.belt);break;
   case 'drop':D.actDrop(d.k,d.n,+d.x||0,+d.y||0);break;
   case 'iloot':D.actIslandLoot(d.id|0,d.idx|0,d.from);break;
   case 'itear':D.actIslandTear(d.id|0,d.idx|0,!!d.back);break;
   case 'noise':D.actNoise(+d.x||0,+d.y||0,+d.n||0);break;
   case 'strike':D.actStrike(d.from,+d.x||0,+d.y||0);break;
   case 'tear':D.actTear(d.from,d.p|0,d);break;
   case 'hitMob':if(window.EnemySystem)window.EnemySystem.applyNetMessage(d);break;}
  return}}
function tick(dt){
 if(!NET.on)return;const now=D.time();NET.pt+=dt;
 if(NET.pt>.1){NET.pt=0;const me=D.me();
  send('__p',Object.assign({id:me.id,n:me.name,x:Math.round(me.x*10)/10,y:Math.round(me.y*10)/10,
   sw:me.sw?1:0,hp:Math.round(me.hp),cold:Math.round(me.cold||0),f:me.f,c:me.col},D.packPresence()))}
 for(const id in NET.rp){const q=NET.rp[id];
  if(q.ts!=null&&now-q.ts>6){D.peerLeft(q);leaving.push({name:q.name||'Игрок',col:q.col,ts:Date.now()});
   delete NET.rp[id];if(NET.host){delete INVS[id];delete BELTS[id];delete WORNS[id];D.upg.drop(id)}D.ui();D.onRoster();continue}
  if(q.tx==null)continue;const k=Math.min(1,dt*14),ox=q.x,oy=q.y;
  q.x+=(q.tx-q.x)*k;q.y+=(q.ty-q.y)*k;D.plrStep(q,dt,ox,oy)}
 const dn=Date.now();for(let i=leaving.length-1;i>=0;i--)if(dn-leaving[i].ts>4200)leaving.splice(i,1);
 if(NET.host){
  NET.t+=dt;
  if(NET.t>.1){NET.t=0;const s=D.packSt();
   const ms=window.EnemySystem&&typeof window.EnemySystem.netState==='function'?window.EnemySystem.netState():null;
   const pkt=Object.assign({},s,{mobs:ms});
   NET.lastSt=pkt;
   send('st',pkt)}
  NET.l+=dt;
  if(NET.l>.1){NET.l=0;const li=D.packLoot?D.packLoot():(NET.lastSt?NET.lastSt.i:null);
   if(li)send('lt',{t:Math.round(D.time()*1000),i:li})}
  NET.s+=dt;if(D.pullDirty()||NET.s>2){NET.s=0;send('sy',D.packSy())}}}
function renderPlayers(){
 const box=document.getElementById('players');if(!box)return;
 let h=allP().map(p=>{const m=D.playerMeta(p);
  return '<div class="prow"><span class="dot" style="color:'+m.col+';background:'+m.col+'"></span>'+
   '<span class="grow nm">'+esc(m.name)+'</span><span class="tag">'+esc(m.tag)+'</span></div>'}).join('');
 h+=leaving.map(l=>'<div class="prow gone"><span class="dot" style="color:'+l.col+';background:'+l.col+'"></span>'+
  '<span class="grow nm">'+esc(l.name)+'</span><span class="tag">вышел</span></div>').join('');
 box.innerHTML=h}
function wireUI(){
 const codeEl=document.getElementById('code');
 const mph=document.getElementById('mph'),mpj=document.getElementById('mpj'),lb=document.getElementById('leaveBtn');
 if(mph)mph.onclick=()=>{if(codeEl&&!codeEl.value)codeEl.value=String(Math.random()*9000+1000|0);join(codeEl?codeEl.value:'',true,false)};
 if(mpj)mpj.onclick=()=>{if(!codeEl||!codeEl.value){setStatus('Введите код, который дал друг');return}join(codeEl.value,false,false)};
 if(lb)lb.onclick=()=>{if(!NET.on&&!NET.ws){setStatus('Вы не в комнате');return}leave()}}
function init(d){if(ready)return true;D=d;ready=true;
 if(D.inv){INVS[D.meId()]=D.inv.slotsArray();BELTS[D.meId()]=D.inv.beltArray();WORNS[D.meId()]=D.inv.eqObj()}
 wireUI();return true}
window.RaftNet={NET,INVS,BELTS,WORNS,leaving,init,join,enter,leave,hardLeave,abortProbe,tick,send,
 bagFor,beltFor,wornFor,allP,byId,renderPlayers,setStatus,isOn:()=>NET.on,isHost:()=>NET.host};
})();