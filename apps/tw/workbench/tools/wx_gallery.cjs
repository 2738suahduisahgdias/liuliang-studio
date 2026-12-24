'use strict';
// Kimi invokes this in one verified WeChat picture job. No save or publish operations.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// Serialized into the current WebBridge tab. Keep the page side self-contained.
function galleryPage(op, token, title, account, body) {
  const fail = error => ({error});
  if (location.origin !== 'https://mp.weixin.qq.com' || window !== window.top) return fail('site');
  const visible = el => {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    for (let p=el;p;p=p.parentElement) {
      const style = getComputedStyle(p);
      if (style.display==='none' || style.visibility==='hidden' || style.opacity==='0' || p.hidden) return false;
    }
    return true;
  };
  const all = (root,q) => Array.from(root.querySelectorAll(q));
  const text = e => e.textContent.replace(/\s+/g,'');
  if (op==='enter') {
    if (!document.body.innerText.includes(account) || !document.body.innerText.includes('草稿箱') ||
        document.querySelector('.image-selector,.appmsg_editor')) return fail('account');
    const items = all(document.body,'a,button,li,div,span,[role=button]').filter(el =>
      visible(el) && text(el)==='贴图' && !el.closest('[contenteditable=true],article,table'));
    const unique = items.filter(el=>!items.some(child=>child!==el && el.contains(child)));
    if (unique.length!==1) return fail('entry');
    const entry=unique[0].closest('.new-creation__menu-item') || unique[0];
    entry.click();
    return {entered:true};
  }
  // A hidden article uploader can precede the real one. Never select by document order.
  if (!document.body.innerText.includes(account)) return fail('account');
  const roots = all(document,'.image-selector').filter(visible);
  if (roots.length!==1) return fail('gallery');
  const root = roots[0];
  if (root.closest('.rich_media_content,.ProseMirror,[contenteditable=true]')) return fail('gallery');
  const inline = all(document,'img.js_insertlocalimg,.rich_media_content img.rich_pages,.ProseMirror img.rich_pages').length;
  if (inline && op!=='probe') return fail('inline');
  const titles = all(document,'.title-editor__input .ProseMirror,[contenteditable=true][data-placeholder*="标题"],input.js_title,textarea.js_title,[contenteditable=true].js_title').filter(visible);
  if (titles.length>1) return fail('title');
  const actual = titles.length ? (titles[0].value ?? titles[0].innerText).trim() : '';
  if ((actual && actual!==title) || (['verify','probe'].includes(op) && actual!==title)) return fail('title');
  if (op==='verify' && typeof body==='string') {
    const editor=all(document,'.share-text__input .ProseMirror').filter(visible);
    if (editor.length!==1 || editor[0].innerText.replace(/\r\n?/g,'\n').trim()!==body) return fail('body');
  }
  // The main preview repeats the selected photo and both arrows may have SVG backgrounds.
  // Count only sortable thumbnails, including those scrolled outside the strip.
  const items = all(root,'.image-selector__bottom-list-item').filter(el=>
    visible(el) && !el.closest('.image-selector__add,.image-selector__preview'));
  const loaded = el => getComputedStyle(el).backgroundImage.includes('url(') ||
    all(el,'img').some(img=>img.complete && img.naturalWidth>0 && visible(img));
  const count = items.filter(loaded).length;
  if (!items.length && all(root,'.image-selector__preview-center-img img,.image-selector__item,[class*="image-selector__list-item"]').some(visible))
    return op==='poll' ? {count:0,busy:true,inline} : fail('occupied');
  const busy = all(root,'[aria-busy=true],.uploading,.weui-desktop-loading,.webuploader-progress').some(visible)
    || items.length>count || /上传中|处理中/.test(root.innerText);
  if (/上传失败|上传出错|重新上传|格式不支持/.test(root.innerText)) return fail('failed');
  if (op==='probe') {
    // A read-only observation of an earlier failed page is never an upload target.
    if (!inline || busy || count || items.length) return fail('occupied');
    return {inline,count,busy};
  }
  if (op==='arm') {
    if (count || items.length || busy) return fail('occupied');
    const adds=all(root,'.image-selector__add').filter(visible);
    if (adds.length!==1) return fail('add');
    const wrappers=all(adds[0],'.pop-opr__group-select-image .weui-desktop-upload .js_upload_btn_container')
      .filter(w=>all(w,'.webuploader-pick').some(button=>text(button)==='本地上传'));
    if (wrappers.length!==1) return fail('wrapper');
    // The native input itself is transparent. Its visible owner and exact menu identify it.
    const inputs=all(wrappers[0],'input[type="file"][multiple]:not(:disabled)')
      .filter(el=>/(image\/(png|\*)|\.png)/i.test(el.accept));
    if (inputs.length!==1 || inputs[0].files.length) return fail('input');
    inputs[0].setAttribute('data-ll-gallery',token);
    root.setAttribute('data-ll-root',token);
    return {armed:true,count:0};
  }
  if (op==='poll' && root.getAttribute('data-ll-root')!==token) return fail('changed');
  if (op==='clear') {
    for (const el of all(root,'input[data-ll-gallery]')) {
      if (el.getAttribute('data-ll-gallery')===token) el.removeAttribute('data-ll-gallery');
    }
    if (root.getAttribute('data-ll-root')===token) root.removeAttribute('data-ll-root');
  }
  return {count,busy,inline};
}

