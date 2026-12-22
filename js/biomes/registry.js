/* ============================================================
RIF · РЕЕСТР БИОМОВ
Каждый биом — отдельный файл в js/biomes/, регистрируется сам.
Поля def:
  id, n, ic            — id, имя, иконка
  bias, uniqueLoot     — веса лута, уникальный лут
  fauna                — разрешённые существа
  flora                — палитра растений/камней (leaf, deep, lit, trunk, ...)
  pal                  — [dk, md, lt, ground] для спрайтов и ковра
  shore                — [цвет кромки, масштаб кромки]
  ground               — [светлый, средний, тёмный] базовый градиент острова
  patch                — [пятно A, пятно B] для ковра (или null)
  shoal                — [внутр, серед, внеш] отмель вокруг острова (или null)
  veg                  — {tree, clusters, trees:[base,var], bushes, palms, rocks}
  decorate(ctx)        — генерация пропов ДО общей растительности
  decorateAfter(ctx)   — генерация пропов ПОСЛЕ неё
  poi(isl, savedPoi)   — точки интереса (восстановление из сейва)
============================================================ */
'use strict';
(function(){
const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const LIST=[],BY={};
const DEF_VEG={tree:'tree',clusters:2.4,trees:[7,9],bushes:5,palms:0,rocks:1.4};
const DEF_PAL=['#3f7d22','#62a62c','#9ccf3f','#93c23e'];
const DEF_GROUND=['#f5e4b8','#dec288','#b59457'];
function norm(d){
const def=Object.assign({},d);
def.n=def.n||def.id;def.ic=def.ic||'🏝';
def.bias=def.bias||{};def.fauna=Array.isArray(def.fauna)?def.fauna:[];
def.uniqueLoot=def.uniqueLoot||null;
def.flora=def.flora||{leaf:'#57a84e',deep:'#2c6b34',lit:'#8fd06a',trunk:'#7d5a34',accent:'#ffd166',accent2:'#ff8fa8',ground:'#6fae55',soil:'#c9a86a',stone:'#9a9384',stone2:'#7d766a',shadow:'26,34,20',canopy:'palm',moss:.85};
def.pal=Array.isArray(def.pal)&&def.pal.length>=4?def.pal:DEF_PAL.slice();
def.shore=Array.isArray(def.shore)?def.shore:['#f1dfa6',.91];
def.ground=Array.isArray(def.ground)&&def.ground.length>=3?def.ground:DEF_GROUND.slice();
def.patch=def.patch||null;def.shoal=def.shoal||null;
def.veg=Object.assign({},DEF_VEG,def.veg||{});
return def;
}
window.RaftBiomes={
register(d){
if(!d||!d.id)return null;
if(BY[d.id]){Object.assign(BY[d.id],norm(d));return BY[d.id]}
const def=norm(d);BY[def.id]=def;LIST.push(def);return def;
},
get:id=>BY[id]||null,
has:id=>!!BY[id],
first:()=>LIST[0]||null,
list:()=>LIST,
ids:()=>LIST.map(b=>b.id),
pick(seed){const ids=this.ids();if(!ids.length)return'sand';const h=hs(seed,29);return ids[Math.min(ids.length-1,(h*ids.length)|0)]},
map(fn){const o={};for(const b of LIST){const v=fn(b);if(v!=null)o[b.id]=v}return o}
};
})();