/* ============================================================
RIF · ВОДА НА THREE.JS — шейдер из первого демо, адаптированный
под масштаб игры (мир в пикселях, в шейдере делим на 90).
Окаймление островов: мелководье + песчаное дно + каустика.
Пены у островов и плота нет. Рыбки — силуэты на глубине.
Отключение: localStorage.setItem('rif_water3d','0')
Настройки: кнопка 🌊, значения в localStorage 'rif_water_cfg'
============================================================ */
(function(){'use strict';
var DEF={wind:.35,clarity:.65,glint:1,current:.45,fish:1,foam:.5};
var cfg=Object.assign({},DEF);
try{if(localStorage.getItem('rif_water3d')==='0')return;
 Object.assign(cfg,JSON.parse(localStorage.getItem('rif_water_cfg2')||'{}'));}catch(e){}
if(typeof THREE==='undefined')return;
var cv=document.getElementById('c');if(!cv)return;
var renderer;
try{renderer=new THREE.WebGLRenderer({antialias:false,alpha:false,powerPreference:'high-performance'});}
catch(e){return;}
var el=renderer.domElement;el.id='water3d';
el.style.cssText='position:fixed;inset:0;width:100%;height:100%;display:block;z-index:0;pointer-events:none';
cv.parentNode.insertBefore(el,cv);
if(!cv.style.zIndex)cv.style.zIndex='1';

/* маска островов (только для мелководья у берега) */
var MW=512,MH=288,mask=document.createElement('canvas');mask.width=MW;mask.height=MH;
var mg=mask.getContext('2d');
var maskTex=new THREE.CanvasTexture(mask);
maskTex.minFilter=THREE.LinearFilter;maskTex.magFilter=THREE.LinearFilter;
maskTex.wrapS=maskTex.wrapT=THREE.ClampToEdgeWrapping;

var U={
 uTime:{value:0},uCenter:{value:new THREE.Vector2()},uView:{value:new THREE.Vector2(1280,720)},
 uMask:{value:maskTex},
 uWind:{value:cfg.wind},uClarity:{value:cfg.clarity},uGlint:{value:cfg.glint},
 uCurrent:{value:cfg.current},uFish:{value:cfg.fish},uFoamAmt:{value:cfg.foam}
};
var FRAG=[
'precision highp float;varying vec2 vUv;',
'uniform float uTime,uWind,uClarity,uGlint,uCurrent,uFish,uFoamAmt;',
'uniform vec2 uCenter,uView;uniform sampler2D uMask;',
'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
'float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);',
' return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}',
'float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(17.3,9.1);a*=.5;}return v;}',
'float fbm3(vec2 p){float v=0.,a=.55;for(int i=0;i<3;i++){v+=a*noise(p);p=p*2.11+vec2(13.7,7.9);a*=.5;}return v;}',
'float waveH(vec2 p,float t){',
' vec2 flow=vec2(.85,.35)*t*(.12+uCurrent*.55);',
' float amp=.55+uWind*1.15;',
' float h=fbm3(p*.55+flow*.6)*.75;',
' h+=fbm3(p*1.35-flow*1.1+vec2(4.7))*.38;',
' h+=noise(p*3.4+flow*2.2)*.14;',
' return h*amp;}',
'float caustic(vec2 p,float t){',
' vec2 q=p+.55*vec2(fbm3(p*.9+t*.14),fbm3(p*.9+31.-t*.11));',
' float c1=sin(q.x*3.1+t*.9+sin(q.y*2.6-t*.7)*1.6);',
' float c2=sin(q.y*3.7-t*.8+sin(q.x*2.2+t*.6)*1.6);',
' float c=(c1+c2)*.25+.5;',
' return pow(clamp(c,0.,1.),5.);}',
/* рыбка: силуэт в локальных координатах, хвост виляет */
'vec2 fishShape(vec2 q,float wig){',
' float bend=sin(wig)*.035*smoothstep(.12,-.25,q.x);',
' float y=q.y-bend;',
' float hw=.058*sqrt(max(0.,1.-pow(q.x/.175,2.)))*(0.82+0.30*smoothstep(-.17,.17,q.x));',
' float body=smoothstep(hw,hw-.018,abs(y))*step(abs(q.x),.175);',
' float tx=-q.x-.14;',
' float tail=step(0.,tx)*step(tx,.13)*smoothstep(tx*.95+.012,tx*.95-.012,abs(y+sin(wig+1.2)*.02));',
' tail*=smoothstep(.0,.035,abs(y)+tx*.25);',
' float fin=smoothstep(.05,.0,length((q-vec2(-.01,-.055))*vec2(1.6,1.)));',
' float eye=smoothstep(.020,.012,length(q-vec2(.105,bend*.4)));',
' return vec2(clamp(body+tail*.95+fin*.5,0.,1.),eye);}',
'vec3 fishPalette(float h){',
' if(h<.22)return vec3(.98,.55,.18);',
' if(h<.42)return vec3(.99,.80,.25);',
' if(h<.60)return vec3(.96,.45,.62);',
' if(h<.78)return vec3(.25,.65,.95);',
' if(h<.90)return vec3(.35,.85,.70);',
' return vec3(.65,.50,.95);}',
'void main(){',
' vec2 wp=uCenter+vec2((vUv.x-.5)*uView.x,-(vUv.y-.5)*uView.y);',
' vec2 p=wp/90.0;', /* пиксели мира -> единицы демо */
' float t=uTime;',
' float mask=texture2D(uMask,vUv).r;',
' float sdfI=(0.5-mask)*3.2;', /* псевдо-SDF берега из маски */
' float depthNoise=fbm(p*.16+vec2(3.1,8.4));',
' float shore=smoothstep(4.2,0.,sdfI);',
' float depth=clamp(depthNoise*.85+.28-shore*.85,0.,1.);',
' float shallowMask=smoothstep(.62,.12,depth);',
' float e=.09;',
' float hC=waveH(p,t),hX=waveH(p+vec2(e,0.),t),hY=waveH(p+vec2(0.,e),t);',
' vec2 grad=vec2(hX-hC,hY-hC)/e;',
' vec3 N=normalize(vec3(-grad*(.35+uWind*.5),1.));',
' vec3 V=vec3(0.,0.,1.);',
' vec3 L=normalize(vec3(vec2(-cos(.48),-sin(.48))*.85,.62));',
' vec3 uDeep=vec3(0.,.23,.34),uShallow=vec3(.08,.62,.62);',
' vec3 uSky=vec3(.55,.82,.92),uSunCol=vec3(1.,.97,.88);',
' vec3 col=mix(uShallow,uDeep,pow(depth,.8));',
' vec3 sandBed=vec3(.83,.74,.52);',
' float bedVis=shallowMask*uClarity;',
' col=mix(col,mix(uShallow*1.12,sandBed,.55),bedVis*.75);',
' col*=.92+.16*fbm(p*.35-vec2(t*.02*(.4+uCurrent),0.));',
/* рыбки на глубине: 3 стайки, каждая в своей ячейке мира */
' float fishA=0.;vec3 fishCol=vec3(0.);',
' for(int i=0;i<3;i++){',
'  float fi=float(i);',
'  vec2 cellSize=vec2(17.,12.);',
'  vec2 seedOff=vec2(fi*37.7,fi*17.3);',
'  vec2 fp=p+seedOff;',
'  vec2 cellId=floor(fp/cellSize);',
'  float h1=hash(cellId+fi*7.);',
'  if(h1<.7){',
'   vec2 center=(cellId+.5)*cellSize-seedOff;',
'   float ang=h1*40.+sin(t*.07+h1*20.)*.8;',
'   vec2 dir=vec2(cos(ang),sin(ang));',
'   vec2 schoolC=center+dir*sin(t*.10+h1*20.)*4.0+vec2(sin(t*.05+h1*9.),cos(t*.043+h1*7.))*1.6;',
'   vec2 rel=p-schoolC;',
'   vec2 lp=vec2(dot(rel,dir),dot(rel,vec2(-dir.y,dir.x)));',
'   for(int j=0;j<7;j++){',
'    float fj=float(j);',
'    float fh=hash(cellId*3.1+fj*13.7+fi);',
'    vec2 off=vec2(-fj*.42+sin(t*(.25+fh*.3)+fj*2.1)*.55,(fract(fj*.37+fh)-.5)*2.4+cos(t*(.2+fh*.25)+fj*1.7)*.5);',
'    float depthPh=.5+.5*sin(t*(.10+fh*.14)+fh*43.);',
'    float vis=smoothstep(.08,.42,depthPh);',
'    if(vis<.01)continue;',
'    float fAng=sin(t*(.35+fh*.4)+fh*31.)*.45;',
'    vec2 fq=lp-off;',
'    float ca2=cos(fAng),sa2=sin(fAng);',
'    fq=vec2(ca2*fq.x+sa2*fq.y,-sa2*fq.x+ca2*fq.y);',
'    fq/=mix(.72,1.12,depthPh);',
'    vec2 sh=fishShape(fq,t*(6.+fh*4.)+fj*1.9);',
'    float a2=sh.x*vis*mix(.25,.9,depthPh);',
'    if(a2>fishA){fishA=a2;',
'     vec3 fc=fishPalette(fract(fh*7.31));',
'     fc=mix(vec3(.05,.25,.38),fc,mix(.25,1.,depthPh));',
'     fc=mix(fc,vec3(.02,.08,.12),sh.y*.85);',
'     fishCol=fc;}',
'   }',
'  }',
' }',
' float ca=caustic(p*1.15,t*(.7+uCurrent*.8));',
' col+=uSunCol*ca*shallowMask*(.10+uClarity*.30);',
' float fres=pow(1.-max(dot(N,V),0.),2.);',
' col=mix(col,uSky,clamp(.10+fres*1.5,0.,.55));',
' float fishVis=fishA*uFish*smoothstep(.05,.45,depth);',
' col=mix(col,fishCol,clamp(fishVis,0.,1.));',
' vec3 H=normalize(L+V);',
' float spec=pow(max(dot(N,H),0.),90.)*.55;',
' float specSharp=pow(max(dot(N,H),0.),340.)*2.4;',
' vec2 cell=floor(p*16.+grad*2.);',
' float sparkPh=hash(cell);',
' float spark=smoothstep(.93,1.,sin(t*(2.+sparkPh*3.)+sparkPh*40.)*.5+.5)*step(.72,sparkPh);',
' col+=uSunCol*(spec+specSharp*(.6+spark*1.6))*uGlint;',
' float crest=smoothstep(.86-uWind*.34,1.18-uWind*.34,hC+fbm3(p*2.6+t*.25)*.35);',
' float capNoise=smoothstep(.42,.72,fbm(p*3.1-vec2(t*.16,t*.07)));',
' float whitecap=crest*capNoise*(.15+uWind*.85)*uFoamAmt;',
' col=mix(col,vec3(.92,.97,.97),clamp(whitecap,0.,1.)*.85);',
' float vig=1.-.22*pow(length((vUv-.5)*vec2(1.7,2.3)),2.2);',
' col*=vig;',
' col=pow(clamp(col,0.,1.),vec3(.96));',
' gl_FragColor=vec4(col,1.);}'
].join('\n');
var mat=new THREE.ShaderMaterial({uniforms:U,depthTest:false,depthWrite:false,
 vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
 fragmentShader:FRAG});
var scene=new THREE.Scene();
scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),mat));
var cam3=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
var lastW=0,lastH=0,failed=false;

