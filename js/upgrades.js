/* ============================================================
   RIF — МАСТЕРСКАЯ: компактная сетка иконок + всплывающий
   хинт-поповер с анимацией, откатом 5 сек и отменой.
   ============================================================ */
(function(){
'use strict';

const HOOK_COST=[{wood:6,rope:2},{wood:10,scrap:4},{wood:14,scrap:6,circuit:2}];
const CRAFT_COOLDOWN_MS=5000;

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
let activeKey=null,popover=null,hideTimer=null;
let lockedPos=null; // {left, top, below, arrowX} — фиксирует позицию хинта без прыжков
const pendingCrafts=Object.create(null); // key -> { until, timer, data }

const meId=()=>D.meId();
const nl=()=>({hook:0});
function ensure(id){if(!lvs[id])lvs[id]=nl();return lvs[id]}
const levelsFor=id=>ensure(id),levels=()=>ensure(meId());
const range=lv=>200+42*((lv&&lv.hook)|0);
const hookSp=lv=>230+55*((lv&&lv.hook)|0);
const have=k=>D.countRes(k);

function playSound(name,k,q){
  try{
    if(typeof sfx==='function')sfx(name,k,q);
    else if(D&&typeof D.sfx==='function')D.sfx(name,k,q);
  }catch(e){}
}

function notify(msg){
  try{
    if(typeof toast==='function')toast(msg);
    else if(D&&typeof D.toast==='function')D.toast(msg);
  }catch(e){}
}

function afford(cost){
  if(!cost)return true;
  for(const k in cost)if(have(k)<cost[k])return false;
  return true;
}

function costHtml(cost){
  const keys=Object.keys(cost||{});
  if(!keys.length)return '<em class="ok">Без затрат</em>';
  return keys.map(k=>{
    const h=have(k),n=cost[k];
    return '<em class="'+(h>=n?'ok':'no')+'">'+(D.NAME[k]||k)+' '+h+'/'+n+'</em>';
  }).join('');
}

function addRecipe(r){
  if(!r||typeof r.id!=='string')return false;
  const i=RECIPES.findIndex(x=>x&&x.id===r.id);
  if(i>=0)RECIPES[i]=Object.assign({},RECIPES[i],r);
  else RECIPES.push(Object.assign({},r));
  sig='';render();
  return true;
}

function cancelPendingCraft(key,silent){
  const p=pendingCrafts[key];
  if(!p)return false;
  clearTimeout(p.timer);
  delete pendingCrafts[key];
  if(!silent)playSound('craftCancel');
  sig='';
  render();
  if(activeKey===key)refreshPopover({keepPos:true});
  return true;
}

function removeRecipe(id){
  const i=RECIPES.findIndex(x=>x&&x.id===id);
  if(i<0)return false;
  RECIPES.splice(i,1);
  cancelPendingCraft('recipe:'+id,true);
  if(activeKey==='recipe:'+id)closePopover();
  sig='';render();
  return true;
}
const recipeById=id=>RECIPES.find(x=>x&&x.id===id)||null;

function drawItemIcon(cv,itemKey,size){
  const c=cv.getContext('2d');
  c.clearRect(0,0,cv.width,cv.height);
  c.save();
  c.translate(cv.width/2,cv.height/2);
  const r=recipeById(itemKey);
  let drawn=false;
  if(r&&typeof r.icon2d==='function'){
    try{c.save();r.icon2d(c);c.restore();drawn=true;}catch(e){drawn=false;}
  }
  if(!drawn&&typeof D.icon==='function'){
    try{
      const scale=(size||36)/38;
      c.scale(scale,scale);
      D.icon(c,itemKey,14,itemKey.indexOf('w_')===0?{c:'#16323f'}:undefined);
    }catch(e){}
  }
  c.restore();
}

function ensurePopover(){
  if(popover)return popover;
  popover=document.createElement('div');
  popover.id='craftPop';
  popover.setAttribute('role','dialog');
  document.body.appendChild(popover);

  document.addEventListener('pointerdown',e=>{
    if(!activeKey)return;
    if(popover.contains(e.target))return;
    if(box&&box.contains(e.target)&&e.target.closest('.cTile'))return;
    closePopover();
  },true);

  window.addEventListener('resize',()=>{
    if(!activeKey)return;
    lockedPos=null;
    positionPopover(true);
  });
  return popover;
}

function closePopover(){
  activeKey=null;
  lockedPos=null;
  clearTimeout(hideTimer);
  if(box)box.querySelectorAll('.cTile.sel').forEach(el=>el.classList.remove('sel'));
  if(!popover)return;
  popover.classList.remove('open');
  hideTimer=setTimeout(()=>{
    if(!activeKey&&popover)popover.classList.remove('vis');
  },180);
}

function getPendingRemainingMs(key){
  const p=pendingCrafts[key];
  if(!p)return 0;
  const rem=p.until-Date.now();
  return rem>0?rem:0;
}

function buildPopoverData(key){
  const lv=levels();
  const remMs=getPendingRemainingMs(key);
  const cooling=remMs>0;

  if(key==='hook'){
    const max=lv.hook>=3;
    const cost=max?null:HOOK_COST[lv.hook];
    const ok=!max&&afford(cost);
    return{
      key,
      title:'🪝 Крюк · ур. '+lv.hook+'/3',
      desc:'Дальность '+range(lv)+' · скорость тяги '+hookSp(lv)+'.',
      costHtml:max?'<em class="ok">Максимальный уровень</em>':costHtml(cost),
      btnText:cooling?'Создаётся · Отменить':(max?'Максимум':'Улучшить'),
      disabled:!cooling && (max || !ok),
      cooling,
      remMs,
      isHook:true,
      iconId:null,
      emoji:'🪝'
    };
  }
  const id=key.replace(/^recipe:/,'');
  const r=recipeById(id);
  if(!r)return null;
  const ok=afford(r.cost);
  return{
    key,
    title:r.n||id,
    desc:r.d||'Рецепт мастерской.',
    costHtml:costHtml(r.cost),
    btnText:cooling?'Создаётся · Отменить':(r.btn||'Создать'),
    disabled:!cooling && !ok,
    cooling,
    remMs,
    isHook:false,
    iconId:id,
    emoji:null
  };
}

function positionPopover(recompute){
  if(!activeKey||!popover||!box)return;
  if(lockedPos && !recompute){
    popover.style.left=lockedPos.left+'px';
    popover.style.top=lockedPos.top+'px';
    popover.style.setProperty('--arr-x',lockedPos.arrowX+'px');
    popover.classList.toggle('below',lockedPos.below);
    return;
  }
  const tile=box.querySelector('.cTile[data-ck="'+CSS.escape(activeKey)+'"]');
  if(!tile)return;
  const tr=tile.getBoundingClientRect();
  const pr=popover.getBoundingClientRect();
  const pad=8;
  const pw=pr.width||254;
  const ph=pr.height||140;

  let left=tr.left+tr.width/2-pw/2;
  left=Math.max(pad,Math.min(left,window.innerWidth-pw-pad));

  let top=tr.top-ph-10;
  let below=false;
  if(top<pad){
    top=tr.bottom+10;
    below=true;
  }
  top=Math.max(pad,Math.min(top,window.innerHeight-ph-pad));

  const arrowX=Math.max(16,Math.min(tr.left+tr.width/2-left,pw-16));
  lockedPos={
    left:Math.round(left),
    top:Math.round(top),
    below,
    arrowX:Math.round(arrowX)
  };
  popover.style.left=lockedPos.left+'px';
  popover.style.top=lockedPos.top+'px';
  popover.style.setProperty('--arr-x',lockedPos.arrowX+'px');
  popover.classList.toggle('below',lockedPos.below);
}

function applyCooldownVisual(btn,remMs){
  if(!btn)return;
  const fill=btn.querySelector('.cpFill');
  if(remMs>0){
    const ratio=Math.max(0,Math.min(1,remMs/CRAFT_COOLDOWN_MS));
    btn.classList.add('cooling');
    if(fill){
      fill.style.transition='none';
      fill.style.transform='scaleX('+ratio.toFixed(4)+')';
      void fill.offsetWidth;
      fill.style.transition='transform '+remMs+'ms linear';
      fill.style.transform='scaleX(0)';
    }
  }else{
    btn.classList.remove('cooling');
    if(fill){
      fill.style.transition='none';
      fill.style.transform='scaleX(0)';
    }
  }
}

function completeCraft(data){
  delete pendingCrafts[data.key];
  let created=false;
  if(data.isHook){
    if(typeof D.buyHook==='function')created=D.buyHook()!==false;
    if(created){
      playSound('up');
      notify('🪝 Крюк улучшен!');
    }
  }else if(typeof D.craft==='function'){
    created=D.craft(data.iconId)!==false;
    if(created){
      playSound('build');
      notify('✅ Создано: '+data.title);
    }
  }
  sig='';
  render();
  if(activeKey===data.key)refreshPopover({keepPos:true});
}

function startPendingCraft(data){
  if(data.disabled||pendingCrafts[data.key])return;
  if(data.isHook){
    const lv=levels();
    if(lv.hook>=3||!afford(HOOK_COST[lv.hook]))return;
  }else{
    const r=recipeById(data.iconId);
    if(!r||!afford(r.cost))return;
  }

  playSound('craftStart');
  const until=Date.now()+CRAFT_COOLDOWN_MS;
  const timer=setTimeout(()=>{
    completeCraft(data);
  },CRAFT_COOLDOWN_MS);

  pendingCrafts[data.key]={until,timer,data};
  sig='';
  render();
  if(activeKey===data.key)refreshPopover({keepPos:true,keepTitle:true});
}

function refreshPopover(opts){
  opts=opts||{};
  if(!activeKey)return;
  const data=buildPopoverData(activeKey);
  if(!data){closePopover();return;}
  const pop=ensurePopover();
  clearTimeout(hideTimer);

  const sameKey=pop.dataset.key===data.key && pop.querySelector('.cpGo');
  if(!sameKey){
    pop.dataset.key=data.key;
    pop.innerHTML=
      '<div class="cpHead">'+
        '<span class="cpIc"></span>'+
        '<div class="cpTitle">'+escapeHtml(data.title)+'</div>'+
        '<button type="button" class="cpX" title="Закрыть">✕</button>'+
      '</div>'+
      '<p class="cpDesc">'+escapeHtml(data.desc)+'</p>'+
      '<div class="cpCost">'+data.costHtml+'</div>'+
      '<button type="button" class="cpGo"><span class="cpFill"></span><span class="cpLbl">'+escapeHtml(data.btnText)+'</span></button>';

    const icSlot=pop.querySelector('.cpIc');
    if(data.iconId){
      const cnv=document.createElement('canvas');
      cnv.width=cnv.height=32;
      drawItemIcon(cnv,data.iconId,30);
      icSlot.appendChild(cnv);
    }else{
      icSlot.textContent=data.emoji||'✨';
    }

    pop.querySelector('.cpX').onclick=e=>{e.stopPropagation();closePopover();};
  }else{
    const titleEl=pop.querySelector('.cpTitle');
    const costEl=pop.querySelector('.cpCost');
    if(titleEl&&!opts.keepTitle)titleEl.textContent=data.title;
    if(costEl)costEl.innerHTML=data.costHtml;
  }

  const goBtn=pop.querySelector('.cpGo');
  const lblEl=goBtn.querySelector('.cpLbl');
  if(lblEl)lblEl.textContent=data.btnText;
  goBtn.disabled=data.disabled;
  applyCooldownVisual(goBtn,data.cooling?data.remMs:0);

  goBtn.onclick=e=>{
    e.stopPropagation();
    if(getPendingRemainingMs(data.key)>0){
      cancelPendingCraft(data.key,false);
      return;
    }
    if(goBtn.disabled)return;
    startPendingCraft(data);
  };

  pop.classList.add('vis');
  positionPopover(!!opts.recomputePos);
  requestAnimationFrame(()=>pop.classList.add('open'));
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g,c=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}

function toggleTile(key){
  if(activeKey===key){closePopover();return;}
  activeKey=key;
  lockedPos=null;
  if(box){
    box.querySelectorAll('.cTile').forEach(el=>{
      el.classList.toggle('sel',el.dataset.ck===key);
    });
  }
  refreshPopover({recomputePos:true});
}

function render(){
  if(!box||!ready)return;
  const lv=levels();
  const pendSig=Object.keys(pendingCrafts)
    .filter(k=>getPendingRemainingMs(k)>0)
    .map(k=>k+':1')
    .join(',');
  const s=JSON.stringify(lv)+'|'+RECIPES.map(r=>r.id).join(',')+'|'+
          Object.keys(D.NAME).map(k=>have(k)).join(',')+'|'+pendSig;
  if(s===sig){
    if(activeKey)refreshPopover({keepPos:true,keepTitle:true});
    return;
  }
  sig=s;

  const hookCooling=getPendingRemainingMs('hook')>0;
  const hookCan=!hookCooling && lv.hook<3 && afford(HOOK_COST[lv.hook]);
  let html='<div class="craftGrid">';

  html+='<button type="button" class="cTile'+(hookCan?' can':' lock')+(activeKey==='hook'?' sel':'')+'" data-ck="hook" title="Крюк · ур. '+lv.hook+'/3">'+
        '<span class="cEmo">🪝</span>'+
        '<span class="cLv">'+lv.hook+'/3</span>'+
        '</button>';

  for(const r of RECIPES){
    const ck='recipe:'+r.id;
    const cooling=getPendingRemainingMs(ck)>0;
    const ok=!cooling && afford(r.cost);
    html+='<button type="button" class="cTile'+(ok?' can':' lock')+(activeKey===ck?' sel':'')+'" data-ck="'+escapeHtml(ck)+'" title="'+escapeHtml(r.n)+'">'+
          '<canvas class="cCv" width="38" height="38"></canvas>'+
          '</button>';
  }

  html+='</div>';
  box.innerHTML=html;

  box.querySelectorAll('.cTile').forEach(el=>{
    const ck=el.dataset.ck;
    const cnv=el.querySelector('.cCv');
    if(cnv){
      const id=ck.replace(/^recipe:/,'');
      drawItemIcon(cnv,id,34);
    }
    el.onclick=e=>{
      e.stopPropagation();
      toggleTile(ck);
    };
  });

  if(activeKey){
    if(buildPopoverData(activeKey))refreshPopover({keepPos:true,keepTitle:true});
    else closePopover();
  }
}

function injectStyle(){
  if(document.getElementById('upStyle'))return;
  const st=document.createElement('style');
  st.id='upStyle';
  st.textContent=`
#ups{padding:4px 10px 10px;overflow-y:auto}
.craftGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.cTile{
  position:relative;aspect-ratio:1/1;min-height:46px;padding:4px;
  border-radius:11px;border:1px solid var(--line2,rgba(255,255,255,.3));
  background:rgba(255,255,255,.22);cursor:pointer;
  display:flex;align-items:center;justify-content:center;
  transition:transform .14s cubic-bezier(.22,1,.36,1),background .16s,border-color .16s,box-shadow .16s,filter .18s
}
.cTile:hover{transform:translateY(-1px) scale(1.03)}
.cTile:active{transform:scale(.95)}
.cTile.can{
  border-color:rgba(95,208,200,.72);
  background:linear-gradient(145deg,rgba(95,208,200,.24),rgba(255,255,255,.26));
  box-shadow:inset 0 1px 0 rgba(255,255,255,.45)
}
.cTile.can .cCv,.cTile.can .cEmo{filter:none;opacity:1}
.cTile.lock{
  background:rgba(120,135,145,.16);
  border-color:rgba(255,255,255,.16)
}
.cTile.lock .cCv,.cTile.lock .cEmo{
  filter:grayscale(1) contrast(.9) brightness(.78);
  opacity:.58
}
.cTile.sel{
  border-color:var(--acc2,#ffc46b);
  box-shadow:0 0 0 2px rgba(255,196,107,.45),0 6px 14px rgba(0,0,0,.22);
  background:rgba(255,196,107,.24)
}
.cTile .cCv{position:static!important;inset:auto!important;width:34px!important;height:34px!important;pointer-events:none}
.cTile .cEmo{font-size:20px;line-height:1;pointer-events:none}
.cTile .cLv{
  position:absolute;right:4px;bottom:3px;
  font-size:9px;font-weight:800;line-height:1;
  padding:2px 4px;border-radius:6px;
  background:rgba(6,24,38,.72);color:#ffe0b0;pointer-events:none
}

#craftPop{
  --arr-x:50%;
  position:fixed;z-index:65;width:254px;max-width:calc(100vw - 16px);
  padding:10px 11px;border-radius:14px;
  background:linear-gradient(158deg,rgba(19,58,84,.97),rgba(7,28,45,.98));
  color:#f2fbff;border:1px solid rgba(255,255,255,.24);
  box-shadow:0 16px 38px rgba(0,10,22,.55),inset 0 1px 0 rgba(255,255,255,.16);
  backdrop-filter:blur(16px) saturate(170%);
  display:none;opacity:0;
  transform:translateY(6px) scale(.96);
  transform-origin:var(--arr-x) 100%;
  transition:opacity .18s cubic-bezier(.22,1,.36,1),transform .18s cubic-bezier(.22,1,.36,1)
}
#craftPop.vis{display:block}
#craftPop.open{opacity:1;transform:translateY(0) scale(1)}
#craftPop.below{transform:translateY(-6px) scale(.96);transform-origin:var(--arr-x) 0}
#craftPop.below.open{transform:translateY(0) scale(1)}
#craftPop::after{
  content:"";position:absolute;left:var(--arr-x);top:100%;margin-left:-6px;
  border:6px solid transparent;border-top-color:rgba(7,28,45,.98)
}
#craftPop.below::after{
  top:auto;bottom:100%;
  border-top-color:transparent;border-bottom-color:rgba(19,58,84,.97)
}
.cpHead{display:flex;align-items:center;gap:8px;margin-bottom:5px}
.cpIc{
  width:32px;height:32px;flex:0 0 auto;border-radius:9px;
  background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);
  display:flex;align-items:center;justify-content:center;font-size:17px
}
.cpIc canvas{position:static!important;inset:auto!important;width:30px!important;height:30px!important}
.cpTitle{flex:1;min-width:0;font-size:12.5px;font-weight:700;line-height:1.25}
.cpX{
  width:22px;height:22px;min-width:22px;border-radius:7px;
  border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);
  color:#dcecf5;font-size:11px;cursor:pointer;padding:0;line-height:1
}
.cpX:hover{background:rgba(255,255,255,.18)}
.cpDesc{margin:0 0 7px;font-size:11px;line-height:1.4;color:#cfe4ef}
.cpCost{display:flex;flex-wrap:wrap;gap:4px 7px;margin-bottom:8px;font-size:10.5px}
.cpCost em{font-style:normal;white-space:nowrap}
.cpGo{
  position:relative;overflow:hidden;
  width:100%;min-height:32px;border-radius:9px;
  border:1px solid rgba(255,255,255,.35);
  background:linear-gradient(135deg,#ffdca6,#e0922f);
  color:#2a1602;font-size:12px;font-weight:700;cursor:pointer;
  transition:filter .14s,transform .12s
}
.cpGo .cpFill{
  position:absolute;inset:0;transform-origin:left center;transform:scaleX(0);
  background:linear-gradient(135deg,#ffe2b3,#e69a35);
  pointer-events:none;z-index:0
}
.cpGo .cpLbl{position:relative;z-index:1}
.cpGo:hover:not(:disabled){filter:brightness(1.07)}
.cpGo:active:not(:disabled){transform:scale(.98)}
.cpGo:disabled{opacity:.55;cursor:default;background:rgba(255,255,255,.14);color:#b7d1df}
.cpGo.cooling{
  opacity:1;
  background:rgba(255,255,255,.14);
  color:#ffe4b8;
  border-color:rgba(255,196,107,.55)
}
.cpGo.cooling:hover{filter:brightness(1.08);border-color:rgba(255,138,122,.7)}
`;
  document.head.appendChild(st);
}

function init(d){
  if(ready)return true;
  D=d;ready=true;
  box=document.querySelector(d.container||'#ups');
  injectStyle();ensurePopover();ensure(meId());sig='';render();
  return true;
}

window.RaftUp={
  init,isReady:()=>ready,render,
  closePopover,cancelPendingCraft,
  recipes:RECIPES,addRecipe,removeRecipe,recipeById,
  hookCost:HOOK_COST,
  levels,levelsFor,newLevels:nl,getAll:()=>lvs,ensure,drop:id=>{delete lvs[id]},
  setLevels:o=>{lvs[meId()]=Object.assign(nl(),o||{});sig='';render()},
  bumpHook:id=>{const lv=ensure(id);if(lv.hook<3)lv.hook++;sig='';render();return lv.hook},
  range,hookSp
};
})();