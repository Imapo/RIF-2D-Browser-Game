/* ============================================================
RIF · ОБЩИЕ ГЕНЕРАТОРЫ ЛАНДШАФТА ДЛЯ БИОМОВ
Переиспользуются несколькими биомами и будущими паками островов.
============================================================ */
'use strict';
window.RaftBiomeShapes={
/* Поле скал-утёсов (rock / volcano / snow). density — плотность на млн px². */
cragField(ctx,density){
const{sd,hs,TAU,feature,inside,clear,push}=ctx;
feature(Math.round(ctx.area*density)+2,20000,.16,.78,(x,y,k)=>{
const dir=hs(sd,k+2)*TAU;
for(let j=0;j<4;j++){
const px=x+Math.cos(dir)*j*76,py=y+Math.sin(dir)*j*52;
const r=48+hs(sd,k+3+j)*44;
if(!inside(px,py,.84)||!clear(px,py))continue;
const shape=(hs(sd,k+j*7+40)*5)|0;
const tall=[1.45,2.4,2.05,1.25,2.5][shape]*(.82+hs(sd,k+j*3+60)*.55);
const h=Math.min(285,r*tall);
const w=256*r/100;
const baseHalfX=w*0.28;
push('crag',px,py,{
big:true,shape,r,h,
cr:r*0.50,
sy:0.52,
cliffShape:{halfX:baseHalfX,yTop:-26,yBot:-8,yScale:0.50},
tone:hs(sd,k+j+2),peaks:4
});
}
});
}
};