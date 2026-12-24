"""Independent saved brand research. Original workbench state is read-only here."""
import json,os,re,secrets,threading,shutil
from pathlib import Path
import app,research_demo_data as r,research_engine,collection_schema
ROOT=app.ROOT/'data/research'
LOCK=threading.RLock()
ACTIVE=set()

def write(path,value):
 path=Path(path);path.parent.mkdir(parents=True,exist_ok=True);tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(value,ensure_ascii=False,indent=2));os.replace(tmp,path)
def folder(sid):
 if not re.fullmatch(r'brand_[a-f0-9]{12}',str(sid or '')):raise ValueError('品牌研究ID无效')
 return ROOT/sid
def settings(sid):
 p=folder(sid)/'settings.json'
 if not p.exists():raise ValueError('品牌研究不存在')
 return json.loads(p.read_text())
def report_path(sid):settings(sid);return folder(sid)/'report.json'
def migrate():
 with LOCK:
  marker=ROOT/'legacy-import.json'
  if marker.exists() or not r.PATH.exists():return
  data=json.loads(r.PATH.read_text());sid='brand_'+secrets.token_hex(6);ns=[n['id'] for n in data['notes']]
  cfg=dict(id=sid,brand=data.get('brand') or '已有研究',name=data.get('brand') or '已有研究',note_ids=ns,search_job_ids=[],question='',comparison_groups={'a':ns[:1],'b':ns[1:2]} if len(ns)==2 else {},created_at=data.get('created_at') or app.now(),updated_at=app.now())
  write(folder(sid)/'settings.json',cfg);data.update(study_id=sid,comparison_groups=cfg['comparison_groups'],topic_catalog=list(dict.fromkeys(t for x in data['items'] for t in x['topics'])));write(folder(sid)/'report.json',data);write(marker,{'study_id':sid})
def catalog():
 s=app.read();counts={}
 for c in s['comments']:counts[c['note_id']]=counts.get(c['note_id'],0)+1
 notes=[dict(id=n['id'],title=n.get('title') or '未命名作品',author=n.get('author',''),comments=counts.get(n['id'],0),collected_at=n.get('collected_at') or n.get('search_at'),search_keywords=[]) for n in s['notes']]
 valid={n['id'] for n in notes};jobs=[]
 for j in s['jobs']:
  if j['kind']!='search':continue
  ids=list(dict.fromkeys(n for n in j.get('note_ids',[]) if n in valid))
  if not ids:continue
  jobs.append(dict(id=j['id'],keyword=j['value'],at=j.get('at'),note_ids=ids,status=j['status'],comments=sum(counts.get(n,0) for n in ids)))
  for n in notes:
   if n['id'] in ids and j['value'] not in n['search_keywords']:n['search_keywords'].append(j['value'])
 return dict(notes=notes,search_tasks=list(reversed(jobs)))
def list_brands():
 migrate();out=[];s=app.read();counts={}
 for c in s['comments']:counts[c['note_id']]=counts.get(c['note_id'],0)+1
 for p in ROOT.glob('brand_*/settings.json'):
  cfg=json.loads(p.read_text());rep=p.parent/'report.json';status=run_status(cfg['id'])
  out.append(dict(cfg,comments=sum(counts.get(n,0) for n in cfg['note_ids']),has_report=rep.exists(),analysis_at=json.loads(rep.read_text()).get('created_at') if rep.exists() else None,run=status))
 return sorted(out,key=lambda x:x['updated_at'],reverse=True)
def save(p):
 with LOCK:
  migrate();sid=p.get('study_id') or 'brand_'+secrets.token_hex(6);old=settings(sid) if p.get('study_id') else {}
  if sid in ACTIVE:raise ValueError('本品牌正在分析，请完成后再改研究范围')
  brand=str(p.get('brand','')).strip();name=str(p.get('name') or brand).strip();question=str(p.get('question','')).strip()
  if not brand or len(brand)>80 or len(name)>100 or len(question)>2000:raise ValueError('请填写品牌名称，名称最多80字，关注问题最多2000字')
  if not old and any(json.loads(f.read_text())['brand'].strip().casefold()==brand.casefold() for f in ROOT.glob('brand_*/settings.json')):raise ValueError('该品牌已保存，请从品牌列表打开并调整范围')
  s=app.read();valid={n['id'] for n in s['notes']};jobs={j['id']:j for j in s['jobs'] if j['kind']=='search'}
  ids=list(dict.fromkeys(p.get('note_ids',[])));job_ids=list(dict.fromkeys(p.get('search_job_ids',[])))
  for jid in job_ids:
   if jid not in jobs:raise ValueError('搜索任务不存在')
   if 'note_ids' not in p:ids+=list(jobs[jid].get('note_ids',[]))
  ids=list(dict.fromkeys(ids))
  if len(ids)>100 or any(n not in valid for n in ids):raise ValueError('请选择最多100篇已收录作品')
  groups=p.get('comparison_groups') or {};a=list(dict.fromkeys(groups.get('a',[])));b=list(dict.fromkeys(groups.get('b',[])))
  if a or b:
   if not a or not b or set(a)&set(b) or not set(a+b)<=set(ids):raise ValueError('A/B组需分别选择至少一篇，且不能重叠或超出范围')
   groups={'a':a,'b':b}
  cfg=dict(id=sid,brand=brand,name=name,note_ids=ids,search_job_ids=job_ids,question=question,comparison_groups=groups,created_at=old.get('created_at') or app.now(),updated_at=app.now())
  write(folder(sid)/'settings.json',cfg);return cfg

