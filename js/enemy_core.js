/* ============================================================
   RIF · ЯДРО СИСТЕМЫ ВРАГОВ И МОБОВ (js/enemy_core.js)
   Подключать после core.js, world.js, gameplay.js, input.js,
   render.js, net-sync.js и перед модулями конкретных мобов.
   ============================================================ */
(function () {
'use strict';

const TYPES = Object.create(null);
const mobs = [];
const populatedIslandIds = new Set();

let spearCd = 0;
let lastImpact = -1e9;
let wasHost = null;
let hitSeq = 0;
let lastHitSeq = 0;
let eventSeq = 0;
let lastEventSeq = 0;
let lastHitSource = null;
let pendingClick = null;
let touchHits = 0;
let withdraws = 0;

const net = { lastT: null, off: null, interval: 80, jitter: 10 };
const predictedDead = new Map();

const AIM_CONE = 0.95;
const SPEAR_RE = /spear|pike|harpoon|копь/i;

/* ---------- берег и касание ---------- */
const SHORE_MARGIN = 8;
const PLAYER_R = 9;
const CONTACT_TOL = 5;
const TOUCH_CD = 0.9;
const HURT_QUIET = 480;
const lastHurtAt = new Map();

/* ---------- разум ---------- */
const MIND = {
  slots: 6,            // сколько давят на одного игрока одновременно
  ring: 165,           // радиус ожидания для остальных
  ringSpeed: 54,
  aggro: 340,          // дальше этого моб не считает себя участником схватки
  spearGuard: 142,     // вылет копья с запасом
  withdrawDist: 230,   // за этой чертой фарм из воды невозможен
  frustrate: 3.6,      // сек реального застревания/недоступности до отхода
  waterGrace: 0.65,    // сек на «а вдруг выйдет» при цели в воде
  holdCool: [1.6, 2.8],
  reengage: [0.6, 1.4],
  retreatSpeed: 106,
  disengagePuff: true
};

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const lerp = (a, b, t) => a + (b - a) * t;
const nowMs = () => performance.now();
const normAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const stepAngle = (cur, target, maxStep) => {
  const diff = normAngle(target - cur);
  if (Math.abs(diff) <= maxStep) return normAngle(target);
  return normAngle(cur + Math.sign(diff) * maxStep);
};
const lerpAngle = (a, b, t) => normAngle(a + normAngle(b - a) * clamp(t, 0, 1));
function idHash(s) {
  let h = 2166136261;
  const str = String(s || 'x');
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 1000) / 1000;
}

function markHurt(p) { if (p && p.id != null) lastHurtAt.set(p.id, nowMs()); }
function hurtRecently(p) {
  if (!p || p.id == null) return false;
  return nowMs() - (lastHurtAt.get(p.id) || -1e9) < HURT_QUIET;
}

function resetNet() {
  net.lastT = null; net.off = null; net.interval = 80; net.jitter = 10;
  predictedDead.clear();
  for (const m of mobs) { m._buf = null; m._kicks = null; }
}
function interpDelay() { return clamp(net.interval * 1.5 + net.jitter * 2 + 10, 60, 300); }
function pushSample(mob, s) {
  const buf = mob._buf || (mob._buf = []);
  const last = buf[buf.length - 1];
  if (last && s.t - last.t < 5) buf[buf.length - 1] = s;
  else buf.push(s);
  if (buf.length > 20) buf.shift();
}
function samplePosition(mob, onIsland, now) {
  const buf = mob._buf;
  if (!buf || !buf.length) return null;
  const rt = now - net.off - interpDelay();
  let i = buf.length - 1;
  while (i > 0 && buf[i - 1].t >= rt) i--;
  const b = buf[i];
  const a = buf[i - 1] || b;
  const ax = onIsland ? a.lx : a.x;
  const ay = onIsland ? a.ly : a.y;
  const bx = onIsland ? b.lx : b.x;
  const by = onIsland ? b.ly : b.y;
  if (a === b || dist(ax, ay, bx, by) > 95) return { x: bx, y: by, angle: b.angle };
  const span = Math.max(1, b.t - a.t);
  const maxExtrap = Math.min(75, span * 0.65);
  const t = clamp((rt - a.t) / span, 0, 1 + maxExtrap / span);
  return { x: lerp(ax, bx, t), y: lerp(ay, by, t), angle: lerpAngle(a.angle, b.angle, t) };
}
function kickOffset(mob, now) {
  let x = 0, y = 0;
  if (!mob._kicks) return { x, y };
  mob._kicks = mob._kicks.filter((k) => {
    let w = Math.min(1, (now - k.born) / 60);
    if (k.ack) w *= 1 - (now - k.ack) / interpDelay();
    else if (now - k.born > 1000) w *= 1 - (now - k.born - 1000) / 200;
    if (w <= 0 && now - k.born > 60) return false;
    x += k.x * Math.max(0, w);
    y += k.y * Math.max(0, w);
    return true;
  });
  return { x, y };
}

function netOn() {
  if (typeof NET !== 'undefined' && NET && typeof NET.on === 'boolean') return NET.on;
  if (typeof RaftNet !== 'undefined' && RaftNet && typeof RaftNet.isOn === 'function') return !!RaftNet.isOn();
  return false;
}
function isHost() {
  if (!netOn()) return true;
  if (typeof NET !== 'undefined' && NET && typeof NET.host === 'boolean') return NET.host;
  if (typeof RaftNet !== 'undefined' && RaftNet && typeof RaftNet.isHost === 'function') return !!RaftNet.isHost();
  return true;
}
function netSend(type, payload) {
  if (!netOn()) return false;
  if (typeof NET !== 'undefined' && NET && typeof NET.send === 'function') { NET.send(type, payload); return true; }
  if (typeof RaftNet !== 'undefined' && RaftNet && typeof RaftNet.send === 'function') { RaftNet.send(type, payload); return true; }
  return false;
}
function getMe() { return typeof ME !== 'undefined' && ME ? ME : null; }
function getPlayers() {
  if (typeof allP === 'function') {
    const list = allP();
    if (Array.isArray(list)) return list.filter(Boolean);
  }
  if (typeof RaftNet !== 'undefined' && RaftNet && typeof RaftNet.allP === 'function') {
    const list = RaftNet.allP();
    if (Array.isArray(list)) return list.filter(Boolean);
  }
  if (typeof players !== 'undefined' && Array.isArray(players)) return players.filter(Boolean);
  const me = getMe();
  return me ? [me] : [];
}
function findPlayerById(id) {
  if (id == null) return null;
  return getPlayers().find((p) => p && p.id === id) || null;
}

/* ============================================================
   ЧЕМ ИГРОК ДЕРЁТСЯ
   ============================================================ */
function idFrom(v) {
  if (v == null) return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return null;
  if (typeof v === 'object') {
    const c = v.id ?? v.key ?? v.type ?? v.kind ?? v.item ?? v.name ?? v.title;
    if (typeof c === 'string') return c;
    if (c && typeof c === 'object') return idFrom(c);
  }
  return null;
}
function readHeldId(p) {
  const tries = [
    () => p && p.held, () => p && p.heldItem, () => p && p.hand, () => p && p.handItem,
    () => p && p.equipped, () => p && p.equip, () => p && p.weapon, () => p && p.tool,
    () => p && p.activeItem, () => p && p.curItem, () => p && p.item,
    () => (typeof held !== 'undefined' ? held : null),
    () => (typeof heldItem !== 'undefined' ? heldItem : null),
    () => (typeof heldId !== 'undefined' ? heldId : null),
    () => (typeof curItem === 'function' ? curItem() : null),
    () => (typeof selItem === 'function' ? selItem() : null),
    () => (typeof INV !== 'undefined' && INV ? (typeof INV.held === 'function' ? INV.held() : INV.held) : null),
    () => (typeof INV !== 'undefined' && INV ? INV.heldId : null),
    () => (typeof INV !== 'undefined' && INV ? INV.equipped : null),
    () => (typeof INV !== 'undefined' && INV && Array.isArray(INV.slots)
      ? INV.slots[INV.sel ?? INV.active ?? INV.selected ?? 0] : null),
    () => (typeof HOTBAR !== 'undefined' && HOTBAR && Array.isArray(HOTBAR.items)
      ? HOTBAR.items[HOTBAR.sel ?? HOTBAR.active ?? 0] : null),
    () => (typeof PLR !== 'undefined' && PLR && typeof PLR.held === 'function' ? PLR.held(p) : null),
    () => (typeof PLR !== 'undefined' && PLR && typeof PLR.heldId === 'function' ? PLR.heldId(p) : null)
  ];
  for (const t of tries) {
    try { const id = idFrom(t()); if (id) return id; } catch (_) {}
  }
  return null;
}
function hasSpear(p) {
  if (!p) return false;
  const id = readHeldId(p);
  if (id) return SPEAR_RE.test(id);
  if (p.hasSpear === true || p.spearEquipped === true) return true;
  return false;
}
function attackActive(p) {
  if (!p) return false;
  try {
    if (typeof PLR !== 'undefined' && PLR) {
      if (typeof PLR.isThrusting === 'function') return !!PLR.isThrusting(p);
      if (typeof PLR.isAttacking === 'function') return !!PLR.isAttacking(p);
      if (typeof PLR.spearT === 'function') {
        const v = PLR.spearT(p);
        if (typeof v === 'number' && isFinite(v)) return v > 0;
      }
    }
  } catch (_) {}
  const keys = ['spearT', 'thrustT', 'thrust', 'spearAnim', 'spearPhase', 'attackT', 'attackAnim', 'swingT', 'stabT'];
  for (const k of keys) {
    const v = p[k];
    if (v === true) return true;
    if (typeof v === 'number' && isFinite(v) && v > 0) return true;
  }
  return false;
}
function spearTipOf(p) {
  try {
    if (typeof PLR !== 'undefined' && PLR && typeof PLR.spearTip === 'function' && p) {
      const t = PLR.spearTip(p, typeof tm === 'number' ? tm : 0);
      if (t && typeof t.x === 'number' && typeof t.y === 'number' && isFinite(t.x) && isFinite(t.y)) return t;
    }
  } catch (_) {}
  return null;
}
function aimAngleOf(actor, wx, wy) {
  if (typeof wx === 'number' && typeof wy === 'number' && isFinite(wx) && isFinite(wy)) {
    const dx = wx - actor.x, dy = wy - actor.y;
    if (Math.hypot(dx, dy) > 4) return Math.atan2(dy, dx);
  }
  const a = actor.aim ?? actor.angle ?? actor.dir ?? actor.rot;
  return typeof a === 'number' && isFinite(a) ? a : null;
}
function screenToWorld(px, py) {
  try {
    if (typeof sx !== 'function' || typeof sy !== 'function') return null;
    const x0 = sx(0), x1 = sx(1), y0 = sy(0), y1 = sy(1);
    const kx = x1 - x0, ky = y1 - y0;
    if (!isFinite(kx) || !isFinite(ky) || Math.abs(kx) < 1e-6 || Math.abs(ky) < 1e-6) return null;
    let cx = px, cy = py;
    const canvas = (typeof g !== 'undefined' && g && g.canvas) ? g.canvas : null;
    if (canvas && typeof canvas.getBoundingClientRect === 'function') {
      const r = canvas.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const lw = (typeof W === 'number' && isFinite(W)) ? W : r.width;
        const lh = (typeof H === 'number' && isFinite(H)) ? H : r.height;
        cx = (px - r.left) * (lw / r.width);
        cy = (py - r.top) * (lh / r.height);
      }
    }
    const wx = (cx - x0) / kx, wy = (cy - y0) / ky;
    if (!isFinite(wx) || !isFinite(wy)) return null;
    return { x: wx, y: wy };
  } catch (_) { return null; }
}
function isGameCanvas(el) {
  if (!el || el.tagName !== 'CANVAS') return false;
  if (el.id === 'ic') return false;
  try { if (typeof g !== 'undefined' && g && g.canvas) return el === g.canvas; } catch (_) {}
  return true;
}

