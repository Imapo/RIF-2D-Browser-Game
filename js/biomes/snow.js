'use strict';
/* ============================================================
RIF · СНЕЖНЫЙ БИОМ «ГОРНАЯ ДИОРАМА» (по референсу)
Рельефные горы (3D-сетка с расчётом освещения), стройные ели,
реки из гротов в подножиях гор (в океан или в озёра), ледяные колонны,
валуны, красные кусты, каменный срез «плиты» под островом.
Полностью автономен: core.js не меняется.
============================================================ */
(function(){
const R=window.RaftBiomes;
if(!R){console.error('[RIF] snow.js: сначала подключите registry.js');return}
const{hs,TAU,LIGHT,shade,utils,ISL_SQUASH}=R;
const C=()=>R.ctx();
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
/* ---------- горы: общая раскладка для расстановки и истоков рек ---------- */
const mirror=isl=>hs(isl.seed,900)>.5?-1:1;
/* контур того, что реально нарисовано: каждая точка горы, включая вершину */
function silhouette(mt){
const height=heightFn(mt.seed,mt.peaks),out=[];
for(let j=0;j<=40;j++)for(let i=0;i<=40;i++){
const u=i/20-1,v=j/20-1,z=height(u,v);
if(z>.004)out.push([u*MW,v*MD,z]);
}
return out;
}
/* сдвигаем к центру и уменьшаем, пока гора не поместится на острове */
function fitMountain(isl,mt){
const pts=silhouette(mt);
const fits=()=>pts.every(([u,v,z])=>{
const x=mt.x+u*mt.r,y=mt.y+v*mt.r;
return coastDepth(isl,x,y)<.95&&(z>.3||coastDepth(isl,x,y-z*mt.h)<.98); /* выше — только пики */
});
for(let n=0;n<45&&!fits();n++){mt.x*=.96;mt.y*=.96;mt.r*=.988;mt.h*=.988}
return mt;
}
const mountainCache=new Map();
function mountainsOf(isl){
const key=isl.id+'|'+isl.seed+'|'+Math.round(isl.r);
let list=mountainCache.get(key);
if(list)return list;
const r=isl.r,sd=isl.seed,m=mirror(isl),k=r*ISL_SQUASH;
/* x, y, радиус, высота (в долях острова), число вершин */
list=[[-.32,-.34,.48,.78,4],[.46,-.20,.38,.62,3],[-.62,.12,.27,.44,2],[.68,.14,.25,.40,2]].map(([x,y,sr,sh,peaks],i)=>{
const pr=r*sr*(.94+hs(sd,89+i)*.14);
return fitMountain(isl,{x:m*(x+(hs(sd,81+i)-.5)*.08)*r,y:(y+(hs(sd,85+i)-.5)*.06)*k,r:pr,
h:Math.max(r*sh*(.92+hs(sd,93+i)*.18),pr*1.3),peaks,seed:hs(sd,700+i)*997});
});
if(mountainCache.size>24)mountainCache.clear();
mountainCache.set(key,list);
return list;
}
const coastR=(isl,a)=>R.defaultShape(isl,a)+isl.r*.02*Math.sin(9*a+isl.seed*3.1);
const coastDepth=(isl,x,y)=>Math.hypot(x,y/ISL_SQUASH)/coastR(isl,Math.atan2(y/ISL_SQUASH,x));
/* ---------- реки: из подножия горы в океан или в озеро ---------- */
function spline(c,steps){
const out=[];
for(let i=0;i<c.length-1;i++){
const a=c[i-1]||c[i],b=c[i],d=c[i+1],e=c[i+2]||d;
for(let j=0;j<steps;j++){
const t=j/steps,t2=t*t,t3=t2*t;
const f=k=>.5*(2*b[k]+(d[k]-a[k])*t+(2*a[k]-5*b[k]+4*d[k]-e[k])*t2+(3*b[k]-a[k]-3*d[k]+e[k])*t3);
out.push({x:f(0),y:f(1)});
}
}
const l=c[c.length-1];out.push({x:l[0],y:l[1]});
return out;
}
function buildRiver(isl,mt,done,n,lake,attempt){
const sd=isl.seed+n*131+attempt*17,r=isl.r,half=(n?20:28)+hs(sd,1)*(n?12:10);
/* устье грота на переднем склоне горы */
const ang=Math.PI*(.22+hs(sd,2)*.56),F=footOf(mt),q=F[Math.round(ang/TAU*48)%48]*.92;
const sx=mt.x+Math.cos(ang)*q*mt.r*MW,sy=mt.y+Math.sin(ang)*q*mt.r*MD;
if(coastDepth(isl,sx,sy)>.82)return null;
let ex,ey,pool=null;
if(lake){
const rx=half*(2.4+hs(sd,3)*1.6);
ex=sx+(hs(sd,4)-.5)*r*.7;ey=sy+r*(.16+hs(sd,5)*.34)*ISL_SQUASH;
pool={x:ex,y:ey,rx,ry:rx*.55,seed:sd};
if(coastDepth(isl,ex-rx,ey)>.86||coastDepth(isl,ex+rx,ey)>.86||coastDepth(isl,ex,ey+pool.ry)>.86)return null;
}else{
const a=-.15*Math.PI+hs(sd,6)*1.3*Math.PI,d=coastR(isl,a)*1.09;
ex=Math.cos(a)*d;ey=Math.sin(a)*d*ISL_SQUASH;
}
const first=[sx,sy+Math.min(70,r*.1)],dx=ex-first[0],dy=ey-first[1],L=Math.hypot(dx,dy)||1;
const bends=1.4+hs(sd,7)*2.2,amp=Math.min(L*.2,r*(.04+hs(sd,8)*.13)),ph=hs(sd,9)<.5?0:Math.PI;
const ctrl=[[sx,sy-14],first];
for(let i=1;i<7;i++){
const t=i/7,off=Math.sin(t*Math.PI*bends+ph)*amp*Math.sin(t*Math.PI)+(hs(sd,20+i)-.5)*half;
ctrl.push([first[0]+dx*t-dy/L*off,first[1]+dy*t+dx/L*off]);
}
ctrl.push([ex,ey]);
const pts=spline(ctrl,12);
const mts=mountainsOf(isl);
for(let i=12;i<pts.length;i++){
const p=pts[i];
/* не заходим на склоны, не прячемся за горами и не пересекаем другие реки */
if(mts.some(m=>peakCollide(p.x,p.y,half+8,m,m.x,m.y)||(Math.abs(p.x-m.x)<m.r*.8&&p.y<m.y&&p.y>m.y-m.h*.6)))return null;
if(done.some(o=>nearPath(o.pts,p.x,p.y,o.half+half+26)||(o.pool&&Math.hypot(p.x-o.pool.x,(p.y-o.pool.y)*1.8)<o.pool.rx+half+20)))return null;
if(lake&&coastDepth(isl,p.x,p.y)>.86)return null;
}
if(!lake){
let run=0;
for(let i=1;i<pts.length;i++){
const d=coastDepth(isl,pts[i].x,pts[i].y);
if(d>=1)break;
if(d>.87)run+=Math.hypot(pts[i].x-pts[i-1].x,pts[i].y-pts[i-1].y);
}
if(run>r*.17+half)return null;
}
if(pool&&done.some(o=>nearPath(o.pts,pool.x,pool.y,o.half+pool.rx)))return null;
if(!lake){
const i=pts.findIndex((p,k)=>k>12&&coastDepth(isl,p.x,p.y)>=1);
if(i<0)return null;
pts.length=i+1;
const a=pts[i-3],b=pts[i],l=Math.hypot(b.x-a.x,b.y-a.y)||1;
pts.push({x:b.x+(b.x-a.x)/l*half*2.5,y:b.y+(b.y-a.y)/l*half*2.5});
}
return{pts,half,pool,seed:sd,mouth:{x:sx,y:sy},source:mt};
}
const riverCache=new Map();
function riversOf(isl){
const key=isl.id+'|'+isl.seed+'|'+Math.round(isl.r);
let list=riverCache.get(key);
if(list)return list;
list=[];
const sd=isl.seed,mts=mountainsOf(isl);
const want=1+(hs(sd,910)>.3?1:0)+(hs(sd,911)>.7?1:0),start=hs(sd,912)*4|0;
for(let j=0;j<mts.length&&list.length<want;j++){
const mt=mts[(start+j)%mts.length],n=list.length,lake=hs(sd,920+j)<(n?.55:.25);
for(let a=0;a<60;a++){
const rv=buildRiver(isl,mt,list,n,a<30?lake:!lake,a);
if(rv){list.push(rv);break}
}
}
if(riverCache.size>24)riverCache.clear();
riverCache.set(key,list);
return list;
}
/* русло с неровными берегами + длины для движения по течению */
const geoCache=new WeakMap();
function geoOf(rv){
let G=geoCache.get(rv);
if(G)return G;
const pts=rv.pts,len=[0],nrm=[],wid=[];
pts.forEach((p,i)=>{
const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)];
const dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy)||1;
nrm.push([-dy/L,dx/L]);
if(i)len.push(len[i-1]+Math.hypot(p.x-pts[i-1].x,p.y-pts[i-1].y));
wid.push(rv.half*(.82+Math.min(1,len[i]/260)*.14+noise(rv.seed+31,len[i]/90,1)*.34+noise(rv.seed+32,len[i]/27,2)*.12));
});
G={pts,len,nrm,wid,total:len[len.length-1]};
geoCache.set(rv,G);
return G;
}
/* точка на расстоянии d по течению; f=-1..1 поперёк русла */
function along(G,d,f){
let lo=0,hi=G.len.length-1;
while(hi-lo>1){const m=(lo+hi)>>1;if(G.len[m]<=d)lo=m;else hi=m}
const t=(d-G.len[lo])/((G.len[hi]-G.len[lo])||1),a=G.pts[lo],b=G.pts[hi];
const w=G.wid[lo]+(G.wid[hi]-G.wid[lo])*t,n=G.nrm[lo],n2=G.nrm[hi];
return{x:a.x+(b.x-a.x)*t+(n[0]+(n2[0]-n[0])*t)*w*f,y:a.y+(b.y-a.y)*t+(n[1]+(n2[1]-n[1])*t)*w*f};
}
/* контур русла; k — доля ширины, grow — припуск в пикселях */
function channel(g,G,k,grow,dy){
g.beginPath();
const P=(i,s)=>{const w=(G.wid[i]*k+grow)*s;return[G.pts[i].x+G.nrm[i][0]*w,G.pts[i].y+G.nrm[i][1]*w+(dy||0)]};
for(let i=0;i<G.pts.length;i++){const[x,y]=P(i,1);i?g.lineTo(x,y):g.moveTo(x,y)}
for(let i=G.pts.length-1;i>=0;i--){const[x,y]=P(i,-1);g.lineTo(x,y)}
g.closePath();
}
function lakeShape(g,P,k,grow,dy){
g.beginPath();
for(let i=0;i<=28;i++){
const a=i/28*TAU,j=.86+noise(P.seed,(i%28)*.45,5)*.3;
const x=P.x+Math.cos(a)*(P.rx*k*j+grow),y=P.y+Math.sin(a)*(P.ry*k*j+grow*.8)+(dy||0);
i?g.lineTo(x,y):g.moveTo(x,y);
}
g.closePath();
}
/* берега и глубина всех водоёмов слой за слоем — устья сливаются без швов */
function drawBeds(g,list){
for(const[col,k,grow,dy]of[['rgba(120,160,196,.20)',1,15,3],['rgba(140,178,210,.35)',1,9,2],['#ffffff',1,6,-1],
['#6f8a9c',1,2,0],['#63b9cc',1,0,2],['#3897b8',.84,0,3],['#23769f',.66,0,3],['#175c87',.46,0,3],['#104a74',.24,0,3]]){
g.fillStyle=col;
for(const rv of list){
channel(g,geoOf(rv),k,grow,dy);g.fill();
if(rv.pool){lakeShape(g,rv.pool,k,grow,dy);g.fill()}
}
}
/* камешки вдоль кромки */
for(const rv of list){
const G=geoOf(rv),sd=rv.seed;
for(let i=0;i<G.total/12;i++){
const p=along(G,hs(sd,7000+i)*G.total,(i%2?1:-1)*(1.04+hs(sd,7100+i)*.12)),rr=1.5+hs(sd,7200+i)*3.5;
if(rv.pool&&Math.hypot(p.x-rv.pool.x,(p.y-rv.pool.y)*1.8)<rv.pool.rx*1.2)continue;
g.fillStyle=i%3?'#566978':'#8fa1ae';
g.beginPath();g.ellipse(p.x,p.y,rr,rr*.65,0,0,TAU);g.fill();
g.fillStyle='#f6fbff';
g.beginPath();g.ellipse(p.x-rr*.15,p.y-rr*.4,rr*.7,rr*.3,0,0,TAU);g.fill();
}
}
}
/* бесшовный тайл ряби */
function ripples(key,count,color,lw){
return sprite('water|'+key,256,256,c=>{
c.lineCap='round';c.strokeStyle=color;
for(let i=0;i<count;i++){
const x=hs(key,i)*256,y=hs(key,i+500)*256,l=8+hs(key,i+900)*22,b=(hs(key,i+1300)-.5)*11;
c.lineWidth=lw*(.5+hs(key,i+1700));
for(const ox of[-256,0,256])for(const oy of[-256,0,256]){
c.beginPath();c.moveTo(x+ox-l/2,y+oy);c.quadraticCurveTo(x+ox,y+oy+b,x+ox+l/2,y+oy);c.stroke();
}
}
});
}
/* два слоя ряби плывут с разной скоростью — вода «дышит» */
function shimmer(g,t,x0,y0,w,h){
[[ripples(71,70,'rgba(8,48,84,.55)',3),34,5,.8],[ripples(72,55,'rgba(186,236,250,.55)',1.6),58,-7,.75]].forEach(([tile,speed,swing,a])=>{
g.save();
const ox=Math.sin(t*.7)*swing,oy=(t*speed)%256;
g.translate(ox,oy);g.globalAlpha*=a;
g.fillStyle=g.createPattern(tile,'repeat');
g.fillRect(x0-ox,y0-oy,w,h);
g.restore();
});
}
function glint(g,x,y,a){
const s=2+a*4;
g.strokeStyle='rgba(255,255,255,'+a+')';g.lineWidth=1.1;
g.beginPath();g.moveTo(x-s,y);g.lineTo(x+s,y);g.moveTo(x,y-s*.55);g.lineTo(x,y+s*.55);g.stroke();
}
function drawFlow(g,rv,t){
const G=geoOf(rv),sd=rv.seed;
let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
for(const p of G.pts){x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y)}
g.save();
channel(g,G,1,-2);g.clip();
shimmer(g,t,x0-60,y0-60,x1-x0+120,y1-y0+120);
g.lineCap='round';
/* струи течения: в середине быстрее, у берегов медленнее */
const n=Math.min(120,Math.round(G.total/11));
for(let i=0;i<n;i++){
const f=(hs(sd,4000+i)-.5)*1.6,speed=(46+hs(sd,4100+i)*26)*(1.35-Math.abs(f));
const d=(hs(sd,4200+i)*G.total+t*speed)%G.total,l=12+hs(sd,4300+i)*30;
const wob=k=>f+Math.sin((d+k)*.035+i)*.07;
const a=along(G,d,wob(0)),b=along(G,Math.min(G.total,d+l/2),wob(l/2)),c=along(G,Math.min(G.total,d+l),wob(l));
g.strokeStyle='rgba(205,242,255,'+(.14+.34*Math.abs(Math.sin(t*1.3+i)))+')';
g.lineWidth=.8+hs(sd,4400+i)*1.6;
g.beginPath();g.moveTo(a.x,a.y);g.quadraticCurveTo(b.x,b.y,c.x,c.y);g.stroke();
}
/* пена у берегов */
g.fillStyle='rgba(244,252,255,.8)';
for(let i=0;i<n;i++){
const d=(hs(sd,5200+i)*G.total+t*(12+hs(sd,5300+i)*14))%G.total;
const f=(i%2?1:-1)*(.84+hs(sd,5400+i)*.1+Math.sin(t*2+i)*.025),p=along(G,d,f);
g.beginPath();g.ellipse(p.x,p.y,1+hs(sd,5500+i)*2.6,.8+hs(sd,5600+i)*1.4,0,0,TAU);g.fill();
}
/* льдины плывут и покачиваются */
for(let i=0;i<Math.min(8,G.total/90);i++){
const d=(hs(sd,950+i)*G.total+t*(30+hs(sd,955+i)*10))%G.total;
const f=(hs(sd,960+i)-.5)*1.1+Math.sin(t*.6+i)*.05,p=along(G,d,f),rr=4+hs(sd,970+i)*6;
const rot=t*(hs(sd,975+i)-.5)*.7+i;
const floe=(dy,col)=>{g.fillStyle=col;g.beginPath();
for(let j=0;j<6;j++){const a=j/6*TAU+rot,m=.7+hs(sd,i*7+j)*.6,x=p.x+Math.cos(a)*rr*m,y=p.y+dy+Math.sin(a)*rr*m*.6;j?g.lineTo(x,y):g.moveTo(x,y)}
g.closePath();g.fill()};
floe(3,'rgba(110,190,220,.75)');floe(0,'#f4fbff');
}
/* солнечные блики вспыхивают и гаснут */
for(let i=0;i<Math.min(55,n);i++){
const phase=t*(.5+hs(sd,6100+i)*.7)+hs(sd,6200+i)*7,cyc=Math.floor(phase);
const a=Math.pow(Math.sin((phase-cyc)*Math.PI),6);
if(a<.05)continue;
const p=along(G,hs(sd+cyc%97,6300+i)*G.total,(hs(sd+cyc%89,6400+i)-.5)*1.5);
glint(g,p.x,p.y,a);
}
g.restore();
}
/* озеро: круги на воде, блики, лёд у берега */
function drawLake(g,P,t){
g.save();lakeShape(g,P,1,-2,1);g.clip();
g.globalAlpha*=.7;shimmer(g,t*.25,P.x-P.rx*1.5,P.y-P.ry*1.5,P.rx*3,P.ry*3);g.globalAlpha/=.7;
for(let i=0;i<4;i++){
const k=(t*.22+i/4)%1;
g.strokeStyle='rgba(205,242,255,'+(.5*(1-k))+')';g.lineWidth=1.4;
g.beginPath();g.ellipse(P.x,P.y-P.ry*.35,P.rx*k,P.ry*k,0,0,TAU);g.stroke();
}
for(let i=0;i<7;i++){
const a=hs(P.seed,40+i)*TAU,x=P.x+Math.cos(a)*P.rx*.78,y=P.y+Math.sin(a)*P.ry*.78+Math.sin(t+i)*1.5,q=5+hs(P.seed,50+i)*9;
g.fillStyle='rgba(232,247,255,.85)';
g.beginPath();g.ellipse(x,y,q,q*.45,a,0,TAU);g.fill();
}
for(let i=0;i<10;i++){
const a=Math.pow(Math.max(0,Math.sin(t*(.8+hs(P.seed,60+i))+i*2)),8);
if(a>.05)glint(g,P.x+(hs(P.seed,70+i)-.5)*P.rx*1.4,P.y+(hs(P.seed,80+i)-.5)*P.ry*1.4,a);
}
g.restore();
}
function distSeg(px,py,ax,ay,bx,by){
const abx=bx-ax,aby=by-ay,L2=abx*abx+aby*aby||1;
const t=clamp(((px-ax)*abx+(py-ay)*aby)/L2,0,1);
return Math.hypot(px-(ax+abx*t),py-(ay+aby*t));
}
function nearPath(pts,x,y,pad){
for(let i=0;i<pts.length-1;i++)
if(distSeg(x,y,pts[i].x,pts[i].y,pts[i+1].x,pts[i+1].y)<pad)return true;
return false;
}
/* pad — запас сверх половины ширины реки */
const nearRiver=(isl,x,y,pad)=>riversOf(isl).some(rv=>nearPath(rv.pts,x,y,rv.half*1.2+pad)||
(rv.pool&&Math.hypot((x-rv.pool.x)/(rv.pool.rx+pad),(y-rv.pool.y)/(rv.pool.ry+pad))<1.1));
/* ---------- спрайты запекаются один раз и кэшируются ---------- */
const spriteCache=new Map();
function sprite(key,w,h,paint){
let c=spriteCache.get(key);
if(!c){
c=document.createElement('canvas');c.width=Math.ceil(w);c.height=Math.ceil(h);
paint(c.getContext('2d'));
if(spriteCache.size>80)spriteCache.delete(spriteCache.keys().next().value);
spriteCache.set(key,c);
}
return c;
}
/* шум значений для рельефа */
function noise(sd,x,y){
const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
const v=(a,b)=>hs(sd,a*57.31+b*131.7+11);
const u=fx*fx*(3-2*fx),w=fy*fy*(3-2*fy);
return (v(ix,iy)*(1-u)+v(ix+1,iy)*u)*(1-w)+(v(ix,iy+1)*(1-u)+v(ix+1,iy+1)*u)*w;
}
const mix=(a,b,t)=>'rgb('+a.map((v,i)=>Math.round(v+(b[i]-v)*t)).join(',')+')';
/* ============================================================
ГОРА · сетка высот, гребни и кулуары, снег/скала по уклону
============================================================ */
const MW=1.18,MD=.46;
function heightFn(sd,summits){
const tops=[[(hs(sd,1)-.5)*.16,-.08,1,1]];
for(let i=1;i<summits;i++){
const side=i%2?-1:1;
tops.push([side*(.28+hs(sd,i+3)*.30),(hs(sd,i+9)-.55)*.45,.48+hs(sd,i+15)*.30,.55+hs(sd,i+21)*.15]);
}
const height=(u,v)=>{
const wu=u+(noise(sd,u*3+7,v*3)-.5)*.20,wv=v+(noise(sd,u*3,v*3+9)-.5)*.20;
let z=0;
for(const[tu,tv,th,tr]of tops){
const du=wu-tu,dv=wv-tv,d=Math.hypot(du,dv)/tr;
if(d>=1)continue;
const a=Math.atan2(dv,du);
const rid=1-Math.abs(noise(sd+th*99,a*2.6+9,d*1.6)*2-1); /* радиальные гребни */
const q=th*Math.pow(1-d,1.25)*(1+(rid-.62)*.55*Math.min(1,d*2.4));
if(q>z)z=q;
}
const fine=(noise(sd+5,u*9,v*9)-.5)*.06+(noise(sd+8,u*19,v*19)-.5)*.025;
const edge=clamp((1-Math.hypot(u,v))*4,0,1);
return Math.max(0,z+fine*Math.min(1,z*4))*edge;
};
return height;
}
/* радиус подножия по 48 направлениям — ровно то, что нарисовано */
const footCache=new Map();
function footOf(p){
const key=p.seed+'|'+(p.peaks||3);
let F=footCache.get(key);
if(!F){
const height=heightFn(p.seed,p.peaks||3),raw=[];
for(let i=0;i<48;i++){
const a=i/48*TAU;let d=1;
while(d>.12&&height(Math.cos(a)*d,Math.sin(a)*d)<.075)d-=.02;
raw.push(d);
}
F=raw.map((d,i)=>(raw[(i+47)%48]+d*2+raw[(i+1)%48])/4);
if(footCache.size>64)footCache.clear();
footCache.set(key,F);
}
return F;
}
function paintMountain(g,sd,r,h,summits,S){
const N=52;
const height=heightFn(sd,summits);
const V=[];
for(let j=0;j<=N;j++){
V[j]=[];
for(let i=0;i<=N;i++){
const u=(i+(hs(sd,i*71+j)-.5)*.6)/N*2-1,v=(j+(hs(sd,i+j*89)-.5)*.6)/N*2-1;
V[j][i]=[u*r*MW,v*r*MD,height(u,v)*h];
}
}
const ox=g.canvas.width/2,oy=(h*1.12)*S;
const Lx=-.72,Ly=.30,Lz=.62,LL=Math.hypot(Lx,Ly,Lz);
const tri=(a,b,c,k)=>{
const zm=(a[2]+b[2]+c[2])/3/h;
if(zm<.006)return;
const ax=b[0]-a[0],ay=(b[1]-a[1])*2,az=b[2]-a[2],bx=c[0]-a[0],by=(c[1]-a[1])*2,bz=c[2]-a[2];
let nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
const L=Math.hypot(nx,ny,nz)||1;
if(nz<0){nx=-nx;ny=-ny;nz=-nz}
nx/=L;ny/=L;nz/=L;
const lit=clamp((nx*Lx+ny*Ly+nz*Lz)/LL*1.15+.08,0,1);
const cu=(a[0]+b[0]+c[0])/3,cv=(a[1]+b[1]+c[1])/3;
const patch=noise(sd+13,cu/r*7,cv/r*16)*.6+noise(sd+17,cu/r*17,cv/r*30)*.4;
const rock=nz<.60&&patch+(.60-nz)*.45>.63&&zm>.10;
let col=rock?mix([48,59,74],[142,152,164],lit):mix([124,152,184],[255,255,255],Math.pow(lit,.8));
if(zm<.12&&!rock)col=mix([231,240,248],col.match(/\d+/g).map(Number),zm/.12);
g.fillStyle=g.strokeStyle=col;g.lineWidth=.7;
g.beginPath();
[a,b,c].forEach((p,i)=>{const x=ox+p[0]*S,y=oy+(p[1]-p[2])*S;i?g.lineTo(x,y):g.moveTo(x,y)});
g.closePath();g.fill();g.stroke();
};
for(let j=0;j<N;j++)for(let i=0;i<N;i++){
const a=V[j][i],b=V[j][i+1],c=V[j+1][i+1],d=V[j+1][i];
if((i+j)%2){tri(a,b,d);tri(b,c,d)}else{tri(a,b,c);tri(a,c,d)}
}
}
/* ледяной грот, из которого вытекает река */
function paintGrotto(g,x,y,half,sd){
const path=pts=>{g.beginPath();pts.forEach(([u,v],i)=>{const px=x+u*half,py=y+v*half;i?g.lineTo(px,py):g.moveTo(px,py)});g.closePath()};
const poly=(pts,col)=>{g.fillStyle=col;path(pts);g.fill()};
const j=i=>(hs(sd,i+90)-.5)*.16;
/* тёмный проход: книзу растворяется в воде */
const shade=g.createLinearGradient(0,y-half,0,y+half*.45);
shade.addColorStop(0,'rgba(14,34,52,1)');shade.addColorStop(.45,'rgba(18,58,84,.85)');shade.addColorStop(1,'rgba(20,84,120,0)');
poly([[-1.14,.45],[-1.08,-.3],[-.6,-.7+j(6)],[-.12,-1.05+j(7)],[.4,-.74+j(8)],[1.08,-.35],[1.14,.45]],shade);
/* скалы только по бокам и сверху — русло внизу открыто */
poly([[-1.62,.1],[-1.3,-.62+j(1)],[-.72,-.84+j(2)],[-.2,-1.38+j(3)],[-.12,-1.02+j(7)],[-.6,-.68+j(6)],[-1.08,-.28],[-1.12,.1]],'#b4c3d3');
poly([[1.62,.1],[.96,-.9+j(5)],[.36,-1.06+j(4)],[-.2,-1.38+j(3)],[-.12,-1.02+j(7)],[.4,-.72+j(8)],[1.08,-.33],[1.12,.1]],'#8d9dac');
/* снег на уступах */
poly([[-1.32,-.6+j(1)],[-.72,-.86+j(2)],[-.2,-1.45+j(3)],[.36,-1.1+j(4)],[1.02,-.92+j(5)],[.34,-.92],[-.16,-1.18],[-.64,-.7]],'#fbfdff');
}
/* вырез в горе по руслу: снежная кромка подножия не лежит на воде */
function cutRivers(g,cuts,X,Y,size){
for(const c of cuts){
g.beginPath();g.rect(X-size,Y-size,size*2,size*2);
c.forEach(([x,y],i)=>i?g.lineTo(X+x,Y+y):g.moveTo(X+x,Y+y));
g.closePath();g.clip('evenodd');
}
}
function peakCollide(x,y,pr,p,cx,cy){
const dx=x-cx,dy=y-cy,d=Math.hypot(dx,dy);
const a=Math.atan2(dy/MD,dx/MW),F=footOf(p);
const k=((a/TAU+1)%1)*48,i=Math.floor(k)%48,q=F[i]+(F[(i+1)%48]-F[i])*(k-Math.floor(k));
const edge=Math.hypot(Math.cos(a)*q*p.r*MW,Math.sin(a)*q*p.r*MD),min=edge+pr*.6;
if(d>=min)return null;
if(d<.001)return{x:cx,y:cy+min};
return{x:cx+dx/d*min,y:cy+dy/d*min};
}
R.registerProp('snow_peak',{
ground:true,canopy:true,stone:true,tall:true,
shadow(p){return{w:p.r*1.1,h:p.h*.55,d:.9}},
drawShadow(g,X,Y,p,F){
const col=F.shadow,r=p.r,h=p.h;
utils.softEllipse(g,X+h*LIGHT.x*.30,Y+4+h*LIGHT.y*.30,r*1.15+h*.10,r*.42+h*.05,.18,.20,col);
utils.softEllipse(g,X,Y+3,r*.95,r*.30,0,.26,col);
},
base(g,p,X,Y,F){
const r=p.r;
utils.softEllipse(g,X,Y+2,r*1.25,r*.48,0,.20,'120,152,186');
},
top(g,p,X,Y,F){
const r=p.r,h=p.h,S=1.6;
const W=r*MW*2.1*S,H=(h*1.12+r*MD*1.1)*S;
const img=sprite('m|'+p.seed+'|'+Math.round(r)+'|'+Math.round(h),W,H,
c=>paintMountain(c,p.seed,r,h,p.peaks||3,S));
g.save();cutRivers(g,p.cuts||[],X,Y,r*4);
g.drawImage(img,X-img.width/S/2,Y-h*1.12,img.width/S,img.height/S);
g.restore();
for(const m of p.mouths||[])paintGrotto(g,X+m.dx,Y+m.dy,m.half,p.seed);
},
box(p){return{x:p.r*1.2,y0:-p.h*1.08,y1:p.r*.46}},
collide:peakCollide,
hit(x,y,pr,p,cx,cy,o){
if(o.checkHeights&&o.z>p.h*.6)return false;
return !!peakCollide(x,y,pr,p,cx,cy);
},
topH(p){return p.h}
});
/* ============================================================
ЕЛЬ · стройная, из отдельных лап, с лёгким инеем
Коллизия: узкий ствол + широкая «юбка» нижних лап.
============================================================ */
function paintFir(c,v){
const tiers=13;
for(let i=0;i<tiers;i++){
const t=i/(tiers-1),y=292-t*232,half=(78-t*66)*(.9+hs(v,i)*.2);
const top=y-46+t*14;
for(const side of[-1,1]){
c.fillStyle=side<0?mix([34,82,58],[58,112,78],t):mix([12,42,34],[26,68,50],t);
c.beginPath();c.moveTo(100,top);
/* верхний скат лапы, затем зубчатый нижний край обратно к стволу */
c.quadraticCurveTo(100+side*half*.35,y-14,100+side*half,y+hs(v,i*13)*8);
const teeth=4;
for(let k=teeth-1;k>=0;k--){
const x=100+side*half*k/teeth;
c.lineTo(x+side*half/teeth*.55,y-3-hs(v,i*7+k)*3);
c.lineTo(x,y+2+hs(v,i*13+k+1)*8);
}
c.closePath();c.fill();
}
/* иней на освещённой стороне */
c.strokeStyle='rgba(232,244,252,.75)';c.lineWidth=2.6;c.lineCap='round';
for(let k=1;k<=3;k++){
if(hs(v,i*7+k+40)<.35)continue;
const f=.25+k*.2,x=100-half*f,yy=top+(y-top)*f;
c.beginPath();c.moveTo(x-4,yy+2);c.lineTo(x+9,yy-5);c.stroke();
}
}
c.fillStyle='#e8f3fb';
c.beginPath();c.moveTo(100,10);c.lineTo(107,42);c.lineTo(93,42);c.closePath();c.fill();
}
/* сугроб: мягкие наплывы без контура, растворяются в снегу.
   front=false — широкий намёт под деревом, true — присыпка перед стволом */
