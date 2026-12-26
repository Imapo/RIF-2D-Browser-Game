/* ============================================================
RIF · РЕНДЕР: океан, острова, точки интереса (POI), лут,
игроки, эффекты, оверлей и кольца прогресса разбора/разрыва.
Палитры островов берутся из реестра биомов (js/biomes/*).
Отрисовка плота и указателя на плот вынесены в raft.js.
============================================================ */
'use strict';
function water(){
if(window.RaftWater&&(!window.RaftPerf||window.RaftPerf.water)&&RaftWater.draw({cam:cam,travel:travel,driftY:(window.Raft&&Raft.driftY)?Raft.driftY():0,W:W,H:H,ZOOM:ZOOM,tm:tm,quality:quality,islands:islands,islR:(typeof islR==='function'?islR:null)})){g.clearRect(-W*2,-H*2,W*5,H*5);return;}
const q=QP[quality]||QP.high,ox=cam.x+travel,wsx=wx=>wx-travel-cam.x+W/2;
// вода едет вместе с миром и поперёк: oy — камера в «водных» координатах
const dy=(window.Raft&&Raft.driftY)?Raft.driftY():0,oy=cam.y+dy,wsy=wy=>sy(wy-dy);
const gr=g.createLinearGradient(0,0,0,H);
gr.addColorStop(0,'#2f97ad');gr.addColorStop(.5,'#1a7899');gr.addColorStop(1,'#0d5478');
g.fillStyle=gr;g.fillRect(-W,-H,W*3,H*3);g.lineWidth=1.3;
const x0=Math.floor((ox-W/2)/q.wx)*q.wx-q.wx;
for(let wy=Math.floor((oy-H/2)/q.wy)*q.wy-q.wy;wy<oy+H/2+q.wy;wy+=q.wy){
g.beginPath();
for(let wx=x0;wx<=ox+W/2+q.wx;wx+=q.wx){
const yy=wy+Math.sin(wx*.018+wy*.03+tm*.9)*3+Math.sin(wx*.007-tm*.5+wy*.011)*4+Math.sin(wx*.05+tm*1.7)*.8;
const X=wsx(wx),Y=wsy(yy);wx===x0?g.moveTo(X,Y):g.lineTo(X,Y)}
g.strokeStyle='rgba(200,240,255,'+(.04+.06*Math.abs(Math.sin(wy*.13)))+')';g.stroke()}
if(q.glint){const G=q.G;
for(let gx=Math.floor((ox-W/2)/G);gx<=(ox+W/2)/G;gx++)
for(let gy=Math.floor((oy-H/2)/G);gy<=(oy+H/2)/G;gy++){
const h=hs(gx,gy),a=Math.sin(tm*2.2+h*20);if(a<.35)continue;
g.fillStyle='rgba(255,255,240,'+(a-.35)*.7*q.glint+')';
g.beginPath();g.ellipse(wsx(gx*G+h*G),wsy(gy*G+hs(gy,gx)*G),3+h*3,1+h,0,0,7);g.fill()}}
// клочки пены: по ним хорошо видно, куда идёт плот
const F=95;
g.fillStyle='rgba(215,245,255,.2)';
for(let fx0=Math.floor((ox-W/2)/F)-1;fx0<=(ox+W/2)/F;fx0++)
for(let fy0=Math.floor((oy-H/2)/F)-1;fy0<=(oy+H/2)/F;fy0++){
const h=hs(fx0+17,fy0-31);if(h<.45)continue;
const X=wsx((fx0+hs(fy0,fx0))*F),Y=wsy((fy0+h)*F);
g.fillRect(X,Y,5+h*7,1.6);g.fillRect(X+4,Y+4,3+h*3,1.2)}
}
const SUN_ANG=0.48;
function drawShadowBlob(g,x,y,rx,ry,ang){
g.save();
g.translate(x,y);
g.rotate(ang||0);
g.fillStyle='rgba(10,20,30,0.22)';
g.beginPath();
g.ellipse(0,0,rx,ry,0,0,TAU);
g.fill();
g.restore();
}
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
function drawPalmShadow(g,px,py,hgt,lean,fl,sway){
const sunX=Math.cos(SUN_ANG),sunY=Math.sin(SUN_ANG);
const cx1=px+lean+sway*4;
const shX=cx1+sunX*hgt*0.95;
const shY=py+sunY*hgt*0.62+5;
drawShadowBlob(g,shX,shY,fl*0.95,fl*0.36,SUN_ANG*0.65);
g.save();
g.strokeStyle='rgba(10,20,30,0.22)';
g.lineWidth=Math.max(4,hgt*0.075);
g.lineCap='round';
g.beginPath();
g.moveTo(px,py);
g.lineTo(shX,shY);
g.stroke();
g.restore();
}
function drawPalm(g,px,py,hgt,lean,fl,sway,sd,p){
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
const bx=ex*.62,by=ey*.62;
const sAng=ang+(b%2?.55:-.55);
g.strokeStyle=colA;g.lineWidth=2.2*sc;
g.beginPath();g.moveTo(bx,by);g.lineTo(bx+Math.cos(sAng)*h*.42,by+Math.sin(sAng)*h*.42);g.stroke();
}
g.restore();
}
function drawRockShadow(g,px,py,r,tall){
const sunX=Math.cos(SUN_ANG),sunY=Math.sin(SUN_ANG);
const h=r*(tall?1.35:.95);
drawShadowBlob(g,px+sunX*h*0.72,py+sunY*h*0.45+3,r*1.12,r*0.56,SUN_ANG*0.5);
}
function drawRockFormation(g,px,py,r,tall,seed){
g.save();
g.translate(px,py);
const h=r*(tall?1.35:.95);
g.fillStyle='#3c454d';g.strokeStyle='#1b2126';g.lineWidth=1.2;
g.beginPath();
g.moveTo(-r*.85,r*.25);g.lineTo(-r*.45,-h*.75);g.lineTo(r*.15,-h);
g.lineTo(r*.88,-r*.1);g.lineTo(r*.75,r*.35);
g.closePath();g.fill();g.stroke();
g.fillStyle='#8c99a3';
g.beginPath();
g.moveTo(-r*.85,r*.25);g.lineTo(-r*.45,-h*.75);g.lineTo(r*.15,-h);
g.lineTo(r*.05,r*.05);g.lineTo(-r*.35,r*.38);
g.closePath();g.fill();g.stroke();
g.strokeStyle='rgba(225,238,248,.35)';g.lineWidth=1;
g.beginPath();g.moveTo(-r*.42,-h*.7);g.lineTo(r*.12,-h*.95);g.stroke();
g.restore();
}
function drawTrashShadow(g,px,py,r,landmark){
const sunX=Math.cos(SUN_ANG),sunY=Math.sin(SUN_ANG);
const reach=r*(landmark?2.2:1.1);
drawShadowBlob(g,px+sunX*reach*0.7,py+sunY*reach*0.45+3,r*1.18,r*0.56,SUN_ANG*0.5);
}
function drawTrashDebris(g,px,py,r,seed,landmark){
g.save();g.translate(px,py);
const cg=g.createLinearGradient(-r,-r,r,r);
cg.addColorStop(0,'#7a4b32');cg.addColorStop(.5,'#573523');cg.addColorStop(1,'#341f14');
g.fillStyle=cg;g.strokeStyle='#1a100a';g.lineWidth=1.1;
g.beginPath();g.roundRect(-r*.7,-r*.55,r*1.4,r*1.1,3);g.fill();g.stroke();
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
function drawSpiderPoi(g,poi){
g.save();
drawShadowBlob(g,2,6,14,6.5,0);
if(poi.kind==='chest_web'){
g.fillStyle=poi.opened?'#4a3728':'#7c4d25';
g.strokeStyle='#1e1209';g.lineWidth=1.3;
g.beginPath();g.roundRect(-11,-7,22,14,3);g.fill();g.stroke();
if(!poi.opened){
g.fillStyle='#e5b84b';g.fillRect(-2.2,-1.5,4.4,4);
if((poi.webHp||0)>0){
g.strokeStyle='rgba(225,232,240,0.78)';g.lineWidth=1.2;
for(let a=0;a<6;a++){const an=a*TAU/6;g.beginPath();g.moveTo(0,0);g.lineTo(Math.cos(an)*20,Math.sin(an)*16);g.stroke()}
g.beginPath();g.arc(0,0,12,0,TAU);g.stroke();
}
}
}else if(poi.kind==='cocoon'){
const cg=g.createLinearGradient(-10,-12,10,12);
cg.addColorStop(0,poi.cleared?'#484252':'#e6e2ec');
cg.addColorStop(1,poi.cleared?'#272230':'#9a90a8');
g.fillStyle=cg;g.strokeStyle='#1b1322';g.lineWidth=1.3;
g.beginPath();g.ellipse(0,0,9.5,13,0.18,0,TAU);g.fill();g.stroke();
}else{
g.fillStyle='#24182e';g.strokeStyle='#100a16';g.lineWidth=1.4;
g.beginPath();g.ellipse(0,2,14,9,0,0,TAU);g.fill();g.stroke();
g.fillStyle='#0c0712';
g.beginPath();g.ellipse(0,3,8,5,0,0,TAU);g.fill();
}
g.restore();
}
function drawIslandGround(isl,propQueue){
const X=sx(isl.x),Y=sy(isl.y),R=isl.r;
if(X<-R*2.2-W*.6||X>W*1.6+R*2.2||Y<-R*2.2-H*.6||Y>H*1.6+R*2.2)return;
const B=window.RaftBiomes&&RaftBiomes.get(isl.bio);
g.save();g.translate(X,Y);
const lagoon=isl.bio==='lagoon3d';
g.fillStyle='rgba(4,34,54,.36)';
traceIslandPath(g,isl,1.04,10);g.fill();
if(!lagoon){const shoal=g.createRadialGradient(0,0,R*.65,0,0,R*1.28);
const sc=(B&&B.shoal)||['rgba(110,206,214,.24)','rgba(52,152,178,.11)','rgba(26,120,153,0)'];
shoal.addColorStop(0,sc[0]);
shoal.addColorStop(.72,sc[1]);
shoal.addColorStop(1,sc[2]);
g.fillStyle=shoal;
traceIslandPath(g,isl,1.26,12);g.fill();}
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
const pal=(B&&B.ground)||['#f5e4b8','#dec288','#b59457'];
g.fillStyle=shade(pal[2],-.14);
traceIslandPath(g,isl,1,5);g.fill();
const mg=g.createLinearGradient(-R*.4,-R*.9,R*.4,R*.9);
mg.addColorStop(0,pal[0]);mg.addColorStop(.55,pal[1]);mg.addColorStop(1,pal[2]);
g.fillStyle=mg;
traceIslandPath(g,isl,1,0);g.fill();
g.strokeStyle=isl.bio==='spider'?'rgba(130,44,64,.55)':'rgba(26,18,9,.48)';
g.lineWidth=2;g.stroke();
const props=typeof islandProps==='function'?islandProps(isl):[];
for(const p of props){
if(p.kind==='hill'){
g.save();g.translate(p.ox,p.oy);
const bg=g.createRadialGradient(-p.r*.3,-p.r*.3,p.r*.1,0,0,p.r);
if(isl.bio==='rock'){
bg.addColorStop(0,'rgba(220,232,240,.14)');bg.addColorStop(1,'rgba(45,52,58,.14)');
}else if(isl.bio==='trash'){
bg.addColorStop(0,'rgba(130,115,82,.16)');bg.addColorStop(1,'rgba(38,32,22,.22)');
}else if(isl.bio==='spider'){
bg.addColorStop(0,'rgba(110,72,135,.16)');bg.addColorStop(1,'rgba(20,12,28,.25)');
}else{
bg.addColorStop(0,'rgba(255,248,220,.16)');bg.addColorStop(1,'rgba(145,112,56,.14)');
}
g.fillStyle=bg;
g.beginPath();g.ellipse(0,0,p.r,p.r*0.7,0,0,TAU);g.fill();
g.restore();
}else if(p.kind==='coral'){
drawCoralCluster(g,p.ox,p.oy,p.sc,p.col[0],p.col[1],p.seed);
}else if(propQueue&&(p.kind==='palm'||p.kind==='rock'||p.kind==='trash')){
const wx=X+p.ox,wy=Y+p.oy;
const hw=p.kind==='palm'?Math.abs(p.lean)+p.fl*1.4+10:p.r*1.5;
const up=p.kind==='palm'?p.hgt+p.fl*1.2:p.kind==='rock'?p.r*1.5:p.r*(p.landmark?2.6:1);
const down=p.kind==='palm'?p.fl:p.r;
propQueue.push({y:isl.y+p.oy,box:{x0:wx-hw,x1:wx+hw,y0:wy-up,y1:wy+down},draw:(c=g)=>{
c.save();c.translate(X,Y);
if(p.kind==='palm'){
const sway=Math.sin(tm*.9+p.idx)*0.22;
drawPalm(c,p.ox,p.oy,p.hgt,p.lean,p.fl,sway,p.seed,p.idx);
}else if(p.kind==='rock'){
drawRockFormation(c,p.ox,p.oy,p.r,p.tall,p.seed);
}else if(p.kind==='trash'){
drawTrashDebris(c,p.ox,p.oy,p.r,p.seed,p.landmark);
}
c.restore();
}});
}
}
if(propQueue&&Array.isArray(isl.poi)){
for(const poi of isl.poi){
const wx=X+poi.ox,wy=Y+poi.oy;
propQueue.push({y:isl.y+poi.oy,box:{x0:wx-30,x1:wx+30,y0:wy-35,y1:wy+25},draw:(c=g)=>{
c.save();c.translate(X+poi.ox,Y+poi.oy);
if(typeof poi.draw==='function')poi.draw(c,poi);else drawSpiderPoi(c,poi);
c.restore();
}});
}
}
for(const p of props){
if(p.kind==='palm'){
const sway=Math.sin(tm*.9+p.idx)*0.22;
drawPalmShadow(g,p.ox,p.oy,p.hgt,p.lean,p.fl,sway);
}else if(p.kind==='rock'){
drawRockShadow(g,p.ox,p.oy,p.r,p.tall);
}else if(p.kind==='trash'){
drawTrashShadow(g,p.ox,p.oy,p.r,p.landmark);
}
}
g.restore()}
function drawIslands(){
for(const isl of islands)drawIslandGround(isl,null)}
function drawTowFoam(){
g.fillStyle='#dff2fb';
for(const q of window.towFoam||[]){
const age=tm-q.born;if(age<0||age>.8)continue;
g.globalAlpha=1-age/.8;g.beginPath();g.arc(sx(q.x+q.vx*age),sy(q.y+q.vy*age),q.sz,0,TAU);g.fill()}
g.globalAlpha=1}
function effectsUnder(under){
for(const f of fx){
const isUnder=f.under!==false;
if(!f.ring||isUnder!==under)continue;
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
if(window.Raft&&Raft.drawGuide)Raft.drawGuide();
if(wReady())WORLD.drawWaypoint(g);
if(ME.eaten||ME.dead)return;
const reach=window.REACH||(window.Raft&&window.Raft.REACH)||150;
const ts=window.TS||(window.Raft&&window.Raft.TS)||44;
if(holdsTool(ME.id,'hammer')&&!tear){
const px=(ME.x-cam.x)*ZOOM+W/2,py=(ME.y-cam.y)*ZOOM+H/2;
g.save();g.setLineDash([7,9]);g.lineWidth=1.4;g.strokeStyle='rgba(255,196,107,.22)';
g.beginPath();g.arc(px,py,reach*ZOOM,0,TAU);g.stroke();g.restore()}
if(hold){
const X=(hold.tx*ts-cam.x)*ZOOM+W/2,Y=(hold.ty*ts-cam.y)*ZOOM+H/2,R=Math.max(15,21*ZOOM);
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
window.RaftRenderDrawsMobs=true;
window.RaftRenderDrawsCanopy=true;

/* Контур только там, где объект перекрыт объектами перед ним.
   Перекрытие проверяется по габаритам (дёшево); маска и силуэт рисуются
   только для перекрытых объектов и только из тех, кто их перекрывает.
   Перекрывать могут элементы depthItems с полем box и draw(ctx). */
/* Объекты из других файлов (RaftIslands) рисуют в глобальный g и не знают габаритов.
   Габариты снимаем во время обычной отрисовки, а в маску перерисовываем,
   временно перенаправив все методы и свойства g в контекст маски. */
function occOwn(keys){const o={};
for(const k of keys){const d=Object.getOwnPropertyDescriptor(g,k);if(d)o[k]=d}
return o}
function occMeasureDraw(it){
let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
const add=(pts)=>{const m=g.getTransform(),v=_occView;
for(const [x,y] of pts){ // локальные → пиксели → координаты sx/sy
const U=(m.a*x+m.c*y+m.e-v.e)/v.a,V=(m.b*x+m.d*y+m.f-v.f)/v.d;
const p=g.lineWidth/2||0; // запас на толщину линии
if(U-p<x0)x0=U-p;if(U+p>x1)x1=U+p;if(V-p<y0)y0=V-p;if(V+p>y1)y1=V+p}};
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x,y+h],[x+w,y+h]];
const round=(x,y,rx,ry)=>rect(x-rx,y-ry,rx*2,ry*2);
const path=a=>typeof Path2D==='function'&&a[0]instanceof Path2D?[[-1e6,-1e6],[1e6,1e6]]:[];
const spy={moveTo:a=>[[a[0],a[1]]],lineTo:a=>[[a[0],a[1]]],
quadraticCurveTo:a=>[[a[0],a[1]],[a[2],a[3]]],
bezierCurveTo:a=>[[a[0],a[1]],[a[2],a[3]],[a[4],a[5]]],
arc:a=>round(a[0],a[1],a[2],a[2]),ellipse:a=>round(a[0],a[1],Math.max(a[2],a[3]),Math.max(a[2],a[3])),
rect:a=>rect(...a),strokeRect:a=>rect(...a),
fill:a=>path(a),stroke:a=>path(a),roundRect:a=>rect(a[0],a[1],a[2],a[3]),fillRect:a=>rect(...a),
drawImage:a=>a.length<5?rect(a[1],a[2],a[0].width,a[0].height):rect(...a.slice(-4))};
const names=Object.keys(spy),own=occOwn(names);
for(const n of names){const orig=g[n];g[n]=(...a)=>{add(spy[n](a));return orig.apply(g,a)}}
try{it.draw()}finally{for(const n of names)delete g[n];Object.defineProperties(g,own)}
// ничего не нарисовал (например, за экраном): значит, никого и не закрывает
it.occBounds=x0<=x1?{x0,y0,x1,y1}:null;
}
let _occView=null;
let _occProps=null,_occTo=null;
function occRedirect(to,fn){
if(!_occProps){_occProps={};
const proto=CanvasRenderingContext2D.prototype;
for(const k of Object.getOwnPropertyNames(proto)){
if(k==='constructor'||k==='canvas')continue;
const d=Object.getOwnPropertyDescriptor(proto,k);
if(typeof d.value==='function'){const f=d.value;_occProps[k]={configurable:true,writable:true,value:(...a)=>f.apply(_occTo,a)}}
else if(d.get)_occProps[k]={configurable:true,get:()=>_occTo[k],set:v=>{_occTo[k]=v}};
}}
_occTo=to;const own=occOwn(Object.keys(_occProps));
Object.defineProperties(g,_occProps);
try{fn()}finally{for(const k in _occProps)delete g[k];Object.defineProperties(g,own)}
}
/* кэш неподвижных объектов (деревья, камни): габариты и картинка для маски.
   Ключ — мировая y; если она не уникальна в кадре, объект не кэшируется. */
const OCC_TTL=30; // раз в сколько кадров обновлять кэш
const _occStatic=new Map();
function occMarkStatic(items){
if(_occStatic.size>300&&_occFrame%120===0)
for(const [k,e] of _occStatic)if(_occFrame-(e.used||0)>120)_occStatic.delete(k);
const seen=new Map();
for(const d of items){d.occKey=null;if(d.me||d.enemy)continue;
const prev=seen.get(d.y);
if(prev===undefined){seen.set(d.y,d);d.occKey=d.y}else if(prev)prev.occKey=null;}
}
// обычная отрисовка внешнего объекта; габариты берём из кэша, пока он свежий
function occDrawExternal(it){
let e=it.occKey==null?null:_occStatic.get(it.occKey);
const ox=sx(0),oy=sy(0);
if(e)e.used=_occFrame;
if(e&&e.b&&_occFrame-e.measured<OCC_TTL){it.draw();
it.occBounds={x0:e.b.x0+ox,x1:e.b.x1+ox,y0:e.b.y0+oy,y1:e.b.y1+oy};return}
occMeasureDraw(it);
if(it.occKey==null)return;
if(!it.occBounds){if(e)e.b=null;return}
if(!e){e={};_occStatic.set(it.occKey,e)}
const b=it.occBounds;
e.b={x0:b.x0-ox,x1:b.x1-ox,y0:b.y0-oy,y1:b.y1-oy};
e.used=_occFrame;e.measured=_occFrame-(_occSeq++%8); // чтобы не перемерять всё в один кадр
}
// рисует перекрывающий объект в маску: неподвижные — готовой картинкой
function occPaint(d,mg,m,q,bx,by){
const b=d.box||d.occBounds,s=m.a*q,pad=6;
const direct=()=>{mg.save();mg.setTransform(s,m.b*q,m.c*q,m.d*q,(m.e-bx)*q,(m.f-by)*q);
if(d.external)occRedirect(mg,()=>d.draw());else d.draw(mg);mg.restore()};
if(d.occKey==null||!isFinite(b.x0))return direct();
let e=_occStatic.get(d.occKey);
if(!e){e={};_occStatic.set(d.occKey,e)}
e.used=_occFrame;
const w=Math.ceil((b.x1-b.x0+pad*2)*s),h=Math.ceil((b.y1-b.y0+pad*2)*m.d*q);
if(w>2048||h>2048)return direct();
const X0=((b.x0-pad)*m.a+m.e)*q,Y0=((b.y0-pad)*m.d+m.f)*q;
if(!e.c||e.scale!==s||_occFrame-e.painted>=OCC_TTL){
const t=e.c||(e.c=occCanvas());
t.c.width=w;t.c.height=h;
t.x.setTransform(s,0,0,m.d*q,m.e*q-X0,m.f*q-Y0);
if(d.external)occRedirect(t.x,()=>d.draw());else d.draw(t.x);
e.scale=s;e.painted=_occFrame-(_occSeq++%8);
}
mg.drawImage(e.c.c,X0-bx*q,Y0-by*q);
}
function occCanvas(){const c=document.createElement('canvas');return{c,x:c.getContext('2d')}}
const _occMask=occCanvas(),_occSil=occCanvas();
// холст только растёт: переаллокация на каждый объект дорогая
function occPrep(o,w,h){
const c=o.c,x=o.x;
if(c.width<w||c.height<h){c.width=Math.max(c.width,w);c.height=Math.max(c.height,h)}
x.setTransform(1,0,0,1,0,0);x.globalAlpha=1;x.globalCompositeOperation='source-over';
x.clearRect(0,0,w+4,h+4);return x;
}
const OCC_RADIUS=220;  // лут и мобы обводятся только в этом радиусе от игрока (в единицах мира)
const OCC_FADE=80;     // ширина кольца у края радиуса, где обводка плавно проявляется
// 0 за радиусом, 1 вблизи, между ними плавный переход
const occFade=(x,y)=>{const t=Math.max(0,Math.min(1,(OCC_RADIUS-Math.hypot(x-ME.x,y-ME.y))/OCC_FADE));return t*t*(3-2*t)};
const OCC_RES=.5;      // разрешение расчёта: меньше — быстрее, но контур мягче
const OCC_EVERY=3;     // обрезку по перекрытию пересчитываем раз в N кадров
const OCC_RING_TTL=10; // форму контура игрока и мобов перестраиваем раз в N кадров
const _occSaved=new WeakMap(),_occLootRings=new Map();let _occFrame=0,_occSeq=0;
function occBlit(c,w,h,x,y,a=1){
g.save();g.setTransform(1,0,0,1,0,0);g.globalAlpha=.55*a;
g.drawImage(c,0,0,w,h,x,y,w/OCC_RES,h/OCC_RES);g.restore();
}
/* готовый контур объекта: строится редко, дальше только выводится через drawImage */
function occBuildRing(t,R,sX,sY,drawSil,color){
const ax=Math.ceil(R*sX),ay=Math.ceil(R*1.5*sY),w=ax*2+2,h=Math.ceil(R*2.3*sY)+2;
const sg=occPrep(_occSil,w,h),sil=_occSil.c;
sg.save();sg.setTransform(sX,0,0,sY,ax,ay);drawSil(sg);sg.restore();
sg.drawImage(sil,0,0,w,h,0,0,w,h);sg.drawImage(sil,0,0,w,h,0,0,w,h); // уплотняем полупрозрачное
sg.globalCompositeOperation='source-in';sg.fillStyle=color;sg.fillRect(0,0,w,h);
t.c.width=w;t.c.height=h;
const rg=t.x,off=Math.max(1,Math.round(1.2*sX));
for(const [dx,dy] of [[off,0],[-off,0],[0,off],[0,-off]])rg.drawImage(sil,0,0,w,h,dx,dy,w,h);
rg.globalCompositeOperation='destination-out';rg.drawImage(sil,0,0,w,h,0,0,w,h);
rg.globalCompositeOperation='source-over';
t.ax=ax;t.ay=ay;
}
/* items: отсортированный список, from: с какого индекса начинаются объекты «впереди» */
function occOutline(items,from,wx,wy,R,drawSil,color,key,alpha=1){
const X=sx(wx),Y=sy(wy),x0=X-R,x1=X+R,y0=Y-R*1.5,y1=Y+R*.8;
let front=null;
for(let i=from;i<items.length;i++){
const it=items[i],b=it.box||it.occBounds;
if(color==='#ff3b30'&&it.enemy)continue; // враги не закрывают друг друга
if(!b||b.x1<x0||b.x0>x1||b.y1<y0||b.y0>y1)continue;
(front||(front=[])).push(it);
}
if(!front){const o=_occSaved.get(key);if(o)o.w=0;return} // никто не закрывает
const m=g.getTransform(),px=X*m.a+m.e,py=Y*m.d+m.f;
if(x1*m.a+m.e<0||x0*m.a+m.e>cv.width||y1*m.d+m.f<0||y0*m.d+m.f>cv.height)return; // за экраном
_stat.hidden++;
let slot=_occSaved.get(key);
if(slot&&slot.w&&_occFrame-slot.frame<OCC_EVERY){occBlit(slot.out.c,slot.w,slot.h,px+slot.dx,py+slot.dy,alpha);return}
const q=OCC_RES,bx=Math.floor(x0*m.a+m.e),by=Math.floor(y0*m.d+m.f);
const w=Math.ceil((x1-x0)*m.a*q),h=Math.ceil((y1-y0)*m.d*q);
if(w<=0||h<=0)return;
try{
if(!slot){slot={ring:occCanvas(),out:occCanvas(),ringAt:-999,scale:0,w:0};_occSaved.set(key,slot)}
if(slot.scale!==m.a*q||_occFrame-slot.ringAt>=OCC_RING_TTL){
occBuildRing(slot.ring,R,m.a*q,m.d*q,drawSil,color);
slot.scale=m.a*q;slot.ringAt=_occFrame-(_occSeq++%3);
}
const mg=occPrep(_occMask,w,h);
for(const it of front)occPaint(it,mg,m,q,bx,by);
const og=occPrep(slot.out,w,h),r=slot.ring;
og.drawImage(r.c,(px-bx)*q-r.ax,(py-by)*q-r.ay);
og.globalCompositeOperation='destination-in';og.drawImage(_occMask.c,0,0,w,h,0,0,w,h);
occBlit(slot.out.c,w,h,bx,by,alpha);
slot.frame=slot.w?_occFrame:_occFrame-(_occSeq++%OCC_EVERY); // разносим пересчёты по кадрам
slot.w=w;slot.h=h;slot.dx=bx-px;slot.dy=by-py;
}catch(e){console.warn('outline',e)}
}
/* контур предмета общий для всех одинаковых предметов и строится один раз */
function occLootRing(it,sX,sY){
const rot=Math.round((it.r||0)*4)/4,k=it.k+'|'+it.w+'|'+rot+'|'+sX;
let t=_occLootRings.get(k);
if(!t){if(_occLootRings.size>150)_occLootRings.clear();
t=occCanvas();occBuildRing(t,24,sX,sY,sg=>{sg.rotate(rot);ICON(sg,it.k,14,it.w,true)},'#34d399');
_occLootRings.set(k,t)}
return t;
}
/* весь лут лежит под всеми depthItems, поэтому обводим его одним проходом */
const _loot={mask:occCanvas(),out:occCanvas(),frame:-9,w:0,h:0,dx:0,dy:0};
function occLoot(items){
const m=g.getTransform(),L=_loot,q=OCC_RES;
// привязка к миру, а не к экрану: картинка едет вместе с камерой
const ax=sx(0)*m.a+m.e,ay=sy(0)*m.d+m.f;
if(L.w&&_occFrame-L.frame<OCC_EVERY){_stat.hidden+=L.n;occBlit(L.out.c,L.w,L.h,ax+L.dx,ay+L.dy);return}
L.w=0;L.n=0;
const hit=[],front=new Set();
let ux0=Infinity,uy0=Infinity,ux1=-Infinity,uy1=-Infinity;
for(const it of LOOT.restItems()){
const alpha=occFade(it.x,it.y);
if(!alpha)continue;
const X=sx(it.x),Y=sy(it.y),x0=X-24,x1=X+24,y0=Y-36,y1=Y+20;
if(x1*m.a+m.e<0||x0*m.a+m.e>cv.width||y1*m.d+m.f<0||y0*m.d+m.f>cv.height)continue;
let covered=false;
for(const d of items){const b=d.box||d.occBounds;
if(!b||b.x1<x0||b.x0>x1||b.y1<y0||b.y0>y1)continue;
covered=true;front.add(d)}
if(!covered)continue;
hit.push({it,X,Y,alpha});
ux0=Math.min(ux0,x0);uy0=Math.min(uy0,y0);ux1=Math.max(ux1,x1);uy1=Math.max(uy1,y1);
}
if(!hit.length)return;
L.n=hit.length;_stat.hidden+=L.n;
const bx=Math.max(0,Math.floor(ux0*m.a+m.e)),by=Math.max(0,Math.floor(uy0*m.d+m.f));
const w=Math.ceil((Math.min(cv.width,ux1*m.a+m.e)-bx)*q),h=Math.ceil((Math.min(cv.height,uy1*m.d+m.f)-by)*q);
if(w<=0||h<=0)return;
try{
const rings=hit.map(o=>occLootRing(o.it,m.a*q,m.d*q));
const mg=occPrep(L.mask,w,h);
for(const d of items)if(front.has(d))occPaint(d,mg,m,q,bx,by);
const og=occPrep(L.out,w,h);
hit.forEach(({X,Y,alpha},i)=>{const r=rings[i];
og.globalAlpha=alpha;
og.drawImage(r.c,(X*m.a+m.e-bx)*q-r.ax,(Y*m.d+m.f-by)*q-r.ay)});
og.globalAlpha=1;
og.globalCompositeOperation='destination-in';og.drawImage(L.mask.c,0,0,w,h,0,0,w,h);
occBlit(L.out.c,w,h,bx,by);
L.frame=_occFrame;L.w=w;L.h=h;L.dx=bx-ax;L.dy=by-ay;
}catch(e){console.warn('outline loot',e)}
}
function drawOutlines(items){
_occFrame++;_stat.hidden=0;
const P=window.RaftPerf||{outlinePlayer:true,outlineEnemy:true,outlineLoot:true};
if(P.outlineLoot&&lReady()&&LOOT.restItems&&ICON)occLoot(items);
for(let i=0;i<items.length;i++){
const d=items[i];
if(d.me&&P.outlinePlayer&&PLR)
occOutline(items,i+1,ME.x,ME.y,60,sg=>
PLR.draw(sg,ME,{x:0,y:0,t:tm,names:false,bars:false,deck:false,name:'',icon:ICON,grabbed:false}),'#ffd60a',ME);
else if(d.enemy&&P.outlineEnemy){const e=d.enemy,alpha=occFade(e.x,e.y);
if(!alpha)continue;
occOutline(items,i+1,e.x,e.y,55,sg=>{
const of=sg.fill;
sg.fill=(...a)=>{const fs=String(sg.fillStyle); // тени в силуэт не берём
if(fs.startsWith('rgba(0')||fs.startsWith('rgba(16')||fs.startsWith('rgba(20'))return;
return of.apply(sg,a)};
try{e.def.draw(sg,e.m,0,0)}finally{sg.fill=of}
},'#ff3b30',e.m,alpha);}
}
}
/* счётчики кадров: обновляются 2 раза в секунду */
const _stat={hidden:0,el:null,from:0,n:0,sum:0,max:0};
function P_on(){const P=window.RaftPerf;return !P||P.outlinePlayer||P.outlineEnemy||P.outlineLoot}
function statFrame(t0){
const now=performance.now(),ms=now-t0,s=_stat;
if(!s.from)s.from=t0;
s.n++;s.sum+=ms;if(ms>s.max)s.max=ms;
const span=now-s.from;
if(span<500)return;
if(s.el)s.el.textContent=span>2000?'измеряю…': // после паузы вкладки цифры неверны
'Обводок в работе: '+(P_on()?s.hidden:0)+'\nFPS: '+Math.round(s.n*1000/span)+
'\nОтрисовка: '+(s.sum/s.n).toFixed(1)+' мс (пик '+s.max.toFixed(1)+')'+
'\nПоток занят отрисовкой: '+Math.min(100,Math.round(s.sum/span*100))+'%';
s.from=now;s.n=0;s.sum=0;s.max=0;
}

const _vigCache={};
function vignetteImg(key,inner,outer,c0,c1){
const k=key+'_'+W+'x'+H;let c=_vigCache[k];
if(c)return c;
c=document.createElement('canvas');c.width=Math.max(2,W);c.height=Math.max(2,H);
const cg=c.getContext('2d');
const gr=cg.createRadialGradient(W/2,H/2,Math.min(W,H)*inner,W/2,H/2,Math.max(W,H)*outer);
gr.addColorStop(0,c0);gr.addColorStop(1,c1);
cg.fillStyle=gr;cg.fillRect(0,0,W,H);
for(const old in _vigCache)if(old.startsWith(key+'_'))delete _vigCache[old];
_vigCache[k]=c;return c;
}
function draw(){
const t0=performance.now();
if(!fin(W)||!fin(H)||W<2||H<2){rs();return}
const sh=shake>0?shake:0;
g.save();
g.translate(W/2+(Math.random()-.5)*sh,H/2+(Math.random()-.5)*sh);
g.scale(ZOOM,ZOOM);g.translate(-W/2,-H/2);
water();
try{if(wReady())WORLD.drawSea(g)}catch(e){}
const propQueue=[];
for(const isl of islands)drawIslandGround(isl,propQueue);
if(lReady()){LOOT.drawTrail(g);LOOT.drawFloating(g)}
drawTowFoam();effectsUnder(true); // пена и круги весла — под плотом
if(PLR&&PLR.drawTrail){
for(const p of allP()){
if(p.eaten||!p.trail||!p.trail.length)continue;
g.save();
g.translate(sx(p.x),sy(p.y));
PLR.drawTrail(g,p);
g.restore();
}
}
if(window.raft)window.raft();
if(lReady()){LOOT.drawDeck(g);LOOT.drawHooked(g)}
effectsUnder(false);
const depthItems=[...propQueue];
if(window.RaftIslands&&typeof window.RaftIslands.collectDepthItems==='function'){
const own=depthItems.length;
window.RaftIslands.collectDepthItems(depthItems);
for(let i=own;i<depthItems.length;i++)depthItems[i].external=true;
}
for(const p of allP()){
if(p.eaten)continue;
const X=sx(p.x),Y=sy(p.y);
depthItems.push({y:p.y,me:p===ME,box:{x0:X-45,x1:X+45,y0:Y-90,y1:Y+25},draw:(c=g)=>{
if(PLR)PLR.draw(c,p,{x:sx(p.x),y:sy(p.y),t:tm,names:showNames,
name:p===ME?(ME.name||'Вы'):(p.name||'Друг'),icon:ICON,
grabbed:wReady()&&WORLD.isGrabbed&&WORLD.isGrabbed()===p.id});
}});
}
// мобы островов: поверх лежащего лута, по глубине вместе с игроками
const ES=window.EnemySystem;
if(ES&&Array.isArray(ES.mobs)){
const byId=new Map(islands.map(i=>[String(i.id),i]));
for(const m of ES.mobs){
const isl=m&&!m.dead&&!m._predDead&&byId.get(String(m.islandId));
const def=isl&&ES.types&&ES.types[m.type];
if(!def||typeof def.draw!=='function')continue;
const X=sx(isl.x+m.lx),Y=sy(isl.y+m.ly);
depthItems.push({y:isl.y+m.ly,enemy:{m,def,x:isl.x+m.lx,y:isl.y+m.ly},box:{x0:X-50,x1:X+50,y0:Y-70,y1:Y+30},draw:(c=g)=>def.draw(c,m,X,Y)});
}
}
depthItems.sort((a,b)=>a.y-b.y);
const P=window.RaftPerf,occOn=!P||P.outlinePlayer||P.outlineEnemy||P.outlineLoot;
_occView=g.getTransform();
if(occOn)occMarkStatic(depthItems);
for(const it of depthItems){if(occOn&&it.external)occDrawExternal(it);else it.draw()}
if(occOn)drawOutlines(depthItems);
try{if(wReady())WORLD.drawTop(g)}catch(e){}
drawParts();
effects();
let dz=wReady()?WORLD.danger():0;const dR=Math.hypot(ME.x,ME.y);
if(!ME.eaten&&!ME.dead&&!(typeof window.raftAt==='function'&&window.raftAt(ME.x,ME.y))&&!islandAt(ME.x,ME.y)&&dR>LOST_WARN)dz=Math.max(dz,Math.min(.85,(dR-LOST_WARN)/600));
const cf=clamp((ME.cold||0)/100,0,1);if(cf>.5)dz=Math.max(dz,(cf-.5)*1.2);
if(ME.dead)dz=Math.max(dz,.32+.22*Math.sin(tm*3));
g.restore();
g.drawImage(vignetteImg('dark',.35,.75,'rgba(0,0,0,0)','rgba(0,15,30,.5)'),0,0,W,H);
if(dz>.01){g.save();g.globalAlpha=Math.min(1,dz);
g.drawImage(vignetteImg('danger',.3,.72,'rgba(217,72,60,0)','rgba(217,72,60,.42)'),0,0,W,H);
g.restore()}
if(cf>.35){g.fillStyle='rgba(140,205,240,'+((cf-.35)*.22).toFixed(3)+')';g.fillRect(0,0,W,H)}
drawOverlay();statFrame(t0)}

/* панель производительности: шейдер воды и обводки, для поиска тормозов */
(function(){
const KEY='rif_perf_toggles';
let st={water:true,outlinePlayer:true,outlineEnemy:true,outlineLoot:true};
try{Object.assign(st,JSON.parse(localStorage.getItem(KEY)||'{}'))}catch(e){}
window.RaftPerf=st;
function save(){try{localStorage.setItem(KEY,JSON.stringify(st))}catch(e){}}
function build(){
if(document.getElementById('rifPerfPanel')||!document.body)return;
const d=document.createElement('div');d.id='rifPerfPanel';
d.style.cssText='position:fixed;right:10px;top:64px;z-index:9999;background:rgba(10,25,38,.72);'+
'backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.18);border-radius:12px;'+
'padding:8px 10px;color:#eaf6fb;font:12px system-ui;display:flex;flex-direction:column;gap:5px';
const title=document.createElement('div');title.textContent='⚙ Производительность';
title.style.cssText='font-weight:700;cursor:pointer;user-select:none';
const body=document.createElement('div');body.style.cssText='display:flex;flex-direction:column;gap:5px';
title.onclick=()=>{body.style.display=body.style.display==='none'?'flex':'none'};
d.appendChild(title);d.appendChild(body);
[['water','Шейдер воды'],['outlinePlayer','Обводка игрока'],
 ['outlineEnemy','Обводка врагов'],['outlineLoot','Обводка лута']].forEach(([k,label])=>{
const row=document.createElement('label');
row.style.cssText='display:flex;gap:7px;align-items:center;cursor:pointer';
const cb=document.createElement('input');cb.type='checkbox';cb.checked=!!st[k];
cb.onchange=()=>{st[k]=cb.checked;save()};
row.appendChild(cb);row.appendChild(document.createTextNode(label));
body.appendChild(row)});
const info=document.createElement('div');
info.style.cssText='white-space:pre;font-variant-numeric:tabular-nums;border-top:1px solid rgba(255,255,255,.18);padding-top:5px';
info.textContent='измеряю…';_stat.el=info;body.appendChild(info);
document.body.appendChild(d);
}
if(document.body)build();else addEventListener('DOMContentLoaded',build);
})();