/* ============================================================
   RIF — мир: КАЛЬМАР-ЗАГАДКА, слышащий шаги плота.
   СЕТЬ (гость): буфер снапшотов из массива k + интерполяция/
   экстраполяция + покадровое сглаживание. Хост авторитетен.

   ПОВЕДЕНИЕ v3:
   • СКУКА: если рядом тихо (нет пловцов, шум стих) — тварь
     теряет интерес и уходит на дно на 10–30 с.
   • КОПЬЯ: отогнали — исчезает на 1–3 минуты и возвращается
     издалека, а не под плотом.
   • ПОЕЛ: сытая уходит на 10–60 с.
   • УРОН у пасти ×3 (3–15 HP за укус).
   • ПОСЛЕ ПОЕДАНИЯ: сначала выплёвывает ВСЁ, затем фаза
     «sated» 4–6.5 с — видно последний плевок и погружение,
     и только потом жертва собирается на плоту.
   ============================================================ */
(function(){
'use strict';
const TAU=Math.PI*2;
const TENT_HP=50,SPEAR_DMG=10,BITE_CD=.5,MAW_R=46,GRAB_R=26,MELEE=140,MAX_TENT_LEN=178,HUNT_STAND=150;
const HEAR_R=620,SRC_R=340,HEAR_ON=.5,HEAR_OFF=.16,HEAR_GRACE=1.2;
const INTERP=0.15;
const CHEW_TIME=2.4,EAT_MIN=5,EAT_MAX=7,SPIT_BREAK=.35;
/* урон у пасти: было 1–5, стало втрое больше */
const BITE_MIN=3,BITE_MAX=15;
/* паузы отсутствия (секунды после того, как тварь скрылась) */
const BY_BORED=[10,30],BY_SCARED=[60,180],BY_FED=[10,60],BY_RAID=[10,30];
/* сколько тишины нужно, чтобы заскучать */
const BORED_MIN=18,BORED_MAX=34;
/* сколько видно погружение после последнего плевка */
const SATED_MIN=4,SATED_MAX=6.5;
const NEAR_SW=620;

let D=null,ready=false,diff='normal',ui=null,styleDone=false;
try{const v=localStorage.getItem('rif_threat');if(['calm','normal','storm'].includes(v))diff=v}catch(e){}
let kr=null,cdHidden=5,farSpawn=false,hits=[],hitSeq=0,lastHit=0,pushes=[],pushSeq=0;
let parts=[],shakeReq=0,pin=null;
let ambientHeat=0,ambientX=0,ambientY=0,noiseFlash=0,earshot=0;
let GT=0,clockOff=null,buf=[],lastVX=0,lastVY=0,lastVA=0;

const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const dist=(a,b,c,d)=>Math.hypot(a-c,b-d);
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const rng=(r)=>r[0]+Math.random()*(r[1]-r[0]);
function mix(a,b,t){const p=h=>[1,3,5].map(i=>parseInt(h.substr(i,2),16)),A=p(a),B=p(b);
 return 'rgb('+A.map((v,i)=>Math.round(v+(B[i]-v)*t)).join(',')+')'}
const ARMA=(()=>{const o=[];for(let i=0;i<10;i++)o.push(mix('#8a3a58','#200c1a',i/9));return o})();
const ARMB=(()=>{const o=[];for(let i=0;i<10;i++)o.push(mix('#63263f','#160710',i/9));return o})();
const FEELA=(()=>{const o=[];for(let i=0;i<13;i++)o.push(mix('#94405e','#2a0f1e',i/12));return o})();
const ARMBASE=[98,110,86,118,116,88,108,96];
const armLenOf=si=>ARMBASE.map((v,i)=>v*(0.88+hs(si,i*7+3)*0.24));
function aggr(){const b={calm:.6,normal:1,storm:1.45}[diff]||1;return b*(.4+.6*Math.min(1,(D.got()||0)/110))}
const enraged=()=>aggr()>1.15;
const threshold=()=>diff==='storm'?2:diff==='calm'?8:4;

function burst(x,y,col,n,sp,life){for(let i=0;i<n;i++){const a=Math.random()*TAU,v=sp*(.35+Math.random());
 parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,l:life*(.6+Math.random()*.7),m:life,c:col,s:1.2+Math.random()*2.4})}}
function inkAt(x,y,n,sp){for(let i=0;i<n;i++){const a=Math.random()*TAU,v=(sp||26)*(.2+Math.random());
 parts.push({x:x+Math.cos(a)*9,y:y+Math.sin(a)*9,vx:Math.cos(a)*v,vy:Math.sin(a)*v,
  l:1.5+Math.random()*1.8,m:3.3,c:'#130818',s:5+Math.random()*10,ink:1})}}
function tickParts(dt){for(let i=parts.length-1;i>=0;i--){const p=parts[i];
 p.x+=p.vx*dt;p.y+=p.vy*dt;const f=p.ink?Math.exp(-1.1*dt):Math.exp(-2.4*dt);
 p.vx*=f;p.vy*=f;if(p.ink)p.s+=7*dt;p.l-=dt;if(p.l<=0)parts.splice(i,1)}
 if(parts.length>340)parts.splice(0,parts.length-340)}
const attackable=st=>st==='windup'||st==='feel'||st==='grab'||st==='maw';
function emitWe(o){if(D.net.on()&&D.net.host())D.net.send('we',o)}

function cub(p0,p1,p2,p3,n,out){for(let i=1;i<=n;i++){const t=i/n,u=1-t;
 out.push([u*u*u*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t*t*t*p3[0],
  u*u*u*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t*t*t*p3[1]])}}
function quad(p0,p1,p2,n,out){for(let i=1;i<=n;i++){const t=i/n,u=1-t;
 out.push([u*u*p0[0]+2*u*t*p1[0]+t*t*p2[0],u*u*p0[1]+2*u*t*p1[1]+t*t*p2[1]])}}
const MANTLE=(()=>{const o=[[20,0]];
 cub([20,0],[4,-32],[-62,-38],[-112,-19],8,o);
 cub([-112,-19],[-142,-9],[-168,-4],[-192,0],6,o);
 cub([-192,0],[-168,4],[-142,9],[-112,19],6,o);
 cub([-112,19],[-62,38],[4,32],[20,0],8,o);return o})();
const FIN=sd=>{const o=[[-124,sd*11]];
 quad([-124,sd*11],[-172,sd*40],[-198,sd*13],7,o);
 o.push([-186,sd*9],[-192,sd*5],[-178,sd*6]);
 quad([-178,sd*6],[-152,sd*3],[-124,sd*2],6,o);return o};
const FINA=FIN(-1),FINB=FIN(1);
const HEAD=(()=>{const o=[];for(let i=0;i<18;i++){const a=i/18*TAU;o.push([8+Math.cos(a)*24,Math.sin(a)*19])}return o})();
function ellipsePts(cx,cy,rx,ry,rot,n){const o=[],c=Math.cos(rot),s=Math.sin(rot);
 for(let i=0;i<n;i++){const a=i/n*TAU,x=Math.cos(a)*rx,y=Math.sin(a)*ry;o.push([cx+x*c-y*s,cy+x*s+y*c])}return o}
function armPoly(s,i,t,conv){
 const spread=(i-3.5)*0.34;
 const base=s.a+spread*(1-conv)+(conv?(s.angTip-s.a)*conv+(i-3.5)*0.11:0);
 const len=s.armLen[i]*(1-conv*0.35);
 const tw=(s.tw||0)*(i%2?1:-1);
 const pts=[];
 for(let f=0;f<=1.001;f+=0.125){
  const wave=Math.sin(f*2.7+t*2.0+i*0.42)*0.17*f+Math.sin(t*0.8+i*0.3)*0.04;
  const curl=conv?Math.sin(f*2.2+t*3+i*0.5)*0.16*f:0;
  const jerk=tw*0.3*f*f+Math.sin(f*9+t*13+i)*0.03*f*(s.hurt||0);
  const ang=base+wave+curl+jerk,r=len*f;
  pts.push({x:s.x+Math.cos(ang)*r,y:s.y+Math.sin(ang)*r});
 }
 return pts;
}
const angDiff=(a,b)=>{let d=(b-a)%TAU;if(d>Math.PI)d-=TAU;if(d<-Math.PI)d+=TAU;return d};
const turnTo=(a,b,m)=>a+clamp(angDiff(a,b),-m,m);
const lerpAng=(a,b,f)=>a+angDiff(a,b)*f;
const MOUTH=26,mouthOf=s=>({x:s.x+Math.cos(s.a)*MOUTH,y:s.y+Math.sin(s.a)*MOUTH});
const rootOf=(s,k)=>{const c=Math.cos(s.a),n=Math.sin(s.a);return{x:s.x+c*24-n*(k?9:-9),y:s.y+n*24+c*(k?9:-9)}};
const idleTip=(s,k,t,m)=>{const r=rootOf(s,k),c=Math.cos(s.a),n=Math.sin(s.a),
 w=Math.sin(t*1.25+k*2.4)*(13+(m||0))+(s.tw||0)*(k?8:-8);
 return{x:r.x+c*132-n*w,y:r.y+n*132+c*w}};
function feelerPts(s,k,t){
 const R=rootOf(s,k),act=k===s.fk&&s.ext>.02,T=act?{x:s.tx,y:s.ty}:idleTip(s,k,t,s.st==='windup'?9:0);
 const dx=T.x-R.x,dy=T.y-R.y,L=Math.hypot(dx,dy)||1,nx=-dy/L,ny=dx/L,sl=act?s.slack:.42,
 amp=Math.min(26,L*.11)*(.3+sl)+2+(s.tw||0)*4,pts=[];
 for(let i=0;i<=12;i++){const f=i/12,
  w=Math.sin(f*4.6-t*2.9+k*2.2)*amp*Math.sin(Math.PI*f)*.5+Math.sin(Math.PI*f)*sl*L*.08*(k?1:-1);
  pts.push({x:R.x+dx*f+nx*w,y:R.y+dy*f+ny*w})}
 return pts;
}
function tentacleNear(wx,wy){
 if(!kr||!attackable(kr.st))return null;
 let best=null,bd=36;const t=GT;
 if(kr.ext>.15)for(const p of feelerPts(kr,kr.fk,t)){const d=dist(wx,wy,p.x,p.y);if(d<bd){bd=d;best=p}}
 if(!best)for(let i=0;i<8;i+=2){const poly=armPoly(kr,i,t,kr.conv||.2);
  for(let j=4;j<poly.length;j++){const d=dist(wx,wy,poly[j].x,poly[j].y);if(d<bd){bd=d;best=poly[j]}}}
 return best;
}
const feelReveal=(s,k)=>clamp(Math.max(s.reveal||0,k===s.fk?(s.frv||0):0),0,1);

