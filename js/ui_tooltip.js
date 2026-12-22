/* ============================================================
   RIF · КАСТОМНЫЕ ПОДСКАЗКИ: заменяют стандартные браузерные
   title-тултипы на единый стиль игры.
   ============================================================ */
(function(){
'use strict';

const SHOW_DELAY = 0;
const HIDE_DELAY = 80;
const PAD = 8;

let tipEl = null;
let showTimer = null;
let hideTimer = null;
let currentTarget = null;
let lastPointer = { x: 0, y: 0 };

function injectStyle(){
  if(document.getElementById('rifTipStyle'))return;
  const st = document.createElement('style');
  st.id = 'rifTipStyle';
  st.textContent = `
#rifTip{
  --arr-x: 50%;
  position: fixed;
  z-index: 80;
  max-width: min(260px, calc(100vw - 16px));
  padding: 7px 10px;
  border-radius: 11px;
  background: linear-gradient(158deg, rgba(19,58,84,.96), rgba(7,28,45,.98));
  color: #f2fbff;
  border: 1px solid rgba(255,255,255,.24);
  box-shadow: 0 12px 30px rgba(0,10,22,.48), inset 0 1px 0 rgba(255,255,255,.16);
  backdrop-filter: blur(14px) saturate(165%);
  font-size: 11.5px;
  line-height: 1.38;
  white-space: pre-line;
  pointer-events: none;
  display: none;
  opacity: 0;
  transform: translateY(4px);
  transform-origin: var(--arr-x) 100%;
  transition: opacity .12s ease-out, transform .12s ease-out;
}
#rifTip.vis{ display: block; }
#rifTip.open{ opacity: 1; transform: translateY(0); }
#rifTip.below{
  transform: translateY(-4px);
  transform-origin: var(--arr-x) 0;
}
#rifTip.below.open{ transform: translateY(0); }
#rifTip::after{
  content: "";
  position: absolute;
  left: var(--arr-x);
  top: 100%;
  margin-left: -5px;
  border: 5px solid transparent;
  border-top-color: rgba(7,28,45,.98);
}
#rifTip.below::after{
  top: auto;
  bottom: 100%;
  border-top-color: transparent;
  border-bottom-color: rgba(19,58,84,.96);
}
#rifTip .rtTitle{
  display: block;
  font-weight: 700;
  color: #ffe2b3;
}
#rifTip .rtSub{
  display: block;
  color: #cfe4ef;
  font-size: 10.5px;
  margin-top: 2px;
}
`;
  document.head.appendChild(st);
}

function ensureTip(){
  if(tipEl)return tipEl;
  injectStyle();
  tipEl = document.createElement('div');
  tipEl.id = 'rifTip';
  tipEl.setAttribute('role', 'tooltip');
  document.body.appendChild(tipEl);
  return tipEl;
}

function detachNativeTitle(el){
  if(!el || !el.hasAttribute)return;
  if(el.hasAttribute('title')){
    const raw = el.getAttribute('title');
    if(raw && !el.dataset.rifTip){
      el.dataset.rifTip = raw;
    }
    el.removeAttribute('title');
  }
}

function findTipElement(start){
  let el = start;
  while(el && el !== document.documentElement){
    if(el.hasAttribute && el.hasAttribute('title')) detachNativeTitle(el);
    if(el.dataset && el.dataset.rifTip) return el;
    el = el.parentElement;
  }
  return null;
}

function renderTipContent(raw){
  const el = ensureTip();
  const lines = String(raw).split(/\r?\n/).filter(Boolean);
  if(lines.length <= 1){
    el.textContent = raw;
    return;
  }
  const head = document.createElement('span');
  head.className = 'rtTitle';
  head.textContent = lines[0];
  const body = document.createElement('span');
  body.className = 'rtSub';
  body.textContent = lines.slice(1).join('\n');
  el.textContent = '';
  el.append(head, body);
}

function positionTip(target){
  if(!tipEl || !target)return;
  const r = target.getBoundingClientRect();
  const pw = tipEl.offsetWidth || 180;
  const ph = tipEl.offsetHeight || 34;

  const anchorX = (r.width > 0 && r.height > 0) ? (r.left + r.width / 2) : lastPointer.x;
  const anchorTop = (r.width > 0 && r.height > 0) ? r.top : (lastPointer.y - 10);
  const anchorBot = (r.width > 0 && r.height > 0) ? r.bottom : (lastPointer.y + 14);

  let left = anchorX - pw / 2;
  left = Math.max(PAD, Math.min(left, window.innerWidth - pw - PAD));

  let top = anchorTop - ph - 8;
  let below = false;
  if(top < PAD){
    top = anchorBot + 8;
    below = true;
  }
  top = Math.max(PAD, Math.min(top, window.innerHeight - ph - PAD));

  const arrX = Math.max(12, Math.min(anchorX - left, pw - 12));
  tipEl.style.left = Math.round(left) + 'px';
  tipEl.style.top = Math.round(top) + 'px';
  tipEl.style.setProperty('--arr-x', Math.round(arrX) + 'px');
  tipEl.classList.toggle('below', below);
}

function showTipNow(target){
  if(!target || !target.dataset || !target.dataset.rifTip)return;
  clearTimeout(hideTimer);
  currentTarget = target;
  const el = ensureTip();
  renderTipContent(target.dataset.rifTip);
  el.classList.remove('open');
  el.classList.add('vis');
  positionTip(target);
  requestAnimationFrame(()=>{
    if(currentTarget === target)el.classList.add('open');
  });
}

function hideTipNow(){
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  currentTarget = null;
  if(!tipEl)return;
  tipEl.classList.remove('open');
  hideTimer = setTimeout(()=>{
    if(!currentTarget && tipEl)tipEl.classList.remove('vis');
  }, HIDE_DELAY);
}

function scheduleShow(target){
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  if(SHOW_DELAY <= 0){
    showTipNow(target);
    return;
  }
  showTimer = setTimeout(()=>showTipNow(target), SHOW_DELAY);
}

const obs = new MutationObserver(mutations=>{
  for(const m of mutations){
    if(m.type === 'attributes' && m.attributeName === 'title'){
      detachNativeTitle(m.target);
      if(currentTarget === m.target && m.target.dataset.rifTip){
        renderTipContent(m.target.dataset.rifTip);
        positionTip(m.target);
      }
    }else if(m.type === 'childList'){
      for(const node of m.addedNodes){
        if(node.nodeType !== 1)continue;
        detachNativeTitle(node);
        if(node.querySelectorAll){
          node.querySelectorAll('[title]').forEach(detachNativeTitle);
        }
      }
    }
  }
});

document.addEventListener('pointermove', e=>{
  lastPointer.x = e.clientX;
  lastPointer.y = e.clientY;
  if(e.pointerType !== 'mouse')return;
  const hit = findTipElement(e.target);
  if(hit !== currentTarget){
    if(hit) scheduleShow(hit);
    else hideTipNow();
  }
}, { passive: true });

document.addEventListener('pointerdown', e=>{
  lastPointer.x = e.clientX;
  lastPointer.y = e.clientY;
  if(e.pointerType !== 'mouse'){
    const hit = findTipElement(e.target);
    if(hit) showTipNow(hit);
    else hideTipNow();
  }else{
    hideTipNow();
  }
}, { passive: true });

document.addEventListener('focusin', e=>{
  const hit = findTipElement(e.target);
  if(hit) scheduleShow(hit);
});

document.addEventListener('focusout', hideTipNow);
window.addEventListener('scroll', hideTipNow, true);
window.addEventListener('blur', hideTipNow);
window.addEventListener('resize', ()=>{
  if(currentTarget)positionTip(currentTarget);
});

document.querySelectorAll('[title]').forEach(detachNativeTitle);
obs.observe(document.documentElement, {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: ['title']
});
})();