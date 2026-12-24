"""把校对字幕反查到原片。重做时尽可能锁住原有剪点及字幕。"""
from workflow import load,need
import re

def captions(d,fps):
    return [dict(start=r['first']/fps,end=r['last']/fps,text=''.join(r['lines']),key=r.get('key',''))
            for r in load(d/'字幕入点.json')]

def index(cuts,rows,fps):
    out=[];cursor=0
    for lo,hi in cuts:
        start=round(lo*fps);stop=round(hi*fps);tail=cursor+stop-start
        for r in rows:
            l=max(cursor,round(r['start']*fps));h=min(tail,round(r['end']*fps))
            if h<=l:continue
            out.append(dict(start=round((l+start-cursor)/fps,6),end=round((h+start-cursor)/fps,6),text=r['text']))
        cursor=tail
    return out

def extra_ranges(old,new):
    if old==new:return []
    if old and not new.startswith(old+'\n'):return None
    out=[]
    for line in new[len(old):].strip().splitlines():
        m=re.fullmatch(r'(\d{1,4}):([0-5]\d(?:\.\d{1,3})?)\s*[–—~-]\s*(\d{1,4}):([0-5]\d(?:\.\d{1,3})?)',line.strip())
        if not m:return None
        out.append((int(m[1])*60+float(m[2]),int(m[3])*60+float(m[4])))
    return out or None

def subtract(a,b,existing):
    for u,v in sorted(existing):
        if b<=u:break
        if v<=a:continue
        if a<u:yield a,u
        a=max(a,v)
        if a>=b:return
    if b>a:yield a,b

def inherit(d,m,opt,analysis,speech):
    if not d or opt['fresh'] or not all((d/k).is_file() for k in ('选句.json','字幕入点.json','原片识别.json')):return None
    prev=load(d/'参数.json')['options']
    if (opt['ai'] and not prev.get('ai')) or any(prev.get(k)!=opt[k] for k in ('brief','target','style','pace')):return None
    spans=extra_ranges(prev['protect'],opt['protect'])
    if spans is None:return None
    need(load(d/'原片识别.json')['sha256']==analysis['sha256'],'上一版原片已变化，请重新选择原片。')
    plan=load(d/'选句.json');fps=m['fps'];rows=captions(d,fps)
    plan.pop('meter',None);plan.pop('semanticSummary',None)
    plan['mode']='沿用上一版剪点和字幕'
    if not spans:return plan,rows
    end=min(m['frames'],m['audioFrames'])
    cuts=[(round(i*fps),round(z*fps)) for i,z in plan['cuts']]
    # Insert missing frames after the nearest earlier source passage. Never resort the edit.
    extra=[];minimum=max(2,round(.05*fps+.49))
    def seconds(a,b):return (round(a/fps,6),round(b/fps,6))
    for x,y in spans:
        lo,hi=round(x*fps),round(y*fps)
        need(0<=lo<hi<=end+1,'补回范围不在原片内。')
        hi=min(end,hi)
        for a,b in list(subtract(lo,hi,cuts)):
            earlier=[(z,i) for i,(_,z) in enumerate(cuts) if z<=a]
            pos=max(earlier)[1]+1 if earlier else 0
            if b-a<minimum:
                need((pos and cuts[pos-1][1]==a) or (pos<len(cuts) and cuts[pos][0]==b),'补回片段过短，请适当扩大范围。')
            at=sum(z-u for u,z in cuts[:pos]);delta=b-a
            for row in rows:
                i,z=round(row['start']*fps),round(row['end']*fps)
                if i>=at:row.update(start=(i+delta)/fps,end=(z+delta)/fps)
                elif z>at:row['end']=at/fps
            for c in speech(analysis,[seconds(a,b)],fps):
                c.update(start=(at+round(c['start']*fps))/fps,end=(at+round(c['end']*fps))/fps)
                rows.append(c)
            if pos and cuts[pos-1][1]==a:cuts[pos-1]=(cuts[pos-1][0],b)
            elif pos<len(cuts) and cuts[pos][0]==b:cuts[pos]=(a,cuts[pos][1])
            else:cuts.insert(pos,(a,b))
            extra.append((a,b))
        start,stop=seconds(lo,hi)
        plan['protected'].append(dict(start=start,end=stop,reason='指定保留的原片时段'))
        plan['decisions'].append(dict(start=start,end=stop,action='keep',reason='本版指定保留'))
    changes=[]
    for z in plan['decisions']:
        if z['action']!='remove':changes.append(z);continue
        for i,j in subtract(round(z['start']*fps),round(z['end']*fps),extra):
            a,b=seconds(i,j);changes.append(dict(z,start=a,end=b))
    plan.update(mode='上一版剪点 · 仅补回指定原声',cuts=[list(seconds(*t)) for t in cuts],
                duration=sum(z-a for a,z in cuts)/fps,decisions=sorted(changes,key=lambda r:r['start']))
    if extra:
        plan['warnings'].append('已保留原有录次与顺序。新增部分采用自动转写，请回听新增剪口。')
    rows.sort(key=lambda c:c['start'])
    return plan,rows
