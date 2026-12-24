"""Prepare editable reply alternatives through Codex CLI; never sends messages."""
import json
import research_demo_data as research
import codex_cli
TONES=['自然克制','简短直接','温和共情']
SCHEMA=research.obj(dict(variants=dict(type='array',minItems=3,maxItems=3,items=research.obj(dict(label=research.S,body=dict(type='string',minLength=8,maxLength=240))))))

def prepare(p):
 sid=p.get('study_id')
 if sid:
  import research_store
  cfg=research_store.settings(sid);path=research_store.report_path(sid)
  if not path.exists():raise ValueError('本品牌还没有分析结果，请先运行分析')
  data=json.loads(path.read_text())
  if data.get('brand')!=cfg['brand']:raise ValueError('品牌名称已变更，请重新分析后再生成话术')
 else:data=json.loads(research.PATH.read_text())
 if p.get('fingerprint')!=data['fingerprint']:raise ValueError('分析快照已更新，请重新读取后再生成')
 cid=str(p.get('comment_id',''));comment=next((c for c in data['comments'] if c['id']==cid),None)
 if not comment:raise ValueError('原评论不在当前分析范围内')
 channel=p.get('channel');tone=p.get('tone');brief=str(p.get('brief','')).strip()
 if channel not in ['公开回复','私信'] or tone not in TONES:raise ValueError('请选择有效的沟通渠道和语气')
 if len(brief)>1500:raise ValueError('补充背景请控制在1500字以内')
 if comment.get('is_author'):raise ValueError('作者回复仅作为上下文，请选择消费者评论')
 post=next(n for n in data['notes'] if n['id']==comment['note_id'])
 item=next(x for x in data['items'] if x['id']==cid)
 profile=next((u for u in data.get('users',[]) if u['id']==comment.get('user_id')),None)
 payload=dict(brand=data.get('brand','品牌'),comment=comment,post=post,context_comments=[c for c in data['comments'] if c['note_id']==comment['note_id'] or c.get('user_id')==comment.get('user_id')],analysis=item,public_profile=profile,channel=channel,tone=tone,brand_context=brief)
 import copy
 schema=copy.deepcopy(SCHEMA)
 if tone=='简短直接':schema['properties']['variants']['items']['properties']['body']['maxLength']=65
 value=codex_cli.invoke(payload,schema,research.DRAFT_STYLE.replace('喜纯',data.get('brand','品牌'))+'''只为指定channel生成3个措辞不同、意图一致的候选。每个label用4至8字说明切入方式，body是能直接编辑的正文，不加分析或占位符。按tone调整表达：“简短直接”最多65字；“温和共情”先回应具体感受但不泛泛道歉；“自然克制”像品牌真人认真读过这条评论再说话。围绕当前comment，不替同线程其他用户作回答，不将顶层关联当直接回复。背景只包含用户补充的事实，不得从中扩展承诺。不要提用户的性别、年龄、地区或粉丝数，不做医疗建议，不发送任何内容。''')
 variants=value.get('variants',[])
 if len(variants)!=3 or len({v.get('body') for v in variants})!=3:raise ValueError('候选文案数量或差异校验未通过，请重试')
 for v in variants:
  if not str(v.get('label','')).strip() or not 8<=len(v.get('body','').strip())<=(65 if tone=='简短直接' else 240):raise ValueError('候选文案长度或标签校验未通过，请重试')
 return dict(variants=variants,engine=codex_cli.engine_name(),comment_id=cid,channel=channel,fingerprint=data['fingerprint'])
