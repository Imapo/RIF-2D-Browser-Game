/* ============================================================
   RIF — фоновая музыка. Автономный плеер.
   Случайный бесконечный порядок без повторов («мешок»),
   кроссфейд между треками, отдельная громкость.
   Старт ретраится при каждом жесте, пока браузер не разрешит play().
   Новые треки просто добавляй в массив TRACKS.
   ============================================================ */
(function(){
'use strict';
const TRACKS=[
 {src:'music/track-01.ogg',title:'Трек 01'},
 {src:'music/track-02.ogg',title:'Трек 02'},
 {src:'music/track-03.ogg',title:'Трек 03'},
 {src:'music/track-04.ogg',title:'Трек 04'},
 {src:'music/track-05.ogg',title:'Трек 05'},
 {src:'music/track-06.ogg',title:'Трек 06'},
 {src:'music/track-07.ogg',title:'Трек 07'},
 {src:'music/track-08.ogg',title:'Трек 08'},
 {src:'music/track-09.ogg',title:'Трек 09'},
 {src:'music/track-10.ogg',title:'Трек 10'},
 {src:'music/track-11.ogg',title:'Трек 11'},
 {src:'music/track-12.ogg',title:'Трек 12'},
 {src:'music/track-13.ogg',title:'Трек 13'},
 {src:'music/track-14.ogg',title:'Трек 14'},
 {src:'music/track-15.ogg',title:'Трек 15'},
 {src:'music/track-16.ogg',title:'Трек 16'},
 /* ↓ добавляй новые треки сюда — плеер подхватит их автоматически */
];
let on=true,vol=.6,muted=false,suspended=false,started=false;
try{
 if(localStorage.getItem('rif_music_on')==='0')on=false;
 const v=parseFloat(localStorage.getItem('rif_music_vol'));if(v>=0&&v<=1)vol=v;
}catch(e){}
const els=[null,null];
let use=0,bag=[],cur=-1,title='',playing=false,pending=false,hiddenPause=false,errStreak=0,onTitle=null;
const target=()=>(on&&!muted&&!suspended)?vol:0;
const active=()=>els[use];
function fade(el,ms,done){
 if(el._fadeT)clearInterval(el._fadeT);
 const v0=el.volume,steps=Math.max(1,Math.round(ms/60));let i=0;
 el._fadeT=setInterval(()=>{i++;el.volume=Math.max(0,v0*(1-i/steps));
  if(i>=steps){clearInterval(el._fadeT);el._fadeT=null;el.pause();if(done)done()}},60);
}
function ramp(el,ms){
 if(el._fadeT)clearInterval(el._fadeT);
 const v0=el.volume,v1=target(),steps=Math.max(1,Math.round(ms/60));let i=0;
 el._fadeT=setInterval(()=>{i++;el.volume=Math.max(0,Math.min(1,v0+(v1-v0)*(i/steps)));
  if(i>=steps){clearInterval(el._fadeT);el._fadeT=null}},60);
}
function nextIndex(){
 if(!TRACKS.length)return -1;
 if(bag.length===0){
  bag=TRACKS.map((t,i)=>i);
  for(let i=bag.length-1;i>0;i--){const j=(Math.random()*(i+1))|0;const tmp=bag[i];bag[i]=bag[j];bag[j]=tmp}
  if(bag.length>1&&bag[0]===cur)bag.push(bag.shift());
 }
 return bag.shift();
}
function play(idx){
 if(idx<0||!TRACKS.length)return;
 const old=active();
 use=1-use;
 let el=els[use];
 if(!el){el=els[use]=new Audio();el.preload='auto'}
 if(el._fadeT){clearInterval(el._fadeT);el._fadeT=null}
 el.src=TRACKS[idx].src;
 el.volume=0;
 cur=idx;title=TRACKS[idx].title||TRACKS[idx].src;
 if(onTitle)onTitle(title);
 el.onended=()=>{if(el===active()&&on&&!suspended)play(nextIndex())};
 el.onerror=()=>{
  if(el!==active())return;
  pending=false;
  errStreak++;
  if(onTitle)onTitle('⚠ не читается: '+title);
  if(errStreak>=TRACKS.length){if(onTitle)onTitle('музыка не найдена в папке music/');playing=false;return}
  play(nextIndex());
 };
 pending=true;
 el.play().then(()=>{
  if(el!==active()){pending=false;return}
  errStreak=0;pending=false;playing=true;ramp(el,900);
  if(old&&old!==el&&!old.paused)fade(old,1500);
 }).catch(err=>{
  if(el!==active()){pending=false;return}
  pending=false;playing=false;
  /* NotAllowedError = браузер ещё не дал разрешение: просто попробуем на следующем жесте */
 });
}
/* старт: безопасен к повторным вызовам — крутится на каждом жесте, пока не заиграет */
function start(){
 if(!on||!TRACKS.length||playing||pending)return;
 started=true;play(nextIndex());
}
function setEnabled(v){
 on=!!v;try{localStorage.setItem('rif_music_on',on?'1':'0')}catch(e){}
 if(on){if(!playing&&!pending){started=true;play(nextIndex())}else{const el=active();if(el&&!el.paused)ramp(el,400)}}
 else{const el=active();if(el&&!el.paused)fade(el,600);playing=false;pending=false}
}
function setVolume(v){
 vol=Math.max(0,Math.min(1,v));
 try{localStorage.setItem('rif_music_vol',String(vol))}catch(e){}
 const el=active();if(el&&!el.paused)ramp(el,250);
}
function setMuted(v){muted=!!v;const el=active();if(el&&!el.paused)ramp(el,300)}
function setSuspended(v){
 suspended=!!v;const el=active();if(!el)return;
 if(suspended){if(!el.paused){hiddenPause=true;el.pause()}}
 else if(hiddenPause&&on){hiddenPause=false;el.play().catch(()=>{})}
}
function next(){if(!TRACKS.length||pending)return;started=true;play(nextIndex())}
function state(){const el=active();return{on,vol,title,playing:!!(el&&!el.paused)}}
window.RaftMusic={
 init(o){if(o&&o.onTitle)onTitle=o.onTitle;return !!TRACKS.length},
 start,setEnabled,setVolume,setMuted,setSuspended,next,state,
 count:()=>TRACKS.length
};
})();