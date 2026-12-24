"""Read/write bridge for Codex. Does not automate a browser or send messages."""
import argparse
import re
from urllib.parse import urlparse
import json
from pathlib import Path
import app
import authors
import collection_schema
import foundation
import work_archive

def import_search(s,rows,job,checkpoint=None):
    ids=list(job.get('note_ids',[]))
    at=app.now()
    work_archive.stage_search(s,job,rows,at,checkpoint)
    for raw in rows[:job['limit']]:
        nid=str(raw.get('id',''));url=str(raw.get('url',''))
        if not re.fullmatch(r'[a-f0-9]{24}',nid):raise ValueError('搜索结果ID无效')
        app.note_url(url)
        if work_archive.note_id(url)!=nid:raise ValueError('作品链接与ID不一致')
        title=str(raw.get('title','')).strip()
        if not title:raise ValueError('搜索结果缺少标题')
        row={k:str(raw.get(k) or '').strip() for k in ['title','author','author_id','url','cover_url','likes','published_at','published_time_raw','note_type','author_avatar_url']}
        for key in ['platform_comment_count','saves']:
            if isinstance(raw.get(key),(int,float)) and raw[key]>=0:row[key]=raw[key]
        row['search_fields_observed_at']=at
        from urllib.parse import urlparse
        cover=urlparse(row['cover_url'])
        if row['cover_url'] and (cover.scheme!='https' or not (cover.hostname or '').endswith('.xhscdn.com')):row['cover_url']=''
        avatar=urlparse(row.get('author_avatar_url',''))
        if row.get('author_avatar_url') and (avatar.scheme!='https' or not (avatar.hostname or '').endswith('.xhscdn.com')):row['author_avatar_url']=''
        if 'author_region' in raw:row.update(author_region=str(raw.get('author_region',''))[:40],author_region_source='作者主页公开IP属地',author_region_checked_at=app.now())
        row.update(id=nid,search_at=at)
        if job.get('note_type') in ['图文','视频']:row['note_type']=job['note_type']
        old=next((n for n in s['notes'] if n['id']==nid),None)
        first=(old or {}).get('first_seen_at',(old or {}).get('collected_at') or (old or {}).get('search_at') or ('' if old else row['search_at']))
        if old and raw.get('title_missing') and old.get('title') and old['title']!='搜索页未展示标题':row.pop('title',None)
        work_archive.protect_author(old or {},row)
        if old:foundation.merge(old,row)
        else:s['notes'].append(dict(row,text='',collected_count=0,displayed_count=None,complete=False,coverage='尚未采集评论'))
        saved=app.get(s['notes'],nid)
        saved.setdefault('first_seen_at',first);foundation.track(saved,row['search_at']);foundation.source(s,'note',saved,job,row['search_at']);foundation.observation(s,'note',saved,row['search_at'],job)
        authors.touch(s,saved.get('author_id'),saved.get('author'),'发帖人',nid)
        if nid not in ids:ids.append(nid)
    job.update(note_ids=ids[:job['limit']],search_only=True)


def import_detail(s,raw,job):
    nid=raw['id'];app.note_url(raw['url'])
    if work_archive.note_id(raw['url'])!=nid or work_archive.note_id(job['value'])!=nid:raise ValueError('图文详情与指定作品不一致')
    n=app.get(s['notes'],nid)
    urls=raw.get('image_urls',[])
    if not urls:raise ValueError('作品图片尚未读到，保留上次有效图文')
    at=app.now()
    fields={k:raw.get(k) for k in ['title','text','author','author_id','published_at','published_time_raw','post_region','url']}
    work_archive.protect_author(n,fields)
    foundation.merge(n,fields);n.update(image_urls=urls[:18],detail_at=at);n.setdefault('first_seen_at',at)
    foundation.track(n,at)
    work_archive.stage_detail(s,{**raw,'image_urls':urls[:18]},n,job,at,False)
    authors.touch(s,n.get('author_id'),n.get('author'),'发帖人',nid);foundation.source(s,'note',n,job,at);foundation.observation(s,'note',n,at,job)
    job['note_ids']=[nid]

