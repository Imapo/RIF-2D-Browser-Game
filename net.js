/* ============================================================
   RIF — СЕТЬ: комнаты на релее, presence, реле состояний и действий.
   window.RaftNet
   ─ NET  : живой объект {on, host, ws, rp, t, s, pt, send} — его читают
            index/world/loot как фасад (NET.on, NET.host, NET.send).
   ─ INVS : личные сумки игроков (хост авторитетен; гость видит свою).
   ─ rp   : удалённые игроки (presence), интерполируются в tick().
   ─ Сообщения: join/joined/peer-joined/peer-left/__p/st/sy/ev/act.
   ─ Хост шлёт st (~6 раз/с: путь+лут+кальмар) и sy (по dirty или ~2с: мир).
   deps (init): inv, upg, me, meId, airMax, time, toast, ui,
     packPresence, plrNetIn, plrStep, peerJoined, peerLeft,
     onConnected, onRosterMsg, onRoster, onLeft, onEv, buyOk,
     packSt, unpackSt, packSy, unpackSy, pullDirty,
     actHook, actBuy, actBuild, actDrop, actIslandLoot, actNoise, actStrike,
     playerMeta, setNick
   ============================================================ */
(function(){
'use strict';
const RELAY_URL='wss://raft-2d-browser-game-server.onrender.com';
const NET={on:false,host:true,ws:null,rp:{},t:0,s:0,pt:0};
const INVS={};
const leaving=[];
let D=null,ready=false;
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function send(tp,d){if(NET.ws&&NET.ws.readyState===1){try{NET.ws.send(JSON.stringify({t:tp,d}))}catch(e){}}}
NET.send=send;

function bagFor(id){
 if(!D||!D.inv)return null;
 const me=D.meId();
 if(!id||id===me)return INVS[me];
 if(!INVS[id])INVS[id]=D.inv.newArr();
 return INVS[id];
}
function allP(){return [D.me(),...Object.values(NET.rp)]}
function byId(id){return id===D.meId()?D.me():NET.rp[id]}
function setStatus(t){const el=document.getElementById('mps');if(el)el.textContent=t}

/* ---------- комнаты ---------- */
function join(code,asHost){
 code=(code||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 if(!code){setStatus('Введите код комнаты');return}
 if(NET.ws){try{NET.ws.close()}catch(e){}}
 NET.host=asHost;NET.rp={};NET.t=0;NET.s=0;NET.pt=0;
 for(const k in INVS)if(k!==D.meId())delete INVS[k];
 setStatus('Подключение к серверу…');
 const ws=new WebSocket(RELAY_URL);NET.ws=ws;
 ws.onopen=()=>ws.send(JSON.stringify({t:'join',code,host:asHost}));
 ws.onmessage=ev=>{let m;try{m=JSON.parse(ev.data)}catch(e){return}route(m,code)};
 ws.onclose=()=>{
  if(NET.ws===ws){
   NET.on=false;NET.ws=null;
   for(const id in NET.rp){D.peerLeft(NET.rp[id]);leaving.push({name:NET.rp[id].name||'Игрок',col:NET.rp[id].col,ts:Date.now()});delete NET.rp[id]}
   NET.rp={};
   setStatus('Соединение потеряно. Нажмите «Войти» ещё раз.');
   D.toast('Связь с сервером потеряна');
   D.onRoster();
  }};
 ws.onerror=()=>{setStatus('Не удалось подключиться. Сервер на Render просыпается 30–50 секунд.')};
}
function leave(){
 const ws=NET.ws;NET.ws=null;if(ws)try{ws.close()}catch(e){}
 NET.on=false;NET.rp={};
 for(const k in INVS)if(k!==D.meId())delete INVS[k];
 D.onLeft();
}

/* ---------- входящие сообщения ---------- */
function route(m,code){
 if(!m||typeof m!=='object')return;
 const t=m.t,d=m.d;
 if(t==='joined'){NET.on=true;D.onConnected(code,m.players||1);return}
 if(t==='peer-joined'){D.onRosterMsg(m.players,true);return}
 if(t==='peer-left'){D.onRosterMsg(m.players,false);return}
 if(t==='__p'){
  if(!d||typeof d.x!=='number')return;
  const id=d.id||'friend';if(id===D.meId())return;
  let q=NET.rp[id],fresh=!q;
  if(!q)q=NET.rp[id]={id,x:d.x,y:d.y};
  q.tx=d.x;q.ty=d.y;q.sw=!!d.sw;q.air=+d.air||0;q.am=+d.am||15;q.f=d.f<0?-1:1;
  q.col=/^#[0-9a-f]{6}$/i.test(d.c)?d.c:'#3b82c4';
  q.name=(typeof d.n==='string'?d.n:'').slice(0,16)||'Игрок';
  q.ts=D.time();
  D.plrNetIn(q,d);
  if(fresh)D.peerJoined(q);
  if(NET.host){if(!INVS[id])INVS[id]=D.inv.newArr();D.upg.ensure(id)}
  return}
 if(t==='st'){if(NET.host)return;D.unpackSt(d);return}
 if(t==='sy'){if(NET.host)return;D.unpackSy(d);return}
 if(t==='ev'){if(NET.host||!d)return;D.onEv(d);return}
 if(t==='act'){
  if(!NET.host||!d)return;
  D.upg.ensure(d.from);
  switch(d.a){
   case 'hook':D.actHook(d.id,d.from);break;
   case 'buy':if(D.actBuy(d.k,d.from))D.buyOk();break;
   case 'build':D.actBuild(d.tx|0,d.ty|0,d.from);break;
   case 'drop':D.actDrop(d.k,d.n||1,+d.x||0,+d.y||0);break;
   case 'iloot':D.actIslandLoot(d.id|0,d.idx|0,d.from);break;
   case 'noise':D.actNoise(+d.x||0,+d.y||0,+d.n||0);break;
   case 'strike':D.actStrike(d.from,+d.x||0,+d.y||0);break;
  }
  return}
}

/* ---------- кадр: presence, интерполяция, реле состояний ---------- */
function tick(dt){
 if(!NET.on)return;
 const now=D.time();
 NET.pt+=dt;
 if(NET.pt>.1){
  NET.pt=0;
  const me=D.me();
  send('__p',Object.assign({
   id:me.id,n:me.name,
   x:Math.round(me.x*10)/10,y:Math.round(me.y*10)/10,
   sw:me.sw?1:0,hp:Math.round(me.hp),
   air:Math.round(me.air*10)/10,am:D.airMax(),f:me.f,c:me.col
  },D.packPresence()));
 }
 for(const id in NET.rp){
  const q=NET.rp[id];
  if(q.ts!=null&&now-q.ts>6){
   D.peerLeft(q);
   leaving.push({name:q.name||'Игрок',col:q.col,ts:Date.now()});
   delete NET.rp[id];
   if(NET.host){delete INVS[id];D.upg.drop(id)}
   D.ui();D.onRoster();
   continue;
  }
  if(q.tx==null)continue;
  const k=Math.min(1,dt*14),ox=q.x,oy=q.y;
  q.x+=(q.tx-q.x)*k;q.y+=(q.ty-q.y)*k;
  D.plrStep(q,dt,ox,oy);
 }
 const dn=Date.now();
 for(let i=leaving.length-1;i>=0;i--)if(dn-leaving[i].ts>4200)leaving.splice(i,1);
 if(NET.host){
  NET.t+=dt;if(NET.t>.16){NET.t=0;send('st',D.packSt())}
  NET.s+=dt;if(D.pullDirty()||NET.s>2){NET.s=0;send('sy',D.packSy())}
 }
}

/* ---------- UI списка игроков ---------- */
function renderPlayers(){
 const box=document.getElementById('players');if(!box)return;
 let h=allP().map(p=>{
  const m=D.playerMeta(p);
  return '<div class="prow"><span class="dot" style="color:'+m.col+';background:'+m.col+'"></span>'+
   '<span class="grow nm">'+esc(m.name)+'</span><span class="tag">'+esc(m.tag)+'</span></div>';
 }).join('');
 h+=leaving.map(l=>'<div class="prow gone"><span class="dot" style="color:'+l.col+';background:'+l.col+'"></span>'+
  '<span class="grow nm">'+esc(l.name)+'</span><span class="tag">вышел</span></div>').join('');
 box.innerHTML=h;
}
function wireUI(){
 const nick=document.getElementById('nick'),codeEl=document.getElementById('code');
 if(nick){
  nick.value=D.me().name;
  nick.oninput=()=>D.setNick((nick.value.trim()||'Игрок').slice(0,16));
 }
 const mph=document.getElementById('mph'),mpj=document.getElementById('mpj'),lb=document.getElementById('leaveBtn');
 if(mph)mph.onclick=()=>{if(codeEl&&!codeEl.value)codeEl.value=String(Math.random()*9000+1000|0);join(codeEl?codeEl.value:'',true)};
 if(mpj)mpj.onclick=()=>{if(!codeEl||!codeEl.value){setStatus('Введите код, который дал друг');return}join(codeEl.value,false)};
 if(lb)lb.onclick=()=>{if(!NET.on&&!NET.ws){setStatus('Вы не в комнате');return}leave()};
}

function init(d){
 if(ready)return true;
 D=d;ready=true;
 if(D.inv)INVS[D.meId()]=D.inv.slotsArray();
 wireUI();
 return true;
}
window.RaftNet={NET,INVS,leaving,init,join,leave,tick,send,bagFor,allP,byId,renderPlayers,setStatus,
 isOn:()=>NET.on,isHost:()=>NET.host};
})();