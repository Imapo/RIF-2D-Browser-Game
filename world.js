/* ============================================================
   RIF — мир: ГИГАНТСКИЙ КАЛЬМАР + точки интереса.
   ИИ кальмара (состояния):
   • roam     — свободно плавает по кругу, реактивными толчками, щупальца свёрнуты, цели нет.
   • approach — иногда подплывает к краю плота (к случайной плитке) или к пловцу.
   • windup   — замирает и разворачивается: предупреждение.
   • feel     — выпускает ОДНО щупальце: кончик физически ползёт к плитке, ощупывает её,
                может переползти на соседнюю. Пловца бьёт баллистическим броском (без наведения).
   • grab/maw — хватает только того, кто оказался под кончиком; тянет к пасти и кусает.
   • retreat  — после 2–4 вылазок или ранения уходит на глубину.
   ============================================================ */
(function(){
'use strict';
const TAU=Math.PI*2;
const TENT_HP=50,SPEAR_DMG=10,BITE_DMG=45,BITE_CD=5,MAW_R=46,GRAB_R=26,MELEE=140,MAX_TENT_LEN=175,HUNT_STAND=150;
let D=null,ready=false,diff='normal',ui=null,styleDone=false;
try{const v=localStorage.getItem('rif_threat');if(['calm','normal','storm'].includes(v))diff=v}catch(e){}

const POIS=[
 {id:'reef', n:'Коралловый сад',ic:'🪸',x:-430,y:-250,r:150,solid:0,chest:0,
  bias:{glass:14,net:12,circuit:8,can:10,plastic:8,wood:4}},
 {id:'wreck',n:'Сухой трюм',ic:'⛵',x:470,y:-330,r:96,solid:0,chest:1,cd:26,chestN:[3,5],
  bias:{wood:16,rope:12,scrap:12,can:8,cloth:6}},
 {id:'buoy', n:'Маяк-4',ic:'🛟',x:-330,y:420,r:56,solid:26,aura:180,chest:0},
 {id:'isle', n:'Плавник',ic:'🏝',x:520,y:380,r:86,solid:62,chest:1,cd:40,chestN:[4,6],
  bias:{cloth:12,plastic:14,circuit:8,glass:8,wood:8,scrap:2}}
];
const CHEST_OFF={wreck:[0,6],isle:[20,-16]};
let cd=[0,0,0,0],dmg=new Map(),pin=null;
let kr=null,cdHidden=8,reefT=3,hits=[],hitSeq=0,lastHit=0,pushes=[],pushSeq=0;
let parts=[],shakeReq=0;

const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const dist=(a,b,c,d)=>Math.hypot(a-c,b-d);
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
function wpick(b){let s=0;for(const k in b)s+=b[k];let r=Math.random()*s;for(const k in b){if((r-=b[k])<0)return k}return Object.keys(b)[0]}
function aggr(){const b={calm:.6,normal:1,storm:1.45}[diff]||1;return b*(.4+.6*Math.min(1,(D.got()||0)/110))}
const enraged=()=>aggr()>1.15;
const threshold=()=>diff==='storm'?4:diff==='calm'?20:10;
function chestPos(i){const p=POIS[i],o=CHEST_OFF[p.id]||[0,0];return{x:p.x+o[0],y:p.y+o[1]}}
function burst(x,y,col,n,sp,life){for(let i=0;i<n;i++){const a=Math.random()*TAU,v=sp*(.35+Math.random());
 parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,l:life*(.6+Math.random()*.7),m:life,c:col,s:1.2+Math.random()*2.4})}}
