// Ten-second travel cut. Inputs are paired by gesture. Only the composition owns the clock.
type Frame = HTMLVideoElement | HTMLImageElement;
type Brush = CanvasRenderingContext2D;
const tau = 2 * Math.PI;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (a: number, b: number, v: number) => { const p = clamp((v-a)/(b-a)); return p*p*(3-2*p); };
const mix = (a: number, b: number, v: number) => a+(b-a)*v;
const pulse = (v: number, w: number) => Math.exp(-(v*v)/(w*w));
const motion = [0, .56, 2.40, 3.24, 4.66, 5.36, 6.43, 7.40];

export function shotTime(i: number, t: number) {
  if (t >= 8.35 && i < 6) return t - 8.35 + [0.21, 0.35, 0.18, 0.11, 0.28, 0.04][i];
  return Math.min(3.16, Math.max(0, t-motion[i]));
}

function box(g: Brush,x: number,y: number,w: number,h: number,r: number) {
  g.beginPath(); g.roundRect(x,y,w,h,r);
}
function paintFrame(g: Brush, im: Frame, x: number, y: number, w: number, h: number, focus = .5, mag = 1) {
  const iw = "videoWidth" in im ? im.videoWidth : im.naturalWidth;
  const ih = "videoHeight" in im ? im.videoHeight : im.naturalHeight;
  if (!iw || !ih) return;
  const mag0 = Math.max(w/iw,h/ih)*mag;
  const sw = w/mag0, sh=h/mag0;
  g.drawImage(im,(iw-sw)*focus,(ih-sh)*.45,sw,sh,x,y,w,h);
}
function line(g:Brush, coords:number[], width:number, color:string,close=false) {
  g.beginPath();g.moveTo(coords[0],coords[1]);
  for(let i=2;i<coords.length;i+=2)g.lineTo(coords[i],coords[i+1]);
  if(close){g.closePath();g.fillStyle=color;g.fill();}
  else {g.strokeStyle=color;g.lineWidth=width;g.stroke();}
}
function circle(g:Brush, x:number,y:number,r:number,fill:string) {
  g.fillStyle=fill;g.beginPath();g.arc(x,y,r,0,tau);g.fill();
}
function burst(g: Brush,x:number,y:number,rad:number,t:number,color:string,count=11) {
  if(t<0 || t>1)return;
  g.save();g.translate(x,y);g.rotate(.24*t);
  for(let i=0;i<count;i++) {
    const d=rad*(.4+.78*t), e=d+rad*.55*Math.sin(t*Math.PI)*(i%2?.65:1);
    line(g,[d,-2,e,-4,e+7,4,d,1],1,color,true);g.rotate(tau/count);
  }
  g.restore();
}
function plane(g:Brush,x:number,y:number,z:number,r:number,color:string) {
  g.save();g.translate(x,y);g.rotate(r);g.scale(z,z);
  g.shadowColor='#18142173';g.shadowBlur=8;g.shadowOffsetY=7;
  line(g,[90,0,-65,-52,-42,-4,-68,46],0,'#fff9de',true);
  g.shadowColor='transparent';
  line(g,[90,0,-42,-4,-24,30],0,color,true);
  line(g,[90,0,-24,11,-24,30],0,'#ac3c1a',true);
  line(g,[90,0,-66,46,-26,10],0,'#ffd262',true);g.restore();
}
function path(g:Brush,v:number) {
  g.save();g.strokeStyle='#fff6da';g.lineWidth=5;g.setLineDash([12,14]);g.beginPath();
  for(let i=0;i<=90*v;i++) {
    const p=i/90;
    g.lineTo(720-441*p-88*Math.sin(2.75*Math.PI*p),231-119*Math.sin(p*Math.PI*1.32)-19*p);
  }
  g.stroke();g.restore();
}
function framed(g: Brush,img:Frame,x:number,y:number,w:number,h:number,a:number,focus:number,tilt=0){
  g.save();g.translate(x,y);g.rotate(a);g.transform(1,tilt,0,1,0,0);
  const m=Math.max(10,w*.034);
  g.shadowColor='#1a172a66';g.shadowBlur=m*1.8;g.shadowOffsetY=m;
  g.fillStyle='#fff9e9';g.fillRect(-w/2-m,-h/2-m,w+2*m,h+2*m);
  g.shadowColor='transparent';
  paintFrame(g,img,-w/2,-h/2,w,h,focus);
  g.strokeStyle='#21392b50';g.lineWidth=1.8;g.strokeRect(-w/2,-h/2,w,h);
  g.restore();
}
function film(g:Brush,x:number,y:number,shots:Frame[],ids:number[],w:number,h:number,number:number){
  const pitch=w+15, bh=h+92;
  g.save();g.translate(x,y);
  g.shadowColor='#35221f78';g.shadowBlur=19;g.shadowOffsetY=13;
  g.fillStyle='#191a1b';g.fillRect(-w/2-19,-bh/2,ids.length*pitch+23,bh);g.shadowColor='transparent';
  ids.forEach((id,i)=>{
    const cx=i*pitch;
    paintFrame(g,shots[id],cx-w/2,-h/2,w,h,id===0?.75:.5);
    g.fillStyle='#fff7de';
    for(let j=0;j<9;j++)for(const side of [-1,1]){
      box(g,cx-w/2+4+j*pitch/9,side*(h/2+25)-9.5,22,18,4);g.fill();
    }
    g.font="600 11px Menlo, monospace";g.fillStyle="#fbb344";g.fillText(String(number+i).padStart(2,'0')+'A',cx-w*.44,-h/2-2);
  });
  g.restore();
}
function bubble(g:Brush,x:number,y:number,r:number,im?:Frame){
  if(r<1)return;
  g.save();g.translate(x,y);g.scale(r,r);
  g.beginPath();g.arc(0,0,1,0,tau);g.clip();
  if(im)paintFrame(g,im,-1,-1,2,2,.46);
  const rim=g.createRadialGradient(0,0,.57,0,0,1);
  rim.addColorStop(0,'#e8fcff00');rim.addColorStop(.64,'#b6edff21');rim.addColorStop(.92,'#3facd877');rim.addColorStop(.99,'#ecffffcd');
  g.fillStyle=rim;g.fillRect(-1,-1,2,2);
  g.beginPath();g.arc(0,0,.91,3.67,4.48);g.lineWidth=.036;g.strokeStyle='#ffffffcf';g.stroke();
  circle(g,-.2,-.892,.039,'#fff');g.beginPath();g.arc(0,0,.922,.35,1.56);g.strokeStyle='#bff8ffad';g.lineWidth=.02;g.stroke();
  g.restore();
}
function seal(g:Brush,t:number,accent:string) {
  const v=ease(8.61,8.76,t);
  if(v===0)return;
  const a=v+.105*pulse(t-8.77,.062);
  g.save();g.translate(720,540);g.scale(a,a);g.rotate(.18);
  circle(g,0,0,136,'#fff1d3');circle(g,0,0,129,accent);circle(g,0,0,123,'#fff1d3');
  g.strokeStyle=accent;g.lineWidth=3;g.setLineDash([4,8]);g.beginPath();g.arc(0,0,114,0,tau);g.stroke();g.setLineDash([]);
  circle(g,12,-17,65,accent);
  g.fillStyle='#fff1d3';g.fillRect(-85,4,170,75);
  for(let i=0;i<3;i++){
    g.beginPath();for(let x=-79+i*6;x<84-i*6;x+=3)g.lineTo(x,15+i*19+6*Math.sin(x*.081+i*.88));g.lineWidth=7;g.strokeStyle='#087480';g.stroke();
  }
  g.translate(-6,-31);plane(g,0,0,.68,-.48,'#ed922f');
  g.restore();
}

