"use strict";

// Only a new viewing angle needs a frame. Project into the original square
// camera and rasterize the saved triangles without filling unsupported gaps.
function terrainRenderer({xyz, triangles, luma, focal}, size) {
  const projected = new Float32Array(xyz.length);
  const inverseZ = new Float32Array(size * size);
  const rgba = new Uint8ClampedArray(4 * size * size);
  const scale = focal * size / 1024;
  const pivot = 4.62; // Axial distance of the central boulder, in metres.

  return function draw(degrees) {
    const radians = degrees * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    for (let i = 0; i < xyz.length; i += 3) {
      if (!xyz[i + 2]) continue;
      const x = xyz[i], y = xyz[i + 1], dz = xyz[i + 2] - pivot;
      const inv = 1 / (cos * dz - sin * x + pivot);
      projected[i] = (x * cos + dz * sin) * scale * inv + (size - 1) / 2;
      projected[i + 1] = y * scale * inv + (size - 1) / 2;
      projected[i + 2] = inv;
    }
    inverseZ.fill(0);
    rgba.fill(0);
    for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;

    for (let i = 0; i < triangles.length; i += 3) {
      const a = 3 * triangles[i], b = 3 * triangles[i + 1], c = 3 * triangles[i + 2];
      const ax = projected[a], ay = projected[a + 1], az = projected[a + 2];
      const bx = projected[b], by = projected[b + 1], bz = projected[b + 2];
      const cx = projected[c], cy = projected[c + 1], cz = projected[c + 2];
      const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(det) < 1e-6) continue;
      const xmin = Math.max(0, Math.ceil(Math.min(ax, bx, cx)));
      const xmax = Math.min(size - 1, Math.floor(Math.max(ax, bx, cx)));
      const ymin = Math.max(0, Math.ceil(Math.min(ay, by, cy)));
      const ymax = Math.min(size - 1, Math.floor(Math.max(ay, by, cy)));
      const la = luma[a / 3] * az, lb = luma[b / 3] * bz, lc = luma[c / 3] * cz;
      for (let y = ymin; y <= ymax; y++) {
        for (let x = xmin; x <= xmax; x++) {
          const v = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det;
          const w = ((y - ay) * (bx - ax) - (x - ax) * (by - ay)) / det;
          const u = 1 - v - w;
          if (u < -1e-5 || v < -1e-5 || w < -1e-5) continue;
          // Perspective-correct interpolation and nearest visible surface.
          const inv = u * az + v * bz + w * cz;
          const p = y * size + x;
          if (inv <= inverseZ[p]) continue;
          inverseZ[p] = inv;
          const gray = (u * la + v * lb + w * lc) / inv;
          rgba[4 * p] = rgba[4 * p + 1] = rgba[4 * p + 2] = gray;
        }
      }
    }
    return rgba;
  };
}
if (typeof module !== "undefined") module.exports = terrainRenderer;
