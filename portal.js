// A second horizon seen through the shoal. Build the moon's relief once.
const tau = Math.PI * 2;
const fract = (x) => x - Math.floor(x);
const hash = (n) => fract(Math.sin(n * 78.233) * 43758.5453);
function moonSurface() {
  const c = document.createElement("canvas");
  c.width = c.height = 320;
  const g = c.getContext("2d");
  g.fillStyle = "#fff6d7";
  g.fillRect(0, 0, 320, 320);
  for (let i = 0; i < 1800; i++) {
    const x = hash(i) * 320,
      y = hash(i + 913) * 320,
      r = 1 + hash(i + 131) ** 8 * 44;
    const shade = 0.22 + 0.18 * Math.sin(x / 49 + Math.sin(y / 32));
    const spot = g.createRadialGradient(x, y, 0, x, y, r);
    spot.addColorStop(0, "rgba(147,81,58," + shade + ")");
    spot.addColorStop(0.8, "rgba(224,149,94,.09)");
    spot.addColorStop(1, "rgba(244,189,136,0)");
    g.fillStyle = spot;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const light = g.createLinearGradient(0, 0, 0, 320);
  light.addColorStop(0, "#fffee5a8");
  light.addColorStop(0.65, "#ffce8633");
  light.addColorStop(1, "#ff8059b5");
  g.fillStyle = light;
  g.fillRect(0, 0, 320, 320);
  return c;
}
let moon;
const stars = Array.from({ length: 460 }, (_, i) => ({
  x: 2 * hash(i) - 1,
  y: hash(i + 5) * 1.22 - 1,
  r: 0.001 + hash(i + 16) ** 7 * 0.0055,
  phase: i * 3.4,
}));
export function portal(g, curve, x, y, r, t, amount, pulse) {
  moon ??= moonSurface();
  g.save();
  g.translate(x, y);
  const scale = r * (0.76 + 0.24 * amount + 0.019 * pulse);
  g.scale(scale, scale);
  g.globalCompositeOperation = "source-over";
  g.beginPath();
  for (const p of curve) g.lineTo(p.x, p.y);
  g.closePath();
  g.clip();
  const sky = g.createLinearGradient(0, -1, 0, 0.92);
  for (const [k, c] of [
    [0, "#060c2c"],
    [0.24, "#281851"],
    [0.46, "#94517c"],
    [0.59, "#ff9067"],
    [0.62, "#361a4b"],
    [1, "#021229"],
  ])
    sky.addColorStop(k, c);
  g.globalAlpha = amount;
  g.fillStyle = sky;
  g.fillRect(-1, -1, 2, 2);
  const horizon = 0.162;
  const my = -0.055 + 0.23 * (1 - amount) + 0.012 * Math.sin(0.74 * t);
  const mx = 0.036 * Math.sin(0.32 * t);
  const size = 0.189 + 0.006 * pulse;
  for (const s of stars) {
    if (s.y > horizon) continue;
    g.globalAlpha = amount * (0.54 + 0.4 * Math.sin(t * 1.7 + s.phase));
    g.fillStyle = "#fff7db";
    g.fillRect(s.x + 0.018 * Math.sin(t * 0.21 + s.phase), s.y, s.r, s.r);
  }
  g.globalAlpha = amount;
  const glow = g.createRadialGradient(mx, my, 0, mx, my, 0.77);
  glow.addColorStop(0, "#fff3ae");
  glow.addColorStop(0.23, "#ffab53d9");
  glow.addColorStop(0.53, "#ff8b563d");
  glow.addColorStop(1, "#f7855400");
  g.fillStyle = glow;
  g.fillRect(-1, -1, 2, 2);
  g.save();
  g.beginPath();
  g.arc(mx, my, size, 0, tau);
  g.clip();
  g.drawImage(moon, mx - size, my - size, size * 2, size * 2);
  g.restore();
  // Small waves reflect a broken column of gold down to the point.
  g.fillStyle = "#101a38";
  g.fillRect(-1, horizon, 2, 1);
  for (let i = 0; i < 670; i++) {
    const a = fract(hash(i + 41) + t * 0.031);
    const v = a * a * 0.82;
    const u = (hash(i) - 0.5) * 2 + 0.033 * Math.sin(t * 1.4 + i);
    const highlight = Math.exp(-Math.pow((u - mx) / (0.105 + v * 0.22), 2));
    g.globalAlpha =
      amount *
      (0.17 + 0.81 * highlight) *
      (0.61 + 0.37 * Math.sin(i * 34 + t * 2));
    g.fillStyle =
      highlight > 0.56 ? "#fff5b7" : highlight > 0.22 ? "#ff8e48" : "#dc96ba";
    g.fillRect(
      u - 0.06,
      horizon + v,
      0.01 + 0.14 * hash(3 * i + 1),
      0.003 + 0.011 * v,
    );
  }
  for (let i = 0; i < 110; i++) {
    const v = i / 110;
    const dx =
      Math.sin(1.78 * t + i * 0.68) * (0.015 + 0.069 * v) +
      0.041 * Math.cos(i * 12 + t);
    g.globalAlpha =
      amount * (1 - v) * (0.57 + 0.39 * Math.cos(i * 3.1 + t * 1.8));
    g.fillStyle = i % 3 ? "#ffbe77" : "#fff5db";
    const len = 0.018 + hash(i + 15) * (0.36 - 0.29 * v);
    g.fillRect(
      mx + dx - len / 2,
      horizon + 0.74 * v * v,
      len,
      0.004 + 0.006 * v,
    );
  }
  const vignette = g.createRadialGradient(0, 0, 0.38, 0, 0, 1.09);
  vignette.addColorStop(0, "#060d2400");
  vignette.addColorStop(1, "#03112aec");
  g.globalAlpha = amount;
  g.fillStyle = vignette;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}
