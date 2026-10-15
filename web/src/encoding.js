export const ENCODING_RESOLUTIONS = [128, 256];
export const XYZ_CAPTURE_RESOLUTIONS = [256, 384, 512];

export function encodingResolution(search = "") {
  const requested = Number(new URLSearchParams(search).get("encoding"));
  return ENCODING_RESOLUTIONS.includes(requested) ? requested : 256;
}

export function xyzCaptureResolution(search = "") {
  const requested = Number(new URLSearchParams(search).get("xyz"));
  return XYZ_CAPTURE_RESOLUTIONS.includes(requested) ? requested : 256;
}

export const GAUSSIAN_ENCODING_DIM =
  encodingResolution(globalThis.location?.search ?? "");
export const XYZ_CAPTURE_DIM =
  xyzCaptureResolution(globalThis.location?.search ?? "");
