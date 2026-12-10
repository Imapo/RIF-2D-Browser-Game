/* ============================================================
   RIF · ГЕЙМПЛЕЙ: разрыв ткани (host-authoritative), крафт,
   плиты: установка СЕКЦИЕЙ/ЯКОРЕМ из инвентаря, разбор киянкой
   (возвращает якорь и доски), выпад копьём, возрождение.
   Молоток НЕ строит: строительство идёт предметом в руках.
   ============================================================ */
'use strict';
/* ---------- разрыв ---------- */
function tearSrcNet(src){
if(src.type==='world')return{type:'world',id:src.id};
if(src.type==='island')return{type:'island',id:src.id,idx:src.idx};
return{type:src.type,i:src.i,slot:src.slot}}
function startTear(it,src,holdKey){
const info=LOOT.tearInfo(it.k);
if(!info){toast('Это нельзя разорвать');sfx('no');return false}
if(tear)cancelTear(true);
tear={item:it,src,hold:!!holdKey,t:0,dur:info.dur,min:info.min,max:info.max,snd:0,
snap:src.type==='world'?it:null};
ME.tear={k:it.k,w:it.w,u:0};
if(NET.on&&!NET.host)NET.send('act',{a:'tear',p:0,from:ME.id,src:tearSrcNet(src),k:it.k});
sfxMe('tearStart',null,1,ME.x,ME.y);
toast('✂️ Рвём: '+NAME[it.k]+(holdKey?' — держи '+keyName(BIND.tear[0]||'KeyG'):''));
return true}
function cancelTear(silent){
if(!tear)return;
const t=tear;tear=null;ME.tear=null;
if(NET.on&&!NET.host)NET.send('act',{a:'tear',p:2,from:ME.id});
if(t.src.type==='world'){if(lReady()&&LOOT.restore)LOOT.restore(t.snap)}
else if(t.src.type==='island')restoreIslandNode(t.src.id,t.src.idx);
else{
const ok=INV.putBack(t.item,t.src);
if(!ok&&(!NET.on||NET.host)&&lReady())LOOT.dropItemNet(t.item,null);
}
if(!silent){toast('Разрыв прерван — вещь цела');sfx('no')}}
function finishTear(){
const t=tear;tear=null;ME.tear=null;
const n=t.min+((Math.random()*(t.max-t.min+1))|0);
sfxMe('tearDone',null,1,ME.x,ME.y);
burstAt(ME.x,ME.y-8,'#d9dde0',16,120,.65);burstAt(ME.x,ME.y-8,'#eef3f7',8,80,.45);
const guest=NET.on&&!NET.host;
if(n>0){
const rem=placePlayer(ME.id,[{k:'cloth',n}]);
const left=rem.length?rem[0].n:0,got=n-left;
if(guest)NET.send('act',{a:'tear',p:1,from:ME.id,n});
else if(left&&lReady())LOOT.dropItemNet({k:'cloth',n:left},null);
toast('✂️ '+NAME[t.item.k]+' → +'+got+' Ткань'+(left?' · '+left+' рядом':''));
fx.push({x:ME.x,y:ME.y-20,t:0,txt:'+'+got+' Ткань'});
}else{
if(guest)NET.send('act',{a:'tear',p:1,from:ME.id,n:0});
toast('✂️ '+NAME[t.item.k]+' уничтожена — ткани не осталось');
fx.push({x:ME.x,y:ME.y-20,t:0,txt:'нет ткани'});
}
ui()}
function hoverWear(){
if(!mouse.has||!lReady())return null;
const it=LOOT.itemAt(mouse.x,mouse.y,26);
if(!it||!LOOT.isWear(it.k))return null;
if(Math.hypot(it.x-ME.x,it.y-ME.y)>TEAR_REACH)return null;
return it}
function hoverIslandWear(){const it=hoverWear();return it&&it.rest?{x:it.x,y:it.y}:null}
function beginTearByG(){
if(!lReady())return;
const hw=hoverWear();
if(hw){const t=LOOT.takeWithId(hw);if(t){startTear(t,{type:'world',id:t.id},true);return}}
const nw=LOOT.nearestWear(ME.x,ME.y,TEAR_REACH);
if(nw){const t=LOOT.takeWithId(nw);if(t){startTear(t,{type:'world',id:t.id},true);return}}
toast('Рядом нет одежды: наведи курсор на вещь в воде, на палубе или на острове');sfx('no')}
/* ---------- крафт ---------- */
function affordAll(cost){for(const k in cost)if(INV.countAll(k)<cost[k])return false;return true}
function planPay(cost){
const plan={bagTake:{},beltTake:{}};
for(const k in cost){
const need=cost[k],inBag=INV.countIn(INV.getSlots(),k),b=Math.min(inBag,need);
if(b>0)plan.bagTake[k]=b;
const rest=need-b;
if(rest>0){if(INV.countBelt(k)<rest)return null;plan.beltTake[k]=rest}}
return plan}
function payLocal(plan){
for(const k in(plan.bagTake||{}))INV.takeIn(INV.getSlots(),k,plan.bagTake[k]);
for(const k in(plan.beltTake||{}))INV.takeBeltRes(k,plan.beltTake[k]);
INV.refresh()}
function hostApply(kind,from,bagTake,beltTake,grantBelt,rid){
const rec=recOf(from);
const take=(arr,tm)=>{if(!tm)return;for(const k in tm){let n=tm[k];
for(let i=0;i<arr.length&&n>0;i++){const s=arr[i];
if(s&&s.k===k&&!s.w){const t=Math.min(s.n,n);s.n-=t;n-=t;if(s.n<=0)arr[i]=null}}}};
take(rec.grid,bagTake);take(rec.belt,beltTake);
if(kind==='hook'){UPG.bumpHook(from);if(from===ME.id){toast('🪝 Крюк улучшен');sfx('up')}}
else{
const r=UPG.recipes.find(x=>x.id===rid);if(!r)return;
const it={k:r.id,n:1,w:r.diver?{c:'#16323f',c2:'#5fd0c8'}:undefined};
const left=placePlayer(from,[it]);
if(left.length&&lReady())LOOT.dropNearPlayer(left[0],pById(from)||ME)}
if(from===ME.id)INV.refresh();
dirty=true;ui()}
function doCraft(rid){
const r=UPG.recipes.find(x=>x.id===rid);if(!r)return;
if(!affordAll(r.cost)){toast('Не хватает ресурсов: '+r.n);sfx('no');return}
const plan=planPay(r.cost);if(!plan){sfx('no');return}
const grantBelt=r.tool?INV.beltFree()>=0:(INV.bagFree()<0&&INV.beltFree()>=0);
if(NET.on&&!NET.host){
NET.send('act',{a:'craft',r:rid,from:ME.id,bagTake:plan.bagTake,beltTake:plan.beltTake,grantBelt});
payLocal(plan);
}else hostApply('craft',ME.id,plan.bagTake,plan.beltTake,grantBelt,rid);
toast('🛠 Создано: '+r.n+(grantBelt?' — в поясе':''));sfxMe('up',null,1,ME.x,ME.y);ui()}
function doHook(){
const lv=myLv();if(lv.hook>=3)return;
const cost=UPG.hookCost[lv.hook];
if(!affordAll(cost)){toast('Не хватает ресурсов на крюк');sfx('no');return}
const plan=planPay(cost);if(!plan){sfx('no');return}
if(NET.on&&!NET.host){
NET.send('act',{a:'buy',k:'hook',from:ME.id,bagTake:plan.bagTake,beltTake:plan.beltTake});
payLocal(plan);
}else hostApply('hook',ME.id,plan.bagTake,plan.beltTake,false,null);
ui()}
function giveItem(to,it,src){
if(!it)return;const p=pById(to);
if(!p){toast('Друг уже ушёл');return}
if(p.eaten||p.dead){toast('Друг сейчас не может принять вещь');sfx('no');return}
if(Math.hypot(ME.x-p.x,ME.y-p.y)>170){toast('Подойди ближе к другу');sfx('no');return}
if(NET.on&&!NET.host)NET.send('act',{a:'igive',from:ME.id,src:src||null,to,k:it.k,n:it.n||1,w:it.w||null});
else{const left=placePlayer(to,[it]);
if(!left.length){toast('🤝 Передано: '+(NAME[it.k]||it.k));sfx('up')}ui()}}
/* ---------- плот: установка предметом, разбор киянкой ---------- */
function takeItemFrom(from,k,n){
if(from===ME.id){
if(INV.countAll(k)<n)return false;
INV.takeAll(k,n);INV.refresh();return true}
const rec=recOf(from);let need=n;
for(const arr of[rec.belt,rec.grid])
for(let i=0;i<arr.length&&need>0;i++){const s=arr[i];
if(s&&s.k===k&&!s.w){const t=Math.min(s.n,need);s.n-=t;need-=t;if(s.n<=0)arr[i]=null}}
dirty=true;return need===0}
function placeKitTile(tx,ty,from){
const k=tx+','+ty,mine=from===ME.id;
if(Math.abs(tx)>30||Math.abs(ty)>30||S.tiles.has(k))return false;
if(!isAdj(tx,ty)){if(mine){toast('Секция должна примыкать к плоту');sfx('no')}return false}
if(mine&&!inReach(tx,ty))return false;
if(!takeItemFrom(from,'raft_kit',1)){if(mine){toast('Нет секции плота в инвентаре');sfx('no')}return false}
S.tiles.add(k);
sfxAt('build',null,1,tx*TS,ty*TS,'world',NET.on);splashLocal(tx*TS,ty*TS);
burstAt(tx*TS,ty*TS,'#c18d58',8,80,.5);
if(canNoise())WORLD.noise(tx*TS,ty*TS,.22);
if(mine)toast('🪵 Секция установлена');
dirty=true;ui();return true}
function placeAnchorTile(tx,ty,from){
const k=tx+','+ty,mine=from===ME.id;
if(Math.abs(tx)>30||Math.abs(ty)>30||S.tiles.has(k))return false;
if(!isAdj(tx,ty)){if(mine){toast('Якорь должен примыкать к плоту');sfx('no')}return false}
if(mine&&!inReach(tx,ty))return false;
if(!takeItemFrom(from,'anchor',1)){if(mine){toast('Нет якоря в инвентаре');sfx('no')}return false}
S.tiles.add(k);
if(window.RaftAnchor)RaftAnchor.addCell(k);
sfxAt('anchorMount',null,1,tx*TS,ty*TS,'world',NET.on);splashLocal(tx*TS,ty*TS);
burstAt(tx*TS,ty*TS,'#c9b79a',10,70,.45);
if(canNoise())WORLD.noise(tx*TS,ty*TS,.22);
if(mine)toast('⚓ Якорь установлен — опускай кнопкой ▼');
dirty=true;ui();return true}
function breakTile(tx,ty,from){
const k=tx+','+ty,mine=from===ME.id,p=pById(from)||ME;
if(!S.tiles.has(k)||S.tiles.size<=1){if(mine){toast('Последнюю плиту не разобрать');sfx('no')}return false}
const hadAnchor=!!(window.RaftAnchor&&RaftAnchor.hasCell(k));
if(hadAnchor)RaftAnchor.removeCell(k);
S.tiles.delete(k);
const gains=[];
if(hadAnchor)gains.push({k:'anchor',n:1});
const n=1+(Math.random()*3|0);
gains.push({k:'wood',n});
const left=placePlayer(from,gains);
const gotWood=n-left.filter(l=>l.k==='wood').reduce((s,l)=>s+l.n,0);
if(left.length&&lReady())for(const l of left)LOOT.dropNearPlayer(l,p);
sfxAt('break',null,1,tx*TS,ty*TS,'world',NET.on);
burstAt(tx*TS,ty*TS,'#c18d58',18,140,.7);burstAt(tx*TS,ty*TS,'#7a4c25',10,95,.55);
shake=Math.max(shake,6);
if(mine)toast('🔨 Разобрано: +'+gotWood+' досок'+(hadAnchor?' · якорь возвращён':'')+
(left.length?' · часть рядом':''));
dirty=true;ui();return true}
function tileAction(tx,ty,m,from){
 if(m==='del')return breakTile(tx,ty,from);
 if(m==='kit')return placeKitTile(tx,ty,from);
 if(m==='anchor')return !!(window.RaftAnchor&&RaftAnchor.tileAction('anchor',tx,ty,from));
 if(m==='aup'||m==='adown')return !!(window.RaftAnchor&&RaftAnchor.tileAction(m,tx,ty,from));
 return false;
}
function hammerSwing(tx,ty){
if(PLR)PLR.act(ME,'chop',Math.atan2(ty*TS-ME.y,tx*TS-ME.x));
sfxMe('hammer',null,1,ME.x,ME.y);shake=Math.max(shake,2.6);
const cx=tx*TS+(Math.random()-.5)*18,cy=ty*TS+(Math.random()-.5)*18;
burstAt(cx,cy,'#c18d58',6,95,.42);burstAt(cx,cy,'#e8d2b4',3,60,.3);
fx.push({x:cx,y:cy,t:0,ring:1})}
function hoverTile(){
if(!mouse.has)return null;
const sel=INV&&INV.isReady&&INV.selected?INV.selected():null;
const pk=sel&&(sel.k==='raft_kit'||sel.k==='anchor')?sel.k:null;
const w=s2w(mouse.x,mouse.y),tx=Math.round(w.x/TS),ty=Math.round(w.y/TS),k=tx+','+ty;
if(!inReach(tx,ty))return null;
if(pk){
if(S.tiles.has(k)||!isAdj(tx,ty))return null;
return{tx,ty,k,ex:false,place:pk,ok:true}}
if(holdsTool(ME.id,'hammer')&&!tear&&!ME.eaten&&!ME.dead){
if(!S.tiles.has(k)||S.tiles.size<=1)return null;
return{tx,ty,k,ex:true,ok:true}}
return null}
/* ---------- копьё ---------- */
function startThrust(ang){
if(!holdsTool(ME.id,'spear')){toast('Копьё должно быть в выбранном слоте пояса');sfx('no');return}
if(ME.act&&ME.act.kind==='thrust')return;
PLR.act(ME,'thrust',ang);sfxMe('swing',null,1,ME.x,ME.y);
if(ME.sw)burstAt(ME.x,ME.y+6,'#dff2fb',5,70,.3)}
function spearImpact(){
const tip=PLR.spearTip(ME,tm);
let hit=false;
if(wReady()){
if(NET.on&&!NET.host)NET.send('act',{a:'strike',from:ME.id,x:Math.round(tip.x),y:Math.round(tip.y)});
else hit=WORLD.strikeFrom(ME.id,tip.x,tip.y)}
if(hit){shake=Math.max(shake,5);
burstAt(tip.x,tip.y,'#8a3a52',12,150,.55);burstAt(tip.x,tip.y,'#ffd9d3',5,90,.35);
fx.push({x:tip.x,y:tip.y,t:0,ring:1})}
else{sfxMe('spearmiss',null,1,tip.x,tip.y);
burstAt(tip.x,tip.y,ME.sw?'#dff2fb':'#eaf7ff',5,70,.3)}}
/* ---------- возрождение ---------- */
function respawnPlayer(p){
if(!p)return;
p.dead=null;p.eaten=false;p.hp=55;p.cold=0;p.immune=6;p.vx=p.vy=0;p.sw=false;p.act=null;p.tear=null;
const k=[...S.tiles][0];
if(k){const[a,b]=k.split(',').map(Number);p.x=a*TS;p.y=b*TS}else{p.x=0;p.y=0}
p.assemble=.9;
spawnParts(p.x,p.y,p.col||'#ffd28a',36,true);
sfxMe('born',null,1,p.x,p.y);
if(p.id===ME.id){setAlert('');toast('🫧 Ты собрался заново на плоту');applyLook();applyHold()}
dirty=true;ui()}