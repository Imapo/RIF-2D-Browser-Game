/* ============================================================
   RIF · ВВОД: клавиши, джойстик, клики по миру.
   Какие предметы ставят плиты — знает реестр RaftTiles,
   какие инструменты что делают — реестр RaftTools.
   ============================================================ */
'use strict';

const DEF_BIND = {
  up:['KeyW','ArrowUp'], down:['KeyS','ArrowDown'], left:['KeyA','ArrowLeft'], right:['KeyD','ArrowRight'],
  bag:['KeyB'], tear:['KeyG'], row:['KeyE'], mute:['KeyM'], call:['KeyR']
};
const BIND_LABEL = {
  up:'Движение вверх', down:'Движение вниз', left:'Движение влево', right:'Движение вправо',
  bag:'Рюкзак и гардероб', tear:'Разорвать ткань (удерживать)', row:'Гребок веслом',
  mute:'Звук: вкл / выкл', call:'Подозвать друга (смешной звук)'
};

function loadBinds(){
  try{
    const b = JSON.parse(localStorage.getItem('rif_binds') || 'null');
    if (b && typeof b === 'object'){
      const o = {};
      for (const k in DEF_BIND) o[k] = (Array.isArray(b[k]) && b[k].length) ? b[k].slice() : DEF_BIND[k].slice();
      return o;
    }
  }catch(e){}
  return JSON.parse(JSON.stringify(DEF_BIND));
}
let BIND = loadBinds(), capture = null, keyLocked = false;
function saveBinds(){ try{ localStorage.setItem('rif_binds', JSON.stringify(BIND)); }catch(e){} }

const down = a => { const c = BIND[a]; if (!c) return false; for (const k of c) if (keys[k]) return true; return false; };
const isAction = (code, a) => !!(BIND[a] && BIND[a].indexOf(code) >= 0);

function envKeys(){
  const k = {};
  if (down('up')){ k.KeyW = 1; k.ArrowUp = 1; }
  if (down('down')){ k.KeyS = 1; k.ArrowDown = 1; }
  if (down('left')){ k.KeyA = 1; k.ArrowLeft = 1; }
  if (down('right')){ k.KeyD = 1; k.ArrowRight = 1; }
  return k;
}
function keyName(c){
  if (!c) return '—';
  if (c.indexOf('Key') === 0) return c.slice(3);
  if (c.indexOf('Digit') === 0) return c.slice(5);
  const m = {ArrowUp:'↑', ArrowDown:'↓', ArrowLeft:'←', ArrowRight:'→', Space:'Пробел', Escape:'Esc',
    ShiftLeft:'L-Shift', ShiftRight:'R-Shift', ControlLeft:'L-Ctrl', ControlRight:'R-Ctrl',
    AltLeft:'L-Alt', AltRight:'R-Alt', Enter:'Enter', Tab:'Tab', Backspace:'⌫', Comma:',', Period:'.',
    Slash:'/', Semicolon:';', Quote:'’', BracketLeft:'[', BracketRight:']', Backslash:'\\',
    Minus:'-', Equal:'=', Backquote:'~'};
  return m[c] || c;
}
function renderBinds(){
  const box = document.getElementById('bindList');
  if (!box) return;
  box.textContent = '';
  for (const a in BIND_LABEL){
    const row = document.createElement('div');
    row.className = 'bindRow' + (capture === a ? ' cap' : '');
    const lb = document.createElement('span');
    lb.className = 'bl'; lb.textContent = BIND_LABEL[a];
    row.appendChild(lb);
    const bc = document.createElement('span'); bc.className = 'bc';
    BIND[a].forEach(code => {
      const ch = document.createElement('button');
      ch.type = 'button'; ch.className = 'chip2'; ch.title = 'Убрать клавишу';
      ch.innerHTML = '<b>' + keyName(code) + '</b><i>×</i>';
      ch.onclick = () => { BIND[a] = BIND[a].filter(c => c !== code); saveBinds(); renderBinds(); };
      bc.appendChild(ch);
    });
    const add = document.createElement('button');
    add.type = 'button'; add.className = 'chip2 add';
    add.textContent = capture === a ? 'нажмите клавишу… (Esc — отмена)' : '+ назначить';
    add.onclick = () => { capture = (capture === a ? null : a); renderBinds(); };
    bc.appendChild(add); row.appendChild(bc); box.appendChild(row);
  }
}
const _bindResetEl = document.getElementById('bindReset');
if (_bindResetEl) _bindResetEl.onclick = () => {
  BIND = JSON.parse(JSON.stringify(DEF_BIND));
  saveBinds(); capture = null; renderBinds();
  if (typeof toast === 'function') toast('Управление сброшено');
};

