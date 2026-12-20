// A consent applies to one user-initiated export, never to preview or to the next cut.
const endpoint = '/liuliang/films';
type Mode = 'pairs' | 'coast' | 'source';

async function inspect(file: Blob, mode: Mode, signal: AbortSignal) {
  signal.throwIfAborted();
  const meta = await fetch(endpoint, {cache:'no-store', redirect:'error',signal});
  if (!meta.ok) throw Error("本机视听核验未连接，请重新打开工作台。");
  const {csrf} = await meta.json();
  if (!csrf) throw Error("请刷新工作台后重试。");
  const response = await fetch(endpoint+'/travel-check', {
    method:'POST', body:file, cache:'no-store',redirect:'error', signal,
    headers:{'X-CSRF-Token':csrf,'X-LL-Travel':mode,'X-LL-Video-Read':'travel-proxies-v1'},
  });
  const result=await response.json();
  if(!response.ok || result.ok !== true || result.stage !== (mode==='source'?'source':'final'))
    throw Error(result.error || "视听核验未通过，未开放下载。");
  if(mode!=='source'){
    const bytes=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    const fingerprint=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    if(result.sha256!==fingerprint) throw Error("视频与核验记录不一致，请重新导出。");
  }
  signal.throwIfAborted();
}

export async function inspectSources(sources: {file?:File}[], shots: (HTMLVideoElement | HTMLImageElement)[],
                                     signal: AbortSignal, notice:(s:string)=>void) {
  const seen=new Set<File|string>();
  for(let i=0;i<shots.length;i++){
    const shot=shots[i], file=sources[i]?.file;
    if(!(shot instanceof HTMLVideoElement))continue;
    signal.throwIfAborted();
    const key=file || shot.src;
    if(seen.has(key)) continue;
    seen.add(key);
    notice("正在核对第 "+(i+1)+" 段入选视频的画面和原声…");
    let data:Blob;
    if(file)data=file;
    else{
      const src=new URL(shot.src);
      if(src.origin!==location.origin || !src.pathname.startsWith('/assets/yingxu-travel-fx/'))
        throw Error("请重新选择本机视频。");
      const response=await fetch(src,{signal,redirect:'error'});
      if(!response.ok)throw Error("未读取到这段素材。");
      data=await response.blob();
    }
    await inspect(data,'source',signal);
  }
}

export async function downloadVerified(file:Blob, title:string, coast:boolean, signal:AbortSignal){
  await inspect(file,coast?'coast':'pairs',signal);
  signal.throwIfAborted();
  const a=document.createElement('a');
  const url=URL.createObjectURL(file);
  a.href=url;
  a.download=title+Date.now()+(file.type.startsWith("video/mp4")?".mp4":".webm");
  a.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),60000);
}
