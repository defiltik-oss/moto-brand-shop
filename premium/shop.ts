import {PRODUCTS,FARDRIVER_KEYCHAIN,KEYCHAIN_FALLBACK} from '../src/data/products';
const en=document.documentElement.lang==='en';
const t=(uk:string,english:string)=>en?english:uk;
import { newOrderKey, orderBrowserKey } from '../src/scripts/orderIdentity';
import type { ProductItem } from '../src/data/products';
import {initPlate,type PlateDesign} from "./plateStudio";
import plateSpec from "./plate.json";
type Line = {id:string; title:string; price:number; qty:number; color?:string;config?:PlateDesign};
const byId = <T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const checkout=byId<HTMLFormElement>('checkout');
const cart=byId<HTMLDialogElement>('cart'), detail=byId<HTMLDialogElement>('detail');
const app=(window as Window & {Telegram?:{WebApp?:{initData?:string;initDataUnsafe?:{user?:{first_name?:string;last_name?:string;username?:string}};ready():void;expand():void}}}).Telegram?.WebApp;
const reviewerMenu=byId<HTMLButtonElement>('reviewer-menu');
if(reviewerMenu && String((app?.initDataUnsafe?.user as {id?:number})?.id)==='5905168657'){
 reviewerMenu.hidden=false;
 reviewerMenu.onclick=async()=>{reviewerMenu.disabled=true;
  try{const response=await fetch('/api/owner-preview/reviewer-menu',{method:'POST'});if(!response.ok)throw Error();
   byId('reviewer-result').textContent=t('Telegram підтвердив кнопку. Перевідкрийте чат із ботом.','Telegram confirmed the button. Reopen the bot chat.');
  }catch{byId('reviewer-result').textContent=t('Telegram не підтвердив кнопку. Перевірте, що друг почав особистий чат із ботом.','Telegram did not confirm the button. Check that your friend started a private chat with the bot.');}
  finally{reviewerMenu.disabled=false;}
 };
}
app?.ready(); app?.expand();
const money=(value:number)=>new Intl.NumberFormat('uk-UA').format(value)+' ₴';
function node<K extends keyof HTMLElementTagNameMap>(tag:K,value=''){const el=document.createElement(tag);el.textContent=value;return el;}
function button(label:string,fn:()=>void){const b=node('button',label);b.type='button';b.onclick=fn;return b;}
let lines:Line[]=[],key=newOrderKey(),sending=false,noticeTimer=0;
const storage='alexov_premium_cart_v1';
try{const saved=JSON.parse(localStorage.getItem(storage)||'null');if(saved&&Array.isArray(saved.lines)&&saved.lines.every((l:Line)=>l&&typeof l.title==='string'&&Number.isInteger(l.qty)&&l.qty>0&&Number.isFinite(l.price))){lines=saved.lines.filter((line:Line)=>line.id!=='custom-plate'||line.config?.version===3);const repriced=lines.some(l=>l.id==='custom-plate'&&l.price!==plateSpec.basePrice);for(const line of lines)if(line.id==='custom-plate')line.price=plateSpec.basePrice;key=!repriced&&lines.length===saved.lines.length?saved.key||key:key;persist();}}catch{}
function persist(){try{localStorage.setItem(storage,JSON.stringify({lines,key}));}catch{}}
function updated(){key=newOrderKey();persist();byId('message').textContent='';renderCart();}
function notice(text:string){byId('notice').textContent=text;clearTimeout(noticeTimer);noticeTimer=window.setTimeout(()=>byId('notice').textContent='',2100);}
function add(line:Line){
 const match=lines.find(l=>l.id===line.id&&l.color===line.color&&JSON.stringify(l.config)===JSON.stringify(line.config));
 if((match&&match.qty>=25)||(!match&&lines.length>=12)){notice(t('До 12 позицій та 25 одиниць кожної','Up to 12 items and 25 units per item'));return false;}
 if(match)match.qty++;else lines.push(line);
 updated();detail.close();if(document.body.hasAttribute('data-studio'))queueMicrotask(()=>openPanel('cart'));notice(t('Додано в кошик','Added to bag'));return true;
}
initPlate(config=>add({id:"custom-plate",title:[t("Табличка","Plate"),config.number,config.nick,config.mark,config.font,t(config.base==="black"?"Чорна":"Біла",config.base)].filter(Boolean).join(" · "),price:plateSpec.basePrice,qty:1,config}));
const total=()=>lines.reduce((s,l)=>s+l.price*l.qty,0);
function renderCart(){
 const root=byId('lines');root.replaceChildren();byId('count').textContent=String(lines.reduce((s,l)=>s+l.qty,0));
 lines.forEach((l,i)=>{const row=node('article');row.className='line';row.append(node('strong',l.title));
 const controls=node('div');const minus=button('−',()=>{l.qty--;updated();}),plus=button('+',()=>{l.qty++;updated();});minus.disabled=l.qty===1;plus.disabled=l.qty>=25;
 controls.append(minus,' '+l.qty+' ',plus,' ',button(t('Видалити','Remove'),()=>{lines.splice(i,1);updated();}));row.append(node('span',money(l.price*l.qty)),controls);root.append(row);});
 if(!lines.length)root.textContent=t('Кошик порожній','Your bag is empty');byId("checkoutBox").hidden=!lines.length;byId('total').textContent=money(total());
}
byId('bag').onclick=()=>{renderCart();openPanel('cart');};
const headerPanels=['menuPanel','searchPanel','cart'];
function dismiss(sheet:HTMLDialogElement){
 if(!sheet.open || sheet.dataset.closing || (sheet===cart && sending))return;
 if(!headerPanels.includes(sheet.id)||matchMedia('(prefers-reduced-motion: reduce)').matches){sheet.close();return;}
 sheet.dataset.closing='true';
 const motion=sheet.animate([{clipPath:'inset(0)'},{clipPath:'inset(0 0 100% 0)'}],{duration:200,easing:'ease-in'});
 motion.finished.then(()=>{delete sheet.dataset.closing;sheet.close();});
}
for(const id of headerPanels){
 const panel=byId<HTMLDialogElement>(id);
 panel.addEventListener('cancel',event=>{event.preventDefault();dismiss(panel)});
}
document.querySelectorAll<HTMLButtonElement>('dialog .close').forEach(b=>b.onclick=()=>dismiss(b.closest('dialog')!));
for(const sheet of document.querySelectorAll<HTMLDialogElement>('dialog')){
 let startY:number|null=null;
 sheet.addEventListener('touchstart',e=>{
   startY=!['menuPanel','searchPanel','cart','editor'].includes(sheet.id) && !(e.target as HTMLElement).closest('.gallery') && sheet.scrollTop<=0 && e.touches.length===1 ? e.touches[0].clientY : null;
 },{passive:true});
 sheet.addEventListener('touchend',e=>{
   if(startY!==null && !sending && e.changedTouches[0].clientY-startY>80 && sheet.scrollTop<=0) sheet.close();
   startY=null;
 },{passive:true});
 sheet.addEventListener('touchcancel',()=>{startY=null;});
}
cart.oncancel=e=>{if(sending)e.preventDefault();};renderCart();
function image(url:string,alt:string){const img=node('img');img.alt=alt;img.loading='lazy';if(url)img.src=url;return img;}
function available(p:ProductItem){return p.inStock&&p.buttonAction==='order'&&typeof p.price==='number';}
function productDetail(p:ProductItem){

 const root=byId('detail-body');
 const title=en?p.titleEn:p.titleUk;
 const variants=p.colorVariants||[];
 let variant=variants[0];
 const gallery=node('div');gallery.className='gallery';
 const track=node('div');track.className='frames';track.tabIndex=0;
 const controls=node('div');controls.className='gallery-controls';
 gallery.append(track,controls);
 const variantLabel=node('p');
 const swatches=node('div');swatches.className='swatches';
 const choices=variants.map(v=>{
   const name=en?v.nameEn:v.nameUk;
   const choice=button(name,()=>{variant=v;refresh();});
   choice.style.setProperty('--swatch',v.colorCode||'#ddd');
   swatches.append(choice);return choice;
 });
 function refresh(){
   const photos=[...new Set(variant?.photos?.length?variant.photos:variant?[variant.image]:[p.image,...(p.gallery||[]),p.secondaryImage])].filter((url):url is string=>Boolean(url));
   track.replaceChildren(...photos.map((url,i)=>image(url,title+' · '+(i+1))));
   track.scrollLeft=0;
   choices.forEach((choice,i)=>choice.setAttribute('aria-pressed',String(variants[i]===variant)));
   variantLabel.textContent=variant?t('Колір','Colour')+' · '+(en?variant.nameEn:variant.nameUk):'';
   controls.replaceChildren();controls.hidden=photos.length<2;
   let active=0;
   const go=(i:number)=>track.children[Math.max(0,Math.min(i,photos.length-1))]?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'nearest',inline:'start'});
   const prev=button('‹',()=>go(active-1)),next=button('›',()=>go(active+1));
   prev.ariaLabel=t('Попереднє фото','Previous photo');next.ariaLabel=t('Наступне фото','Next photo');
   const dots=node('div');dots.className='dots';
   const indicators=photos.map((_,i)=>{const dot=button('',()=>go(i));dot.ariaLabel=t('Фото ','Photo ')+(i+1);dots.append(dot);return dot;});
   const count=node('span');
   const sync=()=>{active=Math.min(photos.length-1,Math.round(track.scrollLeft/(track.clientWidth||1)));count.textContent=(active+1)+' / '+photos.length;prev.disabled=active===0;next.disabled=active===photos.length-1;indicators.forEach((d,i)=>d.setAttribute('aria-current',String(i===active)));};
   controls.append(prev,dots,count,next);track.onscroll=sync;sync();
   track.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();go(active+(e.key==='ArrowRight'?1:-1));}};
 }
 const details=node('details');details.append(node('summary',t('Матеріали та деталі','Materials and details')),node('p',en?p.descriptionEn:p.descriptionUk));details.open=true;
 root.replaceChildren(node('h2',title),gallery);
 if(variants.length)root.append(variantLabel,swatches);
 root.append(details);
 if(available(p))root.append(button(t('У кошик · ','Add to bag · ')+money(p.price!),()=>add({id:p.id,title:[title,variant&&(en?variant.nameEn:variant.nameUk)].filter(Boolean).join(' / '),color:variant?.id,price:p.price!,qty:1})));
 else root.append(node('p',en?p.statusBadgeEn:p.statusBadgeUk));
 detail.showModal();refresh();
}