function tickParts(dt){for(let i=parts.length-1;i>=0;i--){const p=parts[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=.94;p.vy*=.94;p.l-=dt;if(p.l<=0)parts.splice(i,1)}}
function inAura(x,y){const b=POIS[2];return dist(x,y,b.x,b.y)<b.aura}
const attackable=st=>st==='windup'||st==='feel'||st==='grab'||st==='maw';

/* ---------- геометрия кальмара ---------- */
function armPoly(s,i,t,conv){
 const spread=(i-3.5)*0.30;
 const base=s.a+spread*(1-conv)+ (conv? (s.angTip-s.a)*conv + (i-3.5)*0.10 : 0);
 const len=s.armLen[i]*(1-conv*0.35);
 const pts=[];
 for(let f=0;f<=1.001;f+=0.125){
  const wave=Math.sin(f*3.0+t*2.1+i*1.7)*0.26*f + Math.sin(t*0.8+i*0.9)*0.05;
  const curl=conv? Math.sin(f*2.2+t*3+i)*0.18*f : 0;
  const ang=base+wave+curl;
  const r=len*f;
  pts.push({x:s.x+Math.cos(ang)*r,y:s.y+Math.sin(ang)*r});
 }
 return pts;
}
const angDiff=(a,b)=>{let d=(b-a)%TAU;if(d>Math.PI)d-=TAU;if(d<-Math.PI)d+=TAU;return d};
const turnTo=(a,b,m)=>a+clamp(angDiff(a,b),-m,m);
const MOUTH=24,mouthOf=s=>({x:s.x+Math.cos(s.a)*MOUTH,y:s.y+Math.sin(s.a)*MOUTH});
const rootOf=(s,k)=>{const c=Math.cos(s.a),n=Math.sin(s.a);return{x:s.x+c*26-n*(k?5:-5),y:s.y+n*26+c*(k?5:-5)}};
const idleTip=(s,k,t,m)=>{const r=rootOf(s,k),c=Math.cos(s.a),n=Math.sin(s.a),w=Math.sin(t*1.6+k*2.1)*(9+(m||0));return{x:r.x+c*54-n*w,y:r.y+n*54+c*w}};
/* щупальце: корень у головы, кончик ведёт симуляция; форма — волна + провисание (одинаково у хозяина и гостя) */
function feelerPts(s,k,t){
 const R=rootOf(s,k),act=k===s.fk&&s.ext>.02,T=act?{x:s.tx,y:s.ty}:idleTip(s,k,t,s.st==='windup'?9:0);
 const dx=T.x-R.x,dy=T.y-R.y,L=Math.hypot(dx,dy)||1,nx=-dy/L,ny=dx/L,sl=act?s.slack:.5,amp=Math.min(30,L*.14)*(.3+sl)+2,pts=[];
 for(let i=0;i<=12;i++){const f=i/12,w=Math.sin(f*5.2-t*3.2+k*1.9)*amp*Math.sin(Math.PI*f)*.55+Math.sin(Math.PI*f)*sl*L*.1*(k?1:-1);
  pts.push({x:R.x+dx*f+nx*w,y:R.y+dy*f+ny*w})}
 return pts}
function tentacleNear(wx,wy){
 if(!kr||!attackable(kr.st))return null;
 let best=null,bd=36;const t=D.time();
 if(kr.ext>.15)for(const p of feelerPts(kr,kr.fk,t)){const d=dist(wx,wy,p.x,p.y);if(d<bd){bd=d;best=p}}
 if(!best)for(let i=0;i<8;i+=2){const poly=armPoly(kr,i,t,kr.conv||.2);
  for(let j=4;j<poly.length;j++){const d=dist(wx,wy,poly[j].x,poly[j].y);if(d<bd){bd=d;best=poly[j]}}}
 return best}

/* ---------- ИИ ---------- */
function swimmers(){return D.players().filter(p=>p.sw&&!inAura(p.x,p.y))}
function nearestSwimmer(){let b=null,bd=1e9;for(const p of swimmers()){const d=dist(kr.x,kr.y,p.x,p.y);if(d<bd){bd=d;b=p}}return b}
/* переагр: игрок оказался в воде — кальмар бросает текущее дело и переключается на него */
function aggro(){
 const s=kr,st=s.st;if(st==='grab'||st==='maw'||st==='retreat'||(s.noAgro||0)>0)return;
 if(s.mode==='hunt'&&st!=='roam'){const q=D.pById(s.target);if(q&&q.sw&&!inAura(q.x,q.y))return}
 const p=nearestSwimmer();if(!p)return;
 s.agro=true;
 if(st==='feel'){s.mode='hunt';s.target=p.id;s.tries=0;s.ph='back';D.sfx('warn');return}   // щупальце быстро втягивается, затем охота
 startHunt(p)}
function spawnKraken(){
 const a=Math.random()*TAU;
 kr={x:Math.cos(a)*780,y:Math.sin(a)*780,a,vx:0,vy:0,nx:0,ny:0,na:a,ntx:0,nty:0,st:'roam',cd:9+Math.random()*7,hp:TENT_HP,t:0,vis:0,sub:1,jet:0,pt:0,
  ext:0,slack:.5,fk:0,ph:null,tx:0,ty:0,ax:0,ay:0,sx:0,sy:0,wx:null,wy:0,wd:Math.random()<.5?1:-1,mode:'tile',tile:null,tries:0,attacks:0,maxAtk:2+(Math.random()*3|0),notice:0,
  conv:.1,angTip:a,target:null,victim:null,biteT:0,rd:0,pr:null,dragging:false,tipV:140,crawls:0,pt2:0,
  armLen:[92,104,86,110,110,86,104,92].map(v=>v*(0.9+Math.random()*0.2)),seed:Math.random()*9};
 kr.nx=kr.x;kr.ny=kr.y;const i=idleTip(kr,0,0);kr.tx=kr.ntx=i.x;kr.ty=kr.nty=i.y}
const atkCd=()=>clamp(24-aggr()*8,9,26)*(.7+Math.random()*.6);
function integrate(s,dt,drag){
 s.x+=s.vx*dt;s.y+=s.vy*dt;const f=Math.exp(-drag*dt);s.vx*=f;s.vy*=f;
 const B=POIS[2],db=dist(s.x,s.y,B.x,B.y);if(db<B.aura+130){s.x+=(s.x-B.x)/(db||1)*90*dt;s.y+=(s.y-B.y)/(db||1)*90*dt}
 if(D.over(s.x,s.y)){const r=Math.hypot(s.x,s.y)||1;s.x+=s.x/r*140*dt;s.y+=s.y/r*140*dt}
 const R=Math.hypot(s.x,s.y);if(R>980){s.x*=980/R;s.y*=980/R}}
/* реактивный ход: мантией вперёд, руки тянутся сзади; толчок раз в ~2 с, между ними скольжение */
function jetTo(s,gx,gy,spd,dt){
 const br=Math.atan2(gy-s.y,gx-s.x);s.a=turnTo(s.a,br+Math.PI,1.25*dt);s.pt-=dt;
 if(s.pt<=0&&dist(s.x,s.y,gx,gy)>40&&Math.abs(angDiff(s.a,br+Math.PI))<.6){
  s.pt=1.6+Math.random()*.8;s.jet=1;s.vx+=Math.cos(s.a+Math.PI)*spd*1.5;s.vy+=Math.sin(s.a+Math.PI)*spd*1.5;
  burst(s.x+Math.cos(s.a)*22,s.y+Math.sin(s.a)*22,'#dff2fb',4,34,.9)}
 integrate(s,dt,1.5)}
/* охотничий ход: руками вперёд, плавниками, плавно */
function finTo(s,gx,gy,spd,dt,fc){
 const dx=gx-s.x,dy=gy-s.y,d=Math.hypot(dx,dy)||1,sp=Math.min(spd,d*1.4),k=Math.min(1,dt*1.8);
 s.vx+=(dx/d*sp-s.vx)*k;s.vy+=(dy/d*sp-s.vy)*k;
 s.a=turnTo(s.a,fc?Math.atan2(fc.y-s.y,fc.x-s.x):Math.atan2(dy,dx),1.7*dt);integrate(s,dt,.6)}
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
 s.mode='tile';s.st='approach';s.t=0;s.tries=0;s.crawls=(Math.random()*3)|0}
function startHunt(p){const s=kr;s.target=p.id;s.mode='hunt';s.st='approach';s.t=0;s.tries=0;D.sfx('warn')}
function launch(){
 const s=kr,t=D.time(),tip=idleTip(s,s.fk,t);s.tx=tip.x;s.ty=tip.y;s.ext=1;s.st='feel';s.ph='out';s.t=0;s.slack=.2;
 if(s.mode==='hunt'){const p=D.pById(s.target);if(!p){toRoam(6);return}
  s.ax=p.x+(p.vx||0)*.25;s.ay=p.y+(p.vy||0)*.25;s.tipV=440;D.sfx('charge')}   // бросок баллистический: цель фиксируется в момент пуска
 else{s.tipV=140;D.sfx('splash')}
 const R=rootOf(s,s.fk),d=dist(R.x,R.y,s.ax,s.ay);if(d>MAX_TENT_LEN){s.ax=R.x+(s.ax-R.x)/d*MAX_TENT_LEN;s.ay=R.y+(s.ay-R.y)/d*MAX_TENT_LEN}}
