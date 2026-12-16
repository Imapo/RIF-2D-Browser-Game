/* ============================================================
   RIF · ЯДРО ПЛИТ (js/raft_tiles.js)
   Сетка, клетки, сеть, сейв, установка/разбор.
   БЕЗ кнопок и БЕЗ рамки: взаимодействие — один клик по плитке
   в пределах её reach.

   АВТОРИТЕТ ХОСТА, НО ОТ ЛИЦА АКТЁРА: дистанция (reach) и учёт
   ресурсов (countOf/takeFrom) в action() считаются от игрока
   `from`, а не от локального me() — гость может работать у
   плитки, даже когда хост стоит далеко.

   СИНХРОНИЗАЦИЯ ГОСТЯ (ворота зеркала): до первого sy-зеркала
   гость не строит и не рисует свой мир; первое зеркало ставит
   плитки и клетки жёстким снимком; дальше st (10/с) догоняет.

   НОВЫЙ ТИП = ОДИН ФАЙЛ в js/tiles/:
     RaftTiles.register({
       id, item, mode, name, cost, color, reach, icon(c,r),
       cell(ctx), tick(c,dt,ctx), draw(g,c,ctx),
       click(c,ctx){...}, action(act,c,ctx){...},
       serialize(c), apply(c,snap,isSnap),
       refund(c), canBreak(c), breakMsg, globalTick, speedFactor
     });
   ============================================================ */
