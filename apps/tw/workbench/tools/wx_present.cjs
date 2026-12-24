'use strict';
// Kimi calls this in its existing, verified, official editor. No files, URLs or cookies.
const net=require('node:net'),path=require('node:path');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function send(op,png){
  const id=path.basename(process.cwd());
  if(!/^[0-9a-f]{24}$/.test(id)) throw Error('不在发布任务目录');
  return new Promise((resolve,reject)=>{
    const [port,key]=JSON.parse(require('node:fs').readFileSync(path.join(__dirname,'../runtime/wx-channels',id+'.sock'),'utf8'));const s=net.connect(port,'127.0.0.1');
    let msg='';
    s.setTimeout(5000,()=>s.destroy(Error('运营台没有响应')));
    s.on('connect',()=>s.end(Buffer.concat([Buffer.from(key+'\n'+op+'\n'),png||Buffer.alloc(0)])));
    s.on('error',reject);s.on('data',b=>msg+=b);
    s.on('end',()=>resolve(msg));
  });
}
async function watch(inspect,refresh){
  // inspect must return only the visible publication verification region as PNG.
  let refreshed=false,seen=false;
  for(let i=0;i<300;i++){
    const status=await send('ping');
    if(status==='stop')return 'stop';
    const data=await inspect();
    if(!data||!['waiting','expired','scanned','closed','blocked'].includes(data.state)){
      await send('blocked');return 'blocked';
    }
    if(data.state==='closed'||data.state==='blocked'){
      await send(data.state);return data.state;
    }
    if(data.state==='scanned'){
      seen=true; await send('scanned');
    }else if(data.state==='expired'||status==='refresh'){
      await send('expired');
      if(seen||refreshed||!refresh)return 'expired';
      refreshed=true;
      if(!await refresh())return 'expired';
      await wait(1800);continue;
    }else if(!seen){
      const buf=data.png;
      if(!Buffer.isBuffer(buf)||buf.length>400000){await send('blocked');return 'blocked'}
      if(await send('image',buf)!=='ok')return 'stop';
    }
    await wait(2000);
  }
  await send('checking');return 'checking';
}
module.exports={watch,send};

// Adapter for an already attached automation page. Caller supplies the exact
// visible dialog, QR locator and a check of the current account and draft.
async function publication(page,dialog,qr,sameDraft,refreshButton){
  async function inspect(){
    if(new URL(page.url()).origin!=='https://mp.weixin.qq.com')return {state:'blocked'};
    if(!await dialog.isVisible())return {state:'closed'};
    const text=await dialog.innerText({timeout:2000});
    if(!/微信验证|安全验证/.test(text)||/登录|预览|扫码关注/.test(text)||!await sameDraft())return {state:'blocked'};
    if(/已扫码|扫码成功|扫描成功|已扫描|已验证|等待手机确认/.test(text))return {state:'scanned'};
    if(/已失效|已过期|二维码过期/.test(text))return {state:'expired'};
    if(await qr.count()!==1||!await qr.isVisible())return {state:'blocked'};
    const inDialog=await dialog.boundingBox(),b=await qr.boundingBox();
    if(!b||!inDialog||b.x<inDialog.x||b.y<inDialog.y||b.x+b.width>inDialog.x+inDialog.width||b.y+b.height>inDialog.y+inDialog.height)return {state:'blocked'};
    return {state:'waiting',png:await qr.screenshot({type:'png',timeout:2500})};
  }
  return watch(inspect,async()=>{
    if(!refreshButton||!await refreshButton.isVisible()||!await sameDraft()||!await dialog.isVisible()||new URL(page.url()).origin!=='https://mp.weixin.qq.com')return false;
    if(!/刷新|重新获取/.test((await refreshButton.innerText()).trim()))return false;
    await refreshButton.click({timeout:2000});return true;
  });
}
module.exports.publication=publication;
