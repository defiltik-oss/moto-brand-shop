import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import meshUrl from './plate-mesh.bin?url';

import stormUrl from './storm-mesh.bin?url';
import {stormSpan} from './storm-spec.mjs';
type GeometryData = {buffer: ArrayBuffer; normal: Float32Array};
const meshData=new Map<string,Promise<GeometryData>>();
function preloadPlate(url: string) {
 const existing=meshData.get(url);
 if(existing)return existing;
 const load = new Promise<GeometryData>((resolve,reject)=>{
  const worker=new Worker(new URL('./plateGeometry.worker.ts',import.meta.url),{type:'module'});
  const finish=(data?:GeometryData)=>{
   clearTimeout(timeout);worker.terminate();
   if(data)resolve(data);else reject(Error('Could not load geometry'));
  };
  const timeout=setTimeout(()=>finish(),12000);
  worker.onmessage=event=>finish(event.data);
  worker.onerror=()=>finish();
  worker.postMessage(new URL(url,location.href).href);
 }).catch(async()=>{
  const {loadPlateGeometry}=await import('./plateGeometry');
  return loadPlateGeometry(url,AbortSignal.timeout(12000));
 }).catch(error=>{meshData.delete(url);throw error;});
 meshData.set(url,load);
 return load;
}

export function warmPlate(storm: boolean) {
 return preloadPlate(storm ? stormUrl : meshUrl);
}

