"""在送审前分析实际成镜，按本地 SFX Kit 同步点混入声音，保持视频码流和原配乐工程。"""
import hashlib
import json
import math
import re
import subprocess
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))
from sfx_match import ROOT, SOUNDS, KIT, measure, plan, NAMES, suppressed, SPEECH

RATE=48000
FF=['ffmpeg','-v','error','-nostdin','-xerror']
PCM=['-f','f32le','-ar',str(RATE),'-ac','2']


def write_json(path,data):
    temp=path.with_suffix('.pending')
    temp.write_text(json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False))
    temp.replace(path)


def read(path):
    return json.loads(path.read_text())


def decode(path):
    raw=subprocess.check_output([*FF,'-i',path,'-vn',*PCM,'pipe:1'])
    return np.frombuffer(raw,dtype='<f4').reshape((-1,2))


def wav(path,pcm):
    subprocess.run([*FF,'-n',*PCM,'-i','pipe:0','-c:a','pcm_s24le',path],
                   input=memoryview(pcm).cast('B'),check=True)


@lru_cache(maxsize=20)
def sample(key):
    meta=SOUNDS[key]
    path=ROOT/'wav'/(key+'.wav')
    if path.is_symlink() or hashlib.sha256(path.read_bytes()).hexdigest()!=meta['sha256']:
        raise ValueError('音效文件校验失败 '+key)
    return decode(path)