def run_status(sid):
 p=folder(sid)/'run.json'
 if not p.exists():return None
 v=json.loads(p.read_text())
 if v['status']=='running' and sid not in ACTIVE:v.update(status='interrupted',message='本轮分析被服务重启中断，已有分析仍保留，可重新开始')
 return v

def detail(sid):
 cfg=settings(sid);source=r.snapshot(app.read(),cfg['note_ids']);source.update(brand=cfg['brand'],study_id=sid,comparison_groups=cfg['comparison_groups'],topic_catalog=research_engine.TOPICS)
 path=report_path(sid);report=json.loads(path.read_text()) if path.exists() else None
 history=[]
 for f in (folder(sid)/'history').glob('*.json'):
  x=json.loads(f.read_text());history.append(dict(id=f.stem,created_at=x.get('created_at'),comments=len(x.get('comments',[])),brand=x.get('brand')))
 return dict(study=cfg,source=source,foundation=collection_schema.public_scope(app.read(),cfg['note_ids']),report=report,source_current=bool(report and report.get('brand')==cfg['brand'] and report['fingerprint']==r.fingerprint(source)),run=run_status(sid),history=sorted(history,key=lambda x:x['created_at'] or '',reverse=True))

def start(sid):
 with LOCK:
  cfg=settings(sid)
  if sid in ACTIVE:raise ValueError('该品牌已有分析进行中')
  source=r.snapshot(app.read(),cfg['note_ids'])
  if not source['notes']:raise ValueError('先为品牌选择已采集作品，再开始分析')
  if not any(not c['is_author'] for c in source['comments']):raise ValueError('当前范围还没有消费者评论，请先在作品中采集评论')
  if len(source['comments'])>1000:raise ValueError('本轮请选不超过1000条评论的作品范围，避免上下文过大')
  rid='run_'+secrets.token_hex(6);source.update(brand=cfg['brand'],study_id=sid,question=cfg['question'],comparison_groups=cfg['comparison_groups'],topic_catalog=research_engine.TOPICS)
  status=dict(id=rid,status='running',stage='准备分析',done=0,total=len(source['comments']),started_at=app.now(),message='调用'+r.codex_cli.engine_name())
  write(folder(sid)/'run.json',status);write(folder(sid)/'runs'/rid/'input.json',source);ACTIVE.add(sid)
 def worker():
  def progress(stage,done,total):
   with LOCK:status.update(stage=stage,done=done,total=total);write(folder(sid)/'run.json',status)
  try:
   path=folder(sid)/'runs'/rid/'result.json';out=research_engine.generate(source,path,path.parent,progress)
   with LOCK:
    old=report_path(sid)
    if old.exists():write(folder(sid)/'history'/('analysis_'+secrets.token_hex(6)+'.json'),json.loads(old.read_text()))
    write(old,out);status.update(status='done',stage='完成',message='原评论与公开资料证据校验通过',finished_at=app.now());write(folder(sid)/'run.json',status)
  except Exception as e:
   with LOCK:status.update(status='failed',stage='分析未完成',message=str(e)[:500],finished_at=app.now());write(folder(sid)/'run.json',status)
  finally:
   with LOCK:ACTIVE.discard(sid)
 threading.Thread(target=worker,daemon=True).start();return status

def history(sid,rid):
 settings(sid)
 if not re.fullmatch('analysis_[a-f0-9]{12}',str(rid)):raise ValueError('分析版本无效')
 path=folder(sid)/'history'/(rid+'.json')
 if not path.exists():raise ValueError('分析版本不存在')
 return json.loads(path.read_text())
