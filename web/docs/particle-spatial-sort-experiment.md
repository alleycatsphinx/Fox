# FOX particle spatial-sort experiment

## Controls

`simulation > particles > sort`:

- **Space filling curve on**: 3D 64³ Morton/Z-order cell key (original behavior).
- **Space filling curve off**: 3D 64³ linear/raster cell key `x + 64y + 4096z` (same cell count and exact Euclidean candidate ranking).
- **Curve rotation on**: sequential low-discrepancy SO(3) locality frames; physical particle positions remain unrotated.
- **Curve rotation off**: identity locality frame.
- **Dimensionality 3D**: active cell encoding for both spatial-key choices.
- **Dimensionality 6D**: **explicit stub**. Selection is saved, but the GPU uses the same 3D cell keys until the higher-dimensional lifting and down-projection mapping is implemented.
- **Neighbor subgraph on**: retain the existing two neighbor-of-neighbor relaxation + commit passes after each locality KNN proposal.
- **Neighbor subgraph off**: skip those passes, keeping the KNN neighborhood proposal.

`simulation > particles > updates`:

- **Neighbor searches (1–8)**: independent locality sorting + candidate KNN passes per graph-rebuild event. On each pass the previous graph seeds candidate selection, so multiple rotations can accumulate discoveries. The host uses one small immutable GPU-buffer snapshot per rotation and copies it into the existing 384-byte uniform before each GPU pass; this avoids incorrect use of a single uniform value for every search in one command buffer. Only the first search uses the old single-pass path when the control is 1.
- Existing **simulation speed**, **physics passes**, **communication hops**, and **lighting passes** follow it. Neighbor searches and physics passes are independent: raising physics passes does not automatically multiply the configured locality searches.

Default settings match pre-experiment FOX: Morton on, rotation on, 3D, subgraph on, one neighbor search. Older saved configurations that lack these keys restore this baseline. The new sort settings are stored under `cpu.particles.sort`; the pass count is under `cpu.particles.neighborSearches`.

## Repeatable A/B comparison

1. Hold particle count, neighbor radius, initial scene, render scale, physics passes, communication hops, and lighting passes fixed.
2. Start with **3D, curve rotation off, subgraph off, 1 neighbor search**. Compare Morton and linear grid ordering; do not assume equal neighbor recall based on throughput alone.
3. Enable rotation, then subgraph, then increase neighbor searches to isolate the cost and benefit of each technique.
4. Record GPU kernel timing, frame time, neighbor occupancy, communication propagation, and spatial coherence. Warm up each configuration first. Note that this is a GPU locality/candidate-search experiment, not a claim of globally exact nearest neighbors: exact Euclidean distances are used among the proposed candidates.
5. Later implement and compare the 6D lift and down-projected curve mapping behind the existing dimensionality switch without changing the rest of the physics or communication pipeline.

## Implementation

- `web/src/shaders/field.wgsl`: `particleCellIndex` switches the spatial 3D key using `particleConfig.renderControl.y`, bit 0. Bits 1/2/3 are reserved/diagnostic for rotation, subgraph, and requested 6D stub; no ABI size change.
- `web/src/particles.js`: config upload, per-search locality quaternions, distinct GPU configuration snapshots, and conditional relaxation.
- `web/src/main.js`: controls, snapshot/import/restore defaults, and GPU update wiring.
- `web/tests/particle-sort-controls.mjs`: source-level wiring and complete 64³ Morton/linear key uniqueness regression.

Do not claim the 6D algorithm is active until a real six-dimensional index/lift and a tested down-projection curve replace the stub. A browser WebGPU smoke test is still required before deployment.
