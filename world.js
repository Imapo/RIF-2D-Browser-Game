/* ============================================================
   RIF — мир: ГИГАНТСКИЙ КАЛЬМАР.
   Маяков больше нет: кальмар ничего не боится, кроме копья.
   Острова и плот рисует index.html; здесь только кальмар,
   компас (плот + ближайшие острова) и уровень угрозы.
   ИИ: roam → approach → windup → feel → grab/maw → retreat.
   ============================================================ */
(function(){
'use strict';
const TAU=Math.PI*2;
const TENT_HP=50,SPEAR_DMG=10,BITE_DMG=45,BITE_CD=5,MAW_R=46,GRAB_R=26,MELEE=140,MAX_TENT_LEN=175,HUNT_STAND=150;
let D=null,ready=false,diff='normal',ui=null,styleDone=false;
try{const v=localStorage.getItem('rif_threat');if(['calm','normal','storm'].includes(v))diff=v}catch(e){}

let kr=null,cdHidden=8,hits=[],hitSeq=0,lastHit=0,pushes=[],pushSeq=0;
let parts=[],shakeReq=0,pin=null;

const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const dist=(a,b,c,d)=>Math.hypot(a-c,b-d);
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
function aggr(){const b={calm:.6,normal:1,storm:1.45}[diff]||1;return b*(.4+.6*Math.min(1,(D.got()||0)/110))}
const enraged=()=>aggr()>1.15;
const threshold=()=>diff==='storm'?4:diff==='calm'?20:10;
function burst(x,y,col,n,sp,life){for(let i=0;i<n;i++){const a=Math.random()*TAU,v=sp*(.35+Math.random());
 parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,l:life*(.6+Math.random()*.7),m:life,c:col,s:1.2+Math.random()*2.4})}}
