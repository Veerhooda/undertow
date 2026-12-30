// Lightweight real-time underwater physics solvers (zero-allocation hot paths).
// Designed for stable 60 Hz integration across variable frame rates and reduced-motion seeding.

const { sin, cos, sqrt, exp, max, min } = Math;

// Smooth 3D turbulent underwater current (curl-inspired layered irrational harmonics).
export function flow3D(x, y, z, t, out, amp = 1) {
  const sx = x * 0.011 + t * 0.31;
  const sy = y * 0.011 - t * 0.24;
  const sz = z * 0.013 + t * 0.19;
  const a = sin(sy * 1.37 + cos(sz * 1.13 + t * 0.42));
  const b = sin(sz * 1.29 + cos(sx * 1.07 - t * 0.37));
  const c = sin(sx * 1.41 + cos(sy * 1.19 + t * 0.29));
  const d = sin((sx + sy) * 1.9 + t * 0.85) * 0.42;
  const e = cos((sy - sz) * 2.15 - t * 0.71) * 0.38;
  const f = sin((sz + sx) * 2.05 + t * 0.63) * 0.35;
  out[0] = (a - b * 0.65 + d) * amp;
  out[1] = (b - c * 0.55 + e) * amp;
  out[2] = (c - a * 0.65 + f) * amp;
}

// Critically / softly damped 2nd-order spring for natural human joint follow-through.
export function createSpring3(x = 0, y = 0, z = 0) {
  return {
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    step(tx, ty, tz, dt, freq, damping = 0.88, snap = false) {
      if (snap || dt <= 0) {
        this.x = tx;
        this.y = ty;
        this.z = tz;
        this.vx = this.vy = this.vz = 0;
        return this;
      }
      const h = min(dt, 0.033);
      const w = freq * 6.283185;
      const c = 2 * damping * w;
      const k = w * w;
      // Semi-implicit Euler in two substeps for rock-solid stability.
      const s = h * 0.5;
      for (let i = 0; i < 2; i++) {
        this.vx += ((tx - this.x) * k - this.vx * c) * s;
        this.vy += ((ty - this.y) * k - this.vy * c) * s;
        this.vz += ((tz - this.z) * k - this.vz * c) * s;
        this.x += this.vx * s;
        this.y += this.vy * s;
        this.z += this.vz * s;
      }
      return this;
    },
  };
}

export function createSpring1(v = 0) {
  return {
    v,
    vel: 0,
    step(target, dt, freq, damping = 0.88, snap = false) {
      if (snap || dt <= 0) {
        this.v = target;
        this.vel = 0;
        return target;
      }
      const h = min(dt, 0.033);
      const w = freq * 6.283185;
      const c = 2 * damping * w;
      const k = w * w;
      const s = h * 0.5;
      for (let i = 0; i < 2; i++) {
        this.vel += ((target - this.v) * k - this.vel * c) * s;
        this.v += this.vel * s;
      }
      return this.v;
    },
  };
}

// Push point (px, py, pz) outside capsule (ax..az) -> (bx..bz) with radius r.
function collideCapsule(arr, idx, ax, ay, az, bx, by, bz, r) {
  const px = arr[idx],
    py = arr[idx + 1],
    pz = arr[idx + 2];
  const abx = bx - ax,
    aby = by - ay,
    abz = bz - az;
  const ab2 = abx * abx + aby * aby + abz * abz;
  let u = ab2 > 1e-6 ? ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / ab2 : 0;
  if (u < 0) u = 0;
  else if (u > 1) u = 1;
  const cx = ax + abx * u,
    cy = ay + aby * u,
    cz = az + abz * u;
  const dx = px - cx,
    dy = py - cy,
    dz = pz - cz;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 < r * r) {
    if (d2 > 1e-6) {
      const inv = r / sqrt(d2);
      arr[idx] = cx + dx * inv;
      arr[idx + 1] = cy + dy * inv;
      arr[idx + 2] = cz + dz * inv;
    } else {
      arr[idx + 2] = cz + r;
    }
  }
}

