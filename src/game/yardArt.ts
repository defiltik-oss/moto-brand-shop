// Sprite slices are authored in local metres. Each vehicle shares its source slices
// across every heading. The only per-frame operation after baking is a bitmap blit.
export type Model='Kugoo G2'|'Sur-Ron'|'car';
export const tilt=.59, rise=.83, yaw=.34, co=Math.cos(yaw),si=Math.sin(yaw);
export const project=(x:number,z:number,h=0)=>({x:x*co-z*si,y:(x*si+z*co)*tilt-h*rise});
export function canvas(w:number,h:number){const c=document.createElement('canvas');c.width=Math.ceil(w);c.height=Math.ceil(h);return c;}
type G=CanvasRenderingContext2D;
export function oval(g:G,x:number,y:number,rx:number,ry:number,color:string){
  g.fillStyle=color;g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);g.fill();
}
export function line(g:G,x:number,y:number,xx:number,yy:number,w:number,color:string){
  g.strokeStyle=color;g.lineWidth=w;g.lineCap='round';g.beginPath();g.moveTo(x,y);g.lineTo(xx,yy);g.stroke();
}
const slices=new Map<string,HTMLCanvasElement[]>(), frames=new Map<string,HTMLCanvasElement>();
const px=24;
function stack(type:Model,tint:string){
  const id=type+tint,old=slices.get(id);if(old)return old;
  const car=type==='car',bike=type==='Sur-Ron',out:HTMLCanvasElement[]=[];
  for(let layer=0;layer<(car?34:30);layer++){
    const y=(layer+.5)/px,c=canvas(56,116),g=c.getContext('2d')!;
    g.translate(28,58);g.scale(px,px);
    const rect=(x:number,z:number,w:number,d:number,col:string,round=0)=>{
      g.fillStyle=col;g.beginPath();g.roundRect(x-w/2,z-d/2,w,d,round);g.fill();
    };
    const rod=(x:number,h:number,z:number,X:number,H:number,Z:number,r:number,col:string)=>{
      if(y<Math.min(h,H)-r||y>Math.max(h,H)+r)return;
      if(Math.abs(H-h)<.001){line(g,x,z,X,Z,r*2,col);return;}
      const t=Math.max(0,Math.min(1,(y-h)/(H-h)));
      const half=Math.min(.5,r/Math.abs(H-h));
      const a=Math.max(0,t-half),b=Math.min(1,t+half);
      line(g,x+(X-x)*a,z+(Z-z)*a,x+(X-x)*b,z+(Z-z)*b,r*2,col);
    };
    const wheel=(x:number,z:number,r:number,width:number)=>{
      const dy=y-r;if(Math.abs(dy)>=r)return;
      const chord=Math.sqrt(r*r-dy*dy),rim=r*.71;
      rect(x,z,width,chord*2,'#202338',.035);
      if(Math.abs(dy)<rim){
        const hole=Math.sqrt(rim*rim-dy*dy);g.clearRect(x-width/2-.015,z-hole,width+.03,hole*2);
        for(const dir of [-1,1]) {
          rect(x,z+dir*hole,width+.012,.045,'#9bb5c2');
          if(Math.abs(dy)<r*.58)rect(x,z+dir*dy*.65,width*.45,.045,'#8298a6');
        }
      }
      if(Math.abs(dy)<r*.28)rect(x,z,width+.04,r*.55,'#525a6a',.03);
    };
    if(car){
      for(const side of [-.83,.83])for(const end of [-1.32,1.32])wheel(side,end,.34,.24);
      if(y>.31&&y<.88){
        rect(0,0,1.85,4.35,y<.42?'#353c51':tint,.26);
        if(y>.60&&y<.79)for(const side of [-.62,.62]){
          rect(side,2.13,.4,.09,'#ffdf93');rect(side,-2.13,.4,.09,'#da5a55');
        }
      }
      if(y>=.88){
        const t=(y-.88)/.54,van=tint==='#818ab6',suv=tint==='#689fa6';rect(0,van?0:-.13,1.67-(van?.08:.30)*t,(van?3.9:suv?3.2:2.6)-(van?.18:.86)*t,y>1.26?tint:'#476577',.22);
        if(y<1.28){rect(0,-.23,1.58-.25*t,.09,'#b6c7c8');rect(0,-.12,.10,2.25-.70*t,tint);}
      }
    }else{
      const r=bike?.36:.235, axle=bike?.79:.65;
      wheel(0,-axle,r,bike?.18:.16);wheel(0,axle,r,bike?.17:.15);
      for(const side of [-.105,.105]){
        rod(side,r,axle,side,.92,axle-.21,.047,'#cfaa68');
        rod(side,r,-axle,side,bike?.51:.27,-.08,.045,'#4f6471');
      }
      if(bike){
        rod(0,.49,-.27,0,.84,.30,.115,tint.slice(0,7)||'#cc6136');rod(0,.82,.33,0,.51,.09,.09,'#ec9153');
        rod(0,.49,-.04,0,.52,.18,.13,'#404654');
        if(y>.81&&y<.94)rect(0,-.20,.32,.80,y>.89?'#494053':'#e3a567',.085);
        if(y>.47&&y<.54)rect(0,-.1,.57,.13,'#8f9b9d',.04);
      }else if(y>.17&&y<.33){
        rect(0,-.06,.37,.94,y>.28?'#364350':tint.slice(0,7)||'#d26346',.10);
        if(y>.28)for(const side of [-.12,.12])rect(side,-.06,.035,.70,tint.slice(7)||'#849b9c');
      }
      rod(0,bike?.89:.25,bike?.54:.38,0,1.15,.40,.056,bike?'#667a82':'#de7150');
      rod(-.37,1.15,.40,.37,1.15,.40,.055,'#263342');
      for(const x of [-.3,.3])rod(x-.07,1.15,.4,x+.07,1.15,.4,.063,'#4a5462');
      if(y>1.02&&y<1.12)rect(0,.45,.14,.15,'#fff3ac',.035);
      if(y>.42&&y<.50)rect(0,-axle,.17,.25,'#d65549',.045);
    }
    out.push(c);
  }
  if(slices.size>=12)slices.delete(slices.keys().next().value!);slices.set(id,out);return out;
}
export function vehicleFrame(type:Model,tint:string,angle:number){
  const count=48,n=(Math.round(angle/(2*Math.PI)*count)%count+count)%count,key=type+tint+n;
  const old=frames.get(key);if(old)return old;
  const a=n/count*2*Math.PI-yaw,cos=Math.cos(a),sin=Math.sin(a);
  const c=canvas(130,130),g=c.getContext('2d')!;g.imageSmoothingEnabled=false;
  stack(type,tint).forEach((layer,i)=>{
    g.setTransform(cos,-sin*tilt,sin,cos*tilt,65,81-i*rise);g.drawImage(layer,-28,-58);
  });
  if(frames.size>=192)frames.delete(frames.keys().next().value!);
  frames.set(key,c);return c;
}

