/* RIF · БИОМ: Вулканический остров */
'use strict';
window.RaftBiomes.register({
id:'volcano',n:'Вулканический остров',ic:'🌋',
bias:{stone:16,scrap:12,glass:8,circuit:5,can:4,w_top_vest:3,w_gloves_work:3,w_shoes_boots:3},
fauna:['volcano_scorpion','magma_slug'],
flora:{leaf:'#e8611f',deep:'#4a1c14',lit:'#e8611f',trunk:'#5a4332',accent:'#ffd166',accent2:'#ff8fa8',
ground:'#4a4246',soil:'#2f2a2e',stone:'#4d444a',stone2:'#4d444a',shadow:'18,22,20',canopy:'palm',moss:0.8},
pal:['#1c1416','#3a2628','#7a3424','#4a4246'],
shore:['#2f2a2e',.92],
ground:['#5a4a4e','#453a3e','#2f2a2e'],
patch:['rgba(255,100,30,.2)','rgba(20,12,14,.42)'],
veg:{tree:'tree',clusters:1.3,trees:[3,5],bushes:5,palms:0,rocks:1.4},
decorate(ctx){
const{sd,R,hs,feature,clear,flat}=ctx;
window.RaftBiomeShapes.cragField(ctx,.75);
if(clear(0,0))flat('lava',0,0,R*.14,true);
feature(Math.round(ctx.area*2)+3,28000,.25,.75,(x,y,k)=>flat('lava',x,y,28+hs(sd,k+2)*40,true));
}
});