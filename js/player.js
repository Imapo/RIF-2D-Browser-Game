/* ============================================================
   RIF — ИГРОК: гардероб, инструменты, тепло, намокание, ласты, шаги,
   удары (ac), РАЗРЫВ ТКАНИ (tr) и СМЕРТЬ (dd) — всё в presence.
   ПЛАВАНИЕ: кроль, тело слегка ролится, фаза даёт события гребка.
   ПАЛУБА: стоящий на плоту рисуется через Raft.applyDeck — тело
   наклоняется вместе с досками и не отрывается от них; полоски
   и имя остаются горизонтальными в отображённой точке.
   ============================================================ */
(function(){
'use strict';
const TAU=Math.PI*2,HEX=/^#[0-9a-f]{6}$/i,clamp=(v,a,b)=>v<a?a:v>b?b:v;
function shade(hex,k){const n=parseInt(hex.slice(1),16);let r=n>>16&255,g=n>>8&255,b=n&255;
if(k>=0){r+=(255-r)*k;g+=(255-g)*k;b+=(255-b)*k}else{r*=1+k;g*=1+k;b*=1+k}return 'rgb('+(r|0)+','+(g|0)+','+(b|0)+')'}
const SKINS=['#fde3cf','#f3cfa6','#e2ae82','#c58a58','#94623c','#603d27'];
const HAIR_COLORS=['#1d1712','#4b3320','#7a4b24','#b07a3a','#d8b25e','#a8442a','#8e8e93','#e9e6df','#2f5aa8','#7a3fa0'];
const CLOTH_COLORS=['#d9772b','#c0392b','#3b82c4','#2f8f5b','#e8c24a','#7a4fa0','#e9e6df','#2b2f36','#3b4a63','#8a6a3a'];
const SLOTS=['hair','beard','mustache','hat','top','bottom','shoes','gloves','acc'];
const P={};SLOTS.forEach(s=>P[s]={});
const H={};
const add=(slot,id,n,o)=>{P[slot][id]=Object.assign({n},o||{})};
const HY=-14.6,none=(s,n)=>add(s,'none',n||'Нет'),TRUNK='#2f6f8f';
const DIVER={hat:'divermask',top:'divertop',bottom:'diverpants',gloves:'divergloves',shoes:'fins'};
const COLD_MAX=100,SPEAR_LEN=36;
/* ---------- БАЛАНС: тепло, намокание, здоровье (секунды и очки из 100) ---------- */
const COLD_WATER=5.6,      // замерзание в воде без одежды, очков/с
COLD_SOLID=.25,            // замерзание на плоту/острове без одежды (~7 минут до предела)
WARMTH_NEED=24,            // меньше этой суммы stats.cold — медленно мёрзнешь и на суше
WARMTH_FULL=62,            // с этой суммы согревание максимальное
WARM_MIN=.7,WARM_MAX=5,    // согревание в сухой одежде, очков/с
COLD_DMG_WATER=7,COLD_DMG_SOLID=1, // урон в секунду при полном замерзании
SOAK_RATE=.25,             // soak=1 → промокает насквозь за 4 с
AIR_DRY_TIME=90,           // с: сушка на воздухе при dry=1 (0 — выключить)
REGEN_RATE=1,REGEN_DELAY=3,// лечение стоя на месте: hp/с и задержка
WET_MIN=.15;               // с этой влажности вещь считается мокрой
const WEAR_SLOTS=['hat','top','bottom','shoes','gloves'];
let CUR_DRIFT=0,ACT_SEQ=0,DEATH_SEQ=0;
const STRIDE_RAFT=22,STRIDE_ISLE=25,PH_CAP=100;
const rnd=(s,i)=>{const h=Math.sin(s*91.7+i*47.3)*43758.5453;return h-Math.floor(h)};
const swimRate=sp=>2.3+Math.min(1,sp/85)*5.0;
const isGuestNet=()=>!!(typeof window!=='undefined'&&window.RaftNet&&typeof window.RaftNet.isOn==='function'&&window.RaftNet.isOn()&&typeof window.RaftNet.isHost==='function'&&!window.RaftNet.isHost());

none('hair','Лысый');
const cap=g=>{g.beginPath();g.moveTo(-6.7,HY+.4);g.bezierCurveTo(-8,HY-9.6,8,HY-9.6,6.7,HY+.4);g.lineTo(5.7,HY-2);g.quadraticCurveTo(1.6,HY-4.6,-4.6,HY-2.2);g.quadraticCurveTo(-5.9,HY-1,-5.9,HY+1.4);g.closePath()};
add('hair','short','Короткая',{front(g,c){g.fillStyle=c;cap(g);g.fill()}});
add('hair','buzz','Ёжик',{front(g,c){g.globalAlpha=.7;g.fillStyle=c;g.beginPath();g.moveTo(-6.4,HY-1);g.bezierCurveTo(-7,HY-8.6,7,HY-8.6,6.4,HY-1);g.quadraticCurveTo(0,HY-5.2,-6.4,HY-1);g.fill();g.globalAlpha=1}});
add('hair','long','Длинная',{back(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-7.4,HY-3);g.bezierCurveTo(-9.6,HY+4,-8.6,-4,-6.6,-3.4);g.lineTo(6.6,-3.4);g.bezierCurveTo(8.6,-4,9.6,HY+4,7.4,HY-3);g.closePath();g.fill()},
front(g,c){g.fillStyle=c;cap(g);g.fill();g.beginPath();g.ellipse(-6.9,HY+2,1.9,5.2,.1,0,TAU);g.ellipse(6.9,HY+2,1.9,5.2,-.1,0,TAU);g.fill()}});
add('hair','ponytail','Хвост',{back(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-5.6,HY-5);g.bezierCurveTo(-13,HY-6,-14,HY+4,-10,HY+9);g.bezierCurveTo(-10.6,HY+3,-8.8,HY-1,-5.2,HY-2);g.closePath();g.fill();
g.fillStyle='#c0392b';g.fillRect(-7.6,HY-4.6,2,2.4)},front(g,c){g.fillStyle=c;cap(g);g.fill()}});
add('hair','mohawk','Ирокез',{front(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-1.8,HY-5.6);for(let i=0;i<5;i++){g.lineTo(-1.8+i*.9,HY-9.4-(i%2)*1.6);g.lineTo(-1.35+i*.9,HY-6)}g.lineTo(2,HY-5.6);g.closePath();g.fill();
g.globalAlpha=.55;g.beginPath();g.ellipse(0,HY-5.4,6,1.3,0,0,TAU);g.fill();g.globalAlpha=1}});
add('hair','curly','Кудри',{back(g,c){g.fillStyle=c;for(const[x,y,r]of[[-6,HY-4,3.4],[6,HY-4,3.4],[-3.2,HY-8.6,3.6],[3.2,HY-8.6,3.6],[0,HY-9.4,3.6],[-7.6,HY,2.6],[7.6,HY,2.6]]){g.beginPath();g.arc(x,y,r,0,TAU);g.fill()}},
front(g,c){g.fillStyle=c;g.beginPath();g.ellipse(0,HY-5.2,6.4,2.2,0,0,TAU);g.fill()}});
add('hair','bun','Пучок',{back(g,c){g.fillStyle=c;g.beginPath();g.arc(0,HY-10.4,3.1,0,TAU);g.fill()},front(g,c){g.fillStyle=c;cap(g);g.fill()}});

none('beard','Без бороды');
add('beard','stubble','Щетина',{draw(g,c){g.globalAlpha=.3;g.fillStyle=c;g.beginPath();g.moveTo(-6,HY+1);g.quadraticCurveTo(0,HY+9.6,6,HY+1);g.quadraticCurveTo(0,HY+2.4,-6,HY+1);g.fill();g.globalAlpha=1}});
add('beard','short','Короткая',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-6.4,HY-1);g.quadraticCurveTo(-6.6,HY+8.2,0,HY+8.4);g.quadraticCurveTo(6.6,HY+8.2,6.4,HY-1);g.quadraticCurveTo(5,HY+3.8,2.6,HY+3.6);g.quadraticCurveTo(0,HY+4.8,-2.6,HY+3.6);g.quadraticCurveTo(-5,HY+3.8,-6.4,HY-1);g.fill()}});
add('beard','full','Густая',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-6.6,HY-2);g.quadraticCurveTo(-7.6,HY+10,0,HY+10.8);g.quadraticCurveTo(7.6,HY+10,6.6,HY-2);g.quadraticCurveTo(5.2,HY+3,2.4,HY+3.2);g.quadraticCurveTo(0,HY+4,-2.4,HY+3.2);g.quadraticCurveTo(-5.2,HY+3,-6.6,HY-2);g.fill()}});
add('beard','goatee','Эспаньолка',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-2.4,HY+4);g.quadraticCurveTo(0,HY+11,2.4,HY+4);g.quadraticCurveTo(0,HY+3,-2.4,HY+4);g.fill()}});
add('beard','long','Длинная',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-6.6,HY-2);g.quadraticCurveTo(-8,HY+10,0,HY+17);g.quadraticCurveTo(8,HY+10,6.6,HY-2);g.quadraticCurveTo(5,HY+3,2.4,HY+3.2);g.quadraticCurveTo(0,HY+4,-2.4,HY+3.2);g.quadraticCurveTo(-5,HY+3,-6.6,HY-2);g.fill()}});

none('mustache','Без усов');
add('mustache','classic','Классические',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(0,HY+2.6);g.quadraticCurveTo(-3.2,HY+1.6,-4.6,HY+3.6);g.quadraticCurveTo(-2,HY+4.2,0,HY+3.6);g.quadraticCurveTo(2,HY+4.2,4.6,HY+3.6);g.quadraticCurveTo(3.2,HY+1.6,0,HY+2.6);g.fill()}});
add('mustache','handlebar','Подкрученные',{draw(g,c){g.fillStyle=c;g.strokeStyle=c;g.lineWidth=.9;g.beginPath();g.moveTo(0,HY+2.6);g.quadraticCurveTo(-3,HY+2,-5,HY+3.6);g.quadraticCurveTo(-2,HY+4.2,0,HY+3.6);g.quadraticCurveTo(2,HY+4.2,5,HY+3.6);g.quadraticCurveTo(3,HY+2,0,HY+2.6);g.fill();
g.beginPath();g.moveTo(-5,HY+3.6);g.quadraticCurveTo(-6.6,HY+3.8,-6.6,HY+2.2);g.moveTo(5,HY+3.6);g.quadraticCurveTo(6.6,HY+3.8,6.6,HY+2.2);g.stroke()}});
add('mustache','walrus','Моржовые',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(0,HY+2.4);g.quadraticCurveTo(-4.4,HY+1.4,-5.2,HY+5.6);g.quadraticCurveTo(-2.2,HY+4,0,HY+4.2);g.quadraticCurveTo(2.2,HY+4,5.2,HY+5.6);g.quadraticCurveTo(4.4,HY+1.4,0,HY+2.4);g.fill()}});
add('mustache','pencil','Тонкие',{draw(g,c){g.strokeStyle=c;g.lineWidth=.9;g.lineCap='round';g.beginPath();g.moveTo(-3.6,HY+3.1);g.quadraticCurveTo(0,HY+2.2,3.6,HY+3.1);g.stroke()}});

