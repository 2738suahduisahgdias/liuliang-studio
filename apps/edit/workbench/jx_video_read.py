"""从成片时间轴反查实际选段和连续原声。身份和剪点只来自本机任务单。"""
import edit_av as vr

def edges(plan):
    return [c['timeline'][0]/30 for c in plan['clips'][1:]]

def issues(report,plan):
    frames=[(c['timeline'][0]/30,c['timeline'][1]/30) for c in plan['clips']]
    out=[]
    for x in report['issues']:
        a,b=x['start'],x['end']
        overlaps=[max(0,min(b,t)-max(a,s)) for s,t in frames]
        best=max(range(len(frames)),key=overlaps.__getitem__)
        kind=x['kind']
        hits=[best]
        if kind=='transition' and len(frames)>1:
            hits=[min(range(1,len(frames)),key=lambda i:abs(frames[i][0]-(a+b)/2))]
        elif kind in ('sound','rumble','speech'):
            hits=[i for i,o in enumerate(overlaps) if o>min(.15,(b-a)*.25)] or hits
        addressed=set()
        for i in hits:
            group=next((g for g in plan.get('audio',[]) if g['first']<=i<g['first']+g['count']),None)
            j=group['source'] if group and kind in ('sound','rumble','speech') else i
            if j in addressed:continue
            addressed.add(j)
            problem=dict(index=j,kind=kind,reason=f"Video Read · {a:.2f}–{b:.2f} 秒 · "+x['reason'],
                         start=a,end=b,transition=kind=='transition' and j>0)
            if group and kind in ('sound','rumble','speech'):
                base=frames[group['first']][0]
                end=frames[group['first']+group['count']-1][1]
                problem['soundRange']=[round(group['start']+max(0,a-base),5),round(group['start']+min(b,end)-base,5)]
            out.append(problem)
    return out

def attach(result,report,plan):
    result['videoRead']=report
    result['issues'].extend(issues(report,plan))
    result['passed']=not result['issues'] and report['status']=='passed'
    if not result['issues']:vr.require(report)

def problems(track,start,end):
    return [x for x in track.get('videoRead',{}).get('issues',[]) if x['end']>start and x['start']<end]

def exclude_sound(plan,rows,bans):
    problems=[]
    for g in plan.get('audio',[]):
        j=g['source'];left=g['start']
        right=left+sum(c['frames'] for c in plan['clips'][g['first']:g['first']+g['count']])/30
        if any(left<b and right>a for a,b in bans.get(rows[j]['id'],())):
            problems.append(dict(index=j,reason='新的连续原声仍覆盖已退回的声音区间，重新选镜。'))
    return problems
