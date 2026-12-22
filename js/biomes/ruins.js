/* RIF · БИОМ: Руины в джунглях */
'use strict';
window.RaftBiomes.register({
id:'ruins',n:'Руины в джунглях',ic:'🗿',
bias:{stone:12,scrap:10,circuit:7,glass:6,crate:5,w_hat_cap:3,w_top_long:3,w_bot_shorts:3,w_shoes_sneakers:3},
fauna:['scorpion','gull','tentacle'],
flora:{leaf:'#3f9a45',deep:'#14522f',lit:'#3f9a45',trunk:'#5a4332',accent:'#ffd166',accent2:'#ff8fa8',
ground:'#6f9c45',soil:'#e3cf9c',stone:'#a8a38c',stone2:'#a8a38c',shadow:'18,22,20',canopy:'palm',moss:0.8},
pal:['#14522f','#237a3e','#62b84e','#6f9c45'],
shore:['#e3cf9c',.91],
ground:['#e8d9a8','#c9b57e','#9a8a5c'],
patch:['rgba(215,200,140,.3)','rgba(20,80,40,.28)'],
veg:{tree:'tree',clusters:2.4,trees:[7,9],bushes:5,palms:5,rocks:1.4},
decorate(ctx){
const{sd,hs,TAU,feature,flat,tall}=ctx;
feature(Math.round(ctx.area*1.2)+2,28000,.1,.6,(x,y,k)=>{
flat('paving',x,y,100+hs(sd,k+2)*50);
for(let j=0;j<6;j++){const t=j/6*TAU;tall('column',x+Math.cos(t)*105,y+Math.sin(t)*70,17,50+hs(sd,k+j+3)*110)}
tall('idol',x,y,34,120+hs(sd,k+12)*50);
});
}
});