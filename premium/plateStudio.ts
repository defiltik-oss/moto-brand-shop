import {placeLayer, printablePath} from './plateBounds';
import {stormOutline,stormBrand} from './storm-spec.mjs';
import {supportedRuns, validPrintRows} from './plate-surface';
import {emblems} from './emblems';
import spec from './plate.json';
import type {mountPlate} from './plateView';
const keys=['number','nick','mark'] as const;
type Layer=typeof keys[number];
type Pose={x:number;y:number;width:number;height:number;angle:number};
export type PlateDesign={printRows:number[][];version:3;number:string;nick:string;mark:string;base:string;ink:string;font:string;nickFont:string;layout:Record<Layer,Pose>};
export function initPlate(save:(design:PlateDesign)=>boolean, root:ParentNode=document){
 const form=root.querySelector<HTMLFormElement>('#plate-form')!;
 const field=(k:string)=>form.elements.namedItem(k) as HTMLInputElement;
 const get=(k:string)=>k==='mark'?(form.querySelector<HTMLInputElement>('input[name=mark]:checked')?.value||''):field(k).value;
 const en=root instanceof HTMLDialogElement ? root.querySelector('#editor-title')?.textContent?.trim()==='Plate studio' : document.documentElement.lang==='en';
 const art=form.querySelector<SVGSVGElement>('#plate-art')!;
 const embedded=root instanceof HTMLDialogElement && root.hasAttribute('data-embedded');
 const storm=root instanceof HTMLDialogElement&&root.hasAttribute('data-storm');
 const boundary=new Path2D(storm?'M'+stormOutline.map(point=>point.join(' ')).join('L')+'Z':printablePath);
 const host=root.querySelector<HTMLElement>('#orbit-view')!;
 const toggle=root.querySelector<HTMLElement>('#view-toggle') as HTMLButtonElement;
 const reset=root.querySelector<HTMLElement>('#view-reset')!;
 const selection=art.querySelector<SVGGElement>('#selection')!;
 const guardCanvas=document.createElement('canvas');guardCanvas.width=guardCanvas.height=500;
 const guard=guardCanvas.getContext('2d',{willReadFrequently:true})!;
 const badgeSources=new Map<string,string>();
 const badges=new Map<string,HTMLCanvasElement>();
 for(const [name,url] of Object.entries(emblems)){
  const img=new Image();img.onload=()=>{for(const ink of ['white','black']){
   const tile=document.createElement('canvas');tile.width=145;tile.height=108;const c=tile.getContext('2d')!;
   const scale=Math.min(145/img.naturalWidth,108/img.naturalHeight);const w=img.naturalWidth*scale,h=img.naturalHeight*scale;c.drawImage(img,(145-w)/2,(108-h)/2,w,h);c.globalCompositeOperation='source-in';c.fillStyle=ink;c.fillRect(0,0,145,108);badges.set(name+ink,tile);badgeSources.set(name+ink,tile.toDataURL());
  }draw();};img.src=url;
 }
 const submit=form.querySelector<HTMLButtonElement>('[type=submit]')!;
 const ctx=document.createElement('canvas').getContext('2d')!;
 const defaults=(key:Layer):Pose=>({x:50,y:{number:43,nick:57,mark:72}[key],width:100,height:100,angle:0});
 const layout={number:defaults('number'),nick:defaults('nick'),mark:defaults('mark')};
 let active:Layer='number',viewer:Awaited<ReturnType<typeof mountPlate>>|undefined;
 const font=(key:Layer)=>({number:'95px',nick:'29px',mark:'21px'})[key]+' "'+get(key==='nick'?'nickFont':'font')+'",sans-serif';
 const color=()=>get('base')==='black'?'white':'black';
 let paintOrder:(c:CanvasRenderingContext2D)=>void;
 function printRows(){
  const sheet=document.createElement('canvas');sheet.width=sheet.height=1000;
  const c=sheet.getContext('2d')!;c.scale(2,2);paintOrder(c);
  const pixels=c.getImageData(0,0,1000,1000).data;
  return Array.from({length:1000},(_,y)=>{
   const row:number[]=[];let inside=false;
   for(let x=0;x<=1000;x++){
    const filled=x<1000&&pixels[(y*1000+x)*4+3]>=128;
    if(filled!==inside){row.push(x);inside=filled;}
   }
   return row;
  });
 }
 function draw(updateControls=true){
  const ink=spec.colors[color()],base=spec.colors[get('base') as keyof typeof spec.colors];
  
  art.querySelector('#plate-brand')!.setAttribute('fill',ink);
  const source=art.querySelector<SVGImageElement>('image')!;source.setAttribute('href',source.dataset[get('base')]!);art.querySelector('#plate-surface')!.setAttribute('href',source.dataset[get('base')]!);
  const paintings:Array<(c:CanvasRenderingContext2D)=>void>=[];
  let outside = false;
  let overlapsBrand = false;
  for(const key of keys){
   const label=get(key),p=layout[key],style=font(key);ctx.font=style;
   const metrics=ctx.measureText(label);
   const raw=key==='mark'?58:Math.max(1,metrics.actualBoundingBoxLeft+metrics.actualBoundingBoxRight);
   const baseline=(metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2;
   const offset=(metrics.actualBoundingBoxLeft-metrics.actualBoundingBoxRight)/2;
   const width=Math.min(raw,300),height=key==='mark'?43:Math.max(1,metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent);
   const rad=p.angle*Math.PI/180,w=width*p.width/100,h=height*p.height/100;
   const preferred = {x:p.x*5,y:p.y*5,fit:1};
   const {x,y,fit} = embedded ? preferred : placeLayer(preferred.x,preferred.y,w+2,h+2,rad);

   const layer=art.querySelector<SVGGElement>('[data-layer="'+key+'"]')!,text=layer.querySelector('text')!;
   layer.setAttribute('transform',`translate(${x} ${y}) rotate(${p.angle}) scale(${fit*p.width/100*width/raw} ${fit*p.height/100})`);
   let image=layer.querySelector('image');
   if(key==='mark'&&!image){image=document.createElementNS('http://www.w3.org/2000/svg','image');image.setAttribute('x','-29');image.setAttribute('y','-21.5');image.setAttribute('width','58');image.setAttribute('height','43');layer.append(image);}
   if(image){const src=badgeSources.get(label+color());image.style.display=src?'':'none';if(src)image.setAttribute('href',src);}
   const hit=layer.querySelector('rect')!;for(const [k,n] of Object.entries({x:-raw/2,y:-height/2,width:raw,height}))hit.setAttribute(k,String(n));hit.style.pointerEvents=label?'all':'none';
   text.setAttribute('text-anchor','start');text.setAttribute('dominant-baseline','alphabetic');text.setAttribute('x',String(offset));text.setAttribute('y',String(baseline));
   text.style.font=style;text.textContent=key==='mark'?'':label;text.setAttribute('fill',ink);
   paintings.push(c=>{c.save();c.translate(x,y);c.rotate(rad);c.scale(fit*p.width/100*width/raw,fit*p.height/100);c.font=style;
    if(key==='mark'){const badge=badges.get(label+color());if(badge)c.drawImage(badge,-29,-21.5,58,43);}else {c.textBaseline="alphabetic";c.textAlign="left";c.fillText(label,offset,baseline);}c.restore();});
   if(key===active){
    selection.style.display=label?'':'none';selection.setAttribute('transform','translate('+x+' '+y+') rotate('+p.angle+')');
    const hw=w*fit/2,hh=h*fit/2,rect=selection.querySelector('rect')!;
    for(const [attr,n] of Object.entries({x:-hw,y:-hh,width:hw*2,height:hh*2}))rect.setAttribute(attr,String(n));
    for(const [mode,hx,hy] of [['scale',hw+12,hh+12],['width',hw+14,0],['height',0,hh+14],['rotate',0,-hh-18],['delete',hw+14,-hh-13]] as const){
     const handle=selection.querySelector('[data-handle="'+mode+'"]')!;handle.setAttribute('transform','translate('+hx+' '+hy+')');
    }
   }
  }
  guard.clearRect(0,0,500,500);
  guard.fillStyle='#fff';
  paintings.forEach(p=>p(guard));
  const pixels=guard.getImageData(0,0,500,500).data;
  for(let y=0;y<500&&!outside;y++){
   const runs=supportedRuns(storm,y*2+1);
   let span=0;
   for(let x=0;x<500;x++){
    while(span<runs.length&&runs[span]<=2*x+1)span++;
    if(pixels[(y*500+x)*4+3]<128)continue;
    if(span%2===0){outside=true;break;}
    if(storm&&Math.abs(y-stormBrand.y)<=13&&Math.abs(x-stormBrand.x)<=stormBrand.width/2+4)overlapsBrand=true;
   }
  }
  selection.setAttribute('stroke',outside||overlapsBrand?'#f46c64':'#0071e3');
  root.querySelector<HTMLElement>('#edge-note')!.textContent=outside
   ? (en?'Part of the design is outside the print area. Move or resize it.':'Частина макета за межею друку. Посунь або зменш її.')
   : overlapsBrand ? (en?'Leave some space around the ALEXOV signature.':'Залиш вільне місце біля підпису ALEXOV.') : '';
  paintOrder=c=>{
   const brand=storm?stormBrand:{x:250,y:104,width:114,size:18};
   c.save();c.fillStyle=ink;c.textAlign='center';c.textBaseline='middle';
   c.font=`900 ${brand.size}px Arial`;
   c.translate(brand.x,brand.y);c.scale(brand.width/c.measureText('ALEXOV').width,1);
   c.fillText('ALEXOV',0,0);c.restore();
   c.save();c.fillStyle=ink;paintings.forEach(p=>p(c));c.restore();
  };
  if(!host.hidden)viewer?.paint(base,c=>{c.strokeStyle="#f46c64";c.lineWidth=1.7;c.setLineDash([6,5]);c.stroke(boundary);},paintOrder);
  submit.disabled=outside||overlapsBrand||Boolean(get('mark')&&!badges.has(get('mark')+color()))||!keys.some(k=>get(k).trim());
  if(!updateControls)return;
  form.querySelectorAll<HTMLElement>('[data-face]').forEach(el=>{el.textContent=get(el.dataset.sample!)||(el.dataset.sample==='nick'?'ALEXOV':'095');ctx.font='24px "'+el.dataset.face+'"';el.style.font=Math.min(24,24*Math.max(45,el.clientWidth-14)/Math.max(1,ctx.measureText(el.textContent).width))+'px "'+el.dataset.face+'",sans-serif';});
  for(const [key,value] of Object.entries(layout[active])){field(key).value=String(value);form.querySelector('output[data-for="'+key+'"]')!.textContent=value+(key==='angle'?'°':'%');}
  const summary=root.querySelector<HTMLElement>('#design-summary')!;summary.replaceChildren();
  for(const [k,v] of [[en?'Base':'Основа',get('base')==='black'?(en?'Black':'Чорна'):(en?'White':'Біла')],[en?'Number':'Номер',[get('number'),get('font')].join(' · ')],[en?'Name':'Підпис',[get('nick'),get('nickFont')].join(' · ')],[en?'Graphic':'Графіка',get('mark')||'—']]){
   const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v;summary.append(dt,dd);
  }
 }
 const zoom=root.querySelector<HTMLElement>('#zoom') as HTMLInputElement;
 let panX=0,panY=0;
 let pan:{id:number;x:number;y:number;px:number;py:number}|undefined;
 function zoomArt(){if(!host.hidden&&viewer){art.setAttribute('viewBox','0 0 500 500');return;}const scale=Number(zoom.value)/100,w=500/scale,baseHeight=storm?500:405,h=baseHeight/scale;panX=Math.max(-Math.max(0,(500-w)/2),Math.min(Math.max(0,(500-w)/2),panX));panY=Math.max(-Math.max(0,(baseHeight-h)/2),Math.min(Math.max(0,(baseHeight-h)/2),panY));art.setAttribute('viewBox',[250+panX-w/2,251+panY-h/2,w,h].join(' '));root.querySelector<HTMLElement>('#zoom-value')!.textContent=zoom.value+'%';}
 zoom.oninput=zoomArt;zoomArt();
 form.oninput=e=>{const input=e.target as HTMLInputElement;
  if(input.name==='font'||input.name==='number')active='number';
  if(input.name==='nickFont'||input.name==='nick')active='nick';
  if(input.name==='mark')active='mark';
  if(input.name==='nick')input.value=input.value.replace(/[^A-Za-z0-9 ]/g,'');
  if(input.name==='number')input.value=input.value.replace(/\D/g,'');
  if(Object.hasOwn(layout[active],input.name))layout[active][input.name as keyof Pose]=Number(input.value);
  draw();
 };
 let dragFrame=0;
 let drag:{x:number;y:number;start:Pose;id:number;mode:string;cx:number;cy:number}|undefined;
 function removeActive(){if(active==='mark')form.querySelector<HTMLInputElement>('input[name=mark]')!.checked=true;else field(active).value='';draw();}
 const point=(e:PointerEvent)=>!host.hidden&&viewer ? viewer.point(e.clientX,e.clientY) : new DOMPoint(e.clientX,e.clientY).matrixTransform(art.getScreenCTM()!.inverse());
 const clamp=(v:number,min:number,max:number)=>Math.round(Math.max(min,Math.min(max,v)));
 const fingers=new Map<number,{x:number;y:number}>();
 let pinch=0,initialZoom=100;
 const distance=()=>{const [a,b]=[...fingers.values()];return Math.hypot(b.x-a.x,b.y-a.y);};
 const setZoom=(value:number)=>{zoom.value=String(clamp(value,Number(zoom.min),Number(zoom.max)));zoomArt();};
 art.addEventListener('wheel',e=>{e.preventDefault();setZoom(Number(zoom.value)*Math.exp(-e.deltaY*.002));},{passive:false});
 art.onpointerdown=e=>{
  if(!host.hidden){e.preventDefault();e.stopPropagation();}
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});art.setPointerCapture(e.pointerId);
  if(fingers.size===2){pan=undefined;drag=undefined;pinch=distance();initialZoom=Number(zoom.value);return;}
  const target=e.target as Element,mode=target.closest('[data-handle]')?.getAttribute('data-handle'),key=target.closest<SVGGElement>('[data-layer]')?.dataset.layer as Layer;
  if(mode==='delete'){removeActive();return;}
  if(!key&&!mode){if(!host.hidden)return;pan={id:e.pointerId,x:e.clientX,y:e.clientY,px:panX,py:panY};return;}
  if(key)active=key;
  draw();
  const pos=point(e),m=selection.transform.baseVal.consolidate()!.matrix;
  drag={x:pos.x,y:pos.y,start:{...layout[active]},id:e.pointerId,mode:mode||'move',cx:m.e,cy:m.f};art.setPointerCapture(e.pointerId);
 };
 art.onpointermove=e=>{
  if(fingers.has(e.pointerId))fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(fingers.size===2&&pinch){setZoom(initialZoom*distance()/pinch);return;}
  if(pan?.id===e.pointerId){const scale=art.getScreenCTM()!.a;panX=pan.px+(pan.x-e.clientX)/scale;panY=pan.py+(pan.y-e.clientY)/scale;zoomArt();return;}
  if(!drag||e.pointerId!==drag.id)return;const pos=point(e),p=layout[active],d=drag;
  const x=pos.x-d.cx,y=pos.y-d.cy,sx=d.x-d.cx,sy=d.y-d.cy;
  if(d.mode==='move'){p.x=clamp((d.cx+pos.x-d.x)/5,4,96);p.y=clamp((d.cy+pos.y-d.y)/5,23,85);if(Math.abs(p.x-50)<=1)p.x=50;art.querySelector('#snap-guide')!.setAttribute('visibility',p.x===50?'visible':'hidden');}
  else if(d.mode==='rotate'){p.angle=clamp(((d.start.angle+(Math.atan2(y,x)-Math.atan2(sy,sx))*180/Math.PI+540)%360)-180,-180,180);}
  else{const ratio=Math.hypot(x,y)/Math.max(1,Math.hypot(sx,sy));if(d.mode!=='height')p.width=clamp(d.start.width*ratio,50,500);if(d.mode!=='width')p.height=clamp(d.start.height*ratio,50,500);}
  if(!dragFrame)dragFrame=requestAnimationFrame(()=>{dragFrame=0;draw(false);});
 };
 art.onlostpointercapture=e=>{fingers.delete(e.pointerId);pinch=0;drag=undefined;pan=undefined;cancelAnimationFrame(dragFrame);dragFrame=0;draw();art.querySelector('#snap-guide')!.setAttribute('visibility','hidden');};
 root.querySelector<HTMLElement>('#restore-layer')!.onclick=()=>{layout[active]=defaults(active);draw();};
 root.querySelector<HTMLElement>('#clear-layer')!.onclick=removeActive;
 const stage=art.closest('.plate-stage')!;
 const zoomLabel=zoom.closest('label')!;
 const viewStatus=root.querySelector('#view-status')!;
 let viewRequest=0;
 function showFront(){
  viewRequest++;
  stage.removeAttribute('data-orbit');
  stage.removeAttribute('data-loading');
  host.hidden=true;
  art.style.visibility='';
  art.style.transform='';
  reset.hidden=true;
  zoomLabel.hidden=false;
  toggle.disabled=false;
  toggle.setAttribute('aria-pressed','false');
  toggle.textContent=en?'View in 3D':'Переглянути в 3D';
  viewStatus.textContent='';
  zoomArt();
 }
 let loadingViewer:Promise<Awaited<ReturnType<typeof mountPlate>>>|undefined;
 function recoverViewer(){
  showFront();
  viewer?.dispose();
  viewer=undefined;
  const pending=loadingViewer;
  loadingViewer=undefined;
  void pending?.then(instance=>instance.dispose(),()=>{});
  for(const id of fingers.keys())if(art.hasPointerCapture(id))art.releasePointerCapture(id);
  drag=undefined;pan=undefined;fingers.clear();pinch=0;
  cancelAnimationFrame(dragFrame);dragFrame=0;
  draw();
 }
 root.addEventListener('alexov:recover-view',recoverViewer);
 root.addEventListener('close',recoverViewer);
 root.addEventListener('alexov:front-view',showFront);
 toggle.onclick=async()=>{
  if(stage.hasAttribute('data-orbit')){showFront();return;}
  const request=++viewRequest;
  toggle.disabled=true;
  host.hidden=false;
  stage.setAttribute('data-loading','');
  viewStatus.textContent=en?'Loading 3D…':'Завантаження 3D…';
  try{
   const next=viewer??await (loadingViewer??=import('./plateView').then(module=>module.mountPlate(host,art,storm,recoverViewer)));
   if(request!==viewRequest)return;
   viewer=next;
   loadingViewer=undefined;
   stage.removeAttribute('data-loading');
   stage.setAttribute('data-orbit','');
   zoomLabel.hidden=true;
   reset.hidden=false;
   toggle.setAttribute('aria-pressed','true');
   toggle.textContent=en?'Back to 2D':'Назад до 2D';
   viewStatus.textContent='';
   zoomArt();
   draw();
  }catch{
   if(request!==viewRequest)return;
   loadingViewer=undefined;
   showFront();
   viewStatus.textContent=en?'3D unavailable. You can continue in 2D.':'3D недоступне. Можна продовжити в 2D.';
  }finally{
   if(request===viewRequest)toggle.disabled=false;
  }
 };
 reset.onclick=()=>viewer?.reset();
 form.onsubmit=async e=>{e.preventDefault();await document.fonts.ready;draw();if(submit.disabled)return;const rows=printRows();if(!validPrintRows(rows,storm)){root.querySelector('#edge-note')!.textContent=en?'Move the artwork further onto the plate.':'Посунь елементи трохи далі від краю таблички.';return;}if(save({printRows:rows,version:3,number:get('number'),nick:get('nick').trim(),font:get('font'),nickFont:get('nickFont'),mark:get('mark'),base:get('base'),ink:color(),layout:structuredClone(layout)}))form.closest('dialog')!.close();};
 for(const f of spec.fonts)document.fonts.load('24px "'+f+'"').then(draw).catch(()=>{});
 new ResizeObserver(draw).observe(art);draw();
}
