'use strict';
(function () {
  const R = window.RaftBiomes;
  const { hs, defaultShape } = R;

  R.register({
    id: 'rock',
    name: 'Мшистые скалы',
    icon: '🪨',
    lootBias: {
      stone: 16, scrap: 14, glass: 10, can: 6, rope: 5, wood: 5, circuit: 4,
      w_shoes_boots: 5, w_top_jacket: 4, w_gloves_work: 4
    },
    fauna: ['gull', 'tentacle', 'moss_stalker'],
    palette: {
      leaf: '#3f8a55', deep: '#1f4d38', lit: '#79c07a', trunk: '#5a4a3a',
      accent: '#9fd8e8', accent2: '#e8f0f4', ground: '#4f8f5c', soil: '#8b8578',
      stone: '#8b949c', stone2: '#6a737b', shadow: '20,26,22', canopy: 'pine', moss: 1
    },
    spritePal: ['#173d38', '#235a4c', '#477f66', '#7d8a80'],
    shore: ['#aeb4b2', 0.93],
    patches: ['rgba(190,198,196,.5)', 'rgba(40,70,58,.3)'],
    shapeAt: defaultShape,
    populate(isl, h) {
      const props = [];
      const sd = isl.seed, area = h.area(isl);
      const push = (kind, x, y, o) => props.push(Object.assign({ kind, ox: x, oy: y, seed: hs(sd, props.length * 2.9 + 7) * 997, cr: 0, sy: 0.6, _fade: 1 }, o));
      h.scatterCrags(isl, props, push, Math.round(area * 1.4) + 2, 20000);
      h.scatterGroves(isl, props, push, { mainKind: 'pine', palm: false, density: 2.4 });
      h.scatterStones(isl, props, push, Math.round(area * 4) + 2, 12000);
      return props;
    },
    allowsFauna(type) {
      return this.fauna.includes(type);
    }
  });
})();
