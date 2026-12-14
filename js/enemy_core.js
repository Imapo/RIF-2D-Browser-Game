/* ============================================================
   RIF · ЯДРО СИСТЕМЫ ВРАГОВ И МОБОВ (js/enemy_core.js)
   Подключать после core.js, world.js, gameplay.js, input.js, render.js, net-sync.js
   и перед модулями конкретных мобов (enemy_spider.js и др.).

   Урон ближнего боя наносится ТОЛЬКО когда:
     · игру сама вызвала spearImpact (доверенный вызов), либо
     · в руках действительно копьё И идёт замах, и цель в конусе прицела.
   Голый клик по канвасу больше не наносит урона.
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

// Сетевое сглаживание и предсказание на стороне гостя
const net = { lastT: null, off: null, interval: 80, jitter: 10 };
const predictedDead = new Map(); // id -> время предсказанной смерти

const AIM_CONE = 0.95; // ~55° в каждую сторону от прицела
const SPEAR_RE = /spear|pike|harpoon|копь/i;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const lerp = (a, b, t) => a + (b - a) * t;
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

function resetNet() {
  net.lastT = null;
  net.off = null;
  net.interval = 80;
  net.jitter = 10;
  predictedDead.clear();
  for (const m of mobs) {
    m._buf = null;
    m._kicks = null;
  }
}

// Гость показывает мобов чуть в прошлом, чтобы всегда было между чем интерполировать
function interpDelay() {
  return clamp(net.interval * 1.5 + net.jitter * 2 + 10, 60, 300);
}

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
  // t > 1 — короткая экстраполяция (не дальше 75 мс и 65% интервала), если пакет задержался
  const span = Math.max(1, b.t - a.t);
  const maxExtrap = Math.min(75, span * 0.65);
  const t = clamp((rt - a.t) / span, 0, 1 + maxExtrap / span);
  return { x: lerp(ax, bx, t), y: lerp(ay, by, t), angle: lerpAngle(a.angle, b.angle, t) };
}

// Предсказанное отталкивание: держим смещение, пока хост не подтвердит удар,
// затем плавно убираем — к этому моменту оно уже есть в позиции от хоста
function kickOffset(mob, now) {
  let x = 0;
  let y = 0;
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
  if (typeof NET !== 'undefined' && NET && typeof NET.send === 'function') {
    NET.send(type, payload);
    return true;
  }
  if (typeof RaftNet !== 'undefined' && RaftNet && typeof RaftNet.send === 'function') {
    RaftNet.send(type, payload);
    return true;
  }
  return false;
}

function getMe() {
  return typeof ME !== 'undefined' && ME ? ME : null;
}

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
   ЧЕМ ИГРОК ДЕРЁТСЯ: чтение предмета в руках и факта замаха.
   Всё в try/catch и с fail-closed: не смогли подтвердить — урона нет.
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
    () => p && p.held,
    () => p && p.heldItem,
    () => p && p.hand,
    () => p && p.handItem,
    () => p && p.equipped,
    () => p && p.equip,
    () => p && p.weapon,
    () => p && p.tool,
    () => p && p.activeItem,
    () => p && p.curItem,
    () => p && p.item,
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
    try {
      const id = idFrom(t());
      if (id) return id;
    } catch (_) {}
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

// Активный замах/укол. Если игра не exposes такое состояние — возвращаем false,
// и страховочный путь просто не наносит урона (лучше промолчать, чем бить голым кликом).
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
    const dx = wx - actor.x;
    const dy = wy - actor.y;
    if (Math.hypot(dx, dy) > 4) return Math.atan2(dy, dx);
  }
  const a = actor.aim ?? actor.angle ?? actor.dir ?? actor.rot;
  return typeof a === 'number' && isFinite(a) ? a : null;
}

// Обратное преобразование экрана в мир: sx/sy аффинны, снимаем масштаб и сдвиг пробой
function screenToWorld(px, py) {
  try {
    if (typeof sx !== 'function' || typeof sy !== 'function') return null;
    const x0 = sx(0), x1 = sx(1), y0 = sy(0), y1 = sy(1);
    const kx = x1 - x0, ky = y1 - y0;
    if (!isFinite(kx) || !isFinite(ky) || Math.abs(kx) < 1e-6 || Math.abs(ky) < 1e-6) return null;
    let cx = px, cy = py;
    const cv = (typeof g !== 'undefined' && g && g.canvas) ? g.canvas : null;
    if (cv && typeof cv.getBoundingClientRect === 'function') {
      const r = cv.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const lw = (typeof W === 'number' && isFinite(W)) ? W : r.width;
        const lh = (typeof H === 'number' && isFinite(H)) ? H : r.height;
        cx = (px - r.left) * (lw / r.width);
        cy = (py - r.top) * (lh / r.height);
      }
    }
    const wx = (cx - x0) / kx;
    const wy = (cy - y0) / ky;
    if (!isFinite(wx) || !isFinite(wy)) return null;
    return { x: wx, y: wy };
  } catch (_) {
    return null;
  }
}

function isGameCanvas(el) {
  if (!el || el.tagName !== 'CANVAS') return false;
  if (el.id === 'ic') return false; // холст заставки
  try {
    if (typeof g !== 'undefined' && g && g.canvas) return el === g.canvas;
  } catch (_) {}
  return true;
}

/* ============================================================
   МИР И ОСТРОВА
   ============================================================ */
