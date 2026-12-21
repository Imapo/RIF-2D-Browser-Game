/* ============================================================
   RIF · ЗВУК: позиционное стерео (панорама + затухание),
   эффекты мира и игроков, сетевое реле, музыка, мьют.
   Подзыв: случайный кусок sfx/call.mp3 (0.5–2.0 с, фейд 100 мс)
   либо синтез «водного языка» — по выбору в настройках звука.
   ============================================================ */
'use strict';

let AC=null,MG,NB,BB,mvG,seaBus=null,windBus=null,muted=false,gamePaused=false,lastS={};
let seaGain=1.0,windGain=1.0;
try{muted=localStorage.getItem('raft_mute')==='1'}catch(e){}
try{
 const sv=parseFloat(localStorage.getItem('raft_seavol'));
 if(!isNaN(sv))seaGain=clamp(sv,0,1.5);
 const wv=parseFloat(localStorage.getItem('raft_windvol'));
 if(!isNaN(wv))windGain=clamp(wv,0,1.5);
}catch(e){}
let callMode='file';
try{const cm=localStorage.getItem('raft_callmode');if(cm==='synth'||cm==='file')callMode=cm}catch(e){}

const muBtn=document.getElementById('mu'),muteSw=document.getElementById('muteSw'),
      volEl=document.getElementById('vol'),volVal=document.getElementById('volVal'),
      introMute=document.getElementById('introMute'),
      stepVolEl=document.getElementById('stepVol'),stepVolVal=document.getElementById('stepVolVal'),
      seaVolEl=document.getElementById('seaVol'),seaVolVal=document.getElementById('seaVolVal'),
      windVolEl=document.getElementById('windVol'),windVolVal=document.getElementById('windVolVal'),
      musicSw=document.getElementById('musicSw'),musVolEl=document.getElementById('musVol'),
      musVolVal=document.getElementById('musVolVal'),musNowEl=document.getElementById('musNow'),callSrcSel=document.getElementById('callSrc');

if(MUS)MUS.init({onTitle:t=>{if(musNowEl)musNowEl.textContent=t}});
if(callSrcSel){
 callSrcSel.value=callMode;
 callSrcSel.onchange=()=>{
  callMode=callSrcSel.value==='synth'?'synth':'file';
  try{localStorage.setItem('raft_callmode',callMode)}catch(e){}
  if(callMode==='file')loadCallBuf();
  sfx('pick','cloth');
 };
}

/* ---------- высота голоса (в полутонах -12..+12) ---------- */
let voicePitchSemitones = 0;
let voicePitch = 1.0;
try{
 const vp = parseInt(localStorage.getItem('raft_voicepitch'), 10);
 if(!isNaN(vp)){
  voicePitchSemitones = Math.max(-12, Math.min(12, vp));
  voicePitch = Math.pow(2, voicePitchSemitones / 12);
 }
}catch(e){}
const voicePitchSel = document.getElementById('voicePitch');
const voicePitchVal = document.getElementById('voicePitchVal');
function fmtPitch(n){ return (n > 0 ? '+' : '') + n; }
if(voicePitchSel){
 voicePitchSel.value = String(voicePitchSemitones);
 if(voicePitchVal) voicePitchVal.textContent = fmtPitch(voicePitchSemitones);
 voicePitchSel.oninput = () => {
  voicePitchSemitones = parseInt(voicePitchSel.value, 10) || 0;
  voicePitch = Math.pow(2, voicePitchSemitones / 12);
  if(voicePitchVal) voicePitchVal.textContent = fmtPitch(voicePitchSemitones);
  try{ localStorage.setItem('raft_voicepitch', String(voicePitchSemitones)); }catch(e){}
 };
}

function syncMute(){
 const t=muted?'🔇':'🔊';
 if(muBtn)muBtn.textContent=t;
 if(introMute)introMute.textContent=t;
 if(muteSw)muteSw.checked=!muted;
 if(musicSw)musicSw.checked=!muted;
}
function effectiveGain(){
 if(muted)return 0;
 return gamePaused ? volume * 0.12 : volume;
}
function applyEnvGains(){
 if(!AC)return;
 const t=AC.currentTime;
 if(seaBus)try{seaBus.gain.setTargetAtTime(seaGain,t,.06)}catch(e){}
 if(windBus)try{windBus.gain.setTargetAtTime(windGain,t,.06)}catch(e){}
}
function applyGain(){
 if(MG&&AC)try{MG.gain.setTargetAtTime(effectiveGain(),AC.currentTime,.06)}catch(e){}
 applyEnvGains();
}
function setGamePaused(p){
 gamePaused=!!p;
 applyGain();
 if(gamePaused){
  try{if(typeof stopCurrentCall==='function')stopCurrentCall(60)}catch(e){}
  try{if(typeof stopPanicWithFade==='function')stopPanicWithFade()}catch(e){}
 }
 if(MUS){
  if(typeof MUS.setSuspended==='function')MUS.setSuspended(gamePaused || !!document.hidden);
  else if(typeof MUS.setMuted==='function')MUS.setMuted(muted || gamePaused);
  if(!gamePaused && !document.hidden && typeof MUS.start==='function')MUS.start();
 }
}
function setMute(m){
 muted=m;
 try{localStorage.setItem('raft_mute',m?'1':'0')}catch(e){}
 applyGain();
 syncMute();
 if(MUS){
  MUS.setMuted(m);
  MUS.setEnabled(!m);
 }
}
function setVolume(v){volume=clamp(v,0,1);volEl.value=Math.round(volume*100);
 volVal.textContent=Math.round(volume*100)+'%';
 try{localStorage.setItem('raft_vol',String(volume))}catch(e){}applyGain()}
