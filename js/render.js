/* ============================================================
   RIF · РЕНДЕР: океан, острова, плот (с якорными клетками),
   лут, игроки, эффекты, оверлей: курс на плот, кольца прогресса
   разбора/разрыва, проекция мест установки секции/якоря.
   ============================================================ */
'use strict';
function water(){
const q=QP[quality]||QP.high,ox=cam.x+travel,wsx=wx=>wx-travel-cam.x+W/2;
const gr=g.createLinearGradient(0,0,0,H);
gr.addColorStop(0,'#2f97ad');gr.addColorStop(.5,'#1a7899');gr.addColorStop(1,'#0d5478');
g.fillStyle=gr;g.fillRect(-W,-H,W*3,H*3);g.lineWidth=1.3;
const x0=Math.floor((ox-W/2)/q.wx)*q.wx-q.wx;
for(let wy=Math.floor((cam.y-H/2)/q.wy)*q.wy-q.wy;wy<cam.y+H/2+q.wy;wy+=q.wy){
g.beginPath();
for(let wx=x0;wx<=ox+W/2+q.wx;wx+=q.wx){
const yy=wy+Math.sin(wx*.018+wy*.03+tm*.9)*3+Math.sin(wx*.007-tm*.5+wy*.011)*4+Math.sin(wx*.05+tm*1.7)*.8;
const X=wsx(wx),Y=sy(yy);wx===x0?g.moveTo(X,Y):g.lineTo(X,Y)}
g.strokeStyle='rgba(200,240,255,'+(.04+.06*Math.abs(Math.sin(wy*.13)))+')';g.stroke()}
if(q.glint){const G=q.G;
for(let gx=Math.floor((ox-W/2)/G);gx<=(ox+W/2)/G;gx++)
for(let gy=Math.floor((cam.y-H/2)/G);gy<=(cam.y+H/2)/G;gy++){
const h=hs(gx,gy),a=Math.sin(tm*2.2+h*20);if(a<.35)continue;
g.fillStyle='rgba(255,255,240,'+(a-.35)*.7*q.glint+')';
g.beginPath();g.ellipse(wsx(gx*G+h*G),sy(gy*G+hs(gy,gx)*G),3+h*3,1+h,0,0,7);g.fill()}}}
function traceIslandPath(g,isl,scaleR,extra){
 g.beginPath();
 for(let i=0;i<=64;i++){
  const a=i/64*TAU;
  const rr=islR(isl,a)*(scaleR||1)+(extra||0);
  const x=Math.cos(a)*rr,y=Math.sin(a)*rr*.82;
  i?g.lineTo(x,y):g.moveTo(x,y);
 }
 g.closePath();
}
function drawPalm(g,px,py,hgt,lean,fl,sway,sd,p){
 // Тень кроны и ствола на земле
 g.save();
 g.fillStyle='rgba(20,14,6,.24)';
 g.beginPath();
 g.ellipse(px+hgt*.28,py+6,fl*.92,fl*.34,.22,0,TAU);
 g.fill();
 g.restore();

 // Объёмный ствол с сегментами
 const segs=7,cx0=px,cy0=py,cx1=px+lean+sway*4,cy1=py-hgt;
 for(let s=0;s<segs;s++){
  const t0=s/segs,t1=(s+1)/segs;
  const x0=cx0+(cx1-cx0)*t0+Math.sin(t0*Math.PI)*lean*.12;
  const y0=cy0+(cy1-cy0)*t0;
  const x1=cx0+(cx1-cx0)*t1+Math.sin(t1*Math.PI)*lean*.12;
  const y1=cy0+(cy1-cy0)*t1;
  const w=(hgt*.085)*(1-t0*.42);
  g.strokeStyle='#2b1a0c';g.lineWidth=w+2.2;g.lineCap='round';
  g.beginPath();g.moveTo(x0,y0);g.lineTo(x1,y1);g.stroke();
  const sg=g.createLinearGradient(x0-w,y0,x0+w,y0);
  sg.addColorStop(0,'#4c3016');sg.addColorStop(.5,'#875c32');sg.addColorStop(1,'#5e3d1e');
  g.strokeStyle=sg;g.lineWidth=w;g.beginPath();g.moveTo(x0,y0);g.lineTo(x1,y1);g.stroke();
 }

 // Пышная многослойная крона (сначала нижние тёмные листья, затем верхние освещённые)
 const fronds=9;
 for(let layer=0;layer<2;layer++){
  for(let q=0;q<fronds;q++){
   if(layer===0&&q%2===1)continue;
   if(layer===1&&q%2===0)continue;
   const baseAn=-Math.PI*.95+q*(Math.PI*1.1/fronds)+sway*.08+Math.sin(tm*1.2+p+q)*.05;
   const len=fl*(layer===0?1.05:.92)*(0.85+hs(sd,240+p*13+q)*.3);
   const tipX=cx1+Math.cos(baseAn)*len;
   const tipY=cy1+Math.sin(baseAn)*len*.65+len*.28;
   const midX=cx1+Math.cos(baseAn)*len*.52;
   const midY=cy1+Math.sin(baseAn)*len*.42-len*.22;

   g.save();
   g.beginPath();
   g.moveTo(cx1,cy1);
   g.quadraticCurveTo(midX,midY-len*.16,tipX,tipY);
   g.quadraticCurveTo(midX,midY+len*.14,cx1,cy1);
   g.closePath();
   const fg=g.createLinearGradient(cx1,cy1-len*.3,tipX,tipY+len*.2);
   if(layer===0){
    fg.addColorStop(0,'#275c24');fg.addColorStop(1,'#1c4419');
   }else{
    fg.addColorStop(0,'#69be4b');fg.addColorStop(.6,'#499835');fg.addColorStop(1,'#347527');
   }
   g.fillStyle=fg;g.fill();
   g.strokeStyle='rgba(20,38,14,.45)';g.lineWidth=.9;g.stroke();
   // Центральная жилка листа
   g.strokeStyle=layer===1?'rgba(195,240,145,.45)':'rgba(120,190,90,.25)';
   g.lineWidth=1;
   g.beginPath();g.moveTo(cx1,cy1);g.quadraticCurveTo(midX,midY,tipX,tipY);g.stroke();
   g.restore();
  }
 }
}
function drawCoralCluster(g,px,py,sc,colA,colB,seed){
 g.save();
 g.translate(px,py);
 // Мягкая подводная тень
 g.fillStyle='rgba(4,32,48,.35)';
 g.beginPath();g.ellipse(2,4*sc,14*sc,7*sc,0,0,TAU);g.fill();
 const branches=4;
 for(let b=0;b<branches;b++){
  const ang=-Math.PI*.5+(b-(branches-1)/2)*.42+Math.sin(tm*1.4+seed+b)*.04;
  const h=(11+hs(seed,410+b)*7)*sc;
  const ex=Math.cos(ang)*h,ey=Math.sin(ang)*h*.85;
  g.strokeStyle='#231822';g.lineWidth=4.6*sc;g.lineCap='round';
  g.beginPath();g.moveTo(0,2*sc);g.quadraticCurveTo(ex*.5,ey*.5,ex,ey);g.stroke();
  const cg=g.createLinearGradient(0,2*sc,ex,ey);
  cg.addColorStop(0,colB);cg.addColorStop(1,colA);
  g.strokeStyle=cg;g.lineWidth=3.1*sc;
  g.beginPath();g.moveTo(0,2*sc);g.quadraticCurveTo(ex*.5,ey*.5,ex,ey);g.stroke();
  // Боковые отростки
  const bx=ex*.62,by=ey*.62;
  const sAng=ang+(b%2?.55:-.55);
  g.strokeStyle=colA;g.lineWidth=2.2*sc;
  g.beginPath();g.moveTo(bx,by);g.lineTo(bx+Math.cos(sAng)*h*.42,by+Math.sin(sAng)*h*.42);g.stroke();
 }
 g.restore();
}
function drawRockFormation(g,px,py,r,tall,seed){
 g.save();
 g.translate(px,py);
 // Тень
 g.fillStyle='rgba(12,18,24,.32)';
 g.beginPath();g.ellipse(r*.22,r*.25,r*1.05,r*.55,0,0,TAU);g.fill();
 const h=r*(tall?1.35:.95);
 // Теневая правая грань
 g.fillStyle='#3c454d';g.strokeStyle='#1b2126';g.lineWidth=1.2;
 g.beginPath();
 g.moveTo(-r*.85,r*.25);g.lineTo(-r*.45,-h*.75);g.lineTo(r*.15,-h);
 g.lineTo(r*.88,-r*.1);g.lineTo(r*.75,r*.35);
 g.closePath();g.fill();g.stroke();
 // Освещённая левая грань
 g.fillStyle='#8c99a3';
 g.beginPath();
 g.moveTo(-r*.85,r*.25);g.lineTo(-r*.45,-h*.75);g.lineTo(r*.15,-h);
 g.lineTo(r*.05,r*.05);g.lineTo(-r*.35,r*.38);
 g.closePath();g.fill();g.stroke();
 // Блики и трещина
 g.strokeStyle='rgba(225,238,248,.35)';g.lineWidth=1;
 g.beginPath();g.moveTo(-r*.42,-h*.7);g.lineTo(r*.12,-h*.95);g.stroke();
 g.restore();
}
function drawTrashDebris(g,px,py,r,seed,landmark){
 g.save();g.translate(px,py);
 g.fillStyle='rgba(10,12,14,.35)';
 g.beginPath();g.ellipse(3,4,r*1.1,r*.55,.2,0,TAU);g.fill();
 // Бочка / обломок каркаса
 const cg=g.createLinearGradient(-r,-r,r,r);
 cg.addColorStop(0,'#7a4b32');cg.addColorStop(.5,'#573523');cg.addColorStop(1,'#341f14');
 g.fillStyle=cg;g.strokeStyle='#1a100a';g.lineWidth=1.1;
 g.beginPath();g.roundRect(-r*.7,-r*.55,r*1.4,r*1.1,3);g.fill();g.stroke();
 // Ржавый обод и тёмный мусорный след
 g.strokeStyle='#9e5b34';g.lineWidth=1.2;
 g.beginPath();g.moveTo(-r*.65,-r*.15);g.lineTo(r*.65,-r*.15);g.stroke();
 if(landmark){
  g.strokeStyle='#2c2017';g.lineWidth=2.6;
  g.beginPath();g.moveTo(0,-r*.4);g.lineTo(r*.35,-r*2.4);g.stroke();
  g.strokeStyle='#8f3d2e';g.lineWidth=1.3;
  g.beginPath();g.moveTo(r*.35,-r*2.4);g.lineTo(r*1.25,-r*1.85);g.lineTo(r*.35,-r*1.55);g.closePath();g.fill();
 }
 g.restore();
}
function drawIslands(){
for(const isl of islands){
const X=sx(isl.x),Y=sy(isl.y),R=isl.r;
if(X<-R*2.2-W*.6||X>W*1.6+R*2.2||Y<-R*2.2-H*.6||Y>H*1.6+R*2.2)continue;
const sd=isl.seed;g.save();g.translate(X,Y);

// Глубокая тень и бирюзовая отмель вокруг острова
g.fillStyle='rgba(4,34,54,.36)';
traceIslandPath(g,isl,1.04,10);g.fill();

const shoal=g.createRadialGradient(0,0,R*.65,0,0,R*1.28);
if(isl.bio==='coral'){
 shoal.addColorStop(0,'rgba(72,196,204,.34)');
 shoal.addColorStop(.7,'rgba(44,154,182,.18)');
 shoal.addColorStop(1,'rgba(26,120,153,0)');
}else{
 shoal.addColorStop(0,'rgba(110,206,214,.24)');
 shoal.addColorStop(.75,'rgba(52,152,178,.11)');
 shoal.addColorStop(1,'rgba(26,120,153,0)');
}
g.fillStyle=shoal;
traceIslandPath(g,isl,1.26,12);g.fill();

// Кольца прибоя
for(let ring=0;ring<3;ring++){
g.strokeStyle='rgba(232,248,255,'+(ring===0?.44:ring===1?.24:.11)+')';
g.lineWidth=ring===0?2.2:ring===1?2.8:1.8;
g.beginPath();
for(let i=0;i<=56;i++){
const a=i/56*TAU;
const rr=islR(isl,a)+7+ring*12+Math.sin(tm*(1.3+ring*.45)+a*(3+ring))*(2.5+ring*1.6);
const x=Math.cos(a)*rr,y=Math.sin(a)*rr*.82;
i?g.lineTo(x,y):g.moveTo(x,y)}
g.closePath();g.stroke()}

const pal={
sand:['#f5e4b8','#dec288','#b59457'],
rock:['#9aa7b0','#6d7882','#465058'],
coral:['#f4d8be','#dfb093','#b8826a'],
trash:['#8f8159','#695d42','#433b29']
}[isl.bio];

// Мокрая прибрежная полоса
g.fillStyle=shade(pal[2],-.14);
traceIslandPath(g,isl,1,5);g.fill();

// Основная суша с объёмным градиентом
const mg=g.createLinearGradient(-R*.4,-R*.9,R*.4,R*.9);
mg.addColorStop(0,pal[0]);mg.addColorStop(.55,pal[1]);mg.addColorStop(1,pal[2]);
g.fillStyle=mg;
traceIslandPath(g,isl,1,0);g.fill();
g.strokeStyle='rgba(26,18,9,.48)';g.lineWidth=2;g.stroke();

// Внутренние возвышенности / рельеф с тенью и светом
const bumps=isl.tier==='major'?6:isl.tier==='tiny'?2:3;
for(let b=0;b<bumps;b++){
const ba=hs(sd,300+b)*TAU;
const br=R*(0.14+hs(sd,310+b)*0.36);
const bx=Math.cos(ba)*br,by=Math.sin(ba)*br*.72;
const rad=R*(0.16+hs(sd,320+b)*0.15);
g.save();
g.translate(bx,by);
g.fillStyle='rgba(25,16,8,.11)';
g.beginPath();g.ellipse(3,4,rad,rad*.7,0,0,TAU);g.fill();
const bg=g.createRadialGradient(-rad*.3,-rad*.3,rad*.1,0,0,rad);
if(isl.bio==='rock'){
 bg.addColorStop(0,'rgba(220,232,240,.14)');bg.addColorStop(1,'rgba(45,52,58,.14)');
}else if(isl.bio==='trash'){
 bg.addColorStop(0,'rgba(130,115,82,.16)');bg.addColorStop(1,'rgba(38,32,22,.22)');
}else{
 bg.addColorStop(0,'rgba(255,248,220,.16)');bg.addColorStop(1,'rgba(145,112,56,.14)');
}
g.fillStyle=bg;
g.beginPath();g.ellipse(0,0,rad,rad*.7,0,0,TAU);g.fill();
g.restore()}

// Подводные / береговые коралловые рифы у кромки воды (для coral и части sand)
if(isl.bio==='coral'){
 const cCols=[['#d95b78','#8f2e47'],['#e3943c','#995816'],['#4eb8b0','#246e69'],['#a966c4','#65327a']];
 const cCount=isl.tier==='major'?16:isl.tier==='tiny'?5:10;
 for(let p=0;p<cCount;p++){
  const a=hs(sd,190+p)*TAU;
  const edgeBoost=p%2===0?0.92:0.58;
  const rr=R*edgeBoost*(0.55+hs(sd,200+p)*.35);
  const px=Math.cos(a)*rr,py=Math.sin(a)*rr*.78;
  const cc=cCols[p%cCols.length];
  drawCoralCluster(g,px,py,(isl.tier==='major'?1.15:.92)*(0.75+hs(sd,210+p)*.45),cc[0],cc[1],sd+p*17);
 }
}

// Пальмы (для sand и немного для coral)
if(isl.bio==='sand'||isl.bio==='coral'){
 const palmCount=isl.bio==='sand'?(isl.tier==='major'?9:isl.tier==='tiny'?2:5):(isl.tier==='major'?3:1);
 for(let p=0;p<palmCount;p++){
  const a=hs(sd,260+p)*TAU,rr=R*(.12+hs(sd,270+p)*.52);
  const px=Math.cos(a)*rr,py=Math.sin(a)*rr*.72;
  const tall=isl.landmark&&p===0?1.35:1;
  const hgt=R*(.24+hs(sd,280+p)*.18)*tall;
  const lean=(hs(sd,290+p)-.5)*hgt*.32;
  const sway=Math.sin(tm*.9+p)*0.22;
  drawPalm(g,px,py,hgt,lean,R*(.21+tall*.03),sway,sd,p);
 }
}

// Скалы (для rock и крупных/средних островков)
if(isl.bio==='rock'){
 const rockCount=isl.tier==='major'?11:isl.tier==='tiny'?3:6;
 for(let p=0;p<rockCount;p++){
  const a=hs(sd,350+p)*TAU,rr=R*(.1+hs(sd,360+p)*.58);
  const px=Math.cos(a)*rr,py=Math.sin(a)*rr*.72;
  const tall=isl.landmark&&p===0;
  drawRockFormation(g,px,py,R*(.09+hs(sd,370+p)*.08),tall,sd+p*11);
 }
}

// Мусорный нанос (обломки, бочки, ориентир)
if(isl.bio==='trash'){
 const tCount=isl.tier==='major'?10:isl.tier==='tiny'?3:6;
 for(let p=0;p<tCount;p++){
  const a=hs(sd,450+p)*TAU,rr=R*(.1+hs(sd,460+p)*.58);
  const px=Math.cos(a)*rr,py=Math.sin(a)*rr*.72;
  drawTrashDebris(g,px,py,R*(.065+hs(sd,470+p)*.045),sd+p*13,isl.landmark&&p===0);
 }
}

g.restore()}
}
function tileDraw(tx,ty){
const x=tx*TS-TS/2,y=ty*TS-TS/2,ph=TS/4;
for(let i=0;i<4;i++){const h=hs(tx*4+i,ty*7+i*3);
g.fillStyle='hsl('+(26+h*8)+','+(42+h*10)+'%,'+(30+h*12)+'%)';g.fillRect(x,y+i*ph,TS,ph);
g.fillStyle='rgba(255,220,170,.14)';g.fillRect(x,y+i*ph,TS,1.5);
g.fillStyle='rgba(30,15,5,.55)';g.fillRect(x,y+i*ph+ph-1.3,TS,1.3)}
g.fillStyle='#3a3e42';
[[4,3],[TS-4,3],[4,TS-3],[TS-4,TS-3]].forEach(p=>{g.beginPath();g.arc(x+p[0],y+p[1],1.5,0,7);g.fill()});
g.strokeStyle='rgba(30,15,5,.6)';g.lineWidth=1;g.strokeRect(x+.5,y+.5,TS-1,TS-1)}
/* проекция: куда можно поставить предмет в руках, либо что разберёт киянка */
function hammerOverlay(arr){
const pu=.5+.5*Math.sin(tm*3.4),hv=hoverTile();
const sel=INV&&INV.isReady&&INV.selected?INV.selected():null;
const pk=sel&&(sel.k==='raft_kit'||sel.k==='anchor')?sel.k:null;
g.save();
if(pk){
const col=pk==='anchor'?'95,208,200':'255,196,107';
const seen=new Set();
arr.forEach(([a,b])=>[[1,0],[-1,0],[0,1],[0,-1]].forEach(d=>{
const tx=a+d[0],ty=b+d[1],k=tx+','+ty;
if(S.tiles.has(k)||seen.has(k))return;seen.add(k);
if(!inReach(tx,ty))return;
const x=tx*TS-TS/2,y=ty*TS-TS/2,on=hv&&hv.k===k;
g.fillStyle='rgba('+col+','+(on?.3:.12+pu*.08).toFixed(2)+')';
g.fillRect(x+2,y+2,TS-4,TS-4);
g.setLineDash(on?[]:[5,4]);g.lineWidth=on?2.2:1.6;
g.strokeStyle='rgba('+col+','+(on?.95:.7)+')';
g.strokeRect(x+2.5,y+2.5,TS-5,TS-5);g.setLineDash([])}));
}else if(holdsTool(ME.id,'hammer')&&!tear&&!ME.eaten&&!ME.dead){
for(const[a,b]of arr){
if(!inReach(a,b))continue;
const x=a*TS-TS/2,y=b*TS-TS/2,on=hv&&hv.k===a+','+b;
g.fillStyle='rgba(217,72,60,'+(on?.24:.10+pu*.06).toFixed(2)+')';
g.fillRect(x+2,y+2,TS-4,TS-4);
g.setLineDash(on?[]:[5,4]);g.lineWidth=on?2.2:1.4;
g.strokeStyle='rgba(255,138,122,'+(on?.95:.6)+')';
g.strokeRect(x+2.5,y+2.5,TS-5,TS-5);g.setLineDash([])}
}
g.restore()}
function raft(){
g.save();g.translate(sx(0),sy(0)+Math.sin(tm*1.6)*1.5);g.rotate(Math.sin(tm*1.1)*.012);
const arr=[...S.tiles].map(k=>k.split(',').map(Number));
arr.forEach(([a,b])=>{g.fillStyle='rgba(0,25,45,.38)';g.fillRect(a*TS-TS/2+4,b*TS-TS/2+7,TS,TS)});
arr.forEach(([a,b])=>tileDraw(a,b));
if(window.RaftAnchor&&RaftAnchor.drawOnRaft)RaftAnchor.drawOnRaft(g);
if(holdsTool(ME.id,'hammer')&&!tear&&!ME.eaten&&!ME.dead)hammerOverlay(arr);
else hammerOverlay(arr);
g.restore()}
function effectsUnder(){
for(const f of fx){
if(!f.ring)continue;
const x=sx(f.x),y=sy(f.y);
g.strokeStyle='rgba(255,255,255,'+(1-f.t/1.2)*.7+')';
g.lineWidth=2;
g.beginPath();
g.ellipse(x,y,4+f.t*18,2+f.t*9,0,0,TAU);
g.stroke();
}
}
function effects(){
for(const f of fx){
if(f.ring)continue;
const x=sx(f.x),y=sy(f.y);
g.globalAlpha=1-f.t/1.2;
g.font='600 13px system-ui';
g.textAlign='center';
g.fillStyle='rgba(0,20,40,.7)';
g.fillText(f.txt,x+1,y-f.t*40+1);
g.fillStyle='#fff';
g.fillText(f.txt,x,y-f.t*40);
g.globalAlpha=1;
}
}
function drawOverlay(){
const rx=(0-cam.x)*ZOOM+W/2,ry=(0-cam.y)*ZOOM+H/2,m=48,dR=Math.round(Math.hypot(ME.x,ME.y));
if(!ME.eaten&&!ME.dead&&(rx<m||rx>W-m||ry<m||ry>H-m)){
const cx=clamp(rx,m,W-m),cy=clamp(ry,m,H-m),an=Math.atan2(ry-cy,rx-cx),hot=dR>LOST_WARN;
g.save();g.translate(cx,cy);g.rotate(an);g.globalAlpha=.9;g.fillStyle=hot?'#ff8a7a':'#ffd76a';
g.beginPath();g.moveTo(15,0);g.lineTo(-8,-9);g.lineTo(-4,0);g.lineTo(-8,9);g.closePath();g.fill();g.restore();
g.save();g.globalAlpha=.9;g.font='600 11px system-ui';g.textAlign='center';
g.fillStyle=hot?'#ffd9d3':'#fff';g.fillText('🛶 плот '+dR+'м',cx,cy+22);g.restore()}
if(wReady())WORLD.drawWaypoint(g);
if(ME.eaten||ME.dead)return;
if(holdsTool(ME.id,'hammer')&&!tear){
const px=(ME.x-cam.x)*ZOOM+W/2,py=(ME.y-cam.y)*ZOOM+H/2;
g.save();g.setLineDash([7,9]);g.lineWidth=1.4;g.strokeStyle='rgba(255,196,107,.22)';
g.beginPath();g.arc(px,py,REACH*ZOOM,0,TAU);g.stroke();g.restore()}
if(hold){
const X=(hold.tx*TS-cam.x)*ZOOM+W/2,Y=(hold.ty*TS-cam.y)*ZOOM+H/2,R=Math.max(15,21*ZOOM);
const left=Math.max(0,1-hold.t/HOLD_DEL);
g.save();
g.fillStyle='rgba(6,24,38,.6)';g.beginPath();g.arc(X,Y,R+5,0,TAU);g.fill();
g.lineWidth=Math.max(3,5*ZOOM);g.lineCap='round';
g.strokeStyle='rgba(255,255,255,.2)';g.beginPath();g.arc(X,Y,R,0,TAU);g.stroke();
g.strokeStyle='#ff8a7a';g.beginPath();g.arc(X,Y,R,-Math.PI/2,-Math.PI/2+TAU*left);g.stroke();
g.fillStyle='#ffd9d3';g.font='700 '+Math.max(11,12*ZOOM)+'px system-ui';
g.textAlign='center';g.textBaseline='middle';
g.fillText(Math.ceil(HOLD_DEL-hold.t),X,Y);g.restore()}
if(tear){
const X=(ME.x-cam.x)*ZOOM+W/2,Y=(ME.y-cam.y)*ZOOM+H/2-44*ZOOM,R=Math.max(16,22*ZOOM),
u=clamp(tear.t/tear.dur,0,1);
g.save();
g.fillStyle='rgba(6,24,38,.66)';g.beginPath();g.arc(X,Y,R+6,0,TAU);g.fill();
g.lineWidth=Math.max(3,5*ZOOM);g.lineCap='round';
g.strokeStyle='rgba(255,255,255,.18)';g.beginPath();g.arc(X,Y,R,0,TAU);g.stroke();
const lg=g.createLinearGradient(X-R,Y-R,X+R,Y+R);
lg.addColorStop(0,'#5fd0c8');lg.addColorStop(1,'#ffc46b');
g.strokeStyle=lg;g.beginPath();g.arc(X,Y,R,-Math.PI/2,-Math.PI/2+TAU*u);g.stroke();
g.font='700 '+Math.max(12,14*ZOOM)+'px system-ui';g.textAlign='center';g.textBaseline='middle';
g.fillStyle='#eaf6fb';g.fillText('✂',X,Y);g.restore()}}
function drawPlayers(){
for(const p of allP().sort((a,b)=>a.y-b.y)){
if(p.eaten)continue;
if(PLR)PLR.draw(g,p,{x:sx(p.x),y:sy(p.y),t:tm,names:showNames,
name:p===ME?(ME.name||'Вы'):(p.name||'Друг'),icon:ICON,
grabbed:wReady()&&WORLD.isGrabbed&&WORLD.isGrabbed()===p.id})}}
function draw(){
if(!fin(W)||!fin(H)||W<2||H<2){rs();return}
const sh=shake>0?shake:0;
g.save();
g.translate(W/2+(Math.random()-.5)*sh,H/2+(Math.random()-.5)*sh);
g.scale(ZOOM,ZOOM);g.translate(-W/2,-H/2);
water();
try{if(wReady())WORLD.drawSea(g)}catch(e){}
drawIslands();
if(lReady()){LOOT.drawTrail(g);LOOT.drawFloating(g)}
raft();
if(lReady()){LOOT.drawDeck(g);LOOT.drawHooked(g)}
effectsUnder();
drawPlayers();
try{if(wReady())WORLD.drawTop(g)}catch(e){}
drawParts();
effects();
const v=g.createRadialGradient(W/2,H/2,Math.min(W,H)*.35,W/2,H/2,Math.max(W,H)*.75);
v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,15,30,.5)');
g.fillStyle=v;g.fillRect(-W,-H,W*3,H*3);
let dz=wReady()?WORLD.danger():0;const dR=Math.hypot(ME.x,ME.y);
if(!ME.eaten&&!ME.dead&&!solid(ME.x,ME.y)&&dR>LOST_WARN)dz=Math.max(dz,Math.min(.85,(dR-LOST_WARN)/600));
const cf=clamp((ME.cold||0)/100,0,1);if(cf>.5)dz=Math.max(dz,(cf-.5)*1.2);
if(ME.dead)dz=Math.max(dz,.32+.22*Math.sin(tm*3));
if(dz>.01){
const rg=g.createRadialGradient(W/2,H/2,Math.min(W,H)*.3,W/2,H/2,Math.max(W,H)*.72);
rg.addColorStop(0,'rgba(217,72,60,0)');rg.addColorStop(1,'rgba(217,72,60,'+(dz*.42).toFixed(3)+')');
g.fillStyle=rg;g.fillRect(-W,-H,W*3,H*3)}
if(cf>.35){g.fillStyle='rgba(140,205,240,'+((cf-.35)*.22).toFixed(3)+')';g.fillRect(-W,-H,W*3,H*3)}
g.restore();drawOverlay()}