function getTravel() {
  return typeof travel === 'number' && isFinite(travel) ? travel : 0;
}

function getIslandPos(isl) {
  const tr = getTravel();
  if (typeof isl.wx === 'number' && isFinite(isl.wx)) {
    return {
      x: isl.wx - tr,
      y: typeof isl.y === 'number' && isFinite(isl.y) ? isl.y : 0
    };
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

function isPointOnLand(isl, worldX, worldY, margin = 12) {
  if (!isl) return false;
  const pos = getIslandPos(isl);
  const dx = worldX - pos.x;
  const dy = worldY - pos.y;
  const ang = Math.atan2(dy / 0.82, dx);
  const edgeR = edgeRadius(isl, ang);
  const maxR = Math.max(32, edgeR - margin);
  const normDist = Math.hypot(dx, dy / 0.82);
  if (normDist > maxR) return false;
  if (typeof islandAt === 'function') {
    const hit = islandAt(worldX, worldY);
    if (hit && hit !== isl && typeof islands !== 'undefined' && islands.includes(hit)) return false;
  }
  return true;
}

function resolveMobCollisions(isl, worldX, worldY, radius) {
  let x = worldX;
  let y = worldY;
  if (typeof envResolve === 'function') {
    const res = envResolve(x, y, radius);
    if (res && typeof res.x === 'number' && typeof res.y === 'number') {
      x = res.x;
      y = res.y;
    }
  } else if (typeof resolveIslandCollisions === 'function') {
    const res = resolveIslandCollisions(x, y, radius);
    if (res && typeof res.x === 'number' && typeof res.y === 'number') {
      x = res.x;
      y = res.y;
    }
  }
  if (isl) {
    const pos = getIslandPos(isl);
    const dx = x - pos.x;
    const dy = y - pos.y;
    const ang = Math.atan2(dy / 0.82, dx);
    const edgeR = edgeRadius(isl, ang);
    const maxR = Math.max(28, edgeR - radius - 6);
    const stretchedY = dy / 0.82;
    const d = Math.hypot(dx, stretchedY);
    if (d > maxR && d > 0.0001) {
      x = pos.x + (dx / d) * maxR;
      y = pos.y + (stretchedY / d) * maxR * 0.82;
    }
  }
  return { x, y };
}

/* плот — преграда: выталкиваем противника из плит (круг против квадрата) */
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
  mob.lx = mob.x - pos.x;
  mob.ly = mob.y - pos.y;
}

/* ---------- охота на чаек ---------- */
const PEACEFUL = ['gull'];      // эти типы не пугают чаек и не охотятся
const HUNT = { see: 170, busy: 170, speed: 95, giveUp: 3, rest: 8 };
const isPredator = m => !!m && !m.dead && !PEACEFUL.includes(m.type);

/* from — где противник был до своего обычного шага */
function huntGulls(mob, dt, from) {
  mob._huntRest = Math.max(0, (mob._huntRest || 0) - dt);
  if (mob._huntRest > 0 || !isPredator(mob)) return;
  // игрок всегда важнее чайки
  if (getPlayers().some(p => p && !p.dead && !p.eaten && dist(p.x, p.y, from.x, from.y) < HUNT.busy)) return;
  let prey = null, best = HUNT.see;
  for (const m of mobs) {
    const on = m.type === 'gull' && !m.dead && m.custom && m.custom.on;
    if (!on || on.raft || (mob.islandId != null && String(mob.islandId) !== on.islId)) continue;
    const d = dist(from.x, from.y, m.x, m.y);
    if (d < best) { best = d; prey = m; }
  }
  if (!prey) { mob._huntT = 0; return; }
  mob._huntT = (mob._huntT || 0) + dt;
  if (mob._huntT > HUNT.giveUp) { mob._huntT = 0; mob._huntRest = HUNT.rest; return; }

  const a = Math.atan2(prey.y - from.y, prey.x - from.x);
  const isl = mob.islandId != null ? findIslandById(mob.islandId) : null;
  const step = Math.min(best, HUNT.speed * dt);
  const next = resolveMobCollisions(isl, from.x + Math.cos(a) * step, from.y + Math.sin(a) * step, mob.radius);
  mob.x = next.x; mob.y = next.y; mob.angle = a;
  if (isl) { const ip = getIslandPos(isl); mob.lx = mob.x - ip.x; mob.ly = mob.y - ip.y; }

  if (dist(mob.x, mob.y, prey.x, prey.y) < (mob.radius || 15) + 10) {
    mob._huntT = 0; mob._huntRest = HUNT.rest;
    damageMob(prey, prey.hp, a, mob);
  }
}

/* противники не заходят друг в друга: расталкиваем пересекающиеся круги */
function separateMobs() {
  const list = mobs.filter(m => m && !m.dead && m.type !== 'gull');
  const rooted = m => !!(TYPES[m.type] && TYPES[m.type].rooted);
  const shift = (m, dx, dy) => {
    const isl = m.islandId != null ? findIslandById(m.islandId) : null;
    const p = resolveMobCollisions(isl, m.x + dx, m.y + dy, m.radius);
    m.x = p.x; m.y = p.y;
    if (isl) { const ip = getIslandPos(isl); m.lx = m.x - ip.x; m.ly = m.y - ip.y; }
  };
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], ra = rooted(a), rb = rooted(b);
      if (ra && rb) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      const over = (a.radius || 15) + (b.radius || 15) - d;
      if (over <= 0) continue;
      const nx = d > .01 ? dx / d : 1, ny = d > .01 ? dy / d : 0;
      const push = over * (ra || rb ? 1 : .5); // укоренённый стоит, отходит другой
      if (!ra) shift(a, -nx * push, -ny * push);
      if (!rb) shift(b, nx * push, ny * push);
    }
  }
}

