'use strict';
(function () {
  const R = window.RaftBiomes;
  const { hs, defaultShape } = R;

  R.register({
    id: 'volcano',
    name: 'Вулканический остров',
    icon: '🌋',
    lootBias: {
      stone: 16, scrap: 12, glass: 8, circuit: 5, can: 4,
      w_top_vest: 3, w_gloves_work: 3, w_shoes_boots: 3
    },
    fauna: ['volcano_scorpion', 'magma_slug'],
    palette: {
      leaf: '#e8611f', deep: '#4a1c14', lit: '#e8611f', trunk: '#5a4332',
      accent: '#ffd166', accent2: '#ff8fa8', ground: '#4a4246', soil: '#2f2a2e',
      stone: '#4d444a', stone2: '#4d444a', shadow: '18,22,20', canopy: 'palm', moss: 0.8
    },
    spritePal: ['#1c1416', '#3a2628', '#7a3424', '#4a4246'],
    shore: ['#2f2a2e', 0.92],
    patches: ['rgba(255,100,30,.2)', 'rgba(20,12,14,.42)'],
    shapeAt: defaultShape,
    decorateSprite(c, kind, v) {
      for (let i = 0; i < 14; i++) {
        c.fillStyle = i % 2 ? '#ff7a1f' : '#ffc94a';
        c.beginPath();
        c.arc(66 + hs(v, i) * 124, 70 + hs(v, i + 30) * 110, 3 + hs(v, i + 60) * 4, 0, R.TAU);
        c.fill();
      }
    },
    populate(isl, h) {
      const props = [];
      const sd = isl.seed, area = h.area(isl);
      const push = (kind, x, y, o) => props.push(Object.assign({ kind, ox: x, oy: y, seed: hs(sd, props.length * 2.9 + 7) * 997, cr: 0, sy: 0.6, _fade: 1 }, o));
      h.scatterCrags(isl, props, push, Math.round(area * 0.75) + 2, 20000);
      if (h.clear(isl, 0, 0)) push('lava', 0, 0, { flat: true, big: true, r: isl.r * 0.14, cr: isl.r * 0.14 * 0.85 });
      h.scatterRange(isl, props, push, Math.round(area * 2) + 3, 28000, 0.25, 0.75, (x, y, k) => {
        const r = 28 + hs(sd, k + 2) * 40;
        if (h.inside(isl, x, y, 0.8)) push('lava', x, y, { flat: true, big: true, r, cr: r * 0.85 });
      });
      h.scatterGroves(isl, props, push, { mainKind: 'tree', palm: false, density: 1.3 });
      h.scatterStones(isl, props, push, Math.round(area * 1.4) + 2, 12000);
      return props;
    },
    allowsFauna(type) {
      return this.fauna.includes(type);
    }
  });
})();
