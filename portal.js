// Organic bioluminescent current wisps & drifting plankton bokeh along the heart shoal.
export function portal(g, curve, x, y, r, t, gather, pulse) {
  g.save();
  g.translate(x, y);
  g.scale(r, r);
  g.globalCompositeOperation = "lighter";

  // Soft wide volumetric aura instead of sharp geometric outlines.
  const halo = g.createRadialGradient(0, -0.05, 0.08, 0, -0.05, 1.55);
  halo.addColorStop(0, "#007c7000");
  halo.addColorStop(0.55, "#00988a2e");
  halo.addColorStop(1, "#00585e00");
  g.globalAlpha = gather * (0.92 + 0.14 * pulse);
  g.fillStyle = halo;
  g.fillRect(-1.6, -1.6, 3.2, 3.2);

  // Feathered drifting bioluminescent mist ribbons (wide & ultra-soft, zero dotted vector lines!).
  g.lineCap = "round";
  g.lineJoin = "round";
  for (let j = 0; j < 7; j++) {
    g.beginPath();
    for (let i = 0; i <= 720; i += 6) {
      const p = curve[i % 720];
      const a = (i * Math.PI) / 360;
      const s =
        1 +
        0.068 * Math.sin(a * 3 - t * 0.72 + j * 0.65) +
        0.042 * Math.cos(a * 5 + t * 0.54 + j * 1.1) +
        pulse * 0.016;
      if (i === 0) g.moveTo(p.x * s, p.y * s);
      else g.lineTo(p.x * s, p.y * s);
    }
    g.closePath();
    g.lineWidth = 0.028 + j * 0.018;
    g.globalAlpha = gather * gather * (0.011 + pulse * 0.005);
    g.strokeStyle = j < 5 ? "#69e2cf" : "#ffb96e";
    g.stroke();
  }

  // Soft plankton bokeh orbs rising gently away from the warm current.
  for (let i = 0; i < 620; i++) {
    const age = (i * 0.618 + t * 0.095) % 1;
    const p = curve[Math.floor(((i * 0.37371 + t * 0.036) % 1) * 720)];
    const spread = 0.055 + 0.28 * age * age;
    const s = 1 + Math.sin(i * 3.71 + t * 0.62) * spread;
    const isWarm = i % 5 === 0;
    const px = p.x * s + Math.cos(i * 2.13 + t * 0.5) * 0.04;
    const py = p.y * s - age * age * age * 0.42;
    const rad = 0.002 + 0.0085 * Math.pow(0.5 + 0.5 * Math.cos(i * 4.1 + t), 2.8);
    g.fillStyle = isWarm ? "#ffd18e" : "#89eadc";
    g.globalAlpha = gather * (0.38 + 0.20 * pulse) * Math.sin(age * Math.PI) * (rad > 0.006 ? 0.5 : 0.9);
    g.beginPath();
    g.arc(px, py, rad, 0, 6.284);
    g.fill();
  }
  g.restore();
}