function pushEnemyEvent(ev) {
  if (!ev || !ev.e) return;
  if (netOn() && isHost()) {
    netSend('we', Object.assign({ _mob: 1, seq: ++eventSeq }, ev));
  }
}

function registerType(typeName, def) {
  TYPES[typeName] = def;
}

function spawnMob(typeName, isl, localX, localY, opts = {}) {
  const def = TYPES[typeName];
  if (!def) return null;
  const pos = isl ? getIslandPos(isl) : { x: opts.x || 0, y: opts.y || 0 };
  const islandId = isl ? islandKey(isl) : (opts.islandId != null ? String(opts.islandId) : null);
  const lx = typeof localX === 'number' ? localX : 0;
  const ly = typeof localY === 'number' ? localY : 0;
  const mob = {
    id: opts.id || (typeName + '_' + Math.random().toString(36).slice(2, 8)),
    type: typeName,
    islandId,
    lx,
    ly,
    homeLx: lx,
    homeLy: ly,
    targetLx: lx,
    targetLy: ly,
    x: typeof opts.x === 'number' ? opts.x : pos.x + lx,
    y: typeof opts.y === 'number' ? opts.y : pos.y + ly,
    angle: typeof opts.angle === 'number' ? opts.angle : rand(-Math.PI, Math.PI),
    hp: typeof opts.hp === 'number' ? opts.hp : def.hp,
    maxHp: typeof opts.maxHp === 'number' ? opts.maxHp : def.hp,
    radius: def.radius || 15,
    state: opts.state || 'idle',
    stateTimer: typeof opts.stateTimer === 'number' ? opts.stateTimer : rand(0.5, 1.2),
    attackCd: 0,
    hitFlash: 0,
    stride: rand(0, Math.PI * 2),
    dead: false,
    custom: def.create ? def.create(opts, isl) : {}
  };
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
        rand,
        clamp,
        dist,
        getIslandPos,
        islandKey,
        edgeRadius,
        isPointOnLand,
        getPlayers
      });
    }
  }
}

