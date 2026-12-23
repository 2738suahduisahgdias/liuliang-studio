#!/usr/bin/env python3
"""Convert a liuliang.brief.v1 dialogue handoff into a proposed koubo.py CSV only."""
import argparse
import csv
import json
import subprocess
from decimal import Decimal
from fractions import Fraction
from pathlib import Path


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def number(value, label):
    require(type(value) in (int, Decimal) and Decimal(value).is_finite()
            and 0 <= value < 10**10, f'{label} 必须是非负有限数字')
    return Fraction(value)


def probe(source):
    require(source.is_file(), '本机原片不存在')

    def read(*flags):
        cmd = ['ffprobe', '-v', 'error', '-of', 'json', *flags, str(source.absolute())]
        return json.loads(subprocess.check_output(cmd))

    streams = read('-show_streams')['streams']
    video, audio = ([s for s in streams if s['codec_type'] == k] for k in ('video','audio'))
    require(len(video) == len(audio) == 1, '需恰好一条视频和一条原声轨')
    v, a = video[0], audio[0]
    rotations = [v.get('tags', {}).get('rotate', 0)]
    rotations += [s.get('rotation', 0) for s in v.get('side_data_list', [])]
    require(all(Fraction(str(x)) == 0 for x in rotations), '请先处理原片方向，不能导入旋转视频')
    require(all(Fraction(s['start_time']) == 0 for s in (v, a)), '原声和视频均须从零开始')
    fps = Fraction(v['avg_frame_rate'])
    require(fps.denominator == 1 and 1 <= fps <= 240 and Fraction(v['r_frame_rate']) == fps,
            '仅支持 1 至 240 的整数恒定帧率')
    fps = int(fps)
    packets = read('-select_streams','v:0','-show_entries','packet=pts,duration')['packets']
    step = 1 / (fps * Fraction(v['time_base']))
    n = len(packets)
    require(n and int(v.get('nb_frames', n)) == n and step >= 1, '无法确认视频帧数')
    for i, p in enumerate(sorted(packets, key=lambda item: item['pts'])):
        require(abs(p['pts'] - i*step) <= Fraction(1, 2)
                and p['duration'] > 0 and abs(p['duration'] - step) < 1,
                f'第 {i} 帧显示时码或帧长不符，不能按恒定帧率映射')
    require(abs(Fraction(v['duration']) - Fraction(n, fps)) <= Fraction(1, 1000),
            '视频时长与实际帧数不符')
    return fps, n, Fraction(a['duration']) + Fraction(1, int(a['sample_rate']))


def convert(brief, source):
    require(isinstance(brief, dict) and brief.get('schema') == 'liuliang.brief.v1'
            and brief.get('owner') == 'liuliang-koubo-edit'
            and brief.get('role') == '自媒体创作者'
            and brief.get('clock') == 'seconds, out exclusive', '只接受「刘量 · AI 视频剪辑工作台」的单源真人口播秒制交接单')
    clips = brief.get('clips')
    require(isinstance(clips, list) and clips, '交接单无剪辑段')
    for i, clip in enumerate(clips, 1):
        require(isinstance(clip, dict) and clip.get('example') is False, f'第 {i} 段为示例或缺少来源标记')
        require(clip.get('source') == source.name, f'第 {i} 段文件名不符或来自多源')
    fps, frames, audio_end = probe(source)
    limit = Fraction(frames, fps)
    elapsed = Fraction(0)
    cursor = 0
    rows = []
    for i, clip in enumerate(clips, 1):
        duration, start, end, at = [number(clip[k], f'第 {i} 段 {k}') for k in ('duration','in','out','at')]
        require(abs(duration - limit) <= Fraction(1, 1000) and duration == clips[0]['duration'],
                f'第 {i} 段源时长与文件或前段不符')
        require(start < end <= duration and end - start >= Fraction(1, 20),
                f'第 {i} 段越界、空段或短于网页最小间隔 0.05 秒')
        require(abs(at-elapsed) <= Fraction(1, 1000000), f'第 {i} 段 at 不连续')
        # Round half up, independently at both source boundaries. No cumulative drift.
        lo, hi = (int(t*fps + Fraction(1,2)) for t in (start, end))
        require(0 <= lo < hi <= frames and Fraction(hi,fps) <= audio_end,
                f'第 {i} 段取整后为空或超出原片声画')
        dst = cursor + hi-lo
        errors = [f'{float((Fraction(n,fps)-t)*1000):+.4f}' for n,t in ((lo,start),(hi,end))]
        rows.append([i, f'f{cursor}', f'f{dst}', f'f{lo}', f'f{hi}', *errors])
        elapsed += end-start
        cursor = dst
    return fps, rows


def main():
    p = argparse.ArgumentParser(description='读取「刘量 · AI 视频剪辑工作台」的单源口播交接单，仅生成候选 CSV，不渲染')
    p.add_argument('brief', type=Path)
    p.add_argument('source', type=Path)
    p.add_argument('--out', type=Path, required=True)
    args = p.parse_args()
    try:
        require(args.out.suffix.lower() == '.csv' and not args.out.exists(), '请指定尚不存在的 CSV 路径')
        data = json.loads(args.brief.read_text(encoding='utf-8-sig'), parse_float=Decimal)
        fps, rows = convert(data, args.source)
        with args.out.open('x', encoding='utf-8-sig', newline='') as out:
            writer = csv.writer(out)
            writer.writerow(['段落','净剪入','净剪出','原片入','原片出','原片入误差ms','原片出误差ms'])
            writer.writerows(rows)
        for r in rows:
            print(f'第 {r[0]} 段原片 [{r[3]}, {r[4]})，入出取整误差 {r[5]} / {r[6]} ms')
        print(f'{len(rows)} 段，{fps} fps，共 {rows[-1][2][1:]} 帧。请按原速复听每处剪口，确认完整语句、停顿和尾音。')
        print('只转换剪点，保留交接单供核对制作要求、画幅和效果。未渲染。')
    except (ValueError, ArithmeticError, OSError, KeyError, TypeError, subprocess.CalledProcessError) as err:
        p.error(f'拒绝转换，{err}')


if __name__ == '__main__':
    main()
