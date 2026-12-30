// Positions are measured in heart radii. No fish owns a slot on the outline.
// A weak current guides the school; local steering determines its shape.
const tau = Math.PI * 2;
const limit = (n, min, max) => Math.max(min, Math.min(max, n));
export function school(curve) {
  const count = 236,
    rand = Math.random;
  const fish = Array.from({ length: count }, (_, i) => {
    const z = rand(),
      phase = rand() * tau;
    return {
      u: rand(),
      z,
      base: z,
      phase,
      tail: phase,
      speed: 0.032 + 0.042 * rand(),
      bank: 0,
      effort: 0.35,
      silver: 0.78 + rand() * 0.32,
      cruise: 0.28 + rand() * 0.23,
      stroke: 10 + rand() * 6,
      length: (0.078 + 0.155 * z * z) * (0.78 + 0.4 * rand()),
      lane: (rand() + rand() - 1) * 0.24,
      group: i % 7,
      free: i % 13 === 0,
    };
  }).sort((a, b) => a.z - b.z);
  let initialized = false;
  function reset() {
    initialized = false;
  }
  function seed(still) {
    for (const f of fish) {
      const p = curve[Math.floor(f.u * curve.length)];
      const scale = still ? 1 + f.lane : 1.4 + 0.67 * rand();
      f.rx = p.x * scale;
      f.ry = p.y * scale;
      f.vx = 0.27 * Math.cos(p.a) - p.x * 0.37;
      f.vy = 0.27 * Math.sin(p.a) - p.y * 0.37;
      f.vz = 0.08 * Math.sin(f.phase);
      f.z = f.base;
      f.yaw = Math.atan2(f.vz, f.vx);
      f.pitch = Math.atan2(f.vy, Math.hypot(f.vx, f.vz));
    }
    initialized = true;
  }
  function step(t, dt, depth, descending, still, flowX, flowY) {
    if (!initialized) seed(still);
    if (still) return;
    for (const f of fish) {
      f.rx -= flowX * dt;
      f.ry -= flowY * dt;
    }
    const gather = limit((depth - 0.12) / 0.68, 0, 1);
    // Look downstream, round the two cusps and follow the current with inertia.
    for (const f of fish) {
      let nearest = 0,
        best = Infinity;
      for (let j = 0; j < curve.length; j += 4) {
        const p = curve[j],
          dx = p.x - f.rx,
          dy = p.y - f.ry,
          d = dx * dx + dy * dy;
        if (d < best) {
          best = d;
          nearest = j;
        }
      }
      const look =
        curve[(nearest + 19 + Math.round(f.length * 30)) % curve.length];
      const group = f.group * 1.86;
      const eddy =
        0.085 * Math.sin(t * 0.84 + group) +
        0.045 * Math.sin(t * 1.42 + f.phase);
      const lane = 1 + f.lane + eddy + (f.free ? 0.44 : 0);
      let ax = 0,
        ay = 0,
        az = 0,
        mx = 0,
        my = 0,
        n = 0;
      for (const b of fish) {
        if (b === f) continue;
        const dx = b.rx - f.rx,
          dy = b.ry - f.ry,
          dz = b.z - f.z;
        if (Math.abs(dx) > 0.33 || Math.abs(dy) > 0.33 || Math.abs(dz) > 0.25)
          continue;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 0.105) continue;
        const space = 0.43 * (f.length + b.length);
        if (d2 < space * space) {
          const push =
            (1.6 * (1 - Math.sqrt(d2) / space)) / Math.max(0.02, Math.sqrt(d2));
          ax -= dx * push;
          ay -= dy * push;
          az -= dz * push * 0.55;
        } else {
          mx += b.vx + dx * 0.45;
          my += b.vy + dy * 0.45;
          n++;
        }
      }
      const burst = Math.pow(
        0.5 +
          0.5 * Math.sin(t * 2.5 + f.phase + 0.75 * Math.sin(t * 1.33 + group)),
        4,
      );
      const pace = f.cruise * (0.8 + 0.55 * burst + 0.12 * Math.sin(t + group));
      let tx = look.x * lane - f.rx,
        ty = look.y * lane - f.ry;
      const k = Math.min(
        2.9,
        (pace + 0.31 * Math.sqrt(best)) / Math.max(0.001, Math.hypot(tx, ty)),
      );
      tx *= k;
      ty *= k;
      if (!descending) {
        // Separate escape directions keep the shoal from rewinding on release.
        const a = group + 0.43 * Math.sin(f.phase);
        tx += 1.2 * Math.cos(a);
        ty += 0.92 * Math.sin(a) - 0.48;
      } else {
        tx += 0.16 * Math.cos(group + t * 0.6) * (1 - gather);
        ty += 0.19 * Math.sin(group + t * 0.59) * (1 - gather);
      }
      const align = n ? 0.23 : 0;
      f.ax =
        flowX * (0.46 + f.cruise * 0.67) +
        tx * (1 - align) +
        (n ? (mx / n) * align : 0) +
        ax * 0.37;
      f.ay =
        flowY * (0.46 + f.cruise * 0.67) +
        ty * (1 - align) +
        (n ? (my / n) * align : 0) +
        ay * 0.37;
      f.az =
        (f.base - f.z) * 1.35 + 0.12 * Math.cos(t * 0.94 + f.phase) + az * 0.5;
      f.effort += dt * 4 * (burst - f.effort);
    }
    for (const f of fish) {
      const dx = f.ax - f.vx,
        dy = f.ay - f.vy,
        dz = f.az - f.vz;
      const turning = limit((f.vx * dy - f.vy * dx) * 6, -0.65, 0.65);
      f.bank += (turning - f.bank) * dt * 5;
      const power = Math.min(
        4.6,
        (1.12 + f.effort) / Math.max(0.001, Math.hypot(dx, dy, dz)),
      );
      f.vx += dt * power * dx;
      f.vy += dt * power * dy;
      f.vz += dt * power * dz;
      f.rx += dt * f.vx;
      f.ry += dt * f.vy;
      f.z = limit(f.z + dt * f.vz, 0.02, 1);
      // Maintain the previous heading when speed approaches zero. Bound turns
      // through the vertical so the dorsal fin cannot suddenly switch sides.
      const horizontal = Math.hypot(f.vx, f.vz);
      const turn = Math.atan2(f.vz, f.vx) - f.yaw;
      const maxYaw = dt * (3.1 + 3.2 * f.effort);
      if (horizontal > 0.028)
        f.yaw += limit(
          Math.atan2(Math.sin(turn), Math.cos(turn)),
          -maxYaw,
          maxYaw,
        );
      f.pitch += limit(Math.atan2(f.vy, horizontal) - f.pitch, -dt * 4, dt * 4);
      f.tail += dt * f.stroke * (0.49 + f.effort + 0.44 * Math.abs(f.bank));
    }
  }
  return { fish, step, reset };
}
