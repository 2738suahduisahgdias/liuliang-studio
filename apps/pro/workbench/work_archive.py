"""Append-only search cards and separate latest observations in the local database."""
import json
import re
from urllib.parse import urlparse

CARD = ('id','title','url','cover_url','author','author_id','author_url','author_avatar_url',
        'published_at','published_time_raw','note_type','author_region',
        'platform_comment_count','likes','saves')
DETAIL = ('id','url','title','text','text_source','author','author_id','author_profile_visit_url',
          'published_at','published_time_raw','time_precision','note_type','post_region','tags','image_urls',
          'likes','likes_raw','likes_precision','saves','saves_raw','saves_precision',
          'platform_comment_count','platform_comment_count_raw','displayed_count')
COVERAGE = ('collected_count','current_displayed_count','snapshot_count','end_reached','all_replies_expanded',
            'parent_relations_complete','complete','coverage')
AUTHOR = {'author','author_id','author_url','author_avatar_url','author_profile_visit_url'}
RANK = {'历史本地记录':0,'搜索卡片':1,'作品详情':2,'评论采集':2}
UID = re.compile(r'[a-f0-9]{24}')
NOTE_PATH = re.compile(r'/(?:explore|discovery/item|search_result(?:_ai)?)/([a-f0-9]{24})/?')


def nonempty(value):
    return value not in (None,'',[],{})


def note_id(url):
    parts=urlparse(str(url or ''))
    matched=NOTE_PATH.fullmatch(parts.path)
    if (parts.scheme!='https' or not matched or parts.hostname not in ('www.xiaohongshu.com','xiaohongshu.com')
            or parts.username or parts.password or parts.port not in (None,443)):
        raise ValueError('作品链接无法核验')
    return matched[1]


def verified_card(raw):
    nid=note_id(raw.get('url'))
    if raw.get('id')!=nid:
        raise ValueError('搜索结果的作品链接与 ID 不一致')
    data={key:raw.get(key) for key in CARD}
    if stamp(raw.get('observed_at'))!=float('-inf'):
        data['observed_at']=raw['observed_at']
    data['title_missing']=bool(raw.get('title_missing') or not data['title'])
    if data['title_missing']:
        data['title']=None
    for field in ('cover_url','author_avatar_url'):
        url=urlparse(str(data[field] or ''))
        if url.scheme!='https' or not (url.hostname or '').endswith('.xhscdn.com') or url.username or url.password:
            data[field]=None
    uid=str(data['author_id'] or '')
    if not UID.fullmatch(uid):
        data['author_id']=None
    author=urlparse(str(data['author_url'] or ''))
    if author.scheme!='https' or author.netloc!='www.xiaohongshu.com' or author.path!='/user/profile/'+uid or not data['author_id']:
        data['author_url']=None
    for field in ('platform_comment_count','saves'):
        if type(data[field]) not in (int,float) or not 0<=data[field]<10**12:
            data[field]=None
    return data


def protect_author(existing, incoming):
    uid=str(incoming.get('author_id') or '')
    stored=str(existing.get('author_id') or '')
    if not UID.fullmatch(uid):
        incoming.pop('author_id',None)
        if UID.fullmatch(stored):
            for field in AUTHOR:
                incoming.pop(field,None)
        return False
    if UID.fullmatch(stored) and stored!=uid:
        for field in AUTHOR:
            incoming.pop(field,None)
        return True
    return False


def stage_search(state, job, rows, at, checkpoint=None):
    if not job.get('id'):
        return
    cp=checkpoint or {}
    candidates=cp.get('archive_candidates') or cp.get('candidates')
    cards=[verified_card(raw) for raw in (candidates if candidates is not None else rows)[:job['limit']]]
    matches={r['id'] for r in rows}
    status=['匹配' if card['id'] in matches else
            '不匹配' if cp.get('author_region_scan') and index<cp.get('index',0) else
            '待核实' for index,card in enumerate(cards)]
    state.setdefault('_archive_search',[]).append((job['id'],at,list(zip(cards,status))))


def stage_detail(state, raw, current, job, at, is_collection):
    detail={k:raw[k] for k in DETAIL if k in raw}
    detail['id']=current['id']
    if is_collection:
        detail.update({k:current.get(k) for k in COVERAGE})
    state.setdefault('_archive_details',[]).append((detail,at,(job or {}).get('id',''),is_collection))


def touch_run(state,job):
    if job and job.get('kind')=='search' and job.get('search_only'):
        state.setdefault('_archive_runs',[]).append(job['id'])


def dump(data):
    return json.dumps(data,ensure_ascii=False,separators=(',',':'))


