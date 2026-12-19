"""Version comparisons: preserve blind observations, reject uncertain matches."""
import numpy as np
from scan import digest, interval, runs

def equal(x,y,keys):
    return all(x.get(k)==y.get(k) for k in keys.split())

def differences(a,b,ai,bi):
    metrics=[]
    for k in range(0,len(ai),72):
        delta=np.abs(a[ai[k:k+72]].astype('i2')-b[bi[k:k+72]])
        y=delta[:,:20736]; c=delta[:,20736:]
        metrics.append(np.stack([y.mean(1),(y>=20).mean(1),c.mean(1),(c>=15).mean(1)],axis=1))
    return np.vstack(metrics)

def highlight(a,b,ats,bts,ai,bi):
    stats=differences(a,b,ai,bi)
    mad,area,uv,tint=stats.T
    mask=(mad>=1.6)|(area>=.004)|(uv>=1.4)|(tint>=.006)
    groups=[]
    for i,j in runs(mask):
        if groups and ats[ai[i]]-ats[ai[groups[-1][1]-1]+1]<.16:
            groups[-1][1]=j
        else: groups.append([i,j])
    changes=[]; flashes=[]
    for i,j in groups:
        n=int(mask[i:j].sum())
        peak=i+int(np.argmax((mad+uv)[i:j]))
        item=dict(**interval(ats[ai[i]],ats[ai[j-1]+1]),b=interval(bts[bi[i]],bts[bi[j-1]+1]),
                  matched_frames=n,peak_time=round(float(ats[ai[peak]]),6),peak_luma_mad=round(float(max(mad[i:j])),4),
                  peak_color_mad=round(float(max(uv[i:j])),4),peak_luma_area_pct=round(100*float(max(area[i:j])),3))
        (changes if n>=3 else flashes).append(item)
    return dict(changes=changes,short=flashes,matched=len(ai),sample_exact=int((stats.max(axis=1)==0).sum()),
                median_luma_mad=round(float(np.median(mad)),5))

def panning(a,b):
    if not equal(a,b,'sample_rate channels start_time hop_sec') or a['channels']!=2:
        return []
    n=min(len(a['dbfs']),len(b['dbfs']))
    x,y=(np.asarray(s['dbfs'][:n]) for s in (a,b))
    l,r=x[:,0]-x[:,1],y[:,0]-y[:,1]
    usable=(x.max(1)>-45)&(y.max(1)>-45)
    usable[-1]=False
    d=np.where(usable,abs(l-r),0.)
    select=[]
    for i in np.argsort(-d):
        if d[i]<.5 or len(select)>=6: break
        if any(abs(i-j)*a['hop_sec']<.55 for j in select): continue
        select.append(int(i))
    return [dict(**interval(i*a['hop_sec'],(i+1)*a['hop_sec']),
                 A_L_minus_R_db=round(float(l[i]),2),B_L_minus_R_db=round(float(r[i]),2)) for i in sorted(select)]

def compare(left,right,anchors=None):
    src,fa,ta=left
    dst,fb,tb=right
    va,vb=src['video'],dst['video']
    aa,ab=src['audio'],dst['audio']
    same_video=equal(va,vb,'payload_sha256 extradata_hash codec_name width height color_range color_space color_transfer color_primaries sample_aspect_ratio side_data_list')
    same_time=equal(va,vb,'timeline_sha256 display_pts_sha256 end_sec')
    sound=[]
    for n,(x,y) in enumerate(zip(aa,ab)):
        same_pcm=equal(x,y,'pcm_f32le_sha256 channels channel_layout sample_rate')
        same_clock=equal(x,y,'timeline_sha256 start_time duration') and src['format'].get('start_time')==dst['format'].get('start_time')
        sound.append(dict(track=n,pcm_equal=same_pcm,timing_equal=same_clock,
                  packets_equal=equal(x,y,'payload_sha256 extradata_hash codec_name'),
                  mix_windows_pcm=panning(x,y) if not same_pcm and same_clock else []))
    result=dict(video_payload_equal=same_video,video_timing_equal=same_time,
                audio_count_equal=len(aa)==len(ab),audio=sound,changes=[],short=[],unaligned=[],blocks=[])
    if same_video and same_time:
        result['alignment']='画面包、配置与时码一致'
        return result
    if va['non_increasing'] or vb['non_increasing']:
        result['alignment']='显示时码异常，停止自动对照'
        result['unaligned']=[dict(A=interval(ta[0],ta[-1]),B=interval(tb[0],tb[-1]))]
        return result
    clock=len(ta)==len(tb) and np.max(np.abs(ta-tb))<.0002
    locked=bool(sound) and all(x['pcm_equal'] and x['timing_equal'] for x in sound) and len(aa)==len(ab)
    if anchors is None:
        if clock and locked: result['alignment']='显示时码及解码声音一致'
        elif clock: result['alignment']='仅同刻对照，未证实语句对应'
        else:
            result['alignment']='时码不齐，需同句或同动作锚点'
            result['unaligned']=[dict(A=interval(ta[0],ta[-1]),B=interval(tb[0],tb[-1]))]
            return result
        blocks=[(ta[0],ta[-1],tb[0],tb[-1])]
    else:
        if not anchors: raise ValueError('锚点为空')
        blocks=anchors
        result['alignment']='按外部确认的对应片段对照'
    prev=[ta[0],tb[0]]
    def gap(a,b):
        if a>prev[0]+.0001 or b>prev[1]+.0001:
            result['unaligned'].append(dict(A=interval(prev[0],a),B=interval(prev[1],b)))
    for a,e,b,f in blocks:
        if not np.isfinite([a,e,b,f]).all() or min(e-a,f-b)<=0 or a<prev[0]-.0001 or b<prev[1]-.0001 or e>ta[-1]+.0001 or f>tb[-1]+.0001:
            raise ValueError('对应片段越界、重叠或顺序错误')
        gap(a,b)
        prev=[e,f]
        ai=np.flatnonzero((ta[:-1]>=a-.00001)&(ta[:-1]<e-.00001))
        bi=np.flatnonzero((tb[:-1]>=b-.00001)&(tb[:-1]<f-.00001))
        if not len(ai) or len(ai)!=len(bi) or abs((e-a)-(f-b))>.001 or np.max(abs(ta[ai]-a-tb[bi]+b))>.001:
            result['unaligned'].append(dict(A=interval(a,e),B=interval(b,f)))
            continue
        block=highlight(fa,fb,ta,tb,ai,bi)
        for change in block.pop('changes'):
            if not locked and anchors is None and change['end']-change['start']>min(3,(e-a)*.5):
                result['unaligned'].append(dict(A=interval(change['start'],change['end']),B=change['b']))
            else: result['changes'].append(change)
        result['short'].extend(block.pop('short'))
        result['blocks'].append(dict(A=interval(a,e),B=interval(b,f),**block))
    gap(ta[-1],tb[-1])
    return result

def assemble(scans,anchors=None):
    report={'schema':'liuliang-review/1','media':[x[0] for x in scans],'anchors':anchors}
    if len(scans)==2: report['compare']=compare(*scans,anchors)
    report['scan_id']=digest(report)
    return report