function syncIslands() {
  if (!isHost()) return;
  if (typeof islands === 'undefined' || !Array.isArray(islands)) return;
  if (islands.length === 0 && populatedIslandIds.size > 0) {
    populatedIslandIds.clear();
    for (let i = mobs.length - 1; i >= 0; i--) {
      if (mobs[i].type !== 'gull') mobs.splice(i, 1);
    }
  }
  for (const isl of islands) {
    if (isl) populateIsland(isl);
  }
}

function applyHurtToTarget(targetPlayer, dmg, fromX, fromY, msg) {
  if (!targetPlayer || targetPlayer.dead || targetPlayer.eaten || (targetPlayer.immune || 0) > 0) return;
  const hpKey = typeof targetPlayer.hp === 'number'
    ? 'hp'
    : typeof targetPlayer.health === 'number'
      ? 'health'
      : null;
  if (hpKey) {
    targetPlayer[hpKey] = Math.max(0, targetPlayer[hpKey] - dmg);
    if (targetPlayer[hpKey] <= 0) {
      if (typeof RaftPlayer !== 'undefined' && RaftPlayer && typeof RaftPlayer.beginDeath === 'function') {
        const onRaft = typeof raftAt === 'function' ? !!raftAt(targetPlayer.x, targetPlayer.y) : false;
        const isl = typeof islandAt === 'function' ? islandAt(targetPlayer.x, targetPlayer.y) : null;
        RaftPlayer.beginDeath(targetPlayer, {
          water: !onRaft && !isl,
          onRaft,
          sfx: typeof sfxMe === 'function' ? sfxMe : null
        });
      } else if (typeof playerDied === 'function') {
        playerDied(targetPlayer.id);
      }
    }
  }
  if (typeof fromX === 'number' && typeof fromY === 'number') {
    const ang = Math.atan2(targetPlayer.y - fromY, targetPlayer.x - fromX);
    targetPlayer.x += Math.cos(ang) * 10;
    targetPlayer.y += Math.sin(ang) * 10;
  }
  if (typeof shake === 'number') shake = Math.max(shake, 6);
  if (typeof burstAt === 'function') {
    burstAt(targetPlayer.x, targetPlayer.y, '#c93b2b', 8, 85, 0.45);
  }
  if (typeof sfx === 'function') {
    try { sfx('nibble'); } catch (_) {}
  }
  if (typeof fx !== 'undefined' && Array.isArray(fx)) {
    fx.push({ x: targetPlayer.x, y: targetPlayer.y - 16, t: 0, txt: `-${dmg} HP` });
  }
  if (msg && typeof toast === 'function') {
    toast(`${msg} -${dmg} HP`);
  }
}

function hurtPlayer(dmg, fromX, fromY, msg = '🕷️ Покил-тарантул укусил!', targetPlayer = null) {
  if (!isHost()) return;
  const p = targetPlayer || getMe();
  if (!p || p.dead || p.eaten || (p.immune || 0) > 0) return;
  const seq = ++hitSeq;
  const ev = {
    _mob: 1,
    e: 'hurt',
    seq: ++eventSeq,
    hseq: seq,
    targetId: p.id ?? 'me',
    dmg,
    fromX: typeof fromX === 'number' ? Math.round(fromX) : null,
    fromY: typeof fromY === 'number' ? Math.round(fromY) : null,
    msg: msg || null
  };
  const me = getMe();
  if (me && p === me) {
    lastHitSeq = seq;
    applyHurtToTarget(me, dmg, fromX, fromY, msg);
  } else if (netOn()) {
    netSend('we', ev);
  }
}

function giveLoot(items, recipient = null) {
  if (!isHost()) return;
  const target = recipient || getMe();
  if (!target) return;
  if (typeof placePlayer === 'function') {
    const left = placePlayer(target.id, items);
    if (Array.isArray(left) && left.length && typeof lReady === 'function' && lReady() && typeof LOOT !== 'undefined' && LOOT && LOOT.dropNearPlayer) {
      for (const rem of left) LOOT.dropNearPlayer(rem, target);
    }
    const me = getMe();
    if (me && target === me && typeof INV !== 'undefined' && INV && typeof INV.refresh === 'function') {
      INV.refresh();
    }
  }
}

