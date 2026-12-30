import { water } from "./water.js";
import {
  WebGLRenderer,
  Scene,
  OrthographicCamera,
  InstancedBufferGeometry,
  BufferGeometry,
  Points,
  Mesh,
  ShaderMaterial,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  DoubleSide,
} from "three";

// Smoothly lofted goldfish geometry with true vertex normals (eliminates faceted triangles!).
function anatomy() {
  const geo = new InstancedBufferGeometry();
  const vertices = [];
  const positions = [];
  const normals = [];
  const indices = [];

  // Rounded fantail body stations from caudal peduncle to snout: [x, h, w, mid].
  const stations = [
    [-0.222, 0.038, 0.025, 0.004],
    [-0.184, 0.056, 0.039, 0.005],
    [-0.135, 0.098, 0.067, 0.009],
    [-0.082, 0.149, 0.103, 0.014],
    [-0.022, 0.188, 0.136, 0.015],
    [0.045, 0.208, 0.151, 0.014],
    [0.118, 0.214, 0.159, 0.012],
    [0.188, 0.201, 0.153, 0.009],
    [0.252, 0.175, 0.138, 0.005],
    [0.312, 0.143, 0.116, 0.004],
    [0.365, 0.112, 0.090, 0.005],
    [0.406, 0.075, 0.063, 0.003],
    [0.436, 0.040, 0.037, -0.002],
    [0.452, 0.016, 0.016, -0.008],
    [0.456, 0.001, 0.001, -0.010],
  ];
  const sides = 30;
  stations.forEach(([x, h, w, mid], i) => {
    for (let j = 0; j < sides; j++) {
      const a = (Math.PI * 2 * j) / sides;
      const py = mid + h * Math.sin(a);
      const pz = w * Math.cos(a);
      vertices.push(x, py, pz, 0);
      positions.push(x, py, pz);
      normals.push(0, 0, 0);
      if (i) {
        const k = i * sides + j;
        const l = i * sides + ((j + 1) % sides);
        indices.push(k - sides, l - sides, k, l - sides, l, k);
      }
    }
  });

  // Curved membrane fins swept along diverging rays.
  function fan(kind, point, segU = 18, segV = 8) {
    const start = vertices.length / 4;
    for (let i = 0; i <= segU; i++) {
      for (let j = 0; j <= segV; j++) {
        const p = point(i / segU, j / segV);
        vertices.push(p[0], p[1], p[2], kind);
        positions.push(p[0], p[1], p[2]);
        normals.push(0, 0, 0);
        if (i && j) {
          const k = start + i * (segV + 1) + j;
          indices.push(k - (segV + 2), k - (segV + 1), k, k - (segV + 2), k, k - 1);
        }
      }
    }
  }
  for (const sign of [-1, 1]) {
    fan(1, (u, v) => {
      const a = (u - 0.5) * 1.48;
      const len =
        (0.265 +
          0.145 * Math.pow(Math.sin(u * Math.PI), 0.68) -
          0.08 * Math.exp(-Math.pow((u - 0.52) * 7.5, 2))) *
        v;
      return [
        -0.174 - len * Math.cos(a),
        0.013 + (u - 0.5) * 0.088 + len * Math.sin(a),
        sign * (0.011 + v * v * 0.118) + 0.025 * Math.sin(4.2 * u) * v,
      ];
    });
    fan(
      3,
      (u, v) => [
        0.252 - 0.19 * v + 0.044 * v * u,
        -0.018 - 0.168 * v * u,
        0.114 * sign + sign * (0.078 * v + 0.046 * Math.sin(u * Math.PI) * v),
      ],
      12,
      6,
    );
    fan(
      3,
      (u, v) => [
        0.112 - v * (0.128 - 0.098 * u),
        -0.132 - v * (0.092 + 0.104 * Math.sin(Math.PI * u)),
        sign * (0.043 + 0.045 * v),
      ],
      12,
      6,
    );
  }
  fan(
    2,
    (u, v) => [
      -0.143 + 0.32 * u - 0.08 * v,
      0.09 + 0.112 * u + v * (0.048 + 0.175 * Math.sin(Math.PI * u)),
      0.014 * Math.sin(u * 4.2) * v,
    ],
    14,
    6,
  );
  fan(
    3,
    (u, v) => [
      -0.046 - 0.125 * v,
      -0.105 + u * 0.055 - v * 0.118 * (0.45 + Math.sin(Math.PI * u)),
      0,
    ],
    10,
    5,
  );

  // Compute smooth welded normals across the entire mesh (no faceted flat shading!).
  geo.setAttribute("shape", new Float32BufferAttribute(vertices, 4));
  geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Keep body normals strictly outward so thin fin seams never darken cheeks.
  const nArr = geo.attributes.normal.array;
  const bodyVerts = stations.length * sides;
  for (let i = 0; i < bodyVerts; i++) {
    const px = positions[i * 3],
      py = positions[i * 3 + 1],
      pz = positions[i * 3 + 2];
    const dot = px * nArr[i * 3] + py * nArr[i * 3 + 1] + pz * nArr[i * 3 + 2];
    if (dot < 0 && px < 0.44) {
      nArr[i * 3] = -nArr[i * 3];
      nArr[i * 3 + 1] = -nArr[i * 3 + 1];
      nArr[i * 3 + 2] = -nArr[i * 3 + 2];
    }
  }
  geo.attributes.normal.needsUpdate = true;
  return geo;
}