/* ============================================================
   МИР И ОСТРОВА
   ============================================================ */
function getTravel() { return typeof travel === 'number' && isFinite(travel) ? travel : 0; }
function getIslandPos(isl) {
  const tr = getTravel();
  if (typeof isl.wx === 'number' && isFinite(isl.wx)) {
    return { x: isl.wx - tr, y: typeof isl.y === 'number' && isFinite(isl.y) ? isl.y : 0 };
  }
  return {
    x: typeof isl.x === 'number' && isFinite(isl.x) ? isl.x : 0,
    y: typeof isl.y === 'number' && isFinite(isl.y) ? isl.y : 0
  };
}
function islandKey(isl) {
  if (isl.id != null) return String(isl.id);
  if (!isl._mobKey) isl._mobKey = `isl_${isl.seed ?? ''}_${isl.wx ?? Math.random()}`;
  return String(isl._mobKey);
}
function edgeRadius(isl, ang) {
  const base = isl.r || 180;
  const v = typeof islR === 'function' ? islR(isl, ang) : base;
  return Number.isFinite(v) && v > base * 0.4 ? v : base;
}
function findIslandById(id) {
  if (id == null || id === '' || typeof islands === 'undefined' || !Array.isArray(islands)) return null;
  return islands.find((i) => i && islandKey(i) === String(id)) || null;
}
function gameLand(x, y) {
  if (typeof islandAt !== 'function') return null;
  try { return islandAt(x, y) || null; } catch (_) { return null; }
}
function raftAtSafe(x, y) { return typeof raftAt === 'function' ? !!raftAt(x, y) : false; }
function onLandLikePlayer(x, y) {
  const h = gameLand(x, y);
  if (h) return true;
  if (typeof islandAt === 'function') return false;
  if (typeof islands === 'undefined' || !Array.isArray(islands)) return false;
  for (const isl of islands) {
    if (!isl) continue;
    const p = getIslandPos(isl);
    const dx = x - p.x, dy = (y - p.y) / 0.82;
    if (Math.hypot(dx, dy) <= edgeRadius(isl, Math.atan2(dy, dx))) return true;
  }
  return false;
}
function isPointOnLand(isl, worldX, worldY, margin = SHORE_MARGIN) {
  if (!isl) return false;
  const pos = getIslandPos(isl);
  const dx = worldX - pos.x, dy = worldY - pos.y;
  const ang = Math.atan2(dy / 0.82, dx);
  const edgeR = edgeRadius(isl, ang);
  const maxR = Math.max(32, edgeR - margin);
  let ok = Math.hypot(dx, dy / 0.82) <= maxR;
  if (!ok && margin <= SHORE_MARGIN) {
    const h = gameLand(worldX, worldY);
    ok = !!h;
  }
  if (!ok) return false;
  const hit = gameLand(worldX, worldY);
  if (hit && hit !== isl && typeof islands !== 'undefined' && islands.includes(hit)) return false;
  return true;
}
function pullToLand(isl, x, y) {
  const pos = getIslandPos(isl);
  if (onLandLikePlayer(x, y)) return { x, y };
  let lo = 0, hi = 1;
  for (let i = 0; i < 9; i++) {
    const t = (lo + hi) / 2;
    const px = pos.x + (x - pos.x) * t, py = pos.y + (y - pos.y) * t;
    if (onLandLikePlayer(px, py)) lo = t; else hi = t;
  }
  return { x: pos.x + (x - pos.x) * lo, y: pos.y + (y - pos.y) * lo };
}
function resolveMobCollisions(isl, worldX, worldY, radius) {
  let x = worldX, y = worldY;
  if (typeof envResolve === 'function') {
    const res = envResolve(x, y, radius);
    if (res && typeof res.x === 'number' && typeof res.y === 'number') { x = res.x; y = res.y; }
  } else if (typeof resolveIslandCollisions === 'function') {
    const res = resolveIslandCollisions(x, y, radius);
    if (res && typeof res.x === 'number' && typeof res.y === 'number') { x = res.x; y = res.y; }
  }
  if (!isl) return { x, y };
  const pos = getIslandPos(isl);
  const dx = x - pos.x, dy = y - pos.y;
  const ang = Math.atan2(dy / 0.82, dx);
  const maxR = Math.max(28, edgeRadius(isl, ang) - SHORE_MARGIN);
  const stretchedY = dy / 0.82;
  const d = Math.hypot(dx, stretchedY);
  if (d > maxR && d > 0.0001) {
    x = pos.x + (dx / d) * maxR;
    y = pos.y + (stretchedY / d) * maxR * 0.82;
  }
  if (typeof islandAt === 'function' && !onLandLikePlayer(x, y)) {
    const p = pullToLand(isl, x, y);
    x = p.x; y = p.y;
  }
  return { x, y };
}

/* ============================================================
   УНИВЕРСАЛЬНЫЙ ОБХОД ПРЕПЯТСТВИЙ И ПЛАВНОЕ РАЗВЕДЕНИЕ МОБОВ
   ============================================================ */
function canStepTo(mob, isl, x, y, opts = null) {
  const o = opts || {};
  const margin = typeof o.shoreMargin === 'number' ? o.shoreMargin : SHORE_MARGIN;
  const r = typeof o.radius === 'number' ? o.radius : (mob.radius || 15);
  const tol = typeof o.deflectTol === 'number' ? o.deflectTol : 2.2;

  if (isl && !isPointOnLand(isl, x, y, margin)) return null;
  if (!isl && typeof islandAt === 'function' && !onLandLikePlayer(x, y)) return null;
  if (typeof o.customCheck === 'function' && !o.customCheck(x, y)) return null;

  const resolved = resolveMobCollisions(isl, x, y, r);
  if (typeof o.customCheck === 'function' && !o.customCheck(resolved.x, resolved.y)) return null;
  if (dist(x, y, resolved.x, resolved.y) > tol) return null;
  return resolved;
}

function avoidStateOf(mob) {
  return mob._avoid || (mob._avoid = { dir: 0, hold: 0 });
}

