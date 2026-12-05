export function radio(label:HTMLElement,play:HTMLButtonElement){
  const tracks=[{name:'Сніг на FM',notes:[146.83,174.61,220,261.63],beat:720},{name:'Після опівночі',notes:[130.81,164.81,196,246.94],beat:910},{name:'Останній трамвай',notes:[110,138.59,164.81,207.65],beat:620}];
  let ctx:AudioContext|undefined,index=0,timer=0,step=0,playing=false;
  function tone(hz:number,length:number,volume=.04){
    if(ctx?.state!=='running')return;
    const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime;
    o.type='sine';o.frequency.value=hz;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+length);o.connect(g).connect(ctx.destination);o.start();o.stop(t+length);o.onended=()=>{o.disconnect();g.disconnect()};}
  function update(){clearInterval(timer);label.textContent=tracks[index].name;play.textContent=playing?'Ⅱ':'▶';
    if(!playing||document.hidden)return;
    const t=tracks[index],beat=()=>{tone(t.notes[step%4],1.8);tone(t.notes[(step+2)%4]/2,2.2,.025);step++};beat();timer=window.setInterval(beat,t.beat);}
  play.onclick=async()=>{ctx??=new AudioContext();await ctx.resume();playing=!playing;update()};
  document.addEventListener('visibilitychange',update);update();
  return (n:number)=>{index=(index+n+tracks.length)%tracks.length;step=0;update()};
}
