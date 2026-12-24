"""Build an audiovisual project from editor-owned paths or a bounded, same-origin binary upload."""
from pathlib import Path
import json
import math
import secrets
import subprocess
import ll_av_gate as av

FORMATS='mov,matroska,webm,mp3,flac,aac,wav,ogg'
LOCAL=['-protocol_whitelist','file','-format_whitelist',FORMATS]
FULL=[0,0,1,1]

def need(ok,msg):
    if not ok:raise ValueError(msg)

def num(x,upper=86400):
    need(type(x) in (int,float) and math.isfinite(x) and 0<=x<=upper,'无效的时间或增益。')
    return float(x)

def source(path,start,seconds,at,intent,evidence=None):
    p=Path(path)
    need(p.is_file() and not p.is_symlink() and seconds>0,'缺少真实选段或原件。')
    s=dict(path=str(p.resolve()),start=num(start),seconds=num(seconds),at=num(at),intent=str(intent)[:400])
    if evidence is not None:s['evidence']=str(Path(evidence).resolve())
    return s

def context(genre,goal,script,clips,tracks,cuts,regions=None,events=None,**opts):
    return dict(genre=genre,goal=goal,script=script,sources=clips,
                cuts=sorted(set(num(c) for c in cuts or [])),tracks={k:str(Path(p).resolve()) for k,p in tracks.items()},
                regions=regions or [FULL],events=sorted(set(num(c) for c in (events or cuts or []))),**opts)

def audio_info(path):
    info=json.loads(subprocess.check_output(['ffprobe','-v','error',*LOCAL,'-show_entries',
                    'stream=codec_type:format=duration','-of','json',str(path)],timeout=20,stderr=subprocess.DEVNULL))
    return {s['codec_type'] for s in info['streams']},num(float(info['format']['duration']))

def stem(folder,name,layers,duration):
    """Align one real stem, preserving silence, gain and overlapping in/out points."""
    need(0<len(layers)<=256 and 0<duration<=86400,'音轨段数或时长无效。')
    samples=round(duration*48000)
    target=Path(folder)/(name+'-'+secrets.token_hex(5)+'.wav')
    args=['ffmpeg','-nostdin','-n','-v','error','-filter_complex_threads','2']
    graph=[]
    for i,(path,start,span,at,gain) in enumerate(layers):
        need(Path(path).is_file() and not Path(path).is_symlink(),'分轨文件丢失。')
        args.extend([*LOCAL,'-ss',str(num(start)),'-t',str(num(span)),'-i',str(path)])
        graph.append(f'[{i}:a:0]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS,'
                     f'volume={num(gain,4)},adelay={round(num(at)*48000)}S:all=1[a{i}]')
    joined=''.join(f'[a{i}]' for i in range(len(layers)))
    if len(layers)>1:joined+=f'amix=inputs={len(layers)}:normalize=0:duration=longest,'
    graph.append(joined+f'apad=whole_len={samples},atrim=end_sample={samples},asetpts=N/SR/TB[s]')
    subprocess.run([*args,'-filter_complex',';'.join(graph),'-map','[s]','-c:a','pcm_f32le',str(target)],
                   check=True,stderr=subprocess.DEVNULL,timeout=max(90,duration*2))
    return target

