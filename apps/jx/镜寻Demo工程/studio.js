// Production actions shared by the inspector, script editor and feature map.
const opRequest=(name,params={})=>postLocal('/ops/'+name,params)
function textHit(r){
 const a=find(r.v)
 if(!a)return
 const [id]=a.frames.reduce((b,x)=>Math.abs(x[1]-r.t)<Math.abs(b[1]-r.t)?x:b)
 return {...a,id,t:r.t,evidenceTime:r.t,why:r.kind+' · '+r.body}
}
function reviewControls(clip=false){
 if(clip){
  if(inventory.ll8Configured===false)return '<p>放行完整草稿前，请先配置 JX_LL8_DIR 和统一制作入口。分镜、转写和文字识别仍可使用。</p>'
  return '<div class="av-review"><p>仅可放行统一制作入口已登记、已验收的完整草稿。请先将入点和出点设为全片。</p>'+
   '<label class="check"><input type="checkbox" id="avOnceClip" autocomplete="off">授权本次核验制作记录并放行完整草稿</label>'+
   '<p id="avStatusClip" role="status"></p>'+btn('放行完整草稿','runTool:export','','line')+'</div>'
 }
 if(!live)return '<p id="avStatus" role="status">研究清单可直接导出。核验视频需先进入本机个人空间。</p>'
 return '<div class="av-review"><label class="check"><input type="checkbox" id="avOnce" autocomplete="off">允许本次将所选原片区间的画面和原声代理发给 AI 模型核验，可能消耗额度。</label><p id="avStatus" role="status">仅限获准外传的素材。未授权时可预览和研究。</p></div>'
}
function takeConsent(clip=false){
 const suffix=clip?'Clip':'',el=$('#avOnce'+suffix),status=$('#avStatus'+suffix)
 if(!live||!el?.checked){
  const message=el?'请先勾选本次核验授权。':'请先在本机配置视听核验组件，研究清单可直接导出。'
  if(status)status.textContent=message
  flash(message);el?.focus();return false
 }
 el.checked=false
 return true
}
let reviewingCuts=false
async function reviewedCuts(cuts,done){
 const videos=cuts.filter(c=>!trackMap.has(c.v))
 if(!videos.length)return done()
 if(reviewingCuts)return flash('正在核验当前选片')
 if(!takeConsent())return
 const status=$('#avStatus'),stamp=()=>JSON.stringify([S.project,project(),S.rights])
 const initial=stamp(),ranges=videos.map(({v,a,b})=>({v,a,b}))
 const unchanged=()=>{if(!status?.isConnected||initial!==stamp())throw Error('选片或项目已变化，请重新核验')}
 reviewingCuts=true
 try{
  for(const [i,segment] of ranges.entries()){
   unchanged()
   status.textContent='正在核对画面与原声，片段 '+(i+1)+' / '+ranges.length
   const result=await opRequest('review',{...segment,avConsent:true})
   if(result.reviewed!==true||result.stage!=='source')throw Error('没有取得有效视听核验记录')
  }
  unchanged()
  status.textContent='本次 '+ranges.length+' 段原片的画面与声音已核验，剪辑后需另做成片验收。'
  done()
 }catch(e){
  const msg='未交付。'+(e.data?.error||e.message||'视听核验失败')
  if(status)status.textContent=msg
  flash(msg)
 }finally{reviewingCuts=false}
}
function analysisPanel(a){
 if(a.local||!live)return banner('请先将原片加入本机视频库')
 return '<h3>分析当前选区</h3><strong id="analysisRange"></strong><p>可调整上方入点和出点。单次最长 30 分钟。</p>'+
 (a.path?.split('/').pop()==='草稿'?reviewControls(true):'')+'<div class="actions">'+[['shots','检测分镜与质量'],...(a.path?[['refine','逐秒建索引']]:[]),['speech','转写对白'],['ocr','识别画面文字'],['sub','导入字幕'],['list','查看已存结果']].map(([k,t])=>btn(t,'runTool:'+k,'','line')).join('')+
 btn('核对人物与标签','aiManage:'+a.v,'','line')+'</div><p>分镜按每秒两帧估计，文字每次最多抽取 180 帧。转写和识别结果可搜索，错误请对照原片。</p><strong id="analysisLast"></strong><div id="evidence" role="status"></div>'+
 block('离线预览','在库所在硬盘生成低分辨率副本，原片不变。',btn('生成预览','extra:cache','','line')+btn('播放预览','extra:playCache','','line'))+
 (a.path?block('文件重连','原片在线时先计算指纹，离线后可指定同内容副本。',btn('计算指纹','extra:fingerprint','','line'))+pickList('replacement','选择已入库副本',base.filter(b=>b.path&&b.v!==a.v&&b.size===a.size).map(b=>[b.v,b.path+'/'+b.file]),'')+btn('验证并重连','extra:relink','','line'):'')
}
function pickText(accept,callback){
 const picker=document.createElement('input')
 picker.type='file';picker.accept=accept
 picker.onchange=async()=>{try{
  const file=picker.files[0];if(!file)return
  if(file.size>16000000)throw Error()
  await callback(await file.text())
 }catch{flash('导入失败，请核对文件格式、大小和编码')}}
 picker.click()
}
async function runTool(kind,text){
 if(!validRange(sel,...range)||range[1]-range[0]>1800&&!['list','sub'].includes(kind))return flash('请先调整分析选区')
 if(kind==='sub'&&!text)return pickText('.srt,.vtt',s=>s.trim()?runTool(kind,s):flash('字幕文件为空'))
 const node=$('#evidence'),v=sel.v
 const [a,b]=range
 if(!node||node.ariaBusy==='true')return
 const options={}
 if(kind==='export'){
  if(a!==0||Math.abs(b-sel.dur)>.01){node.textContent='请先将入点和出点设为全片。';return}
  if(!takeConsent(true))return
  options.avConsent=true
 }
 const previous=$('#analysisLast')
 if(previous){previous.textContent='';previous.removeAttribute('data-range')}
 node.ariaBusy='true';node.textContent='正在本机处理…'
 try{
  if(kind==='export')node.textContent='正在核验制作和验收记录，等待统一制作入口放行…'
  const data=await opRequest(kind,{v,a,b,text,...options})
  if(kind==='export'&&(data.reviewed!==true||data.stage!=='final'))throw Error('未取得有效视听核验记录')
  if(data.path){node.textContent='完整草稿已放行至 '+data.path+'　验收记录 '+data.reviewDir;return}
  if(!node.isConnected||v!==sel?.v||a!==range[0]||b!==range[1]){node.textContent='选区已变化，请针对当前区间重新分析。';return}
  if(previous){
   previous.dataset.range=[a,b].join(',')
   previous.dataset.label=editTime(a)+' — '+editTime(b)
   previous.textContent=(kind==='list'?'已存结果查询区间 · ':'结果区间 · ')+previous.dataset.label
  }
  node.innerHTML=data.rows.map(r=>block(editTime(r.t)+'　'+(r.kind||''),r.body||r.text,btn('播放','cueAt:'+r.t,'play','line'))).join('')||blank(data.message||'此范围没有识别到内容')
 }catch(e){node.textContent=e.data?.error||'处理失败，请检查服务及文件权限'}
 finally{node.ariaBusy='false'}
}
function restoreRecords(){
 pickText('.json',async raw=>{
  const next=JSON.parse(raw)
  for(const k of ['notes','links','projects','cuts','used','feedback','log'])if(!Array.isArray(next[k]))throw Error()
  if(typeof next.project!=='string'||!next.projects.includes(next.project)||!next.stars||!next.rights)throw Error()
  if(next.cuts.some(c=>!find(c.v)||find(c.v).file!==c.file||!(c.a>=0&&c.b<=find(c.v).dur&&c.a<c.b)))return flash('存在无法匹配的选片，保留原记录')
  if(!await askInPage('恢复 '+next.projects.length+' 个项目、'+next.notes.length+' 条笔记和 '+next.links.length+' 条书签？当前记录会先另存备份。仅导入自己的可信备份。'))return
  localStorage.setItem(storage+'-previous',JSON.stringify(S))
  localStorage.setItem(storage,JSON.stringify(next));location.reload()
 })
}
const webBound=a=>a.origin==='网络'||S.links.some(l=>l.bound===a.v)
let draftJob=null
const directorLine=line=>/^[（(].*[）)]$/.test(line.trim())
const draftChanged=(d=writingBuffer())=>d.text!==S.draft||!!d.noWeb!==!!S.noWeb
function suggestedKey(i){
 const list=draftRows[i]||[],k=S.locked[i]||(list.includes(S.picks[i])?S.picks[i]:list[0])
 const item=k&&getByKey(k)
 return item&&!videoOff(item.v)&&item.dur>item.t&&(!S.noWeb||!webBound(item))?k:null
}
function recommend(){
 draftRows=S.draft.split('\n').map((line,i)=>(S.matches?.[i]||[]).filter(k=>{
  const a=getByKey(k)
  return a&&!videoOff(a.v)&&a.dur>a.t&&!(S.avoid[i]||[]).includes(k)&&(!S.noWeb||!webBound(a))
 }))
}
function cancelDraftMatch(){
 if(!draftJob)return
 draftJob.abort();draftJob=null
 const button=$('[data-do="match"]')
 if(button){button.ariaBusy='false';button.disabled=false}
}
// Pair equal lines once each, keeping repeated phrases distinct after inserts and moves.
function mapDraftLines(lines){
 const before=S.draft.split('\n'),positions=new Map()
 before.forEach((line,i)=>{
  if(!positions.has(line))positions.set(line,[])
  positions.get(line).push(i)
 })
 return lines.map(line=>positions.get(line)?.shift())
}
async function matchDraft(){
 const button=$('[data-do="match"]')
 if(!button||button.disabled)return
 const data=writingBuffer(),{text,noWeb}=data,lines=text.split('\n'),projectName=S.project
 if(!text.trim())return flash('请先输入原稿')
 const indexes=mapDraftLines(lines),dirty=draftChanged(data),all=!dirty||!!S.noWeb!==!!noWeb
 const locked={},picks={},avoid={},buffer=[]
 for(const [i,old] of indexes.entries()){
  if(old==null)continue
  const k=S.locked[old],item=k&&getByKey(k)
  if(item&&(videoOff(item.v)||item.dur>item.t)&&(!noWeb||!webBound(item)))locked[i]=k
  if(S.picks[old])picks[i]=S.picks[old]
  if(S.avoid[old])avoid[i]=[...S.avoid[old]]
 }
 const lost=Object.keys(S.locked).length-Object.keys(locked).length
 if(lost>0&&!await askInPage(lost+' 处锁定对应的原句已修改或素材不符合新条件。解除这些锁定并重新匹配？其余锁定会保留。'))return
 if(!button.isConnected||S.project!==projectName||text!==$('#draft').value||noWeb!==$('#noweb').checked)return
 cancelDraftMatch()
 const job=draftJob=new AbortController()
 const current=()=>job===draftJob&&button.isConnected&&S.project===projectName&&$('#draft').value===text&&$('#noweb').checked===noWeb
 button.disabled=true;button.ariaBusy='true'
 $('#scriptProposals').inert=true
 let failures=0
 try{
  for(let i=0;i<lines.length;i++){
   if(!current())return
   const q=lines[i].trim(),old=indexes[i]
   if(!q||directorLine(lines[i])){buffer.push([]);continue}
   if(!all&&old!=null&&Array.isArray(S.matches?.[old])){buffer.push([...S.matches[old]]);continue}
   button.textContent='匹配第 '+(i+1)+' 行 / 共 '+lines.length+' 行'
   let choices=localSearch(q).filter(a=>!a.local&&!a.audio)
   try{
    const result=await fetch('/search?q='+encodeURIComponent(q),{signal:AbortSignal.any([job.signal,AbortSignal.timeout(90000)])})
    if(!result.ok)throw Error()
    const resultData=await result.json()
    if(!current())return
    choices.push(...(resultData.evidence||[]).map(textHit).filter(Boolean))
    for(const x of resultData.items){
     if(!find(x.vid)||x.score!=null&&x.score<.20)continue
     choices.push(frame(find(x.vid),x.id,x.t))
    }
   }catch{if(!current())return;failures++}
   const required=clausesFor(q).filter(t=>t.literal)
   choices=annotate(choices,q).filter(a=>!assess(a,required,[]).no.length)
   buffer.push(distinct(choices.filter(x=>x.dur>x.t&&(!noWeb||!webBound(x))).map(key)).slice(0,12))
  }
  if(!current())return
  Object.assign(S,{draft:text,noWeb,locked,picks,avoid,matches:buffer,draftRevision:(S.draftRevision||0)+1})
  save('更新原稿建议');script()
  if(failures)flash(failures+' 行模型未响应，已保留关键词匹配')
 }finally{
  if(job===draftJob){draftJob=null;button.ariaBusy='false';button.disabled=false;if(button.isConnected)refreshSuggestions()}
 }
}
function handoff(){
 const list=project()
 if(!list.length)return flash('请先加入选片')
 const fps=25
 function tc(n){return [Math.floor(n/90000),Math.floor(n/1500)%60,Math.floor(n/25)%60,n%25].map(x=>String(x).padStart(2,'0')).join(':')}
 let cursor=0,lines=['TITLE: JINGXUN','FCM: NON-DROP FRAME','']
 for(const [i,c] of list.entries()){
  const a=find(c.v)
  if(!a||!(c.b>c.a&&c.b<=a.dur))return flash('存在无效或未关联的选片')
  const start=Math.round(c.a*fps),end=Math.round(c.b*fps),count=end-start
  if(count<1||i>=999)return flash('请检查片段长度或拆分为每份 999 段以内')
  const path=a.path||inventory.folders?.[c.v]||DATA.musicRoots?.[a.root]||''
  const name=(a.audio?DATA.audio.find(r=>r[0]===c.v)[2]:a.file).replace(/[\r\n]/g,' ')
  lines.push(String(i+1).padStart(3,'0')+'  AX       '+(a.audio?'A':'V')+'     C        '+[start,end,cursor,cursor+count].map(tc).join(' '),'* FROM CLIP NAME: '+name,'* SOURCE FILE: '+(path+'/'+name).replace(/[\r\n]/g,' '),'')
  cursor+=count
 }
 return reviewedCuts(list,()=>download('镜寻-25fps.edl',lines.join('\r\n')))
}
async function systemStatus(){
 try{
  const s=await opRequest('status')
  taskPage('本机任务与容量',block('剩余空间',(s.free/1024**3).toFixed(1)+' GB · 少于 10 GB 时暂停新增画面索引')+block('分析失败',s.failed+' 条',s.failed?btn('重新排队','retryJobs','','line'):'')+block('已安装模型',s.models.join('、'))+block('本地边界','检索在本机完成。正式视频选片经你逐次授权后，将对应区间的画面与音频发送至模型核验。'))
 }catch{flash('无法读取本机服务状态')}
}
function checkProject(scroll=true){
 const cuts=project()
 const box=$('#avProject');if(!box)return
 const data=writingBuffer(),lines=data.text.split('\n'),rows=lines.filter(l=>l.trim()).length,dirty=draftChanged(data)
 const pending=dirty||!rows
 const missing=pending?[]:lines.filter((l,i)=>l.trim()&&!directorLine(l)&&!suggestedKey(i))
 box.innerHTML=block('选片 · '+S.project,cuts.length+' 段，'+cuts.filter(c=>find(c.v)&&eligible(c)).length+' 段已确认使用依据')+
 block('当前原稿',rows?'共 '+rows+' 行 · '+(dirty?'尚未匹配':'已匹配'+(S.draftRevision?'第 '+S.draftRevision+' 版':'')):'尚未录入')+
 block('缺少镜头',pending?'当前稿尚未匹配，无法判断缺口':missing.join(' / ')||(lines.some(l=>l.trim()&&!directorLine(l))?'每行均有候选，仍需确认内容':'只有导演说明，尚无待配画面的原稿行'),pending?(tab==='script'?btn('前往原稿','editDraft','','line'):btn('文案配画面','go:script','','line')):'')+
 block('交接','按 25 fps 导出剪辑决定列表。请在剪辑软件中核对素材、音频、授权和时间码。',btn('核验并导出 EDL','handoff','','line'))
 if(scroll)box.scrollIntoView({block:'nearest'})
}
async function extraTools(task,x){
 try{
  if(task==='preflight')return taskPage('目录预检',field('本机完整目录路径',input('dirPath','例如 ~/Movies'))+btn('检查','extra:inspect','','primary')+'<div id="dirInfo" role="status"></div>')
  if(task==='inspect'){
   const path=$('#dirPath').value,node=$('#dirInfo')
   node.textContent='正在核对…'
   const s=await opRequest('preflight',{path})
   node.innerHTML=block(path,s.files+' 个视频文件 · '+s.known+' 个已记录 · '+s.blocked+' 个读取问题',btn('补扫目录','extra:scan','','line'))
   node.dataset.path=path;return
  }
  if(task==='scan'){await opRequest('scan',{path:$('#dirInfo').dataset.path});close();return flash('目录已加入补扫队列')}
  if(task==='fingerprint'){
   const result=await opRequest('fingerprint',{v:sel.v})
   return taskPage('完整文件指纹',block('SHA-256',result.hash))
  }
  if(task==='relink'){
   const id=Number($('#replacement').value)
   if(!id)return flash('请指定匹配的文件')
   await opRequest('relink',{v:sel.v,peer:id})
   return flash('已验证文件内容，离线时使用此副本播放')
  }
  if(task==='cache'){
   const v=sel.v;flash('正在为当前视频生成离线预览…')
   await opRequest('cache',{v})
   return flash('离线预览已生成')
  }
  if(task==='playCache'){
   const v=sel.v
   if(!(await fetch('/offline?id='+v,{method:'HEAD'})).ok)return flash('请先生成离线预览')
   if(v!==sel?.v)return
   const el=document.createElement('video')
   el.controls=true;el.src='/offline?id='+v;el.currentTime=range[0]
   $('#stage').replaceChildren(el);return el.play()
  }
  if(task==='checkURL'){
   const l=S.links[+x]
   if(!await askInPage('仅向此链接发送一次不带登录信息的 HTTPS 可用性检查？不会跟随跳转。\n'+l.url))return
   const {status}=await opRequest('checkurl',{url:l.url})
   l.checked=new Date().toLocaleString('zh-CN')+' · '+(status?'HTTP '+status:'无法连接')
   save('检查来源');if(tab==='web')web()
   return
  }
  if(task==='aiProvenance'){
   const l=S.links[+x]
   return taskPage('生成素材溯源',field('工具与模型版本',input('genModel','工具名称',l.model))+field('提示词及参考依据','<textarea id="genText">'+esc(l.prompt)+'</textarea>')+btn('保存版本','extra:saveGen:'+x,'','primary')+(l.versions||[]).map((z,i)=>block(z.time+' · '+z.model,z.prompt,btn(z.adopted?'取消采用':'采用版本','extra:adopt:'+x+'|'+i,'',z.adopted?'soft':'line'))).join(''))
  }
  if(task==='adopt'){
   const [link,n]=x.split('|').map(Number),z=S.links[link].versions[n]
   z.adopted=!z.adopted;save('更新生成版本采用状态');return extraTools('aiProvenance',link)
  }
  if(task==='saveGen'){
   const l=S.links[+x];l.model=$('#genModel').value;l.prompt=$('#genText').value
   ;(l.versions??=[]).unshift({model:l.model,prompt:l.prompt,time:new Date().toLocaleString('zh-CN')})
   save('记录生成素材版本');close();return web()
  }
  if(task==='quality'){
   const log=S.evaluation||[]
   return taskPage('检索质量',block('本机人工评价',log.length+' 次，其中确认相关 '+log.filter(e=>e.good).length+' 次',btn('导出评价','extra:download','','line'))+
   (sel&&query?block(query,sel.title+' · '+tm(sel.t),btn('相关','extra:yes','','primary')+btn('不相关','extra:no','','line')):banner('在搜索结果中选择一个镜头后可评价。')))
  }
  if(task==='download')return download('检索评价.json',JSON.stringify(S.evaluation||[]),'application/json')
  if(task==='yes'||task==='no'){
   ;(S.evaluation??=[]).push({q:query,key:key(sel),good:task==='yes',time:Date.now()})
   save('评价搜索');close();return flash('已记录')
  }
 }catch(e){flash(e.data?.error||'操作失败，请检查原片和本机服务')}
}

