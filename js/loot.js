/* ============================================================
   RIF — ЛУТ: ЕДИНАЯ система для воды, плота и островов.
   window.RaftLoot
   • simTick(dt, rs, travel, dY): rs может быть отрицательным
     (задний ход), dY — поперечный сдвиг мира за кадр. Вода и
     острова едут, палуба стоит; островной лут держится за остров.
   ============================================================ */
(function(){
'use strict';
const TAU=Math.PI*2;
const NAME={wood:'Доска',plastic:'Пластик',leaf:'Пальм. лист',rope:'Верёвка',scrap:'Металлолом',cloth:'Ткань',can:'Банка',glass:'Стекло',net:'Сеть',circuit:'Плата',barrel:'Бочка',crate:'Ящик',chest:'Сундук'};
const ALLW={wood:26,plastic:20,leaf:14,rope:12,scrap:12,can:10,glass:8,cloth:8,net:6,circuit:5,barrel:5,crate:4,chest:2};
const CONT={barrel:[2,4],crate:[3,6],chest:[5,8]};
const WEAR={
  w_hat_cap:{n:'Бейсболка',slot:'hat',s:'cap',w:3},
  w_hat_beanie:{n:'Шапка',slot:'hat',s:'beanie',w:3},
  w_hat_straw:{n:'Соломенная шляпа',slot:'hat',s:'straw',w:3},
  w_hat_pirate:{n:'Треуголка',slot:'hat',s:'pirate',w:1.4},
  w_hat_captain:{n:'Капитанская фуражка',slot:'hat',s:'captain',w:1.4},
  w_hat_diver:{n:'Шлем аквалангиста',slot:'hat',s:'divermask',w:0,diver:1},
  w_top_tee:{n:'Футболка',slot:'top',s:'tee',w:3},
  w_top_long:{n:'Лонгслив',slot:'top',s:'long',w:2.4},
  w_top_jacket:{n:'Куртка',slot:'top',s:'jacket',w:2.4},
  w_top_hoodie:{n:'Худи',slot:'top',s:'hoodie',w:2},
  w_top_vest:{n:'Жилет',slot:'top',s:'vest',w:2},
  w_top_diver:{n:'Куртка аквалангиста',slot:'top',s:'divertop',w:0,diver:1},
  w_bot_pants:{n:'Брюки',slot:'bottom',s:'pants',w:3},
  w_bot_shorts:{n:'Шорты',slot:'bottom',s:'shorts',w:2.6},
  w_bot_rolled:{n:'Подвёрнутые брюки',slot:'bottom',s:'rolled',w:2},
  w_bot_diver:{n:'Штаны аквалангиста',slot:'bottom',s:'diverpants',w:0,diver:1},
  w_shoes_boots:{n:'Сапоги',slot:'shoes',s:'boots',w:3},
  w_shoes_sneakers:{n:'Ботинки',slot:'shoes',s:'sneakers',w:3},
  w_shoes_sandals:{n:'Сандалии',slot:'shoes',s:'sandals',w:2},
  w_shoes_fins:{n:'Ласты',slot:'shoes',s:'fins',w:0,diver:1},
  w_gloves_work:{n:'Рабочие перчатки',slot:'gloves',s:'work',w:2.6},
  w_gloves_mittens:{n:'Варежки',slot:'gloves',s:'mittens',w:1.8},
  w_gloves_fingerless:{n:'Митенки',slot:'gloves',s:'fingerless',w:1.8},
  w_gloves_diver:{n:'Перчатки аквалангиста',slot:'gloves',s:'divergloves',w:0,diver:1}
};
const TOOL={
  t_spear:{n:'Примитивное копьё',tool:'spear'},
  t_hammer:{n:'Деревянная киянка',tool:'hammer'},
  t_oar:{n:'Весло',tool:'oar'}
};
const CUSTOM={};
for(const k in WEAR){NAME[k]=WEAR[k].n;ALLW[k]=WEAR[k].w}
for(const k in TOOL)NAME[k]=TOOL[k].n;

const TEAR_TIME={cap:1.2,beanie:1.3,straw:1.5,pirate:1.6,captain:1.4,
  tee:2,long:2.4,jacket:3,hoodie:3,vest:2.2,pants:2.6,shorts:1.6,rolled:2.4,
  boots:1.6,sneakers:1.5,sandals:1.1,work:1.1,mittens:1.3,fingerless:1};
function tearInfo(k){
  const w=WEAR[k];if(!w)return null;
  if(w.diver)return{dur:5,min:0,max:0,note:'Резина и неопрен — ткани не будет'};
  if(w.slot==='shoes')return{dur:TEAR_TIME[w.s]||1.5,min:0,max:0,note:'Обувь ткани не даёт'};
  if(w.slot==='gloves')return{dur:TEAR_TIME[w.s]||1.1,min:1,max:1,note:'Максимум 1 ткань'};
  if(w.slot==='hat')return{dur:TEAR_TIME[w.s]||1.4,min:1,max:2,note:'1–2 ткани'};
  if(w.slot==='top')return{dur:TEAR_TIME[w.s]||2.4,min:1,max:3,note:'1–3 ткани'};
  if(w.slot==='bottom')return{dur:TEAR_TIME[w.s]||2.2,min:1,max:3,note:'1–3 ткани'};
  return{dur:2,min:1,max:2,note:'1–2 ткани'};
}
const CLOTH_COLORS=['#d9772b','#c0392b','#3b82c4','#2f8f5b','#e8c24a','#7a4fa0','#e9e6df','#2b2f36','#3b4a63','#8a6a3a','#2fa8e0','#5fd0c8'];
const LOOT_AHEAD=380,LOOT_BACK=340,LOOT_INTERP=.12,ISL_ID_BASE=1000000;
let D=null,ready=false,items=[],IID=0,spawnT=1.2,lootTrail=[];
let hookLock=false,hookLockT=0,clockOffL=null;
const removedRecent=new Map();

const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const meId=()=>{if(D.meId)return D.meId();const m=D.me();return m?m.id:'me'};
const isWear=k=>!!WEAR[k],isTool=k=>!!TOOL[k],isUnique=k=>isWear(k)||isTool(k);
const islandById=id=>(typeof islands!=='undefined'&&Array.isArray(islands))?islands.find(i=>i&&i.id===id)||null:null;

function shadeHex(hex,k){
  const n=parseInt(hex.slice(1),16);let r=n>>16&255,g=n>>8&255,b=n&255;
  if(k>=0){r+=(255-r)*k;g+=(255-g)*k;b+=(255-b)*k}else{r*=1+k;g*=1+k;b*=1+k}
  const f=v=>clamp(v|0,0,255).toString(16).padStart(2,'0');return '#'+f(r)+f(g)+f(b);
}
function rollWear(k){
  if(WEAR[k]&&WEAR[k].diver)return{c:'#16323f',c2:'#5fd0c8'};
  const c=CLOTH_COLORS[(Math.random()*CLOTH_COLORS.length)|0];return{c,c2:shadeHex(c,-.3)};
}
function rollWearSeeded(k,seed){
  if(WEAR[k]&&WEAR[k].diver)return{c:'#16323f',c2:'#5fd0c8'};
  const c=CLOTH_COLORS[Math.floor(hs(seed,7.31)*CLOTH_COLORS.length)%CLOTH_COLORS.length];
  return{c,c2:shadeHex(c,-.3)};
}
const wearEnc=w=>w?(w.c||'').replace('#','')+':'+(w.c2||'').replace('#',''):'';
function wearDec(s){
  if(!s)return undefined;const a=String(s).split(':');if(!a[0])return undefined;
  return{c:'#'+a[0],c2:a[1]?'#'+a[1]:undefined};
}

function drawTool(c,k,r){
  c.save();c.lineJoin='round';c.lineCap='round';
  if(k==='t_spear'){
    c.rotate(-.5);
    const sg=c.createLinearGradient(-r*1.15,0,r*.75,0);
    sg.addColorStop(0,'#6b4a26');sg.addColorStop(.5,'#a9793f');sg.addColorStop(1,'#8a6132');
    c.strokeStyle=sg;c.lineWidth=r*.22;
    c.beginPath();c.moveTo(-r*1.15,r*.5);c.lineTo(r*.75,-r*.5);c.stroke();
    c.strokeStyle='#5a3d1f';c.lineWidth=r*.26;
    c.beginPath();c.moveTo(-r*.35,r*.06);c.lineTo(-r*.1,-r*.08);c.stroke();
    c.fillStyle='#cfd8de';
    c.beginPath();c.moveTo(r*.72,-r*.52);c.lineTo(r*1.32,-r*.95);c.lineTo(r*1.02,-r*.24);c.closePath();c.fill();
    c.strokeStyle='rgba(30,40,48,.65)';c.lineWidth=1;c.stroke();
    c.fillStyle='#c0392b';
    c.beginPath();c.moveTo(-r*1.15,r*.5);c.quadraticCurveTo(-r*1.4,r*.8,-r*1.5,r*.55);
    c.quadraticCurveTo(-r*1.3,r*.45,-r*1.15,r*.5);c.fill();
  }else if(k==='t_hammer'){
    c.rotate(-.42);
    const hg=c.createLinearGradient(-r*1.15,0,r*.5,0);
    hg.addColorStop(0,'#6b4a26');hg.addColorStop(.55,'#a9793f');hg.addColorStop(1,'#8a6132');
    c.strokeStyle=hg;c.lineWidth=r*.22;
    c.beginPath();c.moveTo(-r*1.15,r*.42);c.lineTo(r*.5,-r*.18);c.stroke();
    c.strokeStyle='#4a3218';c.lineWidth=r*.26;
    c.beginPath();c.moveTo(-r*1.15,r*.42);c.lineTo(-r*.72,r*.27);c.stroke();
    c.strokeStyle='rgba(255,228,186,.3)';c.lineWidth=r*.06;
    c.beginPath();c.moveTo(-r*1.0,r*.3);c.lineTo(r*.4,-r*.26);c.stroke();
    c.save();c.translate(r*.66,-r*.24);c.rotate(.32);
    const mg=c.createLinearGradient(-r*.36,0,r*.36,0);
    mg.addColorStop(0,'#6d4720');mg.addColorStop(.3,'#c08b4a');
    mg.addColorStop(.6,'#a9743a');mg.addColorStop(1,'#5f3d1c');
    c.fillStyle=mg;c.beginPath();c.roundRect(-r*.36,-r*.72,r*.72,r*1.44,r*.18);c.fill();
    c.strokeStyle='rgba(46,28,10,.8)';c.lineWidth=1;c.stroke();
    for(const s of[-1,1]){
      c.fillStyle='#9a6c34';c.beginPath();c.ellipse(0,s*r*.67,r*.32,r*.13,0,0,TAU);c.fill();
      c.strokeStyle='rgba(58,34,12,.6)';c.lineWidth=.7;
      c.beginPath();c.ellipse(0,s*r*.67,r*.19,r*.075,0,0,TAU);c.stroke();
    }
    c.strokeStyle='rgba(52,32,12,.5)';c.lineWidth=r*.09;
    for(const y of[-r*.42,r*.42]){c.beginPath();c.moveTo(-r*.33,y);c.lineTo(r*.33,y);c.stroke()}
    c.strokeStyle='rgba(70,44,18,.28)';c.lineWidth=r*.045;
    for(const x of[-r*.15,0,r*.15]){c.beginPath();c.moveTo(x,-r*.5);c.lineTo(x,r*.5);c.stroke()}
    c.restore();
  }else{
    c.rotate(-.45);
    const ug=c.createLinearGradient(-r,0,r*.6,0);
    ug.addColorStop(0,'#6b4a26');ug.addColorStop(.55,'#a9793f');ug.addColorStop(1,'#8a6132');
    c.strokeStyle=ug;c.lineWidth=r*.22;
    c.beginPath();c.moveTo(-r*1.05,r*.34);c.lineTo(r*.5,-r*.2);c.stroke();
    c.fillStyle='#9a6c34';c.beginPath();c.roundRect(r*.34,-r*.62,r*.7,r*.84,r*.18);c.fill();
    c.strokeStyle='rgba(46,28,10,.8)';c.lineWidth=1;c.stroke();
  }
  c.restore();
}

function drawWear(c,k,r,col){
  const st=WEAR[k].s,dark=shadeHex(col,-.3),light=shadeHex(col,.28);
  c.save();c.lineJoin='round';c.lineWidth=1;
  if(WEAR[k].diver){
    const base='#16323f',acc='#5fd0c8';
    if(st==='divermask'){
      c.fillStyle='#0e2530';c.beginPath();c.roundRect(-r*.95,-r*.72,r*1.9,r*1.4,r*.4);c.fill();
      c.fillStyle='rgba(150,225,245,.85)';c.beginPath();c.roundRect(-r*.7,-r*.5,r*1.4,r*.8,r*.26);c.fill();
      c.fillStyle='rgba(255,255,255,.55)';c.beginPath();c.ellipse(-r*.3,-r*.24,r*.24,r*.14,-.4,0,TAU);c.fill();
      c.strokeStyle=acc;c.lineWidth=r*.15;
      c.beginPath();c.moveTo(-r*.95,-r*.1);c.lineTo(-r*1.3,-r*.24);c.moveTo(r*.95,-r*.1);c.lineTo(r*1.3,-r*.24);c.stroke();
      c.strokeStyle='#0e2530';c.lineWidth=r*.2;
      c.beginPath();c.moveTo(r*.7,r*.6);c.quadraticCurveTo(r*1.2,r*.95,r*.6,r*1.2);c.stroke();
    }else if(st==='divertop'||st==='diverpants'){
      c.fillStyle=base;
      if(st==='divertop'){
        c.beginPath();c.roundRect(-r*.62,-r*.78,r*1.24,r*1.56,r*.24);c.fill();
        c.beginPath();c.roundRect(-r*1.12,-r*.7,r*.5,r*1.0,r*.18);c.fill();
        c.beginPath();c.roundRect(r*.62,-r*.7,r*.5,r*1.0,r*.18);c.fill();
        c.strokeStyle=acc;c.lineWidth=r*.13;c.beginPath();c.moveTo(0,-r*.7);c.lineTo(0,r*.72);c.stroke();
        c.fillStyle=acc;c.globalAlpha=.5;c.fillRect(-r*.6,r*.3,r*1.2,r*.14);c.globalAlpha=1;
      }else{
        c.beginPath();c.roundRect(-r*.58,-r*.8,r*1.16,r*.44,r*.14);c.fill();
        c.beginPath();c.roundRect(-r*.56,-r*.42,r*.46,r*1.3,r*.14);c.fill();
        c.beginPath();c.roundRect(r*.1,-r*.42,r*.46,r*1.3,r*.14);c.fill();
        c.strokeStyle=acc;c.lineWidth=r*.1;
        c.beginPath();c.moveTo(-r*.34,-r*.3);c.lineTo(-r*.34,r*.8);c.moveTo(r*.34,-r*.3);c.lineTo(r*.34,r*.8);c.stroke();
      }
    }else if(st==='divergloves'){
      for(const s of[-1,1]){const x=s*r*.46;
        c.fillStyle=base;c.beginPath();c.roundRect(x-r*.32,-r*.46,r*.64,r*.9,r*.2);c.fill();
        c.fillStyle=acc;c.beginPath();c.roundRect(x-r*.3,r*.24,r*.6,r*.2,r*.08);c.fill();
      }
    }else{
      for(const s of[-1,1]){const x=s*r*.5;
        c.fillStyle='#0e2530';c.beginPath();c.roundRect(x-r*.26,-r*.75,r*.52,r*.62,r*.16);c.fill();
        c.fillStyle='#2fa8e0';
        c.beginPath();c.moveTo(x-r*.3,-r*.2);c.quadraticCurveTo(x-r*.42,r*.9,x-r*.1,r*1.15);
        c.lineTo(x+r*.24,r*1.1);c.quadraticCurveTo(x+r*.4,r*.5,x+r*.3,-r*.2);c.closePath();c.fill();
        c.strokeStyle='rgba(255,255,255,.35)';c.lineWidth=r*.08;
        c.beginPath();c.moveTo(x,-r*.1);c.lineTo(x+r*.04,r*1.0);c.stroke();
      }
    }
    c.restore();return;
  }
  if(st==='cap'){
    c.fillStyle=col;c.beginPath();c.arc(0,r*.15,r*.85,Math.PI,0);c.closePath();c.fill();
    c.fillStyle=dark;c.beginPath();c.ellipse(r*.55,r*.2,r*.75,r*.26,0,0,TAU);c.fill();
    c.fillStyle=light;c.beginPath();c.arc(0,-r*.6,r*.16,0,TAU);c.fill();
  }else if(st==='beanie'){
    c.fillStyle=col;c.beginPath();c.arc(0,r*.1,r*.82,Math.PI,0);c.closePath();c.fill();
    c.fillStyle=dark;c.beginPath();c.roundRect(-r*.9,r*.05,r*1.8,r*.42,r*.2);c.fill();
    c.fillStyle=light;c.beginPath();c.arc(0,-r*.78,r*.24,0,TAU);c.fill();
  }else if(st==='straw'){
    c.fillStyle=dark;c.beginPath();c.ellipse(0,r*.28,r*1.15,r*.34,0,0,TAU);c.fill();
    c.fillStyle=col;c.beginPath();c.arc(0,r*.1,r*.66,Math.PI,0);c.closePath();c.fill();
    c.fillStyle='#8a2f22';c.fillRect(-r*.66,-r*.1,r*1.32,r*.2);
  }else if(st==='pirate'){
    c.fillStyle=col;
    c.beginPath();c.moveTo(-r*1.1,r*.3);c.quadraticCurveTo(-r*.5,-r*.95,0,-r*.45);
    c.quadraticCurveTo(r*.5,-r*.95,r*1.1,r*.3);c.quadraticCurveTo(0,r*.05,-r*1.1,r*.3);c.fill();
    c.strokeStyle='#c9a23c';c.lineWidth=1.2;
    c.beginPath();c.moveTo(-r*1.05,r*.28);c.quadraticCurveTo(0,r*.02,r*1.05,r*.28);c.stroke();
    c.fillStyle='#e9e6df';c.beginPath();c.arc(0,-r*.28,r*.18,0,TAU);c.fill();
  }else if(st==='captain'){
    c.fillStyle=col;c.beginPath();c.arc(0,r*.02,r*.8,Math.PI,0);c.closePath();c.fill();
    c.fillStyle='#22303c';c.fillRect(-r*.86,-r*.02,r*1.72,r*.24);
    c.beginPath();c.ellipse(r*.2,r*.34,r*.9,r*.24,0,0,TAU);c.fill();
    c.fillStyle='#c9a23c';c.beginPath();c.arc(0,-r*.24,r*.16,0,TAU);c.fill();
  }else if(st==='tee'||st==='long'||st==='jacket'||st==='hoodie'||st==='vest'){
    const sleeves=st==='tee'||st==='vest'?r*.42:r*.95;
    c.fillStyle=col;
    c.beginPath();c.roundRect(-r*.62,-r*.72,r*1.24,r*1.5,r*.22);c.fill();
    c.beginPath();c.roundRect(-r*.62-sleeves*.55,-r*.66,sleeves*.6,r*.8,r*.16);c.fill();
    c.beginPath();c.roundRect(r*.62-sleeves*.05,-r*.66,sleeves*.6,r*.8,r*.16);c.fill();
    if(st==='jacket'){
      c.fillStyle=dark;c.beginPath();c.moveTo(-r*.16,-r*.72);c.lineTo(r*.16,-r*.72);c.lineTo(0,r*.78);c.closePath();c.fill();
      c.strokeStyle=light;c.lineWidth=1.1;c.beginPath();c.moveTo(0,-r*.6);c.lineTo(0,r*.7);c.stroke();
      c.fillStyle=dark;c.fillRect(-r*.5,r*.24,r*.3,r*.22);c.fillRect(r*.2,r*.24,r*.3,r*.22);
    }else if(st==='hoodie'){
      c.fillStyle=dark;c.beginPath();c.ellipse(0,-r*.66,r*.44,r*.24,0,0,TAU);c.fill();
      c.fillStyle=light;c.beginPath();c.roundRect(-r*.34,r*.1,r*.68,r*.4,r*.12);c.fill();
    }else if(st==='vest'){
      c.fillStyle=dark;c.beginPath();c.moveTo(-r*.2,-r*.72);c.lineTo(r*.2,-r*.72);c.lineTo(0,r*.3);c.closePath();c.fill();
      c.fillStyle='#c9a23c';c.fillRect(-r*.42,-r*.1,r*.12,r*.12);c.fillRect(r*.3,-r*.1,r*.12,r*.12);
    }else if(st==='long'){
      c.globalAlpha=.6;c.fillStyle=light;
      c.fillRect(-r*.6,-r*.1,r*1.2,r*.12);c.fillRect(-r*.6,r*.24,r*1.2,r*.12);c.globalAlpha=1;
    }
  }else if(st==='pants'||st==='shorts'||st==='rolled'){
    const len=st==='shorts'?r*.42:r*.92;
    c.fillStyle=col;
    c.beginPath();c.roundRect(-r*.56,-r*.8,r*1.12,r*.42,r*.12);c.fill();
    c.beginPath();c.roundRect(-r*.54,-r*.44,r*.44,len+r*.44,r*.12);c.fill();
    c.beginPath();c.roundRect(r*.1,-r*.44,r*.44,len+r*.44,r*.12);c.fill();
    c.fillStyle='#16110c';c.fillRect(-r*.56,-r*.82,r*1.12,r*.14);
    c.fillStyle='#c9a23c';c.fillRect(-r*.09,-r*.84,r*.18,r*.18);
    if(st==='rolled'){
      c.fillStyle=light;c.fillRect(-r*.54,r*.72,r*.44,r*.18);c.fillRect(r*.1,r*.72,r*.44,r*.18);
    }
  }else if(st==='boots'||st==='sneakers'||st==='sandals'){
    for(const s of[-1,1]){const x=s*r*.46;
      if(st==='boots'){
        c.fillStyle=dark;c.beginPath();c.roundRect(x-r*.26,-r*.86,r*.52,r*.86,r*.12);c.fill();
        c.fillStyle=col;c.beginPath();c.roundRect(x-r*.3,-r*.1,r*.72,r*.5,[r*.1,r*.22,r*.1,r*.1]);c.fill();
        c.fillStyle='#16110c';c.fillRect(x-r*.32,r*.34,r*.78,r*.16);
      }else if(st==='sneakers'){
        c.fillStyle=col;c.beginPath();c.roundRect(x-r*.32,-r*.34,r*.74,r*.66,[r*.14,r*.26,r*.12,r*.12]);c.fill();
        c.fillStyle='#f4f4f0';c.fillRect(x-r*.34,r*.24,r*.8,r*.2);c.fillRect(x-r*.16,-r*.14,r*.3,r*.1);
      }else{
        c.fillStyle='#e2ae82';c.beginPath();c.ellipse(x,r*.16,r*.34,r*.2,0,0,TAU);c.fill();
        c.strokeStyle=col;c.lineWidth=1.4;
        c.beginPath();c.moveTo(x-r*.3,r*.3);c.lineTo(x+r*.34,r*.3);
        c.moveTo(x-r*.16,-r*.06);c.lineTo(x+r*.18,r*.18);c.stroke();
      }
    }
  }else{
    for(const s of[-1,1]){const x=s*r*.44;
      c.fillStyle=col;
      if(st==='mittens'){
        c.beginPath();c.ellipse(x,0,r*.34,r*.46,0,0,TAU);c.fill();
        c.fillStyle=dark;c.beginPath();c.roundRect(x-r*.3,r*.3,r*.6,r*.24,r*.1);c.fill();
      }else{
        c.beginPath();c.roundRect(x-r*.3,-r*.42,r*.6,r*.78,r*.16);c.fill();
        c.fillStyle=dark;c.beginPath();c.roundRect(x-r*.28,r*.24,r*.56,r*.22,r*.08);c.fill();
        if(st==='fingerless'){c.fillStyle='#e2ae82';c.beginPath();c.arc(x,-r*.4,r*.16,0,TAU);c.fill()}
      }
    }
  }
  c.restore();
}

function icon(c,k,r,w){
  if(CUSTOM[k]){CUSTOM[k].draw(c,k,r,w);return}
  if(TOOL[k]){drawTool(c,k,r);return}
  if(WEAR[k]){drawWear(c,k,r,(w&&w.c)||'#c9a45a');return}
  c.save();c.lineJoin='round';
  if(k==='wood'){
    const d=c.createLinearGradient(0,-r*.5,0,r*.5);
    d.addColorStop(0,'#c18d58');d.addColorStop(1,'#7a4c25');
    c.fillStyle=d;c.beginPath();c.roundRect(-r*1.3,-r*.45,r*2.6,r*.9,3);c.fill();
    c.strokeStyle='rgba(60,30,10,.45)';c.lineWidth=1;
    for(let i=-1;i<=1;i++){
      c.beginPath();c.moveTo(-r*1.2,i*r*.22);
      c.bezierCurveTo(-r*.4,i*r*.22+2,r*.4,i*r*.22-2,r*1.2,i*r*.22);c.stroke();
    }
    c.fillStyle='#4a2f17';[-1,1].forEach(s=>{c.beginPath();c.arc(s*r,0,r*.12,0,7);c.fill()});
  }else if(k==='plastic'){
    c.fillStyle='rgba(150,215,245,.55)';c.strokeStyle='rgba(255,255,255,.8)';c.lineWidth=1.2;
    c.beginPath();c.roundRect(-r*1.2,-r*.5,r*1.6,r,r*.35);c.fill();c.stroke();
    c.beginPath();c.roundRect(r*.4,-r*.22,r*.5,r*.44,2);c.fill();c.stroke();
    c.fillStyle='#e8eef2';c.fillRect(r*.9,-r*.26,r*.35,r*.52);
    c.fillStyle='rgba(60,140,200,.5)';c.fillRect(-r*.9,-r*.5,r*.25,r);
  }else if(k==='leaf'){
    const d=c.createLinearGradient(-r,0,r,0);
    d.addColorStop(0,'#2f7a2f');d.addColorStop(1,'#7cbf4a');
    c.fillStyle=d;c.beginPath();c.moveTo(-r*1.4,0);
    c.quadraticCurveTo(0,-r*1.2,r*1.4,0);c.quadraticCurveTo(0,r*1.2,-r*1.4,0);c.fill();
    c.strokeStyle='rgba(20,60,20,.7)';c.lineWidth=1.2;
    c.beginPath();c.moveTo(-r*1.4,0);c.lineTo(r*1.4,0);c.stroke();
  }else if(k==='rope'){
    c.lineWidth=r*.28;c.strokeStyle='#c9ac72';c.lineCap='round';
    [.85,.5,.18].forEach(m=>{c.beginPath();c.arc(0,0,r*m,0,7);c.stroke()});c.setLineDash([]);
  }else if(k==='scrap'){
    const d=c.createLinearGradient(-r,-r,r,r);
    d.addColorStop(0,'#aab4ba');d.addColorStop(1,'#59646b');
    c.fillStyle=d;c.beginPath();c.moveTo(-r,-r*.6);c.lineTo(r*.4,-r*.9);c.lineTo(r*1.1,-r*.1);
    c.lineTo(r*.7,r*.8);c.lineTo(-r*.6,r*.7);c.lineTo(-r*1.1,r*.1);c.closePath();c.fill();
    c.fillStyle='rgba(160,80,30,.55)';c.beginPath();c.arc(r*.4,r*.3,r*.35,0,7);c.fill();
  }else if(k==='cloth'){
    c.fillStyle='#d9dde0';c.beginPath();c.moveTo(-r,-r*.7);
    c.quadraticCurveTo(0,-r*1.1,r,-r*.6);c.lineTo(r*1.1,0);c.lineTo(r*.8,r*.2);c.lineTo(r,r*.7);
    c.quadraticCurveTo(0,r*.4,-r,r*.8);c.lineTo(-r*.8,0);c.closePath();c.fill();
    c.strokeStyle='rgba(180,60,60,.75)';c.lineWidth=2;
    c.beginPath();c.moveTo(-r*.8,-r*.1);c.quadraticCurveTo(0,-r*.3,r*.9,0);c.stroke();
  }else if(k==='can'){
    const d=c.createLinearGradient(-r*.7,0,r*.7,0);
    d.addColorStop(0,'#8f9aa1');d.addColorStop(.4,'#e3e8eb');d.addColorStop(1,'#707b82');
    c.fillStyle=d;c.beginPath();c.roundRect(-r*.7,-r*.9,r*1.4,r*1.8,3);c.fill();
    c.fillStyle='#c0392b';c.fillRect(-r*.7,-r*.3,r*1.4,r*.6);
  }else if(k==='glass'){
    c.fillStyle='rgba(70,160,100,.6)';c.strokeStyle='rgba(220,255,230,.8)';c.lineWidth=1.2;
    c.beginPath();c.roundRect(-r*1.2,-r*.5,r*1.5,r,r*.3);c.fill();c.stroke();
    c.beginPath();c.roundRect(r*.3,-r*.2,r*.8,r*.4,2);c.fill();c.stroke();
  }else if(k==='net'){
    c.strokeStyle='#7d8a6f';c.lineWidth=1.3;c.save();
    c.beginPath();c.ellipse(0,0,r*1.3,r*.95,0,0,7);c.clip();
    for(let i=-5;i<=5;i++){
      c.beginPath();c.moveTo(i*r*.4-r*1.5,-r*1.5);c.lineTo(i*r*.4+r*1.5,r*1.5);
      c.moveTo(i*r*.4+r*1.5,-r*1.5);c.lineTo(i*r*.4-r*1.5,r*1.5);c.stroke();
    }
    c.restore();c.lineWidth=2;c.beginPath();c.ellipse(0,0,r*1.3,r*.95,0,0,7);c.stroke();
  }else if(k==='circuit'){
    c.fillStyle='#1d6b45';c.beginPath();c.roundRect(-r*1.1,-r*.8,r*2.2,r*1.6,3);c.fill();
    c.strokeStyle='#d6b04c';c.lineWidth=1;
    c.beginPath();c.moveTo(-r,-r*.4);c.lineTo(-r*.5,-r*.4);c.lineTo(-r*.3,-r*.1);
    c.moveTo(r,r*.4);c.lineTo(r*.5,r*.4);c.lineTo(r*.3,r*.1);c.stroke();
    c.fillStyle='#1a1d20';c.fillRect(-r*.35,-r*.35,r*.7,r*.7);
  }else if(k==='crate'){
    c.fillStyle='#a8763f';c.fillRect(-r*.95,-r*.95,r*1.9,r*1.9);
    c.strokeStyle='#5c3a1c';c.lineWidth=2;c.strokeRect(-r*.95,-r*.95,r*1.9,r*1.9);
    c.lineWidth=1.5;c.beginPath();c.moveTo(-r*.95,-r*.95);c.lineTo(r*.95,r*.95);
    c.moveTo(r*.95,-r*.95);c.lineTo(-r*.95,r*.95);c.stroke();
  }else if(k==='chest'){
    c.fillStyle='#6b3f1d';c.beginPath();c.roundRect(-r*1.1,-r*.3,r*2.2,r*1.1,3);c.fill();
    c.fillStyle='#82502a';c.beginPath();c.moveTo(-r*1.1,-r*.3);
    c.quadraticCurveTo(0,-r*1.4,r*1.1,-r*.3);c.closePath();c.fill();
    c.strokeStyle='#c9a23c';c.lineWidth=2.5;
    [-.6,.6].forEach(m=>{c.beginPath();c.moveTo(m*r,-r*.85);c.lineTo(m*r,r*.8);c.stroke()});
  }else if(k==='barrel'){
    const d=c.createLinearGradient(-r,0,r,0);
    d.addColorStop(0,'#8d2f22');d.addColorStop(.4,'#d1553f');d.addColorStop(1,'#6e2218');
    c.fillStyle=d;c.beginPath();c.roundRect(-r*.85,-r*1.05,r*1.7,r*2.1,r*.5);c.fill();
    c.strokeStyle='#333c42';c.lineWidth=2;
    [-.6,0,.6].forEach(m=>{c.beginPath();c.ellipse(0,m*r,r*.85,r*.18,0,0,7);c.stroke()});
  }
  c.restore();
}

function bodyFor(k){return CONT[k]?{rad:15,mass:2.2}:isUnique(k)?{rad:13,mass:.9}:{rad:12,mass:1}}
function pickRes(rare){
  const e={};let s=0;
  for(const k in ALLW){
    if(CONT[k]||isUnique(k))continue;
    e[k]=ALLW[k]*(rare&&['circuit','net','glass','scrap'].includes(k)?2.5:1);s+=e[k];
  }
  let r=Math.random()*s;for(const k in e){if((r-=e[k])<0)return k}return 'wood';
}
function pick(){
  let s=0;for(const k in ALLW)if(!isUnique(k))s+=ALLW[k];
  let r=Math.random()*s;
  for(const k in ALLW){if(isUnique(k))continue;if((r-=ALLW[k])<0)return k}return 'wood';
}
function pickWear(){
  const ks=Object.keys(WEAR).filter(k=>!WEAR[k].diver);
  let s=0;for(const k of ks)s+=WEAR[k].w;let r=Math.random()*s;
  for(const k of ks){if((r-=WEAR[k].w)<0)return k}return ks[0];
}
function wpickD(b,seed,salt){
  let s=0;for(const k in b)s+=b[k];let r=hs(seed,salt)*s;
  for(const k in b){if((r-=b[k])<0)return k}return Object.keys(b)[0];
}
function flowTarget(){const v=D.viewport();return Math.max(7,Math.min(22,Math.round(v.w*v.h/30000)))}
function flowInterval(){
  const v=D.viewport(),rs=D.raftSpeed();
  if(!(rs>0))return 999999;
  return Math.max(.9,Math.min(8,((v.w+2*LOOT_AHEAD)/Math.max(8,rs))/flowTarget()));
}
function mkItem(o){
  const b=bodyFor(o.k);
  return Object.assign({id:++IID,k:o.k,n:o.n||1,w:o.w,wx:o.wx,y:o.y,x:o.wx-D.travel(),
    vx:0,vy:0,rad:b.rad,mass:b.mass,hitCd:0,px:null,py:0,td:0,
    r:o.r!=null?o.r:Math.random()*TAU,ph:o.ph!=null?o.ph:Math.random()*TAU,
    hook:false,hb:null,deck:false,rest:false,park:false,deckT:0,age:0,cd:0,fly:0,
    isl:null,ii:0,ioy:0,opt:0,ox:0,oy:0},o.extra||{});
}
function pushItem(wx,y){const k=pick();items.push(mkItem({k,wx,y,w:WEAR[k]?rollWear(k):undefined}))}
function spawnFlow(){
  const v=D.viewport();
  pushItem(D.travel()+v.w/2+60+Math.random()*LOOT_AHEAD,D.camY()+(Math.random()*2-1)*(v.h/2+180));
}
function seedFlow(){
  if(D.net.on()&&!D.net.host())return;
  const v=D.viewport(),n=flowTarget();
  for(let i=0;i<n;i++)pushItem(D.travel()+(Math.random()*2-1)*(v.w/2+200),D.camY()+(Math.random()*2-1)*(v.h/2+120));
  spawnT=flowInterval()*(.4+Math.random()*.6);
}

/* ---------- ОСТРОВА ---------- */
function islandNodes(isl){return 6+Math.floor(hs(isl.seed,3)*7)}
function seedIsland(isl){
  if(!isl||isl._seeded)return;
  if(D.net.on()&&!D.net.host()){isl._seeded=true;return}
  isl._seeded=true;
  const bias=isl.bias||{wood:12,leaf:8,rope:6,scrap:6,glass:5,can:4,cloth:4};
  const n=islandNodes(isl),mask=isl.taken|0;
  for(let i=0;i<n;i++){
    if(mask&(1<<i))continue;
    const id=ISL_ID_BASE+isl.id*100+i;
    if(items.some(it=>it.id===id))continue;
    const a=hs(isl.seed,10+i)*TAU,rr=isl.r*(0.14+hs(isl.seed,30+i)*0.60);
    const ox=Math.cos(a)*rr,oy=Math.sin(a)*rr*.78,sd=isl.seed*13.7+i*7.3;
    const k=wpickD(bias,isl.seed,50+i);
    items.push(mkItem({k,wx:isl.wx+ox,y:isl.y+oy,w:WEAR[k]?rollWearSeeded(k,sd):undefined,
      r:hs(sd,3.7)*TAU,ph:hs(sd,9.1)*TAU,
      extra:{id,rest:true,isl:isl.id,ii:i,ioy:oy}}));
  }
  D.dirty();
}
function islandMark(it,taken){
  if(it&&it.isl!=null&&D.islandMark)D.islandMark(it.isl,it.ii|0,!!taken);
}
function spawnDropped(c,x,y){
  const deck=D.raftAt(x,y);
  items.push(mkItem({k:c.k,n:isUnique(c.k)?1:(c.n||1),w:c.w,wx:x+D.travel(),y,
    extra:{deck,cd:deck?0:1.2,park:!deck}}));
  D.splash(x,y);
}
function spitOut(c,x,y,vx,vy){
  const it=mkItem({k:c.k,n:1,w:c.w||(WEAR[c.k]?rollWear(c.k):undefined),wx:x+D.travel(),y,
    extra:{vx:vx||0,vy:vy||0,cd:1.4,fly:.55,spin:(Math.random()-.5)*10}});
  items.push(it);
  if(D.burst)D.burst(x,y,'#dff2fb',6,80,.4);
  D.dirty();return it;
}
function netDrop(k,n,x,y){
  let w;
  if(WEAR[k]){w={c:'#'+((n|0)>>>0).toString(16).padStart(6,'0')};w.c2=shadeHex(w.c,-.3)}
  spawnDropped({k,n:isUnique(k)?1:(n||1),w},x,y);
}
function dropNearPlayer(c,p){
  const t=p||D.me(),a=Math.random()*TAU,d=22+Math.random()*16;
  spawnDropped(c,t.x+Math.cos(a)*d,t.y+Math.sin(a)*d);
}
function dropItemNet(c,src){
  if(!c)return;
  const me=D.me(),a=Math.random()*TAU,d=Math.sqrt(Math.random())*30;
  const x=me.x+Math.cos(a)*d,y=me.y+Math.sin(a)*d;
  if(D.net.on()&&!D.net.host())D.net.send('act',{a:'idrop',src:src||null,k:c.k,n:c.n||1,w:c.w||null,x:Math.round(x),y:Math.round(y),from:meId()});
  else spawnDropped(c,x,y);
  D.ui();
}
function dropItem(c){
  if(!c)return;
  if(D.net.on()&&!D.net.host()){dropItemNet(c,null);return}
  const a=Math.random()*TAU,d=Math.sqrt(Math.random())*30,me=D.me();
  spawnDropped(c,me.x+Math.cos(a)*d,me.y+Math.sin(a)*d);D.ui();
}
function requestDrop(i){const c=D.inv.takeAt(i);if(!c)return;dropItemNet(c,{type:'grid',i})}
function snapOf(it){
  return{id:it.id,k:it.k,n:it.n||1,w:it.w,x:it.x,y:it.y,wx:it.wx,
    r:it.r,ph:it.ph,deck:!!it.deck,rest:!!it.rest,isl:it.isl,ii:it.ii|0,ioy:it.ioy||0};
}
function take(it){
  const i=items.indexOf(it);if(i<0)return null;
  const s=snapOf(it);items.splice(i,1);islandMark(it,true);D.dirty();return s;
}
function takeWithId(it){return take(it)}
function takeById(id){const it=items.find(i=>i.id===id);return it?take(it):null}
function restore(s){
  if(!s||s.id==null)return null;
  if(items.some(i=>i.id===s.id))return null;
  const b=bodyFor(s.k),wx=s.wx!=null?s.wx:(s.x||0)+D.travel();
  const it={id:s.id,k:s.k,n:s.n||1,w:s.w,wx,y:s.y||0,x:wx-D.travel(),
    vx:0,vy:0,rad:b.rad,mass:b.mass,hitCd:0,px:null,py:0,td:0,
    r:s.r||0,ph:s.ph||0,hook:false,hb:null,cd:1.2,deck:!!s.deck,rest:!!s.rest,
    park:false,deckT:0,age:0,fly:0,isl:s.isl!=null?s.isl:null,ii:s.ii|0,ioy:s.ioy||0,opt:0,ox:0,oy:0};
  items.push(it);islandMark(it,false);D.dirty();return it;
}
function nearestWear(x,y,r){
  let best=null,bd=r;
  for(const it of items){
    if(it.hook||it.dying>0||!WEAR[it.k])continue;
    const d=Math.hypot(it.x-x,it.y-y);if(d<bd){bd=d;best=it}
  }
  return best;
}
function snd(n,k,q,x,y){if(D.sfxAt)D.sfxAt(n,k,q,x,y);else if(D.sfx)D.sfx(n,k,q)}

function collect(it,p){
  p=p||D.me();if(!p||p.eaten||p.dead)return false;
  const mine=p.id===meId();
  if(isUnique(it.k)){
    const gift={k:it.k,n:1,w:it.w||(WEAR[it.k]?rollWearSeeded(it.k,it.id*3.1):undefined)};
    const left=D.placePlayer(p.id,[gift]);
    if(!left.length){
      D.addGot();snd('pick',it.k,1,it.x,it.y);islandMark(it,true);
      if(mine)D.toast((TOOL[it.k]?'🛠 ':'🧥 ')+NAME[it.k]+(gift.worn?' — надето':' — в инвентаре'));
      D.fx({x:it.x,y:it.y,t:0,txt:'+'+NAME[it.k]+(mine?'':' · '+(p.name||'Друг'))});
      D.net.send('ev',{k:it.k,x:Math.round(it.x),y:Math.round(it.y),who:p.id,nm:p.name||'',n:1});
      D.ui();return true;
    }
    it.hook=false;it.hb=null;it.rest=false;it.deck=D.raftAt(it.x,it.y);it.park=!it.deck;
    it.cd=2.5;it.wx=it.x+D.travel();it.px=null;
    if(mine)D.toast('Мест нет — '+NAME[it.k]+' остался рядом');
    snd('no',null,1,it.x,it.y);return false;
  }
  if(CONT[it.k]){
    const n=CONT[it.k][0]+(Math.random()*(CONT[it.k][1]-CONT[it.k][0]+1)|0);
    const list=[];for(let i=0;i<n;i++)list.push({k:pickRes(it.k==='chest'),n:1});
    if(it.k==='chest'&&list.length&&Math.random()<.35){
      const wk=pickWear();list[(Math.random()*list.length)|0]={k:wk,n:1,w:rollWear(wk)};
    }
    const left=D.placePlayer(p.id,list);
    const got={};list.forEach(g=>{if(!left.some(l=>l.k===g.k))got[g.k]=(got[g.k]||0)+1});
    const lost={};left.forEach(g=>lost[g.k]=(lost[g.k]||0)+g.n);
    if(mine)D.toast(NAME[it.k]+': '+(Object.keys(got).map(k=>'+'+got[k]+' '+NAME[k]).join(', ')||'пусто'));
    D.addGot();snd('barrel',null,1,it.x,it.y);if(it.k==='chest')snd('up',null,1,it.x,it.y);
    islandMark(it,true);
    D.fx({x:it.x,y:it.y,t:0,txt:(mine?'':(p.name||'Друг')+' · ')+NAME[it.k]});
    D.net.send('ev',{k:it.k,x:Math.round(it.x),y:Math.round(it.y),who:p.id,nm:p.name||'',got});
    const lk=Object.keys(lost);
    if(lk.length){
      for(const k of lk)spawnDropped({k,n:lost[k]},it.x+(Math.random()-.5)*40,it.y+(Math.random()-.5)*40);
      if(mine)D.toast('Не влезло — брошено рядом');
    }
    D.ui();return true;
  }
  const qty=it.n||1;
  const left=D.placePlayer(p.id,[{k:it.k,n:qty,w:it.w}]);
  const placed=qty-(left.length?left[0].n:0);
  if(placed>0){
    D.addGot();snd('pick',it.k,1,it.x,it.y);
    if(mine)D.toast('+'+placed+' '+NAME[it.k]);
    D.fx({x:it.x,y:it.y,t:0,txt:'+'+placed+' '+NAME[it.k]+(mine?'':' · '+(p.name||'Друг'))});
    D.net.send('ev',{k:it.k,x:Math.round(it.x),y:Math.round(it.y),who:p.id,nm:p.name||'',n:placed});
    D.ui();
  }
  if(left.length){
    it.n=left[0].n;it.hook=false;it.hb=null;it.rest=false;it.deck=D.raftAt(it.x,it.y);
    it.park=!it.deck;it.cd=2.5;it.wx=it.x+D.travel();it.px=null;
    if(mine)D.toast('Нет места — '+NAME[it.k]+' остался рядом');
    return false;
  }
  islandMark(it,true);
  return true;
}
function collectById(id,pid){
  const it=items.find(i=>i.id===id);if(!it)return false;
  if(!it.hook||it.hb!==pid)return false;
  const p=D.pById(pid);if(!p)return false;
  const ok=collect(it,p);
  if(ok){const i=items.indexOf(it);if(i>=0)items.splice(i,1);D.dirty()}
  return ok;
}
function hasActiveHook(pid){for(const it of items)if(it.hook&&it.hb===pid)return true;return false}
function hookedFor(pid){for(const it of items)if(it.hook&&it.hb===pid)return it;return null}
function lockHook(){hookLock=true;hookLockT=D.time()}
function applyHook(it,from){
  if(!it||it.hook)return false;if(hasActiveHook(from))return false;
  it.hook=true;it.hb=from;it.deck=false;it.rest=false;it.park=false;it.cd=0;it.deckT=0;it.fly=0;return true;
}
function hookItem(it){
  if(it.hook||it.dying>0)return false;
  const me=meId();
  if(hookLock||hasActiveHook(me)){D.toast('Крюк занят — ждём подтверждение');snd('no',null,1,it.x,it.y);return false}
  const mp=D.me();if(mp.eaten||mp.dead)return false;
  if(Math.hypot(it.x-mp.x,it.y-mp.y)>D.rangeFor(me))return false;
  if(D.sfxMe)D.sfxMe('throw',null,1,mp.x,mp.y);else snd('throw',null,1,mp.x,mp.y);
  if(D.net.on()&&!D.net.host()){
    it.hook=true;it.hb=me;it.opt=1;it.optT=D.time();
    it.deck=false;it.rest=false;it.park=false;it.ox=0;it.oy=0;
    lockHook();D.net.send('act',{a:'hook',id:it.id,from:me});return true;
  }
  return applyHook(it,me);
}
function netHook(id,from){
  const it=items.find(i=>i.id===id),p=D.pById(from);if(!it||!p)return false;
  if(Math.hypot(it.x-p.x,it.y-p.y)>D.rangeFor(from)+80)return false;
  return applyHook(it,from);
}
function raftCols(){
  const m=new Map();
  for(const k of D.tiles()){
    const[a,b]=k.split(',').map(Number);const e=m.get(a);
    if(e){if(b<e.min)e.min=b;if(b>e.max)e.max=b}else m.set(a,{min:b,max:b});
  }
  return m;
}
function solveItem(it,dt,rs,cols){
  const T=D.TS,R=it.rad,inv=1/it.mass;let impact=0,cxp=0,cyp=0,touched=false;
  for(let pass=0;pass<2;pass++){
    const tx=Math.round(it.x/T),ty=Math.round(it.y/T);let best=null;
    for(let a=tx-1;a<=tx+1;a++)for(let b=ty-1;b<=ty+1;b++){
      if(!D.tiles().has(a+','+b))continue;
      const cx=a*T,cy=b*T,h=T/2,qx=clamp(it.x,cx-h,cx+h),qy=clamp(it.y,cy-h,cy+h);
      const dx=it.x-qx,dy=it.y-qy,d=Math.hypot(dx,dy);let nx,ny,pen;
      if(d>1e-4){if(d>=R)continue;nx=dx/d;ny=dy/d;pen=R-d}
      else{
        const ox=(h+R)-Math.abs(it.x-cx),oy=(h+R)-Math.abs(it.y-cy);
        if(ox<oy){nx=(it.x-cx)>=0?1:-1;ny=0;pen=ox}else{nx=0;ny=(it.y-cy)>=0?1:-1;pen=oy}
      }
      if(!best||pen>best.pen)best={nx,ny,pen,qx,qy};
    }
    if(!best)break;touched=true;
    const nx=best.nx,ny=best.ny,rvx=it.vx-rs,rvy=it.vy,vn=rvx*nx+rvy*ny;
    if(vn<0){
      const j=-(1+.08)*vn*inv;it.vx+=nx*j;it.vy+=ny*j;
      const tvx=-ny,tvy=nx,vt=rvx*tvx+rvy*tvy;
      it.vx-=tvx*vt*.42*inv*.5;it.vy-=tvy*vt*.42*inv*.5;
      if(-vn>impact){impact=-vn;cxp=best.qx;cyp=best.qy}
    }
    const corr=Math.min(best.pen,best.pen*.42+.28);it.x+=nx*corr;it.y+=ny*corr;
    if(Math.abs(nx)>.55){
      const c=cols.get(Math.round(it.x/T));
      if(c){
        const top=c.min*T-T/2,bot=c.max*T+T/2;
        it.vy+=((it.y-(top+bot)/2)>=0?1:-1)*118*dt*inv;
      }
    }
  }
  it.vx=clamp(it.vx,-260,260);it.vy=clamp(it.vy,-260,260);it.wx=it.x+D.travel();
  if(touched&&impact>11&&it.hitCd<=0){it.hitCd=.34;if(D.burst)D.burst(cxp,cyp,'#eaf7ff',4,58,.4)}
  return touched;
}
/* dY — поперечный сдвиг мира за кадр: вода и острова едут, палуба стоит */
function simTick(dt,rs,travel,dY){
  const v=D.viewport(),hw=v.w/2+LOOT_BACK,hh=v.h/2+760,cols=raftCols();
  const shift=dY||0,farRight=hw+LOOT_AHEAD+260;
  for(let i=items.length-1;i>=0;i--){
    const it=items[i];it.age+=dt;
    if(it.cd>0)it.cd-=dt;if(it.hitCd>0)it.hitCd-=dt;
    if(it.fly>0){
      it.fly-=dt;it.wx+=it.vx*dt;it.y+=it.vy*dt-shift;
      it.vx*=Math.exp(-1.6*dt);it.vy*=Math.exp(-1.6*dt);
      it.r+=(it.spin||0)*dt;it.x=it.wx-travel;
      if(it.fly<=0){D.splash(it.x,it.y);it.vx*=.35;it.vy*=.35;it.rest=D.raftAt(it.x,it.y)}
      continue;
    }
    if(it.hook){
      it.x=it.wx-travel;const h=D.pById(it.hb);
      if(!h||h.eaten||h.dead){
        it.hook=false;it.hb=null;it.deck=D.raftAt(it.x,it.y);it.rest=false;it.park=!it.deck;
        it.wx=it.x+travel;it.px=null;
      }else{
        const vx=h.x-it.x,vy=h.y-it.y,d=Math.hypot(vx,vy)||1;
        if(d<16){
          if(collect(it,h)){items.splice(i,1);continue}
          it.hook=false;it.hb=null;it.deck=D.raftAt(it.x,it.y);it.rest=false;it.park=!it.deck;
          it.cd=1.2;it.wx=it.x+travel;it.px=null;
        }else{
          const sp=D.hookSpFor(it.hb);
          it.x+=vx/d*sp*dt;it.y+=vy/d*sp*dt;it.wx=it.x+travel;
          it.vx=vx/d*sp;it.vy=vy/d*sp;
        }
      }
    }
    else if(it.rest){
      const isl=it.isl!=null?islandById(it.isl):null;
      if(isl)it.y=isl.y+(it.ioy||0); else it.y-=shift;
      it.x=it.wx-travel;
    }
    else if(it.deck){it.wx+=rs*dt;it.deckT+=dt;it.x=it.wx-travel}
    else{
      it.vx+=Math.sin(D.time()*.6+it.ph)*.9*dt;
      it.vy+=Math.cos(D.time()*.5+it.ph)*.9*dt;
      it.wx+=it.vx*dt;it.y+=it.vy*dt-shift;
      it.vx*=Math.exp(-1.7*dt/it.mass);it.vy*=Math.exp(-2.3*dt/it.mass);
      it.x=it.wx-travel;solveItem(it,dt,rs,cols);
    }
    if(it.deck&&it.deckT>60){
      if(D.burst)D.burst(it.x,it.y,'#dff2fb',5,40,.4);items.splice(i,1);continue;
    }
    if(it.rest){if(it.x<-hw-1600)items.splice(i,1);continue}
    if(!it.deck&&!it.hook&&(it.x<-hw||it.x>farRight||Math.abs(it.y-D.camY())>hh)){items.splice(i,1);continue}
  }
  if(rs>0){
    spawnT-=dt;
    if(spawnT<=0){
      let n=0;for(const it of items)if(!it.deck&&!it.rest)n++;
      if(n<flowTarget()+10)spawnFlow();
      let base=flowInterval();
      if(n<flowTarget()*.55)base*=.5;else if(n>flowTarget()*1.2)base*=1.8;
      spawnT=base*(.55+Math.random()*.95);
    }
  }
}
function guestTick(dt,travel){
  const now=D.time?D.time():0,rt=now-LOOT_INTERP,dead=[],me=meId();
  for(const it of items){
    it.age+=dt;
    if(it.dying!=null&&it.dying>0){
      it.dying-=dt;
      if(it.dying<=0){dead.push(it);removedRecent.set(it.id,now);hookLock=false;continue}
    }
    if(it.fly>0){
      it.fly=Math.max(0,it.fly-dt);
      if(it.fly===0&&!it._spl){it._spl=1;if(D.splashLocal)D.splashLocal(it.x,it.y);else if(D.splash)D.splash(it.x,it.y)}
    }
    const t0=it.s0t!=null?it.s0t:now,t1=it.s1t!=null?it.s1t:now;
    let bx,by;
    if(it.rest){bx=it.s1wx!=null?it.s1wx:it.wx;by=it.s1y!=null?it.s1y:it.y}
    else if(rt<=t0){bx=it.s0wx;by=it.s0y}
    else if(rt<=t1){const f=t1>t0?clamp((rt-t0)/(t1-t0),0,1):1;bx=lerp(it.s0wx,it.s1wx,f);by=lerp(it.s0y,it.s1y,f)}
    else{
      const dts=Math.max(1e-3,t1-t0),vx=(it.s1wx-it.s0wx)/dts,vy=(it.s1y-it.s0y)/dts,e=Math.min(rt-t1,.5);
      bx=it.s1wx+vx*e;by=it.s1y+vy*e;
    }
    let wx,wy;
    if(it.dying>0){const h=D.me();wx=h.x+travel;wy=h.y}
    else if(it.hook&&it.hb===me){
      const h=D.me();
      const cx0=it.wx!=null?it.wx:bx,cy0=it.y!=null?it.y:by;
      const dx=h.x+travel-cx0,dy=h.y-cy0,d=Math.hypot(dx,dy)||1;
      const sp=D.hookSpFor?D.hookSpFor(it.hb):260,stp=Math.min(d,sp*dt);
      wx=cx0+dx/d*stp;wy=cy0+dy/d*stp;
      it.ox=0;it.oy=0;
      if(d<16){
        it.dying=.22;
        if(D.burst)D.burst(wx-travel,wy,'#dff2fb',5,60,.35);
        if(!it._cs){it._cs=1;if(D.net.on()&&!D.net.host())D.net.send('act',{a:'collect',id:it.id,from:me})}
      }
    }else{
      wx=bx+(it.ox||0);wy=by+(it.oy||0);
      if(it.ox||it.oy){
        const f=Math.exp(-dt*4);it.ox*=f;it.oy*=f;
        if(Math.abs(it.ox)<.3&&Math.abs(it.oy)<.3){it.ox=0;it.oy=0}
      }
    }
    it.wx=wx;it.y=wy;it.x=wx-travel;
  }
  if(dead.length)items=items.filter(i=>dead.indexOf(i)<0);
}
let trailDY=null;
function trailTick(dt,rs){
  // боковой сдвиг воды за кадр: это движение мира, а не самого предмета
  const cur=(window.Raft&&Raft.driftY)?Raft.driftY():0;
  let side=trailDY==null?0:cur-trailDY;trailDY=cur;
  if(Math.abs(side)>50)side=0; // сброс или рывок синхронизации
  for(const it of items){
    if(it.px==null){it.px=it.x;it.py=it.y;continue}
    const dxr=it.x-it.px,dyr=it.y-it.py;it.px=it.x;it.py=it.y;
    if(it.deck||it.rest)continue;
    const mvt=Math.hypot(dxr+rs*dt,dyr+side);
    if(mvt>.4){
      it.td=(it.td||0)+mvt;
      while(it.td>7){
        it.td-=7;
        lootTrail.push({x:it.x,y:it.y,a:.8,r:1.5+Math.random()*1.2,s:Math.random()*TAU,
          slip:1+Math.random()*2.5,vdy:(Math.random()-.5)*2});
      }
    }
  }
  for(let i=lootTrail.length-1;i>=0;i--){
    const q=lootTrail[i];
    q.x-=(rs+q.slip)*dt;q.y+=q.vdy*dt-side;q.a-=dt*.55;q.r+=dt*4.2;
    if(q.a<=0)lootTrail.splice(i,1);
  }
  if(lootTrail.length>140)lootTrail.splice(0,lootTrail.length-140);
}
function drawTrail(g){
  if(!lootTrail.length)return;
  g.save();
  for(const q of lootTrail){
    const X=D.sx(q.x),Y=D.sy(q.y),a=Math.max(0,q.a);
    g.globalAlpha=a*.30;g.fillStyle='#eaf6ff';
    g.beginPath();g.ellipse(X,Y,q.r*1.4,q.r*.58,0,0,TAU);g.fill();
    g.globalAlpha=a*.45;g.fillStyle='#ffffff';
    g.beginPath();g.arc(X+Math.cos(q.s)*q.r*.45,Y+Math.sin(q.s)*q.r*.2,q.r*.36,0,TAU);g.fill();
  }
  g.globalAlpha=1;g.restore();
}
function drawItem(g,it){
  const solid=it.deck||it.rest,t=D.time(),fly=it.fly>0;
  const fade=it.dying>0?clamp(it.dying/.22,0,1):1;
  const lift=fly?Math.sin(Math.min(1,(0.55-it.fly)/0.55)*Math.PI)*16:0;
  const x=D.sx(it.x),y=D.sy(it.y)-lift+(solid||fly?0:Math.sin(t*1.8+it.ph)*1.8);
  const r=CONT[it.k]?17:isUnique(it.k)?15:14,rot=it.r+(solid||fly?0:Math.sin(t*1.3+it.ph)*.035);
  g.save();g.translate(x,y);
  if(fade<1){g.globalAlpha=fade;const sc=.7+.3*fade;g.scale(sc,sc)}
  if(it.rest){g.fillStyle='rgba(18,12,6,.26)';g.beginPath();g.ellipse(1.5,3.5,r*.82,r*.34,0,0,TAU);g.fill()}
  if(fly){g.fillStyle='rgba(3,22,38,.3)';g.beginPath();g.ellipse(0,lift+4,r*.8,r*.34,0,0,TAU);g.fill()}
  if(solid||fly){
    g.save();g.rotate(rot);g.globalAlpha=.97*fade;icon(g,it.k,r,it.w);g.restore();
  }else{
    const wl=r*.30,dep=r*1.5,SL=6,half=r*2.3;
    g.save();g.beginPath();g.rect(-half,-half*1.7,half*2,wl+half*1.7);g.clip();
    g.rotate(rot);g.globalAlpha=.97*fade;icon(g,it.k,r,it.w);g.restore();
    for(let i=0;i<SL;i++){
      const y0=wl+dep*i/SL,y1=wl+dep*(i+1)/SL,f=(i+.5)/SL,a=.5*Math.pow(1-f,1.6);
      if(a<=.012)continue;
      const wob=Math.sin(t*2.1+it.ph+i*.8)*Math.pow(i/SL,1.5)*1.1;
      g.save();g.beginPath();g.rect(-half,y0-.4,half*2,y1-y0+.8);g.clip();
      g.translate(wob,0);g.rotate(rot);g.globalAlpha=a*fade;icon(g,it.k,r,it.w);g.restore();
    }
  }
  g.globalAlpha=fade;
  if(it.n>1){
    g.font='700 11px system-ui';g.textAlign='center';
    g.fillStyle='rgba(0,20,40,.75)';g.fillText('×'+it.n,1,r+13);
    g.fillStyle='#ffd28a';g.fillText('×'+it.n,0,r+12);
  }
  g.globalAlpha=1;g.restore();
}
function drawFloating(g){for(const it of items)if(!it.deck&&!it.rest&&!it.hook)drawItem(g,it)}
function drawDeck(g){for(const it of items)if((it.deck||it.rest)&&!it.hook)drawItem(g,it)}
function drawHooked(g){
  for(const it of items){
    if(!it.hook)continue;
    if(it.dying>0){drawItem(g,it);continue}
    const h=D.pById(it.hb)||D.me();
    const hand=D.handOf?D.handOf(h,'off'):null;
    const x1=D.sx(hand?hand.x:h.x),y1=D.sy(hand?hand.y:h.y-8);
    const x2=D.sx(it.x),y2=D.sy(it.y);
    const sag=Math.min(20,Math.hypot(x2-x1,y2-y1)*.12);
    g.strokeStyle='#d8c69a';g.lineWidth=2;
    g.beginPath();g.moveTo(x1,y1);
    g.quadraticCurveTo((x1+x2)/2,(y1+y2)/2+sag,x2,y2);g.stroke();
    const an=Math.atan2(y2-(y1+y2)/2-sag*.5,x2-(x1+x2)/2);
    g.save();g.translate(x2,y2);g.rotate(an);
    g.strokeStyle='#555e66';g.lineWidth=2.5;g.lineCap='round';
    g.beginPath();g.moveTo(-6,0);g.lineTo(2,0);g.stroke();
    g.beginPath();g.arc(2,0,5,-Math.PI*.5,Math.PI*.9);g.stroke();
    g.restore();
    drawItem(g,it);
  }
}
function drawHooks(g){
  for(const it of items){
    if(!it.hook||it.dying>0)continue;
    const h=D.pById(it.hb)||D.me();
    const hand=D.handOf?D.handOf(h,'off'):null;
    const x1=D.sx(hand?hand.x:h.x),y1=D.sy(hand?hand.y:h.y-8);
    const x2=D.sx(it.x),y2=D.sy(it.y);
    const sag=Math.min(20,Math.hypot(x2-x1,y2-y1)*.12);
    g.strokeStyle='rgba(216,198,154,.55)';g.lineWidth=1.4;
    g.beginPath();g.moveTo(x1,y1);
    g.quadraticCurveTo((x1+x2)/2,(y1+y2)/2+sag,x2,y2);g.stroke();
  }
}
function itemAt(px,py,tol){
  const w=D.s2w(px,py),wt=tol/D.zoom();let best=null,bd=wt;
  for(const it of items){
    if(it.hook||it.dying>0)continue;
    const d=Math.hypot(it.x-w.x,it.y-w.y);if(d<bd){bd=d;best=it}
  }
  return best;
}
function packState(){
  return items.slice(0,80).map(it=>[it.id,it.k,Math.round(it.wx),Math.round(it.y),+it.r.toFixed(2),
    it.hook?it.hb:0,it.n||0,(it.deck&&!it.hook)?1:0,wearEnc(it.w),
    Math.round((it.vx||0)*10)/10,Math.round((it.vy||0)*10)/10,
    it.fly>0?Math.round(it.fly*100):0,(it.rest&&!it.hook)?1:0]);
}
function unpackState(arr,tms){
  if(!Array.isArray(arr))return;
  const now=D.time?D.time():0,me=meId();
  let st=now;
  if(typeof tms==='number'){
    const raw=now-tms/1000;
    if(clockOffL==null)clockOffL=raw;
    st=tms/1000+clockOffL;clockOffL+=(raw-clockOffL)*.15;
    if(st>now)st=now;
  }
  const old=new Map(items.map(i=>[i.id,i])),inArr=new Set(),next=[];
  for(const v of arr){
    inArr.add(v[0]);
    const wx=v[2],y=v[3],b=bodyFor(v[1]),w=wearDec(v[8]),ih=!!v[5],ib=v[5]||null,
          fly=(v[11]||0)/100,rest=!!v[12];
    const o=old.get(v[0]);
    if(o){
      o.s0wx=o.s1wx;o.s0y=o.s1y;o.s0t=o.s1t;
      o.s1wx=wx;o.s1y=y;o.s1t=st;
      if(!o.hook&&!(o.fly>0)&&!o.rest)o.r=v[4];
      o.n=v[6]||undefined;o.deck=!!v[7]&&!o.hook;o.rest=rest&&!o.hook;
      if(w&&!o.w)o.w=w;
      if(fly>0&&!(o.fly>0))o.fly=fly;
      o.missT=null;
      if(o.opt){
        if(ih&&ib===me){o.opt=0;o.hook=true;o.hb=ib;o.falseN=0;o.ox=0;o.oy=0;hookLock=false}
        else if(ih&&ib!==me){
          o.opt=0;o.hook=ih;o.hb=ib;
          o.ox=(o.wx!=null?o.wx:wx)-wx;o.oy=(o.y!=null?o.y:y)-y;hookLock=false;
        }else{
          o.falseN=(o.falseN||0)+1;
          if(now-(o.optT||0)>1.2&&o.falseN>=3){
            o.opt=0;o.hook=false;o.hb=null;
            o.ox=(o.wx!=null?o.wx:wx)-wx;o.oy=(o.y!=null?o.y:y)-y;hookLock=false;
          }
        }
      }else{
        if(o.hook!==ih||o.hb!==ib){o.ox=(o.wx!=null?o.wx:wx)-wx;o.oy=(o.y!=null?o.y:y)-y}
        o.hook=ih;o.hb=ib;
        if(!ih&&o.dying>0){o.dying=0;o._cs=0}
      }
      next.push(o);
    }else{
      if(ib&&removedRecent.has(v[0])&&now-removedRecent.get(v[0])<1)continue;
      const islId=v[0]>=ISL_ID_BASE?Math.floor((v[0]-ISL_ID_BASE)/100):null;
      const isl=islId!=null?islandById(islId):null;
      next.push({id:v[0],k:v[1],wx,y,x:wx-D.travel(),
        s0wx:wx,s0y:y,s0t:st,s1wx:wx,s1y:y,s1t:st,
        vx:0,vy:0,rad:b.rad,mass:b.mass,hitCd:0,px:null,py:0,td:0,w,
        r:v[4],ph:hs(v[0],5.5)*TAU,hook:ih,hb:ib,n:v[6]||undefined,
        deck:!!v[7]&&!ih,rest:rest&&!ih,
        park:false,deckT:0,age:0,fly,isl:islId,ii:islId!=null?(v[0]-ISL_ID_BASE)%100:0,
        ioy:isl?y-isl.y:0,
        opt:0,ox:0,oy:0,missT:null,_spl:0});
    }
  }
  for(const o of old.values()){
    if(inArr.has(o.id))continue;
    const mineHook=o.hb===me&&(o.opt||o.hook);
    if(mineHook){
      if(o.missT==null)o.missT=now;
      if(now-o.missT<.5){o.s0wx=o.s1wx;o.s0y=o.s1y;o.s0t=o.s1t;o.s1t=st;next.push(o);continue}
      removedRecent.set(o.id,now);hookLock=false;continue;
    }
    if(o.opt)hookLock=false;
  }
  if(hookLock&&now-hookLockT>1.5)hookLock=false;
  if(removedRecent.size>60)removedRecent.clear();
  items=next;
}
function reset(){items=[];lootTrail=[];IID=0;spawnT=1.2;hookLock=false;clockOffL=null;removedRecent.clear()}
function init(d){if(ready)return true;D=d;ready=true;return true}

window.RaftLoot={NAME,WEAR,TOOL,icon,
  register:(k,def)=>{
    CUSTOM[k]=def;
    if(def&&def.name)NAME[k]=def.name;
    if(def&&def.tool){TOOL[k]={n:(def&&def.name)||k,tool:def.tool};if(!NAME[k])NAME[k]=TOOL[k].n}
    return true;
  },
  init,reset,seedFlow,spawnFlow,seedIsland,islandNodes,
  simTick,guestTick,trailTick,packState,unpackState,
  requestDrop,dropItem,dropItemNet,dropNearPlayer,spawnDropped,spitOut,netDrop,
  collect,collectById,take,takeWithId,takeById,restore,nearestWear,tearInfo,
  itemAt,hookItem,netHook,applyHook,hasActiveHook,hookedFor,lockHook,
  isWear,isTool,isUnique,rollWear,rollWearSeeded,toolOf:k=>TOOL[k]?TOOL[k].tool:null,
  drawTrail,drawFloating,drawDeck,drawHooked,drawHooks,count:()=>items.length};
})();