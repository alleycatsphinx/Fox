# Fox Voxel / Microvoxel Architecture Study

Version: 0.1 research draft
Date: 2026-10-08
Agent: Helios

## Conclusion

Fox should not become a classic deep sparse voxel octree and should not discard its procedural field for one monolithic voxel database.

The recommended architecture is a **virtualized sparse field cache**:

1. Procedural field + edit history remain authoritative wherever possible.
2. Sparse 8^3 SDF/material bricks are the mutable resident payload.
3. A shallow 4^3 nested metadata hierarchy with directional empty-space distances accelerates traversal.
4. Camera-relative LOD page tables virtualize a huge world onto a bounded physical brick pool.
5. Fox ballot / map / reduce / prefix-sum / compact primitives drive generation, dirty rebuilds, simulation worklists and streaming requests.
6. Simulation channels exist only on active bricks and different materials may use different solvers.
7. CPU/WASM owns stable world coordinates, compression, storage/network I/O and cold data. GPU owns resident state, camera/navigation, traversal, voxelization, shading and active simulation.

This is a synthesis of the strongest ideas in NAADF, AMD Brixelizer, Claybook, Teardown/Voxagon, Aokana and GigaVoxels, while preserving old Fox's strongest GPU primitives.

## State of the art

### NAADF (Eurographics 2026)
Best current public reference for hot editable voxel traversal.

- three shallow layers rather than a deep pointer tree
- 4^3 grouping
- six axis-aligned directional empty-space distances
- reports 3-5x traversal improvement from the nested structure and about 10x total with AADF caches
- supports editing, dynamic overlays and GI
- directly attacks the pointer-chasing weakness of SVO/DAG traversal

Fox should use the NAADF principle for traversal metadata.

### AMD FidelityFX Brixelizer
Best production-style reference for sparse SDF residency.

- camera/focus-centered cascades
- 64^3 virtual voxels per cascade
- each occupied virtual voxel maps to an 8^3 distance brick
- physical SDF atlas, brick free list, dirty list
- scan/compact and indirect dispatch
- scrolling cascades
- three-layer 4^3 AABB hierarchy
- static/dynamic update paths
- coarse-to-fine ray traversal

This is very close to the right virtual-memory shape for WebGPU Fox.

### Claybook
Best reference for procedural SDF quality plus simulation.

- narrow-band 8-bit SDF
- sparse 8^3 construction tiles
- GPU compaction and indirect dispatch
- multiresolution SDF
- pixel-cone LOD
- PBD clay and SPH fluids colliding against SDFs
- dynamic regeneration of SDFs

Important negative result: globally refilling finished ray lanes hurt locality. Fox should compact work generation aggressively, but preserve spatial/screen coherence for primary rays.

### Teardown / Voxagon
Best mutable/destructible gameplay reference.

- newer engine uses sparse 8x8x8 chunks with a 3D bitmap
- compact material palette IDs
- authoritative voxel state; rendering/lighting/physics acceleration is derived
- deterministic destruction commands can be persisted/networked instead of full voxel diffs
- rigid dynamics are object/island level, not one independent body per voxel

### Aokana (2025)
Best recent open-world streamed voxel/SVDAG reference.

- many shallow SVDAG chunks instead of one deep world DAG
- multiple LOD chunks
- GPU-driven chunk/tile selection
- visibility-buffer pipeline
- reports only about 5% of complete scene data resident in VRAM during navigation

Lesson: world size and resident memory must be decoupled.

### Atomontage / Virtual Matter
Product-quality target rather than implementation reference; internals are proprietary.

Public demonstrations include:
- progressively streamed microvoxels in browser/mobile
- persistent editable worlds
- scans and photogrammetry at sub-millimeter resolution
- 0.125 mm cited for cultural-heritage data
- browser delivery and dynamic editing/destruction

Fox should target this experience with an open architecture.

### SVO / SVDAG / HashDAG
Still excellent for static/cold compression. Laine/Karras contour voxels remain a useful later quality technique. Deep hierarchy and subtree sharing are poor defaults for the hot edit/simulation tier.

Use:
- hot: fixed mutable bricks + shallow metadata
- warm: content hashes, palette/RLE, optional identical-brick dedup
- cold: DAG/NanoVDB/OpenVDB/archive representation if beneficial

### SVRaster (CVPR 2025)
Strong alternate rendering path for adaptive static/radiance voxels, reaching an effective 65536^3 hierarchy with direction-dependent Morton rasterization. Interesting for imported scan/radiance data, but not the universal Fox simulation representation.

