"""入口只传本机素材票据。识别、选句、原声净剪、包装和审片分别留证。"""
import json, os, re, time, traceback, shutil, subprocess as sp
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import workflow as w
from workflow import need, load, save
import ko_analysis, ko_pack
import jx_index

def options(x):
    need(type(x)==dict,'口播要求无效。')
    def text(o,k,n,default=''):
        v=o.get(k,default)
        need(type(v)==str and len(v)<=n and '\0' not in v,'请缩短或检查 '+k)
        return v.strip()
    def num(o,k,a,b,default=None):
        v=o.get(k,default)
        need(type(v) in (float,int) and a<=v<=b,'请检查素材时间或音量。')
        return v
    opt={k:text(x,k,n) for k,n in [('protect',500),('brief',1800),('style',80)]}
    for k,default,allowed in [('pace','natural',('natural','tight','mistakes')),('fx','keywords',('keywords','none','focus'))]:
        v=x.get(k,default)
        need(v in allowed,'不支持的节奏或字幕样式。')
        opt[k]=v
    for k in ('captions','fresh','ai'):
        v=x.get(k,k=='captions')
        need(type(v)==bool,'请检查开关。')
        opt[k]=v
    if not opt['captions']:opt['fx']='none'
    target=x.get('target',0)
    need(type(target)==int and 0<=target<=3600,'目标时长需为不超过一小时的整数秒。')
    opt['target']=target
    for k in ('music','broll'):
        v=x.get(k)
        if v is None:opt[k]=None;continue
        need(type(v)==dict,'请从素材库选择。')
        row=dict(id=text(v,'id',180),title=text(v,'title',260),start=num(v,'start',0,86400,0))
        if k=='music':
            jx_index.resolve_music(row['id'])
            row.update(volume=num(v,'volume',.02,.5,.12))
        else:
            jx_index.resolve(row['id'])
            row.update(end=num(v,'end',0,86400),at=num(v,'at',0,86400,0))
            need(.29999<=row['end']-row['start']<=90.0001,'补画面需为 0.3 到 90 秒。')
        opt[k]=row
    return opt

def inspect_source(p):
    data=sp.check_output(['ffprobe','-v','error','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm','-show_streams','-of','json',p],timeout=55)
    streams=json.loads(data)['streams']
    video,audio=[[s for s in streams if s['codec_type']==k] for k in ('video','audio')]
    tracks=[s for s in audio if s.get('codec_tag_string')!='apac']
    need(len(video)==1 and len(tracks)==1,'请选择单路视频及原声。多条可听录音无法自动判定主声道。')
    v=video[0];a=tracks[0]
    need(v['width']*v['height']<=8847360 and v.get('pix_fmt') in ('yuv420p','yuvj420p','yuv422p','yuv444p','yuv420p10le','yuv422p10le'),'仅支持最高 4K 的 8 位或 10 位视频。')
    if len(audio)>1 or v.get('color_transfer') in ('smpte2084','arib-std-b67') or '10le' in v.get('pix_fmt',''):
        return dict(normalize=True,audioIndex=a['index'],width=v['width'],height=v['height'],convertColor=True)
    try:
        need(v['codec_name'] in ('h264','hevc') and not (v['width']%2 or v['height']%2),'需要转换')
        media=w.probe(p)
        w.plugin('llbrief',w.K/'brief.py').probe(p)
        return media
    except (ValueError,KeyError,AssertionError,RuntimeError,sp.CalledProcessError):
        return dict(normalize=True,width=v['width'],height=v['height'])

