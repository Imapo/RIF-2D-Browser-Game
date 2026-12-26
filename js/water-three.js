/* ============================================================
RIF · THREE.JS ОКЕАН (glsl-шейдер: Gerstner, рябь, Fresnel,
блики, каустики, пена, береговая маска и псевдо-отражения).
Подключать в index.html ДО js/render.js.
============================================================ */
(function () {
  'use strict';

  const MAX_ISLANDS = 16;
  const THREE = window.THREE;

  const VERTEX_SHADER = /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `;

  const FRAGMENT_SHADER = /* glsl */ `
    precision highp float;

    varying vec2 vUv;

    uniform vec2 uResolution;
    uniform vec2 uOceanOffset;   // (cam.x + travel, cam.y + driftY)
    uniform float uZoom;
    uniform float uTime;
    uniform float uQuality;       // 1.0 high, 0.72 med, 0.45 low
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uDeepColor;
    uniform vec3 uShallowColor;
    uniform vec3 uSkyZenith;
    uniform vec3 uSkyHorizon;

    uniform int uIslandCount;
    uniform vec4 uIslands[${MAX_ISLANDS}];     // x, y (в координатах океана), r, seed
    uniform vec4 uIslandMeta[${MAX_ISLANDS}];  // bioCode, squash, unused, unused

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise2(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float amp = 0.5;
      mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
      for (int i = 0; i < 4; i++) {
        v += amp * noise2(p);
        p = rot * p * 2.03 + vec2(13.7, -7.1);
        amp *= 0.5;
      }
      return v;
    }

    // Gerstner-волна в 2D-пространстве океана: возвращает (height, gradX, gradY, crest)
    vec4 gerstner(vec2 p, vec2 dir, float steepness, float wavelength, float speed, float t) {
      vec2 d = normalize(dir);
      float k = 6.2831853 / wavelength;
      float c = sqrt(9.8 / k) * speed;
      float phase = k * dot(d, p) - c * t;
      float s = sin(phase);
      float ch = cos(phase);
      float h = steepness * s;
      float crest = pow(max(0.0, s), 3.0);
      float g = k * steepness * ch;
      return vec4(h, d.x * g, d.y * g, crest);
    }

    vec4 evalWaves(vec2 p, float t, float q) {
      vec4 sum = vec4(0.0);
      sum += gerstner(p, vec2(0.96, 0.28), 3.2, 260.0, 0.45, t);
      sum += gerstner(p, vec2(-0.62, 0.78), 2.1, 145.0, 0.55, t);
      sum += gerstner(p, vec2(0.32, -0.95), 1.4, 78.0, 0.68, t);
      if (q > 0.55) {
        sum += gerstner(p, vec2(0.82, -0.57), 0.85, 39.0, 0.82, t);
      }
      return sum;
    }

    // Приблизительная береговая дистанция до ближайшего острова (отрицательно = внутри/у берега)
    void islandField(vec2 p, out float shoreDist, out float bioCode, out vec2 islandGlow) {
      shoreDist = 1e6;
      bioCode = 0.0;
      islandGlow = vec2(0.0);

      for (int i = 0; i < ${MAX_ISLANDS}; i++) {
        if (i >= uIslandCount) break;
        vec4 isl = uIslands[i];
        float squash = max(0.5, uIslandMeta[i].y);
        vec2 delta = p - isl.xy;
        float ang = atan(delta.y / squash, delta.x);
        float modR = isl.z * (0.86
          + 0.10 * sin(3.0 * ang + isl.w)
          + 0.065 * cos(5.0 * ang + isl.w * 2.3)
          + 0.04 * sin(7.0 * ang + isl.w * 1.7));
        float dist = length(vec2(delta.x, delta.y / squash)) - modR;
        if (dist < shoreDist) {
          shoreDist = dist;
          bioCode = uIslandMeta[i].x;
        }
        // Мягкое отражение силуэта острова в воде рядом с берегом
        float refl = exp(-max(0.0, dist) / (isl.z * 0.45)) * smoothstep(-40.0, 20.0, dist);
        islandGlow.x = max(islandGlow.x, refl * 0.35);
      }
    }

    // Процедурное небо для Fresnel-отражений
    vec3 sampleSkyReflection(vec3 reflDir, float t) {
      float elev = clamp(reflDir.y * 0.5 + 0.5, 0.0, 1.0);
      vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(elev, 0.65));

      vec2 cloudUv = reflDir.xz / max(0.18, reflDir.y + 0.35) * 1.6 + vec2(t * 0.015, -t * 0.008);
      float clouds = smoothstep(0.52, 0.82, fbm(cloudUv));
      sky = mix(sky, vec3(0.95, 0.98, 1.0), clouds * 0.55);
      return sky;
    }

    void main() {
      // Переводим экранные пиксели в мировые координаты океана с учётом ZOOM
      vec2 fragPx = (vUv - 0.5) * uResolution;
      vec2 worldP = uOceanOffset + fragPx / max(0.1, uZoom);

      // Масштаб для волн (в пикселях мира RIF 1м ~ 22px)
      vec2 waveP = worldP * 0.45;
      float t = uTime;

      vec4 w0 = evalWaves(waveP, t, uQuality);
      float eps = 3.5;
      float hx = evalWaves(waveP + vec2(eps, 0.0), t, uQuality).x;
      float hy = evalWaves(waveP + vec2(0.0, eps), t, uQuality).x;

      // Domain-warped мелкая рябь
      vec2 warp = vec2(
        fbm(worldP * 0.012 + vec2(t * 0.08, -t * 0.05)),
        fbm(worldP * 0.012 + vec2(-t * 0.06, t * 0.09) + 31.4)
      );
      vec2 rippleUv = worldP * 0.055 + warp * 1.8;
      float r0 = fbm(rippleUv + vec2(t * 0.22, -t * 0.14));
      float rX = fbm(rippleUv + vec2(0.08 + t * 0.22, -t * 0.14));
      float rY = fbm(rippleUv + vec2(t * 0.22, 0.08 - t * 0.14));

      float dhdx = (hx - w0.x) / eps + (rX - r0) * 0.35;
      float dhdy = (hy - w0.x) / eps + (rY - r0) * 0.35;

      vec3 N = normalize(vec3(-dhdx * 0.65, 1.0, -dhdy * 0.65));

      // Псевдо-3D вектор взгляда для вида сверху/2.5D
      vec2 screenNorm = (vUv - 0.5) * 2.0;
      vec3 V = normalize(vec3(-screenNorm.x * 0.22, 0.92, 0.32 - screenNorm.y * 0.22));
      vec3 L = normalize(uSunDir);
      vec3 R = reflect(-V, N);

      float shoreDist, bioCode;
      vec2 islandGlow;
      islandField(worldP, shoreDist, bioCode, islandGlow);

      // Биомные оттенки глубины/отмели
      vec3 deepCol = uDeepColor;
      vec3 shallowCol = uShallowColor;
      if (abs(bioCode - 1.0) < 0.2) { // volcano
        deepCol = vec3(0.07, 0.06, 0.11);
        shallowCol = vec3(0.24, 0.13, 0.18);
      } else if (abs(bioCode - 2.0) < 0.2) { // glacier / snow
        deepCol = vec3(0.04, 0.22, 0.34);
        shallowCol = vec3(0.18, 0.58, 0.68);
      } else if (abs(bioCode - 3.0) < 0.2) { // swamp
        deepCol = vec3(0.05, 0.16, 0.14);
        shallowCol = vec3(0.16, 0.34, 0.24);
      }

      float depthFactor = clamp(shoreDist / 260.0, 0.0, 1.0);
      vec3 baseWater = mix(shallowCol, deepCol, smoothstep(0.0, 1.0, depthFactor));

      // Каустики (особенно заметны на мелководье)
      float c1 = abs(sin((worldP.x * 0.045 + warp.x * 4.5) + t * 1.4));
      float c2 = abs(sin((worldP.y * 0.052 - warp.y * 4.2) - t * 1.1));
      float caustics = pow(1.0 - min(c1, c2), 5.0) * (1.0 - depthFactor * 0.72);
      baseWater += vec3(0.35, 0.78, 0.85) * caustics * 0.32 * uQuality;

      // Отражение неба (Fresnel Schlick)
      float cosTheta = clamp(dot(N, V), 0.0, 1.0);
      float fresnel = 0.02 + 0.98 * pow(1.0 - cosTheta, 4.2);
      vec3 envRefl = sampleSkyReflection(R, t);

      // Подсветка отражения у берега (отражение крон/берега)
      vec3 shoreReflTint = vec3(0.28, 0.44, 0.34);
      if (abs(bioCode - 1.0) < 0.2) shoreReflTint = vec3(0.55, 0.18, 0.10);
      if (abs(bioCode - 2.0) < 0.2) shoreReflTint = vec3(0.75, 0.90, 0.98);
      envRefl = mix(envRefl, shoreReflTint, clamp(islandGlow.x, 0.0, 0.55));

      // Диффуз + Subsurface scattering на гребнях волн
      float diff = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
      float sss = pow(clamp(dot(V, -L + N * 0.6), 0.0, 1.0), 3.0) * (0.25 + w0.w * 0.85);

      // Блики солнца (острый блик + мягкое гало)
      vec3 H = normalize(L + V);
      float specSharp = pow(max(dot(N, H), 0.0), 260.0);
      float specBroad = pow(max(dot(N, H), 0.0), 28.0);

      // Пена: гребни волн + полосы течения + береговой прибой
      float foamNoise = fbm(worldP * 0.045 - vec2(t * 0.35, t * 0.12));
      float crestFoam = smoothstep(0.58, 0.95, w0.w * 0.85 + r0 * 0.45) * 0.55;
      float streakFoam = smoothstep(0.66, 0.86, foamNoise) * 0.24;
      float shoreFoam = (
        smoothstep(28.0, 0.0, abs(shoreDist - 6.0)) * 0.72 +
        smoothstep(85.0, 0.0, max(0.0, shoreDist)) * foamNoise * 0.65
      ) * step(-120.0, shoreDist);

      float foam = clamp(max(crestFoam + streakFoam, shoreFoam), 0.0, 0.92);
      vec3 foamCol = mix(vec3(0.84, 0.94, 0.98), vec3(1.0, 0.99, 0.97), foamNoise);

      vec3 color = baseWater * (0.52 + 0.55 * diff);
      color += vec3(0.12, 0.55, 0.62) * sss * 0.45;
      color = mix(color, envRefl, clamp(fresnel * 0.82, 0.0, 0.88));
      color = mix(color, foamCol, foam);
      color += uSunColor * (specSharp * 2.1 + specBroad * 0.18);

      gl_FragColor = vec4(color, 1.0);
    }
  `;

  function biomeCode(bio) {
    if (bio === 'volcano') return 1;
    if (bio === 'glacier' || bio === 'snow') return 2;
    if (bio === 'swamp') return 3;
    return 0;
  }

  let renderer = null, scene = null, camera = null, uniforms = null, canvas = null;
  let lastW = 0, lastH = 0, lastDpr = 0, initFailed = false;

  function ensureInit(W, H) {
    if (initFailed) return false;
    if (renderer) return true;
    if (!THREE || !THREE.WebGLRenderer) {
      initFailed = true;
      return false;
    }

    try {
      canvas = document.createElement('canvas');
      canvas.id = 'threeOceanCanvas';
      canvas.style.cssText = [
        'position:fixed',
        'inset:0',
        'width:100%',
        'height:100%',
        'pointer-events:none',
        'z-index:0'
      ].join(';');

      const mainCanvas = document.getElementById('c');
      if (mainCanvas && mainCanvas.parentNode) {
        mainCanvas.style.position = mainCanvas.style.position || 'relative';
        mainCanvas.style.zIndex = mainCanvas.style.zIndex || '1';
        mainCanvas.style.background = 'transparent';
        mainCanvas.parentNode.insertBefore(canvas, mainCanvas);
      } else {
        document.body.prepend(canvas);
      }

      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        powerPreference: 'high-performance',
        alpha: false
      });

      scene = new THREE.Scene();
      camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

      const islandVecs = Array.from({ length: MAX_ISLANDS }, () => new THREE.Vector4(0, 0, 0, 0));
      const islandMeta = Array.from({ length: MAX_ISLANDS }, () => new THREE.Vector4(0, 0.82, 0, 0));

      uniforms = {
        uResolution: { value: new THREE.Vector2(W || 1, H || 1) },
        uOceanOffset: { value: new THREE.Vector2(0, 0) },
        uZoom: { value: 1 },
        uTime: { value: 0 },
        uQuality: { value: 1 },
        uSunDir: { value: new THREE.Vector3(0.56, 0.62, 0.55).normalize() },
        uSunColor: { value: new THREE.Color('#fff1cf') },
        uDeepColor: { value: new THREE.Color('#063652') },
        uShallowColor: { value: new THREE.Color('#137b94') },
        uSkyZenith: { value: new THREE.Color('#479bc4') },
        uSkyHorizon: { value: new THREE.Color('#cbeaf5') },
        uIslandCount: { value: 0 },
        uIslands: { value: islandVecs },
        uIslandMeta: { value: islandMeta }
      };

      const material = new THREE.ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        uniforms,
        depthWrite: false,
        depthTest: false
      });

      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
      scene.add(quad);
      return true;
    } catch (e) {
      initFailed = true;
      return false;
    }
  }

  function resizeIfNeeded(W, H) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (W === lastW && H === lastH && dpr === lastDpr) return;
    lastW = W;
    lastH = H;
    lastDpr = dpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    uniforms.uResolution.value.set(W * dpr, H * dpr);
  }

  function syncIslands(islands, travel, driftY) {
    if (!Array.isArray(islands)) {
      uniforms.uIslandCount.value = 0;
      return;
    }
    let count = 0;
    for (let i = 0; i < islands.length && count < MAX_ISLANDS; i++) {
      const isl = islands[i];
      if (!isl) continue;
      const wx = (isl.wx != null ? isl.wx : (isl.x || 0) + travel);
      const wy = (isl.y || 0) + driftY;
      uniforms.uIslands.value[count].set(wx, wy, isl.r || 400, isl.seed || i * 13.7);
      uniforms.uIslandMeta.value[count].set(biomeCode(isl.bio), 0.82, 0, 0);
      count++;
    }
    uniforms.uIslandCount.value = count;
  }

  window.RaftWaterThree = {
    draw(state) {
      if (!state || !ensureInit(state.W, state.H)) return false;
      resizeIfNeeded(state.W, state.H);

      const qMap = { high: 1.0, med: 0.72, low: 0.45 };
      uniforms.uQuality.value = qMap[state.quality] != null ? qMap[state.quality] : 1.0;
      uniforms.uTime.value = state.tm || 0;
      uniforms.uZoom.value = state.ZOOM || 1;

      const driftY = state.driftY || 0;
      const camX = (state.cam && state.cam.x) || 0;
      const camY = (state.cam && state.cam.y) || 0;
      const travel = state.travel || 0;

      uniforms.uOceanOffset.value.set(camX + travel, camY + driftY);
      syncIslands(state.islands, travel, driftY);

      renderer.render(scene, camera);
      return true;
    }
  };
})();