# Fox WebGPU / Field

The first browser-native Fox GPU system.

It deliberately contains no rendering framework and no build dependencies:
raw WebGPU, a single unified configuration buffer, a data-driven GPU pass list,
and WGSL.

## Research demonstrations

FOX explores three complementary approaches to GPU-native spatial simulation:

- **Gaussian splat voxelization:** transform captured Gaussian splats into a spatial field for voxel-based rendering and interaction.
- **Crystalline formation:** explore directional particle bonding and material structure using the Crystal Cubic reference configuration.
- **Rotating space-filling-curve neighbor search:** rotate the spatial ordering used to gather candidate neighbors, reducing persistent directional bias in the candidate search.

The full browser demo starts with Cedar Mill Creek Falls on a fresh profile. The configuration library includes the actual Crystal scene saved on November 14, 2026 (65,536 particles), with particle rendering and simulation enabled. The two retired RTS entries and the incorrect generated Grain Aligned fallback are removed from the public library; other saved scenes remain intact.

## Run

From the repository root:

    node web/server.mjs

Then open http://127.0.0.1:1337/

The dependency-free Node server sends the COOP/COEP and no-store headers used by
the browser build. WebGPU accepts localhost/loopback as a secure context.

Controls:

- double click: GPU raycast to surface, look at hit, then move toward it (center/look ray while pointer-locked)
- mouse: original axes by default; CPU-only Flip X / Flip Y options are available in Fox Configuration
- WASD: move
- Q/E: down/up
- Shift: temporary 4x speed
- C: increase persistent movement speed by 1.5x
- X: decrease persistent movement speed by 1.5x
- Space: toggle pointer lock
- Camera collision: optional GPU navigation collision; uses Collision Radius and slides along the implicit field

The Fox Configuration panel exposes the complete 288-byte unified GPU configuration with semantic labels and collapsible groups. Saved configurations use a stable localStorage key and a versioned semantic schema with migration; Save Config writes the current GPU/CPU state, Load Config restores it, and the most recently saved configuration auto-loads on startup. Hit and normal precision can scale independently with projected pixel footprint as distance increases. Shadows and ambient occlusion use the same distance-compensated footprint principle so their sampling becomes coarser continuously with distance rather than producing hard precision bands. Runtime-derived values are visible read-only; persistent configuration values are editable live. Collision radius is also the stand-off distance for click-to-travel.

## Architecture

Config is a 288-byte host/GPU state block. src/config.js owns the byte layout;
Config in field.wgsl mirrors it exactly.

GPU execution is described by the systems list in main.js:

1. voxelize - optional sparse field materialization, dispatched only when the
   source field changes while voxel preview is enabled.
2. field - analytic or voxel-comparison compute into an offscreen texture.
3. present - scale the result to the canvas.

The initial field is the Fox fractal with its saved Unity parameters. It
defaults to 32 iterations and can be adjusted live from 1 through 64.

The field API returns a FieldSample:

    distance
    step
    lowerBound
    material
    flags

The explicit step member is intentionally separate from lowerBound. step is the
tunable rendering step; lowerBound is a rigorous minimum distance to any possible
zero surface and is what hierarchical voxel classification consumes. Exact SDFs
can use abs(distance) for both; estimators and composed fields can keep the two
contracts independent.

field.wgsl already defines union, intersection, subtraction, and smooth-union
operators over FieldSample. The current mapScene() returns only the fractal so
the first renderer remains a clean reference implementation.

## Gaussian Splats

Fox can composite Gaussian captures directly over the analytic field and can
feed the same transformed capture into the voxel source. Drop either a
32-byte-record .splat file or a binary-little-endian Graphdeco/Luma-style
Gaussian .ply onto the canvas, or enter a CORS-accessible URL in the Gaussian
Splat panel.

New captures are auto-fit once into the fixed central voxel volume, then the
panel's translation, XYZ rotation, and independent XYZ scale controls remain
authoritative. Rendering, sorting, clipping, and voxelization share that same
source-to-world transform. Negative scale components are valid, making source
axis flips available without changing the PLY data.

The direct renderer projects the full anisotropic Gaussian covariance. A
dedicated worker performs a 65,536-bin back-to-front counting sort of splat
centers off the main thread. A compute prepass projects each Gaussian exactly
once per frame into a 48-byte screen-space record; the four quad vertices only
fetch that cached center/basis/color instead of repeating covariance projection.
The sorted layer renders to an independently scalable framebuffer (60% linear
resolution by default) and is linearly composited into Fox. Four-vertex triangle
strips replace the earlier six-vertex quads. The HUD reports the current splat
count, render percentage, and worker sort time.

