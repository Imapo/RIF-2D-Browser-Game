'use strict';
(function () {
  const R = window.RaftBiomes;
  const { TAU, ISL_SQUASH, hs, defaultShape } = R;

  function buildSpiderPoi(isl, savedPoi) {
    const sd = isl.seed, radius = isl.r;
    const kinds = ['chest_web', 'cocoon', 'den'];
    const count = isl.tier === 'major' ? 7 : isl.tier === 'tiny' ? 3 : 5;
    const uniqPool = isl.uniqueLoot || ['spider_silk', 'spider_fang', 'cocoon_core'];
    const out = [];
    for (let i = 0; i < count; i++) {
      const saved = Array.isArray(savedPoi) ? savedPoi[i] : null;
      const ang = hs(sd, 710 + i * 19) * TAU;
      const dist = radius * (0.20 + hs(sd, 720 + i * 23) * 0.52);
      const ox = Math.cos(ang) * dist;
      const oy = Math.sin(ang) * dist * ISL_SQUASH;
      const kind = kinds[i % kinds.length];
      const uniqKey = uniqPool[i % uniqPool.length];
      out.push({
        id: saved && saved.id ? saved.id : (isl.id + 'poi' + i),
        kind: saved && saved.kind ? saved.kind : kind,
        ox: saved && typeof saved.ox === 'number' ? saved.ox : ox,
        oy: saved && typeof saved.oy === 'number' ? saved.oy : oy,
        webHp: saved && typeof saved.webHp === 'number' ? saved.webHp : (kind === 'chest_web' ? 68 : 0),
        opened: !!(saved && saved.opened),
        cleared: !!(saved && saved.cleared),
        loot: saved && Array.isArray(saved.loot) ? saved.loot : [{ k: uniqKey, n: 1 + (i % 2) }, { k: i % 2 === 0 ? 'rope' : 'cloth', n: 3 + ((i * 2) % 4) }],
        seed: sd + i * 37
      });
    }
    return out;
  }

  R.register({
    id: 'spider',
    name: 'Паучий остров',
    icon: '🕷',
    uniqueLoot: ['spider_silk', 'spider_fang', 'cocoon_core'],
    lootBias: {
      rope: 15, cloth: 13, scrap: 9, stone: 5, crate: 6, circuit: 4,
      w_gloves_work: 4, w_top_jacket: 3
    },
    fauna: ['spider', 'gull'],
    palette: {
      leaf: '#3c5244', deep: '#141d18', lit: '#6d8a72', trunk: '#2b2521',
      accent: '#b06fd8', accent2: '#d94a6a', ground: '#3a4a40', soil: '#4a4238',
      stone: '#5a5a56', stone2: '#43433f', shadow: '14,16,14', canopy: 'dead', moss: 0.55
    },
    spritePal: ['#2b2438', '#453a58', '#6a5a82', '#55604f'],
    shore: ['#9a9078', 0.91],
    patches: null,
    shapeAt: defaultShape,
    onCreateIsland(isl, opts) {
      isl.poi = buildSpiderPoi(isl, opts && opts.poi);
    },
    decorateSprite(c, kind, v) {
      c.strokeStyle = 'rgba(232,236,244,.42)';
      c.lineWidth = 2;
      const ox = 92 + v * 30, oy = 96;
      c.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * TAU;
        c.moveTo(ox, oy);
        c.lineTo(ox + Math.cos(a) * 52, oy + Math.sin(a) * 52);
      }
      for (const r of [17, 32, 46]) {
        for (let i = 0; i <= 7; i++) {
          const a = i / 7 * TAU;
          const x = ox + Math.cos(a) * r, y = oy + Math.sin(a) * r;
          i ? c.lineTo(x, y) : c.moveTo(x, y);
        }
      }
      c.stroke();
    },
    populate(isl, h) {
      const props = [];
      const sd = isl.seed, area = h.area(isl);
      const push = (kind, x, y, o) => props.push(Object.assign({ kind, ox: x, oy: y, seed: hs(sd, props.length * 2.9 + 7) * 997, cr: 0, sy: 0.6, _fade: 1 }, o));
      h.scatterGroves(isl, props, push, { mainKind: 'tree', palm: false, density: 2.4 });
      h.scatterStones(isl, props, push, Math.round(area * 1.4) + 2, 12000);
      h.scatterRange(isl, props, push, Math.round(area * 1.5), 15000, 0.3, 0.85, (x, y, k) =>
        push('web', x, y, { r: 40 + hs(sd, k + 2) * 30, ang: hs(sd, k + 3) * TAU }));
      h.scatterRange(isl, props, push, Math.round(area * 1.5), 17000, 0.3, 0.85, (x, y, k) =>
        push('cocoon', x, y, { r: 11 + hs(sd, k + 2) * 8, sway: hs(sd, k + 3) * TAU }));
      return props;
    },
    allowsFauna(type) {
      return this.fauna.includes(type) || /spider/i.test(type);
    }
  });
})();
