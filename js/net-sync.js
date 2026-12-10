/* ============================================================
   RIF · СЕТЬ И ЦИКЛ: пакеты состояния/зеркала, шаги, всплески
   гребков, окружение игрока (env) и главный update.
   ============================================================ */
'use strict';

function packSt(){return{tr:Math.round(travel),w:wReady()?WORLD.netState():null}}
function unpackSt(d){
 if(!d)return;
 if(fin(d.tr)){const df=d.tr-travel;
  if(Math.abs(df)>400){travel=d.tr;travelBias=0}else travelBias=df}
 if(d.w&&wReady()){
  const k=d.w.k;
  if(Array.isArray(k)&&(!fin(k[0])||!fin(k[1])||!fin(k[6])||!fin(k[7])))d.w.k=null;
  WORLD.applyState(d.w)}}

function packSy(){return{tiles:[...S.tiles],got:S.got,
 invs:RNET?RNET.INVS:{},belts:RNET?RNET.BELTS:{},worns:RNET?RNET.WORNS:{},
 lvs:UPG.getAll(),tr:Math.round(travel),nx:Math.round(nextIsl),an:S.anchored?1:0,
 isl:islands.map(i=>[i.id,Math.round(i.wx),Math.round(i.y),i.seed,i.taken|0])}}
function unpackSy(d){
 if(!d||!Array.isArray(d.tiles))return;
 INV.setSlots((d.invs&&d.invs[ME.id])||INV.newArr());
 INV.setBelt((d.belts&&d.belts[ME.id])||[]);
 INV.setEquip((d.worns&&d.worns[ME.id])||{});
 UPG.setLevels((d.lvs&&d.lvs[ME.id])||UPG.newLevels());
 applyLook();applyHold();
 S.tiles=new Set(d.tiles);S.got=d.got|0;S.anchored=!!d.an;
 if(fin(d.tr)){const df=d.tr-travel;
  if(Math.abs(df)>400){travel=d.tr;travelBias=0}else travelBias=df}
 if(fin(d.nx))nextIsl=d.nx;
 if(Array.isArray(d.isl)){
  const map=new Map(islands.map(i=>[i.id,i]));
  islands=d.isl.map(v=>{
   const ex=map.get(v[0]),i=ex||makeIsland(v[0],v[1],v[2],v[3],v[4]|0);
   i.wx=v[1];i.y=v[2];i.x=i.wx-travel;i.taken=v[4]|0;return i});
  islSeq=Math.max(islSeq,...islands.map(i=>i.id+1),1)}
 ui()}

function onEv(d){
 const x=+d.x||0,y=+d.y||0,mine=d.who===ME.id;
 if(d.got){
  if(mine)toast(NAME[d.k]+': '+(Object.keys(d.got).map(k=>'+'+d.got[k]+' '+(NAME[k]||k)).join(', ')||'пусто'));
  fx.push({x,y,t:0,txt:(mine?'':(d.nm||'Друг')+' · ')+(NAME[d.k]||d.k)});
 }else{
  const q=d.n||1;
  if(mine)toast('+'+q+' '+(NAME[d.k]||d.k));
  fx.push({x,y,t:0,txt:'+'+q+' '+(NAME[d.k]||d.k)+(mine?'':' · '+(d.nm||'Друг'))})}}

function cleanSlots(arr){
 const a=INV.newArr();if(!Array.isArray(arr))return a;
 for(let i=0;i<arr.length&&i<a.length;i++){const s=arr[i];
  if(s&&typeof s.k==='string')a[i]={k:s.k,n:clamp(s.n|0||1,1,99),w:s.w&&s.w.c?{c:s.w.c,c2:s.w.c2}:undefined}}
 return a}

