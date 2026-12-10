/* ============================================================
   RIF · ОСТРОВ ПАУКОВ (spider_island.js)
   Подключается после core_5.js, world.js, render_6.js, gameplay_2.js, input.js
   ============================================================ */
(function(){
'use strict';

const CFG = {
  DETECT_RANGE: 235,
  LOSE_RANGE: 330,
  ATTACK_RANGE: 30,
  SPIDER_SPEED: 122,
  CHASE_MULT: 1.5,
  SPIDER_HP: 100,        // 3 удара копья по 34 урона
  SPEAR_DMG: 34,
  BITE_MIN: 15,          // укус 15..25 HP
  BITE_MAX: 25,
  BITE_CD: 1.05,
  WEB_HP: 68,            // 2 удара копья по паутине
  SPEAR_REACH: 64,
  SPEAR_CD: 0.32,
  ISLAND_R: 220
};

const STATE = {
  spiders: [],
  chests: [],
  webs: [],
  spearCd: 0,
  spearSwing: 0,
  spearAngle: 0,
  gloom: 0,
  seededIds: new Set()
};

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);

function ensureSpiderIsland() {
  if (typeof islands === 'undefined' || !Array.isArray(islands)) return null;
  let sp = islands.find(i => i && i.bio === 'spider');
  if (!sp) {
    const tr = (typeof travel === 'number' && isFinite(travel)) ? travel : 0;
    const wx = (typeof nextIsl === 'number' && isFinite(nextIsl) && nextIsl > tr + 400)
      ? Math.min(nextIsl, tr + 1100)
      : tr + 950;
    const y = (typeof ME !== 'undefined' && ME && typeof ME.y === 'number') ? ME.y : 0;
    const seed = 13.37;
    sp = {
      id: 90001,
      wx,
      y,
      x: wx - tr,
      r: CFG.ISLAND_R,
      seed,
      tier: 'medium',
      landmark: true,
      bio: 'spider',
      name: 'Остров пауков',
      ic: '🕷️',
      bias: { rope: 12, cloth: 10, scrap: 8, crate: 5 },
      taken: 0,
      _seeded: true
    };
    islands.push(sp);
  }
  if (!STATE.seededIds.has(sp.id)) {
    populateIsland(sp);
    STATE.seededIds.add(sp.id);
  }
  return sp;
}

function populateIsland(isl) {
  STATE.spiders = [];
  STATE.chests = [];
  STATE.webs = [];

  const wx = isl.wx || 0;
  const wy = isl.y || 0;
  const r = isl.r || CFG.ISLAND_R;

  // 5 быстрых пауков (мировые координаты wx, wy)
  const count = 5;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + rand(-0.25, 0.25);
    const dist = rand(r * 0.25, r * 0.72);
    const hx = wx + Math.cos(ang) * dist;
    const hy = wy + Math.sin(ang) * dist * 0.82;
    STATE.spiders.push({
      id: 'sp_' + i,
      x: hx,
      y: hy,
      homeX: hx,
      homeY: hy,
      angle: ang + Math.PI,
      hp: CFG.SPIDER_HP,
      maxHp: CFG.SPIDER_HP,
      biteCd: 0,
      hitFlash: 0,
      stride: rand(0, Math.PI * 2),
      alert: false,
      patrolTimer: rand(0.6, 2.2),
      patrolAngle: rand(0, Math.PI * 2),
      dead: false
    });
  }

  // 3 сундука с лутом под паутиной
  const lootPool = [
    { k: 'scrap', n: 6 },
    { k: 'rope', n: 4 },
    { k: 'cloth', n: 4 },
    { k: 'wood', n: 5 },
    { k: 'anchor', n: 1 },
    { k: 'raft_kit', n: 1 }
  ];

  for (let i = 0; i < 3; i++) {
    const ang = -0.8 + i * 0.8 + rand(-0.15, 0.15);
    const dist = rand(r * 0.22, r * 0.58);
    const x = wx + Math.cos(ang) * dist;
    const y = wy + Math.sin(ang) * dist * 0.82;
    const a = lootPool[(i * 2) % lootPool.length];
    const b = lootPool[(i * 2 + 1) % lootPool.length];

    STATE.chests.push({
      id: 'ch_' + i,
      x,
      y,
      opened: false,
      loot: [
        { k: a.k, n: a.n + (i % 2) },
        { k: b.k, n: Math.max(1, Math.floor(b.n / 2)) }
      ],
      webId: 'web_' + i
    });

    STATE.webs.push({
      id: 'web_' + i,
      x,
      y,
      r: 24,
      hp: CFG.WEB_HP,
      maxHp: CFG.WEB_HP,
      broken: false,
      hitFlash: 0
    });
  }
}