function neighborRepulsionVector(mob) {
  const rSelf = mob.radius || 15;
  const zone = rSelf * 2.35;
  let rx = 0, ry = 0;
  for (const other of mobs) {
    if (!other || other === mob || other.dead || other.type === 'gull') continue;
    if (mob.islandId != null && other.islandId != null && String(mob.islandId) !== String(other.islandId)) continue;
    const dx = mob.x - other.x;
    const dy = mob.y - other.y;
    const d = Math.hypot(dx, dy);
    const minDist = rSelf + (other.radius || 15) + 4;
    const reach = Math.max(zone, minDist);
    if (d <= 0.001 || d >= reach) continue;
    const w = Math.pow(1 - d / reach, 1.5);
    rx += (dx / d) * w;
    ry += (dy / d) * w;
  }
  const len = Math.hypot(rx, ry);
  if (len < 1e-4) return { x: 0, y: 0 };
  const cap = Math.min(len, 0.55);
  return { x: (rx / len) * cap, y: (ry / len) * cap };
}

function pickAvoidAngle(mob, isl, desiredAngle, stepDist, dt, opts = null) {
  const o = opts || {};
  const av = avoidStateOf(mob);
  av.hold = Math.max(0, (av.hold || 0) - dt);

  const probe = Math.max(stepDist, (mob.radius || 15) * 0.85);
  const test = (ang) => !!canStepTo(
    mob,
    isl,
    mob.x + Math.cos(ang) * probe,
    mob.y + Math.sin(ang) * probe,
    o
  );

  if (av.hold <= 0 && test(desiredAngle)) {
    av.dir = 0;
    return { angle: desiredAngle, avoided: false };
  }

  const offsets = Array.isArray(o.angles) && o.angles.length
    ? o.angles
    : [0.5, 0.95, 1.45, 1.95];
  const holdTime = typeof o.holdTime === 'number' ? o.holdTime : 0.45;

  if (av.dir) {
    for (const off of offsets) {
      const a = normAngle(desiredAngle + av.dir * off);
      if (test(a)) {
        av.hold = Math.max(av.hold, holdTime * 0.85);
        return { angle: a, avoided: true };
      }
    }
  }

  for (const off of offsets) {
    for (const sign of [1, -1]) {
      const a = normAngle(desiredAngle + sign * off);
      if (test(a)) {
        av.dir = sign;
        av.hold = holdTime;
        return { angle: a, avoided: true };
      }
    }
  }

  return { angle: desiredAngle, avoided: false };
}

function moveMob(mob, isl, dxWorld, dyWorld, speed, dt, opts = null) {
  const o = opts || {};
  const len = Math.hypot(dxWorld, dyWorld);
  if (len < 1e-5 || speed <= 0 || dt <= 0) return false;

  let dirX = dxWorld / len;
  let dirY = dyWorld / len;

  if (o.repelNeighbors !== false && !(TYPES[mob.type] && TYPES[mob.type].rooted)) {
    const rep = neighborRepulsionVector(mob);
    if (rep.x !== 0 || rep.y !== 0) {
      const bx = dirX + rep.x;
      const by = dirY + rep.y;
      const bl = Math.hypot(bx, by);
      if (bl > 1e-4) {
        dirX = bx / bl;
        dirY = by / bl;
      }
    }
  }

  const desiredAngle = Math.atan2(dirY, dirX);
  const step = speed * dt;
  const pick = pickAvoidAngle(mob, isl, desiredAngle, step, dt, o);
  const moveAngle = pick.angle;

  const nx = mob.x + Math.cos(moveAngle) * step;
  const ny = mob.y + Math.sin(moveAngle) * step;

  if (isl && !isPointOnLand(isl, nx, ny, typeof o.shoreMargin === 'number' ? o.shoreMargin : SHORE_MARGIN)) {
    return false;
  }

  const oldX = mob.x, oldY = mob.y, oldLx = mob.lx, oldLy = mob.ly;
  const resolved = resolveMobCollisions(isl, nx, ny, mob.radius);

  if (typeof o.customCheck === 'function' && !o.customCheck(resolved.x, resolved.y)) {
    mob.x = oldX; mob.y = oldY; mob.lx = oldLx; mob.ly = oldLy;
    return false;
  }

  const movedDist = dist(oldX, oldY, resolved.x, resolved.y);
  if (movedDist < 0.2) {
    mob.x = oldX; mob.y = oldY; mob.lx = oldLx; mob.ly = oldLy;
    return false;
  }

  mob.x = resolved.x;
  mob.y = resolved.y;
  if (isl) {
    const ip = getIslandPos(isl);
    mob.lx = mob.x - ip.x;
    mob.ly = mob.y - ip.y;
  }

  if (o.turnRate && o.turnRate > 0) {
    mob.angle = stepAngle(mob.angle, moveAngle, o.turnRate * dt);
  }
  const c = mob.custom;
  if (c && o.setVel !== false) {
    c.vx = Math.cos(moveAngle) * speed;
    c.vy = Math.sin(moveAngle) * speed;
    c.moving = true;
  }
  return true;
}

function keepOffRaft(mob) {
  if (typeof S === 'undefined' || !S.tiles) return;
  const size = window.TS || 44, half = size / 2, rad = mob.radius || 15;
  let moved = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const k of S.tiles) {
      const [a, b] = k.split(',').map(Number);
      const dx = mob.x - a * size, dy = mob.y - b * size;
      const ox = half + rad - Math.abs(dx), oy = half + rad - Math.abs(dy);
      if (ox <= 0 || oy <= 0) continue;
      if (ox < oy) mob.x += dx < 0 ? -ox : ox;
      else mob.y += dy < 0 ? -oy : oy;
      moved = true;
    }
  }
  if (!moved || mob.islandId == null) return;
  const isl = findIslandById(mob.islandId);
  if (!isl) return;
  const pos = getIslandPos(isl);
  mob.lx = mob.x - pos.x; mob.ly = mob.y - pos.y;
}
function nearestLand(x, y, radius) {
  if (typeof islands === 'undefined' || !Array.isArray(islands)) return null;
  for (const isl of islands) {
    if (!isl) continue;
    const p = getIslandPos(isl);
    if (Math.hypot(x - p.x, y - p.y) > (isl.r || 180) * 1.4 + radius) continue;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const px = x + Math.cos(a) * radius * .5, py = y + Math.sin(a) * radius * .5;
      if (onLandLikePlayer(px, py)) return { x: px, y: py };
    }
    const pulled = pullToLand(isl, x, y);
    if (onLandLikePlayer(pulled.x, pulled.y)) return pulled;
  }
  return null;
}

/* ============================================================
   РАЗУМ: кого вообще можно достать и стоит ли давить
   ============================================================ */
const PEACEFUL = ['gull'];
const isPredator = m => !!m && !m.dead && !PEACEFUL.includes(m.type);

function playerSurface(p) {
  if (!p) return 'water';
  if (raftAtSafe(p.x, p.y)) return 'raft';
  if (gameLand(p.x, p.y)) return 'land';
  return 'water';
}
function waterBorn(mob) {
  const def = TYPES[mob.type];
  if (!def) return false;
  if (def.aquatic || def.amphibious || def.swims || def.canReachWater) return true;
  if (typeof def.reach === 'number' && def.reach > 90) return true;
  return mob.type === 'tentacle';
}
function meleeReach(mob) {
  return (mob.radius || 15) + PLAYER_R + CONTACT_TOL;
}
function everReachable(mob, p) {
  if (!p || p.dead || p.eaten) return false;
  if (waterBorn(mob)) return true;
  return playerSurface(p) !== 'water';
}
function mindOf(mob) {
  return mob._mind || (mob._mind = {
    mode: 'press', fr: 0, cool: 0, wait: 0, since: 0, stuck: 0,
    tx: mob.x, ty: mob.y, phase: idHash(mob.id) * Math.PI * 2, target: null
  });
}
function retreatPoint(mob, p) {
  const isl = mob.islandId != null ? findIslandById(mob.islandId) : null;
  const c = isl ? getIslandPos(isl) : { x: mob.x, y: mob.y };
  const h = idHash(mob.id), h2 = idHash(mob.id + 'b');
  let a = Math.atan2(mob.y - p.y, mob.x - p.x);
  a += (h - .5) * 1.1;
  const d = MIND.withdrawDist + h2 * 60;
  let tx = p.x + Math.cos(a) * d, ty = p.y + Math.sin(a) * d;
  tx = tx * .55 + c.x * .45;
  ty = ty * .55 + c.y * .45;
  return resolveMobCollisions(isl, tx, ty, mob.radius);
}
function steer(mob, tx, ty, speed, dt) {
  const dx = tx - mob.x, dy = ty - mob.y, d = Math.hypot(dx, dy);
  if (d < 1.5) return false;
  const isl = mob.islandId != null ? findIslandById(mob.islandId) : null;
  return moveMob(mob, isl, dx / d, dy / d, speed, dt, { turnRate: 7 });
}
function disengagePuff(mob) {
  if (!MIND.disengagePuff || typeof burstAt !== 'function') return;
  if (typeof W === 'number' && typeof cam !== 'undefined' && cam) {
    if (Math.abs(mob.x - cam.x) > W || Math.abs(mob.y - cam.y) > W) return;
  }
  burstAt(mob.x, mob.y + 4, '#cbb894', 4, 44, .3);
}

