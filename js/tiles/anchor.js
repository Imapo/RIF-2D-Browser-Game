/* ============================================================
   RIF · ПЛИТА: ЯКОРЬ (js/tiles/anchor.js)
   Люк, стойка, лебёдка, цепь и самодельный якорь.
   Клик по якорю: опущен → поднять, поднят → опустить.
   Спуск до дна плавно глушит ход плота, подъём возвращает.
   ============================================================ */
(function(){
'use strict';
const R=window.RaftTiles;
if(!R||typeof R.register!=='function')return;

const ST={UP:0,LOW:1,DOWN:2,RAISE:3};
const HOLE={x:0,y:3,rx:10.5,ry:7.5};
const TAU=Math.PI*2;
const cl01=v=>v<0?0:v>1?1:v;
const nowS=()=>performance.now()/1000;
const moving=c=>c&&(c.st===ST.LOW||c.st===ST.RAISE);
let ease=1,updateHooked=false,tileBuf=null;

/* ---------- звуки ---------- */
R.sound('anchorChain',a=>{
  const up=a.k==='up',j=Math.random();
  for(let i=0;i<3;i++){
    const f=(up?520:400)+j*260+i*(up?90:-60);
    a.T(f,.045,'square',.11,f*.6,i*.028);
    a.N(.035,2400+j*900,2.4,.09,'bandpass',900,i*.028);
  }
  a.T(up?150:120,.1,'triangle',.07,up?200:90);
});
R.sound('anchorDrop',a=>{a.N(.34,900,.9,.26,'bandpass',260);a.T(180,.22,'sine',.16,70);
  a.N(.2,2600,1.4,.1,'bandpass',700,.05);a.T(90,.3,'triangle',.12,52,.06);});
R.sound('anchorHit',a=>{a.T(62,.34,'sine',.42,34);a.N(.26,320,1,.3,'lowpass',110);
  a.T(240,.16,'triangle',.16,120,.02);a.N(.18,1500,1.6,.12,'bandpass',420,.04);a.T(410,.5,'sine',.07,300,.05);});
R.sound('anchorLift',a=>{a.T(70,.36,'sine',.3,150);a.N(.34,420,1.1,.24,'lowpass',900);
  a.N(.2,1800,1.8,.1,'bandpass',600,.1);a.T(300,.2,'triangle',.1,520,.14);});
R.sound('anchorMount',a=>{a.T(168,.09,'triangle',.32,72);a.N(.06,780,1.5,.24,'bandpass',260);
  a.T(520,.16,'square',.12,300,.03);a.N(.14,1900,1.3,.12,'bandpass',600,.04);a.T(96,.24,'sine',.2,54,.05);});
R.sound('anchorDeny',a=>{a.T(190,.2,'sawtooth',.11,120);a.N(.1,420,1.2,.08,'lowpass',220);});

/* ---------- примитивы ---------- */
function line(c,p,w,col){
  c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(p[0],p[1]);
  if(p.length===4)c.lineTo(p[2],p[3]);else c.quadraticCurveTo(p[2],p[3],p[4],p[5]);
  c.stroke();
}
function rod(c,p,w,dark,mid,hi){
  line(c,p,w+1,dark);line(c,p,w,mid);
  c.save();c.translate(-w*.18,-w*.18);line(c,p,w*.28,hi);c.restore();
}
function lashing(c,x,y,w,h,n){
  for(let i=0;i<n;i++){
    const yy=y-h/2+h*(i+.5)/n;
    line(c,[x-w/2,yy+.5,x+w/2,yy-.5],h/n+.35,'#4a3519');
    line(c,[x-w/2+.2,yy+.4,x+w/2-.2,yy-.6],h/n-.15,i%2?'#c2a266':'#d6ba7e');
  }
}
function nail(g,x,y){
  g.fillStyle='#231a14';g.beginPath();g.arc(x,y,1,0,TAU);g.fill();
  g.fillStyle='#b9aea0';g.beginPath();g.arc(x-.25,y-.3,.4,0,TAU);g.fill();
}
function log(g,x0,y0,x1,y1,w){
  g.lineCap='round';rod(g,[x0,y0,x1,y1],w,'#24160b','#7d5733','#b48a58');
  const dx=x1-x0,dy=y1-y0,L=Math.hypot(dx,dy)||1,nx=-dy/L,ny=dx/L;
  for(const[a,b,o]of[[.12,.38,.18],[.5,.82,-.12],[.62,.7,.28]])
    line(g,[x0+dx*a+nx*w*o,y0+dy*a+ny*w*o,x0+dx*b+nx*w*o,y0+dy*b+ny*w*o],.6,'rgba(45,25,10,.7)');
}
function pulley(g,x,y,r,ang){
  g.fillStyle='#20140d';g.beginPath();g.arc(x,y,r+.7,0,TAU);g.fill();
  g.fillStyle='#8d5436';g.beginPath();g.arc(x,y,r,0,TAU);g.fill();
  g.fillStyle='#3a2518';g.beginPath();g.arc(x,y,r*.65,0,TAU);g.fill();
  for(let i=0;i<3;i++){const a=ang+i*TAU/3;line(g,[x,y,x+Math.cos(a)*r*.7,y+Math.sin(a)*r*.7],.8,'#b77c55');}
  nail(g,x,y);
}
function anchorShape(c){
  c.save();c.lineCap='round';c.lineJoin='round';
  c.strokeStyle='#241a14';c.lineWidth=2.3;c.beginPath();c.arc(0,2.4,2.3,0,TAU);c.stroke();
  c.strokeStyle='#8a6a54';c.lineWidth=1.2;c.stroke();
  rod(c,[0,5,.2,19.5],3,'#1e140f','#7a4a30','#c08a62');
  rod(c,[-8,13.4,-7,21,.2,20.5],2.3,'#1e140f','#6e4431','#b07c58');
  rod(c,[.2,20.5,7.4,21,8,13],2.3,'#1e140f','#623c2c','#a5714f');
  for(const[x,y]of[[-5.4,18.2],[-2.7,20],[3,20.1],[5.6,18]])line(c,[x-.5,y-1,x+.5,y+1],.55,'#2c1a10');
  const plate=(p,col)=>{
    c.fillStyle=col;c.strokeStyle='#1e140f';c.lineWidth=.8;c.beginPath();c.moveTo(p[0],p[1]);
    for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.closePath();c.fill();c.stroke();
  };
  plate([-8.8,10,-5.2,14.2,-6.8,16.6,-9,15],'#75808a');
  plate([8.8,9.6,9,14.8,6.8,16.4,5.2,13.8],'#69737c');
  c.fillStyle='#d5dbe0';for(const x of[-7.4,7.4]){c.beginPath();c.arc(x,14,.65,0,TAU);c.fill();}
  rod(c,[-8,7.8,-1,5.8,8,6.6],2.4,'#24160b','#835c36','#bd935f');
  c.fillStyle='#d0a974';c.beginPath();c.ellipse(8,6.6,.8,1.2,0,0,TAU);c.fill();
  lashing(c,0,6.8,4.6,3.6,4);
  c.save();c.translate(0,12);c.scale(.78,.74);c.translate(0,-12.6);
  const sg=c.createLinearGradient(-5,9,5,17);
  sg.addColorStop(0,'#a9a89c');sg.addColorStop(.55,'#74756c');sg.addColorStop(1,'#43453f');
  c.fillStyle=sg;c.strokeStyle='#22231f';c.lineWidth=.8;
  c.beginPath();c.moveTo(-3.6,9.6);c.lineTo(1.2,9);c.lineTo(4.8,11.4);c.lineTo(4.2,15.4);
  c.lineTo(.6,16.8);c.lineTo(-4.2,15.2);c.lineTo(-5,12);c.closePath();c.fill();c.stroke();
  line(c,[-2.8,10.6,.4,10.1],.6,'rgba(235,235,215,.55)');
  line(c,[-4.8,11.6,4.4,15],1.5,'#4a3519');line(c,[-4.8,11.6,4.4,15],.85,'#d0b377');
  line(c,[4.6,11.6,-4,15],1.5,'#4a3519');line(c,[4.6,11.6,-4,15],.85,'#bd9d60');
  c.restore();c.restore();
}
function anchorIcon(c,r){c.save();c.rotate(-.25);c.scale(r*.092,r*.092);c.translate(0,-11);anchorShape(c);c.restore();}
function drawChain(g,x0,y0,x1,y1,run){
  const dx=x1-x0,dy=y1-y0,Ln=Math.hypot(dx,dy);
  if(Ln<.5)return;
  const step=2.5,ang=Math.atan2(dy,dx);
  for(let n=Math.ceil(-run/step);n*step+run<=Ln;n++){
    const t=(n*step+run)/Ln;
    g.save();g.translate(x0+dx*t,y0+dy*t);g.rotate(ang);
    if(n&1){g.lineCap='round';line(g,[-1.5,0,1.5,0],1.8,'#1c120c');line(g,[-1.3,0,1.3,0],.8,'#a06a48');}
    else{
      g.strokeStyle='#1c120c';g.lineWidth=1.8;g.beginPath();g.ellipse(0,0,1.8,1.35,0,0,TAU);g.stroke();
      g.strokeStyle='#b4825c';g.lineWidth=.8;g.stroke();
    }
    g.restore();
  }
}
function getTileBuf(size){
  if(!tileBuf&&typeof document!=='undefined'&&document.createElement){
    tileBuf=document.createElement('canvas');
  }
  if(!tileBuf)return null;
  const px=Math.max(64,Math.ceil(size));
  if(tileBuf.width!==px||tileBuf.height!==px){
    tileBuf.width=px;
    tileBuf.height=px;
  }
  return tileBuf;
}
function fallbackPlanks(g,tx,ty,ts,t){
  const half=ts/2,ph=ts/4;
  const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
  for(let i=0;i<4;i++){
    const h=hs(tx*4+i,ty*7+i*3);
    g.fillStyle='hsl('+(26+h*8)+','+(42+h*10)+'%,'+(30+h*12)+'%)';
    g.fillRect(-half,-half+i*ph,ts,ph);
  }
  g.strokeStyle='rgba(30,15,5,.6)';g.lineWidth=1;
  g.strokeRect(-half+.5,-half+.5,ts-1,ts-1);
}
function hatchFrame(g){
  const{x,y,rx,ry}=HOLE,N=8;
  const pt=(i,e)=>{const a=(i+.5)*TAU/N,m=1/Math.cos(Math.PI/N);
    return[x+Math.cos(a)*(rx+e)*m,y+Math.sin(a)*(ry+e)*m];};
  const tones=['#8a6238','#76512e','#946d41','#6d4a2b'];
  g.fillStyle='rgba(15,8,3,.35)';g.beginPath();g.ellipse(x+1,y+2,rx+5,ry+4.5,0,0,TAU);g.fill();
  for(let i=0;i<N;i++){
    const a=pt(i,-.3),b=pt(i+1,-.3),c=pt(i+1,3.6+(i%3)*.3),d=pt(i,3.6+((i+1)%3)*.3);
    g.fillStyle=tones[i%4];g.strokeStyle='#2a190c';g.lineWidth=.8;
    g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.lineTo(c[0],c[1]);g.lineTo(d[0],d[1]);
    g.closePath();g.fill();g.stroke();
    nail(g,(a[0]+b[0]+c[0]+d[0])/4,(a[1]+b[1]+c[1]+d[1])/4);
  }
}
function holeCutout(g){
  const{x,y,rx,ry}=HOLE;
  g.save();g.globalCompositeOperation='destination-out';g.fillStyle='#000';
  g.beginPath();g.ellipse(x,y,rx,ry,0,0,TAU);g.fill();g.restore();
}
function holeShaft(g){
  const{x,y,rx,ry}=HOLE;
  g.save();
  g.beginPath();g.ellipse(x,y,rx,ry,0,0,TAU);g.clip();
  const grad=g.createRadialGradient(x,y+1,rx*.25,x,y+1,Math.max(rx,ry)*1.05);
  grad.addColorStop(0,'rgba(0,0,0,0)');
  grad.addColorStop(.75,'rgba(10,6,3,.18)');
  grad.addColorStop(1,'rgba(10,6,3,.45)');
  g.fillStyle=grad;
  g.fillRect(x-rx-2,y-ry-2,rx*2+4,ry*2+4);
  g.restore();
  g.strokeStyle='#1d1108';g.lineWidth=1.1;
  g.beginPath();g.ellipse(x,y,rx,ry,0,0,TAU);g.stroke();
}
function drawDeckWithHole(g,ctx){
  const ts=ctx.TS||44,t=ctx.time||0;
  const sec=window.RaftSection;
  const drawPlanks=(target)=>sec&&typeof sec.drawPlanksTo==='function'
    ?sec.drawPlanksTo(target,ctx.tx,ctx.ty,ts,t)
    :fallbackPlanks(target,ctx.tx,ctx.ty,ts,t);

  const buf=getTileBuf(ts+16);
  if(!buf||typeof buf.getContext!=='function'){
    drawPlanks(g);hatchFrame(g);holeCutout(g);holeShaft(g);
    return;
  }
  const bg=buf.getContext('2d');
  const cx=buf.width/2,cy=buf.height/2;
  bg.clearRect(0,0,buf.width,buf.height);
  bg.save();
  bg.translate(cx,cy);
  drawPlanks(bg);
  hatchFrame(bg);
  holeCutout(bg);
  holeShaft(bg);
  bg.restore();
  g.drawImage(buf,-cx,-cy);
}
function drawRig(g,run,busy,t){
  const hx=HOLE.x,L0=-13.5,R0=13.5,TOP=-34,baseY=HOLE.y-HOLE.ry+1.5,turn=run*.22;
  g.fillStyle='rgba(15,8,3,.3)';
  for(const x of[L0,R0]){g.beginPath();g.ellipse(x+1.5,baseY+1.5,4.2,1.8,.15,0,TAU);g.fill();}
  log(g,L0-4,baseY+3.5,L0,baseY-5,2.1);log(g,R0+4,baseY+3.5,R0,baseY-5,2.1);
  log(g,L0,baseY+1,L0+.3,TOP-2.5,3.8);log(g,R0,baseY+1,R0-.3,TOP-2,3.8);
  for(const x of[L0,R0]){
    g.fillStyle='#664427';g.strokeStyle='#24160b';g.lineWidth=.8;
    g.beginPath();g.roundRect(x-3.6,baseY-1,7.2,3.5,1);g.fill();g.stroke();nail(g,x-1.8,baseY+.8);nail(g,x+1.8,baseY+.8);
  }
  log(g,L0-3.5,TOP+.5,R0+3.5,TOP-.5,3.6);
  lashing(g,L0+.3,TOP,5.2,5.2,5);lashing(g,R0-.3,TOP,5.2,5.2,5);
  const w=Math.sin(t*3.1)*1.2;
  g.fillStyle='#a8402f';g.beginPath();g.moveTo(R0+1.5,TOP-2.5);
  g.quadraticCurveTo(R0+6,TOP-4.5+w,R0+10.5,TOP-1.8+w);g.lineTo(R0+7.8,TOP-.9+w*.6);
  g.lineTo(R0+8.8,TOP+1.8+w*.7);g.quadraticCurveTo(R0+5.2,TOP,R0+1.5,TOP);g.fill();
  const dx=L0+1.5,dy=-12;
  g.fillStyle='#5d3e23';g.strokeStyle='#24160b';g.lineWidth=.9;
  g.beginPath();g.roundRect(dx-4,dy-4,8,8,2);g.fill();g.stroke();
  for(let i=-2.5;i<=2.5;i+=1.7)line(g,[dx+i,dy-3.2,dx+i*.9,dy+3.2],1.3,'#8a5b40');
  line(g,[dx-4,dy-4.5,dx-4,dy+4.5],1.6,'#3b2a1d');line(g,[dx+4,dy-4.5,dx+4,dy+4.5],1.6,'#3b2a1d');
  drawChain(g,L0+2,TOP+2.5,dx+2,dy-3.5,run);
  drawChain(g,hx,TOP+1,L0+3.2,TOP+1,run);
  pulley(g,L0+3.2,TOP+2.5,2,-turn*1.6);
  line(g,[hx,TOP,hx,TOP+2.5],1.8,'#3b2a1d');
  pulley(g,hx,TOP+4.5,3.5,-turn);
  const kx=dx-5+Math.cos(turn)*1.4,ky=dy+Math.sin(turn)*4.5;
  g.lineCap='round';
  rod(g,[dx-4,dy,kx,ky],1.6,'#1c120c','#7d5540','#bd8c6c');
  rod(g,[kx,ky,kx-3.5,ky],2.3,'#24160b','#9a7048','#cca374');
  nail(g,dx-4,dy);
  if(!busy)line(g,[dx+2.5,dy-2.5,dx+5,dy-7],1.3,'#2a211c');
}
function drawHanging(g,c,p,seed,t){
  const{x:hx,y:hy,rx,ry}=HOLE,SPLIT=.38,WL=hy+1,TOPR=-21,PY=-29.5;
  const run=p*90,q=cl01(p/SPLIT),d=cl01((p-SPLIT)/(1-SPLIT));
  const busy=moving(c),sway=Math.sin(t*1.5+seed)*.9*(1-q);
  const ringY=TOPR+(WL-TOPR)*q;
  const rot=-sway*.035+(busy?Math.sin(t*5+seed)*.025*(1-q):0);
  const ax=hx+sway;
  g.save();g.beginPath();g.ellipse(hx,hy,rx,ry,0,0,TAU);g.clip();
  const wob=Math.sin(t*2.6+seed)*(.45+d);
  const deepY=WL-10*Math.min(1,d*1.6),sc=1-.62*d;
  if(q>=1)drawChain(g,hx,WL,hx+wob*.6,d<1?deepY+1:hy-ry,run);
  const al=d<.75?1-d*.55:Math.max(0,.59*(1-(d-.75)/.25));
  if(al>0){
    g.save();
    if(d===0){g.beginPath();g.rect(hx-rx,WL,rx*2,ry*2);g.clip();}
    g.translate(ax+wob,q<1?ringY:deepY);g.rotate(rot+Math.sin(t+seed)*.12*d);
    g.scale(sc*1.12,sc*1.12);g.globalAlpha=al;anchorShape(g);g.restore();
  }
  g.restore();
  g.save();g.beginPath();g.rect(hx-15,PY-7,30,WL-PY+7);g.clip();
  const endY=q<1?ringY+1:WL;
  drawChain(g,hx,PY,q<1?ax:hx,endY,run);
  if(q<1){g.translate(ax,ringY);g.rotate(rot);g.scale(1.12,1.12);anchorShape(g);}
  g.restore();
}
function drawSplash(g,c,p,seed,t){
  const{x:hx,y:hy}=HOLE,WL=hy+1;
  if(c.st===ST.RAISE&&p<.38){
    g.fillStyle='rgba(190,232,250,.9)';
    const base=-21+(WL+21)*p/.38;
    for(let i=0;i<5;i++){
      const u=(t*2.2+i*.23)%1,x=hx+[-6,-2.5,0,3.5,6][i],y=base+18+u*u*12;
      if(y<WL){g.beginPath();g.ellipse(x,y,.6,1.1,0,0,TAU);g.fill();}
    }
  }
}

/* ---------- глубина ---------- */
function depthT(){
  let near=1e9;
  if(typeof islands!=='undefined'&&Array.isArray(islands)){
    const tr=typeof travel==='number'?travel:0;
    for(const i of islands){const d=Math.hypot(tr-i.wx,i.y)-i.r;if(d<near)near=d;}
    const dn=Math.abs((typeof nextIsl==='number'?nextIsl:1150)-tr)-260;
    if(dn<near)near=dn;
  }
  if(near>1e8)near=1200;
  return cl01((near-60)/1500);
}
const depthMeters=t=>Math.round(7+57*Math.pow(t,.85));
const ropeLen=t=>40+t*190;
const downDur=t=>1.8+t*3.6;
const upDur=t=>1.5+t*3.0;
const anyDown=()=>R.cellsOf('anchor').some(it=>it.c.st===ST.DOWN);
const sfxTile=(n,k,q,w)=>{if(typeof sfxAt==='function')sfxAt(n,k,q==null?1:q,w.x,w.y,'world',!!(typeof NET!=='undefined'&&NET.on));};
function ringAt(w){
  if(typeof fx!=='undefined'&&Array.isArray(fx))fx.push({x:w.x,y:w.y,t:0,ring:1,under:true});
  if(typeof burstAt==='function')burstAt(w.x,w.y,'#dff2fb',8,60,.45);
}

/* ---------- плавная остановка плота ---------- */
function hookUpdate(){
  if(updateHooked||typeof window.update!=='function')return;
  const orig=window.update;
  window.update=function(dt){
    const has=R.cellsOf('anchor').length>0;
    if(typeof mode!=='undefined'&&mode!=='play'){if(has&&typeof S!=='undefined')S.anchored=false;return orig.apply(this,arguments);}
    const target=(has&&anyDown())?0:1,tau=target<ease?1.25:2.0;
    ease+=(target-ease)*Math.min(1,dt/tau);
    if(Math.abs(target-ease)<.002)ease=target;
    if(typeof S!=='undefined')S.anchored=has&&anyDown()&&ease<.05;
    const before=typeof travel==='number'?travel:0;
    const r=orig.apply(this,arguments);
    if(has&&typeof travel==='number')travel=before+(travel-before)*ease;
    if(typeof S!=='undefined')S.anchored=has&&anyDown()&&ease<.05;
    return r;
  };
  updateHooked=true;
}

R.register({
  id:'anchor',item:'anchor',mode:'anchor',
  name:'Якорь',
  desc:'Возьми в руки и кликни по свободной клетке. Клик по якорю опускает или поднимает его.',
  cost:{scrap:20,rope:10,wood:15,plastic:4},btn:'Собрать',color:'95,208,200',reach:70,
  placedMsg:'⚓ Якорь установлен — кликни по нему, чтобы опустить',
  placeSound:'anchorMount',placeColor:'#c9b79a',placeBurst:[10,70,.45],
  legacyRefund:true,
  icon:anchorIcon,

  cell(){return {p:0,tp:0,st:ST.UP,depth:0,rope:0,dur:1,snd:0,lock:0};},
  refund(){return [{k:'anchor',n:1}];},
  canBreak(c){return c.st===ST.UP;},
  breakMsg:'Сначала подними якорь',
  globalTick(){hookUpdate();},
  speedFactor(){return R.cellsOf('anchor').length?ease:1;},

  click(c,ctx){
    if(moving(c)){
      ctx.uiSfx('anchorDeny',.5);
      if(ctx.mine)ctx.say('Якорь в движении — подожди');
      return true;
    }
    if(c.st===ST.DOWN){ctx.send('aup');return true;}
    if(c.st===ST.UP){ctx.send('adown');return true;}
    return true;
  },

  tick(c,dt,ctx){
    if(ctx.host){
      if(c.st===ST.LOW){
        c.p=Math.min(1,c.p+dt/Math.max(.4,c.dur));c.tp=c.p;
        chainTick(c,dt,ctx);
        if(c.p>=1){c.st=ST.DOWN;sfxTile('anchorHit',null,1,ctx.world);ringAt(ctx.world);ctx.mark();}
      }else if(c.st===ST.RAISE){
        c.p=Math.max(0,c.p-dt/Math.max(.4,c.dur));c.tp=c.p;
        chainTick(c,dt,ctx);
        if(c.p<=0){c.p=0;c.st=ST.UP;sfxTile('anchorMount',null,.5,ctx.world);ctx.mark();}
      }
    }else{
      const dir=c.st===ST.LOW?1:c.st===ST.RAISE?-1:0;
      if(dir)c.p=cl01(c.p+dir*dt/Math.max(.4,c.dur));
      const tgt=c.st===ST.DOWN?1:c.st===ST.UP?0:c.tp;
      c.p+=(tgt-c.p)*Math.min(1,dt*6);
    }
  },

  action(act,c,ctx){
    const t=nowS();
    if(c.lock&&t<c.lock)return false;
    if(act==='adown'){
      if(c.st!==ST.UP)return false;
      c.lock=t+.35;
      const d=depthT();
      c.depth=depthMeters(d);c.rope=Math.round(ropeLen(d));c.dur=downDur(d);
      c.st=ST.LOW;c.p=0;c.tp=0;c.snd=0;
      sfxTile('anchorDrop',null,1,ctx.world);ringAt(ctx.world);
      if(ctx.mine&&typeof toast==='function')toast('⚓ Якорь пошёл вниз · '+c.depth+' м');
      return true;
    }
    if(act==='aup'){
      if(c.st!==ST.DOWN)return false;
      c.lock=t+.35;
      c.st=ST.RAISE;c.dur=upDur(depthT());c.snd=0;
      sfxTile('anchorLift',null,1,ctx.world);
      if(typeof burstAt==='function')burstAt(ctx.world.x,ctx.world.y,'#bfe6f5',10,55,.5);
      if(ctx.mine&&typeof toast==='function')toast('⚓ Якорь поднимается');
      return true;
    }
    return false;
  },

  serialize(c){return {p:Math.round(c.p*1000),s:c.st,d:c.depth,r:Math.round(c.rope),u:Math.round(c.dur*100)};},
  apply(c,s,isSnap){
    if(typeof s.p==='number')c.tp=cl01(s.p/1000);
    if(typeof s.s==='number')c.st=s.s|0;
    if(typeof s.d==='number')c.depth=s.d|0;
    if(typeof s.r==='number')c.rope=s.r|0;
    if(typeof s.u==='number')c.dur=Math.max(.4,s.u/100);
    if(isSnap)c.p=c.tp;
  },

  draw(g,c,ctx){
    const t=ctx.time,seed=ctx.tx*1.7+ctx.ty*.9;
    drawDeckWithHole(g,ctx);
    drawRig(g,c.p*90,moving(c),t);
    drawHanging(g,c,c.p,seed,t);
    drawSplash(g,c,c.p,seed,t);
  }
});

function chainTick(c,dt,ctx){
  c.snd-=dt;
  if(c.snd>0)return;
  c.snd=.2+Math.random()*.05;
  if(typeof NET!=='undefined'&&NET.on&&!NET.host)return;
  sfxTile('anchorChain',c.st===ST.RAISE?'up':'dn',.55,ctx.world);
  if(Math.random()<.6&&typeof burstAt==='function')
    burstAt(ctx.world.x+(Math.random()-.5)*8,ctx.world.y+6,'#dff2fb',2,26,.45);
}

/* ---------- фасад для старого raft.js ---------- */
const cellOf=k=>{const c=R.cellAt(k);return c&&c.type==='anchor'?c:null;};
window.RaftAnchor={
  addCell:k=>{const[tx,ty]=R.xy(k);R.place(tx,ty,'anchor',typeof ME!=='undefined'?ME.id:null);},
  removeCell:k=>R.removeCell(k),
  hasCell:k=>!!cellOf(k),
  tileAction:(m,tx,ty,from)=>R.action(tx,ty,m,from),
  drawOnRaft:()=>{},
  cells:()=>{const o={cells:{}};for(const it of R.cellsOf('anchor'))o.cells[it.k]=it.c;return o;},
  depth:()=>depthMeters(depthT()),
  ease:()=>ease,driftFactor:()=>ease,reach:()=>70,
  lower:k=>{const[tx,ty]=R.xy(k);R.sendAction(tx,ty,'adown');},
  raise:k=>{const[tx,ty]=R.xy(k);R.sendAction(tx,ty,'aup');}
};
window.RaftBuild=window.RaftAnchor;
})();