def schema(db):
    db.execute('CREATE TABLE IF NOT EXISTS search_runs (id TEXT PRIMARY KEY, metadata TEXT NOT NULL)')
    db.execute('''CREATE TABLE IF NOT EXISTS search_hits (
      run_id TEXT NOT NULL, note_id TEXT NOT NULL, rank INTEGER NOT NULL, observed_at TEXT NOT NULL,
      raw_card TEXT, match_status TEXT NOT NULL, PRIMARY KEY(run_id,note_id))''')
    db.execute('CREATE INDEX IF NOT EXISTS search_hits_order ON search_hits(run_id,rank)')
    db.execute('CREATE TABLE IF NOT EXISTS note_card_cache (note_id TEXT PRIMARY KEY, card TEXT NOT NULL, fields TEXT NOT NULL)')
    db.execute('CREATE TABLE IF NOT EXISTS collected_notes (note_id TEXT PRIMARY KEY, detail TEXT NOT NULL, detail_at TEXT, collection_at TEXT)')


def upsert_run(db, job, legacy=False):
    fields=('id','value','recommendation','sort','note_type','publish_time','author_region','limit',
            'status','at','updated_at','result','search_parent_id','search_suggestions','workspace_mode')
    metadata={field:job.get(field) for field in fields}
    metadata['result_count']=len(job.get('note_ids',[]))
    metadata['stop_reason']=(job.get('checkpoint') or {}).get('search_diagnostic',{}).get('stop_reason','')
    metadata['legacy_index']=legacy
    db.execute('INSERT OR REPLACE INTO search_runs VALUES (?,?)',(job['id'],dump(metadata)))


def stamp(value):
    from datetime import datetime
    try:
        parsed=datetime.fromisoformat(str(value).replace('Z','+00:00'))
        return parsed.timestamp() if parsed.tzinfo else float('-inf')
    except (TypeError,ValueError):
        return float('-inf')


def older_detail(row,observed):
    return stamp(observed)<max(stamp(row.get(key)) for key in ('collected_at','detail_at'))


def update_cache(db, source, observed, row):
    nid=row['id']
    found=db.execute('SELECT card,fields FROM note_card_cache WHERE note_id=?',(nid,)).fetchone()
    record,fields=map(json.loads,found) if found else ({'id':nid},{})
    incoming={k:row[k] for k in CARD if k in row and k!='id'}
    conflict=protect_author(record,incoming)
    if conflict:
        record['author_conflict']=True
    for k,value in incoming.items():
        if not nonempty(value) or k=='title' and value=='搜索页未展示标题':
            continue
        previous=fields.get(k,{})
        old_at=stamp(previous.get('observed_at'))
        read_at=stamp(observed)
        # Verified identity and publication metadata outrank ambiguous card observations.
        same_user=bool(incoming.get('author_id') and incoming['author_id']==record.get('author_id'))
        if k in {'published_at','published_time_raw','note_type','author_id'} or k in AUTHOR and not same_user:
            replace=(RANK[source],read_at)>=(RANK.get(previous.get('source'),0),old_at)
        else:
            replace=read_at>=old_at
        if k not in record or replace:
            record[k]=value
            fields[k]={'source':source,'observed_at':observed or None}
    db.execute('INSERT OR REPLACE INTO note_card_cache VALUES (?,?,?)',(nid,dump(record),dump(fields)))


def store_detail(db, raw, observed, job, collection, legacy=False):
    nid=raw['id']
    previous=db.execute('SELECT detail,detail_at,collection_at FROM collected_notes WHERE note_id=?',(nid,)).fetchone()
    record,detail_at,collection_at=(json.loads(previous[0]),previous[1],previous[2]) if previous else ({'id':nid},None,None)
    original=raw
    raw=dict(original)
    cached=db.execute('SELECT card FROM note_card_cache WHERE note_id=?',(nid,)).fetchone()
    identity=record if record.get('author_id') or not cached else json.loads(cached[0])
    author_conflict=protect_author(identity,raw)
    if author_conflict:
        record['author_conflict']=True
    for key in DETAIL:
        if key in raw and nonempty(raw[key]) and (not nonempty(record.get(key)) or stamp(observed)>=stamp(detail_at)):
            record[key]=raw[key]
    if not detail_at or stamp(observed)>=stamp(detail_at):
        detail_at=observed
        record['detail_job_id']=job or record.get('detail_job_id')
        record['detail_source']='历史本地详情' if legacy else '作品详情'
    if collection and (not collection_at or stamp(observed)>=stamp(collection_at)):
        collection_at=observed
        record.update({key:raw[key] for key in COVERAGE if key in raw})
        record['collection_job_id']=job or record.get('collection_job_id')
    elif collection and 'collected_count' in raw:
        record['collected_count']=max(record.get('collected_count',0) or 0,raw['collected_count'] or 0)
    db.execute('INSERT OR REPLACE INTO collected_notes VALUES (?,?,?,?)',(nid,dump(record),detail_at,collection_at))
    update_cache(db,'历史本地记录' if legacy else '作品详情',observed,original)


