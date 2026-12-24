"""整批旅行原片。按本次文件清单在本机重选，从索引到试剪均不引用历史任务。"""
from collections import Counter, defaultdict
from pathlib import Path
import datetime as dt
import re
import traceback
import jx_picture_review as picture
import edit_av as vr
import ll_edit_local
import jx_video_read as reading
import jx_transitions as trans
import copy
import unicodedata
import jx_story_events as events
import jx_story_cut as cut
import jx_story_sound as sound

import numpy as np
import jx_index as idx
import jx_jobs as jobs
from workflow import save,need,load,sha


def identity(name,size):
    need(type(name) is str and 0<len(name)<=255 and Path(name).name==name and
         type(size) is int and size>0,'原片文件标识无效')
    return unicodedata.normalize('NFC',name),size


def submit(o):
    vr.authorized(vr.request_enabled())
    prior=None
    if set(o)=={'reviewJob'}:
        par=jobs.job(o['reviewJob'])
        state=load(par/'状态.json')
        need(state.get('automatic') and state['state']=='done','只可复查已完成的整批自动剪辑')
        req=load(par/'整批输入.json')
        delivered=load(par/'交付.json')
        need(sha(par/'成片.mp4')==delivered['sha256'],'原交付文件已改变。')
        result=picture.rescan(par/'成片.mp4',delivered['rhythm'],delivered['mix'])
        # Even a technically unchanged export needs a fresh audiovisual check.
        prior=dict(job=par.name,assessment=result)
        o=dict(files=req['files'],seconds=req['seconds'])
    need(set(o)=={'files','seconds'},'整批自动剪辑只接收原片清单和目标时长。')
    files=o['files']
    need(type(files) is list and 3<=len(files)<=500,'请选择 3 至 500 条已入库原片。')
    keys=set()
    for f in files:
        need(type(f) is dict and set(f)=={'name','size'},'原片信息不完整。')
        keys.add(identity(f['name'],f['size']))
    need(len(keys)==len(files),'有同名同大小的原片，无法唯一确认来源。')
    seconds=jobs.numeric(o['seconds'],3,60)
    return jobs.begin(dict(kind='render',automatic=True,files=files,seconds=seconds,priorCheck=prior,
                           name=f'整批自动剪辑 · {len(files)} 条原片 · {seconds:g} 秒'),run)


def sources(files):
    wanted={identity(f['name'],f['size']) for f in files}
    hits=defaultdict(list)
    for v in idx._catalog()['rows'].values():
        k=identity(v.path.name,int(v.stamp.split('/')[-1]))
        if k in wanted:hits[k].append(v)
    missing=sum(not hits[k] for k in wanted)
    need(not missing,f'{missing} 条原片未在本机素材库中匹配，请先完成入库。')
    need(all(len(x)==1 for x in hits.values()),'素材库中有同名同大小的多个版本，已停止以免选错。')
    ordered=sorted((x[0] for x in hits.values()),key=lambda v:v.v)
    for v in ordered:need(idx.resolve(v.id)==v.path,'原片已移动，请重新选择。')
    return ordered


def frame_features(videos):
    # Only read thumbnail rows for the requested inputs. No history, subtitles or project files.
    out=defaultdict(dict)
    for old,db in ((False,idx._MAIN),(True,idx._OLD)):
        ids=[v.v for v in videos if (v.v<100000)==old]
        if not ids:continue
        with idx._read(db) as c:
            if old:
                for v,fid,t,vec in idx._frame_rows(c,True,True,ids):
                    out[v][fid]=(t,vec,None)
            else:
                placeholders=','.join('?' for _ in ids)
                sql=f'SELECT v,id,t,vec,jpg FROM frames WHERE v IN ({placeholders})'
                for v,fid,t,vec,jpg in c.execute(sql,ids):out[v][fid]=(t,vec,jpg)
    return out


