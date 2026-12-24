#!/usr/bin/env python3
"""本机精确合成 liuliang.layers.v1。仅命令行，默认只在本机处理。

python3 多轨合成.py --media ./配套文件 --project ./工程.json --out ./导出.mp4 --compact
--compact 压掉未关联的空档。省略时保留黑场和静音。暂停镜头始终跳过。
只接受 --media 直属的本地素材，按工程中的原始文件名匹配。输出不覆盖旧版。
明确授权本次视频理解时加 --video-read，允许向服务发送选用视频与成片的声画。
"""
import argparse
from functools import lru_cache
import json
import math
import os
from pathlib import Path
import subprocess as sp
import sys
import tempfile

FPS, HZ = 30, 48000
DEMUX = {
    '.mp4': 'mov', '.m4a': 'mov', '.mov': 'mov', '.m4v': 'mov',
    '.webm': 'matroska', '.mkv': 'matroska', '.wav': 'wav',
    '.aac': 'aac', '.mp3': 'mp3', '.flac': 'flac', '.ogg': 'ogg', '.opus': 'ogg'
}


def local_path(arg):
    """Reject symlink components even when followed by a parent traversal."""
    p = Path(arg).expanduser()
    if not p.is_absolute():
        p = Path.cwd() / p
    at = Path(p.anchor)
    for s in p.parts[1:]:
        if s == '..':
            at = at.parent
        else:
            at = at / s
            if at.is_symlink():
                raise ValueError(f'禁止使用软链接：{at}')
    return at


def media(root, name):
    if (not isinstance(name, str) or not name or name in {'.', '..'}
            or any(c in name for c in '/\\:') or any(ord(c) < 32 for c in name)):
        raise ValueError('素材名必须是根目录下的单个文件名')
    p = root / name
    if p.is_symlink() or p.resolve().parent != root.resolve():
        raise ValueError(f'禁止使用软链或目录外的素材：{name}')
    if not p.exists():
        print(f'跳过未关联素材 {name}', file=sys.stderr)
        return None
    if not p.is_file() or p.suffix.lower() not in DEMUX:
        raise ValueError(f'不支持的媒体格式：{name}')
    return p


def number(x):
    if isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x) or x < 0:
        raise ValueError('时间和增益必须为有限非负数')
    return x


def millis(x):
    return math.floor(number(x) * 1000 + .5)


def frames(ms):
    return (ms * FPS + 500) // 1000


def schedule(shots, root, compact):
    """Browser local clock and compact range union, working in integer ms."""
    duration, planned = 0, 0
    layers, cuts, held = [], [], []
    for i, shot in enumerate(shots, 1):
        total = millis(shot['seconds'])
        if total < 50 or not isinstance(shot['layers'], list):
            raise ValueError(f'第 {i} 镜时长或轨道不合法')
        if not isinstance(shot.get('hold', False), bool):
            raise ValueError('暂停字段必须是布尔值')
        if shot.get('hold'):
            held.append(i)
            planned += total
            continue
        current = []
        for item in shot['layers']:
            kind = item['kind']
            if kind not in ('talk', 'screen', 'broll', 'voice'):
                raise ValueError('轨道类型无效')
            mute = item.get('mute', kind in ('screen', 'broll'))
            vol = number(item.get('volume', 1))
            if not isinstance(mute, bool) or vol > 1:
                raise ValueError('静音或音量设置无效')
            start = millis(item.get('at', 0))
            src = millis(item.get('in', 0))
            end = min(total, start + millis(item['duration']))
            if end <= start:
                raise ValueError(f'第 {i} 镜有片段不在镜内')
            loc, fit = item.get('layout','full'), item.get('fit','contain')
            if loc not in ('full','tl','tr','bl','br') or fit not in ('contain','cover'):
                raise ValueError('画中画位置或画面适配方式无效')
            p = media(root, item['name'])
            if p is None or (kind == 'voice' and (mute or vol == 0)):
                continue
            current.append(dict(path=p, src=src, start=start, end=end, layout=loc,
                                fit=fit, kind=kind, gain=0 if mute else vol))
        intervals = []
        if compact:
            for layer in sorted(current, key=lambda x: x['start']):
                a, b = layer['start'], layer['end']
                if intervals and intervals[-1][1] >= a:
                    intervals[-1][1] = max(intervals[-1][1], b)
                else:
                    intervals.append([a,b])
        else:
            intervals = [[0,total]]
        for a, b in intervals:
            for x in current:
                f, t = max(a, x['start']), min(b, x['end'])
                if t <= f:
                    continue
                layers.append(dict(x, shot=i, at=duration+f-a, src=x['src']+f-x['start'], ms=t-f))
            cuts.append(dict(shot=i, original=(planned+a)/1000, start=duration/1000, end=(duration+b-a)/1000))
            duration += b-a
        planned += total
    if not duration:
        raise ValueError('当前范围没有可导出的内容')
    return duration, cuts, layers, held


