/* ============================================================
   RIF · РЕНДЕР: океан, острова, плот, лут, игроки, эффекты,
   оверлей (курс на плот, подсказки, прогресс разбора/разрыва).
   ============================================================ */
'use strict';

function water(){
 const q=QP[quality]||QP.high,ox=cam.x+travel,wsx=wx=>wx-travel-cam.x+W/2;
 const gr=g.createLinearGradient(0,0,0,H);
 gr.addColorStop(0,'#2f97ad');gr.addColorStop(.5,'#1a7899');gr.addColorStop(1,'#0d5478');
 g.fillStyle=gr;g.fillRect(-W,-H,W*3,H*3);g.lineWidth=1.3;
 const x0=Math.floor((ox-W/2)/q.wx)*q.wx-q.wx;
 for(let wy=Math.floor((cam.y-H/2)/q.wy)*q.wy-q.wy;wy<cam.y+H/2+q.wy;wy+=q.wy){
  g.beginPath();
  for(let wx=x0;wx<=ox+W/2+q.wx;wx+=q.wx){
   const yy=wy+Math.sin(wx*.018+wy*.03+tm*.9)*3+Math.sin(wx*.007-tm*.5+wy*.011)*4+Math.sin(wx*.05+tm*1.7)*.8;
   const X=wsx(wx),Y=sy(yy);wx===x0?g.moveTo(X,Y):g.lineTo(X,Y)}
  g.strokeStyle='rgba(200,240,255,'+(.04+.06*Math.abs(Math.sin(wy*.13)))+')';g.stroke()}
 if(q.glint){const G=q.G;
  for(let gx=Math.floor((ox-W/2)/G);gx<=(ox+W/2)/G;gx++)
   for(let gy=Math.floor((cam.y-H/2)/G);gy<=(cam.y+H/2)/G;gy++){
    const h=hs(gx,gy),a=Math.sin(tm*2.2+h*20);if(a<.35)continue;
    g.fillStyle='rgba(255,255,240,'+(a-.35)*.7*q.glint+')';
    g.beginPath();g.ellipse(wsx(gx*G+h*G),sy(gy*G+hs(gy,gx)*G),3+h*3,1+h,0,0,7);g.fill()}}}

