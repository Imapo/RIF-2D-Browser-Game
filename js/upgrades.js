/* ============================================================
   RIF — МАСТЕРСКАЯ: прокачка крюка + крафт.
   window.RaftUp — UI, уровни и реестр рецептов.
   Ресурсы считает хост-игра через D.countRes (пояс + рюкзак).
   Рецепты добавляются снаружи: RaftUp.addRecipe({...}) — так
   инструменты из js/tools.js попадают в список крафта.
   ============================================================ */
(function(){
'use strict';

const HOOK_COST=[{wood:6,rope:2},{wood:10,scrap:4},{wood:14,scrap:6,circuit:2}];

const RECIPES=[
  {id:'t_spear',n:'Примитивное копьё',d:'Удар — ЛКМ в сторону курсора. Урон наносит наконечник.',cost:{wood:10,rope:2},tool:1},
  {id:'t_hammer',n:'Примитивный молоток',d:'Строит плиты и разбирает их удержанием ЛКМ 4 секунды.',cost:{wood:10},tool:1},
  {id:'net',n:'Сеть',d:'Прочная рыболовная и уловистая сеть, сплетённая из верёвки.',cost:{rope:10}},
  {id:'w_hat_diver',n:'Шлем аквалангиста',d:'−20% к скорости замерзания в воде.',cost:{glass:4,plastic:2,rope:1},diver:1},
  {id:'w_top_diver',n:'Куртка аквалангиста',d:'−20% к скорости замерзания в воде.',cost:{cloth:6,plastic:3,rope:2},diver:1},
  {id:'w_bot_diver',n:'Штаны аквалангиста',d:'−20% к скорости замерзания в воде.',cost:{cloth:5,plastic:2,rope:1},diver:1},
  {id:'w_gloves_diver',n:'Перчатки аквалангиста',d:'−20% к скорости замерзания в воде.',cost:{cloth:3,plastic:2},diver:1},
  {id:'w_shoes_fins',n:'Ласты',d:'В воде +50% скорости, по плоту −50% и чавканье.',cost:{plastic:4,scrap:2,rope:1},diver:1}
];

let D=null,ready=false,lvs={},box=null,sig='';

const meId=()=>D.meId();
const nl=()=>({hook:0});
function ensure(id){if(!lvs[id])lvs[id]=nl();return lvs[id]}
const levelsFor=id=>ensure(id),levels=()=>ensure(meId());
const range=lv=>200+42*((lv&&lv.hook)|0);
const hookSp=lv=>230+55*((lv&&lv.hook)|0);
const have=k=>D.countRes(k);

function afford(cost){for(const k in cost)if(have(k)<cost[k])return false;return true}
function costStr(cost){
  return Object.keys(cost).map(k=>{
    const h=have(k),n=cost[k];
    return '<em class="'+(h>=n?'ok':'no')+'">'+(D.NAME[k]||k)+' '+h+'/'+n+'</em>';
  }).join('');
}

/* ---------- реестр рецептов: инструменты подключаются снаружи ---------- */
function addRecipe(r){
  if(!r||typeof r.id!=='string')return false;
  const i=RECIPES.findIndex(x=>x&&x.id===r.id);
  if(i>=0)RECIPES[i]=Object.assign({},RECIPES[i],r);
  else RECIPES.push(Object.assign({},r));
  sig='';render();
  return true;
}
function removeRecipe(id){
  const i=RECIPES.findIndex(x=>x&&x.id===id);
  if(i<0)return false;
  RECIPES.splice(i,1);sig='';render();
  return true;
}
const recipeById=id=>RECIPES.find(x=>x&&x.id===id)||null;

function render(){
  if(!box||!ready)return;
  const lv=levels();
  /* в сигнатуре и состав рецептов: добавленный инструмент перерисует список */
  const s=JSON.stringify(lv)+'|'+RECIPES.map(r=>r.id).join(',')+'|'+
          Object.keys(D.NAME).map(k=>have(k)).join(',');
  if(s===sig)return;
  sig=s;

  let h='<div class="upSec">Прокачка</div>';
  h+='<button class="up" data-hook="1"'+(lv.hook>=3?' disabled':'')+'>'+
     '<b>🪝 Крюк · ур. '+lv.hook+'/3</b><i>'+(lv.hook>=3?'максимум':'улучшить')+'</i>'+
     '<small>Дальность '+range(lv)+' · скорость тяги '+hookSp(lv)+'</small>'+
     (lv.hook<3?costStr(HOOK_COST[lv.hook]):'<em class="ok">Полностью улучшен</em>')+'</button>';

  h+='<div class="upSec">Крафт</div>';
  for(const r of RECIPES){
    const ok=afford(r.cost);
    h+='<div class="up craft'+(ok?' can':'')+'"><div class="ci" data-ic="'+r.id+'"></div><div class="cb">'+
       '<b>'+r.n+'</b><small>'+(r.d||'')+'</small><div class="cc">'+costStr(r.cost)+'</div></div>'+
       '<button class="mk" data-craft="'+r.id+'"'+(ok?'':' disabled')+'>'+(r.btn||'Создать')+'</button></div>';
  }
  box.innerHTML=h;

  box.querySelectorAll('[data-ic]').forEach(el=>{
    const cv=document.createElement('canvas');cv.width=cv.height=38;
    const c=cv.getContext('2d');c.translate(19,19);
    const r=recipeById(el.dataset.ic);
    let drawn=false;
    if(r&&typeof r.icon2d==='function'){
      try{c.save();r.icon2d(c);c.restore();drawn=true;}catch(e){drawn=false;}
    }
    if(!drawn&&typeof D.icon==='function'){
      try{D.icon(c,el.dataset.ic,14,el.dataset.ic.indexOf('w_')===0?{c:'#16323f'}:undefined);}catch(e){}
    }
    el.appendChild(cv);
  });
  box.querySelectorAll('[data-craft]').forEach(b=>b.onclick=()=>D.craft(b.dataset.craft));
  const hb=box.querySelector('[data-hook]');
  if(hb)hb.onclick=()=>D.buyHook();
}

function injectStyle(){
  if(document.getElementById('upStyle'))return;
  const st=document.createElement('style');st.id='upStyle';
  st.textContent=`#ups .upSec{font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--mut,#4b6a78);margin:2px 0 6px;font-weight:700}
#ups .up.craft{display:flex;align-items:flex-start;gap:9px;cursor:default;padding:8px 9px}
#ups .up.craft.can{border-color:rgba(95,208,200,.6);background:rgba(95,208,200,.14)}
#ups .up.craft .ci{flex:0 0 auto;align-self:flex-start;width:38px;height:38px;display:flex;align-items:center;justify-content:center;border-radius:10px;background:rgba(255,255,255,.3);border:1px solid rgba(255,255,255,.4)}
#ups .up.craft .ci canvas{position:static!important;inset:auto!important;width:38px!important;height:38px!important}
#ups .up.craft .cb{flex:1;min-width:0;align-self:flex-start}
#ups .up.craft .cb b{font-size:12.5px;display:block}
#ups .up.craft .cb small{margin:1px 0 3px}
#ups .up.craft .cc{display:flex;flex-wrap:wrap;gap:4px}
#ups .mk{flex:0 0 auto;align-self:flex-start;border:1px solid rgba(255,255,255,.5);border-radius:10px;padding:7px 10px;font-size:11.5px;font-weight:700;cursor:pointer;background:linear-gradient(135deg,#ffdca6,#e0922f);color:#2a1602;min-height:34px}
#ups .mk:disabled{opacity:.45;cursor:default;background:rgba(255,255,255,.2);color:inherit}
#ups .mk:not(:disabled):active{transform:scale(.95)}`;
  document.head.appendChild(st);
}

function init(d){
  if(ready)return true;
  D=d;ready=true;
  box=document.querySelector(d.container||'#ups');
  injectStyle();ensure(meId());sig='';render();
  return true;
}

window.RaftUp={
  init,isReady:()=>ready,render,
  recipes:RECIPES,addRecipe,removeRecipe,recipeById,
  hookCost:HOOK_COST,
  levels,levelsFor,newLevels:nl,getAll:()=>lvs,ensure,drop:id=>{delete lvs[id]},
  setLevels:o=>{lvs[meId()]=Object.assign(nl(),o||{});sig='';render()},
  bumpHook:id=>{const lv=ensure(id);if(lv.hook<3)lv.hook++;sig='';render();return lv.hook},
  range,hookSp
};
})();