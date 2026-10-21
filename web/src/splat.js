import { GAUSSIAN_ENCODING_DIM } from "./encoding.js?v=20261020-194";
const SPLAT_RECORD_BYTES = 32;
const GPU_RECORD_FLOATS = 16;
const GPU_RECORD_BYTES = GPU_RECORD_FLOATS * 4;
const PROJECTED_RECORD_BYTES = 4 * 16;
const UNIFORM_BYTES = 11 * 16;
const VOXEL_DIM = GAUSSIAN_ENCODING_DIM;
const VOXEL_COUNT = VOXEL_DIM ** 3;

function normalizeQuaternion(q) {
  const length = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!Number.isFinite(length) || length < 1e-8) {
    return [0, 0, 0, 1];
  }
  return q.map((v) => v / length);
}

const SH_C0 = 0.28209479177387814;
const SH_REST_FLOATS = 45;
const SH_PACKED_U32_PER_SPLAT = 23;

const float32Scratch = new Float32Array(1);
const uint32Scratch = new Uint32Array(float32Scratch.buffer);
function float32ToFloat16Bits(value) {
  float32Scratch[0] = value;
  const bits = uint32Scratch[0];
  const sign = (bits >>> 16) & 0x8000;
  let exponent = (bits >>> 23) & 0xff;
  let mantissa = bits & 0x7fffff;

  if (exponent === 0xff) {
    return sign | (mantissa ? 0x7e00 : 0x7c00);
  }

  exponent = exponent - 127 + 15;
  if (exponent >= 0x1f) return sign | 0x7c00;
  if (exponent <= 0) {
    if (exponent < -10) return sign;
    mantissa = (mantissa | 0x800000) >>> (1 - exponent);
    if (mantissa & 0x1000) mantissa += 0x2000;
    return sign | (mantissa >>> 13);
  }

  if (mantissa & 0x1000) {
    mantissa += 0x2000;
    if (mantissa & 0x800000) {
      mantissa = 0;
      exponent += 1;
      if (exponent >= 0x1f) return sign | 0x7c00;
    }
  }
  return sign | (exponent << 10) | (mantissa >>> 13);
}

function writePackedShHalf(target, splatIndex, coefficientIndex, channel, value) {
  const localHalf = coefficientIndex * 3 + channel;
  const wordIndex =
    splatIndex * SH_PACKED_U32_PER_SPLAT + (localHalf >>> 1);
  const half = float32ToFloat16Bits(value);
  if (localHalf & 1) {
    target[wordIndex] =
      (target[wordIndex] & 0x0000ffff) | ((half << 16) >>> 0);
  } else {
    target[wordIndex] = (target[wordIndex] & 0xffff0000) | half;
  }
}

function clamp01(v) {
  return Math.min(Math.max(v, 0), 1);
}

function sigmoid(v) {
  if (v >= 0) return 1 / (1 + Math.exp(-v));
  const e = Math.exp(v);
  return e / (1 + e);
}

function orderedFloatBits(value) {
  const f32 = new Float32Array([value]);
  const u32 = new Uint32Array(f32.buffer)[0];
  return value >= 0 ? (u32 ^ 0x80000000) >>> 0 : (~u32) >>> 0;
}

function rotateEulerPoint(p, r) {
  const cx = Math.cos(r[0]), sx = Math.sin(r[0]);
  const cy = Math.cos(r[1]), sy = Math.sin(r[1]);
  const cz = Math.cos(r[2]), sz = Math.sin(r[2]);
  const px = [
    p[0],
    cx * p[1] - sx * p[2],
    sx * p[1] + cx * p[2],
  ];
  const py = [
    cy * px[0] + sy * px[2],
    px[1],
    -sy * px[0] + cy * px[2],
  ];
  return [
    cz * py[0] - sz * py[1],
    sz * py[0] + cz * py[1],
    py[2],
  ];
}

function depthRangeForTransformedBounds(
  cameraPosition,
  cameraForward,
  boundsMin,
  boundsMax,
  translation,
  rotation,
  scale
) {
  let minDepth = Infinity;
  let maxDepth = -Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const source = [
      (mask & 1) ? boundsMax[0] : boundsMin[0],
      (mask & 2) ? boundsMax[1] : boundsMin[1],
      (mask & 4) ? boundsMax[2] : boundsMin[2],
    ];
    const scaled = source.map((value, axis) => value * scale[axis]);
    const rotated = rotateEulerPoint(scaled, rotation);
    const world = rotated.map((value, axis) => value + translation[axis]);
    const depth =
      (world[0] - cameraPosition[0]) * cameraForward[0] +
      (world[1] - cameraPosition[1]) * cameraForward[1] +
      (world[2] - cameraPosition[2]) * cameraForward[2];
    minDepth = Math.min(minDepth, depth);
    maxDepth = Math.max(maxDepth, depth);
  }
  const pad = Math.max((maxDepth - minDepth) * 0.05, 1e-4);
  return [minDepth - pad, maxDepth + pad];
}

const PLY_TYPES = Object.freeze({
  char: [1, "getInt8"],
  int8: [1, "getInt8"],
  uchar: [1, "getUint8"],
  uint8: [1, "getUint8"],
  short: [2, "getInt16"],
  int16: [2, "getInt16"],
  ushort: [2, "getUint16"],
  uint16: [2, "getUint16"],
  int: [4, "getInt32"],
  int32: [4, "getInt32"],
  uint: [4, "getUint32"],
  uint32: [4, "getUint32"],
  float: [4, "getFloat32"],
  float32: [4, "getFloat32"],
  double: [8, "getFloat64"],
  float64: [8, "getFloat64"],
});

function readPlyScalar(view, offset, property) {
  const [size, getter] = PLY_TYPES[property.type];
  return size === 1
    ? view[getter](offset)
    : view[getter](offset, true);
}