function tickParts(dt){for(let i=parts.length-1;i>=0;i--){const p=parts[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=.94;p.vy*=.94;p.l-=dt;if(p.l<=0)parts.splice(i,1)}}
const attackable=st=>st==='windup'||st==='feel'||st==='grab'||st==='maw';

/* ---------- геометрия ---------- */
function armPoly(s,i,t,conv){
 const spread=(i-3.5)*0.30;
 const base=s.a+spread*(1-conv)+(conv?(s.angTip-s.a)*conv+(i-3.5)*0.10:0);
 const len=s.armLen[i]*(1-conv*0.35),pts=[];
 for(let f=0;f<=1.001;f+=0.125){
  const wave=Math.sin(f*3.0+t*2.1+i*1.7)*0.26*f+Math.sin(t*0.8+i*0.9)*0.05;
  const curl=conv?Math.sin(f*2.2+t*3+i)*0.18*f:0;
  const ang=base+wave+curl,r=len*f;
  pts.push({x:s.x+Math.cos(ang)*r,y:s.y+Math.sin(ang)*r});
 }
 return pts;
}
const angDiff=(a,b)=>{let d=(b-a)%TAU;if(d>Math.PI)d-=TAU;if(d<-Math.PI)d+=TAU;return d};
const turnTo=(a,b,m)=>a+clamp(angDiff(a,b),-m,m);
const MOUTH=24,mouthOf=s=>({x:s.x+Math.cos(s.a)*MOUTH,y:s.y+Math.sin(s.a)*MOUTH});
const rootOf=(s,k)=>{const c=Math.cos(s.a),n=Math.sin(s.a);return{x:s.x+c*26-n*(k?5:-5),y:s.y+n*26+c*(k?5:-5)}};
const idleTip=(s,k,t,m)=>{const r=rootOf(s,k),c=Math.cos(s.a),n=Math.sin(s.a),w=Math.sin(t*1.6+k*2.1)*(9+(m||0));return{x:r.x+c*54-n*w,y:r.y+n*54+c*w}};
function feelerPts(s,k,t){
 const R=rootOf(s,k),act=k===s.fk&&s.ext>.02,T=act?{x:s.tx,y:s.ty}:idleTip(s,k,t,s.st==='windup'?9:0);
 const dx=T.x-R.x,dy=T.y-R.y,L=Math.hypot(dx,dy)||1,nx=-dy/L,ny=dx/L,sl=act?s.slack:.5,amp=Math.min(30,L*.14)*(.3+sl)+2,pts=[];
 for(let i=0;i<=12;i++){const f=i/12,w=Math.sin(f*5.2-t*3.2+k*1.9)*amp*Math.sin(Math.PI*f)*.55+Math.sin(Math.PI*f)*sl*L*.1*(k?1:-1);
  pts.push({x:R.x+dx*f+nx*w,y:R.y+dy*f+ny*w})}
 return pts;
}
function tentacleNear(wx,wy){
 if(!kr||!attackable(kr.st))return null;
 let best=null,bd=36;const t=D.time();
 if(kr.ext>.15)for(const p of feelerPts(kr,kr.fk,t)){const d=dist(wx,wy,p.x,p.y);if(d<bd){bd=d;best=p}}
 if(!best)for(let i=0;i<8;i+=2){const poly=armPoly(kr,i,t,kr.conv||.2);
  for(let j=4;j<poly.length;j++){const d=dist(wx,wy,poly[j].x,poly[j].y);if(d<bd){bd=d;best=poly[j]}}}
 return best;
}

/* ---------- ИИ ---------- */
function swimmers(){return D.players().filter(p=>p.sw)}
function nearestSwimmer(){let b=null,bd=1e9;for(const p of swimmers()){const d=dist(kr.x,kr.y,p.x,p.y);if(d<bd){bd=d;b=p}}return b}
function aggro(){
 const s=kr,st=s.st;if(st==='grab'||st==='maw'||st==='retreat'||(s.noAgro||0)>0)return;
 if(s.mode==='hunt'&&st!=='roam'){const q=D.pById(s.target);if(q&&q.sw)return}
 const p=nearestSwimmer();if(!p)return;
 s.agro=true;
 if(st==='feel'){s.mode='hunt';s.target=p.id;s.tries=0;s.ph='back';D.sfx('warn');return}
 startHunt(p);
}
function spawnKraken(){
 const a=Math.random()*TAU;
 kr={x:Math.cos(a)*780,y:Math.sin(a)*780,a,vx:0,vy:0,nx:0,ny:0,na:a,ntx:0,nty:0,st:'roam',cd:9+Math.random()*7,hp:TENT_HP,t:0,vis:0,sub:1,jet:0,pt:0,
  ext:0,slack:.5,fk:0,ph:null,tx:0,ty:0,ax:0,ay:0,sx:0,sy:0,wx:null,wy:0,wd:Math.random()<.5?1:-1,mode:'tile',tile:null,tries:0,attacks:0,maxAtk:2+(Math.random()*3|0),notice:0,
  conv:.1,angTip:a,target:null,victim:null,biteT:0,rd:0,pr:null,dragging:false,tipV:140,crawls:0,pt2:0,noAgro:0,
  armLen:[92,104,86,110,110,86,104,92].map(v=>v*(0.9+Math.random()*0.2)),seed:Math.random()*9};
 kr.nx=kr.x;kr.ny=kr.y;const i=idleTip(kr,0,0);kr.tx=kr.ntx=i.x;kr.ty=kr.nty=i.y;
}
const atkCd=()=>clamp(24-aggr()*8,9,26)*(.7+Math.random()*.6);
function integrate(s,dt,drag){
 s.x+=s.vx*dt;s.y+=s.vy*dt;const f=Math.exp(-drag*dt);s.vx*=f;s.vy*=f;
 if(D.solid(s.x,s.y)){const r=Math.hypot(s.x,s.y)||1;s.x+=s.x/r*150*dt;s.y+=s.y/r*150*dt}
 const R=Math.hypot(s.x,s.y);if(R>1040){s.x*=1040/R;s.y*=1040/R}
}
function jetTo(s,gx,gy,spd,dt){
 const br=Math.atan2(gy-s.y,gx-s.x);s.a=turnTo(s.a,br+Math.PI,1.25*dt);s.pt-=dt;
 if(s.pt<=0&&dist(s.x,s.y,gx,gy)>40&&Math.abs(angDiff(s.a,br+Math.PI))<.6){
  s.pt=1.6+Math.random()*.8;s.jet=1;s.vx+=Math.cos(s.a+Math.PI)*spd*1.5;s.vy+=Math.sin(s.a+Math.PI)*spd*1.5;
  burst(s.x+Math.cos(s.a)*22,s.y+Math.sin(s.a)*22,'#dff2fb',4,34,.9)}
 integrate(s,dt,1.5);
}
function finTo(s,gx,gy,spd,dt,fc){
 const dx=gx-s.x,dy=gy-s.y,d=Math.hypot(dx,dy)||1,sp=Math.min(spd,d*1.4),k=Math.min(1,dt*1.8);
 s.vx+=(dx/d*sp-s.vx)*k;s.vy+=(dy/d*sp-s.vy)*k;
 s.a=turnTo(s.a,fc?Math.atan2(fc.y-s.y,fc.x-s.x):Math.atan2(dy,dx),1.7*dt);integrate(s,dt,.6);
}
function newWay(s){const ang=Math.atan2(s.y,s.x)+s.wd*(.7+Math.random()*.9),r=430+Math.random()*280;s.wx=Math.cos(ang)*r;s.wy=Math.sin(ang)*r;if(Math.random()<.3)s.wd=-s.wd}
function toRoam(cd){const s=kr;s.agro=false;s.st='roam';s.cd=cd;s.t=0;s.wx=null;s.notice=0;s.ph=null;s.ext=0;s.mode='tile'}
function retract(){const s=kr;s.st='feel';s.ph='back';s.ext=1;s.t=0}
function perimeter(){const S=D.tiles(),o=[];for(const k of S){const[a,b]=k.split(',').map(Number);
 if(![[1,0],[-1,0],[0,1],[0,-1]].every(d=>S.has((a+d[0])+','+(b+d[1]))))o.push([a,b,k])}return o}
function startRaftAttack(){
 const s=kr,per=perimeter();if(!per.length){s.cd=6;return}
 const sa=Math.atan2(s.y,s.x);let tot=0;
 const w=per.map(p=>{const v=Math.exp(2*Math.cos(angDiff(sa,Math.atan2(p[1],p[0]))))+.2;tot+=v;return v});
 let r=Math.random()*tot,i=0;while(i<per.length-1&&(r-=w[i])>0)i++;
 const[a,b,k]=per[i],S=D.tiles(),T=D.TS;let nd=[1,0],bd=-1e9;
 for(const d of[[1,0],[-1,0],[0,1],[0,-1]])if(!S.has((a+d[0])+','+(b+d[1]))){const q=d[0]*(s.x-a*T)+d[1]*(s.y-b*T);if(q>bd){bd=q;nd=d}}
 s.tile=k;s.ax=a*T;s.ay=b*T;s.sx=s.ax+nd[0]*(T/2+96);s.sy=s.ay+nd[1]*(T/2+96);
 s.mode='tile';s.st='approach';s.t=0;s.tries=0;s.crawls=(Math.random()*3)|0;
}
function startHunt(p){const s=kr;s.target=p.id;s.mode='hunt';s.st='approach';s.t=0;s.tries=0;D.sfx('warn')}
function launch(){
 const s=kr,t=D.time(),tip=idleTip(s,s.fk,t);s.tx=tip.x;s.ty=tip.y;s.ext=1;s.st='feel';s.ph='out';s.t=0;s.slack=.2;
 if(s.mode==='hunt'){const p=D.pById(s.target);if(!p){toRoam(6);return}
  s.ax=p.x+(p.vx||0)*.25;s.ay=p.y+(p.vy||0)*.25;s.tipV=440;D.sfx('charge')}
 else{s.tipV=140;D.sfx('splash')}
 const R=rootOf(s,s.fk),d=dist(R.x,R.y,s.ax,s.ay);
 if(d>MAX_TENT_LEN){s.ax=R.x+(s.ax-R.x)/d*MAX_TENT_LEN;s.ay=R.y+(s.ay-R.y)/d*MAX_TENT_LEN}
}
function moveTip(s,g,sp,dt){const dx=g.x-s.tx,dy=g.y-s.ty,d=Math.hypot(dx,dy)||1,st=Math.min(d,sp*dt);s.tx+=dx/d*st;s.ty+=dy/d*st}
function touch(d){const s=kr;s.ph='touch';s.pt2=d;s.slack=.65;burst(s.tx,s.ty,'#dff2fb',6,70,.35);D.sfx('splash')}
function nextTile(){const S=D.tiles(),T=D.TS,[a,b]=kr.tile.split(',').map(Number),R=rootOf(kr,kr.fk),c=[];
 for(const d of[[1,0],[-1,0],[0,1],[0,-1]]){const k=(a+d[0])+','+(b+d[1]);if(S.has(k)&&dist(R.x,R.y,(a+d[0])*T,(b+d[1])*T)<MAX_TENT_LEN-12)c.push([a+d[0],b+d[1],k])}
 return c.length?c[(Math.random()*c.length)|0]:null}
function grabCheck(){const s=kr;let best=null,bd=1e9;
 for(const p of D.players()){const d=dist(p.x,p.y,s.tx,s.ty);if(d<GRAB_R+(p.sw?10:0)&&d<bd){bd=d;best=p}}
 return best}
function finishFeel(){
 const s=kr;s.ext=0;s.ph=null;
 if(s.mode==='hunt'){s.tries++;const p=D.pById(s.target);
  if(p&&p.sw&&s.tries<3&&(s.agro||dist(p.x,p.y,s.x,s.y)<300)){s.st='approach';s.t=0;return}
  toRoam(7+Math.random()*4);s.noAgro=6;return}
 s.attacks++;
 if(s.attacks>=s.maxAtk){s.st='retreat';s.rd=14+Math.random()*6;s.t=0;return}
 toRoam(atkCd());
}
function release(scared){
 const s=kr;if(!s||!s.victim)return;
 const v=D.pById(s.victim);
 if(v){const dx=v.x-s.x,dy=v.y-s.y,d=Math.hypot(dx,dy)||1,k=scared?260:130,kx=dx/d*k,ky=dy/d*k;
  if(v.id===D.me().id)D.knock(v.id,kx,ky);else pushes.push([++pushSeq,v.id,Math.round(kx),Math.round(ky)]);
  burst(v.x,v.y,'#dff2fb',14,140,.6)}
 s.victim=null;s.pr=null;s.dragging=false;
}
function scare(){
 release(true);const s=kr;if(!s)return;
 s.st='retreat';s.rd=16+Math.random()*6;s.t=0;s.ph=null;
 D.sfx('warn');D.toast('🦑 Кальмар отступает и уходит на глубину!');
}
function damageKr(amount,hx,hy){
 const s=kr;if(!s)return;
 s.hp-=amount;burst(hx,hy,'#8a3a52',12,140,.6);D.fx({x:hx,y:hy,t:0,txt:'−'+amount});
 if(s.hp<=0)scare();
}
function startGrab(p){
 const s=kr;s.st='grab';s.victim=p.id;s.t=0;s.biteT=0;s.dragging=!p.sw;s.ext=1;s.slack=0;s.ph=null;
 if(p.id===D.me().id)D.toast(s.dragging?'🦑 Щупальце схватило тебя! Бей копьём!':'🦑 Кальмар схватил! Бей копьём!');
}
function visTick(s,dt){
 const dR=Math.hypot(s.x,s.y);let sub=1,vt=.9;
 switch(s.st){
  case 'roam':vt=clamp(1.25-(dR-260)/420,.55,1);break;
  case 'approach':sub=.75;vt=1;break;
  case 'windup':case 'feel':sub=.45;vt=1;break;
  case 'grab':case 'maw':sub=0;vt=1;break;
  default:vt=clamp((1040-dR)/300,0,.6);
 }
 s.vis+=(vt-s.vis)*Math.min(1,dt*1.6);s.sub+=(sub-s.sub)*Math.min(1,dt*1.4);
 const cT=({grab:.7,maw:.75,feel:.3,windup:.25})[s.st]||.08;
 s.conv+=(Math.max(cT,.55*s.jet)-s.conv)*Math.min(1,dt*4);
 s.angTip=(s.jet>.2||s.ext<.02)?s.a:Math.atan2(s.ty-s.y,s.tx-s.x);
}
function krakenTick(dt){
 const A=aggr(),sws=swimmers(),t=D.time();
 if(!kr){if((D.got()||0)>=threshold()){cdHidden-=dt*(sws.length?1.8:1);if(cdHidden<=0)spawnKraken()}return}
 const s=kr;s.t+=dt;s.jet=Math.max(0,s.jet-dt*1.7);s.noAgro=Math.max(0,(s.noAgro||0)-dt);aggro();
 switch(s.st){
  case 'roam':{
   if(s.wx==null||dist(s.x,s.y,s.wx,s.wy)<70||s.t>14){newWay(s);s.t=0}
   jetTo(s,s.wx,s.wy,95,dt);s.cd-=dt*(sws.length?1.8:1);
   let seen=null,sd=1e9;for(const p of sws){const d=dist(s.x,s.y,p.x,p.y);if(d<sd){sd=d;seen=p}}
   if(seen&&sd<340){s.notice+=dt;if(s.notice>1.4){startHunt(seen);break}}else s.notice=Math.max(0,s.notice-dt*.5);
   if(s.cd<=0){if(sws.length&&Math.random()<.55)startHunt(sws[(Math.random()*sws.length)|0]);else startRaftAttack()}
   break}
  case 'approach':{
   let gx,gy,fc;
   if(s.mode==='hunt'){let p=D.pById(s.target);if(!p||!p.sw){p=nearestSwimmer();if(!p){toRoam(6);break}s.target=p.id}
    const d=dist(p.x,p.y,s.x,s.y)||1;gx=p.x+(s.x-p.x)/d*HUNT_STAND;gy=p.y+(s.y-p.y)/d*HUNT_STAND;fc=p}
   else{gx=s.sx;gy=s.sy;fc={x:s.ax,y:s.ay}}
   finTo(s,gx,gy,s.mode==='hunt'?100:68,dt,fc);
   if(s.t>24){toRoam(8);break}
   if(dist(s.x,s.y,gx,gy)<28&&Math.abs(angDiff(s.a,Math.atan2(fc.y-s.y,fc.x-s.x)))<.4){s.st='windup';s.t=0;s.fk=Math.random()<.5?0:1}
   break}
  case 'windup':{
   const f=s.mode==='hunt'?D.pById(s.target):{x:s.ax,y:s.ay};
   if(!f||(s.mode==='hunt'&&!f.sw)){toRoam(6);break}
   s.a=turnTo(s.a,Math.atan2(f.y-s.y,f.x-s.x),2.4*dt);integrate(s,dt,3);
   if(s.t>=(s.mode==='hunt'?.55:.95))launch();
   break}
  case 'feel':{
   const k=s.fk,R=rootOf(s,k);let done=false;
   if(s.ph==='out'){moveTip(s,{x:s.ax,y:s.ay},s.tipV,dt);s.slack=lerp(s.slack,s.mode==='hunt'?.05:.3,dt*4);
    if(dist(s.tx,s.ty,s.ax,s.ay)<4){if(s.mode==='hunt'){s.ph='sweep';s.t=0}else touch(2+Math.random()*1.4)}}
   else if(s.ph==='touch'){s.pt2-=dt;s.tx=s.ax+Math.cos(t*3.1)*9;s.ty=s.ay+Math.sin(t*2.3)*6;s.slack=.65;
    if(s.pt2<=0){const nt=s.crawls>0?nextTile():null;
     if(nt){s.crawls--;s.tile=nt[2];s.ax=nt[0]*D.TS;s.ay=nt[1]*D.TS;s.ph='crawl'}else s.ph='back'}}
   else if(s.ph==='crawl'){moveTip(s,{x:s.ax,y:s.ay},62,dt);if(dist(s.tx,s.ty,s.ax,s.ay)<4)touch(1+Math.random()*1.2)}
   else if(s.ph==='sweep'){const f=Math.sin(s.t*9)*34,ux=s.ax-R.x,uy=s.ay-R.y,l=Math.hypot(ux,uy)||1;s.tx=s.ax-uy/l*f;s.ty=s.ay+ux/l*f;if(s.t>.4)s.ph='back'}
   else{const i=idleTip(s,k,t);moveTip(s,i,s.mode==='hunt'?240:130,dt);s.slack=lerp(s.slack,.1,dt*3);if(dist(s.tx,s.ty,i.x,i.y)<8)done=true}
   integrate(s,dt,2);
   if(!done&&s.ph!=='back'){const v=grabCheck();if(v){startGrab(v);break}}
   if(done)finishFeel();
   break}
  case 'grab':{
   const v=D.pById(s.victim);if(!v||v.hp<=0){release(false);retract();break}
   s.ext=1;s.slack=0;moveTip(s,v,420,dt);
   const M=mouthOf(s),dx=M.x-v.x,dy=M.y-v.y,d=Math.hypot(dx,dy)||1,pull=enraged()?72:58,o=Math.hypot(s.x,s.y)||1,k=Math.min(1,dt*2);
   s.a=turnTo(s.a,Math.atan2(v.y-s.y,v.x-s.x),2.2*dt);
   s.vx+=(s.x/o*14-s.vx)*k;s.vy+=(s.y/o*14-s.vy)*k;integrate(s,dt,.5);
   if(v.id===D.me().id){v.x+=dx/d*pull*dt;v.y+=dy/d*pull*dt}else s.pr=[v.id,dx/d*pull,dy/d*pull];
   if(d<=MAW_R||s.t>10){s.st='maw';s.biteT=BITE_CD;s.t=0;if(v.id===D.me().id)D.toast('🦑 Ты у пасти! Копьё освободит!')}
   break}
  case 'maw':{
   const v=D.pById(s.victim);if(!v||v.hp<=0){release(false);retract();break}
   s.ext=1;s.slack=0;moveTip(s,v,420,dt);const M=mouthOf(s);
   if(v.id===D.me().id){const k=Math.min(1,dt*3);v.x+=(M.x-v.x)*k;v.y+=(M.y-v.y)*k}else s.pr=[v.id,(M.x-v.x)*3,(M.y-v.y)*3];
   integrate(s,dt,2);s.biteT-=dt;
   if(s.biteT<=0){s.biteT=BITE_CD;hits.push([++hitSeq,v.id,BITE_DMG,0,0]);if(hits.length>10)hits.shift();
    if(v.id===D.me().id)D.hurt(BITE_DMG,0,0);burst(v.x,v.y,'#c0392b',20,160,.8);D.sfx('bite');shakeReq=12;
    if(v.hp<=0){release(false);scare();break}}
   break}
  case 'retreat':{
   if(s.ext>0){const i=idleTip(s,s.fk,t);moveTip(s,i,260,dt);if(dist(s.tx,s.ty,i.x,i.y)<8)s.ext=0}
   const d=Math.hypot(s.x,s.y)||1;jetTo(s,s.x/d*1100,s.y/d*1100,175,dt);
   s.rd-=dt;if(s.rd<=0||Math.hypot(s.x,s.y)>1020){kr=null;cdHidden=clamp(9-A*4,3.5,10)*(sws.length?.6:1)+Math.random()*3}
   break}
 }
 if(kr)visTick(kr,dt);
}
function strike(from,wx,wy){
 const lv=D.upg.levelsFor(from);
 if(!(lv.spear|0)){D.toast('Нужно копьё — скрафти в мастерской за 10 досок');D.sfx('no');return false}
 if(!kr||!attackable(kr.st))return false;
 const p=D.pById(from);if(!p)return false;
 const hp=tentacleNear(wx,wy),db=dist(wx,wy,kr.x,kr.y),nearBody=db<70;
 if(!hp&&!nearBody)return false;
 const hx=hp?hp.x:kr.x,hy=hp?hp.y:kr.y;
 if(dist(p.x,p.y,hx,hy)>MELEE){D.toast('Подойди ближе для удара копьём');D.sfx('no');return true}
 D.sfx('harpoon');shakeReq=4;damageKr(SPEAR_DMG,hx,hy);return true;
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
  case 'maw':return 1;case 'grab':return .85;
  case 'feel':return kr.mode==='hunt'?.6:.4;
  case 'windup':return .35;
  case 'approach':return kr.mode==='hunt'?.3:.12;
  case 'retreat':return .1;default:return 0;
 }
}
function tick(dt){
 if(!ready)return;
 tickParts(dt);
 if(shakeReq>0){D.shake(shakeReq);shakeReq=0}
 if(D.net.on()&&!D.net.host()){
  if(kr){const k=Math.min(1,dt*7),q=Math.min(1,dt*10);
   kr.x+=(kr.nx-kr.x)*k;kr.y+=(kr.ny-kr.y)*k;kr.a+=angDiff(kr.a,kr.na)*Math.min(1,dt*6);
   kr.tx+=(kr.ntx-kr.tx)*q;kr.ty+=(kr.nty-kr.ty)*q;kr.jet=Math.max(0,kr.jet-dt*1.7);visTick(kr,dt);
   if(kr.pr&&kr.pr[0]===D.me().id){const m=D.me();m.x+=kr.pr[1]*dt;m.y+=kr.pr[2]*dt}}
  renderUI();return;
 }
 krakenTick(dt);renderUI();
}

