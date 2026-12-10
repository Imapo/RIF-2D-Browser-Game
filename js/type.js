/* ============================================================
   RIF · ТИПОГРАФИКА: одна гарнитура на всю игру.
   Inter (кириллица + латиница), четыре веса: 400 / 600 / 700 / 900.
   HUD living в трёх кеглях: 13 / 11 / 9 — без мелкой ряби.
   Модуль приводит к общему виду и DOM, и весь canvas-текст
   (render / player / world / inventory / upgrades / loot / intro)
   без правок в этих файлах.
   ============================================================ */
(function(){
'use strict';
if(window.__rifType)return;window.__rifType=true;

const FAMILY="'Inter'";
const STACK=FAMILY+",system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,"+
 "'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif";
const CDN='https://cdn.jsdelivr.net/npm/@fontsource/inter@5.0.16/files/';
const MIRROR='https://unpkg.com/@fontsource/inter@5.0.16/files/';
const CYR='U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116';
const LAT='U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,'+
 'U+2000-206F,U+2074,U+20AC,U+2112,U+2122,U+2190-2193,U+2212,U+2215,U+FEFF,U+FFFD';

try{
 const pre=document.createElement('link');
 pre.rel='preconnect';pre.href='https://cdn.jsdelivr.net';pre.crossOrigin='anonymous';
 document.head.appendChild(pre);
}catch(e){}

function faces(){
 let css='';
 for(const w of [400,600,700,900]){
  for(const [sub,range] of [['cyrillic',CYR],['latin',LAT]]){
   const file='inter-'+sub+'-'+w+'-normal.woff2';
   css+='@font-face{font-family:'+FAMILY+';font-style:normal;font-weight:'+w+
    ';font-display:swap;src:url('+CDN+file+') format("woff2"),url('+MIRROR+file+
    ') format("woff2");unicode-range:'+range+'}';
  }
 }
 return css;
}

const CSS=faces()+`
:root{
 --rif-font:${STACK};
 --f-micro:9px; --f-tiny:10px; --f-xs:11px; --f-sm:12px;
 --f-md:13px; --f-lg:14px; --f-xl:16px;
 --w-text:400; --w-label:600; --w-strong:700; --w-display:900;
 --t-tight:-0.012em; --t-body:-0.006em; --t-caps:0.09em; --t-code:0.08em;
 /* HUD: ровно три кегля */
 --hud-a:13px;   /* главное: имена, код комнаты, заголовки, цели */
 --hud-b:11px;   /* служебное: подписи, статусы, дистанции, счётчики */
 --hud-c:9px;    /* только микро-бейджи «хост» / «вы» */
 --hud-lh:1.25;
 --sb-track:rgba(127,127,127,.15);
 --sb-a:var(--acc2,#ffc46b); --sb-b:var(--acc,#e0922f);
}
*,*::before,*::after{
 font-family:var(--rif-font)!important;
 font-feature-settings:'tnum' 1,'cv05' 1;
 font-variant-numeric:tabular-nums;
 font-optical-sizing:auto;
}
html,body{
 font-size:var(--f-lg);font-weight:var(--w-text);line-height:1.4;
 letter-spacing:var(--t-body);
 -webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;
 text-rendering:optimizeLegibility;
}
button,input,select,textarea{font:inherit;letter-spacing:inherit}
::placeholder{font-weight:var(--w-text);letter-spacing:0;opacity:.62}
::selection{background:rgba(255,196,107,.34);color:inherit}
:where(button,select,input,a,[tabindex]):focus-visible{
 outline:2px solid var(--acc2,#ffc46b);outline-offset:2px}

/* --- полосы прокрутки в палитре игры --- */
*{scrollbar-width:thin;scrollbar-color:var(--sb-b) var(--sb-track)}
*::-webkit-scrollbar{width:9px;height:9px}
*::-webkit-scrollbar-track{background:var(--sb-track);border-radius:6px}
*::-webkit-scrollbar-thumb{
 background:linear-gradient(180deg,var(--sb-a),var(--sb-b));
 border-radius:6px;border:2px solid transparent;background-clip:padding-box}
*::-webkit-scrollbar-thumb:hover{
 background:linear-gradient(180deg,#ffe6bd,#f2a63e);background-clip:padding-box}
*::-webkit-scrollbar-corner{background:transparent}

/* ============================================================
   HUD · ЛЕВАЯ КОЛОНКА: три кегля, один межстрочный интервал.
   Селекторы с #leftcol перебивают стили ui.js и world.js
   независимо от порядка загрузки.
   ============================================================ */
#leftcol .p,#leftcol .p *{line-height:var(--hud-lh)}

/* главное — 13 */
#leftcol .hrow.top b,
#leftcol .cname,
#leftcol #roomBox b,
#leftcol #wpHead,
#leftcol #wpHead .t,
#leftcol .wpRow .n,
#leftcol .wpRow .i,
#leftcol .icon-btn.sm,
#leftcol #zoom .zb{
 font-size:var(--hud-a);
 letter-spacing:var(--t-tight);
}
#leftcol .hrow.top b,
#leftcol .cname,
#leftcol #wpHead,
#leftcol .wpRow .n{font-weight:var(--w-strong)}
#leftcol #roomBox b{
 font-weight:var(--w-strong);
 letter-spacing:var(--t-code);
 line-height:1;
}

/* служебное — 11 */
#leftcol .hrow,
#leftcol .csub,
#leftcol #roomBox .rlbl,
#leftcol #zoomVal,
#leftcol #zoom span,
#leftcol #wpNoiseRow,
#leftcol #wpNoiseRow .ic,
#leftcol #wpEar,
#leftcol .wpRow,
#leftcol .wpRow .d,
#leftcol .wpRow .c,
#leftcol .wpEmpty,
#leftcol .crewHead,
#leftcol .crewHead b{
 font-size:var(--hud-b);
 letter-spacing:0;
 font-weight:var(--w-label);
}
#leftcol #roomBox .rlbl,
#leftcol #wpEar,
#leftcol .crewHead{
 letter-spacing:.05em;
 text-transform:uppercase;
 font-weight:var(--w-strong);
 opacity:.8;
}
#leftcol .wpRow .d{font-weight:var(--w-label);opacity:.75}
#leftcol .wpRow .c{font-weight:var(--w-strong);min-width:16px;height:16px;border-radius:8px}
#leftcol .wpEmpty{font-weight:var(--w-text);opacity:.8}

/* микро-бейджи — 9 */
#leftcol .ctag{
 font-size:var(--hud-c);
 font-weight:var(--w-strong);
 letter-spacing:.04em;
 line-height:1.2;
}

/* код комнаты: компактно и без обрезки на нормальных ширинах */
#leftcol #roomBox{gap:5px}
#leftcol #roomBox .rlbl{flex:0 0 auto}
#leftcol #roomBox b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#leftcol #roomCopy{flex:0 0 auto}

/* строки целей и экипажа держат один ритм */
#leftcol .wpRow{gap:5px;padding:3px 5px}
#leftcol .crewRow{gap:6px;padding:4px 6px}
#leftcol .cline{gap:4px}
#leftcol .cmeta{gap:2px}

@media (max-width:380px){
 #leftcol #roomBox .rlbl{display:none}
 #leftcol .wpRow .d{opacity:.7}
}
@media (max-height:560px){
 #leftcol .wpRow .n{display:none}
}

/* --- мастерская --- */
#shopHead h3{font-size:15px;font-weight:var(--w-strong);letter-spacing:var(--t-tight)}
.up b{font-size:var(--f-md);font-weight:var(--w-strong);letter-spacing:var(--t-tight)}
.up i{font-size:var(--f-sm);font-weight:var(--w-strong);letter-spacing:0}
.up small{font-size:var(--f-xs);font-weight:var(--w-text);line-height:1.4}
.up em{font-size:10.5px;font-weight:var(--w-label);letter-spacing:0}

/* --- настройки --- */
#setHead h2{font-size:var(--f-xl);font-weight:var(--w-strong);letter-spacing:var(--t-tight)}
#setHead .badge{font-size:10.5px;font-weight:var(--w-label);letter-spacing:.02em}
.tab{font-size:var(--f-sm);font-weight:var(--w-label);letter-spacing:0}
.tab.on{font-weight:var(--w-strong)}
.card h4{font-size:var(--f-md);font-weight:var(--w-strong);letter-spacing:var(--t-tight)}
.card h4 .hint{font-size:10.5px;font-weight:var(--w-label);letter-spacing:0}
.legend{font-size:11.5px;font-weight:var(--w-text);line-height:1.5}
.legend b{font-weight:var(--w-strong)}
.btn{font-size:12.5px;font-weight:var(--w-label);letter-spacing:.005em}
.btn.primary,.btn.blue{font-weight:var(--w-strong)}
.btn.sm{font-size:11.5px}
.fld{font-size:var(--f-md);font-weight:var(--w-text);letter-spacing:0}
.sel{font-size:var(--f-md);font-weight:var(--w-label);letter-spacing:0}
.lbl{font-size:11.5px;font-weight:var(--w-label);letter-spacing:0}
.swrow{font-size:12.5px;font-weight:var(--w-label);letter-spacing:0}
.val{font-size:11.5px;font-weight:var(--w-strong);letter-spacing:0}
.note{font-size:var(--f-xs);font-weight:var(--w-text);line-height:1.5}

/* --- бинды --- */
.bindRow .bl{font-size:12.5px;font-weight:var(--w-label);letter-spacing:0}
.chip2{font-size:11.5px;font-weight:var(--w-label);letter-spacing:0}
.chip2 b{font-weight:var(--w-strong);letter-spacing:.02em}
.chip2.add{font-weight:var(--w-label)}

/* --- выбор персонажа и мира --- */
.pickHead h2{font-size:var(--f-xl);font-weight:var(--w-strong);letter-spacing:var(--t-tight)}
.pickCol h4{font-size:12.5px;font-weight:var(--w-strong);letter-spacing:var(--t-tight)}
.mini{font-size:var(--f-xs);font-weight:var(--w-label);letter-spacing:0}
.mini.primary{font-weight:var(--w-strong)}
.pickRow .nm{font-size:12.5px;font-weight:var(--w-strong);letter-spacing:var(--t-tight)}
.pickRow .sub{font-size:10.5px;font-weight:var(--w-text);letter-spacing:0;line-height:1.4}
.pickEmpty{font-size:11.5px;font-weight:var(--w-text);line-height:1.5}
.crRow label{font-size:var(--f-xs);font-weight:var(--w-label);letter-spacing:0}
.crRow select{font-size:var(--f-sm);font-weight:var(--w-label)}
.pickNote{font-size:10.5px;font-weight:var(--w-text);line-height:1.55}
.roleBtn{font-size:var(--f-sm);font-weight:var(--w-label);letter-spacing:0}
.roleBtn.on{font-weight:var(--w-strong)}
#pickCode{font-size:var(--f-md);font-weight:var(--w-strong);letter-spacing:var(--t-code)}
#pickCode::placeholder{font-weight:var(--w-text);letter-spacing:0}
.playBig{font-size:15px;font-weight:var(--w-strong);letter-spacing:.06em}

/* --- сообщения и меню предмета --- */
#toast{font-size:12.5px;font-weight:var(--w-label);letter-spacing:0}
#alert{font-size:12.5px;font-weight:var(--w-strong);letter-spacing:0}
#ctxMenu .ttl{font-size:var(--f-sm);font-weight:var(--w-strong);letter-spacing:var(--t-tight)}
#ctxMenu .sub{font-size:var(--f-tiny);font-weight:var(--w-label);letter-spacing:0}
#ctxMenu button{font-size:12.5px;font-weight:var(--w-label);letter-spacing:0}

/* --- заставка --- */
.ibadge{font-size:10.5px;font-weight:var(--w-strong);letter-spacing:.16em}
.wordmark{font-weight:var(--w-display);letter-spacing:.22em;line-height:.86}
.tagline{font-weight:var(--w-strong);letter-spacing:.5em;line-height:1.3}
.isub{font-weight:var(--w-text);line-height:1.55;letter-spacing:var(--t-body)}
.ibtn{font-size:14.5px;font-weight:var(--w-strong);letter-spacing:.01em}
.chip{font-size:10.5px;font-weight:var(--w-label);letter-spacing:0}
.chip b{font-weight:var(--w-strong)}
.ihint{font-size:10.5px;font-weight:var(--w-text);letter-spacing:0}

@media (max-width:820px){
 .tab{font-size:10.5px}
}
@media (max-width:380px){
 .tab{font-size:10px;letter-spacing:-.01em}
}
`;

const style=document.createElement('style');
style.id='rifType';style.textContent=CSS;
document.head.appendChild(style);

/* ---------- приведение canvas-текста к той же гарнитуре ---------- */
const NUM=/([0-9]+(?:\.[0-9]+)?)px/;
const LEAD=/^\s*(italic\s+|oblique\s+)?([1-9]00|bold|bolder|lighter|normal)\b/i;
const NAMED={normal:400,bold:700,bolder:700,lighter:400};
const cache=new Map();

function snap(w){
 if(w<=450)return 400;
 if(w<=650)return 600;
 if(w<=800)return 700;
 return 900;
}
function normalize(src){
 if(typeof src!=='string'||!src)return src;
 const hit=cache.get(src);
 if(hit!==undefined)return hit;
 const m=NUM.exec(src);
 if(!m){cache.set(src,src);return src}
 const size=parseFloat(m[1]);
 if(!(size>0)){cache.set(src,src);return src}
 let weight=400,italic='';
 const lead=LEAD.exec(src);
 if(lead){
  if(lead[1])italic='italic ';
  const t=lead[2].toLowerCase();
  weight=NAMED[t]!==undefined?NAMED[t]:snap(parseInt(t,10)||400);
 }else weight=snap(400);
 const out=italic+weight+' '+m[1]+'px '+STACK;
 if(cache.size>600)cache.clear();
 cache.set(src,out);
 return out;
}

function patch(proto){
 if(!proto)return;
 let desc=null,p=proto;
 while(p){
  const d=Object.getOwnPropertyDescriptor(p,'font');
  if(d&&d.get&&d.set){desc=d;break}
  p=Object.getPrototypeOf(p);
 }
 if(!desc||proto.__rifFontPatched)return;
 try{
  Object.defineProperty(proto,'font',{
   configurable:true,enumerable:false,
   get(){return desc.get.call(this)},
   set(v){desc.set.call(this,normalize(v))}
  });
  proto.__rifFontPatched=true;
 }catch(e){}
}
if(window.CanvasRenderingContext2D)patch(CanvasRenderingContext2D.prototype);
if(window.OffscreenCanvasRenderingContext2D)patch(OffscreenCanvasRenderingContext2D.prototype);

/* ---------- готовность гарнитуры ---------- */
document.documentElement.setAttribute('data-font','loading');
if(document.fonts&&document.fonts.load){
 const want=['400 13px Inter','600 12px Inter','700 13px Inter','900 64px Inter'];
 Promise.all(want.map(f=>document.fonts.load(f,'Риф 123'))).then(()=>{
  document.documentElement.setAttribute('data-font','ready');
 }).catch(()=>{
  document.documentElement.setAttribute('data-font','fallback');
 });
 setTimeout(()=>{
  if(document.documentElement.getAttribute('data-font')==='loading')
   document.documentElement.setAttribute('data-font','fallback');
 },6000);
}else document.documentElement.setAttribute('data-font','fallback');

window.RifType={family:FAMILY,stack:STACK,normalize:normalize};
})();