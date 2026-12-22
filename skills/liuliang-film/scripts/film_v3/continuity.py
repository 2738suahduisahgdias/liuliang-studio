"""Film source planner. Times are source seconds, edits use absolute 30 fps frames.
Tracking estimates the moving focus, not a semantic identity or an eye gaze.
"""
import math
import itertools
import re
import subprocess
from pathlib import Path

import cv2
import numpy as np
from cinetic import stage

W, H, SAMPLE_CAP = 192, 108, 30
RESULT = re.compile('结果|完成|成功|成品|落定|揭晓|变化后|效果|呈现出|已出现|达成')
DETAIL = re.compile('微距|特写|近景|局部细节|细节镜头')
TYPES = {'result': '结果', 'action': '动作', 'detail': '细节'}


def _pair(a, b):
    """Estimate global affine flow, then locate independent activity."""
    p = cv2.goodFeaturesToTrack(a, 180, .012, 4)
    transform = np.eye(2, 3)
    if p is not None and len(p) >= 8:
        q, ok, err = cv2.calcOpticalFlowPyrLK(a, b, p, None, winSize=(15, 15), maxLevel=2)
        mask = (ok.ravel() == 1) & (err.ravel() < 28)
        if mask.sum() >= 8:
            m, inliers = cv2.estimateAffinePartial2D(p[mask], q[mask], ransacReprojThreshold=1.15)
            if m is not None and inliers.sum() >= 7 and inliers.mean() > .47:
                transform = m
    warped = cv2.warpAffine(a, transform, (W, H))
    valid = cv2.warpAffine(np.full_like(a, 255), transform, (W, H)) == 255
    # Low pass both sides to avoid counting resampling grain as object motion.
    diff = cv2.GaussianBlur(b, (5, 5), 1.1).astype(np.int16) - cv2.GaussianBlur(warped, (5, 5), 1.1)
    valid = cv2.erode(valid.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    valid[[0, 1, -2, -1], :] = False
    valid[:, [0, 1, -2, -1]] = False
    # Remove uniform flashes and interpolation noise. Ignore revealed borders.
    residual = np.abs(diff - np.median(diff[valid])) if valid.any() else np.zeros_like(diff)
    activity = ((residual > 21) & valid).astype(np.float32)
    points = np.array([[0, 0], [W, 0], [W, H], [0, H]], float)
    shift = np.linalg.norm(points @ transform[:, :2].T + transform[:, 2] - points, axis=1).mean()
    return activity, float(shift), float((cv2.absdiff(a, b) > 8).mean())


def _measure(frames, times):
    if len(frames) < 3:
        raise ValueError('可测帧不足，无法判断运动')
    focus, ratios, global_px, changes, detail = [], [], [], [], []
    yy, xx = np.mgrid[:H, :W]
    for i, (a, b) in enumerate(zip(frames, frames[1:])):
        if times[i+1] - times[i] > .4:
            continue
        activity, shift, changed = _pair(a, b)
        ratios.append(float(activity.mean()))
        global_px.append(shift)
        changes.append(changed)
        edge = cv2.Canny(b, 45, 95).astype(np.float32) / 255
        # A small edge prior stabilizes the activity centroid during rests.
        weights = activity + edge * .025
        if weights.sum() > 0:
            x = float(np.average(xx, weights=weights))
            y = float(np.average(yy, weights=weights))
        else:
            x, y = (focus[-1][1:] if focus else [W/2, H/2])
        t = float((times[i] + times[i+1]) / 2)
        focus.append([t, x, y])
        if t < 2:
            detail.append(float(edge.mean()))
    if len(focus) < 2:
        raise ValueError('连续采样不足')
    def boundary(rows, t):
        arr = np.asarray(rows)
        vel = (arr[-1, 1:] - arr[0, 1:]) / (arr[-1, 0] - arr[0, 0])
        pos = np.clip(arr[:, 1:].mean(0) + (t-arr[:, 0].mean()) * vel, 0, [W, H])
        return pos.round(3).tolist(), vel.round(3).tolist()
    entry, v0 = boundary(focus[:3], 0)
    exit_, v1 = boundary(focus[-3:], times[-1])
    path = [[round(t, 4), round(x/W, 5), round(y/H, 5)] for t, x, y in focus]
    # Median layout resists small title and exposure changes.
    thumb = np.median([cv2.resize(f, (16, 9), interpolation=cv2.INTER_AREA)
                       for f in frames[::max(1, len(frames)//9)]], axis=0)
    return dict(path=path, entry=entry, exit=exit_, velocityIn=v0, velocityOut=v1,
                method='独立变化重心和边缘估计，192×108；速度为像素/秒',
                change=float(np.mean(changes)), independent=float(np.mean(ratios)),
                active=float(np.mean(np.asarray(ratios) > .0015)), cameraPx=float(np.mean(global_px)),
                openingMotion=float(np.mean([r for r, p in zip(ratios, focus) if p[0] < 2])),
                edgeDensity=float(np.mean(detail)), layout=thumb.astype(np.uint8).flatten().tolist())


def _sample(file, start, end, crop=None):
    duration = end-start
    hz = min(SAMPLE_CAP, max(8, math.ceil(5/duration)))
    spans = [(0, duration)] if duration <= 9 else [(0, 2), (duration/2-.75, 1.5), (duration-2, 2)]
    frames, times = [], []
    for offset, length in spans:
        vf = f'fps={hz},scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,format=gray'
        if crop:vf='crop='+':'.join(str(v) for v in crop)+','+vf
        args = ['ffmpeg', '-nostdin', '-v', 'error', '-threads', '2', '-ss', str(start+offset),
                '-i', file, '-map', '0:v:0', '-t', str(length), '-vf', vf, '-f', 'rawvideo', '-']
        data = subprocess.check_output(args, timeout=60, stderr=subprocess.PIPE)
        samples = np.frombuffer(data, dtype=np.uint8).reshape(-1, H, W)
        if len(samples) < max(3, int(length*hz)-1):
            raise ValueError('解码帧数不足')
        frames.extend(samples)
        times.extend(offset + n/hz for n in range(len(samples)))
    return _measure(frames, times)


def _risk(track):
    if track['change'] < .001:
        return '静止画面'
    if track['independent'] < .0015 or track['active'] < .10:
        return '整体平移或缩放，独立运动不足' if track['cameraPx'] > .2 else '静止或仅局部微变'
    return ''


def _repeat(left, right):
    a, b = [np.asarray(c['tracking']['layout'], dtype=float) for c in (left, right)]
    return np.abs(a-b).mean() < 3 or (min(a.std(), b.std()) > 8 and
            np.abs((a-a.mean())-(b-b.mean())).mean() < 4.5)


def _join(prev, cur, mode, fps):
    if not prev:
        return dict(mode='opening', penalty=0)
    a, b = prev['tracking'], cur['tracking']
    def project(p, v):
        return lambda t: [np.asarray(p) + t*np.asarray(v)]
    result = stage.handoff(project(a['exit'], a['velocityOut']),
                           project(b['entry'], b['velocityIn']), 0, fps=fps)
    v, w = np.asarray(a['velocityOut']), np.asarray(b['velocityIn'])
    reverse = min(np.linalg.norm(v), np.linalg.norm(w)) > 12 and float(v@w) < 0
    cost = min(5, result['max_px']/22) + min(3, result['max_velocity_change']*.65) + 2*reverse
    return dict(result, mode=mode, reverse=bool(reverse), resolution=[W, H],
                penalty=round(float(cost), 4) if mode == 'match' else 0)


def _observed(c):
    # Keep user-supplied notes strictly separate from machine observations.
    sources = [(o['origin'], o.get('until', math.inf), o['visual'], '原片观察')
               for o in c['observations']]
    if c.get('sourceNote'):
        sources.append((0, math.inf, c['sourceNote'], '人工提供'))
    for origin, until, visual, provenance in sources:
        spans = list(re.finditer(r'(\d+(?:\.\d+)?)\s*(?:秒)?[–—~至-]\s*(\d+(?:\.\d+)?)\s*秒', visual))
        for j, span in enumerate(spans):
            lo, hi = origin + float(span[1]), origin + float(span[2])
            yield lo, hi, visual[span.end():spans[j+1].start() if j+1 < len(spans) else None], provenance
        if not spans:
            yield origin, until, visual, provenance


def _options(c):
    # A result or close-up needs evidence in the actual opening window.
    track = c['tracking']
    evidence = {}
    for lo, hi, text, provenance in _observed(c):
        if lo >= min(c['sourceIn']+2, c['sourceOut']) or hi <= c['sourceIn']:
            continue
        text = re.sub(r'(?:没有|无|未见|未出现|缺少|不含|未完成)[^。；，,]*', '', text)
        for key, pattern in [('result', RESULT), ('detail', DETAIL)]:
            if pattern.search(text):
                evidence.setdefault(key, provenance)
    choices = {}
    if track['openingMotion'] > .0015:
        choices['action'] = (min(8, 90*track['openingMotion']), '开头两秒内检测到独立运动')
    if 'result' in evidence:
        choices['result'] = (6, evidence['result']+'包含结果线索，需复核实际首帧')
    if 'detail' in evidence:
        choices['detail'] = (4+min(4, 40*track['edgeDensity']), evidence['detail']+'包含近景或细节线索')
    return choices


def _candidates(cfg, videos, line, start, stop, continuous, music, cache, index):
    from creation import rank, semantic_points, overlap
    duration = stop-start
    ranked = []
    design=cfg.get('shotDesigns') or []
    take=design[index-1].get('take') if design else None
    if take is not None:
        if continuous:
            raise ValueError('连续同期镜头不能另指定原片区间')
        inputs=cfg.get('video') or [v['file'] for v in videos]
        if (not isinstance(take,dict) or type(take.get('video')) is not int
                or not 1<=take['video']<=len(inputs) or type(take.get('start')) not in (int,float)
                or not math.isfinite(take['start'])):
            raise ValueError('take 须指定从 1 开始的原片序号 video 与有限秒数 start')
        file=Path(inputs[take['video']-1]).resolve()
        videos=[v for v in videos if Path(v['file']).resolve()==file]
        if len(videos)!=1:
            raise ValueError('指定原片未入库或与其他文件重复')
    for d in videos:
        if take is not None:
            a=float(take['start'])
            b=a+duration
            if a<d['start'] or b>d['end']+1e-6:
                raise ValueError(f'第 {index} 镜指定原片时码越界')
            obs=[o for o in d['observations'] if o['origin']<b and o.get('until',d['end'])>a]
            peak=next((t for t in d['motion'] if a<=t<b),a)
            pick=dict(sourceIn=a,sourceOut=b,peak=peak,score=100,observations=obs,mode=d['mode'],pinned=True)
        elif continuous:
            a, b = d['start']+start, d['start']+stop
            if b > d['end']+.02:
                raise ValueError('同源连续镜头长度不足')
            obs = [o for o in d['observations'] if o['origin'] < b and o.get('until', d['end']) > a]
            peak = next((t for t in d['motion'] if a <= t < b), a)
            pick = dict(sourceIn=a, sourceOut=b, peak=peak, score=100, observations=obs, mode=d['mode'])
        else:
            pick = rank(d, line+' '+cfg.get('intent', ''), duration)
            if not pick:
                continue
            peak = start+pick['peak']-pick['sourceIn']
            beats = [t for t in semantic_points(music)+(music or {}).get('accents', [])
                     if start <= t < stop and abs(t-peak) < .14]
            delta = peak-min(beats, key=lambda t: abs(t-peak)) if beats else 0
            if d['start'] <= pick['sourceIn']+delta and pick['sourceOut']+delta <= d['end']:
                for k in ('sourceIn', 'sourceOut'):
                    pick[k] = round(pick[k]+delta, 5)
        base = dict(pick, file=d['file'], sha=d['sha'], audio=d['audio'])
        if d.get('sourceNote'):
            base.update(sourceNote=d['sourceNote'], noteOrigin='人工提供')
        ranked.append(base)
        if index == 1 and not continuous and take is None:
            # Optional second take: enter just before the observed peak. Do not
            # move a synced take or leave the observed source window.
            o = next(iter(base['observations']), {})
            low = max(d['start'], o.get('origin', d['start']))
            high = min(d['end'], o.get('until', d['end'])) - duration
            early = max(low, min(high, base['peak']-min(.18, duration*.12)))
            if low <= early <= high and abs(early-base['sourceIn']) >= .18 and early <= base['peak'] < early+duration:
                ranked.append(dict(base, sourceIn=round(early, 5), sourceOut=round(early+duration, 5)))
            # In a time-coded observation, try the first supported detail and
            # payoff separately even if the motion peak falls elsewhere.
            tried = set()
            for lo, hi, text, _ in _observed(base):
                kind = 'detail' if DETAIL.search(text) else 'result' if RESULT.search(text) else None
                if kind is None or kind in tried or not low <= lo <= high or hi <= lo:
                    continue
                if min(abs(lo-at) for at in (early, base['sourceIn'])) < .18:
                    continue
                peaks = [t for t in d['motion'] if lo <= t < lo+duration]
                if not peaks:
                    continue
                ranked.append(dict(base, sourceIn=round(lo,5), sourceOut=round(lo+duration,5),
                                   peak=min(peaks, key=lambda t:abs(t-base['peak']))))
                tried.add(kind)
    for c in ranked:
        if not c.get('sourceNote'):
            continue
        note=' '.join(text.strip() for lo,hi,text,who in _observed(c)
                      if who=='人工提供' and lo<c['sourceOut'] and hi>c['sourceIn'])
        c['noteScore']=round(32*overlap(line,note),4) if note and not continuous else 0
        c['score']+=c['noteScore']
        c['actionNote']=note
        c['noteReview']='需按所选原片时码核实，人工备注不能代替画面观察'
    ranked.sort(key=lambda c: -c['score'])
    usable, rejected = [], []
    for c in ranked:
        key = (c['sha'], c['sourceIn'], c['sourceOut'])
        try:
            if key not in cache:
                if cfg.get('scene3D'):
                    src=next(v['video'] for v in videos if v['sha']==c['sha'])
                    w,h=src['width'],src['height']
                    x,y,scale=cfg['scene3D']['sourceView']
                    cw,ch=round(h*scale*1.419),round(h*scale)
                    box=(cw,ch,round(w*x-cw/2),round(h*y-ch/2))
                    if min(box)<0 or box[2]+cw>w or box[3]+ch>h:raise ValueError('物理屏幕取景越界')
                    cache[key]=_sample(c['file'],*key[1:],box)
                    cache[key]['innerSourceCrop']=list(box)
                else:cache[key] = _sample(c['file'], *key[1:])
            c['tracking'] = cache[key]
            risk = _risk(c['tracking'])
            if risk:
                raise ValueError(risk)
            usable.append(c)
        except (ValueError, subprocess.SubprocessError) as err:
            rejected.append(f"{Path(c['file']).name} {err}")
    if not usable:
        raise ValueError(f'第 {index} 镜缺可用动态原片，' + ('，'.join(rejected[:5]) or '缺少足够时长的匹配区间'))
    return usable


def select(cfg, records, lines, edges, continuous, music):
    """Bounded joint search. Keep separate complete paths for competing openings."""
    videos = [r for r in records if r['role'] == 'video']
    if not videos or len(edges) != len(lines)+1 or not lines:
        raise ValueError('原片或时轴不完整')
    if continuous and len(videos) != 1:
        raise ValueError('连续剪辑只接受同一条原片')
    notes = cfg.get('sourceNotes')
    if notes is not None:
        inputs = cfg.get('video') or [v['file'] for v in videos]
        if not isinstance(notes, list) or len(notes) != len(inputs) or any(not isinstance(s, str) for s in notes):
            raise ValueError('sourceNotes 按 video 顺序每条原片提供一条人工观察，缺项填空字符串')
        by_path = {str(Path(file).resolve()): note.strip() for file, note in zip(inputs, notes)}
        if any(str(Path(v['file']).resolve()) not in by_path for v in videos):
            raise ValueError('人工观察与原片路径无法对应')
        videos = [dict(v, sourceNote=by_path[str(Path(v['file']).resolve())]) for v in videos]
    requested = cfg.get('opening', 'auto') or 'auto'
    requested = {v:k for k,v in TYPES.items()}.get(requested, requested)
    if requested not in (*TYPES, 'auto'):
        raise ValueError('opening 仅支持 auto / result / action / detail')
    jumps = set(cfg.get('jumpCuts') or [])
    if any(type(n) is not int or n < 2 or n > len(lines) for n in jumps) or (continuous and jumps):
        raise ValueError('jumpCuts 须指定非连续剪辑中第 2 镜起的入镜编号')
    fps = cfg.get('fps', 30)
    if not math.isfinite(fps) or fps <= 0 or edges[0] != 0 or any(a >= b for a,b in zip(edges,edges[1:])):
        raise ValueError('时轴必须从零连续递增，帧率须为正')
    if cfg.get('shotDesigns') and len(cfg['shotDesigns'])!=len(lines):
        raise ValueError('逐镜设计与锁定文案行数不一致')
    cache = {}
    choices = [_candidates(cfg, videos, line, edges[i]/fps, edges[i+1]/fps,
                           continuous, music, cache, i+1) for i, line in enumerate(lines)]
    # Cache pairwise comparisons across beam paths; never reuse measurements
    # for another file or a different in/out interval.
    repeated, joins = {}, {}
    def repeat(left, right):
        key = (id(left['tracking']), id(right['tracking']))
        if key not in repeated:
            repeated[key] = _repeat(left, right)
        return repeated[key]
    paths = [(0., [], frozenset())]
    for i, row in enumerate(choices):
        next_paths = []
        mode = 'continuous' if continuous else ('jump' if i+1 in jumps else 'match')
        for score, clips, used in paths:
            for c in row:
                if not continuous and (c['sha'] in used or any(repeat(old, c) for old in clips)):
                    continue
                prev = clips[-1] if clips else None
                pair = (id(prev['tracking']) if prev else None, id(c['tracking']), mode)
                if pair not in joins:
                    joins[pair] = _join(prev, c, mode, fps)
                join = joins[pair]
                next_paths.append((score+c['score']-join['penalty'], clips+[dict(c, join=join)], used | {c['sha']}))
        if not next_paths:
            raise ValueError(f'第 {i+1} 镜缺少不重复原片或构图，请补充其他机位')
        # Preserve competing first shots and discard equivalent futures.
        paths, seen, counts = [], set(), {}
        for state in sorted(next_paths, key=lambda p: -p[0]):
            _, seq, used = state
            first = (seq[0]['sha'], seq[0]['sourceIn'])
            key = (first, used, seq[-1]['sha'])
            if key in seen or counts.get(first, 0) >= 12:
                continue
            seen.add(key)
            paths.append(state)
            counts[first] = counts.get(first, 0)+1
            if len(paths) >= 96:
                break
    ranked, solutions = [], {}
    # Assign unique intervals. One take cannot count as three opening ideas.
    pools = {kind: {} for kind in TYPES}
    for score, seq, _ in paths:
        first = seq[0]
        key = (first['sha'], first['sourceIn'])
        for kind, (bonus, reason) in _options(first).items():
            pools[kind].setdefault(key, (score + bonus, seq, reason))
    combinations = itertools.product(*[
        sorted(pool, key=lambda k: -pool[k][0])[:3] + [None] for pool in pools.values()])
    def objective(keys):
        real = [k for k in keys if k is not None]
        if len(real) != len(set(real)):
            return (-1, -1, -math.inf)
        values = {t: pools[t][k][0] for t,k in zip(TYPES, keys) if k is not None}
        return (requested in values, len(real), sum(values.values()))
    best = max(combinations, key=objective)
    for (kind, label), key in zip(TYPES.items(), best):
        if key is None:
            ranked.append(dict(type=kind, label=label, available=False, reason='缺少首镜证据或可衔接的不重复区间'))
            continue
        score, seq, reason = pools[kind][key]
        c = seq[0]
        solutions[kind] = seq
        ranked.append(dict(type=kind, label=label, available=True, score=round(score, 4),
                           file=c['file'], sourceIn=c['sourceIn'], sourceOut=c['sourceOut'], reason=reason))
    ranked.sort(key=lambda r: -r.get('score', -math.inf))
    chosen = ranked[0]['type'] if requested == 'auto' and solutions else requested
    if chosen == 'auto':
        chosen = 'continuous' if continuous else 'base'
        solutions[chosen] = paths[0][1]
    if chosen not in solutions:
        raise ValueError(f'开场「{TYPES[chosen]}」缺少可核实候选，保留原稿与原声')
    seq = solutions[chosen]
    for c, row in zip(seq, choices):
        c['candidates'] = [dict(file=v['file'], start=v['sourceIn'], end=v['sourceOut'],
                                score=v['score'], independent=v['tracking']['independent']) for v in row]
    seq[0]['openings'] = ranked
    seq[0]['opening'] = chosen
    return seq


def check(shots):
    if not shots:
        raise ValueError('缺少镜头')
    seen = []
    for i, s in enumerate(shots, 1):
        c = s['clip']
        if not c.get('tracking') or len(c['tracking'].get('path', [])) < 2:
            raise ValueError(f'第 {i} 镜缺少运动实测')
        risk = _risk(c['tracking'])
        if risk:
            raise ValueError(f'第 {i} 镜 {risk}')
        prev = seen[-1] if seen else None
        if c['join']['mode'] == 'continuous':
            if not prev or c['sha'] != prev['sha'] or abs(prev['sourceOut']-c['sourceIn']) > .001:
                raise ValueError('连续段原片或时码发生变化')
        elif any(c['sha'] == old['sha'] or _repeat(old, c) for old in seen):
            raise ValueError(f'第 {i} 镜重复来源或构图')
        seen.append(c)
    return True
