const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const turn = Math.PI * 2;

let unbind = () => {};

function move(node, frames, options) {
  if (!node || reduced.matches || !node.animate) return;
  return node.animate(frames, options);
}

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const ease = t => 1 - (1 - clamp(t, 0, 1)) ** 3;
function glide(t) {
  t = clamp(t, 0, 1);
  return t ** 3 * (t * (6 * t - 15) + 10);
}

export function bindScene(hero) {
  unbind();
  const canvas = hero.querySelector('.mochi-scene');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let w = 0, h = 0, scale = 0, frame, started, last, gazeX = 0, gazeY = 0;
  let pointer = null, booped = -Infinity;
  const button = canvas.parentElement;

  function oval(x,y,rx,ry,color,angle=0) {
    ctx.beginPath();
    ctx.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),angle,0,turn);
    ctx.fillStyle=color;
    ctx.fill();
  }

  function shaded(x,y,rx,ry,stops,angle=0) {
    const g=ctx.createRadialGradient(x-rx*.35,y-ry*.48,rx*.04,x,y,Math.max(rx,ry)*1.08);
    stops.forEach(([at,color])=>g.addColorStop(at,color));
    oval(x,y,rx,ry,g,angle);
  }

  function draw(now) {
    frame=0;
    started ??= now;
    const dt=Math.min(45, now-(last ?? now));
    last=now;
    const still=reduced.matches;
    const age=still ? 2600 : now-started;
    const peek=glide(age/950);
    const walk=glide((age-1000)/1600);
    const steps=6;
    const phase=walk*steps;
    const activity=Math.min(glide(phase*2),glide((steps-phase)*2));
    const sway=Math.sin(phase*Math.PI)*activity;
    const bodyBob=-(Math.sin(phase*Math.PI)**2) * activity * 5;
    const lean=-(peek-walk)*.15+sway*.055;
    const t=now/1000, hit=now-booped, angry=hit<900;
    const hop=still || hit<0 || hit>680 ? 0 : Math.sin(hit/680*Math.PI)*19;
    const breath=still ? 0 : Math.sin(t*2.5)*.018;
    const rect=canvas.getBoundingClientRect();
    const progress=1-Math.exp(-dt*.018);
    const px=pointer ? clamp((pointer.x-rect.left-w*.5)/(w*.43),-1,1) : 0;
    const py=pointer ? clamp((pointer.y-rect.top-h*.5)/(h*.42),-1,1) : 0;
    gazeX+=((still?0:px)-gazeX)*progress;
    gazeY+=((still?0:py)-gazeY)*progress;

    ctx.clearRect(0,0,w,h);
    ctx.save();
    ctx.translate(w*(1.33-.38*peek-.45*walk),h*.53);
    ctx.scale(scale,scale);
    shaded(0,101,116-hop,17,[[0,'#101d18a8'],[1,'#0a141100']]);
    const skin=angry ? [[0,'#ffc28f'],[.48,'#eb775f'],[1,'#902a49']] :
      [[0,'#f2ffd0'],[.37,'#b9edac'],[.68,'#74c997'],[1,'#347e69']];
    const stride=w*.45/(scale*steps);
    for(const side of [-1,1]){
      const cycle=(phase+(side===1?1:0))%2;
      const swing=cycle<1;
      // During stance the foot moves right relative to Mochi at the same speed he walks left.
      const shift=swing ? .5+cycle-2*glide(cycle) : cycle-1.5;
      const lift=swing ? Math.sin(cycle*Math.PI)**2 * activity : 0;
      const x=side*54+shift*stride*activity;
      shaded(x,82-lift*20-hop,32,20,skin,side*.18+lift*.2);
      oval(x-4,86-lift*20-hop,12,5,'#efffd746',side*.18);
    }
    ctx.translate(0,bodyBob-hop);
    ctx.rotate(still?0:gazeX*.075+lean);
    ctx.scale(1+breath,1-breath);
    const wave=still?0:Math.sin(t*5)*6*glide((age-2550)/550);
    shaded(-92,21+sway*10,25,23,skin,-.54);
    shaded(92,18-sway*10+wave,23,24,skin,.54);
    shaded(0,0,103,93,skin);
    shaded(-27,-58,47,17,[[0,'#fffeef42'],[1,'#fffeef00']],-.29);

    const fx=gazeX*16, fy=gazeY*10;
    for(const side of [-1,1]){
      const cheek=fx+side*55;
      shaded(cheek,19+fy,19,10,[[0,'#ffb8b9dd'],[1,'#f5a19500']],side*.12);
      for(let i=-1;i<=1;i++) oval(cheek+i*5,18+fy+i%2,1.1,1.3,'#fef4d1a6');
    }
    const blink=still?1:Math.max(.065,1-Math.max(0,1-Math.abs(now%4300-3900)/93));
    ctx.save();
    ctx.translate(fx,-18+fy);
    ctx.scale(1,blink);
    shaded(0,0,51,48,[[0,'#ffffed'],[.55,'#fff6d8'],[1,'#c4d7a7']]);
    const ix=gazeX*19, iy=gazeY*16;
    shaded(ix,iy,24,27,[[0,'#8ad0aa'],[.51,'#428777'],[.81,'#214943'],[1,'#102827']]);
    oval(ix,iy,14,18,'#0d2322');
    oval(ix-8,iy-10,7,6,'#fffef3');
    oval(ix+6,iy+6,2,2,'#c6f5db');
    ctx.restore();
    if(angry) {
      ctx.strokeStyle='#6a2d3b';
      ctx.lineWidth=6;
      ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(fx-35,fy-43);ctx.quadraticCurveTo(fx-11,fy-41,fx+33,fy-54);ctx.stroke();
      oval(fx,46+fy,12,5,'#732e3e');
    }else{
      const y=42+fy;
      ctx.beginPath();
      ctx.moveTo(fx-16,y-3);
      ctx.quadraticCurveTo(fx,y+5,fx+16,y-3);
      ctx.bezierCurveTo(fx+12,y+17,fx-12,y+17,fx-16,y-3);
      ctx.fillStyle='#234039';
      ctx.fill();
      oval(fx+2,y+9,6,2.5,'#f5aaa8');
    }
    if(hit<740) {
      ctx.globalAlpha=1-clamp((hit-420)/320,0,1);
      for(let i=0;i<8;i++){
        const angle=i*turn/8, r=103+ease(hit/740)*36;
        oval(Math.cos(angle)*r,Math.sin(angle)*r,3,3,i%2?'#ffd9a3':'#fff3de');
      }
    }
    ctx.restore();
    if((!still || angry) && !document.hidden && button.isConnected) frame=requestAnimationFrame(draw);
  }

  function wake() {
    if(!frame && w && h && !document.hidden && button.isConnected) frame=requestAnimationFrame(draw);
  }
  const observer=new ResizeObserver(()=>{
    const r=canvas.getBoundingClientRect();
    w=r.width;h=r.height;
    const dpr=Math.min(2,devicePixelRatio||1);
    scale=Math.min(w/300,h/260);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    wake();
  });
  const track=event=>{if(event.pointerType!=='touch') pointer=event;};
  const reset=()=>{pointer=null;};
  const boop=()=>{booped=performance.now();wake();};
  observer.observe(canvas);
  window.addEventListener('pointermove',track,{passive:true});
  document.documentElement.addEventListener('pointerleave',reset);
  document.addEventListener('visibilitychange',wake);
  reduced.addEventListener('change',wake);
  button.addEventListener('click',boop);
  unbind=()=>{
    cancelAnimationFrame(frame);observer.disconnect();
    window.removeEventListener('pointermove',track);
    document.documentElement.removeEventListener('pointerleave',reset);
    document.removeEventListener('visibilitychange',wake);
    reduced.removeEventListener('change',wake);
    button.removeEventListener('click',boop);
  };
}