def analyze_story(parent,selected,update,cache):
    parent.mkdir()
    requests=[dict(id=s['id'],start=s['start'],seconds=s['seconds']) for s in selected]
    save(parent/'请求.json',dict(kind='scan',name='同一事件的原片分析',pref='balanced',query='',asr=True,files=requests))
    notes=[];methods=set();sources=[];samples={};tracks={}
    for i,s in enumerate(selected):
        def progress(msg):update(f"{i+1}/{len(selected)}　"+msg.split(' · ')[0])
        key=(s['id'],s['start'],s['seconds'])
        try:
            if key not in cache:
                t=jobs.inspect(*key,'',True,progress)
                progress('检查方向、遮挡、运动和可用时段')
                cache[key]=cut.samples(idx.resolve(s['id']),t,s)
            sample=cache[key]
            t=sample['track']
            save(parent/f'{i}.json',t)
            for m in ('vision','audio'):
                methods.add(t[m]['method']);notes.extend(t[m]['warnings'])
            sources.append(dict(id=t['id'],name=t['name'],start=t['start'],end=t['end'],
                             frames=len(t['vision']['frames']),events=len(t['audio']['events']),
                             speech=len(t['audio']['speech']),rejected=dict(sample['excluded'])))
            samples[i]=sample;tracks[i]=t
        except InterruptedError:raise
        except Exception:
            with (parent/'记录.log').open('a') as log:traceback.print_exc(file=log)
            notes.append(f'第 {i+1} 条未完成分析，未采用。')
    need(len(samples)>=3,'完成画面与原声分析的素材不足三条。')
    methods.update(['本机拍摄时间与图像相似度聚类','OpenCV 方向、清晰度、光流和稳定性','本机镜头关系、原声和组接节奏检查'])
    return dict(sources=sources,methods=sorted(methods),notes=list(dict.fromkeys(notes)),query='',pref='balanced'),samples,tracks


def identity_cut(c):
    return (c['src'],round(c['a']*30),c['frames'])


def row_for(c,k,tracks):
    t=tracks[c['src']];a,b=round(c['a'],9),round(c['b'],9)
    heard={field:[e for e in t['audio'][field] if a<e['end'] and b>e['start']] for field in ('events','speech')}
    db=t['samples']['db'][max(0,round(25*(a-t['start']))):round(25*(b-t['start']))]
    wave=[round(float(np.clip((max(x)+64)/58,.03,1)),2) for x in np.array_split(db,min(56,len(db)))] if db else []
    return dict(id=t['id'],name=t['name'],source=c['src'],key=k,order=k,start=a,end=b,
                low=t['start'],high=t['end'],link=idx.link(t['id'],a),score=round(c['quality']*100,2),
                labels=c['tags'],why=[events.ROLES[c['kind']]+'候选','已检查实际选段'],cutCheck=c['risk']>=.4,
                wave=wave,**heard)


class Swap(Exception):
    def __init__(self,issues):
        self.issues=issues
        super().__init__('镜头需更换')


def _interrupted_sources(d):
    """Only the immediately interrupted, identical submission can resume valid raw receipts.
    Never read earlier selection, edit, ranking, flags, timelines or final results."""
    try:
        now=load(d/'整批输入.json')
        if now.get('priorCheck'):return {}
        prev=next(x for x in jobs.history() if x['id']!=d.name)
        if not (prev.get('automatic') and prev.get('videoReadEnabled') and prev.get('state')=='failed'
                and prev.get('message','').startswith('Video Read ·')):return {}
        if not 0 <= (dt.datetime.now()-dt.datetime.fromisoformat(prev['created'])).total_seconds() <= 3600:return {}
        failed=jobs.job(prev['id'])
        if load(failed/'整批输入.json')!=now:return {}
        entries={}
        for mark in (failed/'候选视听').glob('[0-9]*/ll-av-source.json'):
            if mark.is_symlink() or mark.parent.is_symlink():continue
            m=load(mark)
            if m.get('approved') is True and m['stage']=='source' and m.get('cuts')==[]:
                entries.setdefault((m['sha256'],m['start'],m['seconds']),mark.parent)
        return entries
    except (OSError,ValueError,KeyError,TypeError,StopIteration):return {}

