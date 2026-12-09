/* ============================================================
   RIF · АВАТАР: локальный игрок, гардероб → внешний вид,
   инструмент в руках, синхронизация состояния крюка.
   ============================================================ */
'use strict';

const ME=PLR?PLR.create({id:'me-'+Math.random().toString(36).slice(2,7),name:'Игрок'},true):
 {id:'me',name:'Игрок',x:0,y:0,vx:0,vy:0,hp:100,cold:0,sw:false,f:1,
  hold:{main:null,off:'hook'},tear:null,look:{skin:'#f3cfa6',top:{s:'tee',c:'#d9772b'}},
  trail:[],dead:null,assemble:0};
ME.eaten=false;ME.dead=null;ME.immune=0;ME.assemble=0;

const EQ_KEYS=['hat','top','bottom','shoes','gloves'];

function applyLook(){
 if(!PLR||!INV||!INV.isReady()||!LOOT)return;
 const eq=INV.getEquip(),patch={skin:INV.getSkin()};
 for(const s of EQ_KEYS){const e=eq[s];
  if(e&&LOOT.WEAR[e.k])patch[s]={s:LOOT.WEAR[e.k].s,c:e.c,c2:e.c2||shade(e.c,-.3)};
  else patch[s]={s:'none',c:'#c9a45a'}}
 PLR.setLook(ME,patch,true);
 ME.col=(ME.look.top.s!=='none')?ME.look.top.c:ME.look.skin;dirty=true}

function applyHold(){
 if(!PLR||!INV||!INV.isReady()||!LOOT)return;
 const it=INV.selected(),tool=it?LOOT.toolOf(it.k):null;
 PLR.hold(ME,{main:tool||null,off:'hook'});dirty=true}

function syncHooks(){
 if(!lReady())return;
 for(const p of allP()){
  const it=LOOT.hookedFor(p.id);
  p.hookOut=!!it&&!p.eaten&&!p.dead;
  if(it)p.hookAim=Math.atan2(it.y-p.y,it.x-p.x)}}