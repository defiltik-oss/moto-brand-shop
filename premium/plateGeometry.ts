import {BufferAttribute, BufferGeometry} from 'three/src/Three.Core.js';
import {gunzipSync} from 'three/addons/libs/fflate.module.js';

export async function loadPlateGeometry(url: string, signal?: AbortSignal) {
  const response = await fetch(url, {signal});
  if (!response.ok) throw Error('Mesh unavailable');
  const buffer = typeof DecompressionStream === 'function' && response.body
    ? await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : gunzipSync(new Uint8Array(await response.arrayBuffer())).slice().buffer;
  const length = new Uint32Array(buffer,0,1)[0];
  const position = new Float32Array(buffer,4,length);
  const index = new Uint32Array(buffer,4+length*4);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(position,3));
  geometry.setIndex(new BufferAttribute(index,1));
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute('normal').array as Float32Array;
  return {buffer, normal};
}