none('hat','Без головного убора');
add('hat','cap','Бейсболка',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-6.9,HY-2);g.bezierCurveTo(-8,HY-11,8,HY-11,6.9,HY-2);g.quadraticCurveTo(0,HY-3.8,-6.9,HY-2);g.fill();
g.fillStyle=shade(c,-.25);g.beginPath();g.moveTo(1,HY-3.2);g.quadraticCurveTo(10,HY-4.6,12,HY-2);g.quadraticCurveTo(8,HY-1,1,HY-2.2);g.fill();
g.fillStyle='rgba(255,255,255,.35)';g.beginPath();g.arc(0,HY-8.6,.9,0,TAU);g.fill()}});
add('hat','beanie','Шапка',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-6.9,HY-2.6);g.bezierCurveTo(-8,HY-11.6,8,HY-11.6,6.9,HY-2.6);g.closePath();g.fill();
g.fillStyle=shade(c,-.22);g.beginPath();g.roundRect(-7.2,HY-4.4,14.4,3.4,1.4);g.fill();g.fillStyle=shade(c,.3);g.beginPath();g.arc(0,HY-10.8,1.9,0,TAU);g.fill()}});
add('hat','straw','Соломенная',{draw(g,c){g.fillStyle=shade(c,-.1);g.beginPath();g.ellipse(0,HY-3.8,11.6,2.9,0,0,TAU);g.fill();
g.fillStyle=c;g.beginPath();g.moveTo(-5.6,HY-4.2);g.bezierCurveTo(-6.4,HY-11.4,6.4,HY-11.4,5.6,HY-4.2);g.closePath();g.fill();
g.fillStyle='#8a2f22';g.fillRect(-5.8,HY-6.2,11.6,1.7)}});
add('hat','bandana','Бандана',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-6.8,HY-3.4);g.bezierCurveTo(-8,HY-9.6,8,HY-9.6,6.8,HY-3.4);g.lineTo(6.6,HY-1.4);g.quadraticCurveTo(0,HY-3.6,-6.6,HY-1.4);g.closePath();g.fill();
g.beginPath();g.moveTo(-6.4,HY-2.6);g.lineTo(-11.2,HY-.6);g.lineTo(-9.6,HY-4.6);g.closePath();g.fill()}});
add('hat','pirate','Треуголка',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-11.6,HY-3);g.quadraticCurveTo(-8,HY-12.6,0,HY-9.4);g.quadraticCurveTo(8,HY-12.6,11.6,HY-3);g.quadraticCurveTo(0,HY-1.6,-11.6,HY-3);g.fill();
g.strokeStyle='#c9a23c';g.lineWidth=1;g.beginPath();g.moveTo(-11.2,HY-3.1);g.quadraticCurveTo(0,HY-1.7,11.2,HY-3.1);g.stroke();
g.fillStyle='#e9e6df';g.beginPath();g.arc(0,HY-6,1.6,0,TAU);g.fill()}});
add('hat','captain','Капитанская',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-7.4,HY-2.6);g.bezierCurveTo(-8,HY-11,8,HY-11,7.4,HY-2.6);g.quadraticCurveTo(0,HY-4.4,-7.4,HY-2.6);g.fill();
g.fillStyle='#22303c';g.fillRect(-7.6,HY-4.4,15.2,2);g.beginPath();g.moveTo(-6,HY-2.6);g.quadraticCurveTo(0,HY-.4,9.6,HY-2.2);g.quadraticCurveTo(0,HY-2.4,-6,HY-2.6);g.fill();
g.fillStyle='#c9a23c';g.beginPath();g.arc(0,HY-3.4,1.2,0,TAU);g.fill()}});
add('hat','divermask','Шлем аквалангиста',{draw(g,c){
g.fillStyle='#0e2530';g.beginPath();g.roundRect(-6.9,HY-4.2,13.8,8.4,3);g.fill();
g.fillStyle='rgba(150,225,245,.82)';g.beginPath();g.roundRect(-5.4,HY-2.8,10.8,5.2,2);g.fill();
g.fillStyle='rgba(255,255,255,.5)';g.beginPath();g.ellipse(-2.4,HY-1.4,1.6,.85,-.4,0,TAU);g.fill();
g.strokeStyle='#0e2530';g.lineWidth=1.7;g.beginPath();g.moveTo(-6.9,HY-.8);g.lineTo(-8.6,HY-1.8);g.moveTo(6.9,HY-.8);g.lineTo(8.6,HY-1.8);g.stroke();
g.strokeStyle='#16323f';g.lineWidth=1.9;g.beginPath();g.moveTo(5.6,HY+3.8);g.quadraticCurveTo(8.8,HY+7.4,6.4,HY+10.4);g.stroke();
g.fillStyle='#5fd0c8';g.beginPath();g.arc(6.4,HY+10.8,1.15,0,TAU);g.fill()}});

none('top','Без верха');
add('top','tee','Футболка',{sl:'short'});
add('top','long','Лонгслив',{sl:'long',deco(g,c,c2){g.fillStyle=c2;g.globalAlpha=.55;g.fillRect(-6.7,-3.4,13.4,1.2);g.fillRect(-6.7,-.2,13.4,1.2);g.globalAlpha=1}});
add('top','tank','Майка',{sl:'none'});
add('top','hoodie','Худи',{sl:'long',deco(g,c,c2){g.fillStyle=c2;g.beginPath();g.ellipse(0,-9.4,4.9,2.4,0,0,TAU);g.fill();g.beginPath();g.roundRect(-3.9,-2,7.8,4.2,1.4);g.fill();
g.strokeStyle='#e9e6df';g.lineWidth=.8;g.beginPath();g.moveTo(-1.6,-8.2);g.lineTo(-1.6,-4.6);g.moveTo(1.6,-8.2);g.lineTo(1.6,-4.6);g.stroke()}});
add('top','jacket','Куртка',{sl:'long',deco(g,c,c2){g.fillStyle=c2;g.beginPath();g.moveTo(-2.4,-9.3);g.lineTo(2.4,-9.3);g.lineTo(0,-3);g.closePath();g.fill();
g.strokeStyle=c2;g.lineWidth=1;g.beginPath();g.moveTo(0,-4);g.lineTo(0,3.4);g.stroke();g.fillRect(-5.4,-.6,3,2);g.fillRect(2.4,-.6,3,2)}});
add('top','vest','Жилет',{sl:'short',pre(g,c,c2){g.fillStyle=c2;g.beginPath();g.roundRect(-6.7,-9.3,13.4,13,3.2);g.fill()},
deco(g,c,c2){g.fillStyle=c;g.beginPath();g.roundRect(-6.7,-9.3,4.6,13,[3,0,0,3]);g.roundRect(2.1,-9.3,4.6,13,[0,3,3,0]);g.fill();g.fillStyle='#c9a23c';g.fillRect(-4.6,-5,1,1);g.fillRect(3.6,-5,1,1)}});
add('top','divertop','Куртка аквалангиста',{sl:'long',deco(g,c,c2){
g.strokeStyle='#5fd0c8';g.lineWidth=1.1;g.beginPath();g.moveTo(0,-8.8);g.lineTo(0,3.2);g.stroke();
g.fillStyle='#5fd0c8';g.globalAlpha=.45;g.fillRect(-6.4,-1.2,12.8,1.3);g.globalAlpha=1;
g.fillStyle='#0e2530';g.beginPath();g.roundRect(-5.6,-6.6,3.2,2.6,.8);g.fill();
g.fillStyle='#e8c24a';g.fillRect(-4.9,-6,1.8,.8)}});

none('bottom','Без штанов');
add('bottom','pants','Штаны',{cut:1});
add('bottom','shorts','Шорты',{cut:.42});
add('bottom','rolled','Закатанные',{cut:.72,cuff:1});
add('bottom','diverpants','Штаны аквалангиста',{cut:1,cuff:0,diver:1});

none('shoes','Босиком');
add('shoes','boots','Сапоги',{});
add('shoes','sneakers','Ботинки',{});
add('shoes','sandals','Сандалии',{});
add('shoes','barefoot','Босиком',{});
add('shoes','fins','Ласты',{});

none('gloves','Без перчаток');
add('gloves','work','Рабочие',{});
add('gloves','fingerless','Без пальцев',{});
add('gloves','mittens','Варежки',{});
add('gloves','divergloves','Перчатки аквалангиста',{});

none('acc','Без аксессуара');
add('acc','glasses','Очки',{draw(g,c){g.strokeStyle=c;g.lineWidth=.9;g.beginPath();g.arc(-2.6,HY-.3,2.3,0,TAU);g.moveTo(5.2,HY-.3);g.arc(2.6,HY-.3,2.6,0,TAU);g.moveTo(-.3,HY-.6);g.lineTo(.3,HY-.6);g.stroke();g.fillStyle='rgba(190,230,250,.25)';g.beginPath();g.arc(-2.6,HY-.3,2.2,0,TAU);g.arc(2.6,HY-.3,2.2,0,TAU);g.fill()}});
add('acc','sunglasses','Тёмные очки',{draw(g,c){g.fillStyle='#14181c';g.beginPath();g.roundRect(-5.2,HY-1.6,4.6,3,1.2);g.roundRect(.6,HY-1.6,4.6,3,1.2);g.fill();g.strokeStyle='#14181c';g.lineWidth=.9;g.beginPath();g.moveTo(-.6,HY-.4);g.lineTo(.6,HY-.4);g.stroke()}});
add('acc','eyepatch','Повязка',{draw(g,c){g.strokeStyle='#14181c';g.lineWidth=.8;g.beginPath();g.moveTo(-6.4,HY-4.6);g.lineTo(5.6,HY+3.4);g.stroke();g.fillStyle='#14181c';g.beginPath();g.ellipse(2.6,HY-.2,2.5,2.2,0,0,TAU);g.fill()}});

H.spear={n:'Копьё',rest:-1.05,draw(g,o){
g.lineCap='round';
const sg=g.createLinearGradient(-9,0,26,0);sg.addColorStop(0,'#6b4a26');sg.addColorStop(.5,'#a9793f');sg.addColorStop(1,'#8a6132');
g.strokeStyle=sg;g.lineWidth=2.1;g.beginPath();g.moveTo(-9,0);g.lineTo(26,0);g.stroke();
g.strokeStyle='#5a3d1f';g.lineWidth=2.4;g.beginPath();g.moveTo(-1,0);g.lineTo(3,0);g.moveTo(6,0);g.lineTo(8.4,0);g.stroke();
g.fillStyle='#cfd8de';g.beginPath();g.moveTo(25,0);g.lineTo(28.4,-3.4);g.lineTo(SPEAR_LEN,0);g.lineTo(28.4,3.4);g.closePath();g.fill();
g.strokeStyle='rgba(30,40,48,.6)';g.lineWidth=.7;g.stroke();
g.strokeStyle='rgba(255,255,255,.75)';g.beginPath();g.moveTo(27,0);g.lineTo(34,0);g.stroke();
g.fillStyle='#c0392b';g.beginPath();g.moveTo(-9,0);g.quadraticCurveTo(-12,3,-14,1.6);g.quadraticCurveTo(-12,.6,-9,0);g.fill();
if(o&&o.swing>0){g.globalAlpha=o.swing*.55;g.strokeStyle='#eaf7ff';g.lineWidth=1.7;
g.beginPath();g.moveTo(16,-3);g.lineTo(SPEAR_LEN+9,0);g.lineTo(16,3);g.stroke();
g.globalAlpha=o.swing*.3;g.lineWidth=3.4;g.beginPath();g.moveTo(6,0);g.lineTo(SPEAR_LEN+4,0);g.stroke();g.globalAlpha=1}}};
H.hammer={n:'Киянка',rest:-.95,draw(g,o){
const sw=o&&o.swing?Math.sin(Math.min(1,o.swing)*Math.PI):0;
g.rotate(-sw*1.15);g.lineCap='round';
const hg=g.createLinearGradient(-9,0,14,0);hg.addColorStop(0,'#6b4a26');hg.addColorStop(.5,'#a9793f');hg.addColorStop(1,'#8a6132');
g.strokeStyle=hg;g.lineWidth=2.7;g.beginPath();g.moveTo(-9,0);g.lineTo(14,0);g.stroke();
g.strokeStyle='#4a3218';g.lineWidth=3.1;g.beginPath();g.moveTo(-9,0);g.lineTo(-4.4,0);g.stroke();
g.strokeStyle='rgba(255,228,186,.32)';g.lineWidth=.7;g.beginPath();g.moveTo(-8,-.9);g.lineTo(12,-.9);g.stroke();
g.save();g.translate(17.5,0);
const mg=g.createLinearGradient(-6.2,0,6.2,0);
mg.addColorStop(0,'#6d4720');mg.addColorStop(.3,'#c08b4a');mg.addColorStop(.58,'#a9743a');mg.addColorStop(1,'#5f3d1c');
g.fillStyle=mg;g.beginPath();g.roundRect(-6.2,-11.4,12.4,22.8,3.4);g.fill();
g.strokeStyle='rgba(46,28,10,.8)';g.lineWidth=1;g.stroke();
for(const s of[-1,1]){
g.fillStyle='#9a6c34';g.beginPath();g.ellipse(0,s*10.6,5.5,2.3,0,0,TAU);g.fill();
g.strokeStyle='rgba(58,34,12,.65)';g.lineWidth=.7;g.beginPath();g.ellipse(0,s*10.6,3.3,1.3,0,0,TAU);g.stroke();
g.beginPath();g.ellipse(0,s*10.6,1.5,.6,0,0,TAU);g.stroke()}
g.strokeStyle='rgba(52,32,12,.5)';g.lineWidth=1.5;
for(const y of[-6.6,6.6]){g.beginPath();g.moveTo(-5.7,y);g.lineTo(5.7,y);g.stroke()}
g.strokeStyle='rgba(70,44,18,.3)';g.lineWidth=.6;
for(const x of[-2.6,0,2.6]){g.beginPath();g.moveTo(x,-8.2);g.lineTo(x,8.2);g.stroke()}
g.fillStyle='rgba(40,24,8,.5)';g.beginPath();g.roundRect(-6.2,-1.6,2.4,3.2,.8);g.fill();
g.restore();
if(sw>.15){g.globalAlpha=sw*.4;g.strokeStyle='#ffd9a8';g.lineWidth=2;
g.beginPath();g.arc(17.5,0,15,-1.1,1.1);g.stroke();g.globalAlpha=1}}};
H.hook={n:'Крюк',rest:-.75,draw(g,o){
g.lineCap='round';g.strokeStyle='#7a5a30';g.lineWidth=2;g.beginPath();g.moveTo(-5,0);g.lineTo(19,0);g.stroke();
g.strokeStyle='#4a5359';g.lineWidth=1.7;g.beginPath();g.moveTo(19,0);g.quadraticCurveTo(25,-.4,24,5);g.quadraticCurveTo(23.4,7.6,20.4,7);g.stroke();
g.strokeStyle='#d8c69a';g.lineWidth=1.1;g.beginPath();g.moveTo(1,0);g.quadraticCurveTo(7,9+Math.sin((o&&o.t||0)*3)*.8,16,2.2);g.stroke()}};
H.icon={n:'Предмет',rest:-.3,draw(g,o){if(o&&o.icon&&o.item){g.save();g.translate(5,-1);o.icon(g,o.item,6);g.restore()}}};
const heldDef=id=>H[id]||(typeof id==='string'&&/^item:[a-z_]{2,18}$/.test(id)?H.icon:null);

