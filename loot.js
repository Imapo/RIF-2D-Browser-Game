/* ============================================================
   RIF — лут. Единый контент-файл.
   Здесь добавляется новый тип лута: имя, внешний вид, веса по
   зонам, поведение контейнера — и рецепты крафта, которые его
   используют. Остальные файлы трогать не нужно.

   Тип:  TYPES[key] = { name, zone:[w0,w1,w2,w3], container?, draw(c,r) }
   Крафт: RECIPES[] = { k, n, d, max?, shared?, uses:[keys], cost(l,ctx) }
   ============================================================ */
(function(){
'use strict';
let D=null,ready=false;
const items=[];let IID=0;
const WATER_LOOT=28;

/* ---------- зоны океана ---------- */
const ZONES=[
 {n:'Мелководье',max:2500,sea:['#3aa3b5','#1d86a3','#0f5f86'],dk:0},
 {n:'Открытый океан',max:6000,sea:['#2380a0','#12618a','#0a3c5e'],dk:.08},
 {n:'Глубины',max:11000,sea:['#124d73','#0b3556','#06223b'],dk:.4},
 {n:'Бездна',max:1e9,sea:['#0a2b46','#061c31','#030e1c'],dk:.65}
];

/* ---------- реестр типов лута ---------- */
const TYPES={
 wood:{name:'Доска',zone:[28,20,12,6],draw(c,r){
  const d=c.createLinearGradient(0,-r*.5,0,r*.5);d.addColorStop(0,'#c18d58');d.addColorStop(1,'#7a4c25');
  c.fillStyle=d;c.beginPath();c.roundRect(-r*1.3,-r*.45,r*2.6,r*.9,3);c.fill();
  c.strokeStyle='rgba(60,30,10,.45)';c.lineWidth=1;
  for(let i=-1;i<=1;i++){c.beginPath();c.moveTo(-r*1.2,i*r*.22);c.bezierCurveTo(-r*.4,i*r*.22+2,r*.4,i*r*.22-2,r*1.2,i*r*.22);c.stroke()}
  c.fillStyle='#4a2f17';[-1,1].forEach(s=>{c.beginPath();c.arc(s*r,0,r*.12,0,7);c.fill()});
 }},
 plastic:{name:'Пластик',zone:[22,15,10,0],draw(c,r){
  c.fillStyle='rgba(150,215,245,.55)';c.strokeStyle='rgba(255,255,255,.8)';c.lineWidth=1.2;
  c.beginPath();c.roundRect(-r*1.2,-r*.5,r*1.6,r,r*.35);c.fill();c.stroke();
  c.beginPath();c.roundRect(r*.4,-r*.22,r*.5,r*.44,2);c.fill();c.stroke();
  c.fillStyle='#e8eef2';c.fillRect(r*.9,-r*.26,r*.35,r*.52);
  c.fillStyle='rgba(60,140,200,.5)';c.fillRect(-r*.9,-r*.5,r*.25,r);
  c.strokeStyle='rgba(255,255,255,.9)';c.beginPath();c.moveTo(-r*.5,-r*.3);c.lineTo(r*.2,-r*.3);c.stroke();
 }},
 leaf:{name:'Пальм. лист',zone:[20,8,0,0],draw(c,r){
  const d=c.createLinearGradient(-r,0,r,0);d.addColorStop(0,'#2f7a2f');d.addColorStop(1,'#7cbf4a');
  c.fillStyle=d;c.beginPath();c.moveTo(-r*1.4,0);c.quadraticCurveTo(0,-r*1.2,r*1.4,0);c.quadraticCurveTo(0,r*1.2,-r*1.4,0);c.fill();
  c.strokeStyle='rgba(20,60,20,.7)';c.lineWidth=1.2;c.beginPath();c.moveTo(-r*1.4,0);c.lineTo(r*1.4,0);c.stroke();
  c.lineWidth=.8;for(let i=-3;i<=3;i++){if(!i)continue;const x=i*r*.35;c.beginPath();c.moveTo(x,0);c.lineTo(x+r*.25,-r*.5*(1-Math.abs(i)/4));c.moveTo(x,0);c.lineTo(x+r*.25,r*.5*(1-Math.abs(i)/4));c.stroke()}
 }},
 rope:{name:'Верёвка',zone:[10,12,10,0],draw(c,r){
  c.lineWidth=r*.28;c.strokeStyle='#c9ac72';c.lineCap='round';
  [.85,.5,.18].forEach(m=>{c.beginPath();c.arc(0,0,r*m,0,7);c.stroke()});
  c.lineWidth=1;c.strokeStyle='rgba(90,60,20,.6)';c.setLineDash([2,3]);[.85,.5].forEach(m=>{c.beginPath();c.arc(0,0,r*m,0,7);c.stroke()});
  c.setLineDash([]);c.lineWidth=r*.25;c.strokeStyle='#c9ac72';c.beginPath();c.moveTo(r*.85,0);c.quadraticCurveTo(r*1.3,r*.4,r*1.5,r*.2);c.stroke();
 }},
 scrap:{name:'Металлолом',zone:[0,12,15,15],draw(c,r){
  const d=c.createLinearGradient(-r,-r,r,r);d.addColorStop(0,'#aab4ba');d.addColorStop(1,'#59646b');
  c.fillStyle=d;c.beginPath();c.moveTo(-r,-r*.6);c.lineTo(r*.4,-r*.9);c.lineTo(r*1.1,-r*.1);c.lineTo(r*.7,r*.8);c.lineTo(-r*.6,r*.7);c.lineTo(-r*1.1,r*.1);c.closePath();c.fill();
  c.strokeStyle='rgba(30,35,40,.6)';c.lineWidth=1;c.stroke();
  c.fillStyle='rgba(160,80,30,.55)';c.beginPath();c.arc(r*.4,r*.3,r*.35,0,7);c.fill();c.beginPath();c.arc(-r*.5,-r*.1,r*.2,0,7);c.fill();
  c.fillStyle='#1d2429';c.beginPath();c.arc(-r*.1,-r*.3,r*.15,0,7);c.fill();
 }},
 cloth:{name:'Ткань',zone:[0,8,10,8],draw(c,r){
  c.fillStyle='#d9dde0';c.beginPath();c.moveTo(-r,-r*.7);c.quadraticCurveTo(0,-r*1.1,r,-r*.6);c.lineTo(r*1.1,0);c.lineTo(r*.8,r*.2);c.lineTo(r,r*.7);c.quadraticCurveTo(0,r*.4,-r,r*.8);c.lineTo(-r*.8,0);c.closePath();c.fill();
  c.strokeStyle='rgba(180,60,60,.75)';c.lineWidth=2;c.beginPath();c.moveTo(-r*.8,-r*.1);c.quadraticCurveTo(0,-r*.3,r*.9,0);c.stroke();c.strokeStyle='rgba(60,70,80,.4)';c.lineWidth=1;c.stroke();
 }},
 can:{name:'Банка',zone:[10,10,0,0],draw(c,r){
  const d=c.createLinearGradient(-r*.7,0,r*.7,0);d.addColorStop(0,'#8f9aa1');d.addColorStop(.4,'#e3e8eb');d.addColorStop(1,'#707b82');
  c.fillStyle=d;c.beginPath();c.roundRect(-r*.7,-r*.9,r*1.4,r*1.8,3);c.fill();c.fillStyle='#c0392b';c.fillRect(-r*.7,-r*.3,r*1.4,r*.6);
  c.strokeStyle='rgba(0,0,0,.35)';c.lineWidth=1;c.beginPath();c.ellipse(0,-r*.9,r*.7,r*.2,0,0,7);c.stroke();
 }},
 glass:{name:'Стекло',zone:[5,8,10,10],draw(c,r){
  c.fillStyle='rgba(70,160,100,.6)';c.strokeStyle='rgba(220,255,230,.8)';c.lineWidth=1.2;
  c.beginPath();c.roundRect(-r*1.2,-r*.5,r*1.5,r,r*.3);c.fill();c.stroke();c.beginPath();c.roundRect(r*.3,-r*.2,r*.8,r*.4,2);c.fill();c.stroke();
  c.strokeStyle='rgba(255,255,255,.9)';c.beginPath();c.moveTo(-r*.9,-r*.3);c.lineTo(-r*.1,-r*.3);c.stroke();
 }},
 net:{name:'Сеть',zone:[0,0,10,12],draw(c,r){
  c.strokeStyle='#7d8a6f';c.lineWidth=1.3;c.save();c.beginPath();c.ellipse(0,0,r*1.3,r*.95,0,0,7);c.clip();
  for(let i=-5;i<=5;i++){c.beginPath();c.moveTo(i*r*.4-r*1.5,-r*1.5);c.lineTo(i*r*.4+r*1.5,r*1.5);c.moveTo(i*r*.4+r*1.5,-r*1.5);c.lineTo(i*r*.4-r*1.5,r*1.5);c.stroke()}
  c.restore();c.lineWidth=2;c.beginPath();c.ellipse(0,0,r*1.3,r*.95,0,0,7);c.stroke();c.fillStyle='#d98b2b';c.beginPath();c.arc(r*.9,-r*.3,r*.2,0,7);c.fill();
 }},
 circuit:{name:'Плата',zone:[0,0,6,15],draw(c,r){
  c.fillStyle='#1d6b45';c.beginPath();c.roundRect(-r*1.1,-r*.8,r*2.2,r*1.6,3);c.fill();
  c.strokeStyle='#d6b04c';c.lineWidth=1;c.beginPath();c.moveTo(-r,-r*.4);c.lineTo(-r*.5,-r*.4);c.lineTo(-r*.3,-r*.1);c.moveTo(r,r*.4);c.lineTo(r*.5,r*.4);c.lineTo(r*.3,r*.1);c.moveTo(-r,r*.5);c.lineTo(-r*.4,r*.5);c.stroke();
  c.fillStyle='#1a1d20';c.fillRect(-r*.35,-r*.35,r*.7,r*.7);c.fillStyle='#d6b04c';for(let i=0;i<4;i++){c.fillRect(-r*.3+i*r*.17,-r*.5,r*.08,r*.15);c.fillRect(-r*.3+i*r*.17,r*.35,r*.08,r*.15)}
 }},
 barrel:{name:'Бочка',zone:[5,7,8,5],container:{min:2,max:4},draw(c,r){
  const d=c.createLinearGradient(-r,0,r,0);d.addColorStop(0,'#8d2f22');d.addColorStop(.4,'#d1553f');d.addColorStop(1,'#6e2218');
  c.fillStyle=d;c.beginPath();c.roundRect(-r*.85,-r*1.05,r*1.7,r*2.1,r*.5);c.fill();
  c.strokeStyle='#333c42';c.lineWidth=2;[-.6,0,.6].forEach(m=>{c.beginPath();c.ellipse(0,m*r,r*.85,r*.18,0,0,7);c.stroke()});
  c.fillStyle='rgba(255,255,255,.18)';c.fillRect(-r*.5,-r*.9,r*.18,r*1.8);
 }},
 crate:{name:'Ящик',zone:[0,5,10,12],container:{min:3,max:6},draw(c,r){
  c.fillStyle='#a8763f';c.fillRect(-r*.95,-r*.95,r*1.9,r*1.9);c.strokeStyle='#5c3a1c';c.lineWidth=2;c.strokeRect(-r*.95,-r*.95,r*1.9,r*1.9);
  c.lineWidth=1.5;c.beginPath();c.moveTo(-r*.95,-r*.95);c.lineTo(r*.95,r*.95);c.moveTo(r*.95,-r*.95);c.lineTo(-r*.95,r*.95);c.moveTo(-r*.95,-r*.3);c.lineTo(r*.95,-r*.3);c.moveTo(-r*.95,r*.3);c.lineTo(r*.95,r*.3);c.stroke();
 }},
 chest:{name:'Сундук',zone:[0,0,0,10],container:{min:5,max:8,rare:true},draw(c,r){
  c.fillStyle='#6b3f1d';c.beginPath();c.roundRect(-r*1.1,-r*.3,r*2.2,r*1.1,3);c.fill();c.fillStyle='#82502a';c.beginPath();c.moveTo(-r*1.1,-r*.3);c.quadraticCurveTo(0,-r*1.4,r*1.1,-r*.3);c.closePath();c.fill();
  c.strokeStyle='#c9a23c';c.lineWidth=2.5;[-.6,.6].forEach(m=>{c.beginPath();c.moveTo(m*r,-r*.85);c.lineTo(m*r,r*.8);c.stroke()});c.fillStyle='#e8c24a';c.fillRect(-r*.15,-r*.25,r*.3,r*.4);
 }}
};

/* ---------- рецепты крафта: используют типы лута выше ---------- */
const RECIPES=[
 {k:'tile',n:'Плита плота',d:'Расширяет плот. Выбери место.',shared:true,uses:['wood','plastic'],
  cost:(l,ctx)=>({wood:3+Math.floor(ctx.tiles/3),plastic:1+Math.floor(ctx.tiles/6)})},
 {k:'hook',n:'Длинный крюк',d:'Дальность +60, подтягивание быстрее.',max:5,uses:['wood','rope','scrap','can'],
  cost:l=>({wood:2,rope:1+l,...(l?{scrap:l}:{}),...(l>=2?{can:l}:{})})},
 {k:'lamp',n:'Фонарь',d:'Свой свет в темноте: шире обзор.',max:5,uses:['glass','can','rope','circuit'],
  cost:l=>l?{glass:2+l,can:1+l,circuit:l}:{glass:2,can:2,rope:1}},
 {k:'tank',n:'Баллон',d:'Время под водой +6 с.',max:5,uses:['can','glass','rope'],
  cost:l=>({can:2+l,glass:1+l,rope:1})},
 {k:'fins',n:'Ласты',d:'Плавание быстрее на 15%.',max:4,uses:['plastic','cloth'],
  cost:l=>({plastic:3+l*2,cloth:1+l})}
];

const NAME={},ALLW={},CONT={};
for(const k in TYPES){NAME[k]=TYPES[k].name;ALLW[k]=TYPES[k].zone.reduce((a,b)=>a+b,0);if(TYPES[k].container)CONT[k]=TYPES[k].container}
const RARE=['circuit','net','glass','scrap'];

function icon(c,k,r){const t=TYPES[k];if(!t)return;c.save();c.lineJoin='round';t.draw(c,r);c.restore()}
function depthState(cx,cy){const d=Math.hypot(cx,cy),i=ZONES.findIndex(z=>d<z.max);let t=0;if(ZONES[i+1])t=Math.max(0,(d-(ZONES[i].max-600))/600);return{i,t}}
function pickRes(rare){
 const e={};let s=0;
 for(const k in TYPES){if(CONT[k])continue;e[k]=ALLW[k]*(rare&&RARE.includes(k)?2.5:1);s+=e[k]}
 let r=Math.random()*s;for(const k in e){if((r-=e[k])<0)return k}
 return'wood';
}
function pick(){const w=ALLW;let s=0;for(const k in w)s+=w[k];let r=Math.random()*s;for(const k in w){if((r-=w[k])<0)return k}return'wood'}
function waterCount(){let n=0;for(const it of items)if(!it.deck&&!it.park)n++;return n}

/* ---------- появление и дрейф ---------- */
function spawn(near){
 const V=D.view();let a,d;
 if(near){a=Math.random()*6.28;d=V.viewR*(.3+Math.random()*.5)}
 else if(Math.random()<.6){a=(Math.random()-.5)*1.8;d=V.viewR*(1+Math.random()*.45)}
 else{a=Math.random()*6.28;d=V.viewR*(1+Math.random()*.45)}
 const x=Math.cos(a)*d,y=Math.sin(a)*d,n=Math.random()<.25?2+(Math.random()*3|0):1;
 for(let i=0;i<n;i++)items.push({id:++IID,k:pick(),x:x+(Math.random()-.5)*70,y:y+(Math.random()-.5)*70,
  r:Math.random()*6.28,w:(Math.random()-.5)*.8,ph:Math.random()*6.28,hook:false,deck:false,park:false});
}
function seed(n){for(let i=0;i<n;i++)spawn(true)}
function dropPointNear(cx,cy,r){
 const want=D.over(cx,cy);let bx=cx,by=cy;
 for(let k=0;k<8;k++){
  const a=Math.random()*6.283,d=Math.sqrt(Math.random())*r;
  const x=cx+Math.cos(a)*d,y=cy+Math.sin(a)*d;bx=x;by=y;
  if(D.over(x,y)===want)break;
 }
 return{x:bx,y:by};
}
function drop(c,x,y){
 const deck=D.over(x,y);
 items.push({id:++IID,k:c.k,n:c.n||1,x,y,r:deck?0:Math.random()*6.28,w:deck?0:(Math.random()-.5)*.8,
  ph:Math.random()*6.28,hook:false,cd:deck?0:1.4,deck,park:false});
 D.splash(x,y);
}
function dropFromSlot(i){
 const c=D.inv.takeAt(i);if(!c)return;
 const me=D.me(),p=dropPointNear(me.x,me.y,30);
 if(D.net.on()&&!D.net.host())D.net.send('act',{a:'drop',x:Math.round(p.x),y:Math.round(p.y),k:c.k,n:c.n,from:me.id});
 else drop(c,p.x,p.y);
 D.ui();
}
function refuseNear(it,p){
 const q=dropPointNear(p.x,p.y,30);
 it.x=q.x;it.y=q.y;it.tx=q.x;it.ty=q.y;
 it.hook=false;it.hb=null;it.deck=D.over(q.x,q.y);
 it.park=true;it.cd=2.5;it.w=0;if(it.deck)it.r=0;
 D.splash(q.x,q.y);
}

/* ---------- подбор ---------- */
function collect(it,p){
 const me=D.me();p=p||me;
 const bag=D.bagFor(p.id),mine=p.id===me.id,INV=D.inv;
 if(CONT[it.k]){
  const cc=CONT[it.k],n=cc.min+(Math.random()*(cc.max-cc.min+1)|0),got={},lost={};
  for(let i=0;i<n;i++){
   const k=pickRes(cc.rare);
   if(INV.addIn(bag,k,1)===0)got[k]=(got[k]||0)+1;else lost[k]=(lost[k]||0)+1;
  }
  const sum=Object.keys(got).map(k=>'+'+got[k]+' '+NAME[k]).join(', ')||'пусто';
  if(mine)D.toast(NAME[it.k]+': '+sum);
  D.addGot();D.sfx('barrel');if(it.k==='chest')D.sfx('up');D.splash(it.x,it.y);
  D.fx({x:it.x,y:it.y,t:0,txt:(mine?'':(p.name||'Друг')+' · ')+NAME[it.k]});
  if(D.net.on()&&D.net.host())D.net.send('ev',{k:it.k,x:Math.round(it.x),y:Math.round(it.y),who:p.id,nm:p.name||'',got});
  const lk=Object.keys(lost);
  if(lk.length){
   for(const k of lk){const q=dropPointNear(p.x,p.y,34);drop({k,n:lost[k]},q.x,q.y)}
   if(mine)D.toast('Не влезло — брошено рядом');
   D.sfx('no');
  }
  D.ui();return true;
 }
 const qty=it.n||1,left=INV.addIn(bag,it.k,qty),placed=qty-left;
 if(placed>0){
  D.addGot();D.sfx('pick',it.k);
  if(mine)D.toast('+'+placed+' '+NAME[it.k]);
  D.fx({x:it.x,y:it.y,t:0,txt:'+'+placed+' '+NAME[it.k]+(mine?'':' · '+(p.name||'Друг'))});
  D.splash(it.x,it.y);
  if(D.net.on()&&D.net.host())D.net.send('ev',{k:it.k,x:Math.round(it.x),y:Math.round(it.y),who:p.id,nm:p.name||'',n:placed});
  D.ui();
 }
 if(left>0){
  it.n=left;refuseNear(it,p);
  if(mine)D.toast('Нет места — '+NAME[it.k]+' брошен рядом');
  D.sfx('no');return false;
 }
 return true;
}

/* ---------- прицел и крюк ---------- */
function itemAt(px,py,tol){
 const V=D.view();let best=null,bd=tol;
 for(const it of items){
  if(it.hook)continue;
  const ix=(it.x-V.cam.x)*V.ZOOM+V.W/2,iy=(it.y-V.cam.y)*V.ZOOM+V.H/2;
  const d=Math.hypot(ix-px,iy-py);if(d<bd){bd=d;best=it}
 }
 return best;
}
function hook(it){
 const me=D.me();
 if(Math.hypot(it.x-me.x,it.y-me.y)>D.upg.range(D.upg.levels()))return false;
 D.sfx('throw');
 if(D.net.on()&&!D.net.host())D.net.send('act',{a:'hook',id:it.id,from:me.id});
 else{it.hook=true;it.hb=me.id;it.park=false}
 return true;
}

/* ---------- симуляция ---------- */
function sim(dt){
 const V=D.view(),tm=D.time(),pl=D.players(),cullR=Math.max(950,V.viewR*2.6);
 for(let i=items.length-1;i>=0;i--){
  const it=items[i];
  if(it.cd>0)it.cd-=dt;
  if(it.hook){
   const h=D.pById(it.hb);
   if(!h){it.hook=false;it.hb=null;it.deck=D.over(it.x,it.y);it.park=it.deck;if(it.deck){it.w=0;it.r=0}else it.w=(Math.random()-.5)*.8}
   else{
    const vx=h.x-it.x,vy=h.y-it.y,d=Math.hypot(vx,vy)||1;
    if(d<16){if(collect(it,h)){items.splice(i,1);continue}it.hook=false;it.hb=null}
    else{const sp=D.upg.hookSp(D.upg.levelsFor(it.hb));it.x+=vx/d*sp*dt;it.y+=vy/d*sp*dt}
   }
  }else if(!it.deck&&!it.park){
   const px=it.x,py=it.y;
   it.x+=(-16+Math.sin(tm*.3+it.ph)*5)*dt;it.y+=(2+Math.cos(tm*.4+it.ph)*4)*dt;
   if(D.over(it.x,it.y)){it.x=px;it.y=py+(it.y>=0?22:-22)*dt}
   it.r+=it.w*dt;
  }
  if(!it.deck&&!(it.cd>0)&&(D.over(it.x,it.y)||pl.some(p=>p.sw&&Math.hypot(p.x-it.x,p.y-it.y)<20))&&collect(it)){items.splice(i,1);continue}
  if(!it.deck&&!it.park&&Math.hypot(it.x,it.y)>cullR)items.splice(i,1);
 }
 let w=waterCount();
 while(w<WATER_LOOT){spawn(false);w++}
}
function interpolate(dt){
 const k=Math.min(1,dt*10);
 for(const it of items){it.x+=(it.tx-it.x)*k;it.y+=(it.ty-it.y)*k;it.r+=it.w*dt}
}

/* ---------- отрисовка ---------- */
function drawItem(g,it){
 const tm=D.time(),deck=D.over(it.x,it.y),r=CONT[it.k]?17:14;
 const x=D.sx(it.x),y=D.sy(it.y)+(deck?0:Math.sin(tm*1.8+it.ph)*1.8);
 g.save();g.translate(x,y);
 if(deck){g.fillStyle='rgba(0,20,40,.30)';g.beginPath();g.ellipse(2,r*.62,r*1.15,r*.40,0,0,7);g.fill()}
 else{
  g.fillStyle='rgba(0,20,40,.3)';g.beginPath();g.ellipse(3,5,r*1.3,r*.6,0,0,7);g.fill();
  g.strokeStyle='rgba(255,255,255,'+(.25+.15*Math.sin(tm*2+it.ph))+')';g.lineWidth=1.2;
  g.beginPath();g.ellipse(0,0,r*1.6+Math.sin(tm*2+it.ph)*2,r*1.0,0,0,7);g.stroke();
 }
 g.rotate(deck?0:it.r);g.globalAlpha=.96;icon(g,it.k,r);
 if(it.n>1){g.rotate(deck?0:-it.r);g.font='700 11px system-ui';g.textAlign='center';g.fillStyle='rgba(0,20,40,.75)';g.fillText('×'+it.n,1,r+13);g.fillStyle='#ffd28a';g.fillText('×'+it.n,0,r+12)}
 g.restore();
}
function drawWater(g){for(const it of items)if(!D.over(it.x,it.y))drawItem(g,it)}
function drawDeck(g){for(const it of items)if(D.over(it.x,it.y))drawItem(g,it)}
function drawHooks(g){
 const me=D.me();
 for(const it of items){
  if(!it.hook)continue;
  const h=D.pById(it.hb)||me,x1=D.sx(h.x),y1=D.sy(h.y)-(h.sw?0:8),x2=D.sx(it.x),y2=D.sy(it.y);
  g.strokeStyle='#d8c69a';g.lineWidth=2;g.beginPath();g.moveTo(x1,y1);g.quadraticCurveTo((x1+x2)/2,(y1+y2)/2+14,x2,y2);g.stroke();
  g.strokeStyle='#555e66';g.lineWidth=2.5;g.beginPath();g.arc(x2,y2,5,0,4.5);g.stroke();
 }
}

/* ---------- сеть ---------- */
function netState(){return items.slice(0,60).map(it=>[it.id,it.k,Math.round(it.x),Math.round(it.y),+it.r.toFixed(2),it.hook?it.hb:0,it.n||0])}
function syncState(a){
 const old=new Map(items.map(i=>[i.id,i]));
 const next=a.map(v=>{
  const id=v[0],k=v[1],x=v[2],y=v[3],rt=v[4],hb=v[5],n=v[6]||0,o=old.get(id);
  if(o){o.tx=x;o.ty=y;o.hook=!!hb;o.hb=hb||null;o.n=n||undefined;o.deck=D.over(x,y);o.park=false;return o}
  return{id,k,x,y,tx:x,ty:y,r:rt,w:(Math.random()-.5)*.8,ph:+id||0,hook:!!hb,hb:hb||null,n:n||undefined,deck:D.over(x,y),park:false};
 });
 items.length=0;for(const it of next)items.push(it);
}
function clear(){items.length=0}

function init(d){if(ready)return true;D=d;ready=true;return true}
window.RaftLoot={
 init,icon,NAME,TYPES,ZONES,CONT,RECIPES,depthState,pickRes,pick,
 seed,spawn,drop,dropPointNear,dropFromSlot,collect,itemAt,hook,
 sim,interpolate,drawWater,drawDeck,drawHooks,netState,syncState,clear,
 items:()=>items,waterCount,budget:WATER_LOOT,isReady:()=>ready
};
})();