export function unbindScene() { unbind(); }

export function enterPage(root) {
  const title=root.querySelector('h1');
  title.setAttribute('aria-label',title.textContent.trim());
  let n=0;
  for(const line of title.querySelectorAll('.headline-line')){
    const value=line.textContent;
    line.setAttribute('aria-hidden','true');
    line.replaceChildren(...Array.from(value, char=>{
      const letter=document.createElement('span');
      letter.textContent=char;
      move(letter,[{opacity:0,filter:'blur(4px)'},{opacity:1,filter:'blur(0px)'}],
        {duration:340,delay:95+32*n++,fill:'backwards'});
      return letter;
    }));
  }
  for(const [i,node] of [...root.querySelectorAll('.hero p,.discover,.card')].slice(0,8).entries()){
    move(node,[{opacity:0,transform:'translateY(13px)'},{opacity:1,transform:'translateY(0)'}],
      {duration:640,delay:80+i*50,easing:'cubic-bezier(.2,.75,.2,1)',fill:'backwards'});
  }
}
export function chooseMotion(element){
  move(element,[{boxShadow:'0 0 0 0 rgba(255,159,136,.65)'},{boxShadow:'0 0 0 9px rgba(255,159,136,0)'}],{duration:540,easing:'ease-out'});
}
export function printTicket(card) {
  if (!card) return;
  move(card,[
    {clipPath:'inset(0 0 100% 0)',transform:'translateY(-13px)'},
    {clipPath:'inset(0 0 38% 0)',offset:.45},
    {clipPath:'inset(0)',transform:'translateY(0)'}
  ],{duration:900,easing:'cubic-bezier(.26,.72,.24,1)'});
  move(card.querySelector('.ticket'),[{opacity:0,letterSpacing:'.12em'},{opacity:1,letterSpacing:'-.05em'}],
    {duration:510,delay:340,fill:'backwards'});
}
// The field settles completely at rest. Input wakes it for a finite ripple.
export function startDust(){
  const canvas=document.querySelector('#particles'), ctx=canvas.getContext('2d');
  if(!ctx) return;
  let width,height,dots=[],frame=0,rings=[],pointer=null,energy=0;
  function resize(){
    width=innerWidth;height=innerHeight;
    const scale=Math.min(2,devicePixelRatio||1);
    canvas.width=width*scale;canvas.height=height*scale;ctx.setTransform(scale,0,0,scale,0,0);
    let seed=931;const rand=()=>((seed=seed*16807%2147483647)/2147483647);
    dots=Array.from({length:Math.min(260,Math.round(width*height/3800))},()=>({x:rand()*width,y:rand()*height,r:.35+rand()*.85,a:.18+rand()*.48}));
    wake();
  }
  function draw(now){
    frame=0;ctx.clearRect(0,0,width,height);
    const still=reduced.matches; if(still) {rings=[];energy=0;}
    rings=rings.filter(r=>now-r.at<850);
    for(const d of dots){
      let x=d.x,y=d.y,boost=0;
      if(pointer && energy>.01){
        const dx=x-pointer.x,dy=y-pointer.y,dist=Math.hypot(dx,dy)||1;
        const push=Math.max(0,1-dist/145)*energy;
        x+=dx/dist*push*25;y+=dy/dist*push*25;boost=push;
      }
      for(const r of rings){
        const t=(now-r.at)/850,dx=x-r.x,dy=y-r.y,dist=Math.hypot(dx,dy)||1;
        const displacement=Math.max(0,1-Math.abs(dist-t*245)/40)*(1-t);
        x+=dx/dist*displacement*18;y+=dy/dist*displacement*18;boost+=displacement;
      }
      ctx.fillStyle='rgba(255,213,196,'+Math.min(1,d.a+boost*.4)+')';
      ctx.beginPath();ctx.arc(x,y,d.r+boost*.8,0,turn);ctx.fill();
    }
    energy*=.94;
    if(energy>.015||rings.length) wake();
  }
  function wake(){if(!frame&&!document.hidden)frame=requestAnimationFrame(draw);}
  window.addEventListener('resize',resize);
  window.addEventListener('pointermove',e=>{if(!reduced.matches){pointer={x:e.clientX,y:e.clientY};energy=1;wake();}},{passive:true});
  window.addEventListener('pointerdown',e=>{if(!reduced.matches){rings=rings.slice(-2);rings.push({x:e.clientX,y:e.clientY,at:performance.now()});wake();}},{passive:true});
  document.addEventListener('visibilitychange',wake);
  reduced.addEventListener('change',wake);
  resize();
}