function parsePlyBuffer(buffer, options = {}) {
  const bytes = new Uint8Array(buffer);
  const headerProbeBytes = Math.min(bytes.byteLength, 1024 * 1024);
  const headerProbe = new TextDecoder("ascii").decode(
    bytes.subarray(0, headerProbeBytes)
  );
  if (!headerProbe.startsWith("ply")) {
    throw new Error("PLY header missing");
  }
  const endMarker = headerProbe.indexOf("end_header");
  if (endMarker < 0) {
    throw new Error("PLY header exceeds 1 MiB or is missing end_header");
  }
  const dataOffset = headerProbe.indexOf("\n", endMarker);
  if (dataOffset < 0) {
    throw new Error("PLY header is not newline terminated");
  }

  const header = headerProbe.slice(0, dataOffset + 1);
  const lines = header.split(/\r?\n/);
  const formatLine = lines.find((line) => line.startsWith("format "));
  if (!formatLine?.includes("binary_little_endian")) {
    throw new Error(
      "Unsupported PLY format: Fox currently expects binary_little_endian"
    );
  }

  let vertexCount = 0;
  let inVertex = false;
  let stride = 0;
  const properties = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("comment ") || line.startsWith("obj_info ")) {
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts[0] === "element") {
      inVertex = parts[1] === "vertex";
      if (inVertex) vertexCount = Number(parts[2]);
      continue;
    }
    if (!inVertex || parts[0] !== "property") continue;
    if (parts[1] === "list") {
      throw new Error("Unsupported PLY vertex list property");
    }
    const type = parts[1].toLowerCase();
    const layout = PLY_TYPES[type];
    if (!layout) throw new Error("Unsupported PLY scalar type: " + type);
    properties.push({ name: parts[2], type, offset: stride });
    stride += layout[0];
  }

  if (!Number.isInteger(vertexCount) || vertexCount < 0) {
    throw new Error("Invalid PLY vertex count");
  }
  if (!stride && vertexCount) {
    throw new Error("PLY vertex element has no scalar properties");
  }
  const payloadOffset = dataOffset + 1;
  const requiredBytes = payloadOffset + vertexCount * stride;
  if (requiredBytes > buffer.byteLength) {
    throw new Error(
      "Truncated PLY payload: need " + requiredBytes +
      " bytes, got " + buffer.byteLength
    );
  }

  const byName = new Map(properties.map((property) => [property.name, property]));
  const lumaMeta = options.lumaMeta ?? null;
  const lumaBounds = lumaMeta?.gaussians?.bounds ?? null;

  const quantizedGaussian =
    ["x", "scale_0", "rot_0"].every((name) => {
      const property = byName.get(name);
      return property &&
        ["ushort", "uint16", "uchar", "uint8"].includes(property.type);
    });
  if (quantizedGaussian && !lumaBounds) {
    throw new Error(
      "Quantized Gaussian PLY requires Luma gs_point_cloud_meta metadata"
    );
  }

  const required = [
    "x", "y", "z", "scale_0", "scale_1", "scale_2",
    "rot_0", "rot_1", "rot_2", "rot_3",
  ];
  for (const name of required) {
    if (!byName.has(name)) {
      throw new Error("PLY Gaussian property missing: " + name);
    }
  }

  const view = new DataView(buffer);
  const out = new Float32Array(vertexCount * GPU_RECORD_FLOATS);

  const lumaQuantization = (name, property) => {
    if (!lumaBounds || !property) return null;
    let minValues;
    let maxValues;
    let axis = 0;

    if (name === "x" || name === "y" || name === "z") {
      minValues = lumaBounds.xyz_min;
      maxValues = lumaBounds.xyz_max;
      axis = name === "x" ? 0 : name === "y" ? 1 : 2;
    } else {
      let match = /^f_dc_(\d+)$/.exec(name);
      if (match) {
        minValues = lumaBounds.f_dc_min;
        maxValues = lumaBounds.f_dc_max;
        axis = Number(match[1]);
      } else if (name === "opacity") {
        minValues = lumaBounds.opacity_min;
        maxValues = lumaBounds.opacity_max;
        axis = 0;
      } else {
        match = /^scale_(\d+)$/.exec(name);
        if (match) {
          minValues = lumaBounds.scale_min;
          maxValues = lumaBounds.scale_max;
          axis = Number(match[1]);
        } else {
          match = /^rot_(\d+)$/.exec(name);
          if (match) {
            minValues = lumaBounds.rotation_min;
            maxValues = lumaBounds.rotation_max;
            axis = Number(match[1]);
          } else {
            match = /^f_rest_(\d+)$/.exec(name);
            if (match) {
              minValues = lumaBounds.f_rest_min;
              maxValues = lumaBounds.f_rest_max;
              axis = Number(match[1]);
            }
          }
        }
      }
    }

    if (
      !Array.isArray(minValues) ||
      !Array.isArray(maxValues) ||
      !Number.isFinite(minValues[axis]) ||
      !Number.isFinite(maxValues[axis])
    ) {
      return null;
    }

    const codeMax =
      property.type === "ushort" || property.type === "uint16"
        ? 65535
        : property.type === "uchar" || property.type === "uint8"
          ? 255
          : null;
    if (!codeMax) return null;

    return {
      min: minValues[axis],
      max: maxValues[axis],
      codeMax,
    };
  };

  const value = (base, name, fallback = 0) => {
    const property = byName.get(name);
    if (!property) return fallback;
    const raw = readPlyScalar(view, base + property.offset, property);
    const quantization = lumaQuantization(name, property);
    if (!quantization) return raw;
    const t = raw / quantization.codeMax;
    return quantization.min +
      (quantization.max - quantization.min) * t;
  };
  const hasDc = ["f_dc_0", "f_dc_1", "f_dc_2"].every((name) => byName.has(name));
  const hasRgb = ["red", "green", "blue"].every((name) => byName.has(name));

  let restCount = 0;
  while (byName.has("f_rest_" + restCount) && restCount < SH_REST_FLOATS) {
    restCount++;
  }
  let shDegree =
    restCount >= 45 ? 3 :
    restCount >= 24 ? 2 :
    restCount >= 9 ? 1 : 0;
  let shCoefficientCount =
    shDegree === 3 ? 15 :
    shDegree === 2 ? 8 :
    shDegree === 1 ? 3 : 0;

  if (shDegree > 0) {
    const requiredRest = shCoefficientCount * 3;
    for (let index = 0; index < requiredRest; index++) {
      const name = "f_rest_" + index;
      const property = byName.get(name);
      const integerEncoded =
        property &&
        ["ushort", "uint16", "uchar", "uint8"].includes(property.type);
      if (!property || (integerEncoded && !lumaQuantization(name, property))) {
        shDegree = 0;
        shCoefficientCount = 0;
        break;
      }
    }
  }
  const shData = shDegree > 0
    ? new Uint32Array(vertexCount * SH_PACKED_U32_PER_SPLAT)
    : null;
  const colorValue = (base, name) => {
    const property = byName.get(name);
    if (!property) return 1;
    const v = readPlyScalar(view, base + property.offset, property);
    return property.type.includes("char") || property.type.includes("int8")
      ? clamp01(v / 255)
      : clamp01(v > 1 ? v / 255 : v);
  };

  for (let i = 0; i < vertexCount; i++) {
    const source = payloadOffset + i * stride;
    const target = i * GPU_RECORD_FLOATS;

    out[target + 0] = value(source, "x");
    out[target + 1] = value(source, "y");
    out[target + 2] = value(source, "z");
    out[target + 3] = byName.has("opacity")
      ? sigmoid(value(source, "opacity"))
      : byName.has("alpha")
        ? colorValue(source, "alpha")
        : 1;

    out[target + 4] = Math.max(Math.exp(Math.min(value(source, "scale_0"), 20)), 1e-6);
    out[target + 5] = Math.max(Math.exp(Math.min(value(source, "scale_1"), 20)), 1e-6);
    out[target + 6] = Math.max(Math.exp(Math.min(value(source, "scale_2"), 20)), 1e-6);
    out[target + 7] = 0;

    if (hasDc) {
      out[target + 8] = value(source, "f_dc_0");
      out[target + 9] = value(source, "f_dc_1");
      out[target + 10] = value(source, "f_dc_2");
      out[target + 11] = 1;
    } else if (hasRgb) {
      out[target + 8] = colorValue(source, "red");
      out[target + 9] = colorValue(source, "green");
      out[target + 10] = colorValue(source, "blue");
      out[target + 11] = 0;
    } else {
      out[target + 8] = 1;
      out[target + 9] = 1;
      out[target + 10] = 1;
      out[target + 11] = 0;
    }

    if (shData) {
      for (let coefficient = 0; coefficient < shCoefficientCount; coefficient++) {
        for (let channel = 0; channel < 3; channel++) {
          const sourceIndex = channel * shCoefficientCount + coefficient;
          writePackedShHalf(
            shData,
            i,
            coefficient,
            channel,
            value(source, "f_rest_" + sourceIndex)
          );
        }
      }
    }

    // Graphdeco/Luma PLY convention is rot_0=w, rot_1=x, rot_2=y, rot_3=z.
    const q = normalizeQuaternion([
      value(source, "rot_1"),
      value(source, "rot_2"),
      value(source, "rot_3"),
      value(source, "rot_0"),
    ]);
    out[target + 12] = q[0];
    out[target + 13] = q[1];
    out[target + 14] = q[2];
    out[target + 15] = q[3];
  }

  return {
    count: vertexCount,
    data: out,
    shData,
    shDegree,
    format: "ply",
  };
}

function computeCenterBounds(parsed) {
  if (!parsed.count) {
    return { ...parsed, boundsMin: [0, 0, 0], boundsMax: [0, 0, 0] };
  }
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < parsed.count; i++) {
    const offset = i * GPU_RECORD_FLOATS;
    for (let axis = 0; axis < 3; axis++) {
      const value = parsed.data[offset + axis];
      if (!Number.isFinite(value)) continue;
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value);
    }
  }
  for (let axis = 0; axis < 3; axis++) {
    if (!Number.isFinite(min[axis]) || !Number.isFinite(max[axis])) {
      min[axis] = 0;
      max[axis] = 0;
    }
  }
  return { ...parsed, boundsMin: min, boundsMax: max };
}

function zipEndOfCentralDirectory(view) {
  const minimum = 22;
  const maximumComment = 0xffff;
  const start = Math.max(0, view.byteLength - minimum - maximumComment);
  for (let offset = view.byteLength - minimum; offset >= start; offset--) {
    if (view.getUint32(offset, true) === 0x06054b50) return offset;
  }
  throw new Error("ZIP end-of-central-directory record missing");
}

function gaussianPlyZipScore(name) {
  const normalized = String(name ?? "").replace(/\\/g, "/").toLowerCase();
  const basename = normalized.split("/").pop() ?? normalized;
  if (basename === "gaussian_splatting_point_cloud.ply") return 100;
  if (basename === "gs_point_cloud.ply") return 95;
  if (basename === "point_cloud.ply") return 90;
  if (/gaussian|splat|point[_ -]?cloud/.test(basename)) return 80;
  return 10;
}

