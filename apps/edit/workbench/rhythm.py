#!/usr/bin/env python3
"""Plan picture cuts inside one editable CFR interval. No media or audio edits."""
import argparse
import json
from fractions import Fraction
from pathlib import Path


def check(ok, message):
    if not ok:
        raise ValueError(message)


def span(pair, name):
    check(isinstance(pair, list) and len(pair) == 2 and
          all(type(n) is int for n in pair) and 0 <= pair[0] < pair[1],
          name + ' 需要非负整数帧 [入点, 出点)，出点须更大')
    return pair


def divide(total, weights, low, high):
    """Reserve the ending first, then round the short cuts within feasible bounds."""
    # As the end grows, it can absorb more frames and allow longer lead-ins.
    a = max(low[-1], max(low[:-1]) + 1)
    check(a <= high[-1], f'末镜至少需 {a} 帧才能长于铺垫，实际仅有 {high[-1]} 帧可用，请换镜或保留原剪')
    minimum = sum(low[:-1]) + a
    maximum = high[-1] + sum(min(h, high[-1] - 1) for h in high[:-1])
    check(total >= minimum, f'可改时段只有 {total} 帧，至少需 {minimum} 帧，差 {minimum-total} 帧。保留原剪或重选素材，勿截断必留内容')
    check(total <= maximum, f'可改时段有 {total} 帧，最多可排 {maximum} 帧，还缺 {total-maximum} 帧素材。换镜或保留原剪，不自动拉伸')
    b = min(high[-1], total - sum(low[:-1]))

    def fits(end):
        return end + sum(min(h, end - 1) for h in high[:-1]) >= total

    while a < b:
        m = (a + b) // 2
        if fits(m):
            b = m
        else:
            a = m + 1
    end = max(a, min(high[-1], total - sum(low[:-1]),
                     round(Fraction(total * weights[-1], sum(weights)))))
    caps = [min(h, end - 1) for h in high[:-1]]
    remain = total - end
    room, need, mass = sum(caps), sum(low[:-1]), sum(weights[:-1])
    result = []
    for w, floor, cap in zip(weights[:-1], low[:-1], caps):
        room -= cap
        need -= floor
        target = round(Fraction(remain * w, mass))
        n = max(floor, remain - room, min(target, cap, remain - need))
        result.append(n)
        remain -= n
        mass -= w
    return result + [end]


def plan(data):
    check(isinstance(data, dict) and set(data) <= {'fps', 'timeline', 'shots', 'weights'},
          '只接受 fps、timeline、shots 及可选 weights，锁定内容请排除在可改时段外')
    rate = data.get('fps')
    check(type(rate) in (str, int) and Fraction(rate) > 0, 'fps 用正整数或分数字符串')
    first, last = span(data.get('timeline'), 'timeline')
    shots = data.get('shots')
    check(isinstance(shots, list) and len(shots) >= 3, '至少需要两个不同铺垫和一个收尾，素材不足可保留原剪')
    weights = data.get('weights', [8] * (len(shots) - 1) + [23])
    check(isinstance(weights, list) and len(weights) == len(shots) and
          all(type(w) is int and w > 0 for w in weights) and max(weights[:-1]) < weights[-1],
          '每镜给一个正整数权重，末镜权重须最大')
    low, high = [], []
    for i, s in enumerate(shots, 1):
        check(isinstance(s, dict) and set(s) <= {'source','label','window','keep'} and
              all(isinstance(s.get(k), str) and s[k].strip() for k in ('source', 'label')),
              f'第 {i} 镜需要 source、label、window、keep')
        l, r = span(s.get('window'), f'第 {i} 镜 window')
        x, y = span(s.get('keep'), f'第 {i} 镜 keep')
        check(l <= x and y <= r, f'第 {i} 镜必留区间超出可用素材')
        low.append(max(2, y - x))
        high.append(r - l)
        check(low[-1] <= high[-1], f'第 {i} 镜仅一帧，另行确认是否有意闪切')
    lengths = divide(last - first, weights, low, high)
    rows, warnings = [], []
    t = first
    for i, (s, n) in enumerate(zip(shots, lengths), 1):
        l, r = s['window']
        x, y = s['keep']
        start = max(l, min(r - n, (x + y - n) // 2))
        if n <= 3:
            warnings.append(f'第 {i} 镜仅 {n} 帧，原速核对能否辨认')
        if any(row['source'] == s['source'] and row['source_frames'][0] < start + n
               and start < row['source_frames'][1] for row in rows):
            warnings.append(f'第 {i} 镜与之前的选段重复使用源帧，核对是否有意回看')
        rows.append(dict(source=s['source'], label=s['label'], source_frames=[start, start+n],
                         keep=s['keep'], timeline=[t, t+n], frames=n,
                         seconds=round(float(n / Fraction(rate)), 5)))
        t += n
    if lengths[-1] - max(lengths[:-1]) <= 1:
        warnings.append('收尾只长一帧，时长反差很弱，考虑减少铺垫或改用连续镜头')
    return dict(status='候选剪点，需看听复核', fps=rate, timeline=[first,last], cuts=rows, warnings=warnings)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('group', type=Path, help='单组镜头 JSON，格式见 references/rhythm.md')
    args = parser.parse_args()
    try:
        result = plan(json.loads(args.group.read_text(encoding='utf-8-sig')))
    except (ValueError, OSError, ZeroDivisionError, OverflowError) as exc:
        parser.error(str(exc))
    print(json.dumps(result, ensure_ascii=False, indent=2))