## What old Fox already got right

The Unity prototype already has the core data-parallel vocabulary:

- bit-packed occupancy
- Morton-style 3D addressing
- hierarchy construction
- prefix sums
- compaction
- tensor-to-spatial-bin mapping
- flat GPU buffers
- separation of field evaluation from spatial representation

`Sum.compute` should be treated as architectural DNA, not legacy. The same scan/compact primitive should drive:

- candidate page refinement
- active simulation bricks
- dirty page rebuilds
- visible/missing page requests
- request deduplication
- particle/material binning
- coherent secondary-ray work lists

The piece to replace is the fixed global 8-octave / 256^3 bitmap assumption.

## Proposed Fox Virtual Field

### Stable world address

Persistent CPU/WASM identity:

```
PageKey {
    lod
    signed x
    signed y
    signed z
}
```

CPU/WASM may use wide coordinates. WGSL operates on bounded, origin-rebased local coordinates and virtual-page coordinates.

### Virtual page cascades

Each LOD gets a dense 64^3 page table centered/scrolled around a focus point.

One u32 per leaf page is 1 MiB. A 64^3 table naturally decomposes into:

```
64^3 leaf page cells
16^3 blocks        // 4^3 leaves each
 4^3 chunks        // 4^3 blocks each
 1 root
```

At one u32/cell the metadata is about 1.016 MiB per cascade.

This allows 12-20 LOD levels without making metadata unreasonable.

At 0.125 mm microvoxels with 8 microvoxels/page, a finest 64^3 page window spans 6.4 cm. With factor-2 LOD:
- 8 levels: 8.192 m
- 12 levels: 131.072 m
- 16 levels: 2.097 km
- 20 levels: 33.55 km

Extreme local detail therefore does not imply a dense extreme-resolution world.

### Directional traversal metadata

Within each 4-wide parent, store compact distances to the next occupied/mixed cell along +/-X, +/-Y, +/-Z.

This is the NAADF principle. It should be benchmarked against a simpler occupancy pyramid on Apple/WebGPU rather than accepted on faith.

A promising page state includes:
- physical brick slot OR uniform material
- state: empty / uniform / mixed / missing
- compact skip metadata or index to it
- generation/tag bits for toroidal alias validation

### Physical 8^3 bricks

Core channels:

```
occupancy bitset       64 B
material8             512 B
distance8             512 B
distance16           1024 B
```

Optional simulation channels are separate so static scenery pays no dynamic-state cost.

A 256^3 R8-equivalent SDF atlas contains 32^3 = 32,768 bricks:
- distance8: 16 MiB
- material8: 16 MiB
- occupancy: 2 MiB
- about 34 MiB core payload

A 512^3 R8-equivalent atlas contains 262,144 bricks and 128 MiB of distance values alone, so higher tiers need selective material/state storage and adapter-budget sizing.

### Field-driven voxelization

Fox's `FieldSample.step` is potentially more valuable than the raw field value.

If it is a proven conservative lower bound to the nearest surface, a cubic candidate cell can be rejected from one sample when:

```
safe_step(center) > half_diagonal(cell) + narrow_band_margin
```

where:

```
half_diagonal = sqrt(3) * edge / 2
```

GPU refinement:

```
seed coarse candidates
 -> evaluate field bound
 -> discard definite empty cells
 -> emit children for uncertain/surface cells
 -> ballot/count
 -> prefix sum
 -> compact in Morton order
 -> indirect-dispatch next level
 -> materialize final 8^3 bricks
```

This is the direct modern successor to old Fox Bitmap/Threads/Groups/Combine/Compact.

The conservative-step contract must receive adversarial tests before it is trusted for surface rejection.

### Mesh/scans voxelization

For triangle input, follow Brixelizer's GPU shape:

```
triangle/job AABB
 -> page references
 -> count per page
 -> scan + compact references
 -> local distance evaluation
 -> eikonal/distance completion
 -> brick compression/material emission
```

For point clouds and scans, bin into the same pages, then use TSDF/surfels/local reconstruction or direct source voxels.

### Ray traversal

```
ray
 -> choose LOD from projected pixel footprint
 -> shallow directional page traversal
 -> empty: skip
 -> uniform: resolve according to material mode
 -> mixed resident: enter 8^3 brick
 -> missing: fall back to coarser resident page and emit request
 -> local brick solve
 -> shade
```