function defaults(){return{skin:SKINS[1],eyes:'#2b3138',
hair:{s:'short',c:'#4b3320'},beard:{s:'none',c:'#4b3320'},mustache:{s:'none',c:'#4b3320'},hat:{s:'none',c:'#c9a45a'},
top:{s:'tee',c:'#d9772b',c2:'#f0b36a'},bottom:{s:'pants',c:'#3b4a63'},shoes:{s:'boots',c:'#4a3524'},gloves:{s:'none',c:'#8a6a3a'},acc:{s:'none',c:'#222222'}}}
const col=(v,d)=>HEX.test(v)?v:d;
/* ---------- характеристики одежды из wear.json (через RaftLoot) ---------- */
const loot=()=>typeof window!=='undefined'?window.RaftLoot:null;
const wearReady=()=>{const R=loot();return!!(R&&R.wearStats&&R.isCatalogReady())};
const statsOf=(slot,id)=>wearReady()?loot().wearStats(slot,id):null;
/* новый тип из JSON с полем draw рисуется как указанный существующий фасон */
function known(slot,id){
if(P[slot][id])return true;
const st=statsOf(slot,id);
if(st&&st.draw&&P[slot][st.draw]){add(slot,id,st.n,Object.assign({},P[slot][st.draw],{n:st.n,as:styleOf(slot,st.draw)}));return true}
/* каталог ещё грузится — не подменяем вещь на стандартную */
return!wearReady()&&WEAR_SLOTS.includes(slot)&&/^[a-z_]{2,24}$/.test(id)}
function styleOf(slot,id){const d=P[slot][id];return d&&d.as||id}
function sanitize(src){const d=defaults(),o=defaults();if(!src||typeof src!=='object')return o;
o.skin=col(src.skin,d.skin);o.eyes=col(src.eyes,d.eyes);
for(const s of SLOTS){const v=src[s];if(!v)continue;o[s]={s:known(s,v.s)?v.s:d[s].s,c:col(v.c,d[s].c)};const c2=col(v.c2,null);if(c2)o[s].c2=c2;
if(v.wet>0)o[s].wet=clamp(+v.wet,0,1)}
return o}
const pack=(L,dry)=>[L.skin,L.eyes].concat(SLOTS.map(s=>{const v=L[s],w=!dry&&v.wet>0?Math.round(v.wet*100):0;
return v.s+':'+v.c+(v.c2||w?':'+(v.c2||''):'')+(w?':'+w:'')})).join('|').replace(/#/g,'');
function unpack(str){if(typeof str!=='string'||str.length>400)return null;const a=str.split('|');if(a.length<2+SLOTS.length)return null;
const o={skin:'#'+a[0],eyes:'#'+a[1]};SLOTS.forEach((s,i)=>{const v=a[2+i].split(':');o[s]={s:v[0],c:'#'+v[1]};if(v[2])o[s].c2='#'+v[2];if(v[3])o[s].wet=v[3]/100});return sanitize(o)}
function randomLook(seed){let x=(seed||Math.random()*1e9)|0;const r=()=>(x=(x*1664525+1013904223)>>>0)/4294967296,pk=a=>a[r()*a.length|0],ids=s=>Object.keys(P[s]).filter(k=>!P[s][k].diver);
const L=defaults();L.skin=pk(SKINS);const hc=pk(HAIR_COLORS);
for(const s of['hair','beard','mustache','hat','top','bottom','shoes','gloves','acc']){L[s].s=pk(ids(s));L[s].c=['hair','beard','mustache'].includes(s)?hc:pk(CLOTH_COLORS)}
if(r()<.5)L.beard.s='none';if(r()<.6)L.mustache.s='none';if(r()<.55)L.hat.s='none';if(r()<.7)L.gloves.s='none';if(r()<.7)L.acc.s='none';
return sanitize(L)}
const LK='raft_look_v1';
function loadLook(){try{return unpack(localStorage.getItem(LK))||defaults()}catch(e){return defaults()}}
function saveLook(L){try{localStorage.setItem(LK,pack(L,true))}catch(e){}}

function create(base,isMe){
const p=Object.assign({id:'me',name:'Игрок',x:0,y:0,vx:0,vy:0,hp:100,cold:0,sw:false,f:1,col:'#d9772b',
ph:0,sp:0,lostT:0,act:null,hurtT:0,hold:{main:null,off:'hook'},_apT:0,grabbed:false,hookOut:false,hookAim:0,
tear:null,trail:[],dead:null,assemble:0,immune:0,eaten:false,_swimCyc:null},base||{});
p.look=isMe?loadLook():defaults();p.col=p.look.top.s==='none'?p.look.skin:p.look.top.c;return p}
function setLook(p,patch,persist){const L=p.look;
for(const k in patch){const v=patch[k];if(k==='skin'||k==='eyes'){if(HEX.test(v))L[k]=v}else if(L[k]&&v){if(v.s||v.c)delete L[k].wet;Object.assign(L[k],v)}}
p.look=sanitize(L);p.col=p.look.top.s==='none'?p.look.skin:p.look.top.c;p._apT=0;if(persist!==false)saveLook(p.look);return p.look}
function hold(p,h){p.hold={main:h.main||null,off:h.off===undefined?'hook':h.off}}
function hurt(p){p.hurtT=.55}
function act(p,kind,ang){if(Math.abs(Math.cos(ang))>.18)p.f=Math.cos(ang)>0?1:-1;
p.act={kind,t:0,dur:kind==='throw'?.4:(kind==='thrust'?.44:.4),ang,done:false,seq:++ACT_SEQ}}
function setGrabbed(p,g){p.grabbed=g}
const diverCount=p=>{const L=p.look;if(!L)return 0;let n=0;for(const s in DIVER)if(L[s]&&L[s].s===DIVER[s])n++;return n};
const hasFins=p=>!!(p.look&&p.look.shoes&&styleOf('shoes',p.look.shoes.s)==='fins');
const isBarefoot=p=>{const s=p&&p.look&&p.look.shoes?p.look.shoes.s:'none';return s==='none'||s==='barefoot'};
const fullDiver=p=>diverCount(p)>=5;

/* ---------------- ОДЕЖДА: влажность и суммарные характеристики ----------
   p.wet[слот] — влажность надетого (0..1). Снятая вещь помнит свою
   влажность в p._wetMem, поэтому переодевание не высушивает. */
function syncWet(p){
if(!p.wet){p.wet={};p._worn={};p._wetMem={};p._wrote={}}
for(const slot of WEAR_SLOTS){
const v=p.look[slot],key=v.s==='none'?'':slot+':'+v.s+':'+v.c;
if(p._worn[slot]===key)continue;
const old=p._worn[slot];
if(old)p._wetMem[old]=p.wet[slot]||0;
const own=v.wet!==p._wrote[slot]?v.wet:0;
p.wet[slot]=key?clamp(p._wetMem[key]!=null?p._wetMem[key]:(own||0),0,1):0;
p._worn[slot]=key;writeWet(p,slot)}}
function writeWet(p,slot){
const v=p.look[slot],w=p.wet[slot]||0,was=(v.wet||0)>WET_MIN;
if(w>0)v.wet=w;else delete v.wet;
p._wrote[slot]=v.wet;
if(was!==(w>WET_MIN))p._apT=0} // сразу показать другим игрокам
function outfit(p){
const o={land:1,water:1,warmth:0,seal:0,wetWarmth:0,wet:false,parts:{}};
for(const slot of WEAR_SLOTS){
const id=p.look[slot].s,st=id==='none'?null:statsOf(slot,id);
if(!st)continue;
o.parts[slot]=st;
o.land+=st.landSpeed||0;o.water+=st.waterSpeed||0;o.seal+=st.seal||0;
const w=p.wet&&p.wet[slot]||0,warm=st.cold||0;
o.warmth+=warm*(1-w);
if(w>WET_MIN){o.wet=true;o.wetWarmth+=warm*w}}
o.land=clamp(o.land,.35,1.8);o.water=clamp(o.water,.35,1.8);o.seal=clamp(o.seal,0,1);
return o}
/* t — секунды сушки; пригодится для будущих сушилок: dry(p,dt*5) */
function dry(p,t){
if(!p.wet||!(AIR_DRY_TIME>0))return;
for(const slot of WEAR_SLOTS){
if(!(p.wet[slot]>0))continue;
const st=statsOf(slot,p.look[slot].s),k=st&&st.dry!=null?st.dry:1;
p.wet[slot]=Math.max(0,p.wet[slot]-k*t/AIR_DRY_TIME);writeWet(p,slot)}}
function soak(p,o,dt){
for(const slot in o.parts){
const k=o.parts[slot].soak||0;
if(k>0&&p.wet[slot]<1){p.wet[slot]=Math.min(1,p.wet[slot]+k*SOAK_RATE*dt);writeWet(p,slot)}}}
function resetBody(p){
p.cold=0;p.wet=null;p._stillT=0;p._reborn=false;
for(const slot of WEAR_SLOTS)if(p.look&&p.look[slot])delete p.look[slot].wet;
p._apT=0}

/* влажность вещи из инвентаря: надетая — текущая, снятая — из памяти; null — неизвестно */
function wetOf(p,slot,s,c,own){
if(!p||!p.look)return null;
syncWet(p); // вещь могли снять только что, в этом же кадре
const v=p.look[slot];
if(v&&v.s===s&&(!c||v.c===c))return p.wet[slot]||0;
const m=p._wetMem[slot+':'+s+':'+c];
if(m!=null)return m;
if(own!=null)return null;
/* инвентарь не передал цвет или он другой — ищем по фасону */
if(v&&v.s===s)return p.wet[slot]||0;
const same=Object.keys(p._wetMem).filter(k=>k.startsWith(slot+':'+s+':')).map(k=>p._wetMem[k]);
return same.length?Math.max(...same):null}
/* вещь подобрали — запоминаем, насколько она мокрая */
function rememberWet(p,slot,s,c,w){
if(!p||!p.look)return;
if(!p.wet)syncWet(p);
if(p._worn[slot]!==slot+':'+s+':'+c)p._wetMem[slot+':'+s+':'+c]=clamp(w||0,0,1)}
/* вещь лежит сама по себе: в воде мокнет, на плоту и острове сохнет */
function wetStep(slot,s,wet,inWater,dt){
const st=statsOf(slot,s);if(!st)return wet;
if(inWater)return Math.min(1,wet+(st.soak||0)*SOAK_RATE*dt);
return AIR_DRY_TIME>0?Math.max(0,wet-(st.dry!=null?st.dry:1)*dt/AIR_DRY_TIME):wet}

/* ---------------- СМЕРТЬ ---------------- */
function beginDeath(p,o){
o=o||{};
const water=!!o.water,ps=o.ps!=null?o.ps:(Math.random()*1e6|0);
p.dead={seq:o.seq||++DEATH_SEQ,water,ps,dur:o.dur||(5.4+Math.random()*1.6),t:0,phase:'act',
onRaft:!!o.onRaft,
rot:((rnd(ps,1)*2-1)*1.25)+(rnd(ps,2)>.5?.42:-.42),after:water?2.2:.85,
motes:[],flies:[],remote:!!o.remote,bt:0,thud:0,buzz:0,
armA:rnd(ps,3)*TAU,armB:rnd(ps,4)*TAU,legA:rnd(ps,5)*.9-.45,legB:rnd(ps,6)*.9-.45};
for(let i=0;i<4;i++)p.dead.flies.push({a:rnd(ps,10+i)*TAU,r:8+rnd(ps,20+i)*11,h:15+rnd(ps,30+i)*11,
sp:.8+rnd(ps,40+i)*1.3,ph:rnd(ps,50+i)*TAU,land:rnd(ps,60+i)>.62});
p.vx=p.vy=0;p.act=null;p.tear=null;p.sw=false;p.hookOut=false;
p.immune=Math.max(p.immune||0,99);
p._reborn=true;
if(!o.remote&&o.sfx)o.sfx(water?'drown':'thud',null,1,p.x,p.y);
return p.dead}
function pushBubble(D,n){for(let i=0;i<n;i++)D.motes.push({x:(Math.random()-.5)*11,y:3+Math.random()*4,
vx:(Math.random()-.5)*7,vy:-15-Math.random()*14,r:1.1+Math.random()*2.4,a:1,life:1.5+Math.random()*.8})}
function tickDeath(p,dt,env){
const D=p.dead;if(!D)return;
D.t+=dt;
const local=!D.remote;
if(D.phase==='act'){
if(D.water){D.bt-=dt;if(D.bt<=0){D.bt=.11+Math.random()*.16;pushBubble(D,1+(Math.random()*2|0))}}
else if(D.t>.85&&!D.thud){D.thud=true;
if(local&&env){env.sfxMe&&env.sfxMe('thud',null,1,p.x,p.y);env.burst&&env.burst(p.x,p.y+7,'#c9b79a',9,62,.42)}}
if(!D.water&&D.t>1.5&&!D.buzz){D.buzz=1;if(local&&env&&env.sfxMe)env.sfxMe('buzz',null,.85,p.x,p.y)}
if(D.t>=D.dur){D.phase='after';D.t=0;
if(!D.water){if(local&&env){env.burst&&env.burst(p.x,p.y-6,p.col||'#d9772b',44,124,.85);env.sfxMe&&env.sfxMe('gone',null,1,p.x,p.y)}}
else if(local&&env&&env.sfxMe)env.sfxMe('gone',null,.7,p.x,p.y)}
}else{
if(D.water){D.bt-=dt;if(D.bt<=0){D.bt=.14+Math.random()*.2;pushBubble(D,1)}}
if(D.t>=D.after){
if(local){if(env&&env.respawn)env.respawn(p);return}
D.t=D.after}
}
for(let i=D.motes.length-1;i>=0;i--){const m=D.motes[i];
m.x+=m.vx*dt;m.y+=m.vy*dt;m.vy*=Math.exp(-.6*dt);m.vx+=Math.sin((D.t+i)*7)*4*dt;
m.r+=dt*.7;m.life-=dt;m.a=clamp(m.life/1.6,0,1);if(m.life<=0)D.motes.splice(i,1)}
if(D.motes.length>90)D.motes.splice(0,D.motes.length-90)}
function startDeathRemote(p,d){
beginDeath(p,{water:!!d.m,onRaft:!!d.r,ps:d.ps,dur:d.d,remote:true,seq:d.s})}
function animate(p,dt,drivePhase){
const sp=p.tx!=null?Math.hypot(p.tx-p.x,p.ty-p.y)*14:Math.hypot(p.vx,p.vy);
p.sp=p.dead?0:sp;
if(drivePhase&&!p.dead){
if(p.sw)p.ph+=dt*swimRate(sp);
else p.ph+=(Math.min(sp,PH_CAP)/(hasFins(p)?30:24))*Math.PI*dt}
if(p.hurtT>0)p.hurtT-=dt;
if(p.assemble>0)p.assemble=Math.max(0,p.assemble-dt);
if(p.tear&&p.tear.tgt!=null){
p.tear.u=clamp(p.tear.u+(p.tear.rate||.35)*dt,0,1);
p.tear.u+=(p.tear.tgt-p.tear.u)*Math.min(1,dt*4);
}
if(p.act){p.act.t+=dt;if(p.act.t>=p.act.dur)p.act=null}}

function update(p,dt,env){
const isGuest=isGuestNet();
if(p.dead){
const dr=typeof env.raftSpeed==='function'?env.raftSpeed():CUR_DRIFT;
p.vx=0;p.vy=0;
if(!p.dead.onRaft&&!isGuest)p.x-=dr*dt;
tickDeath(p,dt,env);animate(p,dt,false);
return{onRaft:false,isl:null,sw:false,spd:0,mv:false,foot:0,stroke:0,bare:false,fins:false,
cold:p.cold||0,diver:diverCount(p),dead:true}}
if(p._reborn)resetBody(p); // после возрождения — согрет и сух
const k=env.keys(),j=env.joy();
CUR_DRIFT=typeof env.raftSpeed==='function'?env.raftSpeed():0;
const held=!!(env.krakenHolds&&env.krakenHolds(p));
let dx=(k.KeyD||k.ArrowRight?1:0)-(k.KeyA||k.ArrowLeft?1:0),dy=(k.KeyS||k.ArrowDown?1:0)-(k.KeyW||k.ArrowUp?1:0);
if(j){dx=j.vx;dy=j.vy}
const onRaft=env.raftAt(p.x,p.y),isl=env.islandAt(p.x,p.y),sw=!onRaft&&!isl;
if(sw!==p.sw){p.sw=sw;if(sw&&!held)env.splash(p.x,p.y);if(!sw)p._swimCyc=null}
const fins=hasFins(p),dn=diverCount(p);
syncWet(p);
const fit=outfit(p);
const sp=sw?85*fit.water:125*fit.land;
const l=Math.hypot(dx,dy),mag=Math.min(1,l),moving=l>.08,a=Math.min(1,dt*(sw?3:10));
if(dx>.2)p.f=1;else if(dx<-.2)p.f=-1;
const inv=moving?1/l:0;
if(held){p.vx=0;p.vy=0}
else{
p.vx+=((moving?dx*inv*sp*mag:0)-p.vx)*a;p.vy+=((moving?dy*inv*sp*mag:0)-p.vy)*a;
p.x+=p.vx*dt;p.y+=p.vy*dt;
if(!onRaft&&!isGuest)p.x-=CUR_DRIFT*dt;
if(isl&&typeof env.resolveIslandCollisions==='function'){
const prevX=p.x,prevY=p.y;
const res=env.resolveIslandCollisions(p.x,p.y,9);
if(res.x!==prevX||res.y!==prevY){
const nx=res.x-prevX,ny=res.y-prevY,nl=Math.hypot(nx,ny)||1;
const ux=nx/nl,uy=ny/nl;
const vn=p.vx*ux+p.vy*uy;
if(vn<0){p.vx-=ux*vn;p.vy-=uy*vn}
p.x=res.x;p.y=res.y;
}
}
}
if(p.cold==null)p.cold=0;
if(held){
env.setAlert('');
}else if(sw){
soak(p,fit,dt);
const mul=(1-fit.seal)*(1-Math.min(.25,fit.warmth/300));
p.cold=Math.min(COLD_MAX,p.cold+COLD_WATER*mul*dt);
if(p.cold>=COLD_MAX)p.hp-=COLD_DMG_WATER*dt;
}else{
dry(p,dt);
if(wearReady()){ // пока wear.json не загружен, на суше не морозим
if(fit.wet)p.cold+=COLD_SOLID*(1.4+fit.wetWarmth/WARMTH_FULL)*dt;
else if(fit.warmth<WARMTH_NEED)p.cold+=COLD_SOLID*(1-.7*fit.warmth/WARMTH_NEED)*dt;
else p.cold-=(WARM_MIN+(WARM_MAX-WARM_MIN)*clamp((fit.warmth-WARMTH_NEED)/(WARMTH_FULL-WARMTH_NEED),0,1))*dt;
p.cold=clamp(p.cold,0,COLD_MAX);
if(p.cold>=COLD_MAX)p.hp-=COLD_DMG_SOLID*dt;
}
}
/* лечение только стоя на твёрдом, не сразу и понемногу */
if(!sw&&!held&&!moving&&Math.hypot(p.vx,p.vy)<8)p._stillT=(p._stillT||0)+dt;else p._stillT=0;
if(p._stillT>=REGEN_DELAY&&p.cold<40&&p.hp>0)p.hp=Math.min(100,p.hp+REGEN_RATE*dt);
const dR=Math.hypot(p.x,p.y);
if(!held&&sw&&dR>env.LOST_WARN){p.lostT-=dt;
if(dR>env.LOST_HURT){p.hp-=9*dt;env.setAlert('🌊 Ты теряешь плот! Плыви к стрелке')}
else if(p.lostT<=0){env.setAlert('🛶 Плот уплывает — догоняй!');p.lostT=2.4}}
else if(dR<env.LOST_WARN*.8)env.setAlert('');
if(p.hp<=0&&!p.eaten&&!(p.immune>0)){
const eatenByWorld=env.onDeath&&env.onDeath(p);
if(eatenByWorld){p.hp=0;p.dead=null;p._reborn=true}
else if(held){p.hp=0}
else{p.hp=0;env.setAlert('');beginDeath(p,{water:sw,onRaft,sfx:env.sfxMe})}}
const spdNow=held?0:Math.hypot(p.vx,p.vy);let foot=0,stroke=0;
if(sw){
p.ph+=dt*swimRate(spdNow);
if(spdNow>14){
const cyc=Math.floor(p.ph/Math.PI);
if(p._swimCyc==null)p._swimCyc=cyc;
else if(cyc!==p._swimCyc){p._swimCyc=cyc;stroke=(((cyc%2)+2)%2===0)?1:-1}
}else p._swimCyc=Math.floor(p.ph/Math.PI);
}
else if(moving&&spdNow>6){const stride=(onRaft?STRIDE_RAFT:STRIDE_ISLE)*(fins?1.5:1),prev=p.ph;
p.ph+=(Math.min(spdNow,PH_CAP)/stride)*Math.PI*dt;
for(const off of[0,Math.PI]){const A=(prev+off-Math.PI/2)/TAU,B=(p.ph+off-Math.PI/2)/TAU;
if(Math.floor(B)>Math.floor(A))foot=off===0?1:-1}}
animate(p,dt,false);
return{onRaft,isl,sw,spd:spdNow,mv:moving&&!held,foot,stroke,bare:isBarefoot(p),fins,cold:p.cold,diver:dn,held}}

function netOut(p){
const o={h:(p.hold.main||'')+','+(p.hold.off||''),hp:Math.round(clamp(p.hp==null?100:p.hp,0,100))},n=Date.now();
if(!p._apT||n-p._apT>2500){p._apT=n;o.ap=pack(p.look)}
if(p.act&&p.act.seq)o.ac={k:p.act.kind,a:+p.act.ang.toFixed(2),s:p.act.seq};
if(p.dead)o.dd={s:p.dead.seq,m:p.dead.water?1:0,r:p.dead.onRaft?1:0,ps:p.dead.ps,d:+p.dead.dur.toFixed(2)};
if(p.tear&&p.tear.k)o.tr={k:p.tear.k,u:+(p.tear.u||0).toFixed(3),
c:(p.tear.w&&p.tear.w.c)||'',c2:(p.tear.w&&p.tear.w.c2)||''};
return o}
function netIn(q,d){
if(typeof d.hp==='number')q.hp=clamp(d.hp,0,100);
if(typeof d.ap==='string'){const L=unpack(d.ap);if(L){q.look=L;q.col=L.top.s==='none'?L.skin:L.top.c}}
if(!q.look){q.look=defaults();q.look.top.c=HEX.test(d.c)?d.c:'#3b82c4';q.col=q.look.top.c}
if(typeof d.h==='string'){const a=d.h.split(',');q.hold={main:heldDef(a[0])?a[0]:null,off:heldDef(a[1])?a[1]:null}}
if(!q.hold)q.hold={main:null,off:'hook'};
if(q.ph==null){q.ph=0;q.sp=0;q.hurtT=0}
if(!q.trail)q.trail=[];
if(d.ac&&d.ac.s&&d.ac.s!==q._acS){q._acS=d.ac.s;if(!q.dead)act(q,d.ac.k,d.ac.a)}
if(d.dd){if(d.dd.s!==q._ddS){q._ddS=d.dd.s;startDeathRemote(q,d.dd)}}
else if(q.dead){q.dead=null;q.immune=0;q.assemble=.9;q._ddS=0}
if(d.tr&&typeof d.tr.k==='string'){
const w={c:HEX.test(d.tr.c)?d.tr.c:'#c9a45a',c2:HEX.test(d.tr.c2)?d.tr.c2:undefined};
const u=clamp(+d.tr.u||0,0,1),now=performance.now()/1000;
if(!q.tear||q.tear.k!==d.tr.k)q.tear={k:d.tr.k,w,u,tgt:u,rate:.35,_ts:now};
else{
const dt=Math.max(.03,now-(q.tear._ts||now));
const r=(u-(q.tear.tgt!=null?q.tear.tgt:q.tear.u))/dt;
if(r>.02&&r<3)q.tear.rate=q.tear.rate*.6+r*.4;
q.tear.tgt=u;q.tear.w=w;q.tear._ts=now;
if(q.tear.u>u+.2)q.tear.u=u;
}
}else if(q.tear)q.tear=null}

function trailTick(p,t){
if(p._tt==null){p._tt=t;p._px=p.x;p._py=p.y}
let dt=t-p._tt;p._tt=t;if(!(dt>0)||dt>.5)dt=.016;
if(!p.trail)p.trail=[];
const dx=p.x-(p._px==null?p.x:p._px),dy=p.y-(p._py==null?p.y:p._py);
p._px=p.x;p._py=p.y;
const drift=isGuestNet()?0:CUR_DRIFT;
for(let i=p.trail.length-1;i>=0;i--){const q=p.trail[i];
q.x-=(drift+q.slip)*dt;q.y+=q.vdy*dt;q.a-=dt*.5;q.r+=dt*5;if(q.a<=0)p.trail.splice(i,1)}
if(p.sw&&!p.dead){p._td=(p._td||0)+Math.hypot(dx,dy);
while(p._td>6){p._td-=6;p.trail.push({x:p.x,y:p.y,a:.85,r:2+Math.random()*1.4,s:Math.random()*TAU,slip:1.5+Math.random()*3,vdy:(Math.random()-.5)*2.5})}}
if(p.trail.length>70)p.trail.splice(0,p.trail.length-70)}
function drawTrail(g,p){if(!p.trail||!p.trail.length)return;g.save();
for(const q of p.trail){const dx=q.x-p.x,dy=q.y-p.y,a=Math.max(0,q.a);
g.globalAlpha=a*.38;g.fillStyle='#eaf6ff';g.beginPath();g.ellipse(dx,dy+4.5,q.r*1.5,q.r*.62,0,0,TAU);g.fill();
g.globalAlpha=a*.55;g.fillStyle='#fff';g.beginPath();g.arc(dx+Math.cos(q.s)*q.r*.5,dy+4+Math.sin(q.s)*q.r*.22,q.r*.42,0,TAU);g.fill()}
g.globalAlpha=1;g.restore()}

function ik(sx,sy,tx,ty,l1,l2,sgn){
let dx=tx-sx,dy=ty-sy,d=Math.hypot(dx,dy)||1e-3;const m=l1+l2-.15;if(d>m){dx*=m/d;dy*=m/d;d=m}
const a=Math.atan2(dy,dx),A=Math.acos(clamp((l1*l1+d*d-l2*l2)/(2*l1*d),-1,1)),e=a+sgn*A;
return{ex:sx+Math.cos(e)*l1,ey:sy+Math.sin(e)*l1,hx:sx+dx,hy:sy+dy}}
function limb(g,L,sx,sy,hx,hy,T){
const side=sx>0?1:-1,r=ik(sx,sy,hx,hy,5.4,5.2,side>0?-1:1),sleeve=T.sl,skin=L.skin;
g.lineCap='round';g.lineJoin='round';
g.strokeStyle=skin;g.lineWidth=3.1;g.beginPath();g.moveTo(sx,sy);g.lineTo(r.ex,r.ey);g.lineTo(r.hx,r.hy);g.stroke();
if(sleeve!=='none'){const c=L.top.c;g.strokeStyle=c;g.lineWidth=3.9;g.beginPath();g.moveTo(sx,sy);
if(sleeve==='long'){g.lineTo(r.ex,r.ey);g.lineTo(r.hx-(r.hx-r.ex)*.18,r.hy-(r.hy-r.ey)*.18)}else{g.lineTo(sx+(r.ex-sx)*.62,sy+(r.ey-sy)*.62)}g.stroke();
if(sleeve==='long'){g.strokeStyle=L.top.c2||shade(c,-.25);g.lineWidth=4.1;g.beginPath();g.moveTo(r.hx-(r.hx-r.ex)*.26,r.hy-(r.hy-r.ey)*.26);g.lineTo(r.hx-(r.hx-r.ex)*.18,r.hy-(r.hy-r.ey)*.18);g.stroke()}}
g.fillStyle=skin;g.beginPath();g.arc(r.hx,r.hy,2.1,0,TAU);g.fill();
const gl=L.gloves,gs=styleOf('gloves',gl.s);if(gl.s!=='none'){const dv=gs==='divergloves';
g.fillStyle=dv?'#16323f':gl.c;g.beginPath();g.arc(r.hx,r.hy,gs==='mittens'?2.6:2.3,0,TAU);g.fill();
g.strokeStyle=dv?'#5fd0c8':shade(gl.c,-.3);g.lineWidth=1.1;g.beginPath();g.arc(r.hx,r.hy,gs==='mittens'?2.6:2.3,0,TAU);g.stroke();
if(gs==='fingerless'){g.fillStyle=skin;g.beginPath();g.arc(r.hx+Math.cos(Math.atan2(r.hy-r.ey,r.hx-r.ex))*1.8,r.hy+Math.sin(Math.atan2(r.hy-r.ey,r.hx-r.ex))*1.8,1.1,0,TAU);g.fill()}}
return r}
function legs(g,L,p,mv){
const bareBottom=L.bottom.s==='none',B=bareBottom?{cut:0,cuff:0}:(P.bottom[L.bottom.s]||P.bottom.pants),SH=styleOf('shoes',L.shoes.s);
const fins=SH==='fins';
for(const s of[-1,1]){
const w=p.ph+(s>0?0:Math.PI),sw=Math.sin(w),cw=Math.cos(w);
const th=mv?sw*(fins?.28:.7):0;
const lift=mv?Math.pow(Math.max(0,cw),.9)*(fins?2.9:2.4):0;
const hx=s*(fins?3.7:2.9),hy=3.3,len=7.4,out=fins?s*2.9:0;
const fx=hx+Math.sin(th)*len*(fins?.46:1)+out;
const fy=hy+Math.cos(th)*len-lift;
g.lineCap='round';
g.strokeStyle=L.skin;g.lineWidth=3.4;g.beginPath();g.moveTo(hx,hy);g.lineTo(fx,fy);g.stroke();
if(!bareBottom){const dv=B.diver;
g.strokeStyle=dv?'#16323f':L.bottom.c;g.lineWidth=4.5;g.beginPath();g.moveTo(hx,hy);g.lineTo(hx+(fx-hx)*B.cut,hy+(fy-hy)*B.cut);g.stroke();
if(dv){g.strokeStyle='#5fd0c8';g.lineWidth=.9;g.beginPath();g.moveTo(hx+(fx-hx)*.25,hy+(fy-hy)*.25);g.lineTo(hx+(fx-hx)*.9,hy+(fy-hy)*.9);g.stroke()}
if(B.cuff){const cx=hx+(fx-hx)*B.cut,cy=hy+(fy-hy)*B.cut;g.strokeStyle=shade(L.bottom.c,.25);g.lineWidth=4.9;g.beginPath();g.moveTo(cx,cy);g.lineTo(cx+(fx-hx)*-.07,cy+(fy-hy)*-.07);g.stroke()}}
const c=L.shoes.c,tilt=fins?(-s*.32+th*.14-(lift>0?.12:0)):(th*.5-(lift>0?.3:0));
g.save();g.translate(fx,fy);g.rotate(tilt);
if(fins){
g.fillStyle='#0e2530';g.beginPath();g.roundRect(-2.6,-2.6,5.2,4.2,1.2);g.fill();
g.fillStyle='#2fa8e0';g.beginPath();g.moveTo(-2.8,1);g.quadraticCurveTo(-3.6,7,-1.6,11.4);
g.lineTo(3.4,11);g.quadraticCurveTo(4.6,5.6,3.2,1);g.closePath();g.fill();
g.strokeStyle='rgba(255,255,255,.4)';g.lineWidth=.7;g.beginPath();g.moveTo(.4,1.6);g.lineTo(1.2,10.4);g.stroke();
g.fillStyle='#5fd0c8';g.fillRect(-2.8,.4,6,1);
}else if(SH==='boots'){g.fillStyle=shade(c,-.1);g.beginPath();g.roundRect(-2.5,-3.6,5,3.4,1);g.fill();g.fillStyle=c;g.beginPath();g.roundRect(-2.9,-1.6,6.6,3.6,[1.2,2.2,1.2,1.2]);g.fill();g.fillStyle='#16110c';g.fillRect(-3,1.4,6.8,1.2)}
else if(SH==='sneakers'){g.fillStyle=c;g.beginPath();g.roundRect(-2.8,-2.4,6.4,3.8,[1.4,2.6,1.4,1.4]);g.fill();g.fillStyle='#f4f4f0';g.fillRect(-3,1,6.8,1.5);g.fillRect(-1.6,-1.4,2.6,.8)}
else if(SH==='sandals'){g.fillStyle=L.skin;g.beginPath();g.ellipse(.7,.4,3.2,1.8,0,0,TAU);g.fill();g.strokeStyle=c;g.lineWidth=.9;g.beginPath();g.moveTo(-2.4,1.6);g.lineTo(3,1.6);g.moveTo(-1.2,-.6);g.lineTo(1.6,1.2);g.stroke()}
else{g.fillStyle=L.skin;g.beginPath();g.ellipse(.7,.4,3.1,1.9,0,0,TAU);g.fill();
g.strokeStyle=shade(L.skin,-.22);g.lineWidth=.6;g.beginPath();g.moveTo(2.2,-.2);g.lineTo(3.4,.2);g.stroke()}
g.restore()}}
function trunks(g){const c=TRUNK;g.fillStyle=c;g.beginPath();
g.moveTo(-6.4,1.2);g.lineTo(6.4,1.2);g.quadraticCurveTo(6.3,5.4,3.3,6.6);g.quadraticCurveTo(0,4.4,-3.3,6.6);g.quadraticCurveTo(-6.3,5.4,-6.4,1.2);g.closePath();g.fill();
g.fillStyle=shade(c,.3);g.fillRect(-6.4,1,12.8,1.5);
g.fillStyle='rgba(255,255,255,.55)';g.fillRect(-4.9,1.35,1.5,.8);g.fillRect(3.4,1.35,1.5,.8)}
function torso(g,L,T){
const bare=L.top.s==='none';
g.fillStyle=L.skin;g.fillRect(-1.9,-10.6,3.8,2.8);
if(bare){g.fillStyle=L.skin;g.beginPath();g.roundRect(-6.2,-9.3,12.4,13,3.4);g.fill();
g.fillStyle='rgba(0,0,0,.07)';g.beginPath();g.roundRect(2.2,-9.3,4,13,[0,3.4,3.4,0]);g.fill();
g.strokeStyle=shade(L.skin,-.15);g.lineWidth=.9;g.lineCap='round';
g.beginPath();g.moveTo(-3.4,-6.1);g.quadraticCurveTo(0,-5,3.4,-6.1);g.stroke();
g.beginPath();g.moveTo(0,-4.2);g.lineTo(0,1.1);g.stroke();
g.fillStyle=shade(L.skin,-.22);g.beginPath();g.arc(0,1.5,.7,0,TAU);g.fill();
}else{const c=L.top.c,c2=L.top.c2||shade(c,-.28);
if(T.pre)T.pre(g,c,c2);else{g.fillStyle=c;g.beginPath();g.roundRect(-6.7,-9.3,13.4,13,3.2);g.fill()}
g.fillStyle='rgba(0,0,0,.09)';g.beginPath();g.roundRect(2.3,-9.3,4.4,13,[0,3.2,3.2,0]);g.fill();
if(T.sl==='none'){g.fillStyle=L.skin;g.fillRect(-6.7,-9.3,2.2,2.6);g.fillRect(4.5,-9.3,2.2,2.6)}
T.deco&&T.deco(g,c,c2)}
if(L.bottom.s==='none')trunks(g);
else if(styleOf('bottom',L.bottom.s)==='diverpants'){g.fillStyle='#16323f';g.fillRect(-6.5,1.6,13,2.6);g.fillStyle='#5fd0c8';g.fillRect(-6.5,1.6,13,.8)}
else{const B=L.bottom.c;g.fillStyle=B;g.fillRect(-6.5,2,13,2);g.fillStyle='#16110c';g.fillRect(-6.5,2.1,13,.8);g.fillStyle='#c9a23c';g.fillRect(-1,1.9,2,1.3)}}
function head(g,L,p,o){
const hair=P.hair[L.hair.s],beard=P.beard[L.beard.s],must=P.mustache[L.mustache.s],hat=P.hat[L.hat.s]||{},acc=P.acc[L.acc.s],hu=p.hurtT>0;
if(hair.back)hair.back(g,L.hair.c);
g.fillStyle=L.skin;g.beginPath();g.ellipse(0,HY,6.2,6.7,0,0,TAU);g.fill();
g.beginPath();g.ellipse(0,HY+2.2,5.2,5,0,0,TAU);g.fill();
g.fillStyle=shade(L.skin,-.12);g.beginPath();g.arc(-6.1,HY+.4,1.5,0,TAU);g.arc(6.1,HY+.4,1.5,0,TAU);g.fill();
g.fillStyle='rgba(220,90,80,.16)';g.beginPath();g.arc(-3.7,HY+3,1.7,0,TAU);g.arc(3.7,HY+3,1.7,0,TAU);g.fill();
const ey=HY+.2,blink=(o.t%4.2)<.12,grabbed=!!o.grabbed,ko=!!o.ko,tired=p.hp<50,chilly=(p.cold||0)>60,strain=!!p.tear;
for(const s of[-1,1]){
if(ko){g.strokeStyle='#2b2118';g.lineWidth=1.1;g.lineCap='round';
g.beginPath();g.moveTo(s*2.6-1.5,ey-1.4);g.lineTo(s*2.6+1.5,ey+1.4);g.moveTo(s*2.6+1.5,ey-1.4);g.lineTo(s*2.6-1.5,ey+1.4);g.stroke()}
else if(blink||hu){g.strokeStyle='#2b2118';g.lineWidth=.9;g.beginPath();g.moveTo(s*2.6-1.4,ey);g.lineTo(s*2.6+1.4,ey+(hu?-.5*s:0));g.stroke()}
else if(grabbed){g.fillStyle='#fff';g.beginPath();g.ellipse(s*2.6+.5,ey,2.2,2.4,0,0,TAU);g.fill();
g.fillStyle=L.eyes;g.beginPath();g.arc(s*2.6+1,ey+.2,.6,0,TAU);g.fill();
g.fillStyle='#0b0d10';g.beginPath();g.arc(s*2.6+1.1,ey+.2,.3,0,TAU);g.fill();
g.fillStyle='rgba(255,255,255,.95)';g.fillRect(s*2.6+.55,ey-.8,.8,.8);
g.strokeStyle=L.hair.s==='none'?shade(L.skin,-.45):L.hair.c;g.lineWidth=1.1;g.lineCap='round';
g.beginPath();g.moveTo(s*1.2+.4,ey-4.5);g.lineTo(s*4+.4,ey-5);g.stroke()}
else if(tired||chilly||strain){g.fillStyle='#fff';g.beginPath();g.ellipse(s*2.6+.5,ey+.3,1.55,1.2,0,0,TAU);g.fill();
g.fillStyle=L.eyes;g.beginPath();g.arc(s*2.6+1,ey+.5,.8,0,TAU);g.fill();
g.fillStyle='#0b0d10';g.beginPath();g.arc(s*2.6+1.1,ey+.5,.4,0,TAU);g.fill();
g.fillStyle=L.skin;g.beginPath();g.ellipse(s*2.6+.5,ey-.2,1.8,1.2,0,0,TAU);g.fill();
g.strokeStyle=L.hair.s==='none'?shade(L.skin,-.45):L.hair.c;g.lineWidth=.9;g.lineCap='round';
g.beginPath();g.moveTo(s*1.2+.4,ey-2.5);g.lineTo(s*4+.4,ey-(strain?3.6:3));g.stroke()}
else{g.fillStyle='#fff';g.beginPath();g.ellipse(s*2.6+.5,ey,1.55,1.8,0,0,TAU);g.fill();
g.fillStyle=L.eyes;g.beginPath();g.arc(s*2.6+1,ey+.2,1,0,TAU);g.fill();
g.fillStyle='#0b0d10';g.beginPath();g.arc(s*2.6+1.1,ey+.2,.52,0,TAU);g.fill();
g.fillStyle='rgba(255,255,255,.85)';g.fillRect(s*2.6+.55,ey-.6,.6,.6);
g.strokeStyle=L.hair.s==='none'?shade(L.skin,-.45):L.hair.c;g.lineWidth=.9;g.lineCap='round';
g.beginPath();g.moveTo(s*1.2+.4,ey-3);g.lineTo(s*4+.4,ey-3.4);g.stroke()}}
g.fillStyle=shade(L.skin,-.14);g.beginPath();g.ellipse(1,HY+2.5,.95,1.15,0,0,TAU);g.fill();
if(ko){g.fillStyle='#8a2f3a';g.beginPath();g.ellipse(1.6,HY+4.4,1.5,1.1,.3,0,TAU);g.fill()}
if(chilly){g.fillStyle='rgba(140,205,240,.28)';g.beginPath();g.ellipse(0,HY+1,6.4,6.9,0,0,TAU);g.fill()}
if(beard.draw)beard.draw(g,L.beard.c);if(must.draw)must.draw(g,L.mustache.c);
if(hair.front)hair.front(g,L.hair.c);
if(acc.draw)acc.draw(g,L.acc.c);
if(hat.draw)hat.draw(g,L.hat.c)}

/* ---------- КРОЛЬ ---------- */
const qbez=(a,b,c,t)=>{const u=1-t;
return[u*u*a[0]+2*u*t*b[0]+t*t*c[0],u*u*a[1]+2*u*t*b[1]+t*t*c[1]]};
function swimHand(u,s){
const PULL=.45;
if(u<PULL){const t=u/PULL;return qbez([s*18,-4],[s*14,8],[s*6,10],t)}
const t=(u-PULL)/(1-PULL);return qbez([s*6,10],[s*12,-22],[s*18,-4],t)}
function armTargets(p,mv,swim,o){
const ph=p.ph,br=Math.sin(o.t*1.8)*.35,main=heldDef(p.hold.main),off=heldDef(p.hold.off),A=p.act;
const sm=[7,-7.4],so=[-7,-7.4];let m,f,mAng=main?main.rest:0,oAng=off?off.rest:0;
const sw=mv?Math.sin(ph)*.6:0;
f=[so[0]-1.2,so[1]+9.8*Math.cos(sw*.5)+br*.4];
if(mv)f=[so[0]-1+Math.sin(-sw)*5.6,so[1]+Math.cos(sw)*9.6];
m=[sm[0]+1.2+(mv?Math.sin(sw)*5.6:0),sm[1]+9.6+(mv?0:br*.4)];
if(main){m=[sm[0]+4.4,sm[1]+6.2+br*.4];if(mv)m[1]+=Math.abs(Math.sin(ph))-.8}
if(off){f=[so[0]+1.4,so[1]+8.4+br*.3];oAng=off.rest+1}
const attacking=A&&main&&(A.kind==='thrust'||A.kind==='chop'||A.kind==='throw')&&!p.hookOut;
if(swim&&!attacking){
const w=ph;
const uM=((w/TAU)%1+1)%1,uF=(((w+Math.PI)/TAU)%1+1)%1;
m=swimHand(uM,1);
f=swimHand(uF,-1);
mAng=-.3+Math.sin(uM*TAU)*.5;
oAng=.3-Math.sin(uF*TAU)*.5;
}else if(attacking){
const la=Math.atan2(Math.sin(A.ang),Math.cos(A.ang)*p.f),u=A.t/A.dur,lift=swim?3.4:0;
if(A.kind==='thrust'){
const wind=u<.26?u/.26:0;
const ext=u<.26?0:(u<.5?Math.pow((u-.26)/.24,.55):Math.max(0,1-(u-.5)/.5));
m=[sm[0]+Math.cos(la)*(4.6+ext*10.5)-wind*5.2*Math.cos(la),
sm[1]+Math.sin(la)*(4.6+ext*1.5)-wind*5.2*Math.sin(la)+2-wind*1.4-lift];
mAng=la-wind*.55+ext*.06;
}else if(A.kind==='chop'){
const e=u<.34?-1.55*(u/.34):1.15*Math.pow((u-.34)/.66,.7);
m=[sm[0]+Math.cos(la+e)*8.6,sm[1]+Math.sin(la+e)*8.6+2-lift];mAng=la+e;
}else{const ar=-2.1+u*2.4;m=[sm[0]+Math.cos(ar)*9+2,sm[1]+Math.sin(ar)*8.4-lift];mAng=ar+.4+(u>.5?(u-.5)*(la+.9)*1.4:0)}
if(swim){const w=ph;f=[so[0]-Math.cos(w)*6,so[1]+2-Math.sin(w)*4]}
}
if(p.hookOut){const a=p.hookAim||0,la=Math.atan2(Math.sin(a),Math.cos(a)*p.f);
f=[so[0]+Math.cos(la)*8.6,so[1]+Math.sin(la)*8.6+1.6-(swim?3:0)];oAng=la}
if(p.tear){
const u=clamp(p.tear.u||0,0,1),sp=2.4+u*5.4,j=Math.sin(o.t*25)*(.35+u*1.1);
m=[3.4+sp,-4.4+j*.5-(swim?3:0)];
f=[-3.4-sp,-4.4-j*.5-(swim?3:0)];
mAng=-.12-u*.1;oAng=.12+u*.1;
}
return{m,f,mAng,oAng,main,off}}
function bobOf(p,swim,t){
if(swim)return Math.sin(t*3.1)*1.6+Math.sin(t*5.7)*.4+Math.sin(t*1.3)*.7;
return (p.sp>10)?-Math.abs(Math.sin(p.ph||0))*1.3:Math.sin(t*1.8)*.3}
function drawFigure(g,p,o,swim){
const L=p.look||(p.look=defaults()),bareTop=L.top.s==='none';
const T=bareTop?{sl:'none'}:(P.top[L.top.s]||P.top.tee),mv=p.sp>10;
const waddle=(!swim&&mv&&hasFins(p))?Math.sin(p.ph||0)*1.15:0;
g.translate(waddle,bobOf(p,swim,o.t));
if(swim)g.rotate(Math.sin(p.ph)*.08);
const tg=armTargets(p,mv,swim,o);
if(!swim)legs(g,L,p,mv);
torso(g,L,T);
limb(g,L,-7,-7.4,tg.f[0],tg.f[1],T);
head(g,L,p,{t:o.t,icon:o.icon,grabbed:!!o.grabbed,ko:!!o.ko});
limb(g,L,7,-7.4,tg.m[0],tg.m[1],T);
if(!swim&&!p.dead)drips(g,L,p,tg,mv,o.t)}

/* ---------- капли с мокрой одежды ----------
   Набухают на краю вещи, срываются, падают с ускорением и разбиваются о палубу. */
const DRIP_FLOOR=12.8;
function dripSources(L,p,tg,mv){
const out=[],put=(slot,id,x,y)=>out.push({slot,id:slot+id,x,y});
const on=s=>L[s].s!=='none'&&L[s].wet>WET_MIN;
if(on('hat')){put('hat','a',-6.4,HY-2.6);put('hat','b',6.4,HY-2.6)}
if(on('top')){put('top','a',-5.2,3.4);put('top','b',4.6,3.4);
const l=ik(-7,-7.4,tg.f[0],tg.f[1],5.4,5.2,1),r=ik(7,-7.4,tg.m[0],tg.m[1],5.4,5.2,-1);
put('top','c',l.ex,l.ey+1.6);put('top','d',r.ex,r.ey+1.6)}
/* ноги — те же точки, что в legs() */
const fins=hasFins(p);
for(const s of[-1,1]){
const w=p.ph+(s>0?0:Math.PI),th=mv?Math.sin(w)*(fins?.28:.7):0,lift=mv?Math.pow(Math.max(0,Math.cos(w)),.9)*(fins?2.9:2.4):0;
const hx=s*(fins?3.7:2.9),hy=3.3,fx=hx+Math.sin(th)*7.4*(fins?.46:1)+(fins?s*2.9:0),fy=hy+Math.cos(th)*7.4-lift;
if(on('bottom')){const B=P.bottom[L.bottom.s]||P.bottom.pants;
put('bottom',s,hx+(fx-hx)*B.cut+s*1.6,hy+(fy-hy)*B.cut);put('bottom','m'+s,(hx+fx)/2,(hy+fy)/2)}
if(on('shoes'))put('shoes',s,fx+s*2.2,fy+.8)}
if(on('gloves')){const l=ik(-7,-7.4,tg.f[0],tg.f[1],5.4,5.2,1),r=ik(7,-7.4,tg.m[0],tg.m[1],5.4,5.2,-1);
put('gloves','a',l.hx,l.hy+2.2);put('gloves','b',r.hx,r.hy+2.2)}
return out}
function dropShape(g,x,y,r,len){ // круглый низ и тонкий хвостик сверху
g.beginPath();g.moveTo(x,y-r-len);g.quadraticCurveTo(x+r*.9,y-r*.5,x+r,y);g.arc(x,y,r,0,Math.PI);
g.quadraticCurveTo(x-r*.9,y-r*.5,x,y-r-len);g.fill()}
function drips(g,L,p,tg,mv,t){
const src=dripSources(L,p,tg,mv);
if(!p._drip){p._drip={hang:{},fall:[],t}}
const D=p._drip;let dt=t-D.t;D.t=t;
if(!(dt>=0)||dt>.25){dt=0;D.fall.length=0} // пауза или выход из воды
g.save();g.fillStyle='rgba(150,215,255,.92)';g.strokeStyle='rgba(215,242,255,.8)';
for(const q of src){
const wet=L[q.slot].wet;
let h=D.hang[q.id];
if(!h)h=D.hang[q.id]={u:Math.random(),v:.6+Math.random()*.8};
h.u+=dt*h.v*(.35+wet*.75);
if(h.u>=1){D.fall.push({x:q.x,y:q.y+1,v:4,s:0});h.u=0;h.v=.6+Math.random()*.8}
else if(h.u>.45){const k=(h.u-.45)/.55;dropShape(g,q.x,q.y+k*1.1,.35+k*.6,k*1.3)}}
for(let i=D.fall.length-1;i>=0;i--){const d=D.fall[i];
if(d.y<DRIP_FLOOR){d.v+=150*dt;d.y=Math.min(DRIP_FLOOR,d.y+d.v*dt);
dropShape(g,d.x,d.y,.8,Math.min(2.6,d.v*.04))}
else{d.s+=dt;const k=d.s/.18;if(k>=1){D.fall.splice(i,1);continue}
g.save();g.globalAlpha*=1-k;g.lineWidth=.55;
g.beginPath();g.ellipse(d.x,DRIP_FLOOR,.8+k*2.6,.35+k*.9,0,0,TAU);g.stroke();
for(const s of[-1,1]){g.beginPath();g.arc(d.x+s*(.8+k*2.4),DRIP_FLOOR-Math.sin(k*Math.PI)*2,.45,0,TAU);g.fill()}
g.restore()}}
g.restore()}
function drawHeld(g,p,o,swim){
const L=p.look||(p.look=defaults()),bareTop=L.top.s==='none';
const T=bareTop?{sl:'none'}:(P.top[L.top.s]||P.top.tee),mv=p.sp>10;
g.translate(0,bobOf(p,swim,o.t));
if(swim)g.rotate(Math.sin(p.ph)*.08);
const tg=armTargets(p,mv,swim,o);
if(p.tear){
const u=clamp(p.tear.u||0,0,1),sp=2.4+u*5.4,y=-4.4-(swim?3:0),jit=Math.sin(o.t*25)*(.35+u*1.1);
if(o.icon){
for(const sg of[-1,1]){
g.save();g.translate(sg*sp,y+sg*jit*.5);g.rotate(sg*u*.24);
g.beginPath();g.rect(sg<0?-22:0,-22,22,44);g.clip();
g.globalAlpha=1-u*.15;o.icon(g,p.tear.k,8.4*(1-u*.1),p.tear.w);g.restore()}
g.save();g.globalAlpha=.35+u*.5;g.strokeStyle='#eef3f7';g.lineWidth=.55;g.lineCap='round';
for(let i=0;i<5;i++){const yy=y-4.4+i*2.2;
g.beginPath();g.moveTo(-sp+2.4,yy);
g.quadraticCurveTo(0,yy+Math.sin(o.t*17+i*1.4)*(1.1+u*1.6),sp-2.4,yy);g.stroke()}
g.restore();
g.save();g.globalAlpha=.25+u*.45;g.fillStyle='#d9dde0';
for(let i=0;i<4;i++){const a=o.t*3+i*1.7,rr=sp*.6+i*.9;
g.beginPath();g.arc(Math.cos(a)*rr,y+Math.sin(a)*3.4,.7+u*.5,0,TAU);g.fill()}
g.restore()}
g.fillStyle=L.gloves.s!=='none'?(styleOf('gloves',L.gloves.s)==='divergloves'?'#16323f':L.gloves.c):L.skin;
const rm=ik(7,-7.4,tg.m[0],tg.m[1],5.4,5.2,-1),rf=ik(-7,-7.4,tg.f[0],tg.f[1],5.4,5.2,1);
g.beginPath();g.arc(rm.hx,rm.hy,2.2,0,TAU);g.fill();
g.beginPath();g.arc(rf.hx,rf.hy,2.2,0,TAU);g.fill();
return}
const A=p.act,u=A?A.t/A.dur:0;
const swing=(A&&!p.hookOut)?(A.kind==='chop'?u:(A.kind==='thrust'?Math.max(0,1-Math.abs(u-.5)*3):0)):0;
const ho={t:o.t,icon:o.icon,grabbed:!!o.grabbed,swing};
const offThrown=p.hookOut&&p.hold.off==='hook';
if(tg.off&&!offThrown){
const r=ik(-7,-7.4,tg.f[0],tg.f[1],5.4,5.2,1);
g.save();g.translate(r.hx,r.hy);g.rotate(tg.oAng);tg.off.draw(g,Object.assign({item:String(p.hold.off).slice(5)},ho));g.restore()}
if(tg.main){
const r=ik(7,-7.4,tg.m[0],tg.m[1],5.4,5.2,-1);
g.save();g.translate(r.hx,r.hy);g.rotate(tg.mAng);tg.main.draw(g,Object.assign({item:String(p.hold.main).slice(5)},ho));g.restore();
g.fillStyle=L.gloves.s!=='none'?(styleOf('gloves',L.gloves.s)==='divergloves'?'#16323f':L.gloves.c):L.skin;
g.beginPath();g.arc(r.hx,r.hy,2.1,0,TAU);g.fill()}}

/* --------- смерть --------- */
function drawMotes(g,D){
for(const m of D.motes){
g.globalAlpha=m.a*.75;g.strokeStyle='rgba(226,246,255,.95)';g.lineWidth=.9;
g.beginPath();g.arc(m.x,m.y,m.r,0,TAU);g.stroke();
g.globalAlpha=m.a*.4;g.fillStyle='#dff2fb';g.beginPath();g.arc(m.x-m.r*.3,m.y-m.r*.3,m.r*.42,0,TAU);g.fill()}
g.globalAlpha=1}
function drawFlies(g,D,t){
if(D.t<1.4)return;
const app=clamp((D.t-1.4)/.6,0,1);
for(let i=0;i<D.flies.length;i++){const f=D.flies[i];
const a=f.a+t*f.sp*2.1,rr=f.r*(.7+.3*Math.sin(t*3+f.ph));
let x=Math.cos(a)*rr,y=-f.h+Math.sin(a*1.7+f.ph)*4.5;
if(f.land&&Math.sin(t*.7+f.ph)>.72){x=Math.cos(f.ph)*4.5;y=-4+Math.sin(f.ph)*3}
g.globalAlpha=app*.9;
g.fillStyle='#1b1f26';g.beginPath();g.ellipse(x,y,1.5,1,Math.sin(a)*.5,0,TAU);g.fill();
g.globalAlpha=app*.32;g.strokeStyle='#cfe4ef';g.lineWidth=.5;
g.beginPath();g.moveTo(x-1.4,y-.9);g.lineTo(x-2.9,y-2.1);g.moveTo(x+1.4,y-.9);g.lineTo(x+2.9,y-2.1);g.stroke();
g.globalAlpha=app*.16;g.strokeStyle='#9fd8e8';g.lineWidth=.4;
g.beginPath();g.arc(x,y,3.4+Math.sin(t*9+i)*.7,0,TAU);g.stroke()}
g.globalAlpha=1}
function drawDead(g,p,o,f,S){
const D=p.dead,L=p.look||(p.look=defaults()),t=o.t;
const bareTop=L.top.s==='none',T=bareTop?{sl:'none'}:(P.top[L.top.s]||P.top.tee);
if(D.water){
drawMotes(g,D);
if(D.phase==='act'){
const u=clamp(D.t/D.dur,0,1),sink=Math.pow(u,1.55)*23;
g.save();g.beginPath();g.rect(-32,-70,64,75.6);g.clip();
g.save();g.translate(0,10.5+sink);g.scale(f*S,S);
drawFigure(g,p,{t,icon:o.icon,grabbed:true},true);
g.restore();g.restore();
const fl=1-u*.55;
for(const s of[-1,1]){
const w=t*(11+s*2.3)+(s>0?D.armA:D.armB);
const hx=s*(6.5+Math.sin(w)*5.2),hy=-6-Math.abs(Math.cos(w*.8))*11+u*7;
const ex=s*7.2,ey=1.5+sink*.25;
g.globalAlpha=clamp(fl,0,1);
g.lineCap='round';g.strokeStyle=L.skin;g.lineWidth=3.2;g.beginPath();g.moveTo(ex,ey);g.lineTo((ex+hx)/2+s*2.4,(ey+hy)/2);g.lineTo(hx,hy);g.stroke();
if(T.sl!=='none'){g.strokeStyle=L.top.c;g.lineWidth=4;
g.beginPath();g.moveTo(ex,ey);g.lineTo(ex+(hx-ex)*(T.sl==='long'?.72:.45),ey+(hy-ey)*(T.sl==='long'?.72:.45));g.stroke()}
g.fillStyle=L.gloves.s!=='none'?(styleOf('gloves',L.gloves.s)==='divergloves'?'#16323f':L.gloves.c):L.skin;
g.beginPath();g.arc(hx,hy,2.3,0,TAU);g.fill();
g.globalAlpha=clamp(fl,0,1)*.5;g.strokeStyle='#eaf6ff';g.lineWidth=1.1;
g.beginPath();g.ellipse(hx,hy+2,4.5+Math.sin(w*2)*1.2,1.7,0,0,TAU);g.stroke();
g.globalAlpha=1}
g.globalAlpha=.34;g.fillStyle='#1e78a0';g.beginPath();g.ellipse(0,5.6,12+Math.sin(t*6)*1.4,3.1,0,0,TAU);g.fill();g.globalAlpha=1;
}else{
g.globalAlpha=.3*(1-clamp(D.t/D.after,0,1));g.fillStyle='#1e78a0';
g.beginPath();g.ellipse(0,5.6,12+Math.sin(t*5)*1.6,3,0,0,TAU);g.fill();g.globalAlpha=1}
return}
const fall=clamp(D.t/.85,0,1),e=1-Math.pow(1-fall,3),bounce=Math.sin(fall*Math.PI)*.16;
const diss=D.phase==='after'?clamp(D.t/D.after,0,1):0;
g.save();
g.globalAlpha=1-diss;
g.translate(0,3.5+e*8-diss*3);
g.rotate((D.rot+bounce)*e);
g.scale(f*S*(1+diss*.12),S*(1-diss*.1));
const twitch=D.phase==='act'&&D.t>1.1?Math.sin(t*2.2+D.ps)*.06:0;
const savePh=p.ph;
p.ph=D.legA*2.4+twitch*3;
legs(g,L,p,false);
torso(g,L,T);
const la=[-11.5-Math.sin(D.armA)*3,-2.5+Math.cos(D.armA)*5.5];
const ra=[12.5+Math.cos(D.armB)*3.5,-6.5+Math.sin(D.armB)*6.5];
limb(g,L,-7,-7.4,la[0],la[1]+twitch*4,T);
head(g,L,p,{t,icon:o.icon,ko:true});
limb(g,L,7,-7.4,ra[0],ra[1]-twitch*4,T);
p.ph=savePh;
g.restore();
g.globalAlpha=1;
if(D.phase==='act')drawFlies(g,D,t);
if(diss>0){g.globalAlpha=(1-diss)*.5;g.fillStyle='#ffd9a8';
for(let i=0;i<8;i++){const a=i/8*TAU+t;g.beginPath();g.arc(Math.cos(a)*(10+diss*22),-6+Math.sin(a)*(8+diss*18),1.6*(1-diss),0,TAU);g.fill()}
g.globalAlpha=1}}

function bodyFrame(p,t){
const f=p.f<0?-1:1,S=1.1,swim=!!p.sw,mv=(p.sp||0)>10;
return{f,S,swim,mv,bob:bobOf(p,swim,t),tg:armTargets(p,mv,swim,{t:t||0})}}
function handWorld(p,side,t){
const B=bodyFrame(p,t),sx0=side==='off'?-7:7,tgt=side==='off'?B.tg.f:B.tg.m;
const r=ik(sx0,-7.4,tgt[0],tgt[1],5.4,5.2,side==='off'?1:-1);
return{x:p.x+r.hx*B.f*B.S,y:p.y+(r.hy+B.bob+(B.swim?10.5:0))*B.S}}
function spearTip(p,t){
const B=bodyFrame(p,t),r=ik(7,-7.4,B.tg.m[0],B.tg.m[1],5.4,5.2,-1),a=B.tg.mAng;
return{x:p.x+B.f*B.S*(r.hx+Math.cos(a)*SPEAR_LEN),
y:p.y+B.S*(B.bob+r.hy+Math.sin(a)*SPEAR_LEN+(B.swim?10.5:0))}}

/* --------- полоски над головой --------- */
function headBars(p){
const out=[];
if(p.dead||p.eaten)return out;
const self=(typeof ME!=='undefined'&&p===ME);
const hp=clamp(p.hp==null?100:p.hp,0,100);
if(self){
const cold=clamp(p.cold||0,0,100);
if(cold>.5)out.push({v:clamp(1-cold/100,0,1),k:'cold'});
}
if(hp<99.5)out.push({v:hp/100,k:'hp'});
return out}
function drawBars(g,bars,nameY){
const BW=26,BH=4;
for(let i=0;i<bars.length;i++){
const b=bars[i],y=nameY+5+i*6;
g.fillStyle='rgba(4,18,30,.62)';
g.beginPath();g.roundRect(-BW/2-1.5,y-1.5,BW+3,BH+3,3.5);g.fill();
g.fillStyle='rgba(255,255,255,.16)';
g.beginPath();g.roundRect(-BW/2,y,BW,BH,2);g.fill();
if(b.v>0){
g.fillStyle=b.k==='hp'
?(b.v>.5?'#ff7a63':(b.v>.25?'#e8b13a':'#e8483c'))
:(b.v>.5?'#4aa8e8':(b.v>.25?'#e8b13a':'#e84a4a'));
g.beginPath();g.roundRect(-BW/2,y,Math.max(2.5,BW*b.v),BH,2);g.fill();
g.fillStyle='rgba(255,255,255,.3)';
g.beginPath();g.roundRect(-BW/2,y,Math.max(2.5,BW*b.v),1.3,1);g.fill();
}
}
}

/* --------- мокрая одежда: темнее и с каплями --------- */
const darkHex=hex=>'#'+[1,3,5].map(i=>(parseInt(hex.slice(i,i+2),16)*.66|0).toString(16).padStart(2,'0')).join('');
const isWet=(L,s)=>L[s].s!=='none'&&L[s].wet>WET_MIN;
function wetLook(L){
let o=null;
for(const s of WEAR_SLOTS){if(!isWet(L,s))continue;
o=o||Object.assign({},L);
o[s]=Object.assign({},L[s],{c:darkHex(L[s].c)});if(L[s].c2)o[s].c2=darkHex(L[s].c2)}
return o||L}
/* --------- главный вывод: тело на палубе едет вместе с ней --------- */
function deckOf(p,o){
if(o.deck===false)return null;
const R=(typeof window!=='undefined')?window.Raft:null;
if(!R||typeof R.applyDeck!=='function'||typeof R.deckMap!=='function')return null;
if(typeof raftAt!=='function'||p.sw)return null;
if(!raftAt(p.x,p.y))return null;
return R;
}
function draw(g,p,o){
if(!p.hold)p.hold={main:null,off:'hook'};if(p.ph==null)p.ph=0;if(p.sp==null)p.sp=0;
const t=o.t||0;o.t=t;trailTick(p,t);
const f=p.f<0?-1:1,S=1.1;
const asm=p.assemble>0?1-clamp(p.assemble/.9,0,1):1;
const R=deckOf(p,o);
const dm=R?R.deckMap(p.x,p.y):{x:o.x,y:o.y};

/* след и вспышка сборки — в мировой воде, без крена */
g.save();g.translate(o.x,o.y);
if(asm<1){
g.save();g.globalAlpha=(1-asm)*.55;g.strokeStyle='#ffd28a';g.lineWidth=2;
g.beginPath();g.arc(0,-6,26*(1-asm)+8,0,TAU);g.stroke();g.restore()}
g.restore();

/* тело и предмет в руках — в системе палубы */
g.save();
if(R)R.applyDeck(g);
g.translate(o.x,o.y);
if(asm<1){g.globalAlpha=asm;const sc=.55+asm*.45;g.scale(sc,sc)}
const dryLook=p.look||(p.look=defaults());
p.look=wetLook(dryLook);
if(p.dead)drawDead(g,p,o,f,S);
else if(p.sw){
g.save();g.scale(f*S,S);g.translate(0,10.5);g.beginPath();g.rect(-26,-42,52,40.5);g.clip();drawFigure(g,p,o,true);g.restore();
g.fillStyle='rgba(30,120,160,.30)';g.beginPath();g.ellipse(0,5.6,10.5,2.8,0,0,TAU);g.fill();
g.save();g.scale(f*S,S);g.translate(0,10.5);drawHeld(g,p,o,true);g.restore();
}else{
g.save();g.scale(f*S,S);drawFigure(g,p,o,false);drawHeld(g,p,o,false);g.restore()}
p.look=dryLook;
g.restore();

/* полоски и имя — горизонтально, в отображённой точке */
g.save();
const anchorY = p.sw ? (o.y + 10.5 * S) : o.y;
g.translate(o.x, anchorY);
if (asm < 1) g.globalAlpha = asm;
const bars = headBars(p);
const nameY = (p.sw ? -35 : -35) - bars.length * 6;
if (bars.length) drawBars(g, bars, nameY);
if (o.names && o.name) {
  g.font = '600 11px system-ui,sans-serif'; g.textAlign = 'center';
  g.fillStyle = 'rgba(0,20,40,.6)'; g.fillText(o.name, 1, nameY + 1);
  g.fillStyle = p.dead ? '#ffb3a6' : '#fff'; g.fillText(o.name, 0, nameY);
}
g.restore();
g.globalAlpha = 1;
}
function preview(canvas,look,opt){opt=opt||{};const g=canvas.getContext('2d'),s=opt.scale||8,p=create({f:opt.f||1,sw:!!opt.sw,hold:opt.hold||{main:null,off:'hook'},ph:opt.ph||0,sp:opt.walk?20:0});
p.look=sanitize(look);g.save();g.clearRect(0,0,canvas.width,canvas.height);g.translate(canvas.width/2,canvas.height*.62);g.scale(s,s);
draw(g,p,{x:0,y:0,t:opt.t||0,names:false,deck:false});g.restore()}

window.RaftPlayer={SKINS,HAIR_COLORS,CLOTH_COLORS,SLOTS,PARTS:P,HELD:H,DIVER,SPEAR_LEN,
registerPart:(slot,id,n,o)=>{if(P[slot])add(slot,id,n,o)},registerHeld:(id,def)=>{H[id]=def},
defaults,sanitize,pack,unpack,randomLook,create,setLook,hold,hurt,act,setGrabbed,
isBarefoot,hasFins,diverCount,fullDiver,outfit,dry,WET_MIN,wetOf,rememberWet,wetStep,handWorld,spearTip,update,animate,netOut,netIn,draw,drawTrail,preview,
beginDeath,startDeathRemote,tickDeath,isDead:p=>!!p.dead};
})();