function setStepGain(v){stepGain=clamp(v,0,1.5);stepVolEl.value=Math.round(stepGain*100);
 stepVolVal.textContent=Math.round(stepGain*100)+'%';
 try{localStorage.setItem('raft_stepvol',String(stepGain))}catch(e){}}
function setSeaGain(v){
 seaGain=clamp(v,0,1.5);
 if(seaVolEl)seaVolEl.value=Math.round(seaGain*100);
 if(seaVolVal)seaVolVal.textContent=Math.round(seaGain*100)+'%';
 try{localStorage.setItem('raft_seavol',String(seaGain))}catch(e){}
 applyEnvGains();
}
function setWindGain(v){
 windGain=clamp(v,0,1.5);
 if(windVolEl)windVolEl.value=Math.round(windGain*100);
 if(windVolVal)windVolVal.textContent=Math.round(windGain*100)+'%';
 try{localStorage.setItem('raft_windvol',String(windGain))}catch(e){}
 applyEnvGains();
}

if(seaVolEl){
 seaVolEl.value=Math.round(seaGain*100);
 if(seaVolVal)seaVolVal.textContent=Math.round(seaGain*100)+'%';
 seaVolEl.oninput=()=>{initAudio();setSeaGain(parseInt(seaVolEl.value,10)/100);if(muted&&volume>0)setMute(false)};
}
if(windVolEl){
 windVolEl.value=Math.round(windGain*100);
 if(windVolVal)windVolVal.textContent=Math.round(windGain*100)+'%';
 windVolEl.oninput=()=>{initAudio();setWindGain(parseInt(windVolEl.value,10)/100);if(muted&&volume>0)setMute(false)};
}

muBtn.onclick=()=>{initAudio();setMute(!muted)};
introMute.onclick=()=>{initAudio();setMute(!muted)};
muteSw.onchange=()=>{initAudio();setMute(!muteSw.checked)};
volEl.oninput=()=>{initAudio();setVolume(parseInt(volEl.value,10)/100);if(muted&&volume>0)setMute(false)};
stepVolEl.oninput=()=>{initAudio();setStepGain(parseInt(stepVolEl.value,10)/100);
 if(muted)setMute(false);sfx('squelch','wood',stepGain)};
musicSw.onchange=()=>{if(MUS)MUS.setEnabled(musicSw.checked)};
musVolEl.oninput=()=>{const v=parseInt(musVolEl.value,10)/100;
 musVolVal.textContent=Math.round(v*100)+'%';if(MUS)MUS.setVolume(v)};
const musSkipBtn=document.getElementById('musSkip');
if(musSkipBtn)musSkipBtn.onclick=()=>{if(!MUS)return;initAudio();
 if(!musicSw.checked){musicSw.checked=true;MUS.setEnabled(true)}MUS.next()};

/* ---------- движок ---------- */
function noise(brown){
 const b=AC.createBuffer(1,AC.sampleRate*3,AC.sampleRate),d=b.getChannelData(0);let l=0;
 for(let i=0;i<d.length;i++){const w=Math.random()*2-1;
  if(brown){l=(l+.02*w)/1.02;d[i]=l*3.5}else d[i]=w}
 return b}
function voiceBus(pan,v){
 const gn=AC.createGain();gn.gain.value=Math.max(0,v);
 if(stereo&&AC.createStereoPanner){const pn=AC.createStereoPanner();pn.pan.value=clamp(pan,-1,1);gn.connect(pn);pn.connect(MG)}
 else gn.connect(MG);
 return gn}
function tone(f,t0,dur,type,vol,f2,dest){
 if(!AC||AC.state!=='running'||!MG)return;
 try{
  const o=AC.createOscillator(),q=AC.createGain();o.type=type;o.frequency.setValueAtTime(f,t0);
  if(f2)o.frequency.exponentialRampToValueAtTime(Math.max(20,f2),t0+dur);
  q.gain.setValueAtTime(.0001,t0);
  q.gain.exponentialRampToValueAtTime(Math.max(.0001,vol),t0+.006);
  q.gain.exponentialRampToValueAtTime(.0001,t0+dur);
  o.connect(q);q.connect(dest||MG);o.start(t0);o.stop(t0+dur+.05);
 }catch(e){}}
function burst(t0,dur,fq,qq,vol,type,f2,dest){
 if(!AC||AC.state!=='running'||!MG||!NB)return;
 try{
  const s=AC.createBufferSource();s.buffer=NB;
  const f=AC.createBiquadFilter();f.type=type||'bandpass';
  f.frequency.setValueAtTime(fq,t0);
  if(f2)f.frequency.exponentialRampToValueAtTime(Math.max(20,f2),t0+dur);
  f.Q.value=qq;
  const q=AC.createGain();q.gain.setValueAtTime(vol,t0);q.gain.exponentialRampToValueAtTime(.0001,t0+dur);
  s.connect(f);f.connect(q);q.connect(dest||MG);s.start(t0,Math.random()*2);s.stop(t0+dur+.05);
 }catch(e){}}
function layer(buf,type,fq,q,base,hz,depth,dest){
 const s=AC.createBufferSource();s.buffer=buf;s.loop=true;
 const f=AC.createBiquadFilter();f.type=type;f.frequency.value=fq;f.Q.value=q;
 const gn=AC.createGain();gn.gain.value=base;
 const o=AC.createOscillator(),od=AC.createGain();
 o.frequency.value=hz;od.gain.value=depth;o.connect(od);od.connect(gn.gain);
 s.connect(f);f.connect(gn);gn.connect(dest||MG);s.start();o.start()}
