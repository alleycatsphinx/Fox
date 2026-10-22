export const CONFIG_BYTES = 784;

// Configs predating explicit SDF threshold could carry nonzero values in
// gpu.field.threshold or fractalB.rotationB[3]. Those slots never affected
// their rendered surface, so old scenes must continue to load at threshold 0.
export function getSdfThreshold(implicitFunction) {
  return Number.isFinite(implicitFunction?.threshold)
    ? implicitFunction.threshold : 0;
}


// One canonical host layout mirrored exactly by Config in WGSL.
// All vec3-like values are stored as vec4-aligned fields.
export const CONFIG = Object.freeze({
  resolution:                    0,  // u32 x, u32 y
  frame:                         8,  // u32
  maxSteps:                     12,  // u32
  time:                         16,  // f32
  fovY:                         20,  // f32 radians
  near:                         24,  // f32
  far:                          28,  // f32

  cameraPosition:               32,  // vec4f
  cameraForward:                48,  // vec4f
  cameraRight:                  64,  // vec4f
  cameraUp:                     80,  // vec4f

  fractalRotationScale:         96,  // xyz rotation, w scale
  fractalTranslationScale:     112,  // xyz translation, w multiplier

  march:                       128,  // hit eps, normal eps, step factor, max step
  light:                       144,  // xyz position, w intensity
  paletteA:                    160,  // light color rgb
  paletteB:                    176,  // material color rgb, refractive index a
  atmosphere:                  192,  // ambient, haze, brightness, gamma
  render:                      208,  // renderScale, exposure, metallic, roughness
  field:                       224,  // tint steps, hit footprint, normal footprint, shadow footprint
  reserved:                    240,  // collision radius, AO strength, AO footprint, curvature weight
  marchDifficulty:             256,  // field tint rgb, field density w
  lightingExtra:               272,  // curvature min, max, spread, star intensity
  fractalRotationVelocity:      288,  // xyz fractal rotation animation angular velocity
  sceneTranslationScale:       304,  // outer scene translation xyz, uniform scale w
  sceneRotation:               320,  // outer scene XYZ Euler rotation, radians
  ambientColor:                336,  // ambient rgb, contrast w
  hazeColor:                   352,  // haze rgb, light-flare size w
  diagnostic:                  368,  // gradient multiplier, min, max, sky field multiplier
  fractalControl:              384,  // x fractal iterations, yzw reserved
  sourceControl:               400,  // x render field, y voxelize field, z map id, w explicit Gaussian encoding
  fractalBRotationA:           416,  // xyz branch A rotation, w scale
  fractalBRotationB:           432,  // xyz branch B rotation, w threshold
  fractalBRotationC:           448,  // xyz branch C rotation, w reserved
  fractalBTranslationScale:    464,  // xyz translation, w multiplier
  fractalBControl:             480,  // x iterations, yzw reserved
  asteroidRotationScale:       496,  // xyz rotation, w rotation scale
  asteroidPositionScale:       512,  // xyz position offset, w position scale
  asteroidFoldWeight:          528,  // fold, weight, radius, radius-field scales
  asteroidField:               544,  // field scale, amplitude, mass offset, range blend
  asteroidControl:             560,  // x iterations, yzw reserved
  sceneRotationVelocity:       576,  // outer scene XYZ Euler angular velocity
  materialFunctionControl:      592,  // x active, y multiplicative blend weight
  materialFunctionSphere:       608,  // frequency, band strength, axis mix, phase
  materialFunctionCube:         624,  // frequency, edge strength, axis mix, phase
  materialFunctionBunny:        640,  // frequency, detail, contrast, phase
  materialFunctionFractal:      656,  // orbit scale, frequency, contrast, phase
  materialFunctionFractalB:     672,  // orbit scale, frequency, contrast, branch mix
  materialFunctionAsteroid:     688,  // strata scale, contrast, mineral, radial blend
  starControl:                  704,  // number, scale, zw reserved
  starRotationVelocity:         720,  // xyz starfield angular velocity
  voxelMaterial:                736,  // voxel material rgb, refractive index w
  voxelShading:                 752,  // roughness x, field density y, zw reserved
  voxelFieldColor:              768,  // voxel field tint rgb
});

const vec4 = (v, fallbackW = 0) => [
  v?.[0] ?? 0, v?.[1] ?? 0, v?.[2] ?? 0, v?.[3] ?? fallbackW,
];

