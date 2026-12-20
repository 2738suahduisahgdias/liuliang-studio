// Limit local file access to the user's current selection. No server paths in requests.
const endpoint = '/liuliang/films';
export type TravelInput = { media: Blob[]; clips: {index:number;slot:number}[] };

export async function inspectSources(sources:{file?:File}[],shots:(HTMLVideoElement | HTMLImageElement)[],
                  signal: AbortSignal, notice:(s:string)=>void, music:string|File): Promise<TravelInput>{
  const media:Blob[]=[],clips:TravelInput['clips']=[],seen=new Map<File|string,number>();
  if(music instanceof File)media.push(music);
  else{
  const track=await fetch(music,{signal,redirect:'error'});
  if(!track.ok)throw Error("未能读取本次独立配乐。");
  media.push(await track.blob());
  }
  for(let i=0;i<shots.length;i++){
    const shot=shots[i],file=sources[i]?.file;
    if(!(shot instanceof HTMLVideoElement))continue;
    signal.throwIfAborted();
    const key=file||shot.src;
    if(!seen.has(key)){
      notice("正在整理第 "+(i+1)+" 段原片和声画时码…");
      let data:Blob;
      if(file)data=file;
      else{
        const src=new URL(shot.src);
        if(src.origin!==location.origin || !src.pathname.startsWith('/assets/yingxu-travel-fx/'))throw Error("请重新选择本机视频。");
        const response=await fetch(src,{signal,redirect:'error'});
        if(!response.ok)throw Error("未读取到这段素材。");
        data=await response.blob();
      }
      seen.set(key,media.length);media.push(data);
    }
    clips.push({index:seen.get(key)!,slot:i});
  }
  if(!clips.length)throw Error("缺少可核对的动态原件，只能预览。");
  return {media,clips};
}

export async function downloadVerified(file:Blob,title:string,coast:boolean,signal:AbortSignal,bundle?:TravelInput){
  signal.throwIfAborted();
  if(!bundle)throw Error('缺少本次原片或分轨。请重新选择。');
  const meta=await fetch(endpoint,{cache:'no-store',redirect:'error',signal});
  if(!meta.ok)throw Error("本机视听核验未连接。");
  const {csrf}=await meta.json();
  if(!csrf)throw Error("请刷新工作台后重试。");
  const files=[file,...bundle.media];
  const raw=new TextEncoder().encode(JSON.stringify({version:2,sizes:files.map(x=>x.size),clips:bundle.clips}));
  const len=new ArrayBuffer(4);new DataView(len).setUint32(0,raw.length);
  const body=new Blob([len,raw,...files],{type:'application/octet-stream'});
  if(body.size>2*1024**3)throw Error("本机核验文件合计超过 2 GB，仅可预览。");
  const response=await fetch(endpoint+'/travel-check',{method:'POST',body,cache:'no-store',redirect:'error',signal,
    headers:{'X-CSRF-Token':csrf,'X-LL-Travel':coast?'coast':'pairs','X-LL-Video-Read':'travel-six-v2'}});
  const result=await response.json();
  if(!response.ok||result.ok!==true||result.stage!=='final')throw Error(result.error||"六项验收未通过，未开放下载。");
  const bytes=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  const fingerprint=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  if(result.sha256!==fingerprint)throw Error("视频与核验记录不一致，请重新导出。");
  signal.throwIfAborted();
  const a=document.createElement('a');
  const url=URL.createObjectURL(file);
  a.href=url;a.download=title+Date.now()+(file.type.startsWith("video/mp4")?".mp4":".webm");a.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),60000);
}
