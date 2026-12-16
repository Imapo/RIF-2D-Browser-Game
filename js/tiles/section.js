/* ============================================================
   RIF · ПЛИТА: СЕКЦИЯ ПЛОТА (js/tiles/section.js)
   Доска, по которой можно ходить. Разбор возвращает доски
   обычным breakTile — поэтому legacyRefund.
   ============================================================ */
(function(){
'use strict';
const R=window.RaftTiles;
if(!R||typeof R.register!=='function')return;

function sectionIcon(c,r){
  c.save();c.lineJoin='round';
  const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
  for(let i=0;i<3;i++){
    const y=-r*.62+i*r*.55,h=hs(i*37,7);
    const d=c.createLinearGradient(0,y,0,y+r*.44);
    d.addColorStop(0,'hsl('+(26+h*8)+','+(44+h*10)+'%,'+(32+h*12)+'%)');
    d.addColorStop(1,'hsl('+(26+h*8)+','+(44+h*10)+'%,'+(22+h*8)+'%)');
    c.fillStyle=d;c.beginPath();c.roundRect(-r*1.15,y,r*2.3,r*.44,2);c.fill();
    c.strokeStyle='rgba(28,14,5,.5)';c.lineWidth=1;c.stroke();
    c.strokeStyle='rgba(70,44,18,.32)';c.lineWidth=.7;
    c.beginPath();c.moveTo(-r*1.0,y+r*.16);
    c.bezierCurveTo(-r*.3,y+r*.1,r*.3,y+r*.24,r*1.0,y+r*.16);c.stroke();
  }
  c.strokeStyle='#c9ac72';c.lineWidth=r*.16;c.lineCap='round';
  c.beginPath();c.moveTo(-r*.55,-r*.85);c.lineTo(-r*.55,r*.85);
  c.moveTo(r*.55,-r*.85);c.lineTo(r*.55,r*.85);c.stroke();
  c.strokeStyle='rgba(255,228,186,.35)';c.lineWidth=r*.06;
  c.beginPath();c.moveTo(-r*1.05,-r*.6);c.lineTo(r*1.05,-r*.6);c.stroke();
  c.fillStyle='#3a3e42';
  for(const sx of[-1,1])for(const sy of[-1,1]){c.beginPath();c.arc(sx*r*.95,sy*r*.66,r*.09,0,Math.PI*2);c.fill();}
  c.restore();
}

R.register({
  id:'section',item:'raft_kit',mode:'kit',
  name:'Секция плота',
  desc:'Возьми в руки и кликни по свободной клетке рядом с плотом. Разбирается киянкой.',
  cost:{wood:4,rope:1},btn:'Собрать',color:'255,196,107',reach:70,
  placedMsg:'🪵 Секция установлена',
  legacyRefund:true,
  icon:sectionIcon,
  cell(){return {};}
});
})();