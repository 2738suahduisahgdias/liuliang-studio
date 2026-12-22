"""Film sound desk. Local files only, 48 kHz stereo, no tempo or speech edits."""
from dataclasses import asdict
from html import escape
import json
import subprocess as sp
import math
from pathlib import Path
import re
from urllib.parse import quote
import os
import wave

import numpy as np
from cinetic import listen, rhythm, stage

RATE = stage.RATE
OUT = Path('声音')


def choose(cfg, records, lines, duration):
    """Rank playable local music. Keep real attack times distinct from inferred beats."""
    from creation import overlap
    intent = cfg.get('intent', '') + ' ' + ' '.join(lines)
    target = 135 if re.search('快速|激烈|热血|冲刺|高能|奔跑', intent) else (
        78 if re.search('平静|宁静|舒缓|缓慢|安静|柔和', intent) else 105)
    candidates, excluded = [], []
    for r in records:
        if r['role'] != 'music':
            continue
        start = float(cfg.get('musicIn',{}).get(Path(r['file']).name,r.get('start',0)))
        if not r.get('start',0)<=start<r['end']:raise ValueError('指定配乐入点越界')
        seconds = min(r['end'] - start, max(duration, 3))
        try:
            # The actual recorded segment is the only source of measured accents.
            x = rhythm.decode(r['file'], start, seconds)
            if len(x) < 6400:
                raise ValueError('不足 0.4 秒，不能比较响度')
            length = min(duration, len(x) / 16000)
            grid = rhythm.analyze(r['file'], start, seconds, fps=cfg.get('fps',30)) if len(x) >= 48000 else {}
            samples = x[:int(length * 16000)]
            if np.max(np.abs(samples)) < 1e-5:
                raise ValueError('所选区间无声')
        except ValueError as exc:
            excluded.append(dict(file=r['file'], reason=str(exc)))
            continue
        blocks = np.array_split(samples, max(1, round(length * 10)))
        levels = np.array([np.sqrt(np.mean(b**2)) for b in blocks])
        contrast = float((levels.max() - np.percentile(levels, 20)) / (levels.max()+1e-9))
        accents = {round(t-start, 4) for t in r.get('accents', []) if start <= t < start+length}
        for row in grid.get('rows', []):
            t = row['edit_s'] + row['rise_ms']/1000
            if row['attack'] >= .8 and 0 <= t < length and contrast > .03:
                accents.add(round(t, 4))
        bpm = grid.get('bpm') if contrast > .03 else None
        fit = overlap(intent, Path(r['file']).stem + str(r.get('observations', [])))
        pulse = max(0, 1-abs(bpm-target)/65) if bpm else 0
        value = 3*fit + 2*(length/duration) + .55*pulse + .3*contrast + .15*min(1, len(accents)/max(1,length))
        candidates.append(dict(file=r['file'], start=start, seconds=length, score=round(value,4),
                               bpm=bpm, grid=grid.get('rows',[]), alternateBpm=grid.get('guesses', [])[1:] if bpm else [],
                               accentTimes=sorted(accents), contrast=round(contrast,4), fit=round(fit,4)))
    candidates.sort(key=lambda r: -r['score'])
    choice = cfg.get('musicChoice')
    if choice is not None:
        matched = [r for r in candidates if str(choice) in (r['file'], Path(r['file']).name)]
        if len(matched) != 1:
            raise ValueError('musicChoice 必须唯一对应可用的本地候选')
        candidates.insert(0, candidates.pop(candidates.index(matched[0])))
    score = dict(candidates=candidates, rejected=excluded, targetBpm=target,
                 mode='指定' if choice is not None else '依据语义、长度、节拍和动态排序',
                 audition='无配乐' if not candidates else '仅一条可用配乐' if len(candidates)==1 else '同画面双轨试听')
    if not candidates:
        if excluded:
            raise ValueError(f'没有可用配乐 {excluded}')
        return None, score
    first = candidates[0]
    original = next(r for r in records if r['file']==first['file'] and r['role']=='music')
    return dict(original, accents=first['accentTimes']), score


def _write(path, signal):
    if not np.isfinite(signal).all() or np.max(np.abs(signal)) > 1.00001:
        raise ValueError(f'{path} 电平越界')
    if path.is_symlink():
        raise ValueError('声音输出不能使用链接')
    with wave.open(str(path), 'wb') as stream:
        stream.setparams((2, 2, RATE, 0, 'NONE', ''))
        stream.writeframes(np.rint(signal*32767).astype('<i2').tobytes())


