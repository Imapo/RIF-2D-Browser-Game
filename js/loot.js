/* ============================================================
   RIF — ЛУТ: ЕДИНАЯ система для воды, плота и островов.
   window.RaftLoot
   • Одежда — в wear.json, остальной лут — в loot_items.json.
     Резервных копий в коде нет: без этих файлов лут не работает.
   • simTick(dt, rs, travel, dY): rs может быть отрицательным
     (задний ход), dY — поперечный сдвиг мира за кадр. Вода и
     острова едут, палуба стоит; островной лут держится за остров.
   ============================================================ */
(function(){
'use strict';
const TAU=Math.PI*2;
const WEAR_URL='wear.json';
const LOOT_ITEMS_URL='loot_items.json';
/* папка самого loot.js (например js/); читать можно только во время загрузки скрипта */
const SCRIPT_SRC=(typeof document!=='undefined'&&document.currentScript&&document.currentScript.src)||'';
const SCRIPT_DIR=SCRIPT_SRC.slice(0,SCRIPT_SRC.split('?')[0].lastIndexOf('/')+1);

const NAME={},ALLW={},CONT={},WEAR={},TOOL={},BODY={},CUSTOM={};
let RARE_BOOST=['glass','can','rope'],RARE_MULT=1.6;
let catalogReady=false,catalogPromise=null,worldGen=0;

const WET_MIN=.15;
const isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);

function applyCatalogs(wearJson,lootJson){
  const wSrc=wearJson,lSrc=lootJson;
  for(const k of Object.keys(ALLW))delete ALLW[k];

  for(const k of Object.keys(NAME))delete NAME[k];
  for(const k of Object.keys(CONT))delete CONT[k];
  for(const k of Object.keys(WEAR))delete WEAR[k];
  for(const k of Object.keys(TOOL))delete TOOL[k];
  for(const k of Object.keys(BODY))delete BODY[k];

  const meta=lSrc.meta||{};
  RARE_BOOST=Array.isArray(meta.rareBoostItems)?meta.rareBoostItems.slice():['glass','can','rope'];
  RARE_MULT=typeof meta.rareBoostMult==='number'?meta.rareBoostMult:1.6;

  const res=lSrc.resources||{};
  for(const k in res){
    const r=res[k];if(!r)continue;
    NAME[k]=r.n||k;
    if(typeof r.weight==='number'&&r.weight>0)ALLW[k]=r.weight;
    if(r.body)BODY[k]=Object.assign({rad:12,mass:1},r.body);
  }

  const cont=lSrc.containers||{};
  for(const k in cont){
    const c=cont[k];if(!c)continue;
    NAME[k]=c.n||k;
    if(typeof c.weight==='number'&&c.weight>0)ALLW[k]=c.weight;
    if(Array.isArray(c.countRange)&&c.countRange.length>=2)CONT[k]=[c.countRange[0],c.countRange[1]];
    if(c.body)BODY[k]=Object.assign({rad:15,mass:2.2},c.body);
  }

  const tools=lSrc.tools||{};
  for(const k in tools){
    const t=tools[k];if(!t)continue;
    NAME[k]=t.n||k;
    TOOL[k]={n:t.n||k,tool:t.tool||k};
    if(t.body)BODY[k]=Object.assign({rad:13,mass:.9},t.body);
  }

  for(const k in wSrc){
    const w=wSrc[k];if(!w)continue;
    WEAR[k]=Object.assign({warm:0},w);
    NAME[k]=w.n||k;
    if(typeof w.w==='number')ALLW[k]=w.w;
    if(w.body)BODY[k]=Object.assign({rad:13,mass:.9},w.body);
  }

  for(const k in CUSTOM){
    const def=CUSTOM[k];
    if(def&&def.name)NAME[k]=def.name;
    if(def&&def.tool){TOOL[k]={n:(def&&def.name)||k,tool:def.tool};if(!NAME[k])NAME[k]=TOOL[k].n}
  }
  catalogReady=true;
}

function loadCatalogs(opts){
  opts=opts||{};
  const w=opts.wearData||(typeof window!=='undefined'&&window.__RIF_WEAR_DATA__);
  const l=opts.lootData||(typeof window!=='undefined'&&window.__RIF_LOOT_ITEMS_DATA__);
  if(isObj(w)&&isObj(l)){
    applyCatalogs(w,l);
    return Promise.resolve({wear:WEAR,lootItems:l});
  }
  if(catalogPromise)return catalogPromise;
  const getAt=url=>fetch(url).then(r=>{if(!r.ok)throw new Error(url+': HTTP '+r.status);return r.json()});
  /* сначала рядом с loot.js, потом рядом со страницей */
  const get=name=>SCRIPT_DIR?getAt(SCRIPT_DIR+name).catch(()=>getAt(name)):getAt(name);
  catalogPromise=Promise.all([get(opts.wearUrl||WEAR_URL),get(opts.lootItemsUrl||LOOT_ITEMS_URL)])
    .then(([wJson,lJson])=>{
      if(!isObj(wJson)||!isObj(lJson))throw new Error('неверный формат JSON');
      applyCatalogs(wJson,lJson);
      return{wear:WEAR,lootItems:lJson};
    })
    .catch(e=>{
      catalogPromise=null; // следующий вызов попробует снова
      console.error('RaftLoot: каталоги не загружены —',e);
      throw e;
    });
  return catalogPromise;
}
const whenReady=fn=>loadCatalogs().then(fn,()=>{});
loadCatalogs().catch(()=>{});

/* характеристики одежды для player.js: по слоту и фасону */
function wearStats(slot,s){
  for(const k in WEAR){
    const w=WEAR[k];
    if(w.slot===slot&&w.s===s)return Object.assign({id:k,n:w.n,draw:w.draw},w.stats);
  }
  return null;
}

function tearInfo(k){
  const w=WEAR[k];if(!w)return null;
  if(w.tear&&typeof w.tear==='object'){
    return Object.assign({dur:2,min:0,max:0,note:''},w.tear);
  }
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
let D=null,ready=false,items=[],IID=0,spawnT=1.2,lootTrail=[];
let hookLock=false,hookLockT=0,clockOffL=null;
const removedRecent=new Map();

const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const meId=()=>{if(D.meId)return D.meId();const m=D.me();return m?m.id:'me'};
const isWear=k=>!!WEAR[k],isTool=k=>!!TOOL[k],isUnique=k=>isWear(k)||isTool(k);
const islandById=id=>(typeof islands!=='undefined'&&Array.isArray(islands))?islands.find(i=>i&&i.id===id)||null:null;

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
        c.strokeStyle=acc;c.lineWidth=r*.1;
        c.beginPath();c.moveTo(-r*.34,-r*.3);c.lineTo(-r*.34,r*.8);c.moveTo(r*.34,-r*.3);c.lineTo(r*.34,r*.8);c.stroke();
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
  }else if(st==='tee'||st==='long'||st==='jacket'||st==='hoodie'||st==='vest'){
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
      c.globalAlpha=.65;c.fillStyle=light;
      c.fillRect(-r*.6,-r*.1,r*1.2,r*.12);c.fillRect(-r*.6,r*.24,r*1.2,r*.12);c.globalAlpha=1;
    }
  }else if(st==='pants'||st==='shorts'||st==='rolled'){
    const len=st==='shorts'?r*.42:r*.92;
    c.fillStyle=bodyGrad(-r*.6,-r*.8,r*.6,r*.5);
    c.beginPath();c.roundRect(-r*.56,-r*.8,r*1.12,r*.42,r*.12);c.fill();
    c.beginPath();c.roundRect(-r*.54,-r*.44,r*.44,len+r*.44,r*.12);c.fill();
    c.beginPath();c.roundRect(r*.1,-r*.44,r*.44,len+r*.44,r*.12);c.fill();
    c.strokeStyle='rgba(15,20,25,.42)';
    c.beginPath();c.roundRect(-r*.54,-r*.44,r*.44,len+r*.44,r*.12);c.roundRect(r*.1,-r*.44,r*.44,len+r*.44,r*.12);c.stroke();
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
  const known=P&&P.wetOf?P.wetOf(myself(),d.slot,d.s,w&&w.c,w&&w.wet):null;
  return known!=null?known:(w&&w.wet)||0;
}
/* копия цвета вещи с текущей влажностью — для брошенной из инвентаря */
const withWet=c=>c&&WEAR[c.k]?Object.assign({},c,{w:Object.assign({},c.w,{wet:invWet(c.k,c.w)})}):c;
/* полоска: сколько воды в вещи (нет полоски — сухая) */
function wetBar(c,wet,y,half,h){
  if(!(wet>.02))return;
  c.save();
  c.fillStyle='rgba(4,18,30,.85)';c.beginPath();c.roundRect(-half-1,y-1,half*2+2,h+2,(h+2)/2);c.fill();
  c.fillStyle='#4cc3ff';c.beginPath();c.roundRect(-half,y,Math.max(h,half*2*Math.min(1,wet)),h,h/2);c.fill();
  c.restore();
}