function initAudio(){
 if(AC){if(AC.state==='suspended')AC.resume();return}
 try{AC=new(window.AudioContext||window.webkitAudioContext)()}catch(e){return}
 MG=AC.createGain();MG.gain.value=effectiveGain();MG.connect(AC.destination);
 seaBus=AC.createGain();seaBus.gain.value=seaGain;seaBus.connect(MG);
 windBus=AC.createGain();windBus.gain.value=windGain;windBus.connect(MG);
 NB=noise(false);BB=noise(true);
 layer(BB,'lowpass',520,.5,.13,.11,.075,windBus);
 layer(BB,'lowpass',260,.5,.1,.07,.06,windBus);
 layer(NB,'bandpass',1500,.6,.01,.17,.008,seaBus);
 const ms=AC.createBufferSource();ms.buffer=NB;ms.loop=true;
 const mf=AC.createBiquadFilter();mf.type='bandpass';mf.frequency.value=800;mf.Q.value=.7;
 mvG=AC.createGain();mvG.gain.value=0;ms.connect(mf);mf.connect(mvG);mvG.connect(seaBus);ms.start();
 loadCallBuf()}
['pointerdown','pointerup','click','touchstart','wheel'].forEach(n=>
 addEventListener(n,()=>{initAudio();if(!gamePaused&&MUS)MUS.start()},{passive:true}));
function audioTick(v){if(mvG&&AC&&AC.state==='running'&&!gamePaused)
 try{mvG.gain.setTargetAtTime(Math.min(1,v)*.09,AC.currentTime,.25)}catch(e){}}
document.addEventListener('visibilitychange',()=>{
 if(AC){if(document.hidden)AC.suspend();else AC.resume()}
 if(MUS){MUS.setSuspended(document.hidden || gamePaused);if(!document.hidden && !gamePaused)MUS.start()}});

/* ---------- позиционирование ---------- */
function panOf(x){return stereo?clamp((x-ME.x)/430,-1,1)*.85:0}
function attOf(x,y){const d=Math.hypot(x-ME.x,y-ME.y);if(d>1500)return 0;return Math.pow(1/(1+d/330),1.15)}
function sfx(n,k,q){playSfx(n,k,q==null?1:q,0,'ui')}
function sfxAt(n,k,q,x,y,src,relay){
 if(gamePaused)return;
 if(x==null||y==null){sfx(n,k,q);return}
 const a=attOf(x,y);
 if(a>.02)playSfx(n,k,(q==null?1:q)*a,panOf(x),src||'w');
 if(relay&&NET.on)NET.send('snd',{n,k:k||null,q:q==null?1:q,x:Math.round(x),y:Math.round(y),id:ME.id})}
function sfxMe(n,k,q,x,y){
 if(gamePaused)return;
 if(x==null){x=ME.x;y=ME.y}
 playSfx(n,k,q==null?1:q,panOf(x),'me');
 if(NET.on)NET.send('snd',{n,k:k||null,q:q==null?1:q,x:Math.round(x),y:Math.round(y),id:ME.id})}
function onSound(d){
 if(gamePaused)return;
 if(!d||typeof d.x!=='number')return;
 const a=attOf(d.x,d.y);if(a<=.02)return;
 const vol=(d.q==null?1:d.q)*a,pan=panOf(d.x);
 const pitch=d.p||1.0;
 if(d.n==='panicfile'){
  if(callBufState==='ready'&&callBuf)playPanicClip(d.o||0,d.d||1,pan,vol,pitch,d.id);
  else if(callBufState==='element'&&callElReady(callEl))playPanicClipEl(d.o||0,d.d||1,vol,pitch);
  return;
 }
 if(d.n==='callfile'||d.n==='call'){
  if(playCallLocal(pan,vol,d.n==='callfile'?{o:+d.o||0,d:+d.d||1}:null,pitch))return;
  if(d.n==='callfile'){playSfx('call',1+Math.floor(Math.random()*CALL_VARIANTS.length),vol,pan,'p'+d.id);return}
  playSfx('call',d.k,vol,pan,'p'+d.id);return;
 }
 playSfx(d.n,d.k,vol,pan,'p'+d.id);
 if(d.n==='stroke'){
  try{
   if(typeof burstAt==='function')burstAt(d.x,d.y-4,'#eaf6ff',4,60,.35);
   if(typeof fx!=='undefined'&&fx.push)fx.push({x:d.x,y:d.y-4,t:0,ring:1});
  }catch(e){}
 }}

/* ---------- реальный файл озвучки: sfx/call.mp3 ---------- */
const CALL_FILE='sfx/call.mp3';
const CALL_FADE=0.1;
const CALL_MIN=0.5;
const CALL_MAX=2.0;
let callBuf=null,callBufState='none',callEl=null,callWarned=false;
function callElement(){
 if(callEl)return callEl;
 const a=document.createElement('audio');
 a.preload='auto';a.src=CALL_FILE;a.style.display='none';a.id='callFallback';
 (document.body||document.documentElement).appendChild(a);
 callEl=a;return a}
