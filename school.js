// Positions are measured in heart radii. No fish owns a slot on the outline.
// A weak current guides the school; local steering determines its shape.
const tau = Math.PI * 2;
const limit = (n, min, max) => Math.max(min, Math.min(max, n));
export function school(curve, rand = Math.random) {
  const count = 92;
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
      luster: 0.96 + rand() * 0.19,
      cruise: 0.28 + rand() * 0.23,
      stroke: 5 + rand() * 5,
      length: (0.095 + 0.207 * z * z) * (0.82 + 0.33 * rand()),
      dir: i % 2 ? 1 : -1,
      lane: (rand() + rand() - 1) * 0.24,
      group: i % 7,
      free: i % 13 === 0,
    };
  }).sort((a, b) => a.z - b.z);
  let initialized = false;
  function reset() {
    initialized = false;
  }
  function seed(still, width, height) {
    for (const f of fish) {
      const index = fish.length - fish.indexOf(f) - 1;
      f.rx = (((index * 0.61803399 + 0.26) % 1) - 0.5) * width * 1.82;
      f.ry =
        (((index * 0.381966 + 0.34 + Math.sin(index * 2.3) * 0.13) % 1) - 0.5) *
        height *
        1.46;
      f.vx = f.dir * f.cruise * 0.66;
      f.vy = 0.06 * Math.sin(f.phase);
      f.vz = 0.08 * Math.sin(f.phase);
      f.z = f.base;
      f.yaw = Math.atan2(f.vz, f.vx);
      f.pitch = Math.atan2(f.vy, Math.hypot(f.vx, f.vz));
    }
    initialized = true;
  }
  function step(t, dt, depth, descending, still, flowX, flowY, width, height) {
    if (!initialized) seed(still, width, height);
    if (still) {
      for (const f of fish) {
        const p = curve[Math.floor(f.u * curve.length)];
        if (depth > 0.65) {
          f.rx = p.x * (1 + f.lane);
          f.ry = p.y * (1 + f.lane);
        }
      }
      if (depth === 0) seed(true, width, height);
      return;
    }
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
      f.nearest = nearest;
      f.distance2 = best;
    }
    for (const f of fish) {
      const nearest = f.nearest,
        best = f.distance2;
      let pressure = 0;
      if (descending) {
        for (const b of fish) {
          if (f === b) continue;
          const delta = ((nearest - b.nearest + 1080) % 720) - 360;
          pressure += (delta * Math.exp((-delta * delta) / 4200)) / 32;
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
      if (descending) {
        const a = curve[(nearest + 11) % 720].a;
        const force = limit(pressure * 0.049, -0.28, 0.61);
        tx += Math.cos(a) * force;
        ty += Math.sin(a) * force;
      }
      // Cruise in both directions, banking before the edge of the water.
      if (f.rx * f.dir > width * 0.94) f.dir *= -1;
      const current = f.dir * pace * (0.73 + 0.18 * Math.sin(group + t * 0.49));
      const drift =
        0.095 * Math.sin(t * 0.85 + f.phase) +
        0.077 * Math.cos(group + t * 0.49) -
        0.14 * f.ry;
      const pull = descending
        ? limit(depth * 2.9 - 0.15 + 0.1 * Math.cos(f.phase), 0, 1)
        : 0;
      if (descending) {
        tx *= 1 + 0.85 * (1 - gather);
        ty *= 1 + 0.85 * (1 - gather);
      }
      const escape = descending ? 0 : depth * depth;
      tx =
        tx * pull +
        (current + escape * 0.92 * Math.cos(group + f.phase * 0.3)) *
          (1 - pull);
      ty =
        ty * pull +
        (drift + escape * 0.87 * Math.sin(group + f.phase * 0.3)) * (1 - pull);
      if (!pull)
        ty +=
          0.14 * Math.sin(f.phase) * Math.abs(Math.sin(t * 0.38 + group)) -
          0.63 * Math.sign(f.ry) * Math.max(0, Math.abs(f.ry) - height * 0.73);
      const hand = f.handDrive;
      if (hand) {
        const dx = hand.x - f.rx,
          dy = hand.y - f.ry;
        const steer = Math.min(2.4, 0.86 / Math.max(0.001, Math.hypot(dx, dy)));
        tx += (dx * steer - tx) * hand.weight;
        ty += (dy * steer - ty) * hand.weight;
      }
      const align = n ? 0.23 : 0;
      tx += f.externalX || 0;
      ty += f.externalY || 0;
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
        (f.base - f.z) * 1.35 + 0.082 * Math.cos(t * 0.94 + f.phase) + az * 0.5;
      if (hand) f.az += hand.weight * (hand.z - f.distance) * 1.9;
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
      const maxYaw = dt * (1.95 + 1.68 * f.effort);
      if (horizontal > 0.028)
        f.yaw += limit(
          Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 8)),
          -maxYaw,
          maxYaw,
        );
      const targetPitch = limit(Math.atan2(f.vy, horizontal), -1.34, 1.34);
      f.pitch += (targetPitch - f.pitch) * (1 - Math.exp(-dt * 5.7));
      f.tail +=
        dt *
        f.stroke *
        (0.42 +
          f.effort +
          0.56 * Math.abs(f.bank) +
          0.18 * Math.hypot(f.vx, f.vy));
    }
  }
  return { fish, step, reset };
}