/* назначаем роли до шага модулей */
function mindPre(dt) {
  const players = getPlayers().filter(p => p && !p.dead && !p.eaten);
  const buckets = new Map();
  for (const p of players) buckets.set(p.id, []);

  for (const mob of mobs) {
    if (!isPredator(mob)) continue;
    const m = mindOf(mob);
    m.cool = Math.max(0, m.cool - dt);
    m.wait = Math.max(0, m.wait - dt);

    let best = null, bd = Infinity;
    for (const p of players) {
      const d = dist(mob.x, mob.y, p.x, p.y);
      if (d < bd) { bd = d; best = p; }
    }
    m.target = best;
    m.dist = bd;

    if (!best || bd > MIND.aggro) {
      m.mode = 'idle'; m.fr = 0; m.stuck = 0;
      continue;
    }

    const reach = everReachable(mob, best);
    const movedSinceTick = m._prevX != null ? dist(mob.x, mob.y, m._prevX, m._prevY) : 999;
    m._prevX = mob.x;
    m._prevY = mob.y;
    const actuallyStuck = mob.state === 'chase' && bd > meleeReach(mob) + 14 && movedSinceTick < dt * 12;
    m.stuck = actuallyStuck ? m.stuck + dt : Math.max(0, m.stuck - dt * 2);

    if (!reach) {
      m.fr += dt * (MIND.frustrate / Math.max(.15, MIND.waterGrace));
    } else if (m.stuck > 0.85) {
      m.fr += dt * 1.4;
    } else {
      m.fr = Math.max(0, m.fr - dt * 2.5);
    }

    if (m.mode === 'withdraw' || m.mode === 'hold') {
      if (reach && (m.cool <= 0 && m.wait <= 0 || bd < meleeReach(mob) + 18)) {
        m.mode = 'press'; m.fr = 0; m.stuck = 0;
      }
      continue;
    }
    if (m.fr >= MIND.frustrate) {
      const rp = retreatPoint(mob, best);
      m.tx = rp.x; m.ty = rp.y;
      m.mode = 'withdraw';
      m.cool = rand(MIND.holdCool[0], MIND.holdCool[1]);
      m.wait = rand(MIND.reengage[0], MIND.reengage[1]);
      m.fr = 0; m.stuck = 0;
      withdraws++;
      disengagePuff(mob);
      continue;
    }
    if (reach) buckets.get(best.id).push(mob);
    else m.mode = 'press';
  }

  for (const p of players) {
    const list = buckets.get(p.id);
    list.sort((a, b) => a._mind.dist - b._mind.dist);
    for (let i = 0; i < list.length; i++) {
      const m = list[i]._mind;
      m.mode = i < MIND.slots ? 'press' : 'ring';
    }
  }

  for (const mob of mobs) {
    if (!isPredator(mob)) continue;
    const m = mindOf(mob);
    if (m.mode === 'press' || m.mode === 'idle' || m.mode === 'ring') continue;
    mob.state = 'patrol';
    mob.stateTimer = Math.max(mob.stateTimer || 0, .5);
    const isl = mob.islandId != null ? findIslandById(mob.islandId) : null;
    if (isl) {
      const ip = getIslandPos(isl);
      mob.targetLx = m.tx - ip.x;
      mob.targetLy = m.ty - ip.y;
    }
  }
}

/* после шага модуля дожимаем решение: отход, кольцо, поводок анти-фарма */
function mindPost(mob, dt) {
  if (!isPredator(mob)) return;
  const m = mindOf(mob);
  const def = TYPES[mob.type];
  if (def && def.rooted) return;
  const p = m.target;
  if (!p || m.mode === 'idle' || m.mode === 'press') return;

  const d = dist(mob.x, mob.y, p.x, p.y);

  if (m.mode === 'withdraw') {
    const moved = steer(mob, m.tx, m.ty, MIND.retreatSpeed, dt);
    if (!moved || dist(mob.x, mob.y, m.tx, m.ty) < 14 || d >= MIND.withdrawDist) m.mode = 'hold';
    return;
  }
  if (m.mode === 'hold') {
    if (!everReachable(mob, p) && d < MIND.withdrawDist) {
      const a = Math.atan2(mob.y - p.y, mob.x - p.x) + (idHash(mob.id) - .5) * .5;
      steer(mob, p.x + Math.cos(a) * (MIND.withdrawDist + 24), p.y + Math.sin(a) * (MIND.withdrawDist + 24),
        MIND.retreatSpeed * .8, dt);
      return;
    }
    m.phase += dt * .5;
    steer(mob, m.tx + Math.cos(m.phase) * 14, m.ty + Math.sin(m.phase) * 10, 24, dt);
    return;
  }
  if (m.mode === 'ring') {
    if (!everReachable(mob, p)) {
      if (d < MIND.withdrawDist) {
        const a = Math.atan2(mob.y - p.y, mob.x - p.x);
        steer(mob, p.x + Math.cos(a) * (MIND.withdrawDist + 20), p.y + Math.sin(a) * (MIND.withdrawDist + 20),
          MIND.retreatSpeed * .8, dt);
      }
      return;
    }
    m.phase += dt * .45;
    const rr = MIND.ring + Math.sin(m.phase * 1.7) * 10;
    const base = Math.atan2(mob.y - p.y, mob.x - p.x);
    const want = base + Math.sin(m.phase) * .22 * dt * 6;
    const tx = p.x + Math.cos(want) * rr, ty = p.y + Math.sin(want) * rr;
    steer(mob, tx, ty, MIND.ringSpeed, dt);
    mob.angle = stepAngle(mob.angle, Math.atan2(p.y - mob.y, p.x - mob.x), 6 * dt);
  }
}

/* ---------- охота на чаек ---------- */
const HUNT = { see: 170, busy: 170, speed: 95, giveUp: 3, rest: 8 };
function huntGulls(mob, dt, from) {
  mob._huntRest = Math.max(0, (mob._huntRest || 0) - dt);
  if (mob._huntRest > 0 || !isPredator(mob)) return;
  const m = mob._mind;
  if (m && (m.mode === 'withdraw' || m.mode === 'hold') && m.target &&
      dist(mob.x, mob.y, m.target.x, m.target.y) < MIND.aggro) return;
  if (getPlayers().some(p => p && !p.dead && !p.eaten && dist(p.x, p.y, from.x, from.y) < HUNT.busy)) return;

  let prey = null, best = HUNT.see;
  for (const g of mobs) {
    const on = g.type === 'gull' && !g.dead && g.custom && g.custom.on;
    if (!on || on.raft || (mob.islandId != null && String(mob.islandId) !== on.islId)) continue;
    const d = dist(from.x, from.y, g.x, g.y);
    if (d < best) { best = d; prey = g; }
  }
  if (!prey) { mob._huntT = 0; return; }
  mob._huntT = (mob._huntT || 0) + dt;
  if (mob._huntT > HUNT.giveUp) { mob._huntT = 0; mob._huntRest = HUNT.rest; return; }

  const a = Math.atan2(prey.y - from.y, prey.x - from.x);
  const isl = mob.islandId != null ? findIslandById(mob.islandId) : null;
  moveMob(mob, isl, Math.cos(a), Math.sin(a), HUNT.speed, dt, { setVel: false });
  mob.angle = a;
  if (dist(mob.x, mob.y, prey.x, prey.y) < (mob.radius || 15) + 10) {
    mob._huntT = 0; mob._huntRest = HUNT.rest;
    damageMob(prey, prey.hp, a, mob);
  }
}
function separateMobs() {
  const list = mobs.filter(m => m && !m.dead && m.type !== 'gull');
  const rooted = m => !!(TYPES[m.type] && TYPES[m.type].rooted);
  const maxStepPerTick = 4.2;
  const softness = 0.35;

  const shift = (m, dx, dy) => {
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return;
    const clampedLen = Math.min(len, maxStepPerTick);
    const sx = (dx / len) * clampedLen;
    const sy = (dy / len) * clampedLen;

    const isl = m.islandId != null ? findIslandById(m.islandId) : null;
    const p = resolveMobCollisions(isl, m.x + sx, m.y + sy, m.radius);
    m.x = p.x;
    m.y = p.y;
    if (isl) {
      const ip = getIslandPos(isl);
      m.lx = m.x - ip.x;
      m.ly = m.y - ip.y;
    }
  };
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], ra = rooted(a), rb = rooted(b);
      if (ra && rb) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      const over = (a.radius || 15) + (b.radius || 15) - d;
      if (over <= 0) continue;
      const nx = d > .01 ? dx / d : 1, ny = d > .01 ? dy / d : 0;
      const push = over * softness * (ra || rb ? 1 : .5);
      if (!ra) shift(a, -nx * push, -ny * push);
      if (!rb) shift(b, nx * push, ny * push);
    }
  }
}

