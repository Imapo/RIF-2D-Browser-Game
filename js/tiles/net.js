/* ============================================================
   RIF · ПЛИТА: СЕКЦИЯ С СЕТЬЮ (js/tiles/net.js)
   Пассивно ловит проплывающий мусор и держит до 8 находок.
   Клик по сети забирает весь улов в инвентарь того, кто кликнул
   (хост авторитетен: гость шлёт netTake, хост проверяет дистанцию
   от самого гостя и кладёт лут в его записи).
   seed детерминирован координатами — раскладка улова одинакова
   у хоста и гостя и не прыгает при пересоздании клетки.
   ============================================================ */
(function(){
'use strict';
const R=window.RaftTiles;
if(!R||typeof R.register!=='function')return;

const CAP=8,CATCH_R=46,SCAN=.35;
const seedOf=ctx=>((ctx&&ctx.tx||0)*1.7+(ctx&&ctx.ty||0)*0.9);

R.sound('tileCatch',a=>{a.N(.18,760,1.1,.22,'bandpass',260);a.T(150,.14,'sine',.12,84);
  a.N(.1,2200,1.6,.08,'bandpass',900,.04);});
R.sound('tileTake',a=>{a.T(320,.09,'triangle',.16,210);a.N(.09,900,1.3,.12,'lowpass',320);
  a.T(520,.12,'sine',.1,760,.05);});

function meshIcon(c,r){
  c.save();c.lineJoin='round';c.lineCap='round';
  const w=r*1.05,h=r*.82;
  c.fillStyle='#8a5f34';c.beginPath();c.roundRect(-w,-h,w*2,h*2,2.5);c.fill();
  c.strokeStyle='#3f2a15';c.lineWidth=1.4;c.stroke();
  c.save();c.beginPath();c.rect(-w+2.2,-h+2.2,w*2-4.4,h*2-4.4);c.clip();
  c.strokeStyle='rgba(214,196,150,.85)';c.lineWidth=.9;
  for(let i=-4;i<=4;i++){
    c.beginPath();c.moveTo(i*r*.34-r,-h);c.lineTo(i*r*.34+r,h);c.stroke();
    c.beginPath();c.moveTo(i*r*.34+r,-h);c.lineTo(i*r*.34-r,h);c.stroke();
  }
  c.restore();
  c.fillStyle='#c9ac72';
  for(const s of[-1,1]){c.beginPath();c.arc(s*w*.78,-h*.78,r*.14,0,Math.PI*2);c.fill();}
  c.restore();
}

R.register({
  id:'net',item:'raft_net',mode:'net',
  name:'Секция с сетью',
  desc:'Ловит проплывающий мусор сама и держит до 8 находок. Клик по сети забирает улов.',
  cost:{wood:6,net:4,rope:8},btn:'Собрать',color:'95,208,200',reach:74,
  placedMsg:'🕸 Сеть поставлена — мусор будет копиться сам',
  icon:meshIcon,

  cell(ctx){return {hold:[],scan:0,pulse:0,seed:seedOf(ctx)};},

  refund(c){
    const out=[{k:'raft_net',n:1}];
    for(const it of(c.hold||[]))out.push({k:it.k,n:it.n||1,w:it.w});
    return out;
  },

  /* клик: забрать улов; пусто — тихий отказ */
  click(c,ctx){
    if(!(c.hold||[]).length){
      ctx.uiSfx('tileUiDeny',.35);
      if(ctx.mine)ctx.say('Сеть пока пуста');
      return true;
    }
    ctx.send('netTake');
    return true;
  },

  tick(c,dt,ctx){
    c.pulse=Math.max(0,(c.pulse||0)-dt*1.6);
    if(c.seed==null)c.seed=seedOf(ctx);
    if(!ctx.host)return;
    const L=window.RaftLoot;
    if(!L||typeof L.packState!=='function'||typeof L.takeById!=='function')return;
    c.scan=(c.scan||0)-dt;
    if(c.scan>0)return;
    c.scan=SCAN;
    if((c.hold||[]).length>=CAP)return;
    const home=ctx.world,tr=typeof travel==='number'?travel:0;
    for(const v of L.packState()){
      if(!Array.isArray(v))continue;
      if(v[5]||v[7]||v[12]||v[11])continue;
      const x=v[2]-tr,y=v[3];
      if(Math.hypot(x-home.x,y-home.y)>CATCH_R)continue;
      const snap=L.takeById(v[0]);
      if(!snap)continue;
      c.hold.push({k:snap.k,n:snap.n||1,w:snap.w});
      c.pulse=1;
      if(typeof burstAt==='function')burstAt(home.x,home.y,'#dff2fb',6,58,.4);
      if(typeof sfxAt==='function')sfxAt('tileCatch',null,.7,home.x,home.y,'world',!!(typeof NET!=='undefined'&&NET.on));
      if((c.hold||[]).length>=CAP)break;
    }
  },

  action(act,c,ctx){
    if(act!=='netTake')return false;
    const list=c.hold||[];
    if(!list.length)return false;
    const left=ctx.give(ctx.from,list.slice());
    const got=list.length-left.length;
    c.hold=left;
    const w=ctx.world;
    if(typeof sfxAt==='function')sfxAt('tileTake',null,.85,w.x,w.y,'world',!!(typeof NET!=='undefined'&&NET.on));
    if(typeof burstAt==='function')burstAt(w.x,w.y,'#c9fff6',9,74,.45);
    if(ctx.mine&&typeof toast==='function')
      toast(got?('🕸 Из сети: +'+got+' находок'):'Мест нет — сеть осталась полной');
    return true;
  },

  serialize(c){
    return {h:(c.hold||[]).map(it=>[it.k,it.n||1,(it.w&&it.w.c)||'']),p:Math.round((c.pulse||0)*100)};
  },
  apply(c,s){
    if(Array.isArray(s.h))c.hold=s.h.map(v=>({k:v[0],n:v[1]||1,w:v[2]?{c:v[2],c2:v[2]}:undefined}));
    if(typeof s.p==='number')c.pulse=s.p/100;
  },

  draw(g,c,ctx){
    const t=ctx.time,S=ctx.TS||44,half=S/2-3,n=(c.hold||[]).length;
    const sd=c.seed!=null?c.seed:seedOf(ctx);
    g.save();
    g.fillStyle='rgba(10,32,44,.42)';g.beginPath();g.roundRect(-half,-half,half*2,half*2,3);g.fill();
    g.save();g.beginPath();g.roundRect(-half,-half,half*2,half*2,3);g.clip();
    const sway=Math.sin(t*1.3+sd)*1.2;
    g.strokeStyle='rgba(206,188,142,.62)';g.lineWidth=.9;
    for(let i=-5;i<=5;i++){
      g.beginPath();g.moveTo(i*5-half*.2+sway,-half);
      g.quadraticCurveTo(i*5+sway*1.6,0,i*5+half*.2+sway,half);g.stroke();
      g.beginPath();g.moveTo(-half,i*5+sway*.4);
      g.quadraticCurveTo(0,i*5+sway*1.2,half,i*5-sway*.4);g.stroke();
    }
    const L=window.RaftLoot;
    if(L&&typeof L.icon==='function'){
      for(let i=0;i<n;i++){
        const it=c.hold[i],a=(i/CAP)*Math.PI*2+sd,rr=half*.46;
        const x=Math.cos(a)*rr+Math.sin(t*1.1+i)*1.1,y=Math.sin(a)*rr*.8+Math.cos(t*1.4+i)*1.1;
        g.save();g.translate(x,y);g.rotate(Math.sin(t*.6+i)*.25);
        g.globalAlpha=.95;L.icon(g,it.k,6.5,it.w);g.restore();
      }
    }
    g.restore();
    g.strokeStyle='#8a5f34';g.lineWidth=3;g.beginPath();g.roundRect(-half,-half,half*2,half*2,3);g.stroke();
    g.strokeStyle='rgba(255,226,178,.28)';g.lineWidth=1;
    g.beginPath();g.roundRect(-half+1.6,-half+1.6,half*2-3.2,half*2-3.2,2);g.stroke();
    if(c.pulse>0){
      g.globalAlpha=c.pulse*.5;g.strokeStyle='#c9fff6';g.lineWidth=2;
      g.beginPath();g.roundRect(-half-2,-half-2,half*2+4,half*2+4,4);g.stroke();g.globalAlpha=1;
    }
    g.fillStyle=n>=CAP?'#ffd28a':'rgba(201,255,246,.9)';
    g.font='700 9px system-ui';g.textAlign='left';g.textBaseline='top';
    g.fillText(n+'/'+CAP,-half+3,-half+3);
    g.restore();
  }
});
})();