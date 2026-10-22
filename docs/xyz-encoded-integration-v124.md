# Fox v124   XYZ capture now publishes into encoded voxels

The XYZ capture formerly wrote a separate 128³ occupancy buffer that was only
used for diagnostic counters. **Capture current view** now also publishes that
geometry into Fox's normal encoded voxel field.

Pipeline:

1. Render Gaussian fragment XYZ into a weighted `rgba16float` target.
2. Quantize to the Gaussian source's 128³ lattice (N"1 intervals).
3. Mark unique XYZ cells with atomic occupancy bits and report counts.
4. After GPU readback, reconstruct a narrow zero-crossing signed-distance
   shell around occupied cells (one-cell neighborhood).
5. Union its signed-distance samples with the existing Gaussian SDF source,
   mark the associated 16³ support pages and set the source-enabled flag.
6. Request the existing sparse-brick rebuild; this automatically enables
   **voxel preview** (full view, not split comparison).

The capture merge is encoded in an isolated `Fox XYZ Encoded Merge` GPU
command buffer. The ordinary `Fox Frame` is not invalidated if that
experimental conversion fails GPU validation. This source is shared with
voxel rendering/traversal and obstacle consumers.

The status now proceeds through *queued for encoded voxels*, *publishing to
encoded bricks*, and *added to encoded bricks*. Hide the visible Gaussian
splats after capture if you want to see only the reconstructed encoded
surface, since the original splats can visually cover the voxels.

**Clear XYZ occupancy** clears the XYZ source and restores the prior Gaussian
optical-depth source before re-encoding surviving geometry. **Clear Encoding**
clears the encoded brick set as well. Another capture currently **replaces**
the previous XYZ capture (a deliberate single-view behavior). Multiview
accumulation, free-space validation and gap infilling are future work.

The synthesized signed-distance field describes thin surface voxels, not a
solid interior. XYZ coverage is not sufficient evidence to infer unseen
interiors. It is integrated with the existing SDF source and evaluated by
the same sparse-brick allocator, unlike the earlier diagnostic-only bitset.

Verification: `node --test web/tests/xyz-merge.mjs` and
`node --test web/tests/*.mjs`. Browser WebGPU validation remains required
for a true end-to-end proof on the hardware.