/* ---------- касание телом ---------- */
function touchDamageOf(def) {
  if (!def) return 8;
  const c = [def.touchDamage, def.contactDamage, def.attackDamage, def.damage, def.dmg];
  for (const v of c) if (typeof v === 'number' && isFinite(v) && v > 0) return v;
  return 8;
}
function contactStrike(mob, dt) {
  mob._touchCd = Math.max(0, (mob._touchCd || 0) - dt);
  if (mob._touchCd > 0) return;
  const c = mob.custom;
  if (c && (c.hidden || c.holding)) return;
  if (c && (c.alt || 0) > 20) return;
  if (mob.state === 'fly' || mob.state === 'leave') return;

  const reach = meleeReach(mob);
  let best = null, bd = reach;
  for (const p of getPlayers()) {
    if (!p || p.dead || p.eaten || (p.immune || 0) > 0) continue;
    if (hurtRecently(p)) continue;
    const d = dist(mob.x, mob.y, p.x, p.y);
    if (d <= bd) { bd = d; best = p; }
  }
  if (!best) return;
  const def = TYPES[mob.type];
  mob._touchCd = (def && typeof def.attackEvery === 'number' && def.attackEvery > 0) ? def.attackEvery : TOUCH_CD;
  mob.attackCd = Math.max(mob.attackCd || 0, mob._touchCd * .5);
  const m = mob._mind;
  if (m) { m.fr = 0; m.stuck = 0; }
  touchHits++;
  hurtPlayer(touchDamageOf(def), mob.x, mob.y,
    (def && def.touchMsg) || '💥 Противник достал тебя!', best);
}

function pushEnemyEvent(ev) {
  if (!ev || !ev.e) return;
  if (netOn() && isHost()) netSend('we', Object.assign({ _mob: 1, seq: ++eventSeq }, ev));
}
function registerType(typeName, def) { TYPES[typeName] = def; }

function spawnMob(typeName, isl, localX, localY, opts = {}) {
  const def = TYPES[typeName];
  if (!def) return null;
  const pos = isl ? getIslandPos(isl) : { x: opts.x || 0, y: opts.y || 0 };
  const islandId = isl ? islandKey(isl) : (opts.islandId != null ? String(opts.islandId) : null);
  const lx = typeof localX === 'number' ? localX : 0;
  const ly = typeof localY === 'number' ? localY : 0;
  const id = opts.id || (typeName + '_' + Math.random().toString(36).slice(2, 8));
  const mob = {
    id, type: typeName, islandId,
    lx, ly, homeLx: lx, homeLy: ly, targetLx: lx, targetLy: ly,
    x: typeof opts.x === 'number' ? opts.x : pos.x + lx,
    y: typeof opts.y === 'number' ? opts.y : pos.y + ly,
    angle: typeof opts.angle === 'number' ? opts.angle : rand(-Math.PI, Math.PI),
    hp: typeof opts.hp === 'number' ? opts.hp : def.hp,
    maxHp: typeof opts.maxHp === 'number' ? opts.maxHp : def.hp,
    radius: def.radius || 15,
    state: opts.state || 'idle',
    stateTimer: typeof opts.stateTimer === 'number' ? opts.stateTimer : rand(0.5, 1.2),
    attackCd: 0,
    _touchCd: rand(0, .4),
    hitFlash: 0,
    stride: rand(0, Math.PI * 2),
    dead: false,
    custom: def.create ? def.create(opts, isl) : {}
  };
  mob._mind = {
    mode: 'press', fr: 0, cool: 0, wait: 0, since: 0, stuck: 0,
    tx: mob.x, ty: mob.y, phase: idHash(id) * Math.PI * 2, target: null, dist: Infinity
  };
  mob._avoid = { dir: 0, hold: 0 };
  mobs.push(mob);
  return mob;
}
function populateIsland(isl) {
  if (!isl || !isHost()) return;
  const id = islandKey(isl);
  if (populatedIslandIds.has(id)) return;
  populatedIslandIds.add(id);
  for (const typeName of Object.keys(TYPES)) {
    const def = TYPES[typeName];
    if (def && typeof def.populate === 'function') {
      def.populate(isl, spawnMob, {
        rand, clamp, dist, getIslandPos, islandKey, edgeRadius, isPointOnLand, getPlayers
      });
    }
  }
}
function syncIslands() {
  if (!isHost()) return;
  if (typeof islands === 'undefined' || !Array.isArray(islands)) return;
  if (islands.length === 0 && populatedIslandIds.size > 0) {
    populatedIslandIds.clear();
    for (let i = mobs.length - 1; i >= 0; i--) if (mobs[i].type !== 'gull') mobs.splice(i, 1);
  }
  for (const isl of islands) if (isl) populateIsland(isl);
}

function applyHurtToTarget(targetPlayer, dmg, fromX, fromY, msg) {
  if (!targetPlayer || targetPlayer.dead || targetPlayer.eaten || (targetPlayer.immune || 0) > 0) return;
  const hpKey = typeof targetPlayer.hp === 'number' ? 'hp'
    : typeof targetPlayer.health === 'number' ? 'health' : null;
  if (hpKey) {
    markHurt(targetPlayer);
    targetPlayer[hpKey] = Math.max(0, targetPlayer[hpKey] - dmg);
    if (targetPlayer[hpKey] <= 0) {
      if (typeof RaftPlayer !== 'undefined' && RaftPlayer && typeof RaftPlayer.beginDeath === 'function') {
        const onRaft = raftAtSafe(targetPlayer.x, targetPlayer.y);
        const isl = gameLand(targetPlayer.x, targetPlayer.y);
        RaftPlayer.beginDeath(targetPlayer, {
          water: !onRaft && !isl, onRaft,
          sfx: typeof sfxMe === 'function' ? sfxMe : null
        });
      } else if (typeof playerDied === 'function') {
        playerDied(targetPlayer.id);
      }
    }
  }
  if (typeof fromX === 'number' && typeof fromY === 'number') {
    const ang = Math.atan2(targetPlayer.y - fromY, targetPlayer.x - fromX);
    const nx = targetPlayer.x + Math.cos(ang) * 5;
    const ny = targetPlayer.y + Math.sin(ang) * 5;
    if (raftAtSafe(nx, ny) || gameLand(nx, ny)) {
      targetPlayer.x = nx;
      targetPlayer.y = ny;
    }
  }
  if (typeof shake === 'number') shake = Math.max(shake, 6);
  if (typeof burstAt === 'function') burstAt(targetPlayer.x, targetPlayer.y, '#c93b2b', 8, 85, 0.45);
  const me = getMe();
  if (me && targetPlayer === me && typeof playHurtShout === 'function') {
    try { playHurtShout(); } catch (_) {}
  } else if (typeof sfx === 'function') {
    try { sfx('nibble'); } catch (_) {}
  }
  if (typeof fx !== 'undefined' && Array.isArray(fx)) {
    fx.push({ x: targetPlayer.x, y: targetPlayer.y - 16, t: 0, txt: `-${dmg} HP` });
  }
  if (msg && typeof toast === 'function') toast(`${msg} -${dmg} HP`);
}
function hurtPlayer(dmg, fromX, fromY, msg = '🕷️ Покил-тарантул укусил!', targetPlayer = null) {
  if (!isHost()) return;
  const p = targetPlayer || getMe();
  if (!p || p.dead || p.eaten || (p.immune || 0) > 0) return;
  const seq = ++hitSeq;
  const ev = {
    _mob: 1, e: 'hurt', seq: ++eventSeq, hseq: seq,
    targetId: p.id ?? 'me', dmg,
    fromX: typeof fromX === 'number' ? Math.round(fromX) : null,
    fromY: typeof fromY === 'number' ? Math.round(fromY) : null,
    msg: msg || null
  };
  const me = getMe();
  if (me && p === me) {
    lastHitSeq = seq;
    applyHurtToTarget(me, dmg, fromX, fromY, msg);
  } else if (netOn()) {
    markHurt(p);
    netSend('we', ev);
  }
}
function giveLoot(items, recipient = null) {
  if (!isHost()) return;
  const target = recipient || getMe();
  if (!target) return;
  if (typeof placePlayer === 'function') {
    const left = placePlayer(target.id, items);
    if (Array.isArray(left) && left.length && typeof lReady === 'function' && lReady() &&
        typeof LOOT !== 'undefined' && LOOT && LOOT.dropNearPlayer) {
      for (const rem of left) LOOT.dropNearPlayer(rem, target);
    }
    const me = getMe();
    if (me && target === me && typeof INV !== 'undefined' && INV && typeof INV.refresh === 'function') INV.refresh();
  }
}

