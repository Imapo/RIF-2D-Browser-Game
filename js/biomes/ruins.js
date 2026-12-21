'use strict';
(function () {
  const R = window.RaftBiomes;
  const { TAU, hs, defaultShape } = R;

  R.register({
    id: 'ruins',
    name: 'Руины в джунглях',
    icon: '🗿',
    lootBias: {
      stone: 12, scrap: 10, circuit: 7, glass: 6, crate: 5,
      w_hat_cap: 3, w_top_long: 3, w_bot_shorts: 3, w_shoes_sneakers: 3
    },
    fauna: ['scorpion', 'gull', 'tentacle'],
    palette: {
      leaf: '#3f9a45', deep: '#14522f', lit: '#3f9a45', trunk: '#5a4332',
      accent: '#ffd166', accent2: '#ff8fa8', ground: '#6f9c45', soil: '#e3cf9c',
      stone: '#a8a38c', stone2: '#a8a38c', shadow: '18,22,20', canopy: 'palm', moss: 0.8
    },
    spritePal: ['#14522f', '#237a3e', '#62b84e', '#6f9c45'],
    shore: ['#e3cf9c', 0.91],
    patches: ['rgba(215,200,140,.3)', 'rgba(20,80,40,.28)'],
    shapeAt: defaultShape,
    decorateSprite(c, kind, v) {
      if (kind !== 'palmTree') {
        for (let i = 0; i < 12; i++) {
          c.fillStyle = i % 3 ? '#b7e06a' : '#ff8fa8';
          c.beginPath();
          c.arc(70 + hs(v, i) * 116, 80 + hs(v, i + 30) * 100, 6, 0, TAU);
          c.fill();
        }
      }
    },
    populate(isl, h) {
      const props = [];
      const sd = isl.seed, area = h.area(isl);
      const push = (kind, x, y, o) => props.push(Object.assign({ kind, ox: x, oy: y, seed: hs(sd, props.length * 2.9 + 7) * 997, cr: 0, sy: 0.6, _fade: 1 }, o));
      h.scatterRange(isl, props, push, Math.round(area * 1.2) + 2, 28000, 0.1, 0.6, (x, y, k) => {
        if (h.inside(isl, x, y, 0.8)) push('paving', x, y, { flat: true, big: true, r: 100 + hs(sd, k + 2) * 50, cr: 0 });
        for (let j = 0; j < 6; j++) {
          const t = j / 6 * TAU;
          const cx = x + Math.cos(t) * 105, cy = y + Math.sin(t) * 70;
          if (h.inside(isl, cx, cy, 0.85) && h.clear(isl, cx, cy)) {
            push('column', cx, cy, { big: true, r: 17, h: 50 + hs(sd, k + j + 3) * 110, cr: 17 * 0.8 });
          }
        }
        if (h.inside(isl, x, y, 0.85) && h.clear(isl, x, y)) {
          push('idol', x, y, { big: true, r: 34, h: 120 + hs(sd, k + 12) * 50, cr: 34 * 0.8 });
        }
      });
      h.scatterGroves(isl, props, push, { mainKind: 'tree', palm: false, density: 2.4 });
      h.scatterPalms(isl, props, push, Math.round(area * 5), 9000);
      h.scatterStones(isl, props, push, Math.round(area * 1.4) + 2, 12000);
      return props;
    },
    allowsFauna(type) {
      return this.fauna.includes(type);
    }
  });
})();
