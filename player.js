/* ============================================================
   RIF — ИГРОК: внешность, анимация, предметы в руках, поведение.
   window.RaftPlayer
   ─ Внешность: look = {skin, eyes, hair|beard|mustache|hat|top|bottom|shoes|gloves|acc}
   ─ Снятая одежда: top=none → голый торс, bottom=none → плавки,
     shoes=none → босые ступни (шаги по плоту become мягкими шлепками).
   ─ Ходьба: фаза ног от дистанции, событие foot в момент постановки стопы.
   ─ Вода: пенный след по траектории, сносится течением. Без теней.
   ─ Лицо: без рта; ужас при захвате кальмаром, усталость при HP<50%.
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
const HY=-14.6;
const none=(s,n)=>add(s,'none',n||'Нет');
const TRUNK='#2f6f8f';
let CUR_DRIFT=0;
const STRIDE_RAFT=22,STRIDE_ISLE=25,PH_CAP=100;

/* ---------------- причёски ---------------- */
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

/* ---------------- борода и усы ---------------- */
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

/* ---------------- головные уборы ---------------- */
none('hat','Без головного убора');
add('hat','cap','Бейсболка',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-6.9,HY-2);g.bezierCurveTo(-8,HY-11,8,HY-11,6.9,HY-2);g.quadraticCurveTo(0,HY-3.8,-6.9,HY-2);g.fill();
 g.fillStyle=shade(c,-.25);g.beginPath();g.moveTo(1,HY-3.2);g.quadraticCurveTo(10,HY-4.6,12,HY-2);g.quadraticCurveTo(8,HY-1,1,HY-2.2);g.fill();
 g.fillStyle='rgba(255,255,255,.35)';g.beginPath();g.arc(0,HY-8.6,.9,0,TAU);g.fill()}});
add('hat','beanie','Шапка',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-6.9,HY-2.6);g.bezierCurveTo(-8,HY-11.6,8,HY-11.6,6.9,HY-2.6);g.closePath();g.fill();
 g.fillStyle=shade(c,-.22);g.beginPath();g.roundRect(-7.2,HY-4.4,14.4,3.4,1.4);g.fill();g.fillStyle=shade(c,.3);g.beginPath();g.arc(0,HY-10.8,1.9,0,TAU);g.fill()}});
add('hat','straw','Соломенная',{draw(g,c){g.fillStyle=shade(c,-.1);g.beginPath();g.ellipse(0,HY-3.8,11.6,2.9,0,0,TAU);g.fill();
 g.fillStyle=c;g.beginPath();g.moveTo(-5.6,HY-4.2);g.bezierCurveTo(-6.4,HY-11.4,6.4,HY-11.4,5.6,HY-4.2);g.closePath();g.fill();
 g.fillStyle='#8a2f22';g.fillRect(-5.8,HY-6.2,11.6,1.7);g.strokeStyle='rgba(90,60,20,.4)';g.lineWidth=.6;for(let i=-9;i<=9;i+=3){g.beginPath();g.moveTo(i,HY-3.4);g.lineTo(i*.9,HY-4.8);g.stroke()}}});
add('hat','bandana','Бандана',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-6.8,HY-3.4);g.bezierCurveTo(-8,HY-9.6,8,HY-9.6,6.8,HY-3.4);g.lineTo(6.6,HY-1.4);g.quadraticCurveTo(0,HY-3.6,-6.6,HY-1.4);g.closePath();g.fill();
 g.beginPath();g.moveTo(-6.4,HY-2.6);g.lineTo(-11.2,HY-.6);g.lineTo(-9.6,HY-4.6);g.closePath();g.fill();g.fillStyle='rgba(255,255,255,.55)';for(const x of[-3,0,3])g.fillRect(x,HY-6,1,1)}});
add('hat','pirate','Треуголка',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-11.6,HY-3);g.quadraticCurveTo(-8,HY-12.6,0,HY-9.4);g.quadraticCurveTo(8,HY-12.6,11.6,HY-3);g.quadraticCurveTo(0,HY-1.6,-11.6,HY-3);g.fill();
 g.strokeStyle='#c9a23c';g.lineWidth=1;g.beginPath();g.moveTo(-11.2,HY-3.1);g.quadraticCurveTo(0,HY-1.7,11.2,HY-3.1);g.stroke();g.fillStyle='#e9e6df';g.beginPath();g.arc(0,HY-6,1.6,0,TAU);g.fill();g.fillStyle=c;g.fillRect(-.5,HY-5.4,1,2)}});
add('hat','captain','Капитанская',{draw(g,c){g.fillStyle=c;g.beginPath();g.moveTo(-7.4,HY-2.6);g.bezierCurveTo(-8,HY-11,8,HY-11,7.4,HY-2.6);g.quadraticCurveTo(0,HY-4.4,-7.4,HY-2.6);g.fill();
 g.fillStyle='#22303c';g.fillRect(-7.6,HY-4.4,15.2,2);g.fillStyle='#22303c';g.beginPath();g.moveTo(-6,HY-2.6);g.quadraticCurveTo(0,HY-.4,9.6,HY-2.2);g.quadraticCurveTo(0,HY-2.4,-6,HY-2.6);g.fill();
 g.fillStyle='#c9a23c';g.beginPath();g.arc(0,HY-3.4,1.2,0,TAU);g.fill()}});