function hurtPlayer(dmg) {
  if (typeof ME === 'undefined' || !ME || ME.dead || ME.eaten || (ME.immune || 0) > 0) return;
  if (typeof ME.hp === 'number') {
    ME.hp = Math.max(0, ME.hp - dmg);
    if (ME.hp <= 0 && typeof playerDied === 'function') {
      playerDied(ME.id);
    } else if (ME.hp <= 0) {
      ME.dead = true;
    }
  }
  if (typeof shake === 'number') shake = Math.max(shake, 6);
  if (typeof burstAt === 'function') burstAt(ME.x, ME.y, '#c0392b', 8, 95, 0.45);
  if (typeof sfx === 'function') {
    try { sfx('nibble'); } catch (_) {}
  }
  if (typeof fx !== 'undefined' && Array.isArray(fx)) {
    fx.push({ x: ME.x, y: ME.y - 16, t: 0, txt: '-' + dmg + ' HP' });
  }
  if (typeof toast === 'function') toast('🕷️ Паук укусил! −' + dmg + ' HP');
}

function giveItem(k, n) {
  if (typeof placePlayer === 'function' && typeof ME !== 'undefined' && ME) {
    const left = placePlayer(ME.id, [{ k, n }]);
    if (left.length && typeof lReady === 'function' && lReady() && LOOT.dropNearPlayer) {
      LOOT.dropNearPlayer(left[0], ME);
    }
    if (typeof INV !== 'undefined' && INV && INV.refresh) INV.refresh();
    return true;
  }
  return false;
}

function openChest(ch) {
  if (!ch || ch.opened) return;
  ch.opened = true;
  const labels = [];
  for (const item of ch.loot) {
    giveItem(item.k, item.n);
    const name = (typeof NAME !== 'undefined' && NAME[item.k]) || item.k;
    labels.push(name + ' ×' + item.n);
  }
  if (typeof burstAt === 'function') burstAt(ch.x, ch.y, '#ffd76a', 14, 80, 0.55);
  if (typeof fx !== 'undefined' && Array.isArray(fx)) {
    fx.push({ x: ch.x, y: ch.y - 14, t: 0, txt: '🧰 ' + labels.join(', ') });
  }
  if (typeof sfx === 'function') {
    try { sfx('up'); } catch (_) {}
  }
  if (typeof toast === 'function') toast('🧰 Сундук открыт: ' + labels.join(', '));
}