function damageMob(mob, dmg, hitAngle, attacker = null, byId = null) {
  if (!mob || mob.dead) return;
  if (netOn() && !isHost()) {
    const me = getMe();
    const predDmg = Math.max(1, Math.round(dmg * (1 - (TYPES[mob.type]?.armor || 0))));
    mob.hp = Math.max(0, mob.hp - predDmg);
    mob.hitFlash = Math.max(mob.hitFlash || 0, 0.16);
    mob._predHitAt = nowMs();
    const pkb = typeof hitAngle === 'number' ? hitAngle : mob.angle + Math.PI;
    const pisl = TYPES[mob.type]?.rooted ? null : findIslandById(mob.islandId);
    if (pisl || mob.type === 'gull') {
      const np = resolveMobCollisions(pisl, mob.x + Math.cos(pkb) * 7, mob.y + Math.sin(pkb) * 7, mob.radius);
      (mob._kicks || (mob._kicks = [])).push({ x: np.x - mob.x, y: np.y - mob.y, born: mob._predHitAt, ack: 0 });
    }
    if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#8c1628', 8, 85, 0.35);
    if (typeof fx !== 'undefined' && Array.isArray(fx)) fx.push({ x: mob.x, y: mob.y - 14, t: 0, txt: `-${predDmg}` });
    netSend('act', {
      a: 'hitMob', by: me ? me.id : null, mobId: mob.id, dmg,
      hitAngle: typeof hitAngle === 'number' ? +hitAngle.toFixed(3) : null,
      from: attacker ? attacker.id : (me ? me.id : null),
      clientX: attacker ? Math.round(attacker.x) : (me ? Math.round(me.x) : null),
      clientY: attacker ? Math.round(attacker.y) : (me ? Math.round(me.y) : null),
      mobX: Math.round(mob.x), mobY: Math.round(mob.y)
    });
    if (mob.hp <= 0 && !mob._predDead) {
      mob._predDead = true; mob.dead = true;
      const def = TYPES[mob.type];
      if (def && typeof def.onDeathVisual === 'function') def.onDeathVisual(mob);
      predictedDead.set(mob.id, nowMs());
      const idx = mobs.indexOf(mob);
      if (idx !== -1) mobs.splice(idx, 1);
    }
    return;
  }
  const finalDmg = Math.max(1, Math.round(dmg * (1 - (TYPES[mob.type]?.armor || 0))));
  mob.hp -= finalDmg;
  mob.hitFlash = 0.16;
  const kb = typeof hitAngle === 'number' ? hitAngle : mob.angle + Math.PI;
  const isl = TYPES[mob.type]?.rooted ? null : findIslandById(mob.islandId);
  const nextPos = resolveMobCollisions(isl, mob.x + Math.cos(kb) * 7, mob.y + Math.sin(kb) * 7, mob.radius);
  if (isl) {
    const ip = getIslandPos(isl);
    mob.lx = nextPos.x - ip.x; mob.ly = nextPos.y - ip.y;
    mob.x = nextPos.x; mob.y = nextPos.y;
  } else if (mob.type === 'gull') {
    mob.x = nextPos.x; mob.y = nextPos.y;
  }
  const m = mob._mind;
  if (m) {
    m.fr = 0; m.stuck = 0; m.cool = 0; m.wait = 0;
    if (m.mode === 'withdraw' || m.mode === 'hold' || m.mode === 'ring') m.mode = 'press';
  }
  if (mob.state === 'idle' || mob.state === 'patrol' || mob.state === 'flee' || mob.state === 'recover') {
    mob.state = 'chase'; mob.stateTimer = 3.5;
  }
  if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#8c1628', 11, 95, 0.42);
  if (typeof fx !== 'undefined' && Array.isArray(fx)) fx.push({ x: mob.x, y: mob.y - 14, t: 0, txt: `-${finalDmg}` });
  pushEnemyEvent({
    e: 'hit', id: mob.id, by: byId ?? (attacker || getMe())?.id ?? null,
    x: Math.round(mob.x), y: Math.round(mob.y), dmg: finalDmg
  });
  if (mob.hp <= 0) {
    mob.dead = true;
    const def = TYPES[mob.type];
    if (def && def.onDeath) def.onDeath(mob, attacker || getMe());
    pushEnemyEvent({ e: 'death', id: mob.id, mobType: mob.type, x: Math.round(mob.x), y: Math.round(mob.y) });
  }
}

/* ============================================================
   БЛИЖНИЙ БОЙ ИГРОКА
   ============================================================ */
function hitEnemiesAt(wx, wy, reach = 58, dmg = 34, attacker = null, opts = null) {
  const o = opts || {};
  const actor = attacker || getMe();
  if (spearCd > 0 || !actor || actor.dead || actor.eaten) return false;
  if (!o.trusted && !hasSpear(actor)) return false;

  const hasTip = o.tip === true
    && typeof wx === 'number' && isFinite(wx)
    && typeof wy === 'number' && isFinite(wy);
  const tx = typeof wx === 'number' && isFinite(wx) ? wx : actor.x;
  const ty = typeof wy === 'number' && isFinite(wy) ? wy : actor.y;
  const aim = aimAngleOf(actor, tx, ty);

  let best = null, bestScore = Infinity;
  for (const mob of mobs) {
    if (!mob || mob.dead || mob.custom?.hidden || (mob.custom?.alt || 0) > 20) continue;
    const dPlr = dist(actor.x, actor.y, mob.x, mob.y);
    const dTip = dist(tx, ty, mob.x, mob.y);
    const grab = !!mob.custom?.holding;
    const nearReach = (grab ? reach * 1.5 : reach) + mob.radius;
    const tipHit = hasTip && dTip <= mob.radius + 22 && dPlr <= nearReach + 46;
    let ok = tipHit;
    if (!ok && dPlr <= nearReach) {
      if (!hasTip || dTip <= mob.radius + reach) {
        if (dPlr <= mob.radius + 26 || aim === null) ok = true;
        else {
          const a = Math.atan2(mob.y - actor.y, mob.x - actor.x);
          ok = Math.abs(normAngle(a - aim)) <= AIM_CONE;
        }
      }
    }
    if (!ok) continue;
    const score = (hasTip ? dTip : dPlr) - (grab ? 40 : 0);
    if (score < bestScore) { bestScore = score; best = mob; }
  }
  if (!best) return false;
  const ang = Math.atan2(best.y - actor.y, best.x - actor.x);
  damageMob(best, dmg, ang, actor);
  spearCd = 0.28;
  lastHitSource = o.trusted ? 'spearImpact' : (o.source || 'api');
  if (typeof shake === 'number') shake = Math.max(shake, 4);
  return true;
}

function stepFeet(mob, dt, defs, rest) {
  const c = mob.custom;
  if (!c || !Array.isArray(c.legs)) return;
  const speed = Math.hypot(c.vx || 0, c.vy || 0);
  const dur = clamp(11 / (speed + 40), 0.05, 0.14);
  const limit = speed > 8 ? 6 : 3.5;
  const busy = [false, false];
  const need = [0, 0];
  c.legs.forEach((f, n) => {
    const leg = defs[n];
    const r = rest(mob, leg);
    if (f.t < 1) {
      f.t = Math.min(1, f.t + dt / f.dur);
      const e = f.t * f.t * (3 - 2 * f.t);
      const tx = r.x + (c.vx || 0) * f.dur * 1.2;
      const ty = r.y + (c.vy || 0) * f.dur * 1.2;
      f.x = f.fx + (tx - f.fx) * e;
      f.y = f.fy + (ty - f.fy) * e;
      f.h = Math.sin(f.t * Math.PI) * 6;
      if (f.t < 1) busy[leg.group] = true;
    } else {
      const err = dist(f.x, f.y, r.x, r.y);
      if (err > 40) { f.x = r.x; f.y = r.y; }
      else need[leg.group] = Math.max(need[leg.group], err);
    }
  });
  const g1 = need[0] >= need[1] ? 0 : 1;
  if (need[g1] > limit && !busy[1 - g1] && !busy[g1]) {
    c.legs.forEach((f, n) => {
      if (defs[n].group !== g1 || f.t < 1) return;
      f.fx = f.x; f.fy = f.y; f.t = 0; f.dur = dur;
    });
  }
}

function serializeCustom(mob) {
  const def = TYPES[mob.type];
  if (def && typeof def.serialize === 'function') return def.serialize(mob);
  const c = mob.custom || {};
  return {
    alt: typeof c.alt === 'number' ? Math.round(c.alt) : undefined,
    hidden: typeof c.hidden === 'boolean' ? c.hidden : undefined,
    holding: typeof c.holding === 'boolean' ? c.holding : undefined,
    ex: typeof c.ex === 'number' ? Math.round(c.ex) : undefined,
    ey: typeof c.ey === 'number' ? Math.round(c.ey) : undefined,
    out: typeof c.out === 'number' ? +c.out.toFixed(2) : undefined,
    squeeze: typeof c.squeeze === 'number' ? +c.squeeze.toFixed(2) : undefined,
    bite: typeof c.bite === 'number' ? +c.bite.toFixed(2) : undefined,
    raise: typeof c.raise === 'number' ? +c.raise.toFixed(2) : undefined,
    peck: typeof c.peck === 'number' ? +c.peck.toFixed(2) : undefined,
    moving: typeof c.moving === 'boolean' ? c.moving : undefined
  };
}
function applyCustomSnap(mob, snapCustom) {
  if (!snapCustom || typeof snapCustom !== 'object') return;
  const def = TYPES[mob.type];
  if (def && typeof def.applySnap === 'function') { def.applySnap(mob, snapCustom); return; }
  const c = mob.custom || (mob.custom = {});
  for (const key of Object.keys(snapCustom)) if (snapCustom[key] !== undefined) c[key] = snapCustom[key];
}

