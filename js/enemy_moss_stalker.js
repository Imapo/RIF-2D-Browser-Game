/* ============================================================
   RIF · МОБ: МОХОВОЙ ПАУК-СТРАЖ (js/enemy_moss_stalker.js)
   Подключать после js/enemy_core.js (и после модулей мобов).
   ============================================================ */
(function () {
  'use strict';

  const ES = window.EnemySystem;
  if (!ES || typeof ES.registerType !== 'function') return;

  const { rand, clamp, dist, lerp, normAngle, stepAngle } = ES.utils;
  const TAU = Math.PI * 2;
  const SCALE = 0.68;

  const TUNE = {
    hp: 360,
    armor: 0.16,
    radius: Math.round(26 * SCALE),
    detectRange: 340,
    loseRange: 470,
    chaseSpeed: 108,
    patrolSpeed: 42,
    lungeRange: 145,
    lungeWindup: 0.55,
    lungeDuration: 0.24,
    lungeSpeed: 295,
    lungeRadius: Math.round(112 * SCALE),
    lungeDmg: 24,
    lungeCd: 2.3,
    throwMinRange: 215,
    throwMaxRange: 430,
    throwWindup: 0.75,
    throwCd: 4.0,
    throwDmg: 20,
    throwRadius: Math.round(62 * SCALE),
    throwSlow: 2.4,
    zoneLife: 6.2
  };

  const boulders = [];
  const craters = [];
  const debris = [];
  const shockwaves = [];
  const slowByPlayer = new Map();
  let boulderSeq = 0;

  function hs(a, b) {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  function getPlayersSafe() {
    if (typeof allP === 'function') {
      const list = allP();
      if (Array.isArray(list) && list.length) return list.filter(Boolean);
    }
    if (typeof RaftNet !== 'undefined' && RaftNet && typeof RaftNet.allP === 'function') {
      const list = RaftNet.allP();
      if (Array.isArray(list) && list.length) return list.filter(Boolean);
    }
    return typeof ME !== 'undefined' && ME ? [ME] : [];
  }

  function isLandPoint(isl, x, y, pad) {
    if (!isl) return false;
    const p = pad == null ? 0 : pad;
    if (typeof ES.isPointOnLand === 'function') {
      if (ES.isPointOnLand(isl, x, y, p)) return true;
    }
    if (typeof islandAt === 'function') {
      const at = islandAt(x, y);
      if (at === isl) return true;
    }
    const ip = ES.getIslandPos(isl);
    const squash = typeof ISL_SQUASH === 'number' ? ISL_SQUASH : 0.82;
    const dx = x - ip.x;
    const dy = (y - ip.y) / squash;
    const rMax = typeof islR === 'function' ? islR(isl, Math.atan2(dy, dx)) : (isl.r || 180);
    return Math.hypot(dx, dy) <= Math.max(0, rMax - p);
  }

  function isBodyOnLand(mob, isl, x, y) {
    const margin = Math.round(34 * SCALE);
    const checks = [
      [x, y],
      [x + margin, y],
      [x - margin, y],
      [x, y + margin * 0.82],
      [x, y - margin * 0.82]
    ];
    for (const [px, py] of checks) {
      if (!isLandPoint(isl, px, py, 6)) return false;
    }
    return true;
  }

  function nearestPlayerOnIsland(mob, isl, maxRange) {
    let best = null;
    let bestD = Infinity;
    const ip = ES.getIslandPos(isl);
    const islRadius = (isl.r || 180) + 115;
    for (const p of getPlayersSafe()) {
      if (!p || p.dead || p.eaten) continue;
      if (typeof p.x !== 'number' || typeof p.y !== 'number' || !isFinite(p.x) || !isFinite(p.y)) continue;
      const onIsl =
        dist(ip.x, ip.y, p.x, p.y) <= islRadius ||
        isLandPoint(isl, p.x, p.y, -52);
      if (!onIsl) continue;
      const d = dist(mob.x, mob.y, p.x, p.y);
      if (d <= maxRange && d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best ? { player: best, dist: bestD } : null;
  }

  function playStalkerSfx(name, vol, x, y, relay) {
    if (typeof sfxAt === 'function') {
      sfxAt(name, null, vol == null ? 1 : vol, x, y, 'moss_stalker', !!relay);
    } else if (typeof sfx === 'function') {
      sfx(name, null, vol == null ? 1 : vol);
    }
  }

  function polyRock(ctx, rx, ry, sd, pts, jitter) {
    ctx.beginPath();
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * TAU;
      const j = 1 + (hs(sd, i * 3 + 7) - 0.5) * jitter;
      const x = Math.cos(a) * rx * j;
      const y = Math.sin(a) * ry * j;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawMossPlate(ctx, opts) {
    const {
      x = 0, y = 0, rx = 24, ry = 18, rot = 0, sd = 1,
      moss = 0.88, flash = 0, zLift = 0, spikes = 0, jitter = 0.22
    } = opts;
    ctx.save();
    ctx.translate(x, y - zLift);
    ctx.rotate(rot);

    const gr = ctx.createLinearGradient(-rx, -ry, rx * 0.75, ry);
    gr.addColorStop(0, '#8d9b9c');
    gr.addColorStop(0.5, '#546062');
    gr.addColorStop(1, '#262f30');

    polyRock(ctx, rx, ry, sd, 7, jitter);
    ctx.fillStyle = gr;
    ctx.fill();
    ctx.lineWidth = Math.max(1.2, 1.8 * SCALE);
    ctx.strokeStyle = '#121816';
    ctx.stroke();

    if (spikes > 0) {
      for (let i = 0; i < spikes; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const ox = (i / Math.max(1, spikes - 1) - 0.5) * rx * 1.1;
        ctx.fillStyle = '#3b4546';
        ctx.beginPath();
        ctx.moveTo(ox - 5 * SCALE, side * ry * 0.75);
        ctx.lineTo(ox + 2 * SCALE, side * (ry * 1.38));
        ctx.lineTo(ox + 7 * SCALE, side * ry * 0.65);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    if (moss > 0.05) {
      ctx.save();
      polyRock(ctx, rx * 0.92, ry * 0.85, sd, 7, jitter * 0.85);
      ctx.clip();
      for (let i = 0; i < 3; i++) {
        const px = (hs(sd, i + 20) - 0.5) * rx * 0.8;
        const py = -ry * 0.35 + (hs(sd, i + 40) - 0.5) * ry * 0.4;
        ctx.fillStyle = i === 0 ? '#2a5836' : '#4a8847';
        ctx.globalAlpha = moss * 0.85;
        ctx.beginPath();
        ctx.ellipse(px, py, rx * 0.45, ry * 0.32, 0.2, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#8ad16a';
      ctx.globalAlpha = moss * 0.4;
      ctx.beginPath();
      ctx.ellipse(-rx * 0.2, -ry * 0.45, rx * 0.28, ry * 0.16, -0.2, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    if (flash > 0.01) {
      polyRock(ctx, rx, ry, sd, 7, jitter);
      ctx.fillStyle = `rgba(225, 255, 210, ${flash * 0.65})`;
      ctx.fill();
    }
    ctx.restore();
  }

  function localToWorld(mob, lx, ly) {
    const c = Math.cos(mob.angle || 0);
    const s = Math.sin(mob.angle || 0);
    return { x: mob.x + lx * c - ly * s, y: mob.y + lx * s + ly * c };
  }

  function worldToLocal(mob, wx, wy) {
    const dx = wx - mob.x;
    const dy = wy - mob.y;
    const c = Math.cos(-(mob.angle || 0));
    const s = Math.sin(-(mob.angle || 0));
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }

  function solveKnee(ax, ay, fx, fy, l1, l2, side, ang) {
    const dx = fx - ax;
    const dy = fy - ay;
    const maxD = (l1 + l2) * 0.96;
    const d = clamp(Math.hypot(dx, dy), 1, maxD);
    const mx = (ax + fx) * 0.5;
    const my = (ay + fy) * 0.5;
    const nx = -Math.sin(ang) * side;
    const ny = Math.cos(ang) * side;
    const h = Math.sqrt(Math.max(0, l1 * l1 - (d * 0.5) * (d * 0.5))) * 0.55;
    return { x: mx + nx * h, y: my + ny * h - 18 * SCALE };
  }

  function makeLegSpecs() {
    const s = SCALE;
    return [
      { group: 0, side: -1, ax: 18 * s,  ay: -16 * s, rx: 46 * s,  ry: -68 * s, l1: 48 * s, l2: 52 * s, sd: 11 },
      { group: 1, side:  1, ax: 18 * s,  ay:  16 * s, rx: 46 * s,  ry:  68 * s, l1: 48 * s, l2: 52 * s, sd: 22 },
      { group: 1, side: -1, ax: -2 * s,  ay: -20 * s, rx: -2 * s,  ry: -82 * s, l1: 54 * s, l2: 58 * s, sd: 33 },
      { group: 0, side:  1, ax: -2 * s,  ay:  20 * s, rx: -2 * s,  ry:  82 * s, l1: 54 * s, l2: 58 * s, sd: 44 },
      { group: 0, side: -1, ax: -24 * s, ay: -17 * s, rx: -54 * s, ry: -68 * s, l1: 50 * s, l2: 54 * s, sd: 55 },
      { group: 1, side:  1, ax: -24 * s, ay:  17 * s, rx: -54 * s, ry:  68 * s, l1: 50 * s, l2: 54 * s, sd: 66 }
    ];
  }

  function clampFootToObstacle(isl, ip, x, y) {
    const RI = window.RaftIslands;
    if (!isl || !RI || typeof RI.props !== 'function') return { x, y };
    const props = RI.props(isl);
    if (!Array.isArray(props) || !props.length) return { x, y };
    let rx = x;
    let ry = y;
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (!p || !(p.cr > 0) || p.flat) continue;
      const cx = ip.x + p.ox;
      const cy = ip.y + p.oy;
      const syq = p.sy || 0.62;
      const minD = p.cr + 8 * SCALE;
      const dx = rx - cx;
      const dy = (ry - cy) / syq;
      const d = Math.hypot(dx, dy);
      if (d < minD) {
        const nx = d > 0.001 ? dx / d : 1;
        const ny = d > 0.001 ? dy / d : 0;
        rx = cx + nx * minD;
        ry = cy + ny * minD * syq;
      }
    }
    return { x: rx, y: ry };
  }

  function clampFootToLand(mob, x, y) {
    const isl = ES.findIslandById(mob.islandId);
    if (!isl) return { x, y };
    const ip = ES.getIslandPos(isl);
    let out = { x, y };
    if (!isLandPoint(isl, out.x, out.y, 2)) {
      let found = null;
      for (let k = 0.85; k >= 0.15; k -= 0.15) {
        const cx = lerp(mob.x, x, k);
        const cy = lerp(mob.y, y, k);
        if (isLandPoint(isl, cx, cy, 2)) { found = { x: cx, y: cy }; break; }
      }
      out = found || { x: lerp(mob.x, ip.x, 0.25), y: lerp(mob.y, ip.y, 0.25) };
    }
    return clampFootToObstacle(isl, ip, out.x, out.y);
  }

  function resetLegsAroundBody(mob, c) {
    const specs = makeLegSpecs();
    c.legs = specs.map((sp) => {
      const p = localToWorld(mob, sp.rx, sp.ry);
      const clamped = clampFootToLand(mob, p.x, p.y);
      return {
        ...sp,
        footX: clamped.x, footY: clamped.y,
        startX: clamped.x, startY: clamped.y,
        goalX: clamped.x, goalY: clamped.y,
        stepT: 1, lift: 0
      };
    });
  }

  function spawnImpactDebris(x, y, sd) {
    for (let i = 0; i < 12; i++) {
      const a = rand(0, TAU);
      const sp = rand(45, 165);
      debris.push({
        kind: 'soil',
        x: x + rand(-10, 10), y: y + rand(-7, 7), z: rand(4, 14),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.72, vz: rand(95, 220),
        rot: rand(0, TAU), vRot: rand(-5, 5), r: rand(3.5, 8.5) * SCALE,
        col: i % 2 === 0 ? '#4e3c2b' : '#3a2d21',
        life: rand(1.6, 3.0), maxLife: 3.0, settled: false, bounces: 0
      });
    }
    for (let i = 0; i < 10; i++) {
      const a = rand(0, TAU);
      const sp = rand(60, 200);
      debris.push({
        kind: 'stone',
        x: x + rand(-9, 9), y: y + rand(-6, 6), z: rand(8, 22),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.72, vz: rand(130, 290),
        rot: rand(0, TAU), vRot: rand(-7, 7), r: rand(4, 10) * SCALE, sd: sd + i * 19,
        col: i % 3 === 0 ? '#798587' : '#4f5a5c',
        life: rand(2.2, 4.0), maxLife: 4.0, settled: false, bounces: 0
      });
    }
    for (let i = 0; i < 9; i++) {
      const a = rand(0, TAU);
      const sp = rand(35, 140);
      debris.push({
        kind: 'moss',
        x: x + rand(-12, 12), y: y + rand(-8, 8), z: rand(10, 24),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.72, vz: rand(110, 230),
        rot: rand(0, TAU), vRot: rand(-4, 4), r: rand(3.5, 8) * SCALE,
        col: i % 2 === 0 ? '#4d8a49' : '#78bd5d',
        life: rand(2.0, 3.8), maxLife: 3.8, settled: false, bounces: 0
      });
    }
  }

  function applyBoulderImpact(bid, ix, iy, sd, fromNet) {
    const idx = boulders.findIndex((b) => b && b.id === bid);
    if (idx !== -1) boulders.splice(idx, 1);

    playStalkerSfx('golem_slam', 0.92, ix, iy, false);
    shockwaves.push({ x: ix, y: iy, r: 10, maxR: TUNE.throwRadius * 1.15, alpha: 0.9, life: 0.36, maxLife: 0.36 });
    craters.push({
      x: ix, y: iy, r: TUNE.throwRadius,
      life: TUNE.zoneLife, maxLife: TUNE.zoneLife,
      sd: sd || 77
    });
    spawnImpactDebris(ix, iy, sd || 77);

    if (typeof burstAt === 'function') {
      burstAt(ix, iy, '#78be5e', 18, 155, 0.55);
      burstAt(ix, iy, '#4e3c2b', 10, 95, 0.5);
    }
    if (typeof shake === 'number') shake = Math.max(shake, 8);

    if (ES.isHost() && !fromNet) {
      for (const p of getPlayersSafe()) {
        if (!p || p.dead || p.eaten) continue;
        if (dist(p.x, p.y, ix, iy) <= TUNE.throwRadius + (p.r || 10)) {
          const pid = p.id != null ? p.id : 'me';
          slowByPlayer.set(pid, { left: TUNE.throwSlow });
          ES.hurtPlayer(TUNE.throwDmg, ix, iy, '🪨 Моховой валун разбил землю!', p);
        }
      }
    }
  }

  function spawnBoulder(opts, fromNet) {
    const sx = opts.sx;
    const sy = opts.sy;
    const tx = opts.tx;
    const ty = opts.ty;
    const flight = opts.flight || clamp(dist(sx, sy, tx, ty) / 420, 0.55, 1.35);
    const id = opts.id != null ? opts.id : ++boulderSeq;
    playStalkerSfx('golem_throw', 1.0, sx, sy, !fromNet);
    boulders.push({
      id, sx, sy, tx, ty, x: sx, y: sy, z: opts.z || 18,
      age: 0, flight, rot: 0, vRot: rand(-7, 7),
      sd: opts.sd || (Math.floor(rand(1, 9999))),
      fromNet: !!fromNet
    });
  }

  function spawnLungeWave(x, y, ownerId, fromNet) {
    playStalkerSfx('golem_slam', 1.1, x, y, !fromNet);
    shockwaves.push({ x, y, r: 16, maxR: TUNE.lungeRadius * 1.25, alpha: 0.95, life: 0.42, maxLife: 0.42 });
    if (typeof burstAt === 'function') {
      burstAt(x, y, '#8ad16a', 18, 165, 0.5);
    }
    if (ES.isHost() && !fromNet) {
      for (const p of getPlayersSafe()) {
        if (!p || p.dead || p.eaten) continue;
        if (dist(p.x, p.y, x, y) <= TUNE.lungeRadius + (p.r || 10)) {
          ES.hurtPlayer(TUNE.lungeDmg, x, y, '🌿 Выпад мохового паука-стража!', p);
        }
      }
    }
  }

  function animateMossStalker(mob, dt) {
    if (!mob || !isFinite(mob.x) || !isFinite(mob.y)) return;
    const c = mob.custom || (mob.custom = {});

    const jumped =
      c.prevX != null && c.prevY != null &&
      Math.hypot(mob.x - c.prevX, mob.y - c.prevY) > 140;

    if (!Array.isArray(c.legs) || c.legs.length !== 6 || jumped) {
      resetLegsAroundBody(mob, c);
      c.prevX = mob.x;
      c.prevY = mob.y;
      return;
    }

    const safeDt = dt > 0 ? Math.min(dt, 0.08) : 0;
    if (safeDt <= 0) return;

    c.t = (c.t || 0) + safeDt;
    const vx = (mob.x - c.prevX) / safeDt;
    const vy = (mob.y - c.prevY) / safeDt;
    c.prevX = mob.x;
    c.prevY = mob.y;
    const velMag = Math.hypot(vx, vy);

    const isDash = mob.state === 'lunge_dash';
    const isAttacking = isDash || mob.state === 'lunge_windup' || mob.state === 'throw_windup';
    const leadX = clamp(vx * (isAttacking ? 0.08 : 0.22), -28 * SCALE, 28 * SCALE);
    const leadY = clamp(vy * (isAttacking ? 0.08 : 0.22), -28 * SCALE, 28 * SCALE);
    const activeGroup = Math.floor(c.t * (isDash ? 9.5 : 4.8)) % 2;
    const maxStepping = isDash ? 3 : (isAttacking ? 1 : 2);
    let steppingCount = c.legs.filter((l) => l.stepT < 1).length;

    for (const leg of c.legs) {
      const mount = localToWorld(mob, leg.ax, leg.ay);
      const maxReach = (leg.l1 + leg.l2) * 0.95;

      const footDist = Math.hypot(leg.footX - mount.x, leg.footY - mount.y);
      if (!isFinite(footDist) || footDist > maxReach * 1.65) {
        const raw = localToWorld(mob, leg.rx, leg.ry);
        const idealInit = clampFootToLand(mob, raw.x, raw.y);
        leg.footX = leg.startX = leg.goalX = idealInit.x;
        leg.footY = leg.startY = leg.goalY = idealInit.y;
        leg.stepT = 1;
        leg.lift = 0;
        continue;
      }

      const idealRaw = localToWorld(mob, leg.rx + leadX * 0.15, leg.ry + leadY * 0.15);
      idealRaw.x += leadX * 0.85;
      idealRaw.y += leadY * 0.85;
      const ideal = clampFootToLand(mob, idealRaw.x, idealRaw.y);

      const localFoot = worldToLocal(mob, leg.footX, leg.footY);
      const sideLimit = 16 * SCALE;
      const wrongSide = (leg.side < 0 && localFoot.y > -sideLimit) || (leg.side > 0 && localFoot.y < sideLimit);
      const drift = dist(ideal.x, ideal.y, leg.footX, leg.footY);
      const threshold = (isDash ? 34 : (isAttacking ? 64 : 38)) * SCALE;

      if (
        leg.stepT >= 1 &&
        steppingCount < maxStepping &&
        (wrongSide || footDist > maxReach * 1.05 || (drift > threshold && (leg.group === activeGroup || drift > threshold * 1.45)))
      ) {
        leg.stepT = 0;
        leg.startX = leg.footX;
        leg.startY = leg.footY;
        leg.goalX = ideal.x;
        leg.goalY = ideal.y;
        steppingCount++;
      }

      if (leg.stepT < 1) {
        const stepSpeed = isDash ? 14.5 : (velMag > 160 ? 10.5 : 7.4);
        leg.stepT = Math.min(1, leg.stepT + safeDt * stepSpeed);
        const t = leg.stepT;
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        leg.footX = lerp(leg.startX, leg.goalX, ease);
        leg.footY = lerp(leg.startY, leg.goalY, ease);
        leg.lift = Math.sin(t * Math.PI) * 18 * SCALE;
        if (leg.stepT >= 1) {
          leg.lift = 0;
          if (typeof burstAt === 'function' && Math.random() < 0.35) {
            burstAt(leg.footX, leg.footY + 3, '#5e964b', 2, 34, 0.25);
          }
        }
      }
    }
  }

  function drawLeg(ctx, mob, leg, hurt, toX, toY) {
    const mount = localToWorld(mob, leg.ax, leg.ay);
    const mountY = mount.y - 10 * SCALE;
    const maxReach = (leg.l1 + leg.l2) * 0.95;

    let footX = leg.footX;
    let footY = leg.footY;
    const dx = footX - mount.x;
    const dy = footY - mountY;
    const d = Math.hypot(dx, dy);
    if (d > maxReach && d > 0.001) {
      footX = mount.x + (dx / d) * maxReach;
      footY = mountY + (dy / d) * maxReach;
    }

    const drawFootY = footY - leg.lift;
    const knee = solveKnee(mount.x, mountY, footX, drawFootY, leg.l1, leg.l2, leg.side, mob.angle || 0);

    const mx = toX(mount.x), my = toY(mountY);
    const kx = toX(knee.x), ky = toY(knee.y);
    const fx = toX(footX), fy = toY(drawFootY);

    ctx.fillStyle = 'rgba(10, 16, 13, 0.32)';
    ctx.beginPath();
    ctx.ellipse(toX(footX + 4 * SCALE), toY(footY + 3 * SCALE), 11 * SCALE, 5 * SCALE, 0, 0, TAU);
    ctx.fill();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#141a18';
    ctx.lineWidth = 13 * SCALE;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(kx, ky);
    ctx.lineTo(fx, fy);
    ctx.stroke();

    ctx.strokeStyle = hurt ? '#fda4af' : '#4f5d5e';
    ctx.lineWidth = 9 * SCALE;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(kx, ky);
    ctx.stroke();

    ctx.strokeStyle = hurt ? '#fb7185' : '#3a4546';
    ctx.lineWidth = 7.5 * SCALE;
    ctx.beginPath();
    ctx.moveTo(kx, ky);
    ctx.lineTo(fx, fy);
    ctx.stroke();

    ctx.fillStyle = hurt ? '#fecdd3' : '#586767';
    ctx.strokeStyle = '#121816';
    ctx.lineWidth = 1.6 * SCALE;
    ctx.beginPath();
    ctx.arc(kx, ky, 7.5 * SCALE, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#488446';
    ctx.beginPath();
    ctx.arc(kx - 1.5 * SCALE, ky - 2 * SCALE, 3.6 * SCALE, 0, TAU);
    ctx.fill();
  }

  function drawMossStalker(ctx, mob, X, Y) {
    const c = mob.custom || {};
    const hurt = mob.hitFlash > 0;
    const toX = (wx) => X + (wx - mob.x);
    const toY = (wy) => Y + (wy - mob.y);
    const lift = (mob.state === 'lunge_windup' ? 12 : (mob.state === 'throw_windup' ? 16 : 0)) * SCALE;

    ctx.fillStyle = 'rgba(9, 15, 12, 0.45)';
    ctx.beginPath();
    ctx.ellipse(X + 12 * SCALE, Y + 12 * SCALE, 72 * SCALE, 38 * SCALE, (mob.angle || 0) * 0.3, 0, TAU);
    ctx.fill();

    const legs = Array.isArray(c.legs) ? [...c.legs].sort((a, b) => a.footY - b.footY) : [];
    for (const leg of legs) drawLeg(ctx, mob, leg, hurt, toX, toY);

    const jawL = localToWorld(mob, 38 * SCALE, -14 * SCALE);
    const jawR = localToWorld(mob, 38 * SCALE, 14 * SCALE);
    const snap = mob.state === 'lunge_windup' ? 0.35 : 0;
    for (const [j, side] of [[jawL, -1], [jawR, 1]]) {
      ctx.save();
      ctx.translate(toX(j.x), toY(j.y) - 14 * SCALE - lift);
      ctx.rotate((mob.angle || 0) + side * (0.45 + snap));
      ctx.fillStyle = '#333d3e';
      ctx.beginPath();
      ctx.moveTo(0, -6 * SCALE);
      ctx.lineTo(28 * SCALE, side * 3 * SCALE);
      ctx.lineTo(4 * SCALE, 7 * SCALE);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#121816';
      ctx.lineWidth = 1.6 * SCALE;
      ctx.stroke();
      ctx.restore();
    }

    const segs = [
      { ox: -38 * SCALE, oy: 0, rx: 24 * SCALE, ry: 19 * SCALE, z: 15 * SCALE, sd: 301, spikes: 2 },
      { ox: -12 * SCALE, oy: 0, rx: 30 * SCALE, ry: 25 * SCALE, z: 19 * SCALE, sd: 202, spikes: 4 },
      { ox: 20 * SCALE, oy: 0, rx: 22 * SCALE, ry: 17 * SCALE, z: 16 * SCALE, sd: 101, spikes: 2 }
    ];
    for (const s of segs) {
      const p = localToWorld(mob, s.ox, s.oy);
      drawMossPlate(ctx, {
        x: toX(p.x), y: toY(p.y), rx: s.rx, ry: s.ry, rot: mob.angle || 0,
        sd: s.sd, moss: 0.92, flash: hurt ? 0.85 : 0, zLift: s.z + lift, spikes: s.spikes
      });
    }

    const head = localToWorld(mob, 34 * SCALE, 0);
    const perpX = -Math.sin(mob.angle || 0);
    const perpY = Math.cos(mob.angle || 0);
    for (const side of [-1, 1]) {
      ctx.fillStyle = mob.state === 'lunge_windup' ? '#ff9c38' : (mob.state === 'throw_windup' ? '#ffe052' : '#b6ff6e');
      ctx.beginPath();
      ctx.arc(toX(head.x) + perpX * side * 8 * SCALE, toY(head.y) - 16 * SCALE - lift + perpY * side * 6 * SCALE, 3.5 * SCALE, 0, TAU);
      ctx.fill();
    }

    if (mob.hp < mob.maxHp) {
      const bw = 82 * SCALE, bh = 6, bx = X - bw / 2, by = Y - 76 * SCALE;
      ctx.fillStyle = 'rgba(10, 16, 13, 0.78)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#75cb68';
      ctx.fillRect(bx + 1, by + 1, (bw - 2) * clamp(mob.hp / mob.maxHp, 0, 1), bh - 2);
    }
  }

  function stepWorldEffects(dt, isHost) {
    for (let i = boulders.length - 1; i >= 0; i--) {
      const b = boulders[i];
      b.age += dt;
      b.rot += b.vRot * dt;
      const u = clamp(b.age / b.flight, 0, 1);
      b.x = lerp(b.sx, b.tx, u);
      b.y = lerp(b.sy, b.ty, u);
      b.z = Math.sin(u * Math.PI) * 145 + (1 - u) * 20;
      if (b.age >= b.flight) {
        if (isHost && !b.fromNet) {
          applyBoulderImpact(b.id, b.tx, b.ty, b.sd, false);
          ES.pushEvent({ e: 'ms_boulder_impact', bid: b.id, x: Math.round(b.tx), y: Math.round(b.ty), sd: b.sd });
        } else {
          boulders.splice(i, 1);
        }
      }
    }

    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      d.life -= dt;
      if (d.life <= 0) { debris.splice(i, 1); continue; }
      if (!d.settled) {
        d.vz -= 540 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        d.rot += d.vRot * dt;
        if (d.z <= 0) {
          d.z = 0;
          d.bounces++;
          if (d.kind === 'stone' && d.bounces < 2 && Math.abs(d.vz) > 55) {
            d.vz = -d.vz * 0.36;
            d.vx *= 0.58;
            d.vy *= 0.58;
            d.vRot *= 0.6;
          } else {
            d.settled = true;
            d.vx = 0; d.vy = 0; d.vz = 0;
          }
        }
      }
    }

    for (let i = craters.length - 1; i >= 0; i--) {
      craters[i].life -= dt;
      if (craters[i].life <= 0) craters.splice(i, 1);
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life -= dt;
      const t = 1 - Math.max(0, sw.life / sw.maxLife);
      sw.r = lerp(14, sw.maxR, t);
      sw.alpha = (1 - t) * 0.9;
      if (sw.life <= 0) shockwaves.splice(i, 1);
    }
  }

  function drawCraters(ctx, isl, toX, toY) {
    if (!ctx || !craters.length) return;
    const useX = typeof toX === 'function' ? toX : (v) => (typeof sx === 'function' ? sx(v) : v);
    const useY = typeof toY === 'function' ? toY : (v) => (typeof sy === 'function' ? sy(v) : v);
    const ip = isl && ES && typeof ES.getIslandPos === 'function' ? ES.getIslandPos(isl) : null;
    const maxR = isl ? (isl.r || 180) + 140 : Infinity;

    for (const cr of craters) {
      if (ip && dist(ip.x, ip.y, cr.x, cr.y) > maxR) continue;
      const a = clamp(cr.life / cr.maxLife, 0, 1);
      const cx = useX(cr.x), cy = useY(cr.y);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = `rgba(74, 59, 43, ${(a * 0.55).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, cr.r * 1.08, cr.r * 0.74, 0, 0, TAU);
      ctx.fill();

      const gr = ctx.createRadialGradient(0, 0, 4, 0, 0, cr.r * 0.85);
      gr.addColorStop(0, `rgba(24, 21, 18, ${(a * 0.72).toFixed(3)})`);
      gr.addColorStop(0.65, `rgba(52, 46, 36, ${(a * 0.55).toFixed(3)})`);
      gr.addColorStop(1, `rgba(68, 128, 62, ${(a * 0.35).toFixed(3)})`);
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.ellipse(0, 0, cr.r * 0.9, cr.r * 0.62, 0, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = `rgba(22, 19, 16, ${(a * 0.75).toFixed(3)})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * TAU + hs(cr.sd, i) * 0.4;
        const len = cr.r * (0.75 + hs(cr.sd, i + 17) * 0.45);
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 8, Math.sin(ang) * 5);
        ctx.lineTo(Math.cos(ang + 0.12) * len * 0.55, Math.sin(ang + 0.12) * len * 0.38);
        ctx.lineTo(Math.cos(ang - 0.1) * len, Math.sin(ang - 0.1) * len * 0.68);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawOverlayEffects(ctx) {
    const toX = (v) => (typeof sx === 'function' ? sx(v) : v);
    const toY = (v) => (typeof sy === 'function' ? sy(v) : v);

    for (const d of debris) {
      const a = clamp(d.life / d.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      if (d.z > 1) {
        ctx.fillStyle = 'rgba(10, 15, 12, 0.28)';
        ctx.beginPath();
        ctx.ellipse(toX(d.x + 3), toY(d.y + 2), d.r * 0.85, d.r * 0.45, 0, 0, TAU);
        ctx.fill();
      }
      ctx.translate(toX(d.x), toY(d.y) - d.z);
      ctx.rotate(d.rot);
      if (d.kind === 'stone') {
        polyRock(ctx, d.r, d.r * 0.72, d.sd, 6, 0.32);
        ctx.fillStyle = d.col;
        ctx.fill();
        ctx.strokeStyle = '#141a18';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (d.kind === 'moss') {
        ctx.fillStyle = d.col;
        ctx.beginPath();
        ctx.ellipse(0, 0, d.r * 1.15, d.r * 0.62, 0, 0, TAU);
        ctx.fill();
      } else {
        ctx.fillStyle = d.col;
        ctx.beginPath();
        ctx.roundRect(-d.r * 0.7, -d.r * 0.5, d.r * 1.4, d.r, 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const mob of ES.mobs) {
      if (!mob || mob.dead || mob.type !== 'moss_stalker' || mob.state !== 'throw_windup') continue;
      const c = mob.custom || {};
      const prog = clamp(1 - (mob.stateTimer || 0) / TUNE.throwWindup, 0, 1);
      const tx = toX(c.aimX || mob.x), ty = toY(c.aimY || mob.y);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 198, 72, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.ellipse(tx, ty, TUNE.throwRadius, TUNE.throwRadius * 0.68, 0, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = `rgba(255, 152, 56, ${(0.12 + prog * 0.25).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(tx, ty, TUNE.throwRadius * prog, TUNE.throwRadius * 0.68 * prog, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    for (const sw of shockwaves) {
      ctx.strokeStyle = `rgba(155, 240, 122, ${sw.alpha.toFixed(3)})`;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.ellipse(toX(sw.x), toY(sw.y) + 6, sw.r, sw.r * 0.65, 0, 0, TAU);
      ctx.stroke();
    }

    for (const b of boulders) {
      ctx.fillStyle = 'rgba(9, 15, 12, 0.36)';
      ctx.beginPath();
      ctx.ellipse(toX(b.x + 6), toY(b.y + 6), 14 * SCALE, 8 * SCALE, 0, 0, TAU);
      ctx.fill();
      drawMossPlate(ctx, {
        x: toX(b.x), y: toY(b.y), rx: 19 * SCALE, ry: 15 * SCALE, rot: b.rot,
        sd: b.sd, moss: 0.85, zLift: b.z, spikes: 1
      });
    }
  }

  window.RaftMossStalker = { drawCraters };

  ES.registerType('moss_stalker', {
    hp: TUNE.hp,
    armor: TUNE.armor,
    radius: TUNE.radius,
    detectRange: TUNE.detectRange,
    loseRange: TUNE.loseRange,
    touchDamage: 16,
    animate: animateMossStalker,
    draw: drawMossStalker,
    populate(isl, spawnMob, h) {
      if (!isl || (isl.r || 180) < 160) return;
      if (isl.bio === 'snow' || isl.bio === 'lava' || isl.bio === 'volcanic') return;
      const spot = h.rand(0, TAU);
      const r = (isl.r || 180) * 0.28;
      const ip = ES.getIslandPos(isl);
      const lx = Math.cos(spot) * r;
      const ly = Math.sin(spot) * r * 0.82;
      if (!isLandPoint(isl, ip.x + lx, ip.y + ly, 42)) return;
      spawnMob('moss_stalker', isl, lx, ly);
    },
    create() {
      return {
        t: rand(0, 10),
        prevX: null, prevY: null,
        throwCd: 2.0,
        lungeCd: 1.5,
        dashVx: 0, dashVy: 0,
        aimX: 0, aimY: 0,
        patrolAngle: rand(-Math.PI, Math.PI),
        legs: null
      };
    },
    serialize(mob) {
      const c = mob.custom || {};
      return {
        aimX: Math.round(c.aimX || mob.x),
        aimY: Math.round(c.aimY || mob.y)
      };
    },
    applySnap(mob, snap) {
      const c = mob.custom || (mob.custom = {});
      if (typeof snap.aimX === 'number') c.aimX = snap.aimX;
      if (typeof snap.aimY === 'number') c.aimY = snap.aimY;
    },
    globalUpdate(dt, ctx) {
      stepWorldEffects(dt, ctx.isHost);
      if (!ctx.isHost) return;
      for (const p of getPlayersSafe()) {
        const pid = p && p.id != null ? p.id : 'me';
        const st = slowByPlayer.get(pid);
        if (!st) continue;
        if (!p || p.dead || p.eaten) { slowByPlayer.delete(pid); continue; }
        st.left -= dt;
        if (st.left <= 0) { slowByPlayer.delete(pid); continue; }
        if (typeof p.vx === 'number') p.vx *= Math.max(0.55, 1 - dt * 1.3);
        if (typeof p.vy === 'number') p.vy *= Math.max(0.55, 1 - dt * 1.3);
      }
    },
    update(mob, dt, def) {
      const isl = ES.findIslandById(mob.islandId);
      if (!isl) { mob.dead = true; return; }
      const c = mob.custom;
      const ip = ES.getIslandPos(isl);
      mob.x = ip.x + mob.lx;
      mob.y = ip.y + mob.ly;

      const prevLx = mob.lx;
      const prevLy = mob.ly;

      c.throwCd = Math.max(0, (c.throwCd || 0) - dt);
      c.lungeCd = Math.max(0, (c.lungeCd || 0) - dt);
      mob.stateTimer -= dt;

      const found = nearestPlayerOnIsland(mob, isl, def.loseRange);
      const target = found ? found.player : null;
      const d = found ? found.dist : Infinity;
      const reachable = !!target && ES.playerSurface(target) !== 'water';
      const toPlayer = target ? Math.atan2(target.y - mob.y, target.x - mob.x) : mob.angle;

      let diff = normAngle(toPlayer - mob.angle);
      const turningHard = Math.abs(diff) > 0.65;

      if (mob.state === 'idle') {
        if (reachable && d <= def.detectRange) { mob.state = 'chase'; mob.stateTimer = 3.5; return; }
        if (mob.stateTimer <= 0) {
          c.patrolAngle = rand(-Math.PI, Math.PI);
          mob.state = 'patrol';
          mob.stateTimer = rand(1.6, 2.8);
        }
      } else if (mob.state === 'patrol') {
        if (reachable && d <= def.detectRange) { mob.state = 'chase'; return; }
        const moved = ES.moveMob(mob, isl, Math.cos(c.patrolAngle), Math.sin(c.patrolAngle), TUNE.patrolSpeed, dt, { turnRate: 2.35 });
        if (!moved || mob.stateTimer <= 0) { mob.state = 'idle'; mob.stateTimer = rand(1.0, 1.8); }
      } else if (mob.state === 'chase') {
        if (!reachable || d > def.loseRange) { mob.state = 'idle'; mob.stateTimer = 1.1; return; }
        mob.angle = stepAngle(mob.angle, toPlayer, 2.35 * dt);

        if (d <= TUNE.lungeRange && c.lungeCd <= 0) {
          mob.state = 'lunge_windup';
          mob.stateTimer = TUNE.lungeWindup;
          c.dashVx = Math.cos(mob.angle) * TUNE.lungeSpeed;
          c.dashVy = Math.sin(mob.angle) * TUNE.lungeSpeed;
          playStalkerSfx('golem_windup', 0.9, mob.x, mob.y, true);
          return;
        }
        if (d >= TUNE.throwMinRange && d <= TUNE.throwMaxRange && c.throwCd <= 0) {
          mob.state = 'throw_windup';
          mob.stateTimer = TUNE.throwWindup;
          c.aimX = target.x;
          c.aimY = target.y;
          playStalkerSfx('golem_windup', 0.85, mob.x, mob.y, true);
          return;
        }

        const turnFactor = turningHard ? 0.18 : Math.max(0.45, 1 - Math.abs(diff) * 0.35);
        ES.moveMob(mob, isl, Math.cos(toPlayer), Math.sin(toPlayer), TUNE.chaseSpeed * turnFactor, dt, { turnRate: 2.35 });
      } else if (mob.state === 'lunge_windup') {
        mob.angle = stepAngle(mob.angle, toPlayer, 1.1 * dt);
        if (mob.stateTimer <= 0) {
          mob.state = 'lunge_dash';
          mob.stateTimer = TUNE.lungeDuration;
          c.lungeCd = TUNE.lungeCd;
          c.dashVx = Math.cos(mob.angle) * TUNE.lungeSpeed;
          c.dashVy = Math.sin(mob.angle) * TUNE.lungeSpeed;
          if (typeof shake === 'number') shake = Math.max(shake, 8);
          spawnLungeWave(mob.x, mob.y + 6, mob.id, false);
          ES.pushEvent({ e: 'ms_wave', x: Math.round(mob.x), y: Math.round(mob.y + 6), ownerId: mob.id });
        }
      } else if (mob.state === 'lunge_dash') {
        ES.moveMob(mob, isl, c.dashVx, c.dashVy, TUNE.lungeSpeed, dt, { turnRate: 0, repelNeighbors: false });
        if (mob.stateTimer <= 0) { mob.state = 'chase'; mob.stateTimer = 1.5; }
      } else if (mob.state === 'throw_windup') {
        mob.angle = stepAngle(mob.angle, toPlayer, 1.4 * dt);
        if (mob.stateTimer <= 0) {
          const origin = localToWorld(mob, 26 * SCALE, 0);
          const flight = clamp(dist(origin.x, origin.y, c.aimX, c.aimY) / 420, 0.55, 1.35);
          const bid = ++boulderSeq;
          const sd = Math.floor(rand(1, 9999));
          c.throwCd = TUNE.throwCd;
          spawnBoulder({ id: bid, sx: origin.x, sy: origin.y, tx: c.aimX, ty: c.aimY, flight, z: 18, sd }, false);
          ES.pushEvent({
            e: 'ms_boulder', bid,
            sx: Math.round(origin.x), sy: Math.round(origin.y),
            tx: Math.round(c.aimX), ty: Math.round(c.aimY),
            flight: +flight.toFixed(2), sd
          });
          mob.state = 'chase';
          mob.stateTimer = 1.5;
        }
      }

      const nextX = ip.x + mob.lx;
      const nextY = ip.y + mob.ly;
      if (!isBodyOnLand(mob, isl, nextX, nextY)) {
        mob.lx = prevLx;
        mob.ly = prevLy;
        mob.x = ip.x + prevLx;
        mob.y = ip.y + prevLy;
        if (mob.state === 'lunge_dash') {
          mob.state = 'chase';
          mob.stateTimer = 1.0;
        } else if (mob.state === 'patrol') {
          c.patrolAngle = normAngle(c.patrolAngle + Math.PI * 0.75);
        }
      }
    },
    onDeath(mob, attacker) {
      ES.giveLoot([{ k: 'stone', n: 4 }, { k: 'rope', n: 2 }], attacker);
      this.onDeathVisual(mob);
    },
    onDeathVisual(mob) {
      playStalkerSfx('golem_slam', 1.0, mob.x, mob.y, false);
      if (typeof burstAt === 'function') {
        burstAt(mob.x, mob.y - 10, '#78be5e', 22, 160, 0.7);
        burstAt(mob.x, mob.y - 10, '#4e3c2b', 12, 110, 0.65);
      }
      if (typeof toast === 'function') toast('🌿 Моховой паук-страж повержен!');
    }
  });

  const prevApplyEvent = ES.applyEvent;
  ES.applyEvent = function (ev) {
    if (ev && ev._mob) {
      if (ev.e === 'ms_wave') { spawnLungeWave(ev.x, ev.y, ev.ownerId, true); return true; }
      if (ev.e === 'ms_boulder') {
        spawnBoulder({ id: ev.bid, sx: ev.sx, sy: ev.sy, tx: ev.tx, ty: ev.ty, flight: ev.flight || 0.8, z: 18, sd: ev.sd || 77 }, true);
        return true;
      }
      if (ev.e === 'ms_boulder_impact') { applyBoulderImpact(ev.bid, ev.x, ev.y, ev.sd || 77, true); return true; }
    }
    return prevApplyEvent ? prevApplyEvent.apply(this, arguments) : false;
  };

  const prevOverlay = window.drawOverlay;
  if (typeof prevOverlay === 'function' && !prevOverlay._mossStalkerFx) {
    let drawing = false;
    const wrapped = function () {
      const res = prevOverlay.apply(this, arguments);
      if (!drawing && typeof g !== 'undefined' && g) {
        drawing = true;
        try { drawOverlayEffects(g); } catch (_) {}
        drawing = false;
      }
      return res;
    };
    wrapped._mossStalkerFx = true;
    window.drawOverlay = wrapped;
  }
})();