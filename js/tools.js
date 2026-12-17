/* ============================================================
   RIF · ИНСТРУМЕНТЫ (js/tools.js)
   Реестр того, что игрок держит в руках: копьё, киянка, крюк, весло.
   Подключать ПОСЛЕ net-sync.js и ДО enemy_*.js / boot.js.

   ВЕСЛО: гребок только стоя на плоту и если лопасть достаёт до
   открытой воды. Продольная составляющая даёт ход, поперечная —
   курс. Крен от гребка — короткий импульс через Raft.nudgeRoll,
   ограниченный самой палубой: доски не уходят из-под ног.
   ============================================================ */
(function(){
'use strict';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const TOOLS = Object.create(null);
const ITEM2TOOL = Object.create(null);

const me = () => (typeof ME !== 'undefined' && ME) ? ME : null;
const PLR = () => window.RaftPlayer || null;
const INVc = () => window.RaftInv || null;
const LOOTc = () => window.RaftLoot || null;
const UPGc = () => window.RaftUp || null;
const RAFT = () => window.Raft || null;
const netOn = () => !!(typeof NET !== 'undefined' && NET && NET.on);
const isHost = () => !netOn() || !!NET.host;
const send = (t, d) => { if (netOn() && typeof NET.send === 'function') NET.send(t, d); };
const T = () => typeof tm === 'number' ? tm : 0;
const say = t => { if (typeof toast === 'function') toast(t); };
const snd = (n, k, q, x, y) => { if (typeof sfxMe === 'function') sfxMe(n, k, q, x, y); };
const beep = n => { if (typeof sfx === 'function') sfx(n); };
const burst = (x, y, c, n, s, l) => { if (typeof burstAt === 'function') burstAt(x, y, c, n, s, l); };
const puff = (x, y, vx, vy, col, sz, life) => {
  if (typeof parts !== 'undefined' && Array.isArray(parts))
    parts.push({x, y, vx, vy, g: 34, life, max: life, col, sz});
};
const noise = (x, y, a) => { try { if (typeof canNoise === 'function' && canNoise()) WORLD.noise(x, y, a); } catch(e){} };
const baseSpeed = () => typeof RAFT_SPEED === 'number' ? RAFT_SPEED : 26;
const anchored = () => typeof S !== 'undefined' && S && !!S.anchored;
const onRaft = p => (typeof raftAt === 'function') ? !!raftAt(p.x, p.y) : true;

/* ---------- весло ---------- */
const ROW_CD = .55;
const ROW_POWER = 18;
const ROW_SIDE = 26, ROW_SIDEF = .9;
const ROW_MAX = 38, BOOST_MIN = -52, BOOST_TAU = 2.2;
const OAR_REACH = 54;
const OAR_HAND = 42, OAR_ICON = 2.5;
const ROLL_KICK = .022;    // импульс крена за гребок, рад/с — палуба сама его ограничит

const oar = {boost: 0, stam: 100, cd: 0, pend: null, lastWarn: 0};
const strokeSeen = new Map();

/* ---------- каноническая геометрия весла (длина 60) ---------- */
function oarShape(c, len, opt){
  opt = opt || {};
  const k = (typeof len === 'number' && len > 0 ? len : OAR_HAND) / 60;
  c.save();
  c.scale(k, k);
  if (opt.center) c.translate(-16, 0);
  const u = opt.swing ? clamp(opt.swing, 0, 1) : 0;
  if (opt.swing) c.rotate(-.42 + u * .95);
  c.lineCap = 'round'; c.lineJoin = 'round';

  const sg = c.createLinearGradient(-14, -2, 30, 2);
  sg.addColorStop(0, '#6b4a26'); sg.addColorStop(.45, '#c0904f'); sg.addColorStop(1, '#8a6132');
  c.strokeStyle = sg; c.lineWidth = 3.8;
  c.beginPath(); c.moveTo(-14, 0); c.lineTo(30, 0); c.stroke();

  c.strokeStyle = '#4a3218'; c.lineWidth = 4.6;
  c.beginPath(); c.moveTo(-14, 0); c.lineTo(-6, 0); c.stroke();
  c.strokeStyle = 'rgba(200,164,105,.9)'; c.lineWidth = 1.1;
  c.beginPath(); c.moveTo(-12.6, -1.7); c.lineTo(-11.2, 1.7); c.moveTo(-10.2, -1.7); c.lineTo(-8.8, 1.7); c.stroke();

  c.strokeStyle = 'rgba(255,232,190,.4)'; c.lineWidth = 1.1;
  c.beginPath(); c.moveTo(-5, -1.3); c.lineTo(28, -1.3); c.stroke();

  c.strokeStyle = '#c8a469'; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(24, -2.3); c.lineTo(27, 2.3); c.moveTo(28, -2.3); c.lineTo(31, 2.3); c.stroke();

  c.save(); c.translate(36, 0);
  const bg = c.createLinearGradient(-9, -9, 9, 9);
  bg.addColorStop(0, '#d09a55'); bg.addColorStop(.5, '#a9743a'); bg.addColorStop(1, '#6d4720');
  c.fillStyle = bg;
  c.beginPath();
  c.moveTo(-9, -3.4); c.quadraticCurveTo(1, -9.6, 7.4, -6.4);
  c.quadraticCurveTo(9.6, 0, 7.4, 6.4); c.quadraticCurveTo(1, 9.6, -9, 3.4);
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(46,28,10,.85)'; c.lineWidth = 1.3; c.stroke();
  c.strokeStyle = 'rgba(70,44,18,.4)'; c.lineWidth = .9;
  c.beginPath(); c.moveTo(-6, 0); c.lineTo(7.4, 0); c.stroke();
  c.strokeStyle = 'rgba(255,236,198,.35)'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(-5, -4.4); c.quadraticCurveTo(1.6, -7, 6.4, -4.6); c.stroke();
  c.restore();

  if (opt.swing){
    const sw = Math.sin(u * Math.PI);
    if (sw > .2){
      c.globalAlpha = sw * .34; c.strokeStyle = '#dff2fb'; c.lineWidth = 2.2;
      c.beginPath(); c.arc(36, 0, 13, -1.2, 1.2); c.stroke(); c.globalAlpha = 1;
    }
  }
  c.restore();
}
function oarIcon(c, r){
  c.save(); c.rotate(-.62); oarShape(c, (r || 14) * OAR_ICON, {center: true}); c.restore();
}

/* ---------- вид инструментов в руке ---------- */
const VISUAL = {
  spear: {rest: -1.05, draw(g, o){
    g.lineCap = 'round';
    const sg = g.createLinearGradient(-9, 0, 26, 0);
    sg.addColorStop(0, '#6b4a26'); sg.addColorStop(.5, '#a9793f'); sg.addColorStop(1, '#8a6132');
    g.strokeStyle = sg; g.lineWidth = 2.1; g.beginPath(); g.moveTo(-9, 0); g.lineTo(26, 0); g.stroke();
    g.strokeStyle = '#5a3d1f'; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(-1, 0); g.lineTo(3, 0); g.moveTo(6, 0); g.lineTo(8.4, 0); g.stroke();
    g.fillStyle = '#cfd8de';
    g.beginPath(); g.moveTo(25, 0); g.lineTo(28.4, -3.4); g.lineTo(36, 0); g.lineTo(28.4, 3.4); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(30,40,48,.6)'; g.lineWidth = .7; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.moveTo(27, 0); g.lineTo(34, 0); g.stroke();
    g.fillStyle = '#c0392b';
    g.beginPath(); g.moveTo(-9, 0); g.quadraticCurveTo(-12, 3, -14, 1.6); g.quadraticCurveTo(-12, .6, -9, 0); g.fill();
    if (o && o.swing > 0){
      g.globalAlpha = o.swing * .55; g.strokeStyle = '#eaf7ff'; g.lineWidth = 1.7;
      g.beginPath(); g.moveTo(16, -3); g.lineTo(45, 0); g.lineTo(16, 3); g.stroke();
      g.globalAlpha = o.swing * .3; g.lineWidth = 3.4;
      g.beginPath(); g.moveTo(6, 0); g.lineTo(40, 0); g.stroke(); g.globalAlpha = 1;
    }
  }},
  hammer: {rest: -.95, draw(g, o){
    const sw = o && o.swing ? Math.sin(Math.min(1, o.swing) * Math.PI) : 0;
    g.rotate(-sw * 1.15); g.lineCap = 'round';
    const hg = g.createLinearGradient(-9, 0, 14, 0);
    hg.addColorStop(0, '#6b4a26'); hg.addColorStop(.5, '#a9793f'); hg.addColorStop(1, '#8a6132');
    g.strokeStyle = hg; g.lineWidth = 2.7; g.beginPath(); g.moveTo(-9, 0); g.lineTo(14, 0); g.stroke();
    g.strokeStyle = '#4a3218'; g.lineWidth = 3.1; g.beginPath(); g.moveTo(-9, 0); g.lineTo(-4.4, 0); g.stroke();
    g.strokeStyle = 'rgba(255,228,186,.32)'; g.lineWidth = .7;
    g.beginPath(); g.moveTo(-8, -.9); g.lineTo(12, -.9); g.stroke();
    g.save(); g.translate(17.5, 0);
    const mg = g.createLinearGradient(-6.2, 0, 6.2, 0);
    mg.addColorStop(0, '#6d4720'); mg.addColorStop(.3, '#c08b4a');
    mg.addColorStop(.58, '#a9743a'); mg.addColorStop(1, '#5f3d1c');
    g.fillStyle = mg; g.beginPath(); g.roundRect(-6.2, -11.4, 12.4, 22.8, 3.4); g.fill();
    g.strokeStyle = 'rgba(46,28,10,.8)'; g.lineWidth = 1; g.stroke();
    for (const s of [-1, 1]){
      g.fillStyle = '#9a6c34'; g.beginPath(); g.ellipse(0, s * 10.6, 5.5, 2.3, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(58,34,12,.65)'; g.lineWidth = .7;
      g.beginPath(); g.ellipse(0, s * 10.6, 3.3, 1.3, 0, 0, TAU); g.stroke();
      g.beginPath(); g.ellipse(0, s * 10.6, 1.5, .6, 0, 0, TAU); g.stroke();
    }
    g.strokeStyle = 'rgba(52,32,12,.5)'; g.lineWidth = 1.5;
    for (const y of [-6.6, 6.6]){ g.beginPath(); g.moveTo(-5.7, y); g.lineTo(5.7, y); g.stroke(); }
    g.strokeStyle = 'rgba(70,44,18,.3)'; g.lineWidth = .6;
    for (const x of [-2.6, 0, 2.6]){ g.beginPath(); g.moveTo(x, -8.2); g.lineTo(x, 8.2); g.stroke(); }
    g.fillStyle = 'rgba(40,24,8,.5)'; g.beginPath(); g.roundRect(-6.2, -1.6, 2.4, 3.2, .8); g.fill();
    g.restore();
    if (sw > .15){
      g.globalAlpha = sw * .4; g.strokeStyle = '#ffd9a8'; g.lineWidth = 2;
      g.beginPath(); g.arc(17.5, 0, 15, -1.1, 1.1); g.stroke(); g.globalAlpha = 1;
    }
  }},
  hook: {rest: -.75, draw(g, o){
    g.lineCap = 'round';
    g.strokeStyle = '#7a5a30'; g.lineWidth = 2; g.beginPath(); g.moveTo(-5, 0); g.lineTo(19, 0); g.stroke();
    g.strokeStyle = '#4a5359'; g.lineWidth = 1.7;
    g.beginPath(); g.moveTo(19, 0); g.quadraticCurveTo(25, -.4, 24, 5); g.quadraticCurveTo(23.4, 7.6, 20.4, 7); g.stroke();
    g.strokeStyle = '#d8c69a'; g.lineWidth = 1.1;
    g.beginPath(); g.moveTo(1, 0); g.quadraticCurveTo(7, 9 + Math.sin((o && o.t || 0) * 3) * .8, 16, 2.2); g.stroke();
  }},
  oar: {rest: -.5, draw(g, o){ oarShape(g, OAR_HAND, {swing: o && o.swing ? o.swing : 0}); }}
};

/* ---------- хелперы ---------- */
function aimAngle(ctx){
  const p = me(); if (!p) return 0;
  if (ctx && typeof ctx.ang === 'number') return ctx.ang;
  if (typeof mouse !== 'undefined' && mouse.has){
    const R = RAFT();
    let w = null;
    if (R && typeof R.deckInv === 'function' && onRaft(p)) w = R.deckInv(mouse.x, mouse.y);
    else if (typeof s2w === 'function') w = s2w(mouse.x, mouse.y);
    if (w){
      const dx = w.x - p.x, dy = w.y - p.y;
      if (Math.hypot(dx, dy) > 6) return Math.atan2(dy, dx);
    }
  }
  return p.f < 0 ? Math.PI : 0;
}
function oarWater(p, ang){
  if (typeof raftAt !== 'function') return {x: p.x + Math.cos(ang) * 26, y: p.y + Math.sin(ang) * 26};
  const c = Math.cos(ang), s = Math.sin(ang);
  for (let t = 12; t <= OAR_REACH; t += 4){
    const x = p.x + c * t, y = p.y + s * t;
    if (!raftAt(x, y)) return {x, y};
  }
  return null;
}
function toolOf(p){ return p && p.hold ? TOOLS[p.hold.main] || null : null; }
function current(){ return toolOf(me()); }

function ensureHand(){
  const p = me(), pl = PLR(), I = INVc();
  if (!p || !pl || p.dead || p.eaten || p.tear) return;
  if (!I || typeof I.isReady !== 'function' || !I.isReady() || typeof I.selected !== 'function') return;
  let sel; try { sel = I.selected(); } catch(e){ return; }
  if (!sel || !sel.k) return;
  const id = ITEM2TOOL[sel.k];
  if (!id || !TOOLS[id] || TOOLS[id].mode === 'off') return;
  if (p.hold && p.hold.main !== id) pl.hold(p, {main: id, off: p.hold.off});
}
function ensureBelt(itemKey){
  const I = INVc();
  if (!I || typeof I.getSlots !== 'function' || typeof I.toBelt !== 'function') return;
  try {
    if (typeof I.countBelt === 'function' && I.countBelt(itemKey) > 0) return;
    if (typeof I.beltFree === 'function' && I.beltFree() < 0) return;
    const slots = I.getSlots();
    for (let i = 0; i < slots.length; i++){
      if (slots[i] && slots[i].k === itemKey){ I.toBelt(i); if (typeof I.refresh === 'function') I.refresh(); return; }
    }
  } catch(e){}
}

/* ---------- копьё ---------- */
function spearUse(ang){
  const p = me(); if (!p) return false;
  if (typeof holdsTool === 'function' && !holdsTool(p.id, 'spear')){
    say('Копьё должно быть в выбранном слоте пояса'); beep('no'); return false;
  }
  if (p.act && p.act.kind === 'thrust') return false;
  const pl = PLR(); if (!pl) return false;
  pl.act(p, 'thrust', ang);
  snd('swing', null, 1, p.x, p.y);
  if (p.sw) burst(p.x, p.y + 6, '#dff2fb', 5, 70, .3);
  return true;
}
function spearImpact(){
  const p = me(), pl = PLR(); if (!p || !pl) return false;
  const tip = pl.spearTip(p, T());
  let hit = false;
  if (typeof wReady === 'function' && wReady()){
    if (netOn() && !isHost()) send('act', {a: 'strike', from: p.id, x: Math.round(tip.x), y: Math.round(tip.y)});
    else hit = WORLD.strikeFrom(p.id, tip.x, tip.y);
  }
  if (hit){
    if (typeof shake === 'number') shake = Math.max(shake, 5);
    burst(tip.x, tip.y, '#8a3a52', 12, 150, .55);
    burst(tip.x, tip.y, '#ffd9d3', 5, 90, .35);
    if (typeof fx !== 'undefined' && Array.isArray(fx)) fx.push({x: tip.x, y: tip.y, t: 0, ring: 1});
  } else {
    snd('spearmiss', null, 1, tip.x, tip.y);
    burst(tip.x, tip.y, p.sw ? '#dff2fb' : '#eaf7ff', 5, 70, .3);
  }
  return hit;
}

/* ---------- киянка ---------- */
function hammerDown(ctx){
  const p = me(); if (!p) return true;
  const ts = window.TS || 44;
  const tx = Math.round(ctx.wx / ts), ty = Math.round(ctx.wy / ts), k = tx + ',' + ty;
  if (typeof inReach === 'function' && !inReach(tx, ty)) return true;
  if (!S.tiles.has(k)) return true;
  if (S.tiles.size <= 1){ say('Последнюю плиту не разобрать'); beep('no'); return true; }
  if (typeof hold !== 'undefined') hold = {k, tx, ty, t: 0, next: 0};
  return true;
}
function hammerSwing(tx, ty){
  const p = me(), pl = PLR(); if (!p) return false;
  const ts = window.TS || 44, wy = ty * ts;
  if (pl) pl.act(p, 'chop', Math.atan2(wy - p.y, tx * ts - p.x));
  snd('hammer', null, 1, p.x, p.y);
  if (typeof shake === 'number') shake = Math.max(shake, 2.6);
  const cx = tx * ts + (Math.random() - .5) * 18, cy = wy + (Math.random() - .5) * 18;
  burst(cx, cy, '#c18d58', 6, 95, .42);
  burst(cx, cy, '#e8d2b4', 3, 60, .3);
  if (typeof fx !== 'undefined' && Array.isArray(fx)) fx.push({x: cx, y: cy, t: 0, ring: 1});
  return true;
}

/* ---------- весло ---------- */
function warnOnce(msg){
  if (T() - oar.lastWarn > 4){ oar.lastWarn = T(); say(msg); beep('no'); }
}
function rowStroke(ang){
  const p = me(), pl = PLR(); if (!p || !pl || p.dead || p.eaten) return false;
  if (oar.cd > 0) return false;
  if (p.act && p.act._tool === 'oar') return false;
  if (!onRaft(p)){ warnOnce('🛶 Гребти можно только стоя на плоту'); return false; }
  const w = oarWater(p, ang);
  if (!w){ warnOnce('Весло упирается в доски — греби с края плота'); return false; }
  pl.act(p, 'chop', ang);
  p.act._tool = 'oar';
  oar.cd = ROW_CD;
  oar.pend = {ang, wx: w.x, wy: w.y};
  snd('swing', null, .45, p.x, p.y);
  return true;
}
/* у какого борта гребут — тот и проседает; амплитуду держит палуба */
function rowTilt(x, y){
  const R = RAFT();
  const t = (R && typeof R.tiles === 'function') ? R.tiles() : [...S.tiles].map(k => k.split(',').map(Number));
  if (!t.length) return 0;
  const size = window.TS || 44;
  const side = (v, i) => {
    const c = t.map(q => q[i]), lo = Math.min(...c), hi = Math.max(...c);
    return clamp((v / size - (lo + hi) / 2) / ((hi - lo + 1) / 2), -1, 1);
  };
  return side(x, 0) * side(y, 1);
}
function applyRow(ang, x, y){
  const R = RAFT();
  if (anchored()) return;
  const fwd = Math.cos(ang), side = Math.sin(ang);
  oar.boost = clamp(oar.boost + ROW_POWER * fwd, BOOST_MIN, ROW_MAX);
  if (R && typeof R.pushSide === 'function') R.pushSide(ROW_SIDE * ROW_SIDEF * side);
  const kick = rowTilt(x, y) * ROLL_KICK;
  if (R && typeof R.nudgeRoll === 'function') R.nudgeRoll(kick);
  else if (typeof RPO !== 'undefined' && RPO) RPO.va = clamp(RPO.va + kick, -.06, .06);
}
function rowImpact(ang, wx, wy){
  const p = me(); if (!p) return;
  if (anchored()){ warnOnce('⚓ Якорь опущен — сначала подними его'); }
  else if (isHost()) applyRow(ang, wx, wy);
  else send('act', {a: 'row', from: p.id, ang: +ang.toFixed(3)});
  rowVisual(ang, wx, wy, p.x, p.y, p.id);
  if (isHost()) send('we', {_tool: 1, e: 'row', id: p.id, ang: +ang.toFixed(3), x: Math.round(wx), y: Math.round(wy)});
}
function rowVisual(ang, bx, by, px, py, who){
  const p = me();
  const local = (who == null) || (p && who === p.id);
  const x = typeof bx === 'number' ? bx : px + Math.cos(ang) * 26;
  const y = typeof by === 'number' ? by : py + Math.sin(ang) * 26;
  burst(x, y, '#bfeeff', 6, 72, .42);
  burst(x, y, '#eaf7ff', 3, 48, .3);
  if (typeof fx !== 'undefined' && Array.isArray(fx)) fx.push({x, y, t: 0, ring: 1, under: 1});
  for (let i = 0; i < 4; i++){
    puff(x + (Math.random() - .5) * 8, y, (Math.random() - .5) * 26 - Math.cos(ang) * 18,
      -8 - Math.random() * 14, '#dff2fb', 1.3, .35 + Math.random() * .2);
  }
  if (local) snd('stroke', null, .9, x, y);
  noise(x, y, .10);
}
function hostRow(d){
  if (!isHost() || !d) return;
  const id = d.from != null ? d.from : d.id;
  const t = performance.now();
  if (t - (strokeSeen.get(id) || 0) < 220) return;
  const q = (typeof pById === 'function' && pById(id)) || null;
  if (!q || q.dead || q.eaten || !onRaft(q)) return;
  const ang = typeof d.ang === 'number' && isFinite(d.ang) ? d.ang : 0;
  const w = oarWater(q, ang);
  if (!w) return;
  strokeSeen.set(id, t);
  applyRow(ang, w.x, w.y);
  rowVisual(ang, w.x, w.y, q.x, q.y, id);
  send('we', {_tool: 1, e: 'row', id, ang: +ang.toFixed(3), x: Math.round(w.x), y: Math.round(w.y)});
}
function rowOverlay(g){
  const p = me(); if (!p || p.dead || p.eaten) return;
  const z = typeof ZOOM === 'number' ? ZOOM : 1;
  const R = RAFT();
  const base = (R && typeof R.deckMap === 'function' && onRaft(p)) ? R.deckMap(p.x, p.y) : {x: (p.x - cam.x) * z + W / 2, y: (p.y - cam.y) * z + H / 2};
  const px = base.x, py = base.y;
  const Rr = Math.max(19, 25 * z);
  const a = aimAngle(), fwd = Math.cos(a);
  const usable = onRaft(p) && !!oarWater(p, a);
  g.save();
  g.translate(px + Math.cos(a) * (Rr + 13 * z), py + Math.sin(a) * (Rr + 13 * z));
  g.rotate(a);
  g.fillStyle = !usable ? 'rgba(150,166,178,.75)'
    : (fwd > .25 ? 'rgba(95,208,200,.9)' : (fwd < -.25 ? 'rgba(255,138,122,.9)' : 'rgba(255,215,106,.85)'));
  g.beginPath(); g.moveTo(8 * z, 0); g.lineTo(-5 * z, -5 * z); g.lineTo(-2 * z, 0); g.lineTo(-5 * z, 5 * z); g.closePath(); g.fill();
  g.restore();
}

/* ---------- предмет и рецепт ---------- */
function registerItemMeta(d){
  if (!d.item) return;
  const L = LOOTc(); if (!L) return;
  if (L.NAME && !L.NAME[d.item]) L.NAME[d.item] = d.n;
  if (L.TOOL && !L.TOOL[d.item]) L.TOOL[d.item] = {n: d.n, tool: d.id};
  if (typeof d.iconAt === 'function' && typeof L.register === 'function'){
    try { L.register(d.item, {name: d.n, tool: d.id, draw: (c, k, r) => d.iconAt(c, r || 14)}); } catch(e){}
  }
}
function registerRecipe(d){
  if (!d.craft || !d.item) return;
  const r = Object.assign({id: d.item, n: d.shopName || d.n, d: d.desc || ''}, d.craft);
  if (typeof d.icon2d === 'function') r.icon2d = d.icon2d;
  const U = UPGc(); if (!U) return;
  if (typeof U.addRecipe === 'function'){ U.addRecipe(r); return; }
  if (Array.isArray(U.recipes) && !U.recipes.some(x => x && x.id === r.id)){
    U.recipes.push(r);
    if (typeof U.render === 'function') U.render();
  }
}
function craft(itemKey){
  if (typeof doCraft === 'function'){ doCraft(itemKey); setTimeout(() => { ensureBelt(itemKey); ensureHand(); }, 80); }
}

/* ---------- реестр ---------- */
function register(def){
  if (!def || typeof def.id !== 'string') return null;
  const d = Object.assign({mode: 'tap', cd: .4, rest: -.6}, def);
  TOOLS[d.id] = d;
  if (d.item) ITEM2TOOL[d.item] = d.id;
  const pl = PLR();
  if (pl && typeof pl.registerHeld === 'function' && typeof d.draw === 'function')
    pl.registerHeld(d.id, {n: d.n || d.id, rest: d.rest, draw: d.draw});
  registerItemMeta(d);
  registerRecipe(d);
  return d;
}

register({id: 'spear', item: 't_spear', n: 'Копьё', mode: 'tap',
  rest: VISUAL.spear.rest, draw: VISUAL.spear.draw,
  craft: {cost: {wood: 10, stone: 1, rope: 2}, tool: 1},
  onTap(ctx){ return spearUse(ctx.ang); }});
register({id: 'hammer', item: 't_hammer', n: 'Киянка', mode: 'hold',
  rest: VISUAL.hammer.rest, draw: VISUAL.hammer.draw,
  craft: {cost: {wood: 10, rope: 2}, tool: 1},
  onHoldDown: hammerDown});
register({id: 'hook', n: 'Крюк', mode: 'off', rest: VISUAL.hook.rest, draw: VISUAL.hook.draw});
register({
  id: 'oar', item: 't_oar', n: 'Весло', shopName: 'Примитивное весло', mode: 'tap',
  rest: VISUAL.oar.rest, draw: VISUAL.oar.draw,
  iconAt: (c, r) => oarIcon(c, r), icon2d: c => oarIcon(c, 14),
  desc: 'С края плота держи ЛКМ или E: восток — разгон, запад — задний ход, поперёк — меняешь курс.',
  craft: {cost: {wood: 4, rope: 2}, tool: 1},
  onTap(ctx){ return rowStroke(ctx.ang); },
  overlay: rowOverlay
});

function tryHold(ctx){
  const d = current();
  if (!d || d.mode !== 'hold') return false;
  return d.onHoldDown ? d.onHoldDown(ctx) !== false : true;
}
function tryTap(ctx){
  const d = current();
  if (!d || d.mode !== 'tap' || typeof d.onTap !== 'function') return false;
  return d.onTap(ctx) !== false;
}
function use(id, ang){
  if (id === 'spear') return spearUse(ang);
  if (id === 'oar') return rowStroke(ang);
  const d = TOOLS[id];
  return d && typeof d.onTap === 'function' ? d.onTap({ang}) !== false : false;
}
function impact(id){
  if (id === 'spear') return spearImpact();
  const d = TOOLS[id];
  return d && typeof d.onImpact === 'function' ? d.onImpact() : false;
}
function swing(id, tx, ty){
  if (id === 'hammer') return hammerSwing(tx, ty);
  const d = TOOLS[id];
  return d && typeof d.onSwing === 'function' ? d.onSwing(tx, ty) : false;
}
function rowToCursor(){ const d = current(); if (d && d.id === 'oar') rowStroke(aimAngle()); }

function tick(dt){
  oar.cd = Math.max(0, oar.cd - dt);
  oar.boost *= Math.exp(-dt / BOOST_TAU);
  if (Math.abs(oar.boost) < .05) oar.boost = 0;
  ensureHand();
  const p = me(); if (!p) return;
  const a = p.act;
  if (a && a._tool === 'oar' && !a.done && a.t / a.dur >= .42){
    a.done = true; const q = oar.pend; oar.pend = null; if (q) rowImpact(q.ang, q.wx, q.wy);
  }
  if (!a && oar.pend){ const q = oar.pend; oar.pend = null; rowImpact(q.ang, q.wx, q.wy); }
  const d = toolOf(p);
  if (d && d.id === 'oar' && typeof mouseDown !== 'undefined' && mouseDown && !p.dead && !p.eaten &&
      !(typeof tear !== 'undefined' && tear)) rowStroke(aimAngle());
}
function drawOverlay(g){
  const d = current();
  if (d && typeof d.overlay === 'function'){ try { d.overlay(g); } catch(e){} }
}

function netState(){ return {b: +oar.boost.toFixed(1)}; }
function applyState(s){
  if (!s || isHost()) return;
  if (typeof s.b === 'number' && isFinite(s.b)) oar.boost = clamp(s.b, BOOST_MIN, ROW_MAX);
}
function applyEvent(d){
  if (!d || !d._tool) return false;
  if (d.e === 'row'){
    const p = me();
    if (p && d.id === p.id) return true;
    const q = (typeof pById === 'function' && pById(d.id)) || null;
    rowVisual(d.ang || 0, d.x, d.y, q ? q.x : 0, q ? q.y : 0, d.id);
  }
  return true;
}
function applyNetMessage(d){
  if (!d || d.a !== 'row') return false;
  hostRow(d); return true;
}

const wrapped = {};
function wrapOnce(name, make){
  const cur = window[name];
  if (typeof cur !== 'function' || cur === wrapped[name]) return;
  try { const w = make(cur); window[name] = w; wrapped[name] = w; } catch(e){}
}
let enemyWrap = null;
function ensureHooks(){
  wrapOnce('applyWe', orig => function(d){
    if (d && d._tool){ applyEvent(d); return; }
    return orig.apply(this, arguments);
  });
  wrapOnce('packSt', orig => function(){
    const b = orig.apply(this, arguments) || {};
    if (isHost()) b.oar = netState();
    return b;
  });
  wrapOnce('unpackSt', orig => function(d){
    const r = orig.apply(this, arguments);
    if (d && d.oar) applyState(d.oar);
    return r;
  });
  wrapOnce('drawOverlay', orig => function(){
    const r = orig.apply(this, arguments);
    try { if (typeof mode === 'undefined' || mode === 'play') drawOverlay(g); } catch(e){}
    return r;
  });
  wrapOnce('applyHold', orig => function(){
    const r = orig.apply(this, arguments);
    try { ensureHand(); } catch(e){}
    return r;
  });
  const ES = window.EnemySystem;
  if (ES && typeof ES.applyNetMessage === 'function' && ES.applyNetMessage !== enemyWrap){
    const orig = ES.applyNetMessage;
    enemyWrap = function(d){ if (applyNetMessage(d)) return; return orig.apply(this, arguments); };
    ES.applyNetMessage = enemyWrap;
  }
}
function reset(){
  oar.boost = 0; oar.stam = 100; oar.cd = 0; oar.pend = null; oar.lastWarn = 0; strokeSeen.clear();
}

let prev = performance.now();
function frame(now){
  const dt = Math.min(.05, Math.max(0, (now - prev) / 1000)); prev = now;
  ensureHooks();
  if (typeof mode === 'undefined' || mode === 'play') tick(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
ensureHooks();

window.RaftTools = {
  register, get: id => TOOLS[id] || null, list: () => Object.keys(TOOLS),
  current, tryHold, tryTap, use, impact, swing, rowToCursor, craft,
  oarShape, oarIcon, tick, drawOverlay, reset,
  speedBoost: () => oar.boost,
  stamina: () => oar.stam,
  netState, applyState, applyEvent, applyNetMessage,
  debug(){
    const p = me(), U = UPGc(), L = LOOTc(), R = RAFT(), box = document.getElementById('ups');
    const a = aimAngle();
    return {
      held: p && p.hold ? p.hold.main : null,
      tool: current() ? current().id : null,
      onRaft: p ? onRaft(p) : null,
      bladeInWater: p ? !!oarWater(p, a) : null,
      boost: +oar.boost.toFixed(2),
      speed: typeof raftSpeed === 'function' ? +raftSpeed().toFixed(1) : null,
      driftY: R ? +R.driftY().toFixed(1) : null,
      sideVel: R ? +R.sideVel().toFixed(1) : null,
      rollDeg: R && R.deckAngle ? +(R.deckAngle() * 180 / Math.PI).toFixed(2) : null,
      reverseFloor: R ? R.floor() : null,
      travel: typeof travel === 'number' ? Math.round(travel) : null,
      isHost: isHost(),
      recipe: !!(U && typeof U.recipeById === 'function' && U.recipeById('t_oar')),
      shopRow: box ? !!box.querySelector('[data-craft="t_oar"]') : false,
      registered: Object.keys(TOOLS)
    };
  }
};
})();