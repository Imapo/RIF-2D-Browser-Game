(function () {
  'use strict';

  const ES = window.EnemySystem;
  if (!ES || typeof ES.registerType !== 'function') return;

  const { rand, clamp, dist } = ES.utils;
  const TAU = Math.PI * 2;

  const LEECH_CFG = {
    triggerRange: 92,
    maxLen: 158,
    slack: 24,
    pull: 0.92,
    resist: 0.82,
    releaseDmgStart: 34,
    releaseDmgGuarantee: 95
  };

  const attachedLeeches = []; // { playerId, bitesLeft, cd, angle, r, offsetDist, wiggle }

  function playSfxPos(name, vol, x, y, relay) {
    if (typeof sfxAt === 'function') sfxAt(name, null, vol, x, y, 'leecher', !!relay);
    else if (typeof sfx === 'function') sfx(name, null, vol);
  }

  function getPlayersSafe() {
    if (typeof allP === 'function') {
      const list = allP();
      if (Array.isArray(list) && list.length) return list.filter(Boolean);
    }
    return typeof ME !== 'undefined' && ME ? [ME] : [];
  }

  function playerKey(p) {
    return p && p.id != null ? String(p.id) : 'me';
  }

  function attachLeechesToPlayer(player, count) {
    if (!player) return;
    const n = clamp(count, 1, 3);
    const pid = playerKey(player);
    for (let i = 0; i < n; i++) {
      attachedLeeches.push({
        playerId: pid,
        bitesLeft: Math.round(rand(1, 3)),
        cd: rand(1.0, 3.0),
        angle: rand(0, TAU),
        offsetDist: rand(6, 12),
        r: rand(4.5, 6.5),
        wiggle: rand(0, TAU)
      });
    }
    if (typeof toast === 'function') toast(`🩸 На вас присосались пиявки (+${n})!`);
  }

  function applyElasticHold(mob, dt, player) {
    const c = mob.custom;
    const d = dist(mob.x, mob.y, player.x, player.y);
    if (!isFinite(d) || d <= 0.001) return;
    if (c.px == null || c.py == null) { c.px = player.x; c.py = player.y; }

    const ux = (player.x - mob.x) / d;
    const uy = (player.y - mob.y) / d;
    const tension = clamp((d - LEECH_CFG.slack) / (LEECH_CFG.maxLen - LEECH_CFG.slack), 0, 1);

    const outward = (player.x - c.px) * ux + (player.y - c.py) * uy;
    let back = outward > 0 ? outward * LEECH_CFG.resist * tension : 0;
    back += Math.max(0, d - LEECH_CFG.slack) * LEECH_CFG.pull * dt;
    back = Math.max(back, d - LEECH_CFG.maxLen);
    back = Math.min(back, d);

    let nxPos = player.x - ux * back;
    let nyPos = player.y - uy * back;
    const isl = ES.findIslandById(mob.islandId);
    if (isl && typeof ES.resolveMobCollisions === 'function') {
      const col = ES.resolveMobCollisions(isl, nxPos, nyPos, 9);
      nxPos = col.x;
      nyPos = col.y;
    }

    player.x = nxPos;
    player.y = nyPos;
    c.px = player.x;
    c.py = player.y;
    c.ex = player.x - mob.x;
    c.ey = player.y - mob.y;
  }

  function releasePlayer(mob, target, reasonText) {
    const c = mob.custom;
    const wasHolding = !!c.holding;
    c.holding = false;
    c.holdTargetId = null;
    c.px = null;
    c.py = null;
    c.dmgDuringHold = 0;
    if (wasHolding && target && ES.isHost()) {
      attachLeechesToPlayer(target, Math.round(rand(1, 3)));
      if (reasonText && typeof toast === 'function') toast(reasonText);
    }
    mob.state = 'retreat';
    mob.stateTimer = 0.38;
  }

  function drawLeecher(ctx, mob, X, Y) {
    const c = mob.custom || {};
    const hurt = mob.hitFlash > 0;
    const t = c.t || 0;
    const out = c.out || 0;

    ctx.save();
    ctx.translate(X, Y);

    // Болотная лунка и тёмное ядро
    ctx.fillStyle = 'rgba(20, 42, 32, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 20, 12, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(88, 28, 135, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, -1, 12, 7, 0, 0, TAU);
    ctx.fill();

    if (mob.state === 'idle' || mob.state === 'rest') {
      const p = (t * 0.9) % 1;
      ctx.strokeStyle = `rgba(167, 139, 250, ${(1 - p) * 0.38})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(Math.sin(t) * 4, Math.cos(t * 1.3) * 2, 4 + p * 9, 2.5 + p * 5, 0, 0, TAU);
      ctx.stroke();
    }

    if (out > 0.01) {
      const px = (c.ex || 0) * out;
      const py = (c.ey || 0) * out - 4;
      const len = Math.max(1, Math.hypot(px, py));
      const nx = -py / len;
      const ny = px / len;
      const stretch = clamp(len / LEECH_CFG.maxLen, 0, 1);
      const sq = c.squeeze > 0 ? Math.sin((c.squeeze / 0.35) * Math.PI) : 0;
      const N = 22;
      const pts = [];

      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const wave = Math.sin(u * 8 - t * 7) * Math.sin(u * Math.PI) * 10 * (1 - stretch);
        const arc = Math.sin(u * Math.PI) * 14 * (1 - stretch * 0.7);
        pts.push({
          x: px * u + nx * wave,
          y: py * u + ny * wave - arc,
          w: (8.5 - 4.5 * u) * (1.08 - stretch * 0.3) + sq * 1.4
        });
      }

      // Боковые шипы
      for (let i = 2; i < N; i += 3) {
        const p = pts[i];
        const q = pts[i - 1];
        const a = Math.atan2(p.y - q.y, p.x - q.x) + (i % 2 ? 1.57 : -1.57);
        ctx.fillStyle = '#c084fc';
        ctx.beginPath();
        ctx.arc(p.x + Math.cos(a) * p.w * 0.78, p.y + Math.sin(a) * p.w * 0.78, 2.6, 0, TAU);
        ctx.fill();
      }

      // Контур, тело и спинные пятна
      for (const p of pts) {
        ctx.fillStyle = '#1e1b2e';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.w + 1.4, 0, TAU); ctx.fill();
      }
      for (const p of pts) {
        ctx.fillStyle = hurt ? '#fda4af' : '#3b0764';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.w, 0, TAU); ctx.fill();
      }
      for (let i = 1; i < N; i += 2) {
        ctx.fillStyle = hurt ? '#ffe4e6' : '#4d7c0f';
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y - pts[i].w * 0.3, pts[i].w * 0.38, 0, TAU);
        ctx.fill();
      }

      // Кольца сжатия при удержании
      if (c.holding) {
        for (const [dy, rr] of [[3, 17], [-8, 14]]) {
          const r = rr - sq * 3.5;
          ctx.strokeStyle = '#1e1b2e';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.ellipse(px, py + 4 + dy, r, r * 0.42, 0.1, -0.35, Math.PI + 0.35);
          ctx.stroke();
          ctx.strokeStyle = hurt ? '#fda4af' : '#6b21a8';
          ctx.lineWidth = 3.8;
          ctx.beginPath();
          ctx.ellipse(px, py + 4 + dy, r, r * 0.42, 0.1, -0.35, Math.PI + 0.35);
          ctx.stroke();
        }
      }
    }
    ctx.restore();

    if (mob.hp < mob.maxHp) {
      const bw = 40;
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.fillRect(X - bw / 2, Y + 14, bw, 4.5);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(X - bw / 2, Y + 14, bw * clamp(mob.hp / mob.maxHp, 0, 1), 4.5);
    }
  }

  ES.registerType('leecher', {
    hp: 240,
    radius: 16,
    rooted: true,
    amphibious: true,
    biomes: ['swamp'],
    draw: drawLeecher,
    populate(isl) {
      if (!isl || isl.bio !== 'swamp' || typeof ES.spawnMob !== 'function') return;
      if (typeof ES.isHost === 'function' && !ES.isHost()) return;
      const count = isl.tier === 'major' ? 3 : isl.tier === 'tiny' ? 1 : 2;
      const pools = Array.isArray(isl._props) ? isl._props.filter((p) => p && p.kind === 'pool') : [];
      for (let i = 0; i < count; i++) {
        let ox, oy;
        if (pools.length) {
          const pool = pools[(i + Math.floor(rand(0, pools.length))) % pools.length];
          const a = rand(0, TAU);
          const d = (pool.r || 35) * rand(0.55, 1.15);
          ox = pool.ox + Math.cos(a) * d;
          oy = pool.oy + Math.sin(a) * d * 0.82;
        } else {
          const a = rand(0, TAU);
          const d = isl.r * rand(0.35, 0.78);
          ox = Math.cos(a) * d;
          oy = Math.sin(a) * d * 0.82;
        }
        const spot = window.RaftIslands && typeof window.RaftIslands.openSpot === 'function'
          ? window.RaftIslands.openSpot(isl, ox, oy, this.radius)
          : { ox, oy };
        ES.spawnMob('leecher', isl, spot.ox, spot.oy);
      }
    },
    create() {
      return {
        t: rand(0, 9),
        out: 0, ex: 0, ey: 0,
        holding: false, holdTargetId: null, hidden: true,
        squeeze: 0,
        tick: 0.9,
        px: null, py: null,
        dmgDuringHold: 0,
        lastHp: 240
      };
    },
    onHit(mob, dmg) {
      const c = mob.custom;
      if (!c || !c.holding || mob.state !== 'hold' || mob.hp <= 0) return;
      c.dmgDuringHold = (c.dmgDuringHold || 0) + (dmg || 0);
      if (c.dmgDuringHold >= LEECH_CFG.releaseDmgStart) {
        const chance = clamp(
          (c.dmgDuringHold - LEECH_CFG.releaseDmgStart) /
          (LEECH_CFG.releaseDmgGuarantee - LEECH_CFG.releaseDmgStart),
          0.28, 1
        );
        if (Math.random() < chance) {
          const players = getPlayersSafe();
          const target = players.find((p) => p && playerKey(p) === c.holdTargetId) || null;
          releasePlayer(mob, target, '🌿 Пиявочник не выдержал урона и отступил!');
        }
      }
    },
    onDeath(mob) {
      const c = mob.custom;
      if (c && c.holding) {
        const players = getPlayersSafe();
        const target = players.find((p) => p && playerKey(p) === c.holdTargetId) || null;
        releasePlayer(mob, target, '🌿 Пиявочник погиб, но пиявки остались!');
      }
    },
    globalUpdate(dt) {
      const players = getPlayersSafe();
      for (let i = attachedLeeches.length - 1; i >= 0; i--) {
        const l = attachedLeeches[i];
        const p = players.find((pl) => pl && !pl.dead && !pl.eaten && playerKey(pl) === l.playerId);
        if (!p) { attachedLeeches.splice(i, 1); continue; }
        l.wiggle = (l.wiggle || 0) + dt * 11;
        l.cd -= dt;
        if (l.cd <= 0) {
          l.bitesLeft -= 1;
          l.cd = rand(1.0, 3.0);
          if (ES.isHost()) {
            const dmg = Math.round(rand(3, 8));
            ES.hurtPlayer(dmg, p.x, p.y, '🩸 Пиявка укусила!', p);
            playSfxPos('leech_suck', 0.65, p.x, p.y, true);
          }
          if (l.bitesLeft <= 0) {
            playSfxPos('leech_detach', 0.55, p.x, p.y, false);
            attachedLeeches.splice(i, 1);
          }
        }
      }
    },
    update(mob, dt) {
      const isl = ES.findIslandById(mob.islandId);
      if (!isl) { mob.dead = true; return; }
      const c = mob.custom || (mob.custom = {});
      const ip = ES.getIslandPos(isl);
      mob.x = ip.x + mob.lx; mob.y = ip.y + mob.ly;
      c.t = (c.t || 0) + dt;
      c.squeeze = Math.max(0, (c.squeeze || 0) - dt);
      mob.stateTimer = (mob.stateTimer || 0) - dt;

      if (typeof c.lastHp === 'number' && mob.hp < c.lastHp) {
        const diff = c.lastHp - mob.hp;
        if (c.holding && mob.state === 'hold' && mob.hp > 0) {
          c.dmgDuringHold = (c.dmgDuringHold || 0) + diff;
          if (c.dmgDuringHold >= LEECH_CFG.releaseDmgStart) {
            const chance = clamp(
              (c.dmgDuringHold - LEECH_CFG.releaseDmgStart) /
              (LEECH_CFG.releaseDmgGuarantee - LEECH_CFG.releaseDmgStart),
              0.28, 1
            );
            if (Math.random() < chance) {
              const target = getPlayersSafe().find((p) => p && playerKey(p) === c.holdTargetId) || null;
              releasePlayer(mob, target, '🌿 Пиявочник не выдержал урона и отступил!');
            }
          }
        }
      }
      c.lastHp = mob.hp;

      const players = getPlayersSafe().filter((p) => p && !p.dead && !p.eaten);
      const target = c.holdTargetId != null
        ? players.find((p) => playerKey(p) === c.holdTargetId)
        : null;

      if (mob.state === 'idle') {
        c.hidden = true; c.holding = false; c.out = 0;
        const someoneHolding = Array.isArray(ES.mobs) && ES.mobs.some(
          (m) => m && m !== mob && !m.dead && m.type === 'leecher' && m.custom && m.custom.holding
        );
        const cand = !someoneHolding ? players.find((p) => dist(mob.x, mob.y, p.x, p.y) <= LEECH_CFG.triggerRange) : null;
        if (cand) {
          c.holdTargetId = playerKey(cand);
          c.ex = cand.x - mob.x; c.ey = cand.y - mob.y;
          c.hidden = false; c.dmgDuringHold = 0;
          mob.state = 'grab'; mob.stateTimer = 0.28;
          playSfxPos('leech_grab', 0.8, mob.x, mob.y, true);
        }
      } else if (mob.state === 'grab') {
        c.out = clamp(1 - mob.stateTimer / 0.28, 0, 1);
        if (target) { c.ex = target.x - mob.x; c.ey = target.y - mob.y; }
        if (mob.stateTimer <= 0) {
          if (target && dist(mob.x, mob.y, target.x, target.y) <= LEECH_CFG.triggerRange + 28) {
            c.holding = true;
            c.dmgDuringHold = 0;
            c.tick = 0.9;
            c.px = target.x;
            c.py = target.y;
            mob.state = 'hold';
            if (typeof toast === 'function') toast('🌿 Пиявочник схватил вас! Бейте, чтобы вырваться');
          } else {
            mob.state = 'retreat'; mob.stateTimer = 0.35;
          }
        }
      } else if (mob.state === 'hold') {
        if (!target || dist(mob.x, mob.y, target.x, target.y) > LEECH_CFG.maxLen + 110) {
          releasePlayer(mob, target, null);
          return;
        }
        c.out = 1;
        applyElasticHold(mob, dt, target);

        c.tick -= dt;
        if (c.tick <= 0) {
          c.tick += 1.0;
          c.squeeze = 0.35;
          if (ES.isHost()) {
            const dmg = Math.round(rand(3, 8));
            ES.hurtPlayer(dmg, mob.x, mob.y, '🌿 Пиявочник сжимает!', target);
            playSfxPos('leech_suck', 0.75, mob.x, mob.y, true);
          }
        }
      } else if (mob.state === 'retreat') {
        c.holding = false;
        c.out = clamp(mob.stateTimer / 0.35, 0, 1);
        if (mob.stateTimer <= 0) {
          c.out = 0; c.hidden = true;
          mob.state = 'rest'; mob.stateTimer = rand(3.2, 4.8);
        }
      } else if (mob.state === 'rest') {
        c.hidden = true; c.out = 0;
        if (mob.stateTimer <= 0) mob.state = 'idle';
      }
    }
  });

  const _drawOverlay = window.drawOverlay;
  if (typeof _drawOverlay === 'function') {
    window.drawOverlay = function () {
      const res = _drawOverlay.apply(this, arguments);
      if (typeof g === 'undefined' || !g || typeof sx !== 'function' || typeof sy !== 'function') return res;
      const players = getPlayersSafe();
      for (const l of attachedLeeches) {
        const p = players.find((pl) => pl && playerKey(pl) === l.playerId);
        if (!p) continue;
        const lx = p.x + Math.cos(l.angle) * l.offsetDist;
        const ly = p.y + Math.sin(l.angle) * l.offsetDist;
        const wag = Math.sin(l.wiggle || 0) * 2.5;
        g.save();
        g.translate(sx(lx), sy(ly));
        g.rotate(l.angle + Math.PI * 0.5);
        g.strokeStyle = '#1e1b2e';
        g.lineWidth = 5.2;
        g.lineCap = 'round';
        g.beginPath(); g.moveTo(-4, 0); g.quadraticCurveTo(0, wag, 4, 0); g.stroke();
        g.strokeStyle = '#6b21a8';
        g.lineWidth = 2.8;
        g.beginPath(); g.moveTo(-4, 0); g.quadraticCurveTo(0, wag, 4, 0); g.stroke();
        g.restore();
      }
      return res;
    };
  }
})();