function noise(x,y,amt){
 if(!ready||!(amt>0))return;
 const onRaftSrc=D.tiles().has(Math.round(x/D.TS)+','+Math.round(y/D.TS));
 const srcW=onRaftSrc?1:clamp(1-Math.hypot(x,y)/SRC_R,0,1)*.45;
 if(srcW<=.02)return;
 noiseFlash=1;
 ambientHeat=clamp(ambientHeat+amt*srcW,0,1.6);ambientX=x;ambientY=y;
 if(!kr)return;
 const s=kr;
 if(s.st==='grab'||s.st==='maw'||s.st==='eat'||s.st==='retreat')return;
 const dR=Math.hypot(s.x,s.y);
 if(dR>HEAR_R)return;
 const fall=.55+.45*(1-dR/HEAR_R);
 s.heat=clamp((s.heat||0)+amt*srcW*fall*2.6,0,1.6);
 s.hx0=x;s.hy0=y;s.alert=1;s.cool=0;s.bored=0;
}
function swimmers(){return D.players().filter(p=>p.sw&&!p.eaten&&!p.dead)}
function nearestSwimmer(){let b=null,bd=1e9;for(const p of swimmers()){const d=dist(kr.x,kr.y,p.x,p.y);if(d<bd){bd=d;b=p}}return b}
function aggro(){
 const s=kr,st=s.st;if(st==='grab'||st==='maw'||st==='eat'||st==='retreat'||(s.noAgro||0)>0)return;
 if(s.mode==='hunt'&&st!=='roam'){const q=D.pById(s.target);if(q&&q.sw&&!q.eaten&&!q.dead)return}
 const p=nearestSwimmer();if(!p)return;
 s.agro=true;s.bored=0;
 if(st==='feel'){s.mode='hunt';s.target=p.id;s.tries=0;s.ph='back';D.sfx('warn');return}
 startHunt(p);
}
function spawnKraken(){
 const a=Math.random()*TAU;
 const R=farSpawn?900+Math.random()*130:520+Math.random()*170;
 farSpawn=false;
 const si=(Math.random()*2147483647)|0;
 kr={x:Math.cos(a)*R,y:Math.sin(a)*R,a,vx:0,vy:0,nx:0,ny:0,na:a,ntx:0,nty:0,
  st:'roam',cd:4+Math.random()*3,hp:TENT_HP,t:0,vis:0,sub:1,jet:0,pt:0,reveal:0,frv:0,
  z:.6,zT:.5,zW:5+Math.random()*6,heat:0,cool:0,hx0:0,hy0:0,
  raftCd:0,alert:0,
  ext:0,slack:.42,fk:0,ph:null,tx:0,ty:0,ax:0,ay:0,sx:0,sy:0,wx:null,wy:0,
  wd:Math.random()<.5?1:-1,mode:'tile',tile:null,tries:0,attacks:0,maxAtk:2+(Math.random()*2|0),notice:0,
  conv:.1,angTip:a,target:null,victim:null,biteT:0,rd:0,gp:null,dragging:false,tipV:140,crawls:0,pt2:0,noAgro:0,
  blinkLeft:2+Math.random()*4,blinking:false,twT:1+Math.random()*3,tw:0,breath:Math.random()*9,hurt:0,
  eatT:0,eatDur:0,eatList:[],eatIdx:0,eatNext:0,chew:0,swallow:0,eatId:null,sated:0,satedT:0,
  bored:0,boredMax:BORED_MIN+Math.random()*(BORED_MAX-BORED_MIN),bye:0,
  seedInt:si,armLen:armLenOf(si)};
 kr.nx=kr.x;kr.ny=kr.y;const i=idleTip(kr,0,0);kr.tx=kr.ntx=i.x;kr.ty=kr.nty=i.y;
 inkAt(kr.x,kr.y,6,20);
 emitWe({e:'spawn'});
}
function integrate(s,dt,drag){
 s.x+=s.vx*dt;s.y+=s.vy*dt;const f=Math.exp(-drag*dt);s.vx*=f;s.vy*=f;
 if(D.solid(s.x,s.y)){const r=Math.hypot(s.x,s.y)||1;s.x+=s.x/r*150*dt;s.y+=s.y/r*150*dt}
 const R=Math.hypot(s.x,s.y);if(R>1060){s.x*=1060/R;s.y*=1060/R}
}
function jetTo(s,gx,gy,spd,dt){
 const br=Math.atan2(gy-s.y,gx-s.x);s.a=turnTo(s.a,br+Math.PI,1.25*dt);s.pt-=dt;
 if(s.pt<=0&&dist(s.x,s.y,gx,gy)>40&&Math.abs(angDiff(s.a,br+Math.PI))<.6){
  s.pt=1.7+Math.random()*.9;s.jet=1;
  s.vx+=Math.cos(s.a+Math.PI)*spd*1.5;s.vy+=Math.sin(s.a+Math.PI)*spd*1.5;
  if(s.z<.5)burst(s.x+Math.cos(s.a)*22,s.y+Math.sin(s.a)*22,'#dff2fb',3,30,.8);
  if(Math.random()<.4)inkAt(s.x-Math.cos(s.a)*40,s.y-Math.sin(s.a)*40,2,14);
 }
 integrate(s,dt,1.5);
}
function finTo(s,gx,gy,spd,dt,fc){
 const dx=gx-s.x,dy=gy-s.y,d=Math.hypot(dx,dy)||1,sp=Math.min(spd,d*1.4),k=Math.min(1,dt*1.8);
 s.vx+=(dx/d*sp-s.vx)*k;s.vy+=(dy/d*sp-s.vy)*k;
 s.a=turnTo(s.a,fc?Math.atan2(fc.y-s.y,fc.x-s.x):Math.atan2(dy,dx),1.9*dt);integrate(s,dt,.6);
}
function newWay(s){
 /* иногда уходит патрулировать далеко — не висит вечно под плотом */
 if(Math.random()<.34){
  const ang=Math.atan2(s.y,s.x)+(Math.random()-.5)*1.1,r=600+Math.random()*230;
  s.wx=Math.cos(ang)*r;s.wy=Math.sin(ang)*r;
 }else{
  const ang=Math.atan2(s.y,s.x)+s.wd*(.6+Math.random()*.8),r=300+Math.random()*260;
  s.wx=Math.cos(ang)*r;s.wy=Math.sin(ang)*r;
 }
 if(Math.random()<.3)s.wd=-s.wd;
}
function toRoam(cd){const s=kr;s.agro=false;s.st='roam';s.cd=cd;s.t=0;s.wx=null;s.notice=0;s.ph=null;s.ext=0;s.mode='tile';s.cool=0}
/* универсальный уход на глубину с заданной паузой отсутствия */
function depart(range,msg,rd){
 const s=kr;if(!s)return;
 release(false);
 s.st='retreat';s.t=0;s.ph=null;s.heat=0;s.bored=0;s.dragging=false;
 s.rd=rd||(7+Math.random()*4);
 s.bye=rng(range);
 s.noAgro=4;s.raftCd=Math.max(s.raftCd||0,20);
 inkAt(s.x,s.y,10,40);
 if(msg){D.toast(msg);emitWe({e:'lose'})}
}
function loseInterest(){
 const s=kr;s.heat=0;s.cool=0;
 depart(BY_BORED,'🦑 Кальмар потерял интерес и уходит на глубину');
}
function retract(){const s=kr;s.st='feel';s.ph='back';s.ext=1;s.t=0}
function perimeter(){const S=D.tiles(),o=[];for(const k of S){const[a,b]=k.split(',').map(Number);
 if(![[1,0],[-1,0],[0,1],[0,-1]].every(d=>S.has((a+d[0])+','+(b+d[1]))))o.push([a,b,k])}return o}
function startRaftAttack(){
 const s=kr,per=perimeter();if(!per.length){s.cd=8;return}
 const T=D.TS,fx=s.hx0||0,fy=s.hy0||0;let tot=0;
 const w=per.map(p=>{const v=Math.exp(-dist(p[0]*T,p[1]*T,fx,fy)/240)*1.7+.12;tot+=v;return v});
 let r=Math.random()*tot,i=0;while(i<per.length-1&&(r-=w[i])>0)i++;
 const[a,b,k]=per[i],S=D.tiles();let nd=[1,0],bd=-1e9;
 for(const d of[[1,0],[-1,0],[0,1],[0,-1]])if(!S.has((a+d[0])+','+(b+d[1]))){
  const q=d[0]*(s.x-a*T)+d[1]*(s.y-b*T);if(q>bd){bd=q;nd=d}}
 s.tile=k;s.ax=a*T;s.ay=b*T;s.sx=s.ax+nd[0]*(T/2+96);s.sy=s.ay+nd[1]*(T/2+96);
 s.mode='tile';s.st='approach';s.t=0;s.tries=0;s.cool=0;s.crawls=(Math.random()*2)|0;
 s.tw=1;s.bored=0;
 D.sfx('warn');D.toast('🦑 Он услышал шаги и идёт к плоту!');
 emitWe({e:'warn',k:'raft'});
}
function startHunt(p){const s=kr;s.target=p.id;s.mode='hunt';s.st='approach';s.t=0;s.tries=0;s.cool=0;s.bored=0;
 D.sfx('warn');emitWe({e:'warn',k:'hunt'})}
function launch(){
 const s=kr,t=GT,tip=idleTip(s,s.fk,t);s.tx=tip.x;s.ty=tip.y;s.ext=1;s.st='feel';s.ph='out';s.t=0;s.slack=.2;
 if(s.mode==='hunt'){const p=D.pById(s.target);if(!p){toRoam(6);return}
  s.ax=p.x+(p.vx||0)*.25;s.ay=p.y+(p.vy||0)*.25;s.tipV=440;D.sfx('charge')}
 else{s.tipV=140;D.sfx('splash')}
 const R=rootOf(s,s.fk),d=dist(R.x,R.y,s.ax,s.ay);
 if(d>MAX_TENT_LEN){s.ax=R.x+(s.ax-R.x)/d*MAX_TENT_LEN;s.ay=R.y+(s.ay-R.y)/d*MAX_TENT_LEN}
}
function moveTip(s,g,sp,dt){const dx=g.x-s.tx,dy=g.y-s.ty,d=Math.hypot(dx,dy)||1,st=Math.min(d,sp*dt);s.tx+=dx/d*st;s.ty+=dy/d*st}
function touch(d){const s=kr;s.ph='touch';s.pt2=d;s.slack=.6;burst(s.tx,s.ty,'#dff2fb',5,64,.32);D.sfx('splash')}
function nextTile(){const S=D.tiles(),T=D.TS,[a,b]=kr.tile.split(',').map(Number),R=rootOf(kr,kr.fk),c=[];
 for(const d of[[1,0],[-1,0],[0,1],[0,-1]]){const k=(a+d[0])+','+(b+d[1]);
  if(S.has(k)&&dist(R.x,R.y,(a+d[0])*T,(b+d[1])*T)<MAX_TENT_LEN-12)c.push([a+d[0],b+d[1],k])}
 return c.length?c[(Math.random()*c.length)|0]:null}
function grabCheck(){const s=kr;let best=null,bd=1e9;
 for(const p of D.players()){
  if(p.eaten||p.dead||(p.immune||0)>0)continue;
  const d=dist(p.x,p.y,s.tx,s.ty);if(d<GRAB_R+(p.sw?10:0)&&d<bd){bd=d;best=p}}
 return best}