function moveTip(s,g,sp,dt){const dx=g.x-s.tx,dy=g.y-s.ty,d=Math.hypot(dx,dy)||1,st=Math.min(d,sp*dt);s.tx+=dx/d*st;s.ty+=dy/d*st}
function touch(d){const s=kr;s.ph='touch';s.pt2=d;s.slack=.65;burst(s.tx,s.ty,'#dff2fb',6,70,.35);D.sfx('splash')}
function nextTile(){const S=D.tiles(),T=D.TS,[a,b]=kr.tile.split(',').map(Number),R=rootOf(kr,kr.fk),c=[];
 for(const d of[[1,0],[-1,0],[0,1],[0,-1]]){const k=(a+d[0])+','+(b+d[1]);if(S.has(k)&&dist(R.x,R.y,(a+d[0])*T,(b+d[1])*T)<MAX_TENT_LEN-12)c.push([a+d[0],b+d[1],k])}
 return c.length?c[(Math.random()*c.length)|0]:null}
function grabCheck(){const s=kr;let best=null,bd=1e9;
 for(const p of D.players()){if(inAura(p.x,p.y))continue;const d=dist(p.x,p.y,s.tx,s.ty);if(d<GRAB_R+(p.sw?10:0)&&d<bd){bd=d;best=p}}
 return best}
function finishFeel(){
 const s=kr;s.ext=0;s.ph=null;
 if(s.mode==='hunt'){s.tries++;const p=D.pById(s.target);
  if(p&&p.sw&&s.tries<3&&!inAura(p.x,p.y)&&(s.agro||dist(p.x,p.y,s.x,s.y)<300)){s.st='approach';s.t=0;return}
  toRoam(7+Math.random()*4);s.noAgro=6;return}   // после трёх промахов — короткая передышка
 s.attacks++;
 if(s.attacks>=s.maxAtk){s.st='retreat';s.rd=14+Math.random()*6;s.t=0;return}
 toRoam(atkCd())}
function release(scared){
 const s=kr;if(!s||!s.victim)return;
 const v=D.pById(s.victim);
 if(v){const dx=v.x-s.x,dy=v.y-s.y,d=Math.hypot(dx,dy)||1,k=scared?260:130,kx=dx/d*k,ky=dy/d*k;
  if(v.id===D.me().id)D.knock(v.id,kx,ky);else pushes.push([++pushSeq,v.id,Math.round(kx),Math.round(ky)]);
  burst(v.x,v.y,'#dff2fb',14,140,.6)}
 s.victim=null;s.pr=null;s.dragging=false}
function scare(){
 release(true);const s=kr;if(!s)return;
 s.st='retreat';s.rd=16+Math.random()*6;s.t=0;s.ph=null;
 D.sfx('warn');D.toast('🦑 Кальмар отступает и уходит на глубину!')}
function damageKr(amount,hx,hy){
 const s=kr;if(!s)return;
 s.hp-=amount;burst(hx,hy,'#8a3a52',12,140,.6);D.fx({x:hx,y:hy,t:0,txt:'−'+amount});
 if(s.hp<=0)scare()}
function startGrab(p){
 const s=kr;s.st='grab';s.victim=p.id;s.t=0;s.biteT=0;s.dragging=!p.sw;s.ext=1;s.slack=0;s.ph=null;
 if(p.id===D.me().id)D.toast(s.dragging?'🦑 Щупальце схватило тебя! Бей копьём!':'🦑 Кальмар схватил! Бей копьём!')}
function visTick(s,dt){
 const dR=Math.hypot(s.x,s.y);let sub=1,vt=.9;
 switch(s.st){
  case 'roam':vt=clamp(1.25-(dR-260)/420,.55,1);break;
  case 'approach':sub=.75;vt=1;break;
  case 'windup':case 'feel':sub=.45;vt=1;break;
  case 'grab':case 'maw':sub=0;vt=1;break;
  default:vt=clamp((980-dR)/300,0,.6)}
 s.vis+=(vt-s.vis)*Math.min(1,dt*1.6);s.sub+=(sub-s.sub)*Math.min(1,dt*1.4);
 const cT=({grab:.7,maw:.75,feel:.3,windup:.25})[s.st]||.08;
 s.conv+=(Math.max(cT,.55*s.jet)-s.conv)*Math.min(1,dt*4);
 s.angTip=(s.jet>.2||s.ext<.02)?s.a:Math.atan2(s.ty-s.y,s.tx-s.x)}
