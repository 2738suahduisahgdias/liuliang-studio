"""Offline local re-conform after an audition. Only replaces complete GOPs around the correction."""
import json,sys,shutil,subprocess as sp,os,copy
import workflow as w,ko_pack as pack, ko_versions as v,ko_sync,custom
from workflow import save,load,sha,need
from concurrent.futures import ThreadPoolExecutor

def small(job,src,out,lo,hi,opt):
    job.cmd(out.name,'ffmpeg','-nostdin','-v','error','-xerror','-ss',f'{lo/30:.9f}','-threads',2,'-i',src,'-an','-frames:v',hi-lo,*opt,out)
    info=json.loads(sp.check_output(['ffprobe','-v','error','-show_entries','stream=nb_frames,start_pts','-of','json',out]))['streams'][0]
    need(int(info['nb_frames'])==hi-lo and info['start_pts']==0,'视频区段时码错误。')

def patch(job,stage,video,source,first,last,frame1,frame2,original,rows,track,output):
    n=job.s['frames'];fps=30;removed=frame2-frame1
    temp=stage/output.stem;temp.mkdir(exist_ok=True)
    a,b,c=[temp/(x+'.mp4') for x in 'abc']
    short=last-first-removed
    if not b.exists():
        vf=f"[0:v]trim=end_frame={last-first},select='not(between(n,{frame1-first},{frame2-first-1}))',setpts=N/30/TB"
        args=['ffmpeg','-nostdin','-v','error','-xerror','-filter_complex_threads',2,'-ss',f'{first/30:.9f}','-threads',2,'-i',source]
        if rows:
            pts=[dict(r,first=r['first']-first,last=r['last']-first) for r in rows if r['last']>first and r['first']<last-removed]
            for r in pts:r.update(first=max(0,r['first']),last=min(short,r['last']))
            f,top=pack._subtrack(job,temp,pts,1080,1920,30,short,'keywords')
            args+=['-threads',1,'-f','concat','-safe','0','-i',f]
            vf+=f'[cl];[cl][1:v]overlay=x=0:y={top}:eof_action=pass:repeatlast=0'
        job.cmd('修订剪口所在关键帧组',*args,'-filter_complex',vf+'[v]','-map','[v]','-an','-frames:v',short,'-c:v','libx264','-threads',3,'-preset','veryfast','-crf',16 if rows else 14,'-pix_fmt','yuv420p','-r',30,b)
    for file,x,z in ((a,0,first),(c,last,original)):
        if not file.exists():small(job,video,file,x,z,['-c:v','copy'])
    cat=temp/'v.txt'
    cat.write_text(''.join(f"file {name}.mp4\nduration {duration/30:.9f}\n" for name,duration in [('a',first),('b',short),('c',original-last)]))
    full=temp/'result.mp4'
    if not full.exists():
        job.cmd('合并校正版','ffmpeg','-nostdin','-v','error','-xerror','-f','concat','-safe','1','-i',cat,'-i',track,'-map','0:v','-map','1:a:0','-c','copy','-movie_timescale',441000,'-movflags','+faststart',full)
    audit=custom.audit(full,1080,1920,30,n)
    os.replace(full,output)
    return audit