function emitStep(side,onRaft,isl,spd,bare,fins){
 const quiet=spd<52,m=(quiet?.55:1)*stepGain;
 const bio=onRaft?'wood':(isl?(isl.bio==='rock'?'rock':isl.bio==='trash'?'trash':'sand'):'sand');
 sfxMe(fins?'squelch':(bare?'slap':'step'),bio,m,ME.x,ME.y);
 if(canNoise())WORLD.noise(ME.x,ME.y,(onRaft?.085:.045)*(quiet?.35:1)*(fins?1.25:1));
 parts.push({x:ME.x+side*3.5,y:ME.y+10,vx:(Math.random()-.5)*10,vy:-6-Math.random()*8,g:28,
  life:.4,max:.4,col:fins?'#bfe6f5':(bare?'#e8d2b4':(onRaft?'#3a2412':'#7a6644')),sz:fins?1.6:1.2})}

/* всплеск под вход руки в воду: координаты вычисляются из траектории
   swimHand(u=0) с учётом масштаба тела, clip-сдвига и bobbing'а */
function emitStroke(side, spd) {
  const f = (ME.f < 0) ? -1 : 1;
  const S = 1.1;
  const bob = Math.sin(tm * 3.1) * 1.6 + Math.sin(tm * 5.7) * 0.4 + Math.sin(tm * 1.3) * 0.7;
  // swimHand(u=0, side): локальные координаты кисти при входе в воду
  //   x = side * 18  (далеко впереди)
  //   y = -4         (у поверхности)
  // Трансформация в мировые: scale(f*S, S), translate(0, 10.5), + bob
  const hx = ME.x + side * 18 * f * S;
  const hy = ME.y + (-4 + 10.5 + bob) * S;
  
  const q = clamp(0.45 + spd / 160, 0.4, 1);
  sfxMe('stroke', null, q, hx, hy);
  burstAt(hx, hy, '#bfeeff', 5, 70, 0.42);
  fx.push({x: hx, y: hy, t: 0, ring: 1});
}

const env={keys:envKeys,joy:()=>joy,ptr:()=>null,view:()=>({W,H,ZOOM}),cam,raftAt,islandAt,
 swimMul:()=>1,airMax:()=>100,LOST_WARN,LOST_HURT,setAlert,toast,sfx,splash,raftSpeed,
 sfxMe:(n,k,q,x,y)=>sfxMe(n,k,q,x,y),
 burst:(x,y,c,n,sp,life)=>burstAt(x,y,c,n,sp,life),
 respawn:p=>respawnPlayer(p),
 krakenHolds:p=>!!(p&&wReady()&&WORLD.holds&&WORLD.holds(p.id)),
 /* определить фазу кальмара для локального игрока */
 krakenPhase:()=>{
  if(!wReady()||!WORLD.krakenPhase)return null;
  return WORLD.krakenPhase();
 },
 onDeath:p=>{
  if(!p||p.id!==ME.id)return false;
  if(NET.on&&!NET.host)return false;
  return !!(wReady()&&WORLD.playerDied&&WORLD.playerDied(p.id))}};

/* панические звуки при захвате кальмаром:
   - фаза grab: случайные крики каждые 1-3 секунды (через funnyCall)
   - фаза maw: каждый укус прерывает текущий крик и запускает новый */
let panicTimer=null;
let panicPhase=null;
let lastPanicHp=null;

function schedulePanicGrab(){
 if(panicPhase!=='grab')return;
 const delay=1000+Math.random()*2000;
 panicTimer=setTimeout(()=>{
  const held=env.krakenHolds&&env.krakenHolds(ME);
  const phase=env.krakenPhase?env.krakenPhase():null;
  if(held&&!ME.dead&&!ME.eaten&&phase==='grab'){
   funnyCall();
   schedulePanicGrab();
  }else{
   panicTimer=null;
  }
 },delay);
}

function startPanicGrab(){
 if(panicTimer)return;
 panicPhase='grab';
 funnyCall();
 schedulePanicGrab();
}

function stopPanic(){
 if(panicTimer){
  clearTimeout(panicTimer);
  panicTimer=null;
 }
 panicPhase=null;
 lastPanicHp=null;
}