Local solve can differ by material/data:
- continuous SDF sphere trace / root solve for smooth matter
- discrete DDA for intentionally blocky material
- volumetric integration for density data

Do not force every voxel payload to one surface semantics.

### LOD

Use Fox's existing projected pixel-footprint logic everywhere.

- primary geometry: finest useful sample width
- shadow/AO/GI: coarser ray-cone/contribution footprint
- collision: body-scale/simulation LOD, independent of camera distance

Rendering LOD and simulation LOD are separate decisions.

### Render-driven residency

When a ray wants a missing fine page:

1. render a resident coarser ancestor now
2. append PageKey + importance to GPU request list
3. scan/compact/deduplicate
4. async read compact list to CPU/WASM
5. satisfy from GPU procedural generation, OPFS, network, or asset store
6. publish page-table entry after payload is ready

The frame never waits for CPU/storage/network.

This follows GigaVoxels/Aokana and is essential for Atomontage-class progressive behavior.

### Browser persistence

Use OPFS from a Worker as a local page cache.

Tiers:
- hot GPU physical brick pool
- warm compressed WASM/JS memory
- cold OPFS
- optional remote backing

Persist authoritative source/edit data; rebuild AADF/lighting/physics caches unless profiling proves a cache worth storing.

### Simulation

No single solver should own all matter.

**Rigid/destructible solids**
- sparse occupancy/material bricks
- connected-component/island extraction after structural edits
- derive mass/inertia from voxels
- simulate islands as rigid bodies
- split only when connectivity changes

**Cheap granular / smoke / gameplay fluid**
- GPU cellular rules on active brick lists
- fixed simulation tick
- neighbor halos

**Clay / soft matter**
- XPBD/PBD particles or constraints
- SDF collisions against resident bricks
- regenerate/advect surface SDF where needed

**High-fidelity sand/snow/elastic/fluid**
- MLS-MPM as an advanced path
- sparse active grid, page/bin particles with Fox scan/compact primitives

Static scenery should have zero simulation work per frame.

## WebGPU constraints

Target baseline WebGPU rather than desktop API luxuries:

- storage-buffer binding baseline around 128 MiB
- maximum buffer baseline around 256 MiB
- limited storage buffer bindings
- no portable hardware ray-tracing API
- no portable sparse-residency texture API
- feature-dependent f16/subgroups

Therefore:
- software virtual memory/page tables
- bounded buffer pools
- packed u32 portable core
- optional f16 path
- optional subgroup ballot/scan fast path
- workgroup scan fallback
- indirect dispatch for GPU-generated workloads

## Suggested frame schedule

```
input intent upload
navigation compute (GPU camera authority)

edit/dirty collection
page generation budget
directional metadata rebuild budget
active simulation passes

primary voxel/field trace
lighting/shadow/AO
temporal resolve/upscale
present

request compact/dedup
occasional async request/telemetry readback
```

CPU camera readback must never be required for rendered motion.

## Implementation phases

### Phase 0: lock analytic baseline
Record current field FPS, iteration histograms, screenshots, memory and repeatable camera paths.

### Phase 1: one sparse pool, no streaming
- one 64^3 virtual page table
- bounded 8^3 brick pool
- field-driven voxelizer
- empty/uniform/mixed states
- basic hierarchical DDA
- local SDF trace
- analytic-vs-voxel split-screen/debug compare

### Phase 2: traversal experiment
Implement both:
- occupancy pyramid
- NAADF-style directional skipping

Benchmark on M3 WebGPU. Keep the actual winner.

### Phase 3: cascades
- multiple toroidal LOD page tables
- pixel-footprint LOD
- coarse fallback
- rebased coordinates
- GPU generation budget

### Phase 4: virtual residency
- missing-page request list
- GPU compact/dedup
- async fulfillment
- OPFS cache
- provider abstraction: procedural/stored/network/imported

### Phase 5: editing
- semantic edit log
- dirty AABB -> pages
- narrow-band neighbor invalidation
- payload + traversal-cache rebuild
- persistent voxel deltas where replay is insufficient

### Phase 6: simulation
- active-brick CA proof first
- XPBD/PBD + SDF collision
- rigid island extraction
- MLS-MPM only when a target material justifies it

### Phase 7: advanced lighting
- coarse secondary LOD
- temporal GI
- reservoir/spatial reuse
- radiance cache experiments