def options(path):
    # Do not probe playlists, HTTP, concat scripts, or QuickTime data references.
    fmt = DEMUX[path.suffix.lower()]
    return ['-protocol_whitelist','file','-f',fmt] + (
        ['-enable_drefs','0','-use_absolute_path','0'] if fmt=='mov' else [])


@lru_cache(None)
def probe(path):
    data = json.loads(sp.check_output(['ffprobe','-v','error',*options(path),
            '-show_entries','stream=codec_type,width,height,duration:stream_disposition=attached_pic:format=duration',
            '-of','json',str(path)]))
    streams = [s for s in data['streams'] if not s.get('disposition',{}).get('attached_pic')]
    return {s['codec_type'] for s in streams}, float(data.get('format',{}).get('duration') or 0)


def transform(x, width, height):
    pip = x['layout'] != 'full'
    w, h = (round(width*.32),round(height*.32)) if pip else (width,height)
    margin = round(min(width,height)*.03)
    pos = '0:0'
    if pip:
        left = str(margin) if x['layout'][1]=='l' else f'W-w-{margin}'
        top = str(margin) if x['layout'][0]=='t' else f'H-h-{margin}'
        pos = left + ':' + top
    if x['fit'] == 'cover':
        filt = f'scale={w}:{h}:force_original_aspect_ratio=increase:force_divisible_by=2,crop={w}:{h}'
    else:
        filt = f'scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2'
        if not pip:
            filt += f',pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:black'
    return filt+',setsar=1,format=yuv420p', pos