(function(){
'use strict';

const TYPES=Object.create(null);
const ORDER=[];
const CELLS=Object.create(null);
const GLYPHS=Object.create(null);
const SOUNDS=Object.create(null);
const hooked=Object.create(null);

let hoverKey=null,hoverA=new Map(),lastHoverSfx=0,booted=false;
let inRaft=false,raftDrew=false,brkTouched=false;
let mirror=true,preCleared=false,wasGuestPlay=false;

const FADE_IN=9,FADE_OUT=7;
const LOCK_MSG='Подойди ближе к секции';

const TS=()=>window.TS||44;
const key=(a,b)=>a+','+b;
const xy=k=>{const a=String(k).split(',');return[+a[0],+a[1]];};
const nowS=()=>performance.now()/1000;
const T=()=>typeof tm==='number'&&isFinite(tm)?tm:nowS();
const cl=(v,a,b)=>v<a?a:v>b?b:v;
const me=()=>(typeof ME!=='undefined'&&ME)?ME:null;
const netOn=()=>!!(typeof NET!=='undefined'&&NET&&NET.on);
const host=()=>!netOn()||!!NET.host;
const guestPlay=()=>netOn()&&!NET.host&&typeof mode!=='undefined'&&mode==='play';
const say=t=>{if(t&&typeof toast==='function')toast(t);};
const beep=n=>{if(typeof sfx==='function')sfx(n);};
const at=(n,k,q,x,y)=>{if(typeof sfxAt==='function')sfxAt(n,k,q,x,y,'world',netOn());};
const mark=()=>{if(typeof dirty!=='undefined')dirty=true;if(typeof ui==='function')ui();};
const playing=()=>typeof mode==='undefined'||mode==='play';
const zoom=()=>typeof ZOOM==='number'&&isFinite(ZOOM)&&ZOOM>0?ZOOM:1;
const VW=()=>typeof W==='number'&&isFinite(W)?W:innerWidth;
const VH=()=>typeof H==='number'&&isFinite(H)?H:innerHeight;
const hammer=()=>{const p=me();return !!(p&&typeof holdsTool==='function'&&holdsTool(p.id,'hammer'));};
const tilesSet=()=>(typeof S!=='undefined'&&S&&S.tiles)?S.tiles:new Set();
const alive=()=>{const p=me();return !!p&&!p.dead&&!p.eaten;};

/* ---------- ворота зеркала ---------- */
function mirrorOK(){return !guestPlay()||mirror;}
function markMirror(){mirror=true;}

/* ---------- актёр действия (не локальный игрок) ---------- */
function actorOf(from){
  const p=me();
  if(from==null)return p;
  if(p&&from===p.id)return p;
  return (typeof pById==='function'&&pById(from))||p;
}
function worldOf(k){const[a,b]=xy(k);return{x:a*TS(),y:b*TS()};}
function nearCell(k,reach){
  const p=me();if(!p)return false;
  const w=worldOf(k);
  return Math.hypot(p.x-w.x,p.y-w.y)<=(reach==null?70:reach);
}
function nearActor(k,reach,from){
  const a=actorOf(from);
  if(!a)return true;
  const w=worldOf(k);
  return Math.hypot(a.x-w.x,a.y-w.y)<=(reach==null?70:reach);
}
function countFor(from,itemKey){
  const I=window.RaftInv;
  if(!I||typeof I.countAll!=='function')return 0;
  const p=me();
  if(!p||from==null||from===p.id)return I.countAll(itemKey);
  const rec=(typeof recOf==='function')?recOf(from):null;
  if(!rec)return 0;
  let n=0;
  for(const arr of[rec.belt,rec.grid]){
    if(!Array.isArray(arr))continue;
    for(const s of arr)if(s&&s.k===itemKey&&!s.w)n+=s.n;
  }
  return n;
}
function countOf(itemKey){return countFor(me()?me().id:null,itemKey);}
function heldKey(){
  const I=window.RaftInv;
  if(!I||typeof I.isReady!=='function'||!I.isReady()||typeof I.selected!=='function')return null;
  try{const s=I.selected();return s&&s.k?s.k:null;}catch(e){return null;}
}
function takeFrom(from,itemKey,n){
  if(from==null||!(n>0))return false;
  const p=me();
  if(p&&from===p.id){
    const I=window.RaftInv;
    if(!I||I.countAll(itemKey)<n)return false;
    I.takeAll(itemKey,n);if(typeof I.refresh==='function')I.refresh();
    return true;
  }
  const rec=(typeof recOf==='function')?recOf(from):null;
  if(!rec)return false;
  let need=n;
  for(const arr of[rec.belt,rec.grid]){
    if(!Array.isArray(arr))continue;
    for(let i=0;i<arr.length&&need>0;i++){
      const s=arr[i];
      if(s&&s.k===itemKey&&!s.w){const t=Math.min(s.n,need);s.n-=t;need-=t;if(s.n<=0)arr[i]=null;}
    }
  }
  if(typeof dirty!=='undefined')dirty=true;
  return need===0;
}
function give(id,list){
  if(typeof placePlayer!=='function')return (list||[]).slice();
  return placePlayer(id,list)||[];
}
function cellsOf(type){
  const out=[];
  for(const k in CELLS)if(CELLS[k].type===type)out.push({k,c:CELLS[k]});
  return out;
}
function syncBaseTiles(){
  if(!mirrorOK())return;
  if(!TYPES.section)return;
  const set=tilesSet();
  for(const k of set){
    if(!CELLS[k]){
      const[tx,ty]=xy(k);
      CELLS[k]=Object.assign({type:'section'},TYPES.section.cell?TYPES.section.cell({k,tx,ty,from:null}):{});
    }
  }
  for(const k in CELLS){
    if(CELLS[k].type==='section'&&!set.has(k)){
      delete CELLS[k];
      hoverA.delete(k);
      if(hoverKey===k)hoverKey=null;
    }
  }
}
function screenToDeck(px,py){
  const z=zoom(),cw=VW(),ch=VH();
  const ux=(px-cw/2)/z+cw/2,uy=(py-ch/2)/z+ch/2;
  const R=window.Raft;
  if(R&&typeof R.deckInv==='function')return R.deckInv(ux,uy);
  return typeof s2w==='function'?s2w(ux,uy):{x:ux,y:uy};
}
const clickable=k=>{const d=cellType(k);return !!(d&&typeof d.click==='function');};
const clickableNear=k=>clickable(k)&&nearCell(k,(cellType(k)||{}).reach);

/* ============================================================
   ГЛИФЫ
   ============================================================ */
function glyph(name,fn){
  if(typeof name!=='string'||typeof fn!=='function')return false;
  GLYPHS[name]=fn;return true;
}
glyph('up',(g,s,on,t)=>{g.fillStyle=on?(t||'#ffe9c4'):'#8d8578';g.strokeStyle='rgba(20,12,6,.6)';g.lineWidth=.9;
  g.beginPath();g.moveTo(0,-s*.9);g.lineTo(s*.86,s*.62);g.lineTo(-s*.86,s*.62);g.closePath();g.stroke();g.fill();});
glyph('down',(g,s,on,t)=>{g.fillStyle=on?(t||'#ffe9c4'):'#8d8578';g.strokeStyle='rgba(20,12,6,.6)';g.lineWidth=.9;
  g.beginPath();g.moveTo(0,s*.9);g.lineTo(s*.86,-s*.62);g.lineTo(-s*.86,-s*.62);g.closePath();g.stroke();g.fill();});
glyph('dot',(g,s,on,t)=>{g.fillStyle=on?(t||'#ffe9c4'):'#8d8578';g.strokeStyle='rgba(20,12,6,.6)';g.lineWidth=.9;
  g.beginPath();g.arc(0,0,s*.7,0,Math.PI*2);g.stroke();g.fill();});

/* ============================================================
   ЗВУКИ
   ============================================================ */
function sound(name,fn){
  if(typeof name!=='string'||typeof fn!=='function')return false;
  SOUNDS[name]=fn;return true;
}
sound('tileUiOpen',a=>{a.T(880,.05,'sine',.05,1240);a.N(.03,2400,2.4,.03,'bandpass',1400);});
sound('tileUiTap',a=>{a.T(620,.05,'triangle',.07,880);a.N(.03,1700,1.9,.04,'bandpass',900);});
sound('tileUiDeny',a=>{a.T(190,.18,'sawtooth',.08,120);a.N(.09,420,1.2,.06,'lowpass',220);});
function uiSfx(n,v){if(typeof sfx==='function'){try{sfx(n,null,v==null?.5:v)}catch(e){}}}
function hookSound(){
  if(typeof window.playSfx!=='function'||window.playSfx._rt)return;
  const base=window.playSfx;
  const w=function(n,k,v,pan,src){
    const fn=typeof n==='string'?SOUNDS[n]:null;
    if(fn){
      try{
        if(typeof AC!=='undefined'&&AC&&AC.state==='running'&&
           !(typeof muted!=='undefined'&&muted)&&v>0&&
           !(typeof gamePaused!=='undefined'&&gamePaused&&src!=='ui')){
          const t0=AC.currentTime,dest=voiceBus(pan,v);
          fn({t0,dest,k,v,pan,
            T:(f,d,ty,vol,f2,dl)=>tone(f,t0+(dl||0),d,ty,vol,f2,dest),
            N:(d,fq,q,vol,ty,f2,dl)=>burst(t0+(dl||0),d,fq,q,vol,ty,f2,dest)});
        }
      }catch(e){}
      return;
    }
    return base.apply(this,arguments);
  };
  w._rt=true;
  window.playSfx=w;
}

/* ============================================================
   РЕГИСТРАЦИЯ
   ============================================================ */
function register(def){
  if(!def||typeof def.id!=='string')return null;
  const d=Object.assign({
    mode:def.id,place:true,color:'255,196,107',reach:70,
    placeSound:'build',placeColor:'#c18d58',placeBurst:[8,80,.5],legacyRefund:false
  },def);
  TYPES[d.id]=d;
  if(ORDER.indexOf(d.id)<0)ORDER.push(d.id);
  if(d.id==='section')syncBaseTiles();
  for(const k in CELLS){
    const c=CELLS[k];
    if(c&&c.type===d.id&&c._rawSnap!=null&&typeof d.apply==='function'){
      try{d.apply(c,c._rawSnap,!!c._rawSnapIsSnap);}catch(e){}
      delete c._rawSnap;delete c._rawSnapIsSnap;
    }
  }
  const L=window.RaftLoot;
  if(L&&d.item){
    if(L.NAME&&!L.NAME[d.item])L.NAME[d.item]=d.name||d.item;
    if(typeof L.register==='function'&&typeof d.icon==='function'){
      try{L.register(d.item,{name:d.name||d.item,draw:(c,k,r)=>{c.save();d.icon(c,r||14);c.restore();}});}catch(e){}
    }
  }
  const U=window.RaftUp;
  if(U&&d.cost&&d.item){
    const r={id:d.item,n:d.shopName||d.name||d.item,d:d.desc||'',cost:d.cost,btn:d.btn||'Собрать'};
    if(typeof d.icon2d==='function')r.icon2d=d.icon2d;
    else if(typeof d.icon==='function')r.icon2d=c=>{c.save();d.icon(c,15);c.restore();};
    if(typeof U.addRecipe==='function')U.addRecipe(r);
    else if(Array.isArray(U.recipes)&&!U.recipes.some(x=>x&&x.id===r.id)){
      U.recipes.push(r);
      if(typeof U.render==='function')U.render();
    }
  }
  return d;
}
const get=id=>TYPES[id]||null;
const list=()=>ORDER.slice();
const placeables=()=>ORDER.map(id=>TYPES[id]).filter(d=>d.place);
function placeableOf(itemKey){
  if(!itemKey)return null;
  for(const id of ORDER){const d=TYPES[id];if(d.place&&d.item===itemKey)return d;}
  return null;
}
const byMode=m=>ORDER.map(id=>TYPES[id]).find(d=>d.place&&d.mode===m)||null;
const cellType=k=>CELLS[k]?TYPES[CELLS[k].type]||null:null;
const cellAt=k=>CELLS[k]||null;
function speedFactor(){
  let f=1;
  for(const id of ORDER){
    const d=TYPES[id];
    if(typeof d.speedFactor!=='function')continue;
    let v=1;
    try{v=d.speedFactor();}catch(e){v=1;}
    if(typeof v==='number'&&isFinite(v))f*=cl(v,0,1);
  }
  return cl(f,0,1);
}

/* ============================================================
   УСТАНОВКА / РАЗБОР
   ============================================================ */
function canPlaceAt(tx,ty){
  if(Math.abs(tx)>30||Math.abs(ty)>30)return false;
  const k=key(tx,ty);
  if(S.tiles.has(k)||CELLS[k])return false;
  return typeof isAdj==='function'?isAdj(tx,ty):true;
}
function place(tx,ty,typeId,from){
  const d=TYPES[typeId];
  if(!d||!d.place)return false;
  const p=me(),mine=!!p&&from===p.id,k=key(tx,ty);
  if(!canPlaceAt(tx,ty)){
    if(mine){
      if(!S.tiles.has(k))say((d.name||'Секция')+' должна примыкать к плоту');
      beep('no');
    }
    return false;
  }
  if(mine&&typeof inReach==='function'&&!inReach(tx,ty))return false;
  const ctx={k,tx,ty,from,mine,world:worldOf(k),time:T(),TS:TS()};
  if(typeof d.canPlace==='function'){
    let ok=false;
    try{ok=d.canPlace(ctx)!==false;}catch(e){ok=false;}
    if(!ok)return false;
  }
  if(d.item&&!takeFrom(from,d.item,1)){
    if(mine){say('Нет «'+(d.name||d.item)+'» в инвентаре');beep('no');}
    return false;
  }
  S.tiles.add(k);
  if(window.Raft&&Raft.touch)Raft.touch();
  CELLS[k]=Object.assign({type:d.id},d.cell?d.cell(ctx):{});
  const w=ctx.world,b=d.placeBurst||[8,80,.5];
  at(d.placeSound||'build',null,1,w.x,w.y);
  if(typeof splashLocal==='function')splashLocal(w.x,w.y);
  if(typeof burstAt==='function')burstAt(w.x,w.y,d.placeColor||'#c18d58',b[0],b[1],b[2]);
  if(typeof canNoise==='function'&&canNoise())WORLD.noise(w.x,w.y,.22);
  if(d.onPlace){try{d.onPlace(CELLS[k],ctx);}catch(e){}}
  if(mine)say(d.placedMsg||('🪵 '+(d.name||'Секция')+' установлена'));
  mark();
  return true;
}
function refundRaw(k){
  const d=cellType(k);
  if(!d||d.legacyRefund)return[];
  if(typeof d.refund==='function'){try{return d.refund(CELLS[k])||[];}catch(e){return[];}}
  return d.item?[{k:d.item,n:1}]:[];
}
function removeRaw(k){
  const d=cellType(k);
  if(d&&d.onRemove){try{d.onRemove(CELLS[k],{k,world:worldOf(k)});}catch(e){}}
  delete CELLS[k];
  hoverA.delete(k);
  if(hoverKey===k)hoverKey=null;
}
function refundOf(k){brkTouched=true;return refundRaw(k);}
function removeCell(k){brkTouched=true;removeRaw(k);}
function canBreak(k){
  const d=cellType(k);
  if(!d)return true;
  if(typeof d.canBreak==='function'){try{return !!d.canBreak(CELLS[k]);}catch(e){return true;}}
  return true;
}
function breakMsg(k){
  const d=cellType(k);
  return (d&&d.breakMsg)||'Сначала освободи секцию';
}
function clearCells(){for(const k in CELLS)delete CELLS[k];hoverA.clear();hoverKey=null;}

/* ============================================================
   ДЕЙСТВИЯ И КЛИК: проверка дистанции — от актёра
   ============================================================ */
function parse(mode){
  const p=String(mode==null?'':mode).split('~');
  return {act:p[0],args:p.slice(1)};
}
function actionCtx(k,tx,ty,from,act,args){
  const p=me(),a=actorOf(from);
  const d=cellType(k)||{};
  const w=worldOf(k);
  const near=!a?true:Math.hypot(a.x-w.x,a.y-w.y)<=(d.reach==null?70:d.reach);
  return {k,tx,ty,from,actor:a,mine:!!p&&from===p.id,act,args:args||[],mode:act,
    world:w,TS:TS(),time:T(),held:heldKey(),near,
    cellsOf,mark,give,uiSfx,say,
    countOf:kk=>countFor(from,kk),
    takeFrom:(ff,kk,n)=>takeFrom(ff==null?from:ff,kk,n)};
}
function action(tx,ty,mode,from){
  const q=parse(mode);
  const pd=byMode(q.act);
  if(pd)return place(tx,ty,pd.id,from);
  const k=key(tx,ty),c=CELLS[k],d=c?TYPES[c.type]:null;
  if(!d||typeof d.action!=='function')return false;
  const p=me(),mine=!!p&&from===p.id;
  if(!nearActor(k,d.reach,from)){
    if(mine){say(LOCK_MSG);beep('no');}
    return false;
  }
  let ok=false;
  try{ok=d.action(q.act,c,actionCtx(k,tx,ty,from,q.act,q.args))!==false;}catch(e){ok=false;}
  if(ok)mark();
  return ok;
}
function sendAction(tx,ty,mode){
  const p=me();if(!p)return;
  if(netOn()&&!NET.host)NET.send('act',{a:'tile',tx,ty,mode:String(mode),from:p.id});
  else action(tx,ty,mode,p.id);
}
function clickCtx(k){
  const[tx,ty]=xy(k),p=me();
  return Object.assign(actionCtx(k,tx,ty,p?p.id:null,'click',[]),{
    send:m=>sendAction(tx,ty,m),
    act:m=>action(tx,ty,m,p?p.id:null)
  });
}

/* ============================================================
   НАВЕДЕНИЕ: только звук и курсор
   ============================================================ */
function pickHover(){
  if(!playing()||!alive()||hammer()||placeableOf(heldKey()))return null;
  if(typeof tear!=='undefined'&&tear)return null;
  if(typeof mouse==='undefined'||!mouse.has)return null;
  if(!mirrorOK())return null;
  const w=screenToDeck(mouse.x,mouse.y);
  const k=key(Math.round(w.x/TS()),Math.round(w.y/TS()));
  return CELLS[k]?k:null;
}
function hoverTick(dt){
  const next=pickHover();
  if(next!==hoverKey){
    hoverKey=next;
    if(next&&clickableNear(next)){
      const t=nowS();
      if(t-lastHoverSfx>.16){lastHoverSfx=t;uiSfx('tileUiOpen',.32);}
    }
  }
  for(const k in CELLS){
    const a=hoverA.get(k)||0;
    const target=(k===hoverKey)?1:0;
    const rate=target>a?FADE_IN:FADE_OUT;
    let v=a+(target-a)*Math.min(1,dt*rate);
    if(target===0&&v<.004)v=0;
    if(target===1&&v>.996)v=1;
    if(v===0)hoverA.delete(k);else hoverA.set(k,v);
  }
  for(const k of[...hoverA.keys()])if(!CELLS[k])hoverA.delete(k);
}
const alphaOf=k=>hoverA.get(k)||0;

/* ============================================================
   ТАКТ + ворота зеркала
   ============================================================ */
function tick(dt){
  const gp=guestPlay();
  if(gp!==wasGuestPlay){
    wasGuestPlay=gp;
    if(gp){mirror=false;preCleared=false;clearCells();}
    else mirror=true;
  }
  if(gp&&!mirror&&!preCleared){
    preCleared=true;
    tilesSet().clear();
    if(window.Raft&&Raft.touch)Raft.touch();
    clearCells();
  }
  syncBaseTiles();
  const auth=host(),p=me(),t=T();
  const base={dt,host:auth,me:p,time:t,cells:CELLS,TS:TS(),
    worldOf,nearCell,mark,countOf,takeFrom,give,cellsOf,heldKey};
  for(const id of ORDER){
    const d=TYPES[id];
    if(typeof d.globalTick==='function'){try{d.globalTick(dt,base);}catch(e){}}
  }
  if(!mirrorOK())return;
  for(const k in CELLS){
    const c=CELLS[k],d=TYPES[c.type];
    if(!d||typeof d.tick!=='function')continue;
    const[tx,ty]=xy(k);
    const ctx=Object.assign({},base,{k,tx,ty,world:worldOf(k),
      near:nearCell(k,d.reach),hover:alphaOf(k),hovered:k===hoverKey});
    try{d.tick(c,dt,ctx);}catch(e){}
  }
}

/* ============================================================
   ОТРИСОВКА
   ============================================================ */
function drawCells(g){
  if(!mirrorOK())return;
  syncBaseTiles();
  const p=me(),t=T(),ham=hammer();
  for(const k in CELLS){
    const c=CELLS[k],d=TYPES[c.type];
    if(!d)continue;
    const[tx,ty]=xy(k);
    const ctx={k,tx,ty,time:t,host:host(),TS:TS(),world:worldOf(k),me:p,
      near:nearCell(k,d.reach),alive:alive(),
      hover:alphaOf(k),hovered:k===hoverKey&&!ham,
      held:heldKey(),countOf,takeFrom,give,cellsOf};
    g.save();
    g.translate(tx*TS(),ty*TS());
    if(typeof d.draw==='function'){try{d.draw(g,c,ctx);}catch(e){}}
    g.restore();
  }
}
function tilesArr(){
  const R=window.Raft;
  if(R&&typeof R.tiles==='function'){const a=R.tiles();if(Array.isArray(a))return a;}
  return [...tilesSet()].map(k=>k.split(',').map(Number));
}
function drawPlaceHint(g,arr){
  const sel=heldKey(),d=placeableOf(sel);
  if(!d||hammer()||!mirrorOK()||!Array.isArray(arr))return false;
  const hv=hover(),pu=.5+.5*Math.sin(T()*3.4),seen=new Set();
  g.save();
  arr.forEach(([a,b])=>[[1,0],[-1,0],[0,1],[0,-1]].forEach(v=>{
    const tx=a+v[0],ty=b+v[1],k=key(tx,ty);
    if(S.tiles.has(k)||CELLS[k]||seen.has(k))return;
    seen.add(k);
    if(typeof inReach==='function'&&!inReach(tx,ty))return;
    const x=tx*TS()-TS()/2,y=ty*TS()-TS()/2,on=hv&&hv.k===k;
    g.fillStyle='rgba('+d.color+','+(on?.3:.12+pu*.08).toFixed(2)+')';
    g.fillRect(x+2,y+2,TS()-4,TS()-4);
    g.setLineDash(on?[]:[5,4]);
    g.lineWidth=on?2.2:1.6;
    g.strokeStyle='rgba('+d.color+','+(on?.95:.7)+')';
    g.strokeRect(x+2.5,y+2.5,TS()-5,TS()-5);
    g.setLineDash([]);
    if(on&&typeof d.icon==='function'){
      g.save();g.globalAlpha=.55;g.translate(tx*TS(),ty*TS());d.icon(g,12);g.restore();
    }
  }));
  g.restore();
  return true;
}
function hover(){
  if(typeof mouse==='undefined'||!mouse.has)return null;
  const d=placeableOf(heldKey());
  if(!d)return null;
  const w=screenToDeck(mouse.x,mouse.y);
  const tx=Math.round(w.x/TS()),ty=Math.round(w.y/TS()),k=key(tx,ty);
  if(typeof inReach==='function'&&!inReach(tx,ty))return null;
  if(!canPlaceAt(tx,ty))return null;
  return{tx,ty,k,ex:false,place:d.item,type:d.id,ok:true};
}
function drawOnRaft(g){
  if(inRaft)raftDrew=true;
  if(g)drawCells(g);
}
function overlay(g,arr){
  if(inRaft)raftDrew=true;
  return drawPlaceHint(g,arr||tilesArr());
}
function drawOver(g){
  if(!g||!mirrorOK())return;
  const p=me(),t=T();
  for(const k in CELLS){
    const c=CELLS[k],d=TYPES[c.type];
    if(!d||typeof d.overlay!=='function')continue;
    const[tx,ty]=xy(k);
    try{d.overlay(g,c,{k,tx,ty,time:t,world:worldOf(k),me:p,host:host(),TS:TS(),
      hover:alphaOf(k),hovered:k===hoverKey});}catch(e){}
  }
}

/* ============================================================
   СЕТЬ И СЕЙВ
   ============================================================ */
function pack(){
  const out=[];
  for(const k in CELLS){
    const c=CELLS[k],d=TYPES[c.type];
    if(!d||d.id==='section')continue;
    let s=null;
    if(typeof d.serialize==='function'){try{s=d.serialize(c);}catch(e){s=null;}}
    else if(c._rawSnap!=null)s=c._rawSnap;
    out.push([k,c.type,s]);
  }
  return out;
}
function apply(arr,isSnap){
  if(!Array.isArray(arr))return;
  if(!mirrorOK()&&!isSnap)return;
  const seen=new Set();
  for(const row of arr){
    if(!Array.isArray(row))continue;
    const k=row[0],type=row[1],s=row[2];
    if(typeof k!=='string'||typeof type!=='string')continue;
    seen.add(k);
    if(!S.tiles.has(k)){S.tiles.add(k);if(window.Raft&&Raft.touch)Raft.touch();}
    const d=TYPES[type];
    const[tx,ty]=xy(k);
    let c=CELLS[k];
    if(!c||c.type!==type){
      c=CELLS[k]=Object.assign({type},d&&d.cell?d.cell({k,tx,ty,from:null}):{});
    }
    if(d&&typeof d.apply==='function'&&s!=null){
      try{d.apply(c,s,!!isSnap);}catch(e){}
      delete c._rawSnap;delete c._rawSnapIsSnap;
    }else if(s!=null){
      c._rawSnap=s;c._rawSnapIsSnap=!!isSnap;
    }
  }
  if(isSnap){
    for(const k in CELLS)if(!seen.has(k)&&CELLS[k].type!=='section')removeRaw(k);
  }
  syncBaseTiles();
}
function hook(name,make){
  if(hooked[name])return;
  const cur=window[name];
  if(typeof cur!=='function')return;
  const w=make(cur);
  w._rt=true;
  window[name]=w;
  hooked[name]=true;
}
function ensureHooks(){
  hookSound();
  hook('raft',orig=>function(){
    const top=!inRaft;
    if(top){inRaft=true;raftDrew=false;}
    let r;
    try{
      r=orig.apply(this,arguments);
      if(top&&typeof g!=='undefined'&&g){
        const R=window.Raft;
        g.save();
        if(R&&typeof R.applyDeck==='function')R.applyDeck(g);
        g.translate(typeof sx==='function'?sx(0):0,typeof sy==='function'?sy(0):0);
        if(!raftDrew){drawCells(g);drawPlaceHint(g,tilesArr());}
        g.restore();
      }
    }catch(e){if(top)inRaft=false;throw e;}
    if(top)inRaft=false;
    return r;
  });
  hook('hoverTile',orig=>function(){
    const own=hover();
    return own||orig.apply(this,arguments);
  });
  hook('breakTile',orig=>function(tx,ty,from){
    const k=key(tx,ty),had=!!CELLS[k];
    if(had&&!canBreak(k)){
      const p=me();
      if(p&&from===p.id){say(breakMsg(k));beep('no');}
      return false;
    }
    const back=had?refundRaw(k):[];
    brkTouched=false;
    const res=orig.apply(this,arguments);
    if(res!==false&&had&&!brkTouched){
      removeRaw(k);
      if(back.length){
        const left=give(from,back);
        if(left.length&&typeof lReady==='function'&&lReady()&&window.RaftLoot&&LOOT.dropNearPlayer){
          const p=(typeof pById==='function'&&pById(from))||me();
          for(const l of left)LOOT.dropNearPlayer(l,p);
        }
      }
      mark();
    }
    return res;
  });
  hook('tileAction',orig=>function(tx,ty,m,from){
    const q=parse(m);
    if(q.act!=='del'&&(byMode(q.act)||CELLS[key(tx,ty)]))return action(tx,ty,m,from);
    return orig.apply(this,arguments);
  });
  hook('packSt',orig=>function(){const b=orig.apply(this,arguments)||{};if(host())b.rtiles=pack();return b;});
  hook('unpackSt',orig=>function(d){
    if(d&&d.rtiles&&mirrorOK())apply(d.rtiles,false);
    return orig.apply(this,arguments);
  });
  hook('packSy',orig=>function(){const b=orig.apply(this,arguments)||{};if(host())b.rtiles=pack();return b;});
  hook('unpackSy',orig=>function(d){
    const r=orig.apply(this,arguments);
    if(d&&Array.isArray(d.rtiles)){
      clearCells();
      apply(d.rtiles,true);
      markMirror();
    }
    return r;
  });
  hook('worldSnap',orig=>function(){const b=orig.apply(this,arguments)||{};b.rtiles=pack();return b;});
  hook('applyWorld',orig=>function(d){
    const r=orig.apply(this,arguments);
    clearCells();
    if(d&&d.rtiles)apply(d.rtiles,true);
    syncBaseTiles();
    return r;
  });
  hook('resetLocalWorld',orig=>function(){
    const r=orig.apply(this,arguments);
    clearCells();
    syncBaseTiles();
    return r;
  });
  hook('drawOverlay',orig=>function(){
    const r=orig.apply(this,arguments);
    try{
      if(typeof g!=='undefined'&&g&&playing()){
        drawOver(g);
        if(typeof cv!=='undefined')cv.style.cursor=(hoverKey&&clickableNear(hoverKey))?'pointer':'';
      }
    }catch(e){}
    return r;
  });
}
function installInput(){
  if(installInput._done)return;
  installInput._done=true;
  addEventListener('pointerdown',e=>{
    if(e.button!==0||!playing())return;
    if(typeof cv!=='undefined'&&e.target!==cv)return;
    const p=me();
    if(!p||p.dead||p.eaten)return;
    if(hammer())return;
    if(typeof tear!=='undefined'&&tear)return;
    if(placeableOf(heldKey()))return;
    if(!mirrorOK())return;
    const w=screenToDeck(e.clientX,e.clientY);
    const k=key(Math.round(w.x/TS()),Math.round(w.y/TS()));
    const c=CELLS[k],d=c?TYPES[c.type]:null;
    if(!d||typeof d.click!=='function')return;
    e.preventDefault();e.stopPropagation();
    if(typeof initAudio==='function')initAudio();
    if(typeof mouseDown!=='undefined')mouseDown=false;
    if(typeof hold!=='undefined')hold=null;
    if(!nearCell(k,d.reach)){uiSfx('tileUiDeny',.5);say(LOCK_MSG);return;}
    let ok=false;
    try{ok=d.click(c,clickCtx(k))!==false;}catch(err){ok=false;}
    if(ok)uiSfx('tileUiTap',.45);
  },true);
  addEventListener('blur',()=>{hoverKey=null;hoverA.clear();});
}

let prev=performance.now();
function frame(t){
  const dt=Math.min(.05,Math.max(0,(t-prev)/1000));prev=t;
  ensureHooks();
  if(!booted){booted=true;installInput();}
  if(playing()){tick(dt);hoverTick(dt);}
  else if(hoverKey||hoverA.size){hoverKey=null;hoverA.clear();}
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.RaftTiles={
  register,get,list,placeables,placeableOf,byMode,cellType,cellAt,cellsOf,
  glyph,sound,
  place,action,sendAction,canPlaceAt,refundOf,canBreak,breakMsg,removeCell,clearCells,
  cells:CELLS,speedFactor,pack,apply,
  drawOnRaft,overlay,hover,drawOver,tick,
  mirrorOK,markMirror,
  paintHints:()=>{},paintTooltips:()=>{},
  key,xy,worldOf,nearCell,countOf,takeFrom,give,host,heldKey,
  screenToDeck,tiles:tilesArr,clickable:clickableNear,
  isBusy:()=>!!(hoverKey&&clickableNear(hoverKey)),
  debug(){
    syncBaseTiles();
    const map={},alph={};
    for(const k in CELLS){map[k]=CELLS[k].type;const a=alphaOf(k);if(a>0)alph[k]=+a.toFixed(2);}
    return{
      kernel:'click-only',
      mirror:mirrorOK(),guest:guestPlay(),
      registered:ORDER.slice(),
      placeables:placeables().map(d=>d.item),
      clickables:ORDER.filter(id=>typeof TYPES[id].click==='function'),
      sounds:Object.keys(SOUNDS),
      cells:map,hovered:hoverKey,fade:alph,
      hooks:Object.keys(hooked),tiles:tilesSet().size,
      zoom:zoom(),hammer:hammer(),
      speedFactor:+speedFactor().toFixed(3),host:host()
    };
  }
};
})();