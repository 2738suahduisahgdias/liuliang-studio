"""刘量 · AI 品牌洞察工作台，独立本地研究。沿用原有统计、快照及存储约定。"""
from collections import Counter
from datetime import datetime
from pathlib import Path
import csv, hashlib, io, json, os, re, secrets, threading

ROOT=Path(os.environ.get("BRAND_DATA", Path(__file__).resolve().parent/"data")).resolve()
LOCK=threading.RLock()
TOPICS=['产品与服务质量','使用体验','效果与承诺','广告与信任','使用说明','选择与渠道','价格与价值','偏好与复购']
EMOTIONS=['认可','正负混合','担忧','质疑','不满','中性','不明确']
EXPRESSIONS=['本人经历','咨询提问','意图不明','作者回应','其他']
ROUTES=['优先核验','安抚了解','公开答疑','澄清事实','关系交流','暂不介入','待补上下文']
def write(path,value):
 path=Path(path);path.parent.mkdir(parents=True,exist_ok=True);tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(value,ensure_ascii=False,indent=2));os.replace(tmp,path)
def folder(sid):
 if not re.fullmatch(r'brand_[a-f0-9]{12}',str(sid or '')):raise ValueError('品牌研究ID无效')
 return ROOT/sid
def snapshot(s,note_ids=None):
 note_ids=note_ids or []
 notes=[]
 for nid in note_ids:
  n=next((n for n in s['notes'] if n['id']==nid),None)
  if not n:raise ValueError('所选作品不存在，请重新选择：'+nid)
  n={k:n.get(k) for k in ['id','title','text','author','author_id','url','likes','coverage','displayed_count','collected_at','all_replies_expanded','body_kind','published_at','published_time_raw','time_precision','saves','tags','platform_comment_count','last_observed_at','complete','current_displayed_count','text_source']}
  n['body_kind']=n.get('body_kind') or ('已采摘要' if '摘要' in (n['text'] or '') else '已采正文片段');notes.append(n)
 cs=[]
 for c in s['comments']:
  if c.get('note_id') not in note_ids:continue
  row={k:c.get(k) for k in ['id','note_id','source_id','user','user_id','text','is_author','kind','parent_source_id','parent_seq','seq','published_at','displayed_time','likes','collected_at','comment_time_raw','time_precision','likes_raw','reply_count_displayed','comment_region','parent_relation_type','reply_target_user_id','last_observed_at']}
  n=next(n for n in notes if n['id']==row['note_id']);row['is_author']=bool(row['is_author'] or row['user_id'] and row['user_id']==n['author_id']);cs.append(row)
 return dict(notes=notes,comments=cs,users=[])

def fingerprint(data):return hashlib.sha256(json.dumps({k:data.get(k,[]) for k in ['notes','comments','users']},sort_keys=True,ensure_ascii=False).encode()).hexdigest()
def calculate(data):
 items=data['items']
 data['statistics']=[]
 for n in data['notes']:
  ids={c['id'] for c in data['comments'] if c['note_id']==n['id'] and not c['is_author']};xs=[x for x in items if x['id'] in ids]
  data['statistics'].append(dict(note_id=n['id'],consumer_comments=len(xs),emotions=dict(Counter(x['emotion'] for x in xs)),topics=dict(Counter(t for x in xs for t in x['topics']))))
 data['fingerprint']=fingerprint(data)
 data['revision']=secrets.token_hex(8)
 data['updated_at']=datetime.now().astimezone().isoformat(timespec='seconds')
 write(folder(data['study_id'])/'report.json',data)
 return data

def catalog():
    studies=[]
    for path in ROOT.glob('brand_*/report.json'):
        if path.is_symlink() or path.parent.is_symlink():
            continue
        data=json.loads(path.read_text(encoding='utf-8'))
        studies.append({k:data[k] for k in ('study_id','brand','updated_at')})
    return dict(studies=sorted(studies,key=lambda x:x['updated_at'],reverse=True),
                topics=TOPICS+['未标注'],emotions=EMOTIONS+['未标注'],
                expressions=EXPRESSIONS+['未标注'],routes=ROUTES+['未标注'])

def load(sid):
    path=folder(sid)/'report.json'
    if not path.exists():raise ValueError('研究不存在')
    return json.loads(path.read_text(encoding='utf-8'))

def mark_item(c, fields):
    if c['is_author']:
        fields['expression']='作者回应'
    item={'id':c['id']}
    for key,choices in (('primary_topic',TOPICS), ('emotion',EMOTIONS), ('expression',EXPRESSIONS), ('route',ROUTES)):
        value=fields.get(key) or '未标注'
        if value!='未标注' and value not in choices:
            raise ValueError('请使用支持的标签或留空。可在导入后单独标注。')
        if not c['is_author'] and value=='作者回应': raise ValueError('作者回应仅限作者')
        item[key]=value
    item.update(topics=[item['primary_topic']],subject=c['text'])
    return item

def import_csv(p):
    brand=p['brand'].strip()
    if not 1<=len(brand)<=80:raise ValueError('研究名称应为 1 至 80 字')
    reader=csv.DictReader(io.StringIO(p['csv'].lstrip('\ufeff'),newline=''),strict=True)
    headers=reader.fieldnames or []
    if not {'帖子标题','原评论'}<=set(headers) or len(headers)!=len(set(headers)):
        raise ValueError('需要 UTF-8 CSV，包含“帖子标题”和“原评论”两列，表头不能重复')
    notes={};comments=[];items=[];aliases={}
    for i,row in enumerate(reader,1):
        title=(row.get('帖子标题') or '').strip()
        text=(row.get('原评论') or '').strip()
        if not title or not text or len(title)>250 or len(text)>4000 or None in row:
            raise ValueError(f'第 {i} 条数据不完整、列数不一致或超过字数限制')
        nid=notes.setdefault(title,'n'+str(len(notes)+1))
        if len(notes)>100 or i>1000:raise ValueError('每份研究最多 100 篇帖子、1000 条评论')
        uid=(row.get('用户') or '').strip()
        # Pseudonyms are scoped to this single import. Do not store source handles.
        alias=aliases.setdefault(uid,str(len(aliases)+1)) if uid else ''
        c=dict(id=f'c{i}',note_id=nid,text=text,user=('匿名 '+alias if alias else '未标识'),
               user_id=alias,is_author=row.get('角色') in ('作者','作者回复'),seq=i)
        comments.append(c)
        items.append(mark_item(c,dict(primary_topic=row.get('主议题'),emotion=row.get('情绪'),
                             expression=row.get('表达性质'),route=row.get('沟通判断'))))
    if not comments:raise ValueError('没有可用评论')
    data=snapshot({'comments':comments,'notes':[{'title':t,'id':n} for t,n in notes.items()]},list(notes.values()))
    data.update(study_id='brand_'+secrets.token_hex(6),brand=brand,items=items)
    return calculate(data)

def annotate(p):
    with LOCK:
        data=load(p['study_id'])
        if data['revision']!=p['revision']:raise ValueError('研究已被其他窗口更新，请刷新后重新标注')
        for i,c in enumerate(data['comments']):
            if p['id']==c['id']:
                data['items'][i]=mark_item(c,p)
                return calculate(data)
        raise ValueError('评论不存在')
