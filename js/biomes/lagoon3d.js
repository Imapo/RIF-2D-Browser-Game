'use strict';
/* ============================================================
RIF · ЛАГУНА 3D (biome id: lagoon3d)
Собран СТРОГО по образцу glacier.js:
  - самодостаточный файл биома, регистрируется сам;
  - veg по нулям, вся растительность своя через decorate();
  - пропы с drawBase/drawTop (база в плоском слое, верхушка по глубине);
  - земля запекается в один холст и режется на плитки в decorateAfter();
  - коллизии по видимым контурам, отладочный API RaftLagoon3D.
ОТЛИЧИЕ от образца: растения НЕ запекаются 2D-спрайтами.
Пальмы/деревья/кусты/трава рендерятся Three.js: геометрия +
шейдерный материал (onBeforeCompile: ветер, вариация листвы) +
настоящая карта теней (DirectionalLight + ShadowMaterial).
Тень растения НЕ вшивается в землю: спрайт перерендеривается,
когда солнце сдвинулось, поэтому смена времени суток работает.
Солнце: RaftLagoon3D.setSun({azimuth, elevation, color, intensity})
или window.RaftSun / window.RaftDayNight с теми же полями.
Подключение: одна строка в index.html после glacier.js:
  <script src="js/biomes/lagoon3d.js"></script>
Three.js должен быть загружен до первого кадра рендера (как для воды).
============================================================ */
(function () {
const R = window.RaftBiomes;
if (!R || typeof R.register !== 'function') { console.error('[RIF] lagoon3d.js: подключи js/biomes/registry.js ДО lagoon3d.js'); return; }
const ID = 'lagoon3d', TAU = Math.PI * 2;
const SQUASH = typeof R.ISL_SQUASH === 'number' ? R.ISL_SQUASH : 0.82;
const hs = typeof R.hs === 'function' ? R.hs : (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const mix = (a, b, t) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')';
const SHADOW = '24,58,52', WALL = 22;
const ENV = { t: 0, q: 2 };
function env() {
  try { ENV.t = (typeof tm === 'number' && isFinite(tm)) ? tm : performance.now() / 1000; } catch (e) { ENV.t = performance.now() / 1000; }
  try { ENV.q = (typeof quality !== 'undefined' && quality === 'low') ? 0 : (typeof quality !== 'undefined' && quality === 'med') ? 1 : 2; } catch (e) { ENV.q = 2; }
  return ENV;
}
const time = () => env().t, Q = () => env().q;
function soft(g, x, y, rx, ry, rot, a, col) {
  if (!(a > 0.004) || !(rx > 0.2)) return;
  g.save(); g.translate(x, y); g.rotate(rot || 0); g.scale(1, Math.max(0.08, ry / rx));
  const gr = g.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
  gr.addColorStop(0, 'rgba(' + col + ',' + a.toFixed(3) + ')');
  gr.addColorStop(1, 'rgba(' + col + ',0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore();
}
function coast(isl, a) {
  const f = window.islR;
  if (typeof f === 'function') { const v = f(isl, a); if (isFinite(v) && v > 0) return v; }
  if (typeof R.defaultShape === 'function') { const v = R.defaultShape(isl, a); if (isFinite(v) && v > 0) return v; }
  return isl.r * (0.86 + 0.10 * Math.sin(3 * a + isl.seed) + 0.065 * Math.cos(5 * a + isl.seed * 2.3) + 0.04 * Math.sin(7 * a + isl.seed * 1.7));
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
const mirror = isl => hs(isl.seed, 4242) < 0.5 ? -1 : 1;
/* внутренняя лагуна и протока: одна геометрия на остров */
const lagoonCache = new Map();
function lagoonOf(isl) {
  const key = isl.id + '|' + isl.seed;
  let L = lagoonCache.get(key); if (L) return L;
  const r = isl.r, m = mirror(isl);
  L = { x: m * r * 0.08, y: r * 0.02, rx: r * 0.34, ry: r * 0.34 * SQUASH, m,
        chA: m > 0 ? 0.5 : Math.PI - 0.5 };
  if (lagoonCache.size > 8) lagoonCache.clear();
  lagoonCache.set(key, L); return L;
}
const inLagoon = (isl, x, y, pad) => {
  const L = lagoonOf(isl);
  return Math.hypot((x - L.x) / (L.rx + pad), (y - L.y) / (L.ry + pad)) < 1;
};
function noise(sd, x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const v = (a, b) => hs(sd, a * 57.31 + b * 131.7 + 11);
  const u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy);
  return (v(ix, iy) * (1 - u) + v(ix + 1, iy) * u) * (1 - w) + (v(ix, iy + 1) * (1 - u) + v(ix + 1, iy + 1) * u) * w;
}

/* ============================================================
СОЛНЦЕ · единый источник для теней и шейдеров растений
azimuth: радианы, 0 = солнце справа (+x), рост против часовой на экране
elevation: 0..PI/2, высота над горизонтом
============================================================ */
const SUN = { azimuth: 2.25, elevation: 0.92, color: 0xfff1cf, intensity: 2.6, ambient: 0.85 };
function sunNow() {
  const ext = window.RaftSun || window.RaftDayNight;
  if (ext && isFinite(ext.azimuth) && isFinite(ext.elevation))
    return { azimuth: ext.azimuth, elevation: clamp(ext.elevation, 0.03, 1.5),
             color: ext.color != null ? ext.color : SUN.color,
             intensity: isFinite(ext.intensity) ? ext.intensity : SUN.intensity,
             ambient: isFinite(ext.ambient) ? ext.ambient : SUN.ambient };
  return SUN;
}
const sunBucket = s => Math.round(s.azimuth / 0.05) + '|' + Math.round(s.elevation / 0.035) + '|' + s.color + '|' + Math.round(s.intensity * 5);

/* ============================================================
THREE · рендер растений в спрайты с картой теней
Один офскрин-рендерер на всё. Спрайт кэшируется по
вид|вариант|бакет солнца|качество; при движении солнца
перерендер не больше 2 спрайтов за кадр, остальные пока
показывают прошлый спрайт — смена времени суток не дёргает FPS.
============================================================ */
let T3 = null, t3failed = false, rendersThisFrame = 0, frameMark = -1;
const groupPool = new Map(); /* готовые группы растений/камней: геометрия строится один раз */
const plantCache = new Map();
function three() {
  if (T3) return T3;
  if (t3failed) return null;
  const THREE = window.THREE;
  if (!THREE || !THREE.WebGLRenderer) return null; /* ещё не загрузился — попробуем в след. кадре */
  try {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1.9, 1.9, 2.65, -2.10, 0.1, 60); /* кадр вытянут вниз: тень не упирается в край спрайта */
    camera.position.set(0, 7.5, 11); camera.lookAt(0, 0.55, 0);
    const sun = new THREE.DirectionalLight(0xffffff, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -4.6; sun.shadow.camera.right = 4.6;
    sun.shadow.camera.top = 4.6; sun.shadow.camera.bottom = -4.6;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 40;
    sun.shadow.bias = -0.0006; sun.shadow.radius = 3;
    scene.add(sun); scene.add(sun.target);
    const hemi = new THREE.HemisphereLight(0xcfefff, 0x3d6b4a, 0.85); scene.add(hemi);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(9, 9),
      new THREE.ShadowMaterial({ opacity: 0.42, color: 0x123a34 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    T3 = { THREE, renderer, scene, camera, sun, hemi, ground, group: null };
    return T3;
  } catch (e) { console.error('[RIF] lagoon3d three init', e); t3failed = true; return null; }
}
/* шейдерный материал листвы: ветер в вершинном, пятнистость во фрагментном,
   освещение и тени остаются родные three (shadow map работает) */
/* ============================================================
ЕДИНАЯ СИСТЕМА ВЕТРА · один объект юниформов на ВСЕ растения.
Все материалы листвы ссылаются на одни и те же uniform-объекты,
поэтому направление/сила/порывы меняются в одном месте и
подхватываются всеми растениями сразу. Внешнее управление:
window.RaftWind = { angle, strength } или RaftLagoon3D.setWind().
angle: радианы, куда дует ветер в плоскости острова (0 = +x).
============================================================ */
const WIND = { angle: 0.6, strength: 1, auto: true };
const WIND_U = {
  uTime: { value: 0 },
  uWindDir: { value: null },      /* Vector2, создаётся при первом материале */
  uWindStrength: { value: 1 }
};
function windNow() {
  const ext = window.RaftWind;
  if (ext && isFinite(ext.angle)) WIND.angle = ext.angle;
  if (ext && isFinite(ext.strength)) WIND.strength = ext.strength;
  const t = time();
  if (WIND.auto && !(ext && isFinite(ext.angle)))
    WIND.angle = 0.6 + Math.sin(t * 0.05) * 0.45;          /* направление медленно гуляет */
  const gust = WIND.auto ? 0.65 + 0.35 * Math.sin(t * 0.45) + 0.18 * Math.sin(t * 1.13 + 2) : 1;
  WIND_U.uTime.value = t;
  WIND_U.uWindStrength.value = WIND.strength * Math.max(0.15, gust);
  if (WIND_U.uWindDir.value) WIND_U.uWindDir.value.set(Math.cos(WIND.angle), Math.sin(WIND.angle));
  return WIND;
}
function leafMat(THREE, base, lit, seed, windAmp) {
  const m = new THREE.MeshStandardMaterial({ color: base, roughness: 0.92, metalness: 0, flatShading: true, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    if (!WIND_U.uWindDir.value) WIND_U.uWindDir.value = new THREE.Vector2(1, 0);
    sh.uniforms.uTime = WIND_U.uTime; sh.uniforms.uWindDir = WIND_U.uWindDir; sh.uniforms.uWindStrength = WIND_U.uWindStrength;
    sh.uniforms.uSeed = { value: seed };
    sh.uniforms.uLit = { value: new THREE.Color(lit) };
    sh.uniforms.uWind = { value: windAmp };
    m.userData.shader = sh;
    sh.vertexShader = 'uniform float uTime;uniform float uSeed;uniform float uWind;uniform vec2 uWindDir;uniform float uWindStrength;varying vec3 vLp;\n' +
      sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvLp = position;\n' +
        'float swayW = smoothstep(0.15, 2.3, position.y);\n' +
        'float sway = sin(uTime * 1.5 + uSeed + position.y * 1.7) + 0.45 * sin(uTime * 2.7 + uSeed * 1.7);\n' +
        'vec2 bend = uWindDir * sway * uWind * uWindStrength * swayW;\n' +
        'transformed.x += bend.x; transformed.z += bend.y;\n' +
        'transformed.x += cos(uTime * 2.1 + uSeed + position.x * 2.0) * uWind * 0.35 * swayW;');
    sh.fragmentShader = 'uniform vec3 uLit;uniform float uSeed;varying vec3 vLp;\n' +
      sh.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n' +
        'float sp = fract(sin(dot(floor(vLp.xz * 26.0) + floor(vLp.yy * 26.0), vec2(12.9898, 78.233)) + uSeed) * 43758.5453);\n' +
        'diffuseColor.rgb = mix(diffuseColor.rgb, uLit, smoothstep(0.62, 0.95, sp) * 0.55);\n' +
        'diffuseColor.rgb *= 0.88 + 0.24 * sp;');
  };
  return m;
}
function frondGeo(THREE, len, droop, seed) {
  const seg = 9, pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, x = t * len, y = Math.sin(t * 1.25) * len * 0.34 - droop * t * t * len;
    const w = 0.085 * Math.sin(Math.min(1, t * 1.6) * Math.PI) + 0.012;
    pos.push(x, y, -w, x, y - 0.03, 0, x, y, w);
    if (i < seg) { const a = i * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
function buildPlant(kind, v) {
  const { THREE } = T3, sd = v * 17.31 + 3.7;
  const grp = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5a38, roughness: 1, flatShading: true });
  const add = (geo, mat, x, y, z, ry) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0);
    if (ry) m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; grp.add(m); return m;
  };
  if (kind === 'palm') {
    const lean = (hs(sd, 1) - 0.5) * 0.55, H = 2.15;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(lean * 0.25, H * 0.45, 0),
      new THREE.Vector3(lean * 0.75, H * 0.8, 0), new THREE.Vector3(lean, H, 0)]);
    add(new THREE.TubeGeometry(curve, 10, 0.055, 6), trunkMat);
    const leaf = leafMat(THREE, 0x2e9e57, 0x7fe08a, sd, 0.075);
    const n = 11;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + hs(sd, i) * 0.4;
      const f = add(frondGeo(THREE, 1.05 + hs(sd, i + 20) * 0.35, 0.55 + hs(sd, i + 40) * 0.3, sd + i), leaf, lean, H, 0, -a);
      f.rotation.z = 0.25 - hs(sd, i + 60) * 0.35;
    }
    for (let i = 0; i < 3; i++)
      add(new THREE.SphereGeometry(0.075, 7, 6), trunkMat, lean + (hs(sd, i + 80) - 0.5) * 0.22, H - 0.12, (hs(sd, i + 90) - 0.5) * 0.22);
  } else if (kind === 'tree') {
    const H = 1.15;
    add(new THREE.CylinderGeometry(0.07, 0.13, H, 7), trunkMat, 0, H / 2, 0);
    const leaf = leafMat(THREE, 0x2f8f46, 0x8fe06a, sd, 0.05);
    const blobs = [[0, 1.75, 0, 0.78], [-0.55, 1.45, 0.15, 0.52], [0.55, 1.5, -0.1, 0.55], [0.1, 2.15, 0.05, 0.5], [-0.2, 1.3, -0.4, 0.44]];
    blobs.forEach(([x, y, z, r], i) => {
      const geo = new THREE.IcosahedronGeometry(r, 2), pa = geo.attributes.position;
      for (let j = 0; j < pa.count; j++) {
        const px = pa.getX(j), py = pa.getY(j), pz = pa.getZ(j);
        const k = 1 + (noise(sd + i, px * 2.2 + 5, py * 2.2 + pz) - 0.5) * 0.42;
        pa.setXYZ(j, px * k, py * k * 0.88, pz * k);
      }
      geo.computeVertexNormals(); add(geo, leaf, x, y, z, hs(sd, i) * TAU);
    });
  } else if (kind === 'bush') {
    const leaf = leafMat(THREE, 0x35a04e, 0xff8fb0, sd, 0.035);
    [[0, 0.40, 0, 0.48], [-0.38, 0.28, 0.10, 0.34], [0.38, 0.30, -0.08, 0.36], [-0.18, 0.16, 0.30, 0.30], [0.20, 0.15, 0.32, 0.31], [0, 0.14, 0.42, 0.28]].forEach(([x, y, z, r], i) => {
      const geo = new THREE.IcosahedronGeometry(r, 2), pa = geo.attributes.position;
      for (let j = 0; j < pa.count; j++) {
        const px = pa.getX(j), py = pa.getY(j), pz = pa.getZ(j);
        const k = 1 + (noise(sd + i, px * 3 + 5, py * 3 + pz) - 0.5) * 0.5;
        pa.setXYZ(j, px * k, py * k * 0.8, pz * k);
      }
      geo.computeVertexNormals(); add(geo, leaf, x, y, z, hs(sd, i) * TAU);
    });
  } else { /* grass */
    const leaf = leafMat(THREE, 0x4cb85a, 0xa8e86a, sd, 0.10);
    for (let i = 0; i < 9; i++) {
      const a = hs(sd, i) * TAU, rr = hs(sd, i + 20) * 0.3;
      const blade = add(frondGeo(THREE, 0.62 + hs(sd, i + 40) * 0.3, 0.25, sd + i), leaf,
        Math.cos(a) * rr, 0.02, Math.sin(a) * rr, -a);
      blade.rotation.z = 1.05 + hs(sd, i + 60) * 0.35;
    }
  }
  return grp;
}
/* пара спрайтов растения при текущем солнце: само растение и ТОЛЬКО тень.
   Никакого горизонтального разреза: drawBase рисует тень целиком в плоском
   слое, drawTop растение целиком по глубине — шва на кроне нет. */
