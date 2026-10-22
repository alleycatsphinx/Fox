# FOX GPU Memory Inspector (development v195)

This is the first **inspectable GPU resource atlas**, built independently of
Οὐροβόρος V2. It is available through the **GPU MEMORY** button in the
top-right corner. It is an opt-in diagnostic, not an additional simulation pass.

## Interaction

- Resource selector: initially particles, 24-neighbor array, agent RGB, voxel
  pages, distance bricks, adaptive node and brick pools, field color and depth.
- **Fit**, **+**, **−**, mouse wheel and pointer dragging navigate from an
  entire allocation down to one element. For a 2D texture the atlas tracks a
  rectangular subview; for buffers it tracks a byte range.
- **Capture** reads a snapshot; **Live** requests one about every 1.2 seconds
  while the browser tab is visible and the prior readback has completed.
- **Bytes / U32 / Float / Δ Changed** select the color mapping. Click to
  inspect an actual sampled address, little-endian 32-bit data and numeric
  representations. Delta comparison is between captured slices with matching
  sample layouts.
- Particle state offers an **XY / XZ / YZ** plot, colored by memory order.
  Neighbor samples show linked/sentinel counts, changed fraction and mean
  neighbor-index distance, to help evaluate convergence versus memory locality.
- Capture information includes FOX simulation frame number and frame delta.

## GPU readback limits

No arbitrary VRAM address access exists in WebGPU. The registry explicitly
identifies owned resources and requires `COPY_SRC` usage at creation. It does
not attempt to bypass unavailable resources or infer their contents.

The inspector issues bounded `copyBufferToBuffer` or
`copyTextureToBuffer` commands to transient MAP_READ staging buffers. It uses
`mapAsync` without waiting for the simulation or renderer on the CPU. When
zoomed out, buffers sample at most 512 records. When a buffer window is
16 KiB or less, the selected window is copied contiguously and can be inspected
exactly. Texture overviews copy at most 64 selected image rows with proper
256-byte row alignment, covering up to 8,192 pixels per row. A zoomed-in
texture view of at most 64 rows (and at most 8,192 pixels wide) is copied
exactly. Non-sampled regions are **not** assumed to be known.

For extremely large textures, the first version's readback width budget does
not represent every source column in an overview. The next iteration should
use a GPU reduction/resolve kernel to construct a truly uniform, hierarchical
2D min/max/mean/variance overview before CPU readback, preserving exact detail
as the user zooms in. Such a pyramid would also support 3D brick projections
and correlation maps.

## Composite and deferred passes

The first explicit output registrations are **Field Color** and **Field
Depth**. More passes can register their storage textures using:

```js
inspector.registerTexture("gbuffer-normals", normalTexture, {
  name: "Deferred / G-buffer Normals",
  width: renderWidth, height: renderHeight, format: "rgba8unorm",
  writer: "geometry-normal pass"
});
```

Pass owners must create diagnostic targets with `GPUTextureUsage.COPY_SRC`
or register a readback-compatible conversion resource. When a target is
recreated after resize, re-register the same identity, and the inspector will
invalidate the old captured frame. This is a registration model; it is not yet
an automatic registry of every allocation nor does it track all writer events.

## Verification status

Unit tests and mocked device readbacks have been run against the inspector
module. A live WebGPU validation inside the dedicated FOX Chrome environment
has **not** yet been performed because the FOX development authorization
was pending during this work. Do not deploy to production without checking
WebGPU validation errors, texture row alignment, frame rates, and render output.