export async function mountPlate(host:HTMLElement,overlay:SVGSVGElement,storm=false,onContextLost?:()=>void){
 const {buffer,normal}=await preloadPlate(storm?stormUrl:meshUrl);
 const length=new Uint32Array(buffer,0,1)[0];
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(buffer,4,length),3));
 geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(buffer,4+length*4),1));
 geometry.setAttribute('normal',new THREE.BufferAttribute(normal,3));
 if(!storm){geometry.setAttribute('position',geometry.getAttribute('position').clone());geometry.center();}
 const renderer=new THREE.WebGLRenderer({alpha:true,antialias:!matchMedia('(pointer: coarse)').matches,stencil:true,powerPreference:'low-power'});renderer.setPixelRatio(Math.min(devicePixelRatio,matchMedia('(pointer: coarse)').matches?1:2));
 host.append(renderer.domElement);
 const onLost=(event:Event)=>{event.preventDefault();onContextLost?.();};
 renderer.domElement.addEventListener('webglcontextlost',onLost);
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(34,1,1,1500);
 const material=new THREE.MeshStandardMaterial({roughness:.5,side:THREE.DoubleSide,stencilWrite:true,stencilRef:1,stencilZPass:THREE.ReplaceStencilOp});
 scene.add(new THREE.Mesh(geometry,material));
 const canvas=document.createElement('canvas');canvas.width=canvas.height=1000;
 const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
 const span=storm?stormSpan:172.6*500/490;
 const planeHeight=storm?stormSpan:144.5*500/378;
 const decal=new THREE.Mesh(new THREE.PlaneGeometry(span,planeHeight),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,stencilWrite:true,stencilRef:1,stencilFunc:THREE.EqualStencilFunc}));
 decal.position.set(storm?0:-.5,storm?0:.7,storm ? .08 : 2.05);scene.add(decal);
 const reliefCanvas=document.createElement('canvas');reliefCanvas.width=reliefCanvas.height=1000;
 const reliefTexture=new THREE.CanvasTexture(reliefCanvas);reliefTexture.colorSpace=THREE.SRGBColorSpace;
 for(const lift of [.18,.36,.54]){
   const surface=new THREE.Mesh(decal.geometry,new THREE.MeshBasicMaterial({
     map:reliefTexture,color:lift===.54?0xffffff:0xbcbcbc,alphaTest:.42,side:THREE.FrontSide,
     stencilWrite:true,stencilRef:1,stencilFunc:THREE.EqualStencilFunc
   }));
   surface.position.copy(decal.position);surface.position.z+=lift;
   surface.renderOrder=1;scene.add(surface);
 }
 scene.add(new THREE.HemisphereLight(0xffffff,0x868690,2));
 const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(-100,180,200);scene.add(light);
 const controls=new OrbitControls(camera,renderer.domElement);controls.enablePan=false;controls.minDistance=105;controls.maxDistance=550;
 const centre=decal.position.clone().add(new THREE.Vector3(0,0,.54));
 const planeWidth=span;
 const project=(x:number,y:number)=>{
   const q=new THREE.Vector4(centre.x+(x/500-.5)*planeWidth,centre.y+(.5-y/500)*planeHeight,centre.z,1)
     .applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
   return [(q.x+q.w)*host.clientWidth/2,(q.w-q.y)*host.clientHeight/2,q.w];
 };
 let orbiting=false;
 let frame=0,disposed=false;
 const render=()=>{
   if(disposed||document.hidden||!host.clientWidth)return;
   if(!overlay.closest('[data-orbit]')){overlay.style.visibility='';return;}
   renderer.render(scene,camera);
   const p=project(0,0),x=project(1,0),y=project(0,1);
   overlay.style.visibility=!orbiting&&camera.position.z>55&&p[2]>0?'':'hidden';
   overlay.style.transform='matrix3d('+[x[0]-p[0],x[1]-p[1],0,x[2]-p[2],y[0]-p[0],y[1]-p[1],0,y[2]-p[2],0,0,1,0,p[0],p[1],0,p[2]].join(',')+')';
 };
 const ray=new THREE.Raycaster(),surface=new THREE.Plane(new THREE.Vector3(0,0,1),-centre.z);
 function point(x:number,y:number){
   const rect=host.getBoundingClientRect();
   ray.setFromCamera(new THREE.Vector2(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height),camera);
   const hit=ray.ray.intersectPlane(surface,new THREE.Vector3());
   return hit?{x:500*((hit.x-centre.x)/planeWidth+.5),y:500*(.5-(hit.y-centre.y)/planeHeight)}:{x:250,y:250};
 }
 const invalidate=()=>{if(!frame&&!disposed)frame=requestAnimationFrame(()=>{frame=0;render();});};
 controls.addEventListener('change',invalidate);
 controls.addEventListener('start',()=>{orbiting=true;invalidate();});
 controls.addEventListener('end',()=>{orbiting=false;invalidate();});
 function reset(){camera.position.set(38,12,storm?400:330);controls.target.set(0,0,0);controls.update();}
 function resize(){if(!host.clientWidth||!host.clientHeight)return;renderer.setSize(host.clientWidth,host.clientHeight);camera.aspect=host.clientWidth/host.clientHeight;camera.updateProjectionMatrix();invalidate();}
 const observation=new ResizeObserver(resize);observation.observe(host);reset();resize();
 return {reset,point,dispose(){
   if(disposed)return;disposed=true;cancelAnimationFrame(frame);observation.disconnect();controls.dispose();
   renderer.domElement.removeEventListener('webglcontextlost',onLost);renderer.domElement.remove();
   geometry.dispose();scene.traverse(object=>{if(object instanceof THREE.Mesh)object.material.dispose();});
   decal.geometry.dispose();texture.dispose();reliefTexture.dispose();renderer.dispose();renderer.forceContextLoss();
 },paint(base:string,paint:(ctx:CanvasRenderingContext2D)=>void,artwork:(ctx:CanvasRenderingContext2D)=>void){
   const relief=reliefCanvas.getContext('2d')!;relief.clearRect(0,0,1000,1000);relief.save();relief.scale(2,2);artwork(relief);relief.restore();reliefTexture.needsUpdate=true;
   material.color.set(base);const ctx=canvas.getContext('2d')!;ctx.clearRect(0,0,1000,1000);ctx.save();ctx.scale(2,2);paint(ctx);ctx.restore();texture.needsUpdate=true;invalidate();
 }};
}
