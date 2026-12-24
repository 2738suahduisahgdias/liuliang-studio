"""刘量剪辑工作室的固定任务流。网页不能指定命令、模型参数、磁盘路径或脚本。"""
from pathlib import Path
import os,sys,json,subprocess as sp,time,datetime,hashlib,shutil,signal,threading,re,secrets,math
import edit_av as vr
import ll_edit_local
from fractions import Fraction
from concurrent.futures import ThreadPoolExecutor
from importlib.util import spec_from_file_location,module_from_spec
HERE=Path(__file__).resolve().parent
WORK=HERE.parent.parent
RUNS=HERE/'任务'
RUNS.mkdir(exist_ok=True)
SK=Path(__file__).resolve().parents[3]/'skills'
K=SK/'liuliang-koubo-edit/scripts'
F=SK/'liuliang-film/scripts'
R=SK/'liuliang-review/scripts'
P=HERE/'自备口播工程'
RAW=P/'工程/src.mov'
CLEAN=P/'口播净剪-竖屏.mp4'
MASTER=P/'中英双语版.mp4'
CSV=P/'剪辑时间表.csv'
PY=sys.executable
os.environ['PYTHONDONTWRITEBYTECODE']='1'
os.environ['PATH']=os.environ['PATH']
def plugin(name,path):
 s=spec_from_file_location(name,path);m=module_from_spec(s);s.loader.exec_module(m);return m
yx=plugin('yingxu',F/'yingxu.py')
def stamp():return datetime.datetime.now().isoformat(timespec='seconds')
def load(p):return json.loads(p.read_text(encoding='utf-8-sig'))
def save(p,value):
 temp=p.with_name('.'+p.name+'.'+secrets.token_hex(4))
 temp.write_text(json.dumps(value,ensure_ascii=False,indent=2),encoding='utf-8')
 os.replace(temp,p)
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def need(v,why):
 if not v:raise ValueError(why)
def summary():
 return dict(project=all(p.is_file() for p in (RAW,CSV,MASTER,CLEAN)),skills=[(d.parent/'SKILL.md').exists() and (d/sc).exists() for d,sc in [(K,'koubo.py'),(F,'shot.py'),(R,'review.py')]],codex=bool(shutil.which('codex')),storage=round(shutil.disk_usage(HERE).free/1e9,1))
def probe(src):
 q=sp.check_output(['ffprobe','-v','error','-protocol_whitelist','file','-format_whitelist','mov','-show_streams','-of','json',src],timeout=50)
 streams=json.loads(q)['streams']
 v,a=[[s for s in streams if s['codec_type']==k] for k in ('video','audio')]
 need(len(v)==len(a)==1,'请选择单个视频轨和原声轨的 MP4 或 MOV。')
 v=v[0];fps=Fraction(v['avg_frame_rate'])
 need(fps.denominator==1 and 1<=fps<=120 and v['width']*v['height']<=8847360 and v.get('pix_fmt') in ('yuv420p','yuvj420p','yuv422p','yuv444p') and v.get('color_transfer') not in ('smpte2084','arib-std-b67'),'请选择整数固定帧率的常规 8 位 SDR 视频，最高支持 4K。')
 audio=a[0]
 end=Fraction(audio['duration'])+Fraction(1,int(audio['sample_rate']))
 return dict(fps=int(fps),width=v['width'],height=v['height'],frames=int(v['nb_frames']),seconds=float(v['duration']),audioSeconds=float(audio['duration']),audioFrames=int(end*fps))
def source_clips(src,media,cuts):
 # The browser uses the container clock. A/V endpoints can be one frame apart.
 # Accept only a rounding difference; never remove a longer passage silently.
 fps=media['fps'];end=media['seconds']
 common=min(media['frames'],media['audioFrames'])
 safe=common/fps
 t=Fraction(0);clips=[];adjustments=[]
 for i,(a,b) in enumerate(cuts or [[0,end]],1):
  need(0<=a<b<=max(media['audioSeconds'],end)+.001 and b<=end+1/fps+.001,'第 %d 段剪点超出原片，可用出点 %.6f 秒。'%(i,safe))
  hi=int(Fraction(str(b))*fps+Fraction(1,2))
  need(hi<=common+1,'第 %d 段超出原声，最后可用出点 %.6f 秒，请调整后重试。'%(i,safe))
  stop=round(safe,6) if hi>common else min(end,b)
  need(round(stop-a,9)>=.05 and int(Fraction(str(a))*fps+Fraction(1,2))<min(hi,common),'第 %d 段过短，最后可用出点 %.6f 秒。'%(i,safe))
  if abs(stop-b)>1e-8:adjustments.append(dict(clip=i,requested=b,used=stop))
  clips.append(dict(source=src.name,example=False,duration=end,**{'in':a,'out':stop,'at':round(float(t),6)}))
  t+=Fraction(str(stop))-Fraction(str(a))
 return clips,adjustments
