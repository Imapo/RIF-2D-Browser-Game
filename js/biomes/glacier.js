'use strict';
/* ============================================================
RIF · СНЕЖНЫЙ БИОМ «ГОРНАЯ ДИОРАМА» (biome id: glacier)
Рельефные горы (3D-сетка с освещением), стройные ели, реки из
гротов (в океан водопадом или в озёра), ледяные колонны, валуны,
красные кусты и каменная «плита» под островом.
Работает на простом API ядра: decorate/decorateAfter + пропы с
собственными drawBase/drawTop. Старый биом snow не меняется.

Земля (плита, снег, русла, тени) запекается в один холст на остров
и рисуется плитками (glacier_ground) в плоском слое — под лутом,
под игроком и под деревьями. Течение, блики и водопады анимируются
поверх плиток.
============================================================ */
(function () {
const R = window.RaftBiomes;
if (!R || typeof R.register !== 'function') {
  console.error('[RIF] glacier.js: подключи js/biomes/registry.js ДО glacier.js');
  return;
}
const ID = 'glacier';
const TAU = Math.PI * 2;
const SQUASH = typeof R.ISL_SQUASH === 'number' ? R.ISL_SQUASH : 0.82;
const LIGHT = (R.LIGHT && isFinite(R.LIGHT.x) && isFinite(R.LIGHT.y)) ? R.LIGHT : { x: 0.56, y: 0.32 };
const hs = typeof R.hs === 'function' ? R.hs : (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')';
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const SHADOW = '70,96,122', TRUNK = '#5b4232', WALL = 26;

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
function shadeCol(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return 'rgb(' + [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => Math.round(a < 0 ? v * (1 + a) : v + (255 - v) * a)).join(',') + ')';
}
function coast(isl, a) {
  const f = window.islR;
  if (typeof f === 'function') { const v = f(isl, a); if (isFinite(v) && v > 0) return v; }
  if (typeof R.defaultShape === 'function') { const v = R.defaultShape(isl, a); if (isFinite(v) && v > 0) return v; }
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

/* ---------- кэши спрайтов: обычные и тяжёлые (горы) ---------- */
const spriteCache = new Map(), bigCache = new Map();
function sprite(key, w, h, paint, big) {
  const cache = big ? bigCache : spriteCache;
  let c = cache.get(key);
  if (c) { if (big) { cache.delete(key); cache.set(key, c); } return c; }
  c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h);
  paint(c.getContext('2d'));
  if (cache.size > (big ? 8 : 220)) cache.delete(cache.keys().next().value);
  cache.set(key, c);
  return c;
}
/* шум значений для рельефа */
function noise(sd, x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const v = (a, b) => hs(sd, a * 57.31 + b * 131.7 + 11);
  const u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy);
  return (v(ix, iy) * (1 - u) + v(ix + 1, iy) * u) * (1 - w) + (v(ix, iy + 1) * (1 - u) + v(ix + 1, iy + 1) * u) * w;
}

/* ============================================================
ГОРА · сетка высот, гребни и кулуары, снег/скала по уклону
============================================================ */
const MW = 1.18, MD = 0.46;
function heightFn(sd, summits) {
  const tops = [[(hs(sd, 1) - 0.5) * 0.16, -0.08, 1, 1]];
  for (let i = 1; i < summits; i++) {
    const side = i % 2 ? -1 : 1;
    tops.push([side * (0.28 + hs(sd, i + 3) * 0.30), (hs(sd, i + 9) - 0.55) * 0.45, 0.48 + hs(sd, i + 15) * 0.30, 0.55 + hs(sd, i + 21) * 0.15]);
  }
  return (u, v) => {
    const wu = u + (noise(sd, u * 3 + 7, v * 3) - 0.5) * 0.20, wv = v + (noise(sd, u * 3, v * 3 + 9) - 0.5) * 0.20;
    let z = 0;
    for (const [tu, tv, th, tr] of tops) {
      const du = wu - tu, dv = wv - tv, d = Math.hypot(du, dv) / tr;
      if (d >= 1) continue;
      const a = Math.atan2(dv, du);
      const rid = 1 - Math.abs(noise(sd + th * 99, a * 2.6 + 9, d * 1.6) * 2 - 1); /* радиальные гребни */
      const q = th * Math.pow(1 - d, 1.25) * (1 + (rid - 0.62) * 0.55 * Math.min(1, d * 2.4));
      if (q > z) z = q;
    }
    const fine = (noise(sd + 5, u * 9, v * 9) - 0.5) * 0.06 + (noise(sd + 8, u * 19, v * 19) - 0.5) * 0.025;
    const edge = clamp((1 - Math.hypot(u, v)) * 4, 0, 1);
    return Math.max(0, z + fine * Math.min(1, z * 4)) * edge;
  };
}
/* радиус подножия по 48 направлениям — ровно то, что нарисовано */
const footCache = new Map();
function footOf(p) {
  const key = p.seed + '|' + (p.peaks || 3);
  let F = footCache.get(key);
  if (!F) {
    const height = heightFn(p.seed, p.peaks || 3), raw = [];
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * TAU; let d = 1;
      while (d > 0.12 && height(Math.cos(a) * d, Math.sin(a) * d) < 0.075) d -= 0.02;
      raw.push(d);
    }
    F = raw.map((d, i) => (raw[(i + 47) % 48] + d * 2 + raw[(i + 1) % 48]) / 4);
    if (footCache.size > 64) footCache.clear();
    footCache.set(key, F);
  }
  return F;
}
function peakCollide(x, y, pr, p, cx, cy) {
  const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
  const a = Math.atan2(dy / MD, dx / MW), F = footOf(p);
  const k = ((a / TAU + 1) % 1) * 48, i = Math.floor(k) % 48, q = F[i] + (F[(i + 1) % 48] - F[i]) * (k - Math.floor(k));
  const edge = Math.hypot(Math.cos(a) * q * p.r * MW, Math.sin(a) * q * p.r * MD), min = edge + pr * 0.6;
  if (d >= min) return null;
  if (d < 0.001) return { x: cx, y: cy + min };
  return { x: cx + dx / d * min, y: cy + dy / d * min };
}
/* контур того, что реально нарисовано: каждая точка горы, включая вершину */
function silhouette(mt) {
  const height = heightFn(mt.seed, mt.peaks), out = [];
  for (let j = 0; j <= 40; j++) for (let i = 0; i <= 40; i++) {
    const u = i / 20 - 1, v = j / 20 - 1, z = height(u, v);
    if (z > 0.004) out.push([u * MW, v * MD, z]);
  }
  return out;
}
/* сдвигаем к центру и уменьшаем, пока гора не поместится на острове */
function fitMountain(isl, mt) {
  const pts = silhouette(mt);
  const fits = () => pts.every(([u, v, z]) => {
    const x = mt.x + u * mt.r, y = mt.y + v * mt.r;
    return depth(isl, x, y) < 0.95 && (z > 0.3 || depth(isl, x, y - z * mt.h) < 0.98); /* выше — только пики */
  });
  for (let n = 0; n < 45 && !fits(); n++) { mt.x *= 0.96; mt.y *= 0.96; mt.r *= 0.988; mt.h *= 0.988; }
  return mt;
}
const mirror = isl => (hs(isl.seed, 900) > 0.5 ? -1 : 1);
const mountainCache = new Map();
function mountainsOf(isl) {
  const key = isl.id + '|' + isl.seed + '|' + Math.round(isl.r);
  let list = mountainCache.get(key);
  if (list) return list;
  const r = isl.r, sd = isl.seed, m = mirror(isl), k = r * SQUASH;
  /* x, y, радиус, высота (в долях острова), число вершин */
  list = [[-0.32, -0.34, 0.48, 0.78, 4], [0.46, -0.20, 0.38, 0.62, 3], [-0.62, 0.12, 0.27, 0.44, 2], [0.68, 0.14, 0.25, 0.40, 2]].map(([x, y, sr, sh, peaks], i) => {
    const pr = r * sr * (0.94 + hs(sd, 89 + i) * 0.14);
    return fitMountain(isl, {
      x: m * (x + (hs(sd, 81 + i) - 0.5) * 0.08) * r, y: (y + (hs(sd, 85 + i) - 0.5) * 0.06) * k, r: pr,
      h: Math.max(r * sh * (0.92 + hs(sd, 93 + i) * 0.18), pr * 1.3), peaks, seed: hs(sd, 700 + i) * 997
    });
  });
  if (mountainCache.size > 24) mountainCache.clear();
  mountainCache.set(key, list);
  return list;
}

/* ============================================================
РЕКИ · из подножия горы в океан (водопадом) или в озеро
============================================================ */
function distSeg(px, py, ax, ay, bx, by) {
  const abx = bx - ax, aby = by - ay, L2 = abx * abx + aby * aby || 1;
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / L2, 0, 1);
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}
function nearPath(pts, x, y, pad) {
  for (let i = 0; i < pts.length - 1; i++) if (distSeg(x, y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) < pad) return true;
  return false;
}
function spline(c, steps) {
  const out = [];
  for (let i = 0; i < c.length - 1; i++) {
    const a = c[i - 1] || c[i], b = c[i], d = c[i + 1], e = c[i + 2] || d;
    for (let j = 0; j < steps; j++) {
      const t = j / steps, t2 = t * t, t3 = t2 * t;
      const f = k => 0.5 * (2 * b[k] + (d[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k]) * t2 + (3 * b[k] - a[k] - 3 * d[k] + e[k]) * t3);
      out.push({ x: f(0), y: f(1) });
    }
  }
  const l = c[c.length - 1]; out.push({ x: l[0], y: l[1] });
  return out;
}
function buildRiver(isl, mt, done, n, lake, attempt) {
  const sd = isl.seed + n * 131 + attempt * 17, r = isl.r, half = (n ? 20 : 28) + hs(sd, 1) * (n ? 12 : 10);
  /* устье грота на переднем склоне горы */
  const ang = Math.PI * (0.22 + hs(sd, 2) * 0.56), F = footOf(mt), q = F[Math.round(ang / TAU * 48) % 48] * 0.92;
  const sx = mt.x + Math.cos(ang) * q * mt.r * MW, sy = mt.y + Math.sin(ang) * q * mt.r * MD;
  if (depth(isl, sx, sy) > 0.82) return null;
  let ex, ey, pool = null;
  if (lake) {
    const rx = half * (2.4 + hs(sd, 3) * 1.6);
    ex = sx + (hs(sd, 4) - 0.5) * r * 0.7; ey = sy + r * (0.16 + hs(sd, 5) * 0.34) * SQUASH;
    pool = { x: ex, y: ey, rx, ry: rx * 0.55, seed: sd };
    if (depth(isl, ex - rx, ey) > 0.86 || depth(isl, ex + rx, ey) > 0.86 || depth(isl, ex, ey + pool.ry) > 0.86) return null;
  } else {
    const a = -0.15 * Math.PI + hs(sd, 6) * 1.3 * Math.PI, d = coast(isl, a) * 1.09;
    ex = Math.cos(a) * d; ey = Math.sin(a) * d * SQUASH;
  }
  const first = [sx, sy + Math.min(70, r * 0.1)], dx = ex - first[0], dy = ey - first[1], L = Math.hypot(dx, dy) || 1;
  const bends = 1.4 + hs(sd, 7) * 2.2, amp = Math.min(L * 0.2, r * (0.04 + hs(sd, 8) * 0.13)), ph = hs(sd, 9) < 0.5 ? 0 : Math.PI;
  const ctrl = [[sx, sy - 14], first];
  for (let i = 1; i < 7; i++) {
    const t = i / 7, off = Math.sin(t * Math.PI * bends + ph) * amp * Math.sin(t * Math.PI) + (hs(sd, 20 + i) - 0.5) * half;
    ctrl.push([first[0] + dx * t - dy / L * off, first[1] + dy * t + dx / L * off]);
  }
  ctrl.push([ex, ey]);
  const pts = spline(ctrl, 12);
  const mts = mountainsOf(isl);
  for (let i = 12; i < pts.length; i++) {
    const p = pts[i];
    /* не заходим на склоны, не прячемся за горами и не пересекаем другие реки */
    if (mts.some(m => peakCollide(p.x, p.y, half + 8, m, m.x, m.y) || (Math.abs(p.x - m.x) < m.r * 0.8 && p.y < m.y && p.y > m.y - m.h * 0.6))) return null;
    if (done.some(o => nearPath(o.pts, p.x, p.y, o.half + half + 26) || (o.pool && Math.hypot(p.x - o.pool.x, (p.y - o.pool.y) * 1.8) < o.pool.rx + half + 20))) return null;
    if (lake && depth(isl, p.x, p.y) > 0.86) return null;
  }
  if (!lake) {
    let run = 0;
    for (let i = 1; i < pts.length; i++) {
      const d = depth(isl, pts[i].x, pts[i].y);
      if (d >= 1) break;
      if (d > 0.87) run += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }
    if (run > r * 0.17 + half) return null;
  }
  if (pool && done.some(o => nearPath(o.pts, pool.x, pool.y, o.half + pool.rx))) return null;
  if (!lake) {
    const i = pts.findIndex((p, k) => k > 12 && depth(isl, p.x, p.y) >= 1);
    if (i < 0) return null;
    pts.length = i + 1;
    const a = pts[i - 3], b = pts[i], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    pts.push({ x: b.x + (b.x - a.x) / l * half * 2.5, y: b.y + (b.y - a.y) / l * half * 2.5 });
  }
  return { pts, half, pool, seed: sd, mouth: { x: sx, y: sy }, source: mt };
}
const riverCache = new Map();
function riversOf(isl) {
  const key = isl.id + '|' + isl.seed + '|' + Math.round(isl.r);
  let list = riverCache.get(key);
  if (list) return list;
  list = [];
  const sd = isl.seed, mts = mountainsOf(isl);
  const want = 1 + (hs(sd, 910) > 0.3 ? 1 : 0) + (hs(sd, 911) > 0.7 ? 1 : 0), start = hs(sd, 912) * 4 | 0;
  for (let j = 0; j < mts.length && list.length < want; j++) {
    const mt = mts[(start + j) % mts.length], n = list.length, lake = hs(sd, 920 + j) < (n ? 0.55 : 0.25);
    for (let a = 0; a < 60; a++) {
      const rv = buildRiver(isl, mt, list, n, a < 30 ? lake : !lake, a);
      if (rv) { list.push(rv); break; }
    }
  }
  if (riverCache.size > 24) riverCache.clear();
  riverCache.set(key, list);
  return list;
}
/* русло с неровными берегами + длины для движения по течению */
const geoCache = new WeakMap();
function geoOf(rv) {
  let G = geoCache.get(rv);
  if (G) return G;
  const pts = rv.pts, len = [0], nrm = [], wid = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
    nrm.push([-dy / L, dx / L]);
    if (i) len.push(len[i - 1] + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y));
    wid.push(rv.half * (0.82 + Math.min(1, len[i] / 260) * 0.14 + noise(rv.seed + 31, len[i] / 90, 1) * 0.34 + noise(rv.seed + 32, len[i] / 27, 2) * 0.12));
  });
  const bb = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
  pts.forEach((p, i) => {
    bb.x0 = Math.min(bb.x0, p.x - wid[i]); bb.x1 = Math.max(bb.x1, p.x + wid[i]);
    bb.y0 = Math.min(bb.y0, p.y - wid[i]); bb.y1 = Math.max(bb.y1, p.y + wid[i]);
  });
  if (rv.pool) {
    const P = rv.pool;
    bb.x0 = Math.min(bb.x0, P.x - P.rx * 1.3); bb.x1 = Math.max(bb.x1, P.x + P.rx * 1.3);
    bb.y0 = Math.min(bb.y0, P.y - P.ry * 1.4); bb.y1 = Math.max(bb.y1, P.y + P.ry * 1.4);
  }
  G = { pts, len, nrm, wid, total: len[len.length - 1], bb };
  geoCache.set(rv, G);
  return G;
}
/* точка на расстоянии d по течению; f=-1..1 поперёк русла */
function along(G, d, f) {
  let lo = 0, hi = G.len.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (G.len[m] <= d) lo = m; else hi = m; }
  const t = (d - G.len[lo]) / ((G.len[hi] - G.len[lo]) || 1), a = G.pts[lo], b = G.pts[hi];
  const w = G.wid[lo] + (G.wid[hi] - G.wid[lo]) * t, n = G.nrm[lo], n2 = G.nrm[hi];
  return { x: a.x + (b.x - a.x) * t + (n[0] + (n2[0] - n[0]) * t) * w * f, y: a.y + (b.y - a.y) * t + (n[1] + (n2[1] - n[1]) * t) * w * f };
}
/* контур русла; k — доля ширины, grow — припуск в пикселях */
function channelShape(g, G, k, grow, dy) {
  g.beginPath();
  const P = (i, s) => { const w = (G.wid[i] * k + grow) * s; return [G.pts[i].x + G.nrm[i][0] * w, G.pts[i].y + G.nrm[i][1] * w + (dy || 0)]; };
  for (let i = 0; i < G.pts.length; i++) { const [x, y] = P(i, 1); i ? g.lineTo(x, y) : g.moveTo(x, y); }
  for (let i = G.pts.length - 1; i >= 0; i--) { const [x, y] = P(i, -1); g.lineTo(x, y); }
  g.closePath();
}
function lakeShape(g, P, k, grow, dy) {
  g.beginPath();
  for (let i = 0; i <= 28; i++) {
    const a = i / 28 * TAU, j = 0.86 + noise(P.seed, (i % 28) * 0.45, 5) * 0.3;
    const x = P.x + Math.cos(a) * (P.rx * k * j + grow), y = P.y + Math.sin(a) * (P.ry * k * j + grow * 0.8) + (dy || 0);
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath();
}
const nearRiver = (isl, x, y, pad) => riversOf(isl).some(rv => nearPath(rv.pts, x, y, rv.half * 1.2 + pad) ||
  (rv.pool && Math.hypot((x - rv.pool.x) / (rv.pool.rx + pad), (y - rv.pool.y) / (rv.pool.ry + pad)) < 1.1));

/* водопад там, где река доходит до края плиты */
function fallOf(isl, rv) {
  if (rv.pool) return null;
  if (rv._fall !== undefined) return rv._fall;
  rv._fall = null;
  const out = rv.pts.find((p, i) => i > 12 && depth(isl, p.x, p.y) >= 1);
  if (!out) return rv._fall;
  const a0 = Math.atan2(out.y / SQUASH, out.x), arc = [];
  for (let i = -24; i <= 24; i++) {
    const a = a0 + i * 0.006, d = coast(isl, a), p = { x: Math.cos(a) * d, y: Math.sin(a) * d * SQUASH };
    if (nearPath(rv.pts, p.x, p.y, rv.half * 1.02)) arc.push(p);
  }
  if (arc.length < 2) return rv._fall;
  const bb = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
  for (const p of arc) { bb.x0 = Math.min(bb.x0, p.x); bb.x1 = Math.max(bb.x1, p.x); bb.y0 = Math.min(bb.y0, p.y); bb.y1 = Math.max(bb.y1, p.y); }
  bb.y1 += WALL + 12; bb.y0 -= 4;
  rv._fall = { arc, out, bb };
  return rv._fall;
}
const fallPath = (g, f) => {
  g.beginPath();
  f.arc.forEach((p, i) => (i ? g.lineTo(p.x, p.y - 1) : g.moveTo(p.x, p.y - 1)));
  for (let i = f.arc.length - 1; i >= 0; i--) g.lineTo(f.arc[i].x, f.arc[i].y + WALL + 3);
  g.closePath();
};

/* берега и глубина всех водоёмов слой за слоем — устья сливаются без швов */
function drawBeds(g, list) {
  for (const [col, k, grow, dy] of [['rgba(120,160,196,.20)', 1, 15, 3], ['rgba(140,178,210,.35)', 1, 9, 2], ['#ffffff', 1, 6, -1],
    ['#6f8a9c', 1, 2, 0], ['#63b9cc', 1, 0, 2], ['#3897b8', 0.84, 0, 3], ['#23769f', 0.66, 0, 3], ['#175c87', 0.46, 0, 3], ['#104a74', 0.24, 0, 3]]) {
    g.fillStyle = col;
    for (const rv of list) {
      channelShape(g, geoOf(rv), k, grow, dy); g.fill();
      if (rv.pool) { lakeShape(g, rv.pool, k, grow, dy); g.fill(); }
    }
  }
  /* камешки вдоль кромки */
  for (const rv of list) {
    const G = geoOf(rv), sd = rv.seed;
    for (let i = 0; i < G.total / 12; i++) {
      const p = along(G, hs(sd, 7000 + i) * G.total, (i % 2 ? 1 : -1) * (1.04 + hs(sd, 7100 + i) * 0.12)), rr = 1.5 + hs(sd, 7200 + i) * 3.5;
      if (rv.pool && Math.hypot(p.x - rv.pool.x, (p.y - rv.pool.y) * 1.8) < rv.pool.rx * 1.2) continue;
      g.fillStyle = i % 3 ? '#566978' : '#8fa1ae';
      g.beginPath(); g.ellipse(p.x, p.y, rr, rr * 0.65, 0, 0, TAU); g.fill();
      g.fillStyle = '#f6fbff';
      g.beginPath(); g.ellipse(p.x - rr * 0.15, p.y - rr * 0.4, rr * 0.7, rr * 0.3, 0, 0, TAU); g.fill();
    }
  }
}

/* ---------- анимация воды: рябь, течение, льдины, озёра, водопады ---------- */
function ripples(key, count, color, lw) {
  return sprite('glacier|water|' + key, 256, 256, c => {
    c.lineCap = 'round'; c.strokeStyle = color;
    for (let i = 0; i < count; i++) {
      const x = hs(key, i) * 256, y = hs(key, i + 500) * 256, l = 8 + hs(key, i + 900) * 22, b = (hs(key, i + 1300) - 0.5) * 11;
      c.lineWidth = lw * (0.5 + hs(key, i + 1700));
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
        c.beginPath(); c.moveTo(x + ox - l / 2, y + oy); c.quadraticCurveTo(x + ox, y + oy + b, x + ox + l / 2, y + oy); c.stroke();
      }
    }
  });
}
/* два слоя ряби плывут с разной скоростью — вода «дышит» */
function shimmer(g, t, x0, y0, w, h) {
  [[ripples(71, 70, 'rgba(8,48,84,.55)', 3), 34, 5, 0.8], [ripples(72, 55, 'rgba(186,236,250,.55)', 1.6), 58, -7, 0.75]].forEach(([tile, speed, swing, a]) => {
    g.save();
    const ox = Math.sin(t * 0.7) * swing, oy = (t * speed) % 256;
    g.translate(ox, oy); g.globalAlpha *= a;
    g.fillStyle = g.createPattern(tile, 'repeat');
    g.fillRect(x0 - ox, y0 - oy, w, h);
    g.restore();
  });
}
function glint(g, x, y, a) {
  const s = 2 + a * 4;
  g.strokeStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')'; g.lineWidth = 1.1;
  g.beginPath(); g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s * 0.55); g.lineTo(x, y + s * 0.55); g.stroke();
}
function drawFlow(g, rv, t, tile) {
  const G = geoOf(rv), sd = rv.seed;
  const inTile = (x, y, pad) => x > tile.x0 - pad && x < tile.x1 + pad && y > tile.y0 - pad && y < tile.y1 + pad;
  g.save();
  channelShape(g, G, 1, -2); g.clip();
  shimmer(g, t, tile.x0, tile.y0, tile.x1 - tile.x0, tile.y1 - tile.y0);
  g.lineCap = 'round';
  /* струи течения: в середине быстрее, у берегов медленнее */
  const n = Math.min(120, Math.round(G.total / 11));
  for (let i = 0; i < n; i++) {
    const f = (hs(sd, 4000 + i) - 0.5) * 1.6, speed = (46 + hs(sd, 4100 + i) * 26) * (1.35 - Math.abs(f));
    const d = (hs(sd, 4200 + i) * G.total + t * speed) % G.total, l = 12 + hs(sd, 4300 + i) * 30;
    const wob = k => f + Math.sin((d + k) * 0.035 + i) * 0.07;
    const a = along(G, d, wob(0));
    if (!inTile(a.x, a.y, 50)) continue;
    const b = along(G, Math.min(G.total, d + l / 2), wob(l / 2)), c = along(G, Math.min(G.total, d + l), wob(l));
    g.strokeStyle = 'rgba(205,242,255,' + (0.14 + 0.34 * Math.abs(Math.sin(t * 1.3 + i))).toFixed(3) + ')';
    g.lineWidth = 0.8 + hs(sd, 4400 + i) * 1.6;
    g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo(b.x, b.y, c.x, c.y); g.stroke();
  }
  /* пена у берегов */
  g.fillStyle = 'rgba(244,252,255,.8)';
  for (let i = 0; i < n; i++) {
    const d = (hs(sd, 5200 + i) * G.total + t * (12 + hs(sd, 5300 + i) * 14)) % G.total;
    const f = (i % 2 ? 1 : -1) * (0.84 + hs(sd, 5400 + i) * 0.1 + Math.sin(t * 2 + i) * 0.025), p = along(G, d, f);
    if (!inTile(p.x, p.y, 8)) continue;
    g.beginPath(); g.ellipse(p.x, p.y, 1 + hs(sd, 5500 + i) * 2.6, 0.8 + hs(sd, 5600 + i) * 1.4, 0, 0, TAU); g.fill();
  }
  /* льдины плывут и покачиваются */
  for (let i = 0; i < Math.min(8, G.total / 90); i++) {
    const d = (hs(sd, 950 + i) * G.total + t * (30 + hs(sd, 955 + i) * 10)) % G.total;
    const f = (hs(sd, 960 + i) - 0.5) * 1.1 + Math.sin(t * 0.6 + i) * 0.05, p = along(G, d, f), rr = 4 + hs(sd, 970 + i) * 6;
    if (!inTile(p.x, p.y, 14)) continue;
    const rot = t * (hs(sd, 975 + i) - 0.5) * 0.7 + i;
    const floe = (dy, col) => {
      g.fillStyle = col; g.beginPath();
      for (let j = 0; j < 6; j++) {
        const a = j / 6 * TAU + rot, m = 0.7 + hs(sd, i * 7 + j) * 0.6, x = p.x + Math.cos(a) * rr * m, y = p.y + dy + Math.sin(a) * rr * m * 0.6;
        j ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.closePath(); g.fill();
    };
    floe(3, 'rgba(110,190,220,.75)'); floe(0, '#f4fbff');
  }
  /* солнечные блики вспыхивают и гаснут */
  for (let i = 0; i < Math.min(55, n); i++) {
    const phase = t * (0.5 + hs(sd, 6100 + i) * 0.7) + hs(sd, 6200 + i) * 7, cyc = Math.floor(phase);
    const a = Math.pow(Math.sin((phase - cyc) * Math.PI), 6);
    if (a < 0.05) continue;
    const p = along(G, hs(sd + cyc % 97, 6300 + i) * G.total, (hs(sd + cyc % 89, 6400 + i) - 0.5) * 1.5);
    if (inTile(p.x, p.y, 6)) glint(g, p.x, p.y, a);
  }
  g.restore();
}
/* озеро: круги на воде, блики, лёд у берега */
function drawLake(g, P, t, tile) {
  const inTile = (x, y, pad) => x > tile.x0 - pad && x < tile.x1 + pad && y > tile.y0 - pad && y < tile.y1 + pad;
  g.save(); lakeShape(g, P, 1, -2, 1); g.clip();
  g.globalAlpha *= 0.7; shimmer(g, t * 0.25, tile.x0, tile.y0, tile.x1 - tile.x0, tile.y1 - tile.y0); g.globalAlpha /= 0.7;
  for (let i = 0; i < 4; i++) {
    const k = (t * 0.22 + i / 4) % 1;
    g.strokeStyle = 'rgba(205,242,255,' + (0.5 * (1 - k)).toFixed(3) + ')'; g.lineWidth = 1.4;
    g.beginPath(); g.ellipse(P.x, P.y - P.ry * 0.35, P.rx * k, P.ry * k, 0, 0, TAU); g.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const a = hs(P.seed, 40 + i) * TAU, x = P.x + Math.cos(a) * P.rx * 0.78, y = P.y + Math.sin(a) * P.ry * 0.78 + Math.sin(t + i) * 1.5, q = 5 + hs(P.seed, 50 + i) * 9;
    if (!inTile(x, y, q + 4)) continue;
    g.fillStyle = 'rgba(232,247,255,.85)';
    g.beginPath(); g.ellipse(x, y, q, q * 0.45, a, 0, TAU); g.fill();
  }
  for (let i = 0; i < 10; i++) {
    const a = Math.pow(Math.max(0, Math.sin(t * (0.8 + hs(P.seed, 60 + i)) + i * 2)), 8);
    if (a < 0.05) continue;
    const x = P.x + (hs(P.seed, 70 + i) - 0.5) * P.rx * 1.4, y = P.y + (hs(P.seed, 80 + i) - 0.5) * P.ry * 1.4;
    if (inTile(x, y, 8)) glint(g, x, y, a);
  }
  g.restore();
}
function drawFall(g, rv, f, t) {
  const sd = rv.seed, arc = f.arc;
  g.save(); fallPath(g, f); g.clip();
  g.strokeStyle = 'rgba(225,247,255,.7)'; g.lineWidth = 1.6; g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const e = arc[hs(sd, 8000 + i) * arc.length | 0];
    const y = e.y + (t * (38 + hs(sd, 8100 + i) * 30) + hs(sd, 8200 + i) * 40) % (WALL + 10) - 6;
    g.beginPath(); g.moveTo(e.x, y); g.lineTo(e.x, y + 4 + hs(sd, 8300 + i) * 7); g.stroke();
  }
  g.restore();
  g.fillStyle = 'rgba(240,251,255,.75)';
  for (let i = 0; i < 12; i++) {
    const e = arc[hs(sd, 8400 + i) * arc.length | 0], k = (t * 0.9 + hs(sd, 8500 + i)) % 1;
    g.beginPath(); g.ellipse(e.x + (hs(sd, 8600 + i) - 0.5) * 14, e.y + WALL + 2 + k * 7, 2 + k * 5, 1.2 + k * 2.4, 0, 0, TAU); g.fill();
  }
}

