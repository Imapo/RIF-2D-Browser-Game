/* ============================================================
   RIF · МОБ: ЧАЙКА (js/enemy_gull.js)
   Подключать после js/enemy_core.js
   ============================================================ */
(function () {
  'use strict';

  const ES = window.EnemySystem;
  if (!ES || typeof ES.registerType !== 'function') return;

  const { rand, clamp, dist, stepAngle } = ES.utils;

  const GULL = { count: 3, respawn: 20, height: 70 };
  let gullTimer = 0;

  function getMeSafe() {
    return typeof ME !== 'undefined' && ME ? ME : null;
  }

  function getRaftBase() {
    if (typeof raft !== 'undefined' && raft && Number.isFinite(raft.x) && Number.isFinite(raft.y)) {
      return { x: raft.x, y: raft.y };
    }
    return { x: 0, y: 0 };
  }

  function pointOnLandSafe(isl, x, y) {
    const crabDef = ES.types && ES.types.crab;
    if (crabDef && typeof crabDef.crabOnLand === 'function') {
      return crabDef.crabOnLand(isl, x, y);
    }
    return ES.isPointOnLand(isl, x, y, 12);
  }

  function pickGullSpot(isl, a, frac) {
    const crabDef = ES.types && ES.types.crab;
    if (crabDef && typeof crabDef.crabSpot === 'function') {
      return crabDef.crabSpot(isl, a, frac);
    }
    const ip = ES.getIslandPos(isl);
    const r = (isl.r || 180) * frac;
    const lx = Math.cos(a) * r;
    const ly = Math.sin(a) * r * 0.82;
    return ES.isPointOnLand(isl, ip.x + lx, ip.y + ly, 14) ? { lx, ly } : null;
  }

  function gullSurface(x, y) {
    if (typeof raftAt === 'function' && raftAt(x, y)) return { raft: true };
    if (typeof islands !== 'undefined' && Array.isArray(islands)) {
      for (const isl of islands) {
        if (isl && pointOnLandSafe(isl, x, y)) return { isl };
      }
    }
    return null;
  }

  function gullAnchor(mob, surf) {
    const base = surf.isl
      ? ES.getIslandPos(surf.isl)
      : (surf.raft ? getRaftBase() : null);
    if (!base) {
      mob.custom.on = null;
      return;
    }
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
    const c = mob.custom;
    const me = getMeSafe();
    const fallback = me ? { x: me.x, y: me.y } : { x: mob.x, y: mob.y };
    if (!c || !c.goal) return fallback;
    if (c.goal.islId != null) {
      const isl = ES.findIslandById(c.goal.islId);
      if (isl) {
        const p = ES.getIslandPos(isl);
        return { x: p.x + c.goal.dx, y: p.y + c.goal.dy };
      }
    }
    if (c.goal.raft) {
      const rb = getRaftBase();
      return { x: rb.x + c.goal.dx, y: rb.y + c.goal.dy };
    }
    return {
      x: typeof c.goal.x === 'number' ? c.goal.x : fallback.x,
      y: typeof c.goal.y === 'number' ? c.goal.y : fallback.y
    };
  }

  function gullPlan(mob) {
    const c = mob.custom;
    const me = getMeSafe();
    const anchorX = me ? me.x : mob.x;
    const anchorY = me ? me.y : mob.y;
    const roll = Math.random();
    let target = null;

    if (roll < 0.35 && me) {
      for (let i = 0; i < 25 && !target; i++) {
        const x = anchorX + rand(-110, 110);
        const y = anchorY + rand(-90, 90);
        if (typeof raftAt === 'function' && raftAt(x, y) && dist(x, y, anchorX, anchorY) > 35) {
          const rb = getRaftBase();
          target = { raft: true, dx: x - rb.x, dy: y - rb.y };
        }
      }
    }

    if (!target && roll < 0.75 && typeof islands !== 'undefined' && Array.isArray(islands)) {
      const close = islands.filter((i) => i && dist(ES.getIslandPos(i).x, ES.getIslandPos(i).y, anchorX, anchorY) < 800);
      const isl = close[Math.floor(Math.random() * close.length)];
      if (isl) {
        const spot = pickGullSpot(isl, rand(-Math.PI, Math.PI), rand(0.35, 0.8));
        if (spot) {
          target = { islId: String(ES.islandKey(isl)), dx: spot.lx, dy: spot.ly };
        }
      }
    }

    const land = !!target;
    if (!target) {
      const a = rand(-Math.PI, Math.PI);
      const d = rand(180, 460);
      target = { x: mob.x + Math.cos(a) * d, y: mob.y + Math.sin(a) * d };
    }
    c.goal = target;
    c.landing = land;
    mob.state = 'fly';
    mob.stateTimer = rand(5, 10);
  }

  function drawGull(ctx, mob, X, Y) {
    const c = mob.custom;
    const alt = typeof c.alt === 'number' ? c.alt : 0;
    const air = clamp(alt / 14, 0, 1);
    const ca = Math.cos(mob.angle);
    const sa = Math.sin(mob.angle);
    const t = c.t || 0;
    const peck = c.peck || 0;

    ctx.save();
    ctx.translate(X, Y);

    const oval = (x, y, rx, ry, col, a = 0) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
      ctx.fill();
    };
    const shape = (pts, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fill();
    };

    oval(0, 2, 10 + air * 5, 5, `rgba(0, 0, 0, ${0.28 - alt / 500})`, mob.angle);

    const moving = !!c.moving && air === 0;
    const step = moving ? Math.sin(t * 14) : 0;
    ctx.translate(0, -alt - (1 - air) * 6 - Math.abs(step));

    if (air < 0.5) {
      ctx.strokeStyle = '#e8892b';
      ctx.lineWidth = 1.6;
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
        life: rand(10, 25),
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
      gullTimer -= dt;
      if (gullTimer > 0) return;
      const me = ctx.getMe();
      if (!me) return;
      const curCount = ctx.mobs.filter((m) => m && m.type === 'gull' && !m.dead).length;
      if (curCount >= GULL.count) return;
      const mob = ctx.spawnMob('gull', null, 0, 0, {
        id: 'gull_' + Math.random().toString(36).slice(2, 8),
        islandId: null,
        x: me.x + (Math.random() < 0.5 ? -550 : 550),
        y: me.y + rand(-300, 300),
        state: 'fly',
        stateTimer: 0,
        alt: GULL.height
      });
      if (mob) gullPlan(mob);
    },
    update(mob, dt) {
      const c = mob.custom;
      const me = getMeSafe();
      if (!me) return;
      c.t = (c.t || 0) + dt;
      c.peck = Math.max(0, (c.peck || 0) - dt);
      mob.stateTimer -= dt;
      c.moving = false;

      if (mob.state === 'fly') {
        const gPos = gullGoalWorld(mob);
        const gx = gPos.x;
        const gy = gPos.y;
        const d = dist(mob.x, mob.y, gx, gy);
        mob.angle = stepAngle(mob.angle, Math.atan2(gy - mob.y, gx - mob.x), (c.landing && d < 120 ? 7 : 1.8) * dt);
        const speed = c.landing ? clamp(d * 1.2, 30, 120) : 120;
        mob.x += Math.cos(mob.angle) * speed * dt;
        mob.y += Math.sin(mob.angle) * speed * dt;
        const wantAlt = c.landing ? GULL.height * clamp((d - 10) / 150, 0, 1) : GULL.height;
        c.alt = (c.alt || 0) + clamp(wantAlt - (c.alt || 0), -60 * dt, 60 * dt);

        if (c.landing && d < 10 && c.alt < 4) {
          const surf = gullSurface(mob.x, mob.y);
          if (surf) {
            c.alt = 0;
            gullAnchor(mob, surf);
            mob.state = 'stand';
            mob.stateTimer = rand(1, 2);
          } else {
            gullPlan(mob);
          }
        } else if (mob.stateTimer <= (c.landing ? -8 : 0) || (!c.landing && d < 30)) {
          gullPlan(mob);
        }
        if (dist(mob.x, mob.y, me.x, me.y) > 1100) {
          mob.x = me.x + (Math.random() < 0.5 ? -650 : 650);
          mob.y = me.y + rand(-300, 300);
          gullPlan(mob);
        }
        return;
      }

      gullFollow(mob);
      const surf = gullSurface(mob.x, mob.y);
      c.life = (typeof c.life === 'number' ? c.life : rand(10, 25)) - dt;
      if (!surf || dist(mob.x, mob.y, me.x, me.y) < 28 || c.life <= 0) {
        c.on = null;
        c.life = rand(10, 25);
        gullPlan(mob);
        c.landing = false;
        c.goal = {
          x: mob.x + (mob.x - me.x) * 3.5 + rand(-120, 120),
          y: mob.y + (mob.y - me.y) * 3.5 + rand(-120, 120)
        };
        return;
      }

      if (mob.state === 'walk') {
        const nx = mob.x + Math.cos(mob.angle) * 24 * dt;
        const ny = mob.y + Math.sin(mob.angle) * 24 * dt;
        const next = gullSurface(nx, ny);
        if (next) {
          mob.x = nx;
          mob.y = ny;
          c.moving = true;
          gullAnchor(mob, next);
        } else {
          mob.angle += Math.PI * rand(0.6, 1.4);
        }
      }
      if (mob.stateTimer <= 0) {
        if (mob.state === 'walk') {
          mob.state = 'stand';
          mob.stateTimer = rand(0.8, 2.5);
          if (Math.random() < 0.7) c.peck = 0.5;
        } else {
          mob.state = 'walk';
          mob.angle += rand(-1.5, 1.5);
          mob.stateTimer = rand(0.8, 2.2);
        }
      }
    },
    onDeath(mob) {
      gullTimer = GULL.respawn;
      this.onDeathVisual(mob);
    },
    onDeathVisual(mob) {
      if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#f4f4f0', 18, 100, 0.7);
    }
  });
})();