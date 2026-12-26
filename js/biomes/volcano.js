'use strict';
/* ============================================================
RIF · ЛАВОВЫЙ ОСТРОВ «ВУЛКАНИЧЕСКАЯ ДИОРАМА» (biome id: volcano)
Базальтовая плита с трещинами жара, вулканы с кратерами (лава
заполняет чашу и единым рукавом стекает по склону), лавовые реки
и озёра, лавопады в океан с паром, обсидиан, базальтовые колонны,
мёртвый лес, сера, пепел и угли.
Коллизия ЕДИНАЯ для игрока и для ядра (враги/снаряды/openSpot/
unstickMobs): точные контуры биома выдаются в данные пропов как
невидимые volcano_solid-прокси (эллипсы cr/sy), которые ядро
понимает без каких-либо правок. Приватный pushOut игрока оставлен
как тонкая доводка по тем же размерам.
============================================================ */
(function () {
const R = window.RaftBiomes;
if (!R || typeof R.register !== 'function') {
console.error('[RIF] volcano.js: подключи js/biomes/registry.js ДО volcano.js');
return;
}
const ID = 'volcano';
const TAU = Math.PI * 2;
const SQUASH = typeof R.ISL_SQUASH === 'number' ? R.ISL_SQUASH : 0.82;
const LIGHT = (R.LIGHT && isFinite(R.LIGHT.x) && isFinite(R.LIGHT.y)) ? R.LIGHT : { x: 0.56, y: 0.32 };
const hs = typeof R.hs === 'function' ? R.hs : (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')';
const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const SHADOW = '8,4,6', TRUNK = '#241a1e', WALL = 26;
const MW = 1.18, MD = 0.46;
const ZP = 0.715;
const GROUND_RGB = '36,29,32';

/* ---------- окружение ядра ---------- */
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

/* ---------- кэши спрайтов ---------- */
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
function noise(sd, x, y) {
const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
const v = (a, b) => hs(sd, a * 57.31 + b * 131.7 + 11);
const u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy);
return (v(ix, iy) * (1 - u) + v(ix + 1, iy) * u) * (1 - w) + (v(ix, iy + 1) * (1 - u) + v(ix + 1, iy + 1) * u) * w;
}

/* ============================================================
ВУЛКАН · конус + чаша кратера + лава как часть поверхности
============================================================ */
function heightFn(sd, cones) {
const tops = [[(hs(sd, 1) - 0.5) * 0.14, -0.06, 1, 1]];
for (let i = 1; i < cones; i++) {
const side = i % 2 ? -1 : 1;
tops.push([side * (0.34 + hs(sd, i + 3) * 0.26), (hs(sd, i + 9) - 0.4) * 0.4, 0.42 + hs(sd, i + 15) * 0.22, 0.5 + hs(sd, i + 21) * 0.14]);
}
return (u, v) => {
const wu = u + (noise(sd, u * 3 + 7, v * 3) - 0.5) * 0.16, wv = v + (noise(sd, u * 3, v * 3 + 9) - 0.5) * 0.16;
let z = 0;
for (const [tu, tv, th, tr] of tops) {
const du = wu - tu, dv = wv - tv, d = Math.hypot(du, dv) / tr;
if (d >= 1) continue;
const a = Math.atan2(dv, du);
const rid = 1 - Math.abs(noise(sd + th * 99, a * 2.6 + 9, d * 1.6) * 2 - 1);
const q = th * Math.pow(1 - d, 1.3) * (1 + (rid - 0.6) * 0.5 * Math.min(1, d * 2.2));
if (q > z) z = q;
}
const fine = (noise(sd + 5, u * 9, v * 9) - 0.5) * 0.05 + (noise(sd + 8, u * 19, v * 19) - 0.5) * 0.02;
const edge = clamp((1 - Math.hypot(u, v)) * 4, 0, 1);
return Math.max(0, z + fine * Math.min(1, z * 4)) * edge;
};
}
function surfaceFn(sd, cones, outlets) {
const base = heightFn(sd, cones);
const TU = (hs(sd, 1) - 0.5) * 0.14, TV = -0.06;
const outs = outlets || [];
const chans = outs.map(o => {
const pts = [];
const sx = TU + Math.cos(o.ang) * 0.14, sy = TV + Math.sin(o.ang) * 0.10;
for (let k = 0; k <= 12; k++) {
const t = k / 12;
pts.push([sx + (o.mx - sx) * t + Math.sin(t * 6 + o.seed) * 0.02 * Math.sin(t * Math.PI), sy + (o.my - sy) * t]);
}
return { pts, w: o.w };
});
return (u, v) => {
let z = base(u, v), lava = 0, core = 0;
const du = u - TU, dv = v - TV, d = Math.hypot(du, dv);
if (d < 0.34) {
z -= 0.30 * (1 - smooth(0, 0.26, d));
z += 0.06 * Math.exp(-Math.pow((d - 0.26) / 0.06, 2));
for (const o of outs) {
let da = Math.atan2(dv, du) - o.ang;
da = Math.atan2(Math.sin(da), Math.cos(da));
z -= 0.13 * Math.exp(-Math.pow(da / 0.32, 2)) * Math.exp(-Math.pow((d - 0.26) / 0.10, 2));
}
if (d < 0.27 && z < ZP) { z = ZP; lava = 1; core = clamp(1 - d / 0.24, 0, 1) * 0.8 + 0.2; }
}
for (const c of chans) {
let best = 1e9, bt = 0;
for (let i = 0; i < c.pts.length - 1; i++) {
const a = c.pts[i], b = c.pts[i + 1], abx = b[0] - a[0], aby = b[1] - a[1], L2 = abx * abx + aby * aby || 1;
const tt = clamp(((u - a[0]) * abx + (v - a[1]) * aby) / L2, 0, 1);
const dd = Math.hypot(u - (a[0] + abx * tt), v - (a[1] + aby * tt));
if (dd < best) { best = dd; bt = (i + tt) / (c.pts.length - 1); }
}
if (best < c.w) {
const pi = Math.round(bt * (c.pts.length - 1));
const rockAlong = base(c.pts[pi][0], c.pts[pi][1]);
const cz = ZP + (rockAlong + 0.012 - ZP) * smooth(0, 0.12, bt);
if (cz > z) { z = cz; lava = 1; core = clamp(1 - best / c.w, 0, 1); }
}
}
return [z, lava, core];
};
}
/* точный силуэт (для игрока и для подгонки под остров) */
const footCache = new Map();
function footOf(p) {
const key = p.seed + '|' + (p.cones || 3) + '|' + Math.round(p.r) + '|' + Math.round(p.h);
let F = footCache.get(key);
if (!F) {
const surf = surfaceFn(p.seed, p.cones || 3, []), bins = new Array(64).fill(0);
for (let j = 0; j <= 44; j++) for (let i = 0; i <= 44; i++) {
const u = i / 22 - 1, v = j / 22 - 1, s = surf(u, v);
if (s[0] < 0.006) continue;
const sx = u * p.r * MW, sy = v * p.r * MD - s[0] * p.h, d = Math.hypot(sx, sy);
const b = Math.floor(((Math.atan2(sy, sx) / TAU) + 1) % 1 * 64) % 64;
if (d > bins[b]) bins[b] = d;
}
for (let i = 0; i < 64; i++) if (!bins[i]) bins[i] = Math.max(bins[(i + 63) % 64], bins[(i + 1) % 64], p.r * MD * 0.5);
F = bins.map((d, i) => (bins[(i + 63) % 64] + d * 2 + bins[(i + 1) % 64]) / 4);
if (footCache.size > 64) footCache.clear();
footCache.set(key, F);
}
return F;
}
function coneCollide(x, y, pr, p, cx, cy) {
const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy), F = footOf(p);
const k = ((Math.atan2(dy, dx) / TAU) + 1) % 1 * 64, i = Math.floor(k) % 64;
const q = F[i] + (F[(i + 1) % 64] - F[i]) * (k - Math.floor(k)), min = q + pr * 0.6 + 2;
if (d >= min) return null;
if (d < 0.001) return { x: cx, y: cy + min };
return { x: cx + dx / d * min, y: cy + dy / d * min };
}
function silhouette(mt) {
const surf = surfaceFn(mt.seed, mt.cones, []), out = [];
for (let j = 0; j <= 40; j++) for (let i = 0; i <= 40; i++) {
const u = i / 20 - 1, v = j / 20 - 1, s = surf(u, v);
if (s[0] > 0.004) out.push([u * MW, v * MD, s[0]]);
}
return out;
}
function fitCone(isl, mt) {
const pts = silhouette(mt);
const fits = () => pts.every(([u, v, z]) => {
const x = mt.x + u * mt.r, y = mt.y + v * mt.r;
return depth(isl, x, y) < 0.95 && (z > 0.3 || depth(isl, x, y - z * mt.h) < 0.98);
});
for (let n = 0; n < 45 && !fits(); n++) { mt.x *= 0.96; mt.y *= 0.96; mt.r *= 0.988; mt.h *= 0.988; }
return mt;
}
const mirror = isl => (hs(isl.seed, 900) > 0.5 ? -1 : 1);
const coneCache = new Map();
function conesOf(isl) {
const key = isl.id + '|' + isl.seed + '|' + Math.round(isl.r);
let list = coneCache.get(key);
if (list) return list;
const r = isl.r, sd = isl.seed, m = mirror(isl), k = r * SQUASH;
list = [[-0.30, -0.36, 0.50, 0.80, 3], [0.46, -0.18, 0.34, 0.55, 2], [-0.62, 0.14, 0.24, 0.38, 1], [0.66, 0.20, 0.20, 0.28, 1]].map(([x, y, sr, sh, cones], i) => {
const pr = r * sr * (0.94 + hs(sd, 89 + i) * 0.14);
return fitCone(isl, {
x: m * (x + (hs(sd, 81 + i) - 0.5) * 0.08) * r, y: (y + (hs(sd, 85 + i) - 0.5) * 0.06) * k, r: pr,
h: Math.max(r * sh * (0.92 + hs(sd, 93 + i) * 0.18), pr * 1.25), cones, seed: hs(sd, 700 + i) * 997
});
});
if (coneCache.size > 24) coneCache.clear();
coneCache.set(key, list);
return list;
}

/* ============================================================
ЛАВОВЫЕ РЕКИ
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
function buildLava(isl, mt, done, n, pool, attempt) {
const sd = isl.seed + n * 131 + attempt * 17, r = isl.r, half = (n ? 18 : 24) + hs(sd, 1) * (n ? 10 : 8);
const ang = Math.PI * (0.22 + hs(sd, 2) * 0.56);
const sx = mt.x + Math.cos(ang) * 0.96 * mt.r * MW, sy = mt.y + Math.sin(ang) * 0.96 * mt.r * MD;
if (depth(isl, sx, sy) > 0.82) return null;
let ex, ey, lake = null;
if (pool) {
const rx = half * (2.4 + hs(sd, 3) * 1.6);
ex = sx + (hs(sd, 4) - 0.5) * r * 0.7; ey = sy + r * (0.16 + hs(sd, 5) * 0.34) * SQUASH;
lake = { x: ex, y: ey, rx, ry: rx * 0.55, seed: sd };
if (depth(isl, ex - rx, ey) > 0.86 || depth(isl, ex + rx, ey) > 0.86 || depth(isl, ex, ey + lake.ry) > 0.86) return null;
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
const mts = conesOf(isl);
for (let i = 12; i < pts.length; i++) {
const p = pts[i];
if (mts.some(m => coneCollide(p.x, p.y, half + 8, m, m.x, m.y) || (Math.abs(p.x - m.x) < m.r * 0.8 && p.y < m.y && p.y > m.y - m.h * 0.6))) return null;
if (done.some(o => nearPath(o.pts, p.x, p.y, o.half + half + 26) || (o.pool && Math.hypot(p.x - o.pool.x, (p.y - o.pool.y) * 1.8) < o.pool.rx + half + 20))) return null;
if (pool && depth(isl, p.x, p.y) > 0.86) return null;
}
if (!pool) {
let run = 0;
for (let i = 1; i < pts.length; i++) {
const d = depth(isl, pts[i].x, pts[i].y);
if (d >= 1) break;
if (d > 0.87) run += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
}
if (run > r * 0.17 + half) return null;
}
if (lake && done.some(o => nearPath(o.pts, lake.x, lake.y, o.half + lake.rx))) return null;
if (!pool) {
const i = pts.findIndex((p, k) => k > 12 && depth(isl, p.x, p.y) >= 1);
if (i < 0) return null;
pts.length = i + 1;
const a = pts[i - 3], b = pts[i], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
pts.push({ x: b.x + (b.x - a.x) / l * half * 2.5, y: b.y + (b.y - a.y) / l * half * 2.5 });
}
return { pts, half, pool: lake, seed: sd, mouth: { x: sx, y: sy }, source: mt };
}
const lavaCache = new Map();
function lavasOf(isl) {
const key = isl.id + '|' + isl.seed + '|' + Math.round(isl.r);
let list = lavaCache.get(key);
if (list) return list;
list = [];
const sd = isl.seed, mts = conesOf(isl);
const want = 1 + (hs(sd, 910) > 0.25 ? 1 : 0) + (hs(sd, 911) > 0.75 ? 1 : 0), start = hs(sd, 912) * 4 | 0;
for (let j = 0; j < mts.length && list.length < want; j++) {
const mt = mts[(start + j) % mts.length], n = list.length, pool = hs(sd, 920 + j) < (n ? 0.55 : 0.3);
for (let a = 0; a < 60; a++) {
const rv = buildLava(isl, mt, list, n, a < 30 ? pool : !pool, a);
if (rv) { list.push(rv); break; }
}
}
if (lavaCache.size > 24) lavaCache.clear();
lavaCache.set(key, list);
return list;
}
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
wid.push(rv.half * (0.84 + Math.min(1, len[i] / 260) * 0.12 + noise(rv.seed + 31, len[i] / 90, 1) * 0.30 + noise(rv.seed + 32, len[i] / 27, 2) * 0.10));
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
function along(G, d, f) {
let lo = 0, hi = G.len.length - 1;
while (hi - lo > 1) { const m = (lo + hi) >> 1; if (G.len[m] <= d) lo = m; else hi = m; }
const t = (d - G.len[lo]) / ((G.len[hi] - G.len[lo]) || 1), a = G.pts[lo], b = G.pts[hi];
const w = G.wid[lo] + (G.wid[hi] - G.wid[lo]) * t, n = G.nrm[lo], n2 = G.nrm[hi];
return { x: a.x + (b.x - a.x) * t + (n[0] + (n2[0] - n[0]) * t) * w * f, y: a.y + (b.y - a.y) * t + (n[1] + (n2[1] - n[1]) * t) * w * f };
}
function widthAt(G, d) {
let i = 0;
while (i < G.len.length - 2 && G.len[i + 1] < d) i++;
const t = clamp((d - G.len[i]) / ((G.len[i + 1] - G.len[i]) || 1), 0, 1);
return G.wid[i] + (G.wid[i + 1] - G.wid[i]) * t;
}
function channelShape(g, G, k, grow, dy) {
g.beginPath();
const P = (i, s) => { const w = (G.wid[i] * k + grow) * s; return [G.pts[i].x + G.nrm[i][0] * w, G.pts[i].y + G.nrm[i][1] * w + (dy || 0)]; };
for (let i = 0; i < G.pts.length; i++) { const [x, y] = P(i, 1); i ? g.lineTo(x, y) : g.moveTo(x, y); }
for (let i = G.pts.length - 1; i >= 0; i--) { const [x, y] = P(i, -1); g.lineTo(x, y); }
g.closePath();
}
function poolShape(g, P, k, grow, dy) {
g.beginPath();
for (let i = 0; i <= 28; i++) {
const a = i / 28 * TAU, j = 0.86 + noise(P.seed, (i % 28) * 0.45, 5) * 0.3;
const x = P.x + Math.cos(a) * (P.rx * k * j + grow), y = P.y + Math.sin(a) * (P.ry * k * j + grow * 0.8) + (dy || 0);
i ? g.lineTo(x, y) : g.moveTo(x, y);
}
g.closePath();
}
const nearLava = (isl, x, y, pad) => lavasOf(isl).some(rv => nearPath(rv.pts, x, y, rv.half * 1.2 + pad) ||
(rv.pool && Math.hypot((x - rv.pool.x) / (rv.pool.rx + pad), (y - rv.pool.y) / (rv.pool.ry + pad)) < 1.1));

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
bb.y1 += WALL + 16; bb.y0 -= 70;
rv._fall = { arc, out, bb };
return rv._fall;
}
const fallPath = (g, f) => {
g.beginPath();
f.arc.forEach((p, i) => (i ? g.lineTo(p.x, p.y - 1) : g.moveTo(p.x, p.y - 1)));
for (let i = f.arc.length - 1; i >= 0; i--) g.lineTo(f.arc[i].x, f.arc[i].y + WALL + 3);
g.closePath();
};

/* ============================================================
ТРЕЩИНЫ ЖАРА
============================================================ */
const fissureCache = new Map();
function fissuresOf(isl) {
const key = isl.id + '|' + isl.seed + '|' + Math.round(isl.r);
let list = fissureCache.get(key);
if (list) return list;
const sd = isl.seed, cones = conesOf(isl);
list = [];
for (let i = 0; i < 14; i++) {
const a = hs(sd, 9300 + i) * TAU, d = 0.2 + hs(sd, 9400 + i) * 0.62, cr = coast(isl, a) * d;
let x = Math.cos(a) * cr, y = Math.sin(a) * cr * SQUASH;
if (nearLava(isl, x, y, 26) || cones.some(mt => coneCollide(x, y, 10, mt, mt.x, mt.y))) continue;
let ang = hs(sd, 9500 + i) * TAU;
const pts = [{ x, y }], n = 4 + (hs(sd, 9600 + i) * 4 | 0);
for (let k = 0; k < n; k++) {
ang += (hs(sd, 9700 + i * 9 + k) - 0.5) * 1.2;
const st = 16 + hs(sd, 9800 + i * 9 + k) * 22;
x += Math.cos(ang) * st; y += Math.sin(ang) * st * 0.7;
if (depth(isl, x, y) > 0.88) break;
pts.push({ x, y });
}
if (pts.length < 3) continue;
const bb = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
for (const p of pts) { bb.x0 = Math.min(bb.x0, p.x); bb.x1 = Math.max(bb.x1, p.x); bb.y0 = Math.min(bb.y0, p.y); bb.y1 = Math.max(bb.y1, p.y); }
bb.x0 -= 30; bb.x1 += 30; bb.y0 -= 40; bb.y1 += 30;
list.push({ pts, seed: sd + i * 37, bb });
}
if (fissureCache.size > 24) fissureCache.clear();
fissureCache.set(key, list);
return list;
}

/* ============================================================
ЗАПЕЧЁННАЯ ЗЕМЛЯ
============================================================ */
function drawBeds(g, list) {
for (const rv of list) {
const G = geoOf(rv);
for (let d = 0; d < G.total; d += 90) { const p = along(G, d, 0); soft(g, p.x, p.y, rv.half * 3.2, rv.half * 1.7, 0, 0.10, '255,100,25'); }
if (rv.pool) soft(g, rv.pool.x, rv.pool.y, rv.pool.rx * 1.7, rv.pool.ry * 1.9, 0, 0.12, '255,100,25');
}
for (const [col, k, grow, dy] of [['rgba(12,5,4,.55)', 1, 16, 3], ['#1a0c08', 1, 9, 2], ['#38130b', 1, 5, 0], ['#571507', 1, 1, 1],
['#8a1e06', 1, 0, 2], ['#b32e08', 0.84, 0, 3], ['#e04a0a', 0.66, 0, 3], ['#ff7a12', 0.46, 0, 3], ['#ffb428', 0.24, 0, 3]]) {
g.fillStyle = col;
for (const rv of list) {
channelShape(g, geoOf(rv), k, grow, dy); g.fill();
if (rv.pool) { poolShape(g, rv.pool, k, grow, dy); g.fill(); }
}
}
for (const rv of list) {
const G = geoOf(rv), sd = rv.seed;
for (let i = 0; i < G.total / 55; i++) {
const p = along(G, hs(sd, 6500 + i) * G.total, (hs(sd, 6600 + i) - 0.5) * 1.1);
if (rv.pool && Math.hypot(p.x - rv.pool.x, (p.y - rv.pool.y) * 1.8) < rv.pool.rx * 1.2) continue;
const rr = Math.min(rv.half * 0.5, 5 + hs(sd, 6700 + i) * 11), rot = hs(sd, 6800 + i) * TAU;
g.beginPath();
for (let j = 0; j < 7; j++) {
const a = j / 7 * TAU + rot, m = 0.7 + hs(sd, i * 7 + j) * 0.5;
const x = p.x + Math.cos(a) * rr * m, y = p.y + Math.sin(a) * rr * m * 0.6;
j ? g.lineTo(x, y) : g.moveTo(x, y);
}
g.closePath();
g.fillStyle = '#241009'; g.fill();
g.strokeStyle = 'rgba(255,120,30,.30)'; g.lineWidth = 1; g.stroke();
}
g.lineCap = 'round';
for (let i = 0; i < G.total / 40; i++) {
const d = hs(sd, 6900 + i) * G.total;
const a = along(G, d, -0.7), b = along(G, Math.min(G.total, d + 9), 0.7);
g.strokeStyle = 'rgba(255,190,80,.5)'; g.lineWidth = 1.2;
g.beginPath(); g.moveTo(a.x, a.y);
g.quadraticCurveTo((a.x + b.x) / 2 + (hs(sd, 7000 + i) - 0.5) * 8, (a.y + b.y) / 2, b.x, b.y); g.stroke();
}
for (let i = 0; i < G.total / 12; i++) {
const p = along(G, hs(sd, 7100 + i) * G.total, (i % 2 ? 1 : -1) * (1.04 + hs(sd, 7200 + i) * 0.12)), rr = 1.5 + hs(sd, 7300 + i) * 3.5;
if (rv.pool && Math.hypot(p.x - rv.pool.x, (p.y - rv.pool.y) * 1.8) < rv.pool.rx * 1.2) continue;
g.fillStyle = i % 3 ? '#1a1214' : '#3a2c2e';
g.beginPath(); g.ellipse(p.x, p.y, rr, rr * 0.65, 0, 0, TAU); g.fill();
g.fillStyle = '#5f4a44';
g.beginPath(); g.ellipse(p.x - rr * 0.15, p.y - rr * 0.4, rr * 0.7, rr * 0.3, 0, 0, TAU); g.fill();
if (i % 4 === 0) { g.fillStyle = 'rgba(255,140,40,.8)'; g.fillRect(p.x - 1, p.y - 1, 1.6, 1.6); }
}
if (rv.pool) {
poolShape(g, rv.pool, 1, 3, 0); g.strokeStyle = 'rgba(14,10,18,.85)'; g.lineWidth = 3; g.stroke();
poolShape(g, rv.pool, 0.9, 0, 1); g.strokeStyle = 'rgba(255,150,60,.25)'; g.lineWidth = 1.5; g.stroke();
}
}
}
function paintCrust(g, isl, radius) {
const sd = isl.seed, q = qk();
for (let i = 0; i < Math.round(110 * q); i++) {
const a = hs(sd, 200 + i) * TAU, d = radius * Math.sqrt(hs(sd, 300 + i)) * 0.96;
const x = Math.cos(a) * d, y = Math.sin(a) * d * SQUASH, rr = 18 + hs(sd, 400 + i) * 46, n = 6 + (hs(sd, 500 + i) * 3 | 0);
g.beginPath();
for (let j = 0; j <= n; j++) {
const b = j / n * TAU, m = 0.75 + hs(sd, i * 13 + (j % n)) * 0.45;
const px = x + Math.cos(b) * rr * m, py = y + Math.sin(b) * rr * m * 0.7;
j ? g.lineTo(px, py) : g.moveTo(px, py);
}
g.closePath();
g.fillStyle = ['#2b2226', '#241d20', '#1f181b', '#28202a'][i % 4]; g.fill();
g.strokeStyle = 'rgba(8,5,7,.65)'; g.lineWidth = 1.6; g.stroke();
}
for (let i = 0; i < Math.round(26 * q); i++) {
const a = hs(sd, 700 + i) * TAU, d = radius * Math.sqrt(hs(sd, 800 + i)) * 0.9;
soft(g, Math.cos(a) * d, Math.sin(a) * d * SQUASH, radius * (0.06 + hs(sd, 900 + i) * 0.12), radius * 0.05, 0, 0.08, '150,140,145');
}
for (let i = 0; i < Math.round(500 * q); i++) {
const a = hs(sd, 1300 + i) * TAU, d = radius * Math.sqrt(hs(sd, 2300 + i));
const x = Math.cos(a) * d, y = Math.sin(a) * d * SQUASH, s = 1 + hs(sd, 3300 + i) * 2.4;
g.fillStyle = i % 2 ? 'rgba(10,6,8,.5)' : 'rgba(120,104,110,.22)';
g.beginPath(); g.ellipse(x, y, s, s * 0.5, 0, 0, TAU); g.fill();
}
g.fillStyle = 'rgba(255,140,50,.5)';
for (let i = 0; i < 40; i++) {
const a = hs(sd, 1100 + i) * TAU, d = radius * Math.sqrt(hs(sd, 1200 + i)) * 0.9;
g.fillRect(Math.cos(a) * d, Math.sin(a) * d * SQUASH, 1.5, 1.5);
}
soft(g, 0, 0, radius * 0.95, radius * 0.7, 0, 0.05, '255,90,20');
}
function paintFissures(g, isl) {
for (const f of fissuresOf(isl)) {
const path = () => { g.beginPath(); f.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); };
g.lineCap = 'round'; g.lineJoin = 'round';
path(); g.strokeStyle = '#0c0605'; g.lineWidth = 4.5; g.stroke();
path(); g.strokeStyle = '#ff7a12'; g.lineWidth = 1.8; g.stroke();
path(); g.strokeStyle = 'rgba(255,210,63,.8)'; g.lineWidth = 0.7; g.stroke();
const mid = f.pts[f.pts.length >> 1];
soft(g, mid.x, mid.y, 30, 18, 0, 0.12, '255,110,25');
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
const r = isl.r, sd = isl.seed, list = lavasOf(isl);
soft(g, 0, WALL + 8, r * 1.02, r * 0.28, 0, 0.16, '10,4,4');
const side = g.createLinearGradient(-r, 0, r, 0);
side.addColorStop(0, '#4a3f46'); side.addColorStop(0.55, '#332a31'); side.addColorStop(1, '#1c151a');
for (let y = WALL; y > 0; y -= 2) {
shorePath(g, isl, 0, y, 1);
g.fillStyle = y > WALL - 3 ? '#120d10' : side; g.fill();
if (y === 10 || y === 18) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fill(); }
}
g.lineCap = 'round';
for (let i = 0; i < 12; i++) {
const a = hs(sd, 6100 + i) * TAU;
if (Math.sin(a) < 0.1) continue;
const d = coast(isl, a), x = Math.cos(a) * d, y = Math.sin(a) * d * SQUASH;
g.strokeStyle = 'rgba(255,110,30,' + (0.12 + hs(sd, 6200 + i) * 0.15).toFixed(3) + ')'; g.lineWidth = 1.2;
g.beginPath(); g.moveTo(x, y + 2); g.lineTo(x + (hs(sd, 6300 + i) - 0.5) * 4, y + WALL - 3); g.stroke();
}
shorePath(g, isl, 0, 0, 1); g.fillStyle = '#241d20'; g.fill();
shorePath(g, isl, 0, 0, 0.94); g.strokeStyle = '#171216'; g.lineWidth = 8; g.stroke();
g.save(); shorePath(g, isl, 0, 0, 0.94); g.clip();
paintCrust(g, isl, r * 1.05);
g.restore();
g.save(); shorePath(g, isl, 0, 0, 1); g.clip();
drawBeds(g, list);
paintFissures(g, isl);
g.restore();
for (const rv of list) {
const f = fallOf(isl, rv);
if (!f) continue;
g.save();
fallPath(g, f);
const lava = g.createLinearGradient(0, f.out.y - 20, 0, f.out.y + WALL + 20);
lava.addColorStop(0, '#ff8c1a'); lava.addColorStop(1, '#7a1408');
g.fillStyle = lava; g.fill();
g.restore();
g.beginPath();
f.arc.forEach((p, i) => i ? g.lineTo(p.x, p.y + WALL + 2) : g.moveTo(p.x, p.y + WALL + 2));
for (let i = f.arc.length - 1; i >= 0; i--) {
const p = f.arc[i], a = Math.atan2(p.y / SQUASH, p.x), ext = 10 + hs(sd, 7400 + i) * 22;
g.lineTo(p.x + Math.cos(a) * ext, p.y + WALL + 2 + Math.sin(a) * ext * 0.5 + 8);
}
g.closePath(); g.fillStyle = '#141013'; g.fill();
g.strokeStyle = 'rgba(255,120,30,.5)'; g.lineWidth = 1;
for (let i = 0; i < 3; i++) {
const p = f.arc[(hs(sd, 7500 + i) * f.arc.length) | 0];
g.beginPath(); g.moveTo(p.x, p.y + WALL + 4); g.lineTo(p.x + (hs(sd, 7600 + i) - 0.5) * 12, p.y + WALL + 12 + hs(sd, 7700 + i) * 8); g.stroke();
}
}
const L = Math.hypot(LIGHT.x, LIGHT.y) || 1, dx = LIGHT.x / L, dy = LIGHT.y / L;
for (const p of isl._props || []) {
const X = p.ox, Y = p.oy;
if (p.kind === 'volcano_peak') {
soft(g, X + p.h * LIGHT.x * 0.30, Y + 4 + p.h * LIGHT.y * 0.30, p.r * 1.15 + p.h * 0.10, p.r * 0.42 + p.h * 0.05, 0.18, 0.30, SHADOW);
soft(g, X, Y + 3, p.r * 0.95, p.r * 0.30, 0, 0.34, SHADOW);
soft(g, X, Y + 2, p.r * 1.45, p.r * 0.6, 0, 0.06, '255,90,20');
} else if (p.kind === 'volcano_dead') {
let nx = -dy, ny = dx;
if (nx < 0) { nx = -nx; ny = -ny; }
const len = 0.62, h = p.h, w = p.w;
g.save();
g.globalAlpha *= 0.32;
g.transform(nx, ny, -dx * len, -dy * len, X, Y);
g.drawImage(deadShadow((p.seed | 0) % 6), -w * 0.62, -h * 1.0, w * 1.24, h * 1.04);
g.restore();
soft(g, X + dx * w * 0.08, Y + dy * w * 0.04 + 1, w * 0.5, w * 0.19, 0, 0.30, SHADOW);
} else if (p.kind === 'volcano_obsidian') {
soft(g, X + p.r * 0.3, Y + 2, p.r * 1.5, p.r * 0.55, 0, 0.34, '10,6,12');
soft(g, X + p.r * 0.5, Y + 2, p.r * 1.1, p.r * 0.4, 0, 0.07, '255,100,25');
} else if (p.kind === 'volcano_basalt') {
soft(g, X + p.r * 0.3, Y + 2, p.r * 1.5, p.r * 0.55, 0, 0.32, SHADOW);
} else if (p.kind === 'volcano_rock') {
soft(g, X + p.r * 0.25, Y + 1, p.r * 1.2, p.r * 0.42, 0, 0.28, SHADOW);
}
}
}