/* ---------------- одежда: верх ---------------- */
none('top','Без верха');
add('top','tee','Футболка',{sl:'short'});
add('top','long','Лонгслив',{sl:'long',deco(g,c,c2){g.fillStyle=c2;g.globalAlpha=.55;g.fillRect(-6.7,-3.4,13.4,1.2);g.fillRect(-6.7,-.2,13.4,1.2);g.globalAlpha=1}});
add('top','tank','Майка',{sl:'none'});
add('top','hoodie','Худи',{sl:'long',deco(g,c,c2){g.fillStyle=c2;g.beginPath();g.ellipse(0,-9.4,4.9,2.4,0,0,TAU);g.fill();g.beginPath();g.roundRect(-3.9,-2,7.8,4.2,1.4);g.fill();
 g.strokeStyle='#e9e6df';g.lineWidth=.8;g.beginPath();g.moveTo(-1.6,-8.2);g.lineTo(-1.6,-4.6);g.moveTo(1.6,-8.2);g.lineTo(1.6,-4.6);g.stroke()}});
add('top','vest','Жилет',{sl:'short',pre(g,c,c2){g.fillStyle=c2;g.beginPath();g.roundRect(-6.7,-9.3,13.4,13,3.2);g.fill()},
 deco(g,c,c2){g.fillStyle=c;g.beginPath();g.roundRect(-6.7,-9.3,4.6,13,[3,0,0,3]);g.roundRect(2.1,-9.3,4.6,13,[0,3,3,0]);g.fill();g.fillStyle='#c9a23c';g.fillRect(-4.6,-5,1,1);g.fillRect(3.6,-5,1,1)}});

/* ---------------- низ и обувь ---------------- */
none('bottom','Без штанов');
add('bottom','pants','Штаны',{cut:1});
add('bottom','shorts','Шорты',{cut:.42});
add('bottom','rolled','Закатанные',{cut:.72,cuff:1});
none('shoes','Босиком');
add('shoes','boots','Сапоги',{});
add('shoes','sneakers','Ботинки',{});
add('shoes','sandals','Сандалии',{});
add('shoes','barefoot','Босиком',{});
none('gloves','Без перчаток');
add('gloves','work','Рабочие',{});
add('gloves','fingerless','Без пальцев',{});
add('gloves','mittens','Варежки',{});
none('acc','Без аксессуара');
add('acc','glasses','Очки',{draw(g,c){g.strokeStyle=c;g.lineWidth=.9;g.beginPath();g.arc(-2.6,HY-.3,2.3,0,TAU);g.moveTo(5.2,HY-.3);g.arc(2.6,HY-.3,2.6,0,TAU);g.moveTo(-.3,HY-.6);g.lineTo(.3,HY-.6);g.moveTo(-4.9,HY-.5);g.lineTo(-6.4,HY-1.2);g.stroke();g.fillStyle='rgba(190,230,250,.25)';g.beginPath();g.arc(-2.6,HY-.3,2.2,0,TAU);g.arc(2.6,HY-.3,2.2,0,TAU);g.fill()}});
add('acc','sunglasses','Тёмные очки',{draw(g,c){g.fillStyle='#14181c';g.beginPath();g.roundRect(-5.2,HY-1.6,4.6,3,1.2);g.roundRect(.6,HY-1.6,4.6,3,1.2);g.fill();g.strokeStyle='#14181c';g.lineWidth=.9;g.beginPath();g.moveTo(-.6,HY-.4);g.lineTo(.6,HY-.4);g.moveTo(-5.2,HY-.6);g.lineTo(-6.6,HY-1.2);g.stroke();g.fillStyle='rgba(255,255,255,.4)';g.fillRect(-4.4,HY-1.2,1.2,.7)}});
add('acc','eyepatch','Повязка',{draw(g,c){g.strokeStyle='#14181c';g.lineWidth=.8;g.beginPath();g.moveTo(-6.4,HY-4.6);g.lineTo(5.6,HY+3.4);g.stroke();g.fillStyle='#14181c';g.beginPath();g.ellipse(2.6,HY-.2,2.5,2.2,0,0,TAU);g.fill()}});

/* ---------------- предметы в руках ---------------- */
H.spear={n:'Копьё',rest:-1.12,off:.0,draw(g){
 g.lineCap='round';g.strokeStyle='#8a6a3a';g.lineWidth=2.1;g.beginPath();g.moveTo(-8,0);g.lineTo(26,0);g.stroke();
 g.strokeStyle='#5a3d1f';g.lineWidth=2.4;g.beginPath();g.moveTo(-1,0);g.lineTo(3,0);g.moveTo(5,0);g.lineTo(7.4,0);g.stroke();
 g.strokeStyle='#b8a36a';g.lineWidth=2.6;g.beginPath();g.moveTo(23,0);g.lineTo(26,0);g.stroke();
 g.fillStyle='#cfd8de';g.beginPath();g.moveTo(25,0);g.lineTo(28.4,-3.4);g.lineTo(36,0);g.lineTo(28.4,3.4);g.closePath();g.fill();
 g.strokeStyle='rgba(30,40,48,.6)';g.lineWidth=.7;g.stroke();g.strokeStyle='rgba(255,255,255,.7)';g.beginPath();g.moveTo(27,0);g.lineTo(34,0);g.stroke();
 g.fillStyle='#c0392b';g.beginPath();g.moveTo(-8,0);g.quadraticCurveTo(-11,3,-13,1.6);g.quadraticCurveTo(-11,.6,-8,0);g.fill()}};
