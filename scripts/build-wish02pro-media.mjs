import {gzipSync} from 'node:zlib';
import {readFile, writeFile} from 'node:fs/promises';
import {Mesh, MeshStandardMaterial, Scene, BufferAttribute} from 'three';
import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {MeshoptSimplifier} from 'three/addons/libs/meshopt_simplifier.module.js';
import {renderCatalogMesh} from './render-catalog-mesh.mjs';

const source = process.argv[2];
const slug = process.argv[3] ?? 'wish02pro-mount';
if (!source || !['wish02pro-mount', 'wish02pro-display-case'].includes(slug)) throw Error('Pass the source STL path and optional Wish product slug');
const bytes = await readFile(source);
const stl = new STLLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
stl.deleteAttribute('normal');
const geometry = mergeVertices(stl);
geometry.center();
geometry.computeBoundingBox();
const scale = 51 / (geometry.boundingBox.max.y - geometry.boundingBox.min.y);
geometry.scale(scale, scale, scale);
await MeshoptSimplifier.ready;
const original = geometry.index.array;
const compact = geometry.getAttribute('position').array;
const [simplified] = MeshoptSimplifier.simplify(Uint32Array.from(original), compact, 3, Math.min(60000, original.length), .0008);
const [remap, count] = MeshoptSimplifier.compactMesh(simplified);
const positions = new Float32Array(count * 3);
for (let i = 0; i < remap.length; i++) {
  if (remap[i] !== 0xffffffff) positions.set(compact.subarray(i * 3, i * 3 + 3), remap[i] * 3);
}
geometry.setAttribute('position', new BufferAttribute(positions, 3));
geometry.setIndex(new BufferAttribute(simplified, 1));
geometry.computeVertexNormals();
const mesh = new Mesh(geometry, new MeshStandardMaterial({color: 0x202020, roughness: .55}));
mesh.name = 'base';
const scene = new Scene();
scene.add(mesh);
globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then(buffer => { this.result = buffer; this.onloadend(); }); }
};
const glb = await new GLTFExporter().parseAsync(scene, {binary: true});
await writeFile(`premium/${slug}.glb.gz`, gzipSync(new Uint8Array(glb), {level: 9}));
const parts = [{compact: positions, simplified, base: true}];
await renderCatalogMesh(parts, slug, .24);
await renderCatalogMesh(parts, slug, -.75, '-angle');
await renderCatalogMesh(parts, slug, 2.78, '-back');
console.log(`${slug}: ${original.length / 3} STL triangles, ${simplified.length / 3} preview triangles`);
