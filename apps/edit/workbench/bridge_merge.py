"""Conform an approved preview into a new file. Never overwrite a source."""
import json,os,sys,tempfile
from fractions import Fraction
from pathlib import Path
from bridge_render import FF,_run,REVIEW
import workflow as w,custom
from workflow import need

def _video(src,clip,d,tmp,m,a,b,check,emit):
    fps,n=m['fps'],m['frames']
    def ff(*args):
        return _run(FF+list(map(str,args)),check)
    info=json.loads(_run(['ffprobe','-v','error','-select_streams','v:0','-show_entries',
        'stream=codec_name,time_base,has_b_frames,pix_fmt:packet=pts,flags','-of','json',str(src)],check))
    v=info['streams'][0];tb=Fraction(v['time_base']);scale=tb.denominator
    packets=info['packets'];keyframes=[round(int(p['pts'])*fps*tb) for p in packets if 'K' in p['flags']]
    need(len(packets)==n,'来源帧数不匹配。')
    # Keep complete H.264 GOPs outside the change. Closed GOP at the start of each copied range.
    smart=(0 in keyframes and v['codec_name']=='h264' and tb.numerator==1 and
        v['pix_fmt']=='yuv420p' and v['has_b_frames'] in (0,2) and scale%fps==0)
    lo=max(k for k in keyframes if k<=a) if smart else 0
    hi=min([k for k in keyframes if k>=b]+[n]) if smart else n
    def cut(first,last,name):
        ff('-ss',f'{first/fps:.9f}','-i',src,'-map','0:v:0','-an','-frames:v',last-first,
           '-c:v','copy','-video_track_timescale',scale,d/(name+'.mp4'))
    parts=[]
    if lo:
        cut(0,lo,'left');parts.append(('left',lo))
    check();emit('按帧替换选段，保留前后完整镜头。',.22)
    # Build video-only before + exact preview + after, renumber all presentation timestamps.
    filters=[];segments=[]
    sources=[('0:v',0,a-lo),('1:v',0,b-a),('0:v',b-lo,hi-lo)]
    for i,(label,x,y) in enumerate(sources):
        if y<=x:continue
        filters.append(f'[{label}]trim=start_frame={x}:end_frame={y},setpts=PTS-STARTPTS,setsar=1,format=yuv420p[s{i}]')
        segments.append(f'[s{i}]')
    filters.append(''.join(segments)+f'concat=n={len(segments)}:v=1:a=0,setpts=N/{fps}/TB[v]')
    ff('-filter_complex_threads',2,'-ss',f'{lo/fps:.9f}','-t',f'{(hi-lo)/fps:.9f}','-threads',2,'-i',src,
       '-threads',2,'-i',clip,'-filter_complex',';'.join(filters),'-map','[v]','-an','-r',fps,
       '-frames:v',hi-lo,'-c:v','libx264','-threads',4,'-crf',14,'-preset','veryfast','-bf',3 if v['has_b_frames'] else 0,
       '-pix_fmt','yuv420p','-video_track_timescale',scale,d/'mid.mp4')
    parts.append(('mid',hi-lo))
    if hi<n:
        cut(hi,n,'right');parts.append(('right',n-hi))
    emit('拼接画面，复用整条原声。',.56)
    manifest=d/'clips.txt'
    manifest.write_text(''.join(f'file {name}.mp4\nduration {count/fps:.9f}\n' for name,count in parts))
    ff('-f','concat','-safe',1,'-i',manifest,'-i',src,'-map','0:v:0','-map','1:a:0','-c','copy',
       '-movie_timescale',441000,'-movflags','+faststart',tmp)
    return lo,hi
def merge(src,d,t,emit,check):
    m=w.probe(src);fps=m['fps'];n=m['frames']
    a,b=[round(t[k]*fps) for k in ('start','end')]
    need(0<=a<b<=n and t['qc']['frames']==b-a,'预览帧数与原选段不匹配。')
    args=(m['width'],m['height'],fps,n)
    quiet=t['plan']['op']=='quiet'
    emit('核对原片、选段和完整音轨。',.06)
    old=custom.audit(src,*args);check()
    with tempfile.TemporaryDirectory(dir=d,prefix='conform-') as folder:
        work=Path(folder);temp=work/'checked.mp4'
        if not quiet:
            lo,hi=_video(src,d/'preview.mp4',work,temp,m,a,b,check,emit)
        else:
            db=t['plan']['strength']*3;lo=hi=None
            emit('仅降低所选区间的混音音量，复制整条画面轨。',.22)
            # Per-sample selection, no filter text from the client.
            channels=int(old['stream']['channels']);need(1<=channels<=8,'音轨声道数异常。')
            expr='|'.join(f"val({i})*if(gte(t,{a/fps:.9f})*lt(t,{b/fps:.9f}),{10**(-db/20):.11f},1)" for i in range(channels))
            _run(FF+['-i',str(src),'-map','0:v:0','-map','0:a:0','-c:v','copy','-af',"aeval='"+expr+"':c=same",
                '-c:a','aac','-b:a','320k','-movie_timescale','441000','-movflags','+faststart',str(temp)],check)
        emit('逐帧核对整版时码和音频包。',.68)
        new=custom.audit(temp,*args)
        same=old['packet_and_timing_sha256']==new['packet_and_timing_sha256']
        need(same if not quiet else not same,'整版音频与调整目标不一致，未切换版本。')
        emit('刘量审片 · 校验整版解码和音画连续性。',.82)
        report=json.loads(_run([sys.executable,str(REVIEW),str(temp),'--fps',str(fps),
            '--size',f"{m['width']}x{m['height']}",'--require-audio'],check))
        need(report['decode_ok'] and not report.get('issues') and report['frames']==n,'整版解码或时间检查失败。')
        report['file']='film.mp4'
        qc=dict(passed=True,frames=n,audio_equal=same,first=a,lastExclusive=b,encodedFrames=[lo,hi] if not quiet else [])
        w.save(d/'整版核验.json',dict(summary=qc,review=report,originalAudio=old,outputAudio=new))
        check()
        os.replace(temp,d/'film.mp4')
        return qc