function plantSprite(kind, v) { return spritePair(kind + '|' + v, () => buildPlant(kind, v), 0, kind + '|' + v); }
function spritePair(key0, build, windT, poolKey) {
  const t3 = three(); if (!t3) return null;
  const sun = sunNow(), key = key0 + '|' + sunBucket(sun) + '|' + Q();
  let c = plantCache.get(key); if (c) return c;
  const now = time();
  if (frameMark !== now) { frameMark = now; rendersThisFrame = 0; }
  if (rendersThisFrame >= 2) return null;
  rendersThisFrame++;
  const { THREE, renderer, scene, camera } = t3;
  if (t3.group) scene.remove(t3.group); /* группы из пула не выбрасываем */
  let grp = poolKey ? groupPool.get(poolKey) : null;
  if (!grp) { grp = build(); if (poolKey) groupPool.set(poolKey, grp); }
  /* сброс флагов прошлого прохода тени */
  grp.traverse(o => { if (o.material) { o.material.colorWrite = true; o.material.depthWrite = true; } });
  t3.group = grp; scene.add(t3.group);
  const ce = Math.cos(sun.elevation), se = Math.sin(sun.elevation);
  t3.sun.position.set(Math.cos(sun.azimuth) * ce * 14, se * 14, -Math.sin(sun.azimuth) * ce * 14);
  t3.sun.color.set(sun.color); t3.sun.intensity = sun.intensity;
  t3.hemi.intensity = sun.ambient;
  windNow(); /* общие юниформы ветра — все растения реагируют одинаково */
  const px = Q() === 2 ? 448 : Q() === 1 ? 320 : 224;
  const py = Math.round(px * (camera.top - camera.bottom) / (camera.right - camera.left));
  renderer.setSize(px, py, false);
  const grab = () => {
    const cn = document.createElement('canvas'); cn.width = px; cn.height = py;
    cn.getContext('2d').drawImage(renderer.domElement, 0, 0);
    const org = new THREE.Vector3(0, 0, 0).project(camera);
    cn._ax = (org.x * 0.5 + 0.5) * px; cn._ay = (-org.y * 0.5 + 0.5) * py;
    cn._unit = px / (camera.right - camera.left);
    return cn;
  };
  /* проход 1: только растение, без земли-тени */
  t3.ground.visible = false;
  renderer.render(scene, camera);
  const plant = grab();
  /* проход 2: только тень. Растение не пишет цвет и глубину,
     но продолжает отбрасывать тень в карту теней */
  t3.ground.visible = true;
  t3.group.traverse(o => { if (o.material) { o.material.colorWrite = false; o.material.depthWrite = false; } });
  renderer.render(scene, camera);
  const shadow = grab();
  c = { plant, shadow };
  while (plantCache.size > 220) plantCache.delete(plantCache.keys().next().value);
  plantCache.set(key, c);
  return c;
}
/* ВЕТЕР как в render.js у пальм: sway = sin(tm*0.9 + фаза).
   Перерендер спрайтов в Three на каждый кадр ветра не влезает в бюджет
   (24 варианта x 8 кадров/сек) и фризит игру, поэтому качание делается
   при отрисовке: растение гнётся сдвигом вокруг основания, тень едет
   следом на часть амплитуды — как раньше, когда выглядело реалистично.
   Сила ветра общая: RaftLagoon3D.setWind({strength}) / window.RaftWind. */
