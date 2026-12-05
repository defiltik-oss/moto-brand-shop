import { radio } from './cityRadio';

export const models = ['City 350', 'Kugoo G2', 'Pit 125', 'Sur-Ron'];
const prices = [0, 30, 55, 75];
const fresh = {jet:0,score:0,shards:0,model:0,owned:[0],power:0,frame:'#d26346',trim:'#849b9c',glow:'#aaf5ff',coat:'#ce5c41',opened:[] as string[],task:'',progress:0,secret:false,snow:1};
const key='podillia-winter-v2';
export const save={...fresh};
try { Object.assign(save,JSON.parse(localStorage.getItem(key)||'{}')); } catch {}
export function store(){try{localStorage.setItem(key,JSON.stringify(save))}catch{}}
export const byId=(id:string)=>document.getElementById(id)!;
export function reward(jet:number,points:number,shards=0){save.jet+=jet;save.score+=points;save.shards+=shards;store()}
const targets=[700,3000,120];
const tasks=['метрів на задньому колесі','метрів маршруту','секунд біля магазинів'];
export function advance(kind:number,value:number){
  if(!save.task)return;
  const index=Number(save.task.split('-')[1])%3;
  if(index!==kind)return;
  save.progress+=value;
  if(save.progress>=targets[index]){save.task='';reward(18,100,3);byId('notice').textContent='Завдання виконано · +18 JET'}
}
type Row={name:string,avatar:string,shards:number,score:number};
export interface Ranking {read():Promise<Row[]>}
const ranking:Ranking={async read(){return [
  {name:'Іскра',avatar:'🦊',shards:21,score:540},{name:'Крижинка',avatar:'🐺',shards:12,score:280},
  {name:'Ви',avatar:'🛵',shards:save.shards,score:save.score}
].sort((a,b)=>b.score-a.score)}};
export function menu(){
  const panel=byId('panel'),content=byId('content'),note=byId('notice');
  function button(label:string,fn:()=>void){const b=document.createElement('button');b.textContent=label;b.onclick=fn;content.append(b);return b}
  function line(label:string){const p=document.createElement('p');p.textContent=label;content.append(p)}
  function garage(){
    content.replaceChildren();line(save.jet+' JET');
    models.forEach((name,i)=>button(name+' · '+(save.owned.includes(i)?i===save.model?'Обрано':'Обрати':prices[i]+' JET'),()=>{
      if(!save.owned.includes(i)){if(save.jet<prices[i]){note.textContent='Бракує JET';return}save.jet-=prices[i];save.owned.push(i)}
      save.model=i;store();garage()
    }));
    for(const [field,label] of [['frame','Рама'],['trim','Дека / диски'],['glow','Підсвітка'],['coat','Куртка']] as const){
      const l=document.createElement('label'),input=document.createElement('input');input.type='color';input.value=save[field];l.textContent=label;input.onchange=()=>{save[field]=input.value;store()};l.append(input);content.append(l)
    }
    button('Потужність і швидкість +1 · 15 JET',()=>{if(save.jet>=15&&save.power<5){save.jet-=15;save.power++;store();garage()}else note.textContent='Бракує JET або досягнуто максимуму'})
  }
  function calendar(){
    content.replaceChildren();const now=new Date(),day=now.getMonth()===11?now.getDate():0;
    line(save.task?'Завдання · '+Math.floor(save.progress)+' / '+targets[Number(save.task.split('-')[1])%3]+' '+tasks[Number(save.task.split('-')[1])%3]:'1–30 грудня · пропущена комірка коштує 5 JET');
    const grid=document.createElement('div');grid.className='cells';content.append(grid);
    for(let i=1;i<=30;i++){const id=now.getFullYear()+'-'+i,b=button(String(i),()=>{
      if(save.task){note.textContent='Спочатку завершіть активне завдання';return}
      if(i<day&&save.jet<5){note.textContent='Бракує JET';return}
      save.opened.push(id);save.task=id;save.progress=0;reward(i===day?6:1,10,1);calendar()
    });grid.append(b);b.disabled=i>day||save.opened.includes(id);if(save.opened.includes(id))b.textContent='✓'}
  }
  byId('garage').onclick=garage;byId('advent').onclick=calendar;byId('rank').onclick=async()=>{const rows=await ranking.read();content.replaceChildren();line('Локальний рейтинг · демо-суперники');for(const r of rows)line(r.avatar+' '+r.name+' · '+r.shards+' оск. · '+r.score+' оч.')};
  byId('play').onclick=()=>{panel.hidden=true;document.body.dataset.play='true';window.dispatchEvent(new Event('ride-start'))};
  byId('menu').onclick=()=>{panel.hidden=false;document.body.dataset.play='false';store();window.dispatchEvent(new Event('ride-pause'))};
  const skip=radio(byId('track'),byId('music') as HTMLButtonElement);byId('next').onclick=()=>skip(1);
  const snow=byId('snow') as HTMLSelectElement;snow.value=String(save.snow);snow.onchange=()=>{save.snow=Number(snow.value);store()};
  window.addEventListener('pagehide',store);
  requestAnimationFrame(() => requestAnimationFrame(() => byId('loading').classList.add('loading-complete')));
}