def media_file(folder):
 return folder/'原片.mp4'
def library(query,limit=15,lib=None):
 return yx.search(yx.DEFAULT,query.casefold().split(),lib,limit)
def lookup(key):
 return next((x for x in library('',900)['items'] if x['id']==key),None)
def gate(s):
 if s['kind']=='ferrari':
  need(s['frames']==8782 and s['clips']==38 and s['fps']==30,'原时间线已变动，不能使用旧的镜头区间。')
def clean_error(e):
 if isinstance(e,sp.CalledProcessError):return '脚本返回错误 '+str(e.returncode)+'，详细原因已保存在任务日志。'
 return str(e).replace(str(WORK),'项目').replace(str(Path.home()),'本机')[:260]

def read_video(path,folder,*,stage,enabled,check,notify,label,**window):
 # Source observations guide the review. Only the current export can pass it.
 enabled=enabled is True
 vr.authorized(enabled)
 check()
 if enabled:
  msg='Video Read · 正在核对'+label+'的画面和声音'
  notify(msg,dict(status='pending',stage=stage,summary=msg,issues=[],windows=0))
 try:
  report=vr.inspect_video(path,folder,stage=stage,enabled=enabled,check=check,**window)
 except ValueError as exc:
  check()
  notify('Video Read · '+label+'检查未完成',dict(status='error',stage=stage,summary=clean_error(exc),issues=[],windows=0))
  raise
 check()
 notify(label+' · '+report['summary'][:180],report)
 if stage=='final':
  vr.require(report)
  vr.ensure(path,folder)
 expected=('observed' if stage=='source' else 'passed') if enabled else 'local'
 need(report['status']==expected,'本次'+label+'检查未完成，未放行。')
 return report

