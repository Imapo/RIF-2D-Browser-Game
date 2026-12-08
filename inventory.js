/* ============================================================
   RIF — ИНВЕНТАРЬ: пояс (1–5 + колесо), рюкзак-окно, гардероб.
   window.RaftInv
   • СЕТЬ: пользовательские операции (перенос/надеть/снять) шлют
     D.netMut({a:'imove',src,dst}) — хост применяет к записям
     владельца; зеркало sy возвращает результат всем.
   • setEquip мутирует объект in-place (живая ссылка WORNS[me]).
   • peekAt/peekSrc — прочитать предмет БЕЗ удаления (для актов).
   ============================================================ */
(function(){
'use strict';
const SLOTS=24,BELT=5,STACK=99,GK='rif_bag_geom';
const EQ=[{k:'hat',n:'Голова',ik:'w_hat_cap'},{k:'top',n:'Верх',ik:'w_top_tee'},
{k:'bottom',n:'Низ',ik:'w_bot_pants'},{k:'shoes',n:'Обувь',ik:'w_shoes_boots'},{k:'gloves',n:'Руки',ik:'w_gloves_work'}];
const SKINS=['#fde3cf','#f3cfa6','#e2ae82','#c58a58','#94623c','#603d27'];
let D=null,ready=false,open=false;
let slots=new Array(SLOTS).fill(null),belt=new Array(BELT).fill(null),sel=0;
let eq={hat:null,top:null,bottom:null,shoes:null,gloves:null},rgb={r:243,g:207,b:166};
let ui=null,drag=null,winDrag=null,lastSig='',lastBagSig='',near=[],geom=null;
const isWear=k=>!!(D&&D.isWear&&D.isWear(k)),isTool=k=>!!(D&&D.isTool&&D.isTool(k));
const isUniq=k=>isWear(k)||isTool(k);
const wearSlot=k=>({hat:'hat',top:'top',bot:'bottom',shoes:'shoes',gloves:'gloves'})[k.split('_')[1]]||null;
const nameOf=k=>(D&&D.NAME&&D.NAME[k])||k;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const hex2=n=>clamp(n|0,0,255).toString(16).padStart(2,'0');
const rgbHex=()=>'#'+hex2(rgb.r)+hex2(rgb.g)+hex2(rgb.b);
function parseHex(h){const n=parseInt(h.slice(1),16);return{r:n>>16&255,g:n>>8&255,b:n&255}}
const newArr=()=>new Array(SLOTS).fill(null);
function firstEmpty(b){for(let i=0;i<b.length;i++)if(!b[i])return i;return -1}
const mkItem=it=>({k:it.k,n:isUniq(it.k)?1:(it.n||1),w:it.w?{c:it.w.c,c2:it.w.c2}:undefined});
const beltFree=()=>firstEmpty(belt),bagFree=()=>firstEmpty(slots);
function countIn(bag,k){let n=0;if(!bag)return 0;for(const s of bag)if(s&&s.k===k&&!s.w)n+=s.n;return n}
function countBelt(k){return countIn(belt,k)}
function countAll(k){return countIn(slots,k)+countIn(belt,k)}
function takeIn(bag,k,n){let left=n|0;if(!bag)return 0;
for(let i=0;i<bag.length&&left>0;i++){const s=bag[i];
if(s&&s.k===k&&!s.w){const t=Math.min(s.n,left);s.n-=t;left-=t;if(s.n<=0)bag[i]=null}}
return n-left}
function takeBeltRes(k,n){const got=takeIn(belt,k,n);changed();return got}
function takeAll(k,n){const a=takeIn(slots,k,n);if(a<n)takeIn(belt,k,n-a);changed();return n}
function addIn(bag,k,n){if(!bag)return n;
if(isUniq(k))return addItem(bag,{k,n:1,w:null});
let left=n|0;
for(let i=0;i<bag.length&&left>0;i++){const s=bag[i];if(s&&s.k===k&&!s.w&&s.n<STACK){const p=Math.min(STACK-s.n,left);s.n+=p;left-=p}}
for(let i=0;i<bag.length&&left>0;i++)if(!bag[i]){const p=Math.min(STACK,left);bag[i]={k,n:p};left-=p}
return left}
function addItem(bag,it){if(!bag||!it)return 1;const i=firstEmpty(bag);if(i<0)return 1;bag[i]=mkItem(it);return 0}
function addAny(it){
if(!it)return it.n||1;
if(isUniq(it.k)){
let i=firstEmpty(belt);if(i>=0){belt[i]=mkItem(it);changed();return 0}
i=firstEmpty(slots);if(i>=0){slots[i]=mkItem(it);changed();return 0}
return 1}
let left=it.n||1;
for(const arr of[belt,slots])for(let i=0;i<arr.length&&left>0;i++){const s=arr[i];
if(s&&s.k===it.k&&!s.w&&s.n<STACK){const p=Math.min(STACK-s.n,left);s.n+=p;left-=p}}
for(let i=0;i<belt.length&&left>0;i++)if(!belt[i]){const p=Math.min(STACK,left);belt[i]={k:it.k,n:p};left-=p}
for(let i=0;i<slots.length&&left>0;i++)if(!slots[i]){const p=Math.min(STACK,left);slots[i]={k:it.k,n:p};left-=p}
changed();return left}
function putBelt(it){const i=firstEmpty(belt);if(i<0)return false;belt[i]=mkItem(it);sel=i;changed();return true}
function placeNew(it,preferBelt){
if(!it)return false;
if(preferBelt){const i=firstEmpty(belt);if(i>=0){belt[i]=mkItem(it);sel=i;changed();return true}}
const b=firstEmpty(slots);if(b>=0){slots[b]=mkItem(it);changed();return true}
const i=firstEmpty(belt);if(i>=0){belt[i]=mkItem(it);sel=i;changed();return true}
return false}
function takeFrom(src){
if(!src)return null;
if(src.type==='grid')return takeAt(src.i);
if(src.type==='belt')return takeBelt(src.i);
if(src.type==='eq')return dropEquip(src.slot);
return null}
function putBack(it,src){
if(!it)return false;
if(src&&src.type==='grid'&&!slots[src.i]){slots[src.i]=mkItem(it);changed();return true}
if(src&&src.type==='belt'&&!belt[src.i]){belt[src.i]=mkItem(it);changed();return true}
if(src&&src.type==='eq'&&!eq[src.slot]&&isWear(it.k)&&wearSlot(it.k)===src.slot){
eq[src.slot]={k:it.k,c:(it.w&&it.w.c)||'#c9a45a',c2:it.w&&it.w.c2};changed();return true}
return placeNew(it,false)}
function totalIn(bag){let n=0;if(!bag)return 0;for(const s of bag)if(s)n+=s.n;return n}
function takeAt(i){const s=slots[i];if(!s)return null;slots[i]=null;changed();return{k:s.k,n:s.n,w:s.w}}
function takeBelt(i){const s=belt[i];if(!s)return null;belt[i]=null;changed();return{k:s.k,n:s.n,w:s.w}}
function getSlots(){return slots}
function setSlots(a){slots.length=0;for(let i=0;i<SLOTS;i++)slots.push(a&&a[i]?{k:a[i].k,n:a[i].n||1,w:a[i].w}:null);changed()}
const getBelt=()=>belt.map(s=>s?{k:s.k,n:s.n,w:s.w}:null);
function setBelt(a){belt.length=0;for(let i=0;i<BELT;i++)belt.push(a&&a[i]?{k:a[i].k,n:a[i].n||1,w:a[i].w}:null);changed()}
const getSel=()=>sel;
function setSel(i){sel=clamp(i|0,0,BELT-1);changed()}
const selected=()=>belt[sel]||null;
/* прочитать БЕЗ удаления */
function peekAt(i){const s=slots[i];return s?{k:s.k,n:s.n,w:s.w}:null}
function peekSrc(src){if(!src)return null;
 const s=src.type==='grid'?slots[src.i]:src.type==='belt'?belt[src.i]:eqItem(src.slot);
 return s?{k:s.k,n:s.n,w:s.w}:null}
function netMut(desc){if(D&&D.netMut)D.netMut(desc)}
function toBelt(i){const s=slots[i];if(!s)return false;
let t=firstEmpty(belt);if(t<0)t=sel;
const old=belt[t];belt[t]=s;slots[i]=old||null;sel=t;
netMut({a:'imove',src:{type:'grid',i},dst:{type:'belt',i:sel}});
changed();
if(D){D.sfx('up');D.toast('В пояс: '+nameOf(s.k))}return true}
function beltToBag(i){const s=belt[i];if(!s)return false;
const b=firstEmpty(slots);
if(b<0){if(D){D.toast('Рюкзак полон');D.sfx('no')}return false}
slots[b]=s;belt[i]=null;
netMut({a:'imove',src:{type:'belt',i},dst:{type:'grid',i:b}});
changed();
if(D)D.sfx('pick',s.k);return true}
const getEquip=()=>JSON.parse(JSON.stringify(eq));
/* in-place: сохраняет живую ссылку WORNS[me] */
function setEquip(o){for(const e of EQ)eq[e.k]=null;
if(o)for(const e of EQ)if(o[e.k]&&o[e.k].k)eq[e.k]={k:o[e.k].k,c:o[e.k].c,c2:o[e.k].c2};changed()}
const getSkin=()=>rgbHex();
function setSkin(h){if(!/^#[0-9a-f]{6}$/i.test(h||''))return;rgb=parseHex(h.toLowerCase());changed();syncRgb()}
const eqItem=s=>eq[s]?{k:eq[s].k,n:1,w:{c:eq[s].c,c2:eq[s].c2}}:null;
function equipFrom(i){const s=slots[i];if(!s||!isWear(s.k))return false;const slot=wearSlot(s.k);if(!slot)return false;
const old=eq[slot];eq[slot]={k:s.k,c:(s.w&&s.w.c)||'#c9a45a',c2:s.w&&s.w.c2};
slots[i]=old?{k:old.k,n:1,w:{c:old.c,c2:old.c2}}:null;
netMut({a:'imove',src:{type:'grid',i},dst:{type:'eq',slot}});
changed();
if(D){D.sfx('up');D.toast('Надето: '+nameOf(s.k))}return true}
function equipFromBelt(i){const s=belt[i];if(!s||!isWear(s.k))return false;const slot=wearSlot(s.k);if(!slot)return false;
const old=eq[slot];eq[slot]={k:s.k,c:(s.w&&s.w.c)||'#c9a45a',c2:s.w&&s.w.c2};
belt[i]=old?{k:old.k,n:1,w:{c:old.c,c2:old.c2}}:null;
netMut({a:'imove',src:{type:'belt',i},dst:{type:'eq',slot}});
changed();
if(D){D.sfx('up');D.toast('Надето: '+nameOf(s.k))}return true}
function equipFromSrc(src){
if(!src)return false;
if(src.type==='grid')return equipFrom(src.i);
if(src.type==='belt')return equipFromBelt(src.i);
return false}
function unequipTo(slot,i){const cur=eq[slot];if(!cur)return false;const t=slots[i];
if(t&&(!isWear(t.k)||wearSlot(t.k)!==slot)){if(D)D.toast('Слот занят другой вещью');return false}
if(t&&isWear(t.k))eq[slot]={k:t.k,c:(t.w&&t.w.c)||'#c9a45a',c2:t.w&&t.w.c2};else eq[slot]=null;
slots[i]={k:cur.k,n:1,w:{c:cur.c,c2:cur.c2}};
netMut({a:'imove',src:{type:'eq',slot},dst:{type:'grid',i}});
changed();if(D)D.sfx('pick',cur.k);return true}
function unequipToBelt(slot,i){const cur=eq[slot];if(!cur)return false;const t=belt[i];
if(t&&(!isWear(t.k)||wearSlot(t.k)!==slot)){if(D)D.toast('Слот пояса занят другой вещью');return false}
if(t&&isWear(t.k))eq[slot]={k:t.k,c:(t.w&&t.w.c)||'#c9a45a',c2:t.w&&t.w.c2};else eq[slot]=null;
belt[i]={k:cur.k,n:1,w:{c:cur.c,c2:cur.c2}};sel=i;
netMut({a:'imove',src:{type:'eq',slot},dst:{type:'belt',i}});
changed();if(D)D.sfx('pick',cur.k);return true}
function unequipFirst(slot){const cur=eq[slot];if(!cur)return false;const i=firstEmpty(slots);
if(i<0){if(D){D.toast('Рюкзак полон');D.sfx('no')}return false}
eq[slot]=null;slots[i]={k:cur.k,n:1,w:{c:cur.c,c2:cur.c2}};
netMut({a:'imove',src:{type:'eq',slot},dst:{type:'grid',i}});
changed();
if(D){D.sfx('pick',cur.k);D.toast('Снято: '+nameOf(cur.k))}return true}
function dropEquip(slot){const cur=eq[slot];if(!cur)return null;eq[slot]=null;changed();return{k:cur.k,n:1,w:{c:cur.c,c2:cur.c2}}}
function changed(){lastSig='';lastBagSig='';render();if(D&&D.onChanged)D.onChanged()}
function refresh(){changed()}
function setNear(list){near=list||[];if(open)renderNear()}
function injectStyle(){if(document.getElementById('invStyle'))return;
const st=document.createElement('style');st.id='invStyle';
st.textContent=`:root{--invH:66px}#hotbar canvas,#bagModal canvas,#dragGhost canvas{position:static!important;inset:auto!important;margin:0!important;padding:0!important;flex:0 0 auto;border:0}.ivSlot canvas{width:34px!important;height:34px!important}#dragGhost canvas{width:36px!important;height:36px!important}#hotbar{position:fixed;left:50%;bottom:calc(8px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:12;display:flex;align-items:center;gap:7px;padding:6px 9px;border-radius:17px;background:linear-gradient(150deg,rgba(255,255,255,.6),rgba(255,255,255,.26));border:1px solid rgba(255,255,255,.6);box-shadow:0 12px 34px rgba(0,20,40,.28),inset 0 1px 0 rgba(255,255,255,.7);backdrop-filter:blur(16px) saturate(180%);max-width:calc(100vw - 14px)}@media (prefers-color-scheme:dark){#hotbar{background:linear-gradient(150deg,rgba(18,46,64,.68),rgba(9,28,42,.52));border-color:rgba(255,255,255,.24)}}.hbSlots{display:flex;gap:6px}.ivSlot{position:relative;width:46px;height:46px;min-width:46px;border-radius:13px;cursor:grab;padding:0;border:1px solid rgba(255,255,255,.5);background:rgba(255,255,255,.26);color:inherit;overflow:hidden;display:flex;align-items:center;justify-content:center;transition:transform .1s,border-color .14s,background .14s,box-shadow .14s;touch-action:none}.ivSlot:hover{border-color:#ffc46b;background:rgba(255,196,107,.22)}.ivSlot:active{transform:scale(.95)}.ivSlot.full{background:linear-gradient(150deg,rgba(255,255,255,.5),rgba(255,214,160,.24));border-color:rgba(255,196,107,.55)}.ivSlot.wear.full{border-color:rgba(95,208,200,.7);background:linear-gradient(150deg,rgba(255,255,255,.45),rgba(95,208,200,.22))}.ivSlot.belt{border-style:dashed;border-color:rgba(255,255,255,.4)}.ivSlot.belt.full{border-style:solid}.ivSlot.belt.on{border-color:#ffc46b;box-shadow:0 0 0 2px rgba(255,196,107,.55),0 6px 16px rgba(120,70,10,.3);background:linear-gradient(150deg,rgba(255,236,200,.7),rgba(255,196,107,.35))}.ivSlot.eqSlot{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.22);border-style:dashed}.ivSlot.eqSlot.full{border-style:solid;border-color:rgba(95,208,200,.85);background:linear-gradient(150deg,rgba(255,255,255,.42),rgba(95,208,200,.26))}.ivSlot.ghost canvas{opacity:.32}.ivSlot canvas{pointer-events:none;display:block}.ivKey{position:absolute;left:3px;top:2px;font:800 9px ui-monospace,monospace;color:#2a1602;background:rgba(255,214,160,.85);border-radius:5px;padding:0 3px;pointer-events:none}.ivSlot.belt.on .ivKey{background:#e0922f;color:#fff}.ivTool{position:absolute;right:3px;top:2px;font-size:9px;pointer-events:none}.ivN{position:absolute;right:3px;bottom:2px;font:700 10px system-ui;color:#2a1602;background:linear-gradient(135deg,#ffd28a,#e0922f);border-radius:8px;padding:0 4px;pointer-events:none}.ivSlot.hot{border-color:#5fd0c8;box-shadow:0 0 0 2px rgba(95,208,200,.45)}#bagBtn{width:46px;height:46px;min-width:46px;border-radius:14px;font-size:19px;cursor:pointer;border:1px solid rgba(255,255,255,.55);background:linear-gradient(135deg,#ffdca6,#e0922f);color:#2a1602;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 16px rgba(120,70,10,.3)}#bagBtn.on{background:linear-gradient(135deg,#8fe0ff,#2fa8e0);color:#04283c}#bagModal{position:fixed;left:50%;bottom:calc(var(--invH) + 14px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);width:min(760px,calc(100vw - 16px));z-index:13;display:none;pointer-events:none;background:none}#bagModal.open{display:block}.bagPanel{--ivS:1;position:relative;pointer-events:auto;max-height:min(60dvh,460px);display:flex;flex-direction:column;overflow:hidden;border-radius:calc(18px*var(--ivS));background:linear-gradient(158deg,rgba(19,58,84,.94),rgba(7,28,45,.96) 55%,rgba(11,44,66,.94));color:#f2fbff;border:1px solid rgba(255,255,255,.22);box-shadow:0 20px 50px rgba(0,10,22,.5),inset 0 1px 0 rgba(255,255,255,.16);backdrop-filter:blur(14px) saturate(170%)}.bagHead{display:flex;align-items:center;gap:calc(8px*var(--ivS));padding:calc(9px*var(--ivS)) calc(12px*var(--ivS));border-bottom:1px solid rgba(255,255,255,.16);cursor:move;touch-action:none;user-select:none}.bagHead h3{margin:0;font-size:calc(14px*var(--ivS));flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}.bagHead .cnt{font-size:calc(10.5px*var(--ivS));color:#cfe4ef;border:1px solid rgba(255,255,255,.24);border-radius:20px;padding:2px 8px;pointer-events:none}.winCtl{display:flex;align-items:center;gap:3px}.winCtl button,.bagHead .x{width:calc(26px*var(--ivS));height:calc(26px*var(--ivS));min-width:calc(26px*var(--ivS));border-radius:8px;border:1px solid rgba(255,255,255,.26);background:rgba(255,255,255,.14);color:#fff;cursor:pointer;font-size:calc(13px*var(--ivS));line-height:1;display:flex;align-items:center;justify-content:center;padding:0}.winCtl button:hover,.bagHead .x:hover{background:rgba(255,196,107,.28);border-color:rgba(255,196,107,.6)}.winCtl .sv{font:700 calc(10px*var(--ivS)) ui-monospace,monospace;color:#cfe4ef;min-width:calc(34px*var(--ivS));text-align:center;pointer-events:none}.bagResize{position:absolute;right:0;bottom:0;width:calc(20px*var(--ivS));height:calc(20px*var(--ivS));cursor:nwse-resize;touch-action:none;background:linear-gradient(135deg,transparent 46%,rgba(255,196,107,.75) 46%,rgba(255,196,107,.75) 56%,transparent 56%,transparent 66%,rgba(255,196,107,.55) 66%,rgba(255,196,107,.55) 76%,transparent 76%);border-bottom-right-radius:calc(16px*var(--ivS))}.bagResize:hover{background:linear-gradient(135deg,transparent 40%,rgba(255,214,160,.95) 40%,rgba(255,214,160,.95) 52%,transparent 52%,transparent 62%,rgba(255,214,160,.8) 62%,rgba(255,214,160,.8) 74%,transparent 74%)}.bagBody{display:flex;gap:calc(10px*var(--ivS));padding:calc(10px*var(--ivS));overflow-y:auto;scrollbar-width:thin;scrollbar-color:#e0922f rgba(255,255,255,.12)}.bagBody::-webkit-scrollbar{width:9px}.bagBody::-webkit-scrollbar-track{background:rgba(255,255,255,.1);border-radius:5px}.bagBody::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#ffc46b,#e0922f);border-radius:5px;border:1px solid rgba(255,255,255,.2)}.eqCol{flex:0 0 calc(190px*var(--ivS));display:flex;flex-direction:column;gap:calc(7px*var(--ivS))}.eqCol h5,.gridCol h5{margin:0 0 2px;font-size:calc(10.5px*var(--ivS));letter-spacing:.06em;text-transform:uppercase;color:#9fd8e8}.eqList{display:flex;flex-direction:column;gap:calc(5px*var(--ivS))}.eqRow{display:flex;align-items:center;gap:calc(7px*var(--ivS))}.eqRow .lb{font-size:calc(10px*var(--ivS));color:#cfe4ef;flex:1;min-width:0}.eqRow .lb b{display:block;color:#fff;font-size:calc(10.5px*var(--ivS));font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bagPanel .ivSlot{width:calc(46px*var(--ivS));height:calc(46px*var(--ivS));min-width:calc(46px*var(--ivS));border-radius:calc(13px*var(--ivS))}.bagPanel .ivSlot canvas{width:calc(34px*var(--ivS))!important;height:calc(34px*var(--ivS))!important}.bagPanel .eqSlot{width:calc(42px*var(--ivS));height:calc(42px*var(--ivS));min-width:calc(42px*var(--ivS))}.bagPanel .ivN{font-size:calc(10px*var(--ivS))}.bagPanel .ivTool{font-size:calc(9px*var(--ivS))}.skinBox{border:1px solid rgba(255,255,255,.18);border-radius:calc(12px*var(--ivS));padding:calc(9px*var(--ivS));background:linear-gradient(160deg,rgba(255,255,255,.1),rgba(255,255,255,.03))}.rgbRow{display:flex;align-items:center;gap:calc(7px*var(--ivS));margin-top:calc(5px*var(--ivS))}.rgbRow .ch{width:calc(14px*var(--ivS));font:800 calc(11px*var(--ivS)) ui-monospace,monospace;text-align:center}.rgbRow .ch.r{color:#ff8a7a}.rgbRow .ch.g{color:#8ff0bb}.rgbRow .ch.b{color:#8fd0ff}.rgbRow .num{width:calc(30px*var(--ivS));text-align:right;font:600 calc(10.5px*var(--ivS)) ui-monospace,monospace;color:#e6f3fa}.rgb{flex:1;min-width:0;height:calc(18px*var(--ivS));-webkit-appearance:none;appearance:none;background:transparent;cursor:pointer;margin:0}.rgb::-webkit-slider-runnable-track{height:7px;border-radius:4px;background:linear-gradient(90deg,var(--g0),var(--g1));border:1px solid rgba(255,255,255,.22)}.rgb::-webkit-slider-thumb{-webkit-appearance:none;width:15px;height:15px;margin-top:-5px;border-radius:50%;background:#fff;border:2px solid var(--tc)}.rgb::-moz-range-track{height:7px;border-radius:4px;background:linear-gradient(90deg,var(--g0),var(--g1))}.rgb::-moz-range-thumb{width:13px;height:13px;border-radius:50%;background:#fff;border:2px solid var(--tc)}.rgb.r{--tc:#d9483c}.rgb.g{--tc:#2f8f5b}.rgb.b{--tc:#2fa8e0}.skinRow{display:flex;align-items:center;gap:calc(7px*var(--ivS));margin-top:calc(8px*var(--ivS));font:600 calc(11px*var(--ivS)) ui-monospace,monospace;color:#e6f3fa}.skinPrev{width:calc(26px*var(--ivS));height:calc(26px*var(--ivS));border-radius:8px;border:1px solid rgba(255,255,255,.45)}.skinPresets{display:flex;gap:4px;margin-top:calc(7px*var(--ivS));flex-wrap:wrap}.skinPresets button{width:calc(20px*var(--ivS));height:calc(20px*var(--ivS));border-radius:6px;border:1px solid rgba(255,255,255,.35);cursor:pointer;padding:0}.gridCol{flex:1;min-width:0;display:flex;flex-direction:column;gap:calc(7px*var(--ivS))}.bagGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(calc(44px*var(--ivS)),1fr));gap:calc(5px*var(--ivS))}.bagGrid .ivSlot{width:100%;min-width:0;height:calc(44px*var(--ivS))}.nearRow{display:flex;gap:5px;flex-wrap:wrap;align-items:center}.nearChip{border:1px dashed rgba(143,224,255,.6);border-radius:10px;padding:5px 9px;font-size:calc(10.5px*var(--ivS));color:#dcecf5;background:rgba(47,168,224,.14)}.nearChip.hot{background:rgba(47,168,224,.34);border-color:#8fe0ff}.dropZone{border:1px dashed rgba(255,138,122,.6);border-radius:calc(11px*var(--ivS));padding:calc(8px*var(--ivS));text-align:center;font-size:calc(10.5px*var(--ivS));color:#ffd9d3;background:rgba(217,72,60,.14)}.dropZone.hot{background:rgba(217,72,60,.3);border-color:#ff8a7a}.bagHint{font-size:calc(10px*var(--ivS));color:#bcd8e6;line-height:1.4}#dragGhost{position:fixed;z-index:80;pointer-events:none;display:none;width:44px;height:44px;border-radius:12px;align-items:center;justify-content:center;background:linear-gradient(150deg,rgba(255,255,255,.85),rgba(255,214,160,.6));border:1px solid #ffc46b;box-shadow:0 12px 26px rgba(0,20,40,.5);transform:translate(-50%,-50%) rotate(-4deg)}#dragGhost.on{display:flex}@media (max-width:720px){#bagModal{width:calc(100vw - 12px)}.bagBody{flex-direction:column}.eqCol{flex:0 0 auto}.eqList{flex-direction:row;overflow-x:auto;padding-bottom:3px}.eqRow{flex-direction:column;gap:2px;min-width:calc(56px*var(--ivS))}.eqRow .lb{font-size:calc(9px*var(--ivS));text-align:center}.eqRow .lb b{display:none}.bagHint{display:none}}@media (max-width:420px){.ivSlot{width:42px;height:42px;min-width:42px}.ivSlot canvas{width:30px!important;height:30px!important}#bagBtn{width:42px;height:42px}}`;document.head.appendChild(st)}
function grayify(cv){const c=cv.getContext('2d'),im=c.getImageData(0,0,cv.width,cv.height),d=im.data;
for(let i=0;i<d.length;i+=4){if(!d[i+3])continue;const y=d[i]*.299+d[i+1]*.587+d[i+2]*.114,v=Math.min(255,y*.8+40);d[i]=d[i+1]=d[i+2]=v}
c.putImageData(im,0,0)}
function mkIcon(k,w,size){const cv=document.createElement('canvas');cv.width=cv.height=size||34;
const c=cv.getContext('2d');c.translate(cv.width/2,cv.height/2);if(D&&D.icon)D.icon(c,k,(size||34)/2-5,w);return cv}
function paintSlot(b,item,eqDef,key){b.textContent='';b.classList.remove('ghost');
if(key!=null){const s=document.createElement('span');s.className='ivKey';s.textContent=key;b.appendChild(s)}
if(item){b.appendChild(mkIcon(item.k,item.w,34));
if(isTool(item.k)){const t=document.createElement('span');t.className='ivTool';t.textContent='🛠';b.appendChild(t)}
if(item.n>1){const s=document.createElement('span');s.className='ivN';s.textContent=item.n;b.appendChild(s)}return}
if(!eqDef)return;const cv=mkIcon(eqDef.ik,{c:'#9aa7b2'},34);grayify(cv);b.appendChild(cv);b.classList.add('ghost')}
function sig(){let s=rgbHex()+'|'+sel+'|';
for(const e of EQ)s+=(eq[e.k]?eq[e.k].k+eq[e.k].c:'-')+',';
s+='|';for(const it of belt)s+=(it?it.k+':'+it.n:'-')+',';
s+='|';for(const it of slots)s+=(it?it.k+':'+it.n+':'+((it.w&&it.w.c)||''):'-')+',';return s}
function syncRgb(){if(!ui)return;const R=rgb.r,G=rgb.g,B=rgb.b;
ui.r.value=R;ui.g.value=G;ui.b.value=B;ui.rn.textContent=R;ui.gn.textContent=G;ui.bn.textContent=B;
ui.r.style.setProperty('--g0','rgb(0,'+G+','+B+')');ui.r.style.setProperty('--g1','rgb(255,'+G+','+B+')');
ui.g.style.setProperty('--g0','rgb('+R+',0,'+B+')');ui.g.style.setProperty('--g1','rgb('+R+',255,'+B+')');
ui.b.style.setProperty('--g0','rgb('+R+','+G+',0)');ui.b.style.setProperty('--g1','rgb('+R+','+G+',255)');
ui.hex.textContent=rgbHex().toUpperCase();ui.prev.style.background=rgbHex()}
function renderNear(){if(!ui)return;const box=ui.near;box.textContent='';
if(!near.length){const s=document.createElement('span');s.className='bagHint';s.textContent='Рядом никого нет — подойди к другу, чтобы передать вещь';box.appendChild(s);return}
near.forEach(p=>{const b=document.createElement('div');b.className='nearChip';b.dataset.drop='give';b.dataset.id=p.id;
b.textContent='🤝 '+p.name;box.appendChild(b)})}
function render(){if(!ui)return;const s=sig();
if(s!==lastSig){lastSig=s;
ui.belt.forEach((b,i)=>{const it=belt[i];
b.className='ivSlot belt'+(it?' full':'')+(i===sel?' on':'');
paintSlot(b,it,null,i+1);
b.title=it?(nameOf(it.k)+(isWear(it.k)?' · перетащи в слот гардероба или ПКМ → «Надеть»':(isTool(it.k)?(i===sel?' — в руках, работает':' — выбери слот '+(i+1)):'')))+'\nПКМ — меню':'Пояс '+(i+1)+' — пусто'})}
if(open&&s!==lastBagSig){lastBagSig=s;
ui.grid.forEach((b,i)=>{const it=slots[i];
b.className='ivSlot'+(it?' full':'')+(it&&isWear(it.k)?' wear':'');
paintSlot(b,it,null,null);b.title=it?nameOf(it.k)+'\nПКМ — меню':''});
for(const e of EQ){const b=ui.eq[e.k];if(!b)continue;const it=eqItem(e.k);
b.className='ivSlot eqSlot'+(it?' full':'');paintSlot(b,it,e,null);
b.title=(it?nameOf(it.k)+' — надето':'Пусто: '+e.n)+'\nПКМ — меню';
const lb=ui.eqLb[e.k];if(lb)lb.textContent=it?nameOf(it.k):'—'}
ui.cnt.textContent=slots.filter(Boolean).length+' / '+SLOTS;syncRgb();renderNear()}}
/* ---------- геометрия окна ---------- */
function loadGeom(){try{const g=JSON.parse(localStorage.getItem(GK)||'null');
if(g&&typeof g==='object')geom={x:g.x,y:g.y,w:g.w,h:g.h,s:g.s}}catch(e){}}
function saveGeom(){try{localStorage.setItem(GK,JSON.stringify(geom||{}))}catch(e){}}
function applyGeom(){
if(!ui)return;
const s=clamp((geom&&geom.s)||1,.7,1.7);
ui.panel.style.setProperty('--ivS',s);
ui.sval.textContent=Math.round(s*100)+'%';
const W=innerWidth,H=innerHeight;
if(geom&&geom.x!=null&&geom.y!=null){
const ww=clamp(geom.w||760,300,Math.max(300,W-12));
ui.wrap.style.width=ww+'px';
ui.wrap.style.left=clamp(geom.x,4,Math.max(4,W-ww-4))+'px';
ui.wrap.style.top=clamp(geom.y,4,Math.max(4,H-70))+'px';
ui.wrap.style.bottom='auto';ui.wrap.style.transform='none';
ui.panel.style.maxHeight=clamp(geom.h||440,180,Math.max(180,H-20))+'px';
}else{
ui.wrap.style.width='';ui.wrap.style.left='';ui.wrap.style.top='';
ui.wrap.style.bottom='';ui.wrap.style.transform='';ui.panel.style.maxHeight='';
}
}
function beginWin(e,mode){
if(!ui)return;
const r=ui.panel.getBoundingClientRect();
geom=geom||{};
if(geom.x==null){geom.x=r.left;geom.y=r.top}
if(!geom.w)geom.w=r.width;
if(!geom.h)geom.h=r.height;
winDrag={mode,px:e.clientX,py:e.clientY,x:geom.x,y:geom.y,w:geom.w,h:geom.h};
try{e.currentTarget.setPointerCapture(e.pointerId)}catch(err){}
e.preventDefault();e.stopPropagation()}
function moveWin(e){
if(!winDrag)return;
const dx=e.clientX-winDrag.px,dy=e.clientY-winDrag.py;
if(winDrag.mode==='move'){geom.x=winDrag.x+dx;geom.y=winDrag.y+dy}
else{geom.w=Math.max(300,winDrag.w+dx);geom.h=Math.max(180,winDrag.h+dy)}
applyGeom()}
function endWin(){if(!winDrag)return;winDrag=null;saveGeom()}
function scaleBy(d){geom=geom||{};geom.s=clamp((geom.s||1)+d,.7,1.7);applyGeom();saveGeom()}
function dock(){geom=null;saveGeom();applyGeom()}
function itemOf(src){return src.type==='grid'?slots[src.i]:src.type==='belt'?belt[src.i]:eqItem(src.slot)}
function ghostShow(item,x,y){let g=document.getElementById('dragGhost');
if(!g){g=document.createElement('div');g.id='dragGhost';document.body.appendChild(g)}
g.textContent='';g.appendChild(mkIcon(item.k,item.w,36));g.classList.add('on');g.style.left=x+'px';g.style.top=y+'px';return g}
function clearHot(){document.querySelectorAll('.ivSlot.hot,.dropZone.hot,.nearChip.hot').forEach(e=>e.classList.remove('hot'))}
function targetAt(x,y){const el=document.elementFromPoint(x,y);if(!el)return{type:'world'};
const t=el.closest?el.closest('[data-drop]'):null;
if(t){const d=t.dataset.drop;
if(d==='grid')return{type:'grid',i:+t.dataset.i,el:t};
if(d==='belt')return{type:'belt',i:+t.dataset.i,el:t};
if(d==='eq')return{type:'eq',slot:t.dataset.slot,el:t};
if(d==='give')return{type:'give',id:t.dataset.id,el:t};
return{type:'world',el:t}}
return(el.closest&&el.closest('.bagPanel'))?{type:'none'}:{type:'world'}}
function beginDrag(e,src){if(e.button===2||winDrag)return;const item=itemOf(src);if(!item)return;
drag={src,item,x0:e.clientX,y0:e.clientY,moved:false,g:null};e.preventDefault();e.stopPropagation()}
function moveDrag(e){if(!drag)return;
if(!drag.moved&&Math.hypot(e.clientX-drag.x0,e.clientY-drag.y0)>7){drag.moved=true;drag.g=ghostShow(drag.item,e.clientX,e.clientY)}
if(drag.moved){drag.g.style.left=e.clientX+'px';drag.g.style.top=e.clientY+'px';clearHot();
const t=targetAt(e.clientX,e.clientY);if(t.el&&t.type!=='world')t.el.classList.add('hot');
else if(t.type==='world'&&open&&ui.zone)ui.zone.classList.add('hot')}}
function moveItem(src,dst){
const A=src.type==='grid'?slots[src.i]:belt[src.i];if(!A)return;
if(dst.type==='grid'){const B=slots[dst.i];
if(src.type==='grid'){if(src.i===dst.i)return;
if(A&&B&&A.k===B.k&&!A.w&&!B.w){const p=Math.min(STACK-B.n,A.n);B.n+=p;A.n-=p;if(A.n<=0)slots[src.i]=null}
else{slots[src.i]=B;slots[dst.i]=A}}
else{belt[src.i]=B||null;slots[dst.i]=A}}
else{const B=belt[dst.i];
if(src.type==='belt'){if(src.i===dst.i){setSel(dst.i);return}belt[src.i]=B;belt[dst.i]=A;sel=dst.i}
else{slots[src.i]=B||null;belt[dst.i]=A;sel=dst.i}}
netMut({a:'imove',src,dst});
changed();if(D)D.sfx('pick','cloth')}
function endDrag(e){if(!drag)return;const d=drag;drag=null;clearHot();if(d.g)d.g.classList.remove('on');
if(!d.moved){
if(d.src.type==='belt')setSel(d.src.i);
else if(d.src.type==='grid'){const it=slots[d.src.i];
if(it&&isWear(it.k))equipFrom(d.src.i);else toBelt(d.src.i)}
else unequipFirst(d.src.slot);return}
const t=targetAt(e.clientX,e.clientY);
if(t.type==='none')return;
if(t.type==='give'){const it=peekSrc(d.src);
if(it){takeFrom(d.src);if(D&&D.give)D.give(t.id,it,d.src)}return}
if(t.type==='world'){
const it=peekSrc(d.src);
if(it){takeFrom(d.src);if(D&&D.dropItemNet)D.dropItemNet(it,d.src);else if(D&&D.dropItem)D.dropItem(it)}
else if(d.src.type==='grid'&&D)D.requestDrop(d.src.i);
return}
if(t.type==='grid'||t.type==='belt'){
if(d.src.type==='eq'){
if(t.type==='grid')unequipTo(d.src.slot,t.i);
else unequipToBelt(d.src.slot,t.i)}
else moveItem(d.src,t);
return}
if(t.type==='eq'){
if(d.src.type==='grid'||d.src.type==='belt'){
const it=itemOf(d.src);
if(!it||!isWear(it.k)||wearSlot(it.k)!==t.slot){if(D){D.toast('Эта вещь не подходит к слоту');D.sfx('no')}return}
equipFromSrc(d.src);
}else if(d.src.type==='eq'&&d.src.slot!==t.slot){
if(D){D.toast('Перетащи снятую вещь в рюкзак или пояс');D.sfx('no')}}
}
}
function bindSlot(b,src){
b.addEventListener('pointerdown',e=>beginDrag(e,src));
b.addEventListener('contextmenu',e=>{
e.preventDefault();e.stopPropagation();
const it=itemOf(src);
if(it&&D&&D.context)D.context(e.clientX,e.clientY,src,it)})}
function build(){
injectStyle();loadGeom();
const bar=document.createElement('div');bar.id='hotbar';
const hs=document.createElement('div');hs.className='hbSlots';const beltBtns=[];
for(let i=0;i<BELT;i++){const b=document.createElement('button');b.type='button';b.className='ivSlot belt';
b.dataset.drop='belt';b.dataset.i=i;bindSlot(b,{type:'belt',i});
hs.appendChild(b);beltBtns.push(b)}
const bag=document.createElement('button');bag.id='bagBtn';bag.type='button';bag.textContent='🎒';bag.title='Рюкзак и гардероб (клавиша — в настройках, «Управление»)';
bar.appendChild(hs);bar.appendChild(bag);document.body.appendChild(bar);
const wrap=document.createElement('div');wrap.id='bagModal';
const panel=document.createElement('div');panel.className='bagPanel';
panel.innerHTML='<div class="bagHead" id="ivHead" title="Потяни заголовок, чтобы переместить окно"><h3>🎒 Рюкзак и гардероб</h3>'+
'<span class="cnt" id="ivCnt">0 / '+SLOTS+'</span>'+
'<div class="winCtl"><button type="button" id="ivSm" title="Уменьшить">−</button><span class="sv" id="ivSv">100%</span>'+
'<button type="button" id="ivSp" title="Увеличить">+</button><button type="button" id="ivDock" title="Вернуть окно на место">⤓</button></div>'+
'<button type="button" class="x" id="ivClose" title="Закрыть">✕</button></div>'+
'<div class="bagBody"><aside class="eqCol"><h5>Надето</h5><div class="eqList" id="ivEq"></div>'+
'<div class="skinBox"><h5 style="width:100%">Цвет кожи · RGB</h5>'+
'<div class="rgbRow"><span class="ch r">R</span><input class="rgb r" id="ivR" type="range" min="0" max="255" value="243"><span class="num" id="ivRn">243</span></div>'+
'<div class="rgbRow"><span class="ch g">G</span><input class="rgb g" id="ivG" type="range" min="0" max="255" value="207"><span class="num" id="ivGn">207</span></div>'+
'<div class="rgbRow"><span class="ch b">B</span><input class="rgb b" id="ivB" type="range" min="0" max="255" value="166"><span class="num" id="ivBn">166</span></div>'+
'<div class="skinRow"><span class="skinPrev" id="ivPrev"></span><span id="ivHex">#F3CFA6</span></div>'+
'<div class="skinPresets" id="ivPre"></div></div></aside>'+
'<section class="gridCol"><h5>Рюкзак</h5><div class="bagGrid" id="ivGrid"></div>'+
'<h5>Передать другу</h5><div class="nearRow" id="ivNear"></div>'+
'<div class="dropZone" id="ivZone" data-drop="world">🗑 Перетащи сюда или на воду, чтобы выбросить</div>'+
'<div class="bagHint">ПКМ по предмету — меню («Надеть», «В пояс / В рюкзак», «Выбросить», «Разорвать»). Одежду надевай перетаскиванием в слот слева — из рюкзака или из пояса. Разрыв клавишей G работает только по вещи рядом с игроком (вода, палуба, остров). Окно тянется за угол и масштабируется −/+.</div>'+
'</section></div><div class="bagResize" id="ivResize" title="Потяни, чтобы изменить размер"></div>';
wrap.appendChild(panel);document.body.appendChild(wrap);
const head=panel.querySelector('#ivHead'),resize=panel.querySelector('#ivResize');
const eqList=panel.querySelector('#ivEq'),eqBtns={},eqLb={};
for(const e of EQ){const row=document.createElement('div');row.className='eqRow';
const b=document.createElement('button');b.type='button';b.className='ivSlot eqSlot';
b.dataset.drop='eq';b.dataset.slot=e.k;bindSlot(b,{type:'eq',slot:e.k});
const lb=document.createElement('div');lb.className='lb';lb.innerHTML=e.n+' <b>—</b>';
row.appendChild(b);row.appendChild(lb);eqList.appendChild(row);eqBtns[e.k]=b;eqLb[e.k]=lb.querySelector('b')}
const gridEl=panel.querySelector('#ivGrid'),grid=[];
for(let i=0;i<SLOTS;i++){const b=document.createElement('button');b.type='button';b.className='ivSlot';
b.dataset.drop='grid';b.dataset.i=i;bindSlot(b,{type:'grid',i});
gridEl.appendChild(b);grid.push(b)}
const pre=panel.querySelector('#ivPre');
SKINS.forEach(c=>{const b=document.createElement('button');b.type='button';b.style.background=c;b.title=c;
b.onclick=()=>{setSkin(c);if(D)D.sfx('up')};pre.appendChild(b)});
ui={bar,belt:beltBtns,bag,wrap,panel,grid,eq:eqBtns,eqLb,near:panel.querySelector('#ivNear'),
cnt:panel.querySelector('#ivCnt'),hex:panel.querySelector('#ivHex'),prev:panel.querySelector('#ivPrev'),zone:panel.querySelector('#ivZone'),
sval:panel.querySelector('#ivSv'),
r:panel.querySelector('#ivR'),g:panel.querySelector('#ivG'),b:panel.querySelector('#ivB'),
rn:panel.querySelector('#ivRn'),gn:panel.querySelector('#ivGn'),bn:panel.querySelector('#ivBn')};
const onRgb=()=>{rgb={r:clamp(parseInt(ui.r.value,10)||0,0,255),g:clamp(parseInt(ui.g.value,10)||0,0,255),b:clamp(parseInt(ui.b.value,10)||0,0,255)};syncRgb();changed()};
ui.r.oninput=onRgb;ui.g.oninput=onRgb;ui.b.oninput=onRgb;
bag.onclick=()=>toggle();panel.querySelector('#ivClose').onclick=()=>toggle(false);
panel.querySelector('#ivSm').onclick=()=>scaleBy(-.1);
panel.querySelector('#ivSp').onclick=()=>scaleBy(.1);
panel.querySelector('#ivDock').onclick=()=>{dock();if(D)D.toast('Окно вернулось на место')};
head.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;beginWin(e,'move')});
head.addEventListener('pointermove',moveWin);
head.addEventListener('pointerup',endWin);
head.addEventListener('pointercancel',endWin);
head.addEventListener('dblclick',e=>{if(e.target.closest('button'))return;dock()});
resize.addEventListener('pointerdown',e=>beginWin(e,'size'));
resize.addEventListener('pointermove',moveWin);
resize.addEventListener('pointerup',endWin);
resize.addEventListener('pointercancel',endWin);
document.addEventListener('pointermove',moveDrag,{passive:true});
document.addEventListener('pointerup',endDrag);
document.addEventListener('pointercancel',()=>{if(drag){if(drag.g)drag.g.classList.remove('on');drag=null;clearHot()}});
addEventListener('resize',applyGeom);
addEventListener('keydown',e=>{
if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
if(e.code==='Escape'&&open)toggle(false);
const m=/^Digit([1-5])$/.exec(e.code);if(m&&!e.ctrlKey&&!e.metaKey)setSel(+m[1]-1)});
addEventListener('wheel',e=>{
if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
if(D&&D.wheelOk&&!D.wheelOk(e))return;
if(Math.abs(e.deltaY)<2)return;
setSel((sel+(e.deltaY>0?1:-1)+BELT)%BELT)},{passive:true});
applyGeom();syncRgb();render()}
function toggle(v){open=(v==null)?!open:!!v;if(!ui)return;
ui.wrap.classList.toggle('open',open);ui.bag.classList.toggle('on',open);
if(open){lastBagSig='';applyGeom();render();syncRgb()}}
function init(d){if(ready)return true;D=d;ready=true;build();return true}
window.RaftInv={init,isReady:()=>ready,size:()=>SLOTS,beltSize:()=>BELT,newArr,slotsArray:()=>slots,beltArray:()=>belt,eqObj:()=>eq,
getSlots,setSlots,
getBelt,setBelt,getSel,setSel,selected,toBelt,beltToBag,takeBelt,placeNew,putBelt,beltFree,bagFree,takeFrom,putBack,
addIn,addItem,addAny,countIn,countBelt,countAll,takeIn,takeBeltRes,takeAll,totalIn,takeAt,peekAt,peekSrc,render,refresh,setNear,
getEquip,setEquip,getSkin,setSkin,equipFrom,equipFromBelt,equipFromSrc,unequipTo,unequipToBelt,unequipFirst,dropEquip,
isWear,wearSlot,open:()=>toggle(true),close:()=>toggle(false),toggle};
})();