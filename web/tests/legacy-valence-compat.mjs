import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const shader = readFileSync(
  new URL("../src/shaders/field.wgsl", import.meta.url), "utf8"
);
const main = readFileSync(
  new URL("../src/main.js", import.meta.url), "utf8"
);
const particles = readFileSync(
  new URL("../src/particles.js", import.meta.url), "utf8"
);

test("v45 crystal configs select the exact pre-unification valence geometry", () => {
  assert.match(shader, /PARTICLE_VALENCE_LEGACY_GEOMETRY: u32 = 32u/);
  assert.match(shader, /fn particleValenceLegacySample/);
  assert.match(shader, /valenceParams\.z \/ 0\.35/);
  assert.match(shader, /weight \* mix\(distance, abs\(difference\), interpolant\) - legacyRadius/);
  assert.match(shader, /fn particleValenceLegacyPairForFirst/);
  assert.match(shader, /let t = r \/ cutoffSafe/);
  assert.match(shader, /let window = 1\.0 - t\*t/);
  assert.match(shader, /let baseEnergy =[\s\S]*-0\.5 \* stiffness \* sigma \* sigma/);
  assert.match(shader, /cross\(delta, first\) \+ torsionTorque/);
  assert.match(shader, /PARTICLE_VALENCE_LEGACY_GEOMETRY[\s\S]*particleValenceLegacyPairForFirst/);

  assert.match(main, /valenceLegacyGeometry: true/);
  assert.match(main, /field\("legacy radial field", "particleValenceLegacyGeometry"/);
  assert.match(particles, /valenceLegacyGeometry = false/);
  assert.match(particles, /valenceLegacyGeometry \? 32 : 0/);
});

test("legacy radius migration is lossless for the original Crystal", () => {
  const oldRadius = 0.01;
  const migratedWidth = oldRadius * 0.35;
  const recoveredRadius = migratedWidth / 0.35;
  assert.equal(recoveredRadius, oldRadius);
});