## Architecture experiments

1. 4^3 vs 8^3 traversal cells
2. 8-bit vs f16 SDF
3. packed buffer vs sampled 3D SDF atlas
4. AADF vs occupancy mip pyramid
5. 8^3 vs alternative payload brick size
6. page-table hash vs toroidal dense table
7. screen-local ray compaction vs no wavefront
8. beam prepass vs direct traversal
9. contour/residual surface encoding for smooth hard surfaces
10. tight per-brick surface bounds

## Hard recommendation

Build the next Fox spatial system as:

> **A virtualized, cascaded sparse SDF/material brick cache with an NAADF-like shallow directional traversal hierarchy, generated and maintained by Fox's GPU scan/compact pipeline.**

That is better aligned with Fox than cloning any one existing engine.

It combines:
- Atomontage-class progressive microdetail as product target
- Brixelizer-class sparse SDF bricks/cascades
- NAADF-class editable traversal
- Claybook-class field LOD and SDF simulation
- Teardown-class mutable chunk semantics
- Aokana/GigaVoxels-class bounded residency
- old Fox's own strongest GPU primitives

## Primary references

- NAADF 2026: https://www.cg.tuwien.ac.at/research/publications/2026/ulschmid-2026-naadf/
- NAADF implementation: https://github.com/cg-tuwien/NAADF
- AMD FidelityFX Brixelizer: https://gpuopen.com/manuals/fidelityfx_sdk/techniques/brixelizer/
- Atomontage / Virtual Matter: https://www.atomontage.com/
- Aokana 2025: https://doi.org/10.1145/3728299
- Efficient Sparse Voxel Octrees: https://research.nvidia.com/publication/2010-02_efficient-sparse-voxel-octrees
- Sparse Brick Set: https://jcgt.org/published/0011/03/03/
- Tight SDF brick bounds: https://research.nvidia.com/publication/2023-05_tight-bounding-boxes-voxels-and-bricks-signed-distance-field-ray-tracer
- SVRaster 2025: https://research.nvidia.com/labs/twn/publication/cvpr_2025_svraster/
- GPU-driven SDF brick construction: https://jamiebuttenshaw.com/projects/signed-distance-fields/
- voxelG WGSL: https://github.com/mstampfli/voxelG


## Fox-specific conservative voxelization bound

The current recursive Fox field is unusually well suited to hierarchical voxelization because its spatial Lipschitz constant can be bounded analytically.

For one iteration:

```
p' = abs(p * R) * s - t
```

where `R` is the axis-angle rotation matrix and `s` is the fractal scale.

- `R` is orthonormal, so its Euclidean operator norm is 1.
- componentwise `abs()` is non-expansive.
- translation does not change a Lipschitz constant.
- multiplication by `s` contributes `|s|`.

After 32 iterations, the recursive map has Lipschitz constant at most `|s|^32`.

The scalar field uses the signed implicit value `max(x,y,z)`, which is 1-Lipschitz in Euclidean distance, and for N iterations multiplies by `|s|^-(N+1)`. Therefore:

```
L_field <= |s|^N * |s|^-(N+1) = 1 / |s|
```

For any point `p` and any point `q` on the zero set:

```
|field(p)| <= L_field * |p-q|
```

so the true distance to the zero set is bounded below by:

```
distance_to_surface(p) >= |field(p)| / L_field
                       >= |field(p)| * |s|
```

For the current scale `s=1.54`, `L<=0.64935064935`.

This gives Fox a rigorous cell rejection test. For a cubic candidate cell of edge `h` centered at `c`, with half diagonal

```
r = sqrt(3) * h / 2
```

the cell cannot contain the zero surface when:

```
abs(field(c)) * abs(scale) > r + safety_margin
```

This bound should be a **separate field contract** from the user-facing render march multiplier. The render multiplier may be deliberately aggressive for appearance/performance; voxelization must use the analytic lower bound.

Recommended extension to `FieldSample`:

```
FieldSample {
    value        // field / implicit value
    renderStep   // tunable marcher step
    lowerBound   // conservative distance-to-zero lower bound
    material
    flags
}
```

For the current fractal:

```
lowerBound = abs(value) * abs(fractalScale)
```

Future field operators must propagate `lowerBound` conservatively. This makes hierarchical page refinement safe and testable rather than relying on a heuristic DE.



## Precision and world rebasing

Microvoxel worlds cannot use one global f32 coordinate frame.