class Job:
 def __init__(self,d,options=None):
  self.d=d; self.path=d/'任务.json';self.cancelled=threading.Event()
  self.video_enabled=False  # Replaced only by begin() on the authenticated request thread.
  self.lock=threading.RLock(); self.procs=set()
  if options is not None:
   self.s=dict(id=d.name,name='法拉利拉大粪 · 中英双语' if options['kind']=='ferrari' else options['name'],kind=options['kind'],created=stamp(),state='queued',stage=0,events=[],agents={},mode=options['mode'])
   save(d/'参数.json',options);save(self.path,self.s)
  else:self.s=load(self.path)
  self.opts=load(d/'参数.json')
 def event(self,i,msg,**kw):
  with self.lock:
   self.s.update(kw);self.s.update(stage=i,message=msg,updated=stamp());self.s['events'].append(dict(time=stamp(),stage=i,message=msg))
   save(self.path,self.s)
 def check(self):
  if self.cancelled.is_set():raise InterruptedError('已取消。已完成的步骤保留在本机。')
 def read_video(self,path,label,stage='source',**window):
  def notify(message,report):
   self.event(self.s['stage'],message,videoRead=report)
  return read_video(path,self.d,stage=stage,enabled=self.video_enabled,check=self.check,
                    notify=notify,label=label,**window)
 def review_export(self,rows,fps,qc,source=None,extra=()):
  # Bring only retained source risks into the output clock, never change the EDL.
  path=self.d/'待审.mp4'
  points={r['start_frame']/fps for r in rows[1:]}
  points.update(extra)
  if source:
   for issue in source['issues']:
    for r in rows:
     lo=max(issue['start'],r['source_start']/fps)
     hi=min(issue['end'],r['source_end']/fps)
     if lo<hi:points.add((lo+hi)/2+(r['start_frame']-r['source_start'])/fps)
  duration=rows[-1]['end_frame']/fps
  cuts=sorted(t for t in points if 0<t<duration)
  project=ll_edit_local.speech(self,rows,fps,cuts)
  report=self.read_video(path,'成片和剪口','final',cuts=cuts,project=project,remix=self.s['kind']!='ferrari')
  if report.get('repaired'):
   meta=load(self.d/'电影记录.json')
   self.archive('重混前审片','审片结果.json','初检.log','解码复核.log','视频包A.log','视频包B.log')
   if 'clean_sha256' in meta and 'audio_copy' in meta:
    import ko_pack
    meta.update(before_remix=meta.get('output_sha256'),output_sha256=report['sha256'],audio_copy=False)
    save(self.d/'电影记录.json',meta)
    rechecked=ko_pack.review(self)
   else:
    self.cmd('重混后技术审片',PY,HERE/'quality.py',self.d,'--frames',rows[-1]['end_frame'],'--fps',fps)
    rechecked=load(self.d/'审片结果.json')
   need(rechecked['passed'] and rechecked['sha256']==report['sha256'],'重混后技术审片未通过。')
   qc.clear();qc.update(rechecked)
  self.check()
  if self.video_enabled:need(sha(path)==qc['sha256'],'待审文件已改变，不能沿用本次检查结果。')
  return report
 def cancel(self):
  self.cancelled.set()
  with self.lock:
   for p in self.procs.copy():
    if p.poll() is None:
     try:(p.kill() if os.name=='nt' else os.killpg(p.pid,signal.SIGTERM))
     except OSError:pass
 def cmd(self,tag,*args,output=None):
  self.check()
  with (self.d/'执行.log').open('ab') as log:
   log.write((stamp()+' '+tag+' '+json.dumps(list(map(str,args)),ensure_ascii=False)+'\n').encode());log.flush()
   out=(self.d/(output+'.part')).open('wb') if output else log
   try:
    env=os.environ.copy()
    env.pop('LL_AV_AUTHORIZED_FILE',None)
    proc=sp.Popen(list(map(str,args)),cwd=self.d,env=env,stdin=sp.DEVNULL,stdout=out,stderr=log,start_new_session=os.name!='nt')
    with self.lock:self.procs.add(proc)
    try:
     while proc.poll() is None:
      if self.cancelled.wait(.4):
       try:(proc.kill() if os.name=='nt' else os.killpg(proc.pid,signal.SIGTERM));proc.wait(timeout=5)
       except (OSError,sp.TimeoutExpired):
        if proc.poll() is None:(proc.kill() if os.name=='nt' else os.killpg(proc.pid,signal.SIGKILL))
       self.check()
    finally:
     with self.lock:self.procs.discard(proc)
    self.check()
    if proc.returncode:raise RuntimeError(tag+'执行失败，已保留日志和输入文件。')
   finally:
    if output:out.close()
   if output:os.replace(out.name,self.d/output)
 def advice(self,role,ctx,title):
  self.check()
  if self.opts['mode']=='scripts':
   return
  from local_agent import advise
  with (self.d/'智能体输入.jsonl').open('a') as f:f.write(json.dumps(dict(time=stamp(),role=role,context=ctx))+'\n')
  a=advise(role,ctx,self.d)
  self.check()
  save(self.d/(title+'意见.json'),a)
  with (self.d/'智能体记录.jsonl').open('a') as f:f.write(json.dumps(dict(time=stamp(),role=role,**a),ensure_ascii=False)+'\n')
  with self.lock:
   self.s['agents'][title]={k:a.get(k) for k in ('ok','decision','summary','tokens','model','reason')}
   self.event(self.s['stage'],title+'智能体 · '+str(a.get('summary') or a.get('reason') or '未返回意见')[:140])
  need(a.get('ok'),title+'智能体未成功返回，本次未放行。可检查本机 Codex 登录后继续。')
  need(a.get('decision')=='proceed',title+'智能体要求复核，保留当前结果。')
 def archive(self,*names):
  hold=self.d/('上次运行-'+secrets.token_hex(4))
  for name in names:
   p=self.d/name
   if p.exists():
    hold.mkdir(exist_ok=True);p.rename(hold/name)
 def run(self):
  d=self.d
  try:
   self.check()
   fer=self.s['kind']=='ferrari'
   src=RAW if fer else media_file(d)
   vr.authorized(self.video_enabled)
   self.archive('视频理解.json')
   self.event(1,'导入原片，检查画幅、帧率与原声轨',state='running',videoRead=None)
   need(all(summary()['skills']),'本机缺少刘量技能或必要脚本。')
   need(summary()['storage']>=6,'磁盘剩余空间不足 6 GB。')
   if fer:
    need(summary()['project'],'请挂载法拉利源工程所在磁盘。')
    need(sha(CSV)=='f18e7a899fda5f72096781bfd0a7f9da3f1cf437cd98d5631c35c7ed7086d55f','剪辑表版本变化，请先更新原片映射。')
   media=probe(src);fps=media['fps']
   refs=[src,CSV,MASTER,CLEAN] if fer else [src]
   manifest=[dict(name=p.name,bytes=p.stat().st_size,mtime=p.stat().st_mtime_ns,sha256=sha(p)) for p in refs]
   if (d/'导入.json').exists():need(manifest==load(d/'导入.json')['files'],'任务文件发生变动，请新建任务。')
   save(d/'导入.json',dict(files=manifest,media=media,skills={f.parent.name:sha(f) for f in [K.parent/'SKILL.md',F.parent/'SKILL.md',R.parent/'SKILL.md']}))
   self.event(1,'已读取 %s 帧原片，%s × %s，%s 帧/秒'%(media['frames'],media['width'],media['height'],fps),source=media)
   self.event(2,'映序 · 检索本地案例，核对预览文件')
   result=library('注意力弹跳' if fer else '口播',6)
   ref=self.opts.get('ref')
   if ref and not fer:
    chosen=lookup(ref);need(chosen,'所选案例已离线。');result['items']=[chosen]+[x for x in result['items'] if x['id']!=ref]
   need(result['items'],'映序没有读到对应案例，请检查素材盘。')
   sel=result['items'][0]
   if sel.get('preview'):self.cmd('映序预览抽帧','ffmpeg','-nostdin','-v','error','-y','-protocol_whitelist','file','-i',sel['preview'],'-frames:v','1','-vf','scale=480:-2',d/'选材.jpg')
   save(d/'选材.json',result)
   self.event(2,'已选择「'+sel['name']+'」作为动作参考，保留素材来源',reference={k:sel[k] for k in ('name','id','library')})
   self.event(3,'刘量口播剪辑 · 校准原片和剪辑表')
   edl=d/'剪点.csv'
   if fer:
    if not edl.exists():shutil.copyfile(CSV,edl)
    need(sha(edl)==sha(CSV),'剪点已变动。')
   else:
    if not edl.exists():
     clips,adjustments=source_clips(src,media,self.opts['cuts'])
     if adjustments:
      save(d/'尾帧校准.json',adjustments)
      self.event(3,'已按声画共同可用的尾帧校准 %d 个出点，最后一处 %.6f 秒。'%(len(adjustments),adjustments[-1]['used']),endCorrections=adjustments)
     save(d/'交接.json',{'schema':'liuliang.brief.v1','role':'自媒体创作者','owner':'liuliang-koubo-edit','clock':'seconds, out exclusive','clips':clips})
     self.cmd('网页剪点转换',PY,K/'brief.py',d/'交接.json',src,'--out',edl)
   koubo=plugin('koubo',K/'koubo.py')
   rows=koubo.read_edl(edl,fps,koubo.media(src,fps));n=rows[-1]['end_frame']
   self.s.update(frames=n,fps=fps,clips=len(rows),seconds=round(n/fps,3));gate(self.s)
   observations=[]
   if self.video_enabled:
    # Coalesce overlapping selections only. Never include a gap the user omitted.
    spans=[]
    for lo,hi in sorted((r['source_start']/fps,r['source_end']/fps) for r in rows):
     if spans and lo<=spans[-1][1]:
      spans[-1]=(spans[-1][0],max(hi,spans[-1][1]))
     else:spans.append((lo,hi))
    for i,(lo,hi) in enumerate(spans,1):
     observations.append(self.read_video(src,f'原片选段 {i}/{len(spans)}',start=lo,seconds=hi-lo))
   if fer:self.read_video(MASTER,'修改前的对应片段',start=4353/fps,seconds=(4596-4353)/fps)
   ctx=dict(frames=n,fps=fps,clips=len(rows),source_frames=media['frames'],source_has_audio=True,cut_bounds_valid=True)
   self.event(3,'按原片重新剪辑 %d 段，共 %d 帧。原声保持原速。'%(len(rows),n))
   with ThreadPoolExecutor(max_workers=1) as pool:
    opinion=pool.submit(self.advice,'liuliang-koubo-edit',ctx,'口播')
    if not (d/'时间线.json').exists():
     if (d/'净剪.mp4').exists():(d/'净剪.mp4').rename(d/('净剪未完成-'+secrets.token_hex(3)+'.mp4'))
     self.cmd('口播净剪',PY,K/'koubo.py','render',edl,src,d/'净剪.mp4','--fps',fps,'--out',d/'时间线.json','--effects','off')
    timeline=load(d/'时间线.json')
    need(timeline['round_trip_frames']==n and timeline['csv_sha256']==sha(edl),'净剪切点与索引不一致。')
    self.event(3,'完成 %d 帧反查，正在核对每段原声与画面'%n)
    if not (d/'声画证据.json').exists():self.cmd('口播逐段比对',PY,K/'evidence.py',d/'时间线.json',output='声画证据.json')
    ev=load(d/'声画证据.json');need(len(ev['results'])==len(rows) and ev['cut_frames']==n,'原片与剪辑映射不完整。')
    corr=[r['mono_corr'] for r in ev['results'] if isinstance(r['mono_corr'],(float,int))]
    mae=max(r['luma_MAE_max'] for r in ev['results'])
    self.event(3,'声画映射完成 · %d 段，%d 帧'%(len(rows),n),minCorr=min(corr) if corr else None,maxLumaError=mae)
    if fer:need(corr and min(corr)>.97 and mae<8,'原声相关性或画面对照超出本次工程容差，已暂停。')
    opinion.result()
   self.check()
   self.event(4,'刘量电影制作 · 检查镜头授权与帧数，准备合成')
   self.advice('liuliang-film',dict(frames=n,fps=fps,round_trip=n,overlays=1 if fer or self.opts.get('title') else 0,audio_locked=True,reference_available=bool(sel.get('preview')),clip_start=4353 if fer else 0,clip_end=4596 if fer else min(3*fps,n)),'电影')
   if not (d/'电影记录.json').exists() or not (d/'待审.mp4').exists():
    self.archive('电影','待审.mp4','电影记录.json','通用镜头','片名')
    self.cmd('全片合成',PY,HERE/('ferrari.py' if fer else 'custom.py'),d)
   self.check()
   candidate=d/'待审.mp4'
   need(candidate.is_file() and (d/'电影记录.json').exists(),'缺少实际电影文件或镜头记录。')
   self.event(5,'刘量审片 · 全片解码、显示时码与原声校验')
   args=[PY,HERE/'quality.py',d,'--frames',n,'--fps',fps]
   if fer:args+=['--baseline',MASTER,'--allow-frames','4353:4596','--reencode-frames','4329:4596']
   self.archive('审片','审片结果.json','审片结果.json.part','初检.log','解码复核.log','视频包A.log','视频包B.log')
   self.cmd('独立技术审片',*args)
   qc=load(d/'审片结果.json')
   self.event(5,str(qc['summary'])[:200],review=False,technical_review=bool(qc['passed']))
   need(qc['passed'],'技术审片未通过，保留待审文件。')
   self.advice('liuliang-review',dict(frames=n,fps=fps,clips=len(rows),round_trip=n,passed=True,technical_checks_passed=True,source_has_audio=True,full_decode=True,baseline_compared=fer,audio_locked=fer),'审片')
   overlay=[4353/fps,4596/fps] if fer else ([3] if self.opts.get('title') else [])
   observed=dict(issues=[issue for report in observations for issue in report['issues']])
   review=self.review_export(rows,fps,qc,observed,overlay)
   self.check()
   self.event(6,'验证导出文件及版本指纹')
   need(all(item['bytes']==p.stat().st_size and item['mtime']==p.stat().st_mtime_ns for item,p in zip(manifest,refs)),'源文件在运行期间发生变化。')
   target=d/'成片.mp4';part=d/'导出中.mp4'
   need(not target.exists(),'成片已存在。')
   shutil.copyfile(candidate,part);digest=sha(candidate);need(sha(part)==digest,'文件复制后指纹不一致。')
   self.check()
   need(digest==qc['sha256'],'导出文件与技术审片指纹不一致。')
   vr.ensure(part,d)
   save(d/'交付.json',dict(finished=stamp(),sha256=digest,frames=n,fps=fps,bytes=part.stat().st_size,review=qc,videoRead=review,agents=self.s['agents'],reference=self.s['reference'],coverage='技术审片及机器检查。视频理解范围见本次报告，主观看听另行标注。'))
   os.rename(part,target)
   self.event(6,'成片已保存 · %d 帧，%.3f 秒'%(n,n/fps),state='done',digest=digest,review=True)
  except Exception as e:
   import traceback
   with (d/'执行.log').open('a') as log:traceback.print_exc(file=log)
   self.event(self.s['stage'],clean_error(e),state='cancelled' if self.cancelled.is_set() else 'held')
