"""核对实际发行音轨、原配乐和独立拟音，并从生成场景的动作曲线定位拟音。"""
import json
import math
import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))
from auto_listen import measure,read
from sfx_match import action_sound,suppressed,SOUNDS,pick
from sfx_mix import decode,RATE,energy_frame,sound_window

CLICK=r'[咔喀卡][哒嗒嚓]|机械扣响|档位轻响|定位轻响|开关声|卡位声'
STOP=r'(?:声|音效|拟音)(?:音)?(?:逐渐|随之|慢慢|立即|突然|自然|同时)?(?:停止|停下|结束|收住|消失|淡出|退去|渐弱|止息|归零)'
QUIET=r'(?:全片|全程|完全)(?:都)?(?:保持)?(?:无声|静音)|静音版|无声版|不要任何声音|无音轨'
LOCKED=('手选动效','指定音效')


def db(value):
    return round(20*math.log10(max(1.e-6,float(value))),2)


def rms(signal):
    return db(np.sqrt(np.mean(signal**2))) if signal.size else -120.


def review():
    d=read('brief.json')['direction']
    t,p,record=map(read,['timeline.json','program.json','声音记录.json'])
    fps=d['fps']
    info=record['sfx']
    events=info['events']
    metrics=measure('成片.mp4')
    film=decode('成片.mp4')
    base=decode('mix.wav')
    n=len(base)
    aux=decode('SFX.wav') if Path('SFX.wav').exists() else np.zeros_like(base)
    idea=str(d.get('sourceIdea') or p.get('sourceIdea') or '')
    issues,notes=[],[]
    metrics.update(sampleRate=RATE,samples=len(film),mixDb=rms(base),sfxDb=rms(aux),
                   aacDb=rms(film),count=len(events),events=[],edits=info.get('edits',[]))

    def flag(shot,reason,op,key,frame,gain=0,old=None):
        patch=dict(op=op,shot=shot,id=key,frame=int(frame),gainDb=round(float(gain),2))
        if old is not None:patch['fromFrame']=int(old)
        issues.append(dict(shot=shot,reason=reason,patch=patch))

    def master(reason,gain=0):
        flag(t['shots'][0]['number'],reason,'gain','__master__',0,gain)

    silent=bool(re.search(QUIET,idea))
    if silent:
        if not metrics['silent']:master('全片要求静音，成片仍有声音')
        else:notes.append('遵守全片静音要求')
    elif metrics['silent']:
        if events or rms(base)>-80 or p['music']['instruments']!='none':
            master('配乐或拟音已安排，导出的成片却为静音，须从原轨重混')
        else:notes.append('本片未安排配乐或音效，保留静音')
    elif metrics['peakDbTP']>-1:
        master(f"成片实测真峰值 {metrics['peakDbTP']} dBTP，需保留余量",-2.2-metrics['peakDbTP'])
    elif metrics['lufs'] is not None and metrics['lufs']>-15:
        master(f"成片实测响度 {metrics['lufs']} LUFS，需压低总音量",-17-metrics['lufs'])
    if abs(n-len(film))>max(2048,RATE/fps) or abs(n-len(aux))>1:
        master('成片、原声和拟音轨长度不一致')
    if events and not Path('SFX.wav').exists():
        master('有拟音安排，却找不到本轮独立拟音轨')
    # 消除母带整体增益后测量重混信号和实际 AAC 的误差，允许编码产生少量尾帧。
    size=min(n,len(aux),len(film))
    expected=base[:size]+aux[:size]
    emitted=film[:size]
    scale=float(np.sum(emitted*expected)/max(float(np.sum(expected**2)),1e-10))
    metrics['aacGainDb']=db(scale)
    metrics['aacErrorDb']=round(rms(emitted-scale*expected)-rms(emitted),2)
    if not silent and not metrics['silent'] and metrics['aacErrorDb']>-15:
        master('成片与原轨重混结果不符，需重新封装并复核')
    elif events and not silent and scale>0 and metrics['sfxDb']>-68:
        # 整片拟音的能量通常比钢琴低 20 dB 以上。先扣掉配乐，防止只封装了配乐仍通过。
        residual=emitted-scale*base[:size]
        reference=aux[:size]
        ratio=float(np.sum(residual*reference))/max(1e-10,scale*float(np.sum(reference**2)))
        metrics['sfxTransferDb']=db(ratio)
        if ratio<.32:master('成片中未能检出预期的拟音声部，需重新合成')
    previous=read('sound-edits.json') if Path('sound-edits.json').is_file() else []
    if previous and not info.get('edits'):
        master('有待执行的音效修改，当前混音记录没有执行结果')
    if silent or not info.get('enabled',True):
        return dict(metrics=metrics,issues=issues,notes=notes)

    for shot,cue,summary in zip(t['shots'],p['shots'],info['shots'],strict=True):
        number=shot['number']
        start,end=shot['startFrame'],shot['endFrame']
        motion=summary.get('motion') or {}
        beat=cue.get('syncFrame',summary['beatFrame'])
        sound=str(shot.get('sound') or '')
        action=action_sound(sound)
        note=str(cue.get('note') or '')
        blocked=suppressed(idea,shot,cue,d.get('autoSfx'))
        chosen=[e for e in events if e['shot']==number]
        changing=any(abs(x-y)>1.e-5 for x,y in zip(cue['pose0'],cue['pose1']))
        # 不从镜头推拉推断零件动作。明确要求的机械接触声可独立于运镜补入。
        wanted=re.search(CLICK,action)
        avoid=re.search(r'(?:不要|没有|不加|避免|禁止|取消|无需|去掉|别加|不配|无).{0,8}(?:'+CLICK+'|机械声|开关音)',idea+'，'+sound)
        pinned=any(e['track'] in LOCKED for e in chosen)
        covered=summary.get('covered') or any(e['id'].startswith(('mechanical-switch','mechanical-shutter',
                     'mechanical-lock','mechanical-latch','click-')) for e in chosen)
        if wanted and not (avoid or covered or blocked or pinned) and motion and (changing or re.search(CLICK,note)):
            sample=pick('mechanical-switch',action,motion['span'],[])
            if sample:flag(number,'分镜指定「'+wanted.group()+'」，动作拍点缺少对应机械声','add',sample['id'],beat)
        for event in chosen:
            key,frame=event['id'],event['frame']
            lo,hi=[round(event[k]*RATE) for k in ('start','end')]
            sfx=aux[lo:hi]
            music=base[lo:hi]
            level,bed=rms(sfx),rms(music)
            peak=db(np.max(np.abs(sfx))) if len(sfx) else -120.
            row=dict(shot=number,id=key,frame=frame,beatFrame=beat,sfxDb=level,baseDb=bed,
                     peakDb=peak,aacDb=rms(film[lo:hi]))
            metrics['events'].append(row)
            if blocked:
                flag(number,blocked,'remove',key,frame)
                continue
            if peak<-85:
                master(f'第{number}镜「{event["name"]}」在独立音效轨上没有信号')
                continue
            # 未叠音时直接实测该段 PCM。重叠时总线的能量中点可能来自邻声，
            # 改用混音时在变速、裁剪、淡出之后记录的单声中点。旧记录按原参数重建。
            overlap=any(other is not event and other['start']<event['end'] and
                        event['start']<other['end'] for other in chosen)
            if overlap:
                center=event.get('energyFrame')
                if center is None:
                    window=sound_window(event,(start,end),fps)
                    if window is None:
                        master(f'第{number}镜「{event["name"]}」无法重建独立音效')
                        continue
                    center=energy_frame(window[0],window[1],fps)
            else:
                center=energy_frame(sfx,lo,fps)
            row.update(energyFrame=center,overlap=overlap)
            anchor=event.get('anchorFrame')
            if anchor is not None:row['anchorFrame']=anchor
            if event['track'] in LOCKED:continue
            tag=re.search('分镜「(.+?)」',event['reason'])
            match=tag[1] if tag else ''
            if match and match in sound and match not in action and match not in note and (
                re.search(STOP,sound) or key.startswith(('pop','appear-'))):
                flag(number,'「'+match+'」来自配乐或声音停止指令，画面未要求触发此声','remove',key,frame)
                continue
            if key.startswith('foley-') and re.search(r'(?:摩擦|滑动|轻擦)'+STOP,sound) and not re.search('摩擦|轻擦',action):
                flag(number,'本镜要求收住摩擦声，实测却重新触发了'+event['name'],'remove',key,frame)
                continue
            if key.startswith('mechanical-ratchet') and not changing and not re.search('棘轮|转动声|旋转声',action+note):
                flag(number,'场景的机构位置未变，移除自动推断的棘轮声','remove',key,frame)
                continue
            if not motion:continue
            # 生成场景 pose() 在 beat 到达半程。把短促滚动声的能量中心放在运动主段，
            # 避免仅因相机第一帧开始移动，声音在机构加速前已经放完。
            move=key.startswith(('mechanical-ratchet','mechanical-slider','foley-','props-zip'))
            target=frame
            if anchor is not None:
                # 复审给出的逐动作绝对帧指向素材的同步点。滚动声对应起转，
                # 不是要求它的能量中点再去贴整镜主拍。重放修改后仍检查偏移。
                tolerance=max(2,round(.16*fps)) if move else max(1,round(.065*fps))
                if abs(anchor-frame)>tolerance:target=anchor
            elif (move and changing and SOUNDS[key]['sync']['meets']=='action-start'
                and not re.search('起始|刚开始|起手|一开始|开始时|起转时',sound)):
                visible=min(start+motion['settle'],max(start+motion['onset'],beat))
                if abs(center-visible)>max(2,round(.16*fps)) and (hi-lo)/RATE<motion['span']*.85:
                    target=max(start,min(end-1,frame+visible-center))
            elif key.startswith(('mechanical-switch','click-button','click-toggle')) and '双响' not in event['reason']:
                if abs(beat-frame)>max(1,round(.065*fps)):target=beat
            gain=0
            # 避免把配乐间歇当成相对过响。对语音、留白、刻意微弱的段落不补音量。
            if peak>-5 and (level>-15 or (bed>-38 and level-bed>10)):
                gain=max(-12.,min(-3.,-9-peak))
            elif (key.startswith(('mechanical-switch','click-')) and wanted and level-bed<-22 and
                  not event['voiceover'] and not re.search('若隐若现|极轻|微弱|几乎听不见',sound)):
                gain=min(8.,max(0.,min(-14-(level-bed),-9-peak)))
            if target!=frame:
                point=f'第{anchor}帧独立动作' if anchor is not None else f'第{beat}帧动作主拍'
                flag(number,f'{event["name"]}在第{frame}帧触发，调整至第{target}帧贴合{point}',
                     'move',key,target,gain,frame)
            elif gain:
                flag(number,f'{event["name"]}峰值 {peak} dBFS，拟音均方根 {level} dBFS，配乐 {bed} dBFS',
                     'gain',key,frame,gain)
    return dict(metrics=metrics,issues=issues,notes=notes)


if __name__=='__main__':
    print(json.dumps(review(),ensure_ascii=False,allow_nan=False))
