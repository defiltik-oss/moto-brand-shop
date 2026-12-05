import * as T from 'three';
import {world,vehicle,human,catalog,sign} from './cityWorld';
import {radio} from './cityRadio';
import {yardAudio} from './yardAudio';

function start(){
  const el=(id:string)=>document.getElementById(id)!;
  const button=(id:string)=>el(id) as HTMLButtonElement;
  const canvas=el('city') as HTMLCanvasElement, renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'low-power'});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.07,120);
  scene.background=new T.Color('#949eaf');scene.fog=new T.FogExp2('#949eaf',.021);
  scene.add(new T.HemisphereLight(0xffecda,0x8997b5,2.1));
  const sun=new T.DirectionalLight(0xffc490,1.7);sun.position.set(-25,18,-10);scene.add(sun);
  const city=world(scene),rider=human(0),player=rider.g;scene.add(player);
  const sounds=yardAudio(button('audio')),skip=radio(el('track'),button('play'));
  button('prev').onclick=()=>skip(-1);button('next').onclick=()=>skip(1);
  const fresh=()=>({jet:0,selected:0,owned:[0],power:{} as Record<number,number>,paint:{} as Record<number,number>,trim:{} as Record<number,number>});
  let save=fresh();try{save={...save,...JSON.parse(localStorage.getItem('night-city-v1')||'{}')}}catch{}
  function persist(){try{localStorage.setItem('night-city-v1',JSON.stringify(save))}catch{}}
  const colors=['#bd5c49','#477589','#d1ae52','#715c95'];
  function model(id:number){return vehicle(id,colors[(save.paint[id]||0)%4],colors[((save.trim[id]||0)+2)%4])}
  let ride=model(save.selected),riding=false,speed=0,yaw=0,heading=0,first=false,pitch=0,height=0,vertical=0,wheelie=0,cooldown=0,noise=0;
  let balance=0,tumble=0;
  scene.add(ride);ride.position.set(1,0,0);
  const lamp=new T.SpotLight(0xffdf9e,38,19,.54,.65,1);
  scene.add(lamp,lamp.target);
  const dialog=document.querySelector('dialog')!,select=el('model') as HTMLSelectElement;
  catalog.forEach((v,i)=>select.add(new Option(v.name+' · '+v.price+' JET',String(i))));
  function info(message=''){el('wallet').textContent=save.jet+' JET · '+catalog[save.selected].name+' '+message;}
  button('garage').onclick=()=>{select.value=String(save.selected);info();dialog.showModal()};
  button('close').onclick=()=>dialog.close();
  function spend(cost:number){if(save.jet<cost){info('· Бракує JET');return false}save.jet-=cost;return true;}
  function rebuild(){
    const next=model(save.selected);next.position.copy(ride.position);next.rotation.y=yaw;scene.remove(ride);
    ride.traverse(node=>{if(node instanceof T.Mesh){node.geometry.dispose();node.material.dispose()}});
    ride=next;scene.add(ride);info();persist();
  }
  button('buy').onclick=()=>{const id=Number(select.value);
    if(!city.clear(ride.position.x,ride.position.z,id>=4?2.18:1.15)){info('· Перестав транспорт на відкриту ділянку');return}
    if(!save.owned.includes(id)){if(!spend(catalog[id].price))return;save.owned.push(id)}
    save.selected=id;rebuild()};
  for(const [key,label,price] of [['paint','Ліврея',6],['trim','Диски / грипси',5],['power','Потужність',15]] as const){
    const b=document.createElement('button');b.textContent=label+' · '+price+' JET';el('tune').append(b);
    b.onclick=()=>{const id=save.selected,n=save[key][id]||0;if(key==='power'&&n>=4){info('· Максимум');return}if(!spend(price))return;save[key][id]=n+1;rebuild()};
  }
  const p=new T.Vector3(),keys=new Set<string>();let sx=0,sy=0;
  function mount(){if(riding){for(const offset of [1.9,-1.9,2.8]){
    const x=p.x+Math.cos(yaw)*offset,z=p.z-Math.sin(yaw)*offset;if(!city.clear(x,z,.36))continue;
    p.set(x,0,z);riding=false;speed=wheelie=0;break}
  }else if(p.distanceTo(ride.position)<4&&city.clear(ride.position.x,ride.position.z,save.selected>=4?2.1:1)){p.copy(ride.position);yaw=ride.rotation.y;riding=true}
    button('mount').textContent=riding?'Вийти · E':'Сісти · E';}
  button('mount').onclick=mount;button('view').onclick=()=>{first=!first;pitch=0};
  window.addEventListener('keydown',e=>{if(dialog.open)return;if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();keys.add(e.code);if(!e.repeat){if(e.code==='KeyE')mount();if(e.code==='KeyV')button('view').click()}});
  window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>{keys.clear();sx=sy=0});
  for(const b of document.querySelectorAll<HTMLButtonElement>('[data-key]')){
    b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.key!)};b.onlostpointercapture=()=>keys.delete(b.dataset.key!);
  }
  const stick=el('stick'),knob=stick.querySelector('i')!;
  function steer(e:PointerEvent){const b=stick.getBoundingClientRect();sx=T.MathUtils.clamp((e.clientX-b.left-b.width/2)/34,-1,1);sy=T.MathUtils.clamp((b.top+b.height/2-e.clientY)/34,-1,1);knob.style.transform='translate('+sx*24+'px,'+(-sy*24)+'px)'}
  stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);steer(e)};stick.onpointermove=e=>{if(stick.hasPointerCapture(e.pointerId))steer(e)};stick.onlostpointercapture=()=>{sx=sy=0;knob.style.transform=''};
  let lastY=0;canvas.onpointerdown=e=>{lastY=e.clientY;canvas.setPointerCapture(e.pointerId)};canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){pitch=T.MathUtils.clamp(pitch+(e.clientY-lastY)*.008,-.7,1.25);lastY=e.clientY}};
  const flakes=new Float32Array(540);for(let i=0;i<flakes.length;i++)flakes[i]=Math.random()*40-20;
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(flakes,3));
  const snow=new T.Points(geometry,new T.PointsMaterial({color:0xffffff,size:.075}));scene.add(snow);
  const marks=new T.InstancedMesh(new T.BoxGeometry(.14,.018,.68),new T.MeshBasicMaterial({color:0x919fac}),180);marks.count=0;marks.frustumCulled=false;scene.add(marks);let mark=0,markDist=0;
  const crowd=Array.from({length:24},(_,i)=>{
    const style=i%3===0?2:i%4,body=human(style),shop=city.shops[i%4],home=new T.Vector3(shop[0]+(i%6-2.5)*1.4,0,shop[1]+5+i%3);
    body.g.position.copy(home);body.g.scale.setScalar(.88+i%5*.05);scene.add(body.g);
    const alert=sign('!','#b43c34');alert.scale.set(.46,.46,1);alert.position.y=2.12;body.g.add(alert);alert.visible=false;
    return {body,home,alert,granny:style===2,fall:0,chase:0,kick:new T.Vector3(),cool:0};
  });
  const traffic=Array.from({length:8},(_,i)=>{const g=vehicle(4+i%4,colors[i%4]);scene.add(g);return {g,t:i/8}});
  const signal=new T.Mesh(new T.SphereGeometry(.28,8,6),new T.MeshBasicMaterial({color:0xff4444}));signal.position.copy(city.road.getPointAt(.25));signal.position.x+=4;signal.position.y=3;scene.add(signal);
  const parcel=new T.Mesh(new T.BoxGeometry(.75,.75,.75),new T.MeshLambertMaterial({color:0xffbc30,emissive:0x694013}));scene.add(parcel);
  let target=0,delivery=0;function place(){const s=city.shops[target];parcel.position.set(s[0],.9,s[1]+5)}place();
  const coins:T.Mesh[]=[];const coinGeo=new T.OctahedronGeometry(.31),gold=new T.MeshBasicMaterial({color:0xffcf43});
  const mint=(n:number)=>{save.jet+=n;persist();sounds.chirp(940,.19)};
  const camGoal=new T.Vector3(),look=new T.Vector3(),work=new T.Object3D();let last=0,time=0,camYaw=0,frame=0;
  function resize(){renderer.setPixelRatio(Math.min(devicePixelRatio,1.35,1000/innerHeight));renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()}resize();window.addEventListener('resize',resize);
  function tick(ms:number){
    frame=requestAnimationFrame(tick);const dt=Math.min(.04,(ms-last)/1000||.016);last=ms;if(dialog.open)return;time+=dt;
    const held=(a:string,b:string)=>Number(keys.has(a)||keys.has(b));
    const turn=T.MathUtils.clamp(sx+held('KeyD','ArrowRight')-held('KeyA','ArrowLeft'),-1,1);
    const gas=T.MathUtils.clamp(sy+held('KeyW','ArrowUp')-held('KeyS','ArrowDown'),-1,1),car=save.selected>=4;
    const max=riding?catalog[save.selected].max+(save.power[save.selected]||0)*2:keys.has('ShiftLeft')?8:5;
    speed=T.MathUtils.damp(speed,keys.has('Space')?0:gas*(gas<0?max*.45:max),riding?(keys.has('Space')?7:1.2):10,dt);
    yaw-=turn*dt*(riding?1.65:2.7)*(speed<-.3?-1:1);
    heading+=Math.atan2(Math.sin(yaw-heading),Math.cos(yaw-heading))*(1-Math.exp(-dt*(riding&&car?3:16)));
    const r=riding?(car?2.18:1.15):.35;
    const clear=(x:number,z:number)=>city.clear(x,z,r)&&traffic.every(v=>Math.hypot(x-v.g.position.x,z-v.g.position.z)>r+1.9);
    const x=p.x+Math.sin(heading)*speed*dt,z=p.z+Math.cos(heading)*speed*dt;
    if(clear(x,p.z))p.x=x;if(clear(p.x,z))p.z=z;
    cooldown=Math.max(0,cooldown-dt);
    if(riding&&speed>6&&!height&&!cooldown&&city.ramps.some(a=>Math.abs(a.x-p.x)<1.65&&Math.abs(a.z-p.z)<2.4)){vertical=5.8;height=.04;cooldown=1.5}
    if(height){height=Math.max(0,height+vertical*dt);vertical-=10*dt;if(!height)sounds.chirp(100,.18)}
    if(riding&&!car&&speed>3&&keys.has('KeyF')&&!cooldown){
      wheelie+=dt;balance+=dt*(.13+.045*wheelie+turn*.8);
      if(Math.abs(balance)>=1){wheelie=balance=0;speed=0;cooldown=tumble=1.25;sounds.chirp(85,.2)}
    }else if(wheelie){if(wheelie>.7)mint(Math.floor(wheelie*2));wheelie=balance=0;sounds.chirp(145,.1)}
    tumble=Math.max(0,tumble-dt);
    const lift=tumble?Math.PI*2*(1-tumble/1.25):Math.min(.85,wheelie*.48);
    if(riding){ride.position.set(p.x,height+Math.sin(lift),p.z);ride.rotation.order='YXZ';ride.rotation.set(-lift,yaw,turn*.09);markDist+=Math.abs(speed)*dt;
      if(markDist>.65&&!height){markDist=0;work.position.set(p.x,.105,p.z);work.rotation.y=yaw;work.updateMatrix();marks.setMatrixAt(mark++%180,work.matrix);marks.count=Math.min(180,mark);marks.instanceMatrix.needsUpdate=true;}}
    lamp.visible=riding;lamp.position.set(p.x+Math.sin(yaw)*1.8,height+1.1,p.z+Math.cos(yaw)*1.8);lamp.target.position.set(p.x+Math.sin(yaw)*11,height,p.z+Math.cos(yaw)*11);
    player.position.set(p.x,height+Math.sin(lift)+(riding?(car?.67:.35):0),p.z);player.rotation.y=yaw;
    player.visible=!(riding&&car);rider.head.visible=!first;rider.torso.visible=!first;
    rider.legs.forEach((m,i)=>m.rotation.x=riding?-.55:Math.sin(time*Math.abs(speed)*2+i*Math.PI)*.55);
    rider.arms.forEach((m,i)=>{m.rotation.x=riding?-1.15:-.44+Math.sin(time*9+i*Math.PI)*Math.min(.42,Math.abs(speed)*.08);m.position.z=first?.22:.05});
    for(const [i,n] of crowd.entries()){
      const g=n.body.g,dist=g.position.distanceTo(p);n.cool=Math.max(0,n.cool-dt);
      if(!n.cool&&riding&&Math.abs(speed)>3&&dist<1.55){
        n.cool=4;n.fall=1.15;n.kick.set(Math.sin(yaw),0,Math.cos(yaw)).multiplyScalar(4);n.chase=n.granny?7:0;
        if(n.granny){noise=Math.min(3,noise+1);for(const delay of [0,90,180])setTimeout(()=>sounds.chirp(810,.065),delay)}
        const coin=new T.Mesh(coinGeo,gold);coin.position.copy(g.position);coin.position.y=.7;scene.add(coin);coins.push(coin);
      }
      if(n.fall>0){n.fall-=dt;g.rotation.z=Math.min(1.4,Math.max(0,n.fall)*5);const nx=g.position.x+n.kick.x*dt,nz=g.position.z+n.kick.z*dt;if(city.clear(nx,nz,.35))g.position.set(nx,0,nz);continue}
      g.rotation.z=0;
      if(n.chase){
        let hidden=dist>11;
        for(let s=1;!hidden&&s<dist;s+=1.5)hidden=!city.clear(g.position.x+(p.x-g.position.x)*s/dist,g.position.z+(p.z-g.position.z)*s/dist,.05);
        n.chase=hidden?Math.max(0,n.chase-dt):7;
        n.body.arms[0].rotation.z=n.chase<1?Math.sin(time*12)*.8:0;
      }
      n.alert.visible=n.chase>0;
      const tx=n.chase?p.x:n.home.x+Math.sin(time*.29+i)*2.6,tz=n.chase?p.z:n.home.z;
      const a=Math.atan2(tx-g.position.x,tz-g.position.z),step=dt*(n.chase?3+noise:.86);
      if(Math.hypot(tx-g.position.x,tz-g.position.z)>.15){g.rotation.y=a;const nx=g.position.x+Math.sin(a)*step,nz=g.position.z+Math.cos(a)*step;if(city.clear(nx,g.position.z,.36))g.position.x=nx;if(city.clear(g.position.x,nz,.36))g.position.z=nz}
      n.body.legs.forEach((m,k)=>m.rotation.x=Math.sin(time*(n.chase?11:5)+k*Math.PI+i)*.42);
      if(n.chase&&dist<1.4&&!n.cool){n.body.arms[1].rotation.x=-1.45;speed*=.3;n.cool=2;sounds.chirp(160)}else n.body.arms[1].rotation.x=n.cool>1.55?-1.2:0;
    }
    if(!crowd.some(n=>n.chase))noise=0;
    for(let i=coins.length-1;i>=0;i--){const c=coins[i];c.rotation.y+=dt*2;if(c.position.distanceTo(p)<1.65){scene.remove(c);coins.splice(i,1);mint(2)}}
    const red=time%12<5;signal.material.color.setHex(red?0xff4949:0x76edaa);
    traffic.forEach((v,i)=>{const stop=red&&v.t>.232&&v.t<.25;const next=(v.t+(stop?0:dt*.022))%1,q=city.road.getPointAt(next);
      if(q.distanceTo(p)>r+2&&city.clear(q.x,q.z,2)&&!traffic.some(other=>other!==v&&other.g.position.distanceTo(q)<3.9)){v.t=next;v.g.position.copy(q);const d=city.road.getTangentAt(next);v.g.rotation.y=Math.atan2(d.x,d.z)}
    });
    parcel.rotation.y+=dt;if(parcel.position.distanceTo(p)<2){if(delivery){mint(18);delivery=0}else delivery=55;target=(target+1+Math.floor(Math.random()*3))%4;place()}
    if(delivery)delivery=Math.max(0,delivery-dt);
    snow.position.set(p.x,9,p.z);for(let i=1;i<flakes.length;i+=3){flakes[i]-=dt*2.1;if(flakes[i]<-10)flakes[i]+=30}geometry.attributes.position.needsUpdate=true;
    const diff=Math.atan2(Math.sin(yaw-camYaw),Math.cos(yaw-camYaw));camYaw+=diff*(first?1:1-Math.exp(-dt*(height?2:6)));
    const dx=Math.sin(camYaw),dz=Math.cos(camYaw),eye=player.position.y+(riding?(car?1.02:1.42):1.62);
    if(first){camGoal.set(p.x+dx*.02,eye,p.z+dz*.02);camera.position.copy(camGoal);look.set(p.x+dx*3,eye-.55-Math.tan(pitch)*2,p.z+dz*3)}
    else{let dist=riding?6.7:4.4;for(let d=.4;d<dist;d+=.35)if(!city.clear(p.x-dx*d,p.z-dz*d,.2)){dist=d-.25;break}
      camGoal.set(p.x-dx*dist,eye+1.25,p.z-dz*dist);camera.position.lerp(camGoal,1-Math.exp(-dt*12));look.set(p.x+dx*2,eye-.35,p.z+dz*2)}
    camera.lookAt(look);camera.rotateZ(turn*Math.min(.035,Math.abs(speed)*.002));camera.fov=T.MathUtils.damp(camera.fov,62+Math.abs(speed)*.46,4,dt);camera.updateProjectionMatrix();
    sounds.update(Math.abs(speed),riding,save.selected>=2,turn,keys.has('Space'));
    el('hud').textContent=save.jet+' JET   ·   '+Math.round(Math.abs(speed)*3.6)+' км/год   '+ '★'.repeat(noise)+(wheelie?'   Стант '+wheelie.toFixed(1)+' с · Нахил '+Math.round(balance*100)+'%':'');
    el('mission').textContent=(delivery?'Достав до ':'Посилка · ')+city.shops[target][2]+' · '+Math.round(parcel.position.distanceTo(p))+' м'+(delivery?' · '+Math.ceil(delivery)+' с':'');
    renderer.render(scene,camera);
  }
  traffic.forEach(v=>v.g.position.copy(city.road.getPointAt(v.t)));
  camera.position.set(0,3,-4);frame=requestAnimationFrame(tick);
  document.addEventListener('visibilitychange',()=>{cancelAnimationFrame(frame);keys.clear();if(!document.hidden){last=performance.now();frame=requestAnimationFrame(tick)}});
}
try{start()}catch(err){document.getElementById('hud')!.textContent='Не вдалося відкрити 3D-місто. Перевірте підтримку WebGL 2.';console.error(err)}

