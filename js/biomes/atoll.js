'use strict';
/* ============================================================
RIF · АТОЛЛ С ЛАГУНОЙ (biome id: atoll)
Живая лагуна с протокой в океан, скалы с водопадом, прибой и
подводный риф, пальмы, тропические кусты и коралловые сады.
Работает на простом API ядра: decorate/decorateAfter + пропы
с собственными drawBase/drawTop. Старый биом coral не меняется.
Земля рисуется плитками (atoll_ground) в плоском слое — под лутом,
под игроком и под растениями. Плитки не крупнее окна отсечения
ядра, поэтому берег не «пропадает», когда центр острова за экраном.
============================================================ */
(function () {
const R = window.RaftBiomes;
if (!R || typeof R.register !== 'function') {
  console.error('[RIF] atoll.js: подключи js/biomes/registry.js ДО atoll.js');
  return;
}
const TAU = Math.PI * 2, SQUASH = 0.82, LIGHT = { x: 0.56, y: 0.32 };
const hs = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')';
const ID = 'atoll';
/* ---------- окружение ядра (безопасно к порядку загрузки) ---------- */
const ENV = { t: 0, q: 2 };
function env() {
  try { ENV.t = (typeof reduceMotion !== 'undefined' && reduceMotion) ? 0 : (typeof tm === 'number' && isFinite(tm) ? tm : 0); } catch (e) { ENV.t = 0; }
  try { ENV.q = (typeof quality !== 'undefined' && quality === 'low') ? 0 : (typeof quality !== 'undefined' && quality === 'med') ? 1 : 2; } catch (e) { ENV.q = 2; }
  return ENV;
}
const time = () => env().t;
const Q = () => env().q;
const qk = () => (Q() === 2 ? 1 : Q() === 1 ? 0.7 : 0.45);
function soft(g, x, y, rx, ry, rot, a, col) {
  if (!(a > 0.004) || !(rx > 0.2) || !(ry > 0.2)) return;
  g.save(); g.translate(x, y); g.rotate(rot || 0); g.scale(1, Math.max(0.08, ry / rx));
  const gr = g.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
  gr.addColorStop(0, 'rgba(' + col + ',' + a.toFixed(3) + ')');
  gr.addColorStop(0.52, 'rgba(' + col + ',' + (a * 0.7).toFixed(3) + ')');
  gr.addColorStop(1, 'rgba(' + col + ',0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore();
}
function oval(g, x, y, rx, ry, color, rot) {
  g.fillStyle = color; g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, TAU); g.fill();
}
function poly(g, pts, color) {
  g.fillStyle = color; g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath(); g.fill();
}
function coast(isl, a) {
  const f = window.islR;
  if (typeof f === 'function') { const v = f(isl, a); if (isFinite(v) && v > 0) return v; }
  return isl.r * (0.86 + 0.10 * Math.sin(3 * a + isl.seed) + 0.065 * Math.cos(5 * a + isl.seed * 2.3) +
    0.04 * Math.sin(7 * a + isl.seed * 1.7) + 0.028 * Math.cos(2 * a - isl.seed * 0.9));
}
const depth = (isl, x, y) => Math.hypot(x, y / SQUASH) / coast(isl, Math.atan2(y / SQUASH, x));
function shorePath(g, isl, cx, cy, k) {
  g.beginPath();
  for (let i = 0; i <= 160; i++) {
    const a = i / 160 * TAU, rr = coast(isl, a) * k;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * SQUASH;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath();
}
/* ---------- кэш спрайтов ---------- */
const spriteCache = new Map();
function sprite(key, w, h, paint) {
  let c = spriteCache.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h);
    paint(c.getContext('2d'));
    if (spriteCache.size > 160) spriteCache.delete(spriteCache.keys().next().value);
    spriteCache.set(key, c);
  }
  return c;
}
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/* ---------- раскладка: скалы, лагуна, протока ---------- */
const layoutCache = new Map();
function layoutOf(isl) {
  const key = isl.id + '|' + isl.seed + '|' + Math.round(isl.r);
  let L = layoutCache.get(key);
  if (L) return L;
  const r = isl.r, sd = isl.seed, m = hs(sd, 900) > 0.5 ? -1 : 1, k = r * SQUASH;
  const lagoon = { x: m * (hs(sd, 1) - 0.5) * r * 0.22, y: (0.02 + hs(sd, 2) * 0.08) * k, rx: r * (0.3 + hs(sd, 3) * 0.07), seed: sd };
  lagoon.ry = lagoon.rx * SQUASH * 0.82;
  const cliffs = [
    { x: lagoon.x - m * r * 0.04, y: lagoon.y - lagoon.ry - r * 0.05, r: r * 0.22, h: r * 0.3, fall: true, seed: hs(sd, 4) * 997 },
    { x: lagoon.x + m * r * 0.34, y: lagoon.y - lagoon.ry * 0.7, r: r * 0.12, h: r * 0.17, fall: false, seed: hs(sd, 5) * 997 }
  ];
  /* протока: кубическая Безье из лагуны к океану, ширина с наплывом у устья */
  const a = Math.PI * (0.5 + m * (0.08 + hs(sd, 6) * 0.3)), R0 = coast(isl, a);
  const C = { x: Math.cos(a) * R0, y: Math.sin(a) * R0 * SQUASH };
  const at = v => ({ x: Math.cos(v) * coast(isl, v), y: Math.sin(v) * coast(isl, v) * SQUASH });
  const u0 = at(a - 0.06), u1 = at(a + 0.06), tl = Math.hypot(u1.x - u0.x, u1.y - u0.y) || 1;
  const n = { x: (u1.y - u0.y) / tl, y: -(u1.x - u0.x) / tl };
  const ol = Math.hypot(C.x - lagoon.x, C.y - lagoon.y) || 1, o = { x: (C.x - lagoon.x) / ol, y: (C.y - lagoon.y) / ol };
  const p0 = { x: lagoon.x + o.x * lagoon.rx * 0.4, y: lagoon.y + o.y * lagoon.ry * 0.4 };
  const p1 = { x: p0.x + o.x * r * 0.28, y: p0.y + o.y * r * 0.28 };
  const p2 = { x: C.x - n.x * r * 0.22, y: C.y - n.y * r * 0.22 };
  const p3 = { x: C.x + n.x * r * 0.16, y: C.y + n.y * r * 0.16 };
  const channel = [], N = 60;
  for (let i = 0; i <= N; i++) {
    const t = i / N, v = 1 - t, b0 = v * v * v, b1 = 3 * v * v * t, b2 = 3 * v * t * t, b3 = t * t * t;
    const off = Math.sin(t * TAU + hs(sd, 7) * 2) * r * 0.035 * Math.pow(Math.sin(t * Math.PI), 2);
    channel.push({
      x: b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x - o.y * off,
      y: b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y + o.x * off,
      w: r * (0.044 + 0.07 * Math.pow(1 - smooth(0, 0.42, t), 2) + 0.075 * Math.pow(smooth(0.6, 1, t), 2))
    });
  }
  const mouth = { x: C.x, y: C.y, nx: n.x, ny: n.y };
  L = { lagoon, cliffs, channel, mouth, mirror: m };
  if (layoutCache.size > 24) layoutCache.clear();
  layoutCache.set(key, L);
  return L;
}
function inWater(L, x, y, pad) {
  const P = L.lagoon;
  if (Math.hypot((x - P.x) / (P.rx * 1.08 + pad), (y - P.y) / (P.ry * 1.08 + pad)) < 1) return true;
  return L.channel.some(p => Math.hypot(x - p.x, y - p.y) < p.w + pad);
}
const inCliff = (L, x, y, pad) => L.cliffs.some(c => Math.hypot((x - c.x) / (c.r + pad), (y - c.y) / (c.r * 0.5 + pad)) < 1);
/* ---------- контуры воды ---------- */
function lagoonPath(g, P, k, grow, dy) {
  g.beginPath();
  for (let i = 0; i <= 48; i++) {
    const a = i / 48 * TAU, j = 1 + Math.sin(a * 3 + P.seed) * 0.08 + Math.sin(a * 5 + P.seed * 2.3) * 0.05;
    const x = P.x + Math.cos(a) * (P.rx * j * k + grow), y = P.y + Math.sin(a) * (P.ry * j * k + grow * 0.7) + (dy || 0);
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath();
}
function channelPath(g, pts, k, grow, dy) {
  g.beginPath();
  const side = (i, s) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x, dyy = b.y - a.y, l = Math.hypot(dx, dyy) || 1, w = (pts[i].w * k + grow) * s;
    return [pts[i].x - dyy / l * w, pts[i].y + dx / l * w + (dy || 0)];
  };
  for (let i = 0; i < pts.length; i++) { const p = side(i, 1); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = side(i, -1); g.lineTo(p[0], p[1]); }
  g.closePath();
}
const BEDS = [['rgba(120,90,50,.20)', 1, 16, 4], ['#c9a96e', 1, 8, 2], ['#fff1cf', 1, 4, -1],
  ['#8fe6d3', 1, 0, 2], ['#4fd3c6', 0.86, 0, 3], ['#24b3b8', 0.68, 0, 3],
  ['#138b9e', 0.48, 0, 3], ['#0d6c86', 0.26, 0, 3]];
function caustics() {
  return sprite('atoll|caustics', 256, 256, c => {
    const img = c.createImageData(256, 256), N = 6, cell = 256 / N;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const wx = x + Math.sin(y / 256 * TAU * 3) * 6, wy = y + Math.sin(x / 256 * TAU * 2) * 6;
      const gx = Math.floor(wx / cell), gy = Math.floor(wy / cell);
      let d1 = 1e9, d2 = 1e9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const cx = gx + i, cy = gy + j, k = ((cx % N) + N) % N + N * (((cy % N) + N) % N);
        const d = Math.hypot((cx + 0.15 + hs(k, 1) * 0.7) * cell - wx, (cy + 0.15 + hs(k, 2) * 0.7) * cell - wy);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      const q = (y * 256 + x) * 4;
      img.data[q] = 220; img.data[q + 1] = 255; img.data[q + 2] = 244;
      img.data[q + 3] = 190 * Math.pow(Math.max(0, 1 - (d2 - d1) / 7), 2);
    }
    c.putImageData(img, 0, 0);
  });
}
function glint(g, x, y, a) {
  const s = 2 + a * 4;
  g.strokeStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')'; g.lineWidth = 1.1;
  g.beginPath(); g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s * 0.55); g.lineTo(x, y + s * 0.55); g.stroke();
}
function palmShadow(v) {
  return sprite('atoll|palmShadow|' + v, 100, 75, c => {
    const full = document.createElement('canvas'); full.width = 400; full.height = 300;
    const f = full.getContext('2d'); paintCrown(f, v);
    f.globalCompositeOperation = 'source-in'; f.fillStyle = 'rgb(32,62,58)'; f.fillRect(0, 0, 400, 300);
    c.drawImage(full, 0, 0, 100, 75);
  });
}
/* ============================================================
ЗЕМЛЯ · запекается в один холст на остров, рисуется плитками
============================================================ */
const terrainCache = new Map();
function terrainOf(isl) {
  const ext = isl.r * 1.4;
  const key = isl.id + '|' + isl.seed + '|' + Math.round(isl.r) + '|' + Q() + '|' + ((isl._props || []).length);
  let T = terrainCache.get(key);
  if (T) return T;
  const px = Q() === 2 ? 3072 : Q() === 1 ? 2048 : 1280, k = px / (2 * ext);
  const cn = document.createElement('canvas'); cn.width = cn.height = px;
  const c = cn.getContext('2d');
  c.translate(px / 2, px / 2); c.scale(k, k);
  paintTerrain(c, isl, ext);
  T = { cn, ext, k, px };
  if (terrainCache.size > 1) terrainCache.delete(terrainCache.keys().next().value);
  terrainCache.set(key, T);
  return T;
}
function paintWater(g, isl, L, ext) {
  const P = L.lagoon, ch = L.channel, sd = isl.seed, r = isl.r, q = qk(), M = L.mouth;
  const cn = document.createElement('canvas'); cn.width = g.canvas.width; cn.height = g.canvas.height;
  const c = cn.getContext('2d'), k0 = cn.width / (2 * ext);
  c.setTransform(k0, 0, 0, k0, cn.width / 2, cn.height / 2);
  BEDS.forEach(([col, k, grow, dy], layer) => {
    /* глубина в русле сходит на нет у обоих концов, без обрубленных краёв */
    const deep = 1 - k, pts = k === 1 ? ch : ch.map((p, i) => {
      const t = i / (ch.length - 1);
      return { x: p.x, y: p.y, w: p.w * smooth(0, 0.06 + deep * 0.45, t) * (1 - smooth(0.95 - deep * 0.5, 1, t)) };
    });
    c.save();
    if (layer < 3) { shorePath(c, isl, 0, 0, 0.98); c.clip(); }
    c.fillStyle = col;
    lagoonPath(c, P, k, grow, dy); c.fill();
    channelPath(c, pts, k, grow, dy); c.fill();
    c.restore();
  });
  c.save(); c.globalCompositeOperation = 'source-atop';
  lagoonPath(c, P, 1, -2, 1); c.clip();
  c.globalAlpha = 0.45;
  for (let i = 0; i < Math.round(26 * q); i++) {
    const a = hs(sd, 20 + i) * TAU, d = 0.45 + hs(sd, 50 + i) * 0.45;
    const x = P.x + Math.cos(a) * P.rx * d, y = P.y + Math.sin(a) * P.ry * d;
    for (let j = 0; j < 4; j++) oval(c, x + (hs(i, j) - 0.5) * 24, y + (hs(i, j + 9) - 0.5) * 12, 5 + hs(i, j + 4) * 8, 3 + hs(i, j + 5) * 5, ['#e86f8d', '#f2a65a', '#8d6cc4', '#2f7d6d'][(i + j) % 4]);
  }
  c.restore();
  /* устье: русло плавно растворяется в океане */
  const x0 = M.x - M.nx * r * 0.12, y0 = M.y - M.ny * r * 0.12, x1 = M.x + M.nx * r * 0.16, y1 = M.y + M.ny * r * 0.16;
  const fade = c.createLinearGradient(x0, y0, x1, y1);
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  c.globalCompositeOperation = 'destination-out'; c.fillStyle = fade;
  c.beginPath(); c.arc(M.x, M.y, r * 0.34, 0, TAU); c.fill();
  g.drawImage(cn, -ext, -ext, ext * 2, ext * 2);
  cn.width = cn.height = 0;
}
function paintTerrain(g, isl, ext) {
  const sd = isl.seed, r = isl.r, L = layoutOf(isl), P = L.lagoon, q = qk();
  const path = (kk) => shorePath(g, isl, 0, 0, kk);
  const spot = (i, k, spread) => {
    const a = hs(sd, k + i) * TAU, d = r * Math.sqrt(hs(sd, k + 500 + i)) * spread;
    return [Math.cos(a) * d, Math.sin(a) * d * SQUASH];
  };
  const blob = (x, y, rx, color, k) => {
    g.fillStyle = color; g.beginPath();
    for (let i = 0; i <= 30; i++) {
      const a = i / 30 * TAU, j = 0.72 + hs(sd, k + (i % 30)) * 0.5;
      const px = x + Math.cos(a) * rx * j, py = y + Math.sin(a) * rx * j * SQUASH;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.closePath(); g.fill();
  };
  /* мелководье и риф */
  for (const [s, col] of [[1.2, 'rgba(80,215,205,.20)'], [1.13, 'rgba(100,228,208,.34)'], [1.065, 'rgba(160,240,214,.55)']]) {
    path(s); g.fillStyle = col; g.fill();
  }
  for (let i = 0; i < Math.round(70 * q); i++) {
    const a = i / 70 * TAU + hs(sd, 500 + i) * 0.08, d = coast(isl, a) * (1.035 + hs(sd, 600 + i) * 0.12);
    const x = Math.cos(a) * d, y = Math.sin(a) * d * SQUASH;
    g.save(); g.globalAlpha = 0.5;
    for (let j = 0; j < 5; j++) oval(g, x + (hs(i, j) - 0.5) * 30, y + (hs(i, j + 7) - 0.5) * 15, 4 + hs(i, j + 3) * 9, 3 + hs(i, j + 4) * 5, ['#c85f7e', '#d9904a', '#7a62ad', '#23806f', '#b9a14a'][(i + j * (i % 2)) % 5]);
    g.restore();
  }
  /* песок */
  path(1); g.fillStyle = '#c4a96f'; g.fill();
  g.save(); g.translate(0, -3); path(0.975); g.fillStyle = '#eed7a0'; g.fill(); g.restore();
  path(0.935); g.fillStyle = '#f8e6b6'; g.fill();
  g.save(); path(0.95); g.clip();
  for (let i = 0; i < 11; i++) {
    const [x, y] = spot(i, 700, 0.62), s = r * (0.14 + hs(sd, 720 + i) * 0.14);
    blob(x, y + 4, s * 1.08, 'rgba(154,190,96,.55)', 800 + i * 31);
    blob(x, y, s, '#78bd66', 800 + i * 31);
    blob(x - s * 0.1, y - s * 0.06, s * 0.62, '#8fcd6b', 830 + i * 31);
  }
  g.lineCap = 'round';
  for (let i = 0; i < Math.round(700 * q); i++) {
    const [x, y] = spot(i, 1300, 0.66);
    g.strokeStyle = i % 3 ? 'rgba(46,128,66,.5)' : 'rgba(196,232,120,.55)'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (hs(sd, i) - 0.5) * 6, y - 3 - hs(sd, i + 5) * 6); g.stroke();
  }
  for (let i = 0; i < Math.round(1100 * q); i++) {
    const [x, y] = spot(i, 2600, 0.95);
    oval(g, x, y, 1.4, 0.9, i % 2 ? 'rgba(186,148,88,.35)' : 'rgba(255,250,228,.8)');
  }
  for (let i = 0; i < Math.round(90 * q); i++) {
    const [x, y] = spot(i, 3900, 0.93), s = 9 + hs(sd, i + 8) * 16;
    g.strokeStyle = 'rgba(190,150,90,.28)'; g.lineWidth = 1.5;
    g.beginPath(); g.ellipse(x, y, s, s * 0.3, 0, 0.2, Math.PI - 0.2); g.stroke();
  }
  for (let i = 0; i < 34; i++) {
    const a = hs(sd, 5100 + i) * TAU, d = coast(isl, a) * (0.76 + hs(sd, 5200 + i) * 0.14);
    const x = Math.cos(a) * d, y = Math.sin(a) * d * SQUASH, s = 5 + hs(sd, 5300 + i) * 5, rot = hs(sd, 5400 + i) * TAU;
    if (i % 3 === 0) {
      const star = [];
      for (let j = 0; j < 10; j++) { const b = rot + j * Math.PI / 5, m = j % 2 ? s * 0.45 : s * 1.4; star.push([x + Math.cos(b) * m, y + Math.sin(b) * m * 0.65]); }
      poly(g, star, i % 2 ? '#f0764c' : '#e8557c'); oval(g, x, y, 2, 1.5, '#ffd9b0');
    } else {
      oval(g, x + 1, y + 2, s, s * 0.6, 'rgba(120,90,50,.3)', rot);
      oval(g, x, y, s, s * 0.6, i % 2 ? '#fff4e6' : '#ffc9c0', rot);
    }
  }
  for (let i = 0; i < 22; i++) {
    const a = hs(sd, 5600 + i) * TAU, d = coast(isl, a) * (0.8 + hs(sd, 5700 + i) * 0.12);
    const x = Math.cos(a) * d, y = Math.sin(a) * d * SQUASH, s = 4 + hs(sd, 5800 + i) * 3;
    g.strokeStyle = '#2e2440'; g.lineWidth = 1.2;
    for (let j = 0; j < 10; j++) {
      const b = j / 10 * TAU + hs(sd, 5900 + i);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * s * 1.9, y + Math.sin(b) * s * 1.2); g.stroke();
    }
    oval(g, x, y, s, s * 0.7, '#3a2f4a'); oval(g, x - s * 0.25, y - s * 0.25, s * 0.35, s * 0.25, '#6b5a8a');
  }
  g.restore();
  paintWater(g, isl, L, ext);
  /* тени растений и скал — запекаются под всё живое */
  for (const p of isl._props || []) {
    if (p.kind === 'atoll_ground' || p.kind === 'atoll_anemone') continue;
    const X = p.ox, Y = p.oy;
    if (p.kind === 'atoll_palm') {
      const l = Math.hypot(LIGHT.x, LIGHT.y) || 1, dx = LIGHT.x / l, dy = LIGHT.y / l;
      g.save(); g.globalAlpha = 0.3;
      g.strokeStyle = 'rgb(32,62,58)'; g.lineCap = 'round'; g.lineWidth = p.h * 0.045;
      g.beginPath(); g.moveTo(X, Y);
      g.quadraticCurveTo(X + dx * p.h * 0.2 + p.lean * p.h * 0.3, Y + dy * p.h * 0.2, X + dx * p.h * 0.45, Y + dy * p.h * 0.45);
      g.stroke(); g.restore();
      g.save(); g.globalAlpha = 0.3;
      g.drawImage(palmShadow(p.variant), X + dx * p.h * 0.45 - p.w * 0.6, Y + dy * p.h * 0.45 - p.w * 0.27, p.w * 1.2, p.w * 0.54);
      g.restore();
      soft(g, X, Y + 2, p.h * 0.09, p.h * 0.035, 0, 0.35, '32,62,58');
    } else if (p.kind === 'atoll_cliff') {
      soft(g, X + p.h * LIGHT.x * 0.35, Y + p.h * LIGHT.y * 0.25, p.r * 1.35, p.r * 0.62, 0.15, 0.32, '32,62,58');
    } else if (p.kind === 'atoll_coral') {
      soft(g, X + p.r * 0.45, Y + p.r * 0.1, p.r * 1.45, p.r * 0.48, 0.15, 0.34, '32,62,58');
    } else if (p.kind === 'atoll_bush') {
      soft(g, X + p.r * 0.3, Y, p.r * 1.3, p.r * 0.5, 0, 0.34, '32,62,58');
    }
  }
}
/* ---------- живая вода поверх плитки ---------- */
function waterAnim(g, isl, p, cx, cy, box) {
  const L = layoutOf(isl), P = L.lagoon, ch = L.channel, sd = isl.seed, t = time(), q = qk();
  const inTile = (x, y, pad) => x > p.tx0 - pad && x < p.tx1 + pad && y > p.ty0 - pad && y < p.ty1 + pad;
  g.save();
  g.beginPath(); g.rect(box[0], box[1], box[2], box[3]); g.clip();
  g.translate(cx, cy);
  if (p.water) {
    g.save(); lagoonPath(g, P, 1, -2, 1); g.clip();
    for (const [speed, a, sc] of [[9, 0.34, 1], [-6, 0.22, 1.7]]) {
      g.save();
      const ox = (t * speed) % (256 * sc), oy = Math.sin(t * 0.5) * 12;
      g.globalAlpha = a; g.translate(ox, oy); g.scale(sc, sc);
      g.fillStyle = g.createPattern(caustics(), 'repeat');
      g.fillRect((p.tx0 - ox) / sc, (p.ty0 - oy) / sc, p.tw / sc, p.th / sc);
      g.restore();
    }
    for (let i = 0; i < Math.round(14 * q); i++) {
      const dir = i % 2 ? 1 : -1;
      const a = hs(sd, 70 + i) * TAU + t * dir * (0.16 + hs(sd, 90 + i) * 0.2), d = 0.3 + hs(sd, 110 + i) * 0.5;
      const x = P.x + Math.cos(a) * P.rx * d, y = P.y + Math.sin(a) * P.ry * d;
      if (!inTile(x, y, 20)) continue;
      const ang = Math.atan2(Math.cos(a) * P.ry * dir, -Math.sin(a) * P.rx * dir), wag = Math.sin(t * 9 + i) * 2.5;
      g.save(); g.translate(x, y); g.rotate(ang);
      oval(g, 3, 6, 8, 3, 'rgba(0,50,70,.28)');
      const col = ['#ffb13d', '#ff6f91', '#ffe66d', '#e9fbff'][i % 4];
      oval(g, 0, 0, 8, 3.2, col);
      poly(g, [[-6, 0], [-13, -4 + wag], [-13, 4 + wag]], col);
      g.restore();
    }
    for (let i = 0; i < 4; i++) {
      const u = (t * 0.2 + i / 4) % 1;
      g.strokeStyle = 'rgba(220,255,250,' + (0.45 * (1 - u)).toFixed(3) + ')'; g.lineWidth = 1.3;
      g.beginPath(); g.ellipse(L.cliffs[0].x, P.y - P.ry * 0.6, P.rx * 0.6 * u, P.ry * 0.6 * u, 0, 0, TAU); g.stroke();
    }
    for (let i = 0; i < Math.round(22 * q); i++) {
      const a = Math.pow(Math.max(0, Math.sin(t * (0.8 + hs(sd, 130 + i)) + i * 2)), 8);
      if (a < 0.05) continue;
      const x = P.x + (hs(sd, 150 + i) - 0.5) * P.rx * 1.6, y = P.y + (hs(sd, 180 + i) - 0.5) * P.ry * 1.5;
      if (inTile(x, y, 8)) glint(g, x, y, a);
    }
    g.restore();
    /* течение: струи плавно рождаются в лагуне и тают в океане */
    const last = ch.length - 1;
    const flow = (u, side) => {
      const f = clamp(u, 0, 1) * last, i = Math.min(last - 1, f | 0), k = f - i, a = ch[i], b = ch[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, off = side * (a.w + (b.w - a.w) * k);
      return [a.x + dx * k - dy / l * off, a.y + dy * k + dx / l * off];
    };
    g.lineCap = 'round';
    for (let i = 0; i < Math.round(70 * q); i++) {
      const u = (hs(sd, 200 + i) + t * (0.07 + hs(sd, 250 + i) * 0.05)) % 1;
      const side = (hs(sd, 300 + i) - 0.5) * 1.3 + Math.sin(t * 1.7 + i) * 0.06;
      const head = flow(u, side);
      if (!inTile(head[0], head[1], 90)) continue;
      const fade = smooth(0, 0.2, u) * (1 - smooth(0.72, 0.98, u));
      g.strokeStyle = 'rgba(225,255,250,' + (fade * (0.18 + hs(sd, 350 + i) * 0.4)).toFixed(3) + ')';
      g.lineWidth = 1 + hs(sd, 400 + i) * 1.6;
      g.beginPath();
      for (let j = 0; j <= 5; j++) {
        const pt = flow(u - j * 0.012, side);
        j ? g.lineTo(pt[0], pt[1]) : g.moveTo(pt[0], pt[1]);
      }
      g.stroke();
    }
    /* расходящиеся волны в устье */
    const M = L.mouth, dir = Math.atan2(M.ny, M.nx);
    for (let i = 0; i < 4; i++) {
      const u = (t * 0.22 + i / 4) % 1;
      g.strokeStyle = 'rgba(235,255,252,' + (Math.sin(u * Math.PI) * 0.4).toFixed(3) + ')'; g.lineWidth = 1.5 + u * 2;
      g.beginPath();
      g.arc(M.x - M.nx * isl.r * 0.02, M.y - M.ny * isl.r * 0.02, isl.r * (0.05 + u * 0.13), dir - 0.85, dir + 0.85);
      g.stroke();
    }
  }
  if (p.surf) {
    g.lineJoin = 'round';
    const M = L.mouth;
    for (let i = 0; i < 3; i++) {
      const u = (t * 0.16 + i / 3) % 1;
      shorePath(g, isl, 0, 0, 1.13 - u * 0.12);
      const gap = g.createRadialGradient(M.x, M.y, isl.r * 0.1, M.x, M.y, isl.r * 0.28);
      gap.addColorStop(0, 'rgba(255,255,255,0)');
      gap.addColorStop(1, 'rgba(255,255,255,' + (Math.sin(u * Math.PI) * 0.6).toFixed(3) + ')');
      g.strokeStyle = gap;
      g.lineWidth = 2 + u * 5;
      g.setLineDash([46, 14, 90, 22]); g.lineDashOffset = i * 57 + t * 6; g.stroke();
    }
    g.setLineDash([]); g.lineDashOffset = 0;
  }
  g.restore();
}
/* края плиток ставим на целые пиксели экрана, иначе видна сетка швов */
function snapRect(g, x0, y0, x1, y1) {
  const m = g.getTransform ? g.getTransform() : null;
  if (!m || m.b || m.c || !m.a || !m.d) return [x0, y0, x1, y1];
  const sx = v => (Math.round(v * m.a + m.e) - m.e) / m.a;
  const sy = v => (Math.round(v * m.d + m.f) - m.f) / m.d;
  return [sx(x0), sy(y0), sx(x1), sy(y1)];
}
/* овалы по видимому основанию: rx, ry заданы в долях размера пропа.
   вертикальная полуось сознательно приплюснута под перспективу. */
const HITBOX = {
  atoll_cliff: p => [p.r * 1.16, p.r * 0.42, p.h],
  atoll_coral: p => [p.r * 1.12, p.r * 0.22, p.h],
  atoll_bush: p => [p.r * 0.9, p.r * 0.25, p.h],
  atoll_palm: p => [p.h * 0.045, p.h * 0.022, p.h]
};
const PLAYER_R = 12;
function pushOut(isl, pl) {
  let x = pl.x - isl.x, y = pl.y - isl.y, moved = false;
  if (Math.abs(x) > isl.r * 1.4 || Math.abs(y) > isl.r * 1.4) return;
  for (let pass = 0; pass < 3; pass++) for (const p of isl._props || []) {
    const box = HITBOX[p.kind];
    if (!box) continue;
    const [bx, by, h] = box(p);
    if ((pl.z || 0) > h * 0.8) continue;
    const rx = bx + PLAYER_R, ry = by + PLAYER_R * 0.45;
    const nx = (x - p.ox) / rx, ny = (y - p.oy) / ry, d = Math.hypot(nx, ny);
    if (d >= 0.999) continue;
    if (d < 0.001) y = p.oy + ry;
    else { x = p.ox + nx / d * rx; y = p.oy + ny / d * ry; }
    moved = true;
  }
  if (moved) { pl.x = isl.x + x; pl.y = isl.y + y; }
}
function drawGroundTile(g, p, X, Y) {
  const isl = p.isl; if (!isl) return;
  /* земля рисуется раньше игрока, поэтому он уже нарисуется вытолкнутым */
  const pl = me(); if (pl) pushOut(isl, pl);
  const T = terrainOf(isl), cx = X - p.ox, cy = Y - p.oy;
  const [x0, y0, x1, y1] = snapRect(g, cx + p.tx0, cy + p.ty0, cx + p.tx1, cy + p.ty1);
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return;
  g.drawImage(T.cn, (x0 - cx + T.ext) * T.k, (y0 - cy + T.ext) * T.k, w * T.k, h * T.k, x0, y0, w, h);
  if (p.water || p.surf) waterAnim(g, isl, p, cx, cy, [x0, y0, w, h]);
}
/* ============================================================
ПРОПЫ
============================================================ */
/* ---------- скала с водопадом ---------- */
function paintCliff(c, p) {
  const r = p.r, h = p.h, sd = p.seed, N = 22, ox = c.canvas.width / 2, oy = c.canvas.height - r * 0.62;
  const ring = (lv, s) => {
    const out = [];
    for (let i = 0; i <= N; i++) {
      const a = Math.PI * (1 + i / N);
      out.push([ox + Math.cos(a) * r * s, oy + Math.sin(a) * r * 0.46 * s - h * lv]);
    }
    const front = [];
    for (let i = 0; i <= N; i++) {
      const a = i / N * Math.PI, j = 1 + (hs(sd, i + lv * 57) - 0.5) * 0.24;
      front.push([ox + Math.cos(a) * r * s * j, oy + Math.sin(a) * r * 0.46 * s * j - h * lv * (1 + (hs(sd, i * 3 + lv * 19) - 0.5) * 0.14)]);
    }
    return { back: out, front };
  };
  const levels = [[0, 1], [0.34, 0.92], [0.67, 0.86], [1, 0.76]].map(([lv, s]) => ring(lv, s));
  poly(c, levels[3].back.concat(levels[3].front), '#a89a82');
  for (let l = 0; l < 3; l++) for (let i = 0; i < N; i++) {
    const a = levels[l].front, b = levels[l + 1].front;
    const lit = clamp(0.2 + (i + 0.5) / N * 0.7 + (hs(sd, i * 7 + l) - 0.5) * 0.35, 0, 1);
    poly(c, [a[i], a[i + 1], b[i + 1]], mix([86, 76, 68], [226, 210, 176], lit));
    poly(c, [a[i], b[i + 1], b[i]], mix([86, 76, 68], [226, 210, 176], clamp(lit + (hs(sd, i + l * 31) - 0.5) * 0.3, 0, 1)));
    if (hs(sd, i * 11 + l * 5) > 0.72) oval(c, b[i][0], b[i][1] + 5, r * 0.05 + 3, h * 0.035 + 2, '#3f8f55');
  }
  const top = levels[3].front;
  c.lineCap = 'round';
  for (let i = 1; i < N; i += 2) {
    const len = h * (0.08 + hs(sd, i + 70) * 0.28), [x, y] = top[i];
    c.strokeStyle = '#2f7a46'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 7, y + len * 0.5, x + 1, y + len); c.stroke();
    for (let j = 1; j < 5; j++) oval(c, x + (j % 2 ? 6 : -1), y + len * j / 5, 5, 2.6, j % 2 ? '#48a35c' : '#2f7a46', j % 2 ? 0.5 : -0.5);
  }
  for (let i = 0; i < 90; i++) {
    const a = hs(sd, 100 + i) * TAU, d = Math.sqrt(hs(sd, 200 + i) * 0.78);
    const x = ox + Math.cos(a) * r * d, y = oy + Math.sin(a) * r * 0.46 * d - h - (1 - d) * h * 0.14;
    const q = r * (0.06 + hs(sd, 300 + i) * 0.08);
    oval(c, x + 3, y + 3, q, q * 0.68, '#1d5a3c');
    oval(c, x, y, q * 0.92, q * 0.6, ['#2f8a4e', '#3fa65c', '#5cbd68'][i % 3]);
    oval(c, x - q * 0.25, y - q * 0.2, q * 0.42, q * 0.24, '#9ada7c');
    if (i % 13 === 0) oval(c, x, y - 2, 3, 2.4, '#ff6f91');
  }
  for (let i = 0; i <= N; i += 2) {
    const [x, y] = levels[0].front[i], q = r * (0.05 + hs(sd, i + 400) * 0.06);
    oval(c, x, y, q * 1.2, q * 0.75, '#7d6f61'); oval(c, x - 2, y - q * 0.25, q * 0.8, q * 0.45, '#cbbb98');
  }
}
/* водопад: струя появляется из-за края скалы уже смягчённой
   градиентом, расширяется книзу и плавно растворяется в лагуне —
   пена, кольца, туман и подводный след */
