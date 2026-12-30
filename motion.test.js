import test from "node:test";
import assert from "node:assert/strict";
import { outline } from "./shoal.js";
import { school } from "./school.js";
import { currents } from "./currents.js";

for (const [width, height] of [
  [3.2, 1.62],
  [1.45, 2.7],
]) {
  test("School stays distributed at width " + width + " radii", () => {
    let seed = 1024;
    const random = () =>
      (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const curve = outline(),
      flock = school(curve, random);
    for (let i = 0; i < 1300; i++) {
      const d = Math.min(1, Math.max(0, (i - 420) / 216));
      flock.step(i / 60, 1 / 60, d, d > 0, false, 0, 0, width, height);
      if (![636, 750, 1050, 1299].includes(i)) continue;
      const bins = Array(12).fill(0);
      for (const a of flock.fish) {
        assert.ok(Number.isFinite(a.yaw + a.pitch + a.rx + a.ry + a.z));
        let best = 10,
          k = 0;
        curve.forEach((p, j) => {
          const dist = Math.hypot(p.x - a.rx, p.y - a.ry);
          if (dist < best) {
            best = dist;
            k = j;
          }
        });
        if (best < 0.33) bins[Math.floor(k / 60)]++;
      }
      assert.ok(
        Math.min(...bins) > 0 && Math.max(...bins) < 16,
        bins.join(","),
      );
    }
  });
}
test("Touch produces a travelling disturbance that settles", () => {
  const field = currents();
  const energy = () => Math.hypot(...field.sample(0.55, 0.5));
  assert.equal(energy(), 0);
  field.touch(0.5, 0.5, true);
  let peak = 0;
  for (let i = 0; i < 270; i++) {
    field.update(1 / 60, 1000, 700);
    peak = Math.max(peak, energy());
  }
  assert.ok(peak > 0.03);
  assert.ok(energy() < peak * 0.05);
});
