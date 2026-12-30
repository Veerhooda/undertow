import {
  Group,
  Mesh,
  BufferGeometry,
  Float32BufferAttribute,
  ShaderMaterial,
  DoubleSide,
  Vector3,
  CatmullRomCurve3,
} from "three";
const V = (...a) => new Vector3(...a),
  { sin, cos, PI } = Math;
const shift = (p, ...a) => p.clone().add(V(...a));
const mix = (p, q, k) => p.clone().lerp(q, k);
const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
// Local coordinates run from the shoulders towards the hem, with positive Z facing the viewer.
export function diver(field) {
  const mesh = new Group(),
    parts = [];
  const time = { value: 0 },
    descent = { value: 0 };
  const materials = [0, 1, 2].map(
    (kind) =>
      new ShaderMaterial({
        side: DoubleSide,
        uniforms: { time, descent, kind: { value: kind } },
        vertexShader: `varying vec3 N,P;
 void main(){N=normalMatrix*normal; P=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec3 N,P; uniform float time,descent,kind;
 void main(){
 vec3 n=normalize(N); if(n.z<0.)n=-n;
 float up=max(0.,dot(n,normalize(vec3(.48,.9,.06))));
 float edge=pow(1.-abs(n.z),2.2);
 float wave=sin(.032*P.x+.04*P.y+time*1.4+sin(.06*P.z+time));
 float glint=pow(.5+.5*sin(.071*P.y+.04*P.z+wave*2.+time*.54),6.);
 vec3 light=vec3(.18,.75,.73);
 vec3 shade=vec3(.009,.053,.064)+vec3(.0,.022,.024)*(1.-smoothstep(-100.,90.,P.z));
 float shine=up*(.036+.085*glint+.27*edge)+.047*edge;
 if(kind==1.) {shade+=vec3(.058,.024,.017)*(.45+.55*up);shine*=1.45;}
 if(kind==2.) shine*=.69;
 gl_FragColor=vec4((shade+light*shine)* (1.-.27*descent),1.);}`,
      }),
  );
  let index = 0;
  // Reuse indexed ring surfaces. Transport the section axis along each spine.
  function tube(
    kind,
    points,
    widths,
    steps = 16,
    sides = 12,
    fold = 0,
    profile = false,
  ) {
    let part = parts[index++];
    if (!part) {
      const geo = new BufferGeometry(),
        ids = [];
      geo.setAttribute(
        "position",
        new Float32BufferAttribute(
          new Float32Array((steps + 1) * sides * 3),
          3,
        ),
      );
      for (let i = 0; i < steps; i++)
        for (let j = 0; j < sides; j++) {
          const a = i * sides + j,
            b = i * sides + ((j + 1) % sides);
          ids.push(a, b, a + sides, b, b + sides, a + sides);
        }
      geo.setIndex(ids);
      part = new Mesh(geo, materials[kind]);
      part.frustumCulled = false;
      mesh.add(part);
      parts.push(part);
    }
    const geo = part.geometry,
      pos = geo.attributes.position;
    const path = new CatmullRomCurve3(
      points,
      false,
      "catmullrom",
      0.45,
    ).getPoints(steps);
    let axis = V(0, 0, 1);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps,
        q = u * (widths.length - 1),
        j = Math.min(widths.length - 2, Math.floor(q)),
        a = widths[j],
        b = widths[j + 1];
      const rw = a[0] + (b[0] - a[0]) * (q - j),
        rd = (a[1] ?? a[0]) + ((b[1] ?? b[0]) - (a[1] ?? a[0])) * (q - j);
      const tangent =
        fold > 0.2
          ? V(1, 0.91 - 0.74 * u, 0.02).normalize()
          : profile
            ? V(0, 1, 0)
            : path[Math.min(i + 1, steps)]
                .clone()
                .sub(path[Math.max(0, i - 1)])
                .normalize();
      const lateral = V().crossVectors(tangent, axis).normalize();
      axis.crossVectors(lateral, tangent).normalize();
      const c = path[i];
      for (let k = 0; k < sides; k++) {
        const angle = (2 * PI * k) / sides;
        const phase =
          angle * 7 + 3 * u + sin(angle * 3 + u * 4 - time.value * 1.2);
        const r =
          1 +
          fold *
            (0.3 + 0.7 * u) *
            (0.69 * sin(phase) + 0.31 * cos(phase * 2 + u * 2));
        let x = rw * cos(angle) * r,
          z = rd * sin(angle) * r;
        if (profile)
          x -=
            (a[2] + (b[2] - a[2]) * (q - j)) * Math.max(0, -cos(angle)) ** 22;
        const ripple =
          fold > 0.2
            ? u ** 3 *
              (39 * sin(4 * angle + time.value) +
                23 * cos(7 * angle - time.value))
            : 0;
        pos.setXYZ(
          i * sides + k,
          c.x + x * lateral.x + z * axis.x + ripple * tangent.x,
          c.y + x * lateral.y + z * axis.y + ripple * tangent.y,
          c.z + x * lateral.z + z * axis.z + ripple * tangent.z,
        );
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
  const targets = [],
    last = [];
  function pose(t, w, h, depth, dt, fish, still, sleeve, x0, y0, radius) {
    index = 0;
    time.value = t;
    descent.value = depth;
    const dive = depth * depth * (3 - 2 * depth),
      mobile = w / h < 0.85,
      portrait = w / h < 1.34;
    const scale =
      Math.min(w / (mobile ? 682 : 1110), h / 890) * (1 - 0.25 * dive);
    const ox = w * 0.55 + scale * 27 * sin(0.52 * t),
      oy = h * (mobile ? 0.46 : 0.42) + scale * 22 * sin(0.88 * t);
    const [currentX, currentY] = field.sample(0.55, 0.42);
    const spin =
      (portrait ? 1.03 * dive : 0) + 0.067 * sin(t * 0.66) + 0.045 * currentX;
    const X =
      ox +
      ((portrait
        ? x0 + 0.48 * radius + scale * 139
        : x0 + radius * 0.93 + scale * 315) -
        ox) *
        dive;
    const Y =
      oy +
      ((portrait ? y0 + 0.59 * radius + scale * 258 : y0 + scale * 8) - oy) *
        dive;
    mesh.rotation.z = -spin;
    const zs = Math.min(scale, 1.15);
    mesh.position.set(X, h - Y, 148);
    mesh.scale.set(scale, -scale, zs);
    const joints = [];
    function joint(p, r, hand = false) {
      const j = {
        sx: X + (p.x * cos(spin) - p.y * sin(spin)) * scale,
        sy: Y + (p.x * sin(spin) + p.y * cos(spin)) * scale,
        zw: 148 + p.z * zs,
        radius: r * scale,
        hand,
      };
      joints.push(j);
      return j;
    }
    const roll = 0.7 * t,
      breath = sin(1.3 * t),
      hip = V(146 + 12 * sin(roll), 157 + 16 * cos(roll), 14 * sin(roll));
    const neck = V(-30, -34, 0);
    tube(1, [V(), neck, V(-47, -65, 0)], [[29], [24], [26]]);
    tube(
      0,
      [
        neck,
        V(-5, -6),
        V(19, 34),
        V(51, 74),
        V(92, 110),
        hip,
        shift(hip, 32, 19, 0),
      ],
      [
        [15, 24],
        [46, 72],
        [61 + breath * 2, 74],
        [49, 58],
        [40, 52],
        [62, 83],
        [35, 57],
      ],
      30,
      48,
      0.064,
    );
    joint(V(), 60);
    joint(hip, 66);
    // Resolve two fixed-length bones with a pole vector to keep the elbows below the hands.
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1,
        phase = t * 0.96 + i * 2.8;
      const shoulder = V(side * 11, -side * 4, side * 59);
      const rest = V(
        i ? -148 : -242 + 32 * sin(phase),
        i ? 174 + 39 * sin(phase) : -17 + 58 * sin(phase),
        side * 92,
      );
      let focus,
        score = 205;
      for (const f of fish) {
        if (!(f.len > 1) || f.x < 0 || f.x > w || f.y < 0 || f.y > h) continue;
        const p = V(
          (f.x - X) / scale,
          (f.y - Y) / scale,
          (310 * f.distance - 148) / zs,
        );
        p.applyAxisAngle(V(0, 0, 1), -spin);
        const cost = p.distanceTo(rest);
        if (cost < score) {
          score = cost;
          focus = p;
        }
      }
      if (focus) rest.lerp(shift(focus, 57, 10, 0), 0.76 * (1 - score / 260));
      rest.lerp(V(-249, i ? 111 : -67, side * 74), dive);
      const target = (targets[i] ??= rest.clone());
      target.lerp(rest, still ? 1 : 1 - Math.exp(-dt * 2.25));
      const dir = target.clone().sub(shoulder),
        d = clamp(dir.length(), 120, 271);
      dir.normalize();
      const wrist = shoulder.clone().addScaledVector(dir, d);
      const along = (d * d + 145 ** 2 - 130 ** 2) / (2 * d);
      const pole = V(0.22, 1, 0.48 * side);
      pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      const elbow = shoulder
        .clone()
        .addScaledVector(dir, along)
        .addScaledVector(pole, Math.sqrt(145 ** 2 - along ** 2));
      tube(
        1,
        [
          shoulder,
          mix(shoulder, elbow, 0.48),
          elbow,
          mix(elbow, wrist, 0.33),
          wrist,
        ],
        [[29], [23], [17], [18], [11, 12]],
        24,
        16,
      );
      tube(
        0,
        [
          shift(shoulder, 15, 9, -10 * side),
          shoulder,
          mix(shoulder, elbow, 0.41),
          mix(shoulder, elbow, 0.82),
        ],
        [[18], [31], [31], [26]],
        16,
        32,
        0.18,
      );
      const angle = 0.22 * sin(phase) - 0.14 + (i ? 0.44 : 0) + 0.4 * dir.y;
      const point = (length, spread, curl) =>
        shift(
          wrist,
          -length * cos(angle) + spread * sin(angle) * 0.83,
          length * sin(angle) + spread * cos(angle) * 0.83 + curl,
          side * (spread * 0.55 + length * 0.17),
        );
      tube(
        1,
        [wrist, point(18, 0, 0), point(37, 0, 0), point(43, 0, 0)],
        [[11], [15, 10], [16, 9], [6, 5]],
        10,
      );
      for (let k = 0; k < 5; k++) {
        const offset = (k - 1.5) * 7,
          l = [37, 41, 37, 29, 26][k],
          start = k === 4 ? 14 : 34;
        const digits = [0, 0.4, 0.76, 1].map((u) =>
          point(
            start + u * l,
            k === 4
              ? -9 - 19 * u
              : offset * (1 + u * (0.61 + 0.23 * sin(phase))),
            u * u * (6 + 5 * sin(phase + k * 0.51)),
          ),
        );
        tube(1, digits, [[4.7], [4], [3.1], [0.6]], 8, 8);
      }
      joint(shoulder, 32);
      joint(elbow, 22);
      joint(mix(elbow, wrist, 0.5), 16);
      const palm = joint(point(48, 0, 0), 27, true);
      if (last[i] && !still) {
        const speed = clamp((palm.sy - last[i].sy) / h, -0.025, 0.025);
        field.push(palm.sx / w, palm.sy / h, 0.032, speed * 3.4);
      }
      last[i] = palm;
    }
    const tilt = 0.05 + 0.11 * sin(roll) - 0.001 * targets[0].y;
    const head = (x, y, z) =>
      V(
        -55 + x * cos(tilt) + y * sin(tilt),
        -83 + y * cos(tilt) - x * sin(tilt),
        z,
      );
    const face = [
      [-57, 5, 2, 2],
      [-52, 5, 23, 24],
      [-42, 5, 37, 35],
      [-28, 5, 45, 41],
      [-12, 3, 46, 43],
      [-4, 2, 44, 42],
      [4, 2, 44, 40, 6],
      [10, 1, 43, 39, 12],
      [14, 1, 43, 38, 3],
      [19, 1, 42, 36, 6],
      [23, 0, 40, 34, 4],
      [26, 0, 39, 33, 5],
      [31, 0, 37, 30, 2],
      [39, -4, 33, 26, 1],
      [44, -9, 24, 20],
      [46, -13, 10, 10],
      [46, -16, 1, 1],
    ];
    tube(
      1,
      face.map(([y, x]) => head(x, y, 0)),
      face.map(([, , x, z, n = 0]) => [x, z, n]),
      48,
      52,
      0,
      true,
    );
    joint(head(0, 0, 0), 48);
    tube(
      2,
      [
        head(-6, -65, 0),
        head(-1, -46, 0),
        head(11, -18, 0),
        head(24, 12, 0),
        head(27, 34, 0),
      ],
      [[8], [47, 43], [46, 48], [34, 42], [19, 25]],
      24,
      24,
      0.072,
    );
    // Locks trail the head, with a phase delay increasing towards the tips.
    for (let k = 0; k < 74; k++) {
      const a = k * 2.4,
        length = 138 + 132 * (0.5 + 0.5 * sin(7.73 * k)),
        r = k < 14 ? 10 : k < 35 ? 4 : 1.45;
      const locks = Array.from({ length: 10 }, (_, j) => {
        const u = j / 9,
          s = u * length;
        return head(
          1 +
            27 * cos(a) +
            s * (0.87 + 0.17 * cos(a)) +
            u * 12 * sin(7 * u - t + a * 0.13),
          -24 +
            20 * sin(a) -
            s * (0.41 + 0.24 * sin(a)) +
            u * 37 * cos(6 * u - t * 1.2 + a * 0.07) +
            u * 14 * sin(11 * u - t * 1.8 + a * 0.22) +
            u * u * 36 * currentY,
          35 * cos(a) + u * 44 * sin(a + 0.87 * t - u * 5),
        );
      });
      tube(2, locks, [[r], [r * 0.89], [r * 0.52], [r * 0.2], [0.08]], 26, 6);
    }
    const knees = [],
      ankles = [];
    for (const side of [-1, 1]) {
      const kick = side * sin(t * 1.24),
        leg = shift(hip, 0, 0, side * 38);
      const a = 0.68 + side * 0.29 + 0.18 * kick,
        b = a - 0.68 - 0.26 * side - 0.31 * side * sin(t * 1.24 - 0.83);
      const knee = shift(leg, 192 * cos(a), 192 * sin(a), side * 27),
        ankle = shift(knee, 192 * cos(b), 192 * sin(b), side * 12);
      const foot = (u) => shift(ankle, u * cos(b + 0.27), u * sin(b + 0.27), 0);
      tube(
        1,
        [
          leg,
          mix(leg, knee, 0.5),
          knee,
          mix(knee, ankle, 0.35),
          ankle,
          foot(36),
          foot(78),
          foot(90),
        ],
        [[44], [36], [23], [27], [14], [17, 21], [11, 18], [1]],
        36,
        16,
      );
      knees.push(knee);
      ankles.push(ankle);
      joint(knee, 48);
      joint(ankle, 20);
    }
    const knee = mix(...knees, 0.5),
      ankle = mix(...ankles, 0.5),
      flare = knees[0].distanceTo(knees[1]) * 0.48;
    tube(
      0,
      [
        shift(hip, -57, -51, 0),
        hip,
        mix(hip, knee, 0.46),
        knee,
        mix(knee, ankle, 0.38),
        shift(mix(knee, ankle, 0.73), 15, -6 + 18 * sin(t), 0),
      ],
      [
        [40, 53],
        [70, 88],
        [66 + flare * 0.42, 95],
        [50 + flare, 114],
        [69 + flare, 126],
        [76 + flare, 124],
      ],
      44,
      96,
      0.265,
    );
    return joints;
  }
  return { mesh, pose };
}