For IEEE f32, measured ULP size at representative metric coordinates:

```
1 m       0.000119 mm
10 m      0.000954 mm
100 m     0.00763 mm
1 km      0.0610 mm
10 km     0.9766 mm
33.554 km 3.906 mm
```

At a 0.125 mm finest microvoxel:
- 1 km leaves only about two representable f32 steps per microvoxel.
- 10 km cannot represent individual microvoxels at all.

Therefore:
- persistent world position = integer PageKey + local coordinate
- GPU camera and active simulation operate in a rebased local frame
- page-table coordinates are integers
- world origin shifts by whole page/cascade units
- rendering never reconstructs huge absolute f32 coordinates unless only coarse precision is required
- CPU/WASM can retain wider absolute coordinates for persistence/network/storage

The finest cascade can therefore retain sub-millimeter precision no matter where it is in a kilometer-scale world.

## Brick-boundary sampling rule

Do not commit prematurely to duplicated halos.

For the portable buffer-backed prototype:
- store 8^3 local SDF samples per physical brick
- resolve cross-brick interpolation with explicit neighbor-page lookup at boundaries
- keep occupancy/material cells separately addressable

Why:
- an 8^3 value brick is 512 samples
- a 9^3 corner-value brick is 729 samples (+42.4%)
- a 10^3 one-sample halo around an 8^3 interior is 1000 samples (+95.3%)
- duplicated borders make edits/rebuilds harder because multiple physical bricks must agree on shared values

Sparse Brick Set duplicates boundary values because its 2D-texture gather path benefits from it; OpenVDB-style bricks need not. Fox should benchmark a halo/atlas fast path later, especially if hardware trilinear sampling wins decisively.



## Portable WebGPU execution details

An 8^3 brick contains 512 samples, but baseline WebGPU guarantees only 256 invocations/workgroup and 16 KiB workgroup storage.

Portable brick kernel:

```
@compute @workgroup_size(256)
brickKernel(localIndex)
{
    sample 2*localIndex
    sample 2*localIndex+1
}
```

Advantages:
- one workgroup owns one brick
- 512-byte R8 SDF brick fits trivially in workgroup memory
- 512-byte material payload and a 64-byte occupancy mask also fit
- local reductions/min/max/material-uniform tests remain cheap
- 256-thread scans are a natural portable primitive
- subgroup operations can replace parts of the scan when the adapter exposes them

Do not require a 512-thread workgroup.

WebGPU baseline constraints to design around:
- 128 MiB maximum storage-buffer binding size
- 256 MiB maximum buffer size
- 8 storage-buffer bindings/shader stage
- 256 compute invocations/workgroup
- 16 KiB workgroup storage
- indirect compute dispatch is available through a 12-byte GPU-produced dispatch record

Therefore avoid a single monolithic world buffer.

### Suggested hot/cold buffer split

Hot buffers, read by nearly every ray:
- cascade/page descriptors
- occupancy/state metadata
- traversal hierarchy / AADF skip metadata
- physical-brick indirection
- material-uniform flags

Cold buffers, touched only after a mixed/resident page hit:
- SDF brick payload
- nonuniform material payload
- contour/residual payload
- simulation payloads

This separation matters more than minimizing total byte count: primary rays should spend most traversal bandwidth on compact hot metadata.

### Phase-1 concrete low-tier layout

Start deliberately small and portable:

```
VirtualPage[64^3]        262,144 * 4 B       = 1 MiB
BrickCount               32,768              = 32^3 physical bricks
Sdf8                      32,768 * 512 B       = 16 MiB
Occupancy512              32,768 * 64 B        = 2 MiB
MaterialUniform           in page descriptor
Material8Mixed            sparse/optional pool
ReverseBrickMap           32,768 * 4 B         = 128 KiB
BrickGeneration           packed with mapping
Free/dirty/request lists  budgeted append/compact buffers
```

The simplest 32-bit virtual page descriptor can begin as:

```
bits  0..15   payload index / uniform material payload
bits 16..17   state: empty / uniform / mixed / missing
bits 18..25   generation/epoch
bits 26..31   flags
```

This is intentionally not final. Traversal skip metadata should probably be a separate hot structure rather than consuming the page entry.

With only 32,768 physical bricks, a 16-bit payload slot is sufficient and leaves headroom for later tier growth.

### Material allocation

Do not mirror a full 512-byte material array for every SDF brick.

