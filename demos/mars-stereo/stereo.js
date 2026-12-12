"use strict";

// Rectified matches share a row. SGBM stores shifts in sixteenths of a pixel.
const Stereo = (() => {
  const side = 1024, stride = 3, grid = 342;
  const pixels = side * side, nodes = grid * grid;

  async function decode(source) {
    const deflated = Uint8Array.from(atob(source.packed), c => c.charCodeAt(0));
    const stream = new Blob([deflated]).stream().pipeThrough(new DecompressionStream("deflate"));
    const buffer = await new Response(stream).arrayBuffer();
    if (buffer.byteLength !== 2 * (pixels + nodes)) throw new Error("Unexpected stereo payload");
    const input = new DataView(buffer);
    const ticks = new Uint16Array(pixels);
    let count = 0;
    for (let i = 0; i < pixels; i++) {
      ticks[i] = input.getUint16(2 * i, true);
      if (ticks[i]) count++;
    }
    if (count !== source.count) throw new Error("Incomplete disparity map");
    return {
      ticks,
      luma: new Uint8Array(buffer, pixels * 2, nodes),
      cells: new Uint8Array(buffer, pixels * 2 + nodes, nodes),
      focal: source.focal, baseline: source.baseline, faces: source.faces
    };
  }

  function measure(data, x, y) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= side || y >= side) {
      return null;
    }
    const shift = data.ticks[y * side + x] / 16;
    if (!shift) return null;
    return {shift, right: x - shift, depth: data.baseline * data.focal / shift};
  }

  // Keep only triangles that passed the original depth discontinuity test.
  function mesh(data) {
    const xyz = new Float32Array(3 * nodes);
    const triangles = new Uint32Array(3 * data.faces);
    let cursor = 0;
    for (let i = 0; i < nodes; i++) {
      const x = i % grid * stride, y = Math.floor(i / grid) * stride;
      const point = measure(data, x, y);
      if (point) {
        const z = point.depth;
        xyz[i * 3] = (x - 511.5) * z / data.focal;
        xyz[i * 3 + 1] = (y - 511.5) * z / data.focal;
        xyz[i * 3 + 2] = z;
      }
      const cell = data.cells[i];
      if (cell & 1) {
        triangles[cursor++] = i;
        triangles[cursor++] = i + 1;
        triangles[cursor++] = i + grid;
      }
      if (cell & 2) {
        triangles[cursor++] = i + 1;
        triangles[cursor++] = i + grid + 1;
        triangles[cursor++] = i + grid;
      }
    }
    if (cursor !== triangles.length) throw new Error("Incomplete mesh");
    return {xyz, triangles, luma: data.luma, focal: data.focal};
  }

  return {decode, measure, mesh};
})();
if (typeof module !== "undefined") module.exports = Stereo;