function finishFeel(){
 const s=kr;s.ext=0;s.ph=null;
 if(s.mode==='hunt'){s.tries++;const p=D.pById(s.target);
  if(p&&p.sw&&!p.dead&&s.tries<3&&(s.agro||dist(p.x,p.y,s.x,s.y)<300)){s.st='approach';s.t=0;return}
  toRoam(7+Math.random()*4);s.noAgro=6;return}
 s.attacks++;s.heat=0;s.raftCd=14+Math.random()*10;
 /* набег закончен — уходит на дно помучить кого-нибудь другого */
 if(s.attacks>=s.maxAtk){depart(BY_RAID,null,7+Math.random()*4);return}
 toRoam(7+Math.random()*5);
}
function release(scared){
 const s=kr;if(!s||!s.victim)return;
 const v=D.pById(s.victim);
 if(v&&!v.eaten&&!v.dead){const dx=v.x-s.x,dy=v.y-s.y,d=Math.hypot(dx,dy)||1,k=scared?260:130,kx=dx/d*k,ky=dy/d*k;
  if(v.id===D.me().id)D.knock(v.id,kx,ky);else pushes.push([++pushSeq,v.id,Math.round(kx),Math.round(ky)]);
  burst(v.x,v.y,'#dff2fb',14,140,.6)}
 s.victim=null;s.gp=null;s.dragging=false;
}
function scare(){
 release(true);const s=kr;if(!s)return;
 s.st='retreat';s.rd=9+Math.random()*5;s.t=0;s.ph=null;s.heat=0;s.bored=0;
 s.bye=rng(BY_SCARED);                 /* 1–3 минуты покоя */
 s.raftCd=40+Math.random()*20;s.noAgro=8;
 inkAt(s.x,s.y,14,48);
 D.sfx('warn');D.toast('🦑 Тварь отступает и растворяется в глубине!');
 emitWe({e:'scare'});
}
function damageKr(amount,hx,hy){
 const s=kr;if(!s)return;
 s.hp-=amount;s.hurt=1;s.tw=1;
 burst(hx,hy,'#8a3a52',12,140,.6);inkAt(hx,hy,5,30);
 D.fx({x:hx,y:hy,t:0,txt:'−'+amount});
 if(s.hp<=0)scare();
}
function startGrab(p){
 const s=kr;s.st='grab';s.victim=p.id;s.t=0;s.biteT=BITE_CD;s.dragging=!p.sw;s.ext=1;s.slack=0;s.ph=null;s.tw=1;
 s.reveal=0;s.heat=0;s.bored=0;s.gp=[p.id,p.x,p.y];
 inkAt(p.x,p.y,10,44);shakeReq=11;D.sfx('warn');
 if(p.id===D.me().id)D.toast('🦑 КАЛЬМАР! Он схватил тебя — бей копьём!');
 else D.toast('🦑 Кальмар вырвался из глубины и схватил '+((p.name||'друга'))+'!');
 emitWe({e:'grab',v:p.id});
}
/* ---------- ПОЕДАНИЕ ---------- */
function startEating(v){
 const s=kr;
 const list=(D.takeEatable?D.takeEatable(v.id):[])||[];
 s.st='eat';s.eatT=0;s.eatDur=EAT_MIN+Math.random()*(EAT_MAX-EAT_MIN);
 s.eatList=list;s.eatIdx=0;s.chew=1;s.swallow=1;
 s.eatNext=CHEW_TIME+.35;
 s.sated=0;s.satedT=0;
 s.ext=0;s.slack=.42;s.ph=null;s.dragging=false;s.gp=null;
 s.heat=0;s.reveal=1;s.bored=0;
 const id=v.id;
 s.eatId=id;s.victim=null;
 if(D.setEaten)D.setEaten(id,true,s.eatDur+SATED_MAX);
 shakeReq=13;D.sfx('gulp');
 inkAt(v.x,v.y,12,50);
 if(id===D.me().id)D.toast('🦑 Кальмар проглотил тебя…');
 else D.toast('🦑 Кальмар проглотил '+((v.name||'друга'))+'!');
 emitWe({e:'eat',v:id,dur:s.eatDur+SATED_MAX});
}
function spitOne(){
 const s=kr,M=mouthOf(s);
 const it=s.eatList[s.eatIdx++];
 if(!it)return;
 const broken=Math.random()<SPIT_BREAK;
 const a=s.a+(Math.random()-.5)*2.4;
 const sp=150+Math.random()*130;
 const vx=Math.cos(a)*sp,vy=Math.sin(a)*sp;
 if(!broken&&D.spitItem)D.spitItem(it,M.x,M.y,vx,vy);
 if(broken){burst(M.x,M.y,'#c9b79a',10,120,.5);D.sfx('crunch')}
 else{burst(M.x,M.y,'#dff2fb',7,90,.4);D.sfx('spit')}
 s.chew=1;s.tw=Math.max(s.tw,.6);s.swallow=Math.max(0,s.swallow-.18);
 emitWe({e:'spit',x:Math.round(M.x),y:Math.round(M.y),k:it.k,b:broken?1:0,
  vx:Math.round(vx),vy:Math.round(vy),w:it.w||null});
}
/* вызывается ТОЛЬКО после фазы «sated»: жертва собирается на плоту */
function finishEating(){
 const s=kr;
 while(s.eatIdx<s.eatList.length)spitOne();
 const id=s.eatId;
 if(id){
  if(D.setEaten)D.setEaten(id,false,0);
  if(D.respawnEaten)D.respawnEaten(id);
  emitWe({e:'done',v:id});
 }
 s.eatId=null;s.eatList=[];s.eatIdx=0;s.swallow=0;s.sated=0;s.satedT=0;
 s.st='retreat';s.rd=8+Math.random()*5;s.t=0;s.ph=null;s.heat=0;s.bored=0;
 s.bye=rng(BY_FED);                    /* сытая: 10–60 с */
 s.raftCd=30+Math.random()*16;s.noAgro=12;
 inkAt(s.x,s.y,12,44);
 D.toast('🦑 Тварь уходит на глубину. Лови свои вещи!');
}
/* держит ли тварь этого игрока (мёртвых не держим) */
function holds(id){
 if(!kr||!id)return false;
 if(kr.st!=='grab'&&kr.st!=='maw'&&kr.st!=='eat')return false;
 if(kr.victim!==id&&kr.eatId!==id)return false;
 const v=D.pById(id);
 return !(v&&v.dead);
}
/* ХОСТ: каждый кадр ДО krakenTick — нулевой HP в пасти → поедание */
function dropDead(){
 if(!kr||!kr.victim)return;
 const v=D.pById(kr.victim);if(!v||v.eaten)return;
 if(v.hp<=0&&!v.dead){kr.eatId=v.id;startEating(v);return}
 if(v.dead){release(false);retract()}
}
function playerDied(id){
 if(!kr||!id)return false;
 const v=D.pById(id);if(!v||v.eaten||v.dead)return false;
 if(kr.st==='eat'&&kr.eatId===id)return true;
 if(kr.victim!==id&&kr.eatId!==id)return false;
 kr.eatId=id;startEating(v);return true;
}
function cosmeticTick(s,dt){
 s.blinkLeft=(s.blinkLeft==null?3:s.blinkLeft)-dt;
 if(s.blinkLeft<=-0.15)s.blinkLeft=2.6+Math.random()*5.2;
 s.blinking=s.blinkLeft<=0;
 s.twT=(s.twT==null?2:s.twT)-dt*(1+(1-s.hp/TENT_HP)*1.6);
 if(s.twT<=0){s.tw=1;s.twT=1.3+Math.random()*3.2}
 s.tw=Math.max(0,(s.tw||0)-dt*4.2);
 s.hurt=Math.max(0,(s.hurt||0)-dt*1.5);
 s.alert=Math.max(0,(s.alert||0)-dt*1.4);
 if(s.st==='eat'&&!s.sated){
  s.chew=Math.max(s.chew||0,.35+.35*Math.abs(Math.sin((s.eatT||0)*5.2)));
 }else s.chew=Math.max(0,(s.chew||0)-dt*3.4);
 s.swallow=Math.max(0,(s.swallow||0)-dt*(s.st==='eat'&&!s.sated?.12:.5));
 s.breath=(s.breath||0)+dt*(.85+.55*aggr());
}
function depthTick(s,dt){
 s.zW=(s.zW==null?5:s.zW)-dt;
 if(s.zW<=0){s.zW=5+Math.random()*8;s.zT=.22+Math.random()*.72}
 let target,rate=.7;
 switch(s.st){
  case 'roam':target=s.zT==null?.6:s.zT;break;
  case 'approach':target=.34;break;
  case 'windup':target=.26;break;
  case 'feel':target=.2;break;
  case 'grab':case 'maw':target=0;rate=3.2;break;
  case 'eat':target=s.sated?1:0;rate=s.sated?.55:3.2;break;
  default:target=1;
 }
 s.z=(s.z==null?.7:s.z)+(target-(s.z||0))*Math.min(1,dt*rate);
}
function visTick(s,dt,full){
 const dR=Math.hypot(s.x,s.y);let sub=1,vt=.9;
 switch(s.st){
  case 'roam':vt=clamp(1.3-(dR-260)/430,.6,1);break;
  case 'approach':sub=.8;vt=1;break;
  case 'windup':case 'feel':sub=.6;vt=1;break;
  case 'grab':case 'maw':sub=0;vt=1;break;
  case 'eat':if(s.sated){sub=.85;vt=.5}else{sub=0;vt=1}break;
  default:vt=clamp((1060-dR)/300,0,.6);
 }
 s.vis+=(vt-s.vis)*Math.min(1,dt*1.6);s.sub+=(sub-s.sub)*Math.min(1,dt*1.4);
 const cT=(s.st==='eat'&&s.sated)?.25:(({grab:.7,maw:.75,eat:.8,feel:.3,windup:.25})[s.st]||.08);
 s.conv+=(Math.max(cT,.55*s.jet)-s.conv)*Math.min(1,dt*4);
 s.angTip=(s.jet>.2||s.ext<.02)?s.a:Math.atan2(s.ty-s.y,s.tx-s.x);
 const rt=(s.st==='grab'||s.st==='maw'||(s.st==='eat'&&!s.sated))?1:0;
 s.reveal=(s.reveal||0)+(rt-(s.reveal||0))*Math.min(1,dt*(rt>(s.reveal||0)?4.6:1.5));
 if(s.reveal<.002)s.reveal=0;
 const onDeck=s.ext>.12&&s.st==='feel'&&(s.ph==='touch'||s.ph==='crawl'||D.solid(s.tx,s.ty));
 const ft=onDeck?1:0;
 s.frv=(s.frv||0)+(ft-(s.frv||0))*Math.min(1,dt*(ft?(s.ph==='out'?3.2:5.5):2.6));
 if(s.frv<.002)s.frv=0;
 if(full!==false){depthTick(s,dt);cosmeticTick(s,dt)}
}
/* ---------- буфер снапшотов ---------- */
function pushBufK(k,tms){
 const q={t:tms/1000,
  x:k[0],y:k[1],a:k[2],tx:k[6],ty:k[7],
  ext:(k[5]|0)/100,slack:(k[13]|0)/100,
  conv:(k[22]!=null?k[22]:10)/100,
  angTip:(k[23]!=null?k[23]:k[2]),
  jet:(k[12]|0)/100,z:(k[19]|0)/100,reveal:(k[18]|0)/100,frv:(k[20]|0)/100,
  tw:(k[17]|0)/100,hurt:(k[25]!=null?k[25]:0)/100,
  breath:(k[24]!=null?k[24]:0),biteT:(k[9]|0)/10,
  st:k[3],ph:k[11]||null,mode:k[15]||'tile',fk:k[10]|0,
  bl:!!k[16],dr:!!k[14],vic:k[8]||'',hp:k[4],
  chew:(k[26]!=null?k[26]:0)/100,swallow:(k[27]!=null?k[27]:0)/100,
  eatId:k[28]||'',sat:!!k[29],
  eatT:(k[30]!=null?k[30]:0)/10,eatDur:(k[31]!=null?k[31]:60)/10,satT:(k[32]!=null?k[32]:0)/10};
 if(buf.length){const p=buf[buf.length-1],ddt=Math.max(1e-3,q.t-p.t);
  lastVX=(q.x-p.x)/ddt;lastVY=(q.y-p.y)/ddt;lastVA=angDiff(p.a,q.a)/ddt;
  const mv=Math.hypot(lastVX,lastVY);if(mv>420){lastVX*=420/mv;lastVY*=420/mv}
  lastVA=clamp(lastVA,-6,6);
 }
 buf.push(q);if(buf.length>40)buf.shift();
}
function mixSnap(a,b,f){
 const o={};
 o.x=lerp(a.x,b.x,f);o.y=lerp(a.y,b.y,f);o.a=lerpAng(a.a,b.a,f);
 o.tx=lerp(a.tx,b.tx,f);o.ty=lerp(a.ty,b.ty,f);
 o.ext=lerp(a.ext,b.ext,f);o.slack=lerp(a.slack,b.slack,f);o.conv=lerp(a.conv,b.conv,f);
 o.angTip=lerpAng(a.angTip,b.angTip,f);o.jet=lerp(a.jet,b.jet,f);o.z=lerp(a.z,b.z,f);
 o.reveal=lerp(a.reveal,b.reveal,f);o.frv=lerp(a.frv,b.frv,f);o.tw=lerp(a.tw,b.tw,f);
 o.hurt=lerp(a.hurt,b.hurt,f);o.breath=lerp(a.breath,b.breath,f);o.biteT=lerp(a.biteT,b.biteT,f);
 o.chew=lerp(a.chew||0,b.chew||0,f);o.swallow=lerp(a.swallow||0,b.swallow||0,f);
 o.eatT=lerp(a.eatT||0,b.eatT||0,f);o.eatDur=lerp(a.eatDur||6,b.eatDur||6,f);
 o.satT=lerp(a.satT||0,b.satT||0,f);
 const d=f<.5?a:b;
 o.st=d.st;o.ph=d.ph;o.mode=d.mode;o.fk=d.fk;o.bl=d.bl;o.dr=d.dr;o.vic=d.vic;o.hp=d.hp;
 o.eatId=d.eatId||'';o.sat=d.sat;
 return o;
}
function extrap(s,dtE){
 const o=mixSnap(s,s,0);
 o.x=s.x+lastVX*dtE;o.y=s.y+lastVY*dtE;o.a=s.a+lastVA*dtE;
 return o;
}
function sampleState(rt){
 const n=buf.length;if(!n)return null;
 const last=buf[n-1];
 if(n===1)return last;
 if(rt>=last.t){const dtE=clamp(rt-last.t,0,.5);return dtE>0?extrap(last,dtE):last}
 if(rt<=buf[0].t)return buf[0];
 let i=n-2;while(i>0&&buf[i].t>rt)i--;
 const a=buf[i],b=buf[i+1];
 return mixSnap(a,b,clamp((rt-a.t)/((b.t-a.t)||1),0,1));
}
function krakenTick(dt){
 const A=aggr(),sws=swimmers(),t=GT;
 ambientHeat=Math.max(0,ambientHeat-dt*.16);
 noiseFlash=Math.max(0,noiseFlash-dt*2.2);
 if(!kr){
  earshot=0;
  if((D.got()||0)>=threshold()){
   cdHidden-=dt;                       /* без ускорения: паузы честные */
   if(cdHidden<=0)spawnKraken();
  }
  return;
 }
 const s=kr;s.t+=dt;s.jet=Math.max(0,s.jet-dt*1.7);s.noAgro=Math.max(0,(s.noAgro||0)-dt);
 s.raftCd=Math.max(0,(s.raftCd||0)-dt);
 s.heat=Math.max(0,(s.heat||0)-dt*.22);
 if(s.heat<HEAR_OFF)s.cool=(s.cool||0)+dt;else s.cool=0;
 earshot=Math.hypot(s.x,s.y)<HEAR_R?1:0;
 aggro();
 switch(s.st){
  case 'roam':{
   if(s.wx==null||dist(s.x,s.y,s.wx,s.wy)<70||s.t>12){newWay(s);s.t=0}
   jetTo(s,s.wx,s.wy,95,dt);s.cd-=dt;
   let seen=null,sd=1e9,nearSw=false;
   for(const p of sws){const d=dist(s.x,s.y,p.x,p.y);if(d<NEAR_SW)nearSw=true;if(d<sd){sd=d;seen=p}}
   if(seen&&sd<340){s.notice+=dt;if(s.notice>1.4){startHunt(seen);break}}else s.notice=Math.max(0,s.notice-dt*.5);
   if(s.heat>=HEAR_ON&&s.raftCd<=0){startRaftAttack();break}
   /* СКУКА: тихо и никого рядом — сваливает на дно по своим делам */
   const quiet=!nearSw&&(s.heat||0)<HEAR_OFF&&(s.notice||0)<=0;
   s.bored=quiet?(s.bored||0)+dt:Math.max(0,(s.bored||0)-dt*2);
   if(s.bored>=(s.boredMax||BORED_MAX)){
    depart(BY_BORED,'🦑 Кальмару стало скучно — уходит на глубину');break}
   if(s.cd<=0){
    if(sws.length&&Math.random()<.6)startHunt(sws[(Math.random()*sws.length)|0]);
    else s.cd=3+Math.random()*3;
   }
   break}
  case 'approach':{
   if(s.mode==='tile'&&s.cool>HEAR_GRACE){loseInterest();break}
   let gx,gy,fc;
   if(s.mode==='hunt'){let p=D.pById(s.target);
    if(!p||!p.sw||p.eaten||p.dead){p=nearestSwimmer();if(!p){toRoam(6);break}s.target=p.id}
    const d=dist(p.x,p.y,s.x,s.y)||1;gx=p.x+(s.x-p.x)/d*HUNT_STAND;gy=p.y+(s.y-p.y)/d*HUNT_STAND;fc=p}
   else{gx=s.sx;gy=s.sy;fc={x:s.ax,y:s.ay}}
   finTo(s,gx,gy,s.mode==='hunt'?100:82,dt,fc);
   if(s.t>24){toRoam(8);break}
   if(dist(s.x,s.y,gx,gy)<28&&Math.abs(angDiff(s.a,Math.atan2(fc.y-s.y,fc.x-s.x)))<.4){
    s.st='windup';s.t=0;s.fk=Math.random()<.5?0:1}
   break}
  case 'windup':{
   if(s.mode==='tile'&&s.cool>HEAR_GRACE){loseInterest();break}
   const f=s.mode==='hunt'?D.pById(s.target):{x:s.ax,y:s.ay};
   if(!f||(s.mode==='hunt'&&(!f.sw||f.eaten||f.dead))){toRoam(6);break}
   s.a=turnTo(s.a,Math.atan2(f.y-s.y,f.x-s.x),2.4*dt);integrate(s,dt,3);
   if(s.t>=(s.mode==='hunt'?.55:.95))launch();
   break}
  case 'feel':{
   const k=s.fk,R=rootOf(s,k);let done=false;
   if(s.mode==='tile'&&s.cool>HEAR_GRACE&&s.ph!=='back'){s.ph='back';s.raftCd=8+Math.random()*7;
    D.toast('🦑 Кальмар потерял интерес и уплывает')}
   if(s.ph==='out'){moveTip(s,{x:s.ax,y:s.ay},s.tipV,dt);s.slack=lerp(s.slack,s.mode==='hunt'?.05:.3,dt*4);
    if(dist(s.tx,s.ty,s.ax,s.ay)<4){if(s.mode==='hunt'){s.ph='sweep';s.t=0}else touch(2+Math.random()*1.4)}}
   else if(s.ph==='touch'){s.pt2-=dt;s.tx=s.ax+Math.cos(t*3.1)*9;s.ty=s.ay+Math.sin(t*2.3)*6;s.slack=.6;
    if(s.pt2<=0){const nt=s.crawls>0?nextTile():null;
     if(nt){s.crawls--;s.tile=nt[2];s.ax=nt[0]*D.TS;s.ay=nt[1]*D.TS;s.ph='crawl'}else s.ph='back'}}
   else if(s.ph==='crawl'){moveTip(s,{x:s.ax,y:s.ay},62,dt);if(dist(s.tx,s.ty,s.ax,s.ay)<4)touch(1+Math.random()*1.2)}
   else if(s.ph==='sweep'){const f=Math.sin(s.t*9)*34,ux=s.ax-R.x,uy=s.ay-R.y,l=Math.hypot(ux,uy)||1;
    s.tx=s.ax-uy/l*f;s.ty=s.ay+ux/l*f;if(s.t>.4)s.ph='back'}
   else{const i=idleTip(s,k,t);moveTip(s,i,s.mode==='hunt'?240:150,dt);s.slack=lerp(s.slack,.1,dt*3);
    if(dist(s.tx,s.ty,i.x,i.y)<8)done=true}
   integrate(s,dt,2);
   if(!done&&s.ph!=='back'){const v=grabCheck();if(v){startGrab(v);break}}
   if(done)finishFeel();
   break}
  case 'grab':{
   const v=D.pById(s.victim);
   if(!v||v.eaten||v.dead){release(false);retract();break}
   if(v.hp<=0){s.eatId=v.id;startEating(v);break}
   s.ext=1;s.slack=0;moveTip(s,v,420,dt);
   const M=mouthOf(s),dx=M.x-v.x,dy=M.y-v.y,d=Math.hypot(dx,dy)||1,
   pull=enraged()?72:58,o=Math.hypot(s.x,s.y)||1,k=Math.min(1,dt*2);
   s.a=turnTo(s.a,Math.atan2(v.y-s.y,v.x-s.x),2.2*dt);
   s.vx+=(s.x/o*14-s.vx)*k;s.vy+=(s.y/o*14-s.vy)*k;integrate(s,dt,.5);
   v.x+=dx/d*pull*dt;v.y+=dy/d*pull*dt;v.vx=0;v.vy=0;
   s.gp=[v.id,v.x,v.y];
   if(d<=MAW_R||s.t>10){s.st='maw';s.biteT=.25;s.t=0;
    if(v.id===D.me().id)D.toast('🦑 Ты у пасти! Копьё освободит!')}
   break}
  case 'maw':{
   const v=D.pById(s.victim);
   if(!v||v.eaten||v.dead){release(false);retract();break}
   if(v.hp<=0){s.eatId=v.id;startEating(v);break}
   s.ext=1;s.slack=0;moveTip(s,v,420,dt);const M=mouthOf(s);
   const k=Math.min(1,dt*3);v.x+=(M.x-v.x)*k;v.y+=(M.y-v.y)*k;v.vx=0;v.vy=0;
   s.gp=[v.id,v.x,v.y];
   integrate(s,dt,2);s.biteT-=dt;
   if(s.biteT<=0){
    s.biteT=BITE_CD+Math.random()*.25;
    const dmg=BITE_MIN+(Math.random()*(BITE_MAX-BITE_MIN+1)|0);
    hits.push([++hitSeq,v.id,dmg,0,0]);if(hits.length>16)hits.shift();
    if(v.id===D.me().id)D.hurt(dmg,0,0);
    s.chew=1;s.tw=Math.max(s.tw,.5);
    burst(v.x,v.y,'#c0392b',6,90,.45);D.sfx('nibble');shakeReq=Math.max(shakeReq,4);
    emitWe({e:'bite',v:v.id,d:dmg});
    if(v.hp<=0){s.eatId=v.id;startEating(v);break}}
   break}
  case 'eat':{
   s.eatT+=dt;
   s.ext=Math.max(0,(s.ext||0)-dt*2.2);
   const i0=idleTip(s,s.fk,t,6);
   s.tx+=(i0.x-s.tx)*Math.min(1,dt*3);
   s.ty+=(i0.y-s.ty)*Math.min(1,dt*3);
   s.slack=lerp(s.slack,s.sated?.6:.5,dt*2);
   if(!s.sated){
    integrate(s,dt,2.4);
    s.eatNext-=dt;
    if(s.eatNext<=0&&s.eatIdx<s.eatList.length){
     spitOne();
     const left=Math.max(1,s.eatList.length-s.eatIdx);
     const room=Math.max(.6,s.eatDur-s.eatT-.5);
     s.eatNext=clamp(room/left,.42,1.15);
    }
    /* всё выплюнуто и 최소 прожевано → фаза погружения */
    if(s.eatIdx>=s.eatList.length&&s.eatT>=Math.min(s.eatDur,CHEW_TIME+.6)){
     s.sated=1;s.satedT=rng([SATED_MIN,SATED_MAX]);s.chew=.5;
     D.toast('🦑 Тварь насытилась и уходит на глубину…');
     emitWe({e:'sated',v:s.eatId,dur:s.satedT});
    }
   }else{
    /* сытая: медленно отваливает от плота и тонет — это видно игроку */
    const d=Math.hypot(s.x,s.y)||1,k=Math.min(1,dt*1.2);
    s.vx+=(s.x/d*46-s.vx)*k;s.vy+=(s.y/d*46-s.vy)*k;
    s.a=turnTo(s.a,Math.atan2(s.y,s.x)+Math.PI,1.1*dt);
    integrate(s,dt,1.1);
    if(Math.random()<dt*2.2)inkAt(s.x-Math.cos(s.a)*36,s.y-Math.sin(s.a)*36,1,12);
    s.satedT-=dt;
    if(s.satedT<=0)finishEating();
   }
   break}
  case 'retreat':{
   if(s.ext>0){const i=idleTip(s,s.fk,t);moveTip(s,i,260,dt);if(dist(s.tx,s.ty,i.x,i.y)<8)s.ext=0}
   const d=Math.hypot(s.x,s.y)||1;jetTo(s,s.x/d*1150,s.y/d*1150,175,dt);
   s.rd-=dt;
   if(s.rd<=0||Math.hypot(s.x,s.y)>1040){
    const bye=s.bye||clamp(10-A*3,5,12)+Math.random()*3;
    farSpawn=bye>=60;                  /* после копий вернётся издалека */
    kr=null;buf.length=0;cdHidden=bye;
   }
   break}
 }
 if(kr)visTick(kr,dt,true);
}
function strike(from,wx,wy){
 const lv=D.upg.levelsFor(from);
 if(!(lv.spear|0)){D.toast('Нужно копьё в выбранном слоте пояса');D.sfx('no');return false}
 if(!kr||!attackable(kr.st))return false;
 const p=D.pById(from);if(!p)return false;
 const hp=tentacleNear(wx,wy),db=dist(wx,wy,kr.x,kr.y),nearBody=db<70;
 if(!hp&&!nearBody)return false;
 const hx=hp?hp.x:kr.x,hy=hp?hp.y:kr.y;
 if(dist(p.x,p.y,hx,hy)>MELEE){D.toast('Подойди ближе для удара копьём');D.sfx('no');return true}
 D.sfx('harpoon');shakeReq=4;damageKr(SPEAR_DMG,hx,hy);
 emitWe({e:'stab',x:Math.round(hx),y:Math.round(hy)});
 return true;
}
function hit(px,py){
 if(!ready||!kr||!attackable(kr.st))return false;
 const me=D.me(),w=D.s2w(px,py);
 const tp=tentacleNear(w.x,w.y),db=dist(w.x,w.y,kr.x,kr.y);
 if(!tp&&db>=70)return false;
 if(D.net.on()&&!D.net.host()){D.net.send('act',{a:'strike',from:me.id,x:Math.round(w.x),y:Math.round(w.y)});return true}
 return strike(me.id,w.x,w.y);
}
function danger(){
 if(!kr)return 0;
 switch(kr.st){
  case 'maw':return .8;case 'eat':return kr.sated?.12:.35;case 'grab':return .7;
  case 'feel':return kr.mode==='hunt'?.5:.35;
  case 'windup':return .3;
  case 'approach':return kr.mode==='hunt'?.25:.18;
  case 'retreat':return .08;default:return 0;
 }
}
function tick(dt){
 if(!ready)return;
 tickParts(dt);
 if(shakeReq>0){D.shake(shakeReq);shakeReq=0}
 if(D.net.on()&&!D.net.host()){
  noiseFlash=Math.max(0,noiseFlash-dt*2.2);
  const nt=D.time()+(clockOff||0);GT=nt-INTERP;
  if(kr){
   const tgt=sampleState(GT);
   if(tgt){
    const kp=Math.min(1,dt*22),ka=Math.min(1,dt*18),ks=Math.min(1,dt*14);
    const active=kr.st==='feel'||kr.st==='grab'||kr.st==='maw'||kr.st==='eat';
    const kExt=active?Math.min(1,dt*40):ks;
    kr.x+=(tgt.x-kr.x)*kp;kr.y+=(tgt.y-kr.y)*kp;
    kr.a+=angDiff(kr.a,tgt.a)*ka;
    kr.tx+=(tgt.tx-kr.tx)*kp;kr.ty+=(tgt.ty-kr.ty)*kp;
    kr.ext+=(tgt.ext-kr.ext)*kExt;kr.slack+=(tgt.slack-kr.slack)*kExt;
    kr.conv+=(tgt.conv-kr.conv)*ks;kr.angTip+=angDiff(kr.angTip,tgt.angTip)*ka;
    kr.jet+=(tgt.jet-kr.jet)*ks;kr.z+=(tgt.z-kr.z)*ks;kr.reveal+=(tgt.reveal-kr.reveal)*ks;
    kr.frv+=(tgt.frv-kr.frv)*ks;kr.tw+=(tgt.tw-kr.tw)*ks;kr.hurt+=(tgt.hurt-kr.hurt)*ks;
    kr.breath+=(tgt.breath-kr.breath)*ks;kr.biteT+=(tgt.biteT-kr.biteT)*ks;
    kr.chew+=(tgt.chew-kr.chew)*ks;kr.swallow+=(tgt.swallow-kr.swallow)*ks;
    kr.eatT+=(tgt.eatT-kr.eatT)*Math.min(1,dt*10);
    kr.eatDur=tgt.eatDur;kr.satedT+=(tgt.satT-kr.satedT)*Math.min(1,dt*10);
    const last=buf[buf.length-1];
    kr.st=last.st;kr.ph=last.ph;kr.mode=last.mode;kr.fk=last.fk;
    kr.blinking=last.bl;kr.dragging=last.dr;kr.victim=last.vic||null;kr.hp=last.hp;
    kr.eatId=last.eatId||null;kr.sated=last.sat?1:0;
    kr.nx=kr.x;kr.ny=kr.y;
   }else if(kr.nx!=null){
    const k=Math.min(1,dt*8);
    kr.x+=(kr.nx-kr.x)*k;kr.y+=(kr.ny-kr.y)*k;kr.a+=angDiff(kr.a,kr.na)*k;
    kr.tx+=(kr.ntx-kr.tx)*k;kr.ty+=(kr.nty-kr.ty)*k;
   }
   visTick(kr,dt,false);
   if(kr.gp&&kr.gp[0]===D.me().id&&!D.me().dead){
    const m=D.me();
    m.x=kr.gp[1];m.y=kr.gp[2];m.vx=0;m.vy=0;
   }
  }
  renderUI();return;
 }
 GT=D.time();
 krakenTick(dt);renderUI();
}
function silStyle(z){
 return{sc:1.06-z*.32,am:1-z*.46,soft:1+z*1.15,
  core:mix('#070d1a','#123246',z*.55),deep:mix('#0a1220','#173d55',z*.62)};
}
function areaOf(p){let a=0;for(let i=0,n=p.length;i<n;i++){const q=p[(i+1)%n];a+=p[i][0]*q[1]-q[0]*p[i][1]}return a*.5}
function emitPoly(g,p){
 if(p.length<3)return;
 const pts=areaOf(p)<0?p.slice().reverse():p;
 g.moveTo(pts[0][0],pts[0][1]);
 for(let i=1;i<pts.length;i++)g.lineTo(pts[i][0],pts[i][1]);
 g.closePath();
}
function ribbonPts(poly,w0,w1){
 const n=poly.length,pts=[];
 const nrm=j=>{const q=poly[Math.min(n-1,j+1)],r=poly[Math.max(0,j-1)];
  const dx=q.x-r.x,dy=q.y-r.y,d=Math.hypot(dx,dy)||1;return[-dy/d,dx/d]};
 for(let j=0;j<n;j++){const f=j/(n-1),w=(w0+(w1-w0)*f)*.5,nn=nrm(j);pts.push([poly[j].x+nn[0]*w,poly[j].y+nn[1]*w])}
 for(let j=n-1;j>=0;j--){const f=j/(n-1),w=(w0+(w1-w0)*f)*.5,nn=nrm(j);pts.push([poly[j].x-nn[0]*w,poly[j].y-nn[1]*w])}
 return pts;
}
function silUnion(g,s,t,sc,alpha,col){
 const X=D.sx(s.x),Y=D.sy(s.y),ca=Math.cos(s.a),sa=Math.sin(s.a),br=Math.sin(s.breath||0)*.5+.5;
 const sxk=sc*(1+.05*s.jet),syk=sc*(1-.13*s.jet+br*.03);
 const L=(lx,ly)=>[X+(lx*ca-ly*sa)*sxk,Y+(lx*sa+ly*ca)*syk];
 const T=p=>p.map(q=>L(q[0],q[1]));
 const W=p=>({x:X+(D.sx(p.x)-X)*sc,y:Y+(D.sy(p.y)-Y)*sc});
 g.beginPath();
 emitPoly(g,T(MANTLE));emitPoly(g,T(FINA));emitPoly(g,T(FINB));emitPoly(g,T(HEAD));
 const conv=s.conv||.1;
 for(let i=0;i<8;i++)emitPoly(g,ribbonPts(armPoly(s,i,t,conv).map(W),14*sc,1.6*sc));
 for(let k=0;k<2;k++){
  const poly=feelerPts(s,k,t).map(W),n=poly.length;
  emitPoly(g,ribbonPts(poly,7*sc,1.2*sc));
  const tip=poly[n-1],pv=poly[n-2],an=Math.atan2(tip.y-pv.y,tip.x-pv.x);
  emitPoly(g,ellipsePts(tip.x+Math.cos(an)*5*sc,tip.y+Math.sin(an)*5*sc,11*sc,4.6*sc,an,12));
 }
 g.fillStyle=col;g.globalAlpha=alpha;g.fill();
}
function silBody(g,s,a,t){
 if(a<=0.02)return;
 const z=clamp(s.z||0,0,1),S=silStyle(z),X=D.sx(s.x),Y=D.sy(s.y),am=a*S.am;
 g.save();
 g.globalAlpha=Math.min(1,am*.95);
 const R=(200+z*40)*S.sc;
 const halo=g.createRadialGradient(X,Y,10,X,Y,R);
 halo.addColorStop(0,'rgba(3,7,16,'+(.62-z*.22).toFixed(2)+')');
 halo.addColorStop(.42,'rgba(4,9,20,.26)');halo.addColorStop(1,'rgba(3,7,16,0)');
 g.fillStyle=halo;g.beginPath();g.arc(X,Y,R,0,TAU);g.fill();
 silUnion(g,s,t,S.sc*(1+.105*S.soft),am*.11,S.deep);
 silUnion(g,s,t,S.sc*(1+.045*S.soft),am*.20,S.deep);
 silUnion(g,s,t,S.sc,am*.86,S.core);
 g.globalAlpha=1;g.restore();
}
function eyePair(g,s,base,t,dmgR){
 const hurt=s.hurt||0,ea=Math.max(base,.5);
 const me=D.me(),look=clamp(angDiff(s.a,Math.atan2(me.y-s.y,me.x-s.x)),-.55,.55);
 const happy=(s.st==='eat')?(s.sated?.85:.6):0;
 for(const sd of[-1,1]){
  const ex=10,ey=sd*15,R=11.5;
  g.save();g.translate(ex,ey);
  const hg=g.createRadialGradient(0,0,1,0,0,R*2.5);
  hg.addColorStop(0,'rgba(255,64,44,.52)');
  hg.addColorStop(.45,'rgba(190,26,20,.20)');hg.addColorStop(1,'rgba(0,0,0,0)');
  g.globalAlpha=ea;g.fillStyle=hg;g.beginPath();g.arc(0,0,R*2.5,0,TAU);g.fill();
  g.fillStyle='#0a0510';g.beginPath();g.ellipse(0,0,R+2.6,R+1.9,0,0,TAU);g.fill();
  const sg=g.createRadialGradient(-R*.3,-R*.35,1,0,0,R);
  sg.addColorStop(0,'#f6d2c0');sg.addColorStop(.62,'#c98f74');sg.addColorStop(1,'#5c4a3a');
  g.fillStyle=sg;g.beginPath();g.ellipse(0,0,R,R*.9,0,0,TAU);g.fill();
  g.strokeStyle='rgba(150,26,26,'+(.34+.4*dmgR+.3*hurt).toFixed(2)+')';g.lineWidth=.8;
  for(let v=0;v<5;v++){const a0=hs(v+sd*3,17)*TAU;
   g.beginPath();g.moveTo(Math.cos(a0)*R*.94,Math.sin(a0)*R*.84);
   g.quadraticCurveTo(Math.cos(a0+.4)*R*.5,Math.sin(a0+.4)*R*.45,Math.cos(a0+.1)*R*.2,Math.sin(a0+.1)*R*.18);g.stroke()}
  g.save();g.rotate(look*.5);
  const ig=g.createRadialGradient(0,0,1,0,0,R*.72);
  ig.addColorStop(0,'#ff7a3c');ig.addColorStop(.7,'#b32a12');ig.addColorStop(1,'#3a1a08');
  g.fillStyle=ig;g.beginPath();g.ellipse(0,0,R*.72,R*.66,0,0,TAU);g.fill();
  const pw=1.5,ph=R*.52*(1-happy*.45);
  g.fillStyle='#050208';g.beginPath();
  g.moveTo(-ph,0);g.quadraticCurveTo(-ph*.4,-pw,0,-pw*.85);
  g.quadraticCurveTo(ph*.4,-pw,ph,0);g.quadraticCurveTo(ph*.4,pw,0,pw*.85);
  g.quadraticCurveTo(-ph*.4,pw,-ph,0);g.closePath();g.fill();g.restore();
  g.fillStyle='rgba(255,255,255,.72)';g.beginPath();g.ellipse(-R*.34,-R*.4,2.5,1.7,-.5,0,TAU);g.fill();
  g.fillStyle='rgba(255,255,255,.3)';g.beginPath();g.arc(R*.3,R*.34,1.2,0,TAU);g.fill();
  if(s.blinking||happy>.3){
   g.fillStyle='#2a1220';g.beginPath();g.ellipse(0,0,R+1,R*(happy>.3?.46:.96),0,0,TAU);g.fill();
   g.strokeStyle='rgba(10,4,10,.9)';g.lineWidth=1.4;g.beginPath();g.moveTo(-R,0);g.lineTo(R,0);g.stroke()}
  g.strokeStyle='rgba(8,3,10,.85)';g.lineWidth=2.6;
  g.beginPath();g.moveTo(-R*.95,-R*.72*sd);g.quadraticCurveTo(0,-R*(1.12+happy*.35)*sd,R*.95,-R*.5*sd);g.stroke();
  g.restore();
 }
}
function mawDraw(g,s,t){
 const chew=s.chew||0,eating=s.st==='eat'&&!s.sated;
 const open=eating?(.42+chew*.5):(s.st==='eat'?.18+chew*.2:(s.st==='maw')?(.5+chew*.5):(s.st==='grab'?.5:.12));
 g.save();g.translate(MOUTH,0);
 if(open>.2){
  const gg=g.createRadialGradient(0,0,1,0,0,26+open*12);
  gg.addColorStop(0,'rgba(255,58,40,'+(.42*open).toFixed(2)+')');gg.addColorStop(1,'rgba(120,10,10,0)');
  g.fillStyle=gg;g.beginPath();g.arc(0,0,26+open*12,0,TAU);g.fill()}
 const rr=(6+open*9)*(1-chew*.2);
 g.fillStyle='#1a0710';g.beginPath();g.ellipse(0,0,rr+3,rr+2,0,0,TAU);g.fill();
 const ig=g.createRadialGradient(0,0,1,0,0,rr);
 ig.addColorStop(0,'#7d1418');ig.addColorStop(.6,'#3d070c');ig.addColorStop(1,'#120306');
 g.fillStyle=ig;g.beginPath();g.ellipse(0,0,rr,rr*.9,0,0,TAU);g.fill();
 for(let i=0;i<10;i++){
  const a=i/10*TAU+t*(open>.4?.9:.25),L2=3.4+open*6.5;
  g.save();g.rotate(a);g.fillStyle='#e6d8c2';
  g.beginPath();g.moveTo(rr*.92,-1.9);g.lineTo(rr*.92-L2,0);g.lineTo(rr*.92,1.9);g.closePath();g.fill();
  g.strokeStyle='rgba(60,20,20,.5)';g.lineWidth=.5;g.stroke();g.restore()}
 g.fillStyle='#0d0409';
 g.beginPath();g.moveTo(-2,-rr*.55);g.quadraticCurveTo(rr*.85,-rr*.2,rr*.5,0);
 g.quadraticCurveTo(rr*.85,rr*.2,-2,rr*.55);g.quadraticCurveTo(rr*.2,0,-2,-rr*.55);g.closePath();g.fill();
 g.strokeStyle='rgba(226,206,180,'+(.3+open*.5).toFixed(2)+')';g.lineWidth=1;g.stroke();
 if((s.swallow||0)>.05){
  g.globalAlpha=Math.min(1,s.swallow);
  const bulge=1+chew*.22;
  g.fillStyle='#2b1a24';g.beginPath();g.ellipse(-rr*.2,0,rr*.55*bulge,rr*.42*bulge,0,0,TAU);g.fill();
  g.strokeStyle='rgba(255,190,170,.25)';g.lineWidth=.8;g.stroke();
  g.globalAlpha=1}
 g.restore();
}
function detailBody(g,s,alpha,above,t){
 if(alpha<=0.02)return;
 const conv=s.conv||.1,dmgR=clamp(1-s.hp/TENT_HP,0,1);
 const breath=Math.sin(s.breath||0)*.5+.5,jerk=(s.tw||0),chew=s.chew||0;
 const X=D.sx(s.x),Y=D.sy(s.y);
 g.save();g.globalAlpha=alpha;
 g.save();g.translate(X,Y);g.rotate(s.a);
 g.scale(1+.06*s.jet+jerk*.02+chew*.06,1-.15*s.jet+breath*.035-jerk*.02-chew*.05);
 const mg=g.createLinearGradient(-190,0,30,0);
 mg.addColorStop(0,'#0d0512');mg.addColorStop(.32,'#2a0f26');
 mg.addColorStop(.62,'#5c1c30');mg.addColorStop(.88,'#6b2a44');mg.addColorStop(1,'#7d3450');
 g.fillStyle=mg;
 g.beginPath();g.moveTo(20,0);
 g.bezierCurveTo(4,-32,-62,-38,-112,-19);g.bezierCurveTo(-142,-9,-168,-4,-192,0);
 g.bezierCurveTo(-168,4,-142,9,-112,19);g.bezierCurveTo(-62,38,4,32,20,0);g.closePath();g.fill();
 g.fillStyle='#3a1020';
 for(const sd of[-1,1]){
  g.beginPath();g.moveTo(-124,sd*11);g.quadraticCurveTo(-172,sd*40,-198,sd*13);
  g.lineTo(-186,sd*9);g.lineTo(-192,sd*5);g.lineTo(-178,sd*6);
  g.quadraticCurveTo(-152,sd*3,-124,sd*2);g.closePath();g.fill()}
 g.strokeStyle='rgba(6,2,10,.55)';g.lineWidth=1.7;
 for(let i=0;i<6;i++){g.beginPath();g.moveTo(-104+i*22,-22+i*1.6);
  g.quadraticCurveTo(-76+i*22,0,-104+i*22,22-i*1.6);g.stroke()}
 for(let i=0;i<11;i++){
  const px=-150+hs(i,3)*160,py=(hs(i,7)-.5)*46,rr=3+hs(i,11)*7;
  g.fillStyle='rgba(196,182,158,'+(.05+.07*hs(i,13)).toFixed(3)+')';
  g.beginPath();g.ellipse(px,py,rr,rr*.6,hs(i,17)*3,0,TAU);g.fill()}
 const ag=aggr();
 for(let i=0;i<20;i++){
  const px=-160+hs(i,37)*180,py=(hs(i,41)-.5)*48,w=Math.abs(Math.sin(t*2.9-px*.045+i*.6));
  g.fillStyle='rgba(226,46,52,'+(.10+(.26*ag+.3*dmgR)*w).toFixed(3)+')';
  g.beginPath();g.arc(px,py,1.5+hs(i,43)*2.4,0,TAU);g.fill()}
 const wounds=Math.round(dmgR*5);
 for(let i=0;i<wounds;i++){
  const px=-130+hs(i,53)*140,py=(hs(i,59)-.5)*40,a0=hs(i,61)*TAU,L2=8+hs(i,67)*12;
  g.strokeStyle='rgba(12,3,8,.85)';g.lineWidth=3.2;g.lineCap='round';
  g.beginPath();g.moveTo(px,py);g.lineTo(px+Math.cos(a0)*L2,py+Math.sin(a0)*L2*.6);g.stroke();
  g.strokeStyle='rgba(178,32,32,'+(.4+.35*(s.hurt||0)).toFixed(2)+')';g.lineWidth=1.4;
  g.beginPath();g.moveTo(px,py);g.lineTo(px+Math.cos(a0)*L2,py+Math.sin(a0)*L2*.6);g.stroke()}
 g.restore();
 g.lineCap='round';
 const pal=[ARMA,ARMB];
 for(let i=0;i<8;i++){
  const poly=armPoly(s,i,t,conv),cols=pal[i%2];
  for(let j=1;j<poly.length;j++){
   const f=j/(poly.length-1);
   g.strokeStyle=cols[Math.min(9,j)];g.lineWidth=(13*(1-f*.86)+1.5)*(1+dmgR*.06);
   g.beginPath();g.moveTo(D.sx(poly[j-1].x),D.sy(poly[j-1].y));g.lineTo(D.sx(poly[j].x),D.sy(poly[j].y));g.stroke()}
  for(let j=2;j<poly.length-1;j+=3){
   const f=j/(poly.length-1);
   const dx=poly[j].x-poly[j-1].x,dy=poly[j].y-poly[j-1].y,dl=Math.hypot(dx,dy)||1;
   const nx=-dy/dl,ny=dx/dl,w=(13*(1-f*.86))*.36;
   for(const sd of[-1,1]){
    const cx=D.sx(poly[j].x+nx*w*sd),cy=D.sy(poly[j].y+ny*w*sd),rr=Math.max(1.1,w*.44);
    g.fillStyle='rgba(232,206,214,'+(.72*alpha).toFixed(3)+')';g.beginPath();g.arc(cx,cy,rr,0,TAU);g.fill();
    g.fillStyle='rgba(28,8,16,.8)';g.beginPath();g.arc(cx,cy,rr*.44,0,TAU);g.fill()}}
 }
 g.save();g.translate(X,Y);g.rotate(s.a);
 const hg2=g.createLinearGradient(-14,0,30,0);
 hg2.addColorStop(0,'#4a1a30');hg2.addColorStop(1,'#8a3a52');
 g.fillStyle=hg2;g.beginPath();g.ellipse(8,0,24,19,0,0,TAU);g.fill();
 g.strokeStyle='rgba(8,3,10,.5)';g.lineWidth=1.4;g.stroke();
 mawDraw(g,s,t);eyePair(g,s,alpha,t,dmgR);
 g.restore();
 if(above){
  g.save();g.globalAlpha=alpha*(.2+.14*Math.sin(t*6));
  g.strokeStyle='#ff4a34';g.lineWidth=2.4;g.translate(X,Y);g.rotate(s.a);
  g.beginPath();g.moveTo(22,0);
  g.bezierCurveTo(4,-34,-64,-40,-114,-21);g.bezierCurveTo(-144,-10,-170,-4,-194,0);
  g.bezierCurveTo(-170,4,-144,10,-114,21);g.bezierCurveTo(-64,40,4,34,22,0);
  g.closePath();g.stroke();g.restore()}
 g.globalAlpha=1;g.restore();
}
function detailFeeler(g,s,k,t,a,above){
 if(a<=0.02)return;
 const poly=feelerPts(s,k,t),tip=poly[poly.length-1],pv=poly[poly.length-2];
 const hunt=s.mode==='hunt'&&k===s.fk&&s.ext>.02;
 g.save();g.lineCap='round';g.globalAlpha=a;
 if(above&&k===s.fk&&s.ext>.02&&D.solid(tip.x,tip.y)){
  g.fillStyle='rgba(3,22,38,.34)';g.beginPath();g.ellipse(D.sx(tip.x)+3,D.sy(tip.y)+6,14,5.5,0,0,TAU);g.fill()}
 if(hunt){
  const gg=g.createRadialGradient(D.sx(tip.x),D.sy(tip.y),1,D.sx(tip.x),D.sy(tip.y),26);
  gg.addColorStop(0,'rgba(255,60,44,.28)');gg.addColorStop(1,'rgba(255,60,44,0)');
  g.fillStyle=gg;g.beginPath();g.arc(D.sx(tip.x),D.sy(tip.y),26,0,TAU);g.fill()}
 for(let j=1;j<poly.length;j++){
  const f=j/(poly.length-1);
  g.strokeStyle=FEELA[Math.min(12,j)];g.lineWidth=6.2*(1-f*.72)+1.1;
  g.beginPath();g.moveTo(D.sx(poly[j-1].x),D.sy(poly[j-1].y));g.lineTo(D.sx(poly[j].x),D.sy(poly[j].y));g.stroke();
  if(j%3===0){
   const dx=poly[j].x-poly[j-1].x,dy=poly[j].y-poly[j-1].y,dl=Math.hypot(dx,dy)||1;
   const nx=-dy/dl,ny=dx/dl,w=(6.2*(1-f*.72))*.4;
   g.fillStyle='rgba(236,214,220,.6)';
   g.beginPath();g.arc(D.sx(poly[j].x+nx*w),D.sy(poly[j].y+ny*w),Math.max(.8,w*.42),0,TAU);g.fill()}}
 g.translate(D.sx(tip.x),D.sy(tip.y));g.rotate(Math.atan2(tip.y-pv.y,tip.x-pv.x));
 const cg=g.createLinearGradient(-6,0,20,0);
 cg.addColorStop(0,'#6b2440');cg.addColorStop(1,'#a84a62');
 g.fillStyle=cg;g.beginPath();g.ellipse(6,0,12,5.4,0,0,TAU);g.fill();
 g.strokeStyle='rgba(10,3,10,.55)';g.lineWidth=1;g.stroke();
 g.fillStyle='rgba(240,216,222,.85)';
 for(let q=0;q<6;q++){g.beginPath();g.arc(1+q*2.2,(q%2?2.2:-2.2),1.3,0,TAU);g.fill()}
 g.strokeStyle='#e8d8be';g.lineWidth=1.6;
 for(const sd of[-1,1]){g.beginPath();g.moveTo(15,sd*2.4);g.quadraticCurveTo(21,sd*6,25,sd*1.2);g.stroke()}
 g.restore();
}
function drawSea(g){
 if(!ready||!kr)return;
 const s=kr;
 silBody(g,s,s.vis*.92*(1-clamp(s.reveal||0,0,1)),GT);
}
function drawTop(g){
 if(!ready)return;
 const t=GT,s=kr;
 if(s&&s.vis>0.03){
  const a=s.vis*.95;
  if(s.st==='grab'||s.st==='maw'||s.st==='eat')detailBody(g,s,a*clamp(s.reveal||0,0,1),true,t);
  for(let k=0;k<2;k++){
   const rv=feelReveal(s,k);
   if(rv>.005)detailFeeler(g,s,k,t,a*rv,true);
  }
 }
 for(const p of parts){
  const a=Math.max(0,p.l/p.m);
  g.globalAlpha=a*(p.ink?.46:1);g.fillStyle=p.c;
  g.beginPath();g.arc(D.sx(p.x),D.sy(p.y),p.s*(p.ink?(1.3-a*.3):(.4+a*.8)),0,TAU);g.fill()}
 g.globalAlpha=1;
}
/* единый лут: остаток на острове считаем по маске taken */
function islandLootLeft(i){
 const L=window.RaftLoot;
 if(L&&typeof L.islandLeft==='function')return L.islandLeft(i)|0;
 if(L&&typeof L.islandNodes==='function'){
  const total=L.islandNodes(i)|0,m=i.taken|0;let taken=0;
  for(let b=0;b<total;b++)if(m&(1<<b))taken++;
  return Math.max(0,total-taken);
 }
 if(Array.isArray(i.loot))return i.loot.filter(l=>!l.taken).length;
 return 0;
}
function targets(){
 const me=D.me(),out=[];
 if(!D.onRaft()||Math.hypot(me.x,me.y)>90)
  out.push({id:'raft',ic:'🛶',n:'Плот',x:0,y:0,sub:Math.round(Math.hypot(me.x,me.y))+'м',warn:Math.hypot(me.x,me.y)>700});
 const isl=(D.islands?D.islands():[]).slice()
  .sort((a,b)=>Math.hypot(a.x-me.x,a.y-me.y)-Math.hypot(b.x-me.x,b.y-me.y)).slice(0,4);
 for(const i of isl){
  const left=islandLootLeft(i);
  out.push({id:i.id,ic:i.ic,n:i.name,x:i.x,y:i.y,sub:Math.round(Math.hypot(i.x-me.x,i.y-me.y))+'м',left,done:left===0})}
 return out;
}
function drawWaypoint(g){
 if(!ready||pin==null)return;
 const t=targets().find(q=>q.id===pin);if(!t)return;
 const V=D.view(),rx=(t.x-V.cam.x)*V.ZOOM+V.W/2,ry=(t.y-V.cam.y)*V.ZOOM+V.H/2,m=52;
 if(rx>m&&rx<V.W-m&&ry>m&&ry<V.H-m)return;
 const cx=clamp(rx,m,V.W-m),cy=clamp(ry,m,V.H-m),an=Math.atan2(ry-cy,rx-cx);
 g.save();g.translate(cx,cy);g.rotate(an);g.globalAlpha=.9;g.fillStyle=pin==='raft'?'#ffd76a':'#5fd0c8';
 g.beginPath();g.moveTo(15,0);g.lineTo(-8,-9);g.lineTo(-4,0);g.lineTo(-8,9);g.closePath();g.fill();g.restore();
 g.save();g.globalAlpha=.9;g.font='600 11px system-ui';g.textAlign='center';
 g.fillStyle='rgba(0,20,40,.6)';g.fillText(t.ic+' '+t.n,cx+1,cy+23);
 g.fillStyle='#d9fff4';g.fillText(t.ic+' '+t.n,cx,cy+22);g.restore();
}
function injectStyle(){
 if(styleDone)return;styleDone=true;
 const st=document.createElement('style');
 st.textContent=`#worldPanel{position:static;width:100%;padding:7px 9px}#wpHead{display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;margin-bottom:5px}#wpDot{width:8px;height:8px;border-radius:50%;flex:0 0 auto;background:#5fd08a;box-shadow:0 0 8px currentColor;color:#5fd08a}#wpHead.warn #wpDot{background:#e8b13a;color:#e8b13a}#wpHead.hot #wpDot{background:#d9483c;color:#d9483c;animation:wpPulse .5s infinite}#wpHead.eye #wpDot{background:#7f5aa8;color:#7f5aa8;animation:wpPulse 3.2s infinite}@keyframes wpPulse{0%,100%{opacity:1}50%{opacity:.2}}#wpHead .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#wpNoiseRow{display:flex;align-items:center;gap:5px;margin:0 0 5px;font-size:9.5px;color:var(--mut,#4b6a78)}#wpNoiseRow .ic{font-size:10px;transition:transform .12s,filter .2s;filter:grayscale(1);opacity:.55}#wpNoiseRow.flash .ic{transform:scale(1.3)}#wpNoiseRow.hear .ic{filter:none;opacity:1}#wpNoiseRow.hear{color:#e8b13a}#wpNoiseRow.full{color:#ff8a7a}#wpNoise{flex:1;height:6px;border-radius:3px;background:rgba(127,127,127,.26);overflow:hidden;box-shadow:inset 0 1px 2px rgba(0,20,40,.25);position:relative}#wpNoise i{display:block;height:100%;width:0;border-radius:3px;background:linear-gradient(90deg,#5fd08a,#e8b13a 52%,#d9483c);transition:width .1s linear}#wpNoiseRow.flash #wpNoise i{box-shadow:0 0 8px rgba(255,196,107,.9)}#wpNoiseRow.full #wpNoise i{box-shadow:0 0 10px rgba(217,72,60,.95)}#wpEar{font-size:9px;letter-spacing:.04em;opacity:.85;white-space:nowrap}.wpRow{display:flex;align-items:center;gap:5px;width:100%;padding:3px 5px;margin-top:2px;border-radius:7px;border:1px solid transparent;background:rgba(255,255,255,.16);color:inherit;font:inherit;font-size:10.5px;cursor:pointer;text-align:left;transition:background .12s,border-color .12s,transform .1s}.wpRow:hover{background:rgba(255,196,107,.24);border-color:rgba(255,196,107,.5)}.wpRow:active{transform:scale(.97)}.wpRow.on{border-color:#5fd0c8;background:rgba(95,208,200,.22)}.wpRow.raft.on{border-color:#ffd76a;background:rgba(255,215,106,.22)}.wpRow.alert{border-color:rgba(217,72,60,.6);background:rgba(217,72,60,.18)}.wpRow .i{flex:0 0 auto;font-size:11px}.wpRow .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wpRow .d{flex:0 0 auto;opacity:.75;font-variant-numeric:tabular-nums}.wpRow .c{flex:0 0 auto;min-width:14px;height:14px;border-radius:7px;background:linear-gradient(135deg,#ffd28a,#e0922f);color:#2a1602;font-size:9px;font-weight:700;display:flex;align-items:center;justify-content:center;padding:0 3px}.wpRow .c.off{background:rgba(140,160,172,.45);color:#e6f3fa}.wpEmpty{font-size:10.5px;color:var(--mut,#4b6a78);padding:3px 5px;opacity:.8}@media (max-height:560px){.wpRow .n{display:none}}@media (max-width:380px){.wpRow{font-size:9.5px}#wpEar{display:none}}`;
 document.head.appendChild(st);
}
function buildUI(){
 const col=document.getElementById('leftcol');
 if(!col||document.getElementById('worldPanel'))return;
 injectStyle();
 const box=document.createElement('div');box.id='worldPanel';box.className='p';
 box.innerHTML='<div id="wpHead"><span id="wpDot"></span><span class="t" id="wpTxt">Океан спокоен</span></div>'+
  '<div id="wpNoiseRow"><span class="ic">👣</span><span id="wpNoise"><i></i></span><span id="wpEar">—</span></div><div id="wpList"></div>';
 col.appendChild(box);
 ui={head:box.querySelector('#wpHead'),txt:box.querySelector('#wpTxt'),
  nrow:box.querySelector('#wpNoiseRow'),noise:box.querySelector('#wpNoise i'),ear:box.querySelector('#wpEar'),
  list:box.querySelector('#wpList'),sig:null,rows:[]};
 box.addEventListener('click',e=>{
  const b=e.target.closest?e.target.closest('.wpRow'):null;if(!b)return;
  const id=b.dataset.id==='raft'?'raft':+b.dataset.id;
  pin=(pin===id)?null:id;renderUI();
  if(pin!=null){const t=targets().find(q=>q.id===pin);if(t)D.toast('📍 Курс: '+t.n)}});
 renderUI();
}
function renderUI(){
 if(!ui)return;
 const me=D.me();let cls='',txt='Океан спокоен';
 const heat=kr?(kr.heat||0):0;
 const full=heat>=HEAR_ON;
 if(kr){
  const rv=kr.reveal||0;
  switch(kr.st){
   case 'roam':{
    const d=Math.hypot(kr.x-me.x,kr.y-me.y);
    if(full){cls='hot';txt='🦑 Он услышал! Идёт к плоту'}
    else if(earshot&&heat>.08){cls='warn';txt='🦑 Он слышит шаги…'}
    else if((kr.bored||0)>(kr.boredMax||BORED_MAX)*.6){cls='eye';txt='🦑 Кружит без дела… кажется, заскучал'}
    else if(d<430){cls='eye';txt='🦑 Что-то кружит под плотом'}
    else if(Math.hypot(kr.x,kr.y)<620){cls='eye';txt='🦑 Тень скользит в глубине'}
    else txt='Глубина тихо дышит…';break}
   case 'approach':cls='hot';txt=kr.mode==='hunt'?'🦑 Оно плывёт к пловцу!':'🦑 Идёт на шум шагов';break;
   case 'windup':cls='warn';txt='🦑 Замерло… готовится';break;
   case 'feel':cls=kr.mode==='hunt'?'hot':'warn';txt=kr.mode==='hunt'?'🦑 Бросок щупальца!':'🦑 Щупальце ощупывает плот';break;
   case 'grab':cls='hot';txt=kr.dragging?'🦑 КАЛЬМАР! Тащит к пасти!':'🦑 КАЛЬМАР! Бей копьём!';break;
   case 'maw':cls='hot';txt='🦑 Кусает! Бей копьём!';break;
   case 'eat':{
    cls='warn';
    if(kr.sated)txt='🦑 Насытилась… уходит на глубину · '+Math.max(0,Math.ceil(kr.satedT||0))+'с';
    else{
     const chewing=(kr.eatT||0)<CHEW_TIME;
     txt=chewing?'🦑 Жуёт…':'🦑 Выплёвывает вещи · '+Math.max(0,Math.ceil((kr.eatDur||6)-(kr.eatT||0)))+'с';
    }
    break}
   case 'retreat':cls=rv>.2?'warn':'';txt=rv>.2?'🦑 Тварь уходит на глубину':'🦑 Скрылось в глубине';break;
  }
  if(attackable(kr.st)&&(kr.hp<TENT_HP||rv>.3))txt+=' · '+Math.max(0,kr.hp)+'/50';
 }else if((D.got()||0)>=threshold()&&cdHidden>1){
  txt='🌊 Глубина спокойна · '+Math.ceil(cdHidden)+'с';
 }
 ui.head.className=cls;ui.txt.textContent=txt;
 ui.noise.style.width=Math.round(clamp(heat/HEAR_ON,0,1)*100)+'%';
 ui.nrow.classList.toggle('flash',noiseFlash>.35);
 ui.nrow.classList.toggle('hear',!!earshot);
 ui.nrow.classList.toggle('full',full);
 ui.ear.textContent=kr?(earshot?(full?'СЛЫШИТ!':'слышит'):'вне слуха'):'—';
 const tg=targets(),sig=tg.map(t=>t.id).join(',');
 if(sig!==ui.sig){
  ui.sig=sig;
  ui.list.innerHTML=tg.length?tg.map(t=>
   '<button class="wpRow'+(t.id==='raft'?' raft':'')+'" data-id="'+t.id+'" type="button">'+
   '<span class="i">'+t.ic+'</span><span class="n">'+t.n+'</span><span class="d" data-d="'+t.id+'">—</span>'+
   (t.id==='raft'?'':'<span class="c" data-c="'+t.id+'">0</span>')+'</button>').join('')
   :'<div class="wpEmpty">Впереди только вода…</div>';
  ui.rows=[...ui.list.querySelectorAll('.wpRow')];
 }
 for(const t of tg){
  const d=ui.list.querySelector('[data-d="'+t.id+'"]');if(d)d.textContent=t.sub;
  const c=ui.list.querySelector('[data-c="'+t.id+'"]');
  if(c){c.textContent=t.left;c.className='c'+(t.done?' off':'')}
  const row=ui.rows.find(r=>r.dataset.id===String(t.id));
  if(row){row.classList.toggle('on',pin===t.id);row.classList.toggle('alert',!!t.warn)}
 }
}
/* ---------- сеть ---------- */
function netState(){
 const s=kr;
 return{
  c:Math.round(D.time()*1000),
  k:s?[Math.round(s.x),Math.round(s.y),+s.a.toFixed(2),s.st,s.hp,Math.round(s.ext*100),
   Math.round(s.tx),Math.round(s.ty),s.victim||'',Math.round(s.biteT*10),s.fk|0,s.ph||'',
   Math.round(s.jet*100),Math.round(s.slack*100),s.dragging?1:0,s.mode,
   s.blinking?1:0,Math.round((s.tw||0)*100),Math.round((s.reveal||0)*100),Math.round((s.z||0)*100),
   Math.round((s.frv||0)*100),s.seedInt|0,Math.round(s.conv*100),Math.round(s.angTip*100)/100,
   Math.round(s.breath*100)/100,Math.round((s.hurt||0)*100),
   Math.round((s.chew||0)*100),Math.round((s.swallow||0)*100),
   s.eatId||'',s.sated?1:0,Math.round((s.eatT||0)*10),Math.round((s.eatDur||6)*10),
   Math.round((s.satedT||0)*10)]:null,
  gp:s&&s.gp?[s.gp[0],Math.round(s.gp[1]*10)/10,Math.round(s.gp[2]*10)/10]:null,
  h:hits.slice(-12),u:pushes.slice(-6),
  et:(s&&s.st==='eat'&&s.eatId)?[[s.eatId,Math.max(.5,(s.sated?(s.satedT||0):((s.eatDur||6)-(s.eatT||0)))+.8)]]:[],
  n:Math.round((s?(s.heat||0):0)*100),e:earshot
 };
}
function applyState(s){
 if(!s)return;
 if(typeof s.c==='number'){
  const co=s.c/1000-D.time();
  clockOff=(clockOff==null)?co:clockOff+(co-clockOff)*.2;
 }
 if(s.k){
  const k=s.k,si=k[21]|0;
  if(!kr){
   kr={x:k[0],y:k[1],nx:k[0],ny:k[1],a:k[2],na:k[2],st:k[3],hp:k[4],ext:0,tx:k[6],ty:k[7],
    ntx:k[6],nty:k[7],victim:null,biteT:0,vis:0,sub:1,jet:0,slack:.42,fk:0,ph:null,conv:.1,angTip:k[2],
    t:0,gp:null,seedInt:si,armLen:armLenOf(si),mode:'tile',dragging:false,blinkLeft:3,blinking:false,twT:2,tw:0,breath:0,hurt:0,reveal:0,frv:0,
    chew:0,swallow:0,eatT:0,eatDur:6,eatList:[],eatIdx:0,eatNext:0,eatId:null,sated:0,satedT:0,
    bored:0,boredMax:BORED_MAX,bye:0,
    z:.7,zT:.6,zW:6,heat:0,cool:0,raftCd:0,alert:0,hx0:0,hy0:0,wd:1,tries:0,attacks:0,maxAtk:3,notice:0,noAgro:0,agro:false,cd:0,pt:0,pt2:0,crawls:0,tipV:140,rd:0,ax:0,ay:0,sx:0,sy:0,wx:null,wy:0,target:null};
   buf.length=0;
  }
  if((kr.seedInt|0)!==si){kr.seedInt=si;kr.armLen=armLenOf(si)}
  if(k[3]==='grab'&&kr.st!=='grab'){kr.reveal=0;inkAt(kr.x,kr.y,8,40);buf.length=0}
  if(k[3]!==kr.st&&(k[3]==='retreat'||k[3]==='roam')&&buf.length)buf.length=0;
  kr.st=k[3];
  if(k[4]<kr.hp)kr.hurt=1;
  kr.hp=k[4];kr.victim=k[8]||null;kr.biteT=(k[9]|0)/10;
  kr.fk=k[10]|0;kr.ph=k[11]||null;kr.dragging=!!k[14];kr.mode=k[15]||'tile';
  kr.blinking=!!k[16];kr.sated=k[29]?1:0;
  kr.eatDur=(k[31]!=null?k[31]:60)/10;
  kr.nx=k[0];kr.ny=k[1];kr.na=k[2];kr.ntx=k[6];kr.nty=k[7];
  pushBufK(k,s.c!=null?s.c:Math.round(D.time()*1000));
  if(buf.length===1){kr.x=k[0];kr.y=k[1];kr.a=k[2];kr.tx=k[6];kr.ty=k[7];
   kr.ext=(k[5]|0)/100;kr.slack=(k[13]|0)/100;kr.z=(k[19]|0)/100;kr.reveal=(k[18]|0)/100;kr.frv=(k[20]|0)/100;
   kr.eatT=(k[30]!=null?k[30]:0)/10;kr.satedT=(k[32]!=null?k[32]:0)/10}
 }else{kr=null;buf.length=0}
 if(typeof s.n==='number'&&kr)kr.heat=s.n/100;
 earshot=s.e?1:0;
 if(kr)kr.gp=s.gp||null;
 if(Array.isArray(s.et)&&D.setEaten){
  const map=new Map(s.et.map(e=>[e[0],e[1]]));
  for(const p of D.players()){
   const t=map.get(p.id);
   if(t!=null&&t>0)D.setEaten(p.id,true,t);
   else if(p.eaten)D.setEaten(p.id,false,0);
  }
 }
 const me=D.me();
 if(Array.isArray(s.h))for(const h of s.h){if(h[0]<=lastHit)continue;lastHit=h[0];if(h[1]===me.id)D.hurt(h[2],h[3],h[4])}
 if(Array.isArray(s.u))for(const u of s.u){if(u[0]<=pushSeq)continue;pushSeq=u[0];if(u[1]===me.id)D.knock(me.id,u[2],u[3])}
}
function applyEvent(e){
 if(!e)return;
 if(D.net.on()&&D.net.host())return;
 switch(e.e){
  case 'spawn':buf.length=0;D.sfx('warn');break;
  case 'grab':buf.length=0;shakeReq=11;D.sfx('warn');
   if(e.v===D.me().id)D.toast('🦑 КАЛЬМАР! Он схватил тебя — бей копьём!');
   else D.toast('🦑 Кальмар схватил игрока!');break;
  case 'eat':shakeReq=13;D.sfx('gulp');
   if(D.setEaten)D.setEaten(e.v,true,e.dur||10);
   if(e.v===D.me().id)D.toast('🦑 Кальмар проглотил тебя…');
   else D.toast('🦑 Кальмар проглотил игрока!');break;
  case 'spit':
   if(e.b){burst(e.x,e.y,'#c9b79a',10,120,.5);D.sfx('crunch')}
   else{burst(e.x,e.y,'#dff2fb',7,90,.4);D.sfx('spit')}
   break;
  case 'sated':
   D.toast('🦑 Тварь насытилась и уходит на глубину…');break;
  case 'done':
   if(D.setEaten)D.setEaten(e.v,false,0);
   if(D.respawnEaten)D.respawnEaten(e.v);
   D.toast('🦑 Тварь уходит на глубину. Лови свои вещи!');break;
  case 'scare':buf.length=0;D.sfx('warn');D.toast('🦑 Тварь отступает и растворяется в глубине!');break;
  case 'warn':D.sfx('warn');D.toast(e.k==='hunt'?'🦑 Оно плывёт к пловцу!':'🦑 Он услышал шаги и идёт к плоту!');break;
  case 'lose':D.toast('🦑 Кальмар потерял интерес и уходит на глубину');break;
  case 'bite':D.sfx('nibble');shakeReq=Math.max(shakeReq,4);break;
  case 'stab':D.sfx('harpoon');shakeReq=Math.max(shakeReq,3);
   burst(e.x,e.y,'#8a3a52',10,140,.5);burst(e.x,e.y,'#ffd9d3',4,80,.35);break;
 }
 renderUI();
}
const serialize=()=>({});
function restore(){kr=null;cdHidden=5;farSpawn=false;ambientHeat=0;noiseFlash=0;earshot=0;parts.length=0;
 hits=[];lastHit=0;pushes=[];pushSeq=0;pin=null;buf.length=0;clockOff=null;lastVX=lastVY=lastVA=0;
 if(ui)ui.sig=null;renderUI()}
function setDifficulty(v){
 if(!['calm','normal','storm'].includes(v))return;
 diff=v;try{localStorage.setItem('rif_threat',v)}catch(e){}
 if(v==='calm'&&kr&&kr.st!=='retreat'&&kr.st!=='roam'&&kr.st!=='eat')depart(BY_BORED,null,6);
 renderUI();
}
function init(d){if(ready)return true;D=d;buildUI();ready=true;GT=0;renderUI();return true}
function krakenPhase(){
 if(!kr)return null;
 const me=D.me();
 if(kr.victim===me.id||kr.eatId===me.id)return kr.st;
 return null;
}
window.RaftWorld={
 init,tick,drawSea,drawTop,drawWaypoint,hit,danger,noise,
 strikeFrom:(id,x,y)=>strike(id,x,y),
 playerDied,holds,dropDead,krakenPhase,
 krakenPos:()=>kr?{x:kr.x,y:kr.y}:null,
 isGrabbed:()=>kr&&(kr.st==='grab'||kr.st==='maw')?kr.victim:null,
 netState,applyState,applyEvent,serialize,restore,setDifficulty,
 difficulty:()=>diff,isReady:()=>ready
};
})();