function strikeAt(wx, wy) {
  if (typeof ME === 'undefined' || !ME || ME.dead || ME.eaten) return false;
  if (STATE.spearCd > 0) return false;

  const aimX = (typeof wx === 'number' && isFinite(wx)) ? wx : (ME.x + 28);
  const aimY = (typeof wy === 'number' && isFinite(wy)) ? wy : ME.y;
  STATE.spearAngle = Math.atan2(aimY - ME.y, aimX - ME.x);
  STATE.spearCd = CFG.SPEAR_CD;
  STATE.spearSwing = 1;

  const tx = ME.x + Math.cos(STATE.spearAngle) * 26;
  const ty = ME.y + Math.sin(STATE.spearAngle) * 26;

  // 1. Сначала рубим паутину над сундуками
  for (const web of STATE.webs) {
    if (web.broken) continue;
    if (Math.hypot(web.x - tx, web.y - ty) <= web.r + 22 || Math.hypot(web.x - ME.x, web.y - ME.y) <= CFG.SPEAR_REACH) {
      web.hp -= CFG.SPEAR_DMG;
      web.hitFlash = 0.18;
      if (typeof burstAt === 'function') burstAt(web.x, web.y, '#e8eef5', 8, 60, 0.4);
      if (web.hp <= 0) {
        web.broken = true;
        if (typeof toast === 'function') toast('🕸️ Паутина срублена! Подойди или кликни по сундуку');
      } else if (typeof toast === 'function') {
        toast('🕸️ Рубим паутину копьём...');
      }
      return true;
    }
  }

  // 2. Затем бьём пауков (3 удара по 34 урона = 100 HP)
  for (const sp of STATE.spiders) {
    if (sp.dead) continue;
    if (Math.hypot(sp.x - tx, sp.y - ty) <= 28 || Math.hypot(sp.x - ME.x, sp.y - ME.y) <= CFG.SPEAR_REACH) {
      sp.hp -= CFG.SPEAR_DMG;
      sp.hitFlash = 0.18;
      const kb = Math.atan2(sp.y - ME.y, sp.x - ME.x);
      sp.x += Math.cos(kb) * 11;
      sp.y += Math.sin(kb) * 11;

      if (typeof burstAt === 'function') burstAt(sp.x, sp.y, '#8a3a52', 10, 110, 0.45);
      if (typeof fx !== 'undefined' && Array.isArray(fx)) {
        fx.push({ x: sp.x, y: sp.y - 14, t: 0, txt: '−' + CFG.SPEAR_DMG });
      }

      if (sp.hp <= 0) {
        sp.dead = true;
        giveItem('rope', 2);
        if (typeof burstAt === 'function') burstAt(sp.x, sp.y, '#24142b', 16, 90, 0.6);
        if (typeof toast === 'function') toast('🕷️ Паук убит! (+2 Верёвка)');
      }
      return true;
    }
  }

  // 3. Открытие сундука без паутины
  for (const ch of STATE.chests) {
    if (ch.opened) continue;
    const web = STATE.webs.find(w => w.id === ch.webId);
    if (Math.hypot(ch.x - ME.x, ch.y - ME.y) <= CFG.SPEAR_REACH + 16) {
      if (web && !web.broken) {
        if (typeof toast === 'function') toast('🕸️ Сначала убей паутину ударами копья');
        return true;
      }
      openChest(ch);
      return true;
    }
  }

  return false;
}

