"""把一个有序选镜表按可编辑的连续时段交给刘量剪辑技能。所有时长在输出帧上核算。"""
from functools import lru_cache
from pathlib import Path
import math
import runpy

FPS = 30
SKILL = Path(__file__).with_name('rhythm.py')
WEIGHTS = {3:[8,8,23], 4:[26,24,21,85], 5:[32,31,28,23,60]}

def need(ok, msg):
    if not ok:
        raise ValueError(msg)

def sec(v):
    need(type(v) in (float,int) and 0 <= v <= 172800, '时间须为有效秒数')
    return v

@lru_cache(maxsize=8)
def planner(version):
    return runpy.run_path(str(SKILL))['plan']

def shot(s, i):
    need(type(s) is dict and type(s.get('source')) is str and s['source'].strip(), '镜头缺少来源编号')
    a,b = sec(s.get('start')),sec(s.get('end'))
    n = math.floor((b-a)*FPS+1e-6)
    need(n >= 9, f'第 {i+1} 镜不足 0.3 秒，请扩大范围')
    label = s.get('label') or f'镜头 {i+1}'
    need(isinstance(label,str) and type(s.get('locked',False)) is bool, '镜头标注格式无效')
    # The output clock starts on the first available timestamp, including sub-frame source times.
    x = y = n//2
    if 'keep' in s:
        k=s['keep']
        need(type(k) is list and len(k)==2 and a<=sec(k[0])<sec(k[1])<=b, f'第 {i+1} 镜必留段超出素材')
        x=math.floor((k[0]-a)*FPS+1e-6)
        y=math.ceil((k[1]-a)*FPS-1e-6)
        if y>n:
            a=b-n/FPS
            x=math.floor((k[0]-a)*FPS+1e-6)
            y=n
            need(x>=0, f'第 {i+1} 镜的必留段无法整帧保全，请保留原剪')
    m=min(n,max(12,y-x))
    left=max(0,min(n-m,(x+y-m)//2))
    return dict(source=s['source'],label=label,window=[0,n],keep=[left,left+m]),a

def partition(n,style):
    if n<3:
        return [1]*n
    # Partition without throwing away the last one or two shots.
    size = {'auto':4,'pair':3,'build':5}[style]
    groups=max(math.ceil(n/5),min(n//3,round(n/size)))
    base,extra=divmod(n,groups)
    sizes=[base]*(groups-extra)+[base+1]*extra
    if style=='auto' and len(sizes)>=2 and sizes.count(4)>=2:
        sizes.remove(4);sizes.remove(4)
        sizes=[3]+sizes+[5]
    return sizes

def sections(shots,style):
    i=0
    while i<len(shots):
        end=i
        while end<len(shots) and not shots[end].get('locked'): end+=1
        for size in partition(end-i,style):
            yield i,size
            i+=size
        if end<len(shots):
            yield end,1
            i+=1

def arrange(o):
    shots=o.get('shots')
    style=o.get('style','auto')
    need(style in ('auto','pair','build'), '未识别的排片节奏')
    need(type(shots) is list and 3<=len(shots)<=60,'请选择 3 至 60 镜，至少需要两个铺垫和一个收尾。')
    prepared=[shot(s,i) for i,s in enumerate(shots)]
    fixed=o.get('groupFrames',{})
    need(type(fixed) is dict,'分组时长无效')
    groups=[]
    for i,n in sections(shots,style):
        rows=[r for r,a in prepared[i:i+n]]
        low=[r['keep'][1]-r['keep'][0] for r in rows]
        high=[r['window'][1] for r in rows]
        if n==1:
            duration=(shots[i]['end']-shots[i]['start'])*FPS
            need(abs(round(duration)-duration)<1e-5,f'第 {i+1} 镜需完整保留，无法对齐输出帧。请沿用原剪。')
            lo=hi=ideal=round(duration)
        else:
            last=max(low[-1],max(low[:-1])+1)
            need(last<=high[-1],f'第 {i+n} 镜过短，无法完整保留铺垫并让收尾更长。请扩大收尾范围。')
            lo=sum(low[:-1])+last
            hi=high[-1]+sum(min(x,high[-1]-1) for x in high[:-1])
            ideal={3:117,4:143,5:174}[n]
            if i in fixed:
                need(type(fixed[i]) is int and lo<=fixed[i]<=hi,'连续原声与可用镜长不符，请调整原声范围。')
                lo=hi=ideal=fixed[i]
        groups.append((i,n,rows,lo,hi,ideal))
    need(any(g[1]>=3 for g in groups),'锁定段之外没有三个连续可调镜头，请保留原剪。')
    need(set(fixed)<=set(g[0] for g in groups if g[1]>=3),'原声设置与当前分组不一致，请重新选择。')
    lo,hi=sum(g[3] for g in groups),sum(g[4] for g in groups)
    total=math.floor(sec(o['seconds'])*FPS+.5) if o.get('seconds') is not None else sum(min(g[4],max(g[3],g[5])) for g in groups)
    need(lo<=total<=hi,f'本次可排 {lo/FPS:.2f} 至 {hi/FPS:.2f} 秒，目标 {total/FPS:.2f} 秒。请调整选段或时长，保留原声和动作。')
    try:
        plan=planner(SKILL.stat().st_mtime_ns)
    except (OSError,KeyError,SyntaxError):
        raise ValueError('组接技能暂不可用，请保留原剪。') from None
    result=[];warnings=[];names=[]
    cursor=0
    # Reserve all fixed groups before sharing the remaining time between free groups.
    free=total-sum(g[3] for g in groups if g[3]==g[4])
    mass=sum(g[5] for g in groups if g[3]!=g[4])
    for group,(i,n,rows,mn,mx,ideal) in enumerate(groups,1):
        lo-=mn;hi-=mx
        length=mn
        if mn!=mx:
            length=max(mn,total-cursor-hi,min(mx,total-cursor-lo,round(free*ideal/mass)))
            free-=length;mass-=ideal
        if n==1:
            result.append(dict(index=i,start=shots[i]['start'],end=shots[i]['end'],frames=length,
                               group=group,role='保留',timeline=[cursor,cursor+length]))
            names.append('保留原段')
        else:
            weights=WEIGHTS[n] if style!='pair' else [8]*(n-1)+[23]
            # Use unique per-window identities here. Check actual absolute source overlap below.
            data=dict(fps=FPS,timeline=[cursor,cursor+length],weights=weights,
                      shots=[dict(r,source=str(i+k)) for k,r in enumerate(rows)])
            computed=plan(data)
            names.append({3:'两短一长',4:'三短一长',5:'四短一长'}[n])
            warnings.extend(computed['warnings'])
            for j,c in enumerate(computed['cuts']):
                idx=i+j
                start,end=[round(prepared[idx][1]+f/FPS,9) for f in c['source_frames']]
                result.append(dict(index=idx,start=start,end=end,frames=c['frames'],timeline=c['timeline'],
                                   group=group,role='收尾' if j==n-1 else '铺垫'))
        cursor+=length
    for j,c in enumerate(result):
        for k,r in enumerate(result[:j]):
            need(shots[k]['source']!=shots[j]['source'] or min(c['end'],r['end'])<=max(c['start'],r['start'])+1e-6,
                 f'第 {j+1} 镜与第 {k+1} 镜重复使用原画面，请更换选段。')
    summary=' → '.join(names)+f' · {len(result)} 镜 · {total/FPS:g} 秒'
    return dict(fps=FPS,frames=total,clips=result,summary=summary,warnings=warnings,style=style)
