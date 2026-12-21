'use strict';
(function () {
  const R = window.RaftBiomes;
  const { hs, defaultShape } = R;

  R.register({
    id: 'sand',
    name: 'Зелёная коса',
    icon: '🏝',
    lootBias: {
      wood: 14, leaf: 12, rope: 9, plastic: 7, can: 5, glass: 4, stone: 5, cloth: 4,
      w_hat_straw: 5, w_top_tee: 4, w_bot_shorts: 4, w_shoes_sandals: 4
    },
    fauna: ['crab', 'gull', 'tentacle'],
    palette: {
      leaf: '#57a84e', deep: '#2c6b34', lit: '#8fd06a', trunk: '#7d5a34',
      accent: '#ffd166', accent2: '#ff8fa8', ground: '#6fae55', soil: '#c9a86a',
      stone: '#9a9384', stone2: '#7d766a', shadow: '26,34,20', canopy: 'palm', moss: 0.85
    },
    spritePal: ['#3f7d22', '#62a62c', '#9ccf3f', '#93c23e'],
    shore: ['#f1dfa6', 0.91],
    patches: ['rgba(255,240,110,.16)', 'rgba(40,110,30,.13)'],
    shapeAt: defaultShape,
    populate(isl, h) {
      const props = [];
      const sd = isl.seed, area = h.area(isl);
      const push = (kind, x, y, o) => props.push(Object.assign({ kind, ox: x, oy: y, seed: hs(sd, props.length * 2.9 + 7) * 997, cr: 0, sy: 0.6, _fade: 1 }, o));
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
