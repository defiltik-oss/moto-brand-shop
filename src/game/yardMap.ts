export type Point={x:number;z:number};
export type Rect=Point & {w:number;d:number};
export const limits={x:148+4*296,z:123+4*246};
export const avenues=[-132,-52,36,124],streets=[-105,-32,40,106];
export const start={x:17,z:52}, scooterStart={x:16,z:49.6},bikeStart={x:19.4,z:51.2};
export const blocks: (Rect & {floors:number;tone:number;label:string})[]=[];
function block(x:number,z:number,w:number,d:number,floors:number,tone:number,label=''){
  blocks.push({x,z,w,d,floors,tone,label});
}
for(const [row,z] of [-86,-13,59].entries()){
  for(const [col,x] of [-113,-33,55].entries()){
    if(row===2&&col===1)continue;
    block(x+12,z,24,8,3+(row+col)%3,(row+col)%4,col===0&&row===1?'LIGHTIN':'');
    block(x-4,z+21,8,20,3+(col%2),(row+col+1)%4);
    if(col===2)block(x+40,z+17,17,10,3,1);
  }
}
block(-30,61,22,9,3,1,'ГІМНАЗІЯ 24');block(-38,76,6,19,3,1);
block(9,25,8,4,1,2,'ГАРЯЧИЙ КАКАО');block(5,93,19,6,1,0,'КОВЗАНИ');block(64,21,9,5,1,3,'КАВА');
block(-112,-76,6,5,1,2,'ГАРАЖ');block(-99,-72,6,5,1,2,'ГАРАЖ');
block(90,-84,24,12,2,0,'АТБ');block(85,67,18,9,2,2,'Сільпо');block(-80,72,14,8,1,3,'Аврора');
export const trees:Point[]=[];
for(const x of [-123,-61,-43,27,45,115]){
  for(let z=-93;z<104;z+=12)if(streets.every(s=>Math.abs(s-z)>11)&&blocks.every(b=>Math.abs(b.x-x)>b.w/2+2||Math.abs(b.z-z)>b.d/2+2))trees.push({x,z});
}
export const festive={x:9,z:59};trees.push(festive);
export const lights=[[{x:3,z:53},{x:23,z:53}],[{x:-17,z:66},{x:3,z:66}]];
export const districts=Array.from({length:81},(_,i)=>({x:(i%9-4)*296,z:(Math.floor(i/9)-4)*246}));
export function signal(x:number,z:number,vertical:boolean,time:number){
  const phase=(time+Math.abs(x+z)*.11+(vertical?0:9))%18;
  return phase<7?'green':phase<9?'yellow':'red';
}
export const furniture=districts.flatMap(tile=>[
  {x:tile.x+12,z:tile.z+55,w:2.5,d:.7,kind:'bench'},
  {x:tile.x-108,z:tile.z-75,w:.3,d:8,kind:'fence'},
  {x:tile.x-102,z:tile.z-75,w:10,d:.3,kind:'fence'},
  {x:tile.x-121,z:tile.z-63,w:1.8,d:2,kind:'arch'},
  {x:tile.x-114,z:tile.z-63,w:1.8,d:2,kind:'arch'}
]);
const localProps=spatial(furniture);
const original=blocks.slice(),forest=trees.slice();
for(const district of districts){
  if(!district.x&&!district.z)continue;
  const zone=Math.abs(district.x/296+district.z/246)%4;
  for(const b of original)blocks.push({...b,x:b.x+district.x,z:b.z+district.z,floors:[5,8,1,2][zone],label:zone===3?['АТБ','Сільпо','Аврора','КАВА'][b.tone]:b.label});
  for(const t of forest)trees.push({x:t.x+district.x,z:t.z+district.z});
}
export function spatial<T extends Point>(objects:T[]){
  const cells=new Map<string,T[]>(),size=48;
  for(const o of objects){const k=Math.floor(o.x/size)+','+Math.floor(o.z/size);if(!cells.has(k))cells.set(k,[]);cells.get(k)!.push(o)}
  return function*(p:Point,r:number){for(let x=Math.floor((p.x-r)/size);x<=Math.floor((p.x+r)/size);x++)for(let z=Math.floor((p.z-r)/size);z<=Math.floor((p.z+r)/size);z++)yield* cells.get(x+','+z)||[]}
}
const buildings=spatial(blocks);
const trunks=[...trees,...lights.flat()];
const obstacles=spatial(trunks);
export function passable(p:Point,r:number){
  if(Math.abs(p.x)>limits.x-r||Math.abs(p.z)>limits.z-r)return false;
  const localX=p.x-Math.round(p.x/296)*296,localZ=p.z-Math.round(p.z/246)*246;
  if(Math.abs(localZ)>119-r&&avenues.every(a=>Math.abs(a-localX)>5-r))return false;
  for(const o of localProps(p,7+r))if(Math.abs(p.x-o.x)<o.w/2+r&&Math.abs(p.z-o.z)<o.d/2+r)return false;
  for(const b of buildings(p,24+r)){
    const dx=Math.max(0,Math.abs(p.x-b.x)-b.w/2),dz=Math.max(0,Math.abs(p.z-b.z)-b.d/2);
    if(dx*dx+dz*dz<=r*r)return false;
  }
  for(const t of obstacles(p,r+.3))if(Math.hypot(p.x-t.x,p.z-t.z)<r+.3)return false;return true;
}
export function move(p:Point,dx:number,dz:number,r:number){
  const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.35));
  for(let i=0;i<n;i++){
    if(passable({x:p.x+dx/n,z:p.z},r))p.x+=dx/n;
    if(passable({x:p.x,z:p.z+dz/n},r))p.z+=dz/n;
  }
}
// Straight lanes joined by quarter circles keep turning speed continuous.
export function circuit(left:number,top:number,right:number,bottom:number,r:number){
  const w=right-left-2*r,h=bottom-top-2*r,arc=Math.PI*r/2,length=2*(w+h)+4*arc;
  return {length,at(distance:number){
    let s=((distance%length)+length)%length;
    for(let k=0;k<4;k++){
      const a=k*Math.PI/2,span=k%2?h:w;
      const x=[left+r,right,right-r,left][k],z=[top,top+r,bottom,bottom-r][k];
      const dx=Math.cos(a),dz=Math.sin(a);
      if(s<span)return {x:x+s*dx,z:z+s*dz,angle:Math.atan2(dx,dz)};
      s-=span;
      if(s<arc||k===3){
        const turn=a+s/r;
        return {x:x+span*dx+r*(Math.sin(turn)-Math.sin(a)),z:z+span*dz+r*(Math.cos(a)-Math.cos(turn)),angle:Math.PI/2-turn};
      }
      s-=arc;
    }
    throw new Error('Invalid lane');
  }};
}
export const lanes=[circuit(-134,-107,126,108,6),circuit(-54,-34,38,42,5),circuit(34,-103,122,104,6)];
export const footpaths=[circuit(-63,-45,-41,-20,2),circuit(-45,-23,29,31,3),circuit(-43,49,26,98,2),circuit(46,-23,114,31,3),circuit(-122,-96,-62,-42,3)];



