/* ============================================================
   RIF · СЕТЬ И ЦИКЛ: пакеты состояния/зеркала, шаги, всплески
   гребков, окружение игрока (env) и главный update.
   Ход плота авторитетен у хоста: travel (вдоль) и driftY (поперёк).
   Гость НИКОГДА не сбрасывает их на мягких пакетах — только
   плавно догоняет, поэтому плот не телепортируется.

   ЗЕРКАЛО: клетки плит (rtiles) применяются гостем только ПОСЛЕ
   первого sy-зеркала (RaftTiles.mirrorOK), а первое зеркало
   ставит плитки и клетки жёстким снимком — гость не видит
   «свой плот, перестраивающийся по плитке».
   ============================================================ */
'use strict';
let lastHostIslVer = 0;
let netA = 0, netVA = 0, hasNetA = false;
let lastDriftY = 0;
function getDriftY() {
  return (window.Raft && typeof window.Raft.driftY === 'function') ? window.Raft.driftY() : 0;
}
function packIslList() {
  return islands.map(i => [
    i.id, Math.round(i.wx), Math.round(i.y), i.seed, i.taken | 0,
    i.tier, Math.round(i.r), i.bio
  ]);
}
function raftNet() {
  const R = window.Raft;
  const m = (R && R.motion) ? R.motion() : { dy: 0, sv: 0, tf: Math.round(travel) };
  m.a = +RPO.a.toFixed(3);
  m.va = +RPO.va.toFixed(3);
  return m;
}
function applyRaftNet(m, hard) {
  if (!m) return;
  if (window.Raft && Raft.applyNet) Raft.applyNet(m, !!hard);
  if (typeof m.a === 'number' && isFinite(m.a)) netA = clamp(m.a, -0.3, 0.3);
  if (typeof m.va === 'number' && isFinite(m.va)) netVA = clamp(m.va, -3, 3);
  hasNetA = true;
  if (hard) { RPO.a = netA; RPO.va = netVA; }
}
function applyHostTravel(tr, snap) {
  if (!fin(tr)) return;
  if (snap) {
    travel = tr; travelBias = 0;
    if (window.Raft && Raft.resetMotion) Raft.resetMotion(tr);
    return;
  }
  const df = tr - travel;
  if (Math.abs(df) > 120) { travel = tr; travelBias = 0; }
  else travelBias = df;
}
function applyHostIslands(list, ver) {
  if (!Array.isArray(list)) return;
  if (typeof ver === 'number' && ver > 0) {
    if (ver < lastHostIslVer) return;
    lastHostIslVer = ver;
  }
  const isGuest = !!(typeof NET !== 'undefined' && NET && NET.on && !NET.host);
  const dy = getDriftY();
  const prevById = new Map(islands.map(i => [i.id, i]));
  islands = list.map(v => {
    const id = v[0], wx = v[1], y = v[2], seed = v[3], taken = (v[4] | 0);
    const opts = (v[5] || v[6] || v[7]) ? { tier: v[5], r: v[6], bio: v[7] } : undefined;
    const ex = prevById.get(id);
    const needRebuild = !ex || ex.seed !== seed || (opts && opts.bio && ex.bio !== opts.bio);
    const i = needRebuild ? makeIsland(id, wx, y, seed, taken, opts) : ex;
    i.id = id;
    i.wx = wx;
    i.seed = seed;
    i.taken = taken;
    if (opts && opts.r != null) i.r = opts.r;
    if (isGuest) {
      if (needRebuild || i._y0 == null) i._y0 = y + dy;
      i.y = i._y0 - dy;
    } else {
      i.y = y;
      i._y0 = y + dy;
    }
    i.x = i.wx - travel;
    return i;
  });
  if (islands.length) islSeq = Math.max(...islands.map(i => (+i.id || 0) + 1), 1);
}
const tilesMirrorOK = () => {
  const R = window.RaftTiles;
  return !R || typeof R.mirrorOK !== 'function' || R.mirrorOK();
};
function packSt() {
  const pkt = {
    tr: Math.round(travel),
    nx: Math.round(nextIsl),
    sq: islSeq,
    iv: islVer,
    isl: packIslList(),
    rf: raftNet(),
    w: wReady() ? WORLD.netState() : null
  };
  if (window.RaftTiles && typeof window.RaftTiles.pack === 'function') pkt.rtiles = window.RaftTiles.pack();
  return pkt;
}
function unpackSt(d) {
  if (!d) return;
  if (fin(d.tr)) applyHostTravel(d.tr, false);
  if (fin(d.nx)) nextIsl = d.nx;
  if (fin(d.sq)) islSeq = Math.max(1, d.sq | 0);
  if (Array.isArray(d.isl)) applyHostIslands(d.isl, d.iv);
  if (d.rf) applyRaftNet(d.rf, false);
  if (Array.isArray(d.rtiles) && tilesMirrorOK() &&
      window.RaftTiles && typeof window.RaftTiles.apply === 'function') {
    window.RaftTiles.apply(d.rtiles, false);
  }
  if (d.w && wReady()) {
    const k = d.w.k;
    if (Array.isArray(k) && (!fin(k[0]) || !fin(k[1]) || !fin(k[6]) || !fin(k[7]))) d.w.k = null;
    WORLD.applyState(d.w);
  }
}
function packSy() {
  const pkt = {
    tiles: [...S.tiles], got: S.got,
    invs: RNET ? RNET.INVS : {}, belts: RNET ? RNET.BELTS : {}, worns: RNET ? RNET.WORNS : {},
    lvs: UPG.getAll(), tr: Math.round(travel), nx: Math.round(nextIsl), sq: islSeq, iv: islVer, an: S.anchored ? 1 : 0,
    isl: packIslList(),
    rf: raftNet()
  };
  if (window.RaftTiles && typeof window.RaftTiles.pack === 'function') pkt.rtiles = window.RaftTiles.pack();
  return pkt;
}
function unpackSy(d) {
  if (!d || !Array.isArray(d.tiles)) return;
  INV.setSlots((d.invs && d.invs[ME.id]) || INV.newArr());
  INV.setBelt((d.belts && d.belts[ME.id]) || []);
  INV.setEquip((d.worns && d.worns[ME.id]) || {});
  UPG.setLevels((d.lvs && d.lvs[ME.id]) || UPG.newLevels());
  applyLook(); applyHold();
  S.tiles = new Set(d.tiles); S.got = d.got | 0; S.anchored = !!d.an;
  if (window.Raft && typeof window.Raft.touch === 'function') window.Raft.touch();
  const hard = (typeof mode === 'undefined') || mode !== 'play';
  if (fin(d.tr)) applyHostTravel(d.tr, hard);
  if (fin(d.nx)) nextIsl = d.nx;
  if (fin(d.sq)) islSeq = Math.max(1, d.sq | 0);
  if (Array.isArray(d.isl)) applyHostIslands(d.isl, d.iv);
  if (d.rf) applyRaftNet(d.rf, hard);
  if (window.RaftTiles && typeof window.RaftTiles.clearCells === 'function') {
    window.RaftTiles.clearCells();
    if (Array.isArray(d.rtiles) && typeof window.RaftTiles.apply === 'function') {
      window.RaftTiles.apply(d.rtiles, true);
    }
    if (typeof window.RaftTiles.markMirror === 'function') window.RaftTiles.markMirror();
  }
  ui();
}
function onEv(d) {
  const x = +d.x || 0, y = +d.y || 0, mine = d.who === ME.id;
  if (d.got) {
    if (mine) toast(NAME[d.k] + ': ' + (Object.keys(d.got).map(k => '+' + d.got[k] + ' ' + (NAME[k] || k)).join(', ') || 'пусто'));
    fx.push({ x, y, t: 0, txt: (mine ? '' : (d.nm || 'Друг') + ' · ') + (NAME[d.k] || d.k) });
  } else {
    const q = d.n || 1;
    if (mine) toast('+' + q + ' ' + (NAME[d.k] || d.k));
    fx.push({ x, y, t: 0, txt: '+' + q + ' ' + (NAME[d.k] || d.k) + (mine ? '' : ' · ' + (d.nm || 'Друг')) });
  }
}
function cleanSlots(arr) {
  const a = INV.newArr(); if (!Array.isArray(arr)) return a;
  for (let i = 0; i < arr.length && i < a.length; i++) {
    const s = arr[i];
    if (s && typeof s.k === 'string') a[i] = { k: s.k, n: clamp(s.n | 0 || 1, 1, 99), w: s.w && s.w.c ? { c: s.w.c, c2: s.w.c2 } : undefined };
  }
  return a;
}
function emitStep(side, onRaft, isl, spd, bare, fins) {
  const quiet = spd < 52, m = (quiet ? .55 : 1) * stepGain;
  const bio = onRaft ? 'wood' : (isl ? (isl.bio === 'rock' ? 'rock' : isl.bio === 'trash' ? 'trash' : 'sand') : 'sand');
  sfxMe(fins ? 'squelch' : (bare ? 'slap' : 'step'), bio, m, ME.x, ME.y);
  if (canNoise()) WORLD.noise(ME.x, ME.y, (onRaft ? .085 : .045) * (quiet ? .35 : 1) * (fins ? 1.25 : 1));
  parts.push({
    x: ME.x + side * 3.5, y: ME.y + 10, vx: (Math.random() - .5) * 10, vy: -6 - Math.random() * 8, g: 28,
    life: .4, max: .4, col: fins ? '#bfe6f5' : (bare ? '#e8d2b4' : (onRaft ? '#3a2412' : '#7a6644')), sz: fins ? 1.6 : 1.2
  });
}
function emitStroke(side, spd) {
  const f = (ME.f < 0) ? -1 : 1, S1 = 1.1;
  const bob = Math.sin(tm * 3.1) * 1.6 + Math.sin(tm * 5.7) * .4 + Math.sin(tm * 1.3) * .7;
  const hx = ME.x + side * 18 * f * S1;
  const hy = ME.y + (-4 + 10.5 + bob) * S1;
  const q = clamp(.45 + spd / 160, .4, 1);
  sfxMe('stroke', null, q, hx, hy);
  burstAt(hx, hy, '#bfeeff', 5, 70, .42);
  fx.push({ x: hx, y: hy, t: 0, ring: 1 });
}
const env = {
  keys: envKeys, joy: () => joy, ptr: () => null, view: () => ({ W, H, ZOOM }), cam,
  raftAt, islandAt, resolveIslandCollisions,
  swimMul: () => 1, airMax: () => 100, LOST_WARN, LOST_HURT, setAlert, toast, sfx, splash, raftSpeed,
  sfxMe: (n, k, q, x, y) => sfxMe(n, k, q, x, y),
  burst: (x, y, c, n, sp, l) => burstAt(x, y, c, n, sp, l),
  respawn: p => respawnPlayer(p),
  krakenHolds: p => !!(p && wReady() && WORLD.holds && WORLD.holds(p.id)),
  krakenPhase: () => {
    if (!wReady() || !WORLD.krakenPhase) return null;
    return WORLD.krakenPhase();
  },
  onDeath: p => {
    if (!p || p.id !== ME.id) return false;
    if (NET.on && !NET.host) return false;
    return !!(wReady() && WORLD.playerDied && WORLD.playerDied(p.id));
  }
};
let panicTimer = null, panicPhase = null, lastPanicHp = null;
function schedulePanicGrab() {
  if (panicPhase !== 'grab') return;
  const delay = 1000 + Math.random() * 2000;
  panicTimer = setTimeout(() => {
    const held = env.krakenHolds && env.krakenHolds(ME);
    const phase = env.krakenPhase ? env.krakenPhase() : null;
    if (held && !ME.dead && !ME.eaten && phase === 'grab') { triggerPanicBite(); schedulePanicGrab(); }
    else panicTimer = null;
  }, delay);
}
function startPanicGrab() {
  if (panicTimer) return;
  panicPhase = 'grab'; triggerPanicBite(); schedulePanicGrab();
}
function stopPanic() {
  if (panicTimer) { clearTimeout(panicTimer); panicTimer = null; }
  panicPhase = null; lastPanicHp = null;
}
function shiftIslands(driftY) {
  for (const isl of islands) {
    if (isl._y0 == null) isl._y0 = isl.y;
    isl.y = isl._y0 - driftY;
    isl.x = isl.wx - travel;
  }
}
function tickGuestLoot(dt, rs, curTravel, dY, curDriftY) {
  if (!lReady() || !LOOT || typeof LOOT.guestTick !== 'function') return;
  if (LOOT.guestTick.length >= 4) LOOT.guestTick(dt, curTravel, dY, curDriftY);
  else LOOT.guestTick(dt, curTravel);
}
const TOW_X = 1.6, TOW_Y = 2.2, TOW_MAX = 90;
const tow = { x: 0, y: 0 };
window.towFoam = [];
function towTick(dt, onRaft) {
  const bx = (window.RaftTools && RaftTools.speedBoost) ? RaftTools.speedBoost() : 0;
  const vy = (window.Raft && Raft.sideVel) ? Raft.sideVel() : 0;
  const vx = S.anchored ? 0 : bx;
  const k = Math.min(1, dt * 2);
  tow.x += ((onRaft ? clamp(vx * TOW_X, -TOW_MAX, TOW_MAX) : 0) - tow.x) * k;
  tow.y += ((onRaft ? clamp(vy * TOW_Y, -TOW_MAX, TOW_MAX) : 0) - tow.y) * k;
  const m = Math.hypot(vx, vy);
  if (m < 6 || Math.random() > dt * Math.min(40, m)) return;
  const alongX = Math.abs(vx) > Math.abs(vy);
  const ax = alongX ? -Math.sign(vx) : 0, ay = alongX ? 0 : -Math.sign(vy);
  const stern = [...S.tiles].map(t => t.split(',').map(Number)).filter(([a, b]) => !S.tiles.has((a + ax) + ',' + (b + ay)));
  if (!stern.length) return;
  const [a, b] = stern[Math.random() * stern.length | 0], j = (Math.random() - .5) * TS;
  towFoam.push({
    x: a * TS + ax * TS * .6 + (ax ? 0 : j), y: b * TS + ay * TS * .6 + (ay ? 0 : j),
    vx: -vx * 1.4, vy: -vy * 1.4, born: tm, sz: 1.4 + Math.random() * 1.6
  });
  if (towFoam.length > 80) towFoam.shift();
}
function applyGuestMobHolds(dt) {
  if (!NET || !NET.on || NET.host) return;
  const ES = window.EnemySystem;
  if (!ES || !Array.isArray(ES.mobs) || typeof ME === 'undefined' || !ME) return;
  const types = ES.types || {};
  for (const m of ES.mobs) {
    if (!m || m.dead || !m.custom || !m.custom.holding || m.custom.holdTargetId !== ME.id) continue;
    const def = types[m.type];
    if (def && typeof def.applyElasticHold === 'function') {
      def.applyElasticHold(m, dt, ME);
    }
  }
}
function update(dt) {
  syncVitals();
  playAcc += dt * 1000;
  const rs = raftSpeed();
  const isGuest = !!(NET && NET.on && !NET.host);
  const R = window.Raft;
  if (!isGuest && rs > 0.1) {
    let tiltT = 0;
    for (const k of S.tiles) {
      const [a, b] = k.split(',').map(Number);
      const wx = a * TS, wy = b * TS;
      for (const isl of islands) {
        if (Math.abs(wx - isl.x) > isl.r * 1.2 || Math.abs(wy - isl.y) > isl.r * 1.05) continue;
        const dx = wx - isl.x, dy = (wy - isl.y) / 0.82;
        const dist = Math.hypot(dx, dy);
        const shoreR = islR(isl, Math.atan2(dy, dx));
        if (dist < shoreR + TS * 0.5) {
          tiltT += (wy >= isl.y ? -1 : 1) * 0.18 * dt;
          if (RPO.bumpT <= 0) {
            RPO.bumpT = 0.28;
            sfxMe('step', 'wood', 0.35, wx, wy);
            burstAt(wx, wy, '#dff2fb', 3, 35, 0.3);
          }
        }
      }
    }
    RPO.va += tiltT;
  }
  if (RPO.bumpT > 0) RPO.bumpT -= dt;
  RPO.va *= Math.exp(-3.5 * dt);
  RPO.a = clamp(RPO.a + RPO.va * dt, -0.22, 0.22);
  RPO.a *= Math.exp(-0.6 * dt);
  if (isGuest && hasNetA) {
    const k = Math.min(1, dt * 4);
    RPO.a += (netA - RPO.a) * k;
    RPO.va += (netVA - RPO.va) * k;
  }
  const onRaftNow = !ME.eaten && raftAt(ME.x, ME.y);
  const dY = (R && R.tickMotion) ? R.tickMotion(dt, !isGuest) : 0;
  /* Не смещаем гостя по Y на dY при сходе с плота — иначе у него
     появляется паразитный дрейф вне плота. */
  if (dY && !onRaftNow && !isGuest) ME.y -= dY;
  if (!isGuest) {
    travel += rs * dt;
    if (travelBias) { const c = clamp(travelBias, -3.5 * dt, 3.5 * dt); travel += c; travelBias -= c; }
    genIslands();
    shiftIslands(R ? R.driftY() : 0);
  } else {
    if (travelBias) {
      const stepSpd = Math.max(30, Math.abs(travelBias) * 8);
      const c = clamp(travelBias, -stepSpd * dt, stepSpd * dt);
      travel += c; travelBias -= c;
    }
    shiftIslands(R ? R.driftY() : 0);
  }
  const curDriftY = getDriftY();
  const actualDY = (R && R.tickMotion) ? dY : (curDriftY - lastDriftY);
  lastDriftY = curDriftY;
  for (const p of allP()) {
    if ((p.immune || 0) > 0 && !p.dead) p.immune = Math.max(0, p.immune - dt);
    if (p.eaten) p.vx = p.vy = 0;
    if (p !== ME && p.dead && PLR.tickDeath && !NET.host) PLR.tickDeath(p, dt, null);
  }
  if ((!NET.on || NET.host) && wReady() && WORLD.dropDead) WORLD.dropDead();
  const isHeld = env.krakenHolds && env.krakenHolds(ME);
  const phase = env.krakenPhase ? env.krakenPhase() : null;
  if (isHeld && !ME.dead && !ME.eaten) {
    if (phase === 'grab' && panicPhase !== 'grab') {
      if (panicTimer) { clearTimeout(panicTimer); panicTimer = null; }
      startPanicGrab(); lastPanicHp = ME.hp;
    } else if (phase === 'maw') {
      if (panicPhase !== 'maw') {
        if (panicTimer) { clearTimeout(panicTimer); panicTimer = null; }
        panicPhase = 'maw'; lastPanicHp = ME.hp;
      }
      if (lastPanicHp !== null && ME.hp < lastPanicHp) triggerPanicBite();
      lastPanicHp = ME.hp;
    }
    if (!ME._panicStarted) ME._panicStarted = true;
  } else {
    if (ME._panicStarted) { ME._panicStarted = false; stopPanic(); }
    lastPanicHp = null;
  }
  if (ME.eaten) {
    if (tear) cancelTear(true);
    hold = null;
    if (RNET) RNET.tick(dt);
    if (lReady()) {
      if (!NET.on || NET.host) LOOT.simTick(dt, rs, travel, actualDY);
      else tickGuestLoot(dt, rs, travel, actualDY, curDriftY);
      LOOT.trailTick(dt, rs);
    }
    if (wReady()) WORLD.tick(dt);
    partsTick(dt);
    for (let i = fx.length - 1; i >= 0; i--) { fx[i].t += dt; if (fx[i].t > 1.2) fx.splice(i, 1); }
    shake = Math.max(0, shake - dt * 28);
    const kw = (wReady() && WORLD.krakenPos) ? WORLD.krakenPos() : null;
    cam.x += ((kw ? kw.x : ME.x) - cam.x) * Math.min(1, dt * 2.2);
    cam.y += ((kw ? kw.y : ME.y) - cam.y) * Math.min(1, dt * 2.2);
    return;
  }
  const res = PLR ? PLR.update(ME, dt, env) : { spd: 0, foot: 0, stroke: 0 };
  if (!fin(ME.x) || !fin(ME.y)) { ME.x = ME.y = ME.vx = ME.vy = 0; }
  if (ME.dead) {
    if (tear) cancelTear(true);
    hold = null; keys = {}; joy = null;
    syncHooks();
    shake = Math.max(0, shake - dt * 28);
    cam.x += (ME.x - cam.x) * Math.min(1, dt * 3);
    cam.y += (ME.y - cam.y) * Math.min(1, dt * 3);
    if (RNET) RNET.tick(dt);
    if (lReady()) {
      if (!NET.on || NET.host) LOOT.simTick(dt, rs, travel, actualDY);
      else tickGuestLoot(dt, rs, travel, actualDY, curDriftY);
      LOOT.trailTick(dt, rs);
    }
    if (wReady()) WORLD.tick(dt);
    partsTick(dt);
    for (let i = fx.length - 1; i >= 0; i--) { fx[i].t += dt; if (fx[i].t > 1.2) fx.splice(i, 1); }
    return;
  }
  if (res.foot && !tear) emitStep(res.foot, res.onRaft, res.isl, res.spd, res.bare, res.fins);
  if (res.stroke && !tear) emitStroke(res.stroke, res.spd);
  if (tear) {
    const moving = Math.hypot(ME.vx, ME.vy) > 26;
    const ok = (!tear.hold || down('tear')) && !moving && ME.hp > 0;
    if (!ok) cancelTear();
    else {
      tear.t += dt; tear.snd -= dt;
      if (tear.snd <= 0) { tear.snd = .13; sfxMe('tear', null, 1, ME.x, ME.y); }
      const u = clamp(tear.t / tear.dur, 0, 1);
      ME.tear = { k: tear.item.k, w: tear.item.w, u };
      if (Math.random() < dt * (14 + u * 22)) {
        const a = Math.random() * TAU, sp = 20 + Math.random() * 45;
        parts.push({
          x: ME.x + (Math.random() - .5) * 10, y: ME.y - 6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 14, g: 70,
          life: .5 + Math.random() * .4, max: .9, col: Math.random() < .5 ? '#d9dde0' : '#eef3f7', sz: 1 + Math.random() * 1.4
        });
      }
      if (tear.t >= tear.dur) finishTear();
    }
  } else if (ME.tear) ME.tear = null;
  if (ME.act && ME.act.kind === 'thrust') {
    const u = ME.act.t / ME.act.dur;
    if (PLR && u > .18 && u < .62) {
      const tp = PLR.spearTip(ME, tm);
      if (Math.random() < dt * 44) parts.push({
        x: tp.x, y: tp.y, vx: (Math.random() - .5) * 22, vy: (Math.random() - .5) * 22,
        g: 0, life: .2, max: .2, col: ME.sw ? '#dff2fb' : '#eaf7ff', sz: 1.1
      });
    }
    if (!ME.act.done && u >= .46) { ME.act.done = true; spearImpact(); }
  }
  if (hold) {
    const ok = mouseDown && holdsTool(ME.id, 'hammer') && S.tiles.has(hold.k) && S.tiles.size > 1 &&
      inReach(hold.tx, hold.ty) && !tear;
    if (!ok) hold = null;
    else {
      hold.t += dt; hold.next -= dt;
      if (hold.next <= 0) { hold.next = SWING_EVERY; hammerSwing(hold.tx, hold.ty); }
      if (hold.t >= HOLD_DEL) {
        const h = hold; hold = null;
        if (NET.on && !NET.host) NET.send('act', { a: 'tile', tx: h.tx, ty: h.ty, mode: 'del', from: ME.id });
        else breakTile(h.tx, h.ty, ME.id);
      }
    }
  }
  syncHooks();
  audioTick(res.sw ? Math.min(1, res.spd / 85) * .4 : 0);
  shake = Math.max(0, shake - dt * 28);
  towTick(dt, onRaftNow);
  cam.x += (ME.x - tow.x - cam.x) * Math.min(1, dt * 5);
  cam.y += (ME.y - tow.y - cam.y) * Math.min(1, dt * 5);
  if (!fin(cam.x) || !fin(cam.y)) { cam.x = ME.x; cam.y = ME.y; }
  if (RNET) RNET.tick(dt);
  applyGuestMobHolds(dt);
  if (lReady()) {
    if (!NET.on || NET.host) LOOT.simTick(dt, rs, travel, actualDY);
    else tickGuestLoot(dt, rs, travel, actualDY, curDriftY);
    LOOT.trailTick(dt, rs);
  }
  if (wReady()) WORLD.tick(dt);
  partsTick(dt);
  for (let i = fx.length - 1; i >= 0; i--) { fx[i].t += dt; if (fx[i].t > 1.2) fx.splice(i, 1); }
  syncVitals();
}