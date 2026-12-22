/* ============================================================
   RIF · МОБ: ЩУПАЛЬЦЕ (js/enemy_tentacle.js)
   Подключать после js/enemy_core.js
   ============================================================ */
(function () {
  'use strict';

  const ES = window.EnemySystem;
  if (!ES || typeof ES.registerType !== 'function') return;

  const { rand, clamp, dist } = ES.utils;

  const TENT = {
    triggerRange: 62,
    maxLen: 150,
    slack: 20,
    pull: 0.9,
    resist: 0.8
  };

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

  function findHeldPlayer(mob) {
    const c = mob.custom;
    if (c.holdTargetId != null) {
      const p = getAllPlayersSafe().find((pl) => pl && !pl.dead && !pl.eaten && pl.id === c.holdTargetId);
      if (p) return p;
    }
    return typeof ME !== 'undefined' && ME && !ME.dead && !ME.eaten ? ME : null;
  }

  function drawTentacle(ctx, mob, X, Y) {
    const c = mob.custom;
    const hurt = mob.hitFlash > 0;
    const t = c.t || 0;
    const out = c.out || 0;
    const ex = c.ex || 0;
    const ey = c.ey || 0;
    const squeeze = c.squeeze || 0;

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
    const twitch = Math.max(0, Math.sin(t * 1.3) - 0.93) * 25;
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + 0.4;
      spike(
        Math.cos(a) * 9,
        Math.sin(a) * 5,
        -1.57 + Math.cos(a) * 0.7,
        3.5 + (i === 2 ? twitch : 0),
        '#7a6139'
      );
    }

    if (out > 0.01) {
      const px = ex * out;
      const py = ey * out - 6;
      const len = Math.max(1, Math.hypot(px, py));
      const nx = -py / len;
      const ny = px / len;
      const stretch = clamp(len / TENT.maxLen, 0, 1);
      const sq = squeeze > 0 ? Math.sin((squeeze / 0.35) * Math.PI) : 0;
      const N = 26;
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const wave = Math.sin(u * 9 - t * 7) * Math.sin(u * Math.PI) * 11 * (1 - stretch);
        const arc = Math.sin(u * Math.PI) * 16 * (1 - stretch * 0.7);
        pts.push({
          x: px * u + nx * wave,
          y: py * u + ny * wave - arc,
          w: (8 - 5 * u) * (1.1 - stretch * 0.35) + sq * 1.2
        });
      }
      for (let i = 2; i < N; i += 2) {
        const p = pts[i];
        const q = pts[i - 1];
        const a = Math.atan2(p.y - q.y, p.x - q.x) + (i % 4 ? 1.7 : -1.7);
        spike(p.x + Math.cos(a) * p.w * 0.6, p.y + Math.sin(a) * p.w * 0.6, a, 6 + sq * 3, '#3d2417');
      }
      for (const p of pts) oval(p.x, p.y, p.w + 1.2, p.w + 1.2, '#4a2c1c');
      for (const p of pts) oval(p.x, p.y, p.w, p.w, hurt ? '#ff8d7a' : '#a9744a');
      for (let i = 1; i < N; i += 2) oval(pts[i].x, pts[i].y - pts[i].w * 0.35, pts[i].w * 0.4, pts[i].w * 0.3, '#dcb585');

      if (c.holding) {
        for (const [dy, rx] of [[2, 17], [-9, 14]]) {
          const r = rx - sq * 4;
          for (const [wLine, col] of [[6.5, '#4a2c1c'], [4.5, hurt ? '#ff8d7a' : '#a9744a']]) {
            ctx.strokeStyle = col;
            ctx.lineWidth = wLine;
            ctx.beginPath();
            ctx.ellipse(px, py + 6 + dy, r, r * 0.42, 0.12, -0.35, Math.PI + 0.35);
            ctx.stroke();
          }
          for (let a = 0.2; a < 3.1; a += 0.7) {
            spike(px + Math.cos(a) * r, py + 6 + dy + Math.sin(a) * r * 0.42, a, 6, '#3d2417');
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

  ES.registerType('tentacle', {
    hp: 300,
    radius: 14,
    rooted: true,
    draw: drawTentacle,
    populate(isl, spawnMob, h) {
      if ((isl.r || 180) < 90) return;
      const ip = ES.getIslandPos(isl);
      const players = getAllPlayersSafe();
      const crabDef = ES.types && ES.types.crab;
      const total = (isl.r || 180) > 200 ? 3 : 2;
      const start = h.rand(0, Math.PI * 2);
      for (let i = 0; i < total; i++) {
        const a = start + (i / total) * Math.PI * 2;
        const spot = crabDef && typeof crabDef.crabSpot === 'function'
          ? crabDef.crabSpot(isl, a, 0.68)
          : { lx: Math.cos(a) * (isl.r || 180) * 0.68, ly: Math.sin(a) * (isl.r || 180) * 0.68 * 0.82 };
        if (!spot) continue;
        const wx = ip.x + spot.lx;
        const wy = ip.y + spot.ly;
        if (players.some((p) => p && !p.dead && dist(wx, wy, p.x, p.y) < 130)) continue;
        spawnMob('tentacle', isl, spot.lx, spot.ly);
      }
    },
    create() {
      return {
        t: rand(0, 9),
        out: 0,
        ex: 0,
        ey: 0,
        holding: false,
        holdTargetId: null,
        hidden: true,
        squeeze: 0,
        tick: 1,
        px: 0,
        py: 0
      };
    },
    applyElasticHold(mob, dt, player) {
      const c = mob.custom;
      if (!player || player.dead || player.eaten) return;

      const d = dist(mob.x, mob.y, player.x, player.y);
      if (!isFinite(d) || d <= 0.001) return;

      if (typeof c.px !== 'number' || typeof c.py !== 'number' || !isFinite(c.px) || !isFinite(c.py)) {
        c.px = player.x;
        c.py = player.y;
      }

      const ux = (player.x - mob.x) / d;
      const uy = (player.y - mob.y) / d;
      const tension = clamp((d - TENT.slack) / (TENT.maxLen - TENT.slack), 0, 1);

      const outward = (player.x - c.px) * ux + (player.y - c.py) * uy;
      let back = outward > 0 ? outward * TENT.resist * tension : 0;
      back += Math.max(0, d - TENT.slack) * TENT.pull * dt;
      back = Math.max(back, d - TENT.maxLen);
      back = Math.min(back, d);

      player.x -= ux * back;
      player.y -= uy * back;
      c.px = player.x;
      c.py = player.y;
      c.ex = player.x - mob.x;
      c.ey = player.y - mob.y;
    },
    serialize(mob) {
      const c = mob.custom;
      return {
        out: +((c.out || 0).toFixed(2)),
        ex: Math.round(c.ex || 0),
        ey: Math.round(c.ey || 0),
        holding: !!c.holding,
        holdTargetId: c.holding ? (c.holdTargetId ?? null) : null,
        hidden: !!c.hidden,
        squeeze: +((c.squeeze || 0).toFixed(2))
      };
    },
    applySnap(mob, snap) {
      const c = mob.custom;
      const wasHolding = !!c.holding;
      if (typeof snap.out === 'number') c.out = snap.out;
      if (typeof snap.ex === 'number') c.ex = snap.ex;
      if (typeof snap.ey === 'number') c.ey = snap.ey;
      if (typeof snap.holding === 'boolean') c.holding = snap.holding;
      if ('holdTargetId' in snap) c.holdTargetId = snap.holdTargetId;
      if (typeof snap.hidden === 'boolean') c.hidden = snap.hidden;
      if (typeof snap.squeeze === 'number') c.squeeze = snap.squeeze;

      if (!c.holding) {
        c.px = null;
        c.py = null;
      } else if (!wasHolding && typeof ME !== 'undefined' && ME && ME.id === c.holdTargetId) {
        c.px = ME.x;
        c.py = ME.y;
      }
    },
    clientTick(mob, dt) {
      const c = mob.custom;
      c.t = (c.t || 0) + dt;
      c.squeeze = Math.max(0, (c.squeeze || 0) - dt);
    },
    update(mob, dt, def, ctx) {
      const isl = ES.findIslandById(mob.islandId);
      if (!isl) {
        mob.dead = true;
        return;
      }
      const c = mob.custom;
      const ip = ES.getIslandPos(isl);
      mob.x = ip.x + mob.lx;
      mob.y = ip.y + mob.ly;
      c.t = (c.t || 0) + dt;
      c.squeeze = Math.max(0, (c.squeeze || 0) - dt);
      mob.stateTimer -= dt;

      const allMobs = (ctx && ctx.mobs) || ES.mobs || [];
      const busy = () => allMobs.some((m) => m !== mob && !m.dead && m.type === 'tentacle' && m.custom && m.custom.holding);
      const set = (state, time) => { mob.state = state; mob.stateTimer = time; };

      let target = findHeldPlayer(mob);
      let d = target ? dist(mob.x, mob.y, target.x, target.y) : Infinity;

      if (mob.state === 'idle') {
        c.hidden = true;
        c.holding = false;
        c.holdTargetId = null;
        c.px = null;
        c.py = null;
        if (!busy()) {
          const cand = getAllPlayersSafe().find((p) => p && !p.dead && !p.eaten && dist(mob.x, mob.y, p.x, p.y) <= TENT.triggerRange);
          if (cand) {
            target = cand;
            c.holdTargetId = cand.id ?? null;
            c.ex = cand.x - mob.x;
            c.ey = cand.y - mob.y;
            c.hidden = false;
            set('grab', 0.28);
          }
        }
      } else if (mob.state === 'grab') {
        c.out = clamp(1 - mob.stateTimer / 0.28, 0, 1);
        if (target) {
          c.ex = target.x - mob.x;
          c.ey = target.y - mob.y;
          d = dist(mob.x, mob.y, target.x, target.y);
        }
        if (mob.stateTimer <= 0) {
          if (target && d <= TENT.triggerRange + 22 && !busy()) {
            set('hold', 0);
            c.holding = true;
            c.tick = 1;
            c.px = target.x;
            c.py = target.y;
            if (typeof toast === 'function') toast('🪢 Щупальце схватило вас! Бейте по нему');
          } else {
            c.holdTargetId = null;
            c.px = null;
            c.py = null;
            set('retreat', 0.35);
          }
        }
      } else if (mob.state === 'hold') {
        if (!target || d > TENT.maxLen + 120) {
          c.holding = false;
          c.holdTargetId = null;
          c.px = null;
          c.py = null;
          return set('retreat', 0.35);
        }
        c.out = 1;
        def.applyElasticHold(mob, dt, target);

        c.tick -= dt;
        if (c.tick <= 0) {
          c.tick += 1;
          c.squeeze = 0.35;
          ES.hurtPlayer(5 + Math.floor(Math.random() * 3), undefined, undefined, '🪢 Щупальце сжимает!', target);
        }
      } else if (mob.state === 'retreat') {
        c.holding = false;
        c.holdTargetId = null;
        c.px = null;
        c.py = null;
        c.out = clamp(mob.stateTimer / 0.35, 0, 1) * Math.min(1, c.out || 1);
        if (mob.stateTimer <= 0) {
          c.out = 0;
          set('rest', 1.5);
        }
      } else if (mob.state === 'rest') {
        c.hidden = true;
        c.holding = false;
        c.holdTargetId = null;
        c.px = null;
        c.py = null;
        if (mob.stateTimer <= 0) set('idle', 0);
      }
    },
    onDeath(mob, attacker) {
      mob.custom.holding = false;
      mob.custom.holdTargetId = null;
      mob.custom.px = null;
      mob.custom.py = null;
      ES.giveLoot([{ k: 'rope', n: 3 }], attacker);
      this.onDeathVisual(mob);
    },
    onDeathVisual(mob) {
      if (typeof burstAt === 'function') burstAt(mob.x, mob.y, '#a9744a', 22, 110, 0.6);
      if (typeof toast === 'function') toast('🪢 Щупальце разорвано! +3 Верёвка');
    }
  });
})();