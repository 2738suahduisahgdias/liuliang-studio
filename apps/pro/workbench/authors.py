"""Local identity directory. Stable profile IDs, never nicknames, are keys."""
import re,time
from datetime import datetime
import app
TTL=7*86400
def valid(uid):return bool(re.fullmatch(r'[a-f0-9]{24}',str(uid or '')))
def touch(s,uid,name='',role='',note_id='',comment_id=''):
 if not valid(uid):return None
 rows=s.setdefault('authors',[]);a=next((a for a in rows if a['id']==uid),None)
 if not a:
  a=dict(id=uid,name='',aliases=[],roles=[],note_ids=[],comment_ids=[],profile_url='https://www.xiaohongshu.com/user/profile/'+uid,status='uncollected',first_seen=app.now());rows.append(a)
 name=str(name or '').strip()[:100]
 if name and name!=a['name']:
  if a['name'] and a['name'] not in a['aliases']:a['aliases'].append(a['name'])
  a['name']=name
 for key,value in [('roles',role),('note_ids',note_id),('comment_ids',comment_id)]:
  if value and value not in a[key]:a[key].append(value)
 if note_id and role in ['发帖人','评论人']:
  key='posted_note_ids' if role=='发帖人' else 'participated_note_ids'
  if note_id not in a.setdefault(key,[]):a[key].append(note_id)
 return a
def backfill(s):
 if s.get('authors_migrated'):return
 for n in s.get('notes',[]):touch(s,n.get('author_id'),n.get('author'),'发帖人',n['id'])
 for c in s.get('comments',[]):touch(s,c.get('user_id'),c.get('user'),'评论人',c.get('note_id',''),c.get('id',''))
 s['authors_migrated']=True
 s.setdefault('authors',[])
def cached(a):return a and a.get('profile_status') in ['collected','undisclosed'] and 0<=time.time()-a.get('checked_epoch',0)<TTL
def profile(s,p):
 if not valid(p.get('id')) or not p.get('name'):raise ValueError('作者身份不完整')
 a=touch(s,p['id'],p['name']);region=str(p.get('region','')).strip()[:40]
 from urllib.parse import urlparse
 avatar=str(p.get('avatar',''));u=urlparse(avatar)
 if u.scheme!='https' or not (u.hostname or '').endswith('.xhscdn.com'):avatar=''
 a.update(avatar=avatar,region=region,bio=str(p.get('bio',''))[:2000],stats=str(p.get('stats',''))[:500],profile_status='collected' if region else 'undisclosed',status='collected' if region else 'undisclosed',checked_at=app.now(),checked_epoch=time.time(),region_source='作者主页公开IP属地',error='')
 location(s, a['id'], '主页', a['id'], region, '已采集' if region else '未公开', a['checked_at'])
 import collection_schema
 collection_schema.enrich_profile(a,p,a['checked_at'])
 return a
def local(s,action,p):
 backfill(s)
 if action=='authors-index':return {'count':len(s['authors'])}
 ids=list(dict.fromkeys(p.get('ids',[])))
 if not ids or len(ids)>100:raise ValueError('请选择1至100位作者')
 count=0
 for uid in ids:
  a=app.get(s['authors'],uid)
  if any(j['kind']=='author' and j['value']==uid and j['status'] in ['queued','running','verification','paused'] for j in s['jobs']):continue
  if action=='authors-fill' and cached(a):continue
  s['jobs'].append(dict(id=app.ident('job'),kind='author',value=uid,status='queued',at=app.now(),result='等待采集作者公开资料',profile_url=a.get('profile_visit_url') or a['profile_url']))
  a['status']='queued';count+=1
 return {'count':count}

# The timestamp is when we saw the display, not when the user moved.
REGIONS = '北京 天津 上海 重庆 河北 山西 辽宁 吉林 黑龙江 江苏 浙江 安徽 福建 江西 山东 河南 湖北 湖南 广东 海南 四川 贵州 云南 陕西 甘肃 青海 台湾 内蒙古 广西 西藏 宁夏 新疆 香港 澳门'.split()
REGION_TAIL = re.compile(r'(' + '|'.join(REGIONS) + r')$')

def location(s, uid, source, record_id, region, status, at, observation=''):
    if not valid(uid):
        return
    a = touch(s, uid)
    history = a.setdefault('locations', [])
    item = dict(source=source, record_id=record_id, region=region, status=status,
                observed_at=at, observation=observation)
    # Incremental snapshots during the same collection should not add duplicates.
    if not any(all(old.get(k) == item[k] for k in ('source','record_id','region','status','observation'))
               for old in history if observation):
        history.append(item)

def comment_location(s, comment, at, observation):
    raw = str(comment.get('displayed_time') or '').strip()
    found = REGION_TAIL.search(raw)
    region = str(comment.get('comment_region') or (found[1] if found else ''))[:60]
    status = '已采集' if region else '采集失败' if comment.get('date_read_failed') else '采集不到'
    comment.update(comment_region=region, comment_region_status=status)
    location(s, comment.get('user_id'), '评论', comment['id'], region, status, at, observation)

def migrate_locations(s):
    if s.get('author_locations_migrated'):
        return
    for a in list(s.get('authors', [])):
        if a.get('profile_status'):
            location(s, a['id'], '主页', a['id'], a.get('region',''),
                     '已采集' if a.get('region') else '未公开', a.get('checked_at',''), 'legacy')
    for c in s['comments']:
        comment_location(s, c, c.get('collected_at') or '', 'legacy')
    s['author_locations_migrated'] = True
