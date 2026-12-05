import {deflateSync} from 'node:zlib';
import {writeFile} from 'node:fs/promises';

function chunk(name, bytes) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(bytes.length);
  header.write(name, 4);
  let crc = 0xffffffff;
  for (const byte of Buffer.concat([header.subarray(4), bytes])) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  const digest = Buffer.alloc(4);
  digest.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([header, bytes, digest]);
}

export async function renderCatalogMesh(parts, slug, angle, suffix = '') {
  const width = 800, height = 600, stride = width * 4 + 1;
  const depth = new Float32Array(width * height).fill(-Infinity);
  const images = [Buffer.alloc(stride * height), Buffer.alloc(stride * height)];
  const cy = Math.cos(angle), sy = Math.sin(angle), cx = Math.cos(.18), sx = Math.sin(.18);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const projected = parts.map(({compact}) => {
    const points = [];
    for (let i = 0; i < compact.length; i += 3) {
      const [x, y, z] = compact.subarray(i, i + 3);
      const px = x * cy + z * sy, rz = -x * sy + z * cy, py = -(y * cx - rz * sx);
      minX = Math.min(px, minX); maxX = Math.max(px, maxX);
      minY = Math.min(py, minY); maxY = Math.max(py, maxY);
      points.push([px, py, y * sx + rz * cx]);
    }
    return points;
  });
  const scale = Math.min(width * .88 / (maxX - minX), height * .86 / (maxY - minY));
  for (let y = height - 65; y < height; y++) for (let x = 0; x < width; x++) {
    const shadow = Math.max(0, 1 - Math.hypot((x - width / 2) / (scale * (maxX - minX) * .52), (y - 548) / 29));
    for (const image of images) image[y * stride + 4 + x * 4] = Math.round(58 * shadow ** 2);
  }
  for (const [{simplified, base}, points] of parts.map((part, i) => [part, projected[i]])) {
    for (const p of points) {
      p[0] = width / 2 + (p[0] - (minX + maxX) / 2) * scale;
      p[1] = height / 2 - 10 + (p[1] - (minY + maxY) / 2) * scale;
    }
    for (let i = 0; i < simplified.length; i += 3) {
      const a = points[simplified[i]], b = points[simplified[i + 1]], c = points[simplified[i + 2]];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = (b[2] - a[2]) * scale;
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = (c[2] - a[2]) * scale;
      const det = ux * vy - uy * vx;
      if (!det) continue;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz;
      const lit = Math.abs((nx * .28 - ny * .45 + det * .83) / Math.hypot(nx, ny, det));
      const dark = Math.round((base ? 23 : 33) + lit * 47);
      const white = Math.round(183 + lit * 66);
      for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(height - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(width - 1, Math.ceil(Math.max(a[0], b[0], c[0]))); x++) {
          const dx = x + .5 - a[0], dy = y + .5 - a[1], u = (dx * vy - dy * vx) / det, v = (ux * dy - uy * dx) / det;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = a[2] * scale + u * uz + v * vz, index = y * width + x;
          if (z < depth[index]) continue;
          depth[index] = z;
          const byte = y * stride + 1 + x * 4;
          images[0].set([dark, dark + 1, dark + 3, 255], byte);
          images[1].set([white, white + 1, white + 2, 255], byte);
        }
      }
    }
  }
  const info = Buffer.alloc(13);
  info.writeUInt32BE(width); info.writeUInt32BE(height, 4); info.set([8, 6], 8);
  for (const [i, color] of ['black', 'white'].entries()) {
    await writeFile(`public/images/products/${slug}-${color}${suffix}.png`, Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', info), chunk('IDAT', deflateSync(images[i])), chunk('IEND', Buffer.alloc(0)),
    ]));
  }
}
