"""Private proxy compiled from the same shot iterator and the final-speed mix."""
from pathlib import Path as P
from contextlib import contextmanager
import json, subprocess as sp, tempfile
import cv2
from cinetic import tempo, review

@contextmanager
def preview(design,folder):
    fps=design['fps']
    if folder.is_symlink():raise ValueError("预演目录不可为链接")
    folder.mkdir(exist_ok=True)
    name=folder/'声画预演.mp4'
    if name.is_symlink() or not P('mix.wav').is_file():
        raise ValueError('预演路径或混音异常')
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        out=P(tmp)/'proxy.mp4'
        args=['ffmpeg','-nostdin','-v','error','-f','rawvideo','-s','360x640' if design.get('ratio')=='9:16' else '640x360','-pix_fmt','rgb24',
              '-r',str(fps),'-i','-','-i','mix.wav','-map','0:v','-map','1:a','-c:v','libx264',
              '-vf','scale=in_range=full:out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
              '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv',
              '-threads','2','-preset','veryfast','-crf','17','-c:a','aac','-b:a','192k',
              '-movflags','+faststart',str(out)]
        with sp.Popen(args,stdin=sp.PIPE) as proc:
            try:
                yield lambda frame:proc.stdin.write(frame.tobytes())
                proc.stdin.close()
                if proc.wait():raise ValueError('声画预演编码失败')
            finally:
                if proc.poll() is None:proc.kill()
        streams=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(out)]))['streams']
        v,a=streams
        issues=review.web_checks(v,a,fps,float(a.get('start_time',0))-float(v.get('start_time',0)))
        headers,errors=review.color_headers(out,v)
        if issues or errors or int(v['nb_frames'])!=design['frames']:
            raise ValueError(f'预演帧数、音画或色彩不符 {issues+errors}')
        stats=tempo.analyze(out,tail=0,window=max(.4,min(1.4,design['frames']/fps/3)))
        stats['headers']=headers
        stats['file']=name.name
        stats['revisit']=[dict(seconds=[r['start'],r['end']],shots=[i+1 for i,s in enumerate(design['shots'])
              if s['start']<=r['last'] and s['stop']>r['first']]) for r in stats['quiet_runs']]
        (folder/'节奏预检.json').write_text(json.dumps(stats,ensure_ascii=False,indent=2))
        out.replace(name)