const WIND_AMP = { palm: 0.034, tree: 0.018, bush: 0.022, grass: 0.085 };
function drawPlant(g, p, X, Y, part) {
  const v = (p.seed | 0) % 6;
  let pair = plantSprite(p.plant, v);
  if (!pair) pair = p._pair || null; else p._pair = pair;
  if (!pair) { if (part === 'base') soft(g, X, Y, p.w * 0.4, p.w * 0.14, 0, 0.25, SHADOW); return; }
  const img = part === 'base' ? pair.shadow : pair.plant;
  const scale = (p.h / 2.3) / img._unit;
  const t = time();
  const ext = window.RaftWind;
  const strength = ext && isFinite(ext.strength) ? ext.strength : WIND.strength;
  const gust = 0.7 + 0.3 * Math.sin(t * 0.45 + (X + Y) * 0.0016);
  const sway = Math.sin(t * 0.9 + p.seed) * (WIND_AMP[p.plant] || 0.02) * strength * gust;
  g.save(); g.translate(X, Y);
  if (part === 'base') g.translate(sway * p.h * 0.18, 0);
  else g.transform(1, 0, -sway, 1, 0, 0);
  g.drawImage(img, -img._ax * scale, -img._ay * scale, img.width * scale, img.height * scale);
  g.restore();
}
const plantBase = (g, p, X, Y) => drawPlant(g, p, X, Y, 'base');
/* низкая растительность без drawTop: тень и само растение в плоском слое */
const plantBaseFull = (g, p, X, Y) => { drawPlant(g, p, X, Y, 'base'); drawPlant(g, p, X, Y, 'top'); };
const plantTop = (g, p, X, Y) => drawPlant(g, p, X, Y, 'top');