Fox also writes its ray hit distance to a full-resolution r32float depth texture.
The splat pass can sample that texture and reject Gaussian fragments behind the
implicit/voxel field, so the two renderers share meaningful geometric occlusion
rather than behaving as unrelated overlays. A depth-occlusion toggle disables
this when comparing source splats directly against their reconstructed voxel
hull.

PLY decoding currently uses the DC spherical-harmonic color term; higher-order
SH coefficients are retained in the source file but are not yet evaluated by
Fox.

The Gaussian voxel bridge defaults to a 256^3 source grid. Use `?encoding=128`
for the smaller reference grid, or the source-grid control and restart action
in the Gaussian panel. Restart preserves control settings in a one-shot session
snapshot; locally loaded files must be selected again. It does not overwrite Save.

Each Gaussian is rasterized cooperatively by a 64-thread workgroup. Optical-depth
addition saturates instead of wrapping. Conservative support tiles are compacted
on the GPU and drive indirect reconstruction dispatches. Subvoxel iso crossings
in optical-depth space seed 24 signed Eikonal relaxation sweeps over an eight-cell
band. The optical-depth allocation becomes ping-pong scratch after seeding, so
re-distancing does not allocate another full grid. The resulting distances remain
approximations; they are never promoted to a conservative traversal lower bound.
The source grid plus scratch uses about 128 MiB at 256^3 and 16 MiB at 128^3.
Support metadata is small, but backing storage is still dense.


## Voxel Prototype

src/voxel.js is the first Phase-1 sparse-field sidecar. It deliberately stays
independent of scene ownership and the analytic renderer.

Current prototype layout:

- 16^3 virtual pages over the fixed [-0.5, 0.5]^3 reference volume
- 8^3 field samples per physical brick
- atomic sparse brick allocation
- up to 4096 resident prototype bricks
- f32 distance payload for correctness/reference work
- one 256-thread workgroup per candidate page, two samples per thread
- analytic Lipschitz lower-bound classification before a brick is allocated

The Voxel Prototype configuration group contains:

- voxel preview — switch the field renderer onto the voxel trace path
- split analytic / voxel — analytic on the left half, voxel trace on the
  right half for direct visual comparison

Changing fractal coefficients or the field threshold invalidates and rebuilds
the prototype cache automatically. The HUD reports compacted brick count after
a rebuild.

This prototype intentionally uses a small fixed volume and f32 samples. LOD
cascades, quantized R8/f16 payloads, streaming, and the MultiDDA/brickmap/NAADF
traversal bake-off come after analytic-vs-voxel correctness is established.

## Deliberately deferred

- temporal reconstruction / checkerboard tracing
- analytic fractal normals
- cascaded voxel residency / streaming
- traversal bake-off: MultiDDA / brickmap / Tree64 / NAADF
- full ballot / map / reduce / scan / sort port
- GPU timestamp instrumentation
- WASM voxel processing

Those should be added as independent systems after the reference field renderer
is visually and numerically verified.

Effect isolation controls are non-destructive: PBR shading, force-white albedo, shadows, ambient occlusion, haze, and march-effort tint can be toggled independently while retaining their numeric coefficients.

Miss rays render a sky gradient and can visualize true raymarch work. March-difficulty RGB is configurable; the sky has its own multiplier while hit-surface difficulty retains the same base strength.

Shadowing separates direct-light strength from shadow ambient influence; set the latter to 0 for direct-only shadows or raise it when the simple ambient approximation would otherwise wash shadows out.

## GPU-resident navigation

Camera translation is authoritative in a persistent GPU NavigationState. CPU input
uploads movement intent; navigation resolves collision before field/voxel rendering
in the same command stream. The CPU receives lagged telemetry for controls and
saving only, so camera motion never waits on mapAsync/readback.

The Voxel Prototype panel also includes voxel volume wireframes. This debug overlay
draws the root prototype volume and allocated virtual-page boxes without changing
the voxel payload or shading. The render path is structured so later cascade and
NAADF hierarchy levels can register additional wireframe levels.

Voxel hierarchy wireframes use a neutral grayscale hierarchy multiplied by a configurable RGB tint; white preserves the default gray root/child values.

Fractal rotation-of-rotation is an XYZ angular velocity in parameter space. Each
frame multiplies the velocity by time, rotates the existing fractal rotation
vector by those Euler angles, then feeds that derived vector to the original
rmat() fold rotation. A zero velocity exactly preserves the static fractal.

