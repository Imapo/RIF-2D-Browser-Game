'use strict';
/* ============================================================
RIF · КОРАЛЛОВЫЙ АТОЛЛ
Живая лагуна с протокой в океан, скалы с водопадом, прибой и
подводный риф, пальмы, тропические кусты и коралловые сады.
Полностью автономен: core.js не меняется.

Слои: кораллы и кусты — canopy-пропы (base = земля, top = тело),
как пальмы и скалы: игрок не ходит поверх растений.
============================================================ */
(function () {
  const R = window.RaftBiomes;
  if (!R) { console.error('[RIF] coral.js: сначала подключите registry.js'); return; }
  const { hs, TAU, LIGHT, utils, ISL_SQUASH, defaultShape } = R;
  const C = () => R.ctx();
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const time = () => (C().reduceMotion ? 0 : C().tm || 0);
  const mix = (a, b, t) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')';
  const coastR = (isl, a) => defaultShape(isl, a);
  const coastDepth = (isl, x, y) => Math.hypot(x, y / ISL_SQUASH) / coastR(isl, Math.atan2(y / ISL_SQUASH, x));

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
  function oval(g, x, y, rx, ry, color, rot) {
    g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, TAU); g.fill();
  }
  function poly(g, pts, color) {
    g.fillStyle = color; g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath(); g.fill();
  }

  /* ---------- раскладка острова: скалы, лагуна, протока ---------- */
  const layoutCache = new Map();
  function layoutOf(isl) {
    const key = isl.id + '|' + isl.seed + '|' + Math.round(isl.r);
    let L = layoutCache.get(key);
    if (L) return L;
    const r = isl.r, sd = isl.seed, m = hs(sd, 900) > 0.5 ? -1 : 1, k = r * ISL_SQUASH;
    const lagoon = { x: m * (hs(sd, 1) - 0.5) * r * 0.22, y: (0.02 + hs(sd, 2) * 0.08) * k, rx: r * (0.3 + hs(sd, 3) * 0.07), seed: sd };
    lagoon.ry = lagoon.rx * ISL_SQUASH * 0.82;
    const cliffs = [
      { x: lagoon.x - m * r * 0.04, y: lagoon.y - lagoon.ry - r * 0.05, r: r * 0.22, h: r * 0.3, fall: true, seed: hs(sd, 4) * 997 },
      { x: lagoon.x + m * r * 0.34, y: lagoon.y - lagoon.ry * 0.7, r: r * 0.12, h: r * 0.17, seed: hs(sd, 5) * 997 }
    ];
    /* протока: из лагуны к океану */
    const a = Math.PI * (0.5 + m * (0.08 + hs(sd, 6) * 0.3)), d = coastR(isl, a) * 1.04;
    const p0 = { x: lagoon.x, y: lagoon.y + lagoon.ry * 0.5 }, p1 = { x: Math.cos(a) * d, y: Math.sin(a) * d * ISL_SQUASH };
    const dx = p1.x - p0.x, dy = p1.y - p0.y, len = Math.hypot(dx, dy) || 1;
    const channel = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, off = Math.sin(t * Math.PI * 2 + hs(sd, 7) * 2) * r * 0.06 * Math.sin(t * Math.PI);
      channel.push({ x: p0.x + dx * t - dy / len * off, y: p0.y + dy * t + dx / len * off, w: r * (0.042 + 0.03 * t * t + Math.sin(t * 9 + sd) * 0.006) });
    }
    L = { lagoon, cliffs, channel, mirror: m };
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

  /* ---------- вода ---------- */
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
  function caustics() {
    return sprite('caustics', 256, 256, c => {
      c.strokeStyle = 'rgba(220,255,244,.7)'; c.lineWidth = 1.6; c.lineCap = 'round';
      for (let i = 0; i < 46; i++) {
        const x = hs(5, i) * 256, y = hs(6, i) * 256, q = 12 + hs(7, i) * 18;
        for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
          c.beginPath();
          for (let j = 0; j <= 6; j++) {
            const a = j / 6 * TAU, m = q * (0.7 + hs(8, i * 9 + (j % 6)) * 0.6);
            const px = x + ox + Math.cos(a) * m, py = y + oy + Math.sin(a) * m * 0.6;
            j ? c.quadraticCurveTo(x + ox + Math.cos(a - 0.5) * m * 0.6, y + oy + Math.sin(a - 0.5) * m * 0.36, px, py) : c.moveTo(px, py);
          }
          if (i % 2 === 0) c.stroke();
        }
      }
    });
  }
  function glint(g, x, y, a) {
    const s = 2 + a * 4;
    g.strokeStyle = 'rgba(255,255,255,' + a + ')'; g.lineWidth = 1.1;
    g.beginPath(); g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s * 0.55); g.lineTo(x, y + s * 0.55); g.stroke();
  }
  function drawWater(g, isl, L) {
    const P = L.lagoon, ch = L.channel, sd = isl.seed, t = time();
    for (const [col, k, grow, dy] of [['rgba(120,90,50,.20)', 1, 16, 4], ['#c9a96e', 1, 8, 2], ['#fff1cf', 1, 4, -1],
      ['#8fe6d3', 1, 0, 2], ['#4fd3c6', 0.86, 0, 3], ['#24b3b8', 0.68, 0, 3], ['#138b9e', 0.48, 0, 3], ['#0d6c86', 0.26, 0, 3]]) {
      g.fillStyle = col;
      lagoonPath(g, P, k, grow, dy); g.fill();
      channelPath(g, ch, Math.max(k, 0.3), grow, dy); g.fill();
    }
    const clipped = (path, draw) => { g.save(); path(); g.clip(); draw(); g.restore(); };
    const ripple = () => {
      for (const [speed, a, sc] of [[9, 0.34, 1], [-6, 0.22, 1.7]]) {
        g.save();
        const ox = (t * speed) % (256 * sc), oy = Math.sin(t * 0.5) * 12;
        g.globalAlpha = a; g.translate(ox, oy); g.scale(sc, sc);
        g.fillStyle = g.createPattern(caustics(), 'repeat');
        g.fillRect((P.x - isl.r * 1.3 - ox) / sc, (P.y - isl.r * 1.3 - oy) / sc, isl.r * 2.6 / sc, isl.r * 2.6 / sc);
        g.restore();
      }
    };
    clipped(() => lagoonPath(g, P, 1, -2, 1), () => {
      /* подводные кораллы и рыбки */
      for (let i = 0; i < 26; i++) {
        const a = hs(sd, 20 + i) * TAU, d = 0.45 + hs(sd, 50 + i) * 0.45;
        const x = P.x + Math.cos(a) * P.rx * d, y = P.y + Math.sin(a) * P.ry * d;
        g.globalAlpha = 0.45;
        for (let j = 0; j < 4; j++) oval(g, x + (hs(i, j) - 0.5) * 24, y + (hs(i, j + 9) - 0.5) * 12, 5 + hs(i, j + 4) * 8, 3 + hs(i, j + 5) * 5, ['#e86f8d', '#f2a65a', '#8d6cc4', '#2f7d6d'][(i + j) % 4]);
        g.globalAlpha /= 0.45;
      }
      ripple();
      for (let i = 0; i < 14; i++) {
        const dir = i % 2 ? 1 : -1, a = hs(sd, 70 + i) * TAU + t * dir * (0.16 + hs(sd, 90 + i) * 0.2), d = 0.3 + hs(sd, 110 + i) * 0.5;
        const x = P.x + Math.cos(a) * P.rx * d, y = P.y + Math.sin(a) * P.ry * d;
        const ang = Math.atan2(Math.cos(a) * P.ry * dir, -Math.sin(a) * P.rx * dir), wag = Math.sin(t * 9 + i) * 2.5;
        g.save(); g.translate(x, y); g.rotate(ang);
        oval(g, 3, 6, 8, 3, 'rgba(0,50,70,.28)');
        const col = ['#ffb13d', '#ff6f91', '#ffe66d', '#e9fbff'][i % 4];
        oval(g, 0, 0, 8, 3.2, col);
        poly(g, [[-6, 0], [-13, -4 + wag], [-13, 4 + wag]], col);
        g.restore();
      }
      for (let i = 0; i < 4; i++) {
        const p = (t * 0.2 + i / 4) % 1;
        g.strokeStyle = 'rgba(220,255,250,' + 0.45 * (1 - p) + ')'; g.lineWidth = 1.3;
        g.beginPath(); g.ellipse(L.cliffs[0].x, P.y - P.ry * 0.6, P.rx * 0.6 * p, P.ry * 0.6 * p, 0, 0, TAU); g.stroke();
      }
      for (let i = 0; i < 22; i++) {
        const a = Math.pow(Math.max(0, Math.sin(t * (0.8 + hs(sd, 130 + i)) + i * 2)), 8);
        if (a > 0.05) glint(g, P.x + (hs(sd, 150 + i) - 0.5) * P.rx * 1.6, P.y + (hs(sd, 180 + i) - 0.5) * P.ry * 1.5, a);
      }
    });
    /* течение по протоке в океан */
    clipped(() => channelPath(g, ch, 1, -2, 1), () => {
      g.lineCap = 'round';
      for (let i = 0; i < 46; i++) {
        const u = (hs(sd, 200 + i) + t * (0.09 + hs(sd, 250 + i) * 0.07)) % 1, n = Math.floor(u * (ch.length - 4));
        const a = ch[n], b = ch[n + 3], off = (hs(sd, 300 + i) - 0.5) * a.w * 1.5;
        g.strokeStyle = 'rgba(225,255,250,' + (0.2 + hs(sd, 350 + i) * 0.45) + ')'; g.lineWidth = 1 + hs(sd, 400 + i) * 1.4;
        g.beginPath(); g.moveTo(a.x + off, a.y); g.quadraticCurveTo(ch[n + 1].x + off + Math.sin(t * 3 + i) * 3, ch[n + 1].y, b.x + off, b.y); g.stroke();
      }
    });
  }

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
    /* джунгли на вершине и свисающие лианы */
    const top = levels[3].front;
    c.lineCap = 'round';
    for (let i = 1; i < N; i += 2) {
      const len = h * (0.08 + hs(sd, i + 70) * 0.28), [x, y] = top[i];
      c.strokeStyle = '#2f7a46'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 7, y + len * 0.5, x + 1, y + len); c.stroke();
      for (let j = 1; j < 5; j++) oval(c, x + (j % 2 ? 6 : -1), y + len * j / 5, 5, 2.6, j % 2 ? '#48a35c' : '#2f7a46', j % 2 ? 0.5 : -0.5);
    }
    for (let i = 0; i < 90; i++) {
      const a = hs(sd, 100 + i) * TAU, d = Math.sqrt(hs(sd, 200 + i)) * 0.78;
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
  function drawFall(g, p, X, Y) {
    const r = p.r, t = time(), y0 = Y + r * 0.35 - p.h * 1.0, y1 = Y + r * 0.47, w = r * 0.17;
    const grad = g.createLinearGradient(0, y0, 0, y1);
    grad.addColorStop(0, '#5fd0d2'); grad.addColorStop(0.5, '#a9ecec'); grad.addColorStop(1, '#eafffc');
    g.fillStyle = grad; g.beginPath(); g.moveTo(X - w * 0.55, y0);
    g.quadraticCurveTo(X, y0 - 7, X + w * 0.55, y0);
    g.quadraticCurveTo(X + w * 0.7, (y0 + y1) / 2, X + w, y1); g.lineTo(X - w, y1);
    g.quadraticCurveTo(X - w * 0.7, (y0 + y1) / 2, X - w * 0.55, y0); g.fill();
    g.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const u = (t * (0.7 + hs(3, i) * 0.6) + hs(4, i)) % 1, y = y0 + (y1 - y0) * u * u, x = X + (hs(9, i) - 0.5) * w * (1.1 + u * 0.6);
      g.strokeStyle = 'rgba(255,255,255,' + (0.35 + hs(2, i) * 0.55) + ')'; g.lineWidth = 1.2 + hs(1, i) * 1.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, Math.min(y1, y + 6 + u * 18)); g.stroke();
    }
    for (let i = 0; i < 18; i++) {
      const u = (t * 0.8 + hs(11, i)) % 1, x = X + (hs(12, i) - 0.5) * w * 2.8;
      g.fillStyle = 'rgba(245,255,253,' + 0.85 * (1 - u) + ')';
      g.beginPath(); g.ellipse(x, y1 - u * 14 * hs(13, i) + 2, 3 + u * 8, 2 + u * 4, 0, 0, TAU); g.fill();
    }
  }
  R.registerProp('atoll_cliff', {
    ground: true, canopy: true, stone: true, tall: true,
    shadow(p) { return { w: p.r, h: p.h * 0.5, d: 0.8 }; },
    drawShadow(g, X, Y, p, F) { utils.softEllipse(g, X + p.h * LIGHT.x * 0.35, Y + p.h * LIGHT.y * 0.25, p.r * 1.35, p.r * 0.62, 0.15, 0.32, F.shadow); },
    base() {},
    top(g, p, X, Y) {
      const w = p.r * 2.6, h = p.h * 1.4 + p.r * 1.2;
      const img = sprite('cliff|' + p.seed + '|' + Math.round(p.r), w, h, c => paintCliff(c, p));
      g.drawImage(img, X - img.width / 2, Y - img.height + p.r * 0.62);
      if (p.fall) drawFall(g, p, X, Y);
    },
    box(p) { return { x: p.r * 1.15, y0: -p.h * 1.35, y1: p.r * 0.55 }; },
    collide(x, y, pr, p, cx, cy) {
      const rx = p.r + pr * 0.6, ry = p.r * 0.47 + pr * 0.4, nx = (x - cx) / rx, ny = (y - cy) / ry, d = Math.hypot(nx, ny);
      if (d >= 1) return null;
      if (d < 0.001) return { x: cx, y: cy + ry };
      return { x: cx + nx / d * rx, y: cy + ny / d * ry };
    },
    hit(x, y, pr, p, cx, cy, o) { return !(o.checkHeights && o.z > p.h * 0.8) && !!this.collide(x, y, pr, p, cx, cy); },
    topH(p) { return p.h; }
  });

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
          const tx = p[0] - dy / l * leaf * s * 0.75 + dx / l * leaf * 0.7, ty = p[1] + dx / l * leaf * s * 0.75 + dy / l * leaf * 0.7 + leaf * 0.34;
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
  R.registerProp('atoll_palm', {
    ground: true, canopy: true, tree: true, palm: true,
    shadow(p) { return { w: p.w * 0.5, h: p.h * 0.8, d: 0.9 }; },
    drawShadow(g, X, Y, p, F) {
      const v = p.variant, l = Math.hypot(LIGHT.x, LIGHT.y) || 1, dx = LIGHT.x / l, dy = LIGHT.y / l;
      const ex = X + dx * p.h * 0.45, ey = Y + dy * p.h * 0.45;
      const img = sprite('palmShadow|' + v, 100, 75, c => {
        const full = document.createElement('canvas'); full.width = 400; full.height = 300;
        const f = full.getContext('2d'); paintCrown(f, v);
        f.globalCompositeOperation = 'source-in'; f.fillStyle = 'rgb(' + F.shadow + ')'; f.fillRect(0, 0, 400, 300);
        c.drawImage(full, 0, 0, 100, 75);
      });
      g.save(); g.globalAlpha = 0.3;
      g.strokeStyle = 'rgb(' + F.shadow + ')'; g.lineCap = 'round'; g.lineWidth = p.h * 0.045;
      g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo(X + dx * p.h * 0.2 + p.lean * p.h * 0.3, Y + dy * p.h * 0.2, ex, ey); g.stroke();
      g.drawImage(img, ex - p.w * 0.6, ey - p.w * 0.27, p.w * 1.2, p.w * 0.54);
      g.restore();
      utils.softEllipse(g, X, Y + 2, p.h * 0.09, p.h * 0.035, 0, 0.35, F.shadow);
    },
    base(g, p, X, Y) {
      const sway = Math.sin(time() * 0.9 + p.sway) * p.h * 0.012, tip = palmTip(p, X, Y), seg = 17;
      const mid = [X + p.lean * p.h * 0.12, Y - p.h * 0.42];
      const at = t => [(1 - t) * (1 - t) * X + 2 * t * (1 - t) * mid[0] + t * t * (tip[0] + sway), (1 - t) * (1 - t) * Y + 2 * t * (1 - t) * mid[1] + t * t * tip[1]];
      for (let i = 0; i < seg; i++) {
        const a = at(i / seg), b = at((i + 1.15) / seg), wa = p.h * (0.036 - i / seg * 0.018), wb = wa * 0.86;
        poly(g, [[a[0] - wa, a[1]], [b[0] - wb * 1.1, b[1]], [b[0], b[1] + 2], [a[0], a[1] + 3]], '#b08a57');
        poly(g, [[a[0], a[1] + 3], [b[0], b[1] + 2], [b[0] + wb * 1.1, b[1]], [a[0] + wa, a[1]]], '#6f4f33');
      }
      /* пучки травы у корней */
      g.lineCap = 'round';
      for (let i = 0; i < 16; i++) {
        const x = X + (hs(p.seed, i) - 0.5) * p.h * 0.2, y = Y + (hs(p.seed, i + 30) - 0.3) * p.h * 0.035;
        g.strokeStyle = ['#2f8a4e', '#55ad5c', '#8fce6c'][i % 3]; g.lineWidth = 2.4;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (x - X) * 0.2, y - 12, x + (x - X) * 0.55, y - 6 - hs(p.seed, i + 60) * 15); g.stroke();
      }
    },
    top(g, p, X, Y) {
      const t = time(), sway = Math.sin(t * 0.9 + p.sway) * p.h * 0.012, tip = palmTip(p, X, Y), s = p.w / 340;
      const img = sprite('palm|' + p.variant, 400, 300, c => paintCrown(c, p.variant));
      g.save(); g.translate(tip[0] + sway, tip[1]); g.rotate(Math.sin(t * 1.3 + p.sway) * 0.025);
      g.drawImage(img, -200 * s, -150 * s, 400 * s, 300 * s);
      g.restore();
    },
    box(p) { return { x: p.w * 0.6 + Math.abs(p.lean) * p.h, y0: -p.h * 1.05, y1: -p.h * 0.45 }; },
    collide(x, y, pr, p, cx, cy) {
      const min = p.h * 0.04 + pr, dx = x - cx, dy = (y - cy) / 0.6, d = Math.hypot(dx, dy);
      if (d >= min) return null;
      const nx = d > 0.001 ? dx / d : 1, ny = d > 0.001 ? dy / d : 0;
      return { x: cx + nx * min, y: cy + ny * min * 0.6 };
    },
    topH(p) { return p.h; }
  });

  /* ---------- кораллы: ветвистый, веер, мозговик, трубки, столовый ----------
     Слои как у деревьев: камешки и подложка — в base (под игроком),
     тело — в top (canopy): игрок проходит позади и не ходит поверх. */
  const CORAL = [['#b8355f', '#f0668a', '#ffc0cd'], ['#c9621f', '#f7963d', '#ffd49a'], ['#6a3f9e', '#9d6fd0', '#dcc2f5'], ['#b8871a', '#eebc35', '#ffe79a'], ['#16807c', '#2fbfae', '#b2f2e2']];
  /* bx — полуширина box, by — высота тела (в p.r), fx — радиус опоры */
  const CORAL_SHAPE = [
    { bx: 1.3, by: 2.5, fx: 0.62 },
    { bx: 1.9, by: 2.45, fx: 0.5 },
    { bx: 1.5, by: 1.45, fx: 0.95 },
    { bx: 1.35, by: 2.25, fx: 0.8 },
    { bx: 1.45, by: 2.0, fx: 0.7 }
  ];
  function paintCoral(c, v) {
    const type = v % 5, col = CORAL[(v / 5 | 0) % 5], X = 150, Y = 270;
    let n = 0; const rnd = () => hs(v + 3, ++n * 7.7);
    c.lineCap = 'round';
    if (type === 0) {
      const branch = (x, y, a, len, w) => {
        const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
        for (const [color, lw, o] of [[col[0], w, 3], [col[1], w * 0.72, 0], [col[2], w * 0.2, -w * 0.18]]) {
          c.strokeStyle = color; c.lineWidth = lw; c.beginPath(); c.moveTo(x + o, y); c.quadraticCurveTo((x + ex) / 2 + o + 7, (y + ey) / 2, ex + o, ey); c.stroke();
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
        const g = c.createRadialGradient(x - q * 0.3, y - q * 0.4, 2, x, y, q);
        g.addColorStop(0, col[2]); g.addColorStop(0.5, col[1]); g.addColorStop(1, col[0]);
        oval(c, x, y, q, q * 0.72, g);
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
        const g = c.createLinearGradient(x - w, 0, x + w, 0);
        g.addColorStop(0, col[2]); g.addColorStop(0.45, col[1]); g.addColorStop(1, col[0]);
        c.strokeStyle = g; c.lineWidth = w;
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
  R.registerProp('atoll_coral', {
    ground: true, canopy: true, stone: true,
    shadow(p) { return { w: p.r, h: p.r, d: 0.7 }; },
    drawShadow(g, X, Y, p, F) { utils.softEllipse(g, X + p.r * 0.45, Y + p.r * 0.1, p.r * 1.45, p.r * 0.48, 0.15, 0.34, F.shadow); },
    base(g, p, X, Y) {
      const img = sprite('coralBase|' + p.variant, 300, 48, c => paintCoralBase(c, p.variant)), s = p.r / 90;
      g.drawImage(img, X - 150 * s, Y - 28 * s, 300 * s, 48 * s);
    },
    top(g, p, X, Y) {
      const img = sprite('coral|' + p.variant, 300, 300, c => paintCoral(c, p.variant)), s = p.r / 90;
      g.save(); g.translate(X, Y); g.transform(1, 0, Math.sin(time() * 1.4 + p.seed) * (p.variant % 5 === 1 ? 0.035 : 0.008), 1, 0, 0);
      g.drawImage(img, -150 * s, -270 * s, 300 * s, 300 * s);
      g.restore();
    },
    box(p) { const f = CORAL_SHAPE[p.variant % 5]; return { x: p.r * f.bx, y0: -p.r * f.by, y1: p.r * 0.22 }; },
    collide(x, y, pr, p, cx, cy) {
      const f = CORAL_SHAPE[p.variant % 5], min = p.r * f.fx + pr, dx = x - cx, dy = (y - cy) / 0.55, d = Math.hypot(dx, dy);
      if (d >= min) return null;
      const nx = d > 0.001 ? dx / d : 1, ny = d > 0.001 ? dy / d : 0;
      return { x: cx + nx * min, y: cy + ny * min * 0.55 };
    },
    hit(x, y, pr, p, cx, cy, o) { return !(o.checkHeights && o.z > p.h * 0.8) && !!this.collide(x, y, pr, p, cx, cy); },
    topH(p) { return p.h; }
  });

  /* ---------- тропический куст (тоже слоями: тело в top, есть коллизия) ---------- */
  function paintBush(c, v) {
    let n = 0; const rnd = () => hs(v + 9, ++n * 5.3);
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * (0.95 + rnd() * 1.1), len = 40 + rnd() * 75, x = 120 + (rnd() - 0.5) * 60, y = 160;
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len * 0.85, nx = -Math.sin(a) * 17, ny = Math.cos(a) * 17;
      const mx = (x + ex) / 2, my = (y + ey) / 2 - 16;
      for (const [s, col] of [[1, ['#1d6b47', '#278553', '#3a9a58'][i % 3]], [-1, ['#3fa45a', '#62bd62', '#8ccf68'][i % 3]]]) {
        c.fillStyle = col; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(mx + nx * s, my + ny * s, ex, ey); c.quadraticCurveTo(mx, my, x, y); c.fill();
      }
    }
    if (v % 3) for (let i = 0; i < 4; i++) {
      const x = 70 + rnd() * 100, y = 75 + rnd() * 60, col = v % 2 ? '#ff5d86' : '#ffb02e';
      for (let j = 0; j < 5; j++) oval(c, x + Math.cos(j * TAU / 5) * 8, y + Math.sin(j * TAU / 5) * 6, 7, 5.5, col, j);
      oval(c, x, y, 3.6, 3, '#fff0a0');
    }
  }
  R.registerProp('atoll_bush', {
    ground: true, canopy: true,
    shadow(p) { return { w: p.r, h: p.r, d: 0.6 }; },
    drawShadow(g, X, Y, p, F) { utils.softEllipse(g, X + p.r * 0.3, Y, p.r * 1.3, p.r * 0.5, 0, 0.34, F.shadow); },
    base(g, p, X, Y) {
      /* травка у основания — под игроком */
      g.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const x = X + (hs(p.seed, i + 11) - 0.5) * p.r * 1.1, y = Y + (hs(p.seed, i + 21) - 0.4) * p.r * 0.14;
        g.strokeStyle = ['#2f8a4e', '#55ad5c', '#8fce6c'][i % 3]; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (x - X) * 0.2, y - 8, x + (x - X) * 0.5, y - 5 - hs(p.seed, i + 31) * 9); g.stroke();
      }
    },
    top(g, p, X, Y) {
      const img = sprite('bush|' + p.variant, 240, 180, c => paintBush(c, p.variant)), s = p.r / 90;
      g.save(); g.translate(X, Y); g.transform(1, 0, Math.sin(time() * 1.6 + p.seed) * 0.02, 1, 0, 0);
      g.drawImage(img, -120 * s, -160 * s, 240 * s, 180 * s);
      g.restore();
    },
    box(p) { return { x: p.r * 1.15, y0: -p.r * 1.3, y1: p.r * 0.15 }; },
    collide(x, y, pr, p, cx, cy) {
      const min = p.r * 0.45 + pr * 0.7, dx = x - cx, dy = (y - cy) / 0.55, d = Math.hypot(dx, dy);
      if (d >= min) return null;
      const nx = d > 0.001 ? dx / d : 1, ny = d > 0.001 ? dy / d : 0;
      return { x: cx + nx * min, y: cy + ny * min * 0.55 };
    },
    hit(x, y, pr, p, cx, cy, o) { return !(o.checkHeights && o.z > p.h * 0.7) && !!this.collide(x, y, pr, p, cx, cy); },
    topH(p) { return p.h; }
  });

  /* ---------- актиния: мелкая наземная жизнь у воды (по ней можно ходить) ---------- */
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
  R.registerProp('atoll_anemone', {
    ground: true, canopy: false,
    shadow(p) { return { w: p.r, h: p.r, d: 0.35 }; },
    drawShadow(g, X, Y, p, F) { utils.softEllipse(g, X, Y + 1, p.r * 1.1, p.r * 0.4, 0, 0.22, F.shadow); },
    base(g, p, X, Y) {
      const img = sprite('anemone|' + p.variant, 80, 80, c => paintAnemone(c, p.variant)), s = p.r / 26;
      const k = 1 + Math.sin(time() * 1.8 + p.seed) * 0.05;
      g.save(); g.translate(X, Y); g.scale(1, k);
      g.drawImage(img, -40 * s, -52 * s, 80 * s, 80 * s);
      g.restore();
    }
  });

  /* ---------- берег: мелководье с рифом и прибой ---------- */
  function drawReef(g, isl, h) {
    const t = time(), sd = isl.seed;
    for (const [s, col] of [[1.2, 'rgba(80,215,205,.20)'], [1.13, 'rgba(100,228,208,.34)'], [1.065, 'rgba(160,240,214,.55)']]) {
      h.shorePath(s); g.fillStyle = col; g.fill();
    }
    for (let i = 0; i < 70; i++) {
      const a = i / 70 * TAU + hs(sd, 500 + i) * 0.08, d = coastR(isl, a) * (1.035 + hs(sd, 600 + i) * 0.12);
      const x = h.cx + Math.cos(a) * d, y = h.cy + Math.sin(a) * d * ISL_SQUASH;
      g.globalAlpha *= 0.5;
      for (let j = 0; j < 5; j++) oval(g, x + (hs(i, j) - 0.5) * 30, y + (hs(i, j + 7) - 0.5) * 15, 4 + hs(i, j + 3) * 9, 3 + hs(i, j + 4) * 5, ['#c85f7e', '#d9904a', '#7a62ad', '#23806f', '#b9a14a'][(i + j * (i % 2)) % 5]);
      g.globalAlpha /= 0.5;
    }
    g.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.16 + i / 3) % 1;
      h.shorePath(1.13 - p * 0.12);
      g.strokeStyle = 'rgba(255,255,255,' + Math.sin(p * Math.PI) * 0.6 + ')'; g.lineWidth = 2 + p * 5;
      g.setLineDash([46, 14, 90, 22]); g.lineDashOffset = i * 57 + t * 6; g.stroke();
    }
    g.setLineDash([]); g.lineDashOffset = 0;
  }

  /* ---------- биом ---------- */
  R.register({
    id: 'coral',
    name: 'Коралловый атолл',
    icon: '🪸',
    lootBias: {
      glass: 15, can: 8, plastic: 6, rope: 5, stone: 4, net: 6, leaf: 5,
      w_hat_cap: 4, w_top_long: 4, w_shoes_sneakers: 4
    },
    fauna: ['crab', 'tentacle', 'gull'],
    palette: {
      leaf: '#3fb096', deep: '#1c6b60', lit: '#86e2c0', trunk: '#6b5a3a',
      accent: '#ff7fa8', accent2: '#ffd166', ground: '#eed9a4', soil: '#d8c79a',
      stone: '#c2b39a', stone2: '#a2937c', shadow: '32,62,58', canopy: 'palm', moss: 0.8
    },
    spritePal: ['#177a64', '#24a883', '#6fe0b0', '#c9dc86'],
    shore: ['#ffe6d2', 0.80],
    shapeAt: defaultShape,
    /* песок, травяные поляны, рябь, ракушки, морские звёзды и ежи */
    bakeTerrain(isl, g, radius) {
      const sd = isl.seed;
      const blob = (x, y, rx, color, k) => {
        g.fillStyle = color; g.beginPath();
        for (let i = 0; i <= 30; i++) {
          const a = i / 30 * TAU, j = 0.72 + hs(sd, k + (i % 30)) * 0.5, px = x + Math.cos(a) * rx * j, py = y + Math.sin(a) * rx * j * ISL_SQUASH;
          i ? g.lineTo(px, py) : g.moveTo(px, py);
        }
        g.closePath(); g.fill();
      };
      const spot = (i, k, spread) => {
        const a = hs(sd, k + i) * TAU, d = radius * Math.sqrt(hs(sd, k + 500 + i)) * spread;
        return [Math.cos(a) * d, Math.sin(a) * d * ISL_SQUASH];
      };
      for (let i = 0; i < 11; i++) {
        const [x, y] = spot(i, 700, 0.62), q = radius * (0.14 + hs(sd, 720 + i) * 0.14);
        blob(x, y + 4, q * 1.08, 'rgba(154,190,96,.55)', 800 + i * 31);
        blob(x, y, q, '#78bd66', 800 + i * 31);
        blob(x - q * 0.1, y - q * 0.06, q * 0.62, '#8fcd6b', 830 + i * 31);
      }
      g.lineCap = 'round';
      for (let i = 0; i < 700; i++) {
        const [x, y] = spot(i, 1300, 0.66);
        g.strokeStyle = i % 3 ? 'rgba(46,128,66,.5)' : 'rgba(196,232,120,.55)'; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (hs(sd, i) - 0.5) * 6, y - 3 - hs(sd, i + 5) * 6); g.stroke();
      }
      for (let i = 0; i < 1100; i++) {
        const [x, y] = spot(i, 2600, 0.95);
        oval(g, x, y, 1.4, 0.9, i % 2 ? 'rgba(186,148,88,.35)' : 'rgba(255,250,228,.8)');
      }
      for (let i = 0; i < 90; i++) {
        const [x, y] = spot(i, 3900, 0.93), q = 9 + hs(sd, i + 8) * 16;
        g.strokeStyle = 'rgba(190,150,90,.28)'; g.lineWidth = 1.5;
        g.beginPath(); g.ellipse(x, y, q, q * 0.3, 0, 0.2, Math.PI - 0.2); g.stroke();
      }
      for (let i = 0; i < 34; i++) {
        const a = hs(sd, 5100 + i) * TAU, d = coastR(isl, a) * (0.76 + hs(sd, 5200 + i) * 0.14);
        const x = Math.cos(a) * d, y = Math.sin(a) * d * ISL_SQUASH, q = 5 + hs(sd, 5300 + i) * 5, rot = hs(sd, 5400 + i) * TAU;
        if (i % 3 === 0) {
          const star = [];
          for (let j = 0; j < 10; j++) { const b = rot + j * Math.PI / 5, m = j % 2 ? q * 0.45 : q * 1.4; star.push([x + Math.cos(b) * m, y + Math.sin(b) * m * 0.65]); }
          poly(g, star, i % 2 ? '#f0764c' : '#e8557c'); oval(g, x, y, 2, 1.5, '#ffd9b0');
        } else {
          oval(g, x + 1, y + 2, q, q * 0.6, 'rgba(120,90,50,.3)', rot); oval(g, x, y, q, q * 0.6, i % 2 ? '#fff4e6' : '#ffc9c0', rot);
        }
      }
      /* морские ежи у кромки песка */
      for (let i = 0; i < 22; i++) {
        const a = hs(sd, 5600 + i) * TAU, d = coastR(isl, a) * (0.8 + hs(sd, 5700 + i) * 0.12);
        const x = Math.cos(a) * d, y = Math.sin(a) * d * ISL_SQUASH, q = 4 + hs(sd, 5800 + i) * 3;
        g.strokeStyle = '#2e2440'; g.lineWidth = 1.2;
        for (let j = 0; j < 10; j++) {
          const b = j / 10 * TAU + hs(sd, 5900 + i);
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * q * 1.9, y + Math.sin(b) * q * 1.2); g.stroke();
        }
        oval(g, x, y, q, q * 0.7, '#3a2f4a'); oval(g, x - q * 0.25, y - q * 0.25, q * 0.35, q * 0.25, '#6b5a8a');
      }
    },
    drawIsland(g, isl, h) {
      g.save();
      drawReef(g, isl, h);
      h.shorePath(1); g.fillStyle = '#c4a96f'; g.fill();
      g.save(); g.translate(0, -3); h.shorePath(0.975); g.fillStyle = '#eed7a0'; g.fill(); g.restore();
      h.shorePath(0.935); g.fillStyle = '#f8e6b6'; g.fill();
      g.save(); h.shorePath(0.95); g.clip();
      const ext = isl.r * 1.12;
      g.drawImage(h.groundOf(isl).bake, h.cx - ext, h.cy - ext, ext * 2, ext * 2);
      g.restore();
      g.save(); h.shorePath(1); g.clip(); g.translate(h.cx, h.cy); drawWater(g, isl, layoutOf(isl)); g.restore();
      g.restore();
      h.drawShadows();
      h.drawDefaultProps();
    },
    populate(isl, h) {
      const props = [], sd = isl.seed, r = isl.r, L = layoutOf(isl), m = L.mirror, P = L.lagoon, ch = L.channel;
      const push = (kind, x, y, o) => props.push(Object.assign({ kind, ox: x, oy: y, seed: hs(sd, props.length * 2.9 + 7) * 997, cr: 0, sy: 0.6, _fade: 1 }, o));
      for (const c of L.cliffs) push('atoll_cliff', c.x, c.y, { big: true, r: c.r, h: c.h, fall: c.fall, seed: c.seed, cr: c.r * 0.5 });
      const free = (x, y, pad, depth) => coastDepth(isl, x, y) < depth && !inWater(L, x, y, pad) && !inCliff(L, x, y, pad);
      const crowded = (x, y, kind, d) => props.some(p => p.kind === kind && Math.hypot(p.ox - x, (p.oy - y) * 1.6) < d);
      /* пальмы: рощами по краям, крупные и с разным наклоном */
      const base = clamp(r * 0.34, 220, 290);
      const groves = [[-0.66, -0.12, 5], [0.7, 0.04, 4], [-0.46, 0.5, 4], [0.34, 0.6, 3], [0.1, -0.74, 4], [-0.4, -0.58, 3], [0.56, -0.48, 3]];
      groves.forEach(([gx, gy, n], gi) => {
        for (let j = 0; j < n * 2; j++) {
          const s = 6000 + gi * 50 + j;
          const x = m * gx * r + (hs(sd, s) - 0.5) * r * 0.3, y = gy * r * ISL_SQUASH + (hs(sd, s + 400) - 0.5) * r * 0.18;
          const hh = base * (0.72 + hs(sd, s + 800) * 0.45);
          if (!free(x, y, 24, 0.84) || crowded(x, y, 'atoll_palm', hh * 0.3)) continue;
          /* наклон в сторону океана */
          push('atoll_palm', x, y, { h: hh, w: hh * 0.82, trunk: hh * 0.06, cr: hh * 0.04, variant: hs(sd, s + 900) * 6 | 0, sway: hs(sd, s + 950) * TAU, lean: clamp(x / r * 0.3 + (hs(sd, s + 970) - 0.5) * 0.14, -0.22, 0.22) });
        }
      });
      /* коралловые сады на пляже и у лагуны */
      for (let i = 0; i < 90 && props.filter(p => p.kind === 'atoll_coral').length < 24; i++) {
        const a = hs(sd, 7000 + i) * TAU, shore = i % 3 !== 0;
        const d = shore ? coastR(isl, a) * (0.74 + hs(sd, 7100 + i) * 0.14) : 1;
        const x = shore ? Math.cos(a) * d : P.x + Math.cos(a) * (P.rx * 1.3), y = shore ? Math.sin(a) * d * ISL_SQUASH : P.y + Math.sin(a) * (P.ry * 1.4);
        const rr = 26 + hs(sd, 7200 + i) * 30;
        if (!free(x, y, rr * 0.7, 0.88) || crowded(x, y, 'atoll_coral', rr * 2) || crowded(x, y, 'atoll_palm', rr + 18)) continue;
        const v = hs(sd, 7300 + i) * 25 | 0;
        push('atoll_coral', x, y, { big: true, r: rr, h: rr * CORAL_SHAPE[v % 5].by, cr: rr * 0.6, variant: v });
      }
      /* подлесок */
      for (let i = 0; i < 130 && props.filter(p => p.kind === 'atoll_bush').length < 30; i++) {
        const a = hs(sd, 8000 + i) * TAU, d = Math.sqrt(hs(sd, 8100 + i)) * r * 0.74;
        const x = Math.cos(a) * d, y = Math.sin(a) * d * ISL_SQUASH, rr = 24 + hs(sd, 8200 + i) * 26;
        if (!free(x, y, rr * 0.7, 0.78) || crowded(x, y, 'atoll_bush', rr * 1.5) || crowded(x, y, 'atoll_coral', rr + 26) || crowded(x, y, 'atoll_palm', rr + 10)) continue;
        push('atoll_bush', x, y, { r: rr, h: rr * 1.3, cr: rr * 0.45, variant: hs(sd, 8300 + i) * 12 | 0 });
      }
      /* актинии у лагуны и протоки — наземный декор */
      for (let i = 0; i < 46 && props.filter(p => p.kind === 'atoll_anemone').length < 14; i++) {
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
        push('atoll_anemone', x, y, { r: rr, variant: hs(sd, 9800 + i) * 8 | 0 });
      }
      return props;
    },
    allowsFauna(type) {
      return this.fauna.includes(type);
    }
  });
})();