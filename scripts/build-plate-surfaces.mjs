import { readFile, writeFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'three/addons/libs/fflate.module.js';
import { readStormMesh } from '../manufacturing/storm-mesh.mjs';

const size = 1000;
function surfaceDepth({ vertices, faces }, project) {
  const depth = new Float32Array(size * size).fill(-Infinity);
  const points = [];
  for (let i = 0; i < vertices.length; i += 3) points.push(project(...vertices.slice(i, i + 3)));
  for (let i = 0; i < faces.length; i += 3) {
    const [a, b, c] = faces.slice(i, i + 3).map(index => points[index]);
    const ux = b[0]-a[0], uy = b[1]-a[1], vx = c[0]-a[0], vy = c[1]-a[1];
    const determinant = ux*vy-uy*vx;
    if (!determinant) continue;
    const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const maxX = Math.min(size-1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    const maxY = Math.min(size-1, Math.ceil(Math.max(a[1], b[1], c[1])));
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const dx = x+.5-a[0], dy = y+.5-a[1];
      const u = (dx*vy-dy*vx)/determinant, v = (ux*dy-uy*dx)/determinant;
      if (u >= 0 && v >= 0 && u+v <= 1) {
        const index = y*size+x;
        depth[index] = Math.max(depth[index], a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]));
      }
    }
  }
  return depth;
}

function runs(depth, min, max, minY, maxY) {
  return Array.from({ length: size }, (_, y) => {
    const row = [];
    if (y < minY || y >= maxY) return row;
    let previous = false;
    for (let x = 0; x <= size; x++) {
      const z = depth[y*size+x];
      const supported = x > 2 && x < size-3 && z >= min && z <= max &&
        [x-2,x+2].every(neighbor => depth[y*size+neighbor] >= min && depth[y*size+neighbor] <= max);
      if (supported !== previous) row.push(x);
      previous = supported;
    }
    return row;
  });
}
const blank = await readFile(new URL('../manufacturing/чорна_табличка_без_написів.3mf', import.meta.url));
const xml = strFromU8(unzipSync(blank)['3D/Objects/object_1.model']);
const vertices = Array.from(xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g), m => m.slice(1).map(Number)).flat();
const faces = Array.from(xml.matchAll(/<triangle v1="([^"]+)" v2="([^"]+)" v3="([^"]+)"/g), m=>m.slice(1).map(Number)).flat();
const scooter = runs(surfaceDepth({ vertices, faces }, (x,y,z) => [
  ((x+.5)/(172.6*500/490)+.5)*size, (.5-(y+5.05)/(144.5*500/378))*size, z,
]), 1.31, 1.9, 244, 805);
const storm = runs(surfaceDepth(await readStormMesh(), (x,y,z) => [
  (x/225+.5)*size, (.5-y/225)*size, z,
]), -.77, .61, 159, 858);
await writeFile(new URL('../premium/plate-surfaces.json', import.meta.url), JSON.stringify({scooter,storm}));
console.log({scooter: scooter.reduce((n,r)=>n+r.reduce((sum,x,i)=>sum+x*(i%2?1:-1),0),0), storm:storm.reduce((n,r)=>n+r.reduce((sum,x,i)=>sum+x*(i%2?1:-1),0),0)});
