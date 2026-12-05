import {writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {stormSpan} from '../premium/storm-spec.mjs';
import {readStormMesh} from '../manufacturing/storm-mesh.mjs';

const {vertices,faces}=await readStormMesh();
const buffer=Buffer.alloc(4+4*(vertices.length+faces.length));
buffer.writeUInt32LE(vertices.length);
vertices.forEach((v,i)=>buffer.writeFloatLE(v,4+4*i));
faces.forEach((v,i)=>buffer.writeUInt32LE(v,4+4*(vertices.length+i)));
await writeFile('premium/storm-mesh.bin',gzipSync(buffer));

// Rasterize the registered front elevation with a depth buffer.
const size=500,pixels=Buffer.alloc(size*(size*4+1)),depth=new Float32Array(size*size).fill(-Infinity);
const screen=(index)=>[250+vertices[index*3]*size/stormSpan,250-vertices[index*3+1]*size/stormSpan,vertices[index*3+2]];
for(let i=0;i<faces.length;i+=3){
 const [a,b,c]=faces.slice(i,i+3).map(screen);
 const ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-a[0],vy=c[1]-a[1],det=ux*vy-uy*vx;
 if(Math.abs(det)<1e-9)continue;
 const uz=(b[2]-a[2])*size/stormSpan,vz=(c[2]-a[2])*size/stormSpan;
 const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=det;
 const light=Math.abs((nx*.24-ny*.24+nz*.94)/Math.hypot(nx,ny,nz));
 for(let y=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])));y<=Math.min(size-1,Math.ceil(Math.max(a[1],b[1],c[1])));y++){
  for(let x=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])));x<=Math.min(size-1,Math.ceil(Math.max(a[0],b[0],c[0])));x++){
   const dx=x+.5-a[0],dy=y+.5-a[1],u=(dx*vy-dy*vx)/det,v=(ux*dy-uy*dx)/det;
   if(u<0||v<0||u+v>1)continue;
   const z=a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]),pos=y*size+x;
   if(z<depth[pos])continue;
   depth[pos]=z;
   const byte=y*(size*4+1)+1+x*4;
   const shade=Math.round(25+light*32+(size-y)/size*9);
   pixels.set([shade,shade+1,shade+4,255],byte);
  }
 }
}
function chunk(name,data){
 const header=Buffer.alloc(8);header.writeUInt32BE(data.length);header.write(name,4);
 let crc=0xffffffff;
 for(const byte of Buffer.concat([header.subarray(4),data])){
  crc^=byte;for(let k=0;k<8;k++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
 }
 const digest=Buffer.alloc(4);digest.writeUInt32BE((crc^0xffffffff)>>>0);
 return Buffer.concat([header,data,digest]);
}
const info=Buffer.alloc(13);
info.writeUInt32BE(size);info.writeUInt32BE(size,4);info.set([8,6],8);
const {deflateSync}=await import('node:zlib');
const black=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',info),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
await writeFile('premium/storm-front-black.png',black);
for(let y=0;y<size;y++)for(let x=0;x<size;x++){
 const i=y*(size*4+1)+1+x*4;
 for(let c=0;c<3;c++)pixels[i+c]=Math.min(255,pixels[i+c]+175);
}
await writeFile('premium/storm-front-white.png',Buffer.concat([black.subarray(0,33),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]));
