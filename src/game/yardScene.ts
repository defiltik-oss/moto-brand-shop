import {save} from "./winterMenu";
import {furniture,signal,districts,spatial, avenues,streets,blocks,lights,trees,festive,start,type Point } from './yardMap';
import { canvas,co,si,yaw,tilt,rise,project,oval,line,vehicleFrame,type Model } from './yardArt';
import { type Car,type Walker } from './yardLife';
type G=CanvasRenderingContext2D;
type RideSprite=Point & {angle:number;name:Model};
type Rider=Point & {angle:number;step:number;ride?:Model};
export type Puff=Point & {y:number;vx:number;vz:number;vy:number;life:number};
const snow='#d2e5e4',ink='#35404e';
function rng(seed:number){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);}
function paintGround(){
  const c=canvas(1550,1290),g=c.getContext('2d')!,random=rng(48);
  g.scale(5,5);g.translate(155,129);
  g.fillStyle=snow;g.fillRect(-155,-129,310,258);
  for(let i=0;i<1800;i++){
    const x=random()*310-155,z=random()*258-129;
    oval(g,x,z,.3+random()*1.5,.18+random()*.6,i%3?'#c4dbdb':'#eaf3e9');
  }
  const roads=(width:number,col:string)=>{
    for(const x of avenues)line(g,x,-115,x,116,width,col);
    for(const z of streets)line(g,-141,z,138,z,width,col);
  };
  for(const z of streets)line(g,-149,z,149,z,12,'#596479');
  for(const x of avenues)line(g,x,-124,x,124,12,'#596479');
  roads(19,'#a3b8bd');roads(18.4,'#ddd5c5');roads(13,'#f6f0dd');roads(12.4,'#596479');
  g.setLineDash([2.8,3.8]);roads(.13,'#e4cfa9');g.setLineDash([]);
  for(const x of avenues)for(const z of streets){
    g.fillStyle='#596479';g.fillRect(x-6,z-6,12,12);
    for(let i=-4.6;i<=5;i+=1.65){
      g.fillStyle='#e7dfc9';g.fillRect(x+i,z+7,.66,2);g.fillRect(x-9,z+i,2,.66);
    }
  }
  // Service courts have two entrances onto adjacent streets.
  for(let row=0;row<3;row++)for(let col=0;col<3;col++){
    if(row===2&&col===1)continue;
    const x=avenues[col],z=streets[row],right=avenues[col+1],bottom=streets[row+1];
    for(const [width,color] of [[5.4,'#f3ebd9'],[4.9,'#97a6aa']] as const){
      line(g,x+6,z+50,right-16,z+50,width,color);
      line(g,right-16,z+50,right-16,bottom-6,width,color);
    }
  }
  // Windrows along the curb, joints in the paving and pale wheel tracks.
  for(const z of streets){
    for(let x=-140;x<137;x+=2.5){
      if(avenues.some(a=>Math.abs(a-x)<10))continue;
      for(const side of [-1,1]){
        g.fillStyle='#abaeaa';g.fillRect(x,z+side*8,.08,1.1);
        if(random()>.4)oval(g,x,z+side*6.08,random()*1.6+.3,.16+random()*.25,'#e6eadd');
      }
    }
    for(const offset of [-3.9,-2.2,2.2,3.9])line(g,-139,z+offset,137,z+offset,.09,'#748093');
  }
  for(const x of avenues)for(let z=-113;z<115;z+=3){
    if(streets.every(a=>Math.abs(a-z)>10))oval(g,x+6.12,z,random()*.3+.1,random()*1.3+.2,'#e5eade');
  }
  for(const b of blocks){
    g.fillStyle='#b5c7c7';g.fillRect(b.x-b.w/2-1,b.z-b.d/2-1,b.w+2,b.d+3);
    g.fillStyle='#e7dfca';g.fillRect(b.x-1.1,b.z+b.d/2,2.2,4.5);
  }
  // Stadium and the small ice oval at its northern entrance.
  g.fillStyle='#b86859';g.beginPath();g.roundRect(-23,68,45,20,9);g.fill();
  for(let k=1;k<=3;k++){g.lineWidth=.13;g.strokeStyle='#f2d9bc';g.beginPath();g.roundRect(-23+k*.7,68+k*.7,45-k*1.4,20-k*1.4,9-k*.7);g.stroke();}
  g.fillStyle='#739c86';g.fillRect(-15,71,28,14);g.strokeStyle='#f2eaca';g.strokeRect(-15,71,28,14);line(g,-1,71,-1,85,.12,'#f2eaca');
  oval(g,8,59,9,4,'#aac6cc');oval(g,8,58.8,8.7,3.75,'#92c4ce');
  for(let i=0;i<14;i++){const x=2+random()*10,z=57.6+random()*2;line(g,x,z,x+1.5,z-.35,.12,'#cae4e2');}
  for(const z of [-123,119]){
    g.fillStyle='#57838e';g.fillRect(-149,z,298,4);
    for(const x of avenues){g.fillStyle='#5d6776';g.fillRect(x-5,z,10,4);for(const side of [-5,5])line(g,x+side,z,x+side,z+4,.35,'#b4c5c5')}
  }
  // Bake the tilted ground once, so mobile canvases only copy the visible rectangle.
  const u=5, atlas=canvas(1910,1010),a=atlas.getContext('2d')!;
  a.setTransform(u*co,u*si*tilt,-u*si,u*co*tilt,atlas.width/2,atlas.height/2);
  a.drawImage(c,-155,-129,310,258);
  return atlas;
}
type Sprite={image:HTMLCanvasElement;left:number;top:number;units:number};
function building(b:typeof blocks[number]):Sprite{
  const u=5,H=b.floors*2.8,W=b.w,D=b.d;
  const left=-(W*co+D*si)/2-2,top=-(W*si+D*co)*tilt/2-H*rise-4;
  const c=canvas((-2*left+2)*u,(-top+(W*si+D*co)*tilt/2+3)*u),g=c.getContext('2d')!;
  g.scale(u,u);g.translate(-left,-top);
  const palette=['#ddae88','#edc194','#a7b7ad','#b5abae'],accent=['#af534a','#ca684b','#508c88','#97757d'];
  function wall(x:number,z:number,dx:number,dz:number,len:number,side:boolean){
    const p=project(x,z,H);g.save();g.transform(dx*co-dz*si,(dx*si+dz*co)*tilt,0,rise,p.x,p.y);
    g.fillStyle=side?'#b3928a':palette[b.tone];g.fillRect(0,0,len,H);
    g.fillStyle=accent[b.tone];g.fillRect(len*.24,0,len*.14,H);
    const count=Math.max(2,Math.floor(len/2.85));
    for(let row=0;row<b.floors;row++)for(let col=0;col<count;col++){
      const x=(col+.19)*len/count,y=row*2.8+.52,w=len/count*.6,balcony=col%3===1;
      g.fillStyle='#f1d9b9';g.fillRect(x-.1,y-.1,w+.2,1.67);
      g.fillStyle=(row*3+col+b.tone)%5===0?'#f4c480':side?'#566675':'#688392';g.fillRect(x,y,w,1.40);
      g.fillStyle='#414e5c';g.fillRect(x+w/2,y,.09,1.4);
      if(balcony){g.fillStyle='#73848a';g.fillRect(x-.16,y+1.15,w+.32,.56);g.fillStyle='#e8ede0';g.fillRect(x-.2,y+1.12,w+.4,.12);}
    }
    g.fillStyle='#788087';g.fillRect(0,H-.45,len,.45);
    if(!side){
      if(b.x===-101&&b.z===-86){
        g.strokeStyle='#84466c';g.lineWidth=.13;g.beginPath();g.moveTo(1,H-2.7);g.bezierCurveTo(.4,H-.2,3.7,H-.3,3.2,H-2.6);g.bezierCurveTo(2.8,H-.1,6.2,H-.4,5.6,H-2.8);g.stroke();
      }
      g.fillStyle='#404e59';g.fillRect(len*.48,H-2.1,1.45,2.1);
      if(b.label){const w=Math.min(len-1,b.label.length*1.06);g.fillStyle='#245765';g.fillRect(.5,H-3,w,1.45);g.fillStyle='#fff0c9';g.font='bold 1px sans-serif';g.fillText(b.label,.8,H-1.94,w-.5);}
    }
    g.restore();
  }
  wall(W/2,-D/2,0,1,D,true);wall(-W/2,D/2,1,0,W,false);
  if(b.label&&b.floors===1){
    const p=project(-W/2,D/2,H-.42);
    g.save();g.transform(co,si*tilt,-si,co*tilt,p.x,p.y);
    for(let k=0;k<W;k+=.55){g.fillStyle=Math.round(k/.55)%2?'#f6d9a5':'#af524e';g.fillRect(k,0,.56,1.55);}
    g.restore();
  }
  const p=project(-W/2,-D/2,H);
  g.save();g.transform(co,si*tilt,-si,co*tilt,p.x,p.y);
  g.fillStyle='#74838d';g.fillRect(0,0,W,D);g.fillStyle='#f1f3e6';g.fillRect(.15,.15,W-.3,D-.5);
  g.fillStyle='#c3d3d5';g.fillRect(.65,.65,W-1.3,D-1.3);
  for(let x=2;x<W-2;x+=4.2){g.fillStyle='#e3ebe2';g.fillRect(x,1,.16,D-2);}
  for(let x=2;x<W-2;x+=7){g.fillStyle='#788895';g.fillRect(x,1.6,2.5,1.7);g.fillStyle='#eaf0e6';g.fillRect(x-.25,1.3,2.6,1.45);}
  g.restore();return {image:c,left,top,units:u};
}
function pine(decor:boolean,seed:number):Sprite{
  const u=9,c=canvas(67,94),g=c.getContext('2d')!,random=rng(seed);
  g.translate(33,87);g.scale(u,u);
  g.fillStyle='#7d6155';g.fillRect(-.23,-1.6,.46,1.65);
  for(let k=0;k<6;k++){
    const w=2.6-k*.37,base=-1-k*.92;
    for(let j=0;j<10;j++){
      const x=(j-4.5)*w/5,y=base-.33*Math.abs(j-4.5);
      g.fillStyle=j<5?'#437c76':'#366866';g.beginPath();g.moveTo(x-w*.34,y);g.lineTo(x+.02,base-2.2);g.lineTo(x+w*.36,y+.13);g.fill();
      g.fillStyle='#bfd9ce';g.beginPath();g.moveTo(x-w*.28,y-.37);g.lineTo(x,base-2.12);g.lineTo(x+w*.22,y-.54);g.fill();
    }
    if(decor)for(let j=0;j<5;j++)oval(g,(random()-.5)*w*1.7,base-random()*.63,.12,.15,['#ffd176','#e66451','#7ecbd2'][j%3]);
  }
  if(decor)oval(g,0,-7.94,.23,.27,'#ffd16a');
  return {image:c,left:-33/u,top:-87/u,units:u};
}
export function scene(canvasEl:HTMLCanvasElement,mapCanvas:HTMLCanvasElement){
  const g=canvasEl.getContext('2d',{alpha:false})!,ground=paintGround(),head=new Image();
  head.src=canvasEl.dataset.mascot!;
  const library=new Map<string,Sprite>();
  const fixed=blocks.map(b=>{const key=[b.w,b.d,b.tone,b.floors,b.label].join('/');
    if(b.x===-101&&b.z===-86)return {...b,sprite:building(b),building:true};if(!library.has(key))library.set(key,building(b));return {...b,sprite:library.get(key)!,building:true}});
  const firs=[pine(false,12),pine(true,23)];
  const props=[...fixed,...trees.map(t=>({...t,w:2,d:2,sprite:firs[Number(t===festive)],building:false}))];
  const nearby=spatial(props),fixtures=spatial(furniture);
  const tracks:{x:number;y:number;angle:number;time:number}[]=[];let trackIndex=0,lastMark:Point|undefined;
  const mini=canvas(108,112),mg=mini.getContext('2d')!;mg.fillStyle='#d6e5df';mg.fillRect(0,0,108,112);mg.fillStyle='#647382';for(const x of avenues)mg.fillRect((155+x-5)*108/310,4,3.5,104);for(const z of streets)mg.fillRect(4,(129+z-5)*112/258,99,4);
  mg.fillStyle='#976f64';for(const b of blocks)mg.fillRect((155+b.x-b.w/2)*108/310,(129+b.z-b.d/2)*112/258,b.w*108/310,b.d*112/258);
  const m=mapCanvas.getContext('2d')!,cam={...start};let scale=14,zoom=1,quality=1,slowTime=0,fastTime=0;
  function resize(){
    const ratio=quality*Math.min(1,540/canvasEl.clientWidth,860/canvasEl.clientHeight);
    canvasEl.width=Math.max(1,Math.round(canvasEl.clientWidth*ratio));canvasEl.height=Math.max(1,Math.round(canvasEl.clientHeight*ratio));
    scale=Math.max(9*ratio,canvasEl.width/46);g.imageSmoothingEnabled=false;
  }
  new ResizeObserver(resize).observe(canvasEl);resize();
  function person(p:Rider,style:number,fall:number){
    const dir=p.angle, front=Math.cos(dir-yaw),side=Math.sin(dir-yaw);
    const gait=p.ride?0:Math.sin(p.step),bike=p.ride==='Sur-Ron',hip=bike?.96:p.ride?.98:.78;
    const phase=fall>0?Math.min(1,fall*4,(1.65-fall)*8):0;
    g.save();g.rotate(phase*(side<0?-1:1)*1.32);
    const joint=(l:number,f:number,h:number)=>project(l*Math.cos(dir)+f*Math.sin(dir),-l*Math.sin(dir)+f*Math.cos(dir),h);
    const bone=(a:ReturnType<typeof joint>,b:ReturnType<typeof joint>,w:number,col:string)=>line(g,a.x,a.y,b.x,b.y,w,col);
    const coat=[save.coat,'#907293','#3d8790','#bd9052','#718156'][style];
    const limbs=[-1,1].sort((a,b)=>(a-b)*Math.sin(dir-yaw));
    for(const s of limbs){
      const ankle=joint(s*.13,bike?.10:p.ride?s*.22:s*gait*.32,bike?.49:p.ride?.29:.09+Math.max(0,s*gait)*.10);
      const knee=joint(s*.13,bike?.32:s*gait*.15+.04,hip*.6);
      bone(joint(s*.13,0,hip),knee,.18,'#3e485b');bone(knee,ankle,.15,'#46566a');bone(ankle,{x:ankle.x+.11*side,y:ankle.y+.035},.17,'#493e46');
    }
    const bob=p.ride?0:Math.abs(gait)*.037,shoulder=hip+.49+bob;
    line(g,0,-hip*rise,side*.06,-shoulder*rise,.48,coat);
    for(const s of limbs){
      const a=joint(s*.24,.02,shoulder),b=joint(s*.23,p.ride?.26:-s*gait*.19,shoulder-.28);
      const hand=joint(s*.24,p.ride?.43:-s*gait*.22+.06,p.ride?1.17:shoulder-.43);
      bone(a,b,.15,coat);bone(b,hand,.12,coat);oval(g,hand.x,hand.y,.075,.075,'#aa775d');
      if(style===1&&s===1){line(g,hand.x,hand.y+.03,hand.x+.03,hand.y+.20,.04,ink);oval(g,hand.x+.02,hand.y+.27,.16,.14,'#9f673e');}
    }
    const h=joint(0,.03,shoulder+.24);
    if(!style&&head.naturalWidth&&front>-.45){
      g.save();g.translate(h.x,h.y);g.scale(side<0?-1:1,1);g.drawImage(head,-.265,-.29,.53,.53);g.restore();
    }else{
      oval(g,h.x,h.y,.22,.23,style?'#d8aa85':'#dad0b7');
      oval(g,h.x,h.y-.13,.245,.17,style===1?'#b49cb0':style===2?'#456882':'#c4bcad');
      if(front>-.3){oval(g,h.x+side*.10,h.y,.035,.035,ink);}
    }
    g.restore();
  }
  return function render(p:Rider,rides:RideSprite[],cars:Car[],people:Walker[],puffs:Puff[],speed:number,dt:number,now:number,wheelie:number){
    // Hysteresis keeps the HUD and camera framing stable on variable-refresh WebViews.
    slowTime=Math.max(0,slowTime+(dt>.026?dt:-dt*.32));
    fastTime=dt>0&&dt<.021?fastTime+dt:0;
    if(slowTime>1.4&&quality>.7){quality=Math.max(.7,quality-.15);slowTime=fastTime=0;resize();}
    else if(fastTime>12&&quality<1){quality=Math.min(1,quality+.15);slowTime=fastTime=0;resize();}
    const follow=dt?1-Math.exp(-dt*8):1;
    cam.x+=(p.x+Math.sin(p.angle)*speed*.26-cam.x)*follow;cam.z+=(p.z+Math.cos(p.angle)*speed*.26-cam.z)*follow;
    zoom+=(1/(1+Math.abs(speed)*.009)-zoom)*follow;
    const camera=project(cam.x,cam.z),S=scale*zoom;
    const ox=canvasEl.width*.5-camera.x*S,oy=canvasEl.height*.54-camera.y*S;
    g.setTransform(1,0,0,1,0,0);g.fillStyle=snow;g.fillRect(0,0,canvasEl.width,canvasEl.height);
    g.setTransform(S,0,0,S,ox,oy);const left=-ox/S,top=-oy/S,width=canvasEl.width/S,height=canvasEl.height/S;
    g.fillStyle='#3c6878';g.fillRect(left,top,width,height);
    for(const tile of districts){
      const origin=project(tile.x,tile.z);
      if(Math.abs(origin.x-camera.x)>193+width/2||Math.abs(origin.y-camera.y)>102+height)continue;
      g.save();g.transform(co,si*tilt,-si,co*tilt,origin.x,origin.y);g.beginPath();g.rect(-148,-123,296,246);g.clip();g.transform(co, -si,si/tilt,co/tilt,0,0);
      g.drawImage(ground,-ground.width/10,-ground.height/10,ground.width/5,ground.height/5);g.restore();
    }
    if(p.ride&&(!lastMark||Math.hypot(lastMark.x-p.x,lastMark.z-p.z)>.38)){
      const rear=project(p.x-Math.sin(p.angle)*.65,p.z-Math.cos(p.angle)*.65);
      tracks[trackIndex++%400]={...rear,angle:p.angle,time:now};lastMark={...p};
    }
    for(const mark of tracks){const fade=1-(now-mark.time)/22000;if(fade<=0)continue;
      const d=project(Math.sin(mark.angle)*.52,Math.cos(mark.angle)*.52);g.globalAlpha=fade*.48;line(g,mark.x,mark.y,mark.x+d.x,mark.y+d.y,.13,'#647686')}g.globalAlpha=1;
    const queue:{depth:number;draw:()=>void}[]=[];
    const visible=(x:number,y:number,pad:number)=>x*S+ox>=-pad*S&&x*S+ox<=canvasEl.width+pad*S&&y*S+oy>=-pad*S&&y*S+oy<=canvasEl.height+pad*S;
    const sprite=(q:Point,draw:()=>void,depth=0,pad=4)=>{
      const pos=project(q.x,q.z);if(!visible(pos.x,pos.y,pad))return;
      queue.push({depth:pos.y+depth,draw:()=>{g.save();g.translate(pos.x,pos.y);draw();g.restore();}});
    };
    for(const obj of nearby(cam,width+height/tilt+65)){
      const b=project(obj.x,obj.z),s=obj.sprite;if(!visible(b.x,b.y,32))continue;
      oval(g,b.x+1,b.y+.3,obj.w*.50+.6,obj.d*.26+.2,'#64798940');
      sprite(obj,()=>{
        const at=project(p.x,p.z);
        if(obj.building&&at.y<b.y+(obj.w*si+obj.d*co)*tilt*.5&&at.y>b.y+s.top&&at.x>b.x+s.left&&at.x<b.x+s.left+s.image.width/s.units)g.globalAlpha=.49;
        g.drawImage(s.image,s.left,s.top,s.image.width/s.units,s.image.height/s.units);
      },obj.building?(obj.w*si+obj.d*co)*tilt*.48:0,32);
    }
    for(const ax of avenues)for(const az of streets){
      const x=ax+Math.round(p.x/296)*296,z=az+Math.round(p.z/246)*246;
      for(const vertical of [true,false]){
        const pos={x:x+(vertical?7:-7),z:z-7};sprite(pos,()=>{line(g,0,0,0,-2.5,.12,ink);line(g,0,-2,0,-2.7,.42,ink);
          const phase=signal(x,z,vertical,now/1000);oval(g,0,-2.35,.15,.16,phase==='green'?'#78f4b4':phase==='red'?'#ff604f':'#ffda67')})
      }
    }
    for(const o of fixtures(cam,width+height/tilt+15))sprite(o,()=>{
      const d=project(o.w,o.d);
      if(o.kind==='bench'){for(const side of [-.75,.75])line(g,side,0,side,-.6,.13,ink);line(g,-1,-.5,1,-.36,.27,'#916c50');line(g,-1,-.82,1,-.68,.22,'#c5a987')}
      else if(o.kind==='arch'){g.fillStyle='#9a8982';g.fillRect(-.7,-3.2,1.4,3.2);line(g,0,-3.2,3.5,-2.48,.48,'#c9b9a4')}
      else {for(let i=0;i<=10;i++){const t=i/10-.5;line(g,d.x*t,d.y*t,d.x*t,d.y*t-1.2,.18,'#87766f')}line(g,-d.x/2,-d.y/2-.8,d.x/2,d.y/2-.8,.16,'#a8927e')}
    },0,8);
    // Winter lights at the stadium entrance. Fine wire and pennants share the posts' depth.
    for(const [{x:ax,z:az},{x:bx,z:bz}] of lights){
      const a=project(ax,az),b=project(bx,bz);
      if(!visible(a.x,a.y,24))continue;
      sprite({x:ax,z:az},()=>{
        const dx=b.x-a.x,dy=b.y-a.y;
        for(const edge of [0,1]){
          const x=edge*dx,y=edge*dy;
          line(g,x,y,x,y-3.5,.13,'#766963');oval(g,x,y-3.52,.16,.18,'#ffe2ab');
        }
        for(let j=0;j<12;j++){
          const t=j/12,t2=(j+1)/12;
          const height=(v:number)=>dy*v-3.42+.45*Math.sin(v*Math.PI);
          line(g,dx*t,height(t),dx*t2,height(t2),.046,'#6a7271');
          oval(g,dx*t2,height(t2)+.10,.076,.12,['#f4bb60','#db6b55','#65a4ad'][j%3]);
        }
      },0,24);
    }
    const rideArt=(q:RideSprite|Car,type:Model,color:string)=>{
      const pos=project(q.x,q.z);if(!visible(pos.x,pos.y,4))return;
      oval(g,pos.x+.15,pos.y+.11,type==='car'?1.9:.8,type==='car'?.78:.31,'#485d7255');
      sprite(q,()=>{
        if(type!=='car'){oval(g,0,0,.7,.23,save.glow+'60');if(wheelie&&q.x===p.x&&q.z===p.z)g.rotate(-.22*Math.sign(Math.sin(q.angle-yaw)||1))}const img=vehicleFrame(type,color,q.angle);g.drawImage(img,-65/24,-81/24,130/24,130/24);
        if('speed' in q&&q.speed<1){const tail=project(-Math.sin(q.angle)*2,-Math.cos(q.angle)*2,.6);oval(g,tail.x,tail.y,.23,.12,'#ff6049')}
        if('flash' in q&&q.flash>.4){g.fillStyle='#fff6b3';g.font='bold .9px sans-serif';g.fillText('!',.4,-1.8);}
      });
    };
    for(const c of cars)rideArt(c,'car',c.color);
    for(const r of rides)rideArt(r,r.name,save.frame+save.trim);
    for(const w of people)sprite(w,()=>{person(w,1+w.style,w.fall);if(w.style===2){g.save();g.translate(.48,.12);g.scale(.62,.62);person(w,4,w.fall);g.restore()}});
    sprite(p,()=>person(p,0,0),.015);
    for(const f of puffs)sprite(f,()=>oval(g,0,-f.y*rise,.09+f.life*.14,.10,'#f9fcf0'),.1);
    queue.sort((a,b)=>a.depth-b.depth);for(const item of queue)item.draw();
    g.setTransform(1,0,0,1,0,0);
    for(let i=0;i<save.snow*36;i++){g.fillStyle='#f8ffffbf';g.fillRect((i*97+now*.012)%canvasEl.width,(i*153+now*(.025+i%3*.008))%canvasEl.height,1+i%2,2)}
    if(Math.floor(now/100)%2===0){m.drawImage(mini,0,0);oval(m,(155+p.x-Math.round(p.x/296)*296)*108/310,(129+p.z-Math.round(p.z/246)*246)*112/258,3,3,'#a13d32');}
  };
}