function callElReady(a){return !!a&&a.readyState>=1&&isFinite(a.duration)&&a.duration>CALL_MIN}
function loadCallBuf(){
 if(callBufState!=='none')return;
 if(!AC)return;
 callBufState='loading';
 const probeEl=()=>{
  const a=callElement();
  const ok=()=>{if(callBufState==='loading')callBufState='element'};
  const bad=()=>{if(callBufState!=='loading')return;
   callBufState='failed';
   console.warn('[RIF] '+CALL_FILE+' не читается ни fetch, ни <audio> — остаётся синтез')};
  if(callElReady(a)){ok();return}
  a.addEventListener('loadedmetadata',ok,{once:true});
  a.addEventListener('error',bad,{once:true});
  try{a.load()}catch(e){bad()}
  setTimeout(bad,6000);
 };
 fetch(CALL_FILE)
  .then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.arrayBuffer()})
  .then(ab=>AC.decodeAudioData(ab))
  .then(buf=>{if(buf&&buf.duration>CALL_MIN){callBuf=buf;callBufState='ready'}else probeEl()})
  .catch(probeEl)}
function makeClip(){
 if(callMode!=='file')return null;
 if(callBufState==='ready'&&callBuf&&callBuf.duration>CALL_MIN){
  const d=Math.min(CALL_MIN+Math.random()*(CALL_MAX-CALL_MIN),callBuf.duration);
  return{o:Math.random()*Math.max(0,callBuf.duration-d),d}}
 if(callBufState==='element'&&callElReady(callEl)){
  const a=callEl;
  const d=Math.min(CALL_MIN+Math.random()*(CALL_MAX-CALL_MIN),a.duration);
  return{o:Math.random()*Math.max(0,a.duration-d),d}}
 return null}
function playCallLocal(pan,vol,clip,pitch){
 if(gamePaused||!clip)return false;
 pitch=pitch||voicePitch;
 if(callBufState==='ready'&&callBuf){playCallClip(clip.o,clip.d,pan,vol,pitch);return true}
 if(callBufState==='element'&&callElReady(callEl)){playCallClipEl(clip.o,clip.d,vol,pitch);return true}
 return false}
function playCallClip(offset,duration,pan,vol,pitch){
 if(gamePaused||!AC||AC.state!=='running'||!callBuf||!MG||!(vol>0))return;
 pitch=pitch||voicePitch;
 try{
  const t0=AC.currentTime;
  const bus=voiceBus(pan,vol);
  const fade=Math.min(CALL_FADE,duration*.5);
  bus.gain.cancelScheduledValues(t0);
  bus.gain.setValueAtTime(vol,t0);
  bus.gain.setValueAtTime(vol,t0+Math.max(0,duration-fade));
  bus.gain.linearRampToValueAtTime(0,t0+duration);
  const src=AC.createBufferSource();
  src.buffer=callBuf;
  src.playbackRate.value=pitch;
  src.connect(bus);
  src.onended=()=>{
   try{bus.disconnect()}catch(e){}
   if(currentCallSource===src){
    currentCallSource=null;
    currentCallGain=null;
   }
  };
  src.start(t0,offset,duration);
  currentCallSource=src;
  currentCallGain=bus.gain;
 }catch(e){}}
function playCallClipEl(offset,duration,vol,pitch){
 if(muted||gamePaused)return;
 vol=clamp(vol*volume,0,1);
 if(vol<=0)return;
 pitch=pitch||voicePitch;
 const a=callElement();
 const start=()=>{
  try{
   const dur0=isFinite(a.duration)?a.duration:0;
   a.currentTime=Math.max(0,Math.min(offset,Math.max(0,dur0-0.05)));
   a.volume=vol;
   try{a.playbackRate=pitch;a.preservesPitch=false}catch(e){}
   try{a.mozPreservesPitch=false;a.webkitPreservesPitch=false}catch(e){}
   const pr=a.play();if(pr&&pr.catch)pr.catch(()=>{});
   currentCallAudio=a;
   const fade=Math.min(CALL_FADE,duration*.5);
   clearTimeout(a._pt);clearInterval(a._fi);
   a._pt=setTimeout(()=>{
    const steps=8,iv=Math.max(8,fade*1000/steps);
    let s=0;
    a._fi=setInterval(()=>{
     s++;
     try{a.volume=Math.max(0,vol*(1-s/steps))}catch(e){}
     if(s>=steps){
      clearInterval(a._fi);a._fi=0;
      try{a.pause()}catch(e){}
      if(currentCallAudio===a)currentCallAudio=null;
     }
    },iv);
   },Math.max(0,duration-fade)*1000);
  }catch(e){}};
 if(callElReady(a))start();
 else a.addEventListener('loadedmetadata',start,{once:true})}

/* ---------- управление текущим звуком подзыва для прерывания ---------- */
let currentCallSource = null;
let currentCallGain = null;
let currentCallAudio = null;

function stopCurrentCall(fadeMs = 50) {
  if (currentCallGain && AC) {
    const now = AC.currentTime;
    currentCallGain.gain.cancelScheduledValues(now);
    currentCallGain.gain.setValueAtTime(currentCallGain.gain.value, now);
    currentCallGain.gain.linearRampToValueAtTime(0, now + fadeMs / 1000);
    
    const src = currentCallSource;
    setTimeout(() => {
      if (src) {
        try { src.stop(); } catch(e) {}
      }
    }, fadeMs + 10);
    
    currentCallSource = null;
    currentCallGain = null;
  }
  
  if (currentCallAudio) {
    const a = currentCallAudio;
    clearTimeout(a._pt);clearInterval(a._fi);
    const startVol = a.volume;
    const steps = Math.max(1, Math.floor(fadeMs / 10));
    const iv = fadeMs / steps;
    let s = 0;
    
    const fadeInterval = setInterval(() => {
      s++;
      try {
        a.volume = Math.max(0, startVol * (1 - s / steps));
      } catch(e) {}
      
      if (s >= steps) {
        clearInterval(fadeInterval);
        try { a.pause(); } catch(e) {}
        if (currentCallAudio === a) currentCallAudio = null;
      }
    }, iv);
  }
}