def start(o,token,pending,safe_dir,key):
    need(sum(bool(o.get(k)) for k in ('id','jx','parent'))==1,'请选择一条口播原片。')
    opts=options(o.get('options',{}))
    name=o.get('name') or '口播'
    need(type(name)==str and len(name)<=260 and all(c.isprintable() for c in name),'原片名无效。')
    parent=o.get('parent') or ''
    jx=o.get('jx') or ''
    pick=None
    if o.get('id'):
        d=safe_dir(o['id'])
        auth=pending.get(d.name)
        need(auth and auth[0]==token and auth[1]>time.time() and len(auth)==3 and auth[2]=='ko','请重新导入口播原片。')
        need(not (d/'任务.json').exists(),'原片已启动，请到项目中查看。')
    else:
        if parent:
            srcdir=safe_dir(parent)
            old=load(srcdir/'任务.json')
            need(old['kind']=='koubo' and old['state'] not in ('running','queued'),'请先完成上一版。')
            need(old.get('canRetry') or old.get('source'),'上次没有完整导入，请重新选择原片。')
            pick=w.media_file(srcdir)
            if not o.get('name'):name=old['name']
        else:pick=jx_index.resolve(jx)
        need(pick.is_file() and not pick.is_symlink(),'原片已移走，请重新选择。')
        need(shutil.disk_usage(w.HERE).free>pick.stat().st_size+6*10**9,'没有足够空间保存新版本。')
        d=w.RUNS/key();d.mkdir()
    job=KouboJob(d,dict(kind='koubo',mode='agents' if opts['ai'] else 'scripts',name=name,options=opts,parent=parent,jx=jx))
    job.event(0,'已接收口播，等待检查原片')
    job.pick=pick
    if o.get('id'):pending.pop(d.name)
    return job

def subtitles(a,cuts,fps):
    # Assign each spoken word by its midpoint. Do not let a subtitle cross a splice.
    result=[];cursor=0
    for lo,hi in cuts:
        first,last=round(lo*fps),round(hi*fps)
        for s in a['sentences']:
            if s['start']>=hi or s['end']<=lo:continue
            words=s.get('words') or []
            keep=[b for b in words if lo<=(b[0]+b[1])/2<hi]
            if words and not keep:continue
            if not words and not lo<=(s['start']+s['end'])/2<hi:continue
            txt=(s['text'] if len(keep)==len(words) else ''.join(b[2] for b in keep)).strip()
            i=max(first,round((keep[0][0] if keep else s['start'])*fps))
            z=min(last,round((keep[-1][1] if keep else s['end'])*fps))
            if not txt or z<=i:continue
            left=(cursor+i-first)/fps;right=(cursor+z-first)/fps
            if result and left<result[-1]['end']:left=result[-1]['end']
            if left<right:result.append(dict(start=left,end=right,text=txt))
        cursor+=last-first
    return result

def arrange(a,m,opt,notify):
    plan=ko_analysis.propose(a,m,opt)
    mode='本机转录与保守选句'
    checked=w.HERE/'口播核对'/(a['sha256']+'.json')
    cues=None
    if opt['ai']:
        from ko_semantic import refine
        plan=refine(a,m,opt,plan,notify)
        mode='Codex 语义选句'
    elif not opt['fresh'] and checked.is_file() and not checked.is_symlink():
        handoff=load(checked)
        if (handoff['sha256']==a['sha256'] and handoff['fps']==m['fps'] and
            all(handoff['inputs'].get(k)==opt[k] or not opt[k] for k in ('brief','protect','style','target','pace'))):
            plan=handoff['plan'];cues=handoff['captions']
            mode='本次复听核对单 · '+handoff['origin']
    if cues is None:
        cues=subtitles(a,plan['cuts'],m['fps'])
        if not opt['ai'] and (opt['brief'] or opt['style']):
            plan['warnings'].append('本机模式只识别常用的停顿、重录和保留要求。自由文案与风格请开启 Codex 选句。')
    plan['mode']=mode
    plan['warnings']=list(dict.fromkeys(plan['warnings']+a.get('warnings',[])))
    return plan,cues

