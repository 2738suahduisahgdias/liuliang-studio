#!/usr/bin/env python3
"""Single-source, integer CFR dialogue cuts. Zero-based frame intervals [start, end)."""
import argparse
import csv
import hashlib
import json
import os
import re
import subprocess as sp
import sys
from fractions import Fraction
from pathlib import Path

FIELDS = ['段落','净剪入','净剪出','原片入','原片出']
LOCK = ['speech','duration','background','adjacent']


def check(condition, msg):
    if not condition:
        raise ValueError(msg)


def stamp(n, fps):
    ms = round(n * 1000 / fps)
    return f'{ms//60000:02}:{ms//1000%60:02}.{ms%1000:03}'


def frame(t, fps, strict=False):
    if re.fullmatch(r'f[0-9]+',t):
        return int(t[1:])
    check(re.fullmatch(r'[0-9]+:[0-5][0-9][.][0-9]{3}',t), f'需要 MM:SS.mmm 或 f帧号，收到 {t}')
    m,s = t.split(':')
    ms = int(m)*60000 + int(s.replace('.',''))
    i = round(ms*fps/1000) if strict else ms*fps//1000
    if not strict and abs(ms*fps-(i+1)*1000)<=fps/2:
        i += 1
    check(not strict or abs(ms*fps-i*1000)<=fps/2, f'{t} 不在帧边界')
    return i


def media(path, fps):
    check(path.is_file(), f'缺文件 {path}')
    cmd=['ffprobe','-v','error','-of','json']
    streams=json.loads(sp.check_output([*cmd,'-show_streams',str(path)]))['streams']
    v,a = [[x for x in streams if x['codec_type']==k] for k in ('video','audio')]
    check(len(v)==len(a)==1,f'{path} 需指定唯一画面和原声轨')
    v,a = v[0],a[0]
    check(Fraction(v['avg_frame_rate'])==fps and all(float(x['start_time'])==0 for x in (v,a)),
          f'{path} 帧率或起点不符，核查 PTS')
    check(not any(s.get('rotation') for s in v.get('side_data_list',[])),f'{path} 有旋转标记，先核对显示方向')
    packets=json.loads(sp.check_output([*cmd,'-select_streams','v:0','-show_entries','packet=pts,duration',str(path)]))['packets']
    step=1/(Fraction(v['time_base'])*fps)
    check(all(abs(k*step-t)<=Fraction(1,2) for k,t in enumerate(sorted(p['pts'] for p in packets)))
          and all(abs(p['duration']-step)<1 for p in packets),f'{path} 非等间隔 PTS，需逐帧映射')
    return dict(frames=len(packets),width=v['width'],height=v['height'],
                rate=int(a['sample_rate']),channels=a['channels'],audio_seconds=float(a['duration']))


def row(i,a,b,c,d,fps):
    return dict(id=i,start_frame=a,end_frame=b,source_start=c,source_end=d,
                clean_tc=[stamp(n,fps) for n in (a,b)],source_tc=[stamp(n,fps) for n in (c,d)])


def read_edl(file, fps, source):
    out=[]
    with file.open(encoding='utf-8-sig',newline='') as f:
        reader=csv.DictReader(f)
        check(reader.fieldnames and set(FIELDS)<=set(reader.fieldnames),f'表头应含 {FIELDS}')
        for i,x in enumerate(reader,1):
            check(None not in x and x['段落']==str(i),f'序号不连续或多余列，预期第 {i} 段')
            a,b,c,d=[frame(x[k],fps,True) for k in FIELDS[1:]]
            check(a==(out[-1]['end_frame'] if out else 0),f'第 {i} 段净剪有空隙或重叠')
            check(0 < b-a == d-c and d<=source['frames'],f'第 {i} 段长度或原片边界错误')
            check(d/fps<=source['audio_seconds']+1/source['rate'],f'第 {i} 段超出原声')
            out.append(row(i,a,b,c,d,fps))
            metadata={k:v for k,v in x.items() if k not in FIELDS and v}
            if metadata:
                out[-1]['editorial']=metadata
    check(out,'空时间表')
    return out


