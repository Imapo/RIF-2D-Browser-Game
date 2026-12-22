/* RIF · БИОМ: Коралловый атолл */
'use strict';
window.RaftBiomes.register({
id:'coral',n:'Коралловый атолл',ic:'🪸',
bias:{glass:15,can:8,plastic:6,rope:5,stone:4,net:6,leaf:5,w_hat_cap:4,w_top_long:4,w_shoes_sneakers:4},
fauna:['crab','tentacle','gull'],
flora:{leaf:'#3fb096',deep:'#1c6b60',lit:'#86e2c0',trunk:'#6b5a3a',accent:'#ff7fa8',accent2:'#ffd166',
ground:'#5cbfa0',soil:'#d8c79a',stone:'#c2b39a',stone2:'#a2937c',shadow:'24,38,32',canopy:'palm',moss:.8},
pal:['#177a64','#24a883','#6fe0b0','#c9dc86'],
shore:['#ffe6d2',.80],
ground:['#f4d8be','#dfb093','#b8826a'],
patch:['rgba(255,236,190,.45)','rgba(40,170,120,.2)'],
shoal:['rgba(72,196,204,.34)','rgba(44,154,182,.18)','rgba(26,120,153,0)'],
veg:{tree:'palmTree',clusters:1.8,trees:[4,5],bushes:5,palms:5,rocks:1.4},
decorate(ctx){
const{sd,hs,feature,inside,push}=ctx;
const reef=(x,y,k)=>{for(let j=0;j<4;j++){
const r=16+hs(sd,k+j+4)*20,px=x+Math.cos(j*2.4)*j*24,py=y+Math.sin(j*2.4)*j*18;
if(inside(px,py,.97))push('coralHead',px,py,{big:true,r,h:r*1.3,cr:r*.55,pick:hs(sd,k+j),tone:hs(sd,k+j+9)});
}};
feature(Math.round(ctx.area*5)+8,22000,.82,.9,reef);
feature(Math.round(ctx.area*1.2),24000,.2,.6,reef);
}
});