class KouboJob(w.Job):
    def run(self):
        try:self.process()
        except Exception as exc:
            if getattr(exc,'meter',None):save(self.d/'选句计量.json',exc.meter)
            with (self.d/'执行.log').open('a') as f:traceback.print_exc(file=f)
            self.event(self.s.get('stage',0),w.clean_error(exc),state='cancelled' if self.cancelled.is_set() else 'held')

    def process(self):
        d=self.d;opt=self.opts['options'];src=w.media_file(d)
        ko=dict(options=opt,parent=self.opts['parent'],warnings=[],sentences=[],decisions=[],cuts=[],protected=[],recommendations=[])
        self.event(1,'校验原片、音轨与显示时间',state='running',koubo=ko)
        if self.pick:
            copied=d/'拷贝中.part'
            with self.pick.open('rb') as fin,copied.open('xb') as fout:
                while True:
                    self.check();chunk=fin.read(2**20)
                    if not chunk:break
                    fout.write(chunk)
            os.replace(copied,src)
        self.event(1,'原片已导入，检查画幅与音轨',canRetry=True)
        m=inspect_source(src)
        if m.get('normalize'):
            convert=m.get('convertColor')
            self.event(1,'保留导入文件，按原声转换为标准动态范围和 30 帧视频' if convert else '保留导入文件，转换方向及帧率以便逐帧核对')
            vf='fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2'
            if convert:vf+=':out_color_matrix=bt709:out_transfer=bt709:out_primaries=bt709:out_range=tv:intent=perceptual,format=yuv420p'

            self.cmd('标准化','ffmpeg','-nostdin','-v','error','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm','-i',src,'-map','0:v:0','-map','0:'+str(m.get('audioIndex','a:0')),'-vf',vf,'-filter_threads','3','-af','aresample=async=1:first_pts=0','-c:v','libx264','-preset','veryfast','-crf','15','-threads','4','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart',d/'校正.mp4')
            src.rename(d/'导入原件');(d/'校正.mp4').rename(src);m=w.probe(src)
            m.update(normalized=True,convertColor=bool(convert))
        self.event(1,'识别整条口播、停顿和现场反应',source=m)
        def progress(i,msg):
            self.check();self.event(i,str(msg)[:240])
        a=ko_analysis.analyze(src,m,opt,lambda msg:progress(1,msg))
        self.check();save(d/'原片识别.json',a)
        observed=self.read_video(src,'口播原片')
        if observed:
            ko['sourceVideoRead']=observed
            need(w.sha(src)==a['sha256'],'原片与识别结果不一致，请重新导入。')
        ko['sentences']=[{k:r[k] for k in ('id','text','start','end','uncertain') if k in r} for r in a['sentences']]
        self.event(2,'整条原片识别到 %d 句，核对重说和保护范围'%len(a['sentences']),koubo=ko)
        save(d/'本机建议.json',ko_analysis.propose(a,m,opt))
        from ko_versions import inherit
        prev=self.pick.parent if self.opts['parent'] else None
        p,cues=inherit(prev,m,opt,a,subtitles) or arrange(a,m,opt,lambda msg:progress(2,msg))
        save(d/'选句.json',p)
        ko.update(meter=p.get('meter'),semanticSummary=p.get('semanticSummary'))
        ko.update({k:p[k] for k in ('decisions','protected','warnings','cuts','mode')})
        for sentence in sorted(cues,key=lambda r:-len(r['text']))[:3]:
            ko['recommendations'].append(dict(at=sentence['start'],text=sentence['text'],reason='长句可配相关演示，保留原声，未自动加画面'))
        ko['recommendations'].sort(key=lambda r:r['at'])
        self.event(2,p['mode']+' · 选用 %d 段'%len(p['cuts']),koubo=ko)
        self.check()
        need(p['cuts'],'没有可安全使用的原声。')
        fps=m['fps'];clips,adj=w.source_clips(src,m,p['cuts'])
        if observed:
            # Keep the protected words, manual selections and inherited timeline intact.
            risks=[i for i in observed['issues'] if any(lo<i['end'] and hi>i['start'] for lo,hi in p['cuts'])]
            ko['warnings']=list(p['warnings'])+[
                f"Video Read · 原片 {i['start']:.2f}–{i['end']:.2f} 秒，成片复查 {i['reason']}" for i in risks]
        save(d/'交接.json',dict(schema='liuliang.brief.v1',role='自媒体创作者',owner='liuliang-koubo-edit',clock='seconds, out exclusive',clips=clips))
        edl=d/'剪点.csv'
        self.cmd('刘量口播剪辑 · 剪点',w.PY,w.K/'brief.py',d/'交接.json',src,'--out',edl)
        tool=w.plugin('koubo',w.K/'koubo.py')
        rows=tool.read_edl(edl,fps,tool.media(src,fps));n=rows[-1]['end_frame']
        self.event(3,'刘量口播剪辑 · 正在按 %d 段原声净剪，预计 %.1f 秒'%(len(rows),n/fps),frames=n,fps=fps,clips=len(rows),seconds=n/fps)
        # 先锁原声与时码。包装阶段在字幕、补画面与配乐全部确定后只混一次。
        self.cmd('刘量口播剪辑 · 净剪',w.PY,w.K/'koubo.py','render',edl,src,d/'净剪.mp4',
                 '--fps',fps,'--out',d/'时间线.json','--effects','off')
        if len(rows)>1:
            self.event(3,'连续解码原片，按采样位置对齐每段原声')
            self.cmd('连续原声',w.PY,w.HERE/'ko_sync.py')
            self.cmd('复核帧索引',w.PY,w.K/'koubo.py','index',edl,src,d/'净剪.mp4','--fps',fps,'--out',d/'源映射.json')
            os.replace(d/'源映射.json',d/'时间线.json')
        timeline=load(d/'时间线.json')
        need(timeline['round_trip_frames']==n and timeline['csv_sha256']==w.sha(edl),'逐帧索引和剪点不一致。')
        self.event(4,'净剪已完成，可以试听。正在核对原片并生成包装')
        roll=opt.get('broll')
        if roll and self.video_enabled:
            length=min(roll['end']-roll['start'],(n-round(roll['at']*fps))/fps)
            need(length>0,'补画面落点超出净剪。')
            from ll_review_input import source
            self.broll_av=source(jx_index.resolve(roll['id']),roll['start'],length,roll['at'],'对照这句口播，核对补画面的主体动作、对象和结果。')
            ko['brollVideoRead']=self.read_video(jx_index.resolve(roll['id']),'补画面选段',
                                                 start=roll['start'],seconds=length)
        with ThreadPoolExecutor(max_workers=1) as pool:
            evidence=pool.submit(self.cmd,'刘量口播剪辑 · 逐段核对',w.PY,w.K/'evidence.py',d/'时间线.json',output='声画证据.json')
            package=ko_pack.package(self,cues,opt)
            if package.get('koubo_fx'):
                ko['warnings']=list(dict.fromkeys([*ko['warnings'],*package['warnings']]))
            qc=ko_pack.review(self)
            evidence.result()
        ev=load(d/'声画证据.json')
        need(len(ev['results'])==len(rows) and ev['cut_frames']==n and ev['source_frames']==m['frames'],'声画映射不完整。')
        corr=[r['mono_corr'] for r in ev['results'] if type(r['mono_corr']) in (float,int)]
        mae=max(r['luma_MAE_max'] for r in ev['results'])
        need(mae<8 and (not corr or min(corr)>.95),'声画映射误差较大，请复核后再交付。')
        pack=load(d/'电影记录.json')
        extra=[pack['broll'][k]/fps for k in ('first','last')] if pack.get('broll') else []
        if extra and ko.get('brollVideoRead'):
            first,last=extra
            for issue in ko['brollVideoRead']['issues']:
                at=first+(issue['start']+issue['end'])/2-roll['start']
                if first<at<last:extra.append(at)
        skills=['liuliang-koubo-edit/brief.py','liuliang-koubo-edit/koubo.py',
                'liuliang-koubo-edit/evidence.py','video-edit-review','liuliang-review']
        if 'koubo_fx' in pack:
            skills.append('liuliang-koubo-edit/koubo_fx.py')
            for e in pack['koubo_fx']['events']:
                extra.extend([e['start_frame']/fps,*e['cue_times'],e['end_frame']/fps])
        review=self.review_export(rows,fps,qc,observed,extra)
        self.check()
        save(d/'交付.json',dict(schema='liuliang.koubo.v2',name=self.s['name'],source=m,sha256=a['sha256'],output=qc['sha256'],options=opt,parent=self.opts['parent'],selection=p,frames=n,fps=fps,adjustments=adj,pack=pack,review=qc,sourceCheck=ev,videoRead=review,skills=skills,cost=dict(meter=p.get('meter'),localMedia=not self.video_enabled,amount=None)))
        os.replace(d/'待审.mp4',d/'成片.mp4')
        self.event(6,'完成 %d 段逐帧反查及全片技术审片，可播放和修改'%len(rows),state='done',digest=qc['sha256'],minCorr=min(corr) if corr else None,maxLumaError=mae)