def flush(db,state):
    searches=state.pop('_archive_search',[])
    details=state.pop('_archive_details',[])
    touched=set(state.pop('_archive_runs',[]))
    touched.update(run for run,_,_ in searches)
    if state.get('work_archive_version')!=1:
        schema(db)
        for job in state.get('jobs',[]):
            if job.get('kind')=='search' and job.get('search_only'):
                upsert_run(db,job,legacy=True)
                for index,nid in enumerate(dict.fromkeys(job.get('note_ids',[])),1):
                    db.execute('INSERT OR IGNORE INTO search_hits VALUES (?,?,?,?,?,?)',
                               (job['id'],nid,index,'',None,'匹配'))
        for note in state.get('notes',[]):
            update_cache(db,'历史本地记录',note.get('search_fields_observed_at') or note.get('search_at'),note)
            if note.get('detail_at') or note.get('collected_at'):
                raw={k:note[k] for k in DETAIL+COVERAGE if k in note}
                sources=state.get('entity_sources',{}).get('note:'+note['id'],[])
                linked=next((e.get('job_id') for e in reversed(sources) if e.get('kind')=='collect'),None)
                store_detail(db,raw,note.get('collected_at') or note['detail_at'],linked,bool(note.get('collected_at')),legacy=True)
        state['work_archive_version']=1
    if searches:
        import cover_cache
        cover_cache.schema(db)
    for run,at,cards in searches:
        rank=db.execute('SELECT coalesce(max(rank),0) FROM search_hits WHERE run_id=?',(run,)).fetchone()[0]
        for card,match in cards:
            cover_cache.enqueue(db,card['id'],card.get('cover_url'))
            observed=card.get('observed_at') or at
            params=(run,card['id'],rank+1,observed,dump(card),match)
            inserted=db.execute('INSERT OR IGNORE INTO search_hits VALUES (?,?,?,?,?,?)',params).rowcount
            if inserted:
                rank+=1
                update_cache(db,'搜索卡片',observed,card)
            else:
                # An older resume may have an index-only row. This is its first verified card.
                db.execute('UPDATE search_hits SET observed_at=?,raw_card=? WHERE run_id=? AND note_id=? AND raw_card IS NULL',
                           (observed,params[4],run,card['id']))
                db.execute("""UPDATE search_hits SET match_status=? WHERE run_id=? AND note_id=?
                    AND (match_status='待核实' OR ?='匹配')""",(match,run,card['id'],match))
                update_cache(db,'搜索卡片',observed,card)
    for observed,source,row in state.pop('_archive_metrics',[]):
        update_cache(db,source,observed,row)
    for observed,row in state.pop('_archive_counts',[]):
        update_cache(db,'原帖评论总数',observed,row)
    for raw,observed,job,collection in details:
        store_detail(db,raw,observed,job,collection)
    for job in state.get('jobs',[]):
        if job['id'] in touched:
            legacy=db.execute('SELECT metadata FROM search_runs WHERE id=?',(job['id'],)).fetchone()
            upsert_run(db,job,legacy=bool(legacy and json.loads(legacy[0]).get('legacy_index')))


def read(db,run):
    if run:
        row=db.execute('SELECT metadata FROM search_runs WHERE id=?',(run,)).fetchone()
        hits=db.execute('''SELECT h.note_id,h.rank,h.observed_at,h.raw_card,h.match_status,c.card,c.fields
            FROM search_hits AS h LEFT JOIN note_card_cache AS c USING(note_id)
            WHERE h.run_id=? AND h.match_status='匹配' ORDER BY h.rank''',(run,))
        return {'run':json.loads(row[0]) if row else None,
                'rows':[{'id':nid,'rank':rank,'observed_at':at,'raw':json.loads(raw) if raw else None,
                         'card':json.loads(card) if card else {},'fields':json.loads(fields) if fields else {}}
                        for nid,rank,at,raw,status,card,fields in hits]}
    collected=db.execute('SELECT detail,detail_at,collection_at FROM collected_notes ORDER BY coalesce(collection_at,detail_at) DESC')
    return {'rows':[{**json.loads(detail),'detail_at':at,'collection_at':collected_at} for detail,at,collected_at in collected]}