The voxel debug overlay has three hierarchy levels: root volume, allocated virtual
pages, and optional sample-cell wireframes. The cell layer visualizes the actual
7x7x7 trilinear interpolation cells formed by each occupied 8x8x8 sample brick.
It uses bounded ray traversal through only crossed cells rather than brute-force
drawing every cell box.

Sample-cell debug culling uses the eight stored corner field values. At a surface-band value of zero, signed cells whose corner range straddles
zero are drawn, together with unsigned cells inside the voxel tracer's base
0.60-cell hit band. Positive values expand that near-surface shell in multiples
of the sample-cell width.

## Traversal bake-off

Voxel rendering can switch traversal backends without changing the sparse
page/brick cache. MultiDDA is the baseline. The first alternate backend builds a
4x4x4 macro occupancy grid over the 16x16x16 virtual pages; each macro cell
summarizes a 4x4x4 page block. Empty macro cells skip four page widths at once,
while occupied macro cells fall back to the same page and brick tracing used by
the baseline.

Traversal stats are accumulated per 8x8 workgroup and reduced to four GPU
counters: voxel rays, traversal work steps, hits, and empty macro skips. CPU
readback is throttled. steps/ray is an intentionally backend-neutral work count:
field samples and page probes count in both backends, while the hierarchical
backend additionally counts macro probes. FPS remains the end-to-end metric.

### Six-direction macro skips

The conventional directional backend stores one 24-bit payload per 4x4x4 macro
cell: six 4-bit empty-clearance counts ordered +X, -X, +Y, -Y, +Z, -Z. Traversal
chooses the dominant ray axis and may jump across multiple empty macro cells only
while the ray remains inside the same two orthogonal macro slabs; crossing an
orthogonal slab forces re-evaluation. This keeps the skip conservative for
non-axis-aligned rays.

This direct six-channel encoding is intentionally the control representation for
later alternate encodings such as the hexeract/Hamiltonian-state experiment.

Traversal timing uses WebGPU timestamp-query when the adapter exposes it. The
timestamp wraps only the field/voxel compute pass, excluding presentation/vsync,
and reports a rolling median GPU duration in milliseconds. The existing work
counters remain available to explain timing differences.

### Traversal bake-off analysis

The Analysis disclosure includes a traversal-only bake-off. It pauses normal
rendering, freezes the current camera/config and voxel cache, and traces a
1024-wide downsample of the current viewport aspect ratio. Each backend is
warmed once, then measured in interleaved rounds using four repeated traversal
passes per sample and seven samples per backend. Shading, shadows, wireframes,
and presentation are excluded.

Results rank MultiDDA, 4x4x4 macro occupancy, and six-direction macro skips by
median traversal time. The report also shows median absolute deviation,
steps/ray, hit rate, skip rate, speed relative to MultiDDA, and calls a practical
tie when the top two are within the larger of observed timing noise or 3 percent.
GPU timestamp queries are used when available; otherwise the repeated batch uses
queue completion wall time.

### Scene Transform and fixed voxel window

