/* ============================================================
   RIF — инвентарь. Автономный модуль.
   5 горячих слотов + рюкзак 16 ячеек, стопка 64 (фиксировано).

   ПРИОРИТЕТ ПОДБОРА (простой и строгий):
     1) хотбар: доливаем незаполненный стак этого типа
     2) хотбар: занимаем свободный слот
     3) рюкзак: доливаем незаполненный стак этого типа
     4) рюкзак: занимаем свободный слот
     5) всё забито — остаток роняется рядом с игроком (игра)
   ============================================================ */
(function(){
'use strict';
const HOT=5,BAG=16,TOTAL=HOT+BAG,CAP=64;
let D=null,ready=false,bagOpen=false,drag=null,hoverSlot=null;
let slots=new Array(TOTAL).fill(null);
let root=null,bagBtn=null,modal=null,gridEl=null,ghost=null,trashEl=null;
const slotEls=[];

const cap=()=>CAP;
function newArr(){return new Array(TOTAL).fill(null)}
function size(){return TOTAL}
function countIn(arr,k){let s=0;for(const c of arr)if(c&&c.k===k)s+=c.n;return s}
function count(k){return countIn(slots,k)}
function totalIn(arr){let s=0;for(const c of arr)if(c)s+=c.n;return s}
function merge(arr,from,to,k,left){
 for(let i=from;i<to&&left>0;i++){const c=arr[i];if(c&&c.k===k&&c.n<CAP){const p=Math.min(left,CAP-c.n);c.n+=p;left-=p}}
 return left;
}
function fresh(arr,from,to,k,left){
 for(let i=from;i<to&&left>0;i++){if(!arr[i]){const p=Math.min(left,CAP);arr[i]={k,n:p};left-=p}}
 return left;
}
function addIn(arr,k,n){
 let left=n;
 /* хотбар целиком, и только потом рюкзак */
 left=merge(arr,0,HOT,k,left);
 left=fresh(arr,0,HOT,k,left);
 left=merge(arr,HOT,TOTAL,k,left);
 left=fresh(arr,HOT,TOTAL,k,left);
 return left;
}
function takeIn(arr,k,n){
 if(countIn(arr,k)<n)return false;
 let left=n;
 for(let i=0;i<arr.length&&left>0;i++){const c=arr[i];if(c&&c.k===k){const t=Math.min(left,c.n);c.n-=t;left-=t;if(c.n<=0)arr[i]=null}}
 return true;
}
function takeAt(i){const c=slots[i];if(!c)return null;slots[i]=null;changed();return c}
function moveSlot(a,b){
 if(a==null||b==null||a===b)return;
 const A=slots[a],B=slots[b];
 if(!A)return;
 if(!B){slots[b]=A;slots[a]=null}
 else if(A.k===B.k){const p=Math.min(A.n,CAP-B.n);B.n+=p;A.n-=p;if(A.n<=0)slots[a]=null}
 else{slots[b]=A;slots[a]=B}
 changed();
}
function setSlots(arr){
 for(let i=0;i<TOTAL;i++){const c=arr&&arr[i];slots[i]=c?{k:c.k,n:Math.max(0,Math.min(CAP,c.n|0))}:null}
 render();
}
function getSlots(){return slots.map(c=>c?{k:c.k,n:c.n}:null)}
function slotsArray(){return slots}
function changed(){render();if(D&&D.onChanged)D.onChanged()}

function bagTargetFor(i){
 const c=slots[i];
 if(!c||i>=HOT)return -1;
 for(let j=HOT;j<TOTAL;j++){const t=slots[j];if(t&&t.k===c.k&&t.n<CAP)return j}
 for(let j=HOT;j<TOTAL;j++){if(!slots[j])return j}
 return -1;
}
function pulseBag(ok){
 if(!bagBtn)return;
 bagBtn.classList.remove('bag-pop','bag-deny');
 void bagBtn.offsetWidth;
 bagBtn.classList.add(ok?'bag-pop':'bag-deny');
 setTimeout(()=>bagBtn.classList.remove('bag-pop','bag-deny'),340);
}
function toBag(i){
 if(i>=HOT)return false;
 const j=bagTargetFor(i);
 if(j<0){if(D&&D.toast)D.toast('Рюкзак полон');if(D&&D.sfx)D.sfx('no');pulseBag(false);return false}
 moveSlot(i,j);pulseBag(true);
 if(D&&D.sfx)D.sfx('build');
 return true;
}

function drawSlot(el,i){
 const c=slots[i],cv=el._cv,b=el._b,x=cv.getContext('2d');
 x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,cv.width,cv.height);
 if(c){
  x.translate(cv.width/2,cv.height/2);
  if(D&&D.icon)D.icon(x,c.k,cv.width*0.19);
  b.textContent=c.n;
  el.classList.toggle('full',c.n>=CAP);
  el.classList.remove('empty');
  el.title=((D&&D.NAME&&D.NAME[c.k])||c.k)+' '+c.n+'/'+CAP;
 }else{
  b.textContent='';
  el.classList.add('empty');el.classList.remove('full');
  el.title='Пусто';
 }
}
function render(){
 for(const el of slotEls)drawSlot(el,+el.dataset.i);
 if(!bagBtn)return;
 const filled=slots.slice(HOT).filter(Boolean).length;
 let bd=bagBtn.querySelector('i');
 if(!bd){bd=document.createElement('i');bagBtn.appendChild(bd)}
 bd.textContent=filled||'';
 bd.style.display=filled?'flex':'none';
 bagBtn.title='Рюкзак '+filled+'/'+BAG;
}
function markDrag(i,on){for(const el of slotEls)if(+el.dataset.i===i)el.classList.toggle('dragging',on)}

function mkSlot(i){
 const el=document.createElement('div');el.className='islot';el.dataset.i=i;
 const cv=document.createElement('canvas');cv.width=cv.height=96;el.appendChild(cv);
 const b=document.createElement('b');el.appendChild(b);
 el._cv=cv;el._b=b;slotEls.push(el);return el;
}
function injectStyle(){
 const st=document.createElement('style');
 st.textContent=`
#hotbar{position:fixed;bottom:calc(6px + env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);display:flex;gap:6px;z-index:47;align-items:flex-end}
.islot{width:52px;height:52px;border-radius:12px;background:rgba(8,28,44,.46);border:1px solid rgba(255,255,255,.30);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);position:relative;cursor:grab;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(0,15,30,.35),inset 0 1px 0 rgba(255,255,255,.25);touch-action:none;user-select:none;-webkit-user-select:none;transition:border-color .12s,box-shadow .12s,opacity .12s}
.islot:active{cursor:grabbing}
.islot.dragging{opacity:.4}
.islot.drop-target{border-color:#7fe3a8;box-shadow:0 0 0 2px rgba(127,227,168,.45),0 4px 14px rgba(0,15,30,.35)}
.islot canvas{width:36px;height:36px;pointer-events:none}
.islot b{position:absolute;right:4px;bottom:2px;font-size:10px;line-height:1;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.85);pointer-events:none;font-variant-numeric:tabular-nums}
.islot.full{border-color:rgba(255,196,107,.85)}
.islot.full b{color:#ffd28a}
.islot.empty{background:rgba(8,28,44,.20);border-style:dashed;border-color:rgba(255,255,255,.22);box-shadow:none}
#bagBtn{width:52px;height:52px;border-radius:12px;border:1px solid rgba(255,255,255,.30);background:linear-gradient(135deg,rgba(255,255,255,.52),rgba(255,255,255,.22));font-size:24px;cursor:pointer;position:relative;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(0,15,30,.35);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:inherit;padding:0;transition:transform .12s,border-color .12s,box-shadow .12s}
#bagBtn:active{transform:scale(.94)}
#bagBtn i{position:absolute;top:-5px;right:-5px;min-width:18px;height:18px;border-radius:9px;background:linear-gradient(135deg,#ffd28a,#e0922f);color:#2a1602;font-style:normal;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;padding:0 4px;box-shadow:0 2px 6px rgba(0,0,0,.4);pointer-events:none}
#bagBtn.drop-hot{border-color:#7fe3a8;box-shadow:0 0 0 3px rgba(127,227,168,.5),0 4px 14px rgba(0,15,30,.35);transform:scale(1.07)}
#bagBtn.drop-full{border-color:#ff8a7a;box-shadow:0 0 0 3px rgba(255,138,122,.45),0 4px 14px rgba(0,15,30,.35)}
#bagBtn.drop-hot::after,#bagBtn.drop-full::after{position:absolute;bottom:calc(100% + 7px);left:50%;transform:translateX(-50%);font-size:10px;font-weight:600;white-space:nowrap;border-radius:8px;padding:3px 8px;pointer-events:none;box-shadow:0 4px 12px rgba(0,10,20,.5)}
#bagBtn.drop-hot::after{content:'в рюкзак';background:rgba(8,32,44,.94);color:#d9ffe8;border:1px solid rgba(127,227,168,.55)}
#bagBtn.drop-full::after{content:'рюкзак полон';background:rgba(44,14,12,.94);color:#ffd9d3;border:1px solid rgba(255,138,122,.55)}
#bagBtn.bag-pop{animation:bagPop .32s ease}
#bagBtn.bag-deny{animation:bagDeny .3s ease}
@keyframes bagPop{0%{transform:scale(1)}45%{transform:scale(1.2)}100%{transform:scale(1)}}
@keyframes bagDeny{0%,100%{transform:translateX(0)}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
#bagModal{position:fixed;inset:0;z-index:46;display:none;align-items:center;justify-content:center;padding:14px;pointer-events:none;background:transparent}
#bagModal.open{display:flex}
#bagPanel{pointer-events:auto;width:min(430px,100%);max-height:min(62dvh,540px);overflow-y:auto;border-radius:18px;background:linear-gradient(158deg,rgba(19,58,84,.94),rgba(7,28,45,.96));border:1px solid rgba(255,255,255,.22);box-shadow:0 26px 70px rgba(0,10,22,.6),inset 0 1px 0 rgba(255,255,255,.16);padding:14px;color:#f2fbff;scrollbar-width:thin;scrollbar-color:#ffc46b rgba(255,255,255,.12)}
#bagPanel::-webkit-scrollbar{width:9px}
#bagPanel::-webkit-scrollbar-track{background:rgba(255,255,255,.10);border-radius:5px}
#bagPanel::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#ffc46b,#e0922f);border-radius:5px}
#bagHead{display:flex;align-items:center;gap:8px;margin-bottom:10px}
#bagHead h3{margin:0;font-size:16px;flex:1;color:#fff}
#bagGrid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
#bagGrid .islot{width:100%;height:auto;aspect-ratio:1}
#bagGrid .islot canvas{width:62%;height:62%}
#bagGrid .islot b{font-size:11px;right:6px;bottom:4px}
#bagTrash{margin-top:12px;padding:12px;border:2px dashed rgba(255,255,255,.30);border-radius:12px;text-align:center;font-size:12.5px;color:#dcecf5;background:rgba(255,255,255,.05)}
#bagTip{margin-top:8px;font-size:11px;color:#b9d6e4;text-align:center;line-height:1.45}
#invGhost{position:fixed;left:0;top:0;z-index:70;pointer-events:none;transform:translate(-50%,-62%);display:none;filter:drop-shadow(0 8px 14px rgba(0,0,0,.55))}
#invGhost canvas{width:46px;height:46px}
#invGhost b{position:absolute;right:-2px;bottom:-2px;font-size:11px;color:#fff;text-shadow:0 1px 3px #000}
@media (max-width:820px){#hotbar{left:8px;right:8px;transform:none;justify-content:center}.islot{width:56px;height:56px}#bagBtn{width:56px;height:56px}#bagPanel{max-height:56dvh}}
@media (max-width:380px){.islot{width:48px;height:48px}.islot canvas{width:32px;height:32px}#bagBtn{width:48px;height:48px;font-size:20px}}
`;
 document.head.appendChild(st);
}
function buildUI(){
 root=document.createElement('div');root.id='hotbar';
 for(let i=0;i<HOT;i++)root.appendChild(mkSlot(i));
 bagBtn=document.createElement('button');bagBtn.id='bagBtn';bagBtn.type='button';bagBtn.setAttribute('aria-label','Рюкзак');bagBtn.textContent='🎒';
 bagBtn.onclick=()=>toggleBag();
 root.appendChild(bagBtn);
 document.body.appendChild(root);
 modal=document.createElement('div');modal.id='bagModal';
 const panel=document.createElement('div');panel.id='bagPanel';
 panel.innerHTML=
  '<div id="bagHead"><h3>🎒 Рюкзак</h3><button class="icon-btn" id="bagClose" aria-label="Закрыть">✕</button></div>'+
  '<div id="bagGrid"></div>'+
  '<div id="bagTrash">⤓ Перетащи сюда, чтобы выбросить рядом с собой</div>'+
  '<div id="bagTip">Стопка — 64. Подбор идёт сначала в хотбар, и только когда он забит — в рюкзак. Не влезшее падает рядом с тобой.</div>';
 modal.appendChild(panel);document.body.appendChild(modal);
 gridEl=panel.querySelector('#bagGrid');
 for(let i=HOT;i<TOTAL;i++)gridEl.appendChild(mkSlot(i));
 trashEl=panel.querySelector('#bagTrash');
 panel.querySelector('#bagClose').onclick=()=>toggleBag(false);
 ghost=document.createElement('div');ghost.id='invGhost';
 const gc=document.createElement('canvas');gc.width=gc.height=96;ghost.appendChild(gc);
 const gb=document.createElement('b');ghost.appendChild(gb);
 ghost._cv=gc;ghost._b=gb;document.body.appendChild(ghost);
 injectStyle();
 attachDrag(root);attachDrag(panel);
 root.addEventListener('contextmenu',e=>e.preventDefault());
 panel.addEventListener('contextmenu',e=>e.preventDefault());
}
function toggleBag(v){bagOpen=(v===undefined)?!bagOpen:!!v;modal.classList.toggle('open',bagOpen);render()}
function isOpen(){return bagOpen}

function attachDrag(container){container.addEventListener('pointerdown',onDown)}
function onDown(e){
 const el=e.target.closest?e.target.closest('.islot'):null;
 if(!el)return;
 const i=+el.dataset.i;
 if(!slots[i])return;
 if(e.pointerType==='mouse'&&e.button!==0)return;
 e.preventDefault();e.stopPropagation();
 drag={from:i,pid:e.pointerId,sx:e.clientX,sy:e.clientY,moved:false};
 markDrag(i,true);
 window.addEventListener('pointermove',onMove);
 window.addEventListener('pointerup',onUp);
 window.addEventListener('pointercancel',onUp);
}
function clearHover(){
 if(hoverSlot){hoverSlot.classList.remove('drop-target');hoverSlot=null}
 if(bagBtn)bagBtn.classList.remove('drop-hot','drop-full');
}
function setHover(x,y){
 if(!drag)return;
 const el=document.elementFromPoint(x,y);
 const slotEl=el&&el.closest?el.closest('.islot'):null;
 if(hoverSlot&&hoverSlot!==slotEl)hoverSlot.classList.remove('drop-target');
 hoverSlot=(slotEl&&+slotEl.dataset.i!==drag.from)?slotEl:null;
 if(hoverSlot)hoverSlot.classList.add('drop-target');
 const overBag=!!(bagBtn&&el&&(el===bagBtn||bagBtn.contains(el)));
 const can=overBag&&drag.from<HOT&&bagTargetFor(drag.from)>=0;
 bagBtn.classList.toggle('drop-hot',can);
 bagBtn.classList.toggle('drop-full',overBag&&drag.from<HOT&&!can);
}
function onMove(e){
 if(!drag||e.pointerId!==drag.pid)return;
 if(!drag.moved&&Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)>7){drag.moved=true;showGhost(drag.from,e.clientX,e.clientY)}
 if(drag.moved){ghost.style.left=e.clientX+'px';ghost.style.top=e.clientY+'px';setHover(e.clientX,e.clientY)}
}
function onUp(e){
 window.removeEventListener('pointermove',onMove);
 window.removeEventListener('pointerup',onUp);
 window.removeEventListener('pointercancel',onUp);
 if(!drag||e.pointerId!==drag.pid){drag=null;hideGhost();clearHover();return}
 const from=drag.from,moved=drag.moved;
 drag=null;hideGhost();markDrag(from,false);clearHover();
 if(!moved)return;
 const el=document.elementFromPoint(e.clientX,e.clientY);
 const slotEl=el&&el.closest?el.closest('.islot'):null;
 if(slotEl){moveSlot(from,+slotEl.dataset.i);return}
 if(bagBtn&&el&&(el===bagBtn||bagBtn.contains(el))){if(from<HOT)toBag(from);return}
 if(trashEl&&el&&trashEl.contains(el)){dropAt(from,null,null);return}
 if(el&&el.id==='c'){dropAt(from,null,null);return}
}
function showGhost(i,x,y){
 const c=slots[i];if(!c)return;
 const x2=ghost._cv.getContext('2d');
 x2.setTransform(1,0,0,1,0,0);x2.clearRect(0,0,96,96);x2.translate(48,48);
 if(D&&D.icon)D.icon(x2,c.k,18);
 ghost._b.textContent=c.n;
 ghost.style.display='block';ghost.style.left=x+'px';ghost.style.top=y+'px';
}
function hideGhost(){if(ghost)ghost.style.display='none'}
function dropAt(i,wx,wy){if(D&&D.requestDrop)D.requestDrop(i,wx,wy)}

function init(d){
 if(ready)return true;
 D=d;buildUI();
 addEventListener('keydown',e=>{if(e.code==='Escape'&&bagOpen)toggleBag(false)});
 ready=true;render();
 return true;
}
window.RaftInv={
 init,newArr,size,countIn,count,totalIn,addIn,takeIn,takeAt,moveSlot,toBag,
 setSlots,getSlots,slotsArray,render,toggleBag,isOpen,cap,
 isReady:()=>ready
};
})();