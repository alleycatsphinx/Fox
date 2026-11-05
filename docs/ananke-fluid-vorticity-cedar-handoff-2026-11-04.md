# Ananke handoff — vorticity quadrant bias, Cedar startup, Gaussian loading HUD

Date: 2026-11-04 (America/Los_Angeles)
Status: live FOX bridge temporarily unavailable; preserve active FOX/Helios state.

## Operator's observations
- Fluid vorticity looks stronger toward the **lower-left screen quadrant**.
- Operator warned that the FOX server might go offline temporarily.
- Requested quick confirmation of the public/deployed FOX startup scene
  (Cedar Mill Creek Falls) and a centered "Loading Gaussian splat" panel
  that hides three seconds after loading starts.

## Read-only findings (FOX checkout)
- FOX Chrome Kit was attached to `http://127.0.0.1:1337/`, with no shader/GPU
  errors in the event log accessible at the time. Only a missing favicon was
  reported. No Chrome navigation, controls, injection, or reset was performed.
- A screenshot was captured at
  `tools/fox-chrome-kit/.local/ananke-vorticity-observation-20261104.png`
  (2.9 MB). It remains a **local private capture**, not committed. The
  screenshot was not inspected through an image viewer, so the quadrant bias
  has not been quantified from it.
- `web/src/shaders/fluid-sim.wgsl`:
  `fluidCurlAt` (~line 343) uses symmetric central differences.
  `fluidVorticityMain` (~line 594) takes centered differences of
  curl magnitude and applies `gain * cross(normalize(grad), omega)`;
  no explicit lower-left directional bias is coded.
  `fluidBoundaryCoord` (~line 62) wraps when flags.y is enabled,
  otherwise clamps; boundary and camera/injection effects remain candidates.
- `web/src/shaders/fluid-render.wgsl` recomputes curl magnitude from the
  velocity grid independently of the simulation's `fluidCurls` buffer.
  Therefore a lower-left *visual* emphasis does not by itself prove that
  the vorticity *force* is asymmetric.
- `web/src/fluid.js` computes curl and confinement after pressure projection
  in each fluid step; no vorticity fix was made during this investigation.

## Repro/diagnostic plan when runtime returns
1. Preserve the current scene and camera. Use the newly requested `T`
   simulation freeze as appropriate, if working in the active build.
2. Compare the view with vorticity gain zero and nonzero, keeping all other
   settings constant; compare wrap/clamped boundaries.
3. Rotate camera around the same world scene (do not reset the field):
   determine whether bias follows screen coordinates or world coordinates.
4. Check source injection ray, camera forward/up basis, field-depth occlusion,
   and quadrant-integrated curl magnitude versus velocity/pressure energy.
5. If a spatial imbalance survives camera rotation and tests, instrument
   bounded per-quadrant GPU statistics and test a symmetric central impulse.
6. Keep Helios's uncommitted work and original FOX runtime undisturbed;
   do not deploy/commit vorticity changes until a causal test reproduces it.

## Cedar Mill Creek Falls startup
- `web/src/main.js` `initializePublishedConfigurations()` imports
  `web/fox-configurations.json` and finds a full entry named
  **Cedar Mill Creek Falls**; if the visitor has no saved
  `fox.configuration`, it installs Cedar as the startup default.
  Existing saved scenes deliberately take precedence.
- The published Cedar entry enables the Gaussian and split view, with source
  `https://lumalabs.ai/capture/661c0758-ef47-4dbb-ba8e-236cbabbe817`.
  It has `downloadOnLoad:false` but the scene still requires a Gaussian
  because `enabled:true` and `splitCompare:true`; the runtime's
  `splatRequiredByScene` path triggers the download.
- This verifies the **checked-out and GitHub source**, not that an unprovided
  public deployment URL currently hosts that exact revision. `web/deployment-state.js`
  is an old export, apparently not read by the active `main.js`.

## Gaussian loading panel change and bridge outage
- Existing `#splat-load-hud` already tracks loading phases and progress.
  Its original position was bottom-right and its close timer restarted with
  progress/complete events.
- Ananke successfully applied the **centered CSS** to the local
  `web/index.html` before the FOX project bridge went offline.
- Completed the full **centered three-second timer implementation** on
  GitHub branch `ananke/cedar-splat-loading-3s-20261104`, NOT on the local
  checkout: `web/index.html`, `web/src/main.js`,
  `web/tests/splat-loading-hud.mjs`.
- URL loads start with `phase:"resolving"`, local files with
  `phase:"read",loaded:0`. A single 3000 ms timeout is set at that moment.
  Progress/completion does not reset it; late progress after expiry cannot
  redisplay until a fresh load.
- A simulated JS HUD test passed for URL request, completion, late progress,
  and a subsequent local file load; actual browser/deployed validation is
  outstanding. Do not merge or reapply over dirty local FOX files without
  reconciling Helios's active changes.
