/**
 * HLM Xiaoxiang Painterly Scene Engine (meadow_bamboo.js)
 * Zero-dependency WebGL2 Instanced Scene + 2D Spring-Fluid Touch Field +
 * 4-Sector Anisotropic Kuwahara Brushstroke Filter + Xuan Paper Grain
 * (with automatic 2D Canvas fallback & IntersectionObserver power-saving).
 */
(function (global) {
  'use strict';

  const PALETTES = {
    dawn: {
      skyTop: [0.855, 0.882, 0.862],
      skyMid: [0.918, 0.902, 0.855],
      skyLow: [0.962, 0.938, 0.886],
      sunColor: [1.00, 0.90, 0.72],
      sunPos: [0.76, 0.68],
      mistColor: [0.957, 0.941, 0.906],
      hillFar: [0.690, 0.752, 0.735],
      hillMid: [0.515, 0.618, 0.584],
      slopeDark: [0.165, 0.278, 0.224],
      slopeLight: [0.395, 0.518, 0.408],
      bambooNear: [0.125, 0.235, 0.188],
      bambooMid: [0.235, 0.368, 0.302],
      bambooFar: [0.490, 0.576, 0.545],
      petalA: [0.935, 0.685, 0.715],
      petalB: [0.985, 0.910, 0.918],
      night: 0.0,
      isDarkText: true
    },
    day: {
      skyTop: [0.780, 0.858, 0.838],
      skyMid: [0.890, 0.922, 0.878],
      skyLow: [0.965, 0.945, 0.882],
      sunColor: [1.00, 0.94, 0.76],
      sunPos: [0.73, 0.76],
      mistColor: [0.948, 0.942, 0.905],
      hillFar: [0.605, 0.718, 0.688],
      hillMid: [0.398, 0.558, 0.498],
      slopeDark: [0.145, 0.285, 0.210],
      slopeLight: [0.435, 0.575, 0.415],
      bambooNear: [0.110, 0.248, 0.182],
      bambooMid: [0.215, 0.392, 0.296],
      bambooFar: [0.445, 0.568, 0.518],
      petalA: [0.945, 0.695, 0.720],
      petalB: [0.992, 0.925, 0.930],
      night: 0.0,
      isDarkText: true
    },
    dusk: {
      skyTop: [0.765, 0.655, 0.648],
      skyMid: [0.885, 0.735, 0.655],
      skyLow: [0.955, 0.842, 0.725],
      sunColor: [1.00, 0.74, 0.48],
      sunPos: [0.80, 0.46],
      mistColor: [0.938, 0.865, 0.795],
      hillFar: [0.628, 0.576, 0.582],
      hillMid: [0.425, 0.432, 0.428],
      slopeDark: [0.158, 0.215, 0.182],
      slopeLight: [0.388, 0.425, 0.318],
      bambooNear: [0.125, 0.185, 0.156],
      bambooMid: [0.248, 0.305, 0.258],
      bambooFar: [0.485, 0.478, 0.468],
      petalA: [0.945, 0.635, 0.595],
      petalB: [0.990, 0.865, 0.795],
      night: 0.15,
      isDarkText: true
    },
    night: {
      skyTop: [0.058, 0.095, 0.135],
      skyMid: [0.098, 0.155, 0.208],
      skyLow: [0.148, 0.222, 0.272],
      sunColor: [0.78, 0.88, 0.98],
      sunPos: [0.77, 0.74],
      mistColor: [0.118, 0.178, 0.224],
      hillFar: [0.135, 0.205, 0.252],
      hillMid: [0.095, 0.158, 0.192],
      slopeDark: [0.048, 0.092, 0.098],
      slopeLight: [0.112, 0.198, 0.185],
      bambooNear: [0.038, 0.078, 0.082],
      bambooMid: [0.078, 0.148, 0.148],
      bambooFar: [0.142, 0.225, 0.245],
      petalA: [0.88, 0.95, 0.62],
      petalB: [1.00, 0.98, 0.82],
      night: 1.0,
      isDarkText: false
    }
  };

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerp3(a, b, t, out) {
    out[0] = lerp(a[0], b[0], t);
    out[1] = lerp(a[1], b[1], t);
    out[2] = lerp(a[2], b[2], t);
    return out;
  }

  /**
   * 2D Spring-Damper + Diffusion Touch Velocity Grid (inspired by ardia.dev)
   */
  class TouchField {
    constructor(cols, rows) {
      this.cols = cols;
      this.rows = rows;
      this.field = new Float32Array(cols * rows * 4); // x: dx, y: dy, z: glow, w: hold
      this.vel = new Float32Array(cols * rows * 2);
      this.bytes = new Uint8Array(cols * rows * 4);
      this.prev = { u: 0, v: 0, active: false };
      this.hasTouched = false;
    }

    step(dt, pointer, width, height) {
      const { cols, rows, field, vel, bytes, prev } = this;
      const cdt = Math.min(0.05, Math.max(0.001, dt));
      let vx = 0, vy = 0;
      if (pointer.active && prev.active) {
        vx = ((pointer.u - prev.u) * width) / cdt;
        vy = ((pointer.v - prev.v) * height) / cdt;
      }
      prev.u = pointer.u;
      prev.v = pointer.v;
      prev.active = pointer.active;

      const speed = Math.min(Math.hypot(vx, vy), 2600);
      const radiusPx = 115 * (1 + Math.min(speed / 2200, 0.55));
      const vScale = speed > 2 ? Math.min(speed / 750, 1.8) / speed : 0;
      const glowDecay = Math.exp(-cdt / 1.45);

      for (let r = 0; r < rows; r++) {
        const uvY = (r + 0.5) / rows;
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const f4 = idx * 4;
          const v2 = idx * 2;
          const uvX = (c + 0.5) / cols;

          let pushX = 0, pushY = 0, w = 0;
          if (pointer.active) {
            const dx = (uvX - pointer.u) * width;
            const dy = (uvY - pointer.v) * height;
            const dist = Math.hypot(dx, dy);
            if (dist < radiusPx) {
              const t = 1 - dist / radiusPx;
              w = t * t * (3 - 2 * t);
              const core = Math.min(1, dist / (radiusPx * 0.16));
              const mag = 0.92 * w * core;
              const inv = 1 / (dist || 1);
              pushX = dx * inv * mag;
              pushY = dy * inv * mag;
            }
          }

          const left = c > 0 ? f4 - 4 : f4;
          const right = c < cols - 1 ? f4 + 4 : f4;
          const down = r > 0 ? f4 - cols * 4 : f4;
          const up = r < rows - 1 ? f4 + cols * 4 : f4;

          const activeCell = w > 0.02;
          const stiff = activeCell ? 38 + 210 * w : 26;
          const damp = activeCell ? 9.5 + 18 * Math.sqrt(w) : 7.8;

          for (let k = 0; k < 2; k++) {
            const cur = field[f4 + k];
            const avg = 0.25 * (field[left + k] + field[right + k] + field[down + k] + field[up + k]);
            const target = k === 0 ? pushX : pushY;
            const sweep = (k === 0 ? vx : vy) * vScale * w * 0.85;
            const acc = stiff * (target - cur) - damp * vel[v2 + k] + 5.5 * (avg - cur);
            vel[v2 + k] += (acc + sweep * 22) * cdt;
            const next = Math.max(-1.0, Math.min(1.0, cur + vel[v2 + k] * cdt));
            field[f4 + k] = next;
          }

          const g = Math.max(field[f4 + 2] * glowDecay, w * w);
          field[f4 + 2] = g < 0.003 ? 0 : g;

          bytes[f4] = Math.max(0, Math.min(255, Math.round((field[f4] * 0.5 + 0.5) * 255)));
          bytes[f4 + 1] = Math.max(0, Math.min(255, Math.round((field[f4 + 1] * 0.5 + 0.5) * 255)));
          bytes[f4 + 2] = Math.max(0, Math.min(255, Math.round(field[f4 + 2] * 255)));
          bytes[f4 + 3] = 255;
        }
      }
    }
  }

  const COMMON_GLSL = `#version 300 es
precision highp float;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  ) * 2.0 - 1.0;
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    s += a * valueNoise(p);
    p = rot * p * 2.03 + vec2(3.7, 1.9);
    a *= 0.5;
  }
  return s;
}

vec4 packFlow(vec2 dir, float radius) {
  float len = length(dir);
  vec2 n = len > 1e-4 ? dir / len : vec2(1.0, 0.0);
  float c = clamp(len, 0.0, 1.0);
  // Double-angle encoding so opposite directions share the same brushstroke axis
  float ang = atan(n.y, n.x) * 2.0;
  vec2 dbl = vec2(cos(ang), sin(ang)) * c;
  return vec4(dbl * 0.5 + 0.5, clamp(radius, 0.0, 1.0), 1.0);
}

float slopeGroundY(float x) {
  // Gently rolling courtyard mound higher on the right (Xiaoxiang bamboo terrace)
  float wave = 0.048 * sin(x * 3.6 - 0.8) + 0.024 * cos(x * 7.2 + 1.1);
  float riseRight = 0.115 * smoothstep(0.22, 1.05, x);
  float riseLeft = 0.035 * (1.0 - smoothstep(0.0, 0.28, x));
  return 0.135 + wave + riseRight + riseLeft;
}
`;

  const BG_VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

  const BG_FRAG = `${COMMON_GLSL}
in vec2 vUv;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyLow;
uniform vec3 uSunColor;
uniform vec2 uSunPos;
uniform vec3 uMistColor;
uniform vec3 uHillFar;
uniform vec3 uHillMid;
uniform vec3 uSlopeDark;
uniform vec3 uSlopeLight;
uniform float uNight;
uniform vec4 uKeepOut; // xy = min uv, zw = max uv
uniform sampler2D uTouch;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outFlow;

void main() {
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = vec2(vUv.x * aspect, vUv.y);

  // 1. Song-dynasty banded mineral sky wash
  float wobble = fbm(vec2(p.x * 1.4 + uTime * 0.012, vUv.y * 3.2)) * 0.032;
  float h = clamp(vUv.y + wobble, 0.0, 1.0);
  float bands = 8.0;
  float bp = h * bands;
  float bh = clamp((floor(bp) + smoothstep(0.72, 1.0, fract(bp)) + 0.4) / bands, 0.0, 1.0);
  float mh = mix(h, bh, 0.62);

  vec3 col = mix(uSkyLow, uSkyMid, smoothstep(0.08, 0.52, mh));
  col = mix(col, uSkyTop, smoothstep(0.48, 0.98, mh));

  // 2. Sun / Cold Moon disc & halo
  vec2 sunDelta = vec2((vUv.x - uSunPos.x) * aspect, vUv.y - uSunPos.y);
  float sunDist = length(sunDelta);
  float discR = mix(0.056, 0.044, uNight);
  float disc = 1.0 - smoothstep(discR * 0.86, discR * 1.06, sunDist);
  float halo = exp(-sunDist * 5.2) * 0.42 + exp(-sunDist * 16.0) * 0.35;
  col += uSunColor * (halo * mix(0.65, 0.52, uNight) + disc * mix(0.55, 0.88, uNight));

  // Soft drifting scroll clouds
  float cloud = fbm(vec2(p.x * 1.8 - uTime * 0.016, vUv.y * 5.2 + 2.1));
  float cloudMask = smoothstep(0.12, 0.55, cloud) * smoothstep(0.28, 0.62, vUv.y) * (1.0 - smoothstep(0.75, 0.98, vUv.y));
  col = mix(col, mix(uMistColor, uSunColor, 0.22), cloudMask * mix(0.36, 0.16, uNight));

  vec2 flowDir = vec2(1.0, 0.05 * sin(p.x * 2.0));
  float flowRad = 0.85;

  // 3. Far misty mountain range (远岫青黛)
  float farH = 0.36 + 0.075 * sin(vUv.x * 4.2 + 0.4) + 0.055 * fbm(vec2(vUv.x * 3.8 + 1.2, 0.7));
  farH += 0.06 * smoothstep(0.42, 0.98, vUv.x);
  if (vUv.y < farH) {
    float depthT = clamp((farH - vUv.y) / 0.22, 0.0, 1.0);
    float wash = fbm(vec2(p.x * 5.0, vUv.y * 7.0));
    vec3 fCol = mix(uHillFar * (1.04 + 0.06 * wash), uMistColor, smoothstep(0.15, 0.95, depthT) * 0.78);
    float edgeSoft = smoothstep(0.0, 0.007, farH - vUv.y);
    col = mix(col, fCol, edgeSoft * 0.88);
    flowDir = vec2(0.95, 0.22 * cos(vUv.x * 4.2));
    flowRad = 0.92;
  }

  // 4. Mid celadon ridge + subtle garden wall/rockery silhouette on right (潇湘粉垣太湖石意象)
  float midH = 0.265 + 0.058 * sin(vUv.x * 5.5 - 1.3) + 0.042 * fbm(vec2(vUv.x * 6.5 + 4.3, 2.1));
  midH += 0.075 * smoothstep(0.50, 0.95, vUv.x);
  if (vUv.y < midH) {
    float dt = clamp((midH - vUv.y) / 0.18, 0.0, 1.0);
    float tex = fbm(vec2(p.x * 9.0, vUv.y * 11.0));
    vec3 mCol = uHillMid * (0.94 + 0.14 * tex);
    // Valley mist rising at base of mid hills
    mCol = mix(mCol, uMistColor, smoothstep(0.12, 0.88, dt) * 0.72);
    float edge = smoothstep(0.0, 0.005, midH - vUv.y);
    col = mix(col, mCol, edge * 0.92);
    flowDir = vec2(0.92, -0.25 * sin(vUv.x * 5.5));
    flowRad = 0.78;
  }

  // 5. Foreground rolling Xiaoxiang courtyard bank
  float gH = slopeGroundY(vUv.x);
  if (vUv.y < gH + 0.006) {
    float gEdge = smoothstep(-0.004, 0.006, gH - vUv.y);
    float relY = clamp((gH - vUv.y) / max(gH, 0.01), 0.0, 1.0);
    float patchN = fbm(vec2(p.x * 7.5, vUv.y * 12.0));
    float strokeN = fbm(vec2(p.x * 22.0 + 3.0, vUv.y * 16.0));
    vec3 turf = mix(uSlopeLight, uSlopeDark, smoothstep(-0.25, 0.55, relY * 0.85 - patchN * 0.45));
    turf *= 0.92 + 0.16 * strokeN;

    // Subtle pointer touch glow on the moss slope
    vec4 tSample = texture(uTouch, vUv);
    turf += uSunColor * tSample.b * mix(0.14, 0.25, uNight);

    col = mix(col, turf, gEdge);
    float slopeDx = slopeGroundY(vUv.x + 0.01) - gH;
    flowDir = normalize(vec2(0.01, slopeDx));
    flowRad = 0.68;
  }

  // Rising valley mist ribbon between slope and mid hills
  float mistBand = exp(-pow((vUv.y - (gH + 0.035)) / 0.075, 2.0));
  float mistDrift = 0.55 + 0.45 * fbm(vec2(p.x * 2.8 - uTime * 0.025, vUv.y * 6.0));
  col = mix(col, uMistColor, mistBand * mistDrift * mix(0.54, 0.32, uNight));

  // Keep-out veil behind editorial title & search bar for effortless legibility
  vec2 koCenter = 0.5 * (uKeepOut.xy + uKeepOut.zw);
  vec2 koHalf = max(vec2(0.05), 0.5 * (uKeepOut.zw - uKeepOut.xy));
  vec2 koD = max(abs(vUv - koCenter) - koHalf * 0.72, 0.0) / vec2(0.16, 0.14);
  float koMask = 1.0 - smoothstep(0.0, 1.0, length(koD));
  col = mix(col, uMistColor, koMask * mix(0.58, 0.46, uNight));

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  outFlow = packFlow(flowDir, flowRad);
}
`;

  /**
   * Instanced Grass / Moss Tufts along the Foreground Slope
   * Instance layout: aInst0 = (rootX, rootY, heightUv, widthPx), aInst1 = (tilt, phase, colorMix, layer)
   */
  const TURF_VERT = `${COMMON_GLSL}
layout(location = 0) in vec2 aPos; // x in [-0.5, 0.5], y in [0, 1]
layout(location = 1) in vec4 aInst0;
layout(location = 2) in vec4 aInst1;

uniform vec2 uRes;
uniform float uTime;
uniform sampler2D uTouch;

out float vT;
out float vSide;
out float vMix;
out float vGlow;
out float vLayer;
out vec2 vTangent;

void main() {
  float rx = aInst0.x;
  float ry = aInst0.y;
  float h = aInst0.z;
  float wPx = aInst0.w;
  float baseTilt = aInst1.x;
  float phase = aInst1.y;
  vMix = aInst1.z;
  vLayer = aInst1.w;

  float t = aPos.y;
  vT = t;
  vSide = aPos.x * 2.0;

  // Sample 2D spring touch field near blade mid-height
  vec2 sampleUv = clamp(vec2(rx, ry + h * 0.45), 0.02, 0.98);
  vec4 tf = texture(uTouch, sampleUv);
  vec2 push = (tf.xy - 0.5) * 2.0;
  vGlow = tf.z;

  // Meditative, slow courtyard breeze (清风徐来，沉静不晃) + responsive touch parting
  float wind = sin(uTime * 0.58 + rx * 7.5 + phase) * 0.068
             + sin(uTime * 1.15 + rx * 14.0 - phase * 0.7) * 0.024
             + valueNoise(vec2(rx * 5.0 - uTime * 0.14, ry * 5.0)) * 0.055;

  float angle = baseTilt + wind + push.x * 0.82;
  float bend = angle * t * t;
  float aspect = uRes.x / max(uRes.y, 1.0);

  float ht = h * t;
  vec2 spine = vec2(rx + sin(bend) * ht / aspect, ry + cos(bend) * ht * (1.0 - 0.12 * abs(push.y)));
  vec2 tang = normalize(vec2(sin(bend) / aspect, cos(bend)));
  vec2 norm = vec2(-tang.y, tang.x);

  float taper = (1.0 - t * 0.88) * (0.55 + 0.45 * sin(t * 3.14159));
  vec2 offsetUv = norm * (aPos.x * wPx * taper) / uRes;

  vTangent = tang;
  vec2 finalUv = spine + offsetUv;
  gl_Position = vec4(finalUv * 2.0 - 1.0, 0.0, 1.0);
}
`;

  const TURF_FRAG = `${COMMON_GLSL}
in float vT;
in float vSide;
in float vMix;
in float vGlow;
in float vLayer;
in vec2 vTangent;

uniform vec3 uSlopeDark;
uniform vec3 uSlopeLight;
uniform vec3 uSunColor;
uniform vec3 uMistColor;
uniform float uNight;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outFlow;

void main() {
  vec3 base = mix(uSlopeDark * 0.88, uSlopeLight * 1.14, clamp(vT * 0.78 + vMix * 0.35, 0.0, 1.0));
  // Subtle sunlit tip & cylindrical ridge
  base += uSunColor * (pow(vT, 2.2) * mix(0.14, 0.08, uNight) + vGlow * 0.24);
  base *= 0.92 + 0.12 * (1.0 - abs(vSide));
  base = mix(uMistColor, base, mix(0.55, 0.96, vLayer));

  outColor = vec4(clamp(base, 0.0, 1.0), 1.0);
  outFlow = packFlow(vTangent, 0.42);
}
`;

  /**
   * Instanced Xiaoxiang Bamboo Culms (分段湘妃/青竹竿)
   * Instance: aCulm0 = (rootX, rootY, heightUv, widthPx), aCulm1 = (lean, phase, stiffness, depthLayer), aCulm2 = (segments, seed, keepFade, 0)
   */
  const CULM_VERT = `${COMMON_GLSL}
layout(location = 0) in vec2 aPos; // x in [-0.5, 0.5], y in [0, 1]
layout(location = 1) in vec4 aCulm0;
layout(location = 2) in vec4 aCulm1;
layout(location = 3) in vec4 aCulm2;

uniform vec2 uRes;
uniform float uTime;
uniform sampler2D uTouch;

out float vT;
out float vX;
out float vDepth;
out float vSegs;
out float vSeed;
out float vGlow;
out float vKeepFade;
out vec2 vTangent;

void main() {
  float rx = aCulm0.x;
  float ry = aCulm0.y;
  float h = aCulm0.z;
  float wPx = aCulm0.w;
  float lean = aCulm1.x;
  float phase = aCulm1.y;
  float flex = aCulm1.z;
  vDepth = aCulm1.w;
  vSegs = aCulm2.x;
  vSeed = aCulm2.y;
  vKeepFade = aCulm2.z;

  float t = aPos.y;
  vT = t;
  vX = aPos.x * 2.0;

  vec2 tUv = clamp(vec2(rx, ry + h * clamp(t, 0.2, 0.78)), 0.02, 0.98);
  vec4 tf = texture(uTouch, tUv);
  vec2 push = (tf.xy - 0.5) * 2.0;
  vGlow = tf.z;

  // Slow, poised bamboo breathing + silky cursor parting
  float gust = sin(uTime * 0.44 + rx * 4.8 + phase) * 0.026
             + sin(uTime * 0.92 + rx * 8.2 - phase * 0.6) * 0.010
             + valueNoise(vec2(rx * 3.2 - uTime * 0.10, 1.7)) * 0.020;

  float sway = (lean + (gust + push.x * 0.34) * flex) * pow(t, 1.45);
  float aspect = uRes.x / max(uRes.y, 1.0);
  float ht = h * t;

  vec2 spine = vec2(rx + sin(sway) * ht / aspect, ry + cos(sway) * ht);
  vec2 dSpine = normalize(vec2(sin(sway) * 1.45 / aspect, cos(sway)));
  vec2 normal = vec2(-dSpine.y, dSpine.x);

  // Slight bamboo node flare at joint rings
  float nodePos = fract(t * vSegs);
  float nodeDist = min(nodePos, 1.0 - nodePos) * vSegs;
  float nodeFlare = 1.0 + 0.16 * exp(-nodeDist * 26.0);
  float taper = mix(1.0, 0.46, t) * nodeFlare;

  vec2 finalUv = spine + normal * (aPos.x * wPx * taper) / uRes;
  vTangent = dSpine;
  gl_Position = vec4(finalUv * 2.0 - 1.0, 0.0, 1.0);
}
`;

  const CULM_FRAG = `${COMMON_GLSL}
in float vT;
in float vX;
in float vDepth;
in float vSegs;
in float vSeed;
in float vGlow;
in float vKeepFade;
in vec2 vTangent;

uniform vec3 uBambooNear;
uniform vec3 uBambooMid;
uniform vec3 uBambooFar;
uniform vec3 uSunColor;
uniform vec3 uMistColor;
uniform vec3 uSlopeLight;
uniform vec2 uFbRes;
uniform vec4 uKeepOut;
uniform float uNight;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outFlow;

void main() {
  vec2 screenUv = gl_FragCoord.xy / uFbRes;
  vec3 base = vDepth < 0.38
    ? mix(uBambooFar, uBambooMid, vDepth / 0.38)
    : mix(uBambooMid, uBambooNear, (vDepth - 0.38) / 0.62);

  // Cylindrical mineral-ink shading (brighter toward sun side + subtle hollow sheen)
  float cyl = sqrt(max(0.0, 1.0 - vX * vX));
  float rim = smoothstep(0.15, 0.92, vX) * 0.28;
  vec3 col = base * (0.78 + 0.30 * cyl) + uSunColor * rim * mix(0.26, 0.18, uNight);

  // Authentic ink bamboo joint ring (竹节双钩点染)
  float segF = fract(vT * vSegs);
  float joint = exp(-pow((segF - 0.02) * 38.0, 2.0)) + exp(-pow((segF - 0.98) * 38.0, 2.0));
  float jointHighlight = exp(-pow((segF - 0.055) * 32.0, 2.0));
  col *= 1.0 - joint * 0.42;
  col += uSunColor * jointHighlight * 0.12;

  // Dry-brush vertical fiber striation (飞白笔意)
  float fiber = valueNoise(vec2(vX * 9.0 + vSeed * 13.0, vT * 42.0));
  col *= 0.94 + 0.10 * fiber;
  col += uSunColor * vGlow * 0.20;

  // Depth wash: blend toward dark mossy haze near bottom slope, warm mist higher up
  vec3 fogTarget = mix(mix(uSlopeLight * 0.72, uMistColor, 0.25), uMistColor, smoothstep(0.12, 0.34, screenUv.y));
  float atm = clamp((1.0 - vDepth) * 0.66 + (1.0 - vKeepFade) * 0.44, 0.0, 0.88);

  // Soft keep-out mist veil behind editorial text & search box
  vec2 koCenter = 0.5 * (uKeepOut.xy + uKeepOut.zw);
  vec2 koHalf = max(vec2(0.04), 0.5 * (uKeepOut.zw - uKeepOut.xy));
  vec2 koD = max(abs(screenUv - koCenter) - koHalf * 0.88, 0.0) / vec2(0.10, 0.10);
  float koVeil = (1.0 - smoothstep(0.0, 1.0, length(koD))) * 0.78;

  col = mix(col, fogTarget, atm);
  col = mix(col, uMistColor, koVeil);

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  outFlow = packFlow(vTangent, 0.26);
}
`;

  /**
   * Instanced Painterly Bamboo Leaves (个字/介字攒簇竹叶)
   * Attached to exact parent culm sway so leaves never detach!
   * aLeaf0 = (culmRx, culmRy, culmH, attachRatio)
   * aLeaf1 = (culmLean, culmPhase, culmFlex, depth)
   * aLeaf2 = (leafLenPx, leafWidPx, leafAngle, flutterPhase)
   */
  const LEAF_VERT = `${COMMON_GLSL}
layout(location = 0) in vec2 aPos; // x in [-0.5, 0.5], y in [0, 1]
layout(location = 1) in vec4 aLeaf0;
layout(location = 2) in vec4 aLeaf1;
layout(location = 3) in vec4 aLeaf2;

uniform vec2 uRes;
uniform float uTime;
uniform sampler2D uTouch;

out float vT;
out float vX;
out float vDepth;
out float vGlow;
out float vTone;
out vec2 vTangent;

void main() {
  float rx = aLeaf0.x;
  float ry = aLeaf0.y;
  float ch = aLeaf0.z;
  float ratio = aLeaf0.w;

  float lean = aLeaf1.x;
  float cPhase = aLeaf1.y;
  float flex = aLeaf1.z;
  vDepth = aLeaf1.w;

  float lenPx = aLeaf2.x;
  float widPx = aLeaf2.y;
  float baseAng = aLeaf2.z;
  float fPhase = aLeaf2.w;

  float aspect = uRes.x / max(uRes.y, 1.0);

  // Match parent culm anchor position exactly
  vec2 tUv = clamp(vec2(rx, ry + ch * clamp(ratio, 0.2, 0.78)), 0.02, 0.98);
  vec4 tf = texture(uTouch, tUv);
  vec2 push = (tf.xy - 0.5) * 2.0;

  float gust = sin(uTime * 0.44 + rx * 4.8 + cPhase) * 0.026
             + sin(uTime * 0.92 + rx * 8.2 - cPhase * 0.6) * 0.010
             + valueNoise(vec2(rx * 3.2 - uTime * 0.10, 1.7)) * 0.020;
  float sway = (lean + (gust + push.x * 0.34) * flex) * pow(ratio, 1.45);
  float hAt = ch * ratio;
  vec2 anchorUv = vec2(rx + sin(sway) * hAt / aspect, ry + cos(sway) * hAt);

  // Local touch sample right at the leaf cluster for crisp individual rustle
  vec4 ltf = texture(uTouch, clamp(anchorUv, 0.02, 0.98));
  vec2 lPush = (ltf.xy - 0.5) * 2.0;
  vGlow = max(tf.z, ltf.z);

  float flutter = sin(uTime * 0.98 + fPhase + rx * 10.0) * 0.036
                + sin(uTime * 1.85 - fPhase * 1.3) * 0.015;
  float ang = baseAng + sway * 1.20 + flutter + lPush.x * 0.62 - lPush.y * 0.22;

  float t = aPos.y;
  vT = t;
  vX = aPos.x * 2.0;
  vTone = fract(fPhase * 0.3183);

  // Classic Chinese calligraphy bamboo leaf silhouette: sharp petiole -> full belly -> lance tip + natural gravity droop
  vec2 dirPx = vec2(sin(ang), -cos(ang));
  vec2 perpPx = vec2(-dirPx.y, dirPx.x);

  float profile = sin(pow(t, 0.72) * 3.14159265) * (1.0 - 0.22 * t);
  vec2 posPx = dirPx * (t * lenPx) + perpPx * (aPos.x * widPx * profile);
  posPx.y -= (t * t) * lenPx * 0.24;

  vTangent = normalize(vec2(dirPx.x, dirPx.y));
  vec2 finalUv = anchorUv + posPx / uRes;
  gl_Position = vec4(finalUv * 2.0 - 1.0, 0.0, 1.0);
}
`;

  const LEAF_FRAG = `${COMMON_GLSL}
in float vT;
in float vX;
in float vDepth;
in float vGlow;
in float vTone;
in vec2 vTangent;

uniform vec3 uBambooNear;
uniform vec3 uBambooMid;
uniform vec3 uBambooFar;
uniform vec3 uSlopeLight;
uniform vec3 uSunColor;
uniform vec3 uMistColor;
uniform vec2 uFbRes;
uniform vec4 uKeepOut;
uniform float uNight;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outFlow;

void main() {
  vec2 screenUv = gl_FragCoord.xy / uFbRes;
  vec3 darkB = vDepth < 0.38
    ? mix(uBambooFar, uBambooMid, vDepth / 0.38)
    : mix(uBambooMid, uBambooNear, (vDepth - 0.38) / 0.62);

  // Mineral celadon variation across young & mature bamboo leaves
  vec3 young = mix(darkB, uSlopeLight * 1.16, 0.42 * vTone);
  vec3 col = mix(darkB * 0.92, young * 1.12, smoothstep(0.08, 0.88, vT));

  // Center vein & sunlit edge
  float vein = exp(-abs(vX) * 6.5) * 0.10;
  col += uSunColor * (vein + pow(vT, 1.8) * mix(0.14, 0.08, uNight) + vGlow * 0.26);

  vec3 fogTarget = mix(mix(uSlopeLight * 0.78, uMistColor, 0.25), uMistColor, smoothstep(0.12, 0.34, screenUv.y));
  float atm = clamp((1.0 - vDepth) * 0.64, 0.0, 0.84);

  vec2 koCenter = 0.5 * (uKeepOut.xy + uKeepOut.zw);
  vec2 koHalf = max(vec2(0.04), 0.5 * (uKeepOut.zw - uKeepOut.xy));
  vec2 koD = max(abs(screenUv - koCenter) - koHalf * 0.88, 0.0) / vec2(0.10, 0.10);
  float koVeil = (1.0 - smoothstep(0.0, 1.0, length(koD))) * 0.80;

  col = mix(col, fogTarget, atm);
  col = mix(col, uMistColor, koVeil);

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  outFlow = packFlow(vTangent, 0.30);
}
`;

  /**
   * Drifting Crabapple Petals / Night Fireflies (落英 / 流萤)
   * aPet = (seedX, seedY, sizePx, speedSeed)
   */
  const PETAL_VERT = `${COMMON_GLSL}
layout(location = 0) in vec2 aPos; // [-1, 1]^2 quad
layout(location = 1) in vec4 aPet;

uniform vec2 uRes;
uniform float uTime;
uniform float uNight;
uniform sampler2D uTouch;

out vec2 vLocal;
out float vSeed;
out float vGlow;

void main() {
  float sx = aPet.x;
  float sy = aPet.y;
  float sz = aPet.z;
  float sp = aPet.w;
  vSeed = sp;
  vLocal = aPos;

  // Slow, dreamy petal drift (day) & floating fireflies (night)
  float cycleX = fract(sx - uTime * (0.0085 + 0.0065 * sp) + sin(uTime * 0.26 + sp * 6.2) * 0.032);
  float fallY = fract(sy - uTime * mix(0.012 + 0.008 * sp, -0.0045 - 0.0035 * sp, uNight));
  float waveY = sin(uTime * 0.62 + sp * 9.4 + cycleX * 6.0) * 0.020;
  vec2 centerUv = vec2(cycleX, clamp(fallY + waveY, 0.04, 0.96));

  vec4 tf = texture(uTouch, centerUv);
  vec2 push = (tf.xy - 0.5) * 2.0;
  vGlow = tf.z;
  centerUv += push * 0.042;

  float rot = uTime * (0.48 + 0.42 * sp) + sp * 6.28 + push.x * 1.8;
  float c = cos(rot), s = sin(rot);
  float flip = mix(0.48 + 0.52 * abs(cos(uTime * 0.72 + sp * 5.0)), 1.0, uNight);
  vec2 p = vec2(aPos.x * flip, aPos.y);
  vec2 rPos = vec2(p.x * c - p.y * s, p.x * s + p.y * c) * sz * (1.0 + vGlow * 0.35);

  vec2 uv = centerUv + rPos / uRes;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}
`;

  const PETAL_FRAG = `${COMMON_GLSL}
in vec2 vLocal;
in float vSeed;
in float vGlow;

uniform vec3 uPetalA;
uniform vec3 uPetalB;
uniform float uNight;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outFlow;

void main() {
  if (uNight > 0.5) {
    // Soft circular glowing firefly in night mode (zero quad clipping)
    float d = length(vLocal);
    if (d > 0.98) discard;
    float pulse = 0.55 + 0.45 * sin(vSeed * 31.0);
    float falloff = (1.0 - smoothstep(0.18, 0.96, d));
    float core = falloff * falloff * (0.78 + 0.45 * pulse + vGlow * 0.6);
    if (core < 0.02) discard;
    vec3 col = mix(uPetalA, uPetalB, clamp(1.0 - d * 1.2, 0.0, 1.0));
    outColor = vec4(col, clamp(core, 0.0, 0.92));
    outFlow = packFlow(vec2(1.0, 0.0), 0.10);
    return;
  }

  // Notched crabapple / peach petal shape
  vec2 q = vLocal;
  q.x /= (0.78 - 0.22 * q.y);
  float r = length(q);
  // Subtle heart notch at top of petal
  float notch = smoothstep(0.0, 0.35, abs(vLocal.x)) + (1.0 - smoothstep(0.45, 0.95, vLocal.y));
  if (r > 0.95 || notch < 0.42) discard;

  vec3 col = mix(uPetalA, uPetalB, smoothstep(0.0, 0.85, r));
  col += vec3(0.08) * vGlow;
  float alpha = (1.0 - smoothstep(0.75, 0.95, r)) * 0.84;
  outColor = vec4(col, alpha);
  outFlow = packFlow(vec2(0.7, 0.7), 0.22);
}
`;

  /**
   * Pass 2: 4-Sector Anisotropic Kuwahara Painterly Filter + Handmade Xuan Paper Grain
   */
  const POST_FRAG = `${COMMON_GLSL}
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uFlow;
uniform vec2 uTexel;
uniform vec2 uRes;
uniform float uNight;

out vec4 fragColor;

void main() {
  vec4 fTex = texture(uFlow, vUv);
  vec2 dbl = fTex.xy * 2.0 - 1.0;
  float coh = clamp(length(dbl), 0.0, 1.0);
  float ang = 0.5 * atan(dbl.y, dbl.x);
  vec2 along = vec2(cos(ang), sin(ang));
  vec2 across = vec2(-along.y, along.x);

  float rad = mix(1.15, 2.85, fTex.z);
  float stretch = mix(1.0, 2.15, coh);
  vec2 stepA = along * rad * stretch * uTexel;
  vec2 stepB = across * (rad / stretch) * uTexel;

  // 4-quadrant Anisotropic Kuwahara sampling (picks sharpest brushstroke sector)
  vec3 m0 = vec3(0.0), s0 = vec3(0.0);
  vec3 m1 = vec3(0.0), s1 = vec3(0.0);
  vec3 m2 = vec3(0.0), s2 = vec3(0.0);
  vec3 m3 = vec3(0.0), s3 = vec3(0.0);

  vec3 c00 = texture(uScene, vUv).rgb;
  m0 += c00; s0 += c00 * c00;
  m1 += c00; s1 += c00 * c00;
  m2 += c00; s2 += c00 * c00;
  m3 += c00; s3 += c00 * c00;

  const vec2 OFF[3] = vec2[3](vec2(0.55, 0.35), vec2(1.0, 0.25), vec2(0.35, 0.92));
  for (int i = 0; i < 3; i++) {
    vec2 o = OFF[i];
    vec3 c0 = texture(uScene, vUv + stepA * o.x + stepB * o.y).rgb;
    vec3 c1 = texture(uScene, vUv - stepA * o.x + stepB * o.y).rgb;
    vec3 c2 = texture(uScene, vUv - stepA * o.x - stepB * o.y).rgb;
    vec3 c3 = texture(uScene, vUv + stepA * o.x - stepB * o.y).rgb;
    m0 += c0; s0 += c0 * c0;
    m1 += c1; s1 += c1 * c1;
    m2 += c2; s2 += c2 * c2;
    m3 += c3; s3 += c3 * c3;
  }

  m0 *= 0.25; s0 = abs(s0 * 0.25 - m0 * m0);
  m1 *= 0.25; s1 = abs(s1 * 0.25 - m1 * m1);
  m2 *= 0.25; s2 = abs(s2 * 0.25 - m2 * m2);
  m3 *= 0.25; s3 = abs(s3 * 0.25 - m3 * m3);

  float v0 = s0.r + s0.g + s0.b;
  float v1 = s1.r + s1.g + s1.b;
  float v2 = s2.r + s2.g + s2.b;
  float v3 = s3.r + s3.g + s3.b;

  float w0 = 1.0 / (1.0 + pow(v0 * 240.0, 3.0));
  float w1 = 1.0 / (1.0 + pow(v1 * 240.0, 3.0));
  float w2 = 1.0 / (1.0 + pow(v2 * 240.0, 3.0));
  float w3 = 1.0 / (1.0 + pow(v3 * 240.0, 3.0));
  vec3 painted = (m0 * w0 + m1 * w1 + m2 * w2 + m3 * w3) / (w0 + w1 + w2 + w3);

  // Handmade Xuan paper laid lines (宣纸帘纹) + fine fiber grain
  vec2 px = vUv * uRes;
  float laid = sin(px.y * 0.85) * 0.0055;
  float grain = (hash12(floor(px * 0.65)) - 0.5) * 0.018 + valueNoise(px * 0.08) * 0.010;
  painted += (laid + grain) * mix(1.0, 0.45, uNight);

  // Subtle album-leaf vignette
  vec2 vigUv = vUv * 2.0 - 1.0;
  float vig = 1.0 - dot(vigUv * vec2(0.45, 0.55), vigUv * vec2(0.45, 0.55)) * 0.14;
  painted *= vig;

  fragColor = vec4(clamp(painted, 0.0, 1.0), 1.0);
}
`;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(log || 'Shader compile error');
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(log || 'Program link error');
    }
    return prog;
  }

  function buildStripRibbon(segments) {
    const verts = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      verts.push(-0.5, t, 0.5, t);
    }
    return new Float32Array(verts);
  }

  function slopeGroundJS(x) {
    const s = (a, b, v) => {
      const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    return 0.135
      + 0.048 * Math.sin(x * 3.6 - 0.8)
      + 0.024 * Math.cos(x * 7.2 + 1.1)
      + 0.115 * s(0.22, 1.05, x)
      + 0.035 * (1.0 - s(0.0, 0.28, x));
  }

  function generateSceneData(isMobile) {
    const rand = mulberry32(17600723);
    const turfCount = isMobile ? 950 : 2100;
    const culmCount = isMobile ? 48 : 86;
    const petalCount = isMobile ? 34 : 62;

    // 1. Slope turf / moss tufts
    const turf0 = new Float32Array(turfCount * 4);
    const turf1 = new Float32Array(turfCount * 4);
    for (let i = 0; i < turfCount; i++) {
      const rx = rand();
      const gTop = slopeGroundJS(rx);
      const depth = Math.pow(rand(), 0.78);
      const ry = gTop * (0.04 + 0.95 * depth) - 0.015;
      const layer = 1.0 - depth * 0.55;
      const hUv = (0.048 + rand() * 0.088) * (0.75 + 0.55 * (1 - depth));
      const wPx = (3.2 + rand() * 4.6) * (0.85 + 0.45 * (1 - depth));
      turf0[i * 4] = rx;
      turf0[i * 4 + 1] = ry;
      turf0[i * 4 + 2] = hUv;
      turf0[i * 4 + 3] = wPx;

      turf1[i * 4] = (rand() - 0.5) * 0.42;
      turf1[i * 4 + 1] = rand() * Math.PI * 2;
      turf1[i * 4 + 2] = rand();
      turf1[i * 4 + 3] = layer;
    }

    // 2. Xiaoxiang Bamboo Culms + Attached Leaf Clusters
    const culms = [];
    for (let i = 0; i < culmCount; i++) {
      // Art-directed horizontal distribution:
      // Lush multi-layer Xiaoxiang bamboo grove on the right (0.50..1.03),
      // delicate distant misty stalks on far left (-0.02..0.14, shorter & soft ink),
      // and ultra-faint far silhouettes in center-right so editorial copy & brand stay 100% unobstructed!
      const roll = rand();
      let rx, depthBias, keepFade = 1.0, hScale = 1.0;
      if (roll < 0.78) {
        rx = 0.50 + Math.pow(rand(), 0.88) * 0.53;
        depthBias = rand();
      } else if (roll < 0.90) {
        rx = -0.01 + rand() * 0.13;
        depthBias = rand() * 0.36;
        keepFade = 0.55;
        hScale = 0.68; // stays below top-left brand header!
      } else {
        rx = 0.34 + rand() * 0.16;
        depthBias = rand() * 0.24;
        keepFade = 0.38;
        hScale = 0.72;
      }

      const gTop = slopeGroundJS(Math.max(0, Math.min(1, rx)));
      // Root near/mid bamboo stalks firmly down in the foreground earth so no culm floats mid-slope
      const ry = depthBias > 0.42
        ? (-0.05 + rand() * 0.085)
        : (gTop * (0.22 + 0.58 * rand()) - 0.04);
      const hUv = (0.46 + depthBias * 0.48 + rand() * 0.16) * hScale;
      const wPx = ((isMobile ? 3.0 : 3.8) + depthBias * (isMobile ? 5.8 : 8.5)) * (0.85 + 0.3 * hScale);
      const lean = (rx > 0.5 ? -0.06 - rand() * 0.08 : 0.05) + (rand() - 0.5) * 0.12;
      const phase = rand() * Math.PI * 2;
      const flex = 0.65 + (1 - depthBias * 0.35) * 0.65;
      const segs = 5 + Math.floor(rand() * 4);
      const seed = rand();

      culms.push({ rx, ry, hUv, wPx, lean, phase, flex, depth: depthBias, segs, seed, keepFade });
    }
    // Painter's back-to-front order (far misty ink -> near mineral green)
    culms.sort((a, b) => a.depth - b.depth);

    const culm0 = new Float32Array(culms.length * 4);
    const culm1 = new Float32Array(culms.length * 4);
    const culm2 = new Float32Array(culms.length * 4);
    const leafList = [];

    for (let i = 0; i < culms.length; i++) {
      const c = culms[i];
      culm0[i * 4] = c.rx;
      culm0[i * 4 + 1] = c.ry;
      culm0[i * 4 + 2] = c.hUv;
      culm0[i * 4 + 3] = c.wPx;

      culm1[i * 4] = c.lean;
      culm1[i * 4 + 1] = c.phase;
      culm1[i * 4 + 2] = c.flex;
      culm1[i * 4 + 3] = c.depth;

      culm2[i * 4] = c.segs;
      culm2[i * 4 + 1] = c.seed;
      culm2[i * 4 + 2] = c.keepFade;
      culm2[i * 4 + 3] = 0;

      // Generate authentic Chinese painting 个-shaped / 介-shaped leaf clusters along upper nodes
      const clusterCount = (isMobile ? 4 : 6) + Math.floor(rand() * 4);
      for (let k = 0; k < clusterCount; k++) {
        const nodeIdx = Math.max(2, Math.floor(c.segs * (0.38 + 0.60 * (k / clusterCount))));
        const attachRatio = Math.min(0.99, (nodeIdx + (rand() - 0.5) * 0.16) / c.segs);
        const side = (k % 2 === 0 ? 1 : -1) * (rand() > 0.2 ? 1 : -1);
        const bladesInCluster = 3 + Math.floor(rand() * 3); // 3=个字, 4=介字, 5=攒三聚五
        const baseClusterAng = side * (0.45 + rand() * 1.18);
        const fPhase = rand() * Math.PI * 2;

        for (let b = 0; b < bladesInCluster; b++) {
          const fan = (b - (bladesInCluster - 1) * 0.5) * (0.30 + rand() * 0.10);
          const lenPx = ((isMobile ? 24 : 32) + c.depth * (isMobile ? 24 : 36)) * (0.78 + rand() * 0.42);
          const widPx = ((isMobile ? 4.8 : 6.0) + c.depth * 5.2) * (0.85 + rand() * 0.30);
          leafList.push(
            c.rx, c.ry, c.hUv, attachRatio,
            c.lean, c.phase, c.flex, c.depth * c.keepFade,
            lenPx, widPx, baseClusterAng + fan, fPhase + b * 0.55
          );
        }
      }
    }

    const leafCount = leafList.length / 12;
    const leaf0 = new Float32Array(leafCount * 4);
    const leaf1 = new Float32Array(leafCount * 4);
    const leaf2 = new Float32Array(leafCount * 4);
    for (let i = 0; i < leafCount; i++) {
      const base = i * 12;
      leaf0.set(leafList.slice(base, base + 4), i * 4);
      leaf1.set(leafList.slice(base + 4, base + 8), i * 4);
      leaf2.set(leafList.slice(base + 8, base + 12), i * 4);
    }

    // 3. Petals / Fireflies
    const pet = new Float32Array(petalCount * 4);
    for (let i = 0; i < petalCount; i++) {
      pet[i * 4] = rand();
      pet[i * 4 + 1] = rand();
      pet[i * 4 + 2] = (isMobile ? 4.5 : 5.8) + rand() * 5.2;
      pet[i * 4 + 3] = rand();
    }

    return { turfCount, turf0, turf1, culmCount: culms.length, culm0, culm1, culm2, leafCount, leaf0, leaf1, leaf2, petalCount, pet };
  }

  function mountXiaoxiangScene(canvas, opts = {}) {
    if (!canvas) return null;
    const hostEl = opts.host || canvas.parentElement || document.body;
    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isMobile = window.matchMedia && window.matchMedia('(max-width: 820px)').matches;

    let curMood = opts.mood || 'dawn';
    let targetPal = PALETTES[curMood] || PALETTES.dawn;
    let livePal = JSON.parse(JSON.stringify(targetPal));

    const pointer = { u: 0.5, v: 0.5, active: false };
    const touchField = new TouchField(52, 30);
    let keepOutUv = [0.05, 0.24, 0.50, 0.82];
    let visible = true;
    let rafId = 0;
    let lastTs = 0;
    let firstTouchFired = false;

    function measureKeepOut() {
      const keepEl = hostEl.querySelector('[data-keep-out]');
      if (!keepEl) return;
      const hr = hostEl.getBoundingClientRect();
      const kr = keepEl.getBoundingClientRect();
      if (hr.width < 10 || hr.height < 10) return;
      const x0 = Math.max(0, (kr.left - hr.left) / hr.width);
      const x1 = Math.min(1, (kr.right - hr.left) / hr.width);
      // WebGL UV y=0 is bottom
      const y0 = Math.max(0, 1 - (kr.bottom - hr.top) / hr.height);
      const y1 = Math.min(1, 1 - (kr.top - hr.top) / hr.height);
      keepOutUv = [x0, y0, x1, y1];
    }

    function onPointerMove(e) {
      const r = canvas.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      const u = (e.clientX - r.left) / r.width;
      const v = 1.0 - (e.clientY - r.top) / r.height;
      if (u >= -0.05 && u <= 1.05 && v >= -0.05 && v <= 1.05) {
        pointer.u = Math.max(0, Math.min(1, u));
        pointer.v = Math.max(0, Math.min(1, v));
        pointer.active = true;
        if (!firstTouchFired) {
          firstTouchFired = true;
          if (typeof opts.onFirstInteract === 'function') opts.onFirstInteract();
        }
      } else {
        pointer.active = false;
      }
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', () => { pointer.active = false; }, { passive: true });

    // Try WebGL2 first
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default'
    });

    if (!gl) {
      return mountCanvas2DFallback(canvas, hostEl, () => livePal);
    }

    let progs, vaos, fbo = null, texScene = null, texFlow = null, texTouch = null;
    const sceneData = generateSceneData(isMobile);
    let fbW = 0, fbH = 0, cssW = 1, cssH = 1;

    try {
      progs = {
        bg: createProgram(gl, BG_VERT, BG_FRAG),
        turf: createProgram(gl, TURF_VERT, TURF_FRAG),
        culm: createProgram(gl, CULM_VERT, CULM_FRAG),
        leaf: createProgram(gl, LEAF_VERT, LEAF_FRAG),
        petal: createProgram(gl, PETAL_VERT, PETAL_FRAG),
        post: createProgram(gl, BG_VERT, POST_FRAG)
      };
    } catch (err) {
      console.warn('[HLM Scene] WebGL2 shader fallback:', err);
      return mountCanvas2DFallback(canvas, hostEl, () => livePal);
    }

    function makeInstancedRibbonVAO(ribbonSegs, instArrays) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const rib = buildStripRibbon(ribbonSegs);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, rib, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      instArrays.forEach((arr, idx) => {
        const loc = idx + 1;
        const ibo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(loc, 1);
      });

      gl.bindVertexArray(null);
      return { vao, vertCount: (ribbonSegs + 1) * 2 };
    }

    const emptyVao = gl.createVertexArray();
    const quadVao = (() => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const q = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, q, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ARRAY_BUFFER, sceneData.pet, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(1, 1);
      gl.bindVertexArray(null);
      return vao;
    })();

    vaos = {
      empty: emptyVao,
      turf: makeInstancedRibbonVAO(4, [sceneData.turf0, sceneData.turf1]),
      culm: makeInstancedRibbonVAO(12, [sceneData.culm0, sceneData.culm1, sceneData.culm2]),
      leaf: makeInstancedRibbonVAO(5, [sceneData.leaf0, sceneData.leaf1, sceneData.leaf2]),
      petal: quadVao
    };

    // Touch texture
    texTouch = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texTouch);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    touchField.step(0.016, pointer, 1280, 800);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, touchField.cols, touchField.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, touchField.bytes);

    function createAttachment(w, h) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    }

    function resize() {
      const rect = hostEl.getBoundingClientRect();
      cssW = Math.max(1, Math.round(rect.width || window.innerWidth));
      cssH = Math.max(1, Math.round(rect.height || window.innerHeight));
      const maxDpr = isMobile ? 1.35 : 1.75;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const nextW = Math.max(2, Math.round(cssW * dpr));
      const nextH = Math.max(2, Math.round(cssH * dpr));
      measureKeepOut();

      if (nextW === fbW && nextH === fbH) return;
      fbW = nextW;
      fbH = nextH;
      canvas.width = fbW;
      canvas.height = fbH;

      if (texScene) gl.deleteTexture(texScene);
      if (texFlow) gl.deleteTexture(texFlow);
      if (fbo) gl.deleteFramebuffer(fbo);

      texScene = createAttachment(fbW, fbH);
      texFlow = createAttachment(fbW, fbH);
      fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texScene, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, texFlow, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    const uCache = new WeakMap();
    function U(prog, name) {
      let m = uCache.get(prog);
      if (!m) { m = {}; uCache.set(prog, m); }
      if (!(name in m)) m[name] = gl.getUniformLocation(prog, name);
      return m[name];
    }

    function blendPalette(dt) {
      const k = 1 - Math.exp(-dt * 3.6);
      const keys3 = ['skyTop', 'skyMid', 'skyLow', 'sunColor', 'mistColor', 'hillFar', 'hillMid', 'slopeDark', 'slopeLight', 'bambooNear', 'bambooMid', 'bambooFar', 'petalA', 'petalB'];
      for (const key of keys3) lerp3(livePal[key], targetPal[key], k, livePal[key]);
      livePal.sunPos[0] = lerp(livePal.sunPos[0], targetPal.sunPos[0], k);
      livePal.sunPos[1] = lerp(livePal.sunPos[1], targetPal.sunPos[1], k);
      livePal.night = lerp(livePal.night, targetPal.night, k);
    }

    function renderFrame(ts) {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, (ts - lastTs) * 0.001);
      lastTs = ts;
      const timeSec = reducedMotion ? 2.4 : ts * 0.001;

      blendPalette(dt);
      touchField.step(dt || 0.016, pointer, cssW, cssH);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texTouch);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, touchField.cols, touchField.rows, gl.RGBA, gl.UNSIGNED_BYTE, touchField.bytes);

      // Pass 1: Render scene + brush flow into MRT FBO
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, fbW, fbH);
      gl.disable(gl.BLEND);

      // 1A. Background sky, Song hills & slope
      gl.useProgram(progs.bg);
      gl.uniform2f(U(progs.bg, 'uRes'), fbW, fbH);
      gl.uniform1f(U(progs.bg, 'uTime'), timeSec);
      gl.uniform3fv(U(progs.bg, 'uSkyTop'), livePal.skyTop);
      gl.uniform3fv(U(progs.bg, 'uSkyMid'), livePal.skyMid);
      gl.uniform3fv(U(progs.bg, 'uSkyLow'), livePal.skyLow);
      gl.uniform3fv(U(progs.bg, 'uSunColor'), livePal.sunColor);
      gl.uniform2fv(U(progs.bg, 'uSunPos'), livePal.sunPos);
      gl.uniform3fv(U(progs.bg, 'uMistColor'), livePal.mistColor);
      gl.uniform3fv(U(progs.bg, 'uHillFar'), livePal.hillFar);
      gl.uniform3fv(U(progs.bg, 'uHillMid'), livePal.hillMid);
      gl.uniform3fv(U(progs.bg, 'uSlopeDark'), livePal.slopeDark);
      gl.uniform3fv(U(progs.bg, 'uSlopeLight'), livePal.slopeLight);
      gl.uniform1f(U(progs.bg, 'uNight'), livePal.night);
      gl.uniform4fv(U(progs.bg, 'uKeepOut'), keepOutUv);
      gl.uniform1i(U(progs.bg, 'uTouch'), 0);
      gl.bindVertexArray(vaos.empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 1B. Instanced slope turf blades
      gl.useProgram(progs.turf);
      gl.uniform2f(U(progs.turf, 'uRes'), cssW, cssH);
      gl.uniform1f(U(progs.turf, 'uTime'), timeSec);
      gl.uniform1i(U(progs.turf, 'uTouch'), 0);
      gl.uniform3fv(U(progs.turf, 'uSlopeDark'), livePal.slopeDark);
      gl.uniform3fv(U(progs.turf, 'uSlopeLight'), livePal.slopeLight);
      gl.uniform3fv(U(progs.turf, 'uSunColor'), livePal.sunColor);
      gl.uniform3fv(U(progs.turf, 'uMistColor'), livePal.mistColor);
      gl.uniform1f(U(progs.turf, 'uNight'), livePal.night);
      gl.bindVertexArray(vaos.turf.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, vaos.turf.vertCount, sceneData.turfCount);

      // 1C. Instanced Xiaoxiang bamboo culms
      gl.useProgram(progs.culm);
      gl.uniform2f(U(progs.culm, 'uRes'), cssW, cssH);
      gl.uniform2f(U(progs.culm, 'uFbRes'), fbW, fbH);
      gl.uniform1f(U(progs.culm, 'uTime'), timeSec);
      gl.uniform1i(U(progs.culm, 'uTouch'), 0);
      gl.uniform3fv(U(progs.culm, 'uBambooNear'), livePal.bambooNear);
      gl.uniform3fv(U(progs.culm, 'uBambooMid'), livePal.bambooMid);
      gl.uniform3fv(U(progs.culm, 'uBambooFar'), livePal.bambooFar);
      gl.uniform3fv(U(progs.culm, 'uSunColor'), livePal.sunColor);
      gl.uniform3fv(U(progs.culm, 'uMistColor'), livePal.mistColor);
      gl.uniform3fv(U(progs.culm, 'uSlopeLight'), livePal.slopeLight);
      gl.uniform4fv(U(progs.culm, 'uKeepOut'), keepOutUv);
      gl.uniform1f(U(progs.culm, 'uNight'), livePal.night);
      gl.bindVertexArray(vaos.culm.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, vaos.culm.vertCount, sceneData.culmCount);

      // 1D. Instanced bamboo leaf clusters
      gl.useProgram(progs.leaf);
      gl.uniform2f(U(progs.leaf, 'uRes'), cssW, cssH);
      gl.uniform2f(U(progs.leaf, 'uFbRes'), fbW, fbH);
      gl.uniform1f(U(progs.leaf, 'uTime'), timeSec);
      gl.uniform1i(U(progs.leaf, 'uTouch'), 0);
      gl.uniform3fv(U(progs.leaf, 'uBambooNear'), livePal.bambooNear);
      gl.uniform3fv(U(progs.leaf, 'uBambooMid'), livePal.bambooMid);
      gl.uniform3fv(U(progs.leaf, 'uBambooFar'), livePal.bambooFar);
      gl.uniform3fv(U(progs.leaf, 'uSlopeLight'), livePal.slopeLight);
      gl.uniform3fv(U(progs.leaf, 'uSunColor'), livePal.sunColor);
      gl.uniform3fv(U(progs.leaf, 'uMistColor'), livePal.mistColor);
      gl.uniform4fv(U(progs.leaf, 'uKeepOut'), keepOutUv);
      gl.uniform1f(U(progs.leaf, 'uNight'), livePal.night);
      gl.bindVertexArray(vaos.leaf.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, vaos.leaf.vertCount, sceneData.leafCount);

      // 1E. Petals / Fireflies (alpha blended on COLOR_ATTACHMENT0 only)
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(progs.petal);
      gl.uniform2f(U(progs.petal, 'uRes'), cssW, cssH);
      gl.uniform1f(U(progs.petal, 'uTime'), timeSec);
      gl.uniform1f(U(progs.petal, 'uNight'), livePal.night);
      gl.uniform1i(U(progs.petal, 'uTouch'), 0);
      gl.uniform3fv(U(progs.petal, 'uPetalA'), livePal.petalA);
      gl.uniform3fv(U(progs.petal, 'uPetalB'), livePal.petalB);
      gl.bindVertexArray(vaos.petal);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sceneData.petalCount);
      gl.disable(gl.BLEND);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);

      // Pass 2: Anisotropic Kuwahara Painterly Filter + Xuan Paper Grain to Screen
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, fbW, fbH);
      gl.useProgram(progs.post);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texScene);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texFlow);
      gl.uniform1i(U(progs.post, 'uScene'), 0);
      gl.uniform1i(U(progs.post, 'uFlow'), 1);
      gl.uniform2f(U(progs.post, 'uTexel'), 1.0 / fbW, 1.0 / fbH);
      gl.uniform2f(U(progs.post, 'uRes'), fbW, fbH);
      gl.uniform1f(U(progs.post, 'uNight'), livePal.night);
      gl.bindVertexArray(vaos.empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function loop(ts) {
      rafId = 0;
      if (!visible || document.hidden) return;
      renderFrame(ts);
      if (!reducedMotion) {
        rafId = requestAnimationFrame(loop);
      }
    }

    function start() {
      if (!rafId && visible && !document.hidden) {
        lastTs = 0;
        rafId = requestAnimationFrame(loop);
      }
    }

    resize();
    renderFrame(performance.now());
    if (!reducedMotion) start();

    window.addEventListener('resize', () => {
      resize();
      renderFrame(performance.now());
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) start();
    });

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        for (const ent of entries) {
          visible = ent.isIntersecting;
          if (visible) start();
        }
      }, { threshold: 0.02 });
      io.observe(hostEl);
    }

    return {
      setMood(mood) {
        if (!PALETTES[mood]) return;
        curMood = mood;
        targetPal = PALETTES[mood];
        hostEl.dataset.mood = mood;
        if (reducedMotion) {
          livePal = JSON.parse(JSON.stringify(targetPal));
          renderFrame(performance.now());
        } else {
          start();
        }
      },
      getMood() { return curMood; },
      refreshLayout() { measureKeepOut(); }
    };
  }

  function mountCanvas2DFallback(canvas, hostEl, getPal) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return { setMood() {}, getMood: () => 'dawn', refreshLayout() {} };
    let w = 1, h = 1;
    function draw() {
      const r = hostEl.getBoundingClientRect();
      w = Math.max(1, Math.round(r.width));
      h = Math.max(1, Math.round(r.height));
      canvas.width = w;
      canvas.height = h;
      const p = getPal();
      const g = ctx.createLinearGradient(0, 0, 0, h);
      const rgb = c => `rgb(${Math.round(c[0]*255)},${Math.round(c[1]*255)},${Math.round(c[2]*255)})`;
      g.addColorStop(0, rgb(p.skyTop));
      g.addColorStop(0.55, rgb(p.skyMid));
      g.addColorStop(1, rgb(p.skyLow));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    draw();
    window.addEventListener('resize', draw);
    return {
      setMood(m) { hostEl.dataset.mood = m; draw(); },
      getMood: () => hostEl.dataset.mood || 'dawn',
      refreshLayout: draw
    };
  }

  global.HLMXiaoxiangScene = { mount: mountXiaoxiangScene, PALETTES };
})(window);