const messages = {
  body:'重开的贴图说明或分段与原稿不一致',site:'请先核对公众号后台页面',account:'未能从当前页面核实目标公众号',entry:'创作首页没有唯一可见的贴图入口',
  gallery:'未定位到唯一可见的贴图图片区',inline:'检测到正文插图，请保留原页并核对同名草稿',
  title:'当前编辑页标题与本稿不符',occupied:'图片区已有内容或正在上传，请先核对原稿，未重复上传',
  add:'未找到贴图区域的添加入口',wrapper:'没有找到贴图区域专属的本地上传菜单',
  input:'贴图菜单的多图选择框不可用',changed:'贴图区域已经变更，请核对原页，未重传',
  failed:'微信提示图片上传失败，请核对原页'
};
const selector = token => '.image-selector[data-ll-root="'+token+'"] .image-selector__add .pop-opr__group-select-image .weui-desktop-upload .js_upload_btn_container input[type="file"][multiple][data-ll-gallery="'+token+'"]';

async function execute({mode, manifest:m, files, page, upload, event, pause, token, reserve, attempts=75}) {
  const inspect = async op => {
    const value = await page(op,token,m.title,m.account);
    if (!value || value.error) {
      if (value?.error==='inline') event('wrong');
      throw Error(messages[value?.error] || '无法读取当前贴图区域');
    }
    return value;
  };
  if (mode==='probe') {
    if (!Number.isSafeInteger(m.failedTab) || m.failedTab<=0) throw Error('未匹配上次错误页');
    const v=await inspect('probe');
    if (v.count!==0 || v.busy!==false || v.inline!==m.images) throw Error('旧页与上次错误记录不符');
    return {oldPage:true,inline:v.inline,count:0};
  }
  if (mode==='enter') {
    const value=await inspect('enter');
    if (value.entered!==true) throw Error('未确认贴图入口');
    event('enter');
    return {entered:true};
  }
  if (!['upload','verify'].includes(mode)) throw Error('无效的操作');
  if (mode==='upload') {
    const result=await inspect('arm');
    if (result.armed!==true || result.count!==0) throw Error('未锁定空白贴图图片区');
    event('editor');
  }
  try {
    if (mode==='upload') {
      reserve();
      event('upload');
      const result=await upload(selector(token),files);
      if (result?.success!==true || result.fileCount!==m.images) throw Error('浏览器未确认本批原图，请核对原页，未重传');
      event('received',m.images);
    }
    let last=-1, ready=0;
    for (let i=0;i<attempts;i++) {
      const v=await inspect(mode==='upload'?'poll':'verify');
      if (!Number.isInteger(v.count) || v.count<0 || v.count>m.images || v.inline!==0) throw Error('图片位置或数量不符');
      if (last!==v.count) {last=v.count;event('gallery',last);}
      ready=v.count===m.images && v.busy===false ? ready+1 : 0;
      if (ready===2) {
        event(mode==='upload'?'galleryReady':'galleryReopened',last);
        return {area:'newspic',count:last,inline:0,version:m.version,mode};
      }
      await pause();
    }
    throw Error('贴图区域尚未确认全部缩略图，已看到 '+last+' / '+m.images+' 张，请核对原页，未重传');
  } finally {
    if (mode==='upload') await inspect('clear').catch(()=>{});
  }
}