def lookup(rows, start, end, fps, reverse=False):
    out=[]
    for x in rows:
        a,b,c,d=[x[k] for k in ('start_frame','end_frame','source_start','source_end')]
        lo,hi=(c,d) if reverse else (a,b)
        l,r=max(lo,start),min(hi,end)
        if l<r:
            out.append(row(x['id'],a+l-lo,a+r-lo,c+l-lo,c+r-lo,fps))
    return out


def dump(obj,path=None):
    s=json.dumps(obj,ensure_ascii=False,indent=2)+'\n'
    if path:
        with path.open('x',encoding='utf-8') as f:
            f.write(s)
    else:
        print(s,end='')


def sha(path):
    h=hashlib.sha256()
    with open(path,'rb') as f:
        for data in iter(lambda:f.read(1048576),b''):
            h.update(data)
    return h.hexdigest()


def export(args,out,n,fps,source):
    check(not out.exists(),f'拒绝覆盖 {out}')
    sp.run(['ffmpeg','-nostdin','-v','error','-xerror','-n',*args,'-c:v','libx264','-pix_fmt','yuv420p',
            '-crf','14','-preset','veryfast','-threads','4','-c:a','aac','-b:a','256k',
            '-movflags','+faststart',str(out)],check=True)
    got=media(out,fps)
    check(got['frames']==n and all(got[k]==source[k] for k in ('width','height','rate','channels'))
          and abs(got['audio_seconds']-n/fps)<0.002,'导出声画规格不符')
    return got