/* world=true — предмет в мире: влажность берётся из него самого, полоску рисует drawItem */
function icon(c,k,r,w,world){
  if(CUSTOM[k]){CUSTOM[k].draw(c,k,r,w);return}
  if(TOOL[k]){drawTool(c,k,r);return}
  if(WEAR[k]){
    const amount=world?(w&&w.wet)||0:invWet(k,w),wet=amount>WET_MIN,base=(w&&w.c)||'#c9a45a';
    drawWear(c,k,r,wet?shadeHex(base,-.3):base);
    if(wet&&!world)drawDrop(c,r*.85,-r*.55,r*.42); // на лежащей вещи — только полоска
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
    c.fillStyle='rgba(255,220,205,.24)';
    c.beginPath();c.ellipse(-r*.34,0,r*.14,r*.82,0,0,TAU);c.fill();
  }else if(k==='stone'){
    const sg=c.createLinearGradient(-r,-r*.9,r*1.05,r*.95);
    sg.addColorStop(0,'#b8b5ae');sg.addColorStop(.52,'#7c7a74');sg.addColorStop(1,'#474642');
    c.fillStyle=sg;c.beginPath();
    c.moveTo(-r*1.05,r*.12);c.quadraticCurveTo(-r*.92,-r*.85,-r*.15,-r*.92);
    c.quadraticCurveTo(r*.75,-r*.85,r*1.08,-.1);c.quadraticCurveTo(r*.88,r*.82,.1,r*.88);
    c.quadraticCurveTo(-r*.84,r*.8,-r*1.05,r*.12);c.closePath();c.fill();
    c.strokeStyle='rgba(22,21,19,.72)';c.lineWidth=1.1;c.stroke();
    c.fillStyle='rgba(235,233,225,.28)';
    c.beginPath();c.ellipse(-r*.28,-r*.32,r*.38,r*.2,-.35,0,TAU);c.fill();
  }
  c.restore();
}