def _resume_source(entries,slot,track):
    if not entries:return
    start=track['start'];span=track['end']-start
    if not any(k[1:]==(start,span) for k in entries):return
    path=idx.resolve(track['id'])
    old=entries.get((sha(path),start,span))
    args=dict(stage='source',start=start,seconds=span,cuts=[])
    if old is None or not vr.av.verified(path,old,**args):return
    jobs.check_stop()
    report=load(old/'视频理解.json')
    detail=report['record']+'.json'
    for rel in (Path('视频理解')/detail,Path('视频理解.json')):
        vr.av.reader.write(slot/rel,load(old/rel))
    vr.av.accept(path,slot,report,**args)
    save(slot/'补读依据.json',dict(interrupted=old.parents[1].name,record=report['record']))
    return report

class Review:
    """Per-job feedback. No file names, topics, cut points or tuning from outside the batch."""
    def __init__(self,d):
        self.d=d; self.cache={}; self.bans=defaultdict(list); self.blocked=set()
        self.rounds=[];self.previous=[];self.renders=0
        self.audio_bans=defaultdict(list)
        self.seen={}
        self.interrupted=_interrupted_sources(d)
        self.rejected_ids=set()
        self.enabled=vr.request_enabled()
        self.previous_cut=None;self.previous_issues=[]
        self.state=dict(rounds=self.rounds,passed=False,frames=0,summary='正在检查所选片段')
    def record(self,stage,rows,plan,issues,details):
        ids=[r['id'] for r in rows]
        r=dict(stage=stage,shots=len(ids),issues=issues,passed=not issues,replaced=len(set(self.previous)-set(ids)),
               inserted=len(set(ids)-set(self.previous)) if self.previous else 0)
        self.rounds.append(r)
        self.previous=ids
        folder=self.d/'复审'/f'{len(self.rounds):03d}'
        folder.mkdir(parents=True)
        save(folder/'复核.json',dict(**r,clips=[{k:row[k] for k in ('id','name','start','end')} for row in rows],
                              transitions=plan.get('transitions',[]),details=details))
        if issues:
            for x in issues:
                i=x['index']
                if i<0 or i>=len(rows):continue
                row=rows[i]
                if x.get('soundRange'):self.audio_bans[row['id']].append(x['soundRange'])
                pair=(rows[i-1]['id'],row['id'])
                overlay=any(t['at']==i and t['frames'] for t in plan.get('transitions',[]))
                if x.get('transition') and i and pair not in self.blocked and overlay:
                    self.blocked.add(pair)
                else:
                    self.rejected_ids.add(row['id'])
                    self.bans[row['id']].append((row['start']-.05,row['end']+.05))
            self.state.update(passed=False,summary='发现问题，排除相应时段并重新计算镜头与转场。')
        save(self.d/'复审记录.json',self.state)
        return folder
    def options(self,tracks):
        return {i:self.bans[t['id']] for i,t in tracks.items() if t['id'] in self.bans}
    def read_sources(self,tracks,update):
        vr.authorized(self.enabled)
        # Each candidate owns its own latest receipt and gate marker. Only
        # the main job merges results, in the original shortlist order.
        from concurrent.futures import ThreadPoolExecutor
        pending={}
        def retrieve(slot,track):
            jobs.check_stop()
            vr.authorized(self.enabled)
            return _resume_source(self.interrupted,slot,track) or jobs.inspect_range(slot,track)
        with ThreadPoolExecutor(max_workers=2,thread_name_prefix='ll-read') as pool:
            try:
                for t in tracks.values():
                    key=(t['id'],t['start'],t['end'])
                    if key in self.seen or key in pending:continue
                    slot=self.d/'候选视听'/f'{len(self.seen)+len(pending)+1:04d}'
                    slot.mkdir(parents=True)
                    pending[key]=(slot,pool.submit(retrieve,slot,dict(t)))
                for i,t in tracks.items():
                    jobs.check_stop()
                    key=(t['id'],t['start'],t['end'])
                    if key not in self.seen:
                        update(f'Video Read 正在看听本次初筛候选段 {i+1}/{len(tracks)}')
                        slot,future=pending[key]
                        report=future.result()
                        jobs.check_stop()
                        vr.av.reader.write(self.d/'视频理解'/(report['record']+'.json'),
                                           load(slot/'视频理解'/(report['record']+'.json')))
                        self.seen[key]=report
                        for x in report['issues']:
                            bounds=(x['start']-.04,x['end']+.04)
                            self.bans[t['id']].append(bounds)
                            if x['kind'] in ('sound','speech','rumble'):self.audio_bans[t['id']].append(bounds)
                    t['videoRead']=self.seen[key]
            finally:
                for _,future in pending.values():future.cancel()
        self.state['videoReadSources']=[dict(id=k[0],start=k[1],end=k[2],record=r['record'],windows=r['windows'],
                                        issues=r['issues']) for k,r in self.seen.items()]
        save(self.d/'复审记录.json',self.state)
    def inspect(self,sequence,tracks,update):
        profiles=[]
        for i,c in enumerate(sequence):
            t=tracks[c['src']]
            c.update(total=sum(k['frames'] for k in sequence),size=len(sequence),position=i)
            key=(t['id'],t['start'],t['end'],round(c['a']*30),c['frames'],i,len(sequence))
            if key not in self.cache:
                update(f'第 {len(self.rounds)+1} 轮复查 · {i+1}/{len(sequence)} 镜眼睛、构图、嘴部与内容')
                self.cache[key]=picture.profile(idx.resolve(t['id']),c,t)
            profiles.append(self.cache[key])
        return profiles
    def verify(self,path,mix,profiles,rows,plan,data):
        vr.authorized(self.enabled)
        result=picture.audit(path,plan,profiles,mix)
        if self.enabled:
            project=ll_edit_local.mix_project(self.d,data,mix['parts'],reading.edges(plan),self.previous_cut,self.previous_issues)
            report=vr.inspect_video(path,self.d,enabled=True,cuts=reading.edges(plan),check=jobs.check_stop,project=project,remix=True)
            reading.attach(result,report,plan)
            self.state['videoRead']=report
        folder=self.record('成片复审',rows,plan,result['issues'],result)
        if result['issues']:
            path.rename(folder/'未通过.mp4')
            self.previous_cut=folder/'未通过.mp4'
            self.previous_issues=report.get('issues') or result['issues']
            save(folder/'混音.json',mix)
            raise Swap(result['issues'])
        self.state.update(passed=True,frames=result['frames'],renders=self.renders,
                 summary=f"已核对人物边界、镜头联系、同期声、响度和 {len(result['transitions'])} 处转场。")
        save(self.d/'逐帧复查.json',result)
        save(self.d/'复审记录.json',self.state)
        save(self.d/'请求.json',data)


