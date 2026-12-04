/* ============================================================
   RIF — прокачка. Автономный модуль.
   Личный прогресс каждого игрока (крюк, фонарь, баллон, ласты)
   + общая плита плота. Ёмкость стопки фиксирована (64).
   ============================================================ */
(function(){
'use strict';
let D=null,ready=false,LVLS={},me=null;

const ORDER=['tile','hook','lamp','tank','fins'];
const DEFS={
 tile:{n:'Плита плота',d:'Расширяет плот. Выбери место.',shared:true,
  cost:()=>({wood:3+Math.floor(D.tilesCount()/3),plastic:1+Math.floor(D.tilesCount()/6)})},
 hook:{n:'Длинный крюк',d:'Дальность +60, подтягивание быстрее.',max:5,
  cost:l=>({wood:2,rope:1+l,...(l?{scrap:l}:{}),...(l>=2?{can:l}:{})})},
 lamp:{n:'Фонарь',d:'Свой свет в темноте: шире обзор.',max:5,
  cost:l=>l?{glass:2+l,can:1+l,circuit:l}:{glass:2,can:2,rope:1}},
 tank:{n:'Баллон',d:'Время под водой +6 с.',max:5,
  cost:l=>({can:2+l,glass:1+l,rope:1})},
 fins:{n:'Ласты',d:'Плавание быстрее на 15%.',max:4,
  cost:l=>({plastic:3+l*2,cloth:1+l})}
};

function newLevels(){return{hook:0,lamp:0,tank:0,fins:0}}
function ensure(id){if(!LVLS[id])LVLS[id]=newLevels();return LVLS[id]}
function levels(){return ensure(me)}
function levelsFor(id){return LVLS[id]||newLevels()}
function getAll(){return LVLS}
function drop(id){if(id!==me)delete LVLS[id]}
function setLevels(o){const t=levels();for(const k in t)t[k]=Math.max(0,(o&&o[k])|0);render()}
function lvlOf(k,id){return k==='tile'?Math.max(0,D.tilesCount()-6):(levelsFor(id)[k]|0)}
function cost(k,id){return DEFS[k].cost(lvlOf(k,id))}
function maxed(k,id){const m=DEFS[k].max;return !!m&&lvlOf(k,id)>=m}
function afford(k,id){const b=D.bagFor(id),c=cost(k,id);return Object.keys(c).every(r=>D.inv.countIn(b,r)>=c[r])}
function pay(k,id){
 if(!afford(k,id))return false;
 const b=D.bagFor(id),c=cost(k,id);
 for(const r in c)D.inv.takeIn(b,r,c[r]);
 return true;
}
function canTile(id){return afford('tile',id)}
function payTile(id){return pay('tile',id)}
function applyBuy(k,id){
 const d=DEFS[k];
 if(!d||d.shared||maxed(k,id))return false;
 if(!pay(k,id))return false;
 ensure(id)[k]++;
 return true;
}
function buy(k){
 const d=DEFS[k];if(!d)return;
 if(d.shared){
  if(!canTile(me)){if(D.toast)D.toast('Не хватает ресурсов');if(D.sfx)D.sfx('no');return}
  D.onRequestTile();return;
 }
 if(maxed(k,me))return;
 if(!afford(k,me)){if(D.toast)D.toast('Не хватает ресурсов');if(D.sfx)D.sfx('no');return}
 if(D.isGuest()){D.sendAct({a:'buy',k,from:me});return}
 if(applyBuy(k,me)){
  if(D.sfx)D.sfx('up');
  if(D.toast)D.toast(d.n+' — уровень '+lvlOf(k,me));
  D.onChanged();render();
 }
}

/* ---------- эффекты ---------- */
const range=lv=>200+60*((lv&&lv.hook)|0);
const hookSp=lv=>230+50*((lv&&lv.hook)|0);
const airMax=lv=>15+6*((lv&&lv.tank)|0);
const swimMul=lv=>1+.15*((lv&&lv.fins)|0);
const lampR=lv=>110+90*((lv&&lv.lamp)|0);

/* ---------- отрисовка мастерской ---------- */
function injectStyle(){
 const st=document.createElement('style');
 st.textContent=`
.up-note{font-size:10.5px;color:var(--mut,#4b6a78);margin:0 0 7px;display:flex;gap:6px;align-items:center}
.up-note b{color:var(--acc,#e0922f)}
.up .pips{display:inline-flex;gap:3px;margin-left:6px;vertical-align:middle}
.up .pips i{width:6px;height:6px;border-radius:3px;background:rgba(127,127,127,.35);display:block}
.up .pips i.on{background:linear-gradient(135deg,#ffd28a,#e0922f);box-shadow:0 0 5px rgba(224,146,47,.6)}
.up .own{font-style:normal;font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;border:1px solid rgba(127,127,127,.4);border-radius:8px;padding:1px 5px;margin-left:6px;opacity:.85}
.up.shared{border-color:rgba(47,168,224,.45)}
.up.shared .own{border-color:rgba(47,168,224,.6);color:#2fa8e0}
`;
 document.head.appendChild(st);
}
function render(){
 if(!ready||!D)return;
 const box=document.querySelector(D.container);if(!box)return;
 const bag=D.bagFor(me);
 let h='<div class="up-note">🌐 <b>плот</b> — общий · остальное — <b>личное</b></div>';
 for(const k of ORDER){
  const d=DEFS[k],l=lvlOf(k,me),c=cost(k,me),mx=maxed(k,me);
  let pips='';
  if(d.max){pips='<span class="pips">';for(let i=0;i<d.max;i++)pips+='<i class="'+(i<l?'on':'')+'"></i>';pips+='</span>'}
  const badge=d.shared?'<em class="own">общее</em>':'<em class="own">личное</em>';
  const right=mx?'МАКС':(d.shared?'+'+l:'Ур. '+l+'/'+d.max);
  h+='<button class="up'+(d.shared?' shared':'')+'" data-k="'+k+'"'+(mx?' disabled':'')+'>'+
     '<b>'+d.n+'</b>'+badge+pips+'<i>'+right+'</i><small>'+d.d+'</small>'+
     (mx?'':Object.keys(c).map(r=>'<em class="'+(D.inv.countIn(bag,r)>=c[r]?'ok':'no')+'">'+(D.NAME[r]||r)+' '+D.inv.countIn(bag,r)+'/'+c[r]+'</em>').join(''))+
     '</button>';
 }
 box.innerHTML=h;
}
function init(d){
 if(ready)return true;
 D=d;me=D.meId();ensure(me);
 injectStyle();
 const box=document.querySelector(D.container);
 if(box)box.addEventListener('click',e=>{
  const b=e.target.closest('.up');if(!b||b.disabled)return;
  buy(b.dataset.k);
 });
 ready=true;render();
 return true;
}
window.RaftUp={
 init,render,buy,applyBuy,payTile,canTile,cost,lvlOf,maxed,
 newLevels,levels,levelsFor,getAll,ensure,drop,setLevels,
 range,hookSp,airMax,swimMul,lampR,
 isReady:()=>ready
};
})();