function damageMob(mob, dmg, hitAngle, attacker = null, byId = null) {
  if (!mob || mob.dead) return;
  if (netOn() && !isHost()) {
    const me = getMe();
    const predDmg = Math.max(1, Math.round(dmg * (1 - (TYPES[mob.type]?.armor || 0))));
    mob.hp = Math.max(0, mob.hp - predDmg);
    mob.hitFlash = Math.max(mob.hitFlash || 0, 0.16);
    mob._predHitAt = performance.now();
    // Отталкиваем сразу, не дожидаясь хоста
    const pkb = typeof hitAngle === 'number' ? hitAngle : mob.angle + Math.PI;
    const pisl = TYPES[mob.type]?.rooted ? null : findIslandById(mob.islandId);
    if (pisl || mob.type === 'gull') {
      const np = resolveMobCollisions(pisl, mob.x + Math.cos(pkb) * 9, mob.y + Math.sin(pkb) * 9, mob.radius);
      (mob._kicks || (mob._kicks = [])).push({ x: np.x - mob.x, y: np.y - mob.y, born: mob._predHitAt, ack: 0 });
    }
    if (typeof burstAt === 'function') {
      burstAt(mob.x, mob.y, '#8c1628', 8, 85, 0.35);
    }
    if (typeof fx !== 'undefined' && Array.isArray(fx)) {
      fx.push({ x: mob.x, y: mob.y - 14, t: 0, txt: `-${predDmg}` });
    }
    netSend('act', {
      a: 'hitMob',
      by: me ? me.id : null,
      mobId: mob.id,
      dmg,
      hitAngle: typeof hitAngle === 'number' ? +hitAngle.toFixed(3) : null,
      from: attacker ? attacker.id : (me ? me.id : null),
      clientX: attacker ? Math.round(attacker.x) : (me ? Math.round(me.x) : null),
      clientY: attacker ? Math.round(attacker.y) : (me ? Math.round(me.y) : null),
      mobX: Math.round(mob.x),
      mobY: Math.round(mob.y)
    });
    if (mob.hp <= 0 && !mob._predDead) {
      mob._predDead = true;
      mob.dead = true;
      const def = TYPES[mob.type];
      if (def && typeof def.onDeathVisual === 'function') {
        def.onDeathVisual(mob);
      }
      predictedDead.set(mob.id, performance.now());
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
  const nextPos = resolveMobCollisions(isl, mob.x + Math.cos(kb) * 9, mob.y + Math.sin(kb) * 9, mob.radius);
  if (isl) {
    const ip = getIslandPos(isl);
    mob.lx = nextPos.x - ip.x;
    mob.ly = nextPos.y - ip.y;
    mob.x = nextPos.x;
    mob.y = nextPos.y;
  } else if (mob.type === 'gull') {
    mob.x = nextPos.x;
    mob.y = nextPos.y;
  }
  if (mob.state === 'idle' || mob.state === 'patrol') {
    mob.state = 'chase';
    mob.stateTimer = 3.2;
  }
  if (typeof burstAt === 'function') {
    burstAt(mob.x, mob.y, '#8c1628', 11, 95, 0.42);
  }
  if (typeof fx !== 'undefined' && Array.isArray(fx)) {
    fx.push({ x: mob.x, y: mob.y - 14, t: 0, txt: `-${finalDmg}` });
  }
  pushEnemyEvent({
    e: 'hit',
    id: mob.id,
    by: byId ?? (attacker || getMe())?.id ?? null,
    x: Math.round(mob.x),
    y: Math.round(mob.y),
    dmg: finalDmg
  });
  if (mob.hp <= 0) {
    mob.dead = true;
    const def = TYPES[mob.type];
    if (def && def.onDeath) {
      def.onDeath(mob, attacker || getMe());
    }
    pushEnemyEvent({
      e: 'death',
      id: mob.id,
      mobType: mob.type,
      x: Math.round(mob.x),
      y: Math.round(mob.y)
    });
  }
}

/* ============================================================
   БЛИЖНИЙ БОЙ
   opts.trusted — вызов из spearImpact самой игры (оружие проверять не нужно)
   opts.tip     — wx/wy это реальное остриё копья, а не точка клика
   Бьём ОДНУ ближайшую валидную цель, а не всех вокруг.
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

  let best = null;
  let bestScore = Infinity;
  for (const mob of mobs) {
    if (!mob || mob.dead || mob.custom?.hidden || (mob.custom?.alt || 0) > 20) continue;
    const dPlr = dist(actor.x, actor.y, mob.x, mob.y);
    const dTip = dist(tx, ty, mob.x, mob.y);
    const grab = !!mob.custom?.holding;
    // «holding» больше не даёт бесконечную дальность — только чуть больший радиус и приоритет
    const nearReach = (grab ? reach * 1.5 : reach) + mob.radius;
    const tipHit = hasTip && dTip <= mob.radius + 22 && dPlr <= nearReach + 46;
    let ok = tipHit;
    if (!ok && dPlr <= nearReach) {
      if (!hasTip || dTip <= mob.radius + reach) {
        if (dPlr <= mob.radius + 26 || aim === null) {
          ok = true; // вплотную — достаём даже сбоку
        } else {
          const a = Math.atan2(mob.y - actor.y, mob.x - actor.x);
          ok = Math.abs(normAngle(a - aim)) <= AIM_CONE;
        }
      }
    }
    if (!ok) continue;
    const score = (hasTip ? dTip : dPlr) - (grab ? 40 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = mob;
    }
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
      if (err > 40) {
        f.x = r.x;
        f.y = r.y;
      } else {
        need[leg.group] = Math.max(need[leg.group], err);
      }
    }
  });
  const g1 = need[0] >= need[1] ? 0 : 1;
  if (need[g1] > limit && !busy[1 - g1] && !busy[g1]) {
    c.legs.forEach((f, n) => {
      if (defs[n].group !== g1 || f.t < 1) return;
      f.fx = f.x;
      f.fy = f.y;
      f.t = 0;
      f.dur = dur;
    });
  }
}

function serializeCustom(mob) {
  const def = TYPES[mob.type];
  if (def && typeof def.serialize === 'function') {
    return def.serialize(mob);
  }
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
  if (def && typeof def.applySnap === 'function') {
    def.applySnap(mob, snapCustom);
    return;
  }
  const c = mob.custom || (mob.custom = {});
  for (const key of Object.keys(snapCustom)) {
    if (snapCustom[key] !== undefined) c[key] = snapCustom[key];
  }
}

function netState() {
  return {
    t: Math.round(performance.now()),
    hs: hitSeq,
    es: eventSeq,
    m: mobs.filter((m) => m && !m.dead).map((m) => [
      m.id,
      m.type,
      m.islandId != null ? String(m.islandId) : null,
      Math.round(m.lx * 10) / 10,
      Math.round(m.ly * 10) / 10,
      Math.round(m.x * 10) / 10,
      Math.round(m.y * 10) / 10,
      +m.angle.toFixed(2),
      Math.max(0, Math.round(m.hp)),
      Math.round(m.maxHp),
      m.state,
      +m.stateTimer.toFixed(2),
      serializeCustom(m)
    ])
  };
}

function applyState(state) {
  if (!state || isHost()) return;
  if (typeof state.hs === 'number' && state.hs < lastHitSeq) {
    lastHitSeq = 0;
  }
  if (typeof state.es === 'number' && state.es < lastEventSeq) {
    lastEventSeq = 0;
  }
  if (!Array.isArray(state.m)) return;
  const nowMs = performance.now();
  const t = typeof state.t === 'number' ? state.t : nowMs;
  if (net.lastT !== null) {
    // Повтор или устаревший пакет (applyState может вызываться из двух хуков)
    if (t <= net.lastT && net.lastT - t < 2000) return;
    if (t < net.lastT) resetNet(); // новый хост / перезапуск
  }
  const off = nowMs - t;
  if (net.off === null || Math.abs(off - net.off) > 1000) {
    net.off = off;
  } else {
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
    // Не воскрешаем моба, которого гость уже добил, пока хост об этом не узнал
    if (predictedDead.has(id)) {
      if (nowMs - predictedDead.get(id) < 950) continue;
      predictedDead.delete(id);
    }
    incomingIds.add(id);
    const isl = islandId != null ? findIslandById(islandId) : null;
    const worldX = isl ? (getIslandPos(isl).x + lx) : x;
    const worldY = isl ? (getIslandPos(isl).y + ly) : y;
    let mob = mobs.find((m) => m.id === id);
    if (!mob) {
      mob = spawnMob(typeName, isl, lx, ly, {
        id,
        islandId: islandId != null ? String(islandId) : null,
        x: worldX,
        y: worldY,
        angle,
        hp,
        maxHp,
        state: st,
        stateTimer
      });
      if (mob && customSnap) applyCustomSnap(mob, customSnap);
    } else {
      const recentlyPredicted = typeof mob._predHitAt === 'number' && (nowMs - mob._predHitAt) < 1200;
      mob.islandId = islandId != null ? String(islandId) : null;
      // Позицию не трогаем: её плавно считает update() из буфера.
      // Вспышку удара тоже: за неё отвечает только событие 'hit'.
      mob.hp = recentlyPredicted ? Math.min(mob.hp, hp) : hp;
      mob.maxHp = maxHp;
      mob.state = st;
      mob.stateTimer = stateTimer;
      if (customSnap) applyCustomSnap(mob, customSnap);
    }
    if (mob) pushSample(mob, { t, lx, ly, x, y, angle });
  }
  for (let i = mobs.length - 1; i >= 0; i--) {
    if (!incomingIds.has(mobs[i].id)) {
      mobs.splice(i, 1);
    }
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
        // Свой удар уже проигран — только подтверждаем отталкивание
        const kick = mob._kicks && mob._kicks.find((k) => !k.ack);
        if (kick) kick.ack = performance.now();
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
      if (!isHost() && def && typeof def.onDeathVisual === 'function') {
        def.onDeathVisual(mob);
      }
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
      const hasClientMobPos = typeof msg.mobX === 'number' && typeof msg.mobY === 'number' && isFinite(msg.mobX) && isFinite(msg.mobY);
      const dClient = hasClientMobPos ? dist(ax, ay, msg.mobX, msg.mobY) : Infinity;
      const dLagShift = hasClientMobPos ? dist(mob.x, mob.y, msg.mobX, msg.mobY) : 0;
      // Компенсация задержки интерполяции (interpDelay): учитываем позицию моба, которую видел клиент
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
  if (hNow) {
    syncIslands();
  }
  for (const typeName of Object.keys(TYPES)) {
    const def = TYPES[typeName];
    if (def && typeof def.globalUpdate === 'function') {
      def.globalUpdate(dt, {
        isHost: hNow,
        mobs,
        spawnMob,
        hurtPlayer,
        getMe,
        getPlayers,
        rand,
        clamp,
        dist
      });
    }
  }
  if (hNow) separateMobs();
  for (let i = mobs.length - 1; i >= 0; i--) {
    const mob = mobs[i];
    if (!mob || mob.dead) {
      mobs.splice(i, 1);
      continue;
    }
    if (mob.hitFlash > 0) mob.hitFlash = Math.max(0, mob.hitFlash - dt);
    const def = TYPES[mob.type];
    if (hNow) {
      const from = { x: mob.x, y: mob.y };
      if (def && typeof def.update === 'function') def.update(mob, dt, def);
      if (def && !def.rooted && !mob.dead) huntGulls(mob, dt, from);
      if (def && !def.rooted && !mob.dead) keepOffRaft(mob);
    } else {
      const isl = mob.islandId != null ? findIslandById(mob.islandId) : null;
      const ip = isl ? getIslandPos(isl) : null;
      const now = performance.now();
      const p = samplePosition(mob, !!ip, now);
      if (p) {
        const k = kickOffset(mob, now);
        if (ip) {
          mob.lx = p.x + k.x;
          mob.ly = p.y + k.y;
          mob.x = ip.x + mob.lx;
          mob.y = ip.y + mob.ly;
        } else {
          mob.x = p.x + k.x;
          mob.y = p.y + k.y;
        }
        mob.angle = p.angle;
      }
      // Таймер идёт и между пакетами, иначе замах анимируется рывками
      mob.stateTimer = Math.max(0, mob.stateTimer - dt);
      if (def && typeof def.clientTick === 'function') {
        def.clientTick(mob, dt, def);
      }
    }
    if (def && typeof def.animate === 'function' && !mob.dead) {
      def.animate(mob, dt);
    }
  }
}

function hookNetAndWorld() {
  if (typeof window.packSt === 'function') {
    const _packSt = window.packSt;
    window.packSt = function () {
      const base = _packSt.apply(this, arguments) || {};
      if (isHost()) {
        base.mobs = netState();
      }
      return base;
    };
  }
  if (typeof window.unpackSt === 'function') {
    const _unpackSt = window.unpackSt;
    window.unpackSt = function (d) {
      const res = _unpackSt.apply(this, arguments);
      if (!isHost() && d && d.mobs) {
        applyState(d.mobs);
      }
      return res;
    };
  }
  if (typeof window.applyWe === 'function') {
    const _applyWe = window.applyWe;
    window.applyWe = function (d) {
      if (d && d._mob) {
        applyEvent(d);
        return;
      }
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
      if (ev && ev._mob) {
        applyEvent(ev);
        return;
      }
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
      if (X < -R * 2.2 - W * 0.6 || X > W * 1.6 + R * 2.2 || Y < -R * 2.2 - H * 0.6 || Y > H * 1.6 + R * 2.2) {
        return res;
      }
    }
    const ip = getIslandPos(isl);
    for (const mob of mobs) {
      if (!mob || mob.dead || mob._predDead || String(mob.islandId) !== islId) continue;
      const def = TYPES[mob.type];
      if (!def || typeof def.draw !== 'function') continue;
      // Всегда от текущей позиции острова, иначе моб дрожит при движении мира
      const worldX = ip.x + mob.lx;
      const worldY = ip.y + mob.ly;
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

// spearImpact может быть объявлен позже загрузки этого файла — переставляем хук на лету
function ensureSpearHook() {
  if (spearHookBlocked) return;
  const cur = window.spearImpact;
  if (cur === spearWrapper) return;
  if (typeof cur !== 'function') {
    spearWrapper = null;
    return;
  }
  const orig = cur;
  const wrapper = function () {
    lastImpact = performance.now();
    const me = getMe();
    const tip = spearTipOf(me);
    // Игра сама сообщила об ударе копьём — это доверенный источник
    if (hitEnemiesAt(tip ? tip.x : undefined, tip ? tip.y : undefined, 58, 34, me, { trusted: true, tip: !!tip })) {
      return;
    }
    return orig.apply(this, arguments);
  };
  try {
    window.spearImpact = wrapper;
    spearWrapper = wrapper;
  } catch (_) {
    spearHookBlocked = true;
    spearWrapper = null;
  }
}

window.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !isGameCanvas(e.target) || !isPlaying()) return;
  if (!getMe()) return;
  const clicked = performance.now();
  const px = e.clientX;
  const py = e.clientY;
  if (pendingClick) clearTimeout(pendingClick);
  pendingClick = setTimeout(() => {
    pendingClick = null;
    const cur = getMe();
    if (!cur || cur.dead || cur.eaten) return;
    if (lastImpact >= clicked) return;              // spearImpact уже отработал
    if (!hasSpear(cur) || !attackActive(cur)) return; // нет копья или нет замаха — урона нет
    const tip = spearTipOf(cur);
    const w = tip || screenToWorld(px, py);
    hitEnemiesAt(w ? w.x : undefined, w ? w.y : undefined, 52, 34, cur, {
      tip: !!tip,
      source: 'fallback'
    });
  }, 80);
}, true);

function isPlaying() {
  return typeof mode === 'undefined' || !/^(menu|title|lobby|pause|paused|over|gameover|loading)$/i.test(String(mode));
}

let prevTime = performance.now();
function tick(now) {
  const dt = Math.min(0.05, Math.max(0, (now - prevTime) / 1000));
  prevTime = now;
  ensureSpearHook();
  if (isPlaying()) {
    update(dt);
  }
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
  isPointOnLand,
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
  utils: { rand, clamp, dist, lerp, normAngle, stepAngle, lerpAngle },
  debug() {
    const me = getMe();
    const near = me && mobs.length ? Math.min(...mobs.map((m) => dist(m.x, m.y, me.x, me.y))) : null;
    return {
      mode: typeof mode === 'undefined' ? '(нет)' : mode,
      isHost: isHost(),
      netOn: netOn(),
      player: me && { x: me.x, y: me.y, hp: me.hp ?? me.health, immune: me.immune, dead: me.dead },
      heldId: readHeldId(me),
      hasSpear: hasSpear(me),
      attackActive: attackActive(me),
      lastHitSource,
      mobs: mobs.length,
      nearestMobPx: near,
      spearHooked: typeof window.spearImpact === 'function' && window.spearImpact === spearWrapper,
      spearHookBlocked,
      drawHooked: typeof _drawIslandGround === 'function'
    };
  },
  reset() {
    mobs.length = 0;
    populatedIslandIds.clear();
    resetNet();
    if (pendingClick) { clearTimeout(pendingClick); pendingClick = null; }
    spearCd = 0;
    lastImpact = -1e9;
    lastHitSource = null;
    if (isHost()) syncIslands();
  }
};
})();