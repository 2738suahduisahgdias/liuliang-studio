"""Shared visible-data contract for collection; no model inference or business sending."""
import re
from urllib.parse import urlparse
NOTE_FIELDS=['published_at','published_time_raw','time_precision','likes','likes_raw','likes_precision','saves','saves_raw','saves_precision','platform_comment_count','platform_comment_count_raw','note_type','tags','text_source','author_profile_visit_url','observed_at','collection_schema_version']
COMMENT_FIELDS=['source_id','published_at','comment_time_raw','time_precision','likes','likes_raw','likes_precision','reply_count_displayed','reply_count_raw','thread_root_source_id','parent_relation_type','reply_target_user_id','reply_target_text','avatar_url','profile_visit_url','observed_at','is_author']
def merge(target,incoming):
 for k,v in incoming.items():
  if v is not None and v!='' and v!=[]:target[k]=v
 return target
def profile_url(url,uid):
 u=urlparse(str(url or ''))
 return str(url) if u.scheme=='https' and u.netloc=='www.xiaohongshu.com' and u.path=='/user/profile/'+str(uid) else ''
def source_id(c):return str(c.get('source_id') or str(c.get('id','')).split(':')[-1])
def find_comment(s,nid,sid):return next((c for c in s['comments'] if c.get('note_id')==nid and source_id(c)==sid),None)
def observe(s,kind,record,raw,at,job):
 fields=NOTE_FIELDS+['title','text','url','author_id','image_urls','post_region'] if kind=='note' else COMMENT_FIELDS+['text','displayed_time','comment_region','user_id','parent_source_id']
 value={k:raw.get(k) for k in fields if k in raw};value['observed_at']=at
 import hashlib,json
 sig=hashlib.sha256(json.dumps({k:v for k,v in value.items() if k!='observed_at'},sort_keys=True,ensure_ascii=False).encode()).hexdigest()
 rows=s.setdefault('collection_observations',{}).setdefault(kind+':'+record['id'],[])
 if not rows or rows[-1]['signature']!=sig:rows.append(dict(signature=sig,job_id=(job or {}).get('id',''),value=value))
def note(s,saved,raw,at,job):
 import foundation
 if foundation.older_observation(saved,at):
  observe(s,'note',saved,raw,at,job);foundation.observation_time(saved,at);return
 merge(saved,{k:raw.get(k) for k in NOTE_FIELDS});foundation.observation_time(saved,at)
 if raw.get('collection_schema_version',0)>=2:
  if saved.get('published_at') and not re.match(r'^\d{4}-\d{2}-\d{2}',str(saved['published_at'])):saved['published_at']=None
 saved['field_read_status']={k:('已读取' if raw.get(k) is not None and raw.get(k)!='' else '本次未读取') for k in ['text','published_time_raw','likes','saves','platform_comment_count','author_id']}
 observe(s,'note',saved,raw,at,job)
 import authors
 a=authors.touch(s,saved.get('author_id'),saved.get('author'),'发帖人',saved['id'])
 u=profile_url(raw.get('author_profile_visit_url'),saved.get('author_id'))
 if a and u:a['profile_visit_url']=u
 ids={source_id(c) for c in raw.get('comments',[])}
 missing=any(c.get('kind')=='回复' and (not c.get('parent_source_id') or c['parent_source_id'] not in ids) for c in raw.get('comments',[]))
 saved['parent_relations_complete']=not missing
 saved['complete']=bool(raw.get('end_reached') and raw.get('all_replies_expanded') and raw.get('displayed_count') is not None and len(ids)==raw['displayed_count'] and not missing)
 saved['current_displayed_count']=raw.get('displayed_count')
 if raw.get('text') and raw.get('collection_schema_version',0)>=2:saved['body_kind']='已采正文'
def comment(s,saved,raw,at,job,author_id):
 import foundation
 if foundation.older_observation(saved,at):
  observe(s,'comment',saved,raw,at,job);foundation.observation_time(saved,at);return
 merge(saved,{k:raw.get(k) for k in COMMENT_FIELDS});saved.setdefault('first_seen_at',saved.get('collected_at') or at);saved['collected_at']=foundation.observation_time(saved,at)
 saved['is_author']=bool(raw.get('is_author') or saved.get('user_id') and saved['user_id']==author_id)
 saved['parent_relation_status']='已关联线程' if saved.get('parent_source_id') else '关系未读取' if saved.get('kind')=='回复' else '一级评论'
 saved['field_read_status']={k:('已读取' if raw.get(k) is not None and raw.get(k)!='' else '本次未读取') for k in ['text','user_id','comment_time_raw','comment_region','likes','parent_source_id']}
 if raw.get('comment_time_raw') and raw.get('published_at') is None and saved.get('published_at') and not re.match(r'^\d{4}-\d{2}-\d{2}',str(saved['published_at'])):saved['published_at']=None
 observe(s,'comment',saved,raw,at,job)
 import authors
 a=authors.touch(s,saved.get('user_id'),saved.get('user'),'评论人',saved['note_id'],saved['id']);u=profile_url(raw.get('profile_visit_url'),saved.get('user_id'))
 if a and u:a['profile_visit_url']=u
 if a and saved.get('avatar_url'):a['avatar']=saved['avatar_url']