function krakenTick(dt){
 const A=aggr(),sws=swimmers(),t=D.time();
 if(!kr){if((D.got()||0)>=threshold()){cdHidden-=dt*(sws.length?1.8:1);if(cdHidden<=0)spawnKraken()}return}
 const s=kr;s.t+=dt;s.jet=Math.max(0,s.jet-dt*1.7);s.noAgro=Math.max(0,(s.noAgro||0)-dt);aggro();
 switch(s.st){
  case 'roam':{   // свободное плавание: никакого щупальца, никакой цели
   if(s.wx==null||dist(s.x,s.y,s.wx,s.wy)<70||s.t>14){newWay(s);s.t=0}
   jetTo(s,s.wx,s.wy,95,dt);s.cd-=dt*(sws.length?1.8:1);
   let seen=null,sd=1e9;for(const p of sws){const d=dist(s.x,s.y,p.x,p.y);if(d<sd){sd=d;seen=p}}
   if(seen&&sd<340){s.notice+=dt;if(s.notice>1.4){startHunt(seen);break}}else s.notice=Math.max(0,s.notice-dt*.5);
   if(s.cd<=0){if(sws.length&&Math.random()<.55)startHunt(sws[(Math.random()*sws.length)|0]);else startRaftAttack()}
   break}
  case 'approach':{   // подплывает к краю плота (или к пловцу), щупальце ещё свёрнуто
   let gx,gy,fc;
   if(s.mode==='hunt'){let p=D.pById(s.target);if(!p||!p.sw||inAura(p.x,p.y)){p=nearestSwimmer();if(!p){toRoam(6);break}s.target=p.id}
    const d=dist(p.x,p.y,s.x,s.y)||1;gx=p.x+(s.x-p.x)/d*HUNT_STAND;gy=p.y+(s.y-p.y)/d*HUNT_STAND;fc=p}
   else{gx=s.sx;gy=s.sy;fc={x:s.ax,y:s.ay}}
   finTo(s,gx,gy,s.mode==='hunt'?100:68,dt,fc);
   if(s.t>24){toRoam(8);break}
   if(dist(s.x,s.y,gx,gy)<28&&Math.abs(angDiff(s.a,Math.atan2(fc.y-s.y,fc.x-s.x)))<.4){s.st='windup';s.t=0;s.fk=Math.random()<.5?0:1}
   break}
  case 'windup':{   // замер и дрожь щупальца — игрок успевает среагировать
   const f=s.mode==='hunt'?D.pById(s.target):{x:s.ax,y:s.ay};
   if(!f||(s.mode==='hunt'&&(!f.sw||inAura(f.x,f.y)))){toRoam(6);break}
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
   if(!done&&s.ph!=='back'){const v=grabCheck();if(v){startGrab(v);break}}   // хватает только тех, кто сам оказался под кончиком
   if(done)finishFeel();
   break}
  case 'grab':{   // подтягивает жертву к пасти
   const v=D.pById(s.victim);if(!v){release(false);retract();break}
   s.ext=1;s.slack=0;moveTip(s,v,420,dt);
   const M=mouthOf(s),dx=M.x-v.x,dy=M.y-v.y,d=Math.hypot(dx,dy)||1,pull=enraged()?72:58,o=Math.hypot(s.x,s.y)||1,k=Math.min(1,dt*2);
   s.a=turnTo(s.a,Math.atan2(v.y-s.y,v.x-s.x),2.2*dt);
   s.vx+=(s.x/o*14-s.vx)*k;s.vy+=(s.y/o*14-s.vy)*k;integrate(s,dt,.5);
   if(v.id===D.me().id){v.x+=dx/d*pull*dt;v.y+=dy/d*pull*dt}else s.pr=[v.id,dx/d*pull,dy/d*pull];
   if(d<=MAW_R||s.t>10){s.st='maw';s.biteT=BITE_CD;s.t=0;if(v.id===D.me().id)D.toast('🦑 Ты у пасти! Копьё освободит!')}
   break}
  case 'maw':{
    const v=D.pById(s.victim);
    if(!v||v.hp<=0){release(false);retract();break}   // ← жертва умерла или исчезла — отпускаем
    s.ext=1;s.slack=0;moveTip(s,v,420,dt);const M=mouthOf(s);
    if(v.id===D.me().id){const k=Math.min(1,dt*3);v.x+=(M.x-v.x)*k;v.y+=(M.y-v.y)*k}else s.pr=[v.id,(M.x-v.x)*3,(M.y-v.y)*3];
    integrate(s,dt,2);s.biteT-=dt;
    if(s.biteT<=0){s.biteT=BITE_CD;hits.push([++hitSeq,v.id,BITE_DMG,0,0]);if(hits.length>10)hits.shift();
        if(v.id===D.me().id)D.hurt(BITE_DMG,0,0);
        burst(v.x,v.y,'#c0392b',20,160,.8);D.sfx('bite');shakeReq=12;
        if(v.hp<=0){release(false);scare();break}}   // ← после укуса проверяем: если умер — кальмар уходит
    break}
  case 'retreat':{
   if(s.ext>0){const i=idleTip(s,s.fk,t);moveTip(s,i,260,dt);if(dist(s.tx,s.ty,i.x,i.y)<8)s.ext=0}
   const d=Math.hypot(s.x,s.y)||1;jetTo(s,s.x/d*1000,s.y/d*1000,175,dt);
   s.rd-=dt;if(s.rd<=0||Math.hypot(s.x,s.y)>960){kr=null;cdHidden=clamp(9-A*4,3.5,10)*(sws.length?.6:1)+Math.random()*3}
   break}
 }
 if(kr)visTick(kr,dt)}
function strike(from,wx,wy){
 const lv=D.upg.levelsFor(from);
 if(!(lv.spear|0)){D.toast('Нужно копьё — скрафти в мастерской за 10 досок');D.sfx('no');return false}
 if(!kr||!attackable(kr.st))return false;
 const p=D.pById(from);if(!p)return false;
 const hp=tentacleNear(wx,wy);
 const db=dist(wx,wy,kr.x,kr.y);
 const nearBody=db<70;
 if(!hp&&!nearBody)return false;
 const hx=hp?hp.x:kr.x,hy=hp?hp.y:kr.y;
 if(dist(p.x,p.y,hx,hy)>MELEE){D.toast('Подойди ближе для удара копьём');D.sfx('no');return true}
 D.sfx('harpoon');shakeReq=4;
 damageKr(SPEAR_DMG,hx,hy);
 return true;
}
function repair(k,from){
 if(!dmg.has(k))return false;
 const bag=D.bagFor(from);
 if(!bag||D.inv.countIn(bag,'wood')<2){D.toast('Для починки нужно 2 доски');D.sfx('no');return false}
 D.inv.takeIn(bag,'wood',2);dmg.delete(k);
 const[tx,ty]=k.split(',').map(Number);
 D.splash(tx*D.TS,ty*D.TS);D.sfx('repair');D.toast('🔧 Плита починена');D.ui();return true;
}
function openChest(i,from){
 const p=POIS[i];if(!p.chest||cd[i]>0)return false;
 const pl=D.pById(from);if(!pl)return false;
 const c=chestPos(i);
 if(dist(pl.x,pl.y,c.x,c.y)>D.rangeFor(from)+80){D.toast('Подплыви ближе к сундуку');D.sfx('no');return false}
 const bag=D.bagFor(from);if(!bag)return false;
 const n=p.chestN[0]+(Math.random()*(p.chestN[1]-p.chestN[0]+1)|0),got={};
 for(let q=0;q<n;q++){const key=wpick(p.bias);if(D.inv.addIn(bag,key,1)===0)got[key]=(got[key]||0)+1}
 cd[i]=p.cd;D.splash(c.x,c.y);D.sfx('chest');burst(c.x,c.y,'#ffd28a',16,120,.7);
 if(Object.keys(got).length)D.addGot();
 if(D.net.on()&&D.net.host())D.net.send('ev',{k:'chest',x:Math.round(c.x),y:Math.round(c.y),who:from,nm:(pl.name||''),got});
 else if(from===D.me().id)D.toast('📦 '+p.n+': '+(Object.keys(got).map(k=>'+'+got[k]+' '+(D.NAME[k]||k)).join(', ')||'пусто'));
 D.ui();return true;
}
function hit(px,py){
 if(!ready)return false;
 const me=D.me(),w=D.s2w(px,py);
 if(kr&&attackable(kr.st)){
  const tp=tentacleNear(w.x,w.y),db=dist(w.x,w.y,kr.x,kr.y);
  if(tp||db<70){
   if(D.net.on()&&!D.net.host()){D.net.send('act',{a:'strike',from:me.id,x:Math.round(w.x),y:Math.round(w.y)});return true}
   return strike(me.id,w.x,w.y);
  }
 }
 for(let i=0;i<POIS.length;i++){
  if(!POIS[i].chest)continue;const c=chestPos(i);
  if(dist(px,py,D.sx(c.x),D.sy(c.y))<34){
   if(cd[i]>0){D.toast('Сундук наполняется: '+Math.ceil(cd[i])+' с');D.sfx('no');return true}
   if(D.net.on()&&!D.net.host()){D.net.send('act',{a:'chest',i,from:me.id});return true}
   openChest(i,me.id);return true}
 }
 const k=Math.round(w.x/D.TS)+','+Math.round(w.y/D.TS);
 if(dmg.has(k)){
  if(dist(me.x,me.y,Math.round(w.x/D.TS)*D.TS,Math.round(w.y/D.TS)*D.TS)>110){D.toast('Подойди ближе к треснувшей плите');return true}
  if(D.net.on()&&!D.net.host()){D.net.send('act',{a:'repair',k,from:me.id});return true}
  repair(k,me.id);return true;
 }
 return false;
}

