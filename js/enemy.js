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

  // Стабильный ключ: не меняется, даже если остров покачивается по y
  function islandKey(isl) {
    if (isl.id != null) return isl.id;
    if (!isl._mobKey) isl._mobKey = `isl_${isl.seed ?? ''}_${isl.wx ?? Math.random()}`;
    return isl._mobKey;
  }

  // Защита от islR, возвращающей не радиус в пикселях (например, коэффициент)
  function edgeRadius(isl, ang) {
    const base = isl.r || 180;
    const v = typeof islR === 'function' ? islR(isl, ang) : base;
    return Number.isFinite(v) && v > base * 0.4 ? v : base;
  }

  function findIslandById(id) {
    if (typeof islands === 'undefined' || !Array.isArray(islands)) return null;
    return islands.find(i => i && islandKey(i) === id) || null;
  }

  // Проверяет, находится ли точка на суше острова (с учётом формы берега islR, если доступна)
  function isPointOnLand(isl, worldX, worldY, margin = 12) {
    if (!isl) return false;
    const pos = getIslandPos(isl);
    const dx = worldX - pos.x;
    const dy = worldY - pos.y;
    const ang = Math.atan2(dy / 0.82, dx);
    const edgeR = edgeRadius(isl, ang);
    const maxR = Math.max(32, edgeR - margin);
    // Эллиптическая проекция острова (y сжат на 0.82 в render.js)
    const normDist = Math.hypot(dx, dy / 0.82);
    if (normDist > maxR) return false;

    if (typeof islandAt === 'function') {
      const hit = islandAt(worldX, worldY);
      // отклоняем, только если это действительно ДРУГОЙ остров из списка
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
  }

  function syncIslands() {
    if (typeof islands === 'undefined' || !Array.isArray(islands)) return;

    if (islands.length === 0 && populatedIslandIds.size > 0) {
      populatedIslandIds.clear();
      mobs.length = 0;
    }

    for (const isl of islands) {
      if (isl && isl.bio === 'spider') {
        populateIsland(isl);
      }
    }
  }

  function hurtPlayer(dmg, fromX, fromY) {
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
      toast(`🕷️ Покил-тарантул укусил! -${dmg} HP`);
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
    mob.hp -= dmg;
    mob.hitFlash = 0.16;

    const kb = typeof hitAngle === 'number' ? hitAngle : mob.angle + Math.PI;
    const isl = findIslandById(mob.islandId);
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
      if (mob.dead) continue;
      const dTip = dist(tx, ty, mob.x, mob.y);
      const dPlr = dist(ME.x, ME.y, mob.x, mob.y);
      if (dTip <= mob.radius + 22 || dPlr <= reach + mob.radius) {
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

  // ------------------ АНИМАЦИЯ: процедурные лапы, походка «чередующиеся четвёрки» ------------------
  // i: пара 0..3 (спереди назад), side: -1 левая / 1 правая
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

  // Идеальная позиция стопы в локальных координатах острова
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

    const speed = Math.hypot(c.vx, c.vy);
    const dur = clamp(11 / (speed + 40), 0.05, 0.14); // быстрее бег — короче шаг
    const limit = speed > 8 ? 6 : 3.5;
    const busy = [false, false];
    const need = [0, 0];

    c.legs.forEach((f, n) => {
      const leg = LEGS[n];
      const r = restPoint(mob, leg);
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
        if (err > 40) { f.x = r.x; f.y = r.y; } // отбрасывание или телепорт
        else need[leg.group] = Math.max(need[leg.group], err);
      }
    });

    const g1 = need[0] >= need[1] ? 0 : 1;
    if (need[g1] > limit && !busy[1 - g1] && !busy[g1]) {
      c.legs.forEach((f, n) => {
        if (LEGS[n].group !== g1 || f.t < 1) return;
        f.fx = f.x; f.fy = f.y; f.t = 0; f.dur = dur;
      });
    }
  }

  function drawSpider(ctx, mob, X, Y) {
    const c = mob.custom;
    if (!c.legs) initLegs(mob);
    const hurt = mob.hitFlash > 0;
    const aggro = mob.state === 'chase' || mob.state === 'lunge' || mob.state === 'windup';
    const rear = mob.state === 'windup' ? 1 : mob.state === 'lunge' ? 0.7 : 0; // угрожающая стойка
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
      if (leg.i === 0 && rear) { // передние лапы подняты вверх и вперёд
        const a = mob.angle + leg.side * 0.38;
        fx += (Math.cos(a) * 27 - fx) * rear;
        fy += (Math.sin(a) * 23 - fy) * rear;
        h = 15 * rear + Math.sin(c.t * 22 + leg.side) * 2;
      }
      const foot = { x: fx, y: fy - h };
      // колено выше и чуть наружу, голень спускается к стопе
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

    // тело
    ctx.translate(0, bodyY);
    ctx.rotate(mob.angle);
    const oval = (x, y, rx, ry, col, rot = 0) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    };

    // педипальпы и хелицеры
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

    // стебелёк, брюшко (слегка «дышит» и виляет на бегу), головогрудь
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

  // ------------------ ТАРАНТУЛ: агрессивный ИИ ------------------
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
      const c = mob.custom;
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

      // укус вплотную срабатывает из любого состояния, кроме отхода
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

  function update(dt) {
    if (spearCd > 0) spearCd = Math.max(0, spearCd - dt);
    syncIslands();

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

  let lastImpact = -1e9;

  // Запасной удар: если игра не вызвала spearImpact после клика по канвасу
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

  // стоп только в явных меню/паузе: названия режима игры могут отличаться от 'play'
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
    // вызвать в консоли браузера: EnemySystem.debug()
    debug() {
      const me = typeof ME !== 'undefined' ? ME : null;
      const near = me ? Math.min(...mobs.map((m) => dist(m.x, m.y, me.x, me.y))) : null;
      return {
        mode: typeof mode === 'undefined' ? '(нет)' : mode,
        player: me && { x: me.x, y: me.y, hp: me.hp ?? me.health, immune: me.immune, dead: me.dead },
        mobs: mobs.length,
        nearestSpiderPx: near,
        spearHooked: typeof _spearImpact === 'function',
        drawHooked: typeof _drawIslandGround === 'function'
      };
    },
    reset() {
      mobs.length = 0;
      populatedIslandIds.clear();
      syncIslands();
    }
  };
})();