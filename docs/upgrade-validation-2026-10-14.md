# Fox v115 upgrade validation — 2026-10-14

Reviewed and modified the current working copy, preserving pre-existing uncommitted
work. No commit, deployment, or saved user configuration was created.

## Automated checks

`node --test web/tests/*.mjs`: 13 test files pass.

`web/tests/gpu-upgrades.html` runs actual WGSL on the browser's WebGPU adapter.
Final run: all GPU regressions pass, including zero WebGPU validation errors.

| Synthetic Gaussian source | Narrow-band RMS distance error | Maximum error | Probes |
| --- | ---: | ---: | ---: |
| 32³ | 0.003630 | 0.010407 | 3,100 |
| 64³ | 0.001265 | 0.004427 | 12,178 |
| 128³ | 0.000498 | 0.002189 | 48,805 |
| 256³ | 0.000228 | 0.001066 | 195,977 |

Errors are in world units for a one-unit cube and an isotropic Gaussian with a
known spherical iso-surface. Probes span three grid cells on either side of the
surface, so this is a near-surface accuracy test, not a fixed-width global error
comparison or a guarantee for arbitrary captures.

Additional GPU checks:

- Two multigrid V-cycles reduce relative RMS Poisson residual to 0.03528 on a
  periodic 32³ manufactured low-frequency forcing field.
- Count/scan/scatter preserves all 1,024 particle IDs, including a dense cell with
  at least 512 particles, without duplication or incorrect cell assignments.
- A Gaussian-supported page with an unsupported center remains allocated; the
  other 4,095 unsupported pages are rejected.
- Eight fluid steps with multigrid, acoustics, and obstacle pipelines produce
  nonzero finite state without validation errors.
- Equivalent fixed ticks grouped into 30 Hz versus 60 Hz frames produce exactly
  matching fluid state (maximum difference zero).

The full app starts as v115 and runs the existing particle scene. Enabling fluid,
multigrid pressure, and the GPU kernel timing overlay produces no error-panel
messages. The overlay shows actual fluid, particle, field, and render pass times.
No controlled before/after frame-rate benchmark was performed.

## Representation and solver limits

- Reconstruction work is sparse by support tile; grid backing storage is dense.
- Gaussian source resolution is 128³ or 256³. Refinement does not recover source
  detail beyond that grid. Original-Gaussian evaluation in fine bricks and packed
  distance storage are not implemented by this change.
- Surface seeds use edge interpolation in optical-depth space and an approximate
  local planar distance. Eikonal relaxation propagates an eight-cell narrow band.
  These distances do not become rigorous empty-space lower bounds.
- Multigrid solves the existing collocated Poisson model. It does not replace it
  with a staggered MAC grid or cut-cell obstacle boundary formulation.
- Particle search budgets remain bounded and scatter order is nondeterministic.
- Fixed ticks are limited to four per frame; arbitrarily long stalls are not
  simulated in full after resuming.