/* ---------- мир ---------- */
function solid(x,y){for(const p of POIS)if(p.solid&&dist(x,y,p.x,p.y)<p.solid)return true;return false}
function airMul(x,y){const b=POIS[2];return dist(x,y,b.x,b.y)<b.solid+10?2.6:1}
function pick(x,y){for(const p of POIS)if(p.bias&&dist(x,y,p.x,p.y)<p.r*1.5)return wpick(p.bias);return null}
function danger(){
 if(!kr)return 0;
 switch(kr.st){
  case 'maw':return 1;
  case 'grab':return .85;
  case 'feel':return kr.mode==='hunt'?.6:.4;
  case 'windup':return .35;
  case 'approach':return kr.mode==='hunt'?.3:.12;
  case 'retreat':return .1;
  default:return 0;
 }
}
function tick(dt){
 if(!ready)return;
 tickParts(dt);
 if(shakeReq>0){D.shake(shakeReq);shakeReq=0}
 const guest=D.net.on()&&!D.net.host();
 for(let i=0;i<cd.length;i++)if(cd[i]>0)cd[i]=Math.max(0,cd[i]-dt);
 if(guest){
  if(kr){const k=Math.min(1,dt*7),q=Math.min(1,dt*10);kr.x+=(kr.nx-kr.x)*k;kr.y+=(kr.ny-kr.y)*k;kr.a+=angDiff(kr.a,kr.na)*Math.min(1,dt*6);
   kr.tx+=(kr.ntx-kr.tx)*q;kr.ty+=(kr.nty-kr.ty)*q;kr.jet=Math.max(0,kr.jet-dt*1.7);visTick(kr,dt);
   if(kr.pr&&kr.pr[0]===D.me().id){const m=D.me();m.x+=kr.pr[1]*dt;m.y+=kr.pr[2]*dt}}
  reefEmit(dt);renderUI();return;
 }
 krakenTick(dt);
 reefEmit(dt);
 renderUI();
}
function reefEmit(dt){
 reefT-=dt;
 if(reefT<=0){reefT=3.4+Math.random()*2.6;
  if(D.canSpawn()){const p=POIS[0],a=Math.random()*TAU,r=p.r*(.4+Math.random()*.7);
   D.spawnLoot(wpick(p.bias),p.x+Math.cos(a)*r,p.y+Math.sin(a)*r,1)}}
}

/* ---------- отрисовка тела кальмара с эффектом подводной дымки ---------- */
function paintSquid(g,s,alpha,above,t){
 if(alpha<=0.02)return;
 const conv=s.conv||.1,sub=s.sub||0;
 g.save();
 const baseAlpha=alpha*(1-sub*.5),glowSize=sub*20;
 
 if(glowSize>0){
  g.save();
  g.translate(D.sx(s.x),D.sy(s.y));
  g.rotate(s.a);
  g.globalAlpha=baseAlpha*0.15;
  g.fillStyle='#4a2040';
  g.beginPath();
  g.moveTo(18+glowSize,0);
  g.bezierCurveTo(0,-30-glowSize,-60,-34-glowSize,-104-glowSize,-16);
  g.bezierCurveTo(-128-glowSize,-8,-140-glowSize,0,-140-glowSize,0);
  g.bezierCurveTo(-140-glowSize,0,-128-glowSize,8,-104-glowSize,16);
  g.bezierCurveTo(-60,34+glowSize,0,30+glowSize,18+glowSize,0);
  g.closePath();g.fill();
  g.restore();
 }
 
 g.globalAlpha=baseAlpha;
 g.save();g.translate(D.sx(s.x),D.sy(s.y));g.rotate(s.a);
 g.scale(1+.05*s.jet,1-.14*s.jet);const mg=g.createLinearGradient(-150,0,40,0);
 mg.addColorStop(0,'#2a0f22');mg.addColorStop(.45,'#5a2038');mg.addColorStop(.8,'#7a3350');mg.addColorStop(1,'#8a4058');
 g.fillStyle=mg;
 g.beginPath();
 g.moveTo(18,0);
 g.bezierCurveTo(0,-30,-60,-34,-104,-16);
 g.bezierCurveTo(-128,-8,-140,0,-140,0);
 g.bezierCurveTo(-140,0,-128,8,-104,16);
 g.bezierCurveTo(-60,34,0,30,18,0);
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
   g.strokeStyle=i%2?'#7a3350':'#6a2a44';
   g.lineWidth=(11*(1-f*.85)+1.6);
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
 if(above&&k===s.fk&&s.ext>.02&&D.over(tip.x,tip.y)){g.fillStyle='rgba(3,22,38,.3)';g.beginPath();g.ellipse(D.sx(tip.x)+3,D.sy(tip.y)+5,12,5,0,0,TAU);g.fill()}
 for(let j=1;j<poly.length;j++){const f=j/(poly.length-1);g.strokeStyle=k?'#8a4058':'#7a3350';g.lineWidth=5.5*(1-f*.7)+1.2;
  g.beginPath();g.moveTo(D.sx(poly[j-1].x),D.sy(poly[j-1].y));g.lineTo(D.sx(poly[j].x),D.sy(poly[j].y));g.stroke()}
 g.translate(D.sx(tip.x),D.sy(tip.y));g.rotate(Math.atan2(tip.y-pv.y,tip.x-pv.x));
 g.fillStyle='#9a4a60';g.beginPath();g.ellipse(6,0,13,6.5,0,0,TAU);g.fill();
 g.fillStyle='rgba(240,216,222,.85)';for(let q=0;q<6;q++){g.beginPath();g.arc(2+q*2.4,(q%2?2.4:-2.4),1.5,0,TAU);g.fill()}
 g.restore()}

