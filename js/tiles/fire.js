/* ============================================================
   RIF · ПЛИТА: КОСТЁР (js/tiles/fire.js)
   Печь с тремя слотами топлива. Клик по костру открывает и
   закрывает его инвентарь (панель уже умеет всё нужное).
   Пока горит — живой звук: треск углей, щелчки и редкие
   хлопья искр, позиционно от плиты.
   ============================================================ */
(function(){
'use strict';
const R=window.RaftTiles;
if(!R||typeof R.register!=='function')return;

const SLOTS=3,SLOT_CAP=12,WARM_R=136,WARM=28,GULL_R=200,LOW=.18;
const FUEL={
  wood:{n:'Доска',burn:26,heat:1.00,flame:[255,154,60],core:[255,243,214],smoke:.5},
  leaf:{n:'Пальм. лист',burn:9,heat:0.55,flame:[255,184,92],core:[255,246,220],smoke:.9},
  rope:{n:'Верёвка',burn:14,heat:0.72,flame:[255,166,74],core:[255,238,210],smoke:1.0},
  cloth:{n:'Ткань',burn:12,heat:0.66,flame:[255,143,70],core:[255,233,207],smoke:1.2},
  plastic:{n:'Пластик',burn:21,heat:1.28,flame:[143,214,255],core:[242,251,255],smoke:2.0},
  net:{n:'Сеть',burn:17,heat:0.88,flame:[255,192,106],core:[255,244,221],smoke:1.3},
  circuit:{n:'Плата',burn:11,heat:1.10,flame:[159,240,196],core:[240,255,246],smoke:2.2}
};
const KEYS=Object.keys(FUEL);
const isFuel=k=>!!FUEL[k];
const cl=(v,a,b)=>v<a?a:v>b?b:v;
const nowS=()=>performance.now()/1000;
const TAU=Math.PI*2;
const nz=x=>Math.sin(x)*.55+Math.sin(x*2.17+1.3)*.3+Math.sin(x*4.31+2.7)*.15;
const hs2=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const nameOf=k=>{const L=window.RaftLoot;return (L&&L.NAME&&L.NAME[k])||(FUEL[k]&&FUEL[k].n)||k;};
const relay=()=>!!(typeof NET!=='undefined'&&NET.on);
const guest=()=>relay()&&!NET.host;
const empty=()=>[null,null,null];
const units=c=>(c.slots||[]).reduce((s,x)=>s+(x?x.n:0),0);
const totalSec=c=>{let t=c.burn||0;for(const s of(c.slots||[]))if(s)t+=FUEL[s.k].burn*s.n;return t;};
const frac=c=>(c.cap>0?cl(totalSec(c)/c.cap,0,1):0);
const restock=c=>{c.cap=totalSec(c);};
const heatOf=c=>(c.lit&&c.kind&&FUEL[c.kind])?FUEL[c.kind].heat:0;
const fuelOf=c=>(c.kind&&FUEL[c.kind])?FUEL[c.kind]:FUEL.wood;

/* ---------- звуки: огонь ---------- */
R.sound('tileFeed',a=>{a.N(.16,1500,1.1,.22,'bandpass',420);a.T(140,.12,'triangle',.2,70);
  a.N(.1,2600,1.8,.09,'bandpass',1100,.05);});
R.sound('tileFireOn',a=>{a.T(96,.22,'sine',.2,54);a.N(.3,900,1,.22,'bandpass',300);
  a.N(.16,2600,1.4,.1,'bandpass',900,.06);});
R.sound('tileFireOut',a=>{a.N(.42,2400,.7,.26,'highpass',600);a.N(.3,600,1,.14,'lowpass',180,.06);});
R.sound('tileTakeBack',a=>{a.T(420,.08,'triangle',.14,260);a.N(.07,900,1.3,.1,'lowpass',320);});
R.sound('tileCrackle',a=>{
  const v=a.k|0,j=Math.random();
  if(v===0){
    a.N(.032,1750+j*950,2.2,.085,'bandpass',760);
    a.N(.018,3100+j*800,3.0,.045,'bandpass',1450,.012);
  }else if(v===1){
    a.N(.065,540+j*320,1.4,.08,'bandpass',240);
    a.T(135+j*45,.055,'triangle',.045,74,.008);
    a.N(.035,1400+j*500,2.0,.04,'bandpass',620,.025);
  }else if(v===2){
    a.N(.024,2900+j*1100,3.2,.055,'bandpass',1500);
    a.T(680+j*260,.025,'sine',.025,420);
  }else{
    a.T(76+j*20,.14,'sine',.09,38);
    a.N(.095,380+j*160,1.1,.08,'lowpass',150,.01);
    a.N(.04,1650+j*600,2.1,.035,'bandpass',700,.02);
  }
});

function fireIcon(c,r){
  c.save();c.lineJoin='round';
  c.strokeStyle='#4a3a2c';c.lineWidth=r*.2;c.lineCap='round';
  for(const s of[-1,1]){c.beginPath();c.moveTo(-r*.78,r*.34+s*r*.16);c.lineTo(r*.78,r*.3-s*r*.5);c.stroke();}
  const eg=c.createRadialGradient(0,r*.2,r*.06,0,r*.2,r*.7);
  eg.addColorStop(0,'rgba(255,196,107,.9)');eg.addColorStop(1,'rgba(201,53,26,0)');
  c.fillStyle=eg;c.beginPath();c.ellipse(0,r*.2,r*.7,r*.34,0,0,TAU);c.fill();
  const fg=c.createLinearGradient(0,-r,0,r*.3);
  fg.addColorStop(0,'#fff3d0');fg.addColorStop(.4,'#ff9a3c');fg.addColorStop(1,'#c9351a');
  c.fillStyle=fg;c.beginPath();
  c.moveTo(0,-r*1.02);
  c.bezierCurveTo(r*.56,-r*.36,r*.44,r*.16,r*.14,r*.34);
  c.quadraticCurveTo(0,r*.46,-r*.14,r*.34);
  c.bezierCurveTo(-r*.44,r*.16,-r*.56,-r*.36,0,-r*1.02);
  c.fill();
  c.fillStyle='rgba(255,252,236,.85)';
  c.beginPath();c.ellipse(0,r*.04,r*.13,r*.24,0,0,TAU);c.fill();
  c.restore();
}
function pullNext(c){
  const s=c.slots||[];
  for(let i=0;i<SLOTS;i++){
    const it=s[i];if(!it||it.n<=0)continue;
    it.n--;if(it.n<=0)s[i]=null;
    c.kind=it.k;c.burn=FUEL[it.k].burn;c.total=c.burn;return true;
  }
  c.kind=null;c.burn=0;c.total=0;return false;
}
function accepted(list,left){
  const tot={},back={};
  for(const it of list)tot[it.k]=(tot[it.k]||0)+it.n;
  for(const it of(left||[]))back[it.k]=(back[it.k]||0)+(it.n||0);
  const took={};for(const k in tot)took[k]=Math.max(0,tot[k]-(back[k]||0));
  return took;
}

/* ---------- панель инвентаря костра ---------- */
let panel=null,openKey=null,selSlot=0,timer=0,sig='',pendingUntil=0,actLock=0;
const busy=()=>performance.now()<pendingUntil;
function pending(){pendingUntil=performance.now()+(guest()?420:140);}
function fmt(sec){const s=Math.max(0,Math.ceil(sec)),m=Math.floor(s/60);return m>0?(m+' мин '+(s%60)+' с'):(s+' с');}
function style(){
  if(document.getElementById('fpStyle'))return;
  const st=document.createElement('style');st.id='fpStyle';
  st.textContent=`
#firePanel{position:fixed;left:50%;bottom:calc(78px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);
  width:min(360px,calc(100vw - 16px));z-index:17;display:none;flex-direction:column;overflow:hidden;border-radius:18px;
  background:linear-gradient(162deg,rgba(48,26,12,.84),rgba(10,26,40,.9) 58%,rgba(9,34,52,.84));
  border:1px solid rgba(255,164,72,.34);
  box-shadow:0 22px 56px rgba(0,10,20,.6),inset 0 1px 0 rgba(255,214,160,.2);
  backdrop-filter:blur(20px) saturate(180%);-webkit-backdrop-filter:blur(20px) saturate(180%);
  color:#f6ece0;font:600 13px/1.4 'Inter',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
#firePanel.on{display:flex}
#firePanel *{box-sizing:border-box}
.fpHead{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(255,164,72,.22);
  background:linear-gradient(135deg,rgba(255,154,46,.2),rgba(201,53,26,.08))}
.fpHead h3{margin:0;flex:1;min-width:0;font-size:14px;font-weight:700}
.fpHead .st{font-size:9px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;
  padding:2px 7px;border-radius:20px;background:rgba(255,154,46,.24);color:#ffd9a8;
  border:1px solid rgba(255,196,107,.36);white-space:nowrap}
.fpHead .st.off{background:rgba(159,196,114,.14);color:#bcd8e6;border-color:rgba(159,196,214,.26)}
.fpX{width:28px;height:28px;min-width:28px;border-radius:9px;border:1px solid rgba(255,214,160,.26);
  background:rgba(255,214,160,.1);color:#f6ece0;cursor:pointer;font-size:13px;padding:0}
.fpX:hover{background:rgba(255,154,46,.3);border-color:#ff9a2e}
.fpBody{padding:11px 12px;display:flex;flex-direction:column;gap:10px;max-height:min(52dvh,420px);overflow-y:auto;
  scrollbar-width:thin;scrollbar-color:#e0922f rgba(255,164,72,.12)}
.fpBody::-webkit-scrollbar{width:9px}
.fpBody::-webkit-scrollbar-track{background:rgba(255,164,72,.1);border-radius:5px}
.fpBody::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#ffc46b,#e0922f);border-radius:5px;border:2px solid rgba(14,26,36,.9)}
.fpBody::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,#ffe0b0,#f0a43c)}
.fpMeter{height:8px;border-radius:4px;background:rgba(4,18,30,.55);overflow:hidden}
.fpMeter i{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,#c9351a,#ff9a2e 55%,#ffe6a6);transition:width .25s linear}
.fpMeter.off i{background:linear-gradient(90deg,#4b6a78,#9fc4d6)}
.fpLine{font-size:11px;color:#e8cdb0;min-height:16px}
.fpLine b{color:#ffd08a;font-weight:700}
.fpLine .cur{font-size:10px;color:#c9a882}
.fpSlots{display:flex;gap:8px}
.fpSlot{flex:1;min-width:0;position:relative;height:74px;border-radius:13px;cursor:pointer;padding:6px 4px 4px;
  border:1px dashed rgba(255,214,160,.3);background:rgba(255,214,160,.06);
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:inherit;font:inherit}
.fpSlot:hover{border-color:#ff9a2e;background:rgba(255,154,46,.16)}
.fpSlot:disabled{cursor:default;opacity:.6}
.fpSlot.full{border-style:solid;border-color:rgba(255,164,72,.55);background:linear-gradient(160deg,rgba(255,154,46,.18),rgba(255,214,160,.05))}
.fpSlot.sel{border-color:#5fd0c8;box-shadow:0 0 0 2px rgba(95,208,200,.35)}
.fpSlot.burning{border-color:#ff9a2e;box-shadow:0 0 12px rgba(255,154,46,.35)}
.fpSlot canvas{width:30px;height:30px;display:block;pointer-events:none}
.fpSlot .n{font:800 10px 'Inter',system-ui;color:#2a1602;background:linear-gradient(135deg,#ffd28a,#e0922f);border-radius:8px;padding:0 5px;pointer-events:none}
.fpSlot .t{font-size:9px;color:#d9bfa4;pointer-events:none}
.fpSlot .idx{position:absolute;left:5px;top:4px;font:800 9px ui-monospace,monospace;color:#c9a882;pointer-events:none}
.fpSlot .empty{font-size:22px;opacity:.35;pointer-events:none}
.fpSec{font-size:9px;letter-spacing:.09em;text-transform:uppercase;color:#c9a882;font-weight:800}
.fpList{display:flex;flex-direction:column;gap:5px}
.fpRow{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:11px;
  border:1px solid rgba(255,214,160,.16);background:rgba(255,214,160,.05)}
.fpRow canvas{width:26px;height:26px;flex:0 0 auto}
.fpRow .nm{flex:1;min-width:0;font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fpRow .meta{font-size:9.5px;color:#c9a882;font-weight:700;white-space:nowrap}
.fpAdd{border:1px solid rgba(255,214,160,.28);background:rgba(255,154,46,.2);color:#ffe6c4;border-radius:9px;
  min-height:28px;padding:0 9px;font:800 11px 'Inter',system-ui;cursor:pointer}
.fpAdd:hover{background:linear-gradient(135deg,#ffdca6,#e0922f);color:#2a1602;border-color:transparent}
.fpAdd:disabled{opacity:.35;cursor:default}
.fpAdd.x5{padding:0 7px;font-size:10px}
.fpEmpty{font-size:11px;color:#c9a882;padding:8px;border:1px dashed rgba(255,214,160,.2);border-radius:11px;text-align:center}
.fpFoot{display:flex;gap:7px;padding:10px 12px;border-top:1px solid rgba(255,164,72,.2);background:rgba(8,20,30,.45)}
.fpBtn{flex:1;border:1px solid rgba(255,214,160,.26);background:rgba(255,214,160,.1);color:#f6ece0;border-radius:11px;
  min-height:36px;font:800 12px 'Inter',system-ui;cursor:pointer}
.fpBtn:hover{background:rgba(255,154,46,.26);border-color:#ff9a2e}
.fpBtn.hot{background:linear-gradient(135deg,#ffdca6,#e0922f);color:#2a1602;border-color:transparent}
.fpBtn.cool{background:linear-gradient(135deg,#9fe0ff,#2fa8e0);color:#04283c;border-color:transparent}
.fpBtn:disabled{opacity:.4;cursor:default}
@media (max-width:420px){.fpSlot{height:68px}.fpSlot canvas{width:26px;height:26px}}`;
  document.head.appendChild(st);
}
function iconCv(k,size){
  const cv=document.createElement('canvas');
  const d=Math.min(devicePixelRatio||1,2);
  cv.width=Math.round(size*d);cv.height=Math.round(size*d);
  cv.style.width=size+'px';cv.style.height=size+'px';
  const c=cv.getContext('2d');c.setTransform(d,0,0,d,0,0);c.translate(size/2,size/2);
  const L=window.RaftLoot;
  if(L&&typeof L.icon==='function'){try{L.icon(c,k,size/2-3,undefined);}catch(e){}}
  return cv;
}
function send(mode){
  if(!openKey)return;
  const[a,b]=R.xy(openKey);pending();R.sendAction(a,b,mode);sig='';refresh(true);
}
function build(){
  if(panel)return panel;
  style();
  const el=document.createElement('div');el.id='firePanel';
  el.innerHTML='<div class="fpHead"><h3>🔥 Костёр</h3><span class="st" id="fpState">—</span>'+
    '<button class="fpX" id="fpClose" type="button" aria-label="Закрыть">✕</button></div>'+
    '<div class="fpBody"><div class="fpLine" id="fpNow">—</div>'+
    '<div class="fpMeter" id="fpMeter"><i id="fpBar"></i></div>'+
    '<div class="fpSlots" id="fpSlots"></div>'+
    '<div class="fpSec">Чем заправить · клик по слоту выбирает его</div>'+
    '<div class="fpList" id="fpList"></div></div>'+
    '<div class="fpFoot"><button class="fpBtn" id="fpToggle" type="button">Разжечь</button>'+
    '<button class="fpBtn" id="fpClear" type="button">Забрать всё</button></div>';
  document.body.appendChild(el);
  el.addEventListener('pointerdown',e=>e.stopPropagation());
  el.querySelector('#fpClose').onclick=()=>close();
  el.querySelector('#fpToggle').onclick=()=>{if(!busy())send('fireToggle');};
  el.querySelector('#fpClear').onclick=()=>{if(!busy())send('fireClear');};
  panel={el,state:el.querySelector('#fpState'),now:el.querySelector('#fpNow'),
    meter:el.querySelector('#fpMeter'),bar:el.querySelector('#fpBar'),
    slots:el.querySelector('#fpSlots'),list:el.querySelector('#fpList'),
    toggle:el.querySelector('#fpToggle'),clear:el.querySelector('#fpClear')};
  return panel;
}
function open(k){
  build();openKey=k;selSlot=0;sig='';pendingUntil=0;
  panel.el.classList.add('on');refresh(true);
  if(!timer)timer=setInterval(()=>refresh(false),160);
}
function close(){
  openKey=null;pendingUntil=0;
  if(panel)panel.el.classList.remove('on');
  if(timer){clearInterval(timer);timer=0;}
}
function refresh(force){
  if(!openKey||!panel)return;
  const c=R.cellAt(openKey),p=(typeof ME!=='undefined')?ME:null;
  if(!c||c.type!=='fire'||!p||(typeof mode!=='undefined'&&mode!=='play')||!R.nearCell(openKey,96)){close();return;}
  const pend=busy(),inv=window.RaftInv,counts={};
  for(const k of KEYS)counts[k]=inv&&inv.countAll?inv.countAll(k):0;
  const lit=c.lit&&c.burn>0,u=units(c),left=totalSec(c),f=frac(c);
  const s=[c.slots.map(x=>x?x.k+':'+x.n:'-').join(','),Math.round(left),c.kind||'-',c.lit,selSlot,pend?1:0,
    KEYS.map(k=>counts[k]).join(',')].join('|');
  if(!force&&s===sig)return;
  sig=s;
  panel.state.textContent=lit?'горит':'потух';
  panel.state.className='st'+(lit?'':' off');
  panel.now.innerHTML=(u||c.burn>0)
    ?('До затухания <b>'+fmt(left)+'</b>'+(lit&&c.kind?' <span class="cur">· сейчас '+nameOf(c.kind)+'</span>':''))
    :'Печь пуста — положи топливо в слоты';
  panel.meter.classList.toggle('off',!lit);
  panel.bar.style.width=(f>0?Math.max(2.5,f*100):0)+'%';
  panel.slots.textContent='';
  for(let i=0;i<SLOTS;i++){
    const sl=c.slots[i],b=document.createElement('button');
    b.type='button';
    b.className='fpSlot'+(sl?' full':'')+(i===selSlot?' sel':'')+((lit&&i===0&&sl)?' burning':'');
    b.disabled=pend;
    const idx=document.createElement('span');idx.className='idx';idx.textContent=String(i+1);b.appendChild(idx);
    if(sl){
      b.appendChild(iconCv(sl.k,30));
      const n=document.createElement('span');n.className='n';n.textContent='×'+sl.n;b.appendChild(n);
      const t=document.createElement('span');t.className='t';t.textContent=FUEL[sl.k].burn+' с/шт';b.appendChild(t);
      b.title=nameOf(sl.k)+' — клик вернёт одну штуку, ПКМ — весь слот';
    }else{
      const e=document.createElement('span');e.className='empty';e.textContent='+';b.appendChild(e);
      const t=document.createElement('span');t.className='t';t.textContent='пусто';b.appendChild(t);
    }
    b.onclick=()=>{selSlot=i;if(sl&&!busy())send('fireTake~'+i+'~1');else{sig='';refresh(true);}};
    b.oncontextmenu=e=>{e.preventDefault();selSlot=i;if(sl&&!busy())send('fireTake~'+i+'~0');else{sig='';refresh(true);}};
    panel.slots.appendChild(b);
  }
  panel.list.textContent='';
  const avail=KEYS.filter(k=>counts[k]>0);
  if(!avail.length){
    const e=document.createElement('div');e.className='fpEmpty';
    e.textContent='В инвентаре нет горючего. Подойдёт доска, лист, верёвка, ткань, пластик, сеть или плата.';
    panel.list.appendChild(e);
  }
  for(const k of avail){
    const row=document.createElement('div');row.className='fpRow';
    row.appendChild(iconCv(k,26));
    const nm=document.createElement('div');nm.className='nm';nm.textContent=nameOf(k);row.appendChild(nm);
    const meta=document.createElement('div');meta.className='meta';
    meta.textContent=counts[k]+' шт · '+FUEL[k].burn+' с';row.appendChild(meta);
    const one=document.createElement('button');one.type='button';one.className='fpAdd';one.textContent='+1';
    one.disabled=pend;one.onclick=()=>{if(!busy())send('fireAdd~'+selSlot+'~'+k+'~1');};row.appendChild(one);
    if(counts[k]>1){
      const five=document.createElement('button');five.type='button';five.className='fpAdd x5';five.textContent='+5';
      five.disabled=pend;five.onclick=()=>{if(!busy())send('fireAdd~'+selSlot+'~'+k+'~5');};row.appendChild(five);
    }
    panel.list.appendChild(row);
  }
  panel.toggle.textContent=lit?'Погасить':'Разжечь';
  panel.toggle.className='fpBtn '+(lit?'cool':'hot');
  panel.toggle.disabled=pend||(!lit&&!u);
  panel.clear.disabled=pend||!u;
}
addEventListener('keydown',e=>{if(e.code==='Escape'&&openKey){e.stopPropagation();close();}},true);

/* ============================================================
   ОТРИСОВКА ОГНЯ (ДОСКИ + РВАНЫЙ КУСОК МЕТАЛЛА ИЗ МУСОРА + ОЧАГ)
   ============================================================ */
function fallbackPlanks(g,tx,ty,ts,t){
  const half=ts/2,ph=ts/4;
  const rpo=(typeof RPO!=='undefined'&&RPO)?RPO:null;
  const lightPhase=t*1.35+(rpo?(rpo.a||0)*26:0);
  for(let i=0;i<4;i++){
    const h=hs2(tx*4+i,ty*7+i*3);
    g.fillStyle='hsl('+(26+h*8)+','+(42+h*10)+'%,'+(30+h*12)+'%)';
    g.fillRect(-half,-half+i*ph,ts,ph);
    g.fillStyle='rgba(255,220,170,.14)';g.fillRect(-half,-half+i*ph,ts,1.5);
    g.fillStyle='rgba(30,15,5,.55)';g.fillRect(-half,-half+i*ph+ph-1.3,ts,1.3);
  }
  const band=Math.sin((tx*ts+ty*ts)*.012-lightPhase);
  if(band>.25){
    g.fillStyle='rgba(255,236,196,'+((band-.25)*.16).toFixed(3)+')';
    g.fillRect(-half,-half,ts,ts);
  }else if(band<-.35){
    g.fillStyle='rgba(12,32,48,'+((-band-.35)*.14).toFixed(3)+')';
    g.fillRect(-half,-half,ts,ts);
  }
  g.fillStyle='#3a3e42';
  [[4,3],[ts-4,3],[4,ts-3],[ts-4,ts-3]].forEach(p=>{
    g.beginPath();g.arc(-half+p[0],-half+p[1],1.5,0,TAU);g.fill();
  });
  g.strokeStyle='rgba(30,15,5,.6)';g.lineWidth=1;
  g.strokeRect(-half+.5,-half+.5,ts-1,ts-1);
}
function baseDeck(g,ctx){
  const ts=ctx.TS||44,t=ctx.time||0;
  const sec=window.RaftSection;
  if(sec&&typeof sec.drawPlanksTo==='function')sec.drawPlanksTo(g,ctx.tx,ctx.ty,ts,t);
  else fallbackPlanks(g,ctx.tx,ctx.ty,ts,t);
}
function scrapPlatePath(g,half,sd,ox,oy){
  const w=half*.84,h=half*.66;
  const j=(idx,amp)=>(hs2(sd,idx+200)-.5)*2*amp;
  const pts=[
    [-w+j(1,1.3), -h+j(2,1.1)],
    [-w*.35+j(3,1.1), -h-j(4,1.2)],
    [w*.22+j(5,1.2), -h+j(6,1.1)],
    [w-j(7,1.4), -h*.72+j(8,1.2)],
    [w+j(9,1.1), -h*.08+j(10,1.2)],
    [w-j(11,1.5), h*.78+j(12,1.1)],
    [w*.38+j(13,1.2), h+j(14,1.1)],
    [-w*.26+j(15,1.1), h-j(16,1.2)],
    [-w+j(17,1.2), h*.65-j(18,1.3)],
    [-w-j(19,1.0), -h*.12+j(20,1.1)]
  ];
  g.beginPath();
  for(let i=0;i<pts.length;i++){
    const[px,py]=pts[i];
    if(i===0)g.moveTo(ox+px,oy+py);
    else g.lineTo(ox+px,oy+py);
  }
  g.closePath();
  return pts;
}
function metalPlate(g,half,sd,lit,heat,t){
  const w=half*.84,h=half*.66,cy=3.2;
  g.save();

  /* тень от неровного листа на досках */
  g.fillStyle='rgba(6,10,15,.46)';
  scrapPlatePath(g,half,sd,.7,cy+1.6);
  g.fill();

  /* толщина/торец обрезка металла */
  g.fillStyle='#1f2328';
  scrapPlatePath(g,half,sd,0,cy+1.0);
  g.fill();

  /* сам кусок рваного металла со сколами и потёртостями */
  const pts=scrapPlatePath(g,half,sd,0,cy);
  const pg=g.createLinearGradient(-w,cy-h,w,cy+h);
  pg.addColorStop(0,'#757c85');
  pg.addColorStop(.48,'#4f565f');
  pg.addColorStop(1,'#31363d');
  g.fillStyle=pg;
  g.fill();

  /* сколотые выемки по краю (как отломанный край обшивки) */
  g.save();
  g.clip();
  for(let i=0;i<5;i++){
    const p=pts[(i*2+1)%pts.length];
    const chipR=1.3+hs2(sd,i+230)*1.4;
    g.fillStyle='rgba(24,27,32,.62)';
    g.beginPath();g.arc(p[0],p[1],chipR,0,TAU);g.fill();
  }

  /* царапины и потертости на металле */
  for(let i=0;i<6;i++){
    const sx=(-w*.65)+hs2(sd,i+240)*w*1.3;
    const sy=cy+(-h*.6)+hs2(sd,i+250)*h*1.2;
    const len=2.5+hs2(sd,i+260)*4.5;
    const ang=(hs2(sd,i+270)-.5)*1.2;
    g.strokeStyle=i%2?'rgba(218,226,236,.22)':'rgba(20,23,27,.36)';
    g.lineWidth=.65;
    g.beginPath();
    g.moveTo(sx,sy);
    g.lineTo(sx+Math.cos(ang)*len,sy+Math.sin(ang)*len);
    g.stroke();
  }

  /* прогрев пластины под огнём */
  if(lit&&heat>.02){
    const pulse=.75+.25*Math.sin(t*3.8);
    const hg=g.createRadialGradient(0,cy,.8,0,cy,w*.88);
    hg.addColorStop(0,'rgba(255,112,34,'+(.25*heat*pulse).toFixed(3)+')');
    hg.addColorStop(.65,'rgba(190,62,18,'+(.11*heat).toFixed(3)+')');
    hg.addColorStop(1,'rgba(190,62,18,0)');
    g.fillStyle=hg;
    g.beginPath();g.ellipse(0,cy,w*.88,h*.84,0,0,TAU);g.fill();
  }
  g.restore();

  /* рваный контур и светлый скол по кромке */
  scrapPlatePath(g,half,sd,0,cy);
  g.strokeStyle='rgba(16,19,23,.82)';
  g.lineWidth=.9;
  g.stroke();

  g.strokeStyle='rgba(206,216,226,.25)';
  g.lineWidth=.55;
  scrapPlatePath(g,half*.96,sd,-.35,cy-.35);
  g.stroke();

  /* старые заклёпки по углам */
  const corners=[
    [-w+2.8, cy-h+2.4],
    [w-3.0,  cy-h+2.6],
    [w-3.1,  cy+h-2.5],
    [-w+2.9, cy+h-2.4]
  ];
  for(let i=0;i<corners.length;i++){
    const[vx,vy]=corners[i];
    g.fillStyle='rgba(15,18,22,.68)';
    g.beginPath();g.arc(vx+.25,vy+.35,.9,0,TAU);g.fill();
    g.fillStyle='rgba(218,226,236,.52)';
    g.beginPath();g.arc(vx-.2,vy-.2,.68,0,TAU);g.fill();
  }

  g.restore();
}
function scorch(g,half,lit,heat){
  const sg=g.createRadialGradient(0,2.8,1.0,0,3.0,half*.76);
  const a0=cl(.48+heat*.16,0,.72);
  sg.addColorStop(0,'rgba(16,10,6,'+a0.toFixed(2)+')');
  sg.addColorStop(.52,'rgba(24,16,10,'+(a0*.65).toFixed(2)+')');
  sg.addColorStop(.82,'rgba(32,21,13,'+(a0*.22).toFixed(2)+')');
  sg.addColorStop(1,'rgba(32,21,13,0)');
  g.fillStyle=sg;
  g.beginPath();g.ellipse(0,3.2,half*.76,half*.50,0,0,TAU);g.fill();
}
function stones(g,half,sd,lit,heat,t){
  const N=8;
  for(let i=0;i<N;i++){
    const a=(i/N)*TAU+(hs2(sd,i)-.5)*.38;
    const rr=half*(.56+hs2(sd,i+20)*.13);
    const x=Math.cos(a)*rr,y=Math.sin(a)*rr*.62+3.2;
    const w=2.5+hs2(sd,i+40)*1.9,h=1.9+hs2(sd,i+60)*1.25;
    const rot=a+Math.PI/2+(hs2(sd,i+80)-.5)*.55;
    const dent=(hs2(sd,i+95)-.5)*.35;
    g.save();g.translate(x,y);g.rotate(rot);

    g.fillStyle='rgba(7,11,15,.44)';
    g.beginPath();g.ellipse(.4,1.1,w*1.06,h*1.02,0,0,TAU);g.fill();

    const sg=g.createLinearGradient(-w,-h*1.1,w*.8,h*1.1);
    const toneShift=(hs2(sd,i+12)-.5)*16;
    sg.addColorStop(0,'rgb('+(112+toneShift|0)+','+(108+toneShift|0)+','+(102+toneShift|0)+')');
    sg.addColorStop(.52,'rgb('+(78+toneShift|0)+','+(76+toneShift|0)+','+(72+toneShift|0)+')');
    sg.addColorStop(1,'rgb('+(46+toneShift|0)+','+(45+toneShift|0)+','+(42+toneShift|0)+')');
    g.fillStyle=sg;
    g.beginPath();
    g.moveTo(-w*.96,.12*h);
    g.quadraticCurveTo(-w*.85,-h*.95,-w*.15,-h*(.95+dent*.2));
    g.quadraticCurveTo(w*.62,-h*.88,w*.98,-.15*h);
    g.quadraticCurveTo(w*.82,h*.82,.08*w,h*(.92-dent*.15));
    g.quadraticCurveTo(-w*.78,h*.84,-w*.96,.12*h);
    g.closePath();g.fill();

    g.strokeStyle='rgba(15,14,12,.68)';g.lineWidth=.75;g.stroke();

    if(hs2(sd,i+55)>.32){
      g.strokeStyle='rgba(20,19,17,.45)';g.lineWidth=.55;
      g.beginPath();
      g.moveTo(-w*.35,-h*.25);
      g.lineTo(w*.05,h*.08);
      g.lineTo(w*.32,-h*.05);
      g.stroke();
    }

    g.fillStyle='rgba(225,224,214,.18)';
    g.beginPath();g.ellipse(-w*.25,-h*.38,w*.36,h*.22,-.35,0,TAU);g.fill();

    if(lit){
      const toC=Math.atan2(-y,-x)-rot;
      const warm=(.12+.18*heat)*(.65+.35*Math.sin(t*4.6+i*1.7));
      g.fillStyle='rgba(255,134,48,'+warm.toFixed(3)+')';
      g.beginPath();
      g.ellipse(Math.cos(toC)*w*.52,Math.sin(toC)*h*.52,w*.48,h*.38,toC,0,TAU);
      g.fill();
    }
    g.restore();
  }
}
function charLogs(g,half,sd,lit,heat,t){
  const logs=[
    [-half*.50,4.6,half*.40,1.2,3.0],
    [-half*.38,1.4,half*.44,4.9,2.7],
    [-half*.14,5.8,half*.30,2.8,2.1]
  ];
  for(let i=0;i<logs.length;i++){
    const[x0,y0,x1,y1,w]=logs[i];
    const dx=x1-x0,dy=y1-y0,L=Math.hypot(dx,dy)||1;
    const nx=-dy/L,ny=dx/L;
    const midX=(x0+x1)*.5+nx*(hs2(sd,i+3)-.5)*1.5;
    const midY=(y0+y1)*.5+ny*(hs2(sd,i+11)-.5)*1.5;

    g.save();g.lineCap='round';

    g.strokeStyle='rgba(6,10,14,.46)';g.lineWidth=w+1.5;
    g.beginPath();g.moveTo(x0+.7,y0+1.3);g.quadraticCurveTo(midX+.7,midY+1.3,x1+.7,y1+1.3);g.stroke();

    const lg=g.createLinearGradient(x0,y0-w,x1,y1+w);
    if(lit){
      lg.addColorStop(0,'#3b281b');
      lg.addColorStop(.52,'#21160f');
      lg.addColorStop(1,'#100b07');
    }else{
      lg.addColorStop(0,'#69523c');
      lg.addColorStop(.55,'#4c3b2b');
      lg.addColorStop(1,'#2d251f');
    }
    g.strokeStyle=lg;g.lineWidth=w;
    g.beginPath();g.moveTo(x0,y0);g.quadraticCurveTo(midX,midY,x1,y1);g.stroke();

    g.strokeStyle=lit?'rgba(145,105,72,.24)':'rgba(176,148,116,.28)';
    g.lineWidth=.6;
    g.beginPath();g.moveTo(x0+nx*w*.22,y0+ny*w*.22);
    g.quadraticCurveTo(midX+nx*w*.22,midY+ny*w*.22,x1+nx*w*.22,y1+ny*w*.22);g.stroke();
    g.beginPath();g.moveTo(x0-nx*w*.24,y0-ny*w*.24);
    g.quadraticCurveTo(midX-nx*w*.24,midY-ny*w*.24,x1-nx*w*.24,y1-ny*w*.24);g.stroke();

    g.fillStyle=lit?'#6e4d32':'#9e7b56';
    g.beginPath();g.ellipse(x0,y0,w*.34,w*.52,Math.atan2(dy,dx),0,TAU);g.fill();
    g.strokeStyle='#23150b';g.lineWidth=.55;g.stroke();

    if(lit){
      for(let k2=0;k2<3;k2++){
        const f=.24+k2*.26;
        const px=x0+dx*f,py=y0+dy*f;
        const pulse=.35+.65*Math.abs(Math.sin(t*(1.9+k2*.85)+sd+i*2.3+k2));
        g.strokeStyle='rgba(255,'+(115+95*pulse|0)+',38,'+(.25+.45*pulse*heat).toFixed(3)+')';
        g.lineWidth=.85;
        g.beginPath();g.moveTo(px-w*.24,py-w*.28);g.lineTo(px+w*.24,py+w*.28);g.stroke();
      }
      const eg=g.createRadialGradient(x1,y1,.2,x1,y1,w*1.5);
      eg.addColorStop(0,'rgba(255,148,54,'+(.36*heat).toFixed(3)+')');
      eg.addColorStop(1,'rgba(201,53,26,0)');
      g.fillStyle=eg;g.beginPath();g.arc(x1,y1,w*1.5,0,TAU);g.fill();
    }
    g.restore();
  }
}
function ashBed(g,half,sd,lit){
  const ag=g.createRadialGradient(0,3.4,.5,0,3.4,half*.58);
  if(lit){
    ag.addColorStop(0,'#463326');
    ag.addColorStop(.55,'#2e2219');
    ag.addColorStop(1,'#1a140f');
  }else{
    ag.addColorStop(0,'#6f6c66');
    ag.addColorStop(.55,'#52504b');
    ag.addColorStop(1,'#363430');
  }
  g.fillStyle=ag;
  g.beginPath();g.ellipse(0,3.4,half*.58,half*.36,0,0,TAU);g.fill();

  for(let i=0;i<18;i++){
    const a=hs2(sd,i+7)*TAU,rr=hs2(sd,i+17)*half*.5;
    const x=Math.cos(a)*rr,y=3.4+Math.sin(a)*rr*.54;
    g.fillStyle=lit?'rgba(138,108,82,.38)':'rgba(192,189,182,.36)';
    g.beginPath();g.arc(x,y,.35+hs2(sd,i+27)*.65,0,TAU);g.fill();
  }
}
function coals(g,half,sd,heat,t){
  g.save();
  g.globalCompositeOperation='lighter';
  for(let i=0;i<12;i++){
    const a=hs2(sd,i+41)*TAU,rr=hs2(sd,i+53)*half*.4;
    const x=Math.cos(a)*rr,y=3.2+Math.sin(a)*rr*.5;
    const pulse=.28+.72*Math.pow(Math.abs(Math.sin(t*(1.4+hs2(sd,i+67)*2.2)+i*1.9)),1.7);
    const e=pulse*heat;
    if(e<=.02)continue;
    const rad=1.3+hs2(sd,i+79)*1.45;
    const cg=g.createRadialGradient(x,y,.15,x,y,rad*2.5);
    cg.addColorStop(0,'rgba(255,'+(205+40*e|0)+','+(125+80*e|0)+','+(.46*e).toFixed(3)+')');
    cg.addColorStop(.42,'rgba(255,'+(115+60*e|0)+',28,'+(.28*e).toFixed(3)+')');
    cg.addColorStop(1,'rgba(150,26,10,0)');
    g.fillStyle=cg;g.beginPath();g.arc(x,y,rad*2.5,0,TAU);g.fill();
    g.fillStyle='rgba(255,'+(230+20*e|0)+','+(175+55*e|0)+','+(.45*e).toFixed(3)+')';
    g.beginPath();g.arc(x,y,rad*.42,0,TAU);g.fill();
  }
  g.restore();
}
function tongue(g,x0,y0,w,h,sway,curl){
  const tipX=x0+sway,tipY=y0-h;
  g.beginPath();
  g.moveTo(x0-w/2,y0);
  g.bezierCurveTo(x0-w*.64+curl,y0-h*.35,tipX-w*.28,y0-h*.76,tipX,tipY);
  g.bezierCurveTo(tipX+w*.28,y0-h*.76,x0+w*.64+curl,y0-h*.35,x0+w/2,y0);
  g.closePath();
}
function flames(g,half,sd,heat,t,F){
  const base=2.8;
  const H0=11+heat*14;
  g.save();
  g.globalCompositeOperation='lighter';
  const layers=[
    {n:4,w:8.8,h:1.02,a:.16,col:[255,82,24]},
    {n:3,w:6.0,h:.86,a:.23,col:F.flame},
    {n:2,w:3.5,h:.64,a:.32,col:[255,216,134]},
    {n:1,w:2.0,h:.42,a:.42,col:F.core}
  ];
  for(let li=0;li<layers.length;li++){
    const L=layers[li];
    for(let i=0;i<L.n;i++){
      const ph=sd*3+i*2.3+li*1.1;
      const flick=.70+.30*nz(t*(5.2+li*1.6)+ph);
      const h=H0*L.h*flick;
      const w=L.w*(.78+.22*nz(t*3.1+ph*1.7));
      const x0=(i-(L.n-1)/2)*(2.2+li*.35)+nz(t*1.9+ph)*1.0;
      const sway=nz(t*(2.4+li*.6)+ph)*3.4*(1+li*.2);
      const curl=nz(t*4.2+ph*2)*1.15;
      const c=L.col;
      const fg=g.createLinearGradient(x0,base,x0+sway,base-h);
      fg.addColorStop(0,'rgba('+c[0]+','+c[1]+','+c[2]+','+(L.a*heat*.48).toFixed(3)+')');
      fg.addColorStop(.32,'rgba('+c[0]+','+c[1]+','+c[2]+','+(L.a*heat).toFixed(3)+')');
      fg.addColorStop(.74,'rgba('+c[0]+','+Math.max(0,c[1]-42)+','+Math.max(0,c[2]-52)+','+(L.a*heat*.56).toFixed(3)+')');
      fg.addColorStop(1,'rgba('+c[0]+','+Math.max(0,c[1]-95)+',18,0)');
      g.fillStyle=fg;
      tongue(g,x0,base,w,h,sway,curl);
      g.fill();
    }
  }
  const bg=g.createRadialGradient(0,base,.3,0,base,4.6);
  bg.addColorStop(0,'rgba(155,205,255,'+(.15*heat).toFixed(3)+')');
  bg.addColorStop(1,'rgba(90,150,255,0)');
  g.fillStyle=bg;g.beginPath();g.ellipse(0,base,4.6,2.1,0,0,TAU);g.fill();
  g.restore();
}
function sparks(g,half,sd,heat,t){
  g.save();
  g.globalCompositeOperation='lighter';
  for(let i=0;i<7;i++){
    const sp=.5+hs2(sd,i+91)*.75;
    const u=((t*sp+hs2(sd,i+101))%1);
    const rise=u*(16+heat*15);
    const x=nz(t*2.2+i*2.7+sd)*(2.4+u*5.8);
    const y=2.2-rise;
    const a=(1-u)*(1-u)*heat;
    if(a<=.02)continue;
    const r=.5+(1-u)*.85;
    const cg=g.createRadialGradient(x,y,0,x,y,r*2.7);
    cg.addColorStop(0,'rgba(255,238,194,'+(a*.82).toFixed(3)+')');
    cg.addColorStop(.45,'rgba(255,150,58,'+(a*.46).toFixed(3)+')');
    cg.addColorStop(1,'rgba(201,53,26,0)');
    g.fillStyle=cg;g.beginPath();g.arc(x,y,r*2.7,0,TAU);g.fill();
  }
  g.restore();
}
function smoke(g,half,sd,amount,t,dark){
  if(amount<=.02)return;
  g.save();
  for(let i=0;i<5;i++){
    const sp=.2+hs2(sd,i+111)*.15;
    const u=((t*sp+hs2(sd,i+121))%1);
    const rise=u*(30+amount*14);
    const x=nz(t*.75+i*2.1+sd)*(2.8+u*7.5);
    const y=-4-rise;
    const a=(1-u)*u*4*amount*.09;
    if(a<=.006)continue;
    const r=2.3+u*(5.8+amount*2.7);
    const tone=dark?[52,56,60]:[124,132,138];
    const cg=g.createRadialGradient(x,y,0,x,y,r);
    cg.addColorStop(0,'rgba('+tone[0]+','+tone[1]+','+tone[2]+','+a.toFixed(3)+')');
    cg.addColorStop(1,'rgba('+tone[0]+','+tone[1]+','+tone[2]+',0)');
    g.fillStyle=cg;g.beginPath();g.arc(x,y,r,0,TAU);g.fill();
  }
  g.restore();
}
function shimmer(g,half,sd,heat,t){
  if(heat<=.05)return;
  g.save();
  g.globalCompositeOperation='lighter';
  for(let i=0;i<3;i++){
    const x=(i-1)*3.0+nz(t*1.3+i*2+sd)*1.4;
    const h=13+heat*8;
    const lg=g.createLinearGradient(x,2,x,2-h);
    lg.addColorStop(0,'rgba(255,200,140,'+(.045*heat).toFixed(3)+')');
    lg.addColorStop(1,'rgba(255,200,140,0)');
    g.fillStyle=lg;
    g.beginPath();g.roundRect(x-1.3,2-h,2.6,h,1.3);g.fill();
  }
  g.restore();
}
function lightSpill(g,half,heat,t,flick){
  if(heat<=.02)return;
  g.save();
  g.globalCompositeOperation='lighter';
  const rad=half*2.7;
  const lg=g.createRadialGradient(0,1,2,0,1,rad);
  lg.addColorStop(0,'rgba(255,168,86,'+(.14*heat*flick).toFixed(3)+')');
  lg.addColorStop(.42,'rgba(226,116,44,'+(.065*heat).toFixed(3)+')');
  lg.addColorStop(1,'rgba(180,70,26,0)');
  g.fillStyle=lg;g.beginPath();g.arc(0,1,rad,0,TAU);g.fill();
  g.restore();
}

/* ---------- дескриптор ---------- */
R.register({
  id:'fire',
  item:'raft_fire',
  mode:'fire',
  name:'Костёр',
  desc:'Печь с тремя слотами топлива. Клик по костру открывает инвентарь. Греет всех рядом и отпугивает чаек.',
  cost:{wood:6,scrap:2,cloth:1},
  btn:'Собрать',
  color:'255,154,46',
  reach:84,
  placedMsg:'🔥 Костёр поставлен — кликни по нему, чтобы заложить топливо',
  icon:fireIcon,

  cell(){return {slots:empty(),burn:0,total:0,cap:0,kind:null,lit:0,ember:0,snd:0,seed:Math.random()*9};},
  refund(c){
    const out=[{k:'raft_fire',n:1}];
    for(const s of(c.slots||[]))if(s&&s.n>0)out.push({k:s.k,n:s.n});
    return out;
  },
  canBreak(){return true;},
  onRemove(c,ctx){if(openKey&&ctx&&ctx.k===openKey)close();},

  click(c,ctx){
    if(openKey===ctx.k){close();return true;}
    open(ctx.k);
    return true;
  },

  status(c){
    const lit=c.lit&&c.burn>0;
    if(lit)return{text:fmt(totalSec(c)),tone:'hot'};
    if(units(c))return{text:'готов',tone:''};
    return{text:'пусто',tone:'off'};
  },

  globalTick(){if(openKey){const c=R.cellAt(openKey);if(!c||c.type!=='fire')close();}},

  tick(c,dt,ctx){
    if(!c.slots)c.slots=empty();
    if(ctx.host){
      if(c.lit){
        if(!(c.burn>0)&&!pullNext(c)){c.lit=0;c.ember=1;c.cap=0;}
        else{
          c.burn=Math.max(0,c.burn-dt);
          if(c.burn<=0&&!pullNext(c)){c.lit=0;c.ember=1;c.kind=null;c.cap=0;}
        }
      }
    }else if(c.lit&&c.burn>0)c.burn=Math.max(0,c.burn-dt);
    c.ember=Math.max(0,(c.ember||0)-dt*.25);
    const left=totalSec(c);
    if(!(c.cap>0)&&left>0)c.cap=left;
    if(c.cap>0&&left>c.cap)c.cap=left;

    const lit=c.lit&&c.burn>0,heat=heatOf(c);
    c.snd=(c.snd||0)-dt;
    if(lit&&c.snd<=0&&typeof sfxAt==='function'){
      const roll=Math.random();
      const variant=roll<.04?3:(roll<.46?0:(roll<.82?1:2));
      sfxAt('tileCrackle',variant,.34+heat*.36,ctx.world.x,ctx.world.y,'world',false);
      c.snd=(.55+Math.random()*.8)/(.72+heat*.48);
    }else if(!lit&&c.snd<=0){
      c.snd=.6;
    }

    const p=ctx.me;
    if(p&&!p.dead&&!p.eaten&&heat>0){
      const d=Math.hypot(p.x-ctx.world.x,p.y-ctx.world.y),rad=WARM_R*(.7+heat*.4);
      if(d<rad)p.cold=Math.max(0,(p.cold||0)-WARM*heat*(1-d/rad)*dt);
    }
    if(ctx.host&&heat>0){
      const ES=window.EnemySystem;
      if(ES&&Array.isArray(ES.mobs)){
        for(const m of ES.mobs){
          if(!m||m.dead||m.type!=='gull')continue;
          if(Math.hypot(m.x-ctx.world.x,m.y-ctx.world.y)>GULL_R)continue;
          if(m.custom){
            m.custom.on=null;
            m.custom.landing=false;
            m.custom.goal={x:ctx.world.x+(m.x-ctx.world.x)*4,y:ctx.world.y+(m.y-ctx.world.y)*4};
          }
          m.state='fly';
        }
      }
    }
  },

  action(act,c,ctx){
    if(!c.slots)c.slots=empty();
    const t=nowS();
    if(t<actLock)return false;
    const w=ctx.world;

    if(act==='fireAdd'){
      const i=parseInt(ctx.args[0],10),k=ctx.args[1];
      let want=Math.max(1,parseInt(ctx.args[2],10)||1);
      if(!(i>=0&&i<SLOTS)||!isFuel(k))return false;
      const sl=c.slots[i];
      if(sl&&sl.k!==k){
        if(ctx.mine&&typeof toast==='function')toast('В этом слоте уже '+nameOf(sl.k));
        if(typeof sfx==='function')sfx('no');return false;
      }
      const room=SLOT_CAP-(sl?sl.n:0);
      if(room<=0){
        if(ctx.mine&&typeof toast==='function')toast('Слот полон ('+SLOT_CAP+' шт)');
        if(typeof sfx==='function')sfx('no');return false;
      }
      want=Math.min(want,room,ctx.countOf(k));
      if(want<=0){
        if(ctx.mine&&typeof toast==='function')toast('Нет «'+nameOf(k)+'» в инвентаре');
        if(typeof sfx==='function')sfx('no');return false;
      }
      if(!ctx.takeFrom(ctx.from,k,want))return false;
      c.slots[i]={k,n:(sl?sl.n:0)+want};
      restock(c);actLock=t+.12;
      if(typeof sfxAt==='function')sfxAt('tileFeed',null,.7,w.x,w.y,'world',relay());
      if(typeof burstAt==='function')burstAt(w.x,w.y-4,'#ffb347',6,58,.4);
      if(ctx.mine&&typeof toast==='function')toast('🔥 В слот '+(i+1)+': '+nameOf(k)+' ×'+want);
      return true;
    }

    if(act==='fireTake'){
      const i=parseInt(ctx.args[0],10);
      if(!(i>=0&&i<SLOTS))return false;
      const sl=c.slots[i];
      if(!sl||sl.n<=0){c.slots[i]=null;return false;}
      let want=parseInt(ctx.args[1],10);
      if(!isFinite(want)||want<=0)want=sl.n;
      want=Math.min(want,sl.n);
      const list=[{k:sl.k,n:want}];
      const took=accepted(list,ctx.give(ctx.from,list))[sl.k]||0;
      if(took<=0){
        if(ctx.mine&&typeof toast==='function')toast('Мест нет — забрать некуда');
        if(typeof sfx==='function')sfx('no');return false;
      }
      sl.n-=took;if(sl.n<=0)c.slots[i]=null;
      restock(c);actLock=t+.12;
      if(typeof sfxAt==='function')sfxAt('tileTakeBack',null,.7,w.x,w.y,'world',relay());
      if(ctx.mine&&typeof toast==='function')toast('🎒 Из печи: '+nameOf(sl.k)+' ×'+took);
      return true;
    }

    if(act==='fireClear'){
      const list=[];
      for(let i=0;i<SLOTS;i++){const s=c.slots[i];if(s&&s.n>0)list.push({k:s.k,n:s.n});}
      if(!list.length){for(let i=0;i<SLOTS;i++)c.slots[i]=null;restock(c);return false;}
      const took=accepted(list,ctx.give(ctx.from,list));
      let got=0;for(const k in took)got+=took[k];
      for(let i=0;i<SLOTS;i++){
        const s=c.slots[i];if(!s)continue;
        const av=took[s.k]||0,mv=Math.min(av,s.n);
        if(mv>0){s.n-=mv;took[s.k]=av-mv;}
        if(s.n<=0)c.slots[i]=null;
      }
      restock(c);
      if(got<=0){
        if(ctx.mine&&typeof toast==='function')toast('Мест нет — топливо осталось в печи');
        if(typeof sfx==='function')sfx('no');return false;
      }
      actLock=t+.18;
      if(typeof sfxAt==='function')sfxAt('tileTakeBack',null,.85,w.x,w.y,'world',relay());
      if(typeof burstAt==='function')burstAt(w.x,w.y-4,'#ffd28a',8,64,.4);
      if(ctx.mine&&typeof toast==='function'){
        const rest=units(c);
        toast('🎒 Забрано '+got+' ед.'+(rest?' · '+rest+' не влезло':' · печь пуста'));
      }
      return true;
    }

    if(act==='fireToggle'){
      if(c.lit){
        c.lit=0;c.ember=1;actLock=t+.15;
        if(typeof sfxAt==='function')sfxAt('tileFireOut',null,.9,w.x,w.y,'world',relay());
        if(typeof burstAt==='function')burstAt(w.x,w.y-4,'#dff2fb',12,70,.6);
        if(ctx.mine&&typeof toast==='function')toast('💨 Костёр погашен · топливо осталось');
        return true;
      }
      if(!units(c)){
        if(ctx.mine&&typeof toast==='function')toast('Сначала положи топливо в слоты');
        if(typeof sfx==='function')sfx('no');return false;
      }
      c.lit=1;c.ember=0;
      if(!(c.burn>0))pullNext(c);
      restock(c);actLock=t+.15;
      if(typeof sfxAt==='function')sfxAt('tileFireOn',null,.9,w.x,w.y,'world',relay());
      if(typeof burstAt==='function')burstAt(w.x,w.y-6,'#ffb347',12,92,.5);
      if(ctx.mine&&typeof toast==='function')toast('🔥 Костёр разожжён');
      return true;
    }
    return false;
  },

  serialize(c){
    return {s:(c.slots||[]).map(x=>x&&x.n>0?[x.k,x.n]:0),
      b:Math.round((c.burn||0)*10),t:Math.round((c.total||0)*10),c:Math.round((c.cap||0)*10),
      k:c.kind||'',l:c.lit?1:0,e:Math.round((c.ember||0)*100)};
  },
  apply(c,s){
    if(Array.isArray(s.s)){
      c.slots=empty();
      for(let i=0;i<SLOTS;i++){
        const v=s.s[i];
        if(Array.isArray(v)&&isFuel(v[0])&&v[1]>0)c.slots[i]={k:v[0],n:Math.min(SLOT_CAP,v[1]|0)};
      }
    }
    if(typeof s.b==='number')c.burn=Math.max(0,s.b/10);
    if(typeof s.t==='number')c.total=Math.max(0,s.t/10);
    if(typeof s.c==='number')c.cap=Math.max(0,s.c/10);
    c.kind=isFuel(s.k)?s.k:null;
    c.lit=s.l?1:0;
    if(typeof s.e==='number')c.ember=s.e/100;
    const left=totalSec(c);
    if(!(c.cap>0)&&left>0)c.cap=left;
    if(c.cap>0&&left>c.cap)c.cap=left;
  },

  draw(g,c,ctx){
    const t=ctx.time,S=ctx.TS||44,half=S/2-2.5;
    const lit=c.lit&&c.burn>0;
    const heat=heatOf(c);
    const F=fuelOf(c);
    const sd=c.seed||0;
    const hov=typeof ctx.hover==='number'?ctx.hover:0;
    const flick=.8+.2*nz(t*6.1+sd);
    g.save();
    baseDeck(g,ctx);
    lightSpill(g,half,heat,t,flick);
    metalPlate(g,half,sd,lit,heat,t);
    scorch(g,half,lit,heat);
    ashBed(g,half,sd,lit);
    charLogs(g,half,sd,lit,heat,t);
    if(lit)coals(g,half,sd,heat,t);
    else if((c.ember||0)>0){
      g.save();g.globalCompositeOperation='lighter';
      for(let i=0;i<5;i++){
        const a=hs2(sd,i+131)*TAU,rr=hs2(sd,i+141)*half*.3;
        const x=Math.cos(a)*rr,y=3.4+Math.sin(a)*rr*.5;
        const e=c.ember*(.4+.6*Math.abs(Math.sin(t*1.6+i)));
        const cg=g.createRadialGradient(x,y,0,x,y,2.6);
        cg.addColorStop(0,'rgba(255,140,60,'+(.34*e).toFixed(3)+')');
        cg.addColorStop(1,'rgba(180,40,16,0)');
        g.fillStyle=cg;g.beginPath();g.arc(x,y,2.6,0,TAU);g.fill();
      }
      g.restore();
    }
    stones(g,half,sd,lit,heat,t);
    if(lit){
      shimmer(g,half,sd,heat,t);
      flames(g,half,sd,heat,t,F);
      sparks(g,half,sd,heat,t);
      smoke(g,half,sd,F.smoke*.55,t,F.smoke>1.5);
    }else{
      smoke(g,half,sd,Math.max(c.ember||0,units(c)>0?.16:0)*.6,t,false);
    }
    if(hov>.01){
      const f=frac(c);
      const bw=half*1.7,bx=-half*.85,by=half-3.2,bh=3.0;
      g.save();
      g.globalAlpha=hov;
      g.fillStyle='rgba(8,18,28,.5)';
      g.beginPath();g.roundRect(bx-1,by-1,bw+2,bh+2,(bh+2)/2);g.fill();
      g.strokeStyle='rgba(226,242,252,.3)';g.lineWidth=.8;g.stroke();
      if(f>0){
        const w=Math.max(2,bw*f);
        const lg=g.createLinearGradient(bx,0,bx+bw,0);
        if(lit){lg.addColorStop(0,'#c9351a');lg.addColorStop(.55,'#ff9a2e');lg.addColorStop(1,'#ffe6a6');}
        else{lg.addColorStop(0,'#5b7684');lg.addColorStop(1,'#9fc4d6');}
        g.fillStyle=lg;
        g.beginPath();g.roundRect(bx,by,w,bh,bh/2);g.fill();
      }
      g.restore();
    }
    g.restore();
  }
});

window.RaftFire={open,close,fuel:FUEL,isOpen:()=>!!openKey};
})();