export function paintTravel(g: Brush,t: number,shots: Frame[],seed: number) {
  if(shots.length<8)return;
  g.save();g.scale(g.canvas.width/1440,g.canvas.height/1080);g.lineCap="round";g.lineJoin="round";
  const accent=['#e74b24','#ee6316','#ce3f36','#d63723'][Math.abs(seed)%4];
  const milk='#fff4d7', amber='#ffd13d', deep='#123842', variant=Math.abs(seed)%3;
  const wave=Math.sin(t*4+seed);const tilt=(seed%2?1:-1);
  const paper=()=>{g.fillStyle='#f4eedf';g.fillRect(0,0,1440,1080);
    g.strokeStyle='#688a8c26';g.lineWidth=1.4;g.beginPath();
    for(let x=13;x<1440;x+=43){g.moveTo(x,0);g.lineTo(x,1080)}
    for(let y=17;y<1080;y+=43){g.moveTo(0,y);g.lineTo(1440,y)}g.stroke()};
  if(t<2.20){
    const q=ease(0,1.05,t);
    paintFrame(g,shots[0],0,0,1440,1080,.81,1+.048*q);
    const v=ease(.27,.91,t), approach=ease(1.13,1.92,t);
    if(v>0){
      g.save();g.globalAlpha=1-approach;path(g,v);g.restore();
      const x=720-441*v-88*Math.sin(2.75*Math.PI*v),y=231-119*Math.sin(v*Math.PI*1.32)-19*v;
      if(t<1.53) plane(g,x,y,Math.min(1,5*v)*(1-approach),Math.PI+.49+Math.sin(v*6.4),accent);
    }
    const grow=ease(.62,1.04,t);
    if(grow>0){
      const w=(565+65*pulse(t-1.03,.092))*grow;
      framed(g,shots[1],mix(389,720,approach),mix(428,540,approach),mix(w,1510,approach),mix(w*.685,1150,approach),(-.142+wave*.018)*(1-approach),.27,-.042*(1-grow));
      burst(g,378,400,285,(t-.62)/.48,amber,13);
    }
  }
  if(t>1.83 && t<3.23) {
    const jump=ease(1.83,2.19,t);
    g.save();g.translate(0,1270*(1-jump));paper();
    g.translate(720,540);g.rotate(-.054-.028*tilt*Math.sin(t*4));
    const move=ease(2.07,2.99,t);
    film(g,-760+380*move,-483,shots,[0,2,1,7,3,0,4],465,337,1);
    film(g,-470-1450*move,0,shots,[1,7,0,5,2,3,6],465,337,8);
    film(g,-980+545*move,483,shots,[6,5,0,1,3,2,7],465,337,12);
    g.restore();
    const a=ease(2.89,3.22,t);
    if(a>0)framed(g,shots[2],720,540,mix(465,1440,a),mix(337,1080,a),-.055*(1-a),.56);
  }
  if(t>=3.22 && t<4.95){
    paintFrame(g,shots[2],0,0,1440,1080,.56);
    for(let i=0;i<16;i++){
      const f=(t*(.66+.07*(i%6))+i*.093+seed*.013)%1;
      bubble(g,82+(i*293)%1300+38*Math.sin(i+7*f),1210-1370*f,7+(i%7)*5);
    }
    const swim=ease(3.27,4.59,t),p=ease(3.28,3.91,t), close=ease(4.29,4.88,t);
    bubble(g,mix(268+790*swim,720,close),mix(1180-557*p-93*swim,540,close),mix(70+239*p,1040,close),shots[3]);
    if(t>3.56&&t<4.31)burst(g,290+770*swim,570,331,(t-3.56)/.75,milk,10);
  }
  if(t>4.63&&t<6.97){
    const q=ease(4.63,4.97,t);const split=ease(5.34,5.69,t);
    g.save();g.translate(-1500*(1-q),0);
    g.fillStyle=milk;g.fillRect(0,0,1440,1080);
    const edge=1430-697*split;
    g.save();g.beginPath();g.moveTo(10,12);g.lineTo(edge+59*split,12);g.lineTo(edge-69*split,1068);g.lineTo(10,1068);g.closePath();g.clip();
    paintFrame(g,shots[4],10,12,edge+69*split,1056,.49,1+.085*ease(4.9,5.63,t));g.restore();
    if(split>0){
      g.save();g.beginPath();g.moveTo(edge+59*split+11,12);g.lineTo(1430,12);g.lineTo(1430,1068);g.lineTo(edge-69*split+11,1068);g.closePath();g.clip();
      paintFrame(g,shots[5],edge-67*split,12,1430-edge+67*split,1056,.54);g.restore();
    }
    if(t>5.10&&t<5.68){
      g.save();g.beginPath();g.rect(810-286*split,8,610-220*split,1020);g.clip();
      burst(g,932-333*split,433,165,(t-5.10)/.58,amber,15);g.restore();
    }
    burst(g,1108,408,286,(t-5.77)/.57,milk,15);
    if(split>.42 && t<6.72) {
      const z=ease(5.51,5.75,t)*(1-ease(6.24,6.67,t));
      g.save();g.globalAlpha=z;g.translate(718,700+27*wave);g.rotate(-.15);
      const bolt=[-26,-97,-63,14,-14,5,-43,97,76,-25,26,-16,54,-92];
      line(g,bolt,0,amber,true);line(g,[...bolt,-26,-97],8,deep);g.restore();
    }
    g.restore();
  }
  if(t>6.48 && t<8.65) {
    const u=ease(6.48,6.92,t);
    g.save();g.translate(720,540);g.rotate(.18*(1-u));g.scale(u*1.03,u*1.03);
    framed(g,shots[6],0,0,1440,1080,0,.44);
    burst(g,225,-120,248,(t-6.93)/.65,amber,10);
    g.restore();
    const hit=ease(7.38,7.71,t);
    if(hit>0){
      const size=hit*(1+.054*pulse(t-7.7,.05));
      framed(g,shots[7],1440-702*hit,540,1150*size,814*size,.048*tilt+.036*wave,.44);
      burst(g,712,486,340,(t-7.61)/.49,amber,17);
      burst(g,729,476,395,(t-8.01)/.41,milk,11);
    }
  }
  if(t>8.23) {
    const pov=ease(8.23,8.58,t);
    g.save();g.translate(0,(1-pov)*1210);paper();
    const scale=1.015+.035*ease(8.6,10,t);
    g.translate(720,540);g.scale(scale,scale);g.rotate(-.015+.008*wave);g.translate(-720,-540);
    
    for(let i=0;i<8;i++){
      const n=i<4?i:i+1, enter=ease(8.26+.042*i,8.65+.042*i,t);
      if(enter<.001)continue;
      const x=720+445*(n%3-1),y=540+328*(Math.floor(n/3)-1);
      const a=[-.04,.026,-.019,.042,-.047,.032,-.029,.042][i]*tilt;
      const off=(1-enter)*1110*(i%2?1:-1);
      framed(g,shots[i],x+off,y+off*.34,393,277,a+.20*(1-enter),i===0?.8:.5);
    }
    seal(g,t,accent);g.restore();
  }
  const flash=pulse(t-3.055,.051)*.31+pulse(t-6.64,.066)*.31+pulse(t-8.71,.065)*.27;
  if(flash>.001){g.fillStyle='rgba(255,245,208,'+flash+')';g.fillRect(0,0,1440,1080);}
  const vignette=g.createRadialGradient(720,540,440,720,540,939);
  vignette.addColorStop(0,'#683b0a00');vignette.addColorStop(1,'#3613012e');
  g.fillStyle=vignette;g.fillRect(0,0,1440,1080);
  if(variant===1 && t>9)burst(g,720,540,140,(t-9)/.6,accent,12);
  g.restore();
}
