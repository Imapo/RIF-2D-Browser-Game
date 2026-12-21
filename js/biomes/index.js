'use strict';
(function(){
const R=window.RaftBiomes;
const{TAU,ISL_SQUASH,ROCK_POOL,STONE_KINDS,GROUND_KINDS,TOP_KINDS,hs,utils}=R;
const TREE_KINDS=new Set(['tree','pine','palmTree','deadTree']);
const TALL_KINDS=new Set(['crag','spire','column','idol','ice']);
/* ---------- кэш слитых определений kind (глобальный + локальный override биома) ---------- */
const defCache=new Map();let defVer=-1;
function defFor(bioId,kind){
if(defVer!==R.state.defVer){defCache.clear();defVer=R.state.defVer}
const key=bioId+'|'+kind;
if(defCache.has(key))return defCache.get(key);
const mod=R.get(bioId),glob=R.prop(kind),loc=mod&&mod.props?mod.props[kind]:null;
const d=(glob||loc)?Object.assign({},glob,loc):null;
defCache.set(key,d);return d;
}
function biomeList(){return R.all().map(b=>({id:b.id,n:b.name,ic:b.icon,bias:b.lootBias,uniqueLoot:b.uniqueLoot||null,fauna:b.fauna,flora:b.palette}))}
function biomeOf(id){const mod=R.get(id);return{id:mod.id,n:mod.name,ic:mod.icon,bias:mod.lootBias,uniqueLoot:mod.uniqueLoot||null,fauna:mod.fauna,flora:mod.palette,module:mod}}
function islR(isl,a){const mod=R.get(isl.bio);return typeof mod.shapeAt==='function'?mod.shapeAt(isl,a):R.defaultShape(isl,a)}
function islandTier(seed){const h=hs(seed,9);if(h<.20)return'tiny';if(h>.62)return'major';return'medium'}
function islandRadius(seed,tier){
if(tier==='tiny')return 340+hs(seed,2)*130;
if(tier==='major')return 1080+hs(seed,2)*420;
return 660+hs(seed,2)*240;
}
function pickBiomeId(seed){const list=R.all();const h=hs(seed,29);return list[Math.min(list.length-1,Math.floor(h*list.length))].id}
function makeIsland(id,wx,y,seed,taken,opts){
const c=R.ctx();
const mod=opts&&opts.bio?R.get(opts.bio):R.get(pickBiomeId(seed));
const tier=(opts&&opts.tier)||islandTier(seed);
const baseR=opts&&opts.r!=null?opts.r:islandRadius(seed,tier);
const landmark=hs(seed,11)>(tier==='major'?.10:.40);
const isl={id,wx,y,r:baseR,seed,tier,landmark,bio:mod.id,name:mod.name,ic:mod.icon,
bias:mod.lootBias,uniqueLoot:mod.uniqueLoot||null,taken:(taken|0),_seeded:false,x:wx-(c.travel||0)};
if(typeof mod.onCreateIsland==='function')mod.onCreateIsland(isl,opts);
return isl;
}
const helpers={
area:isl=>Math.PI*isl.r*isl.r*ISL_SQUASH/1e6,
inside:(isl,x,y,k)=>Math.hypot(x,y/ISL_SQUASH)<islR(isl,Math.atan2(y/ISL_SQUASH,x))*k,
clear:(isl,x,y)=>!(isl.poi||[]).some(q=>Math.hypot(q.ox-x,q.oy-y)<130),
scatterRange(isl,props,push,count,salt,d0,d1,fn){
const sd=isl.seed,radius=isl.r;
for(let i=0;i<count;i++){
const k=salt+i*11,a=hs(sd,k)*TAU,d=radius*(d0+hs(sd,k+1)*(d1-d0));
const x=Math.cos(a)*d,y=Math.sin(a)*d*ISL_SQUASH;
if(this.inside(isl,x,y,.85)&&this.clear(isl,x,y))fn(x,y,k);
}
},
scatterCrags(isl,props,push,count,salt){
const sd=isl.seed;
this.scatterRange(isl,props,push,count,salt,.16,.78,(x,y,k)=>{
const dir=hs(sd,k+2)*TAU;
for(let j=0;j<4;j++){
const px=x+Math.cos(dir)*j*76,py=y+Math.sin(dir)*j*52;
const r=48+hs(sd,k+3+j)*44;
if(!this.inside(isl,px,py,.84)||!this.clear(isl,px,py))continue;
const shape=hs(sd,k+j*7+40)*5|0;
const tall=[1.45,2.4,2.05,1.25,2.5][shape]*(.82+hs(sd,k+j*3+60)*.55);
const h=Math.min(285,r*tall),w=256*r/100,baseHalfX=w*.28;
push('crag',px,py,{big:true,shape,r,h,cr:r*.50,sy:.52,
cliffShape:{halfX:baseHalfX,yTop:-26,yBot:-8,yScale:.50},
tone:hs(sd,k+j+2),peaks:4});
}
});
},
scatterPalms(isl,props,push,count,salt){
const sd=isl.seed;
this.scatterRange(isl,props,push,count,salt,.3,.85,(x,y,k)=>{
for(const[dx,dy,sk]of[[0,0,k],[62,18,k+4]]){
if(!this.inside(isl,x+dx,y+dy,.84)||!this.clear(isl,x+dx,y+dy))continue;
const h=165+hs(sd,sk)*55;
push('palmTree',x+dx,y+dy,{h,w:h*.64,trunk:h*.075,cr:h*.041,
tone:hs(sd,sk+1),sway:hs(sd,sk+2)*TAU,lean:(hs(sd,sk+3)-.5)*.12,layers:5});
}
});
},
scatterStones(isl,props,push,count,salt){
const sd=isl.seed;
this.scatterRange(isl,props,push,count,salt,.3,.85,(x,y,k)=>{
for(let j=0;j<3;j++){
const r=(30-j*8)+hs(sd,k+j)*10;
push(j?'boulder':'mossStone',x+j*r*1.5,y+(j%2)*14,{r,h:r*(j?.85:.6),cr:r*.8,tone:hs(sd,k+5),mossy:true});
}
});
},
scatterGroves(isl,props,push,cfg){
const c=R.ctx(),q=c.floraQ?c.floraQ():1;
const sd=isl.seed,radius=isl.r,area=this.area(isl);
const n=Math.round(area*(cfg.density||2.4))+5;
for(let g=0;g<n;g++){
const a=(g+hs(sd,g+1)*.7)/n*TAU;
const d=radius*(g%4===3?.34+hs(sd,g+2)*.18:.66+hs(sd,g+3)*.16);
const cx=Math.cos(a)*d,cy=Math.sin(a)*d*ISL_SQUASH;
const count=Math.round((cfg.groveCount||(7+hs(sd,g+4)*9))*(.5+q*.5));
for(let i=0;i<count;i++){
const k=1000+g*97+i*7,t=i*2.4,rr=44*Math.sqrt(i)*(.9+hs(sd,k)*.3);
const x=cx+Math.cos(t)*rr*1.25,y=cy+Math.sin(t)*rr*.8;
if(!this.inside(isl,x,y,.84)||!this.clear(isl,x,y))continue;
if(props.some(p=>p.big&&Math.hypot(p.ox-x,p.oy-y)<p.r+62))continue;
if(props.some(p=>p.trunk&&Math.hypot(p.ox-x,(p.oy-y)/ISL_SQUASH)<58))continue;
const kind=cfg.palm?'palmTree':cfg.mainKind;
const h=(kind==='palmTree'?165:150)+hs(sd,k)*55;
push(kind,x,y,{h,w:h*(kind==='pine'?.5:.64),trunk:h*.075,cr:h*.041,
tone:hs(sd,k+1),sway:hs(sd,k+2)*TAU,lean:(hs(sd,k+3)-.5)*.12,layers:5});
}
for(let i=0;i<5;i++){
const k=5000+g*53+i*5,t=hs(sd,k)*TAU,rr=130+hs(sd,k+1)*70;
const x=cx+Math.cos(t)*rr,y=cy+Math.sin(t)*rr*.75;
if(this.inside(isl,x,y,.85)&&this.clear(isl,x,y))
push('bush',x,y,{r:16+hs(sd,k+2)*12,tone:hs(sd,k+3),sway:0});
}
}
}
};
function islandProps(isl){
const c=R.ctx();
if(isl._props&&isl._q===c.quality)return isl._props;
const mod=R.get(isl.bio);
const props=typeof mod.populate==='function'?mod.populate(isl,helpers):[];
props.sort((a,b)=>a.oy-b.oy);
isl._props=props;isl._q=c.quality;
isl._solids=props.filter(p=>{
if(p.cr>0)return true;
const d=defFor(isl.bio,p.kind);
return !!(d&&(d.collide||d.solid));
});
isl._ground=props.filter(p=>{
const d=defFor(isl.bio,p.kind);
return d&&d.ground!=null?d.ground:GROUND_KINDS.has(p.kind);
}).sort((a,b)=>(b.flat?1:0)-(a.flat?1:0)||a.oy-b.oy);
isl._canopy=props.filter(p=>{
const d=defFor(isl.bio,p.kind);
return d&&d.canopy!=null?d.canopy:TOP_KINDS.has(p.kind);
});
return props;
}
function biomeAllows(bioId,type){
const ES=window.EnemySystem,def=ES&&ES.types?ES.types[type]:null;
if(def&&Array.isArray(def.biomes))return def.biomes.includes(bioId);
const mod=R.get(bioId);
if(typeof mod.allowsFauna==='function')return mod.allowsFauna(type);
return Array.isArray(mod.fauna)?mod.fauna.includes(type):true;
}
/* ---------- спрайты крон ---------- */
function getSprite(bioId,kind,v){
const mod=R.get(bioId),key=bioId+kind+v;
if(R.state.sprites.has(key))return R.state.sprites.get(key);
const cn=document.createElement('canvas');cn.width=cn.height=256;
const ctx2d=cn.getContext('2d');
const[dk,md,lt]=mod.spritePal||['#3f7d22','#62a62c','#9ccf3f'];
const blob=(x,y,r,col)=>{ctx2d.fillStyle=col;ctx2d.beginPath();ctx2d.arc(x,y,r,0,TAU);ctx2d.fill()};
if(kind==='palmTree'){
ctx2d.translate(128,128);
for(let i=0;i<8;i++){
ctx2d.save();ctx2d.rotate(i/8*TAU+v*.4);
for(const[col,k]of[[dk,1],[i%2?md:lt,-.55]]){
ctx2d.fillStyle=col;ctx2d.beginPath();ctx2d.moveTo(0,0);
ctx2d.quadraticCurveTo(58,-42,120,14);ctx2d.quadraticCurveTo(62,-10*k,0,0);ctx2d.fill();
}
ctx2d.restore();
}
blob(0,0,13,'#8a6a2c');
}else if(kind==='pine'){
const tri=(col,pts)=>{ctx2d.fillStyle=col;ctx2d.beginPath();pts.forEach(([x,y],i)=>i?ctx2d.lineTo(x,y):ctx2d.moveTo(x,y));ctx2d.fill()};
for(let i=0;i<4;i++){
const y=240-i*48,w=112-i*20,top=y-92+i*4;
tri(dk,[[128,top],[128+w,y],[128+w*.5,y-12],[128,y+10],[128-w*.5,y-12],[128-w,y]]);
tri(md,[[128,top],[128,y-8],[128-w*.5,y-22],[128-w*.88,y-8]]);
tri(lt,[[128,top],[128-w*.3,y-40],[128-w*.08,y-36]]);
}
}else{
const pts=[[128,128,70]];
for(let i=0;i<11;i++){
const a=i/11*TAU+v;
pts.push([128+Math.cos(a)*(62+hs(v,i)*14),128+Math.sin(a)*(58+hs(v,i+20)*12),34+hs(v,i+40)*12]);
}
for(const[x,y,r]of pts)blob(x,y+7,r+3,dk);
for(const[x,y,r]of pts)blob(x-4,y-5,r*.88,md);
for(let i=0;i<26;i++){
const a=hs(v+3,i)*TAU,d=Math.sqrt(hs(v+5,i))*68;
const x=110+Math.cos(a)*d,y=104+Math.sin(a)*d*.85;
blob(x,y,12+hs(v,i+60)*8,md);blob(x-3,y-4,8+hs(v,i+80)*5,lt);
}
}
if(typeof mod.decorateSprite==='function')mod.decorateSprite(ctx2d,kind,v);
R.state.sprites.set(key,cn);
return cn;
}
/* ---------- ковёр земли + рельеф ---------- */
function bakeGround(isl){
const c=R.ctx(),mod=R.get(isl.bio),radius=isl.r;
const px=c.quality==='low'?640:1024,k=px/(2*radius*1.12);
const cn=document.createElement('canvas');cn.width=cn.height=px;
const ctx2d=cn.getContext('2d');
ctx2d.translate(px/2,px/2);ctx2d.scale(k,k);
ctx2d.fillStyle=(mod.spritePal&&mod.spritePal[3])||mod.palette.ground;
ctx2d.fillRect(-radius*1.2,-radius*1.2,radius*2.4,radius*2.4);
if(typeof mod.bakeTerrain==='function'){
mod.bakeTerrain(isl,ctx2d,radius);
}else if(mod.patches){
for(let i=0;i<40;i++){
const a=hs(isl.seed,200+i)*TAU,d=radius*Math.sqrt(hs(isl.seed,300+i))*.9;
const x=Math.cos(a)*d,y=Math.sin(a)*d*ISL_SQUASH,r=radius*(.1+hs(isl.seed,400+i)*.14);
const gr=ctx2d.createRadialGradient(x,y,0,x,y,r);
gr.addColorStop(0,mod.patches[i%2]);gr.addColorStop(1,'rgba(0,0,0,0)');
ctx2d.fillStyle=gr;ctx2d.fillRect(x-r,y-r,r*2,r*2);
}
}
return cn;
}
function groundOf(isl){
const c=R.ctx(),cache=c.floraCache;
let e=cache.get(isl.id);
if(e&&e.r===isl.r&&e.q===c.quality)return e;
e={r:isl.r,q:c.quality,bake:bakeGround(isl)};
cache.set(isl.id,e);
return e;
}
/* ---------- диспетчеры kind'ов (используются core.js) ---------- */
function drawPropBase(g,p,X,Y,F,q,bioId){
if(typeof p._drawOverride==='function'){p._drawOverride(g,X,Y,F,q,bioId);return}
const d=defFor(bioId,p.kind);
if(d&&typeof d.base==='function')d.base(g,p,X,Y,F,q,bioId);
}
function drawPropTop(g,p,X,Y,F,q,alpha,bioId){
const d=defFor(bioId,p.kind);
if(!d||typeof d.top!=='function')return;
g.save();g.globalAlpha=alpha;
d.top(g,p,X,Y,F,q,alpha,bioId);
g.restore();
}
function shadowSpec(p){const d=R.prop(p.kind);return d&&typeof d.shadow==='function'?d.shadow(p):null}
function drawPropShadow(g,bioId,p,X,Y,F){
const d=defFor(bioId,p.kind);
const sp=d&&typeof d.shadow==='function'?d.shadow(p):null;
if(d&&typeof d.drawShadow==='function'){d.drawShadow(g,X,Y,p,F,sp);return}
if(sp)utils.drawShadow(g,X,Y,sp,F,p.kind);
}
function propTopBox(bioId,p){
const d=defFor(bioId,p.kind);
if(d&&typeof d.box==='function')return d.box(p);
const w=(p.r||p.w*.5)*1.2,h=p.h||p.r||20;
return{x:w,y0:-h*1.15,y1:-h*.28};
}
function propHeight(p,bioId){
const d=bioId!=null?defFor(bioId,p.kind):R.prop(p.kind);
if(d&&typeof d.topH==='function')return d.topH(p);
return p.h||(p.r?p.r*1.1:28);
}
function isStone(bioId,kind){const d=defFor(bioId,kind);return !!(d&&d.stone)||STONE_KINDS.has(kind)}
function isTree(bioId,kind){const d=defFor(bioId,kind);return !!(d&&d.tree)||TREE_KINDS.has(kind)}
function isTall(bioId,kind){const d=defFor(bioId,kind);return !!(d&&d.tall)||TALL_KINDS.has(kind)}
function genericCollide(p,x,y,pr,cx,cy){
if(!(p.cr>0))return null;
const syq=p.sy||.62,minD=p.cr+pr,dx=x-cx;
if(Math.abs(dx)>minD+12)return null;
const dy=(y-cy)/syq;
if(Math.abs(dy)>minD+6)return null;
const d=Math.hypot(dx,dy);
if(d>=minD)return null;
const nx=d>.001?dx/d:1,ny=d>.001?dy/d:0,push=minD-d;
return{x:x+nx*push,y:y+ny*push*syq};
}
function collideProp(bioId,p,x,y,pr,cx,cy){
const d=defFor(bioId,p.kind);
if(d&&typeof d.collide==='function'){
const r=d.collide(x,y,pr,p,cx,cy);
if(r){r.custom=true;return r}
return null;
}
return genericCollide(p,x,y,pr,cx,cy);
}
function hitProp(bioId,p,x,y,pr,cx,cy,o){
o=o||{};
const d=defFor(bioId,p.kind);
if(d&&typeof d.hit==='function')return !!d.hit(x,y,pr,p,cx,cy,o);
if(d&&typeof d.collide==='function'){
if(o.checkHeights&&o.z>propHeight(p,bioId)*.72)return false;
return !!d.collide(x,y,pr,p,cx,cy);
}
if(!(p.cr>0))return false;
const syq=p.sy||.62,dx=x-cx,dy=(y-cy)/syq;
if(Math.hypot(dx,dy)>=p.cr+pr)return false;
if(o.checkHeights&&o.z>propHeight(p,bioId)*.72)return false;
return true;
}
/* ---------- отрисовка острова ---------- */
function drawGround(g,isl){
const c=R.ctx(),mod=R.get(isl.bio);
const cx=c.sx(isl.x),cy=c.sy(isl.y),radius=isl.r;
if(cx<-radius*1.3-140||cx>c.W+radius*1.3+140||cy<-radius*1.3-180||cy>c.H+radius*1.3+180)return;
islandProps(isl);
const path=scale=>{
g.beginPath();
for(let i=0;i<=64;i++){
const a=i/64*TAU,rr=islR(isl,a)*scale;
const x=cx+Math.cos(a)*rr,y=cy+Math.sin(a)*rr*ISL_SQUASH;
i?g.lineTo(x,y):g.moveTo(x,y);
}
g.closePath();
};
g.save();
path(1);
g.lineJoin='round';g.strokeStyle='rgba(255,255,255,.55)';g.lineWidth=14;g.stroke();
g.fillStyle=(mod.shore&&mod.shore[0])||'#f1dfa6';g.fill();
path((mod.shore&&mod.shore[1])||.91);
g.strokeStyle=(mod.spritePal&&mod.spritePal[2])||mod.palette.lit;g.lineWidth=10;g.stroke();
g.clip();
const ext=radius*1.12;
g.drawImage(groundOf(isl).bake,cx-ext,cy-ext,ext*2,ext*2);
g.restore();
const helpersCtx={
cx,cy,radius,
shorePath:path,
bakeGround,groundOf,getSprite,
drawShadows(){
for(const p of isl._props){
if(p.flat)continue;
const X=cx+p.ox,Y=cy+p.oy;
if(X<-280||X>c.W+280||Y<-220||Y>c.H+320)continue;
drawPropShadow(g,isl.bio,p,X,Y,mod.palette);
}
},
drawDefaultProps(){
if(typeof c.drawIslandPropsBase==='function')
c.drawIslandPropsBase(g,isl,cx,cy,mod.palette,getSprite);
}
};
if(typeof mod.drawIsland==='function'){
mod.drawIsland(g,isl,helpersCtx,c);
}else{
helpersCtx.drawShadows();
helpersCtx.drawDefaultProps();
}
}
window.RaftIslandsBridge={
biomes:biomeList,biomeOf,biomeAllows,islR,islandTier,islandRadius,
makeIsland,islandProps,drawGround,getSprite,
drawPropBase,drawPropTop,drawPropShadow,shadowSpec,propTopBox,propHeight,
collideProp,hitProp,isStone,isTree,isTall,
ROCK_POOL,STONE_KINDS
};
})();