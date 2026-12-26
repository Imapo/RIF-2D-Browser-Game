/* ============================================================
   RIF · МОБ: ЧАЙКА (js/enemy_gull.js)
   Подключать после js/enemy_core.js

   Поведение:
   • появляются по одной, с паузой, и только за пределами экрана;
   • на плот садятся редко, вдали от игрока, не больше одной сразу
     и ненадолго — при приближении сразу улетают;
   • после посадки на плот действует пауза на весь выводок.
   ============================================================ */
(function () {
'use strict';

const ES = window.EnemySystem;
if (!ES || typeof ES.registerType !== 'function') return;

const { rand, clamp, dist, stepAngle } = ES.utils;
const AIR_ALT_THRESHOLD = 8;

const GULL = {
  count: 2,                 // чаек одновременно (на узком экране — одна)
  firstDelay: [7, 14],      // первая чайка не сразу после старта
  spawnGap: [9, 17],        // пауза между появлениями
  respawn: [26, 44],        // пауза после гибели
  idleGap: [2.5, 5],        // перепроверка, когда стая уже полная
  height: 70,
  edgeMargin: [220, 480],   // запас за границей экрана
  raftChance: 0.12,         // шанс выбрать плот целью посадки
  raftCooldown: [30, 52],   // пауза на всю стаю после посещения плота
  raftStay: [4.5, 8.5],     // недолго сидят на плоту
  isleStay: [10, 22],
  keepAway: 78,             // не садятся ближе этого к игроку
  fleeDist: 46,             // улетают, если игрок подошёл
  beastDist: 62,            // замечают хищника
  react: [0.2, 0.55],       // задержка испуга перед хищником: иногда не успевают
  farLimit: 1400
};

let gullTimer = rand(GULL.firstDelay[0], GULL.firstDelay[1]);
let clock = 0;
let raftClaim = null;
let raftCooldownUntil = 0;
let raftVel = { x: 0, y: 0 };
let prevRaftBase = null;
let islandVelX = 0;
let prevTravel = null;

const rng = p => rand(p[0], p[1]);
const playing = () => typeof mode === 'undefined' || mode === 'play';
const maxGulls = () => (typeof W === 'number' && isFinite(W) && W < 560) ? 1 : GULL.count;

function getMeSafe() {
  return typeof ME !== 'undefined' && ME ? ME : null;
}
function getRaftBase() {
  if (typeof raft !== 'undefined' && raft && Number.isFinite(raft.x) && Number.isFinite(raft.y)) {
    return { x: raft.x, y: raft.y };
  }
  return { x: 0, y: 0 };
}

/* точка гарантированно вне видимого прямоугольника */
function offscreenPoint(me) {
  const z = (typeof ZOOM === 'number' && isFinite(ZOOM) && ZOOM > 0) ? ZOOM : 1;
  const vw = (typeof W === 'number' && isFinite(W)) ? W : innerWidth;
  const vh = (typeof H === 'number' && isFinite(H)) ? H : innerHeight;
  const cx = (typeof cam !== 'undefined' && cam && isFinite(cam.x)) ? cam.x : me.x;
  const cy = (typeof cam !== 'undefined' && cam && isFinite(cam.y)) ? cam.y : me.y;
  const hw = vw / 2 / z, hh = vh / 2 / z;
  const a = rand(-Math.PI, Math.PI), ca = Math.cos(a), sa = Math.sin(a);
  const tx = Math.abs(ca) > 1e-4 ? hw / Math.abs(ca) : Infinity;
  const ty = Math.abs(sa) > 1e-4 ? hh / Math.abs(sa) : Infinity;
  const need = Math.min(tx, ty);
  const d = (isFinite(need) ? need : Math.max(hw, hh)) + rng(GULL.edgeMargin);
  return { x: cx + ca * d, y: cy + sa * d };
}

function pointOnLandSafe(isl, x, y) {
  const crabDef = ES.types && ES.types.crab;
  if (crabDef && typeof crabDef.crabOnLand === 'function') return crabDef.crabOnLand(isl, x, y);
  return ES.isPointOnLand(isl, x, y, 12);
}
function pickGullSpot(isl, a, frac) {
  const crabDef = ES.types && ES.types.crab;
  if (crabDef && typeof crabDef.crabSpot === 'function') return crabDef.crabSpot(isl, a, frac);
  const ip = ES.getIslandPos(isl);
  const r = (isl.r || 180) * frac;
  const lx = Math.cos(a) * r, ly = Math.sin(a) * r * 0.82;
  return ES.isPointOnLand(isl, ip.x + lx, ip.y + ly, 14) ? { lx, ly } : null;
}
function gullSurface(x, y) {
  if (typeof raftAt === 'function' && raftAt(x, y)) return { raft: true };
  if (typeof islands !== 'undefined' && Array.isArray(islands)) {
    for (const isl of islands) if (isl && pointOnLandSafe(isl, x, y)) return { isl };
  }
  return null;
}
function gullAnchor(mob, surf) {
  const base = surf.isl ? ES.getIslandPos(surf.isl) : (surf.raft ? getRaftBase() : null);
  if (!base) { mob.custom.on = null; return; }
  mob.custom.on = {
    islId: surf.isl ? String(ES.islandKey(surf.isl)) : null,
    raft: !!surf.raft,
    dx: mob.x - base.x,
    dy: mob.y - base.y
  };
}
function gullFollow(mob) {
  const on = mob.custom.on;
  if (!on || on.dx == null || on.dy == null) return false;
  const isl = on.islId != null ? ES.findIslandById(on.islId) : null;
  const base = isl ? ES.getIslandPos(isl) : (on.raft ? getRaftBase() : null);
  if (!base) return false;
  mob.x = base.x + on.dx;
  mob.y = base.y + on.dy;
  return true;
}
function gullGoalWorld(mob) {
  const c = mob.custom, me = getMeSafe();
  const fallback = me ? { x: me.x, y: me.y } : { x: mob.x, y: mob.y };
  if (!c || !c.goal) return fallback;
  if (c.goal.islId != null) {
    const isl = ES.findIslandById(c.goal.islId);
    if (isl) { const p = ES.getIslandPos(isl); return { x: p.x + c.goal.dx, y: p.y + c.goal.dy }; }
  }
  if (c.goal.raft) { const rb = getRaftBase(); return { x: rb.x + c.goal.dx, y: rb.y + c.goal.dy }; }
  return {
    x: typeof c.goal.x === 'number' ? c.goal.x : fallback.x,
    y: typeof c.goal.y === 'number' ? c.goal.y : fallback.y
  };
}

/* свободен ли плот для посадки */
function raftFree(mob) {
  if (clock < raftCooldownUntil) return false;
  return raftClaim == null || raftClaim === mob.id;
}
function releaseRaft(mob, cooled) {
  if (raftClaim === mob.id) raftClaim = null;
  if (cooled) raftCooldownUntil = clock + rng(GULL.raftCooldown);
}

/* кто пугает чайку рядом: игрок или хищник (радиусы умножаются на k) */
function gullThreat(mob, k = 1) {
  const near = (list, r) => list.find(o => o && !o.dead && !o.eaten && dist(mob.x, mob.y, o.x, o.y) < r * k);
  const players = typeof allP === 'function' ? allP() : [getMeSafe()];
  const man = near(players, GULL.fleeDist);
  if (man) return { x: man.x, y: man.y, beast: false };
  const beast = ES.isPredator ? near((ES.mobs || []).filter(ES.isPredator), GULL.beastDist) : null;
  return beast ? { x: beast.x, y: beast.y, beast: true } : null;
}

function gullPlan(mob) {
  const c = mob.custom, me = getMeSafe();
  const anchorX = me ? me.x : mob.x, anchorY = me ? me.y : mob.y;
  if (raftClaim === mob.id) raftClaim = null;

  let target = null;
  const calm = me && !me.dead && !me.eaten;

  if (calm && raftFree(mob) && Math.random() < GULL.raftChance && typeof raftAt === 'function') {
    for (let i = 0; i < 30 && !target; i++) {
      const x = anchorX + rand(-150, 150), y = anchorY + rand(-120, 120);
      const d = dist(x, y, anchorX, anchorY);
      if (d > GULL.keepAway && d < 230 && raftAt(x, y)) {
        const rb = getRaftBase();
        target = { raft: true, dx: x - rb.x, dy: y - rb.y };
        raftClaim = mob.id;
      }
    }
  }

  if (!target && Math.random() < 0.72 && typeof islands !== 'undefined' && Array.isArray(islands)) {
    const close = islands.filter(i => i && dist(ES.getIslandPos(i).x, ES.getIslandPos(i).y, anchorX, anchorY) < 800);
    const isl = close[Math.floor(Math.random() * close.length)];
    if (isl) {
      const spot = pickGullSpot(isl, rand(-Math.PI, Math.PI), rand(0.35, 0.8));
      if (spot) target = { islId: String(ES.islandKey(isl)), dx: spot.lx, dy: spot.ly };
    }
  }

  const land = !!target;
  if (!target) {
    const a = rand(-Math.PI, Math.PI), d = rand(200, 520);
    target = { x: mob.x + Math.cos(a) * d, y: mob.y + Math.sin(a) * d };
  }
  c.goal = target;
  c.landing = land;
  mob.state = 'fly';
  mob.stateTimer = rand(6, 12);
}

function drawGullShadow(ctx, mob, X, Y) {
  const c = mob.custom || {};
  const alt = typeof c.alt === 'number' ? c.alt : 0;
  const air = clamp(alt / 14, 0, 1);

  ctx.save();
  ctx.translate(X, Y);
  ctx.fillStyle = `rgba(0,0,0,${Math.max(0, 0.28 - alt / 500)})`;
  ctx.beginPath();
  ctx.ellipse(0, 2, 10 + air * 5, 5, mob.angle || 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGullBody(ctx, mob, X, Y) {
  const c = mob.custom || {};
  const alt = typeof c.alt === 'number' ? c.alt : 0;
  const air = clamp(alt / 14, 0, 1);
  const ca = Math.cos(mob.angle), sa = Math.sin(mob.angle);
  const t = c.t || 0, peck = c.peck || 0;

  ctx.save();
  ctx.translate(X, Y);
  const oval = (x, y, rx, ry, col, a = 0) => {
    ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, a, 0, Math.PI * 2); ctx.fill();
  };
  const shape = (pts, col) => {
    ctx.fillStyle = col; ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath(); ctx.fill();
  };

  const moving = !!c.moving && air === 0;
  const step = moving ? Math.sin(t * 14) : 0;
  ctx.translate(0, -alt - (1 - air) * 6 - Math.abs(step));
  if (air < 0.5) {
    ctx.strokeStyle = '#e8892b'; ctx.lineWidth = 1.6;
    for (const side of [-1, 1]) {
      const x = -sa * side * 2.6 + ca * step * side * 3;
      const y = ca * side * 2.6 + sa * step * side * 3;
      ctx.beginPath();
      ctx.moveTo(x * 0.5, y * 0.5);
      ctx.lineTo(x, y + 6 - Math.max(0, step * side) * 2);
      ctx.lineTo(x + ca * 3, y + 6 + sa * 3 - Math.max(0, step * side) * 2);
      ctx.stroke();
    }
  }
  ctx.rotate(mob.angle);
  if (air > 0.5) {
    const glide = Math.sin(t * 0.9) > 0.35;
    const flap = glide ? 0.15 : Math.sin(t * 11);
    const span = 25 - Math.abs(flap) * 8;
    for (const s2 of [-1, 1]) {
      shape([[5, s2 * 3], [3 - flap * 3, s2 * span * 0.55], [-3 - flap * 5, s2 * span], [-6, s2 * span * 0.5], [-5, s2 * 3]], '#aab4bd');
      shape([[0, s2 * span * 0.75], [-3 - flap * 5, s2 * span], [-5, s2 * span * 0.68]], '#22262b');
    }
  }
  shape([[-8, -2.5], [-15, -4], [-15, 4], [-8, 2.5]], '#f4f4f0');
  oval(-1, 0, 9.5, 5.2, '#fbfbf7');
  if (air <= 0.5) {
    for (const s2 of [-1, 1]) {
      oval(-3, s2 * 3.2, 7.5, 2.4, '#aab4bd', -s2 * 0.12);
      shape([[-8, s2 * 3.6], [-16, s2 * 0.8], [-8, s2 * 1.6]], '#22262b');
    }
  }
  const head = 8 + (peck > 0 ? Math.sin(peck / 0.5 * Math.PI) * 5 : step * 1.2);
  oval(head, 0, 4.3, 3.7, '#ffffff');
  shape([[head + 3, -1.5], [head + 9, 0], [head + 3, 1.5]], '#f2b01e');
  oval(head + 7, 0.3, 0.8, 0.7, '#d8431f');
  for (const s2 of [-1, 1]) oval(head + 1.4, s2 * 2, 0.8, 0.8, '#14100d');
  ctx.restore();
}

function drawGull(ctx, mob, X, Y) {
  const c = mob.custom || {};
  const alt = typeof c.alt === 'number' ? c.alt : 0;
  drawGullShadow(ctx, mob, X, Y);
  drawGullBody(ctx, mob, X, Y);
}

function drawAirGulls(ctx, sxFn, syFn) {
  // Тело чайки рисуется в drawGull вместе с тенью, в одном трансформе.
  // Отдельная отрисовка здесь расходилась с тенью при зуме.
}

window.RaftGull = Object.assign(window.RaftGull || {}, {
  drawAir: drawAirGulls
});

ES.registerType('gull', {
  hp: 1,
  radius: 10,
  rooted: true,
  draw: drawGull,

  create(opts) {
    return {
      t: rand(0, 9),
      alt: typeof opts.alt === 'number' ? opts.alt : GULL.height,
      peck: 0,
      life: rng(GULL.isleStay),
      on: null,
      goal: null,
      landing: false,
      moving: false
    };
  },
  serialize(mob) {
    const c = mob.custom;
    return {
      alt: Math.round(c.alt || 0),
      peck: +((c.peck || 0).toFixed(2)),
      moving: !!c.moving
    };
  },
  applySnap(mob, snap) {
    const c = mob.custom;
    if (typeof snap.alt === 'number') c.alt = snap.alt;
    if (typeof snap.peck === 'number') c.peck = snap.peck;
    if (typeof snap.moving === 'boolean') c.moving = snap.moving;
  },
  clientTick(mob, dt) {
    const c = mob.custom;
    c.t = (c.t || 0) + dt;
    c.peck = Math.max(0, (c.peck || 0) - dt);
  },

  globalUpdate(dt, ctx) {
    if (!ctx.isHost) return;
    clock += dt;
    const rb = getRaftBase();
    if (prevRaftBase && dt > 0) {
      const vx = (rb.x - prevRaftBase.x) / dt;
      const vy = (rb.y - prevRaftBase.y) / dt;
      // защита от телепортов/скачков travel
      raftVel = Math.hypot(vx, vy) > 400 ? { x: 0, y: 0 } : { x: vx, y: vy };
    }
    prevRaftBase = rb;
    const tr = (typeof travel === 'number' && isFinite(travel)) ? travel : null;
    if (tr !== null && prevTravel !== null && dt > 0) {
      const tvx = -(tr - prevTravel) / dt;
      islandVelX = Math.abs(tvx) > 400 ? 0 : tvx;
    }
    prevTravel = tr;
    if (raftClaim && !ctx.mobs.some(m => m && m.id === raftClaim && !m.dead)) raftClaim = null;

    gullTimer -= dt;
    if (gullTimer > 0) return;

    if (!playing()) { gullTimer = rng(GULL.idleGap); return; }
    const me = ctx.getMe();
    if (!me || me.dead || me.eaten) { gullTimer = rng(GULL.idleGap); return; }

    const live = ctx.mobs.filter(m => m && m.type === 'gull' && !m.dead).length;
    if (live >= maxGulls()) { gullTimer = rng(GULL.idleGap); return; }

    const p = offscreenPoint(me);
    const mob = ctx.spawnMob('gull', null, 0, 0, {
      id: 'gull_' + Math.random().toString(36).slice(2, 8),
      islandId: null,
      x: p.x, y: p.y,
      state: 'fly',
      stateTimer: 0,
      alt: GULL.height
    });
    if (mob) gullPlan(mob);
    gullTimer = rng(GULL.spawnGap);
  },

  update(mob, dt) {
    const c = mob.custom, me = getMeSafe();
    if (!me) return;
    c.t = (c.t || 0) + dt;
    c.peck = Math.max(0, (c.peck || 0) - dt);
    mob.stateTimer -= dt;
    c.moving = false;

    if (mob.state === 'fly') {
      const gPos = gullGoalWorld(mob);
      const gx = gPos.x, gy = gPos.y;
      const d = dist(mob.x, mob.y, gx, gy);
      mob.angle = stepAngle(mob.angle, Math.atan2(gy - mob.y, gx - mob.x), (c.landing && d < 120 ? 7 : 1.8) * dt);
      const speed = c.landing ? clamp(d * 1.2, 30, 120) : 120;
      let vx = Math.cos(mob.angle) * speed;
      let vy = Math.sin(mob.angle) * speed;
      if (c.goal && c.goal.raft) { vx += raftVel.x; vy += raftVel.y; }
      else if (c.goal && c.goal.islId != null) { vx += islandVelX; }
      mob.x += vx * dt;
      mob.y += vy * dt;
      const wantAlt = c.landing ? GULL.height * clamp((d - 10) / 150, 0, 1) : GULL.height;
      c.alt = (c.alt || 0) + clamp(wantAlt - (c.alt || 0), -60 * dt, 60 * dt);

      if (c.landing && d < 10 && c.alt < 4) {
        const surf = gullSurface(mob.x, mob.y);
        const tooClose = !!gullThreat(mob, 1.2);
        if (surf && !tooClose) {
          c.alt = 0;
          gullAnchor(mob, surf);
          c.life = surf.raft ? rng(GULL.raftStay) : rng(GULL.isleStay);
          if (surf.raft) raftClaim = mob.id;
          mob.state = 'stand';
          mob.stateTimer = rand(1, 2);
        } else {
          if (c.goal && c.goal.raft) releaseRaft(mob, false);
          gullPlan(mob);
        }
      } else if ((mob.stateTimer <= (c.landing ? -3 : 0) && !(c.landing && d < 60)) || (!c.landing && d < 30)) {
        if (c.goal && c.goal.raft) releaseRaft(mob, false);
        gullPlan(mob);
      }

      if (dist(mob.x, mob.y, me.x, me.y) > GULL.farLimit) {
        const p = offscreenPoint(me);
        mob.x = p.x; mob.y = p.y;
        if (c.goal && c.goal.raft) releaseRaft(mob, false);
        gullPlan(mob);
      }
      return;
    }

    gullFollow(mob);
    const surf = gullSurface(mob.x, mob.y);
    const wasRaft = !!(c.on && c.on.raft);
    c.life = (typeof c.life === 'number' ? c.life : rng(GULL.isleStay)) - dt;

    const threat = gullThreat(mob);
    c.fear = threat && threat.beast ? (c.fear || 0) + dt : 0;
    if (c.fear && !c.react) c.react = rng(GULL.react);
    const scared = threat && (!threat.beast || c.fear >= c.react);

    if (!surf || scared || c.life <= 0) {
      const src = threat || me;
      c.fear = 0; c.react = 0;
      releaseRaft(mob, wasRaft);
      c.on = null;
      c.life = rng(GULL.isleStay);
      gullPlan(mob);
      c.landing = false;
      c.goal = {
        x: mob.x + (mob.x - src.x) * 3.5 + rand(-120, 120),
        y: mob.y + (mob.y - src.y) * 3.5 + rand(-120, 120)
      };
      return;
    }

    if (mob.state === 'walk') {
      const nx = mob.x + Math.cos(mob.angle) * 24 * dt;
      const ny = mob.y + Math.sin(mob.angle) * 24 * dt;
      const next = gullSurface(nx, ny);
      if (next && dist(nx, ny, me.x, me.y) > GULL.keepAway * 0.6) {
        mob.x = nx; mob.y = ny;
        c.moving = true;
        gullAnchor(mob, next);
      } else {
        mob.angle += Math.PI * rand(0.6, 1.4);
      }
    }

    if (mob.stateTimer <= 0) {
      if (mob.state === 'walk') {
        mob.state = 'stand';
        mob.stateTimer = rand(1.1, 3);
        if (Math.random() < 0.4) c.peck = 0.5;
      } else {
        mob.state = 'walk';
        mob.angle += rand(-1.5, 1.5);
        mob.stateTimer = rand(0.8, 2.2);
      }
    }
  },

  onDeath(mob) {
    releaseRaft(mob, !!(mob.custom && mob.custom.on && mob.custom.on.raft));
    gullTimer = rng(GULL.respawn);
    this.onDeathVisual(mob);
  },
  onDeathVisual(mob) {
    if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#f4f4f0', 18, 100, 0.7);
  }
});
})();