/* ---------- водный язык: синтез как запасной вариант ---------- */
function wSyl(B,t,f0,dur,vol){
 burst(t,.035,520+Math.random()*1100,1.6,vol*.55,'bandpass',null,B);
 tone(f0,t+.015,dur,'triangle',vol,f0*(.55+Math.random()*.9),B);
 tone(f0*2.1,t+.015,dur*.8,'sine',vol*.25,f0*1.4,B);
}
function wBub(B,t,f,vol){
 burst(t,.05,f*2.2,1.3,vol,'lowpass',null,B);
 tone(f*2.4,t,.05,'sine',vol*.7,f*.6,B);
}
const CALL_VARIANTS=[
 (B,t)=>{
  let p=0;const n=3+(Math.random()*3|0);
  for(let i=0;i<n;i++){
   const f0=170+Math.random()*250,dur=.09+Math.random()*.1;
   wBub(B,t+p,f0*.6,.22);
   wSyl(B,t+p+.03,f0,dur,.4);
   p+=dur+.07+Math.random()*.09;
  }
 },
 (B,t)=>{
  const f=300+Math.random()*260;
  tone(f,t,.17,'sawtooth',.5,f*1.7,B);
  burst(t,.1,1150,1.3,.36,'bandpass',null,B);
  tone(f*.55,t+.05,.15,'triangle',.28,f*.3,B);
  let p=.24;
  for(let i=0;i<2;i++){
   const f0=190+Math.random()*210;
   wSyl(B,t+p,f0,.09,.38);
   p+=.10+Math.random()*.06;
  }
 },
 (B,t)=>{
  let p=0;const n=5+(Math.random()*3|0);
  for(let i=0;i<n;i++){
   const f0=150+Math.random()*190,dur=.05+Math.random()*.05;
   wSyl(B,t+p,f0,dur,.3);
   p+=dur+.03+Math.random()*.045;
  }
 },
 (B,t)=>{
  let p=0;const n=4+(Math.random()*3|0);
  for(let i=0;i<n;i++){
   wBub(B,t+p,120+Math.random()*180,.3);
   p+=.08+Math.random()*.06;
  }
  const f0=220+Math.random()*160;
  wSyl(B,t+p,f0,.14,.42);
 },
 (B,t)=>{
  let p=0;const n=2+(Math.random()*2|0);
  for(let i=0;i<n;i++){
   const f0=200+Math.random()*190;
   tone(f0,t+p,.08,'triangle',.38,f0*1.45,B);
   burst(t+p,.04,720+Math.random()*820,1.6,.24,'bandpass',null,B);
   p+=.09+Math.random()*.05;
  }
  const fl=260+Math.random()*200;
  tone(fl,t+p,.17,'triangle',.44,fl*1.9,B);
  burst(t+p,.05,920,1.5,.3,'bandpass',null,B);
 }
];

let lastCallT=0;
function funnyCall(){
 if(gamePaused)return;
 const now=performance.now();
 if(now-lastCallT<400)return;
 lastCallT=now;
 if(typeof ME==='undefined')return;
 loadCallBuf();
 const clip=makeClip();
 if(clip){
  playCallLocal(panOf(ME.x),1,clip,voicePitch);
  if(NET.on)NET.send('snd',{n:'callfile',o:clip.o,d:clip.d,q:1,p:voicePitch,x:Math.round(ME.x),y:Math.round(ME.y),id:ME.id});
  if(typeof fx!=='undefined')fx.push({x:ME.x,y:ME.y-22,t:0,txt:'📣'});
  return;
 }
 const idx=Math.floor(Math.random()*CALL_VARIANTS.length);
 sfxMe('call',idx+1,1);
 if(callMode==='file'&&callBufState==='failed'&&!callWarned){
  callWarned=true;
  try{if(typeof toast==='function')toast('🔇 '+CALL_FILE+' не найден или не читается — звучит синтез')}catch(e){}
 }
 if(typeof fx!=='undefined')fx.push({x:ME.x,y:ME.y-22,t:0,txt:'📣'})}

/* ---------- панические звуки при захвате кальмаром и получении урона ---------- */
const PANIC_MAX = 0.5;
const panicVoices = new Map();

function stopPanicVoice(id) {
 const v = panicVoices.get(id);
 if (!v) return;
 panicVoices.delete(id);
 try { v.src.stop(); } catch(e) {}
}
let currentPanicAudio = null;

function playPanicClip(offset, duration, pan, vol, pitch, id) {
 if (gamePaused||!AC || AC.state !== 'running' || !callBuf || !MG || !(vol > 0)) return;
 pitch=pitch||voicePitch;
 try {
  stopPanicVoice(id);
  const t0 = AC.currentTime;
  const bus = voiceBus(pan, vol);
  const src = AC.createBufferSource();
  src.buffer = callBuf;
  src.playbackRate.value = pitch;
  src.connect(bus);
  src.onended = () => {
   try { bus.disconnect(); } catch(e) {}
   const v = panicVoices.get(id);
   if (v && v.src === src) panicVoices.delete(id);
  };
  src.start(t0, offset);
  src.stop(t0 + Math.min(duration, PANIC_MAX));
  panicVoices.set(id, { src });
 } catch(e) {}
}

