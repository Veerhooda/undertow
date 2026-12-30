import { DataTexture, LinearFilter } from "three";

// A damped wave grid in screen space. Each impulse is integrated at 60 Hz,
// even when the sleeve is rendering at a lower refresh rate.
export function currents() {
  const nx = 160,
    ny = 100,
    n = nx * ny;
  const height = new Float32Array(n),
    velocity = new Float32Array(n);
  const pixels = new Uint8Array(n * 4);
  const texture = new DataTexture(pixels, nx, ny);
  texture.magFilter = texture.minFilter = LinearFilter;
  let elapsed = 0,
    aspect = 1;
  const pointer = { x: -2, y: -2, strength: 0 };
  function push(x, y, r, force) {
    const a = x * nx,
      b = y * ny,
      rx = Math.max(1.6, (nx * r) / aspect),
      ry = Math.max(1.6, ny * r);
    for (
      let j = Math.max(1, Math.floor(b - ry));
      j <= Math.min(ny - 2, b + ry);
      j++
    )
      for (
        let i = Math.max(1, Math.floor(a - rx));
        i <= Math.min(nx - 2, a + rx);
        i++
      ) {
        const fade = Math.max(0, 1 - ((i - a) / rx) ** 2 - ((j - b) / ry) ** 2);
        velocity[j * nx + i] += fade * fade * force;
      }
  }
  function touch(x, y, strong) {
    pointer.x = x;
    pointer.y = y;
    pointer.strength = strong ? 1 : 0.72;
    push(x, y, strong ? 0.055 : 0.035, strong ? 0.38 : 0.085);
  }
  function update(dt, w, h) {
    aspect = w / h;
    elapsed += dt;
    pointer.strength *= Math.exp(-dt * 2.65);
    const dx = Math.min(1, (nx / ny / aspect) ** 2),
      dy = Math.min(1, ((ny / nx) * aspect) ** 2);
    while (elapsed >= 1 / 60) {
      elapsed -= 1 / 60;
      for (let k = nx + 1; k < n - nx - 1; k++) {
        if (k % nx === 0 || k % nx === nx - 1) continue;
        const lap =
          dx * (height[k - 1] + height[k + 1] - 2 * height[k]) +
          dy * (height[k - nx] + height[k + nx] - 2 * height[k]);
        velocity[k] = (velocity[k] + lap * 0.31 - height[k] * 0.004) * 0.958;
      }
      for (let k = 0; k < n; k++)
        height[k] = Math.max(-1, Math.min(1, height[k] + velocity[k]));
    }
    for (let k = 0; k < n; k++) {
      const ix = k % nx;
      pixels[4 * k] =
        128 +
        125 * Math.tanh(((height[k + 1] || 0) - (height[k - 1] || 0)) * 2);
      pixels[4 * k + 1] =
        128 +
        125 * Math.tanh(((height[k + nx] || 0) - (height[k - nx] || 0)) * 2);
      pixels[4 * k + 2] = 128 + 120 * height[k];
      pixels[4 * k + 3] = 255;
    }
    texture.needsUpdate = true;
  }
  function sample(x, y) {
    const i = Math.floor(y * ny) * nx + Math.floor(x * nx);
    if (x <= 0 || y <= 0 || x >= 1 || y >= 1) return [0, 0];
    return [(pixels[i * 4] - 128) / 128, (pixels[i * 4 + 1] - 128) / 128];
  }
  pixels.fill(128);
  return { texture, push, touch, update, sample, pointer };
}