def _gain(signal, target, ceiling=-2.2):
    """One gain for the whole signal, with a true-peak safety margin."""
    if not signal.any():
        return 1., None
    try:
        meter = stage._meter(signal, 'loudnorm=I=-15:TP=-2:LRA=12')[0]
        level, peak = float(meter['input_i']), float(meter['input_tp'])
    except ValueError:
        # A brief click or a very short film may be below the integrated gate.
        peak = 20*math.log10(float(np.max(np.abs(signal))))
        return min(1., stage._db(ceiling-peak)), None
    gain = min(target-level, ceiling-peak)
    return stage._db(gain), dict(lufs=level, peak=peak, gainDb=round(gain,3))


def _duck(voice):
    """Speech RMS at 10 ms intervals, fast attack and gradual release."""
    step = RATE//100
    padded = np.pad(voice, ((0, (-len(voice)) % step), (0,0)))
    energy = np.sqrt(np.mean(padded.reshape(-1,step,2)**2, axis=(1,2)))
    depth = np.clip((20*np.log10(energy+1.e-8)+46)/21, 0, 1)
    state, values = 0., []
    for demand in depth:
        state += (.59 if demand > state else .036)*(float(demand)-state)
        values.append(stage._db(-9*state))
    return np.interp(np.arange(len(voice)), np.arange(len(values))*step, values).astype('f4')[:,None]


def _effect(shot, q, fps, active):
    """Use the nearest measured attack to the intent mark. Offset is in original seconds."""
    at = float(q['at'])
    hint = max(0., float(q.get('offset', 0)))
    start = max(0., hint-.8)
    sample = rhythm.decode(q['file'], start, 3.8, rate=RATE)
    hits = rhythm.take(sample)
    if not hits:
        raise ValueError('音效未检测到瞬态')
    # Do not use a weak incidental ripple over the main impact.
    loud = max(row[2] for row in hits)
    near = min((row for row in hits if row[2] >= loud-15),
               key=lambda row: abs(start+row[1]/1000-hint))
    frame = round(at*fps)
    gain = float(q.get('db', -19 if active else -13))
    obj = stage.Cue(q['file'], frame, start*1000+near[1], start, len(sample)/RATE, gain,
                    q.get('action') or shot['action'])
    path = shot['clip'].get('tracking', {}).get('path', [])
    if path:
        obj = obj.follow([(shot['start']+t*fps, x) for t,x,y in path], width=1)
    info = obj.contact(fps=fps)
    if info['status']=='isolated':
        try:
            obj = obj.at_peak(fps=fps)
            info = obj.contact(fps=fps)
        except ValueError:
            info['status']='unstable'
    q.update(actualOffset=obj.hit_ms/1000, frame=frame, contact=info)
    return obj


def check_attack(shot,q,fps):
    # The same tracking, envelope, attack and matcher as the encoded master.
    # Bound memory independently of the timeline position.
    cue=_effect(shot,dict(q),fps,False)
    y,hit=cue.sound(fps=fps)
    when=min(cue.frame/fps,.5)
    trial=np.zeros((RATE,2),'f4')
    stage._place(trial,y,when-hit)
    return stage.find_hit(trial,y,when,hit)


