(function () {
  'use strict';

  const ES = window.EnemySystem;
  if (!ES || typeof ES.registerType !== 'function') return;

  const { rand, clamp, dist, normAngle, stepAngle, lerp } = ES.utils;
  const TAU = Math.PI * 2;

  const trails = [];
  const pools = [];
  const craters = [];
  const globs = [];
  const lines = [];
  let globSeq = 0;

  function makeCrater(x, y, r, scorchOnly) {
    const lobes = 14;
    const seedA = x * 0.05;
    const seedB = y * 0.04;
    const poly = Array.from({ length: lobes }, (_, i) => {
      const a = (i / lobes) * TAU;
      const j = 0.72 + Math.sin(i * 2.7 + seedA) * 0.18 + Math.cos(i * 4.3 - seedB) * 0.12;
      return [Math.cos(a) * r * j, Math.sin(a) * r * 0.78 * j];
    });
    const soot = Array.from({ length: 13 }, (_, i) => {
      const a = (i / 13) * TAU + ((i * 1.17) % 0.6);
      const d = r * (0.68 + ((i * 37) % 100) / 160);
      return {
        x: Math.cos(a) * d,
        y: Math.sin(a) * d * 0.78,
        rx: 2.2 + (i % 4) * 1.35,
        ry: 1.4 + ((i + 1) % 3) * 0.9,
        rot: a * 0.5,
        alpha: 0.45 + (i % 5) * 0.1
      };
    });
    return {
      x, y, r, poly, soot, scorchOnly: !!scorchOnly,
      life: scorchOnly ? 3.2 : 5.4,
      maxLife: scorchOnly ? 3.2 : 5.4,
      shimmerPhase: (seedA + seedB) % TAU
    };
  }

  function applyGlobImpact(gid, ix, iy, wall) {
    const idx = globs.findIndex((item) => item && item.id === gid);
    if (idx !== -1) globs.splice(idx, 1);
    playSfxPos('pool', null, wall ? 0.65 : 0.9, ix, iy, false);
    craters.push(makeCrater(ix, iy, wall ? 34 : 52, !!wall));
    if (!wall) {
      pools.push({ x: ix, y: iy, r: 50, life: 5.2, maxLife: 5.2, tickCd: 0.25 });
    }
    if (typeof burstAt === 'function') {
      burstAt(ix, iy, '#fb923c', wall ? 10 : 16, wall ? 110 : 150, 0.45);
      burstAt(ix, iy, '#241816', 7, 70, 0.65);
    }
  }

  function playSfxPos(name, kind, vol, x, y, relay) {
    if (typeof sfxAt === 'function') sfxAt(name, kind, vol, x, y, 'magma_slug', !!relay);
    else if (typeof sfx === 'function') sfx(name, kind, vol);
  }

  function getPlayersSafe() {
    if (typeof allP === 'function') {
      const list = allP();
      if (Array.isArray(list) && list.length) return list.filter(Boolean);
    }
    return typeof ME !== 'undefined' && ME ? [ME] : [];
  }

  function nearestPlayerOnIsland(mob, isl, maxRange) {
    let best = null, bestD = Infinity;
    const ip = ES.getIslandPos(isl);
    const islRadius = (isl.r || 180) + 95;
    for (const p of getPlayersSafe()) {
      if (!p || p.dead || p.eaten) continue;
      const onIsl = dist(ip.x, ip.y, p.x, p.y) <= islRadius ||
        ES.isPointOnLand(isl, p.x, p.y, -48) ||
        (typeof islandAt === 'function' && islandAt(p.x, p.y) === isl);
      if (!onIsl) continue;
      const d = dist(mob.x, mob.y, p.x, p.y);
      if (d <= maxRange && d < bestD) { bestD = d; best = p; }
    }
    return best ? { player: best, dist: bestD } : null;
  }

  function drawSlugTrails(ctx, isl, sxFn, syFn) {
    if (!ctx || !trails.length || !isl) return;
    const key = String(ES.islandKey ? ES.islandKey(isl) : isl.id);
    const ip = ES.getIslandPos ? ES.getIslandPos(isl) : { x: isl.wx != null && typeof travel === 'number' ? isl.wx - travel : isl.x, y: isl.y };
    const toX = typeof sxFn === 'function' ? sxFn : (v) => v;
    const toY = typeof syFn === 'function' ? syFn : (v) => v;

    for (const tr of trails) {
      if (tr.islandId !== key) continue;
      const t = clamp(tr.life / tr.maxLife, 0, 1);
      if (t <= 0.01) continue;
      const px = toX(ip.x + tr.lx);
      const py = toY(ip.y + tr.ly) + 6;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(tr.angle || 0);

      ctx.fillStyle = `rgba(16,10,9,${(t * 0.78).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, tr.r * 1.25, tr.r * 0.62, 0, 0, TAU);
      ctx.fill();

      if (t > 0.35) {
        const ember = ((t - 0.35) / 0.65) * 0.28;
        ctx.fillStyle = `rgba(249,115,22,${ember.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, tr.r * 0.65, tr.r * 0.26, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawMagmaSlug(ctx, mob, X, Y) {
    const c = mob.custom;
    const hurt = mob.hitFlash > 0;
    const sq = c.squash || 0;
    const heat = clamp(c.crustHeat || 0.25, 0, 1);
    const rx = 31 * (1 + sq * 0.42);
    const ry = 21 * (1 - sq * 0.34);

    ctx.save();
    ctx.translate(X, Y);

    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath(); ctx.ellipse(0, 11, rx * 1.08, ry * 0.65, 0, 0, TAU); ctx.fill();

    const dir = c.moveDir || 1;
    const pts = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * TAU;
      const tailPull = Math.max(0, -Math.cos(a - mob.angle)) * (0.14 + Math.abs(sq) * 0.18);
      const ripple = Math.sin(a * 3 - (c.stride || 0) * dir) * 0.06 + Math.sin(a * 5 + (c.t || 0) * 3.1) * 0.03;
      pts.push([Math.cos(a) * rx * (1 + ripple + tailPull), Math.sin(a) * ry * (1 + ripple + tailPull) - 5]);
    }

    const grad = ctx.createRadialGradient(-rx * 0.25, -ry * 0.7, 5, 0, -4, rx * 1.25);
    if (hurt) { grad.addColorStop(0, '#fff1f2'); grad.addColorStop(0.45, '#fb7185'); grad.addColorStop(1, '#7f1d1d'); }
    else { grad.addColorStop(0, '#fef08a'); grad.addColorStop(0.32, '#f97316'); grad.addColorStop(0.72, '#9a3412'); grad.addColorStop(1, '#26110d'); }
    ctx.fillStyle = grad; ctx.strokeStyle = '#190b09'; ctx.lineWidth = 2.6;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.save(); ctx.clip();
    for (const cell of (c.cells || [])) {
      const p = 0.5 + 0.5 * Math.sin((c.t || 0) * 3.4 + cell.phase);
      ctx.fillStyle = `rgba(254,240,138,${0.14 + p * 0.22 + heat * 0.15})`;
      ctx.beginPath(); ctx.ellipse(cell.ox + Math.cos((c.t || 0) + cell.phase) * 2.5, cell.oy - 5 + Math.sin((c.t || 0) * 1.3 + cell.phase) * 2, cell.r * (0.85 + p * 0.25), cell.r * 0.62, 0.3, 0, TAU); ctx.fill();
    }
    const gap = heat * 5;
    ctx.fillStyle = hurt ? '#9f1239' : '#2a1816';
    ctx.beginPath(); ctx.ellipse(-7 - gap, -13, 12, 6.5, -0.25, 0, TAU); ctx.ellipse(9 + gap * 0.6, -11, 9.5, 5.5, 0.35, 0, TAU); ctx.fill();
    ctx.restore();

    const ex = Math.cos(mob.angle) * 13, ey = Math.sin(mob.angle) * 8 - 10;
    const px = -Math.sin(mob.angle) * 8.5, py = Math.cos(mob.angle) * 5.5;
    for (const s of [-1, 1]) {
      const gx = ex + px * s, gy = ey + py * s;
      ctx.strokeStyle = '#3b1510'; ctx.lineWidth = 4.2;
      ctx.beginPath(); ctx.moveTo(gx * 0.55, gy * 0.55 + 4); ctx.lineTo(gx, gy); ctx.stroke();
      ctx.fillStyle = '#fef9c3'; ctx.beginPath(); ctx.arc(gx, gy, 3.6, 0, TAU); ctx.fill();
    }

    if (mob.state === 'spit_windup') {
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.arc(Math.cos(mob.angle) * 22, Math.sin(mob.angle) * 14 - 8, 5 + (1 - clamp(mob.stateTimer / 0.72, 0, 1)) * 11, 0, TAU); ctx.fill();
    }
    ctx.restore();

    if (mob.hp < mob.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(X - 18, Y - 42, 36, 4);
      ctx.fillStyle = '#fb923c'; ctx.fillRect(X - 18, Y - 42, 36 * clamp(mob.hp / mob.maxHp, 0, 1), 4);
    }
  }

  ES.registerType('magma_slug', {
    hp: 210,
    radius: 23,
    detectRange: 270,
    loseRange: 390,
    touchDamage: 14,
    draw: drawMagmaSlug,
    populate(isl, spawnMob, h) {
      if ((isl.r || 180) < 120) return;
      const ip = ES.getIslandPos(isl);
      const a = h.rand(0, TAU);
      const lx = Math.cos(a) * (isl.r || 180) * 0.35;
      const ly = Math.sin(a) * (isl.r || 180) * 0.3;
      if (!ES.isPointOnLand(isl, ip.x + lx, ip.y + ly, 16)) return;
      spawnMob('magma_slug', isl, lx, ly);
    },
    create() {
      return {
        t: rand(0, 9), stride: 0, stepHalf: 0, moveDir: 1, squash: 0, crustHeat: 0.25,
        aimX: 0, aimY: 0, dashVx: 0, dashVy: 0, spitCd: 2.4, lungeCd: 3.8, trailCd: 0,
        cells: Array.from({ length: 5 }, (_, i) => ({ ox: rand(-14, 14), oy: rand(-9, 9), r: rand(4.5, 9), phase: i * 1.3 }))
      };
    },
    globalUpdate(dt) {
      for (let i = trails.length - 1; i >= 0; i--) { trails[i].life -= dt; if (trails[i].life <= 0) trails.splice(i, 1); }
      for (let i = lines.length - 1; i >= 0; i--) { lines[i].life -= dt; if (lines[i].life <= 0) lines.splice(i, 1); }
      const RI = window.RaftIslands;
      for (let i = globs.length - 1; i >= 0; i--) {
        const g0 = globs[i];
        g0.age += dt;
        const prog = clamp(g0.age / g0.flight, 0, 1);
        g0.x = lerp(g0.sx, g0.tx, prog); g0.y = lerp(g0.sy, g0.ty, prog);
        g0.z = Math.sin(prog * Math.PI) * 78 + (1 - prog) * 18;
        const wall = (prog > 0.18 && RI && typeof RI.projectileHit === 'function')
          ? RI.projectileHit(g0.x, g0.y, g0.r || 10, { z: g0.z, checkHeights: true })
          : null;
        if (prog >= 1 || wall) {
          const ix = wall ? g0.x - (g0.tx - g0.sx) * 0.04 : g0.x;
          const iy = wall ? g0.y - (g0.ty - g0.sy) * 0.04 : g0.y;
          if (ES.isHost()) {
            applyGlobImpact(g0.id, ix, iy, !!wall);
            ES.pushEvent({ e: 'ms_glob_impact', gid: g0.id, x: Math.round(ix), y: Math.round(iy), wall: !!wall });
            const blastR = wall ? 34 : 54;
            for (const p of getPlayersSafe()) {
              if (!p || p.dead || p.eaten) continue;
              if (dist(p.x, p.y, ix, iy) <= blastR + 9) ES.hurtPlayer(16, ix, iy, '🌋 Лужа лавы слизня!', p);
            }
          } else if (wall) {
            applyGlobImpact(g0.id, ix, iy, true);
          } else {
            globs.splice(i, 1);
          }
        }
      }
      for (let i = craters.length - 1; i >= 0; i--) {
        craters[i].life -= dt;
        if (craters[i].life <= 0) craters.splice(i, 1);
      }
      for (let i = pools.length - 1; i >= 0; i--) {
        const lp = pools[i];
        lp.life -= dt; lp.tickCd -= dt;
        if (ES.isHost() && lp.tickCd <= 0) {
          for (const p of getPlayersSafe()) {
            if (!p || p.dead || p.eaten) continue;
            if (dist(p.x, p.y, lp.x, lp.y) <= lp.r) {
              lp.tickCd = 0.65;
              ES.hurtPlayer(7, lp.x, lp.y, '🔥 Ожог от лужи лавы!', p);
            }
          }
        }
        if (lp.life <= 0) pools.splice(i, 1);
      }
    },
    animate(mob, dt) {
      const c = mob.custom;
      c.t = (c.t || 0) + dt;
      const dx = mob.x - (c.px ?? mob.x), dy = mob.y - (c.py ?? mob.y);
      c.px = mob.x; c.py = mob.y;
      const sp = Math.hypot(dx, dy) / Math.max(0.001, dt);
      if (sp > 2.5) {
        const moveAng = Math.atan2(dy, dx);
        const dir = Math.abs(dx) > 0.05 ? Math.sign(dx) : (Math.cos(normAngle(moveAng - mob.angle)) >= 0 ? 1 : -1);
        c.moveDir = dir;
        c.stride += dt * clamp(sp * 0.09, 2.2, 6.2) * dir;
        const half = Math.floor(c.stride / Math.PI);
        if (half !== c.stepHalf) {
          c.stepHalf = half;
          if (ES.isHost()) playSfxPos('slug_step', null, 0.65, mob.x, mob.y, true);
        }
        c.trailCd = (c.trailCd || 0) - dt;
        if (c.trailCd <= 0) {
          c.trailCd = 0.14;
          trails.push({
            islandId: String(mob.islandId),
            lx: mob.lx,
            ly: mob.ly,
            x: mob.x,
            y: mob.y,
            angle: moveAng,
            r: 15,
            life: 4.5,
            maxLife: 4.5
          });
        }
      }
      if (mob.state === 'chase') c.squash = lerp(c.squash || 0, Math.sin(c.stride || 0) * 0.16, clamp(dt * 10, 0, 1));
    },
    update(mob, dt, def) {
      const isl = ES.findIslandById(mob.islandId);
      if (!isl) { mob.dead = true; return; }
      const c = mob.custom;
      const ip = ES.getIslandPos(isl);
      mob.x = ip.x + mob.lx; mob.y = ip.y + mob.ly;
      c.spitCd = Math.max(0, (c.spitCd || 0) - dt);
      c.lungeCd = Math.max(0, (c.lungeCd || 0) - dt);
      mob.stateTimer -= dt;

      const enraged = mob.hp <= mob.maxHp * 0.45;
      const mult = enraged ? 1.25 : 1;
      const found = nearestPlayerOnIsland(mob, isl, def.loseRange);
      const target = found ? found.player : null;
      const d = found ? found.dist : Infinity;
      const near = !!target && ES.playerSurface(target) !== 'water';
      const toPlayer = target ? Math.atan2(target.y - mob.y, target.x - mob.x) : mob.angle;

      if (mob.state === 'idle' || mob.state === 'patrol') {
        if (near && d <= def.detectRange) { mob.state = 'chase'; mob.stateTimer = 3; return; }
        if (mob.stateTimer <= 0) {
          const a = rand(-Math.PI, Math.PI), rr = (isl.r || 180) * rand(0.2, 0.6);
          mob.targetLx = Math.cos(a) * rr; mob.targetLy = Math.sin(a) * rr * 0.82;
          mob.state = 'patrol'; mob.stateTimer = rand(1.4, 2.5);
        }
        if (mob.state === 'patrol') {
          const ang = Math.atan2(ip.y + mob.targetLy - mob.y, ip.x + mob.targetLx - mob.x);
          ES.moveMob(mob, isl, Math.cos(ang), Math.sin(ang), 38, dt, { shoreMargin: 12, turnRate: 3.5 });
        }
      } else if (mob.state === 'chase') {
        if (!near) { mob.state = 'idle'; mob.stateTimer = 0.8; return; }
        mob.angle = stepAngle(mob.angle, toPlayer, 3.6 * dt);
        if (d < 126 && c.lungeCd <= 0) {
          c.lungeCd = enraged ? 2.6 : 3.8;
          c.dashVx = Math.cos(toPlayer) * 320; c.dashVy = Math.sin(toPlayer) * 320;
          lines.push({ x: mob.x, y: mob.y, x2: mob.x + Math.cos(toPlayer) * 140, y2: mob.y + Math.sin(toPlayer) * 140, life: 0.55, maxLife: 0.55 });
          ES.pushEvent({ e: 'ms_line', x: Math.round(mob.x), y: Math.round(mob.y), a: +toPlayer.toFixed(3) });
          mob.state = 'lunge_windup'; mob.stateTimer = 0.55;
        } else if (d >= 120 && c.spitCd <= 0) {
          c.spitCd = enraged ? 2.6 : 3.9;
          c.aimX = target.x; c.aimY = target.y;
          playSfxPos('spit', null, 0.85, mob.x, mob.y, true);
          mob.state = 'spit_windup'; mob.stateTimer = 0.72;
        } else {
          ES.moveMob(mob, isl, Math.cos(toPlayer), Math.sin(toPlayer), 62 * mult, dt, { shoreMargin: 12, turnRate: 3.6 });
        }
      } else if (mob.state === 'spit_windup') {
        if (target) { c.aimX = lerp(c.aimX, target.x, clamp(dt * 4.2, 0, 1)); c.aimY = lerp(c.aimY, target.y, clamp(dt * 4.2, 0, 1)); }
        c.squash = lerp(c.squash || 0, -0.45, clamp(dt * 7, 0, 1));
        c.crustHeat = lerp(c.crustHeat || 0.25, 1, clamp(dt * 5, 0, 1));
        if (mob.stateTimer <= 0) {
          const flight = clamp(dist(mob.x, mob.y, c.aimX, c.aimY) / 390, 0.45, 1.05);
          const gid = ++globSeq;
          globs.push({ id: gid, x: mob.x, y: mob.y, sx: mob.x, sy: mob.y, tx: c.aimX, ty: c.aimY, age: 0, flight, z: 22, r: 10 });
          ES.pushEvent({ e: 'ms_glob', gid, sx: Math.round(mob.x), sy: Math.round(mob.y), tx: Math.round(c.aimX), ty: Math.round(c.aimY), flight: +flight.toFixed(2) });
          c.squash = 0.55; mob.state = 'spit_release'; mob.stateTimer = 0.25;
        }
      } else if (mob.state === 'spit_release') {
        c.squash = lerp(c.squash || 0, 0, clamp(dt * 7, 0, 1));
        c.crustHeat = lerp(c.crustHeat || 0.25, 0.3, clamp(dt * 2, 0, 1));
        if (mob.stateTimer <= 0) mob.state = 'chase';
      } else if (mob.state === 'lunge_windup') {
        c.squash = lerp(c.squash || 0, -0.5, clamp(dt * 9, 0, 1));
        if (mob.stateTimer <= 0) { playSfxPos('lunge', null, 0.9, mob.x, mob.y, true); mob.state = 'lunge_dash'; mob.stateTimer = 0.34; }
      } else if (mob.state === 'lunge_dash') {
        c.squash = lerp(c.squash || 0, 0.45, clamp(dt * 12, 0, 1));
        ES.moveMob(mob, isl, c.dashVx, c.dashVy, 320 * mult, dt, { shoreMargin: 12, turnRate: 0 });
        if (mob.stateTimer <= 0) mob.state = 'chase';
      }
    },
    onDeath(mob, attacker) {
      ES.giveLoot([{ k: 'rope', n: 2 }], attacker);
      this.onDeathVisual(mob);
    },
    onDeathVisual(mob) {
      if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#f97316', 18, 110, 0.55);
      if (typeof toast === 'function') toast('🌋 Лавовый слизень повержен! +2 Верёвки');
    }
  });

  window.RaftMagmaSlug = Object.assign(window.RaftMagmaSlug || {}, {
    drawTrails: drawSlugTrails
  });

  const _applyEvent = ES.applyEvent;
  ES.applyEvent = function (ev) {
    if (ev && ev._mob) {
      if (ev.e === 'ms_line') { lines.push({ x: ev.x, y: ev.y, x2: ev.x + Math.cos(ev.a) * 140, y2: ev.y + Math.sin(ev.a) * 140, life: 0.55, maxLife: 0.55 }); return true; }
      if (ev.e === 'ms_glob') { globs.push({ id: ev.gid, x: ev.sx, y: ev.sy, sx: ev.sx, sy: ev.sy, tx: ev.tx, ty: ev.ty, age: 0, flight: ev.flight || 0.7, z: 22, r: 10 }); playSfxPos('spit', null, 0.85, ev.sx, ev.sy, false); return true; }
      if (ev.e === 'ms_glob_impact') { applyGlobImpact(ev.gid, ev.x, ev.y, !!ev.wall); return true; }
    }
    return _applyEvent ? _applyEvent.apply(this, arguments) : false;
  };

  const _drawOverlay = window.drawOverlay;
  if (typeof _drawOverlay === 'function') {
    window.drawOverlay = function () {
      const res = _drawOverlay.apply(this, arguments);
      if (typeof g === 'undefined' || !g || typeof sx !== 'function' || typeof sy !== 'function') return res;
      for (const cr of craters) {
        const t = clamp(cr.life / cr.maxLife, 0, 1);
        const fade = clamp(t * 1.4, 0, 1);
        const cx = sx(cr.x), cy = sy(cr.y);
        g.save();
        g.translate(cx, cy);
        g.fillStyle = `rgba(22,14,12,${(fade * 0.78).toFixed(3)})`;
        g.beginPath();
        cr.poly.forEach(([px, py], idx) => (idx ? g.lineTo(px, py) : g.moveTo(px, py)));
        g.closePath();
        g.fill();
        g.strokeStyle = `rgba(68,34,22,${(fade * 0.65).toFixed(3)})`;
        g.lineWidth = 2.2;
        g.stroke();
        for (const s of cr.soot) {
          g.save();
          g.translate(s.x, s.y);
          g.rotate(s.rot);
          g.fillStyle = `rgba(14,11,10,${(fade * s.alpha).toFixed(3)})`;
          g.beginPath();
          g.ellipse(0, 0, s.rx, s.ry, 0, 0, TAU);
          g.fill();
          g.restore();
        }
        if (!cr.scorchOnly && t > 0.25) {
          const glowA = ((t - 0.25) / 0.75) * 0.45;
          const rg = g.createRadialGradient(0, 0, 2, 0, 0, cr.r * 0.62);
          rg.addColorStop(0, `rgba(254,240,138,${glowA.toFixed(3)})`);
          rg.addColorStop(0.6, `rgba(249,115,22,${(glowA * 0.7).toFixed(3)})`);
          rg.addColorStop(1, 'rgba(127,29,29,0)');
          g.fillStyle = rg;
          g.beginPath();
          g.ellipse(0, 0, cr.r * 0.62, cr.r * 0.46, 0, 0, TAU);
          g.fill();
        }
        if (t > 0.15) {
          const heatA = clamp(t, 0, 1) * 0.22;
          const nowP = performance.now();
          const drift = ((nowP * 0.025 + cr.shimmerPhase * 40) % 26);
          for (let k = 0; k < 3; k++) {
            const waveY = -6 - ((drift + k * 9) % 28);
            const waveX = Math.sin(nowP * 0.006 + cr.shimmerPhase + k * 1.7) * 5;
            const a = heatA * (1 - Math.abs(waveY) / 34);
            g.strokeStyle = `rgba(255,214,170,${a.toFixed(3)})`;
            g.lineWidth = 3.2;
            g.beginPath();
            g.moveTo(waveX - cr.r * 0.55, waveY);
            g.quadraticCurveTo(waveX, waveY - 3.5, waveX + cr.r * 0.55, waveY + 1);
            g.stroke();
          }
        }
        g.restore();
      }
      for (const lp of pools) {
        const a = clamp(lp.life / 1.2, 0, 1) * 0.85;
        const lg = g.createRadialGradient(sx(lp.x), sy(lp.y), 4, sx(lp.x), sy(lp.y), lp.r);
        lg.addColorStop(0, `rgba(254,240,138,${a})`); lg.addColorStop(0.55, `rgba(249,115,22,${a})`); lg.addColorStop(1, 'rgba(153,27,27,0)');
        g.fillStyle = lg; g.beginPath(); g.ellipse(sx(lp.x), sy(lp.y), lp.r, lp.r * 0.82, 0, 0, TAU); g.fill();
      }
      for (const ln of lines) {
        g.save(); g.strokeStyle = 'rgba(253,224,71,0.75)'; g.lineWidth = 2.5; g.setLineDash([9, 6]);
        g.beginPath(); g.moveTo(sx(ln.x), sy(ln.y)); g.lineTo(sx(ln.x2), sy(ln.y2)); g.stroke(); g.restore();
      }
      for (const g0 of globs) {
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(sx(g0.x), sy(g0.y) + 4, g0.r, g0.r * 0.65, 0, 0, TAU); g.fill();
        g.fillStyle = '#fb923c'; g.beginPath(); g.arc(sx(g0.x), sy(g0.y) - g0.z, g0.r, 0, TAU); g.fill();
      }
      return res;
    };
  }
})();