H.hook={n:'Крюк',rest:-.75,draw(g,o){
 g.lineCap='round';g.strokeStyle='#7a5a30';g.lineWidth=2;g.beginPath();g.moveTo(-5,0);g.lineTo(19,0);g.stroke();
 g.strokeStyle='#4a5359';g.lineWidth=1.7;g.beginPath();g.moveTo(19,0);g.quadraticCurveTo(25,-.4,24,5);g.quadraticCurveTo(23.4,7.6,20.4,7);g.stroke();
 g.strokeStyle='#d8c69a';g.lineWidth=1.1;g.beginPath();g.moveTo(1,0);g.quadraticCurveTo(7,9+Math.sin((o&&o.t||0)*3)*.8,16,2.2);g.stroke()}};
H.icon={n:'Предмет',rest:-.3,draw(g,o){if(o&&o.icon&&o.item){g.save();g.translate(5,-1);o.icon(g,o.item,6);g.restore()}}};
const heldDef=id=>H[id]||(typeof id==='string'&&/^item:[a-z]{2,12}$/.test(id)?H.icon:null);

/* ---------------- палитра и (де)сериализация ---------------- */
function defaults(){return{skin:SKINS[1],eyes:'#2b3138',
 hair:{s:'short',c:'#4b3320'},beard:{s:'none',c:'#4b3320'},mustache:{s:'none',c:'#4b3320'},hat:{s:'none',c:'#c9a45a'},
 top:{s:'tee',c:'#d9772b',c2:'#f0b36a'},bottom:{s:'pants',c:'#3b4a63'},shoes:{s:'boots',c:'#4a3524'},gloves:{s:'none',c:'#8a6a3a'},acc:{s:'none',c:'#222222'}}}
const col=(v,d)=>HEX.test(v)?v:d;
function sanitize(src){const d=defaults(),o=defaults();if(!src||typeof src!=='object')return o;
 o.skin=col(src.skin,d.skin);o.eyes=col(src.eyes,d.eyes);
 for(const s of SLOTS){const v=src[s];if(!v)continue;o[s]={s:P[s][v.s]?v.s:d[s].s,c:col(v.c,d[s].c)};const c2=col(v.c2,null);if(c2)o[s].c2=c2}
 return o}