function drawFall(g, p, X, Y) {
  const r = p.r, t = time(), q = qk();
  const y0 = Y + r * 0.35 - p.h;      /* кромка скалы, откуда бьёт струя */
  const y1 = Y + r * 0.58;            /* погружение в лагуну */
  const w = r * 0.17;
  const H = y1 - y0;
  /* полотно: узкое у кромки, шире к воде, прозрачное на обоих концах */
  const grad = g.createLinearGradient(0, y0, 0, y1);
  grad.addColorStop(0, 'rgba(95,208,210,0)');
  grad.addColorStop(0.09, 'rgba(154,232,234,0.85)');
  grad.addColorStop(0.45, 'rgba(201,246,246,0.95)');
  grad.addColorStop(0.78, 'rgba(214,250,250,0.7)');
  grad.addColorStop(1, 'rgba(224,252,252,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(X - w * 0.30, y0);
  g.bezierCurveTo(X - w * 0.36, y0 + H * 0.38, X - w * 0.85, y1 - H * 0.30, X - w * 1.15, y1);
  g.lineTo(X + w * 1.15, y1);
  g.bezierCurveTo(X + w * 0.85, y1 - H * 0.30, X + w * 0.36, y0 + H * 0.38, X + w * 0.30, y0);
  g.quadraticCurveTo(X, y0 - w * 0.30, X - w * 0.30, y0);
  g.closePath();
  g.fill();
  /* струи: гаснут у кромки и у воды */
  g.lineCap = 'round';
  for (let i = 0; i < Math.round(26 * q); i++) {
    const u = (t * (0.7 + hs(3, i) * 0.6) + hs(4, i)) % 1;
    const yy = y0 + H * (0.05 + u * u * 0.9);
    const x = X + (hs(9, i) - 0.5) * w * (0.7 + ((yy - y0) / H) * 1.5);
    const env = Math.sin(Math.PI * clamp((yy - y0) / H, 0, 1));
    g.strokeStyle = 'rgba(255,255,255,' + ((0.35 + hs(2, i) * 0.55) * env).toFixed(3) + ')';
    g.lineWidth = 1.2 + hs(1, i) * 1.8;
    g.beginPath(); g.moveTo(x, yy); g.lineTo(x, Math.min(y1 - 6, yy + 6 + u * 18)); g.stroke();
  }
  /* всплеск: пена и расходящиеся кольца на поверхности лагуны */
  const pl = y1 - H * 0.02;
  const foam = g.createRadialGradient(X, pl, 2, X, pl, w * 2);
  foam.addColorStop(0, 'rgba(240,255,253,0.8)');
  foam.addColorStop(0.5, 'rgba(228,252,250,0.32)');
  foam.addColorStop(1, 'rgba(228,252,250,0)');
  g.fillStyle = foam;
  g.beginPath(); g.ellipse(X, pl, w * 2, w * 0.6, 0, 0, TAU); g.fill();
  for (let i = 0; i < 4; i++) {
    const u = (t * 0.26 + i / 4) % 1;
    const rr = w * (0.5 + u * 3.4);
    g.strokeStyle = 'rgba(232,253,251,' + (0.5 * (1 - u)).toFixed(3) + ')';
    g.lineWidth = 1.5 + (1 - u) * 1.5;
    g.beginPath(); g.ellipse(X, pl + u * 5, rr, rr * 0.30, 0, 0, TAU); g.stroke();
  }
  /* туман над местом падения */
  for (let i = 0; i < Math.round(18 * q); i++) {
    const u = (t * 0.8 + hs(11, i)) % 1, x = X + (hs(12, i) - 0.5) * w * 2.8;
    g.fillStyle = 'rgba(245,255,253,' + (0.8 * (1 - u)).toFixed(3) + ')';
    g.beginPath(); g.ellipse(x, pl - u * 15 * hs(13, i), 3 + u * 8, 2 + u * 4, 0, 0, TAU); g.fill();
  }
  /* подводный след: струя уходит в глубину лагуны и тает */
  const deep = g.createLinearGradient(0, pl, 0, pl + H * 0.18);
  deep.addColorStop(0, 'rgba(196,242,242,0.30)');
  deep.addColorStop(1, 'rgba(19,110,134,0)');
  g.fillStyle = deep;
  g.beginPath(); g.ellipse(X, pl + H * 0.06, w * 1.3, H * 0.09, 0, 0, TAU); g.fill();
}
/* ---------- пальма ---------- */
function paintCrown(c, v) {
  const n = 9 + (v % 3), cx = 200, cy = 150;
  const fronds = [];
  for (let i = 0; i < n; i++) fronds.push({ a: i / n * TAU + hs(v, i) * 0.4, len: 135 + hs(v, i + 20) * 55, i });
  fronds.sort((p, q) => Math.sin(p.a) - Math.sin(q.a));
  c.lineCap = 'round';
  for (const f of fronds) {
    const ex = cx + Math.cos(f.a) * f.len, ey = cy + Math.sin(f.a) * f.len * 0.45 + 34 + hs(v, f.i + 40) * 34;
    const mx = cx + Math.cos(f.a) * f.len * 0.55, my = cy + Math.sin(f.a) * f.len * 0.25 - 62 - hs(v, f.i + 60) * 26;
    const at = t => [(1 - t) * (1 - t) * cx + 2 * t * (1 - t) * mx + t * t * ex, (1 - t) * (1 - t) * cy + 2 * t * (1 - t) * my + t * t * ey];
    const front = (Math.sin(f.a) + 1) / 2;
    for (let j = 1; j < 22; j++) {
      const t = j / 22, p = at(t), q = at(t + 0.04), dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
      const leaf = 42 * Math.sin(Math.PI * (0.12 + t * 0.82));
      for (const s of [-1, 1]) {
        const tx = p[0] - dy / l * leaf * s * 0.75 + dx / l * leaf * 0.7;
        const ty = p[1] + dx / l * leaf * s * 0.75 + dy / l * leaf * 0.7 + leaf * 0.34;
        poly(c, [p, [tx, ty], q], s < 0 ? mix([30, 112, 68], [112, 196, 82], front) : mix([20, 82, 60], [58, 150, 74], front));
      }
    }
    c.strokeStyle = '#c6dc7a'; c.lineWidth = 2.6;
    c.beginPath(); c.moveTo(cx, cy); c.quadraticCurveTo(mx, my, ex, ey); c.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const x = cx - 18 + i * 12, y = cy + 8 + (i % 2) * 9;
    oval(c, x, y, 10, 11, '#7a5126'); oval(c, x - 3, y - 4, 4, 4, '#c08f4c');
  }
}
const palmTip = (p, X, Y) => [X + p.lean * p.h, Y - p.h * 0.78];
function palmBase(g, p, X, Y) {
  const sway = Math.sin(time() * 0.9 + p.sway) * p.h * 0.012, tip = palmTip(p, X, Y), seg = 17;
  const mid = [X + p.lean * p.h * 0.12, Y - p.h * 0.42];
  const at = t => [(1 - t) * (1 - t) * X + 2 * t * (1 - t) * mid[0] + t * t * (tip[0] + sway),
    (1 - t) * (1 - t) * Y + 2 * t * (1 - t) * mid[1] + t * t * tip[1]];
  for (let i = 0; i < seg; i++) {
    const a = at(i / seg), b = at((i + 1.15) / seg), wa = p.h * (0.036 - i / seg * 0.018), wb = wa * 0.86;
    poly(g, [[a[0] - wa, a[1]], [b[0] - wb * 1.1, b[1]], [b[0], b[1] + 2], [a[0], a[1] + 3]], '#b08a57');
    poly(g, [[a[0], a[1] + 3], [b[0], b[1] + 2], [b[0] + wb * 1.1, b[1]], [a[0] + wa, a[1]]], '#6f4f33');
  }
  g.lineCap = 'round';
  for (let i = 0; i < Math.round(16 * qk()); i++) {
    const x = X + (hs(p.seed, i) - 0.5) * p.h * 0.2, y = Y + (hs(p.seed, i + 30) - 0.3) * p.h * 0.035;
    g.strokeStyle = ['#2f8a4e', '#55ad5c', '#8fce6c'][i % 3]; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + (x - X) * 0.2, y - 12, x + (x - X) * 0.55, y - 6 - hs(p.seed, i + 60) * 15);
    g.stroke();
  }
}
function palmTop(g, p, X, Y) {
  const t = time(), sway = Math.sin(t * 0.9 + p.sway) * p.h * 0.012, tip = palmTip(p, X, Y), s = p.w / 340;
  const img = sprite('atoll|palm|' + p.variant, 400, 300, c => paintCrown(c, p.variant));
  g.save(); g.translate(tip[0] + sway, tip[1]); g.rotate(Math.sin(t * 1.3 + p.sway) * 0.025);
  g.drawImage(img, -200 * s, -150 * s, 400 * s, 300 * s);
  g.restore();
}
/* ---------- кораллы ---------- */
const CORAL = [['#b8355f', '#f0668a', '#ffc0cd'], ['#c9621f', '#f7963d', '#ffd49a'], ['#6a3f9e', '#9d6fd0', '#dcc2f5'], ['#b8871a', '#eebc35', '#ffe79a'], ['#16807c', '#2fbfae', '#b2f2e2']];
const CORAL_SHAPE = [
  { bx: 1.3, by: 2.5, fx: 0.62 }, { bx: 1.9, by: 2.45, fx: 0.5 }, { bx: 1.5, by: 1.45, fx: 0.95 },
  { bx: 1.35, by: 2.25, fx: 0.8 }, { bx: 1.45, by: 2.0, fx: 0.7 }
];
function paintCoral(c, v) {
  const type = v % 5, col = CORAL[(v / 5 | 0) % 5], X = 150, Y = 270;
  let n = 0; const rnd = () => hs(v + 3, ++n * 7.7);
  c.lineCap = 'round';
  if (type === 0) {
    const branch = (x, y, a, len, w) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      for (const [color, lw, o] of [[col[0], w, 3], [col[1], w * 0.72, 0], [col[2], w * 0.2, -w * 0.18]]) {
        c.strokeStyle = color; c.lineWidth = lw; c.beginPath(); c.moveTo(x + o, y);
        c.quadraticCurveTo((x + ex) / 2 + o + 7, (y + ey) / 2, ex + o, ey); c.stroke();
      }
      if (w > 8) { branch(ex, ey, a - 0.35 - rnd() * 0.35, len * 0.74, w * 0.68); branch(ex, ey, a + 0.35 + rnd() * 0.35, len * 0.74, w * 0.68); }
      else oval(c, ex, ey, w * 0.7, w * 0.7, col[2]);
    };
    for (let i = 0; i < 3; i++) branch(X + (i - 1) * 30, Y, -Math.PI / 2 + (i - 1) * 0.45, 58 + rnd() * 30, 23);
  } else if (type === 1) {
    for (let i = 0; i < 17; i++) {
      const a = Math.PI * (1.08 + i / 16 * 0.84), len = 160 + rnd() * 50;
      c.strokeStyle = i % 2 ? col[1] : col[0]; c.lineWidth = 7;
      const ex = X + Math.cos(a) * len * 0.8, ey = Y + Math.sin(a) * len;
      c.beginPath(); c.moveTo(X, Y); c.quadraticCurveTo(X + Math.cos(a) * len * 0.2, Y - len * 0.55, ex, ey); c.stroke();
      oval(c, ex, ey, 5, 5, col[2]);
    }
    c.strokeStyle = col[1]; c.lineWidth = 2.2;
    for (let q = 35; q < 180; q += 19) { c.beginPath(); c.ellipse(X, Y, q * 0.78, q, 0, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
  } else if (type === 2) {
    for (const [dx, q] of [[0, 92], [-72, 52], [78, 44]]) {
      const x = X + dx, y = Y - q * 0.55;
      const gr = c.createRadialGradient(x - q * 0.3, y - q * 0.4, 2, x, y, q);
      gr.addColorStop(0, col[2]); gr.addColorStop(0.5, col[1]); gr.addColorStop(1, col[0]);
      oval(c, x, y, q, q * 0.72, gr);
      c.strokeStyle = col[0]; c.lineWidth = 4;
      for (let j = -3; j <= 3; j++) {
        c.beginPath();
        for (let s = -1; s <= 1.01; s += 0.1) {
          const wx = x + s * q * 0.86 * Math.sqrt(Math.max(0, 1 - (j / 4) ** 2)), wy = y + j * q * 0.17 + Math.sin(s * 14 + j) * 5;
          s === -1 ? c.moveTo(wx, wy) : c.lineTo(wx, wy);
        }
        c.stroke();
      }
    }
  } else if (type === 3) {
    for (let i = 0; i < 9; i++) {
      const x = X + (i - 4) * 19 + rnd() * 10, len = 60 + rnd() * 125 * (1 - Math.abs(i - 4) / 7), w = 17 + rnd() * 10, lean = (i - 4) * 5;
      const gr = c.createLinearGradient(x - w, 0, x + w, 0);
      gr.addColorStop(0, col[2]); gr.addColorStop(0.45, col[1]); gr.addColorStop(1, col[0]);
      c.strokeStyle = gr; c.lineWidth = w;
      c.beginPath(); c.moveTo(x, Y - w / 2); c.quadraticCurveTo(x, Y - len * 0.5, x + lean, Y - len); c.stroke();
      oval(c, x + lean, Y - len, w * 0.56, w * 0.3, col[2]); oval(c, x + lean, Y - len + 1, w * 0.34, w * 0.17, col[0]);
    }
  } else {
    poly(c, [[X - 22, Y], [X - 12, Y - 90], [X + 14, Y - 90], [X + 26, Y]], col[0]);
    for (const [dx, y, q] of [[-38, Y - 70, 62], [44, Y - 98, 70], [-6, Y - 140, 92]]) {
      oval(c, X + dx, y + 9, q, q * 0.32, col[0]); oval(c, X + dx, y, q, q * 0.3, col[1]);
      for (let j = 0; j < 40; j++) {
        const a = rnd() * TAU, d = Math.sqrt(rnd()) * 0.9;
        oval(c, X + dx + Math.cos(a) * q * d, y + Math.sin(a) * q * 0.3 * d, 4, 3, col[2]);
      }
    }
  }
}
function paintCoralBase(c, v) {
  let n = 0; const rnd = () => hs(v + 13, ++n * 7.7);
  oval(c, 150, 30, 118, 15, 'rgba(150,120,70,.16)');
  for (let i = 0; i < 9; i++) {
    const x = 150 + (rnd() - 0.5) * 190;
    oval(c, x, 28 + rnd() * 6, 10 + rnd() * 14, 6 + rnd() * 6, '#a5947b');
    oval(c, x - 3, 25, 8, 4, '#d9c8a4');
  }
}
/* ---------- тропический куст ---------- */
function paintBush(c, v) {
  let n = 0; const rnd = () => hs(v + 9, ++n * 5.3);
  for (let i = 0; i < 26; i++) {
    const a = Math.PI * (0.95 + rnd() * 1.1), len = 40 + rnd() * 75, x = 120 + (rnd() - 0.5) * 60, y = 160;
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len * 0.85, nx = -Math.sin(a) * 17, ny = Math.cos(a) * 17;
    const mx = (x + ex) / 2, my = (y + ey) / 2 - 16;
    for (const [s, col] of [[1, ['#1d6b47', '#278553', '#3a9a58'][i % 3]], [-1, ['#3fa45a', '#62bd62', '#8ccf68'][i % 3]]]) {
      c.fillStyle = col; c.beginPath(); c.moveTo(x, y);
      c.quadraticCurveTo(mx + nx * s, my + ny * s, ex, ey); c.quadraticCurveTo(mx, my, x, y); c.fill();
    }
  }
  if (v % 3) for (let i = 0; i < 4; i++) {
    const x = 70 + rnd() * 100, y = 75 + rnd() * 60, col = v % 2 ? '#ff5d86' : '#ffb02e';
    for (let j = 0; j < 5; j++) oval(c, x + Math.cos(j * TAU / 5) * 8, y + Math.sin(j * TAU / 5) * 6, 7, 5.5, col, j);
    oval(c, x, y, 3.6, 3, '#fff0a0');
  }
}
/* ---------- актиния ---------- */
function paintAnemone(c, v) {
  const cols = [['#c94f7c', '#ff7fa8', '#ffc0d4'], ['#16807c', '#2fbfae', '#b2f2e2'], ['#c9621f', '#ffb02e', '#ffe79a'], ['#6a3f9e', '#9d6fd0', '#dcc2f5']];
  const col = cols[v % 4], X = 40, Y = 52;
  let n = 0; const rnd = () => hs(v + 21, ++n * 3.1);
  oval(c, X, Y + 3, 15, 6, 'rgba(120,90,50,.25)');
  c.lineCap = 'round';
  for (let i = 0; i < 15; i++) {
    const a = Math.PI * (1.05 + i / 14 * 0.9), len = 16 + rnd() * 13;
    const ex = X + Math.cos(a) * len, ey = Y + Math.sin(a) * len * 0.9;
    c.strokeStyle = i % 2 ? col[1] : col[0]; c.lineWidth = 3.4;
    c.beginPath(); c.moveTo(X, Y); c.quadraticCurveTo(X + Math.cos(a) * len * 0.4, Y - len * 0.5, ex, ey); c.stroke();
    oval(c, ex, ey, 2.6, 2.6, col[2]);
  }
  oval(c, X, Y, 11, 6.5, col[0]); oval(c, X, Y - 1, 7, 4, col[1]); oval(c, X, Y - 1, 3, 1.8, col[2]);
}
/* ============================================================
БИОМ
============================================================ */
const DEF = {
  id: ID, n: 'Атолл с лагуной', ic: '🐠',
  bias: { glass: 15, can: 8, plastic: 6, rope: 5, stone: 4, net: 6, leaf: 5, w_hat_cap: 4, w_top_long: 4, w_shoes_sneakers: 4 },
  fauna: ['crab', 'tentacle', 'gull'],
  flora: {
    leaf: '#3fb096', deep: '#1c6b60', lit: '#86e2c0', trunk: '#6b5a3a',
    accent: '#ff7fa8', accent2: '#ffd166', ground: '#eed9a4', soil: '#d8c79a',
    stone: '#c2b39a', stone2: '#a2937c', shadow: '32,62,58', canopy: 'palm', moss: 0.8
  },
  pal: ['#177a64', '#24a883', '#6fe0b0', '#eed9a4'],
  shore: ['#ffe6d2', 0.80],
  ground: ['#f8e6b6', '#e5cf98', '#c4a96f'],
  patch: ['rgba(150,200,110,.30)', 'rgba(255,240,200,.35)'],
  shoal: ['rgba(80,215,205,.24)', 'rgba(60,200,200,.13)', 'rgba(26,120,153,0)'],
  veg: { tree: 'tree', clusters: 0, trees: [0, 0], bushes: 0, palms: 0, rocks: 0 },
  /* ---------- наполнение ---------- */
  decorate(ctx) {
    const isl = ctx.isl, sd = isl.seed, r = isl.r, push = ctx.push, q = qk();
    const L = layoutOf(isl), m = L.mirror, P = L.lagoon, ch = L.channel;
    const props = ctx.props;
    for (const c of L.cliffs) {
      push('atoll_cliff', c.x, c.y, {
        big: true, ground: true, depth: true, top: true, r: c.r, h: c.h, cr: c.r * 0.5, sy: 0.5,
        fall: c.fall, seed: c.seed, drawBase() { }, drawTop: (g, p, X, Y) => {
          const w = p.r * 2.6, h = p.h * 1.4 + p.r * 1.2;
          const img = sprite('atoll|cliff|' + p.seed + '|' + Math.round(p.r), w, h, cc => paintCliff(cc, p));
          g.drawImage(img, X - img.width / 2, Y - img.height + p.r * 0.62);
          if (p.fall) drawFall(g, p, X, Y);
        }
      });
    }
    const free = (x, y, pad, d) => depth(isl, x, y) < d && !inWater(L, x, y, pad) && !inCliff(L, x, y, pad);
    const crowded = (x, y, kind, d) => props.some(p => p.kind === kind && Math.hypot(p.ox - x, (p.oy - y) * 1.6) < d);
    /* пальмы рощами по краям */
    const base = clamp(r * 0.34, 220, 290);
    const groves = [[-0.66, -0.12, 5], [0.7, 0.04, 4], [-0.46, 0.5, 4], [0.34, 0.6, 3], [0.1, -0.74, 4], [-0.4, -0.58, 3], [0.56, -0.48, 3]];
    groves.forEach(([gx, gy, n], gi) => {
      for (let j = 0; j < n * 2; j++) {
        const s = 6000 + gi * 50 + j;
        const x = m * gx * r + (hs(sd, s) - 0.5) * r * 0.3, y = gy * r * SQUASH + (hs(sd, s + 400) - 0.5) * r * 0.18;
        const hh = base * (0.72 + hs(sd, s + 800) * 0.45);
        if (!free(x, y, 24, 0.84) || crowded(x, y, 'atoll_palm', hh * 0.3)) continue;
        push('atoll_palm', x, y, {
          ground: true, depth: true, top: true, h: hh, w: hh * 0.82, trunk: hh * 0.06, cr: hh * 0.04, sy: 0.6,
          variant: hs(sd, s + 900) * 6 | 0, sway: hs(sd, s + 950) * TAU,
          lean: clamp(x / r * 0.3 + (hs(sd, s + 970) - 0.5) * 0.14, -0.22, 0.22),
          drawBase: palmBase, drawTop: palmTop
        });
      }
    });
    /* коралловые сады */
    const maxCoral = Math.round(24 * q);
    for (let i = 0; i < 90 && props.filter(p => p.kind === 'atoll_coral').length < maxCoral; i++) {
      const a = hs(sd, 7000 + i) * TAU, shore = i % 3 !== 0;
      const d = shore ? coast(isl, a) * (0.74 + hs(sd, 7100 + i) * 0.14) : 1;
      const x = shore ? Math.cos(a) * d : P.x + Math.cos(a) * (P.rx * 1.3);
      const y = shore ? Math.sin(a) * d * SQUASH : P.y + Math.sin(a) * (P.ry * 1.4);
      const rr = 26 + hs(sd, 7200 + i) * 30;
      if (!free(x, y, rr * 0.7, 0.88) || crowded(x, y, 'atoll_coral', rr * 2) || crowded(x, y, 'atoll_palm', rr + 18)) continue;
      const v = hs(sd, 7300 + i) * 25 | 0;
      push('atoll_coral', x, y, {
        big: true, ground: true, depth: true, top: true, r: rr, h: rr * CORAL_SHAPE[v % 5].by, cr: rr * 0.6, sy: 0.55, variant: v,
        drawBase: (g, p, X, Y) => {
          const img = sprite('atoll|coralBase|' + p.variant, 300, 48, c => paintCoralBase(c, p.variant)), s = p.r / 90;
          g.drawImage(img, X - 150 * s, Y - 28 * s, 300 * s, 48 * s);
        },
        drawTop: (g, p, X, Y) => {
          const img = sprite('atoll|coral|' + p.variant, 300, 300, c => paintCoral(c, p.variant)), s = p.r / 90;
          g.save(); g.translate(X, Y);
          g.transform(1, 0, Math.sin(time() * 1.4 + p.seed) * (p.variant % 5 === 1 ? 0.035 : 0.008), 1, 0, 0);
          g.drawImage(img, -150 * s, -270 * s, 300 * s, 300 * s);
          g.restore();
        }
      });
    }
    /* подлесок */
    const maxBush = Math.round(30 * q);
    for (let i = 0; i < 130 && props.filter(p => p.kind === 'atoll_bush').length < maxBush; i++) {
      const a = hs(sd, 8000 + i) * TAU, d = Math.sqrt(hs(sd, 8100 + i)) * r * 0.74;
      const x = Math.cos(a) * d, y = Math.sin(a) * d * SQUASH, rr = 24 + hs(sd, 8200 + i) * 26;
      if (!free(x, y, rr * 0.7, 0.78) || crowded(x, y, 'atoll_bush', rr * 1.5) || crowded(x, y, 'atoll_coral', rr + 26) || crowded(x, y, 'atoll_palm', rr + 10)) continue;
      push('atoll_bush', x, y, {
        ground: true, depth: true, top: true, r: rr, h: rr * 1.3, cr: rr * 0.45, sy: 0.55, variant: hs(sd, 8300 + i) * 12 | 0,
        drawBase: (g, p, X, Y) => {
          g.lineCap = 'round';
          for (let j = 0; j < 7; j++) {
            const gx = X + (hs(p.seed, j + 11) - 0.5) * p.r * 1.1, gy = Y + (hs(p.seed, j + 21) - 0.4) * p.r * 0.14;
            g.strokeStyle = ['#2f8a4e', '#55ad5c', '#8fce6c'][j % 3]; g.lineWidth = 2;
            g.beginPath(); g.moveTo(gx, gy);
            g.quadraticCurveTo(gx + (gx - X) * 0.2, gy - 8, gx + (gx - X) * 0.5, gy - 5 - hs(p.seed, j + 31) * 9);
            g.stroke();
          }
        },
        drawTop: (g, p, X, Y) => {
          const img = sprite('atoll|bush|' + p.variant, 240, 180, c => paintBush(c, p.variant)), s = p.r / 90;
          g.save(); g.translate(X, Y); g.transform(1, 0, Math.sin(time() * 1.6 + p.seed) * 0.02, 1, 0, 0);
          g.drawImage(img, -120 * s, -160 * s, 240 * s, 180 * s);
          g.restore();
        }
      });
    }
    /* актинии у лагуны и протоки — по ним можно ходить */
    const maxAn = Math.round(14 * q);
    for (let i = 0; i < 46 && props.filter(p => p.kind === 'atoll_anemone').length < maxAn; i++) {
      const a = hs(sd, 9000 + i) * TAU;
      let x, y;
      if (i % 3 === 0) {
        const n = 8 + (hs(sd, 9100 + i) * (ch.length - 12) | 0), p = ch[n], s = hs(sd, 9200 + i) > 0.5 ? 1 : -1;
        x = p.x + s * (p.w + 10 + hs(sd, 9300 + i) * 14); y = p.y + (hs(sd, 9400 + i) - 0.5) * 10;
      } else {
        x = P.x + Math.cos(a) * P.rx * (1.18 + hs(sd, 9500 + i) * 0.2);
        y = P.y + Math.sin(a) * P.ry * (1.2 + hs(sd, 9600 + i) * 0.22);
      }
      const rr = 9 + hs(sd, 9700 + i) * 8;
      if (!free(x, y, 4, 0.9) || crowded(x, y, 'atoll_coral', rr + 20) || crowded(x, y, 'atoll_bush', rr + 16)) continue;
      push('atoll_anemone', x, y, {
        ground: true, depth: true, r: rr, h: rr, cr: 0, variant: hs(sd, 9800 + i) * 8 | 0,
        drawBase: (g, p, X, Y) => {
          const img = sprite('atoll|anemone|' + p.variant, 80, 80, c => paintAnemone(c, p.variant)), s = p.r / 26;
          const k = 1 + Math.sin(time() * 1.8 + p.seed) * 0.05;
          g.save(); g.translate(X, Y); g.scale(1, k);
          g.drawImage(img, -40 * s, -52 * s, 80 * s, 80 * s);
          g.restore();
        }
      });
    }
  },
  /* ---------- чистим общие камни и режем землю на плитки ---------- */
  decorateAfter(ctx) {
    const isl = ctx.isl, props = ctx.props, push = ctx.push;
    const junk = new Set(['boulder', 'mossStone', 'bush', 'tree', 'pine', 'palmTree', 'deadTree']);
    for (let i = props.length - 1; i >= 0; i--) if (junk.has(props[i].kind)) props.splice(i, 1);
    const L = layoutOf(isl), ext = isl.r * 1.4;
    const x0 = -ext, x1 = ext, y0 = -ext * 0.92, y1 = ext * 0.92;
    const cols = Math.max(1, Math.ceil((x1 - x0) / 440)), rows = Math.max(1, Math.ceil((y1 - y0) / 280));
    const tw = (x1 - x0) / cols, th = (y1 - y0) / rows;
    for (let ry = 0; ry < rows; ry++) for (let cx = 0; cx < cols; cx++) {
      const tx0 = x0 + cx * tw, ty0 = y0 + ry * th, tx1 = tx0 + tw, ty1 = ty0 + th;
      const P = L.lagoon;
      let water = tx1 > P.x - P.rx * 1.25 && tx0 < P.x + P.rx * 1.25 && ty1 > P.y - P.ry * 1.4 && ty0 < P.y + P.ry * 1.4;
      if (!water) water = L.channel.some(p => p.x + p.w + 30 > tx0 && p.x - p.w - 30 < tx1 && p.y + p.w + 30 > ty0 && p.y - p.w - 30 < ty1);
      let dmin = 1e9, dmax = 0;
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
        const d = depth(isl, tx0 + tw * i / 4, ty0 + th * j / 4); dmin = Math.min(dmin, d); dmax = Math.max(dmax, d);
      }
      const surf = dmin < 1.28 && dmax > 0.82;
      if (!water && !surf && (dmin > 1.32 || dmax < 0.02)) continue;
      push('atoll_ground', tx0 + tw / 2, ty0 + th / 2, {
        flat: true, ground: true, cr: 0, r: 0, isl, tx0, ty0, tx1, ty1, tw, th, water, surf,
        drawBase: drawGroundTile
      });
    }
  }
};
R.register(DEF);
/* ============================================================
КАК ПОПАСТЬ · отладочный API (консоль)
============================================================ */
let spawnSeq = 0;
function loaded() {
  try { return (typeof islands !== 'undefined' && Array.isArray(islands)) ? islands.filter(Boolean) : []; }
  catch (e) { return []; }
}
function me() { try { return typeof ME !== 'undefined' ? ME : null; } catch (e) { return null; } }
function travelNow() { try { return typeof travel === 'number' ? travel : 0; } catch (e) { return 0; } }
function landing(isl) {
  const L = layoutOf(isl), r = isl.r;
  const cands = [[0, r * 0.62], [-r * 0.6, r * 0.3], [r * 0.6, r * 0.3], [0, -r * 0.72], [-r * 0.72, -r * 0.2], [r * 0.72, -r * 0.2]];
  for (const [ox, oy] of cands) {
    if (inWater(L, ox, oy, 44) || inCliff(L, ox, oy, 44) || depth(isl, ox, oy) > 0.82) continue;
    const s = window.openSpot ? window.openSpot(isl, ox, oy, 12) : { ox, oy };
    if (!inWater(L, s.ox, s.oy, 28) && !inCliff(L, s.ox, s.oy, 28)) return s;
  }
  return window.openSpot ? window.openSpot(isl, 0, r * 0.6, 12) : { ox: 0, oy: r * 0.6 };
}
window.RaftAtoll = {
  id: ID,
  def: DEF,
  flush() { terrainCache.clear(); layoutCache.clear(); spriteCache.clear(); },
  list() {
    const p = me();
    return loaded().filter(i => i.bio === ID).map(i => ({
      id: i.id, r: Math.round(i.r), tier: i.tier,
      dist: p ? Math.round(Math.hypot(i.x - p.x, i.y - p.y)) : null,
      props: (i._props || []).length
    }));
  },
  nearest() {
    const p = me(), list = loaded().filter(i => i.bio === ID);
    if (!list.length) return null;
    if (!p) return list[0];
    return list.reduce((a, b) => Math.hypot(a.x - p.x, a.y - p.y) <= Math.hypot(b.x - p.x, b.y - p.y) ? a : b);
  },
  /* телепорт на ближайший атолл (на сухой песок, не в лагуну) */
  goto() {
    const isl = this.nearest(), p = me();
    if (!isl) return 'Атолл не загружен. Вызови RaftAtoll.spawn() или RaftAtoll.force().';
    if (!p) return 'Игрок ещё не готов.';
    const s = landing(isl);
    p.x = isl.x + s.ox; p.y = isl.y + s.oy;
    if (typeof window.bumpIslVer === 'function') window.bumpIslVer();
    return { остров: isl.id, высадка: { x: Math.round(p.x), y: Math.round(p.y) } };
  },
  /* превратить ближайший обычный остров в атолл */
  force() {
    const p = me(), list = loaded().filter(i => i.bio !== ID && i.tier !== 'tiny');
    if (!list.length) return 'Нет подходящего острова рядом.';
    const isl = p ? list.reduce((a, b) => Math.hypot(a.x - p.x, a.y - p.y) <= Math.hypot(b.x - p.x, b.y - p.y) ? a : b) : list[0];
    isl.bio = ID; isl.name = DEF.n; isl.ic = DEF.ic; isl.bias = DEF.bias; isl.uniqueLoot = null;
    if (window.RaftIslands && window.RaftIslands.redraw) window.RaftIslands.redraw(isl);
    this.flush();
    if (typeof window.bumpIslVer === 'function') window.bumpIslVer();
    return { остров: isl.id, биом: isl.bio };
  },
  /* создать атолл прямо рядом с игроком */
  spawn() {
    const mk = window.makeIsland, push = window.pushUniqueIsland;
    if (typeof mk !== 'function' || typeof push !== 'function') return 'Ядро не готово.';
    const p = me(), tr = travelNow(), id = 9000 + (++spawnSeq);
    const px = p ? p.x : 0, py = p ? p.y : 0;
    const isl = mk(id, tr + px + 1600, py, id * 7.13 + 3.77, 0, { bio: ID, tier: 'major', r: 1150 });
    isl.y = py;
    if (!push(isl, true)) return 'Не удалось разместить остров.';
    if (typeof window.bumpIslVer === 'function') window.bumpIslVer();
    return { остров: isl.id, дистанция: Math.round(Math.hypot(isl.x - px, isl.y - py)), дальше: 'RaftAtoll.goto()' };
  }
};
})();