/* ---------- отрисовка кальмара ---------- */
function paintSquid(g,s,alpha,above,t){
 if(alpha<=0.02)return;
 const conv=s.conv||.1,sub=s.sub||0;
 g.save();
 const baseAlpha=alpha*(1-sub*.5),glowSize=sub*20;
 if(glowSize>0){
  g.save();g.translate(D.sx(s.x),D.sy(s.y));g.rotate(s.a);
  g.globalAlpha=baseAlpha*0.15;g.fillStyle='#4a2040';
  g.beginPath();g.moveTo(18+glowSize,0);
  g.bezierCurveTo(0,-30-glowSize,-60,-34-glowSize,-104-glowSize,-16);
  g.bezierCurveTo(-128-glowSize,-8,-140-glowSize,0,-140-glowSize,0);
  g.bezierCurveTo(-140-glowSize,0,-128-glowSize,8,-104-glowSize,16);
  g.bezierCurveTo(-60,34+glowSize,0,30+glowSize,18+glowSize,0);
  g.closePath();g.fill();g.restore();
 }
 g.globalAlpha=baseAlpha;
 g.save();g.translate(D.sx(s.x),D.sy(s.y));g.rotate(s.a);
 g.scale(1+.05*s.jet,1-.14*s.jet);
 const mg=g.createLinearGradient(-150,0,40,0);
 mg.addColorStop(0,'#2a0f22');mg.addColorStop(.45,'#5a2038');mg.addColorStop(.8,'#7a3350');mg.addColorStop(1,'#8a4058');
 g.fillStyle=mg;
 g.beginPath();g.moveTo(18,0);
 g.bezierCurveTo(0,-30,-60,-34,-104,-16);g.bezierCurveTo(-128,-8,-140,0,-140,0);
 g.bezierCurveTo(-140,0,-128,8,-104,16);g.bezierCurveTo(-60,34,0,30,18,0);
 g.closePath();g.fill();
 g.fillStyle='#4a1a30';
 g.beginPath();g.moveTo(-118,-10);g.quadraticCurveTo(-168,-34,-176,-8);g.quadraticCurveTo(-150,-2,-118,2);g.closePath();g.fill();
 g.beginPath();g.moveTo(-118,10);g.quadraticCurveTo(-168,34,-176,8);g.quadraticCurveTo(-150,2,-118,-2);g.closePath();g.fill();
 g.strokeStyle='rgba(20,6,16,.45)';g.lineWidth=1.6;
 for(let i=0;i<5;i++){g.beginPath();g.moveTo(-96+i*22,-20+i*1.5);g.quadraticCurveTo(-70+i*22,0,-96+i*22,20-i*1.5);g.stroke()}
 const ag=aggr();
 for(let i=0;i<16;i++){const px=-110+hs(i,3)*130,py=(hs(i,7)-.5)*40;
  g.fillStyle='rgba(214,60,80,'+(.15+.3*ag*Math.abs(Math.sin(t*2.6+i)))+')';
  g.beginPath();g.arc(px,py,1.6+hs(i,11)*2.2,0,TAU);g.fill()}
 g.restore();
 g.lineCap='round';
 for(let i=0;i<8;i++){
  const poly=armPoly(s,i,t,conv);
  for(let j=1;j<poly.length;j++){
   const f=j/(poly.length-1);
   g.strokeStyle=i%2?'#7a3350':'#6a2a44';g.lineWidth=(11*(1-f*.85)+1.6);
   g.beginPath();g.moveTo(D.sx(poly[j-1].x),D.sy(poly[j-1].y));g.lineTo(D.sx(poly[j].x),D.sy(poly[j].y));g.stroke();
  }
  for(let j=2;j<poly.length-1;j+=2){
   const f=j/(poly.length-1);
   const dx=poly[j].x-poly[j-1].x,dy=poly[j].y-poly[j-1].y,dl=Math.hypot(dx,dy)||1;
   const nx=-dy/dl,ny=dx/dl,w=(11*(1-f*.85))*0.34;
   g.fillStyle='rgba(238,214,220,'+(0.75*baseAlpha)+')';
   g.beginPath();g.arc(D.sx(poly[j].x+nx*w),D.sy(poly[j].y+ny*w),Math.max(1,w*.42),0,TAU);g.fill();
   g.beginPath();g.arc(D.sx(poly[j].x-nx*w),D.sy(poly[j].y-ny*w),Math.max(1,w*.42),0,TAU);g.fill();
  }
 }
 g.save();g.translate(D.sx(s.x),D.sy(s.y));g.rotate(s.a);
 g.fillStyle='#8a4058';g.beginPath();g.ellipse(6,0,22,17,0,0,TAU);g.fill();
 for(const sd of[-1,1]){
  const ex=8,ey=sd*13;
  g.fillStyle='#f2e6e0';g.beginPath();g.ellipse(ex,ey,8.5,6.5,sd*0.2,0,TAU);g.fill();
  const ig2=g.createRadialGradient(ex,ey,1,ex,ey,6);
  ig2.addColorStop(0,'#ffd070');ig2.addColorStop(1,'#c07820');
  g.fillStyle=ig2;g.beginPath();g.ellipse(ex,ey,5.4,4.6,sd*0.2,0,TAU);g.fill();
  g.fillStyle='#140812';g.beginPath();g.ellipse(ex,ey,1.8,4.2,sd*0.2,0,TAU);g.fill();
  g.strokeStyle='rgba(30,8,20,.8)';g.lineWidth=2.2;
  g.beginPath();g.moveTo(ex-8,ey-6*sd);g.lineTo(ex+8,ey-3*sd);g.stroke();
 }
 const bite=s.st==='maw'&&s.biteT>4.3;
 g.fillStyle='#160a12';g.beginPath();g.arc(20,0,bite?11:7,0,TAU);g.fill();
 if(bite||s.st==='grab'){
  g.fillStyle='#e8dcc8';
  for(let i=0;i<8;i++){const a2=i/8*TAU+t*2;
   g.save();g.translate(20,0);g.rotate(a2);
   g.beginPath();g.moveTo((bite?11:7),-2.4);g.lineTo((bite?4:3),0);g.lineTo((bite?11:7),2.4);g.closePath();g.fill();g.restore()}
  const gg=g.createRadialGradient(20,0,2,20,0,26);
  gg.addColorStop(0,'rgba(255,90,70,.5)');gg.addColorStop(1,'rgba(255,90,70,0)');
  g.fillStyle=gg;g.beginPath();g.arc(20,0,26,0,TAU);g.fill();
 }
 g.restore();
 for(let k=0;k<2;k++)if(!(k===s.fk&&s.ext>.02))paintFeeler(g,s,k,t,above);
 g.globalAlpha=1;g.restore();
}
function paintFeeler(g,s,k,t,above){
 const poly=feelerPts(s,k,t),tip=poly[poly.length-1],pv=poly[poly.length-2];
 g.save();g.lineCap='round';
 if(above&&k===s.fk&&s.ext>.02&&D.solid(tip.x,tip.y)){g.fillStyle='rgba(3,22,38,.3)';g.beginPath();g.ellipse(D.sx(tip.x)+3,D.sy(tip.y)+5,12,5,0,0,TAU);g.fill()}
 for(let j=1;j<poly.length;j++){const f=j/(poly.length-1);g.strokeStyle=k?'#8a4058':'#7a3350';g.lineWidth=5.5*(1-f*.7)+1.2;
  g.beginPath();g.moveTo(D.sx(poly[j-1].x),D.sy(poly[j-1].y));g.lineTo(D.sx(poly[j].x),D.sy(poly[j].y));g.stroke()}
 g.translate(D.sx(tip.x),D.sy(tip.y));g.rotate(Math.atan2(tip.y-pv.y,tip.x-pv.x));
 g.fillStyle='#9a4a60';g.beginPath();g.ellipse(6,0,13,6.5,0,0,TAU);g.fill();
 g.fillStyle='rgba(240,216,222,.85)';for(let q=0;q<6;q++){g.beginPath();g.arc(2+q*2.4,(q%2?2.4:-2.4),1.5,0,TAU);g.fill()}
 g.restore();
}
function drawSea(g){if(ready&&kr&&kr.st!=='grab'&&kr.st!=='maw')paintSquid(g,kr,kr.vis*0.9,false,D.time())}
function drawTop(g){
 if(!ready)return;
 const t=D.time();
 if(kr&&kr.vis>0.03){
  if(kr.st==='grab'||kr.st==='maw')paintSquid(g,kr,kr.vis*0.95,true,t);
  if(kr.ext>.02)paintFeeler(g,kr,kr.fk,t,true);
 }
 for(const p of parts){const a=Math.max(0,p.l/p.m);g.globalAlpha=a;g.fillStyle=p.c;
  g.beginPath();g.arc(D.sx(p.x),D.sy(p.y),p.s*(.4+a*.8),0,TAU);g.fill()}
 g.globalAlpha=1;
}