function netState() {
  return {
    t: Math.round(nowMs()), hs: hitSeq, es: eventSeq,
    m: mobs.filter((m) => m && !m.dead).map((m) => [
      m.id, m.type,
      m.islandId != null ? String(m.islandId) : null,
      Math.round(m.lx * 10) / 10, Math.round(m.ly * 10) / 10,
      Math.round(m.x * 10) / 10, Math.round(m.y * 10) / 10,
      +m.angle.toFixed(2),
      Math.max(0, Math.round(m.hp)), Math.round(m.maxHp),
      m.state, +m.stateTimer.toFixed(2), serializeCustom(m)
    ])
  };
}
function applyState(state) {
  if (!state || isHost()) return;
  if (typeof state.hs === 'number' && state.hs < lastHitSeq) lastHitSeq = 0;
  if (typeof state.es === 'number' && state.es < lastEventSeq) lastEventSeq = 0;
  if (!Array.isArray(state.m)) return;
  const now = nowMs();
  const t = typeof state.t === 'number' ? state.t : now;
  if (net.lastT !== null) {
    if (t <= net.lastT && net.lastT - t < 2000) return;
    if (t < net.lastT) resetNet();
  }
  const off = now - t;
  if (net.off === null || Math.abs(off - net.off) > 1000) net.off = off;
  else {
    net.jitter += (Math.abs(off - net.off) - net.jitter) * 0.1;
    net.off += (off - net.off) * 0.1;
  }
  if (net.lastT !== null) net.interval += (Math.min(250, t - net.lastT) - net.interval) * 0.1;
  net.lastT = t;

  const incomingIds = new Set();
  for (const row of state.m) {
    if (!Array.isArray(row) || row.length < 12) continue;
    const [id, typeName, islandId, lx, ly, x, y, angle, hp, maxHp, st, stateTimer, customSnap] = row;
    if (!TYPES[typeName]) continue;
    if (predictedDead.has(id)) {
      if (now - predictedDead.get(id) < 950) continue;
      predictedDead.delete(id);
    }
    incomingIds.add(id);
    const isl = islandId != null ? findIslandById(islandId) : null;
    const worldX = isl ? (getIslandPos(isl).x + lx) : x;
    const worldY = isl ? (getIslandPos(isl).y + ly) : y;
    let mob = mobs.find((m) => m.id === id);
    if (!mob) {
      mob = spawnMob(typeName, isl, lx, ly, {
        id, islandId: islandId != null ? String(islandId) : null,
        x: worldX, y: worldY, angle, hp, maxHp, state: st, stateTimer
      });
      if (mob && customSnap) applyCustomSnap(mob, customSnap);
    } else {
      const recentlyPredicted = typeof mob._predHitAt === 'number' && (now - mob._predHitAt) < 1200;
      mob.islandId = islandId != null ? String(islandId) : null;
      mob.hp = recentlyPredicted ? Math.min(mob.hp, hp) : hp;
      mob.maxHp = maxHp;
      mob.state = st;
      mob.stateTimer = stateTimer;
      if (customSnap) applyCustomSnap(mob, customSnap);
    }
    if (mob) pushSample(mob, { t, lx, ly, x, y, angle });
  }
  for (let i = mobs.length - 1; i >= 0; i--) {
    if (!incomingIds.has(mobs[i].id)) mobs.splice(i, 1);
  }
}
function applyEvent(ev) {
  if (!ev || !ev.e || !ev._mob) return false;
  if (typeof ev.seq === 'number') {
    if (ev.seq <= lastEventSeq) return true;
    lastEventSeq = ev.seq;
  }
  if (ev.e === 'hurt' && !isHost()) {
    if (ev.hseq != null) {
      if (ev.hseq <= lastHitSeq) return true;
      lastHitSeq = ev.hseq;
    }
    const me = getMe();
    if (me && (ev.targetId === me.id || ev.targetId === 'me')) {
      applyHurtToTarget(me, ev.dmg, ev.fromX, ev.fromY, ev.msg);
    }
    return true;
  }
  if (ev.e === 'hit') {
    const mob = mobs.find((m) => m.id === ev.id);
    if (mob && !isHost()) {
      const me = getMe();
      if (me && ev.by != null && ev.by === me.id) {
        const kick = mob._kicks && mob._kicks.find((k) => !k.ack);
        if (kick) kick.ack = nowMs();
      } else {
        mob.hitFlash = 0.16;
        if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#8c1628', 7, 90, 0.35);
      }
    }
    return true;
  }
  if (ev.e === 'death') {
    predictedDead.delete(ev.id);
    const idx = mobs.findIndex((m) => m.id === ev.id);
    if (idx !== -1) {
      const mob = mobs[idx];
      mob.dead = true;
      const def = TYPES[ev.mobType || mob.type];
      if (!isHost() && def && typeof def.onDeathVisual === 'function') def.onDeathVisual(mob);
      mobs.splice(idx, 1);
    }
    return true;
  }
  return true;
}
function applyNetMessage(msg) {
  if (!msg) return;
  if (isHost() && msg.a === 'hitMob') {
    const mob = mobs.find((m) => m.id === msg.mobId && !m.dead);
    if (!mob) return;
    const attacker = findPlayerById(msg.fromId ?? msg.from);
    const ax = (attacker && typeof attacker.x === 'number') ? attacker.x : msg.clientX;
    const ay = (attacker && typeof attacker.y === 'number') ? attacker.y : msg.clientY;
    if (typeof ax === 'number' && typeof ay === 'number' && isFinite(ax) && isFinite(ay)) {
      const dServer = dist(ax, ay, mob.x, mob.y);
      const hasClientMobPos = typeof msg.mobX === 'number' && typeof msg.mobY === 'number'
        && isFinite(msg.mobX) && isFinite(msg.mobY);
      const dClient = hasClientMobPos ? dist(ax, ay, msg.mobX, msg.mobY) : Infinity;
      const dLagShift = hasClientMobPos ? dist(mob.x, mob.y, msg.mobX, msg.mobY) : 0;
      const validDirect = dServer <= 175;
      const validLagComp = dClient <= 150 && dLagShift <= 140;
      if (!validDirect && !validLagComp) return;
    }
    damageMob(mob, msg.dmg || 34, msg.hitAngle, attacker, msg.by ?? null);
  }
}

function update(dt) {
  if (spearCd > 0) spearCd = Math.max(0, spearCd - dt);
  const hNow = isHost();
  if (wasHost !== null && wasHost !== hNow) {
    resetNet();
    if (hNow) populatedIslandIds.clear();
  }
  wasHost = hNow;
  if (hNow) syncIslands();

  for (const typeName of Object.keys(TYPES)) {
    const def = TYPES[typeName];
    if (def && typeof def.globalUpdate === 'function') {
      def.globalUpdate(dt, {
        isHost: hNow, mobs, spawnMob, hurtPlayer, getMe, getPlayers, rand, clamp, dist
      });
    }
  }
  if (hNow) { separateMobs(); mindPre(dt); }

  for (let i = mobs.length - 1; i >= 0; i--) {
    const mob = mobs[i];
    if (!mob || mob.dead) { mobs.splice(i, 1); continue; }
    if (mob.hitFlash > 0) mob.hitFlash = Math.max(0, mob.hitFlash - dt);
    const def = TYPES[mob.type];

    if (hNow) {
      const from = { x: mob.x, y: mob.y };
      if (def && typeof def.update === 'function') def.update(mob, dt, def);
      if (def && !def.rooted && !mob.dead) huntGulls(mob, dt, from);
      if (def && !def.rooted && !mob.dead) keepOffRaft(mob);
      if (!mob.dead) mindPost(mob, dt);
      if (!mob.dead && isPredator(mob)) contactStrike(mob, dt);
      else mob._touchCd = Math.max(0, (mob._touchCd || 0) - dt);
    } else {
      const isl = mob.islandId != null ? findIslandById(mob.islandId) : null;
      const ip = isl ? getIslandPos(isl) : null;
      const now = nowMs();
      const p = samplePosition(mob, !!ip, now);
      if (p) {
        const k = kickOffset(mob, now);
        if (ip) {
          mob.lx = p.x + k.x; mob.ly = p.y + k.y;
          mob.x = ip.x + mob.lx; mob.y = ip.y + mob.ly;
        } else {
          mob.x = p.x + k.x; mob.y = p.y + k.y;
        }
        mob.angle = p.angle;
      }
      mob.stateTimer = Math.max(0, mob.stateTimer - dt);
      if (def && typeof def.clientTick === 'function') def.clientTick(mob, dt, def);
    }
    if (def && typeof def.animate === 'function' && !mob.dead) def.animate(mob, dt);
  }
}

