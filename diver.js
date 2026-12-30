import {
  PlaneGeometry,
  Mesh,
  ShaderMaterial,
  CanvasTexture,
  DoubleSide,
} from "three";

// Coordinates are landmarks in the original 1672 × 941 cover exposure.
// A contour bounds the body. Fine hair and transparent cloth get a
// separate optical matte based on their contrast with the water.
function contour() {
  const c = document.createElement("canvas");
  c.width = 1672;
  c.height = 941;
  const g = c.getContext("2d");
  g.fillStyle = "white";
  g.fill(
    new Path2D(`M890 390L894 387 907 395 901 378 906 376 912 390 914 377 919 376 925 386
 Q955 390 963 403L1005 437Q1071 421 1084 487L1135 533 1148 511 1181 478 1188 453 1198 426
 Q1180 420 1174 395L1134 305Q1121 268 1169 254L1236 223Q1292 220 1304 256L1311 255
 1319 232 1404 114 1416 116 1458 47 1481 30Q1503 16 1490 42L1468 88Q1478 130 1452 126L1444 129
 1487 158 1495 141 1503 141 1538 76Q1555 56 1567 95L1545 138 1534 168Q1565 210 1531 236
L1527 269Q1517 299 1446 307L1404 335 1389 409 1363 446 1340 486 1305 518 1280 527 1291 568
 1350 602 1366 632 1434 638Q1479 663 1449 705L1502 724 1544 770 1512 754 1542 782
 1527 781 1508 789 1473 739 1435 726 1375 727 1302 693 1233 676 1198 657 1178 671
 1247 719 1261 789 1205 851 1123 911 1021 913 1019 757 1066 739
 Q1042 692 1057 673L1051 656 1061 651Q1061 624 1086 626L1099 623 1113 602
 1078 558Q1040 547 1035 518Q973 508 982 453L946 416 917 414Z
 M1264 309L1279 342 1299 293Z`),
    "evenodd",
  );
  const texture = new CanvasTexture(c);
  texture.flipY = false;
  return texture;
}