export function createDefaultState() {
  return {
    resolution: [1, 1],
    frame: 0,
    maxSteps: 192,
    time: 0,
    fovY: Math.PI / 3,
    near: 0.01,
    far: 40,

    // Saved Fox camera state from the Unity prototype.
    cameraPosition: [-0.2255096, 0.18180086, -0.49087796, 0],
    cameraForward: [0.39565077, -0.31896493, 0.86123276, 0],
    cameraRight: [0.9086972, 0, -0.41745594, 0],
    cameraUp: [0.13315378, 0.9477665, 0.2898425, 0],

    // Exact initial fractal parameters from System State.asset.
    fractalRotationScale: [32.5, 5.29, 14.13, 1.54],
    fractalTranslationScale: [1.08, 0.5, 1.52, 0.13],
    fractalIterations: 32,
    implicitMap: 3,
    fractalBRotationA: [32.5, 5.29, 14.13, 1.54],
    fractalBRotationB: [33.2, 4.84, 14.43, 0],
    fractalBRotationC: [32.0, 5.94, 13.78, 0],
    fractalBTranslationScale: [1.08, 0.5, 1.52, 0.13],
    fractalBIterations: 32,
    asteroidRotationScale: [0, 0, 0, 1.95],
    asteroidPositionScale: [0, 0, 0, 0.27],
    asteroidFoldWeight: [0.025, 1.69, 5.85, 0.02],
    asteroidField: [3.58, 0.015, -0.00899, -1.19],
    asteroidIterations: 16,
    sourceControl: [1, 1, 3, 0],

    // Fractal is a distance estimator, not a formally exact SDF.
    // Keep march conservatism explicit and independent of field value.
    march: [1e-8, 1e-8, 0.58, 0.25],
    light: [-4.0, 8.0, -4.0, 2.2],
    lightRotationVelocity: [0, 0, 0, 0],
    paletteA: [1.0, 0.95, 0.82, 1],
    paletteB: [0.76, 0.70, 0.42, 1.5],
    atmosphere: [0.055, 0.08, 1.0, 1.9],
    render: [0.65, 1.0, 0.0, 0.6],
    field: [192, 0.05, 0.5, 0.5],
    reserved: [0.002, 0.35, 1.0, 0.65],
    marchDifficulty: [0.04, 0.012, 0.0, 1.0],
    lightingExtra: [0.0, 1.0, 0.75, 0.75],
    fractalRotationVelocity: [0, 0, 0, 0],
    sceneTranslationScale: [0, 0, 0, 1],
    sceneRotation: [0, 0, 0, 0],
    sceneRotationVelocity: [0, 0, 0, 0],
    materialFunctionControl: [0, 0.5, 0, 0],
    materialFunctionSphere: [3.0, 0.65, 0.5, 0.0],
    materialFunctionCube: [4.0, 0.75, 0.55, 0.0],
    materialFunctionBunny: [5.0, 0.35, 1.2, 0.0],
    materialFunctionFractal: [1.0, 1.0, 1.0, 0.0],
    materialFunctionFractalB: [1.0, 1.0, 1.0, 0.6],
    materialFunctionAsteroid: [12.0, 2.0, 0.35, 0.65],
    starControl: [1.0, 1.6, 0.0, 0.0],
    starRotationVelocity: [0, 0, 0, 0],
    voxelMaterial: [0.76, 0.70, 0.42, 1.5],
    voxelShading: [0.6, 1.0, 0.0, 0.0],
    voxelFieldColor: [0.04, 0.012, 0.0, 0.0],
    ambientColor: [1.0, 1.0, 1.0, 1.0],
    hazeColor: [0.028, 0.045, 0.075, 0.035],
    diagnostic: [1.0, 0.0, 1.0, 3.0],
  };
}

function setVec4(f32, byteOffset, value) {
  f32.set(vec4(value), byteOffset >>> 2);
}