function originals(folder,m) {
  if (m.platform!=='wechat_mp' || m.account!=='老刘带你搞流量' || !m.title ||
      !Number.isInteger(m.images) || m.images<1 || m.images>20 ||
      m.files?.length!==m.images+1 || m.files[0]!=='公众号贴图.txt') throw Error('不是本次贴图清单');
  return Array.from({length:m.images},(_,i)=>{
    const name='wxpic-'+String(i+1).padStart(2,'0')+'.png';
    const file=path.join(folder,name);
    if (m.files[i+1]!==name || !fs.lstatSync(file).isFile() || sha(fs.readFileSync(file))!==m.sha256?.[name])
      throw Error('原图顺序或校验值不一致');
    return file;
  });
}
function bridge(session) {
  return async (action,args) => {
    const res=await fetch('http://127.0.0.1:10086/command',{
      method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
      signal:AbortSignal.timeout(action==='upload'?120000:65000),
      body:JSON.stringify({action,args,session})
    });
    if (!res.ok) throw Error('Kimi 浏览器连接不可用，请保留现场');
    const envelope=await res.json();
    if (envelope.ok!==true) throw Error('Kimi 浏览器未完成操作，请检查当前任务页和扩展权限');
    return envelope.data;
  };
}

async function run(folder,mode,session,send) {
  if (!['probe','enter','upload','verify'].includes(mode) || !/^[\w.-]{1,100}$/.test(session||'')) throw Error('请传入本次任务的操作和 Kimi 会话名');
  const manifest=JSON.parse(fs.readFileSync(path.join(folder,'发布清单.json'),'utf8'));
  const files=originals(folder,manifest);
  const policy=manifest.galleryPolicy;
  if (mode!=='verify' && ((policy && policy!=='search') || fs.existsSync(path.join(folder,'核验结果.json')) ||
      fs.existsSync(path.join(folder,'贴图重开.json')) || fs.existsSync(path.join(folder,'仅存草稿回执.json'))))
    throw Error('已有草稿或选图记录，只能重开核验，不允许重复上传');
  if (policy && mode==='verify') {
    const txt=fs.readFileSync(path.join(folder,manifest.files[0]));
    if (sha(txt)!==manifest.sha256[manifest.files[0]]) throw Error('贴图文案已经变化');
    const [title,...body]=txt.toString('utf8').replace(/\r\n?/g,'\n').split('\n');
    if (title!==manifest.title) throw Error('标题与清单不符');
    manifest.expectedBody=body.join('\n').trim();
  }
  const token=crypto.randomBytes(16).toString('hex');
  const event=(step,count)=>fs.appendFileSync(path.join(folder,'贴图进度.jsonl'),JSON.stringify({at:new Date().toISOString(),step,count})+'\n');
  const page=async (...args)=>{
    if (args[0]==='verify' && policy)args.push(manifest.expectedBody);
    const code='JSON.stringify(('+galleryPage.toString()+')(...'+JSON.stringify(args)+'))';
    const data=await send('evaluate',{code});
    const value=data?.value ?? data;
    return typeof value==='string'?JSON.parse(value):value;
  };
  const upload=(selector,files)=>send('upload',{selector,files});
  const reserve=()=>{
    const receipt=JSON.stringify({version:manifest.version,files:manifest.files.slice(1)});
    if (policy) {
      // One atomic reservation per account and batch across clicks and restarted CLI workers.
      const key=sha(JSON.stringify([manifest.account,manifest.files.slice(1).map(n=>manifest.sha256[n]).sort()]));
      const dir=path.resolve(folder,'../../贴图批次');
      fs.mkdirSync(dir,{recursive:true});
      fs.writeFileSync(path.join(dir,key+'.json'),receipt,{flag:'wx'});
    }
    fs.writeFileSync(path.join(folder,'贴图选图记录.json'),receipt,{flag:'wx'});
  };
  const pause=()=>new Promise(resolve=>setTimeout(resolve,1200));
  const result=await execute({mode,manifest,files,page,upload,event,pause,token,reserve});
  if (['upload','verify'].includes(mode)) {
    const file=mode==='upload'?'贴图图片区.json':'贴图重开.json';
    fs.writeFileSync(path.join(folder,file),JSON.stringify(result));
  }
  return result;
}

module.exports={galleryPage,selector,execute,originals,run};
if (require.main===module) {
  const [mode,session]=process.argv.slice(2);
  run(process.cwd(),mode,session,bridge(session)).then(r=>console.log(JSON.stringify(r))).catch(err=>{
    console.error(err.code==='EEXIST'?'本次任务已选过文件，请核对原页，禁止自动重传':
      /^[\u4e00-\u9fff]/.test(err.message)?err.message:'贴图操作未完成，请在原任务页核实，未自动重试');
    process.exitCode=1;
  });
}
