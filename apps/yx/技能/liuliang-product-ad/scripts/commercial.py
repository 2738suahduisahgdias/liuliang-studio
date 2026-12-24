#!/usr/bin/env python3
"""Render a silent cut per approved shot from a local timeline and an art direction sheet."""
import argparse
import json
import math
import os
from pathlib import Path
import re
import subprocess as sp
import sys
import tempfile

KINDS = 'reveal macro material atmosphere hero detail orbit final top array texture impact'.split()
# Keep this set in sync with Commercial::abstract(). Pack shots always use the global art.
MATERIAL_SHOTS = {'material', 'atmosphere', 'texture', 'impact'}
MOTIFS = 'fluid powder crystal silk light grain'.split()
MATERIALS = 'coffee tea fruit pearl gold flower particle silk seed rock bubble paper light'.split()
MOVES = 'push pull slide orbit focus steady fall rise slow'.split()
SURFACES = 'plain wood brushed concentric rubber ceramic weave'.split()
LIGHT_MOVES = 'auto still left right rise fall'.split()
CAMERA = 'az0 az1 elevation zoom0 zoom1 targetX targetY targetZ pose0 pose1 power0 power1'.split()


def require(value, message):
    if not value:
        raise ValueError(message)


def token(value, allowed, field):
    require(value in allowed, field+' 需要 '+', '.join(allowed))
    return allowed.index(value)


def title(value):
    require(isinstance(value, str), '品牌与文字需要字符串')
    return ' '.join(value.split())[:42]


def tint(spec, key):
    value = spec[key].lstrip('#')
    require(re.fullmatch('[a-fA-F0-9]{6}', value), '颜色需六位十六进制 '+key)
    return value


def numbers(item, keys):
    values = [item[k] for k in keys]
    require(all(type(v) in (int, float) and math.isfinite(v) for v in values), '部件与镜头参数需为有限数值')
    return values


def assembly_parts(parts):
    """One part per line in assembly.cpp order. Parent indices are zero-based."""
    require(isinstance(parts, list) and 1 <= len(parts) <= 25, '多部件商品需要 1–25 个部件')
    lines = [str(len(parts))]
    surfaces = []
    for index, part in enumerate(parts):
        parent = part['parent']
        require(type(parent) is int and -1 <= parent < index, '父部件应为 -1 或先前部件的序号')
        token(part['type'], ('box', 'cylinder', 'sphere'), 'type')
        token(part['material'], ('metal', 'matte', 'gloss', 'glass', 'emissive'), 'material')
        token(part['axis'], ('x', 'y', 'z'), 'axis')
        surfaces.append(SURFACES[token(part.get('surface', 'plain'), SURFACES, 'surface')])
        transform = numbers(part, 'cx cy cz sx sy sz rx ry rz'.split())
        require(min(transform[3:6]) > 0, '部件尺寸必须为正数')
        pivot = numbers(part, ('px', 'py', 'pz'))
        row = [part['type'], *transform, tint(part, 'color'), part['material'], parent,
               *pivot, part['axis'], *numbers(part, ('angle',))]
        lines.append(' '.join(map(str, row)))
    if any(s != 'plain' for s in surfaces):
        lines.append('surfaces '+' '.join(surfaces))
    return '\n'.join(lines)


def assembly_shot(scene, ordinal, beat, fields, colors, parts):
    brand, name, tagline, english = fields
    camera = numbers(scene, CAMERA)
    require(scene['zoom0'] > 0 and scene['zoom1'] > 0, '取景高度必须为正数')
    require(all(0 <= scene[k] <= 1 for k in ('pose0', 'pose1', 'power0', 'power1')),
            '姿态与功率需在 0–1 范围内')
    row = [scene['kind'], scene.get('motion', 'slow'), ordinal, beat, *camera]
    light = scene.get('lightMove', 'auto')
    token(light, LIGHT_MOVES, 'lightMove')
    if light != 'auto':
        parts += '\nlight '+light
    return '\n'.join([brand, name, english, tagline, ' '.join(colors[3:5]),
                      ' '.join(map(str, row)), parts, ''])