/* ---------- отрисовка мира ---------- */
function drawSea(g){
 if(!ready)return;
 const t=D.time(),sx=D.sx,sy=D.sy;
 const R=POIS[0];
 g.save();
 const rg=g.createRadialGradient(sx(R.x),sy(R.y),10,sx(R.x),sy(R.y),R.r);
 rg.addColorStop(0,'rgba(96,214,196,.30)');rg.addColorStop(.55,'rgba(58,178,180,.16)');rg.addColorStop(1,'rgba(58,178,180,0)');
 g.fillStyle=rg;g.beginPath();g.arc(sx(R.x),sy(R.y),R.r,0,TAU);g.fill();
 for(let i=0;i<16;i++){
  const a=hs(i,3)*TAU,rr=R.r*(.18+hs(i,7)*.72),cx=sx(R.x+Math.cos(a)*rr),cy=sy(R.y+Math.sin(a)*rr);
  const hue=['#e0567f','#f0a03c','#5fd0c8','#c86bd8'][i%4];
  g.strokeStyle=hue;g.globalAlpha=.5;g.lineWidth=2.4;g.lineCap='round';
  const h=9+hs(i,11)*11;
  g.beginPath();g.moveTo(cx,cy+h*.5);g.lineTo(cx,cy-h*.4);
  for(let b=0;b<3;b++){const an=-1.9+b*.9;g.moveTo(cx,cy-h*.1*b);g.lineTo(cx+Math.cos(an)*h*.6,cy-h*.1*b+Math.sin(an)*h*.6)}
  g.stroke();g.globalAlpha=.28;g.fillStyle=hue;g.beginPath();g.arc(cx,cy-h*.4,3.2,0,TAU);g.fill();
 }
 g.globalAlpha=.22;g.strokeStyle='#d9fff4';g.lineWidth=1.2;
 for(let i=0;i<5;i++){const ph=t*.7+i*1.3,rr=R.r*(.3+i*.13);g.beginPath();g.arc(sx(R.x),sy(R.y),rr,ph,ph+1.1);g.stroke()}
 g.globalAlpha=1;g.restore();
 [[POIS[1],96],[POIS[3],74]].forEach(([p,rr])=>{g.save();g.fillStyle='rgba(3,22,38,.34)';
  g.beginPath();g.ellipse(sx(p.x)+5,sy(p.y)+9,rr,rr*.62,0,0,TAU);g.fill();g.restore()});
 const Wp=POIS[1];
 g.save();g.translate(sx(Wp.x),sy(Wp.y));g.rotate(-.34);
 g.fillStyle='#5a3a1e';g.beginPath();g.ellipse(0,0,86,40,0,0,TAU);g.fill();
 g.fillStyle='#7a5027';g.beginPath();g.ellipse(0,-4,80,34,0,0,TAU);g.fill();
 g.strokeStyle='rgba(40,24,10,.7)';g.lineWidth=2;
 for(let i=-3;i<=3;i++){g.beginPath();g.moveTo(i*22,-30);g.quadraticCurveTo(i*22+6,0,i*22,30);g.stroke()}
 g.fillStyle='rgba(10,30,44,.5)';g.beginPath();g.ellipse(14,4,34,17,0,0,TAU);g.fill();g.restore();
 const B=POIS[2];
 g.save();g.strokeStyle='rgba(30,44,54,.6)';g.lineWidth=3;g.setLineDash([5,5]);
 g.beginPath();g.moveTo(sx(B.x),sy(B.y)+16);g.quadraticCurveTo(sx(B.x)+22,sy(B.y)+52,sx(B.x)+8,sy(B.y)+86);g.stroke();g.setLineDash([]);g.restore();
 if(kr&&kr.st!=='grab'&&kr.st!=='maw')paintSquid(g,kr,kr.vis*0.9,false,t);
}
function drawTop(g){
 if(!ready)return;
 const t=D.time(),sx=D.sx,sy=D.sy;
 const Wp=POIS[1];
 g.save();g.translate(sx(Wp.x),sy(Wp.y));g.rotate(-.34);
 g.strokeStyle='#6b4520';g.lineWidth=6;g.lineCap='round';
 g.beginPath();g.moveTo(-8,-4);g.lineTo(-30,-64);g.stroke();
 g.fillStyle='rgba(238,226,200,.82)';
 g.beginPath();g.moveTo(-30,-62);g.quadraticCurveTo(-4,-46+Math.sin(t*1.2)*3,-12,-16);g.quadraticCurveTo(-24,-32,-30,-62);g.closePath();g.fill();
 g.strokeStyle='rgba(120,92,54,.5)';g.lineWidth=1;g.stroke();g.restore();
 const B=POIS[2];
 g.save();g.translate(sx(B.x),sy(B.y)+Math.sin(t*1.5)*2);
 g.strokeStyle='rgba(95,208,200,.34)';g.lineWidth=1.6;g.setLineDash([7,7]);
 g.beginPath();g.arc(0,0,B.aura,0,TAU);g.stroke();g.setLineDash([]);
 g.fillStyle='rgba(3,22,38,.4)';g.beginPath();g.ellipse(3,16,30,11,0,0,TAU);g.fill();
 const bg2=g.createLinearGradient(-20,0,20,0);
 bg2.addColorStop(0,'#8f2f24');bg2.addColorStop(.4,'#e05a44');bg2.addColorStop(1,'#7d2418');
 g.fillStyle=bg2;g.beginPath();g.moveTo(-20,14);g.lineTo(-14,-26);g.lineTo(14,-26);g.lineTo(20,14);g.closePath();g.fill();
 g.fillStyle='#f2f6f8';g.beginPath();g.moveTo(-17,-2);g.lineTo(17,-2);g.lineTo(18,6);g.lineTo(-18,6);g.closePath();g.fill();
 g.fillStyle='#39454e';g.beginPath();g.roundRect(-9,-40,18,15,3);g.fill();
 const fl=.72+.28*Math.sin(t*7.3)+.06*Math.sin(t*23);
 const lg=g.createRadialGradient(0,-33,1,0,-33,54);
 lg.addColorStop(0,'rgba(255,214,140,'+(.7*fl).toFixed(2)+')');lg.addColorStop(1,'rgba(255,190,110,0)');
 g.fillStyle=lg;g.beginPath();g.arc(0,-33,54,0,TAU);g.fill();
 g.fillStyle='#ffd88a';g.beginPath();g.roundRect(-5.5,-37,11,10,2);g.fill();
 g.fillStyle='#dcecf5';g.font='700 8px system-ui';g.textAlign='center';g.fillText('4',0,10);
 g.restore();
 const I=POIS[3];
 g.save();g.translate(sx(I.x),sy(I.y)+Math.sin(t*1.1)*1.4);
 g.strokeStyle='rgba(232,246,252,.4)';g.lineWidth=2;
 g.beginPath();g.ellipse(0,4,I.solid+8,I.solid*.66,0,0,TAU);g.stroke();
 const mg=g.createLinearGradient(0,-40,0,40);
 mg.addColorStop(0,'#8a7a52');mg.addColorStop(.5,'#6d6045');mg.addColorStop(1,'#4a4232');
 g.fillStyle=mg;g.beginPath();
 for(let i=0;i<14;i++){const a=i/14*TAU,rr=I.solid*(.82+hs(i,5)*.26),x=Math.cos(a)*rr,y=Math.sin(a)*rr*.72;i?g.lineTo(x,y):g.moveTo(x,y)}
 g.closePath();g.fill();g.strokeStyle='rgba(30,24,14,.6)';g.lineWidth=1.6;g.stroke();
 g.fillStyle='#2f3740';[[-30,6],[26,14],[-8,-22]].forEach(p=>{g.beginPath();g.ellipse(p[0],p[1],13,8,.3,0,TAU);g.fill();
  g.fillStyle='#1d242c';g.beginPath();g.ellipse(p[0],p[1],6,3.6,.3,0,TAU);g.fill();g.fillStyle='#2f3740'});
 g.fillStyle='#a8763f';g.fillRect(-46,-14,20,16);g.strokeStyle='#5c3a1c';g.lineWidth=1.4;g.strokeRect(-46,-14,20,16);
 g.strokeStyle='#3f7a34';g.lineWidth=3;g.lineCap='round';
 g.beginPath();g.moveTo(6,-8);g.quadraticCurveTo(10,-30,4,-44);g.stroke();
 g.strokeStyle='#5aa84a';g.lineWidth=2.4;
 for(let q=0;q<5;q++){const a=-2.7+q*.66;g.beginPath();g.moveTo(4,-44);g.quadraticCurveTo(4+Math.cos(a)*13,-44+Math.sin(a)*8,4+Math.cos(a)*21,-40+Math.sin(a)*12);g.stroke()}
 g.restore();
 for(let i=0;i<POIS.length;i++){
  if(!POIS[i].chest)continue;const c=chestPos(i),x=sx(c.x),y=sy(c.y),rdy=cd[i]<=0;
  g.save();g.translate(x,y);
  if(rdy){const pu=.5+.5*Math.sin(t*3);
   g.strokeStyle='rgba(255,210,138,'+(.35+pu*.45).toFixed(2)+')';g.lineWidth=2;
   g.beginPath();g.arc(0,0,20+pu*4,0,TAU);g.stroke()}
  else{g.strokeStyle='rgba(160,180,192,.4)';g.lineWidth=2.4;
   g.beginPath();g.arc(0,0,20,-Math.PI/2,-Math.PI/2+TAU*(1-cd[i]/POIS[i].cd));g.stroke()}
  g.globalAlpha=rdy?1:.5;
  g.fillStyle='rgba(3,22,38,.4)';g.beginPath();g.ellipse(2,10,15,5,0,0,TAU);g.fill();
  g.fillStyle='#6b3f1d';g.beginPath();g.roundRect(-13,-3,26,13,3);g.fill();
  g.fillStyle='#82502a';g.beginPath();g.moveTo(-13,-3);g.quadraticCurveTo(0,-17,13,-3);g.closePath();g.fill();
  g.strokeStyle='#c9a23c';g.lineWidth=2.4;[-7,7].forEach(o=>{g.beginPath();g.moveTo(o,-10);g.lineTo(o,10);g.stroke()});
  g.fillStyle=rdy?'#ffd88a':'#8a949c';g.fillRect(-3,-3,6,7);
  g.globalAlpha=1;
  if(!rdy){g.fillStyle='#dcecf5';g.font='700 9px system-ui';g.textAlign='center';g.fillText(Math.ceil(cd[i])+'с',0,24)}
  g.restore();
 }
 if(dmg.size){
  g.save();g.strokeStyle='rgba(20,10,4,.75)';g.lineWidth=2;g.lineCap='round';
  for(const[k]of dmg){const[tx,ty]=k.split(',').map(Number);
   const cx=sx(tx*D.TS),cy=sy(ty*D.TS),h=D.TS/2;
   g.beginPath();g.moveTo(cx-h+6,cy-h+8);g.lineTo(cx-4,cy-2);g.lineTo(cx+6,cy+6);g.lineTo(cx+h-7,cy+h-6);
   g.moveTo(cx-4,cy-2);g.lineTo(cx-h+10,cy+h-8);g.moveTo(cx+6,cy+6);g.lineTo(cx+h-6,cy-h+10);g.stroke();
   const pu=.5+.5*Math.sin(t*4);
   g.fillStyle='rgba(255,196,107,'+(.5+pu*.4).toFixed(2)+')';g.font='700 12px system-ui';g.textAlign='center';g.fillText('🔧',cx,cy-h+14)}
  g.restore();
 }
 if(kr&&kr.vis>0.03){
  if(kr.st==='grab'||kr.st==='maw')paintSquid(g,kr,kr.vis*0.95,true,t);
  if(kr.ext>.02)paintFeeler(g,kr,kr.fk,t,true);
 }
 for(const p of parts){const a=Math.max(0,p.l/p.m);g.globalAlpha=a;g.fillStyle=p.c;
  g.beginPath();g.arc(sx(p.x),sy(p.y),p.s*(.4+a*.8),0,TAU);g.fill()}
 g.globalAlpha=1;
}
function drawWaypoint(g){
 if(!ready||pin==null)return;
 const p=POIS[pin],V=D.view();
 const rx=(p.x-V.cam.x)*V.ZOOM+V.W/2,ry=(p.y-V.cam.y)*V.ZOOM+V.H/2,m=52;
 if(rx>m&&rx<V.W-m&&ry>m&&ry<V.H-m)return;
 const cx=clamp(rx,m,V.W-m),cy=clamp(ry,m,V.H-m),an=Math.atan2(ry-cy,rx-cx);
 g.save();g.translate(cx,cy);g.rotate(an);g.globalAlpha=.9;g.fillStyle='#5fd0c8';
 g.beginPath();g.moveTo(15,0);g.lineTo(-8,-9);g.lineTo(-4,0);g.lineTo(-8,9);g.closePath();g.fill();g.restore();
 g.save();g.globalAlpha=.9;g.font='600 11px system-ui';g.textAlign='center';
 g.fillStyle='rgba(0,20,40,.6)';g.fillText(p.ic+' '+p.n,cx+1,cy+23);
 g.fillStyle='#d9fff4';g.fillText(p.ic+' '+p.n,cx,cy+22);g.restore();
}