const pack=L=>[L.skin,L.eyes].concat(SLOTS.map(s=>L[s].s+':'+L[s].c+(L[s].c2?':'+L[s].c2:''))).join('|').replace(/#/g,'');
function unpack(str){if(typeof str!=='string'||str.length>400)return null;const a=str.split('|');if(a.length<2+SLOTS.length)return null;
 const o={skin:'#'+a[0],eyes:'#'+a[1]};SLOTS.forEach((s,i)=>{const v=a[2+i].split(':');o[s]={s:v[0],c:'#'+v[1]};if(v[2])o[s].c2='#'+v[2]});return sanitize(o)}
function randomLook(seed){let x=(seed||Math.random()*1e9)|0;const r=()=>(x=(x*1664525+1013904223)>>>0)/4294967296,pk=a=>a[r()*a.length|0],ids=s=>Object.keys(P[s]);
 const L=defaults();L.skin=pk(SKINS);const hc=pk(HAIR_COLORS);
 for(const s of['hair','beard','mustache','hat','top','bottom','shoes','gloves','acc']){L[s].s=pk(ids(s));L[s].c=['hair','beard','mustache'].includes(s)?hc:pk(CLOTH_COLORS)}
 if(r()<.5)L.beard.s='none';if(r()<.6)L.mustache.s='none';if(r()<.55)L.hat.s='none';if(r()<.7)L.gloves.s='none';if(r()<.7)L.acc.s='none';
 L.top.c2=shade2(L.top.c);return sanitize(L)}
function shade2(h){const n=parseInt(h.slice(1),16),f=v=>Math.max(0,Math.min(255,v|0)).toString(16).padStart(2,'0');return '#'+f((n>>16&255)*.72)+f((n>>8&255)*.72)+f((n&255)*.72)}
const LK='raft_look_v1';
function loadLook(){try{return unpack(localStorage.getItem(LK))||defaults()}catch(e){return defaults()}}
function saveLook(L){try{localStorage.setItem(LK,pack(L))}catch(e){}}

/* ---------------- создание и внешность ---------------- */
function create(base,isMe){
 const p=Object.assign({id:'me',name:'Игрок',x:0,y:0,vx:0,vy:0,hp:100,air:15,sw:false,f:1,col:'#d9772b',
  ph:0,sp:0,lostT:0,act:null,hurtT:0,hold:{main:null,off:null},_apT:0,grabbed:false,trail:[]},base||{});
 p.look=isMe?loadLook():defaults();p.col=p.look.top.s==='none'?p.look.skin:p.look.top.c;return p}
function setLook(p,patch,persist){const L=p.look;
 for(const k in patch){const v=patch[k];if(k==='skin'||k==='eyes'){if(HEX.test(v))L[k]=v}else if(L[k]&&v){Object.assign(L[k],v)}}
 p.look=sanitize(L);p.col=p.look.top.s==='none'?p.look.skin:p.look.top.c;p._apT=0;if(persist!==false)saveLook(p.look);return p.look}
function hold(p,h){p.hold={main:h.main||null,off:h.off||null}}
function hurt(p){p.hurtT=.55}
function act(p,kind,ang){if(Math.abs(Math.cos(ang))>.18)p.f=Math.cos(ang)>0?1:-1;p.act={kind,t:0,dur:kind==='throw'?.4:.42,ang}}
function setGrabbed(p,grabbed){p.grabbed=grabbed}
const isBarefoot=p=>{const s=p&&p.look&&p.look.shoes?p.look.shoes.s:'none';return s==='none'||s==='barefoot'};

/* ---------------- поведение ---------------- */
function animate(p,dt,drivePhase){
 const sp=p.tx!=null?Math.hypot(p.tx-p.x,p.ty-p.y)*14:Math.hypot(p.vx,p.vy);
 p.sp=sp;
 if(drivePhase){
  if(p.sw)p.ph+=dt*(sp>10?7:2.2);
  else p.ph+=(Math.min(sp,PH_CAP)/24)*Math.PI*dt;
 }
 if(p.hurtT>0)p.hurtT-=dt;
 if(p.act){p.act.t+=dt;if(p.act.t>=p.act.dur)p.act=null}}
function update(p,dt,env){
 const k=env.keys(),j=env.joy(),pt=env.ptr(),v=env.view(),cam=env.cam;
 CUR_DRIFT=typeof env.raftSpeed==='function'?env.raftSpeed():0;
 let dx=(k.KeyD||k.ArrowRight?1:0)-(k.KeyA||k.ArrowLeft?1:0),dy=(k.KeyS||k.ArrowDown?1:0)-(k.KeyW||k.ArrowUp?1:0);
 if(j){dx=j.vx;dy=j.vy}
 else if(pt){const vx=(pt.x-v.W/2)/v.ZOOM-(p.x-cam.x),vy=(pt.y-v.H/2)/v.ZOOM-(p.y-cam.y),d=Math.hypot(vx,vy);if(d>24){dx=vx/d;dy=vy/d}}
 const onRaft=env.raftAt(p.x,p.y),isl=env.islandAt(p.x,p.y),sw=!onRaft&&!isl;
 if(sw!==p.sw){p.sw=sw;if(sw)env.splash(p.x,p.y)}
 const sp=sw?85*env.swimMul():125,l=Math.hypot(dx,dy),mag=Math.min(1,l),moving=l>.08,a=Math.min(1,dt*(sw?3:10));
 if(dx>.2)p.f=1;else if(dx<-.2)p.f=-1;
 const inv=moving?1/l:0;
 p.vx+=((moving?dx*inv*sp*mag:0)-p.vx)*a;p.vy+=((moving?dy*inv*sp*mag:0)-p.vy)*a;
 p.x+=p.vx*dt;p.y+=p.vy*dt;
 if(!onRaft)p.x-=CUR_DRIFT*dt;
 const mx=env.airMax();
 if(sw){p.air=Math.max(0,p.air-dt);if(p.air<=0)p.hp-=6*dt}
 else{p.air=Math.min(mx,p.air+dt*5);if(p.air>=mx*.5)p.hp=Math.min(100,p.hp+4*dt)}
 const dR=Math.hypot(p.x,p.y);
 if(sw&&dR>env.LOST_WARN){
  p.lostT-=dt;
  if(dR>env.LOST_HURT){p.hp-=9*dt;env.setAlert('🌊 Ты теряешь плот! Плыви к стрелке')}
  else if(p.lostT<=0){env.setAlert('🛶 Плот уплывает — догоняй!');p.lostT=2.4}
 }else if(dR<env.LOST_WARN*.8)env.setAlert('');
 if(p.hp<=0){p.hp=50;p.air=mx;p.x=p.y=p.vx=p.vy=0;if(p.trail)p.trail.length=0;env.setAlert('');env.toast('Вы потеряли сознание и очнулись на плоту');env.sfx('no')}
 const spdNow=Math.hypot(p.vx,p.vy);
 let foot=0;
 if(sw){p.ph+=dt*(spdNow>10?7:2.2)}
 else if(moving&&spdNow>6){
  const stride=onRaft?STRIDE_RAFT:STRIDE_ISLE,prev=p.ph;
  p.ph+=(Math.min(spdNow,PH_CAP)/stride)*Math.PI*dt;
  for(const off of[0,Math.PI]){
   const A=(prev+off-Math.PI/2)/(TAU),B=(p.ph+off-Math.PI/2)/(TAU);
   if(Math.floor(B)>Math.floor(A))foot=off===0?1:-1;
  }
 }
 animate(p,dt,false);
 return {onRaft, isl, sw, spd: spdNow, mv: moving, foot, bare:isBarefoot(p)};
}

/* ---------------- сеть ---------------- */
function netOut(p){const o={h:(p.hold.main||'')+','+(p.hold.off||'')},n=Date.now();if(!p._apT||n-p._apT>2500){p._apT=n;o.ap=pack(p.look)}return o}
function netIn(q,d){
 if(typeof d.ap==='string'){const L=unpack(d.ap);if(L){q.look=L;q.col=L.top.s==='none'?L.skin:L.top.c}}
 if(!q.look){q.look=defaults();q.look.top.c=HEX.test(d.c)?d.c:'#3b82c4';q.col=q.look.top.c}
 if(typeof d.h==='string'){const a=d.h.split(',');q.hold={main:heldDef(a[0])?a[0]:null,off:heldDef(a[1])?a[1]:null}}
 if(!q.hold)q.hold={main:null,off:null};
 if(q.ph==null){q.ph=0;q.sp=0;q.hurtT=0}
 if(!q.trail)q.trail=[];
}

/* ---------------- пенный след ---------------- */
function trailTick(p,t){
 if(p._tt==null){p._tt=t;p._px=p.x;p._py=p.y}
 let dt=t-p._tt;p._tt=t;
 if(!(dt>0)||dt>.5)dt=.016;
 if(!p.trail)p.trail=[];
 const dx=p.x-(p._px==null?p.x:p._px),dy=p.y-(p._py==null?p.y:p._py);
 p._px=p.x;p._py=p.y;
 for(let i=p.trail.length-1;i>=0;i--){
  const q=p.trail[i];
  q.x-=(CUR_DRIFT+q.slip)*dt;q.y+=q.vdy*dt;q.a-=dt*.5;q.r+=dt*5;
  if(q.a<=0)p.trail.splice(i,1);
 }
 if(p.sw){
  p._td=(p._td||0)+Math.hypot(dx,dy);
  while(p._td>6){p._td-=6;
   p.trail.push({x:p.x,y:p.y,a:.85,r:2+Math.random()*1.4,s:Math.random()*TAU,slip:1.5+Math.random()*3,vdy:(Math.random()-.5)*2.5})}
 }
 if(p.trail.length>70)p.trail.splice(0,p.trail.length-70);
}
function drawTrail(g,p){
 if(!p.trail||!p.trail.length)return;
 g.save();
 for(const q of p.trail){
  const dx=q.x-p.x,dy=q.y-p.y,a=Math.max(0,q.a);
  g.globalAlpha=a*.38;g.fillStyle='#eaf6ff';
  g.beginPath();g.ellipse(dx,dy+4.5,q.r*1.5,q.r*.62,0,0,TAU);g.fill();
  g.globalAlpha=a*.55;g.fillStyle='#ffffff';
  g.beginPath();g.arc(dx+Math.cos(q.s)*q.r*.5,dy+4+Math.sin(q.s)*q.r*.22,q.r*.42,0,TAU);g.fill();
 }
 g.globalAlpha=1;g.restore();
}

/* ---------------- отрисовка ---------------- */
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
 const gl=L.gloves;if(gl.s!=='none'){g.fillStyle=gl.c;g.beginPath();g.arc(r.hx,r.hy,gl.s==='mittens'?2.6:2.3,0,TAU);g.fill();
  g.strokeStyle=shade(gl.c,-.3);g.lineWidth=1.1;g.beginPath();g.arc(r.hx,r.hy,gl.s==='mittens'?2.6:2.3,0,TAU);g.stroke();
  if(gl.s==='fingerless'){g.fillStyle=skin;g.beginPath();g.arc(r.hx+Math.cos(Math.atan2(r.hy-r.ey,r.hx-r.ex))*1.8,r.hy+Math.sin(Math.atan2(r.hy-r.ey,r.hx-r.ex))*1.8,1.1,0,TAU);g.fill()}}
 return r}
