/* ============================================================
RIF · УНИКАЛЬНЫЙ ОСТРОВ: МАЯК (пример островного пака)
Редкий остров (раз в мир): полосатая башня с вращающимся лучом,
хижина смотрителя с дымом, причал с флагом, сундук припасов,
краб-смотритель с фонарём. Только здесь.
============================================================ */
'use strict';
(function(){
const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const TAU=Math.PI*2;
const towerPos=isl=>({x:(hs(isl.seed,801)-.5)*80,y:-isl.r*.10});

/* ---------- башня ---------- */
function drawTower(g,p,X,Y){
const h=p.h||210,r=p.r||40,topW=r*.62,botW=r*.95;
g.fillStyle='#6d6a62';g.beginPath();g.ellipse(X,Y+4,r*1.15,r*.4,0,0,TAU);g.fill();
for(let i=0;i<6;i++){
const t0=i/6,t1=(i+1)/6;
const w0=botW+(topW-botW)*t0,w1=botW+(topW-botW)*t1;
const y0=Y-h*t0,y1=Y-h*t1;
g.fillStyle=i%2?'#e8e2d4':'#c8452f';
g.beginPath();g.moveTo(X-w0,y0);g.lineTo(X+w0,y0);g.lineTo(X+w1,y1);g.lineTo(X-w1,y1);g.closePath();g.fill();
}
g.fillStyle='rgba(20,16,14,.22)';
g.beginPath();g.moveTo(X+botW*.35,Y);g.lineTo(X+botW,Y);g.lineTo(X+topW,Y-h);g.lineTo(X+topW*.35,Y-h);g.closePath();g.fill();
g.fillStyle='rgba(255,250,235,.16)';
g.beginPath();g.moveTo(X-botW*.8,Y);g.lineTo(X-botW*.45,Y);g.lineTo(X-topW*.45,Y-h);g.lineTo(X-topW*.8,Y-h);g.closePath();g.fill();
g.fillStyle='#3c3a36';g.fillRect(X-topW*1.35,Y-h-8,topW*2.7,8);
g.fillStyle='#4a3222';g.beginPath();g.roundRect(X-9,Y-26,18,26,4);g.fill();
g.strokeStyle='rgba(30,20,12,.5)';g.lineWidth=1;g.stroke();
g.fillStyle='#2e2c2a';g.fillRect(X-4,Y-h*.55,8,12);
}
function drawLamp(g,p,X,Y,F,q,alpha){
const h=p.h||210,r=p.r||40,topW=r*.62,ly=Y-h-8;
const tm=window.tm||0;
g.fillStyle='#2e2c2a';g.fillRect(X-topW*.8,ly-26,topW*1.6,26);
const pulse=.75+.25*Math.sin(tm*2+p.seed);
const lg=g.createRadialGradient(X,ly-13,2,X,ly-13,30);
lg.addColorStop(0,'rgba(255,236,170,'+(.9*pulse).toFixed(3)+')');lg.addColorStop(1,'rgba(255,190,80,0)');
g.fillStyle=lg;g.beginPath();g.arc(X,ly-13,30,0,TAU);g.fill();
g.fillStyle='#ffe9a8';g.beginPath();g.arc(X,ly-13,6,0,TAU);g.fill();
g.fillStyle='#c8452f';g.beginPath();g.moveTo(X-topW,ly-26);g.lineTo(X+topW,ly-26);g.lineTo(X,ly-44);g.closePath();g.fill();
g.strokeStyle='rgba(30,16,12,.5)';g.lineWidth=1;g.stroke();
const a=tm*.45+p.seed;
g.save();g.globalCompositeOperation='lighter';
for(const off of[0,Math.PI]){
const ang=a+off,len=270;
const ex=X+Math.cos(ang)*len,ey=ly-13+Math.sin(ang)*len*.35;
const bg=g.createLinearGradient(X,ly-13,ex,ey);
bg.addColorStop(0,'rgba(255,230,160,.15)');bg.addColorStop(1,'rgba(255,230,160,0)');
g.fillStyle=bg;g.beginPath();g.moveTo(X,ly-13);
g.lineTo(ex+Math.cos(ang+Math.PI/2)*26,ey+Math.sin(ang+Math.PI/2)*12);
g.lineTo(ex-Math.cos(ang+Math.PI/2)*26,ey-Math.sin(ang+Math.PI/2)*12);
g.closePath();g.fill();
}
g.restore();
for(let i=0;i<6;i++){
const ma=tm*(1.1+i*.13)+i*2.1,mr=20+6*Math.sin(tm*1.7+i);
const mx=X+Math.cos(ma)*mr,my=ly-13+Math.sin(ma)*mr*.6;
g.fillStyle='rgba(255,240,200,'+(.45+.35*Math.sin(tm*9+i)).toFixed(3)+')';
g.beginPath();g.arc(mx,my,1.6,0,TAU);g.fill();
}
}
/* ---------- хижина ---------- */
function drawHut(g,p,X,Y){
const tm=window.tm||0,r=p.r||34,h=p.h||74;
g.fillStyle='#5c4630';g.beginPath();g.roundRect(X-r,Y-h*.62,r*2,h*.62,3);g.fill();
g.strokeStyle='rgba(28,18,10,.55)';g.lineWidth=1.2;g.stroke();
g.strokeStyle='rgba(40,26,14,.4)';g.lineWidth=1;
for(let i=1;i<4;i++){const yy=Y-h*.62+i*h*.15;g.beginPath();g.moveTo(X-r+2,yy);g.lineTo(X+r-2,yy);g.stroke()}
g.fillStyle='#4a3a2c';g.beginPath();g.moveTo(X-r*1.15,Y-h*.6);g.lineTo(X+r*1.15,Y-h*.6);g.lineTo(X,Y-h);g.closePath();g.fill();
g.strokeStyle='rgba(24,16,10,.5)';g.stroke();
g.fillStyle='#3a2c1e';g.fillRect(X+r*.45,Y-h*.98,7,h*.3);
const warm=.7+.3*Math.sin(tm*1.3+p.seed);
g.fillStyle='rgba(255,214,130,'+(.85*warm).toFixed(3)+')';g.fillRect(X-r*.55,Y-h*.48,r*.42,h*.26);
g.strokeStyle='#2c1c10';g.lineWidth=1.4;g.strokeRect(X-r*.55,Y-h*.48,r*.42,h*.26);
g.fillStyle='#33241a';g.beginPath();g.roundRect(X+r*.15,Y-h*.42,r*.4,h*.42,3);g.fill();
for(let i=0;i<3;i++){
const t=((tm*.22+i/3+p.seed)%1);
const sx2=X+r*.45+3+Math.sin(tm*.8+i*2)*6*t,sy2=Y-h*.98-t*46;
g.fillStyle='rgba(210,210,205,'+((1-t)*.3).toFixed(3)+')';
g.beginPath();g.arc(sx2,sy2,3+t*7,0,TAU);g.fill();
}
}
/* ---------- причал, тропа, столбы ---------- */
function drawDock(g,p,X,Y){
const tm=window.tm||0,r=p.r||80;
g.fillStyle='#6b5236';
for(let i=0;i<6;i++){
const yy=Y-14+i*10;
g.fillStyle=i%2?'#6b5236':'#7a5e3e';
g.beginPath();g.roundRect(X-r*.8,yy,r*1.6,8,2);g.fill();
g.strokeStyle='rgba(30,20,10,.4)';g.lineWidth=.8;g.stroke();
}
g.fillStyle='#4a3624';
for(const px of[-r*.7,-r*.2,r*.3,r*.7]){g.beginPath();g.ellipse(X+px,Y+48,4,6,0,0,TAU);g.fill()}
const fx=X+r*.75,fy=Y-16;
g.strokeStyle='#3c2c1a';g.lineWidth=3;g.lineCap='round';
g.beginPath();g.moveTo(fx,fy+30);g.lineTo(fx,fy-46);g.stroke();
const wv=Math.sin(tm*2.2+p.seed)*5;
g.fillStyle='#e8b23a';
g.beginPath();g.moveTo(fx,fy-46);
g.quadraticCurveTo(fx+18,fy-44+wv,fx+34,fy-40+wv*1.4);
g.quadraticCurveTo(fx+18,fy-34+wv*.6,fx,fy-28);
g.closePath();g.fill();
g.strokeStyle='rgba(120,80,20,.5)';g.lineWidth=1;g.stroke();
}
function drawPath(g,p,X,Y){
const sd=p.seed;
for(let i=0;i<7;i++){
const t=i/6,px=X+t*70-35+Math.sin(sd+i)*8,py=Y+t*60-30;
g.fillStyle=i%2?'#a8a08c':'#948c78';
g.beginPath();g.ellipse(px,py,9+hs(sd,i)*4,5+hs(sd,i+9)*2,hs(sd,i+3),0,TAU);g.fill();
g.strokeStyle='rgba(50,46,36,.35)';g.lineWidth=.7;g.stroke();
}
}
function drawPost(g,p,X,Y){
const h=p.h||26;
g.fillStyle='#5c4630';g.beginPath();g.roundRect(X-3,Y-h,6,h,2);g.fill();
g.fillStyle='#7a5e3e';g.beginPath();g.ellipse(X,Y-h,3.4,2,0,0,TAU);g.fill();
g.strokeStyle='rgba(28,18,10,.45)';g.lineWidth=.8;g.strokeRect(X-3,Y-h,6,h);
}
/* ---------- сундук припасов ---------- */
function drawCache(g,poi){
g.fillStyle='rgba(10,20,30,.25)';g.beginPath();g.ellipse(2,7,16,6,0,0,TAU);g.fill();
g.fillStyle=poi.opened?'#4a3728':'#7c5a30';
g.strokeStyle='#1e1209';g.lineWidth=1.3;
g.beginPath();g.roundRect(-13,-9,26,16,3);g.fill();g.stroke();
g.strokeStyle='#caa050';g.lineWidth=1.6;
g.beginPath();g.moveTo(-13,-2);g.lineTo(13,-2);g.stroke();
if(!poi.opened){
g.fillStyle='#e5b84b';g.fillRect(-2.5,-4,5,6);
const tm=window.tm||0,gl=.6+.4*Math.sin(tm*2.4);
g.fillStyle='rgba(255,214,130,'+(.8*gl).toFixed(3)+')';
g.beginPath();g.arc(16,-8,3,0,TAU);g.fill();
g.strokeStyle='#3c2c1a';g.lineWidth=1.2;g.beginPath();g.moveTo(16,-5);g.lineTo(16,2);g.stroke();
}else{
g.fillStyle='#241a10';g.beginPath();g.roundRect(-11,-8,22,6,2);g.fill();
}
}
/* ---------- краб-смотритель ---------- */
function registerKeeperCrab(ES){
if(!ES||typeof ES.registerType!=='function'||(ES.types&&ES.types.keeper_crab))return;
ES.registerType('keeper_crab',{
biomes:[],radius:12,hp:30,maxHp:30,dmg:0,speed:22,passive:true,
populate(isl){
if(!isl||!Array.isArray(isl.packs)||isl.packs.indexOf('lighthouse')<0)return;
for(let i=0;i<2;i++){
let m=null;
if(typeof ES.spawnMob==='function')m=ES.spawnMob('keeper_crab',isl);
if(!m)return;
const tp=towerPos(isl);
const a=hs(isl.seed,900+i)*TAU,d=70+hs(isl.seed,901+i)*60;
const ox=tp.x+120+Math.cos(a)*d,oy=tp.y+70+Math.sin(a)*d*.82;
const spot=typeof openSpot==='function'?openSpot(isl,ox,oy,12):{ox,oy};
m.lx=m.homeLx=m.targetLx=spot.ox;m.ly=m.homeLy=m.targetLy=spot.oy;
m.x=isl.x+spot.ox;m.y=isl.y+spot.oy;
m.radius=12;m.hp=m.maxHp=30;m.dmg=0;
}
},
update(m,dt){
if(!m||m.dead)return;
const dts=Math.min(.1,typeof dt==='number'?(dt>1?dt/1000:dt):.016);
m._t=(m._t||0)+dts;
if(m._t>(m._wait||3)){
m._t=0;m._wait=2+Math.random()*4;
const a=Math.random()*TAU,d=Math.random()*70;
m.targetLx=(m.homeLx||0)+Math.cos(a)*d;
m.targetLy=(m.homeLy||0)+Math.sin(a)*d*.82;
}
const dx=(m.targetLx!=null?m.targetLx:m.lx)-m.lx,dy=(m.targetLy!=null?m.targetLy:m.ly)-m.ly;
const dist=Math.hypot(dx,dy),sp=(m.speed||22)*dts;
if(dist>2){m.lx+=dx/dist*Math.min(sp,dist);m.ly+=dy/dist*Math.min(sp,dist)}
if(typeof islands!=='undefined'){
const isl=islands.find(i=>String(i.id)===String(m.islandId));
if(isl){m.x=isl.x+m.lx;m.y=isl.y+m.ly}
}
},
draw(g,m,X,Y){
const tm=window.tm||0,bob=Math.sin(tm*3+(m.lx||0))*1.2;
g.fillStyle='rgba(10,20,30,.25)';g.beginPath();g.ellipse(X,Y+5,13,5,0,0,TAU);g.fill();
g.strokeStyle='#8a3a24';g.lineWidth=2;g.lineCap='round';
for(const s of[-1,1])for(let i=0;i<3;i++){
const ph=Math.sin(tm*6+i*1.3+s)*2;
g.beginPath();g.moveTo(X+s*8,Y+bob);
g.lineTo(X+s*(13+i*2),Y+4+ph);g.stroke();
}
const bg=g.createRadialGradient(X-3,Y-4+bob,2,X,Y+bob,12);
bg.addColorStop(0,'#f07a52');bg.addColorStop(1,'#b04428');
g.fillStyle=bg;g.beginPath();g.ellipse(X,Y+bob,11,8,0,0,TAU);g.fill();
g.strokeStyle='#6e2a16';g.lineWidth=1.2;g.stroke();
const cl=Math.sin(tm*2.4)*.25;
for(const s of[-1,1]){
g.fillStyle='#d8543f';g.beginPath();g.ellipse(X+s*13,Y-4+bob,5,3.6,s*(.5+cl),0,TAU);g.fill();
g.strokeStyle='#6e2a16';g.lineWidth=1;g.stroke();
}
g.strokeStyle='#6e2a16';g.lineWidth=1.4;
for(const s of[-1,1]){g.beginPath();g.moveTo(X+s*3,Y-6+bob);g.lineTo(X+s*4,Y-11+bob);g.stroke()}
g.fillStyle='#1c1210';
for(const s of[-1,1]){g.beginPath();g.arc(X+s*4,Y-12+bob,1.8,0,TAU);g.fill()}
const gl=.6+.4*Math.sin(tm*2.8);
g.fillStyle='rgba(255,214,130,'+(.85*gl).toFixed(3)+')';
g.beginPath();g.arc(X+16,Y-2+bob,3.4,0,TAU);g.fill();
g.strokeStyle='#3c2c1a';g.lineWidth=1.2;
g.beginPath();g.moveTo(X+13,Y-4+bob);g.lineTo(X+16,Y-5+bob);g.stroke();
}
});
}
/* ---------- сам пак ---------- */
window.RaftIslandPacks.register({
id:'lighthouse',
title:'Остров Маяка',ic:'🗼',
once:true,
match(isl){return isl.tier!=='tiny'&&isl.bio!=='spider'&&hs(isl.seed,777)<0.055},
bias:{glass:8,scrap:6,circuit:6,crate:4,w_hat_cap:4},
shape(isl){isl.landmark=true;if(isl.r<520)isl.r=520},
pre(ctx){
const{isl,push,inside,reserve,rnd}=ctx;
const tp=towerPos(isl);
reserve(tp.x,tp.y,175);
push('lighthouse',tp.x,tp.y,{ground:true,depth:true,big:true,r:40,h:210,cr:34,sy:.6,
shadow:{w:46,h:200,d:1},drawBase:drawTower,drawTop:drawLamp});
const hx=tp.x+120,hy=tp.y+70;
if(inside(hx,hy,.8)){
reserve(hx,hy,115);
push('lh_hut',hx,hy,{ground:true,depth:true,big:true,r:34,h:74,cr:28,sy:.6,drawBase:drawHut});
}
const dy=isl.r*.52;
reserve(0,dy,125);
push('lh_dock',0,dy,{ground:true,flat:true,r:80,drawBase:drawDock});
push('lh_path',tp.x+40,tp.y+120,{ground:true,flat:true,r:60,drawBase:drawPath});
for(let i=0;i<6;i++){
const fx=tp.x-70+i*26,fy=tp.y+150;
if(inside(fx,fy,.9))push('lh_post',fx,fy,{ground:true,depth:true,r:6,h:26,cr:5,sy:.6,drawBase:drawPost});
}
if(inside(tp.x-120,tp.y+40,.85))push('cairn',tp.x-120,tp.y+40,{big:true,r:26,h:60,cr:20,n:4,tone:.4,seed:rnd(802)*997});
if(inside(tp.x+170,tp.y-30,.85))push('cairn',tp.x+170,tp.y-30,{big:true,r:22,h:52,cr:17,n:3,tone:.6,seed:rnd(803)*997});
},
poi(isl,saved){
const tp=towerPos(isl);
const id=isl.id+'lh_cache';
const s=Array.isArray(saved)?saved.find(q=>q&&q.id===id):null;
return[{
id,kind:'chest_web',
ox:tp.x+165,oy:tp.y+105,
webHp:0,
opened:!!(s&&s.opened),
loot:s&&Array.isArray(s.loot)?s.loot:[{k:'glass',n:2},{k:'circuit',n:1},{k:'rope',n:3}],
draw:drawCache
}];
},
fauna:['keeper_crab'],
faunaRegister:registerKeeperCrab
});
})();