function drawIslands(){
 for(const isl of islands){
  const X=sx(isl.x),Y=sy(isl.y),R=isl.r;
  if(X<-R*1.7-W*.5||X>W*1.5+R*1.7||Y<-R*1.7-H*.5||Y>H*1.5+R*1.7)continue;
  const sd=isl.seed;g.save();g.translate(X,Y);
  g.fillStyle='rgba(3,26,44,.36)';g.beginPath();g.ellipse(8,14,R*1.03,R*.74,0,0,TAU);g.fill();
  for(let ring=0;ring<2;ring++){
   g.strokeStyle='rgba(232,246,252,'+(ring?.24:.44)+')';g.lineWidth=ring?3.4:2.4;g.beginPath();
   for(let i=0;i<=44;i++){
    const a=i/44*TAU,rr=islR(isl,a)+8+ring*11+Math.sin(tm*(ring?1.5:2.3)+a*4)*(3+ring*2);
    const x=Math.cos(a)*rr,y=Math.sin(a)*rr*.82;i?g.lineTo(x,y):g.moveTo(x,y)}
   g.closePath();g.stroke()}
  const pal={sand:['#f4e2b6','#dcc38c','#bb9c66'],rock:['#95a1a9','#6f7a82','#4d575e'],
   coral:['#f6d2b8','#dfa88f','#bb7f6c'],trash:['#8f7f56','#6f6247','#4b4333']}[isl.bio];
  const mg=g.createLinearGradient(-R*.3,-R,R*.3,R);
  mg.addColorStop(0,pal[0]);mg.addColorStop(.55,pal[1]);mg.addColorStop(1,pal[2]);
  g.fillStyle=mg;g.beginPath();
  for(let i=0;i<=44;i++){const a=i/44*TAU,rr=islR(isl,a);
   const x=Math.cos(a)*rr,y=Math.sin(a)*rr*.82;i?g.lineTo(x,y):g.moveTo(x,y)}
  g.closePath();g.fill();g.strokeStyle='rgba(24,18,10,.42)';g.lineWidth=2;g.stroke();
  if(isl.bio==='sand'||isl.bio==='coral'){
   for(let p=0;p<5;p++){
    const a=hs(sd,190+p)*TAU,rr=R*(.14+hs(sd,200+p)*.5),px=Math.cos(a)*rr,py=Math.sin(a)*rr*.72;
    const hgt=R*(.3+hs(sd,210+p)*.2),lean=(hs(sd,220+p)-.5)*hgt*.32;
    g.strokeStyle='#6d4c22';g.lineWidth=Math.max(5,hgt*.075);g.lineCap='round';
    g.beginPath();g.moveTo(px,py);g.quadraticCurveTo(px+lean*.5,py-hgt*.55,px+lean,py-hgt);g.stroke();
    const cx=px+lean,cy=py-hgt,fl=R*.24;
    for(let q=0;q<7;q++){
     const an=-Math.PI+q*(Math.PI/6)+Math.sin(tm*.9+p+q)*.05;
     g.strokeStyle=q%2?'#3f8a3a':'#57ab48';g.lineWidth=Math.max(3,hgt*.045);
     g.beginPath();g.moveTo(cx,cy);
     g.quadraticCurveTo(cx+Math.cos(an)*fl*.6,cy+Math.sin(an)*fl*.5-fl*.18,
      cx+Math.cos(an)*fl,cy+Math.sin(an)*fl*.62+fl*.12);g.stroke()}}}
  if(isl.bio==='rock'){
   for(let p=0;p<6;p++){
    const a=hs(sd,190+p)*TAU,rr=R*(.1+hs(sd,200+p)*.58),px=Math.cos(a)*rr,py=Math.sin(a)*rr*.72,
          h=R*(.14+hs(sd,210+p)*.16);
    g.fillStyle='#5f6a72';g.beginPath();
    g.moveTo(px-h*.8,py+h*.42);g.lineTo(px-h*.42,py-h*.62);g.lineTo(px+h*.18,py-h*.86);
    g.lineTo(px+h*.72,py-h*.24);g.lineTo(px+h*.86,py+h*.42);g.closePath();g.fill()}}
  if(isl.bio==='coral'){
   for(let p=0;p<12;p++){
    const a=hs(sd,190+p)*TAU,rr=R*(.14+hs(sd,200+p)*.62),px=Math.cos(a)*rr,py=Math.sin(a)*rr*.72,
          h=R*(.07+hs(sd,210+p)*.09);
    g.strokeStyle=['#e0567f','#f0a03c','#5fd0c8','#c86bd8'][p%4];
    g.lineWidth=Math.max(3,h*.24);g.lineCap='round';
    g.beginPath();g.moveTo(px,py+h*.4);g.lineTo(px,py-h*.5);
    for(let q=0;q<4;q++){const an=-2.1+q*.72;
     g.moveTo(px,py-h*.1*q);g.lineTo(px+Math.cos(an)*h*.7,py-h*.1*q+Math.sin(an)*h*.7)}
    g.stroke()}}
  if(isl.bio==='trash'){
   for(let p=0;p<6;p++){
    const a=hs(sd,190+p)*TAU,rr=R*(.12+hs(sd,200+p)*.6),px=Math.cos(a)*rr,py=Math.sin(a)*rr*.72,
          rw=R*(.07+hs(sd,210+p)*.05);
    g.fillStyle='#2f3740';g.beginPath();g.ellipse(px,py,rw,rw*.62,.3,0,TAU);g.fill();
    g.fillStyle='#1b2129';g.beginPath();g.ellipse(px,py,rw*.46,rw*.28,.3,0,TAU);g.fill()}}
  g.restore()}}

function tileDraw(tx,ty){
 const x=tx*TS-TS/2,y=ty*TS-TS/2,ph=TS/4;
 for(let i=0;i<4;i++){const h=hs(tx*4+i,ty*7+i*3);
  g.fillStyle='hsl('+(26+h*8)+','+(42+h*10)+'%,'+(30+h*12)+'%)';g.fillRect(x,y+i*ph,TS,ph);
  g.fillStyle='rgba(255,220,170,.14)';g.fillRect(x,y+i*ph,TS,1.5);
  g.fillStyle='rgba(30,15,5,.55)';g.fillRect(x,y+i*ph+ph-1.3,TS,1.3)}
 g.fillStyle='#3a3e42';
 [[4,3],[TS-4,3],[4,TS-3],[TS-4,TS-3]].forEach(p=>{g.beginPath();g.arc(x+p[0],y+p[1],1.5,0,7);g.fill()});
 g.strokeStyle='rgba(30,15,5,.6)';g.lineWidth=1;g.strokeRect(x+.5,y+.5,TS-1,TS-1)}