const vertexShader = `
attribute vec4 shape;
attribute vec4 pose;
attribute vec4 course;
attribute vec4 motion;
varying vec4 body;
varying vec3 world;
varying vec3 vNormal;
varying float clarity;
varying float luster;
varying float poseSize;
void main(){
  vec3 f = normalize(course.xyz);
  vec3 side = normalize(cross(f, vec3(.001, 1., .002)));
  vec3 up = cross(side, f);
  float bank = motion.z;
  vec3 top = up * cos(bank) + side * sin(bank);
  vec3 flank = side * cos(bank) - up * sin(bank);
  float x = shape.x;
  float tip = clamp((-x - .16) * 2.9, 0., 1.);
  float lateral = sin(motion.x - .9 + 5.1 * x);
  float flutter = sin(motion.x * .87 + shape.y * 7. + shape.z * 8.);
  float turn = bank * .32;
  float flex = sin(motion.x + 6.4 * x) * motion.y;
  float bend = flex * pow(max(.0, .29 - x), 2.);
  if (shape.w > .5) {
    bend += .028 * sin(motion.x * .73 + shape.y * 13. + shape.z * 12.) * smoothstep(.1, .52, abs(x) + abs(shape.y));
  }
  bend += turn * (x - .2) * (x - .2);
  float fin = shape.w > 2.5 ? max(0., .21 - x) * .20 : 0.;
  vec3 p = vec3(
    x + .34 * abs(bend) * abs(flex),
    shape.y * (1. + .10 * tip * flutter) + fin * flutter,
    shape.z + bend + fin * lateral + .031 * tip * flutter
  );
  p.y *= .94 + .045 * motion.w;
  // Transform smooth vertex normal into world space (approximate flex tilt on body/tail).
  float slope = -6.4 * cos(motion.x + 6.4 * x) * motion.y * pow(max(.0, .29 - x), 2.);
  vec3 localN = normalize(vec3(normal.x - normal.z * slope * 0.45, normal.y, normal.z));
  vNormal = normalize(f * localN.x + top * localN.y + flank * localN.z);
  world = pose.xyz + (f * p.x + top * p.y + flank * p.z) * pose.w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.);
  body = shape;
  clarity = course.w;
  luster = motion.w;
  poseSize = pose.w * .001;
}`;

