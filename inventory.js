/* ============================================================
   RIF — ИНВЕНТАРЬ: хотбар + рюкзак-панель (без подложки),
   слоты гардероба, drag&drop и точный подбор цвета кожи по R/G/B.
   window.RaftInv
   • Вещи в рюкзаке и хотбаре — ЦВЕТНЫЕ.
   • Пустой слот гардероба слева — СЕРЫЙ силуэт-подсказка.
   • Надетая вещь в гардеробе — в полном цвете с бирюзовой рамкой.
   ============================================================ */
(function(){
'use strict';
const SLOTS=24,HOT=8,STACK=99,TAU=Math.PI*2;
const EQ=[
 {k:'hat',n:'Голова',ik:'w_hat_cap',ph:'🎩'},
 {k:'top',n:'Верх',ik:'w_top_tee',ph:'🧥'},
 {k:'bottom',n:'Низ',ik:'w_bot_pants',ph:'👖'},
 {k:'shoes',n:'Обувь',ik:'w_shoes_boots',ph:'🥾'},
 {k:'gloves',n:'Руки',ik:'w_gloves_work',ph:'🧤'}
];
const SKINS=['#fde3cf','#f3cfa6','#e2ae82','#c58a58','#94623c','#603d27'];
let D=null,ready=false,open=false;
let slots=new Array(SLOTS).fill(null);
let eq={hat:null,top:null,bottom:null,shoes:null,gloves:null};
let rgb={r:243,g:207,b:166};
let ui=null,drag=null,lastSig='',lastBagSig='';

const isWear=k=>typeof k==='string'&&k.indexOf('w_')===0;
const wearSlot=k=>({hat:'hat',top:'top',bot:'bottom',shoes:'shoes',gloves:'gloves'})[k.split('_')[1]]||null;
const wearStyle=k=>k.split('_').slice(2).join('_');
const nameOf=k=>(D&&D.NAME&&D.NAME[k])||k;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const hex2=n=>clamp(n|0,0,255).toString(16).padStart(2,'0');
const rgbHex=()=>'#'+hex2(rgb.r)+hex2(rgb.g)+hex2(rgb.b);
function parseHex(h){const n=parseInt(h.slice(1),16);return{r:n>>16&255,g:n>>8&255,b:n&255}}

/* ---------------- хранилище ---------------- */
const newArr=()=>new Array(SLOTS).fill(null);
function firstEmpty(bag){for(let i=0;i<bag.length;i++)if(!bag[i])return i;return -1}
function addIn(bag,k,n){
 if(!bag)return n;
 if(isWear(k))return addItem(bag,{k,n:1,w:null});
 let left=n|0;
 for(let i=0;i<bag.length&&left>0;i++){const s=bag[i];
  if(s&&s.k===k&&!s.w&&s.n<STACK){const put=Math.min(STACK-s.n,left);s.n+=put;left-=put}}
 for(let i=0;i<bag.length&&left>0;i++)if(!bag[i]){const put=Math.min(STACK,left);bag[i]={k,n:put};left-=put}
 return left;
}
function addItem(bag,item){
 if(!bag||!item)return 1;
 const i=firstEmpty(bag);if(i<0)return 1;
 bag[i]={k:item.k,n:isWear(item.k)?1:(item.n||1),w:item.w?{c:item.w.c,c2:item.w.c2}:undefined};
 return 0;
}
function countIn(bag,k){let n=0;if(!bag)return 0;for(const s of bag)if(s&&s.k===k&&!s.w)n+=s.n;return n}
function takeIn(bag,k,n){let left=n|0;if(!bag)return 0;
 for(let i=0;i<bag.length&&left>0;i++){const s=bag[i];
  if(s&&s.k===k&&!s.w){const take=Math.min(s.n,left);s.n-=take;left-=take;if(s.n<=0)bag[i]=null}}
 return n-left}
function totalIn(bag){let n=0;if(!bag)return 0;for(const s of bag)if(s)n+=s.n;return n}
function takeAt(i){const s=slots[i];if(!s)return null;slots[i]=null;changed();return{k:s.k,n:s.n,w:s.w}}
function getSlots(){return slots}
function setSlots(arr){
 slots.length=0;
 for(let i=0;i<SLOTS;i++)slots.push(arr&&arr[i]?{k:arr[i].k,n:arr[i].n||1,w:arr[i].w}:null);
 changed();
}
const slotsArray=()=>slots;
const getEquip=()=>JSON.parse(JSON.stringify(eq));
function setEquip(o){
 eq={hat:null,top:null,bottom:null,shoes:null,gloves:null};
 if(o)for(const s of EQ)if(o[s.k]&&o[s.k].k)eq[s.k]={k:o[s.k].k,c:o[s.k].c,c2:o[s.k].c2};
 changed();
}
const getSkin=()=>rgbHex();
function setSkin(h){if(!/^#[0-9a-f]{6}$/i.test(h||''))return;rgb=parseHex(h.toLowerCase());changed();syncRgb()}

/* ---------------- гардероб ---------------- */
const eqItem=s=>eq[s]?{k:eq[s].k,n:1,w:{c:eq[s].c,c2:eq[s].c2}}:null;
function equipFrom(i,quiet){
 const s=slots[i];if(!s||!isWear(s.k))return false;
 const slot=wearSlot(s.k);if(!slot)return false;
 const old=eq[slot];
 eq[slot]={k:s.k,c:(s.w&&s.w.c)||'#c9a45a',c2:s.w&&s.w.c2};
 slots[i]=old?{k:old.k,n:1,w:{c:old.c,c2:old.c2}}:null;
 changed();
 if(!quiet&&D){D.sfx('up');D.toast('Надето: '+nameOf(s.k))}
 return true;
}
function unequipTo(slot,i){
 const cur=eq[slot];if(!cur)return false;
 const target=slots[i];
 if(target&&(!isWear(target.k)||wearSlot(target.k)!==slot)){if(D)D.toast('Этот слот занят другой вещью');return false}
 if(target&&isWear(target.k))eq[slot]={k:target.k,c:(target.w&&target.w.c)||'#c9a45a',c2:target.w&&target.w.c2};
 else eq[slot]=null;
 slots[i]={k:cur.k,n:1,w:{c:cur.c,c2:cur.c2}};
 changed();if(D)D.sfx('pick',cur.k);
 return true;
}
function unequipFirst(slot){
 const cur=eq[slot];if(!cur)return false;
 const i=firstEmpty(slots);
 if(i<0){if(D){D.toast('Рюкзак полон — освободи место');D.sfx('no')}return false}
 eq[slot]=null;slots[i]={k:cur.k,n:1,w:{c:cur.c,c2:cur.c2}};
 changed();if(D){D.sfx('pick',cur.k);D.toast('Снято: '+nameOf(cur.k))}
 return true;
}
function dropEquip(slot){
 const cur=eq[slot];if(!cur)return null;
 eq[slot]=null;changed();
 return{k:cur.k,n:1,w:{c:cur.c,c2:cur.c2}};
}
function changed(){lastSig='';lastBagSig='';render();if(D&&D.onChanged)D.onChanged()}

/* ---------------- стили ---------------- */
function injectStyle(){
 if(document.getElementById('invStyle'))return;
 const st=document.createElement('style');st.id='invStyle';
 st.textContent=`
:root{--invH:64px}
#hotbar canvas,#bagModal canvas,#dragGhost canvas{position:static!important;inset:auto!important;margin:0!important;padding:0!important;flex:0 0 auto;border:0}
.ivSlot canvas{width:34px!important;height:34px!important}
#dragGhost canvas{width:36px!important;height:36px!important}
#hotbar{position:fixed;left:50%;bottom:calc(8px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);
 z-index:12;display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:16px;
 background:linear-gradient(150deg,rgba(255,255,255,.60),rgba(255,255,255,.26));
 border:1px solid rgba(255,255,255,.6);box-shadow:0 12px 34px rgba(0,20,40,.28),inset 0 1px 0 rgba(255,255,255,.7);
 backdrop-filter:blur(16px) saturate(180%);-webkit-backdrop-filter:blur(16px) saturate(180%);max-width:calc(100vw - 16px)}
@media (prefers-color-scheme:dark){#hotbar{background:linear-gradient(150deg,rgba(18,46,64,.66),rgba(9,28,42,.5));border-color:rgba(255,255,255,.24)}}
.hbSlots{display:flex;gap:5px;overflow-x:auto;scrollbar-width:thin;scrollbar-color:#e0922f rgba(255,255,255,.18)}
.hbSlots::-webkit-scrollbar{height:6px}
.hbSlots::-webkit-scrollbar-track{background:rgba(255,255,255,.18);border-radius:3px}
.hbSlots::-webkit-scrollbar-thumb{background:linear-gradient(90deg,#ffc46b,#e0922f);border-radius:3px}
.ivSlot{position:relative;width:44px;height:44px;min-width:44px;border-radius:12px;cursor:grab;padding:0;
 border:1px solid rgba(255,255,255,.5);background:rgba(255,255,255,.28);color:inherit;overflow:hidden;
 display:flex;align-items:center;justify-content:center;transition:transform .1s,border-color .14s,background .14s;touch-action:none}
.ivSlot:hover{border-color:#ffc46b;background:rgba(255,196,107,.24)}
.ivSlot:active{transform:scale(.95)}
.ivSlot.full{background:linear-gradient(150deg,rgba(255,255,255,.5),rgba(255,214,160,.24));border-color:rgba(255,196,107,.55)}
.ivSlot.wear.full{border-color:rgba(95,208,200,.7);background:linear-gradient(150deg,rgba(255,255,255,.45),rgba(95,208,200,.22))}
.ivSlot.eqSlot{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.22);border-style:dashed}
.ivSlot.eqSlot.full{border-style:solid;border-color:rgba(95,208,200,.85);
 background:linear-gradient(150deg,rgba(255,255,255,.42),rgba(95,208,200,.26));box-shadow:0 0 0 1px rgba(95,208,200,.22),0 4px 12px rgba(0,40,50,.25)}
.ivSlot.ghost canvas{opacity:.34}
.ivSlot canvas{pointer-events:none;display:block}
.ivN{position:absolute;right:3px;bottom:2px;font:700 10px system-ui;color:#2a1602;background:linear-gradient(135deg,#ffd28a,#e0922f);
 border-radius:8px;padding:0 4px;pointer-events:none;box-shadow:0 1px 3px rgba(0,20,40,.35)}
.ivPh{font-size:17px;opacity:.28;filter:grayscale(1);pointer-events:none;line-height:1}
.ivSlot.hot{border-color:#5fd0c8;box-shadow:0 0 0 2px rgba(95,208,200,.45)}
#bagBtn{width:44px;height:44px;min-width:44px;border-radius:13px;font-size:19px;cursor:pointer;
 border:1px solid rgba(255,255,255,.55);background:linear-gradient(135deg,#ffdca6,#e0922f);color:#2a1602;
 display:flex;align-items:center;justify-content:center;box-shadow:0 6px 16px rgba(120,70,10,.3)}
#bagBtn:active{transform:scale(.94)}
#bagBtn.on{background:linear-gradient(135deg,#8fe0ff,#2fa8e0);color:#04283c}
#bagModal{position:fixed;left:50%;bottom:calc(var(--invH) + 14px + env(safe-area-inset-bottom,0px));
 transform:translateX(-50%);width:min(720px,calc(100vw - 16px));z-index:13;display:none;pointer-events:none;background:none}
#bagModal.open{display:block}
.bagPanel{pointer-events:auto;max-height:min(58dvh,440px);display:flex;flex-direction:column;overflow:hidden;border-radius:18px;
 background:linear-gradient(158deg,rgba(19,58,84,.93),rgba(7,28,45,.95) 55%,rgba(11,44,66,.93));color:#f2fbff;
 border:1px solid rgba(255,255,255,.22);box-shadow:0 20px 50px rgba(0,10,22,.5),inset 0 1px 0 rgba(255,255,255,.16);
 backdrop-filter:blur(14px) saturate(170%);-webkit-backdrop-filter:blur(14px) saturate(170%)}
.bagHead{display:flex;align-items:center;gap:8px;padding:9px 12px;border-bottom:1px solid rgba(255,255,255,.16);flex:0 0 auto}
.bagHead h3{margin:0;font-size:14px;flex:1}
.bagHead .cnt{font-size:10.5px;color:#cfe4ef;border:1px solid rgba(255,255,255,.24);border-radius:20px;padding:2px 8px}
.bagHead button{width:28px;height:28px;border-radius:9px;border:1px solid rgba(255,255,255,.26);background:rgba(255,255,255,.14);color:#fff;cursor:pointer;font-size:13px;line-height:1}
.bagBody{display:flex;gap:10px;padding:10px;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#e0922f rgba(255,255,255,.12)}
.bagBody::-webkit-scrollbar{width:9px}
.bagBody::-webkit-scrollbar-track{background:rgba(255,255,255,.1);border-radius:5px}
.bagBody::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#ffc46b,#e0922f);border-radius:5px;border:1px solid rgba(255,255,255,.2)}
.bagBody::-webkit-scrollbar-thumb:hover{background:#ffc46b}
.eqCol{flex:0 0 190px;display:flex;flex-direction:column;gap:7px}
.eqCol h5,.gridCol h5{margin:0 0 2px;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:#9fd8e8}
.eqList{display:flex;flex-direction:column;gap:5px}
.eqRow{display:flex;align-items:center;gap:7px}
.eqRow .lb{font-size:10px;color:#cfe4ef;flex:1;min-width:0}
.eqRow .lb b{display:block;color:#fff;font-size:10.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.eqSlot{width:42px;height:42px;min-width:42px}
.skinBox{border:1px solid rgba(255,255,255,.18);border-radius:12px;padding:9px;background:linear-gradient(160deg,rgba(255,255,255,.1),rgba(255,255,255,.03))}
.rgbRow{display:flex;align-items:center;gap:7px;margin-top:5px}
.rgbRow .ch{width:14px;font:800 11px ui-monospace,monospace;text-align:center}
.rgbRow .ch.r{color:#ff8a7a}.rgbRow .ch.g{color:#8ff0bb}.rgbRow .ch.b{color:#8fd0ff}
.rgbRow .num{width:30px;text-align:right;font:600 10.5px ui-monospace,monospace;color:#e6f3fa}
.rgb{flex:1;min-width:0;height:18px;-webkit-appearance:none;appearance:none;background:transparent;cursor:pointer;margin:0}
.rgb::-webkit-slider-runnable-track{height:7px;border-radius:4px;background:linear-gradient(90deg,var(--g0),var(--g1));
 border:1px solid rgba(255,255,255,.22);box-shadow:inset 0 1px 2px rgba(0,0,0,.35)}
.rgb::-webkit-slider-thumb{-webkit-appearance:none;width:15px;height:15px;margin-top:-5px;border-radius:50%;
 background:#fff;border:2px solid var(--tc);box-shadow:0 2px 5px rgba(0,10,22,.5)}
.rgb::-moz-range-track{height:7px;border-radius:4px;background:linear-gradient(90deg,var(--g0),var(--g1));border:1px solid rgba(255,255,255,.22)}
.rgb::-moz-range-thumb{width:13px;height:13px;border-radius:50%;background:#fff;border:2px solid var(--tc);box-shadow:0 2px 5px rgba(0,10,22,.5)}
.rgb.r{--tc:#d9483c}.rgb.g{--tc:#2f8f5b}.rgb.b{--tc:#2fa8e0}
.skinRow{display:flex;align-items:center;gap:7px;margin-top:8px;font:600 11px ui-monospace,monospace;color:#e6f3fa}
.skinPrev{width:26px;height:26px;border-radius:8px;border:1px solid rgba(255,255,255,.45);box-shadow:inset 0 1px 3px rgba(0,0,0,.3)}
.skinPresets{display:flex;gap:4px;margin-top:7px;flex-wrap:wrap}
.skinPresets button{width:20px;height:20px;border-radius:6px;border:1px solid rgba(255,255,255,.35);cursor:pointer;padding:0}
.skinPresets button:hover{transform:scale(1.12)}
.gridCol{flex:1;min-width:0;display:flex;flex-direction:column;gap:7px}
.bagGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:5px}
.bagGrid .ivSlot{width:100%;min-width:0;height:44px}
.dropZone{border:1px dashed rgba(255,138,122,.6);border-radius:11px;padding:8px;text-align:center;
 font-size:10.5px;color:#ffd9d3;background:rgba(217,72,60,.14)}
.dropZone.hot{background:rgba(217,72,60,.3);border-color:#ff8a7a}
.bagHint{font-size:10px;color:#bcd8e6;line-height:1.4}
#dragGhost{position:fixed;z-index:80;pointer-events:none;display:none;width:44px;height:44px;border-radius:12px;
 align-items:center;justify-content:center;background:linear-gradient(150deg,rgba(255,255,255,.85),rgba(255,214,160,.6));
 border:1px solid #ffc46b;box-shadow:0 12px 26px rgba(0,20,40,.5);transform:translate(-50%,-50%) rotate(-4deg)}
#dragGhost.on{display:flex}
@media (max-width:720px){
 #bagModal{width:calc(100vw - 12px)}
 .bagPanel{max-height:min(64dvh,440px)}
 .bagBody{flex-direction:column;gap:8px}
 .eqCol{flex:0 0 auto}
 .eqList{flex-direction:row;overflow-x:auto;padding-bottom:3px;scrollbar-width:thin;scrollbar-color:#e0922f rgba(255,255,255,.14)}
 .eqList::-webkit-scrollbar{height:6px}
 .eqList::-webkit-scrollbar-track{background:rgba(255,255,255,.14);border-radius:3px}
 .eqList::-webkit-scrollbar-thumb{background:linear-gradient(90deg,#ffc46b,#e0922f);border-radius:3px}
 .eqRow{flex-direction:column;gap:2px;min-width:56px}
 .eqRow .lb{font-size:9px;text-align:center}
 .eqRow .lb b{display:none}
 .bagHint{display:none}
}
@media (max-width:420px){.ivSlot{width:40px;height:40px;min-width:40px}.ivSlot canvas{width:30px!important;height:30px!important}#bagBtn{width:40px;height:40px}}
`;
 document.head.appendChild(st);
}

/* ---------------- слоты ---------------- */
function grayify(cv){
 const c=cv.getContext('2d'),im=c.getImageData(0,0,cv.width,cv.height),d=im.data;
 for(let i=0;i<d.length;i+=4){
  if(!d[i+3])continue;
  const y=d[i]*.299+d[i+1]*.587+d[i+2]*.114;
  const v=Math.min(255,y*.8+40);
  d[i]=d[i+1]=d[i+2]=v;
 }
 c.putImageData(im,0,0);
}
function mkIcon(k,w,size){
 const cv=document.createElement('canvas');cv.width=cv.height=size||34;
 const c=cv.getContext('2d');c.translate(cv.width/2,cv.height/2);
 if(D&&D.icon)D.icon(c,k,(size||34)/2-5,w);
 return cv;
}
/* item → цветная иконка; пусто в гардеробе → серый силуэт-подсказка */
function paintSlot(b,item,eqDef){
 b.textContent='';
 b.classList.remove('ghost');
 if(item){
  b.appendChild(mkIcon(item.k,item.w,34));
  if(item.n>1){const s=document.createElement('span');s.className='ivN';s.textContent=item.n;b.appendChild(s)}
  return;
 }
 if(!eqDef)return;
 if(D&&D.icon){
  const cv=mkIcon(eqDef.ik,{c:'#9aa7b2'},34);
  grayify(cv);b.appendChild(cv);
 }else{
  const s=document.createElement('span');s.className='ivPh';s.textContent=eqDef.ph;b.appendChild(s);
 }
 b.classList.add('ghost');
}
function sig(){
 let s=rgbHex()+'|';
 for(const e of EQ)s+=(eq[e.k]?eq[e.k].k+eq[e.k].c:'-')+',';
 s+='|';
 for(const it of slots)s+=(it?it.k+':'+it.n+':'+((it.w&&it.w.c)||''):'-')+',';
 return s;
}
function syncRgb(){
 if(!ui)return;
 const R=rgb.r,G=rgb.g,B=rgb.b;
 ui.r.value=R;ui.g.value=G;ui.b.value=B;
 ui.rn.textContent=R;ui.gn.textContent=G;ui.bn.textContent=B;
 ui.r.style.setProperty('--g0','rgb(0,'+G+','+B+')');ui.r.style.setProperty('--g1','rgb(255,'+G+','+B+')');
 ui.g.style.setProperty('--g0','rgb('+R+',0,'+B+')');ui.g.style.setProperty('--g1','rgb('+R+',255,'+B+')');
 ui.b.style.setProperty('--g0','rgb('+R+','+G+',0)');ui.b.style.setProperty('--g1','rgb('+R+','+G+',255)');
 ui.hex.textContent=rgbHex().toUpperCase();
 ui.prev.style.background=rgbHex();
}
function render(){
 if(!ui)return;
 const s=sig();
 if(s!==lastSig){
  lastSig=s;
  ui.hot.forEach((b,i)=>{
   const it=slots[i];
   b.className='ivSlot'+(it?' full':'')+(it&&isWear(it.k)?' wear':'');
   paintSlot(b,it,null);
   b.title=it?nameOf(it.k)+(it.n>1?' ×'+it.n:''):'';
  });
 }
 if(open&&s!==lastBagSig){
  lastBagSig=s;
  ui.grid.forEach((b,i)=>{
   const it=slots[i];
   b.className='ivSlot'+(it?' full':'')+(it&&isWear(it.k)?' wear':'');
   paintSlot(b,it,null);
   b.title=it?nameOf(it.k)+(isWear(it.k)?' — перетащи в слот слева, чтобы надеть':''):'';
  });
  for(const e of EQ){
   const b=ui.eq[e.k];if(!b)continue;
   const it=eqItem(e.k);
   b.className='ivSlot eqSlot'+(it?' full':'');
   paintSlot(b,it,e);
   b.title=it?nameOf(it.k)+' — надето':'Пусто: '+e.n;
   const lb=ui.eqLb[e.k];if(lb)lb.textContent=it?nameOf(it.k):'—';
  }
  ui.cnt.textContent=slots.filter(Boolean).length+' / '+SLOTS;
  syncRgb();
 }
}

/* ---------------- drag & drop ---------------- */
function itemOf(src){return src.type==='grid'?slots[src.i]:eqItem(src.slot)}
function ghostShow(item,x,y){
 let g=document.getElementById('dragGhost');
 if(!g){g=document.createElement('div');g.id='dragGhost';document.body.appendChild(g)}
 g.textContent='';
 g.appendChild(mkIcon(item.k,item.w,36));
 g.classList.add('on');g.style.left=x+'px';g.style.top=y+'px';
 return g;
}
function clearHot(){document.querySelectorAll('.ivSlot.hot,.dropZone.hot').forEach(e=>e.classList.remove('hot'))}
function targetAt(x,y){
 const el=document.elementFromPoint(x,y);
 if(!el)return{type:'world'};
 const t=el.closest?el.closest('[data-drop]'):null;
 if(t){
  if(t.dataset.drop==='grid')return{type:'grid',i:+t.dataset.i,el:t};
  if(t.dataset.drop==='eq')return{type:'eq',slot:t.dataset.slot,el:t};
  return{type:'world',el:t};
 }
 return (el.closest&&el.closest('.bagPanel'))?{type:'none'}:{type:'world'};
}
function beginDrag(e,src){
 const item=itemOf(src);if(!item)return;
 drag={src,item,x0:e.clientX,y0:e.clientY,moved:false,g:null};
 e.preventDefault();e.stopPropagation();
}
function moveDrag(e){
 if(!drag)return;
 if(!drag.moved&&Math.hypot(e.clientX-drag.x0,e.clientY-drag.y0)>7){drag.moved=true;drag.g=ghostShow(drag.item,e.clientX,e.clientY)}
 if(drag.moved){
  drag.g.style.left=e.clientX+'px';drag.g.style.top=e.clientY+'px';
  clearHot();
  const t=targetAt(e.clientX,e.clientY);
  if(t.el&&(t.type==='grid'||t.type==='eq'))t.el.classList.add('hot');
  else if(t.type==='world'&&open&&ui.zone)ui.zone.classList.add('hot');
 }
}
function endDrag(e){
 if(!drag)return;
 const d=drag;drag=null;clearHot();
 if(d.g)d.g.classList.remove('on');
 if(!d.moved){
  if(d.src.type==='grid')equipFrom(d.src.i);
  else unequipFirst(d.src.slot);
  return;
 }
 const t=targetAt(e.clientX,e.clientY);
 if(t.type==='none')return;
 if(t.type==='world'){
  if(d.src.type==='grid'){if(D)D.requestDrop(d.src.i)}
  else{const it=dropEquip(d.src.slot);if(it&&D&&D.dropItem)D.dropItem(it)}
  return;
 }
 if(t.type==='grid'){
  if(d.src.type==='grid'){
   const a=d.src.i,b=t.i;if(a===b)return;
   const A=slots[a],B=slots[b];
   if(A&&B&&A.k===B.k&&!A.w&&!B.w){
    const put=Math.min(STACK-B.n,A.n);B.n+=put;A.n-=put;if(A.n<=0)slots[a]=null;
   }else{slots[a]=B;slots[b]=A}
   changed();if(D)D.sfx('pick','cloth');
  }else unequipTo(d.src.slot,t.i);
  return;
 }
 if(t.type==='eq'){
  if(d.src.type==='grid'){
   const it=slots[d.src.i];
   if(!it||!isWear(it.k)||wearSlot(it.k)!==t.slot){if(D){D.toast('Эта вещь не подходит к слоту');D.sfx('no')}return}
   equipFrom(d.src.i);
  }else if(d.src.slot!==t.slot){if(D){D.toast('Перетащи в рюкзак, чтобы снять');D.sfx('no')}}
 }
}

/* ---------------- UI ---------------- */
function build(){
 injectStyle();
 const bar=document.createElement('div');bar.id='hotbar';
 const hs=document.createElement('div');hs.className='hbSlots';
 const hot=[];
 for(let i=0;i<HOT;i++){
  const b=document.createElement('button');b.type='button';b.className='ivSlot';
  b.dataset.drop='grid';b.dataset.i=i;
  b.addEventListener('pointerdown',e=>beginDrag(e,{type:'grid',i}));
  hs.appendChild(b);hot.push(b);
 }
 const bag=document.createElement('button');bag.id='bagBtn';bag.type='button';bag.textContent='🎒';bag.title='Рюкзак и гардероб (B)';
 bar.appendChild(hs);bar.appendChild(bag);document.body.appendChild(bar);

 const wrap=document.createElement('div');wrap.id='bagModal';
 const panel=document.createElement('div');panel.className='bagPanel';
 panel.innerHTML=
  '<div class="bagHead"><h3>🎒 Рюкзак и гардероб</h3><span class="cnt" id="ivCnt">0 / '+SLOTS+'</span><button type="button" id="ivClose" aria-label="Закрыть">✕</button></div>'+
  '<div class="bagBody">'+
   '<aside class="eqCol"><h5>Надето</h5><div class="eqList" id="ivEq"></div>'+
    '<div class="skinBox"><h5 style="width:100%">Цвет кожи · RGB</h5>'+
     '<div class="rgbRow"><span class="ch r">R</span><input class="rgb r" id="ivR" type="range" min="0" max="255" value="243" aria-label="Красный канал"><span class="num" id="ivRn">243</span></div>'+
     '<div class="rgbRow"><span class="ch g">G</span><input class="rgb g" id="ivG" type="range" min="0" max="255" value="207" aria-label="Зелёный канал"><span class="num" id="ivGn">207</span></div>'+
     '<div class="rgbRow"><span class="ch b">B</span><input class="rgb b" id="ivB" type="range" min="0" max="255" value="166" aria-label="Синий канал"><span class="num" id="ivBn">166</span></div>'+
     '<div class="skinRow"><span class="skinPrev" id="ivPrev"></span><span id="ivHex">#F3CFA6</span></div>'+
     '<div class="skinPresets" id="ivPre"></div></div>'+
   '</aside>'+
   '<section class="gridCol"><h5>Рюкзак</h5><div class="bagGrid" id="ivGrid"></div>'+
    '<div class="dropZone" id="ivZone" data-drop="world">🗑 Перетащи сюда или на воду, чтобы выбросить</div>'+
    '<div class="bagHint">Серый слот слева — ничего не надето. Перетащи вещь в него или кликни по вещи, чтобы надеть. Без штанов останешься в плавках, без верха — с голым торсом, без обуви — босиком, и шаги по доскам станут мягкими шлепками.</div>'+
   '</section>'+
  '</div>';
 wrap.appendChild(panel);document.body.appendChild(wrap);

 const eqList=panel.querySelector('#ivEq'),eqBtns={},eqLb={};
 for(const e of EQ){
  const row=document.createElement('div');row.className='eqRow';
  const b=document.createElement('button');b.type='button';b.className='ivSlot eqSlot';
  b.dataset.drop='eq';b.dataset.slot=e.k;
  b.addEventListener('pointerdown',ev=>beginDrag(ev,{type:'eq',slot:e.k}));
  const lb=document.createElement('div');lb.className='lb';lb.innerHTML=e.n+'<b>—</b>';
  row.appendChild(b);row.appendChild(lb);eqList.appendChild(row);
  eqBtns[e.k]=b;eqLb[e.k]=lb.querySelector('b');
 }
 const gridEl=panel.querySelector('#ivGrid'),grid=[];
 for(let i=0;i<SLOTS;i++){
  const b=document.createElement('button');b.type='button';b.className='ivSlot';
  b.dataset.drop='grid';b.dataset.i=i;
  b.addEventListener('pointerdown',e=>beginDrag(e,{type:'grid',i}));
  gridEl.appendChild(b);grid.push(b);
 }
 const pre=panel.querySelector('#ivPre');
 SKINS.forEach(c=>{const b=document.createElement('button');b.type='button';b.style.background=c;b.title=c;
  b.onclick=()=>{setSkin(c);if(D)D.sfx('up')};pre.appendChild(b)});

 ui={bar,hot,bag,wrap,panel,grid,eq:eqBtns,eqLb,
  cnt:panel.querySelector('#ivCnt'),hex:panel.querySelector('#ivHex'),prev:panel.querySelector('#ivPrev'),
  zone:panel.querySelector('#ivZone'),
  r:panel.querySelector('#ivR'),g:panel.querySelector('#ivG'),b:panel.querySelector('#ivB'),
  rn:panel.querySelector('#ivRn'),gn:panel.querySelector('#ivGn'),bn:panel.querySelector('#ivBn')};
 const onRgb=()=>{
  rgb={r:clamp(parseInt(ui.r.value,10)||0,0,255),g:clamp(parseInt(ui.g.value,10)||0,0,255),b:clamp(parseInt(ui.b.value,10)||0,0,255)};
  syncRgb();changed();
 };
 ui.r.oninput=onRgb;ui.g.oninput=onRgb;ui.b.oninput=onRgb;
 bag.onclick=()=>toggle();
 panel.querySelector('#ivClose').onclick=()=>toggle(false);
 document.addEventListener('pointermove',moveDrag,{passive:true});
 document.addEventListener('pointerup',endDrag);
 document.addEventListener('pointercancel',()=>{if(drag){if(drag.g)drag.g.classList.remove('on');drag=null;clearHot()}});
 addEventListener('keydown',e=>{
  if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
  if(e.code==='Escape'&&open)toggle(false);
  if(e.code==='KeyB'&&!e.ctrlKey&&!e.metaKey)toggle();
 });
 syncRgb();render();
}
function toggle(v){
 open=(v==null)?!open:!!v;
 if(!ui)return;
 ui.wrap.classList.toggle('open',open);
 ui.bag.classList.toggle('on',open);
 if(open){lastBagSig='';render();syncRgb()}
}

/* ---------------- API ---------------- */
function init(d){if(ready)return true;D=d;ready=true;build();return true}
window.RaftInv={
 init,isReady:()=>ready,size:()=>SLOTS,newArr,slotsArray,getSlots,setSlots,
 addIn,addItem,countIn,takeIn,totalIn,takeAt,render,
 getEquip,setEquip,getSkin,setSkin,equipFrom,unequipFirst,dropEquip,
 isWear,wearSlot,wearStyle,open:()=>toggle(true),close:()=>toggle(false),toggle
};
})();