function legs(g,L,p,mv){
 const bareBottom=L.bottom.s==='none';
 const B=bareBottom?{cut:0,cuff:0}:(P.bottom[L.bottom.s]||P.bottom.pants),SH=L.shoes.s;
 for(const s of[-1,1]){
  const w=p.ph+(s>0?0:Math.PI),sw_=Math.sin(w),cw=Math.cos(w);
  const th=mv?sw_*.7:0,lift=mv?Math.pow(Math.max(0,cw),.85)*2.4:0;
  const hx=s*2.9,hy=3.3,len=7.4;
  const fx=hx+Math.sin(th)*len,fy=hy+Math.cos(th)*len-lift;
  g.lineCap='round';
  g.strokeStyle=L.skin;g.lineWidth=3.4;g.beginPath();g.moveTo(hx,hy);g.lineTo(fx,fy);g.stroke();
  if(!bareBottom){
   g.strokeStyle=L.bottom.c;g.lineWidth=4.5;g.beginPath();g.moveTo(hx,hy);g.lineTo(hx+(fx-hx)*B.cut,hy+(fy-hy)*B.cut);g.stroke();
   if(B.cuff){const cx=hx+(fx-hx)*B.cut,cy=hy+(fy-hy)*B.cut;g.strokeStyle=shade(L.bottom.c,.25);g.lineWidth=4.9;g.beginPath();g.moveTo(cx,cy);g.lineTo(cx+(fx-hx)*-.07,cy+(fy-hy)*-.07);g.stroke()}
  }
  const c=L.shoes.c,tilt=th*.5-(lift>0?.3:0);
  g.save();g.translate(fx,fy);g.rotate(tilt);
  if(SH==='boots'){g.fillStyle=shade(c,-.1);g.beginPath();g.roundRect(-2.5,-3.6,5,3.4,1);g.fill();g.fillStyle=c;g.beginPath();g.roundRect(-2.9,-1.6,6.6,3.6,[1.2,2.2,1.2,1.2]);g.fill();g.fillStyle='#16110c';g.fillRect(-3,1.4,6.8,1.2)}
  else if(SH==='sneakers'){g.fillStyle=c;g.beginPath();g.roundRect(-2.8,-2.4,6.4,3.8,[1.4,2.6,1.4,1.4]);g.fill();g.fillStyle='#f4f4f0';g.fillRect(-3,1,6.8,1.5);g.fillRect(-1.6,-1.4,2.6,.8)}
  else if(SH==='sandals'){g.fillStyle=L.skin;g.beginPath();g.ellipse(.7,.4,3.2,1.8,0,0,TAU);g.fill();g.strokeStyle=c;g.lineWidth=.9;g.beginPath();g.moveTo(-2.4,1.6);g.lineTo(3,1.6);g.moveTo(-1.2,-.6);g.lineTo(1.6,1.2);g.stroke()}
  else{g.fillStyle=L.skin;g.beginPath();g.ellipse(.7,.4,3.1,1.9,0,0,TAU);g.fill();
   g.strokeStyle=shade(L.skin,-.22);g.lineWidth=.6;g.beginPath();g.moveTo(2.2,-.2);g.lineTo(3.4,.2);g.stroke()}
  g.restore();
 }}