function snowLobe(c,x,y,rx,ry,rot,rgb,a,core){
c.save();c.translate(x,y);c.rotate(rot);c.scale(rx,ry);
const g=c.createRadialGradient(0,0,0,0,0,1);
g.addColorStop(0,'rgba('+rgb+','+a+')');g.addColorStop(core,'rgba('+rgb+','+a+')');g.addColorStop(1,'rgba('+rgb+',0)');
c.fillStyle=g;c.beginPath();c.arc(0,0,1,0,TAU);c.fill();c.restore();
}
function paintDrift(c,v,front){
let n=0;const rnd=()=>hs(v+1.7,++n*13.1+(front?500:0));
const type=v%6; /* купол, намёт ветром, два горба, широкий пласт, гребень, малый ком */
const wind=v%12<6?1:-1;
const shapes=[
[[0,56,62]],
[[-30,50,48],[24,24,72],[70,11,50]],
[[-48,46,46],[40,34,50]],
[[-50,20,66],[6,27,70],[58,17,60]],
[[-64,16,40],[-22,34,40],[20,52,38],[66,22,44]],
[[24,30,42]]
];
const bumps=shapes[type].map(([x,h,w])=>[150+(x*wind)*(front?.6:1)+(rnd()-.5)*22,h*(front?.5:1)*(.8+rnd()*.4),w*(front?.62:1)*(.85+rnd()*.3)]);
const base=front?96:90;
const top=x=>{let y=0;for(const[bx,h,w]of bumps){const d=(x-bx)/w;if(Math.abs(d)<1)y=Math.max(y,h*Math.pow(1-d*d,.8))}
return y};
let x0=300,x1=0;for(const[bx,,w]of bumps){x0=Math.min(x0,bx-w);x1=Math.max(x1,bx+w)}
x0=Math.max(8,x0);x1=Math.min(292,x1);
const ripple=rnd()*7;
const mound=()=>{c.beginPath();c.moveTo(x0,base);
for(let x=x0;x<=x1;x+=4)c.lineTo(x,base-top(x)-Math.sin(x*.09+ripple)*2*Math.min(1,top(x)/12));
c.lineTo(x1,base);
c.bezierCurveTo(x1-(x1-x0)*.2,base+22+rnd()*8,x0+(x1-x0)*.25,base+26,x0,base);
c.closePath()};
/* тень за наплывом, со стороны от света */
snowLobe(c,(x0+x1)/2+16,base+2,(x1-x0)*.56,front?16:26,0,'112,146,188',front?.3:.4,.5);
mound();
const g=c.createLinearGradient(x0,base-60,x1,base+16);
g.addColorStop(0,'#ffffff');g.addColorStop(.45,'#f4f9fe');g.addColorStop(.8,'#cbdcee');g.addColorStop(1,'#b4cbe4');
c.fillStyle=g;c.fill();
c.save();mound();c.clip();
for(const[bx,h,w]of bumps){
snowLobe(c,bx+w*.55,base-h*.25,w*.5,h*.85,0,'128,164,206',.5,.2);
snowLobe(c,bx-w*.28,base-h*.72,w*.5,h*.34,-.2,'255,255,255',1,.45);
}
c.restore();
/* низ растворяется в снежном покрове — наплыв не «висит» */
c.save();c.globalCompositeOperation='destination-out';
const fade=c.createLinearGradient(0,base,0,base+24);
fade.addColorStop(0,'rgba(0,0,0,0)');fade.addColorStop(1,'rgba(0,0,0,1)');
c.fillStyle=fade;c.fillRect(0,base,300,160-base);c.restore();
/* крупинки и комья */
const bits=2+(rnd()*7|0);
for(let i=0;i<bits;i++){
const x=55+rnd()*190,y=88+rnd()*20,q=1.5+rnd()*(type===2?5:3);
snowLobe(c,x+2,y+1.5,q*1.3,q*.8,0,'120,156,196',.55,.5);
snowLobe(c,x,y,q,q*.65,0,'255,255,255',1,.75);
}
if(front)return;
/* из части сугробов торчат сухая трава, камешки или веточка */
const extra=v%6;
c.lineCap='round';
if(extra===1||extra===4)for(let k=0;k<2;k++){
const x=70+rnd()*160,y=84+rnd()*16;
for(let i=0;i<6;i++){c.strokeStyle=i%2?'#8d7a55':'#b39d6c';c.lineWidth=1.6;
c.beginPath();c.moveTo(x+i*2,y);c.quadraticCurveTo(x+i*3-6,y-10,x+(i-3)*5+wind*5,y-12-rnd()*12);c.stroke()}
}
if(extra===2)for(let i=0;i<3;i++){
const x=65+rnd()*170,y=88+rnd()*16,q=4+rnd()*6;
c.fillStyle='#66788b';c.beginPath();c.ellipse(x,y,q,q*.6,0,0,TAU);c.fill();
snowLobe(c,x-1,y-q*.35,q*.85,q*.35,0,'255,255,255',1,.7);
}
if(extra===5){
const x=75+rnd()*130,y=98;
c.strokeStyle='#5d4535';c.lineWidth=2.4;
c.beginPath();c.moveTo(x,y);c.lineTo(x+wind*34,y-7);c.moveTo(x+wind*16,y-3);c.lineTo(x+wind*24,y-13);c.stroke();
}
}
/* рисует сугроб дерева; p.drift сужает его у края острова */
function drawDrift(g,p,X,Y,front){
const k=p.drift===undefined?1:p.drift;
if(!k)return;
const v=Math.floor(hs(p.seed,9)*24);
const dw=p.w*(.98+hs(p.seed,3)*.34)*k;
const img=sprite((front?'driftF|':'driftB|')+v,300,160,c=>paintDrift(c,v,front));
g.drawImage(img,X-dw/2,Y-dw*(front?90:84)/300,dw,dw*160/300);
}
R.registerProp('snow_fir',{
ground:true,canopy:true,tree:true,
shadow(p){return{w:p.w*.5,h:p.h*.9,d:.9}},
drawShadow(g,X,Y,p){
drawDrift(g,p,X,Y,false);
/* силуэт ели, уложенный на снег по направлению света */
const h=p.h,w=p.w,v=(p.seed|0)%6,L=Math.hypot(LIGHT.x,LIGHT.y)||1;
const dx=LIGHT.x/L,dy=LIGHT.y/L,len=.62;
let nx=-dy,ny=dx;
if(nx<0){nx=-nx;ny=-ny}
const img=sprite('firShadow|'+v,75,120,c=>{
const full=document.createElement('canvas');full.width=200;full.height=320;
paintFir(full.getContext('2d'),v);
const f=full.getContext('2d');
f.globalCompositeOperation='source-in';f.fillStyle='rgb(62,96,142)';f.fillRect(0,0,200,320);
c.drawImage(full,0,0,75,120); /* уменьшенная копия даёт мягкий край */
});
g.save();
g.globalAlpha*=.27;
g.transform(nx,ny,-dx*len,-dy*len,X,Y);
g.drawImage(img,-w*.62,-h*1.0,w*1.24,h*1.04);
g.restore();
utils.softEllipse(g,X+dx*w*.08,Y+dy*w*.04+1,w*.5,w*.19,0,.26,'62,96,142');
},
base(g,p,X,Y,F){
const h=p.h,trunk=p.trunk||Math.max(5,h*.08);
const sw=C().reduceMotion?0:Math.sin((C().tm||0)*.8+(p.sway||0))*.03;
const tg=g.createLinearGradient(X-trunk,0,X+trunk,0);
tg.addColorStop(0,shade(F.trunk,-.32));tg.addColorStop(.5,F.trunk);tg.addColorStop(1,shade(F.trunk,.16));
g.strokeStyle=tg;g.lineCap='butt';g.lineWidth=trunk;
g.beginPath();g.moveTo(X,Y);
g.quadraticCurveTo(X+(p.lean||0)*h*.4,Y-h*.4,X+(p.lean||0)*h+sw*h,Y-h*.72);g.stroke();
drawDrift(g,p,X,Y,true);
},
top(g,p,X,Y){
const h=p.h,w=p.w,v=(p.seed|0)%6;
const sw=C().reduceMotion?0:Math.sin((C().tm||0)*.8+(p.sway||0))*.018;
const img=sprite('fir|'+v,300,480,c=>{c.scale(1.5,1.5);paintFir(c,v)});
g.save();
g.translate(X,Y);g.transform(1,0,-(sw+(p.lean||0)*.6),1,0,0);
g.drawImage(img,-w*.62,-h*1.04,w*1.24,h*1.02);
g.restore();
},
box(p){return{x:p.w*.9,y0:-p.h*1.12,y1:-p.h*.10}},
collide(x,y,pr,p,cx,cy){
let rx=x,ry=y;
const zones=[[cx,cy,(p.cr||6)+2,.62],[cx,cy-p.h*.10,p.w*.30,.5]];
for(const[zx,zy,zr,sy]of zones){
const minD=zr+pr,dx=rx-zx,dy=(ry-zy)/sy,d=Math.hypot(dx,dy);
if(d<minD){
const nx=d>.001?dx/d:1,ny=d>.001?dy/d:0,push=minD-d;
rx+=nx*push;ry+=ny*push*sy;
}
}
return(rx!==x||ry!==y)?{x:rx,y:ry}:null;
},
topH(p){return p.h}
});
/* ============================================================
СНЕЖНЫЙ КАМЕНЬ · гранёный валун в снежной шапке
============================================================ */
R.registerProp('snow_rock',{
ground:true,canopy:false,stone:true,
shadow(p){return{w:p.r,h:p.r*.5,d:.8}},
base(g,p,X,Y,F){
const r=p.r,h=p.h||r*.7,sd=p.seed,n=9,pts=[];
utils.softEllipse(g,X+r*.25,Y+2,r*1.15,r*.42,0,.28,F.shadow);
for(let i=0;i<n;i++){
const a=i/n*TAU,j=.82+hs(sd,i+3)*.36;
pts.push([X+Math.cos(a)*r*j,Y-h*.30+Math.sin(a)*h*.62*j]);
}
const cx=X-r*.15,cy=Y-h*.62;
for(let i=0;i<n;i++){
const a=pts[i],b=pts[(i+1)%n],m=(i+.5)/n*TAU;
const lit=clamp(.5-Math.cos(m)*.35-Math.sin(m)*.45+(hs(sd,i+20)-.5)*.25,0,1);
const snow=Math.sin(m)<-.25;
g.fillStyle=g.strokeStyle=snow?mix([156,180,208],[255,255,255],lit):mix([52,64,78],[150,162,175],lit);
g.lineWidth=.6;
g.beginPath();g.moveTo(cx,cy);g.lineTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.closePath();g.fill();g.stroke();
}
}
});
/* ============================================================
КРАСНЫЙ КУСТ · тёплый акцент, как на референсе
============================================================ */
R.registerProp('snow_bush',{
ground:true,canopy:false,
shadow(p){return{w:p.r,h:p.r,d:.6}},
base(g,p,X,Y,F){
const r=p.r,sd=p.seed;
utils.softEllipse(g,X+r*.3,Y+1,r,r*.35,0,.25,F.shadow);
g.lineCap='round';
for(let i=0;i<22;i++){
const x=X+(hs(sd,i)-.5)*r*1.8,y=Y-r*.4-hs(sd,i+30)*r*1.5*(1-Math.abs(x-X)/r*.55);
g.strokeStyle='#6b3a34';g.lineWidth=1;
g.beginPath();g.moveTo(X,Y);g.lineTo(x,y);g.stroke();
g.fillStyle=['#8e2f3a','#b4414a','#cf6a6a'][i%3];
g.beginPath();g.arc(x,y,r*.14,0,TAU);g.fill();
}
}
});
/* ============================================================
ЛЕДЯНЫЕ КОЛОННЫ · друза вертикальных полупрозрачных кристаллов
============================================================ */
function paintIce(c,v){
const cr=[[-4,330,30],[-46,215,22],[42,250,24],[-72,120,17],[70,140,18],[-24,150,19],[20,105,17],[-52,70,14],[50,62,13]];
cr.forEach(([dx,hh,w],i)=>{
const x=150+dx,y=360+(i>4?16:i>2?8:0),H=hh*(.82+hs(v,i)*.3),lean=dx*.22+(hs(v,i+20)-.5)*14;
const tx=x+lean,ty=y-H,sh=ty+w*1.5;
const face=(pts,a,b)=>{const g=c.createLinearGradient(0,ty,0,y);g.addColorStop(0,a);g.addColorStop(1,b);c.fillStyle=g;
c.beginPath();pts.forEach(([px,py],k)=>k?c.lineTo(px,py):c.moveTo(px,py));c.closePath();c.fill()};
face([[x-w,y-6],[x-w*.75+lean,sh],[tx,ty],[x-w*.15+lean,sh+9],[x-w*.2,y+4]],'rgba(240,253,255,.97)','rgba(132,205,232,.92)');
face([[x-w*.2,y+4],[x-w*.15+lean,sh+9],[tx,ty],[x+w*.45+lean,sh+5],[x+w*.5,y+2]],'rgba(176,228,247,.95)','rgba(62,152,198,.93)');
face([[x+w*.5,y+2],[x+w*.45+lean,sh+5],[tx,ty],[x+w*.8+lean,sh+2],[x+w,y-6]],'rgba(108,180,218,.95)','rgba(30,100,150,.95)');
c.strokeStyle='rgba(255,255,255,.85)';c.lineWidth=1.8;
c.beginPath();c.moveTo(x-w*.2,y+2);c.lineTo(x-w*.15+lean,sh+9);c.lineTo(tx,ty);c.lineTo(x-w*.75+lean,sh);c.stroke();
c.strokeStyle='rgba(255,255,255,.4)';c.lineWidth=1.2;
for(let k=0;k<3;k++){const py=y-H*(.2+k*.2),px=x+lean*(y-py)/H;
c.beginPath();c.moveTo(px-w*.5,py);c.lineTo(px+w*.1,py-12-hs(v,i*5+k)*14);c.stroke()}
});
}
R.registerProp('ice_spike',{
ground:true,canopy:true,stone:true,tall:true,
shadow(p){return{w:p.r*1.2,h:p.h*.4,d:.7}},
drawShadow(g,X,Y,p,F){
utils.softEllipse(g,X+p.r*.3,Y+2,p.r*1.5,p.r*.55,0,.26,'40,110,160');
},
base(g,p,X,Y){
utils.softEllipse(g,X,Y,p.r*1.7,p.r*.65,0,.45,'120,210,240');
},
top(g,p,X,Y){
const v=(p.seed|0)%4,img=sprite('ice|'+v,300,400,c=>paintIce(c,v));
const s=p.h/330,left=X-150*s,top=Y-366*s;
g.drawImage(img,left,top,300*s,400*s);
const t=C().reduceMotion?0:(C().tm||0),a=Math.pow(Math.max(0,Math.sin(t*1.6+p.seed)),12);
if(a>.05){const gx=X-6*s,gy=Y-p.h*.88,q=5+a*7;
g.strokeStyle='rgba(255,255,255,'+a+')';g.lineWidth=1.3;
g.beginPath();g.moveTo(gx-q,gy);g.lineTo(gx+q,gy);g.moveTo(gx,gy-q);g.lineTo(gx,gy+q);g.stroke()}
},
box(p){return{x:p.r*1.4,y0:-p.h*1.1,y1:p.r*.5}},
collide(x,y,pr,p,cx,cy){
const rx=p.r*1.15+pr*.6,ry=p.r*.45+pr*.4;
const nx=(x-cx)/rx,ny=(y-cy)/ry,d=Math.hypot(nx,ny);
if(d>=1)return null;
if(d<.001)return{x:cx,y:cy+ry};
return{x:cx+nx/d*rx,y:cy+ny/d*ry};
},
hit(x,y,pr,p,cx,cy,o){
if(o.checkHeights&&o.z>p.h*.8)return false;
return !!this.collide(x,y,pr,p,cx,cy);
},
topH(p){return p.h}
});
/* ============================================================
БИОМ
============================================================ */
R.register({
id:'snow',
name:'Снежный остров',
icon:'❄',
lootBias:{cloth:12,wood:10,stone:8,rope:6,glass:5,
w_hat_beanie:4,w_top_hoodie:4,w_bot_pants:4,w_gloves_mittens:4,w_shoes_boots:3},
fauna:['snow_golem','ice_slug'],
palette:{leaf:'#1f5c3a',deep:'#123c28',lit:'#3a7d54',trunk:'#5b4232',
accent:'#ffd166',accent2:'#ff8fa8',ground:'#f4f8fc',soil:'#dfeaf3',
stone:'#9fb0bf',stone2:'#55636f',shadow:'70,96,122',canopy:'pine',moss:.2},
spritePal:['#123c28','#1f5c3a','#3a7d54','#f4f8fc'],
shore:['#f7fbfe',.94],
shapeAt(isl,a){return R.defaultShape(isl,a)+isl.r*.02*Math.sin(9*a+isl.seed*3.1)},
/* ---------- ковёр: снежные наносы, плато, река со льдинами ---------- */
bakeTerrain(isl,g,radius){
const sd=isl.seed;
/* мягкие снежные дюны и холодные впадины */
for(let i=0;i<44;i++){
const a=hs(sd,200+i)*TAU,d=radius*Math.sqrt(hs(sd,300+i))*.92;
const x=Math.cos(a)*d,y=Math.sin(a)*d*ISL_SQUASH,r=radius*(.08+hs(sd,400+i)*.16);
const gr=g.createRadialGradient(x,y,0,x,y,r);
gr.addColorStop(0,i%3?'rgba(255,255,255,.85)':'rgba(168,196,220,.26)');
gr.addColorStop(1,i%3?'rgba(255,255,255,0)':'rgba(168,196,220,0)');
g.fillStyle=gr;g.fillRect(x-r,y-r,r*2,r*2);
}
/* зернистость и мелкий рельеф снега */
for(let i=0;i<900;i++){
const a=hs(sd,1300+i)*TAU,d=radius*Math.sqrt(hs(sd,2300+i));
const x=Math.cos(a)*d,y=Math.sin(a)*d*ISL_SQUASH,s=1+hs(sd,3300+i)*3;
g.fillStyle=i%2?'rgba(130,164,196,.16)':'rgba(255,255,255,.95)';
g.beginPath();g.ellipse(x,y,s,s*.5,0,0,TAU);g.fill();
}
/* снежные искры */
g.fillStyle='rgba(255,255,255,.9)';
for(let i=0;i<60;i++){
const a=hs(sd,1100+i)*TAU,d=radius*Math.sqrt(hs(sd,1200+i))*.9;
const x=Math.cos(a)*d,y=Math.sin(a)*d*ISL_SQUASH;
g.fillRect(x,y,1.6,1.6);
}
},
/* ---------- диорамная плита + тени + растения ---------- */
drawIsland(g,isl,h,c){
const depth=26;
/* мягкая тень плиты на воде */
utils.softEllipse(g,h.cx,h.cy+depth+8,isl.r*1.02,isl.r*.28,0,.12,'40,62,84');
/* боковая стенка плиты: слои камня со светотенью */
const side=g.createLinearGradient(h.cx-isl.r,0,h.cx+isl.r,0);
side.addColorStop(0,'#a7b2bd');side.addColorStop(.55,'#86919e');side.addColorStop(1,'#56616f');
for(let y=depth;y>0;y-=2){
g.save();g.translate(0,y);h.shorePath(1);
g.fillStyle=y>depth-3?'#3f4955':side;g.fill();
if(y===10||y===18){g.fillStyle='rgba(40,50,62,.20)';g.fill()}
g.restore();
}
/* снежная кромка заново поверх стенки */
h.shorePath(1);g.fillStyle='#f7fbfe';g.fill();
h.shorePath(.94);g.strokeStyle='#d7e7f2';g.lineWidth=8;g.stroke();
g.save();h.shorePath(.94);g.clip();
const ext=isl.r*1.12;
g.drawImage(h.groundOf(isl).bake,h.cx-ext,h.cy-ext,ext*2,ext*2);
g.restore();
const list=riversOf(isl),t=C().reduceMotion?0:(C().tm||0);
g.save();h.shorePath(1);g.clip();g.translate(h.cx,h.cy);
drawBeds(g,list);
for(const rv of list){drawFlow(g,rv,t);if(rv.pool)drawLake(g,rv.pool,t)}
g.restore();
/* водопады там, где реки доходят до океана */
for(const rv of list){
if(rv.pool)continue;
const out=rv.pts.find((p,i)=>i>12&&coastDepth(isl,p.x,p.y)>=1);
if(!out)continue;
const a0=Math.atan2(out.y/ISL_SQUASH,out.x),arc=[];
for(let i=-24;i<=24;i++){
const a=a0+i*.006,d=coastR(isl,a),p={x:Math.cos(a)*d,y:Math.sin(a)*d*ISL_SQUASH};
if(nearPath(rv.pts,p.x,p.y,rv.half*1.02))arc.push({x:h.cx+p.x,y:h.cy+p.y});
}
if(arc.length<2)continue;
g.save();g.beginPath();
arc.forEach((p,i)=>i?g.lineTo(p.x,p.y-1):g.moveTo(p.x,p.y-1));
for(let i=arc.length-1;i>=0;i--)g.lineTo(arc[i].x,arc[i].y+depth+3);
g.closePath();
const water=g.createLinearGradient(0,h.cy+out.y-20,0,h.cy+out.y+depth+20);
water.addColorStop(0,'#2f8ab2');water.addColorStop(1,'#16567d');
g.fillStyle=water;g.fill();g.clip();
g.strokeStyle='rgba(225,247,255,.7)';g.lineWidth=1.6;g.lineCap='round';
for(let i=0;i<26;i++){
const e=arc[hs(rv.seed,8000+i)*arc.length|0];
const y=e.y+(t*(38+hs(rv.seed,8100+i)*30)+hs(rv.seed,8200+i)*40)%(depth+10)-6;
g.beginPath();g.moveTo(e.x,y);g.lineTo(e.x,y+4+hs(rv.seed,8300+i)*7);g.stroke();
}
g.restore();
g.fillStyle='rgba(240,251,255,.75)';
for(let i=0;i<12;i++){
const e=arc[hs(rv.seed,8400+i)*arc.length|0],k=(t*.9+hs(rv.seed,8500+i))%1;
g.beginPath();g.ellipse(e.x+(hs(rv.seed,8600+i)-.5)*14,e.y+depth+2+k*7,2+k*5,1.2+k*2.4,0,0,TAU);g.fill();
}
}
h.drawShadows();
h.drawDefaultProps();
},
decorateSprite(c,kind){
if(kind==='pine'){
for(let i=0;i<4;i++){
const y=240-i*48,w=112-i*20,top=y-88+i*4;
c.fillStyle='#ffffff';
c.beginPath();
c.moveTo(128,top);c.lineTo(128+w*.55,y-38);c.lineTo(128+w*.2,y-44);
c.lineTo(128,y-32);c.lineTo(128-w*.25,y-46);c.lineTo(128-w*.55,y-36);
c.fill();
}
}else{
c.fillStyle='#ffffff';
for(const[x,y,r]of[[108,88,34],[148,82,28],[82,116,20]]){
c.beginPath();c.arc(x,y,r,0,TAU);c.fill();
}
}
},
/* ---------- наполнение: хребет, река, ели, камни ---------- */
populate(isl,h){
const props=[];
const sd=isl.seed,area=h.area(isl),r=isl.r;
const push=(kind,x,y,o)=>props.push(Object.assign({
kind,ox:x,oy:y,seed:hs(sd,props.length*2.9+7)*997,cr:0,sy:.6,_fade:1
},o));
/* горы и гроты в истоках рек */
const m=mirror(isl),k=r*ISL_SQUASH,rivers=riversOf(isl);
mountainsOf(isl).forEach(mt=>{
const mouths=rivers.filter(rv=>rv.source.seed===mt.seed).map(rv=>({dx:rv.mouth.x-mt.x,dy:rv.mouth.y-mt.y,half:rv.half}));
const cuts=rivers.map(rv=>{
const G=geoOf(rv),left=[],right=[];
for(let i=0;i<G.pts.length&&G.len[i]<isl.r*.6;i++){
const p=G.pts[i],n=G.nrm[i],w=G.wid[i]+5,y=Math.max(p.y,rv.mouth.y-2);
if(p.y<rv.mouth.y-16)continue;
left.push([p.x+n[0]*w-mt.x,Math.max(y+n[1]*w,rv.mouth.y-2)-mt.y]);
right.push([p.x-n[0]*w-mt.x,Math.max(y-n[1]*w,rv.mouth.y-2)-mt.y]);
}
return left.concat(right.reverse());
});
push('snow_peak',mt.x,mt.y,{cuts,big:true,r:mt.r,h:mt.h,cr:mt.r*.42,sy:.5,peaks:mt.peaks,seed:mt.seed,mouths});
});
const treeH=(i,t)=>clamp(i.r*.34,235,300)*(.85+t*.35);
const onPeak=(x,y,pad)=>props.some(p=>p.kind==='snow_peak'&&Math.hypot(p.ox-x,(p.oy-y)*2)<p.r*.85+pad);
/* рощи елей + одиночные молодые ели */
h.scatterGroves(isl,props,push,{mainKind:'snow_fir',density:2.4});
h.scatterRange(isl,props,push,Math.round(area*1.2)+3,30200,.14,.86,(x,y,k)=>{
if(!h.inside(isl,x,y,.85)||!h.clear(isl,x,y))return;
if(onPeak(x,y,10))return;
const hh=treeH(isl,hs(sd,k+1));
push('snow_fir',x,y,{h:hh,w:hh*.62,trunk:hh*.08,cr:hh*.05,
tone:hs(sd,k+2),sway:hs(sd,k+3)*TAU,lean:(hs(sd,k+4)-.5)*.10});
});
/* плотные еловые группы, как на референсе */
[[-.42,.44,12],[-.62,.22,8],[.62,.28,10],[.34,-.04,7],[.80,.04,5],[.30,-.56,6],[-.20,.10,4],[-.20,.62,9]].forEach(([gx,gy,cnt],n)=>{
for(let j=0;j<cnt;j++){
const s=5000+n*40+j;
const x=m*gx*r+(hs(sd,s)-.5)*r*.24,y=gy*k+(hs(sd,s+400)-.5)*r*.15;
if(!h.inside(isl,x,y,.9)||onPeak(x,y,-r*.04))continue;
const hh=treeH(isl,hs(sd,s+800));
push('snow_fir',x,y,{h:hh,w:hh*.5,trunk:hh*.07,cr:hh*.05,sway:hs(sd,s+900)*TAU,lean:(hs(sd,s+950)-.5)*.06});
}
});
/* ледяные колонны: у подножий гор и вдоль берегов (раньше деревьев не нужны — деревья под ними уберём) */
[[-.52,-.08],[-.06,-.30],[.34,-.02],[.72,.22],[-.70,.30],[-.24,.22],[.54,.52],[-.10,.74]].forEach(([gx,gy],i)=>{
const x=m*gx*r+(hs(sd,7500+i)-.5)*r*.07,y=gy*k+(hs(sd,7600+i)-.5)*r*.04;
const rr=22+hs(sd,7700+i)*18;
if(!h.inside(isl,x,y,.86)||nearRiver(isl,x,y,rr*1.4))return;
if(props.some(p=>p.kind==='snow_peak'&&peakCollide(x,y,rr,p,p.ox,p.oy)))return;
push('ice_spike',x,y,{big:true,r:rr,h:rr*(3.4+hs(sd,7800+i)*1.4),cr:rr});
});
/* несколько красных кустов у переднего берега */
if(rivers[0]){
const G=geoOf(rivers[0]);
for(let i=0;i<3;i++){
const p=along(G,G.total*(.5+i*.07),1.9+hs(sd,6000+i)*.5);
if(h.inside(isl,p.x,p.y,.9))push('snow_bush',p.x,p.y,{r:10+hs(sd,6010+i)*5});
}
}
/* россыпи снежных камней у подножий и по острову */
h.scatterRange(isl,props,push,Math.round(area*2.0)+3,30600,.16,.86,(x,y,k)=>{
const cnt=2+(hs(sd,k+5)*2|0);
for(let j=0;j<cnt;j++){
const px=x+(hs(sd,k+j+6)-.5)*46,py=y+(hs(sd,k+j+9)-.5)*30;
const rr=5+hs(sd,k+j+12)*11;
if(h.inside(isl,px,py,.85)&&h.clear(isl,px,py))
push('snow_rock',px,py,{r:rr,h:rr*.7,cr:rr*.8,tone:hs(sd,k+j+15)});
}
});
/* подтягиваем мелкие ели (и из общих рощ), чистим воду, гроты и склоны */
for(const p of props)if(p.kind==='snow_fir'){
if(p.h<clamp(r*.34,235,300)*.85)p.h=treeH(isl,hs(sd,p.seed));
p.w=p.h*.5;p.trunk=p.h*.065;p.cr=p.h*.045;
}
const ice=props.filter(p=>p.kind==='ice_spike'),peaks=props.filter(p=>p.kind==='snow_peak');
const trees=[];
return props.filter(p=>{
if(p.kind==='snow_peak'||p.kind==='ice_spike')return true;
if(ice.some(q=>Math.hypot(q.ox-p.ox,(q.oy-p.oy)*1.6)<q.r*2+14))return false;
if(peaks.some(q=>peakCollide(p.ox,p.oy,8,q,q.ox,q.oy)))return false;
if(rivers.some(rv=>Math.hypot(rv.mouth.x-p.ox,rv.mouth.y-p.oy)<rv.half*3))return false;
if(p.kind!=='snow_fir')return !nearRiver(isl,p.ox,p.oy,18);
if(nearRiver(isl,p.ox,p.oy,p.w*.3)||trees.some(q=>Math.hypot(q.ox-p.ox,(q.oy-p.oy)*1.5)<p.h*.27))return false;
trees.push(p);
/* намёт целиком на острове: проверяем контур и при нужде сужаем */
p.drift=[1,.8,.6,.42].find(k=>{
for(let i=0;i<12;i++){
const a=i/12*TAU,q=p.w*.6*k;
if(coastDepth(isl,p.ox+Math.cos(a)*q,p.oy+Math.sin(a)*q*.34)>.93)return false;
}
return true;
})||0;
return true;
});
},
allowsFauna(type){return this.fauna.includes(type)}
});
})();