function zipCentralEntries(buffer) {
  const view = new DataView(buffer);
  const eocd = zipEndOfCentralDirectory(view);
  const diskNumber = view.getUint16(eocd + 4, true);
  const centralDisk = view.getUint16(eocd + 6, true);
  const entriesOnDisk = view.getUint16(eocd + 8, true);
  const entryCount = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);

  if (
    diskNumber !== 0 ||
    centralDisk !== 0 ||
    entriesOnDisk !== entryCount
  ) {
    throw new Error("multi-disk ZIP archives are not supported");
  }
  if (
    entryCount === 0xffff ||
    centralSize === 0xffffffff ||
    centralOffset === 0xffffffff
  ) {
    throw new Error("ZIP64 archives are not supported yet");
  }
  if (centralOffset + centralSize > buffer.byteLength) {
    throw new Error("ZIP central directory is truncated");
  }

  const decoder = new TextDecoder("utf-8");
  const entries = [];
  let offset = centralOffset;
  for (let index = 0; index < entryCount; index++) {
    if (
      offset + 46 > buffer.byteLength ||
      view.getUint32(offset, true) !== 0x02014b50
    ) {
      throw new Error("ZIP central directory entry is invalid");
    }
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > buffer.byteLength) {
      throw new Error("ZIP entry filename is truncated");
    }
    const name = decoder.decode(
      new Uint8Array(buffer, nameStart, nameLength)
    );
    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localOffset === 0xffffffff
    ) {
      throw new Error("ZIP64 entries are not supported yet");
    }
    entries.push({
      name,
      flags,
      method,
      compressedSize,
      uncompressedSize,
      localOffset,
    });
    offset = nameEnd + extraLength + commentLength;
  }
  return entries;
}

async function inflateZipEntry(buffer, entry) {
  if ((entry.flags & 1) !== 0) {
    throw new Error("encrypted ZIP entries are not supported");
  }
  const view = new DataView(buffer);
  const offset = entry.localOffset;
  if (
    offset + 30 > buffer.byteLength ||
    view.getUint32(offset, true) !== 0x04034b50
  ) {
    throw new Error("ZIP local file header is invalid: " + entry.name);
  }
  const nameLength = view.getUint16(offset + 26, true);
  const extraLength = view.getUint16(offset + 28, true);
  const dataOffset = offset + 30 + nameLength + extraLength;
  const dataEnd = dataOffset + entry.compressedSize;
  if (dataEnd > buffer.byteLength) {
    throw new Error("ZIP member is truncated: " + entry.name);
  }
  const compressed = new Uint8Array(
    buffer,
    dataOffset,
    entry.compressedSize
  );

  let output;
  if (entry.method === 0) {
    output = compressed.slice().buffer;
  } else if (entry.method === 8) {
    if (typeof DecompressionStream !== "function") {
      throw new Error(
        "this browser cannot decompress deflated ZIP entries"
      );
    }
    let stream;
    try {
      stream = new Blob([compressed]).stream().pipeThrough(
        new DecompressionStream("deflate-raw")
      );
    } catch (error) {
      throw new Error(
        "could not start ZIP deflate decompression: " +
        (error?.message ?? String(error))
      );
    }
    output = await new Response(stream).arrayBuffer();
  } else {
    throw new Error(
      "unsupported ZIP compression method " +
      entry.method +
      " for " +
      entry.name
    );
  }

  if (
    Number.isFinite(entry.uncompressedSize) &&
    output.byteLength !== entry.uncompressedSize
  ) {
    throw new Error(
      "ZIP member size mismatch for " +
      entry.name +
      ": expected " +
      entry.uncompressedSize +
      ", got " +
      output.byteLength
    );
  }
  return output;
}

export async function extractGaussianPlyFromZip(buffer) {
  const entries = zipCentralEntries(buffer);
  const plyEntries = entries.filter(
    (entry) =>
      !entry.name.endsWith("/") &&
      /\.ply$/i.test(entry.name)
  );
  if (!plyEntries.length) {
    throw new Error("ZIP archive contains no PLY file");
  }

  const ranked = plyEntries
    .map((entry) => ({
      entry,
      score: gaussianPlyZipScore(entry.name),
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.entry.uncompressedSize - a.entry.uncompressedSize ||
        a.entry.name.localeCompare(b.entry.name)
    );

  if (
    ranked.length > 1 &&
    ranked[0].score <= 10 &&
    ranked[1].score === ranked[0].score
  ) {
    throw new Error(
      "ZIP contains multiple PLY files but none is clearly Gaussian: " +
      ranked.slice(0, 5).map(({ entry }) => entry.name).join(", ")
    );
  }

  const selected = ranked[0].entry;
  return {
    buffer: await inflateZipEntry(buffer, selected),
    name: selected.name,
  };
}

export function parseGaussianSplatBuffer(buffer, options = {}) {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 4));
  const isPly =
    bytes.length >= 3 &&
    bytes[0] === 0x70 &&
    bytes[1] === 0x6c &&
    bytes[2] === 0x79;
  return computeCenterBounds(
    isPly
      ? parsePlyBuffer(buffer, options)
      : { ...parseSplatBuffer(buffer), format: "splat" }
  );
}

function parseSplatBuffer(buffer) {
  if (buffer.byteLength % SPLAT_RECORD_BYTES !== 0) {
    throw new Error(
      "Unsupported .splat payload: expected 32-byte records, got " +
      buffer.byteLength + " bytes"
    );
  }
  const count = buffer.byteLength / SPLAT_RECORD_BYTES;
  const view = new DataView(buffer);
  const out = new Float32Array(count * GPU_RECORD_FLOATS);
  for (let i = 0; i < count; i++) {
    const source = i * SPLAT_RECORD_BYTES;
    const target = i * GPU_RECORD_FLOATS;
    out[target + 0] = view.getFloat32(source + 0, true);
    out[target + 1] = view.getFloat32(source + 4, true);
    out[target + 2] = view.getFloat32(source + 8, true);
    out[target + 3] = view.getUint8(source + 27) / 255;

    out[target + 4] = Math.max(view.getFloat32(source + 12, true), 1e-6);
    out[target + 5] = Math.max(view.getFloat32(source + 16, true), 1e-6);
    out[target + 6] = Math.max(view.getFloat32(source + 20, true), 1e-6);
    out[target + 7] = 0;

    out[target + 8] = view.getUint8(source + 24) / 255;
    out[target + 9] = view.getUint8(source + 25) / 255;
    out[target + 10] = view.getUint8(source + 26) / 255;
    // .splat stores evaluated RGB rather than SH DC coefficients.
    out[target + 11] = 0;

    const w = (view.getUint8(source + 28) - 128) / 128;
    const x = (view.getUint8(source + 29) - 128) / 128;
    const y = (view.getUint8(source + 30) - 128) / 128;
    const z = (view.getUint8(source + 31) - 128) / 128;
    const q = normalizeQuaternion([x, y, z, w]);
    out[target + 12] = q[0];
    out[target + 13] = q[1];
    out[target + 14] = q[2];
    out[target + 15] = q[3];
  }
  return { count, data: out, shData: null, shDegree: 0 };
}

