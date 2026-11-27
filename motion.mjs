const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const turn = Math.PI * 2;
const artwork = new Map();
let unbind = () => {};
let lastGesture;

function move(node, frames, options) {
  if (!node || reduced.matches || !node.animate) return;
  return node.animate(frames, options);
}

// Draw a ribbed torus with a twisted cross-section. Depth sorting lets the
// inside of the ring occlude the far side at every camera angle.
function renderSculpture(route, resolution) {
  const key = route + resolution;
  if (artwork.has(key)) return artwork.get(key);
  const canvas = document.createElement('canvas');
  const w = 620, h = 450;
  canvas.width = w * resolution;
  canvas.height = h * resolution;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(resolution, resolution);
  const view = { book: -.44, review: -.18, appointments: -.55, staff: -.69 }[route];
  const tilt = route === 'review' ? .82 : .94;
  const cs = Math.cos(view), sn = Math.sin(view);
  function surface(t, v) {
    const angle = v + .72 * Math.sin(2*t + .5) +  .34*Math.sin(t);
    const flute = 1 + .024*Math.cos(18*v + 2*t);
    const r = 131 + 7*Math.cos(3*t+.5) + 49*flute*Math.cos(angle);
    const x = r*Math.cos(t), y = r*Math.sin(t);
    const z = 57*flute*Math.sin(angle) + 24*Math.sin(2*t-.9);
    const up = y*Math.cos(tilt) - z*Math.sin(tilt);
    const depth = y*Math.sin(tilt) + z*Math.cos(tilt);
    const perspective = 720/(740-depth);
    return { x:310+(x*cs-up*sn)*perspective*1.32,
      y:220+(x*sn+up*cs)*perspective*1.32, z:depth };
  }
  const faces = [], slices = 192, bands = 72;
  const mesh = Array.from({length:slices+1}, (_,i) =>
    Array.from({length:bands+1}, (_,j) => surface(i*turn/slices, j*turn/bands)));
  for (let i=0; i<slices; i++) for (let j=0; j<bands; j++) {
    const a=mesh[i][j], b=mesh[i+1][j], c=mesh[i+1][j+1], d=mesh[i][j+1];
    const ax=b.x-a.x, ay=b.y-a.y, az=b.z-a.z;
    const bx=d.x-a.x, by=d.y-a.y, bz=d.z-a.z;
    const nx=ay*bz-az*by, ny=az*bx-ax*bz, nz=ax*by-ay*bx;
    const length=Math.hypot(nx,ny,nz)||1;
    const normal=[nx/length, ny/length, nz/length];
    const front = normal[2];
    if(front < -.04) continue;
    const t=i*turn/slices, v=j*turn/bands;
    const light = Math.max(0, -.45*normal[0]-.7*normal[1]+.54*front);
    const rim = (1-Math.abs(front))**2;
    const mirror = Math.max(0,Math.cos(5*normal[0]-2.5*normal[1]+1.1*front));
    const rib = .5+.5*Math.cos(i*turn/4);
    const shine = .07 + .36*light + .44*mirror**8 + .2*rim + .12*rib;
    const pearl = .5+.5*Math.cos(t*1.65+v*.35+.3);
    const base = [160+76*pearl, 60+97*pearl, 86+74*(1-pearl)];
    const color = base.map(n=>Math.min(255,Math.round(n*shine + 89*light**7 + 44*mirror**16)));
    faces.push({a,b,c,d,z:(a.z+b.z+c.z+d.z)/4,color:'rgb('+color.join(',')+')',rib});
  }
  faces.sort((a,b)=>a.z-b.z);
  for(const f of faces){
    ctx.beginPath(); ctx.moveTo(f.a.x,f.a.y); ctx.lineTo(f.b.x,f.b.y);
    ctx.lineTo(f.c.x,f.c.y); ctx.lineTo(f.d.x,f.d.y); ctx.closePath();
    ctx.fillStyle=f.color;ctx.strokeStyle=f.color;ctx.lineWidth=.65;ctx.fill();ctx.stroke();
    if(f.rib>.9){
      ctx.beginPath();ctx.moveTo(f.a.x,f.a.y);ctx.lineTo(f.d.x,f.d.y);
      ctx.strokeStyle='rgba(255,214,180,.43)';ctx.lineWidth=.85;ctx.stroke();
    }
  }
  artwork.set(key,canvas);
  return canvas;
}

export function bindScene(hero, route) {
  unbind();
  const stage=hero.querySelector('.art-stage'), canvas=hero.querySelector('.sculpture');
  const ctx=canvas.getContext('2d');
  if (!ctx) return;
  const scale = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const texture=renderSculpture(route,scale);
  canvas.width=texture.width; canvas.height=texture.height;
  ctx.drawImage(texture,0,0);
  // Stagger horizontal strips into alignment, then leave a static raster.
  let assemblyFrame = 0;
  if (!reduced.matches) {
    const start = performance.now();
    const duration = route === 'book' ? 1350 : 760;
    const count = 38;
    function assemble(now) {
      const progress = Math.min(1, (now - start) / duration);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < count; i++) {
        const local = Math.min(1, Math.max(0, (progress - i/count*.28)/.72));
        const drift = (1-local)**3;
        const y = Math.floor(i*canvas.height/count);
        const height = Math.floor((i+1)*canvas.height/count) - y;
        ctx.globalAlpha = Math.min(1, local*2.6);
        const dx = Math.sin(i*.31)*canvas.width*.24*drift;
        ctx.drawImage(texture, 0,y,canvas.width,height, dx,y,canvas.width,height);
      }
      ctx.globalAlpha = 1;
      if (progress < 1 && !reduced.matches) assemblyFrame = requestAnimationFrame(assemble);
      else { ctx.clearRect(0,0,canvas.width,canvas.height); ctx.drawImage(texture,0,0); }
    }
    assemble(start);
    move(canvas,[{transform:'rotate(-8deg) scale(.87)'},{transform:'rotate(0) scale(1)'}],
      {duration,easing:'cubic-bezier(.16,.72,.2,1)'});
  }
  const reset = () => { stage.style.transform=''; };
  const tilt = event => {
    if(reduced.matches || event.pointerType !== 'mouse') return;
    const rect=hero.getBoundingClientRect();
    const x=(event.clientX-rect.left)/rect.width-.5, y=(event.clientY-rect.top)/rect.height-.5;
    stage.style.transform='perspective(900px) rotateY('+x*19+'deg) rotateX('+(-y*13)+'deg) translate('+x*10+'px,'+y*7+'px)';
  };
  hero.addEventListener('pointermove',tilt); hero.addEventListener('pointerleave',reset);
  unbind=()=>{cancelAnimationFrame(assemblyFrame);hero.removeEventListener('pointermove',tilt);hero.removeEventListener('pointerleave',reset);};
}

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
export function mochiGesture(action) {
  lastGesture?.cancel();
  const body=document.querySelector('.mochi-body');
  const angle=action==='staff' || action==='call' ? -14 : 9;
  lastGesture=move(body,[{transform:'translateY(0)'},{transform:'translateY(-5px) rotate('+angle+'deg) scale(.98,1.08)'},{transform:'translateY(1px) scale(1.07,.94)'},{transform:'none'}],{duration:620,easing:'ease-in-out'});
  move(body.querySelector('.eye'),[{transform:'scaleY(1)'},{transform:'scaleY(.12)'},{transform:'scaleY(1)'}],{duration:145,delay:660});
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
