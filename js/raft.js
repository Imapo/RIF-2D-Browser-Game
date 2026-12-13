/* ============================================================
   RIF · ПЛОТ: сетка плит, геометрия, установка секций/якорей,
   разбор плит, наведение/подсветка и отрисовка плота.

   Плот ВСЕГДА стоит в (0,0). Движение мира:
     travel — продольный одометр (мир едет влево),
     driftY — поперечный одометр (мир едет вверх/вниз).
   Поэтому raftAt/inReach/якорь/dR/цель «плот» не требуют
   никаких смещений и работают на любой дистанции.
   ============================================================ */
(function(){
'use strict';

const TS = 44;
const RAFT_SPEED = 26;
const TILE_COST = {wood: 4, rope: 1};
const REACH = 150;

const BACK_MAX  = 20;    // предел заднего хода, px/s
const SIDE_MAX  = 1500;  // поперечный коридор судоходства, px
const SIDE_VMAX = 150;
const SIDE_TAU  = 1.6;   // затухание поперечной скорости, с

const S = (typeof window.S === 'object' && window.S) ? window.S : {tiles: new Set(), got: 0, anchored: false};
if (!(S.tiles instanceof Set)) S.tiles = new Set();
if (typeof S.anchored !== 'boolean') S.anchored = false;
window.S = S;

let driftY = 0, sideV = 0, travelFloor = 0;
let netDY = 0, netSV = 0, hasNet = false;

const cl = (v, a, b) => v < a ? a : v > b ? b : v;
const trav = () => (typeof travel === 'number' && isFinite(travel)) ? travel : 0;
const reverseBudget = () => (typeof viewR === 'number' && isFinite(viewR) ? viewR : 600) + 1700;

function startTiles(){
  const s = new Set();
  for (let x = -1; x <= 1; x++) for (let y = 0; y <= 1; y++) s.add(x + ',' + y);
  return s;
}
if (S.tiles.size === 0) S.tiles = startTiles();

const raftAt = (x, y) => S.tiles.has(Math.round(x / TS) + ',' + Math.round(y / TS));
const inReach = (tx, ty) => Math.hypot(ME.x - tx * TS, ME.y - ty * TS) < REACH;
const isAdj = (tx, ty) => [[1,0],[-1,0],[0,1],[0,-1]].some(d => S.tiles.has((tx + d[0]) + ',' + (ty + d[1])));

/* ---------- берег ----------
   Плот стоит в (0,0), а едет мир, поэтому «столкновение» — это запрет
   такого сдвига мира, при котором остров заезжает под плиты. */
const PROBE = [-.5, 0, .5];
/* насколько плиты залезут в острова, если прибавить mx к travel и my к driftY */
function shorePen(mx, my){
  if (typeof islands === 'undefined' || typeof islR !== 'function') return 0;
  let pen = 0;
  for (const isl of islands){
    const ix = isl.x - mx, iy = isl.y - my, reach = isl.r * 1.6 + TS;
    for (const k of S.tiles){
      const [a, b] = k.split(',').map(Number);
      if (Math.abs(a * TS - ix) > reach || Math.abs(b * TS - iy) > reach) continue;
      for (const u of PROBE) for (const v of PROBE){
        const dx = (a + u) * TS - ix, dy = ((b + v) * TS - iy) / .82;
        const d = Math.hypot(dx, dy), r = islR(isl, Math.atan2(dy, dx));
        if (d < r) pen += r - d;
      }
    }
  }
  return pen;
}
/* можно двигаться, если не залезаем глубже (так из наложения всегда можно выйти) */
const canMove = (mx, my) => shorePen(mx, my) <= shorePen(0, 0) + .01;

/* Ход плота: базовый дрейф + импульс весла.
   Назад можно, пока не упёрлись в границу уже удалённых островов. */
function raftSpeed(){
  if (S.anchored) return 0;
  let b = 0;
  const T = window.RaftTools;
  if (T && typeof T.speedBoost === 'function'){
    const v = T.speedBoost();
    if (typeof v === 'number' && isFinite(v)) b = v;
  }
  let v = RAFT_SPEED + b;
  if (trav() <= travelFloor + .5) v = Math.max(0, v);
  v = cl(v, -BACK_MAX, RAFT_SPEED * 2.4);
  if (v && !canMove(v * .05, 0)) return 0; // упёрлись в берег
  return v;
}

function pushSide(v){
  if (S.anchored || !isFinite(v)) return;
  sideV = cl(sideV + v, -SIDE_VMAX, SIDE_VMAX);
}
function resetMotion(tr){
  driftY = 0; sideV = 0; hasNet = false; netDY = 0; netSV = 0;
  travelFloor = typeof tr === 'number' && isFinite(tr) ? tr : trav();
}
function motion(){
  return {dy: +driftY.toFixed(1), sv: +sideV.toFixed(1), tf: Math.round(travelFloor)};
}
function applyNet(m, hard){
  if (!m) return;
  if (typeof m.tf === 'number' && isFinite(m.tf)) travelFloor = Math.max(travelFloor, m.tf);
  const dy = typeof m.dy === 'number' && isFinite(m.dy) ? cl(m.dy, -SIDE_MAX, SIDE_MAX) : 0;
  const sv = typeof m.sv === 'number' && isFinite(m.sv) ? cl(m.sv, -SIDE_VMAX, SIDE_VMAX) : 0;
  if (hard){ driftY = dy; sideV = sv; hasNet = false; }
  else { netDY = dy; netSV = sv; hasNet = true; }
}
/* шаг поперечного движения; возвращает сдвиг мира за кадр */
function tickMotion(dt, isHost){
  const y0 = driftY;
  if (isHost){
    travelFloor = Math.max(travelFloor, trav() - reverseBudget());
    driftY = cl(driftY + sideV * dt, -SIDE_MAX, SIDE_MAX);
    if (driftY <= -SIDE_MAX || driftY >= SIDE_MAX) sideV *= .25;
    sideV *= Math.exp(-dt / SIDE_TAU);
    if (Math.abs(sideV) < .3) sideV = 0;
    if (driftY !== y0 && !canMove(0, driftY - y0)){ driftY = y0; sideV = 0; } // берег сбоку
  } else {
    driftY += sideV * dt;
    sideV *= Math.exp(-dt / SIDE_TAU);
    if (hasNet){
      const k = Math.min(1, dt * 4);
      driftY += (netDY - driftY) * k;
      sideV += (netSV - sideV) * k;
    }
    driftY = cl(driftY, -SIDE_MAX * 1.1, SIDE_MAX * 1.1);
  }
  return driftY - y0;
}

function takeItemFrom(from, k, n){
  if (from === ME.id){
    if (INV.countAll(k) < n) return false;
    INV.takeAll(k, n); INV.refresh(); return true;
  }
  const rec = recOf(from);
  let need = n;
  for (const arr of [rec.belt, rec.grid]){
    for (let i = 0; i < arr.length && need > 0; i++){
      const s = arr[i];
      if (s && s.k === k && !s.w){ const t = Math.min(s.n, need); s.n -= t; need -= t; if (s.n <= 0) arr[i] = null; }
    }
  }
  dirty = true;
  return need === 0;
}

function placeKitTile(tx, ty, from){
  const k = tx + ',' + ty, mine = from === ME.id;
  if (Math.abs(tx) > 30 || Math.abs(ty) > 30 || S.tiles.has(k)) return false;
  if (!isAdj(tx, ty)){ if (mine){ toast('Секция должна примыкать к плоту'); sfx('no'); } return false; }
  if (mine && !inReach(tx, ty)) return false;
  if (!takeItemFrom(from, 'raft_kit', 1)){ if (mine){ toast('Нет секции плота в инвентаре'); sfx('no'); } return false; }
  S.tiles.add(k);
  sfxAt('build', null, 1, tx * TS, ty * TS, 'world', NET.on);
  splashLocal(tx * TS, ty * TS);
  burstAt(tx * TS, ty * TS, '#c18d58', 8, 80, .5);
  if (canNoise()) WORLD.noise(tx * TS, ty * TS, .22);
  if (mine) toast('🪵 Секция установлена');
  dirty = true; ui();
  return true;
}

function placeAnchorTile(tx, ty, from){
  const k = tx + ',' + ty, mine = from === ME.id;
  if (Math.abs(tx) > 30 || Math.abs(ty) > 30 || S.tiles.has(k)) return false;
  if (!isAdj(tx, ty)){ if (mine){ toast('Якорь должен примыкать к плоту'); sfx('no'); } return false; }
  if (mine && !inReach(tx, ty)) return false;
  if (!takeItemFrom(from, 'anchor', 1)){ if (mine){ toast('Нет якоря в инвентаре'); sfx('no'); } return false; }
  S.tiles.add(k);
  if (window.RaftAnchor) RaftAnchor.addCell(k);
  sfxAt('anchorMount', null, 1, tx * TS, ty * TS, 'world', NET.on);
  splashLocal(tx * TS, ty * TS);
  burstAt(tx * TS, ty * TS, '#c9b79a', 10, 70, .45);
  if (canNoise()) WORLD.noise(tx * TS, ty * TS, .22);
  if (mine) toast('⚓ Якорь установлен — опускай кнопкой ▼');
  dirty = true; ui();
  return true;
}

function breakTile(tx, ty, from){
  const k = tx + ',' + ty, mine = from === ME.id, p = pById(from) || ME;
  if (!S.tiles.has(k) || S.tiles.size <= 1){ if (mine){ toast('Последнюю плиту не разобрать'); sfx('no'); } return false; }
  const hadAnchor = !!(window.RaftAnchor && RaftAnchor.hasCell(k));
  if (hadAnchor) RaftAnchor.removeCell(k);
  S.tiles.delete(k);
  const gains = [];
  if (hadAnchor) gains.push({k: 'anchor', n: 1});
  const n = 1 + (Math.random() * 3 | 0);
  gains.push({k: 'wood', n});
  const left = placePlayer(from, gains);
  const gotWood = n - left.filter(l => l.k === 'wood').reduce((s, l) => s + l.n, 0);
  if (left.length && lReady()) for (const l of left) LOOT.dropNearPlayer(l, p);
  sfxAt('break', null, 1, tx * TS, ty * TS, 'world', NET.on);
  burstAt(tx * TS, ty * TS, '#c18d58', 18, 140, .7);
  burstAt(tx * TS, ty * TS, '#7a4c25', 10, 95, .55);
  shake = Math.max(shake, 6);
  if (mine) toast('🔨 Разобрано: +' + gotWood + ' досок' + (hadAnchor ? ' · якорь возвращён' : '') + (left.length ? ' · часть рядом' : ''));
  dirty = true; ui();
  return true;
}

function tileAction(tx, ty, m, from){
  if (m === 'del') return breakTile(tx, ty, from);
  if (m === 'kit') return placeKitTile(tx, ty, from);
  if (m === 'anchor') return !!(window.RaftAnchor && RaftAnchor.tileAction('anchor', tx, ty, from));
  if (m === 'aup' || m === 'adown') return !!(window.RaftAnchor && RaftAnchor.tileAction(m, tx, ty, from));
  return false;
}

function selItem(){
  return (INV && typeof INV.isReady === 'function' && INV.isReady() && INV.selected) ? INV.selected() : null;
}

function hoverTile(){
  if (!mouse.has) return null;
  const sel = selItem();
  const pk = sel && (sel.k === 'raft_kit' || sel.k === 'anchor') ? sel.k : null;
  const w = s2w(mouse.x, mouse.y), tx = Math.round(w.x / TS), ty = Math.round(w.y / TS), k = tx + ',' + ty;
  if (!inReach(tx, ty)) return null;
  if (pk){
    if (S.tiles.has(k) || !isAdj(tx, ty)) return null;
    return {tx, ty, k, ex: false, place: pk, ok: true};
  }
  if (holdsTool(ME.id, 'hammer') && !tear && !ME.eaten && !ME.dead){
    if (!S.tiles.has(k) || S.tiles.size <= 1) return null;
    return {tx, ty, k, ex: true, ok: true};
  }
  return null;
}

function tileDraw(tx, ty){
  const x = tx * TS - TS / 2, y = ty * TS - TS / 2, ph = TS / 4;
  for (let i = 0; i < 4; i++){
    const h = hs(tx * 4 + i, ty * 7 + i * 3);
    g.fillStyle = 'hsl(' + (26 + h * 8) + ',' + (42 + h * 10) + '%,' + (30 + h * 12) + '%)';
    g.fillRect(x, y + i * ph, TS, ph);
    g.fillStyle = 'rgba(255,220,170,.14)'; g.fillRect(x, y + i * ph, TS, 1.5);
    g.fillStyle = 'rgba(30,15,5,.55)'; g.fillRect(x, y + i * ph + ph - 1.3, TS, 1.3);
  }
  g.fillStyle = '#3a3e42';
  [[4,3],[TS-4,3],[4,TS-3],[TS-4,TS-3]].forEach(p => { g.beginPath(); g.arc(x + p[0], y + p[1], 1.5, 0, 7); g.fill(); });
  g.strokeStyle = 'rgba(30,15,5,.6)'; g.lineWidth = 1;
  g.strokeRect(x + .5, y + .5, TS - 1, TS - 1);
}

function placementOverlay(arr){
  const pu = .5 + .5 * Math.sin(tm * 3.4), hv = hoverTile();
  const sel = selItem();
  const pk = sel && (sel.k === 'raft_kit' || sel.k === 'anchor') ? sel.k : null;
  g.save();
  if (pk){
    const col = pk === 'anchor' ? '95,208,200' : '255,196,107';
    const seen = new Set();
    arr.forEach(([a, b]) => [[1,0],[-1,0],[0,1],[0,-1]].forEach(d => {
      const tx = a + d[0], ty = b + d[1], k = tx + ',' + ty;
      if (S.tiles.has(k) || seen.has(k)) return;
      seen.add(k);
      if (!inReach(tx, ty)) return;
      const x = tx * TS - TS / 2, y = ty * TS - TS / 2, on = hv && hv.k === k;
      g.fillStyle = 'rgba(' + col + ',' + (on ? .3 : .12 + pu * .08).toFixed(2) + ')';
      g.fillRect(x + 2, y + 2, TS - 4, TS - 4);
      g.setLineDash(on ? [] : [5, 4]);
      g.lineWidth = on ? 2.2 : 1.6;
      g.strokeStyle = 'rgba(' + col + ',' + (on ? .95 : .7) + ')';
      g.strokeRect(x + 2.5, y + 2.5, TS - 5, TS - 5);
      g.setLineDash([]);
    }));
  } else if (holdsTool(ME.id, 'hammer') && !tear && !ME.eaten && !ME.dead){
    for (const [a, b] of arr){
      if (!inReach(a, b)) continue;
      const x = a * TS - TS / 2, y = b * TS - TS / 2, on = hv && hv.k === a + ',' + b;
      g.fillStyle = 'rgba(217,72,60,' + (on ? .24 : .10 + pu * .06).toFixed(2) + ')';
      g.fillRect(x + 2, y + 2, TS - 4, TS - 4);
      g.setLineDash(on ? [] : [5, 4]);
      g.lineWidth = on ? 2.2 : 1.4;
      g.strokeStyle = 'rgba(255,138,122,' + (on ? .95 : .6) + ')';
      g.strokeRect(x + 2.5, y + 2.5, TS - 5, TS - 5);
      g.setLineDash([]);
    }
  }
  g.restore();
}

function drawRaft(){
  g.save();
  g.translate(sx(0), sy(0) + Math.sin(tm * 1.6) * 1.5);
  g.rotate(RPO.a + Math.sin(tm * 1.1) * .012);
  const arr = [...S.tiles].map(k => k.split(',').map(Number));
  arr.forEach(([a, b]) => { g.fillStyle = 'rgba(0,25,45,.38)'; g.fillRect(a * TS - TS / 2 + 4, b * TS - TS / 2 + 7, TS, TS); });
  arr.forEach(([a, b]) => tileDraw(a, b));
  if (window.RaftAnchor && RaftAnchor.drawOnRaft) RaftAnchor.drawOnRaft(g);
  placementOverlay(arr);
  g.restore();
}

function drawGuide(){
  const rx = (0 - cam.x) * ZOOM + W / 2, ry = (0 - cam.y) * ZOOM + H / 2, m = 48,
        dR = Math.round(Math.hypot(ME.x, ME.y));
  if (!ME.eaten && !ME.dead && (rx < m || rx > W - m || ry < m || ry > H - m)){
    const cx = clamp(rx, m, W - m), cy = clamp(ry, m, H - m),
          an = Math.atan2(ry - cy, rx - cx), hot = dR > LOST_WARN;
    g.save(); g.translate(cx, cy); g.rotate(an); g.globalAlpha = .9;
    g.fillStyle = hot ? '#ff8a7a' : '#ffd76a';
    g.beginPath(); g.moveTo(15, 0); g.lineTo(-8, -9); g.lineTo(-4, 0); g.lineTo(-8, 9); g.closePath(); g.fill();
    g.restore();
    g.save(); g.globalAlpha = .9; g.font = '600 11px system-ui'; g.textAlign = 'center';
    g.fillStyle = hot ? '#ffd9d3' : '#fff';
    g.fillText('🛶 плот ' + dR + 'м', cx, cy + 22);
    g.restore();
  }
}

window.TS = TS;
window.RAFT_SPEED = RAFT_SPEED;
window.TILE_COST = TILE_COST;
window.REACH = REACH;
window.startTiles = startTiles;
window.raftAt = raftAt;
window.inReach = inReach;
window.isAdj = isAdj;
window.raftSpeed = raftSpeed;
window.placeKitTile = placeKitTile;
window.placeAnchorTile = placeAnchorTile;
window.breakTile = breakTile;
window.tileAction = tileAction;
window.hoverTile = hoverTile;
window.raft = drawRaft;

window.Raft = {
  TS, RAFT_SPEED, TILE_COST, REACH, BACK_MAX, SIDE_MAX,
  state: S,
  startTiles, raftAt, inReach, isAdj,
  speed: raftSpeed,
  placeKit: placeKitTile, placeAnchor: placeAnchorTile, breakTile,
  action: tileAction, hoverTile,
  draw: drawRaft, drawGuide,
  driftY: () => driftY, sideVel: () => sideV, floor: () => travelFloor,
  pushSide, resetMotion, motion, applyNet, tickMotion
};
})();