export const SOURCE_GRID_RESOLUTIONS = [256, 384, 512];
export const XYZ_CAPTURE_RESOLUTIONS = SOURCE_GRID_RESOLUTIONS;

export function sourceGridResolution(search = "") {
  const params = new URLSearchParams(search);
  const requested = Number(params.get("xyz"));
  if (SOURCE_GRID_RESOLUTIONS.includes(requested)) return requested;

  // Legacy Gaussian-only source-grid query. Keep 256 compatible, but the
  // unified encoder no longer supports a separate lower-resolution grid.
  const legacy = Number(params.get("encoding"));
  return SOURCE_GRID_RESOLUTIONS.includes(legacy) ? legacy : 256;
}

export function xyzCaptureResolution(search = "") {
  return sourceGridResolution(search);
}

export const SOURCE_GRID_DIM =
  sourceGridResolution(globalThis.location?.search ?? "");

// Gaussian reconstruction, analytic SDF encoding, and camera TSDF all publish
// through the same source-grid resolution contract.
export const GAUSSIAN_ENCODING_DIM = SOURCE_GRID_DIM;
export const XYZ_CAPTURE_DIM = SOURCE_GRID_DIM;
