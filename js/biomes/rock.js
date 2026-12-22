/* RIF · БИОМ: Мшистые скалы */
'use strict';
window.RaftBiomes.register({
id:'rock',n:'Мшистые скалы',ic:'🪨',
bias:{stone:16,scrap:14,glass:10,can:6,rope:5,wood:5,circuit:4,w_shoes_boots:5,w_top_jacket:4,w_gloves_work:4},
fauna:['gull','tentacle','moss_stalker'],
flora:{leaf:'#3f8a55',deep:'#1f4d38',lit:'#79c07a',trunk:'#5a4a3a',accent:'#9fd8e8',accent2:'#e8f0f4',
ground:'#4f8f5c',soil:'#8b8578',stone:'#8b949c',stone2:'#6a737b',shadow:'20,26,22',canopy:'pine',moss:1},
pal:['#173d38','#235a4c','#477f66','#7d8a80'],
shore:['#aeb4b2',.93],
ground:['#9aa7b0','#6d7882','#465058'],
patch:['rgba(190,198,196,.5)','rgba(40,70,58,.3)'],
veg:{tree:'pine',clusters:2.4,trees:[7,9],bushes:5,palms:0,rocks:4},
decorate(ctx){window.RaftBiomeShapes.cragField(ctx,1.4)}
});