def enrich_profile(a,p,at):
 if p.get('profile_schema_version',0)<2:return
 raw={k:p.get(k) for k in ['gender','gender_raw','gender_source','gender_status','age_public','age_raw','age_source','public_number','public_tags','profile_metrics','public_notes_sample','profile_schema_version']}
 a.setdefault('profile_observations',[]).append(dict(observed_at=at,value=raw))
 gender=p.get('gender') if p.get('gender') in ['男','女'] and p.get('gender_source')=='主页公开性别图标' else None
 a.update(raw);a['gender']=gender;a['gender_status']='已采集' if gender else '页面未展示';a['profile_schema_version']=2
 age=p.get('age_public');a['age_public']=age if isinstance(age,int) and not isinstance(age,bool) and 0<=age<=120 and p.get('age_source')=='主页公开年龄' else None
 a['profile_observed_at']=at
 sample=[]
 for n in p.get('public_notes_sample',[])[:6]:
  u=urlparse(str(n.get('url','')))
  if u.scheme=='https' and u.netloc=='www.xiaohongshu.com' and re.fullmatch('[a-f0-9]{24}',str(n.get('id',''))) and n['id'] in u.path:sample.append({k:n.get(k) for k in ['id','title','url','likes_raw']})
 a['public_notes_sample']=sample
 a['profile_field_status']={k:('已采集' if a.get(k) not in [None,'',[],{}] else '页面未展示') for k in ['gender','age_public','region','bio','profile_metrics','public_number']}
def queue_profiles(s,job):
 if job.get('collection_mode')!='research' or not job.get('enrich_profiles'):return
 import app,authors
 ids=set(job.get('comment_ids',[]));uids=list(dict.fromkeys(c.get('user_id') for c in s['comments'] if c['id'] in ids))
 uids+=list(dict.fromkeys(n.get('author_id') for n in s['notes'] if n['id'] in job.get('note_ids',[])))
 uids=list(dict.fromkeys(u for u in uids if authors.valid(u)));links=[];remaining=[]
 for uid in uids:
  a=authors.touch(s,uid)
  if authors.cached(a) and a.get('profile_schema_version',0)>=2:continue
  existing=next((j for j in s['jobs'] if j['kind']=='author' and j['value']==uid and j['status'] in ['queued','running','paused','verification']),None)
  if existing:
   existing.setdefault('research_parent_jobs',[])
   if job['id'] not in existing['research_parent_jobs']:existing['research_parent_jobs'].append(job['id'])
   links.append(existing['id']);continue
  if len(set(job.get('profile_job_ids',[])+links))>=job.get('profile_limit',100):remaining.append(uid);continue
  j=dict(id=app.ident('job'),kind='author',value=uid,status='queued',at=app.now(),result='补充研究用户公开资料',profile_url=a.get('profile_visit_url') or a['profile_url'],research_parent_jobs=[job['id']],profile_schema_version=2)
  s['jobs'].append(j);a['status']='queued';links.append(j['id'])
 job.update(profile_job_ids=list(dict.fromkeys(job.get('profile_job_ids',[])+links)),profile_user_count=len(uids),profile_unqueued_user_ids=remaining)
def start(s,p):
 import app,executor,time
 e=s.get('executor',{})
 if not executor.version_at_least(e.get('version'),'0.5.2'):raise ValueError('基础数据采集需要共用执行器0.5.2，请先重新加载扩展')
 if not e.get('enabled') or time.time()-e.get('last_seen',0)>=50:raise ValueError('请先连接执行器并开启自动执行')
 nids=list(dict.fromkeys(p.get('note_ids',[])))
 if not nids or len(nids)>20:raise ValueError('请选择1至20篇已收录帖子')
 if any(j['kind']=='collect' and j['status'] in ['queued','running','verification'] for j in s['jobs']):raise ValueError('请先完成或暂停现有采集轮次')
 limit=int(p.get('comment_limit',500))
 if not 1<=limit<=2000:raise ValueError('研究采集上限为1至2000条/帖')
 batch=app.ident('batch');out=[]
 for nid in nids:
  n=app.get(s['notes'],nid);u=n.get('url','');app.note_url(u)
  r=app.apply(s,'job',dict(kind='collect',value=u,comment_limit=limit,collection_mode='research',enrich_profiles=p.get('enrich_profiles') is True))
  j=app.get(s['jobs'],r['job_id']);j.update(collection_mode='research',enrich_profiles=p.get('enrich_profiles') is True,profile_limit=100,status='queued',collection_batch_id=batch,collection_batch_at=app.now(),comment_limit=limit,result='研究基础数据待采集',manual_analysis=True)
  out.append(j['id'])
 return dict(job_ids=out,batch_id=batch)


def public_scope(s,nids):
 """Only selected public source fields; excludes executor credentials and drafts."""
 ns=[n for n in s['notes'] if n['id'] in nids]
 cs=[c for c in s['comments'] if c.get('note_id') in nids]
 uids={c.get('user_id') for c in cs}|{n.get('author_id') for n in ns}
 def pick(x,keys):return {k:x.get(k) for k in keys}
 return dict(notes=[pick(n,['id','url','title','text','author','coverage','complete','current_displayed_count','body_kind','last_observed_at']+NOTE_FIELDS) for n in ns],comments=[pick(c,['id','note_id','user','user_id','text','kind','parent_source_id','comment_region','last_observed_at']+COMMENT_FIELDS) for c in cs],users=[pick(a,['id','name','gender','gender_status','gender_source','age_public','age_source','region','region_source','bio','profile_metrics','public_notes_sample','profile_observed_at','profile_status']) for a in s.get('authors',[]) if a['id'] in uids],jobs=[dict(pick(j,['id','kind','status','result','value','profile_unqueued_user_ids']),profile_job_ids=list(dict.fromkeys(j.get('profile_job_ids',[])+[a['id'] for a in s['jobs'] if j['id'] in a.get('research_parent_jobs',[])]))) for j in s['jobs'] if j.get('collection_mode')=='research' and any(n in nids for n in j.get('note_ids',[]))])