def prepare(proposal,profiles,tracks,seconds,review):
    score,sequence,joins,pattern=proposal
    rows=[row_for(c,k,tracks) for k,c in enumerate(sequence)]
    plan=copy.deepcopy(pattern)
    plan['autoReview']=True
    for r,p in zip(rows,plan['clips']):
        p.update({k:r[k] for k in ('key','name','start','end')})
    issues,checks,theme=picture.evaluate(profiles,plan)
    # Lock every detected mouth movement. SoundAnalysis and ASR also lock off-camera speech.
    talking={i for i,p in enumerate(profiles) if p['face']['speaking'] or rows[i]['speech']}
    mix=sound.review_design(tracks,rows,plan,talking)
    issues.extend(mix['issues'])
    plan['audio']=mix['audio']
    issues.extend(reading.exclude_sound(plan,rows,review.audio_bans))
    transitions,problems=trans.design(profiles,plan,rows,talking,review.blocked)
    plan['transitions']=transitions
    issues.extend(problems)
    params=[]
    for s in plan['audio']:
        start=s['first'];stop=start+s['count']
        length=sum(c['frames'] for c in plan['clips'][start:stop])/30
        r=rows[s['source']]
        need(start<=s['source']<stop<=len(sequence) and r['low']-1e-6<=s['start'] and
             s['start']+length<=r['high']+.00001,'连续原声越过本次复核范围。')
        params.append(dict(s,end=round(s['start']+length,6)))
    plan['settings']=dict(style='auto',seconds=seconds,audio=params,
                      windows=[{k:c[k] for k in ('key','start','end')} for c in plan['clips']])
    decisions=[]
    for i,(c,p,relation,obs,r) in enumerate(zip(sequence,plan['clips'],joins,checks,rows)):
        person=obs['face']['faces']>0
        ending=p['role']=='收尾'
        purpose=('引入人物' if person else '交代场景') if not i else (
                ('停留看人物' if person else '停留看环境') if ending else
                '人物反应' if person else obs['category'] or '补充视角')
        reason=('识别到人物，开场检查通过' if person else '引入本段环境') if not i else (
                '前后画面有共同内容' if obs['nearest']>.69 else '保留同一时段的不同视角')
        if ending:reason+='，按动作和剩余节奏收尾'
        r['labels']=obs['tags'];r['why']=[purpose,reason]
        decisions.append(dict(purpose=purpose,reason=reason,tags=r['labels'],relation=round(relation,3) if i else None,
              checked=obs['frames'],evidence=dict(cut.describe(c),labels=r['labels'],review=obs)))
    second=dict(cuts=decisions,notes=mix['notes'],score=round(score,4),checked=sum(r['checked'] for r in decisions))
    if not theme:theme=[t for t,n in Counter(x['category'] for x in checks if x['category']).most_common(2) if n>=2]
    return rows,plan,second,theme,issues,checks


