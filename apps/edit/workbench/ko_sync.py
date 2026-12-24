"""Use a single continuous decode for original sound. Independently seeking AAC inputs
can leave encoder priming at one edit. Sample positions follow the verified video clock."""
from pathlib import Path
import subprocess as sp, tempfile, sys, os
import workflow as w

def slice_sound(src,timeline,work):
    raw=work/'input.pcm';clean=work/'voice.pcm'
    info=timeline['source_info'];fps=timeline['fps'];rate=info['rate']
    channels=info['channels'];b=channels*4
    ff=['ffmpeg','-hide_banner','-nostdin','-n','-loglevel','error','-xerror']
    local=['-protocol_whitelist','file','-format_whitelist','mov']
    sp.run(ff+local+['-i',src,'-map','0:a:0','-vn','-c:a','pcm_f32le','-f','f32le',raw],check=True)
    with raw.open('rb') as fin,clean.open('xb') as fout:
        for row in timeline['segments']:
            first=round(row['source_start']*rate/fps)
            i=round(row['start_frame']*rate/fps);z=round(row['end_frame']*rate/fps)
            w.need(fout.tell()==b*i,'声轨时间线不连续。')
            fin.seek(first*b)
            count=b*(z-i)
            while count:
                chunk=fin.read(min(1048576,count))
                w.need(chunk,'原片声轨覆盖不足。')
                fout.write(chunk);count-=len(chunk)
    track=work/'voice.m4a'
    sp.run(ff+['-f','f32le','-ar',str(rate),'-ac',str(channels),'-i',clean,'-c:a','aac','-b:a','256k','-movie_timescale',str(rate),track],check=True)
    return track

def remux(video,audio,out):
    sp.run(['ffmpeg','-hide_banner','-nostdin','-loglevel','error','-xerror','-n','-i',video,'-i',audio,'-map','0:v:0','-map','1:a:0','-c','copy','-map_metadata','-1','-movflags','+faststart','-movie_timescale','441000',out],check=True)

def align(d):
    t=w.load(d/'时间线.json')
    src=d/t['source'];base=d/t['clean']
    with tempfile.TemporaryDirectory(dir=d,prefix='原声校正-') as tmp:
        work=Path(tmp)
        output=work/'sync.mp4'
        remux(base,slice_sound(src,t,work),output)
        m=w.probe(output)
        w.need(m['frames']==t['round_trip_frames'] and abs(m['audioSeconds']-m['seconds'])<.002,'采样级对齐未通过。')
        os.replace(output,base)
        w.save(d/'原声对齐.json',dict(sampleRate=t['source_info']['rate'],mode='原片连续解码、按帧对应采样拼接，原速、不交叉淡化',clips=len(t['segments'])))
if __name__=='__main__':align(Path.cwd())
