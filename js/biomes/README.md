# Биомы и уникальные острова

## Структура
- `registry.js` — реестр `window.RaftBiomes` (загружать первым).
- `shapes.js` — общие генераторы ландшафта (`cragField` и т.п.).
- `sand.js … ruins.js` — по файлу на биом: данные, палитры, генерация.
- `island_packs.js` — реестр `window.RaftIslandPacks` (уникальные острова).
- `islands/lighthouse.js` — пример уникального острова (маяк, краб-смотритель).

Все файлы подключаются в index.html ДО core.js. Порядок биомов задаёт
порядок в списке выбора стартового биома и детерминированный `pick(seed)`.

## Новый биом
Создай `js/biomes/mybiome.js`:

    window.RaftBiomes.register({
      id:'mybiome', n:'Имя', ic:'🌴',
      bias:{wood:10,stone:6}, fauna:['crab','gull'],
      flora:{leaf:'#…',deep:'#…',lit:'#…',trunk:'#…',accent:'#…',accent2:'#…',
             ground:'#…',soil:'#…',stone:'#…',stone2:'#…',shadow:'20,26,22',
             canopy:'palm',moss:.8},
      pal:['#dk','#md','#lt','#ground'],
      shore:['#цвет',.9], ground:['#свет','#сред','#тёмн'],
      patch:null, shoal:null,
      veg:{tree:'tree',clusters:2.4,trees:[7,9],bushes:5,palms:0,rocks:1.4},
      decorate(ctx){ /* пропы ДО растительности */ },
      decorateAfter(ctx){ /* пропы ПОСЛЕ */ },
      poi(isl,saved){ return [/* точки интереса */]; }
    });

`ctx`: isl, sd, R, area, hs, TAU, push, inside, clear, reserve,
feature, scatter, flat, tall, tree, rnd.

## Новый уникальный остров
Создай `js/biomes/islands/myisland.js`:

    window.RaftIslandPacks.register({
      id:'myisland',
      once:true,                       // один на мир
      match:isl=>isl.tier==='major',   // или islandId:12, или bio+chance
      title:'Имя острова', ic:'🗿',
      bias:{circuit:6}, uniqueLoot:['my_key'],
      shape(isl){ isl.landmark=true; },        // ландшафт
      pre(ctx){ ctx.reserve(x,y,150); ctx.push('my_tower',x,y,{…}); },
      post(ctx){ /* мелочь поверх */ },
      poi(isl,saved){ return [{id:isl.id+'c1',kind:'chest_web',ox:0,oy:0,
                    webHp:0,opened:false,loot:[{k:'rope',n:3}],draw:myDraw}]; },
      fauna:['my_beast'],
      faunaRegister(ES){ ES.registerType('my_beast',{populate,update,draw}); }
    });

Существа из `fauna` разрешены ТОЛЬКО на островах этого пака
(гейт в core.js: biomeAllows(bio,type,isl)).

## Кастомные пропы
`ctx.push('kind', x, y, { … })`:
- `ground:true` — рисуется на земле; `depth:true` — сортировка по Y с игроками/мобами;
- `top:true` — слой крон; `flat:true` — плоский (без тени-овала);
- `r,h,cr,sy` — размеры/коллизия (cr>0 = твёрдый); `shadow:{w,h,d}` — своя тень;
- `drawBase(g,p,X,Y,F,q)` и `drawTop(g,p,X,Y,F,q,alpha)` — своя отрисовка;
- `big:true` — деревья не растут вплотную.

Пропы генерируются кодом при каждом запуске и НЕ сохраняются.
В сейв острова должны попадать поля `packs` (массив id паков) и `poi` —
это чистые данные; при загрузке передавай их в `makeIsland(...,opts)`.

## Отладка
`RaftIslands.debug()` — острова, биомы, паки, пропы, коллизии.
`RaftBiomes.list()` / `RaftIslandPacks.list()` — реестры.