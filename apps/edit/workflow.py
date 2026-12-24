"""刘量 · AI 视频剪辑工作台的固定任务流。网页不能指定命令、模型参数、磁盘路径或脚本。"""
from pathlib import Path
import os,sys,json,subprocess as sp,time,datetime,hashlib,shutil,signal,threading,re,secrets,math
from fractions import Fraction
import ll_av_gate as av
import ll_review_input as ri
from concurrent.futures import ThreadPoolExecutor
from importlib.util import spec_from_file_location,module_from_spec
HERE=Path(__file__).resolve().parent
WORK=HERE.parent.parent
RUNS=HERE/'任务'
RUNS.mkdir(exist_ok=True)
SK=Path(os.environ.get('LIULIANG_SKILLS',WORK/'skills')).resolve()
os.environ['LIULIANG_SKILLS']=str(SK)
os.environ['REVIEW_PYTHON']=sys.executable
K=SK/'liuliang-koubo-edit/scripts'
F=SK/'liuliang-film/scripts'
R=SK/'liuliang-review/scripts'
PY=sys.executable
os.environ['PYTHONDONTWRITEBYTECODE']='1'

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
 p=av.reader.provider_status()
 return dict(skills=[(d.parent/'SKILL.md').exists() and (d/sc).exists() for d,sc in [(K,'koubo.py'),(F,'shot.py'),(R,'review.py')]],codex=bool(p['ready']),provider=p,storage=round(shutil.disk_usage(HERE).free/1e9,1))
def probe(src):
 q=sp.check_output(['ffprobe','-v','error','-protocol_whitelist','file','-format_whitelist','mov','-show_streams','-of','json',src],timeout=50)
 streams=json.loads(q)['streams']
 v,a=[[s for s in streams if s['codec_type']==k] for k in ('video','audio')]
 need(len(v)==len(a)==1,'请选择单个视频轨和原声轨的 MP4 或 MOV。')
 v=v[0];fps=Fraction(v['avg_frame_rate'])
 need(fps.denominator==1 and 1<=fps<=120 and v['width']*v['height']<=8847360 and v.get('pix_fmt') in ('yuv420p','yuvj420p','yuv422p','yuv444p') and v.get('color_transfer') not in ('smpte2084','arib-std-b67'),'请选择整数固定帧率的常规 8 位 SDR 视频，最高支持 4K。')
 return dict(fps=int(fps),width=v['width'],height=v['height'],frames=int(v['nb_frames']),seconds=float(v['duration']))
def media_file(folder):
 return folder/'原片.mp4'
def fx_roots():
 base=Path(yx.DEFAULT).parent if Path(yx.DEFAULT).is_file() else Path(yx.DEFAULT)
 return [p for p in (base/'files',base/'public',base/'public/assets',base/'public/library',base/'public/library/video-shotcraft',base/'public/library/lieflat-lens') if p.exists()]
def library(query,limit=15,lib=None):
 # Each built-in card maps to an actual title renderer in custom.select().
 terms=query.casefold().split()
 has_lib=bool(os.environ.get('YINGXU_ROOT') or Path(yx.DEFAULT).exists())
 result=(yx.search(yx.DEFAULT,terms,lib,limit) if has_lib else dict(counts={},matched=0,items=[],errors=[]))
 cards=[]
 for key,name,use in [
    ('push','图文推入','字幕、对话开场'),('bounce','弹性落版','鼓点式强调'),('film','相纸滑入','旅行胶片开场'),
    ('ink-title','笔锋显字','山水国风片头'),('tech','取景框聚焦','科技、产品开场')]:
  if all(word in ('口播 '+name+' '+use+' '+key) for word in terms):
   cards.append(dict(name=name,usage=use,id='title-'+key,library='内置片头',source='刘量剪辑室',restrictions='填写开场片名后应用'))
 result['items']=(cards+result['items'])[:limit]
 result['counts']['titles']=dict(total=5,matched=len(cards),previews=0)
 result['matched']+=len(cards)
 return result
def lookup(key):
 return next((x for x in library('',900)['items'] if x['id']==key),None)