/* ============================================================
ЖИВАЯ ЛАВА ПОВЕРХ ПЛИТКИ
============================================================ */
function churnTile() {
return sprite('volcano|churn', 256, 256, c => {
for (let i = 0; i < 26; i++) {
const x = hs(71, i) * 256, y = hs(71, i + 500) * 256, r = 10 + hs(71, i + 900) * 26;
for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
const gr = c.createRadialGradient(x + ox, y + oy, r * 0.15, x + ox, y + oy, r);
gr.addColorStop(0, 'rgba(26,8,4,.55)'); gr.addColorStop(1, 'rgba(26,8,4,0)');
c.fillStyle = gr; c.beginPath(); c.arc(x + ox, y + oy, r, 0, TAU); c.fill();
}
}
c.lineCap = 'round';
for (let i = 0; i < 20; i++) {
const x = hs(72, i) * 256, y = hs(72, i + 500) * 256, l = 10 + hs(72, i + 900) * 26, a = hs(72, i + 1300) * TAU;
c.strokeStyle = 'rgba(255,170,60,' + (0.25 + hs(72, i + 1700) * 0.3).toFixed(2) + ')';
c.lineWidth = 0.8 + hs(72, i + 2100) * 1.4;
for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
c.beginPath(); c.moveTo(x + ox, y + oy);
c.lineTo(x + ox + Math.cos(a) * l * 0.5, y + oy + Math.sin(a) * l * 0.5 + (hs(72, i + 2500) - 0.5) * 8);
c.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
c.stroke();
}
}
});
}
function churn(g, t, x0, y0, w, h) {
const tile = churnTile();
[[7, 4, 0.55, 1], [-5, -6, 0.30, 1.7]].forEach(([speed, swing, a, sc]) => {
g.save();
const ox = Math.sin(t * 0.5) * swing, oy = (t * speed) % (256 * sc);
g.translate(ox, oy); g.scale(sc, sc); g.globalAlpha = a;
g.fillStyle = g.createPattern(tile, 'repeat');
g.fillRect((x0 - ox) / sc, (y0 - oy) / sc, w / sc, h / sc);
g.restore();
});
}
function glint(g, x, y, a, col) {
const s = 2 + a * 4;
g.strokeStyle = 'rgba(' + (col || '255,240,200') + ',' + a.toFixed(3) + ')'; g.lineWidth = 1.1;
g.beginPath(); g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s * 0.55); g.lineTo(x, y + s * 0.55); g.stroke();
}
function lavaBubble(g, x, y, R0, u, sd, i) {
if (u < 0.78) {
const rr = R0 * (0.35 + 0.65 * smooth(0, 0.78, u));
const gr = g.createRadialGradient(x - rr * 0.25, y - rr * 0.4, rr * 0.1, x, y, rr);
gr.addColorStop(0, 'rgba(255,235,160,.95)');
gr.addColorStop(0.55, 'rgba(255,150,40,.8)');
gr.addColorStop(1, 'rgba(160,40,8,.55)');
g.fillStyle = gr;
g.beginPath(); g.ellipse(x, y, rr, rr * 0.75, 0, 0, TAU); g.fill();
} else {
const k = (u - 0.78) / 0.22;
g.strokeStyle = 'rgba(255,200,110,' + (0.7 * (1 - k)).toFixed(3) + ')'; g.lineWidth = 1.4;
g.beginPath(); g.ellipse(x, y, R0 * (0.8 + k * 1.6), R0 * (0.6 + k * 1.1), 0, 0, TAU); g.stroke();
g.fillStyle = 'rgba(255,220,130,' + (0.8 * (1 - k)).toFixed(3) + ')';
for (let j = 0; j < 3; j++) {
const a = hs(sd, 800 + i * 3 + j) * TAU;
g.fillRect(x + Math.cos(a) * R0 * (1 + k * 2.4) - 1, y + Math.sin(a) * R0 * (0.7 + k * 1.6) - 1 - k * 3, 2, 2);
}
}
}
function drawFlow(g, rv, t, tile) {
const G = geoOf(rv), sd = rv.seed;
const inTile = (x, y, pad) => x > tile.x0 - pad && x < tile.x1 + pad && y > tile.y0 - pad && y < tile.y1 + pad;
g.save();
channelShape(g, G, 1, -2); g.clip();
churn(g, t, tile.x0, tile.y0, tile.x1 - tile.x0, tile.y1 - tile.y0);
g.lineCap = 'round';
const n = Math.min(90, Math.round(G.total / 13));
for (let i = 0; i < n; i++) {
const f = (hs(sd, 4000 + i) - 0.5) * 1.5, speed = (22 + hs(sd, 4100 + i) * 18) * (1.3 - Math.abs(f));
const d = (hs(sd, 4200 + i) * G.total + t * speed) % G.total, l = 10 + hs(sd, 4300 + i) * 26;
const wob = k => f + Math.sin((d + k) * 0.03 + i) * 0.06;
const a = along(G, d, wob(0));
if (!inTile(a.x, a.y, 50)) continue;
const b = along(G, Math.min(G.total, d + l / 2), wob(l / 2)), c = along(G, Math.min(G.total, d + l), wob(l));
g.strokeStyle = 'rgba(255,205,110,' + (0.12 + 0.30 * Math.abs(Math.sin(t * 1.1 + i))).toFixed(3) + ')';
g.lineWidth = 0.9 + hs(sd, 4400 + i) * 1.8;
g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo(b.x, b.y, c.x, c.y); g.stroke();
}
for (let i = 0; i < Math.min(24, G.total / 60); i++) {
const d = (hs(sd, 4600 + i) * G.total + t * (7 + hs(sd, 4700 + i) * 7)) % G.total;
const f = (hs(sd, 4800 + i) - 0.5) * 1.15, p = along(G, d, f);
if (!inTile(p.x, p.y, 20)) continue;
const rr = Math.min(rv.half * 0.5, 5 + hs(sd, 4900 + i) * 11), rot = t * (hs(sd, 5000 + i) - 0.5) * 0.25 + i;
g.beginPath();
for (let j = 0; j < 7; j++) {
const a = j / 7 * TAU + rot, m = 0.7 + hs(sd, i * 7 + j) * 0.5;
const x = p.x + Math.cos(a) * rr * m, y = p.y + Math.sin(a) * rr * m * 0.6;
j ? g.lineTo(x, y) : g.moveTo(x, y);
}
g.closePath();
g.fillStyle = 'rgba(38,16,10,.92)'; g.fill();
g.strokeStyle = 'rgba(255,120,30,.28)'; g.lineWidth = 1; g.stroke();
}
for (let i = 0; i < Math.min(42, G.total / 24); i++) {
const u = (t * (0.45 + hs(sd, 5100 + i) * 0.75) + hs(sd, 5200 + i) * 7) % 1;
const d = (hs(sd, 5300 + i) * G.total + t * 6) % G.total, f = (hs(sd, 5400 + i) - 0.5) * 1.3;
const p = along(G, d, f);
if (!inTile(p.x, p.y, 16)) continue;
lavaBubble(g, p.x, p.y, 2.5 + hs(sd, 5500 + i) * 5, u, sd, i);
}
g.save(); g.globalCompositeOperation = 'lighter';
for (let d = 40; d < G.total; d += 110) {
const p = along(G, d, 0);
if (!inTile(p.x, p.y, rv.half * 3)) continue;
soft(g, p.x, p.y, rv.half * 2.6, rv.half * 1.5, 0, 0.06 + 0.05 * Math.sin(t * 1.6 + d * 0.05), '255,90,15');
}
for (let i = 0; i < Math.min(18, G.total / 80); i++) {
const u = (t * (0.22 + hs(sd, 5700 + i) * 0.3) + hs(sd, 5800 + i)) % 1;
const p = along(G, hs(sd, 5900 + i) * G.total, (hs(sd, 6000 + i) - 0.5) * 1.2);
const x = p.x + Math.sin(t * 2 + i) * 6 * u, y = p.y - u * 46;
if (!inTile(x, y, 10)) continue;
const a = (1 - u) * (0.5 + 0.5 * Math.sin(t * 9 + i * 3));
if (a < 0.05) continue;
g.fillStyle = 'rgba(255,190,90,' + a.toFixed(3) + ')';
g.fillRect(x - 1, y - 1, 2, 2);
}
g.restore();
g.restore();
}
function drawPool(g, P, t, tile) {
const inTile = (x, y, pad) => x > tile.x0 - pad && x < tile.x1 + pad && y > tile.y0 - pad && y < tile.y1 + pad;
g.save(); poolShape(g, P, 1, -2, 1); g.clip();
g.globalAlpha *= 0.8; churn(g, t * 0.4, tile.x0, tile.y0, tile.x1 - tile.x0, tile.y1 - tile.y0); g.globalAlpha /= 0.8;
for (let i = 0; i < 8; i++) {
const dir = hs(P.seed, i + 3) > 0.5 ? 1 : -1;
const a = t * 0.06 * dir + hs(P.seed, i + 7) * TAU, d = 0.25 + hs(P.seed, i + 11) * 0.55;
const x = P.x + Math.cos(a) * P.rx * d, y = P.y + Math.sin(a) * P.ry * d;
if (!inTile(x, y, 24)) continue;
const rr = 6 + hs(P.seed, i + 15) * 14;
g.beginPath();
for (let j = 0; j < 7; j++) {
const b = j / 7 * TAU + a, m = 0.7 + hs(P.seed, i * 7 + j) * 0.5;
const px = x + Math.cos(b) * rr * m, py = y + Math.sin(b) * rr * m * 0.55;
j ? g.lineTo(px, py) : g.moveTo(px, py);
}
g.closePath();
g.fillStyle = 'rgba(34,14,9,.92)'; g.fill();
g.strokeStyle = 'rgba(255,120,30,.3)'; g.lineWidth = 1.1; g.stroke();
}
for (let i = 0; i < 8; i++) {
const u = (t * (0.35 + hs(P.seed, i + 40) * 0.6) + hs(P.seed, i + 50)) % 1;
const x = P.x + (hs(P.seed, i + 60) - 0.5) * P.rx * 1.4, y = P.y + (hs(P.seed, i + 70) - 0.5) * P.ry * 1.4;
if (!inTile(x, y, 20)) continue;
lavaBubble(g, x, y, 4 + hs(P.seed, i + 80) * 7, u, P.seed, i + 90);
}
g.save(); g.globalCompositeOperation = 'lighter';
soft(g, P.x, P.y, P.rx * 1.15, P.ry * 1.25, 0, 0.10 + 0.06 * Math.sin(t * 1.3 + P.seed), '255,90,15');
g.restore();
for (let i = 0; i < 8; i++) {
const a = Math.pow(Math.max(0, Math.sin(t * (0.8 + hs(P.seed, 100 + i)) + i * 2)), 8);
if (a < 0.05) continue;
const x = P.x + (hs(P.seed, 110 + i) - 0.5) * P.rx * 1.4, y = P.y + (hs(P.seed, 120 + i) - 0.5) * P.ry * 1.4;
if (inTile(x, y, 8)) glint(g, x, y, a);
}
g.restore();
}
function drawFall(g, rv, f, t) {
const sd = rv.seed, arc = f.arc;
g.save(); fallPath(g, f); g.clip();
g.lineCap = 'round';
for (let i = 0; i < 26; i++) {
const e = arc[hs(sd, 8000 + i) * arc.length | 0];
const y = e.y + (t * (55 + hs(sd, 8100 + i) * 35) + hs(sd, 8200 + i) * 40) % (WALL + 10) - 6;
g.strokeStyle = i % 3 ? 'rgba(255,190,90,.8)' : 'rgba(255,240,180,.9)';
g.lineWidth = 1.4 + hs(sd, 8300 + i) * 1.6;
g.beginPath(); g.moveTo(e.x, y); g.lineTo(e.x, y + 4 + hs(sd, 8350 + i) * 7); g.stroke();
}
g.globalCompositeOperation = 'lighter';
soft(g, f.out.x, f.out.y + WALL * 0.5, rv.half * 1.6, WALL * 0.8, 0, 0.10 + 0.06 * Math.sin(t * 3 + sd), '255,120,20');
g.restore();
const bx = f.out.x, by = f.out.y + WALL + 4;
g.save(); g.globalCompositeOperation = 'lighter';
soft(g, bx, by + 6, rv.half * 2.4, rv.half * 1.1, 0, 0.12 + 0.06 * Math.sin(t * 2.2 + sd), '255,110,25');
g.restore();
for (let i = 0; i < Math.round(14 * qk()) + 3; i++) {
const u = (t * (0.35 + hs(sd, 8400 + i) * 0.3) + hs(sd, 8500 + i)) % 1;
const x = bx + (hs(sd, 8600 + i) - 0.5) * rv.half * 2.2 + Math.sin(t + i) * 4 + u * (hs(sd, 8700 + i) - 0.5) * 30;
const y = by - u * (34 + hs(sd, 8800 + i) * 30);
const rr = 5 + u * (14 + hs(sd, 8900 + i) * 10), a = 0.30 * (1 - u) * smooth(0, 0.15, u);
soft(g, x, y, rr, rr * 0.8, 0, a, '215,208,200');
}
g.fillStyle = 'rgba(255,245,230,.7)';
for (let i = 0; i < 8; i++) {
const u = (t * 1.1 + hs(sd, 9000 + i)) % 1;
g.globalAlpha = 0.7 * (1 - u);
g.beginPath();
g.ellipse(bx + (hs(sd, 9100 + i) - 0.5) * rv.half * 1.6, by + 2 - u * 8, 1.5 + u * 3, 1 + u * 1.5, 0, 0, TAU);
g.fill();
}
g.globalAlpha = 1;
}
function groundAnim(g, isl, p, cx, cy, box) {
const t = time(), q = qk();
const tile = { x0: p.tx0, y0: p.ty0, x1: p.tx1, y1: p.ty1 };
const hit = bb => bb.x1 > tile.x0 - 20 && bb.x0 < tile.x1 + 20 && bb.y1 > tile.y0 - 20 && bb.y0 < tile.y1 + 20;
g.save();
g.beginPath(); g.rect(box[0], box[1], box[2], box[3]); g.clip();
g.translate(cx, cy);
if (p.lava) {
for (const rv of lavasOf(isl)) {
const G = geoOf(rv);
if (hit(G.bb)) {
g.save(); shorePath(g, isl, 0, 0, 1); g.clip();
drawFlow(g, rv, t, tile);
if (rv.pool) drawPool(g, rv.pool, t, tile);
g.restore();
}
const f = fallOf(isl, rv);
if (f && hit(f.bb)) drawFall(g, rv, f, t);
}
}
if (p.heat) {
for (const f of fissuresOf(isl)) {
if (!hit(f.bb)) continue;
const a = 0.07 + 0.09 * (0.5 + 0.5 * Math.sin(t * 1.4 + f.seed));
g.save(); g.globalCompositeOperation = 'lighter';
g.strokeStyle = 'rgba(255,130,35,' + a.toFixed(3) + ')'; g.lineWidth = 3.5; g.lineCap = 'round';
g.beginPath(); f.pts.forEach((q2, i) => i ? g.lineTo(q2.x, q2.y) : g.moveTo(q2.x, q2.y)); g.stroke();
const u = (t * 0.28 + hs(f.seed, 1)) % 1, q2 = f.pts[hs(f.seed, 2) * f.pts.length | 0];
g.fillStyle = 'rgba(255,190,90,' + ((1 - u) * 0.6).toFixed(3) + ')';
g.fillRect(q2.x + Math.sin(t * 2 + f.seed) * 5 * u - 1, q2.y - u * 30 - 1, 2, 2);
g.restore();
}
const tsd = (p.tx0 * 13.7 + p.ty0 * 7.1) | 0;
const ne = Math.round(3 * q) + 1;
for (let i = 0; i < ne; i++) {
const u = (t * (0.18 + hs(tsd, i + 200) * 0.22) + hs(tsd, i + 240)) % 1;
const x = p.tx0 + hs(tsd, i + 280) * p.tw + Math.sin(t * 1.5 + i * 2) * 7 * u;
const y = p.ty0 + p.th * (0.3 + hs(tsd, i + 320) * 0.7) - u * p.th * 0.55;
const a = (1 - u) * (0.25 + 0.35 * Math.abs(Math.sin(t * 7 + i * 3)));
if (a < 0.05) continue;
g.fillStyle = 'rgba(255,180,80,' + a.toFixed(3) + ')';
g.fillRect(x - 1, y - 1, 2, 2);
}
}
const asd = (p.tx0 * 7.3 + p.ty0 * 11.9) | 0;
const na = Math.round(5 * q) + 2;
for (let i = 0; i < na; i++) {
const x = p.tx0 + hs(asd, i + 1) * p.tw + Math.sin(t * 0.4 + i * 2) * 10;
const y = p.ty0 + ((hs(asd, i + 50) * p.th + t * (9 + hs(asd, i + 90) * 7)) % p.th);
g.fillStyle = 'rgba(190,180,178,' + (0.14 + 0.14 * hs(asd, i + 130)).toFixed(3) + ')';
g.fillRect(x, y, 1.6, 1.6);
}
g.restore();
}
function snapRect(g, x0, y0, x1, y1) {
const m = g.getTransform ? g.getTransform() : null;
if (!m || m.b || m.c || !m.a || !m.d) return [x0, y0, x1, y1];
const sx = v => (Math.round(v * m.a + m.e) - m.e) / m.a;
const sy = v => (Math.round(v * m.d + m.f) - m.f) / m.d;
return [sx(x0), sy(y0), sx(x1), sy(y1)];
}

