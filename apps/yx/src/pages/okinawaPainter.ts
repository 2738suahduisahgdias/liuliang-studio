// The cut uses native video frames. Only the emulsion, apertures, paper and pins are drawn.
type Frame=HTMLImageElement | HTMLVideoElement;
type G=CanvasRenderingContext2D;
const pi=Math.PI;
const unit=(x:number)=>Math.min(1,Math.max(0,x));
const smooth=(a:number,b:number,t:number)=>{const u=unit((t-a)/(b-a));return u*u*(3-2*u)};
const glide=(a:number,b:number,t:number)=>{const u=unit((t-a)/(b-a));return u*u*u*(10+u*(-15+6*u))};
const mix=(a:number,b:number,u:number)=>a+(b-a)*u;
const bell=(d:number,w:number)=>Math.exp(-(d*d)/(w*w));
const onset=[0,1.04,1.91,1.25,4.4,0,0,6.96,7.02,7.0];
export const okiTime=(slot:number,t:number)=>Math.max(0,Math.min(3.145,t-onset[slot]));
export const okiLive=(t:number)=>t<1.06?[0]:t<3.31?[0,1,2,3]:t<4.03?[2]:t<4.61?[2,4]:t<6.86?[4]:t<7.24?[4,7,8,9]:[7,8,9];

function draw(g:G,im:Frame,x:number,y:number,w:number,h:number,anchor=.5,zoom=1) {
  const W="naturalWidth" in im?im.naturalWidth:im.videoWidth;
  const H="naturalHeight" in im?im.naturalHeight:im.videoHeight;
  if(!W||!H)return;
  const k=Math.max(w/W,h/H)*zoom,sw=w/k,sh=h/k;
  g.drawImage(im,(W-sw)*anchor,(H-sh)*.45,sw,sh,x,y,w,h);
}
let surface:HTMLCanvasElement|undefined;
function paper(g:G){
  if(!surface){
    surface=document.createElement('canvas');surface.width=1440;surface.height=1080;
    const ctx=surface.getContext('2d')!,raw=ctx.createImageData(1440,1080),d=raw.data;
    let rnd=92;
    const rand=()=>((rnd=Math.imul(1664525,rnd)+1013904223|0)>>>0)/4294967296;
    const grid=Array.from({length:64*64},rand);
    function tint(x:number,y:number,k:number){
      x/=k;y/=k;
      const n=(Math.floor(x)%63)+64*(Math.floor(y)%63);
      const u=x%1,v=y%1;
      return mix(mix(grid[n],grid[n+1],u),mix(grid[n+64],grid[n+65],u),v)-.5;
    }
    for(let k=0,y=0;y<1080;y++)for(let x=0;x<1440;x++,k+=4){
      const c=240+(rand()-.5)*10+tint(x,y,120)*12+tint(x,y,19)*6+tint(x,y,5)*4-13*((x-715)**2+(y-438)**2)/760000;
      d[k]=c+4;d[k+1]=c-1;d[k+2]=c-13;d[k+3]=255;
    }
    ctx.putImageData(raw,0,0);
  }
  g.drawImage(surface,0,0);
}
function expose(g:G,r:number,seed:number) {
  if(r<=0)return;
  g.save();g.beginPath();g.rect(-191,-143.25,382,286.5);g.clip();
  const dist=r*274;
  for(const [delta,color] of [[32,"#ffd09725"],[21,"#fff2cd55"],[8,"#ffcf85bf"],[4,"#a13c0cbc"],[1,"#ffdc92"],[-2,"#fff9ec"]] as const) {
    g.fillStyle=color;g.beginPath();
    for(let n=0;n<=145;n++){
      const a=2*pi*n/145;
      const q=dist+delta+(6*Math.sin(7*a+seed)+4*Math.sin(13*a)+2.5*Math.sin(36*a+seed)+3*Math.cos(55*a))*Math.sin(Math.PI*r);
      g.lineTo(Math.cos(a)*q,Math.sin(a)*q);
    }
    g.closePath();g.fill();
  }
  g.restore();
}
function strip(g:G,shots:Frame[],row:number,move:number,t:number) {
  const offset=row===0 ? -move*3*406 : row*(47+move*25);
  g.save();g.translate(offset,row*469);
  g.shadowColor='#281c1180';g.shadowOffsetY=13;g.shadowBlur=17;
  g.fillStyle='#242326';g.fillRect(-3250,-194,6500,388);g.shadowColor='transparent';
  const gloss=g.createLinearGradient(-800,-134,1100,170);
  gloss.addColorStop(0,'#121318');gloss.addColorStop(.35,'#262527');gloss.addColorStop(.71,'#171818');gloss.addColorStop(1,'#14181a');
  g.fillStyle=gloss;g.fillRect(-3250,-193,6500,386);
  const ids=row===0?[6,1,0,3,1,2,3,5,1]:row===1?[2,5,3,6,1,0,2,5,6]:[5,3,6,1,2,3,5,0,1];
  for(let j=-2;j<7;j++){
    const x=406*j;
    if(Math.abs(x+offset)>1120)continue;
    const idx=ids[j+2];
    g.save();g.translate(x,0);
    draw(g,shots[idx],-191,-143.25,382,286.5,idx===0?.4:idx===2?.58:.5);
    if(row!==0){g.fillStyle='rgba(18,28,32,.19)';g.fillRect(-191,-143.25,382,286.5)}
    if(row===0 && j>=2&&j<=4)expose(g,smooth(2.72+[.129,0,.071][j-2],3.055+[.129,0,.071][j-2],t),j);
    if(row===0 && j===3 && t>2.995){
      g.globalAlpha=smooth(2.995,3.225,t);draw(g,shots[2],-191,-143.25,382,286.5,.58);g.globalAlpha=1;
    }
    g.fillStyle='#f5efdc';
    g.beginPath();
    for(let k=0;k<10;k++)for(const sign of [-1,1])g.roundRect(-193+k*40.6,sign*171-7,21,14,2.35);
    g.fill();
    g.fillStyle='#ffb74d';g.font='bold 9px Menlo,monospace';
    g.fillText(String(14+9*row+j).padStart(2,'0')+'A',-189,-148);
    g.fillText('▸   09     21',115,155);
    g.restore();
  }
  g.restore();
}

