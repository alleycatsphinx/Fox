const nativeFetch = globalThis.fetch.bind(globalThis);

function fail(message, error = null) {
  const panel = document.querySelector("#error");
  if (panel) {
    panel.style.display = "grid";
    panel.textContent = "Fox loader error\n\n" + message;
  }
  if (error) console.error(error);
  throw error instanceof Error ? error : new Error(message);
}

async function sha256(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}

async function loadChunked(prefix, count, expectedBytes, expectedSha) {
  const chunks = [];
  let total = 0;

  for (let index = 0; index < count; index += 1) {
    const name = String(index).padStart(3, "0") + ".b64";
    const response = await nativeFetch(
      "/repair/" + prefix + "/" + name + "?v=20261018-184",
      { cache: "no-store" }
    );
    if (!response.ok) {
      fail("Unable to load " + prefix + "/" + name +
        " (HTTP " + response.status + ")");
    }

    const encoded = (await response.text()).trim();
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    chunks.push(bytes);
    total += bytes.length;
  }

  if (total !== expectedBytes) {
    fail(prefix + " reconstructed to " + total +
      " bytes; expected " + expectedBytes);
  }

  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }

  const actualSha = await sha256(joined);
  if (actualSha !== expectedSha) {
    fail(prefix + " SHA-256 mismatch: " + actualSha);
  }
  return joined;
}

try {
  const [mainBytes, voxelBytes, fieldBytes] = await Promise.all([
    loadChunked(
      "main", 5, 150416,
      "580d81f4a8eceeac81eb634ad1283ec47b9fedabb516dc9d07ba20581ec9557b"
    ),
    loadChunked(
      "voxel", 3, 80886,
      "934563b3542af9ee3e7d109c05bf2febb5dd633e699cd289bdc459c2f7489d11"
    ),
    loadChunked(
      "field", 4, 130923,
      "e80a8822c8a1df5e7b9bfe6a79384041a39d53113848577001ecc46282ef0e72"
    ),
  ]);

  const decoder = new TextDecoder();
  let mainSource = decoder.decode(mainBytes);
  const voxelSource = decoder.decode(voxelBytes);
  const fieldSource = decoder.decode(fieldBytes);

  const voxelBlobUrl = URL.createObjectURL(
    new Blob(
      [voxelSource, "\n//# sourceURL=/src/voxel.reconstructed.js\n"],
      { type: "text/javascript" }
    )
  );

  const originalMainUrl = new URL("./main.js?v=20261018-184", import.meta.url);

  mainSource = mainSource.replace(
    /from\s+(["'])(\.\/[^"']+)\1/g,
    (match, quote, specifier) => {
      if (specifier.startsWith("./voxel.js")) {
        return "from " + quote + voxelBlobUrl + quote;
      }
      return "from " + quote +
        new URL(specifier, originalMainUrl).href + quote;
    }
  );

  globalThis.fetch = (input, init) => {
    let url;
    try {
      const raw = input instanceof Request ? input.url : String(input);
      url = new URL(raw, location.href);
    } catch {
      return nativeFetch(input, init);
    }

    if (url.pathname === "/src/shaders/field.wgsl") {
      return Promise.resolve(new Response(fieldSource, {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      }));
    }
    return nativeFetch(input, init);
  };

  const mainBlobUrl = URL.createObjectURL(
    new Blob(
      [mainSource, "\n//# sourceURL=/src/main.reconstructed.js\n"],
      { type: "text/javascript" }
    )
  );

  await import(mainBlobUrl);
} catch (error) {
  fail(error?.stack || error?.message || String(error), error);
}