export function packConfig(state, target = new ArrayBuffer(CONFIG_BYTES)) {
  const u32 = new Uint32Array(target);
  const f32 = new Float32Array(target);

  u32[CONFIG.resolution >>> 2] = state.resolution[0] >>> 0;
  u32[(CONFIG.resolution >>> 2) + 1] = state.resolution[1] >>> 0;
  u32[CONFIG.frame >>> 2] = state.frame >>> 0;
  u32[CONFIG.maxSteps >>> 2] = state.maxSteps >>> 0;

  f32[CONFIG.time >>> 2] = state.time;
  f32[CONFIG.fovY >>> 2] = state.fovY;
  f32[CONFIG.near >>> 2] = state.near;
  f32[CONFIG.far >>> 2] = state.far;

  setVec4(f32, CONFIG.cameraPosition, state.cameraPosition);
  setVec4(f32, CONFIG.cameraForward, state.cameraForward);
  setVec4(f32, CONFIG.cameraRight, state.cameraRight);
  setVec4(f32, CONFIG.cameraUp, state.cameraUp);
  setVec4(f32, CONFIG.fractalRotationScale, state.fractalRotationScale);
  setVec4(f32, CONFIG.fractalTranslationScale, state.fractalTranslationScale);
  setVec4(f32, CONFIG.march, state.march);
  setVec4(f32, CONFIG.light, state.light);
  setVec4(f32, CONFIG.paletteA, state.paletteA);
  setVec4(f32, CONFIG.paletteB, state.paletteB);
  setVec4(f32, CONFIG.atmosphere, state.atmosphere);
  setVec4(f32, CONFIG.render, state.render);
  setVec4(f32, CONFIG.field, state.field);
  setVec4(f32, CONFIG.reserved, state.reserved);
  setVec4(f32, CONFIG.marchDifficulty, state.marchDifficulty);
  setVec4(f32, CONFIG.lightingExtra, state.lightingExtra);
  setVec4(f32, CONFIG.fractalRotationVelocity, state.fractalRotationVelocity);
  setVec4(f32, CONFIG.sceneTranslationScale, state.sceneTranslationScale);
  setVec4(f32, CONFIG.sceneRotation, state.sceneRotation);
  setVec4(f32, CONFIG.sceneRotationVelocity, state.sceneRotationVelocity);
  setVec4(f32, CONFIG.materialFunctionControl, state.materialFunctionControl);
  setVec4(f32, CONFIG.materialFunctionSphere, state.materialFunctionSphere);
  setVec4(f32, CONFIG.materialFunctionCube, state.materialFunctionCube);
  setVec4(f32, CONFIG.materialFunctionBunny, state.materialFunctionBunny);
  setVec4(f32, CONFIG.materialFunctionFractal, state.materialFunctionFractal);
  setVec4(f32, CONFIG.materialFunctionFractalB, state.materialFunctionFractalB);
  setVec4(f32, CONFIG.materialFunctionAsteroid, state.materialFunctionAsteroid);
  setVec4(f32, CONFIG.starControl, state.starControl);
  setVec4(f32, CONFIG.starRotationVelocity, state.starRotationVelocity);
  setVec4(f32, CONFIG.voxelMaterial, state.voxelMaterial);
  setVec4(f32, CONFIG.voxelShading, state.voxelShading);
  setVec4(f32, CONFIG.voxelFieldColor, state.voxelFieldColor);
  setVec4(f32, CONFIG.ambientColor, state.ambientColor);
  setVec4(f32, CONFIG.hazeColor, state.hazeColor);
  setVec4(f32, CONFIG.diagnostic, state.diagnostic);
  setVec4(f32, CONFIG.fractalBRotationA, state.fractalBRotationA);
  setVec4(f32, CONFIG.fractalBRotationB, state.fractalBRotationB);
  setVec4(f32, CONFIG.fractalBRotationC, state.fractalBRotationC);
  setVec4(f32, CONFIG.fractalBTranslationScale, state.fractalBTranslationScale);
  setVec4(f32, CONFIG.asteroidRotationScale, state.asteroidRotationScale);
  setVec4(f32, CONFIG.asteroidPositionScale, state.asteroidPositionScale);
  setVec4(f32, CONFIG.asteroidFoldWeight, state.asteroidFoldWeight);
  setVec4(f32, CONFIG.asteroidField, state.asteroidField);
  u32[CONFIG.fractalControl >>> 2] =
    Math.min(Math.max(Math.round(state.fractalIterations ?? 32), 1), 64) >>> 0;
  u32[(CONFIG.fractalControl >>> 2) + 1] = 0;
  u32[(CONFIG.fractalControl >>> 2) + 2] = 0;
  u32[(CONFIG.fractalControl >>> 2) + 3] = 0;
  u32[CONFIG.sourceControl >>> 2] = state.sourceControl?.[0] ? 1 : 0;
  u32[(CONFIG.sourceControl >>> 2) + 1] = state.sourceControl?.[1] ? 1 : 0;
  u32[(CONFIG.sourceControl >>> 2) + 2] =
    Math.min(Math.max(Math.round(state.implicitMap ?? 3), 0), 5) >>> 0;
  u32[(CONFIG.sourceControl >>> 2) + 3] =
    state.sourceControl?.[3] ? 1 : 0;
  u32[CONFIG.fractalBControl >>> 2] =
    Math.min(Math.max(Math.round(state.fractalBIterations ?? 32), 1), 64) >>> 0;
  u32[(CONFIG.fractalBControl >>> 2) + 1] = 0;
  u32[(CONFIG.fractalBControl >>> 2) + 2] = 0;
  u32[(CONFIG.fractalBControl >>> 2) + 3] = 0;
  u32[CONFIG.asteroidControl >>> 2] =
    Math.min(Math.max(Math.round(state.asteroidIterations ?? 16), 1), 64) >>> 0;
  u32[(CONFIG.asteroidControl >>> 2) + 1] = 0;
  u32[(CONFIG.asteroidControl >>> 2) + 2] = 0;
  u32[(CONFIG.asteroidControl >>> 2) + 3] = 0;

  return target;
}