def import_notes(s,batch,job=None):
    if job and job.get('kind') is not None and job.get('kind') not in ['collect','search']:raise ValueError('发送核验不得写入采集批次')
    added=0
    for raw in batch['notes']:
        nid=raw['id']
        if job and job.get('kind')=='collect' and job.get('value') and re.search(r'/(?:explore|discovery/item|search_result(?:_ai)?)/([0-9a-f]{24})',urlparse(app.note_url(job['value'])).path).group(1)!=nid:raise ValueError('采集数据与指定作品不一致')
        n={k:raw.get(k) for k in ['id','title','text','author','author_id','url','displayed_count','end_reached','published_at','published_time_raw','note_type']}
        if not n.get('title'):
            previous=next((x for x in s['notes'] if x['id']==nid),{})
            n['title']=previous.get('title') or (n.get('text') or '无独立标题').splitlines()[0][:100]
            n['title_source']='正文首句'
        n['collected_at']=batch['date']
        if raw.get('image_urls'):n['image_urls']=list(dict.fromkeys(raw['image_urls']))[:18]
        existing=next((x for x in s['notes'] if x['id']==nid),None)
        work_archive.protect_author(existing or {},n)
        stale_note=bool(existing and work_archive.older_detail(existing,batch['date']))
        if existing and not stale_note:foundation.merge(existing,n)
        elif existing:
            foundation.observation(s,'note',{**existing,**{k:v for k,v in n.items() if v not in [None,'',[]]}},batch['date'],job)
        else:s['notes'].append(n)
        saved_note=app.get(s['notes'],nid);saved_note.setdefault('first_seen_at',(existing or {}).get('first_seen_at') or (existing or {}).get('search_at') or ('' if existing else n['collected_at']));foundation.track(saved_note,batch['date']);foundation.source(s,'note',saved_note,job,batch['date'])
        authors.touch(s,saved_note.get('author_id'),saved_note.get('author'),'发帖人',nid)
        if 'post_region' in raw:
            region = str(raw.get('post_region') or '')[:60]
            n['post_region'] = region
            n['post_region_status'] = '已采集' if region else '采集不到'
            if not stale_note:
                foundation.merge(app.get(s['notes'],nid),{'post_region':region});app.get(s['notes'],nid)['post_region_status']=n['post_region_status']
            authors.location(s,n.get('author_id'),'作品',nid,region,n['post_region_status'],batch['date'],
                             job['id'] if job else batch['date'])
        for source in raw['comments']:
            prior=collection_schema.find_comment(s,nid,source['source_id'])
            key=prior['id'] if prior else nid+':'+source['source_id']
            if prior and foundation.older_observation(prior,batch['date']):
                foundation.observation_time(prior,batch['date'])
                if job:
                    job['comment_ids']=list(dict.fromkeys(job.get('comment_ids',[])+[key]))
                    prior['collection_job_ids']=list(dict.fromkeys(prior.get('collection_job_ids',[])+[job['id']]))
                foundation.source(s,'comment',prior,job,batch['date'])
                foundation.observation(s,'comment',{**prior,**source,'id':key},batch['date'],job)
                collection_schema.observe(s,'comment',prior,source,batch['date'],job)
                continue
            authors.touch(s,source.get('user_id'),source.get('user'),'评论人',nid,key)
            category,reason=app.classify(source['text'])
            c={**source,'id':key,'note_id':nid,'category':category,'reason':reason,'stage':'未跟进',
                'classification_method':'规则初筛，待人工核实'}
            old=next((x for x in s['comments'] if x['id']==key),None)
            links=list((old or {}).get('collection_job_ids',[]))
            if job and job['id'] not in links:links.append(job['id'])
            c['collection_job_ids']=links
            c.update(collected_at=batch['date'],last_observed_at=batch['date'],first_seen_at=(old or {}).get('first_seen_at') or (old or {}).get('collected_at') or ('' if old else batch['date']),comment_time_raw=source.get('displayed_time',''),parent_relation_status='已关联' if source.get('parent_source_id') else '父评论关系缺失' if source.get('kind')=='回复' else '一级评论')
            if not source.get('user_id'):c['identity_status']='稳定用户ID缺失'
            else:c['profile_url']='https://www.xiaohongshu.com/user/profile/'+source['user_id']
            urls=[]
            import features
            for u in source.get('image_urls',[])[:9]:
                try:features.image_url(u);urls.append(u)
                except ValueError:pass
            c['image_urls']=list(dict.fromkeys((old or {}).get('image_urls',[])+urls))
            c['image_results']=(old or {}).get('image_results',{})
            if job:job['comment_ids']=list(dict.fromkeys(job.get('comment_ids',[])+[key]))
            authors.comment_location(s,c,batch['date'],job['id'] if job else batch['date'])
            if old:
                if source.get('text') and source['text']!=old.get('text'):c['analysis_needs_review']=True
                for field in ['stage','category','reason','classification_method','analysis_fingerprint']:
                    
                    if field in old:c[field]=old[field]
                foundation.merge(old,c);old['collection_job_ids']=links
            else:s['comments'].append(c);added+=1
            saved_comment=app.get(s['comments'],key);foundation.track(saved_comment,batch['date']);saved_comment['parent_relation_status']='已关联' if saved_comment.get('parent_source_id') else c['parent_relation_status'];saved_comment['field_read_status']={k:('已读取' if source.get(k) else '采集失败' if source.get('date_read_failed') and k=='displayed_time' else '本次未读取') for k in ['text','user_id','displayed_time','parent_source_id']};foundation.source(s,'comment',saved_comment,job,batch['date']);foundation.observation(s,'comment',saved_comment,batch['date'],job)
        for source in raw['comments']:
            record=collection_schema.find_comment(s,nid,source['source_id'])
            if not foundation.older_observation(record,batch['date']):collection_schema.comment(s,record,source,batch['date'],job,app.get(s['notes'],nid).get('author_id'))
        saved=app.get(s['notes'],nid)
        if stale_note:
            collection_schema.observe(s,'note',saved,raw,batch['date'],job)
            saved['collected_count']=sum(c['note_id']==nid for c in s['comments'])
            work_archive.stage_detail(s,raw,saved,job,batch['date'],True)
            continue
        foundation.observation(s,'note',saved,batch['date'],job)
        saved['collected_count']=sum(c['note_id']==nid for c in s['comments'])
        saved['coverage']=raw.get('coverage') or ('已读到主评论底部，子回复完整性未核实。' if raw['end_reached'] else '部分采集：尚未遍历全部评论。')
        saved['all_replies_expanded']=raw.get('all_replies_expanded',False)
        saved['snapshot_count']=len({c['source_id'] for c in raw['comments']})
        saved['current_displayed_count']=raw.get('displayed_count')
        saved['parent_relations_complete']=not any(c.get('kind')=='回复' and not c.get('parent_source_id') for c in raw['comments'])
        saved['field_read_status']={k:('已读取' if raw.get(k) is not None and raw.get(k)!='' else '本次未读取') for k in ['title','text','author_id','published_at','displayed_count']}
        saved['complete']=bool(raw.get('end_reached') and raw.get('all_replies_expanded') and raw.get('displayed_count') is not None and saved['snapshot_count']==raw['displayed_count'] and saved['parent_relations_complete'])
        if raw.get('displayed_count') is None:saved['coverage']+='本次总数未读取，不能确认完整。'
        if not saved['parent_relations_complete']:saved['coverage']+='部分父评论关系缺失。'
        if raw['end_reached'] and saved['collected_count']!=saved['displayed_count']:
            saved['coverage']+='页面标注数与实际读取数不一致，原因未确认。'
        collection_schema.note(s,saved,raw,batch['date'],job)
        work_archive.stage_detail(s,raw,saved,job,batch['date'],True)
    app.event(s,f'导入真实笔记 {len(batch["notes"])} 篇，新增评论 {added} 条（按笔记ID和评论ID去重）')
    return added

