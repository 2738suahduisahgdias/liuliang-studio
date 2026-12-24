"""从同一事件中已选原片的分析窗口选择连续原声。时间以原片秒和输出帧为准。"""
import math
import re
from itertools import groupby

_VOICE = {'人声', '喊声', '歌声'}
_IMPULSE = {'笑声', '欢呼', '掌声', '钟声', '水花声', '烟花声', '鼓声', '脚步声'}


def _overlap(x, a, b):
    return max(0.0, min(x['end'], b) - max(x['start'], a))


def _prob(x):
    return max(0., min(1., float(x.get('confidence', .5))))


def _repeat(text):
    # Repeated syllables or repeated short phrases without acoustic corroboration
    # are frequent ASR artifacts. They must never become a positive speech cue.
    return len(text) >= 4 and (len(set(text)) <= len(text) / 4 or
                              bool(re.search(r'(.{1,5}?)\1{3,}', text)))


def voice_risk(track, a, b):
    """Estimated speech-context risk, 0..1. Absence of ASR text is not proof of silence."""
    if not math.isfinite(a + b) or b <= a:
        return 1.
    sound = track.get('audio', {})
    lines = [x for x in sound.get('speech', ()) if _overlap(x, a, b) > 0]
    voices = [e for e in sound.get('events', ()) if e['label'] in _VOICE and _overlap(e, a, b) > 0]
    risk = .18 if sound.get('warnings') or not sound.get('analyzed') else 0.
    for x in lines:
        text = re.sub(r'[\W_]+', '', x.get('text', ''))
        conf = _prob(x)
        confirmed = any(_overlap(e, x['start'], x['end']) >= .12 for e in voices)
        margin = min(x['start'] - a, b - x['end'])
        if _repeat(text):
            risk = max(risk, .83 if confirmed else .61)
            continue
        if margin < -.001:
            return 1.
        if margin < .12:
            risk = max(risk, .74)
        if len(text) < 3 or x['end'] - x['start'] < .55:
            risk = max(risk, .72)
        if x.get('text', '').rstrip().endswith(('，', ',', '、', '…')):
            risk = max(risk, .57)
        risk = max(risk, .07 + .64 * (1 - conf) + (0 if confirmed else .16))
    for e in voices:
        near_cut = any(e['start'] + .06 < t < e['end'] - .06 for t in (a, b))
        confirmed = any(_overlap(x, e['start'], e['end']) > .10 for x in lines)
        if near_cut:
            risk = max(risk, .57 + .37 * _prob(e))
        elif not confirmed:
            risk = max(risk, .37 + .33 * _prob(e))
    return round(min(1., risk), 4)


def _starts(low, high, length, anchor, sound):
    """Offsets are quantized to milliseconds, strictly inside both inspected windows."""
    lo, hi = math.ceil(low * 1000 - 1e-6), math.floor((high-length)*1000 + 1e-6)
    if hi < lo:
        return []
    n = min(48, max(1, math.ceil((hi-lo)/100)))
    starts = {round(lo+(hi-lo)*i/n) for i in range(n+1)}
    starts.add(max(lo, min(hi, round(anchor*1000))))
    for hit in sound.get('speech', ()):
        for t in (hit['end']+.19, hit['start']-.19-length):
            if lo <= round(t*1000) <= hi:
                starts.add(round(t*1000))
    return [k/1000 for k in sorted(starts)]