def compile_renderer(source, exe):
    sp.run([*( [__import__('os').environ['LL_ZIG'],'c++'] if __import__('os').getenv('LL_ZIG') else ['clang++'] ),'-O3','-ffast-math','-std=c++17','-Wno-return-type',
            source,'-framework','CoreGraphics','-framework','CoreText',
            '-framework','CoreFoundation','-o',exe],check=True)


def inspect(path, keys, *options):
    raw=sp.check_output(['ffprobe','-v','error','-protocol_whitelist','file','-select_streams','v:0',
                         *options,'-show_entries','stream='+keys,'-of','json',path])
    return json.loads(raw)['streams'][0]


def load_label(src, tmp, cutout=False):
    with src.open('rb') as f:
        header=f.read(12)
    kind=('png_pipe' if header.startswith(b'\x89PNG\r\n\x1a\n') else
          'jpeg_pipe' if header.startswith(b'\xff\xd8') else
          'webp_pipe' if header.startswith(b'RIFF') and header.endswith(b'WEBP') else None)
    if cutout:
        require(kind=='png_pipe', '商品本体需为单张透明 PNG')
        with src.open('rb') as f:
            f.seek(8)
            while True:
                chunk=f.read(8)
                require(len(chunk)==8 and chunk[4:]!=b'acTL', '商品本体需为单张静态 PNG')
                if chunk[4:]==b'IDAT':
                    break
                f.seek(int.from_bytes(chunk[:4], 'big')+4, 1)
    require(kind, '正标需为 PNG、JPEG 或 WebP 单张平面稿')
    data = inspect(src, 'width,height','-f',kind)
    w,h = data['width'],data['height']
    require(min(w,h)>1 and w*h<=50000000, '正面稿尺寸异常')
    sp.run(['ffmpeg','-nostdin','-v','error','-n','-protocol_whitelist','file','-f',kind,'-noautorotate',
            '-i',src,'-frames:v','1','-pix_fmt','rgba','-f','rawvideo',tmp],check=True)
    require(tmp.stat().st_size==w*h*4, '异常正标数据')
    if cutout:
        clear=visible=False
        with tmp.open('rb') as decoded:
            while block:=decoded.read(4*1024*1024):
                alpha=block[3::4]
                clear |= 0 in alpha
                visible |= alpha.count(0)<len(alpha)
                if clear and visible:
                    break
        require(clear and visible, '商品本体需同时有透明背景与可见商品像素')
    return w,h