Scene Transform (separate from the fractal's fold coefficients) applies
translation, XYZ Euler rotation (radians), and positive uniform scale to the
fractal in world space. For a world-space point p, the field samples the fractal
at inverseRotate((p - translation) / scale). The resulting field value, render
step, and conservative lower bound are each multiplied by scale, so their units
remain world-space consistent.

Crucially, the voxel prototype always samples the original one-unit cube
[-0.5, 0.5]^3. The scene transform NEVER moves or scales this sampling window.
Scaling the fractal up therefore reveals a smaller local-coordinate patch of
the source with the same voxel sample budget, deliberately clipping everything
outside the fixed world-space cube. The analytic field is continuous and remains
available outside the voxel cube; the voxel preview is the clipped view.

### Adaptive subdivision prototype (GPU, selective child bricks)

The fixed [-0.5, 0.5]^3 capture region still uses 16^3 virtual pages with
coarse 8^3 f32 distance bricks. Adaptive refinement now follows the sparse-brick
pattern used by established voxel systems: each occupied parent page exposes
eight half-page child regions, but **each child is classified and allocated
independently**. There is no longer a rule that refining one parent forces all
eight children to exist.

Each child first passes a conservative surface-relevance test using the
canonical field's proven lower bound at the child center versus the child cube's
circumradius. Surface-relevant children are then probed for coarse trilinear
reconstruction error. Children whose error exceeds the UI threshold append into
a bounded compact fine-brick pool. Unallocated child regions fall back to their
parent's coarse brick.

The physical pool holds at most 8192 fine 8^3 bricks, or 16 MiB of f32 distance
samples. This is the same fine-sample ceiling as the previous 1024-parent x 8
scheme but permits the memory to concentrate on individual difficult regions.
Schema v21 changes **parent budget** into **child brick budget**. A v20 budget is
multiplied by eight during migration so the previous memory ceiling is
preserved.

Fine interpolation transitions back to the parent interpolation over one fine
sample-cell width at every child face. This stitches refined children to coarse
siblings and neighboring pages without introducing a discontinuous zero
surface.

The initial GPU allocation uses a simple atomic compact append after
classification. This matches the sparse classify/compact/allocation pattern and
is deliberately simpler than the discarded serial top-error selector. If child
candidates exceed the physical budget, allocation order is not prioritized;
that overflow case is where Fox's future ballot/prefix-scan/sort machinery
should select candidates deterministically.

In Analysis -> **Subdivision scaling**, a frozen scene compares coarse,
Selective 2048, and Selective 8192 configurations. Independent analytic probes
report mean, near-surface, and maximum field reconstruction error, plus resident
memory, build wall time, and median GPU traversal time. This remains a sampled
field-error proxy, not a Hausdorff/topology guarantee.

### Adaptive subdivision wireframe overlays

The **refined parent wireframes** toggle marks parent pages containing at least
one allocated fine child. **Child-brick wireframes** draws only the individual
half-page children that actually own entries in the compact fine-brick lookup;
unallocated siblings no longer appear. The result is intended to reveal the
adaptive pattern rather than a complete 2x2x2 grid around every selected page.

The debug renderer traverses only occupied pages crossed by the ray. Visible
edges are depth tested against the current analytic/voxel hit. **Show hidden
adaptive wires** optionally keeps occluded adaptive edges visible at reduced
contrast; its hidden-edge blend alpha is 0.72. GPU mask bits remain 64
refinement enabled, 128 parent wires, 256 child wires, and 512 X-ray.

### Selective child residency audit

After a rebuild the one-shot stats snapshot copies the 32768-entry child lookup
(4096 parent pages x 8 possible children) along with candidate counters. The HUD
reports selected fine bricks, child candidates, and the number of parent pages
represented by those selected children. It also warns if selected physical slot
indices are duplicated, out of range, or incomplete relative to the bounded
candidate count. This audit is not part of steady-state traversal.


### Fox scored residency selection: Map -> Sum -> Tree lineage

Selective child-brick refinement now uses Fox's original GPU decomposition
rather than atomic first-arrival allocation.

1. **MAP** (Map.compute lineage): every possible half-page child is tested for
   conservative surface relevance and coarse reconstruction error. Eligible
   children receive an 8-bit utility score:
   surface relevance * reconstruction error * projected importance.
   A 256-bin histogram is accumulated alongside the candidate count.
2. **REDUCE / cutoff**: the histogram is scanned from highest score downward to
   find the score bucket at which the configured physical fine-brick budget is
   exhausted.
3. **SUM / COMPACT** (Sum.compute lineage): two prefix masks are scanned:
   candidates strictly above the cutoff and candidates equal to the cutoff.
   The scan retains the old Threads -> Groups -> Combine shape. This guarantees
   all higher-score children receive residency first; child-index prefix order
   deterministically fills only the needed portion of the cutoff bucket.
4. **TREE / materialize** (Tree.compute lineage): the selected children are
   projected into recursive parent nodes with an 8-bit child mask plus a compact
   child-base slot. Because prefix allocation preserves logical child order,
   any resident child is addressed as `base + popcount(mask below child)`,
   eliminating the eight-entry sparse lookup from the hot traversal path.
   The compact selector also emits the inverse physical-slot -> logical-child
   worklist, so materialization dispatches only the configured resident frontier
   rather than rescanning all 32,768 possible children. The sparse lookup remains
   as construction/audit metadata; mask, base, lookup, and worklist are checked
   against one another before the node contract is reused for deeper levels.

The portable Threads pass uses a 256-lane workgroup Blelloch exclusive scan
derived from the earlier HLSL prefix_sum. When the browser adapter exposes the
WebGPU subgroups device feature and the WGSL `subgroup_id` language extension,
Fox instead uses `subgroupExclusiveAdd` and `subgroupAdd` for the
workgroup-local scan, while retaining the same Groups and Combine passes. The
subgroup module is isolated from the main field shader and is optional:
compilation or pipeline failure falls back to the portable scan.

5. **Recursive L2**: resident L1 physical slots are themselves parent nodes
   for quarter-page grandchildren. The same score histogram, cutoff, prefix
   scan, compact worklist, and `(mask, base)` address contract are reused over
   65,536 possible grandchildren. L1 and L2 distance payloads live in separate
   8^3 brick pools, so each depth has an independent residency budget. Compact
   selection also writes indirect-dispatch arguments: only selected L1 bricks
   are materialized, only their eight-child frontier is classified for L2, and
   only selected L2 bricks are materialized. Sampling blends L2 back to L1 at
   mixed-depth faces, then blends the resolved L1/L2 value back to coarse at
   mixed-depth L1 faces. Existing saved configurations migrate to schema v22
   with the L2 budget set to zero, preserving one-level behavior until depth 2
   is explicitly enabled. Adaptive-brick debug wireframes render resident L2
   quarter-bricks more strongly than their L1 parents.

The Subdivision Scaling analysis includes an L1 8192 + L2 2048 comparison and
reports grandchild selection, resident memory, rebuild cost, and field error.

The HUD reports select subgroup or select portable and the active 8-bit score
cutoff. The score currently includes camera-projected importance at cache
rebuild time; it is not yet continuously re-ranked as the camera moves.

This bucketed cutoff is intentionally not a full comparison sort. With only
8192 physical bricks selected from 32768 possible child regions, ordering is
needed only around the residency threshold. Histogram reduction plus prefix
compaction therefore preserves the desired priority semantics at substantially
lower cost than globally sorting every candidate.


### GPU Lagrangian particles

Fox includes an experimental GPU-resident particle system modeled after the
older Unity Fox tensor demo while keeping the browser implementation compact.

- Up to 262,144 particles at 32 bytes of state each.
- Simulation and collision run in the existing field shader, so particles use
  the same implicit mapScene() and adaptive voxel voxelSampleWorld() paths
  as Fox rendering.
- High-speed motion uses conservative advancement near possible collisions
  instead of globally increasing fixed substeps.
- Particle locality is a 64^3 linked-cell grid aligned to the voxel world
  (four microcells per axis inside each 8^3 base brick). This is intentionally
  a minimal first spatial layer and is designed to be replaced by adaptive
  leaf addresses as the voxel hierarchy evolves.
- Optional 1-8 nearest-neighbor links are generated entirely on the GPU and
  rendered directly as diagnostic edges with no CPU readback.

The particle system is disabled by default. Source-data controls expose
simulation/collision/dynamics/neighborhood settings; rendering controls expose
point sprites and neighbor edges.


## October 2026 encoding and simulation upgrades

- Page classification uses conservative Gaussian support regions. An unsupported
  page center no longer proves the whole page empty.
- Fluids sample the adaptive hierarchy into a cached obstacle distance/normal
  field. Rebuilds, sculpting, collision options, source edits, and animated source
  transforms invalidate the cache.
- Vorticity computes curl into a separate buffer before applying confinement,
  eliminating in-place neighbor read/write races.
- Mouse injection is cell-parallel and retains the discrete ray brush weights.
- Fluid/acoustic simulation uses a 60 Hz fixed tick, up to four ticks per frame.
  Excess accumulated time is bounded to avoid an unbounded catch-up loop. This is
  a visual simulator; it deliberately does not catch up arbitrarily long stalls.
- Optional **multigrid pressure** uses geometric V-cycles. Pressure effort maps to
  one cycle per eight requested iterations (rounded up); the existing Jacobi
  solver remains the default comparison. This solves the existing cell-centered
  Poisson equation, not a new MAC-grid/cut-cell boundary formulation.
- Particle locality uses count/scan/scatter and contiguous cell ranges. Existing
  bounded neighbor-search budgets remain; dense neighborhoods are approximate
  and scatter order is not guaranteed deterministic.
- Statistics reduce within each workgroup and read back at most four times per
  second. Zero-strength coupling and vorticity passes are omitted.
- **Display → kernels** includes sampled per-pass GPU timings when timestamp
  queries are available. Readbacks are asynchronous. Existing field-pass timing
  remains separate because that pass already owns timestamp queries.

Validation:

```sh
node --test web/tests/*.mjs
```

Open `/tests/gpu-upgrades.html` on the local server for numerical GPU tests of
Gaussian reconstruction at 32/64/128/256 cubed, multigrid residual reduction,
compact particle ranges, conservative Gaussian page classification, finite fluid
state, and fixed-timestep frame grouping. These run actual WGSL on the selected
adapter and report validation errors.

The sparse support worklist reduces reconstruction work, but does not remove the
256^3 source-resolution ceiling. Direct Gaussian evaluation into arbitrarily fine
resident bricks, packed f16/quantized brick payloads, and surface-regularized asset
retraining remain separate architecture upgrades. The current tests quantify
synthetic geometry and solver behavior; they do not establish an FPS improvement
for every capture or GPU.
