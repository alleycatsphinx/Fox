import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { restoreFoxConfigNumber } from "../src/config-import.js";

test("continuous FOX config coefficients round-trip without slider clamping", () => {
  for (const value of [65536, 8192, 512, 32, 10, 0.8, 0.0005, 0.01, 0.5]) {
    assert.equal(
      restoreFoxConfigNumber(value, { minimum: 0, maximum: 20 }),
      value
    );
  }
});

test("discrete structural values still clamp and round", () => {
  assert.equal(
    restoreFoxConfigNumber(999999, {
      integer: true, minimum: 1024, maximum: 262144,
    }),
    262144
  );
  assert.equal(
    restoreFoxConfigNumber(2.6, {
      integer: true, minimum: 0, maximum: 8,
    }),
    3
  );
  assert.equal(restoreFoxConfigNumber(NaN), null);
});

test("recovered cubic grain-aligned config preserves screenshot coefficients", () => {
  const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const expected = {
    graphCompression: 8192,
    graphTension: 32,
    graphNormalDamping: 512,
    bondLength: 0.006,
    valenceMode: 2,
    valenceInterpolant: 1,
    valenceWeight: 3,
    valenceWidth: 0.0005,
    valenceStiffness: 65536,
    valenceCutoff: 0.8,
    valenceInertia: 512,
    valenceSpinDamping: 10,
    valenceCooperativeStrength: 512,
    valenceCooperativeExponent: 512,
    valenceBondGrowth: 8192,
    valenceBondDecay: 32,
    valenceTorsionRatio: 2,
    valenceGrainWidth: 0.01,
    valenceGrainSpinDamping: 0.5,
    valenceGrainInfluence: 1,
  };
  assert.match(main, /Crystal Cubic — Grain Aligned \(3:10\)/);
  for (const [key, value] of Object.entries(expected)) {
    const escaped = String(value).replace(".", "\\.");
    assert.match(main, new RegExp(key + ":\\s*" + escaped + "(?:,|\\n)"));
  }
});

test("schema v48 preserves legacy valence behavior deterministically", () => {
  const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const v45 = main.slice(
    main.indexOf("function migrateV45ToV46"),
    main.indexOf("function migrateV46ToV47")
  );
  const v46 = main.slice(
    main.indexOf("function migrateV46ToV47"),
    main.indexOf("function migrateV47ToV48")
  );
  const v47 = main.slice(
    main.indexOf("function migrateV47ToV48"),
    main.indexOf("function migrateConfig")
  );
  assert.match(main, /const CONFIG_SCHEMA_VERSION = 48/);
  assert.match(v45, /valenceLegacyGeometry: true/);
  assert.match(v45, /valenceCooperativeStrength:[\s\S]*?: 0/);
  assert.match(v46, /valenceTorsionRatio:[\s\S]*?: 0/);
  assert.match(v46, /valenceGrainSpinDamping:[\s\S]*?: 0/);
  assert.match(v46, /valenceGrainInfluence:[\s\S]*?: 0/);
  assert.match(v47, /valenceLegacyGeometry:[\s\S]*?: false/);
});