/* ---------- коллизии игрока (тонкая доводка поверх ядра) ---------- */
const PLAYER_R = 12;
const ellipseHit = (x, y, cx, cy, rx, ry) => {
const nx = (x - cx) / rx, ny = (y - cy) / ry, d = Math.hypot(nx, ny);
if (d >= 1) return null;
if (d < 0.001) return { x: cx, y: cy + ry };
return { x: cx + nx / d * rx, y: cy + ny / d * ry };
};
const moundW = p => (p.w || 60) * 1.05;
/* размеры совпадают с cr/sy пропов — ядро и игрок чувствуют одно и то же */
const SOLID = {
volcano_peak: (x, y, p, pl) => ((pl.z || 0) > p.h * 0.6 ? null : coneCollide(x, y, PLAYER_R, p, p.ox, p.oy)),
volcano_obsidian: (x, y, p, pl) => ((pl.z || 0) > p.h * 0.8 ? null : ellipseHit(x, y, p.ox, p.oy, p.cr + PLAYER_R * 0.6, p.cr * p.sy + PLAYER_R * 0.4)),
volcano_basalt: (x, y, p, pl) => ((pl.z || 0) > p.h * 0.8 ? null : ellipseHit(x, y, p.ox, p.oy, p.cr + PLAYER_R * 0.6, p.cr * p.sy + PLAYER_R * 0.4)),
volcano_rock: (x, y, p) => ellipseHit(x, y, p.ox, p.oy - p.r * 0.15, p.cr + PLAYER_R * 0.6, p.cr * p.sy + PLAYER_R * 0.4),
volcano_dead: (x, y, p) => {
let rx = x, ry = y;
const dw = moundW(p);
const mh = ellipseHit(rx, ry, p.ox, p.oy - dw * 0.03, dw * 0.46 + PLAYER_R * 0.7, dw * 0.14 + PLAYER_R * 0.45);
if (mh) { rx = mh.x; ry = mh.y; }
const zr = (p.cr || 5) + 2, dx = rx - p.ox, dy = (ry - p.oy) / 0.62, d = Math.hypot(dx, dy), minD = zr + PLAYER_R;
if (d < minD) {
const nx = d > 0.001 ? dx / d : 1, ny = d > 0.001 ? dy / d : 0, push = minD - d;
rx += nx * push; ry += ny * push * 0.62;
}
return (rx !== x || ry !== y) ? { x: rx, y: ry } : null;
}
};
function lavaPush(isl, x, y) {
let moved = false;
for (const rv of lavasOf(isl)) {
const G = geoOf(rv);
if (x < G.bb.x0 - 20 || x > G.bb.x1 + 20 || y < G.bb.y0 - 20 || y > G.bb.y1 + 20) continue;
if (rv.pool) {
const P = rv.pool, rx = P.rx * 0.95 + PLAYER_R * 0.5, ry = P.ry * 0.95 + PLAYER_R * 0.4;
const nx = (x - P.x) / rx, ny = (y - P.y) / ry, d = Math.hypot(nx, ny);
if (d < 1) {
if (d < 0.001) { y = P.y + ry; } else { x = P.x + nx / d * rx; y = P.y + ny / d * ry; }
moved = true;
}
}
let best = 1e9, bx = 0, by = 0, bw = 0, nnx = 0, nny = 1;
for (let i = 0; i < G.pts.length - 1; i++) {
const a = G.pts[i], b = G.pts[i + 1], abx = b.x - a.x, aby = b.y - a.y, L2 = abx * abx + aby * aby || 1;
const tt = clamp(((x - a.x) * abx + (y - a.y) * aby) / L2, 0, 1);
const px = a.x + abx * tt, py = a.y + aby * tt, d = Math.hypot(x - px, y - py);
if (d < best) {
best = d; bx = px; by = py; bw = G.wid[i] + (G.wid[i + 1] - G.wid[i]) * tt;
const L = Math.sqrt(L2); nnx = -aby / L; nny = abx / L;
}
}
const min = bw * 0.92 + PLAYER_R * 0.55;
if (best < min) {
let dx = x - bx, dy = y - by, d = Math.hypot(dx, dy);
if (d < 0.001) { dx = nnx; dy = nny; d = 1; }
x = bx + dx / d * min; y = by + dy / d * min;
moved = true;
}
}
return moved ? { x, y } : null;
}
function pushOut(isl, pl) {
let x = pl.x - isl.x, y = pl.y - isl.y, moved = false;
if (Math.abs(x) > isl.r * 1.4 || Math.abs(y) > isl.r * 1.4) return;
const props = isl._props || [];
for (let pass = 0; pass < 3; pass++) {
for (const p of props) {
const f = SOLID[p.kind];
if (!f || Math.abs(x - p.ox) > p.reach || Math.abs(y - p.oy) > p.reach) continue;
const hit = f(x, y, p, pl);
if (hit) { x = hit.x; y = hit.y; moved = true; }
}
const L = lavaPush(isl, x, y);
if (L) { x = L.x; y = L.y; moved = true; }
}
if (moved) { pl.x = isl.x + x; pl.y = isl.y + y; }
}
function drawGroundTile(g, p, X, Y) {
const isl = p.isl; if (!isl) return;
const pl = me(); if (pl) pushOut(isl, pl);
const T = terrainOf(isl), cx = X - p.ox, cy = Y - p.oy;
const [x0, y0, x1, y1] = snapRect(g, cx + p.tx0, cy + p.ty0, cx + p.tx1, cy + p.ty1);
const w = x1 - x0, h = y1 - y0;
if (w <= 0 || h <= 0) return;
g.drawImage(T.cn, (x0 - cx + T.ext) * T.k, (y0 - cy + T.ext) * T.k, w * T.k, h * T.k, x0, y0, w, h);
groundAnim(g, isl, p, cx, cy, [x0, y0, w, h]);
}

