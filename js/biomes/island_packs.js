/* ============================================================
RIF · ОСТРОВНЫЕ ПАКИ — уникальный контент конкретных островов.
Пак может добавить: имя/иконку, лут-веса, уникальный лут,
ландшафт (shape), пропы (pre/post), POI, существ (fauna + faunaRegister).

Поля пака:
  id            — уникальный id
  islandId      — точная привязка к острову по id (необязательно)
  match(isl)    — предикат выбора острова (необязательно)
  bio + chance  — шанс на биомах (salt — соль хеша, по умолч. 777)
  once          — не больше одного такого острова на мир
  title, ic     — имя и иконка острова
  bias          — добавочные веса лута
  uniqueLoot    — добавочный уникальный лут
  shape(isl)    — правка ландшафта (r, landmark, ...) при создании
  pre(ctx)      — пропы ДО общей растительности (reserve здесь!)
  post(ctx)     — пропы ПОСЛЕ неё
  poi(isl,saved)— точки интереса (kind 'chest_web' открываются как сундук)
  fauna         — список существ, разрешённых ТОЛЬКО на этом острове
  faunaRegister(ES) — регистрация типов в EnemySystem

Кастомный проп: push('my_kind',x,y,{ground:true, depth:true, top:true,
  r,h,cr,sy, shadow:{w,h,d}, drawBase(g,p,X,Y,F,q), drawTop(g,p,X,Y,F,q,a)})
  ground — рисуется на земле; depth — сортируется по Y с существами;
  top — рисуется в слое крон; cr>0 — коллизия; функции рисования свои.
Пропы генерируются кодом при каждом запуске и НЕ сохраняются.
В сейв острова пиши поля packs (id паков) и poi — это чистые данные.
============================================================ */
'use strict';
(function(){
const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const LIST=[],BY={},CLAIMS={};
let faunaBound=false;
function get(id){return BY[id]||null}
function packsOf(isl){
if(!isl||!Array.isArray(isl.packs))return[];
return isl.packs.map(get).filter(Boolean);
}
function matches(p,isl){
try{
if(p.islandId!=null)return String(isl.id)===String(p.islandId);
if(typeof p.match==='function')return!!p.match(isl);
if(p.bio&&p.chance!=null)return isl.bio===p.bio&&hs(isl.seed,p.salt||777)<p.chance;
}catch(e){}
return false;
}
window.RaftIslandPacks={
register(p){if(!p||!p.id)return null;if(!BY[p.id])LIST.push(p);BY[p.id]=p;return p},
get,list:()=>LIST,
forIsland(isl,opts,worldKey){
if(opts&&Array.isArray(opts.packs))return opts.packs.map(get).filter(Boolean);
if(Array.isArray(isl.packs))return packsOf(isl);
const wk=worldKey||'solo',out=[];
for(const p of LIST){
if(p.once){const c=CLAIMS[p.id];if(c&&c.world===wk&&c.isl!==isl.id)continue}
if(matches(p,isl)){out.push(p);if(p.once)CLAIMS[p.id]={world:wk,isl:isl.id}}
}
return out;
},
pre(isl,ctx){for(const p of packsOf(isl))if(typeof p.pre==='function')try{p.pre(ctx)}catch(e){}},
post(isl,ctx){for(const p of packsOf(isl))if(typeof p.post==='function')try{p.post(ctx)}catch(e){}},
allows(isl,type){return packsOf(isl).some(p=>Array.isArray(p.fauna)&&p.fauna.indexOf(type)>=0)},
bindFauna(ES){
if(faunaBound||!ES)return;faunaBound=true;
for(const p of LIST)if(typeof p.faunaRegister==='function')try{p.faunaRegister(ES)}catch(e){}
},
reset(worldKey){
for(const k in CLAIMS)if(!worldKey||CLAIMS[k].world===worldKey)delete CLAIMS[k];
}
};
})();