import { readFile, writeFile } from 'node:fs/promises';
import { ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Path, Shape } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// The rear assembly comes directly from the assembled STL export.
const stlAssembly = new URL('../public/models/fardriver-keychain-v2.glb', import.meta.url);
const file = await readFile(stlAssembly);
const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer, '');
const oldCover = scene.getObjectByName('finned-shell');
if (!oldCover) throw new Error('Finned shell missing from the STL assembly.');
oldCover.removeFromParent();

// Dimensions and rib bands measured on the original finned cover.
const width = 40;
const height = 22.857;
const holes = [5.277, 20.097, 34.928].flatMap(x =>
  [3.828, 16.766].map(y => ({ x, y })));
const ribs = [
  [.97, 1.62], [2.91, 3.56], [4.74, 5.39], [6.68, 7.33],
  [8.52, 9.16], [10.46, 11.11], [12.29, 12.94], [14.23, 14.88],
  [16.07, 16.71], [18.01, 18.65], [19.84, 20.49], [21.78, 22.10],
];
const plastic = new MeshStandardMaterial({ roughness: .63, color: 0xdedede });
const cover = new Group();
cover.name = 'rebuilt-finned-cover';

function profile(points) {
  const outline = new Shape();
  outline.moveTo(...points[0]);
  for (const point of points.slice(1)) outline.lineTo(...point);
  outline.closePath();
  return outline;
}

function extrude(outline, z, depth) {
  const mesh = new Mesh(new ExtrudeGeometry(outline, { depth, bevelEnabled: false, curveSegments: 24 }), plastic);
  mesh.position.z = z;
  mesh.userData.keychainSurface = 'base';
  cover.add(mesh);
}

const c = 2.2;
const backing = profile([
  [c,0], [width-c,0], [width,c], [width,height-c], [width-c,height],
  [c,height], [0,height-c], [0,c],
]);
for (const { x, y } of holes) {
  const bore = new Path();
  bore.absarc(x, y, .47, 0, 2 * Math.PI, true);
  backing.holes.push(bore);
}
extrude(backing, 0, 1.078);

const recessRadius = 2.3;
const reach = (center, y) => Math.sqrt(Math.max(0, recessRadius ** 2 - (y - center) ** 2));
function rimInset(y) {
  return Math.max(.35, c - y, y - height + c);
}

for (const [low, high] of ribs) {
  const intersecting = holes.filter(({y}) => y + recessRadius > low && y - recessRadius < high);
  const edges = [null, ...intersecting, null];
  const rows = Array.from({ length: 13 }, (_, i) => low + (high - low) * i / 12);
  for (let segment = 0; segment < edges.length - 1; segment++) {
    const left = edges[segment];
    const right = edges[segment + 1];
    const a = rows.map(y => [left ? left.x + reach(left.y, y) : rimInset(y), y]);
    const b = rows.map(y => [right ? right.x - reach(right.y, y) : width - rimInset(y), y]);
    extrude(profile([...a, ...b.reverse()]), 1.077, 4.852 - 1.077);
  }
}

cover.scale.set(-1.6, -1.6, 1.6);
scene.add(cover);

globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    void blob.arrayBuffer().then(buffer => {
      this.result = buffer;
      this.onloadend();
    });
  }
};
const output = await new GLTFExporter().parseAsync(scene, { binary: true });
await writeFile(new URL('../public/models/fardriver-keychain-v3.glb', import.meta.url), Buffer.from(output));
