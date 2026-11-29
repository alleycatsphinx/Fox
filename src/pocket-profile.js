// Device selection runs before importing the large FOX WebGPU engine.
export const POCKET_QUALITY = Object.freeze({
  eco: Object.freeze({particles:1024, renderScale:0.55, fps:30}),
  balanced: Object.freeze({particles:2048, renderScale:0.7, fps:30}),
  high: Object.freeze({particles:4096, renderScale:0.85, fps:30}),
});
export function selectFoxMode({
  search = "", userAgent = "", coarsePointer = false, viewportWidth = 1200,
} = {}) {
  const forced = new URLSearchParams(search).get("fox")?.toLowerCase();
  if (forced === "full") return "full";
  if (forced === "pocket") return "pocket";
  // A narrow desktop window is not a phone. Tablets are eligible in portrait.
  const mobileAgent = /iPhone|iPod|Android.*Mobile|Mobile.*Android|Windows Phone/i.test(userAgent);
  const tabletAgent = /iPad|Android/i.test(userAgent);
  return mobileAgent || (coarsePointer && viewportWidth <= 900 && tabletAgent)
    ? "pocket" : "full";
}
export function fullFoxUrl(url) {
  const next = new URL(url);
  next.searchParams.set("fox", "full");
  return next.href;
}
export function pocketFoxUrl(url) {
  const next = new URL(url);
  next.searchParams.set("fox", "pocket");
  return next.href;
}
export function clampPocketQuality(requested) {
  return Object.hasOwn(POCKET_QUALITY, requested) ? requested : "balanced";
}
