import { gzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'three/addons/libs/fflate.module.js';
import {readStormMesh} from '../manufacturing/storm-mesh.mjs';
import {stormReadyPrice} from '../premium/storm-spec.mjs';
import { build } from 'esbuild';

export async function privatePlateModule() {
  const source = await readFile(new URL('../manufacturing/чорна_табличка_без_написів.3mf',import.meta.url));
  const mesh = strFromU8(unzipSync(source)['3D/Objects/object_1.model']).match(/<mesh>[\s\S]*?<\/mesh>/)[0];
  const {vertices,faces}=await readStormMesh();
  const points=[];
  const triangles=[];
  for(let i=0;i<vertices.length;i+=3)points.push('<vertex x="'+vertices[i]+'" y="'+vertices[i+1]+'" z="'+vertices[i+2]+'"/>');
  for(let i=0;i<faces.length;i+=3)triangles.push('<triangle v1="'+faces[i]+'" v2="'+faces[i+1]+'" v3="'+faces[i+2]+'"/>');
  const stormMesh='<mesh><vertices>'+points.join('')+'</vertices><triangles>'+triangles.join('')+'</triangles></mesh>';
  const result = await build({entryPoints:['manufacturing/print-job.mjs'],bundle:true,write:false,format:'iife',
    globalName:'platePrinter',minify:true,define:{PRIVATE_MESH:JSON.stringify(gzipSync(mesh).toString('base64')), STORM_MESH:JSON.stringify(gzipSync(stormMesh).toString('base64'))}});
  return result.outputFiles[0].text + '\nconst STORM_READY_PRICE = '+stormReadyPrice+';\n';
}