function reel(g:G,t:number,s:Frame[]){
  if(t<1.06){draw(g,s[0],0,0,1440,1080,.4);return}
  if(t>=3.31){draw(g,s[2],0,0,1440,1080,.58);return}
  const retreat=glide(1.06,1.995,t),enter=glide(2.84,3.31,t),motion=glide(1.98,2.76,t);
  const f=retreat*(1-enter),scale=1440/(382+1015*f);
  paper(g);g.save();g.translate(720,540+12*f);g.rotate(-.044*f);
  g.scale(scale,scale);
  if(scale<2.25){strip(g,s,-1,motion,t);strip(g,s,1,motion,t)}
  strip(g,s,0,motion,t);g.restore();
}
function edge(g:G,y:number){
  g.fillStyle='#18191c';g.fillRect(0,y-61,1440,122);
  g.fillStyle='#efe9db';g.beginPath();
  for(let i=0;i<23;i++)for(const side of [-1,1])g.roundRect(9+i*66,y+side*26-11,32,22,4);
  g.fill();
}
function frame(g:G,im:Frame,cx:number,cy:number,w:number,h:number,a:number,m=22,anchor=.5) {
  g.save();g.translate(cx,cy);g.rotate(a);
  g.shadowColor='#23160d69';g.shadowBlur=27;g.shadowOffsetY=24;g.shadowOffsetX=9;
  g.fillStyle='#fffcf0';g.fillRect(-w/2-m,-h/2-m,w+2*m,h+2*m+7);
  g.shadowColor='transparent';draw(g,im,-w/2,-h/2,w,h,anchor);
  g.strokeStyle='#34291626';g.lineWidth=1;g.strokeRect(-w/2,-h/2,w,h);
  g.restore();
}
function pin(g:G,x:number,y:number,a:number){
  g.save();g.translate(x,y);g.rotate(a);
  g.shadowColor='#4f281575';g.shadowBlur=7;g.shadowOffsetX=3;g.shadowOffsetY=5;
  const wood=g.createLinearGradient(-13,0,13,0);wood.addColorStop(0,'#8c5225');wood.addColorStop(.2,'#c38448');wood.addColorStop(.5,'#e9b76e');wood.addColorStop(.86,'#ffdc99');wood.addColorStop(1,'#8b5426');
  g.fillStyle=wood;g.beginPath();g.roundRect(-13,-38,26,94,3);g.fill();g.shadowColor='transparent';
  g.fillStyle='#00000048';g.fillRect(-13,-4,26,7);g.fillStyle='#c8b59c';g.fillRect(-13,-4,26,3);
  g.restore();
}


