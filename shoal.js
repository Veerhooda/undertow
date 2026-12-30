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
  let proximity = 0;
  const curve = outline(),
    flock = school(curve),
    fish = flock.fish;
  // Cache soft light falloff so the bloom has no stepped contour bands.
  const halos = ["#29d7ff", "#48ffdc", "#ff4b93"].map((color) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d"),
      glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, color);
    glow.addColorStop(0.25, color + "70");
    glow.addColorStop(0.55, color + "22");
    glow.addColorStop(1, color + "00");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 128, 128);
    return c;
  });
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
    const x0 = Math.max(radius * 1.27, Math.min(w - radius * 1.27, cx * w));
    const y0 = Math.max(
      radius * 1.19,
      Math.min(h * 0.755 - radius * 1.12, cy * h),
    );
    g.clearRect(0, 0, w, h);
    if (gather > 0) {
      portal(g, curve, x0, y0, radius, t, gather, pulse);
      g.globalCompositeOperation = "lighter";
      // Luminous plankton carried by the same current, plus expanding pulse fronts.
      g.save();
      g.translate(x0, y0);
      g.scale(radius * (1 + 0.034 * pulse), radius * (1 + 0.034 * pulse));
      g.beginPath();
      for (const p of curve) g.lineTo(p.x, p.y);
      g.closePath();
      const light = g.createLinearGradient(-1, -1, 1, 1);
      light.addColorStop(0, "#37dbff");
      light.addColorStop(0.45, "#69faff");
      light.addColorStop(0.85, "#fc649f");
      light.addColorStop(1, "#ffaf82");
      g.strokeStyle = light;
      for (let i = 0; i < 144; i++) {
        const p = curve[i * 5];
        const k = 0.31 + 0.08 * Math.sin(t * 3 + i * 0.35);
        const tint = Math.sin(i * 0.083 - t * 0.4);
        const color = tint > 0.29 ? 2 : tint < -0.65 ? 1 : 0;
        g.globalAlpha = gather * gather * (0.039 + 0.026 * pulse);
        g.drawImage(halos[color], p.x - k, p.y - k, k * 2, k * 2);
      }
      for (let j = 0; j < 2; j++) {
        const age = (beat + j * 1.24) / 2.48;
        g.save();
        const k = 0.98 + 0.63 * age;
        g.scale(k, k);
        g.globalAlpha = 0.18 * gather * gather * (1 - age) ** 2;
        g.lineWidth = 0.006;
        g.stroke();
        g.restore();
      }
      g.restore();
      for (let i = 0; i < 1750; i++) {
        const p = curve[Math.floor(((i * 0.618034 + t * 0.038) % 1) * 720)];
        const phase = i * 5.42;
        const spread =
          1 +
          Math.sin(phase) * (0.075 + 0.3 * Math.pow(Math.sin(i * 3.67), 8)) +
          0.025 * Math.cos(t * 2 + phase);
        const k = radius * spread;
        g.globalAlpha = gather * (0.6 + 0.36 * Math.sin(phase + t * 2));
        g.fillStyle = p.x + p.y > 0.42 ? "#ff9aac" : "#6be4ff";
        const r = (1.28 + 0.89 * Math.sin(i)) * Math.min(1, w / 520);
        g.fillRect(x0 + p.x * k, y0 + p.y * k, r, r);
      }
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
      renderer?.pose(t, w, h, depth, dt, proximity, reduced.matches, !deep()) ||
      [];
    let reach = 0;
    // Keep the free swimmers in different depth bands. A fish close to the
    // swimmer steers around a limb; a distant one can pass behind it.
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
      if (!Number.isFinite(x) || depth > 0.75 || rank >= visible) continue;
      const waterInfluence = 1 - smooth(clamp(depth / 0.64));
      const point = field.pointer;
      const avoid = (xx, yy, r, strength) => {
        const dx = (x - xx) / r,
          dy = (y - yy) / r,
          d = Math.hypot(dx, dy);
        if (d >= 1) return;
        const force = ((1 - d) ** 2 * strength * waterInfluence) / (0.05 + d);
        f.externalX += force * (dx - 0.33 * dy);
        f.externalY += force * (dy + 0.33 * dx);
      };
      avoid(point.x * w, point.y * h, radius * 0.72, point.strength * 1.16);
      let most = 0;
      for (const joint of joints) {
        const gap = Math.abs(f.distance * 310 - joint.zw);
        const range = joint.radius + radius * 0.29;
        const influence = clamp(1 - gap / 92);
        if (gap < 92) avoid(joint.sx, joint.sy, range, influence * 0.81);
        if (joint.left > 0.7 || joint.right > 0.7)
          most = Math.max(
            most,
            clamp(1 - Math.hypot(x - joint.sx, y - joint.sy) / (range * 1.5)) *
              (0.25 + 0.75 * influence),
          );
      }
      reach += most * waterInfluence;
    }
    proximity = Math.min(1.5, reach);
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
      renderer.paint(t, h, { depth, dt, level: level(), sleeve: !deep() });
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