/* ============================================================
ЗЕМЛЯ · плита, снег, русла и тени запекаются в один холст на остров
============================================================ */
function paintSnow(g, isl, radius) {
  const sd = isl.seed;
  /* мягкие снежные дюны и холодные впадины */
  for (let i = 0; i < 44; i++) {
    const a = hs(sd, 200 + i) * TAU, d = radius * Math.sqrt(hs(sd, 300 + i)) * 0.92;
    const x = Math.cos(a) * d, y = Math.sin(a) * d * SQUASH, r = radius * (0.08 + hs(sd, 400 + i) * 0.16);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, i % 3 ? 'rgba(255,255,255,.85)' : 'rgba(168,196,220,.26)');
    gr.addColorStop(1, i % 3 ? 'rgba(255,255,255,0)' : 'rgba(168,196,220,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  /* зернистость и мелкий рельеф снега */
  for (let i = 0; i < 900; i++) {
    const a = hs(sd, 1300 + i) * TAU, d = radius * Math.sqrt(hs(sd, 2300 + i));
    const x = Math.cos(a) * d, y = Math.sin(a) * d * SQUASH, s = 1 + hs(sd, 3300 + i) * 3;
    g.fillStyle = i % 2 ? 'rgba(130,164,196,.16)' : 'rgba(255,255,255,.95)';
    g.beginPath(); g.ellipse(x, y, s, s * 0.5, 0, 0, TAU); g.fill();
  }
  /* снежные искры */
  g.fillStyle = 'rgba(255,255,255,.9)';
  for (let i = 0; i < 60; i++) {
    const a = hs(sd, 1100 + i) * TAU, d = radius * Math.sqrt(hs(sd, 1200 + i)) * 0.9;
    g.fillRect(Math.cos(a) * d, Math.sin(a) * d * SQUASH, 1.6, 1.6);
  }
}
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
  paintTerrain(c, isl);
  T = { cn, ext, k, px };
  if (terrainCache.size > 1) terrainCache.delete(terrainCache.keys().next().value);
  terrainCache.set(key, T);
  return T;
}
function paintTerrain(g, isl) {
  const r = isl.r, list = riversOf(isl);
  /* мягкая тень плиты на воде */
  soft(g, 0, WALL + 8, r * 1.02, r * 0.28, 0, 0.12, '40,62,84');
  /* боковая стенка плиты: слои камня со светотенью */
  const side = g.createLinearGradient(-r, 0, r, 0);
  side.addColorStop(0, '#a7b2bd'); side.addColorStop(0.55, '#86919e'); side.addColorStop(1, '#56616f');
  for (let y = WALL; y > 0; y -= 2) {
    shorePath(g, isl, 0, y, 1);
    g.fillStyle = y > WALL - 3 ? '#3f4955' : side; g.fill();
    if (y === 10 || y === 18) { g.fillStyle = 'rgba(40,50,62,.20)'; g.fill(); }
  }
  /* снежная кромка заново поверх стенки */
  shorePath(g, isl, 0, 0, 1); g.fillStyle = '#f7fbfe'; g.fill();
  shorePath(g, isl, 0, 0, 0.94); g.strokeStyle = '#d7e7f2'; g.lineWidth = 8; g.stroke();
  g.save(); shorePath(g, isl, 0, 0, 0.94); g.clip();
  paintSnow(g, isl, r * 1.05);
  g.restore();
  /* русла и озёра */
  g.save(); shorePath(g, isl, 0, 0, 1); g.clip();
  drawBeds(g, list);
  g.restore();
  /* водопады на стенке плиты */
  for (const rv of list) {
    const f = fallOf(isl, rv);
    if (!f) continue;
    g.save();
    fallPath(g, f);
    const water = g.createLinearGradient(0, f.out.y - 20, 0, f.out.y + WALL + 20);
    water.addColorStop(0, '#2f8ab2'); water.addColorStop(1, '#16567d');
    g.fillStyle = water; g.fill();
    g.restore();
  }
  /* тени деревьев, гор и колонн — под всё живое, поверх воды */
  const L = Math.hypot(LIGHT.x, LIGHT.y) || 1, dx = LIGHT.x / L, dy = LIGHT.y / L;
  for (const p of isl._props || []) {
    const X = p.ox, Y = p.oy;
    if (p.kind === 'glacier_peak') {
      soft(g, X + p.h * LIGHT.x * 0.30, Y + 4 + p.h * LIGHT.y * 0.30, p.r * 1.15 + p.h * 0.10, p.r * 0.42 + p.h * 0.05, 0.18, 0.20, SHADOW);
      soft(g, X, Y + 3, p.r * 0.95, p.r * 0.30, 0, 0.26, SHADOW);
    } else if (p.kind === 'glacier_fir') {
      drawDrift(g, p, X, Y, false);
      let nx = -dy, ny = dx;
      if (nx < 0) { nx = -nx; ny = -ny; }
      const len = 0.62, h = p.h, w = p.w;
      g.save();
      g.globalAlpha *= 0.27;
      g.transform(nx, ny, -dx * len, -dy * len, X, Y);
      g.drawImage(firShadow((p.seed | 0) % 6), -w * 0.62, -h * 1.0, w * 1.24, h * 1.04);
      g.restore();
      soft(g, X + dx * w * 0.08, Y + dy * w * 0.04 + 1, w * 0.5, w * 0.19, 0, 0.26, '62,96,142');
    } else if (p.kind === 'glacier_ice') {
      soft(g, X + p.r * 0.3, Y + 2, p.r * 1.5, p.r * 0.55, 0, 0.26, '40,110,160');
    }
  }
}