function trunks(g){
 const c=TRUNK;
 g.fillStyle=c;
 g.beginPath();
 g.moveTo(-6.4,1.2);g.lineTo(6.4,1.2);
 g.quadraticCurveTo(6.3,5.4,3.3,6.6);
 g.quadraticCurveTo(0,4.4,-3.3,6.6);
 g.quadraticCurveTo(-6.3,5.4,-6.4,1.2);
 g.closePath();g.fill();
 g.fillStyle=shade(c,.3);g.fillRect(-6.4,1,12.8,1.5);
 g.fillStyle='rgba(255,255,255,.55)';g.fillRect(-4.9,1.35,1.5,.8);g.fillRect(3.4,1.35,1.5,.8);
 g.fillStyle='rgba(0,0,0,.14)';g.beginPath();g.moveTo(0,3.4);g.quadraticCurveTo(1.6,5,3.3,6.6);g.quadraticCurveTo(1.2,5.4,0,4.6);g.closePath();g.fill();
}
function torso(g,L,T){
 const bare=L.top.s==='none';
 g.fillStyle=L.skin;g.fillRect(-1.9,-10.6,3.8,2.8);
 if(bare){
  g.fillStyle=L.skin;g.beginPath();g.roundRect(-6.2,-9.3,12.4,13,3.4);g.fill();
  g.fillStyle='rgba(0,0,0,.07)';g.beginPath();g.roundRect(2.2,-9.3,4,13,[0,3.4,3.4,0]);g.fill();
  g.strokeStyle=shade(L.skin,-.15);g.lineWidth=.9;g.lineCap='round';
  g.beginPath();g.moveTo(-3.4,-6.1);g.quadraticCurveTo(0,-5,3.4,-6.1);g.stroke();
  g.beginPath();g.moveTo(0,-4.2);g.lineTo(0,1.1);g.stroke();
  g.fillStyle=shade(L.skin,-.22);g.beginPath();g.arc(0,1.5,.7,0,TAU);g.fill();
 }else{
  const c=L.top.c,c2=L.top.c2||shade(c,-.28);
  if(T.pre)T.pre(g,c,c2);else{g.fillStyle=c;g.beginPath();g.roundRect(-6.7,-9.3,13.4,13,3.2);g.fill()}
  g.fillStyle='rgba(0,0,0,.09)';g.beginPath();g.roundRect(2.3,-9.3,4.4,13,[0,3.2,3.2,0]);g.fill();
  if(T.sl==='none'){g.fillStyle=L.skin;g.fillRect(-6.7,-9.3,2.2,2.6);g.fillRect(4.5,-9.3,2.2,2.6)}
  T.deco&&T.deco(g,c,c2);
 }
 if(L.bottom.s==='none')trunks(g);
 else{const B=L.bottom.c;g.fillStyle=B;g.fillRect(-6.5,2,13,2);g.fillStyle='#16110c';g.fillRect(-6.5,2.1,13,.8);g.fillStyle='#c9a23c';g.fillRect(-1,1.9,2,1.3)}
}
function head(g,L,p,o){
 const hair=P.hair[L.hair.s],beard=P.beard[L.beard.s],must=P.mustache[L.mustache.s],hat=P.hat[L.hat.s],acc=P.acc[L.acc.s],hu=p.hurtT>0;
 if(hair.back)hair.back(g,L.hair.c);
 g.fillStyle=L.skin;g.beginPath();g.ellipse(0,HY,6.2,6.7,0,0,TAU);g.fill();
 g.beginPath();g.ellipse(0,HY+2.2,5.2,5,0,0,TAU);g.fill();
 g.fillStyle=shade(L.skin,-.12);g.beginPath();g.arc(-6.1,HY+.4,1.5,0,TAU);g.arc(6.1,HY+.4,1.5,0,TAU);g.fill();
 g.fillStyle='rgba(220,90,80,.16)';g.beginPath();g.arc(-3.7,HY+3,1.7,0,TAU);g.arc(3.7,HY+3,1.7,0,TAU);g.fill();
 const ey=HY+.2,blink=(o.t%4.2)<.12;
 const grabbed=!!o.grabbed,tired=p.hp<50;
 for(const s of[-1,1]){
  if(blink||hu){g.strokeStyle='#2b2118';g.lineWidth=.9;g.beginPath();g.moveTo(s*2.6-1.4,ey);g.lineTo(s*2.6+1.4,ey+(hu?-.5*s:0));g.stroke()}
  else if(grabbed){
   g.fillStyle='#fff';g.beginPath();g.ellipse(s*2.6+.5,ey,2.2,2.4,0,0,TAU);g.fill();
   g.fillStyle=L.eyes;g.beginPath();g.arc(s*2.6+1,ey+.2,.6,0,TAU);g.fill();
   g.fillStyle='#0b0d10';g.beginPath();g.arc(s*2.6+1.1,ey+.2,.3,0,TAU);g.fill();
   g.fillStyle='rgba(255,255,255,.95)';g.fillRect(s*2.6+.55,ey-.8,.8,.8);
   g.strokeStyle=L.hair.s==='none'?shade(L.skin,-.45):L.hair.c;g.lineWidth=1.1;g.lineCap='round';
   g.beginPath();g.moveTo(s*1.2+.4,ey-4.5);g.lineTo(s*4+.4,ey-5);g.stroke();
  }else if(tired){
   g.fillStyle='#fff';g.beginPath();g.ellipse(s*2.6+.5,ey+.3,1.55,1.2,0,0,TAU);g.fill();
   g.fillStyle=L.eyes;g.beginPath();g.arc(s*2.6+1,ey+.5,.8,0,TAU);g.fill();
   g.fillStyle='#0b0d10';g.beginPath();g.arc(s*2.6+1.1,ey+.5,.4,0,TAU);g.fill();
   g.fillStyle=L.skin;g.beginPath();g.ellipse(s*2.6+.5,ey-.2,1.8,1.2,0,0,TAU);g.fill();
   g.strokeStyle=L.hair.s==='none'?shade(L.skin,-.45):L.hair.c;g.lineWidth=.9;g.lineCap='round';
   g.beginPath();g.moveTo(s*1.2+.4,ey-2.5);g.lineTo(s*4+.4,ey-3);g.stroke();
  }else{
   g.fillStyle='#fff';g.beginPath();g.ellipse(s*2.6+.5,ey,1.55,1.8,0,0,TAU);g.fill();
   g.fillStyle=L.eyes;g.beginPath();g.arc(s*2.6+1,ey+.2,1.0,0,TAU);g.fill();
   g.fillStyle='#0b0d10';g.beginPath();g.arc(s*2.6+1.1,ey+.2,.52,0,TAU);g.fill();
   g.fillStyle='rgba(255,255,255,.85)';g.fillRect(s*2.6+.55,ey-.6,.6,.6);
   g.strokeStyle=L.hair.s==='none'?shade(L.skin,-.45):L.hair.c;g.lineWidth=.9;g.lineCap='round';
   g.beginPath();g.moveTo(s*1.2+.4,ey-3);g.lineTo(s*4+.4,ey-3.4);g.stroke();
  }
 }
 g.fillStyle=shade(L.skin,-.14);g.beginPath();g.ellipse(1,HY+2.5,.95,1.15,0,0,TAU);g.fill();
 if(grabbed||tired){
  g.fillStyle='rgba(120,190,235,.75)';
  g.beginPath();g.moveTo(4.6,HY-1.5);g.quadraticCurveTo(5.6,HY+.5,4.6,HY+1.2);g.quadraticCurveTo(3.8,HY+.5,4.6,HY-1.5);g.fill();
 }
 if(beard.draw)beard.draw(g,L.beard.c);if(must.draw)must.draw(g,L.mustache.c);
 if(hair.front)hair.front(g,L.hair.c);
 if(acc.draw)acc.draw(g,L.acc.c);
 if(hat.draw)hat.draw(g,L.hat.c)}