/* ---------- HUD ---------- */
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
.wpRow .i{flex:0 0 auto;font-size:11px}
.wpRow .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wpRow .d{flex:0 0 auto;opacity:.7;font-variant-numeric:tabular-nums}
.wpRow .c{flex:0 0 auto;width:6px;height:6px;border-radius:50%;background:#ffd28a;box-shadow:0 0 6px #e0922f}
.wpRow .c.off{background:rgba(140,160,172,.5);box-shadow:none}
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
 box.innerHTML='<div id="wpHead"><span id="wpDot"></span><span class="t" id="wpTxt">Океан спокоен</span></div>'+
  POIS.map((p,i)=>'<button class="wpRow" data-i="'+i+'" type="button"><span class="i">'+p.ic+'</span><span class="n">'+p.n+'</span><span class="d" id="wpD'+i+'">—</span>'+(p.chest?'<span class="c" id="wpC'+i+'"></span>':'')+'</button>').join('');
 col.appendChild(box);
 ui={head:box.querySelector('#wpHead'),txt:box.querySelector('#wpTxt'),rows:[...box.querySelectorAll('.wpRow')]};
 box.addEventListener('click',e=>{const b=e.target.closest?e.target.closest('.wpRow'):null;if(!b)return;
  const i=+b.dataset.i;pin=(pin===i)?null:i;renderUI();if(pin!=null)D.toast('📍 Курс: '+POIS[i].n)});
 renderUI();
}
function renderUI(){
 if(!ui)return;
 const me=D.me();let cls='',txt='Океан спокоен';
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
  if(kr&&attackable(kr.st))txt+=' · '+Math.max(0,kr.hp)+'/50';
 }
 ui.head.className=cls;ui.txt.textContent=txt;
 for(let i=0;i<POIS.length;i++){
  const el=document.getElementById('wpD'+i);if(el)el.textContent=Math.round(dist(me.x,me.y,POIS[i].x,POIS[i].y))+'м';
  const c=document.getElementById('wpC'+i);if(c)c.className='c'+(cd[i]>0?' off':'');
  ui.rows[i].classList.toggle('on',pin===i);
 }
}

