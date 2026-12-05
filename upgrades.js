/* ============================================================
   RIF — прокачка. Личный прогресс + общая плита плота.
   Копьё — примитивное оружие против кальмара (10 досок).
   ============================================================ */
(function(){
'use strict';
let D=null,ready=false,LVLS={},me=null,styleDone=false,bound=null;
const ORDER=['tile','hook','spear','lamp','tank','fins'];
const BASE={hook:0,spear:0,lamp:0,tank:0,fins:0};
const nm=r=>(D&&D.NAME&&D.NAME[r])||r;
const tiles=()=>{try{const v=D&&D.tilesCount?D.tilesCount():6;return Number.isFinite(v)?v|0:6}catch(e){return 6}};
const bagOf=id=>{try{return D&&D.bagFor?D.bagFor(id):null}catch(e){return null}};
const inv=()=>(D&&D.inv)||null;
const say=m=>{try{if(D&&D.toast)D.toast(m)}catch(e){}};
const beep=n=>{try{if(D&&D.sfx)D.sfx(n)}catch(e){}};
const DEFS={
 tile:{n:'Плита плота',d:'Расширяет плот. Выбери место.',shared:true,
  cost:()=>({wood:3+Math.floor(tiles()/3),plastic:1+Math.floor(tiles()/6)})},
 hook:{n:'Длинный крюк',d:'Дальность +60, подтягивание быстрее.',max:5,
  cost:l=>({wood:2,rope:1+l,...(l?{scrap:l}:{}),...(l>=2?{can:l}:{})})},
 spear:{n:'Примитивное копьё',d:'Удар по щупальцу: 10 урона. 5 попаданий отпугнут кальмара.',max:1,
  cost:()=>({wood:10})},
 lamp:{n:'Фонарь',d:'Свой свет в темноте: шире обзор.',max:5,
  cost:l=>l?{glass:2+l,can:1+l,circuit:l}:{glass:2,can:2,rope:1}},
 tank:{n:'Баллон',d:'Время под водой +6 с.',max:5,
  cost:l=>({can:2+l,glass:1+l,rope:1})},
 fins:{n:'Ласты',d:'Плавание быстрее на 15%.',max:4,
  cost:l=>({plastic:3+l*2,cloth:1+l})}
};
function newLevels(){return{...BASE}}
function ensure(id){if(!id)return newLevels();if(!LVLS[id])LVLS[id]=newLevels();return LVLS[id]}
function levels(){return me?ensure(me):newLevels()}
function levelsFor(id){return (id&&LVLS[id])||newLevels()}
function getAll(){return LVLS}
function drop(id){if(id&&id!==me)delete LVLS[id]}
function setLevels(o){if(!me)return;const t=ensure(me);for(const k in BASE)t[k]=Math.max(0,(o&&o[k])|0);render()}
function lvlOf(k,id){return k==='tile'?Math.max(0,tiles()-6):((levelsFor(id)[k])|0)}
function cost(k,id){const d=DEFS[k];if(!d)return{};try{return d.cost(lvlOf(k,id))||{}}catch(e){return{}}}
function maxed(k,id){const m=DEFS[k]&&DEFS[k].max;return !!m&&lvlOf(k,id)>=m}
function afford(k,id){const I=inv(),b=bagOf(id);if(!I||!b)return false;const c=cost(k,id);return Object.keys(c).every(r=>I.countIn(b,r)>=c[r])}
function pay(k,id){const I=inv(),b=bagOf(id);if(!I||!b||!afford(k,id))return false;const c=cost(k,id);for(const r in c)I.takeIn(b,r,c[r]);return true}
const canTile=id=>afford('tile',id);
const payTile=id=>pay('tile',id);
function applyBuy(k,id){const d=DEFS[k];if(!d||d.shared||!id||maxed(k,id)||!(k in BASE))return false;
 if(!pay(k,id))return false;const lv=ensure(id);lv[k]=(lv[k]|0)+1;return true}
function buy(k){
 if(!ready||!D)return;const d=DEFS[k];if(!d)return;
 if(d.shared){if(!canTile(me)){say('Не хватает ресурсов');beep('no');return}try{D.onRequestTile()}catch(e){}return}
 if(maxed(k,me))return;
 if(!afford(k,me)){say('Не хватает ресурсов');beep('no');return}
 let guest=false;try{guest=!!D.isGuest()}catch(e){}
 if(guest){try{D.sendAct({a:'buy',k,from:me})}catch(e){}return}
 if(applyBuy(k,me)){beep('up');say(d.n+(d.max===1?' готово!':' — уровень '+lvlOf(k,me)));try{D.onChanged()}catch(e){}render()}
}
const range=lv=>200+60*((lv&&lv.hook)|0);
const hookSp=lv=>230+50*((lv&&lv.hook)|0);
const airMax=lv=>15+6*((lv&&lv.tank)|0);
const swimMul=lv=>1+.15*((lv&&lv.fins)|0);
const lampR=lv=>110+90*((lv&&lv.lamp)|0);
function injectStyle(){
 if(styleDone)return;styleDone=true;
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
.up.danger{border-color:rgba(217,72,60,.45)}
.up.danger .own{border-color:rgba(217,72,60,.6);color:#d9483c}
`;
 document.head.appendChild(st);
}
function render(){
 if(!ready||!D)return;
 let box=null;try{box=document.querySelector(D.container||'#ups')}catch(e){}
 if(!box)return;
 const I=inv(),b=bagOf(me),have=r=>(I&&b)?I.countIn(b,r):0;
 let h='<div class="up-note">🌐 <b>плот</b> — общий · остальное — <b>личное</b></div>';
 for(const k of ORDER){
  const d=DEFS[k];if(!d)continue;
  const l=lvlOf(k,me),c=cost(k,me),mx=maxed(k,me);
  let pips='';if(d.max){pips='<span class="pips">';for(let i=0;i<d.max;i++)pips+='<i class="'+(i<l?'on':'')+'"></i>';pips+='</span>'}
  const cls=d.shared?' shared':(k==='spear'?' danger':'');
  const badge='<em class="own">'+(d.shared?'общее':'личное')+'</em>';
  const right=mx?(d.max===1?'ЕСТЬ':'МАКС'):(d.shared?'+'+l:'Ур. '+l+'/'+d.max);
  h+='<button class="up'+cls+'" data-k="'+k+'"'+(mx?' disabled':'')+'><b>'+d.n+'</b>'+badge+pips+'<i>'+right+'</i><small>'+d.d+'</small>'+
     (mx?'':Object.keys(c).map(r=>'<em class="'+(have(r)>=c[r]?'ok':'no')+'">'+nm(r)+' '+have(r)+'/'+c[r]+'</em>').join(''))+'</button>';
 }
 box.innerHTML=h;
}
function init(d){
 if(ready)return true;if(!d)return false;
 D=d;try{me=D.meId?D.meId():null}catch(e){me=null}
 if(me)ensure(me);injectStyle();
 let box=null;try{box=document.querySelector(D.container||'#ups')}catch(e){}
 if(box&&bound!==box){bound=box;box.addEventListener('click',e=>{const b=e.target.closest?e.target.closest('.up'):null;if(!b||b.disabled)return;buy(b.dataset.k)})}
 ready=true;render();return true;
}
window.RaftUp={
 init,render,buy,applyBuy,payTile,canTile,cost,lvlOf,maxed,
 newLevels,levels,levelsFor,getAll,ensure,drop,setLevels,
 range,hookSp,airMax,swimMul,lampR,isReady:()=>ready
};
})();