function hammerOverlay(arr){
 const can=tileAfford(),pu=.5+.5*Math.sin(tm*3.4),hv=hoverTile();
 const seen=new Set(),cand=[];
 arr.forEach(([a,b])=>[[1,0],[-1,0],[0,1],[0,-1]].forEach(d=>{
  const tx=a+d[0],ty=b+d[1],k=tx+','+ty;
  if(S.tiles.has(k)||seen.has(k))return;seen.add(k);
  if(!inReach(tx,ty))return;cand.push([tx,ty])}));
 g.save();
 for(const[tx,ty]of cand){
  const x=tx*TS-TS/2,y=ty*TS-TS/2;
  g.fillStyle=can?'rgba(95,208,138,'+(.16+pu*.1).toFixed(2)+')':'rgba(217,72,60,'+(.13+pu*.07).toFixed(2)+')';
  g.fillRect(x+2,y+2,TS-4,TS-4);
  g.setLineDash([5,4]);g.lineWidth=1.6;
  g.strokeStyle=can?'rgba(140,245,180,.8)':'rgba(255,138,122,.75)';
  g.strokeRect(x+2.5,y+2.5,TS-5,TS-5);g.setLineDash([])}
 if(S.tiles.size>1)for(const[a,b]of arr){
  if(!inReach(a,b))continue;
  const x=a*TS-TS/2,y=b*TS-TS/2;
  g.fillStyle='rgba(217,72,60,'+(.10+pu*.06).toFixed(2)+')';g.fillRect(x+2,y+2,TS-4,TS-4);
  g.strokeStyle='rgba(255,138,122,.5)';g.lineWidth=1.2;g.strokeRect(x+2.5,y+2.5,TS-5,TS-5)}
 if(hv){
  const x=hv.tx*TS-TS/2,y=hv.ty*TS-TS/2,hot=.6+.4*Math.sin(tm*7);
  const col=hv.ex?'255,138,122':(hv.ok?'140,245,180':'255,170,155');
  g.fillStyle='rgba('+col+','+(.16+hot*.12).toFixed(2)+')';g.fillRect(x+1,y+1,TS-2,TS-2);
  g.lineWidth=2.6;g.strokeStyle='rgba('+col+',.98)';g.strokeRect(x+1.5,y+1.5,TS-3,TS-3);
  g.lineWidth=3.4;g.lineCap='round';g.strokeStyle='rgba(255,255,255,'+(.55+hot*.35).toFixed(2)+')';
  const c=9;
  [[x+3,y+3,1,1],[x+TS-3,y+3,-1,1],[x+3,y+TS-3,1,-1],[x+TS-3,y+TS-3,-1,-1]].forEach(([px,py,dx,dy])=>{
   g.beginPath();g.moveTo(px+dx*c,py);g.lineTo(px,py);g.lineTo(px,py+dy*c);g.stroke()});
  g.font='700 15px system-ui';g.textAlign='center';g.textBaseline='middle';
  g.fillStyle='rgba('+col+',.95)';g.fillText(hv.ex?'🔨':(hv.ok?'+':'✕'),x+TS/2,y+TS/2)}
 g.restore()}

function raft(){
 g.save();g.translate(sx(0),sy(0)+Math.sin(tm*1.6)*1.5);g.rotate(Math.sin(tm*1.1)*.012);
 const arr=[...S.tiles].map(k=>k.split(',').map(Number));
 arr.forEach(([a,b])=>{g.fillStyle='rgba(0,25,45,.38)';g.fillRect(a*TS-TS/2+4,b*TS-TS/2+7,TS,TS)});
 arr.forEach(([a,b])=>tileDraw(a,b));
 if(holdsTool(ME.id,'hammer')&&!tear&&!ME.eaten&&!ME.dead)hammerOverlay(arr);
 g.restore()}

