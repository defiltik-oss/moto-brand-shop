import { writeFile } from 'node:fs/promises';
import { ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Shape } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// GLTFExporter reads its binary Blob through FileReader in browsers.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    void blob.arrayBuffer().then(buffer => {
      this.result = buffer;
      this.onloadend();
    });
  }
};

const housing = new Group();
const plastic = new MeshStandardMaterial({ color: 0xeeeeee, roughness: .56 });

function outline(points) {
  const path = new Shape();
  for (const [index, [x, y]] of points.entries()) {
    if (index === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
  return path;
}

function rectangle(left, bottom, right, top, chamfer) {
  const c = chamfer;
  return outline([
    [left+c,bottom], [right-c,bottom], [right,bottom+c], [right,top-c],
    [right-c,top], [left+c,top], [left,top-c], [left,bottom+c],
  ]);
}

function circle(x, y, radius) {
  const path = new Shape();
  path.absarc(x, y, radius, 0, Math.PI * 2, true);
  return path;
}

function layer(shape, z, depth, bevel) {
  const geometry = new ExtrudeGeometry(shape, {
    depth, bevelEnabled: !!bevel, bevelSize: bevel, bevelThickness: bevel,
    bevelSegments: 2, curveSegments: 16,
  });
  const mesh = new Mesh(geometry, plastic);
  mesh.userData.keychainSurface = 'base';
  mesh.position.z = z;
  housing.add(mesh);
}

// The proportions and recessed details are reconstructed from the product photos.
layer(rectangle(-31, -18, 31, 18, 3), -5, 9.6, 1);
const back = outline([[-28,-18],[-9,-18],[-9,-9],[-6,-6],[6,-6],[9,-9],[9,-18],[28,-18],[31,-15],[31,15],[28,18],[-28,18],[-31,15],[-31,-15]]);
back.holes.push(rectangle(-27, 1, 27, 14, 1.2));
layer(back, -7.2, 2.4, .5);
for (const [x, y] of [[-9,8],[-4,10],[0,6],[5,10],[10,8]]) layer(circle(x,y,1.05), -6, 1.1, .2);
layer(rectangle(-1.7, -13.7, 1.7, -10.1, .6), -7.4, 2.5, .3);

const front = rectangle(-30, -17.5, 30, 17.5, 2.1);
const recesses = [[-23,13],[8,13],[-19,-13],[4,-13],[24,-13]];
for (const [x,y] of recesses) front.holes.push(circle(x,y,2.15));
layer(front, 4, 1.5, .28);
for (let y = -15; y <= 15; y += 3) {
  let start = -29;
  const stops = recesses.filter(([, cy]) => Math.abs(cy-y) < 2.7).map(([cx]) => cx);
  for (const stop of [...stops, 32]) {
    const end = Math.min(29, stop - 3);
    if (end - start > 1.5) layer(rectangle(start, y-.55, end, y+.55, .3), 5.3, 2.9, .24);
    start = stop + 3;
  }
}
layer(outline([[-5,-17],[-5,-24],[-3,-27],[3,-27],[5,-24],[5,-17]]), -3.8, 5.6, .46);
layer(rectangle(-31.25,-18.25,31.25,18.25,3), -1.2, .48, .12);

const model = await new GLTFExporter().parseAsync(housing, { binary: true });
await writeFile(new URL('../public/models/fardriver-keychain-v1.glb', import.meta.url), Buffer.from(model));
