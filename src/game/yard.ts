import { start, scooterStart, bikeStart, move, passable, type Point } from './yardMap';
import { scene, type Puff } from './yardScene';
import { yaw, tilt } from './yardArt';
import { traffic, crowd, carTouches, driveTraffic, walk, bump } from './yardLife';
import { yardAudio } from './yardAudio';

import {menu,save,store,models,reward,advance} from './winterMenu';
function game(){
  const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
  const canvas=el<HTMLCanvasElement>('yard-scene'), action=el<HTMLButtonElement>('yard-action');
  const render=scene(canvas,el('yard-map')),sound=yardAudio(el('yard-audio'));
  let cars=traffic(),people=crowd(),hits=0,sectorX=0,sectorZ=0;
  function populate(x:number,z:number){
    sectorX=x;sectorZ=z;cars=traffic();people=crowd();
    for(const actor of [...cars,...people]){
      const route=actor.route;
      actor.route={length:route.length,at(s:number){const point=route.at(s);return {...point,x:point.x+x,z:point.z+z}}};
      actor.x+=x;actor.z+=z;
    }
  }
  const puffs:Puff[]=[];
  let wheelie=0, comboUntil=0;
  const pad=el('yard-stick'),handle=el('yard-handle'),status=el('yard-status'),mode=el('yard-mode');
  const vehicles=[{name:(save.model>=2?'Sur-Ron':'Kugoo G2') as 'Sur-Ron'|'Kugoo G2',home:scooterStart,p:{...scooterStart},angle:2.15}];
  let ride:typeof vehicles[number]|undefined;
  const p={...start},keys=new Set<string>(),reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let angle=2.15,speed=0,sx=0,sy=0,pointer:number|undefined,last=0,step=0,frame=0,lastMap=0;
  const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
  const clearAt=(q:Point,r:number,ignore=ride)=>passable(q,r)&&!cars.some(c=>carTouches(q,r,c))&&vehicles.every(v=>v===ignore||distance(q,v.p)>r+.85);
  const near=()=>vehicles.filter(v=>distance(p,v.p)<3.6).sort((a,b)=>distance(p,a.p)-distance(p,b.p));
  const choices=el('yard-choices');
  function controls(){
    const nearby=near();choices.hidden=!!ride||nearby.length<2;
    for(const b of choices.querySelectorAll('button'))b.disabled=!nearby.some(v=>v.name===b.value);
    action.hidden=!choices.hidden;action.disabled=!ride&&!nearby.length;
    action.textContent=ride?'Злізти':nearby[0]?.name||'Сісти';
    mode.textContent=(ride?models[save.model]:'Пішки')+' · '+save.jet+' JET'+(wheelie?' · '+wheelie.toFixed(1)+' с':'');
    status.textContent=save.secret&&distance(p,{x:-101,z:-80})<4?'Секрет району знайдено':ride?Math.round(Math.abs(speed)*3.6)+' км/год':nearby.length?'Обери транспорт':'Поділля';
  }
  function interact(name?:string){
    if(ride){
      for(const delta of [Math.PI/2,-Math.PI/2,Math.PI,0]){
        const q={x:p.x+Math.sin(angle+delta)*1.6,z:p.z+Math.cos(angle+delta)*1.6};
        if(!clearAt(q,.34))continue;
        Object.assign(ride.p,p);ride.angle=angle;ride=undefined;Object.assign(p,q);speed=0;sound.chirp(270);break;
      }
    }else{
      const v=near().find(item=>!name||item.name===name);
      if(v&&clearAt(v.p,1.06,v)){ride=v;Object.assign(p,v.p);angle=v.angle;speed=0;sound.chirp(560);}
    }
    controls();
  }
  action.onclick=()=>interact();
  choices.querySelectorAll('button').forEach(b=>b.onclick=()=>interact(b.value));
  function reset(){
    ride=undefined;Object.assign(p,start);angle=2.15;speed=step=0;
    for(const v of vehicles){Object.assign(v.p,v.home);v.angle=angle;}
    last=0;cars=traffic();people=crowd();puffs.length=0;hits=0;controls();
  }
  const stunt=el('stunt');stunt.onpointerdown=e=>{stunt.setPointerCapture(e.pointerId);keys.add('Space')};stunt.onlostpointercapture=()=>keys.delete('Space');
  const motionKeys=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','Space'];
  window.addEventListener('keydown',e=>{
    if(document.body.dataset.play!=='true'||document.querySelector('#mascot-closet[open]')||e.ctrlKey||e.altKey||e.metaKey)return;
    if(!e.repeat&&['KeyE','Digit1','Digit2'].includes(e.code))interact(e.code==='Digit1'?'Kugoo G2':e.code==='Digit2'?'Sur-Ron':undefined);
    if(!motionKeys.includes(e.code))return;
    e.preventDefault();keys.add(e.code);
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  const clear=()=>{pointer=undefined;sx=sy=0;handle.style.transform='';keys.clear();};
  window.addEventListener('blur',clear);
  document.addEventListener('alexov:mascot-open',clear);
  function stick(e:PointerEvent){
    const b=pad.getBoundingClientRect(),r=b.width*.33,x=(e.clientX-b.left-b.width/2)/r,y=(e.clientY-b.top-b.height/2)/r;
    const m=Math.max(1,Math.hypot(x,y));sx=x/m;sy=-y/m;handle.style.transform='translate('+sx*r+'px,'+(-sy*r)+'px)';
  }
  pad.onpointerdown=e=>{if(pointer!==undefined)return;pointer=e.pointerId;pad.setPointerCapture(pointer);stick(e);};
  pad.onpointermove=e=>{if(e.pointerId===pointer)stick(e);};
  pad.onlostpointercapture=clear;
  const held=(a:string,b:string)=>Number(keys.has(a)||keys.has(b));
  function spray(at:Point,count:number){
    for(let i=0;i<(reduce.matches?3:count)&&puffs.length<60;i++){
      const a=Math.random()*Math.PI*2;
      puffs.push({...at,y:.2,vx:Math.sin(a)*2.6,vz:Math.cos(a)*2.6,vy:1+Math.random()*3,life:.4+Math.random()*.35});
    }
  }
  function tick(now:number){
    frame=requestAnimationFrame(tick);
    const dt=last?Math.min(.065,(now-last)/1000):0;last=now;
    const steer=Math.max(-1,Math.min(1,sx+held('KeyD','ArrowRight')-held('KeyA','ArrowLeft')));
    const throttle=Math.max(-1,Math.min(1,sy+held('KeyW','ArrowUp')-held('KeyS','ArrowDown')));
    const bike=ride?.name==='Sur-Ron',brake=throttle<0&&speed>0;
    if(ride){
      const desired=throttle*(throttle<0?3:10+save.model*3+save.power*1.6);
      const rate=brake?23:throttle?(8+save.model+save.power):4.5;
      speed+=Math.sign(desired-speed)*Math.min(Math.abs(desired-speed),rate*dt);
      angle-=steer*dt*(2.6-Math.min(1,Math.abs(speed)/18)*1.05)*Math.min(1,.28+Math.abs(speed))*(speed<-.1?-1:1);
    }else{
      if(Math.hypot(steer,throttle)>.12)angle=yaw+Math.atan2(steer,-throttle/tilt);
      speed=Math.min(1,Math.hypot(steer,throttle))*5.3;
    }
    const prev={...p},r=ride?(bike?1.06:.81):.34;
    move(p,Math.sin(angle)*speed*dt,Math.cos(angle)*speed*dt,r);
    const touched=cars.find(c=>carTouches(p,r,c));
    if(touched&&ride&&Math.abs(speed)>2&&touched.flash<=0){
      touched.wait=1.4;touched.flash=1;sound.chirp(134,.14);spray(p,8);speed*=-.16;
    }
    if(!clearAt(p,r))Object.assign(p,prev);
    const sector={x:Math.round(p.x/296)*296,z:Math.round(p.z/246)*246};
    if(sector.x!==sectorX||sector.z!==sectorZ)populate(sector.x,sector.z);
    driveTraffic(cars,dt,[p,...vehicles.filter(v=>v!==ride).map(v=>v.p)]);
    for(const w of people){
      walk(w,dt,p);
      if(ride&&bump(w,p,angle,speed)){
        hits=now<comboUntil?hits+1:1;comboUntil=now+5000;reward(Math.min(hits,4),hits*3);if(w.style===0){w.chase=true;for(const delay of [0,90,180])setTimeout(()=>sound.chirp(990,.07),delay)}else sound.chirp(207,.13);spray(w,12);speed*=.87;
      }
    }
    for(let i=puffs.length-1;i>=0;i--){
      const f=puffs[i];f.life-=dt;f.x+=f.vx*dt;f.z+=f.vz*dt;
      f.y=Math.max(0,f.y+f.vy*dt);f.vy-=11*dt;
      if(f.life<=0)puffs.splice(i,1);
    }
    const travel=distance(prev,p);
    if(ride&&dt>0&&travel<Math.abs(speed)*dt*.22)speed*=.55;
    if(ride){Object.assign(ride.p,p);ride.angle=angle;}
    if(ride&&speed>3&&keys.has('Space')&&wheelie>=0){wheelie+=dt;advance(0,travel);if(wheelie>4.5-Math.abs(steer)){wheelie=-1;speed*=.35}}
    else if(!keys.has('Space')||!ride){if(wheelie>.5)reward(Math.ceil(wheelie),Math.round(wheelie*5));wheelie=0}
    advance(1,travel);
    if(Math.abs(p.x-sectorX-64)<18&&Math.abs(p.z-sectorZ-21)<18)advance(2,dt);
    if(!save.secret&&distance(p,{x:-101,z:-80})<4){save.secret=true;reward(12,50,3);status.textContent='Секрет району знайдено';el('notice').textContent=status.textContent}
    step+=travel*2.7;
    sound.update(Math.abs(speed),!!ride,bike,steer,brake);
    if(travel>.015&&!ride&&Math.floor(step)%3===0&&Math.floor(step-travel*2.7)!==Math.floor(step))sound.chirp(160,.035);
    if(now-lastMap>140||!dt){controls();lastMap=now;}
    render({...p,angle,step,ride:ride?.name},vehicles.map(v=>({...v.p,angle:v.angle,name:v.name})),cars,people,puffs,speed,dt,now,Math.max(0,wheelie));
  }
  reset();
  const visibility=()=>{cancelAnimationFrame(frame);clear();last=0;if(!document.hidden&&document.body.dataset.play==='true')frame=requestAnimationFrame(tick);};
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('ride-start',()=>{vehicles[0].name=save.model>=2?'Sur-Ron':'Kugoo G2';visibility()});
  window.addEventListener('ride-pause',()=>{sound.update(0,false,false,0,false);visibility()});
  render({...p,angle,step},vehicles.map(v=>({...v.p,angle:v.angle,name:v.name})),cars,people,[],0,0,0,0);
  menu();
}
try{game();}catch(error){
  document.getElementById('yard-status')!.textContent='Не вдалося запустити гру. Перезавантажте сторінку.';
  console.error('Podillia',error);
}