def run(parent,d):
    old=load(parent/'任务.json');source=old['source'];fps=30
    original=old['frames'];p=load(parent/'选句.json')
    need(original==8818 and source['fps']==fps and old['state'] in ('held','cancelled'),'请先核对待修版本。')
    frame1,frame2=4016,4028
    opts=load(parent/'参数.json');opts.update(parent=parent.name,name='法拉利拉大粪 · 复听修订版')
    d.mkdir(exist_ok=True)
    if not (d/'任务.json').exists():job=w.Job(d,opts)
    else:job=w.Job(d)
    n=original-(frame2-frame1)
    stage=d/'修订';stage.mkdir(exist_ok=True)
    job.event(1,'从原任务提取原片和转写，不读取任何历史成片',state='running',source=source,canRetry=True)
    for filename in ('原片.mp4','原片识别.json','本机建议.json'):
        if not (d/filename).exists():shutil.copyfile(parent/filename,d/filename)
    src=d/'原片.mp4'
    a=load(d/'原片识别.json')
    need(sha(src)==a['sha256'],'原片指纹不匹配。')
    oldrows=load(parent/'时间线.json')['segments']
    row=next(x for x in oldrows if x['start_frame']<frame1 and frame2<x['end_frame'])
    offset=row['source_start']-row['start_frame']
    lo=round((frame1+offset)/fps,6);hi=round((frame2+offset)/fps,6)
    i=row['id']-1;u,z=p['cuts'][i]
    p['cuts'][i:i+1]=[[u,lo],[hi,z]]
    p['decisions'].append(dict(start=lo,end=hi,action='remove',reason='两次独立复听确认「如把…你把」的重说，去掉第一处起音，保留「但是你把任务拆开」。'))
    p['decisions'].sort(key=lambda x:x['start'])
    p.update(mode='复听校正 · 沿用已核对剪辑表和中文字幕，补回轻笑 36 帧，去掉口误 12 帧',duration=n/fps)
    save(d/'选句.json',p)
    ko=old['koubo'];ko.update(parent=parent.name)
    for k in ('mode','cuts','decisions','warnings'):ko[k]=p[k]
    for item in ko['recommendations']:
        if item['at']>=frame2/fps:item['at']-=.4
    rows=load(parent/'字幕入点.json')
    for r in rows:
        if r['first']<=frame1<frame2<r['last']:
            r.update(lines=['但是你把任务拆开，'],key='',last=r['last']-12)
        elif r['first']>=frame2:
            r.update(first=r['first']-12,last=r['last']-12)
    job.event(2,'复听两处笑声及口误，按 39 段反查原片',koubo=ko,frames=n,clips=len(p['cuts']),fps=30,seconds=n/30)
    clips,_=w.source_clips(src,source,p['cuts'])
    save(d/'交接.json',dict(schema='liuliang.brief.v1',owner='liuliang-koubo-edit',role='自媒体创作者',clock='seconds, out exclusive',clips=clips))
    if not (d/'剪点.csv').exists():job.cmd('重算剪点',w.PY,w.K/'brief.py',d/'交接.json',src,'--out',d/'剪点.csv')
    tool=w.plugin('koubo',w.K/'koubo.py')
    edl=tool.read_edl(d/'剪点.csv',fps,tool.media(src,fps))
    need(edl[-1]['end_frame']==n,'剪点总帧数有误')
    job.event(3,'从整段原声连续解码，按原片时间拼接，复核净剪')
    track=stage/'voice.m4a'
    if not track.exists():ko_sync.slice_sound(src,dict(fps=30,segments=edl,source_info=load(parent/'时间线.json')['source_info']),stage)
    base=parent/'净剪.mp4';clean=d/'净剪.mp4';out=d/'待审.mp4'
    if not clean.exists():patch(job,stage,base,base,3842,4082,frame1,frame2,original,[],track,clean)
    if not (d/'时间线.json').exists():job.cmd('刘量口播剪辑 · 双向索引',w.PY,w.K/'koubo.py','index',d/'剪点.csv',src,clean,'--fps',fps,'--out',d/'时间线.json')
    need(load(d/'时间线.json')['round_trip_frames']==n,'索引不完整')
    job.event(4,'原声对齐完成，更新改动句和后续字幕时码，复核逐段证据。')
    with ThreadPoolExecutor(max_workers=1) as pool:
        f=None
        if not (d/'声画证据.json').exists():f=pool.submit(job.cmd,'声画逐段核对',w.PY,w.K/'evidence.py',d/'时间线.json',output='声画证据.json')
        if not (d/'字幕入点.json').exists():pack._write_captions(job,rows,30)
        meta=load(parent/'电影记录.json')
        if not out.exists():
            patch(job,stage,parent/'待审.mp4',base,3874,4124,frame1,frame2,original,rows,track,out)
        au=custom.audit(clean,1080,1920,30,n)
        need(au==custom.audit(out,1080,1920,30,n),'包装后原声明细不符')
        meta.update(frames=n,audio_check=au,clean_sha256=sha(clean),output_sha256=sha(out),srt_sha256=sha(d/'字幕.srt'),repair=dict(parent=parent.name,omit=[frame1,frame2],cleanGOP=[3842,4082],filmGOP=[3874,4124],source=[lo,hi],method='重新按原片采样位置拼接全部原声，仅重编码改动所在的完整关键帧组，其他区段使用本次原片渲染的画面'))
        save(d/'电影记录.json',meta)
        qc=pack.review(job) if not (d/'审片结果.json').exists() else load(d/'审片结果.json')
        need(qc['passed'] and qc['sha256']==meta['output_sha256'],'技术验收未通过')
        if f:f.result()
    ev=load(d/'声画证据.json')
    mini=min(r['mono_corr'] for r in ev['results']);mae=max(r['luma_MAE_max'] for r in ev['results'])
    need(len(ev['results'])==39 and mini>.97 and mae<8 and ev['cut_frames']==n,'声画复核未通过')
    save(d/'交付.json',dict(schema='liuliang.koubo.v2',name=opts['name'],source=source,sha256=a['sha256'],output=qc['sha256'],options=opts['options'],parent=parent.name,selection=p,frames=n,fps=fps,pack=meta,review=qc,sourceCheck=ev,skills=['liuliang-koubo-edit/brief.py','liuliang-koubo-edit/koubo.py','liuliang-koubo-edit/evidence.py','video-edit-review','liuliang-review'],cost=dict(meter=None,localMedia=True,amount=None)))
    os.replace(out,d/'成片.mp4')
    job.event(6,'已核对 39 段原声与画面，完成 8,806 帧技术检测。',state='done',digest=qc['sha256'],minCorr=mini,maxLumaError=mae)
    print('done',mini,mae)

if __name__=='__main__':
    run(w.RUNS/sys.argv[1],w.HERE.parent/'口播接入验证'/sys.argv[2])
