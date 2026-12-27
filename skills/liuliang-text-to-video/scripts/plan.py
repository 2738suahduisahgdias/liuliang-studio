#!/usr/bin/env python3
"""从原稿提取录音单，或以实声时长和音乐瞬态生成逐句剪辑依据。"""
import argparse, csv, json, re, subprocess as sp, wave
from pathlib import Path
import numpy as np


def read(p):
    return Path(p).read_text(encoding="utf-8-sig").strip()


def canonical(t):
    # 小数点、百分号、英文及网址均有语义。
    return re.sub(r'[\s，。！？；、：“”「」]', '', t)


def save(p, obj):
    p.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def audio(p):
    p = Path(p).resolve(strict=True)
    buf = sp.check_output(['ffmpeg','-v','error','-nostdin','-protocol_whitelist','file','-i',str(p),
                           '-map','0:a:0','-ac','1','-ar','48000','-f','s16le','-'])
    x = np.frombuffer(buf, '<i2')
    if not len(x) or np.max(np.abs(x.astype('i4'))) < 32:
        raise ValueError(f'没有可用人声 {p}')
    return x


def split(text):
    pieces = re.split(r'(?<=[。！？；!?])|\n+', text)
    return [s.strip() for s in pieces if s.strip()]


def timestamp(t):
    ms = round(1000*t)
    return f'{ms//3600000:02d}:{ms//60000%60:02d}:{ms//1000%60:02d},{ms%1000:03d}'


def seconds(t):
    h,m,s,ms = map(int, re.split('[:,.]', t))
    if m >= 60 or s >= 60:
        raise ValueError(t)
    return 3600*h + 60*m + s + ms/1000


def parse_srt(p):
    groups = re.split(r'\n\s*\n', read(p))
    for i, group in enumerate(groups,1):
        idx, interval, line = group.split('\n',2)
        if idx.strip() != str(i) or not line.strip():
            raise ValueError(f'字幕编号或文本有误 {i}')
        a,b = interval.split('-->')
        for t in (a,b):
            if not re.fullmatch(r'\d{2,}:\d{2}:\d{2}[,.]\d{3}',t.strip()):
                raise ValueError(f'时间码有误 {i}')
        yield seconds(a),seconds(b),line.strip()


def annotate(rows):
    import visual28
    for c,v in zip(rows,visual28.chapters({'cues':rows})):
        c.update(重点文案=v['重点文案'],重点关键词=v['重点关键词'],画面建议=v['画面建议'],purpose=v['画面建议'][0]['拍法'])
    return rows