function bodyFor(k){
  if(BODY[k])return BODY[k];
  return CONT[k]?{rad:15,mass:2.2}:isUnique(k)?{rad:13,mass:.9}:{rad:12,mass:1};
}
function pickRes(rare){
  const e={};let s=0;
  for(const k in ALLW){
    if(CONT[k]||isUnique(k)||k==='circuit'||k==='net')continue;
    e[k]=ALLW[k]*(rare&&RARE_BOOST.includes(k)?RARE_MULT:1);s+=e[k];
  }
  if(rare){
    // Платы встречаются исключительно в сундуках
    e.circuit=Math.max(6,Math.round(s*.22));
    s+=e.circuit;
  }
  let r=Math.random()*s;for(const k in e){if((r-=e[k])<0)return k}return 'wood';
}
function pick(){
  let s=0;for(const k in ALLW)if(!isUnique(k)&&k!=='circuit'&&k!=='net')s+=ALLW[k];
  let r=Math.random()*s;
  for(const k in ALLW){if(isUnique(k)||k==='circuit'||k==='net')continue;if((r-=ALLW[k])<0)return k}return 'wood';
}
function pickWear(){
  const ks=Object.keys(WEAR).filter(k=>!WEAR[k].diver);
  let s=0;for(const k of ks)s+=WEAR[k].w;let r=Math.random()*s;
  for(const k of ks){if((r-=WEAR[k].w)<0)return k}return ks[0];
}
function wpickD(b,seed,salt){
  let s=0;
  for(const k in b){if(k==='circuit'||k==='net')continue;s+=b[k]}
  if(!(s>0))return 'wood';
  let r=hs(seed,salt)*s;
  for(const k in b){if(k==='circuit'||k==='net')continue;if((r-=b[k])<0)return k}
  return 'wood';
}
function flowTarget(){const v=D.viewport();return Math.max(7,Math.min(22,Math.round(v.w*v.h/30000)))}
function flowInterval(){
  const v=D.viewport(),rs=D.raftSpeed();
  if(!(rs>0))return 999999;
  return Math.max(.9,Math.min(8,((v.w+2*LOOT_AHEAD)/Math.max(8,rs))/flowTarget()));
}
function mkItem(o){
  const b=bodyFor(o.k);
  return Object.assign({id:++IID,k:o.k,n:o.n||1,w:o.w,wx:o.wx,y:o.y,x:o.wx-D.travel(),
    vx:0,vy:0,rad:b.rad,mass:b.mass,hitCd:0,px:null,py:0,td:0,
    r:o.r!=null?o.r:Math.random()*TAU,ph:o.ph!=null?o.ph:Math.random()*TAU,
    hook:false,hb:null,deck:false,rest:false,park:false,deckT:0,age:0,cd:0,fly:0,
    isl:null,ii:0,ioy:0,opt:0,ox:0,oy:0},o.extra||{});
}
function pushItem(wx,y){const k=pick();items.push(mkItem({k,wx,y,w:WEAR[k]?Object.assign(rollWear(k),{wet:(WEAR[k].stats||{}).soak>0?1:0}):undefined}))}
function spawnFlow(){
  if(!catalogReady)return;
  const v=D.viewport();
  pushItem(D.travel()+v.w/2+60+Math.random()*LOOT_AHEAD,D.camY()+(Math.random()*2-1)*(v.h/2+180));
}
function seedFlow(){
  if(!catalogReady){const g=worldGen;whenReady(()=>{if(g===worldGen)seedFlow()});return}
  if(D.net.on()&&!D.net.host())return;
  const v=D.viewport(),n=flowTarget();
  for(let i=0;i<n;i++)pushItem(D.travel()+(Math.random()*2-1)*(v.w/2+200),D.camY()+(Math.random()*2-1)*(v.h/2+120));
  spawnT=flowInterval()*(.4+Math.random()*.6);
}

