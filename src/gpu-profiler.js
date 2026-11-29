// Sample passes without serializing rendering behind a readback.
export function createGpuProfiler(device, capacity = 256) {
  if (!device.features.has('timestamp-query')) {
    return { wrap: e => e, resolve() {}, poll() {}, get summary() { return 'GPU pass timing unavailable'; } };
  }
  const queries = device.createQuerySet({ type: 'timestamp', count: capacity * 2 });
  const resolve = device.createBuffer({ size: capacity * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  const readback = device.createBuffer({ size: capacity * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  let pending = false;
  let copied = false;
  let labels = [];
  let nextSample = 0;
  let summary = 'GPU pass timing warming up';
  return {
    wrap(encoder) {
      if (pending || performance.now() < nextSample) return encoder;
      labels = [];
      return new Proxy(encoder, {
        get(target, key) {
          if (key === 'beginComputePass' || key === 'beginRenderPass') return (descriptor = {}) => {
            if (descriptor.timestampWrites || labels.length >= capacity) return target[key](descriptor);
            const index = labels.length;
            labels.push(descriptor.label || key);
            return target[key]({ ...descriptor, timestampWrites: { querySet: queries, beginningOfPassWriteIndex: index * 2, endOfPassWriteIndex: index * 2 + 1 } });
          };
          const value = target[key];
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    },
    resolve(encoder) {
      if (pending || performance.now() < nextSample || !labels.length) return;
      encoder.resolveQuerySet(queries, 0, labels.length * 2, resolve, 0);
      encoder.copyBufferToBuffer(resolve, 0, readback, 0, labels.length * 16);
      pending = true;
      copied = true;
    },
    async poll() {
      if (!copied) return;
      copied = false;
      try {
        await readback.mapAsync(GPUMapMode.READ);
        const times = new BigUint64Array(readback.getMappedRange());
        const totals = new Map();
        labels.forEach((label, i) => {
          const group = label.replace(/pressure \d+$/, 'pressure').replace(/acoustic step \d+$/, 'acoustic steps');
          const ms = Number(times[2*i+1] - times[2*i]) / 1e6;
          totals.set(group, (totals.get(group) || 0) + ms);
        });
        summary = [...totals].sort((a,b) => b[1]-a[1]).slice(0,8).map(([label, ms]) => `${label}: ${ms.toFixed(2)} ms`).join('\n');
      } catch (error) {
        summary = 'GPU timing readback unavailable';
      } finally {
        readback.unmap();
        pending = false;
        nextSample = performance.now() + 500;
      }
    },
    get summary() { return summary; },
  };
}