Three cases:
1. empty: no physical brick, no material payload
2. uniform: material ID lives directly in virtual page entry
3. mixed: allocate a material8 brick from a separate pool

This allows geometry-heavy single-material worlds to avoid doubling SDF memory.

The same rule generalizes to simulation channels: allocate only when page flags indicate that channel exists.

### Residency bookkeeping

Maintain:
- virtual page -> physical brick
- physical brick -> virtual PageKey or cascade/page coordinate
- physical brick generation
- free brick stack/list
- dirty page list
- request list
- last-use / residency score if replacement needs LRU-like behavior

Publish order for a newly generated/streamed brick:

```
allocate physical slot
 -> fill payload
 -> build local metadata
 -> memory/order barrier through pass scheduling
 -> publish page descriptor last
```

A ray must never see a page descriptor pointing to an incompletely initialized payload.

Eviction reverses this:
- mark virtual entry missing/coarse-only
- only then recycle physical payload slot in a later pass/frame

Generation tags protect against stale toroidal page entries.

## Traversal bake-off

Do not lock Fox to one acceleration structure before measuring the M3/WebGPU implementation.

Use one identical page/brick dataset and implement four swappable traversal backends:

### A. MultiDDA baseline
Two-level DDA:
- virtual 8^3-brick grid traversal
- voxel/local SDF solve inside hit brick

This is the "too simple to fail" baseline and VoxelRT shows surprisingly strong coherent-primary-ray performance.

### B. 4^3 occupancy brickmap
Use 64-bit-equivalent masks represented as two u32 words.
Hierarchical bit tests give 4^3 / 2^3 / 1^3 skipping with compact metadata.

### C. wide 4^3 tree
Tree64-style wide nodes.
Best candidate when far/static chunks need hierarchy and LOD beyond a bounded local grid.

### D. NAADF
Same shallow 4^3 grouping plus six directional skip values.
Expected to be especially strong for complex empty-space traversal and editable scenes.

Measure separately:
- coherent primary rays
- shadow rays
- AO rays
- diffuse/secondary rays
- grazing fractal rays
- dense foliage/noisy geometry
- edit/rebuild cost
- memory bandwidth
- total frame cost, not only Mrays/s

Do not assume the fastest primary-ray traversal is the fastest GI traversal.

## Asynchronous page lifecycle

Render-driven request flow:

```
trace missing page
 -> use coarser fallback this frame
 -> append {PageKey, desiredLod, importance}
 -> GPU sort/dedup or hash-dedup
 -> compact
 -> copy only compact request header/list to staging
 -> async worker/CPU receives it later
 -> source provider resolves:
       procedural GPU generation
       OPFS cache
       network
       imported asset
 -> upload/generate payload
 -> publish residency
```

OPFS is appropriate for the cold local tier because it provides optimized in-place byte access and synchronous access handles inside a Dedicated Worker. The main/render thread must never wait on it.

A page provider should therefore have a source-independent interface:

```
request(PageKey) -> pending
provide(PageKey, compressed/raw payload)
invalidate(PageKey)
```

The renderer does not know whether a brick was procedurally generated, read locally, or streamed remotely.

## Authoritative vs derived state

Persistent/authoritative:
- procedural field parameters / source assets
- semantic edits and destruction commands
- irreducible voxel deltas
- material definitions
- simulation checkpoint if needed

Derived/rebuildable:
- SDF brick cache when source can regenerate it
- occupancy acceleration
- NAADF/Tree metadata
- lighting/radiance cache
- screen-space histories
- collision acceleration
- render meshes

This keeps save/network formats independent of whichever traversal backend wins the bake-off.


## Surface reconstruction is separate from world storage

A microvoxel world must not imply rendering literal micro-cubes.

The same resident brick can expose different final render semantics:

- **smooth SDF surface** — trilinear field reconstruction + root solve; default for continuous matter and the current Fox fractal
- **discrete cell surface** — DDA/grid faces for intentionally blocky material
- **contour/residual surface** — optional subvoxel feature data for hard surfaces
- **fleck/splat surface** — screen-adaptive particles/surfels for painterly/scanned/radiance content
- **derived mesh/raster surface** — optional generated geometry when a particular scene benefits from rasterization

The world model remains bricks/pages/material/simulation state. Render representations are derived views.

