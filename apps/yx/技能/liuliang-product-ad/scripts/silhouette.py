#!/usr/bin/env python3
"""Read one static PNG locally. Only aggregate measurements from its alpha channel leave this tool."""
import json
from pathlib import Path
import struct
import subprocess
import sys
import zlib

import numpy as np


MAX_BYTES = 16 * 1024 * 1024
MAX_PIXELS = 25_000_000
MAX_EDGE = 16_384


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def measure_image(data):
    """Check the container, including dimensions, before asking a decoder to allocate memory."""
    require(data.startswith(b'\x89PNG\r\n\x1a\n'), '请使用单张透明背景 PNG 商品图。')
    pos = 8
    size = None
    has_data = False
    while pos + 12 <= len(data):
        length, kind = struct.unpack_from('>I4s', data, pos)
        end = pos + 8 + length
        require(end + 4 <= len(data), 'PNG 文件不完整。')
        crc = struct.unpack_from('>I', data, end)[0]
        require(zlib.crc32(memoryview(data)[pos + 4:end]) == crc, 'PNG 数据校验失败。')
        require(kind not in (b'acTL', b'fcTL', b'fdAT'), '请使用静态 PNG，不支持动图。')
        if size is None:
            require(kind == b'IHDR' and length == 13, 'PNG 文件头无效。')
            w, h = size = struct.unpack_from('>II', data, pos + 8)
            require(2 <= min(size) and max(size) <= MAX_EDGE and w*h <= MAX_PIXELS,
                    '商品图每边需为 2–16384 像素，且总像素不超过 2500 万。')
        elif kind == b'IDAT':
            has_data = True
        elif kind == b'IEND':
            require(has_data and not length and end + 4 == len(data), '只能读取单张完整 PNG。')
            return size
        else:
            require(kind != b'IHDR', 'PNG 文件头重复。')
        pos = end + 4
    raise ValueError('PNG 文件不完整，缺少结束标记。')


def decode_alpha(path):
    require(path.is_file(), '找不到商品图文件。')
    with path.open('rb') as source:
        data = source.read(MAX_BYTES + 1)
    require(len(data) <= MAX_BYTES, '商品图不得超过 16 MB。')
    w, h = measure_image(data)
    # The path never goes to FFmpeg. Probe and decode the same bytes via local pipes only.
    options = ['-v', 'error', '-protocol_whitelist', 'pipe', '-f', 'png_pipe']

    def run(command):
        return subprocess.run(command, input=data, capture_output=True, timeout=20, check=True).stdout

    meta = run(['ffprobe', *options, '-show_entries', 'stream=codec_name,width,height', '-of', 'json', 'pipe:0'])
    streams = json.loads(meta).get('streams', [])
    require(len(streams) == 1 and streams[0].get('codec_name') == 'png'
            and (streams[0].get('width'), streams[0].get('height')) == (w, h), '无法核实 PNG 尺寸。')
    raw = run(['ffmpeg', '-nostdin', '-xerror', *options, '-noautorotate', '-i', 'pipe:0',
               '-frames:v', '1', '-vf', 'format=rgba,alphaextract', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'])
    require(len(raw) == w*h, 'PNG 透明度数据不完整。')
    alpha = np.frombuffer(raw, dtype=np.uint8).reshape(h, w)
    require(alpha.min() == 0, '需要透明背景。请先提供抠好主体的 PNG。')
    require(alpha.max() > 0, '商品图完全透明，未找到可见像素。')
    return alpha


def describe(alpha):
    """Use nonzero alpha for bounds and width, and continuous alpha as visual mass."""
    height, width = alpha.shape
    ys = np.flatnonzero(alpha.any(axis=1))
    xs = np.flatnonzero(alpha.any(axis=0))
    left, right = int(xs[0]), int(xs[-1])+1
    top, bottom = int(ys[0]), int(ys[-1])+1
    crop = alpha[top:bottom, left:right]
    h, w = crop.shape
    mask = crop > 0
    area = np.count_nonzero(mask)
    spans = w - mask.argmax(axis=1) - mask[:, ::-1].argmax(axis=1)
    spans[~mask.any(axis=1)] = 0
    # Fractional row boundaries keep all five bands meaningful even for very short inputs.
    bounds = np.linspace(0, h, 6)
    cumulative = np.concatenate(([0], spans.cumsum()))
    bands = np.diff(np.interp(bounds, np.arange(h + 1), cumulative)) / (h*w/5)

    def center(weights):
        pos = np.arange(len(weights)) + .5
        return round(float(weights @ pos / (weights.sum()*len(weights))), 5)

    aspect = h / w
    if aspect > 1.15:
        orientation, camera = '纵向', '优先竖幅，沿长边上下移动。横幅展示全貌时在侧边留字。'
    elif aspect < 1/1.15:
        orientation, camera = '横向', '优先横幅，沿长边横移。竖幅展示全貌时在上方或下方留字。'
    else:
        orientation, camera = '近方形', '横竖幅均可，按可见重心居中，保留四边轮廓。'
    return dict(size=[width, height], bbox=[left, top, right, bottom],
                aspect=round(aspect, 6), coverage=round(area/(height*width), 8),
                fill=round(area/(h*w), 8), widthBands=bands.round(5).tolist(),
                centroid=[center(crop.sum(axis=0, dtype=np.float64)), center(crop.sum(axis=1, dtype=np.float64))],
                orientation=orientation, camera=camera)


if __name__ == '__main__':
    try:
        require(len(sys.argv) == 2, '用法 python silhouette.py 商品透明图.png')
        print(json.dumps(describe(decode_alpha(Path(sys.argv[1]))), ensure_ascii=False, allow_nan=False))
    except ValueError as exc:
        sys.exit(str(exc))
    except subprocess.SubprocessError:
        sys.exit('无法解码商品图，请检查 PNG 是否完整。')
    except OSError:
        sys.exit('无法访问商品图或本机 FFmpeg。')
