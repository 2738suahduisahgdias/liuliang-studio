#!/usr/bin/env python3
"""Execute liuliang-review on a new, private job directory. No render or publication."""
import argparse
from fractions import Fraction
import hashlib
import json
import os
from pathlib import Path
import subprocess as sp
import sys

SCRIPTS = Path(os.environ['LIULIANG_SKILLS']) / 'liuliang-review/scripts'


def load(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def save(path, obj):
    with path.open('x', encoding='utf-8') as out:
        json.dump(obj, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write('\n')


def signature(path):
    st = path.stat()
    return st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns


def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as src:
        for chunk in iter(lambda: src.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def run(command, log, expected=(0,)):
    # Keep stderr in the job, with no private filenames in the browser response.
    with log.open('xb') as err:
        p = sp.run(command, cwd=SCRIPTS, stdin=sp.DEVNULL, stdout=sp.PIPE, stderr=err)
    if p.returncode not in expected:
        raise ValueError(f'{log.stem}执行失败，退出码 {p.returncode}，详见本机 {log.name}')
    return p.stdout


def bound(value):
    s, e = map(int, value.split(':'))
    if not 0 <= s < e:
        raise ValueError('授权帧范围应为零基、含入点不含出点，例如 0:120')
    return s, e


def relative_frame(t, video, fps):
    return int(round((t - video['first_sec']) * float(fps)))


def packet_check(movies, frames, reencode, allowed, result, root):
    """Compare H.264/HEVC packet payloads in presentation order, independent of DTS."""
    start, end = bound(reencode)
    if end > frames or any(s < start or e > end for s, e in allowed):
        raise ValueError('重编码区间须落在片内并包含所有可改画面')
    def probe(source, key):
        cmd = ['ffprobe','-v','error','-protocol_whitelist','file','-select_streams','V:0',
               '-show_entries','packet=pts,data_hash','-show_data_hash','sha256','-of','json',source]
        data = json.loads(run(cmd, root/f'视频包{key}.log'))['packets']
        if len(data) != frames or len({x.get('pts') for x in data}) != frames or any(
                type(x.get('pts')) is not int or not x.get('data_hash') for x in data):
            raise ValueError('无法将压缩包与每个显示帧一一对应')
        return [x['data_hash'] for x in sorted(data, key=lambda x:x['pts'])]
    a, b = [probe(m,k) for m,k in zip(movies,'AB')]
    changed = [i for i in range(frames) if a[i] != b[i]]
    outside = [i for i in changed if not start <= i < end]
    padding = [i for i in range(start,end) if not any(s <= i < e for s,e in allowed)]
    result['packet_check'] = dict(reencode=[start,end], changed_packets=len(changed),
                                  locked_packets=frames-(end-start), changed_outside=len(outside),
                                  outside_examples=outside[:10], padding_frames=len(padding),
                                  padding_reencoded=sum(a[i]!=b[i] for i in padding))
    if outside:
        result['errors'].append(f'重编码范围外有 {len(outside)} 个视频包变化，首处为第 {outside[0]} 帧')
    if padding:
        result['warnings'].append(f'帧组边界含 {len(padding)} 帧缓冲，允许编码差异，需另看原分辨率接缝')


def compare(scan, args, result):
    base, edit = (m['video'] for m in scan['media'])
    cmp = scan['compare']
    errors, warnings = result['errors'], result['warnings']
    # B-frames alter packet order on re-encode. Display PTS, not DTS, drive viewing.
    display_equal = all(base.get(key) == edit.get(key) for key in
                        ('frames', 'first_sec', 'display_pts_sha256', 'end_sec'))
    if not display_equal or cmp['unaligned'] or base['non_increasing']:
        errors.append('两版显示时间戳、总帧数或结束时间不一致，无法按同一播放时钟验收')
    if not all(base.get(k) == edit.get(k) for k in ('width', 'height', 'side_data_list')):
        errors.append('两版分辨率或显示方向不一致')
    if any(base.get(k) != edit.get(k) for k in
           ('color_range', 'color_space', 'color_transfer', 'color_primaries', 'sample_aspect_ratio')):
        warnings.append('编码色彩或像素比例标记发生变化，需用原分辨率核对')
    tracks = cmp['audio']
    same_tracks = bool(tracks) and cmp['audio_count_equal']
    locks = {k: same_tracks and all(track[k] for track in tracks)
             for k in ('pcm_equal', 'timing_equal', 'packets_equal')}
    result.update(display_pts_equal=display_equal, audio_equal=all(locks.values()),
                  audio_checks=locks, video_packets_timing_equal=cmp['video_timing_equal'],
                  unaligned=cmp['unaligned'], alignment=cmp['alignment'])
    if not same_tracks:
        errors.append('音轨缺失或轨道数改变')
    for key, label in [('pcm_equal', '解码波形或声道'), ('timing_equal', '音频时码'),
                       ('packets_equal', '音频包或编码配置')]:
        if same_tracks and not locks[key]:
            errors.append(label + '与基线不一致')
    if not display_equal or cmp['unaligned']:
        return
    intervals = sorted(cmp['changes'] + cmp['short'], key=lambda item: item['start'])
    result['changes'] = intervals
    result['matched_frames'] = sum(x['matched_frames'] for x in intervals)
    if cmp['short']:
        warnings.append(f"有 {len(cmp['short'])} 处仅一两帧的变化，请逐帧复看")
    allowed = sorted(bound(span) for span in args.allow_frames)
    if not allowed:
        if not intervals:
            warnings.append('两版未检出达到阈值的画面差异，未指定预期改动范围')
        else:
            warnings.append('未指定授权区间，列出变化位置供复核')
        return
    result['allowed_frames'] = allowed
    # Only map seconds back to frame indices for an established constant frame rate.
    fps = Fraction(args.fps or edit['avg_frame_rate'])
    if fps <= 0 or edit['variable_steps'] or abs(edit['frames']/float(fps) -
                                                (edit['end_sec'] - edit['first_sec'])) > .001:
        errors.append('授权帧区间需要恒定帧率和准确的整片时基')
        return
    for i, (s,e) in enumerate(allowed):
        if e > edit['frames'] or (i and s < allowed[i-1][1]):
            errors.append('授权帧区间重叠或越界')
            return
    covered = set()
    for item in intervals:
        first, end = (relative_frame(item['b'][k], edit, fps) for k in ('start', 'end'))
        item['frame_range'] = [first, end]
        for j, (s,e) in enumerate(allowed):
            if s <= first < end <= e:
                covered.add(j)
                break
        else:
            errors.append(f'第 {first} 至 {end-1} 帧的差异超出授权区间')
    for j,(s,e) in enumerate(allowed):
        if j not in covered:
            errors.append(f'授权第 {s} 至 {e-1} 帧内未检出独立变化，需核对实际合成')


def inspect(scan, cut, args, result):
    errors, warnings = result['errors'], result['warnings']
    movie = scan['media'][-1]
    v = movie['video']
    result.update(scan_id=scan['scan_id'], report='审片/审片单.html', scan='审片/初检.json',
                  frames=v['frames'], fps=v['avg_frame_rate'], seconds=cut['seconds'],
                  width=v['width'], height=v['height'], decoded=cut['decode_ok'],
                  min_frame_ms=cut['min_ms'], max_frame_ms=cut['max_ms'],
                  bad_intervals=cut['bad_intervals'], missing_pts=cut['missing_pts'],
                  variable_steps=v['variable_steps'], holds=v['holds'], audio=[])
    errors.extend(cut['issues'])
    if movie['other_video_count']:
        errors.append('含其他活动画面轨，需指定验收轨')
    if not cut['decode_ok'] or cut['frames'] != v['frames'] or v['non_increasing']:
        errors.append('未完整解码，或两次独立探测的帧数与时码不符')
    if args.frames is not None and args.frames != v['frames']:
        errors.append(f"帧数不符，预期 {args.frames}，实际 {v['frames']}")
    if v['variable_steps']:
        warnings.append('显示帧间隔并非恒定，需区分变帧率和卡顿')
    if v['holds']:
        warnings.append(f"有 {len(v['holds'])} 处近静止画面，请确认定格意图")
    if cut['last_duration_estimated']:
        warnings.append('末帧时长为估算')
    if cut['seconds'] is None or abs(cut['seconds'] - (v['end_sec'] - v['first_sec'])) > .002:
        errors.append('逐帧测得时长与轨道时间范围不符')
    if not movie['audio'] and '缺少音轨' not in errors:
        errors.append('缺少音轨')
    for i, a in enumerate(movie['audio'], 1):
        audio_start = float(a.get('start_time', 0))-float(movie['format'].get('start_time', 0))
        rate = int(a['sample_rate'])
        decoded_duration = a['samples']/rate
        audio_end = audio_start + float(a.get('duration', decoded_duration))
        result['audio'].append(dict(track=i, channels=a['channels'], sample_rate=rate,
                                    start=round(audio_start,6), end=round(audio_end,6),
                                    peak_dbfs=a['peak_dbfs'], quiet=a['quiet_pcm'],
                                    pcm_sha256=a['pcm_f32le_sha256']))
        if a['peak_dbfs'] <= -60:
            errors.append(f'音轨 {i} 全片近静音')
        if a['peak_dbfs'] >= 0:
            warnings.append(f'音轨 {i} 采样峰值达到 0 dBFS，请复听是否失真')
        if a['quiet_pcm']:
            warnings.append(f"音轨 {i} 有 {len(a['quiet_pcm'])} 处持续至少半秒的近静音窗口")
        offsets = (abs(audio_start - v['first_sec']), abs(audio_end - v['end_sec']),
                   abs(audio_start + decoded_duration - v['end_sec']))
        if max(offsets) > .100:
            errors.append(f'音轨 {i} 起止或实际解码长度与画面相差超过 100 毫秒')
    if args.baseline:
        compare(scan, args, result)


def perform(args, root, result):
    candidate = root/'待审.mp4'
    output = root/'审片'
    if output.exists():
        raise ValueError('审片目录已存在，请在新任务目录复验')
    if candidate.is_symlink() or not candidate.is_file():
        raise ValueError('待审.mp4 需要为任务内本地普通文件')
    movies = [candidate]
    if args.baseline:
        base = Path(args.baseline).resolve(strict=True)
        if not base.is_file() or base.samefile(candidate):
            raise ValueError('基线应为单独的本地视频文件')
        movies.insert(0, base)
    elif args.allow_frames or args.reencode_frames:
        raise ValueError('指定授权改画范围或重编码范围需要基线')
    if args.reencode_frames and not args.allow_frames:
        raise ValueError('验证重编码范围时须同时指定授权改画范围')
    signatures = [signature(path) for path in movies]
    print('刘量审片正在逐帧扫描与核对音轨',flush=True)
    run([sys.executable, '-B', SCRIPTS/'review.py','scan', *movies, '--out', output], root/'初检.log')
    scan = load(output/'初检.json')
    if len(scan['media']) != len(movies):
        raise ValueError('实际扫描的素材数量与本次任务不符')
    print('正在独立复核帧时间和完整解码',flush=True)
    cmd = [sys.executable, '-B', SCRIPTS/'check_cut.py', candidate, '--require-audio']
    if args.fps:
        cmd.extend(['--fps', args.fps])
    cut = json.loads(run(cmd, root/'解码复核.log', expected=(0,1)))
    save(output/'解码复核.json', cut)
    inspect(scan, cut, args, result)
    if args.reencode_frames and result.get('display_pts_equal'):
        packet_check(movies, result['frames'], args.reencode_frames,
                     result['allowed_frames'], result, root)
    result['sha256'] = sha(candidate)
    if signatures != [signature(path) for path in movies]:
        raise ValueError('复核期间输入发生变化，旧结果无效')
    if not (output/'审片单.html').stat().st_size:
        raise ValueError('未生成可回放的审片单')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('jobroot',type=Path)
    ap.add_argument('--baseline',type=Path)
    ap.add_argument('--frames',type=int)
    ap.add_argument('--fps',help='仅要求固定帧率时指定，如 30 或 30000/1001')
    ap.add_argument('--allow-frames',action='append',default=[],metavar='A:B',
                    help='仅双片，指定预期改动范围，含入不含出，可重复')
    ap.add_argument('--reencode-frames',metavar='A:B',
                    help='仅双片，指定整帧组允许重编码范围，区间外逐包核对画面负载')
    args=ap.parse_args()
    root=args.jobroot.resolve(strict=True)
    dst=root/'审片结果.json'
    if dst.exists() or dst.is_symlink():
        sys.exit('审片结果已存在，请使用新的任务目录')
    result=dict(schema='liuliang.quality.v1', skill='liuliang-review', passed=False,
                mode='pair' if args.baseline else 'single', changes=[], errors=[], warnings=[],
                threshold='缩图 192×108 或 108×192。亮度平均绝对差达 1.6、0.4% 亮度差达 20、色度平均差达 1.4 或 0.6% 色度差达 15 均标记。相隔不足 160 毫秒合组。',
                scope='技术预检。缩图差异可能漏掉小字或轻微调整，近静止和静音不等同故障。未人工连续看听，不能判定口型、语义、字幕、审美或发布资格。')
    try:
        perform(args,root,result)
    except Exception as exc:
        result['errors'].append(str(exc)[:550] or type(exc).__name__)
    result['passed']=not result['errors']
    if result['passed']:
        result['summary']=f"技术检查通过，共 {result['frames']} 帧，{result['seconds']:.3f} 秒"
        if args.baseline:
            result['summary']+=f"，音轨和显示时间一致，检出 {len(result['changes'])} 处画面差异"
    else:
        result['summary']='技术检查未通过。'+'。'.join(result['errors'][:3])
    tmp=dst.with_suffix('.json.part')
    save(tmp,result)
    os.replace(tmp,dst)
    print(result['summary'],flush=True)
    return 0 if result['passed'] else 1


if __name__=='__main__':
    sys.exit(main())