// Verlet strand chain (used for wet hair guide strands and trailing chiffon ribbons).
export function createVerletChain(nodes, segLen) {
  const pos = new Float32Array(nodes * 3);
  const prev = new Float32Array(nodes * 3);
  const tmp = [0, 0, 0];
  let seeded = false;

  function init(rx, ry, rz, dx, dy, dz) {
    const l = sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const ux = dx / l,
      uy = dy / l,
      uz = dz / l;
    for (let i = 0; i < nodes; i++) {
      const k = i * 3;
      pos[k] = prev[k] = rx + ux * segLen * i;
      pos[k + 1] = prev[k + 1] = ry + uy * segLen * i;
      pos[k + 2] = prev[k + 2] = rz + uz * segLen * i;
    }
    seeded = true;
  }

  function step({
    rx,
    ry,
    rz,
    dirX,
    dirY,
    dirZ,
    upX,
    upY,
    buoyancy,
    flowAmp,
    t,
    phase,
    dt,
    drag = 0.915,
    rootStiff = 0.22,
    colliders = null,
    iterations = 5,
    extraX = 0,
    extraY = 0,
    extraZ = 0,
    waveFreq = 1.0,
    curlAmp = 0,
  }) {
    if (!seeded) {
      init(rx, ry, rz, dirX, dirY, dirZ);
    }
    const dt2 = dt * dt;
    // Pin root node cleanly.
    pos[0] = prev[0] = rx;
    pos[1] = prev[1] = ry;
    pos[2] = prev[2] = rz;

    for (let i = 1; i < nodes; i++) {
      const k = i * 3;
      const u = i / (nodes - 1);
      const px = pos[k],
        py = pos[k + 1],
        pz = pos[k + 2];
      // Damped Verlet velocity.
      let vx = (px - prev[k]) * drag;
      let vy = (py - prev[k + 1]) * drag;
      let vz = (pz - prev[k + 2]) * drag;

      // Clamp extreme velocity spikes (e.g. abrupt dive toggles).
      const v2 = vx * vx + vy * vy + vz * vz;
      if (v2 > 480) {
        const sc = sqrt(480 / v2);
        vx *= sc;
        vy *= sc;
        vz *= sc;
      }

      flow3D(px + phase * 11, py - phase * 7, pz + phase * 5, t * waveFreq, tmp, flowAmp);

      // Gentle directional ribbon wave so tips sway organically in the current.
      const wave = sin(t * (1.25 * waveFreq) - u * 4.4 + phase) * curlAmp * u;
      const waveZ = cos(t * (0.98 * waveFreq) - u * 3.6 + phase * 1.7) * curlAmp * 0.72 * u;

      // Root bend bias keeps hair smoothly sweeping off the scalp tangent before floating free.
      const bias = i <= 4 ? rootStiff * (1 - (i - 1) / 4) : 0;
      const fx =
        upX * buoyancy * (0.55 + 0.55 * u) +
        tmp[0] * (0.65 + 0.7 * u) +
        wave * 0.55 +
        dirX * bias +
        extraX * (0.4 + 0.6 * u);
      const fy =
        upY * buoyancy * (0.55 + 0.55 * u) +
        tmp[1] * (0.65 + 0.7 * u) +
        wave +
        dirY * bias +
        extraY * (0.4 + 0.6 * u);
      const fz =
        tmp[2] * (0.65 + 0.7 * u) +
        waveZ +
        dirZ * bias +
        extraZ * (0.4 + 0.6 * u);

      // Subtle anisotropic drag: water pulls perpendicular to strand more than along it.
      prev[k] = px;
      prev[k + 1] = py;
      prev[k + 2] = pz;
      pos[k] = px + vx + fx * dt2;
      pos[k + 1] = py + vy + fy * dt2;
      pos[k + 2] = pz + vz + fz * dt2;
    }

    // Distance constraints + soft bend stiffness + body capsule collisions.
    for (let it = 0; it < iterations; it++) {
      pos[0] = rx;
      pos[1] = ry;
      pos[2] = rz;
      for (let i = 0; i < nodes - 1; i++) {
        const a = i * 3,
          b = a + 3;
        const dx = pos[b] - pos[a];
        const dy = pos[b + 1] - pos[a + 1];
        const dz = pos[b + 2] - pos[a + 2];
        const d = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const diff = (d - segLen) / d;
        if (i === 0) {
          pos[b] -= dx * diff;
          pos[b + 1] -= dy * diff;
          pos[b + 2] -= dz * diff;
        } else {
          const w = 0.5 * diff;
          pos[a] += dx * w;
          pos[a + 1] += dy * w;
          pos[a + 2] += dz * w;
          pos[b] -= dx * w;
          pos[b + 1] -= dy * w;
          pos[b + 2] -= dz * w;
        }
      }
      // Subtle bend stabilization along first segments so strands arc gracefully.
      if (it === 0 && rootStiff > 0) {
        const tx = rx + dirX * segLen;
        const ty = ry + dirY * segLen;
        const tz = rz + dirZ * segLen;
        const k1 = min(0.55, rootStiff * 0.0022);
        pos[3] += (tx - pos[3]) * k1;
        pos[4] += (ty - pos[4]) * k1;
        pos[5] += (tz - pos[5]) * k1;
      }
      if (colliders) {
        for (let i = 1; i < nodes; i++) {
          const k = i * 3;
          for (let c = 0; c < colliders.length; c++) {
            const col = colliders[c];
            collideCapsule(pos, k, col.ax, col.ay, col.az, col.bx, col.by, col.bz, col.r);
          }
        }
      }
    }
  }

  return { pos, prev, nodes, segLen, init, step, isSeeded: () => seeded };
}

