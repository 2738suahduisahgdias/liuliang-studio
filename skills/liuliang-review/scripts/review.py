"""Scan a local export or a pair. Present independent notes without rewriting evidence."""
import argparse, json, os, tempfile, sys, subprocess
from pathlib import Path
from urllib.parse import quote
import numpy as np
from scan import analyze, digest, interval, runs
from compare import assemble

def read(p):
    return json.loads(p.read_text(encoding='utf-8-sig'))

def write(path,data):
    with path.open('x',encoding='utf-8') as f:
        f.write(data)

def save(path,value):
    write(path,json.dumps(value,ensure_ascii=False,indent=1,allow_nan=False)+'\n')

def check_evidence(r):
    if digest({k:v for k,v in r.items() if k!='scan_id'})!=r.get('scan_id'):
        raise ValueError('初检记录已变化，请另存复核意见')
    for m in r['media']:
        stat=Path(m['file']).stat()
        if str(stat.st_mtime_ns)!=m['mtime_ns'] or stat.st_size!=m['size']:
            raise ValueError('原片已变化，旧结论失效，请重新检查 '+m['file'])

def row(t,title,detail,tag='有待确认'):
    return dict(start=t['start'],end=t['end'],b=t.get('b'),title=title,detail=detail,tag=tag)

def one_sided(r):
    """Detect channel dropouts on each version, irrespective of total length."""
    media=r['media'];out=[]
    for n,m in enumerate(media):
        for k,a in enumerate(m['audio']):
            if a['channels']!=2: continue
            levels=np.asarray(a['dbfs'])
            hop=a['hop_sec']
            origin=float(a.get('start_time',0))-float(m['format'].get('start_time',0))
            for channel in (0,1):
                for i,j in runs((levels[:,channel]<-65)&(levels[:,1-channel]>-40)):
                    if (j-i)*hop<.199: continue
                    start=max(0,i*hop+origin)
                    end=min(m['video']['end_sec'],origin+min(j*hop,a['samples']/int(a['sample_rate'])))
                    if end-start<.199: continue
                    title='AB'[n]+' · 音轨 '+str(k+1)+' 的'+'左右'[channel]+'声道近静音'
                    t=interval(start,end)
                    detail='该侧低于 −65 dBFS，另一侧高于 −40 dBFS。需区分声像设计和意外断音。'
                    if len(media)==2:
                        other=1-n
                        mapped=None
                        for block in r['compare']['blocks']:
                            x=block['AB'[n]]; y=block['AB'[other]]
                            if x['start']<=start and x['end']>=end:
                                offset=y['start']-x['start']
                                mapped=interval(start+offset,end+offset)
                                break
                        if mapped is None:
                            lim=media[other]['video']['end_sec']
                            mapped=interval(min(start,lim),min(end,lim))
                            if not r['compare']['video_timing_equal']:
                                detail+=' 未确定对应锚点，另一版仅供同刻参考。'
                        t=dict(**(mapped if n else t),b=t if n else mapped)
                    out.append(row(t,title,detail))
    return out

def auto(r):
    media=r['media']; items=one_sided(r); c=r.get('compare')
    lim=min(m['video']['end_sec'] for m in media)
    intro=dict(start=0,end=min(5,lim))
    if c:
        for t in c['changes']:
            items.append(row(t,'画面差异','共 %d 帧达到阈值，回放前后接缝核对。'%t['matched_frames']))
        for t in c['short']:
            items.append(row(t,'短时变化','仅一两帧达到阈值，单列待查。'))
        for u in c['unaligned']:
            items.append(row(dict(**u['A'],b=u['B']),'未对齐','先核对同一句话或同一动作。此处不判断误改。'))
        for a in c['audio']:
            if a['pcm_equal'] and a['timing_equal']: continue
            if a['track']==0 and a['mix_windows_pcm'] and all(abs(float(m['audio'][0].get('start_time',0))-float(m['format'].get('start_time',0)))<.001 for m in media):
                for t in a['mix_windows_pcm']:
                    if t['start']>=lim: continue
                    items.append(row(dict(t,end=min(t['end'],lim)),'左右声道变化','左减右的电平差从 %.2f 变为 %.2f dB。只定位混音。'%(t['A_L_minus_R_db'],t['B_L_minus_R_db'])))
            else:
                items.append(row(intro,'音轨 %s 有差异'%(a['track']+1),'从起点试听，非变化边界。多轨请另用 FFmpeg 指定该轨。'))
        if not c['audio_count_equal']:
            items.append(row(intro,'音轨数量不同','请确认需要保留的轨道。','疑似误改'))
    else:
        for t in media[0]['video']['holds']:
            items.append(row(t,'近静止 %.2f 秒'%(t['end']-t['start']),'亮度变化小，请核对定格、字幕及声音。'))
    if not items:
        items.append(row(intro,'起点抽看','未定位到需单列的区间。不能据此判断全片已通过。'))
    return {'title':Path(media[-1]['file']).stem,'items':sorted(items,key=lambda v:v['start']),
            'summary':c['alignment'] if c else '单片检查','coverage':'程序已解码，尚未做独立看听。','opinion':'未对照修改要求。'}