function playPanicClipEl(offset, duration, vol, pitch) {
 if (muted || gamePaused) return;
 vol = clamp(vol * volume, 0, 1);
 if (vol <= 0) return;
 pitch=pitch||voicePitch;
 const a = callElement();
 const start = () => {
  try {
   const dur0 = isFinite(a.duration) ? a.duration : 0;
   a.currentTime = Math.max(0, Math.min(offset, Math.max(0, dur0 - 0.05)));
   a.volume = vol;
   try{a.playbackRate=pitch;a.preservesPitch=false}catch(e){}
   try{a.mozPreservesPitch=false;a.webkitPreservesPitch=false}catch(e){}
   const pr = a.play();
   if (pr && pr.catch) pr.catch(() => {});
   currentPanicAudio = a;
   clearTimeout(a._pt);
   a._pt = setTimeout(() => {
    try { a.pause(); } catch(e) {}
    if (currentPanicAudio === a) currentPanicAudio = null;
   }, Math.min(duration, PANIC_MAX) * 1000);
  } catch(e) {}
 };
 if (callElReady(a)) start();
 else a.addEventListener('loadedmetadata', start, { once: true });
}

function stopPanicWithFade() {
  for (const id of [...panicVoices.keys()]) stopPanicVoice(id);
  if (currentPanicAudio) {
    clearTimeout(currentPanicAudio._pt);
    try { currentPanicAudio.pause(); } catch(e) {}
    currentPanicAudio = null;
  }
}

function playHurtShout(opts = {}) {
 if (gamePaused || typeof ME === 'undefined' || !ME) return;
 loadCallBuf();
 if (callBufState === 'ready' && callBuf && callBuf.duration > 0.2) {
  const clipDur = Math.min(0.1 + Math.random() * 0.1, callBuf.duration);
  const off = Math.random() * Math.max(0, callBuf.duration - clipDur);
  playPanicClip(off, clipDur, panOf(ME.x), 1, voicePitch, ME.id);
  if (NET.on) NET.send('snd', { n: 'panicfile', o: off, d: clipDur, q: 1, p: voicePitch, x: Math.round(ME.x), y: Math.round(ME.y), id: ME.id });
 } else if (callBufState === 'element' && callElReady(callEl)) {
  const a = callEl;
  const clipDur = Math.min(0.1 + Math.random() * 0.1, a.duration);
  const off = Math.random() * Math.max(0, a.duration - clipDur);
  playPanicClipEl(off, clipDur, 1, voicePitch);
  if (NET.on) NET.send('snd', { n: 'panicfile', o: off, d: clipDur, q: 1, p: voicePitch, x: Math.round(ME.x), y: Math.round(ME.y), id: ME.id });
 } else {
  const idx = Math.floor(Math.random() * CALL_VARIANTS.length);
  sfxMe('call', idx + 1, 1);
 }
 if (opts.emoji && typeof fx !== 'undefined' && Array.isArray(fx)) {
  fx.push({ x: ME.x, y: ME.y - 22, t: 0, txt: opts.emoji });
 }
}

function playPanicSound() {
 playHurtShout({ emoji: '😱' });
}

function triggerPanicBite() {
  playPanicSound();
}