This is important because high-quality voxel systems repeatedly separate underlying volume from final appearance:
- Media Molecule's Dreams ultimately uses screen-adaptive flecks/surface hulls rather than displaying voxel cubes
- SDF systems reconstruct smooth zero surfaces
- SVRaster uses adaptive radiance voxels with a raster path
- scan engines select screen-relevant samples rather than drawing every source point

Fox can therefore preserve microvoxel interaction while selecting the cheapest/cleanest representation at projected pixel scale.

## Point-cloud / scan special case

Nuclideon's Unlimited Detail is a useful boundary case: for immutable scan/point data it builds a spatial search/index and retrieves only screen-relevant points, with performance fundamentally tied to display demand rather than total source size.

Fox should borrow the demand-driven principle, not the CPU-only renderer:
- full source resolution remains cold/persistent
- the view requests only useful projected detail
- screen resolution bounds what can contribute visibly
- GPU-resident bricks/splats represent only the current working set

For simulation/editable matter, point-only storage is insufficient because collision, neighborhood, material and volumetric state require spatial cells. Thus scan input should feed the same virtual page system, while retaining an optional point/splat rendering path.



## Integration path into current browser Fox

Avoid a flag-day renderer rewrite.

Current `field.wgsl` already has the right seam:
- `mapScene(p) -> FieldSample`
- `traceRay(...)`
- `pixelFootprint(distance)`
- shared shading after `TraceHit`

### Step 1: strengthen FieldSample contract

Change from:

```
FieldSample {
    distance
    step
    material
    flags
}
```

to a representation that distinguishes:
- implicit field value
- tunable rendering step
- rigorous conservative lower bound
- material
- semantic flags (signed/unsigned, analytic/voxel, etc.)

Do this before voxel allocation so both analytic and voxel paths share semantics.

### Step 2: add voxelization as a sidecar compute system

New systems run before field render only when work exists:

```
voxelSeed
voxelClassify
voxelScan
voxelCompact
voxelMaterialize
```

Keep the existing analytic renderer unchanged initially.

The first generated dataset can be a fixed local 64^3 virtual page volume around the current fractal with a deliberately small brick pool.

### Step 3: add an independent voxel trace function

```
traceAnalytic(...)
traceVoxel(...)
```

Debug modes:
- analytic only
- voxel only
- split screen
- false-color disagreement
- depth error
- normal angle error
- material mismatch
- traversal iteration heatmaps for both

This should reuse the march-difficulty visualization already added to Fox.

### Step 4: conservative validation

For generated pages:
- random rays compare analytic and voxel hits
- candidate cells rejected by `lowerBound` receive random/adversarial interior samples in tests
- surface pages test neighboring pages to catch cracks
- LOD transition tests inspect depth/normal continuity

Do not enable voxel rendering as default until the conservative rejection corpus passes.

### Step 5: make traversal backend pluggable

A page/brick source API should be independent of traversal:

```
lookupPage(pageCoord, lod)
sampleBrick(brickId, localPosition)
requestPage(pageCoord, lod, importance)
```

Then MultiDDA, brickmap, Tree64 and NAADF consume the same data.

### Step 6: move camera authority GPU-side before render-driven streaming

This is already needed for smooth collision.

Persistent GPU NavigationState should become the position used by:
- voxel cascade origin
- primary renderer
- picker
- shadows/AO
- collision

The CPU gets occasional lagged telemetry only.

That prevents a future streaming/page system from being tied to CPU readback latency.

### Step 7: replace analytic evaluation only where resident

Long-term hybrid trace:

```
if useful resident voxel data exists:
    trace voxel cache
else:
    trace coarser voxel cache or analytic field
    emit refinement request
```

For procedural Fox content, analytic fallback means a missing page need not produce a visual hole. It can merely be slower until materialized.

This is an unusual advantage over scan-only voxel engines.



## Distance encoding and signedness

Default resident distance should be **quantized per brick/LOD**, not stored as raw world-space f32.

### Default geometry tier: 8-bit narrow-band

A useful starting encoding is a signed normalized band of roughly +/-4 voxel widths.

256 levels across 8 voxel widths gives:

```
8 / 255 = 0.03137 voxel per quantization step
```

roughly 1/32 voxel.

At a 0.125 mm microvoxel, one quantization step is about 0.00392 mm, below screen-relevant precision in most circumstances.

Use brick/LOD scale to decode to world units.

### High-quality tier

Allow selected bricks/materials to request:
- f16
- wider/narrower quantization band
- optional residual/contour payload

