/* ============================================================
   RIF · СИСТЕМА ВРАГОВ И МОБОВ (js/enemy.js)
   Подключать после core.js, world.js, gameplay.js, input.js, render.js
   ============================================================ */
(function () {
  'use strict';

  const TYPES = Object.create(null);
  const mobs = [];
  const populatedIslandIds = new Set();

  let spearCd = 0;

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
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

  function getTravel() {
    return typeof travel === 'number' && isFinite(travel) ? travel : 0;
  }

  function getIslandPos(isl) {
    const x = typeof isl.x === 'number' && isFinite(isl.x)
      ? isl.x
      : (typeof isl.wx === 'number' ? isl.wx - getTravel() : 0);
    const y = typeof isl.y === 'number' && isFinite(isl.y) ? isl.y : 0;
    return { x, y };
  }

  function islandKey(isl) {
    if (isl.id != null) return isl.id;
    if (!isl._mobKey) isl._mobKey = `isl_${isl.seed ?? ''}_${isl.wx ?? Math.random()}`;
    return isl._mobKey;
  }

  function edgeRadius(isl, ang) {
    const base = isl.r || 180;
    const v = typeof islR === 'function' ? islR(isl, ang) : base;
    return Number.isFinite(v) && v > base * 0.4 ? v : base;
  }

  function findIslandById(id) {
    if (typeof islands === 'undefined' || !Array.isArray(islands)) return null;
    return islands.find(i => i && islandKey(i) === id) || null;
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

  function registerType(typeName, def) {
    TYPES[typeName] = def;
  }

  function spawnMob(typeName, isl, localX, localY, opts = {}) {
    const def = TYPES[typeName];
    if (!def || !isl) return null;
    const pos = getIslandPos(isl);
    const islandId = islandKey(isl);
    const mob = {
      id: typeName + '_' + Math.random().toString(36).slice(2, 8),
      type: typeName,
      islandId,
      lx: localX,
      ly: localY,
      homeLx: localX,
      homeLy: localY,
      targetLx: localX,
      targetLy: localY,
      x: pos.x + localX,
      y: pos.y + localY,
      angle: typeof opts.angle === 'number' ? opts.angle : rand(-Math.PI, Math.PI),
      hp: def.hp,
      maxHp: def.hp,
      radius: def.radius || 15,
      state: 'idle',
      stateTimer: rand(0.5, 1.2),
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
    if (!isl) return;
    const id = islandKey(isl);
    if (populatedIslandIds.has(id)) return;
    populatedIslandIds.add(id);

    const r = Math.max(70, (isl.r || 180) * 0.65);

    if (isl.bio === 'spider') {
      const count = Math.max(4, Math.min(7, Math.round((isl.r || 180) / 42)));
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + rand(-0.22, 0.22);
        const d = rand(r * 0.2, r * 0.78);
        const lx = Math.cos(a) * d;
        const ly = Math.sin(a) * d * 0.82;
        spawnMob('spider', isl, lx, ly, {
          angle: a + Math.PI,
          homeR: r
        });
      }
    }

    if (isl.bio !== 'spider' && (isl.r || 180) >= 90) {
      const ip = getIslandPos(isl);
      const start = rand(0, Math.PI * 2);
      for (let i = 0; i < 2; i++) {
        const spot = crabSpot(isl, start + i * Math.PI, 0.4);
        if (!spot) continue;
        if (typeof ME !== 'undefined' && ME && dist(ip.x + spot.lx, ip.y + spot.ly, ME.x, ME.y) < 190) continue;
        spawnMob('scorpion', isl, spot.lx, spot.ly);
      }
    }

    if ((isl.r || 180) >= 90) {
      const ip = getIslandPos(isl);
      const total = (isl.r || 180) > 200 ? 3 : 2;
      const start = rand(0, Math.PI * 2);
      for (let i = 0; i < total; i++) {
        const spot = crabSpot(isl, start + (i / total) * Math.PI * 2, 0.68);
        if (!spot) continue;
        if (typeof ME !== 'undefined' && ME && dist(ip.x + spot.lx, ip.y + spot.ly, ME.x, ME.y) < 130) continue;
        spawnMob('tentacle', isl, spot.lx, spot.ly);
      }
    }

    if ((isl.r || 180) >= 70) {
      const ip = getIslandPos(isl);
      const total = (isl.r || 180) > 200 ? 3 : 2;
      const start = rand(0, Math.PI * 2);
      for (let i = 0; i < total; i++) {
        const a = start + (i / total) * Math.PI * 2;
        const spot = crabSpot(isl, a, 0.72);
        if (!spot) continue;
        const { lx, ly } = spot;
        if (typeof ME !== 'undefined' && ME && dist(ip.x + lx, ip.y + ly, ME.x, ME.y) < 170) continue;
        spawnMob('crab', isl, lx, ly);
      }
    }
  }

  function syncIslands() {
    if (typeof islands === 'undefined' || !Array.isArray(islands)) return;

    if (islands.length === 0 && populatedIslandIds.size > 0) {
      populatedIslandIds.clear();
      mobs.length = 0;
    }

    for (const isl of islands) {
      if (isl) populateIsland(isl);
    }
  }

  function hurtPlayer(dmg, fromX, fromY, msg = '🕷️ Покил-тарантул укусил!') {
    if (typeof ME === 'undefined' || !ME || ME.dead || ME.eaten || (ME.immune || 0) > 0) return;

    const hpKey = typeof ME.hp === 'number' ? 'hp' : typeof ME.health === 'number' ? 'health' : null;
    if (hpKey) {
      ME[hpKey] = Math.max(0, ME[hpKey] - dmg);
      if (ME[hpKey] <= 0) {
        if (typeof RaftPlayer !== 'undefined' && RaftPlayer && typeof RaftPlayer.beginDeath === 'function') {
          const onRaft = typeof raftAt === 'function' ? !!raftAt(ME.x, ME.y) : false;
          const isl = typeof islandAt === 'function' ? islandAt(ME.x, ME.y) : null;
          RaftPlayer.beginDeath(ME, {
            water: !onRaft && !isl,
            onRaft,
            sfx: typeof sfxMe === 'function' ? sfxMe : null
          });
        } else if (typeof playerDied === 'function') {
          playerDied(ME.id);
        }
      }
    }

    if (typeof fromX === 'number' && typeof fromY === 'number') {
      const ang = Math.atan2(ME.y - fromY, ME.x - fromX);
      ME.x += Math.cos(ang) * 10;
      ME.y += Math.sin(ang) * 10;
    }

    if (typeof shake === 'number') shake = Math.max(shake, 6);
    if (typeof burstAt === 'function') {
      burstAt(ME.x, ME.y, '#c93b2b', 8, 85, 0.45);
    }
    if (typeof sfx === 'function') {
      try { sfx('nibble'); } catch (_) {}
    }
    if (typeof fx !== 'undefined' && Array.isArray(fx)) {
      fx.push({ x: ME.x, y: ME.y - 16, t: 0, txt: `-${dmg} HP` });
    }
    if (typeof toast === 'function') {
      toast(`${msg} -${dmg} HP`);
    }
  }

  function giveLoot(items) {
    if (typeof ME === 'undefined' || !ME) return;
    if (typeof placePlayer === 'function') {
      const left = placePlayer(ME.id, items);
      if (Array.isArray(left) && left.length && typeof lReady === 'function' && lReady() && LOOT && LOOT.dropNearPlayer) {
        for (const rem of left) LOOT.dropNearPlayer(rem, ME);
      }
      if (typeof INV !== 'undefined' && INV && typeof INV.refresh === 'function') {
        INV.refresh();
      }
    }
  }

  function damageMob(mob, dmg, hitAngle) {
    if (!mob || mob.dead) return;
    dmg = Math.max(1, Math.round(dmg * (1 - (TYPES[mob.type]?.armor || 0))));
    mob.hp -= dmg;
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
    }

    if (mob.state === 'idle' || mob.state === 'patrol') {
      mob.state = 'chase';
      mob.stateTimer = 3.2;
    }

    if (typeof burstAt === 'function') {
      burstAt(mob.x, mob.y, '#8c1628', 11, 95, 0.42);
    }
    if (typeof fx !== 'undefined' && Array.isArray(fx)) {
      fx.push({ x: mob.x, y: mob.y - 14, t: 0, txt: `-${dmg}` });
    }

    if (mob.hp <= 0) {
      mob.dead = true;
      const def = TYPES[mob.type];
      if (def && def.onDeath) def.onDeath(mob);
    }
  }

  function hitEnemiesAt(wx, wy, reach = 58, dmg = 34) {
    if (spearCd > 0 || typeof ME === 'undefined' || !ME) return false;

    const tx = typeof wx === 'number' && isFinite(wx) ? wx : ME.x;
    const ty = typeof wy === 'number' && isFinite(wy) ? wy : ME.y;

    let hitAny = false;
    for (const mob of mobs) {
      if (mob.dead || mob.custom.hidden || mob.custom.alt > 20) continue;
      const dTip = dist(tx, ty, mob.x, mob.y);
      const dPlr = dist(ME.x, ME.y, mob.x, mob.y);
      if (mob.custom.holding || dTip <= mob.radius + 22 || dPlr <= reach + mob.radius) {
        const ang = Math.atan2(mob.y - ME.y, mob.x - ME.x);
        damageMob(mob, dmg, ang);
        hitAny = true;
      }
    }

    if (hitAny) {
      spearCd = 0.28;
      if (typeof shake === 'number') shake = Math.max(shake, 4);
    }
    return hitAny;
  }

  const LEGS = [];
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      LEGS.push({
        i, side,
        hipX: [6.5, 4, 1.5, -1][i], hipY: side * 3.6,
        restA: side * [0.52, 1.13, 1.88, 2.52][i],
        restD: [26, 22, 21, 26][i],
        group: (i + (side > 0 ? 1 : 0)) % 2
      });
    }
  }

  function restPoint(mob, leg) {
    const a = mob.angle + leg.restA;
    return { x: mob.lx + Math.cos(a) * leg.restD, y: mob.ly + Math.sin(a) * leg.restD * 0.86 };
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
    c.t += dt;
    c.bite = Math.max(0, c.bite - dt);

    const k = Math.min(1, dt * 18);
    c.vx += (((c.px === null ? 0 : mob.lx - c.px) / dt) - c.vx) * k;
    c.vy += (((c.py === null ? 0 : mob.ly - c.py) / dt) - c.vy) * k;
    c.px = mob.lx;
    c.py = mob.ly;

    stepFeet(mob, dt, LEGS, restPoint);
  }

  function stepFeet(mob, dt, defs, rest) {
    const c = mob.custom;
    const speed = Math.hypot(c.vx, c.vy);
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
        const tx = r.x + c.vx * f.dur * 1.2;
        const ty = r.y + c.vy * f.dur * 1.2;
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

  function drawSpider(ctx, mob, X, Y) {
    const c = mob.custom;
    if (!c.legs) initLegs(mob);
    const hurt = mob.hitFlash > 0;
    const aggro = mob.state === 'chase' || mob.state === 'lunge' || mob.state === 'windup';
    const rear = mob.state === 'windup' ? 1 : mob.state === 'lunge' ? 0.7 : 0;
    const ca = Math.cos(mob.angle);
    const sa = Math.sin(mob.angle);
    const speed = Math.hypot(c.vx, c.vy);
    const bob = speed > 8 ? Math.sin(c.t * 34) * 0.6 : Math.sin(c.t * 2.2) * 0.35;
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
    const mix = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });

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
        h = 15 * rear + Math.sin(c.t * 22 + leg.side) * 2;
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

    const lunge = c.bite > 0 ? 2.5 : 0;
    for (const s of [-1, 1]) {
      const tap = Math.sin(c.t * (aggro ? 16 : 3) + s * 1.6) * (aggro ? 1.6 : 0.8);
      const base = { x: 6, y: s * 2.8 };
      const mid = { x: 11 + tap * 0.5, y: s * 5.5 };
      line(base, mid, 2.8, '#2b241f');
      line(mid, { x: 14 + tap, y: s * (4.2 - rear) }, 2.2, hurt ? '#ffffff' : '#b7aa94');
      oval(8.6 + lunge, s * 1.7, 2.8, 1.7, '#171310');
      line({ x: 10.5 + lunge, y: s * (1.7 + rear) }, { x: 11.8 + lunge, y: s * 0.5 }, 1, '#7a2a1c');
    }

    const wag = speed > 8 ? Math.sin(c.t * 17) * 0.07 : 0;
    const breath = 1 + Math.sin(c.t * 2.6) * 0.035;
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

  registerType('spider', {
    hp: 100,
    radius: 15,
    detectRange: 255,
    loseRange: 360,
    lungeRange: 58,
    biteRange: 30,
    biteMin: 16,
    biteMax: 26,
    create(opts) {
      return {
        legs: null, vx: 0, vy: 0, px: null, py: null, t: rand(0, 9), bite: 0,
        lungeDirX: 0,
        lungeDirY: 0,
        homeR: opts.homeR || 110
      };
    },
    pickPatrolPoint(mob, isl) {
      const maxR = Math.max(24, mob.custom.homeR);
      const ip = getIslandPos(isl);
      for (let tries = 0; tries < 8; tries++) {
        const a = rand(-Math.PI, Math.PI);
        const d = rand(14, maxR);
        const lx = Math.cos(a) * d;
        const ly = Math.sin(a) * d * 0.82;
        if (isPointOnLand(isl, ip.x + lx, ip.y + ly, 16)) {
          mob.targetLx = lx;
          mob.targetLy = ly;
          return;
        }
      }
      mob.targetLx = mob.homeLx;
      mob.targetLy = mob.homeLy;
    },
    stepMovement(mob, isl, dxWorld, dyWorld, speed, dt) {
      const nx = mob.x + dxWorld * speed * dt;
      const ny = mob.y + dyWorld * speed * dt;

      if (!isPointOnLand(isl, nx, ny, 8)) {
        return false;
      }

      const resolved = resolveMobCollisions(isl, nx, ny, mob.radius);
      const ip = getIslandPos(isl);
      mob.x = resolved.x;
      mob.y = resolved.y;
      mob.lx = mob.x - ip.x;
      mob.ly = mob.y - ip.y;
      return true;
    },
    update(mob, dt, def) {
      const isl = findIslandById(mob.islandId);
      if (!isl) {
        mob.dead = true;
        return;
      }

      const c = mob.custom;
      const ip = getIslandPos(isl);
      mob.x = ip.x + mob.lx;
      mob.y = ip.y + mob.ly;

      if (mob.attackCd > 0) mob.attackCd = Math.max(0, mob.attackCd - dt);

      const hasPlayer = typeof ME !== 'undefined' && ME && !ME.dead && !ME.eaten;
      const playerNearIsland = hasPlayer && (isPointOnLand(isl, ME.x, ME.y, -28) ||
        (typeof islandAt === 'function' && islandAt(ME.x, ME.y) === isl));
      const dPlayer = hasPlayer ? dist(mob.x, mob.y, ME.x, ME.y) : Infinity;
      const canPursue = hasPlayer && playerNearIsland && dPlayer <= def.loseRange;

      if (playerNearIsland && dPlayer <= def.biteRange && mob.attackCd <= 0 && mob.state !== 'recover') {
        const len = Math.max(0.001, dPlayer);
        mob.attackCd = 0.85;
        mob.angle = Math.atan2(ME.y - mob.y, ME.x - mob.x);
        c.lungeDirX = -(ME.x - mob.x) / len;
        c.lungeDirY = -(ME.y - mob.y) / len;
        c.bite = 0.22;
        hurtPlayer(Math.round(rand(def.biteMin, def.biteMax)), mob.x, mob.y);
        mob.state = 'recover';
        mob.stateTimer = 0.32;
        return;
      }

      if (mob.state === 'idle') {
        mob.stateTimer -= dt;
        if (hasPlayer && playerNearIsland && dPlayer <= def.detectRange) {
          mob.state = 'windup';
          mob.stateTimer = 0.16;
        } else if (mob.stateTimer <= 0) {
          def.pickPatrolPoint(mob, isl);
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
          const moved = def.stepMovement(mob, isl, Math.cos(mob.angle), Math.sin(mob.angle), 58, dt);
          if (!moved) {
            mob.state = 'idle';
            mob.stateTimer = 0.5;
          }
        }

        if (hasPlayer && playerNearIsland && dPlayer <= def.detectRange) {
          mob.state = 'windup';
          mob.stateTimer = 0.16;
        }
      } else if (mob.state === 'windup') {
        mob.stateTimer -= dt;
        if (hasPlayer) {
          const desired = Math.atan2(ME.y - mob.y, ME.x - mob.x);
          mob.angle = stepAngle(mob.angle, desired, 12.0 * dt);
        }
        if (mob.stateTimer <= 0) {
          mob.state = canPursue ? 'chase' : 'idle';
          mob.stateTimer = 0.8;
        }
      } else if (mob.state === 'chase') {
        if (!canPursue) {
          mob.state = 'idle';
          mob.stateTimer = 0.7;
          return;
        }

        const desired = Math.atan2(ME.y - mob.y, ME.x - mob.x);
        mob.angle = stepAngle(mob.angle, desired, 10.5 * dt);
        const dirX = Math.cos(mob.angle);
        const dirY = Math.sin(mob.angle);

        const moved = def.stepMovement(mob, isl, dirX, dirY, 168, dt);

        if (!moved) {
          const slideA = mob.angle + (Math.sin(performance.now() * 0.008) >= 0 ? 0.85 : -0.85);
          const slid = def.stepMovement(mob, isl, Math.cos(slideA), Math.sin(slideA), 130, dt);
          if (!slid) {
            mob.state = 'idle';
            mob.stateTimer = 0.35;
          }
          return;
        }

        if (dPlayer <= def.lungeRange && mob.attackCd <= 0) {
          const len = Math.max(0.001, dPlayer);
          c.lungeDirX = (ME.x - mob.x) / len;
          c.lungeDirY = (ME.y - mob.y) / len;
          mob.angle = Math.atan2(c.lungeDirY, c.lungeDirX);
          mob.state = 'lunge';
          mob.stateTimer = 0.2;
        }
      } else if (mob.state === 'lunge') {
        mob.stateTimer -= dt;
        const moved = def.stepMovement(mob, isl, c.lungeDirX, c.lungeDirY, 275, dt);

        if (!moved || mob.stateTimer <= 0) {
          mob.state = 'recover';
          mob.stateTimer = 0.25;
        }
      } else if (mob.state === 'recover') {
        mob.stateTimer -= dt;
        def.stepMovement(mob, isl, c.lungeDirX, c.lungeDirY, 48, dt);
        if (mob.stateTimer <= 0) {
          mob.state = canPursue ? 'chase' : 'idle';
          mob.stateTimer = 0.35;
        }
      }
    },
    animate: animateSpider,
    draw: drawSpider,
    onDeath(mob) {
      giveLoot([{ k: 'rope', n: 2 }]);
      if (typeof burstAt === 'function') {
        burstAt(mob.x, mob.y, '#382d24', 16, 95, 0.55);
      }
      if (typeof toast === 'function') {
        toast('🕷️ Тарантул повержен! +2 Верёвка');
      }
    }
  });

  function crabOnLand(isl, x, y) {
    const pos = getIslandPos(isl);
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
    const pos = getIslandPos(isl);
    for (const k of [1, 0.75, 0.5, 0.25, 0]) {
      const d = edgeRadius(isl, a) * frac * k;
      const lx = Math.cos(a) * d;
      const ly = Math.sin(a) * d * 0.82;
      if (crabOnLand(isl, pos.x + lx, pos.y + ly)) return { lx, ly };
    }
    return null;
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
    c.t += dt;
    const k = Math.min(1, dt * 18);
    c.vx += (((c.px === null ? 0 : mob.lx - c.px) / dt) - c.vx) * k;
    c.vy += (((c.py === null ? 0 : mob.ly - c.py) / dt) - c.vy) * k;
    c.px = mob.lx;
    c.py = mob.ly;
    const up = mob.state === 'threat' || mob.state === 'strike' || mob.state === 'flee' || mob.state === 'chase';
    const goal = !up ? 0 : mob.state === 'chase' ? 0.55 : 1;
    c.raise += (goal - c.raise) * Math.min(1, dt * 9);
    stepFeet(mob, dt, CRAB_LEGS, crabRest);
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
        const a = Math.atan2(j[3].y - j[2].y, j[3].x - j[2].x) + Math.sin(c.t * (f.t < 1 ? 28 : 2)) * 0.25 * leg.side;
        const mid = { x: j[2].x + Math.cos(a) * 3.8, y: j[2].y + Math.sin(a) * 3.8 };
        oval(mid, 5, 2.9, '#3a2a12', a);
        oval(mid, 4.4, 2.3, hurt ? '#ff8d7a' : '#d9761f', a);
      } else {
        limb(j[2], j[3], 2.1);
        line({ x: (j[2].x + j[3].x * 2) / 3, y: (j[2].y + j[3].y * 2) / 3 }, j[3], 1.4, '#c4451c');
      }
    });

    const r = c.raise;
    const strike = mob.state === 'strike' ? clamp(1 - mob.stateTimer / 0.38, 0, 1) : 0;
    const jab = strike > 0.65 ? Math.sin((strike - 0.65) / 0.35 * Math.PI) : 0;
    for (const side of [-1, 1]) {
      const feed = mob.state === 'idle' ? Math.max(0, Math.sin(c.t * 4 + side * 1.57)) : 0;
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

      const gap = strike > 0.8 ? 0 : 0.12 + r * 0.38 + Math.sin(c.t * 3 + side) * 0.05;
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

  registerType('crab', {
    hp: 120,
    armor: 0.25,
    radius: 19,
    threatRange: 150,
    attackRange: 80,
    strikeRange: 42,
    loseRange: 270,
    stepMovement(mob, isl, dx, dy, speed, dt) {
      if (!crabOnLand(isl, mob.x + dx * speed * dt, mob.y + dy * speed * dt)) return false;
      const old = { x: mob.x, y: mob.y, lx: mob.lx, ly: mob.ly };
      const moved = TYPES.spider.stepMovement(mob, isl, dx, dy, speed, dt);
      if (moved && !crabOnLand(isl, mob.x, mob.y)) {
        Object.assign(mob, old);
        return false;
      }
      return moved;
    },
    animate: animateCrab,
    draw: drawCrab,
    create() {
      return { legs: null, vx: 0, vy: 0, px: null, py: null, t: rand(0, 9), raise: 0, dir: Math.random() < 0.5 ? -1 : 1, hit: false };
    },
    pickPatrolPoint(mob, isl) {
      const ip = getIslandPos(isl);
      if (Math.random() < 0.2) mob.custom.dir *= -1;
      const a = Math.atan2(mob.ly / 0.82, mob.lx) + mob.custom.dir * rand(0.35, 0.8);
      const spot = crabSpot(isl, a, rand(0.62, 0.8));
      mob.targetLx = spot ? spot.lx : mob.lx;
      mob.targetLy = spot ? spot.ly : mob.ly;
    },
    update(mob, dt, def) {
      const isl = findIslandById(mob.islandId);
      if (!isl) {
        mob.dead = true;
        return;
      }
      const c = mob.custom;
      const ip = getIslandPos(isl);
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

      const alive = typeof ME !== 'undefined' && ME && !ME.dead && !ME.eaten;
      const d = alive ? dist(mob.x, mob.y, ME.x, ME.y) : Infinity;
      const near = alive && d <= def.loseRange && (isPointOnLand(isl, ME.x, ME.y, -28) ||
        (typeof islandAt === 'function' && islandAt(ME.x, ME.y) === isl));
      const toPlayer = alive ? Math.atan2(ME.y - mob.y, ME.x - mob.x) : mob.angle;
      const go = (a, speed) => def.stepMovement(mob, isl, Math.cos(a), Math.sin(a), speed, dt);
      const face = (a, rate = 6) => { mob.angle = stepAngle(mob.angle, a, rate * dt); };
      const set = (state, time) => { mob.state = state; mob.stateTimer = time; };

      if (!near && mob.state !== 'idle' && mob.state !== 'patrol') set('idle', 0.8);

      if (mob.state === 'idle' || mob.state === 'patrol') {
        if (near && d <= def.threatRange) return set('threat', 1.6);
        if (mob.state === 'idle') {
          if (mob.stateTimer <= 0) {
            def.pickPatrolPoint(mob, isl);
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
        const a = toPlayer + Math.sin(c.t * 2.5) * 0.9;
        if (!go(a, 92)) go(a + c.dir * 1.3, 70);
      } else if (mob.state === 'strike') {
        face(toPlayer, 4);
        if (mob.stateTimer <= 0) {
          mob.attackCd = 1.2;
          if (d <= def.strikeRange + 6) hurtPlayer(Math.round(rand(12, 20)), mob.x, mob.y, '🦀 Краб цапнул клешнёй!');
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
    onDeath(mob) {
      giveLoot([{ k: 'rope', n: 1 }]);
      if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#6d7040', 16, 95, 0.55);
      if (typeof toast === 'function') toast('🦀 Краб повержен! +1 Верёвка');
    }
  });

  const SC_LEGS = [];
  [
    [[5, 4], [11, 11], [15, 15]],
    [[2, 4.5], [4, 14], [6, 20]],
    [[-1, 4.5], [-6, 14], [-8, 21]],
    [[-4, 4], [-13, 12], [-19, 18]]
  ].forEach((p, i) => {
    for (const side of [-1, 1]) {
      SC_LEGS.push({ i, side, group: (i + (side > 0 ? 1 : 0)) % 2, p: p.map(([x, y]) => ({ x, y: y * side })) });
    }
  });

  function scRest(mob, leg) {
    const ca = Math.cos(mob.angle);
    const sa = Math.sin(mob.angle);
    const t = leg.p[2];
    return { x: mob.lx + ca * t.x - sa * t.y, y: mob.ly + (sa * t.x + ca * t.y) * 0.9 };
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
    c.t += dt;
    const k = Math.min(1, dt * 18);
    c.vx += (((c.px === null ? 0 : mob.lx - c.px) / dt) - c.vx) * k;
    c.vy += (((c.py === null ? 0 : mob.ly - c.py) / dt) - c.vy) * k;
    c.px = mob.lx;
    c.py = mob.ly;
    const goal = mob.state === 'idle' || mob.state === 'patrol' ? 0 : 1;
    c.raise += (goal - c.raise) * Math.min(1, dt * 8);
    stepFeet(mob, dt, SC_LEGS, scRest);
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
      const knee = { x: base.x + (foot.x - rest.x) * 0.5, y: base.y + (foot.y - rest.y) * 0.5 - 6 };
      limb(hip, knee, 2.4);
      limb(knee, foot, 1.5);
    });

    const r = c.raise;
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
    const sway = Math.sin(c.t * (r > 0.5 ? 7 : 2)) * (1 - sting);
    const calm = [[-14, 0, 4], [-19, 2, 5], [-23, 6, 6], [-24, 11, 7], [-21, 15, 7], [-17, 16, 6]];
    const high = [[-14, 0, 6], [-18, 0, 13], [-17, 0, 21], [-12, 0, 27], [-5, 0, 28], [0, 0, 23]];
    const hit = [[-13, 0, 7], [-12, 0, 16], [-5, 0, 24], [5, 0, 24], [15, 0, 18], [24, 0, 7]];
    const tail = calm.map((q, i) => {
      const u = q.map((v, k) => v + (high[i][k] - v) * r);
      if (wind) { u[0] -= wind * i * 1.1; u[2] += wind * i * 0.5; }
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
      1.5, '#1a0f06'
    );
    ctx.restore();

    if (mob.hp < mob.maxHp) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(X - 14, Y - 38, 28, 3.8);
      ctx.fillStyle = '#e03131';
      ctx.fillRect(X - 14, Y - 38, 28 * clamp(mob.hp / mob.maxHp, 0, 1), 3.8);
    }
  }

  registerType('scorpion', {
    hp: 90,
    radius: 15,
    detectRange: 165,
    loseRange: 280,
    stingRange: 46,
    animate: animateScorpion,
    draw: drawScorpion,
    create() {
      return { legs: null, vx: 0, vy: 0, px: null, py: null, t: rand(0, 9), raise: 0, aim: 0, hits: 0 };
    },
    update(mob, dt, def) {
      const isl = findIslandById(mob.islandId);
      if (!isl) {
        mob.dead = true;
        return;
      }
      const c = mob.custom;
      const ip = getIslandPos(isl);
      mob.x = ip.x + mob.lx;
      mob.y = ip.y + mob.ly;
      mob.attackCd = Math.max(0, mob.attackCd - dt);
      mob.stateTimer -= dt;

      const alive = typeof ME !== 'undefined' && ME && !ME.dead && !ME.eaten;
      const d = alive ? dist(mob.x, mob.y, ME.x, ME.y) : Infinity;
      const near = alive && d <= def.loseRange && (isPointOnLand(isl, ME.x, ME.y, -28) ||
        (typeof islandAt === 'function' && islandAt(ME.x, ME.y) === isl));
      const toPlayer = alive ? Math.atan2(ME.y - mob.y, ME.x - mob.x) : mob.angle;
      const set = (state, time) => { mob.state = state; mob.stateTimer = time; };
      const face = (a, rate) => { mob.angle = stepAngle(mob.angle, a, rate * dt); };
      const go = (speed) => TYPES.crab.stepMovement(mob, isl, Math.cos(mob.angle), Math.sin(mob.angle), speed, dt);

      if (mob.state === 'idle') {
        if (near && d <= def.detectRange) return set('chase', 5);
        if (mob.stateTimer <= 0) {
          const spot = crabSpot(isl, rand(-Math.PI, Math.PI), rand(0.2, 0.65));
          if (spot) { mob.targetLx = spot.lx; mob.targetLy = spot.ly; }
          set('patrol', rand(2, 4));
        }
      } else if (mob.state === 'patrol') {
        if (near && d <= def.detectRange) return set('chase', 5);
        face(Math.atan2(ip.y + mob.targetLy - mob.y, ip.x + mob.targetLx - mob.x), 3);
        if (!go(28) || mob.stateTimer <= 0 || dist(mob.lx, mob.ly, mob.targetLx, mob.targetLy) < 8) set('idle', rand(2, 5));
      } else if (mob.state === 'chase') {
        if (!near) return set('idle', 1);
        face(toPlayer, 4);
        if (d <= def.stingRange - 6) {
          if (mob.attackCd > 0) return;
          c.aim = toPlayer;
          if (c.hits < 2) set('grab', 0.3);
          else set('windup', 0.55);
          return;
        }
        go(60);
      } else if (mob.state === 'grab') {
        if (mob.stateTimer <= 0) {
          c.hits++;
          mob.attackCd = 0.8;
          if (d <= def.stingRange) hurtPlayer(Math.round(rand(6, 10)), mob.x, mob.y, '🦂 Скорпион схватил клешнёй!');
          set('chase', 5);
        }
      } else if (mob.state === 'windup') {
        face(c.aim, 8);
        if (mob.stateTimer <= 0) set('sting', 0.22);
      } else if (mob.state === 'sting') {
        if (mob.stateTimer <= 0.11 && mob.attackCd <= 0) {
          mob.attackCd = 1.2;
          c.hits = 0;
          if (alive && d <= def.stingRange + 4 && Math.abs(normAngle(toPlayer - c.aim)) < 0.8) {
            hurtPlayer(14, mob.x, mob.y, '🦂 Укол жалом! Вы отравлены.');
            poison = { left: 5, next: 1 };
          }
        }
        if (mob.stateTimer <= 0) set('chase', 5);
      }
    },
    onDeath(mob) {
      giveLoot([{ k: 'rope', n: 1 }]);
      if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#b9842f', 14, 90, 0.5);
      if (typeof toast === 'function') toast('🦂 Скорпион повержен! +1 Верёвка');
    }
  });

  let poison = null;
  function updatePoison(dt) {
    if (!poison) return;
    if (typeof ME === 'undefined' || !ME || ME.dead || ME.eaten) {
      poison = null;
      return;
    }
    poison.next -= dt;
    if (poison.next > 0) return;
    poison.next += 1;
    hurtPlayer(3, undefined, undefined, '☠️ Яд скорпиона');
    if (--poison.left <= 0) poison = null;
  }

  const TENT = {
    triggerRange: 62,
    maxLen: 150,
    slack: 20,
    pull: 0.9,
    resist: 0.8
  };

  function drawTentacle(ctx, mob, X, Y) {
    const c = mob.custom;
    const hurt = mob.hitFlash > 0;
    ctx.save();
    ctx.translate(X, Y);
    ctx.lineCap = 'round';

    const oval = (x, y, rx, ry, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    const spike = (x, y, a, len, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a + 1.57) * 2, y + Math.sin(a + 1.57) * 2);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.lineTo(x + Math.cos(a - 1.57) * 2, y + Math.sin(a - 1.57) * 2);
      ctx.fill();
    };

    oval(0, 0, 17, 10, 'rgba(120, 92, 48, 0.22)');
    oval(-1, -1, 11, 6, 'rgba(232, 208, 150, 0.35)');
    const twitch = Math.max(0, Math.sin(c.t * 1.3) - 0.93) * 25;
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + 0.4;
      spike(Math.cos(a) * 9, Math.sin(a) * 5, -1.57 + Math.cos(a) * 0.7, 3.5 + (i === 2 ? twitch : 0), '#7a6139');
    }

    if (c.out > 0.01) {
      const ex = c.ex * c.out;
      const ey = c.ey * c.out - 6;
      const len = Math.max(1, Math.hypot(ex, ey));
      const nx = -ey / len;
      const ny = ex / len;
      const stretch = clamp(len / TENT.maxLen, 0, 1);
      const squeeze = c.squeeze > 0 ? Math.sin((c.squeeze / 0.35) * Math.PI) : 0;
      const N = 26;
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const wave = Math.sin(t * 9 - c.t * 7) * Math.sin(t * Math.PI) * 11 * (1 - stretch);
        const arc = Math.sin(t * Math.PI) * 16 * (1 - stretch * 0.7);
        pts.push({
          x: ex * t + nx * wave,
          y: ey * t + ny * wave - arc,
          w: (8 - 5 * t) * (1.1 - stretch * 0.35) + squeeze * 1.2
        });
      }
      for (let i = 2; i < N; i += 2) {
        const p = pts[i];
        const q = pts[i - 1];
        const a = Math.atan2(p.y - q.y, p.x - q.x) + (i % 4 ? 1.7 : -1.7);
        spike(p.x + Math.cos(a) * p.w * 0.6, p.y + Math.sin(a) * p.w * 0.6, a, 6 + squeeze * 3, '#3d2417');
      }
      for (const p of pts) oval(p.x, p.y, p.w + 1.2, p.w + 1.2, '#4a2c1c');
      for (const p of pts) oval(p.x, p.y, p.w, p.w, hurt ? '#ff8d7a' : '#a9744a');
      for (let i = 1; i < N; i += 2) oval(pts[i].x, pts[i].y - pts[i].w * 0.35, pts[i].w * 0.4, pts[i].w * 0.3, '#dcb585');

      if (c.holding) {
        for (const [dy, rx] of [[2, 17], [-9, 14]]) {
          const r = rx - squeeze * 4;
          for (const [w, col] of [[6.5, '#4a2c1c'], [4.5, hurt ? '#ff8d7a' : '#a9744a']]) {
            ctx.strokeStyle = col;
            ctx.lineWidth = w;
            ctx.beginPath();
            ctx.ellipse(ex, ey + 6 + dy, r, r * 0.42, 0.12, -0.35, Math.PI + 0.35);
            ctx.stroke();
          }
          for (let a = 0.2; a < 3.1; a += 0.7) {
            spike(ex + Math.cos(a) * r, ey + 6 + dy + Math.sin(a) * r * 0.42, a, 6, '#3d2417');
          }
        }
      }
    }
    ctx.restore();

    if (mob.hp < mob.maxHp) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(X - 20, Y + 13, 40, 4.5);
      ctx.fillStyle = '#e03131';
      ctx.fillRect(X - 20, Y + 13, 40 * clamp(mob.hp / mob.maxHp, 0, 1), 4.5);
    }
  }

  registerType('tentacle', {
    hp: 300,
    radius: 14,
    rooted: true,
    draw: drawTentacle,
    create() {
      return { t: rand(0, 9), out: 0, ex: 0, ey: 0, holding: false, hidden: true, squeeze: 0, tick: 1, px: 0, py: 0 };
    },
    update(mob, dt) {
      const isl = findIslandById(mob.islandId);
      if (!isl) {
        mob.dead = true;
        return;
      }
      const c = mob.custom;
      const ip = getIslandPos(isl);
      mob.x = ip.x + mob.lx;
      mob.y = ip.y + mob.ly;
      c.t += dt;
      c.squeeze = Math.max(0, c.squeeze - dt);
      mob.stateTimer -= dt;

      const alive = typeof ME !== 'undefined' && ME && !ME.dead && !ME.eaten;
      let d = alive ? dist(mob.x, mob.y, ME.x, ME.y) : Infinity;
      const set = (state, time) => { mob.state = state; mob.stateTimer = time; };
      const aim = () => { c.ex = ME.x - mob.x; c.ey = ME.y - mob.y; };
      const busy = () => mobs.some((m) => m !== mob && !m.dead && m.type === 'tentacle' && m.custom.holding);

      if (mob.state === 'idle') {
        c.hidden = true;
        if (d <= TENT.triggerRange && !busy()) {
          aim();
          c.hidden = false;
          set('grab', 0.28);
        }
      } else if (mob.state === 'grab') {
        c.out = clamp(1 - mob.stateTimer / 0.28, 0, 1);
        if (alive) aim();
        if (mob.stateTimer <= 0) {
          if (d <= TENT.triggerRange + 22 && !busy()) {
            set('hold', 0);
            c.holding = true;
            c.tick = 1;
            c.px = ME.x;
            c.py = ME.y;
            if (typeof toast === 'function') toast('🪢 Щупальце схватило вас! Бейте по нему');
          } else {
            set('retreat', 0.35);
          }
        }
      } else if (mob.state === 'hold') {
        if (!alive || d > TENT.maxLen + 120) {
          c.holding = false;
          return set('retreat', 0.35);
        }
        c.out = 1;
        const ux = (ME.x - mob.x) / (d || 1);
        const uy = (ME.y - mob.y) / (d || 1);
        const tension = clamp((d - TENT.slack) / (TENT.maxLen - TENT.slack), 0, 1);

        const outward = (ME.x - c.px) * ux + (ME.y - c.py) * uy;
        let back = outward > 0 ? outward * TENT.resist * tension : 0;
        back += Math.max(0, d - TENT.slack) * TENT.pull * dt;
        back = Math.max(back, d - TENT.maxLen);
        back = Math.min(back, d);
        ME.x -= ux * back;
        ME.y -= uy * back;
        c.px = ME.x;
        c.py = ME.y;
        aim();

        c.tick -= dt;
        if (c.tick <= 0) {
          c.tick += 1;
          c.squeeze = 0.35;
          hurtPlayer(5 + Math.floor(Math.random() * 3), undefined, undefined, '🪢 Щупальце сжимает!');
        }
      } else if (mob.state === 'retreat') {
        c.out = clamp(mob.stateTimer / 0.35, 0, 1) * Math.min(1, c.out || 1);
        if (mob.stateTimer <= 0) {
          c.out = 0;
          set('rest', 1.5);
        }
      } else if (mob.state === 'rest') {
        c.hidden = true;
        if (mob.stateTimer <= 0) set('idle', 0);
      }
    },
    onDeath(mob) {
      mob.custom.holding = false;
      giveLoot([{ k: 'rope', n: 3 }]);
      if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#a9744a', 22, 110, 0.6);
      if (typeof toast === 'function') toast('🪢 Щупальце разорвано! +3 Верёвка');
    }
  });

  // ------------------ ЧАЙКА (мирная) ------------------
  const GULL = { count: 3, respawn: 20, height: 70 };
  let gullTimer = 0;

  function getRaftBase() {
    if (typeof raft !== 'undefined' && raft && Number.isFinite(raft.x) && Number.isFinite(raft.y)) {
      return { x: raft.x, y: raft.y };
    }
    return { x: 0, y: 0 };
  }

  function gullSurface(x, y) {
    if (typeof raftAt === 'function' && raftAt(x, y)) return { raft: true };
    if (typeof islands !== 'undefined' && Array.isArray(islands)) {
      for (const isl of islands) {
        if (isl && crabOnLand(isl, x, y)) return { isl };
      }
    }
    return null;
  }

  function gullAnchor(mob, surf) {
    const base = surf.isl ? getIslandPos(surf.isl) : (surf.raft ? getRaftBase() : null);
    if (!base) {
      mob.custom.on = null;
      return;
    }
    mob.custom.on = {
      isl: surf.isl || null,
      raft: !!surf.raft,
      dx: mob.x - base.x,
      dy: mob.y - base.y
    };
  }

  function gullFollow(mob) {
    const on = mob.custom.on;
    if (!on || on.dx === null || on.dy === null) return false;
    const base = on.isl ? getIslandPos(on.isl) : (on.raft ? getRaftBase() : null);
    if (!base) return false;
    mob.x = base.x + on.dx;
    mob.y = base.y + on.dy;
    return true;
  }

  function gullGoalWorld(c) {
    if (!c || !c.goal) return { x: ME.x, y: ME.y };
    if (c.goal.isl) {
      const p = getIslandPos(c.goal.isl);
      return { x: p.x + c.goal.dx, y: p.y + c.goal.dy };
    }
    if (c.goal.raft) {
      const rb = getRaftBase();
      if (rb) return { x: rb.x + c.goal.dx, y: rb.y + c.goal.dy };
    }
    return { x: c.goal.x, y: c.goal.y };
  }

  function gullPlan(mob) {
    const c = mob.custom;
    const roll = Math.random();
    let target = null;
    if (roll < 0.35) {
      for (let i = 0; i < 25 && !target; i++) {
        const x = ME.x + rand(-110, 110);
        const y = ME.y + rand(-90, 90);
        if (typeof raftAt === 'function' && raftAt(x, y) && dist(x, y, ME.x, ME.y) > 35) {
          const rb = getRaftBase();
          target = rb ? { raft: true, dx: x - rb.x, dy: y - rb.y } : { x, y };
        }
      }
    }
    if (!target && roll < 0.75 && typeof islands !== 'undefined' && Array.isArray(islands)) {
      const close = islands.filter((i) => i && dist(getIslandPos(i).x, getIslandPos(i).y, ME.x, ME.y) < 800);
      const isl = close[Math.floor(Math.random() * close.length)];
      if (isl) {
        const spot = crabSpot(isl, rand(-Math.PI, Math.PI), rand(0.35, 0.8));
        if (spot) {
          target = { isl, dx: spot.lx, dy: spot.ly };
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
    const air = clamp(c.alt / 14, 0, 1);
    const ca = Math.cos(mob.angle);
    const sa = Math.sin(mob.angle);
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

    oval(0, 2, 10 + air * 5, 5, `rgba(0, 0, 0, ${0.28 - c.alt / 500})`, mob.angle);

    const moving = c.moving && air === 0;
    const step = moving ? Math.sin(c.t * 14) : 0;
    ctx.translate(0, -c.alt - (1 - air) * 6 - Math.abs(step));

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
      const glide = Math.sin(c.t * 0.9) > 0.35;
      const flap = glide ? 0.15 : Math.sin(c.t * 11);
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
    const head = 8 + (c.peck > 0 ? Math.sin(c.peck / 0.5 * Math.PI) * 5 : step * 1.2);
    oval(head, 0, 4.3, 3.7, '#ffffff');
    shape([[head + 3, -1.5], [head + 9, 0], [head + 3, 1.5]], '#f2b01e');
    oval(head + 7, 0.3, 0.8, 0.7, '#d8431f');
    for (const s2 of [-1, 1]) oval(head + 1.4, s2 * 2, 0.8, 0.8, '#14100d');
    ctx.restore();
  }

  registerType('gull', {
    hp: 1,
    radius: 10,
    rooted: true,
    draw: drawGull,
    update(mob, dt) {
      const c = mob.custom;
      if (typeof ME === 'undefined' || !ME) return;
      c.t += dt;
      c.peck = Math.max(0, c.peck - dt);
      mob.stateTimer -= dt;
      c.moving = false;

      if (mob.state === 'fly') {
        const gPos = gullGoalWorld(c);
        const gx = gPos.x;
        const gy = gPos.y;
        const d = dist(mob.x, mob.y, gx, gy);
        mob.angle = stepAngle(mob.angle, Math.atan2(gy - mob.y, gx - mob.x), (c.landing && d < 120 ? 7 : 1.8) * dt);
        const speed = c.landing ? clamp(d * 1.2, 30, 120) : 120;
        mob.x += Math.cos(mob.angle) * speed * dt;
        mob.y += Math.sin(mob.angle) * speed * dt;
        const wantAlt = c.landing ? GULL.height * clamp((d - 10) / 150, 0, 1) : GULL.height;
        c.alt += clamp(wantAlt - c.alt, -60 * dt, 60 * dt);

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
        if (dist(mob.x, mob.y, ME.x, ME.y) > 1100) {
          mob.x = ME.x + (Math.random() < 0.5 ? -650 : 650);
          mob.y = ME.y + rand(-300, 300);
          gullPlan(mob);
        }
        return;
      }

      gullFollow(mob);
      const surf = gullSurface(mob.x, mob.y);
      if (!surf || dist(mob.x, mob.y, ME.x, ME.y) < 28 || (c.life -= dt) <= 0) {
        c.on = null;
        c.life = rand(10, 25);
        gullPlan(mob);
        c.landing = false;
        c.goal = { x: mob.x + (mob.x - ME.x) * 3.5 + rand(-120, 120), y: mob.y + (mob.y - ME.y) * 3.5 + rand(-120, 120) };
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
      if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#f4f4f0', 18, 100, 0.7);
    }
  });

  function keepGulls(dt) {
    gullTimer -= dt;
    if (gullTimer > 0 || typeof ME === 'undefined' || !ME) return;
    if (mobs.filter((m) => m.type === 'gull' && !m.dead).length >= GULL.count) return;
    const mob = {
      id: 'gull_' + Math.random().toString(36).slice(2, 8), type: 'gull', islandId: null,
      x: ME.x + (Math.random() < 0.5 ? -550 : 550), y: ME.y + rand(-300, 300), lx: 0, ly: 0,
      angle: rand(-Math.PI, Math.PI), hp: 1, maxHp: 1, radius: 10, state: 'fly', stateTimer: 0,
      attackCd: 0, hitFlash: 0, dead: false,
      custom: { t: rand(0, 9), alt: GULL.height, peck: 0, life: rand(10, 25), on: null, goal: null, landing: false, moving: false }
    };
    mobs.push(mob);
    gullPlan(mob);
  }

  function drawGullsOnMainCanvas() {
    if (!isPlaying() || typeof g === 'undefined' || !g) return;
    for (const mob of mobs) {
      if (!mob || mob.type !== 'gull' || mob.dead) continue;
      const gx = typeof sx === 'function' ? sx(mob.x) : mob.x;
      const gy = typeof sy === 'function' ? sy(mob.y) : mob.y;
      drawGull(g, mob, gx, gy);
    }
  }

  function update(dt) {
    if (spearCd > 0) spearCd = Math.max(0, spearCd - dt);
    syncIslands();

    updatePoison(dt);
    keepGulls(dt);

    for (let i = mobs.length - 1; i >= 0; i--) {
      const mob = mobs[i];
      if (!mob || mob.dead) {
        mobs.splice(i, 1);
        continue;
      }
      if (mob.hitFlash > 0) mob.hitFlash = Math.max(0, mob.hitFlash - dt);
      const def = TYPES[mob.type];
      if (def && def.update) def.update(mob, dt, def);
      if (def && def.animate && !mob.dead) def.animate(mob, dt);
    }
  }

  const _drawIslandGround = window.drawIslandGround;
  if (typeof _drawIslandGround === 'function') {
    window.drawIslandGround = function (isl, propQueue) {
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

      for (const mob of mobs) {
        if (!mob || mob.dead || mob.islandId !== islId) continue;
        const def = TYPES[mob.type];
        if (!def || typeof def.draw !== 'function') continue;

        const worldX = isl.x + mob.lx;
        const worldY = isl.y + mob.ly;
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

  let lastImpact = -1e9;

  window.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.target || e.target.tagName !== 'CANVAS' || !isPlaying()) return;
    const clicked = performance.now();
    setTimeout(() => {
      if (lastImpact < clicked && typeof ME !== 'undefined' && ME && !ME.dead && !ME.eaten) {
        hitEnemiesAt(ME.x, ME.y, 52, 34);
      }
    }, 320);
  }, true);

  const _spearImpact = window.spearImpact;
  if (typeof _spearImpact === 'function') {
    window.spearImpact = function () {
      lastImpact = performance.now();
      let tipX, tipY;
      if (typeof PLR !== 'undefined' && PLR && typeof PLR.spearTip === 'function' && typeof ME !== 'undefined') {
        const tip = PLR.spearTip(ME, typeof tm === 'number' ? tm : 0);
        if (tip && typeof tip.x === 'number') {
          tipX = tip.x;
          tipY = tip.y;
        }
      }
      if (hitEnemiesAt(tipX, tipY, 58, 34)) {
        return;
      }
      return _spearImpact.apply(this, arguments);
    };
  }

  function isPlaying() {
    return typeof mode === 'undefined' || !/^(menu|title|lobby|pause|paused|over|gameover|loading)$/i.test(String(mode));
  }

  let prevTime = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, Math.max(0, (now - prevTime) / 1000));
    prevTime = now;
    if (isPlaying()) {
      update(dt);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  window.EnemySystem = {
    mobs,
    types: TYPES,
    registerType,
    spawnMob,
    hitEnemiesAt,
    populateIsland,
    debug() {
      const me = typeof ME !== 'undefined' ? ME : null;
      const near = me ? Math.min(...mobs.map((m) => dist(m.x, m.y, me.x, me.y))) : null;
      return {
        mode: typeof mode === 'undefined' ? '(нет)' : mode,
        player: me && { x: me.x, y: me.y, hp: me.hp ?? me.health, immune: me.immune, dead: me.dead },
        mobs: mobs.length,
        crabs: mobs.filter((m) => m.type === 'crab').map((m) => {
          const isl = findIslandById(m.islandId);
          return isl && {
            bio: isl.bio, r: isl.r, lx: Math.round(m.lx), ly: Math.round(m.ly),
            coast: typeof islR === 'function' ? islR(isl, Math.atan2(m.ly / 0.82, m.lx)) : null,
            onLand: typeof islandAt === 'function' ? !!islandAt(m.x, m.y) : null
          };
        }),
        nearestSpiderPx: near,
        spearHooked: typeof _spearImpact === 'function',
        drawHooked: typeof _drawIslandGround === 'function'
      };
    },
    reset() {
      mobs.length = 0;
      poison = null;
      populatedIslandIds.clear();
      syncIslands();
    }
  };
})();