def _span(track, row, length, anchor, synchronized=False):
    sound = track['audio']
    analyzed = sound.get('analyzed')
    db = track.get('samples', {}).get('db', ())
    if not analyzed or len(db) < 2:
        return
    low = max(0., track['start'], row['low'], analyzed['start'])
    high = min(track['end'], row['high'], analyzed['end'], track.get('duration', math.inf))
    starts = (anchor,) if synchronized else _starts(low, high, length, anchor, sound)
    for a in starts:
        if a < low or a + length > high + 1e-8:
            continue
        b = a + length
        k = max(0, round((a - track['start']) * 25))
        levels = db[k:k+round(length*25)]
        if len(levels) < length * 25 - 2 or not all(map(math.isfinite, levels)):
            continue
        ordered = sorted(levels)
        med = ordered[len(ordered)//2]
        if med < -56:
            continue
        p10,p90 = ordered[len(ordered)//10], ordered[len(ordered)*9//10]
        peak = ordered[-1]
        risk = voice_risk(track, a, b)
        lines = [x for x in sound.get('speech', ()) if _overlap(x, a, b)]
        events = [e for e in sound.get('events', ()) if _overlap(e, a, b)]
        has_voice = bool(lines) or any(e['label'] in _VOICE for e in events)
        offset = abs(a-anchor)
        # A tagged utterance, impact or laugh should stay in sync with the camera.
        if risk >= .7 or (has_voice and offset > .04):
            continue
        transient = [e for e in events if e['label'] in _IMPULSE and _prob(e) >= .56]
        if transient and offset > .10:
            continue
        edge = max(sum(levels[:3]), sum(levels[-3:])) / min(3, len(levels))
        wind = any(e['label']=='风噪' for e in events)
        # Avoid beginning on a loud onset, extreme dynamic range, clipping,
        # noisy dropouts and essentially static room tone. No semantic sound bonus.
        score = 2.2 * (offset <= .035) - min(3., offset * .7)
        score += min(2., (p90-p10)*.27) - max(0., p90-p10-17)*.32
        score -= max(0., edge - med - 3)*.5 + max(0., peak - med - 18)*.40
        score -= max(0., -43-med)*.45 + max(0., peak+5)*1.1
        score -= risk * 22 + 6 * wind + 8 * any(e['label']=='音乐' for e in events)
        score -= 4 * any(_overlap(e, a, b) < .8 * (e['end'] - e['start']) for e in transient)
        if has_voice and risk > .40:
            score -= 9
        trim = -min(7., max(0., (peak - med - 14) * .35, (peak+6)*.45))
        yield score, a, wind, round(trim,1), has_voice, risk


def design(tracks, rows, plan):
    """Choose continuous beds over whole rhythm groups. Leave clips intact when unsafe."""
    clips = plan['clips']
    groups = [list(group) for _,group in groupby(range(len(clips)), key=lambda i:clips[i]['group'])]
    # Dynamic programming allows one full-length recording or several adjacent beds.
    # Groups are never split into isolated fragments to force a better local score.
    best = [(0., [], [])]
    for j, group in enumerate(groups, 1):
        fallback = best[j-1]
        choice = (fallback[0]-47, fallback[1], fallback[2]+['第 %d 组缺少可靠连续声，保留逐镜原声，请复听切口。'%j])
        for i in range(j):
            first, stop = groups[i][0], group[-1]+1
            frames = [c['frames'] for c in clips[first:stop]]
            fps = plan.get('fps',30)
            length = sum(frames) / fps
            for src in range(first,stop):
                clip = clips[src]
                row = rows[clip['key']]
                track = tracks[row['source']]
                anchor = clip['start'] - sum(frames[:src-first])/fps
                for score, a, wind, trim, voice, risk in _span(track, row, length, anchor):
                    # Length-weighted scores with a cost per new splice.
                    total = best[i][0] + (j-i) * score - 6
                    if total <= choice[0]:
                        continue
                    span = dict(first=first,count=stop-first,source=src,start=a,wind=wind,trim=trim)
                    note = ('第 %d 至 %d 镜连续使用第 %d 镜原片 %.3f 秒起的现场声。'
                            % (first+1,stop,src+1,a))
                    if abs(a-anchor) > .04:
                        note += '环境声跨镜延续，未逐镜同步。'
                    if voice or risk >= .4:
                        note += '检测到疑似人声，请复听语意和口型。'
                    if wind:
                        note += '已减弱风噪。'
                    choice = (total,best[i][1]+[span],best[i][2]+[note])
        best.append(choice)
    return dict(audio=best[-1][1],notes=best[-1][2])


def _audible(track, start, end):
    # 40 ms RMS observations. An isolated knock cannot rescue a silent shot.
    db = track.get('samples', {}).get('db', ())
    k = max(0, round((start-track['start'])*25))
    n = round((end-start)*25)
    levels = sorted(db[k:k+n])
    if len(levels) < max(3,n-1) or not all(map(math.isfinite, levels)):
        return False
    mid = levels[len(levels)//2]
    return mid >= -48 and levels[-1] < -0.6 and levels[len(levels)//5] >= -64


def review_design(tracks, rows, plan, talking):
    """Keep speech in sync. Bridge only neighbouring non-speaking shots within a group."""
    clips, fps = plan['clips'], plan.get('fps',30)
    issues, audio, notes = [], [], []
    locked, sources = set(talking), []
    for i, c in enumerate(clips):
        row = rows[c['key']]
        track = tracks[row['source']]
        a,b = c['start'],c['start']+c['frames']/fps
        sound = track['audio']
        lines = [l for l in sound.get('speech', ()) if _overlap(l,a,b)>.001]
        hits = [e for e in sound.get('events', ()) if _overlap(e,a,b)>.001]
        if lines or any(e['label'] in _VOICE or (e['label'] in _IMPULSE and _prob(e)>=.55) for e in hits):
            locked.add(i)
        reason = ''
        k=max(0,round((a-track['start'])*25))
        levels=track.get('samples',{}).get('db',[])[k:k+round((b-a)*25)]
        if disruptive(levels,i==0):
            reason='现场声有突发撞击或连续音量跳变'
        elif any(l['start']<a-.001 or l['end']>b+.001 for l in lines):
            reason = '剪点截断原声对白'
        elif voice_risk(track,a,b) >= .7:
            reason = '人声紧贴剪口或语句不完整'
        elif i in locked and not _audible(track,a,b):
            reason = '需要同步的现场声过轻、缺失或过载'
        if reason:
            issues.append(dict(index=i,reason=reason))
        sources.append((row,track))
    if issues:
        return dict(audio=[],notes=[],issues=issues)

    def candidate(first, stop):
        lengths = [c['frames']/fps for c in clips[first:stop]]
        multiple = stop-first>1
        if multiple and any(i in locked for i in range(first,stop)):
            return None
        best = None
        for src in range(first,stop):
            row, track = sources[src]
            # The donor always lines up to its picture. Never shift the track
            # backwards to find a disconnected ambience in another time range.
            base = clips[src]['start']-sum(lengths[:src-first])
            if base < row['low'] or base+sum(lengths)>row['high']+1e-8:
                continue
            for merit,a,wind,trim,voice,risk in _span(track,row,sum(lengths),base,synchronized=True):
                b = a + sum(lengths)
                hits = [e for e in track['audio'].get('events',()) if _overlap(e,a,b)>.001]
                if multiple and (voice or risk>=.3 or any(e['label'] in _IMPULSE for e in hits)):
                    continue
                t = a
                for seconds in lengths:
                    if not _audible(track,t,t+seconds):
                        break
                    t += seconds
                else:
                    # Retain clean synchronous sound. A bridge is useful when
                    # wind, impulses or low levels would make a splice audible.
                    score = (stop-first)*merit - 2.5 - (stop-first-1)*1.8
                    if best is None or score>best[0]:
                        span = dict(first=first,count=stop-first,source=src,start=a,
                                    wind=wind,trim=max(-2.,trim))
                        best = (score,span)
        return best

    for _, group in groupby(range(len(clips)),key=lambda i:clips[i]['group']):
        ix = list(group)
        best = {ix[0]:(0.,[])}
        support = set()
        for end in ix:
            for start in range(ix[0],end+1):
                found = candidate(start,end+1)
                if found is None:
                    continue
                support.update(range(start,end+1))
                if start not in best:
                    continue
                total = best[start][0]+found[0]
                if end+1 not in best or total>best[end+1][0]:
                    best[end+1] = (total,best[start][1]+[found[1]])
        if ix[-1]+1 not in best:
            for i in sorted(set(ix)-support) or [ix[0]]:
                reason = '无法保留口型同步的完整原声' if i in talking else '原声缺失、过轻或无法安全衔接'
                issues.append(dict(index=i,reason=reason))
            continue
        audio.extend(best[ix[-1]+1][1])
    if issues:
        return dict(audio=[],notes=[],issues=issues)
    single = [str(s['first']+1) for s in audio if s['count']==1]
    if single:
        notes.append('第 '+'、'.join(single)+' 镜使用相同入点的同期原声。')
    for span in audio:
        if span['count']>1:
            notes.append('第 %d 至 %d 镜沿用第 %d 镜的环境声，已避开识别到的人声。' %
                         (span['first']+1,span['first']+span['count'],span['source']+1))
    if any(s['wind'] for s in audio):
        notes.append('已对检测到风噪的原声减弱低频。')
    return dict(audio=audio,notes=notes,issues=[])


def transient_risk(levels):
    """Detect a short impact by its attack and recovery in 40 ms RMS bins."""
    from statistics import median
    db = list(levels)
    if len(db) < 8 or not all(math.isfinite(v) for v in db):
        return False
    center = median(db)
    for i, peak in enumerate(db):
        if peak < -46 or peak-center < 8.5:
            continue
        left, right = db[max(0,i-7):i], db[i+1:i+8]
        if len(left)<2 or len(right)<2 or peak < max(left[-1],right[0]):
            continue
        # A steep onset and recovery within 120 ms distinguish a knock from a swell.
        if peak-min(left[-2:]) < 8 or peak-min(right[:3]) < 8:
            continue
        above = peak-max(median(left),median(right))
        if above >= 10 or (above >= 8.5 and peak-max(left[-1],right[0]) >= 5):
            return True
    return False


def disruptive(db,opening=False):
    # Repeated strong attacks separated by quiet gaps cause handling noise even at normal LUFS.
    levels=list(db)
    if len(levels)<8:return False
    changes=[b-a for a,b in zip(levels,levels[1:])]
    jumps=sum(abs(d)>10 for d in changes)
    clustered=any(sum(abs(d)>10 for d in changes[j:j+22])>=3 for j in range(0,len(changes),10))
    sharp=transient_risk(levels)
    return bool(clustered or (sharp and (jumps>=2 or opening)) or
                (opening and max(changes[:25])>12 and min(changes[:25])< -12))