/* ---------- библиотека эффектов ---------- */
function playSfx(n,k,v,pan,src){
 if(gamePaused&&src!=='ui')return;
 if(!AC||muted||volume<=0||AC.state!=='running'||!(v>0))return;
 const t=AC.currentTime,key=n+'|'+(src||'');
 const gate=(n==='step'||n==='slap'||n==='squelch'||n==='stroke'||n==='golem_step')?.055:
  (n==='nibble'?.12:(n==='tear'?.08:(n==='swing'?.12:(n==='hammer'?.1:(n==='no'?.8:(n==='golem_slam'?.18:(n==='golem_throw'?.14:.06)))))));
 if(lastS[key]&&t-lastS[key]<gate)return;lastS[key]=t;
 const B=voiceBus(pan,v);
 if(n==='call'){
  const num=(k!=null&&k>=1)?k:(1+Math.floor(Math.random()*CALL_VARIANTS.length));
  CALL_VARIANTS[(num-1)%CALL_VARIANTS.length](B,t);
  return}
 const T=(f,d,ty,vol,f2)=>tone(f,t,d,ty,vol,f2,B);
 const N=(d,fq,qq,vol,ty,f2,dl)=>burst(t+(dl||0),d,fq,qq,vol,ty,f2,B);

 if(n==='stroke'){const j=Math.random();
  N(.16,650+j*500,1.1,.24,'bandpass',220);
  N(.09,1600+j*900,1.6,.12,'bandpass',500,.02);
  T(85+j*25,.12,'sine',.14,55);return}

 if(n==='nibble'){N(.06,1400,1.6,.16,'bandpass',520);T(150,.06,'square',.1,90);return}
 if(n==='gulp'){T(120,.3,'sine',.24,52);N(.26,420,1,.2,'lowpass',160);tone(80,t+.12,.24,'triangle',.18,40,B);return}
 if(n==='spit'){T(420,.07,'sine',.2,120);N(.05,1800,1.1,.18,'bandpass',600);
  tone(700,t+.04,.16,'triangle',.1,1500,B);N(.14,2600,1.4,.1,'bandpass',900,.05);
  N(.09,700,1.2,.12,'lowpass',260,.16);return}
 if(n==='crunch'){N(.14,1100,.9,.24,'bandpass',260);T(96,.12,'square',.16,54);
  N(.1,2600,1.6,.1,'bandpass',900,.06);return}
 if(n==='drown'){for(let i=0;i<5;i++){const dl=i*.16;
   N(.12,700+i*180,1.3,.14,'bandpass',260,dl);tone(180+i*40,t+dl,.1,'sine',.09,90,B)}
  N(.5,320,.9,.16,'lowpass',150,.1);return}
 if(n==='thud'){T(96,.16,'sine',.3,44);N(.12,420,1,.24,'lowpass',160);
  N(.07,1500,1.4,.1,'bandpass',600,.02);return}
 if(n==='buzz'){for(let i=0;i<4;i++){const dl=i*.13;
   tone(190+i*22,t+dl,.1,'sawtooth',.045,150,B);N(.08,2400,3.4,.05,'bandpass',1800,dl)}return}
 if(n==='gone'){N(.5,1800,.8,.2,'bandpass',300);tone(520,t,.4,'sine',.1,120);
  N(.3,600,1.2,.1,'lowpass',220,.12);return}
 if(n==='born'){[392,523,659,880].forEach((f,i)=>tone(f,t+i*.07,.3,'triangle',.14,null,B));
  N(.3,2200,1.2,.08,'bandpass',900);return}
 if(n==='tear'){const j=Math.random();
  N(.1,2600+j*1400,1.1,.13,'bandpass',700+j*400);
  N(.07,1200+j*600,2.2,.08,'bandpass',420,.02);T(240+j*120,.05,'sawtooth',.035,120);return}
 if(n==='tearStart'){N(.13,1800,1,.14,'bandpass',600);T(180,.09,'triangle',.09,110);return}
 if(n==='tearDone'){N(.2,3200,1,.24,'bandpass',520);N(.16,1400,1.6,.16,'bandpass',380,.05);
  tone(150,t+.04,.14,'sine',.14,70,B);N(.1,2400,2,.08,'bandpass',900,.12);return}
 if(n==='hammer'){const j=Math.random(),f=168+j*36;
  T(f,.085,'triangle',.3,f*.42);N(.055,760+j*260,1.5,.24,'bandpass',260);
  N(.05,1900+j*500,1.2,.09,'bandpass',700,.018);tone(f*.5,t+.03,.1,'sine',.14,f*.28,B);return}
 if(n==='swing'){N(.16,700,.8,.2,'bandpass',2600);T(320,.1,'sine',.06,760);return}
 if(n==='stab'){N(.07,2400,1.4,.26,'bandpass',700);T(210,.09,'square',.16,90);
  N(.16,520,1.1,.24,'lowpass',180,.03);tone(96,t+.05,.16,'sine',.2,52,B);
  N(.1,1500,2,.09,'bandpass',600,.09);return}
 if(n==='spearmiss'){N(.12,1200,.9,.13,'bandpass',420);T(150,.08,'sine',.07,86);return}
 if(n==='break'){N(.17,1500,1.1,.3,'bandpass',360);T(155,.12,'triangle',.26,72);
  N(.13,900,1.7,.22,'bandpass',280,.05);tone(112,t+.1,.15,'triangle',.2,54,B);
  N(.11,2300,1.4,.13,'bandpass',760,.15);tone(88,t+.2,.12,'sine',.16,48,B);return}
 if(n==='squelch'){const j=Math.random(),f=190+j*90;
  N(.075,900+j*400,1.4,.16,'bandpass',260);T(f,.09,'sine',.13,f*2.4);
  tone(f*2.2,t+.05,.07,'triangle',.07,f*.8,B);N(.06,2400,2.2,.05,'bandpass',700,.05);return}
 if(n==='slap'){const j=Math.random(),f=132+j*34;
  N(.052,1500+j*500,.9,.15,'lowpass',300);T(f,.055,'sine',.11,f*.52);
  N(.035,2600+j*700,.7,.045,'bandpass',1100,.014);return}
 if(n==='step'){
  if(k==='wood'){const f=94+Math.random()*30;T(f,.1,'triangle',.3,f*.55);
   T(f*2.4,.05,'square',.07,f*1.4);N(.055,980+Math.random()*420,3,.24,'bandpass',520)}
  else if(k==='sand'){N(.09,2200,.8,.2,'highpass',900);T(120,.05,'sine',.1,80)}
  else if(k==='rock'){N(.05,1700,2.8,.24,'bandpass',800);T(180,.06,'triangle',.16,120)}
  else{N(.07,1100,1.8,.22,'bandpass',520);T(140,.06,'triangle',.14,90)}
  return}
 else if(n==='golem_step'){
  T(78,.22,'sine',.36,34);
  tone(54,t+.02,.26,'triangle',.22,26,B);
  N(.14,520,1.2,.2,'bandpass',190);
  N(.08,2100,2.4,.09,'bandpass',900,.02);
  return}
 else if(n==='golem_windup'){
  T(190,.36,'triangle',.16,540);
  N(.34,1400,2.2,.14,'bandpass',3200);
  return}
 else if(n==='golem_throw'){
  N(.22,680,1.1,.3,'bandpass',220);
  T(140,.18,'sine',.26,52);
  tone(920,t+.03,.12,'triangle',.12,340,B);
  return}
 else if(n==='golem_slam'){
  T(68,.42,'sine',.48,24);
  tone(110,t,.24,'square',.16,38,B);
  N(.34,950,.9,.34,'bandpass',180);
  N(.22,3200,1.5,.2,'highpass',1100,.04);
  return}
 if(n==='splash'){N(.4,900,.8,.3,'bandpass',300);N(.2,3500,1,.07,'highpass',null,.03)}
 else if(n==='throw')N(.3,400,1.2,.25,'bandpass',2400);
 else if(n==='warn'){T(120,.5,'sine',.22,86);N(.5,240,1.4,.1)}
 else if(n==='charge'){N(.42,320,1,.3,'bandpass',2100);T(90,.3,'sawtooth',.12,220)}
 else if(n==='bite'){N(.3,180,.8,.42,'lowpass',60);T(70,.26,'square',.2,40)}
 else if(n==='harpoon'){T(880,.1,'square',.14,300);N(.14,2400,2.4,.24,'bandpass',700);
  tone(210,t+.03,.16,'triangle',.2,120,B)}
 else if(n==='pick'){
  if(k&&k.indexOf('t_')===0){T(300,.09,'triangle',.18,190);N(.08,700,1.2,.1,'lowpass',300)}
  else if(k&&k.indexOf('w_')===0){T(320,.09,'sine',.16,220);N(.09,520,.9,.1,'lowpass',260)}
  else{T(160,.09,'sine',.16,100);N(.06,600,1.4,.09,'lowpass',250)}}
 else if(n==='barrel'){T(90,.25,'sine',.5,60);N(.3,500,1,.3,'lowpass',220)}
 else if(n==='up')[523,659,784,1047].forEach((f,i)=>tone(f,t+i*.08,.32,'triangle',.18,null,B));
 else if(n==='build'){T(150,.13,'triangle',.45,80);N(.09,1100,2,.26,'bandpass',420);
  tone(120,t+.12,.12,'triangle',.35,70,B)}
 else if(n==='craftStart'){
  [0,.14,.28].forEach((dl,idx)=>{
   const f=210+idx*24;
   tone(f,t+dl,.065,'triangle',.26,f*.45,B);
   burst(t+dl,.045,950+idx*220,1.6,.18,'bandpass',320,B);
  });
  return}
 else if(n==='craftCancel'){
  T(240,.11,'triangle',.16,125);
  N(.08,640,1.4,.1,'bandpass',260);
  return}
 else if(n==='slug_step'){
  T(85,.14,'sine',.22,34);
  N(.11,480,1.4,.14,'lowpass',150);
  return}
 else if(n==='scorp_step'){
  T(170,.06,'triangle',.16,68);
  N(.04,1950,2.6,.12,'bandpass',950);
  return}
 else if(n==='spit'){
  T(220,.18,'sawtooth',.16,640);
  N(.14,1200,1.8,.14,'bandpass',420);
  return}
 else if(n==='pool'){
  T(120,.28,'sine',.32,38);
  N(.22,620,1.1,.22,'lowpass',160);
  return}
 else if(n==='lunge'){
  T(150,.22,'square',.16,48);
  N(.16,880,1.2,.18,'bandpass',240);
  return}
 else if(n==='claw'){
  T(135,.24,'sawtooth',.24,38);
  N(.12,1400,1.6,.16,'bandpass',420);
  return}
 else if(n==='volley'){
  T(840,.16,'triangle',.2,210);
  N(.09,2600,2.2,.14,'bandpass',900);
  return}
 else if(n==='nova'){
  T(95,.42,'sawtooth',.32,26);
  N(.34,540,.9,.28,'lowpass',120);
  return}
  // Вставить внутрь playSfx(n, k, v, pan, src) в audio.js:
else if (n === 'slime_hop') {
  T(130, .14, 'sine', .24, 290);
  N(.08, 900, 1.8, .08, 'bandpass', 420);
  return;
}
else if (n === 'slime_slam') {
  T(82, .30, 'sine', .40, 28);
  N(.24, 520, 1.0, .28, 'lowpass', 130);
  N(.14, 1800, 1.6, .14, 'bandpass', 500, .03);
  return;
}
else if (n === 'slime_glob') {
  T(340, .09, 'triangle', .14, 140);
  N(.07, 1600, 2.0, .10, 'bandpass', 700);
  return;
}
else if (n === 'leech_grab') {
  T(210, .16, 'sawtooth', .18, 95);
  N(.12, 1100, 1.5, .16, 'bandpass', 360);
  return;
}
else if (n === 'leech_suck') {
  T(150, .11, 'sine', .20, 72);
  N(.08, 850, 2.2, .12, 'bandpass', 280);
  return;
}
else if (n === 'leech_detach') {
  T(480, .12, 'triangle', .14, 190);
  N(.09, 2200, 1.7, .09, 'bandpass', 900);
  return;
}
else if(n==='ice_windup'){
  T(420,.26,'triangle',.14,980);
  tone(840,t+.06,.20,'sine',.09,1520,B);
  N(.24,2600,2.8,.10,'highpass',4200);
  return}
 else if(n==='ice_hop'){
  T(165,.13,'sine',.22,360);
  N(.09,2800,2.2,.14,'bandpass',1400);
  N(.05,5200,3.2,.08,'highpass',3000,.02);
  return}
 else if(n==='ice_slam'){
  T(74,.34,'sine',.42,24);
  tone(190,t,.14,'triangle',.20,62,B);
  N(.26,640,1.0,.28,'lowpass',140);
  N(.18,3400,1.6,.22,'highpass',1600,.02);
  N(.12,6200,2.6,.12,'bandpass',2800,.05);
  return}
 else if(n==='ice_glob'){
  T(1180,.08,'triangle',.14,520);
  tone(1760,t+.02,.07,'sine',.09,2400,B);
  N(.08,4600,2.4,.13,'highpass',2400);
  return}
 else if(n==='ice_bite'){
  N(.09,3200,1.8,.22,'highpass',1500);
  T(260,.08,'square',.11,110);
  return}
 else if(n==='no')T(180,.22,'sawtooth',.1,120)}
