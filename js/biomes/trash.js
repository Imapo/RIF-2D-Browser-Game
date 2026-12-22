/* RIF · БИОМ: Нанос, заросший травой */
'use strict';
window.RaftBiomes.register({
id:'trash',n:'Нанос, заросший травой',ic:'🗑',
bias:{plastic:14,cloth:12,scrap:11,stone:5,crate:6,can:5,wood:5,w_top_hoodie:4,w_top_vest:4,w_bot_pants:4,w_gloves_mittens:3,w_hat_beanie:3},
fauna:['gull','tentacle','moss_stalker'],
flora:{leaf:'#74a83f',deep:'#3d6b28',lit:'#b6d95c',trunk:'#5a4a2a',accent:'#e8c24a',accent2:'#ff9a3c',
ground:'#7fae4f',soil:'#9a8a6a',stone:'#8a8578',stone2:'#6b665c',shadow:'26,30,18',canopy:'broad',moss:.9},
pal:['#5c5a22','#84802c','#b9a843','#a68d5a'],
shore:['#c7b48c',.90],
ground:['#8f8159','#695d42','#433b29'],
patch:['rgba(112,78,40,.34)','rgba(196,190,170,.3)'],
veg:{tree:'tree',clusters:1.3,trees:[3,5],bushes:5,palms:0,rocks:1.4},
decorate(ctx){
const{sd,hs,feature,inside,clear,push}=ctx;
feature(Math.round(ctx.area*3.5)+5,26000,.15,.9,(x,y,k)=>{
for(let j=0;j<5;j++){
const r=(j?15:34)+hs(sd,k+j+4)*16,px=x+Math.cos(j*2.4)*(j?52:0),py=y+Math.sin(j*2.4)*(j?34:0);
if(inside(px,py,.93)&&clear(px,py))push('trashPile',px,py,{big:true,r,h:r*.95,cr:r*.7,pick:hs(sd,k+j),tone:hs(sd,k+j+9)});
}
});
}
});