def case(r,note,path,src):
    check_evidence(r)
    if note is not None and note.get('scan_id')!=r['scan_id']: raise ValueError('复核意见与初检版本不符')
    d=auto(r)
    if note: d.update(note)
    if not d['items']: raise ValueError('没有回放区间')
    media=r['media']
    for item in d['items']:
        for i,m in enumerate(media):
            t=(item.get('b') or item) if i else item
            if not 0<=t['start']<=t['end']<=m['video']['end_sec']+.005: raise ValueError('时间范围越界 '+str(t))
    def rel(p): return quote(os.path.relpath(p,path.parent),safe='/')
    d['evidence']=rel(src)
    d['films']=[]
    for m in media:
        v=m['video']
        d['films'].append(dict(src=rel(m['file']),name=Path(m['file']).name,end=v['end_sec'],frames=v['frames'],
            size=f"{v['width']} × {v['height']}",fps=v['avg_frame_rate'],variable=v['variable_steps'],invalid=v['non_increasing'],
            tracks=len(m['audio']),other=m['other_video_count'],holds=len(v['holds'])))
    d['compare']=r.get('compare')
    return d

def render(sources,out,notes=None):
    ns=read(notes) if notes else [None]*len(sources)
    if not isinstance(ns,list) or len(ns)!=len(sources): raise ValueError('每组初检对应一项意见')
    data=[case(read(s),n,out,s) for s,n in zip(sources,ns)]
    payload=json.dumps(data,ensure_ascii=False,allow_nan=False).replace('<','\\u003c')
    template=(Path(__file__).resolve().parents[1]/'assets/report.html').read_text(encoding='utf-8')
    write(out,template.replace('/*REPORT_DATA*/',payload))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest='cmd',required=True)
    scan=sub.add_parser('scan',help='一条原片，或按 A 旧 B 新的顺序提供两条文件')
    scan.add_argument('movies',type=Path,nargs='+')
    scan.add_argument('--out',type=Path,required=True,help='新建的输出目录')
    scan.add_argument('--anchors',type=Path,help='已核实的同句时间段 JSON')
    report=sub.add_parser('report',help='初检后叠加独立意见，不再解码')
    report.add_argument('sources',type=Path,nargs='+')
    report.add_argument('--notes',type=Path)
    report.add_argument('--out',type=Path,required=True,help='新的 HTML 文件')
    a=p.parse_args()
    if a.cmd=='report':
        import sys as _sys
        from pathlib import Path as _Path
        _sys.path.insert(0,str(_Path(__file__).resolve().parent))
        from ll_av_gate import require_output
        for source in a.sources:
            r=read(source)
            check_evidence(r)
            if not r['media']:raise ValueError('缺少待核对媒体')
            for idx,media in enumerate(r['media']):
                f=Path(media['file'])
                if f.stat().st_size!=media['size'] or str(f.stat().st_mtime_ns)!=media['mtime_ns']:
                    raise ValueError('初检后文件已更改')
                if len(r['media'])==1 or idx==len(r['media'])-1:
                    require_output(f,stage='final')
        render(a.sources,a.out,a.notes)
        print(a.out.resolve());return
    if len(a.movies)>2 or a.anchors and len(a.movies)!=2: p.error('请输入一条片，或 A、B 两条片')
    a.out.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory(prefix='liuliang-review-') as workspace:
        scans=[]
        for i,movie in enumerate(a.movies):
            d=Path(workspace)/str(i);d.mkdir()
            print('正在解码',movie,flush=True)
            scans.append(analyze(movie,d))
        r=assemble(scans,read(a.anchors) if a.anchors else None)
    s=a.out/'初检.json'
    save(s,r)
    save(a.out/'复核模板.json',[dict(scan_id=r['scan_id'],**auto(r))])
    render([s],a.out/'审片单.html')
    print(s.resolve(),r['scan_id'])
if __name__=='__main__':
    try: main()
    except (ValueError,KeyError,OSError,TypeError,IndexError,subprocess.CalledProcessError) as e:
        sys.exit('审片未完成，'+str(e))
