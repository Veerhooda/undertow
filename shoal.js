import { reef } from "./reef.js";
// Arc-length sampling keeps the fish evenly spaced around both lobes.
const tau = 2 * Math.PI;
function outline() {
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
const boxes = [
  [0.002, 0.146, 0.495, 0.21],
  [0.504, 0.114, 0.49, 0.283],
  [0.003, 0.606, 0.49, 0.275],
  [0.503, 0.6, 0.49, 0.27],
];
const smooth = (x) => x * x * (3 - 2 * x);
const clamp = (x) => Math.max(0, Math.min(1, x));
export function shoal(canvas, ocean, reduced) {
  const g = canvas.getContext("2d"),
    layer = document.querySelector("#reef"),
    image = document.querySelector("#atlas");
  if (!g) return () => {};
  const curve = outline(),
    fish = [];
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
  // Three depth planes circulate at different speeds. Keep the foreground sparse.
  for (const [count, z, lane, speed] of [
    [96, 0.24, -0.14, 0.034],
    [62, 0.71, 0.105, 0.044],
    [22, 1, 0, 0.055],
  ]) {
    for (let i = 0; i < count; i++)
      fish.push({
        u: (i + Math.random() * 0.2) / count,
        z,
        phase: Math.random() * tau,
        lane: lane + (Math.random() - 0.5) * (z === 1 ? 0.075 : 0.21),
        speed,
        type: [0, 1, 0, 3, 1, 2, 0, 1, 3, 0, 2, 1, 0, 2, 0, 1, 2][i % 17],
      });
  }
  let renderer,
    depth = 0,
    w,
    h,
    frame = 0,
    px = 0.5,
    py = 0.42,
    cx = 0.5,
    cy = 0.42,
    prev = 0;
  function size() {
    const d = Math.min(1.7, devicePixelRatio);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = w * d;
    canvas.height = h * d;
    g.setTransform(d, 0, 0, d, 0, 0);
    renderer?.resize(w, h, d);
  }
  new ResizeObserver(size).observe(canvas);
  image
    .decode()
    .then(() => {
      renderer = reef(layer, image, boxes, fish);
      size();
      if (depth && !frame) frame = requestAnimationFrame(paint);
    })
    .catch(() => {
      layer.hidden = true;
    });
  ocean.addEventListener("pointermove", (e) => {
    if (!document.body.classList.contains("diving")) return;
    px = Math.max(0.18, Math.min(0.82, e.clientX / w));
    py = Math.max(0.27, Math.min(0.58, e.clientY / h));
  });
  function paint(now) {
    frame = 0;
    if (!depth || !document.body.classList.contains("deep")) return;
    if (now - prev < 26 && !reduced.matches) {
      frame = requestAnimationFrame(paint);
      return;
    }
    prev = now;
    const t = reduced.matches ? 0 : now / 1000;
    const gather = smooth(clamp((depth - 0.42) / 0.58));
    const letter = !ocean.querySelector(".letter").hidden;
    const beat = t % 1.24;
    const pulse =
      Math.exp(-Math.pow((beat - 0.2) * 14, 2)) +
      0.52 * Math.exp(-Math.pow((beat - 0.41) * 15, 2));
    const radius =
      Math.min(w * 0.345, h * 0.281) *
      (1 + 0.057 * pulse) *
      (letter && w > 820 ? 0.79 : 1);
    cx += ((letter && w > 820 ? 0.74 : px) - cx) * 0.085;
    cy += (py - cy) * 0.085;
    const x0 = Math.max(radius * 1.27, Math.min(w - radius * 1.27, cx * w));
    const y0 = Math.max(
      radius * 1.19,
      Math.min(h * 0.755 - radius * 1.12, cy * h),
    );
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = "lighter";
    // Luminous plankton carried by the same current, plus expanding pulse fronts.
    g.save();
    g.translate(x0, y0);
    g.scale(radius, radius);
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
      g.globalAlpha = gather * gather * (0.057 + 0.032 * pulse);
      g.drawImage(halos[color], p.x - k, p.y - k, k * 2, k * 2);
    }
    for (let j = 0; j < 2; j++) {
      const age = (beat + j * 1.24) / 2.48;
      g.save();
      const k = 0.98 + 0.63 * age;
      g.scale(k, k);
      g.globalAlpha = 0.52 * gather * gather * (1 - age) ** 2;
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
    for (const f of fish) {
      const { u, z, phase, lane } = f;
      const progress =
        (u + t * f.speed + 0.007 * Math.sin(t * 1.7 + phase)) % 1;
      const p = curve[Math.floor(progress * 720)];
      const s =
        radius *
        (1 +
          lane +
          0.044 * Math.sin(t * 2 + phase) +
          0.027 * Math.sin(t * 1.5 + progress * 24));
      const x = progress * w * 1.32 - w * 0.16;
      const y =
        h *
        (0.55 +
          0.28 * Math.sin(phase + (x / w) * 3 + t * 0.8) -
          0.22 * depth +
          0.09 * Math.sin(t + phase));
      f.x = x + (x0 + p.x * s - x) * gather;
      f.y = y + (y0 + p.y * s - y) * gather;
      f.len =
        radius *
        (0.043 + 0.21 * z * z) *
        (1 + 0.12 * Math.sin(phase)) *
        (1 + 0.58 * (1 - gather));
      const a = Math.atan2(0.6 * Math.cos(phase + (x / w) * 3 + t * 0.8), 1);
      f.angle =
        a +
        Math.atan2(Math.sin(p.a - a), Math.cos(p.a - a)) * gather +
        0.06 * Math.sin(t * 7 + phase);
    }
    if (renderer) renderer.paint(t, h);
    else if (image.naturalWidth) {
      g.globalCompositeOperation = "source-over";
      for (const f of fish) {
        const [a, b, c, d] = boxes[f.type];
        g.globalAlpha = 0.42 + 0.58 * f.z;
        g.save();
        g.translate(f.x, f.y);
        g.rotate(f.angle);
        g.scale(1, Math.cos(f.angle) < 0 ? -1 : 1);
        g.drawImage(
          image,
          a * image.naturalWidth,
          b * image.naturalHeight,
          c * image.naturalWidth,
          d * image.naturalHeight,
          -f.len / 2,
          (-f.len * d) / c / 2,
          f.len,
          (f.len * d) / c,
        );
        g.restore();
      }
    }
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 68; i++) {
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
    canvas.style.opacity = layer.style.opacity = smooth(
      clamp((depth - 0.1) / 0.56),
    );
    if (!depth) {
      px = cx = 0.5;
      py = cy = 0.42;
    }
    if (!frame && depth) frame = requestAnimationFrame(paint);
  };
}