/* ---------- живая вода поверх плитки ---------- */
function waterAnim(g, isl, p, cx, cy, box) {
  const t = time(), tile = { x0: p.tx0, y0: p.ty0, x1: p.tx1, y1: p.ty1 };
  const hit = bb => bb.x1 > tile.x0 - 20 && bb.x0 < tile.x1 + 20 && bb.y1 > tile.y0 - 20 && bb.y0 < tile.y1 + 20;
  g.save();
  g.beginPath(); g.rect(box[0], box[1], box[2], box[3]); g.clip();
  g.translate(cx, cy);
  for (const rv of riversOf(isl)) {
    const G = geoOf(rv);
    if (hit(G.bb)) {
      /* река не заходит за край плиты — режем по берегу */
      g.save(); shorePath(g, isl, 0, 0, 1); g.clip();
      drawFlow(g, rv, t, tile);
      if (rv.pool) drawLake(g, rv.pool, t, tile);
      g.restore();
    }
    const f = fallOf(isl, rv);
    if (f && hit(f.bb)) drawFall(g, rv, f, t);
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
/* ---------- коллизии по видимым контурам ---------- */
const PLAYER_R = 12;
const ellipseHit = (x, y, cx, cy, rx, ry) => {
  const nx = (x - cx) / rx, ny = (y - cy) / ry, d = Math.hypot(nx, ny);
  if (d >= 1) return null;
  if (d < 0.001) return { x: cx, y: cy + ry };
  return { x: cx + nx / d * rx, y: cy + ny / d * ry };
};
const SOLID = {
  glacier_peak: (x, y, p, pl) => ((pl.z || 0) > p.h * 0.6 ? null : peakCollide(x, y, PLAYER_R, p, p.ox, p.oy)),
  glacier_ice: (x, y, p, pl) => ((pl.z || 0) > p.h * 0.8 ? null : ellipseHit(x, y, p.ox, p.oy, p.r * 1.15 + PLAYER_R * 0.6, p.r * 0.45 + PLAYER_R * 0.4)),
  glacier_rock: (x, y, p) => ellipseHit(x, y, p.ox, p.oy - p.r * 0.15, p.r * 1.0 + PLAYER_R * 0.6, p.r * 0.42 + PLAYER_R * 0.4),
  /* узкий ствол + широкая «юбка» нижних лап */
  glacier_fir: (x, y, p) => {
    let rx = x, ry = y;
    for (const [zx, zy, zr, sy] of [[p.ox, p.oy, (p.cr || 6) + 2, 0.62], [p.ox, p.oy - p.h * 0.10, p.w * 0.30, 0.5]]) {
      const minD = zr + PLAYER_R, dx = rx - zx, dy = (ry - zy) / sy, d = Math.hypot(dx, dy);
      if (d < minD) {
        const nx = d > 0.001 ? dx / d : 1, ny = d > 0.001 ? dy / d : 0, push = minD - d;
        rx += nx * push; ry += ny * push * sy;
      }
    }
    return (rx !== x || ry !== y) ? { x: rx, y: ry } : null;
  }
};
function pushOut(isl, pl) {
  let x = pl.x - isl.x, y = pl.y - isl.y, moved = false;
  if (Math.abs(x) > isl.r * 1.4 || Math.abs(y) > isl.r * 1.4) return;
  const props = isl._props || [];
  for (let pass = 0; pass < 3; pass++) for (const p of props) {
    const f = SOLID[p.kind];
    if (!f || Math.abs(x - p.ox) > p.reach || Math.abs(y - p.oy) > p.reach) continue;
    const hit = f(x, y, p, pl);
    if (hit) { x = hit.x; y = hit.y; moved = true; }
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
  if (p.water) waterAnim(g, isl, p, cx, cy, [x0, y0, w, h]);
}

/* ============================================================
ГОРА · спрайт запекается один раз
============================================================ */
function paintMountain(g, sd, r, h, summits, S) {
  const N = 52, height = heightFn(sd, summits), V = [];
  for (let j = 0; j <= N; j++) {
    V[j] = [];
    for (let i = 0; i <= N; i++) {
      const u = (i + (hs(sd, i * 71 + j) - 0.5) * 0.6) / N * 2 - 1, v = (j + (hs(sd, i + j * 89) - 0.5) * 0.6) / N * 2 - 1;
      V[j][i] = [u * r * MW, v * r * MD, height(u, v) * h];
    }
  }
  const ox = g.canvas.width / 2, oy = (h * 1.12) * S;
  const Lx = -0.72, Ly = 0.30, Lz = 0.62, LL = Math.hypot(Lx, Ly, Lz);
  const tri = (a, b, c) => {
    const zm = (a[2] + b[2] + c[2]) / 3 / h;
    if (zm < 0.006) return;
    const ax = b[0] - a[0], ay = (b[1] - a[1]) * 2, az = b[2] - a[2], bx = c[0] - a[0], by = (c[1] - a[1]) * 2, bz = c[2] - a[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const L = Math.hypot(nx, ny, nz) || 1;
    if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    nx /= L; ny /= L; nz /= L;
    const lit = clamp((nx * Lx + ny * Ly + nz * Lz) / LL * 1.15 + 0.08, 0, 1);
    const cu = (a[0] + b[0] + c[0]) / 3, cv = (a[1] + b[1] + c[1]) / 3;
    const patch = noise(sd + 13, cu / r * 7, cv / r * 16) * 0.6 + noise(sd + 17, cu / r * 17, cv / r * 30) * 0.4;
    const rock = nz < 0.60 && patch + (0.60 - nz) * 0.45 > 0.63 && zm > 0.10;
    let col = rock ? mix([48, 59, 74], [142, 152, 164], lit) : mix([124, 152, 184], [255, 255, 255], Math.pow(lit, 0.8));
    if (zm < 0.12 && !rock) col = mix([231, 240, 248], col.match(/\d+/g).map(Number), zm / 0.12);
    g.fillStyle = g.strokeStyle = col; g.lineWidth = 0.7;
    g.beginPath();
    [a, b, c].forEach((p, i) => { const x = ox + p[0] * S, y = oy + (p[1] - p[2]) * S; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.closePath(); g.fill(); g.stroke();
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = V[j][i], b = V[j][i + 1], c = V[j + 1][i + 1], d = V[j + 1][i];
    if ((i + j) % 2) { tri(a, b, d); tri(b, c, d); } else { tri(a, b, c); tri(a, c, d); }
  }
}
/* ледяной грот, из которого вытекает река */
function paintGrotto(g, x, y, half, sd) {
  const path = pts => { g.beginPath(); pts.forEach(([u, v], i) => { const px = x + u * half, py = y + v * half; i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.closePath(); };
  const poly = (pts, col) => { g.fillStyle = col; path(pts); g.fill(); };
  const j = i => (hs(sd, i + 90) - 0.5) * 0.16;
  /* тёмный проход: книзу растворяется в воде */
  const dark = g.createLinearGradient(0, y - half, 0, y + half * 0.45);
  dark.addColorStop(0, 'rgba(14,34,52,1)'); dark.addColorStop(0.45, 'rgba(18,58,84,.85)'); dark.addColorStop(1, 'rgba(20,84,120,0)');
  poly([[-1.14, 0.45], [-1.08, -0.3], [-0.6, -0.7 + j(6)], [-0.12, -1.05 + j(7)], [0.4, -0.74 + j(8)], [1.08, -0.35], [1.14, 0.45]], dark);
  /* скалы только по бокам и сверху — русло внизу открыто */
  poly([[-1.62, 0.1], [-1.3, -0.62 + j(1)], [-0.72, -0.84 + j(2)], [-0.2, -1.38 + j(3)], [-0.12, -1.02 + j(7)], [-0.6, -0.68 + j(6)], [-1.08, -0.28], [-1.12, 0.1]], '#b4c3d3');
  poly([[1.62, 0.1], [0.96, -0.9 + j(5)], [0.36, -1.06 + j(4)], [-0.2, -1.38 + j(3)], [-0.12, -1.02 + j(7)], [0.4, -0.72 + j(8)], [1.08, -0.33], [1.12, 0.1]], '#8d9dac');
  /* снег на уступах */
  poly([[-1.32, -0.6 + j(1)], [-0.72, -0.86 + j(2)], [-0.2, -1.45 + j(3)], [0.36, -1.1 + j(4)], [1.02, -0.92 + j(5)], [0.34, -0.92], [-0.16, -1.18], [-0.64, -0.7]], '#fbfdff');
}
/* вырез в горе по руслу: снежная кромка подножия не лежит на воде */
function cutRivers(g, cuts, X, Y, size) {
  for (const c of cuts) {
    g.beginPath(); g.rect(X - size, Y - size, size * 2, size * 2);
    c.forEach(([x, y], i) => (i ? g.lineTo(X + x, Y + y) : g.moveTo(X + x, Y + y)));
    g.closePath(); g.clip('evenodd');
  }
}

/* ============================================================
ЕЛЬ · стройная, из отдельных лап, с лёгким инеем
============================================================ */
function paintFir(c, v) {
  const tiers = 13;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y = 292 - t * 232, half = (78 - t * 66) * (0.9 + hs(v, i) * 0.2);
    const top = y - 46 + t * 14;
    for (const side of [-1, 1]) {
      c.fillStyle = side < 0 ? mix([34, 82, 58], [58, 112, 78], t) : mix([12, 42, 34], [26, 68, 50], t);
      c.beginPath(); c.moveTo(100, top);
      /* верхний скат лапы, затем зубчатый нижний край обратно к стволу */
      c.quadraticCurveTo(100 + side * half * 0.35, y - 14, 100 + side * half, y + hs(v, i * 13) * 8);
      const teeth = 4;
      for (let k = teeth - 1; k >= 0; k--) {
        const x = 100 + side * half * k / teeth;
        c.lineTo(x + side * half / teeth * 0.55, y - 3 - hs(v, i * 7 + k) * 3);
        c.lineTo(x, y + 2 + hs(v, i * 13 + k + 1) * 8);
      }
      c.closePath(); c.fill();
    }
    /* иней на освещённой стороне */
    c.strokeStyle = 'rgba(232,244,252,.75)'; c.lineWidth = 2.6; c.lineCap = 'round';
    for (let k = 1; k <= 3; k++) {
      if (hs(v, i * 7 + k + 40) < 0.35) continue;
      const f = 0.25 + k * 0.2, x = 100 - half * f, yy = top + (y - top) * f;
      c.beginPath(); c.moveTo(x - 4, yy + 2); c.lineTo(x + 9, yy - 5); c.stroke();
    }
  }
  c.fillStyle = '#e8f3fb';
  c.beginPath(); c.moveTo(100, 10); c.lineTo(107, 42); c.lineTo(93, 42); c.closePath(); c.fill();
}
function firShadow(v) {
  return sprite('glacier|firShadow|' + v, 75, 120, c => {
    const full = document.createElement('canvas'); full.width = 200; full.height = 320;
    paintFir(full.getContext('2d'), v);
    const f = full.getContext('2d');
    f.globalCompositeOperation = 'source-in'; f.fillStyle = 'rgb(62,96,142)'; f.fillRect(0, 0, 200, 320);
    c.drawImage(full, 0, 0, 75, 120); /* уменьшенная копия даёт мягкий край */
  });
}
/* сугроб: мягкие наплывы без контура, растворяются в снегу */
function snowLobe(c, x, y, rx, ry, rot, rgb, a, core) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(core, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill(); c.restore();
}
function paintDrift(c, v, front) {
  let n = 0; const rnd = () => hs(v + 1.7, ++n * 13.1 + (front ? 500 : 0));
  const type = v % 6; /* купол, намёт ветром, два горба, широкий пласт, гребень, малый ком */
  const wind = v % 12 < 6 ? 1 : -1;
  const shapes = [
    [[0, 56, 62]],
    [[-30, 50, 48], [24, 24, 72], [70, 11, 50]],
    [[-48, 46, 46], [40, 34, 50]],
    [[-50, 20, 66], [6, 27, 70], [58, 17, 60]],
    [[-64, 16, 40], [-22, 34, 40], [20, 52, 38], [66, 22, 44]],
    [[24, 30, 42]]
  ];
  const bumps = shapes[type].map(([x, h, w]) => [150 + (x * wind) * (front ? 0.6 : 1) + (rnd() - 0.5) * 22, h * (front ? 0.5 : 1) * (0.8 + rnd() * 0.4), w * (front ? 0.62 : 1) * (0.85 + rnd() * 0.3)]);
  const base = front ? 96 : 90;
  const top = x => { let y = 0; for (const [bx, h, w] of bumps) { const d = (x - bx) / w; if (Math.abs(d) < 1) y = Math.max(y, h * Math.pow(1 - d * d, 0.8)); } return y; };
  let x0 = 300, x1 = 0; for (const [bx, , w] of bumps) { x0 = Math.min(x0, bx - w); x1 = Math.max(x1, bx + w); }
  x0 = Math.max(8, x0); x1 = Math.min(292, x1);
  const ripple = rnd() * 7;
  const mound = () => {
    c.beginPath(); c.moveTo(x0, base);
    for (let x = x0; x <= x1; x += 4) c.lineTo(x, base - top(x) - Math.sin(x * 0.09 + ripple) * 2 * Math.min(1, top(x) / 12));
    c.lineTo(x1, base);
    c.bezierCurveTo(x1 - (x1 - x0) * 0.2, base + 22 + rnd() * 8, x0 + (x1 - x0) * 0.25, base + 26, x0, base);
    c.closePath();
  };
  /* тень за наплывом, со стороны от света */
  snowLobe(c, (x0 + x1) / 2 + 16, base + 2, (x1 - x0) * 0.56, front ? 16 : 26, 0, '112,146,188', front ? 0.3 : 0.4, 0.5);
  mound();
  const g = c.createLinearGradient(x0, base - 60, x1, base + 16);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#f4f9fe'); g.addColorStop(0.8, '#cbdcee'); g.addColorStop(1, '#b4cbe4');
  c.fillStyle = g; c.fill();
  c.save(); mound(); c.clip();
  for (const [bx, h, w] of bumps) {
    snowLobe(c, bx + w * 0.55, base - h * 0.25, w * 0.5, h * 0.85, 0, '128,164,206', 0.5, 0.2);
    snowLobe(c, bx - w * 0.28, base - h * 0.72, w * 0.5, h * 0.34, -0.2, '255,255,255', 1, 0.45);
  }
  c.restore();
  /* низ растворяется в снежном покрове — наплыв не «висит» */
  c.save(); c.globalCompositeOperation = 'destination-out';
  const fade = c.createLinearGradient(0, base, 0, base + 24);
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  c.fillStyle = fade; c.fillRect(0, base, 300, 160 - base); c.restore();
  /* крупинки и комья */
  const bits = 2 + (rnd() * 7 | 0);
  for (let i = 0; i < bits; i++) {
    const x = 55 + rnd() * 190, y = 88 + rnd() * 20, q = 1.5 + rnd() * (type === 2 ? 5 : 3);
    snowLobe(c, x + 2, y + 1.5, q * 1.3, q * 0.8, 0, '120,156,196', 0.55, 0.5);
    snowLobe(c, x, y, q, q * 0.65, 0, '255,255,255', 1, 0.75);
  }
  if (front) return;
  /* из части сугробов торчат сухая трава, камешки или веточка */
  const extra = v % 6;
  c.lineCap = 'round';
  if (extra === 1 || extra === 4) for (let k = 0; k < 2; k++) {
    const x = 70 + rnd() * 160, y = 84 + rnd() * 16;
    for (let i = 0; i < 6; i++) {
      c.strokeStyle = i % 2 ? '#8d7a55' : '#b39d6c'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(x + i * 2, y); c.quadraticCurveTo(x + i * 3 - 6, y - 10, x + (i - 3) * 5 + wind * 5, y - 12 - rnd() * 12); c.stroke();
    }
  }
  if (extra === 2) for (let i = 0; i < 3; i++) {
    const x = 65 + rnd() * 170, y = 88 + rnd() * 16, q = 4 + rnd() * 6;
    c.fillStyle = '#66788b'; c.beginPath(); c.ellipse(x, y, q, q * 0.6, 0, 0, TAU); c.fill();
    snowLobe(c, x - 1, y - q * 0.35, q * 0.85, q * 0.35, 0, '255,255,255', 1, 0.7);
  }
  if (extra === 5) {
    const x = 75 + rnd() * 130, y = 98;
    c.strokeStyle = '#5d4535'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + wind * 34, y - 7); c.moveTo(x + wind * 16, y - 3); c.lineTo(x + wind * 24, y - 13); c.stroke();
  }
}
/* рисует сугроб дерева; p.drift сужает его у края острова */
function drawDrift(g, p, X, Y, front) {
  const k = p.drift === undefined ? 1 : p.drift;
  if (!k) return;
  const v = Math.floor(hs(p.seed, 9) * 24);
  const dw = p.w * (0.98 + hs(p.seed, 3) * 0.34) * k;
  const img = sprite((front ? 'glacier|driftF|' : 'glacier|driftB|') + v, 300, 160, c => paintDrift(c, v, front));
  g.drawImage(img, X - dw / 2, Y - dw * (front ? 90 : 84) / 300, dw, dw * 160 / 300);
}

/* ============================================================
ЛЕДЯНЫЕ КОЛОННЫ · друза вертикальных полупрозрачных кристаллов
============================================================ */
function paintIce(c, v) {
  const cr = [[-4, 330, 30], [-46, 215, 22], [42, 250, 24], [-72, 120, 17], [70, 140, 18], [-24, 150, 19], [20, 105, 17], [-52, 70, 14], [50, 62, 13]];
  cr.forEach(([dx, hh, w], i) => {
    const x = 150 + dx, y = 360 + (i > 4 ? 16 : i > 2 ? 8 : 0), H = hh * (0.82 + hs(v, i) * 0.3), lean = dx * 0.22 + (hs(v, i + 20) - 0.5) * 14;
    const tx = x + lean, ty = y - H, sh = ty + w * 1.5;
    const face = (pts, a, b) => {
      const g = c.createLinearGradient(0, ty, 0, y); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g;
      c.beginPath(); pts.forEach(([px, py], k) => (k ? c.lineTo(px, py) : c.moveTo(px, py))); c.closePath(); c.fill();
    };
    face([[x - w, y - 6], [x - w * 0.75 + lean, sh], [tx, ty], [x - w * 0.15 + lean, sh + 9], [x - w * 0.2, y + 4]], 'rgba(240,253,255,.97)', 'rgba(132,205,232,.92)');
    face([[x - w * 0.2, y + 4], [x - w * 0.15 + lean, sh + 9], [tx, ty], [x + w * 0.45 + lean, sh + 5], [x + w * 0.5, y + 2]], 'rgba(176,228,247,.95)', 'rgba(62,152,198,.93)');
    face([[x + w * 0.5, y + 2], [x + w * 0.45 + lean, sh + 5], [tx, ty], [x + w * 0.8 + lean, sh + 2], [x + w, y - 6]], 'rgba(108,180,218,.95)', 'rgba(30,100,150,.95)');
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(x - w * 0.2, y + 2); c.lineTo(x - w * 0.15 + lean, sh + 9); c.lineTo(tx, ty); c.lineTo(x - w * 0.75 + lean, sh); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 1.2;
    for (let k = 0; k < 3; k++) {
      const py = y - H * (0.2 + k * 0.2), px = x + lean * (y - py) / H;
      c.beginPath(); c.moveTo(px - w * 0.5, py); c.lineTo(px + w * 0.1, py - 12 - hs(v, i * 5 + k) * 14); c.stroke();
    }
  });
}
/* ============================================================
КАМНИ И КУСТЫ · спрайты по вариантам
============================================================ */
function paintRock(c, v) {
  const r = 24, h = r * 0.7, sd = v * 13.7 + 1.1, n = 9, pts = [], X = 50, Y = 48;
  soft(c, X + r * 0.25, Y + 2, r * 1.15, r * 0.42, 0, 0.28, SHADOW);
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, j = 0.82 + hs(sd, i + 3) * 0.36;
    pts.push([X + Math.cos(a) * r * j, Y - h * 0.30 + Math.sin(a) * h * 0.62 * j]);
  }
  const cx = X - r * 0.15, cy = Y - h * 0.62;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], m = (i + 0.5) / n * TAU;
    const lit = clamp(0.5 - Math.cos(m) * 0.35 - Math.sin(m) * 0.45 + (hs(sd, i + 20) - 0.5) * 0.25, 0, 1);
    const snow = Math.sin(m) < -0.25;
    c.fillStyle = c.strokeStyle = snow ? mix([156, 180, 208], [255, 255, 255], lit) : mix([52, 64, 78], [150, 162, 175], lit);
    c.lineWidth = 0.6;
    c.beginPath(); c.moveTo(cx, cy); c.lineTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.closePath(); c.fill(); c.stroke();
  }
}
function paintBush(c, v) {
  const r = 14, sd = v * 7.3 + 2, X = 40, Y = 52;
  soft(c, X + r * 0.3, Y + 1, r, r * 0.35, 0, 0.25, SHADOW);
  c.lineCap = 'round';
  for (let i = 0; i < 22; i++) {
    const x = X + (hs(sd, i) - 0.5) * r * 1.8, y = Y - r * 0.4 - hs(sd, i + 30) * r * 1.5 * (1 - Math.abs(x - X) / r * 0.55);
    c.strokeStyle = '#6b3a34'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(X, Y); c.lineTo(x, y); c.stroke();
    c.fillStyle = ['#8e2f3a', '#b4414a', '#cf6a6a'][i % 3];
    c.beginPath(); c.arc(x, y, r * 0.14, 0, TAU); c.fill();
  }
}

/* ============================================================
ПРОПЫ · отрисовка (база и верхушка по глубине)
============================================================ */
function peakBase(g, p, X, Y) { soft(g, X, Y + 2, p.r * 1.25, p.r * 0.48, 0, 0.20, '120,152,186'); }
function peakTop(g, p, X, Y) {
  const r = p.r, h = p.h, S = Q() === 2 ? 1.6 : Q() === 1 ? 1.2 : 0.9;
  const W = r * MW * 2.1 * S, H = (h * 1.12 + r * MD * 1.1) * S;
  const img = sprite('glacier|m|' + p.seed + '|' + Math.round(r) + '|' + Math.round(h) + '|' + S, W, H,
    c => paintMountain(c, p.seed, r, h, p.peaks || 3, S), true);
  g.save(); cutRivers(g, p.cuts || [], X, Y, r * 4);
  g.drawImage(img, X - img.width / S / 2, Y - h * 1.12, img.width / S, img.height / S);
  g.restore();
  for (const m of p.mouths || []) paintGrotto(g, X + m.dx, Y + m.dy, m.half, p.seed);
}
function firBase(g, p, X, Y) {
  const h = p.h, trunk = p.trunk || Math.max(5, h * 0.08);
  const sw = Math.sin(time() * 0.8 + (p.sway || 0)) * 0.03;
  const tg = g.createLinearGradient(X - trunk, 0, X + trunk, 0);
  tg.addColorStop(0, shadeCol(TRUNK, -0.32)); tg.addColorStop(0.5, TRUNK); tg.addColorStop(1, shadeCol(TRUNK, 0.16));
  g.strokeStyle = tg; g.lineCap = 'butt'; g.lineWidth = trunk;
  g.beginPath(); g.moveTo(X, Y);
  g.quadraticCurveTo(X + (p.lean || 0) * h * 0.4, Y - h * 0.4, X + (p.lean || 0) * h + sw * h, Y - h * 0.72); g.stroke();
  drawDrift(g, p, X, Y, true);
}
function firTop(g, p, X, Y) {
  const h = p.h, w = p.w, v = (p.seed | 0) % 6;
  const sw = Math.sin(time() * 0.8 + (p.sway || 0)) * 0.018;
  const img = sprite('glacier|fir|' + v, 300, 480, c => { c.scale(1.5, 1.5); paintFir(c, v); });
  g.save();
  g.translate(X, Y); g.transform(1, 0, -(sw + (p.lean || 0) * 0.6), 1, 0, 0);
  g.drawImage(img, -w * 0.62, -h * 1.04, w * 1.24, h * 1.02);
  g.restore();
}
function iceBase(g, p, X, Y) { soft(g, X, Y, p.r * 1.7, p.r * 0.65, 0, 0.45, '120,210,240'); }
function iceTop(g, p, X, Y) {
  const v = (p.seed | 0) % 4, img = sprite('glacier|ice|' + v, 300, 400, c => paintIce(c, v));
  const s = p.h / 330, left = X - 150 * s, top = Y - 366 * s;
  g.drawImage(img, left, top, 300 * s, 400 * s);
  const t = time(), a = Math.pow(Math.max(0, Math.sin(t * 1.6 + p.seed)), 12);
  if (a > 0.05) {
    const gx = X - 6 * s, gy = Y - p.h * 0.88, q = 5 + a * 7;
    g.strokeStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')'; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(gx - q, gy); g.lineTo(gx + q, gy); g.moveTo(gx, gy - q); g.lineTo(gx, gy + q); g.stroke();
  }
}
function rockBase(g, p, X, Y) {
  const v = (p.seed | 0) % 8, s = p.r / 24;
  g.drawImage(sprite('glacier|rock|' + v, 100, 70, c => paintRock(c, v)), X - 50 * s, Y - 48 * s, 100 * s, 70 * s);
}
function bushBase(g, p, X, Y) {
  const v = (p.seed | 0) % 8, s = p.r / 14;
  g.drawImage(sprite('glacier|bush|' + v, 80, 70, c => paintBush(c, v)), X - 40 * s, Y - 52 * s, 80 * s, 70 * s);
}

/* ============================================================
БИОМ
============================================================ */
const DEF = {
  id: ID, n: 'Снежный остров', ic: '❄',
  bias: { cloth: 12, wood: 10, stone: 8, rope: 6, glass: 5, w_hat_beanie: 4, w_top_hoodie: 4, w_bot_pants: 4, w_gloves_mittens: 4, w_shoes_boots: 3 },
  fauna: ['snow_golem', 'ice_slug'],
  flora: {
    leaf: '#1f5c3a', deep: '#123c28', lit: '#3a7d54', trunk: TRUNK,
    accent: '#ffd166', accent2: '#ff8fa8', ground: '#f4f8fc', soil: '#dfeaf3',
    stone: '#9fb0bf', stone2: '#55636f', shadow: SHADOW, canopy: 'pine', moss: 0.2
  },
  pal: ['#123c28', '#1f5c3a', '#3a7d54', '#f4f8fc'],
  shore: ['#f7fbfe', 0.94],
  ground: ['#f7fbfe', '#e4eef7', '#b8cde0'],
  patch: ['rgba(168,196,220,.22)', 'rgba(255,255,255,.40)'],
  shoal: ['rgba(190,236,250,.24)', 'rgba(150,214,240,.13)', 'rgba(26,120,153,0)'],
  veg: { tree: 'tree', clusters: 0, trees: [0, 0], bushes: 0, palms: 0, rocks: 0 },

  /* ---------- наполнение: хребет, реки, ели, колонны, камни ---------- */
  decorate(ctx) {
    const isl = ctx.isl, sd = isl.seed, r = isl.r, k = r * SQUASH, m = mirror(isl);
    const rivers = riversOf(isl), scale = (r / 1150) * (r / 1150), area = 14 * scale;
    const items = [];
    const add = (kind, x, y, o) => items.push(Object.assign({ kind, ox: x, oy: y, seed: hs(sd, items.length * 2.9 + 7) * 997, cr: 0, sy: 0.6 }, o));
    const inside = (x, y, d) => depth(isl, x, y) < d;
    const clear = (x, y) => !nearRiver(isl, x, y, 24);
    /* случайные точки между глубинами d0..d1 */
    const scatter = (n, salt, d0, d1, fn) => {
      for (let i = 0; i < n; i++) {
        const kk = salt + i * 5, a = hs(sd, kk) * TAU, d = Math.sqrt(d0 * d0 + (d1 * d1 - d0 * d0) * hs(sd, kk + 1)), cr = coast(isl, a) * d;
        fn(Math.cos(a) * cr, Math.sin(a) * cr * SQUASH, kk + 2);
      }
    };
    /* горы и гроты в истоках рек */
    mountainsOf(isl).forEach(mt => {
      const mouths = rivers.filter(rv => rv.source.seed === mt.seed).map(rv => ({ dx: rv.mouth.x - mt.x, dy: rv.mouth.y - mt.y, half: rv.half }));
      const cuts = rivers.map(rv => {
        const G = geoOf(rv), left = [], right = [];
        for (let i = 0; i < G.pts.length && G.len[i] < r * 0.6; i++) {
          const p = G.pts[i], n = G.nrm[i], w = G.wid[i] + 5, y = Math.max(p.y, rv.mouth.y - 2);
          if (p.y < rv.mouth.y - 16) continue;
          left.push([p.x + n[0] * w - mt.x, Math.max(y + n[1] * w, rv.mouth.y - 2) - mt.y]);
          right.push([p.x - n[0] * w - mt.x, Math.max(y - n[1] * w, rv.mouth.y - 2) - mt.y]);
        }
        return left.concat(right.reverse());
      });
      add('glacier_peak', mt.x, mt.y, { big: true, r: mt.r, h: mt.h, cr: mt.r * 0.42, sy: 0.5, peaks: mt.peaks, seed: mt.seed, cuts, mouths });
    });
    const treeH = t => clamp(r * 0.34, 235, 300) * (0.85 + t * 0.35);
    const onPeak = (x, y, pad) => items.some(p => p.kind === 'glacier_peak' && Math.hypot(p.ox - x, (p.oy - y) * 2) < p.r * 0.85 + pad);
    const fir = (x, y, hh, o) => add('glacier_fir', x, y, Object.assign({ h: hh, w: hh * 0.5, trunk: hh * 0.07, cr: hh * 0.05, sway: hs(sd, items.length + 3) * TAU, lean: (hs(sd, items.length + 4) - 0.5) * 0.08 }, o));
    /* рощи елей */
    scatter(Math.round(4 * scale) + 2, 31000, 0.2, 0.8, (x, y, kk) => {
      if (!inside(x, y, 0.82)) return;
      const n = 5 + (hs(sd, kk + 1) * 5 | 0);
      for (let j = 0; j < n; j++) {
        const px = x + (hs(sd, kk + 10 + j * 3) - 0.5) * r * 0.2, py = y + (hs(sd, kk + 11 + j * 3) - 0.5) * r * 0.12;
        if (!inside(px, py, 0.88) || onPeak(px, py, 0)) continue;
        fir(px, py, treeH(hs(sd, kk + 12 + j * 3)));
      }
    });
    /* одиночные молодые ели */
    scatter(Math.round(area * 1.2) + 3, 30200, 0.14, 0.86, (x, y, kk) => {
      if (!inside(x, y, 0.85) || !clear(x, y) || onPeak(x, y, 10)) return;
      fir(x, y, treeH(hs(sd, kk + 1)));
    });
    /* плотные еловые группы, как на референсе */
    [[-0.42, 0.44, 12], [-0.62, 0.22, 8], [0.62, 0.28, 10], [0.34, -0.04, 7], [0.80, 0.04, 5], [0.30, -0.56, 6], [-0.20, 0.10, 4], [-0.20, 0.62, 9]].forEach(([gx, gy, cnt], n) => {
      for (let j = 0; j < cnt; j++) {
        const s = 5000 + n * 40 + j;
        const x = m * gx * r + (hs(sd, s) - 0.5) * r * 0.24, y = gy * k + (hs(sd, s + 400) - 0.5) * r * 0.15;
        if (!inside(x, y, 0.9) || onPeak(x, y, -r * 0.04)) continue;
        fir(x, y, treeH(hs(sd, s + 800)), { sway: hs(sd, s + 900) * TAU, lean: (hs(sd, s + 950) - 0.5) * 0.06 });
      }
    });
    /* ледяные колонны: у подножий гор и вдоль берегов */
    [[-0.52, -0.08], [-0.06, -0.30], [0.34, -0.02], [0.72, 0.22], [-0.70, 0.30], [-0.24, 0.22], [0.54, 0.52], [-0.10, 0.74]].forEach(([gx, gy], i) => {
      const x = m * gx * r + (hs(sd, 7500 + i) - 0.5) * r * 0.07, y = gy * k + (hs(sd, 7600 + i) - 0.5) * r * 0.04;
      const rr = 22 + hs(sd, 7700 + i) * 18;
      if (!inside(x, y, 0.86) || nearRiver(isl, x, y, rr * 1.4)) return;
      if (items.some(p => p.kind === 'glacier_peak' && peakCollide(x, y, rr, p, p.ox, p.oy))) return;
      add('glacier_ice', x, y, { big: true, r: rr, h: rr * (3.4 + hs(sd, 7800 + i) * 1.4), cr: rr });
    });
    /* несколько красных кустов у переднего берега */
    if (rivers[0]) {
      const G = geoOf(rivers[0]);
      for (let i = 0; i < 3; i++) {
        const p = along(G, G.total * (0.5 + i * 0.07), 1.9 + hs(sd, 6000 + i) * 0.5);
        if (inside(p.x, p.y, 0.9)) add('glacier_bush', p.x, p.y, { r: 10 + hs(sd, 6010 + i) * 5 });
      }
    }
    /* россыпи снежных камней у подножий и по острову */
    scatter(Math.round(area * 2.0) + 3, 30600, 0.16, 0.86, (x, y, kk) => {
      const cnt = 2 + (hs(sd, kk + 5) * 2 | 0);
      for (let j = 0; j < cnt; j++) {
        const px = x + (hs(sd, kk + j + 6) - 0.5) * 46, py = y + (hs(sd, kk + j + 9) - 0.5) * 30, rr = 5 + hs(sd, kk + j + 12) * 11;
        if (inside(px, py, 0.85) && clear(px, py)) add('glacier_rock', px, py, { r: rr, h: rr * 0.7, cr: rr * 0.8 });
      }
    });
    /* подтягиваем мелкие ели, чистим воду, гроты и склоны */
    for (const p of items) if (p.kind === 'glacier_fir') {
      if (p.h < clamp(r * 0.34, 235, 300) * 0.85) p.h = treeH(hs(sd, p.seed));
      p.w = p.h * 0.5; p.trunk = p.h * 0.065; p.cr = p.h * 0.045;
    }
    const ice = items.filter(p => p.kind === 'glacier_ice'), peaks = items.filter(p => p.kind === 'glacier_peak'), trees = [];
    const kept = items.filter(p => {
      if (p.kind === 'glacier_peak' || p.kind === 'glacier_ice') return true;
      if (ice.some(q => Math.hypot(q.ox - p.ox, (q.oy - p.oy) * 1.6) < q.r * 2 + 14)) return false;
      if (peaks.some(q => peakCollide(p.ox, p.oy, 8, q, q.ox, q.oy))) return false;
      if (rivers.some(rv => Math.hypot(rv.mouth.x - p.ox, rv.mouth.y - p.oy) < rv.half * 3)) return false;
      if (p.kind !== 'glacier_fir') return !nearRiver(isl, p.ox, p.oy, 18);
      if (nearRiver(isl, p.ox, p.oy, p.w * 0.3) || trees.some(q => Math.hypot(q.ox - p.ox, (q.oy - p.oy) * 1.5) < p.h * 0.27)) return false;
      trees.push(p);
      /* намёт целиком на острове: проверяем контур и при нужде сужаем */
      p.drift = [1, 0.8, 0.6, 0.42].find(kk => {
        for (let i = 0; i < 12; i++) {
          const a = i / 12 * TAU, q = p.w * 0.6 * kk;
          if (depth(isl, p.ox + Math.cos(a) * q, p.oy + Math.sin(a) * q * 0.34) > 0.93) return false;
        }
        return true;
      }) || 0;
      return true;
    });
    const FLAGS = {
      glacier_peak: { ground: true, depth: true, top: true, drawBase: peakBase, drawTop: peakTop },
      glacier_fir: { ground: true, depth: true, top: true, drawBase: firBase, drawTop: firTop },
      glacier_ice: { ground: true, depth: true, top: true, drawBase: iceBase, drawTop: iceTop },
      glacier_rock: { ground: true, depth: true, drawBase: rockBase },
      glacier_bush: { ground: true, depth: true, drawBase: bushBase }
    };
    for (const p of kept) {
      const { kind, ox, oy, ...o } = p;
      if (kind === 'glacier_peak') o.reach = o.r * MW * 1.6 + 40;
      else if (kind === 'glacier_fir') o.reach = o.w * 0.5 + 40;
      else if (kind === 'glacier_ice') o.reach = o.r * 1.4 + 40;
      else if (kind === 'glacier_rock') o.reach = o.r * 1.4 + 40;
      ctx.push(kind, ox, oy, Object.assign(o, FLAGS[kind]));
    }
  },

  /* ---------- чистим общие деревья и режем землю на плитки ---------- */
  decorateAfter(ctx) {
    const isl = ctx.isl, props = ctx.props, push = ctx.push;
    const junk = new Set(['boulder', 'mossStone', 'bush', 'tree', 'pine', 'palmTree', 'deadTree']);
    for (let i = props.length - 1; i >= 0; i--) if (junk.has(props[i].kind)) props.splice(i, 1);
    const ext = isl.r * 1.4, boxes = [];
    for (const rv of riversOf(isl)) {
      boxes.push(geoOf(rv).bb);
      const f = fallOf(isl, rv); if (f) boxes.push(f.bb);
    }
    const x0 = -ext, x1 = ext, y0 = -ext * 0.92, y1 = ext * 0.92;
    const cols = Math.max(1, Math.ceil((x1 - x0) / 440)), rows = Math.max(1, Math.ceil((y1 - y0) / 280));
    const tw = (x1 - x0) / cols, th = (y1 - y0) / rows;
    for (let ry = 0; ry < rows; ry++) for (let cx = 0; cx < cols; cx++) {
      const tx0 = x0 + cx * tw, ty0 = y0 + ry * th, tx1 = tx0 + tw, ty1 = ty0 + th;
      let dmin = 1e9;
      for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) dmin = Math.min(dmin, depth(isl, tx0 + tw * i / 8, ty0 + th * j / 8));
      if (dmin > 1.08) continue;
      const water = boxes.some(b => b.x1 > tx0 - 20 && b.x0 < tx1 + 20 && b.y1 > ty0 - 20 && b.y0 < ty1 + 20);
      push('glacier_ground', tx0 + tw / 2, ty0 + th / 2, {
        flat: true, ground: true, cr: 0, r: 0, isl, tx0, ty0, tx1, ty1, tw, th, water,
        seed: 1, drawBase: drawGroundTile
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
function blocked(isl, x, y, pad) {
  return nearRiver(isl, x, y, pad) || mountainsOf(isl).some(mt => peakCollide(x, y, pad, mt, mt.x, mt.y));
}
function landing(isl) {
  const r = isl.r;
  const cands = [[0, r * 0.62], [-r * 0.6, r * 0.3], [r * 0.6, r * 0.3], [0, -r * 0.72], [-r * 0.72, -r * 0.2], [r * 0.72, -r * 0.2]];
  for (const [ox, oy] of cands) {
    if (blocked(isl, ox, oy, 44) || depth(isl, ox, oy) > 0.82) continue;
    const s = window.openSpot ? window.openSpot(isl, ox, oy, 12) : { ox, oy };
    if (!blocked(isl, s.ox, s.oy, 28)) return s;
  }
  return window.openSpot ? window.openSpot(isl, 0, r * 0.6, 12) : { ox: 0, oy: r * 0.6 };
}
window.RaftGlacier = {
  id: ID,
  def: DEF,
  flush() { terrainCache.clear(); mountainCache.clear(); riverCache.clear(); spriteCache.clear(); bigCache.clear(); },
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
  /* телепорт на ближайший снежный остров (на снег, не в реку и не на гору) */
  goto() {
    const isl = this.nearest(), p = me();
    if (!isl) return 'Снежный остров не загружен. Вызови RaftGlacier.spawn() или RaftGlacier.force().';
    if (!p) return 'Игрок ещё не готов.';
    const s = landing(isl);
    p.x = isl.x + s.ox; p.y = isl.y + s.oy;
    if (typeof window.bumpIslVer === 'function') window.bumpIslVer();
    return { остров: isl.id, высадка: { x: Math.round(p.x), y: Math.round(p.y) } };
  },
  /* превратить ближайший обычный остров в снежный */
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
  /* создать снежный остров прямо рядом с игроком */
  spawn() {
    const mk = window.makeIsland, push = window.pushUniqueIsland;
    if (typeof mk !== 'function' || typeof push !== 'function') return 'Ядро не готово.';
    const p = me(), tr = travelNow(), id = 9500 + (++spawnSeq);
    const px = p ? p.x : 0, py = p ? p.y : 0;
    const isl = mk(id, tr + px + 1600, py, id * 7.13 + 3.77, 0, { bio: ID, tier: 'major', r: 1150 });
    isl.y = py;
    if (!push(isl, true)) return 'Не удалось разместить остров.';
    if (typeof window.bumpIslVer === 'function') window.bumpIslVer();
    return { остров: isl.id, дистанция: Math.round(Math.hypot(isl.x - px, isl.y - py)), дальше: 'RaftGlacier.goto()' };
  }
};
})();
