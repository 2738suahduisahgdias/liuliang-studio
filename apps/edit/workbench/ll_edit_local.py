"""本机合成任务的可追溯资料。只从已验证工程取路径。"""
from pathlib import Path
import json,shutil,subprocess,secrets
from ll_review_input import source,context,need,FULL,stem

def speech(job,rows,fps,cuts):
    import workflow as w
    import ll_review_input as media
    d=job.d
    original=w.RAW if job.s['kind']=='ferrari' else w.media_file(d)
    script=(d/'字幕.srt').read_text(encoding='utf-8-sig') if (d/'字幕.srt').is_file() else ''
    extra=[]
    if getattr(job,'broll_av',None):extra.append(job.broll_av)
    result=media.speech(d,original,rows,fps,job.opts.get('title',''),cuts,script=script,additional=extra)
    if job.s['kind']=='ferrari':
        # This revision preserves original programme audio from the previous export.
        # Never present its finished mix or the clean cut as an isolated stem for the other file.
        if not (d/'独立人声.wav').is_file():
            raise ValueError('历史项目使用原成片整轨，缺少独立人声或配乐。保留待审稿，补齐原分轨后再交付。')
        result['tracks']['voice']=str(d/'独立人声.wav')
    return result

def mix_project(folder,req,parts,cuts,previous=None,issues=None):
    import jx_index as idx
    folder=Path(folder)
    plan=req.get('rhythm') or {}
    title='旅行纪实，按事件和动作组织可辨认的人物、环境与结果。核对原声、人物反应、入画和收尾。' if req.get('automatic') or req.get('auto') else '按选段次序组接，保留主体动作、现场声及转场节奏。'
    timeline=[];sources=[];frame=0
    for i,(c,p) in enumerate(zip(req['clips'],parts,strict=True)):
        role=plan.get('clips',[{} for _ in parts])[i].get('role','')
        intent=' '.join([str(role),*(str(s) for s in c.get('why',[]))]).strip() or f'第 {i+1} 镜，核对选定动作与原声。'
        sources.append(source(idx.resolve(c['id']),c['start'],min(c['end']-c['start'],p['frames']/30),
                              frame/30,intent,folder/f'入选-{i}' if (folder/f'入选-{i}').is_dir() else None))
        timeline.append(f'{frame/30:.3f} 秒，{intent}')
        frame+=p['frames']
    tracks={'ambience':folder/'独立现场声.wav'}
    if req.get('music'):tracks['music']=folder/'独立配乐.wav'
    need(all(x.is_file() for x in tracks.values()),'历史成片缺少单独分轨，需从原素材重新混音并全片复审。')
    project=context('旅行纪实',title,'\n'.join(timeline),sources,tracks,cuts,[FULL,[.1,.1,.8,.75]])
    if previous is not None:
        located=[]
        for x in issues or []:
            a,b=x.get('start'),x.get('end')
            if a is None or b is None or b<=a:
                j=x.get('index',-1)
                if type(j) is not int or not 0<=j<len(parts):continue
                a=sum(p['frames'] for p in parts[:j])/30;b=a+parts[j]['frames']/30
            located.append(dict(start=a,end=b,reason=x.get('reason','重新核对本轮剪口'),kind=x.get('kind','other')))
        project.update(previous=str(Path(previous).resolve()),previousIssues=sorted(located,key=lambda i:i['start']))
    return project

def segment(original,at,seconds,text,folder,cuts=None,*,gain=1):
    # The only original audio for a local adjustment may itself be an old mix.
    # Use proven stems when the base was produced by this editor, never infer a dry track.
    p=Path(original)
    from ll_review_input import av
    dry={}
    if p.name=='净剪.mp4':
        dry['voice']=p
    elif p.name=='成片.mp4':
        for key,file in [('voice','净剪.mp4'),('music','独立配乐.wav'),('ambience','独立现场声.wav')]:
            item=p.parent/file
            if item.is_file() and not item.is_symlink():dry[key]=item
    elif p.name=='film.mp4' and av.verified(p,p.parent):
        # A past review only proves lineage. It never grants consent to submit a new revision.
        manifest=json.loads((p.parent/'six/result.json').read_text())['rounds'][-1]['project']
        for key,data in manifest['tracks'].items():
            item=Path(data['path'])
            need(key in ('voice','music','ambience','sfx') and item.resolve().parent==p.parent.resolve()
                 and item.name.startswith(key+'-') and item.suffix=='.wav' and not item.is_symlink()
                 and item.is_file() and av.reader.digest(item)==data['sha256'],'上一版独立轨不完整，请打开原剪辑任务。')
            dry[key]=item
    touched=(cuts[0],cuts[1]) if cuts and len(cuts)==2 else (0,seconds)
    tracks={}
    for role,track in dry.items():
        a,b=touched
        need(0<=a<b<=seconds+.05,'返修区间超出视频时码。')
        intervals=[(0,seconds,1)] if gain==1 else [(0,a,1),(a,b,gain),(b,seconds,1)]
        layers=[(track,at+start,end-start,start,level) for start,end,level in intervals if end>start]
        tracks[role]=stem(folder,role,layers,seconds)
    need(tracks,'缺少修改前同一时间段的独立音轨，不能将旧版混音当作干声。请从保留分轨的工程返修。')
    goal='复看本次调整，保持未指定的动作、时长与声音。'+str(text)
    previous=Path(folder)/('返修前-'+secrets.token_hex(5)+'.mp4')
    subprocess.run(['ffmpeg','-v','error','-n','-nostdin','-protocol_whitelist','file','-format_whitelist','mov',
                    '-ss',str(at),'-i',str(p),'-t',str(seconds),'-map','0:v:0','-map','0:a:0','-map_metadata','-1',
                    '-c:v','libx264','-threads','3','-preset','veryfast','-crf','16','-c:a','aac',str(previous)],
                   check=True,stderr=subprocess.DEVNULL,timeout=max(90,seconds*3))
    return context('局部返修',goal,goal,[source(p,at,seconds,0,goal,folder)],tracks,cuts or [],[FULL,[.15,.15,.7,.7]],
                   previous=str(previous),previousIssues=[dict(kind='other',start=touched[0],end=touched[1],reason=goal)])
