/* ============================================================
   RIF · МОБ: БЕРЕГОВОЙ КРАБ (js/enemy_crab.js)
   Подключать после js/enemy_core.js
   ============================================================ */
(function () {
  'use strict';

  const ES = window.EnemySystem;
  if (!ES || typeof ES.registerType !== 'function') return;

  const { rand, clamp, dist, stepAngle } = ES.utils;

  function getAllPlayersSafe() {
    if (typeof allP === 'function') {
      const list = allP();
      if (Array.isArray(list) && list.length) return list.filter(Boolean);
    }
    if (typeof RaftNet !== 'undefined' && RaftNet && typeof RaftNet.allP === 'function') {
      const list = RaftNet.allP();
      if (Array.isArray(list) && list.length) return list.filter(Boolean);
    }
    if (typeof players !== 'undefined' && Array.isArray(players) && players.length) {
      return players.filter(Boolean);
    }
    return typeof ME !== 'undefined' && ME ? [ME] : [];
  }

  function nearestPlayerOnIsland(mob, isl, maxRange) {
    let best = null;
    let bestD = Infinity;
    const ip = ES.getIslandPos(isl);
    const islRadius = (isl.r || 180) + 95;
    const list = getAllPlayersSafe();

    for (const p of list) {
      if (!p || p.dead || p.eaten) continue;
      if (typeof p.x !== 'number' || typeof p.y !== 'number' || !isFinite(p.x) || !isFinite(p.y)) continue;

      const dFromIslCenter = dist(ip.x, ip.y, p.x, p.y);
      const onIsl =
        dFromIslCenter <= islRadius ||
        ES.isPointOnLand(isl, p.x, p.y, -48) ||
        (typeof islandAt === 'function' && islandAt(p.x, p.y) === isl);
      if (!onIsl) continue;

      const d = dist(mob.x, mob.y, p.x, p.y);
      if (d <= maxRange && d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best ? { player: best, dist: bestD } : null;
  }

  function edgeRadius(isl, ang) {
    const base = isl.r || 180;
    const v = typeof islR === 'function' ? islR(isl, ang) : base;
    return Number.isFinite(v) && v > base * 0.4 ? v : base;
  }

  function crabOnLand(isl, x, y) {
    const pos = ES.getIslandPos(isl);
    const dx = x - pos.x;
    const dy = (y - pos.y) / 0.82;
    let R = isl.r || 180;
    const v = typeof islR === 'function' ? islR(isl, Math.atan2(dy, dx)) : R;
    if (Number.isFinite(v) && v > 20) R = Math.min(v, R * 1.5);
    if (Math.hypot(dx, dy) > R - 20) return false;
    if (typeof islandAt !== 'function') return true;
    return [[0, 0], [18, 0], [-18, 0], [0, 14], [0, -14]].every(([ox, oy]) => {
      const hit = islandAt(x + ox, y + oy);
      return !!hit && !(hit !== isl && typeof islands !== 'undefined' && islands.includes(hit));
    });
  }

  function crabSpot(isl, a, frac) {
    const pos = ES.getIslandPos(isl);
    for (const k of [1, 0.75, 0.5, 0.25, 0]) {
      const d = edgeRadius(isl, a) * frac * k;
      const lx = Math.cos(a) * d;
      const ly = Math.sin(a) * d * 0.82;
      if (crabOnLand(isl, pos.x + lx, pos.y + ly)) return { lx, ly };
    }
    return null;
  }

  function stepMovement(mob, isl, dxWorld, dyWorld, speed, dt) {
    const nx = mob.x + dxWorld * speed * dt;
    const ny = mob.y + dyWorld * speed * dt;

    if (!crabOnLand(isl, nx, ny) || !ES.isPointOnLand(isl, nx, ny, 8)) {
      return false;
    }

    const old = { x: mob.x, y: mob.y, lx: mob.lx, ly: mob.ly };
    const resolved = ES.resolveMobCollisions(isl, nx, ny, mob.radius);
    if (!crabOnLand(isl, resolved.x, resolved.y)) {
      Object.assign(mob, old);
      return false;
    }

    const ip = ES.getIslandPos(isl);
    mob.x = resolved.x;
    mob.y = resolved.y;
    mob.lx = mob.x - ip.x;
    mob.ly = mob.y - ip.y;
    return true;
  }

  const K = 0.085;
  const P = (px, py, side = 1) => ({ x: (320 - py) * K, y: (px - 370) * K * side });

  const CRAB_LEGS = [];
  [
    [[525, 305], [600, 275], [640, 220], [650, 130]],
    [[540, 335], [615, 320], [662, 282], [694, 228]],
    [[500, 390], [595, 392], [655, 402], [698, 455]],
    [[465, 430], [550, 445], [595, 500], [598, 580]]
  ].forEach((pts, i) => {
    for (const side of [-1, 1]) {
      CRAB_LEGS.push({ i, side, group: (i + (side > 0 ? 1 : 0)) % 2, p: pts.map((q) => P(q[0], q[1], side)) });
    }
  });

  function crabRest(mob, leg) {
    const ca = Math.cos(mob.angle);
    const sa = Math.sin(mob.angle);
    const tip = leg.p[3];
    return { x: mob.lx + ca * tip.x - sa * tip.y, y: mob.ly + (sa * tip.x + ca * tip.y) * 0.9 };
  }

  function animateCrab(mob, dt) {
    const c = mob.custom;
    if (!c.legs) {
      c.legs = CRAB_LEGS.map((l) => {
        const p = crabRest(mob, l);
        return { x: p.x, y: p.y, fx: p.x, fy: p.y, t: 1, dur: 0.1, h: 0 };
      });
    }
    if (dt <= 0) return;
    c.t = (c.t || 0) + dt;
    const k = Math.min(1, dt * 18);
    c.vx = (c.vx || 0) + (((c.px === null || c.px === undefined ? 0 : mob.lx - c.px) / dt) - (c.vx || 0)) * k;
    c.vy = (c.vy || 0) + (((c.py === null || c.py === undefined ? 0 : mob.ly - c.py) / dt) - (c.vy || 0)) * k;
    c.px = mob.lx;
    c.py = mob.ly;
    const up = mob.state === 'threat' || mob.state === 'strike' || mob.state === 'flee' || mob.state === 'chase';
    const goal = !up ? 0 : mob.state === 'chase' ? 0.55 : 1;
    c.raise = (c.raise || 0) + (goal - (c.raise || 0)) * Math.min(1, dt * 9);
    ES.stepFeet(mob, dt, CRAB_LEGS, crabRest);
  }

  function drawCrab(ctx, mob, X, Y) {
    const c = mob.custom;
    if (!c.legs) animateCrab(mob, 0);
    const hurt = mob.hitFlash > 0;
    const ca = Math.cos(mob.angle);
    const sa = Math.sin(mob.angle);
    const rot = (p) => ({ x: ca * p.x - sa * p.y, y: sa * p.x + ca * p.y });

    ctx.save();
    ctx.translate(X, Y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const line = (a, b, w, col) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    };
    const poly = (pts, fill, stroke) => {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    };
    const oval = (p, rx, ry, col, a = 0) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx, ry, a, 0, Math.PI * 2);
      ctx.fill();
    };
    const limb = (a, b, w) => {
      line(a, b, w + 1.2, '#3a2a12');
      line(a, b, w, hurt ? '#ff8d7a' : '#737a48');
      line(a, b, w * 0.35, hurt ? '#ffd2c8' : '#9aa573');
      oval(b, w * 0.3, w * 0.3, '#d9642a');
    };

    oval({ x: 0, y: 4 }, 14, 25, 'rgba(15, 12, 10, 0.28)', mob.angle);

    c.legs.forEach((f, n) => {
      const leg = CRAB_LEGS[n];
      const base = leg.p.map(rot);
      const dx = f.x - mob.lx - base[3].x;
      const dy = f.y - mob.ly - base[3].y;
      const j = base.map((p, i) => {
        const w = [0, 0.25, 0.65, 1][i];
        return { x: p.x + dx * w, y: p.y + dy * w - f.h * w * 0.7 - (i === 1 || i === 2 ? 2 : 0) };
      });
      limb(j[0], j[1], 3.6);
      limb(j[1], j[2], 2.9);
      if (leg.i === 3) {
        const a = Math.atan2(j[3].y - j[2].y, j[3].x - j[2].x) + Math.sin((c.t || 0) * (f.t < 1 ? 28 : 2)) * 0.25 * leg.side;
        const mid = { x: j[2].x + Math.cos(a) * 3.8, y: j[2].y + Math.sin(a) * 3.8 };
        oval(mid, 5, 2.9, '#3a2a12', a);
        oval(mid, 4.4, 2.3, hurt ? '#ff8d7a' : '#d9761f', a);
      } else {
        limb(j[2], j[3], 2.1);
        line({ x: (j[2].x + j[3].x * 2) / 3, y: (j[2].y + j[3].y * 2) / 3 }, j[3], 1.4, '#c4451c');
      }
    });

    const r = c.raise || 0;
    const strike = mob.state === 'strike' ? clamp(1 - mob.stateTimer / 0.38, 0, 1) : 0;
    const jab = strike > 0.65 ? Math.sin((strike - 0.65) / 0.35 * Math.PI) : 0;
    for (const side of [-1, 1]) {
      const feed = mob.state === 'idle' ? Math.max(0, Math.sin((c.t || 0) * 4 + side * 1.57)) : 0;
      const move = (px, py, w) => P(
        px + r * 45 * w - jab * 55 * w - feed * 30 * w,
        py - r * 25 * w - jab * 75 * w + feed * 65 * w,
        side
      );
      const sh = move(495, 275, 0);
      const el = move(585, 185, 0.45);
      const wr = move(520, 108, 1);
      const [a, b, d] = [rot(sh), rot(el), rot(wr)];
      a.y -= 1; b.y -= 3 + r * 3; d.y -= 2 + r * 5;
      limb(a, b, 5);
      limb(b, d, 6);

      const gap = strike > 0.8 ? 0 : 0.12 + r * 0.38 + Math.sin((c.t || 0) * 3 + side) * 0.05;
      const dir = rot(P(370 - 145, 320 - 65, side));
      const ang = Math.atan2(dir.y, dir.x);
      for (const [open, len, col] of [[gap, 12.5, '#a8321c'], [-gap, 11, '#7c2414']]) {
        const t = ang + open * side;
        const nx = -Math.sin(t);
        const ny = Math.cos(t);
        const off = open >= 0 ? side : -side;
        const q = (l, w) => ({ x: d.x + Math.cos(t) * l + nx * w * off, y: d.y + Math.sin(t) * l + ny * w * off });
        poly([q(0, 3.2), q(len * 0.6, 2.4), q(len, -0.3), q(len * 0.55, 0), q(0, -0.4)], hurt ? '#ff8d7a' : col, '#3a160c');
        line(q(len * 0.25, 1.8), q(len * 0.7, 1.4), 0.9, '#f0b48a');
      }
    }

    const half = [
      [388, 210], [398, 192], [412, 214], [440, 205], [450, 226], [474, 220], [482, 244], [505, 244],
      [507, 268], [530, 272], [528, 294], [548, 304], [545, 322], [600, 345], [538, 368],
      [503, 412], [470, 444], [420, 454]
    ];
    const shell = half.map((q) => rot(P(q[0], q[1])))
      .concat(half.slice().reverse().map((q) => rot(P(740 - q[0], q[1]))))
      .map((p) => ({ x: p.x, y: p.y - 2.5 }));
    poly(shell, hurt ? '#ff6b5a' : '#4f5431', '#c98a35');

    const at = (px, py) => {
      const p = rot(P(px, py));
      return { x: p.x, y: p.y - 2.5 };
    };
    oval(at(370, 285), 7, 11, hurt ? '#ff8d7a' : '#5d643c', mob.angle);
    for (const side of [-1, 1]) {
      line(at(370 + side * 25, 310), at(370 + side * 55, 395), 1, '#33371f');
      line(at(370 + side * 40, 350), at(370 + side * 175, 345), 0.8, '#7d824f');
      for (const [px, py] of [[45, 260], [90, 305], [60, 375], [120, 350], [25, 410], [100, 395], [30, 335]]) {
        oval(at(370 + side * px, py), 0.65, 0.65, '#b9bb86');
      }
      const eye = at(370 + side * 62, 192);
      line(at(370 + side * 52, 218), eye, 2, '#6b5a2c');
      oval(eye, 1.7, 1.7, '#16100c');
      oval({ x: eye.x - 0.5, y: eye.y - 0.5 }, 0.5, 0.5, '#e8e0c8');
    }
    ctx.restore();

    if (mob.hp < mob.maxHp) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(X - 14, Y - 32, 28, 3.8);
      ctx.fillStyle = '#e03131';
      ctx.fillRect(X - 14, Y - 32, 28 * clamp(mob.hp / mob.maxHp, 0, 1), 3.8);
    }
  }

  function pickPatrolPoint(mob, isl) {
    if (Math.random() < 0.2) mob.custom.dir *= -1;
    const a = Math.atan2(mob.ly / 0.82, mob.lx) + mob.custom.dir * rand(0.35, 0.8);
    const spot = crabSpot(isl, a, rand(0.62, 0.8));
    mob.targetLx = spot ? spot.lx : mob.lx;
    mob.targetLy = spot ? spot.ly : mob.ly;
  }

  ES.registerType('crab', {
    hp: 120,
    armor: 0.25,
    radius: 19,
    threatRange: 165,
    attackRange: 85,
    strikeRange: 37,
    loseRange: 290,
    stepMovement,
    crabOnLand,
    crabSpot,
    animate: animateCrab,
    draw: drawCrab,
    populate(isl, spawnMob, h) {
      if ((isl.r || 180) < 70) return;
      const ip = ES.getIslandPos(isl);
      const players = getAllPlayersSafe();
      const total = (isl.r || 180) > 200 ? 3 : 2;
      const start = h.rand(0, Math.PI * 2);
      for (let i = 0; i < total; i++) {
        const a = start + (i / total) * Math.PI * 2;
        const spot = crabSpot(isl, a, 0.72);
        if (!spot) continue;
        const wx = ip.x + spot.lx;
        const wy = ip.y + spot.ly;
        if (players.some((p) => p && !p.dead && dist(wx, wy, p.x, p.y) < 170)) continue;
        spawnMob('crab', isl, spot.lx, spot.ly);
      }
    },
    create() {
      return {
        legs: null,
        vx: 0,
        vy: 0,
        px: null,
        py: null,
        t: rand(0, 9),
        raise: 0,
        dir: Math.random() < 0.5 ? -1 : 1,
        hit: false
      };
    },
    serialize(mob) {
      return { raise: +((mob.custom.raise || 0).toFixed(2)) };
    },
    applySnap(mob, snap) {
      // Только начальное значение: дальше клешни плавно анимирует animateCrab
      if (!mob.custom.legs && typeof snap.raise === 'number') mob.custom.raise = snap.raise;
    },
    update(mob, dt, def) {
      const isl = ES.findIslandById(mob.islandId);
      if (!isl) {
        mob.dead = true;
        return;
      }
      const c = mob.custom;
      const ip = ES.getIslandPos(isl);
      mob.x = ip.x + mob.lx;
      mob.y = ip.y + mob.ly;
      mob.attackCd = Math.max(0, mob.attackCd - dt);
      mob.stateTimer -= dt;

      if (!crabOnLand(isl, mob.x, mob.y)) {
        const spot = crabSpot(isl, Math.atan2(mob.ly / 0.82, mob.lx), 0.65);
        if (!spot) {
          mob.dead = true;
          return;
        }
        mob.lx = mob.targetLx = spot.lx;
        mob.ly = mob.targetLy = spot.ly;
        mob.x = ip.x + spot.lx;
        mob.y = ip.y + spot.ly;
      }

      const found = nearestPlayerOnIsland(mob, isl, def.loseRange);
      const target = found ? found.player : null;
      const d = found ? found.dist : Infinity;
      const near = !!target;
      const toPlayer = target ? Math.atan2(target.y - mob.y, target.x - mob.x) : mob.angle;
      const go = (a, speed) => stepMovement(mob, isl, Math.cos(a), Math.sin(a), speed, dt);
      const face = (a, rate = 6) => { mob.angle = stepAngle(mob.angle, a, rate * dt); };
      const set = (state, time) => { mob.state = state; mob.stateTimer = time; };

      if (!near && mob.state !== 'idle' && mob.state !== 'patrol') set('idle', 0.8);

      if (mob.state === 'idle' || mob.state === 'patrol') {
        if (near && d <= def.threatRange) return set('threat', 1.6);
        if (mob.state === 'idle') {
          if (mob.stateTimer <= 0) {
            pickPatrolPoint(mob, isl);
            set('patrol', rand(2, 4));
          }
          return;
        }
        const a = Math.atan2(ip.y + mob.targetLy - mob.y, ip.x + mob.targetLx - mob.x);
        face(a - c.dir * Math.PI / 2, 4);
        if (!go(a, 38) || mob.stateTimer <= 0 || dist(mob.lx, mob.ly, mob.targetLx, mob.targetLy) < 8) {
          set('idle', rand(0.8, 2.5));
        }
      } else if (mob.state === 'threat') {
        face(toPlayer);
        if (d <= def.attackRange || mob.stateTimer <= 0) set('chase', 4);
        else if (d > def.threatRange + 30) set('idle', 0.6);
      } else if (mob.state === 'chase') {
        if (mob.hp < mob.maxHp * 0.3 && !c.hit) {
          c.hit = true;
          return set('flee', 1.8);
        }
        face(toPlayer, 7);
        if (d <= def.strikeRange) {
          if (mob.attackCd <= 0) set('strike', 0.38);
          return;
        }
        const a = toPlayer + Math.sin((c.t || 0) * 2.5) * 0.9;
        if (!go(a, 92)) go(a + c.dir * 1.3, 70);
      } else if (mob.state === 'strike') {
        face(toPlayer, 4);
        if (mob.stateTimer <= 0) {
          mob.attackCd = 1.2;
          if (target && d <= def.strikeRange) {
            ES.hurtPlayer(Math.round(rand(12, 20)), mob.x, mob.y, '🦀 Краб цапнул клешнёй!', target);
          }
          set('recover', 0.45);
        }
      } else if (mob.state === 'recover') {
        face(toPlayer);
        go(toPlayer + Math.PI + c.dir * 0.7, 48);
        if (mob.stateTimer <= 0) set('chase', 4);
      } else if (mob.state === 'flee') {
        face(toPlayer);
        if (!go(toPlayer + Math.PI, 105)) go(toPlayer + c.dir * Math.PI / 2, 105);
        if (mob.stateTimer <= 0) set('chase', 4);
      }
    },
    onDeath(mob, attacker) {
      ES.giveLoot([{ k: 'rope', n: 1 }], attacker);
      this.onDeathVisual(mob);
    },
    onDeathVisual(mob) {
      if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#6d7040', 16, 95, 0.55);
      if (typeof toast === 'function') toast('🦀 Краб повержен! +1 Верёвка');
    }
  });
})();