def process(d,req,pool,selected,event,rank,overview,parent,scan,samples,tracks,review,update):
    seconds=req['seconds']
    for trial in range(12):
        update(f'第 {len(review.rounds)+1} 轮选镜与转场设计')
        exclusions=review.options(tracks)
        proposals=cut.storylines(samples,seconds,exclusions)
        if not proposals:return None
        # A new take takes priority after rejection. Never undo source-window exclusions.
        proposal=next((p for p in proposals if not any(tracks[c['src']]['id'] in review.rejected_ids for c in p[1])),proposals[0])
        sequence=proposal[1]
        profiles=review.inspect(sequence,tracks,update)
        rows,plan,second,theme,issues,checks=prepare(proposal,profiles,tracks,seconds,review)
        review.record('剪点复审',rows,plan,issues,checks)
        if issues:
            update('已排除未通过复查的镜头，重新选择原片、计算镜长和转场')
            continue
        more=[]
        seen=set(r['id'] for r in rows)
        for _,combo,_,_ in proposals:
            for c in combo:
                t=tracks[c['src']]
                if t['id'] in seen:continue
                seen.add(t['id']);r=row_for(c,len(rows)+len(more),tracks)
                r['why']=['备选，尚未进行成片复查'];more.append(r)
        scan['candidates']=rows+more
        save(parent/'选镜.json',scan);save(parent/'故事排片.json',plan)
        save(d/'整批初筛.json',dict(pool=pool,selected=selected,ranking=overview,chosen=rank+1))
        save(d/'自动选镜.json',dict(candidates=scan['candidates'],ranking=second,plan=plan))
        clips=[{k:c[k] for k in ('key','start','end')} for c in plan['clips']]
        data=jobs.prepare_export(dict(id=parent.name,clips=clips,rhythm=plan['settings']))
        story=dict(day=event['day'],theme=theme,events=len(overview),routes=len(proposals),
                  rejected=sum(e['bad'] for s in samples.values() for e in s['values']),
                  sampled=sum(len(s['values']) for s in samples.values()),review=review.state,**second)
        info=dict(total=len(pool),frames=sum(x['frames'] for x in pool),screened=len(selected),
                  inspected=len(scan['sources']),candidates=len(scan['candidates']),seconds=seconds,story=story,
                  localOnly=not review.enabled,methods=scan['methods'],notes=scan['notes'])
        data.update(name=req['name'],auto=info)
        save(d/'请求.json',data)
        update('正在合成，通过成片复审后交付')
        review.renders+=1
        try:
            message=jobs.mix(d,data,update,review=lambda path,mix:review.verify(path,mix,profiles,rows,plan,data))
        except Swap:
            update('成片未通过复审，退回自动换镜')
            if review.renders>=5:return None
            continue
        except ValueError as e:
            which=re.search(r'第 (\d+) 镜原声音量过低',str(e))
            if not which:raise
            review.record('混音复审',rows,plan,[dict(index=int(which[1])-1,reason=str(e))],[])
            continue
        save(parent/'状态.json',dict(id=parent.name,kind='scan',parent=None,state='done',
           created=dt.datetime.now().isoformat(timespec='seconds'),message='已按自动复审结果更新选段',name='整批自动剪辑 · 事件选镜'))
        return message
    return None