// Wrapped cylindrical Verlet cloth solver for sheer skirts and billowing bishop sleeves.
export function createVerletCloth(cols, rows, wrapped = true) {
  const count = cols * rows;
  const pos = new Float32Array(count * 3);
  const prev = new Float32Array(count * 3);
  const restLenH = new Float32Array(count);
  const restLenV = new Float32Array(count);
  const restLenD = new Float32Array(count);
  const flowTmp = [0, 0, 0];
  let seeded = false;

  const idx = (r, c) => r * cols + ((c + cols) % cols);

  function setRestFromCurrent() {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = idx(r, c) * 3;
        const nextC = wrapped ? (c + 1) % cols : min(cols - 1, c + 1);
        const b = idx(r, nextC) * 3;
        restLenH[r * cols + c] = sqrt(
          (pos[b] - pos[a]) ** 2 + (pos[b + 1] - pos[a + 1]) ** 2 + (pos[b + 2] - pos[a + 2]) ** 2,
        );
        if (r < rows - 1) {
          const d = idx(r + 1, c) * 3;
          restLenV[r * cols + c] = sqrt(
            (pos[d] - pos[a]) ** 2 + (pos[d + 1] - pos[a + 1]) ** 2 + (pos[d + 2] - pos[a + 2]) ** 2,
          );
          const e = idx(r + 1, nextC) * 3;
          restLenD[r * cols + c] = sqrt(
            (pos[e] - pos[a]) ** 2 + (pos[e + 1] - pos[a + 1]) ** 2 + (pos[e + 2] - pos[a + 2]) ** 2,
          );
        }
      }
    }
    seeded = true;
  }

  function solveEdge(ia, ib, rest, pinA, pinB, stiff = 1) {
    const a = ia * 3,
      b = ib * 3;
    const dx = pos[b] - pos[a];
    const dy = pos[b + 1] - pos[a + 1];
    const dz = pos[b + 2] - pos[a + 2];
    const d = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    const diff = ((d - rest) / d) * stiff;
    if (pinA && pinB) return;
    if (pinA) {
      pos[b] -= dx * diff;
      pos[b + 1] -= dy * diff;
      pos[b + 2] -= dz * diff;
    } else if (pinB) {
      pos[a] += dx * diff;
      pos[a + 1] += dy * diff;
      pos[a + 2] += dz * diff;
    } else {
      const w = 0.5 * diff;
      pos[a] += dx * w;
      pos[a + 1] += dy * w;
      pos[a + 2] += dz * w;
      pos[b] -= dx * w;
      pos[b + 1] -= dy * w;
      pos[b + 2] -= dz * w;
    }
  }

  function pinRow(row, fn) {
    for (let c = 0; c < cols; c++) {
      const k = idx(row, c) * 3;
      fn(c, pos, prev, k);
    }
  }

  function step({
    dt,
    t,
    drag = 0.91,
    buoyancy = 0,
    upX = 0,
    upY = -1,
    driftX = 0,
    driftY = 0,
    driftZ = 0,
    flowAmp = 40,
    pinBottom = false,
    colliders = null,
    iterations = 4,
    phase = 0,
    flutterAmp = 0,
    bendStiff = 0.25,
    extraForce = null,
  }) {
    if (!seeded) return;
    const dt2 = dt * dt;
    const firstFree = 1;
    const lastFree = pinBottom ? rows - 2 : rows - 1;

    for (let r = firstFree; r <= lastFree; r++) {
      const v = r / (rows - 1);
      const lift = pinBottom ? sin(v * 3.14159265) : v;
      for (let c = 0; c < cols; c++) {
        const i = idx(r, c);
        const k = i * 3;
        const px = pos[k],
          py = pos[k + 1],
          pz = pos[k + 2];
        let vx = (px - prev[k]) * drag;
        let vy = (py - prev[k + 1]) * drag;
        let vz = (pz - prev[k + 2]) * drag;
        const v2 = vx * vx + vy * vy + vz * vz;
        if (v2 > 420) {
          const sc = sqrt(420 / v2);
          vx *= sc;
          vy *= sc;
          vz *= sc;
        }

        flow3D(px + phase * 17, py - phase * 13, pz + phase * 7, t, flowTmp, flowAmp);

        // Compute soft surface normal for hydrodynamic billowing pressure.
        const aL = idx(r, c - 1) * 3;
        const aR = idx(r, c + 1) * 3;
        const aU = idx(max(0, r - 1), c) * 3;
        const aD = idx(min(rows - 1, r + 1), c) * 3;
        const tx = pos[aR] - pos[aL],
          ty = pos[aR + 1] - pos[aL + 1],
          tz = pos[aR + 2] - pos[aL + 2];
        const bx = pos[aD] - pos[aU],
          by = pos[aD + 1] - pos[aU + 1],
          bz = pos[aD + 2] - pos[aU + 2];
        let nx = ty * bz - tz * by;
        let ny = tz * bx - tx * bz;
        let nz = tx * by - ty * bx;
        const nl = sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;

        const ang = (c / cols) * 6.283185;
        const billow =
          (sin(ang * 3 + t * 1.15 - v * 3.8 + phase) * 0.65 +
            cos(ang * 5 - t * 0.92 + v * 5.2) * 0.35) *
          flutterAmp *
          lift;

        // Pressure along normal lifts folds organically like real silk underwater.
        const relFlowDot =
          (flowTmp[0] + driftX) * nx +
          (flowTmp[1] + driftY) * ny +
          (flowTmp[2] + driftZ) * nz;
        const press = relFlowDot * 0.48 + billow;

        let fx =
          driftX * (0.45 + 0.65 * lift) +
          upX * buoyancy * lift +
          flowTmp[0] * (0.35 + 0.65 * lift) +
          nx * press;
        let fy =
          driftY * (0.45 + 0.65 * lift) +
          upY * buoyancy * lift +
          flowTmp[1] * (0.35 + 0.65 * lift) +
          ny * press;
        let fz =
          driftZ * (0.45 + 0.65 * lift) +
          flowTmp[2] * (0.35 + 0.65 * lift) +
          nz * press;

        if (extraForce) {
          const ef = extraForce(px, py, pz, r, c);
          if (ef) {
            fx += ef[0];
            fy += ef[1];
            fz += ef[2];
          }
        }

        prev[k] = px;
        prev[k + 1] = py;
        prev[k + 2] = pz;
        pos[k] = px + vx + fx * dt2;
        pos[k + 1] = py + vy + fy * dt2;
        pos[k + 2] = pz + vz + fz * dt2;
      }
    }

    for (let it = 0; it < iterations; it++) {
      // Horizontal + vertical + shear constraints.
      for (let r = 0; r < rows; r++) {
        const pinR = r === 0 || (pinBottom && r === rows - 1);
        for (let c = 0; c < cols; c++) {
          const i = idx(r, c);
          if (wrapped || c < cols - 1) {
            const j = idx(r, c + 1);
            solveEdge(i, j, restLenH[r * cols + c], pinR, pinR, 0.92);
          }
          if (r < rows - 1) {
            const pinNext = pinBottom && r + 1 === rows - 1;
            const d = idx(r + 1, c);
            solveEdge(i, d, restLenV[r * cols + c], pinR, pinNext, 0.98);
            if (it < 2 && (wrapped || c < cols - 1)) {
              const e = idx(r + 1, c + 1);
              solveEdge(i, e, restLenD[r * cols + c], pinR, pinNext, 0.35);
            }
          }
          // Soft horizontal bend resistance keeps billowing smooth instead of crinkling sharply.
          if (it === 0 && bendStiff > 0 && r > 0 && r < rows - 1 && (wrapped || c < cols - 2)) {
            const j2 = idx(r, c + 2);
            const rest2 = (restLenH[r * cols + c] + restLenH[r * cols + ((c + 1) % cols)]) * 0.92;
            solveEdge(i, j2, rest2, pinR, pinR, bendStiff);
          }
        }
      }
      if (colliders) {
        for (let r = firstFree; r <= lastFree; r++) {
          for (let c = 0; c < cols; c++) {
            const k = idx(r, c) * 3;
            for (let m = 0; m < colliders.length; m++) {
              const col = colliders[m];
              collideCapsule(pos, k, col.ax, col.ay, col.az, col.bx, col.by, col.bz, col.r);
            }
          }
        }
      }
    }
  }

  return {
    pos,
    prev,
    cols,
    rows,
    idx,
    setRestFromCurrent,
    pinRow,
    step,
    isSeeded: () => seeded,
  };
}