function update(dt){
 playAcc+=dt*1000;
 const rs=raftSpeed();
 travel+=rs*dt;
 if(travelBias){const c=clamp(travelBias,-3.5*dt,3.5*dt);travel+=c;travelBias-=c}
 genIslands();
 for(const p of allP()){
  if((p.immune||0)>0&&!p.dead)p.immune=Math.max(0,p.immune-dt);
  if(p.eaten)p.vx=p.vy=0;
  if(p!==ME&&p.dead&&PLR.tickDeath&&!NET.host)PLR.tickDeath(p,dt,null)}

 if((!NET.on||NET.host)&&wReady()&&WORLD.dropDead)WORLD.dropDead();

 /* панические звуки при захвате кальмаром */
 const isHeld=env.krakenHolds&&env.krakenHolds(ME);
 const phase=env.krakenPhase?env.krakenPhase():null;
 
 if(isHeld&&!ME.dead&&!ME.eaten){
  if(phase==='grab'&&panicPhase!=='grab'){
   // Перешли в фазу захвата — запускаем таймер
   if(panicTimer){clearTimeout(panicTimer);panicTimer=null}
   startPanicGrab();
   lastPanicHp=ME.hp;
  }else if(phase==='maw'){
   // Фаза укусов — каждый укус прерывает предыдущий крик и запускает новый
   if(panicPhase!=='maw'){
    if(panicTimer){clearTimeout(panicTimer);panicTimer=null}
    panicPhase='maw';
    lastPanicHp=ME.hp;
   }
   
   // Проверяем укус по уменьшению HP
   if(lastPanicHp!==null&&ME.hp<lastPanicHp){
    // Мгновенно прерываем текущий звук и запускаем новый
    funnyCall();
   }
   lastPanicHp=ME.hp;
  }
  
  if(!ME._panicStarted){
   ME._panicStarted=true;
  }
 }else{
  // Не схвачен или мёртв — останавливаем всё
  if(ME._panicStarted){
   ME._panicStarted=false;
   stopPanic();
  }
  lastPanicHp=null;
 }

 if(ME.eaten){
  if(tear)cancelTear(true);hold=null;
  if(RNET)RNET.tick(dt);
  if(lReady()){
   if(!NET.on||NET.host)LOOT.simTick(dt,rs,travel);else LOOT.guestTick(dt,travel);
   LOOT.trailTick(dt,rs)}
  if(wReady())WORLD.tick(dt);
  partsTick(dt);
  for(let i=fx.length-1;i>=0;i--){fx[i].t+=dt;if(fx[i].t>1.2)fx.splice(i,1)}
  shake=Math.max(0,shake-dt*28);
  const kw=(wReady()&&WORLD.krakenPos)?WORLD.krakenPos():null;
  cam.x+=((kw?kw.x:ME.x)-cam.x)*Math.min(1,dt*2.2);
  cam.y+=((kw?kw.y:ME.y)-cam.y)*Math.min(1,dt*2.2);
  document.getElementById('hpb').style.width='0%';
  return}

 const res=PLR?PLR.update(ME,dt,env):{spd:0,foot:0,stroke:0};
 if(!fin(ME.x)||!fin(ME.y)){ME.x=ME.y=ME.vx=ME.vy=0}

 if(ME.dead){
  if(tear)cancelTear(true);hold=null;keys={};joy=null;
  syncHooks();
  shake=Math.max(0,shake-dt*28);
  cam.x+=(ME.x-cam.x)*Math.min(1,dt*3);cam.y+=(ME.y-cam.y)*Math.min(1,dt*3);
  if(RNET)RNET.tick(dt);
  if(lReady()){
   if(!NET.on||NET.host)LOOT.simTick(dt,rs,travel);else LOOT.guestTick(dt,travel);
   LOOT.trailTick(dt,rs)}
  if(wReady())WORLD.tick(dt);
  partsTick(dt);
  for(let i=fx.length-1;i>=0;i--){fx[i].t+=dt;if(fx[i].t>1.2)fx.splice(i,1)}
  document.getElementById('hpb').style.width='0%';
  return}

 if(res.foot&&!tear)emitStep(res.foot,res.onRaft,res.isl,res.spd,res.bare,res.fins);
 if(res.stroke&&!tear)emitStroke(res.stroke,res.spd);

 if(tear){
  const moving=Math.hypot(ME.vx,ME.vy)>26;
  const ok=(!tear.hold||down('tear'))&&!moving&&ME.hp>0;
  if(!ok)cancelTear();
  else{
   tear.t+=dt;tear.snd-=dt;
   if(tear.snd<=0){tear.snd=.13;sfxMe('tear',null,1,ME.x,ME.y)}
   const u=clamp(tear.t/tear.dur,0,1);
   ME.tear={k:tear.item.k,w:tear.item.w,u};
   if(Math.random()<dt*(14+u*22)){
    const a=Math.random()*TAU,sp=20+Math.random()*45;
    parts.push({x:ME.x+(Math.random()-.5)*10,y:ME.y-6,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-14,g:70,
     life:.5+Math.random()*.4,max:.9,col:Math.random()<.5?'#d9dde0':'#eef3f7',sz:1+Math.random()*1.4})}
   if(tear.t>=tear.dur)finishTear()}}
 else if(ME.tear)ME.tear=null;

 if(ME.act&&ME.act.kind==='thrust'){
  const u=ME.act.t/ME.act.dur;
  if(PLR&&u>.18&&u<.62){
   const tp=PLR.spearTip(ME,tm);
   if(Math.random()<dt*44)parts.push({x:tp.x,y:tp.y,vx:(Math.random()-.5)*22,vy:(Math.random()-.5)*22,
    g:0,life:.2,max:.2,col:ME.sw?'#dff2fb':'#eaf7ff',sz:1.1})}
  if(!ME.act.done&&u>=.46){ME.act.done=true;spearImpact()}}

 if(hold){
  const ok=mouseDown&&holdsTool(ME.id,'hammer')&&S.tiles.has(hold.k)&&S.tiles.size>1&&
   inReach(hold.tx,hold.ty)&&!tear;
  if(!ok)hold=null;
  else{
   hold.t+=dt;hold.next-=dt;
   if(hold.next<=0){hold.next=SWING_EVERY;hammerSwing(hold.tx,hold.ty)}
   if(hold.t>=HOLD_DEL){const h=hold;hold=null;
    if(NET.on&&!NET.host)NET.send('act',{a:'tile',tx:h.tx,ty:h.ty,mode:'del',from:ME.id});
    else breakTile(h.tx,h.ty,ME.id)}}}

 syncHooks();
 /* шипение воды при плавании приглушено: основную озвучку несут всплески гребков */
 audioTick(res.sw?Math.min(1,res.spd/85)*.4:0);
 shake=Math.max(0,shake-dt*28);
 cam.x+=(ME.x-cam.x)*Math.min(1,dt*5);cam.y+=(ME.y-cam.y)*Math.min(1,dt*5);
 if(!fin(cam.x)||!fin(cam.y)){cam.x=ME.x;cam.y=ME.y}
 if(RNET)RNET.tick(dt);
 if(lReady()){
  if(!NET.on||NET.host)LOOT.simTick(dt,rs,travel);else LOOT.guestTick(dt,travel);
  LOOT.trailTick(dt,rs)}
 if(wReady())WORLD.tick(dt);
 partsTick(dt);
 for(let i=fx.length-1;i>=0;i--){fx[i].t+=dt;if(fx[i].t>1.2)fx.splice(i,1)}
 document.getElementById('hpb').style.width=Math.max(0,ME.hp)+'%';
 const warm=100-clamp(ME.cold||0,0,100),cb=document.getElementById('coldb');
 cb.style.width=warm+'%';
 cb.style.background=warm>50?'linear-gradient(90deg,#4aa8e8,#8fd0ff)':
  (warm>25?'linear-gradient(90deg,#c98a2a,#e8b13a)':'linear-gradient(90deg,#b3382c,#ff8a7a)')}