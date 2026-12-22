"""Direction and verification shared by the real-recording, portrait and foldable branches."""
from pathlib import Path as P
import importlib.util
from studio import ROOT,need,sha,read
from creation import put
from film_v3 import takes
def check_source(cfg,records):
    takes.bindings(cfg)
    r=cfg.get('ratio','16:9')
    need(r in ('9:16','16:9'),'画幅错误')
    need(float(cfg.get('tail',0))>=0 and float(cfg.get('tail',0))<=5,'片尾留白须在五秒以内')
    if cfg.get('scene3D'):
        need(cfg['scene3D']['kind']=='foldable' and len(cfg.get('shotDesigns',[]))>=2,'折叠机需多镜三维轨迹')
        need(len(cfg['video'])==1,'内外屏须为同一条连续原片')
        need(cfg.get('voiceOrigin') in ('recording','synthesized','external','none',None),'请注明声音性质')

def prepare_shot(s,opt,cfg,records,pool):
    tall=cfg.get('ratio')=='9:16'
    scene=cfg.get('scene3D')
    if not (tall or scene):return
    v=next(v['video'] for v in records if v['file']==s['clip']['file'] and v['role']=='video')
    w,h=v['width'],v['height']
    need(min(w,h)>=720,'需高清实拍原件')
    s['textureSize']=[w,h]
    if scene:
        from film_v3.scene3d import spline
        path=opt['camera']
        spline(path)
        need(opt['action'] and opt['space'] and opt['purpose'] and opt['cameraFX'],'缺少三维分镜依据')
        template=pool.template(opt['cameraFX'],s,s['stop']-s['start'],cfg.get('fps',30))
        pool.rows[-1].update(use='在册运动曲线驱动三维机位，原片实时映射，模板亮度用于棚拍光场')
        s.update(mode='3D',scene=dict(keys=path,view=scene['sourceView'],tap=scene['tap'],
                 cy=opt['cy'],template=template),action=opt['action'],space=opt['space'],
                 composition='双叶机身、铰链、相机组件、内屏取景与外屏镜像，分别投影和深度遮挡')
        s['sources'].append(template['asset'])
    else:
        u=min(w//9,h//16)
        cx,cy=opt.get('focus',[.5,.5])
        need(u>=120 and 0<=cx<=1 and 0<=cy<=1,'竖版需要足够的裁切分辨率与有效主体坐标')
        s['crop']=[max(0,min(w-u*9,round(w*cx-u*4.5))),max(0,min(h-u*16,round(h*cy-u*8))),9*u,16*u]
        need(not s.get('transition'),'实拍竖版独立裁切请使用原切点')
        s['composition']='原件按主体坐标独立取 9:16 区域，使用原生竖版文字空间'
    if s['design']['text']:
        s['design']['em']=opt.get('em',.039 if tall else .060)
        if s['design']['mode'] in ('track','sweep','converge','sheen','lead'):
            s['design']['inkRGB']=opt.get('inkRGB',[27,43,78] if scene else [255,255,255])

def validate(d):
    shots=d['shots']
    if d.get('scene3D'):
        need(len(set(s['scene']['template']['sha256'] for s in shots))==len(shots),'三维运镜模板重复')
        need(max(x[1] for s in shots for x in s['scene']['keys'])-min(x[1] for s in shots for x in s['scene']['keys'])>60,'铰链未真实开合')
        need(all(s['scene']['keys'][0]!=s['scene']['keys'][-1] and len(set(tuple(k[1:]) for k in s['scene']['keys']))>1 for s in shots),'三维镜头缺少运动')
        need(0<d['scene3D']['tap']<d['frames']/d['fps'],'外屏启用帧错误')
        need(all(s['design'].get('region') and s.get('cue') for s in shots if s['design'].get('text')),'缺字效或声音落点')
    if d.get('revisionOf') or d.get('pairedDesign'):
        from studio import opened
        parent=d.get('pairedDesign') or d['revisionOf']
        peer=opened(parent)
        need(len(shots)==len(peer['shots']) and peer['frames']==d['frames'] and peer['fps']==d['fps'],'对应工程时轴不符')
        for s,x in zip(shots,peer['shots']):
            for key in ('sha','sourceIn','sourceOut'):
                need(s['clip'][key]==x['clip'][key],'对应原片时码不一致')
            if s.get('scene'):
                need(s['scene']['template']['sha256']==x['scene']['template']['sha256'] and
                     s['design'].get('sha256')==x['design'].get('sha256') and
                     (s.get('cue') or {}).get('sha256')==(x.get('cue') or {}).get('sha256'),'对应镜头模板或音效来源不符')
                if d.get('pairedDesign'):
                    need(s['scene']['keys']!=x['scene']['keys'] and s['design']['region']!=x['design']['region'],'横竖镜头须独立构图')
        peer_voice=P(parent).parent/'voice.lock'
        need(peer['inputs']['voice.lock']==sha(peer_voice),'对应工程人声记录已变化')
        a,b=read(peer_voice),read('voice.lock')
        def voice_key(v):
            return (v.get('origin'),v.get('recording'),[(q['sha'],q['speed']) for q in v['tracks']])
        need(voice_key(a)==voice_key(b) and peer.get('recording')==d.get('recording'),'对应工程人声不同')
    return True

def review_project(d):
    fps=d['fps'];cuts=[s['start']/fps for s in d['shots'][1:]]
    events=[q['frame']/fps for q in d['soundDesign']['cues']]
    tracks={k:f'声音/{v}.wav' for k,v,p in [('voice','人声',d['voice']),('music','配乐',d['music']),
            ('sfx','音效',events),('ambience','同期声',d['syncSound'] and any(s['clip']['audio'] for s in d['shots']))] if p}
    sources=[]
    for s in d['shots']:
        c=s['clip']
        if d['continuous'] and sources:
            sources[0]['seconds']=c['sourceOut']-sources[0]['start']
        else:
            sources.append(dict(path=c['file'],sha256=c['sha'],start=c['sourceIn'],seconds=c['sourceOut']-c['sourceIn'],
                                at=s['start']/fps,intent=s['action']))
    text='\n'.join(s['copy'] for s in d['shots'])
    cfg=read('制作输入.json')
    project=dict(genre='手机三维演示' if d.get('scene3D') else '原片配音',goal=cfg.get('intent') or cfg.get('title') or '原声与动作验证',
        script=text,lockedScript=text,ratio=d['ratio'],voiceSpeed=1,voiceOrigin=d['voiceOrigin'],cuts=cuts,events=events,
        generated=bool(d.get('scene3D')),regions=[[0,0,1,1]],tracks=tracks,requiredTracks=list(tracks),sources=sources)
    put('实审工程.json',project)