function armTargets(p,mv,swim,o){
 const ph=p.ph,br=Math.sin(o.t*1.8)*.35,main=heldDef(p.hold.main),off=heldDef(p.hold.off),A=p.act;
 const sm=[7,-7.4],so=[-7,-7.4];let m,f,mAng=main?main.rest:0,oAng=off?off.rest:0;
 const sw=mv?Math.sin(ph)*.6:0;
 f=[so[0]-1.2,so[1]+9.8*Math.cos(sw*.5)+br*.4];
 if(mv)f=[so[0]-1+Math.sin(-sw)*5.6,so[1]+Math.cos(sw)*9.6];
 m=[sm[0]+1.2+(mv?Math.sin(sw)*5.6:0),sm[1]+9.6+(mv?0:br*.4)];
 if(main){m=[sm[0]+4.4,sm[1]+6.2+br*.4];if(mv)m[1]+=Math.abs(Math.sin(ph))*-.8}
 if(off){f=[so[0]+1.4,so[1]+8.4+br*.3];oAng=off.rest+1.0}
 if(swim){const w=ph;m=[sm[0]+Math.cos(w)*8,sm[1]+3+Math.sin(w)*6];f=[so[0]-Math.cos(w)*8,so[1]+3-Math.sin(w)*6];mAng=-.4;oAng=.4}
 else if(A){
  const la=Math.atan2(Math.sin(A.ang),Math.cos(A.ang)*p.f),u=A.t/A.dur;
  if(A.kind==='thrust'&&main){
   const w=u<.28?u/.28:1,s=u<.28?0:Math.min(1,(u-.28)/.2),ext=u<.28?0:(u<.48?s:1-(u-.48)/.52);
   const dir=la;m=[sm[0]+Math.cos(dir)*(5.4+ext*5)+(u<.28?-4*w:0),sm[1]+Math.sin(dir)*(5.4+ext*5)+(u<.28?-1*w:0)+2];mAng=dir+(u<.28?-.4*w:0)}
  else if(A.kind==='throw'&&main){const dir=la,ar=-2.1+u*2.4;m=[sm[0]+Math.cos(ar)*9+2,sm[1]+Math.sin(ar)*8.4];mAng=ar+.4+(u>.5?(u-.5)*(dir+.9)*1.4:0)}
 }
 return{m,f,mAng,oAng,main,off}}
