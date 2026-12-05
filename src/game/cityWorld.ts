import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const cube=new T.BoxGeometry(), wheel=new T.CylinderGeometry(1,1,1,10);
const mats=new Map<string,T.MeshLambertMaterial>();
function part(parent:T.Object3D,x:number,y:number,z:number,w:number,h:number,d:number,color:string,geo:T.BufferGeometry=cube){
  if(!mats.has(color)) mats.set(color,new T.MeshLambertMaterial({color,flatShading:true}));
  const mesh=new T.Mesh(geo,mats.get(color)); mesh.position.set(x,y,z); mesh.scale.set(w,h,d);parent.add(mesh);return mesh;
}
export const catalog=[
  {name:'City 350',price:0,max:12},{name:'Kugoo G2',price:30,max:18},{name:'Sur-Ron',price:65,max:24},
  {name:'Pit 125',price:75,max:23},{name:'W124',price:120,max:27},{name:'G-Class',price:160,max:25},
  {name:'ВАЗ 2106',price:85,max:21},{name:'Лада 2109',price:95,max:22}
];
export function vehicle(id:number,color='#cc6245',accent='#67ded3'){
  const g=new T.Group(), car=id>=4,bike=id>=2;
  for(const z of [-1,1])for(const x of car?[-.85,.85]:[0]){
    const tire=part(g,x,.35,z,.34,car?.23:.15,.34,'#29303b',wheel);tire.rotation.z=Math.PI/2;
    const rim=part(g,x,.35,z,.19,car?.25:.18,.19,accent,wheel);rim.rotation.z=Math.PI/2;
  }
  if(car){
    const suv=id===5,hatch=id===7;
    part(g,0,.72,0,1.8,.68,suv?3.9:3.65,color);
    part(g,0,1.33,hatch||suv?-.34:-.14,1.52,suv?.97:.65,suv||hatch?2.6:1.85,'#42596b');
    part(g,0,suv?1.85:1.69,hatch||suv?-.34:-.14,1.59,.11,suv||hatch?2.63:1.88,color);
    for(const x of [-.6,.6])for(const z of [-1,1])part(g,x,.78,z*(suv?1.96:1.83),.38,.18,.04,z>0?'#fff0a4':'#eb404c');
  }else{
    part(g,0,.39,0,.39,.14,1.98,color);part(g,0,.32,0,.42,.04,1.32,accent);
    part(g,0,.88,.85,.09,1.14,.1,'#566979').rotation.x=-.13;
    part(g,0,1.47,.79,.79,.075,.08,'#394151');
    for(const x of [-.34,.34])part(g,x,1.47,.79,.2,.10,.12,accent);
    part(g,0,1.42,.86,.18,.12,.15,'#fff2af');
    if(bike){part(g,0,.73,0,.41,.56,1.26,color);part(g,0,1.04,-.3,.38,.12,.88,'#343643');}
    if(id===1)part(g,0,.54,-.76,.22,.25,.28,'#cca949');
  }
  // Bake rigid vehicle parts into one draw call with vertex colours.
  const pieces=(g.children as T.Mesh[]).map(mesh=>{
    mesh.updateMatrix();
    const geometry=mesh.geometry.clone().applyMatrix4(mesh.matrix);
    const color=(mesh.material as T.MeshLambertMaterial).color;
    const values=new Float32Array(geometry.attributes.position.count*3);
    for(let i=0;i<values.length;i+=3)color.toArray(values,i);
    geometry.setAttribute('color',new T.BufferAttribute(values,3));
    return geometry;
  });
  const merged=mergeGeometries(pieces)!;
  pieces.forEach(piece=>piece.dispose());
  g.clear();g.add(new T.Mesh(merged,new T.MeshLambertMaterial({vertexColors:true})));
  return g;
}
export function human(style:number){
  const g=new T.Group(),coat=['#dc7047','#417c90','#886383','#b39455'][style%4];
  const torso=part(g,0,1.03,0,.49,.67,.34,coat);
  const head=part(g,0,1.57,0,.35,.38,.34,'#dbab90');
  part(head,0,.43,0,1.1,.32,1.1,coat);
  const legs=[-.14,.14].map(x=>part(g,x,.39,0,.19,.73,.22,'#374256'));
  const arms=[-.32,.32].map(x=>part(g,x,1.02,.05,.16,.58,.18,coat));
  if(style===2)part(g,.39,.63,.08,.31,.34,.18,'#975c36');
  return {g,legs,arms,head,torso};
}
export function sign(label:string,bg:string){
  const c=document.createElement('canvas');c.width=512;c.height=96;
  const ctx=c.getContext('2d')!;ctx.fillStyle=bg;ctx.fillRect(0,0,512,96);ctx.font='bold 66px system-ui';ctx.textAlign='center';ctx.fillStyle=bg==='#ffcc29'?'#252537':'#fff2db';ctx.fillText(label,256,72,495);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  return new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map,side:T.DoubleSide}));
}
export function world(scene:T.Scene){
  const glow=document.createElement('canvas');glow.width=glow.height=64;
  const brush=glow.getContext('2d')!,gradient=brush.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'#ffdc99bb');gradient.addColorStop(1,'#ffc68200');brush.fillStyle=gradient;brush.fillRect(0,0,64,64);
  const pool=new T.MeshBasicMaterial({map:new T.CanvasTexture(glow),transparent:true,depthWrite:false});
  const poolPlane=new T.PlaneGeometry(7,7),drift=new T.IcosahedronGeometry(1,0);
  const staticGroup=new T.Group(),walls:{x:number,z:number,w:number,d:number}[]=[];
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,col:string)=>part(staticGroup,x,y,z,w,h,d,col);
  function solid(x:number,z:number,w:number,d:number,h:number,col:string){walls.push({x,z,w,d});return box(x,h/2,z,w,h,d,col);}
  box(0,-.26,0,320,.48,300,'#c3d4df');
  const points=[[-53,-28],[-22,-43],[23,-37],[52,-12],[48,27],[18,47],[-24,38],[-55,17]];
  const road=new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(x,0,z)),true);
  for(let i=0;i<144;i++){
    const p=road.getPointAt(i/144),next=road.getPointAt((i+1)/144),a=Math.atan2(next.x-p.x,next.z-p.z);
    for(const [w,y,c] of [[12,.015,'#9fabb9'],[9,.05,'#475265']] as const)
      box((p.x+next.x)/2,y,(p.z+next.z)/2,w,.04,p.distanceTo(next)+.55,c).rotation.y=a;
    if(i%3===0)box(p.x,.085,p.z,.14,.02,1.8,'#cbba96').rotation.y=a;
    if(i%8===0){
      const x=p.x-6*Math.cos(a),z=p.z+6*Math.sin(a);
      box(x,2.3,z,.14,4.6,.14,'#424956');box(x,4.65,z,.62,.35,.62,'#ffda91');
      const light=new T.Mesh(poolPlane,pool);light.rotation.x=-Math.PI/2;light.position.set(x,.13,z);scene.add(light);
      part(staticGroup,x+1,.16,z+2,1.9,.61,2.4,'#dce6ee',drift);
    }
  }
  box(0,.055,0,7,.065,98,'#586475').rotation.y=.55;
  const shops=[[-26,-23,'АТБ','#bb3444'],[19,-21,'Сільпо','#d27730'],[32,10,'Аврора','#ffcc29'],[-33,12,'КАВА','#795347']] as const;
  for(const [x,z,label,color] of shops){
    solid(x,z,12,7,4.5,label==='АТБ'?'#405e8a':color);box(x,4.6,z,12.4,.24,7.4,'#e2ebef');
    box(x,1.6,z+3.52,10,2.3,.09,'#82a8ad');
    box(x,3.66,z+3.64,7,1.32,.32,color);
    const s=sign(label,color);s.scale.set(6.9,1.3,1);s.position.set(x,3.66,z+3.82);scene.add(s);
  }
  for(let i=0;i<29;i++){
    const p=road.getPointAt(i/29),x=p.x*1.57,z=p.z*1.65,h=6+i%5*2,w=7+i%4;
    solid(x,z,w,8,h,['#977e79','#87959a','#b19682'][i%3]);box(x,h+.12,z,w+.5,.25,8.5,'#dfebef');
    for(let f=2;f<h;f+=2.7)for(let k=-2;k<=2;k+=2)for(const side of [-1,1])box(x+k,f,z+4.02*side,1,.95,.07,(i+k)%3?'#edc08c':'#596f83');
  }
  solid(-9,10,2,2,2,'#808a95');box(-9,3.4,10,1,3,1,'#526568').rotation.z=.14;
  for(let i=0;i<14;i++){
    const x=-18+i%2*12,z=-10+Math.floor(i/2)*3;
    box(x,1,z,.34,2,.34,'#735d56');part(staticGroup,x,2.6,z,1.4,3,1.4,'#52726a',new T.ConeGeometry(1,1,6));
    if(i%4===0){box(x+2,.55,z,2,.22,.75,'#856959');box(x+2,.28,z,.42,.56,.5,'#495260');}
  }
  for(const x of [-42,37]){
    solid(x,-9,1,3,4,'#a18d87');solid(x+6,-9,1,3,4,'#a18d87');box(x+3,4,-9,7,1,3,'#c4b5ac');
    box(x+.6,1.6,-7,.15,3,.16,'#d56951').rotation.z=-.32;
  }
  box(42,2.8,18,5,.23,2,'#83969b');for(const x of [40,44])box(x,1.4,18,.14,2.8,.14,'#46535f');
  for(let i=0;i<12;i++)solid(-47+i,30,.78,.2,1.25,'#7d8189');
  const ramps=[{x:-4,z:17},{x:24,z:4}];
  for(const r of ramps)box(r.x,.48,r.z,3,.28,5,'#e3edf2').rotation.x=-.22;
  // Combine repeated static meshes into instanced draws.
  staticGroup.updateMatrixWorld(true);
  const batches=new Map<string,T.Mesh[]>();
  for(const child of staticGroup.children as T.Mesh[]){
    const key=child.geometry.type+(child.material as T.Material).uuid;
    if(!batches.has(key))batches.set(key,[]);batches.get(key)!.push(child);
  }
  for(const list of batches.values()){
    const batch=new T.InstancedMesh(list[0].geometry,list[0].material,list.length);
    list.forEach((m,i)=>batch.setMatrixAt(i,m.matrixWorld));scene.add(batch);
  }
  function clear(x:number,z:number,r:number){return Math.abs(x)<98-r&&Math.abs(z)<85-r&&walls.every(b=>Math.hypot(Math.max(0,Math.abs(x-b.x)-b.w/2),Math.max(0,Math.abs(z-b.z)-b.d/2))>r);}
  return {road,clear,ramps,shops};
}