def run(d,req,update):
    update('正在逐条核对本次原片，不使用历史选段')
    save(d/'整批输入.json',req)
    if req.get('priorCheck'):save(d/'原交付复核.json',req['priorCheck'])
    prior=req.get('priorCheck')
    if prior:
        par=jobs.job(prior['job'])
        previous=load(par/'交付.json')
        plan=previous['rhythm']
        if vr.request_enabled():
            update('Video Read 正在复查原交付版，核对剪点、转场与现场声')
            need(sha(par/'成片.mp4')==previous['sha256'],'原交付文件已改变。')
            original=load(par/'请求.json')
            project=ll_edit_local.mix_project(par,original,previous['mix']['parts'],reading.edges(plan))
            report=vr.inspect_video(par/'成片.mp4',d,enabled=True,check=jobs.check_stop,cuts=reading.edges(plan),project=project)
            reading.attach(prior['assessment'],report,plan)
            save(d/'原交付复核.json',prior)
            if prior['assessment']['passed']:
                vr.ensure(par/'成片.mp4',d)
                save(d/'复查通过.json',dict(parent=par.name,sha256=previous['sha256']))
                save(d/'请求.json',dict(req,clips=[]))
                return '原版经 Video Read 和本机复查通过，保留原版，未重复出片。'
    videos=sources(req['files']);seconds=req['seconds']
    pool,hypotheses=events.build(videos,frame_features(videos),seconds,update)
    cache={};attempts=[];tried=[];review=Review(d)
    if prior:
        review.previous_cut=par/'成片.mp4'
        review.previous_issues=report.get('issues') or prior['assessment']['issues']
        review.state['priorCheck']=prior
        review.record('原片复审',previous['clips'],plan,prior['assessment']['issues'],prior['assessment'])
    overview=[events.describe(e) for e in hypotheses]
    save(d/'整批初筛.json',dict(pool=pool,ranking=overview))
    for rank,event in enumerate(hypotheses):
        if len(attempts)>=5 or review.renders>=5:break
        selected=events.shortlist(pool,event,seconds)
        ids={s['id'] for s in selected}
        if any(len(ids&other)/len(ids|other)>.76 for other in tried):continue
        tried.append(ids)
        parent=jobs.ROOT/jobs.new_id()
        attempt=dict(rank=rank+1,analysis=parent.name);attempts.append(attempt)
        save(d/'事件检查.json',attempts)
        try:scan,samples,tracks=analyze_story(parent,selected,update,cache)
        except ValueError as err:
            attempt['skipped']=str(err);save(d/'事件检查.json',attempts)
            if not cache:raise
            continue
        scan['methods']+=['Apple Vision 人脸关键点与嘴部运动','镜头内容多帧复核与自动换镜','转场前后画面和 AAC 响度复测']
        if review.enabled:
            review.read_sources(tracks,update)
            scan['methods'].append('Video Read · 初筛候选段与实际导出版本分别看听')
        message=process(d,req,pool,selected,event,rank,overview,parent,scan,samples,tracks,review,update)
        if message:return message
        attempt['skipped']='该事件没有可通过复核的组合，继续检查其他事件'
        save(d/'事件检查.json',attempts);update(attempt['skipped'])
    review.state.update(summary='没有满足本次时长与审片条件的组合，未交付未通过的样片。')
    save(d/'复审记录.json',review.state)
    raise ValueError(review.state['summary'])
