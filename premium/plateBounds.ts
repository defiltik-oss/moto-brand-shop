type Point={x:number;y:number};
// Coordinates use the registered front-face decal, including the inset below ALEXOV.
export const printableOutline=[[91,124],[412,124],[463,180],[401,310],[252,373],[103,310],[43,180]] as const;
const outline=printableOutline;
export const printablePath=outline.map(([x,y],i)=>(i?'L':'M')+x+' '+y).join(' ')+' Z';
// Erode the printable polygon by the rotated artwork to obtain legal layer centres.
export function placeLayer(cx:number,cy:number,width:number,height:number,angle:number,polygon:readonly (readonly [number,number])[]=outline){
 const c=Math.cos(angle),s=Math.sin(angle);
 function centres(scale:number){
  let result=polygon.map(([x,y])=>({x,y}));
  polygon.forEach(([x,y],i)=>{
   const [u,v]=polygon[(i+1)%polygon.length],nx=y-v,ny=u-x;
   const support=(Math.abs(nx*c+ny*s)*width+Math.abs(-nx*s+ny*c)*height)*scale/2;
   const dist=(p:Point)=>nx*(p.x-x)+ny*(p.y-y)-support;
   const clipped:Point[]=[];
   result.forEach((p,i)=>{const q=result[(i+1)%result.length],a=dist(p),b=dist(q);
    if(a>=0)clipped.push(p);if((a>=0)!==(b>=0))clipped.push({x:p.x+(q.x-p.x)*a/(a-b),y:p.y+(q.y-p.y)*a/(a-b)});});
   result=clipped;
  });return result;
 }
 let fit=1,poly=centres(1);
 if(!poly.length){let lo=0,hi=1;for(let i=0;i<15;i++){const mid=(lo+hi)/2;if(centres(mid).length)lo=mid;else hi=mid;}fit=lo;poly=centres(lo);}
 let nearest={x:cx,y:cy},distance=Infinity,inside=true;
 poly.forEach((p,i)=>{const q=poly[(i+1)%poly.length],dx=q.x-p.x,dy=q.y-p.y;
  if(dx*(cy-p.y)-dy*(cx-p.x)<-1e-7)inside=false;
  const k=Math.max(0,Math.min(1,((cx-p.x)*dx+(cy-p.y)*dy)/(dx*dx+dy*dy||1)));
  const x=p.x+k*dx,y=p.y+k*dy,d=Math.hypot(x-cx,y-cy);if(d<distance){distance=d;nearest={x,y};}
 });return {...(inside?{x:cx,y:cy}:nearest),fit};
}