def render(ms, layers, portrait, out):
    width,height = (1080,1920) if portrait else (1920,1080)
    n = frames(ms)
    samples = n*HZ//FPS
    args=['ffmpeg','-v','error','-nostdin','-xerror','-n','-filter_complex_threads','3']
    fx=[f'color=c=black:s={width}x{height}:r={FPS},trim=end_frame={n},settb=1/{FPS},setpts=N[base]',
        f'anullsrc=channel_layout=stereo:sample_rate={HZ},atrim=end_sample={samples},aformat=sample_fmts=fltp[a0]']
    top='base'
    sound=['[a0]']
    for i,x in enumerate(layers):
        path=x['path']
        kinds, duration=probe(path)
        if x['kind']!='voice' and 'video' not in kinds:
            raise ValueError(f'找不到视频轨：{path.name}')
        if x['kind']=='voice' and 'audio' not in kinds:
            raise ValueError(f'找不到音轨：{path.name}')
        if duration and x['src']+x['ms']>duration*1000+55:
            raise ValueError(f'第 {x["shot"]} 镜超出实际素材时长：{path.name}')
        # Seek coarsely at a whole second, then trim on the resampled frame
        # and audio clocks. Rounding cumulative boundaries avoids clip drift.
        offset=max(0,x['src']//1000-1)
        src=x['src']-offset*1000
        args.extend([*options(path),'-threads','2','-ss',str(offset),'-i',str(path)])
        f0, f1=frames(x['at']),frames(x['at']+x['ms'])
        if x['kind']!='voice' and f1>f0:
            filt,pos=transform(x,width,height)
            fx.append(f'[{i}:V:0]fps=fps={FPS}:start_time=0:round=near,trim=start_frame={frames(src)},'
                      f'settb=1/{FPS},setpts=N+{f0},trim=end_frame={f1-f0},{filt}[v{i}]')
            # Explicit half-open frame intervals stop empty spans from
            # inheriting a frozen last video frame. Full-frame contain draws black bars.
            fx.append(f'[{top}][v{i}]overlay={pos}:eof_action=repeat:repeatlast=1:'
                      f"enable='between(n,{f0},{f1-1})'[composite{i}]")
            top=f'composite{i}'
        if x['gain']>0 and 'audio' in kinds:
            s0, s1=src*48,(src+x['ms'])*48
            fx.append(f'[{i}:a:0]aresample={HZ}:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,'
                      f'atrim=start_sample={s0}:end_sample={s1},asetpts=N/SR/TB,volume={x["gain"]:.8f},'
                      f'adelay={x["at"]*48}S:all=1[sound{i}]')
            sound.append(f'[sound{i}]')
    mix=''.join(sound)+f'amix=inputs={len(sound)}:duration=first:normalize=0'
    if len(sound)>2:
        mix+=',alimiter=limit=0.891:attack=2:release=80:level=0:latency=1'
    fx += [mix+f',atrim=end_sample={samples}[finalaudio]']
    args.extend(['-filter_complex',';'.join(fx),'-map',f'[{top}]','-map','[finalaudio]',
                 '-map_metadata','-1','-map_chapters','-1','-r',str(FPS),'-fps_mode','cfr',
                 '-c:v','libx264','-crf','16','-preset','veryfast','-threads','5',
                 '-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',
                 '-c:a','aac','-b:a','192k','-ar',str(HZ),'-ac','2','-movflags','+faststart',
                 '-f','mp4',str(out)])
    sp.run(args,check=True)
    streams=json.loads(sp.check_output(['ffprobe','-v','error','-show_entries',
        'stream=codec_type,codec_name,width,height,nb_frames,avg_frame_rate,sample_rate,duration',
        '-of','json',str(out)]))['streams']
    vid=next(x for x in streams if x['codec_type']=='video')
    aud=next(x for x in streams if x['codec_type']=='audio')
    if int(vid['nb_frames'])!=n or abs(float(aud['duration'])-n/FPS)>.025:
        raise ValueError('导出帧数或音轨长度与工程不符，请检查素材')
    return streams


def reviewed_render(ms, cuts, layers, portrait, out):
    import edit_av as vr
    reports = Path(tempfile.mkdtemp(prefix='视频理解-', dir=out.parent))
    print(f'Video Read · 本次报告保存到 {reports}', file=sys.stderr)
    source_records = {}
    points = {c['start'] for c in cuts}
    for x in layers:
        a, b = frames(x['at']), frames(x['at'] + x['ms'])
        points.update((a/FPS, b/FPS))
        if x['kind'] == 'voice' or a == b:
            continue
        key = (x['path'], x['src'], x['ms'])
        if key in source_records:continue
        slot=reports/f'选段-{len(source_records)+1}'
        source_records[key]=slot
        print(f"Video Read · 正在核对第 {x['shot']} 镜选段", file=sys.stderr)
        report = vr.inspect_video(x['path'], slot, stage='source', enabled=True,
                                  start=x['src']/1000, seconds=x['ms']/1000)
        if report['status'] != 'observed':
            raise ValueError('选段视频理解未完成。')
    with tempfile.TemporaryDirectory(dir=reports) as scratch:
        candidate = Path(scratch)/'待审.mp4'
        streams = render(ms, layers, portrait, candidate)
        print('Video Read · 正在复核多轨合成和接缝', file=sys.stderr)
        import ll_review_input as ri
        inputs=[dict(path=x['path'],start=x['src']/1000,at=x['at']/1000,seconds=x['ms']/1000,
                     gain=x['gain'],evidence=source_records.get((x['path'],x['src'],x['ms'])),kind='voice' if x['kind']=='voice' else 'video',layout=x['layout'],
                     intent=f"第 {x['shot']} 镜核对叠画和声音位置。") for x in layers]
        project=ri.timeline(reports,'多轨合成','对照每一镜的画中画和人声落点，检查各层动作和遮挡。',inputs,ms/1000,points)
        report = vr.inspect_video(candidate, reports, stage='final', enabled=True, project=project, remix=True,
                                  cuts=sorted(t for t in points if 0 < t < frames(ms)/FPS))
        vr.require(report)
        vr.ensure(candidate,reports)
        if report['status'] != 'passed':
            raise ValueError('多轨成片视频理解未通过。')
        # Reserve the still-unused filename after approval. Another export may
        # have claimed the requested name while this one was under review.
        with out.open('xb'):
            try:
                os.replace(candidate, out)
            except OSError:
                out.unlink(missing_ok=True)
                raise
    return streams, dict(report, folder=str(reports))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--media',required=True,help='素材根目录')
    p.add_argument('--project',required=True,help='工作室 liuliang.layers.v1 本地 JSON')
    p.add_argument('--out',required=True,help='新的 .mp4 路径')
    p.add_argument('--compact',action='store_true',help='按轨道时间区间的并集合并，跳过空档')
    p.add_argument('--video-read',action='store_true',help='授权本次向 Video Read 发送所选视频与成片声画，检查未通过时不导出')
    args=p.parse_args()
    if not args.video_read:p.error('导出必须授权本次视频与音频理解，请明确使用 --video-read。')
    root,plan,out=map(local_path,(args.media,args.project,args.out))
    if not root.is_dir() or not plan.is_file() or plan.suffix.lower()!='.json':
        raise ValueError('需明确输入真实的素材目录和 JSON 工程')
    if out.suffix.lower()!='.mp4' or out.exists() or not out.parent.is_dir():
        raise ValueError('请指定已存在目录内新的 MP4 文件名，禁止覆盖旧版')
    payload=json.loads(plan.read_text(encoding='utf-8-sig'))
    if payload.get('schema')!='liuliang.layers.v1':
        raise ValueError('工程格式不支持')
    project=payload['project']
    ms,cuts,layers,held=schedule(project['shots'],root,args.compact)
    portrait=project.get('portrait') is True
    streams,review=reviewed_render(ms,cuts,layers,portrait,out)
    print(json.dumps({'file':str(out),'compact':args.compact,'held':held,'cuts':cuts,
        'layers':[{'shot':x['shot'],'name':x['path'].name,'at':x['at']/1000,'in':x['src']/1000,
                   'duration':x['ms']/1000,'gain':x['gain'],'layout':x['layout']} for x in layers],
        'seconds':ms/1000,'streams':streams,'videoRead':review},ensure_ascii=False,indent=2))


if __name__=='__main__':
    try:
        main()
    except sp.CalledProcessError as error:
        sys.exit(f'媒体读写失败，{error.cmd[0]} 返回 {error.returncode}')
    except (OSError,ValueError,KeyError,TypeError,AttributeError,OverflowError,StopIteration) as error:
        sys.exit(f'无法导出：{error}')