def timeline(folder,title,script,clips,span,cuts,genre='多轨剪辑'):
    sources=[];audio={};regions=[FULL];points=set(cuts)
    for i,row in enumerate(clips):
        path=Path(row['path'])
        kinds,duration=audio_info(path)
        t0=num(row['start']);at=num(row['at']);seconds=num(row['seconds'])
        need(seconds>0 and at<span and t0<duration and t0+seconds<duration+.12,'选段与实际原片时码不一致。')
        seconds=min(duration-t0,span-at,seconds)
        kind=row.get('kind','video')
        need(kind in ('voice','video','music','sfx'),'未识别分轨。')
        points.update((at,at+seconds))
        layout=row.get('layout','full')
        if layout!='full':
            need(layout in ('tl','tr','bl','br'),'画中画区域无效。')
            region=[.01 if layout[1]=='l' else .61,.01 if layout[0]=='t' else .61,.38,.38]
            if region not in regions:regions.append(region)
        if kind=='video':
            need('video' in kinds,'画面轨缺少视频。')
            sources.append(source(path,t0,seconds,at,row.get('intent') or f'第 {i+1} 段，核对{title}的主体动作与上下镜关系。',row.get('evidence')))
        gain=num(row.get('gain',1),4)
        if kind!='video':need('audio' in kinds,'所选分轨没有音频。')
        if gain>0 and 'audio' in kinds:
            audio.setdefault(kind if kind!='video' else 'ambience',[]).append((path,t0,seconds,at,gain))
    need(sources and audio,'需要可核对的画面和独立音轨。')
    tracks={k:stem(folder,k,items,span) for k,items in audio.items()}
    cuts=sorted(t for t in points if .0001<t<span-.0001)
    return context(genre,title,script,sources,tracks,cuts,regions)

def speech(folder,original,rows,fps,title,cuts,script='',additional=None):
    d=Path(folder)
    # A title-free edit copies the clean take byte for byte. The pre-mix stem is
    # decoded from the editor's unscored dialogue timeline, never from its export.
    need(rows and fps>0,'口播剪点或帧率缺失。')
    span=rows[-1]['end_frame']/fps
    dry=d/'净剪.mp4'
    need(abs(audio_info(dry)[1]-span)<=.10,'净剪人声与实际剪点时长不一致。')
    tracks={'voice':stem(d,'voice',[(dry,0,span,0,1)],span)}
    if (d/'独立配乐.wav').is_file():tracks['music']=d/'独立配乐.wav'
    goal=f'保留说话人原速、气口、语气与完整句意。核对字幕、画面、重音和人声可懂度。{title}'
    sources=[source(original,r['source_start']/fps,(r['source_end']-r['source_start'])/fps,
                    r['start_frame']/fps,f'第 {i+1} 句，对照人声、嘴型及语义完整性。') for i,r in enumerate(rows)]
    if additional:sources.extend(additional)
    return context('真人口播',goal,script or goal,sources,tracks,cuts,[FULL,[.10,.14,.8,.6],[0,.60,1,.40]])

def unpack(stream,size,folder):
    """Envelope = big endian u32 JSON length, JSON, rendered file, raw local media blobs.
    All paths are allocated here. Client JSON is never used as an executable project.
    """
    def read(n):
        data=stream.read(n)
        need(len(data)==n,'上传中断。')
        return data
    need(size>=8,'缺少本次工程。')
    n=int.from_bytes(read(4),'big')
    need(0<n<min(size-4,128*1024),'缺少本次工程，请重新导出。')
    meta=json.loads(read(n))
    need(type(meta) is dict and meta.get('version')==2,'工程版本无效。')
    lengths=meta.get('sizes')
    need(type(lengths) is list and 2<=len(lengths)<=129 and all(type(x) is int and x>0 for x in lengths)
         and sum(lengths)==size-n-4,'工程媒体清单不完整。')
    paths=[]
    for i,remaining in enumerate(lengths):
        path=Path(folder)/('export.mp4' if not i else 'source-'+str(i)+'.media')
        with path.open('xb') as f:
            while remaining:
                count=min(remaining,1024*1024);f.write(read(count));remaining-=count
        paths.append(path)
    return paths[0],paths[1:],meta

def decode(media,meta):
    rows=meta.get('clips')
    need(type(rows) is list and 1<=len(rows)<=256,'缺少本次剪辑时码。')
    out=[]
    for row in rows:
        need(type(row) is dict and type(row.get('index')) is int and 0<=row['index']<len(media),'原片编号无效。')
        out.append(dict(path=media[row['index']],start=row['start'],seconds=row['seconds'],at=row['at'],
                        kind=row.get('kind','video'),gain=row.get('gain',1),layout=row.get('layout','full'),
                        intent=str(row.get('intent') or '')[:256]))
    return out