def mix(d):
    fps = d['fps']
    duration = d['frames']/fps
    n = round(RATE*duration)
    if OUT.is_symlink():
        raise ValueError('声音目录异常')
    OUT.mkdir(exist_ok=True)
    targets = [Path('mix.wav')] + [OUT/(x+'.wav') for x in ('人声','配乐','音效','同期声','候选B','等响A','等响B')]
    media = {Path(x).resolve() for x in [d.get('voice'), d.get('music'), *(s['clip']['file'] for s in d['shots']),
             *(c['file'] for c in d['score']['candidates']), *(q['file'] for s in d['shots']
             for q in [s.get('cue'), *s.get('cues', [])] if q)] if x}
    if any(p.resolve() in media or (p.exists() and p.stat().st_nlink>1) for p in targets):
        raise ValueError('输出与原件冲突，请另开工程')
    blank = lambda: np.zeros((n,2), 'f4')
    voice, live, effects = blank(), blank(), blank()
    if d.get('voice'):
        src = stage._decode(d['voice'], 0, duration+.1)
        if len(src)>n:
            raise ValueError('干声长于时间线，必须扩展镜头以保留完整原声')
        voice[:len(src)] = src
        if not np.any(voice):
            raise ValueError('指定干声无信号')
        voice *= _gain(voice, -17)[0]
    continuous = d.get('continuous')
    cues = []
    for i, shot in enumerate(d['shots']):
        clip = shot['clip']
        if clip.get('audio') and d.get('syncSound') and (not continuous or i==0):
            length = duration if continuous else (shot['stop']-shot['start'])/fps
            actual = stage._decode(clip['file'], clip['sourceIn'], length).copy()
            if not continuous:
                stage._fade(actual,.008,.013)
            stage._place(live,actual,shot['start']/fps)
        for q in [shot.get('cue'), *shot.get('cues', [])]:
            if not q:
                continue
            k = round(q['at']*RATE)
            active = np.max(np.abs(voice[max(0,k-2400):k+2400]), initial=0)>.025
            obj = _effect(shot,q,fps,active)
            if not 0 <= obj.frame < d['frames']:
                raise ValueError('音效落点超出影片')
            y, hit = obj.sound(fps=fps)
            stage._place(effects,y,obj.frame/fps-hit)
            cues.append(asdict(obj))
    if live.any():
        live *= _gain(live,-29 if d.get('voice') else -18)[0]
    key = _duck(voice) if d.get('voice') else None
    base = voice+live+effects
    takes = []
    candidates = d['score']['candidates'][:2]
    if d.get('music') != (candidates[0]['file'] if candidates else None):
        raise ValueError('配乐文件与音乐选择不一致')
    for i, track in enumerate(candidates or [None]):
        bed = blank()
        if track:
            raw = stage._decode(track['file'],track['start'],track['seconds']).copy()
            stage._fade(raw,.008,min(.45,len(raw)/RATE/6))
            bed[:len(raw)] = raw
            bed *= _gain(bed, -21 if key is not None else -17)[0]
            if key is not None:
                bed *= key
        bus = base+bed
        g, levels = _gain(bus, -15)
        # Preserve exact ratios when components partially cancel in the sum.
        g = min(g, .97/max(1.e-8, *(float(np.abs(x).max()) for x in (voice, live, effects, bed))))
        target = Path('mix.wav') if i==0 else OUT/'候选B.wav'
        _write(target,bus*g)
        if not i:
            for name, x in [('人声',voice),('同期声',live),('音效',effects),('配乐',bed)]:
                _write(OUT/(name+'.wav'),x*g)
        takes.append(dict(file=str(target), music=track and track['file'], before=levels, gain=g))
    # Matching is on complete mixes, not just the bed. Never change the locked mix.
    if len(takes)>1:
        metrics = [listen.meter(Path(t['file'])) for t in takes]
        match = min(-18., *(m['lufs']-m['peak']-2 for m in metrics))
        for t, m, letter in zip(takes,metrics,'AB'):
            p = OUT/f'等响{letter}.wav'
            _write(p,stage._decode(t['file'],0,duration)*stage._db(match-m['lufs']))
            t.update(compare=str(p), measured=listen.meter(p))
        if abs(takes[0]['measured']['lufs']-takes[1]['measured']['lufs'])>.5:
            raise ValueError('试听响度差大于 0.5 LU，需复查动态范围')
    d['soundDesign'] = dict(rate=RATE, cues=cues, takes=takes, samples=n,
                            duckMin=float(key.min()) if key is not None else 1.)