function drawMask(s,ox,oy,vw,vh){
 var wantH=Math.max(128,Math.min(512,Math.round(MW*vh/vw)));
 if(wantH!==MH){MH=wantH;mask.height=MH;}
 mg.globalCompositeOperation='source-over';
 mg.fillStyle='#000';mg.fillRect(0,0,MW,MH);
 mg.globalCompositeOperation='lighter';
 var kx=MW/vw;
 var blurOk=('filter' in mg);
 if(s.islands&&s.islR)for(var n=0;n<s.islands.length;n++){var isl=s.islands[n];
  var cx=isl.x+s.travel,cy=isl.y+s.driftY;
  if(Math.abs(cx-ox)>vw/2+isl.r*1.5||Math.abs(cy-oy)>vh/2+isl.r*1.5)continue;
  mg.beginPath();
  for(var i=0;i<=48;i++){var a=i/48*Math.PI*2,rr=s.islR(isl,a);
   var x=(cx+Math.cos(a)*rr-ox)/vw*MW+MW/2;
   var y=(cy+Math.sin(a)*rr*.82-oy)/vh*MH+MH/2;
   i?mg.lineTo(x,y):mg.moveTo(x,y);}
  mg.closePath();
  if(blurOk){mg.filter='blur('+Math.max(4,42*kx).toFixed(1)+'px)';
   mg.fillStyle='rgba(255,0,0,.95)';mg.fill();mg.fill();mg.filter='none';}
  mg.fillStyle='rgb(255,0,0)';mg.fill();}
 maskTex.needsUpdate=true;
}
function draw(s){
 if(failed||!s||!s.W||!s.H)return false;
 try{
  var dpr=Math.min(window.devicePixelRatio||1,s.quality==='low'?1:s.quality==='med'?1.25:1.6);
  if(s.W!==lastW||s.H!==lastH){lastW=s.W;lastH=s.H;renderer.setPixelRatio(dpr);renderer.setSize(s.W,s.H,false);}
  var vw=s.W/s.ZOOM,vh=s.H/s.ZOOM;
  var ox=s.cam.x+s.travel,oy=s.cam.y+s.driftY;
  drawMask(s,ox,oy,vw,vh);
  U.uTime.value=s.tm;U.uCenter.value.set(ox,oy);U.uView.value.set(vw,vh);
  U.uWind.value=cfg.wind;U.uClarity.value=cfg.clarity;U.uGlint.value=cfg.glint;
  U.uCurrent.value=cfg.current;U.uFish.value=cfg.fish;U.uFoamAmt.value=cfg.foam;
  renderer.render(scene,cam3);
  return true;
 }catch(e){failed=true;el.style.display='none';console.warn('[RaftWater] отключена:',e);return false;}
}
/* панель настроек */
(function(){
 var PARAMS=[['wind','Ветер / волны',0,1],['current','Течение',0,1.5],
  ['clarity','Прозрачность',0,1.5],['glint','Блики',0,2],
  ['foam','Барашки',0,1.5],['fish','Рыбки',0,2]];
 var btn=document.createElement('button');btn.textContent='🌊';btn.title='Настройки воды';
 btn.style.cssText='position:fixed;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:65;width:42px;height:42px;border-radius:13px;border:1px solid rgba(255,255,255,.25);background:rgba(10,38,56,.82);backdrop-filter:blur(10px);font-size:19px;cursor:pointer';
 var box=document.createElement('div');
 box.style.cssText='position:fixed;right:10px;bottom:60px;z-index:65;width:248px;padding:12px 14px;border-radius:16px;border:1px solid rgba(255,255,255,.22);background:linear-gradient(158deg,rgba(19,58,84,.94),rgba(7,28,45,.96));backdrop-filter:blur(14px);color:#eaf6fb;font:12px system-ui;display:none;box-shadow:0 18px 44px rgba(0,10,22,.55)';
 box.innerHTML='<div style="font-weight:700;font-size:13px;margin-bottom:8px">🌊 Вода</div>';
 var rows={};
 PARAMS.forEach(function(pr){var k=pr[0],row=document.createElement('label');
  row.style.cssText='display:block;margin:7px 0';
  row.innerHTML='<span style="display:flex;justify-content:space-between"><span>'+pr[1]+'</span><b></b></span>';
  var inp=document.createElement('input');inp.type='range';inp.min=pr[2];inp.max=pr[3];inp.step=.01;inp.value=cfg[k];
  inp.style.cssText='width:100%;accent-color:#5fd0c8';
  var val=row.querySelector('b');val.textContent=(+cfg[k]).toFixed(2);
  inp.oninput=function(){cfg[k]=+inp.value;val.textContent=cfg[k].toFixed(2);
   try{localStorage.setItem('rif_water_cfg2',JSON.stringify(cfg));}catch(e){}};
  row.appendChild(inp);box.appendChild(row);rows[k]={inp:inp,val:val};});
 var foot=document.createElement('div');foot.style.cssText='display:flex;gap:6px;margin-top:10px';
 function mkBtn(t,fn){var b=document.createElement('button');b.textContent=t;
  b.style.cssText='flex:1;padding:6px;border-radius:9px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#eaf6fb;cursor:pointer;font:12px system-ui';
  b.onclick=fn;foot.appendChild(b);return b;}
 mkBtn('Сброс',function(){Object.assign(cfg,DEF);
  PARAMS.forEach(function(pr){rows[pr[0]].inp.value=cfg[pr[0]];rows[pr[0]].val.textContent=cfg[pr[0]].toFixed(2);});
  try{localStorage.removeItem('rif_water_cfg2');}catch(e){}});
 var copyBtn=mkBtn('Копировать JSON',function(){
  if(navigator.clipboard)navigator.clipboard.writeText(JSON.stringify(cfg));
  copyBtn.textContent='Скопировано ✓';setTimeout(function(){copyBtn.textContent='Копировать JSON';},1400);});
 box.appendChild(foot);
 btn.onclick=function(){box.style.display=box.style.display==='none'?'block':'none';};
 document.body.appendChild(btn);document.body.appendChild(box);
})();
window.RaftWater={draw:draw,cfg:cfg,canvas:el};
})();