/* ---------- ОСТРОВА ---------- */
function islandNodes(isl){return 6+Math.floor(hs(isl.seed,3)*7)}
function seedIsland(isl){
  if(!isl||isl._seeded)return;
  if(!catalogReady){const g=worldGen;whenReady(()=>{if(g===worldGen)seedIsland(isl)});return}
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
    /* не кладём лут в деревья и камни */
    if(window.RaftIslands&&window.RaftIslands.freeSpot)({ox,oy}=window.RaftIslands.freeSpot(isl,ox,oy));
    const k=wpickD(bias,isl.seed,50+i);
    items.push(mkItem({k,wx:isl.wx+ox,y:isl.y+oy,w:WEAR[k]?rollWearSeeded(k,sd):undefined,
      r:hs(sd,3.7)*TAU,ph:hs(sd,9.1)*TAU,
      extra:{id,rest:true,isl:isl.id,ii:i,ioy:oy}}));
  }
  D.dirty();
}
function islandMark(it,taken){
  if(it&&it.isl!=null&&D.islandMark)D.islandMark(it.isl,it.ii|0,!!taken);
}
function spawnDropped(c,x,y){
  if(WEAR[c.k]&&(!c.w||c.w.wet==null))c=withWet(c); // бросили в обход dropItem
  const deck=D.raftAt(x,y);
  items.push(mkItem({k:c.k,n:isUnique(c.k)?1:(c.n||1),w:c.w,wx:x+D.travel(),y,
    extra:{deck,cd:deck?0:1.2,park:!deck}}));
  D.splash(x,y);
}
function spitOut(c,x,y,vx,vy){
  const it=mkItem({k:c.k,n:1,w:c.w||(WEAR[c.k]?rollWear(c.k):undefined),wx:x+D.travel(),y,
    extra:{vx:vx||0,vy:vy||0,cd:1.4,fly:.55,spin:(Math.random()-.5)*10}});
  items.push(it);
  if(D.burst)D.burst(x,y,'#dff2fb',6,80,.4);
  D.dirty();return it;
}
function netDrop(k,n,x,y){
  let w;
  if(WEAR[k]){w={c:'#'+((n|0)>>>0).toString(16).padStart(6,'0')};w.c2=shadeHex(w.c,-.3)}
  spawnDropped({k,n:isUnique(k)?1:(n||1),w},x,y);
}
function dropNearPlayer(c,p){
  const t=p||D.me(),a=Math.random()*TAU,d=22+Math.random()*16;
  spawnDropped(c,t.x+Math.cos(a)*d,t.y+Math.sin(a)*d);
}
function dropItemNet(c,src){
  if(!c)return;
  c=withWet(c);
  const me=D.me(),a=Math.random()*TAU,d=Math.sqrt(Math.random())*30;
  const x=me.x+Math.cos(a)*d,y=me.y+Math.sin(a)*d;
  if(D.net.on()&&!D.net.host())D.net.send('act',{a:'idrop',src:src||null,k:c.k,n:c.n||1,w:c.w||null,x:Math.round(x),y:Math.round(y),from:meId()});
  else spawnDropped(c,x,y);
  D.ui();
}
function dropItem(c){
  if(!c)return;
  if(D.net.on()&&!D.net.host()){dropItemNet(c,null);return}
  c=withWet(c);
  const a=Math.random()*TAU,d=Math.sqrt(Math.random())*30,me=D.me();
  spawnDropped(c,me.x+Math.cos(a)*d,me.y+Math.sin(a)*d);D.ui();
}
function requestDrop(i){const c=D.inv.takeAt(i);if(!c)return;dropItemNet(c,{type:'grid',i})}
function snapOf(it){
  return{id:it.id,k:it.k,n:it.n||1,w:it.w,x:it.x,y:it.y,wx:it.wx,
    r:it.r,ph:it.ph,deck:!!it.deck,rest:!!it.rest,isl:it.isl,ii:it.ii|0,ioy:it.ioy||0};
}
function take(it){
  const i=items.indexOf(it);if(i<0)return null;
  const s=snapOf(it);items.splice(i,1);islandMark(it,true);D.dirty();return s;
}
function takeWithId(it){return take(it)}
function takeById(id){const it=items.find(i=>i.id===id);return it?take(it):null}
function restore(s){
  if(!s||s.id==null)return null;
  if(items.some(i=>i.id===s.id))return null;
  const b=bodyFor(s.k),wx=s.wx!=null?s.wx:(s.x||0)+D.travel();
  const it={id:s.id,k:s.k,n:s.n||1,w:s.w,wx,y:s.y||0,x:wx-D.travel(),
    vx:0,vy:0,rad:b.rad,mass:b.mass,hitCd:0,px:null,py:0,td:0,
    r:s.r||0,ph:s.ph||0,hook:false,hb:null,cd:1.2,deck:!!s.deck,rest:!!s.rest,
    park:false,deckT:0,age:0,fly:0,isl:s.isl!=null?s.isl:null,ii:s.ii|0,ioy:s.ioy||0,opt:0,ox:0,oy:0};
  items.push(it);islandMark(it,false);D.dirty();return it;
}
function nearestWear(x,y,r){
  let best=null,bd=r;
  for(const it of items){
    if(it.hook||it.dying>0||!WEAR[it.k])continue;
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
      if(mine)D.toast((TOOL[it.k]?'🛠 ':'🧥 ')+NAME[it.k]+(gift.worn?' — надето':' — в инвентаре'));
      D.fx({x:it.x,y:it.y,t:0,txt:'+'+NAME[it.k]+(mine?'':' · '+(p.name||'Друг'))});
      D.net.send('ev',{k:it.k,x:Math.round(it.x),y:Math.round(it.y),who:p.id,nm:p.name||'',n:1});
      D.ui();return true;
    }
    it.hook=false;it.hb=null;it.rest=false;it.deck=D.raftAt(it.x,it.y);it.park=!it.deck;
    it.cd=2.5;it.wx=it.x+D.travel();it.px=null;
    if(mine)D.toast('Мест нет — '+NAME[it.k]+' остался рядом');
    snd('no',null,1,it.x,it.y);return false;
  }
  if(CONT[it.k]){
    const isChest=it.k==='chest';
    const n=CONT[it.k][0]+(Math.random()*(CONT[it.k][1]-CONT[it.k][0]+1)|0);
    const list=[];for(let i=0;i<n;i++)list.push({k:pickRes(isChest),n:1});
    if(isChest&&list.length){
      if(!list.some(g=>g.k==='circuit')&&Math.random()<.55){
        list[0]={k:'circuit',n:1};
      }
      if(Math.random()<.35){
        const wk=pickWear();list[(Math.random()*list.length)|0]={k:wk,n:1,w:rollWear(wk)};
      }
    }
    const left=D.placePlayer(p.id,list);
    const got={};list.forEach(g=>{if(!left.some(l=>l.k===g.k))got[g.k]=(got[g.k]||0)+1});
    const lost={};left.forEach(g=>lost[g.k]=(lost[g.k]||0)+g.n);
    if(mine)D.toast(NAME[it.k]+': '+(Object.keys(got).map(k=>'+'+got[k]+' '+NAME[k]).join(', ')||'пусто'));
    D.addGot();snd('barrel',null,1,it.x,it.y);if(isChest)snd('up',null,1,it.x,it.y);
    islandMark(it,true);
    D.fx({x:it.x,y:it.y,t:0,txt:(mine?'':(p.name||'Друг')+' · ')+NAME[it.k]});
    D.net.send('ev',{k:it.k,x:Math.round(it.x),y:Math.round(it.y),who:p.id,nm:p.name||'',got});
    const lk=Object.keys(lost);
    if(lk.length){
      for(const k of lk)spawnDropped({k,n:lost[k]},it.x+(Math.random()-.5)*40,it.y+(Math.random()-.5)*40);
      if(mine)D.toast('Не влезло — брошено рядом');
    }
    D.ui();return true;
  }
  const qty=it.n||1;
  const left=D.placePlayer(p.id,[{k:it.k,n:qty,w:it.w}]);
  const placed=qty-(left.length?left[0].n:0);
  if(placed>0){
    D.addGot();snd('pick',it.k,1,it.x,it.y);
    if(mine)D.toast('+'+placed+' '+NAME[it.k]);
    D.fx({x:it.x,y:it.y,t:0,txt:'+'+placed+' '+NAME[it.k]+(mine?'':' · '+(p.name||'Друг'))});
    D.net.send('ev',{k:it.k,x:Math.round(it.x),y:Math.round(it.y),who:p.id,nm:p.name||'',n:placed});
    D.ui();
  }
  if(left.length){
    it.n=left[0].n;it.hook=false;it.hb=null;it.rest=false;it.deck=D.raftAt(it.x,it.y);
    it.park=!it.deck;it.cd=2.5;it.wx=it.x+D.travel();it.px=null;
    if(mine)D.toast('Нет места — '+NAME[it.k]+' остался рядом');
    return false;
  }
  islandMark(it,true);
  return true;
}
function collectById(id,pid){
  const it=items.find(i=>i.id===id);if(!it)return false;
  if(!it.hook||it.hb!==pid)return false;
  const p=D.pById(pid);if(!p)return false;
  const ok=collect(it,p);
  if(ok){const i=items.indexOf(it);if(i>=0)items.splice(i,1);D.dirty()}
  return ok;
}
function hasActiveHook(pid){for(const it of items)if(it.hook&&it.hb===pid)return true;return false}
function hookedFor(pid){for(const it of items)if(it.hook&&it.hb===pid)return it;return null}
function lockHook(){hookLock=true;hookLockT=D.time()}
function applyHook(it,from){
  if(!it||it.hook)return false;if(hasActiveHook(from))return false;
  it.hook=true;it.hb=from;it.deck=false;it.rest=false;it.park=false;it.cd=0;it.deckT=0;it.fly=0;return true;
}
function hookItem(it){
  if(it.hook||it.dying>0)return false;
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
/* dY — поперечный сдвиг мира за кадр: вода и острова едут, палуба стоит */
function simTick(dt,rs,travel,dY){
  const v=D.viewport(),hw=v.w/2+LOOT_BACK,hh=v.h/2+760,cols=raftCols();
  const shift=dY||0,farRight=hw+LOOT_AHEAD+260;
  for(let i=items.length-1;i>=0;i--){
    const it=items[i];it.age+=dt;
    if(it.cd>0)it.cd-=dt;if(it.hitCd>0)it.hitCd-=dt;
    if(WEAR[it.k]&&it.w&&!it.hook&&!(it.fly>0)&&player()&&player().wetStep)
      it.w.wet=player().wetStep(WEAR[it.k].slot,WEAR[it.k].s,it.w.wet||0,!it.deck&&!it.rest,dt);
    if(it.fly>0){
      it.fly-=dt;it.wx+=it.vx*dt;it.y+=it.vy*dt-shift;
      it.vx*=Math.exp(-1.6*dt);it.vy*=Math.exp(-1.6*dt);
      it.r+=(it.spin||0)*dt;it.x=it.wx-travel;
      if(it.fly<=0){D.splash(it.x,it.y);it.vx*=.35;it.vy*=.35;it.rest=D.raftAt(it.x,it.y)}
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
      if(isl)it.y=isl.y+(it.ioy||0); else it.y-=shift;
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
    /* хост и одиночная игра: всё, что оказалось на суше, ложится на землю */
    if(!it.deck&&!it.rest&&!it.hook&&window.RaftIslands&&window.RaftIslands.at(it.x,it.y)){
      it.rest=true;it.park=false;it.vx=0;it.vy=0;
      const home=it.isl!=null?islandById(it.isl):null;
      if(home)it.ioy=it.y-home.y; // иначе вернулся бы на прежнее место
    }
    if(it.deck&&it.deckT>60){
      if(D.burst)D.burst(it.x,it.y,'#dff2fb',5,40,.4);items.splice(i,1);continue;
    }
    if(it.rest){if(it.x<-hw-1600)items.splice(i,1);continue}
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
}
function guestTick(dt,travel){
  const now=D.time?D.time():0,rt=now-LOOT_INTERP,dead=[],me=meId();
  for(const it of items){
    it.age+=dt;
    if(it.dying!=null&&it.dying>0){
      it.dying-=dt;
      if(it.dying<=0){dead.push(it);removedRecent.set(it.id,now);hookLock=false;continue}
    }
    if(it.fly>0){
      it.fly=Math.max(0,it.fly-dt);
      if(it.fly===0&&!it._spl){it._spl=1;if(D.splashLocal)D.splashLocal(it.x,it.y);else if(D.splash)D.splash(it.x,it.y)}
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
    let wx,wy;
    if(it.dying>0){const h=D.me();wx=h.x+travel;wy=h.y}
    else if(it.hook&&it.hb===me){
      const h=D.me();
      const cx0=it.wx!=null?it.wx:bx,cy0=it.y!=null?it.y:by;
      const dx=h.x+travel-cx0,dy=h.y-cy0,d=Math.hypot(dx,dy)||1;
      const sp=D.hookSpFor?D.hookSpFor(it.hb):260,stp=Math.min(d,sp*dt);
      wx=cx0+dx/d*stp;wy=cy0+dy/d*stp;
      it.ox=0;it.oy=0;
      if(d<16){
        it.dying=.22;
        if(D.burst)D.burst(wx-travel,wy,'#dff2fb',5,60,.35);
        if(!it._cs){it._cs=1;if(D.net.on()&&!D.net.host())D.net.send('act',{a:'collect',id:it.id,from:me})}
      }
    }else{
      wx=bx+(it.ox||0);wy=by+(it.oy||0);
      if(it.ox||it.oy){
        const f=Math.exp(-dt*4);it.ox*=f;it.oy*=f;
        if(Math.abs(it.ox)<.3&&Math.abs(it.oy)<.3){it.ox=0;it.oy=0}
      }
    }
    it.wx=wx;it.y=wy;it.x=wx-travel;
    /* всё, что оказалось на суше, ложится на землю, а не качается как в воде */
    if(!it.deck&&!it.rest&&!it.hook&&!(it.fly>0)&&window.RaftIslands&&window.RaftIslands.at(it.x,it.y)){
      it.rest=true;it.park=false;it.vx=0;it.vy=0;
    }
  }
  if(dead.length)items=items.filter(i=>dead.indexOf(i)<0);
}
let trailDY=null;
function trailTick(dt,rs){
  // боковой сдвиг воды за кадр: это движение мира, а не самого предмета
  const cur=(window.Raft&&Raft.driftY)?Raft.driftY():0;
  let side=trailDY==null?0:cur-trailDY;trailDY=cur;
  if(Math.abs(side)>50)side=0; // сброс или рывок синхронизации
  for(const it of items){
    if(it.px==null){it.px=it.x;it.py=it.y;continue}
    const dxr=it.x-it.px,dyr=it.y-it.py;it.px=it.x;it.py=it.y;
    if(it.deck||it.rest)continue;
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
function drawTrail(g){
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
  const solid=it.deck||it.rest,t=D.time(),fly=it.fly>0;
  const fade=it.dying>0?clamp(it.dying/.22,0,1):1;
  const lift=fly?Math.sin(Math.min(1,(0.55-it.fly)/0.55)*Math.PI)*18:0;
  const settleBob=solid&&!fly?Math.sin(t*1.1+it.ph)*.55:0;
  const waterBob=!solid&&!fly?Math.sin(t*1.85+it.ph)*2.2:0;
  const x=D.sx(it.x),y=D.sy(it.y)-lift+settleBob+waterBob;
  const r=CONT[it.k]?17:isUnique(it.k)?15:14;
  const rot=it.r+(fly?0:solid?Math.sin(t*1.1+it.ph)*.012:Math.sin(t*1.35+it.ph)*.055);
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
    g.fillStyle='rgba(3,22,38,.34)';
    g.beginPath();g.ellipse(0,lift+5,r*.86,r*.36,0,0,TAU);g.fill();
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
function drawFloating(g){for(const it of items)if(!it.deck&&!it.rest&&!it.hook)drawItem(g,it)}
function drawDeck(g){for(const it of items)if((it.deck||it.rest)&&!it.hook)drawItem(g,it)}
function drawHooked(g){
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
}
function drawHooks(g){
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
}
function itemAt(px,py,tol){
  const w=D.s2w(px,py),wt=tol/D.zoom();let best=null,bd=wt;
  for(const it of items){
    if(it.hook||it.dying>0)continue;
    const d=Math.hypot(it.x-w.x,it.y-w.y);if(d<bd){bd=d;best=it}
  }
  return best;
}
function packState(){
  return items.slice(0,80).map(it=>[it.id,it.k,Math.round(it.wx),Math.round(it.y),+it.r.toFixed(2),
    it.hook?it.hb:0,it.n||0,(it.deck&&!it.hook)?1:0,wearEnc(it.w),
    Math.round((it.vx||0)*10)/10,Math.round((it.vy||0)*10)/10,
    it.fly>0?Math.round(it.fly*100):0,(it.rest&&!it.hook)?1:0]);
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
    inArr.add(v[0]);
    const wx=v[2],y=v[3],b=bodyFor(v[1]),w=wearDec(v[8]),ih=!!v[5],ib=v[5]||null,
          fly=(v[11]||0)/100,rest=!!v[12];
    const o=old.get(v[0]);
    if(o){
      o.s0wx=o.s1wx;o.s0y=o.s1y;o.s0t=o.s1t;
      o.s1wx=wx;o.s1y=y;o.s1t=st;
      if(!o.hook&&!(o.fly>0)&&!o.rest)o.r=v[4];
      o.n=v[6]||undefined;o.deck=!!v[7]&&!o.hook;o.rest=rest&&!o.hook;
      if(w)o.w=w;
      if(fly>0&&!(o.fly>0))o.fly=fly;
      o.missT=null;
      if(o.opt){
        if(ih&&ib===me){o.opt=0;o.hook=true;o.hb=ib;o.falseN=0;o.ox=0;o.oy=0;hookLock=false}
        else if(ih&&ib!==me){
          o.opt=0;o.hook=ih;o.hb=ib;
          o.ox=(o.wx!=null?o.wx:wx)-wx;o.oy=(o.y!=null?o.y:y)-y;hookLock=false;
        }else{
          o.falseN=(o.falseN||0)+1;
          if(now-(o.optT||0)>1.2&&o.falseN>=3){
            o.opt=0;o.hook=false;o.hb=null;
            o.ox=(o.wx!=null?o.wx:wx)-wx;o.oy=(o.y!=null?o.y:y)-y;hookLock=false;
          }
        }
      }else{
        if(o.hook!==ih||o.hb!==ib){o.ox=(o.wx!=null?o.wx:wx)-wx;o.oy=(o.y!=null?o.y:y)-y}
        o.hook=ih;o.hb=ib;
        if(!ih&&o.dying>0){o.dying=0;o._cs=0}
      }
      next.push(o);
    }else{
      if(ib&&removedRecent.has(v[0])&&now-removedRecent.get(v[0])<1)continue;
      const islId=v[0]>=ISL_ID_BASE?Math.floor((v[0]-ISL_ID_BASE)/100):null;
      const isl=islId!=null?islandById(islId):null;
      next.push({id:v[0],k:v[1],wx,y,x:wx-D.travel(),
        s0wx:wx,s0y:y,s0t:st,s1wx:wx,s1y:y,s1t:st,
        vx:0,vy:0,rad:b.rad,mass:b.mass,hitCd:0,px:null,py:0,td:0,w,
        r:v[4],ph:hs(v[0],5.5)*TAU,hook:ih,hb:ib,n:v[6]||undefined,
        deck:!!v[7]&&!ih,rest:rest&&!ih,
        park:false,deckT:0,age:0,fly,isl:islId,ii:islId!=null?(v[0]-ISL_ID_BASE)%100:0,
        ioy:isl?y-isl.y:0,
        opt:0,ox:0,oy:0,missT:null,_spl:0});
    }
  }
  for(const o of old.values()){
    if(inArr.has(o.id))continue;
    const mineHook=o.hb===me&&(o.opt||o.hook);
    if(mineHook){
      if(o.missT==null)o.missT=now;
      if(now-o.missT<.5){o.s0wx=o.s1wx;o.s0y=o.s1y;o.s0t=o.s1t;o.s1t=st;next.push(o);continue}
      removedRecent.set(o.id,now);hookLock=false;continue;
    }
    if(o.opt)hookLock=false;
  }
  if(hookLock&&now-hookLockT>1.5)hookLock=false;
  if(removedRecent.size>60)removedRecent.clear();
  items=next;
}
function reset(){worldGen++;items=[];lootTrail=[];IID=0;spawnT=1.2;hookLock=false;clockOffL=null;removedRecent.clear()}
function init(d){if(ready)return true;D=d;ready=true;loadCatalogs();return true}

window.RaftLoot={NAME,WEAR,TOOL,icon,
  isCatalogReady:()=>catalogReady,
  loadCatalogs,wearStats,WET_MIN,
  register:(k,def)=>{
    CUSTOM[k]=def;
    if(def&&def.name)NAME[k]=def.name;
    if(def&&def.tool){TOOL[k]={n:(def&&def.name)||k,tool:def.tool};if(!NAME[k])NAME[k]=TOOL[k].n}
    return true;
  },
  init,reset,seedFlow,spawnFlow,seedIsland,islandNodes,
  simTick,guestTick,trailTick,packState,unpackState,
  requestDrop,dropItem,dropItemNet,dropNearPlayer,spawnDropped,spitOut,netDrop,
  collect,collectById,take,takeWithId,takeById,restore,nearestWear,tearInfo,
  itemAt,hookItem,netHook,applyHook,hasActiveHook,hookedFor,lockHook,
  isWear,isTool,isUnique,rollWear,rollWearSeeded,toolOf:k=>TOOL[k]?TOOL[k].tool:null,
  drawTrail,drawFloating,drawDeck,drawHooked,drawHooks,count:()=>items.length};
})();