def result(s,p):
    job=app.get(s['jobs'],p['job_id'])
    if job['status'] in ['done','cancelled']:
        raise ValueError('任务已完成或撤回，不能再次执行。')
    status=p['status']
    if status not in ['running','verification','done','failed']:
        raise ValueError('无效任务结果。')
    if status=='done' and not p.get('evidence'):
        raise ValueError('完成任务必须记录浏览器证据。')
    if job['kind']=='reply':
        draft=app.get(s['drafts'],job['draft_id'])
        if draft['status']!='approved' or draft['body']!=job['body']:
            raise ValueError('确认内容不匹配，禁止继续。')
        if status=='done':
            if not p.get('source_id'):
                raise ValueError('回复成功必须提供页面上的新评论ID。')
            if any(r['source_id']==p['source_id'] for r in s['receipts']):
                raise ValueError('发送记录已存在。')
            s['receipts'].append(dict(id=app.ident('receipt'),comment_id=job['value'],body=job['body'],status='sent',
                source_id=p['source_id'],account=p.get('account',''),evidence=p['evidence'],at=app.now(),channel='评论'))
            draft['status']='sent';app.get(s['comments'],job['value'])['stage']='已联系'
    job['status']=status;job['result']=p.get('evidence','');job['updated_at']=app.now()
    app.event(s,f'任务 {job["id"]}：{status}；{job["result"]}')

def transact(fn,p):
    with app.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        s=json.loads(c.execute('SELECT value FROM state WHERE id=1').fetchone()[0])
        value=fn(s,p);app.save(c,s)
    return value

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('command',choices=['list','import','result','export']);parser.add_argument('file',nargs='?')
    args=parser.parse_args();app.init()
    if args.command=='list':
        s=app.read();jobs=[j for j in s['jobs'] if j['status'] in ['queued','running','verification']]
        for job in jobs:
            if job['kind']=='reply':
                job['target']=app.get(s['comments'],job['value']);job['note']=app.get(s['notes'],job['target']['note_id'])
        print(json.dumps({'profile':s['profile'],'jobs':jobs},ensure_ascii=False,indent=2))
    elif args.command in ['import','result']:
        p=json.loads(Path(args.file).read_text());value=transact(import_notes if args.command=='import' else result,p);print(json.dumps({'ok':True,'added':value},ensure_ascii=False))
    else:
        output=app.ROOT/'exports'/'客户线索.csv';output.parent.mkdir(exist_ok=True);output.write_bytes(app.csv_bytes(app.read()));print(output)
