/* RIF · БИОМ: Мангровое болото */
'use strict';
window.RaftBiomes.register({
id:'swamp',n:'Мангровое болото',ic:'🐸',
bias:{leaf:14,wood:12,rope:10,plastic:6,cloth:4,w_hat_straw:3,w_bot_rolled:4,w_shoes_boots:4,w_gloves_work:3},
fauna:['gull','tentacle','swamp_slug','leecher'],
flora:{leaf:'#6f8a38',deep:'#2c3f22',lit:'#6f8a38',trunk:'#5a4332',accent:'#ffd166',accent2:'#ff8fa8',
ground:'#5e6a3c',soil:'#7d6b48',stone:'#7c7a62',stone2:'#7c7a62',shadow:'18,22,20',canopy:'palm',moss:0.9},
pal:['#2c3f22','#4d6330','#8a9a4a','#5e6a3c'],
shore:['#7d6b48',.92],
ground:['#8a9a5a','#6b7a44','#4a5530'],
patch:['rgba(150,150,70,.3)','rgba(40,45,20,.4)'],
veg:{tree:'tree',clusters:2.4,trees:[7,9],bushes:5,palms:0,rocks:1.4},
decorate(ctx){
const{sd,hs,feature,flat}=ctx;
feature(Math.round(ctx.area*7)+6,28000,.05,.85,(x,y,k)=>flat('pool',x,y,35+hs(sd,k+2)*60));
}
});