const fragmentShader = `
precision highp float;
uniform float t;
uniform float depth;
uniform vec2 viewport;
uniform sampler2D backdrop;
varying vec4 body;
varying vec3 world;
varying vec3 vNormal;
varying float clarity;
varying float luster;
varying float poseSize;
void main(){
  vec3 n = normalize(vNormal);
  if (n.z < 0.) n = -n;
  float x = body.x, y = body.y;
  float h = y / max(.07, .212 - .96 * (x - .116) * (x - .116));
  vec2 uv = vec2(world.x / viewport.x, 1. - world.y / viewport.y);
  float ratio = viewport.x / viewport.y;
  float k = ratio / (1672. / 941.);
  vec2 crop = vec2(min(1., k), min(1., 1. / k));
  vec2 at = (1. - crop) * vec2(ratio <= 1. ? .79 : .70, .5) + uv * crop;
  vec3 behind = texture2D(backdrop, at).rgb;
  vec2 q = uv * vec2(ratio, 1.);
  float swirl = sin(q.y * 19. + t * .82 + sin(q.x * 12. - t * .57));
  float sun = sin(q.y * 31. + t * .53 + 3. * swirl + sin(34. * q.x + t * .77));
  vec3 lamp = normalize(vec3((.78 - at.x) * 1.45, .88, -.28 + .2 * sun));
  float diffuse = max(0., dot(n, lamp));
  float wrap = max(0., (dot(n, lamp) + 0.45) / 1.45);
  float spec = pow(max(0., dot(n, normalize(lamp + vec3(0., 0., 1.)))), 28.);
  float rim = pow(1. - max(0., n.z), 2.35);
  float caustic = pow(.5 + .5 * sun, 5.) * .38;
  float light = .76 + .38 * behind.g + .18 * (1. - uv.y);
  light = mix(light, 1.08, depth);

  // Richer pearlescent orange-gold goldfish coloration.
  vec3 belly = vec3(.96, .62, .29);
  vec3 mid = vec3(.95, .28, .042);
  vec3 dorsal = vec3(.74, .11, .016);
  vec3 base = mix(belly, mid, smoothstep(-.92, .18, h));
  base = mix(base, dorsal, smoothstep(.05, .94, h));

  // Delicate iridescent overlapping scales with soft wet specular flash.
  float row = floor(y * 38.);
  vec2 tile = fract(vec2(x * 31. + .5 * mod(row, 2.), y * 38.)) - .5;
  float arc = 1. - smoothstep(.02, .15, abs(length(tile + vec2(.16, 0.)) - .49));
  float scales = arc * smoothstep(.02, .075, poseSize) * (1. - smoothstep(.18, .25, x));
  float sheen = pow(max(0., dot(n, vec3(0.25, 0.72, 0.65))), 12.) * 0.14;

  vec3 lit = base * (.58 + .58 * wrap + caustic) * luster
    + vec3(1., .84, .56) * (.44 * spec + sheen + scales * (.052 + .22 * spec));
  lit += vec3(.52, .90, .88) * rim * (.09 + .46 * diffuse);

  float alpha = 1.;
  if (body.w > .5) {
    float edge = body.w < 1.5 ? smoothstep(.17, .52, -x) : smoothstep(.12, .34, abs(y));
    float rays = body.w < 1.5 ? atan(y + .001, -x - .105) : x - y * .47;
    float rib = .5 + .5 * cos(rays * (body.w < 1.5 ? 68. : 220.));
    float fork = body.w < 1.5 ? .5 + .5 * cos(rays * 136.) : rib;
    // Translucent warm amber-orange subsurface glow fading softly to gossamer ivory tips!
    vec3 finCol = mix(vec3(1., .36, .08), vec3(1., .86, .66), edge);
    lit = finCol * (.68 + .24 * rib + .12 * fork + .22 * wrap) + vec3(.45, .88, .86) * rim * 0.25;
    alpha = (0.58 - 0.44 * pow(edge, 1.1) + 0.14 * rib) * (1.0 - smoothstep(0.86, 1.0, edge));
  } else {
    // Glossy operculum (gill curve) + layered cornea/iris/pupil eye!
    float eye = length(vec2(x - .354, y - .026));
    lit *= 1. - .28 * (1. - smoothstep(.003, .013, abs(x - .262 + 2.2 * y * y))) * (1. - smoothstep(.068, .13, abs(y)));
    lit = mix(lit, vec3(.98, .66, .20), 1. - smoothstep(.038, .048, eye));
    lit = mix(lit, vec3(.032, .018, .012), 1. - smoothstep(.026, .034, eye));
    lit += vec3(.98, .99, 1.) * (1. - smoothstep(.003, .011, length(vec2(x - .364, y - .040))));
    lit += vec3(.52, .88, .92) * 0.35 * (1. - smoothstep(.002, .009, length(vec2(x - .343, y - .015))));
  }

  vec3 ambient = mix(behind, vec3(.009, .088, .148), smoothstep(.02, .84, depth));
  float haze = clamp(1. - clarity, 0., 1.);
  vec3 transmission = exp(-vec3(.74, .43, .26) * (.15 + .58 * haze + .20 * uv.y));
  vec3 color = lit * transmission * light + ambient * (.08 + .42 * haze) + vec3(.002, .036, .058);
  color += vec3(.14, .058, .012) * depth;
  gl_FragColor = vec4(color, alpha * (.96 - .36 * haze));
}`;