// Articulated depth relief. Vertex weights taper across shoulders,
// knees and loose fabric. Both collision landmarks and mesh use the same pose.
export function diver(photo, field) {
  const geometry = new PlaneGeometry(1, 1, 108, 116);
  const material = new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    uniforms: {
      descent: { value: 0 },
      photo: { value: photo },
      mask: { value: contour() },
    },
    vertexShader: `varying vec2 coord;
 void main(){coord=vec2(uv.x,1.-uv.y);coord.x=.512+coord.x*.437;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float descent; uniform sampler2D photo,mask; varying vec2 coord;
 void main(){
 vec4 c=texture2D(photo,coord);
 float edge=texture2D(mask,coord).r;
 float hair=smoothstep(.71,.81,coord.y)*(1.-smoothstep(.71,.79,coord.x));
 float loose=max(hair,smoothstep(.08,.16,c.g)*.38);
 edge*=1.-loose*smoothstep(.10,.255,c.g);
 if(edge<.08)discard;
 gl_FragColor=vec4(c.rgb,edge*(1.-smoothstep(.14,.79,descent)));
 }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  const pos = geometry.attributes.position;
  const clamp = (x) => Math.min(1, Math.max(0, x));
  const blend = (x) => {
    const q = clamp(x);
    return q * q * (3 - 2 * q);
  };
  const nodes = Array.from({ length: pos.count }, (_, i) => {
    const x = (0.512 + 0.437 * geometry.attributes.uv.getX(i)) * 1672;
    const y = (1 - geometry.attributes.uv.getY(i)) * 941;
    return bind(x, y);
  });
  function bind(x, y) {
    const left = blend((1146 - x) / 145) * blend((615 - y) / 95);
    const right = blend((x - 1240) / 165) * blend((y - 536) / 85);
    const leg = blend((462 - y) / 255) * blend((x - 1262) / 162);
    const calf = blend((265 - y) / 162) * leg;
    const hair = blend((y - 686) / 180) * blend((1315 - x) / 124);
    const cloth =
      blend((Math.abs(x - 1205) - 50) / 135) * blend((y - 322) / 80);
    return {
      x,
      y,
      left,
      right,
      leg,
      calf,
      hair,
      cloth,
      z:
        150 +
        left * 45 -
        right * 39 +
        leg * 24 +
        hair * 18 +
        Math.cos((x - 1200) * 0.021) * 11,
    };
  }
  const joints = [
    [927, 400, 26],
    [1007, 465, 37],
    [1092, 537, 40],
    [1138, 663, 75],
    [1145, 753, 64],
    [1189, 579, 78],
    [1254, 490, 68],
    [1312, 401, 63],
    [1215, 341, 64],
    [1180, 282, 52],
    [1397, 263, 71],
    [1464, 181, 59],
    [1514, 121, 46],
    [1308, 641, 53],
    [1411, 678, 43],
    [1500, 744, 29],
  ].map(([x, y, r]) => ({ ...bind(x, y), r }));
  let response = 0,
    v = 0;
  function pose(t, w, h, depth, dt, near, still, sleeve) {
    const scale = Math.max(w / 1672, h / 941) * (1.035 + 0.17 * depth);
    const ox = (w - 1672 * scale) * (sleeve ? 0.87 : w <= h ? 0.79 : 0.7);
    const oy = (h - 941 * scale) * 0.5;
    const wave = field.sample((ox + 1007 * scale) / w, (oy + 465 * scale) / h);
    const handDistance = Math.hypot(
      (field.pointer.x * w - ox) / scale - 973,
      (field.pointer.y * h - oy) / scale - 421,
    );
    near += field.pointer.strength * 1.3 * Math.exp(-handDistance / 215);
    v += dt * (near * 1.7 + wave[0] * 0.85 - response * 4.6 - v * 3.1);
    response += dt * v;
    const sway = still
      ? 0
      : Math.sin(0.61 * t) * 0.024 +
        Math.sin(0.29 * t) * 0.017 +
        response * 0.024;
    const bob = still ? 0 : Math.sin(t * 0.89) * 9 + Math.sin(0.41 * t) * 6;
    const l = still
      ? 0
      : 0.095 * Math.sin(0.74 * t) +
        0.063 * Math.sin(t * 0.36) -
        response * 0.115;
    const r = still
      ? 0
      : 0.082 * Math.sin(0.72 * t + 2.3) -
        0.034 * Math.cos(0.41 * t) +
        response * 0.074;
    const knee = still ? 0 : 0.066 * Math.sin(t * 0.67 + 0.8);
    const kick = still ? 0 : 0.087 * Math.sin(t * 0.85 - 1.2);
    const a = Math.sin(sway),
      b = Math.cos(sway);
    function transform(p) {
      const { x, y, left, right, leg, calf, hair, cloth, z } = p;
      const flow = still ? 0 : Math.sin(t * 1.37 - y * 0.014 + x * 0.004);
      const dx =
        x -
        1220 -
        (y - 550) * left * l -
        (y - 610) * right * r -
        (y - 430) * leg * knee -
        (y - 223) * calf * kick +
        hair * flow * 17 +
        cloth * flow * 2;
      const dy =
        y -
        494 +
        (x - 1131) * left * l +
        (x - 1230) * right * r +
        (x - 1300) * leg * knee +
        (x - 1410) * calf * kick +
        cloth * flow * 4;
      p.zw =
        z +
        left * l * 120 +
        right * r * 150 +
        flow * (hair * 15 + cloth * 5) +
        leg * knee * 95;
      const perspective = 1 + (p.zw - 150) * 0.00031;
      p.sx = ox + scale * (1220 + (dx * b - dy * a) * perspective);
      p.sy =
        oy + scale * (494 + (dy * b + dx * a) * perspective + bob + depth * 63);
    }
    for (let i = 0; i < nodes.length; i++) {
      const p = nodes[i];
      transform(p);
      pos.setXYZ(i, p.sx, h - p.sy, p.zw);
    }
    pos.needsUpdate = true;
    for (const p of joints) {
      const oldX = p.sx,
        oldY = p.sy;
      transform(p);
      p.radius = p.r * scale;
      if (oldX !== undefined && !still && dt > 0) {
        const speed = Math.hypot(oldX - p.sx, oldY - p.sy);
        if (speed < 5 && depth < 0.75)
          field.push(
            p.sx / w,
            p.sy / h,
            0.024,
            Math.min(0.014, speed * 0.008) * Math.sin(t * 2.3 + p.y),
          );
      }
    }
    return joints;
  }
  return { mesh, pose };
}