def run(a):
    text = read(a.script)
    raw = split(text)
    if not raw or a.fps < 1 or a.offset < 0:
        raise ValueError('请检查文案、帧率和音乐入点')
    if bool(a.voice) != bool(a.srt) or (a.segments and a.voice):
        raise ValueError('请提供 --segments，或同时提供 --voice 与 --srt')
    if (a.music or a.bpm or a.offset) and not (a.voice or a.segments):
        raise ValueError('请先取得实声时轴，再按配乐分析')
    if not a.music and (a.bpm or a.offset):
        raise ValueError('音乐参数需要 --music')
    lines = [dict(id=i, text=s, speak=s.replace('刘量','刘亮')) for i,s in enumerate(raw,1)]
    annotate(lines)
    if not (a.segments or a.voice):
        a.out.mkdir(parents=True,exist_ok=False)
        save(a.out/'lines.json',lines)
        print(f'{len(lines)} 句，已生成录音单。需要实声和时间轴才能排片。')
        return
    if a.segments:
        tracks, spans, cursor = [], [], 0
        for i,s in enumerate(raw,1):
            x = audio(a.segments/f'{i:03}.wav')
            tracks.append(x)
            spans.append((cursor/48000,(cursor+len(x))/48000,s))
            cursor += len(x)
        v = np.concatenate(tracks)
    else:
        spans = list(parse_srt(a.srt))
        v = audio(a.voice)
    target = canonical(text)
    actual = canonical(''.join(s for _,_,s in spans))
    if target != actual:
        pos = next((i for i,(x,y) in enumerate(zip(target,actual)) if x!=y),min(len(target),len(actual)))
        raise ValueError(f'第 {pos+1} 字不一致，原稿「{target[pos:pos+13]}」，字幕「{actual[pos:pos+13]}」')
    duration = len(v)/48000
    frames = round(duration*a.fps)
    if frames<1:
        raise ValueError('时长不足一帧')
    cues, previous = [], 0
    for i,(start,end,s) in enumerate(spans,1):
        x,y = round(start*a.fps),round(end*a.fps)
        if start<previous-1e-6 or y<=x or y>frames:
            raise ValueError(f'字幕 {i} 重叠、过短或超出人声尾点。请用与字幕一致的含留白人声轨。')
        previous = end
        cues.append(dict(id=i, start=x, end=y, text=s))
    annotate(cues)
    song = {}
    if a.music:
        from beats import analyze
        song = analyze(str(a.music.resolve(strict=True)),a.offset,duration,a.fps,a.bpm)
    for c in cues:
        # 只提出强拍候选，不挪动字幕。
        hits = [b for b in song.get('beats',[]) if c['start']<=b['frame']<c['end']]
        c['hit'] = max(hits, key=lambda b:b['strength']-.12*(b['frame']-c['start'])/a.fps, default=None)
    hook = canonical(a.hook or raw[0])
    if not hook or not target.startswith(hook):
        raise ValueError('要求的开场必须是定稿开头原句')
    length, bound = 0, None
    for start,end,s in spans:
        length += len(canonical(s))
        if length>=len(hook):
            if length == len(hook):
                bound=end
            break
    report={'text':a.hook or raw[0], 'cue_end':bound, 'check':'请原速回听首句尾字和后一口气'}
    if bound:
        # 间隙和尾音只作复听线索，不能判定读对字或音调。
        y = v[:int(bound*48000)].astype('f')/32768
        rms = np.sqrt(np.mean(y[:len(y)//480*480].reshape(-1,480)**2,axis=1))
        indices = np.nonzero(rms > max(.002, rms.max(initial=0)*.035))[0]
        if len(indices):
            report.update(first_activity=round(indices[0].item()/100,2),last_activity=round((indices[-1].item()+1)/100,2))
    a.out.mkdir(parents=True,exist_ok=False)
    save(a.out/'lines.json',lines)
    import visual28
    save(a.out/'逐句取证.json',visual28.chapters(dict(cues=cues)))
    if a.segments:
        with wave.open(str(a.out/'voice.wav'),'wb') as w:
            w.setparams((1,2,48000,0,'NONE','NONE'))
            w.writeframes(v.tobytes())
    (a.out/'subtitles.srt').write_text(''.join(f'{i}\n{timestamp(x)} --> {timestamp(y)}\n{s}\n\n' for i,(x,y,s) in enumerate(spans,1)),encoding='utf-8')
    save(a.out/'plan.json',dict(fps=a.fps, frames=frames, seconds=duration, hook=report, music=song, cues=cues))
    with (a.out/'cues.csv').open('w',encoding='utf-8-sig',newline='') as f:
        writer = csv.writer(f)
        writer.writerow(['编号','起帧','止帧不含','原文','画面任务建议','候选拍帧','强度'])
        for c in cues:
            b=c['hit'] or {}
            writer.writerow([c['id'],c['start'],c['end'],c['text'],c['purpose'],b.get('frame',''),b.get('strength','')])
    print(f'{len(cues)} 条，{frames} 帧',report)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for f in ['script','srt','voice','segments','music','out']:
        p.add_argument('--'+f,type=Path,required=f in ('script','out'))
    p.add_argument('--fps',type=int,default=30)
    p.add_argument('--offset',type=float,default=0.)
    p.add_argument('--bpm',type=float)
    p.add_argument('--hook')
    try:
        run(p.parse_args())
    except (ValueError, OSError, sp.CalledProcessError) as e:
        p.error(str(e))