function updateSpiderIsland(dt) {
  if (STATE.spearCd > 0) STATE.spearCd = Math.max(0, STATE.spearCd - dt);
  if (STATE.spearSwing > 0) STATE.spearSwing = Math.max(0, STATE.spearSwing - dt * 5);

  const isl = ensureSpiderIsland();
  if (!isl || typeof ME === 'undefined' || !ME) {
    STATE.gloom = Math.max(0, STATE.gloom - dt * 2);
    return;
  }

  const islX = (typeof isl.x === 'number') ? isl.x : ((isl.wx || 0) - (travel || 0));
  const islY = isl.y || 0;
  const distIsl = Math.hypot(ME.x - islX, ME.y - islY);
  const onIsl = distIsl <= (isl.r || CFG.ISLAND_R) + 50;

  STATE.gloom += ((onIsl ? 1 : 0) - STATE.gloom) * Math.min(1, dt * 3.5);

  for (const sp of STATE.spiders) {
    if (sp.dead) continue;
    if (sp.biteCd > 0) sp.biteCd = Math.max(0, sp.biteCd - dt);
    if (sp.hitFlash > 0) sp.hitFlash = Math.max(0, sp.hitFlash - dt);

    const dx = ME.x - sp.x;
    const dy = ME.y - sp.y;
    const d = Math.hypot(dx, dy);

    if (!sp.alert && onIsl && d <= CFG.DETECT_RANGE && !ME.dead && !ME.eaten) {
      sp.alert = true;
    } else if (sp.alert && (d > CFG.LOSE_RANGE || !onIsl || ME.dead)) {
      sp.alert = false;
    }

    let speed = 0;
    if (sp.alert && !ME.dead && !ME.eaten) {
      sp.angle = Math.atan2(dy, dx);
      if (d > CFG.ATTACK_RANGE * 0.72) {
        speed = CFG.SPIDER_SPEED * CFG.CHASE_MULT;
        sp.x += Math.cos(sp.angle) * speed * dt;
        sp.y += Math.sin(sp.angle) * speed * dt;
      }
      if (d <= CFG.ATTACK_RANGE && sp.biteCd <= 0) {
        sp.biteCd = CFG.BITE_CD;
        const dmg = Math.round(rand(CFG.BITE_MIN, CFG.BITE_MAX));
        hurtPlayer(dmg);
      }
    } else {
      sp.patrolTimer -= dt;
      if (sp.patrolTimer <= 0) {
        sp.patrolTimer = rand(1.1, 2.5);
        const hd = Math.hypot(sp.homeX - sp.x, sp.homeY - sp.y);
        sp.patrolAngle = hd > 60
          ? Math.atan2(sp.homeY - sp.y, sp.homeX - sp.x)
          : rand(0, Math.PI * 2);
      }
      sp.angle = sp.patrolAngle;
      speed = CFG.SPIDER_SPEED * 0.45;
      sp.x += Math.cos(sp.angle) * speed * dt;
      sp.y += Math.sin(sp.angle) * speed * dt;
    }

    if (speed > 1) sp.stride += dt * (speed * 0.14);
  }

  for (const w of STATE.webs) {
    if (w.hitFlash > 0) w.hitFlash = Math.max(0, w.hitFlash - dt);
  }
}