function album(g:G,s:Frame[],t:number,seed:number) {
  const lean=seed%2?-1:1;
  const appear=smooth(5.83,6.14,t);
  const k=1-.31*appear;
  if(t<7.23){
    if(appear>0)paper(g);
    frame(g,s[4],720-207*appear,540-135*appear,1440*k,1080*k,-.073*appear*lean,20,.52);
    for(let j=0;j<2;j++){
      const lag=t-6.01-.38*j;
      if(lag<0)continue;
      const v=smooth(0,.26,lag),sz=v+.046*bell(lag-.25,.063);
      if(sz<.005)continue;
      const w=(j===0?732:797)*sz;
      frame(g,s[5+j],j===0?1043+(1-v)*610:437-(1-v)*512,j===0?364:756+(1-v)*550,w,w*.703,(j===0?.094:-.055)*lean+(1-v)*.33,19,.7);
    }
  }
  const down=smooth(6.91,7.22,t);
  if(down===0)return;
  g.save();g.translate(0,-1100*(1-down));
  paper(g);
  const stringY=(x:number)=>98+90*(1-(x/802-1)**2);
  g.beginPath();g.strokeStyle='#8a693c';g.lineWidth=4;
  for(let x=-8;x<=1456;x+=4)g.lineTo(x,stringY(x));
  g.stroke();g.translate(0,-2);
  g.strokeStyle='#dbbd87';g.lineWidth=2;g.stroke();g.translate(0,2);
  for(const j of [0,2,1]){
    const t0=t-(j===0?7.0:j===2?7.16:7.31);
    if(t0<0)continue;
    const v=smooth(0,.36,t0);
    const x=[250,720,1192][j],y=stringY(x)-1060*(1-v);
    const size=[.951,1,.948][j],w=428*size,h=w*16/9;
    const angle=[.041,-.012,-.038][j]+(.22+j*.034)*Math.exp(-2.84*t0)*Math.sin(9.2*t0+j*2.55)*lean;
    const lift=j===1?smooth(8.37,8.96,t):0;
    const close=1+.265*lift+.015*lift*bell(t-8.93,.07);
    g.save();g.translate(x,y-148*lift);g.rotate(angle+.045*lift);g.scale(close,close);
    frame(g,s[[7,9,8][j]],0,h/2+15,w,h,0,16);
    pin(g,0,2,.032);g.restore();
  }
  if(t>=8.65){
    const p=smooth(8.65,8.813,t);
    const z=1+.84*(1-p)-.048*bell(t-8.82,.047);
    g.save();g.translate(1312,131);g.rotate(-.158);g.scale(z,z);
    g.globalAlpha=.94*p;
    g.fillStyle='#fff2de';g.fillRect(-100,-76,200,152);
    const red='#ad341f';
    g.strokeStyle=red;g.fillStyle=red;
    for(const k of [0,8]){g.lineWidth=k?2:6;g.beginPath();g.roundRect(-97+k,-73+k,194-2*k,146-2*k,6);g.stroke()}
    g.textAlign='center';g.textBaseline='middle';
    g.font='bold 66px "PingFang SC","Hiragino Sans GB",sans-serif';g.fillText('冲绳',0,-12);
    g.font='bold 23px Menlo,monospace';g.fillText('2025.09',0,38);
    g.restore();
  }
  g.restore();
}
export function paintOkinawa(g:G,t:number,s:Frame[],seed:number){
  if(s.length<10)return;
  g.save();g.scale(g.canvas.width/1440,g.canvas.height/1080);g.lineJoin='round';g.lineCap='round';
  if(t<4.03)reel(g,t,s);
  else if(t<4.61) {
    const v=glide(4.03,4.61,t),y=1140-1200*v;
    draw(g,s[2],0,y-1140,1440,1080,.58);
    draw(g,s[4],0,y+60,1440,1080,.52);
    edge(g,y);
  }else album(g,s,t,seed);
  const glow=.24*bell(t-3.085,.076)+.30*bell(t-6.105,.041)+.33*bell(t-6.48,.040)+.37*bell(t-7.04,.084);
  if(glow>.001){g.fillStyle='rgba(255,247,221,'+glow+')';g.fillRect(0,0,1440,1080)}
  const vignette=g.createRadialGradient(720,512,386,720,512,976);
  vignette.addColorStop(0,'#170e0400');vignette.addColorStop(1,'#1d100429');
  g.fillStyle=vignette;g.fillRect(0,0,1440,1080);
  g.restore();
}