def _player(d,movie):
    room = OUT/'同画面试听.html'
    def url(f):
        return quote(os.path.relpath(Path(f).resolve(strict=True),OUT.resolve()),safe='/')
    versions = d['soundDesign']['takes']
    tracks = [('原混音','mix.wav')]
    if len(versions)>1:
        tracks.extend((sign+' · '+Path(v['music']).stem, v['compare']) for sign,v in zip('AB',versions))
    tracks.extend((name, OUT/(name+'.wav')) for name in ('人声','同期声','音效','配乐'))
    keys = ''.join(f'<button data-track="{url(f)}">{escape(name)}</button>' for name,f in tracks)
    markers = ''.join(f'<button data-t="{max(0,c["frame"]/d["fps"]-.6)}">{c["frame"]} 帧 · {escape(c["action"])}</button>'
                      for c in d['soundDesign']['cues'])
    if room.is_symlink():
        raise ValueError('试听页面路径异常')
    room.write_text(("""<!doctype html><html lang="zh"><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>同画面试听</title>
<style>body{font:16px/1.6 system-ui;background:#f5f7ff;color:#212a47;margin:2em auto;padding:0 4%;max-width:950px}
video{display:block;width:100%;max-height:58vh;border-radius:14px}button{background:white;border:1px solid #bbc3e2;
color:inherit;border-radius:12px;padding:.75em 1em;font:inherit;cursor:pointer;margin:5px;overflow-wrap:anywhere;max-width:100%}
button[aria-pressed=true]{background:#445bc7;color:white}button:focus-visible{outline:3px solid #9366eb}</style>
<h1>同画面试听</h1><p>本机草稿，仅供听审。用视频控制播放和拖动。切换后沿用同一时间点。分轨保留混音电平，空轨无声。</p>
<video muted playsinline controls src="__PICTURE__"></video>
<audio preload="auto"></audio><p role="status" id="info"></p><section>"""+keys+"""</section><section>"""+markers+"""</section>
<script>
const v=document.querySelector('video'),a=document.querySelector('audio'),info=document.querySelector('#info');
function align(){if(a.readyState && Math.abs(a.currentTime-v.currentTime)>.085)a.currentTime=v.currentTime}
function start(){align();a.playbackRate=v.playbackRate;if(!v.paused&&!v.seeking)
  a.play().catch(e=>{if(e.name!='AbortError') info.textContent='请暂停后重新播放以启用声音'})}
v.onvolumechange=()=>{a.volume=v.volume;v.muted=true};v.onplaying=v.onseeked=v.onratechange=start;
v.onpause=v.onwaiting=v.onseeking=()=>a.pause();v.ontimeupdate=align;a.onloadedmetadata=start;
const buttons=document.querySelectorAll('[data-track]');
for(const b of buttons)b.onclick=()=>{
  for(const el of buttons)el.setAttribute('aria-pressed',String(el===b));
  info.textContent='正在试听 '+b.textContent;a.pause();a.src=b.dataset.track;start()};
for(const m of document.querySelectorAll('[data-t]'))m.onclick=()=>{v.currentTime=Number(m.dataset.t);v.play()};
buttons[0].click();
</script></html>""").replace("__PICTURE__",url(movie)))
    return str(room)


def review(d,movie):
    """Decoded verification. An ambiguous correlation is never a sync pass."""
    movie = Path(movie)
    result = dict(status='needs-review', signals={}, matches=[], issues=[],
                  audition=_player(d,movie), listening='待实听')
    fps = d['fps']
    duration = d['frames']/fps
    program = stage._decode(movie,0,duration+.1)
    issues = result['issues']
    streams = json.loads(sp.check_output(['ffprobe','-v','error','-show_entries',
        'stream=codec_type,start_time','-of','json',str(movie.resolve())]))['streams']
    origins = {s['codec_type']:float(s.get('start_time',0)) for s in streams}
    result['signals']['starts'] = origins
    if 'video' in origins and max(abs(origins['video']),abs(origins['audio']))>.003:
        issues.append('视频或音频起点偏离零时刻超过 3 ms，音效同步需复查')
    if abs(len(program)/RATE-duration) > max(.04,1/fps):
        issues.append('解码时长与影片不符')
    if not program.any():
        result['status']='no-signal'
        issues.append('解码后没有声音')
    else:
        try:
            result['signals']['stereo'] = listen.meter(movie)
            if result['signals']['stereo']['peak'] > -1:
                issues.append('编码后真峰值高于 -1 dBTP')
            result['signals']['mono'] = listen.meter(movie,'pan=mono|c0=.5*c0+.5*c1')
            result['signals']['smallSpeaker'] = listen.meter(movie,listen.MONITOR)
        except ValueError as err:
            issues.append(str(err))
        if duration >= .4:
            fold = listen.trace(movie,duration,2)[1]
            result['signals']['foldLoss'] = fold
            if fold['db'] > 6:
                issues.append(f"第 {fold['at']} 秒单声道折叠衰减超过 6 dB")
    for mark in d['soundDesign']['cues']:
        cue = stage.Cue(**mark)
        take, hit = cue.sound(fps=fps)
        match = stage.find_hit(program,take,cue.frame/fps,hit)
        passed = ('video' not in origins or max(abs(origins['video']),abs(origins['audio']))<=.003) and match['evidence']=='match' and abs(match['delay_ms'])<=500/fps
        if not passed:
            issues.append(f'第 {cue.frame} 帧音效匹配不足或偏差超过半帧')
        result['matches'].append(dict(frame=cue.frame, action=cue.action, aligned=passed, **match))
    if not issues:
        result['status']='measured'
    return result