Candidate triggers:
- repeated analytic-vs-voxel error
- grazing surfaces
- thin features
- high curvature
- collision-critical page
- user-pinned quality
- source scan accuracy

This makes quality adaptive rather than forcing the whole resident pool to f16.

### Signed vs unsigned source fields

Do not assume every `mapScene` source is a signed SDF.

Current Fox fractal is effectively unsigned around the default threshold.

Brick semantic flags should distinguish:
- signed distance
- unsigned distance + occupancy/side metadata
- density/volume
- discrete occupancy

For a signed source, store signed narrow-band directly.

For unsigned source:
- store unsigned distance
- store occupancy/surface-side information separately when needed
- orient normals using local field gradient / side information
- collision uses explicit material/occupancy semantics rather than relying on negative values

A future composited scene can contain both signed and unsigned providers as long as the FieldSample flags and voxelizer understand the distinction.

### Conservative distance is separate again

Quantized render distance and conservative empty-cell lower bound are not the same channel.

- `lowerBound`: used while constructing/classifying pages, can often remain procedural/analytic
- quantized brick SDF/UDF: used for resident local reconstruction/traversal
- occupancy/material: authoritative discrete state when the material demands it

This prevents quantization error from invalidating hierarchical culling guarantees.


## LOD coherence and missing-data behavior

A virtual voxel renderer must never suspend a ray waiting for residency.

Resolution fallback order:

```
desired fine brick
 -> finest coarser resident brick
 -> still coarser resident page
 -> analytic/source fallback when available
```

At the same time, append a refinement request.

This means camera motion remains interactive even when the cache is cold.

### Cascade coherence

Brixelizer-style coarse-to-fine traversal assumes different LOD cascades describe coherent geometry.

For procedural Fox this can be enforced because all LODs are generated from the same `mapScene` source and edit history.

Rules:
- coarser LOD is generated from the same authoritative source, not downsampled independently in a way that moves topology arbitrarily
- edit invalidation propagates to all affected levels
- page publication happens only after the new level is internally consistent
- during rebuild, continue using previous/coarser resident data
- optionally cross-fade shading/detail, but do not blend geometric hit depth across incompatible topology blindly

### Request throttling

Avoid one unbounded missing-page append for every missing level encountered by every ray.

Initial rule:
- at most one highest-priority refinement request per primary ray
- shadow/AO/secondary rays request only if page is already near-visible or has accumulated demand
- GPU deduplication before CPU/WASM readback
- apply a fixed per-frame page-generation/upload budget

This turns camera movement into stable progressive refinement instead of cache thrash.

### Residency importance

Suggested priority score combines:
- projected screen error
- number of requesting rays / screen coverage
- primary vs secondary use
- collision/simulation need
- age/starvation
- distance from active focus
- whether a usable coarser fallback exists

Collision/simulation pages can outrank invisible rendering pages because correctness matters more than visual refinement.



## Conservative field algebra

The new conservative culling channel must compose safely through `mapScene`.

Interpret `lowerBound` as:

> a guaranteed lower bound on Euclidean distance from the sample point to any zero-surface boundary represented by this FieldSample.

For hard Boolean CSG on operands A/B, the composite boundary is a subset of the union of operand boundaries. Therefore a safe propagation rule is:

```
union:         lowerBound = min(A.lowerBound, B.lowerBound)
intersection:  lowerBound = min(A.lowerBound, B.lowerBound)
subtraction:   lowerBound = min(A.lowerBound, B.lowerBound)
```

This may be less aggressive than a specialized bound, but it remains safe.

For transforms:
- rigid rotation/translation: unchanged
- uniform scale `s`: multiply spatial lowerBound by `abs(s)` according to the transform convention
- nonuniform transform: use the minimum singular scale for a conservative spatial bound
- repetition/warp/noise: operator must provide its own bound or invalidate conservative skipping

For smooth blends, deformation, displacement, or any operator whose zero surface may appear away from an operand's original boundary:
- provide a proved operator-specific bound, **or**
- set `lowerBound=0` for the affected sample/region

Zero means "cannot prove empty", not "distance is zero."

That gives Fox an important safety invariant:

```
renderStep may be heuristic/aggressive
lowerBound may be pessimistic
but lowerBound must never overestimate true distance to a represented surface
```

Voxel refinement can then optimize around proof quality without risking missing geometry.

A later version may carry a Lipschitz bound/inverse-Lipschitz factor directly for operators where computing `abs(value)/L` is cheaper or tighter.