function hookNetAndWorld() {
  if (typeof window.packSt === 'function') {
    const _packSt = window.packSt;
    window.packSt = function () {
      const base = _packSt.apply(this, arguments) || {};
      if (isHost()) base.mobs = netState();
      return base;
    };
  }
  if (typeof window.unpackSt === 'function') {
    const _unpackSt = window.unpackSt;
    window.unpackSt = function (d) {
      const res = _unpackSt.apply(this, arguments);
      if (!isHost() && d && d.mobs) applyState(d.mobs);
      return res;
    };
  }
  if (typeof window.applyWe === 'function') {
    const _applyWe = window.applyWe;
    window.applyWe = function (d) {
      if (d && d._mob) { applyEvent(d); return; }
      return _applyWe.apply(this, arguments);
    };
  }
  const w = window.WORLD;
  if (w && typeof w === 'object') {
    const origNetState = typeof w.netState === 'function' ? w.netState.bind(w) : null;
    const origApplyState = typeof w.applyState === 'function' ? w.applyState.bind(w) : null;
    const origApplyEvent = typeof w.applyEvent === 'function' ? w.applyEvent.bind(w) : null;
    w.netState = function () {
      const base = origNetState ? origNetState() : {};
      return Object.assign({}, base, { mobs: netState() });
    };
    w.applyState = function (s) {
      const res = origApplyState ? origApplyState(s) : undefined;
      if (s && s.mobs) applyState(s.mobs);
      return res;
    };
    w.applyEvent = function (ev) {
      if (ev && ev._mob) { applyEvent(ev); return; }
      return origApplyEvent ? origApplyEvent(ev) : undefined;
    };
  }
}

function drawGullsOnMainCanvas() {
  if (!isPlaying() || typeof g === 'undefined' || !g) return;
  for (const mob of mobs) {
    if (!mob || mob.type !== 'gull' || mob.dead) continue;
    const def = TYPES.gull;
    if (!def || typeof def.draw !== 'function') continue;
    const gx = typeof sx === 'function' ? sx(mob.x) : mob.x;
    const gy = typeof sy === 'function' ? sy(mob.y) : mob.y;
    def.draw(g, mob, gx, gy);
  }
}

const _drawIslandGround = window.drawIslandGround;
if (typeof _drawIslandGround === 'function') {
  window.drawIslandGround = function (isl) {
    const res = _drawIslandGround.apply(this, arguments);
    if (!isl || typeof g === 'undefined' || !g) return res;
    const islId = islandKey(isl);
    const X = typeof sx === 'function' ? sx(isl.x) : isl.x;
    const Y = typeof sy === 'function' ? sy(isl.y) : isl.y;
    const R = isl.r || 180;
    if (typeof W === 'number' && typeof H === 'number') {
      if (X < -R * 2.2 - W * 0.6 || X > W * 1.6 + R * 2.2 || Y < -R * 2.2 - H * 0.6 || Y > H * 1.6 + R * 2.2) return res;
    }
    const ip = getIslandPos(isl);
    for (const mob of mobs) {
      if (!mob || mob.dead || mob._predDead || String(mob.islandId) !== islId) continue;
      const def = TYPES[mob.type];
      if (!def || typeof def.draw !== 'function') continue;
      const worldX = ip.x + mob.lx, worldY = ip.y + mob.ly;
      const mx = typeof sx === 'function' ? sx(worldX) : worldX;
      const my = typeof sy === 'function' ? sy(worldY) : worldY;
      def.draw(g, mob, mx, my);
    }
    return res;
  };
}

const _drawOverlay = window.drawOverlay;
if (typeof _drawOverlay === 'function') {
  window.drawOverlay = function () {
    const res = _drawOverlay.apply(this, arguments);
    if (!isPlaying() || typeof g === 'undefined' || !g) return res;
    const sh = typeof shake === 'number' && shake > 0 ? shake : 0;
    const z = typeof ZOOM === 'number' && isFinite(ZOOM) ? ZOOM : 1;
    const cw = typeof W === 'number' && isFinite(W) ? W : g.canvas.width;
    const ch = typeof H === 'number' && isFinite(H) ? H : g.canvas.height;
    g.save();
    g.translate(cw / 2 + (Math.random() - 0.5) * sh, ch / 2 + (Math.random() - 0.5) * sh);
    g.scale(z, z);
    g.translate(-cw / 2, -ch / 2);
    drawGullsOnMainCanvas();
    g.restore();
    return res;
  };
}

/* ============================================================
   ВВОД: хук копья + безопасная страховка
   ============================================================ */
let spearWrapper = null;
let spearHookBlocked = false;
function ensureSpearHook() {
  if (spearHookBlocked) return;
  const cur = window.spearImpact;
  if (cur === spearWrapper) return;
  if (typeof cur !== 'function') { spearWrapper = null; return; }
  const orig = cur;
  const wrapper = function () {
    lastImpact = nowMs();
    const me = getMe();
    const tip = spearTipOf(me);
    if (hitEnemiesAt(tip ? tip.x : undefined, tip ? tip.y : undefined, 58, 34, me, { trusted: true, tip: !!tip })) return;
    return orig.apply(this, arguments);
  };
  try { window.spearImpact = wrapper; spearWrapper = wrapper; }
  catch (_) { spearHookBlocked = true; spearWrapper = null; }
}

window.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !isGameCanvas(e.target) || !isPlaying()) return;
  if (!getMe()) return;
  const clicked = nowMs();
  const px = e.clientX, py = e.clientY;
  if (pendingClick) clearTimeout(pendingClick);
  pendingClick = setTimeout(() => {
    pendingClick = null;
    const cur = getMe();
    if (!cur || cur.dead || cur.eaten) return;
    if (lastImpact >= clicked) return;
    if (!hasSpear(cur) || !attackActive(cur)) return;
    const tip = spearTipOf(cur);
    const w = tip || screenToWorld(px, py);
    hitEnemiesAt(w ? w.x : undefined, w ? w.y : undefined, 52, 34, cur, { tip: !!tip, source: 'fallback' });
  }, 80);
}, true);

function isPlaying() {
  return typeof mode === 'undefined' || !/^(menu|title|lobby|pause|paused|over|gameover|loading)$/i.test(String(mode));
}

let prevTime = nowMs();
function tick(now) {
  const dt = Math.min(0.05, Math.max(0, (now - prevTime) / 1000));
  prevTime = now;
  ensureSpearHook();
  if (isPlaying()) update(dt);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
ensureSpearHook();
hookNetAndWorld();

window.EnemySystem = {
  isPredator,
  mobs,
  types: TYPES,
  registerType,
  spawnMob,
  hitEnemiesAt,
  damageMob,
  hurtPlayer,
  giveLoot,
  populateIsland,
  resolveMobCollisions,
  canStepTo,
  moveMob,
  isPointOnLand,
  onLandLikePlayer,
  playerSurface,
  getIslandPos,
  islandKey,
  findIslandById,
  stepFeet,
  netState,
  applyState,
  applyEvent,
  applyNetMessage,
  isHost,
  hasSpear,
  SHORE_MARGIN,
  MIND,
  utils: { rand, clamp, dist, lerp, normAngle, stepAngle, lerpAngle },
  debug() {
    const me = getMe();
    const near = me && mobs.length ? Math.min(...mobs.map((m) => dist(m.x, m.y, me.x, me.y))) : null;
    const modes = { press: 0, ring: 0, withdraw: 0, hold: 0, idle: 0 };
    let farmable = 0;
    for (const m of mobs) {
      if (!isPredator(m)) continue;
      const md = m._mind;
      if (md && modes[md.mode] != null) modes[md.mode]++;
      if (me && dist(m.x, m.y, me.x, me.y) <= MIND.spearGuard) farmable++;
    }
    const surf = me ? playerSurface(me) : null;
    let shoreGap = null;
    const land = me ? gameLand(me.x, me.y) : null;
    if (me && land) {
      const p = getIslandPos(land);
      const dx = me.x - p.x, dy = me.y - p.y;
      shoreGap = +(edgeRadius(land, Math.atan2(dy / .82, dx)) - Math.hypot(dx, dy / .82)).toFixed(1);
    }
    return {
      mode: typeof mode === 'undefined' ? '(нет)' : mode,
      isHost: isHost(), netOn: netOn(),
      player: me && { x: Math.round(me.x), y: Math.round(me.y), hp: me.hp ?? me.health, immune: me.immune },
      surface: surf,
      shoreGapPx: shoreGap,
      mobs: mobs.length,
      modes,
      inSpearRange: farmable,
      nearestMobPx: near == null ? null : +near.toFixed(1),
      withdraws, touchHits,
      slots: MIND.slots, withdrawDist: MIND.withdrawDist,
      heldId: readHeldId(me), hasSpear: hasSpear(me), attackActive: attackActive(me),
      lastHitSource,
      spearHooked: typeof window.spearImpact === 'function' && window.spearImpact === spearWrapper,
      drawHooked: typeof _drawIslandGround === 'function'
    };
  },
  reset() {
    mobs.length = 0;
    populatedIslandIds.clear();
    resetNet();
    lastHurtAt.clear();
    touchHits = 0; withdraws = 0;
    if (pendingClick) { clearTimeout(pendingClick); pendingClick = null; }
    spearCd = 0;
    lastImpact = -1e9;
    lastHitSource = null;
    if (isHost()) syncIslands();
  }
};
})();