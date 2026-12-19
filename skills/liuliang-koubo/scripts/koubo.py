#!/usr/bin/env python3
"""Plan a spoken draft, or compare a verbatim transcript with a subtitle track."""
import argparse
from decimal import Decimal, InvalidOperation
from fractions import Fraction
from pathlib import Path
import re
import sys

def positive(value):
    try:
        x = Decimal(value)
        if x.is_finite() and x > 0:
            return x
    except InvalidOperation:
        pass
    raise argparse.ArgumentTypeError('请输入有限正数')

def read(path):
    return path.read_text(encoding='utf-8-sig').replace('\r\n', '\n').strip('\n')

def budget(args):
    if args.trial:
        if not args.trial_seconds:
            raise ValueError('请指定试读录音的实际秒数 --trial-seconds')
        count = sum(c.isalnum() for c in read(args.trial))
        if not count:
            raise ValueError('试读稿为空')
        rate = Fraction(count) / Fraction(args.trial_seconds)
    else:
        if args.trial_seconds:
            raise ValueError('--trial-seconds 须配合 --trial 使用')
        rate = Fraction(args.cps)
    if args.bookends < 0 or (args.per_point is not None and args.per_point <= 0):
        raise ValueError('首尾字数不得为负，每个观点的字数须为正整数')
    total = int(Fraction(args.seconds) * rate)
    speed = Decimal(rate.numerator) / rate.denominator
    remaining = max(0, total - args.bookends)
    print(f'按每秒 {speed:.2f} 字估算，{args.seconds} 秒约 {total} 字，扣除首尾 {args.bookends} 字，可用 {remaining} 字。')
    if args.bookends > total:
        print('仅首尾就超出估计容量，请另核对录音时长。')
    if args.per_point:
        print(f'每个观点约 {args.per_point} 字，能放下 {remaining // args.per_point} 个完整观点。')

def stamp(s):
    m = re.fullmatch(r'(\d{2,}):([0-5]\d):([0-5]\d)[,.](\d{3})', s)
    if not m:
        raise ValueError('时间码格式有误 '+s)
    h, m, s, ms = map(int, m.groups())
    return ((h*60 + m)*60 + s)*1000 + ms

def check(args):
    expected = read(args.script).replace('\n', '')
    if not expected.strip():
        raise ValueError('没有正文')
    prev, joined = 0, []
    for i, block in enumerate(re.split(r'\n[ \t]*\n+', read(args.srt)), 1):
        rows = block.splitlines()
        if rows and rows[0].strip().isdigit():
            rows = rows[1:]
        if len(rows) < 2 or rows[0].count('-->') != 1:
            raise ValueError(f'第 {i} 段缺少时间码或字幕')
        start, end = [stamp(s.strip()) for s in rows[0].split('-->')]
        if start < prev or end <= start or (args.seconds and end > args.seconds*1000):
            raise ValueError(f'第 {i} 段时间倒置、重叠或超出时长')
        text = ''.join(rows[1:])
        if not text.strip():
            raise ValueError(f'第 {i} 段字幕为空')
        joined.append(text)
        prev = end
    actual = ''.join(joined)
    if expected != actual:
        pos = next((i for i,(a,b) in enumerate(zip(expected, actual)) if a != b),min(len(expected),len(actual)))
        raise ValueError(f'第 {pos+1} 个字符起不同。原稿 {expected[pos:pos+12]!r}，字幕 {actual[pos:pos+12]!r}')
    print(f'字幕与正文逐字相同，含标点共 {len(expected)} 个字符，{len(joined)} 段，最后结束于 {prev/1000:.3f} 秒。仅核对文字和时间范围。')

def main():
    p = argparse.ArgumentParser(description='口播容量估算与定稿字幕核对，全程只读。')
    sub = p.add_subparsers(dest='action', required=True)
    b = sub.add_parser('budget', help='按试读或本人语速估算字数与观点容量')
    group = b.add_mutually_exclusive_group(required=True)
    group.add_argument('--trial', type=Path, help='UTF-8 试读稿')
    group.add_argument('--cps', type=positive, help='每秒字数')
    b.add_argument('--trial-seconds', type=positive, help='同一段试读含停顿的秒数')
    b.add_argument('--seconds', type=positive, required=True, help='目标秒数')
    b.add_argument('--bookends', type=int, default=0, help='开头和结尾合计字数')
    b.add_argument('--per-point', type=int, help='单个观点及解释的估计字数')
    c = sub.add_parser('check', help='比对 UTF-8 正文与 SRT 原词、数字、标点及时间轴')
    c.add_argument('script', type=Path)
    c.add_argument('srt', type=Path)
    c.add_argument('--seconds', type=positive, help='有效时长上限')
    args = p.parse_args()
    try:
        (budget if args.action == 'budget' else check)(args)
    except (ValueError, OSError, ArithmeticError) as err:
        sys.exit(f'请复核。{err}')

if __name__ == '__main__':
    main()
