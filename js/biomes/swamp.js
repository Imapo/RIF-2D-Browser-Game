'use strict';
(function () {
  const R = window.RaftBiomes;
  const { hs, defaultShape } = R;

  R.register({
    id: 'swamp',
    name: 'Мангровое болото',
    icon: '🐸',
    lootBias: {
      leaf: 14, wood: 12, rope: 10, plastic: 6, cloth: 4,
      w_hat_straw: 3, w_bot_rolled: 4, w_shoes_boots: 4, w_gloves_work: 3
    },
    fauna: ['gull', 'tentacle', 'swamp_slug', 'leecher'],
    palette: {
      leaf: '#6f8a38', deep: '#2c3f22', lit: '#6f8a38', trunk: '#5a4332',
      accent: '#ffd166', accent2: '#ff8fa8', ground: '#5e6a3c', soil: '#7d6b48',
      stone: '#7c7a62', stone2: '#7c7a62', shadow: '18,22,20', canopy: 'palm', moss: 0.9
    },
    spritePal: ['#2c3f22', '#4d6330', '#8a9a4a', '#5e6a3c'],
    shore: ['#7d6b48', 0.92],
    patches: ['rgba(150,150,70,.3)', 'rgba(40,45,20,.4)'],
    shapeAt: defaultShape,
    decorateSprite(c, kind, v) {
      if (kind !== 'palmTree') {
        c.strokeStyle = '#4d6330';
        c.lineWidth = 7;
        c.lineCap = 'round';
        for (let i = 0; i < 9; i++) {
          const x = 52 + i * 19;
          c.beginPath();
          c.moveTo(x, 150);
          c.quadraticCurveTo(x + 9, 190, x - 3, 214 + hs(v, i) * 32);
          c.stroke();
        }
      }
    },
    populate(isl, h) {
      const props = [];
      const sd = isl.seed, area = h.area(isl);
      const push = (kind, x, y, o) => props.push(Object.assign({ kind, ox: x, oy: y, seed: hs(sd, props.length * 2.9 + 7) * 997, cr: 0, sy: 0.6, _fade: 1 }, o));
      h.scatterRange(isl, props, push, Math.round(area * 7) + 6, 28000, 0.05, 0.85, (x, y, k) => {
        if (h.inside(isl, x, y, 0.8)) push('pool', x, y, { flat: true, big: true, r: 35 + hs(sd, k + 2) * 60, cr: 0 });
      });
      h.scatterGroves(isl, props, push, { mainKind: 'tree', palm: false, density: 2.4 });
      h.scatterStones(isl, props, push, Math.round(area * 1.4) + 2, 12000);
      return props;
    },
    allowsFauna(type) {
      return this.fauna.includes(type);
    }
  });
})();
