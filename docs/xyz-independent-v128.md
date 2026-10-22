# Fox v128   Independent Camera XYZ Surface Source

## Symptoms observed (v127)

- ~53k XYZ cells captured, but **zero sparse bricks** if neither conventional
  distance-field nor Gaussian optical voxel source was enabled.
- With another voxel source enabled first, large/shifted-looking brick
  allocations appeared.
- XYZ capture was dependent on the depth buffer of the *existing* voxel render.

## Root causes and changes

1. **Page allocation used only center distance.** The sparse builder rejected
   pages traversed by the thin XYZ surface unless a sample at the *page
   center* happened to lie close to the signed-distance shell. The
   `voxelizeMain` classification now treats `splatPageSupported(pageCoord)`
   as sufficient reason to allocate a page. The absence of support still
   preserves the analytic-field fallback instead of allocating empty pages.
2. **Shared mutable source.** XYZ reconstruction previously wrote directly to
   `splatSystem.voxelBuffer` (the Gaussian optical-depth source). Loading,
   resetting, or regenerating conventional voxels could wipe XYZ samples,
   while their state flag remained active. XYZ now keeps its own persistent
   `XYZ Capture / Independent Distance Source` buffer (128³ ordered-float
   samples + source flag + 16³ support bits). Each capture rebuilds that
   independent buffer; a separate `xyzComposeMain` GPU pass unions it with
   the conventional Gaussian source before the existing sparse-brick build.
   The encoder and renderer use the usual shared brick cache, but ownership
   of the captured geometry is independent.
3. **Occlusion dependency.** The XYZ capture fragment shader ignored splats
   hidden behind an existing voxel render, changing the camera's XYZ scan
   depending on previously loaded voxel sources. XYZ capture now ignores
   field/voxel depth occlusion; normal Gaussian rendering still respects it.
   A single camera view still does not see behind the Gaussian splats
   themselves.

The XYZ capture remains camera-specific, with one view replacing the
previous XYZ capture. No invented interior or independent conventional
Gaussian voxelization is required.

## Verification

`node --test web/tests/*.mjs`

Static and mocked GPU-pipeline tests cover source-buffer independence,
composite pass binding, page-support allocation, capture depth independence,
and prior camera/voxel behavior. **These tests do not replace real WebGPU
shader validation and visual verification in Chrome.**

Expected behavior: leave Data !’ Distance Field and Data !’ Gaussian Splat
unchecked, leave Rendering !’ Voxels checked. With Gaussian rendering enabled,
capture one view; afterward disable Gaussian rendering to inspect the XYZ
surface alone. XYZ status reports actual allocated sparse bricks.
