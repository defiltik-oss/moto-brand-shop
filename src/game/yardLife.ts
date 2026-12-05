import { avenues,streets,signal, lanes,footpaths,passable,move,type Point } from './yardMap';
export const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const colors=['#ce685c','#689fa6','#c9a35f','#818ab6'];
export function traffic(){
  return lanes.flatMap((route,k)=>Array.from({length:4},(_,i)=>{
    const s=route.length*(i+.19*k)/4;
    return {...route.at(s),s,route,color:colors[(k+i)%4],cruise:5.2+k*.75,speed:4,wait:0,flash:0};
  }));
}
export type Car=ReturnType<typeof traffic>[number];
export function carTouches(p:Point,r:number,c:Car){
  const dx=p.x-c.x,dz=p.z-c.z,cs=Math.cos(c.angle),sn=Math.sin(c.angle);
  return Math.hypot(Math.max(0,Math.abs(dx*cs-dz*sn)-.93),Math.max(0,Math.abs(dx*sn+dz*cs)-2.18))<r;
}
export function driveTraffic(cars:Car[],dt:number,barriers:Point[]){
  for(const c of cars){
    c.wait=Math.max(0,c.wait-dt);c.flash=Math.max(0,c.flash-dt);
    const front=c.route.at(c.s+3.3),ahead=c.route.at(c.s+6);
    const vertical=Math.abs(Math.cos(c.angle))>.9;
    const light=(vertical?streets:avenues).some(localCross=>{
      const cross=localCross+(vertical?Math.round(c.z/246)*246:Math.round(c.x/296)*296);
      const delta=(cross-(vertical?c.z:c.x))*(vertical?Math.cos(c.angle):Math.sin(c.angle));
      const axis=(vertical?avenues:streets).map(n=>n+(vertical?Math.round(c.x/296)*296:Math.round(c.z/246)*246)).find(n=>Math.abs(n-(vertical?c.x:c.z))<4);
      return axis!==undefined&&delta>6&&delta<11&&signal(vertical?axis:cross,vertical?cross:axis,vertical,performance.now()/1000)!=='green';
    });
    const blocked=light||c.wait>0||barriers.some(p=>carTouches(p,1.05,{...c,...front}))||
      cars.some(b=>b!==c&&(carTouches(front,1.4,b)||carTouches(ahead,1.3,b)));
    c.speed=Math.max(0,Math.min(c.cruise,c.speed+(blocked?-12:2.4)*dt));
    const s=c.s+c.speed*dt,next=c.route.at(s);
    if(!barriers.some(p=>carTouches(p,1.02,{...c,...next}))){
      c.s=s;Object.assign(c,next);
    }else c.speed=0;
  }
}
export function crowd(){
  return footpaths.flatMap((route,k)=>Array.from({length:5},(_,i)=>{
    const s=route.length*(.04+i*.2+k*.08);
    return {...route.at(s),route,s,home:s,style:(k+i)%4,pace:.85+i*.09,chase:false,fall:0,vx:0,vz:0,step:i};
  }));
}
export type Walker=ReturnType<typeof crowd>[number];
export function walk(w:Walker,dt:number,player:Point){
  if(w.fall>0){
    move(w,w.vx*dt,w.vz*dt,.3);w.vx*=Math.exp(-6*dt);w.vz*=Math.exp(-6*dt);
    w.fall=Math.max(0,w.fall-dt);return;
  }
  if(w.chase){const d=distance(w,player);if(d>16)w.chase=false;else{w.angle=Math.atan2(player.x-w.x,player.z-w.z);if(d>.6)move(w,Math.sin(w.angle)*dt*3,Math.cos(w.angle)*dt*3,.3);w.step+=dt*10;return}}
  for(const ax of avenues)for(const az of streets){
    const x=ax+Math.round(w.x/296)*296,z=az+Math.round(w.z/246)*246;
    if(Math.abs(w.x-x)>14||Math.abs(w.z-z)>14)continue;
    const vertical=Math.abs(Math.cos(w.angle))>.8;
    const delta=(vertical?z-w.z:x-w.x)*(vertical?Math.cos(w.angle):Math.sin(w.angle));
    if(delta>6&&delta<7&&signal(x,z,vertical,performance.now()/1000)!=='green')return;
  }
  const dest=w.route.at(w.s+w.pace*dt);
  const dx=dest.x-w.x,dz=dest.z-w.z,len=Math.hypot(dx,dz);
  if(len>.25){move(w,dx/len*w.pace*dt,dz/len*w.pace*dt,.28);}
  else if(passable(dest,.28)){Object.assign(w,dest);w.s+=w.pace*dt;}
  else {w.s+=w.pace*dt;}
  w.step+=dt*w.pace*5;
}
export function bump(w:Walker,p:Point,heading:number,speed:number){
  if(w.fall>0||Math.abs(speed)<3||distance(w,p)>1.17)return false;
  w.fall=1.65;const kick=Math.min(12,3+Math.abs(speed)*.62)*Math.sign(speed);
  w.vx=Math.sin(heading)*kick;w.vz=Math.cos(heading)*kick;return true;
}