def browser_project(path,media,meta,folder):
    title=str(meta.get('title') or '按当前时间线保留主体动作、声音和前后镜头关系')[:320]
    script=str(meta.get('script') or title)[:8192]
    clips=decode(media,meta)
    duration,sound=av.probe(path)
    need(sound and 0<duration<=7200,'未读取到成片音轨或片长超出处理范围。')
    return timeline(folder,title,script,clips,duration,[],genre='手动剪辑')

def final(path,folder,project,*,consent,check=None,repair_to=None,**options):
    """Call only after verifying this request's consent. No previous-run rejection can trigger a retry."""
    need(consent is True,'未授权本次视听处理，仅能保留未审草稿。')
    result=Path(folder)/'six/result.json'
    before=(result.stat().st_mtime_ns,result.stat().st_ino) if result.is_file() else None
    try:
        return av.run(path,folder,stage='final',consent=consent,cuts=project['cuts'],check=check,
                      project=project,repair_to=repair_to,**options)
    except av.reader.PendingHumanAudioError as exc:
        return dict(stage='final',status='pending_human_audio',issues=[],summary=str(exc)[:300],
                    sha256=av.reader.digest(Path(path)))
    except av.reader.HandoffPendingError as exc:
        return dict(stage='final',status='handoff_pending',issues=[],summary=str(exc)[:300],
                    sha256=av.reader.digest(Path(path)))
    except ValueError:
        if result.is_file() and not result.is_symlink() and (result.stat().st_mtime_ns,result.stat().st_ino)!=before:
            r=json.loads(result.read_text(encoding='utf-8'))
            if r.get('status')=='rejected' and r.get('issues') and r.get('rounds'):
                last=r['rounds'][-1]
                digest=av.reader.digest(Path(path))
                need(last.get('sha256')==digest,'退回记录与当前文件不匹配。')
                windows=sum(x.get('windows',0) for x in (last.get('blind',{}),last.get('guided',{})))
                need(windows>0,'退回结果缺少本次独立看听记录。')
                r=dict(stage='final',status='rejected',issues=r['issues'],summary=str(r['issues'][0]['reason'])[:300],
                       windows=windows,sha256=digest)
                av.reader.write(Path(folder)/'视频理解.json',r)
                return r
        raise

def candidate(path,folder,project,*,consent,check=None,**options):
    """Only for a workbench's own provisional render, never an input, user edit or delivered file."""
    import shutil
    path=Path(path)
    need(consent is True and path.is_file() and not path.is_symlink(),'缺少本次合成稿或授权。')
    root=Path(folder)/('返修-'+secrets.token_hex(6))
    root.mkdir(mode=0o700)
    output=root/'重混待审.mp4'
    original=av.reader.digest(path)
    result=final(path,folder,project,consent=consent,check=check,repair_to=output,**options)
    if result.get('status')!='passed' or not result.get('repaired'):return result
    need(Path(result['repaired']).resolve()==output.resolve() and not output.is_symlink()
         and av.verified(output,folder),'重混与复审指纹不一致。')
    if check:check()
    with (root/'原始待审.mp4').open('xb') as target,path.open('rb') as previous:
        shutil.copyfileobj(previous,target)
    replacement=path.with_name('.ready-'+secrets.token_hex(8)+'.mp4')
    with replacement.open('xb') as dest,output.open('rb') as source_file:
        shutil.copyfileobj(source_file,dest)
    need(av.verified(replacement,folder) and av.reader.digest(root/'原始待审.mp4')==original and av.reader.digest(path)==original,
         '核验期间版本发生变化，两个版本已分开保存。')
    if check:check()
    replacement.replace(path)
    return result
