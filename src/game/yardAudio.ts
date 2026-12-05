export function yardAudio(button:HTMLButtonElement){
  let ctx:AudioContext|undefined,osc:OscillatorNode|undefined,gain:GainNode|undefined,enabled=false;
  try{enabled=localStorage.getItem('yard-audio')!=='off';}catch{enabled=true;}
  const label=()=>{button.textContent=enabled?'Звук увімк.':'Звук вимк.';button.setAttribute('aria-pressed',String(enabled));};
  label();
  function unlock(){
    if(!enabled||document.hidden)return;
    try{
      if(!ctx){
        ctx=new AudioContext();osc=ctx.createOscillator();gain=ctx.createGain();
        gain.gain.value=0;osc.type='triangle';osc.connect(gain).connect(ctx.destination);osc.start();
      }
      if(ctx.state==='suspended')void ctx.resume().catch(()=>{});
    }catch{}
  }
  button.onclick=()=>{
    enabled=!enabled;label();try{localStorage.setItem('yard-audio',enabled?'on':'off');}catch{}
    if(enabled)unlock();else if(ctx)void ctx.suspend().catch(()=>{});
  };
  document.addEventListener('pointerdown',unlock);document.addEventListener('keydown',unlock);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&ctx)void ctx.suspend().catch(()=>{});});
  function chirp(hz:number,duration=.08){
    if(!enabled||ctx?.state!=='running')return;
    const t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain();
    o.frequency.setValueAtTime(hz,t);o.frequency.exponentialRampToValueAtTime(hz*.65,t+duration);
    g.gain.setValueAtTime(.037,t);g.gain.exponentialRampToValueAtTime(.0001,t+duration);
    o.connect(g).connect(ctx.destination);o.start();o.stop(t+duration);o.onended=()=>{g.disconnect();o.disconnect();};
  }
  let lastSkid=0;
  return {chirp,update(speed:number,riding:boolean,bike:boolean,steer:number,braking:boolean){
    if(!enabled||ctx?.state!=='running'||!osc||!gain)return;
    const t=ctx.currentTime;
    if(speed>4&&(Math.abs(steer)>.65||braking)&&t-lastSkid>.48){
      chirp(braking?390:310,.055);lastSkid=t;
    }
    osc.frequency.setTargetAtTime((bike?76:106)+speed*(braking?3:7)+Math.abs(steer)*speed*2,t,.08);
    gain.gain.setTargetAtTime(riding?Math.min(.044,speed*.004):0,t,.06);
  }};
}