function drawFigure(g,p,o,swim){
 const L=p.look||(p.look=defaults()),bareTop=L.top.s==='none';
 const T=bareTop?{sl:'none'}:(P.top[L.top.s]||P.top.tee),mv=p.sp>10;
 const bob=swim?Math.sin(o.t*2.6)*.8:(mv?-Math.abs(Math.sin(p.ph))*1.3:Math.sin(o.t*1.8)*.3);
 g.translate(0,bob);
 const tg=armTargets(p,mv,swim,o);
 if(!swim)legs(g,L,p,mv);
 torso(g,L,T);
 const ho={t:o.t,icon:o.icon,grabbed:!!o.grabbed};
 let r=limb(g,L,-7,-7.4,tg.f[0],tg.f[1],T);
 if(tg.off&&!swim){g.save();g.translate(r.hx,r.hy);g.rotate(tg.oAng);tg.off.draw(g,Object.assign({item:String(p.hold.off).slice(5)},ho));g.restore()}
 head(g,L,p,ho);
 r=limb(g,L,7,-7.4,tg.m[0],tg.m[1],T);
 if(tg.main&&!swim){g.save();g.translate(r.hx,r.hy);g.rotate(tg.mAng);tg.main.draw(g,Object.assign({item:String(p.hold.main).slice(5)},ho));g.restore();
  g.fillStyle=L.gloves.s!=='none'?L.gloves.c:L.skin;g.beginPath();g.arc(r.hx,r.hy,2.1,0,TAU);g.fill()}
}
function draw(g,p,o){
 if(!p.hold)p.hold={main:null,off:null};if(p.ph==null)p.ph=0;if(p.sp==null)p.sp=0;
 const t=o.t||0;o.t=t;
 trailTick(p,t);
 const f=p.f<0?-1:1,S=1.1;
 g.save();g.translate(o.x,o.y);
 drawTrail(g,p);
 if(p.sw){
  g.save();g.scale(f*S,S);g.translate(0,10.5);g.beginPath();g.rect(-24,-40,48,38.5);g.clip();drawFigure(g,p,o,true);g.restore();
  g.fillStyle='rgba(30,120,160,.30)';g.beginPath();g.ellipse(0,5.6,10.5,2.8,0,0,TAU);g.fill();
 }else{
  g.save();g.scale(f*S,S);drawFigure(g,p,o,false);g.restore();
 }
 if(p.sw){const mx=o.airMax||15,fr=clamp((p.air||0)/mx,0,1);g.fillStyle='rgba(0,0,0,.5)';g.fillRect(-12,-19,24,4);g.fillStyle=fr>.3?'#4aa8e8':'#e84a4a';g.fillRect(-12,-19,24*fr,4)}
 if(o.names&&o.name){g.font='600 11px system-ui,sans-serif';g.textAlign='center';const y=p.sw?-25:-31;
  g.fillStyle='rgba(0,20,40,.6)';g.fillText(o.name,1,y+1);g.fillStyle='#fff';g.fillText(o.name,0,y)}
 g.restore();
}
function preview(canvas,look,opt){opt=opt||{};const g=canvas.getContext('2d'),s=opt.scale||8,p=create({f:opt.f||1,sw:!!opt.sw,hold:opt.hold||{main:null,off:null},ph:opt.ph||0,sp:opt.walk?20:0});
 p.look=sanitize(look);if(opt.act)p.act={kind:opt.act,t:opt.actT||.3,dur:opt.act==='throw'?.4:.42,ang:opt.ang||0};
 g.save();g.clearRect(0,0,canvas.width,canvas.height);g.translate(canvas.width/2,canvas.height*.62);g.scale(s,s);draw(g,p,{x:0,y:0,t:opt.t||0,names:false,airMax:15});g.restore()}

window.RaftPlayer={SKINS,HAIR_COLORS,CLOTH_COLORS,SLOTS,PARTS:P,HELD:H,
 registerPart:(slot,id,n,o)=>{if(P[slot])add(slot,id,n,o)},registerHeld:(id,def)=>{H[id]=def},
 defaults,sanitize,pack,unpack,randomLook,create,setLook,hold,hurt,act,setGrabbed,isBarefoot,
 update,animate,netOut,netIn,draw,preview,
 setIcon:fn=>{window.RaftPlayer._icon=fn}};
})();