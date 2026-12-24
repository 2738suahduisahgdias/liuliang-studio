"""Build a manifest from the rendered job, never from client-supplied filenames."""
from pathlib import Path
import json
from ll_review_input import context,need,source,stem,FULL

def load(path):return json.loads(path.read_text(encoding='utf8'))

def project(job,d,status,points):
    goal=str(d.get('goal') or d.get('subject') or '').strip()
    shots=d['shots'];fps=d['fps'];line=[];events=[];sources=[];tracks={}
    brief=load(job/'brief.json')
    program=load(job/'program.json') if (job/'program.json').is_file() else {}
    for i,row in enumerate(shots):
        at=row['startFrame']/fps
        span=(row['endFrame']-row['startFrame'])/fps
        action=' '.join(str(row.get(k) or '') for k in ('title','line','action','camera','sound','light')).strip()
        intent=action or f"第 {i+1} 镜，对照{goal}检查主体、动作和声音。"
        line.append(f'{at:.3f} 至 {at+span:.3f} 秒，{intent}')
        beat=row.get('beat')
        if type(beat) in (int,float) and 0<=beat<=1:events.append(at+span*beat)
        scene=(program.get('shots') or [])
        footage=scene[i].get('footage') if i<len(scene) else None
        if footage:
            name=footage.get('file')
            need(type(name) is str and Path(name).name==name and name.lower().endswith(('.mp4','.mov')),
                 '实拍文件超出当前任务目录。')
            original=job/name
            need(original.resolve().parent==job.resolve(),'实拍镜头不在本次工程内。')
            evidence=None
            for j,r in enumerate(status.get('videoReadSources',[]),1):
                if r.get('shot')==row['number'] and r.get('usable') and r.get('sha256')==footage.get('sha256'):
                    evidence=job/'VideoRead'/f'source-{j}'
            sources.append(source(original,0,span,at,intent,evidence))
    if (job/'mix.wav').is_file() and (job/'mix.events.json').is_file():
        tracks['music']=job/'mix.wav'
    for key in ('music','ambience','sfx'):
        p=job/f'isolate-{key}.wav'
        if p.is_file():tracks[key]=p
    fx=job/'SFX.wav'
    if fx.is_file():
        if 'sfx' in tracks:
            span=shots[-1]['endFrame']/fps
            tracks['sfx']=stem(job,'foley',[(p,0,span,0,1) for p in (fx,tracks['sfx'])],span)
        else:tracks['sfx']=fx
    need(tracks,'该版本没有单独保存的配乐或效果分轨。请从制作工程重新合成，不能拿成片混音替代。')
    regions=[FULL,[.12,.10,.76,.70],[.05,.62,.9,.38]]
    if any(k in ''.join(line) for k in ('分屏','翻牌','多窗')):
        regions.extend([[x,y,.5,.5] for x in (0,.5) for y in (0,.5)])
    data=context(str(d.get('genre') or '导演制作'),goal or str(brief.get('title') or ''),'\n'.join(line),
                 sources,tracks,points,regions,events,generated=not sources)
    n=status.get('round',1)
    if n>1:
        previous=job/'rounds'/str(n-1)/'成片.mp4'
        need(previous.is_file() and not previous.is_symlink(),'缺少上一轮成片，不能完成返修对照。')
        prior=load(job/'自动复审.json').get('成片复审',[])[-1]
        issues=list((prior.get('视频理解') or {}).get('issues',[]))
        for problem in prior.get('问题',[]):
            shot=next((x for x in shots if x['number']==problem.get('shot')),None)
            if shot:
                issues.append(dict(kind=problem['kind'],start=shot['startFrame']/fps,end=shot['endFrame']/fps,reason=problem['reason']))
        data.update(previous=str(previous),previousIssues=sorted(issues,key=lambda i:i['start']))
    data.update(ratio=brief.get("ratio"),requestedSeconds=d["duration"])
    return data