export async function createGaussianSplatSystem(
  device,
  activeCameraBuffer,
  { onLoadProgress = null } = {}
) {
  let activeLoadAbortController = null;
  let activeLoadReader = null;

  function supersededLoadError() {
    const error = new Error("Superseded Gaussian load");
    error.name = "AbortError";
    return error;
  }

  function beginLoad() {
    const generation = ++loadGeneration;
    const superseded = supersededLoadError();
    if (
      activeLoadAbortController &&
      !activeLoadAbortController.signal.aborted
    ) {
      try {
        // Some browser fetch/stream implementations surface an aborted signal
        // with no reason as a runtime error. Always attach our intentional
        // AbortError so downstream cancellation is self-describing.
        activeLoadAbortController.abort(superseded);
      } catch (error) {
        console.warn("Fox splat abort failed", error);
      }
    }
    if (activeLoadReader) {
      try {
        void activeLoadReader.cancel("Superseded Gaussian load").catch(() => {});
      } catch {}
      activeLoadReader = null;
    }
    const controller = new AbortController();
    activeLoadAbortController = controller;
    return { generation, controller };
  }

  function loadIsCurrent(generation) {
    return generation === loadGeneration;
  }

  function reportLoadProgress(progress, generation = loadGeneration) {
    if (!loadIsCurrent(generation)) return;
    if (typeof onLoadProgress !== "function") return;
    try {
      onLoadProgress(progress);
    } catch (error) {
      console.warn("Fox splat load progress callback failed", error);
    }
  }

  async function readLoadStream(
    stream,
    total,
    label,
    phase,
    generation,
    signal = null
  ) {
    if (!stream?.getReader) return null;
    const reader = stream.getReader();
    if (loadIsCurrent(generation)) activeLoadReader = reader;
    const chunks = [];
    let loaded = 0;
    reportLoadProgress({ phase, label, loaded, total }, generation);
    try {
      while (true) {
        if (!loadIsCurrent(generation) || signal?.aborted) {
          try { await reader.cancel("Superseded Gaussian load"); } catch {}
          throw supersededLoadError();
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (!value?.byteLength) continue;
        chunks.push(value);
        loaded += value.byteLength;
        reportLoadProgress({ phase, label, loaded, total }, generation);
      }
    } finally {
      if (activeLoadReader === reader) activeLoadReader = null;
    }
    if (!loadIsCurrent(generation) || signal?.aborted) {
      throw supersededLoadError();
    }
    const merged = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    reportLoadProgress({
      phase,
      label,
      loaded,
      total: total ?? loaded,
    }, generation);
    return merged.buffer;
  }

  const [shaderCode, compositeCode] = await Promise.all([
    fetch("./src/shaders/splat.wgsl?v=20261020-194", { cache: "no-store" }).then((response) => {
      if (!response.ok) throw new Error("splat.wgsl: " + response.status);
      return response.text();
    }),
    fetch("./src/shaders/splat-composite.wgsl?v=20261020-194").then((response) => {
      if (!response.ok) throw new Error("splat-composite.wgsl: " + response.status);
      return response.text();
    }),
  ]);
  const module = device.createShaderModule({
    label: "Fox Gaussian Splats",
    code: shaderCode.replace("const VOXEL_DIM: u32 = 128u;", `const VOXEL_DIM: u32 = ${VOXEL_DIM}u;`),
  });
  const compositeModule = device.createShaderModule({
    label: "Fox Gaussian Splat Composite",
    code: compositeCode,
  });
  for (const [label, shaderModule] of [
    ["Fox Splat", module],
    ["Fox Splat Composite", compositeModule],
  ]) {
    if (!shaderModule.getCompilationInfo) continue;
    const info = await shaderModule.getCompilationInfo();
    const errors = info.messages.filter((message) => message.type === "error");
    if (errors.length) {
      throw new Error(
        errors.map((message) =>
          label + ":" + message.lineNum + ":" + message.linePos + " " +
          message.message
        ).join("\n")
      );
    }
  }

  const uniformBuffer = device.createBuffer({
    label: "Splat / Uniforms",
    size: UNIFORM_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  let splatBuffer = device.createBuffer({
    label: "Splat / Empty",
    size: GPU_RECORD_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  let shBuffer = device.createBuffer({
    label: "Splat / Empty SH",
    size: 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  let shDegree = 0;
  let orderBuffer = device.createBuffer({
    label: "Splat / Empty Order",
    size: 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(orderBuffer, 0, new Uint32Array([0]));

  let projectedBuffer = device.createBuffer({
    label: "Splat / Empty Projected",
    size: PROJECTED_RECORD_BYTES,
    usage: GPUBufferUsage.STORAGE,
  });

  const sortWorker = new Worker(
    "./src/splat-sort-worker.js?v=20261020-194",
    { name: "Fox Splat Depth Sort" }
  );
  let sortGeneration = 0;
  let sortSequence = 0;
  let sortBusy = false;
  let lastSortKey = "";
  let lastSortMilliseconds = 0;
  let lastSortRequestTime = -Infinity;
  let visibleCount = 0;
  let projectionDirty = true;
  let lastProjectionKey = "";

  const voxelBuffer = device.createBuffer({
    label: `Splat / Voxel Field ${VOXEL_DIM}^3`,
    size: (VOXEL_COUNT + 1 + 4096) * 4,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_SRC |
      GPUBufferUsage.COPY_DST,
  });
  const opticalDepthBuffer = device.createBuffer({
    label: `Splat / Optical Depth ${VOXEL_DIM}^3`,
    size: (VOXEL_COUNT + 4099) * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const voxelIndirectBuffer = device.createBuffer({ size: 12, usage: GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST });
  const sentinelBits = orderedFloatBits(1e6);
  const initialVoxelBits = new Uint32Array(VOXEL_COUNT + 1 + 4096);
  initialVoxelBits.fill(sentinelBits, 0, VOXEL_COUNT);
  initialVoxelBits[VOXEL_COUNT] = 0;
  device.queue.writeBuffer(voxelBuffer, 0, initialVoxelBits);

  const projectPipeline = device.createComputePipeline({
    label: "Splat / Project Once",
    layout: "auto",
    compute: { module, entryPoint: "projectMain" },
  });

  const renderPipeline = device.createRenderPipeline({
    label: "Splat / Sorted Alpha",
    layout: "auto",
    vertex: { module, entryPoint: "vertexMain" },
    fragment: {
      module,
      entryPoint: "fragmentMain",
      targets: [{
        format: "rgba16float",
        blend: {
          color: {
            srcFactor: "src-alpha",
            dstFactor: "one-minus-src-alpha",
            operation: "add",
          },
          alpha: {
            srcFactor: "one",
            dstFactor: "one-minus-src-alpha",
            operation: "add",
          },
        },
        writeMask: GPUColorWrite.ALL,
      }],
    },
    primitive: {
      topology: "triangle-strip",
      cullMode: "none",
    },
  });
  device.pushErrorScope("validation");
  const particleSurfacePipeline = device.createRenderPipeline({
    label: "Splat / Visible Particle Surface",
    layout: "auto",
    vertex: { module, entryPoint: "vertexMain" },
    fragment: {
      module,
      entryPoint: "particleSurfaceFragmentMain",
      targets: [{
        format: "rgba16float",
        // Premultiplied perceived world position, composited in the exact same
        // back-to-front order as the visible Gaussian color target.
        blend: {
          color: {
            srcFactor: "one",
            dstFactor: "one-minus-src-alpha",
            operation: "add",
          },
          alpha: {
            srcFactor: "one",
            dstFactor: "one-minus-src-alpha",
            operation: "add",
          },
        },
      }],
    },
    primitive: {
      topology: "triangle-strip",
      cullMode: "none",
    },
  });
  const particleSurfaceValidation = await device.popErrorScope();
  const particleSurfaceError = particleSurfaceValidation?.message || "";
  if (particleSurfaceError) {
    console.warn(
      "Fox Gaussian particle surface disabled:",
      particleSurfaceError
    );
  }

  device.pushErrorScope("validation");
  const xyzRenderPipeline = device.createRenderPipeline({
    label: "Splat / Composited XYZ Capture",
    layout: "auto",
    vertex: { module, entryPoint: "vertexMain" },
    fragment: {
      module,
      entryPoint: "xyzFragmentMain",
      targets: [{
        format: "rgba16float",
        // Fragment RGB is already premultiplied world position. Source-over
        // blending therefore reproduces the visible Gaussian accumulation,
        // but in position space instead of color space.
        blend: {
          color: {
            srcFactor: "one",
            dstFactor: "one-minus-src-alpha",
            operation: "add",
          },
          alpha: {
            srcFactor: "one",
            dstFactor: "one-minus-src-alpha",
            operation: "add",
          },
        },
      }],
    },
    primitive: {
      topology: "triangle-strip",
      cullMode: "none",
    },
  });
  const xyzPipelineValidation = await device.popErrorScope();
  const xyzCaptureError = xyzPipelineValidation?.message || "";
  if (xyzCaptureError) {
    console.warn("Fox XYZ capture pipeline disabled:", xyzCaptureError);
  }
  const compositeSampler = device.createSampler({
    label: "Splat / Composite Sampler",
    magFilter: "linear",
    minFilter: "linear",
  });

  const compositePipeline = device.createRenderPipeline({
    label: "Splat / Composite",
    layout: "auto",
    vertex: { module: compositeModule, entryPoint: "vertexMain" },
    fragment: {
      module: compositeModule,
      entryPoint: "fragmentMain",
      targets: [{
        format: "rgba8unorm",
        blend: {
          color: {
            srcFactor: "one",
            dstFactor: "one-minus-src-alpha",
            operation: "add",
          },
          alpha: {
            srcFactor: "one",
            dstFactor: "one-minus-src-alpha",
            operation: "add",
          },
        },
      }],
    },
    primitive: { topology: "triangle-list" },
  });
  const clearPipeline = device.createComputePipeline({
    label: "Splat / Clear Voxel Field",
    layout: "auto",
    compute: { module, entryPoint: "voxelClearMain" },
  });
  const voxelizePipeline = device.createComputePipeline({
    label: "Splat / Accumulate Optical Depth",
    layout: "auto",
    compute: { module, entryPoint: "voxelizeMain" },
  });
  const voxelFinalizePipeline = device.createComputePipeline({
    label: "Splat / Reconstruct Signed Distance",
    layout: "auto",
    compute: { module, entryPoint: "voxelFinalizeMain" },
  });

  const redistancePipelines = ["voxelRedistanceAB", "voxelRedistanceBA"].map(entryPoint => device.createComputePipeline({
    label: "Splat / Eikonal " + entryPoint, layout: "auto", compute: { module, entryPoint },
  }));
  const redistanceGroups = redistancePipelines.map(pipeline => device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 2, resource: { buffer: voxelBuffer } },
      { binding: 4, resource: { buffer: opticalDepthBuffer } },
    ],
  }));
  let count = 0;
  let projectBindGroup = null;
  let renderBindGroup = null;
  let particleSurfaceBindGroup = null;
  let xyzRenderBindGroup = null;
  let fieldDepthView = null;
  let clearBindGroup = null;
  let voxelizeBindGroup = null;
  let voxelFinalizeBindGroup = null;
  let accumulationTexture = null;
  let accumulationView = null;
  let particleSurfaceTexture = null;
  let particleSurfaceView = null;
  let xyzTexture = null;
  let xyzView = null;
  let xyzCaptureRequested = false;
  let compositeBindGroup = null;
  let accumulationWidth = 0;
  let accumulationHeight = 0;
  let sourceUrl = "";
  let loadGeneration = 0;
  let sourceBoundsMin = [0, 0, 0];
  let sourceBoundsMax = [0, 0, 0];
  let voxelDirty = false;
  let voxelSourceEnabled = false;
  let lastTransformKey = "";

  function rebuildBindGroups() {
    projectBindGroup = device.createBindGroup({
      label: "Splat / Projection Bind Group",
      layout: projectPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: { buffer: splatBuffer } },
        { binding: 3, resource: { buffer: orderBuffer } },
        { binding: 6, resource: { buffer: projectedBuffer } },
        { binding: 8, resource: { buffer: activeCameraBuffer } },
        { binding: 9, resource: { buffer: shBuffer } },
      ],
    });
    const renderEntries = fieldDepthView
      ? [
          { binding: 0, resource: { buffer: uniformBuffer } },
          { binding: 5, resource: fieldDepthView },
          { binding: 7, resource: { buffer: projectedBuffer } },
          { binding: 8, resource: { buffer: activeCameraBuffer } },
        ]
      : null;
    renderBindGroup = renderEntries
      ? device.createBindGroup({
          label: "Splat / Render Bind Group",
          layout: renderPipeline.getBindGroupLayout(0),
          entries: renderEntries,
        })
      : null;
    particleSurfaceBindGroup =
      renderEntries && !particleSurfaceError
        ? device.createBindGroup({
            label: "Splat / Particle Surface Bind Group",
            layout: particleSurfacePipeline.getBindGroupLayout(0),
            entries: renderEntries,
          })
        : null;
    // Auto-generated pipeline layouts carry distinct compatibility identities.
    // Even when shaders reference the same resources, the normal render bind
    // group is NOT compatible with xyzRenderPipeline's implicit layout.
    const xyzRenderEntries = [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 7, resource: { buffer: projectedBuffer } },
      { binding: 8, resource: { buffer: activeCameraBuffer } },
    ];
    xyzRenderBindGroup = xyzRenderEntries && !xyzCaptureError
      ? device.createBindGroup({
          label: "Splat / XYZ Render Bind Group",
          layout: xyzRenderPipeline.getBindGroupLayout(0),
          entries: xyzRenderEntries,
        })
      : null;
    clearBindGroup = device.createBindGroup({
      label: "Splat / Clear Bind Group",
      layout: clearPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 2, resource: { buffer: voxelBuffer } },
        { binding: 4, resource: { buffer: opticalDepthBuffer } },
      ],
    });
    voxelizeBindGroup = device.createBindGroup({
      label: "Splat / Optical Accumulation Bind Group",
      layout: voxelizePipeline.getBindGroupLayout(0),
      entries: [
        { binding: 2, resource: { buffer: voxelBuffer } },
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: { buffer: splatBuffer } },
        { binding: 4, resource: { buffer: opticalDepthBuffer } },
      ],
    });
    voxelFinalizeBindGroup = device.createBindGroup({
      label: "Splat / Distance Reconstruction Bind Group",
      layout: voxelFinalizePipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 2, resource: { buffer: voxelBuffer } },
        { binding: 4, resource: { buffer: opticalDepthBuffer } },
      ],
    });
  }
  rebuildBindGroups();

  function ensureAccumulationTarget(width, height) {
    const nextWidth = Math.max(1, Math.floor(width));
    const nextHeight = Math.max(1, Math.floor(height));
    if (
      accumulationTexture &&
      nextWidth === accumulationWidth &&
      nextHeight === accumulationHeight
    ) {
      return;
    }

    accumulationTexture?.destroy();
    particleSurfaceTexture?.destroy();
    particleSurfaceTexture = null;
    particleSurfaceView = null;
    xyzTexture?.destroy();
    xyzTexture = null;
    xyzView = null;
    accumulationWidth = nextWidth;
    accumulationHeight = nextHeight;
    accumulationTexture = device.createTexture({
      label: "Splat / Sorted Render Target",
      size: [nextWidth, nextHeight],
      format: "rgba16float",
      usage:
        GPUTextureUsage.RENDER_ATTACHMENT |
        GPUTextureUsage.TEXTURE_BINDING,
    });
    accumulationView = accumulationTexture.createView();
    if (!particleSurfaceError) {
      particleSurfaceTexture = device.createTexture({
        label: "Splat / Visible Particle Surface",
        size: [nextWidth, nextHeight],
        format: "rgba16float",
        usage:
          GPUTextureUsage.RENDER_ATTACHMENT |
          GPUTextureUsage.TEXTURE_BINDING,
      });
      particleSurfaceView = particleSurfaceTexture.createView();
    }
    compositeBindGroup = device.createBindGroup({
      label: "Splat / Composite Bind Group",
      layout: compositePipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: accumulationView },
        { binding: 1, resource: { buffer: uniformBuffer } },
        { binding: 2, resource: compositeSampler },
      ],
    });
  }

  function requestXYZCapture() {
    if (xyzCaptureError) return false;
    xyzCaptureRequested = true;
    return true;
  }

  function ensureXYZTarget() {
    if (xyzTexture) return;
    xyzTexture = device.createTexture({
      label: "Splat / Nearest World XYZ",
      size: [accumulationWidth, accumulationHeight],
      format: "rgba16float",
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    xyzView = xyzTexture.createView();
  }

  function syncVoxelSourceFlag() {
    device.queue.writeBuffer(
      voxelBuffer,
      VOXEL_COUNT * 4,
      new Uint32Array([
        voxelSourceEnabled && count > 0 ? 1 : 0,
      ])
    );
  }

  async function loadArrayBuffer(buffer, label = "splat", parseOptions = {}) {
    const parsed = parseGaussianSplatBuffer(buffer, parseOptions);
    const next = device.createBuffer({
      label: "Splat / " + label,
      size: Math.max(parsed.data.byteLength, GPU_RECORD_BYTES),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    if (parsed.data.byteLength) {
      device.queue.writeBuffer(next, 0, parsed.data);
    }
    const nextSh = device.createBuffer({
      label: "Splat / SH " + label,
      size: Math.max(parsed.shData?.byteLength ?? 0, 4),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    if (parsed.shData?.byteLength) {
      device.queue.writeBuffer(nextSh, 0, parsed.shData);
    }

    splatBuffer.destroy();
    shBuffer.destroy();
    splatBuffer = next;
    shBuffer = nextSh;
    shDegree = parsed.shDegree ?? 0;
    count = parsed.count;

    orderBuffer.destroy();
    orderBuffer = device.createBuffer({
      label: "Splat / Depth Order",
      size: Math.max(count * 4, 4),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });

    projectedBuffer.destroy();
    projectedBuffer = device.createBuffer({
      label: "Splat / Projected Screen Data",
      size: Math.max(count * PROJECTED_RECORD_BYTES, PROJECTED_RECORD_BYTES),
      usage: GPUBufferUsage.STORAGE,
    });

    visibleCount = 0;
    projectionDirty = true;
    lastProjectionKey = "";

    if (count) {
      const geometry = new Float32Array(count * 5);
      for (let i = 0; i < count; i++) {
        const source = i * GPU_RECORD_FLOATS;
        const target = i * 5;
        geometry[target + 0] = parsed.data[source + 0];
        geometry[target + 1] = parsed.data[source + 1];
        geometry[target + 2] = parsed.data[source + 2];
        geometry[target + 3] = Math.max(
          parsed.data[source + 4],
          parsed.data[source + 5],
          parsed.data[source + 6]
        );
        geometry[target + 4] = parsed.data[source + 3];
      }
      sortGeneration++;
      sortBusy = false;
      lastSortKey = "";
      sortWorker.postMessage(
        {
          type: "geometry",
          generation: sortGeneration,
          geometry: geometry.buffer,
        },
        [geometry.buffer]
      );
    }

    sourceBoundsMin = [...parsed.boundsMin];
    sourceBoundsMax = [...parsed.boundsMax];
    rebuildBindGroups();
    syncVoxelSourceFlag();
    voxelDirty = true;
    return count;
  }

  function lumaCaptureUuid(url) {
    let parsed;
    try {
      parsed = new URL(String(url ?? "").trim(), location.href);
    } catch {
      return null;
    }
    if (!/(^|\.)lumalabs\.ai$/i.test(parsed.hostname)) return null;
    const match = /^\/capture\/([0-9a-f-]{36})(?:\/|$)/i.exec(parsed.pathname);
    return match ? match[1] : null;
  }

  async function resolveLumaCaptureUrl(url, signal = null) {
    const uuid = lumaCaptureUuid(url);
    if (!uuid) return null;

    const metadataUrl =
      "https://webapp.engineeringlumalabs.com/api/v3/captures/" +
      encodeURIComponent(uuid) +
      "/public";
    let response;
    try {
      response = await fetch(metadataUrl, { mode: "cors", signal });
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      throw new Error(
        "could not resolve Luma capture metadata: " +
        (error?.message ?? String(error))
      );
    }
    if (!response.ok) {
      throw new Error(
        "Luma capture metadata " + response.status + ": " + uuid
      );
    }

    const document = await response.json();
    const run = document.response ?? document.latestRun ?? document;
    const artifacts = Array.isArray(run?.artifacts) ? run.artifacts : [];
    const byType = new Map(
      artifacts
        .filter((artifact) => artifact?.type && artifact?.url)
        .map((artifact) => [artifact.type, artifact.url])
    );

    // Prefer Luma's direct Gaussian point cloud. It is an ordinary binary PLY
    // and is CORS-enabled on cdn-luma.com, so Fox can feed it directly into
    // the native PLY parser/render/voxel path.
    const directPly = byType.get("gs_point_cloud");
    const fullPly = byType.get("gaussian_splatting_point_cloud.ply");
    const resolved = fullPly ?? directPly;
    if (!resolved) {
      throw new Error(
        "Luma capture has no directly loadable Gaussian PLY artifact"
      );
    }
    let lumaMeta = null;
    const metaUrl = byType.get("gs_point_cloud_meta");
    if (directPly) {
      if (!metaUrl) {
        if (!fullPly) {
          throw new Error(
            "Luma quantized Gaussian PLY is missing gs_point_cloud_meta"
          );
        }
      } else {
        let metaResponse = null;
        try {
          metaResponse = await fetch(metaUrl, { mode: "cors", signal });
        } catch (error) {
          if (error?.name === "AbortError") throw error;
          if (!fullPly) {
            throw new Error(
              "could not fetch Luma Gaussian metadata: " +
              (error?.message ?? String(error))
            );
          }
        }
        if (metaResponse?.ok) {
          lumaMeta = await metaResponse.json();
        } else if (metaResponse && !fullPly) {
          throw new Error(
            "Luma Gaussian metadata " + metaResponse.status + ": " + uuid
          );
        }
      }
    }

    return {
      url: resolved,
      fallbackUrl:
        fullPly && directPly && lumaMeta ? directPly : null,
      label: "Luma " + uuid,
      captureUuid: uuid,
      lumaMeta,
    };
  }

  function isZipArchive(buffer) {
    return (
      buffer.byteLength >= 4 &&
      new DataView(buffer).getUint32(0, true) === 0x04034b50
    );
  }

  async function loadUrl(url) {
    const { generation, controller } = beginLoad();
    const signal = controller.signal;
    const trimmed = String(url ?? "").trim();
    if (!trimmed) {
      if (!loadIsCurrent(generation) || signal.aborted) {
        throw supersededLoadError();
      }
      sourceUrl = "";
      count = 0;
      syncVoxelSourceFlag();
      voxelDirty = true;
      return 0;
    }

    reportLoadProgress({
      phase: "resolving",
      label: trimmed,
      loaded: 0,
      total: null,
    }, generation);

    try {
      const luma = await resolveLumaCaptureUrl(trimmed, signal);
      let fetchUrl = luma?.url ?? trimmed;

      let response = null;
      let primaryError = null;
      try {
        response = await fetch(fetchUrl, { mode: "cors", signal });
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        primaryError = error;
      }

      if (
        (!response?.ok || primaryError) &&
        luma?.fallbackUrl &&
        fetchUrl !== luma.fallbackUrl
      ) {
        fetchUrl = luma.fallbackUrl;
        primaryError = null;
        try {
          response = await fetch(fetchUrl, { mode: "cors", signal });
        } catch (error) {
          if (error?.name === "AbortError") throw error;
          primaryError = error;
        }
      }

      if (primaryError) {
        throw new Error(
          "could not fetch remote splat (network/CORS): " +
          (primaryError?.message ?? String(primaryError))
        );
      }
      if (!response?.ok) {
        throw new Error("splat source " + response.status + ": " + fetchUrl);
      }

      let label = luma?.label ?? "remote splat";
      if (!luma) {
        try {
          const pathname = new URL(fetchUrl, location.href).pathname;
          label = pathname.split("/").filter(Boolean).pop() || label;
        } catch {}
      }

      const contentLength = Number(response.headers.get("content-length"));
      const total =
        Number.isFinite(contentLength) && contentLength > 0
          ? contentLength
          : null;
      let buffer = await readLoadStream(
        response.body,
        total,
        label,
        "download",
        generation,
        signal
      );
      if (!buffer) {
        reportLoadProgress({
          phase: "download",
          label,
          loaded: 0,
          total,
        }, generation);
        buffer = await response.arrayBuffer();
        reportLoadProgress({
          phase: "download",
          label,
          loaded: buffer.byteLength,
          total: total ?? buffer.byteLength,
        }, generation);
      }

      if (/\.zip(?:$|\?)/i.test(fetchUrl) || isZipArchive(buffer)) {
        reportLoadProgress({
          phase: "extract",
          label,
          loaded: null,
          total: null,
        }, generation);
        const extracted = await extractGaussianPlyFromZip(buffer);
        buffer = extracted.buffer;
        label += " / " + extracted.name;
      }

      if (!loadIsCurrent(generation) || signal.aborted) {
        throw supersededLoadError();
      }

      reportLoadProgress({
        phase: "parse",
        label,
        loaded: buffer.byteLength,
        total: buffer.byteLength,
      }, generation);
      sourceUrl = trimmed;
      const loadedCount = await loadArrayBuffer(
        buffer,
        label,
        luma?.lumaMeta ? { lumaMeta: luma.lumaMeta } : {}
      );
      reportLoadProgress({
        phase: "complete",
        label,
        loaded: buffer.byteLength,
        total: buffer.byteLength,
        count: loadedCount,
      }, generation);
      return loadedCount;
    } catch (error) {
      if (error?.name !== "AbortError" && loadIsCurrent(generation)) {
        reportLoadProgress({
          phase: "error",
          label: trimmed,
          message: error?.message ?? String(error),
        }, generation);
      }
      throw error;
    } finally {
      if (loadIsCurrent(generation) && activeLoadAbortController === controller) {
        activeLoadAbortController = null;
      }
    }
  }

  async function loadFile(file) {
    const { generation, controller } = beginLoad();
    const signal = controller.signal;
    const initialLabel = file.name;
    try {
      const total =
        Number.isFinite(file.size) && file.size > 0 ? file.size : null;
      let buffer = null;
      if (typeof file.stream === "function") {
        buffer = await readLoadStream(
          file.stream(),
          total,
          initialLabel,
          "read",
          generation,
          signal
        );
      }
      if (!buffer) {
        reportLoadProgress({
          phase: "read",
          label: initialLabel,
          loaded: 0,
          total,
        }, generation);
        buffer = await file.arrayBuffer();
        reportLoadProgress({
          phase: "read",
          label: initialLabel,
          loaded: buffer.byteLength,
          total: total ?? buffer.byteLength,
        }, generation);
      }

      let label = initialLabel;
      if (/\.zip$/i.test(file.name) || isZipArchive(buffer)) {
        reportLoadProgress({
          phase: "extract",
          label,
          loaded: null,
          total: null,
        }, generation);
        const extracted = await extractGaussianPlyFromZip(buffer);
        buffer = extracted.buffer;
        label += " / " + extracted.name;
      }
      if (generation !== loadGeneration) return count;

      reportLoadProgress({
        phase: "parse",
        label,
        loaded: buffer.byteLength,
        total: buffer.byteLength,
      }, generation);
      sourceUrl = file.name;
      const loadedCount = await loadArrayBuffer(buffer, label);
      reportLoadProgress({
        phase: "complete",
        label,
        loaded: buffer.byteLength,
        total: buffer.byteLength,
        count: loadedCount,
      }, generation);
      return loadedCount;
    } catch (error) {
      if (error?.name !== "AbortError" && loadIsCurrent(generation)) {
        reportLoadProgress({
          phase: "error",
          label: initialLabel,
          message: error?.message ?? String(error),
        }, generation);
      }
      throw error;
    } finally {
      if (loadIsCurrent(generation) && activeLoadAbortController === controller) {
        activeLoadAbortController = null;
      }
    }
  }

  sortWorker.onmessage = (event) => {
    const message = event.data;
    if (message.type !== "order" || !message.order) return;

    if (message.generation !== sortGeneration) {
      // The source changed while this sort was in flight. The ordering is
      // stale, but its transferred scratch buffer is still reusable.
      sortWorker.postMessage(
        {
          type: "recycle",
          generation: sortGeneration,
          order: message.order,
        },
        [message.order]
      );
      return;
    }

    sortBusy = false;
    lastSortMilliseconds = message.milliseconds ?? 0;
    const orderBufferData = message.order;
    visibleCount = Math.min(message.visibleCount ?? 0, count);
    const order = new Uint32Array(orderBufferData, 0, visibleCount);
    if (visibleCount > 0) {
      device.queue.writeBuffer(orderBuffer, 0, order);
    }
    sortWorker.postMessage(
      {
        type: "recycle",
        generation: sortGeneration,
        order: orderBufferData,
      },
      [orderBufferData]
    );
    projectionDirty = true;
  };

  function recoverSortWorker(error) {
    error?.preventDefault?.();
    sortBusy = false;
    lastSortKey = "";
    projectionDirty = true;
    console.warn("Fox splat depth-sort worker error", error);
  }
  sortWorker.onerror = recoverSortWorker;
  sortWorker.onmessageerror = recoverSortWorker;

  function requestDepthSort({
    cameraPosition,
    cameraForward,
    cameraRight,
    cameraUp,
    fovY,
    width,
    height,
    opacity,
    cullToEncoding,
    translation,
    rotation,
    scale,
    boundsMin,
    boundsMax,
    sortHz,
  }) {
    if (!count || sortBusy) return;

    const volumeSpan = Math.max(
      boundsMax[0] - boundsMin[0],
      boundsMax[1] - boundsMin[1],
      boundsMax[2] - boundsMin[2],
      1e-3
    );
    // Translation does not change relative Gaussian depth order. Treat camera
    // position as a residency/hysteresis trigger rather than a sort trigger:
    // the worker builds an oversized guarded resident set and exact visibility
    // remains GPU-side against the current camera every frame.
    const positionStep = volumeSpan * 0.25;
    const quantizedPosition = cameraPosition.map(
      (value) => Math.round(value / positionStep)
    );
    const quantized = [
      ...quantizedPosition,
      ...cameraForward.map((value) => Math.round(value * 500)),
      ...cameraRight.map((value) => Math.round(value * 500)),
      ...cameraUp.map((value) => Math.round(value * 500)),
      Math.round(fovY * 500),
      width,
      height,
      Math.round(opacity * 500),
      cullToEncoding ? 1 : 0,
      ...translation.map((value) => Math.round(value * 2000)),
      ...rotation.map((value) => Math.round(value * 2000)),
      ...scale.map((value) => Math.round(value * 2000)),
      ...boundsMin.map((value) => Math.round(value * 2000)),
      ...boundsMax.map((value) => Math.round(value * 2000)),
    ];
    const key = quantized.join("|");
    if (key === lastSortKey) return;

    const sortNow = performance.now();
    const minSortInterval = 1000 / Math.min(Math.max(sortHz ?? 30, 1), 120);
    if (sortNow - lastSortRequestTime < minSortInterval) return;
    lastSortRequestTime = sortNow;
    lastSortKey = key;
    sortBusy = true;
    sortSequence++;

    const staticKey = [
      opacity,
      cullToEncoding ? 1 : 0,
      ...translation,
      ...rotation,
      ...scale,
      ...boundsMin,
      ...boundsMax,
    ].map((value) => Math.round(value * 2000)).join("|");

    const [depthMin, depthMax] = depthRangeForTransformedBounds(
      cameraPosition,
      cameraForward,
      sourceBoundsMin,
      sourceBoundsMax,
      translation,
      rotation,
      scale
    );
    sortWorker.postMessage({
      type: "sort",
      generation: sortGeneration,
      sequence: sortSequence,
      staticKey,
      cameraPosition: [...cameraPosition],
      cameraForward: [...cameraForward],
      cameraRight: [...cameraRight],
      cameraUp: [...cameraUp],
      fovY,
      aspect: width / Math.max(height, 1),
      frustumMargin: 2.25,
      depthGuard: volumeSpan * 0.35,
      opacity,
      cullToEncoding,
      boundsMin: [...boundsMin],
      boundsMax: [...boundsMax],
      translation: [...translation],
      scale: [...scale],
      trig: [
        Math.cos(rotation[0]), Math.sin(rotation[0]),
        Math.cos(rotation[1]), Math.sin(rotation[1]),
        Math.cos(rotation[2]), Math.sin(rotation[2]),
      ],
      depthMin,
      depthMax,
    });
  }

  function updateFrame({
    width,
    height,
    fovY,
    opacity = 1,
    renderEnabled = true,
    depthOcclusion = true,
    cullToEncoding = true,
    renderScale = 0.6,
    sortHz = 120,
    nearFadeDistance = 0.05,
    splitCompare = false,
    depthBias = 0,
    voxelIsoAlpha = 0.2,
    xyzCaptureThreshold = 0.15,
    diagnosticPosition = false,
    cameraPosition,
    cameraRight,
    cameraUp,
    cameraForward,
    translation,
    rotation,
    scale,
    boundsMin = [-0.5, -0.5, -0.5],
    boundsMax = [0.5, 0.5, 0.5],
  }) {
    const safeScale = scale.map((value) => {
      if (!Number.isFinite(value)) return 1;
      if (Math.abs(value) >= 1e-5) return value;
      return value < 0 ? -1e-5 : 1e-5;
    });

    const clampedRenderScale = Math.min(Math.max(renderScale, 0.25), 1);
    const splatWidth = Math.max(1, Math.floor(width * clampedRenderScale));
    const splatHeight = Math.max(1, Math.floor(height * clampedRenderScale));
    ensureAccumulationTarget(splatWidth, splatHeight);
    if (xyzCaptureRequested) ensureXYZTarget();

    const data = new Float32Array(UNIFORM_BYTES / 4);
    data.set([splatWidth, splatHeight, fovY, opacity], 0);
    // cameraPosition.w is otherwise unused by the splat shader. Carry the
    // shared world-position diagnostic flag without growing the uniform block.
    data.set([
      cameraPosition[0],
      cameraPosition[1],
      cameraPosition[2],
      diagnosticPosition ? 1 : 0,
    ], 4);
    data.set([cameraRight[0], cameraRight[1], cameraRight[2], shDegree], 8);
    data.set([cameraUp[0], cameraUp[1], cameraUp[2], 0], 12);
    data.set([cameraForward[0], cameraForward[1], cameraForward[2], 0], 16);
    data.set([
      translation[0],
      translation[1],
      translation[2],
      depthOcclusion ? 1 : 0,
    ], 20);
    data.set([rotation[0], rotation[1], rotation[2], Math.max(depthBias, 0)], 24);
    data.set([
      safeScale[0],
      safeScale[1],
      safeScale[2],
      cullToEncoding ? 1 : 0,
    ], 28);
    data.set([
      boundsMin[0], boundsMin[1], boundsMin[2], splitCompare ? 1 : 0,
    ], 32);
    data.set([
      boundsMax[0], boundsMax[1], boundsMax[2],
      Math.min(Math.max(xyzCaptureThreshold, 1 / 255), 1),
    ], 36);
    data.set([
      width,
      height,
      Math.max(nearFadeDistance, 0),
      Math.min(Math.max(voxelIsoAlpha, 0.01), 0.95),
    ], 40);
    device.queue.writeBuffer(uniformBuffer, 0, data);

    // Hidden TSDF capture needs the same live projection/sort state as the
    // visible splat renderer, even when normal Gaussian rendering is disabled.
    const splatViewActive = renderEnabled || xyzCaptureRequested;
    if (splatViewActive) {
      projectionDirty = true;
    }

    if (splatViewActive) requestDepthSort({
      cameraPosition,
      cameraForward,
      cameraRight,
      cameraUp,
      fovY,
      width: splatWidth,
      height: splatHeight,
      opacity,
      cullToEncoding,
      translation,
      rotation,
      scale: safeScale,
      boundsMin,
      boundsMax,
      sortHz,
    });

    const projectionKey = [
      splatWidth,
      splatHeight,
      fovY,
      opacity,
      cullToEncoding ? 1 : 0,
      ...cameraPosition,
      ...cameraRight,
      ...cameraUp,
      ...cameraForward,
      ...translation,
      ...rotation,
      ...safeScale,
      ...boundsMin,
      ...boundsMax,
    ].map((value) => Number(value).toFixed(6)).join("|");
    if (projectionKey !== lastProjectionKey) {
      lastProjectionKey = projectionKey;
      projectionDirty = true;
    }

    const transformKey = [
      ...translation,
      ...rotation,
      ...safeScale,
      voxelIsoAlpha,
      ...boundsMin,
      ...boundsMax,
    ].join("|");
    if (transformKey !== lastTransformKey) {
      lastTransformKey = transformKey;
      voxelDirty = true;
    }
  }

  function encodeRender(encoder, targetView) {
    if (
      !count ||
      !renderBindGroup ||
      !accumulationView ||
      !compositeBindGroup
    ) {
      return false;
    }

    if (projectionDirty && visibleCount > 0) {
      const projectPass = encoder.beginComputePass({
        label: "Splat / Project Visible",
      });
      projectPass.setPipeline(projectPipeline);
      projectPass.setBindGroup(0, projectBindGroup);
      projectPass.dispatchWorkgroups(Math.ceil(visibleCount / 64));
      projectPass.end();
      projectionDirty = false;
    }

    // The visible frame always stays on the validated single-target path.
    // XYZ capture is encoded separately after present, so a capture validation
    // failure can never invalidate the primary "Fox Frame" command buffer.
    const accumulationPass = encoder.beginRenderPass({
      label: "Splat / Sorted Alpha",
      colorAttachments: [{
        view: accumulationView,
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: "clear",
        storeOp: "store",
      }],
    });
    accumulationPass.setPipeline(renderPipeline);
    accumulationPass.setBindGroup(0, renderBindGroup);
    if (visibleCount > 0) {
      accumulationPass.draw(4, visibleCount);
    }
    accumulationPass.end();

    const compositePass = encoder.beginRenderPass({
      label: "Splat / Composite",
      colorAttachments: [{
        view: targetView,
        loadOp: "load",
        storeOp: "store",
      }],
    });
    compositePass.setPipeline(compositePipeline);
    compositePass.setBindGroup(0, compositeBindGroup);
    compositePass.draw(3);
    compositePass.end();
    return true;
  }

  function encodeParticleSurface(encoder) {
    if (
      particleSurfaceError ||
      !particleSurfaceView ||
      !particleSurfaceBindGroup ||
      !count
    ) {
      return false;
    }

    if (projectionDirty && visibleCount > 0) {
      const projectPass = encoder.beginComputePass({
        label: "Splat / Project Particle Surface",
      });
      projectPass.setPipeline(projectPipeline);
      projectPass.setBindGroup(0, projectBindGroup);
      projectPass.dispatchWorkgroups(Math.ceil(visibleCount / 64));
      projectPass.end();
      projectionDirty = false;
    }

    const surfacePass = encoder.beginRenderPass({
      label: "Splat / Visible Particle Surface",
      colorAttachments: [{
        view: particleSurfaceView,
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: "clear",
        storeOp: "store",
      }],
    });
    surfacePass.setPipeline(particleSurfacePipeline);
    surfacePass.setBindGroup(0, particleSurfaceBindGroup);
    if (visibleCount > 0) surfacePass.draw(4, visibleCount);
    surfacePass.end();
    return true;
  }

  function encodeXYZCapture(encoder) {
    if (
      xyzCaptureError || !xyzCaptureRequested || !xyzView ||
      !xyzRenderBindGroup || !count || sortBusy
    ) return false;

    if (projectionDirty && visibleCount > 0) {
      const projectPass = encoder.beginComputePass({
        label: "Splat / Project Hidden XYZ Capture",
      });
      projectPass.setPipeline(projectPipeline);
      projectPass.setBindGroup(0, projectBindGroup);
      projectPass.dispatchWorkgroups(Math.ceil(visibleCount / 64));
      projectPass.end();
      projectionDirty = false;
    }

    const capturePass = encoder.beginRenderPass({
      label: "Splat / Composited XYZ (Isolated Capture)",
      colorAttachments: [{
        view: xyzView,
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: "clear",
        storeOp: "store",
      }],
    });
    capturePass.setPipeline(xyzRenderPipeline);
    capturePass.setBindGroup(0, xyzRenderBindGroup);
    if (visibleCount > 0) capturePass.draw(4, visibleCount);
    capturePass.end();
    xyzCaptureRequested = false;
    return true;
  }

  function encodeVoxelize(encoder) {
    if (!voxelDirty) return false;
    // A removed XYZ source must not leave the Gaussian source-enabled flag set.
    syncVoxelSourceFlag();
    const clear = encoder.beginComputePass({
      label: "Splat / Clear Voxel Field",
    });
    clear.setPipeline(clearPipeline);
    clear.setBindGroup(0, clearBindGroup);
    clear.dispatchWorkgroups(Math.min(Math.ceil(VOXEL_COUNT / 256), 256), Math.ceil(VOXEL_COUNT / (256 * 256)));
    clear.end();

    // Gaussian geometry is TSDF-only. This legacy dense buffer is now
    // just the conventional analytic staging lattice, so encoding here
    // intentionally performs only the clear above.
    voxelDirty = false;
    return true;
  }

  return {
    loadUrl,
    loadFile,
    updateFrame,
    encodeRender,
    encodeParticleSurface,
    encodeVoxelize,
    setVoxelizeEnabled(_enabled, invalidate = true) {
      // Kept for saved-config/API compatibility. Direct Gaussian optical
      // voxelization is retired; Gaussian geometry is published through TSDF.
      voxelSourceEnabled = false;
      syncVoxelSourceFlag();
      if (invalidate) voxelDirty = true;
    },
    requestVoxelize() { voxelDirty = true; },
    setFieldDepthView(view) {
      if (view === fieldDepthView) return;
      fieldDepthView = view;
      rebuildBindGroups();
    },
    get count() { return count; },
    get visibleCount() { return visibleCount; },
    get coverageView() { return accumulationView; },
    get particleSurfaceView() { return particleSurfaceView; },
    get particleSurfaceError() { return particleSurfaceError; },
    get xyzView() { return xyzView; },
    get xyzWidth() { return accumulationWidth; },
    get xyzHeight() { return accumulationHeight; },
    requestXYZCapture,
    encodeXYZCapture,
    get xyzCaptureError() { return xyzCaptureError; },
    get sourceUrl() { return sourceUrl; },
    get sourceBounds() {
      return {
        min: [...sourceBoundsMin],
        max: [...sourceBoundsMax],
      };
    },
    get voxelBuffer() { return voxelBuffer; },
    get voxelDim() { return VOXEL_DIM; },
    get voxelDirty() { return voxelDirty; },
    get voxelSourceEnabled() { return voxelSourceEnabled; },
    get sortBusy() { return sortBusy; },
    get sortMilliseconds() { return lastSortMilliseconds; },
  };
}
