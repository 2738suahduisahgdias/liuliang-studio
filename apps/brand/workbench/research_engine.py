"""Brand-agnostic analysis of an explicitly frozen local research scope."""
import copy,json,os
from pathlib import Path
from collections import Counter
import app,research_demo_data as r
TOPICS=['产品与服务质量','使用体验','效果与承诺','广告与信任','使用说明','选择与渠道','价格与价值','偏好与复购']

def generate(data,target,cache,progress):
 cache=Path(cache);cache.mkdir(parents=True,exist_ok=True);brand=data['brand'];topics=data['topic_catalog'];fp=r.fingerprint(data);pending=cache/'items.json';items=[]
 schema=copy.deepcopy(r.ITEM);schema['properties']['primary_topic']=r.en(topics);schema['properties']['topics']=r.arr(r.en(topics))
 if pending.exists():
  old=json.loads(pending.read_text())
  if old.get('fingerprint')==fp:items=r.validate_items({'items':old['items']},data['comments'][:len(old['items'])],topics)
 context=f"本次研究品牌：{brand}。研究关注：{data.get('question') or '结合评论、正文与公开资料判断值得沟通的具体用户和帖子'}。只分析输入数据，不将其他品牌的结论套用。使用给定topic_catalog，按该品牌行业解释议题。"
 for start in range(len(items),len(data['comments']),8):
  batch=data['comments'][start:start+8];nids={c['note_id'] for c in batch};uids={c.get('user_id') for c in batch}
  rows=r.checked_call(dict(brand=brand,topic_catalog=topics,posts=data['notes'],targets=batch,context_comments=[c for c in data['comments'] if c['note_id'] in nids or c.get('user_id') in uids],public_profiles=[u for u in data['users'] if u['id'] in uids]),r.obj(dict(items=r.arr(schema))),context+r.ITEM_PROMPT.replace('喜纯',brand),lambda v:r.validate_items(v,batch,topics),'project-items')
  items+=rows;pending.write_text(json.dumps(dict(fingerprint=fp,items=items),ensure_ascii=False));progress('逐条分析',len(items),len(data['comments']))
 data['items']=items;data['cross_statistics']=r.cross_statistics(data);data['statistics']=[]
 for n in data['notes']:
  ids={c['id'] for c in data['comments'] if c['note_id']==n['id'] and not c['is_author']};xs=[x for x in items if x['id'] in ids]
  data['statistics'].append(dict(note_id=n['id'],consumer_comments=len(xs),emotions=dict(Counter(x['emotion'] for x in xs)),topics=dict(Counter(t for x in xs for t in x['topics']))))
 progress('汇总核心发现',len(items),len(items));sp=cache/'synthesis.json'
 prompt=context+r.SYNTH_PROMPT+"核心发现按实际证据生成1至5项，不为凑数量重复观察；评论很少时一个声音也可，不捏造反对意见。comparison_groups为空时comparisons必须为空；设置了A/B组时做组间比较，每项必须同时引用两组原评论，不要求每个帖子都出现在每条对比中。"
 if sp.exists():v=r.validate_synthesis(json.loads(sp.read_text()),data)
 else:v=r.checked_call(data,r.SYNTH,prompt,lambda v:r.validate_synthesis(v,data),'project-synthesis');sp.write_text(json.dumps(v,ensure_ascii=False))
 data.update(v);progress('生成沟通名单与重点帖子',len(items),len(items))
 prompt=context+r.DECISION_PROMPT.replace('基于51条实际评论','基于本次实际评论').replace('priority_posts两帖各一条','priority_posts为每篇所选帖子各生成一条关注建议')
 v=r.checked_call(data,r.DECISIONS,prompt,lambda v:r.validate_decisions(v,data),'project-decisions');data.update(v)
 progress('校订沟通文案',len(items),len(items));data=r.neutral_narratives(data,cache);data=r.refine_drafts(data,cache)
 data.update(engine=r.codex_cli.engine_name(),created_at=app.now(),schema_version=3,fingerprint=fp)
 r.validate_items({'items':data['items']},data['comments'],topics);r.validate_synthesis(data,data);r.validate_decisions(data,data)
 target=Path(target);tmp=target.with_suffix('.tmp');tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2));os.replace(tmp,target);return data
