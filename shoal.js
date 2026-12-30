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
function sprite(hue) {
  const c = document.createElement("canvas");
  c.width = 96;
  c.height = 64;
  const g = c.getContext("2d"),
    light = g.createRadialGradient(48, 32, 1, 48, 32, 32);
  light.addColorStop(0, "hsla(" + hue + ",100%,65%,.65)");
  light.addColorStop(1, "hsla(" + hue + ",100%,50%,0)");
  g.fillStyle = light;
  g.fillRect(0, 0, 96, 64);
  g.fillStyle = "hsl(" + hue + ",100%,80%)";
  g.fill(
    new Path2D(
      "M 74 32 Q 63 20 30 32 L 20 25 L 22 32 L 20 39 L 30 33 Q 62 44 74 32",
    ),
  );
  g.fillStyle = "white";
  g.fillRect(59, 29, 4, 3);
  return c;
}
export function shoal(canvas, ocean, reduced) {
  const g = canvas.getContext("2d");
  if (!g) return () => {};
  const curve = outline(),
    sprites = [178, 188, 205, 345].map(sprite);
  const fish = Array.from({ length: 430 }, (_, i) => ({
    u: i / 430,
    phase: Math.random() * tau,
    z: Math.random(),
    speed: 0.04 + Math.random() * 0.055,
    lane: (Math.random() + Math.random() - 1) * 0.22,
    type: i % 19 === 0 ? 3 : i % 3,
  }));
  let depth = 0,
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
  }
  new ResizeObserver(size).observe(canvas);
  ocean.addEventListener("pointermove", (e) => {
    if (!document.body.classList.contains("diving")) return;
    px = Math.max(0.18, Math.min(0.82, e.clientX / w));
    py = Math.max(0.27, Math.min(0.58, e.clientY / h));
  });
  const smooth = (x) => x * x * (3 - 2 * x);
  function paint(now) {
    frame = 0;
    if (!depth || !document.body.classList.contains("deep")) return;
    if (now - prev < 26 && !reduced.matches) {
      frame = requestAnimationFrame(paint);
      return;
    }
    prev = now;
    const t = reduced.matches ? 0 : now / 1000;
    const gather = smooth(Math.min(1, Math.max(0, (depth - 0.48) / 0.52)));
    const letter = !ocean.querySelector(".letter").hidden;
    const pulse = Math.pow(Math.max(0, Math.sin(t * 4.8)), 7);
    const radius =
      Math.min(w * 0.31, h * 0.235) *
      (1 + 0.055 * pulse) *
      (letter && w > 820 ? 0.8 : 1);
    cx += ((letter && w > 820 ? 0.74 : px) - cx) * 0.085;
    cy += (py - cy) * 0.085;
    const x0 = Math.max(radius * 1.18, Math.min(w - radius * 1.18, cx * w));
    const y0 = Math.max(radius * 1.18, Math.min(h * 0.73 - radius, cy * h));
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = "lighter";
    for (const f of fish) {
      const { u, z, phase, lane } = f;
      const idx = Math.floor(((u + t * 0.035) % 1) * 720);
      const p = curve[idx];
      const s = radius * (1 + lane + 0.025 * Math.sin(t * 2 + phase));
      const x = ((u + t * f.speed) % 1) * w * 1.3 - w * 0.15;
      const y =
        h *
        (0.47 +
          0.27 * Math.sin(phase + (x / w) * 3 + t * 0.8) -
          0.22 * depth +
          0.09 * Math.sin(t + phase));
      const dx = x + (x0 + p.x * s - x) * gather;
      const dy = y + (y0 + p.y * s - y) * gather;
      const len = (0.6 + z * z * 1.7) * Math.min(12, w / 67);
      g.globalAlpha = (0.32 + z * 0.59) * (0.58 + gather * 0.42);
      g.save();
      g.translate(dx, dy);
      g.rotate(
        Math.atan2(0.8 * Math.cos(phase + (x / w) * 3 + t * 0.8), 1) *
          (1 - gather) +
          p.a * gather +
          0.18 * Math.sin(t * 9 + phase),
      );
      g.drawImage(sprites[f.type], -len, -len * 0.67, len * 2, len * 1.34);
      g.restore();
    }
    for (let i = 0; i < 68; i++) {
      const f = fish[i];
      const y = h * (1 - ((f.u * 6 + t * f.speed + depth * (0.52 + f.z)) % 1));
      const x = w * f.z + Math.sin(t + f.phase + y * 0.009) * 14;
      const r = 1 + 5 * Math.pow(f.z, 3) + Math.sin(f.phase) * 0.8;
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
    canvas.style.opacity = smooth(
      Math.min(1, Math.max(0, (depth - 0.1) / 0.56)),
    );
    if (!depth) {
      px = cx = 0.5;
      py = cy = 0.42;
    }
    if (!frame && depth) frame = requestAnimationFrame(paint);
  };
}
