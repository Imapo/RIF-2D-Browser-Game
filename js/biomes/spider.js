/* RIF · БИОМ: Паучий остров (пропы после растительности + свои POI) */
'use strict';
window.RaftBiomes.register({
id:'spider',n:'Паучий остров',ic:'🕷',
uniqueLoot:['spider_silk','spider_fang','cocoon_core'],
bias:{rope:15,cloth:13,scrap:9,stone:5,crate:6,circuit:4,w_gloves_work:4,w_top_jacket:3},
fauna:['spider','gull'],
flora:{leaf:'#3c5244',deep:'#141d18',lit:'#6d8a72',trunk:'#2b2521',accent:'#b06fd8',accent2:'#d94a6a',
ground:'#3a4a40',soil:'#4a4238',stone:'#5a5a56',stone2:'#43433f',shadow:'14,16,14',canopy:'dead',moss:.55},
pal:['#2b2438','#453a58','#6a5a82','#55604f'],
shore:['#9a9078',.91],
ground:['#3f304a','#251b2e','#150f1c'],
patch:null,
shoal:['rgba(74,38,96,.28)','rgba(32,20,52,.14)','rgba(26,120,153,0)'],
veg:{tree:'tree',clusters:2.4,trees:[7,9],bushes:5,palms:0,rocks:1.4},
decorateAfter(ctx){
const{sd,hs,TAU,scatter,push}=ctx;
scatter(Math.round(ctx.area*1.5),15000,(x,y,k)=>push('web',x,y,{r:40+hs(sd,k+2)*30,ang:hs(sd,k+3)*TAU}));
scatter(Math.round(ctx.area*1.5),17000,(x,y,k)=>push('cocoon',x,y,{r:11+hs(sd,k+2)*8,sway:hs(sd,k+3)*TAU}));
},
poi(isl,savedPoi){
const hs=(a,b)=>{const h=Math.sin(a*127.1+b*311.7)*43758.5453;return h-Math.floor(h)};
const TAU=Math.PI*2,SQUASH=.82;
const sd=isl.seed,R=isl.r;
const kinds=['chest_web','cocoon','den'];
const count=isl.tier==='major'?7:isl.tier==='tiny'?3:5;
const out=[];
for(let i=0;i<count;i++){
const saved=Array.isArray(savedPoi)?savedPoi[i]:null;
const ang=hs(sd,710+i*19)*TAU;
const dist=R*(0.20+hs(sd,720+i*23)*0.52);
const ox=Math.cos(ang)*dist,oy=Math.sin(ang)*dist*SQUASH;
const kind=kinds[i%kinds.length];
const uniqPool=isl.uniqueLoot||['spider_silk','spider_fang','cocoon_core'];
const uniqKey=uniqPool[i%uniqPool.length];
const loot=[{k:uniqKey,n:1+(i%2)},{k:i%2===0?'rope':'cloth',n:3+((i*2)%4)}];
out.push({
id:saved&&saved.id?saved.id:(isl.id+'poi'+i),
kind:saved&&saved.kind?saved.kind:kind,
ox:saved&&typeof saved.ox==='number'?saved.ox:ox,
oy:saved&&typeof saved.oy==='number'?saved.oy:oy,
webHp:saved&&typeof saved.webHp==='number'?saved.webHp:(kind==='chest_web'?68:0),
opened:!!(saved&&saved.opened),
cleared:!!(saved&&saved.cleared),
loot:saved&&Array.isArray(saved.loot)?saved.loot:loot,
seed:sd+i*37
});
}
return out;
}
});