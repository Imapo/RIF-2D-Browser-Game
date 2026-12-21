'use strict';
/* ============================================================
RIF · СТАНДАРТНЫЙ НАБОР РАСТЕНИЙ И КАМНЕЙ
Всё, что раньше рисовал core.js (drawBase/drawTop/shadowSpec/
topBox/коллизия скал), зарегистрировано здесь как обычные kind'ы.
Биомы могут переопределять любой kind локально (props:{...}).
============================================================ */
(function(){
const R=window.RaftBiomes;
if(!R){console.error('[RIF] props.js: сначала подключите registry.js');return}
const{hs,clamp,shade,TAU,LIGHT,utils}=R;
const{jitterPoly,lichen,cracks,stoneGrad,softEllipse}=utils;
const C=()=>R.ctx();
const swayOf=p=>C().reduceMotion?0:Math.sin((C().tm||0)*1.05+(p.sway||0))*.05;
const TALL=new Set(['crag','spire','column','idol','ice']);
const SPR=new Map();
const CLIFF=[
[[-100,0],[-92,110],[-70,172],[-15,180],[45,176],[80,160],[94,80],[100,0]],
[[-100,0],[-70,70],[-42,96],[-8,190],[22,128],[48,112],[76,52],[100,0]],
[[-100,0],[-78,120],[-48,184],[-18,92],[10,104],[46,150],[82,96],[100,0]],
[[-100,0],[-90,66],[-58,116],[-8,138],[44,122],[84,76],[100,0]],
[[-90,0],[-54,62],[-28,124],[30,192],[46,178],[44,110],[68,54],[100,0]]
];
function cliffSprite(bio,shape,v,F){
const key='cl'+bio+shape+v;let cn=SPR.get(key);if(cn)return cn;
cn=document.createElement('canvas');cn.width=cn.height=256;
const c=cn.getContext('2d');
const pts=CLIFF[shape].map(([x,y],i)=>y?[128+x+(hs(v+shape,i)-.5)*18,220-y+(hs(v+shape,i+9)-.5)*16]:[128+x,220]);
const path=()=>{c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.quadraticCurveTo(128,252,pts[0][0],220);c.closePath()};
path();c.fillStyle=F.stone;c.fill();
c.save();path();c.clip();
const top=pts.reduce((a,b)=>b[1]<a[1]?b:a),mid=128+(hs(v,shape)-.5)*40;
c.fillStyle=shade(F.stone,-.25);c.beginPath();c.moveTo(top[0],top[1]);c.lineTo(mid+18,150);c.lineTo(mid,256);c.lineTo(256,256);c.lineTo(256,0);c.fill();
c.fillStyle=shade(F.stone,.2);c.beginPath();c.moveTo(top[0],top[1]);c.lineTo(top[0]-46,top[1]+52);c.lineTo(mid-30,128);c.lineTo(mid+6,110);c.fill();
c.strokeStyle='rgba(20,26,24,.35)';c.lineWidth=2.5;
for(let i=0;i<6;i++){let x=50+hs(v+i,shape+3)*156,y=60+hs(v+i,shape+5)*120;
c.beginPath();c.moveTo(x,y);for(let j=0;j<3;j++){x+=(hs(i,j+v)-.5)*26;y+=14+hs(j,i)*14;c.lineTo(x,y)}c.stroke();}
c.fillStyle=F.leaf;c.globalAlpha=.85;
for(let i=1;i<pts.length-1;i++)if(hs(v+i,shape)>.4){c.beginPath();c.ellipse(pts[i][0],pts[i][1]+6,22+hs(i,v)*16,9,0,0,TAU);c.fill()}
for(let i=0;i<5;i++){c.beginPath();c.ellipse(40+i*44,226+hs(i,v)*8,20+hs(v,i)*16,11,0,0,TAU);c.fill()}
c.restore();
path();c.strokeStyle=shade(F.stone,-.45);c.lineWidth=3;c.stroke();
SPR.set(key,cn);return cn;
}
function decoSprite(kind,v){
const key='dc'+kind+v;let cn=SPR.get(key);if(cn)return cn;
cn=document.createElement('canvas');cn.width=cn.height=256;
const c=cn.getContext('2d');
const poly=(col,pts)=>{c.fillStyle=col;c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fill()};
if(kind==='ice'){
const t=30+v*14;
poly('#7fc4e0',[[40,220],[66,90],[128+v*12,t],[196,100],[216,220]]);
poly('#b9e6f5',[[40,220],[66,90],[128+v*12,t],[116,220]]);
poly('#eefbff',[[76,110],[128+v*12,t+10],[100,180]]);
}else if(kind==='column'){
const t=v?50+v*16:30;
poly('#8f8a74',[[52,220],[64,t+20],[104,t],[140,t+26],[192,t+8],[204,220]]);
poly('#bcb69b',[[52,220],[64,t+20],[104,t],[108,220]]);
c.fillStyle='#77725e';for(let x=88;x<190;x+=32)c.fillRect(x,t+34,7,180-t);
poly('#a8a38c',[[34,232],[40,204],[216,204],[222,232]]);
poly('#3f8a3a',[[64,t+24],[104,t],[120,t+30],[96,t+70],[88,t+34]]);
}else{
poly('#8f8a74',[[44,226],[52,70],[84,34],[172,34],[204,70],[212,226]]);
poly('#bcb69b',[[44,226],[52,70],[84,34],[112,34],[100,226]]);
poly('#4a4638',[[70,88],[114,96],[108,116],[76,110]]);poly('#4a4638',[[186,88],[142,96],[148,116],[180,110]]);
poly('#a8a38c',[[118,96],[140,96],[152,158],[106,158]]);
poly('#4a4638',[[84,178],[172,178],[160,196],[96,196]]);
poly('#3f8a3a',[[52,70],[84,34],[150,34],[120,56],[74,62],[64,120]]);
}
SPR.set(key,cn);return cn;
}
function drawCliff(g,p,X,Y,F,bioId){
const bio=bioId||(R.all().find(b=>b.palette===F)||{}).id||'rock';
const w=256*p.r/100,h=256*p.h/190,v=(p.seed|0)%3;
const img=p.kind==='crag'||p.kind==='spire'?cliffSprite(bio,p.shape|0,v,F):decoSprite(p.kind,v);
g.drawImage(img,X-w/2,Y-h*220/256,w,h);
}
function drawFlat(g,p,X,Y){
const r=p.r,tm=C().tm||0;
const oval=(col,dx,dy,k)=>{g.fillStyle=col;g.beginPath();g.ellipse(X+dx,Y+dy,r*k,r*k*.6,0,0,TAU);g.fill()};
if(p.kind==='lava'){
oval('#1d1618',0,0,1.15);oval('#c8381a',0,0,.95);oval('#ff7a1f',-r*.08,0,.68);
oval('#ffc94a',r*.15*Math.sin(tm+p.seed),0,.28);
}else if(p.kind==='pool'){
oval('#4a4a2c',0,0,1.12);oval('#3d6458',0,0,1);oval('#5f8a78',-r*.2,-r*.08,.5);
oval('#8fbf4a',r*.35,r*.12,.16);oval('#8fbf4a',-r*.3,r*.22,.12);
}else if(p.kind==='drift'){
oval('rgba(150,185,210,.55)',r*.12,r*.1,1);oval('#f7fbfd',0,0,.92);
}else{
oval('#8f8a70',0,0,1.3);oval('#b5ae8e',0,-3,1.22);
g.strokeStyle='rgba(70,66,50,.4)';g.lineWidth=2;
for(const k of[.45,.85]){g.beginPath();g.ellipse(X,Y-3,r*k,r*k*.6,0,0,TAU);g.stroke()}
}
}
/* ---------- камни ---------- */
function drawRock(g,p,X,Y,F){
const sd=p.seed,h=p.h||p.r*.7;
switch(p.kind){
case 'slab':{
const w=p.w,tilt=p.tilt||0;
g.save();g.translate(X,Y);g.rotate(tilt);
g.fillStyle=shade(F.stone2,-.44);
g.beginPath();g.moveTo(-w*.5,0);g.lineTo(w*.5,-h*.2);g.lineTo(w*.46,h*.5);g.lineTo(-w*.46,h*.62);g.closePath();g.fill();
g.fillStyle=stoneGrad(g,0,-h*.3,w*.5,h,F,p.tone);
g.beginPath();g.moveTo(-w*.5,-h*.5);g.lineTo(w*.5,-h*.8);g.lineTo(w*.5,-h*.2);g.lineTo(-w*.5,0);g.closePath();g.fill();
g.strokeStyle='rgba(16,20,18,.5)';g.lineWidth=.8;g.stroke();
g.strokeStyle='rgba(232,240,246,.22)';g.lineWidth=.7;
g.beginPath();g.moveTo(-w*.4,-h*.46);g.lineTo(w*.4,-h*.72);g.stroke();
lichen(g,0,-h*.2,w*.4,h*.5,sd,3);
g.restore();return;
}
case 'flatRock':{
const w=p.w;
g.save();g.translate(X,Y);g.rotate((p.ang||0)*.2);
g.fillStyle=shade(F.stone2,-.40);
jitterPoly(g,0,h*.30,w*.52,h*.42,sd+5,9,.22);g.fill();
g.fillStyle=stoneGrad(g,0,-h*.2,w*.5,h,F,p.tone);
jitterPoly(g,0,-h*.16,w*.5,h*.40,sd,9,.22);g.fill();
g.strokeStyle='rgba(16,20,18,.48)';g.lineWidth=.8;g.stroke();
cracks(g,0,-h*.1,w*.45,h*.5,sd,3);
lichen(g,0,-h*.2,w*.4,h*.4,sd+9,4);
g.restore();return;
}
case 'spire':case 'monolith':{
const w=p.w,lean=p.lean||0,mono=p.kind==='monolith';
g.save();g.translate(X,Y);
g.fillStyle=shade(F.stone2,-.46);
g.beginPath();g.moveTo(-w*.5,2);g.lineTo(w*.5,2);
g.lineTo(w*.34+lean*h,-h);g.lineTo(-w*.2+lean*h,-h*.94);g.closePath();g.fill();
const gr=g.createLinearGradient(-w*.5,0,w*.5,-h);
gr.addColorStop(0,shade(F.stone,-.24));gr.addColorStop(.5,F.stone);gr.addColorStop(1,shade(F.stone,.30));
g.fillStyle=gr;
g.beginPath();g.moveTo(-w*.46,0);g.lineTo(w*.16,0);
g.lineTo(w*.3+lean*h,-h);g.lineTo(-w*.18+lean*h,-h*.96);g.closePath();g.fill();
g.strokeStyle='rgba(14,18,16,.55)';g.lineWidth=.8;g.stroke();
if(mono){
g.fillStyle='rgba(236,244,250,.18)';
g.beginPath();g.moveTo(-w*.18+lean*h,-h*.96);g.lineTo(w*.3+lean*h,-h);g.lineTo(w*.22+lean*h,-h*.86);g.lineTo(-w*.12+lean*h,-h*.82);g.closePath();g.fill();
}
g.strokeStyle='rgba(20,24,22,.36)';g.lineWidth=.6;
for(let i=1;i<4;i++){const yy=-h*i/4;
g.beginPath();g.moveTo(-w*.4+lean*(-yy),yy);g.lineTo(w*.2+lean*(-yy),yy-h*.03);g.stroke();}
lichen(g,0,-h*.15,w*.5,h*.3,sd,3);
g.restore();return;
}
case 'crag':{
const r=p.r,n=p.peaks||4;
g.fillStyle=shade(F.stone2,-.42);
g.beginPath();g.ellipse(X,Y+h*.16,r*1.05,h*.24,0,0,TAU);g.fill();
for(let i=0;i<n;i++){
const f=(i/(n-1)-.5)*2,bx=X+f*r*.62;
const ph=h*(.55+hs(sd,i+7)*.55),pw=r*(.34+hs(sd,i+13)*.22);
g.fillStyle=shade(F.stone2,-.30);
g.beginPath();g.moveTo(bx-pw,Y+2);g.lineTo(bx+pw,Y+2);g.lineTo(bx+pw*.22,Y-ph);g.closePath();g.fill();
g.fillStyle=stoneGrad(g,bx,Y-ph*.5,pw,ph,F,hs(sd,i+21));
g.beginPath();g.moveTo(bx-pw*.92,Y);g.lineTo(bx+pw*.18,Y);g.lineTo(bx+pw*.2,Y-ph);g.closePath();g.fill();
g.strokeStyle='rgba(14,18,16,.5)';g.lineWidth=.7;g.stroke();
}
lichen(g,X,Y-h*.2,r,h*.4,sd,4);
return;
}
case 'cairn':{
const n=p.n||4;let yy=Y;
for(let i=0;i<n;i++){
const t=i/(n-1||1),rr=p.r*(1-t*.52),rh=rr*.62;
yy-=rh*.92;
const ox=(hs(sd,i+9)-.5)*p.r*.28;
g.fillStyle=shade(F.stone2,-.36);
g.beginPath();g.ellipse(X+ox,yy+rh*.42,rr*1.02,rh*.5,0,0,TAU);g.fill();
g.fillStyle=stoneGrad(g,X+ox,yy,rr,rh,F,hs(sd,i+17));
jitterPoly(g,X+ox,yy,rr,rh,sd+i*7,7,.20);g.fill();
g.strokeStyle='rgba(14,18,16,.5)';g.lineWidth=.7;g.stroke();
g.fillStyle='rgba(236,244,250,.16)';
g.beginPath();g.ellipse(X+ox-rr*.28,yy-rh*.34,rr*.34,rh*.2,-.3,0,TAU);g.fill();
}
lichen(g,X,Y-h*.4,p.r,h*.4,sd,3);
return;
}
case 'arch':{
const r=p.r,legW=r*.30;
g.save();g.translate(X,Y);g.rotate((p.ang||0)*.18);
g.fillStyle=shade(F.stone2,-.40);
g.beginPath();g.roundRect(-r-legW*.2,-h,legW*1.15,h+2,3);g.fill();
g.beginPath();g.roundRect(r-legW*.95,-h,legW*1.15,h+2,3);g.fill();
g.fillStyle=stoneGrad(g,0,-h*.5,r,h,F,p.tone);
g.beginPath();g.roundRect(-r-legW*.3,-h,legW,h,3);g.fill();
g.beginPath();g.roundRect(r-legW*.7,-h,legW,h,3);g.fill();
g.beginPath();g.moveTo(-r-legW*.3,-h*.86);
g.quadraticCurveTo(0,-h*1.32,r+legW*.3,-h*.86);
g.lineTo(r+legW*.3,-h*.62);
g.quadraticCurveTo(0,-h*1.02,-r-legW*.3,-h*.62);
g.closePath();g.fill();
g.strokeStyle='rgba(14,18,16,.52)';g.lineWidth=.8;g.stroke();
g.strokeStyle='rgba(236,244,250,.2)';g.lineWidth=.7;
g.beginPath();g.moveTo(-r*.8,-h*.94);g.quadraticCurveTo(0,-h*1.24,r*.8,-h*.94);g.stroke();
lichen(g,0,-h*.6,r,h*.4,sd,4);
g.restore();return;
}
case 'cluster':{
const n=p.n||4;
for(let i=0;i<n;i++){
const a=hs(sd,i+11)*TAU,d=p.r*(.3+hs(sd,i+23)*.8);
const rr=p.r*(.42+hs(sd,i+37)*.42),hh=rr*(.6+hs(sd,i+51)*.4);
const cx=X+Math.cos(a)*d,cy=Y+Math.sin(a)*d*.6;
jitterPoly(g,cx,cy,rr,hh,sd+i*7,6,.24);
g.fillStyle=stoneGrad(g,cx,cy,rr,hh,F,hs(sd,i+67));g.fill();
g.strokeStyle='rgba(16,20,18,.45)';g.lineWidth=.6;g.stroke();
g.fillStyle='rgba(236,244,250,.14)';
g.beginPath();g.ellipse(cx-rr*.26,cy-hh*.32,rr*.3,hh*.18,-.3,0,TAU);g.fill();
}
lichen(g,X,Y,p.r*1.2,p.h,sd,3);
return;
}
case 'pebbles':{
const n=p.n||10;
for(let i=0;i<n;i++){
const a=hs(sd,i+5)*TAU,d=p.r*hs(sd,i+15);
const rr=p.r*(.12+hs(sd,i+25)*.16);
const cx=X+Math.cos(a)*d,cy=Y+Math.sin(a)*d*.6;
g.fillStyle=stoneGrad(g,cx,cy,rr,rr*.7,F,hs(sd,i+35));
jitterPoly(g,cx,cy,rr,rr*.7,sd+i*3,6,.3);g.fill();
g.strokeStyle='rgba(16,20,18,.35)';g.lineWidth=.5;g.stroke();
}
return;
}
case 'splitRock':{
const r=p.r,gap=p.gap||.2,ang=p.ang||0;
g.save();g.translate(X,Y);g.rotate(ang*.12);
for(const s of[-1,1]){
g.save();g.translate(s*r*gap*.5,0);
jitterPoly(g,0,-h*.18,r*(1-gap*.4),h*.82,sd+(s>0?9:0),8,.22);
g.fillStyle=stoneGrad(g,0,-h*.3,r,h,F,p.tone+(s>0?.1:-.1));g.fill();
g.strokeStyle='rgba(14,18,16,.55)';g.lineWidth=.9;g.stroke();
g.restore();
}
g.strokeStyle='rgba(10,12,10,.6)';g.lineWidth=Math.max(1.4,r*gap*.5);
g.beginPath();g.moveTo(0,-h*.9);g.lineTo(r*.06,h*.4);g.stroke();
cracks(g,0,-h*.2,r,h,sd,2);
if(p.tone>.5)lichen(g,0,-h*.3,r,h,sd,3);
g.restore();return;
}
case 'mossStone':{
const r=p.r;
jitterPoly(g,X,Y,r,h,sd,7,.22);
g.fillStyle=stoneGrad(g,X,Y,r,h,F,p.tone);g.fill();
g.strokeStyle='rgba(16,20,18,.45)';g.lineWidth=.7;g.stroke();
g.fillStyle=F.leaf;g.globalAlpha=.6;
g.beginPath();g.ellipse(X-r*.1,Y-h*.6,r*.78,h*.42,-.12,0,TAU);g.fill();
g.globalAlpha=.35;g.fillStyle=F.lit;
g.beginPath();g.ellipse(X-r*.3,Y-h*.78,r*.4,h*.2,-.2,0,TAU);g.fill();
g.globalAlpha=1;return;
}
default:{
const r=p.r;
jitterPoly(g,X,Y,r,h,sd,8,.26);
g.fillStyle=stoneGrad(g,X,Y,r,h,F,p.tone);g.fill();
g.strokeStyle='rgba(14,18,16,.55)';g.lineWidth=.9;g.stroke();
cracks(g,X,Y,r,h,sd,2);
g.fillStyle='rgba(236,244,250,.2)';
g.beginPath();g.ellipse(X-r*.3,Y-h*.5,r*.36,h*.24,-.35,0,TAU);g.fill();
if(p.mossy){
g.fillStyle=F.leaf;g.globalAlpha=.5;
g.beginPath();g.ellipse(X-r*.16,Y-h*.66,r*.5,h*.26,-.2,0,TAU);g.fill();
g.globalAlpha=1;
}
lichen(g,X,Y,r,h,sd,3);
}
}
}
/* ---------- нижний слой: растения ---------- */
function grassBase(g,p,X,Y,F){
const r=p.r,s=swayOf(p)*r;
g.strokeStyle=p.tone<.4?F.deep:p.tone<.8?F.leaf:F.lit;
g.lineWidth=Math.max(1,r*.17);g.lineCap='round';
const n=3+(p.tone*3|0);
g.beginPath();
for(let i=0;i<n;i++){const o=(i-(n-1)/2)*r*.34;
g.moveTo(X+o,Y);g.quadraticCurveTo(X+o+s*.5,Y-r*.7,X+o+s+o*.4,Y-r*(1.1+p.tone*.5));}
g.stroke();
}
function flowerBase(g,p,X,Y,F){
const r=p.r,s=swayOf(p)*r;
g.strokeStyle=F.deep;g.lineWidth=Math.max(1,r*.22);g.lineCap='round';
g.beginPath();g.moveTo(X,Y);g.quadraticCurveTo(X+s*.5,Y-r*1.2,X+s,Y-r*2.1);g.stroke();
const col=p.pick<.4?F.accent:p.pick<.75?F.accent2:'#fff4e0';
g.fillStyle=col;const hx=X+s,hy=Y-r*2.1;
for(let i=0;i<5;i++){const a=i/5*TAU+p.seed;
g.beginPath();g.ellipse(hx+Math.cos(a)*r*.5,hy+Math.sin(a)*r*.5,r*.42,r*.3,a,0,TAU);g.fill();}
g.fillStyle='#ffe9a8';g.beginPath();g.arc(hx,hy,r*.3,0,TAU);g.fill();
}
function screeBase(g,p,X,Y,F){
const r=p.r;
for(let i=0;i<4;i++){
const a=hs(p.seed,i)*TAU,d=r*hs(p.seed,i+9),rr=r*(.3+hs(p.seed,i+17)*.4);
g.fillStyle=stoneGrad(g,X,Y,r,r*.7,F,p.tone);
g.beginPath();g.ellipse(X+Math.cos(a)*d,Y+Math.sin(a)*d*.6,rr,rr*.7,a,0,TAU);g.fill();
g.strokeStyle='rgba(16,20,18,.32)';g.lineWidth=.5;g.stroke();
}
}
function shroomBase(g,p,X,Y,F){
const r=p.r,cap=p.pick<.5?F.accent2:p.pick<.8?'#e8dcc6':F.accent;
g.fillStyle='#e6dcc6';g.fillRect(X-r*.22,Y-r*1.3,r*.44,r*1.3);
g.fillStyle=cap;g.beginPath();g.ellipse(X,Y-r*1.3,r,r*.72,0,Math.PI,0);g.fill();
g.fillStyle='rgba(255,255,255,.35)';
g.beginPath();g.ellipse(X-r*.3,Y-r*1.5,r*.24,r*.14,0,0,TAU);g.fill();
}
function boneBase(g,p,X,Y){
const r=p.r;
g.save();g.translate(X,Y);g.rotate(p.ang*.4);
g.fillStyle='#ddd6c4';
g.beginPath();g.roundRect(-r,-r*.16,r*2,r*.32,r*.16);g.fill();
g.beginPath();g.arc(-r,0,r*.28,0,TAU);g.arc(r,0,r*.28,0,TAU);g.fill();
g.fillStyle='rgba(120,112,96,.4)';
g.beginPath();g.roundRect(-r*.6,-r*.05,r*1.2,r*.1,r*.05);g.fill();
g.restore();
}
function logBase(g,p,X,Y,F){
const L=p.len,w=p.w;
g.save();g.translate(X,Y);g.rotate(p.ang*.35);
const gr=g.createLinearGradient(0,-w,0,w);
gr.addColorStop(0,shade(F.trunk,.20));gr.addColorStop(1,shade(F.trunk,-.36));
g.fillStyle=gr;g.beginPath();g.roundRect(-L/2,-w/2,L,w,w*.45);g.fill();
g.strokeStyle='rgba(20,14,8,.5)';g.lineWidth=.8;g.stroke();
g.fillStyle=shade(F.trunk,.32);g.beginPath();g.ellipse(-L/2,0,w*.24,w*.5,0,0,TAU);g.fill();
g.strokeStyle=shade(F.trunk,-.42);g.lineWidth=Math.max(.6,w*.08);
g.beginPath();g.moveTo(-L*.3,-w*.1);g.lineTo(L*.34,-w*.16);g.stroke();
g.fillStyle=F.leaf;g.globalAlpha=.5;
g.beginPath();g.ellipse(L*.1,-w*.4,L*.24,w*.24,0,0,TAU);g.fill();g.globalAlpha=1;
g.restore();
}
function stumpBase(g,p,X,Y,F){
const r=p.r;
g.fillStyle=shade(F.trunk,-.28);g.fillRect(X-r*.8,Y-r*.9,r*1.6,r*.95);
g.fillStyle=shade(F.trunk,.22);g.beginPath();g.ellipse(X,Y-r*.9,r*.8,r*.34,0,0,TAU);g.fill();
g.strokeStyle=shade(F.trunk,-.38);g.lineWidth=Math.max(.7,r*.08);
g.beginPath();g.ellipse(X,Y-r*.9,r*.5,r*.2,0,0,TAU);g.stroke();
g.fillStyle=F.leaf;g.globalAlpha=.5;
g.beginPath();g.ellipse(X-r*.5,Y-r*.2,r*.4,r*.2,0,0,TAU);g.fill();g.globalAlpha=1;
}
function shrubBase(g,p,X,Y,F){
const r=p.r;
g.strokeStyle=shade(F.trunk,-.1);g.lineWidth=Math.max(1,r*.12);g.lineCap='round';
g.beginPath();
for(let i=0;i<4;i++){const a=-Math.PI/2+(i-1.5)*.4;
g.moveTo(X,Y);g.lineTo(X+Math.cos(a)*r*.6,Y+Math.sin(a)*r*.7);}
g.stroke();
}
function fernBase(g,p,X,Y,F){
const r=p.r;
g.fillStyle=F.deep;g.globalAlpha=.6;
g.beginPath();g.ellipse(X,Y,r*.3,r*.18,0,0,TAU);g.fill();g.globalAlpha=1;
}
function cocoonBase(g,p,X,Y){
const r=p.r,s=swayOf(p)*r;
g.strokeStyle='rgba(226,232,238,.3)';g.lineWidth=Math.max(.6,r*.1);
g.beginPath();g.moveTo(X,Y-r*3.4);g.lineTo(X+s,Y-r*1.2);g.stroke();
}
function coralBase(g,p,X,Y,F){
const r=p.r;
g.fillStyle=shade(F.stone2,-.22);
g.beginPath();g.ellipse(X,Y,r*.8,r*.42,0,0,TAU);g.fill();
}
function trashBase(g,p,X,Y){
const r=p.r;
g.fillStyle='#6b5a44';
g.beginPath();g.ellipse(X,Y,r*.9,r*.45,0,0,TAU);g.fill();
}
function treeBase(g,p,X,Y,F){
const h=p.h,w=p.w,s=swayOf(p)*h*.16,trunk=p.trunk||Math.max(7,h*.105);
if(p.kind==='palmTree'){
g.strokeStyle=shade(F.trunk,-.1);g.lineCap='round';g.lineWidth=Math.max(2.4,trunk*.62);
g.beginPath();g.moveTo(X,Y);
g.quadraticCurveTo(X+p.lean*h*.6+s*.4,Y-h*.55,X+p.lean*h+s,Y-h*.88);g.stroke();
g.strokeStyle='rgba(60,40,20,.35)';g.lineWidth=Math.max(.7,h*.014);
for(let i=1;i<6;i++){const t2=i/6;
const bx=X+(p.lean*h+s)*t2*t2,by=Y-h*.88*t2;
g.beginPath();g.moveTo(bx-h*.03,by);g.lineTo(bx+h*.03,by-h*.01);g.stroke();}
return;
}
const tg=g.createLinearGradient(X-trunk*.6,0,X+trunk*.6,0);
tg.addColorStop(0,shade(F.trunk,-.34));tg.addColorStop(.42,F.trunk);tg.addColorStop(1,shade(F.trunk,.20));
g.strokeStyle=tg;g.lineCap='round';
g.lineWidth=trunk*(p.kind==='pine'?.62:.86);
g.beginPath();g.moveTo(X,Y);
g.quadraticCurveTo(X+p.lean*h*.4+s*.3,Y-h*.45,X+p.lean*h+s,Y-h*(p.kind==='pine'?.3:.62));g.stroke();
g.strokeStyle='rgba(24,16,10,.32)';g.lineWidth=Math.max(.6,trunk*.12);
for(let i=1;i<4;i++){
const t2=i/4,bx=X+(p.lean*h+s)*t2*t2,by=Y-h*.6*t2;
g.beginPath();g.moveTo(bx-trunk*.22,by);g.lineTo(bx+trunk*.18,by-h*.02);g.stroke();
}
if(p.kind==='tree'||p.kind==='deadTree'){
g.strokeStyle=shade(F.trunk,-.12);g.lineWidth=Math.max(1.2,trunk*.36);
g.beginPath();
g.moveTo(X+p.lean*h*.5+s*.5,Y-h*.42);g.lineTo(X+p.lean*h+s-w*.26,Y-h*.6);
g.moveTo(X+p.lean*h*.6+s*.6,Y-h*.5);g.lineTo(X+p.lean*h+s+w*.28,Y-h*.66);
g.stroke();
}
}
/* ---------- верхний слой ---------- */
function treeTop(g,p,X,Y,F,q,alpha,bioId){
const bush=p.kind==='bush',palm=p.kind==='palmTree';
const bio=bioId||(R.all().find(b=>b.palette===F)||{}).id||'sand';
const rad=bush?p.r*1.5:p.w*(palm?.95:.85);
const swx=bush||C().reduceMotion?0:Math.sin((C().tm||0)*.9+p.sway)*2.5;
const ry=p.kind==='pine'?rad*1.25:rad*(palm?.8:.95);
const Y0=bush?Y-p.r*.6:Y-p.h*(palm?.88:.7);
const img=C().sprite?C().sprite(bio,bush?'tree':p.kind,(p.seed|0)%3):null;
if(img)g.drawImage(img,X-rad+swx+(palm?p.lean*p.h:0),Y0-ry,rad*2,ry*2);
}
function shrubTop(g,p,X,Y,F,q,alpha){
const r=p.r,s=swayOf(p)*r;
g.strokeStyle=shade(F.trunk,.05);g.lineWidth=Math.max(1,r*.1);g.lineCap='round';
g.beginPath();
for(let i=0;i<6;i++){const a=-Math.PI/2+(i-2.5)*.34;
g.moveTo(X,Y-r*.2);
g.quadraticCurveTo(X+Math.cos(a)*r*.5+s*.5,Y-r*.7,X+Math.cos(a)*r+s,Y-r*(.9+hs(p.seed,i)*.5));}
g.stroke();
g.fillStyle=p.tone<.5?F.leaf:F.lit;
for(let i=0;i<7;i++){
const a=-Math.PI/2+(hs(p.seed,i+9)-.5)*1.9,d=r*(.6+hs(p.seed,i+17)*.6);
g.globalAlpha=alpha*.85;
g.beginPath();g.ellipse(X+Math.cos(a)*d+s,Y-r*.6+Math.sin(a)*d*.8,r*.2,r*.13,a,0,TAU);g.fill();
}
}
function fernTop(g,p,X,Y,F,q){
const r=p.r,s=swayOf(p);
g.lineCap='round';
const n=5+(p.tone*3|0);
for(let i=0;i<n;i++){
const a=-Math.PI/2+(i-(n-1)/2)*.42+s,L=r*(1.5+p.tone*.9);
const ex=X+Math.cos(a)*L,ey=Y+Math.sin(a)*L;
g.strokeStyle=i%2?F.leaf:F.deep;g.lineWidth=Math.max(1,r*.2);
g.beginPath();g.moveTo(X,Y);g.quadraticCurveTo(X+Math.cos(a)*L*.5,Y+Math.sin(a)*L*.75,ex,ey);g.stroke();
if(q>.6){
g.strokeStyle=F.lit;g.lineWidth=Math.max(.7,r*.1);
g.beginPath();
for(let t2=.3;t2<.95;t2+=.22){
const bx=X+(ex-X)*t2,by=Y+(ey-Y)*t2*t2;
g.moveTo(bx,by);g.lineTo(bx+Math.cos(a+1.2)*r*.34,by+Math.sin(a+1.2)*r*.34);
g.moveTo(bx,by);g.lineTo(bx+Math.cos(a-1.2)*r*.34,by+Math.sin(a-1.2)*r*.34);
}
g.stroke();
}
}
}
function reedTop(g,p,X,Y,F){
const r=p.r,s=swayOf(p)*r*1.5;
g.strokeStyle=p.tone<.5?F.leaf:F.lit;g.lineWidth=Math.max(1,r*.14);g.lineCap='round';
for(let i=0;i<4;i++){
const o=(i-1.5)*r*.28;
g.beginPath();g.moveTo(X+o,Y);
g.quadraticCurveTo(X+o+s*.6,Y-r*1.6,X+o+s,Y-r*(2.6+i*.35));g.stroke();
}
g.fillStyle=F.deep;
g.beginPath();g.ellipse(X+s,Y-r*3.4,r*.2,r*.6,0,0,TAU);g.fill();
}
function deadTreeTop(g,p,X,Y,F,q){
const h=p.h,w=p.w,s=swayOf(p)*h*.1,tx=X+p.lean*h+s;
g.strokeStyle=F.trunk;g.lineCap='round';g.lineWidth=Math.max(1.2,h*.032);
for(let i=0;i<6;i++){
const t2=.4+i*.1,bx=X+p.lean*h*t2+s*t2,by=Y-h*t2;
const dir=i%2?1:-1,L=w*(.45+hs(p.seed,i)*.5);
g.beginPath();g.moveTo(bx,by);
g.quadraticCurveTo(bx+dir*L*.5,by-h*.1,bx+dir*L,by-h*(.14+hs(p.seed,i+7)*.18));g.stroke();
}
if(q>.6){
g.strokeStyle='rgba(220,225,230,.24)';g.lineWidth=Math.max(.6,h*.012);
g.beginPath();g.moveTo(tx-w*.4,Y-h*.62);
g.quadraticCurveTo(tx,Y-h*.5,tx+w*.4,Y-h*.7);g.stroke();
}
}
function coralTop(g,p,X,Y,F){
const r=p.r,h=p.h;
const cols=[[F.accent,'#c04a70'],[F.accent2,'#c98a2a'],[F.lit,'#2f8f7a']];
const c=cols[Math.floor(p.pick*cols.length)%cols.length];
const n=5+(p.tone*3|0);
for(let i=0;i<n;i++){
const a=-Math.PI/2+(i-(n-1)/2)*.42,L=h*(.6+hs(p.seed,i)*.5);
g.strokeStyle=i%2?c[0]:c[1];g.lineWidth=Math.max(2,r*.2);g.lineCap='round';
g.beginPath();g.moveTo(X,Y);
g.quadraticCurveTo(X+Math.cos(a)*L*.4,Y-L*.5,X+Math.cos(a)*L*.7,Y-L);g.stroke();
g.lineWidth=Math.max(1,r*.11);
g.beginPath();
g.moveTo(X+Math.cos(a)*L*.4,Y-L*.6);
g.lineTo(X+Math.cos(a)*L*.4-r*.24,Y-L*.86);
g.moveTo(X+Math.cos(a)*L*.4,Y-L*.6);
g.lineTo(X+Math.cos(a)*L*.4+r*.24,Y-L*.9);g.stroke();
}
g.fillStyle='rgba(255,255,255,.4)';
for(let i=0;i<4;i++){
const a=hs(p.seed,i+21)*TAU,d=r*.5;
g.beginPath();g.arc(X+Math.cos(a)*d,Y-h*.5+Math.sin(a)*d*.5,r*.07,0,TAU);g.fill();
}
}
function trashTop(g,p,X,Y,F){
const r=p.r,h=p.h;
g.save();g.translate(X,Y);
g.fillStyle='#a8763f';
g.save();g.rotate(-.18);g.fillRect(-r*.7,-h*.7,r*1.1,h*.6);
g.strokeStyle='#5c3a1c';g.lineWidth=1.2;g.strokeRect(-r*.7,-h*.7,r*1.1,h*.6);g.restore();
g.fillStyle='#3d4348';
g.beginPath();g.ellipse(r*.4,-h*.3,r*.4,r*.28,.3,0,TAU);g.fill();
g.fillStyle='#20252a';
g.beginPath();g.ellipse(r*.4,-h*.3,r*.2,r*.13,.3,0,TAU);g.fill();
g.fillStyle='#c0392b';
g.beginPath();g.roundRect(-r*.2,-h*1.0,r*.34,h*.44,2);g.fill();
g.fillStyle='rgba(150,215,245,.6)';
g.beginPath();g.roundRect(r*.05,-h*.55,r*.5,h*.24,2);g.fill();
g.strokeStyle=F.leaf;g.lineWidth=Math.max(1,r*.09);g.lineCap='round';
g.beginPath();g.moveTo(-r*.5,-h*.2);
g.quadraticCurveTo(-r*.1,-h*.9,r*.3,-h*.5);g.stroke();
g.restore();
}
function webTop(g,p,X,Y){
const r=p.r;
g.save();g.translate(X,Y);g.rotate(p.ang*.3);
g.strokeStyle='rgba(226,232,238,.36)';g.lineWidth=Math.max(.6,r*.022);
const sp=8;
g.beginPath();
for(let i=0;i<sp;i++){const a=i/sp*TAU;
g.moveTo(0,0);g.lineTo(Math.cos(a)*r,Math.sin(a)*r*.8);}
g.stroke();
g.beginPath();
for(let ring=1;ring<=4;ring++){
const rr=r*ring/4.4;
for(let i=0;i<=sp;i++){const a=i/sp*TAU;
const px=Math.cos(a)*rr,py=Math.sin(a)*rr*.8;
i?g.lineTo(px,py):g.moveTo(px,py);}
}
g.stroke();g.restore();
}
function cocoonTop(g,p,X,Y){
const r=p.r,s=swayOf(p)*r;
const gr=g.createLinearGradient(X-r,Y-r*2,X+r,Y);
gr.addColorStop(0,'#e8e2d6');gr.addColorStop(1,'#9a9488');
g.fillStyle=gr;
g.beginPath();g.ellipse(X+s,Y-r*1.1,r*.7,r*1.15,s*.05,0,TAU);g.fill();
g.strokeStyle='rgba(120,116,108,.5)';g.lineWidth=Math.max(.5,r*.07);
g.beginPath();
for(let i=-1;i<=1;i++){g.moveTo(X+s-r*.6,Y-r*1.1+i*r*.4);g.lineTo(X+s+r*.6,Y-r*1.1+i*r*.4);}
g.stroke();
}
/* ---------- коллизия скалы (форма основания) ---------- */
function cragCollide(x,y,pr,p,cx,cy){
const cs=p.cliffShape||{halfX:p.r*.62,yTop:-26,yBot:-8,yScale:.50};
const edgeTrim=p.cr*.30,segX=Math.max(0,cs.halfX-edgeTrim);
const closestX=clamp(x,cx-segX,cx+segX),dx=x-closestX;
let dy;
if(y<cy+cs.yTop)dy=(y-(cy+cs.yTop))/cs.yScale;
else if(y>cy+cs.yBot)dy=(y-(cy+cs.yBot))/cs.yScale;
else dy=0;
const minD=p.cr*.9+pr,d=Math.hypot(dx,dy);
if(d>=minD)return null;
const nx=d>.001?dx/d:0,ny=d>.001?dy/d:(y<cy?-1:1);
const push=minD-d,ys=(y<cy)?cs.yScale*.85:cs.yScale;
return{x:x+nx*push,y:y+ny*push*ys};
}
function cragHit(x,y,pr,p,cx,cy,o){
if(o.checkHeights&&o.z>(p.h||140)*.65)return false;
const cs=p.cliffShape||{halfX:p.r*.62};
if(Math.abs(x-cx)>cs.halfX+p.cr+pr+12)return false;
return !!cragCollide(x,y,pr,p,cx,cy);
}
/* ---------- фабрики kind'ов для камней ---------- */
function stoneDef(kind,spec,box){
const tall=TALL.has(kind);
return{
ground:true,canopy:true,stone:true,tall,
shadow:spec,box,
base(g,p,X,Y,F,q,bioId){
if(tall&&p.big){drawCliff(g,p,X,Y,F,bioId);return}
drawRock(g,p,X,Y,F);
},
top(g,p,X,Y,F,q,alpha,bioId){
if(tall&&p.big){drawCliff(g,p,X,Y,F,bioId);return}
const h=p.h||p.r*.7;if(h<12)return;
const w=(p.r||p.w*.5)+4;
g.beginPath();g.rect(X-w*1.8,Y-h*2.6,w*3.6,h*2.6-h*.32);g.clip();
drawRock(g,p,X,Y,F);
}
};
}
const stoneBox=p=>{const w=(p.r||p.w*.5)*1.2,h=p.h||p.r||20;return{x:w,y0:-h*1.15,y1:-h*.28}};
const cliffBox=p=>({x:p.r*1.15,y0:-p.h,y1:p.r*.18});
const tallBox=p=>p.big?cliffBox(p):stoneBox(p);
/* ---------- регистрация стандартного набора ---------- */
const P=R.registerProp;
for(const k of['lava','drift','pool','paving'])P(k,{ground:true,flat:true,base:drawFlat,shadow:()=>null});
P('grass',{ground:true,base:grassBase,shadow:p=>({w:p.r*.9,h:p.r*1.1,d:.42})});
P('flower',{ground:true,base:flowerBase,shadow:p=>({w:p.r*.8,h:p.r*2,d:.42})});
P('scree',{ground:true,base:screeBase,shadow:p=>({w:p.r,h:p.r*.35,d:.5})});
P('shroom',{ground:true,base:shroomBase,shadow:p=>({w:p.r*.9,h:p.r*1.4,d:.5})});
P('bone',{ground:true,base:boneBase,shadow:p=>({w:p.r,h:p.r*.3,d:.5})});
P('log',{ground:true,base:logBase,shadow:p=>({w:p.len*.5,h:p.w*.9,d:.9,rot:(p.ang||0)*.35})});
P('stump',{ground:true,base:stumpBase,shadow:p=>({w:p.r,h:p.r*.9,d:.9})});
P('pebbles',stoneDef('pebbles',p=>({w:p.r*1.2,h:p.r*.28,d:.45}),stoneBox));
P('pebbles',{canopy:false});
P('shrub',{ground:true,canopy:true,base:shrubBase,top:shrubTop,
shadow:p=>({w:p.r*.9,h:p.r*1.3,d:.6}),box:p=>({x:p.r*1.25,y0:-p.r*1.8,y1:-p.r*.05})});
P('fern',{ground:true,canopy:true,base:fernBase,top:fernTop,
shadow:p=>({w:p.r*1.15,h:p.r*1.2,d:.55}),box:p=>({x:p.r*2,y0:-p.r*2.1,y1:p.r*.2})});
P('reed',{ground:false,canopy:true,top:reedTop,
shadow:p=>({w:p.r*.7,h:p.r*2.6,d:.45}),box:p=>({x:p.r*1.3,y0:-p.r*3.8,y1:0})});
P('web',{ground:false,canopy:true,top:webTop,
shadow:p=>({w:p.r,h:p.r*.3,d:.22}),box:p=>({x:p.r,y0:-p.r*.9,y1:p.r*.9})});
P('cocoon',{ground:true,canopy:true,base:cocoonBase,top:cocoonTop,
shadow:p=>({w:p.r*.8,h:p.r*2.6,d:.5}),box:p=>({x:p.r*.95,y0:-p.r*2.5,y1:0})});
P('coralHead',{ground:true,canopy:true,base:coralBase,top:coralTop,
shadow:p=>({w:p.r,h:p.h,d:.7}),box:p=>({x:p.r*1.15,y0:-p.h*1.25,y1:0})});
P('trashPile',{ground:true,canopy:true,base:trashBase,top:trashTop,
shadow:p=>({w:p.r,h:p.r*.95,d:.85}),box:p=>({x:p.r*1.15,y0:-p.h*1.25,y1:0})});
P('bush',{ground:true,canopy:true,top:treeTop,
shadow:p=>({w:p.r,h:p.r*1.15,d:.85}),box:p=>({x:p.r*1.3,y0:-p.r*1.5,y1:p.r*.4})});
P('tree',{ground:true,canopy:true,tree:true,base:treeBase,top:treeTop,
shadow:p=>({w:p.w*.52,h:p.h*.92,d:.95}),box:p=>({x:p.w,y0:-p.h*1.15,y1:-p.h*.40})});
P('pine',{ground:true,canopy:true,tree:true,base:treeBase,top:treeTop,
shadow:p=>({w:p.w*.48,h:p.h*.95,d:.95}),box:p=>({x:p.w*.8,y0:-p.h*1.18,y1:-p.h*.18})});
P('palmTree',{ground:true,canopy:true,tree:true,base:treeBase,top:treeTop,
shadow:p=>({w:p.w*.5,h:p.h*.95,d:.8}),box:p=>({x:p.w*1.2,y0:-p.h*1.18,y1:-p.h*.58})});
P('deadTree',{ground:true,canopy:true,tree:true,base:treeBase,top:deadTreeTop,
shadow:p=>({w:p.w*.44,h:p.h*.9,d:.6}),box:p=>({x:p.w*1.05,y0:-p.h*1.08,y1:-p.h*.28})});
P('boulder',stoneDef('boulder',p=>({w:p.r,h:p.h,d:1}),stoneBox));
P('splitRock',stoneDef('splitRock',p=>({w:p.r,h:p.h,d:1}),stoneBox));
P('mossStone',stoneDef('mossStone',p=>({w:p.r,h:p.h,d:.95}),stoneBox));
P('flatRock',stoneDef('flatRock',p=>({w:p.w*.5,h:p.h,d:.9}),stoneBox));
P('slab',stoneDef('slab',p=>({w:p.w*.5,h:p.h,d:.9}),stoneBox));
P('spire',stoneDef('spire',p=>({w:p.w*.5,h:p.h,d:1}),tallBox));
P('monolith',stoneDef('monolith',p=>({w:p.w*.55,h:p.h,d:1}),stoneBox));
P('cairn',stoneDef('cairn',p=>({w:p.r*.85,h:p.h,d:.95}),stoneBox));
P('arch',stoneDef('arch',p=>({w:p.r*1.15,h:p.h,d:.9}),stoneBox));
P('cluster',stoneDef('cluster',p=>({w:p.r*1.4,h:p.h,d:.9}),stoneBox));
P('column',stoneDef('column',()=>null,tallBox));
P('idol',stoneDef('idol',()=>null,tallBox));
P('ice',stoneDef('ice',()=>null,tallBox));
P('crag',Object.assign(stoneDef('crag',p=>({w:p.r*1.05,h:p.h,d:1}),tallBox),{
collide:cragCollide,hit:cragHit,topH:p=>p.h||140
}));
})();