function effectsUnder(){
 for(const f of fx){
  if(!f.ring)continue;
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

function label(X,Y,txt,col){
 g.save();g.font='600 11px system-ui';g.textAlign='center';
 const w=g.measureText(txt).width+16;
 g.fillStyle='rgba(6,24,38,.78)';g.beginPath();g.roundRect(X-w/2,Y-12,w,22,10);g.fill();
 g.strokeStyle='rgba(255,255,255,.16)';g.lineWidth=1;g.stroke();
 g.fillStyle=col||'#eaf6fb';g.fillText(txt,X,Y+3);g.restore()}

function drawOverlay(){
 const rx=(0-cam.x)*ZOOM+W/2,ry=(0-cam.y)*ZOOM+H/2,m=48,dR=Math.round(Math.hypot(ME.x,ME.y));
 if(!ME.eaten&&!ME.dead&&(rx<m||rx>W-m||ry<m||ry>H-m)){
  const cx=clamp(rx,m,W-m),cy=clamp(ry,m,H-m),an=Math.atan2(ry-cy,rx-cx),hot=dR>LOST_WARN;
  g.save();g.translate(cx,cy);g.rotate(an);g.globalAlpha=.9;g.fillStyle=hot?'#ff8a7a':'#ffd76a';
  g.beginPath();g.moveTo(15,0);g.lineTo(-8,-9);g.lineTo(-4,0);g.lineTo(-8,9);g.closePath();g.fill();g.restore();
  g.save();g.globalAlpha=.9;g.font='600 11px system-ui';g.textAlign='center';
  g.fillStyle=hot?'#ffd9d3':'#fff';g.fillText('🛶 плот '+dR+'м',cx,cy+22);g.restore()}
 if(wReady())WORLD.drawWaypoint(g);
 if(ME.eaten||ME.dead){
  const msg=ME.dead?(ME.dead.water?'🫧 Ты тонешь… руки сами молотят воду':'🪰 Ты отключился… мухи уже кружат')
   :'🦑 Тварь жуёт и выплёвывает вещи…';
  g.save();g.font='600 12px system-ui';g.textAlign='center';
  g.fillStyle='rgba(0,20,40,.6)';g.fillText(msg,W/2+1,H-103);
  g.fillStyle='#ffd9d3';g.fillText(msg,W/2,H-104);g.restore();return}
 const hammer=holdsTool(ME.id,'hammer')&&!tear;
 if(hammer){
  const px=(ME.x-cam.x)*ZOOM+W/2,py=(ME.y-cam.y)*ZOOM+H/2;
  g.save();g.setLineDash([7,9]);g.lineWidth=1.4;g.strokeStyle='rgba(255,196,107,.22)';
  g.beginPath();g.arc(px,py,REACH*ZOOM,0,TAU);g.stroke();g.restore()}
 if(!tear&&!hold){
  const hw=hoverWear(),hi=hw?null:hoverIslandWear();
  const tgt=hw?{x:hw.x,y:hw.y}:hi?{x:hi.x,y:hi.y}:null;
  if(tgt){
   const X=(tgt.x-cam.x)*ZOOM+W/2,Y=(tgt.y-cam.y)*ZOOM+H/2-30*ZOOM,pu=.72+.28*Math.sin(tm*4.2);
   g.save();g.globalAlpha=pu;
   label(X,Y,'Держите '+keyName(BIND.tear[0]||'KeyG')+', чтобы разорвать','#b6ffd4');g.restore();
   g.save();g.strokeStyle='rgba(95,208,200,'+(.4+pu*.35).toFixed(2)+')';g.lineWidth=2;
   g.beginPath();g.ellipse(X,(tgt.y-cam.y)*ZOOM+H/2,20*ZOOM,11*ZOOM,0,0,TAU);g.stroke();g.restore()}}
 if(hold){
  const X=(hold.tx*TS-cam.x)*ZOOM+W/2,Y=(hold.ty*TS-cam.y)*ZOOM+H/2,R=Math.max(15,21*ZOOM);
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
  g.fillStyle='#eaf6fb';g.fillText('✂',X,Y);g.restore();
  label(X,Y-R-16,'Рвём: '+(NAME[tear.item.k]||'')+' · '+Math.max(0,tear.dur-tear.t).toFixed(1)+' с','#b6ffd4')}
 const hv=hammer?hoverTile():null;
 if(hv&&!hold){
  const X=(hv.tx*TS-cam.x)*ZOOM+W/2,Y=(hv.ty*TS-cam.y)*ZOOM+H/2-TS*.62*ZOOM;
  label(X,Y,hv.ex?'зажми ЛКМ · разобрать':(hv.ok?'ЛКМ · построить':'нет ресурсов'),
   hv.ex?'#ffd9d3':(hv.ok?'#b6ffd4':'#ffb3a6'))}
 let msg=null;
 if(tear)msg=tear.hold?('Держи '+keyName(BIND.tear[0]||'G')+' · отпусти или двинься, чтобы прервать')
  :'Esc или движение — прервать разрыв';
 else if(hold)msg='Разбор… отпусти ЛКМ, чтобы прервать';
 else if(hammer)msg='🔨 Подсвечены плиты в радиусе досягаемости';
 else if(holdsTool(ME.id,'spear'))msg='🗡 ЛКМ — выпад копьём (удар виден и слышен другу)';
 else if((ME.immune||0)>0&&(ME.immune||0)<20)msg='🩲 Иммунитет '+Math.ceil(ME.immune)+' с · лови свои вещи крюком!';
 else msg='ПКМ по предмету — меню · наведи на одежду рядом и держи '+keyName(BIND.tear[0]||'G');
 if(msg){g.save();g.font='600 12px system-ui';g.textAlign='center';
  g.fillStyle='rgba(0,20,40,.6)';g.fillText(msg,W/2+1,H-103);
  g.fillStyle=tear?'#b6ffd4':(hold?'#ffd9d3':'#ffd76a');g.fillText(msg,W/2,H-104);g.restore()}}

function drawPlayers(){
 for(const p of allP().sort((a,b)=>a.y-b.y)){
  if(p.eaten)continue;
  if(PLR)PLR.draw(g,p,{x:sx(p.x),y:sy(p.y),t:tm,names:showNames,
   name:p===ME?(ME.name||'Вы'):(p.name||'Друг'),icon:ICON,
   grabbed:wReady()&&WORLD.isGrabbed&&WORLD.isGrabbed()===p.id})}}

function draw(){
 if(!fin(W)||!fin(H)||W<2||H<2){rs();return}
 const sh=shake>0?shake:0;
 g.save();
 g.translate(W/2+(Math.random()-.5)*sh,H/2+(Math.random()-.5)*sh);
 g.scale(ZOOM,ZOOM);g.translate(-W/2,-H/2);
 water();
 try{if(wReady())WORLD.drawSea(g)}catch(e){}
 drawIslands();
 if(lReady()){LOOT.drawTrail(g);LOOT.drawFloating(g)}
 raft();
 if(lReady()){LOOT.drawDeck(g);LOOT.drawHooked(g)}
 effectsUnder();
 drawPlayers();
 try{if(wReady())WORLD.drawTop(g)}catch(e){}
 drawParts();
 effects();
 const v=g.createRadialGradient(W/2,H/2,Math.min(W,H)*.35,W/2,H/2,Math.max(W,H)*.75);
 v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,15,30,.5)');
 g.fillStyle=v;g.fillRect(-W,-H,W*3,H*3);
 let dz=wReady()?WORLD.danger():0;const dR=Math.hypot(ME.x,ME.y);
 if(!ME.eaten&&!ME.dead&&!solid(ME.x,ME.y)&&dR>LOST_WARN)dz=Math.max(dz,Math.min(.85,(dR-LOST_WARN)/600));
 const cf=clamp((ME.cold||0)/100,0,1);if(cf>.5)dz=Math.max(dz,(cf-.5)*1.2);
 if(ME.dead)dz=Math.max(dz,.32+.22*Math.sin(tm*3));
 if(dz>.01){
  const rg=g.createRadialGradient(W/2,H/2,Math.min(W,H)*.3,W/2,H/2,Math.max(W,H)*.72);
  rg.addColorStop(0,'rgba(217,72,60,0)');rg.addColorStop(1,'rgba(217,72,60,'+(dz*.42).toFixed(3)+')');
  g.fillStyle=rg;g.fillRect(-W,-H,W*3,H*3)}
 if(cf>.35){g.fillStyle='rgba(140,205,240,'+((cf-.35)*.22).toFixed(3)+')';g.fillRect(-W,-H,W*3,H*3)}
 g.restore();drawOverlay()}