export const CONFIG_BYTES = 416;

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
  paletteB:                    176,  // material color rgb, intensity a
  atmosphere:                  192,  // ambient, haze, brightness, gamma
  render:                      208,  // renderScale, exposure, metallic, roughness
  field:                       224,  // threshold, hit footprint, normal footprint, shadow footprint
  reserved:                    240,  // collision radius, AO strength, AO footprint, curvature weight
  marchDifficulty:             256,  // field tint rgb, field density w
  lightingExtra:               272,  // curvature min, max, spread, star intensity
  fractalRotationVelocity:      288,  // xyz rotation-of-rotation angular velocity
  sceneTranslationScale:       304,  // outer scene translation xyz, uniform scale w
  sceneRotation:               320,  // outer scene XYZ Euler rotation, radians
  ambientColor:                336,  // ambient rgb, contrast w
  hazeColor:                   352,  // haze rgb, light-flare size w
  diagnostic:                  368,  // gradient multiplier, min, max, sky field multiplier
  fractalControl:              384,  // x fractal iterations, yzw reserved
  sourceControl:               400,  // x render field, y voxelize field, zw reserved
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
    sourceControl: [1, 1, 0, 0],

    // Fractal is a distance estimator, not a formally exact SDF.
    // Keep march conservatism explicit and independent of field value.
    march: [1e-8, 1e-8, 0.58, 0.25],
    light: [-4.0, 8.0, -4.0, 2.2],
    paletteA: [1.0, 0.95, 0.82, 1],
    paletteB: [0.76, 0.70, 0.42, 1],
    atmosphere: [0.055, 0.08, 1.0, 1.9],
    render: [0.65, 1.0, 0.0, 0.6],
    field: [0, 0.05, 0.5, 0.5],
    reserved: [0.002, 0.35, 1.0, 0.65],
    marchDifficulty: [0.04, 0.012, 0.0, 1.0],
    lightingExtra: [0.0, 1.0, 0.75, 0.75],
    fractalRotationVelocity: [0, 0, 0, 0],
    sceneTranslationScale: [0, 0, 0, 1],
    sceneRotation: [0, 0, 0, 0],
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
  setVec4(f32, CONFIG.ambientColor, state.ambientColor);
  setVec4(f32, CONFIG.hazeColor, state.hazeColor);
  setVec4(f32, CONFIG.diagnostic, state.diagnostic);
  u32[CONFIG.fractalControl >>> 2] =
    Math.min(Math.max(Math.round(state.fractalIterations ?? 32), 1), 64) >>> 0;
  u32[(CONFIG.fractalControl >>> 2) + 1] = 0;
  u32[(CONFIG.fractalControl >>> 2) + 2] = 0;
  u32[(CONFIG.fractalControl >>> 2) + 3] = 0;
  u32[CONFIG.sourceControl >>> 2] = state.sourceControl?.[0] ? 1 : 0;
  u32[(CONFIG.sourceControl >>> 2) + 1] = state.sourceControl?.[1] ? 1 : 0;
  u32[(CONFIG.sourceControl >>> 2) + 2] = 0;
  u32[(CONFIG.sourceControl >>> 2) + 3] = 0;

  return target;
}