def run():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--timeline',type=Path,required=True)
    p.add_argument('--spec',type=Path,required=True)
    p.add_argument('--out',type=Path,required=True)
    artwork=p.add_mutually_exclusive_group()
    artwork.add_argument('--label',type=Path,help='flat label for a jar or box')
    artwork.add_argument('--cutout',type=Path,help='transparent product PNG for shape=cutout, uniform scale and translation only, no 3D reconstruction or new views')
    p.add_argument('--size',default='1920x1080')
    args=p.parse_args()
    tl=json.loads(args.timeline.read_text(encoding='utf8'))
    spec=json.loads(args.spec.read_text(encoding='utf8'))
    require(re.fullmatch(r'\d{2,4}x\d{2,4}',args.size), '非法输出尺寸')
    w,h=map(int,args.size.split('x'))
    require(min(w,h)>=90 and max(w,h)<=4096 and w%2==h%2==0, '图像尺寸须为 90–4096 偶数')
    shots,scenes=tl['shots'],spec['shots']
    fps=tl['fps']
    require(type(fps) is int and 1<=fps<=120, '非法帧率')
    require(len(shots)==len(scenes) and 1<=len(shots)<=80, '分镜与布景数量不匹配')
    shape=spec['shape']
    require(shape in ('jar','box','cutout','assembly'), '使用 jar、box、cutout 或 assembly')
    cutout=shape=='cutout'
    assembly=shape=='assembly'
    if assembly:
        require(not (args.cutout or args.label), 'shape=assembly 不能配合 --cutout 或 --label')
    require(cutout==bool(args.cutout), 'shape=cutout 必须且仅可配合 --cutout 透明商品 PNG')
    aspect=1 if cutout or assembly else spec['aspect']
    require(.4<=aspect<=3., '检查包装比例')
    colors=[tint(spec,k) for k in ('body','cap','ink','background','accent')]
    motif=token(spec['motif'],MOTIFS,'motif')
    material=token(spec.get('material','particle'),MATERIALS,'material')
    fields=[title(spec[k]) for k in ('brand','name','tagline','english')]
    require(fields[0] and fields[1], '请提供品牌和品名')
    parts=assembly_parts(spec['parts']) if assembly else None
    out=args.out.absolute()
    out.mkdir(parents=True,exist_ok=True)
    config=[]
    start=0
    for i,(shot,scene) in enumerate(zip(shots,scenes),1):
        end=shot['endFrame']
        length=shot.get('frames',end-start)
        require(shot['number']==i and shot['startFrame']==start and type(length) is int
                and end-start==length and 0<length<=180*fps,'分镜时间线不连续')
        start=end
        kind=token(scene['kind'],KINDS,'kind')
        shot_material=material
        if scene['kind'] in MATERIAL_SHOTS and scene.get('material') is not None:
            shot_material=token(scene['material'],MATERIALS,f'第 {i} 镜 material')
        move=token(scene.get('motion','slow'),MOVES,'motion')
        degrees=[0,0] if cutout or assembly else [float(scene[k]) for k in ('startAngle','endAngle')]
        require(all(math.isfinite(a) and abs(a)<=80 for a in degrees),'角度超出正面范围')
        path=out/f'{i:02d}.mp4'
        require(not (path.exists() or path.is_symlink()),'成片段已存在，请另开一版')
        # The sound designer quantises cues to integral frame numbers.
        beat=float(scene.get('beat',.18 if scene['kind']=='impact' else .5))
        require(math.isfinite(beat) and 0<=beat<=1,'落点需在本镜时长范围内')
        cue=min(length-1,int(length*beat))
        if assembly and scene['kind'] not in MATERIAL_SHOTS:
            config.append((path,length,'assembly',assembly_shot(scene,i,beat,fields,colors,parts)))
        else:
            row=[length,kind,move,*degrees,title(scene.get('text','')),i,cue]
            config.append((path,length,'commercial',(shot_material,row)))
    require(start==tl['frames'], '总长不匹配')
    with tempfile.TemporaryDirectory(dir=out,prefix='.render-') as work:
        work=Path(work)
        art=work/'label.rgba'
        source=args.cutout or args.label
        tw,th=load_label(source.resolve(),art,cutout) if source else (0,0)
        for engine in sorted({engine for _,_,engine,_ in config}):
            compile_renderer(Path(__file__).resolve().with_name(engine+'.cpp'),work/engine)
        for i,(path,length,engine,params) in enumerate(config,1):
            exe=work/engine
            if engine=='assembly':
                script=work/f'{i:02d}.txt'
                script.write_text(params,encoding='utf8')
                args3d=[exe,w,h,length,script]
            else:
                shot_material,row=params
                args3d=[exe,'box' if assembly else shape,w,h,aspect,*colors,motif,shot_material,*fields,tw,th,art,*row]
            clip=work/path.name
            cmd=['ffmpeg','-v','error','-nostdin','-n','-f','rawvideo','-pix_fmt','rgb24','-s',args.size,
                 '-framerate',str(fps),'-i','pipe:0','-an','-vf','scale=out_color_matrix=bt709,format=yuv420p,'
                 'setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
                 '-c:v','libx264','-threads','3','-crf','14','-preset','veryfast','-movflags','+faststart',clip]
            with sp.Popen(list(map(str,args3d)),stdin=sp.DEVNULL,stdout=sp.PIPE) as process:
                try:
                    sp.run(cmd,stdin=process.stdout,check=True)
                finally:
                    process.stdout.close()
                require(process.wait()==0, '合成进程未完成')
            stream=inspect(clip,'width,height,avg_frame_rate,nb_frames')
            require((stream['width'],stream['height'],stream['avg_frame_rate'],int(stream['nb_frames']))==
                    (w,h,str(fps)+'/1',length), '镜头格式校验失败')
            os.link(clip,path)
            print(i,flush=True)


if __name__=='__main__':
    try:
        run()
    except (OSError, sp.CalledProcessError, IndexError, KeyError, TypeError, ValueError, OverflowError) as e:
        sys.exit(f'广告渲染失败。{e}')