/* ---------- сеть / сохранения ---------- */
function netState(){
 return{
  k:kr?[Math.round(kr.x),Math.round(kr.y),+kr.a.toFixed(2),kr.st,kr.hp,Math.round(kr.ext*100),Math.round(kr.tx),Math.round(kr.ty),kr.victim||'',Math.round(kr.biteT*10),kr.fk|0,kr.ph||'',Math.round(kr.jet*100),Math.round(kr.slack*100),kr.dragging?1:0,kr.mode]:null,
  pr:kr&&kr.pr?kr.pr:null,
  c:cd.map(v=>Math.round(v*10)),d:[...dmg],h:hits.slice(-8),u:pushes.slice(-6)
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
 if(Array.isArray(s.c))for(let i=0;i<cd.length;i++)cd[i]=(s.c[i]|0)/10;
 if(Array.isArray(s.d)){dmg.clear();for(const[k,v]of s.d)dmg.set(k,v|0)}
 const me=D.me();
 if(Array.isArray(s.h))for(const h of s.h){if(h[0]<=lastHit)continue;lastHit=h[0];if(h[1]===me.id)D.hurt(h[2],h[3],h[4])}
 if(Array.isArray(s.u))for(const u of s.u){if(u[0]<=pushSeq)continue;pushSeq=u[0];if(u[1]===me.id)D.knock(me.id,u[2],u[3])}
}
const serialize=()=>({d:[...dmg],c:cd.map(v=>Math.round(v)),p:pin});
function restore(s){
 dmg.clear();cd=[0,0,0,0];kr=null;cdHidden=8;parts.length=0;hits=[];lastHit=0;pushes=[];pushSeq=0;
 if(s){if(Array.isArray(s.d))for(const[k,v]of s.d)dmg.set(k,v|0);
  if(Array.isArray(s.c))for(let i=0;i<cd.length;i++)cd[i]=s.c[i]|0;
  pin=(s.p==null?null:s.p|0)}
 renderUI();
}
function setDifficulty(v){
 if(!['calm','normal','storm'].includes(v))return;
 diff=v;try{localStorage.setItem('rif_threat',v)}catch(e){}
 if(v==='calm'&&kr&&kr.st!=='retreat'){release(false);kr.st='retreat';kr.rd=6}
 renderUI();
}
function icon(){return false}
function init(d){
 if(ready)return true;
 D=d;buildUI();ready=true;renderUI();return true;
}
window.RaftWorld={
 init,tick,drawSea,drawTop,drawWaypoint,hit,solid,airMul,pick,danger,icon,
 strikeFrom:(id,x,y)=>strike(id,x,y),repairFrom:(k,id)=>repair(k,id),chestFrom:(i,id)=>openChest(i,id),
 netState,applyState,serialize,restore,setDifficulty,
 difficulty:()=>diff,poi:()=>POIS,isReady:()=>ready
};
})();