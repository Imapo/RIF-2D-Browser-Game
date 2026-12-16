/* ============================================================
   RIF · МОБ: ПОКИЛ-ТАРАНТУЛ / ПАУК (js/enemy_spider.js)
   Подключать после js/enemy_core.js
   ============================================================ */
(function () {
  'use strict';

  const ES = window.EnemySystem;
  if (!ES || typeof ES.registerType !== 'function') return;

  const { rand, clamp, dist, normAngle, stepAngle } = ES.utils;

  const LEGS = [];
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      LEGS.push({
        i,
        side,
        hipX: [6.5, 4, 1.5, -1][i],
        hipY: side * 3.6,
        restA: side * [0.52, 1.13, 1.88, 2.52][i],
        restD: [26, 22, 21, 26][i],
        group: (i + (side > 0 ? 1 : 0)) % 2
      });
    }
  }

  function restPoint(mob, leg) {
    const a = mob.angle + leg.restA;
    return {
      x: mob.lx + Math.cos(a) * leg.restD,
      y: mob.ly + Math.sin(a) * leg.restD * 0.86
    };
  }

  function initLegs(mob) {
    mob.custom.legs = LEGS.map((l) => {
      const p = restPoint(mob, l);
      return { x: p.x, y: p.y, fx: p.x, fy: p.y, t: 1, dur: 0.1, h: 0 };
    });
  }

  function animateSpider(mob, dt) {
    const c = mob.custom;
    if (!c.legs) initLegs(mob);
    if (dt <= 0) return;
    c.t = (c.t || 0) + dt;
    c.bite = Math.max(0, (c.bite || 0) - dt);

    const k = Math.min(1, dt * 18);
    c.vx = (c.vx || 0) + (((c.px === null || c.px === undefined ? 0 : mob.lx - c.px) / dt) - (c.vx || 0)) * k;
    c.vy = (c.vy || 0) + (((c.py === null || c.py === undefined ? 0 : mob.ly - c.py) / dt) - (c.vy || 0)) * k;
    c.px = mob.lx;
    c.py = mob.ly;

    ES.stepFeet(mob, dt, LEGS, restPoint);
  }

  function drawSpider(ctx, mob, X, Y) {
    const c = mob.custom;
    if (!c.legs) initLegs(mob);
    const hurt = mob.hitFlash > 0;
    const aggro = mob.state === 'chase' || mob.state === 'lunge' || mob.state === 'windup';
    const rear = mob.state === 'windup' ? 1 : mob.state === 'lunge' ? 0.7 : 0;
    const ca = Math.cos(mob.angle);
    const sa = Math.sin(mob.angle);
    const speed = Math.hypot(c.vx || 0, c.vy || 0);
    const t = c.t || 0;
    const bob = speed > 8 ? Math.sin(t * 34) * 0.6 : Math.sin(t * 2.2) * 0.35;
    const bodyY = -3 - rear * 3 + bob;

    ctx.save();
    ctx.translate(X, Y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.fillStyle = 'rgba(15, 12, 10, 0.3)';
    ctx.beginPath();
    ctx.ellipse(-ca * 3, -sa * 3 + 3, 15, 10, mob.angle, 0, Math.PI * 2);
    ctx.fill();

    const line = (p, q, w, col) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    };
    const mix = (p, q, f) => ({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f });

    c.legs.forEach((f, n) => {
      const leg = LEGS[n];
      const hip = {
        x: ca * leg.hipX - sa * leg.hipY,
        y: sa * leg.hipX + ca * leg.hipY + bodyY
      };
      let fx = f.x - mob.lx;
      let fy = f.y - mob.ly;
      let h = f.h;
      if (leg.i === 0 && rear) {
        const a = mob.angle + leg.side * 0.38;
        fx += (Math.cos(a) * 27 - fx) * rear;
        fy += (Math.sin(a) * 23 - fy) * rear;
        h = 15 * rear + Math.sin(t * 22 + leg.side) * 2;
      }
      const foot = { x: fx, y: fy - h };
      const knee = mix(hip, foot, 0.44);
      knee.x += -sa * leg.side * 1.5;
      knee.y += ca * leg.side * 1.5 - 8 - h * 0.35;
      const ankle = mix(knee, foot, 0.68);
      ankle.y -= 2.5;

      const dark = hurt ? '#ff9e9e' : '#231f1c';
      line(hip, knee, 3.8, dark);
      line(knee, ankle, 3, dark);
      line(ankle, foot, 1.9, dark);
      const band = hurt ? '#ffffff' : '#dfd4c0';
      line(mix(hip, knee, 0.68), mix(hip, knee, 0.88), 2.4, band);
      line(mix(knee, ankle, 0.55), mix(knee, ankle, 0.82), 2, band);
    });

    ctx.translate(0, bodyY);
    ctx.rotate(mob.angle);
    const oval = (x, y, rx, ry, col, rot = 0) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    };

    const lunge = (c.bite || 0) > 0 ? 2.5 : 0;
    for (const s of [-1, 1]) {
      const tap = Math.sin(t * (aggro ? 16 : 3) + s * 1.6) * (aggro ? 1.6 : 0.8);
      const base = { x: 6, y: s * 2.8 };
      const mid = { x: 11 + tap * 0.5, y: s * 5.5 };
      line(base, mid, 2.8, '#2b241f');
      line(mid, { x: 14 + tap, y: s * (4.2 - rear) }, 2.2, hurt ? '#ffffff' : '#b7aa94');
      oval(8.6 + lunge, s * 1.7, 2.8, 1.7, '#171310');
      line({ x: 10.5 + lunge, y: s * (1.7 + rear) }, { x: 11.8 + lunge, y: s * 0.5 }, 1, '#7a2a1c');
    }

    const wag = speed > 8 ? Math.sin(t * 17) * 0.07 : 0;
    const breath = 1 + Math.sin(t * 2.6) * 0.035;
    ctx.save();
    ctx.rotate(wag);
    oval(-3.5, 0, 2.5, 1.8, '#1a1512');
    oval(-11, 0, 8.6 * breath, 6.4 * breath, hurt ? '#ff6b6b' : '#2c2520');
    oval(-11, 0, 6, 2.2, hurt ? '#ffe5e5' : '#cfc2aa');
    oval(-13, 0, 1.2, 3.6, '#2c2520');
    oval(-9, 0, 1.1, 3, '#2c2520');
    oval(-19.6, -1.3, 1.5, 0.9, '#241e1a');
    oval(-19.6, 1.3, 1.5, 0.9, '#241e1a');
    ctx.restore();

    oval(2, 0, 6.8, 5.6, hurt ? '#ff9e9e' : '#b7aa94');
    oval(1.6, 0, 4.8, 1.4, hurt ? '#b82525' : '#2b241f');
    for (const s of [-1, 1]) {
      oval(7, s * 1.3, 1, 1, aggro ? '#ff4a36' : '#14100d');
      oval(6, s * 2.5, 0.7, 0.7, '#14100d');
    }
    ctx.restore();

    if (mob.hp < mob.maxHp) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(X - 14, Y - 28, 28, 3.8);
      ctx.fillStyle = '#e03131';
      ctx.fillRect(X - 14, Y - 28, 28 * clamp(mob.hp / mob.maxHp, 0, 1), 3.8);
    }
  }

  function pickPatrolPoint(mob, isl) {
    const maxR = Math.max(24, mob.custom.homeR || 110);
    const ip = ES.getIslandPos(isl);
    for (let tries = 0; tries < 8; tries++) {
      const a = rand(-Math.PI, Math.PI);
      const d = rand(14, maxR);
      const lx = Math.cos(a) * d;
      const ly = Math.sin(a) * d * 0.82;
      if (ES.isPointOnLand(isl, ip.x + lx, ip.y + ly, 16)) {
        mob.targetLx = lx;
        mob.targetLy = ly;
        return;
      }
    }
    mob.targetLx = mob.homeLx;
    mob.targetLy = mob.homeLy;
  }

  function stepMovement(mob, isl, dxWorld, dyWorld, speed, dt) {
    const nx = mob.x + dxWorld * speed * dt;
    const ny = mob.y + dyWorld * speed * dt;

    if (!ES.isPointOnLand(isl, nx, ny, 8)) {
      return false;
    }

    const resolved = ES.resolveMobCollisions(isl, nx, ny, mob.radius);
    const ip = ES.getIslandPos(isl);
    mob.x = resolved.x;
    mob.y = resolved.y;
    mob.lx = mob.x - ip.x;
    mob.ly = mob.y - ip.y;
    return true;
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

  ES.registerType('spider', {
    hp: 100,
    radius: 15,
    detectRange: 270,
    loseRange: 380,
    lungeRange: 48,
    biteRange: 24,
    biteMin: 16,
    biteMax: 26,
    stepMovement,
    populate(isl, spawnMob, h) {
      if (isl.bio !== 'spider') return;
      const r = Math.max(70, (isl.r || 180) * 0.65);
      const count = Math.max(4, Math.min(7, Math.round((isl.r || 180) / 42)));
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + h.rand(-0.22, 0.22);
        const d = h.rand(r * 0.2, r * 0.78);
        const lx = Math.cos(a) * d;
        const ly = Math.sin(a) * d * 0.82;
        spawnMob('spider', isl, lx, ly, {
          angle: normAngle(a + Math.PI),
          homeR: r
        });
      }
    },
    create(opts) {
      return {
        legs: null,
        vx: 0,
        vy: 0,
        px: null,
        py: null,
        t: rand(0, 9),
        bite: 0,
        lungeDirX: 0,
        lungeDirY: 0,
        homeR: opts.homeR || 110
      };
    },
    serialize(mob) {
      return { bite: +((mob.custom.bite || 0).toFixed(2)) };
    },
    applySnap(mob, snap) {
      if (typeof snap.bite === 'number') mob.custom.bite = snap.bite;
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

      if (mob.attackCd > 0) mob.attackCd = Math.max(0, mob.attackCd - dt);

      const found = nearestPlayerOnIsland(mob, isl, def.loseRange);
      const target = found ? found.player : null;
      const dPlayer = found ? found.dist : Infinity;
      const canReachTarget = !!target && ES.playerSurface(target) !== 'water';
      const inDetect = canReachTarget && dPlayer <= def.detectRange;
      const biteReach = def.biteRange + mob.radius + 9;

      if (canReachTarget && dPlayer <= biteReach && mob.attackCd <= 0 && mob.state !== 'recover') {
        mob.attackCd = 0.9;
        mob.angle = Math.atan2(target.y - mob.y, target.x - mob.x);
        c.bite = 0.22;
        ES.hurtPlayer(Math.round(rand(def.biteMin, def.biteMax)), mob.x, mob.y, '🕷️ Покил-тарантул укусил!', target);
        mob.state = 'recover';
        mob.stateTimer = 0.22;
        return;
      }

      if (mob.state === 'idle') {
        mob.stateTimer -= dt;
        if (inDetect) {
          mob.state = 'windup';
          mob.stateTimer = 0.16;
        } else if (mob.stateTimer <= 0) {
          pickPatrolPoint(mob, isl);
          mob.state = 'patrol';
          mob.stateTimer = rand(1.2, 2.4);
        }
      } else if (mob.state === 'patrol') {
        mob.stateTimer -= dt;
        const tx = ip.x + mob.targetLx;
        const ty = ip.y + mob.targetLy;
        const dTarget = dist(mob.x, mob.y, tx, ty);

        if (dTarget < 10 || mob.stateTimer <= 0) {
          mob.state = 'idle';
          mob.stateTimer = rand(0.5, 1.1);
        } else {
          const desired = Math.atan2(ty - mob.y, tx - mob.x);
          mob.angle = stepAngle(mob.angle, desired, 5.5 * dt);
          const moved = stepMovement(mob, isl, Math.cos(mob.angle), Math.sin(mob.angle), 58, dt);
          if (!moved) {
            mob.state = 'idle';
            mob.stateTimer = 0.5;
          }
        }

        if (inDetect) {
          mob.state = 'windup';
          mob.stateTimer = 0.16;
        }
      } else if (mob.state === 'windup') {
        mob.stateTimer -= dt;
        if (canReachTarget) {
          const desired = Math.atan2(target.y - mob.y, target.x - mob.x);
          mob.angle = stepAngle(mob.angle, desired, 12.0 * dt);
        }
        if (mob.stateTimer <= 0) {
          mob.state = canReachTarget ? 'chase' : 'idle';
          mob.stateTimer = 0.8;
        }
      } else if (mob.state === 'chase') {
        if (!canReachTarget) {
          mob.state = 'idle';
          mob.stateTimer = 0.7;
          return;
        }

        const desired = Math.atan2(target.y - mob.y, target.x - mob.x);
        mob.angle = stepAngle(mob.angle, desired, 10.5 * dt);
        const dirX = Math.cos(mob.angle);
        const dirY = Math.sin(mob.angle);

        const moved = stepMovement(mob, isl, dirX, dirY, 168, dt);

        if (!moved) {
          const slideA = mob.angle + (Math.sin(performance.now() * 0.008) >= 0 ? 0.85 : -0.85);
          const slid = stepMovement(mob, isl, Math.cos(slideA), Math.sin(slideA), 130, dt);
          if (!slid) {
            mob.state = 'idle';
            mob.stateTimer = 0.35;
          }
          return;
        }

        if (dPlayer <= def.lungeRange && mob.attackCd <= 0) {
          const len = Math.max(0.001, dPlayer);
          c.lungeDirX = (target.x - mob.x) / len;
          c.lungeDirY = (target.y - mob.y) / len;
          mob.angle = Math.atan2(c.lungeDirY, c.lungeDirX);
          mob.state = 'lunge';
          mob.stateTimer = 0.16;
        }
      } else if (mob.state === 'lunge') {
        mob.stateTimer -= dt;
        const moved = stepMovement(mob, isl, c.lungeDirX, c.lungeDirY, 240, dt);
        if (canReachTarget && dist(mob.x, mob.y, target.x, target.y) <= biteReach && mob.attackCd <= 0) {
          mob.attackCd = 0.9;
          c.bite = 0.22;
          ES.hurtPlayer(Math.round(rand(def.biteMin, def.biteMax)), mob.x, mob.y, '🕷️ Покил-тарантул укусил!', target);
          mob.state = 'recover';
          mob.stateTimer = 0.22;
          return;
        }

        if (!moved || mob.stateTimer <= 0) {
          mob.state = 'chase';
          mob.stateTimer = 0.5;
        }
      } else if (mob.state === 'recover') {
        mob.stateTimer -= dt;
        if (canReachTarget) {
          const desired = Math.atan2(target.y - mob.y, target.x - mob.x);
          mob.angle = stepAngle(mob.angle, desired, 10.0 * dt);
        }
        if (mob.stateTimer <= 0) {
          mob.state = canReachTarget ? 'chase' : 'idle';
          mob.stateTimer = 0.35;
        }
      }
    },
    animate: animateSpider,
    draw: drawSpider,
    onDeath(mob, attacker) {
      ES.giveLoot([{ k: 'rope', n: 2 }], attacker);
      this.onDeathVisual(mob);
    },
    onDeathVisual(mob) {
      if (typeof burstAt === 'function') {
        burstAt(mob.x, mob.y, '#382d24', 16, 95, 0.55);
      }
      if (typeof toast === 'function') {
        toast('🕷️ Тарантул повержен! +2 Верёвка');
      }
    }
  });
})();