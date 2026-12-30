import {
  Group,
  Mesh,
  BufferGeometry,
  BufferAttribute,
  Float32BufferAttribute,
  ShaderMaterial,
  DoubleSide,
  Vector3,
  CatmullRomCurve3,
} from "three";
import {
  createSpring1,
  createSpring3,
  createVerletChain,
  createVerletCloth,
  computeGridNormals,
  flow3D,
} from "./sim.js";

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const { sin, cos, sqrt, exp, pow, max, min, abs, PI, atan2 } = Math;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;
const mixV = (p, q, k) => p.clone().lerp(q, k);
const shift = (p, x, y, z = 0) => V(p.x + x, p.y + y, p.z + z);

// Smooth deterministic pseudo-random in [0, 1) for hair strand variety.
const hash = (i) => {
  const s = sin(i * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
};

// Shared GLSL lighting helpers synchronized with water.js sunlit cyan column.
const COMMON_GLSL = `
float caustic(vec2 p, float t){
  float w1 = sin(p.x * 0.043 + p.y * 0.029 + t * 0.85 + sin(p.y * 0.051 - t * 0.52));
  float w2 = cos(p.y * 0.039 - p.x * 0.034 - t * 0.71 + sin(p.x * 0.047 + t * 0.63));
  float c = 0.5 + 0.5 * sin((w1 + w2) * 2.25);
  return pow(c, 5.0);
}
float weave(vec2 uv){
  float a = sin(uv.x * 260.0) * sin(uv.y * 210.0);
  float b = sin((uv.x * 140.0 + uv.y * 120.0));
  return 0.5 + 0.35 * a + 0.15 * b;
}
`;

export function diver(field) {
  const mesh = new Group();
  const time = { value: 0 };
  const descent = { value: 0 };
  const fishWarm = { value: new Vector3(0, 0, 0) }; // local pos of nearest bright fish
  const fishGlow = { value: 0 };
  const sunDir = { value: new Vector3(0.54, 0.78, -0.32).normalize() }; // top-right backlight in world space

  const vertBasic = `
    varying vec3 vN;
    varying vec3 vLocal;
    varying vec3 vWorld;
    varying vec2 vUv;
    void main() {
      vUv = uv;
      vLocal = position;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      vN = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  // 0: Underwater skin — deep velvety silhouette, cyan backlit rim, delicate SSS on thin edges,
  // caustic shimmer on upward contours, and subtle warm bounce from nearby orange fish.
  const skinMat = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { time, descent, fishWarm, fishGlow, sunDir },
    vertexShader: vertBasic,
    fragmentShader: `
      precision highp float;
      varying vec3 vN, vLocal, vWorld;
      varying vec2 vUv;
      uniform float time, descent, fishGlow;
      uniform vec3 fishWarm, sunDir;
      ${COMMON_GLSL}
      void main() {
        vec3 n = normalize(vN);
        if (n.z < 0.0) n = -n;
        float ndotv = clamp(n.z, 0.0, 1.0);
        float fres = pow(1.0 - ndotv, 2.35);
        float fresSoft = pow(1.0 - ndotv, 1.25);

        vec3 sun = normalize(sunDir);
        float upLight = max(0.0, dot(n, normalize(vec3(0.45, 0.88, 0.14))));
        float backRim = max(0.0, dot(n, normalize(vec3(sun.x, sun.y, -0.18))));
        float rimSharp = pow(1.0 - ndotv, 2.9) * (0.28 + 0.72 * max(0.0, dot(n, normalize(vec3(0.55, 0.82, 0.0)))));
        // Secondary cool fill from deep water below-left so shadows retain subtle sculpted volume.
        float deepFill = max(0.0, dot(n, normalize(vec3(-0.65, -0.55, 0.52))));

        // Velvety deep underwater flesh silhouette matching cover.jpg — no chalky joint rings!
        vec3 core = mix(vec3(0.004, 0.022, 0.029), vec3(0.010, 0.032, 0.042), deepFill * 0.45);
        vec3 skinSSS = vec3(0.056, 0.032, 0.026) * (1.0 - 0.62 * descent);
        float sssEdge = pow(1.0 - ndotv, 2.2) * smoothstep(0.0, 0.85, backRim);

        // Soft, broad, low-frequency cyan caustic dappling across sunlit upward contours.
        float caust = caustic(vLocal.xy * 0.55 + vec2(vLocal.z * 0.25, 0.0), time) * smoothstep(0.22, 0.92, upLight);

        // Top-right cyan backlight wrapping cleanly ONLY around true sunlit silhouettes.
        vec3 cyanKey = mix(vec3(0.14, 0.76, 0.80), vec3(0.08, 0.52, 0.62), descent);
        vec3 cyanRim = mix(vec3(0.28, 0.92, 0.91), vec3(0.14, 0.62, 0.68), descent);
        float rimLit = pow(1.0 - ndotv, 3.3) * smoothstep(0.08, 0.82, upLight);

        vec3 col = core;
        col += skinSSS * sssEdge * (0.28 + 0.36 * upLight);
        col += cyanKey * (upLight * 0.058 + caust * 0.095 * (1.0 - 0.35 * descent));
        col += cyanRim * (rimLit * 0.30 + fres * 0.026 * upLight);
        vec3 hVec = normalize(normalize(vec3(0.45, 0.86, 0.25)) + vec3(0.0, 0.0, 1.0));
        float wetSpec = pow(max(0.0, dot(n, hVec)), 28.0) * fresSoft * 0.07;
        col += vec3(0.50, 0.95, 0.94) * wetSpec;

        // Warm amber-gold bounce scattered onto fingers, wrist, and jaw from nearby orange fish.
        float fDist = length(vLocal - fishWarm);
        float fAtten = exp(-fDist * 0.0085) * fishGlow;
        float fFacing = 0.25 + 0.75 * max(0.0, dot(n, normalize(fishWarm - vLocal + vec3(0.0, 0.0, 15.0))));
        col += vec3(0.48, 0.21, 0.055) * fAtten * fFacing * (0.35 + 0.65 * fresSoft);

        vec3 waterTint = mix(vec3(0.005, 0.058, 0.080), vec3(0.003, 0.026, 0.048), descent);
        col = mix(col, waterTint, 0.06 + 0.14 * descent);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // 1: Opaque draped silk bodice & inner skirt — deep obsidian-teal velvet with subtle sheen.
  const silkCoreMat = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { time, descent, sunDir, fishWarm, fishGlow },
    vertexShader: vertBasic,
    fragmentShader: `
      precision highp float;
      varying vec3 vN, vLocal, vWorld;
      varying vec2 vUv;
      uniform float time, descent, fishGlow;
      uniform vec3 sunDir, fishWarm;
      ${COMMON_GLSL}
      void main() {
        vec3 n = normalize(vN);
        if (n.z < 0.0) n = -n;
        float ndotv = clamp(n.z, 0.0, 1.0);
        float fres = pow(1.0 - ndotv, 2.2);
        float up = max(0.0, dot(n, normalize(vec3(0.50, 0.85, 0.10))));
        float caust = caustic(vLocal.xy * 0.85 + vec2(0.0, vLocal.z * 0.5), time) * up;
        float w = weave(vUv);

        // Deep dark ink-teal core matching cover.jpg silhouette.
        vec3 core = vec3(0.003, 0.022, 0.032) + vec3(0.003, 0.015, 0.022) * (0.5 + 0.5 * w) * up;
        // Soft silk grazing sheen along draped creases.
        vec3 sheen = mix(vec3(0.11, 0.62, 0.66), vec3(0.06, 0.42, 0.48), descent);
        vec3 col = core + sheen * (fres * (0.14 + 0.24 * up) + up * 0.032 + caust * 0.09);

        float fDist = length(vLocal - fishWarm);
        col += vec3(0.38, 0.16, 0.04) * exp(-fDist * 0.0075) * fishGlow * (0.2 + 0.8 * fres);

        col *= 1.0 - 0.18 * descent;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // 2: Sheer smoky black-teal chiffon (matches cover.jpg's deep ink-teal translucent organza —
  // NOT frosted white cellophane!). Thin areas let the real cyan shafts & bubbles glow through;
  // overlapping folds deepen naturally into obsidian-teal with just a whisper of cyan rim.
  const chiffonMat = new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    uniforms: { time, descent, sunDir, fishWarm, fishGlow },
    vertexShader: vertBasic,
    fragmentShader: `
      precision highp float;
      varying vec3 vN, vLocal, vWorld;
      varying vec2 vUv;
      uniform float time, descent, fishGlow;
      uniform vec3 sunDir, fishWarm;
      ${COMMON_GLSL}
      void main() {
        vec3 n = normalize(vN);
        if (n.z < 0.0) n = -n;
        float ndotv = clamp(n.z, 0.0, 1.0);
        float edge = 1.0 - ndotv;
        float foldDensity = pow(edge, 1.4);
        float rimGlow = pow(edge, 3.0);
        float up = max(0.0, dot(n, normalize(vec3(0.55, 0.82, -0.05))));
        float caust = caustic(vLocal.xy * 0.65 + vec2(vUv.x * 16.0, vLocal.z * 0.45), time);
        float tex = weave(vUv * vec2(1.8, 1.2));

        // Deep smoky ink-teal fabric core matching cover.jpg silhouette!
        vec3 base = vec3(0.002, 0.015, 0.022);
        vec3 trans = mix(vec3(0.045, 0.28, 0.31), vec3(0.022, 0.16, 0.21), descent);
        vec3 highlight = mix(vec3(0.14, 0.68, 0.72), vec3(0.06, 0.38, 0.46), descent);

        // Soft top-waist & generous bottom-hem alpha feathering so sheer chiffon dissolves smoothly.
        float hemFade = smoothstep(1.0, 0.76, vUv.y);
        float waistDense = mix(0.86, 0.34, smoothstep(0.0, 0.22, vUv.y));
        float midSheer = 0.22 + 0.16 * (1.0 - sin(clamp(vUv.y, 0.0, 1.0) * 3.14159));
        float alpha = clamp((max(waistDense * 0.72, midSheer) + foldDensity * 0.44 + tex * 0.03) * hemFade, 0.0, 0.86);

        vec3 col = base * (0.72 + 0.28 * tex);
        col += trans * (0.06 + 0.24 * up + 0.12 * caust * up) * (1.0 - 0.32 * descent);
        col += highlight * (rimGlow * 0.30 * (0.25 + 0.75 * up) + foldDensity * 0.06);

        float fDist = length(vLocal - fishWarm);
        col += vec3(0.32, 0.13, 0.03) * exp(-fDist * 0.0072) * fishGlow * (0.25 + 0.75 * foldDensity);

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  // 3: Soft feathered scalp hair cap — eliminates any hard helmet/forehead ridge.
  const hairCapMat = new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    uniforms: { time, descent, sunDir },
    vertexShader: vertBasic,
    fragmentShader: `
      precision highp float;
      varying vec3 vN, vLocal, vWorld;
      varying vec2 vUv;
      uniform float time, descent;
      uniform vec3 sunDir;
      void main() {
        vec3 n = normalize(vN);
        if (n.z < 0.0) n = -n;
        float ndotv = clamp(n.z, 0.0, 1.0);
        float rim = pow(1.0 - ndotv, 2.4);
        float up = max(0.0, dot(n, normalize(vec3(0.52, 0.85, 0.05))));
        // Soft wispy hairline streaks around the front edge (vUv.y near 0) so scalp blends into brow.
        float strand = 0.5 + 0.5 * sin(vUv.x * 145.0 + sin(vUv.y * 16.0) * 1.4);
        float sideFade = smoothstep(0.0, 0.30, vUv.x) * smoothstep(1.0, 0.70, vUv.x);
        float fringe = smoothstep(0.06, 0.34, vUv.y + strand * 0.06);
        float crown = smoothstep(1.0, 0.68, vUv.y);
        float alpha = sideFade * fringe * (0.62 + 0.36 * crown) * 0.90;
        if (alpha < 0.02) discard;
        vec3 col = vec3(0.003, 0.017, 0.024) + mix(vec3(0.08, 0.42, 0.46), vec3(0.04, 0.24, 0.30), descent) * strand * up * 0.045;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  // 4: Volumetric silky wet-hair ribbons — feathered cross-strand alpha, internal hair striations,
  // Kajiya-Kay-like anisotropic sheen, and glowing translucent cyan tips!
  const hairRibbonMat = new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    uniforms: { time, descent, sunDir },
    vertexShader: `
      attribute vec3 aTangent;
      attribute float aSeed;
      varying vec2 vUv;
      varying vec3 vTan;
      varying vec3 vLocal;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        vLocal = position;
        vTan = normalize(normalMatrix * aTangent);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      varying vec3 vTan;
      varying vec3 vLocal;
      varying float vSeed;
      uniform float time, descent;
      uniform vec3 sunDir;
      void main() {
        // vUv.x across ribbon [-1..1 mapped to 0..1], vUv.y along length [0 root -> 1 tip].
        float across = abs(vUv.x - 0.5) * 2.0;
        // Soft multi-fiber striations so every lock looks like silky bundles of real wet hair.
        float fine = 0.5 + 0.5 * sin(vUv.x * (24.0 + vSeed * 18.0) + vUv.y * 5.0 + vSeed * 13.0);
        float micro = 0.5 + 0.5 * sin(vUv.x * 52.0 - vUv.y * 3.0 + vSeed * 27.0);
        float edgeSoft = 1.0 - smoothstep(0.32, 1.0, across);
        float tipFade = 1.0 - smoothstep(0.58, 1.0, vUv.y);
        float rootIn = smoothstep(0.0, 0.08, vUv.y);
        float wispy = 0.62 + 0.38 * (fine * 0.65 + micro * 0.35);

        // Anisotropic Kajiya-Kay wet silk sheen gliding along strand tangent.
        vec3 t = normalize(vTan);
        vec3 lDir = normalize(vec3(0.56, 0.80, 0.22));
        vec3 h = normalize(lDir + vec3(0.0, 0.0, 1.0));
        float th = dot(t, h);
        float spec = pow(sqrt(max(0.0, 1.0 - th * th)), 18.0);

        // Dark espresso-indigo-teal core fading into luminous backlit cyan tips floating in rays.
        vec3 rootCol = vec3(0.004, 0.020, 0.026);
        vec3 backlit = mix(vec3(0.16, 0.78, 0.82), vec3(0.08, 0.48, 0.58), descent);
        float tipLight = pow(vUv.y, 1.35) * (0.45 + 0.55 * vSeed);

        vec3 col = mix(rootCol, vec3(0.012, 0.068, 0.082), tipLight * 0.55);
        col += backlit * (spec * (0.14 + 0.16 * vUv.y) + tipLight * 0.24 * (1.0 - 0.35 * descent) + (1.0 - edgeSoft) * 0.18 * (0.3 + 0.7 * vUv.y));

        float density = mix(0.84, 0.38, vUv.y * 0.85) * (0.65 + 0.35 * vSeed);
        float alpha = edgeSoft * tipFade * rootIn * wispy * density;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  // Reusable indexed lofted tube builder with preallocated geometry slots & smooth UVs.
  const parts = [];
  let partIdx = 0;

  function ensureTube(mat, steps, sides, renderOrder = 1) {
    let part = parts[partIdx++];
    if (!part) {
      const geo = new BufferGeometry();
      const count = (steps + 1) * sides;
      geo.setAttribute("position", new Float32BufferAttribute(new Float32Array(count * 3), 3));
      geo.setAttribute("normal", new Float32BufferAttribute(new Float32Array(count * 3), 3));
      const uvs = new Float32Array(count * 2);
      const ids = [];
      for (let i = 0; i <= steps; i++) {
        for (let j = 0; j < sides; j++) {
          const k = (i * sides + j) * 2;
          uvs[k] = j / sides;
          uvs[k + 1] = i / steps;
          if (i < steps) {
            const a = i * sides + j;
            const b = i * sides + ((j + 1) % sides);
            ids.push(a, b, a + sides, b, b + sides, a + sides);
          }
        }
      }
      geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
      geo.setIndex(ids);
      part = new Mesh(geo, mat);
      part.frustumCulled = false;
      part.renderOrder = renderOrder;
      mesh.add(part);
      parts.push(part);
    }
    part.material = mat;
    part.renderOrder = renderOrder;
    return part;
  }

  // Loft a smooth anatomical tube with parallel transport AND optional custom end-frame blending
  // (used on continuous arm -> wrist -> palm so the hand never twists awkwardly!).
  function loftTube(
    mat,
    points,
    widths,
    steps,
    sides,
    {
      renderOrder = 1,
      initAxis = V(0, 0, 1),
      profile = false,
      endFrame = null, // { normal, across, blendStart }
      cupAmp = 0, // palm cupping curvature across palm edge
      foldAmp = 0,
      foldPhase = 0,
      fixedTangent = null,
    } = {},
  ) {
    const part = ensureTube(mat, steps, sides, renderOrder);
    const geo = part.geometry;
    const pos = geo.attributes.position;
    const curve = new CatmullRomCurve3(points, false, "catmullrom", 0.48);
    const path = curve.getPoints(steps);
    const axis = initAxis.clone().normalize();
    const tmpT = V(),
      tmpL = V(),
      tmpA = V();

    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const q = u * (widths.length - 1);
      const j = min(widths.length - 2, Math.floor(q));
      const f = q - j;
      const a = widths[j],
        b = widths[j + 1];
      const rw = lerp(a[0], b[0], f);
      const rd = lerp(a[1] ?? a[0], b[1] ?? b[0], f);
      const notch = profile ? lerp(a[2] || 0, b[2] || 0, f) : 0;
      const back = profile ? lerp(a[3] || 0, b[3] || 0, f) : 0;

      if (fixedTangent) {
        tmpT.copy(fixedTangent);
      } else {
        tmpT
          .copy(path[min(steps, i + 1)])
          .sub(path[max(0, i - 1)])
          .normalize();
      }
      tmpL.crossVectors(tmpT, axis);
      if (tmpL.lengthSq() < 1e-6) tmpL.set(0, 1, 0);
      tmpL.normalize();
      axis.crossVectors(tmpL, tmpT).normalize();

      // Blend smoothly into exact anatomical hand frame across wrist -> palm.
      let lx = tmpL.x,
        ly = tmpL.y,
        lz = tmpL.z;
      let ax = axis.x,
        ay = axis.y,
        az = axis.z;
      if (endFrame && u > endFrame.blendStart) {
        const w = clamp((u - endFrame.blendStart) / (1 - endFrame.blendStart), 0, 1);
        const s = w * w * (3 - 2 * w);
        // Align signs so interpolation takes shortest arc.
        const sA = tmpL.dot(endFrame.across) >= 0 ? 1 : -1;
        const sN = axis.dot(endFrame.normal) >= 0 ? 1 : -1;
        tmpA.set(
          lerp(tmpL.x, endFrame.across.x * sA, s),
          lerp(tmpL.y, endFrame.across.y * sA, s),
          lerp(tmpL.z, endFrame.across.z * sA, s),
        ).normalize();
        const na = V(
          lerp(axis.x, endFrame.normal.x * sN, s),
          lerp(axis.y, endFrame.normal.y * sN, s),
          lerp(axis.z, endFrame.normal.z * sN, s),
        );
        na.addScaledVector(tmpA, -na.dot(tmpA)).normalize();
        lx = tmpA.x;
        ly = tmpA.y;
        lz = tmpA.z;
        ax = na.x;
        ay = na.y;
        az = na.z;
      }

      const c = path[i];
      for (let k = 0; k < sides; k++) {
        const ang = (2 * PI * k) / sides;
        const ca = cos(ang),
          sa = sin(ang);
        let rMult = 1;
        if (foldAmp > 0) {
          const ph = ang * 6 + u * 2.5 + sin(ang * 3 + foldPhase);
          rMult += foldAmp * (0.35 + 0.65 * u) * (0.7 * sin(ph) + 0.3 * cos(ph * 1.9 - foldPhase * 0.7));
        }
        let x = rw * ca * rMult;
        let z = rd * sa * rMult;
        if (profile) {
          // Positive notch carves IN (eye socket, philtrum, lip parting, chin cleft) on the -x front face!
          const frontW = max(0, -ca);
          x += notch * pow(frontW, 14);
          x += back * pow(max(0, ca), 4);
        }
        if (cupAmp !== 0 && endFrame && u > 0.72) {
          const cw = clamp((u - 0.72) / 0.28, 0, 1);
          z += cupAmp * cw * (1 - ca * ca * 0.85 - 0.35);
        }
        pos.setXYZ(
          i * sides + k,
          c.x + x * lx + z * ax,
          c.y + x * ly + z * ay,
          c.z + x * lz + z * az,
        );
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }

  // Dynamic cloth mesh builder for VerletCloth instances (reuses BufferGeometry!).
  function createClothMesh(cols, rows, wrapped, mat, renderOrder) {
    const stride = wrapped ? cols + 1 : cols; // duplicate seam column so UVs wrap cleanly!
    const vCount = stride * rows;
    const geo = new BufferGeometry();
    const positions = new Float32Array(vCount * 3);
    const normals = new Float32Array(vCount * 3);
    const uvs = new Float32Array(vCount * 2);
    const ids = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < stride; c++) {
        const k = (r * stride + c) * 2;
        uvs[k] = c / (wrapped ? cols : cols - 1);
        uvs[k + 1] = r / (rows - 1);
        if (r < rows - 1 && c < stride - 1) {
          const a = r * stride + c;
          const b = a + 1;
          ids.push(a, b, a + stride, b, b + stride, a + stride);
        }
      }
    }
    // Use BufferAttribute directly so typed-array updates reach GPU (Float32BufferAttribute copies!).
    geo.setAttribute("position", new BufferAttribute(positions, 3));
    geo.setAttribute("normal", new BufferAttribute(normals, 3));
    geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    geo.setIndex(ids);
    const m = new Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = renderOrder;
    mesh.add(m);
    const scratchN = new Float32Array(cols * rows * 3);
    return {
      mesh: m,
      sync(cloth) {
        computeGridNormals(cloth.pos, scratchN, cols, rows, wrapped);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < stride; c++) {
            const sc = (r * cols + (c % cols)) * 3;
            const dc = (r * stride + c) * 3;
            positions[dc] = cloth.pos[sc];
            positions[dc + 1] = cloth.pos[sc + 1];
            positions[dc + 2] = cloth.pos[sc + 2];
            normals[dc] = scratchN[sc];
            normals[dc + 1] = scratchN[sc + 1];
            normals[dc + 2] = scratchN[sc + 2];
          }
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.normal.needsUpdate = true;
      },
    };
  }

  // Create real-time cloth simulations:
  // - 2 sheer billowing bishop sleeves (pinned at shoulder & gently gathered at forearm cuff)
  // - 1 inner flowing silk skirt (deep dark core)
  // - 1 outer sheer wide chiffon overskirt (luminous cyan billowing pleats!)
  const SLEEVE_COLS = 22,
    SLEEVE_ROWS = 14;
  const sleeveCloths = [0, 1].map(() => createVerletCloth(SLEEVE_COLS, SLEEVE_ROWS, true));
  const sleeveMeshes = sleeveCloths.map(() =>
    createClothMesh(SLEEVE_COLS, SLEEVE_ROWS, true, chiffonMat, 3),
  );

  const INNER_COLS = 36,
    INNER_ROWS = 16;
  const innerSkirtCloth = createVerletCloth(INNER_COLS, INNER_ROWS, true);
  const innerSkirtMesh = createClothMesh(INNER_COLS, INNER_ROWS, true, silkCoreMat, 1);

  const OUTER_COLS = 48,
    OUTER_ROWS = 20;
  const outerSkirtCloth = createVerletCloth(OUTER_COLS, OUTER_ROWS, true);
  const outerSkirtMesh = createClothMesh(OUTER_COLS, OUTER_ROWS, true, chiffonMat, 3);

  // Volumetric Wet Hair Simulation:
  // 34 Verlet guide strands anchored seamlessly across crown, parting, temples, and nape,
  // rendered as 172 smooth interpolated camera-facing tapered silk ribbons + 38 wispy outer tendrils!
  const GUIDE_COUNT = 34;
  const GUIDE_NODES = 14;
  const guides = Array.from({ length: GUIDE_COUNT }, (_, i) => {
    const phi = (i / GUIDE_COUNT) * PI * 2;
    const ring = i % 3; // crown, mid, nape/temples
    const rFactor = ring === 0 ? 0.42 : ring === 1 ? 0.72 : 0.94;
    const len = lerp(128, 285, 0.25 + 0.75 * hash(i * 3.1 + 1.2));
    return {
      chain: createVerletChain(GUIDE_NODES, len / (GUIDE_NODES - 1)),
      phi,
      ring,
      rFactor,
      len,
      phase: hash(i * 5.7) * PI * 2,
      seed: hash(i * 9.3 + 0.4),
      width: lerp(5.5, 11.5, hash(i * 2.3 + 4.1)),
      // Distribute anchors deep across crown/upper-back so hair flows continuously from the skull.
      hx: lerp(-14, 22, ring === 0 ? 0.25 + 0.3 * hash(i) : 0.06 + 0.78 * (0.5 + 0.5 * cos(phi))),
      hy: lerp(-45, -8, ring === 0 ? hash(i * 1.9) * 0.42 : clamp(0.12 + 0.68 * (0.5 + 0.5 * sin(phi)), 0, 1)),
      hz: 26 * rFactor * sin(phi + (ring - 1) * 0.35),
    };
  });

  // Sort guide strands in pairs for cohesive interpolated lock clumps + wispy flyers.
  const RIBBON_COUNT = 176;
  const RIBBON_SEGS = 12; // vertices along length = RIBBON_SEGS + 1
  const ribbons = Array.from({ length: RIBBON_COUNT }, (_, r) => {
    const ga = r % GUIDE_COUNT;
    const gb = (ga + 1 + (r % 5 === 0 ? 2 : 0)) % GUIDE_COUNT;
    const wisp = r >= 132;
    const clump = wisp ? 0.25 + 0.7 * hash(r * 7.1) : 0.15 + 0.7 * hash(r * 3.3);
    const width = wisp ? lerp(1.1, 2.8, hash(r * 11.3)) : lerp(3.4, 8.8, hash(r * 4.7));
    const spread = (hash(r * 13.7) - 0.5) * (wisp ? 34 : 15);
    const spreadZ = (hash(r * 17.9) - 0.5) * (wisp ? 26 : 12);
    return {
      ga,
      gb,
      blend: hash(r * 6.13),
      wisp,
      clump,
      width,
      spread,
      spreadZ,
      seed: hash(r * 2.91 + 0.2),
      curlFreq: lerp(2.2, 5.2, hash(r * 8.3)),
      curlAmp: wisp ? lerp(5.5, 16.5, hash(r * 12.1)) : lerp(2.5, 8.5, hash(r * 5.9)),
    };
  });

  const hairGeo = new BufferGeometry();
  const hVertsPer = (RIBBON_SEGS + 1) * 2;
  const hPos = new Float32Array(RIBBON_COUNT * hVertsPer * 3);
  const hTan = new Float32Array(RIBBON_COUNT * hVertsPer * 3);
  const hUv = new Float32Array(RIBBON_COUNT * hVertsPer * 2);
  const hSeed = new Float32Array(RIBBON_COUNT * hVertsPer);
  const hIds = [];
  for (let r = 0; r < RIBBON_COUNT; r++) {
    const base = r * hVertsPer;
    const seed = ribbons[r].seed;
    for (let i = 0; i <= RIBBON_SEGS; i++) {
      const u = i / RIBBON_SEGS;
      hUv[(base + i * 2) * 2] = 0;
      hUv[(base + i * 2) * 2 + 1] = u;
      hUv[(base + i * 2 + 1) * 2] = 1;
      hUv[(base + i * 2 + 1) * 2 + 1] = u;
      hSeed[base + i * 2] = seed;
      hSeed[base + i * 2 + 1] = seed;
      if (i < RIBBON_SEGS) {
        const a = base + i * 2;
        hIds.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  hairGeo.setAttribute("position", new Float32BufferAttribute(hPos, 3));
  hairGeo.setAttribute("aTangent", new Float32BufferAttribute(hTan, 3));
  hairGeo.setAttribute("uv", new Float32BufferAttribute(hUv, 2));
  hairGeo.setAttribute("aSeed", new Float32BufferAttribute(hSeed, 1));
  hairGeo.setIndex(hIds);
  const hairMesh = new Mesh(hairGeo, hairRibbonMat);
  hairMesh.frustumCulled = false;
  hairMesh.renderOrder = 3;
  mesh.add(hairMesh);

  // Soft feathered hairline cap geometry hugging the scalp cranium (NO hard forehead ridge!).
  const CAP_RINGS = 12,
    CAP_SIDES = 28;
  const capGeo = new BufferGeometry();
  const capPos = new Float32Array((CAP_RINGS + 1) * (CAP_SIDES + 1) * 3);
  const capUv = new Float32Array((CAP_RINGS + 1) * (CAP_SIDES + 1) * 2);
  const capIds = [];
  for (let r = 0; r <= CAP_RINGS; r++) {
    for (let c = 0; c <= CAP_SIDES; c++) {
      const k = (r * (CAP_SIDES + 1) + c) * 2;
      capUv[k] = c / CAP_SIDES;
      capUv[k + 1] = r / CAP_RINGS;
      if (r < CAP_RINGS && c < CAP_SIDES) {
        const a = r * (CAP_SIDES + 1) + c;
        const b = a + 1;
        capIds.push(a, b, a + CAP_SIDES + 1, b, b + CAP_SIDES + 1, a + CAP_SIDES + 1);
      }
    }
  }
  capGeo.setAttribute("position", new Float32BufferAttribute(capPos, 3));
  capGeo.setAttribute("normal", new Float32BufferAttribute(new Float32Array(capPos.length), 3));
  capGeo.setAttribute("uv", new Float32BufferAttribute(capUv, 2));
  capGeo.setIndex(capIds);
  const capMesh = new Mesh(capGeo, hairCapMat);
  capMesh.frustumCulled = false;
  capMesh.renderOrder = 3;
  mesh.add(capMesh);

  // Spring-damper state for fluid human motion!
  const armTargets = [createSpring3(), createSpring3()];
  const armPoles = [createSpring3(0.24, 0.96, 0.36), createSpring3(0.24, 0.96, -0.36)];
  const wristPitch = [createSpring1(0), createSpring1(0)];
  const wristRoll = [createSpring1(0), createSpring1(0)];
  const wristYaw = [createSpring1(0), createSpring1(0)];
  const fingerCurl = [
    Array.from({ length: 5 }, () => createSpring1(0.2)),
    Array.from({ length: 5 }, () => createSpring1(0.2)),
  ];
  const fingerSpread = [createSpring1(0.2), createSpring1(0.2)];
  const headTiltSpring = createSpring1(0.06);
  const headYawSpring = createSpring1(0);
  const footLag = [createSpring1(0), createSpring1(0)];
  const bodyDrift = createSpring3(0, 0, 0);
  const warmSpring = createSpring3(-180, -20, 60);
  const glowSpring = createSpring1(0);

  let lastWrist = [null, null];
  let lastPalmScreen = [null, null];
  let lastHip = null;
  let lastHead = null;
  let lastFishId = [-1, -1];
  let seededPhysics = false;
  let simAccum = 0;

  // Helpers for seeding wrapped cloth meshes cleanly.
  function seedSleeve(cloth, shoulder, elbow, wrist, side, t) {
    const { cols, rows, pos, prev } = cloth;
    const axis1 = elbow.clone().sub(shoulder);
    const axis2 = wrist.clone().sub(elbow);
    const curve = new CatmullRomCurve3([
      shoulder,
      mixV(shoulder, elbow, 0.55),
      elbow,
      mixV(elbow, wrist, 0.72),
    ]);
    const pts = curve.getPoints(rows - 1);
    const refUp = V(0, 0, 1);
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      // Smooth teardrop bishop sleeve silhouette: snug shoulder -> rounded organza bell -> fine cuff!
      const bell =
        r === 0
          ? 24
          : r === rows - 1
            ? 11.5
            : 23 + 26 * pow(sin(v * PI), 1.18);
      const tang = pts[min(rows - 1, r + 1)].clone().sub(pts[max(0, r - 1)]).normalize();
      const lat = V().crossVectors(tang, refUp).normalize();
      const nrm = V().crossVectors(lat, tang).normalize();
      const c = pts[r];
      for (let cIdx = 0; cIdx < cols; cIdx++) {
        const ang = (cIdx / cols) * PI * 2;
        const gather = 1 + 0.14 * sin(ang * 5 + v * 3 + t * 0.4) * sin(v * PI);
        const k = (r * cols + cIdx) * 3;
        const x = c.x + (lat.x * cos(ang) + nrm.x * sin(ang)) * bell * gather;
        const y = c.y + (lat.y * cos(ang) + nrm.y * sin(ang)) * bell * gather;
        const z = c.z + (lat.z * cos(ang) + nrm.z * sin(ang)) * bell * gather * 0.92;
        pos[k] = prev[k] = x;
        pos[k + 1] = prev[k + 1] = y;
        pos[k + 2] = prev[k + 2] = z;
      }
    }
    cloth.setRestFromCurrent();
  }

  function seedSkirt(cloth, waistPts, spreadScale, extraLen, dir, t) {
    const { cols, rows, pos, prev } = cloth;
    const baseAxis = V(0, 0, 1);
    const tangent = dir.clone().normalize();
    const lat = V().crossVectors(tangent, baseAxis).normalize();
    const nrm = V().crossVectors(lat, tangent).normalize();
    const hip = waistPts[0];
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      const dist = v * (290 + extraLen);
      const curveLift = v * v * (extraLen > 0 ? 48 : 30);
      const cx = hip.x + tangent.x * dist + curveLift * 0.15;
      const cy = hip.y + tangent.y * dist - curveLift;
      const cz = hip.z + tangent.z * dist;
      const rw = lerp(42, 138 * spreadScale, pow(v, 0.78));
      const rd = lerp(62, 152 * spreadScale, pow(v, 0.82));
      for (let c = 0; c < cols; c++) {
        const ang = (c / cols) * PI * 2;
        // Soft natural bias-cut pleats built right into rest shape (with extra slack!).
        const pleat =
          1 +
          (extraLen > 0 ? 0.18 : 0.12) *
            pow(v, 0.75) *
            (0.65 * sin(ang * 5 + v * 1.8) + 0.35 * cos(ang * 8 - v * 2.4 + t * 0.2));
        const scallop = extraLen > 0 ? 20 * pow(v, 2.2) * (0.5 + 0.5 * sin(ang * 4 + 0.6)) : 0;
        const k = (r * cols + c) * 3;
        const px = cx + (lat.x * cos(ang) * rw + nrm.x * sin(ang) * rd) * pleat + tangent.x * scallop;
        const py = cy + (lat.y * cos(ang) * rw + nrm.y * sin(ang) * rd) * pleat + tangent.y * scallop;
        const pz = cz + (lat.z * cos(ang) * rw + nrm.z * sin(ang) * rd) * pleat + tangent.z * scallop;
        pos[k] = prev[k] = px;
        pos[k + 1] = prev[k + 1] = py;
        pos[k + 2] = prev[k + 2] = pz;
      }
    }
    cloth.setRestFromCurrent();
  }

  function pose(t, w, h, depth, dt, fish, still, sleeve, x0, y0, radius) {
    partIdx = 0;
    time.value = t;
    descent.value = depth;
    const snap = still || !seededPhysics;
    const stepDt = still ? 0 : clamp(dt || 0.016, 0.001, 0.05);

    const dive = depth * depth * (3 - 2 * depth);
    const mobile = w / h < 0.85;
    const portrait = w / h < 1.34;

    // Improved framing: entire swimmer (fingertips through flowing hair to toes) reads clearly!
    const baseScale = Math.min(w / (mobile ? 760 : 1240), h / 960);
    const scale = baseScale * (1 - (portrait ? 0.27 : 0.16) * dive);
    const [curX, curY] = field.sample(0.5, 0.44);

    // Layered irrational harmonic buoyant drift (never repeats stiffly).
    const driftTargetX =
      24 * sin(t * 0.41) + 11 * cos(t * 0.73 + 1.4) + 18 * curX * (1 - 0.5 * dive);
    const driftTargetY =
      18 * sin(t * 0.57 + 0.8) + 9 * sin(t * 0.91) + 14 * curY * (1 - 0.5 * dive);
    bodyDrift.step(driftTargetX, driftTargetY, 0, stepDt, 0.35, 0.9, snap);

    const ox = w * (mobile ? 0.49 : 0.48) + scale * bodyDrift.x;
    const oy = h * (mobile ? 0.44 : 0.40) + scale * bodyDrift.y;

    // At 40M: keep her full graceful ascending silhouette clearly framed above the bottom deck.
    const diveX = portrait
      ? x0 + 0.50 * radius + scale * 128
      : x0 + radius * 0.98 + scale * 165;
    const diveY = portrait
      ? y0 + 0.44 * radius + scale * 78
      : y0 - scale * 26;

    const X = lerp(ox, diveX, dive);
    const Y = lerp(oy, diveY, dive);

    const spin =
      (portrait ? 0.92 * dive : -0.14 * dive) +
      0.052 * sin(t * 0.53) +
      0.028 * cos(t * 0.87 + 1.1) +
      0.038 * curX;

    const zs = Math.min(scale, 1.05);
    mesh.position.set(X, h - Y, 148);
    mesh.scale.set(scale, -scale, zs);
    mesh.rotation.z = -spin;

    // True local buoyancy UP vector (points toward sunlit surface even as portrait dive rotates!).
    const upX = -sin(spin);
    const upY = -cos(spin);

    const joints = [];
    const capsules = [];
    const emitters = [];

    function toScreen(p) {
      return {
        sx: X + (p.x * cos(spin) - p.y * sin(spin)) * scale,
        sy: Y + (p.x * sin(spin) + p.y * cos(spin)) * scale,
        zw: 148 + p.z * zs,
      };
    }

    function addJoint(p, r, hand = false) {
      const s = toScreen(p);
      const j = { sx: s.sx, sy: s.sy, zw: s.zw, radius: r * scale, hand };
      joints.push(j);
      return j;
    }

    function addCapsule(a, b, r) {
      const sa = toScreen(a);
      const sb = toScreen(b);
      capsules.push({
        ax: sa.sx,
        ay: sa.sy,
        az: sa.zw,
        bx: sb.sx,
        by: sb.sy,
        bz: sb.zw,
        r: r * scale,
      });
    }

    // Slow diaphragmatic underwater breathing + organic pelvic roll.
    const breath = sin(t * 1.15) * 0.72 + sin(t * 0.53 + 0.6) * 0.28;
    const roll = t * 0.58 + 0.24 * sin(t * 0.37);
    const arch = 14 * dive + 6 * sin(t * 0.44);

    // Core spinal frame: upper chest (0,0,0) -> waist -> pelvis/hip.
    const hip = V(
      128 + 11 * sin(roll) - arch * 0.25,
      138 + 14 * cos(roll * 0.92) + 8 * dive,
      11 * sin(roll * 0.78),
    );
    const chestCenter = V(-4 + 2 * breath, 2 + 2.5 * breath, 0);
    const neckBase = V(-26 - arch * 0.3, -29 - 2 * breath, 0);
    const waist = V(
      lerp(neckBase.x, hip.x, 0.66) + 4 * sin(roll * 0.8),
      lerp(neckBase.y, hip.y, 0.66) + 3 * cos(roll * 0.7),
      hip.z * 0.4,
    );

    // Seamless feminine torso (base of neck -> clavicles -> bust -> ribcage -> waist -> hips).
    loftTube(
      skinMat,
      [
        V(-34, -42, 0),
        neckBase,
        V(-6, -8, 0),
        V(14, 24, 0),
        V(44, 58, 0),
        waist,
        hip,
        shift(hip, 26, 18, 0),
      ],
      [
        [17, 17],
        [24, 34],
        [34, 56],
        [44 + breath * 2.2, 58],
        [36, 48],
        [31, 44],
        [47, 64],
        [29, 44],
      ],
      34,
      40,
      { renderOrder: 1, initAxis: V(0, 0, 1) },
    );

    // Draped opaque silk bodice overlapping torso smoothly (no harsh waist cut!).
    const bodiceWidths = [
      [25.5, 36],
      [36, 58],
      [47.5 + breath * 2.2, 60.5],
      [38.5, 50.5],
      [34.5, 47],
      [40, 54],
      [44, 59],
    ];
    loftTube(
      silkCoreMat,
      [
        neckBase,
        V(-6, -8, 0),
        V(14, 24, 0),
        V(44, 58, 0),
        waist,
        mixV(waist, hip, 0.45),
        shift(hip, 4, 4, 0),
      ],
      bodiceWidths,
      28,
      44,
      { renderOrder: 1, initAxis: V(0, 0, 1), foldAmp: 0.048, foldPhase: t * 0.25 },
    );

    addJoint(V(4, 8, 0), 54);
    addJoint(hip, 58);
    addCapsule(neckBase, waist, 44);
    addCapsule(waist, hip, 52);

    // Track brightest nearby fish for warm amber bounce light on skin & sheer sleeves!
    let bestFishDist = 320;
    let bestFishLocal = null;

    // Local body capsule colliders for hair & skirt simulation.
    const bodyColliders = [
      { ax: neckBase.x, ay: neckBase.y, az: neckBase.z, bx: hip.x, by: hip.y, bz: hip.z, r: 44 },
    ];

    const wristPositions = [];
    const shoulderPositions = [];
    const elbowPositions = [];

    // Smooth fish-guided spring IK arms + seamless arm-to-palm mesh + 5 spring-lagged fingers!
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 1 : -1; // i=0 is leading closer arm (+z)
      const phase = t * 0.82 + i * 2.65;

      // Graceful rest sweep (gentle figure-8 float, not stiff oscillating piston!).
      const rest = V(
        i === 0
          ? -216 + 24 * sin(phase) + 12 * cos(phase * 1.63)
          : -146 + 22 * cos(phase * 0.9) + 10 * sin(phase * 1.41),
        i === 0
          ? -12 + 44 * sin(phase * 0.88) + 16 * sin(phase * 1.54 + 0.7)
          : 152 + 34 * sin(phase * 0.94) + 11 * cos(phase * 1.7),
        side * (78 + 8 * sin(phase * 0.61)),
      );

      // Smooth attention-weighted fish pursuit (softmax blend -> zero twitchy target snaps!).
      let wSum = 0,
        fxSum = 0,
        fySum = 0,
        fzSum = 0,
        nearScore = 999,
        nearId = -1;
      for (let fi = 0; fi < fish.length; fi++) {
        const f = fish[fi];
        if (!(f.len > 1) || f.x < 0 || f.x > w || f.y < 0 || f.y > h) continue;
        const p = V((f.x - X) / scale, (f.y - Y) / scale, (310 * f.distance - 148) / zs);
        p.applyAxisAngle(V(0, 0, 1), -spin);
        const d = p.distanceTo(rest);
        if (d < bestFishDist) {
          bestFishDist = d;
          bestFishLocal = p;
        }
        if (d < 290) {
          const wt = exp(-(d * d) / (155 * 155)) * (fi === lastFishId[i] ? 1.38 : 1.0);
          wSum += wt;
          fxSum += p.x * wt;
          fySum += p.y * wt;
          fzSum += p.z * wt;
          if (d < nearScore) {
            nearScore = d;
            nearId = fi;
          }
        }
      }
      lastFishId[i] = nearId;
      let fishAttention = 0;
      if (wSum > 0.01) {
        const attn = clamp((1 - nearScore / 290) * 0.92, 0, 0.85);
        fishAttention = attn;
        const fAvg = V(fxSum / wSum, fySum / wSum, fzSum / wSum);
        // Stop gracefully just beneath/beside the fish so hands invite rather than grab/clip!
        rest.lerp(shift(fAvg, 48, 12, 0), attn * (1 - 0.65 * dive));
      }

      // Soft arched ascending ballet pose at 40M (curved elbows, tender open hands reaching up!).
      const diveTarget = i === 0
        ? V(-208 + 14 * sin(t * 0.68), -52 + 12 * cos(t * 0.55), 74)
        : V(-172 + 12 * cos(t * 0.62), 116 + 14 * sin(t * 0.51), -74);
      rest.lerp(diveTarget, dive);

      // Second-order damped spring gives wrist natural weight and inertia in water!
      const wtSpring = armTargets[i].step(rest.x, rest.y, rest.z, stepDt, 0.56 + 0.06 * i, 0.84, snap);
      const target = V(wtSpring.x, wtSpring.y, wtSpring.z);

      // Natural scapular rhythm: reaching up/forward lifts & protracts the shoulder subtly!
      const reachUp = clamp((-target.y - 20) / 140, -0.5, 1);
      const reachFwd = clamp((-target.x - 150) / 100, -0.4, 1);
      const shoulder = V(
        side * 7 - reachFwd * 9 - arch * 0.2,
        -side * 4 - reachUp * 11 - 2.4 * breath,
        side * 50,
      );
      const clavicleRoot = V(10, 6, side * 12);

      // Two-bone IK with spring-smoothed soft elbow pole (gentle outward float, never stiff!).
      const maxReach = 248; // keep generous slight curve so elbow NEVER locks straight!
      const dirRaw = target.clone().sub(shoulder);
      const d = clamp(dirRaw.length(), 112, maxReach);
      const dir = dirRaw.normalize();
      const wrist = shoulder.clone().addScaledVector(dir, d);

      const L1 = 138,
        L2 = 128;
      const along = (d * d + L1 * L1 - L2 * L2) / (2 * d);
      const poleRaw = armPoles[i].step(
        0.18 + 0.08 * sin(phase * 0.72),
        0.92 + 0.08 * cos(phase * 0.64),
        side * (0.42 + 0.14 * sin(phase * 0.45)),
        stepDt,
        0.48,
        0.9,
        snap,
      );
      const pole = V(poleRaw.x, poleRaw.y, poleRaw.z);
      pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      const bendH = sqrt(max(25, L1 * L1 - along * along));
      const elbow = shoulder.clone().addScaledVector(dir, along).addScaledVector(pole, bendH);

      // Compute real wrist velocity for natural water-drag follow-through on palm & fingers!
      let wvx = 0,
        wvy = 0,
        wvz = 0;
      if (lastWrist[i] && !snap && stepDt > 0) {
        wvx = clamp((wrist.x - lastWrist[i].x) / stepDt, -260, 260);
        wvy = clamp((wrist.y - lastWrist[i].y) / stepDt, -260, 260);
        wvz = clamp((wrist.z - lastWrist[i].z) / stepDt, -260, 260);
      }
      lastWrist[i] = wrist.clone();

      // Wrist follow-through angles driven by forearm direction + velocity drag + gentle wave!
      const foreDir = wrist.clone().sub(elbow).normalize();
      const basePitch = atan2(foreDir.y, -foreDir.x);
      // Moving upward drags palm softly DOWN (+pitch); moving down floats palm gently UP!
      const dragPitch = clamp(wvy * 0.0028, -0.42, 0.42) + 0.11 * sin(phase - 0.85) + fishAttention * -0.18;
      const dragRoll = clamp(wvz * 0.0026, -0.35, 0.35) + (0.28 + 0.18 * cos(phase * 0.77 - 0.6)) * side;
      const dragYaw = clamp(wvx * 0.0018, -0.22, 0.22) + (i === 0 ? 0.12 : 0.22) + 0.08 * sin(phase * 0.6);

      const pAngle = wristPitch[i].step(basePitch * 0.68 + dragPitch, stepDt, 1.05, 0.72, snap);
      const rAngle = wristRoll[i].step(dragRoll, stepDt, 0.9, 0.76, snap);
      const yAngle = wristYaw[i].step(dragYaw, stepDt, 0.85, 0.78, snap);

      // Build clean orthonormal hand basis (handFwd toward fingertips, handAcross thumb->pinky, handNormal back->palm).
      const handFwd = V(-cos(pAngle) * cos(yAngle), sin(pAngle) * cos(yAngle), side * sin(yAngle)).normalize();
      const refZ = V(sin(rAngle) * 0.45 * side, -0.32 * side + 0.14 * cos(rAngle), side * cos(rAngle)).normalize();
      const handAcross = V().crossVectors(handFwd, refZ);
      if (handAcross.lengthSq() < 1e-4) handAcross.set(0, 1, 0);
      handAcross.normalize();
      // Keep handAcross oriented consistently vertically across sides so thumb always sits on top!
      if (handAcross.y < 0) handAcross.negate();
      const handNormal = V().crossVectors(handAcross, handFwd).normalize();

      // Continuous sculpted arm -> slender oval wrist -> organic cupped palm (rw=across, rd=thickness!).
      const palmMid = wrist.clone().addScaledVector(handFwd, 19);
      const palmEnd = wrist.clone().addScaledVector(handFwd, 36);
      loftTube(
        skinMat,
        [
          clavicleRoot,
          shoulder,
          mixV(shoulder, elbow, 0.45),
          mixV(shoulder, elbow, 0.84),
          elbow,
          mixV(elbow, wrist, 0.28),
          mixV(elbow, wrist, 0.72),
          mixV(elbow, wrist, 0.91),
          wrist,
          palmMid,
          palmEnd,
        ],
        [
          [26, 26],
          [23.5, 24],
          [19.5, 19.5],
          [17.0, 16.5],
          [16.2, 15.8],
          [17.2, 15.6],
          [12.4, 11.4],
          [10.2, 8.8],
          [11.4, 8.2],
          [16.6, 7.6],
          [16.2, 6.2],
        ],
        44,
        24,
        {
          renderOrder: 1,
          initAxis: handNormal,
          endFrame: { normal: handNormal, across: handAcross, blendStart: 0.64 },
          cupAmp: side * 3.4,
        },
      );

      // Five slender multi-jointed fingers with cascading underwater spring-damper drag!
      const palmPush = -(wvx * handNormal.x + wvy * handNormal.y + wvz * handNormal.z);
      const spreadT = fingerSpread[i].step(
        clamp(0.18 + 0.14 * sin(phase * 0.65) + fishAttention * 0.20 - clamp(palmPush * 0.001, -0.08, 0.16), 0.06, 0.50),
        stepDt,
        0.95,
        0.78,
        snap,
      );

      const fingerSpecs = [
        // Graceful classical hand grouping: index gently poised, middle/ring paired, pinky soft-curled!
        // [lateralOffset, length, baseWidth, isThumb, phaseLag, baseCurlBias, splayBias]
        [-11.0, 37.5, 3.25, false, 0.0, 0.14, -0.14], // index
        [-3.4, 42.5, 3.35, false, 0.22, 0.28, -0.02], // middle
        [3.4, 39.0, 3.10, false, 0.44, 0.42, 0.04], // ring
        [10.2, 30.5, 2.65, false, 0.68, 0.62, 0.16], // pinky
        [-11.4, 28.0, 3.75, true, -0.14, 0.18, -0.44], // opposable thumb!
      ];

      for (let k = 0; k < 5; k++) {
        const [latOff, fLen, fRad, isThumb, lag, curlBias, splayBias] = fingerSpecs[k];
        // Velocity drag curls fingers gracefully opposite hand motion (balletic underwater grace!).
        const waveCurl = curlBias + 0.24 * sin(phase * 0.95 - lag * 2.4);
        const targetCurl = clamp(
          waveCurl + (palmPush * 0.0044 * (0.75 + 0.16 * k)) - fishAttention * 0.10,
          0.06,
          1.12,
        );
        const curl = fingerCurl[i][k].step(targetCurl, stepDt, 1.32 - 0.12 * k, 0.64, snap);

        // Root each finger DEEP inside the sculpted palm mound so knuckles & webbing merge seamlessly!
        const root = wrist
          .clone()
          .addScaledVector(handFwd, isThumb ? 13 : 29)
          .addScaledVector(handAcross, latOff)
          .addScaledVector(handNormal, isThumb ? -2.2 : 0.4);

        const splay = splayBias * (0.85 + spreadT * 0.75);

        const fDir = handFwd
          .clone()
          .addScaledVector(handAcross, splay)
          .addScaledVector(handNormal, isThumb ? -0.16 : 0.04)
          .normalize();

        // 3 cascading phalanges (MCP -> PIP -> DIP -> tip) curving along delicate balletic arcs!
        const a1 = curl * (isThumb ? 0.30 : 0.36);
        const a2 = curl * (isThumb ? 0.68 : 0.98);
        const a3 = curl * (isThumb ? 0.98 : 1.56);

        const l1 = fLen * 0.43;
        const l2 = fLen * 0.31;
        const l3 = fLen * 0.26;

        const d1 = fDir.clone().addScaledVector(handNormal, -sin(a1) * 0.7).normalize();
        const d2 = fDir.clone().addScaledVector(handNormal, -sin(a2) * 1.05).normalize();
        const d3 = fDir.clone().addScaledVector(handNormal, -sin(a3) * 1.25).normalize();

        const p1 = root.clone().addScaledVector(d1, l1);
        const p2 = p1.clone().addScaledVector(d2, l2);
        const p3 = p2.clone().addScaledVector(d3, l3);

        loftTube(
          skinMat,
          [root, mixV(root, p1, 0.55), p1, p2, p3],
          [
            [fRad * 1.25, fRad * 1.22],
            [fRad * 0.98, fRad * 0.96],
            [fRad * 0.85, fRad * 0.84],
            [fRad * 0.62, fRad * 0.60],
            [0.85, 0.70],
          ],
          14,
          10,
          { renderOrder: 1, initAxis: handNormal },
        );

        // Emit faint bubbles from fingertips during lively glides!
        if (k === 1 && !still) {
          const tipS = toScreen(p3);
          emitters.push({ x: tipS.sx, y: tipS.sy, z: tipS.zw, rate: 0.45 + min(1, abs(wvy) * 0.008), kind: 0 });
        }
      }

      // Billowing sheer Verlet bishop sleeve (shoulder -> gathered forearm cuff just above wrist!).
      const sCloth = sleeveCloths[i];
      if (!sCloth.isSeeded() || snap) {
        seedSleeve(sCloth, shoulder, elbow, wrist, side, t);
      }
      const cuffCenter = mixV(elbow, wrist, 0.84);
      const armTang = wrist.clone().sub(elbow).normalize();
      const sLat = V().crossVectors(shoulder.clone().sub(elbow).normalize(), V(0, 0, 1)).normalize();
      const sNrm = V().crossVectors(sLat, shoulder.clone().sub(elbow).normalize()).normalize();
      const cLat = V().crossVectors(armTang, V(0, 0, 1)).normalize();
      const cNrm = V().crossVectors(cLat, armTang).normalize();

      sCloth.pinRow(0, (c, p, pr, k) => {
        const ang = (c / SLEEVE_COLS) * PI * 2;
        const x = shoulder.x + (sLat.x * cos(ang) + sNrm.x * sin(ang)) * 27;
        const y = shoulder.y + (sLat.y * cos(ang) + sNrm.y * sin(ang)) * 27;
        const z = shoulder.z + (sLat.z * cos(ang) + sNrm.z * sin(ang)) * 26;
        p[k] = pr[k] = x;
        p[k + 1] = pr[k + 1] = y;
        p[k + 2] = pr[k + 2] = z;
      });
      sCloth.pinRow(SLEEVE_ROWS - 1, (c, p, pr, k) => {
        const ang = (c / SLEEVE_COLS) * PI * 2;
        const x = cuffCenter.x + (cLat.x * cos(ang) + cNrm.x * sin(ang)) * 11.5;
        const y = cuffCenter.y + (cLat.y * cos(ang) + cNrm.y * sin(ang)) * 11.5;
        const z = cuffCenter.z + (cLat.z * cos(ang) + cNrm.z * sin(ang)) * 11.5;
        p[k] = pr[k] = x;
        p[k + 1] = pr[k + 1] = y;
        p[k + 2] = pr[k + 2] = z;
      });

      const armColliders = [
        { ax: shoulder.x, ay: shoulder.y, az: shoulder.z, bx: elbow.x, by: elbow.y, bz: elbow.z, r: 30 },
        { ax: elbow.x, ay: elbow.y, az: elbow.z, bx: wrist.x, by: wrist.y, bz: wrist.z, r: 24 },
      ];
      if (!snap) {
        sCloth.step({
          dt: min(stepDt, 0.022),
          t,
          drag: 0.90,
          buoyancy: 38,
          upX,
          upY,
          driftX: 16 * curX - wvx * 0.22,
          driftY: 16 * curY - wvy * 0.22,
          flowAmp: 78,
          pinBottom: true,
          colliders: armColliders,
          iterations: 4,
          phase: i * 2.1,
          flutterAmp: 74,
          bendStiff: 0.09,
        });
      }
      sleeveMeshes[i].sync(sCloth);

      // Export full arm capsules so fish NEVER clip through her forearm or bicep!
      addCapsule(shoulder, elbow, 26);
      addCapsule(elbow, wrist, 21);
      addCapsule(wrist, palmEnd, 22);
      addJoint(shoulder, 28);
      addJoint(elbow, 22);
      addJoint(mixV(elbow, wrist, 0.5), 18);
      const palm = addJoint(palmEnd, 24, true);

      if (lastPalmScreen[i] && !still) {
        const sp = clamp((palm.sy - lastPalmScreen[i].sy) / h, -0.025, 0.025);
        const spx = clamp((palm.sx - lastPalmScreen[i].sx) / w, -0.025, 0.025);
        field.push(palm.sx / w, palm.sy / h, 0.036, (sp + spx * 0.5) * 3.1);
      }
      lastPalmScreen[i] = palm;
      wristPositions.push(wrist);
      shoulderPositions.push(shoulder);
      elbowPositions.push(elbow);
      bodyColliders.push(
        { ax: shoulder.x, ay: shoulder.y, az: shoulder.z, bx: elbow.x, by: elbow.y, bz: elbow.z, r: 26 },
      );
    }

    // Update smooth warm fish bounce-light uniform!
    if (bestFishLocal) {
      warmSpring.step(bestFishLocal.x, bestFishLocal.y, bestFishLocal.z, stepDt, 1.4, 0.9, snap);
      glowSpring.step(clamp(1 - bestFishDist / 290, 0, 1), stepDt, 1.2, 0.9, snap);
    } else {
      glowSpring.step(0, stepDt, 1.0, 0.9, snap);
    }
    fishWarm.value.set(warmSpring.x, warmSpring.y, warmSpring.z);
    fishGlow.value = glowSpring.v * (1 - 0.5 * dive);

    // Sculpted Head & Delicate Feminine Profile with gaze tracking toward leading hand/heart!
    const gazeTarget =
      0.06 +
      0.075 * sin(roll * 0.85) -
      0.00085 * armTargets[0].y +
      dive * 0.24; // softly lifts chin toward heart shoal at 40M!
    const tilt = headTiltSpring.step(clamp(gazeTarget, -0.25, 0.42), stepDt, 0.72, 0.88, snap);
    const headYaw = headYawSpring.step(0.08 * sin(t * 0.37) + 0.06 * dive, stepDt, 0.6, 0.9, snap);

    const headCenter = V(-49 - arch * 0.35, -76 - 2 * breath, 0);
    const head = (x, y, z) => {
      const xz = x * cos(headYaw) + z * sin(headYaw);
      const zz = -x * sin(headYaw) + z * cos(headYaw);
      return V(
        headCenter.x + xz * cos(tilt) + y * sin(tilt),
        headCenter.y + y * cos(tilt) - xz * sin(tilt),
        zz,
      );
    };

    // High-resolution anatomical head-face-neck profile:
    // [y, xOffset, rx(front-back), rz(width), faceNotch, craniumBack]
    const face = [
      [-55, 6, 3, 3, 0, 0],
      [-51, 6, 22, 21, 0, 2],
      [-43, 6, 35, 31, 0, 4],
      [-32, 5, 43, 37, 0, 6],
      [-18, 4, 44, 39, 0, 5],
      [-7, 2, 42, 37, 2.5, 4], // brow / eye socket dip
      [-1, 1, 41, 36, 4.2, 3], // upper bridge recess
      [5, 0, 44, 35, 0.4, 2], // delicate nose tip!
      [10, 0, 39, 34, 6.2, 1], // under-nose / philtrum
      [14, 0, 41, 33, 2.2, 0], // soft upper lip
      [17, 0, 38, 32, 4.6, 0], // lip parting
      [21, 0, 40, 31, 2.4, 0], // fuller lower lip
      [25, 0, 37, 30, 5.1, 0], // chin cleft
      [30, 1, 38, 28, 1.5, 0], // graceful chin
      [37, -3, 31, 24, 0.5, 0], // jawline taper
      [44, -8, 22, 20, 0, 0], // upper throat
      [54, -4, 21, 20, 0, 0], // slender neck
      [68, 4, 24, 24, 0, 0], // seamlessly seated in torso base!
    ];
    loftTube(
      skinMat,
      face.map(([y, x]) => head(x, y, 0)),
      face.map(([, , rx, rz, n, b]) => [rx, rz, n, b]),
      50,
      48,
      { renderOrder: 1, fixedTangent: head(0, 1, 0).sub(head(0, 0, 0)).normalize(), profile: true },
    );
    addJoint(head(0, -2, 0), 44);
    bodyColliders.push({
      ax: head(2, -16, 0).x,
      ay: head(2, -16, 0).y,
      az: head(2, -16, 0).z,
      bx: head(4, 22, 0).x,
      by: head(4, 22, 0).y,
      bz: head(4, 22, 0).z,
      r: 42,
    });

    // Soft feathered scalp hair cap hugging crown/back/nape seamlessly inside hairline!
    const cPos = capGeo.attributes.position;
    for (let r = 0; r <= CAP_RINGS; r++) {
      const v = r / CAP_RINGS;
      const lat = lerp(-0.56, 1.32, v);
      for (let c = 0; c <= CAP_SIDES; c++) {
        const u = c / CAP_SIDES;
        const lon = lerp(-PI * 0.50, PI * 0.50, u);
        const lx = 8 + (42.5 + 1.0 * v) * cos(lat * 0.72) * cos(lon);
        const ly = -16 + 42.0 * sin(lat - 0.36);
        const lz = (37.5 + 1.0 * v) * cos(lat * 0.72) * sin(lon);
        const hp = head(lx, ly, lz);
        cPos.setXYZ(r * (CAP_SIDES + 1) + c, hp.x, hp.y, hp.z);
      }
    }
    cPos.needsUpdate = true;
    capGeo.computeVertexNormals();

    // Flowing Verlet Legs & Graceful Pointed Feet!
    const knees = [],
      ankles = [],
      toes = [];
    for (const side of [-1, 1]) {
      const kickPhase = t * 0.96 + (side === 1 ? 0 : 0.78);
      const kick = sin(kickPhase);
      const hipJ = shift(hip, 0, 2, side * 34);

      const thighAng = 0.62 + side * 0.24 + 0.14 * kick - dive * 0.22;
      const kneeBend = 0.56 + 0.22 * side + 0.22 * sin(kickPhase - 0.85) + dive * 0.25;
      const calfAng = thighAng - kneeBend;

      const knee = shift(hipJ, 178 * cos(thighAng), 178 * sin(thighAng), side * 22);
      const ankle = shift(knee, 176 * cos(calfAng), 176 * sin(calfAng), side * 12);

      // Spring-damped ankle trail makes pointed toes feather organically after every kick!
      const ftAng = footLag[side === 1 ? 0 : 1].step(calfAng + 0.32 + 0.18 * cos(kickPhase - 1.2), stepDt, 1.15, 0.75, snap);
      const foot = (dist) => shift(ankle, dist * cos(ftAng), dist * sin(ftAng), side * 2);
      const toeTip = foot(82);

      loftTube(
        skinMat,
        [hipJ, mixV(hipJ, knee, 0.5), knee, mixV(knee, ankle, 0.34), ankle, foot(28), foot(64), toeTip],
        [
          [38, 40],
          [30, 32],
          [20, 21],
          [23, 24],
          [12.5, 13.5],
          [14, 16],
          [9.5, 13.5],
          [2.2, 5.5],
        ],
        38,
        20,
        { renderOrder: 1, initAxis: V(0, 0, 1) },
      );

      knees.push(knee);
      ankles.push(ankle);
      toes.push(toeTip);
      addJoint(knee, 42);
      addJoint(ankle, 18);
      addCapsule(hipJ, knee, 34);
      addCapsule(knee, ankle, 24);
      bodyColliders.push(
        { ax: hipJ.x, ay: hipJ.y, az: hipJ.z, bx: knee.x, by: knee.y, bz: knee.z, r: 32 },
        { ax: knee.x, ay: knee.y, az: knee.z, bx: ankle.x, by: ankle.y, bz: ankle.z, r: 22 },
      );
      if (!still) {
        const ts = toScreen(toeTip);
        emitters.push({ x: ts.sx, y: ts.sy, z: ts.zw, rate: 0.25, kind: 1 });
      }
    }

    // Track hip velocity to give dress & hair real inertia when floating/diving!
    let hvx = 0,
      hvy = 0;
    if (lastHip && !snap && stepDt > 0) {
      hvx = clamp((hip.x - lastHip.x) / stepDt, -180, 180);
      hvy = clamp((hip.y - lastHip.y) / stepDt, -180, 180);
    }
    lastHip = hip.clone();

    let headVx = 0,
      headVy = 0;
    const hNow = head(0, 0, 0);
    if (lastHead && !snap && stepDt > 0) {
      headVx = clamp((hNow.x - lastHead.x) / stepDt, -180, 180);
      headVy = clamp((hNow.y - lastHead.y) / stepDt, -180, 180);
    }
    lastHead = hNow.clone();

    // Update Inner Silk Skirt + Outer Sheer Chiffon Overskirt Verlet Cloths!
    const kneeMid = mixV(knees[0], knees[1], 0.5);
    const ankleMid = mixV(ankles[0], ankles[1], 0.5);
    const skirtDir = mixV(kneeMid, ankleMid, 0.35).sub(waist).normalize();

    const r = innerSkirtCloth; // keep skirt seeding aligned softly with waist-to-hip slope
    if (!r.isSeeded() || snap) {
      seedSkirt(innerSkirtCloth, [waist], 0.96, 12, skirtDir, t);
      seedSkirt(outerSkirtCloth, [waist], 1.24, 62, skirtDir, t);
    }

    const wLat = V().crossVectors(skirtDir, V(0, 0, 1)).normalize();
    const wNrm = V().crossVectors(wLat, skirtDir).normalize();
    const skirtAttach = mixV(waist, hip, 0.08);
    const pinWaist = (cloth, cols, rx, rz) => {
      cloth.pinRow(0, (c, p, pr, k) => {
        const ang = (c / cols) * PI * 2;
        const x = skirtAttach.x + (wLat.x * cos(ang) * rx + wNrm.x * sin(ang) * rz);
        const y = skirtAttach.y + (wLat.y * cos(ang) * rx + wNrm.y * sin(ang) * rz);
        const z = skirtAttach.z + (wLat.z * cos(ang) * rx + wNrm.z * sin(ang) * rz);
        p[k] = pr[k] = x;
        p[k + 1] = pr[k + 1] = y;
        p[k + 2] = pr[k + 2] = z;
      });
    };
    pinWaist(innerSkirtCloth, INNER_COLS, 33.5, 45.5);
    pinWaist(outerSkirtCloth, OUTER_COLS, 35.5, 48);

    const legColliders = bodyColliders.slice(-4); // thigh + calf capsules keep knees shaping the skirt!
    const outerColliders = legColliders.map((c) => ({ ...c, r: c.r + 22 }));

    const currentWakeX = curX * 125 - hvx * 0.55;
    const currentWakeY = curY * 125 - hvy * 0.55;

    if (!snap) {
      // Sub-step cloth integration stably for silky slow motion underwater (lush curving pleats, never flat!).
      simAccum += stepDt;
      const subDt = 1 / 60;
      const steps = min(3, Math.max(1, Math.floor(simAccum / subDt)));
      simAccum = min(simAccum - steps * subDt, 0.03);
      for (let st = 0; st < steps; st++) {
        innerSkirtCloth.step({
          dt: subDt,
          t,
          drag: 0.905,
          buoyancy: 22,
          upX,
          upY,
          driftX: 84 + currentWakeX,
          driftY: 36 + currentWakeY,
          flowAmp: 88,
          colliders: legColliders,
          iterations: 3,
          phase: 0.3,
          flutterAmp: 92,
          bendStiff: 0.14,
        });
        outerSkirtCloth.step({
          dt: subDt,
          t,
          drag: 0.916,
          buoyancy: 32,
          upX,
          upY,
          driftX: 74 + currentWakeX * 1.12,
          driftY: 30 + currentWakeY * 1.12,
          flowAmp: 158,
          colliders: outerColliders,
          iterations: 3,
          phase: 1.7,
          flutterAmp: 178,
          bendStiff: 0.06,
        });
      }
    }
    innerSkirtMesh.sync(innerSkirtCloth);
    outerSkirtMesh.sync(outerSkirtCloth);

    // Emit faint trailing bubbles off billowing overskirt hem!
    if (!still) {
      for (let c = 0; c < OUTER_COLS; c += 12) {
        const k = ((OUTER_ROWS - 1) * OUTER_COLS + c) * 3;
        const hp = toScreen(V(outerSkirtCloth.pos[k], outerSkirtCloth.pos[k + 1], outerSkirtCloth.pos[k + 2]));
        emitters.push({ x: hp.sx, y: hp.sy, z: hp.zw, rate: 0.22, kind: 1 });
      }
    }

    // Update Volumetric Verlet Hair Guide Strands (real buoyancy + turbulent flow + head/shoulder collision)!
    for (let g = 0; g < GUIDE_COUNT; g++) {
      const gd = guides[g];
      const root = head(gd.hx, gd.hy, gd.hz);
      // Taper initial guide tangents smoothly up-back into main wavy plume (never sideways nape spike!).
      const outDir = head(gd.hx + 14, gd.hy - 28 - 10 * gd.rFactor, gd.hz * 0.9).sub(root).normalize();
      if (!gd.chain.isSeeded() || snap) {
        gd.chain.init(
          root.x,
          root.y,
          root.z,
          lerp(outDir.x, upX * 0.55 + 0.72, 0.55),
          lerp(outDir.y, upY * 0.65 - 0.35, 0.55),
          outDir.z * 0.55,
        );
      }
      if (!snap) {
        gd.chain.step({
          rx: root.x,
          ry: root.y,
          rz: root.z,
          dirX: outDir.x,
          dirY: outDir.y,
          dirZ: outDir.z,
          upX,
          upY,
          // Balanced buoyancy + lush curling eddies sweep hair into sinuous wavy ribbons like cover.jpg!
          buoyancy: 98 + 52 * gd.seed,
          flowAmp: 225,
          t,
          phase: gd.phase,
          dt: min(stepDt, 0.022),
          drag: 0.912,
          rootStiff: 92,
          colliders: bodyColliders,
          iterations: 5,
          extraX: 148 + curX * 155 - headVx * 0.85,
          extraY: curY * 155 - headVy * 0.85 - 28 * (1 - dive),
          waveFreq: 0.85 + 0.28 * gd.seed,
          curlAmp: 102 + 48 * gd.seed,
        });
      }
      if (!still && g % 7 === 0) {
        const lastK = (GUIDE_NODES - 1) * 3;
        const ts = toScreen(V(gd.chain.pos[lastK], gd.chain.pos[lastK + 1], gd.chain.pos[lastK + 2]));
        emitters.push({ x: ts.sx, y: ts.sy, z: ts.zw, rate: 0.24, kind: 2 });
      }
    }

    // Build 176 interpolated camera-facing silky hair ribbons from the 34 live Verlet guides!
    const hPosAttr = hairGeo.attributes.position;
    const hTanAttr = hairGeo.attributes.aTangent;
    for (let r = 0; r < RIBBON_COUNT; r++) {
      const rb = ribbons[r];
      const ga = guides[rb.ga].chain.pos;
      const gb = guides[rb.gb].chain.pos;
      const base = r * hVertsPer;
      for (let i = 0; i <= RIBBON_SEGS; i++) {
        const u = i / RIBBON_SEGS;
        const fIdx = u * (GUIDE_NODES - 1);
        const i0 = min(GUIDE_NODES - 2, Math.floor(fIdx));
        const frac = fIdx - i0;
        const k0 = i0 * 3,
          k1 = k0 + 3;

        const ax = lerp(ga[k0], ga[k1], frac);
        const ay = lerp(ga[k0 + 1], ga[k1 + 1], frac);
        const az = lerp(ga[k0 + 2], ga[k1 + 2], frac);
        const bx = lerp(gb[k0], gb[k1], frac);
        const by = lerp(gb[k0 + 1], gb[k1 + 1], frac);
        const bz = lerp(gb[k0 + 2], gb[k1 + 2], frac);

        // Cohesive clump pinch near middle, feather dispersion outward toward floating tips!
        const b = lerp(rb.blend, rb.clump, sin(u * PI) * 0.55);
        const curlOff = sin(u * rb.curlFreq * PI - t * 1.15 + rb.seed * 12) * rb.curlAmp * u * u;
        const fan = u * u;
        const cx = lerp(ax, bx, b) + rb.spread * fan * 0.72 + curlOff * 0.45;
        const cy = lerp(ay, by, b) + rb.spread * fan + curlOff;
        const cz = lerp(az, bz, b) + rb.spreadZ * fan + curlOff * 0.55;

        // Tangent for Kajiya-Kay anisotropic sheen & camera-facing ribbon width.
        const tx = lerp(ga[k1] - ga[k0], gb[k1] - gb[k0], b);
        const ty = lerp(ga[k1 + 1] - ga[k0 + 1], gb[k1 + 1] - gb[k0 + 1], b);
        const tz = lerp(ga[k1 + 2] - ga[k0 + 2], gb[k1 + 2] - gb[k0 + 2], b);
        const tLen = sqrt(tx * tx + ty * ty + tz * tz) || 1;
        const utx = tx / tLen,
          uty = ty / tLen,
          utz = tz / tLen;
        const xyLen = sqrt(utx * utx + uty * uty) || 1;
        const sx = -uty / xyLen;
        const sy = utx / xyLen;

        // Smooth taper from root lock width down to gossamer whisper-thin tip!
        const wid = rb.width * (1 - 0.76 * pow(u, 1.35)) * (0.9 + 0.25 * sin(u * 6 + rb.seed * 9));
        const vi = base + i * 2;
        hPosAttr.setXYZ(vi, cx + sx * wid, cy + sy * wid, cz);
        hPosAttr.setXYZ(vi + 1, cx - sx * wid, cy - sy * wid, cz);
        hTanAttr.setXYZ(vi, utx, uty, utz);
        hTanAttr.setXYZ(vi + 1, utx, uty, utz);
      }
    }
    hPosAttr.needsUpdate = true;
    hTanAttr.needsUpdate = true;

    seededPhysics = true;

    // Expose extra capsule & bubble-emitter metadata cleanly on the returned array
    // so shoal.js and reef.js keep 100% compatibility with motion.test.js!
    joints.capsules = capsules;
    joints.emitters = emitters;
    return joints;
  }

  return { mesh, pose };
}