/* ============================================================
ВУЛКАН · спрайт
============================================================ */
function paintCone(g, p, S) {
const sd = p.seed, r = p.r, h = p.h, N = 52;
const surf = surfaceFn(sd, p.cones || 3, p.outlets || []), V = [];
for (let j = 0; j <= N; j++) {
V[j] = [];
for (let i = 0; i <= N; i++) {
const u = (i + (hs(sd, i * 71 + j) - 0.5) * 0.6) / N * 2 - 1, v = (j + (hs(sd, i + j * 89) - 0.5) * 0.6) / N * 2 - 1;
const s = surf(u, v);
V[j][i] = [u * r * MW, v * r * MD, s[0] * h, s[1], s[2]];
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
const lv = (a[3] + b[3] + c[3]) / 3, core = (a[4] + b[4] + c[4]) / 3;
let rgb;
if (lv > 0.5) {
const cn = noise(sd + 41, cu / r * 30, cv / r * 30);
if (cn > 0.62) rgb = lerp3([40, 15, 9], [84, 30, 16], lit);
else rgb = lerp3([188, 48, 8], [255, 150, 40], clamp(core * 0.75 + lit * 0.25, 0, 1));
if (cn > 0.58 && cn <= 0.62) rgb = lerp3(rgb, [255, 190, 80], 0.6);
if (core > 0.85) rgb = lerp3(rgb, [255, 220, 120], (core - 0.85) / 0.15 * 0.7);
} else {
const TU = (hs(sd, 1) - 0.5) * 0.14, TV = -0.06;
const dc = Math.hypot(cu / (r * MW) - TU, cv / (r * MD) - TV);
const patch = noise(sd + 13, cu / r * 7, cv / r * 16) * 0.6 + noise(sd + 17, cu / r * 17, cv / r * 30) * 0.4;
if (dc < 0.30 && zm > 0.55) {
const hot = clamp(1 - dc / 0.30, 0, 1);
rgb = lerp3([42, 18, 14], [255, 130, 45], clamp(hot * 0.8 * (0.35 + lit * 0.65), 0, 1));
} else {
const rock = nz < 0.62 && patch + (0.62 - nz) * 0.4 > 0.62 && zm > 0.08;
rgb = rock ? lerp3([24, 16, 18], [104, 84, 86], lit) : lerp3([38, 29, 32], [156, 132, 126], Math.pow(lit, 0.9));
if (zm > 0.55 && patch > 0.60) rgb = lerp3(rgb, [224, 100, 40], clamp((zm - 0.55) / 0.45, 0, 1) * 0.55 * lit);
}
if (zm < 0.1) rgb = lerp3([36, 29, 32], rgb, zm / 0.1);
}
const col = 'rgb(' + rgb.map(v => Math.round(v)).join(',') + ')';
g.fillStyle = g.strokeStyle = col; g.lineWidth = 0.7;
g.beginPath();
[a, b, c].forEach((pt, i) => { const x = ox + pt[0] * S, y = oy + (pt[1] - pt[2]) * S; i ? g.lineTo(x, y) : g.moveTo(x, y); });
g.closePath(); g.fill(); g.stroke();
};
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
const a = V[j][i], b = V[j][i + 1], c = V[j + 1][i + 1], d = V[j + 1][i];
if ((i + j) % 2) { tri(a, b, d); tri(b, c, d); } else { tri(a, b, c); tri(a, c, d); }
}
const c = p.crater;
if (c) soft(g, ox + c.dx * S, oy + c.dy * S, c.rx * 1.8 * S, c.ry * 1.8 * S, 0, 0.26, '255,110,20');
}
function paintVent(g, x, y, half, sd) {
const path = pts => { g.beginPath(); pts.forEach(([u, v], i) => { const px = x + u * half, py = y + v * half; i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.closePath(); };
const poly = (pts, col) => { g.fillStyle = col; path(pts); g.fill(); };
const j = i => (hs(sd, i + 90) - 0.5) * 0.16;
soft(g, x, y - half * 0.2, half * 2.2, half * 1.4, 0, 0.30, '255,110,25');
const hot = g.createLinearGradient(0, y - half, 0, y + half * 0.5);
hot.addColorStop(0, 'rgba(255,210,80,1)'); hot.addColorStop(0.5, 'rgba(255,120,20,.95)'); hot.addColorStop(1, 'rgba(200,60,10,0)');
poly([[-1.1, 0.45], [-1.02, -0.28], [-0.55, -0.66 + j(6)], [-0.1, -0.95 + j(7)], [0.42, -0.7 + j(8)], [1.05, -0.3], [1.1, 0.45]], hot);
poly([[-1.6, 0.12], [-1.28, -0.6 + j(1)], [-0.7, -0.82 + j(2)], [-0.18, -1.34 + j(3)], [-0.1, -0.98 + j(7)], [-0.55, -0.64 + j(6)], [-1.02, -0.26], [-1.08, 0.12]], '#241a1c');
poly([[1.6, 0.12], [0.94, -0.88 + j(5)], [0.34, -1.02 + j(4)], [-0.18, -1.34 + j(3)], [-0.1, -0.98 + j(7)], [0.42, -0.68 + j(8)], [1.05, -0.3], [1.08, 0.12]], '#1a1214');
poly([[-1.28, -0.58 + j(1)], [-0.7, -0.84 + j(2)], [-0.18, -1.4 + j(3)], [0.34, -1.06 + j(4)], [0.96, -0.9 + j(5)], [0.32, -0.9], [-0.14, -1.14], [-0.62, -0.68]], '#3a3236');
g.fillStyle = 'rgba(255,190,90,.9)';
for (let i = 0; i < 4; i++) g.fillRect(x + (hs(sd, i + 130) - 0.5) * half * 1.6, y - half * 0.3 + (hs(sd, i + 140) - 0.5) * half * 0.5, 2, 2);
}
function cutRivers(g, cuts, X, Y, size) {
for (const c of cuts) {
if (!c || c.length < 3) continue;
g.beginPath(); g.rect(X - size, Y - size, size * 2, size * 2);
c.forEach(([x, y], i) => (i ? g.lineTo(X + x, Y + y) : g.moveTo(X + x, Y + y)));
g.closePath(); g.clip('evenodd');
}
}

/* ============================================================
МЁРТВОЕ ДЕРЕВО · пепел
============================================================ */
function paintDead(c, v) {
const rnd = i => hs(v * 7.3 + 1, i);
c.lineCap = 'round';
const lean = (rnd(1) - 0.5) * 24;
c.strokeStyle = '#241a1e'; c.lineWidth = 13;
c.beginPath(); c.moveTo(100, 312); c.quadraticCurveTo(100 + lean * 0.4, 200, 100 + lean, 70); c.stroke();
c.strokeStyle = '#3a2a2c'; c.lineWidth = 4;
c.beginPath(); c.moveTo(96, 312); c.quadraticCurveTo(96 + lean * 0.4, 200, 96 + lean, 74); c.stroke();
const branch = (x, y, a, len, w, d) => {
const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
c.strokeStyle = d > 2 ? '#241a1e' : '#1c1418'; c.lineWidth = Math.max(1, w);
c.beginPath(); c.moveTo(x, y);
c.quadraticCurveTo((x + ex) / 2 + (rnd(d * 9 + len) - 0.5) * 10, (y + ey) / 2, ex, ey); c.stroke();
if (d > 0 && w > 2) {
branch(ex, ey, a - 0.4 - rnd(d * 3) * 0.5, len * 0.66, w * 0.62, d - 1);
branch(ex, ey, a + 0.35 + rnd(d * 5) * 0.5, len * 0.6, w * 0.58, d - 1);
if (rnd(d * 7) > 0.6) branch(ex, ey, a + (rnd(d * 11) - 0.5) * 0.3, len * 0.5, w * 0.5, d - 1);
}
};
for (let i = 0; i < 5; i++) {
const t = i / 4, y = 210 - t * 130, x = 100 + lean * (1 - t * 0.9), side = i % 2 ? 1 : -1;
branch(x, y, -Math.PI / 2 + side * (0.7 + rnd(i + 2) * 0.5), 34 + rnd(i + 9) * 30 * (1 - t * 0.4), 6 - t * 2, 2);
}
branch(100 + lean, 70, -Math.PI / 2 + (rnd(3) - 0.5) * 0.4, 30, 5, 2);
c.strokeStyle = 'rgba(255,120,30,.55)'; c.lineWidth = 1.4;
for (let i = 0; i < 3; i++) {
const y = 250 - i * 60 - rnd(i + 20) * 30, x = 100 + lean * (1 - (312 - y) / 242 * 0.9);
c.beginPath(); c.moveTo(x - 3, y); c.lineTo(x + 2, y - 9); c.stroke();
}
}
function deadShadow(v) {
return sprite('volcano|deadShadow|' + v, 75, 120, c => {
const full = document.createElement('canvas'); full.width = 200; full.height = 320;
const f = full.getContext('2d'); paintDead(f, v);
f.globalCompositeOperation = 'source-in'; f.fillStyle = 'rgb(8,4,6)'; f.fillRect(0, 0, 200, 320);
c.drawImage(full, 0, 0, 75, 120);
});
}
function ashLobe(c, x, y, rx, ry, rgb, a, core) {
c.save(); c.translate(x, y); c.scale(rx, ry);
const gr = c.createRadialGradient(0, 0, 0, 0, 0, 1);
gr.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
gr.addColorStop(core, 'rgba(' + rgb + ',' + (a * 0.82).toFixed(3) + ')');
gr.addColorStop(1, 'rgba(' + rgb + ',0)');
c.fillStyle = gr; c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill(); c.restore();
}
function paintMound(c, v) {
const rnd = i => hs(v + 4.1, i);
const wind = v % 2 ? 1 : -1;
ashLobe(c, 110 + wind * 6, 66, 104, 20, '18,13,16', 0.40, 0.45);
ashLobe(c, 110, 60, 92, 24, '44,37,42', 0.85, 0.40);
ashLobe(c, 110 + wind * 10, 64, 98, 20, GROUND_RGB, 0.95, 0.55);
ashLobe(c, 96 - wind * 8, 52, 50, 15, '66,58,64', 0.45, 0.30);
ashLobe(c, 128 + wind * 6, 56, 40, 12, '58,50,56', 0.42, 0.30);
for (let i = 0; i < 30; i++) {
const a = rnd(i) * TAU, d = Math.sqrt(rnd(i + 40));
const x = 110 + Math.cos(a) * 96 * d, y = 60 + Math.sin(a) * 22 * d;
const al = (1 - d) * 0.45;
c.fillStyle = i % 3 ? 'rgba(70,62,68,' + al.toFixed(3) + ')' : 'rgba(24,18,21,' + al.toFixed(3) + ')';
c.fillRect(x, y, 1.6, 1.2);
}
c.fillStyle = 'rgba(255,140,50,.55)';
for (let i = 0; i < 2; i++) c.fillRect(80 + rnd(i + 70) * 60, 54 + rnd(i + 80) * 8, 1.6, 1.6);
}
function drawMound(g, p, X, Y) {
const v = (p.seed | 0) % 6, dw = moundW(p);
const img = sprite('volcano|mound|' + v, 220, 90, c => paintMound(c, v));
g.drawImage(img, X - dw / 2, Y - dw * 62 / 220, dw, dw * 90 / 220);
}

/* ============================================================
ОБСИДИАН · КОЛОННЫ · КАМНИ · СЕРА
============================================================ */
function paintObsidian(c, v) {
const cr = [[-6, 330, 26], [-48, 220, 20], [40, 255, 22], [-74, 130, 15], [68, 150, 16], [-26, 160, 17], [22, 110, 15]];
cr.forEach(([dx, hh, w], i) => {
const x = 150 + dx, y = 360 + (i > 4 ? 14 : i > 2 ? 7 : 0), H = hh * (0.82 + hs(v, i) * 0.3), lean = dx * 0.2 + (hs(v, i + 20) - 0.5) * 12;
const tx = x + lean, ty = y - H, sh = ty + w * 1.4;
const face = (pts, a, b) => {
const g = c.createLinearGradient(0, ty, 0, y); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g;
c.beginPath(); pts.forEach(([px, py], k) => (k ? c.lineTo(px, py) : c.moveTo(px, py))); c.closePath(); c.fill();
};
face([[x - w, y - 6], [x - w * 0.75 + lean, sh], [tx, ty], [x - w * 0.15 + lean, sh + 9], [x - w * 0.2, y + 4]], 'rgba(58,46,74,.97)', 'rgba(16,10,18,.95)');
face([[x - w * 0.2, y + 4], [x - w * 0.15 + lean, sh + 9], [tx, ty], [x + w * 0.45 + lean, sh + 5], [x + w * 0.5, y + 2]], 'rgba(36,26,48,.96)', 'rgba(10,6,12,.96)');
face([[x + w * 0.5, y + 2], [x + w * 0.45 + lean, sh + 5], [tx, ty], [x + w * 0.8 + lean, sh + 2], [x + w, y - 6]], 'rgba(120,60,40,.9)', 'rgba(40,16,12,.95)');
c.strokeStyle = 'rgba(190,160,230,.5)'; c.lineWidth = 1.6;
c.beginPath(); c.moveTo(x - w * 0.2, y + 2); c.lineTo(x - w * 0.15 + lean, sh + 9); c.lineTo(tx, ty); c.lineTo(x - w * 0.75 + lean, sh); c.stroke();
c.strokeStyle = 'rgba(255,140,60,.45)'; c.lineWidth = 1.2;
c.beginPath(); c.moveTo(x + w * 0.5, y + 2); c.lineTo(x + w * 0.45 + lean, sh + 5); c.lineTo(tx, ty); c.stroke();
c.strokeStyle = 'rgba(150,120,200,.25)'; c.lineWidth = 1;
for (let k = 0; k < 3; k++) {
const py = y - H * (0.2 + k * 0.2), px = x + lean * (y - py) / H;
c.beginPath(); c.moveTo(px - w * 0.5, py); c.lineTo(px + w * 0.1, py - 12 - hs(v, i * 5 + k) * 14); c.stroke();
}
});
}
function paintBasalt(c, v) {
const cols = [[-98, 90, 22], [-70, 150, 30], [88, 130, 26], [52, 200, 30], [-30, 230, 34], [10, 290, 36]];
cols.forEach(([dx, H, w], ci) => {
const x = 150 + dx, y = 330 + (ci % 2 ? 8 : 0), top = y - H * (0.85 + hs(v, ci) * 0.3);
const hex = [];
for (let j = 0; j < 6; j++) { const a = j / 6 * TAU + 0.3; hex.push([x + Math.cos(a) * w * 0.62, top + Math.sin(a) * w * 0.30]); }
for (let j = 0; j < 3; j++) {
const a = hex[j], b = hex[j + 1];
const lit = clamp(0.25 + j * 0.22 + (hs(v, ci * 5 + j) - 0.5) * 0.2, 0, 1);
c.fillStyle = mix([18, 13, 16], [74, 62, 68], lit);
c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(b[0], y); c.lineTo(a[0], y); c.closePath(); c.fill();
c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1;
c.beginPath(); c.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 4); c.lineTo((a[0] + b[0]) / 2 + (hs(v, ci + j) - 0.5) * 4, y - 4); c.stroke();
}
c.fillStyle = '#4a4046';
c.beginPath(); hex.forEach(([px, py], j) => j ? c.lineTo(px, py) : c.moveTo(px, py)); c.closePath(); c.fill();
c.strokeStyle = 'rgba(160,140,150,.25)'; c.lineWidth = 1.2; c.stroke();
c.strokeStyle = '#241d22'; c.lineWidth = 1;
c.beginPath(); c.moveTo(hex[0][0], hex[0][1]); c.lineTo(x, top); c.lineTo(hex[3][0], hex[3][1]); c.stroke();
if (ci === 5) {
c.strokeStyle = 'rgba(255,120,30,.6)'; c.lineWidth = 1.4;
c.beginPath(); c.moveTo(x - 4, top + 20); c.lineTo(x + 2, top + 42); c.lineTo(x - 2, top + 60); c.stroke();
}
});
}
function paintRock(c, v) {
const r = 24, h = r * 0.7, sd = v * 13.7 + 1.1, n = 9, pts = [], X = 50, Y = 48;
soft(c, X + r * 0.25, Y + 2, r * 1.15, r * 0.42, 0, 0.3, SHADOW);
for (let i = 0; i < n; i++) {
const a = i / n * TAU, j = 0.82 + hs(sd, i + 3) * 0.36;
pts.push([X + Math.cos(a) * r * j, Y - h * 0.30 + Math.sin(a) * h * 0.62 * j]);
}
const cx = X - r * 0.15, cy = Y - h * 0.62;
for (let i = 0; i < n; i++) {
const a = pts[i], b = pts[(i + 1) % n], m = (i + 0.5) / n * TAU;
const lit = clamp(0.5 - Math.cos(m) * 0.35 - Math.sin(m) * 0.45 + (hs(sd, i + 20) - 0.5) * 0.25, 0, 1);
const ash = Math.sin(m) < -0.25;
c.fillStyle = c.strokeStyle = ash ? mix([52, 45, 50], [104, 95, 101], lit) : mix([20, 14, 16], [96, 80, 84], lit);
c.lineWidth = 0.6;
c.beginPath(); c.moveTo(cx, cy); c.lineTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.closePath(); c.fill(); c.stroke();
}
c.strokeStyle = 'rgba(255,120,30,.75)'; c.lineWidth = 1.3; c.lineCap = 'round';
c.beginPath(); c.moveTo(X - r * 0.4, Y - h * 0.1); c.lineTo(X - r * 0.1, Y - h * 0.4); c.lineTo(X + r * 0.3, Y - h * 0.2); c.stroke();
soft(c, X - r * 0.1, Y - h * 0.3, 6, 4, 0, 0.4, '255,120,30');
if (v % 3 === 0) {
c.fillStyle = 'rgba(232,200,50,.55)';
for (let i = 0; i < 4; i++) c.fillRect(X + (hs(sd, i + 40) - 0.5) * r, Y - h * 0.5 + (hs(sd, i + 50) - 0.5) * h * 0.5, 1.6, 1.6);
}
}
function paintSulfur(c, v) {
const sd = v * 5.1 + 3;
soft(c, 45, 52, 24, 10, 0, 0.30, '232,200,50');
c.fillStyle = '#1a1418'; c.beginPath(); c.ellipse(45, 58, 22, 7, 0, 0, TAU); c.fill();
for (let i = 0; i < 6; i++) {
const x = 45 + (hs(sd, i) - 0.5) * 30, hh = 14 + hs(sd, i + 10) * 18, w = 5 + hs(sd, i + 20) * 4, lean = (hs(sd, i + 30) - 0.5) * 8;
c.fillStyle = ['#e8c832', '#f5e06a', '#c9a81f'][i % 3];
c.beginPath(); c.moveTo(x - w / 2, 58); c.lineTo(x + lean, 58 - hh); c.lineTo(x + w / 2, 58); c.closePath(); c.fill();
c.strokeStyle = 'rgba(255,243,176,.7)'; c.lineWidth = 1;
c.beginPath(); c.moveTo(x - w / 2 + 1, 57); c.lineTo(x + lean, 58 - hh + 1); c.stroke();
}
}

/* ============================================================
ПРОПЫ · отрисовка
============================================================ */
function peakBase(g, p, X, Y) {
soft(g, X, Y + 2, p.r * 1.25, p.r * 0.48, 0, 0.25, '10,5,6');
soft(g, X, Y + 2, p.r * 1.4, p.r * 0.55, 0, 0.06, '255,90,20');
}
function peakTop(g, p, X, Y) {
const r = p.r, h = p.h, S = Q() === 2 ? 1.6 : Q() === 1 ? 1.2 : 0.9;
const W = r * MW * 2.1 * S, H = (h * 1.12 + r * MD * 1.1) * S;
const img = sprite('volcano|c|' + p.seed + '|' + Math.round(r) + '|' + Math.round(h) + '|' + S, W, H,
c => paintCone(c, p, S), true);
g.save(); cutRivers(g, p.cuts || [], X, Y, r * 4);
g.drawImage(img, X - img.width / S / 2, Y - h * 1.12, img.width / S, img.height / S);
g.restore();
for (const m of p.mouths || []) paintVent(g, X + m.dx, Y + m.dy, m.half, p.seed);
const t = time(), c = p.crater;
if (!c) return;
const cx = X + c.dx, cy = Y + c.dy;
g.save(); g.globalCompositeOperation = 'lighter';
soft(g, cx, cy, c.rx * 1.9, c.ry * 1.9, 0, 0.10 + 0.05 * Math.sin(t * 1.7 + p.seed), '255,100,20');
g.restore();
g.save();
g.beginPath(); g.ellipse(cx, cy, c.rx * 0.8, c.ry * 0.8, 0, 0, TAU); g.clip();
const bub = c.bubbles && c.bubbles.length ? c.bubbles : [[0, 0]];
for (let i = 0; i < bub.length; i++) {
const u = (t * (0.4 + hs(p.seed, i + 21) * 0.6) + hs(p.seed, i + 25)) % 1;
lavaBubble(g, cx + bub[i][0], cy + bub[i][1], 3 + hs(p.seed, i + 37) * 5, u, p.seed, i + 40);
}
g.restore();
g.save(); g.globalCompositeOperation = 'lighter';
const ne = Math.round(8 * qk()) + 2;
for (let i = 0; i < ne; i++) {
const u = (t * (0.25 + hs(p.seed, i + 50) * 0.35) + hs(p.seed, i + 60)) % 1;
const x = cx + (hs(p.seed, i + 70) - 0.5) * c.rx * 1.6 + u * (hs(p.seed, i + 80) - 0.5) * 70 + Math.sin(t * 2 + i) * 4;
const y = cy - (u * 1.3 - u * u * 0.55) * h * 0.42;
const a = (1 - u) * (0.4 + 0.6 * Math.abs(Math.sin(t * 8 + i * 3)));
if (a < 0.06) continue;
g.fillStyle = 'rgba(255,200,100,' + a.toFixed(3) + ')';
g.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
}
g.restore();
const ns = Math.round(10 * qk()) + 2;
for (let i = 0; i < ns; i++) {
const u = (t * (0.09 + hs(p.seed, i + 90) * 0.05) + hs(p.seed, i + 100)) % 1;
const x = cx + Math.sin(u * 4 + i) * 8 + u * u * (p.windX || 0.6) * 70 + (hs(p.seed, i + 110) - 0.5) * c.rx;
const y = cy - 6 - u * h * 0.85;
const rr = 7 + u * (24 + hs(p.seed, i + 120) * 16);
const a = 0.26 * (1 - u) * smooth(0, 0.12, u);
if (i < 2) soft(g, x, y, rr, rr * 0.85, 0, a * 0.8, '255,120,40');
soft(g, x, y, rr, rr * 0.85, 0, a, '62,54,56');
}
}
function deadBase(g, p, X, Y) {
const h = p.h, trunk = p.trunk || Math.max(4, h * 0.06);
const tg = g.createLinearGradient(X - trunk, 0, X + trunk, 0);
tg.addColorStop(0, '#171013'); tg.addColorStop(0.5, '#241a1e'); tg.addColorStop(1, '#3a2a2c');
g.strokeStyle = tg; g.lineCap = 'butt'; g.lineWidth = trunk;
g.beginPath(); g.moveTo(X, Y);
g.quadraticCurveTo(X + (p.lean || 0) * h * 0.3, Y - h * 0.35, X + (p.lean || 0) * h * 0.8, Y - h * 0.62); g.stroke();
g.strokeStyle = 'rgba(255,120,30,.5)'; g.lineWidth = 1.3;
g.beginPath(); g.moveTo(X - trunk * 0.2, Y - 4); g.lineTo(X + trunk * 0.15, Y - 13); g.stroke();
drawMound(g, p, X, Y);
}
function deadTop(g, p, X, Y) {
const h = p.h, w = p.w, v = (p.seed | 0) % 6;
const img = sprite('volcano|dead|' + v, 300, 480, c => { c.scale(1.5, 1.5); paintDead(c, v); });
g.save();
g.translate(X, Y); g.transform(1, 0, -(p.lean || 0) * 0.6, 1, 0, 0);
g.drawImage(img, -w * 0.62, -h * 1.04, w * 1.24, h * 1.02);
g.restore();
const t = time(), a = Math.pow(Math.max(0, Math.sin(t * 1.2 + p.seed)), 12);
if (a > 0.06) {
const gx = X + (p.lean || 0) * h * 0.8, gy = Y - h * 0.86;
g.fillStyle = 'rgba(255,150,50,' + (a * 0.8).toFixed(3) + ')';
g.beginPath(); g.arc(gx, gy, 1.6 + a * 1.6, 0, TAU); g.fill();
}
}
function obsidianBase(g, p, X, Y) {
soft(g, X, Y, p.r * 1.7, p.r * 0.65, 0, 0.4, '10,6,12');
soft(g, X + p.r * 0.5, Y, p.r * 1.2, p.r * 0.45, 0, 0.07, '255,100,25');
}
function obsidianTop(g, p, X, Y) {
const v = (p.seed | 0) % 4, img = sprite('volcano|obsidian|' + v, 300, 400, c => paintObsidian(c, v));
const s = p.h / 330;
g.drawImage(img, X - 150 * s, Y - 366 * s, 300 * s, 400 * s);
const t = time(), a = Math.pow(Math.max(0, Math.sin(t * 1.5 + p.seed)), 12);
if (a > 0.05) {
glint(g, X - 6 * s, Y - p.h * 0.88, a, '225,205,255');
glint(g, X + 10 * s, Y - p.h * 0.5, a * 0.7, '255,140,60');
}
}
function basaltBase(g, p, X, Y) { soft(g, X, Y, p.r * 1.6, p.r * 0.6, 0, 0.35, SHADOW); }
function basaltTop(g, p, X, Y) {
const v = (p.seed | 0) % 4, img = sprite('volcano|basalt|' + v, 300, 360, c => paintBasalt(c, v));
const s = p.h / 300;
g.drawImage(img, X - 150 * s, Y - 338 * s, 300 * s, 360 * s);
const t = time(), a = Math.pow(Math.max(0, Math.sin(t * 1.1 + p.seed)), 10);
if (a > 0.06) {
g.fillStyle = 'rgba(255,140,50,' + (a * 0.7).toFixed(3) + ')';
g.beginPath(); g.arc(X + 10 * s, Y - p.h * 0.55, 1.5 + a * 1.5, 0, TAU); g.fill();
}
}
function rockBase(g, p, X, Y) {
const v = (p.seed | 0) % 8, s = p.r / 24;
g.drawImage(sprite('volcano|rock|' + v, 100, 70, c => paintRock(c, v)), X - 50 * s, Y - 48 * s, 100 * s, 70 * s);
}
function sulfurBase(g, p, X, Y) {
const v = (p.seed | 0) % 6, s = p.r / 18;
const t = time(), a = 0.10 + 0.06 * Math.sin(t * 2 + p.seed);
soft(g, X, Y - 6 * s, p.r * 1.6, p.r * 0.8, 0, a, '232,200,50');
g.drawImage(sprite('volcano|sulfur|' + v, 90, 70, c => paintSulfur(c, v)), X - 45 * s, Y - 58 * s, 90 * s, 70 * s);
}

/* ============================================================
БИОМ
============================================================ */
const DEF = {
id: ID, n: 'Лавовый остров', ic: '🌋',
bias: { stone: 14, glass: 10, can: 8, rope: 6, cloth: 5, wood: 4, w_hat_cap: 3, w_top_hoodie: 3, w_shoes_boots: 4 },
fauna: ['crab', 'gull'],
flora: {
leaf: '#6b4a3a', deep: '#2b1a16', lit: '#a86a4a', trunk: TRUNK,
accent: '#ff8c1a', accent2: '#ffd23f', ground: '#241d20', soil: '#171216',
stone: '#4a4048', stone2: '#241d22', shadow: SHADOW, canopy: 'pine', moss: 0
},
pal: ['#171216', '#3a2620', '#ff6a00', '#ffd23f'],
shore: ['#171216', 0.94],
ground: ['#241d20', '#1b1518', '#0f0b0e'],
patch: ['rgba(255,120,40,.10)', 'rgba(150,130,140,.12)'],
shoal: ['rgba(255,140,60,.16)', 'rgba(200,90,40,.08)', 'rgba(26,120,153,0)'],
veg: { tree: 'tree', clusters: 0, trees: [0, 0], bushes: 0, palms: 0, rocks: 0 },
decorate(ctx) {
const isl = ctx.isl, sd = isl.seed, r = isl.r, k = r * SQUASH, m = mirror(isl);
const lavas = lavasOf(isl), scale = (r / 1150) * (r / 1150), area = 14 * scale;
const items = [];
const add = (kind, x, y, o) => items.push(Object.assign({ kind, ox: x, oy: y, seed: hs(sd, items.length * 2.9 + 7) * 997, cr: 0, sy: 0.6 }, o));
const inside = (x, y, d) => depth(isl, x, y) < d;
const clear = (x, y) => !nearLava(isl, x, y, 24);
const scatter = (n, salt, d0, d1, fn) => {
for (let i = 0; i < n; i++) {
const kk = salt + i * 5, a = hs(sd, kk) * TAU, d = Math.sqrt(d0 * d0 + (d1 * d1 - d0 * d0) * hs(sd, kk + 1)), cr = coast(isl, a) * d;
fn(Math.cos(a) * cr, Math.sin(a) * cr * SQUASH, kk + 2);
}
};
conesOf(isl).forEach(mt => {
const TU = (hs(mt.seed, 1) - 0.5) * 0.14, TV = -0.06;
const mine = lavas.filter(rv => rv.source.seed === mt.seed);
const outlets = mine.map(rv => {
const mx = (rv.mouth.x - mt.x) / (mt.r * MW), my = (rv.mouth.y - mt.y) / (mt.r * MD);
return { ang: Math.atan2(my - TV, mx - TU), mx, my, w: Math.max(0.03, rv.half * 0.9 / (mt.r * MW)), seed: rv.seed };
});
const surf = surfaceFn(mt.seed, mt.cones, outlets);
const mouths = mine.map(rv => ({ dx: rv.mouth.x - mt.x, dy: rv.mouth.y - mt.y, half: rv.half }));
const bubbles = [];
for (let i = 0; i < 6; i++) {
const a = hs(mt.seed, i + 200) * TAU, dd = hs(mt.seed, i + 210) * 0.16;
const u = TU + Math.cos(a) * dd, v = TV + Math.sin(a) * dd * 0.8;
if (surf(u, v)[1] > 0.5) bubbles.push([u * mt.r * MW, v * mt.r * MD - ZP * mt.h]);
}
if (!bubbles.length) bubbles.push([TU * mt.r * MW, TV * mt.r * MD - ZP * mt.h]);
const crater = { dx: TU * mt.r * MW, dy: TV * mt.r * MD - ZP * mt.h, rx: 0.20 * mt.r * MW, ry: 0.20 * mt.r * MD, bubbles };
const cuts = lavas.map(rv => {
const G = geoOf(rv), left = [], right = [];
for (let i = 0; i < G.pts.length && G.len[i] < r * 0.6; i++) {
const p = G.pts[i], n = G.nrm[i], w = G.wid[i] + 5, y = Math.max(p.y, rv.mouth.y - 2);
if (p.y < rv.mouth.y - 16) continue;
left.push([p.x + n[0] * w - mt.x, Math.max(y + n[1] * w, rv.mouth.y - 2) - mt.y]);
right.push([p.x - n[0] * w - mt.x, Math.max(y - n[1] * w, rv.mouth.y - 2) - mt.y]);
}
return left.concat(right.reverse());
});
/* cr:0 — конус для ядра описан solid-прокси ниже, а не мелким овалом */
add('volcano_peak', mt.x, mt.y, {
big: true, r: mt.r, h: mt.h, cr: 0, sy: 0.5, cones: mt.cones, seed: mt.seed,
cuts, mouths, outlets, crater, windX: (hs(sd, 950) > 0.5 ? 1 : -1) * (0.5 + hs(sd, 951) * 0.6)
});
});
const treeH = t => clamp(r * 0.30, 200, 260) * (0.8 + t * 0.35);
const onCone = (x, y, pad) => items.some(p => p.kind === 'volcano_peak' && Math.hypot(p.ox - x, (p.oy - y) * 2) < p.r * 0.85 + pad);
const dead = (x, y, hh, o) => add('volcano_dead', x, y, Object.assign({ h: hh, w: hh * 0.42, trunk: hh * 0.06, cr: hh * 0.045, lean: (hs(sd, items.length + 4) - 0.5) * 0.06 }, o));
scatter(Math.round(3 * scale) + 2, 31000, 0.25, 0.8, (x, y, kk) => {
if (!inside(x, y, 0.82)) return;
const n = 4 + (hs(sd, kk + 1) * 4 | 0);
for (let j = 0; j < n; j++) {
const px = x + (hs(sd, kk + 10 + j * 3) - 0.5) * r * 0.2, py = y + (hs(sd, kk + 11 + j * 3) - 0.5) * r * 0.12;
if (!inside(px, py, 0.88) || onCone(px, py, 0)) continue;
dead(px, py, treeH(hs(sd, kk + 12 + j * 3)));
}
});
scatter(Math.round(area * 0.9) + 3, 30200, 0.16, 0.86, (x, y, kk) => {
if (!inside(x, y, 0.85) || !clear(x, y) || onCone(x, y, 10)) return;
dead(x, y, treeH(hs(sd, kk + 1)));
});
[[-0.44, 0.46, 7], [0.60, 0.30, 6], [-0.66, 0.20, 5], [0.30, -0.02, 4], [0.78, 0.06, 4], [-0.18, 0.64, 5]].forEach(([gx, gy, cnt], n) => {
for (let j = 0; j < cnt; j++) {
const s = 5000 + n * 40 + j;
const x = m * gx * r + (hs(sd, s) - 0.5) * r * 0.22, y = gy * k + (hs(sd, s + 400) - 0.5) * r * 0.14;
if (!inside(x, y, 0.9) || onCone(x, y, -r * 0.04)) continue;
dead(x, y, treeH(hs(sd, s + 800)));
}
});
[[-0.52, -0.06], [-0.04, -0.28], [0.36, 0.00], [0.72, 0.24], [-0.70, 0.32], [-0.24, 0.24], [0.52, 0.54], [-0.10, 0.76]].forEach(([gx, gy], i) => {
const x = m * gx * r + (hs(sd, 7500 + i) - 0.5) * r * 0.07, y = gy * k + (hs(sd, 7600 + i) - 0.5) * r * 0.04;
const rr = 18 + hs(sd, 7700 + i) * 16;
if (!inside(x, y, 0.86) || nearLava(isl, x, y, rr * 1.4)) return;
if (items.some(p => p.kind === 'volcano_peak' && coneCollide(x, y, rr, p, p.ox, p.oy))) return;
add('volcano_obsidian', x, y, { big: true, r: rr, h: rr * (3.2 + hs(sd, 7800 + i) * 1.4), cr: rr * 1.15, sy: 0.42 });
});
[[-0.34, 0.60], [0.44, 0.44], [-0.78, 0.02], [0.80, -0.10], [0.10, 0.36], [-0.46, -0.44]].forEach(([gx, gy], i) => {
const x = m * gx * r + (hs(sd, 7900 + i) - 0.5) * r * 0.08, y = gy * k + (hs(sd, 8000 + i) - 0.5) * r * 0.05;
const rr = 18 + hs(sd, 8100 + i) * 12;
if (!inside(x, y, 0.84) || nearLava(isl, x, y, rr * 1.5)) return;
if (items.some(p => p.kind === 'volcano_peak' && coneCollide(x, y, rr, p, p.ox, p.oy))) return;
if (items.some(p => p.kind === 'volcano_obsidian' && Math.hypot(p.ox - x, (p.oy - y) * 1.6) < p.r * 2 + rr)) return;
add('volcano_basalt', x, y, { big: true, r: rr, h: rr * (2.4 + hs(sd, 8200 + i) * 1.2), cr: rr * 1.15, sy: 0.45 });
});
for (const f of fissuresOf(isl)) {
for (let j = 0; j < 2; j++) {
const p = f.pts[hs(f.seed, j + 3) * f.pts.length | 0];
const x = p.x + (hs(f.seed, j + 5) - 0.5) * 26, y = p.y + (hs(f.seed, j + 7) - 0.5) * 16;
if (inside(x, y, 0.88) && clear(x, y)) add('volcano_sulfur', x, y, { r: 8 + hs(f.seed, j + 9) * 6, h: 14, cr: 0 });
}
}
for (const rv of lavas) {
const x = rv.mouth.x + (hs(rv.seed, 11) - 0.5) * rv.half * 4, y = rv.mouth.y + rv.half * 1.6;
if (inside(x, y, 0.88) && clear(x, y)) add('volcano_sulfur', x, y, { r: 9 + hs(rv.seed, 12) * 5, h: 14, cr: 0 });
}
scatter(Math.round(area * 2.0) + 3, 30600, 0.16, 0.86, (x, y, kk) => {
const cnt = 2 + (hs(sd, kk + 5) * 2 | 0);
for (let j = 0; j < cnt; j++) {
const px = x + (hs(sd, kk + j + 6) - 0.5) * 46, py = y + (hs(sd, kk + j + 9) - 0.5) * 30, rr = 5 + hs(sd, kk + j + 12) * 11;
if (inside(px, py, 0.85) && clear(px, py)) add('volcano_rock', px, py, { r: rr, h: rr * 0.7, cr: rr * 1.0, sy: 0.42 });
}
});
const tall = items.filter(p => p.kind === 'volcano_obsidian' || p.kind === 'volcano_basalt');
const peaks = items.filter(p => p.kind === 'volcano_peak'), trees = [];
const kept = items.filter(p => {
if (p.kind === 'volcano_peak' || p.kind === 'volcano_obsidian' || p.kind === 'volcano_basalt') return true;
if (tall.some(q => Math.hypot(q.ox - p.ox, (q.oy - p.oy) * 1.6) < q.r * 2 + 14)) return false;
if (peaks.some(q => coneCollide(p.ox, p.oy, 8, q, q.ox, q.oy))) return false;
if (lavas.some(rv => Math.hypot(rv.mouth.x - p.ox, rv.mouth.y - p.oy) < rv.half * 3)) return false;
if (p.kind !== 'volcano_dead') return !nearLava(isl, p.ox, p.oy, 18);
if (nearLava(isl, p.ox, p.oy, p.w * 0.3) || trees.some(q => Math.hypot(q.ox - p.ox, (q.oy - p.oy) * 1.5) < p.h * 0.24)) return false;
trees.push(p);
return true;
});
const FLAGS = {
volcano_peak: { ground: true, depth: true, top: true, drawBase: peakBase, drawTop: peakTop },
volcano_dead: { ground: true, depth: true, top: true, drawBase: deadBase, drawTop: deadTop },
volcano_obsidian: { ground: true, depth: true, top: true, drawBase: obsidianBase, drawTop: obsidianTop },
volcano_basalt: { ground: true, depth: true, top: true, drawBase: basaltBase, drawTop: basaltTop },
volcano_rock: { ground: true, depth: true, drawBase: rockBase },
volcano_sulfur: { ground: true, depth: true, drawBase: sulfurBase }
};
for (const p of kept) {
const { kind, ox, oy, ...o } = p;
if (kind === 'volcano_peak') o.reach = o.r * MW * 1.6 + o.h + 60;
else if (kind === 'volcano_dead') o.reach = o.w * 0.6 + 40;
else if (kind === 'volcano_obsidian') o.reach = o.cr * 1.4 + 40;
else if (kind === 'volcano_basalt') o.reach = o.cr * 1.4 + 40;
else if (kind === 'volcano_rock') o.reach = o.cr * 1.4 + 40;
else o.reach = (o.r || 10) + 20;
ctx.push(kind, ox, oy, Object.assign(o, FLAGS[kind]));
}
/* ============================================================
КОЛЛИЗИЯ ДЛЯ ЯДРА · невидимые solid-прокси (cr/sy).
Ядро (враги, снаряды, openSpot, unstickMobs) понимает только
эллипсы у пропов с cr>0 — выдаём им точную геометрию вулкана:
стек эллипсов по проекции конуса, цепочка вдоль русла лавы,
овалы озёр и пепельных кучек. Ничего не рисуют (drawBase пустой),
r:0 — не попадают в запечённые тени.
============================================================ */
const solid = (x, y, cr, sy, h, flat) => ctx.push('volcano_solid', x, y, {
ground: true, flat: !!flat, r: 0, cr, sy, h: h || 0, reach: cr + 60, drawBase() {}
});
for (const mt of conesOf(isl)) {
for (let l = 0; l < 6; l++) {
const t = l / 6 * 0.92;
const rp = mt.r * Math.max(0.12, 1 - Math.pow(t, 1 / 1.3));
const rx = rp * MW * 1.02;
solid(mt.x, mt.y - t * mt.h, rx, (rp * MD + 14) / rx, t * mt.h + 40);
}
}
for (const rv of lavas) {
const G = geoOf(rv);
for (let d = 30; d < G.total - 6; d += 26) {
const p = along(G, d, 0);
solid(p.x, p.y, widthAt(G, d) * 0.92, 0.85, 0, true);
}
if (rv.pool) solid(rv.pool.x, rv.pool.y, rv.pool.rx * 0.95, rv.pool.ry / rv.pool.rx, 0, true);
}
for (const p of kept) if (p.kind === 'volcano_dead') {
const dw = (p.w || 60) * 1.05;
solid(p.ox, p.oy - dw * 0.03, dw * 0.46, 0.30, 0, true);
}
},
decorateAfter(ctx) {
const isl = ctx.isl, props = ctx.props, push = ctx.push;
const junk = new Set(['boulder', 'mossStone', 'bush', 'tree', 'pine', 'palmTree', 'deadTree']);
for (let i = props.length - 1; i >= 0; i--) if (junk.has(props[i].kind)) props.splice(i, 1);
const ext = isl.r * 1.4, boxes = [], heatBoxes = [];
for (const rv of lavasOf(isl)) {
boxes.push(geoOf(rv).bb);
const f = fallOf(isl, rv); if (f) boxes.push(f.bb);
}
for (const f of fissuresOf(isl)) heatBoxes.push(f.bb);
for (const mt of conesOf(isl)) heatBoxes.push({ x0: mt.x - mt.r * 1.2, y0: mt.y - mt.r * 0.6 - mt.h * 0.2, x1: mt.x + mt.r * 1.2, y1: mt.y + mt.r * 0.6 });
const x0 = -ext, x1 = ext, y0 = -ext * 0.92, y1 = ext * 0.92;
const cols = Math.max(1, Math.ceil((x1 - x0) / 440)), rows = Math.max(1, Math.ceil((y1 - y0) / 280));
const tw = (x1 - x0) / cols, th = (y1 - y0) / rows;
for (let ry = 0; ry < rows; ry++) for (let cx = 0; cx < cols; cx++) {
const tx0 = x0 + cx * tw, ty0 = y0 + ry * th, tx1 = tx0 + tw, ty1 = ty0 + th;
let dmin = 1e9;
for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) dmin = Math.min(dmin, depth(isl, tx0 + tw * i / 8, ty0 + th * j / 8));
if (dmin > 1.08) continue;
const hit = b => b.x1 > tx0 - 20 && b.x0 < tx1 + 20 && b.y1 > ty0 - 20 && b.y0 < ty1 + 20;
const lava = boxes.some(hit);
const heat = lava || heatBoxes.some(hit);
push('volcano_ground', tx0 + tw / 2, ty0 + th / 2, {
flat: true, ground: true, cr: 0, r: 0, isl, tx0, ty0, tx1, ty1, tw, th, lava, heat,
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
return nearLava(isl, x, y, pad) || conesOf(isl).some(mt => coneCollide(x, y, pad, mt, mt.x, mt.y));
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
window.RaftVolcano = {
id: ID,
def: DEF,
flush() { terrainCache.clear(); coneCache.clear(); lavaCache.clear(); fissureCache.clear(); footCache.clear(); spriteCache.clear(); bigCache.clear(); },
list() {
const p = me();
return loaded().filter(i => i.bio === ID).map(i => ({
id: i.id, r: Math.round(i.r), tier: i.tier,
dist: p ? Math.round(Math.hypot(i.x - p.x, i.y - p.y)) : null,
props: (i._props || []).length,
solids: (i._solids || []).length
}));
},
nearest() {
const p = me(), list = loaded().filter(i => i.bio === ID);
if (!list.length) return null;
if (!p) return list[0];
return list.reduce((a, b) => Math.hypot(a.x - p.x, a.y - p.y) <= Math.hypot(b.x - p.x, b.y - p.y) ? a : b);
},
goto() {
const isl = this.nearest(), p = me();
if (!isl) return 'Лавовый остров не загружен. Вызови RaftVolcano.spawn() или RaftVolcano.force().';
if (!p) return 'Игрок ещё не готов.';
const s = landing(isl);
p.x = isl.x + s.ox; p.y = isl.y + s.oy;
if (typeof window.bumpIslVer === 'function') window.bumpIslVer();
return { остров: isl.id, высадка: { x: Math.round(p.x), y: Math.round(p.y) } };
},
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
spawn() {
const mk = window.makeIsland, push = window.pushUniqueIsland;
if (typeof mk !== 'function' || typeof push !== 'function') return 'Ядро не готово.';
const p = me(), tr = travelNow(), id = 9700 + (++spawnSeq);
const px = p ? p.x : 0, py = p ? p.y : 0;
const isl = mk(id, tr + px + 1600, py, id * 7.13 + 3.77, 0, { bio: ID, tier: 'major', r: 1150 });
isl.y = py;
if (!push(isl, true)) return 'Не удалось разместить остров.';
if (typeof window.bumpIslVer === 'function') window.bumpIslVer();
return { остров: isl.id, дистанция: Math.round(Math.hypot(isl.x - px, isl.y - py)), дальше: 'RaftVolcano.goto()' };
}
};
})();