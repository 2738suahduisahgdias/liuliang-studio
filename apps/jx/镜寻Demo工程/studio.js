// Production actions shared by the inspector, script editor and feature map.
const opRequest=(name,params={})=>postLocal('/ops/'+name,params)
function textHit(r){
 const a=find(r.v)
 if(!a)return
 const [id]=a.frames.reduce((b,x)=>Math.abs(x[1]-r.t)<Math.abs(b[1]-r.t)?x:b)
 return {...a,id,t:r.t,evidenceTime:r.t,why:r.kind+' · '+r.body}
}
function reviewControls(clip=false){
 const fields=clip?'<label>这段要让观众看到什么动作或结果？<input id="avGoal" autocomplete="off" maxlength="360" placeholder="填写当前镜头的实际要求"></label>'+
 '<label>需要复看的动作位置（选段内秒数，可选，多个用逗号隔开）<input id="avEvents" autocomplete="off"></label>'+
 '<label class="check"><input id="avRaw" type="checkbox" autocomplete="off">确认只有现场原声，没有后期混音</label>'+
 '<label class="check"><input id="avRepair" type="checkbox" autocomplete="off">需要时允许自动返修一次并另存复审</label>'+
 '<p>混音或多轨项目请在刘量 · AI 视频制作与场景化剪辑技能库的「成片验收」补录原片和独立音轨。</p>':''
 const scope=clip?'镜头要求、原片选段、独立原声、剪出片段与所选返修版的视听代理':'所选原片区间的画面和原声代理'
 return '<div class="av-review">'+fields+'<label class="check"><input type="checkbox" id="avOnce'+(clip?'Clip':'')+'" autocomplete="off">允许本次将'+scope+'发给 AI 模型核验，可能消耗额度。</label><p id="avStatus'+(clip?'Clip':'')+'" role="status">仅限获准外传的素材。未授权时可预览和研究。</p></div>'
}
function takeConsent(clip=false){
 const suffix=clip?'Clip':'',el=$('#avOnce'+suffix),status=$('#avStatus'+suffix)
 if(!live||!el?.checked){
  const message='尚未审核。请在本机勾选本次视听核验授权后重试。'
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
 return block('分析当前选区',tm(range[0])+' – '+tm(range[1])+' · 可调整上方入点和出点。单次最长 30 分钟。')+
 reviewControls(true)+'<div class="actions">'+[['shots','检测分镜与质量'],...(a.path?[['refine','逐秒建索引']]:[]),['speech','转写对白'],['ocr','识别画面文字'],['sub','导入字幕'],['list','查看已存结果'],['export','六项核验并导出片段']].map(([k,t])=>btn(t,'runTool:'+k,'','line')).join('')+
 btn('核对人物与标签','aiManage:'+a.v,'','line')+'</div><p>分镜按每秒两帧估计，文字每次最多抽取 180 帧。转写和识别结果可搜索，错误请对照原片。</p><div id="evidence" role="status"></div>'+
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
 if(kind==='sub'&&!text)return pickText('.srt,.vtt',s=>s.trim()?runTool(kind,s):flash('字幕文件为空'))
 const node=$('#evidence'),v=sel.v
 const [a,b]=range
 if(!node||node.ariaBusy==='true')return
 const options={}
 if(kind==='export'){
  const avGoal=$('#avGoal')?.value.trim()||''
  if(avGoal.length<4){node.textContent='请填写镜头的具体动作或结果。';$('#avGoal')?.focus();return}
  if(!$('#avRaw')?.checked){node.textContent='单段原声直剪请勾选原声确认，混音项目需要原工程的独立分轨。';return}
  const avEvents=($('#avEvents')?.value||'').split(/[，,\s]+/).filter(Boolean).map(Number)
  if(avEvents.some(t=>!Number.isFinite(t)||t<=0||t>=b-a)){
   node.textContent='需要复看的位置请填写选段内的秒数。';return
  }
  if(!takeConsent(true))return
  Object.assign(options,{singleTake:true,avGoal,avEvents,avRepair:$('#avRepair').checked,avConsent:true})
  $('#avRaw').checked=false
  $('#avRepair').checked=false
 }
 node.ariaBusy='true';node.textContent='正在本机处理…'
 try{
  if(kind==='export')node.textContent='正在核对原片、独听原声并独立审查导出片段…'
  const data=await opRequest(kind,{v,a,b,text,...options})
  if(kind==='export'&&(data.reviewed!==true||data.stage!=='final'))throw Error('未取得有效视听核验记录')
  if(data.path){node.textContent=(data.repaired?'已返修并复审通过。':'六项核验通过。')+'导出到 '+data.path+'　验收记录 '+data.reviewDir;return}
  node.innerHTML=data.rows.map(r=>block(tm(r.t)+'　'+(r.kind||''),r.body||r.text,btn('播放','cueAt:'+r.t,'play','line'))).join('')||blank(data.message||'此范围没有识别到内容')
 }catch(e){node.textContent=e.data?.error||'处理失败，请检查服务及文件权限'}
 finally{node.ariaBusy='false'}
}
function restoreRecords(){
 pickText('.json',raw=>{
  const next=JSON.parse(raw)
  for(const k of ['notes','links','projects','cuts','used','feedback','log'])if(!Array.isArray(next[k]))throw Error()
  if(typeof next.project!=='string'||!next.projects.includes(next.project)||!next.stars||!next.rights)throw Error()
  if(next.cuts.some(c=>!find(c.v)||find(c.v).file!==c.file||!(c.a>=0&&c.b<=find(c.v).dur&&c.a<c.b)))return flash('存在无法匹配的选片，保留原记录')
  if(!confirm('恢复 '+next.projects.length+' 个项目、'+next.notes.length+' 条笔记和 '+next.links.length+' 条书签？当前记录会先另存备份。仅导入自己的可信备份。'))return
  localStorage.setItem(storage+'-previous',JSON.stringify(S))
  localStorage.setItem(storage,JSON.stringify(next));location.reload()
 })
}
const webBound=a=>a.origin==='网络'||S.links.some(l=>l.bound===a.v)
let matchingRun=0
function recommend(){
 draftRows=S.draft.split('\n').map((line,i)=>(S.matches?.[i]||[]).filter(k=>{
  const a=getByKey(k)
  return a&&!(S.avoid[i]||[]).includes(k)&&(!S.noWeb||!webBound(a))
 }))
}
async function matchDraft(){
 const job=++matchingRun,lines=S.draft.split('\n'),buffer=[]
 let failures=0
 const button=$('[data-do="match"]')
 button.disabled=true
 try{
 for(let i=0;i<lines.length;i++){
  if(job!==matchingRun||!button.isConnected)return
  button.textContent='匹配 '+(i+1)+' / '+lines.length
  const q=lines[i].trim()
  if(!q||/^[（(].*[）)]$/.test(q)){buffer.push([]);continue}
  let choices=localSearch(q).filter(a=>!a.local&&!a.audio)
  try{
   const result=await fetch('/search?q='+encodeURIComponent(q))
   if(!result.ok)throw Error()
   const data=await result.json()
   choices.push(...(data.evidence||[]).map(textHit).filter(Boolean))
   for(const x of data.items){
    if(!find(x.vid)||x.score!=null&&x.score<.20)continue
    choices.push(frame(find(x.vid),x.id,x.t))
   }
  }catch{failures++}
  const required=clausesFor(q).filter(t=>t.literal)
  choices=annotate(choices,q).filter(a=>!assess(a,required,[]).no.length)
  buffer.push(distinct(choices.filter(x=>x.dur>x.t&&(!S.noWeb||!webBound(x))).map(key)).slice(0,12))
 }
 if(job!==matchingRun||!button.isConnected)return
 if($('#draft').value!==S.draft||$('#noweb').checked!==S.noWeb)return flash('原稿或筛选已改动，请重新匹配')
 S.matches=buffer;save('更新原稿建议');script()
 if(failures)flash(failures+' 行模型未响应，已保留关键词匹配')
 }finally{button.disabled=false;button.textContent='匹配镜头'}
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
 return reviewedCuts(list,()=>download('刘量 · 镜寻素材库-25fps.edl',lines.join('\r\n')))
}
async function systemStatus(){
 try{
  const s=await opRequest('status')
  popup('本机任务与容量',block('剩余空间',(s.free/1024**3).toFixed(1)+' GB · 少于 10 GB 时暂停新增画面索引')+block('分析失败',s.failed+' 条',s.failed?btn('重新排队','retryJobs','','line'):'')+block('已安装模型',s.models.join('、'))+block('本地边界','检索在本机完成。正式视频选片经你逐次授权后，将对应区间的画面与音频发送至模型核验。'))
 }catch{flash('无法读取本机服务状态')}
}
function checkProject(){
 const cuts=project()
 const box=$('#avProject');if(!box)return
 box.innerHTML=block('选片',cuts.length+' 段，'+cuts.filter(c=>find(c.v)&&eligible(c)).length+' 段已确认使用依据')+
 block('原稿',S.draft?'共 '+S.draft.split('\n').filter(l=>l.trim()).length+' 行':'尚未录入')+
 block('缺少镜头',S.draft.split('\n').filter((l,i)=>l.trim()&&!/^[（(]/.test(l.trim())&&!S.locked[i]&&!draftRows[i]?.length).join(' / ')||'没有缺口')+
 block('交接','按 25 fps 导出剪辑决定列表。请在剪辑软件中核对素材、音频、授权和时间码。',btn('核验并导出 EDL','handoff','','line'))
 box.scrollIntoView({block:'nearest'})
}
async function extraTools(task,x){
 try{
  if(task==='preflight')return popup('目录预检',field('本机完整目录路径',input('dirPath','例如 ~/Movies'))+btn('检查','extra:inspect','','primary')+'<div id="dirInfo" role="status"></div>')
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
   return popup('完整文件指纹',block('SHA-256',result.hash))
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
   if(!confirm('仅向此链接发送一次不带登录信息的 HTTPS 可用性检查？不会跟随跳转。\n'+l.url))return
   const {status}=await opRequest('checkurl',{url:l.url})
   l.checked=new Date().toLocaleString('zh-CN')+' · '+(status?'HTTP '+status:'无法连接')
   save('检查来源');if(tab==='web')web()
   return
  }
  if(task==='aiProvenance'){
   const l=S.links[+x]
   return popup('生成素材溯源',field('工具与模型版本',input('genModel','工具名称',l.model))+field('提示词及参考依据','<textarea id="genText">'+esc(l.prompt)+'</textarea>')+btn('保存版本','extra:saveGen:'+x,'','primary')+(l.versions||[]).map((z,i)=>block(z.time+' · '+z.model,z.prompt,btn(z.adopted?'取消采用':'采用版本','extra:adopt:'+x+'|'+i,'',z.adopted?'soft':'line'))).join(''))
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
   return popup('检索质量',block('本机人工评价',log.length+' 次，其中确认相关 '+log.filter(e=>e.good).length+' 次',btn('导出评价','extra:download','','line'))+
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
