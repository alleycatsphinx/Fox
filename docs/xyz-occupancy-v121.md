# Fox XYZ occupancy capture   v121 (single-view proof)

The new **Encoding !’ XYZ position capture** controls operate independently of
the existing analytic SDF, Gaussian optical-depth, and adaptive-brick encoders.

## What a capture does

1. Renders the current sorted, depth-occluded Gaussian view through a temporary
   second `rgba16float` render attachment. RGB accumulates unquantized world XYZ
   with the *same alpha blending and anisotropic fragment-depth correction*
   as the ordinary color pass; A accumulates coverage. The attachment is only
   written on capture frames; ordinary rendering uses the previous 1-target pipeline.
2. A compute pass samples the weighted position texture and calculates
   `worldXYZ = weightedRGB / coverage` for pixels with coverage above the
   configurable threshold.
3. For points within the voxel bounds, maps world coordinates into the
   **128³** grid: `floor((world - min) / (max - min) * 128)`, with inclusive
   maximum-face clamping and out-of-volume rejection.
4. `atomicOr(occupancy[index], 1)` marks cells; a counter increments only
   if the prior value was zero. Another counter tracks accepted source pixels.
5. Copies counters into a small GPU readback; the UI reports **unique occupied
   cells** and **covered source pixels**. Capture clears the *separate XYZ buffer*
   before each view; "Clear XYZ occupancy" resets it.

## Scope and limitations

- Surface occupancy only. Not a signed-distance field, volume infill, or
  direct replacement for the existing voxel renderer. It does not yet
  visualize the resulting GPU occupancy field.
- Captures **one view at a time**; repeated clicks currently reset the
  occupancy grid. Multi-view union is a separate next step.
- Uses the currently rendered Gaussian transforms, crop, sorting and field
  depth occlusion, not a second independent 3D Gaussian evaluation.
- Weighted surface positions can lie between overlapping surfaces; that is an
  intentional first-pass approximation. Later stages should assess thickness,
  collision with free-space rays, multiview consistency, and hole infill.
- Normal Gaussian rendering incurs no extra XYZ attachment write unless a
  capture is requested.

## Next experiments

1. Render occupancy as a point cloud or sparse voxels for spatial validation.
2. Add **accumulate view** vs **replace** options and track camera provenance.
3. Compare captured shells against the analytic/optical encoders, especially
   occluded regions, thin layers, and disconnected geometry.
4. Implement controlled shell thickening and hole repair with free-space
   constraints; never fill arbitrary unseen regions by default.

## Tests

`node --test web/tests/xyz-occupancy.mjs` tests atomic-counter wiring,
dispatch dimensions, bounds transfer, one-shot capture, readback and clear.
`node --test web/tests/*.mjs` runs the full Fox regression suite.

The browser/GPU shader compilation and visual proof still require an actual
WebGPU device; Node mock tests do not constitute shader validation.