// Glossy rising underwater micro-bubbles shed from moving hands, hair tips, dress hem, and feet!
function createBubbles(scene, maxCount = 140) {
  const geo = new BufferGeometry();
  const pos = new Float32Array(maxCount * 3);
  const size = new Float32Array(maxCount);
  const alpha = new Float32Array(maxCount);
  const vx = new Float32Array(maxCount);
  const vy = new Float32Array(maxCount);
  const life = new Float32Array(maxCount);
  const maxLife = new Float32Array(maxCount);
  const phase = new Float32Array(maxCount);
  let cursor = 0;

  for (let i = 0; i < maxCount; i++) {
    pos[i * 3 + 1] = -9999;
    life[i] = 99;
    maxLife[i] = 1;
  }

  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("aSize", new Float32BufferAttribute(size, 1));
  geo.setAttribute("aAlpha", new Float32BufferAttribute(alpha, 1));

  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    uniforms: { pr: { value: 1 }, depth: { value: 0 } },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      uniform float pr;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        gl_PointSize = aSize * pr;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying float vAlpha;
      uniform float depth;
      void main() {
        if (vAlpha <= 0.005) discard;
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d) * 2.0;
        if (r > 1.0) discard;
        float rim = smoothstep(0.55, 0.90, r) * (1.0 - smoothstep(0.90, 1.0, r));
        float glint = 1.0 - smoothstep(0.0, 0.28, length(d - vec2(0.16, -0.18)));
        float body = (1.0 - r * r) * 0.14;
        vec3 col = mix(vec3(0.55, 0.96, 1.0), vec3(0.32, 0.78, 0.88), depth);
        col += vec3(1.0) * glint * 0.9;
        float a = clamp((rim * 0.72 + glint * 0.92 + body) * vAlpha, 0.0, 1.0);
        gl_FragColor = vec4(col, a);
      }
    `,
  });

  const pts = new Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 4;
  scene.add(pts);

  function spawn(x, y, z, sz, upSpeed, pShift) {
    const i = cursor;
    cursor = (cursor + 1) % maxCount;
    pos[i * 3] = x + (Math.random() - 0.5) * 8;
    pos[i * 3 + 1] = y + (Math.random() - 0.5) * 8;
    pos[i * 3 + 2] = z;
    size[i] = sz;
    vx[i] = (Math.random() - 0.5) * 14;
    vy[i] = upSpeed;
    life[i] = 0;
    maxLife[i] = 1.6 + Math.random() * 2.4;
    phase[i] = pShift;
    alpha[i] = 0;
  }

  function update(dt, t, w, h, d, emitters, pr) {
    mat.uniforms.pr.value = pr;
    mat.uniforms.depth.value = d;
    if (emitters && dt > 0) {
      for (let e = 0; e < emitters.length; e++) {
        const em = emitters[e];
        if (Math.random() < em.rate * dt * 11) {
          const sz = em.kind === 0 ? 3 + Math.random() * 6 : 2.5 + Math.random() * 5.2;
          spawn(em.x, h - em.y, em.z + (Math.random() - 0.5) * 12, sz, 28 + Math.random() * 34, t + e * 1.7);
        }
      }
    }
    // Gentle ambient micro-bubbles rising through the column.
    if (dt > 0 && Math.random() < dt * 16) {
      spawn(Math.random() * w, -10 + Math.random() * h * 0.65, 20 + Math.random() * 260, 2 + Math.random() * 5.5, 20 + Math.random() * 32, t);
    }
    for (let i = 0; i < maxCount; i++) {
      if (life[i] >= maxLife[i]) {
        alpha[i] = 0;
        continue;
      }
      life[i] += dt;
      const u = life[i] / maxLife[i];
      pos[i * 3] += (vx[i] + Math.sin(t * 2.6 + phase[i] + pos[i * 3 + 1] * 0.025) * 14) * dt;
      pos[i * 3 + 1] += vy[i] * dt; // World +Y is UP toward surface!
      alpha[i] = Math.sin(Math.min(1, u) * Math.PI) * (0.34 + 0.25 * (1 - d));
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }

  return { update };
}

export function reef(canvas, fish, field, portal) {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return null;
  const renderer = new WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
  });
  const scene = new Scene();
  const camera = new OrthographicCamera(0, 1, 1, 0, 1, 3000);
  camera.position.z = 1500;
  const sea = water(renderer, scene, field, portal);
  const bubbles = createBubbles(scene, 148);
  const geo = anatomy();
  geo.instanceCount = fish.length;
  function attribute(name) {
    const a = new InstancedBufferAttribute(new Float32Array(fish.length * 4), 4);
    geo.setAttribute(name, a);
    return a;
  }
  const pose = attribute("pose");
  const course = attribute("course");
  const motion = attribute("motion");
  const mat = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: DoubleSide,
    transparent: true,
    uniforms: {
      t: { value: 0 },
      viewport: { value: [1, 1] },
      depth: { value: 0 },
      backdrop: { value: sea.background },
    },
  });
  mat.forceSinglePass = true;
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2; // Opaque body (1) -> Fish (2) -> Sheer dress/sleeves/hair (3) -> Bubbles (4)
  scene.add(mesh);
  let curW = 1,
    curPr = 1;
  return {
    pose: sea.swimmer.pose,
    resize(w, h, d) {
      curW = w;
      curPr = d;
      mat.uniforms.viewport.value = [w, h];
      sea.resize(w, h, d);
      renderer.setPixelRatio(d);
      renderer.setSize(w, h, false);
      camera.right = w;
      camera.top = h;
      camera.updateProjectionMatrix();
    },
    paint(t, h, state) {
      mat.uniforms.depth.value = state.depth;
      fish.forEach((f, i) => {
        pose.setXYZW(i, f.x, h - f.y, f.distance * 310, f.len);
        course.setXYZW(
          i,
          Math.cos(f.pitch) * Math.cos(f.yaw),
          -Math.sin(f.pitch),
          Math.cos(f.pitch) * Math.sin(f.yaw),
          f.clarity,
        );
        motion.setXYZW(i, f.tail, 0.22 + 0.25 * f.effort, f.bank, f.luster);
      });
      pose.needsUpdate = course.needsUpdate = motion.needsUpdate = true;
      mat.uniforms.t.value = t;
      bubbles.update(state.dt, t, curW, h, state.depth, state.emitters, curPr);
      sea.render(camera, t, state);
    },
  };
}
