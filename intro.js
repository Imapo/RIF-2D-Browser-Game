/* ============================================================
   RIF — заставка. Автономный модуль сцены.
   Подключается обычным <script src="intro.js"> ДО основного кода.
   Не зависит от игры: всё общение через RaftIntro.init(deps).
   ============================================================ */
(function(){
'use strict';
const TAU=Math.PI*2;

/* ---------- полифилл roundRect (старые Safari / WebView) ---------- */
if(typeof CanvasRenderingContext2D!=='undefined'&&!CanvasRenderingContext2D.prototype.roundRect){
  CanvasRenderingContext2D.prototype.roundRect=function(x,y,w,h,r){
    let rad=typeof r==='number'?r:(Array.isArray(r)?(+r[0]||0):0);
    rad=Math.max(0,Math.min(rad,Math.abs(w)/2,Math.abs(h)/2));
    this.moveTo(x+rad,y);
    this.lineTo(x+w-rad,y);this.arcTo(x+w,y,x+w,y+rad,rad);
    this.lineTo(x+w,y+h-rad);this.arcTo(x+w,y+h,x+w-rad,y+h,rad);
    this.lineTo(x+rad,y+h);this.arcTo(x,y+h,x,y+h-rad,rad);
    this.lineTo(x,y+rad);this.arcTo(x,y,x+rad,y,rad);
    this.closePath();
    return this;
  };
}

let ready=false;
let hs,lerpHex,shade,sfx,initAudio,isTouch,reduceMotion,isActive;
let ic,ig,hintEl;
let IW=1,IH=1,IDPR=1,it=0,SC=1,HZ=0,SUNX=0,SUNY=0;
const par={x:0,y:0,tx:0,ty:0};
let ROWS=[],NROW=0,RROW=0,raftTex=null,raftRefl=null,grainPat=null;
let raftRX=0,raftRY=0,raftTilt=0;
let propSprites=null,shadowSprite=null,cloudSprites=null,clouds=[];
const props=[],ripples=[],spray=[],fishes=[],gulls=[];
let bubble=null,jokeI=-1,jokeT=4.2,perch=0,perchShoo=0,finState=null,hintI=0,hintTimer=null,rzT=null;

/* кэши: градиенты в экранных координатах (пересоздаются в resize),
   локальные и «в юнитах плота» — создаются один раз лениво */
const G={},headGrads={},glitterPts=[],qKeys={raft:0,props:0,clouds:0};

const JOKES=[
  {who:'look',t:'Земля! …а, нет. Это холодильник.',prop:'fridge'},
  {who:'fish',t:'Поймал бутылку с запиской. Там пароль от Wi-Fi.',prop:'bottle'},
  {who:'look',t:'День четвёртый. Завтрак: планктон. Обед: планктон.'},
  {who:'gull',t:'Кар. (перевод: отдай рыбу, человек)'},
  {who:'fish',t:'Клюёт! …это был твой палец.'},
  {who:'look',t:'Диван соседа. Значит, мы почти дома.',prop:'sofa'},
  {who:'fish',t:'Nokia не утонула. Мы — почти.',prop:'nokia'},
  {who:'look',t:'Утка сказала, что видела берег. Кря.'}
];
const HINTS=[
  'нажми на воду — будет плюх · нажми на чайку — она не оценит',
  'проплывающий диван — это нормально, не спрашивай',
  'удочка тут вместо магнита: мусор сам не приплывёт',
  'если увидишь плавник — это утка. всегда утка'
];

/* ---------- общая запечка отражения ---------- */
function bakeRefl(src,stops,bandCount,bandBase){
  const c=document.createElement('canvas');c.width=src.width;c.height=src.height;
  const t=c.getContext('2d');
  t.translate(0,c.height);t.scale(1,-1);t.drawImage(src,0,0);
  t.setTransform(1,0,0,1,0,0);
  t.globalCompositeOperation='destination-in';
  const fade=t.createLinearGradient(0,0,0,c.height);
  for(const s of stops)fade.addColorStop(s[0],'rgba(0,0,0,'+s[1]+')');
  t.fillStyle=fade;t.fillRect(0,0,c.width,c.height);
  t.globalCompositeOperation='destination-out';
  for(let i=0;i<bandCount;i++){
    const y=c.height*(i/bandCount),h=c.height/bandCount*(.26+.24*Math.abs(Math.sin(i*1.7)));
    t.fillStyle='rgba(0,0,0,'+(bandBase+.30*Math.abs(Math.cos(i*2.3))).toFixed(2)+')';
    t.fillRect(0,y+h*.5,c.width,h);
  }
  return c;
}

/* ---------- спрайты мусора ---------- */
const SHADOW_W={fridge:36,sofa:64,bottle:30,nokia:22,duck:32,fin:34,crate:44};
function makePropSprite(kind,q){
  const c=document.createElement('canvas');
  c.width=Math.round(80*q);c.height=Math.round(70*q);
  const t=c.getContext('2d');t.setTransform(q,0,0,q,0,0);t.translate(40,52);t.lineJoin='round';
  if(kind==='fridge'){
    const g1=t.createLinearGradient(-16,-40,16,4);g1.addColorStop(0,'#f2f5f7');g1.addColorStop(1,'#b9c4cb');
    t.fillStyle=g1;t.beginPath();t.roundRect(-16,-40,32,44,4);t.fill();
    t.strokeStyle='#8d99a1';t.lineWidth=1.4;t.beginPath();t.moveTo(-16,-22);t.lineTo(16,-22);t.stroke();
    t.fillStyle='#6f7b83';t.fillRect(10,-36,3,10);t.fillRect(10,-18,3,10);
    t.fillStyle='#d9483c';t.beginPath();t.arc(-6,-30,2.4,0,TAU);t.fill();
    t.fillStyle='rgba(255,255,255,.35)';t.fillRect(-13,-37,4,12);
  }else if(kind==='sofa'){
    t.fillStyle='#7d4f3a';t.beginPath();t.roundRect(-30,-22,60,24,5);t.fill();
    t.fillStyle='#96604a';t.beginPath();t.roundRect(-30,-32,12,20,4);t.fill();t.beginPath();t.roundRect(18,-32,12,20,4);t.fill();
    t.fillStyle='#a86e54';t.beginPath();t.roundRect(-20,-28,40,14,4);t.fill();
    t.strokeStyle='rgba(50,28,18,.5)';t.lineWidth=1.2;t.beginPath();t.moveTo(0,-28);t.lineTo(0,-14);t.stroke();
  }else if(kind==='bottle'){
    t.fillStyle='rgba(74,150,102,.85)';t.beginPath();t.roundRect(-14,-9,24,13,5);t.fill();
    t.beginPath();t.roundRect(9,-6,9,7,2);t.fill();
    t.fillStyle='#c9a469';t.fillRect(17,-6,4,7);
    t.fillStyle='#f3ead6';t.save();t.rotate(-.2);t.fillRect(-9,-6,12,7);t.restore();
    t.fillStyle='rgba(226,255,236,.32)';t.fillRect(-11,-7,3,8);
  }else if(kind==='nokia'){
    t.fillStyle='#2b3a46';t.beginPath();t.roundRect(-9,-20,18,26,3);t.fill();
    t.fillStyle='#8fbf6a';t.fillRect(-6,-17,12,7);
    t.fillStyle='#5d6b76';for(let i=0;i<6;i++)t.fillRect(-6+((i%3)*5),-8+((i/3|0)*5),3.4,3.4);
  }else if(kind==='duck'){
    t.fillStyle='#ffd23f';t.beginPath();t.ellipse(0,-6,14,10,0,0,TAU);t.fill();
    t.beginPath();t.ellipse(10,-16,7.4,7,0,0,TAU);t.fill();
    t.fillStyle='#f0a02c';t.beginPath();t.moveTo(16,-16);t.lineTo(24,-14);t.lineTo(16,-12);t.closePath();t.fill();
    t.fillStyle='#22303a';t.beginPath();t.arc(12,-18,1.3,0,TAU);t.fill();
    t.fillStyle='rgba(224,168,32,.8)';t.beginPath();t.ellipse(-3,-6,7,5,-.2,0,TAU);t.fill();
  }else if(kind==='fin'){
    t.fillStyle='#5b6f7c';t.beginPath();t.moveTo(-14,2);t.quadraticCurveTo(-2,-30,16,2);t.closePath();t.fill();
    t.fillStyle='rgba(255,255,255,.16)';t.beginPath();t.moveTo(-6,0);t.quadraticCurveTo(-1,-18,6,0);t.closePath();t.fill();
  }else{
    t.fillStyle='#a8763f';t.beginPath();t.roundRect(-20,-14,40,16,3);t.fill();
    t.strokeStyle='#5c3a1c';t.lineWidth=1.6;t.strokeRect(-20,-14,40,16);
    t.strokeStyle='rgba(92,58,28,.55)';t.lineWidth=1;
    t.beginPath();t.moveTo(-20,-6);t.lineTo(20,-6);t.moveTo(-6,-14);t.lineTo(-6,2);t.stroke();
  }
  return c;
}
function makeShadowSprite(q){
  const c=document.createElement('canvas');c.width=Math.round(64*q);c.height=Math.round(20*q);
  const t=c.getContext('2d');t.setTransform(q,0,0,q,0,0);
  t.save();t.translate(32,10);t.scale(1,8/30);
  const g=t.createRadialGradient(0,0,1,0,0,30);
  g.addColorStop(0,'rgba(4,24,40,.38)');g.addColorStop(.5,'rgba(4,24,40,.20)');g.addColorStop(1,'rgba(4,24,40,0)');
  t.fillStyle=g;t.beginPath();t.arc(0,0,30,0,TAU);t.fill();t.restore();
  return c;
}
function buildPropSprites(q){
  const stops=[[0,0],[.17,.92],[.34,.5],[.56,.17],[.80,0],[1,0]];
  propSprites={};
  ['fridge','sofa','bottle','nokia','duck','fin','crate'].forEach(k=>{
    const img=makePropSprite(k,q);
    propSprites[k]={img,refl:bakeRefl(img,stops,12,.26),sw:SHADOW_W[k]||42};
  });
  shadowSprite=makeShadowSprite(q);
}

/* ---------- облака: пухи гарантированно внутри спрайта ---------- */
function makeCloud(kind,seed,w,h,q){
  const c=document.createElement('canvas');
  c.width=Math.max(2,Math.round(w*q));c.height=Math.max(2,Math.round(h*q));
  const t=c.getContext('2d');t.setTransform(q,0,0,q,0,0);
  const padY=h*.12,padX=h*.12,usable=h-padY*2;
  try{t.filter='blur('+(kind==='cirrus'?1.6:1.1)+'px)'}catch(e){}
  const puff=(cx,cy,rr,stretch,a)=>{
    cy=Math.max(padY+h*.05,Math.min(h-padY-h*.05,cy));
    rr=Math.min(rr,cy-padY,h-padY-cy,(cx-padX)/stretch,(w-padX-cx)/stretch);
    if(rr<=.6)return;
    t.save();t.translate(cx,cy);t.scale(stretch,1);
    const g=t.createRadialGradient(-rr*.22,-rr*.28,rr*.06,0,0,rr);
    g.addColorStop(0,'rgba(255,255,255,'+a+')');
    g.addColorStop(.55,'rgba(255,255,255,'+(a*.68).toFixed(3)+')');
    g.addColorStop(1,'rgba(255,255,255,0)');
    t.fillStyle=g;t.beginPath();t.arc(0,0,rr,0,TAU);t.fill();t.restore();
  };
  const n=kind==='cirrus'?10:(kind==='stratus'?13:19);
  for(let i=0;i<n;i++){
    const u=(i+.5)/n,dome=Math.sin(Math.PI*u);
    const cx=w*(.09+.82*u)+(hs(seed,i)-.5)*w*.04;
    if(kind==='cirrus'){
      puff(cx,h*(.50+(hs(seed,i+7)-.5)*.26),usable*(.18+hs(seed,i+3)*.18),2.7,.40);
    }else if(kind==='stratus'){
      puff(cx,h*(.58-dome*.06)+(hs(seed,i+5)-.5)*h*.08,usable*(.16+dome*.12)*(.8+hs(seed,i+2)*.4),1.5,.52);
    }else{
      puff(cx,h*(.56-dome*.10)+(hs(seed,i+5)-.5)*h*.07,usable*(.20+dome*.22)*(.8+hs(seed,i+2)*.4),1,.62);
    }
  }
  if(kind!=='cirrus'){
    for(let i=0;i<7;i++){
      const cx=w*(.16+.68*(i/6));
      puff(cx,h*(kind==='stratus'?.66:.72),h*(kind==='stratus'?.10:.11),kind==='stratus'?1.6:1.2,.50);
    }
  }
  try{t.filter='none'}catch(e){}
  t.globalCompositeOperation='source-atop';
  const vg=t.createLinearGradient(0,0,0,h);
  if(kind==='cirrus'){
    vg.addColorStop(0,'rgba(255,243,228,.95)');vg.addColorStop(1,'rgba(228,199,193,.80)');
  }else if(kind==='stratus'){
    vg.addColorStop(0,'rgba(255,229,194,.95)');vg.addColorStop(.6,'rgba(226,177,159,.90)');vg.addColorStop(1,'rgba(150,124,138,.85)');
  }else{
    vg.addColorStop(0,'rgba(255,249,238,.98)');vg.addColorStop(.45,'rgba(244,221,203,.96)');
    vg.addColorStop(.78,'rgba(176,166,184,.94)');vg.addColorStop(1,'rgba(108,110,140,.92)');
  }
  t.fillStyle=vg;t.fillRect(0,0,w,h);
  const hg=t.createLinearGradient(0,0,w,0);
  hg.addColorStop(0,'rgba(84,92,124,.30)');hg.addColorStop(.45,'rgba(84,92,124,0)');
  hg.addColorStop(.82,'rgba(255,206,142,.28)');hg.addColorStop(1,'rgba(255,228,178,.50)');
  t.fillStyle=hg;t.fillRect(0,0,w,h);
  t.globalCompositeOperation='source-over';
  return {c,w,h};
}
function buildClouds(q){
  cloudSprites={
    cirrus:[makeCloud('cirrus',11,420,70,q),makeCloud('cirrus',29,380,64,q)],
    cumulus:[makeCloud('cumulus',5,340,132,q),makeCloud('cumulus',17,300,118,q),makeCloud('cumulus',41,380,146,q)],
    stratus:[makeCloud('stratus',7,460,62,q),makeCloud('stratus',23,420,56,q)]
  };
  const plan=isTouch
    ?['cirrus','cumulus','stratus','cumulus','cirrus','cumulus','stratus']
    :['cirrus','cirrus','cumulus','cumulus','stratus','cumulus','cirrus','stratus','cumulus','stratus'];
  clouds=[];
  for(let i=0;i<plan.length;i++){
    const kind=plan[i],bank=cloudSprites[kind];
    const sp=bank[Math.floor(hs(i,31)*bank.length)%bank.length];
    const yF=kind==='cirrus'?(.14+hs(i,3)*.16):kind==='cumulus'?(.42+hs(i,5)*.24):(.78+hs(i,7)*.12);
    const sc=kind==='cirrus'?(.55+hs(i,9)*.50):kind==='cumulus'?(.50+hs(i,11)*.72):(.70+hs(i,13)*.55);
    clouds.push({
      sp,kind,
      x:hs(i,23)*(IW+400),
      yF,sc,
      flat:kind==='stratus'?.55:(kind==='cirrus'?.82:1),
      a:kind==='cirrus'?(.32+hs(i,15)*.20):kind==='cumulus'?(.62+hs(i,17)*.26):(.48+hs(i,19)*.22),
      v:(kind==='cirrus'?7:kind==='cumulus'?4.5:2.6)*(.7+hs(i,21)*.7),
      par:kind==='cirrus'?.70:kind==='cumulus'?.45:.25,
      glow:kind==='stratus'?.95:(kind==='cumulus'?.70:.45)
    });
  }
}
/* облако целиком помещается в полосу неба: не режется ни сверху, ни у горизонта */
function drawClouds(){
  const pad=Math.max(4,6*SC),band=Math.max(8,HZ-pad*2);
  for(const cl of clouds){
    let w=cl.sp.w*SC*cl.sc,h=cl.sp.h*SC*cl.sc*cl.flat;
    if(h>band){const k=band/h;h*=k;w*=k;}
    const half=h/2;
    const span=IW+w+140;
    const raw=cl.x-it*cl.v+par.x*cl.par;
    const x=((raw%span)+span)%span-w/2-70;
    const minY=pad+half,maxY=HZ-pad-half;
    let y=cl.yF*HZ+par.y*cl.par*.6;
    y=maxY<minY?HZ/2:Math.max(minY,Math.min(maxY,y));
    ig.globalAlpha=cl.a;
    ig.drawImage(cl.sp.c,x-w/2,y-half,w,h);
    const d=Math.abs(x-SUNX)/Math.max(1,IW);
    const glow=Math.max(0,1-d*2.6)*cl.glow;
    if(glow>.02){
      ig.globalCompositeOperation='lighter';
      ig.globalAlpha=glow*.42;
      ig.drawImage(cl.sp.c,x-w/2,y-half,w,h);
      ig.globalCompositeOperation='source-over';
    }
  }
  ig.globalAlpha=1;
}

/* ---------- волны ---------- */
function rowY(r,x,t){
  return r.y+Math.sin(x/r.wl*TAU+t*r.sp+r.ph)*r.amp
    +Math.sin(x/(r.wl*.41)*TAU-t*r.sp*1.55+r.ph*.7)*r.amp*.34;
}
function makeGrain(){
  const c=document.createElement('canvas');c.width=c.height=100;
  const x=c.getContext('2d');const d=x.createImageData(100,100);
  for(let i=0;i<d.data.length;i+=4){const v=190+Math.random()*65;d.data[i]=d.data[i+1]=d.data[i+2]=v;d.data[i+3]=Math.random()*26}
  x.putImageData(d,0,0);grainPat=ig.createPattern(c,'repeat');
}
function buildRaft(q){
  const c=document.createElement('canvas');c.width=Math.round(470*q);c.height=Math.round(290*q);
  const t=c.getContext('2d');t.setTransform(q,0,0,q,0,0);t.translate(235,215);t.lineJoin='round';
  for(let i=0;i<7;i++){
    const x0=-198+i*57,w=54,h=hs(i*3,7);
    const g1=t.createLinearGradient(x0,-16,x0+w,2);
    g1.addColorStop(0,shade('#a9743e',h*.16));g1.addColorStop(.55,shade('#c99257',h*.12));g1.addColorStop(1,shade('#8a5a2c',h*.1));
    t.fillStyle=g1;t.beginPath();t.moveTo(x0,0);t.lineTo(x0+w,0);t.lineTo(x0+w+13,-15);t.lineTo(x0+13,-15);t.closePath();t.fill();
    t.strokeStyle='rgba(48,28,10,.5)';t.lineWidth=1;t.stroke();
    t.strokeStyle='rgba(70,44,18,.32)';t.lineWidth=.8;
    for(let k=0;k<3;k++){const yy=-3-k*4;t.beginPath();t.moveTo(x0+4+k*3,yy);t.bezierCurveTo(x0+18,yy-1.4,x0+34,yy+1.4,x0+w-3+k*2,yy-.6);t.stroke()}
    t.fillStyle='rgba(255,226,178,.20)';t.beginPath();t.moveTo(x0+13,-15);t.lineTo(x0+w+13,-15);t.lineTo(x0+w+11,-12.4);t.lineTo(x0+12,-12.4);t.closePath();t.fill();
  }
  for(let i=0;i<7;i++){
    const cx=-171+i*57,h=hs(i*5,11);
    const g2=t.createRadialGradient(cx-4,7,2,cx,12,15);
    g2.addColorStop(0,shade('#d7a469',h*.1));g2.addColorStop(.7,shade('#a9743e',h*.06));g2.addColorStop(1,'#6d4520');
    t.fillStyle=g2;t.beginPath();t.ellipse(cx,12,15,14,0,0,TAU);t.fill();
    t.strokeStyle='rgba(52,32,12,.55)';t.lineWidth=1.1;t.stroke();
    t.strokeStyle='rgba(90,58,26,.45)';t.lineWidth=.8;
    for(let k=1;k<=3;k++){t.beginPath();t.ellipse(cx+1,12,15-k*4,14-k*3.7,0,0,TAU);t.stroke()}
    t.fillStyle='rgba(52,32,12,.5)';t.beginPath();t.arc(cx+1,12,1.7,0,TAU);t.fill();
    t.fillStyle='rgba(255,232,190,.22)';t.beginPath();t.ellipse(cx-5,6,5,3.4,-.5,0,TAU);t.fill();
  }
  t.fillStyle='rgba(16,48,64,.34)';t.beginPath();t.moveTo(-200,18);t.lineTo(200,18);t.lineTo(200,26);t.quadraticCurveTo(0,32,-200,26);t.closePath();t.fill();
  t.strokeStyle='rgba(58,110,72,.55)';t.lineWidth=2;
  for(let i=0;i<9;i++){const x=-186+i*46;t.beginPath();t.moveTo(x,24);t.quadraticCurveTo(x+4,31+hs(i,3)*5,x-2,36+hs(i,9)*6);t.stroke()}
  t.fillStyle='rgba(214,226,214,.7)';
  for(let i=0;i<14;i++){const x=-190+hs(i,17)*380,y=20+hs(i,23)*7;t.beginPath();t.arc(x,y,1.5+hs(i,31)*1.4,0,TAU);t.fill()}
  [4,20].forEach((yy,li)=>{
    t.strokeStyle=li?'#b9975e':'#d3b078';t.lineWidth=4.4;t.lineCap='round';
    t.beginPath();t.moveTo(-202,yy);for(let x=-202;x<=202;x+=14)t.lineTo(x,yy+Math.sin(x*.16)*.9);t.stroke();
    t.strokeStyle='rgba(92,66,28,.55)';t.lineWidth=1.1;t.setLineDash([3,4]);
    t.beginPath();t.moveTo(-202,yy-1);t.lineTo(202,yy-1);t.stroke();t.setLineDash([]);
  });
  for(let i=0;i<7;i++){
    const cx=-171+i*57;
    t.strokeStyle='#c8a469';t.lineWidth=3;t.beginPath();t.moveTo(cx-13,-1);t.quadraticCurveTo(cx-17,12,cx-12,24);t.stroke();
    t.strokeStyle='rgba(92,66,28,.4)';t.lineWidth=.9;t.beginPath();t.moveTo(cx-13,-1);t.quadraticCurveTo(cx-17,12,cx-12,24);t.stroke();
  }
  (()=>{const x=-176,y=-36,w=52,h=34;
    const g3=t.createLinearGradient(x,y,x+w,y+h);g3.addColorStop(0,'#b98a4e');g3.addColorStop(1,'#7d5527');
    t.fillStyle=g3;t.fillRect(x,y,w,h);t.strokeStyle='#5a3a17';t.lineWidth=1.6;t.strokeRect(x,y,w,h);
    t.strokeStyle='rgba(90,58,23,.7)';t.lineWidth=1.2;
    for(let k=1;k<3;k++){t.beginPath();t.moveTo(x,y+k*h/3);t.lineTo(x+w,y+k*h/3);t.stroke()}
    t.beginPath();t.moveTo(x,y);t.lineTo(x+w,y+h);t.moveTo(x+w,y);t.lineTo(x,y+h);t.stroke();
    t.fillStyle='rgba(255,226,178,.2)';t.fillRect(x,y,w,3);
    t.fillStyle='rgba(20,40,54,.28)';t.fillRect(x,y+h-4,w,4);
    t.fillStyle='#6b4a22';t.font='bold 8px system-ui';t.textAlign='center';t.fillText('ТУШЁНКА?',x+w/2,y+h/2+3);
  })();
  (()=>{const x=152,y=-44,w=44,h=42;
    const g4=t.createLinearGradient(x,0,x+w,0);g4.addColorStop(0,'#7d3324');g4.addColorStop(.42,'#c25a3e');g4.addColorStop(1,'#6b2a1c');
    t.fillStyle=g4;t.beginPath();t.roundRect(x,y,w,h,7);t.fill();
    t.strokeStyle='#3b3f44';t.lineWidth=2.4;[.22,.72].forEach(k=>{t.beginPath();t.ellipse(x+w/2,y+h*k,w/2,4,0,0,TAU);t.stroke()});
    t.fillStyle='rgba(255,225,190,.2)';t.fillRect(x+7,y+4,5,h-8);
    t.fillStyle='#4a2418';t.beginPath();t.ellipse(x+w/2,y+2,w/2-2,4,0,0,TAU);t.fill();
  })();
  (()=>{const x=26;
    const g5=t.createLinearGradient(x,0,x+9,0);g5.addColorStop(0,'#6f4a24');g5.addColorStop(.4,'#b98a52');g5.addColorStop(1,'#6a4520');
    t.fillStyle=g5;t.beginPath();t.roundRect(x,-206,9,206,3);t.fill();
    t.strokeStyle='rgba(60,38,14,.6)';t.lineWidth=1.4;
    for(let y=-186;y<-10;y+=38){t.beginPath();t.moveTo(x,y);t.lineTo(x+9,y);t.stroke()}
    t.strokeStyle='#c8a469';t.lineWidth=2.4;
    for(let y=-170;y<-20;y+=52){t.beginPath();t.moveTo(x-2,y);t.lineTo(x+11,y+3);t.stroke()}
  })();
  raftTex=c;
  raftRefl=bakeRefl(c,[[0,0],[.13,.95],[.30,.55],[.52,.20],[.74,0],[1,0]],20,.30);
}

/* ---------- статические градиенты: один раз за resize, не каждый кадр ---------- */
function buildGradients(){
  let g=ig.createLinearGradient(0,0,0,HZ+2);
  g.addColorStop(0,'#0a2b4a');g.addColorStop(.30,'#1a5878');g.addColorStop(.58,'#4b8f9c');g.addColorStop(.80,'#d99a5e');g.addColorStop(1,'#f6cd93');
  G.sky=g;
  const R=Math.max(120,IH*.55);
  g=ig.createRadialGradient(0,0,0,0,0,R);
  g.addColorStop(0,'rgba(255,236,196,.72)');g.addColorStop(.12,'rgba(255,201,133,.40)');g.addColorStop(.34,'rgba(233,150,86,.17)');g.addColorStop(1,'rgba(233,150,86,0)');
  G.sunGlow=g;
  const r=Math.max(13,IH*.030);
  g=ig.createRadialGradient(0,0,r*.15,0,0,r);
  g.addColorStop(0,'#fffdf4');g.addColorStop(.62,'#ffe7b4');g.addColorStop(1,'rgba(255,206,140,.15)');
  G.sunDisc=g;G.sunR=r;
  g=ig.createLinearGradient(0,HZ-26*SC,0,HZ+3);
  g.addColorStop(0,'rgba(246,205,147,0)');g.addColorStop(1,'rgba(250,214,160,.55)');
  G.hz=g;
  g=ig.createLinearGradient(0,HZ,0,IH);
  g.addColorStop(0,'#c98a55');g.addColorStop(.16,'#4d8ba0');g.addColorStop(.5,'#175a78');g.addColorStop(1,'#062033');
  G.sea=g;
  const rx=236*SC;
  g=ig.createRadialGradient(0,0,rx*.12,0,0,rx);
  g.addColorStop(0,'rgba(2,20,34,.46)');g.addColorStop(.45,'rgba(2,20,34,.30)');g.addColorStop(.78,'rgba(2,20,34,.12)');g.addColorStop(1,'rgba(2,20,34,0)');
  G.raftShadow=g;
  g=ig.createRadialGradient(IW/2,IH*.5,Math.min(IW,IH)*.3,IW/2,IH*.5,Math.max(IW,IH)*.8);
  g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(3,14,24,.6)');
  G.vin=g;
  g=ig.createLinearGradient(0,0,0,IH*.32);
  g.addColorStop(0,'rgba(4,16,28,.5)');g.addColorStop(1,'rgba(4,16,28,0)');
  G.top=g;
  g=ig.createLinearGradient(0,IH*.72,0,IH);
  g.addColorStop(0,'rgba(3,14,24,0)');g.addColorStop(1,'rgba(3,14,24,.55)');
  G.bot=g;
}

/* ---------- небо и блики ---------- */
function sky(){
  ig.fillStyle=G.sky;ig.fillRect(0,0,IW,HZ+2);
  const bx=SUNX+par.x*.25,by=SUNY+par.y*.2;
  ig.save();ig.translate(bx,by);
  ig.fillStyle=G.sunGlow;ig.fillRect(-bx,-by,IW,HZ+2);
  ig.scale(1,.94);ig.fillStyle=G.sunDisc;ig.beginPath();ig.arc(0,0,G.sunR,0,TAU);ig.fill();
  ig.restore();
  drawClouds();
  const ix=IW*.13+par.x*.6,iy=HZ;
  ig.save();ig.globalAlpha=.42;ig.fillStyle='#2c5f74';
  ig.beginPath();ig.moveTo(ix-58*SC,iy);ig.quadraticCurveTo(ix-20*SC,iy-19*SC,ix+6*SC,iy-13*SC);ig.quadraticCurveTo(ix+34*SC,iy-20*SC,ix+62*SC,iy);ig.closePath();ig.fill();
  ig.strokeStyle='#255668';ig.lineWidth=2*SC;
  [[-14,-13],[16,-15]].forEach(p=>{
    const px=ix+p[0]*SC,py=iy+p[1]*SC;
    ig.beginPath();ig.moveTo(px,py);ig.quadraticCurveTo(px+3*SC,py-13*SC,px+1*SC,py-22*SC);ig.stroke();
    for(let k=0;k<5;k++){const a=-2.6+k*.62;ig.beginPath();ig.moveTo(px+1*SC,py-22*SC);ig.quadraticCurveTo(px+Math.cos(a)*11*SC,py-22*SC+Math.sin(a)*7*SC,px+Math.cos(a)*17*SC,py-19*SC+Math.sin(a)*10*SC);ig.stroke()}
  });
  ig.restore();
  ig.fillStyle=G.hz;ig.fillRect(0,HZ-26*SC,IW,26*SC+3);
}
function buildGlitter(){
  const n=isTouch?90:170;
  glitterPts.length=0;
  for(let i=0;i<n;i++){
    const r1=hs(i,3),r2=hs(i,11),r3=hs(i,29);
    const t=Math.pow(r1,1.5);
    const y=HZ+2+(IH-HZ)*t;
    const spread=10+(y-HZ)*.62;
    glitterPts.push({
      i,t,y,spread,off:(r2-.5)*2,
      w:(2.4+r3*13)*SC*(.35+t*1.1),
      h:Math.max(.9,(.7+r3*1.7)*SC*(.4+t)),
      sp:1.6+r3*2.4,ph:i*1.7,
      col:'rgba(255,'+(226-t*40|0)+','+(178-t*40|0)+','
    });
  }
}
function glitter(){
  ig.save();ig.globalCompositeOperation='lighter';
  const sx=SUNX+par.x*.25;
  for(const p of glitterPts){
    const x=sx+p.off*p.spread+Math.sin(it*.7+p.i)*p.spread*.05;
    const sh=.5+.5*Math.sin(it*p.sp+p.ph);
    const a=(.10+sh*.42)*(1-p.t*.45);
    ig.fillStyle=p.col+a.toFixed(3)+')';
    ig.beginPath();ig.ellipse(x,p.y,p.w,p.h,0,0,TAU);ig.fill();
  }
  ig.restore();
}
function drawRow(r,idx){
  const off=par.x*(.06+r.t*.5);
  const xs=r.xs,ys=r.ys,n=xs.length;
  for(let i=0;i<n;i++)ys[i]=rowY(r,xs[i]+off,it);
  ig.beginPath();ig.moveTo(xs[0],ys[0]);
  for(let i=1;i<n;i++)ig.lineTo(xs[i],ys[i]);
  ig.lineTo(IW+60,IH+80);ig.lineTo(-60,IH+80);ig.closePath();
  ig.fillStyle=r.col;ig.fill();
  ig.beginPath();ig.moveTo(xs[0],ys[0]);
  for(let i=1;i<n;i++)ig.lineTo(xs[i],ys[i]);
  ig.strokeStyle='rgba(226,244,252,'+(r.foam*.55).toFixed(3)+')';
  ig.lineWidth=Math.max(.7,(.5+r.t*1.7)*SC);ig.stroke();
  if(r.t>.18){
    ig.save();ig.globalAlpha=r.foam*.9;ig.fillStyle='rgba(240,250,255,.85)';
    const cnt=r.foamSeeds.length;
    for(let k=0;k<cnt;k++){
      const seed=r.foamSeeds[k];
      const x=((seed*IW+it*(9+r.t*40))%(IW+120))-60;
      const y=rowY(r,x+off,it);
      const slope=rowY(r,x+off+6,it)-y;
      if(slope>-0.35*SC)continue;
      ig.beginPath();ig.ellipse(x,y-1*SC,(3+seed*9)*SC*(.4+r.t),(.8+seed*1.4)*SC,0,0,TAU);ig.fill();
    }
    ig.restore();
  }
}

/* ---------- человечки: руки строго из плеч ---------- */
function limb(x0,y0,x1,y1,x2,y2,w,col){
  ig.strokeStyle=col;ig.lineWidth=w;ig.lineCap='round';ig.lineJoin='round';
  ig.beginPath();ig.moveTo(x0,y0);ig.lineTo(x1,y1);ig.lineTo(x2,y2);ig.stroke();
  return{x:x2,y:y2};
}
function head(cx,cy,r,face,blink,hair){
  let g1=headGrads[r];
  if(!g1){
    g1=ig.createRadialGradient(r*.35,-r*.3,r*.2,0,0,r*1.1);
    g1.addColorStop(0,'#ffe3c2');g1.addColorStop(.72,'#efb98a');g1.addColorStop(1,'#c98a5e');
    headGrads[r]=g1;
  }
  ig.save();ig.translate(cx,cy);
  ig.fillStyle=g1;ig.beginPath();ig.ellipse(0,0,r*.94,r,0,0,TAU);ig.fill();
  ig.fillStyle='#eab183';ig.beginPath();ig.moveTo(face*r*.86,r*.06);ig.lineTo(face*r*1.16,r*.2);ig.lineTo(face*r*.84,r*.3);ig.closePath();ig.fill();
  ig.fillStyle='rgba(214,96,72,.55)';ig.beginPath();ig.arc(face*r*1.02,r*.2,r*.14,0,TAU);ig.fill();
  ig.fillStyle=hair;ig.beginPath();ig.ellipse(-face*r*.1,-r*.34,r*.98,r*.66,0,Math.PI,TAU);ig.fill();
  ig.beginPath();ig.ellipse(-face*r*.72,-r*.06,r*.34,r*.5,0,0,TAU);ig.fill();
  ig.fillStyle='#2a2118';
  if(blink){ig.fillRect(face*r*.36-r*.16,r*.02,r*.32,r*.08)}
  else{ig.beginPath();ig.ellipse(face*r*.42,r*.02,r*.13,r*.16,0,0,TAU);ig.fill()}
  ig.strokeStyle='rgba(60,40,24,.7)';ig.lineWidth=r*.1;ig.beginPath();ig.moveTo(face*r*.22,-r*.24);ig.lineTo(face*r*.62,-r*.3);ig.stroke();
  ig.strokeStyle='rgba(120,64,44,.65)';ig.lineWidth=r*.09;ig.beginPath();ig.arc(face*r*.5,r*.42,r*.26,.15,1.5);ig.stroke();
  ig.strokeStyle='rgba(255,226,176,.75)';ig.lineWidth=r*.14;ig.beginPath();ig.arc(0,0,r*.94,-1.15,.55);ig.stroke();
  ig.restore();
}
function fisher(t){
  const bx=-150,hip=-40,sh=-74;
  const breathe=Math.sin(t*1.5)*.9;
  const blink=(t%4.3)<.13;
  limb(bx,hip,bx+24,hip+3,bx+26,-6,7.4,'#3f5666');
  limb(bx-3,hip+1,bx+19,hip+6,bx+21,-5,7.4,'#33475a');
  ig.fillStyle='#2b3a46';ig.beginPath();ig.ellipse(bx+28,-5,7,3.4,0,0,TAU);ig.fill();
  ig.beginPath();ig.ellipse(bx+23,-4,7,3.4,0,0,TAU);ig.fill();
  if(!G.fisherT){
    const tg=ig.createLinearGradient(bx-12,sh,bx+12,hip);
    tg.addColorStop(0,'#f0a63c');tg.addColorStop(1,'#c9761f');
    G.fisherT=tg;
  }
  ig.fillStyle=G.fisherT;ig.beginPath();
  ig.moveTo(bx-11,sh+breathe);ig.quadraticCurveTo(bx-14,hip-8,bx-9,hip+2);
  ig.lineTo(bx+11,hip+2);ig.quadraticCurveTo(bx+15,hip-10,bx+11,sh+breathe);
  ig.quadraticCurveTo(bx,sh-4+breathe,bx-11,sh+breathe);ig.closePath();ig.fill();
  ig.strokeStyle='rgba(255,226,176,.5)';ig.lineWidth=1.4;ig.beginPath();ig.moveTo(bx+11,sh+2);ig.quadraticCurveTo(bx+15,hip-10,bx+11,hip);ig.stroke();
  ig.strokeStyle='#dda574';ig.lineWidth=5;ig.beginPath();ig.moveTo(bx-1,sh+1);ig.lineTo(bx-2,sh-7);ig.stroke();
  const sxp=bx+8,syp=sh+3+breathe;
  ig.fillStyle='#e8993a';ig.beginPath();ig.arc(sxp,syp,5.2,0,TAU);ig.fill();
  const tug=Math.max(0,Math.sin(t*.9))*3;
  const hand=limb(sxp,syp,sxp+15,syp+11,sxp+27,syp+2-tug,5.4,'#efb98a');
  const sx2=bx-8,sy2=sh+4+breathe;
  ig.fillStyle='#d98d31';ig.beginPath();ig.arc(sx2,sy2,4.8,0,TAU);ig.fill();
  limb(sx2,sy2,sx2-9,sy2+13,sx2+4,sy2+18,5,'#e0a877');
  head(bx-3,sh-17,11,1,blink,'#4a3320');
  ig.fillStyle='#e0c07a';ig.beginPath();ig.ellipse(bx-3,sh-24,19,4.6,0,0,TAU);ig.fill();
  ig.beginPath();ig.ellipse(bx-3,sh-28,9,6,0,Math.PI,TAU);ig.fill();
  ig.strokeStyle='rgba(140,104,44,.6)';ig.lineWidth=1;ig.beginPath();ig.ellipse(bx-3,sh-24,19,4.6,0,0,TAU);ig.stroke();
  const tipx=hand.x+96,tipy=hand.y-72+tug*1.6;
  ig.strokeStyle='#8a5f2c';ig.lineWidth=3.2;ig.lineCap='round';
  ig.beginPath();ig.moveTo(hand.x-6,hand.y+4);ig.quadraticCurveTo(hand.x+52,hand.y-42,tipx,tipy);ig.stroke();
  ig.strokeStyle='rgba(255,226,176,.4)';ig.lineWidth=1;
  ig.beginPath();ig.moveTo(hand.x-6,hand.y+3);ig.quadraticCurveTo(hand.x+52,hand.y-43,tipx,tipy-1);ig.stroke();
  return{tipx,tipy,head:{x:bx-3,y:sh-17}};
}
function lookout(t){
  const bx=118,feet=-4,hip=-46,sh=-84;
  const breathe=Math.sin(t*1.5+1.1)*.9;
  const blink=((t+1.7)%4.9)<.13;
  const sway=Math.sin(t*.8)*1.2;
  limb(bx-2,hip,bx-7,hip+22,bx-9,feet,7.6,'#3f5666');
  limb(bx+3,hip,bx+8,hip+22,bx+10,feet,7.6,'#33475a');
  ig.fillStyle='#2b3a46';ig.beginPath();ig.ellipse(bx-11,feet,7.5,3.4,0,0,TAU);ig.fill();
  ig.beginPath();ig.ellipse(bx+12,feet,7.5,3.4,0,0,TAU);ig.fill();
  if(!G.lookT){
    const tg=ig.createLinearGradient(bx-12,sh,bx+12,hip);
    tg.addColorStop(0,'#4fb3e8');tg.addColorStop(1,'#2b7fb4');
    G.lookT=tg;
  }
  ig.fillStyle=G.lookT;ig.beginPath();
  ig.moveTo(bx-12,sh+breathe);ig.quadraticCurveTo(bx-14,hip-8,bx-10,hip+2);
  ig.lineTo(bx+11,hip+2);ig.quadraticCurveTo(bx+15,hip-10,bx+12,sh+breathe);
  ig.quadraticCurveTo(bx,sh-4+breathe,bx-12,sh+breathe);ig.closePath();ig.fill();
  ig.fillStyle='rgba(255,255,255,.32)';ig.font='bold 7px system-ui';ig.textAlign='center';ig.fillText('🌴',bx+1,hip-12);
  ig.strokeStyle='rgba(255,232,190,.55)';ig.lineWidth=1.5;ig.beginPath();ig.moveTo(bx+12,sh+2);ig.quadraticCurveTo(bx+15,hip-10,bx+11,hip);ig.stroke();
  ig.strokeStyle='#dda574';ig.lineWidth=5;ig.beginPath();ig.moveTo(bx+1,sh+1);ig.lineTo(bx+2,sh-7);ig.stroke();
  const sxp=bx+9,syp=sh+3+breathe;
  ig.fillStyle='#3fa3d8';ig.beginPath();ig.arc(sxp,syp,5.2,0,TAU);ig.fill();
  limb(sxp,syp,sxp+13,syp-8,bx+13+sway,sh-19,5.4,'#efb98a');
  const sx2=bx-9,sy2=sh+4+breathe;
  ig.fillStyle='#2f8cc0';ig.beginPath();ig.arc(sx2,sy2,4.9,0,TAU);ig.fill();
  const h2=limb(sx2,sy2,sx2-12,sy2+14,sx2-9,sy2+28,5,'#e0a877');
  ig.strokeStyle='#c8a469';ig.lineWidth=2;ig.beginPath();ig.moveTo(h2.x,h2.y);ig.quadraticCurveTo(h2.x-6,h2.y+14,h2.x-2,h2.y+24);ig.stroke();
  ig.strokeStyle='#9aa6ad';ig.lineWidth=2.2;ig.beginPath();ig.arc(h2.x-2,h2.y+27,4,0,4.6);ig.stroke();
  head(bx+2+sway*.3,sh-17,11,1,blink,'#3a2a1a');
  ig.fillStyle='#d9483c';ig.beginPath();ig.ellipse(bx+2+sway*.3,sh-24,10.5,6.4,0,Math.PI,TAU);ig.fill();
  ig.beginPath();ig.ellipse(bx+13+sway*.3,sh-23,8,2.6,0,0,TAU);ig.fill();
  return{head:{x:bx+2,y:sh-17},hand:h2};
}

/* ---------- чайки: крылья из плеч на спине ---------- */
function gullWing(sx,sy,f,col,tip){
  const tx=sx-13-f*3.5,ty=sy-4-f*14;
  ig.fillStyle=col;
  ig.beginPath();
  ig.moveTo(sx,sy);
  ig.quadraticCurveTo(sx-5,sy-3-f*9,tx,ty);
  ig.quadraticCurveTo(sx-6,sy+2-f*4,sx-5,sy+2.6);
  ig.closePath();ig.fill();
  ig.fillStyle=tip;
  ig.beginPath();
  ig.moveTo(tx,ty);
  ig.quadraticCurveTo(tx+3.6,ty+2.6,tx+5.6,ty+4.6);
  ig.quadraticCurveTo(tx+2.2,ty+3.1,tx,ty);
  ig.closePath();ig.fill();
}
function gullDraw(x,y,s,flap,perched,dir){
  const d=dir===-1?-1:1;
  ig.save();ig.translate(x,y);ig.scale(s*d,s);
  const f=Math.max(-1,Math.min(1,flap||0));
  if(!G.gullP){
    let bg=ig.createLinearGradient(0,-7,0,7);bg.addColorStop(0,'#ffffff');bg.addColorStop(1,'#ccd8e0');G.gullP=bg;
    bg=ig.createLinearGradient(0,-6,0,6);bg.addColorStop(0,'#ffffff');bg.addColorStop(1,'#ccd8e0');G.gullF=bg;
  }
  if(perched){
    ig.strokeStyle='#f0a02c';ig.lineWidth=1.6;ig.lineCap='round';
    ig.beginPath();ig.moveTo(-2,5);ig.lineTo(-2,9.5);ig.moveTo(3,5);ig.lineTo(3,9.5);ig.stroke();
    ig.lineWidth=1.3;
    ig.beginPath();ig.moveTo(-4.5,9.5);ig.lineTo(-.5,9.5);ig.moveTo(1,9.5);ig.lineTo(5,9.5);ig.stroke();
    ig.fillStyle='#c3ced6';ig.beginPath();ig.moveTo(-6,-1);ig.lineTo(-15,1.5);ig.lineTo(-13.5,4.5);ig.closePath();ig.fill();
    ig.fillStyle=G.gullP;ig.beginPath();ig.ellipse(0,0,10,6.4,-.12,0,TAU);ig.fill();
    ig.fillStyle='#a9b8c2';ig.beginPath();ig.moveTo(2.5,-4.4);ig.quadraticCurveTo(-4,-6.4,-12.5,1.2);ig.quadraticCurveTo(-4,2.2,2.5,-1);ig.closePath();ig.fill();
    ig.strokeStyle='rgba(110,128,140,.6)';ig.lineWidth=.8;
    ig.beginPath();ig.moveTo(1,-3.4);ig.quadraticCurveTo(-4,-4.6,-10.5,.6);ig.stroke();
    ig.fillStyle='#fdfefe';ig.beginPath();ig.ellipse(8,-6.4,4.7,4.4,0,0,TAU);ig.fill();
    ig.fillStyle='#f0a02c';ig.beginPath();ig.moveTo(11.6,-6.8);ig.lineTo(18,-5.4);ig.lineTo(11.6,-4);ig.closePath();ig.fill();
    ig.fillStyle='#22303a';ig.beginPath();ig.arc(9.6,-7.6,1.15,0,TAU);ig.fill();
    ig.restore();return;
  }
  gullWing(.5,-3.4,f*.82,'#8fa3b0','#5d707d');
  ig.fillStyle='#dbe4ea';ig.beginPath();ig.moveTo(-7,-1.4);ig.lineTo(-16,-3.4);ig.lineTo(-15,2.4);ig.closePath();ig.fill();
  ig.fillStyle=G.gullF;ig.beginPath();ig.ellipse(0,0,10,5.2,-.08,0,TAU);ig.fill();
  ig.fillStyle='#fdfefe';ig.beginPath();ig.ellipse(8.4,-4.2,4.6,4.2,0,0,TAU);ig.fill();
  ig.fillStyle='#f0a02c';ig.beginPath();ig.moveTo(12,-4.6);ig.lineTo(18.6,-3.2);ig.lineTo(12,-1.9);ig.closePath();ig.fill();
  ig.fillStyle='#22303a';ig.beginPath();ig.arc(10,-5.4,1.05,0,TAU);ig.fill();
  gullWing(2.4,-4.2,f,'#f4f8fa','#7d8f9b');
  ig.restore();
}

/* ---------- проплывающий хлам: спрайт + отражение, тень по размеру ---------- */
function propDraw(p){
  const r=ROWS[p.row];if(!r)return;
  const ph=p.ph||0;
  const y=rowY(r,p.x+par.x*(.06+r.t*.5),it);
  const slope=(rowY(r,p.x+8,it)-rowY(r,p.x-8,it))/16;
  const ang=Math.atan(slope)*.7;
  const s=SC*(.42+r.t*.95);
  const sp=(propSprites&&propSprites[p.k])||(propSprites&&propSprites.crate);
  if(shadowSprite&&sp){
    const sw=sp.sw;
    ig.save();ig.translate(p.x,y);ig.rotate(ang);ig.scale(s,s);
    ig.globalAlpha=.7;
    ig.drawImage(shadowSprite,-sw/2,5-sw*.15,sw,sw*.30);
    ig.restore();
  }
  if(sp&&sp.refl){
    ig.save();
    ig.globalAlpha=.18+r.t*.16;
    ig.translate(p.x+Math.sin(it*1.25+ph)*1.8*s,y-4.5*s);
    ig.rotate(-ang*.3);
    ig.scale(s*(1+Math.sin(it*.8+ph)*.015),s*(.48+Math.sin(it*.9+ph)*.03));
    ig.drawImage(sp.refl,-40,0,80,70);
    ig.restore();
  }
  ig.save();ig.translate(p.x,y);ig.rotate(ang);ig.scale(s,s);
  if(sp)ig.drawImage(sp.img,-40,-52,80,70);
  ig.restore();
  if(p.label&&r.t>.3){
    ig.save();ig.globalAlpha=.78;ig.font='600 '+Math.max(9,10*SC).toFixed(0)+'px system-ui';ig.textAlign='center';
    const tw=ig.measureText(p.label).width+12,ty=y-46*s-8;
    ig.fillStyle='rgba(10,32,48,.62)';ig.beginPath();ig.roundRect(p.x-tw/2,ty-12,tw,17,8);ig.fill();
    ig.fillStyle='#ffe6c4';ig.fillText(p.label,p.x,ty);ig.restore();
  }
}
function spawnProp(k,row,label){
  if(props.length>3)props.shift();
  const r=ROWS[row];if(!r)return;
  props.push({k,row,x:IW+70,v:(14+r.t*46),label,ph:Math.random()*6});
}

/* ---------- реплики ---------- */
function toScreen(ux,uy){
  const c=Math.cos(raftTilt),s=Math.sin(raftTilt);
  return{x:raftRX+(ux*c-uy*s)*SC,y:raftRY+(ux*s+uy*c)*SC};
}
function say(who,text){bubble={who,text,t:0,life:4.8}}
function bubbleLayout(b){
  const key=IW+'|'+SC.toFixed(3);
  if(b._lay&&b._lay.key===key)return b._lay;
  const fs=Math.max(11,13*SC);
  ig.font='600 '+fs.toFixed(0)+'px system-ui';
  const maxW=Math.min(IW-40,300*Math.max(.8,SC));
  const words=b.text.split(' ');const lines=[];let cur='';
  for(const w of words){const test=cur?cur+' '+w:w;if(ig.measureText(test).width>maxW-24&&cur){lines.push(cur);cur=w}else cur=test}
  if(cur)lines.push(cur);
  let mw=0;for(const l of lines)mw=Math.max(mw,ig.measureText(l).width);
  const w=Math.min(maxW,mw+24);
  const h=lines.length*(fs+5)+16;
  b._lay={key,fs,lines,w,h};
  return b._lay;
}
function bubbleDraw(){
  if(!bubble)return;
  const b=bubble;
  const k=Math.min(1,b.t/.22),out=Math.max(0,(b.t-(b.life-.3))/.3);
  const a=k*(1-out);if(a<=0)return;
  let anchor;
  if(b.who==='fish')anchor=toScreen(-153,-108);
  else if(b.who==='look')anchor=toScreen(120,-118);
  else if(b.who==='gull')anchor=toScreen(120,-140);
  else anchor={x:IW/2,y:HZ+40};
  const lay=bubbleLayout(b);
  const fs=lay.fs,lines=lay.lines,w=lay.w,h=lay.h;
  ig.font='600 '+fs.toFixed(0)+'px system-ui';
  const x=Math.max(12,Math.min(IW-w-12,anchor.x-w/2));
  const y=Math.max(HZ*.30,anchor.y-h-22*SC);
  ig.save();ig.globalAlpha=a;
  ig.translate(x+w/2,y+h);ig.scale(.9+k*.1,.9+k*.1);ig.translate(-(x+w/2),-(y+h));
  ig.fillStyle='rgba(6,24,38,.30)';ig.beginPath();ig.roundRect(x+3,y+5,w,h,13);ig.fill();
  const bg=ig.createLinearGradient(x,y,x,y+h);bg.addColorStop(0,'#fffaf0');bg.addColorStop(1,'#f2e2c6');
  ig.fillStyle=bg;ig.beginPath();ig.roundRect(x,y,w,h,13);ig.fill();
  ig.strokeStyle='rgba(120,84,40,.35)';ig.lineWidth=1.2;ig.stroke();
  const tx=Math.max(x+18,Math.min(x+w-18,anchor.x));
  ig.fillStyle='#f7ecd8';ig.beginPath();ig.moveTo(tx-8,y+h-1);ig.lineTo(tx+8,y+h-1);ig.lineTo(tx+(anchor.x>tx?7:-7),y+h+13*SC);ig.closePath();ig.fill();
  ig.fillStyle='#2c1c0c';ig.textAlign='left';ig.textBaseline='top';
  lines.forEach((l,i)=>ig.fillText(l,x+12,y+9+i*(fs+5)));
  ig.textBaseline='alphabetic';ig.restore();
}

/* ---------- тень и отражение плота ---------- */
function drawRaftShadow(){
  const rx=236*SC,ry=27*SC;
  ig.save();
  ig.translate(raftRX,raftRY+23*SC);ig.rotate(raftTilt*.5);ig.scale(1,ry/rx);
  ig.fillStyle=G.raftShadow;ig.beginPath();ig.arc(0,0,rx,0,TAU);ig.fill();
  ig.restore();
}
function drawReflection(){
  if(!raftRefl)return;
  ig.save();
  ig.globalAlpha=.24;
  ig.translate(raftRX+Math.sin(it*1.1)*2.2*SC,raftRY+18*SC);
  ig.rotate(-raftTilt*.3);
  ig.scale(1+Math.sin(it*.7)*.012,.5);
  ig.drawImage(raftRefl,-235*SC,-49*SC,470*SC,290*SC);
  ig.restore();
}

/* ---------- жизненный цикл ---------- */
/* где начинается нижний блок UI заставки (кнопки/чипы) — без учёта transform-анимаций */
function uiBottomTop(){
  const ib=document.querySelector('.ibottom');
  if(!ib)return IH*.72;
  const t=ib.offsetTop;
  return t>40?t:IH*.72;
}
function resize(){
  if(!ready)return;
  IDPR=Math.min(devicePixelRatio||1,1.75);IW=innerWidth;IH=innerHeight;
  ic.width=Math.max(1,Math.round(IW*IDPR));ic.height=Math.max(1,Math.round(IH*IDPR));
  ig.setTransform(IDPR,0,0,IDPR,0,0);
  SC=Math.max(.5,Math.min(1.3,Math.min(IW/1000,IH/760)));
  HZ=Math.round(IH*(IH<520?.40:.43));
  SUNX=IW*.74;SUNY=HZ-Math.max(16,IH*.045);
  NROW=IH<520?11:(isTouch?13:16);
  ROWS=[];
  for(let i=0;i<NROW;i++){
    const t=i/(NROW-1);
    const y=HZ+(IH-HZ+60)*Math.pow(t,1.78);
    const col=t<.34?lerpHex('#c98a55','#1e6c88',t/.34):lerpHex('#1e6c88','#07253c',(t-.34)/.66);
    const r={t,y,amp:(.7+16*t*t)*SC,wl:(70+560*t)*SC,sp:.22+1.3*t,ph:i*1.37,col,foam:.08+.34*t};
    const step=Math.max(9,r.wl/16),xs=[];
    for(let x=-60;x<=IW+60;x+=step)xs.push(x);
    r.xs=xs;r.ys=new Float32Array(xs.length);
    r.foamSeeds=[];
    const cnt=Math.round(2+r.t*7);
    for(let k=0;k<cnt;k++)r.foamSeeds.push(hs(i*13+k,k*7));
    ROWS.push(r);
  }
  /* плот садится на ряд волн выше кнопок: на телефоне заметно выше, на десктопе — как раньше */
  const ibTop=uiBottomTop();
  const targetY=Math.max(HZ+(IH-HZ)*.22,Math.min(IH-110,ibTop-70*SC-26));
  let bi=Math.min(NROW-3,Math.max(2,Math.round(NROW*.58))),bd=1e9;
  for(let i=2;i<=NROW-3;i++){const d=Math.abs(ROWS[i].y-targetY);if(d<bd){bd=d;bi=i}}
  RROW=bi;
  /* ряды живых объектов могли остаться от прежней сетки — клампим, чтобы не было краша */
  for(const p of props)p.row=Math.min(p.row,NROW-1);
  for(const f of fishes)f.row=Math.min(f.row,NROW-1);
  if(finState)finState.row=Math.min(finState.row,NROW-1);
  buildGradients();buildGlitter();
  /* спрайты пересобираем только при заметной смене масштаба, не на каждый пиксель resize */
  const qr=Math.round(Math.min(2.4,Math.max(1,SC*IDPR))*4)/4;
  if(qKeys.raft!==qr){qKeys.raft=qr;buildRaft(qr);}
  const qp=Math.round(Math.min(3,Math.max(1.2,SC*IDPR*1.6))*4)/4;
  if(qKeys.props!==qp){qKeys.props=qp;buildPropSprites(qp);}
  const qc=Math.round(Math.min(2.2,Math.max(1,SC*IDPR))*4)/4;
  if(qKeys.clouds!==qc||!clouds.length){qKeys.clouds=qc;buildClouds(qc);}
  if(!grainPat)makeGrain();
  if(!gulls.length)for(let i=0;i<3;i++)gulls.push({x:Math.random()*IW,yF:.22+i*.16,v:(16+i*9)*(i%2?-1:1),ph:i*2.1,s:(.7+i*.22)});
}
function scheduleResize(){
  if(rzT)clearTimeout(rzT);
  rzT=setTimeout(()=>{rzT=null;resize()},120);
}
function tick(dt){
  if(!ready)return;
  dt=Math.min(Math.max(dt||0,0),.1); /* защита от гигантского dt после возврата на вкладку */
  it+=dt;
  par.x+=(par.tx-par.x)*Math.min(1,dt*3);par.y+=(par.ty-par.y)*Math.min(1,dt*3);
  jokeT-=dt;
  if(jokeT<=0){
    jokeT=7.6;jokeI=(jokeI+1)%JOKES.length;
    const j=JOKES[jokeI];say(j.who,j.t);
    if(j.prop){const row=Math.min(NROW-2,RROW+1+(jokeI%2));spawnProp(j.prop,row,j.prop==='fridge'?'холодильник':j.prop==='sofa'?'диван соседа':j.prop==='nokia'?'Nokia 3310':'SOS: пицца')}
    if(j.who==='gull')perch=5.2;
    if(jokeI===7)spawnProp('duck',Math.min(NROW-2,RROW+1),'свидетель');
  }
  if(bubble){bubble.t+=dt;if(bubble.t>bubble.life)bubble=null}
  if(perch>0)perch-=dt;
  if(perchShoo>0)perchShoo-=dt;
  for(let i=props.length-1;i>=0;i--){const p=props[i];p.x-=p.v*dt;if(p.x<-90)props.splice(i,1)}
  if(!finState&&Math.random()<dt*.055)finState={x:IW+60,row:Math.min(NROW-2,RROW+2),t:0};
  if(finState){
    finState.t+=dt;finState.x-=(30+ROWS[finState.row].t*40)*dt;
    if(finState.x<raftRX+190*SC){
      spawnProp('duck',finState.row,'не акула');
      say('look','Спокойно. Это утка. Опять утка.');
      const r=ROWS[finState.row],y=rowY(r,finState.x,it);
      for(let i=0;i<12;i++)spray.push({x:finState.x,y,vx:(Math.random()-.5)*70,vy:-40-Math.random()*70,l:.7,m:.7});
      finState=null;
    }else if(finState.x<-80)finState=null;
  }
  for(let i=spray.length-1;i>=0;i--){const p=spray[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=210*dt;p.l-=dt;if(p.l<=0)spray.splice(i,1)}
  for(let i=ripples.length-1;i>=0;i--){const r=ripples[i];r.t+=dt;if(r.t>r.life)ripples.splice(i,1)}
  for(let i=fishes.length-1;i>=0;i--){const f=fishes[i];f.t+=dt;f.x+=f.vx*dt;if(f.t>f.life)fishes.splice(i,1)}
  if(Math.random()<dt*.22){
    const row=Math.min(NROW-1,RROW+1+(Math.random()*3|0));
    fishes.push({x:raftRX+(Math.random()-.5)*520*SC,row,t:0,life:1.1,vx:(Math.random()-.5)*40,s:SC*(.5+ROWS[row].t)});
  }
  for(const gl of gulls){gl.x+=gl.v*dt;if(gl.x>IW+80)gl.x=-80;if(gl.x<-80)gl.x=IW+80;}
  if(!reduceMotion&&Math.random()<dt*.35){
    spray.push({x:raftRX+(Math.random()-.5)*380*SC,y:raftRY+16*SC,vx:(Math.random()-.5)*30,vy:-25-Math.random()*40,l:.6,m:.6});
  }
}
function draw(){
  if(!ready)return;
  ig.clearRect(0,0,IW,IH);
  sky();
  ig.fillStyle=G.sea;ig.fillRect(0,HZ,IW,IH-HZ);
  glitter();
  for(let i=0;i<=RROW;i++){
    drawRow(ROWS[i],i);
    for(const p of props)if(p.row===i)propDraw(p);
    if(finState&&finState.row===i)propDraw({k:'fin',row:i,x:finState.x,ph:0});
  }
  raftRX=IW*.5+par.x*.4;
  const rr=ROWS[RROW];
  raftRY=rowY(rr,raftRX+par.x*(.06+rr.t*.5),it)+2*SC;
  raftTilt=Math.atan((rowY(rr,raftRX+50,it)-rowY(rr,raftRX-50,it))/100)*.75;
  drawRaftShadow();
  ig.save();ig.translate(raftRX,raftRY);ig.rotate(raftTilt);
  if(raftTex)ig.drawImage(raftTex,-235*SC,-215*SC,470*SC,290*SC);
  ig.scale(SC,SC);
  const bil=Math.sin(it*.9)*7;
  if(!G.sail){
    const sg=ig.createLinearGradient(26,-200,-120,-70);
    sg.addColorStop(0,'#fff6e4');sg.addColorStop(.55,'#efdcbc');sg.addColorStop(1,'#cdb08a');
    G.sail=sg;
  }
  ig.fillStyle=G.sail;ig.beginPath();ig.moveTo(25,-198);ig.quadraticCurveTo(-52-bil,-150,-118,-92);ig.quadraticCurveTo(-40,-64+bil*.4,25,-56);ig.closePath();ig.fill();
  ig.strokeStyle='rgba(120,92,54,.45)';ig.lineWidth=1.2;ig.stroke();
  ig.strokeStyle='rgba(150,116,70,.35)';ig.lineWidth=1;
  for(let k=1;k<4;k++){ig.beginPath();ig.moveTo(25,-198+k*36);ig.quadraticCurveTo(-40-bil*.6,-150+k*24,-118+k*22,-92+k*10);ig.stroke()}
  ig.fillStyle='#e6d3b0';ig.save();ig.translate(-52,-118);ig.rotate(.2);ig.fillRect(-13,-11,26,22);
  ig.strokeStyle='rgba(120,92,54,.6)';ig.lineWidth=1;ig.setLineDash([3,3]);ig.strokeRect(-13,-11,26,22);ig.setLineDash([]);ig.restore();
  ig.fillStyle='#d9483c';ig.beginPath();ig.moveTo(35,-206);ig.quadraticCurveTo(56+Math.sin(it*4)*5,-200,70,-206+Math.sin(it*4)*3);ig.quadraticCurveTo(56,-198,35,-196);ig.closePath();ig.fill();
  const lx=35+Math.sin(it*1.1)*3,ly=-176;
  ig.strokeStyle='#8a6a3a';ig.lineWidth=1.4;ig.beginPath();ig.moveTo(31,-186);ig.lineTo(lx,ly-6);ig.stroke();
  if(!G.lamp){
    const lg2=ig.createRadialGradient(0,0,1,0,0,26);
    lg2.addColorStop(0,'rgba(255,214,140,.75)');lg2.addColorStop(1,'rgba(255,190,110,0)');
    G.lamp=lg2;
  }
  ig.save();ig.translate(lx,ly);ig.fillStyle=G.lamp;ig.beginPath();ig.arc(0,0,26,0,TAU);ig.fill();ig.restore();
  ig.fillStyle='#3d4a52';ig.beginPath();ig.roundRect(lx-5,ly-6,10,13,2);ig.fill();
  ig.fillStyle='#ffd88a';ig.beginPath();ig.roundRect(lx-3.2,ly-4,6.4,9,1.5);ig.fill();
  const F=fisher(it),L=lookout(it);
  if(perch>0&&perchShoo<=0)gullDraw(L.head.x+2,L.head.y-25,.62,0,true,1);
  ig.restore();
  const tip=toScreen(F.tipx,F.tipy);
  const bobX=raftRX+250*SC,bobRow=Math.min(NROW-1,RROW+1);
  const bobY=rowY(ROWS[bobRow],bobX,it)-2*SC+Math.sin(it*3.1)*2.4*SC;
  ig.strokeStyle='rgba(240,232,206,.7)';ig.lineWidth=1.1;
  ig.beginPath();ig.moveTo(tip.x,tip.y);ig.quadraticCurveTo((tip.x+bobX)/2,(tip.y+bobY)/2+26*SC,bobX,bobY);ig.stroke();
  ig.fillStyle='#e8483c';ig.beginPath();ig.arc(bobX,bobY,4.2*SC,0,TAU);ig.fill();
  ig.fillStyle='#fff6e4';ig.beginPath();ig.arc(bobX,bobY-1.6*SC,2.1*SC,0,TAU);ig.fill();
  ig.strokeStyle='rgba(232,248,255,.5)';ig.lineWidth=1;ig.beginPath();ig.ellipse(bobX,bobY+3*SC,10*SC,3*SC,0,0,TAU);ig.stroke();
  /* передние волны: сначала все гребни, потом отражение, потом мусор поверх */
  for(let i=RROW+1;i<NROW;i++)drawRow(ROWS[i],i);
  drawReflection();
  for(let i=RROW+1;i<NROW;i++){
    for(const p of props)if(p.row===i)propDraw(p);
    if(finState&&finState.row===i)propDraw({k:'fin',row:i,x:finState.x,ph:0});
  }
  for(const f of fishes){
    const r=ROWS[f.row];if(!r)continue;
    const base=rowY(r,f.x,it);
    const k=f.t/f.life,arc=Math.sin(k*Math.PI);
    const y=base-arc*30*f.s,x=f.x;
    ig.save();ig.translate(x,y);ig.rotate(-Math.cos(k*Math.PI)*.9);ig.scale(f.s,f.s);
    ig.fillStyle='rgba(198,222,236,.92)';ig.beginPath();ig.ellipse(0,0,9,4,0,0,TAU);ig.fill();
    ig.beginPath();ig.moveTo(-9,0);ig.lineTo(-15,-4);ig.lineTo(-15,4);ig.closePath();ig.fill();
    ig.fillStyle='#22303a';ig.beginPath();ig.arc(5,-1,1,0,TAU);ig.fill();ig.restore();
    if(k<.12||k>.88){ig.strokeStyle='rgba(235,250,255,.5)';ig.lineWidth=1;ig.beginPath();ig.ellipse(x,base,10*f.s+k*14*f.s,3*f.s,0,0,TAU);ig.stroke()}
  }
  for(const r of ripples){
    const k=r.t/r.life;
    ig.strokeStyle='rgba(236,250,255,'+((1-k)*.6).toFixed(3)+')';ig.lineWidth=Math.max(1,1.6*SC*(1-k));
    ig.beginPath();ig.ellipse(r.x,r.y,(8+k*70)*r.s,(3+k*22)*r.s,0,0,TAU);ig.stroke();
    ig.beginPath();ig.ellipse(r.x,r.y,(4+k*42)*r.s,(1.6+k*13)*r.s,0,0,TAU);ig.stroke();
  }
  for(const p of spray){ig.globalAlpha=Math.max(0,p.l/p.m)*.85;ig.fillStyle='#f0fbff';ig.beginPath();ig.arc(p.x,p.y,Math.max(.8,1.9*SC),0,TAU);ig.fill()}
  ig.globalAlpha=1;
  for(const gl of gulls){
    const gy=HZ*gl.yF+Math.sin(it*.7+gl.ph)*6; /* фиксированная амплитуда, не зависит от FPS */
    gullDraw(gl.x+par.x*.5,gy+par.y*.4,gl.s*SC*1.1,Math.sin(it*7+gl.ph),false,gl.v<0?-1:1);
  }
  if(perchShoo>0)gullDraw(raftRX+140*SC+(5.2-perchShoo)*40,raftRY-150*SC-(5.2-perchShoo)*46,SC*.8,Math.sin(it*16),false,1);
  bubbleDraw();
  if(grainPat){ig.save();ig.globalAlpha=.05;ig.fillStyle=grainPat;ig.fillRect(0,0,IW,IH);ig.restore()}
  ig.fillStyle=G.vin;ig.fillRect(0,0,IW,IH);
  ig.fillStyle=G.top;ig.fillRect(0,0,IW,IH*.32);
  ig.fillStyle=G.bot;ig.fillRect(0,IH*.72,IW,IH*.28);
}
function reset(){
  bubble=null;spray.length=0;ripples.length=0;fishes.length=0;
  finState=null;perch=0;perchShoo=0;jokeT=Math.min(jokeT,2.4);
}
function attach(){
  ic.addEventListener('pointermove',e=>{
    if(reduceMotion||e.pointerType==='touch')return;
    par.tx=(e.clientX/IW-.5)*26;par.ty=(e.clientY/IH-.5)*14;
  },{passive:true});
  ic.addEventListener('pointerleave',()=>{par.tx=0;par.ty=0},{passive:true});
  ic.addEventListener('pointerdown',e=>{
    initAudio();
    const x=e.clientX,y=e.clientY;
    const gh=toScreen(122,-142);
    if(perch>0&&perchShoo<=0&&Math.hypot(x-gh.x,y-gh.y)<34*SC){
      perch=0;perchShoo=5.2;say('gull','КАР!! (это было грубо)');sfx('no');
      for(let i=0;i<8;i++)spray.push({x:gh.x,y:gh.y,vx:(Math.random()-.5)*60,vy:-30-Math.random()*40,l:.6,m:.6});
      return;
    }
    if(y<HZ+6){say('look','Это небо. Рыбы там нет.');return}
    let row=0,best=1e9;
    for(let i=0;i<NROW;i++){const d=Math.abs(ROWS[i].y-y);if(d<best){best=d;row=i}}
    const r=ROWS[row],s=SC*(.45+r.t);
    ripples.push({x,y,t:0,life:1.5,s});
    for(let i=0;i<9;i++)spray.push({x,y,vx:(Math.random()-.5)*90*s,vy:-50*s-Math.random()*80*s,l:.65,m:.65});
    sfx('splash');
    if(Math.random()<.5)fishes.push({x:x+(Math.random()-.5)*40,row,t:0,life:1.1,vx:(Math.random()-.5)*60,s});
  },{passive:true});
  window.addEventListener('resize',scheduleResize,{passive:true});
  if(hintTimer)clearInterval(hintTimer);
  hintTimer=setInterval(()=>{
    if(!isActive||!isActive()||!hintEl)return;
    hintI=(hintI+1)%HINTS.length;
    hintEl.style.opacity=0;
    setTimeout(()=>{if(hintEl){hintEl.textContent=HINTS[hintI];hintEl.style.opacity=1}},380);
  },6400);
}
function init(d){
  if(ready)return true;
  if(!d||typeof d.hs!=='function'||typeof d.lerpHex!=='function'||typeof d.shade!=='function')return false;
  ic=document.getElementById('ic');
  hintEl=document.getElementById('iHint');
  if(!ic||!ic.getContext)return false;
  ig=ic.getContext('2d',{alpha:false}); /* сцена непрозрачная — экономим композитинг */
  if(!ig)return false;
  hs=d.hs;lerpHex=d.lerpHex;shade=d.shade;
  sfx=d.sfx||function(){};initAudio=d.initAudio||function(){};
  isTouch=!!d.isTouch;reduceMotion=!!d.reduceMotion;isActive=d.isActive||null;
  ready=true;resize();attach();
  return true;
}
window.RaftIntro={init,resize,tick,draw,reset,say,isReady:()=>ready};
})();