def render(src,rows,path,fps,source):
    # A single video split across many widely separated cuts can buffer a full movie.
    args=[]
    graph=[]
    for j,x in enumerate(rows):
        a,d=x['source_start'],x['source_end']
        n=d-a
        samples=round(x['end_frame']*source['rate']/fps)-round(x['start_frame']*source['rate']/fps)
        args+=['-ss',f'{a/fps:.9f}','-t',f'{(n+1)/fps:.9f}','-threads','1','-i',str(src)]
        graph.extend([f'[{j}:v]trim=end_frame={n},setpts=PTS-STARTPTS[v{j}]',
                      f'[{j}:a]atrim=end_sample={samples},asetpts=PTS-STARTPTS[a{j}]'])
    for kind in ('v','a'):
        inputs=''.join(f'[{kind}{i}]' for i in range(len(rows)))
        graph.append(f'{inputs}concat=n={len(rows)}:v={int(kind=="v")}:a={int(kind=="a")}[{kind}]')
    args+=['-filter_complex',';'.join(graph),'-map','[v]','-map','[a]','-r',str(fps)]
    return export(args,path,rows[-1]['end_frame'],fps,source)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest='cmd',required=True)
    for k in ('index','render'):
        q=sub.add_parser(k)
        q.add_argument('csv',type=Path)
        q.add_argument('source',type=Path)
        q.add_argument('clean',type=Path,help='index 读取已有净剪，render 按整份表另存新文件')
        q.add_argument('--fps',type=int,required=True)
        q.add_argument('--out',required=True,type=Path)
    q=sub.add_parser('find')
    q.add_argument('timeline',type=Path)
    q.add_argument('side',choices=['clean','source'])
    q.add_argument('point',help='f帧号 或 MM:SS.mmm')
    q=sub.add_parser('shot')
    q.add_argument('timeline',type=Path)
    q.add_argument('id')
    q.add_argument('start')
    q.add_argument('end')
    q.add_argument('--context',type=int,default=0)
    q.add_argument('--dir',type=Path,required=True)
    q.add_argument('--notes',type=Path)
    z=p.parse_args()
    if z.cmd in ('index','render'):
        fps=z.fps
        check(0<fps<=240,'仅支持整帧率 1–240 fps')
        check(not z.out.exists() and z.clean.absolute()!=z.out.absolute(),'换一个新的时间线文件名')
        src=media(z.source,fps)
        rows=read_edl(z.csv,fps,src)
        cut=(media(z.clean,fps) if z.cmd=='index' else render(z.source,rows,z.clean,fps,src))
        count=rows[-1]['end_frame']
        check(cut['frames']==count and abs(cut['audio_seconds']-count/fps)<.002,'净剪时长不符')
        for x in rows:
            for f in range(x['start_frame'],x['end_frame']):
                orig=x['source_start']+f-x['start_frame']
                # Track the original segment id even when a take appears twice.
                check(any(i['id']==x['id'] and i['start_frame']==f for i in lookup(rows,orig,orig+1,fps,True)),
                      f'反查失败 {f}')
        rel=lambda x:os.path.relpath(x,z.out.parent)
        dump(dict(schema='liuliang.dialogue.v1',fps=fps,source=rel(z.source),clean=rel(z.clean),
                  csv=rel(z.csv),csv_sha256=sha(z.csv),source_info=src,clean_info=cut,
                  round_trip_frames=count,segments=rows),z.out)
        print(f'{len(rows)} 段，{count} 帧往返定位')
        if z.cmd=='render':
            import sys as _sys
            _sys.path.insert(0,str(Path(__file__).resolve().parent))
            from ll_av_gate import require_output
            require_output(z.clean,cuts=[q['start_frame']/fps for q in rows[1:]])
        return
    m=json.loads(z.timeline.read_text(encoding='utf-8'))
    root=z.timeline.parent
    check(m['schema']=='liuliang.dialogue.v1' and sha(root/m['csv'])==m['csv_sha256'],'剪辑表已变更或版本不符，请重新索引')
    fps,rows=m['fps'],m['segments']
    if z.cmd=='find':
        i=frame(z.point,fps)
        check(i<m[z.side+'_info']['frames'],'超出文件范围')
        matches=lookup(rows,i,i+1,fps,z.side=='source')
        dump(dict(matches=matches,status='已定位' if matches else '该原片帧未采用'))
        return
    a,b=frame(z.start,fps,True),frame(z.end,fps,True)
    left,right=a-z.context,b+z.context
    check(z.context>=0 and 0<=left<=a<b<=right<=m['clean_info']['frames'],'授权区间或回看余量越界')
    z.dir.mkdir(exist_ok=True,parents=True)
    dest=z.dir/'交接.json'
    check(not dest.exists(),'已有交接，请另存版本')
    clean=root/m['clean']
    check(media(clean,fps)==m['clean_info'],'净剪规格已变更')
    notes=json.loads(z.notes.read_text(encoding='utf-8')) if z.notes else {}
    base=z.dir/'基准.mp4'
    info=export(['-ss',f'{left/fps:.9f}','-i',str(clean),'-t',f'{(right-left)/fps:.9f}',
                 '-map','0:v:0','-map','0:a:0'],base,right-left,fps,m['clean_info'])
    dump(dict(schema='liuliang.shot.v1',shot_id=z.id,fps=fps,width=info['width'],height=info['height'],
              start_frame=a,end_frame=b,context_frames=z.context,base=base.name,base_sha256=sha(base),
              locked=LOCK,editable=['overlay'],timeline=os.path.relpath(z.timeline,z.dir),
              timeline_sha256=sha(z.timeline),base_frames=right-left,base_start_frame=left,
              segments=lookup(rows,a,b,fps),review_segments=lookup(rows,left,right,fps),
              owner='liuliang-koubo-edit',return_layer='仅交透明叠加及工程，无音轨',notes=notes),dest)


if __name__=='__main__':
    try:
        main()
    except (ValueError,TypeError,KeyError,OSError,sp.CalledProcessError) as exc:
        sys.exit('未完成，检查输入与原片时码。'+str(exc))