def sound_window(spec,frame_bounds,fps):
    """只取这一声的变速与裁剪结果，供混音与旧记录复测共同使用。"""
    data=SOUNDS[spec['id']]
    samples=sample(data['id'])
    rate=1.
    # 持续动作按可适配范围匹配。瞬时碰撞和提示声保持原音高。
    if data.get('span_seconds') and spec['track'] not in ('手选动效','指定音效'):
        low,high=data['adapt']['rate']
        rate=round(float(np.clip(data['span_seconds']/spec['span'],low,high)),5)
        if rate!=1:
            src=np.arange(len(samples))
            dst=np.arange(0,len(samples),rate)
            samples=np.column_stack([np.interp(dst,src,channel) for channel in samples.T]).astype('f')
    frame=spec['frame']
    start=round((frame/fps-data['sync']['at']/rate)*RATE)
    a,b=[round(f*RATE/fps) for f in frame_bounds]
    lo=max(a,start)
    hi=min(b,start+len(samples))
    if hi-lo<96:return None
    # 若同步点在镜头第一帧，仅剪去无空间的前奏，不将整条声音向后推。
    sound=samples[lo-start:hi-start].copy()
    if start<lo:
        fade=min(60,len(sound)//4)
        sound[:fade]*=np.linspace(0,1,fade)[:,None]
    if hi<start+len(samples):
        fade=min(1440,len(sound)//4)
        sound[-fade:]*=np.linspace(1,0,fade)[:,None]
    if np.max(np.abs(sound))<.0002:return None
    return sound,lo,hi,start,rate


def energy_frame(sound,lo,fps):
    """双声道累计能量达到一半的绝对帧。恒定增益不改变此位置。"""
    energy=np.cumsum(np.sum(sound*sound,axis=1),dtype='float64')
    middle=lo+int(np.searchsorted(energy,energy[-1]*.5))
    return round(middle*fps/RATE)


def place(bus,spec,frame_bounds,fps):
    window=sound_window(spec,frame_bounds,fps)
    if window is None:return None
    sound,lo,hi,start,rate=window
    data=SOUNDS[spec['id']]
    frame=spec['frame']
    duck=data['under_voiceover_db'] if spec['voiceover'] else 0
    gain={'运镜':-6,'移动':-4,'动作':-1,'反馈':-4}.get(spec['track'],-2)+duck
    gain+=spec.get('adjust',0)
    center=energy_frame(sound,lo,fps)
    bus[lo:hi]+=sound*10**(gain/20)
    return dict(**spec,name=NAMES[data['id']],time=round(frame/fps,6),event='音效 · '+NAMES[data['id']],
                source='SFX Kit',start=round(lo/RATE,6),end=round(hi/RATE,6),
                sync=data['sync']['at'],trim=round((lo-start)/RATE,6),gainDb=gain,duckDb=duck,rate=rate,
                energyFrame=center)


def levels(mix):
    result=subprocess.run(['ffmpeg','-nostats','-hide_banner','-nostdin',*PCM,'-i','pipe:0',
        '-af','ebur128=peak=true','-f','null','-'],input=memoryview(mix).cast('B'),stderr=subprocess.PIPE,check=True)
    lines=result.stderr.decode(errors='replace')
    return (float(re.findall(r'\bI:\s*([\d.+-]+) LUFS',lines)[-1]),
            float(re.findall(r'Peak:\s*([\d.+-]+) dBFS',lines)[-1]))


def revise(picks,summary,shot,cue,d,edits,log):
    """每轮重放累计修改，保留原始候选顺序，避免因删除一声改变后续选材。"""
    out=[s.copy() for s in picks]
    for edit in edits:
        if edit['shot']!=shot['number']:continue
        op,key,frame=edit['op'],edit['id'],edit['frame']
        if key=='__master__':continue
        gain=float(edit.get('gainDb',0))
        if (op not in ('move','remove','gain','add') or key not in SOUNDS
            or type(frame)!=int or not shot['startFrame']<=frame<shot['endFrame']
            or not -36<=gain<=12):
            raise ValueError('无效的音效修改')
        prior=edit.get('fromFrame',frame)
        candidates=[s for s in out if s['id']==key]
        spec=min(candidates,key=lambda s:abs(s['frame']-prior),default=None)
        status=dict(edit,applied=False)
        log.append(status)
        if op=='add':
            if suppressed(d.get('sourceIdea') or '',shot,cue,d.get('autoSfx')):continue
            if spec and spec['frame']==frame:continue
            out.append(dict(id=key,shot=shot['number'],frame=frame,anchorFrame=frame,track='动作',
                            reason='复审补充动作音效',adjust=gain,
                            voiceover=bool(re.search(SPEECH,str(shot.get('sound')))),
                            span=max(.05,(summary.get('motion') or {}).get('span',0))))
        elif spec is None:continue
        elif op=='remove':out.remove(spec)
        else:
            if op=='move':spec['frame']=frame
            spec['adjust']=spec.get('adjust',0)+gain
            spec['reason']+=' · 复审'+('对帧' if op=='move' else '调音')
        status['applied']=True
    # 多次明确点出的动作各有同步点。单动作或同拍叠音继续按原镜头主拍核对。
    if len({s['anchorFrame'] for s in out if 'anchorFrame' in s})<2:
        for s in out:s.pop('anchorFrame',None)
    if out:summary.pop('skip',None)
    elif picks:summary['skip']='复审移除不匹配音效'
    return out


def process(job):
    d=read(job/'brief.json')['direction']
    fps,shots=d['fps'],d['shots']
    audio=read(job/'声音记录.json')
    record=read(job/'制作记录.json')
    if 'sfx' in audio:raise ValueError('版本已经混音，请从原始配乐生成新版本')
    ad=d['genre']=='品牌广告' or (d.get("productProfile") or {}).get("generator")=="scene-v1"
    edit_path=job/'sound-edits.json'
    edits=read(edit_path) if (ad and (d.get('productProfile') or {}).get('generator')=='scene-v1'
                              and edit_path.is_file() and not edit_path.is_symlink()) else []
    config=read(job/('art.json' if ad else 'cues.json'))
    src=job/'render.mp4'
    routes=job/'制作路线.json'
    sources={r['shot']:r.get('footage') for r in read(routes)} if routes.exists() else {}
    existing=audio.get('events',[])
    info=dict(source=KIT['homepage'],version=KIT['version'],license=KIT['license'],library=len(SOUNDS),
              enabled=d.get('autoSfx',True) is not False,shots=[],events=[])
    if config.get('station'):
        info['note']='保留《雨夜月台》逐帧制作的原始拟音'
    elif not info['enabled']:
        info['note']='本版未启用自动音效'
    else:
        total=round(shots[-1]['endFrame']*RATE/fps)
        bus=np.zeros((total,2),dtype='<f4')
        previous=[]
        for shot,cue,signal in zip(shots,config['shots'],measure(src,shots),strict=True):
            summary,picks=plan(shot,cue,signal,d,existing,previous)
            source=sources.get(shot['number']) or {}
            for spec in picks:
                if spec.get('track') not in ('动作','反馈','移动'):continue
                candidates=[shot['startFrame']+round((t-source.get('sourceIn',0))*fps)
                            for t in source.get('accents',[])+source.get('motion',[])]
                near=[f for f in candidates if shot['startFrame']<=f<shot['endFrame'] and abs(f-spec['frame'])<=.10*fps]
                if near:
                    spec['frame']=min(near,key=lambda f:abs(f-spec['frame']))
                    spec['reason']+=' · 对齐原素材动作或声音瞬态'
            info['shots'].append(summary)
            if edits:
                previous=(previous+[p['id'] for p in picks])[-3:]
                picks=revise(picks,summary,shot,cue,d,edits,info.setdefault('edits',[]))
            for spec in picks:
                event=place(bus,spec,(shot['startFrame'],shot['endFrame']),fps)
                if event:
                    info['events'].append(event)
                    if not edits:previous=(previous+[event['id']])[-3:]
            if picks and not any(e['shot']==shot['number'] for e in info['events']):
                summary['skip']='动作太短，未保留有效声音'
        info['frames']=shots[-1]['endFrame']
        if not info['events']:
            info['note']='没有适合追加音效的动作，保留原有声轨'
        if info['events'] or edits:
            base=decode(job/('mix.wav' if ad else 'sound.wav'))
            if abs(len(base)-total)>1:raise ValueError('原配乐长度与执行单不一致')
            # 对叠加声部单独留余量。最终以整片真峰值和综合响度做恒定衰减，绝不抬高原声。
            trim=min(0.,-3-20*math.log10(max(1e-9,float(abs(bus).max()))))
            bus*=10**(trim/20)
            if info['events']:wav(job/'SFX.wav',bus)
            bus[:min(len(base),total)]+=base[:total]
            for edit in edits:
                if edit['id']=='__master__':
                    gain=float(edit['gainDb'])
                    if edit['op']!='gain' or not -36<=gain<=12:raise ValueError('无效的总线修改')
                    bus*=10**(gain/20)
                    info.setdefault('edits',[]).append(dict(edit,applied=True))
            if not np.any(bus):raise ValueError('重混后无有效信号')
            lufs,peak=levels(bus)
            gain=min(0.,-2.1-peak,-15.9-lufs)
            bus*=10**(gain/20)
            info.update(sfxGainDb=round(trim,3),masterGainDb=round(gain,3),
                        lufs=round(lufs+gain,1),peakDbTP=round(peak+gain,1))
            wav(job/'master.wav',bus)
            out=job/'with-sfx.mp4'
            subprocess.run([*FF,'-n','-i',src,'-i',job/'master.wav','-map','0:v:0','-map','1:a:0',
                            '-c:v','copy','-c:a','aac','-ar',str(RATE),'-b:a','256k','-movflags','+faststart',out],check=True)
            out.replace(src)
            info['events'].sort(key=lambda e:e['frame'])
            audio['events']=sorted(existing+info['events'],key=lambda e:e['time'])
            audio['base']={k:audio[k] for k in ('lufs','peakDbTP','silent') if k in audio}
            audio.update(lufs=info['lufs'],peakDbTP=info['peakDbTP'],silent=False)
    info['count']=len(info['events'])
    audio['sfx']=info
    record['自动音效']=info
    if info['count']:record['声音']='原配乐与拟音叠加 Wyzowl SFX Kit，48 kHz 立体声'
    write_json(job/'声音记录.json',audio)
    write_json(job/'制作记录.json',record)
    print(json.dumps(dict(count=info['count'],note=info.get('note'),frames=info.get('frames')),ensure_ascii=False))


if __name__=='__main__':
    process(Path.cwd())