/* ---------- компас: плот + острова ---------- */
function targets(){
 const me=D.me(),out=[];
 if(!D.onRaft()||Math.hypot(me.x,me.y)>90)out.push({id:'raft',ic:'🛶',n:'Плот',x:0,y:0,sub:Math.round(Math.hypot(me.x,me.y))+'м',warn:Math.hypot(me.x,me.y)>700});
 const isl=(D.islands?D.islands():[]).slice().sort((a,b)=>Math.hypot(a.x-me.x,a.y-me.y)-Math.hypot(b.x-me.x,b.y-me.y)).slice(0,4);
 for(const i of isl){
  const left=i.loot.filter(l=>!l.taken).length;
  out.push({id:i.id,ic:i.ic,n:i.name,x:i.x,y:i.y,sub:Math.round(Math.hypot(i.x-me.x,i.y-me.y))+'м',left,done:left===0});
 }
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
 st.textContent=`
#worldPanel{position:static;width:100%;padding:7px 9px}
#wpHead{display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;margin-bottom:5px}
#wpDot{width:8px;height:8px;border-radius:50%;flex:0 0 auto;background:#5fd08a;box-shadow:0 0 8px currentColor;color:#5fd08a}
#wpHead.warn #wpDot{background:#e8b13a;color:#e8b13a}
#wpHead.hot #wpDot{background:#d9483c;color:#d9483c;animation:wpPulse .5s infinite}
@keyframes wpPulse{0%,100%{opacity:1}50%{opacity:.2}}
#wpHead .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wpRow{display:flex;align-items:center;gap:5px;width:100%;padding:3px 5px;margin-top:2px;border-radius:7px;border:1px solid transparent;background:rgba(255,255,255,.16);color:inherit;font:inherit;font-size:10.5px;cursor:pointer;text-align:left;transition:background .12s,border-color .12s,transform .1s}
.wpRow:hover{background:rgba(255,196,107,.24);border-color:rgba(255,196,107,.5)}
.wpRow:active{transform:scale(.97)}
.wpRow.on{border-color:#5fd0c8;background:rgba(95,208,200,.22)}
.wpRow.raft.on{border-color:#ffd76a;background:rgba(255,215,106,.22)}
.wpRow.alert{border-color:rgba(217,72,60,.6);background:rgba(217,72,60,.18)}
.wpRow .i{flex:0 0 auto;font-size:11px}
.wpRow .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wpRow .d{flex:0 0 auto;opacity:.75;font-variant-numeric:tabular-nums}
.wpRow .c{flex:0 0 auto;min-width:14px;height:14px;border-radius:7px;background:linear-gradient(135deg,#ffd28a,#e0922f);color:#2a1602;font-size:9px;font-weight:700;display:flex;align-items:center;justify-content:center;padding:0 3px}
.wpRow .c.off{background:rgba(140,160,172,.45);color:#e6f3fa}
.wpEmpty{font-size:10.5px;color:var(--mut,#4b6a78);padding:3px 5px;opacity:.8}
@media (max-height:560px){.wpRow .n{display:none}}
@media (max-width:380px){.wpRow{font-size:9.5px}}
`;
 document.head.appendChild(st);
}
function buildUI(){
 const col=document.getElementById('leftcol');
 if(!col||document.getElementById('worldPanel'))return;
 injectStyle();
 const box=document.createElement('div');box.id='worldPanel';box.className='p';
 box.innerHTML='<div id="wpHead"><span id="wpDot"></span><span class="t" id="wpTxt">Океан спокоен</span></div><div id="wpList"></div>';
 col.appendChild(box);
 ui={head:box.querySelector('#wpHead'),txt:box.querySelector('#wpTxt'),list:box.querySelector('#wpList'),sig:null,rows:[]};
 box.addEventListener('click',e=>{
  const b=e.target.closest?e.target.closest('.wpRow'):null;if(!b)return;
  const id=b.dataset.id==='raft'?'raft':+b.dataset.id;
  pin=(pin===id)?null:id;renderUI();
  if(pin!=null){const t=targets().find(q=>q.id===pin);if(t)D.toast('📍 Курс: '+t.n)}
 });
 renderUI();
}
function renderUI(){
 if(!ui)return;
 let cls='',txt='Океан спокоен';
 if(kr){
  switch(kr.st){
   case 'roam':if(Math.hypot(kr.x,kr.y)<480){cls='warn';txt='🦑 Тень скользит под водой'}else txt='Глубина тихо дышит…';break;
   case 'approach':cls=kr.mode==='hunt'?'hot':'warn';txt=kr.mode==='hunt'?'🦑 Плывёт к пловцу!':'🦑 Подплывает к плоту';break;
   case 'windup':cls='warn';txt='🦑 Замер… готовится';break;
   case 'feel':cls=kr.mode==='hunt'?'hot':'warn';txt=kr.mode==='hunt'?'🦑 Бросок щупальца!':'🦑 Щупальце ощупывает плот';break;
   case 'grab':cls='hot';txt=kr.dragging?'🦑 Тащит к пасти!':'🦑 Держит! Бей копьём!';break;
   case 'maw':cls='hot';txt='🦑 У пасти! Бей копьём!';break;
   case 'retreat':txt='🦑 Уходит на глубину';break;
  }
  if(attackable(kr.st))txt+=' · '+Math.max(0,kr.hp)+'/50';
 }
 ui.head.className=cls;ui.txt.textContent=txt;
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

/* ---------- сеть / сохранения ---------- */
function netState(){
 return{
  k:kr?[Math.round(kr.x),Math.round(kr.y),+kr.a.toFixed(2),kr.st,kr.hp,Math.round(kr.ext*100),Math.round(kr.tx),Math.round(kr.ty),kr.victim||'',Math.round(kr.biteT*10),kr.fk|0,kr.ph||'',Math.round(kr.jet*100),Math.round(kr.slack*100),kr.dragging?1:0,kr.mode]:null,
  pr:kr&&kr.pr?kr.pr:null,h:hits.slice(-8),u:pushes.slice(-6)
 };
}
function applyState(s){
 if(!s)return;
 if(s.k){
  const k=s.k;
  if(!kr)kr={x:k[0],y:k[1],nx:k[0],ny:k[1],a:k[2],na:k[2],st:k[3],hp:k[4],ext:0,tx:k[6],ty:k[7],ntx:k[6],nty:k[7],victim:null,biteT:0,vis:0,sub:1,jet:0,slack:.5,fk:0,ph:null,
   conv:.1,angTip:k[2],t:0,pr:null,seed:3,mode:'tile',dragging:false,armLen:[92,104,86,110,110,86,104,92]};
  kr.nx=k[0];kr.ny=k[1];kr.na=k[2];kr.st=k[3];kr.hp=k[4];kr.ext=k[5]/100;kr.ntx=k[6];kr.nty=k[7];kr.victim=k[8]||null;kr.biteT=(k[9]|0)/10;
  kr.fk=k[10]|0;kr.ph=k[11]||null;if(k[12]/100>kr.jet+.25)kr.jet=k[12]/100;kr.slack=k[13]/100;kr.dragging=!!k[14];kr.mode=k[15]||'tile';
 }else kr=null;
 if(kr)kr.pr=s.pr||null;
 const me=D.me();
 if(Array.isArray(s.h))for(const h of s.h){if(h[0]<=lastHit)continue;lastHit=h[0];if(h[1]===me.id)D.hurt(h[2],h[3],h[4])}
 if(Array.isArray(s.u))for(const u of s.u){if(u[0]<=pushSeq)continue;pushSeq=u[0];if(u[1]===me.id)D.knock(me.id,u[2],u[3])}
}
const serialize=()=>({});
function restore(){kr=null;cdHidden=8;parts.length=0;hits=[];lastHit=0;pushes=[];pushSeq=0;pin=null;if(ui)ui.sig=null;renderUI()}
function setDifficulty(v){
 if(!['calm','normal','storm'].includes(v))return;
 diff=v;try{localStorage.setItem('rif_threat',v)}catch(e){}
 if(v==='calm'&&kr&&kr.st!=='retreat'){release(false);kr.st='retreat';kr.rd=6}
 renderUI();
}
function init(d){if(ready)return true;D=d;buildUI();ready=true;renderUI();return true}
window.RaftWorld={
 init,tick,drawSea,drawTop,drawWaypoint,hit,danger,
 strikeFrom:(id,x,y)=>strike(id,x,y),
 netState,applyState,serialize,restore,setDifficulty,
 difficulty:()=>diff,isReady:()=>ready
};
})();