// Compute smooth outward normals on a grid buffer (handles wrapped cylinders seamlessly).
export function computeGridNormals(pos, normals, cols, rows, wrapped = true) {
  for (let r = 0; r < rows; r++) {
    const rU = max(0, r - 1),
      rD = min(rows - 1, r + 1);
    for (let c = 0; c < cols; c++) {
      const cL = wrapped ? (c - 1 + cols) % cols : max(0, c - 1);
      const cR = wrapped ? (c + 1) % cols : min(cols - 1, c + 1);
      const pL = (r * cols + cL) * 3;
      const pR = (r * cols + cR) * 3;
      const pU = (rU * cols + c) * 3;
      const pD = (rD * cols + c) * 3;
      const tx = pos[pR] - pos[pL],
        ty = pos[pR + 1] - pos[pL + 1],
        tz = pos[pR + 2] - pos[pL + 2];
      const bx = pos[pD] - pos[pU],
        by = pos[pD + 1] - pos[pU + 1],
        bz = pos[pD + 2] - pos[pU + 2];
      let nx = ty * bz - tz * by;
      let ny = tz * bx - tx * bz;
      let nz = tx * by - ty * bx;
      const len = sqrt(nx * nx + ny * ny + nz * nz) || 1;
      const k = (r * cols + c) * 3;
      normals[k] = nx / len;
      normals[k + 1] = ny / len;
      normals[k + 2] = nz / len;
    }
  }
}

export const springStep = exp;
