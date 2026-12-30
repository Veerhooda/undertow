import { currents } from "./currents.js";
import { school } from "./school.js";
import { portal } from "./portal.js";
import { reef } from "./reef.js";
// Sample the guiding current at equal distances along both lobes.
const tau = 2 * Math.PI;
export function outline() {
  const points = [];
  let length = 0;
  for (let i = 0; i <= 1000; i++) {
    const a = (i * tau) / 1000;
    const x = Math.sin(a) ** 3;
    const y =
      (-13 * Math.cos(a) +
        5 * Math.cos(2 * a) +
        2 * Math.cos(3 * a) +
        Math.cos(4 * a) -
        2.5) /
      16;
    if (i) length += Math.hypot(x - points[i - 1].x, y - points[i - 1].y);
    points.push({ x, y, length });
  }
  let j = 0;
  return Array.from({ length: 720 }, (_, i) => {
    while (points[j].length < (i * length) / 720) j++;
    const p = points[j],
      q = points[(j + 2) % 1000];
    return { ...p, a: Math.atan2(q.y - p.y, q.x - p.x) };
  });
}
const smooth = (x) => x * x * (3 - 2 * x);
const clamp = (x) => Math.max(0, Math.min(1, x));
export function shoal(canvas, ocean, reduced, level) {
  const g = canvas.getContext("2d"),
    layer = document.querySelector("#reef");
  if (!g) return () => {};
  const field = currents();

  const curve = outline(),
    flock = school(curve),
    fish = flock.fish;
  let center,
    renderer,
    depth = 0,
    w,
    h,
    frame = 0,
    px = 0.5,
    py = 0.42,
    cx = 0.5,
    cy = 0.42,
    prev = 0;
  const front = document.querySelector(".front");
  const deep = () => document.body.classList.contains("deep");
  function size() {
    const d = Math.min(
      1.65,
      devicePixelRatio,
      1920 / Math.max(1, window.innerWidth),
    );
    w = deep() ? canvas.clientWidth : front.clientWidth;
    h = deep() ? canvas.clientHeight : front.clientHeight;
    if (!w || !h) return;
    const pd = renderer ? Math.min(d, 1200 / Math.max(w, h)) : d;
    canvas.width = w * pd;
    canvas.height = h * pd;
    g.setTransform(pd, 0, 0, pd, 0, 0);
    renderer?.resize(w, h, d);
  }
  const observer = new ResizeObserver(() => {
    size();
    if (!frame) frame = requestAnimationFrame(paint);
  });
  observer.observe(canvas);
  observer.observe(front);
  renderer = reef(layer, fish, field, canvas);
  if (renderer) canvas.style.visibility = "hidden";
  // A reduced-motion view renders once after both image textures decode.
  Promise.all([
    document.querySelector(".art").decode(),
    document.querySelector("#waterPlate").decode(),
  ])
    .then(() => {
      if (!frame) frame = requestAnimationFrame(paint);
    })
    .catch(() => {});
  function disturb(e) {
    if (reduced.matches) return;
    const box = (deep() ? canvas : front).getBoundingClientRect();
    const u = (e.clientX - box.left) / box.width,
      v = (e.clientY - box.top) / box.height;
    if (u >= 0 && u <= 1 && v >= 0 && v <= 1)
      field.touch(u, v, e.type === "pointerdown");
  }
  for (const element of [front, ocean]) {
    element.addEventListener("pointerdown", disturb);
    element.addEventListener("pointermove", disturb);
  }
  function mount() {
    const fishCanvas = renderer ? layer : canvas;
    if (deep()) document.querySelector(".shade").before(fishCanvas);
    else front.prepend(fishCanvas);
    fishCanvas.style.opacity = 1;
    size();
    center = null;
    layer.style.opacity = 1;
    if (!frame) frame = requestAnimationFrame(paint);
  }
  document.querySelector("#immerse").addEventListener("click", mount);
  mount();
  ocean.addEventListener("pointermove", (e) => {
    if (!document.body.classList.contains("diving")) return;
    px = Math.max(0.18, Math.min(0.82, e.clientX / w));
    py = Math.max(0.27, Math.min(0.58, e.clientY / h));
  });
  function paint(now) {
    frame = 0;
    if (!w || !h || (!deep() && front.hidden)) return;
    if (now - prev < (deep() ? 14 : 33) && !reduced.matches) {
      frame = requestAnimationFrame(paint);
      return;
    }
    const dt = Math.min(0.06, (now - prev) * 0.001);
    prev = now;
    const t = reduced.matches ? 0 : now / 1000;
    const gather = smooth(clamp((depth - 0.42) / 0.58));
    const letter = deep() && !ocean.querySelector(".letter").hidden;
    const beat = t % 1.24;
    const pulse =
      Math.exp(-Math.pow((beat - 0.2) * 14, 2)) +
      0.52 * Math.exp(-Math.pow((beat - 0.41) * 15, 2));
    const radius =
      Math.min(w * 0.345, h * 0.281) *
      (1 + 0.008 * pulse) *
      (letter && w > 820 ? 0.79 : 1);
    const ease = 1 - Math.exp(-dt * 2.9);
    const maxShift = dt * radius * 1.05;
    cx += Math.max(
      -maxShift / w,
      Math.min(maxShift / w, ((letter && w > 820 ? 0.74 : px) - cx) * ease),
    );
    cy += Math.max(-maxShift / h, Math.min(maxShift / h, (py - cy) * ease));
    const x0 = Math.max(
      radius * 1.27,
      Math.min(
        w - radius * 1.27,
        cx * w - (letter ? 0 : Math.max(0, w - h) * 0.17 * gather),
      ),
    );
    const y0 = Math.max(
      radius * 1.19,
      Math.min(
        h * 0.755 - radius * 1.12,
        cy * h - (w / h < 1.34 ? h * 0.064 * gather : 0),
      ),
    );
    g.clearRect(0, 0, w, h);
    if (gather > 0) {
      portal(g, curve, x0, y0, radius, t, gather, pulse);
    }
    const diving = document.body.classList.contains("diving");
    const steps = Math.ceil(dt / 0.0167) || 1;
    const flow = (axis, current) =>
      center && dt
        ? Math.max(
            -1.2,
            Math.min(1.2, (current - center[axis]) / (radius * dt)),
          )
        : 0;
    const flowX = flow("x", x0),
      flowY = flow("y", y0);
    center = { x: x0, y: y0 };
    const joints =
      renderer?.pose(
        t,
        w,
        h,
        depth,
        dt,
        fish,
        reduced.matches,
        !deep(),
        x0,
        y0,
        radius,
      ) || [];
    const palms = joints.filter((j) => j.hand);
    const capsules = joints.capsules || [];
    // Keep the free swimmers in different depth bands. A fish close to the
    // swimmer steers smoothly around full limb capsules so it never clips into skin!
    const visible = deep() ? (w < 650 ? 8 : 13) : 5;
    for (const [i, f] of fish.entries()) {
      const rank = fish.length - i - 1;
      const x = x0 + radius * f.rx,
        y = y0 + radius * f.ry;
      const [wx, wy] = field.sample(x / w, y / h);
      f.distance =
        rank < visible
          ? clamp(1 - rank / visible + (f.z - f.base) * 0.85)
          : f.z;
      f.externalX = 0.095 * wx;
      f.externalY = 0.095 * wy;
      f.handDrive = null;
      if (!Number.isFinite(x) || depth > 0.75 || rank >= visible) continue;
      const waterInfluence = 1 - smooth(clamp(depth / 0.64));
      const point = field.pointer;
      const avoid = (xx, yy, r, strength) => {
        const dx = (x - xx) / r,
          dy = (y - yy) / r,
          d = Math.hypot(dx, dy);
        if (d >= 1) return;
        const force = ((1 - d) ** 2 * strength * waterInfluence) / (0.04 + d);
        f.externalX += force * (dx - 0.35 * dy);
        f.externalY += force * (dy + 0.35 * dx);
      };
      avoid(point.x * w, point.y * h, radius * 0.72, point.strength * 1.16);
      const hand = palms[rank % 2];
      if (hand && rank >= 1 && rank <= (visible > 6 ? 4 : 2)) {
        const a =
          t * (0.76 + 0.1 * rank) +
          rank * 1.48 +
          0.38 * Math.sin(t * 0.58 + rank);
        const span = 0.52 + 0.12 * Math.cos(t * 0.74 + rank);
        f.handDrive = {
          x: (hand.sx - x0) / radius + span * Math.cos(a) - 0.15,
          y: (hand.sy - y0) / radius + span * 0.72 * Math.sin(a),
          z: hand.zw / 310 + 0.28 * Math.sin(a + 0.92),
          weight:
            waterInfluence * (0.64 + 0.28 * Math.sin(t * 0.48 + rank * 2.7)),
        };
        const swimDepth = clamp(f.distance + (f.z - f.base) * 0.34);
        f.distance =
          swimDepth + (f.handDrive.z - swimDepth) * waterInfluence * 0.72;
      }
      // Continuous capsule avoidance eliminates arm/forearm/chest fish clipping.
      const fz = f.distance * 310;
      if (capsules.length) {
        for (const cap of capsules) {
          const abx = cap.bx - cap.ax,
            aby = cap.by - cap.ay,
            abz = cap.bz - cap.az;
          const ab2 = abx * abx + aby * aby + abz * abz;
          const u = ab2 > 1e-4 ? clamp(((x - cap.ax) * abx + (y - cap.ay) * aby + (fz - cap.az) * abz) / ab2) : 0;
          const cx = cap.ax + abx * u,
            cy = cap.ay + aby * u,
            cz = cap.az + abz * u;
          const gap = Math.abs(fz - cz);
          if (gap < 155) {
            const range = cap.r + radius * 0.42;
            const influence = clamp(1 - gap / 155);
            avoid(cx, cy, range, influence * 1.75);
          }
        }
      } else {
        for (const joint of joints) {
          const gap = Math.abs(fz - joint.zw);
          const range = joint.radius + radius * 0.29;
          const influence = clamp(1 - gap / 92);
          if (gap < 92) avoid(joint.sx, joint.sy, range, influence * 0.81);
        }
      }
    }
    for (let i = 0; i < steps; i++)
      flock.step(
        t,
        dt / steps,
        depth,
        diving,
        reduced.matches,
        flowX,
        flowY,
        w / (2 * radius),
        (h * 0.45) / radius,
      );
    for (const [i, f] of fish.entries()) {
      f.x = x0 + radius * f.rx;
      f.y = y0 + radius * f.ry;
      const rank = fish.length - i - 1;
      const visible = deep() ? (w < 650 ? 8 : 13) : 5;
      const fade = smooth(
        clamp((depth * 0.99 - (rank / fish.length) * 0.65 + 0.01) * 3.4),
      );
      const near = rank < visible ? 1 : fade;
      const distance = rank < visible ? 1 - rank / visible : 0;
      const scale = 1 + (1 - depth) * (0.02 + 0.66 * distance);
      f.clarity =
        (0.26 + 0.74 * f.z) * (1 - (1 - depth) * 0.52 * (1 - distance));
      f.len = radius * f.length * (0.86 + 0.13 * f.z) * near * scale;
      if (f.len < 0.5) f.x = -500;
      if (f.len > 12 && !reduced.matches && rank < visible) {
        const tailX =
          (f.x - 0.43 * f.len * Math.cos(f.yaw) * Math.cos(f.pitch)) / w;
        const tailY = (f.y - 0.43 * f.len * Math.sin(f.pitch)) / h;
        const impulse =
          0.031 * Math.sin(f.tail) * (0.38 + f.effort) * Math.min(2, dt * 60);
        field.push(tailX, tailY, 0.026, impulse);
      }
    }
    if (renderer) {
      field.update(reduced.matches ? 0 : dt, w, h);
      renderer.paint(t, h, { depth, dt, level: level(), sleeve: !deep(), emitters: joints.emitters });
    } else {
      g.globalCompositeOperation = "source-over";
      for (const f of fish) {
        g.save();
        g.translate(f.x, f.y);
        g.rotate(Math.atan2(f.vy, f.vx));
        g.scale(f.len, f.len);
        g.globalAlpha = 0.36 + 0.62 * f.z;
        g.fillStyle = "#ff7c21";
        g.beginPath();
        g.moveTo(0.44, 0);
        g.quadraticCurveTo(0.12, -0.38, -0.32, 0);
        g.lineTo(-0.54, -0.1);
        g.lineTo(-0.47, 0);
        g.lineTo(-0.54, 0.1);
        g.lineTo(-0.32, 0);
        g.quadraticCurveTo(0.12, 0.38, 0.44, 0);
        g.fill();
        g.restore();
      }
    }
    g.globalCompositeOperation = "lighter";
    for (let i = 0; depth > 0 && i < 68; i++) {
      const f = fish[i];
      const y =
        h *
        (1 - ((f.u * 6 + t * f.speed + depth * (0.52 + (i % 13) / 13)) % 1));
      const x = w * ((i * 0.618) % 1) + Math.sin(t + f.phase + y * 0.009) * 14;
      const r = 1 + 5 * Math.pow((i % 7) / 7, 3) + Math.sin(f.phase) * 0.8;
      g.globalAlpha = 0.18 + 0.34 * (1 - gather);
      g.lineWidth = 0.8;
      g.strokeStyle = "#84e3fb";
      g.beginPath();
      g.arc(x, y, r, 0, tau);
      g.stroke();
      g.strokeStyle = "white";
      g.beginPath();
      g.arc(x, y, r * 0.75, 3.6, 5);
      g.stroke();
    }
    if (!reduced.matches) frame = requestAnimationFrame(paint);
  }
  return (value) => {
    depth = value;
    canvas.style.opacity = renderer ? smooth(clamp(depth / 0.5)) : 1;
    if (!depth) {
      px = 0.5;
      py = 0.42;
    }
    if (!frame) frame = requestAnimationFrame(paint);
  };
}
