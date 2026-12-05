import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {strFromU8,unzipSync} from 'three/addons/libs/fflate.module.js';
import {MeshoptSimplifier} from 'three/addons/libs/meshopt_simplifier.module.js';
import {BufferGeometry,BufferAttribute,Mesh,MeshStandardMaterial,Scene} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';

import {renderCatalogMesh} from './render-catalog-mesh.mjs';

const source=process.argv[2];
if(!source)throw Error('Pass the source 3MF path');
const archive=unzipSync(await readFile(source));
const root=strFromU8(archive['3D/3dmodel.model']);
const xml=strFromU8(archive['3D/Objects/object_1.model']);
const offsets=new Map(Array.from(root.matchAll(/<component [^>]*objectid="(\d+)"[^>]*transform="([^"]+)"/g),
  match=>[match[1],match[2].split(/\s+/).slice(9).map(Number)]));
await MeshoptSimplifier.ready;
const scene=new Scene(), parts=[];
for(const object of xml.matchAll(/<object id="(\d+)"[^>]*type="model"[^>]*>([\s\S]*?)<\/object>/g)){
 const [dx,dy,dz]=offsets.get(object[1]);
 const points=[];
 for(const v of object[2].matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)){
  points.push((+v[1]+dx)*.36,(+v[3]+dz)*.36,-(+v[2]+dy)*.36);
 }
 const positions=new Float32Array(points);
 const triangles=[];
 for(const t of object[2].matchAll(/<triangle v1="([^"]+)" v2="([^"]+)" v3="([^"]+)"/g))triangles.push(+t[1],+t[2],+t[3]);
 const indices=Uint32Array.from(triangles);
 const [simplified]=MeshoptSimplifier.simplify(indices,positions,3,Math.min(indices.length,object[1]==='1'?60000:30000),.00065);
 const [remap,count]=MeshoptSimplifier.compactMesh(simplified);
 const compact=new Float32Array(count*3);
 for(let i=0;i<remap.length;i++)if(remap[i]!==0xffffffff)compact.set(positions.subarray(i*3,i*3+3),remap[i]*3);
 const geometry=new BufferGeometry();
 geometry.setAttribute('position',new BufferAttribute(compact,3));
 geometry.setIndex(new BufferAttribute(simplified,1));
 geometry.computeVertexNormals();
 const base=object[1]==='1';
 const mesh=new Mesh(geometry,new MeshStandardMaterial({color:base?0x202126:0x37383d,roughness:base?.58:.72}));
 mesh.name=base?'base':'detail';
 scene.add(mesh);parts.push({compact,simplified,base});
 console.log(object[1],triangles.length/3,'→',simplified.length/3);
}
if(parts.length!==4)throw Error('Expected four printable parts');
globalThis.FileReader=class{
 readAsArrayBuffer(blob){blob.arrayBuffer().then(buffer=>{this.result=buffer;this.onloadend();});}
};
const glb=await new GLTFExporter().parseAsync(scene,{binary:true});
await writeFile('premium/storm2500-ready.glb.gz',gzipSync(new Uint8Array(glb),{level:9}));

await renderCatalogMesh(parts, 'storm2500', .26);
await renderCatalogMesh(parts, 'storm2500', -.62, '-angle');
