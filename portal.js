// Pinpoints of scattered light travel with the shoal and lift away in the current.
export function portal(g, curve, x, y, r, t, gather, pulse) {
  g.save();
  g.translate(x, y);
  g.scale(r, r);
  g.globalCompositeOperation = "lighter";
  const halo = g.createRadialGradient(0, 0, 0.05, 0, 0, 1.48);
  halo.addColorStop(0, "#00837700");
  halo.addColorStop(0.6, "#008e8138");
  halo.addColorStop(1, "#00646100");
  g.globalAlpha = gather;
  g.fillStyle = halo;
  g.fillRect(-1.5, -1.5, 3, 3);
  for (let j = 0; j < 12; j++) {
    g.beginPath();
    for (let i = 0; i <= 720; i += 3) {
      const p = curve[i % 720],
        a = (i * Math.PI) / 360;
      const s =
        1 +
        0.046 * Math.sin(a * 4 - t + j * 0.35) +
        0.025 * Math.cos(a * 7 + t * 0.85 + j) +
        pulse * 0.015;
      g.lineTo(p.x * s, p.y * s);
    }
    g.lineWidth = 0.003 + j * 0.001;
    g.globalAlpha = gather * gather * (0.045 + pulse * 0.014);
    g.strokeStyle = j < 8 ? "#80e3cf" : "#ffc47e";
    g.stroke();
  }
  for (let i = 0; i < 960; i++) {
    const age = (i * 0.618 + t * 0.14) % 1;
    const p = curve[Math.floor(((i * 0.37371 + t * 0.048) % 1) * 720)];
    const s = 1 + Math.sin(i * 3.71 + t * 0.7) * (0.024 + 0.24 * age ** 3);
    g.fillStyle = i % 4 ? "#94e7d8" : "#ffd291";
    g.globalAlpha = gather * (0.55 + 0.22 * pulse) * Math.sin(age * Math.PI);
    g.beginPath();
    g.arc(
      p.x * s,
      p.y * s - age ** 4 * 0.44,
      0.002 + 0.006 * (0.5 + 0.5 * Math.cos(i * 4.1 + t)) ** 3,
      0,
      6.284,
    );
    g.fill();
  }
  g.restore();
}
