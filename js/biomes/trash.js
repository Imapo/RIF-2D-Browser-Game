'use strict';
(function () {
  const R = window.RaftBiomes;
  const { hs, defaultShape } = R;

  R.register({
    id: 'trash',
    name: 'Нанос, заросший травой',
    icon: '🗑',
    lootBias: {
      plastic: 14, cloth: 12, scrap: 11, stone: 5, crate: 6, can: 5, wood: 5,
      w_top_hoodie: 4, w_top_vest: 4, w_bot_pants: 4, w_gloves_mittens: 3, w_hat_beanie: 3
    },
    fauna: ['gull', 'tentacle', 'moss_stalker'],
    palette: {
      leaf: '#74a83f', deep: '#3d6b28', lit: '#b6d95c', trunk: '#5a4a2a',
      accent: '#e8c24a', accent2: '#ff9a3c', ground: '#7fae4f', soil: '#9a8a6a',
      stone: '#8a8578', stone2: '#6b665c', shadow: '26,30,18', canopy: 'broad', moss: 0.9
    },
    spritePal: ['#5c5a22', '#84802c', '#b9a843', '#a68d5a'],
    shore: ['#c7b48c', 0.90],
    patches: ['rgba(112,78,40,.34)', 'rgba(196,190,170,.3)'],
    shapeAt: defaultShape,
    populate(isl, h) {
      const props = [];
      const sd = isl.seed, area = h.area(isl);
      const push = (kind, x, y, o) => props.push(Object.assign({ kind, ox: x, oy: y, seed: hs(sd, props.length * 2.9 + 7) * 997, cr: 0, sy: 0.6, _fade: 1 }, o));
      h.scatterRange(isl, props, push, Math.round(area * 3.5) + 5, 26000, 0.15, 0.9, (x, y, k) => {
        for (let j = 0; j < 5; j++) {
          const r = (j ? 15 : 34) + hs(sd, k + j + 4) * 16;
          const px = x + Math.cos(j * 2.4) * (j ? 52 : 0);
          const py = y + Math.sin(j * 2.4) * (j ? 34 : 0);
          if (h.inside(isl, px, py, 0.93) && h.clear(isl, px, py)) {
            push('trashPile', px, py, { big: true, r, h: r * 0.95, cr: r * 0.7, pick: hs(sd, k + j), tone: hs(sd, k + j + 9) });
          }
        }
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
