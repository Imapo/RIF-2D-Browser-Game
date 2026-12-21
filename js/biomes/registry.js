'use strict';
/* ============================================================
RIF · РЕЕСТР БИОМОВ И РАСТЕНИЙ (автономный от core.js)
Биом:   RaftBiomes.register({id, palette, populate, shapeAt, bakeTerrain, drawIsland, props:{...}})
Растение/камень: RaftBiomes.registerProp(kind, {
  ground, canopy,            // в каких слоях рисуется
  stone, tree, tall,         // флаги для перекрытия/растворения
  base(g,p,X,Y,F,q,bioId),   // нижний слой (ствол, основание)
  top(g,p,X,Y,F,q,a,bioId),  // верхний слой (крона, верх камня)
  shadow(p)->{w,h,d,rot},    // спецификация тени (или null)
  drawShadow(g,X,Y,p,F,sp),  // своя тень целиком (опционально)
  box(p)->{x,y0,y1},         // силуэт для растворения кроны
  collide(x,y,pr,p,cx,cy)->{x,y}|null,  // СВОЯ коллизия
  hit(x,y,pr,p,cx,cy,o)->bool,          // попадание снаряда
  topH(p)->number            // высота для пролёта снарядов
})
Локальный override чужого растения внутри биома: props:{pine:{shadow(p){...}}}
============================================================ */
(function(){
const TAU=Math.PI*2,ISL_SQUASH=.82,LIGHT={x:.56,y:.32};
const ROCK_POOL=['boulder','boulder','boulder','mossStone','mossStone','cluster','cluster','flatRock','flatRock','slab','slab','spire','crag','cairn','pebbles','pebbles','splitRock','monolith','arch'];
const STONE_KINDS=new Set(['column','idol','ice','boulder','splitRock','mossStone','flatRock','slab','spire','monolith','crag','cairn','arch','cluster','pebbles']);
const GROUND_KINDS=new Set(['lava','drift','pool','paving','column','idol','ice','grass','flower','scree','shroom','log','stump','bone','pebbles','bush','shrub','fern','tree','pine','palmTree','deadTree','boulder','splitRock','mossStone','flatRock','slab','spire','monolith','crag','cairn','arch','cluster','coralHead','trashPile','cocoon']);
const TOP_KINDS=new Set(['column','idol','ice','bush','shrub','fern','reed','tree','pine','palmTree','deadTree','boulder','splitRock','mossStone','slab','spire','monolith','crag','cairn','arch','cluster','coralHead','trashPile','web','cocoon']);
const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
function shade(hex,k){const n=parseInt(hex.slice(1),16);let r=(n>>16)&255,g=(n>>8)&255,b=n&255;
if(k>=0){r+=(255-r)*k;g+=(255-g)*k;b+=(255-b)*k}else{r*=1+k;g*=1+k;b*=1+k}
return 'rgb('+(r|0)+','+(g|0)+','+(b|0)+')'}
function defaultShape(isl,a){return isl.r*(.86+.10*Math.sin(3*a+isl.seed)+.065*Math.cos(5*a+isl.seed*2.3)+.04*Math.sin(7*a+isl.seed*1.7)+.028*Math.cos(2*a-isl.seed*.9))}
/* ---------- общие утилиты рисования (доступны всем биомам) ---------- */
function softEllipse(g,x,y,rx,ry,rot,a,col){
if(a<=.004||rx<=.2||ry<=.2)return;
g.save();g.translate(x,y);g.rotate(rot);g.scale(1,Math.max(.08,ry/rx));
const gr=g.createRadialGradient(0,0,rx*.10,0,0,rx);
gr.addColorStop(0,'rgba('+col+','+a.toFixed(3)+')');
gr.addColorStop(.52,'rgba('+col+','+(a*.70).toFixed(3)+')');
gr.addColorStop(1,'rgba('+col+',0)');
g.fillStyle=gr;g.beginPath();g.arc(0,0,rx,0,TAU);g.fill();g.restore();
}
function drawShadow(g,X,Y,sp,F,kind){
const col=F.shadow;
if(kind==='tree'||kind==='pine'||kind==='palmTree'||kind==='deadTree'){
const ex=X+sp.h*LIGHT.x*.75,ey=Y+sp.h*LIGHT.y*.75,t=sp.w*.13;
g.fillStyle='rgba('+col+','+(.26*sp.d).toFixed(3)+')';
g.beginPath();g.moveTo(X-t*.5,Y+t*.5);g.lineTo(ex,ey+t*.4);g.lineTo(ex+t*.3,ey-t*.4);g.lineTo(X+t*.5,Y-t*.5);g.closePath();g.fill();
const thin=kind==='deadTree'?.45:1;
for(const[dx,dy,k]of[[0,0,1],[-.55,-.1,.7],[.55,.18,.68],[.1,-.32,.6]])
softEllipse(g,ex+dx*sp.w,ey+dy*sp.w,sp.w*1.15*k,sp.w*.7*k,.45,.27*sp.d*thin,col);
softEllipse(g,X,Y+1,sp.w*.45,sp.w*.2,0,.4*sp.d,col);
return;
}
const rot=sp.rot!=null?sp.rot:.30;
softEllipse(g,X+sp.h*LIGHT.x*.45,Y+1.4+sp.h*LIGHT.y*.45,sp.w*.85+sp.h*.3,sp.w*.34+sp.h*.085,sp.rot!=null?rot:.52,.24*sp.d,col);
softEllipse(g,X,Y+1.5,sp.w*.82,sp.w*.32,0,.32*sp.d,col);
}
function tinyShadow(g,X,Y,sp,F){
g.fillStyle='rgba('+F.shadow+','+(.24*sp.d).toFixed(3)+')';
g.beginPath();g.ellipse(X+sp.h*LIGHT.x*.7,Y+1.2+sp.h*LIGHT.y*.7,sp.w*.86+sp.h*.22,sp.w*.32+sp.h*.06,.3,0,TAU);g.fill();
}
function jitterPoly(g,X,Y,rx,ry,sd,n,amp){
g.beginPath();
for(let i=0;i<n;i++){const a=i/n*TAU,j=1+(hs(sd,i+3)-.5)*amp;
const x=X+Math.cos(a)*rx*j,y=Y+Math.sin(a)*ry*j;
i?g.lineTo(x,y):g.moveTo(x,y);}
g.closePath();
}
function lichen(g,X,Y,w,h,sd,n){
for(let i=0;i<n;i++){const a=hs(sd,i+61)*TAU,d=w*(.2+hs(sd,i+71)*.6);
const x=X+Math.cos(a)*d,y=Y-h*.34+Math.sin(a)*d*.5;
g.fillStyle=i%2?'rgba(150,168,120,.22)':'rgba(198,206,180,.16)';
g.beginPath();g.ellipse(x,y,w*(.08+hs(sd,i+81)*.12),w*(.05+hs(sd,i+91)*.07),a,0,TAU);g.fill();}
}
function cracks(g,X,Y,w,h,sd,n){
g.strokeStyle='rgba(18,20,18,.42)';g.lineWidth=.8;
for(let i=0;i<n;i++){const a=hs(sd,i+31)*TAU;
const x0=X+Math.cos(a)*w*.45,y0=Y-h*.42+Math.sin(a)*h*.34;
g.beginPath();g.moveTo(x0,y0);
g.lineTo(x0+Math.cos(a+1.1)*w*.32,y0+Math.sin(a+1.1)*h*.26);
g.lineTo(x0+Math.cos(a+.4)*w*.5,y0+Math.sin(a+.4)*h*.44);g.stroke();}
}
function stoneGrad(g,x,y,w,h,F,tone){
const base=tone<.5?F.stone:F.stone2;
const gr=g.createLinearGradient(x-w,y-h,x+w*.8,y+h);
gr.addColorStop(0,shade(base,.32));gr.addColorStop(.40,shade(base,.08));
gr.addColorStop(.72,base);gr.addColorStop(1,shade(base,-.42));
return gr;
}
const state={ctx:null,modules:new Map(),order:[],sprites:new Map(),props:new Map(),defVer:0};
function register(mod){if(!mod||!mod.id)return;state.modules.set(mod.id,mod);if(!state.order.includes(mod.id))state.order.push(mod.id);state.defVer++}
function registerProp(kind,def){if(!kind||!def)return;const prev=state.props.get(kind);state.props.set(kind,prev?Object.assign({},prev,def):Object.assign({},def));state.defVer++}
function prop(kind){return state.props.get(kind)||null}
function get(id){return state.modules.get(id)||state.modules.get('sand')||null}
function all(){return state.order.map(id=>state.modules.get(id)).filter(Boolean)}
function bindContext(ctx){state.ctx=ctx}
function ctx(){return state.ctx||{}}
window.RaftBiomes={TAU,ISL_SQUASH,LIGHT,ROCK_POOL,STONE_KINDS,GROUND_KINDS,TOP_KINDS,
hs,clamp,shade,defaultShape,
utils:{softEllipse,drawShadow,tinyShadow,jitterPoly,lichen,cracks,stoneGrad},
state,register,registerProp,prop,get,all,bindContext,ctx};
})();