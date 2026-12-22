(function () {
  'use strict';

  const ES = window.EnemySystem;
  if (!ES || typeof ES.registerType !== 'function') return;

  const { rand, clamp, dist, lerp } = ES.utils;
  const TAU = Math.PI * 2;

  const rings = [];
  const shrapnel = [];
  const splatters = [];
  const trails = [];
  let globSeq = 0;
  let fxSeq = 0;
  const seenFxSeq = new Set();
  const shrapnelHitByPlayer = new Map();

  function isHostSafe() {
    return typeof ES.isHost === 'function' ? !!ES.isHost() : true;
  }

  function isFiniteNum(v) {
    return typeof v === 'number' && isFinite(v);
  }

  function rememberSeq(key) {
    if (!key) return false;
    if (seenFxSeq.has(key)) return true;
    seenFxSeq.add(key);
    if (seenFxSeq.size > 256) {
      const first = seenFxSeq.values().next().value;
      seenFxSeq.delete(first);
    }
    return false;
  }

  function pushEventSafe(ev) {
    if (!ev || !isHostSafe()) return;
    const fseq = `${Date.now()}_${++fxSeq}`;
    rememberSeq(fseq);
    const payload = Object.assign({ fseq }, ev);
    if (typeof ES.pushEvent === 'function') {
      ES.pushEvent(payload);
      return;
    }
    if (typeof ES.emitEvent === 'function') {
      ES.emitEvent(payload);
      return;
    }
    if (typeof ES.broadcastEvent === 'function') {
      ES.broadcastEvent(payload);
    }
  }

  function playSfxPos(name, vol, x, y, relay) {
    if (typeof sfxAt === 'function') sfxAt(name, null, vol, x, y, 'ice_slug', !!relay);
    else if (typeof sfx === 'function') sfx(name, null, vol);
  }

  function playIceSfx(name, fallback, vol, x, y, relay) {
    const s = (typeof AC !== 'undefined' && name) ? name : fallback;
    playSfxPos(s || fallback, vol, x, y, relay);
  }

  function getPlayersSafe() {
    if (typeof allP === 'function') {
      const list = allP();
      if (Array.isArray(list) && list.length) return list.filter(Boolean);
    }
    return typeof ME !== 'undefined' && ME ? [ME] : [];
  }

  function playerKey(p) {
    if (!p) return null;
    if (p.id != null) return String(p.id);
    if (typeof ME !== 'undefined' && ME && p === ME) return ME.id != null ? String(ME.id) : 'me';
    return null;
  }

  function findNearestIsland(wx, wy, maxExtra = 160) {
    if (typeof islands === 'undefined' || !Array.isArray(islands)) return null;
    let best = null;
    let bestD = Infinity;
    for (const isl of islands) {
      if (!isl) continue;
      const ip = ES.getIslandPos(isl);
      const d = dist(wx, wy, ip.x, ip.y);
      const limit = (isl.r || 180) + maxExtra;
      if (d <= limit && d < bestD) {
        bestD = d;
        best = isl;
      }
    }
    return best;
  }

  function resolveIslandSafe(islId, wx, wy) {
    if (islId != null) {
      const byId = ES.findIslandById(islId);
      if (byId) return byId;
    }
    if (isFiniteNum(wx) && isFiniteNum(wy)) {
      return findNearestIsland(wx, wy);
    }
    return null;
  }

  function localToWorld(islId, lx, ly, fx = 0, fy = 0) {
    const isl = resolveIslandSafe(islId, fx, fy);
    if (!isl || !isFiniteNum(lx) || !isFiniteNum(ly)) {
      return { x: fx, y: fy, isl: null };
    }
    const ip = ES.getIslandPos(isl);
    return { x: ip.x + lx, y: ip.y + ly, isl };
  }

  function clampToIslandLocal(isl, ip, wx, wy, rad) {
    const clamped = typeof ES.resolveMobCollisions === 'function'
      ? ES.resolveMobCollisions(isl, wx, wy, rad || 20)
      : { x: wx, y: wy };
    return {
      x: clamped.x,
      y: clamped.y,
      lx: clamped.x - ip.x,
      ly: clamped.y - ip.y
    };
  }

  function spawnTrail(isl, ip, wx, wy, z, r, enraged, isSlam) {
    const islId = isl ? ES.islandKey(isl) : null;
    trails.push({
      islId,
      lx: isl && ip ? wx - ip.x : null,
      ly: isl && ip ? wy - ip.y : null,
      x: wx,
      y: wy,
      z: z || 0,
      r: r || (isSlam ? 9 : 6),
      enraged: !!enraged,
      life: isSlam ? 0.34 : 0.24,
      maxLife: isSlam ? 0.34 : 0.24
    });
  }

  function spawnShrapnel(mob, enraged) {
    const count = Math.round(enraged ? rand(11, 14) : rand(8, 10));
    const maxR = enraged ? 148 : 118;
    const isl = resolveIslandSafe(mob.islandId, mob.x, mob.y);
    const ip = isl ? ES.getIslandPos(isl) : { x: 0, y: 0 };
    const islId = isl ? ES.islandKey(isl) : (mob.islandId != null ? String(mob.islandId) : null);
    const baseLx = isl ? mob.x - ip.x : mob.lx;
    const baseLy = isl ? mob.y - ip.y : mob.ly;
    const list = [];

    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + rand(-0.2, 0.2);
      const d = rand(56, maxR);
      const rawX = mob.x + Math.cos(a) * d;
      const rawY = mob.y + Math.sin(a) * d * 0.85;
      const res = isl
        ? clampToIslandLocal(isl, ip, rawX, rawY, 10)
        : { x: rawX, y: rawY, lx: rawX, ly: rawY };

      const slx = baseLx;
      const sly = baseLy;
      const tlx = isl ? res.lx : res.x;
      const tly = isl ? res.ly : res.y;
      const gid = ++globSeq;

      const item = {
        id: gid,
        islId,
        sx: mob.x, sy: mob.y,
        tx: res.x, ty: res.y,
        slx, sly, tlx, tly,
        x: mob.x, y: mob.y,
        age: 0,
        flight: rand(0.32, 0.52),
        z: 10,
        r: rand(5.2, 8.6),
        dmg: Math.round(enraged ? rand(7, 11) : rand(5, 9)),
        rot: rand(0, TAU),
        enraged: !!enraged
      };
      shrapnel.push(item);
      list.push({
        gid: item.id,
        islId,
        sx: Math.round(item.sx),
        sy: Math.round(item.sy),
        tx: Math.round(item.tx),
        ty: Math.round(item.ty),
        slx: isFiniteNum(slx) ? Math.round(slx * 10) / 10 : 0,
        sly: isFiniteNum(sly) ? Math.round(sly * 10) / 10 : 0,
        tlx: isFiniteNum(tlx) ? Math.round(tlx * 10) / 10 : 0,
        tly: isFiniteNum(tly) ? Math.round(tly * 10) / 10 : 0,
        flight: +item.flight.toFixed(2),
        r: +item.r.toFixed(1),
        dmg: item.dmg,
        rot: +item.rot.toFixed(2),
        enraged: item.enraged
      });
    }
    return list;
  }

  function drawIceCrystal(ctx, x, y, r, rot, enraged) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = enraged ? '#67e8f9' : '#bae6fd';
    ctx.strokeStyle = '#0c4a6e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.25);
    ctx.lineTo(r * 0.85, -r * 0.1);
    ctx.lineTo(r * 0.35, r * 1.05);
    ctx.lineTo(-r * 0.7, r * 0.8);
    ctx.lineTo(-r * 0.85, -r * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.05);
    ctx.lineTo(r * 0.28, -r * 0.15);
    ctx.lineTo(-r * 0.28, r * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawIceSlug(ctx, mob, X, Y) {
    const c = mob.custom || {};
    const hurt = mob.hitFlash > 0;
    const enraged = mob.hp <= mob.maxHp * 0.5;
    const sq = c.squash || 0;
    const z = c.z || 0;

    const isl = resolveIslandSafe(mob.islandId, mob.x, mob.y);
    const ip = isl ? ES.getIslandPos(isl) : null;
    const targetWorldX = ip && isFiniteNum(c.tlx) ? ip.x + c.tlx : c.tx;
    const targetWorldY = ip && isFiniteNum(c.tly) ? ip.y + c.tly : c.ty;

    if (mob.state === 'hop_move' && typeof sx === 'function' && typeof sy === 'function' && isFiniteNum(targetWorldX)) {
      ctx.save();
      ctx.translate(sx(targetWorldX), sy(targetWorldY));
      ctx.strokeStyle = enraged ? 'rgba(103, 232, 249, 0.45)' : 'rgba(186, 230, 253, 0.34)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 12, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    if ((mob.state === 'slam_windup' || mob.state === 'slam_hop') && typeof sx === 'function' && typeof sy === 'function' && isFiniteNum(targetWorldX)) {
      const blastR = enraged ? 92 : 74;
      const windupDur = enraged ? 0.38 : 0.52;
      const prog = mob.state === 'slam_windup' ? clamp(1 - mob.stateTimer / windupDur, 0, 1) : 1;
      const pulse = 0.5 + 0.5 * Math.sin((c.t || 0) * 20);

      ctx.save();
      ctx.translate(sx(targetWorldX), sy(targetWorldY));
      ctx.strokeStyle = enraged
        ? `rgba(34, 211, 238, ${0.65 + pulse * 0.3})`
        : `rgba(125, 211, 252, ${0.58 + pulse * 0.32})`;
      ctx.fillStyle = enraged
        ? `rgba(8, 145, 178, ${0.18 + prog * 0.18})`
        : `rgba(14, 116, 144, ${0.14 + prog * 0.16})`;
      ctx.lineWidth = 2.8;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.ellipse(0, 0, blastR, blastR * 0.78, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      const inner = blastR * (1 - prog * 0.7);
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, inner, inner * 0.78, 0, 0, TAU);
      ctx.stroke();

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + (c.t || 0) * (enraged ? 1.8 : 0.9);
        const px = Math.cos(a) * (blastR * 0.92);
        const py = Math.sin(a) * (blastR * 0.78 * 0.92);
        ctx.fillStyle = 'rgba(224, 242, 254, 0.75)';
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    const rx = 25 * (1 - sq * 0.28);
    const ry = 21 * (1 + sq * 0.36);

    ctx.save();
    ctx.translate(X, Y);

    const shadowScale = clamp(1 - z / 165, 0.32, 1);
    ctx.fillStyle = `rgba(12, 74, 110, ${0.38 * shadowScale})`;
    ctx.beginPath();
    ctx.ellipse(0, 9, rx * 0.98 * shadowScale, ry * 0.44 * shadowScale, 0, 0, TAU);
    ctx.fill();

    ctx.translate(0, -z);

    // Ледяные кристаллы-шипы на спине
    const spikes = enraged ? 7 : 4;
    for (let i = 0; i < spikes; i++) {
      const a = -Math.PI * 0.88 + (i / Math.max(1, spikes - 1)) * Math.PI * 0.76;
      const bx = Math.cos(a) * (rx * 0.78);
      const by = Math.sin(a) * (ry * 0.24) + 3;
      const h = enraged ? 15 : 10;
      ctx.fillStyle = hurt ? '#fda4af' : (enraged ? '#a5f3fc' : '#e0f2fe');
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx - 4.5, by);
      ctx.lineTo(bx + Math.cos(a) * (h * 0.75), by - h);
      ctx.lineTo(bx + 4.5, by);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Полупрозрачное ледяное тело
    const grad = ctx.createRadialGradient(-rx * 0.3, -ry * 0.78, 3, 0, -4, rx * 1.2);
    if (hurt) {
      grad.addColorStop(0, '#ffe4e6');
      grad.addColorStop(0.5, '#fb7185');
      grad.addColorStop(1, '#881337');
    } else if (enraged) {
      grad.addColorStop(0, '#ecfeff');
      grad.addColorStop(0.45, '#22d3ee');
      grad.addColorStop(0.82, '#0284c7');
      grad.addColorStop(1, '#082f49');
    } else {
      grad.addColorStop(0, '#f0f9ff');
      grad.addColorStop(0.48, '#7dd3fc');
      grad.addColorStop(0.85, '#0369a1');
      grad.addColorStop(1, '#0c4a6e');
    }

    ctx.fillStyle = grad;
    ctx.strokeStyle = hurt ? '#881337' : '#082f49';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-rx, 6);
    ctx.bezierCurveTo(-rx * 1.06, -ry * 1.18, rx * 1.06, -ry * 1.18, rx, 6);
    ctx.quadraticCurveTo(0, 12, -rx, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Внутреннее ядро холода
    ctx.fillStyle = hurt ? 'rgba(159, 18, 57, 0.5)' : (enraged ? 'rgba(207, 250, 254, 0.45)' : 'rgba(224, 242, 254, 0.35)');
    ctx.beginPath();
    ctx.ellipse(0, -1.5, rx * 0.44, ry * 0.36, 0, 0, TAU);
    ctx.fill();

    // Блик стекла/льда
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.ellipse(-rx * 0.34, -ry * 0.54, rx * 0.24, ry * 0.13, -0.45, 0, TAU);
    ctx.fill();

    // Глаза
    const lookX = clamp(Math.cos(mob.angle || 0) * 3.4, -3.4, 3.4);
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#082f49';
      ctx.beginPath();
      ctx.ellipse(side * 7.6 + lookX, -3, 3.3, 4.5, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = enraged ? '#67e8f9' : '#e0f2fe';
      ctx.beginPath();
      ctx.arc(side * 7.6 + lookX - 0.8, -4.6, 1.3, 0, TAU);
      ctx.fill();
    }

    ctx.restore();

    if (mob.hp < mob.maxHp) {
      const bw = 38;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.68)';
      ctx.fillRect(X - bw / 2, Y - z - 38, bw, 4.5);
      ctx.fillStyle = enraged ? '#22d3ee' : '#38bdf8';
      ctx.fillRect(X - bw / 2, Y - z - 38, bw * clamp(mob.hp / mob.maxHp, 0, 1), 4.5);
    }
  }

  ES.registerType('ice_slug', {
    hp: 185,
    radius: 21,
    amphibious: true,
    touchDamage: 9,
    biomes: ['snow', 'ice', 'tundra', 'winter', 'glacier'],
    draw: drawIceSlug,
    populate(isl) {
      if (!isHostSafe()) return;
      if (!isl || !this.biomes.includes(isl.bio) || typeof ES.spawnMob !== 'function') return;
      const count = isl.tier === 'major' ? 3 : isl.tier === 'tiny' ? 1 : 2;
      for (let i = 0; i < count; i++) {
        const a = rand(0, TAU);
        const d = isl.r * rand(0.22, 0.65);
        const ox = Math.cos(a) * d;
        const oy = Math.sin(a) * d * 0.82;
        const spot = window.RaftIslands && typeof window.RaftIslands.openSpot === 'function'
          ? window.RaftIslands.openSpot(isl, ox, oy, this.radius)
          : { ox, oy };
        ES.spawnMob('ice_slug', isl, spot.ox, spot.oy);
      }
    },
    create() {
      return {
        t: rand(0, 9),
        z: 0,
        squash: 0,
        moveHopCd: rand(0.4, 0.78),
        patrolCd: rand(1.0, 2.2),
        patrolAngle: rand(0, TAU),
        slamCd: rand(2.2, 3.4),
        biteCd: 0.4,
        trailCd: 0,
        sx: 0, sy: 0, tx: 0, ty: 0,
        slx: 0, sly: 0, tlx: 0, tly: 0,
        hopAge: 0, hopDur: 0.34,
        hopKind: 'none',
        enraged: false
      };
    },
    serialize(mob) {
      const c = mob.custom || {};
      return {
        z: Math.round(c.z || 0),
        squash: +((c.squash || 0).toFixed(2)),
        slx: isFiniteNum(c.slx) ? Math.round(c.slx * 10) / 10 : 0,
        sly: isFiniteNum(c.sly) ? Math.round(c.sly * 10) / 10 : 0,
        tlx: isFiniteNum(c.tlx) ? Math.round(c.tlx * 10) / 10 : 0,
        tly: isFiniteNum(c.tly) ? Math.round(c.tly * 10) / 10 : 0,
        hopAge: +((c.hopAge || 0).toFixed(2)),
        hopDur: +((c.hopDur || 0.34).toFixed(2)),
        hopKind: c.hopKind || 'none',
        enraged: !!(mob.hp <= mob.maxHp * 0.5)
      };
    },
    applySnap(mob, snap) {
      if (!snap) return;
      const c = mob.custom || (mob.custom = {});
      if (typeof snap.z === 'number') c.z = snap.z;
      if (typeof snap.squash === 'number') c.squash = snap.squash;
      if (typeof snap.slx === 'number') c.slx = snap.slx;
      if (typeof snap.sly === 'number') c.sly = snap.sly;
      if (typeof snap.tlx === 'number') c.tlx = snap.tlx;
      if (typeof snap.tly === 'number') c.tly = snap.tly;
      if (typeof snap.hopAge === 'number') c.hopAge = snap.hopAge;
      if (typeof snap.hopDur === 'number' && snap.hopDur > 0.05) c.hopDur = snap.hopDur;
      if (typeof snap.hopKind === 'string') c.hopKind = snap.hopKind;
      if (typeof snap.enraged === 'boolean') c.enraged = snap.enraged;
    },
    clientTick(mob, dt) {
      const c = mob.custom || (mob.custom = {});
      c.t = (c.t || 0) + dt;
      c.trailCd = Math.max(0, (c.trailCd || 0) - dt);
      const enraged = mob.hp <= mob.maxHp * 0.5;
      c.enraged = enraged;
      if (mob.state === 'hop_move' || mob.state === 'slam_hop') {
        c.hopAge = Math.min(c.hopDur || 0.34, (c.hopAge || 0) + dt);
        const p = clamp(c.hopAge / Math.max(0.05, c.hopDur || 0.34), 0, 1);
        const isSlam = mob.state === 'slam_hop';
        c.z = Math.sin(p * Math.PI) * (isSlam ? (enraged ? 112 : 92) : (enraged ? 38 : 28));
        c.squash = lerp(isSlam ? -0.38 : -0.2, isSlam ? 0.56 : 0.3, Math.sin(p * Math.PI));
        if (c.trailCd <= 0 && (isSlam || enraged)) {
          const isl = resolveIslandSafe(mob.islandId, mob.x, mob.y);
          const ip = isl ? ES.getIslandPos(isl) : null;
          spawnTrail(isl, ip, mob.x, mob.y, c.z, isSlam ? 10 : 6, enraged, isSlam);
          c.trailCd = isSlam ? 0.04 : 0.07;
        }
      } else if (mob.state === 'slam_windup') {
        c.z = 0;
        c.squash = lerp(c.squash || 0, -0.66, clamp(dt * 14, 0, 1));
      } else {
        c.z = 0;
        const idleBounce = Math.sin((c.t || 0) * (enraged ? 6.5 : 4.2)) * 0.06;
        c.squash = lerp(c.squash || 0, idleBounce, clamp(dt * 10, 0, 1));
      }
    },
    globalUpdate(dt) {
      for (const [k, v] of shrapnelHitByPlayer.entries()) {
        const next = v - dt;
        if (next <= 0) shrapnelHitByPlayer.delete(k);
        else shrapnelHitByPlayer.set(k, next);
      }
      for (let i = trails.length - 1; i >= 0; i--) {
        trails[i].life -= dt;
        if (trails[i].life <= 0) trails.splice(i, 1);
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        rings[i].life -= dt;
        if (rings[i].life <= 0) rings.splice(i, 1);
      }
      for (let i = splatters.length - 1; i >= 0; i--) {
        splatters[i].life -= dt;
        if (splatters[i].life <= 0) splatters.splice(i, 1);
      }
      const players = getPlayersSafe();
      for (let i = shrapnel.length - 1; i >= 0; i--) {
        const s = shrapnel[i];
        s.age += dt;
        s.rot += dt * (s.enraged ? 11 : 7);
        const p = clamp(s.age / Math.max(0.05, s.flight), 0, 1);

        const isl = resolveIslandSafe(s.islId, s.tx, s.ty);
        if (isl) {
          const ip = ES.getIslandPos(isl);
          const islId = ES.islandKey(isl);
          if (!isFiniteNum(s.slx) || !isFiniteNum(s.tlx)) {
            s.slx = s.sx - ip.x;
            s.sly = s.sy - ip.y;
            s.tlx = s.tx - ip.x;
            s.tly = s.ty - ip.y;
          }
          s.islId = islId;
          s.sx = ip.x + s.slx;
          s.sy = ip.y + s.sly;
          s.tx = ip.x + s.tlx;
          s.ty = ip.y + s.tly;
        }

        s.x = lerp(s.sx, s.tx, p);
        s.y = lerp(s.sy, s.ty, p);
        s.z = Math.sin(p * Math.PI) * 58;

        if (p >= 1) {
          const targetIsl = isl;
          const targetIp = targetIsl ? ES.getIslandPos(targetIsl) : null;
          const finalIslId = targetIsl ? ES.islandKey(targetIsl) : s.islId;
          const finalLx = isFiniteNum(s.tlx)
            ? s.tlx
            : (targetIp ? s.x - targetIp.x : null);
          const finalLy = isFiniteNum(s.tly)
            ? s.tly
            : (targetIp ? s.y - targetIp.y : null);

          splatters.push({
            islId: finalIslId,
            lx: finalLx,
            ly: finalLy,
            x: s.x,
            y: s.y,
            r: (s.r || 7) * 2.1,
            enraged: !!s.enraged,
            life: 2.6,
            maxLife: 2.6
          });
          if (typeof burstAt === 'function') burstAt(s.x, s.y, s.enraged ? '#67e8f9' : '#bae6fd', 6, 65, 0.28);
          if (isHostSafe() && typeof ES.hurtPlayer === 'function') {
            for (const pl of players) {
              if (!pl || pl.dead || pl.eaten) continue;
              const pk = playerKey(pl) || 'me';
              if ((shrapnelHitByPlayer.get(pk) || 0) > 0) continue;
              if (dist(pl.x, pl.y, s.x, s.y) <= (s.r || 7) + 24) {
                ES.hurtPlayer(s.dmg || 7, s.x, s.y, '❄️ Осколок льда!', pl);
                shrapnelHitByPlayer.set(pk, 0.28);
              }
            }
          }
          shrapnel.splice(i, 1);
        }
      }
    },
    update(mob, dt) {
      if (!isHostSafe()) return;
      const isl = ES.findIslandById(mob.islandId);
      if (!isl) { mob.dead = true; return; }
      const ip = ES.getIslandPos(isl);

      mob.x = ip.x + mob.lx;
      mob.y = ip.y + mob.ly;

      const c = mob.custom || (mob.custom = {});
      c.t = (c.t || 0) + dt;
      c.moveHopCd = Math.max(0, (c.moveHopCd || 0) - dt);
      c.patrolCd = Math.max(0, (c.patrolCd || 0) - dt);
      c.slamCd = Math.max(0, (c.slamCd || 0) - dt);
      c.biteCd = Math.max(0, (c.biteCd || 0) - dt);
      c.trailCd = Math.max(0, (c.trailCd || 0) - dt);
      mob.stateTimer = (mob.stateTimer || 0) - dt;

      const enraged = mob.hp <= mob.maxHp * 0.5;
      c.enraged = enraged;

      const players = getPlayersSafe().filter((p) => p && !p.dead && !p.eaten);
      let target = null, bestD = 420;
      for (const p of players) {
        if (typeof ES.canTarget === 'function' && !ES.canTarget(mob, p)) continue;
        const d = dist(mob.x, mob.y, p.x, p.y);
        if (d < bestD) { bestD = d; target = p; }
      }

      if (target) {
        mob.angle = Math.atan2(target.y - mob.y, target.x - mob.x);
      }

      if (mob.state === 'slam_windup') {
        c.z = 0;
        c.squash = lerp(c.squash || 0, -0.66, clamp(dt * 14, 0, 1));
        c.tx = ip.x + c.tlx;
        c.ty = ip.y + c.tly;
        if (mob.stateTimer <= 0) {
          c.slx = mob.lx; c.sly = mob.ly;
          c.sx = mob.x; c.sy = mob.y;
          c.hopAge = 0;
          c.hopDur = enraged ? 0.42 : 0.52;
          c.hopKind = 'slam';
          mob.state = 'slam_hop';
          mob.stateTimer = c.hopDur;
          playIceSfx('ice_hop', 'slime_hop', 0.95, mob.x, mob.y, true);
        }
        return;
      }

      if (mob.state === 'hop_move' || mob.state === 'slam_hop') {
        const isSlam = mob.state === 'slam_hop';
        c.hopAge += dt;
        const p = clamp(c.hopAge / Math.max(0.05, c.hopDur), 0, 1);

        const curLx = lerp(c.slx, c.tlx, p);
        const curLy = lerp(c.sly, c.tly, p);
        const res = clampToIslandLocal(isl, ip, ip.x + curLx, ip.y + curLy, mob.radius);
        mob.x = res.x; mob.y = res.y;
        mob.lx = res.lx; mob.ly = res.ly;
        c.sx = ip.x + c.slx; c.sy = ip.y + c.sly;
        c.tx = ip.x + c.tlx; c.ty = ip.y + c.tly;

        c.z = Math.sin(p * Math.PI) * (isSlam ? (enraged ? 112 : 92) : (enraged ? 38 : 28));
        c.squash = lerp(isSlam ? -0.38 : -0.2, isSlam ? 0.56 : 0.3, Math.sin(p * Math.PI));

        if (c.trailCd <= 0 && (isSlam || c.hopKind === 'chase' || enraged)) {
          spawnTrail(isl, ip, mob.x, mob.y, c.z, isSlam ? 10 : 6, enraged, isSlam);
          c.trailCd = isSlam ? 0.04 : 0.075;
        }

        if (p >= 1) {
          c.z = 0;
          c.hopKind = 'none';
          if (isSlam) {
            c.squash = -0.72;
            const blastR = enraged ? 92 : 74;
            const spawned = spawnShrapnel(mob, enraged);
            const islId = ES.islandKey(isl);
            // Двойная ударная волна холода
            rings.push({ islId, lx: mob.lx, ly: mob.ly, x: mob.x, y: mob.y, r: blastR, life: 0.46, maxLife: 0.46, enraged, outer: true });
            rings.push({ islId, lx: mob.lx, ly: mob.ly, x: mob.x, y: mob.y, r: blastR * 0.62, life: 0.32, maxLife: 0.32, enraged, outer: false });
            if (typeof burstAt === 'function') burstAt(mob.x, mob.y, enraged ? '#67e8f9' : '#bae6fd', 22, 155, 0.52);
            if (typeof shake === 'number') shake = Math.max(shake, enraged ? 9 : 6);
            playIceSfx('ice_slam', 'slime_slam', 1.0, mob.x, mob.y, true);
            pushEventSafe({
              e: 'is_slam',
              islId,
              lx: Math.round(mob.lx * 10) / 10,
              ly: Math.round(mob.ly * 10) / 10,
              x: Math.round(mob.x),
              y: Math.round(mob.y),
              r: blastR,
              enraged,
              globs: spawned
            });
            if (spawned.length) playIceSfx('ice_glob', 'slime_glob', 0.75, mob.x, mob.y, true);
            if (typeof ES.hurtPlayer === 'function') {
              for (const pl of players) {
                if (dist(pl.x, pl.y, mob.x, mob.y) <= blastR + 14) {
                  ES.hurtPlayer(enraged ? 19 : 14, mob.x, mob.y, '❄️ Мощный ледяной прыжок!', pl);
                }
              }
            }
            c.slamCd = enraged ? rand(2.8, 3.8) : rand(4.4, 5.8);
            c.moveHopCd = enraged ? 0.36 : 0.54;
            mob.state = 'land';
            mob.stateTimer = enraged ? 0.22 : 0.32;
          } else {
            c.squash = -0.28;
            // При агре слизень прыгает ощутимо чаще и быстрее
            const isChase = c.hopKind === 'chase';
            c.moveHopCd = isChase
              ? (enraged ? rand(0.18, 0.3) : rand(0.26, 0.4))
              : (enraged ? rand(0.45, 0.72) : rand(0.75, 1.12));
            c.patrolCd = rand(1.0, 2.1);
            mob.state = 'land';
            mob.stateTimer = isChase ? 0.1 : 0.15;
          }
        }
        return;
      }

      c.z = 0;
      const idleBounce = Math.sin((c.t || 0) * (enraged ? 6.5 : 4.2)) * 0.06;
      c.squash = lerp(c.squash || 0, idleBounce, clamp(dt * 10, 0, 1));

      if (mob.state === 'land' && mob.stateTimer > 0) return;
      mob.state = 'idle';

      if (!target) {
        c.patrolAngle = (c.patrolAngle ?? mob.angle ?? 0) + dt * 0.35;
        mob.angle = lerp(mob.angle || 0, c.patrolAngle, clamp(dt * 3, 0, 1));

        if (c.patrolCd <= 0) {
          const a = (c.patrolAngle || 0) + rand(-1.1, 1.1);
          const hopDist = rand(38, 76);
          let res = clampToIslandLocal(isl, ip, mob.x + Math.cos(a) * hopDist, mob.y + Math.sin(a) * hopDist, mob.radius);
          if (dist(mob.x, mob.y, res.x, res.y) < 14) {
            const backA = a + Math.PI * 0.75;
            res = clampToIslandLocal(isl, ip, ip.x + Math.cos(backA) * 32, ip.y + Math.sin(backA) * 32, mob.radius);
          }
          c.patrolAngle = Math.atan2(res.y - mob.y, res.x - mob.x);
          mob.angle = c.patrolAngle;
          c.slx = mob.lx; c.sly = mob.ly;
          c.tlx = res.lx; c.tly = res.ly;
          c.sx = mob.x; c.sy = mob.y;
          c.tx = res.x; c.ty = res.y;
          c.hopAge = 0;
          c.hopDur = 0.42;
          c.hopKind = 'patrol';
          mob.state = 'hop_move';
          mob.stateTimer = c.hopDur;
          playIceSfx('ice_hop', 'slime_hop', 0.48, mob.x, mob.y, true);
        }
        return;
      }

      if (bestD <= 48 && c.biteCd <= 0 && typeof ES.hurtPlayer === 'function') {
        c.biteCd = enraged ? 0.62 : 0.88;
        c.squash = 0.3;
        const dmg = Math.round(enraged ? rand(10, 13) : rand(7, 10));
        playIceSfx('ice_bite', 'bite', 0.7, mob.x, mob.y, true);
        ES.hurtPlayer(dmg, mob.x, mob.y, '❄️ Ледяной слизень укусил!', target);
      }

      if (bestD >= 48 && c.slamCd <= 0) {
        const slamDist = clamp(bestD, 76, enraged ? 225 : 185);
        const res = clampToIslandLocal(isl, ip, mob.x + Math.cos(mob.angle) * slamDist, mob.y + Math.sin(mob.angle) * slamDist, mob.radius);
        c.tlx = res.lx; c.tly = res.ly;
        c.tx = res.x; c.ty = res.y;
        mob.state = 'slam_windup';
        mob.stateTimer = enraged ? 0.38 : 0.52;
        playIceSfx('ice_windup', 'warn', 0.65, mob.x, mob.y, true);
        const islId = ES.islandKey(isl);
        rings.push({ islId, lx: res.lx, ly: res.ly, x: res.x, y: res.y, r: enraged ? 92 : 74, life: 0.45, maxLife: 0.45, enraged, outer: true });
        pushEventSafe({
          e: 'is_ring',
          islId,
          lx: Math.round(res.lx * 10) / 10,
          ly: Math.round(res.ly * 10) / 10,
          x: Math.round(res.x),
          y: Math.round(res.y),
          r: enraged ? 92 : 74,
          enraged
        });
        return;
      }

      if (c.moveHopCd <= 0 && bestD > 28) {
        // Ускоренные и более длинные прыжки при агре
        const hopDist = clamp(bestD * 0.72, 42, enraged ? 116 : 92);
        const res = clampToIslandLocal(isl, ip, mob.x + Math.cos(mob.angle) * hopDist, mob.y + Math.sin(mob.angle) * hopDist, mob.radius);
        c.slx = mob.lx; c.sly = mob.ly;
        c.tlx = res.lx; c.tly = res.ly;
        c.sx = mob.x; c.sy = mob.y;
        c.tx = res.x; c.ty = res.y;
        c.hopAge = 0;
        c.hopDur = enraged ? 0.22 : 0.29;
        c.hopKind = 'chase';
        mob.state = 'hop_move';
        mob.stateTimer = c.hopDur;
        playIceSfx('ice_hop', 'slime_hop', 0.72, mob.x, mob.y, true);
      }
    }
  });

  const _applyEvent = ES.applyEvent;
  if (typeof _applyEvent === 'function' && !_applyEvent._iceSlugHook) {
    const wrapped = function (ev) {
      if (ev && ev.e === 'is_ring') {
        if (ev.fseq && rememberSeq(ev.fseq)) return true;
        const isl = resolveIslandSafe(ev.islId, ev.x, ev.y);
        const islId = isl ? ES.islandKey(isl) : (ev.islId != null ? String(ev.islId) : null);
        const ip = isl ? ES.getIslandPos(isl) : null;
        const lx = isFiniteNum(ev.lx) ? ev.lx : (ip && isFiniteNum(ev.x) ? ev.x - ip.x : null);
        const ly = isFiniteNum(ev.ly) ? ev.ly : (ip && isFiniteNum(ev.y) ? ev.y - ip.y : null);
        const pos = localToWorld(islId, lx, ly, ev.x, ev.y);
        rings.push({ islId, lx, ly, x: pos.x, y: pos.y, r: ev.r || 74, life: 0.45, maxLife: 0.45, enraged: !!ev.enraged, outer: true });
        return true;
      }
      if (ev && ev.e === 'is_slam') {
        if (ev.fseq && rememberSeq(ev.fseq)) return true;
        const isl = resolveIslandSafe(ev.islId, ev.x, ev.y);
        const islId = isl ? ES.islandKey(isl) : (ev.islId != null ? String(ev.islId) : null);
        const ip = isl ? ES.getIslandPos(isl) : null;
        const lx = isFiniteNum(ev.lx) ? ev.lx : (ip && isFiniteNum(ev.x) ? ev.x - ip.x : null);
        const ly = isFiniteNum(ev.ly) ? ev.ly : (ip && isFiniteNum(ev.y) ? ev.y - ip.y : null);
        const pos = localToWorld(islId, lx, ly, ev.x, ev.y);
        const br = ev.r || 74;
        rings.push({ islId, lx, ly, x: pos.x, y: pos.y, r: br, life: 0.46, maxLife: 0.46, enraged: !!ev.enraged, outer: true });
        rings.push({ islId, lx, ly, x: pos.x, y: pos.y, r: br * 0.62, life: 0.32, maxLife: 0.32, enraged: !!ev.enraged, outer: false });
        playIceSfx('ice_slam', 'slime_slam', 1.0, pos.x, pos.y, false);
        if (Array.isArray(ev.globs)) {
          for (const item of ev.globs) {
            const gIsl = resolveIslandSafe(item.islId != null ? item.islId : islId, item.tx ?? item.sx, item.ty ?? item.sy);
            const gIslId = gIsl ? ES.islandKey(gIsl) : (item.islId != null ? String(item.islId) : islId);
            const gIp = gIsl ? ES.getIslandPos(gIsl) : null;
            const slx = isFiniteNum(item.slx) ? item.slx : (gIp && isFiniteNum(item.sx) ? item.sx - gIp.x : null);
            const sly = isFiniteNum(item.sly) ? item.sly : (gIp && isFiniteNum(item.sy) ? item.sy - gIp.y : null);
            const tlx = isFiniteNum(item.tlx) ? item.tlx : (gIp && isFiniteNum(item.tx) ? item.tx - gIp.x : null);
            const tly = isFiniteNum(item.tly) ? item.tly : (gIp && isFiniteNum(item.ty) ? item.ty - gIp.y : null);
            const sPos = localToWorld(gIslId, slx, sly, item.sx, item.sy);
            const tPos = localToWorld(gIslId, tlx, tly, item.tx, item.ty);
            shrapnel.push({
              id: item.gid,
              islId: gIslId,
              sx: sPos.x, sy: sPos.y, tx: tPos.x, ty: tPos.y,
              slx, sly, tlx, tly,
              x: sPos.x, y: sPos.y,
              age: 0, flight: item.flight || 0.42, z: 10,
              r: item.r || 7, dmg: item.dmg || 7,
              rot: item.rot || 0,
              enraged: !!item.enraged
            });
          }
          if (ev.globs.length) playIceSfx('ice_glob', 'slime_glob', 0.75, pos.x, pos.y, false);
        }
        return true;
      }
      return _applyEvent.apply(this, arguments);
    };
    wrapped._iceSlugHook = true;
    ES.applyEvent = wrapped;
  }

  const _drawOverlay = window.drawOverlay;
  if (typeof _drawOverlay === 'function' && !_drawOverlay._iceSlugHook) {
    const wrapped = function () {
      const res = _drawOverlay.apply(this, arguments);
      if (typeof g === 'undefined' || !g || typeof sx !== 'function' || typeof sy !== 'function') return res;

      const cw = typeof W === 'number' && isFinite(W) ? W : g.canvas.width;
      const ch = typeof H === 'number' && isFinite(H) ? H : g.canvas.height;
      const zoom = typeof ZOOM === 'number' && isFinite(ZOOM) ? ZOOM : 1;
      const sh = typeof shake === 'number' && shake > 0 ? shake : 0;

      g.save();
      g.translate(cw / 2 + (Math.random() - 0.5) * sh, ch / 2 + (Math.random() - 0.5) * sh);
      g.scale(zoom, zoom);
      g.translate(-cw / 2, -ch / 2);

      // Следы инея от прыжков
      for (const tr of trails) {
        const resolved = localToWorld(tr.islId, tr.lx, tr.ly, tr.x, tr.y);
        const t = clamp(tr.life / Math.max(0.05, tr.maxLife), 0, 1);
        g.fillStyle = tr.enraged
          ? `rgba(103, 232, 249, ${(t * 0.34).toFixed(3)})`
          : `rgba(186, 230, 253, ${(t * 0.28).toFixed(3)})`;
        g.beginPath();
        g.arc(sx(resolved.x), sy(resolved.y) - tr.z, tr.r * t, 0, TAU);
        g.fill();
      }

      // Тающие пятна инея
      for (const sp of splatters) {
        const resolved = localToWorld(sp.islId, sp.lx, sp.ly, sp.x, sp.y);
        if (resolved.isl) {
          const ip = ES.getIslandPos(resolved.isl);
          if (!isFiniteNum(sp.lx) || !isFiniteNum(sp.ly)) {
            sp.lx = sp.x - ip.x;
            sp.ly = sp.y - ip.y;
          }
          sp.islId = ES.islandKey(resolved.isl);
        }
        const t = clamp(sp.life / Math.max(0.05, sp.maxLife), 0, 1);
        g.save();
        g.translate(sx(resolved.x), sy(resolved.y));
        g.fillStyle = sp.enraged
          ? `rgba(103, 232, 249, ${(t * 0.42).toFixed(3)})`
          : `rgba(186, 230, 253, ${(t * 0.38).toFixed(3)})`;
        g.beginPath();
        g.ellipse(0, 0, sp.r, sp.r * 0.68, 0, 0, TAU);
        g.fill();
        g.restore();
      }

      // Двойные ударные волны
      for (const rg of rings) {
        const resolved = localToWorld(rg.islId, rg.lx, rg.ly, rg.x, rg.y);
        const t = clamp(rg.life / Math.max(0.05, rg.maxLife), 0, 1);
        g.save();
        g.translate(sx(resolved.x), sy(resolved.y));
        g.strokeStyle = rg.outer
          ? (rg.enraged ? `rgba(34, 211, 238, ${(t * 0.8).toFixed(3)})` : `rgba(125, 211, 252, ${(t * 0.78).toFixed(3)})`)
          : `rgba(224, 242, 254, ${(t * 0.85).toFixed(3)})`;
        g.lineWidth = (rg.outer ? 3.5 : 2.2) * t + 1;
        g.beginPath();
        g.ellipse(0, 0, rg.r * (1.18 - t * 0.48), rg.r * 0.78 * (1.18 - t * 0.48), 0, 0, TAU);
        g.stroke();
        g.restore();
      }

      // Осколки льда в полёте
      for (const s of shrapnel) {
        const p = clamp(s.age / Math.max(0.05, s.flight), 0, 1);
        let wx = s.x, wy = s.y;
        const isl = resolveIslandSafe(s.islId, s.tx, s.ty);
        if (isl && isFiniteNum(s.slx) && isFiniteNum(s.tlx)) {
          const ip = ES.getIslandPos(isl);
          wx = ip.x + lerp(s.slx, s.tlx, p);
          wy = ip.y + lerp(s.sly, s.tly, p);
        }
        const gx = sx(wx);
        const gy = sy(wy);
        g.fillStyle = 'rgba(12, 74, 110, 0.34)';
        g.beginPath();
        g.ellipse(gx, gy + 2, s.r * 0.85, s.r * 0.45, 0, 0, TAU);
        g.fill();

        drawIceCrystal(g, gx, gy - s.z, s.r, s.rot || 0, s.enraged);
      }

      g.restore();
      return res;
    };
    wrapped._iceSlugHook = true;
    window.drawOverlay = wrapped;
  }
})();