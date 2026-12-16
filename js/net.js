/* ============================================================
   RIF — СЕТЬ: комнаты, presence, реле состояний/действий/звука.
   window.RaftNet
   • INVS/BELTS/WORNS — записи инвентаря (у хоста для себя живые)
   • presence несёт удар (ac) и смерть (dd) → анимации у всех
   • snd — позиционный звук: {n,k,q,x,y,id}
   • act 'row' — гребок гостя: авторитет хода остаётся у хоста

   МОДУЛЬ БЕЗОПАСЕН ДО init(): враги и оверлеи стартуют свои
   RAF-циклы раньше boot.js — обращения к мосту D идут через
   аксессоры, колбэки вызываются только если они есть.
   ============================================================ */
(function(){
'use strict';

const RELAY_URL='wss://raft-2d-browser-game-server.onrender.com';
const NET={on:false,host:true,ws:null,rp:{},t:0,l:0,s:0,pt:0,lastSt:null,
  probe:false,entered:false,joinedInfo:null,lastCode:'',code:''};
const INVS={},BELTS={},WORNS={},leaving=[];
let D=null,ready=false;

/* ---------- безопасный доступ к мосту игры ---------- */
function call(fn){
  if(!D||typeof D[fn]!=='function')return undefined;
  const a=Array.prototype.slice.call(arguments,1);
  try{return D[fn].apply(D,a)}catch(e){return undefined}
}
function mePlayer(){
  if(!ready||!D||typeof D.me!=='function')return null;
  const p=D.me();
  return p&&typeof p==='object'?p:null;
}
function myId(){
  if(ready&&D&&typeof D.meId==='function'){const id=D.meId();if(id!=null)return id}
  const p=mePlayer();
  return p&&p.id!=null?p.id:'me';
}
function now(){
  const t=call('time');
  return typeof t==='number'&&isFinite(t)?t:performance.now()/1000;
}

const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function send(tp,d){
  if(NET.ws&&NET.ws.readyState===1){try{NET.ws.send(JSON.stringify({t:tp,d}))}catch(e){}}
}
NET.send=send;

function bagFor(id){
  if(!ready||!D||!D.inv)return null;
  const me=myId();
  if(!id||id===me)return INVS[me];
  if(!INVS[id])INVS[id]=D.inv.newArr();
  return INVS[id];
}
function beltFor(id){
  if(!ready||!D)return null;
  const me=myId();
  if(!id||id===me)return BELTS[me];
  if(!BELTS[id])BELTS[id]=new Array(5).fill(null);
  return BELTS[id];
}
function wornFor(id){
  if(!ready||!D)return null;
  const me=myId();
  if(!id||id===me)return WORNS[me];
  if(!WORNS[id])WORNS[id]={hat:null,top:null,bottom:null,shoes:null,gloves:null};
  return WORNS[id];
}
function allP(){
  const out=[];
  const me=mePlayer();
  if(me)out.push(me);
  for(const id in NET.rp){const q=NET.rp[id];if(q)out.push(q)}
  return out;
}
function byId(id){
  if(!ready||id==null)return null;
  return id===myId()?mePlayer():(NET.rp[id]||null);
}
function setStatus(t){const el=document.getElementById('mps');if(el)el.textContent=t}

function killSocket(){
  const ws=NET.ws;NET.ws=null;
  if(ws){try{ws.onopen=null;ws.onmessage=null;ws.onerror=null;ws.onclose=null;ws.close()}catch(e){}}
}
function clearPeers(){
  const me=myId();
  for(const id in NET.rp)delete NET.rp[id];
  for(const k in INVS)if(k!==me)delete INVS[k];
  for(const k in BELTS)if(k!==me)delete BELTS[k];
  for(const k in WORNS)if(k!==me)delete WORNS[k];
  leaving.length=0;
}
function abortProbe(){if(NET.probe&&!NET.entered){killSocket();NET.probe=false}}

function hardLeave(){
  killSocket();
  NET.on=false;NET.probe=false;NET.entered=false;NET.joinedInfo=null;NET.lastCode='';NET.code='';
  NET.t=0;NET.l=0;NET.s=0;NET.pt=0;NET.lastSt=null;
  clearPeers();setStatus('Вы не в комнате');call('onRoster');
}

function join(code,asHost,probe){
  code=(code||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  if(!code){
    setStatus('Введите код комнаты');
    if(probe)call('netProbe','err','Введите код комнаты');
    return;
  }
  abortProbe();killSocket();
  NET.host=!!asHost;NET.rp={};NET.t=0;NET.l=0;NET.s=0;NET.pt=0;NET.lastSt=null;
  NET.probe=!!probe;NET.entered=false;NET.joinedInfo=null;NET.lastCode=code;NET.code=code;
  clearPeers();setStatus('Подключение к серверу…');

  const ws=new WebSocket(RELAY_URL);NET.ws=ws;
  ws.onopen=()=>ws.send(JSON.stringify({t:'join',code,host:!!asHost}));
  ws.onmessage=ev=>{let m;try{m=JSON.parse(ev.data)}catch(e){return}route(m,code)};
  ws.onclose=()=>{
    if(NET.ws!==ws)return;
    NET.ws=null;
    if(NET.probe&&!NET.entered){
      NET.probe=false;setStatus('Не удалось подключиться.');
      call('netProbe','err','Сервер недоступен или соединение оборвалось');
      return;
    }
    if(NET.on){
      NET.on=false;
      for(const id in NET.rp){
        const q=NET.rp[id];
        call('peerLeft',q);
        leaving.push({name:q.name||'Игрок',col:q.col,ts:Date.now()});
        delete NET.rp[id];
      }
      NET.rp={};
      setStatus('Соединение потеряно. Нажмите «Войти» ещё раз.');
      call('toast','Связь с сервером потеряна');
      call('onRoster');
    }
  };
  ws.onerror=()=>{
    if(NET.probe&&!NET.entered)setStatus('Ошибка соединения…');
    else setStatus('Не удалось подключиться. Сервер на Render просыпается 30–50 секунд.');
  };
}

function enter(code){
  if(!ready||!D){call('netProbe','err','Игра ещё не готова');return false}
  if(!NET.ws||NET.ws.readyState!==1){call('netProbe','err','Нет соединения с сервером');return false}
  NET.probe=false;NET.entered=true;NET.on=true;
  const info=NET.joinedInfo||{code:code||NET.lastCode,players:1};
  NET.code=info.code||NET.code;
  call('onConnected',info.code,info.players);
  return true;
}
function leave(){
  killSocket();
  NET.probe=false;NET.entered=false;NET.joinedInfo=null;NET.on=false;NET.code='';
  clearPeers();call('onLeft');
}

function unpackLt(d){
  if(call('unpackLt',d)!==undefined)return;
  if(window.RaftLoot&&typeof window.RaftLoot.unpackState==='function')window.RaftLoot.unpackState(d);
}
function applyWe(d){
  if(D&&typeof D.actWe==='function'){D.actWe(d);return}
  if(window.RaftWorld&&typeof window.RaftWorld.applyEvent==='function')window.RaftWorld.applyEvent(d);
}
function ensurePeer(id){
  if(!ready||!D||!D.inv||id==null)return;
  if(!INVS[id])INVS[id]=D.inv.newArr();
  if(!BELTS[id])BELTS[id]=new Array(5).fill(null);
  if(!WORNS[id])WORNS[id]={hat:null,top:null,bottom:null,shoes:null,gloves:null};
  if(D.upg&&typeof D.upg.ensure==='function')D.upg.ensure(id);
}

/* Гребок гостя: сначала реестр инструментов — он владеет ходом плота.
   Прямой вызов не зависит от того, успел ли enemy_core обернуть
   свой applyNetMessage, и работает даже если врагов в мире нет. */
function routeRow(d){
  const T=window.RaftTools;
  if(T&&typeof T.applyNetMessage==='function'&&T.applyNetMessage(d))return;
  const ES=window.EnemySystem;
  if(ES&&typeof ES.applyNetMessage==='function')ES.applyNetMessage(d);
}

function route(m,code){
  if(!m||typeof m!=='object')return;
  if(!ready||!D)return;
  const t=m.t,d=m.d;

  if(t==='joined'){
    const cc=(m.code||NET.lastCode||code);
    NET.code=cc;
    if(NET.probe&&!NET.entered){
      NET.joinedInfo={code:cc,players:m.players||1};
      setStatus('Соединение установлено · комната '+cc);
      call('netProbe','ok',NET.joinedInfo);
      return;
    }
    NET.on=true;call('onConnected',cc,m.players||1);return;
  }
  if(t==='peer-joined'){call('onRosterMsg',m.players,true);return}
  if(t==='peer-left'){call('onRosterMsg',m.players,false);return}

  if(t==='pause'){
    if(!NET.on||NET.host)return;
    const p=(d&&typeof d.paused==='boolean')?d.paused:!!m.paused;
    call('onHostPause',p);return;
  }
  if(t==='snd'){
    if(!NET.on||!d||d.id===myId())return;
    call('onSound',d);return;
  }

  if(t==='__p'){
    if(!NET.on)return;
    if(!d||typeof d.x!=='number')return;
    const id=d.id||'friend';
    if(id===myId())return;
    let q=NET.rp[id],fresh=!q;
    if(!q)q=NET.rp[id]={id,x:d.x,y:d.y};
    q.tx=d.x;q.ty=d.y;q.sw=!!d.sw;q.cold=+d.cold||0;q.f=d.f<0?-1:1;q.hp=+d.hp||0;
    q.col=/^#[0-9a-f]{6}$/i.test(d.c)?d.c:'#3b82c4';
    q.name=(typeof d.n==='string'?d.n:'').slice(0,16)||'Игрок';
    q.ts=now();
    call('plrNetIn',q,d);
    if(fresh)call('peerJoined',q);
    if(NET.host)ensurePeer(id);
    return;
  }

  if(t==='inv'){if(!NET.host||!NET.on||!d)return;call('actInv',d);return}
  if(t==='st'){
    if(NET.host||!NET.on)return;
    if(D&&typeof D.unpackSt==='function')D.unpackSt(d);
    else if(typeof window.unpackSt==='function')window.unpackSt(d);
    if(d&&d.mobs&&window.EnemySystem&&typeof window.EnemySystem.applyState==='function')
      window.EnemySystem.applyState(d.mobs);
    return;
  }
  if(t==='lt'){if(NET.host||!NET.on)return;unpackLt(d);return}
  if(t==='we'){
    if(NET.host||!NET.on)return;
    if(d&&d._mob&&window.EnemySystem&&typeof window.EnemySystem.applyEvent==='function'){
      window.EnemySystem.applyEvent(d);return;
    }
    applyWe(d);return;
  }
  if(t==='sy'){if(NET.host||!NET.on)return;call('unpackSy',d);return}
  if(t==='ev'){if(NET.host||!NET.on||!d)return;call('onEv',d);return}

  if(t==='act'){
    if(!NET.host||!NET.on||!d)return;
    ensurePeer(d.from);
    switch(d.a){
      case 'hook':call('actHook',d.id,d.from);break;
      case 'collect':call('actCollect',d.id,d.from);break;
      case 'imove':call('actImove',d.from,d.src,d.dst);break;
      case 'idrop':call('actIdrop',d.from,d.src,d);break;
      case 'igive':call('actIgive',d.from,d.src,d.to,d);break;
      case 'gain':call('actGain',d.from,d.list);break;
      case 'buy':call('actBuy',d);break;
      case 'craft':call('actCraft',d);break;
      case 'tile':call('actTile',d.tx|0,d.ty|0,d.mode,d.from);break;
      case 'give':call('actGive',d.from,d.to,d.k,d.n,d.w,d.belt);break;
      case 'drop':call('actDrop',d.k,d.n,+d.x||0,+d.y||0);break;
      case 'iloot':call('actIslandLoot',d.id|0,d.idx|0,d.from);break;
      case 'itear':call('actIslandTear',d.id|0,d.idx|0,!!d.back);break;
      case 'noise':call('actNoise',+d.x||0,+d.y||0,+d.n||0);break;
      case 'strike':call('actStrike',d.from,+d.x||0,+d.y||0);break;
      case 'tear':call('actTear',d.from,d.p|0,d);break;
      case 'row':routeRow(d);break;
      case 'hitMob':if(window.EnemySystem)window.EnemySystem.applyNetMessage(d);break;
    }
    return;
  }
}

function tick(dt){
  if(!ready||!D||!NET.on)return;
  const t=now();
  NET.pt+=dt;
  if(NET.pt>.1){
    NET.pt=0;
    const me=mePlayer();
    if(me){
      send('__p',Object.assign({
        id:me.id,n:me.name,
        x:Math.round(me.x*10)/10,y:Math.round(me.y*10)/10,
        sw:me.sw?1:0,hp:Math.round(me.hp),cold:Math.round(me.cold||0),f:me.f,c:me.col
      },call('packPresence')||{}));
    }
  }

  for(const id in NET.rp){
    const q=NET.rp[id];
    if(q.ts!=null&&t-q.ts>6){
      call('peerLeft',q);
      leaving.push({name:q.name||'Игрок',col:q.col,ts:Date.now()});
      delete NET.rp[id];
      if(NET.host){
        delete INVS[id];delete BELTS[id];delete WORNS[id];
        if(D.upg&&typeof D.upg.drop==='function')D.upg.drop(id);
      }
      call('ui');call('onRoster');
      continue;
    }
    if(q.tx==null)continue;
    const k=Math.min(1,dt*14),ox=q.x,oy=q.y;
    q.x+=(q.tx-q.x)*k;q.y+=(q.ty-q.y)*k;
    call('plrStep',q,dt,ox,oy);
  }

  const dn=Date.now();
  for(let i=leaving.length-1;i>=0;i--)if(dn-leaving[i].ts>4200)leaving.splice(i,1);

  if(NET.host){
    NET.t+=dt;
    if(NET.t>.1){
      NET.t=0;
      const s=call('packSt')||{};
      const ms=(window.EnemySystem&&typeof window.EnemySystem.netState==='function')
        ?window.EnemySystem.netState():null;
      const pkt=Object.assign({},s,{mobs:ms});
      NET.lastSt=pkt;
      send('st',pkt);
    }
    NET.l+=dt;
    if(NET.l>.1){
      NET.l=0;
      const li=call('packLoot')||(NET.lastSt?NET.lastSt.i:null);
      if(li)send('lt',{t:Math.round(t*1000),i:li});
    }
    NET.s+=dt;
    if(call('pullDirty')||NET.s>2){NET.s=0;send('sy',call('packSy'))}
  }
}

function renderPlayers(){
  const box=document.getElementById('players');
  if(!box)return;
  if(!ready||!D){box.innerHTML='';return}
  const meta=p=>(typeof D.playerMeta==='function')
    ?D.playerMeta(p)
    :{col:p.col||'#3b82c4',name:p.name||'Игрок',tag:''};
  let h=allP().map(p=>{
    const m=meta(p);
    return '<div class="prow"><span class="dot" style="color:'+m.col+';background:'+m.col+'"></span>'+
      '<span class="grow nm">'+esc(m.name)+'</span><span class="tag">'+esc(m.tag)+'</span></div>';
  }).join('');
  h+=leaving.map(l=>'<div class="prow gone"><span class="dot" style="color:'+l.col+';background:'+l.col+'"></span>'+
    '<span class="grow nm">'+esc(l.name)+'</span><span class="tag">вышел</span></div>').join('');
  box.innerHTML=h;
}

function wireUI(){
  const codeEl=document.getElementById('code');
  const mph=document.getElementById('mph'),mpj=document.getElementById('mpj'),lb=document.getElementById('leaveBtn');
  if(mph)mph.onclick=()=>{
    if(codeEl&&!codeEl.value)codeEl.value=String(Math.random()*9000+1000|0);
    join(codeEl?codeEl.value:'',true,false);
  };
  if(mpj)mpj.onclick=()=>{
    if(!codeEl||!codeEl.value){setStatus('Введите код, который дал друг');return}
    join(codeEl.value,false,false);
  };
  if(lb)lb.onclick=()=>{
    if(!NET.on&&!NET.ws){setStatus('Вы не в комнате');return}
    leave();
  };
}

function init(d){
  if(ready)return true;
  if(!d)return false;
  D=d;ready=true;
  const id=myId();
  if(D.inv){
    if(typeof D.inv.slotsArray==='function')INVS[id]=D.inv.slotsArray();
    if(typeof D.inv.beltArray==='function')BELTS[id]=D.inv.beltArray();
    if(typeof D.inv.eqObj==='function')WORNS[id]=D.inv.eqObj();
  }
  wireUI();
  return true;
}

window.RaftNet={NET,INVS,BELTS,WORNS,leaving,init,join,enter,leave,hardLeave,abortProbe,tick,send,
  bagFor,beltFor,wornFor,allP,byId,renderPlayers,setStatus,
  isOn:()=>NET.on,isHost:()=>NET.host,isReady:()=>ready};
})();