/* ============================================================
ЗЕМЛЯ · кольцо суши, лагуна, протока. БЕЗ теней растений:
тени живут в three-спрайтах и двигаются за солнцем.
============================================================ */
function paintGround(g, isl) {
  const r = isl.r, sd = isl.seed, L = lagoonOf(isl);
  soft(g, 0, WALL + 8, r * 1.02, r * 0.28, 0, 0.14, '16,58,66');
  const side = g.createLinearGradient(-r, 0, r, 0);
  side.addColorStop(0, '#c9b183'); side.addColorStop(0.55, '#a98f63'); side.addColorStop(1, '#7d6745');
  for (let y = WALL; y > 0; y -= 2) { shorePath(g, isl, 0, y, 1); g.fillStyle = y > WALL - 3 ? '#5f4c33' : side; g.fill(); }
  shorePath(g, isl, 0, 0, 1); g.fillStyle = '#f2dfae'; g.fill();
  g.save(); shorePath(g, isl, 0, 0, 0.965); g.clip();
  /* песок с зерном */
  for (let i = 0; i < 700; i++) {
    const a = hs(sd, 1300 + i) * TAU, d = r * Math.sqrt(hs(sd, 2300 + i));
    g.fillStyle = i % 2 ? 'rgba(190,160,105,.20)' : 'rgba(255,248,225,.8)';
    g.beginPath(); g.ellipse(Math.cos(a) * d, Math.sin(a) * d * SQUASH, 1.5 + hs(sd, 3300 + i) * 3, 1 + hs(sd, 3400 + i) * 1.6, 0, 0, TAU); g.fill();
  }
  /* травяной ковёр пятнами, не у самой воды */
  for (let i = 0; i < 90; i++) {
    const a = hs(sd, 200 + i) * TAU, d = r * (0.35 + Math.sqrt(hs(sd, 300 + i)) * 0.55);
    const x = Math.cos(a) * d, y = Math.sin(a) * d * SQUASH;
    if (inLagoon(isl, x, y, r * 0.06) || depth(isl, x, y) > 0.9) continue;
    const rr = r * (0.06 + hs(sd, 400 + i) * 0.13);
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, i % 3 ? 'rgba(74,168,84,.55)' : 'rgba(46,130,70,.5)');
    gr.addColorStop(1, 'rgba(74,168,84,0)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rr, rr * SQUASH, 0, 0, TAU); g.fill();
  }
  /* протока от лагуны к океану */
  const ex = Math.cos(L.chA) * r * 1.05, ey = Math.sin(L.chA) * r * 1.05 * SQUASH;
  g.strokeStyle = '#79d8d2'; g.lineCap = 'round'; g.lineWidth = r * 0.13;
  g.beginPath(); g.moveTo(L.x, L.y);
  g.quadraticCurveTo((L.x + ex) / 2, (L.y + ey) / 2 + r * 0.08, ex, ey); g.stroke();
  g.strokeStyle = 'rgba(255,246,220,.85)'; g.lineWidth = r * 0.155;
  g.globalCompositeOperation = 'destination-over';
  g.beginPath(); g.moveTo(L.x, L.y);
  g.quadraticCurveTo((L.x + ex) / 2, (L.y + ey) / 2 + r * 0.08, ex, ey); g.stroke();
  g.globalCompositeOperation = 'source-over';
  /* лагуна: градиент глубины, песчаная кромка */
  const lg = g.createRadialGradient(L.x, L.y - L.ry * 0.3, L.rx * 0.1, L.x, L.y, L.rx);
  lg.addColorStop(0, '#9fe8e2'); lg.addColorStop(0.55, '#4fc4c8'); lg.addColorStop(1, '#2a96b4');
  g.fillStyle = lg; g.beginPath(); g.ellipse(L.x, L.y, L.rx, L.ry, 0, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(255,246,220,.9)'; g.lineWidth = r * 0.022;
  g.beginPath(); g.ellipse(L.x, L.y, L.rx * 1.02, L.ry * 1.02, 0, 0, TAU); g.stroke();
  g.restore();
}

/* ЗЕМЛЯ на Three, ПЛОСКАЯ (без рельефа): сетка с вершинными цветами,
   стенка острова кольцом, лагуна диском, протока лентой. Проекция
   экранный Y = глубина - высота при высоте 0 даёт точное совпадение
   берега с коллизиями; стенка опущена на WALL и потому видна снизу.
   Солнце настоящее: земля и стенка переосвещаются за временем суток. */
function renderTerrainThree(isl, px, ext) {
  const t3 = three(); if (!t3) return null;
  const { THREE, renderer } = t3;
  try {
    const scene = new THREE.Scene();
    const r = isl.r, sd = isl.seed, L = lagoonOf(isl);
    const sun = sunNow();
    const dl = new THREE.DirectionalLight(sun.color, sun.intensity);
    const ce = Math.cos(sun.elevation), se = Math.sin(sun.elevation);
    dl.position.set(Math.cos(sun.azimuth) * ce * r * 2, se * r * 2, -Math.sin(sun.azimuth) * ce * r * 2);
    scene.add(dl); scene.add(dl.target);
    scene.add(new THREE.HemisphereLight(0xcfefff, 0x8a7a55, sun.ambient));
    const flat = (geo, order, opts) => {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(Object.assign(
        { vertexColors: true, roughness: 0.97, metalness: 0, depthTest: false, depthWrite: false }, opts || {})));
      m.renderOrder = order; m.frustumCulled = false; scene.add(m); return m;
    };
    const fan = (cx, cz, rx, rz, h, cIn, cOut, order, opacity) => {
      const pos = [cx, h, cz], col = [...cIn], idx = [], SEG = 72;
      for (let i = 0; i <= SEG; i++) {
        const a = i / SEG * TAU;
        pos.push(cx + Math.cos(a) * rx, h, cz + Math.sin(a) * rz); col.push(...cOut);
        if (i < SEG) idx.push(0, i + 2, i + 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      return flat(geo, order, opacity != null ? { transparent: true, opacity } : null);
    };
    /* мягкая тень острова на воде */
    fan(0, WALL + 10, r * 1.04, r * 0.30, 0, [0.05, 0.20, 0.22], [0.05, 0.20, 0.22], 0, 0.16);
    /* стенка острова: кольцо берега, опущенное на WALL */
    {
      const pos = [], col = [], nor = [], idx = [], SEG = 200;
      for (let i = 0; i <= SEG; i++) {
        const a = i / SEG * TAU, rr = coast(isl, a);
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr * SQUASH;
        pos.push(x, 0, z, x, -WALL, z);
        col.push(0.72, 0.60, 0.42, 0.34, 0.26, 0.17);
        const nx = Math.cos(a), nz = Math.sin(a) / SQUASH, nl = Math.hypot(nx, nz);
        nor.push(nx / nl, 0.25, nz / nl, nx / nl, 0.25, nz / nl);
        if (i < SEG) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setIndex(idx); flat(geo, 1);
    }
    /* сама земля: сетка, цвет песок/трава по шуму, край режется по глубине */
    {
      const N = Q() === 2 ? 200 : Q() === 1 ? 150 : 100;
      const pos = [], col = [], dep = [], idx = [];
      const sand = [0.95, 0.87, 0.65], wet = [0.85, 0.72, 0.50],
            g1 = [0.30, 0.66, 0.34], g2 = [0.18, 0.50, 0.29];
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const x = (i / N * 2 - 1) * ext, z = (j / N * 2 - 1) * ext;
        const d = depth(isl, x, z); pos.push(x, 0, z); dep.push(d);
        const patch = noise(sd + 21, x / r * 3.4 + 4, z / r * 4.1) * 0.7 +
                      noise(sd + 33, x / r * 9, z / r * 11 + 2) * 0.3;
        let gt = clamp((patch - 0.46) / 0.22, 0, 1);
        gt *= clamp((0.93 - d) / 0.18, 0, 1);                 /* у воды только песок */
        if (inLagoon(isl, x, z, r * 0.05)) gt = 0;
        const gc = noise(sd + 55, x / r * 14, z / r * 16) > 0.5 ? g1 : g2;
        const base = d > 0.955 ? wet : sand;
        const v = 0.92 + noise(sd + 71, x / r * 22, z / r * 26) * 0.16;
        col.push((base[0] + (gc[0] - base[0]) * gt) * v,
                 (base[1] + (gc[1] - base[1]) * gt) * v,
                 (base[2] + (gc[2] - base[2]) * gt) * v);
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d2 = c + 1;
        idx.push(a, c, b, b, c, d2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
      geo.setIndex(idx); geo.computeVertexNormals();
      const m = flat(geo, 2);
      m.material.onBeforeCompile = sh => {
        sh.vertexShader = 'attribute float aDepth;varying float vD;varying vec3 vW;\n' +
          sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvD = aDepth;vW = position;');
        sh.fragmentShader = 'varying float vD;varying vec3 vW;\n' +
          sh.fragmentShader.replace('#include <color_fragment>',
            '#include <color_fragment>\nif (vD > 1.0) discard;\n' +
            'float sp = fract(sin(dot(floor(vW.xz * 0.35), vec2(12.9898, 78.233))) * 43758.5453);\n' +
            'diffuseColor.rgb *= 0.94 + 0.12 * sp;');
      };
    }
    /* протока: песчаная лента шире, вода уже, по квадратичной кривой */
    const ribbon = (w, h, c, order) => {
      const ex = Math.cos(L.chA) * r * 1.06, ey = Math.sin(L.chA) * r * 1.06 * SQUASH;
      const mx = (L.x + ex) / 2, my = (L.y + ey) / 2 + r * 0.08;
      const pos = [], col = [], idx = [], SEG = 40;
      for (let i = 0; i <= SEG; i++) {
        const t = i / SEG, u = 1 - t;
        const x = u * u * L.x + 2 * u * t * mx + t * t * ex;
        const z = u * u * L.y + 2 * u * t * my + t * t * ey;
        const dx = 2 * u * (mx - L.x) + 2 * t * (ex - mx), dz = 2 * u * (my - L.y) + 2 * t * (ey - my);
        const dl2 = Math.hypot(dx, dz) || 1, nx = -dz / dl2 * w, nz = dx / dl2 * w;
        pos.push(x + nx, h, z + nz, x - nx, h, z - nz); col.push(...c, ...c);
        if (i < SEG) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx); geo.computeVertexNormals(); flat(geo, order);
    };
    ribbon(r * 0.078, 0.4, [1.0, 0.96, 0.84], 3);
    ribbon(r * 0.062, 0.8, [0.35, 0.82, 0.80], 4);
    /* лагуна: песчаная кромка и вода с градиентом глубины */
    fan(L.x, L.y, L.rx * 1.07, L.ry * 1.07, 0.5, [1.0, 0.96, 0.84], [1.0, 0.96, 0.84], 5);
    fan(L.x, L.y, L.rx, L.ry, 1.0, [0.62, 0.91, 0.89], [0.13, 0.55, 0.68], 6);
    const cam = new THREE.OrthographicCamera(-ext, ext, ext, -ext, -ext * 3, ext * 3);
    cam.position.set(0, 0, 0); cam.lookAt(0, 0, -1);
    cam.projectionMatrix.set(
      1 / ext, 0, 0, 0,
      0, 1 / ext, -1 / ext, 0,
      0, -0.35 / ext, -0.35 / ext, 0,
      0, 0, 0, 1);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    renderer.setSize(px, px, false);
    renderer.render(scene, cam);
    const cn = document.createElement('canvas'); cn.width = cn.height = px;
    cn.getContext('2d').drawImage(renderer.domElement, 0, 0);
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    return cn;
  } catch (e) { console.error('[RIF] lagoon3d terrain three', e); return null; }
}

const terrainCache = new Map();
function terrainOf(isl) {
  const ext = isl.r * 1.4;
  const key = isl.id + '|' + isl.seed + '|' + Math.round(isl.r) + '|' + Q() + '|' + sunBucket(sunNow());
  let T = terrainCache.get(key); if (T) return T;
  const px = Q() === 2 ? 2560 : Q() === 1 ? 1920 : 1280, k = px / (2 * ext);
  let cn = renderTerrainThree(isl, px, ext);
  if (!cn) { /* Three ещё не загрузился — 2D-запечка, в след. кадрах попробуем снова */
    cn = document.createElement('canvas'); cn.width = cn.height = px;
    const c = cn.getContext('2d'); c.translate(px / 2, px / 2); c.scale(k, k);
    paintGround(c, isl);
    return { cn, ext, k };
  }
  T = { cn, ext, k };
  if (terrainCache.size > 1) terrainCache.delete(terrainCache.keys().next().value);
  terrainCache.set(key, T); return T;
}
function snapRect(g, x0, y0, x1, y1) {
  const m = g.getTransform ? g.getTransform() : null;
  if (!m || m.b || m.c || !m.a || !m.d) return [x0, y0, x1, y1];
  const sx = v => (Math.round(v * m.a + m.e) - m.e) / m.a;
  const sy = v => (Math.round(v * m.d + m.f) - m.f) / m.d;
  return [sx(x0), sy(y0), sx(x1), sy(y1)];
}
const PLAYER_R = 12;
const FEET_DY = 11; /* ME.y выше ног примерно на столько: сталкиваем ноги, не пояс */
let DEBUG_COLL = false; /* RaftLagoon3D.collisions(true) */
function pushOut(isl, pl) {
  let x = pl.x - isl.x, y = pl.y - isl.y + FEET_DY, moved = false;
  if (Math.abs(x) > isl.r * 1.4 || Math.abs(y) > isl.r * 1.4) return;
  for (let pass = 0; pass < 3; pass++) for (const p of isl._props || []) {
    if (!p.cr || Math.abs(x - p.ox) > p.reach || Math.abs(y - p.oy) > p.reach) continue;
    const minD = p.cr + PLAYER_R, dx = x - p.ox, dy = (y - p.oy) / (p.sy || 0.62), d = Math.hypot(dx, dy);
    if (d < minD) { const nx = d > 0.001 ? dx / d : 1, ny = d > 0.001 ? dy / d : 0;
      x += nx * (minD - d); y += ny * (minD - d) * (p.sy || 0.62); moved = true; }
  }
  if (moved) { pl.x = isl.x + x; pl.y = isl.y + y - FEET_DY; }
}
function me() { try { return typeof ME !== 'undefined' ? ME : null; } catch (e) { return null; } }
function drawGroundTile(g, p, X, Y) {
  const isl = p.isl; if (!isl) return;
  const pl = me(); if (pl) pushOut(isl, pl);
  const T = terrainOf(isl), cx = X - p.ox, cy = Y - p.oy;
  const [x0, y0, x1, y1] = snapRect(g, cx + p.tx0, cy + p.ty0, cx + p.tx1, cy + p.ty1);
  const w = x1 - x0, h = y1 - y0; if (w <= 0 || h <= 0) return;
  g.drawImage(T.cn, (x0 - cx + T.ext) * T.k, (y0 - cy + T.ext) * T.k, w * T.k, h * T.k, x0, y0, w, h);
  /* живая рябь лагуны поверх плитки */
  const L = lagoonOf(isl), t = time();
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip(); g.translate(cx, cy);
  g.beginPath(); g.ellipse(L.x, L.y, L.rx, L.ry, 0, 0, TAU); g.clip();
  for (let i = 0; i < 26; i++) {
    const a = hs(isl.seed, 6100 + i) * TAU, d = Math.sqrt(hs(isl.seed, 6200 + i));
    const x = L.x + Math.cos(a) * L.rx * d, y = L.y + Math.sin(a) * L.ry * d;
    const ph = Math.pow(Math.max(0, Math.sin(t * (0.7 + hs(isl.seed, 6300 + i)) + i * 2.1)), 6);
    if (ph < 0.06) continue;
    g.strokeStyle = 'rgba(255,255,255,' + (ph * 0.55).toFixed(3) + ')'; g.lineWidth = 1.4;
    g.beginPath(); g.ellipse(x, y, 4 + ph * 9, 1.6 + ph * 3, 0, 0, TAU); g.stroke();
  }
  g.restore();
  if (DEBUG_COLL) drawCollisions(g, isl, cx, cy, x0, y0, w, h);
}
/* отладка: эллипсы коллизий всех пропов острова поверх земли */
function drawCollisions(g, isl, cx, cy, x0, y0, w, h) {
  const COL = { lagoon_palm: '#ff5252', lagoon_tree: '#ff9800', lagoon_bush: '#ffee58', lagoon_rock: '#40c4ff' };
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  for (const p of isl._props || []) {
    if (!p.cr) continue;
    const X = cx + p.ox, Y = cy + p.oy;
    g.strokeStyle = COL[p.kind] || '#ffffff'; g.lineWidth = 1.6;
    g.fillStyle = (COL[p.kind] || '#ffffff') + '33';
    g.beginPath(); g.ellipse(X, Y, p.cr + PLAYER_R, (p.cr + PLAYER_R) * (p.sy || 0.62), 0, 0, TAU);
    g.fill(); g.stroke();
    g.beginPath(); g.ellipse(X, Y, p.cr, p.cr * (p.sy || 0.62), 0, 0, TAU); g.stroke();
    g.beginPath(); g.moveTo(X - 5, Y); g.lineTo(X + 5, Y); g.moveTo(X, Y - 5); g.lineTo(X, Y + 5); g.stroke();
  }
  const pl = me();
  if (pl) { /* точка игрока, которую реально сталкивает pushOut */
    const X = cx + pl.x - isl.x, Y = cy + pl.y - isl.y + FEET_DY;
    g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.fillStyle = 'rgba(255,255,255,.25)';
    g.beginPath(); g.ellipse(X, Y, PLAYER_R, PLAYER_R * 0.62, 0, 0, TAU); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(X - 8, Y); g.lineTo(X + 8, Y); g.moveTo(X, Y - 8); g.lineTo(X, Y + 8); g.stroke();
  }
  g.restore();
}
/* камни — Three: деформированный икосаэдр, плоские грани, мох сверху,
   тень настоящей картой теней и едет за солнцем, как у растений */
function buildRock(v) {
  const { THREE } = T3, sd = v * 13.7 + 1.1;
  const grp = new THREE.Group();
  const tones = [[0.62, 0.60, 0.55], [0.58, 0.52, 0.45], [0.70, 0.62, 0.50], [0.55, 0.57, 0.58],
                 [0.66, 0.58, 0.52], [0.52, 0.55, 0.50], [0.72, 0.66, 0.56], [0.60, 0.55, 0.48]];
  const tone = tones[v % 8];
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  /* кусок камня: деформация шумом, мох сверху, и главное — посадка на землю
     по реальному минимуму геометрии, с лёгким утоплением. Без этого камень
     висит, а тень отрывается и выглядит нарисованной отдельно. */
  const piece = (geo, x, z, salt, rx, rz) => {
    const pa = geo.attributes.position, col = [];
    for (let j = 0; j < pa.count; j++) {
      const px = pa.getX(j), py = pa.getY(j), pz = pa.getZ(j);
      const k = 1 + (noise(sd + salt, px * 1.9 + 5, py * 1.9 + pz) - 0.5) * 0.34;
      pa.setXYZ(j, px * k, py * k, pz * k);
      const moss = py > 0.18 && noise(sd + 9 + salt, px * 3, pz * 3) > 0.55;
      const c = moss ? [0.35, 0.62, 0.38] : tone;
      const vv = 0.82 + noise(sd + 4 + salt, px * 4, py * 4) * 0.36;
      col.push(c[0] * vv, c[1] * vv, c[2] * vv);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    if (rx) geo.rotateX(rx);
    if (rz) geo.rotateZ(rz);
    geo.rotateY(hs(sd, salt + 31) * TAU);
    geo.computeBoundingBox();
    geo.translate(0, -geo.boundingBox.min.y, 0);
    /* плоское основание: низ сжимается к земле, контакт не в одну вершину,
       иначе камень читается висящим даже при точной посадке */
    for (let j = 0; j < pa.count; j++) {
      const py = pa.getY(j);
      if (py < 0.38) pa.setY(j, 0.38 - (0.38 - py) * 0.14);
    }
    geo.translate(0, -0.30, 0); /* врос в песок */
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, 0, z);
    m.castShadow = true; m.receiveShadow = true; grp.add(m);
  };
  const ico = (r, sx, sy, sz) => { const g = new THREE.IcosahedronGeometry(r, 1); g.scale(sx, sy, sz); return g; };
  switch (v % 8) {
    case 0: /* додекаэдр-валун */
      piece(new THREE.DodecahedronGeometry(0.95, 0), 0, 0, 1); break;
    case 1: { /* плита-брус, наклонная */
      const g = new THREE.BoxGeometry(2.15, 0.55, 1.45, 2, 1, 2);
      piece(g, 0, 0, 2, 0.05, 0.07); break; }
    case 2: /* осколок: вытянутый октаэдр остриём вверх */
      piece(ico(1, 0.85, 1.25, 0.75), 0, 0, 3, 0, 0.12);
      piece(new THREE.TetrahedronGeometry(0.5, 0), 0.75, 0.35, 4); break;
    case 3: { /* обломок колонны: усечённый шестигранник */
      const g = new THREE.CylinderGeometry(0.62, 0.92, 1.35, 6, 1);
      piece(g, 0, 0, 5, 0.04, -0.06); break; }
    case 4: /* группа: валун + тетраэдр + плитка */
      piece(ico(0.85, 1.05, 0.8, 0.9), -0.35, 0, 6);
      piece(new THREE.TetrahedronGeometry(0.62, 0), 0.55, 0.30, 7);
      piece(new THREE.BoxGeometry(0.9, 0.35, 0.7), 0.35, -0.45, 8, 0, 0.1); break;
    case 5: /* расколотый: две половины с зазором */
      piece(ico(0.9, 0.95, 0.85, 0.85), -0.45, 0.05, 9, 0, 0.14);
      piece(ico(0.78, 0.9, 0.75, 0.85), 0.52, -0.05, 10, 0, -0.17); break;
    case 6: { /* конус-обломок с широким основанием */
      const g = new THREE.CylinderGeometry(0.18, 1.05, 1.15, 7, 1);
      piece(g, 0, 0, 11, 0, 0.08); break; }
    default: /* низкий широкий с наростом */
      piece(ico(1.1, 1.08, 0.42, 0.9), 0, 0, 12);
      piece(new THREE.DodecahedronGeometry(0.5, 0), -0.4, -0.2, 13); break;
  }
  return grp;
}
function rockBase(g, p, X, Y) {
  const v = (p.seed | 0) % 8;
  let pair = spritePair('rock|' + v, () => buildRock(v), 0, 'rock|' + v);
  if (!pair) pair = p._pair || null; else p._pair = pair;
  if (!pair) { soft(g, X, Y, p.r * 1.1, p.r * 0.4, 0, 0.28, SHADOW); return; }
  const scale = p.r / pair.plant._unit;
  /* камень, его тень и контактное затемнение сдвигаются ВМЕСТЕ:
     иначе тень начинается выше основания камня */
  const dy = p.r * 0.30;
  soft(g, X, Y + dy + p.r * 0.16, p.r * 1.18, p.r * 0.38, 0, 0.40, SHADOW);
  const sh = pair.shadow, pl = pair.plant;
  g.drawImage(sh, X - sh._ax * scale, Y + dy - sh._ay * scale, sh.width * scale, sh.height * scale);
  g.drawImage(pl, X - pl._ax * scale, Y + dy - pl._ay * scale, pl.width * scale, pl.height * scale);
}

/* ============================================================
БИОМ · как DEF в glacier.js
============================================================ */
const DEF = {
  id: ID, n: 'Лагуна 3D', ic: '🐠',
  bias: { glass: 15, can: 8, plastic: 6, rope: 5, stone: 4, net: 6, leaf: 5, w_hat_cap: 4, w_top_long: 4, w_shoes_sneakers: 4 },
  fauna: ['crab', 'tentacle', 'gull'],
  flora: { leaf: '#3fb096', deep: '#1c6b60', lit: '#86e2c0', trunk: '#6b5a3a', accent: '#ff7fa8', accent2: '#ffd166',
           ground: '#eed9a4', soil: '#d8c79a', stone: '#c2b39a', stone2: '#a2937c', shadow: SHADOW, canopy: 'palm', moss: 0.8 },
  pal: ['#177a64', '#24a883', '#6fe0b0', '#eed9a4'],
  shore: ['#ffe6d2', 0.80],
  ground: ['#f8e6b6', '#e5cf98', '#c4a96f'],
  patch: ['rgba(150,200,110,.30)', 'rgba(255,240,200,.35)'],
  shoal: ['rgba(80,215,205,.24)', 'rgba(60,200,200,.13)', 'rgba(26,120,153,0)'],
  veg: { tree: 'tree', clusters: 0, trees: [0, 0], bushes: 0, palms: 0, rocks: 0 },

  decorate(ctx) {
    const isl = ctx.isl, sd = isl.seed, r = isl.r, k = r * SQUASH, m = mirror(isl);
    const scale = (r / 1150) * (r / 1150), area = 14 * scale, items = [];
    const add = (kind, plant, x, y, o) => items.push(Object.assign(
      { kind, plant, ox: x, oy: y, seed: hs(sd, items.length * 2.9 + 7) * 997, cr: 0, sy: 0.6 }, o));
    const inside = (x, y, d) => depth(isl, x, y) < d && !inLagoon(isl, x, y, r * 0.045);
    const scatter = (n, salt, d0, d1, fn) => {
      for (let i = 0; i < n; i++) {
        const kk = salt + i * 5, a = hs(sd, kk) * TAU,
              d = Math.sqrt(d0 * d0 + (d1 * d1 - d0 * d0) * hs(sd, kk + 1)), cr = coast(isl, a) * d;
        fn(Math.cos(a) * cr, Math.sin(a) * cr * SQUASH, kk + 2);
      }
    };
    const palmH = t => clamp(r * 0.30, 210, 275) * (0.85 + t * 0.35);
    /* пальмовые рощи по кольцу, как еловые группы в образце */
    [[-0.66, -0.14, 6], [0.68, 0.02, 5], [-0.44, 0.52, 5], [0.36, 0.60, 4], [0.08, -0.72, 5], [-0.38, -0.56, 4], [0.58, -0.46, 4]]
    .forEach(([gx, gy, cnt], n) => {
      for (let j = 0; j < cnt; j++) {
        const s = 5000 + n * 40 + j;
        const x = m * gx * r + (hs(sd, s) - 0.5) * r * 0.22, y = gy * k + (hs(sd, s + 400) - 0.5) * r * 0.14;
        if (!inside(x, y, 0.9)) continue;
        const h = palmH(hs(sd, s + 800));
        add('lagoon_palm', 'palm', x, y, { h, w: h * 0.62, cr: 7, split: 0.5 });
      }
    });
    /* широколиственные деревья внутри кольца */
    scatter(Math.round(area * 0.55) + 3, 30200, 0.45, 0.86, (x, y, kk) => {
      if (!inside(x, y, 0.86)) return;
      const h = clamp(r * 0.27, 190, 250) * (0.85 + hs(sd, kk + 1) * 0.35);
      add('lagoon_tree', 'tree', x, y, { h, w: h * 0.66, cr: 10, split: 0.42 });
    });
    /* кусты и трава */
    scatter(Math.round(area * 1.1) + 4, 30600, 0.4, 0.9, (x, y, kk) => {
      if (!inside(x, y, 0.9)) return;
      const h = 62 + hs(sd, kk + 1) * 34;
      add('lagoon_bush', 'bush', x, y, { h, w: h * 1.15, cr: h * 0.30, sy: 0.5, split: 0.35 });
    });
    scatter(Math.round(area * 2.2) + 6, 31000, 0.38, 0.92, (x, y, kk) => {
      if (!inside(x, y, 0.92)) return;
      const h = 40 + hs(sd, kk + 1) * 26;
      add('lagoon_grass', 'grass', x, y, { h, w: h * 1.2, cr: 0, split: 0.3 });
    });
    /* камни у берега */
    scatter(Math.round(area * 0.8) + 2, 31400, 0.7, 0.94, (x, y, kk) => {
      if (depth(isl, x, y) > 0.95 || inLagoon(isl, x, y, 10)) return;
      const rr = 12 + hs(sd, kk + 1) * 20;
      add('lagoon_rock', null, x, y, { r: rr, h: rr * 0.7, cr: rr * 1.18, sy: 0.45 });
    });
    /* чистка тесноты между деревьями, как в образце */
    const trees = [], kept = items.filter(p => {
      if (p.plant !== 'palm' && p.plant !== 'tree') return true;
      if (trees.some(q => Math.hypot(q.ox - p.ox, (q.oy - p.oy) * 1.5) < Math.max(p.h, q.h) * 0.30)) return false;
      trees.push(p); return true;
    });
    const FLAGS = {
      lagoon_palm: { ground: true, depth: true, top: true, drawBase: plantBase, drawTop: plantTop },
      lagoon_tree: { ground: true, depth: true, top: true, drawBase: plantBase, drawTop: plantTop },
      lagoon_bush: { ground: true, depth: true, top: true, drawBase: plantBase, drawTop: plantTop },
      lagoon_grass: { ground: true, depth: true, drawBase: plantBaseFull },
      lagoon_rock: { ground: true, depth: true, drawBase: rockBase }
    };
    for (const p of kept) {
      const { kind, ox, oy, ...o } = p;
      o.reach = (o.w || o.r || 40) * 0.9 + 60;
      ctx.push(kind, ox, oy, Object.assign(o, FLAGS[kind]));
    }
  },

  decorateAfter(ctx) {
    const isl = ctx.isl, props = ctx.props, push = ctx.push;
    const junk = new Set(['boulder', 'mossStone', 'bush', 'tree', 'pine', 'palmTree', 'deadTree']);
    for (let i = props.length - 1; i >= 0; i--) if (junk.has(props[i].kind)) props.splice(i, 1);
    const ext = isl.r * 1.4;
    const x0 = -ext, x1 = ext, y0 = -ext * 0.92, y1 = ext * 0.92;
    const cols = Math.max(1, Math.ceil((x1 - x0) / 440)), rows = Math.max(1, Math.ceil((y1 - y0) / 280));
    const tw = (x1 - x0) / cols, th = (y1 - y0) / rows;
    for (let ry = 0; ry < rows; ry++) for (let cx = 0; cx < cols; cx++) {
      const tx0 = x0 + cx * tw, ty0 = y0 + ry * th;
      let dmin = 1e9;
      for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++)
        dmin = Math.min(dmin, depth(isl, tx0 + tw * i / 8, ty0 + th * j / 8));
      if (dmin > 1.08) continue;
      push('lagoon_ground', tx0 + tw / 2, ty0 + th / 2, {
        flat: true, ground: true, cr: 0, r: 0, isl,
        tx0, ty0, tx1: tx0 + tw, ty1: ty0 + th, tw, th, seed: 1, drawBase: drawGroundTile
      });
    }
  }
};
R.register(DEF);

/* ============================================================
ОТЛАДОЧНЫЙ API · как RaftGlacier в образце
============================================================ */
let spawnSeq = 0;
function loaded() { try { return (typeof islands !== 'undefined' && Array.isArray(islands)) ? islands.filter(Boolean) : []; } catch (e) { return []; } }
function travelNow() { try { return typeof travel === 'number' ? travel : 0; } catch (e) { return 0; } }
window.RaftLagoon3D = {
  id: ID, def: DEF,
  /* солнце для теней: azimuth/elevation в радианах; dayT 0..1 — готовый ход дня */
  setSun(o) { if (o) Object.assign(SUN, o); return Object.assign({}, SUN); },
  setWind(o) { if (o) Object.assign(WIND, o); return Object.assign({}, WIND); },
  setDayT(t) {
    const a = Math.PI * (0.08 + 0.84 * clamp(t, 0, 1));
    SUN.azimuth = Math.PI - a; SUN.elevation = Math.max(0.06, Math.sin(a) * 1.15);
    const warm = 1 - Math.sin(a);
    SUN.color = warm > 0.55 ? 0xffb37a : 0xfff1cf;
    SUN.intensity = 0.7 + Math.sin(a) * 2.1; SUN.ambient = 0.35 + Math.sin(a) * 0.55;
    return Object.assign({}, SUN);
  },
  collisions(on) { DEBUG_COLL = on !== false; return DEBUG_COLL; },
  flush() { terrainCache.clear(); lagoonCache.clear(); plantCache.clear(); groupPool.clear(); },
  list() {
    const p = me();
    return loaded().filter(i => i.bio === ID).map(i => ({ id: i.id, r: Math.round(i.r), tier: i.tier,
      dist: p ? Math.round(Math.hypot(i.x - p.x, i.y - p.y)) : null, props: (i._props || []).length }));
  },
  nearest() {
    const p = me(), list = loaded().filter(i => i.bio === ID);
    if (!list.length) return null;
    if (!p) return list[0];
    return list.reduce((a, b) => Math.hypot(a.x - p.x, a.y - p.y) <= Math.hypot(b.x - p.x, b.y - p.y) ? a : b);
  },
  goto() {
    const isl = this.nearest(), p = me();
    if (!isl) return 'Лагуна не загружена. Вызови RaftLagoon3D.spawn() или RaftLagoon3D.force().';
    if (!p) return 'Игрок ещё не готов.';
    const s = window.openSpot ? window.openSpot(isl, 0, isl.r * 0.62, 12) : { ox: 0, oy: isl.r * 0.62 };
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
    const p = me(), tr = travelNow(), id = 9600 + (++spawnSeq);
    const px = p ? p.x : 0, py = p ? p.y : 0;
    const isl = mk(id, tr + px + 1600, py, id * 7.13 + 3.77, 0, { bio: ID, tier: 'major', r: 1150 });
    isl.y = py;
    if (!push(isl, true)) return 'Не удалось разместить остров.';
    if (typeof window.bumpIslVer === 'function') window.bumpIslVer();
    return { остров: isl.id, дистанция: Math.round(Math.hypot(isl.x - px, isl.y - py)), дальше: 'RaftLagoon3D.goto()' };
  }
};
})();