def clean_error(e):
 if isinstance(e,sp.CalledProcessError):return '脚本返回错误 '+str(e.returncode)+'，详细原因已保存在任务日志。'
 return str(e).replace(str(WORK),'项目').replace(str(Path.home()),'本机')[:260]
def stop_tree(proc,force=False):
 if proc.poll() is not None:return
 if os.name=='nt':
  try:
   sp.run([str(Path(os.environ['SystemRoot'])/'System32/taskkill.exe'),'/PID',str(proc.pid),'/T','/F'],timeout=5,check=True,stdout=sp.DEVNULL,stderr=sp.DEVNULL)
  except (OSError,sp.SubprocessError):
   if proc.poll() is None:proc.kill()
 else:os.killpg(proc.pid,signal.SIGKILL if force else signal.SIGTERM)

class Job:
 def __init__(self,d,options=None):
  self.av_consent=False
  self.human_audio_verified=False
  self.d=d; self.path=d/'任务.json';self.cancelled=threading.Event()
  self.lock=threading.RLock(); self.procs=set()
  if options is not None:
   self.s=dict(id=d.name,name=options['name'],kind=options['kind'],created=stamp(),state='queued',stage=0,events=[],agents={},mode=options['mode'])
   save(d/'参数.json',options);save(self.path,self.s)
  else:self.s=load(self.path)
  self.opts=load(d/'参数.json')
 def event(self,i,msg,**kw):
  with self.lock:
   self.s.update(kw);self.s.update(stage=i,message=msg,updated=stamp());self.s['events'].append(dict(time=stamp(),stage=i,message=msg))
   save(self.path,self.s)
 def check(self):
  if self.cancelled.is_set():raise InterruptedError('已取消。已完成的步骤保留在本机。')
 def cancel(self):
  self.cancelled.set()
  with self.lock:
   for p in self.procs.copy():
    if p.poll() is None:
     try:stop_tree(p)
     except OSError:pass
 def cmd(self,tag,*args,output=None):
  self.check()
  with (self.d/'执行.log').open('ab') as log:
   log.write((stamp()+' '+tag+' '+json.dumps(list(map(str,args)),ensure_ascii=False)+'\n').encode());log.flush()
   out=(self.d/(output+'.part')).open('wb') if output else log
   try:
    proc=sp.Popen(list(map(str,args)),cwd=self.d,stdin=sp.DEVNULL,stdout=out,stderr=log,start_new_session=os.name!='nt',creationflags=sp.CREATE_NEW_PROCESS_GROUP if os.name=='nt' else 0)
    with self.lock:self.procs.add(proc)
    try:
     while proc.poll() is None:
      if self.cancelled.wait(.4):
       try:stop_tree(proc);proc.wait(timeout=5)
       except (OSError,sp.TimeoutExpired):
        if proc.poll() is None:stop_tree(proc,True)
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
   self.s['agents'][title]={k:a.get(k) for k in ('ok','decision','summary','tokens','model','provider','reason')}
   self.event(self.s['stage'],title+'智能体 · '+str(a.get('summary') or a.get('reason') or '未返回意见')[:140])
  need(a.get('ok'),title+'智能体未成功返回，本次未放行。可检查本机视频理解模型登录或 API Key 后继续。')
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
   src=media_file(d)
   self.event(1,'导入原片，检查画幅、帧率与原声轨',state='running')
   need(all(summary()['skills']),'本机缺少刘量技能或必要脚本。')
   need(summary()['storage']>=6,'磁盘剩余空间不足 6 GB。')
   media=probe(src);fps=media['fps']
   gate=d/'视听验收'
   gate.mkdir(exist_ok=True)
   self.event(1,'检查原片画面、原声与剪辑风险',review=False)
   av.run(src,gate/'原片',stage='source',consent=self.av_consent,check=self.check)
   refs=[src]
   manifest=[dict(name=p.name,bytes=p.stat().st_size,mtime=p.stat().st_mtime_ns,sha256=sha(p)) for p in refs]
   if (d/'导入.json').exists():need(manifest==load(d/'导入.json')['files'],'任务文件发生变动，请新建任务。')
   save(d/'导入.json',dict(files=manifest,media=media,skills={f.parent.name:sha(f) for f in [K.parent/'SKILL.md',F.parent/'SKILL.md',R.parent/'SKILL.md']}))
   self.event(1,'已读取 %s 帧原片，%s × %s，%s 帧/秒'%(media['frames'],media['width'],media['height'],fps),source=media)
   self.event(2,'导演与动效素材库 · 检索本地案例，核对预览文件')
   result=library('口播',6)
   ref=self.opts.get('ref')
   if ref:
    chosen=lookup(ref);need(chosen,'所选案例已离线。');result['items']=[chosen]+[x for x in result['items'] if x['id']!=ref]
   need(result['items'],'导演与动效素材库没有读到对应案例，请检查素材盘。')
   sel=result['items'][0]
   if sel.get('preview') and any(Path(sel['preview']).resolve().is_relative_to(r.resolve()) for r in fx_roots()):self.cmd('动效预览抽帧','ffmpeg','-nostdin','-v','error','-y','-protocol_whitelist','file','-i',sel['preview'],'-frames:v','1','-vf','scale=480:-2',d/'选材.jpg')
   save(d/'选材.json',result)
   self.event(2,'已选择「'+sel['name']+'」作为动作参考，保留素材来源',reference={k:sel[k] for k in ('name','id','library')})
   self.event(3,'刘量口播剪辑 · 校准原片和剪辑表')
   edl=d/'剪点.csv'
   if not edl.exists():
    t=0;clips=[]
    for a,b in self.opts['cuts'] or [[0,media['seconds']]]:
     need(0<=a<b<=media['seconds']+.001,'剪点超出原片。')
     clips.append({'source':src.name,'example':False,'duration':media['seconds'],'in':a,'out':min(b,media['seconds']),'at':round(t,6)});t+=min(b,media['seconds'])-a
    save(d/'交接.json',{'schema':'liuliang.brief.v1','role':'自媒体创作者','owner':'liuliang-koubo-edit','clock':'seconds, out exclusive','clips':clips})
    self.cmd('网页剪点转换',PY,K/'brief.py',d/'交接.json',src,'--out',edl)
   koubo=plugin('koubo',K/'koubo.py')
   rows=koubo.read_edl(edl,fps,koubo.media(src,fps));n=rows[-1]['end_frame']
   self.s.update(frames=n,fps=fps,clips=len(rows),seconds=round(n/fps,3))
   ctx=dict(frames=n,fps=fps,clips=len(rows),source_frames=media['frames'],source_has_audio=True,cut_bounds_valid=True)
   self.event(3,'按原片重新剪辑 %d 段，共 %d 帧。原声保持原速。'%(len(rows),n))
   with ThreadPoolExecutor(max_workers=1) as pool:
    opinion=pool.submit(self.advice,'liuliang-koubo-edit',ctx,'口播')
    if not (d/'时间线.json').exists():
     if (d/'净剪.mp4').exists():(d/'净剪.mp4').rename(d/('净剪未完成-'+secrets.token_hex(3)+'.mp4'))
     self.cmd('口播净剪',PY,K/'koubo.py','render',edl,src,d/'净剪.mp4','--fps',fps,'--out',d/'时间线.json')
    timeline=load(d/'时间线.json')
    need(timeline['round_trip_frames']==n and timeline['csv_sha256']==sha(edl),'净剪切点与索引不一致。')
    self.event(3,'完成 %d 帧反查，正在核对每段原声与画面'%n)
    if not (d/'声画证据.json').exists():self.cmd('口播逐段比对',PY,K/'evidence.py',d/'时间线.json',output='声画证据.json')
    ev=load(d/'声画证据.json');need(len(ev['results'])==len(rows) and ev['cut_frames']==n,'原片与剪辑映射不完整。')
    corr=[r['mono_corr'] for r in ev['results'] if isinstance(r['mono_corr'],(float,int))]
    mae=max(r['luma_MAE_max'] for r in ev['results'])
    self.event(3,'声画映射完成 · %d 段，%d 帧'%(len(rows),n),minCorr=min(corr) if corr else None,maxLumaError=mae)
    opinion.result()
   self.check()
   self.event(4,'刘量电影制作 · 检查镜头授权与帧数，准备合成')
   self.advice('liuliang-film',dict(frames=n,fps=fps,round_trip=n,overlays=1 if self.opts.get('title') else 0,audio_locked=True,reference_available=bool(sel.get('preview')),clip_start=0,clip_end=min(3*fps,n)),'电影')
   if not (d/'电影记录.json').exists() or not (d/'待审.mp4').exists():
    self.archive('电影','待审.mp4','电影记录.json','通用镜头','片名')
    self.cmd('全片合成',PY,HERE/'custom.py',d)
   self.check()
   candidate=d/'待审.mp4'
   need(candidate.is_file() and (d/'电影记录.json').exists(),'缺少实际电影文件或镜头记录。')
   self.event(5,'刘量审片 · 全片解码、显示时码与原声校验')
   args=[PY,HERE/'quality.py',d,'--frames',n,'--fps',fps]
   self.archive('审片','审片结果.json','审片结果.json.part','初检.log','解码复核.log','视频包A.log','视频包B.log')
   self.cmd('独立技术审片',*args)
   qc=load(d/'审片结果.json')
   self.event(5,str(qc['summary'])[:200],review=False,technical_review=bool(qc['passed']))
   need(qc['passed'],'技术审片未通过，保留待审文件。')
   self.event(5,'核对待审视频画面、声音与剪点')
   points=[r['end_frame']/fps for r in rows[:-1]]
   project=ri.speech(d,src,rows,fps,self.opts['title'],points)
   if len(rows)==1 and not rows[0]['source_start'] and rows[0]['source_end']==media['frames']:
    project['sources'][0]['evidence']=str(gate/'原片')
   review=ri.candidate(candidate,gate,project,consent=self.av_consent,check=self.check,human_audio_verified=self.human_audio_verified)
   if review.get('status')=='pending_human_audio':
    self.event(5,'画面审片与本地声学电平已通过 · 当前模型未直听原声，请在下方复听后签收导出',state='held',review=False,pendingHumanAudio=True)
    return
   self.s.pop('pendingHumanAudio',None)
   need(review.get('status')=='passed' and av.verified(candidate,gate),'成片视听未通过，仅保留未审稿。')
   if review.get('repaired'):
    self.archive('审片结果.json','初检.log','解码复核.log','视频包A.log','视频包B.log')
    self.cmd('重混后独立技术审片',*args)
    qc=load(d/'审片结果.json')
    need(qc['passed'] and qc['sha256']==review['sha256'],'重混后技术审片未通过。')
   self.advice('liuliang-review',dict(frames=n,fps=fps,clips=len(rows),round_trip=n,passed=True,technical_checks_passed=True,source_has_audio=True,full_decode=True,baseline_compared=False,audio_locked=True),'审片')
   self.check()
   self.event(6,'验证导出文件及版本指纹')
   need(all(item['bytes']==p.stat().st_size and item['mtime']==p.stat().st_mtime_ns for item,p in zip(manifest,refs)),'源文件在运行期间发生变化。')
   target=d/'成片.mp4';part=d/'导出中.mp4'
   need(not target.exists(),'成片已存在。')
   shutil.copyfile(candidate,part);digest=sha(candidate);need(sha(part)==digest,'文件复制后指纹不一致。')
   self.check()
   need(av.verified(src,gate/'原片',stage='source'),'原片已改变，需要重新核验。')
   need(av.verified(part,gate) and sha(part)==sha(candidate),'视听验收记录已失效，请重新执行。')
   save(d/'交付.json',dict(finished=stamp(),sha256=digest,frames=n,fps=fps,bytes=part.stat().st_size,review=qc,agents=self.s['agents'],reference=self.s['reference'],coverage='技术审片与模型分窗视听验收。人工审片另行记录。'))
   os.rename(part,target)
   self.event(6,'成片已保存 · %d 帧，%.3f 秒'%(n,n/fps),state='done',review=True,digest=digest)
  except Exception as e:
   import traceback
   with (d/'执行.log').open('a') as log:traceback.print_exc(file=log)
   self.event(self.s['stage'],clean_error(e),state='cancelled' if self.cancelled.is_set() else 'held')

