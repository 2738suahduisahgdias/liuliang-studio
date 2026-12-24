#!/usr/bin/env node
'use strict';
/**
 * node tools/render.cjs studio/YYYY-MM-DD.json <new-output-folder>
 * Offline typesetting, with original SVG illustrations. Only the cover and
 * card fields are typeset. The article and note bodies stay in the JSON.
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const sharp = require(require.resolve('sharp', {paths: [
  __dirname, path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node')
]}));

const ink = '#15194c', lemon = '#ffed3d', coral = '#ff652e', paper = '#fffdf4';
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const num = n => String(n).padStart(2, '0');
const times = (n, f) => Array.from({length: n}, (_, i) => f(i)).join('');
const svg = (w, h, s) => `<svg xmlns="http://www.w3.org/2000/svg" xml:lang="zh-CN" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" stroke-linecap="round" stroke-linejoin="round">${s}</svg>`;
const g = (x, y, scale, a, s) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${scale})">${s}</g>`;
const outline = (w, c=ink) => w ? `stroke="${c}" stroke-width="${w}"` : '';
const rect = (x, y, w, h, fill, r=0, line=0, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${outline(line, c)}/>`;
const circ = (x, y, r, fill, line=0, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${outline(line, c)}/>`;
const shape = (d, fill, line=0, c) => `<path d="${d}" fill="${fill}" ${outline(line, c)}/>`;
const pen = (d, w=7, c=ink) => shape(d, 'none', w, c);
const dash = (x, y, w, c, n=3) => `<path stroke-dasharray="11 13" ${outline(n,c)} d="M${x} ${y}h${w}"/>`;
const star = (x, y, r, c) => g(x, y, r/50, 0, shape('M0 -50 Q6 -6 48 0 Q6 6 0 50 Q-6 6 -48 0 Q-6 -6 0 -50', c));
const barcode = (x, y, k, c) => g(x, y, k, 0, times(23, i => rect(8*i,0,[5,3,2,6,3,4,2][i%7],32,c)));
const texture = '<defs><pattern id="dots" x="0" y="0" width="13" height="13" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="3" fill="'+ink+'"/></pattern></defs>';
// Keep legacy artwork for dated publications. Workshop drafts can use neutral stationery.
function renderer(notebook) {
const pageIcon=(c,bg)=>rect(4,3,46,47,bg,6,4,c)+pen('M15 16h23M15 26h23M15 36h13',4,c);
const shop = (c, bg) =>
  rect(6,15,46,34,bg,2,4,c)+rect(14,29,12,20,c)+rect(32,30,13,10,c)
  +shape('M1 16 L7 2 H51 L57 16 Q57 23 50 23 Q43 23 43 16 Q43 23 36 23 Q29 23 29 16 Q29 23 22 23 Q15 23 15 16 Q15 23 8 23 Q1 23 1 16Z',bg,4,c)
  +shape('M1 16L7 2H18L15 16Q15 22 8 22 Q1 22 1 16 M29 2H40L43 16Q43 22 36 22 Q29 22 29 16',c);
const brand = (x,y,c=ink,bg=lemon,k=1) => g(x,y,k,0,(notebook?pageIcon:shop)(c,bg)+
  `<text x="78" y="42" font-family="PingFang SC, Hiragino Sans GB" font-size="39" letter-spacing="4" font-weight="700" fill="${c}">${notebook?'刘量 · 创作笔记':'门店经营笔记'}</text>`);
const header = (i,n,bg) => {
  const c=bg===ink?paper:ink;
  return brand(71,55,c,bg)+pen('M71 142H1009',4,c)+
    `<text x="1009" y="97" font-family="Helvetica Neue, Arial" font-size="44" font-weight="700" fill="${c}" text-anchor="end">${num(i)}　/　${num(n)}</text>`;
};

// Three-color screen-print style drawings. No text or data in the artwork.
function calculator() {
  const keys=['M-15 0H15 M0 -15V15','M-15 0H15','M-12 -12L12 12M-12 12L12 -12',
    'M-14 0H14 M0 -14V-13 M0 14V13', 'M-11 0H11'];
  return rect(2,16,340,404,ink,51,9)+rect(0,0,340,399,paper,48,10)
    +rect(27,30,286,124,ink,22,7)+rect(33,42,274,111,lemon,16,6)
    +rect(104,73,17,40,ink,9)+rect(222,73,17,40,ink,9)
    +pen('M144 104 Q170 137 196 104',8)+pen('M76 113l-6 8m21 -8l-6 8 M262 113l-6 8m21 -8l-6 8',7,coral)
    +times(9,i=>{
      if(i===7) return '';
      const w=i===6?176:82;
      return g(35+i%3*94,181+Math.floor(i/3)*65,1,0,
        rect(0,4,w,50,ink,14,5)+rect(0,0,w,47,i===6?coral:i===8?lemon:paper,13,6)
        +g(w/2,24,1,0,i>5 ? (i===6?pen('M-23 -7h46M-23 7h46',7):pen('M-16 1l11 10 21 -23',7))
          :i<4?pen(keys[i],7):i===4?circ(0,0,11,'none',6):circ(0,0,5,ink)));
    });
}
function receipt() {
  const edge=times(10,()=> 'l13 13 13 -13');
  return shape('M0 10 '+edge+'V363 '+times(10,()=> 'l-13 13 -13 -13')+'Z',paper,8)
    +g(29,47,0.95,0,shop(ink,paper))+pen('M104 61h123M104 84h79',9)+dash(26,119,208,ink,4)
    +pen('M33 155h93m59 0h41M33 189h66m85 0h42M33 223h114m38 0h41',9)
    +dash(26,258,208,ink,4)+barcode(30,293,1.11,ink);
}
function member() {
  return rect(5,10,396,243,ink,30,8)+rect(0,0,396,243,coral,30,9)
    +rect(0,39,396,41,ink)+rect(32,105,61,46,lemon,8,5)+pen('M33 128h58 M60 107v42',4)
    +circ(310,128,24,paper,5)+circ(345,128,24,lemon,5)
    +times(5,i=>circ(56+70*i,194,22,paper,5)+(i<2?pen(`M${43+70*i} 193l10 11 17 -19`,7):''));
}
function calendar() {
  return rect(6,10,320,287,ink,24,9)+rect(0,0,320,287,paper,24,9)
    + shape('M0 79V24Q0 0 24 0H296Q320 0 320 24V79Z',coral,8)
    + times(4,i=>rect(47+i*68,-24,22,66,lemon,10,7))
    + times(12,i=>rect(31+i%4*68,102+Math.floor(i/4)*54,51,36,i===7?lemon:'#e4e4ef',5))
    + pen('M237 174l17 18 40 -55',13);
}
function memo() {
  return rect(11,14,316,242,ink,23)+rect(0,0,316,242,paper,23,9)
    +rect(24,25,149,48,lemon,9)+pen('M43 49h107 M43 106h224 M43 145h183 M43 185h113',11)
    +g(274,70,.87,31,shape('M0 0h54v181l-27 55-27-55Z',coral,9)+pen('M0 36h54 M0 181h54',8));
}
function scene() {
  if(notebook)return circ(432,258,213,'url(#dots)')+g(98,148,1.08,-13,memo())
    +g(404,30,1.18,11,rect(11,12,319,183,ink,30)+rect(0,0,319,183,coral,30,9)
    +shape('M47 178l-3 57 85-57',coral,9)+times(3,i=>circ(83+i*74,91,18,paper,5)))
    +g(332,196,1.06,5,memo())+star(78,78,45,coral)+star(823,372,48,ink);
  // Local bounds approximately 900 x 510.
  return circ(436,269,215,'url(#dots)') + g(39,126,1.12,-14,receipt())
    + g(515,19,0.96,13,member()) + g(343,6,1.15,9,calculator())
    + star(6,61,40,ink)+star(889,301,40,coral)+star(812,374,28,ink)
    + pen('M273 37l-16 -28M297 32l-1 -27 M250 57l-29 -13',9,ink);
}

// All user strings are escaped. Width estimates guide line breaks. Final
// rasterized ink bounds determine the scale and position of each line.
function checked(value, key, max, lines) {
  if(typeof value!=='string'||!value.trim()) throw Error(key+' 不能为空');
  const v=value.replace(/\r\n?/g,'\n').trim();
  if(/[\x00-\x09\x0b-\x1f\u202a-\u202e\u2066-\u2069]/u.test(v)) throw Error(key+' 含不支持的控制字符');
  if([...v].length>max||v.split('\n').length>lines) throw Error(`${key} 最多 ${max} 字、${lines} 行，请另起一页`);
  return v;
}
function units(str) {
  return [...str].reduce((sum,c)=>sum+(/^[0-9_]$/.test(c)?.61:/^[ .,:;!ilI]$/.test(c)?.3:/^[A-Za-z\-+$=×÷%]$/.test(c)?.72:1),0);
}
const words=notebook&&typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh-CN',{granularity:'word'}):null;
function wrapLine(str, capacity, isHeading=false) {
  const chars=[...str], rows=[];
  while(chars.length) {
    let len=1;
    while(len<chars.length && units(chars.slice(0,len+1).join(''))<=capacity) len++;
    if(len<chars.length) {
      const forbidden=/[、，。？！％！：；）〉》」”’…,.!?:;%)\]]/;
      const invalid=n=>forbidden.test(chars[n])||/[（《〈「“‘\[(]/.test(chars[n-1])||
        (/[a-zA-Z0-9_.]/.test(chars[n-1])&&/[a-zA-Z0-9_.]/.test(chars[n]));
      while(len>1 && invalid(len)) len--;
      if(chars.length-len===1 && len>4 && !invalid(len-1)) len--;
      if(isHeading&&words) {
        const text=chars.join('');
        const ends=new Set([...words.segment(text)].map(x=>[...text.slice(0,x.index)].length));
        for(const token of text.matchAll(/提示词|人工智能|大模型|工作流|小红书|公众号|多模态|\d+(?:个|条|种|步|次|篇|张)/gu)){
          const at=[...text.slice(0,token.index)].length;
          for(let j=1;j<[...token[0]].length;j++)ends.delete(at+j);
        }
        for(let n=len;n>=Math.max(2,len-3);n--){
          if(ends.has(n)&&!invalid(n)&&chars.length-n>=2){len=n;break;}
        }
      }
    }
    rows.push(chars.splice(0,len).join(''));
  }
  if(rows.join('')!==str) throw Error('文字分行校验未通过');
  return rows;
}
function heading(s, maxLines, maxSize, minSize, width, label) {
  const paras=s.split('\n');
  if(paras.some(p=>!p.trim())) throw Error(label+' 标题内请勿留空行');
  for(let size=maxSize;size>=minSize;size--) {
    const rows=paras.flatMap(p=>wrapLine(p, width/size,true));
    if(rows.length<=maxLines) return {rows,size};
  }
  throw Error(label+' 超出标题区域，请缩短标题');
}
function bodyLayout(text,w,h,maxSize,minSize, label) {
  const paragraphs=text.split('\n');
  // Prefer the author's line breaks over bigger letters and orphan units.
  const longest=Math.max(...paragraphs.map(units));
  if(longest*minSize<=w) maxSize=Math.min(maxSize,Math.floor(w/longest));
  for(let z=maxSize;z>=minSize;z--){
    const rows=[];
    let y=0;
    for (const p of paragraphs){
      if(!p.trim()){y+=z*.67;continue}
      const parts=wrapLine(p,w/z);
      for (const part of parts) {
        rows.push({part,y});
        y+=z*1.47;
      }
      y+=z*.17;
    }
    const height=rows.at(-1).y+z;
    if(height<=h)return {rows,size:z,height};
  }
  throw Error(label+' 内容排版过密，请拆为两页');
}
const type = (s,x,y,size,width,c,bold=false) => ({s,x,y,size,width,c,bold});
async function setLine({s,x,y,size,width,c,bold}) {
  const font=bold?'Lantinghei SC, PingFang SC, Hiragino Sans GB':'PingFang SC, Hiragino Sans GB';
  const sw=size*(bold?.005:.003);
  const mark=`<text xml:space="preserve" x="${size}" y="${size*1.3}" fill="${c}" stroke="${c}" stroke-width="${sw}" font-family="${font}" font-weight="${bold?900:500}" font-size="${size}">${esc(s)}</text>`;
  const w=Math.ceil(size*([...s].length*1.45+3)), h=Math.ceil(size*2);
  const raster=await sharp(Buffer.from(svg(w,h,mark))).extractChannel('alpha').raw().toBuffer();
  let l=w,t=h,r=-1,b=-1;
  for(let i=0;i<raster.length;i++)if(raster[i]) {
    const u=i%w, v=Math.floor(i/w);
    l=Math.min(l,u); r=Math.max(r,u); t=Math.min(t,v); b=Math.max(b,v);
  }
  if(r<l||l===0||r>=w-1||t===0||b>=h-1)throw Error('无法完整排印文字 '+s);
  const scale=Math.min(1,(width-2)/(r-l+1),(size+1)/(b-t+1));
  if(scale<.82)throw Error('整行过宽，请换行 '+s);
  return g(x-l*scale,y-t*scale+(size-(b-t+1)*scale)/2,scale,0,mark);
}
async function print(w,h,art,labels) {
  const content=(await Promise.all(labels.map(setLine))).join('');
  return sharp(Buffer.from(svg(w,h,texture+art+content))).png().toBuffer();
}
function headline(rows,size,x,y,w,base,accent,labels) {
  const gap=size*1.14;
  const depth=gap*(rows.length-1)+size;
  const lastWidth=Math.min(w,units(rows.at(-1))*size);
  const b=y+depth;
  rows.forEach((s,i)=>labels.push(type(s,x,y+i*gap,size,w,base,true)));
  return shape(`M${x-8} ${b-size*.15} l${lastWidth+13} -8 l-13 ${size*.23} L${x-12} ${b+size*.09} Z`,accent);
}
function wxCover(input) {
  const text=checked(input,'wx.cover',34,2);
  const {rows,size}=heading(text,2,182,68,1040,'公众号封面');
  const labels=[];
  let art=rect(0,0,1800,766,lemon)+brand(87,73,ink,lemon,1.12)+pen('M86 166H1713',4);
  const y=437-(size*1.14*(rows.length-1)+size)/2;
  art+=headline(rows,size,86,y,1040,ink,coral,labels);
  art+=g(1093,334,.69,-10,scene());
  return print(1800,766,art,labels);
}
function xhsCover(card,n) {
  const {rows,size}=heading(checked(card.title,'首图标题',36,3),3,205,81,921,'首图');
  const sub=checked(card.text,'首图副标题',45,2);
  const subtitle=heading(sub,2,60,37,920,'首图副标题');
  const labels=[];
  let art=rect(0,0,1080,1440,lemon)+header(1,n,lemon);
  const depth=size+(rows.length-1)*size*1.09, subHeight=subtitle.size*(1+(subtitle.rows.length-1)*1.25);
  const y=192+Math.max(0,(734-depth-subHeight-60)/2);
  rows.forEach((row,i)=>{
    const top=y+i*size*1.09;
    const last=i===rows.length-1;
    if(last) {
      const width=Math.min(930,units(row)*size);
      art+=shape(`M51 ${top-6} L${width+111} ${top-18} l-11 ${size+28} L59 ${top+size+12}Z`,ink);
    }
    labels.push(type(row,77,top,size,926,last?paper:ink,true));
  });
  const lastY=y+depth+44;
  subtitle.rows.forEach((s,i)=>labels.push(type(s,77,lastY+i*subtitle.size*1.25,subtitle.size,922,ink,false)));
  const artY=lastY+subHeight+31;
  const k=Math.min(1.03,(1410-artY)/559);
  art+=g(540-437*k,artY,k,0,scene());
  if(rows.length===3&&units(rows[1])*size<680) {
    const cy=y+size*1.58;
    art+=g(802,cy,.90,-9,pen('M0 32Q75 -67 151 -14M126 -59L161 -12L104 2',16,coral));
  }
  return print(1080,1440,art,labels);
}
function page(card,i,n) {
  const label='第 '+i+' 页';
  const title=checked(card.title,label+'标题',30,2);
  const text=checked(card.text,label+'正文',155,16);
  const final=i===n, dark=!final&&i%2===1;
  const bg=final?lemon:dark?ink:paper,fg=dark?paper:ink;
  const {rows,size}=heading(title,2,145,64,922,label);
  let art=rect(0,0,1080,1440,bg)+header(i,n,bg);
  const labels=[];
  const top=356-(size+(rows.length-1)*size*1.14)/2;
  art+=headline(rows,size,75,top,925,fg,dark?coral:final?coral:lemon,labels);
  const available=Math.min(...rows.map(row=>925-units(row)*size));
  const artKind=notebook?memo:/预约|时段|有效期/.test(title)?calendar:/次卡|办卡|会员/.test(title)?member:calculator;
  if(available>135){
    const k=Math.min(.56,(available-34)/(artKind===member?445:415));
    art+=g(985-(artKind===member?385:316)*k,355-(artKind===member?142:210)*k,k,10,artKind());
  }
  const w=929, x=69, y=578, bot=1344;

  const coupon=shape(`M0 0 H${w} V${bot-y} ${times(29,()=>`l-${w/58} 15 -${w/58} -15`)} Z`,paper,6);
  art+=g(x+16,y+18,1,0,shape(`M0 0 H${w} V${bot-y} H0Z`,dark?lemon:ink));
  art+=g(x,y,1,0,coupon);
  art+=dash(119,1241,830,ink,3)+barcode(123,1274,1.19,ink);
  art+=times(n,j=>circ(933-(n-1-j)*31,1293,9,j===i-1?coral:paper,3));
  if(final) {
    art+=g(405,561,1,-2,rect(0,0,261,48,coral)+times(15,j=>pen(`M${j*16} 45l18 -39`,3,lemon)));
  } else {
    art+=rect(105,551,114,44,ink,21)+rect(857,551,114,44,ink,21);
    art+=rect(123,563,78,18,lemon,8)+rect(875,563,78,18,lemon,8);
  }
  const layout=bodyLayout(text,825,559,final?64:77,40,label);
  const spare=559-layout.height;
  const extra=layout.rows.length<2?0:Math.min(layout.size*.7,spare/(layout.rows.length-1));
  layout.rows.forEach((row,j)=>row.y+=extra*j);
  const firstY=638+(spare-(layout.rows.length-1)*extra)/2;
  const split=layout.rows.findIndex((row,k)=>k&&row.y-layout.rows[k-1].y>layout.size*2+extra);
  if(split>0) art+=dash(122,firstY+(layout.rows[split].y+layout.rows[split-1].y+layout.size)/2,828,'#a5a3bc',3);
  const emph=final?-1:split===1?0:layout.rows.length-1;
  layout.rows.forEach(({part,y},k)=>{
    const yy=firstY+y;
    if(k===emph)art+=rect(111,yy+layout.size*.57,Math.min(847,units(part)*layout.size+17),layout.size*.49,lemon);
    labels.push(type(part,123,yy,layout.size,822,ink,emph===k));
  });
  return print(1080,1440,art,labels);
}

// 公众号贴图 has a separate editorial layout. A run of lines separated by
// full-width bars (｜) represents a table including its own header row.
const white='#ffffff';
const [pine,jade,mint,tint,lime]=notebook?['#18254c','#4453be','#e2e8ff','#f5f6ff','#ffdc70']:['#063e33','#008557','#d7f6e6','#f1faf5','#acff87'];
function wxIllustration(title, text) {
  if(notebook)return g(780,233,.67,7,memo());
  const strip=rect(0,0,262,190,white,24,8,pine);
  const tick=pen('M0 16l16 14 27 -32',10,pine);
  if(/预约本|日历|时段|周六/.test(title)) {
    return g(795,258,.75,8,
      rect(12,14,263,196,jade,24)+strip
      +shape('M0 60V24Q0 0 24 0H238Q262 0 262 24V60Z',lime,8,pine)
      +times(3,j=>rect(48+73*j,-22,18,54,white,9,6,pine))
      +times(8,j=>rect(22+j%4*58,79+Math.floor(j/4)*53,42,36,mint,5))
      +circ(217,149,33,lime,6,pine)+g(201,139,.73,0,tick));
  }
  if(text.includes('____')) {
    return g(791,233,.81,9,
      rect(12,9,204,222,jade,13)+rect(0,0,204,222,white,13,7,pine)
      +rect(44,-16,116,43,lime,13,7,pine)
      +times(3,j=>g(27,58+53*j,1,0,rect(0,0,28,28,mint,5,4,pine)+pen('M53 14h86',6,pine)))
      +g(31,60,.52,0,tick)+g(31,113,.52,0,tick)
      +g(198,25,1,28,shape('M0 0h36v129L18 163L0 129Z',lime,6,pine)+pen('M0 24h36M0 129h36',6,pine)));
  }
  return g(788,265,.77,-9,
    g(17,-10,1,21,rect(0,0,246,154,jade,20,7,pine)+rect(0,27,246,26,pine))
    +rect(0,0,246,154,lime,20,7,pine)+rect(28,25,46,34,white,6,5,pine)
    +times(5,j=>circ(36+j*43,111,13,white,4,pine))
    +g(23,103,.57,0,tick)+g(66,103,.57,0,tick)
    +circ(212,46,47,white,6,pine)
    +pen('M194 23l18 22 18 -22 M193 46h38 M193 58h38 M212 48v25',6,pine));
}
function wxBlock(labels, str, y, h, max, label, strong=false) {
  if(!str.trim()) return;
  const plan=bodyLayout(str,920,h,max,36,label);
  const top=y+(h-plan.height)/2;
  for(const row of plan.rows)labels.push(type(row.part,76,top+row.y,plan.size,922,pine,strong));
}
function wxGrid(text, labels, label) {
  const lines=text.split('\n');
  const start=lines.findIndex(l=>l.includes('｜'));
  let end=start;
  while(lines[end]?.includes('｜')) end++;
  const rows=lines.slice(start,end).map(l=>l.split('｜').map(s=>s.trim()));
  const n=rows[0].length;
  if(n<2||n>4||rows.length<2||rows.length>7||lines.slice(end).some(l=>l.includes('｜'))||
      rows.some(r=>r.length!==n||r.some(c=>!c))) throw Error(label+' 表格需要连续的 2 至 7 行，每行 2 至 4 列，不允许空格子');
  const head=lines.slice(0,start).join('\n').trim(),foot=lines.slice(end).join('\n').trim();
  const y=head?656:541, bottom=foot?1128:1296;
  const rowHeight=(bottom-y)/rows.length;
  const widths=rows[0].map((_,j)=>Math.max(...rows.map(r=>units(r[j]))));
  const margin=25;
  const font=Math.floor(Math.min(64,rowHeight*.55,(936-n*2*margin)/widths.reduce((a,b)=>a+b)));
  if(font<34)throw Error(label+' 表格列宽不足，请缩短单元格');
  const extra=(936-widths.reduce((total,v)=>total+v*font,0))/n;
  let art=rect(72,y,936,rowHeight,pine);
  wxBlock(labels,head,497,133,54,label,true);
  rows.forEach((cells,k)=>{
    const yy=y+k*rowHeight;
    if(k)art+=rect(72,yy,936,rowHeight,k%2?tint:mint);
    if(k)art+=pen('M72 '+yy+'h936',2,'#b1dfc7');
    let left=72;
    cells.forEach((value,j)=>{
      const w=widths[j]*font+extra;
      const size=k?font:Math.round(font*.86);
      const x=left+Math.max(14,(w-size*units(value))*.5);
      labels.push(type(value,x,yy+(rowHeight-size)/2,size,left+w-x-12,k?pine:white,k>0));
      left+=w;
    });
  });
  wxBlock(labels,foot,1150,160,48,label);
  return art;
}
function wxNotes(text, labels, label) {
  const blocks=text.split(/\n\s*\n/);
  const fillIn=text.includes('____');
  if(fillIn||blocks.length<2||blocks.length>3){
    const layout=bodyLayout(text,920,746,65,39,label);
    const space=746-layout.height, extra=Math.min(51,space/Math.max(1,layout.rows.length-1));
    const top=548+(space-(layout.rows.length-1)*extra)*.5;
    layout.rows.forEach((r,j)=>labels.push(type(r.part,76,top+r.y+extra*j,layout.size,923,pine,j===0&&!fillIn)));
    return pen('M74 506H1006',6,jade)+pen('M74 517H1006',2,jade);
  }
  const first=bodyLayout(blocks[0],843,174,74,40,label);
  const h=first.height+81;
  let art=rect(72,523,936,h,mint)+rect(72,523,10,h,jade);
  for (const r of first.rows)labels.push(type(r.part,116,564+r.y,first.size,840,pine,true));
  const rest=bodyLayout(blocks.slice(1).join('\n\n'),920,736-h,64,38,label);
  const extra=Math.min(32,(736-h-rest.height)/Math.max(1,rest.rows.length-1));
  const top=580+h+(736-h-rest.height-extra*(rest.rows.length-1))/2;
  rest.rows.forEach((r,j)=>{
    const y=top+r.y+j*extra;
    const gap=j&&r.y-rest.rows[j-1].y>rest.size*2;
    if(gap)art+=pen('M75 '+(y-rest.size*.72)+'H1005',2,'#a4d9bf');
    labels.push(type(r.part,76,y,rest.size,920,pine));
  });
  return art;
}
function wxPicture(card,i,n) {
  const label='公众号贴图第 '+i+' 页';
  const title=checked(card?.title,label+'标题',30,2);
  const text=checked(card?.text,label+'正文',195,16);
  const labels=[];
  const {rows,size:maxSize}=heading(title,2,121,53,922,label);
  const artSize=Math.floor(664/Math.max(...rows.map(units)));
  const artFits=artSize>=89;
  const size=artFits?Math.min(artSize,maxSize):maxSize;
  const top=316-(size+(rows.length-1)*size*1.19)/2;
  let art=rect(0,0,1080,1440,white)+rect(0,0,1080,19,jade);
  art+=brand(73,70,pine,white,.92);
  art+=pen('M74 153H1006',3,pine);
  if(n>1) labels.push(type(num(i)+' / '+num(n),837,72,42,171,pine,true));
  rows.forEach((s,j)=>labels.push(type(s,72,top+j*size*1.19,size,artFits?694:928,j?jade:pine,true)));
  if(artFits)art+=wxIllustration(title,text);
  art+=text.includes('｜')?wxGrid(text,labels,label):wxNotes(text,labels,label);
  art+=rect(74,1366,932,8,mint)+rect(74,1366,932*(i/n),8,jade);
  return print(1080,1440,art,labels);
}

return async function renderSet(input,out) {
  const results=[];
  const onlyPictures=input?.wxpic!==undefined&&input.wx===undefined&&input.xhs===undefined;
  if(!onlyPictures) {
    const cards=input?.xhs?.cards;
    if(!Array.isArray(cards)||cards.length<1||cards.length>18) throw Error('xhs.cards 需要 1 至 18 张图文');
    results.push(['wx.png',await wxCover(input?.wx?.cover)],['01.png',await xhsCover(cards[0],cards.length)]);
    for(let i=1;i<cards.length;i++) results.push([num(i+1)+'.png',await page(cards[i],i+1,cards.length)]);
  }
  if(input?.wxpic!==undefined){
    const pictures=input.wxpic?.cards;
    if(!Array.isArray(pictures)||pictures.length<1||pictures.length>20)throw Error('wxpic.cards 需要 1 至 20 张贴图');
    for(let i=0;i<pictures.length;i++)results.push(['wxpic-'+num(i+1)+'.png',await wxPicture(pictures[i],i+1,pictures.length)]);
  }
  fs.mkdirSync(out,{recursive:true});
  // Avoid mixing cards from a previous, longer edition into today's export.
  const extra=fs.readdirSync(out).filter(f=>(
    (!onlyPictures&&/^\d\d\.png$/.test(f))||(input.wxpic!==undefined&&/^wxpic-\d\d\.png$/.test(f))
  )&&!results.some(([a])=>a===f));
  if(extra.length)throw Error('输出目录含其他期次的卡片，请使用空目录');
  for(const [file,png] of results) fs.writeFileSync(path.join(out,file),png);
  return results.map(([file])=>path.join(out,file));
}
}
function render(input,out){return renderer(input?.visualStyle==='notebook')(input,out)}
module.exports={render};
if(require.main===module) (async()=>{
  const [input,output]=process.argv.slice(2);
  if(!input||!output) throw Error('用法 node tools/render.cjs <input.json> <outdir>');
  const result=await render(JSON.parse(fs.readFileSync(input,'utf8')),output);
  console.log(result.join('\n'));
})().catch(err=>{console.error(err.message);process.exitCode=1});
