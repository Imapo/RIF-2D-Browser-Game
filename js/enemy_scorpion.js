/* ============================================================
   RIF · МОБ: СКОРПИОН (js/enemy_scorpion.js)
   Подключать после js/enemy_core.js (и желательно после js/enemy_crab.js)
   ============================================================ */
(function () {
  'use strict';

  const ES = window.EnemySystem;
  if (!ES || typeof ES.registerType !== 'function') return;

  const { rand, clamp, dist, normAngle, stepAngle } = ES.utils;

  const SC_LEGS = [];
  [
    [[5, 4], [11, 11], [15, 15]],
    [[2, 4.5], [4, 14], [6, 20]],
    [[-1, 4.5], [-6, 14], [-8, 21]],
    [[-4, 4], [-13, 12], [-19, 18]]
  ].forEach((p, i) => {
    for (const side of [-1, 1]) {
      SC_LEGS.push({
        i,
        side,
        group: (i + (side > 0 ? 1 : 0)) % 2,
        p: p.map(([x, y]) => ({ x, y: y * side }))
      });
    }
  });

  function scRest(mob, leg) {
    const ca = Math.cos(mob.angle);
    const sa = Math.sin(mob.angle);
    const t = leg.p[2];
    return {
      x: mob.lx + ca * t.x - sa * t.y,
      y: mob.ly + (sa * t.x + ca * t.y) * 0.9
    };
  }

  function animateScorpion(mob, dt) {
    const c = mob.custom;
    if (!c.legs) {
      c.legs = SC_LEGS.map((l) => {
        const p = scRest(mob, l);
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
    const goal = mob.state === 'idle' || mob.state === 'patrol' ? 0 : 1;
    c.raise = (c.raise || 0) + (goal - (c.raise || 0)) * Math.min(1, dt * 8);
    ES.stepFeet(mob, dt, SC_LEGS, scRest);
  }

  function drawScorpion(ctx, mob, X, Y) {
    const c = mob.custom;
    if (!c.legs) animateScorpion(mob, 0);
    const hurt = mob.hitFlash > 0;
    const ca = Math.cos(mob.angle);
    const sa = Math.sin(mob.angle);
    const w = (x, y, h = 0) => ({ x: ca * x - sa * y, y: sa * x + ca * y - h });
    const body = hurt ? '#ff8d7a' : '#b9842f';
    const dark = '#3b250d';
    const lite = hurt ? '#ffd2c8' : '#e3b65a';
    const t = c.t || 0;

    ctx.save();
    ctx.translate(X, Y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const line = (a, b, width, col) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    };
    const limb = (a, b, width) => {
      line(a, b, width + 1.4, dark);
      line(a, b, width, body);
    };
    const oval = (p, rx, ry, col, a = mob.angle) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx, ry, a, 0, Math.PI * 2);
      ctx.fill();
    };

    oval({ x: 0, y: 3 }, 17, 11, 'rgba(15, 12, 10, 0.28)');

    c.legs.forEach((f, n) => {
      const leg = SC_LEGS[n];
      const hip = w(leg.p[0].x, leg.p[0].y, 2);
      const foot = { x: f.x - mob.lx, y: f.y - mob.ly - f.h };
      const base = w(leg.p[1].x, leg.p[1].y);
      const rest = w(leg.p[2].x, leg.p[2].y);
      const knee = {
        x: base.x + (foot.x - rest.x) * 0.5,
        y: base.y + (foot.y - rest.y) * 0.5 - 6
      };
      limb(hip, knee, 2.4);
      limb(knee, foot, 1.5);
    });

    const r = c.raise || 0;
    const grab = mob.state === 'grab' ? Math.sin(clamp(1 - mob.stateTimer / 0.3, 0, 1) * Math.PI) : 0;
    for (const side of [-1, 1]) {
      const sh = w(7, 3 * side, 3);
      const el = w(11 + r * 1.5, (11 + r * 2) * side, 5 + r * 2);
      const hx = 18 + grab * 6;
      const hy = (9 + r * 2 - grab * 5) * side;
      const hand = w(hx, hy, 4 + r * 3);
      limb(sh, el, 3);
      limb(el, hand, 3.4);
      oval(hand, 5.4, 3.8, dark);
      oval(hand, 4.6, 3, body);
      const gap = 1 + r * 2.2 * (1 - grab);
      for (const o of [-1, 1]) {
        const mid = w(hx + 6, hy + o * (gap + 1), 4 + r * 3);
        const tip = w(hx + 10, hy + o * gap * 0.4, 4 + r * 3);
        line(hand, mid, 2.2, dark);
        line(mid, tip, 1.5, dark);
      }
    }

    for (let i = 4; i >= 0; i--) {
      const p = w(-9 + i * 3, 0, 3);
      oval(p, 3, 4.2 + Math.sin((i + 1) * 0.5) * 1.8, dark);
      oval(p, 2.2, 3.4 + Math.sin((i + 1) * 0.5) * 1.8, body);
    }
    oval(w(6.5, 0, 3.5), 5.4, 5, dark);
    oval(w(6.5, 0, 3.5), 4.6, 4.2, lite);
    for (const side of [-1, 1]) oval(w(8, side * 1.2, 4), 0.9, 0.9, '#14100d');

    const wind = mob.state === 'windup' ? clamp(1 - mob.stateTimer / 0.55, 0, 1) : 0;
    const sting = mob.state === 'sting' ? Math.sin(clamp(1 - mob.stateTimer / 0.22, 0, 1) * Math.PI) : 0;
    const sway = Math.sin(t * (r > 0.5 ? 7 : 2)) * (1 - sting);
    const calm = [[-14, 0, 4], [-19, 2, 5], [-23, 6, 6], [-24, 11, 7], [-21, 15, 7], [-17, 16, 6]];
    const high = [[-14, 0, 6], [-18, 0, 13], [-17, 0, 21], [-12, 0, 27], [-5, 0, 28], [0, 0, 23]];
    const hit = [[-13, 0, 7], [-12, 0, 16], [-5, 0, 24], [5, 0, 24], [15, 0, 18], [24, 0, 7]];
    const tail = calm.map((q, i) => {
      const u = q.map((v, k) => v + (high[i][k] - v) * r);
      if (wind) {
        u[0] -= wind * i * 1.1;
        u[2] += wind * i * 0.5;
      }
      const v = u.map((n, k) => n + (hit[i][k] - n) * sting);
      return w(v[0], v[1] + sway * i * 0.35, v[2]);
    });
    for (let i = 1; i < tail.length; i++) {
      limb(tail[i - 1], tail[i], 5.2 - i * 0.45);
      oval(tail[i], 1.4, 1.4, lite);
    }
    const end = tail[5];
    const prev = tail[4];
    const a = Math.atan2(end.y - prev.y, end.x - prev.x);
    const bulb = { x: end.x + Math.cos(a) * 3, y: end.y + Math.sin(a) * 3 };
    oval(bulb, 3.8, 2.8, dark, a);
    oval(bulb, 3, 2.1, wind ? '#e8552f' : body, a);
    line(
      { x: bulb.x + Math.cos(a) * 3, y: bulb.y + Math.sin(a) * 3 },
      { x: bulb.x + Math.cos(a + 0.8) * 7, y: bulb.y + Math.sin(a + 0.8) * 7 },
      1.5,
      '#1a0f06'
    );
    ctx.restore();

    if (mob.hp < mob.maxHp) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(X - 14, Y - 38, 28, 3.8);
      ctx.fillStyle = '#e03131';
      ctx.fillRect(X - 14, Y - 38, 28 * clamp(mob.hp / mob.maxHp, 0, 1), 3.8);
    }
  }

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
    for (const p of getAllPlayersSafe()) {
      if (!p || p.dead || p.eaten) continue;
      if (typeof p.x !== 'number' || typeof p.y !== 'number' || !isFinite(p.x) || !isFinite(p.y)) continue;
      const onIsl =
        dist(ip.x, ip.y, p.x, p.y) <= islRadius ||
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

  function stepScMovement(mob, isl, dx, dy, speed, dt, turnRate = 0) {
    const crabDef = ES.types && ES.types.crab;
    return ES.moveMob(mob, isl, dx, dy, speed, dt, {
      shoreMargin: crabDef ? 8 : 10,
      turnRate,
      customCheck: crabDef && typeof crabDef.crabOnLand === 'function'
        ? (wx, wy) => crabDef.crabOnLand(isl, wx, wy)
        : null
    });
  }

  function pickScSpot(isl, a, frac) {
    const crabDef = ES.types && ES.types.crab;
    if (crabDef && typeof crabDef.crabSpot === 'function') {
      return crabDef.crabSpot(isl, a, frac);
    }
    const ip = ES.getIslandPos(isl);
    const r = (isl.r || 180) * frac;
    const lx = Math.cos(a) * r;
    const ly = Math.sin(a) * r * 0.82;
    return ES.isPointOnLand(isl, ip.x + lx, ip.y + ly, 16) ? { lx, ly } : null;
  }

  const poisonByPlayer = new Map();

  ES.registerType('scorpion', {
    hp: 95,
    radius: 15,
    detectRange: 215,
    loseRange: 320,
    stingRange: 44,
    animate: animateScorpion,
    draw: drawScorpion,
    populate(isl, spawnMob, h) {
      if (isl.bio === 'spider' || (isl.r || 180) < 90) return;
      const ip = ES.getIslandPos(isl);
      const players = getAllPlayersSafe();
      const start = h.rand(0, Math.PI * 2);
      for (let i = 0; i < 2; i++) {
        const spot = pickScSpot(isl, start + i * Math.PI, 0.4);
        if (!spot) continue;
        const wx = ip.x + spot.lx;
        const wy = ip.y + spot.ly;
        if (players.some((p) => p && !p.dead && dist(wx, wy, p.x, p.y) < 190)) continue;
        spawnMob('scorpion', isl, spot.lx, spot.ly);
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
        aim: 0,
        hits: 0
      };
    },
    serialize(mob) {
      return {
        raise: +((mob.custom.raise || 0).toFixed(2)),
        aim: +((mob.custom.aim || 0).toFixed(2)),
        hits: mob.custom.hits || 0
      };
    },
    applySnap(mob, snap) {
      if (!mob.custom.legs && typeof snap.raise === 'number') mob.custom.raise = snap.raise;
      if (typeof snap.aim === 'number') mob.custom.aim = snap.aim;
      if (typeof snap.hits === 'number') mob.custom.hits = snap.hits;
    },
    globalUpdate(dt, ctx) {
      if (!ctx.isHost) return;
      for (const p of getAllPlayersSafe()) {
        const pid = p && p.id != null ? p.id : 'me';
        const st = poisonByPlayer.get(pid);
        if (!st) continue;
        if (!p || p.dead || p.eaten) {
          poisonByPlayer.delete(pid);
          continue;
        }
        st.next -= dt;
        if (st.next > 0) continue;
        st.next += 1;
        ES.hurtPlayer(3, undefined, undefined, '☠️ Яд скорпиона', p);
        st.left -= 1;
        if (st.left <= 0) poisonByPlayer.delete(pid);
      }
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

      const found = nearestPlayerOnIsland(mob, isl, def.loseRange);
      const target = found ? found.player : null;
      const d = found ? found.dist : Infinity;
      const near = !!target && ES.playerSurface(target) !== 'water';
      const toPlayer = target ? Math.atan2(target.y - mob.y, target.x - mob.x) : mob.angle;
      const hitReach = def.stingRange + mob.radius + 9;
      const set = (state, time) => { mob.state = state; mob.stateTimer = time; };
      const face = (a, rate) => { mob.angle = stepAngle(mob.angle, a, rate * dt); };
      const go = (speed, turnRate = 0) => stepScMovement(mob, isl, Math.cos(mob.angle), Math.sin(mob.angle), speed, dt, turnRate);

      if (mob.state === 'idle') {
        if (near && d <= def.detectRange) {
          c.hits = 0;
          return set('chase', 6);
        }
        if (mob.stateTimer <= 0) {
          const spot = pickScSpot(isl, rand(-Math.PI, Math.PI), rand(0.2, 0.7));
          if (spot) {
            mob.targetLx = spot.lx;
            mob.targetLy = spot.ly;
          }
          set('patrol', rand(1.6, 3.2));
        }
      } else if (mob.state === 'patrol') {
        if (near && d <= def.detectRange) {
          c.hits = 0;
          return set('chase', 6);
        }
        face(Math.atan2(ip.y + mob.targetLy - mob.y, ip.x + mob.targetLx - mob.x), 4.5);
        if (!go(38) || mob.stateTimer <= 0 || dist(mob.lx, mob.ly, mob.targetLx, mob.targetLy) < 8) {
          set('idle', rand(1.2, 2.6));
        }
      } else if (mob.state === 'chase') {
        if (!near) return set('idle', 0.8);
        if (d <= hitReach) {
          face(toPlayer, 7.5);
          if (mob.attackCd > 0) return;
          c.aim = toPlayer;
          if ((c.hits || 0) < 1) set('grab', 0.24);
          else set('windup', 0.36);
          return;
        }
        const desired = Math.atan2(target.y - mob.y, target.x - mob.x);
        const moved = stepScMovement(mob, isl, Math.cos(desired), Math.sin(desired), d < hitReach + 36 ? 96 : 84, dt, 7.5);
        if (!moved) {
          face(toPlayer, 7.5);
        }
      } else if (mob.state === 'grab') {
        face(toPlayer, 6);
        if (mob.stateTimer <= 0) {
          c.hits = (c.hits || 0) + 1;
          mob.attackCd = 0.45;
          if (target && ES.playerSurface(target) !== 'water' && dist(mob.x, mob.y, target.x, target.y) <= hitReach + 4) {
            ES.hurtPlayer(Math.round(rand(8, 12)), mob.x, mob.y, '🦂 Скорпион схватил клешнёй!', target);
          }
          set('chase', 6);
        }
      } else if (mob.state === 'windup') {
        face(c.aim || toPlayer, 10);
        if (mob.stateTimer <= 0) set('sting', 0.22);
      } else if (mob.state === 'sting') {
        if (mob.stateTimer > 0.08) go(105);
        if (mob.stateTimer <= 0.12 && mob.attackCd <= 0) {
          mob.attackCd = 0.8;
          c.hits = 0;
          if (target && ES.playerSurface(target) !== 'water') {
            const curD = dist(mob.x, mob.y, target.x, target.y);
            const curAng = Math.atan2(target.y - mob.y, target.x - mob.x);
            if (curD <= hitReach + 6 && Math.abs(normAngle(curAng - (c.aim || curAng))) < 0.95) {
              ES.hurtPlayer(16, mob.x, mob.y, '🦂 Укол жалом! Вы отравлены.', target);
              const pid = target.id != null ? target.id : 'me';
              poisonByPlayer.set(pid, { left: 5, next: 1 });
            }
          }
        }
        if (mob.stateTimer <= 0) set('chase', 6);
      }
    },
    onDeath(mob, attacker) {
      ES.giveLoot([{ k: 'rope', n: 1 }], attacker);
      this.onDeathVisual(mob);
    },
    onDeathVisual(mob) {
      if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#b9842f', 14, 90, 0.5);
      if (typeof toast === 'function') toast('🦂 Скорпион повержен! +1 Верёвка');
    }
  });
})();