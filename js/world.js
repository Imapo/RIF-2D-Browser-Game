/* ============================================================
RIF — мир: навигация по целям/островам, панель мира/шума,
уровень угрозы и фасад для связи с RaftKraken.
============================================================ */
(function(){
'use strict';
let D=null,ready=false,diff='normal',ui=null,styleDone=false,pin=null;
try{const v=localStorage.getItem('rif_threat');if(['calm','normal','storm'].includes(v))diff=v}catch(e){}
const K=()=>window.RaftKraken||null;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const PX_PER_M = 22; // 1 метр = 22 пикселя

function islandLootLeft(i){
const L=window.RaftLoot;
if(L&&typeof L.islandLeft==='function')return L.islandLeft(i)|0;
if(L&&typeof L.islandNodes==='function'){
const total=L.islandNodes(i)|0,m=i.taken|0;let taken=0;
for(let b=0;b<total;b++)if(m&(1<<b))taken++;
return Math.max(0,total-taken);
}
if(Array.isArray(i.loot))return i.loot.filter(l=>!l.taken).length;
return 0;
}

function raftDist(x,y){
const R=window.Raft;
if(R&&typeof R.distToRaft==='function')return R.distToRaft(x,y);
return Math.hypot(x,y);
}

function targets(){
const me=D.me(),out=[];
const rd_px = raftDist(me.x,me.y);
const rd_m = Math.round(rd_px / PX_PER_M);
if(!D.onRaft()||rd_px>90)
out.push({id:'raft',ic:'🛶',n:'Плот',x:0,y:0,sub:rd_m+'м',warn:rd_px>700});
const isl=(D.islands?D.islands():[]).slice()
.sort((a,b)=>Math.hypot(a.x-me.x,a.y-me.y)-Math.hypot(b.x-me.x,b.y-me.y)).slice(0,4);
for(const i of isl){
const left=islandLootLeft(i);
const d_m = Math.round(Math.hypot(i.x-me.x,i.y-me.y) / PX_PER_M);
out.push({id:i.id,ic:i.ic,n:i.name,x:i.x,y:i.y,sub:d_m+'м',left,done:left===0})}
return out;
}

function drawWaypoint(g){
if(!ready||pin==null)return;
const t=targets().find(q=>q.id===pin);if(!t)return;
const V=D.view(),rx=(t.x-V.cam.x)*V.ZOOM+V.W/2,ry=(t.y-V.cam.y)*V.ZOOM+V.H/2,m=52;
if(rx>m&&rx<V.W-m&&ry>m&&ry<V.H-m)return;
const cx=clamp(rx,m,V.W-m),cy=clamp(ry,m,V.H-m),an=Math.atan2(ry-cy,rx-cx);
g.save();g.translate(cx,cy);g.rotate(an);g.globalAlpha=.9;g.fillStyle=pin==='raft'?'#ffd76a':'#5fd0c8';
g.beginPath();g.moveTo(15,0);g.lineTo(-8,-9);g.lineTo(-4,0);g.lineTo(-8,9);g.closePath();g.fill();g.restore();
g.save();g.globalAlpha=.9;g.font='600 11px system-ui';g.textAlign='center';
g.fillStyle='rgba(0,20,40,.6)';g.fillText(t.ic+' '+t.n,cx+1,cy+23);
g.fillStyle='#d9fff4';g.fillText(t.ic+' '+t.n,cx,cy+22);g.restore();
}

function injectStyle(){
if(styleDone)return;styleDone=true;
const st=document.createElement('style');
st.textContent=`#worldPanel{position:static;width:100%;padding:7px 9px}#wpHead{display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;margin-bottom:5px}#wpDot{width:8px;height:8px;border-radius:50%;flex:0 0 auto;background:#5fd08a;box-shadow:0 0 8px currentColor;color:#5fd08a}#wpHead.warn #wpDot{background:#e8b13a;color:#e8b13a}#wpHead.hot #wpDot{background:#d9483c;color:#d9483c;animation:wpPulse .5s infinite}#wpHead.eye #wpDot{background:#7f5aa8;color:#7f5aa8;animation:wpPulse 3.2s infinite}@keyframes wpPulse{0%,100%{opacity:1}50%{opacity:.2}}#wpHead .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#wpNoiseRow{display:flex;align-items:center;gap:5px;margin:0 0 5px;font-size:9.5px;color:var(--mut,#4b6a78)}#wpNoiseRow .ic{font-size:10px;transition:transform .12s,filter .2s;filter:grayscale(1);opacity:.55}#wpNoiseRow.flash .ic{transform:scale(1.3)}#wpNoiseRow.hear .ic{filter:none;opacity:1}#wpNoiseRow.hear{color:#e8b13a}#wpNoiseRow.full{color:#ff8a7a}#wpNoise{flex:1;height:6px;border-radius:3px;background:rgba(127,127,127,.26);overflow:hidden;box-shadow:inset 0 1px 2px rgba(0,20,40,.25);position:relative}#wpNoise i{display:block;height:100%;width:0;border-radius:3px;background:linear-gradient(90deg,#5fd08a,#e8b13a 52%,#d9483c);transition:width .1s linear}#wpNoiseRow.flash #wpNoise i{box-shadow:0 0 8px rgba(255,196,107,.9)}#wpNoiseRow.full #wpNoise i{box-shadow:0 0 10px rgba(217,72,60,.95)}#wpEar{font-size:9px;letter-spacing:.04em;opacity:.85;white-space:nowrap}.wpRow{display:flex;align-items:center;gap:5px;width:100%;padding:3px 5px;margin-top:2px;border-radius:7px;border:1px solid transparent;background:rgba(255,255,255,.16);color:inherit;font:inherit;font-size:10.5px;cursor:pointer;text-align:left;transition:background .12s,border-color .12s,transform .1s}.wpRow:hover{background:rgba(255,196,107,.24);border-color:rgba(255,196,107,.5)}.wpRow:active{transform:scale(.97)}.wpRow.on{border-color:#5fd0c8;background:rgba(95,208,200,.22)}.wpRow.raft.on{border-color:#ffd76a;background:rgba(255,215,106,.22)}.wpRow.alert{border-color:rgba(217,72,60,.6);background:rgba(217,72,60,.18)}.wpRow .i{flex:0 0 auto;font-size:11px}.wpRow .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wpRow .d{flex:0 0 auto;opacity:.75;font-variant-numeric:tabular-nums}.wpRow .c{flex:0 0 auto;min-width:14px;height:14px;border-radius:7px;background:linear-gradient(135deg,#ffd28a,#e0922f);color:#2a1602;font-size:9px;font-weight:700;display:flex;align-items:center;justify-content:center;padding:0 3px}.wpRow .c.off{background:rgba(140,160,172,.45);color:#e6f3fa}.wpEmpty{font-size:10.5px;color:var(--mut,#4b6a78);padding:3px 5px;opacity:.8}@media (max-height:560px){.wpRow .n{display:none}}@media (max-width:380px){.wpRow{font-size:9.5px}#wpEar{display:none}}`;
document.head.appendChild(st);
}

function buildUI(){
const col=document.getElementById('leftcol');
if(!col||document.getElementById('worldPanel'))return;
injectStyle();
const box=document.createElement('div');box.id='worldPanel';box.className='p';
box.innerHTML='<div id="wpHead"><span id="wpDot"></span><span class="t" id="wpTxt">Океан спокоен</span></div>'+
'<div id="wpNoiseRow"><span class="ic">👣</span><span id="wpNoise"><i></i></span><span id="wpEar">—</span></div><div id="wpList"></div>';
col.appendChild(box);
ui={head:box.querySelector('#wpHead'),txt:box.querySelector('#wpTxt'),
nrow:box.querySelector('#wpNoiseRow'),noise:box.querySelector('#wpNoise i'),ear:box.querySelector('#wpEar'),
list:box.querySelector('#wpList'),sig:null,rows:[]};
box.addEventListener('click',e=>{
const b=e.target.closest?e.target.closest('.wpRow'):null;if(!b)return;
const id=b.dataset.id==='raft'?'raft':+b.dataset.id;
pin=(pin===id)?null:id;renderUI();
if(pin!=null){const t=targets().find(q=>q.id===pin);if(t)D.toast('📍 Курс: '+t.n)}});
renderUI();
}

function renderUI(){
if(!ui)return;
const me=D.me(),k=K();
const st=k&&k.statusInfo?k.statusInfo(me):{
cls:'',txt:'Океан спокоен',pct:0,flash:false,earshot:false,full:false,earText:'—'
};
ui.head.className=st.cls;ui.txt.textContent=st.txt;
ui.noise.style.width=st.pct+'%';
ui.nrow.classList.toggle('flash',!!st.flash);
ui.nrow.classList.toggle('hear',!!st.earshot);
ui.nrow.classList.toggle('full',!!st.full);
ui.ear.textContent=st.earText;
const tg=targets(),sig=tg.map(t=>t.id).join(',');
if(sig!==ui.sig){
ui.sig=sig;
ui.list.innerHTML=tg.length?tg.map(t=>
'<button class="wpRow'+(t.id==='raft'?' raft':'')+'" data-id="'+t.id+'" type="button">'+
'<span class="i">'+t.ic+'</span><span class="n">'+t.n+'</span><span class="d" data-d="'+t.id+'">—</span>'+
(t.id==='raft'?'':'<span class="c" data-c="'+t.id+'">0</span>')+'</button>').join('')
:'<div class="wpEmpty">Впереди только вода…</div>';
ui.rows=[...ui.list.querySelectorAll('.wpRow')];
}
for(const t of tg){
const d=ui.list.querySelector('[data-d="'+t.id+'"]');if(d)d.textContent=t.sub;
const c=ui.list.querySelector('[data-c="'+t.id+'"]');
if(c){c.textContent=t.left;c.className='c'+(t.done?' off':'')}
const row=ui.rows.find(r=>r.dataset.id===String(t.id));
if(row){row.classList.toggle('on',pin===t.id);row.classList.toggle('alert',!!t.warn)}
}
}

function tick(dt){
if(!ready)return;
const k=K();
if(k)k.tick(dt);
renderUI();
}
function drawSea(g){const k=K();if(ready&&k)k.drawSea(g)}
function drawTop(g){const k=K();if(ready&&k)k.drawTop(g)}
function hit(px,py){const k=K();return(ready&&k)?k.hit(px,py):false}
function danger(){const k=K();return(ready&&k)?k.danger():0}
function noise(x,y,amt){const k=K();if(ready&&k)k.noise(x,y,amt)}
function strikeFrom(id,x,y){const k=K();return(ready&&k)?k.strikeFrom(id,x,y):false}
function playerDied(id){const k=K();return(ready&&k)?k.playerDied(id):false}
function holds(id){const k=K();return(ready&&k)?k.holds(id):false}
function dropDead(){const k=K();if(ready&&k)k.dropDead()}
function krakenPhase(){const k=K();return(ready&&k)?k.krakenPhase():null}
function krakenPos(){const k=K();return(ready&&k)?k.krakenPos():null}
function isGrabbed(){const k=K();return(ready&&k)?k.isGrabbed():null}
function netState(){const k=K();return(ready&&k)?k.netState():{}}
function applyState(s){const k=K();if(ready&&k)k.applyState(s)}
function applyEvent(e){const k=K();if(ready&&k)k.applyEvent(e);renderUI()}
const serialize=()=>({});
function restore(){
pin=null;
const k=K();
if(k)k.restore();
if(ui)ui.sig=null;
renderUI();
}
function setDifficulty(v){
if(!['calm','normal','storm'].includes(v))return;
diff=v;try{localStorage.setItem('rif_threat',v)}catch(e){}
const k=K();
if(k&&k.onDifficultyChange)k.onDifficultyChange(v);
renderUI();
}
function init(d){
if(ready)return true;
D=d;
const k=K();
if(k)k.init(Object.assign({},d,{difficulty:()=>diff}));
buildUI();
ready=true;
renderUI();
return true;
}
window.RaftWorld={
init,tick,drawSea,drawTop,drawWaypoint,hit,danger,noise,
strikeFrom,playerDied,holds,dropDead,krakenPhase,
krakenPos,isGrabbed,netState,applyState,applyEvent,
serialize,restore,setDifficulty,
difficulty:()=>diff,isReady:()=>ready
};
})();