const items=new Map([FARDRIVER_KEYCHAIN,KEYCHAIN_FALLBACK,...PRODUCTS].map(p=>[p.id,p]));
fetch('/api/catalog').then(r=>r.json()).then(({products})=>{for(const p of products)if(items.has(p.id))items.set(p.id,p);}).catch(()=>{});
for(const b of document.querySelectorAll<HTMLButtonElement>('[data-detail],[data-buy]'))b.onclick=()=>{
 const p=items.get((b.dataset.detail||b.dataset.buy)!);
 if(!p)return;
 if(b.dataset.detail||!available(p)||(p.colorVariants?.length||0)>1){productDetail(p);return;}
 add({id:p.id,title:en?p.titleEn:p.titleUk,color:p.colorVariants?.[0]?.id,price:p.price!,qty:1});
};
function openPanel(id:string){document.querySelector<HTMLDialogElement>('dialog[open]')?.close();byId<HTMLDialogElement>(id).showModal();}
for(const id of ['menu','search'])byId(id).onclick=()=>openPanel(id+'Panel');
document.querySelectorAll<HTMLButtonElement>('[data-open]').forEach(b=>b.onclick=()=>openPanel(b.dataset.open!));
document.querySelectorAll<HTMLAnchorElement>('.links a').forEach(a=>a.onclick=()=>a.closest('dialog')?.close());
const search=document.querySelector<HTMLInputElement>('input[type=search]')!;
search.oninput=()=>document.querySelectorAll<HTMLAnchorElement>('#searchPanel a').forEach(a=>a.hidden=!a.textContent?.toLowerCase().includes(search.value.toLowerCase().trim()));
const receipt=checkout.elements.namedItem('receipt') as HTMLInputElement;
receipt.onchange=()=>{byId('receipt-name').textContent=receipt.files?.[0]?.name||'';};
checkout.addEventListener('reset',()=>{byId('receipt-name').textContent='';});
const cinema=byId<HTMLDialogElement>('cinema');
for(const link of document.querySelectorAll<HTMLAnchorElement>('[data-film]')){
 link.onclick=e=>{
   if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
   e.preventDefault();
   const frame=document.createElement('iframe');
   frame.src='https://www.youtube-nocookie.com/embed/'+link.dataset.film+'?autoplay=1&playsinline=1&start='+link.dataset.start+'&hl='+(en?'en':'uk');
   frame.title=link.textContent?.trim()||'YouTube';
   frame.allow='autoplay; encrypted-media; fullscreen';frame.allowFullscreen=true;
   frame.referrerPolicy='strict-origin-when-cross-origin';
   byId('screen').replaceChildren(frame);byId<HTMLAnchorElement>('watch-direct').href=link.href;
   cinema.showModal();
 };
}
cinema.addEventListener('close',()=>byId('screen').replaceChildren());
checkout.onsubmit=async e=>{
 e.preventDefault();if(sending||!lines.length)return;
 const data=new FormData(checkout);data.set('cart',JSON.stringify(lines));data.set('totalAmount',String(total()));data.set('productId','premium-cart');data.set('browserKey',orderBrowserKey());data.set('submissionKey',key);data.set('initData',app?.initData||'');
 sending=true;cart.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=true);byId('message').textContent=t('Надсилаємо замовлення…','Sending your order…');
 try{const r=await fetch('/api/order',{method:'POST',body:data});const d=await r.json();if(!r.ok||!d.ok){throw Error(({ 'reopen-plate-editor':t('Створіть макет повторно, щоб додати рельєф для друку.','Recreate the plate design to include its printable relief.'), 'catalog-changed':t('Каталог змінився. Оновіть товари в кошику.','The catalogue changed. Update your bag.'), 'invalid-customer-details':t('Перевірте повне ім’я, телефон та відділення.','Check your name, phone and branch.'), 'invalid-receipt':t('Перевірте формат і розмір квитанції.','Check receipt format and size.') } as Record<string,string>)[d.error]||t('Не вдалося оформити замовлення. Спробуйте ще раз.','Order failed. Please try again.'));}
 lines=[];updated();checkout.reset();byId('message').textContent=t('Замовлення №','Order #')+d.orderNumber+t(' прийнято.',' received.');}
 catch(error){byId('message').textContent=(error as Error).message;}
 finally{sending=false;cart.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=false);renderCart();}
};

if(document.body.hasAttribute('data-studio'))openPanel('editor');
