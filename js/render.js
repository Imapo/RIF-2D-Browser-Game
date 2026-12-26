/* ============================================================
RIF · РЕНДЕР: океан, острова, точки интереса (POI), лут,
игроки, эффекты, оверлей и кольца прогресса разбора/разрыва.
Палитры островов берутся из реестра биомов (js/biomes/*).
Отрисовка плота и указателя на плот вынесены в raft.js.
============================================================ */
'use strict';
function water(){
if(window.RaftWater&&RaftWater.draw({cam:cam,travel:travel,driftY:(window.Raft&&Raft.driftY)?Raft.driftY():0,W:W,H:H,ZOOM:ZOOM,tm:tm,quality:quality,islands:islands,islR:(typeof islR==='function'?islR:null)})){g.clearRect(-W*2,-H*2,W*5,H*5);return;}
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
propQueue.push({y:isl.y+p.oy,draw:()=>{
g.save();g.translate(X,Y);
if(p.kind==='palm'){
const sway=Math.sin(tm*.9+p.idx)*0.22;
drawPalm(g,p.ox,p.oy,p.hgt,p.lean,p.fl,sway,p.seed,p.idx);
}else if(p.kind==='rock'){
drawRockFormation(g,p.ox,p.oy,p.r,p.tall,p.seed);
}else if(p.kind==='trash'){
drawTrashDebris(g,p.ox,p.oy,p.r,p.seed,p.landmark);
}
g.restore();
}});
}
}
if(propQueue&&Array.isArray(isl.poi)){
for(const poi of isl.poi){
propQueue.push({y:isl.y+poi.oy,draw:()=>{
g.save();g.translate(X+poi.ox,Y+poi.oy);
if(typeof poi.draw==='function')poi.draw(g,poi);else drawSpiderPoi(g,poi);
g.restore();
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

/* контур только там, где объект перекрыли объекты перед ним.
   Без getImageData: вызовы отрисовки дублируются белым в маски. */
const _occCv=document.createElement('canvas'),_occRing=document.createElement('canvas');
const _occMasks=[document.createElement('canvas'),document.createElement('canvas')];
let _occSaved=null,_occActive=[];
function occMaskInit(mask,box){
if(mask.width!==cv.width||mask.height!==cv.height){mask.width=cv.width;mask.height=cv.height}
const mg=mask.getContext('2d');
mg.setTransform(1,0,0,1,0,0);mg.clearRect(box.x,box.y,box.w,box.h);
return mg;
}
function occDupStart(){
if(_occSaved)return;_occSaved=[];
for(const name of ['drawImage','fill','stroke','fillRect']){
const orig=g[name].bind(g);_occSaved.push([name,g[name]]);
g[name]=(...a)=>{const r=orig(...a);
for(const mg of _occActive){try{mg.setTransform(g.getTransform());mg.globalAlpha=1;
mg.fillStyle='#fff';mg.strokeStyle='#fff';mg[name](...a)}catch(e){}}
return r}};
}
function occDupEnd(){if(_occSaved)for(const [n,f] of _occSaved)g[n]=f;_occSaved=null;_occActive=[]}
function occBoxAt(wx,wy,R){
const m=g.getTransform(),px=sx(wx)*m.a+m.e,py=sy(wy)*m.d+m.f;
const ratio=cv.width/Math.max(1,W),r=R*ratio;
const box={x:Math.max(0,Math.floor(px-r)),y:Math.max(0,Math.floor(py-r*1.5)),px,py,ratio};
box.w=Math.min(Math.ceil(r*2),cv.width-box.x);box.h=Math.min(Math.ceil(r*2.3),cv.height-box.y);
return box;
}
function drawOccludedOutline(box,mask,drawSil){
try{
const sil=_occCv;sil.width=box.w;sil.height=box.h;
const sg=sil.getContext('2d');
sg.setTransform(box.ratio*ZOOM,0,0,box.ratio*ZOOM,box.px-box.x,box.py-box.y);
drawSil(sg);
sg.setTransform(1,0,0,1,0,0);
sg.globalCompositeOperation='source-in';sg.fillStyle='#ffd60a';sg.fillRect(0,0,box.w,box.h);
const ring=_occRing;ring.width=box.w;ring.height=box.h;
const rg=ring.getContext('2d'),off=Math.max(1,Math.round(1.2*box.ratio*ZOOM));
for(let a=0;a<8;a++){const t=a/8*TAU;rg.drawImage(sil,Math.cos(t)*off,Math.sin(t)*off)}
rg.globalCompositeOperation='destination-out';rg.drawImage(sil,0,0);
rg.globalCompositeOperation='destination-in';
rg.shadowColor='rgba(255,255,255,1)';rg.shadowBlur=off*2.2;
rg.drawImage(mask,box.x,box.y,box.w,box.h,0,0,box.w,box.h);
rg.drawImage(mask,box.x,box.y,box.w,box.h,0,0,box.w,box.h);
g.save();g.setTransform(1,0,0,1,0,0);
g.shadowColor='rgba(255,214,10,.55)';g.shadowBlur=off*2;g.globalAlpha=.55;
g.drawImage(ring,box.x,box.y);
g.restore();
}catch(e){}}
function draw(){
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
window.RaftIslands.collectDepthItems(depthItems);
}
for(const p of allP()){
if(p.eaten)continue;
depthItems.push({y:p.y,me:p===ME,draw:()=>{
if(PLR)PLR.draw(g,p,{x:sx(p.x),y:sy(p.y),t:tm,names:showNames,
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
depthItems.push({y:isl.y+m.ly,draw:()=>def.draw(g,m,sx(isl.x+m.lx),sy(isl.y+m.ly))});
}
}
depthItems.sort((a,b)=>a.y-b.y);
const lootOcc=[];
if(lReady()&&LOOT.restItems&&ICON){
for(const it of LOOT.restItems()){
const X=sx(it.x),Y=sy(it.y);
if(X<-60||X>W+60||Y<-60||Y>H+60)continue;
lootOcc.push({it,box:occBoxAt(it.x,it.y,36)});
}
if(lootOcc.length){
const mg=occMaskInit(_occMasks[1],{x:0,y:0,w:cv.width,h:cv.height});
_occActive.push(mg);occDupStart();
}}
let meBox=null;
for(const it of depthItems){it.draw();
if(it.me&&PLR){meBox=occBoxAt(ME.x,ME.y,95);
_occActive.push(occMaskInit(_occMasks[0],meBox));occDupStart();}}
occDupEnd();
if(meBox)drawOccludedOutline(meBox,_occMasks[0],sg=>
PLR.draw(sg,ME,{x:0,y:0,t:tm,names:false,bars:false,deck:false,name:'',icon:ICON,grabbed:false}));
for(const {it,box} of lootOcc){
const r=14;
drawOccludedOutline(box,_occMasks[1],sg=>{sg.rotate(it.r||0);ICON(sg,it.k,r,it.w,true)});
}
try{if(wReady())WORLD.drawTop(g)}catch(e){}
drawParts();
effects();
const v=g.createRadialGradient(W/2,H/2,Math.min(W,H)*.35,W/2,H/2,Math.max(W,H)*.75);
v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,15,30,.5)');
g.fillStyle=v;g.fillRect(-W,-H,W*3,H*3);
let dz=wReady()?WORLD.danger():0;const dR=Math.hypot(ME.x,ME.y);
if(!ME.eaten&&!ME.dead&&!(typeof window.raftAt==='function'&&window.raftAt(ME.x,ME.y))&&!islandAt(ME.x,ME.y)&&dR>LOST_WARN)dz=Math.max(dz,Math.min(.85,(dR-LOST_WARN)/600));
const cf=clamp((ME.cold||0)/100,0,1);if(cf>.5)dz=Math.max(dz,(cf-.5)*1.2);
if(ME.dead)dz=Math.max(dz,.32+.22*Math.sin(tm*3));
if(dz>.01){
const rg=g.createRadialGradient(W/2,H/2,Math.min(W,H)*.3,W/2,H/2,Math.max(W,H)*.72);
rg.addColorStop(0,'rgba(217,72,60,0)');rg.addColorStop(1,'rgba(217,72,60,'+(dz*.42).toFixed(3)+')');
g.fillStyle=rg;g.fillRect(-W,-H,W*3,H*3)}
if(cf>.35){g.fillStyle='rgba(140,205,240,'+((cf-.35)*.22).toFixed(3)+')';g.fillRect(-W,-H,W*3,H*3)}
g.restore();drawOverlay()}