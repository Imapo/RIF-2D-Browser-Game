/* ============================================================
   RIF · ГОЛОСА СУЩЕСТВ (js/enemy_voice.js)
   Режиссёр звука: не «ещё эффекты», а очередь и бюджет.

   Правила, которые убирают мешанину:
     • не больше N голосов одновременно (N = плотность в настройках);
     • не больше одного голоса на вид;
     • кулдаун на вид и на конкретную особь;
     • два одновременных голоса не ближе 150 px друг к другу;
     • слышно только ближайшее — дальние молча отбрасываются;
     • удар / крик / смерть перебивают фон и приглушают его;
     • компрессор-лимитер на шине: наложения не клиппят;
     • фон выбирается планировщиком по одному, а не случайным залпом.

   Подключать ПОСЛЕ audio.js и enemy_core.js, ДО boot.js.
   Шина висит на MG — общий мьют, громкость и пауза работают сами.
   ============================================================ */
(function(){
'use strict';

const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const rnd=(a,b)=>a+Math.random()*(b-a);
const now=()=>performance.now()/1000;

/* ---------- настройки ---------- */
const DENSITY={
  sparse:{voices:1,gap:1.5,species:[5.5,10],mob:[15,27],label:'Тихо'},
  normal:{voices:2,gap:1.0,species:[3.2,6.5],mob:[10,19],label:'Обычно'},
  lively:{voices:3,gap:.65,species:[2.1,4.4],mob:[7,13],label:'Оживлённо'}
};
const V={on:true,gain:.8,density:'normal',radius:900};
try{
  const s=JSON.parse(localStorage.getItem('rif_creature_audio')||'null');
  if(s&&typeof s==='object'){
    if(typeof s.on==='boolean')V.on=s.on;
    if(typeof s.gain==='number')V.gain=clamp(s.gain,0,1);
    if(DENSITY[s.density])V.density=s.density;
    if(typeof s.radius==='number')V.radius=clamp(s.radius,300,1400);
  }
}catch(e){}
function save(){try{localStorage.setItem('rif_creature_audio',JSON.stringify(V))}catch(e){}}
const cfg=()=>DENSITY[V.density]||DENSITY.normal;

/* ---------- виды: цвет, тембр, характер ---------- */
const SPECIES={
  gull:     {n:'Чайка',      col:'#f2b01e',amb:['cry','cry','call'],idle:['stand','walk','fly']},
  crab:     {n:'Краб',       col:'#d9483c',amb:['click','click','clack'],idle:['idle','patrol','walk','chase']},
  scorpion: {n:'Скорпион',   col:'#a966c4',amb:['hiss','rustle'],idle:['idle','patrol','walk','chase']},
  spider:   {n:'Паук',       col:'#7f5aa8',amb:['chitter','skitter'],idle:['idle','patrol','walk','chase']},
  tentacle: {n:'Щупальце',   col:'#2fa8e0',amb:['wet','gurgle'],idle:['idle','sway','walk','chase']}
};
const FALLBACK={n:'Существо',col:'#5fd0c8',amb:['idle'],idle:null};
const spDef=t=>SPECIES[t]||FALLBACK;

const PRIO={ambient:1,alert:2,attack:3,hurt:3,death:4};
const SPATIAL_MIN=150;      // минимальный разнос одновременных голосов, px
const DUCK_HOLD=.45;        // сколько фон приглушён после важного события
const CRITICAL=new Set(['bite','charge','gulp','drown','crunch','spit','harpoon','thud','gone','warn']);

/* ---------- шина ---------- */
let out=null,duck=null,comp=null,busReady=false;
function engine(){
  try{
    if(typeof AC==='undefined'||!AC||!MG)return null;
    return {ac:AC,mg:MG,nb:(typeof NB!=='undefined')?NB:null};
  }catch(e){return null}
}
function ensureBus(){
  if(busReady)return true;
  const E=engine();if(!E)return false;
  try{
    out=E.ac.createGain();out.gain.value=V.gain;
    comp=E.ac.createDynamicsCompressor();
    comp.threshold.value=-16;comp.knee.value=10;comp.ratio.value=8;
    comp.attack.value=.003;comp.release.value=.22;
    duck=E.ac.createGain();duck.gain.value=1;
    duck.connect(comp);comp.connect(out);out.connect(E.mg);
    busReady=true;
    return true;
  }catch(e){return false}
}
function paused(){
  try{return (typeof gamePaused!=='undefined'&&gamePaused)||(typeof muted!=='undefined'&&muted)}
  catch(e){return false}
}
function stereoOn(){try{return typeof stereo==='undefined'||!!stereo}catch(e){return true}}

/* ---------- слушатель ---------- */
function listener(){
  try{if(typeof ME!=='undefined'&&ME)return ME}catch(e){}
  return null;
}
function panOf(x){
  const me=listener();if(!me||!stereoOn())return 0;
  return clamp((x-me.x)/430,-1,1)*.85;
}
function attOf(x,y){
  const me=listener();if(!me)return 0;
  const d=Math.hypot(x-me.x,y-me.y);
  if(d>V.radius)return 0;
  const edge=1-clamp((d-V.radius*.72)/(V.radius*.28),0,1);
  return Math.pow(1/(1+d/330),1.15)*edge;
}

/* ---------- активные голоса ---------- */
const live=[];
let uid=0;
function speciesBusy(sp){return live.some(v=>v.sp===sp)}
function tooClose(x,y){return live.some(v=>Math.hypot(v.x-x,v.y-y)<SPATIAL_MIN)}
function freeSlot(prio){
  const max=cfg().voices;
  if(live.length<max)return true;
  let worst=null;
  for(const v of live)if(!worst||v.prio<worst.prio||(v.prio===worst.prio&&v.t0<worst.t0))worst=v;
  if(worst&&prio>worst.prio){release(worst,true);return true}
  return false;
}
function release(v,steal){
  const i=live.indexOf(v);if(i>=0)live.splice(i,1);
  clearTimeout(v.timer);
  try{
    const E=engine();
    if(E&&v.g){
      const t=E.ac.currentTime;
      v.g.gain.cancelScheduledValues(t);
      v.g.gain.setValueAtTime(v.g.gain.value,t);
      v.g.gain.linearRampToValueAtTime(0,t+(steal?.05:.02));
    }
  }catch(e){}
  const nodes=v.nodes;
  setTimeout(()=>{for(const n of nodes){try{n.disconnect()}catch(e){}}},steal?90:60);
}
function clearAll(){for(const v of live.slice())release(v,true)}

let duckUntil=0;
function duckBus(){
  if(!busReady)return;
  const E=engine();if(!E)return;
  duckUntil=now()+DUCK_HOLD;
  try{
    const t=E.ac.currentTime;
    duck.gain.cancelScheduledValues(t);
    duck.gain.setTargetAtTime(.34,t,.03);
    duck.gain.setTargetAtTime(1,t+DUCK_HOLD,.16);
  }catch(e){}
}

/* ---------- синтез: тот же движок, что и в audio.js ---------- */
function mkPan(pan,vol){
  const E=engine();
  const g=E.ac.createGain();g.gain.value=Math.max(0,vol);
  const nodes=[g];
  if(stereoOn()&&E.ac.createStereoPanner){
    const p=E.ac.createStereoPanner();p.pan.value=clamp(pan,-1,1);
    g.connect(p);p.connect(duck);nodes.push(p);
  }else g.connect(duck);
  return {g,nodes};
}
const T=(f,t0,dur,type,vol,f2,dest)=>{try{tone(f,t0,dur,type,vol,f2,dest)}catch(e){}};
const N=(t0,dur,fq,qq,vol,type,f2,dest)=>{try{burst(t0,dur,fq,qq,vol,type,f2,dest)}catch(e){}};

/* каждый вид — свой характер; kind меняет агрессию, не тембр */
function synth(sp,kind,t0,dest){
  const hot=(kind==='hurt'||kind==='attack'||kind==='death');
  const j=Math.random();
  if(sp==='gull'){
    if(kind==='death'){
      T(1180,t0,.34,'sawtooth',.17,300,dest);
      N(t0,.3,2100,1.2,.11,'bandpass',600,dest);
      T(760,t0+.1,.22,'triangle',.08,220,dest);
      return .46;
    }
    if(kind==='call'){
      N(t0,.07,2600,1.8,.11,'bandpass',1500,dest);
      T(1420,t0+.01,.1,'sawtooth',.12,860,dest);
      N(t0+.19,.06,2400,2,.09,'bandpass',1300,dest);
      T(1280,t0+.2,.11,'sawtooth',.11,700,dest);
      return .40;
    }
    const f=1180+j*420;
    T(f,t0,hot?.2:.16,'sawtooth',hot?.2:.15,f*.55,dest);
    T(f*1.5,t0+.02,.12,'triangle',.06,f*.6,dest);
    N(t0,.14,2200+j*600,1.4,hot?.14:.1,'bandpass',1100,dest);
    return hot?.34:.3;
  }
  if(sp==='crab'){
    if(kind==='death'){
      N(t0,.16,1500,1,.2,'bandpass',380,dest);
      T(140,t0,.2,'square',.16,44,dest);
      N(t0+.09,.12,2600,1.6,.1,'bandpass',900,dest);
      return .34;
    }
    const n=kind==='clack'?3:2;
    for(let i=0;i<n;i++){
      const dt=i*(.055+j*.03);
      N(t0+dt,.026,2500+j*900,2.4,hot?.19:.14,'bandpass',1900,dest);
    }
    T(148+j*40,t0,.06,'triangle',hot?.13:.09,88,dest);
    return .2+n*.06;
  }
  if(sp==='scorpion'){
    if(kind==='death'){
      T(340,t0,.12,'triangle',.11,110,dest);
      T(180,t0+.09,.16,'sawtooth',.09,52,dest);
      T(95,t0+.22,.22,'sine',.11,36,dest);
      return .44;
    }
    if(kind==='rustle'){
      const count=hot?4:3;
      for(let i=0;i<count;i++){
        const dt=i*.055;
        const base=1650+i*240+j*180;
        T(base,t0+dt,.028,'triangle',hot?.095:.065,base*.55,dest);
      }
      T(125,t0,.08,'sine',.045,75,dest);
      return .08+count*.055;
    }
    // hiss (и базовый голос): частый сухой хитиновый треск без шумового всплеска
    const pulses=hot?5:4;
    for(let i=0;i<pulses;i++){
      const dt=i*.042;
      const f=1950+j*320+(i%2)*220;
      T(f,t0+dt,.022,'sawtooth',hot?.07:.045,f*.65,dest);
    }
    T(110,t0+.02,.14,'triangle',hot?.065:.04,68,dest);
    return .14+pulses*.042;
  }
  if(sp==='spider'){
    if(kind==='death'){
      for(let i=0;i<7;i++)N(t0+i*.045,.022,2600+i*160,3,.14,'bandpass',1400,dest);
      T(190,t0,.28,'sawtooth',.12,52,dest);
      return .5;
    }
    const n=kind==='skitter'?4:6;
    for(let i=0;i<n;i++){
      const dt=i*(.03+j*.016);
      N(t0+dt,.018,3100+Math.random()*900,3.2,hot?.13:.09,'bandpass',2200,dest);
    }
    N(t0,.18,1800,.9,.045,'bandpass',900,dest);
    if(hot)T(240,t0,.1,'square',.1,110,dest);
    return .12+n*.04;
  }
  if(sp==='tentacle'){
    if(kind==='death'){
      N(t0,.44,480,1,.22,'lowpass',110,dest);
      T(170,t0,.4,'sine',.17,36,dest);
      N(t0+.16,.24,820,1.2,.1,'bandpass',240,dest);
      return .58;
    }
    const d=kind==='gurgle'?.3:.22;
    N(t0,d,520+j*160,1.1,hot?.22:.16,'lowpass',170,dest);
    T(178+j*50,t0,d+.06,'sine',hot?.17:.13,54,dest);
    N(t0+.1,.14,900,1.3,.07,'bandpass',300,dest);
    return d+.18;
  }
  N(t0,.16,1200,1.2,hot?.16:.1,'bandpass',500,dest);
  T(160,t0,.14,'triangle',.08,80,dest);
  return .3;
}

/* ---------- главный вход: политика важнее желания сыграть ---------- */
const mobCd=new WeakMap();
const spNext=Object.create(null);
const lastEvent=new Map();
let lastPriority=0;

function speak(mob,kind,prio,opts){
  if(!V.on||paused())return false;
  if(!ensureBus())return false;
  const E=engine();if(!E||E.ac.state!=='running')return false;
  if(!mob||mob.dead)return false;
  const sp=mob.type||'unknown';
  const x=mob.x,y=mob.y;
  const att=attOf(x,y);
  if(att<=.02)return false;

  const t=now();
  const key=(mob.id||sp)+'|'+kind;
  const dedupe=prio>=PRIO.attack?.28:.6;
  if(t-(lastEvent.get(key)||-9)<dedupe)return false;

  if(prio<=PRIO.alert){
    if(t<duckUntil)return false;
    if(t-(lastPriority||-9)<.7)return false;
    if(speciesBusy(sp))return false;
    if(t<(spNext[sp]||0))return false;
    if(t<(mobCd.get(mob)||0))return false;
    if(tooClose(x,y))return false;
  }
  if(!freeSlot(prio))return false;

  lastEvent.set(key,t);
  if(prio>=PRIO.attack){lastPriority=t;duckBus()}
  else{
    const c=cfg();
    spNext[sp]=t+rnd(c.species[0],c.species[1]);
    mobCd.set(mob,t+rnd(c.mob[0],c.mob[1]));
  }

  const vol=clamp(att*V.gain*(prio>=PRIO.attack?1.15:.9),0,1);
  const pan=mkPan(panOf(x),vol);
  const t0=E.ac.currentTime+.012;
  let dur=.3;
  try{dur=synth(sp,kind,t0,pan.g)||.3}catch(e){}
  const v={id:++uid,sp,kind,prio,x,y,t0:t,g:pan.g,nodes:pan.nodes,timer:0};
  live.push(v);
  v.timer=setTimeout(()=>release(v,false),(dur+.35)*1000);
  ping(sp,kind);
  return true;
}

/* ---------- планировщик фона: по одному, ближайшее первым ---------- */
let schedT=0;
function ambient(dt){
  const ES=window.EnemySystem;
  if(!ES||!Array.isArray(ES.mobs)||!ES.mobs.length)return;
  const me=listener();if(!me||me.dead||me.eaten)return;
  schedT+=dt;
  const c=cfg();
  if(schedT<c.gap)return;
  schedT=0;
  if(live.length>=c.voices)return;

  const t=now();
  let best=null,bestScore=Infinity;
  for(const mob of ES.mobs){
    if(!mob||mob.dead)continue;
    const cc=mob.custom;
    if(cc&&(cc.hidden||(cc.alt||0)>26))continue;
    const sp=mob.type||'unknown';
    if(speciesBusy(sp))continue;
    if(t<(spNext[sp]||0))continue;
    if(t<(mobCd.get(mob)||0))continue;
    const d=Math.hypot(mob.x-me.x,mob.y-me.y);
    if(d>V.radius)continue;
    const def=spDef(sp);
    if(def.idle&&mob.state&&def.idle.indexOf(mob.state)<0)continue;
    if(tooClose(mob.x,mob.y))continue;
    // ближайшее важнее; вид, который давно молчал, получает фору
    const quiet=clamp((t-(spNext[sp]||0))*18,0,220);
    const score=d-quiet+Math.random()*90;
    if(score<bestScore){bestScore=score;best=mob}
  }
  if(!best)return;
  const def=spDef(best.type);
  const kind=def.amb[Math.floor(Math.random()*def.amb.length)];
  speak(best,kind,PRIO.ambient);
}

/* ---------- события: удар, смерть, атака ---------- */
let hooked=false;
function hookEvents(){
  if(hooked)return;
  const ES=window.EnemySystem;
  if(!ES)return;
  hooked=true;

  const dmg=ES.damageMob;
  if(typeof dmg==='function'){
    ES.damageMob=function(mob,d,ang,att,by){
      const r=dmg.apply(this,arguments);
      if(mob&&!mob.dead)speak(mob,'hurt',PRIO.hurt);
      return r;
    };
  }
  const ev=ES.applyEvent;
  if(typeof ev==='function'){
    ES.applyEvent=function(e){
      const r=ev.apply(this,arguments);
      if(e&&e.e==='death'){
        const mob=(ES.mobs||[]).find(m=>m&&m.id===e.id);
        const ghost=mob||{id:e.id,type:e.mobType,x:e.x||0,y:e.y||0,dead:false};
        speak(ghost,'death',PRIO.death);
      }else if(e&&e.e==='hit'){
        const mob=(ES.mobs||[]).find(m=>m&&m.id===e.id);
        if(mob)speak(mob,'hurt',PRIO.hurt);
      }
      return r;
    };
  }
  const hurt=ES.hurtPlayer;
  if(typeof hurt==='function'){
    ES.hurtPlayer=function(d,fx,fy,msg,target){
      const r=hurt.apply(this,arguments);
      const p=target||listener();
      if(p){
        let near=null,nd=90;
        for(const m of (ES.mobs||[])){
          if(!m||m.dead)continue;
          const dd=Math.hypot(m.x-p.x,m.y-p.y);
          if(dd<nd){nd=dd;near=m}
        }
        if(near)speak(near,'attack',PRIO.attack);
      }
      return r;
    };
  }
  const reset=ES.reset;
  if(typeof reset==='function'){
    ES.reset=function(){clearAll();lastEvent.clear();return reset.apply(this,arguments)};
  }

  // важные звуки игры приглушают фон существ
  if(typeof window.playSfx==='function'&&!window.playSfx._voiceTap){
    const ps=window.playSfx;
    const w=function(n){
      if(CRITICAL.has(n))duckBus();
      return ps.apply(this,arguments);
    };
    w._voiceTap=true;
    window.playSfx=w;
  }
  if(typeof window.setGamePaused==='function'&&!window.setGamePaused._voiceTap){
    const sg=window.setGamePaused;
    const w=function(p){if(p)clearAll();return sg.apply(this,arguments)};
    w._voiceTap=true;
    window.setGamePaused=w;
  }
}

/* ---------- панель в настройках звука ---------- */
let ui=null;
function injectStyle(){
  if(document.getElementById('cvStyle'))return;
  const st=document.createElement('style');st.id='cvStyle';
  st.textContent=`#cvCard .cvMeter{display:flex;gap:5px;margin-top:8px}
#cvCard .cvSlot{flex:1;min-width:0;height:26px;border-radius:8px;display:flex;align-items:center;justify-content:center;
  font-size:9.5px;font-weight:700;letter-spacing:.03em;color:#06202c;background:rgba(255,255,255,.10);
  border:1px solid rgba(255,255,255,.16);transition:background .18s,border-color .18s,transform .18s;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 4px}
#cvCard .cvSlot.on{transform:translateY(-1px);box-shadow:0 4px 14px rgba(0,0,0,.28)}
#cvCard .cvHint{font-size:10.5px;color:#cfe4ef;margin-top:7px;line-height:1.45}
#cvCard .cvTest{min-width:112px}`;
  document.head.appendChild(st);
}
function buildUI(){
  const pane=document.getElementById('pane-look');
  if(!pane||document.getElementById('cvCard'))return;
  injectStyle();
  const card=document.createElement('div');
  card.className='card';card.id='cvCard';
  card.innerHTML=
    '<h4>🐾 Голоса существ<span class="hint" id="cvNow">тишина</span></h4>'+
    '<div class="swrow"><span class="grow">Виды переговариваются</span><input type="checkbox" class="sw" id="cvOn"></div>'+
    '<div class="row tight"><span class="lbl" style="margin:0">Громкость</span>'+
      '<input type="range" id="cvVol" class="grow" min="0" max="100" step="5"><span class="val" id="cvVolV">80%</span></div>'+
    '<div class="row tight" style="margin-top:6px"><span class="lbl" style="margin:0">Плотность</span>'+
      '<select class="sel" id="cvDen" style="flex:1;min-height:34px;padding:6px 9px;font-size:12px">'+
      '<option value="sparse">Тихо — 1 голос</option><option value="normal">Обычно — 2 голоса</option>'+
      '<option value="lively">Оживлённо — 3 голоса</option></select></div>'+
    '<div class="row tight" style="margin-top:6px"><span class="lbl" style="margin:0">Слышно до</span>'+
      '<input type="range" id="cvRad" class="grow" min="300" max="1400" step="50"><span class="val" id="cvRadV">900</span></div>'+
    '<div class="cvMeter" id="cvMeter"></div>'+
    '<div class="row tight" style="margin-top:8px"><button class="btn ghost sm cvTest" id="cvTest" type="button">🔊 Проверить</button>'+
      '<span class="cvHint grow" id="cvHint">Один вид — один голос. Ближнее перебивает дальнее.</span></div>';
  pane.appendChild(card);

  const on=card.querySelector('#cvOn'),vol=card.querySelector('#cvVol'),volV=card.querySelector('#cvVolV'),
        den=card.querySelector('#cvDen'),rad=card.querySelector('#cvRad'),radV=card.querySelector('#cvRadV'),
        meter=card.querySelector('#cvMeter'),test=card.querySelector('#cvTest'),nowEl=card.querySelector('#cvNow');

  on.checked=V.on;vol.value=Math.round(V.gain*100);volV.textContent=Math.round(V.gain*100)+'%';
  den.value=V.density;rad.value=V.radius;radV.textContent=V.radius+' м';

  on.onchange=()=>{V.on=on.checked;if(!V.on)clearAll();save()};
  vol.oninput=()=>{
    V.gain=clamp(parseInt(vol.value,10)/100,0,1);volV.textContent=Math.round(V.gain*100)+'%';
    if(out)try{out.gain.setTargetAtTime(V.gain,engine().ac.currentTime,.05)}catch(e){}
    save();
  };
  den.onchange=()=>{V.density=DENSITY[den.value]?den.value:'normal';clearAll();save();paintSlots()};
  rad.oninput=()=>{V.radius=clamp(parseInt(rad.value,10),300,1400);radV.textContent=V.radius+' м';save()};

  let testI=0;
  const keys=Object.keys(SPECIES);
  test.onclick=()=>{
    const me=listener();
    const sp=keys[testI%keys.length];testI++;
    const def=SPECIES[sp];
    const ghost={id:'test_'+sp,type:sp,x:(me?me.x:0)+70,y:(me?me.y:0),dead:false};
    spNext[sp]=0;mobCd.delete(ghost);
    const ok=speak(ghost,def.amb[0],PRIO.alert);
    test.textContent=ok?('🔊 '+def.n):'🔇 '+def.n;
    setTimeout(()=>{test.textContent='🔊 Проверить'},1100);
  };

  ui={card,meter,nowEl,slots:[],sig:''};
  paintSlots();
}
function paintSlots(){
  if(!ui)return;
  const n=cfg().voices;
  if(ui.slots.length===n)return;
  ui.meter.textContent='';ui.slots=[];
  for(let i=0;i<n;i++){
    const d=document.createElement('div');d.className='cvSlot';d.textContent='—';
    ui.meter.appendChild(d);ui.slots.push(d);
  }
}
let pingAt=0,pingSp=null;
function ping(sp){pingSp=sp;pingAt=now()}
function paintMeter(){
  if(!ui)return;
  paintSlots();
  const sig=live.map(v=>v.sp+':'+v.kind).join('|')+'#'+ui.slots.length;
  if(sig!==ui.sig){
    ui.sig=sig;
    for(let i=0;i<ui.slots.length;i++){
      const v=live[i],el=ui.slots[i];
      if(v){
        const d=spDef(v.sp);
        el.textContent=d.n;
        el.classList.add('on');
        el.style.background=d.col;
        el.style.borderColor=d.col;
      }else{
        el.textContent='—';
        el.classList.remove('on');
        el.style.background='';
        el.style.borderColor='';
      }
    }
  }
  const txt=!V.on?'выключено':(live.length?live.length+' из '+cfg().voices:'тишина');
  if(ui.nowEl.textContent!==txt)ui.nowEl.textContent=txt;
}

/* ---------- цикл ---------- */
let prev=performance.now();
function frame(t){
  const dt=Math.min(.05,Math.max(0,(t-prev)/1000));prev=t;
  hookEvents();
  if(!ui)buildUI();
  const playing=(typeof mode==='undefined')||mode==='play';
  if(V.on&&playing&&!paused()){ensureBus();ambient(dt)}
  if(out&&busReady){
    const E=engine();
    if(E){
      try{
        if(Math.abs(out.gain.value-V.gain)>.01)out.gain.setTargetAtTime(V.gain,E.ac.currentTime,.08);
      }catch(e){}
    }
  }
  paintMeter();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
buildUI();

window.RaftVoice={
  speak,clear:clearAll,
  set:(k,v)=>{
    if(k==='on')V.on=!!v;
    else if(k==='gain')V.gain=clamp(v,0,1);
    else if(k==='density'&&DENSITY[v])V.density=v;
    else if(k==='radius')V.radius=clamp(v,300,1400);
    save();
  },
  debug(){
    return{
      on:V.on,bus:busReady,voices:live.length,max:cfg().voices,
      active:live.map(v=>({sp:v.sp,kind:v.kind,prio:v.prio,age:+(now()-v.t0).toFixed(2)})),
      ducked:now()<duckUntil,radius:V.radius,gain:V.gain,density:V.density,
      hooked:hooked,lastPing:pingSp
    };
  }
};
})();