/* экран → мир с учётом крена палубы */
function pickWorld(px, py){
  const R = window.Raft;
  if (R && typeof R.deckInv === 'function' && typeof R.nearDeck === 'function' && R.nearDeck(px, py, TS * 1.5))
    return R.deckInv(px, py);
  return s2w(px, py);
}
/* что ставит выбранный предмет: реестр плит + две исторические секции */
function placeModeOf(sel){
  if (!sel) return null;
  const T = window.RaftTiles;
  if (T && typeof T.placeableOf === 'function'){
    const d = T.placeableOf(sel.k);
    if (d) return d.mode;
  }
  if (sel.k === 'raft_kit') return 'kit';
  if (sel.k === 'anchor') return 'anchor';
  return null;
}

function isSettingsOpen(){
  const m = (typeof modal !== 'undefined' && modal) ? modal : document.getElementById('modal');
  return !!(m && m.classList && m.classList.contains('open'));
}
function handleEscapeKey(){
  if (keyLocked) return;
  if (typeof closeCtx === 'function') try{ closeCtx(); }catch(e){}
  if (typeof closePick === 'function') try{ closePick(); }catch(e){}
  if (typeof closeShop === 'function') try{ closeShop(); }catch(e){}
  if (typeof hold !== 'undefined') hold = null;
  if (typeof tear !== 'undefined' && tear && typeof cancelTear === 'function') try{ cancelTear(); }catch(e){}
  const inGame = (typeof mode !== 'undefined') && (mode === 'play' || mode === 'pause');
  if (isSettingsOpen()){
    if (typeof setSettingsModalOpen === 'function'){ setSettingsModalOpen(false); return; }
    if (typeof closeModal === 'function') try{ closeModal(); }catch(e){}
    return;
  }
  if (inGame){
    if (typeof openModal === 'function'){ openModal('game'); return; }
    if (typeof setSettingsModalOpen === 'function'){ setSettingsModalOpen(true); return; }
  }
  if (typeof closeModal === 'function') try{ closeModal(); }catch(e){}
}

addEventListener('keydown', e => {
  if (capture){
    e.preventDefault(); e.stopPropagation();
    if (e.code !== 'Escape'){
      for (const a in BIND) if (a !== capture) BIND[a] = BIND[a].filter(c => c !== e.code);
      if (BIND[capture].indexOf(e.code) < 0) BIND[capture].push(e.code);
      saveBinds();
      if (typeof toast === 'function') toast('Назначено: ' + keyName(e.code) + ' → ' + BIND_LABEL[capture]);
    }
    capture = null; renderBinds(); return;
  }
  if (e.code === 'Escape'){ e.preventDefault(); handleEscapeKey(); return; }
  if (['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)) return;
  keys[e.code] = 1;
  if (isAction(e.code, 'mute') && !e.ctrlKey && !e.metaKey){
    if (typeof initAudio === 'function') initAudio();
    if (typeof setMute === 'function') setMute(!muted);
    return;
  }
  if (isAction(e.code, 'call') && !e.repeat && !e.ctrlKey && !e.metaKey){
    if (mode === 'play'){
      const held = typeof env !== 'undefined' && env.krakenHolds && env.krakenHolds(ME);
      if (!ME.dead && !ME.eaten && !held){
        if (typeof initAudio === 'function') initAudio();
        if (typeof funnyCall === 'function') funnyCall();
      }
    }
    return;
  }
  if (mode !== 'play' || ME.eaten || ME.dead) return;
  if (isAction(e.code, 'bag') && !e.repeat && !e.ctrlKey && !e.metaKey){
    if (INV && INV.isReady()) INV.toggle();
    return;
  }
  if (isAction(e.code, 'row') && !e.repeat && !e.ctrlKey && !e.metaKey){
    if (window.RaftTools) RaftTools.rowToCursor();
    return;
  }
  if (isAction(e.code, 'tear') && !e.repeat && !tear) beginTearByG();
  if ((e.ctrlKey || e.metaKey) && ['KeyS','KeyW','KeyD','KeyA','KeyP','KeyF'].includes(e.code)) e.preventDefault();
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
}, true);

addEventListener('keyup', e => {
  keys[e.code] = 0;
  if (isAction(e.code, 'tear') && tear && tear.hold) cancelTear();
});

function joyAnchor(){
  const r = H < 500 ? 40 : 54;
  return {x:Math.max(r + 16, Math.min(W * .24, 120)), y:Math.max(H * .42, H - 66 - (H < 500 ? 74 : 112)), r};
}

cv.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (mode !== 'play' || !lReady() || ME.eaten || ME.dead) return;
  closeCtx();
  const it = LOOT.itemAt(e.clientX, e.clientY, 32);
  if (it && Math.hypot(it.x - ME.x, it.y - ME.y) <= Math.max(TEAR_REACH, range())){
    openCtx(e.clientX, e.clientY, {type:'world'}, it); return;
  }
  if (it){ toast('Подойди ближе к находке'); sfx('no'); }
});

