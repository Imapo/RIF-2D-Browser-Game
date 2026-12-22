/* RIF · БИОМ: Снежный остров */
'use strict';
window.RaftBiomes.register({
id:'snow',n:'Снежный остров',ic:'❄',
bias:{cloth:12,wood:10,stone:8,rope:6,glass:5,w_hat_beanie:4,w_top_hoodie:4,w_bot_pants:4,w_gloves_mittens:4,w_shoes_boots:3},
fauna:['snow_golem','ice_slug'],
flora:{leaf:'#f4fbff',deep:'#2b5560',lit:'#f4fbff',trunk:'#5a4332',accent:'#ffd166',accent2:'#ff8fa8',
ground:'#e6eef3',soil:'#cfe4ee',stone:'#8fa6b5',stone2:'#8fa6b5',shadow:'18,22,20',canopy:'pine',moss:0.95},
pal:['#2b5560','#4d7f86','#a9ccd4','#e6eef3'],
shore:['#cfe4ee',.90],
ground:['#f4fbff','#dfeaf0','#b9cdd8'],
patch:['rgba(255,255,255,.7)','rgba(150,185,210,.35)'],
veg:{tree:'pine',clusters:2.4,trees:[7,9],bushes:5,palms:0,rocks:1.4},
decorate(ctx){
const{sd,hs,feature,tall,flat}=ctx;
window.RaftBiomeShapes.cragField(ctx,.75);
feature(Math.round(ctx.area*5)+4,28000,.1,.85,(x,y,k)=>flat('drift',x,y,30+hs(sd,k+2)*50));
feature(Math.round(ctx.area*2)+3,29000,.2,.85,(x,y,k)=>{for(let j=0;j<3;j++)tall('ice',x+j*34-34,y+(j%2)*16,14+hs(sd,k+j+3)*12,45+hs(sd,k+j+6)*80)});
}
});