// A directory is a location clue only. Never combine observations across frames.
function clausesFor(q){
 const rules=[
  [/晚上|夜晚|夜间|夜景|深夜|夜里/,'夜晚',/城市夜景|夜晚|深夜|夜景/],
  [/白天|日间/,'白天',/白天|日间/],
  [/街头|街道|街边|路边|马路/,'街头',/街头|街道|街边|路边|马路/],
  [/吃东西|吃饭|进食|用餐|吃面|吃粉/,'进食',/吃饭用餐|人在吃饭|用餐|进食|吃东西/],
  [/做饭|炒菜|烹饪/,'烹饪',/做饭|炒菜|烹饪/],
  [/机场|航站楼/,'机场',/机场|航站楼/],
  [/采访|访谈/,'采访',/采访|访谈/]
 ]
 const terms=[]
 const place=q.match(/贵阳|北京|上海|深圳|广州|重庆|成都|杭州|昆明|南京|西安|武汉|长沙|厦门|遵义|安顺|六盘水|凯里|荔波/)
 if(place)terms.push({word:place[0],label:place[0]+' · 目录线索',place:true})
 for(const [pattern,label,test] of rules){
  const word=q.match(pattern)?.[0]
  if(word)terms.push({word,label,test})
 }
 for(const m of q.matchAll(/[“「"]([^”」"]+)[”」"]/g))terms.push({word:m[0],label:m[1],literal:true})
 return terms
}
function assess(a,terms,tags){
 const same=tags.filter(t=>t[4]!=='no'&&t[3]===a.id&&Math.abs(t[2]-a.t)<.01).map(t=>t[1])
 const yes=[],no=[]
 for(const c of terms){
  const ok=c.place?String(a.path||a.dir||'').includes(c.word):c.literal?
   [a.file,a.title,a.why].some(x=>x?.includes(c.label)):same.some(s=>c.test.test(s))
  ;(ok?yes:no).push(c.label)
 }
 return {yes,no}
}
function annotate(items,q){
 const terms=clausesFor(q)
 if(!terms.length)return items
 return items.map(a=>{
  const {yes,no}=assess(a,terms,aiTags(a))
  return {...a,confirmedTerms:yes.length,why:[yes.length?'线索 '+yes.join('、'):'',no.length?'待核实 '+no.join('、'):'',a.why].filter(Boolean).join(' · ')}
 }).sort((a,b)=>b.confirmedTerms-a.confirmedTerms)
}
function searchClauses(q){
 const terms=clausesFor(q)
 if(!terms.length)return ''
 return '<div class="actions">'+terms.map((t,i)=>btn(t.label+' ×','loosen:'+i,'','soft','移除条件 '+t.label)).join('')+'</div>'
}