cv.addEventListener('pointerdown', e => {
  if (mode !== 'play' || !lReady() || ME.eaten || ME.dead) return;
  if (e.button === 2) return;
  closeCtx();
  if (tear){ cancelTear(); return; }
  cv.setPointerCapture(e.pointerId);
  mouseDown = true; mouse.x = e.clientX; mouse.y = e.clientY; mouse.has = true;
  const p = pickWorld(e.clientX, e.clientY);
  const ctx = {x:e.clientX, y:e.clientY, wx:p.x, wy:p.y,
               ang:Math.atan2(p.y - ME.y, p.x - ME.x), touch:e.pointerType === 'touch'};

  /* выбранный предмет ставит плиту — тип определяет реестр */
  const sel = INV && INV.isReady && INV.selected ? INV.selected() : null;
  const mode0 = placeModeOf(sel);
  if (mode0){
    mouseDown = false;
    const tx = Math.round(p.x / TS), ty = Math.round(p.y / TS), k = tx + ',' + ty;
    if (inReach(tx, ty) && !S.tiles.has(k) && isAdj(tx, ty)){
      PLR.act(ME, 'chop', Math.atan2(ty * TS - ME.y, tx * TS - ME.x));
      sfxMe('swing', null, 1, ME.x, ME.y);
      if (NET.on && !NET.host) NET.send('act', {a:'tile', tx, ty, mode:mode0, from:ME.id});
      else tileAction(tx, ty, mode0, ME.id);
      return;
    }
    return;
  }

  if (window.RaftTools && RaftTools.tryHold(ctx)){ mouseDown = holdsTool(ME.id, 'hammer'); return; }

  const it = LOOT.itemAt(e.clientX, e.clientY, e.pointerType === 'touch' ? 46 : 34);
  if (it){
    mouseDown = false;
    if (LOOT.hookItem(it)) PLR.act(ME, 'throw', Math.atan2(it.y - ME.y, it.x - ME.x));
    else toast('Слишком далеко — подплыви ближе');
    return;
  }

  if (e.pointerType === 'touch'){
    const a = joyAnchor(), inB = Math.hypot(e.clientX - a.x, e.clientY - a.y) <= a.r + 12,
          busy = !!(joy && joy.id !== e.pointerId);
    if (inB && !busy){
      const tr = a.r * .8;
      let vx = (e.clientX - a.x) / tr, vy = (e.clientY - a.y) / tr;
      const l = Math.hypot(vx, vy);
      if (l > 1){ vx /= l; vy /= l; }
      mouseDown = false;
      joy = {id:e.pointerId, ox:a.x, oy:a.y, r:a.r, vx, vy};
      return;
    }
  }

  if (window.RaftTools && RaftTools.tryTap(ctx)) return;
  if (wReady() && WORLD.hit(e.clientX, e.clientY)){ mouseDown = false; return; }
  const w = s2w(e.clientX, e.clientY);
  fx.push({x:w.x, y:w.y, t:0, ring:1, under:true});
});

cv.addEventListener('pointermove', e => {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.has = true;
  if (hold){
    const w = pickWorld(e.clientX, e.clientY);
    if (Math.round(w.x / TS) !== hold.tx || Math.round(w.y / TS) !== hold.ty) hold = null;
  }
  if (joy && e.pointerId === joy.id){
    const tr = joy.r * .8;
    let vx = (e.clientX - joy.ox) / tr, vy = (e.clientY - joy.oy) / tr;
    const l = Math.hypot(vx, vy);
    if (l > 1){ vx /= l; vy /= l; }
    joy.vx = vx; joy.vy = vy;
  }
});
cv.addEventListener('pointerleave', () => { mouse.has = false; });
['pointerup','pointercancel'].forEach(n => cv.addEventListener(n, e => {
  mouseDown = false; hold = null;
  if (joy && e.pointerId === joy.id) joy = null;
}));