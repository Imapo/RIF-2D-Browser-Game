(function () {
  'use strict';

  const ES = window.EnemySystem;
  if (!ES || typeof ES.registerType !== 'function') return;

  const { rand, clamp, dist, normAngle, stepAngle } = ES.utils;
  const TAU = Math.PI * 2;

  const SC_LEGS = [];
  [
    [[5, 4], [12, 12], [17, 17]],
    [[2, 4.5], [4, 15], [7, 22]],
    [[-1, 4.5], [-6, 15], [-9, 23]],
    [[-4, 4], [-14, 13], [-21, 20]]
  ].forEach((p, i) => {
    for (const side of [-1, 1]) {
      SC_LEGS.push({
        i, side,
        group: (i + (side > 0 ? 1 : 0)) % 2,
        p: p.map(([x, y]) => ({ x, y: y * side }))
      });
    }
  });

  const bolts = [];
  const waves = [];
  const telegraphs = [];
  const footPrints = [];
  const burnByPlayer = new Map();
  let boltSeq = 0;

  function isFiniteNum(v) {
    return typeof v === 'number' && isFinite(v);
  }

  function findNearestIsland(wx, wy, maxExtra = 160) {
    if (typeof islands === 'undefined' || !Array.isArray(islands)) return null;
    let best = null, bestD = Infinity;
    for (const isl of islands) {
      if (!isl) continue;
      const ip = ES.getIslandPos(isl);
      const d = dist(wx, wy, ip.x, ip.y);
      const limit = (isl.r || 180) + maxExtra;
      if (d <= limit && d < bestD) { bestD = d; best = isl; }
    }
    return best;
  }

  function resolveIslandSafe(islId, wx, wy) {
    if (islId != null && typeof ES.findIslandById === 'function') {
      const byId = ES.findIslandById(islId);
      if (byId) return byId;
    }
    if (isFiniteNum(wx) && isFiniteNum(wy)) return findNearestIsland(wx, wy);
    return null;
  }

  function resolveWorldPos(item) {
    const isl = resolveIslandSafe(item.islId, item.x, item.y);
    if (isl && isFiniteNum(item.lx) && isFiniteNum(item.ly)) {
      const ip = ES.getIslandPos(isl);
      return { x: ip.x + item.lx, y: ip.y + item.ly };
    }
    return { x: item.x, y: item.y };
  }

  function withWorldTransform(ctx, fn) {
    const cw = typeof W === 'number' && isFinite(W) ? W : ctx.canvas.width;
    const ch = typeof H === 'number' && isFinite(H) ? H : ctx.canvas.height;
    const zoom = typeof ZOOM === 'number' && isFinite(ZOOM) ? ZOOM : 1;
    const sh = typeof shake === 'number' && shake > 0 ? shake : 0;
    ctx.save();
    ctx.translate(cw / 2 + (Math.random() - 0.5) * sh, ch / 2 + (Math.random() - 0.5) * sh);
    ctx.scale(zoom, zoom);
    ctx.translate(-cw / 2, -ch / 2);
    try { fn(); } finally { ctx.restore(); }
  }

  function playSfxPos(name, kind, vol, x, y, relay) {
    if (typeof sfxAt === 'function') sfxAt(name, kind, vol, x, y, 'volcano_scorp', !!relay);
    else if (typeof sfx === 'function') sfx(name, kind, vol);
  }

  function scRest(mob, leg) {
    const ca = Math.cos(mob.angle), sa = Math.sin(mob.angle);
    const t = leg.p[2];
    return { x: mob.lx + ca * t.x - sa * t.y, y: mob.ly + (sa * t.x + ca * t.y) * 0.9 };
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

  function drawScorpionPrints(ctx, isl, sxFn, syFn) {
    if (!ctx || !footPrints.length || !isl) return;
    const key = String(ES.islandKey ? ES.islandKey(isl) : isl.id);
    const ip = ES.getIslandPos ? ES.getIslandPos(isl) : { x: isl.wx != null && typeof travel === 'number' ? isl.wx - travel : isl.x, y: isl.y };
    const toX = typeof sxFn === 'function' ? sxFn : (v) => v;
    const toY = typeof syFn === 'function' ? syFn : (v) => v;

    for (const fp of footPrints) {
      if (fp.islandId !== key) continue;
      const t = clamp(fp.life / fp.maxLife, 0, 1);
      if (t <= 0.01) continue;
      const px = toX(ip.x + fp.lx);
      const py = toY(ip.y + fp.ly) + 2;

      ctx.fillStyle = `rgba(20,12,10,${(t * 0.65).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, 3.6, 2.1, fp.angle || 0, 0, TAU);
      ctx.fill();
    }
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
    c.vx = (c.vx || 0) + (((c.px == null ? 0 : mob.lx - c.px) / dt) - (c.vx || 0)) * k;
    c.vy = (c.vy || 0) + (((c.py == null ? 0 : mob.ly - c.py) / dt) - (c.vy || 0)) * k;
    c.px = mob.lx; c.py = mob.ly;
    const goal = (mob.state === 'idle' || mob.state === 'patrol') ? 0 : 1;
    c.raise = (c.raise || 0) + (goal - (c.raise || 0)) * Math.min(1, dt * 8);

    const prevT = c.legs.map((f) => f.t);
    ES.stepFeet(mob, dt, SC_LEGS, scRest);

    let landed = false;
    for (let idx = 0; idx < c.legs.length; idx++) {
      if (prevT[idx] < 1 && c.legs[idx].t >= 1) {
        landed = true;
        if (mob.state !== 'idle') {
          footPrints.push({
            islandId: String(mob.islandId),
            lx: c.legs[idx].x,
            ly: c.legs[idx].y,
            angle: mob.angle,
            life: 2.6,
            maxLife: 2.6
          });
          if (footPrints.length > 420) footPrints.splice(0, footPrints.length - 420);
        }
      }
    }

    if (ES.isHost() && mob.state !== 'idle' && landed) {
      c.stepSoundCd = (c.stepSoundCd || 0) - dt;
      if ((c.stepSoundCd || 0) <= 0) {
        c.stepSoundCd = 0.16;
        playSfxPos('scorp_step', 'rock', 0.55, mob.x, mob.y, true);
      }
    }
  }

  function drawVolcanoScorpion(ctx, mob, X, Y) {
    const c = mob.custom;
    if (!c.legs) animateScorpion(mob, 0);
    const hurt = mob.hitFlash > 0;
    const enraged = mob.hp <= mob.maxHp * 0.45;
    const ca = Math.cos(mob.angle), sa = Math.sin(mob.angle);
    const w = (x, y, h = 0) => ({ x: ca * x - sa * y, y: sa * x + ca * y - h });
    const body = hurt ? '#ff8d7a' : (enraged ? '#471b18' : '#261819');
    const dark = '#11090a';
    const lava = hurt ? '#ffe4e6' : (enraged ? '#ff5500' : '#f97316');
    const core = '#fde047';
    const t = c.t || 0;

    ctx.save();
    ctx.translate(X, Y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const line = (a, b, width, col) => {
      ctx.strokeStyle = col; ctx.lineWidth = width;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    };
    const limb = (a, b, width) => {
      line(a, b, width + 2.2, dark);
      line(a, b, width, body);
      line(a, b, Math.max(1, width * 0.32), lava);
    };
    const oval = (p, rx, ry, col, a = mob.angle) => {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, a, 0, TAU); ctx.fill();
    };

    const glow = ctx.createRadialGradient(0, 2, 2, 0, 2, 30);
    glow.addColorStop(0, `rgba(251, 146, 60, ${enraged ? 0.42 : 0.24})`);
    glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 2, 30, 0, TAU); ctx.fill();

    oval({ x: 0, y: 4 }, 21, 14, 'rgba(0,0,0,0.34)');

    c.legs.forEach((f, n) => {
      const leg = SC_LEGS[n];
      const hip = w(leg.p[0].x, leg.p[0].y, 2.5);
      const foot = { x: f.x - mob.lx, y: f.y - mob.ly - f.h };
      const base = w(leg.p[1].x, leg.p[1].y);
      const rest = w(leg.p[2].x, leg.p[2].y);
      const knee = { x: base.x + (foot.x - rest.x) * 0.5, y: base.y + (foot.y - rest.y) * 0.5 - 7 };
      limb(hip, knee, 2.7);
      limb(knee, foot, 1.7);
    });

    const r = c.raise || 0;
    const grab = mob.state === 'grab' ? Math.sin(clamp(1 - mob.stateTimer / 0.34, 0, 1) * Math.PI) : 0;
    for (const side of [-1, 1]) {
      const sh = w(7, 3 * side, 3.5);
      const el = w(12 + r * 1.5, (12 + r * 2) * side, 5.5 + r * 2);
      const hx = 19 + grab * 7, hy = (9.5 + r * 2 - grab * 5) * side;
      const hand = w(hx, hy, 4.5 + r * 3);
      limb(sh, el, 3.3); limb(el, hand, 3.8);
      oval(hand, 6.4, 4.4, dark); oval(hand, 5.2, 3.4, body);
      const gap = 1.2 + r * 2.4 * (1 - grab);
      for (const o of [-1, 1]) {
        const mid = w(hx + 7, hy + o * (gap + 1.2), 4.5 + r * 3);
        const tip = w(hx + 12, hy + o * gap * 0.35, 4.5 + r * 3);
        line(hand, mid, 2.5, dark); line(mid, tip, 1.7, grab > 0.2 ? core : lava);
      }
    }

    for (let i = 4; i >= 0; i--) {
      const p = w(-10 + i * 3.2, 0, 3.5);
      oval(p, 3.6, 5 + Math.sin((i + 1) * 0.5) * 2, dark);
      oval(p, 2.7, 4 + Math.sin((i + 1) * 0.5) * 2, body);
      oval(p, 1.2, 1.8, lava);
    }
    oval(w(7, 0, 4), 6.2, 5.6, dark); oval(w(7, 0, 4), 5.2, 4.6, body);
    for (const side of [-1, 1]) oval(w(9, side * 1.4, 4.6), 1.3, 1.3, core);

    const wind = mob.state === 'windup' ? clamp(1 - mob.stateTimer / 0.58, 0, 1) : 0;
    const nova = mob.state === 'nova_windup' ? clamp(1 - mob.stateTimer / 0.85, 0, 1) : 0;
    const sting = mob.state === 'sting' ? Math.sin(clamp(1 - mob.stateTimer / 0.22, 0, 1) * Math.PI) : 0;
    const sway = Math.sin(t * (r > 0.5 ? 7.5 : 2.2)) * (1 - sting);
    const calm = [[-14, 0, 4], [-19, 2, 5], [-23, 6, 6], [-24, 11, 7], [-21, 15, 7], [-17, 16, 6]];
    const high = [[-14, 0, 6], [-18, 0, 14], [-17, 0, 22], [-12, 0, 29], [-5, 0, 30], [0, 0, 25]];
    const hit = [[-13, 0, 7], [-12, 0, 16], [-5, 0, 24], [5, 0, 24], [15, 0, 18], [25, 0, 7]];
    const tail = calm.map((q, i) => {
      const u = q.map((v, k) => v + (high[i][k] - v) * r);
      if (wind || nova) { const z = Math.max(wind, nova); u[0] -= z * i * 1.2; u[2] += z * i * 0.65; }
      const v = u.map((n, k) => n + (hit[i][k] - n) * sting);
      return w(v[0], v[1] + sway * i * 0.35, v[2]);
    });
    for (let i = 1; i < tail.length; i++) { limb(tail[i - 1], tail[i], 5.6 - i * 0.45); oval(tail[i], 1.7, 1.7, lava); }
    const end = tail[5], prev = tail[4];
    const a = Math.atan2(end.y - prev.y, end.x - prev.x);
    const bulb = { x: end.x + Math.cos(a) * 3.5, y: end.y + Math.sin(a) * 3.5 };
    oval(bulb, 4.6, 3.4, dark, a); oval(bulb, 3.5, 2.4, (wind || nova) ? core : lava, a);
    line({ x: bulb.x + Math.cos(a) * 3.5, y: bulb.y + Math.sin(a) * 3.5 },
         { x: bulb.x + Math.cos(a + 0.75) * 9, y: bulb.y + Math.sin(a + 0.75) * 9 }, 2.1, core);
    ctx.restore();

    if (mob.hp < mob.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(X - 16, Y - 42, 32, 4);
      ctx.fillStyle = '#f43f5e'; ctx.fillRect(X - 16, Y - 42, 32 * clamp(mob.hp / mob.maxHp, 0, 1), 4);
    }
  }

  function spawnVolleyLocal(x, y, baseA, volleyId, islId) {
    const vid = volleyId != null ? volleyId : ++boltSeq;
    const isl = resolveIslandSafe(islId, x, y);
    const ip = isl ? ES.getIslandPos(isl) : null;
    const key = isl && ES.islandKey ? String(ES.islandKey(isl)) : (islId != null ? String(islId) : null);
    [-0.24, 0, 0.24].forEach((off, idx) => {
      const a = baseA + off;
      const bx = x + Math.cos(a) * 24;
      const by = y + Math.sin(a) * 24;
      bolts.push({
        id: `${vid}_${idx}`,
        islId: key,
        lx: ip ? bx - ip.x : undefined,
        ly: ip ? by - ip.y : undefined,
        x: bx,
        y: by,
        vx: Math.cos(a) * 410,
        vy: Math.sin(a) * 410,
        angle: a,
        life: 1.15,
        r: 6.5,
        dmg: 13
      });
    });
    if (typeof burstAt === 'function') burstAt(x, y - 14, '#fde047', 10, 120, 0.35);
  }

  ES.registerType('volcano_scorpion', {
    hp: 190,
    radius: 18,
    detectRange: 255,
    loseRange: 360,
    stingRange: 56,
    touchDamage: 12,
    animate: animateScorpion,
    draw: drawVolcanoScorpion,
    populate(isl, spawnMob, h) {
      if ((isl.r || 180) < 110) return;
      const ip = ES.getIslandPos(isl);
      const a = h.rand(0, TAU);
      const lx = Math.cos(a) * (isl.r || 180) * 0.42;
      const ly = Math.sin(a) * (isl.r || 180) * 0.35;
      if (!ES.isPointOnLand(isl, ip.x + lx, ip.y + ly, 16)) return;
      if (getPlayersSafe().some((p) => p && !p.dead && dist(ip.x + lx, ip.y + ly, p.x, p.y) < 210)) return;
      spawnMob('volcano_scorpion', isl, lx, ly);
    },
    create() {
      return { legs: null, vx: 0, vy: 0, px: null, py: null, t: rand(0, 9), raise: 0, aim: 0, hits: 0, volleyCd: 2.2, novaCd: 4.5, stepSoundCd: 0 };
    },
    globalUpdate(dt) {
      for (let i = footPrints.length - 1; i >= 0; i--) {
        footPrints[i].life -= dt;
        if (footPrints[i].life <= 0) footPrints.splice(i, 1);
      }
      for (const p of getPlayersSafe()) {
        const pid = p && p.id != null ? p.id : 'me';
        const st = burnByPlayer.get(pid);
        if (!st) continue;
        if (!p || p.dead || p.eaten) { burnByPlayer.delete(pid); continue; }
        st.next -= dt;
        if (st.next <= 0) {
          st.next += 0.9; st.left -= 1;
          if (ES.isHost()) ES.hurtPlayer(4, undefined, undefined, '🔥 Ожог магмы', p);
          if (st.left <= 0) burnByPlayer.delete(pid);
        }
      }
      const RI = window.RaftIslands;
      for (let i = bolts.length - 1; i >= 0; i--) {
        let b = bolts[i];
        const isl = resolveIslandSafe(b.islId, b.x, b.y);
        const ip = isl ? ES.getIslandPos(isl) : null;
        if (ip && isFiniteNum(b.lx) && isFiniteNum(b.ly)) {
          b.lx += b.vx * dt;
          b.ly += b.vy * dt;
          b.x = ip.x + b.lx;
          b.y = ip.y + b.ly;
        } else {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          if (ip) { b.lx = b.x - ip.x; b.ly = b.y - ip.y; }
        }
        b.life -= dt;
        const wall = RI && typeof RI.projectileHit === 'function'
          ? RI.projectileHit(b.x, b.y, b.r || 6.5, { lava: false })
          : null;
        if (wall) {
          if (typeof burstAt === 'function') burstAt(b.x, b.y - 4, '#fb923c', 7, 90, 0.28);
          if (ES.isHost()) {
            ES.pushEvent({ e: 'vsc_bolt_hit', id: b.id, x: Math.round(b.x), y: Math.round(b.y) });
          }
          bolts.splice(i, 1);
          continue;
        }
        if (ES.isHost()) {
          for (const p of getPlayersSafe()) {
            if (!p || p.dead || p.eaten || (p.immune || 0) > 0) continue;
            if (dist(b.x, b.y, p.x, p.y) <= b.r + 9) {
              ES.hurtPlayer(b.dmg, b.x, b.y, '⚡ Игла жала скорпиона!', p);
              ES.pushEvent({ e: 'vsc_bolt_hit', id: b.id, x: Math.round(b.x), y: Math.round(b.y) });
              bolts.splice(i, 1); b = null; break;
            }
          }
        }
        if (b && b.life <= 0) bolts.splice(i, 1);
      }
      for (let i = waves.length - 1; i >= 0; i--) {
        const wv = waves[i];
        wv.life -= dt;
        wv.r = 12 + (wv.maxR - 12) * (1 - clamp(wv.life / wv.maxLife, 0, 1));
        if (wv.life <= 0) waves.splice(i, 1);
      }
      for (let i = telegraphs.length - 1; i >= 0; i--) {
        telegraphs[i].life -= dt;
        if (telegraphs[i].life <= 0) telegraphs.splice(i, 1);
      }
    },
    update(mob, dt, def) {
      const isl = ES.findIslandById(mob.islandId);
      if (!isl) { mob.dead = true; return; }
      const c = mob.custom;
      const ip = ES.getIslandPos(isl);
      const islId = ES.islandKey ? String(ES.islandKey(isl)) : String(mob.islandId);
      mob.x = ip.x + mob.lx; mob.y = ip.y + mob.ly;
      mob.attackCd = Math.max(0, mob.attackCd - dt);
      c.volleyCd = Math.max(0, (c.volleyCd || 0) - dt);
      c.novaCd = Math.max(0, (c.novaCd || 0) - dt);
      mob.stateTimer -= dt;

      const enraged = mob.hp <= mob.maxHp * 0.45;
      const mult = enraged ? 1.2 : 1;
      const found = nearestPlayerOnIsland(mob, isl, def.loseRange);
      const target = found ? found.player : null;
      const d = found ? found.dist : Infinity;
      const near = !!target && ES.playerSurface(target) !== 'water';
      const toPlayer = target ? Math.atan2(target.y - mob.y, target.x - mob.x) : mob.angle;
      const hitReach = def.stingRange + mob.radius + 8;
      const set = (s, t) => { mob.state = s; mob.stateTimer = t; };
      const face = (a, r) => { mob.angle = stepAngle(mob.angle, a, r * dt); };
      const go = (sp, r = 0) => ES.moveMob(mob, isl, Math.cos(mob.angle), Math.sin(mob.angle), sp, dt, { shoreMargin: 10, turnRate: r });

      if (mob.state === 'idle') {
        if (near && d <= def.detectRange) { c.hits = 0; return set('chase', 6); }
        if (mob.stateTimer <= 0) {
          const a = rand(-Math.PI, Math.PI), rr = (isl.r || 180) * rand(0.25, 0.65);
          mob.targetLx = Math.cos(a) * rr; mob.targetLy = Math.sin(a) * rr * 0.82;
          set('patrol', rand(1.6, 3));
        }
      } else if (mob.state === 'patrol') {
        if (near && d <= def.detectRange) { c.hits = 0; return set('chase', 6); }
        face(Math.atan2(ip.y + mob.targetLy - mob.y, ip.x + mob.targetLx - mob.x), 4.5);
        if (!go(40 * mult) || mob.stateTimer <= 0 || dist(mob.lx, mob.ly, mob.targetLx, mob.targetLy) < 8) set('idle', rand(1.2, 2.4));
      } else if (mob.state === 'chase') {
        if (!near) return set('idle', 0.8);
        if (enraged && d <= 128 && c.novaCd <= 0) {
          c.novaCd = 5.4;
          telegraphs.push({ islId, lx: mob.lx, ly: mob.ly, x: mob.x, y: mob.y, r: 128, life: 0.85, maxLife: 0.85 });
          ES.pushEvent({ e: 'vsc_nova_tg', islId, lx: Math.round(mob.lx * 10) / 10, ly: Math.round(mob.ly * 10) / 10, x: Math.round(mob.x), y: Math.round(mob.y), r: 128 });
          return set('nova_windup', 0.85);
        }
        if (d <= hitReach) {
          face(toPlayer, 7.5);
          if (mob.attackCd > 0) return;
          c.aim = toPlayer;
          playSfxPos('claw', null, 0.85, mob.x, mob.y, true);
          return set('grab', 0.34);
        }
        if (d > 115 && c.volleyCd <= 0) {
          c.aim = toPlayer; c.volleyCd = enraged ? 2.4 : 3.6;
          playSfxPos('volley', null, 0.8, mob.x, mob.y, true);
          return set('windup', 0.58);
        }
        if (!ES.moveMob(mob, isl, Math.cos(toPlayer), Math.sin(toPlayer), 86 * mult, dt, { shoreMargin: 10, turnRate: 7.5 })) face(toPlayer, 7.5);
      } else if (mob.state === 'grab') {
        face(toPlayer, 6);
        if (mob.stateTimer <= 0) {
          c.hits = (c.hits || 0) + 1; mob.attackCd = 0.55;
          if (target && ES.playerSurface(target) !== 'water' && dist(mob.x, mob.y, target.x, target.y) <= hitReach + 6) {
            ES.hurtPlayer(14, mob.x, mob.y, '🦂 Клешни лавового скорпиона!', target);
          }
          set('chase', 6);
        }
      } else if (mob.state === 'windup') {
        face(c.aim || toPlayer, 9);
        if (mob.stateTimer <= 0) {
          const baseA = c.aim || toPlayer;
          const vid = ++boltSeq;
          spawnVolleyLocal(mob.x, mob.y, baseA, vid, islId);
          ES.pushEvent({ e: 'vsc_volley', islId, vid, x: Math.round(mob.x), y: Math.round(mob.y), a: +baseA.toFixed(3) });
          set('sting', 0.24);
        }
      } else if (mob.state === 'sting') {
        go(92);
        if (mob.stateTimer <= 0) set('chase', 6);
      } else if (mob.state === 'nova_windup') {
        if (mob.stateTimer <= 0) {
          playSfxPos('nova', null, 1.0, mob.x, mob.y, true);
          waves.push({ islId, lx: mob.lx, ly: mob.ly, x: mob.x, y: mob.y, r: 12, maxR: 132, life: 0.45, maxLife: 0.45 });
          ES.pushEvent({ e: 'vsc_nova', islId, lx: Math.round(mob.lx * 10) / 10, ly: Math.round(mob.ly * 10) / 10, x: Math.round(mob.x), y: Math.round(mob.y) });
          for (const p of getPlayersSafe()) {
            if (!p || p.dead || p.eaten) continue;
            if (dist(mob.x, mob.y, p.x, p.y) <= 132) {
              ES.hurtPlayer(24, mob.x, mob.y, '🌋 Магматическая волна скорпиона!', p);
              burnByPlayer.set(p.id != null ? p.id : 'me', { left: 3, next: 0.9 });
            }
          }
          set('chase', 6);
        }
      }
    },
    onDeath(mob, attacker) {
      ES.giveLoot([{ k: 'rope', n: 2 }], attacker);
      this.onDeathVisual(mob);
    },
    onDeathVisual(mob) {
      if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#fb923c', 18, 120, 0.55);
      if (typeof toast === 'function') toast('🦂 Лавовый скорпион повержен! +2 Верёвки');
    }
  });

  window.RaftVolcanoScorpion = Object.assign(window.RaftVolcanoScorpion || {}, {
    drawPrints: drawScorpionPrints
  });

  const _applyEvent = ES.applyEvent;
  ES.applyEvent = function (ev) {
    if (ev && ev._mob) {
      if (ev.e === 'vsc_volley') {
        spawnVolleyLocal(ev.x, ev.y, ev.a, ev.vid, ev.islId);
        playSfxPos('volley', null, 0.8, ev.x, ev.y, false);
        return true;
      }
      if (ev.e === 'vsc_bolt_hit') {
        const idx = bolts.findIndex((b) => b && b.id === ev.id);
        if (idx !== -1) bolts.splice(idx, 1);
        if (typeof burstAt === 'function') burstAt(ev.x, ev.y - 4, '#fb923c', 7, 90, 0.28);
        return true;
      }
      if (ev.e === 'vsc_nova_tg') {
        const isl = resolveIslandSafe(ev.islId, ev.x, ev.y);
        const ip = isl ? ES.getIslandPos(isl) : null;
        telegraphs.push({
          islId: ev.islId,
          lx: isFiniteNum(ev.lx) ? ev.lx : (ip ? ev.x - ip.x : undefined),
          ly: isFiniteNum(ev.ly) ? ev.ly : (ip ? ev.y - ip.y : undefined),
          x: ev.x, y: ev.y, r: ev.r || 128, life: 0.85, maxLife: 0.85
        });
        return true;
      }
      if (ev.e === 'vsc_nova') {
        const isl = resolveIslandSafe(ev.islId, ev.x, ev.y);
        const ip = isl ? ES.getIslandPos(isl) : null;
        waves.push({
          islId: ev.islId,
          lx: isFiniteNum(ev.lx) ? ev.lx : (ip ? ev.x - ip.x : undefined),
          ly: isFiniteNum(ev.ly) ? ev.ly : (ip ? ev.y - ip.y : undefined),
          x: ev.x, y: ev.y, r: 12, maxR: 132, life: 0.45, maxLife: 0.45
        });
        playSfxPos('nova', null, 1.0, ev.x, ev.y, false);
        return true;
      }
    }
    return _applyEvent ? _applyEvent.apply(this, arguments) : false;
  };

  const _drawOverlay = window.drawOverlay;
  if (typeof _drawOverlay === 'function') {
    window.drawOverlay = function () {
      const res = _drawOverlay.apply(this, arguments);
      if (typeof g === 'undefined' || !g || typeof sx !== 'function' || typeof sy !== 'function') return res;
      withWorldTransform(g, () => {
        for (const tg of telegraphs) {
          const p = resolveWorldPos(tg);
          g.save(); g.strokeStyle = 'rgba(253,224,71,0.75)'; g.lineWidth = 2.5; g.setLineDash([9, 6]);
          g.beginPath(); g.arc(sx(p.x), sy(p.y), tg.r, 0, TAU); g.stroke(); g.restore();
        }
        for (const wv of waves) {
          const p = resolveWorldPos(wv);
          g.strokeStyle = `rgba(251,146,60,${clamp(wv.life / wv.maxLife, 0, 1) * 0.9})`; g.lineWidth = 5;
          g.beginPath(); g.arc(sx(p.x), sy(p.y), wv.r, 0, TAU); g.stroke();
        }
        for (const b of bolts) {
          const p = resolveWorldPos(b);
          g.save(); g.translate(sx(p.x), sy(p.y)); g.rotate(b.angle); g.fillStyle = '#fde047';
          g.beginPath(); g.moveTo(12, 0); g.lineTo(-8, -4.5); g.lineTo(-4, 0); g.lineTo(-8, 4.5); g.closePath(); g.fill(); g.restore();
        }
      });
      return res;
    };
  }
})();