function drawSpiderEntity(g, sp) {
  const X = (typeof sx === 'function') ? sx(sp.x) : sp.x;
  const Y = (typeof sy === 'function') ? sy(sp.y) : sp.y;

  g.save();
  g.translate(X, Y);
  g.rotate(sp.angle);

  g.fillStyle = 'rgba(8, 5, 12, 0.45)';
  g.beginPath();
  g.ellipse(0, 3, 13, 8.5, 0, 0, Math.PI * 2);
  g.fill();

  const legAngles = [-1.15, -0.55, 0.55, 1.15];
  g.lineCap = 'round';
  g.lineJoin = 'round';

  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const phase = sp.stride + i * 1.45 + (side > 0 ? Math.PI : 0);
      const swing = Math.sin(phase) * 0.28;
      const lift = Math.max(0, Math.cos(phase)) * 3.2;

      const baseA = side * Math.abs(legAngles[i]) + swing * 0.45;
      const kneeX = Math.cos(baseA) * 9.5;
      const kneeY = Math.sin(baseA) * 9.5 - lift * 0.6;
      const tipX = Math.cos(baseA + swing * 0.55) * 16.5;
      const tipY = Math.sin(baseA + swing * 0.55) * 16.5 - lift;

      g.strokeStyle = sp.hitFlash > 0 ? '#ffd6d6' : '#140f17';
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(side * 3, (i - 1.5) * 2.2);
      g.lineTo(kneeX, kneeY);
      g.lineTo(tipX, tipY);
      g.stroke();

      g.strokeStyle = sp.hitFlash > 0 ? '#ffffff' : '#3a2b42';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(kneeX, kneeY);
      g.lineTo(tipX, tipY);
      g.stroke();
    }
  }

  g.fillStyle = sp.hitFlash > 0 ? '#ff6b6b' : '#1b1320';
  g.strokeStyle = '#0c080e';
  g.lineWidth = 1.2;
  g.beginPath();
  g.ellipse(-6.5, 0, 8.2, 6.4, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  g.fillStyle = sp.hitFlash > 0 ? '#ffe3e3' : '#7a1c24';
  g.beginPath();
  g.ellipse(-6.5, 0, 3.2, 1.8, 0, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = sp.hitFlash > 0 ? '#ff9e9e' : '#261b2d';
  g.beginPath();
  g.ellipse(2.2, 0, 5.2, 4.4, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  g.fillStyle = sp.alert ? '#ff3b30' : '#d97706';
  g.beginPath();
  g.arc(5.6, -1.6, 1.15, 0, Math.PI * 2);
  g.arc(5.6, 1.6, 1.15, 0, Math.PI * 2);
  g.fill();

  g.restore();

  if (sp.hp < sp.maxHp) {
    const bw = 24, bh = 3.5;
    const ratio = clamp(sp.hp / sp.maxHp, 0, 1);
    g.fillStyle = 'rgba(0,0,0,0.65)';
    g.fillRect(X - bw / 2, Y - 20, bw, bh);
    g.fillStyle = '#e03131';
    g.fillRect(X - bw / 2, Y - 20, bw * ratio, bh);
  }
}

function drawChestEntity(g, ch, web) {
  const X = (typeof sx === 'function') ? sx(ch.x) : ch.x;
  const Y = (typeof sy === 'function') ? sy(ch.y) : ch.y;

  g.save();
  g.translate(X, Y);
  g.fillStyle = 'rgba(0,0,0,0.4)';
  g.beginPath();
  g.ellipse(0, 7, 13, 6, 0, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = ch.opened ? '#4a3728' : '#7c4d25';
  g.strokeStyle = '#1e1209';
  g.lineWidth = 1.4;
  g.beginPath();
  g.roundRect(-11, -7, 22, 14, 3);
  g.fill();
  g.stroke();

  if (!ch.opened) {
    g.fillStyle = '#e5b84b';
    g.fillRect(-2.2, -1.5, 4.4, 4);
  }
  g.restore();

  if (web && !web.broken) {
    g.save();
    g.translate(X, Y);
    const r = web.r;
    g.strokeStyle = web.hitFlash > 0 ? 'rgba(255,255,255,0.95)' : 'rgba(225,232,240,0.74)';
    g.lineWidth = 1.3;
    const spokes = 8;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      g.stroke();
    }
    for (const ring of [0.35, 0.68, 1.0]) {
      g.beginPath();
      for (let i = 0; i <= spokes; i++) {
        const a = (i / spokes) * Math.PI * 2;
        const px = Math.cos(a) * r * ring;
        const py = Math.sin(a) * r * ring;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.stroke();
    }
    g.restore();
  }
}

// Подключаемся к drawIslandGround в render_6.js
const _drawIslandGround = window.drawIslandGround;
if (typeof _drawIslandGround === 'function') {
  window.drawIslandGround = function(isl, propQueue) {
    if (isl && isl.bio === 'spider') {
      const X = sx(isl.x), Y = sy(isl.y), R = isl.r;
      if (X < -R * 2.2 - W * 0.6 || X > W * 1.6 + R * 2.2 || Y < -R * 2.2 - H * 0.6 || Y > H * 1.6 + R * 2.2) return;
      g.save();
      g.translate(X, Y);

      g.fillStyle = 'rgba(4, 18, 28, 0.45)';
      traceIslandPath(g, isl, 1.05, 10);
      g.fill();

      const mg = g.createLinearGradient(-R * 0.4, -R * 0.9, R * 0.4, R * 0.9);
      mg.addColorStop(0, '#3a2d42');
      mg.addColorStop(0.55, '#241b2b');
      mg.addColorStop(1, '#140f1a');
      g.fillStyle = mg;
      traceIslandPath(g, isl, 1, 0);
      g.fill();
      g.strokeStyle = 'rgba(110, 32, 48, 0.55)';
      g.lineWidth = 2;
      g.stroke();
      g.restore();

      for (const ch of STATE.chests) {
        const web = STATE.webs.find(w => w.id === ch.webId);
        drawChestEntity(g, ch, web);
      }
      for (const sp of STATE.spiders) {
        if (!sp.dead) drawSpiderEntity(g, sp);
      }
      return;
    }
    return _drawIslandGround.apply(this, arguments);
  };
}

// Подключаемся к spearImpact в gameplay_2.js
const _spearImpact = window.spearImpact;
if (typeof _spearImpact === 'function') {
  window.spearImpact = function() {
    const tip = (typeof PLR !== 'undefined' && PLR && PLR.spearTip && typeof ME !== 'undefined')
      ? PLR.spearTip(ME, typeof tm === 'number' ? tm : 0)
      : null;
    const hitSpiderOrWeb = strikeAt(tip ? tip.x : undefined, tip ? tip.y : undefined);
    if (hitSpiderOrWeb) {
      if (typeof shake === 'number') shake = Math.max(shake, 4.5);
      return;
    }
    return _spearImpact.apply(this, arguments);
  };
}

// Подключаемся к drawOverlay в render_6.js для мрачной виньетки на острове пауков
const _drawOverlay = window.drawOverlay;
if (typeof _drawOverlay === 'function') {
  window.drawOverlay = function() {
    _drawOverlay.apply(this, arguments);
    if (STATE.gloom > 0.01 && typeof W === 'number' && typeof H === 'number') {
      g.save();
      const vg = g.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.2, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
      vg.addColorStop(0, 'rgba(20, 8, 28, ' + (0.12 * STATE.gloom).toFixed(3) + ')');
      vg.addColorStop(1, 'rgba(7, 3, 12, ' + (0.55 * STATE.gloom).toFixed(3) + ')');
      g.fillStyle = vg;
      g.fillRect(0, 0, W, H);
      g.restore();
    }
  };
}

// Клик по пауку/паутине/сундуку с копьём или клавиши Space / KeyF
if (typeof cv !== 'undefined' && cv) {
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || typeof mode === 'undefined' || mode !== 'play') return;
    if (typeof ME === 'undefined' || !ME || ME.dead || ME.eaten) return;
    if (typeof holdsTool !== 'function' || !holdsTool(ME.id, 'spear')) return;
    if (typeof s2w !== 'function') return;
    const p = s2w(e.clientX, e.clientY);
    const near =
      STATE.spiders.some(s => !s.dead && Math.hypot(s.x - p.x, s.y - p.y) <= 44) ||
      STATE.webs.some(w => !w.broken && Math.hypot(w.x - p.x, w.y - p.y) <= 44) ||
      STATE.chests.some(c => !c.opened && Math.hypot(c.x - p.x, c.y - p.y) <= 44);
    if (near && typeof startThrust === 'function') {
      startThrust(Math.atan2(p.y - ME.y, p.x - ME.x));
    }
  }, true);
}

addEventListener('keydown', e => {
  if (typeof mode !== 'undefined' && mode !== 'play') return;
  if (e.code === 'Space' || e.code === 'KeyF') {
    if (typeof holdsTool === 'function' && typeof ME !== 'undefined' && ME && holdsTool(ME.id, 'spear')) {
      if (typeof startThrust === 'function') startThrust(0);
      strikeAt();
    }
  }
});

// Шаг обновления логики пауков синхронно с кадрами игры
(function loop() {
  let prev = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000));
    prev = now;
    if (typeof mode === 'undefined' || mode === 'play') {
      updateSpiderIsland(dt);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();

window.RaftSpiderIsland = {
  state: STATE,
  strikeAt,
  ensureSpiderIsland
};
})();